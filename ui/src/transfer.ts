export const LIMIT = 100 * 1024 * 1024;
export const pattern = /^[A-HJ-NP-Z2-9]{10}$/;
export type State = {
  message: string;
  code?: string;
  progress?: number;
  complete?: boolean;
  result?: File;
  error?: boolean;
};
type Report = (state: State) => void;
const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

async function signal(action: string, code = "", body = "", owner = "") {
  const response = await fetch("/api/" + action + "/" + code, {
    method: "POST",
    body,
    headers: { "X-PeerNest": "1", "X-Owner": owner },
    signal: AbortSignal.timeout(12000),
  });
  const text = await response.text();
  if (!response.ok)
    throw new Error(text || "Connection failed. Try a new code.");
  return text;
}

async function local(
  peer: RTCPeerConnection,
  description: RTCSessionDescriptionInit,
) {
  await peer.setLocalDescription(description);
  const until = Date.now() + 6000;
  while (peer.iceGatheringState !== "complete" && Date.now() < until)
    await sleep(80);
  if (!peer.localDescription?.sdp) throw new Error("Network setup failed.");
  if (!peer.localDescription.sdp.includes("a=candidate:")) {
    throw new Error(
      "No direct connection is available. Try a browser with WebRTC enabled on a trusted local network.",
    );
  }
  return peer.localDescription.sdp;
}

export class Transfer {
  private peer = new RTCPeerConnection({ iceServers: [] });
  private stopped = false;
  private key = "";
  private owner = "";
  private timer = 0;
  constructor(private report: Report) {
    this.peer.onconnectionstatechange = () => {
      if (this.peer.connectionState === "failed")
        this.fail(
          new Error(
            "Connection failed. Use the same local network and a new code.",
          ),
        );
    };
    this.watch(30000);
  }
  private watch(ms: number) {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(
      () =>
        this.fail(
          new Error(
            ms === 600000
              ? "Code expired. Start again."
              : "Connection timed out. Keep both tabs open on the same network.",
          ),
        ),
      ms,
    );
  }
  private revoke() {
    if (this.owner)
      void signal("cancel", this.key, "", this.owner).catch(() => {});
    this.owner = "";
  }
  close() {
    this.stopped = true;
    this.revoke();
    clearTimeout(this.timer);
    this.peer.close();
  }
  private fail(err: unknown) {
    if (this.stopped) return;
    this.close();
    this.report({
      message:
        err instanceof Error ? err.message : "Unable to transfer the file.",
      error: true,
    });
  }
  private attach(channel: RTCDataChannel) {
    if (this.stopped) {
      channel.close();
      return;
    }
    channel.binaryType = "arraybuffer";
    channel.onclose = () =>
      this.fail(
        new Error("The other device disconnected. Request a new transfer."),
      );
    channel.onerror = () =>
      this.fail(new Error("Transfer interrupted. Try again."));
  }
  async send(file: File) {
    try {
      if (file.size > LIMIT) throw new Error("Choose a file up to 100 MB.");
      const ch = this.peer.createDataChannel("peernest");
      this.attach(ch);
      ch.onopen = () => void this.stream(file, ch).catch((e) => this.fail(e));
      const offer = await local(this.peer, await this.peer.createOffer());
      if (this.stopped) return;
      [this.key, this.owner] = (await signal("create", "", offer)).split(":");
      if (this.stopped) {
        this.revoke();
        return;
      }
      this.watch(600000);
      this.report({ code: this.key, message: "Waiting for the receiver" });
      while (!this.stopped) {
        const answer = await signal("poll", this.key, "", this.owner);
        if (this.stopped) return;
        if (answer) {
          this.watch(30000);
          this.report({ message: "Connecting devices…" });
          await this.peer.setRemoteDescription({ type: "answer", sdp: answer });
          this.revoke();
          return;
        }
        await sleep(900);
      }
    } catch (err) {
      this.fail(err);
    }
  }
  private async stream(file: File, ch: RTCDataChannel) {
    this.watch(60000);
    this.report({ message: "Sending file…", progress: 0 });
    ch.send(JSON.stringify({ name: file.name, size: file.size }));
    const chunk = 16384;
    for (let offset = 0; offset < file.size; offset += chunk) {
      while (ch.bufferedAmount > 1024 * 1024 && !this.stopped) await sleep(15);
      if (this.stopped) return;
      const block = await file.slice(offset, offset + chunk).arrayBuffer();
      ch.send(block);
      if (offset % (chunk * 16) === 0) {
        this.watch(60000);
        this.report({
          message: "Sending file…",
          progress: (offset + block.byteLength) / file.size,
        });
      }
    }
    ch.onmessage = (e) => {
      if (e.data === "received" && !this.stopped) {
        this.report({
          message: "File received by the other device",
          progress: 1,
          complete: true,
        });
        this.close();
      }
    };
    ch.send("done");
  }
  async receive(code: string) {
    try {
      if (!pattern.test(code))
        throw new Error("Enter a valid 10-character code.");
      const offer = await signal("offer", code);
      if (this.stopped) return;
      this.peer.ondatachannel = (e) => this.collect(e.channel);
      await this.peer.setRemoteDescription({ type: "offer", sdp: offer });
      const answer = await local(this.peer, await this.peer.createAnswer());
      if (!this.stopped) await signal("answer", code, answer);
    } catch (err) {
      this.fail(err);
    }
  }
  private collect(ch: RTCDataChannel) {
    this.attach(ch);
    const chunks: ArrayBuffer[] = [];
    let meta: { name: string; size: number } | undefined,
      received = 0;
    ch.onmessage = (e) => {
      if (this.stopped) return;
      try {
        this.watch(60000);
        if (!meta) {
          const data = JSON.parse(e.data);
          if (
            typeof data.name !== "string" ||
            data.name.length > 512 ||
            !Number.isSafeInteger(data.size) ||
            data.size < 0 ||
            data.size > LIMIT
          )
            throw Error("Invalid file metadata.");
          meta = {
            name:
              data.name.replace(/[\\/\u0000-\u001f\u007f]/g, "_") || "download",
            size: data.size,
          };
        } else if (e.data === "done") {
          if (received !== meta.size)
            throw Error("Incomplete transfer. Try again.");
          const result = new File(chunks, meta.name, {
            type: "application/octet-stream",
          });
          ch.send("received");
          this.stopped = true;
          clearTimeout(this.timer);
          this.report({
            message: "Your file is ready",
            result,
            complete: true,
            progress: 1,
          });
          window.setTimeout(() => this.close(), 2000);
        } else {
          const block = e.data;
          if (
            !(block instanceof ArrayBuffer) ||
            block.byteLength !== Math.min(16384, meta.size - received) ||
            !block.byteLength
          )
            throw Error("Invalid file chunk.");
          chunks.push(block);
          received += block.byteLength;
          if (chunks.length % 16 === 0)
            this.report({
              message: "Receiving file…",
              progress: received / meta.size,
            });
        }
      } catch (err) {
        this.fail(err);
      }
    };
  }
}

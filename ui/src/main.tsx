import { createRoot } from "react-dom/client";
import { useState, useRef, useEffect } from "react";
import {
  ArrowUpRight,
  ArrowDownLeft,
  Send,
  Download,
  Check,
  Copy,
  FileText,
  ShieldCheck,
  Timer,
  Wifi,
  Plus,
  HelpCircle,
  X,
} from "lucide-react";
import { Transfer, State, pattern } from "./transfer";
import "./style.css";

function size(n: number) {
  return n < 1024
    ? n + " bytes"
    : n < 1048576
      ? (n / 1024).toFixed(1) + " KiB"
      : (n / 1048576).toFixed(1) + " MiB";
}
function Invite({ code }: { code: string }) {
  const [copy, setCopy] = useState("Copy code"),
    [seconds, setTime] = useState(600);
  useEffect(() => {
    const end = Date.now() + 600000;
    const timer = setInterval(
      () => setTime(Math.max(0, Math.ceil((end - Date.now()) / 1000))),
      1000,
    );
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="invite">
      <small>ONE-TIME CODE</small>
      <output>{code}</output>
      <button
        className="primary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setCopy("Copied");
            setTimeout(() => setCopy("Copy code"), 2000);
          } catch {
            setCopy("Select the code to copy manually");
          }
        }}
      >
        {copy === "Copied" ? <Check /> : <Copy />}
        {copy}
      </button>
      <p>
        Expires in {Math.floor(seconds / 60)}:
        {String(seconds % 60).padStart(2, "0")} · Keep this tab open
      </p>
    </div>
  );
}
function App() {
  const [send, mode] = useState(true),
    [state, update] = useState<State | null>(null),
    [code, setCode] = useState(""),
    [file, pick] = useState<File>(),
    [drag, hover] = useState(false);
  const transfer = useRef<Transfer | null>(null),
    dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => () => transfer.current?.close(), []);
  function reset() {
    transfer.current?.close();
    transfer.current = null;
    pick(undefined);
    update(null);
    setCode("");
    hover(false);
  }
  function begin(f?: File) {
    transfer.current?.close();
    pick(f);
    update({ message: f ? "Creating your code…" : "Connecting to sender…" });
    try {
      const session = new Transfer(update);
      transfer.current = session;
      if (f) void session.send(f);
      else void session.receive(code);
    } catch {
      update({
        error: true,
        message: "WebRTC is unavailable. Use a recent browser.",
      });
    }
  }
  const shown = file || state?.result;
  return (
    <>
      <header>
        <strong>
          <img src="/mark.svg" alt="" />
          PeerNest
        </strong>
        <button className="help" onClick={() => dialog.current?.showModal()}>
          <HelpCircle /> How it works
        </button>
      </header>
      <main>
        <h1>
          Share files <em>directly.</em>
        </h1>
        <p>One file, one code. No account needed.</p>
        <section>
          <div className="tabs">
            {[true, false].map((s) => (
              <button
                key={String(s)}
                aria-pressed={s === send}
                disabled={!!state && !state.complete && !state.error}
                onClick={() => {
                  if (s !== send) {
                    reset();
                    mode(s);
                  }
                }}
              >
                {s ? <ArrowUpRight /> : <ArrowDownLeft />}
                {s ? "Send" : "Receive"}
              </button>
            ))}
          </div>
          {!state ? (
            send ? (
              <label
                className={drag ? "drop drag" : "drop"}
                onDragOver={(e) => {
                  e.preventDefault();
                  hover(true);
                }}
                onDragLeave={() => hover(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  hover(false);
                  if (e.dataTransfer.files.length === 1)
                    begin(e.dataTransfer.files[0]);
                  else
                    update({
                      error: true,
                      message: "Drop one file at a time.",
                    });
                }}
              >
                <input
                  type="file"
                  aria-label="Choose a file"
                  onChange={(e) => {
                    if (e.target.files?.[0]) begin(e.target.files[0]);
                  }}
                />
                <div className="art" aria-hidden>
                  <div />
                  <div />
                  <div>
                    <Send />
                  </div>
                </div>
                <h2>Drop your file here</h2>
                <p>Any file type · Up to 100 MiB</p>
                <span className="primary">
                  <Plus /> Choose file
                </span>
              </label>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  begin();
                }}
              >
                <h2>Receive a file</h2>
                <p>Enter the sender’s 10-character code.</p>
                <input
                  aria-label="Invite code"
                  placeholder="Enter code"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  value={code}
                  onChange={(e) =>
                    setCode(e.target.value.toUpperCase().replace(/[\s-]/g, ""))
                  }
                />
                <button className="primary" disabled={!pattern.test(code)}>
                  <Download />
                  Receive file
                </button>
              </form>
            )
          ) : (
            <div className="status">
              {shown && (
                <div className="file">
                  <FileText />
                  <b dir="auto">{shown.name}</b>
                  <small>{size(shown.size)}</small>
                </div>
              )}
              <h2 role="status" className={state.error ? "error" : ""}>
                {state.message}
              </h2>
              {state.code && <Invite code={state.code} />}
              {state.progress !== undefined && (
                <>
                  <progress value={state.progress} max="1" />
                  <p>{Math.floor(state.progress * 100)}% transferred</p>
                </>
              )}
              {state.result && (
                <button
                  className="primary"
                  onClick={() => {
                    const a = document.createElement("a");
                    a.href = URL.createObjectURL(state.result!);
                    a.download = state.result!.name;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
                  }}
                >
                  <Download />
                  Save file
                </button>
              )}
              <button className="reset" onClick={reset}>
                {state.error
                  ? "Try again"
                  : state.complete
                    ? "Start over"
                    : "Cancel"}
              </button>
            </div>
          )}
          <footer>
            <span>
              <ShieldCheck />
              Direct transfer
            </span>
            <span>
              <Timer />
              10-minute code
            </span>
          </footer>
        </section>
        <aside>
          <Wifi /> Use the same local network and keep both tabs open.
        </aside>
      </main>
      <dialog ref={dialog} aria-label="How it works">
        <button aria-label="Close" onClick={() => dialog.current?.close()}>
          <X />
        </button>
        <h2>How it works</h2>
        <ol>
          <li>Open the same PeerNest site on both devices.</li>
          <li>
            Choose a file under Send. Share the code privately with your
            recipient.
          </li>
          <li>
            On the other device, choose Receive and enter the code. Wait for the
            transfer, then select Save file.
          </li>
        </ol>
        <p>
          Anyone with the code can claim the file first. Only accept files from
          people you trust. The server helps browsers connect. File contents
          travel directly over WebRTC.
        </p>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

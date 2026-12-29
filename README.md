# PeerNest

[![PeerNest checks](https://github.com/0xSHSH/peernest/actions/workflows/ci.yml/badge.svg)](https://github.com/0xSHSH/peernest/actions/workflows/ci.yml)

Send a file between two browsers on a trusted local network. The sender picks a file and shares a single-use code. The recipient enters it, receives the file and chooses where to save it. Neither person needs an account.

![PeerNest send screen](docs/home.png)

## Run locally

From the project root with JDK 17 or 21 installed, run `./start.sh` on macOS or Linux, or `start.bat` on Windows. Alternatively use `docker compose up --build`. The compiled UI is included.

Open [PeerNest](http://127.0.0.1:8787) in two browser windows. For two physical devices, follow the [HTTPS and network setup](DEPLOYMENT.md). Both devices must open the same instance.

1. Under **Send**, choose or drop a file up to 100 MiB.
2. Share the 10-character code privately. It expires in 10 minutes and the first receiver to submit an answer claims it.
3. On the receiving device choose **Receive**, enter the code and press **Receive file**.
4. Keep both tabs open. When the receiver sees **Your file is ready**, select **Save file**. The sender's confirmation means the receiver has the bytes in memory. It does not confirm a disk write.

![Example one-time code from a test session](docs/code.png)

## How it works

The [Java server](src/main/java/p2p/App.java) serves the React UI and exchanges WebRTC session descriptions. It never opens download sockets on user-selected ports. The [browser transfer code](ui/src/transfer.ts) sends file metadata and ordered 16 KiB chunks over an encrypted WebRTC data channel, limits queued data and checks the byte count before acknowledging receipt.

- Anyone with the code can claim a transfer. Verify the recipient separately and share codes through a trusted channel.
- Pending invitations are in memory. Cancel or generate a fresh code if a tab closes. Reloading loses incomplete transfers.
- Direct transfers require compatible browser networking. No TURN relay is configured. Some VPNs and isolated Wi-Fi networks block direct connections.
- File names and contents are untrusted. Only save files you expect. Use HTTPS and a trusted signaling server.

## Build and test

Use Node.js 22 when changing the UI. React and TypeScript are compiled into static assets with esbuild. Commit the updated bundle with any source changes.

```sh
npm ci --prefix ui
npm run build --prefix ui
javac --release 17 -d target/test src/main/java/p2p/App.java tests/SignalTest.java
java -ea -cp target/test p2p.SignalTest
```

For the browser test start PeerNest first, then run these commands in another terminal.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
```

The test uses separate browser sessions, checks downloaded bytes and a Unicode filename, and exercises empty files, cancellation and code reuse. CI rebuilds the UI and runs the tests against Docker.

PeerNest is adapted from the supplied PeerLink project. This version replaces the original local socket relay with browser data channels. [License](LICENSE)


---

If you found this repository useful, you can support [Shanmukh Sharma’s open-source work](https://buymeacoffee.com/shanmukhsharma).

[![Buy me a coffee](https://img.shields.io/badge/Buy_me_a_coffee-FFDD00?style=flat-square&logo=buymeacoffee&logoColor=000000)](https://buymeacoffee.com/shanmukhsharma)

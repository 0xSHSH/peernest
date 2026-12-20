# PeerNest deployment

PeerNest uses one Java process for static files and WebRTC signaling. Run it from the repository root. No database or account is required.

## Local use

Install JDK 17 or 21 and run `./start.sh` on macOS or Linux, or `start.bat` on Windows. Open http://127.0.0.1:8787 in two browser windows. Stop with Ctrl+C.

Docker users can run `docker compose up --build` instead. The Compose file publishes the service only to loopback. Use `docker compose down` to stop it. Check the server at `/health`.

## Two devices

Place an HTTPS reverse proxy in front of the local server using a hostname and certificate trusted by both devices. Forward the entire site to 127.0.0.1:8787, including POST requests and the X-PeerNest and X-Owner headers. Keep the Java port private. For example, a Caddy configuration on a host with a working private DNS name could use the following.

```caddyfile
files.example.test {
    tls internal
    reverse_proxy 127.0.0.1:8787
}
```

Replace the example hostname. Both devices must trust the local certificate authority and reach the proxy. Open the same HTTPS link on both. Loopback addresses always point to the device opening the page.

## Operational limits

- The browser must support WebRTC data channels. There is no TURN relay or public STUN service. Guest Wi-Fi isolation, firewalls, VPNs or separate networks can prevent direct connections.
- A single JVM keeps up to 256 pending rooms in memory. Restarting the server discards pending offers. Each offer or answer is capped at 32 KiB. Use one instance.
- The signaling service sees connection descriptions, including network candidates. Treat invite codes, request URLs and headers as sensitive. Avoid access logs for /api routes.
- This build targets trusted local use. For an internet-facing service, add access controls, rate limiting, resource monitoring and appropriate network traversal infrastructure.
- The UI buffers the received file in memory. Smaller files are preferable on mobile. Files are never automatically opened.

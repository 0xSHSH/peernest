package p2p;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;

/** Single-process rendezvous server. File data travels over the RTC data channel. */
public final class App {
    private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int MAX_SDP = 32768;
    private static final Map<String, Room> rooms = new HashMap<>();
    private static final Path root = Path.of("ui/dist");

    private static final class Room {
        final String owner = UUID.randomUUID().toString();
        final long expiry;
        final String offer;
        String answer;
        Room(String offer, long now) {
            this.offer = offer;
            expiry = now + 600_000;
        }
    }

    record Reply(int status, String text) {}

    static synchronized Reply signal(String action, String code, String owner, String body, long now) {
        rooms.values().removeIf(room -> now >= room.expiry);
        if (action.equals("create")) {
            if (rooms.size() >= 256) return new Reply(503,"Room limit reached. Try again later.");
            String id;
            do {
                var key = new StringBuilder();
                for (int i=0; i<10; i++) key.append(ALPHABET.charAt(RANDOM.nextInt(ALPHABET.length())));
                id = key.toString();
            } while (rooms.containsKey(id));
            Room room = new Room(body, now);
            rooms.put(id,room);
            return new Reply(201, id + ":" + room.owner);
        }
        Room room = rooms.get(code);
        if (room == null) return new Reply(404,"Code expired or invalid. Ask for a fresh code.");
        if (action.equals("offer") || action.equals("answer")) {
            if (room.answer != null) return new Reply(409,"This code has already been used.");
            if (action.equals("offer")) return new Reply(200,room.offer);
            room.answer = body;
            return new Reply(200,"OK");
        }
        if (!room.owner.equals(owner)) return new Reply(403,"Owner required.");
        if (action.equals("cancel")) {
            rooms.remove(code);
            return new Reply(200,"OK");
        }
        if (!action.equals("poll")) return new Reply(404,"Unknown action.");
        if (room.answer == null) return new Reply(200,"");
        return new Reply(200,room.answer);
    }

    static Reply api(HttpExchange x, String path) throws IOException {
        if (!x.getRequestMethod().equals("POST")) return new Reply(405,"POST required.");
        if (!"1".equals(x.getRequestHeaders().getFirst("X-PeerNest"))) return new Reply(403,"Missing client header.");
        String[] parts = path.split("/",-1);
        if (parts.length != 4) return new Reply(404,"Unknown path.");
        byte[] data = x.getRequestBody().readNBytes(MAX_SDP+1);
        if (data.length > MAX_SDP) return new Reply(413,"Description too large.");
        String sdp = new String(data, StandardCharsets.UTF_8);
        if ((parts[2].equals("create") || parts[2].equals("answer")) && !sdp.startsWith("v=0"))
            return new Reply(400,"Invalid session description.");
        return signal(parts[2],parts[3],x.getRequestHeaders().getFirst("X-Owner"),sdp,System.currentTimeMillis());
    }

    static void handle(HttpExchange x) throws IOException {
        try (x) {
            String path = x.getRequestURI().getPath();
            var headers = x.getResponseHeaders();
            headers.set("Cache-Control","no-store");
            headers.set("X-Content-Type-Options","nosniff");
            headers.set("Referrer-Policy","no-referrer");
            headers.set("Content-Security-Policy","default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
            byte[] bytes;
            int status = 200;
            String type = "text/plain; charset=utf-8";
            if (path.startsWith("/api/")) {
                Reply reply = api(x,path);
                bytes = reply.text().getBytes(StandardCharsets.UTF_8);
                status = reply.status();
            } else if (path.equals("/health")) {
                bytes = "ok".getBytes(StandardCharsets.UTF_8);
            } else if (path.equals("/") || path.matches("/(main[.](js|css)|[a-zA-Z0-9-]+[.]woff2|mark[.]svg)")) {
                Path file = path.equals("/") ? Path.of("ui/index.html") : root.resolve(path.substring(1));
                if (!Files.isRegularFile(file)) { x.sendResponseHeaders(404,-1); return; }
                type = path.equals("/") ? "text/html; charset=utf-8" : path.endsWith(".js") ?
                    "text/javascript" : path.endsWith(".css") ? "text/css" :
                    path.endsWith(".svg") ? "image/svg+xml" : "font/woff2";
                bytes = Files.readAllBytes(file);
            } else {
                x.sendResponseHeaders(404,-1);
                return;
            }
            headers.set("Content-Type",type);
            x.sendResponseHeaders(status, bytes.length);
            x.getResponseBody().write(bytes);
        }
    }

    public static void main(String[] args) throws IOException {
        String host = System.getenv().getOrDefault("HOST","127.0.0.1");
        int port = Integer.parseInt(System.getenv().getOrDefault("PORT","8787"));
        var server = HttpServer.create(new InetSocketAddress(host,port),64);
        server.createContext("/",App::handle);
        var pool = Executors.newFixedThreadPool(12);
        server.setExecutor(pool);
        var timer = Executors.newSingleThreadScheduledExecutor();
        timer.scheduleAtFixedRate(App::clean, 10, 10, java.util.concurrent.TimeUnit.SECONDS);
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            server.stop(0);
            timer.shutdownNow();
            pool.shutdownNow();
        }));
        server.start();
        System.out.println("PeerNest running at http://" + host + ":" + port);
    }

    private static synchronized void clean() {
        rooms.values().removeIf(room -> System.currentTimeMillis() >= room.expiry);
    }
}

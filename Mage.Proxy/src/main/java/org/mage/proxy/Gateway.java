package org.mage.proxy;

import org.java_websocket.WebSocket;
import org.java_websocket.drafts.Draft;
import org.java_websocket.drafts.Draft_6455;
import org.java_websocket.extensions.permessage_deflate.PerMessageDeflateExtension;
import org.java_websocket.handshake.ClientHandshake;
import org.java_websocket.server.WebSocketServer;

import java.net.InetSocketAddress;
import java.net.URI;
import java.util.ArrayDeque;
import java.util.Collections;
import java.util.Deque;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Collection;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * WebSocket server: transport between the web client and the proxy logic.
 * <p>
 * Seguridad local-first (todo aplicado en el transporte):
 * - bind a 127.0.0.1 por defecto (configurable con --bind)
 * - rechazo de orígenes WebSocket que no sean localhost (o --allowedOrigins)
 * - límite de tamaño de mensaje y de frecuencia por conexión
 */
public class Gateway extends WebSocketServer {

    private static final Logger logger = Logger.getLogger(Gateway.class.getName());
    private final Config config;
    /** conn -> su ProxyClient (sesión propia o compartida por cuenta). */
    private final Map<WebSocket, ProxyClient> byConn = Collections.synchronizedMap(new IdentityHashMap<WebSocket, ProxyClient>());
    /** {@link ProxyClient#sessionKey} -> ProxyClient conectado (para re-adjuntar ventanas de la misma cuenta). */
    private final Map<String, ProxyClient> byAccount = new ConcurrentHashMap<>();
    /** The profile pictures every session tells its viewers about (APR-7). */
    private final AvatarBook avatars = new AvatarBook();

    /** recuento de mensajes por conexión (ventana deslizante de 1 s) */
    private final Map<WebSocket, String> connIp = Collections.synchronizedMap(new IdentityHashMap<WebSocket, String>());

    /** WebSocket transport errors, only to throttle the log: one stack, then one line per minute. */
    private volatile int wsErrors = 0;

    public String ipOf(WebSocket conn) {
        String ip = connIp.get(conn);
        return ip == null ? "" : ip;
    }

    private static boolean isLoopback(WebSocket conn) {
        InetSocketAddress a = conn.getRemoteSocketAddress();
        return a != null && a.getAddress() != null && a.getAddress().isLoopbackAddress();
    }

    private static boolean isForwarded(ClientHandshake handshake) {
        return handshake.hasFieldValue("CF-Connecting-IP") || handshake.hasFieldValue("X-Forwarded-For");
    }

    private static String clientIp(WebSocket conn, ClientHandshake handshake) {
        InetSocketAddress a = conn.getRemoteSocketAddress();
        boolean local = isLoopback(conn);
        // Cloudflare appends to an X-Forwarded-For the client sent, so its first entry can be
        // forged; CF-Connecting-IP is always overwritten with the real address
        if (local && handshake.hasFieldValue("CF-Connecting-IP")) {
            String cf = handshake.getFieldValue("CF-Connecting-IP").trim();
            if (!cf.isEmpty()) {
                return forLog(cf);
            }
        }
        String fwd = local && handshake.hasFieldValue("X-Forwarded-For") ? handshake.getFieldValue("X-Forwarded-For") : "";
        String first = fwd.split(",", -1)[0].trim();
        if (!first.isEmpty()) {
            return forLog(first);
        }
        return a == null || a.getAddress() == null ? "" : a.getAddress().getHostAddress();
    }

    static String forLog(String value) {
        return value == null ? null : value.replaceAll("\\p{Cntrl}", "");
    }

    /** Connections whose page announced it is closing ({@code leaving}). */
    private final Set<WebSocket> leaving = Collections.newSetFromMap(Collections.synchronizedMap(new IdentityHashMap<WebSocket, Boolean>()));

    private final Map<WebSocket, Deque<Long>> messageTimes =
            Collections.synchronizedMap(new IdentityHashMap<WebSocket, Deque<Long>>());

    public Gateway(Config config) {
        this(config, config.getWsPort());
    }

    public Gateway(Config config, int port) {
        super(new InetSocketAddress(config.getBindAddress(), port), drafts());
        this.config = config;
        this.simRoster = SimRoster.fromConfig(config);
        this.reportQuotas = new ReportSink.Quotas(config);
        setReuseAddr(true);
    }

    private final SimRoster simRoster;
    private final ReportSink.Quotas reportQuotas;

    ReportSink.Quotas reportQuotas() {
        return reportQuotas;
    }
    private final java.util.concurrent.ScheduledExecutorService rosterTimer =
            java.util.concurrent.Executors.newSingleThreadScheduledExecutor(r -> {
                Thread t = new Thread(r, "sim-roster");
                t.setDaemon(true);
                return t;
            });

    /** SIM seats kept across proxy restarts (shared by every session of this proxy). */
    public SimRoster simRoster() {
        return simRoster;
    }

    /**
     * permessage-deflate: a GameView frame is ~200 KB of repetitive JSON (800 KB with many
     * tokens) and shrinks ~10-50x, which is most of the latency of a remote player. Clients
     * that do not offer the extension still connect uncompressed.
     */
    static List<Draft> drafts() {
        return Collections.<Draft>singletonList(new Draft_6455(new PerMessageDeflateExtension()));
    }

    public Config getConfig() {
        return config;
    }

    public void registerSession(String key, ProxyClient pc) {
        byAccount.put(key, pc);
    }

    public void unregisterSession(String key, ProxyClient pc) {
        byAccount.remove(key, pc);
    }

    public ProxyClient findSession(String key) {
        return byAccount.get(key);
    }

    AvatarBook avatars() {
        return avatars;
    }

    public java.util.Collection<ProxyClient> getSessions() {
        return byAccount.values();
    }

    /**
     * Clients built since start, and how many of them have already been released. The difference
     * is the leak detector: a client that is neither alive nor disposed owns six non-daemon
     * threads and nothing ever reaches it again. Counted from the {@link ProxyClient} constructor
     * and from {@link ProxyClient#dispose()}, not from {@link #newClient()}, so a test double (or a
     * future factory) cannot make the counters drift from the resources they describe.
     */
    private final java.util.concurrent.atomic.AtomicLong clientsCreated =
            new java.util.concurrent.atomic.AtomicLong();
    private final java.util.concurrent.atomic.AtomicLong clientsDisposed =
            new java.util.concurrent.atomic.AtomicLong();
    private volatile int peakThreads = 0;

    void clientCreated() {
        clientsCreated.incrementAndGet();
    }

    void clientDisposed() {
        clientsDisposed.incrementAndGet();
    }

    /**
     * The statistics session owns one client that no WebSocket and no account key reaches. The
     * watchdog counts it as reachable, so its one live client does not read as a leak.
     */
    private volatile ProxyClient serviceClient;

    void setServiceClient(ProxyClient client) {
        serviceClient = client;
    }

    /**
     * One line per minute on the existing roster tick.
     *
     * <p>{@code clientsAlive} is the number to read across ticks: a session that is playing
     * accounts for one, a client released after a failed login for none, so anything that climbs
     * while the connection count does not is a client nothing ever reached. The warning fires on
     * that shape rather than on any single transient, because a client stays registered on its
     * (still open) socket for a moment after a rejected login - flagging that would be noise.
     */
    private void watchdogTick() {
        int threads = java.lang.management.ManagementFactory.getThreadMXBean().getThreadCount();
        if (threads > peakThreads) {
            peakThreads = threads;
        }
        long created = clientsCreated.get();
        long disposed = clientsDisposed.get();
        long alive = created - disposed;
        int open;
        synchronized (byConn) {
            open = byConn.size();
        }
        int accounts = byAccount.size();
        logger.info("watchdog: threads=" + threads + " (peak " + peakThreads + "), openConns=" + open
                + ", accounts=" + accounts + ", clientsAlive=" + alive + " (created=" + created
                + " disposed=" + disposed + "), wsErrors=" + wsErrors + ", cardDb=" + DeckValidation.getState());
        ProxyClient stats = serviceClient;
        int reachable = accounts + open + (stats != null && !stats.isReleased() ? 1 : 0);
        if (alive > reachable + 5) {
            logger.warning("watchdog: " + alive + " clients alive but only " + reachable
                    + " reachable through an account key or a connection; the difference holds six "
                    + "non-daemon threads each and will not be released until the proxy restarts");
        }
    }

    /**
     * Runtime counters for the admin endpoint: everything here was already derivable from state
     * the process keeps, and each missing one has cost a debugging session (a thread count that
     * showed a leak nobody could see, a card database that silently failed).
     */
    com.google.gson.JsonObject runtime() {
        com.google.gson.JsonObject out = new com.google.gson.JsonObject();
        java.lang.management.MemoryMXBean heap = java.lang.management.ManagementFactory.getMemoryMXBean();
        out.addProperty("threads", java.lang.management.ManagementFactory.getThreadMXBean().getThreadCount());
        out.addProperty("peakThreads", peakThreads);
        out.addProperty("heapUsedBytes", heap.getHeapMemoryUsage().getUsed());
        out.addProperty("heapMaxBytes", heap.getHeapMemoryUsage().getMax());
        out.addProperty("gcCount", java.lang.management.ManagementFactory.getGarbageCollectorMXBeans().stream()
                .mapToLong(java.lang.management.GarbageCollectorMXBean::getCollectionCount).sum());
        out.addProperty("clientsCreated", clientsCreated.get());
        out.addProperty("clientsDisposed", clientsDisposed.get());
        out.addProperty("clientsAlive", clientsCreated.get() - clientsDisposed.get());
        out.addProperty("accountsRegistered", byAccount.size());
        out.addProperty("wsErrors", wsErrors);
        out.addProperty("cardDb", DeckValidation.getState().name());
        out.addProperty("deckImportsInFlight", OnlineDeckCommands.inFlight());
        return out;
    }

    /** Per-session state, for the sessions that are stuck rather than the ones that are missing. */
    com.google.gson.JsonArray sessionsDetail() {
        com.google.gson.JsonArray out = new com.google.gson.JsonArray();
        for (ProxyClient pc : byConn.values()) {
            out.add(pc.diagnostics());
        }
        return out;
    }

    @Override
    public void onOpen(WebSocket conn, ClientHandshake handshake) {
        String origin = handshake.getFieldValue("Origin");
        String ip = clientIp(conn, handshake);
        if (!originAllowed(origin)) {
            Activity.wsRejected(ip, forLog(origin));
            System.err.println("[proxy] ws rejected origin=" + forLog(origin));
            conn.close(1008, "origin not allowed");
            return;
        }
        // a process on this machine (the Manabrew bridge, the test scripts) speaks for many players
        boolean limited = !isLoopback(conn) || isForwarded(handshake);
        if (!admit(conn, ip, limited ? config.getMaxConnectionsPerIp() : 0)) {
            Activity.wsRejected(ip, forLog(origin));
            System.err.println("[proxy] ws rejected: too many connections from " + ip);
            conn.close(1008, "too many connections");
            return;
        }
        conn.setAttachment(new Object());
        Activity.wsOpen(ip, origin);
        // Lazy: la sesión se crea en handleConnect (al recibir `connect`), para poder
        // re-adjuntar la conexión a una sesión existente de la misma cuenta.
        sendReady(conn);
    }

    /** Registers the connection unless its address already holds {@code max} of them (0 = no limit). */
    private boolean admit(WebSocket conn, String ip, int max) {
        synchronized (connIp) {
            if (max > 0 && Collections.frequency(connIp.values(), ip) >= max) {
                return false;
            }
            connIp.put(conn, ip);
            return true;
        }
    }

    @Override
    public void onClose(WebSocket conn, int code, String reason, boolean remote) {
        messageTimes.remove(conn);
        boolean left = leaving.remove(conn);
        ProxyClient pc = byConn.remove(conn);
        if (pc != null) {
            pc.onClientClose(conn, left);
            // a client that never held a session (failed login, or a link that could not be
            // restored) has nothing left to serve and no grace timer to run, so its threads
            // would otherwise outlive the WebSocket for the life of the process
            if (pc.isDisposable()) {
                pc.disposeSoon();
            }
        }
        String ip = connIp.remove(conn);
        if (ip != null) {
            Activity.wsClose(ip, pc == null ? null : pc.getActivityUser(), code);
        }
        System.err.println("[proxy] ws close: " + conn.getRemoteSocketAddress() + " code=" + code + " reason='" + reason + "'");
    }

    @Override
    public void onMessage(WebSocket conn, String message) {
        if (!rateLimit(conn)) {
            conn.close(1008, "message rate limit exceeded");
            return;
        }
        if (message.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > config.getMaxMessageBytes()) {
            conn.close(1009, "message too large");
            return;
        }
        if (isLeaving(message)) {
            // the page is closing: no answer, its socket closes right after
            leaving.add(conn);
            return;
        }
        String pingRequestId = pingRequestId(message);
        if (pingRequestId != null) {
            // answered here, never queued behind a slow command of the session
            // (the web heartbeat would take a busy queue for a dead socket)
            send(conn, ProxyProtocol.resultJson("ping", pingRequestId, true, null, "pong"));
            return;
        }
        ProxyClient pc = byConn.get(conn);
        if (pc != null && !pc.isReleased()) {
            pc.onClientMessage(conn, message);
            return;
        }
        if (pc != null) {
            byConn.remove(conn, pc);
        }
        // Pre-auth: solo se acepta `connect` (y `ping`, keep-alive público).
        String action = "";
        String requestId = "";
        try {
            JsonObject cmd = JsonParser.parseString(message).getAsJsonObject();
            action = cmd.has("action") ? cmd.get("action").getAsString() : "";
            if (cmd.has("requestId") && cmd.get("requestId").isJsonPrimitive()) {
                requestId = cmd.get("requestId").getAsString();
            }
        } catch (Exception ex) {
            send(conn, ProxyProtocol.resultJson("", "", false, ProxyProtocol.ERR_BAD_JSON, "Bad JSON"));
            return;
        }
        if ("connect".equals(action)) {
            handleConnect(conn, message);
        } else {
            send(conn, ProxyProtocol.resultJson(action, requestId, false, ProxyProtocol.ERR_NOT_AUTHORIZED, "send connect first"));
        }
    }

    @Override
    public void onError(WebSocket conn, Exception ex) {
        // A bind failure is not a degraded proxy, it is a corpse: the process would keep answering
        // HTTP (and report /ready) while another process owns the WebSocket port, which reads as
        // every script failing in a different way. Refuse to look alive.
        if (ex instanceof java.net.BindException) {
            logger.log(Level.SEVERE, "cannot bind the WebSocket port " + config.getWsPort()
                    + " (another proxy still holds it?); exiting instead of running half-alive", ex);
            System.exit(1);
        }
        // A client that desyncs or drops can raise this on every frame, and System.err has no
        // rotation: the raw exception text alone also hides the cause. First one with its stack,
        // then one line per minute, the same shape as the lobby publish throttle.
        String where = conn == null ? "no connection" : String.valueOf(conn.getRemoteSocketAddress());
        wsErrors++;
        if (wsErrors == 1) {
            logger.log(Level.SEVERE, "WebSocket error on " + where, ex);
        } else if (wsErrors % 30 == 0) {
            logger.log(Level.WARNING, "WebSocket errors still coming (" + wsErrors + " so far, last on "
                    + where + "): " + ex);
        }
    }

    @Override
    public void onStart() {
        rosterTimer.scheduleWithFixedDelay(simRoster::touch, 60, 60, java.util.concurrent.TimeUnit.SECONDS);
        rosterTimer.scheduleWithFixedDelay(this::watchdogTick, 60, 60, java.util.concurrent.TimeUnit.SECONDS);
    }

    /**
     * The only way a frame leaves the proxy. Sends to one connection are serialized: with
     * permessage-deflate the connection's Deflater is not thread-safe, and the command, callback,
     * lobby and WebSocket threads all write to the same connection. The lock is a private object
     * (the connection's attachment), never the connection itself: Java-WebSocket holds that
     * monitor while it runs onClose, and a sender waiting on it under a session lock deadlocks
     * the whole WebSocket server.
     */
    public void send(WebSocket conn, String json) {
        if (conn == null) {
            return;
        }
        Object lock = conn.getAttachment();
        synchronized (lock != null ? lock : fallbackSendLock) {
            if (conn.isOpen()) {
                conn.send(json);
            }
        }
    }

    private final Object fallbackSendLock = new Object();

    private final Object accountLock = new Object();

    /** Intercepta `connect` para decidir create-vs-attach antes de crear la sesión. */
    private void handleConnect(WebSocket conn, String message) {
        String requestId = "";
        String host;
        int port;
        String username;
        String password;
        String resumeStream;
        long resumeSeq;
        int avatarId;
        try {
            JsonObject cmd = JsonParser.parseString(message).getAsJsonObject();
            if (cmd.has("requestId") && cmd.get("requestId").isJsonPrimitive()) {
                requestId = cmd.get("requestId").getAsString();
            }
            JsonObject args = cmd.has("args") && cmd.get("args").isJsonObject()
                    ? cmd.getAsJsonObject("args") : new JsonObject();
            host = args.has("host") ? args.get("host").getAsString() : config.getServerHost();
            port = args.has("port") ? args.get("port").getAsInt() : config.getServerPort();
            username = args.has("username") ? args.get("username").getAsString() : config.getUsername();
            password = ProxyClient.credential(JsonArgs.str(args, "password", config.getPassword()), args);
            resumeStream = ProxyClient.resumeStream(args);
            resumeSeq = ProxyClient.resumeSeq(args);
            avatarId = JsonArgs.getInt(args, "avatarId", 0);
        } catch (Exception ex) {
            send(conn, ProxyProtocol.resultJson("connect", requestId, false, ProxyProtocol.ERR_BAD_JSON, "Bad JSON: " + ex.getMessage()));
            return;
        }
        if (!config.isServerAllowed(host, port)) {
            send(conn, ProxyProtocol.resultJson("connect", requestId, false, ProxyProtocol.ERR_SERVER_NOT_ALLOWED,
                    "This proxy does not connect to " + forLog(host) + ":" + port));
            return;
        }
        DeckValidation.State dbState = DeckValidation.getState();
        if (dbState == DeckValidation.State.NOT_STARTED || dbState == DeckValidation.State.BUILDING) {
            send(conn, ProxyProtocol.resultJson("connect", requestId, false, ProxyProtocol.ERR_WARMING_UP,
                    "Proxy is still loading card data, retry in a few seconds"));
            return;
        }
        host = ProxyClient.normalizeHost(host);
        String key = ProxyClient.sessionKey(host, port, username);
        ProxyClient existing;
        ProxyClient pc = null;
        ProxyClient previous;
        synchronized (accountLock) {
            previous = byAccount.get(key);
            existing = previous;
            if (existing == null && config.getMaxSessions() > 0 && byAccount.size() >= config.getMaxSessions()) {
                logger.warning("connect: refused, the proxy already holds " + byAccount.size() + " sessions");
                send(conn, ProxyProtocol.resultJson("connect", requestId, false, ProxyProtocol.ERR_PROXY_FULL,
                        "This proxy is full, try again later"));
                return;
            }
            if (existing == null || !joinable(existing, host, port, username)) {
                ProxyClient fresh = newClient();
                boolean swapped = previous != null && byAccount.replace(key, previous, fresh);
                ProxyClient holder = swapped ? null : byAccount.putIfAbsent(key, fresh);
                if (holder == null) {
                    pc = fresh;
                } else {
                    fresh.dispose();
                    existing = holder;
                }
            }
        }
        if (pc != null) {
            logger.info("connect: NEW ProxyClient key=" + key + " (existing="
                    + (previous == null ? "null" : ("connected=" + previous.isConnected()
                            + " sameSession=" + previous.isSameSession(host, port, username))) + ")");
            byConn.put(conn, pc);
            // registered before its login ends: a second connect of this account meanwhile (a
            // retry, another tab) queues behind this login and attaches to it instead of opening a
            // second server session that would kick this one out (and be kicked back by its relink)
            pc.onClientMessage(conn, message);
            return;
        }
        if ((existing.isConnected() || existing.isRelinking()) && existing.isSameSession(host, port, username)) {
            if (!existing.sameAccountPassword(password) && !existing.resumesStream(resumeStream)) {
                logger.info("connect: refused a second window of key=" + key + " with another password");
                Activity.login(username, ipOf(conn), host, port, false, "wrong password", false);
                send(conn, ProxyProtocol.resultJson("connect", requestId, false, ProxyProtocol.ERR_PASSWORD, "wrong password"));
                return;
            }
            // a session that is logging in again after losing the server keeps its clients:
            // they get the relink progress and the restored games on the same stream
            logger.info("connect: attach conn to existing session key=" + key);
            byConn.put(conn, existing);
            existing.adoptAvatar(avatarId, resumeStream);
            existing.attach(conn, requestId, resumeStream, resumeSeq);
            Activity.login(username, ipOf(conn), host, port, true, null, true);
            return;
        }
        // its XMage session was closed keeping the tables (grace period, lost server link):
        // logging in again through the same client restores the games with their bots
        if (existing.hasPassword() && !existing.sameAccountPassword(password)) {
            logger.info("connect: refused a re-login through the idle client of key=" + key + " with another password");
            Activity.login(username, ipOf(conn), host, port, false, "wrong password", false);
            send(conn, ProxyProtocol.resultJson("connect", requestId, false, ProxyProtocol.ERR_PASSWORD, "wrong password"));
            return;
        }
        logger.info("connect: re-login through the idle client of key=" + key);
        byConn.put(conn, existing);
        existing.onClientMessage(conn, message);
    }

    private static boolean joinable(ProxyClient existing, String host, int port, String username) {
        boolean loggedIn = (existing.isConnected() || existing.isRelinking()) && existing.isSameSession(host, port, username);
        return loggedIn || !existing.isConnected() && !existing.isReleased();
    }

    /** A {@code leaving} notice: the page is being closed or navigated away. */
    static boolean isLeaving(String message) {
        if (!message.contains("\"leaving\"")) {
            return false;
        }
        try {
            JsonObject cmd = JsonParser.parseString(message).getAsJsonObject();
            return cmd.has("action") && "leaving".equals(cmd.get("action").getAsString());
        } catch (Exception ex) {
            return false;
        }
    }

    ProxyClient newClient() {
        return new ProxyClient(config, this);
    }

    /** requestId of a `ping` command ("" when it has none), or null for any other message. */
    static String pingRequestId(String message) {
        if (!message.contains("\"ping\"")) {
            return null;
        }
        try {
            JsonObject cmd = JsonParser.parseString(message).getAsJsonObject();
            if (!cmd.has("action") || !"ping".equals(cmd.get("action").getAsString())) {
                return null;
            }
            return cmd.has("requestId") && cmd.get("requestId").isJsonPrimitive() ? cmd.get("requestId").getAsString() : "";
        } catch (Exception ex) {
            return null;
        }
    }

    private void sendReady(WebSocket conn) {
        JsonObject ev = new JsonObject();
        ev.addProperty("type", "info");
        ev.addProperty("message", "Proxy ready. Send {\"action\":\"connect\",...} to log in.");
        send(conn, ev.toString());
    }

    /**
     * Permite conexiones sin Origin (node/self-test) y orígenes de localhost.
     * Si --allowedOrigins está definido, solo se aceptan esos valores exactos.
     * <p>
     * El launcher de escritorio (Tauri) cuenta como "localhost" aunque su
     * Origin no lo sea literalmente: en macOS/Linux usa el esquema custom
     * {@code tauri://localhost} (host ya "localhost"), pero en Windows
     * WebView2 no soporta esquemas custom y Tauri sirve la app vía un
     * "virtual host" {@code http://tauri.localhost} — mismo proceso local,
     * pero con host distinto — por eso se acepta explícitamente además del
     * propio "localhost".
     */
    boolean originAllowed(String origin) {
        if (origin == null || origin.isEmpty()) {
            return true;
        }
        Set<String> allowed = config.getAllowedOrigins();
        if (!allowed.isEmpty()) {
            return allowed.contains(origin);
        }
        try {
            String host = new URI(origin).getHost();
            if (host == null) {
                return false;
            }
            String h = host.toLowerCase(Locale.ROOT);
            return h.equals("localhost") || h.equals("127.0.0.1") || h.equals("::1")
                    || h.equals("tauri.localhost") || h.equals("ipc.localhost");
        } catch (Exception ex) {
            return false;
        }
    }

    private boolean rateLimit(WebSocket conn) {
        int max = config.getMaxMessagesPerSecond();
        if (max <= 0) {
            return true;
        }
        long now = System.currentTimeMillis();
        Deque<Long> times;
        synchronized (messageTimes) {
            times = messageTimes.get(conn);
            if (times == null) {
                times = new ArrayDeque<>();
                messageTimes.put(conn, times);
            }
        }
        synchronized (times) {
            while (!times.isEmpty() && now - times.peekFirst() > 1000) {
                times.pollFirst();
            }
            if (times.size() >= max) {
                return false;
            }
            times.addLast(now);
            return true;
        }
    }
}

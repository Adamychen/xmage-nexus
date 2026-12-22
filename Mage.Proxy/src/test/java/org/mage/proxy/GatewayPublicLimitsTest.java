package org.mage.proxy;

import com.google.gson.JsonObject;
import org.java_websocket.WebSocket;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** What a proxy open to the internet refuses: other servers, other people's sessions, one session too many. */
class GatewayPublicLimitsTest {

    /** A client whose login never reaches a server: it only records what it was handed. */
    static final class FakeClient extends ProxyClient {
        final List<WebSocket> handed = new ArrayList<>();
        final List<WebSocket> attached = new ArrayList<>();
        boolean live = false;

        FakeClient(Gateway gateway) {
            super(gateway.getConfig(), gateway);
        }

        @Override
        public void onClientMessage(WebSocket conn, String message) {
            handed.add(conn);
        }

        @Override
        public boolean isConnected() {
            return live;
        }

        @Override
        public boolean isSameSession(String host, int port, String username) {
            return live;
        }

        @Override
        public void attach(WebSocket conn, String requestId, String resumeStreamId, long resumeSeq) {
            attached.add(conn);
        }
    }

    static final class LimitedGateway extends ProxyClientStreamTest.RecordingGateway {
        final List<FakeClient> created = new ArrayList<>();

        LimitedGateway(String... args) {
            super(args);
        }

        @Override
        ProxyClient newClient() {
            FakeClient client = new FakeClient(this);
            created.add(client);
            return client;
        }
    }

    private final LimitedGateway gateway = new LimitedGateway("--wsPort", "0", "--simRoster", "none",
            "--allowedServers", "beta.xmage.today", "--maxSessions", "2");
    private final List<ProxyClient> clients = new ArrayList<>();
    private AtomicReference<DeckValidation.State> state;
    private DeckValidation.State before;

    @SuppressWarnings("unchecked")
    @BeforeEach
    void cardDataReady() throws Exception {
        Field f = DeckValidation.class.getDeclaredField("STATE");
        f.setAccessible(true);
        state = (AtomicReference<DeckValidation.State>) f.get(null);
        before = state.get();
        state.set(DeckValidation.State.FAILED);
    }

    @AfterEach
    void restore() {
        state.set(before);
        gateway.created.forEach(ProxyClient::shutdown);
        clients.forEach(ProxyClient::shutdown);
    }

    private static WebSocket conn() {
        return (WebSocket) Proxy.newProxyInstance(WebSocket.class.getClassLoader(), new Class<?>[]{WebSocket.class},
                (proxy, method, args) -> {
                    if (method.getName().equals("equals")) {
                        return proxy == args[0];
                    }
                    if (method.getName().equals("hashCode")) {
                        return System.identityHashCode(proxy);
                    }
                    return method.getReturnType() == boolean.class ? Boolean.TRUE : null;
                });
    }

    private static String connect(String host, String username, String secret) {
        JsonObject args = new JsonObject();
        args.addProperty("host", host);
        args.addProperty("port", 17171);
        args.addProperty("username", username);
        args.addProperty("password", "");
        if (secret != null) {
            args.addProperty("sessionSecret", secret);
        }
        JsonObject cmd = new JsonObject();
        cmd.addProperty("requestId", "c");
        cmd.addProperty("action", "connect");
        cmd.add("args", args);
        return cmd.toString();
    }

    private String errorOf(WebSocket conn) {
        List<JsonObject> frames = gateway.to(conn);
        return frames.isEmpty() ? null : frames.get(frames.size() - 1).get("errorCode").getAsString();
    }

    private FakeClient session(String username, String secret, boolean live) throws Exception {
        FakeClient client = new FakeClient(gateway);
        clients.add(client);
        client.live = live;
        JsonObject args = new JsonObject();
        if (secret != null) {
            args.addProperty("sessionSecret", secret);
        }
        Method digest = ProxyClient.class.getDeclaredMethod("passwordDigest", String.class);
        digest.setAccessible(true);
        Field hash = ProxyClient.class.getDeclaredField("passwordHash");
        hash.setAccessible(true);
        hash.set(client, digest.invoke(client, ProxyClient.credential("", args)));
        gateway.registerSession(ProxyClient.sessionKey("beta.xmage.today", 17171, username), client);
        return client;
    }

    @Test
    void aServerOutsideTheListIsRefusedBeforeAnyClientExists() {
        WebSocket page = conn();
        gateway.onMessage(page, connect("192.168.1.1", "alice", null));

        assertEquals("SERVER_NOT_ALLOWED", errorOf(page));
        assertEquals(0, gateway.created.size());
    }

    @Test
    void aSecondConnectOnTheSameSocketCannotLeaveTheList() throws Exception {
        ProxyClient real = new ProxyClient(gateway.getConfig(), gateway);
        clients.add(real);
        WebSocket page = conn();
        real.onClientMessage(page, connect("192.168.1.1", "alice", null));

        long deadline = System.currentTimeMillis() + 5000;
        while (gateway.to(page).isEmpty() && System.currentTimeMillis() < deadline) {
            Thread.sleep(10);
        }
        assertEquals("SERVER_NOT_ALLOWED", errorOf(page));
    }

    @Test
    void aFullProxyRefusesANewSessionAndKeepsServingTheOnesItHas() throws Exception {
        FakeClient alice = session("alice", null, true);
        session("bob", null, true);

        WebSocket carol = conn();
        gateway.onMessage(carol, connect("beta.xmage.today", "carol", null));
        assertEquals("PROXY_FULL", errorOf(carol));
        assertEquals(0, gateway.created.size());

        WebSocket reload = conn();
        gateway.onMessage(reload, connect("beta.xmage.today", "alice", null));
        assertTrue(alice.attached.contains(reload), "a reload is not a new session");
    }

    @Test
    void aPasswordlessSessionWithASecretIsNotSharedByNameAlone() throws Exception {
        FakeClient alice = session("alice", "s3cret", true);

        for (String guess : new String[]{null, "other"}) {
            WebSocket stranger = conn();
            gateway.onMessage(stranger, connect("beta.xmage.today", "alice", guess));
            assertEquals("PASSWORD", errorOf(stranger));
        }
        assertEquals(0, alice.attached.size());

        WebSocket owner = conn();
        gateway.onMessage(owner, connect("beta.xmage.today", "alice", "s3cret"));
        assertTrue(alice.attached.contains(owner));
    }

    @Test
    void theSecretAlsoGuardsTheSessionInItsGracePeriod() throws Exception {
        FakeClient idle = session("alice", "s3cret", false);

        WebSocket stranger = conn();
        gateway.onMessage(stranger, connect("beta.xmage.today", "alice", null));
        assertEquals("PASSWORD", errorOf(stranger));
        assertEquals(0, idle.handed.size());

        WebSocket owner = conn();
        gateway.onMessage(owner, connect("beta.xmage.today", "alice", "s3cret"));
        assertTrue(idle.handed.contains(owner));
    }

    @Test
    void withoutASecretTheSecondWindowStillAttaches() throws Exception {
        FakeClient alice = session("alice", null, true);

        WebSocket window = conn();
        gateway.onMessage(window, connect("beta.xmage.today", "alice", null));
        assertTrue(alice.attached.contains(window));
    }
}

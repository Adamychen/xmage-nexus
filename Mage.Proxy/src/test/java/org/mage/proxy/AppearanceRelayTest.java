package org.mage.proxy;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import mage.interfaces.callback.ClientCallback;
import mage.interfaces.callback.ClientCallbackMethod;
import mage.players.net.UserData;
import mage.remote.Connection;
import mage.view.GameClientMessage;
import mage.view.GameView;
import mage.view.PlayerView;
import org.java_websocket.WebSocket;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * APR-6 and BRD-72 on a server that blanks {@code userIdStr} in every PlayerView (XMage 1.4.64):
 * the views below are the ones such a server sends, with the field empty for every seat.
 */
class AppearanceRelayTest {

    private static final String HOST = "beta.xmage.today";
    private static final int PORT = 17171;
    private static final UUID GAME = UUID.fromString("00000000-0000-0000-0000-0000000000aa");
    private static final String TOKEN = "nxs1;slv=nebula;mat=ember";

    private final ProxyClientStreamTest.RecordingGateway gateway = new ProxyClientStreamTest.RecordingGateway();
    private final List<ProxyClient> clients = new ArrayList<>();
    private ProxyClient alice;
    private ProxyClient bob;

    @BeforeEach
    void twoPlayers() throws Exception {
        alice = login("Alice", HOST);
        bob = login("Bob", HOST);
    }

    @AfterEach
    void stop() {
        clients.forEach(ProxyClient::shutdown);
    }

    @Test
    void theRivalAndASpectatorReceiveTheTokenTheServerDropped() throws Exception {
        ProxyClient watcher = login("Carol", HOST);
        alice.withConnectionProfile(UserData.getDefaultUserDataView(), TOKEN);

        assertEquals(TOKEN, declaredBy("Alice", seenBy(bob, view("Alice", "Bob"))));
        assertEquals(TOKEN, declaredBy("Alice", seenBy(watcher, view("Alice", "Bob"))));
        assertEquals(TOKEN, declaredBy("Alice", seenBy(alice, view("Alice", "Bob"))));
        assertEquals("", declaredBy("Bob", seenBy(alice, view("Alice", "Bob"))));
    }

    @Test
    void aPromptCarriesItToo() throws Exception {
        alice.withConnectionProfile(UserData.getDefaultUserDataView(), TOKEN);
        GameClientMessage prompt = allocate(GameClientMessage.class);
        set(GameClientMessage.class, prompt, "gameView", view("Alice", "Bob"));

        assertEquals(TOKEN, declaredBy("Alice", seenBy(bob, prompt).getAsJsonObject("gameView")));
    }

    @Test
    void theAvatarAndTheFlagOfTheSeatAreKept() throws Exception {
        alice.withConnectionProfile(UserData.getDefaultUserDataView(), TOKEN);

        JsonObject seat = userDataOf("Alice", seenBy(bob, view("Alice", "Bob")));
        assertEquals("es.png", seat.get("flagName").getAsString());
        assertEquals(42, seat.get("avatarId").getAsInt());
        assertEquals("10-2", seat.get("matchHistory").getAsString());
    }

    @Test
    void goingBackToTheDefaultsStopsTheRelay() throws Exception {
        alice.withConnectionProfile(UserData.getDefaultUserDataView(), TOKEN);
        alice.withConnectionProfile(UserData.getDefaultUserDataView(), "");

        assertEquals("", declaredBy("Alice", seenBy(bob, view("Alice", "Bob"))));
    }

    @Test
    void aNamesakeOnAnotherServerDeclaresNothingHere() throws Exception {
        login("Dave", "mage.xdhs.net").withConnectionProfile(UserData.getDefaultUserDataView(), TOKEN);

        assertEquals("", declaredBy("Dave", seenBy(bob, view("Dave", "Bob"))));
    }

    @Test
    void aValueTheProxyWouldNotForwardIsNotRelayed() throws Exception {
        alice.withConnectionProfile(UserData.getDefaultUserDataView(), "user:Windows 11:mage-proxy");

        assertEquals("", declaredBy("Alice", seenBy(bob, view("Alice", "Bob"))));
    }

    @Test
    void theTokenOfAServerThatStillSendsItIsLeftAlone() throws Exception {
        GameView view = view("Erin", "Bob");
        UserAppearance.declare(view.getPlayers().get(0).getUserData(), TOKEN);

        assertEquals(TOKEN, declaredBy("Erin", seenBy(bob, view)), "Erin plays through another proxy");
    }

    private ProxyClient login(String username, String host) throws Exception {
        ProxyClient client = new ProxyClient(gateway.getConfig(), gateway);
        clients.add(client);
        Connection connection = new Connection();
        connection.setHost(host);
        connection.setPort(PORT);
        connection.setUsername(username);
        connection.setUserData(UserData.getDefaultUserDataView());
        set(ProxyClient.class, client, "lastConnection", connection);
        set(ProxyClient.class, client, "sessionPort", PORT);
        gateway.registerSession(ProxyClient.sessionKey(host, PORT, username), client);
        client.markGameActive(GAME);
        return client;
    }

    private JsonObject seenBy(ProxyClient client, Object data) throws Exception {
        WebSocket conn = conn();
        client.attach(conn, "1", null, -1);
        ClientCallback callback = new ClientCallback(ClientCallbackMethod.GAME_UPDATE, GAME, data, false);
        callback.setMessageId(1);
        client.onCallback(callback);
        long deadline = System.currentTimeMillis() + 5000;
        while (System.currentTimeMillis() < deadline) {
            for (JsonObject frame : gateway.to(conn)) {
                if ("event".equals(frame.get("type").getAsString())) {
                    return frame.getAsJsonObject("data");
                }
            }
            Thread.sleep(10);
        }
        throw new AssertionError("no game event reached the browser");
    }

    private static String declaredBy(String name, JsonObject gameView) {
        return userDataOf(name, gameView).get("userIdStr").getAsString();
    }

    private static JsonObject userDataOf(String name, JsonObject gameView) {
        for (JsonElement player : gameView.getAsJsonArray("players")) {
            if (name.equals(player.getAsJsonObject().get("name").getAsString())) {
                return player.getAsJsonObject().getAsJsonObject("userData");
            }
        }
        throw new AssertionError(name + " is not seated");
    }

    private static GameView view(String... names) throws Exception {
        List<PlayerView> players = new ArrayList<>();
        for (String name : names) {
            UserData blanked = UserData.getDefaultUserDataView();
            blanked.setFlagName("es.png");
            blanked.setAvatarId(42);
            blanked.setMatchHistory("10-2");
            PlayerView player = allocate(PlayerView.class);
            set(PlayerView.class, player, "name", name);
            set(PlayerView.class, player, "userData", blanked);
            players.add(player);
        }
        GameView view = allocate(GameView.class);
        set(GameView.class, view, "players", players);
        return view;
    }

    /** The views only have constructors that take a running game. */
    private static <T> T allocate(Class<T> type) throws Exception {
        Field unsafe = sun.misc.Unsafe.class.getDeclaredField("theUnsafe");
        unsafe.setAccessible(true);
        return type.cast(((sun.misc.Unsafe) unsafe.get(null)).allocateInstance(type));
    }

    private static void set(Class<?> type, Object target, String field, Object value) throws Exception {
        Field f = type.getDeclaredField(field);
        f.setAccessible(true);
        f.set(target, value);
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
}

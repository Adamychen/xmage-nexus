package org.mage.proxy;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import mage.interfaces.callback.ClientCallback;
import mage.interfaces.callback.ClientCallbackMethod;
import mage.players.net.UserData;
import mage.remote.Connection;
import mage.remote.SessionImpl;
import mage.view.GameView;
import mage.view.PlayerView;
import mage.view.RoomUsersView;
import mage.view.UsersView;
import org.java_websocket.WebSocket;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * APR-7: the picture of a player is the one they chose, for every viewer and on every screen.
 * XMage's UsersView has none, and the server turns an animated one (1000 and up) into 10.
 */
class SharedAvatarsTest {

    private static final String HOST = "beta.xmage.today";
    private static final int PORT = 17171;
    private static final UUID GAME = UUID.fromString("00000000-0000-0000-0000-0000000000aa");
    private static final UUID ROOM = UUID.fromString("00000000-0000-0000-0000-0000000000bb");

    /** Logs in without a server, and answers with the room the test describes. */
    private static final class RoomSession extends SessionImpl {
        private final List<String> room;
        private volatile Connection current;

        RoomSession(List<String> room) {
            super(null);
            this.room = room;
        }

        @Override
        public boolean connectStart(Connection connection) {
            current = connection;
            return true;
        }

        @Override
        public String getUserName() {
            return current == null ? null : current.getUsername();
        }

        @Override
        public String getServerHost() {
            return current == null ? "" : current.getHost();
        }

        @Override
        public UUID getMainRoomId() {
            return ROOM;
        }

        @Override
        public Collection<mage.view.TableView> getTables(UUID roomId) {
            return Collections.emptyList();
        }

        @Override
        public List<String> getServerMessages() {
            return Collections.emptyList();
        }

        @Override
        public Collection<RoomUsersView> getRoomUsers(UUID roomId) {
            List<UsersView> users = room.stream()
                    .map(name -> new UsersView("es.png", name, "", 0, "", 0, "", "", 0, 0, 0))
                    .collect(Collectors.toList());
            return Collections.singletonList(new RoomUsersView(users, 0, 0, 0));
        }
    }

    private final List<String> room = new ArrayList<>(Arrays.asList("Alice", "Bob", "Carol", "Dave"));
    private final List<ProxyClient> clients = new ArrayList<>();
    private final ProxyClientStreamTest.RecordingGateway gateway = new ProxyClientStreamTest.RecordingGateway() {
        @Override
        ProxyClient newClient() {
            ProxyClient client = new ProxyClient(getConfig(), this);
            try {
                set(ProxyClient.class, client, "session", new RoomSession(room));
            } catch (Exception ex) {
                throw new IllegalStateException(ex);
            }
            clients.add(client);
            return client;
        }
    };
    private AtomicReference<DeckValidation.State> cardData;
    private DeckValidation.State before;
    private int requests = 0;

    @SuppressWarnings("unchecked")
    @BeforeEach
    void cardDataReady() throws Exception {
        Field f = DeckValidation.class.getDeclaredField("STATE");
        f.setAccessible(true);
        cardData = (AtomicReference<DeckValidation.State>) f.get(null);
        before = cardData.get();
        cardData.set(DeckValidation.State.FAILED);
    }

    @AfterEach
    void stop() {
        cardData.set(before);
        clients.forEach(ProxyClient::shutdown);
    }

    @Test
    void everyViewerOfTheRoomReceivesTheSamePictures() throws Exception {
        WebSocket alice = login("Alice", 12);
        WebSocket bob = login("Bob", 24);
        login("Carol", 1004);

        for (WebSocket viewer : Arrays.asList(alice, bob)) {
            JsonObject users = command(viewer, "getRoomUsers").getAsJsonArray("data").get(0).getAsJsonObject();
            assertEquals(12, pictureOf("Alice", users));
            assertEquals(24, pictureOf("Bob", users));
            assertEquals(1004, pictureOf("Carol", users));
            assertEquals(-1, pictureOf("Dave", users), "nobody told the proxy, so the field is left out");
        }
    }

    @Test
    void theLobbySnapshotCarriesThemToo() throws Exception {
        WebSocket alice = login("Alice", 12);
        login("Carol", 1004);

        JsonObject users = lobbySeenBy(alice, 1004, "Carol");
        assertEquals(12, pictureOf("Alice", users));
        assertEquals(-1, pictureOf("Dave", users));
        assertEquals("es.png", userIn("Carol", users).get("flagName").getAsString());
    }

    @Test
    void aPictureTheServerWouldRefuseIsReportedAsTheServerShowsIt() throws Exception {
        WebSocket alice = login("Alice", 51);
        assertEquals(10, pictureOf("Alice", room(alice)));
    }

    @Test
    void connectingAgainWithAnotherPictureUpdatesIt() throws Exception {
        login("Alice", 12);
        WebSocket bob = login("Bob", 24);
        login("Alice", 20);

        assertEquals(20, pictureOf("Alice", room(bob)));
        UserData next = clients.get(0).withConnectionProfile(UserData.getDefaultUserDataView(), null);
        assertEquals(20, next.getAvatarId(), "the next preferences take it to the server, for the game");
    }

    @Test
    void aTabThatOnlyReconnectsDoesNotBringItsOldPictureBack() throws Exception {
        WebSocket oldTab = login("Alice", 12);
        String stream = gateway.to(oldTab).stream().filter(f -> f.has("requestId")).findFirst().get()
                .getAsJsonObject("data").get("streamId").getAsString();
        login("Alice", 20);
        JsonObject resume = new JsonObject();
        resume.addProperty("streamId", stream);
        resume.addProperty("seq", 0);
        WebSocket back = login("Alice", 12, resume);

        assertEquals(20, pictureOf("Alice", room(back)));
    }

    @Test
    void theGameShowsTheAnimatedPictureToTheRivalAndTheOthersAsTheServerSays() throws Exception {
        login("Alice", 1004);
        WebSocket bob = login("Bob", 24);

        JsonObject seen = gameSeenBy(bob, 1, seat("Alice", 10), seat("Bob", 24), seat("Dave", 17));
        assertEquals(1004, pictureInGame("Alice", seen));
        assertEquals(24, pictureInGame("Bob", seen));
        assertEquals(17, pictureInGame("Dave", seen));
    }

    @Test
    void aDesktopPlayerSeenInAGameIsReportedToEverybodyAfterwards() throws Exception {
        WebSocket alice = login("Alice", 12);
        WebSocket bob = login("Bob", 24);
        gameSeenBy(bob, 1, seat("Dave", 17), seat("Bob", 24));

        assertEquals(17, pictureOf("Dave", room(alice)), "Alice was not in that game");
        assertEquals(17, pictureOf("Dave", room(bob)));
    }

    @Test
    void aNamesakeOnAnotherServerIsAnotherPlayer() throws Exception {
        WebSocket alice = login("Alice", 12);
        login("Dave", 30, null, "mage.xdhs.net");

        assertEquals(-1, pictureOf("Dave", room(alice)));
    }

    @Test
    void theBookForgetsTheOldestAccountsInsteadOfGrowing() {
        AvatarBook book = new AvatarBook();
        for (int i = 0; i <= AvatarBook.MAX_ACCOUNTS; i++) {
            book.put("player" + i, 12);
        }
        assertEquals(null, book.get("player0"));
        assertEquals(12, book.get("player" + AvatarBook.MAX_ACCOUNTS));
    }

    private WebSocket login(String username, int avatarId) throws Exception {
        return login(username, avatarId, null);
    }

    private WebSocket login(String username, int avatarId, JsonObject resume) throws Exception {
        return login(username, avatarId, resume, HOST);
    }

    private WebSocket login(String username, int avatarId, JsonObject resume, String host) throws Exception {
        WebSocket page = conn();
        JsonObject args = new JsonObject();
        args.addProperty("host", host);
        args.addProperty("port", PORT);
        args.addProperty("username", username);
        args.addProperty("password", "secret");
        args.addProperty("avatarId", avatarId);
        if (resume != null) {
            args.add("resume", resume);
        }
        JsonObject result = command(page, "connect", args);
        assertEquals(true, result.get("ok").getAsBoolean(), username + " logs in: " + result);
        return page;
    }

    private JsonObject room(WebSocket viewer) throws Exception {
        return command(viewer, "getRoomUsers").getAsJsonArray("data").get(0).getAsJsonObject();
    }

    private JsonObject command(WebSocket page, String action) throws Exception {
        return command(page, action, new JsonObject());
    }

    private JsonObject command(WebSocket page, String action, JsonObject args) throws Exception {
        String requestId = String.valueOf(++requests);
        JsonObject cmd = new JsonObject();
        cmd.addProperty("requestId", requestId);
        cmd.addProperty("action", action);
        cmd.add("args", args);
        gateway.onMessage(page, cmd.toString());
        return await(page, f -> f.has("requestId") && requestId.equals(f.get("requestId").getAsString()), action);
    }

    private JsonObject lobbySeenBy(WebSocket viewer, int picture, String of) throws Exception {
        return await(viewer, f -> "lobby".equals(f.get("type").getAsString())
                && pictureOf(of, f.getAsJsonObject("users")) == picture, "a lobby with the picture of " + of)
                .getAsJsonObject("users");
    }

    private JsonObject gameSeenBy(WebSocket viewer, int messageId, PlayerView... players) throws Exception {
        ProxyClient client = clients.stream().filter(c -> c.getActivityUser().equals("Bob")).findFirst().get();
        client.markGameActive(GAME);
        GameView view = allocate(GameView.class);
        set(GameView.class, view, "players", new ArrayList<>(Arrays.asList(players)));
        ClientCallback callback = new ClientCallback(ClientCallbackMethod.GAME_UPDATE, GAME, view, false);
        callback.setMessageId(messageId);
        client.onCallback(callback);
        return await(viewer, f -> "event".equals(f.get("type").getAsString()), "a game event").getAsJsonObject("data");
    }

    private JsonObject await(WebSocket page, java.util.function.Predicate<JsonObject> wanted, String what) throws Exception {
        long deadline = System.currentTimeMillis() + 5000;
        do {
            for (JsonObject frame : gateway.to(page)) {
                if (wanted.test(frame)) {
                    return frame;
                }
            }
            Thread.sleep(10);
        } while (System.currentTimeMillis() < deadline);
        throw new AssertionError("no answer: " + what);
    }

    private static JsonObject userIn(String name, JsonObject users) {
        for (JsonElement user : users.getAsJsonArray("usersView")) {
            if (name.equals(user.getAsJsonObject().get("userName").getAsString())) {
                return user.getAsJsonObject();
            }
        }
        throw new AssertionError(name + " is not in the room");
    }

    private static int pictureOf(String name, JsonObject users) {
        JsonObject user = userIn(name, users);
        return user.has("avatarId") ? user.get("avatarId").getAsInt() : -1;
    }

    private static int pictureInGame(String name, JsonObject gameView) {
        for (JsonElement player : gameView.getAsJsonArray("players")) {
            if (name.equals(player.getAsJsonObject().get("name").getAsString())) {
                return player.getAsJsonObject().getAsJsonObject("userData").get("avatarId").getAsInt();
            }
        }
        throw new AssertionError(name + " is not seated");
    }

    private static PlayerView seat(String name, int avatarId) throws Exception {
        UserData userData = UserData.getDefaultUserDataView();
        userData.setAvatarId(avatarId);
        PlayerView player = allocate(PlayerView.class);
        set(PlayerView.class, player, "name", name);
        set(PlayerView.class, player, "isHuman", true);
        set(PlayerView.class, player, "userData", userData);
        return player;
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

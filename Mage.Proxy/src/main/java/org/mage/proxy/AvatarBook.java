package org.mage.proxy;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.UnaryOperator;

/**
 * The profile picture of every account this proxy has heard of (APR-7): the one a player logged
 * in with, or the one a game view gave for a player who comes from somewhere else. It is shared
 * by all the sessions, so all the viewers are told the same thing. XMage's {@code UsersView}
 * carries no picture, so the room users get theirs from here.
 */
final class AvatarBook {

    /** Far above a day's players; the account seen longest ago goes first. */
    static final int MAX_ACCOUNTS = 5000;

    /** The range the server accepts (mage.constants.Constants); anything else becomes the default. */
    private static final int SERVER_MIN = 10;
    private static final int SERVER_MAX = 32;
    private static final int SERVER_DEFAULT = 10;
    /** The web client's animated pictures start here. The server does not know them. */
    private static final int FIRST_ANIMATED = 1000;

    private final Map<String, Integer> byAccount = Collections.synchronizedMap(
            new LinkedHashMap<String, Integer>(256, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, Integer> eldest) {
                    return size() > MAX_ACCOUNTS;
                }
            });

    static boolean isAnimated(int avatarId) {
        return avatarId >= FIRST_ANIMATED;
    }

    /** Whether the id names a picture, rather than being a field nobody filled in. */
    static boolean isPicture(int avatarId) {
        return isAnimated(avatarId) || (avatarId >= SERVER_MIN && avatarId <= SERVER_MAX);
    }

    /** The picture a table sees for the id an account logged in with. */
    static int shownFor(int avatarId) {
        return isPicture(avatarId) ? avatarId : SERVER_DEFAULT;
    }

    void put(String account, int avatarId) {
        byAccount.put(account, avatarId);
    }

    Integer get(String account) {
        return byAccount.get(account);
    }

    /**
     * Adds {@code avatarId} to every user whose picture is known, in the JSON of a
     * {@code RoomUsersView} or of a list of them. The field is left out for the others, and the
     * client draws those the same way for every viewer.
     */
    void describe(JsonElement roomUsers, UnaryOperator<String> accountOf) {
        if (roomUsers.isJsonArray()) {
            for (JsonElement room : roomUsers.getAsJsonArray()) {
                describe(room, accountOf);
            }
            return;
        }
        if (!roomUsers.isJsonObject()) {
            return;
        }
        JsonArray users = roomUsers.getAsJsonObject().getAsJsonArray("usersView");
        if (users == null) {
            return;
        }
        for (JsonElement element : users) {
            JsonObject user = element.getAsJsonObject();
            Integer avatarId = get(accountOf.apply(user.get("userName").getAsString()));
            if (avatarId != null) {
                user.addProperty("avatarId", avatarId);
            }
        }
    }
}

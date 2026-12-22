package org.mage.proxy;

import org.junit.jupiter.api.Test;

import java.util.Arrays;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ConfigTest {

    @Test
    void defaultsAreLocalAndBounded() {
        Config config = Config.parse(new String[0]);

        assertEquals(Config.DEFAULT_BIND_ADDRESS, config.getBindAddress());
        assertEquals(Config.DEFAULT_WS_PORT, config.getWsPort());
        assertEquals(Config.DEFAULT_HTTP_PORT, config.getHttpPort());
        assertEquals(Config.DEFAULT_MAX_MESSAGE_BYTES, config.getMaxMessageBytes());
        assertEquals(Config.DEFAULT_MAX_MESSAGES_PER_SECOND, config.getMaxMessagesPerSecond());
        assertTrue(config.getAllowedOrigins().isEmpty());
    }

    @Test
    void simBotsAreOffUnlessExplicitlyEnabled() {
        // release deployments start the proxy without the flag: no bots, ever
        assertFalse(Config.parse(new String[0]).isSimEnabled());
        assertFalse(Config.parse(new String[]{"--sim", "off"}).isSimEnabled());
        // the dev stack (scripts/dev.mjs) opts in
        assertTrue(Config.parse(new String[]{"--sim", "on"}).isSimEnabled());
    }

    @Test
    void parsesSecurityOptionsAndTrimsOrigins() {
        Config config = Config.parse(new String[]{
                "--bind", "127.0.0.1",
                "--wsPort", "9001",
                "--httpPort", "9002",
                "--allowedOrigins", " http://localhost:5173,https://example.test ",
                "--maxMessageBytes", "2048",
                "--maxMessagesPerSecond", "12"
        });

        assertEquals("127.0.0.1", config.getBindAddress());
        assertEquals(9001, config.getWsPort());
        assertEquals(9002, config.getHttpPort());
        assertEquals(2048, config.getMaxMessageBytes());
        assertEquals(12, config.getMaxMessagesPerSecond());
        assertEquals(
                new java.util.HashSet<>(Arrays.asList("http://localhost:5173", "https://example.test")),
                config.getAllowedOrigins()
        );
    }

    @Test
    void invalidIntegersUseDefaults() {
        Config config = Config.parse(new String[]{
                "--wsPort", "not-a-port",
                "--maxMessageBytes", "nope"
        });

        assertEquals(Config.DEFAULT_WS_PORT, config.getWsPort());
        assertEquals(Config.DEFAULT_MAX_MESSAGE_BYTES, config.getMaxMessageBytes());
    }

    @Test
    void aFlagIsNeverTakenAsTheValueOfThePreviousOne() {
        // used to set host="--port" and drop 17171: the proxy then dialled host "--port" on the
        // default port with nothing in the log. A typo in a systemd unit must not start like that.
        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class, () -> Config.parse(new String[]{
                "--host", "--port", "17171"
        }));
        assertTrue(ex.getMessage().contains("--host"), ex.getMessage());
    }

    @Test
    void aTrailingFlagWithoutAValueIsRejected() {
        // used to be dropped silently, after the loop had read the previous key as its value
        assertThrows(IllegalArgumentException.class, () -> Config.parse(new String[]{"--adminToken"}));
        assertThrows(IllegalArgumentException.class, () -> Config.parse(new String[]{"--wsPort", "9001", "--bind"}));
    }

    @Test
    void aValueThatLooksLikeAFlagIsStillRejected() {
        // even a plausible password: guessing the intent is worse than refusing to start
        assertThrows(IllegalArgumentException.class, () -> Config.parse(new String[]{"--password", "--host"}));
    }

    @Test
    void nonFlagArgumentsAreIgnored() {
        Config config = Config.parse(new String[]{"java", "-jar", "proxy.jar", "--wsPort", "9001"});

        assertEquals(9001, config.getWsPort());
    }

    @Test
    void withoutAListEveryServerIsAllowed() {
        assertTrue(Config.parse(new String[0]).isServerAllowed("192.168.1.10", 22));
        assertTrue(Config.parse(new String[]{"--allowedServers", ""}).isServerAllowed("any.example", 17171));
    }

    @Test
    void onlyTheListedServersAreAllowed() {
        Config config = Config.parse(new String[]{"--allowedServers", "beta.xmage.today, mage.example:13370,localhost"});

        assertTrue(config.isServerAllowed("beta.xmage.today", 17171));
        assertTrue(config.isServerAllowed("BETA.xmage.today", 17171));
        assertTrue(config.isServerAllowed("mage.example", 13370));
        assertTrue(config.isServerAllowed("127.0.0.1", 17171), "localhost and its literal are the same server");
        assertFalse(config.isServerAllowed("beta.xmage.today", 22), "the port is part of the server");
        assertFalse(config.isServerAllowed("mage.example", 17171));
        assertFalse(config.isServerAllowed("192.168.1.10", 17171));
        assertFalse(config.isServerAllowed("beta.xmage.today.attacker.example", 17171));
    }
}

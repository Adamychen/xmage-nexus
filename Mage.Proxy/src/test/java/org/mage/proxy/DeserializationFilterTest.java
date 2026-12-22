package org.mage.proxy;

import mage.remote.traffic.ZippedObjectImpl;
import mage.view.GameView;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InvalidClassException;
import java.io.ObjectInputStream;
import java.io.ObjectOutputStream;
import java.net.URL;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DeserializationFilterTest {

    private static Object roundTrip(Object value, boolean enforce) throws IOException, ClassNotFoundException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ObjectOutputStream out = new ObjectOutputStream(bytes)) {
            out.writeObject(value);
        }
        try (ObjectInputStream in = new ObjectInputStream(new ByteArrayInputStream(bytes.toByteArray()))) {
            in.setObjectInputFilter(new DeserializationFilter(enforce));
            return in.readObject();
        }
    }

    @Test
    void whatXmageSendsIsAccepted() throws Exception {
        HashMap<UUID, List<String>> value = new HashMap<>();
        value.put(UUID.randomUUID(), new ArrayList<>(Collections.singletonList("Lightning Bolt")));

        assertEquals(value, roundTrip(value, true));
        assertEquals("refused", ((Exception) roundTrip(new java.net.ConnectException("refused"), true)).getMessage());
        assertTrue(DeserializationFilter.isAllowed(GameView.class));
        assertTrue(DeserializationFilter.isAllowed(ZippedObjectImpl.class));
        assertTrue(DeserializationFilter.isAllowed(int[][].class));
    }

    @Test
    void aClassOutsideTheProtocolIsRefusedEvenInsideAnAllowedOne() throws Exception {
        List<Object> hidden = new ArrayList<>();
        hidden.add(new URL("http://attacker.example/"));

        assertThrows(InvalidClassException.class, () -> roundTrip(hidden, true));
        assertFalse(DeserializationFilter.isAllowed(java.lang.reflect.Proxy.class));
        assertFalse(DeserializationFilter.isAllowed(java.lang.invoke.SerializedLambda.class));
        assertFalse(DeserializationFilter.isAllowed(javax.management.BadAttributeValueExpException.class));
        assertFalse(DeserializationFilter.isAllowed(com.google.gson.JsonObject[].class));
    }

    @Test
    void logModeOnlyReports() throws Exception {
        URL url = new URL("http://example.org/");

        assertEquals(url.getHost(), ((URL) roundTrip(url, false)).getHost());
    }
}

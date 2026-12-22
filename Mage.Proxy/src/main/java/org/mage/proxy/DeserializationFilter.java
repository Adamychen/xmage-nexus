package org.mage.proxy;

import java.io.ObjectInputFilter;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The Java classes an XMage server may send. The remoting protocol is Java serialization, and the
 * player picks the server, so without this whoever runs one could make the proxy instantiate any
 * class it has on its classpath. The filter is process-wide: it covers the remoting stream and the
 * compressed payloads inside it, which are deserialized on their own.
 */
final class DeserializationFilter implements ObjectInputFilter {

    private static final long MAX_DEPTH = 500;
    /** Remembered so a server cannot fill the log (or this set) with invented names. */
    private static final int MAX_REPORTED = 100;

    private static final Set<String> PACKAGES = Set.of(
            "java.lang", "java.util", "java.util.concurrent", "java.util.concurrent.atomic",
            "java.util.concurrent.locks", "java.time", "java.math");

    private final boolean enforce;
    private final Set<String> reported = ConcurrentHashMap.newKeySet();

    DeserializationFilter(boolean enforce) {
        this.enforce = enforce;
    }

    /** Must run before the process reads its first serialized object. */
    static void install(boolean enforce) {
        ObjectInputFilter.Config.setSerialFilter(new DeserializationFilter(enforce));
    }

    @Override
    public Status checkInput(FilterInfo info) {
        if (info.depth() > MAX_DEPTH) {
            return refuse("depth " + MAX_DEPTH);
        }
        Class<?> type = info.serialClass();
        if (type == null) {
            return Status.UNDECIDED;
        }
        return isAllowed(type) ? Status.ALLOWED : refuse(type.getName());
    }

    static boolean isAllowed(Class<?> type) {
        Class<?> c = type;
        while (c.isArray()) {
            c = c.getComponentType();
        }
        if (c.isPrimitive()) {
            return true;
        }
        String pkg = c.getPackageName();
        return pkg.equals("mage") || pkg.startsWith("mage.")
                || pkg.equals("org.jboss.remoting") || pkg.startsWith("org.jboss.remoting.")
                || PACKAGES.contains(pkg)
                // the reason of a failed call travels as the exception itself
                || pkg.startsWith("java.") && Exception.class.isAssignableFrom(c);
    }

    private Status refuse(String what) {
        if (reported.size() < MAX_REPORTED && reported.add(what)) {
            System.err.println("[proxy] deserialization " + (enforce ? "refused: " : "would be refused: ") + Gateway.forLog(what));
        }
        return enforce ? Status.REJECTED : Status.ALLOWED;
    }
}

package org.mage.proxy;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import mage.cards.decks.DeckCardInfo;
import mage.cards.decks.DeckCardLists;
import mage.cards.repository.CardCriteria;
import mage.cards.repository.CardInfo;
import mage.cards.repository.CardRepository;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/** Consultas de impresiones contra la BD de cartas real de la release (misma que el servidor). */
class CardCatalogTest {

    @BeforeAll
    static void ensureCardDatabase() {
        DeckValidation.ensureCardDatabaseAsync();
        long deadline = System.currentTimeMillis() + TimeUnit.MINUTES.toMillis(6);
        while (System.currentTimeMillis() < deadline) {
            DeckValidation.State state = DeckValidation.getState();
            if (state == DeckValidation.State.READY || state == DeckValidation.State.FAILED) {
                break;
            }
            try {
                Thread.sleep(500);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                break;
            }
        }
        assumeTrue(DeckValidation.getState() == DeckValidation.State.READY,
                "card db not available (no mage-sets on classpath?)");
    }

    private static JsonObject result(JsonObject report, String name) {
        JsonArray results = report.getAsJsonArray("results");
        for (int i = 0; i < results.size(); i++) {
            JsonObject r = results.get(i).getAsJsonObject();
            if (name.equals(r.get("name").getAsString())) return r;
        }
        return null;
    }

    @Test
    void resolveDefaultMatchesXMageImporterChoice() {
        JsonObject report = CardCatalog.resolvePrintings(Collections.singletonList("Lightning Bolt"), "default", null);
        assertTrue(report.get("ready").getAsBoolean());
        JsonObject bolt = result(report, "Lightning Bolt");
        assertNotNull(bolt);
        assertTrue(bolt.get("found").getAsBoolean());
        CardInfo expected = CardRepository.instance.findPreferredCoreExpansionCard("Lightning Bolt");
        assertEquals(expected.getSetCode(), bolt.get("setCode").getAsString());
        assertEquals(expected.getCardNumber(), bolt.get("cardNumber").getAsString());
    }

    @Test
    void resolveBySetPrefersThatSetAndOldestPicksAnEarlyPrinting() {
        JsonObject bySet = CardCatalog.resolvePrintings(Collections.singletonList("Lightning Bolt"), "set", "LEA");
        assertEquals("LEA", result(bySet, "Lightning Bolt").get("setCode").getAsString());

        JsonObject oldest = CardCatalog.resolvePrintings(Collections.singletonList("Lightning Bolt"), "oldest", null);
        assertEquals("LEA", result(oldest, "Lightning Bolt").get("setCode").getAsString());
    }

    @Test
    void unknownCardIsNotFound() {
        JsonObject report = CardCatalog.resolvePrintings(Collections.singletonList("Not A Real Card Name"), "default", null);
        assertFalse(result(report, "Not A Real Card Name").get("found").getAsBoolean());
        JsonObject printings = CardCatalog.cardPrintings(Collections.singletonList("Not A Real Card Name"), 1);
        assertEquals(0, result(printings, "Not A Real Card Name").getAsJsonArray("printings").size());
    }

    @Test
    void printingsListAndLimit() {
        JsonObject all = CardCatalog.cardPrintings(Arrays.asList("Lightning Bolt", "Lightning Bolt"), 0);
        assertEquals(1, all.getAsJsonArray("results").size(), "names are deduplicated");
        JsonArray boltPrintings = result(all, "Lightning Bolt").getAsJsonArray("printings");
        assertTrue(boltPrintings.size() > 1);

        JsonObject one = CardCatalog.cardPrintings(Collections.singletonList("Lightning Bolt"), 1);
        assertEquals(1, result(one, "Lightning Bolt").getAsJsonArray("printings").size());
    }

    @Test
    void splitAndDoubleFacedNamesResolve() {
        JsonObject report = CardCatalog.cardPrintings(Arrays.asList(
                "Fire // Ice", "Delver of Secrets // Insectile Aberration"), 1);
        assertEquals(1, result(report, "Fire // Ice").getAsJsonArray("printings").size());
        assertEquals(1, result(report, "Delver of Secrets // Insectile Aberration").getAsJsonArray("printings").size());
    }

    private static List<String> printingsOf(List<CardInfo> cards) {
        List<String> out = new ArrayList<>();
        for (CardInfo ci : cards) {
            out.add(ci.getName() + "|" + ci.getSetCode() + "|" + ci.getCardNumber());
        }
        return out;
    }

    /** The catalog answers exactly what the repository answers for {@code xmageName}. */
    private static void assertSameAsRepository(String requested, String xmageName) {
        List<String> expected = printingsOf(CardRepository.instance.findCards(xmageName));
        assertFalse(expected.isEmpty(), "XMage has no " + xmageName);
        assertEquals(expected, printingsOf(CardCatalog.findCards(requested, 0)), requested);
    }

    @Test
    void unknownNameNeverReachesTheDatabase() {
        assertEquals(Collections.emptyList(), CardCatalog.knownLookupNames("Not A Real Card Name"));
        assertEquals(Collections.emptyList(), CardCatalog.knownLookupNames("N\u00f6t \u2014 A R\u00e9al Card"));
        assertEquals(Collections.emptyList(), CardCatalog.findCards("Not A Real Card Name", 0));
        assertNull(CardCatalog.findCard("Not A Real Card Name", true));
        assertNull(CardCatalog.resolve("Not A Real Card Name", "set", "LEA"));
    }

    @Test
    void splitCardIsFoundByFullNameAndByEachHalf() {
        assertSameAsRepository("Fire // Ice", "Fire // Ice");
        assertSameAsRepository("Fire", "Fire");
        assertSameAsRepository("Ice", "Ice");
        assertEquals("Fire // Ice", CardCatalog.findCards("Ice", 1).get(0).getName());
    }

    @Test
    void secondaryNamesAreFoundByEachFace() {
        // transform, modal double-faced, adventure and flip, in any letter case like the DB
        for (String name : Arrays.asList(
                "Delver of Secrets", "Insectile Aberration", "Delver of Secrets // Insectile Aberration",
                "Shatterskull Smashing", "Shatterskull, the Hammer Pass",
                "Bonecrusher Giant", "Stomp",
                "Akki Lavarunner", "Tok-Tok, Volcano Born",
                "insectile ABERRATION")) {
            assertSameAsRepository(name, name);
        }
    }

    @Test
    void accentsAndDashesSkipOnlyTheSpellingsXMageDoesNotUse() {
        assertSameAsRepository("Chicken \u00e0 la King", "Chicken a la King");
        assertSameAsRepository("Lim-D\u00fbl's Vault", "Lim-Dul's Vault");
        assertSameAsRepository("Half\u2014Elf Monk", "Half-Elf Monk");
        assertEquals(Collections.singletonList("Lim-Dul's Vault"), CardCatalog.knownLookupNames("Lim-D\u00fbl's Vault"));
    }

    @Test
    void everyNameTheRepositoryMatchesIsKnown() {
        // the columns findCards searches: a new one in the fork must reach getNames too
        List<List<String>> rows = CardRepository.instance.querySQL(
                "SELECT DISTINCT name, flipCardName, spellOptionCardName, doubleFacedSecondSideName FROM card");
        assertTrue(rows.size() > 20000, "expected the whole catalog, got " + rows.size());
        Set<String> skipped = new HashSet<>();
        for (List<String> row : rows) {
            for (String name : row) {
                if (name != null && !name.isEmpty() && !CardCatalog.knownLookupNames(name).contains(name.trim())) {
                    skipped.add(name);
                }
            }
        }
        assertEquals(Collections.emptySet(), skipped);
    }

    @Test
    void deckEntryWithoutPrintingGetsTheImporterPrintingAtTheEdge() {
        JsonObject json = JsonParser.parseString("{\"name\":\"D\",\"cards\":["
                + "{\"cardName\":\"Sol Ring\",\"setCode\":\"\",\"cardNumber\":\"\",\"amount\":1},"
                + "{\"cardName\":\"Lightning Bolt\",\"setCode\":\"LEA\",\"cardNumber\":\"161\",\"amount\":4}],"
                + "\"sideboard\":[]}").getAsJsonObject();
        DeckCardLists deck = DeckJson.parse(json);
        DeckCardInfo solRing = deck.getCards().get(0);
        CardInfo expected = CardRepository.instance.findPreferredCoreExpansionCard("Sol Ring");
        assertEquals(expected.getSetCode(), solRing.getSetCode());
        assertEquals(expected.getCardNumber(), solRing.getCardNumber());
        assertEquals("LEA", deck.getCards().get(1).getSetCode());

        // la validación ya no lo marca como "Card not found": el servidor recibirá esa impresión
        JsonObject report = DeckValidation.validate(deck, DeckJson.sourcePrintings(json));
        assertEquals(0, report.getAsJsonArray("missing").size());

        // y el cliente puede volver a su entrada sin impresión
        Map<String, Set<List<String>>> sources = DeckJson.sourcePrintings(json);
        Set<List<String>> raw = sources.get("Sol Ring|" + expected.getSetCode() + "|" + expected.getCardNumber());
        assertNotNull(raw);
        assertTrue(raw.contains(Arrays.asList("", "")));
    }

    private static String foldAlnum(String name) {
        String nfd = Normalizer.normalize(name, Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
        return nfd.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
    }

    private static List<String> loadScryfallNonAsciiNames() throws Exception {
        try (InputStream is = CardCatalogTest.class.getResourceAsStream("/scryfall-non-ascii-names.txt")) {
            assertNotNull(is, "scryfall-non-ascii-names.txt test resource missing");
            List<String> names = new ArrayList<>();
            try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) {
                    String trimmed = line.trim();
                    if (!trimmed.isEmpty()) {
                        names.add(trimmed);
                    }
                }
            }
            return names;
        }
    }

    @Test
    void allNonAsciiScryfallCardsMatchXmageOneToOne() throws Exception {
        List<String> scryfallNames = loadScryfallNonAsciiNames();
        assertTrue(scryfallNames.size() >= 90, "expected full Scryfall non-ASCII catalog snapshot");

        // Index every card name in XMage's live DB by loose alphanumeric fold so we can detect
        // any Scryfall non-ASCII card that exists in XMage but fails CardCatalog/DeckValidation.
        Set<String> xmageAlnum = new HashSet<>();
        for (CardInfo ci : CardRepository.instance.findCards(new CardCriteria())) {
            xmageAlnum.add(foldAlnum(ci.getName()));
        }

        List<String> failures = new ArrayList<>();
        int matched = 0;

        for (String scryfallName : scryfallNames) {
            String front = scryfallName.contains(" // ")
                    ? scryfallName.substring(0, scryfallName.indexOf(" // "))
                    : scryfallName;
            boolean existsInXmage = xmageAlnum.contains(foldAlnum(scryfallName))
                    || xmageAlnum.contains(foldAlnum(front));

            JsonObject printingsReport = CardCatalog.cardPrintings(Collections.singletonList(scryfallName), 1);
            JsonObject printingsEntry = result(printingsReport, scryfallName);
            boolean hasPrintings = printingsEntry != null
                    && printingsEntry.getAsJsonArray("printings").size() > 0;

            JsonObject resolveReport = CardCatalog.resolvePrintings(Collections.singletonList(scryfallName), "default", null);
            JsonObject resolveEntry = result(resolveReport, scryfallName);
            boolean resolved = resolveEntry != null && resolveEntry.get("found").getAsBoolean();

            if (!existsInXmage) {
                continue;
            }
            matched++;

            if (!hasPrintings) {
                failures.add("cardPrintings missed: " + scryfallName);
                continue;
            }
            if (!resolved) {
                failures.add("resolvePrintings missed: " + scryfallName);
                continue;
            }

            String xmageName = resolveEntry.get("cardName").getAsString();
            String setCode = resolveEntry.get("setCode").getAsString();
            String cardNumber = resolveEntry.get("cardNumber").getAsString();

            // Validating a deck entry with Scryfall's Unicode name + real printing must have 0 missing/mismatches
            DeckCardLists validDeck = new DeckCardLists();
            validDeck.setName("UnicodeCheck");
            validDeck.getCards().add(new DeckCardInfo(scryfallName, cardNumber, setCode, 1));
            JsonObject validReport = DeckValidation.validate(validDeck);
            if (validReport.getAsJsonArray("missing").size() != 0
                    || validReport.getAsJsonArray("mismatches").size() != 0) {
                failures.add("DeckValidation flagged valid printing for: " + scryfallName
                        + " (" + setCode + " #" + cardNumber + ", xmage=" + xmageName + "): " + validReport);
            }

            // Outdated printing with Scryfall's Unicode name must be OUTDATED_PRINTING with suggestions, never UNIMPLEMENTED
            DeckCardLists outdatedDeck = new DeckCardLists();
            outdatedDeck.setName("OutdatedCheck");
            outdatedDeck.getCards().add(new DeckCardInfo(scryfallName, "9999", "ZZZ", 1));
            JsonObject outdatedReport = DeckValidation.validate(outdatedDeck);
            JsonArray missing = outdatedReport.getAsJsonArray("missing");
            if (missing.size() != 1
                    || !"OUTDATED_PRINTING".equals(missing.get(0).getAsJsonObject().get("reason").getAsString())
                    || missing.get(0).getAsJsonObject().getAsJsonArray("suggestions").size() == 0) {
                failures.add("DeckValidation failed outdated-printing check for: " + scryfallName + ": " + outdatedReport);
            }

            // Commander eligibility with Scryfall's Unicode name must match XMage's canonical name
            JsonObject elig = DeckValidation.commanderEligibility(Arrays.asList(scryfallName, xmageName));
            JsonArray eligResults = elig.getAsJsonArray("results");
            boolean scryElig = eligResults.get(0).getAsJsonObject().get("eligible").getAsBoolean();
            boolean xmageElig = eligResults.get(1).getAsJsonObject().get("eligible").getAsBoolean();
            if (scryElig != xmageElig) {
                failures.add("commanderEligibility diverged for: " + scryfallName + " (" + scryElig
                        + ") vs " + xmageName + " (" + xmageElig + ")");
            }
        }

        assertTrue(failures.isEmpty(),
                "1:1 Scryfall non-ASCII vs XMage failures (" + failures.size() + "):\n" + String.join("\n", failures));
        assertTrue(matched >= 89, "expected at least 89 implemented non-ASCII cards, got " + matched);
    }

    @Test
    void reportedSpecialCharacterCardsAndCommandersResolve() {
        List<String> reported = Arrays.asList(
                "Arna Kenner\u00fcd, Skycaptain",
                "Alta\u00efr Ibn-La'Ahad",
                "Ratonhnhak\u00e9\ua789ton",
                "Chicken \u00e0 la King",
                "\u00c6ther Vial",
                "And\u00faril, Flame of the West",
                "\u00c9owyn, Shieldmaiden",
                "Lim-D\u00fbl's Vault"
        );
        JsonObject printings = CardCatalog.cardPrintings(reported, 1);
        for (String name : reported) {
            JsonObject entry = result(printings, name);
            assertNotNull(entry, "missing result for " + name);
            assertTrue(entry.getAsJsonArray("printings").size() > 0, "expected printings for " + name);
        }

        // Em-dash fallback keeps hyphenated XMage names reachable too
        assertTrue(CardCatalog.lookupNames("Human\u2014Time Lord Meta-Crisis").contains("Human-Time Lord Meta-Crisis"));

        // The three reported commanders must all be eligible via their Scryfall names
        JsonObject elig = DeckValidation.commanderEligibility(Arrays.asList(
                "Arna Kenner\u00fcd, Skycaptain",
                "Alta\u00efr Ibn-La'Ahad",
                "Ratonhnhak\u00e9\ua789ton"
        ));
        JsonArray results = elig.getAsJsonArray("results");
        assertEquals(3, results.size());
        for (int i = 0; i < results.size(); i++) {
            JsonObject r = results.get(i).getAsJsonObject();
            assertTrue(r.get("eligible").getAsBoolean(), "expected commander eligible: " + r.get("name"));
        }
    }
}

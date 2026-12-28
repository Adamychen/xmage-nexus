# XMage Nexus — Modern XMage Client for MTG (Web + Desktop)

**XMage Nexus** is a modern, high-performance **MTG** client for [XMage](https://github.com/magefree/mage), featuring a visual aesthetic inspired by modern digital card games. Play in your **browser** or as a **one-click desktop app** — no Java setup either way.

> **Note:** XMage Nexus is an independent modern client interface. The rules engine and card database remain the battle-tested XMage Java server (`Mage.Server`).

<p align="center">
  <img src="docs/media/mythic-summon.gif" alt="Casting a mythic: the board darkens and the card slams onto the battlefield" width="800">
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/media/combat-strikes.gif" alt="Sequential combat strikes: attackers lunge one after another and life drops on impact"></td>
    <td width="50%"><img src="docs/media/arena-design.gif" alt="Switching the battlefield from classic cards to compact Arena-style tiles"></td>
  </tr>
  <tr>
    <td align="center"><b>Combat strikes</b>: attackers lunge one by one, life drops as each hit lands</td>
    <td align="center"><b>Compact cards</b>: Arena-style art-crop tiles, one click in Settings → Board</td>
  </tr>
</table>

## What's new in 0.11.1

- **Friends list**: add players as friends, see who is online from the lobby and find the tables where they are sitting.
- **Easier to connect**: choose your server by name on the login screen, with no password field on the official one, which does not use it.
- **Faster decks tab**: improved card load times when you open, import or check a deck.
- **Better deck import and export**: Secret Lair and other cards printed under a different name are now recognised, and an export can keep the printings you chose.
- **Better card images**: they are lighter to load, and tokens, emblems, planes and dungeons show the right art.
- **Steadier cards**: cards no longer shake under a still pointer, in the opening hand or on the table, and a click is not lost while a card's picture is loading.
- **Improvements at the table**: a revealed top card of an opponent's library is easier to see, opponents' sleeves and playmats show again, the preview of a planeswalker that is also a creature shows its loyalty and its power and toughness, and the game menu always answers while you watch a game.

## What's new in 0.11.0

- **XMage 1.4.64-V1**: the proxy moves to the latest upstream XMage release, the one beta.xmage.today runs now, so you can log in there again.
- **Hits with weight**: a combat hit looks as strong as the damage it deals. A small creature taps, a big one slams, shakes the board and leaves a mark.
- **Every colour has its own magic**: red burns, blue flows, black withers, green grows and white shines. Each two-colour pair and the larger combinations have a look of their own.
- **Cards die in their own picture**: a creature that dies comes apart in pieces of its own art, in a way that fits how it died.
- **Mythics and legends make an entrance**: the card comes off the stack to the middle of the board, in the light of its colours and with its name if it is legendary, and lands in its place. The full entrance plays once per card in each game, and it is cut short as soon as the game asks you something.
- **Your settings still rule**: animation speed, reduced motion and the effects switch apply to all of it.
- **Floating mana stays in view**: your mana sits above the action button, and no pool covers the cards or gets covered by them.
- **Cards land where they should**: a card flying to the board arrives in the right place at any interface size, and its landing light follows it when the row moves.
- **Every card on the board within reach**: lands no longer slide under planeswalkers, sagas and battles, and cards are no longer cut off on opponents' boards. When a row does not fit, drag it to see the rest.
- **Repaired decks stay repaired**: when you fix a deck's issues while joining a table, the fix is saved before you join, so the same warning does not come back if you reload the page.

## What's new in 0.10.2

- **Keyword and counter symbols in the desktop app**: flying, haste, hexproof and the other keyword badges show their icon again instead of a plain coloured square, and counters on cards and players have their symbol back.
- **Four cards work again**: "Soul Separator", "Croaking Counterpart", "Urza, Prince of Kroog" and "Nimble Obstructionist" no longer fail with an error.
- **Names of cards you look at**: a card the server shows only by its printing now arrives with its name.

## What's new in 0.10.1

- **Best-of-three matches go on after a win**: winning a game of a longer match no longer closes the match. The end-of-game dialog keeps Close again, Close opens the sideboard, and the next game starts when both players submit their decks. Leaving the board while the match goes on asks before giving it up.

## What's new in 0.10.0

- **One board for every game**: the Arena board replaces the 2x2 pod layout and the table layout — your board at the bottom, opponents in columns, a turn strip on top. A seat is sized by what it holds, a player who is out of the game folds away and says why, and the players panel moved to the left edge, where the stack is not.
- **The stack and the zone viewers read as cards**: the stack cascades over the board, an ability reaches it from the card that made it, and its bubble says what the ability does and what it aims at. Zone viewers are an Arena fan with a pile at each side; a card is shown by lifting it instead of opening a preview beside it.
- **Prompts are Arena overlays**: surveil and scry drag cards into a chain, and card selection, library search, pile selection (Fact or Fiction), modes, colour, X cost, planeswalker abilities, voting and the starting player share one shell and one drag engine. The opening hand takes the whole screen and stays until the game starts, and trigger ordering is a scrollable fan with no #N ranks.
- **Combat is read by position, not by arrows**: attackers and blockers sit in columns inside each player's own board, joined by a beam. The pairing is read from the game state, so an attacker that was stopped stays stopped even once its blocker is dead.
- **Cards carry their own printing**: loyalty and defense on the plates that print them, saga chapters, the Commander coin, counters with the symbol of the game they belong to, keyword badges as one square per keyword, damage read on the creature's own toughness, a token that says it is one, and identical permanents stacked into a single pile.
- **Animations**: a new engine for the board — cards fly, strike, pop and untap in a wave — with the animation speed setting, reduced motion and the effects switch all respected.
- **Also here**: the Arena draft screen (Booster, Deck and Sideboard fans), deck screens that round cards the way the board does, smart mana payment that reads commander identity and the lands behind Exotic Orchard and Reflecting Pool, commander damage as a dropdown under each life, and a chat panel whose badge counts what the chat actually shows.

## What's new in 0.9.1

- **XMage 1.4.63-V2**: the server, the proxy and the desktop app's bundled engine move to the latest upstream XMage release.
- **Discarding to hand size**: the discard prompt no longer stays on screen after you discard down to your maximum hand size. A target prompt takes one pick, so a quick double click cannot answer it twice.

## What's new in 0.9.0

- **Freeform Commander**: the format is there from the deck editor to the table, with real Commander precons to start from. The draft bot is never seated in a match it cannot play.
- **Decks**: the deck you play is the one you pick, and equipping is gone. Creating a table asks about each deck once, a repair made before the table is kept, a deck imported from the join dialog stays in the gallery, and the catalogue's printings name the card the server loads.
- **Playing**: a spell or ability being played can be cancelled, the combat declaration stays open until you confirm it, every card in a card prompt can be looked at without choosing it, and ordering triggers shows each trigger's source and target.
- **Board**: each hand cost sits on its own card, an opponent's floating mana shows in the side panel, only a window that names a hand fills an opponent's hand, and the panel stays readable when players leave or a duel is all that is left. The waiting pill breaks on whole words.
- **Settings**: sound effects and music have their own switches, the phase stops it shows are the ones the game applies, and the borrowed sections fit inside the setup wizard. The news bell finds a new release soon after a deploy instead of a day later.

## What's new in 0.8.0

- **Search by rules text**: type part of a card's text in the deck editor and the results narrow to the cards that say it. The search waits for a name or a filter before loading cards.
- **Dropdowns everywhere**: every deck editor filter with a list of values is a dropdown, and every list of values in the app opens that same dropdown.
- **List view** groups and sorts like Piles, with readable columns. Colour chips list the lands that make that colour, and cards follow the card language picker, not the interface language.
- **Deck import**: cards are no longer reported as "not found" when Scryfall throttles the lookups; if Scryfall does not answer, they are listed apart with a Retry button.
- **My decks**: judges a deck the way the editor does and says why it is not legal, lets you equip a deck straight from the list, and is where Decks opens. Exporting a deck opens a window to copy it and downloads a file only when you ask; a new deck left without cards is not kept.

## What's new in 0.7.0

The interface was rebuilt for simplicity and for phones: the lobby, the deck editor and the card inspector now read the same at a desktop window and at 390 px wide.

- **Lobby**: tables are grouped by state (waiting for players, in progress, finished and folded by default), one aligned line per table, and each deck type has its own format colour. Search, status, mode and the popular formats stay visible; the rest is behind Filters. On a phone the header is one row, and each seat is one player per row.
- **One deck editor**: the separate stacks screen is gone. Open a deck once and group its cards by type, mana value, colour, colour identity, rarity, EDH power or freely, drag copies between named piles, and keep the sideboard in view. The phone layout uses sheets instead of side columns. Metadata no longer waits behind card-image requests, and a burst of Scryfall network errors pauses background lookups once instead of once per failure.
- **Card inspector**: the panel hugs its content, with the card on one side and a readable text column on the other. It shows the battlefield state (changed power and toughness, damage, counters, tapped or summoning sick, attachments, controller), a Front/Back switch for double-faced cards, and loyalty costs. Below 760 px it becomes a bottom sheet with its action pinned in reach.
- **Settings**: a searchable side menu with a live board preview. On a phone, at 560 px or less, it is full screen and drills from a section list into one section and back.
- **Game side panel v2**: a row of tab icons, with the log, chat, deck tracker, commander and mechanics views reworked.
- **Commanders**: a double-faced commander keeps one column in the damage matrix on either face.
- **Removed**: the in-browser demo and its CI verification.

## What's new in 0.6.2

- **XDHS flavor updated to 1.6.1-XDHS-r2** (carried over from 0.6.1, which was never published): `mage.xdhs.net` moved on, so the proxy and the desktop launcher ship `mage-proxy-1.6.1.jar`. The shared-pool thread patch is retired: the new fork carries the upstream idle-thread fix.
- **Touch and phones**: a touch press on a deck tile opens its preview, and the preview stays until the next touch. Phone life totals, the lobby header and table cards fit their space.
- **Table and prompts**: a card pick closes the prompt it answers, a target prompt with no legal card offers no card, and a commander that changes object keeps one column in the damage matrix.
- **Decks**: format chips are exact and Premodern is listed, the deck picker no longer resets, the hover preview shows the whole card, and the create-table wizard shows the format's starting life.
- **Login and settings**: dark by default, passwords are never stored, a contributors box sits beside the login, and the Appearance modal is gone (transparent dialogs moved to Settings).
- **Board**: the resting hand keeps room above the board edge, the commander sits above the log, and keyword icons get an Emoji style and show in Settings previews.
- **Turn recap**: the strip is opt-in and no longer wraps one letter per line; a sweeper gallery entry replays it.

## What's new in 0.6.1

- **XDHS flavor updated to 1.6.1-XDHS-r2**: `mage.xdhs.net` moved on, so the proxy and the desktop launcher ship `mage-proxy-1.6.1.jar` (the old 1.5.8 jar was rejected by the server with `VERSION_MISMATCH`). The shared-pool thread patch is retired: the new fork carries the upstream idle-thread fix. Same one web build, two proxies (beta + XDHS).

## What's new in 0.6.0

- **Main board with a side panel** for Commander pods: one board fills the main area, every other seat is a live copy in a resizable panel; plus kind-sorted bands and a focus button for one opponent's board.
- **Unified card badges**: one glyph set for keywords, counters and designations, shared by the board, the hover preview and the help wiki glossary; keyword auras and combat moments.
- **The rest of the animation backlog**, each with a replay in the gallery.
- **New size controls**: card preview size (Settings > Interface, up to 200%) and a card size slider in the deck stacks view (up to 200%).
- A bigger phase dial centre, game log timestamps, a gold frame on the seat holding priority, and board peeking while searching your library.

## What's new in 0.5.0

<table>
  <tr>
    <td width="50%"><img src="docs/media/v0.5.0/spell-cast.gif" alt="A spell rises to the centre of the board, holds, then flies to the stack"></td>
    <td width="50%"><img src="docs/media/v0.5.0/permanent-enter.gif" alt="A legendary creature enters the battlefield with lift, hold and drop"></td>
  </tr>
  <tr>
    <td align="center"><b>Spell cast</b>: it lifts to the centre, holds, then flies to the stack</td>
    <td align="center"><b>Permanents entering</b>: lift, hold and drop, with a ring for legendary and mythic cards</td>
  </tr>
  <tr>
    <td><img src="docs/media/v0.5.0/counter-change.gif" alt="A +1/+1 counter badge pulses and ticks up"></td>
    <td><img src="docs/media/v0.5.0/equip-move.gif" alt="An equipment flies from one creature to another"></td>
  </tr>
  <tr>
    <td align="center"><b>Counters and loyalty</b>: the badge pulses and ticks when the count changes</td>
    <td align="center"><b>Equipment</b>: it flies to its new host when you re-equip</td>
  </tr>
  <tr>
    <td><img src="docs/media/v0.5.0/create-table.gif" alt="The redesigned create-table wizard, step by step"></td>
    <td><img src="docs/media/v0.5.0/ranking.gif" alt="The public ranking with Constructed and Limited tabs and the match history"></td>
  </tr>
  <tr>
    <td align="center"><b>Create table</b>: the redesigned wizard, in six steps</td>
    <td align="center"><b>Public ranking</b>: ratings by format and recent matches</td>
  </tr>
</table>

Also new: the coin flip that shows who plays first, an Arena-style stack column with a projectile for targeted spells, mill and discard flights from the library, a keyword icon style setting (Coins or Outline), and the help wiki redesign.

## Play

| Way | How |
|---|---|
| **Desktop app** (Windows / macOS / Linux) | Download the launcher from [Releases](https://github.com/Adamychen/xmage-nexus/releases): Windows `.msi`/`.exe`, macOS `.dmg` (Apple Silicon), Linux `.AppImage`/`.deb`/`.rpm`. It bundles the JRE + XMage server + proxy and boots everything with one click (~15 MB, auto-updates). |
| **Browser** (zero install) | Join a hosted instance — see the [project page](https://adamychen.github.io/xmage-nexus/) — or self-host with [docs/deploy-tunnels.md](docs/deploy-tunnels.md). |
| **Local dev** | Pick a variant below: [web-only](#variant-a--web-only-no-java-no-maven-fastest-loop) (no Java/Maven) or [full stack](#variant-b--full-stack-real-xmage-server--proxy--web-client). |

## Architecture

```
┌──────────────────────────┐   WS JSON    ┌────────────────────┐   XMage protocol    ┌───────────────────┐
│  XMage Nexus Web Client  │ ──────────▶ │ Proxy Java (Mage   │ ─────────────────── │ Server XMage        │
│  React 19 + TypeScript   │ ◀────────── │ .Proxy)            │ ◀────────────────── │ (Mage.Server)       │
│  Vite + CSS3 / SVG       │              │ WebSocket :8787    │                     │ 1.4.64-V1           │
└──────────────────────────┘              └────────────────────┘                     └───────────────────┘
```

- **XMage Server** (`Mage.Server/`): rules engine, card database (+25,000 cards) and networking (Java). Existing project.
- **WebSocket Proxy** (`Mage.Proxy/`): high-throughput bridge that translates between JSON/WebSocket and the XMage serialization protocol.
- **Web Client** (`web/`): React 19 + TypeScript + Vite client rendering the board, animations, targeting, audio, and lobby UI via hardware-accelerated CSS and SVG overlays.

## Tech Stack

| Layer | Technologies |
|---|---|
| XMage Server | Java 17, jboss-remoting (1.4.64-V1) |
| WebSocket Proxy | Java 17, Java-WebSocket, Gson (`Mage.Proxy`) |
| Web Client | React 19, TypeScript, Vite 8, CSS3 / SVG, Web Audio API, Vitest, Playwright |

## Requirements

| Component | Minimum | Verified / CI | Notes |
|---|---|---|---|
| **JDK** | 17 | Temurin 17.0.20 (CI), 17+ locally | Required for `Mage.Server` + `Mage.Proxy`. The scripts auto-resolve the real binary (macOS `/usr/bin/java` stub is bypassed via `scripts/lib.mjs:130`). |
| **Maven** | 3.9+ | 3.9.16 | Required only for the full stack. Not needed for web-only work. |
| **Node.js** | 20+ | 22 (CI), 24.19.0 (local dev) | `web/` uses Vite 8 / Vitest / Playwright. |
| **npm** | 10+ | 10.x | `web/package.json` uses `npm`. `pnpm` also works. |
| **OS** | Windows / macOS / Linux (incl. WSL) | Ubuntu (CI), macOS darwin (local) | No OS-specific steps beyond installing JDK/Maven/Node. |

Check your toolchain before installing:

```bash
java -version   # must report 17.x
mvn -version    # 3.9.x
node --version  # >=20 (22 recommended)
npm --version
```

> If `ulimit -n` reports `< 10240` on macOS/Linux, raise it before starting the stack (`ulimit -n 65536`). A low descriptor limit can break server callbacks under load (`scripts/lib.mjs:168`).

## Installation

Clone once:

```bash
git clone https://github.com/Adamychen/xmage-nexus.git
cd xmage-nexus
```

Pick the variant that matches what you want to do. `web/` is fully isolated — you do **not** need Java/Maven to work on the client alone (`web/AGENTS.md`). The full stack is only required for real games against the XMage rules engine.

### Variant A — Web-only (no Java, no Maven, fastest loop)

For UI work, board rendering, lobby, animations, and deterministic tests against the local fixture server.

```bash
# 1. Install web dependencies (once)
npm --prefix web install
# or: cd web && npm install

# 2. Run the dev server
npm --prefix web run dev        # http://localhost:5173
# or: cd web && npm run dev

# 3. Verify (no stack required)
npm --prefix web run test       # vitest unit
npm --prefix web run typecheck  # tsc -b --noEmit
npm --prefix web run build      # production build
npm --prefix web run test:e2e:fake  # Playwright against FakeServer on :8789 (deterministic)
```

The fake E2E mode (`FakeServer` in `web/fixtures/fake.ts`) speaks the real WebSocket protocol derived from `web/src/net/types.ts` but runs entirely in Node — no proxy, no XMage server, no flakes. Playwright auto-starts Vite in this mode (`web/playwright.config.ts:12`).

### Variant B — Full stack (real XMage server + proxy + web client)

For real games (human vs the server's own AI), protocol work, or anti-drift validation against the live server. The proxy's deterministic `SIM` bot is a dev/test-harness feature: it runs only when the proxy is started with `--sim on` (the dev stack passes it), and no client offers a SIM seat — bot seats use the XMage server's native AI (`COMPUTER_*` player types).

```bash
# 1. One-command setup: builds the fork into ~/.m2, copies plugins, installs web deps
node scripts/install.mjs
# Steps performed: check tools → mvn install Mage.Common/Mage/Mage.Sets/Mage.Server
#                 → mvn install plugins → copy jars to local-server/plugins/ → npm install in web
# Equivalent manual alternative:
#   node scripts/build.mjs          # full build: server + plugins + proxy
#   npm --prefix web install

# 2. Start the stack (background, logs in .run/*.log)
node scripts/ctl.mjs start all
# Diagnostic foreground alternative (blocks the shell):
#   node scripts/dev.mjs start

# 3. Verify the stack is up
node scripts/ctl.mjs status
node scripts/tail.mjs all 25
# Expected: server :17171, proxy WS :8787, Vite :5173 — all RUNNING
```

Individual service control:

```bash
node scripts/ctl.mjs start|stop|restart [server|proxy|vite|all]
node scripts/ctl.mjs status
node scripts/tail.mjs [server|proxy|vite|all] [lines]   # .run/*.log
```

Rebuild after editing proxy Java:

```bash
node scripts/build.mjs proxy          # proxy jar only (assumes fork already in ~/.m2)
node scripts/ctl.mjs restart proxy

# Full rebuild (server + plugins + proxy):
node scripts/build.mjs
```

> The proxy jar is `Mage.Proxy/target/mage-proxy-1.4.64.jar` (`1.4.64-V1`, `Mage.Proxy/pom.xml:11`). Changing the XMage version requires updating the parent pom + rebuilding everything.

### Ports & URLs

| Service | URL | Notes |
|---|---|---|
| Web Client (Vite dev) | `http://localhost:5173` | `vite.config.ts:6` |
| Proxy WebSocket | `ws://127.0.0.1:8787` | `scripts/lib.mjs:15` |
| Proxy HTTP (test page) | `http://127.0.0.1:8788/index.html` | Served by the proxy itself |
| FakeServer (E2E fake) | `ws://127.0.0.1:8789` | Fake E2E only; `8788` is owned by the real proxy — do not reuse (`web/AGENTS.md:21`) |
| XMage Server (testMode) | `127.0.0.1:17171` / `beta.xmage.today:17171` | Local server is the reliable oracle; `beta.xmage.today` anonymous login is best-effort (`AGENTS.md`) |

### Verifying the installation

```bash
# Web-only layers (no stack required):
node scripts/test.mjs unit typecheck build
# or individually:
npm --prefix web run test
npm --prefix web run typecheck
npm --prefix web run build

# With the full stack running:
node scripts/test.mjs java            # mvn -pl Mage.Proxy -am test (18 tests)
node scripts/test.mjs self-test       # headless E2E via ws://127.0.0.1:8787
node scripts/test.mjs human-test      # human vs AI flow
node scripts/test.mjs e2e             # Playwright (fake by default)
E2E_BACKEND=real npm --prefix web run test:e2e:real  # real-stack E2E (anti-drift)

# Everything:
node scripts/test.mjs all
```

After `ctl.mjs start all`, `node scripts/ctl.mjs status` should show `server`, `proxy`, and `vite` as `RUNNING`. If the proxy or Vite port is not yet listening, wait a few seconds and retry — `dev.mjs` waits up to 60s for the server/Vite and 30s for the proxy.

### Troubleshooting

| Symptom | Cause / Fix |
|---|---|
| `java -version` reports wrong version or `java` not found | Install Temurin 17 (`https://adoptium.net`), ensure `JAVA_HOME` points to JDK 17. On macOS the `/usr/bin/java` stub fails if no JDK is registered — `scripts/lib.mjs:130` auto-resolves Homebrew paths (`/opt/homebrew/opt/openjdk@17`, `/usr/local/opt`). |
| `mvn: command not found` | Install Maven 3.9+ and add it to `PATH`. Web-only work does not require Maven. |
| `vite` not found / `npm install` errors | Run `npm --prefix web install` from the repo root; Node 20+ required. |
| Proxy fails with `MAGE_VERSION_RELEASE_INFO_MUST_BE_SAME` | Client/proxy/server version mismatch. Rebuild everything: `node scripts/build.mjs` + `node scripts/ctl.mjs restart all`. Fork version is `1.4.62` (`Mage.Common/pom.xml` parent). |
| `Can't receive server state before other data` / login fails | **Not a handshake bug.** It is a symptom of *any* failed login: `connectStart()` only fetches the server state after a successful login, so the server's error callback arrives with `serverState == null`. The usual real cause is a username longer than `maxUserNameLength` (**14**); the server says `User name may not be longer than 14 characters`. Shorten the username (`LoginScreen` caps it at 14). |
| `SESSION CALLBACK EXCEPTION - Unable to create socket` on first game after cold start | Known warm-up race. `scripts/test.mjs:107` runs `scripts/warmup.mjs` automatically; or restart `server+proxy` together (`node scripts/ctl.mjs restart all` — never restart only the proxy when the server is cold, `scripts/dev.mjs:23`). |
| `ulimit -n` warnings / many open sockets | Raise the file descriptor limit before starting: `ulimit -n 65536` (see `scripts/lib.mjs:168`). |
| Port already in use (`8787`/`8788`/`5173`/`17171`) | Another `ctl.mjs`/`dev.mjs` instance is running. `node scripts/ctl.mjs stop all` then `start all`. Fake E2E uses dedicated `8789` so it can run alongside the real proxy. |
| Types out of sync after XMage update | Regenerate: `npm --prefix web run gen-types && npm --prefix web run gen-zod`, then `npm --prefix web run gen-types:validate` / `gen-zod:validate`. |

## Tests

```bash
# Full test suite
node scripts/test.mjs all

# Individual layers
node scripts/test.mjs unit            # unit tests (vitest)
node scripts/test.mjs typecheck       # tsc -b --noEmit
node scripts/test.mjs build           # web client build
node scripts/test.mjs java            # mvn test (proxy)
node scripts/test.mjs self-test       # headless E2E against real proxy
node scripts/test.mjs e2e             # browser tests (Playwright)

# E2E: fake mode (deterministic, local fixture, no real stack)
npm run test:e2e:fake

# E2E: real mode (against server + proxy + vite)
E2E_BACKEND=real npm run test:e2e:real

# E2E by domain
npm run test:e2e:spells
npm run test:e2e:targeting
npm run test:e2e:combat
npm run test:e2e:fullflow
```

> **Note:** Fake mode (default) does not require a real stack. Real mode detects protocol drift and runs in CI/nightly.

## Documentation

- **[docs/](docs/)** — onboarding index: reading order, ports, and what each doc is authoritative for.
- **[CONTRIBUTING.md](CONTRIBUTING.md)** — how to add an event, action, type, or mechanic; enforced rules; file map.
- **[ROADMAP.md](ROADMAP.md)** — vision, current state, parity matrix and the single live list of pending work.
- **[AGENTS.md](AGENTS.md)** — development rules, commands, conventions, known bugs.
- **[Mage.Proxy/README.md](Mage.Proxy/README.md)** — full protocol reference (actions, events, serialization).

## License

This web client is a separate project from the XMage server. See [LICENSE.txt](LICENSE.txt) for details.

# Project Roadmap: XMage Nexus

> **A Modern, Web-Based Digital Card Game Client for XMage**  
> *Last updated: 2026-12-30*

---

## 1. Vision & Architectural Philosophy

The goal of **XMage Nexus** is to deliver a fast, modern, and beautiful web client with an **Arena-grade aesthetic** (hardware-accelerated DOM/CSS animations, animated targeting, sound, smooth interaction) while leveraging the battle-tested, 10-year **XMage Java server** (`Mage.Server`) as the authoritative rules engine, card database (+25,000 cards), and multiplayer matchmaking backend.

### The 3-Tier Architecture
```
┌─────────────────────────┐          WebSocket JSON          ┌──────────────────────────┐      JBoss / TCP      ┌─────────────────────────┐
│  XMage Nexus Web Client │ ◄──────────────────────────────► │        Mage.Proxy        │ ◄───────────────────► │      XMage Server       │
│  (React 19 + Vite)      │   (Type-safe protocol schema)    │  (Java 17 / MageClient)  │   (Native protocol)   │  (1.4.64-V1 / Official) │
└─────────────────────────┘                                  └──────────────────────────┘                       └─────────────────────────┘
```

- **Zero Rules Re-implementation**: XMage handles all legality, priority checks, layers, triggers, timers, and state-based actions.
- **Clean Decoupling**: The Java proxy acts as a legitimate `MageClient`, translating JBoss serialization into clean, reflection-safe JSON.
- **Asynchronous State Machine**: The web client uses non-blocking reactive stores, monotonic state tracking, and floating UI dialogs to bridge XMage's synchronous Swing origins into modern web paradigms.

---

## 2. Current State Assessment (Verified & Completed)

The project has successfully conquered the most difficult engineering hurdles (protocol bridging, async feedback loops, mana payments, targeting):

| Milestone | Scope | Status | Verification & Evidence |
|---|---|---|---|
| **Phase 0: Proxy Bridge** | Java 17 proxy (`Mage.Proxy`), WebSocket gateway, cycle-safe JSON serializer. | ✅ **Completed** | Connect + real game flow works against `beta.xmage.today:17171` AND local `localhost:17171` (same XMage release). NOTE (corrected 2026-09-20): beta's anonymous login is **stable** (17/17 measured). The former "intermittently fatal handshake" was a misdiagnosis — `Can't receive server state before other data` is logged on *any* failed login (the client fetches the server state only after login succeeds), and the real cause was generated usernames exceeding `maxUserNameLength` (**14**). CI's real-protocol oracle stays the local server for determinism. The proxy is now **multi-tenant** (one process serves many independent users), which already enables zero-install server-side play today (see `AGENTS.md`). |
| **Phase 1: Web Foundation** | React 19 + TS + Vite. Lobby, room chat, real-time tables/users, Scryfall HD card cache (IndexedDB), full 1v1 board rendering & spectator mode. | ✅ **Completed** | 100% typecheck clean, live AI vs AI spectator matches working end-to-end. |
| **Phase 2: Interaction Engine** | London mulligan, priority loops (`GAME_SELECT`), visual targeting (animated dotted lines & pulsing glows), mana tapping & pool payment (`sendPlayerManaType`), floating non-blocking combat UI (attack/block & alpha strike), advanced spell interactions (X-costs, multi-target, modal choices, +1/+1 counters). | ✅ **Completed** | Validated via `human-test.mjs` (83 checks PASS) and Playwright E2E suites (*Blaze*, *Arc Trail*, *Boros Charm*, *Walking Ballista*). |
| **Quality & QA Foundation** | 6,000+ unit tests (vitest), Java→TS JSON Schema codegen (`gen-types.mjs`), dual-mode Playwright E2E (deterministic FakeServer + Real XMage Stack; bot seats use the server-native Mad AI since 2026-10-10 — the proxy `SimPlayer` bot is dev-only behind `--sim on`, see `docs/plans/2026-10-10-sim-dev-only-design.md`). | ✅ **Completed** | Zero-flake local iteration loop + continuous anti-drift contract testing (3 guards: `callbackCoverage`, `mechanicsCoverage` server→client, `engineViewCoverage` engine→view). |
| **Phase 2.5: 1v1 Competitive Parity** | Match Chess Clocks (+buffer `F4`/`F9`), DFC/MDFC back-face + Saga `lore`, HD `CardGrid` for card selection (tutors, hand reveal), **interactive discard from a revealed hand** (Thoughtseize: `GAME_CHOOSE_CARDS`/`GAME_SELECT_TARGETS` with the other hand as `cardsView1` → `CardGrid` → `sendPlayerUUID`), **sideboard Bo3/Bo5** (`SIDEBOARD` → `SideboardScreen`) and **multi-blocker damage assignment order** (`GAME_GET_MULTI_AMOUNT`). Phase stops F4/F9 (already in Phase 2). | ✅ **Completed** | `e2e/reveal.spec.ts` (`@reveal`), `best-of.spec.ts`, `combat-multiblock.spec.ts`, `FeedbackDialog.test.tsx`, `PlayerInfoBar.test.tsx`, `INTERACTION_COVERAGE.md`. |
| **Phase 3: Visual Polish, Audio & Deck Builder** | Web Audio engine (15 sfx, 3 buses), VFX (floating damage, shake, mana donut), in-app deck builder (Scryfall full syntax, curve, sample hand, Arena/DCK/Plain import/export), card sleeves and avatars, design system (tokens, primitives, style ratchet). | ✅ **Completed** (selectable playmats delivered 2026-09-23) | Visual-regression gallery (`#/gallery`, 3 resolutions × chromium + webkit) and the gallery/recorded E2E specs. |
| **Phase 4: Desktop Packaging (Tauri)** | Tauri launcher with embedded proxy + trimmed JRE, signed auto-updater. | ✅ **Published** (v0.1.0 on 2026-09-10 to v0.11.1 on 2026-12-28; the full list is in GitHub Releases) | `release.yml`, signed bundles + `latest.json`. Clean-machine validation still open (§4.1 V7). |
| **Phase 5: Advanced Modes & Tournaments** | Commander / FFA board (one Arena layout, optional main board with side panel; server FFA 3-10), Booster Draft & Sealed (8P `DraftScreen`/`ConstructScreen`), Swiss and elimination brackets, spectating of tournament matches. | ✅ **Completed** | `verify-swiss.mjs`, `verify-spectator-end.mjs`, e2e `draft`/`tournament` specs. |

---

## 3. Feature Parity Matrix: Official XMage (Swing) vs. XMage Nexus

| Category | Feature | Official XMage (Swing) | XMage Nexus (Current) | Roadmap Phase |
|---|---|---|---|---|
| **Connectivity & Lobby** | Connect to Local / Custom / Public Server (`beta.xmage.today`) | ✅ Yes | ✅ Yes | Completed |
| | Real-time Table & User Broadcasts | ✅ Yes | ✅ Yes | Completed |
| | Room & Match Chat | ✅ Yes | ✅ Yes | Completed |
| | 1v1 Table Creation (Human vs Human / Human vs AI) | ✅ Yes | ✅ Yes | Completed |
| | Table Filters & Private Messaging (Whispers/PM) | ✅ Yes | ✅ Yes | Completed |
| | Enriched table cards (match/tournament, password, skill, rated, clocks, `SP`/`RB` permissions, quit % / min rating) | ✅ Yes | ✅ Yes | Completed |
| | User list with flags, ELO, ping and status; Arena-style rank tiers + room leaderboard | ⚠️ Basic | ✅ Yes | Completed (Surpasses Swing) |
| | Create-Table wizard (per-seat type/deck/skill, clocks, mulligan, custom life/hand, Planechase, banned users, 21 tournament types, 41 cubes, HUMAN seats) | ✅ Yes | ✅ Yes (`lobby/CreateTable/`; only emblem cards out of scope) | Completed |
| | Finished matches + replays | ✅ Yes | ✅ Yes | Completed |
| | Invite links (`#join=` / `#watch=`) | ❌ No | ✅ Yes | Completed (Surpasses Swing) |
| | Match Clocks / Visible Timers | ✅ Yes | ✅ Yes | Completed |
| **Deck Management** | Predefined / JSON Deck Loading | ✅ Yes | ✅ Yes | Completed |
| | Full-featured In-App Deck Builder with Scryfall Filters | ✅ Yes (Local DB) | ✅ Yes (Scryfall full syntax + help, 9-lang, curve/donut, CMC sort, drag-drop; one editor with Piles and List views; every XMage `DragCardGrid` mode is covered: type, mana value, colour, colour identity, EDH power, rarity, free piles with one copy per drag, separate creatures row; piles saved in the `.dck` LAYOUT, Separate/Together copies, sideboard band, phone layout) | Completed |
| | Text / Arena / Standard Deck Import & Export | ✅ Yes | ✅ Yes (Arena/DCK/Plain + clipboard, file drop, 9-lang normalization; 3-step import wizard: format detection, bulk printing resolution, legality review) | Completed |
| **1v1 In-Game Board** | Hand, Battlefield (Lands / Creatures / Non-creatures) | ✅ Yes | ✅ Yes (HD Art) | Completed (Surpasses Swing) |
| | Stack, Library, Graveyard, Exile | ✅ Yes | ✅ Yes | Completed |
| | Tap Rotations, Life Totals, Counters (+1/+1, loyalty) | ✅ Yes | ✅ Yes | Completed |
| | Graveyard / Exile Pile Inspector Overlays | ✅ Yes | ✅ Yes | Completed |
| | In-game deck tracker (remaining library + draw odds) | ❌ No | ❌ No | Removed 2026-11-23 with the one Arena layout |
| | Double-Faced Cards (Transform, MDFC, Sagas) | ✅ Yes | ✅ Yes | Completed |
| **In-Game Rules & Prompts** | Priority & Turn Passing (`GAME_SELECT`) | ✅ Yes | ✅ Yes | Completed |
| | Mana Payment (Tapping lands on board + color pool) | ✅ Yes | ✅ Yes | Completed |
| | Visual Targeting (Outlines, arrows to cards/players) | ❌ Crude lines | ✅ Dotted animated lines + Glow | Completed (Surpasses Swing) |
| | Complex Spells (X-costs, Modals, Multi-target) | ✅ Yes | ✅ Yes | Completed |
| | Interactive Combat (Declare Attackers / Blockers) | ✅ Yes | ✅ Yes (Floating UI) | Completed |
| | **Card Selection Lists (Tutors, Scry, Surveil, Hand Reveal)** | ✅ Yes (`ShowCardsDialog`) | ✅ Yes (HD grid via `CardGrid`) | Completed |
| | **Phase Stops & Priority Shortcuts (F4, F9, Space)** | ✅ Yes | ✅ Yes | Completed |
| | **Sideboarding Screen between Bo3 Matches** | ✅ Yes | ✅ Yes | Completed |
| | Multi-blocker Damage Assignment Order | ✅ Yes | ✅ Yes | Completed |
| **Presentation & Audio** | Sound Effects (Turn bell, life loss, spell cast, combat) | ✅ Basic | ✅ Yes (Web Audio 22 sfx, 4 buses incl. adaptive music, JIT unlock) | Completed (Surpasses Swing) |
| | VFX & Animations (Spell cast arcs, screen shake, damage) | ❌ No | ✅ Yes (donut color pie, bars, shake, floating damage, spell-weight slam, hit sparks, destroy/exile/token deaths, countered-spell shatter, transform flip, bounce swirl, life-gain motes, library riffle, flicker, monarch/initiative passing, elimination crack, dice rolls, phasing, mulligan deal, day/night sky, sacrifice, spell copies, planeswalker ultimates, revealed-card flip, keyword auras and keyword combat moments, low-life vignette, foil + tilt preview, playmats, cinematic end screen) | Completed (Surpasses Swing) |
| **Distribution** | Desktop & Web Deployment | ❌ Heavy JRE required | ✅ Web + Tauri launcher (signed updater, components downloaded apart) | Completed |
| **Distribution** | Interactive Web Demo (GitHub Pages, no install) | ❌ None | Retired: removed 2026-10-27 to eliminate maintenance overhead and brittle headless checks (`docs/history/roadmap-resolved-2026-12.md`) | Retired |
| **Advanced Formats** | 4-Player Commander / EDH (Command zone, tax, damage) | ✅ Yes | ✅ Yes (one Arena layout, optional main board with side panel; server FFA 3-10) | Completed |
| | Booster Draft & Sealed Tournaments (Pick timer, packs) | ✅ Yes | ✅ Yes (8P DraftScreen/ConstructScreen) | Completed |

---

## 4. Pending Work (single live list)

> Only what is still open. What is done is archived in `docs/history/roadmap-resolved-2026-10.md` (up to 2026-10-15) and `docs/history/roadmap-resolved-2026-12.md` (up to 2026-12-30); the narrative of any task is in its commit message. Product-idea specs: `docs/enhancements.md`.
>
> Section numbers are never reused or renumbered, because other documents cite them: a missing number is a closed section.

### 4.1 Desktop launcher

- Clean-machine validation of the signed bundles (V7) is still open.

### 4.2 Product ideas not built yet

| Area | Open item | Notes |
|---|---|---|
| Attract | Draft pick helper: ratings per card and format | The helper shipped 2026-10-15 (`game/draftAdvisor.ts`, `game/DraftHelper.tsx`). 17Lands-style win rates need an external source |
| Attract | Waiting room (`SpectatorStagingScreen`): last copy and layout details | The chat hint "Table chat unavailable — using global" reads like an error and needs copy in all 9 locales; the header chips (up to 7) could group; the "3-1" seat badge needs a W-L label after its meaning is confirmed; "Preparing…" appears in several places and could be one |
| Game UI | Board rewind: share a moment as an image/GIF, and a replay that carries chat and the decklist | Low / ~1-2 d. Rewind and the replay file shipped 2026-10-15 (`game/rewind.ts`, `game/replayFile.ts`). A long game is a large file (each snapshot is a full `GameView`, 200-800 KB raw) |

Dropped on purpose (2026-10-07, data does not reach the client): the response window, the blocked-action explainer and the layer / derived P-T inspector. Reopening any of them needs a fork change that puts the missing data on the wire (a per-player playable list, effect sources). Reasons: `docs/history/roadmap-resolved-2026-10.md` §4.2.

### 4.3b Board legibility

| Open item | Why it is not a toggle |
|---|---|
| See the rules text of every permanent in play without hovering | Legible text for 8+ permanents does not fit one screen. Options: bigger cards with band panning, a one-line rules strip under compact tiles, or a persistent inspector |
| Commander pod room (issue #23) | The **main board** mode (BRD-6…BRD-13) is opt-in. Open: whether it becomes the default for pods, and then BRD-3…BRD-5 retire. The size limits noted in October (small copies, 38 px columns at 1366x768) predate the layout solver and the one Arena layout: measure again before acting on them |

### 4.3c One Arena layout: what is left

Since 2026-11-23 every game is drawn on the Arena board, with the **Main board with side panel** switch
(`boardSpotlight`) as its only variant; Standard, the 2x2 pod and the Table (v2) interface are gone, and so
are the deck tracker, the "Last actions" box and the combat ledger (design
`docs/plans/2026-11-23-arena-only-design.md`). The direction is to bring the game screen as close to MTG
Arena as possible.

Step 3, mechanics as MTGA-style plaques on the side of the board, was closed on 2026-11-26 and built on 2026-12-28 (BRD-78 to BRD-80): the mechanics button and its tray are gone. Closed without building (user, 2026-11-26): any phone UI work beyond what the board needs to fit.

| Open item | Why |
|---|---|
| 5+ players hint | A game of five or more forces the side panel (BRD-6); the switch's hint does not say so and still names the retired Arena and Table layouts (needs the nine translations) |
| Hand column with the chat and log panel open | The column hides while the panel is open and the fan returns (`BoardShell`); a slim strip would keep the hand in place but needs its own card render |
| Surveil, scry and library orderings (`ArenaLibraryPrompt`, PRM-20) | Keyboard users cannot move cards yet. The other prompts moved to Arena overlays are done |

### 4.3d Keyword effects: known gaps

Shipped with the keyword auras and combat moments (`board/keywordAura.ts`, `board/keywordStrikeFx.ts`, `board/CardSlot.tsx`).

| Open item | Why |
|---|---|
| Morph or disguise turned face up pops every keyword | Every keyword counts as "gained". Decide whether that is intended, then pin it with a test |
| Stale callbacks after a relink can bypass the proxy's ordering | Needs the fork to fence callbacks per CallbackHandler (Mage.Proxy CallbackSequencer; reset during relink) |
| Double strike: the second hit is not scheduled for blocker keyword moments | A double-striking attacker's second hit is not scheduled separately, so the keyword moments of its blockers fire for the first hit only (`board/keywordStrikeFx.ts`) |

### 4.5 Out of scope on purpose

- Emblem cards in Create Table (experimental `.dck` feature of the desktop client; decided 2026-09-06).
- Playing a seat on a phone and the deck editor at 390 px: no further phone UI is planned beyond what the board needs to fit (closed by the user, 2026-11-26). A phone-width window (≤ 600 px) has a compact spectator view (`game/MobileSpectator.tsx`), and the lobby, chat, dialogs and draft header fit (`e2e/mobile.spec.ts` at 390 px).

### 4.6 Public proxy operations

- Compare the `commander_damage` / `commander_hidden` journal lines with what the web showed, in production.
- Measure the starter-deck funnel in the journal: users with `getGameTypes` that reach `createTable`, and logged-in users that reach `joinGame`.

### 4.9 Report pipeline

Design: `docs/plans/2026-10-09-report-pipeline-design.md`. Web path shipped.

| What | Why |
|---|---|
| Desktop cannot deliver a report to the maintainers | Desktop dials its own local proxy (`launcher/src-tauri/src/main.rs`), so a desktop report is stored on the player's machine (`%LOCALAPPDATA%\today.xmage.nexus`). Since 2026-10-15 the dialog says so ("Saved on this computer. Nobody has received it yet") and offers **Report on GitHub** (prefilled issue + full report copied to the clipboard; `system/report.ts` `githubIssueUrl`). Still open: the launcher-crash case (no proxy at all) and an automatic upload from the launcher (needs a receiver and abuse limits) |

### 4.11 Lobby, invites and proxy restore

| Open item | Why |
|---|---|
| Invite links to another server connect with an empty password | An invite link to another server connects with an empty password instead of the saved one. Better: open the login screen prefilled with the target server and username |
| `RestoreIds` keys ignore the port | `mage-proxy` sets the keys without the port. Cross-port restore is pinned by `RestoreIdsTest`, which has to change with the fix |

### 4.12 Behaviour specs and usability checks

Design: `docs/plans/2026-10-22-behavior-specs-design.md`. Phase 1 shipped 2026-10-22: `docs/specs/` with one file per area and `web/src/specCoverage.test.ts` linking each rule to the tests named after it.

- Rules marked `Guard: none yet` need a test (`grep -n "none yet" docs/specs/*.md`).
- Areas without a spec are written the first time someone changes them (draft and spectating are the ones left).
- Findings while writing the specs (not made rules). Confirmed in code:
  - `state/events/game.ts` clears an open `GAME_PLAY_MANA` prompt on any update whose stack is non-empty, and a spell being paid for is already on the stack. Whether the real server sends an update between mana asks needs a recorded frame.
  - The skip keys (F4 to F11) still act with Settings, the wiki or the game menu open (`GameScreen.tsx` only checks prompts, the rollback vote and rewind).
  - `__mageScene.targeting.source` is always null (`board/sceneBridge.ts`), although `AGENTS.md` documents it.
  - `resolveTargetSourceId` looks for the arrow's source by card name before using its id, so two cards with the same name on the stack can be mistaken.
  - The summoning-sickness badge loops forever at a fixed speed (`sicknessFloat` in `CardSlot.css` ignores `--fx-speed`).
- To check in a real game: whether Ctrl/Shift-click on a card in hand holds priority (KEY-10 has no test); whether the life-loss sound is muted during combat damage, since it depends on damage-step frames the real server rarely sends (the CMB-6 trap); whether combat `selectable` outlives the declaration window.
- Phase 2: a Playwright sweep of every gallery state with generic usability checks (nothing covers the top layer, decision context visible, a visible way out, controls fit, axe on every game state), an `expectVisuallyHidden` helper, a static guard for hold-a-modifier keyup handling and a shortcut registry.
- Phase 3: an exploratory usability agent (per gallery state and per task, Playwright MCP + screenshots, report under `.run/ux-review/`), never gating CI; confirmed findings become spec rules.

---

## 5. Phase Plan (archived)

The original phase plan (2.5 to 5) and its effort matrix are all delivered; kept verbatim in `docs/history/roadmap-phases.md`.

---

## 6. Execution Guidelines

1. **Protocol-First Rule**: Never mutate client state optimistically without an authoritative server update. Player actions are intents sent to the proxy; the resulting `GameView` dictates the UI state.
2. **Schema Invariant**: Whenever proxy Java event models change, execute `node scripts/gen-types.mjs --validate` to keep TypeScript contract definitions strictly in sync.
3. **Dual-Testing Requirement**:
   - Fast UI/logic changes must pass `npm run test` (vitest) and `npm run test:e2e:fake` (Playwright against FixtureServer).
   - Core protocol/interaction changes must pass `node scripts/test.mjs` against the live stack with `SimPlayer` bots.
4. **Zero Flake Policy**: Avoid canvas byte-diff comparisons in E2E tests. Assert against deterministic scene state exposed on `window.__mageScene`.

---

## 7. Standardized Card Component Architecture

> The blueprint of the first months, kept because `web/INTERACTION_COVERAGE.md` refers to it. The names are patterns, not files. How each part behaves today is in `docs/specs/`, which wins where they differ: emblems and mechanics, for example, are plaques at the left edge of each board (BRD-78 to BRD-80), not pills beside the life total.

### 7.1 Special Card Morphology (MDFCs, Transform, Adventures, Sagas)

In modern card games, many cards are not static single-faced rectangles:

- Double-Faced Cards (MDFCs / Transform / Battles): e.g. Delver of Secrets, Valakut Awakening, Invasion of Zendikar.
- Adventures and Split Cards: e.g. Brazen Borrower // Petty Theft, Fire // Ice.
- Sagas and Classes: Have chapters (I, II, III) or levels that progress with counters.
- Tokens: Creatures, Treasures, Food, Clues, Maps, Blood.

```
  ┌──────────────────────────┐           ┌──────────────────────────┐
  │ [Delver of Secrets]  (U) │           │ [Insectile Aberration]   │
  │ 1/1 Creature - Wizard    │  ──(⟲)──▶ │ 3/2 Creature - Insect    │
  │ At the beginning of...   │   Flip    │ Flying                   │
  │                    [ ⟲ ] │           │                    [ ⟲ ] │
  └──────────────────────────┘           └──────────────────────────┘
```

#### How it is standardized (MultiFaceCard Pattern):

- In data: XMage already exposes `secondCardFace`, `isTransformed`, `isToken`, and `counters.LORE` in `CardView`.
- In UI:
  1. A floating flip button ⟲ (or keyboard shortcut / hover) on the card corner to preview the back face in hand and graveyard.
  2. On the battlefield, if `isTransformed === true`, automatically render the face-B texture (Scryfall indexes this as `card_faces[1]`).
  3. For Sagas and Classes, a badge on the card showing the current chapter (`ChapterBadge: [II]`).

### 7.2 Attachment Hierarchy (Auras, Equipment, Mutate)

When playing an Aura or Equipment, they attach to a creature. In Mutate mechanics, multiple cards stack under/over the host creature.

```
  ┌──────────────────────────────┐
  │  ┌───────────────────────┐   │  (Equipment)
  │  │ ┌───────────────────┐ │   │
  │  │ │                   │ │   │
  │  │ │ Host Creature (5/6)│ │  │
  │  │ │                   │ │   │
  │  │ └───────────────────┘ │   │
  │  └───────────────────────┘   │
  └──────────────────────────────┘
```

#### How it is standardized (AttachmentAnchor Pattern):

- In data: XMage sends `attachedTo: UUID` or `attachments: UUID[]` on each permanent.
- In UI:
  1. Rather than occupying independent slots on the battlefield, attachments render cascaded behind the host creature (offset 10px up/right).
  2. If the host creature taps or attacks, all its attachments move along with it as a single unit.

### 7.3 Global State Indicators and Player Counters

In addition to life and mana, the game engine tracks persistent global states and counters:

- Player counters: Poison (Poison ≥ 10 = defeat), Energy, Experience, Radiation (Rad counters).
- Global designation states:
  - The Monarch (👑).
  - The Initiative / Dungeons (🏰).
  - Day / Night (☀️ / 🌙).
  - City's Blessing.
- Planeswalker Emblems: Permanent passive abilities.

#### How it is standardized (PlayerBadgeStrip & EmblemTray Pattern):

- In data: `PlayerView` includes `counters.POISON`, `isMonarch`, `hasCitysBlessing`, and `GameView.emblems`.
- In UI: A compact pill bar beside player life:
  `[ 💖 20 ] [ 💀 3 ] [ ⚡ 4 ] [ 👑 Monarch ] [ ☀️ Day ]`
  Hovering over an emblem opens the enlarged card preview.

### 7.4 Keyword Ability Badges

In a match with many creatures on the board, reading card text to check for Flying, Deathtouch, or Trample creates cognitive load.

```
  ┌────────────────────────┐
  │  Questing Beast   4/4  │
  │                        │
  │   [🪽] [⚡] [☠️] [🛡️]  │  ◄── Visual badges on the frame
  └────────────────────────┘
```

#### How it is standardized (KeywordBadgeSet Pattern):

- In data: `CardView.rules` and `CardView.abilities` contain parsed keywords.
- In UI: A set of micro SVG icons on the lower-left corner of the permanent:
  - 🪽 Flying / Reach
  - ⚡ Haste / First Strike
  - ☠️ Deathtouch
  - 🦏 Trample
  - 🛡️ Vigilance / Hexproof / Ward
  - 💖 Lifelink

### 7.5 Revealed Information / Known Cards (Known Information Tray)

When an effect reveals an opponent's hand, those cards remain public knowledge until played or discarded.

```
  ┌────────────────────────────────────────────────────────┐
  │  Opponent's Hand:   [ 🂠 ] [ 🂠 ] [ 🂠 ]                 │  (3 hidden cards)
  │  Known Cards:       [ Bolt ] [ Push ]                  │  (Previously revealed)
  └────────────────────────────────────────────────────────┘
```

#### How it is standardized (KnownHandTracker Pattern):

- In data: XMage tracks shown cards in `PlayerView.revealedHand`.
- In UI: A miniature tray directly above the opponent's hidden hand displaying verified known cards face up.

### Summary of Component Architecture

| Standard Component | Solves | Implementation Complexity |
|---|---|---|
| `MultiFaceCard` | MDFCs, Transform, Werewolves, Sagas, Adventures | 🟢 Low (Flip button + alternate texture) |
| `AttachmentAnchor` | Auras, Equipment, and Mutate grouped visually | 🟢 Low (CSS / relative offsets) |
| `PlayerBadgeStrip` | Poison, Energy, Monarch, Day/Night, Emblems | 🟢 Low (Status icon badges) |
| `KeywordBadges` | Flying, Deathtouch, Trample, Haste, etc. | 🟢 Low (SVG icons on card sprite) |
| `KnownHandTracker` | Revealed cards after discard / look effects | 🟢 Low (Mini-tray of known cards) |

All of these connect directly to fields already sent by `GameView` from Java without requiring server changes.
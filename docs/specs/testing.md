# Testing robustness

Prefix: `TST`

How the project's own quality gates must behave, so that the real protocol never drifts
silently while the fake suite stays green. A rule here is held by a test exactly like a
behaviour rule: the test title carries the rule id, and `specCoverage.test.ts` fails when one
drifts. The testing layers themselves live in `docs/testing.md`; this file decides what they
must guarantee.

### TST-1 · Every state the client renders satisfies integrity invariants
Any `GameView` the web renders must be internally consistent: no object id appears in two
owning zones at once (battlefield, graveyard, exile, command list, sideboard, stack, hands,
revealed groups, watched hands), and the reported zone count (`handCount`) matches what the
client can see. The aggregated `exiles` view carries the same population as each player's
`exile` zone, so ownership is checked per player (adding both would double-count); `libraryCount`
has no full visible library view to compare against.

- Why: the fake suite replays recorded frames, so a protocol change that corrupts the state
  would stay green as long as the frames still replay. Verified against the current 128 frames:
  1,872 owning objects, 0 duplicated ids (probe 2026-10-23).
- Guard: `src/state/gameInvariants.test.ts`

### TST-2 · The invariants run over every recorded frame on every push
The TST-1 tests run on `web/fixtures/recorded/*.json` in `unit`, with no Java and no stack, so
a bad frame or a bad schema change fails before CI reaches the real stack.

- Why: the recorded frames are the cheapest real-protocol material the repo owns; they re-run
  on every push, unlike the five nightly real specs.
- Guard: `src/state/gameInvariants.test.ts`

### TST-3 · Every new fuzz anomaly signature blocks until triaged
The fuzz soak groups its anomalies by signature: a repeated state with no new prompts
(`sameStateUpdates` over the livelock threshold) and a prompt storm with no state change
(`promptsSinceUpdate` over its threshold) are different classes and are triaged separately. A
signature that has not been seen before makes the fuzz run fail; the failure is the queue for
the next triage: either a real bug (a regression test is written) or a known pattern (the
signature joins an allowlist with a reason).

- Why: the fuzz runs nightly and has reported eight livelocks in 280 games (2026-10-19..23),
  but nothing turns a signature into a regression test — the sensor does not close the loop.
- Guard: `scripts/fuzz-triage.test.mjs`

### TST-4 · A failed integration layer is a red run
When the integration report (`self-test`, `human-test`, `verify`, `verify-restart`, real e2e)
has a failing layer, the run that produced it must be red — no `continue-on-error` swallowing.
The published `status.json` carries the same status, and `scripts/check-status.mjs` already
fails the Pages run on any red layer.

- Why: before 2026-10-10 every nightly step ran `continue-on-error: true` and nothing read the
  result, so the nightly ran green for days while the published `status.json` said fake-e2e
  FAIL + integration FAIL (`AGENTS.md`, "Status dashboard").
- Guard: `scripts/workflows.test.mjs` (must be extended to forbid a
  `continue-on-error: true` on the integration step of `.github/workflows/pages.yml`)

### TST-5 · The real-mode e2e run covers every protocol-sensitive spec
The real e2e job runs the specs in `REAL_E2E_SPECS` in `scripts/integration-report.mjs`.
Every spec tagged `@real` (a spec that exercises a server round-trip the fake server cannot
faithfully reproduce) must be in that set, and every spec in the set must be tagged `@real`.

- Why: the nightly real-mode job covers eleven of ~330 specs; the set is the bound of what the
  real protocol proves, so it must be explicit and drift-checked (`docs/history/roadmap-resolved-2026-12.md` §4.4).
- Guard: `scripts/integration-report.test.mjs`

### TST-6 · Each guard has a verified fail mode
A guard whose verdict the suite cannot make red is not a guard. Every coverage gate and every
baseline-comparing guard (engine-view gap, mechanics, callbacks, invariants) must have a
fail-mode check: removing or corrupting the guarded fact makes the guard fail. The fail-mode
checks run in `scripts` or `unit`, never only manually.

- Why: an unverified guard can be silently maintained into a no-op; the repo already applies
  this routine to its layout guards ("verify the guard can fail", `AGENTS.md`).
- Guard: `src/state/gameInvariants.test.ts` (fail-mode tests); `scripts/coverage-gate.test.mjs`; `src/state/engineViewCoverage.test.ts`

### TST-7 · Isolated verify runs each script on a fresh proxy
The verify layer can opt in to isolation (`--isolate-verify` or `VERIFY_ISOLATE=1`): before
each verify script the proxy is restarted and the run waits for `/ready`, so every script
starts on a fresh proxy and clean server-side session state instead of degrading on a
long-lived stack. Isolation refuses to run together with `self-test`/`human-test`/`fuzz`
(those hold live sessions across a restart) and cleans the tables of the verify scripts whose
usernames are deterministically known (`multi-tenant-test.mjs`).

- Why: `AGENTS.md` documents that accumulated orphan sessions degrade the server callback
  channel and make verify/self-test flaky; the Phase 0 baseline (fresh stack) verified 10/10
  verify scripts in 83 s with zero residue. Default behaviour stays unchanged when isolation is off.
- Guard: `scripts/verify-isolate.test.mjs`

### TST-8 · Dev builds carry real Commander decks and a showcase table built from them
The dev deck list includes four real Commander precons, each a 100-card singleton deck with its
commander and real printings: Breed Lethality (Atraxa), Exquisite Invention (Saheeli), Vampiric
Bloodlust (Edgar Markov) and Plunder the Graves (Meren). The gallery entry "Commander showcase" and
the FakeServer scenario `showcase` (`SCENARIO=showcase npm run play:fake`) show the same
four-player table on turn 11, built from cards of those decks: your main phase with priority,
crowded boards with counters, tokens and equipment, a commander in the command zone and a full
graveyard. Two cards come from outside them, a battle and a saga on your board, because no precon
of those years has either and a table that leaves a permanent type or a chapter track out cannot
show how they are drawn. The table keeps the viewer's board settings, so the column view and the main
board with side panel can be compared on it. The card shapes it leaves out are on a table of their own
(TST-10).

- Why: the dev decks were land-only or built for one deterministic test, so manual checks and
  screenshots of the board showed nearly empty tables; the board rework needed a real, advanced
  Commander game to judge layouts (12-nov-2026). Every card was checked against the XMage 1.4.63
  set classes, so the decks also work against a local server. The battle was added on 13-nov-2026,
  when the card UI was next in the rework and it was the one permanent type the table never showed,
  and the saga with it once the chapters got their own badge (BRD-44), on chapter II of three so the
  three states of the track can be seen at once.
- Guard: `fixtures/commanderShowcase.test.ts` · `e2e/commander-showcase.spec.ts`

### TST-9 · A documentation PR runs only what documentation can break
A pull request that touches nothing but `docs/` and Markdown files skips the proxy, browser and
integration jobs of `Web client CI`. The rest runs as always, the guard between these specs and their
tests included. Any other file, any other event and any doubt run everything. `ci-ok` stays the one
required check: it accepts a skipped job only on such a pull request, and it is red when any job
fails or is cancelled.

- Why: every run takes 15 jobs of the about 20 the account runs at once, so on 28-dec-2026 several
  pull requests together waited up to 21 minutes for a runner, documentation included.
- Guard: `scripts/workflows.test.mjs`

### TST-10 · The card shapes the showcase lacks have a table of their own, true to the server
The gallery entry "Card shapes" and the FakeServer scenario `shapes` (`SCENARIO=shapes npm run
play:fake`) show one two-player table. Your side has a Class on level 2 of 3, a Room with its left door
unlocked and its right one locked, a disguised card, a mutated creature, a transformed double-faced
card, a flipped Kamigawa flip card and a phased-out creature. The rival has a manifested card, which
names nothing, and the mutated, transformed, flipped and phased-out creatures again, tapped. Every card
carries what the XMage server sends: the five shapes with a recording are the recorded permanents, field by
field, and the Room and the flip card, which no recording has, are written from the Java of the server
with the fields a recorded permanent has.

- Why: nobody can judge how a shape is drawn if no test table shows it, and the card UI was next in the
  rework (28-dec-2026). They are not on the showcase (TST-8) because its boards are already crowded and
  other specs measure them, and because its cards come from its four precons. The gallery had shown
  things a real game never does, such as a stack label the server does not send, so a fixture that only
  looks right is worse than none. Vehicles are left out on purpose.
- Guard: `fixtures/cardShapes.test.ts` · `e2e/card-shapes.spec.ts`

### TST-11 · The page opens without the data of screens nobody has opened yet
CI fails when the entry chunk goes over 470 KB gzip (`scripts/check-bundle-size.mjs`). A large table
that one screen needs loads with that screen, and the lobby fetches it ahead of time so opening the
screen does not wait: the token table comes with the game (CRD-21) and the deck catalogue with the deck
browser. The three starter decks stay in the entry chunk (`src/decks/starterDeckCatalog.ts`), because
joining or creating a table reads them at once. The keyword catalogue (`src/data/mtgKeywords.ts`) stays
too, because the help of the lobby and the cards read it, and it is generated with only the fields they
read. Code that only moves to another chunk the page also opens with is not a saving, even if the check
goes down.

- Why: the entry chunk had grown to 469.8 KB, so almost any pull request turned the check red
  (29-dec-2026). Raising the budget would only have made every first visit slower. Loading the
  whole deck browser on demand looked like 88 KB less, but the bundler had moved 60 of them to a shared
  chunk that `index.html` asks for as well, so only its data is loaded on demand. The waiting room is
  the same case and stays where it is: on demand it takes 203 KB off the entry chunk and 2 KB off what
  the page opens with, and the check would no longer notice growth (30-dec-2026). The keyword catalogue
  carried 8 KB of names and summaries nobody read, because the client shows the ones of `i18n.keywords`.
- Guard: `src/entryChunk.test.ts`

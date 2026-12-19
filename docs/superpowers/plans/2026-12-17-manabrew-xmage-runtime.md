# Manabrew XMage Runtime Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Manabrew player plays a full game on a real XMage server (`beta.xmage.today`) from the Manabrew UI, through a proxy that Manabrew hosts.

**Architecture:** Tasks 1-2 are in this repo (`xmage-nexus`): a deployable proxy-only image and recorded callback fixtures. Tasks 3-10 are in a fork of `witchesofthehill/manabrew`: a new `xmage` `GameRuntime` implementing `IGameApi` in TypeScript under `src/game/xmage/`, talking WebSocket JSON to `Mage.Proxy`. No change to their relay, hub, node or Rust protocol.

**Tech Stack:** Manabrew: React + TypeScript, Vitest, yarn, generated types in `@/protocol`. This repo: Java proxy, Node scripts, GitHub Actions, Docker.

**Spec:** `docs/superpowers/specs/2026-12-17-manabrew-xmage-runtime-design.md`

## Global Constraints

- English only in every artifact. No code comments (both repos).
- Manabrew: Conventional Commits (`<type>(<scope>)?: <subject>`, lowercase, no trailing period, <=72 chars); PR body sections `Summary`, `Why`, `Test plan`; wire types only from `@/protocol` (never hand-mirrored); extend existing files before creating new ones; diffs as small as possible; `yarn typecheck` (not `tsc --noEmit`) and `yarn fix:all` before commit.
- Manabrew's `AGENTS.md` bans agents from `commit`, `push`, branch creation and PR creation in their repo: in the fork, leave changes in the working tree and give the user the exact commands.
- This repo: do not commit unless asked. After touching `scripts/`, run `node --test scripts/*.test.mjs`.
- XMage usernames are at most 14 characters. The proxy URL must be `wss://` when the page is HTTPS.
- The runtime is opt-in: feature flag `xmageRuntime` plus a Settings toggle, same shape as `ironsmithRuntime` in `src/game/runtimeRegistry.ts`.
- Nothing XMage-specific outside `src/game/xmage/`, the registry entry, the feature flag, the preference and the connect screen.
- `manabrew-protocol` is not changed. If a prompt cannot be expressed, stop and record it in the PR instead.

## Review Focus

- A response for a prompt XMage has already superseded (a newer callback arrived) is dropped, not sent.
- `serverLink` going `lost` then `restored` mid-game keeps the board visible and does not duplicate prompts.
- A username over 14 characters is rejected in the connect screen before any socket opens.
- An XMage callback with no mapping becomes a visible "unsupported prompt" naming the callback, never a hang.
- Face-down or hidden opponent cards (no name, no set) render without throwing in the art lookup.
- `VERSION_MISMATCH` on login shows the proxy's XMage release and a plain message, not a raw error code.

---

## Part A — this repo (`xmage-nexus`)

### Task 1: Proxy-only container image, published per XMage release

**Files:**
- Create: `Dockerfile.proxy`
- Create: `.github/workflows/proxy-image.yml`
- Modify: `Mage.Proxy/README.md` (section "Using the proxy on its own": image name and tag rule; new subsection "Operating a hosted proxy": `/ready`, `/admin/status`, watchdog line, `ALLOWED_ORIGINS`, `ADMIN_TOKEN`, memory sizing)
- Test: `scripts/workflows.test.mjs`

**Interfaces:**
- Produces: image `ghcr.io/adamychen/mage-proxy:<xmage-release>` (e.g. `1.4.63`) and `:latest`, listening on 8787 (WS) and 8788 (HTTP), configured by the same env vars as `docker/entrypoint.sh`. Task 10 and the Manabrew compose proposal consume this name.

- [ ] **Step 1: Write the failing test.** In `scripts/workflows.test.mjs` add `proxy-image workflow publishes ghcr.io/adamychen/mage-proxy tagged with the XMage release and latest` asserting the workflow file exists, contains `ghcr.io/adamychen/mage-proxy`, and derives the tag from `Mage.Proxy/pom.xml`.
- [ ] **Step 2: Run** `node --test scripts/workflows.test.mjs` — expect FAIL (file missing).
- [ ] **Step 3: Create `Dockerfile.proxy`**: same JRE base, user, `ENV` and entrypoint as `Dockerfile`, copying only `Mage.Proxy/target/mage-proxy-*.jar` and `docker/entrypoint.sh`; no web stage.
- [ ] **Step 4: Create the workflow**: triggers `workflow_dispatch` and push of tags `v*`; builds the jar with `node scripts/build.mjs proxy` (it needs the fork checkout, reuse the steps `web-ci.yml` uses to obtain it), builds `Dockerfile.proxy`, pushes both tags with `GITHUB_TOKEN`.
- [ ] **Step 5: Run** `node --test scripts/workflows.test.mjs` — expect PASS.
- [ ] **Step 6: Verify the image locally.** `docker build -f Dockerfile.proxy -t mage-proxy-only .` then `docker run --rm -p 8787:8787 -p 8788:8788 mage-proxy-only`; `curl -s localhost:8788/ready` returns ready; `node Mage.Proxy/examples/headless-client.mjs` logs in against `localhost:17171` with the dev stack up.
- [ ] **Step 7: Write the operator subsection** in `Mage.Proxy/README.md` (facts already in that file and `AGENTS.md`; no new claims).

### Task 2: Record callback sequences as fixtures

Today `record.mjs` captures one `GAME_UPDATE`. The adapter tests need the prompt callbacks with their `gameView`.

**Files:**
- Modify: `scripts/rec-lib.mjs`, `scripts/record.mjs`
- Create: `web/fixtures/recorded-callbacks/<name>.json`, `web/fixtures/recorded-callbacks/manifest.json`
- Test: `web/fixtures/recordedCallbacks.test.ts`

**Interfaces:**
- Produces: for each name in `priority`, `ask-mulligan`, `target`, `mana-payment`, `choose-number`, `choose-mode`, `attackers`, `blockers`: a file `{recordedAt, xmageRelease, events: Array<{method: string, data: unknown}>, responses: Array<{requestId: string, action: string, args: unknown}>}` where `events` are the callbacks in arrival order and `responses` are what the driver sent. Tasks 5-8 import these files.

- [ ] **Step 1: Write the failing test** `recordedCallbacks.test.ts`: every manifest entry's file exists, every `events[i].method` is a key of the callback table in `Mage.Proxy/README.md` "Player Interaction", and each file has at least one prompt event and one response.
- [ ] **Step 2: Run** `npm --prefix web test -- recordedCallbacks` — expect FAIL.
- [ ] **Step 3: Extend `rec-lib.mjs`** with `captureSequence(driver)` that keeps every `event` frame from `GAME_SELECT` onward until the driver's `until(event)` predicate holds, plus the requests it sent. Register one driver per name above in `record.mjs`, reusing the existing deck and `onSelect` boilerplate.
- [ ] **Step 4:** `node scripts/ctl.mjs restart all`, then `node scripts/record.mjs all`; commit-ready files appear under `web/fixtures/recorded-callbacks/`.
- [ ] **Step 5: Run** the test again — expect PASS; then `node scripts/test.mjs unit typecheck`.

---

## Part B — Manabrew fork

Set up once: fork `witchesofthehill/manabrew` under the user's account, clone, branch `feat/xmage-runtime` from `main` (the user runs these; see Global Constraints). Copy the Task 2 fixtures into `src/game/xmage/__fixtures__/`. For each Part B task, a "Commit" step means: write the message and the command to the user, do not run it.

### Task 3: Contract inventory

**Files:**
- Create: `docs/agents/XMAGE_RUNTIME.md` (the subsystem doc their `AGENTS.md` asks for, linked from the navigation map)

**Interfaces:**
- Produces: the exact mapping table `XMage callback -> Manabrew prompt type -> response type`, with field-level notes. Tasks 5-8 implement it row by row; a divergence from the spec table is recorded here.

- [ ] **Step 1:** Read `manabrew-rs/crates/manabrew-protocol/src/prompts/*.rs`, `src/protocol` generated types, `src/stores/gameStore.types.ts` (`ClientGameView`, `ClientCardDto`) and `src/components/prompts/*`.
- [ ] **Step 2:** For each callback in the eight fixtures, write the row: source fields, target prompt, how the response is built, what is lossy. Mark every callback with no fit as `unsupported`.
- [ ] **Step 3:** Cross-check each row against the matching fixture file; a row with no fixture is marked untested.

### Task 4: Proxy connection

**Files:**
- Create: `src/game/xmage/xmageConnection.ts`
- Test: `src/game/xmage/xmageConnection.test.ts`

**Interfaces:**
- Produces: `class XmageConnection { constructor(url: string, socketFactory?: (url: string) => WebSocket); connect(args: {host: string; port: number; username: string}): Promise<{xmageRelease: string; protocolVersion: string}>; request<T>(action: string, args?: object): Promise<T>; onEvent(handler: (e: {method: string; data: unknown; objectId?: string}) => void): () => void; onLink(handler: (state: 'lost'|'retrying'|'restored'|'failed') => void): () => void; close(): void }`
- Errors: `class XmageError extends Error { code: string }`, with `code === 'VERSION_MISMATCH'` and `'WARMING_UP'` mapped from the proxy's `errorCode`.

- [ ] **Step 1: Failing tests** with a scripted fake socket: `request correlates result frames by requestId`; `connect rejects with code VERSION_MISMATCH`; `WARMING_UP retries up to 5 times with 1s spacing`; `onEvent delivers event frames and not result frames`; `username longer than 14 characters rejects before opening a socket`.
- [ ] **Step 2: Run** `yarn vitest run src/game/xmage/xmageConnection.test.ts` — expect FAIL.
- [ ] **Step 3: Implement** to the interface above; frame shapes are in `Mage.Proxy/README.md` ("Talk to it").
- [ ] **Step 4: Run** the test — expect PASS. **Step 5:** `yarn typecheck` and `yarn fix:all`. **Step 6: Commit** `feat(xmage): add proxy websocket connection`.

### Task 5: State projection

**Files:**
- Create: `src/game/xmage/xmageProjection.ts`
- Test: `src/game/xmage/xmageProjection.test.ts`

**Interfaces:**
- Consumes: the `gameView` objects inside the Task 2 fixtures.
- Produces: `projectGameView(view: XmageGameView, previous: ClientGameView | null): ClientGameView` with `unavailableFields` listing what XMage does not send. `XmageGameView` is a local type that narrows the proxy payload; use `web/schema/contract.schema.json` from this repo as the source of its shape.

- [ ] **Step 1: Failing tests** per fixture: `projects the priority fixture to a view with the expected players, life and zone counts`; `a face-down opponent card projects without a name and does not throw`; `a mutated permanent projects as one card with its merged stack`; `fields XMage never sends are named in unavailableFields`.
- [ ] **Steps 2-6:** run (FAIL), implement, run (PASS), typecheck and format, commit `feat(xmage): project xmage game views`.

### Task 6: Priority, ask and mulligan prompts

**Files:**
- Create: `src/game/xmage/xmagePrompts.ts`
- Test: `src/game/xmage/xmagePrompts.test.ts`

**Interfaces:**
- Produces: `class PromptTranslator { constructor(conn: XmageConnection, gameId: string); handleEvent(e: {method: string; data: unknown}): {state?: ClientGameView; prompt?: Prompt}; respond(promptId: number, output: PromptOutput): Promise<void>; current(): Prompt | null }`. The prompt ID is a counter owned here; `respond` with an ID that is not the current one resolves without sending (Review Focus 1).

- [ ] **Step 1: Failing tests** against `priority` and `ask-mulligan` fixtures: `GAME_SELECT becomes a choose-action prompt listing each playable object`; `passing sends the same request the recorder sent`; `GAME_ASK mulligan becomes a mulligan prompt and keep/mulligan map to the recorded responses`; `a response for a superseded prompt id sends nothing`; `an unmapped callback yields an unsupported prompt naming the callback`.
- [ ] **Steps 2-6:** run (FAIL), implement, run (PASS), typecheck and format, commit `feat(xmage): map priority and mulligan prompts`.

### Task 7: Targets and numbers

**Files:**
- Modify: `src/game/xmage/xmagePrompts.ts`, `xmagePrompts.test.ts`

**Interfaces:**
- Consumes: Task 6 `PromptTranslator`. Adds rows for `GAME_TARGET`, `GAME_SELECT_TARGETS`, `GAME_TARGET_AMOUNT`, `GAME_GET_AMOUNT`, `GAME_CHOOSE_NUMBER`, `GAME_CHOOSE_MODE`, `GAME_CHOOSE_ONE`, `GAME_CHOOSE_ABILITY` per Task 3.

- [ ] **Step 1: Failing tests** with the `target`, `choose-number` and `choose-mode` fixtures: incremental selection sends one request per pick and the final confirm; min and max bounds copy from the callback; cancel maps to the proxy's cancel action.
- [ ] **Steps 2-6:** run, implement, run, typecheck and format, commit `feat(xmage): map target and number prompts`.

### Task 8: Mana payment and combat

**Files:**
- Modify: `src/game/xmage/xmagePrompts.ts`, `xmagePrompts.test.ts`

**Interfaces:**
- Adds rows for `GAME_PLAY_MANA`, `GAME_PLAY_XMANA` (manual payment by source: the response sends the chosen source's id as the recorder's `sendPlayerUUID` did) and the attacker and blocker selections.

- [ ] **Step 1: Failing tests** with `mana-payment`, `attackers`, `blockers`: choosing a source sends its id and the next `GAME_PLAY_MANA` shows the reduced cost; cancel returns the spell to hand per the fixture; declared attackers match the recorded response; an unselectable creature is not offered.
- [ ] **Steps 2-6:** run, implement, run, typecheck and format, commit `feat(xmage): map mana payment and combat prompts`.

### Task 9: Deck conversion and `IGameApi`

**Files:**
- Create: `src/game/xmage/xmageDeck.ts`, `src/game/xmage/XmageGameApi.ts`
- Test: `src/game/xmage/xmageDeck.test.ts`, `src/game/xmage/XmageGameApi.test.ts`

**Interfaces:**
- Produces: `toProxyDeck(deck: Deck): {name: string; cards: Array<{name: string; amount: number; setCode?: string; cardNumber?: string}>; sideboard: [...]}` (shape from `Mage.Proxy/README.md` "Deck Management"); `class XmageGameApi implements IGameApi` with `startGame` creating a table against an XMage AI seat, joining it and starting; `respond` delegating to `PromptTranslator`; `sendDirective` mapping concede; `endGame` closing the connection; `getPrompt` returning `current()`.

- [ ] **Step 1: Failing tests:** `toProxyDeck keeps set code and collector number when present`; `a deck over 100 cards in a 60-card format is passed through for the server to reject, and the rejection reaches the UI as a deck error`; `startGame creates the table, joins and starts, in that order, against a scripted proxy`; `a GAME_OVER event ends the session and publishes the outcome`.
- [ ] **Steps 2-6:** run, implement, run, typecheck and format, commit `feat(xmage): implement the xmage game api`.

### Task 10: Registration, connect screen, verification, PR

**Files:**
- Modify: `src/game/runtime.types.ts` (add `"xmage"` to `GameRuntimeKind`), `src/game/runtimeRegistry.ts`, `src/featureFlags.ts`, `src/stores/usePreferencesStore.ts`, the settings view that hosts the Ironsmith toggle, `AGENTS.md` navigation map
- Create: `src/views/XmageConnect.tsx` (+ route in `src/router.tsx`)
- Test: `src/game/runtimeRegistry.test.ts` (extend), `src/views/XmageConnect.test.tsx`

**Interfaces:**
- Consumes: Task 4 `XmageConnection`, Task 9 `XmageGameApi`.
- Produces: `isXmageRuntimeEnabled(): boolean` (flag AND preference), mirroring `isIronsmithRuntimeEnabled`.

- [ ] **Step 1: Failing tests:** `the xmage runtime is absent from getAvailableGameRuntimes when the toggle is off`; `appears when flag and toggle are on`; `connect screen rejects a 15-character username without opening a socket`; `connect screen shows the proxy's XMage release and a plain message on VERSION_MISMATCH`.
- [ ] **Steps 2-4:** run (FAIL), implement (fields: proxy URL defaulting to a constant the maintainers set, XMage host/port defaulting to `beta.xmage.today:17171`, username, then table choice: new table vs XMage AI, or open tables from `lobby` frames), run (PASS).
- [ ] **Step 5: Manual verification** (their rule: browser via `./dev start`, no headless browsers). Local oracle first: this repo's `node scripts/ctl.mjs restart all`, proxy `ws://127.0.0.1:8787`, play one full game vs `COMPUTER_MAD`; then the same on `beta.xmage.today` through the Task 1 image. Record in the PR: priority, a targeted spell, a mana payment, an attack, game over. Anything unsupported goes in the PR as a known gap.
- [ ] **Step 6: Full checks** `yarn typecheck`, `yarn fix:all`, `yarn test`.
- [ ] **Step 7:** Give the user the commit commands, the push command, and the PR body (`Summary`, `Why`, `Test plan`, `Demo`), citing issue #137, PR #138 and the Task 1 image name; propose the compose service and the default proxy URL as suggestions for the maintainers.

## Self-review notes

- Spec coverage: runtime registration (T10), five modules (T4, T5, T6-8, T9), mapping table (T3, T6-8), connect screen (T10), recorded-frame evidence (T2 and tests), proxy hosting section (T1), constraints (Global Constraints), open risks (T3 and the PR gaps list). Non-goals have no task by design.
- Type consistency: `XmageConnection`, `PromptTranslator`, `projectGameView`, `toProxyDeck`, `XmageGameApi`, `isXmageRuntimeEnabled` are defined once and consumed under the same names.
- Known unknown: Task 3 reads the real prompt types; Tasks 6-8 are written to its output and may change row details but not task boundaries.

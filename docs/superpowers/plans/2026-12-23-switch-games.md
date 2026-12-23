# Switching Between Games Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A player with several games in progress moves between them, and to the lobby, without conceding any.

**Architecture:** The game on screen keeps using the existing single-game store fields. A new `matches` map holds one light entry per game being played. Events of a game that is not on screen go to a background handler that updates its entry and runs the same automatic answers as on screen. Switching swaps the screen fields from the entry and calls `joinGame`, whose proxy replay brings the current state and pending prompt.

**Tech Stack:** React 19, TypeScript, Vitest, Playwright with the FixtureServer; Node for the real-stack script.

**Spec:** `docs/superpowers/specs/2026-12-23-switch-games-design.md`

## Global Constraints

- Work in `../xmage-nexus-switch-games`, branch `feat/switch-games`, from `origin/master` 0.10.2.
- No changes to `Mage.Proxy` or the fork.
- English in code, tests and docs; no comments in code unless needed to match a rule reference; new UI strings in all nine locales.
- A game off screen never takes the screen by itself. Switching and "Go to lobby" never send `CONCEDE` or `quitMatch`.
- Watched games get no entry.
- Behaviour rules are `GME-3` to `GME-7` in `docs/specs/game.md`, and test titles start with the rule id.
- Each task's commit step runs only if the user has authorised commits. No push, version bump or release in this plan.

## Review Focus

- `joinGame` refused because the game ended meanwhile: the tab goes away and the player lands in the lobby with the reason (Task 3).
- Fast A → B → A: late replies for B do not touch A's board or chat (Task 3).
- A rollback vote or permission request from a game off screen: it waits for that game and never opens over the current board (Task 2).
- Reload while the other game waits for an answer: its alert comes back (Task 4).
- The same account answers from another window: "your turn" clears (Task 2).

---

### Task 1: Prove two real games at once

**Files:**
- Create: `scripts/verify-two-games.mjs`
- Modify: `scripts/test.mjs` (`VERIFY_SCRIPTS`, before `verify-report.mjs`), `AGENTS.md` (count and list of `verify`)

- [ ] **Step 1: Write the script**, following `verify-player-leave.mjs` (`wsConn`, `check`, `disconnect` in `finally`, username of 14 characters or fewer). One connection, two HUMAN + SIM duel tables, `joinGame` on each `START_GAME`. It answers prompts only for the game it is told to. Checks:
  - `START_GAME` of both carries a `currentTableId`, and the two differ
  - after `joinGame(B)`, `joinGame(A)` replays a view of A and its unanswered prompt
  - with A left unanswered, B advances at least one turn; then answering A advances A
  - in the last view of both games my player has `hasLeft` not true
- [ ] **Step 2: Run it**

Run: `node scripts/ctl.mjs restart all && node scripts/verify-two-games.mjs`
Expected: every line `PASS`, exit 0. **If a check fails for a product reason, stop and report: the design rests on it.**

- [ ] **Step 3: Commit** `test(verify): two games in progress on one account`

### Task 2: Track games off screen

**Files:**
- Create: `web/src/state/matches.ts`, `web/src/state/matches.test.ts`, `web/src/state/automaticReply.ts`, `web/src/state/automaticReply.test.ts`
- Modify: `web/src/state/slices/game.ts`, `web/src/state/eventHandler.ts`, `web/src/state/actions.ts`, `web/src/state/events/{game,prompts,sideboard}.ts`

**Interfaces:**
- Produces, in `slices/game.ts` (`GameSlice.matches: Record<string, MatchEntry>`, initially `{}`):

```ts
export interface MatchEntry {
  gameId: string
  tableId: string | null
  parentTableId: string | null
  tableName: string | null
  view: GameView | null
  waiting: 'prompt' | 'sideboard' | null
  waitingMethod: string | null
  waitingTurn: number | null
  sideboard: { data: unknown; receivedAt: number } | null
  request: unknown | null
  ended: GameEndInfo | null
  log: LogEntry[]
  inLobby: boolean
}
```

- Produces, in `matches.ts`:
  - `upsertMatch(gameId: string, patch: Partial<MatchEntry>): void`
  - `removeMatch(gameId: string): void`
  - `isOnScreen(s: AppState, gameId: string): boolean`: phase `game` with that `gameId`, or `resumingGameId === gameId`
  - `opensInBackground(s: AppState, gameId: string, tableId: string | null): boolean`
  - `routeBackgroundEvent(method: string, objectId: string | null, data: unknown, messageId?: number): boolean`: true when consumed
- Produces, in `automaticReply.ts`:
  - `type AutomaticReply = { kind: 'uuid' | 'boolean' | 'string'; value: string | boolean }`
  - `automaticReply(method: string, gameId: string, data: unknown, view: GameView | null, settings: AppState['settings']): AutomaticReply | null`
  - `sendAutomaticReply(reply: AutomaticReply, gameId: string): void`

- [ ] **Step 1: Write `automaticReply.test.ts`**, one test each. The first four return a reply:
  - "starting player" target with `autoStartingPlayer` → first target, `uuid`
  - `GAME_ASK` matching a remembered answer → its boolean
  - choice matching a remembered choice that is on offer → `string`
  - `GAME_SELECT` with smart stops on, my priority and nothing playable → `{ kind: 'boolean', value: false }`
  - null for: smart stops off, a playable spell, a user phase stop, selectable attackers, a mulligan, a vote
- [ ] **Step 2: Run** `npm --prefix web test -- automaticReply`. Expected: FAIL, module missing.
- [ ] **Step 3: Implement** by extracting the decisions from `handleGameTarget`, `handleGameAsk`, `applyChoiceMemory` and `maybeAutoPass`, and have those call the extracted code. Existing log lines, stop cues, rollback-vote and library-plan guards stay with the on-screen callers.
- [ ] **Step 4: Run** `npm --prefix web test -- automaticReply store eventHandler`. Expected: PASS with no edits to existing tests.
- [ ] **Step 5: Write `matches.test.ts`.** A is on screen from table `t-a`; B is from table `t-b`.

```ts
it('GME-4: a game from another table is joined without taking the screen')
// START_GAME {gameId:'B', currentTableId:'t-b'} → gameId 'A'; matches.B.tableId 't-b'; joinGame('B') sent once
it('GME-4: the next game of the match on screen takes the screen')
// START_GAME {gameId:'A2', currentTableId:'t-a'} → gameId 'A2'; matches.A undefined
it('GME-4: the next game of a match off screen stays off screen')
// B known; START_GAME {gameId:'B2', currentTableId:'t-b'} → gameId 'A'; matches.B undefined; matches.B2 defined
it('GME-4: with no live game on screen a new game opens')
it('GME-5: a prompt off screen marks the game and leaves the board alone')
// GAME_TARGET for B → matches.B.waiting 'prompt'; feedback and game references unchanged; prompt_open played once
it('GME-5: an empty priority window off screen is passed by smart stops')
// sendPlayerBoolean(false,'B') sent; waiting null
it('GME-5: an answer given in another window clears the mark')
// GAME_SELECT for B, then GAME_UPDATE with me.hasPriority false → waiting null
it('GME-5: an update keeps the mark of a prompt that is not a priority window')
// GAME_TARGET, then GAME_UPDATE same turn → 'prompt'; GAME_UPDATE of a later turn → null
it('GME-5: a rollback vote off screen waits for its game')
// USER_REQUEST_DIALOG for B → matches.B.request set, waiting 'prompt'; userRequest and rollbackVote null
it('GME-5: sideboarding off screen marks the game')
// SIDEBOARD objectId 't-b' → waiting 'sideboard'; sideboardScreen null
it('GME-5: automatic sideboard submission works off screen')
// autoSubmitSideboard on → submitDeck('t-b', …); waiting null
it('GME-6: a match that ends off screen is kept as finished')
// END_GAME_INFO for B, match over → matches.B.ended set, waiting null; gameId 'A'; gameEnd null
it('GME-4: a watched game gets no entry')
it('GME-4: a new game off screen gets the mana payment and remembered answer settings')
// GAME_INIT for B → sendManaPaymentMode(…, 'B')
```

- [ ] **Step 6: Run** `npm --prefix web test -- matches`. Expected: FAIL.
- [ ] **Step 7: Implement.**
  - `handleMessage` calls `routeBackgroundEvent` before both existing guards in `handleEvent`. It consumes events whose `objectId` is an entry off screen, or the `tableId` of one for `SIDEBOARD`.
  - `opensInBackground` is true when a live played game on screen has a different known `tableId`, when `tableId` belongs to an entry off screen, or when another game is being resumed. With an unknown `tableId` it is false, which keeps today's behaviour.
  - A new game of the same table replaces the old entry.
  - Prompts are `/^GAME_(SELECT|ASK|TARGET|CHOOSE_|PLAY_|GET_)/`. Try `automaticReply` first, then mark.
  - When a mark goes from null to set: `soundManager.play('prompt_open', 'ui')`, and `raiseAttention` if `document.hidden`.
  - The game on screen also has an entry, created on `START_GAME` or a `GAME_INIT` with a controlled player. It is removed when its match is over.
  - `GAME_OVER` off screen records match history from `entry.view`; `recordMatch` takes the view as a parameter.
  - Split `handleSideboard` into `buildSideboardScreen(data: unknown): Promise<SideboardScreenState | null>` and `submitSideboard(screen: SideboardScreenState): void`, shared with the background path.
  - `disconnected` clears `matches`.
- [ ] **Step 8: Run** `npm --prefix web test && npm --prefix web run typecheck`. Expected: PASS.
- [ ] **Step 9: Commit** `feat(game): keep track of the games that are not on screen`

### Task 3: Switch, and go to the lobby without conceding

**Files:**
- Modify: `web/src/state/matches.ts`, `web/src/state/actions.ts` (`returnToLobby`), `web/src/state/store.ts` (exports)
- Test: `web/src/state/matches.test.ts`

**Interfaces:**
- Consumes: Task 2.
- Produces: `switchToGame(gameId: string): Promise<boolean>`, `parkGame(): void`

- [ ] **Step 1: Write the tests**

```ts
it('GME-3: switching never concedes')            // commands sent for A and B include neither CONCEDE nor quitMatch
it('GME-3: switching shows the other board at once and joins its game')
// game === matches.B.view, gameId 'B', phase 'game' before joinGame resolves; joinGame('B') sent
it('GME-3: leaving a pending decision marks the game that is left')   // feedback set on A → matches.A.waiting 'prompt'
it('GME-3: coming back restores that game\'s log')
it('GME-3: nothing of the previous board stays open')
// feedback, combat, userRequest, viewer, playerMenu, rollbackVote, libraryPlan, waitingFor null; playableIds []
it('GME-3: a game the server no longer has goes away')
// joinGame {ok:false} → matches.B undefined, phase 'lobby', error set
it('GME-3: late replies of a game already left are ignored')
// A→B→A; then B's joinGame failure and chat id resolve → gameId 'A', phase 'game', gameChatId is A's
it('GME-3: switching to a game in sideboarding opens it with the time left')
// time 180, received 30 s ago → sideboardScreen.timeLeft 150
it('GME-3: a request that waited opens with its game')
it('GME-6: opening a finished game shows its end dialog without joining')   // gameEnd === ended; joinGame not sent
it('GME-3: switching away from a watched game stops watching it')
it('GME-7: going to the lobby keeps the game')
// parkGame → phase 'lobby', matches.A defined, no CONCEDE/quitMatch, loadActiveGame() null
it('GME-7: a parked game does not pull the player back')   // GAME_UPDATE for A in the lobby → phase 'lobby'
it('GME-3: leaving a match removes it')                    // returnToLobby → matches.A undefined
```

- [ ] **Step 2: Run** `npm --prefix web test -- matches`. Expected: FAIL.
- [ ] **Step 3: Implement.** `switchToGame` and `parkGame` share one private `leaveScreen()`: stash the game-channel log and mark, `leaveChat`, `endLibraryPlan`, `clearFlights`, reset the screen fields. `switchToGame` then sets the target fields, sends `joinGame`, and joins the chat; each reply is applied only if `getState().gameId` is still the target. `parkGame` also calls `clearActiveGame`. Extract the screen reset from `returnToLobby` so there is one list of fields.
- [ ] **Step 4: Run** `npm --prefix web test && npm --prefix web run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(game): switch games and go to the lobby without conceding`

### Task 4: Lobby and reload

**Files:**
- Modify: `web/src/state/matches.ts`, `web/src/state/eventHandler.ts` (`lobby` case), `web/src/lobby/useTableActions.ts` (`resumeGame`), `web/src/lobby/ActiveTablesBar.tsx` and `.css`, `web/src/lobby/LobbyScreen.tsx`, `web/src/i18n/locales/*.ts`
- Test: `web/src/state/matches.test.ts`, `web/src/lobby/ActiveTablesBar.test.tsx`

**Interfaces:**
- Produces: `syncMatches(tables: TableView[], username?: string): void`; `ActiveTablesBar` prop `waitingTableIds?: ReadonlySet<string>`; key `game.your_turn_badge` ("Your turn" / "Te toca")

- [ ] **Step 1: Write the tests**

```ts
it('GME-7: after a reload the other games come back with their alert')
// lobby with DUELING table t-b, me seated, games ['B1','B'] → matches.B, joinGame('B') sent once across two snapshots
// then replayed GAME_ASK for B → waiting 'prompt'; screen unchanged
it('GME-7: a table I only host, a tournament and a game I left are not listed')
it('GME-7: a game whose table is gone from the lobby goes away')
// only if the entry was inLobby, is off screen and has no `ended`; a just-started one absent from a stale snapshot stays
it('GME-7: a multiplayer game I was eliminated from is not listed after a reload')
// first replayed view: 4 players, me.hasLeft → removed; the same in a two-player view → kept (GME-1)
it('GME-7: the lobby says which game waits for me')   // ActiveTablesBar badge only on tables in waitingTableIds
it('GME-7: resuming opens the current game of the match')   // games ['B1','B'] → joinGame('B')
```

- [ ] **Step 2: Run** `npm --prefix web test -- matches ActiveTablesBar`. Expected: FAIL.
- [ ] **Step 3: Implement.** The current game is the last of `games`: the server adds them in match order, and today's `games?.[0]` reopens game one of a best-of-three. `resumeGame` calls `switchToGame` when there is an entry, and keeps its current path otherwise. The ids of games left in this session live in a module-level set, cleared on `disconnected`.
- [ ] **Step 4: Run** `npm --prefix web test && npm --prefix web run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(lobby): say which game waits for you and resume the current one`

### Task 5: Switcher, menu and end dialog

**Files:**
- Create: `web/src/game/MatchSwitcher.tsx`, `.css`, `.test.tsx`
- Modify: `web/src/game/GameScreen.tsx` (end of the strip's `left`), `web/src/game/MobileSpectator.tsx`, `web/src/game/GameMenu.tsx`, `web/src/game/GameEndDialog.tsx`, their tests, `web/src/i18n/locales/*.ts`

**Interfaces:**
- Consumes: `matches`, `switchToGame`, `parkGame`
- Produces: `<MatchSwitcher />`; `matchLabel(entry: MatchEntry): string`; test ids `match-switcher`, `match-tab-<gameId>`, `match-switcher-btn`, `game-menu-lobby`, `end-go-to-game`

- [ ] **Step 1: Write the tests**
  - `GME-3: no switcher with a single game`; one with two games; one while watching with one game in progress
  - `GME-3: labels` → `vs Ana` with two players, `tableName` with four
  - `GME-5: a waiting game says so`: visible badge, and the text in the accessible name
  - `GME-3: clicking a tab switches without asking`; the current tab has `aria-current="true"` and does nothing
  - `GME-3: narrow screens get one button`: it shows the count and waiting mark, and opens a menu with the same games
  - `GME-7: Go to lobby keeps the game`: calls `parkGame` with no confirm; absent for spectators and once the match is over
  - `GME-6: the end dialog offers the other game`: primary `end-go-to-game` only when the match is over and another entry has no `ended`; it prefers a waiting one
- [ ] **Step 2: Run** `npm --prefix web test -- MatchSwitcher GameMenu GameEndDialog`. Expected: FAIL.
- [ ] **Step 3: Implement.** Use the strip pill variables, `MenuItem` and `anchoredPanel`. Collapse to the button when `useNarrowScreen()` is true or when the tabs' natural width, measured in a hidden row, exceeds 30% of `.game-strip`. Measuring a hidden row avoids flicker between the two forms. English copy: `Go to lobby (the game goes on)`, `Go to {name}`, `Your turn`, `Finished`, `Games in progress`.
- [ ] **Step 4: Run** `npm --prefix web test && npm --prefix web run typecheck && node scripts/test.mjs i18n`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(game): switcher for the games in progress`

### Task 6: End to end, and docs

**Files:**
- Create: `web/fixtures/scenarios/twoGames.ts`, `web/e2e/two-games.spec.ts`
- Modify: `docs/specs/game.md` (GME-3 to GME-7 with `Why:` citing the report of 2026-12-21 and `Guard:`), `docs/specs/lobby.md` if a rule describes resume, `web/INTERACTION_COVERAGE.md`, `site/content.json`, `ROADMAP.md` §4 if listed

- [ ] **Step 1: Write the scenario.** Two games with different tables, opponents and hands. The second `START_GAME` carries `currentTableId`, and `joinGame` replays that game's last view and pending prompt, as the proxy does.
- [ ] **Step 2: Write the specs**
  - `GME-3`: two tabs; switch and back; each hand and prompt is the right one; the sent frames hold no `CONCEDE` or `quitMatch`
  - `GME-5`: a prompt in B marks its tab while A's board stays
  - `GME-7`: go to the lobby, see the mark, resume; reload with B waiting and the mark is back
  - `GME-3`: at 1280x720 and 390x844 no visible tab or opponent name is clipped, and the strip does not overflow
- [ ] **Step 3: Run** `cd web && npx playwright test two-games best-of-n concede reload-restore game-menu-overlay arena-chrome mobile a11y`. Expected: PASS. Look at the screenshots at both sizes.
- [ ] **Step 4: Check that the guards can fail.** Send `quitMatch` from `switchToGame`, then remove the collapse; the matching spec must go red each time. Restore both.
- [ ] **Step 5: Write the docs, then run everything**

Run: `node scripts/test.mjs unit typecheck build i18n scripts e2e`
Expected: PASS, including `specCoverage`.

- [ ] **Step 6: Play it on the real stack.** `node scripts/ctl.mjs restart all`, two duels in the browser: switch, answer in both, go to the lobby, resume, reload. Then `node scripts/test.mjs verify`. Expected: PASS.
- [ ] **Step 7: Commit** `docs(game): rules for playing several games at once (GME-3 to GME-7)`

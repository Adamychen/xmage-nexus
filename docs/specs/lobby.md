# Lobby and tables

Prefix: `LBY`

Everything between opening the app and the first game view: the login screen
(`web/src/lobby/LoginScreen.tsx`) and the setup wizard (`web/src/setup/SetupWizard.tsx`), the
table list (`LobbyScreen.tsx`, `TableFilterBar.tsx`), the create-table wizard
(`lobby/CreateTable/`), joining and watching (`useTableActions.ts`, `JoinTableDialog.tsx`), the
waiting room (`SpectatorStagingScreen.tsx`), invite links (`useInviteLink.ts`, `deepLink.ts`),
the history tab (`FinishedMatchesPanel.tsx`), the public ranking opened from the login screen
(`PublicRankingScreen.tsx`, route `#/ranking`) and the reload restore (`setup/bootRestore.ts`).
How their dialogs open, stack and close is `dialogs.md` (DLG-1 to DLG-4).

### LBY-1 · The proxy and the XMage server are two addresses, and a port is never guessed
The proxy (the WebSocket bridge the browser talks to) and the XMage server it plays on are separate
fields in the login screen and the setup wizard (where each one is shown: LBY-39, LBY-40), and the
URL parameters `?proxy=host:port` and `?server=host:port` fill them separately too. A link that names
only a server keeps a proxy the player set and otherwise uses the one that serves it. A port that is empty, not a number or outside
1–65535 stops the connection with a warning; it is never silently replaced by 8787 or 17171.

- Why: the proxy is multi-tenant, so one deployed proxy serves players of any server
  (`AGENTS.md`, "Multi-tenant proxy"). Port fields validate 1–65535 since `8fbb005e7b`, so that a
  mistyped port fails where the player can see it instead of connecting somewhere else.
- Guard: `src/lobby/LoginScreen.test.tsx` · `src/setup/SetupWizard.test.tsx` · `src/lobby/autoConnect.test.ts` · `src/lobby/serverPresets.test.ts`

### LBY-2 · A username has at most 14 characters
Both username fields (login screen and setup wizard) stop at 14 characters, the server's
`maxUserNameLength`. The fake server rejects a longer name with the server's own message, so a
test or script that generates longer names fails in fake mode too.

- Why: the server refuses longer names, and the misleading `Can't receive server state before
  other data` it logs on any failed login made that refusal look like an intermittent beta
  handshake bug (`docs/lessons.md`; `AGENTS.md`, "Smoke test against the public server").
- Guard: none yet (`maxLength={14}` in `LoginScreen.tsx` and `SetupWizard.tsx` and the check in
  `fixtures/fakeCore.ts` exist, but no test asserts the cap)

### LBY-3 · The official server has no account password field; table passwords still work
When the target server is `beta.xmage.today`, the login screen and the setup wizard do not show the
account password field, and send no password. The host decides, not the choice in the list: the same
host typed under "another server", with any port or in capitals, has no field either. Any other server
shows it, and it comes back empty: a password typed for one server never reaches the official one.
Table passwords are not affected: creating a private table and joining one keep a working password
field there, and the password travels with `createTable` and `joinTable`.

- Why: the public server runs with `authenticationActivated=false` and ignores account passwords
  (`2a64edb91f`). Until 2026-12-28 the field stayed on screen, disabled and with a note saying so: a
  field nobody can use is one more thing to read. Table passwords were turned off there too
  (`dfa2fbe3b4`) and brought back on 2026-09-20 (`web/COMPONENT_PARITY.md` U3/U4): the engine always
  checks a table password (`TableController.joinTable`, `Wrong password.`), verified live with a
  private table on beta.
- Guard: `src/lobby/LoginScreen.test.tsx` · `src/setup/SetupWizard.test.tsx` · `src/lobby/CreateTableDialog.test.tsx` · `src/lobby/JoinTableDialog.test.tsx` · `e2e/login-server.spec.ts`

### LBY-4 · The table list sorts like the desktop client and filters further
By default the list shows the player's own unfinished tables first, then tables with a free
seat, then the newest; "newest" and "oldest" are explicit choices. The filters are the desktop
client's (rated or unrated, open or passworded, constructed or limited tournaments, hide tables of
ignored players, only tables with a friend in a seat) plus a text search the desktop lacks, matching
table name, host, game type, format, notes and seated players. Tables of ignored players stay listed
until that toggle is on.
Saved filters come back on the next visit; a saved contradictory pair ("hide passworded" with
"passworded only") resolves to the "only" filter, and unreadable saved filters do not break the
lobby. The search, the status (all, open seats, in game), the mode and the popular formats are always
on screen; the rest of the filters sit behind "Filters", whose badge counts only what it hides.

- Why: desktop parity (`c1cd78ee27`, `web/COMPONENT_PARITY.md` U2), which also added the warning
  shown when joining an ignored player's table. The contradictory pair, saved by earlier versions,
  guaranteed an empty list (`f08ed4e46b`).
- Guard: `src/lobby/TableFilterBar.test.tsx` · `src/lobby/LobbyScreen.render.test.tsx`
  (the ignored-owner join warning is not asserted)

### LBY-5 · New seats wait for humans; bots are the server's own AI, never SIM
When creating a table every seat beyond the host's is an open human seat by default. A bot
is an explicit choice among the server's native AI types that can play a game (`COMPUTER_MAD`,
`COMPUTER_MONTE_CARLO`; see LBY-30 for the draft bot), and the client joins each bot seat with a
checked deck after creating the table. The proxy's `SIM` seat is never offered or sent, and a form
saved by an older client turns its SIM seats into open human seats.

- Why: `4fe0f8ab8a` (design `docs/plans/2026-10-10-sim-dev-only-design.md`): SIM is a test
  harness, release proxies reject it, and the native AI runs on any stock server including beta.
- Guard: `src/lobby/CreateTable/tableKind.test.ts` · `src/lobby/CreateTable/constants.test.ts` · `src/lobby/CreateTableDialog.test.tsx` · `e2e/wizard.spec.ts`
  (the legacy SIM-seat migration is not asserted)

### LBY-6 · Creating a table either completes or leaves nothing behind
The server creates a table and seats its players in separate calls. When a seat join fails (the
host's or a bot's) or the player cancels a deck check after the table exists, the client deletes
the table it just created. Cancelling before the table exists creates nothing.

- Why: `1546176cb2`. `createTable` and the seat joins are not atomic, so every failed retry left
  a stray table in the lobby (`docs/lessons.md`).
- Guard: `src/lobby/CreateTableDialog.test.tsx` · `src/lobby/CreateTable/useCreateTableForm.test.ts`

### LBY-7 · Joining goes through the deck dialog, except a limited tournament
Join takes a free human seat only: a full table, or one whose only free seats are AI seats,
shows an error and opens nothing. A limited tournament without a password is joined at once,
without a deck (the deck is built in the draft or sealed). Any other table opens the deck
dialog, which asks for a password only when the table has one. A rejected join is shown inside
that dialog, translated and dismissable, so the player can retype the password or pick another
deck without starting over.

- Why: the direct join mirrors the desktop's `joinTournamentTable` with no deck (U4-4,
  `289ab7edb6`). The rejection used to paint the raw server text (`Join Table Wrong password.`)
  in the lobby banner behind the dialog, with no way to close it (`71b37b421a`).
- Guard: `src/lobby/useTableActions.test.tsx` · `src/lobby/lobbyUtils.test.ts` · `src/lobby/JoinTableDialog.test.tsx` · `e2e/join-errors.spec.ts` · `e2e/staging.spec.ts`

### LBY-8 · Watching a match opens its waiting room; watching a tournament opens its bracket
Watching a regular match enters the spectator waiting room, which becomes the game when it
starts. Watching a tournament table opens the tournament bracket instead, where each running match
can be watched. A watch the server refuses shows the error and does not enter the waiting room. A watch
sent right after a start is re-sent every half second until the game opens: the server drops a watch that
arrives before the table is dueling and still reports it as sent, so a single call can be lost silently.

- Why: `e08e881492`. The dev AI-vs-AI shortcut sent its watch 5 ms after the start and lost it, so the
  player stayed in the lobby with no error (nightly `full-flow`, 2026-10-30). The server does not resolve table ids in `getTournament`, so the waiting
  room of a tournament stayed on "preparing" forever; the bracket uses the real tournament id
  that `SHOW_TOURNAMENT` carries.
- Guard: `src/lobby/useTableActions.test.tsx` · `src/lobby/CreateTable/useCreateTableForm.test.ts`

### LBY-9 · The waiting room informs about readiness but never blocks the start
Leaving the waiting room keeps the seat, and "Return to table" goes back to it. "Ready" is a mark the
client posts in the table chat (the server has no ready state); only a mark sent by the player it
names counts, and an AI seat counts as ready. Only the table owner can start or delete the table.
Starting while someone is not ready asks for confirmation instead of refusing.
The player's own deck and the ready button sit in their seat, and under the seats while the server has
not listed them in one yet, so they are never missing. The deck shown is the one the server accepted
for that table: a deck picked for another table, or in a join or a change it refused, never appears there.

- Why: the desktop waiting dialog has no ready toggle and lets the owner start a ready table at
  any time; the mark adds information, not a gate (decision U4-9, `289ab7edb6`).
- Guard: `src/lobby/SpectatorStagingScreen.test.tsx` · `src/lobby/JoinTableDialog.test.tsx` · `e2e/staging.spec.ts` · `e2e/staging-chat.spec.ts`

### LBY-10 · An invite link lands on the table and never carries the password elsewhere
`#join=<table>` opens the deck dialog with the table password from the link prefilled;
`#watch=<table>` watches the table. A link that names another server asks before switching, and
the switch logs in there with an empty password, never the saved one; declining leaves a visible
note. A table that is not in the lobby yet is retried for 10 seconds (the lobby broadcast lags)
with a "searching" note, then reported as gone.

- Why: the links shipped in `6e2c5cfa03`; the confirmed switch that resumes the invitation and the
  visible notes came from the interactive audit (`f08ed4e46b`); the empty password on a switch is
  `8fbb005e7b`. Opening the login screen prefilled for the other server instead is open work
  (`ROADMAP.md` §4.11).
- Guard: `src/lobby/useInviteLink.test.tsx` · `src/lobby/deepLink.test.ts` · `src/lobby/JoinTableDialog.test.tsx` · `e2e/invite-link.spec.ts`

### LBY-11 · A finished match shows every player
"Server matches" in the history tab shows each finished match with all of its players (a four-player
Commander pod shows four) and one marked winner; its details add their wins and the quit or timeout
markers. A result with draws is
read in the server's `[wins-draws-losses]` order.

- Why: `13382dbe99`. The panel showed only the first two players of a pod and read a result with
  draws as wins-losses-draws.
- Guard: `src/lobby/FinishedMatchesPanel.test.tsx`

### LBY-12 · A reload brings the player back
A device that holds a saved connection logs back in when the page loads, whether or not the
setup wizard was ever finished, and a game in progress reopens. The wizard shows only on a device
that has never played.

- Why: `453f4d1966`. The wizard's "seen" flag also gated the re-login, so a player who closed the
  wizard with the ✕ landed on a bare login screen after every reload (`docs/lessons.md`).
- Guard: `src/setup/bootRestore.test.ts` · `src/App.boot.test.tsx` · `e2e/reload-restore.spec.ts` · `e2e/reconnect-real.spec.ts`

### LBY-13 · Each format is reachable from one place: a popular chip or the "more formats" list
A format chip (Commander, Modern, Pioneer, Standard, Pauper, Limited) owns the tables whose deck
type names it as a whole word, so "Constructed - Premodern" is not Modern. Every other deck type
of the server catalogue that no chip owns is listed in the "more formats" dropdown, which always
offers Premodern. No deck type sits under two chips. Brawl is owned by the Commander chip.

- Why: the report of 22 Oct 2026 (app 0.5.0): Modern showed Premodern tables and Premodern had no
  option of its own. The substring match and the dropdown exclusion both hid it, and no test
  covered the catalogue.
- Guard: `src/lobby/TableFilterBar.test.tsx`

### LBY-14 · A table is in exactly one game-mode bucket: 1v1, multi-player or tournament
For every game type of the catalogue, a match with its seat count and a tournament of it each match
one of the mode filters (1v1, multi-player, tournament), never none and never two.

- Why: the mode filters decide from the seat count and words of the game type; no test checked that
  the catalogue's game types fall in a bucket, so a new game type could vanish from every filter.
- Guard: `src/lobby/TableFilterBar.test.tsx`

### LBY-15 · The custom starting life shows the life the format starts with
With **Custom starting life** off, its field shows the life the server will apply for the chosen
game type and deck type (40 for Commander, 30 for Commander Free For All with the Duel Commander
deck type, 20 for Free For All…), and turning it on starts from that number. A game type the
client does not know shows no number, only "Format default". With the option off the client sends
no life, so the server's own default always wins; the table only mirrors it
(`*Match.startGame()` in each `Mage.Server.Plugins/Mage.Game.*` module).

- Why: the field showed 20 for every format, so a Commander table looked like a 20-life game while
  it started at 40 (issue #23 follow-up).
- Guard: `src/lobby/CreateTable/constants.test.ts` · `src/lobby/CreateTable/CustomOptions.test.tsx`

### LBY-16 · The contributors are credited beside the login form
The login screen names its contributors in a list to the right of the login form, vertically
centred on it, under the heading "Contributors" in the player's language. The
names are a list, never a sentence, ordered by how much each one has worked on the client,
most first, and it stays out of the form's way: below 1100 px of width it moves under the form
instead of beside it, centred with it. It does not take focus or clicks.

- Why: the first credit was one sentence pinned to the corner, which read as a footnote and was
  hard to extend. A list in its own box grows by adding a name to `CONTRIBUTORS`
  (`LoginScreen.tsx`) and needs no translation per name. Each entry carries the commits that person
  has in the repository, a snapshot taken with `git shortlog -sn -- web Mage.Proxy scripts docs
  site`, and the screen sorts by it, so a name appended at the end of the list still lands where it
  belongs and nobody has to keep the file in order by hand (asked for on 28-nov-2026). The sum is
  per person, not per line of that output: one person commits under several names and emails, and
  reading the lines as people put 746 commits that belong to the repository's owner under another
  contributor's name, who had 16, leaving the user's 83 below both (user report, 2026-11-30). The
  identities each name covers are written down beside `CONTRIBUTORS`, and the way to check them is
  `git log --format='%an|%ae'`, not `shortlog` alone.
- Guard: `src/lobby/LoginScreen.test.tsx`

### LBY-17 · The account password is never saved on the device
The login screen and the saved connection keep the server, the proxy and the username, never the
account password. Reopening the client leaves the password field empty, and the saved connection
record has no password field at all. A reload comes back without it: the reconnect names the stream
id the proxy gave that login, and the proxy accepts that id as proof of the login while it still holds
the session (`ProxyClient.resumesStream`, `ProxyClientStreamTest`). Once the session has ended, the
login asks for the password again. Table passwords (LBY-3, LBY-10) are unaffected: they are typed per
table and never stored.

- Why: the saved connection (`mage-web-connection`) was written with the password in plain text, so any
  reader of the browser's storage could take the account. The review of 2026-10-25 flagged it as a
  security issue alongside the design findings. Its side effect, a reload that could not log back in
  while the proxy still held the old session (the reconnect was refused as "wrong password"), was
  fixed on 2026-10-30 by accepting the stream id.
- Guard: `src/state/persistence.test.ts` · `src/lobby/LoginScreen.test.tsx`

### LBY-18 · A table card stays inside the list at phone width
At 390 px every table card fits its column: the list is one column whose track can shrink, so the card's
buttons wrap or the card scrolls inside its own box, never past the list's edge.

- Why: the single column used `1fr`, which grows to the card's minimum content width (the two buttons side
  by side), so the card's right edge fell outside the list and its border was cut off. The compact list
  already uses `minmax(0, …)` for the same reason.
- Guard: `e2e/lobby-fit.spec.ts`

### LBY-19 · The lobby header's parts never overlap at desktop width
At 1280 px the brand, the navigation and the user actions sit side by side without overlapping. The
username is shortened with an ellipsis, the connection line is truncated, and the title stays on one line.
When the UI zoom leaves no room for the wordmark, it is clipped and the logo stands in for it; the heading
stays in the page for assistive technology, so the lobby is still recognised as the lobby.

- Why: a 11-character username wrapped onto two lines and pushed the user chip into the navigation, so the
  "Leaderboard" tab showed under the name (review of 2026-10-26).
- Guard: `e2e/lobby-fit.spec.ts`

### LBY-20 · A table shows a type badge only for a tournament
A tournament table carries the Tournament badge. An ordinary match carries no type badge: the absence of
that badge already says it is a match, so the card does not spend a chip on the default.

- Why: the swords icon on every match card repeated what the card already said, and it was the tenth chip
  in the card's header (review of 2026-10-26).
- Guard: `e2e/lobby-fit.spec.ts`

### LBY-21 · A table's format family has one colour, everywhere it appears
Every deck type belongs to exactly one of eight families: Commander (and its variants: Duel
Commander, Brawl, Oathbreaker, Tiny Leaders…), Standard (rotating and block constructed), Pioneer,
Modern, Eternal (Legacy, Vintage, Premodern, Old School), Pauper, Limited (draft, sealed,
Jumpstart) and Free (Freeform, Momir, Highlander, and any deck type that fits none of the others).
The family colours the format name wherever a table or a match is listed and the dot of the matching
format chip. The game mode is an icon (1v1, multiplayer, tournament), never a second colour, and the
format name is always written: the colour helps recognise a format, it never carries it alone. Each
family colour reaches 4.5:1 in the dark and the light appearance.

- Why: the user asked for a colour code for formats like the one ranks have (2026-10-27). Colouring
  the mode too would put two colour codes on one card; with 52 deck types a colour per type could not
  be told apart, so the colour is per family and a new deck type falls into Free instead of having none.
- Guard: `src/lobby/formatFamily.test.ts` · `src/lobby/TableCard.test.tsx` · `src/lobby/TableFilterBar.test.tsx` · `src/appearance/appearanceContrast.test.ts`

### LBY-22 · The table list is split by state, and finished tables are not in it
Tables waiting for players (waiting or ready to start) come first and tables in progress come next,
each under a heading with its count and both as cards, three to a row where the width allows it. A
finished table is not listed and does not count in the Tables tab: its result is in History (LBY-43).
The compact density shows every section as lines. Inside each section the order of LBY-4 holds.

- Why: the lobby review of 2026-10-27: finished tables were mixed with open ones at full size under
  "Available tables", and only six tables fitted a 1440×900 screen. The folded section that followed
  still offered tables nobody can join or watch, so it was dropped (Darío, 2026-12-29).
- Guard: `src/lobby/LobbyScreen.render.test.tsx`

### LBY-23 · A table shows what the server says about it, and nothing it does not know
The card shows the format, the game mode with its best-of, the taken and free seats, one mark per seat
(the avatar of its player, an AI, or an open seat; past seven, the rest are one "+N" mark) and the match
options the server packs in
`additionalInfoShort`: clock and buffer, range of influence, construction and pick time, custom rules,
rollbacks and, once a match is running, the score with the players in the server's order. An option the
client does not recognise is shown as the server wrote it, and the full server text is the facts' tooltip.
A seat has no "ready" mark (readiness lives in the waiting room, LBY-9) and a human seat no "Human" tag.
Pressing a card opens the table's details beside the list, below the filters; the X, Escape or a second
press closes them, and with no table chosen the list keeps the whole width. The details draw every seat
the server reports, open ones included, each with its player (avatar, name, rank emblem, flag, host
crown) or its AI type; the rating number and the history are in the seat's tooltip. There the table also
says whether it is closed to spectators, whose watch button is disabled unless the player sits at it.

- Why: the lobby review of 2026-10-27. A first redesign merged the format and the mode and lost the
  mode; the user caught it, so the card keeps every field it showed before. The green "ready" dot was
  lit on every occupied seat whatever the player had done, and the options reached the player only as
  raw text ("Wins: 2, Time: 20m(+10s), SP"). The seat rows left the card for the details panel, which
  opens only on request because a panel that is always there took room from the list (Darío, 2026-12-29).
- Guard: `src/lobby/tableInfo.test.ts` · `src/lobby/TableCard.test.tsx` · `src/lobby/TableDetails.test.tsx` · `src/lobby/LobbyScreen.render.test.tsx` · `e2e/lobby-fit.spec.ts`

### LBY-24 · The header navigates; creating starts from the "Create" menu beside the search
Under the brand go the address of the XMage server and the players online; pressing them also shows the
proxy and the round trip. The lobby header holds the brand, the tabs (Tables with its count, Decks, History, Ranking, underlined
when active), the active-table shortcut and the player's controls; beside the player's name goes the
round trip to the proxy in milliseconds. Creating a match or a tournament is a
"Create" menu at the end of the search row. The header is one row from 901 px up
(the user chip keeps only its avatar below 1180 px) and on a phone, where the tabs live in the bottom bar.

- Why: the lobby review of 2026-10-27: "New table" and "New tournament" sat among the tabs, the active
  tab looked like another button, and on a phone the header took three rows before the first table.
- Guard: `src/lobby/LobbyScreen.render.test.tsx`

### LBY-25 · A table whose format the server does not know says "Unknown format"
When the server cannot build a deck validator for a table (the creator sent a deck type it does
not have), it reports the deck type as `<deck type missing>`. The table card, the active tables
bar and the join dialog show "Unknown format" instead, the game type stays as it is, and the
placeholder never appears as a format in the table filters. Joining such a table is unchanged.

- Why: a Commander Free For All table on beta.xmage.today showed `<DECK TYPE MISSING>` as its
  title (report of 2026-10-28); the text comes from `Table.getDeckType()` in the XMage server.
- Guard: `src/lobby/TableCard.test.tsx` · `src/lobby/formatFamily.test.ts`

### LBY-26 · What's new is a bell in the top bar with notes written for players
The login screen and the lobby header have a bell button next to Settings. While a Nexus or XMage
release has not been seen it carries a gold dot; opening the panel marks every listed release
seen and clears the dot (the About dialog's News tab still does too). The panel shows the latest
Nexus release open, with its version and date in the header, older Nexus releases folded under
"Previous releases" with their count, and official XMage releases folded in their own section. It
closes with Escape or a click outside. The notes are the player part of each release: for Nexus
only the "What changed" block, without its "What's new in x.y" heading and without developer
groups (Under the hood); never the download table, raw HTML or images. A bold line on its own is a
group title.

- Why: the only sign of a new release was a dot inside the ⋯ menu, and the News tab showed the
  GitHub body as is, download table first, cut at 2 000 characters before the changes (report of
  2026-10-29, inspired by EDHPlay's bell).
- Guard: `src/system/WhatsNew.test.tsx` · `src/system/news.test.ts` · `e2e/about.spec.ts`

### LBY-27 · The public ranking's way back is the first control at the top
The public ranking (`#/ranking`) has one way back to the login screen: a "Back to login" button with a
left chevron, the first thing in the card's header above the title, as the deck editor puts "My decks"
first in its top bar. There is no second copy at the end of the page.

- Why: the button sat under the tables, so leaving a long ranking meant scrolling to the very bottom
  (report of 2026-10-31). The full-page screens put their exit at the top, and a single control keeps
  one place to look for it.
- Guard: `src/lobby/PublicRankingScreen.test.tsx`

### LBY-28 · The top tabs close the deck editor, so Decks opens on My decks
When the player goes from the deck editor to another tab (Tables, History, Ranking or the active-table
shortcut), the editor closes with its changes saved, so the Decks tab opens on My decks the next time.
Pressing the Decks tab while the editor is open also closes it and shows My decks.
Opening a deck from the create-table dialog still lands in the editor.

- Why: the Decks tab reopened the last deck the player had left, instead of the list they expect from a
  top-level tab (report of 2026-11-06).
- Guard: `src/lobby/LobbyScreen.render.test.tsx`

### LBY-29 · The bell finds a new release soon after a deploy, not a day later
The release list behind the bell (LBY-26) is kept for 24 hours. When the running app is newer than the
latest Nexus release in that list, the list was fetched before this version was released, so it is kept
for 10 minutes only and asked again after that, until GitHub lists the release. Tags that are not dotted
versions never count as newer.

- Why: 0.8.0 was deployed and released on 2026-11-11, but a player who had opened the web that morning
  kept seeing 0.8.0 in the header and 0.7.1 as the latest news until the next day.
- Guard: `src/system/news.test.ts`

### LBY-30 · The draft bot is never a seat, and a server without AI says so
A seat only ever offers player types that can play a game. The draft bot (`COMPUTER_DRAFT_BOT`)
drafts cards and nothing else, so the proxy keeps it out of `getPlayerTypes` (the enum's
`isWorkablePlayer` decides) and the client drops it from the types it is given and from its own
fallback list. The lobby still labels it where another client's table shows it. When no playable AI
is left, the seats step says the server has no AI for matches and offers no bot seat, instead of a
bot the server will refuse.

- Why: on beta.xmage.today the only AI published is the draft bot, so the wizard's single bot
  choice produced "A COMPUTER_DRAFT_BOT player can't join this table" and the table was deleted
  right after being created (LBY-6), leaving no game at all (report of 2026-11-13).
- Guard: `src/lobby/CreateTable/constants.test.ts` · `src/lobby/CreateTable/TourneySeatsStep.test.tsx` · `src/lobby/CreateTableDialog.test.tsx`
  (the proxy-side filter is guarded in Mage.Proxy, by PlayerTypesCommandTest)

### LBY-31 · A Freeform Commander table asks for a Freeform Commander deck
A table whose deck type or game type is Freeform Commander takes Freeform Commander decks as an exact
match, the way a Commander table takes Commander decks, and asks for 100 cards. The game type alone is
enough to recognise it, because a table created before its deck type was recorded arrives with
`<deck type missing>`. "Freeform Unlimited Commander" is a different format and is still read as a
limited table.

- Why: XMage pairs each commander variant with its own deck type, and a Freeform Commander table refuses
  a plain Commander deck, so offering one as the best match would send the player to a seat the server
  turns down.
- Guard: `src/lobby/joinDeckFit.test.ts`

### LBY-32 · Creating a table asks about each deck once, however many seats use it
Creating a match or a tournament validates my deck and the deck of every native AI seat, but it asks
about each deck once: a deck seated more than once, mine reused by a bot seat or one deck shared by
several bots, opens the deck issues dialog a single time and every seat joins with the deck I accepted
there, repaired entries included. Cancelling that dialog cancels the whole create, and a bot seat whose
deck is a different one is still asked about on its own.

- Why: a bot seat takes my own deck when it has no deck of its own (`resolveSimDeck`), so creating a
  table against the AI opened the same dialog twice on the same spot, with the same deck name, the same
  rows and the same buttons. The second one landed under the cursor as the first closed, which reads as
  a click the dialog swallowed (report of 2026-11-13, "Accept and play needed two clicks in 2 of 4
  attempts"). Asking twice about one deck is also a question the player has already answered.
- Guard: `e2e/deckvalidation.spec.ts` · `src/lobby/CreateTable/submitTable.test.ts`

### LBY-33 · The spectator waiting room shows the table it is watching, and invents nothing
The waiting room a spectator sees between an accepted watch and the first game view is the table
being watched: WATCHGAME names it (`currentTableId`, or `parentTableId` for a tournament sub-table)
and the lobby list describes it. A watch the client already holds is not sent again. With no seat
information the room says so and draws no seat: the layout is never chosen by a seat count that can
be zero, and the format label, the seat chip and the "Players" step stay silent rather than count
seats nobody reported. With seats, it draws exactly the ones the server
reports, one mat each, whatever the format. When the server
answers the watch with the board of the start of the game, which the client drops, the room says that
the game is already in progress and that its board will appear with the next play, in a region screen
readers announce. Until that view arrives, and in a player's waiting room, it says what it said before.

- Why: `handleWatchGame` cleared `watchingTable` while putting the client in the spectator phase, so
  the room had no name, no format and no seats, and `seats.length <= 2` read that emptiness as a
  duel: watching a Commander pod drew two invented seats with a VS between them, "Duel", "0 seats"
  and "Players 0/0" (report of 2026-11-23). The same handler re-sent the `watchGame` of a watch it
  already held, which `GameController.watch` refuses, so a bare "Command failed" sat over that room
  while no game view ever came.
- Why: the server only sends a watcher the live board when the game next updates, so on a slow turn the
  room said "Preparing to start…" over a game that had been running for a while, with nothing to tell
  the spectator what the wait was for (Darío, 2026-12-28). The text shortens no wait.
- Guard: `src/lobby/SpectatorStagingScreen.test.tsx` · `src/state/events/game.test.ts` · `src/state/store.test.ts` · `e2e/spectate-staging.spec.ts`

### LBY-34 · In the waiting room the red button is the one that gives up the seat
Of the two ways out of a table's waiting room, only one is destructive, and that is the one drawn
in red: `Leave the table`, which gives up the seat. `Back to the lobby` only closes the waiting
room for a player, who keeps their seat and can come back to it, so for a player it is a quiet
button. For a spectator that same button does leave the room, and there it is the red one.

- Why: they were the other way round, the quiet grey one taking the seat away and the red one
  doing nothing worse than closing a screen: "tengo un botón abajo de salir de la mesa en gris que
  me saca de la mesa, y uno en rojo arriba volver al lobby que me lleva al lobby pero no me expulsa
  de la mesa, creo que los colores están al revés" (28-nov-2026). Each button's own tooltip already
  said what it did; the colour said the opposite.
- Guard: `src/lobby/SpectatorStagingScreen.test.tsx`

### LBY-35 · Leaving a table the server will not release keeps you where you are and says why
The server only lets a player leave a table that is waiting or ready to start. When it refuses, the
waiting room stays open (with its chat) and says that the match has already started and only the host
can delete the table; it never sends the player to the lobby while the table still holds their seat,
and never shows a bare "Command failed". In the lobby, a table in `STARTING` reads as starting, not as
waiting for players.

- Why: a table whose host pressed Start but whose game never launched sits in `STARTING` on the
  server, which refuses `leaveTable` in that state, never expires it, and keeps the seat through a
  logout. The client sent the player to the lobby before the answer came, showed "Command failed",
  and listed the table as "Your table waiting (2/2)", so every retry looked like a broken button
  (report of 2026-12-02).
- Guard: `src/state/store.test.ts` · `src/lobby/ActiveTablesBar.test.tsx`

### LBY-36 · A player is a friend or ignored, never both
The player menu adds and removes a friend next to where it ignores one, and the player's own profile
manages both lists: friends can also be added there by name, so a friend does not have to be online.
Another player's profile has the same friend button. Adding a player to one list takes them off the
other, and the menu says so before the click. Names match whatever their case, and a name found in both
saved lists counts as ignored. Both lists live in this browser only: nothing is sent to the server, and
the other player is not told.

- Why: XMage 1.4.64 added a friends list to its desktop client (magefree/mage#17015) and Nexus had only
  the ignored one. A player who is both would be marked as a friend while their messages are hidden, so
  one store (`lobby/playerLists.ts`) holds the two lists and every change goes through it. Ignored wins
  a conflict, as on the desktop, because it is the list that protects the player.
- Guard: `src/lobby/playerLists.test.ts` · `src/lobby/UserActionModal.test.tsx` · `src/lobby/PlayerProfileModal.test.tsx` · `e2e/friends.spec.ts`

### LBY-37 · A friend carries the same mark wherever the lobby lists them
A friend has a green heart beside their name in the player list and in their seat in the details of a
table. A table card draws no names, so it names one friend who sits there and counts the others. The player list switches between everybody and friends, each with how many are online, and says
whether the list is empty because no friend is online or because there are no friends yet. The mark has a
text label, so it never depends on the colour alone, and it changes at once when the lists do. An AI seat
is never a friend, whatever its name.

- Why: the point of the list is to find people to play with, so the lobby has to answer "who is here" and
  "where are they sitting" without opening each player. In the details the seat already carries the mark, and a
  second chip above it would repeat it (LBY-20).
- Guard: `src/lobby/FloatingChat.test.tsx` · `src/lobby/TableCard.test.tsx` · `src/lobby/TableDetails.test.tsx` · `e2e/friends.spec.ts`

### LBY-38 · The friends online are one press away from the header
A button with two people in the header carries the number of friends online and opens the player list already
showing only friends; pressing it again closes the list. With no friend online it shows no number, and
the list says why it is empty. The chat buttons still open the chat, whatever the friends button
showed last, and whispering to somebody from the player list switches to the chat with the message
started. On a phone the button fits beside the others without cutting the brand name, down to 360 px.

- Why: the player list is the second tab of the chat panel, so seeing who is online took three presses
  and nothing in the lobby hinted that the list existed (review of 2026-12-28).
- Guard: `src/lobby/LobbyScreen.render.test.tsx` · `e2e/friends.spec.ts`

### LBY-39 · The server is chosen by name, and another server asks for its address right there
Each server has a name and one line that says what it is: the official server, XDHS, another server
and this computer. The login screen shows the chosen one with "Change", which unfolds the list; the
setup wizard shows the list open. Choosing another server opens its address and port in place with the
cursor in the address. An address given as `host:port` fills both fields when it is pasted, and also
when it is typed. An empty address stops the connection with a message. The last other server used is
remembered on the device and comes back when the player chooses it again. A known server on a port
that is not 17171 counts as another server, so the port is always in view. At desktop and phone width
no option, highlighted or not, is painted outside the list's outline.

- Why: the options were "Local", "Official", "XDHS" and "Custom", with no word on what each one is,
  and choosing "Custom" changed nothing on screen: the address was folded under the network settings
  next to the proxy. A player who was given a host and a port could not tell where to enter them
  (report of 2026-12-28). The same report showed the highlight sticking out: the four options were a
  segmented control, whose pill outline is made for one row, wrapped onto two.
- Guard: `src/lobby/LoginScreen.test.tsx` · `src/setup/SetupWizard.test.tsx` · `src/lobby/serverPresets.test.ts` · `e2e/login-server.spec.ts`

### LBY-40 · The proxy is set by the server, and shows only when it matters
Choosing a server also chooses the proxy that serves it, so the proxy is not on screen for the
official server, XDHS or this computer. It is a folded line, "Advanced connection (proxy)", in two
cases: when the player chooses another server, and whenever the proxy in use is not the usual one for
the chosen server (a link or a saved connection named it), so nobody connects through a proxy they
cannot see. Choosing another server keeps such a proxy. When the proxy refuses a server that is not on
its list (`SERVER_NOT_ALLOWED`), the message names the server and says who can add it.

- Why: almost no player needs the proxy, and next to the server fields it was read as one more thing
  to fill in (2026-12-28). A public proxy may limit the servers it reaches (`Mage.Proxy/README.md`,
  "Servers"), and its refusal reached the player as raw English text.
- Guard: `src/lobby/LoginScreen.test.tsx` · `src/lobby/serverPresets.test.ts` · `src/state/gateway-connect.test.ts`

### LBY-41 · The public web offers only servers a visitor can reach
"This computer" is offered in the desktop app and in development, and not on the public web (a build
whose default proxy is remote). There, the login screen and the setup wizard reach every server
through the web's own proxies, and a leftover connection to a proxy on the visitor's computer is
dropped.

- Why: playing on this computer needs XMage and a proxy running on it, which a visitor of the web does
  not have (decision of 2026-12-28). The wizard kept its own copy of the servers with the proxy fixed
  at `localhost`, so a new player who chose the official server or XDHS there could not connect. Both
  screens now read one list (`serverPresets.ts`).
- Guard: `src/lobby/LoginScreen.test.tsx` · `src/setup/SetupWizard.test.tsx` · `src/lobby/serverPresets.test.ts`

### LBY-42 · Creating a table is one page of sections
Creating a match shows its choices on one page: the name, the format and mode on one side, the seats
with their decks on the other, and the timing and the restrictions as groups folded by default whose
heading sums up what they hold. There is no review step and one primary action, "Create", which is
disabled, with the reason on screen, while something is missing.

- Why: the wizard asked for one screen per topic and then a review page that repeated them, so a table
  with the usual options took five presses (menus redesign of 2026-12-30).
- Guard: `src/lobby/CreateTable/constants.test.ts` · `src/lobby/CreateTableDialog.test.tsx`

### LBY-43 · History has my games, my win rates and the server's matches, with the same row
History opens on "My games": the games recorded on this device, newest first and grouped by day, under a
summary with the win rate, the record, the last results and the average length. "Win rates" groups the
same games by deck, format or opponent, and "Server matches" lists the matches the server reports
(LBY-11). The three lists share one row: the picture (the deck's cover, or the format's card), what was
played, who was there and the result. Opening a row shows every player of that game. A game played here
shows only what was recorded, so an opponent has no deck or life total, and in a pod that was lost no
winner is named. The deck and the format are kept for each game from its start until it ends, so a reload
in the middle of a game or a second game at once loses neither; a game whose start this page never saw
takes them from its table. The result comes from the server's end of game message
(`END_GAME_INFO`), and a draw is not recorded. The games live in the browser, one list per web address: an empty list says so and leads to
the server's matches.

- Why: the player's own games were a table of numbers behind a second tab, and the server's matches were
  large cards in another style (menus redesign of 2026-12-30). The deck and the format lived in a variable
  with room for one game, so a game reloaded half way was recorded with an unknown deck and no format
  (2027-01-01).
- Guard: `src/lobby/MatchesSection.test.tsx` · `src/state/store.test.ts` · `src/state/playedGames.test.ts`

### LBY-44 · The leaderboard groups players by tier and marks their division
The leaderboard lists the players of the room, or the published all-time ranking, under one heading per
tier, highest first, with the players without a rating last. Each row carries the division numeral on a
plate, so III and IV are told apart at a glance, and the place each player holds in the whole list, also
while a search hides the others. Beside the list, the player's own rank shows the rating, the place in
the room and how far the next tier is, over the ladder of tiers with their ratings.

- Why: the numerals were small and hard to tell apart, and the tier guide took the top half of the screen
  before the first player (menus redesign of 2026-12-30).
- Guard: `src/lobby/RankingView.test.tsx`

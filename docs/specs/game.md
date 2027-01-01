# The game session

Prefix: `GME`

The life of one game from the first view to the way out of it: the end of a match
(`web/src/game/GameEndDialog.tsx`), being eliminated while the pod goes on
(`EliminatedDialog.tsx`), the game menu's exit (`GameMenu.tsx`) and the state that decides when a
match is over (`web/src/state/events/game.ts`, `web/src/state/gameUtils.ts`).
How the board is drawn is `board.md` (BRD-3 to BRD-31), the side panel is `panel.md`, and how a
dialog opens, stacks and closes is `dialogs.md` (DLG-1 to DLG-4).

### GME-1 · The server says when a match is over; losing a game is not leaving the match
The client treats a match as finished only when the server's end-of-game report says so: the match
has an end time, or someone won the match. Then the end-of-game dialog offers a plain return to the
lobby, the client leaves the board by itself, and leaving does not concede, because there is nobody
left to concede to. A player who quits the match, runs out of time or idles out ends it this way: the
server records the quit and closes the match before it writes that report. Otherwise the match goes
on. The dialog keeps Close, which leads to sideboarding and the next game, and leaving the board asks
before giving the match up. That holds even when every other player is marked as having left the
game: XMage marks every player who loses a game that way, conceded or not, so the mark says the game
is over, never the match. The game menu leaves without conceding and without the confirmation only
when every other player has left the game and nothing says the match goes on (no end-of-game report
of a match that continues, no sideboarding).

- Why: report of 2026-11-13 (app 0.8.0): in a duel the opponent conceded, lost the game and quit the
  match, and the player was left on the board with no exit but conceding the match ("No way for me to
  leave without conceding").
- Why: report of 2026-12-12 (app 0.10.0): after winning the first game of a best-of-three the player
  could neither sideboard nor reach the second game, and the only way out was the lobby. The first
  version of this rule read "every other player has left" (`hasLeft`) as "the match is over". XMage
  sets that flag on every loser (`lostForced` → `setConcedingPlayer` → `leave`), so every won game of
  a longer match closed the match on the client. The server's SIDEBOARD then sat behind a dialog with
  no Close, and the server started game two on its own when the sideboard time ran out.
- Guard: `src/state/events/game.test.ts` · `src/game/GameEndDialog.test.tsx` · `src/game/GameMenu.test.tsx` · `e2e/best-of-n.spec.ts`

### GME-2 · A table I joined takes the screen from the game I left
While I sit in another table's waiting room, the updates of a game I have already left (one I
conceded, was eliminated in, or quit) do not bring its board back: the client ignores the game events
that arrive with the waiting room open, and only a game that actually starts, or one I choose to
watch, changes the screen.

- Why: report of 2026-11-17 (app 0.9.0): a player eliminated from a four-player game joined another
  table and was pulled back into the game he had been eliminated from on its every update, losing his
  new table's waiting room. The guard that drops trailing game events after leaving a game only knew
  the lobby, not the waiting room (`phase: 'staging'`), so the pod's updates re-entered the board.
- Guard: `src/state/store.test.ts`

### GME-3 · A player with several games in progress moves between them without conceding
The turn strip lists the games in progress when there is another one to go to: a duel under the
opponent's name, a bigger game under its table's. When the list would take too much of the strip, or
the screen is narrow, it is one button with a menu. Going to another game takes one click and no
confirmation. The game that is left goes on, and coming
back shows its board, the decision that was pending, the sideboard with the time that remains and
the log up to the moment of leaving. What happened while it was off screen is not in the log. The
sideboard window covers the strip, so it offers the other games and the lobby itself, and keeps the
changes made to the deck. If the server no longer has the game, the player lands in the lobby and is
told so; a failed connection keeps the game in the list to try again. Leaving a watched game
this way stops watching it.

- Why: report of 2026-12-21 (app 0.10.1): a player in several games at once asked how to switch
  between them. The only way out of a game was Leave, which concedes. The server and the proxy
  already keep every game alive and answer `joinGame` with its board and prompt.
- Guard: `src/state/matches.test.ts` · `src/game/MatchSwitcher.test.tsx` · `e2e/two-games.spec.ts` · `src/game/SideboardScreen.test.tsx`

### GME-4 · A game from another table waits in the background
While a game being played is on screen, a game that starts at another table is joined without
changing the screen, and gets the player's mana payment and remembered answers like any other. The
next game of the match on screen takes the screen, and the next game of a match that is off screen
stays off screen. With no live game on screen, a new game opens. Watched games are not kept: only
games the player is seated in. A saved game that the server no longer has is not waited for, so it
holds no new game back.

- Why: `START_GAME` from any table replaced the board of the game in progress, which went on without
  its player and could be lost on time. The server names the table in `START_GAME`
  (`scripts/verify-two-games.mjs`), which is what tells a new match from the next game of this one.
- Guard: `src/state/matches.test.ts` · `src/state/gateway-rejoin.test.ts`

### GME-5 · A game off screen says when it needs its player
A game off screen that waits for a decision is marked, with the prompt sound and, when the window is
hidden, the browser alert. It never opens anything over the board on screen: prompts, rollback votes,
permission requests and sideboarding wait until the player goes to that game. What the player's
settings answer on screen they also answer off screen: smart stops, remembered answers and choices,
the starting player and the automatic sideboard. The mark goes away when the decision is taken
elsewhere, for example in another window.

- Why: with smart stops on, the server opens every priority window and the client passes the empty
  ones. Without the same answers off screen, each of them would raise an alert and hold up the table.
- Guard: `src/state/matches.test.ts` · `src/state/automaticReply.test.ts` · `src/game/MatchSwitcher.test.tsx` · `e2e/two-games.spec.ts`

### GME-6 · A match that ends off screen is kept until it is looked at
Its place in the list says it is finished, with the alert of GME-5, and opening it shows the usual
end-of-game dialog. The lobby lists it too, for a player who has no other game open. Losing
or winning one game of a longer match does not count as finished (GME-1). When a match
is over and another game is in progress, the dialog's main button goes to that game, first to one
that waits for its player.

- Why: a match can end on time while its player is in another game; dropping it silently would leave
  them without the result.
- Guard: `src/state/matches.test.ts` · `src/game/MatchSwitcher.test.tsx` · `src/game/GameEndDialog.test.tsx` · `src/lobby/EndedMatchesBar.test.tsx`

### GME-7 · Going to the lobby is not leaving the game
The game menu goes to the lobby while the game goes on, separately from Leave, which gives the match
up. A game left this way does not pull its player back on its next update. Leaving or
finishing one game never gives up a seat at another table. In the
lobby the table of a game that waits for its player says "your turn", and resuming opens the current
game of the match. After a reload the game that was on screen reopens and the player's other games
come back, each with the decision it was waiting for; the ones they left or were eliminated from do
not.

- Why: during a slow four-player game a player may want to look for another table; Leave was the only
  way to the lobby.
- Why: resuming used the first game of the table's list, and the server lists the games of a match in
  order, so in the second game of a best-of-three it reopened the first.
- Guard: `src/state/matches.test.ts` · `src/lobby/ActiveTablesBar.test.tsx` · `src/lobby/useTableActions.test.tsx` · `src/game/GameMenu.test.tsx` · `e2e/two-games.spec.ts` · `src/state/gateway-rejoin.test.ts`

### GME-8 · The result of a game is the one the server reports
The victory or defeat sound plays once, when the server's end-of-game report arrives, and only for a
player of that game: a spectator and a drawn game hear neither. The end-of-game dialog shows victory,
defeat or a draw, and a draw has a neutral look. Until the report arrives, and always for a
spectator, the dialog only says that the game is over. A player still sees the result when the match
is over and the board is gone.

- Why: the first message of the end of a game (`GAME_OVER`) carries the board and a text, never who
  won. The client read a `winnerName` that only its own test data had, so every game against a real
  server ended with the defeat sound, spectators included. The result is in `END_GAME_INFO` (`won`,
  and `gameInfo` for a draw).
- Guard: `src/state/events/game.test.ts` · `src/game/GameEndDialog.test.tsx`

### GME-9 · The score counts the games I lost
The score of the end-of-game dialog is the games I have won and the games I have lost in the match:
losing the first game of a best-of-three reads 0–1. A drawn game counts for neither side.

- Why: the server's end-of-game report has a `loses` field that XMage never fills, so against a real
  server every lost game read as 0. The games lost come from `matchView.result`, which lists each
  player as `Name [won-lost]`, or `Name [won-drawn-lost]` once a game of the match is drawn.
- Guard: `src/game/GameEndDialog.test.tsx`

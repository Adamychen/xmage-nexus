# Switching between games in progress — design

Status: approach and behaviour approved in conversation on 2026-12-23.

## Why

Report of 2026-12-21 (app 0.10.1): a player in a four-player Commander game, with more than one
game in progress on the same account, asked how to switch between them. Today the only way out of a
game is Leave, which concedes, so changing games means giving one up.

## What exists

- The server keeps a session per game: `joinGame` on one does not touch the other
  (`GameController.join`, `User.addGame`).
- The proxy forwards the events of every owned game, and answers `joinGame` with that game's latest
  state and pending prompt (`ReplayCache.replay`). No proxy or fork change is needed.
- The web drops the events of any game that is not on screen (`eventHandler.ts`), and a
  `START_GAME` from another table replaces the board without asking (`handleStartGame`).

This was read in the code. Two real games at once have not been run yet; the plan starts with that.

## Approaches

1. **Switch between games only.** Smaller and answers the report, but the lobby still costs a concession.
2. **Switch between games, and go to the lobby without conceding (chosen).** Lets a player look for
   another table during a slow game. The lobby must then say when a game needs them.
3. **Two boards side by side.** Rejected: every piece of game state is single-game, and the board is
   designed for the whole window.

## Behaviour

- **Switcher.** Shown in the game strip only when there is another game to go to. One tab per game:
  `vs Ana` for a duel, the table name otherwise. It becomes one button with a count and a menu on
  narrow screens, or when the tabs would take too much of the strip.
- **Switching.** One click, no confirmation. The other game stays alive. Coming back restores the
  board, the pending decision and the log up to the moment of leaving.
- **Alerts.** A game off screen that waits for the player is marked "your turn", with the prompt
  sound and, if the window is hidden, the usual browser alert. It never takes the screen by itself.
- **Automation keeps running off screen.** Smart stops, remembered answers, remembered choices, the
  automatic starting player and automatic sideboard submission behave as they do on screen.
  Otherwise every empty priority window would raise an alert and hold up the other players.
- **A new game from another table** is joined in the background and appears as a tab. The next game
  of the match on screen takes the screen, as today. With no live game on screen, a new game opens.
- **Sideboarding off screen** marks the tab. Opening it shows the sideboard with the time left.
- **A game that ends off screen** keeps its tab, marked as finished. Opening it shows the usual
  end-of-game dialog.
- **End-of-game dialog.** When a match is over and another game is in progress, going to that game
  is the main button, next to the lobby.
- **Game menu.** "Go to lobby (the game goes on)", separate from Leave, which still concedes.
- **Lobby.** The active tables bar says "your turn" next to the resume button.
- **Reload.** The game on screen reopens, and the others come back as tabs with their alert.

## Limits

- Two boards at once, and tabs for watched games, are out of scope. Switching away from a watched
  game stops watching it.
- The log has a gap for what happened while a game was off screen.
- After a reload, a tournament match that was off screen is not listed until the server announces it.

## Left to the builder

Styling within the strip's pill family (BRD-11), icons, and the wording in the nine locales.

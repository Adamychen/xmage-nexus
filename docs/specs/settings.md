# Settings

Prefix: `SET`

The settings dialog (`web/src/settings/SettingsModal.tsx`, sections in `sections.tsx`) and the
player settings it writes (`web/src/state/` settings slice, persisted by `persistence.ts`). Board
layout choices that already have their own rule live with that rule (for example the main board
panel width, BRD-13); this file holds the settings that are not owned by another area.

### SET-1 · The in-game card preview size is a player setting
The Interface section of the settings dialog (the general section, next to the interface scale)
has a "Card preview size" slider for the enlarged card shown while hovering or inspecting a card
during a game (`FloatingCardPreview`, used by the board, hand, stack, piles, log and dialogs). It
goes from 75% to 200% in steps of 5%, 100% by default (today's 320 × 448 px card), shows its
current value as a percentage, and has a reset to 100%. The setting (`cardPreviewScale`) is kept
across games and reloads, and a change applies to the next preview without restarting the game.
The card image and its rules/keyword side panel scale together. A preview never leaves the visible
board: when the chosen size does not fit the space available, it shrinks to the largest size that
fits instead of being clipped, and the placement (left/right of the card, flipping at the edge)
keeps working at every size. On the game board the interface scale (`uiScale`) does not change
the preview, because the game screen cancels it; this slider is the only size control there.

- Why: on large or high-density screens the fixed 320 px preview was too small to read, and on
  small ones too big; the user asked for a size parameter in the general settings (2026-10-24).
- Guard: `src/board/FloatingCardPreview.test.tsx` · `src/settings/SettingsModal.test.tsx` · `src/state/persistence.test.ts` · `e2e/card-preview-size.spec.ts`

### SET-2 · The turn recap strip is opt-in
The "Since your last turn" / "<player>'s turn" recap strip (`TurnRecapStrip`) at the top of the
board is off by default. The Gameplay section of the settings dialog has a "Show the turn recap"
toggle; the choice (`turnRecap`, stored under `mage-web-turn-recap`) is kept across games and
reloads. While it is off the strip never mounts. The recap is still computed, so the "New" /
"Changed" marks on permanents keep working either way. The small "Last actions" box is not
affected by this setting.

- Why: the strip covers the middle of the board at the start of every turn, and the user found it
  more intrusive than useful; it stays available for players who want it (2026-10-24).
- Guard: `src/settings/SettingsModal.test.tsx` · `src/state/persistence.test.ts` · `e2e/game-assist.spec.ts`

### SET-3 · A setting's explanation is visible text, not only a tooltip
A setting that needs an explanation shows it as a line of text under its label. The explanation is
readable by touch, by keyboard and by screen readers, and it does not depend on hovering. A disabled
setting shows the reason as visible text too.

- Why: the hints were only `title` tooltips, so a touch or keyboard player never saw them (the review of
  2026-10-25). Apple's writing guidance asks for an explanation when the label is not enough.
- Guard: `src/settings/SettingsModal.test.tsx`

### SET-4 · The dialog is a side menu of grouped sections, without a footer
The settings dialog has a side menu with a search field and the five sections in two groups:
"Game" (Gameplay, Board) and "App" (Interface, Language, Sound & effects). Each entry shows an
icon and its label, and the open one is marked as the current page (`aria-current="page"`). The
dialog opens at Gameplay, the first entry, unless the caller asks for a section. The content side
starts with the open section's title and a one-line description of what it holds, and the close
button sits next to that title; there is no "Settings" chip above it and no footer: "Review setup"
is the last entry of the side menu. Outside a game the settings take the whole screen, with the
background of the menus behind them and the credits below; during a game they are a dialog over the
board.

- Why: the text-only menu, the chip and the large title repeated the same word three times and
  spent about 90 px of height, and a fixed footer held a single link (the review of 2026-10-26).
- Guard: `src/settings/SettingsModal.test.tsx` · `e2e/settings.spec.ts`

### SET-5 · Every section lays its settings out as titled groups of rows
Each section shows its settings in titled groups. A group is one card of rows; a row has the label
and its explanation on the left and the control on the right (a switch, a slider with its value, a
select, or a segmented choice), and the same row style is used by every section, the sound
controls included. A disabled row dims its label and its explanation together, so the explanation
of why it is disabled is never brighter than the label. A choice with a fixed set of options
(theme, interface size, animation speed, priority cue) is one segmented control, not a grid of
buttons with empty columns.

- Why: Sound, Gameplay and Interface each had their own row style; hints were nearly the same tone
  as labels, so Gameplay read as a wall of text; Appearance put three choices in a five-column grid;
  and the interface size had a full-width stepper plus five buttons doing the same thing.
- Guard: `src/settings/SettingsModal.test.tsx` · `e2e/settings.spec.ts`

### SET-6 · Search finds any setting by its label or its explanation
Typing in the side menu's search field replaces the section with the settings whose label or
explanation contains the text, ignoring case and accents. Each result shows the label, the
explanation and where the setting lives ("Section › Group"), and its "Go" button opens that section
(and, for the board, its tab), clears the search, scrolls the setting into view and highlights it
briefly. When nothing matches, the dialog says so. Every searchable setting resolves to a row on
screen: the search index and the rows cannot drift apart.

- Why: with about 45 settings in five sections, finding "summoning sickness" or "rewind" meant
  guessing the section and scrolling (the review of 2026-10-26).
- Guard: `src/settings/SettingsModal.test.tsx` · `src/settings/settingsIndex.test.tsx` · `e2e/settings.spec.ts`

### SET-7 · The board section has tabs and a live preview
The Board section is split into four tabs: Layout, Cards, Overlays, and Table & sleeves. Next to the
tab's settings a preview shows your own battlefield and hand drawn by the real board card
(`CardSlot`) with your current choices: card style, tapped style, P/T badge, summoning sickness,
keyword icons and effects, mana sources, hand costs and playmat; it changes as soon as a choice
does. The Layout tab has no layout picker: there is one layout, Arena, and the tab holds its
main board switch (BRD-6), the board fill and the hand options. A picker grid has as
many columns as it has options, so no row is left with an orphan or an empty column, and every
picker marks its selection the same way (brand border and check), the playmats included. An on/off
option is a switch row with a small miniature of its current state, not two cards.

- Why: the section was one 4 000 px scroll (almost 10 000 px on a phone) of thirteen pickers, the
  three-column grids left holes, and the on/off miniatures were nearly identical (2026-10-26).
- Guard: `src/settings/BoardLivePreview.test.tsx` · `src/settings/SettingsModal.test.tsx` · `e2e/picker-demos.spec.ts` · `e2e/settings.spec.ts`

### SET-8 · Default phase stops are a labelled table and saved answers explain themselves
The default phase stops are a table with a row for your turn and one for the opponent's, and a
column per step headed by its short code and its name (Upkeep, Draw, Main 1…). With no
auto-answers saved, the group explains how to create one: by ticking "Always answer like this" when a
yes/no question offers it. The remembered choices ("Remember this choice") are the next group, in the
same style: each row shows the question and what is answered, with its own delete, and a link clears
them all. Deleting an auto-answer takes it from the running game too.

- Why: the stops were 26 px buttons with bare two-letter codes, and the empty state only said
  "no rules" (2026-10-26). The remembered choices could only be read or deleted from the game menu,
  which is no place for a list (DLG-16, 2027-01-01).
- Guard: `src/settings/SettingsModal.test.tsx` · `e2e/auto-answers.spec.ts` · `e2e/choice-memory.spec.ts`

### SET-9 · On a phone the dialog is a full-screen list that opens each section
At a window width of 560 px or less the dialog fills the screen. It opens on the list of sections,
each with its icon and, where it has one, its current value (the gameplay preset, the board
layout, the theme and size, the language). Choosing a section shows only that section, with a back
button to the list; the caller's requested section, when there is one, opens directly.

- Why: on a 390 × 844 phone the wrapped two-row menu, the header and the footer left 397 px for the
  settings (2026-10-26).
- Guard: `src/settings/SettingsModal.test.tsx` · `e2e/settings.spec.ts`

### SET-10 · The example cards in the settings are silent and never fly
The example cards that the Board section draws with the real board card (`CardSlot` with `demo`:
the option miniatures of `BoardDemo` and the live preview) are decoration. They never start the
enter or move flight a game card gets, never play its sound and never record a position for the
next card with the same id. Switching between Board tabs plays only the button click.

- Why: the Cards and Overlays tabs draw miniatures with the same ids (`demo-<name>`); switching
  between them, or coming back to them, made `CardSlot` treat each miniature as a card that moved,
  so a flight started and `play_card` sounded on top of the click (report of 2026-10-28).
- Guard: `src/board/CardSlot.flight.test.tsx`

### SET-11 · Phase stops are one setting, shared by Settings and the board
The phase stops in Settings are the stops of every game: the phase ladder (BRD-62)
shows and edits that same setting (`phaseStops`, stored under `mage-web-phase-stops`), with no
per-game copy. A game shows the Settings stops however it was entered, a fresh start or a rejoin
after a reload or a reconnect that brings back only the last game update and no `GAME_INIT`.
Changing a stop on the board saves it in Settings, and changing it in Settings during a game
updates the board; either way the change reaches the running game's server player at once.
Every push to the server carries the stops and the "confirm empty mana pool" choice together,
because XMage replaces the whole `UserData` on each update.

- Why: the board read a per-game copy that started with every stop on and was only seeded from
  Settings by `GAME_INIT`; with all stops off in Settings, a rejoined game showed all 14 on, and a
  stop changed on the board was lost at the next game. Separately, toggling the empty-pool
  confirmation in a game reset the server stops to the engine defaults, and every stops push
  turned that confirmation back on (report of 2026-11-11).
- Guard: `src/state/store.test.ts` · `e2e/phase-stops.spec.ts`

### SET-12 · Sound effects and music have their own switches
The "Sound effects" switch mutes the game and interface sounds (effects, interface and the priority
sound) and nothing else. The music has its own switch and volume, which stay adjustable while the
effects are off, and the master volume governs both. A player who had sound effects off before the
split keeps a silent app: the first load after it turns their music off once, and from then on the
two switches are independent.

- Why: the effects switch was the master mute, so turning it off also silenced the music and greyed
  out its controls, and there was no way to play with music and without effects (report of
  2026-11-11).
- Guard: `src/settings/SoundFxControls.test.tsx` · `src/audio/soundManager.test.ts` · `src/state/persistence.test.ts`

### SET-13 · The setup wizard lays out the settings it borrows so they fit
The setup wizard reuses the settings sections, and they adapt to the wizard's box the same way they
adapt to the settings dialog: below 820 px of width the board preview leaves the side and, in the
wizard, goes under the options; below 640 px a picker with four or more options that pair up shows
two per row; below 520 px the narrow rules of the dialog apply. Every step opens at its top, not at
the scroll the previous step was left at.

- Why: the wizard did not declare itself a settings container, so none of those rules applied in a
  640 px wizard: the four layout cards were 53 px columns (22 px on a phone) with their text one word
  per line, the 300 px preview took half the width and overflowed on a phone, and the Sound and
  gameplay step opened scrolled to the middle (report of 2026-11-13).
- Guard: `src/setup/SetupWizard.test.tsx` · `src/settings/settingsUi.test.tsx` · `e2e/setup-wizard.spec.ts`

### SET-14 · The priority cue can follow the client's own stops
The priority cue has a fourth mode, "When I stop", for a player with smart stops on: the cue stops
being a read of the view the server sent and becomes the client's own decision, so it sounds on the
windows the client keeps and never on the ones it passes by itself. It sounds for every reason the
client keeps a window, a rollback vote in progress, a priority held for a controlled player, a
combat selection still to make or a phase the player marked as a stop, with one exception: a stop
that comes with a dialog stays silent, because the dialog already sounded its own cue and the two
would land a frame apart. Each window is cued once, never again on the updates around it. With
smart stops off there is no decision to hang the cue on and the mode behaves as "On priority".

It is the default, and so is what a client that saved nothing, or saved a mode it cannot read,
sounds. The other three modes are untouched, and a player whose client already saved "Every
prompt" keeps it until they pick another: the cue is a setting, and a saved one is not rewritten.

- Why: the cue was decided in the event handler by diffing the previous view against the new one, a
  frame before `maybeAutoPass` ran, so it knew nothing about the stops and beeped on every window
  the client went on to pass by itself (report of 2026-11-23). It shipped as a mode to pick, with
  the old behaviour still the default, so the player who reported it heard no change and said so
  (2026-11-25): a cue that fires on windows the client passes without asking is noise, whoever
  has not been to the settings panel.
- Guard: `src/state/eventHandler.prioritySound.test.ts` · `src/audio/prioritySound.test.ts` · `src/settings/SoundFxControls.test.tsx` · `e2e/settings.spec.ts`

### SET-15 · A player who has set nothing starts on the Simple preset
A player who has never configured the automation plays on the **Simple** gameplay preset, and both
the settings dialog and the setup wizard open with that card already picked: mana is paid for
them, the smart stops decide where the game pauses and no step is stopped by hand. The preset
stands only while nothing it owns was ever stored: the moment the mana payment, the smart stops or
the phase-stop table is set by hand, those values are the player's and no preset is shown as
picked. The mana cost of a card in hand is read on the card from the start as well.

- Why: the picker opened with nothing selected, so the player who never answered it ran on the
  loaders' own defaults, which are the strictest of the three (every step stopped, no smart stops):
  the slowest game we have, given to the player least able to ask for something else. The user
  asked for the Simple preset and the cost symbols to be on for someone new (2026-11-22). It is
  read as a default, not as a migration, so a player who did configure their automation keeps every
  value of it.
- Guard: `src/state/persistence.test.ts` · `src/state/store.test.ts` · `src/settings/PresetPicker.test.tsx`

### SET-16 · How the hand is drawn is one choice of three, shown as it looks
Settings → Board → Layout offers the hand as one choice of three, each with a thumbnail of what it
draws: the fan, a column at the left edge, or a row of whole cards with a horizontal slider. The
fan is the default and the one a player who has set nothing gets.

Behind it the board still reads two flags, `handRail` and `handRow`, and the choice is turned into
that pair (`src/settings/handLayout.ts`), so exactly one of the two is ever on. A setting saved
earlier with both on reads as the column, which is what the board draws in that case. The card
width slider stays, and is shown for the column and the row, which are the two that use it.

The side panel's own thumbnail draws the panel at the left edge, where the panel is (BRD-6).

- Why: the hand already had three shapes, but the settings offered two switches whose off-and-off
  state was the third, so the fan was never named and the pair could be set to say two things at
  once. The panel's thumbnail still showed it on the right after the panel moved to the left edge
  (request of 2026-11-25).
- Guard: `src/settings/handLayout.test.ts` · `src/settings/OptionPreview.test.tsx`

### SET-17 · Smart stops go straight to your main phase
On your own turn, with nothing on the stack, smart stops pass the upkeep and the draw step even when
you could play something: what you hold can still be played in main 1, which is always offered. They
keep the window in three cases: you marked that stop (`UP` or `DR` in your turn's row), something can
be played in that step and in no other (forecast, "Activate only during your upkeep", "only during
their draw step"), or there is something on the stack and you can answer it. An opponent's turn, a
priority held for a controlled player and a game with smart stops off are as they were. The server
still gets every stop on while smart stops decide, so it is the client that passes these windows.

What can only be used in that step is read from the text of the ability in the card's rules, because
the server cuts the text of a playable ability at 50 characters. When an ability matches none of its
card's rules and that card has such a limit, the window is kept. When the client sees no text with
the limit, as with an object the view does not show, the step passes: marking `UP` or `DR` is the
way to hold it. The same goes for a play that is only better in that step, such as a tutor cast
before the draw.

- Why: with an instant in hand or an ability to pay for, every turn opened with two extra stops
  before main 1, and the player who had smart stops on asked why the game stopped there
  (2027-01-01).
- Guard: `src/game/stopPolicy.test.ts` · `src/state/automaticReply.test.ts` · `src/state/matches.test.ts` · `src/state/eventHandler.prioritySound.test.ts` · `e2e/game-assist.spec.ts`

### SET-18 · The trigger order rules can be forgotten from Settings while playing
During a game with a seat of your own, Settings, Gameplay, ends with a row that forgets every
"Always first" and "Always last" rule set for your triggers, and the settings search finds it. It is
not drawn in the lobby or for a spectator: the rules live in the server's player of that game. Once
done, the button says so.

- Why: the trigger order dialog has the same button, but once the rules decide every trigger the
  engine answers by itself (`HumanPlayer.chooseTriggeredAbility`) and that dialog does not open, so the
  rules need a way out that does not depend on it. It was in the game menu (DLG-16, 2027-01-01).
- Guard: `src/settings/SettingsModal.test.tsx`

### SET-19 · A change in Settings reaches every game being played
Mana payment, the phase stops and the remembered answers, changed one by one or with a
preset, are sent at once to every game going on that the player has a seat in: the one on screen, one
at another table, and one left waiting while the player is in the lobby. Each of them is sent from the
setting itself, so the same switch does the same in Settings and in the pass menu. A game being watched
and a game that is over get nothing.

Hold priority is not sent: the client decides it (SET-20).

- Why: the change went only to the game on screen: with a game parked in the lobby (GME-7) or at another
  table (GME-4), the server kept deciding that game with the old stops and answers, and going back to it
  did not send the new ones (2027-01-01).
- Guard: `src/state/matches.test.ts`

### SET-20 · Hold priority keeps the window after your own play
With Hold priority on, smart stops do not pass the window that follows a spell you cast or an ability
you activated, even with nothing left to play. It stays yours until you pass, by hand or with a skip:
using a mana source in between does not give it away. After you pass, the window is decided as any
other, so an opponent's answer is not held for you. A modifier click does the same for one play (KEY-10).

Your triggered abilities do not count, nor does a play that was cancelled or that put nothing on the
stack, as a land or a mana ability. With smart stops off every window is already yours, so the switch
changes nothing. It is off in every preset.

- Why: smart stops do not count a mana ability as something to play, so with Infernal Tutor cast and
  Lion's Eye Diamond on the battlefield the window was passed before it could be used in response. The
  switch did not help: it only told the engine to skip its own automatic pass after casting
  (`HumanPlayer.priority`), which the profile the proxy sends leaves off, so it never did anything. That
  message is no longer sent (2027-01-01).
- Guard: `src/game/GameScreen.holdPriority.test.tsx` · `src/state/automaticReply.test.ts` · `src/state/store.test.ts` · `src/game/PassMenu.test.tsx`

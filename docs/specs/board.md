# The board

Prefix: `BRD`

How the battlefields of every seat are laid out: which band a permanent sits in, and how a
multiplayer board makes room for one opponent. Each seat is a `BoardZone.tsx` (own side
`PlayerZone`, opponents `OpponentZone`). There is one layout, the Arena one (`ArenaBoard.tsx`, and
`SpotlightBoard.tsx` for its main-board mode), in every game: duels, pods and spectators. The 2x2
pod was removed on 2026-11-21, and the Standard layout and the Table (v2) interface on 2026-11-23:
the user wanted one layout to iterate on, as close to MTG Arena as possible, instead of every
board change being made and tested several times. The guiding principle: **at a full table every
board must stay readable as the game grows** — space goes to the board the player is looking at,
and the same kind of permanent is always in the same place, on every board. Hands are
`docs/specs/hand.md`, targets on the board `docs/specs/targeting.md`, combat arrows
`docs/specs/combat.md`.

A game is drawn in one of two modes, picked by the **main board** setting (BRD-6): off, the
opponents share a row above the own board and one of them can be focused (BRD-3…BRD-5); on, one
board fills the main area and every other board sits in a side panel as a scaled-down copy
(BRD-6…BRD-13).

### BRD-1 · Lands on the left, other non-creature permanents on the right
The row that does not hold creatures is split in two bands side by side: lands on the left (grouped
by name as before) and every other non-creature permanent on the right (artifacts, enchantments,
mana rocks, Treasures, Clues and other tokens). The split follows what each side holds, measured at
run time, never a fixed half: a side with nothing yields its whole width to the other, and a side
with more cards gets more width. Every board uses the same left/right order; opponents' boards are
mirrored only vertically. A land that is also a creature (Dryad Arbor, an animated Mutavault) stays
with the creatures, as before.

- Why: one mixed band made it hard to find a mana rock among lands as boards grew, and four or more
  copies of a land overlapped the rocks next to them (issue #14); issue #23 asked for the MTG Arena
  arrangement so each kind sits in the same place on every board.
- Guard: `src/board/BoardZone.kindColumns.test.tsx` · `e2e/kind-bands.spec.ts`

### BRD-2 · Planeswalkers, sagas and battles get their own zone in the creatures row
Non-creature planeswalkers, sagas and battles sit in their own band at the right end of the
creatures row, beside the creatures band, with no frame of its own (BRD-32). The row is split the
way BRD-1 splits the other row: the bands share one card size and each band's width follows what
its cards need at that size (BRD-26). The marquee band is never narrower than one of its cards and
never wider than its cards need (the width left over goes to the creatures): with no frame, that is
its cards plus its padding. The engine never reads a band's border as a frame, because the spare a
band in several lines keeps (BRD-35) is drawn as a transparent border. The sizes come from
the board's single layout function (BRD-25), so no band reads a size another band chose. They never stack with each other, each shows
its own loyalty, lore or defense, and a seat without any has no marquee band, so the creatures
band keeps the whole row. A seat with only marquee permanents (no creatures, no commander) still
has a creatures row: it is the row that holds them. The own board
gives this zone the right edge of both rows instead (BRD-33).

- Why: the column at the right edge (issue #23, part 3) copied the smallest card size of the
  bands beside it, and the bands measured their room after the column: each one resized the
  other every frame, so a board with one planeswalker kept resizing forever (user report,
  2026-10-29; reproduced at 1366×900 with 6 creatures and 7 lands: about 180 style changes per
  second). A band of its own in the creatures row has no such dependency, and the user chose it.
- Guard: `src/board/BoardZone.kindColumns.test.tsx` · `src/board/bandWeights.test.ts` · `src/board/layout/layoutEngine.test.ts` · `src/board/layout/solveRow.test.ts` · `src/board/marquee.test.ts` · `e2e/kind-bands.spec.ts`

### BRD-3 · One opponent's board can take the whole opponents' row
With the main board setting off (BRD-6) and two or more opponents
still in the game, each opponent's
status row has a focus button, and a click on an opponent's pill in the turn-order ring does the
same. Focusing an opponent gives their board the whole opponents' row: cards that a crowded column had
shrunk to fit its width grow back to the size the seat's height allows, and the focused seat's
status row lays out flatter to give the battlefield more height, never past the size of your own
board's cards. The others shrink to their status strip (portrait, full name, life, hand and pile
counts) beside it. The focus button of the focused
seat, or an "All boards" button, brings back the equal columns; focusing a shrunk seat moves the
focus to it. Your own board and hand never move or shrink. Focus is local to this client, is not
saved, and is dropped when the focused player leaves or loses. Focusing changes only sizes, never
what is visible: a hidden card stays hidden on a focused board. A click on the portrait itself
still targets the player (TGT-8) and never changes the focus. In these layouts no opponent's
cards, focused or not, are ever larger than the largest cards of your own board. On the Arena
layout no opponent's board draws that button: the seat's pill in the turn strip carries the icon
and takes the click (BRD-37), which leaves the status row for the chip, the hand, the commander and
the piles. The focused board still offers "All boards". A spectator keeps the button, because the
pills do nothing for them.

- Why: in a four-player Commander game every opponent column is a third of the screen and cards
  shrink until they are unreadable; issue #23 (part 2) asked for one board on the whole screen.
  The own board stays because a full point-of-view switch hides the blockers, targets and triggers
  the player must answer; the main board mode (BRD-6) is the point-of-view switch that keeps every
  other board on screen.
- Guard: `src/board/ArenaBoard.test.tsx` · `src/board/TurnOrderRing.test.tsx` · `src/board/seatFocus.test.ts` · `src/board/layout/solveBoardLayout.test.ts` · `e2e/seat-focus.spec.ts`

### BRD-4 · A shrunk seat still tells you when it matters
While another seat is focused, a shrunk seat pulses once whenever a permanent enters or leaves its
battlefield, and rings like a target zone while the current prompt can target the player or any
card on their board. Clicking a shrunk seat focuses it; an open prompt stays open, so the target can
be picked on the board that just grew. The pulse obeys the effects and reduced-motion settings.

- Why: a board the player cannot see must not swallow what happens on it; issue #23 asked for
  portraits that flash and target prompts that survive switching boards.
- Guard: `src/board/ArenaBoard.test.tsx`

### BRD-5 · Combat brings the attacker's board into view
While a seat is focused, if an opponent declares attackers and their seat is shrunk, the focus
moves to the attacking opponent for that combat; when combat ends it returns to the seat the player
had chosen, unless the player picked another seat during combat.

- Why: blocks are declared by clicking the attackers, which live on the attacking player's board
  (CMB-1); a shrunk attacker's board would leave nothing to click.
- Guard: `src/board/seatFocus.test.ts`

### BRD-6 · The main board setting: one board at full size, the others in a side panel
Settings → Board has a **Main board with side panel** switch (`boardSpotlight`, off by default).
With it on, a player (not a spectator) with at least one opponent
still in the game — a duel, a game that started as one, or a pod down to two — sees one board at
full size in the main area — their own when the game starts —
and every seat of the table in a panel on the left edge of the board, one cell per seat, top to
bottom in turn order starting after the player, with the player's own seat last. The seat drawn in
the main area keeps its cell: instead of a second copy of the board already on screen, the cell
holds an eye in that seat's own colour. So a seat is always in the same place in the column, and
switching boards never shuffles the cells under the pointer. The panel takes the left edge because the stack rises on
the right one, and a panel there covered it. What belongs to the board being played on is laid out
over the main area rather than over the whole board: the own hand's fan takes the main area as its
band (so the panel is outside it instead of eating the fan's width) and the order line is centred
on it (PRM-18). Above each cell sits its head: the life first, then the turn badge, then the name, which ends at
the right edge of the cell (BRD-31). The life leads because the column is narrow and a
long name used to push the number off a tidy edge; the boards themselves keep the name first. A copy is the whole board of that seat (status
row, battlefield bands, command zone, piles) laid out at the size of the main area and scaled down
as one piece, so it keeps the main area's proportions and its cards never wrap or clip differently
from the same board in the main area. While that seat has floating mana its board is laid out in
less height, at the same width and the same scale (MNA-12). Every copy spans the panel's width and takes the main area's
proportions, its height following from that width, so its box never stretches past the board drawn
in it; when the copies do not fit the panel's height the panel scrolls vertically, never sideways. The room the list keeps for that scrollbar stays reserved whether or not it scrolls, because a bar that comes and goes changes the width the copies size from and the panel never settles; what it costs is the bar itself, drawn at the panel's own width for it, and not a wider band of air beside every copy. Every board, main or copy, is laid out the way the own board
is (status row at the bottom, creatures above lands), so each kind of permanent sits in the same
place on every board. An opponent's hand, in the main area or a copy, is a stack of backs with its
count beside their portrait (a click opens the known cards), so it never sits under the own hand. A
seat that has left or lost stays in the panel folded to its head (BRD-30).
A spectator gets the same mode when two or more players are still in the game: the main area
starts on the seat the column view draws at the bottom for a spectator (the last in turn order
still in the game, BRD-57),
the panel holds every other seat in turn order after it, and a seat whose hand the spectator may
see shows it in the main area as the column view does. The mode stays when a pod is down to two
and in games that start with two players. With the switch off the board is drawn as BRD-3…BRD-5
describe; a duel then has its one opponent across the whole opponents' row. A game of five or more
players is always drawn in this mode, whatever the switch says, since the opponents' row seats at
most three; the turn-order strip and the panel then hold every seat. Turning the switch on or off
mid-game takes effect at once and never drops an open prompt.

- Why: issue #23 asked for one board on the whole screen; a full point-of-view switch was held back
  (BRD-3) because it hid the blockers, targets and triggers the player must answer. With every other
  board still on screen as a copy, nothing is hidden, only smaller (the EDHPlay layout the issue
  author played on). Scaling the whole board keeps its proportions, so the 35-60 px clipped cards
  of squeezing permanents into a narrow column do not come back. It is a single switch, not one per
  part, because the layouts already multiply with the interfaces. Spectators were left out at first
  and asked for it at once: watching a pod has the same crowded columns, and nothing to answer.
  The mode used to switch off below two live opponents, so a Commander game that came down to two
  jumped mid-game to the split duel view, which looked like a broken table (user report,
  2026-11-11); the player who turned the switch on wants the same view to the end and in duels.
  The panel opened on the right edge and moved to the left one on 24-nov-2026: the stack is drawn
  at the right of the board, so the panel sat on top of the very thing a player reads while a spell
  is waiting.
  With one copy in a duel its box used to stretch to the panel's whole height around a much smaller
  board; the user asked for each box to keep the table's proportions at the panel's width, and for
  the panel to scroll when the copies do not fit (user report, 2026-11-12). With floating mana the
  board shrank inside that box instead, with a margin at each side, and the user read it as a
  different table from the one beside it (user, on a screenshot, 31-dic-2026).
  A duel with the switch off used to fall back to a separate Standard board, and five or more
  players could only be seated there; with Standard gone (2026-11-23) a duel is one Arena column and
  a big table takes the panel, which already scrolls.
- Guard: `e2e/arena-duel.spec.ts` · `e2e/spotlight.spec.ts` · `src/board/ScaledCopy.test.tsx` · `src/board/SpotlightBoard.test.tsx` · `src/board/cardOverlays.test.ts` · `src/board/spotlight.test.ts` · `src/game/GameScreen.test.tsx` · `src/settings/OptionPreview.test.tsx` · `src/state/persistence.test.ts`

### BRD-7 · A click on a copy brings that board to the main area
Clicking a copy — anywhere that is not something the current prompt can pick (BRD-8) — swaps it:
that seat's board fills the main area and the board that was there takes its place in the panel.
Clicking the own copy brings the own board back. The turn-order ring pills do the same, the own
pill included, and the pill of the seat in the main area is marked as pressed. The choice is local
to this client, is not saved, starts on the own board in every new game, and falls back to the own
board when the chosen player leaves or loses (for a spectator: on and back to the starting seat of
BRD-6; a spectator has no own copy or own pill, and every pill is clickable). An open prompt stays open across a swap. A swap
changes only where a board is drawn, never what is visible: a hidden card stays hidden in the main
area and in a copy. The own hand stays at the bottom of the screen whatever board is in the main
area, and the focus buttons of BRD-3 are not shown (the copy is the button).

- Why: the issue asked to click a scaled-down board to see it at full size and to click oneself to
  come back; the hand must stay reachable to respond while looking at another board.
- Guard: `src/board/SpotlightBoard.test.tsx` · `src/board/TurnOrderRing.test.tsx` · `src/board/spotlight.test.ts` · `e2e/spotlight.spec.ts`

### BRD-8 · What the prompt can pick can be picked on a copy
Hovering a card in a copy shows the same floating preview as on the main board. A card or player in
a copy that the current prompt can pick (a target, a playable card, a creature the combat
declaration lists) is highlighted as on the main board, and clicking it acts on it exactly as on
the main board (TGT-5, CMB-1) without swapping. While the prompt asks for a player and that
player's seat is a copy (choosing whom an attacker attacks, CMB-10), a click anywhere on that copy
or on its head (BRD-31) picks the player, not only on their portrait, and does not swap. A copy whose seat holds something the prompt can
target rings like a target zone, and a copy pulses once when a permanent enters or leaves its
battlefield; the pulse obeys the effects and reduced-motion settings (FX-1, FX-2) and has a gallery
entry (FX-12).

- Why: the copies are an overview, not for reading (the issue: "the hover preview covers the text
  and a click brings the board to full size"), but a board on screen must never be one the player
  has to swap in just to answer a prompt. Choosing a defender by clicking the opponent's copy only
  swapped it into the main area and left the prompt open, and the swapped-in player's portrait sat
  under the own hand, so a player could not pick or change whom they attacked (2026-11-12).
- Guard: `src/board/SpotlightBoard.test.tsx` · `e2e/animations-play.spec.ts` · `e2e/spotlight.spec.ts`

### BRD-9 · Declaring attackers or blockers brings the own board to the main area
When the server opens an attackers or blockers declaration for the player and another board is in
the main area, the own board takes the main area for that declaration — the creatures to click are
there — and the board the player had chosen comes back when the declaration ends, unless the player
swapped during it. The attacking player's board stays in the panel, where its attackers and the
arrows to them stay visible.

- Why: the issue asked for an automatic switch to the own board for declaring blockers; the
  declared creatures are always the player's own (CMB-1), and the attackers are still on screen in
  their copy.
- Guard: `src/board/spotlight.test.ts`

### BRD-10 · Arrows reach the copies
Every arrow the board draws — attackers and blockers (CMB-4) and what a spell or ability points at
(TGT-9) — whose end is a card or player shown in a copy starts or ends on that card or that copy's
player portrait, at its scaled-down position, so what each attack, spell or ability points at is
readable without swapping. They follow the boards: when another board takes the main area, by a click
(BRD-7), a declaration (BRD-9) or a new turn (BRD-71), or the panel is resized (BRD-13), scrolled,
hidden or shown, every arrow is on its card as soon as both its ends are drawn, with no view from the
server in between. A swap never paints a frame with an arrow missing or where its card used to be.

- Why: the issue pointed at EDHPlay, where players draw such arrows by hand, and noted that Nexus
  already knows targets and attackers. Swapping boards in a combat took the arrows away, and they
  came back only when something else made them be read again (user report, 31-dec-2026): a copy is
  hidden until it is measured, and taking its scale resizes nothing that anyone was watching.
- Guard: `src/board/CombatArrowsOverlay.test.tsx` · `src/board/ScaledCopy.test.tsx` · `e2e/spotlight-arrows.spec.ts`

### BRD-11 · The control strip sits in its own top bar above every board
The turn counter, the phase ladder (BRD-62), the turn-order ring and the right-hand controls
(log/chat, menu) sit in their own top row (`.board-shell-top-strip`) above every board —
both Arena and Spotlight — as floating glass pills over a subtle top bar with a bottom separator
line dividing it from the board below. The pills are one family: the same height, the same
glass and the same shadow, each keeping only its own hairline tint. The turn counter is not one
of them: it is the strip's heading, large gold type on the bar itself with no box around it. The horizontal divider between opponents and the own board
stays a slim decorative line.

- Why: the user asked for the divider controls to move to the top of the board (24-nov-2026),
  unifying Arena and Spotlight, then asked for the phase ladder to sit beside the turn counter and
  for a visual separator along the bottom of that top row so the opponent's tucked hand peeks cleanly
  from beneath it (same day). The three pieces had three heights, two glasses and three
  shadows, and the user asked for them to look alike (12-dec-2026). The counter was a pill among
  pills, which buried the one number the player looks up most; the user asked for it out of
  its box and bigger (12-dec-2026).
- Guard: `src/game/GameStrip.test.tsx` · `src/board/SpotlightBoard.test.tsx` · `e2e/spotlight.spec.ts`

### BRD-12 · Library, graveyard and exile are cards in the corner of each board
In the main board mode each board, main and copies, shows its library, graveyard and exile as
card-shaped piles in its bottom-right corner, flush with the board's bottom edge beside the status
row (never stacked above it, the status row leaves them the room), instead of chips on the portrait: the library as a
face-down back with its count (its top card face up while that card is revealed, BRD-77), the graveyard and exile with their top card face up and a count, and
an empty pile as an outlined slot. A click opens the same viewer the chips open, and a pile glows in
the same cases the chip does: a card in it the player can play (flashback, play from exile, the
revealed top of the library) or a card in it the current prompt can target. The own board of the
Arena layout draws its piles at the bottom-left with a caption instead (BRD-32), and an opponent's
column draws them at the right of its status row (BRD-36). At phone width every board has chips (BRD-36).

- Why: players coming from MTG Arena, EDHPlay or paper look for the piles next to the board (issue
  #23); the chips stay where a narrow column has no room for piles.
- Guard: `src/board/BoardZone.pileCards.test.tsx` · `src/board/SpotlightBoard.test.tsx` · `src/game/ResourceBar.test.tsx` · `e2e/spotlight.spec.ts`

### BRD-13 · The panel can be resized
The panel's inner edge, which with the panel on the left edge (BRD-6) is its right one, can be
dragged to change its width between 15% and 35% of the board width (22% by default); the arrow keys
on it do the same by one percent, the right one widening the panel and the left one narrowing it. The width is a player setting (`boardSpotlightPanel`), kept across games, and the
copies rescale while dragging: a copy spans the panel's width (BRD-6), so a wider panel makes every
copy larger, and the panel scrolls vertically once they no longer fit its height. A copy never
scrolls sideways.

- Why: in a pod the squeeze is horizontal, and how much room the overview deserves depends on the
  screen; the issue asked for a resizable panel.
- Guard: `src/board/SpotlightBoard.test.tsx` · `src/board/cardOverlays.test.ts` · `src/state/persistence.test.ts` · `e2e/spotlight.spec.ts`


### BRD-14 · The phase dial's centre is big enough for what it says
Retired 2026-11-23: the Table (v2) interface was removed when every game moved to the one Arena layout; the action button is the Arena one in the bottom-right corner (BRD-29, BRD-32), and the phase dial is gone.

- Guard: none yet (retired)

### BRD-15 · The own command zone sits in the left column, above the last actions
Retired 2026-11-23: the Table (v2) interface was removed when every game moved to the one Arena layout; the own emblems, planes and dungeons are plaques at the left edge of the board (BRD-78).

- Guard: none yet (retired)

### BRD-16 · The resting hand never covers the own battlefield
The fanned hand floats over the bottom edge of
the board, but the own zone reserves room for it: its bottom padding is the height the resting
fan shows above the board edge (the visible part of each sunk card, plus its arc rise, the
playable lift and the lift of its rotated top corner) plus a gap of 1.5% of the viewport height,
between 6 and 16 px. The reserve is computed by `HandBar` from the card size it actually renders
and follows it on every resize. The hand as a row (HND-7) reserves its whole height the same way.
The lands row sits above the reserve, and when the zone has no
room left its cards shrink instead of sliding under the hand. Hovering a hand card lifts it with
a transform only: it is drawn above the battlefield, and the battlefield does not move. The own
board, with or without the side panel, reserves the same height as its bottom row (BRD-32).

- Why: the resting fan sat on top of the lands row, and a hovered card covered it even more
  (user report with screenshot, 2026-10-24).
- Guard: `src/board/handSizing.test.ts` · `e2e/arena-chrome.spec.ts` · `e2e/hand-row.spec.ts`

### BRD-17 · The last actions box is one line until the player expands it
Retired 2026-11-23: the "Last actions" box and the combat ledger floated over the own lands once the Table (v2) interface's measured gutter was gone, and MTG Arena, the layout's model, has neither; the log is one click away in the chat and log panel (PNL-10).

- Guard: none yet (retired)

### BRD-18 · A commander that changes object is one column, not two
The commander damage matrix has one column per commander. A commander cast from the command zone
(or converted) can change object id; the remembered entry with the same owner and name and another
id is the same commander, so the roster drops it and keeps the live one with its damage.

- Why: the seat showed the damage next to a stale 0 (`3/0`), because the roster kept the command-zone
  entry for the whole game. A player has one copy of each commander, so an owner and a name identify it.
- Guard: `src/board/commanders.test.ts`

### BRD-19 · A life total stays inside its seat at phone width
Retired 2026-11-23: the phone layout is no longer a target (user decision with the one Arena layout); its guard checked the Table (v2) seat at phone width.

- Guard: none yet (retired)

### BRD-20 · One pile per identical permanent; token piles open after a second of hover, land piles from their count
Three or more identical permanents pile up (two lands are enough on the own board of the Arena layout, as
in MTG Arena, BRD-32), and the pile holds every copy there is: fifty Soldiers are one pile of fifty, not
ten piles of five. Identical means identical to the player: the same card, the same tapped state, the same
power and toughness, and, for a creature, the same ability to act. A land and a token copy of it are not
the same card (BRD-64). So fifteen 1/1 Goblins are one pile;
give seven of them +1/+0 and those seven leave for a pile of 2/1 Goblins; make seventeen more and they
stay apart while they cannot attack, joining the ready ones on the turn their sickness ends. A copy with
counters, with damage marked, with something attached, mutated, face down or disguised is in no pile at
all. A question of the game does not open a pile: the attackers and blockers (CMB-15) and the targets
(TGT-13) are taken out of it one click at a time, and only the copies already taken, or one the player
can tell from the rest, stand outside it.
A pile is drawn as its top card with each other copy a dim edge just behind it, and the
count badge in the corner, which is where the number is read; it shows at most five of those edges, so a
pile of fifty takes the width of a pile of five instead of growing one edge per card.
With a mouse, a token pile fans out only after the pointer has rested on it for one second, and only that
pile; a touch fans it out at once. While a token pile is fanned out the large hover preview is hidden, so
it never covers the fanned cards. A land pile never fans out on hover: its count badge is a button that
opens it and closes it again, and a click on the pile's card still taps the land. A fanned pile closes as
soon as the pointer moves over anything outside it, even when the browser never reports that the pointer left.
A pile of more than twelve does not fan at all: a fan compressed into the row would be a smear rather than a
row of cards, and a copy the game is asking the player to pick leaves the pile and stands on its own anyway.

- Why: a board of tokens (dozens of Treasures or Soldiers) spread each pile across the row, and passing the
  pointer over a pile fanned it out and pushed its neighbours aside. A pile that holds still and opens on a
  deliberate hover keeps the board readable while every token stays selectable (2026-10-26).
  A land pile stayed open while the pointer rested on the mana rock it had pushed aside (CI, 2026-10-31):
  when the card under the pointer is redrawn as the pointer leaves, React reports no leave for the pile, so
  the pile also watches pointer moves while it is open.
  Cutting a group into piles of five only moved the problem: a board of 254 Doppelganger tokens was 51 piles
  of "×5" filling three rows, and the player asked why identical creatures did not stack further (user
  report, 25-nov-2026). What the five-card limit was really protecting is the pile's footprint, so the limit
  now caps the edges drawn, not the copies held. Summoning sickness went into the key with it, from the
  same report: a Krenko activation adds seventeen Goblins that cannot attack, and a pile that mixed them
  with the ones that can would say the player has twenty-four attackers.
  Land piles fanned out the moment the pointer crossed them, which it does all the time while paying
  mana: a pile of tapped lands spread into overlapping turned cards, each one cut by the next, and
  pushed its neighbours aside, so in a game with a Kodama's Reach the lands "came out cut" and a
  player asked for land piles to open only on a click (play report, 2026-11-25). The count is the
  click target because the card itself is the land to tap.
- Guard: `src/board/stackGroups.test.ts` · `src/board/StackPile.test.tsx` · `src/board/BoardZone.css.test.ts` · `e2e/stack-groups.spec.ts` · `e2e/land-fan.spec.ts`

### BRD-21 · A board settles: no card size keeps changing for ever
Once a board has been drawn and nothing changes (no new game view, no window resize, no hover),
no band, marquee or zone changes its card size or its number of lines again: the sizes are written
once per change of input and then stay. This holds for a board drawn at a window size and for a
board already on screen whose window is then resized, with the browser's scrollbars visible. A
compact hand in a status row (an opponent's hand) takes no height of its own: the row's height
comes from the rest of the row, the hand stretches to it and sizes its cards from it in one step.
The room the own creatures leave beside the player chip (BRD-32) is decided only from the board
solved without it, and kept while the player, the zone, its creatures row, the chip and the number
of cards stay the same, so a board resized away and back draws the same sizes it had. The chip is drawn against the top of the
first line of cards, so its bottom edge and their top edge land on the same line: the room is made
only when the cards reach a step of 8 px into the chip, the same step the sizes of that decision are
read in, and never on the hair of overlap a browser's rounding leaves on one side or the other.
The question is asked and answered inside the layout engine's own pass, before the board is
painted: the row is solved without the room, the cards are read where they rest, and when they
reach the chip the row is solved once more with it. Where a card rests leaves its animation out (a
card sliding in, turning or shaking keeps the place it was given, and a tapped one counts as
upright), so nothing moving on the board can delay the answer or change it. A seat picked for the
main area is therefore drawn right from its first frame, and its cards never cover the clock, the
life or the counters of its chip, however busy the board is; the same goes for a card that arrives.
The chip belongs to its player: the main area reuses the zone for the next one, but the life they
show does not count up from the last player's total. The guard sweeps the Arena board, with and without the side panel, with 2 and 4 seats, boards of
several sizes with planeswalkers, sagas, commanders, tokens and attachments, both card styles and
several window sizes, both drawn fresh and reached by resizing a drawn board. What it forbids is a
loop: after the board has settled no size may move twice, and none may come back to a value it
already had. One late correction, in one direction, of a size whose own input is the settled board
is allowed and named in the report, because the dependency runs that way: the hand bar fits its
cards in the width the board leaves it, so it cannot know that width until the board is still.

A seat does not go back to a size it has just left by less than a pixel and a half, and the hand bar
keeps its own card width against a change that small: the cards are what a row's height is made of, and
the bar's height is what the board reserves for it, so every size written changes the box the next solve
measures, and two answers a pixel apart would otherwise chase each other. A size the seat has not had
yet is taken however near it is, up to four in a row: it is the next step towards the answer, and
stopping one short left the board a pixel off the one drawn fresh (BRD-25). The bar measures again on
the board's relayout, not only on a resize, so its correction lands inside the same settling.

- Why: the planeswalker column of BRD-2 made a board resize every frame without end (user
  report, 2026-10-29; the user then set the bar: a slow transition does not matter, a loop does), and no test watched a board after it was drawn; the size of a card was
  checked once, so an oscillation passed every spec. The first run of the guard found the
  opponent's hand in the Standard layout shrinking from 160 px to 65 px in 3 px steps for about a
  second, relaying out the whole board at every step. The 2-pixel hysteresis that fix added only
  moved the fixed points: on 2026-11-01 a Table board with 4 seats and compact cards, resized from
  1600 to 1000 px with scrollbars visible, flipped its lands and other permanents bands between
  47 and 110 px 120-180 times a second, while the guard (fresh draws only, scrollbars hidden,
  2 changes tolerated) stayed green. The board is now sized by one pure function (BRD-25). The
  chip reserve was decided from the board drawn with it on (smaller cards sit lower) plus half a
  chip of margin, so once a 1000 px window turned it on it stayed on at 1600 px and the own board
  drew 118 px cards instead of 130 px; its first fix measured too early, while the cards were still
  the 1000 px ones on two lines, and locked it on again (24-nov-2026; never caught while the guard
  ran on the Table interface). What the reserve was held for was then an exact-pixel signature of
  the zone and the chip, and the chip holds a clock: every tick moved its measured width by a pixel,
  dropped the reserve for two frames and jumped the whole creatures row by the width of a chip, out
  and back. In a recording of a four-player game the two attacking creatures moved 135 px sideways
  between two frames 50 ms apart, with nothing else changed but the clock, 15:11 to 15:10 (user
  report with video, 25-nov-2026). The signature now reads those sizes in steps of 8 px.
  An Arena opponent's hand, commander and piles followed the seat's card size, and the chip beside
  them breaks into lines from the room they leave; the card size comes from the height that chip
  leaves, so a 4-seat board at 1100x700 swapped 64 and 70 px for ever (241 changes in 500 ms). They
  follow the column's width now (25-nov-2026). The pool on its own line (MNA-12) left the own seat
  one pixel short of its next card size, and the seat flipped between 111 px and 112 px on every
  frame, 16 different values in 16 frames, which also stopped a click from ever landing on a pool
  pip (`e2e/mana-payment.spec.ts`, MNA-3, reported by another session). Hence the pixel and a half:
  measured on that board, 16 values in 16 frames before, one after. What the guard had been calling
  a failure in the six compact Arena cases was the hand bar correcting itself by two pixels after
  the board settled, once, which is the order the sizes depend on each other in and not a loop; the
  guard says now which size moved and judges a second move, not a first. With that and the two
  hysteresis the fourteen cases pass in a serial run (25-nov-2026). The third reading of the same
  decision was a sub-pixel one: with the CPU slowed six times, the spotlight board of four seats at
  1600 px read the cards 0.45 px above the chip while the avatars were still loading, reserved
  190 px in two seats and held it; once everything had landed the cards sat 0.44 px below the chip,
  and the same board resized to 1000 and back drew those creatures bands 1180 px wide instead of
  990, which is what the guard caught in CI (run 48978052698, 12-dic-2026). The two edges meet by
  construction, so the sign of that difference was never a reading to move a row by a chip's width
  on. Reading the overlap in steps then showed what had been hiding behind it: the answer "they do
  not reach it" was given from the first board that held still for two frames, and the cards of an
  arena board take about 200 ms to slide in, holding their first position for a hundred of them.
  The 4-seat compact board at 1000 px read 5 px of overlap mid-animation, answered no and was never
  asked again, while the same board reached by a resize read the 16 px it really had and made the
  room: 804 px of creatures on one line against 612 on two (12-dic-2026). Both answers then waited
  for a board that held still for two frames with nothing animating, and on a busy board that calm
  does not come: a seat picked in a four-player game stood with ten creatures over its clock and
  its counter, and seconds later the whole row moved 277 px and shrank (user report with two
  screenshots, 28-dic-2026). Measured at 1917 px, the wrong board stayed 0.25 s with nothing else
  happening and 4.3 s under animations of 4 s, and was corrected in two steps, first the place
  (left 43 to 296 px) and 40 ms later the size (cards of 132 to 106 px); a creature that arrived
  dropped the room in the same way. Every one of these readings was of painted boxes in some later
  frame, so waiting longer only traded one wrong board for another. What was missing was a reading
  that an animation cannot touch, taken where the sizes are written. With it the row was still
  moving by up to 13 px for a quarter of a second, because the chip counted the life from the
  previous player's total and its width went into the room on every frame.
- Guard: `src/board/HandZone.test.tsx` · `src/board/chipReserve.test.ts` · `src/board/layout/layoutEngine.test.ts` · `e2e/board-settle.spec.ts` · `e2e/board-spotlight-settle.spec.ts`

### BRD-22 · The phase dial shows the steps of combat
Retired 2026-11-23: the Table (v2) interface was removed when every game moved to the one Arena layout; the phase dial is gone and the phase strip names the combat steps.

- Guard: none yet (retired)

### BRD-23 · A fanned pile never covers the permanents beside it
A pile fanned out on hover spreads to the right of its own first card and pushes the permanents after it
aside. It may use the empty part of its row: rightwards up to the next band, and leftwards when the right
leaves no room, into the empty space before it, never past the last permanent before it. Only when the
row has no free room either does the fan compress. A band that already scrolls its own overflow keeps
the fan inside it; any other band lets the fan show outside its box while it is open.

- Why: the fan slid left to stay inside the band when the pile sat near the right edge, so it covered the
  tapped lands in front of it (reported 2026-10-30). The rule already written in `StackPile` ("a mana rock
  beside a land pile is never covered") was not enforced. On the Arena board the others band is pushed to
  the right edge, so a Treasure pile had no room inside it and compressed while half the row stood empty;
  opening into that room first drew the fan clipped by the band, and the hidden cards could not be
  clicked (24-nov-2026).
- Guard: `src/board/stackSpread.test.ts` · `src/board/StackPile.test.tsx` · `e2e/land-fan.spec.ts` · `e2e/stack-groups.spec.ts`

### BRD-24 · A zone viewer is a fan of cards on an arc, slid along it with a thumb
The viewers of a graveyard, an exile, a library, a known hand, the revealed and looked-at windows,
the cards playable from other zones and the whole stack (STK-11) are one full-screen viewer, laid out like MTG Arena's: the board
dims behind it, the zone's name and card count sit on top, the cards are fanned like a hand of cards
held up, each turned `FAN_STEP_DEG` further than the one before around a pivot below the row, so the
outer cards lean out and sit lower, and one Done button closes it. Neighbouring cards overlap by the
same slice, 44 % of a card (`FAN_SLICE`), whatever the count: the fan shows as many cards as fit at
that overlap and never squeezes them. The graveyard, the exile, the library and the revealed and
looked-at windows read like the stack (STK-11): the top of the pile is drawn at the right end
(the card put in a graveyard or an exile last, a library's top card, the first card revealed) and the
cards under it run to its left, and the viewer opens slid to that right end. No card carries a
position number: under the fan, `Bottom` sits at the left end and `Top` at the right one (`Last` and
`First` for revealed and looked-at cards, which are not a pile). A longer pile slides its
cards along the arc with the mouse wheel, by dragging the pill-shaped thumb on the thin line under the fan, by
clicking that line, or with the arrow keys on the thumb; the line is hidden when every card fits.
The cards past either end of the fan are not hidden: up to `PILE_DEPTH` of them gather at that side
in a tight, dimmed pile, each turned only `PILE_STEP_DEG` past the one before, so the pile shows
there are more and on which side; the fan leaves room for both piles when it does not hold every
card. A click on a piled card slides the fan one card toward it and never plays that card, and
pointing at it lifts nothing.
Pointing at a card lifts it in front of its neighbours, larger, but what lifts is a copy that takes
no pointer: the cards underneath never move, so the card under the pointer is always the one whose
slice it is on, and sweeping along the fan lifts every card in order without skipping the ones the
lifted card covers. That lift is the only look at the card: pointing at or focusing a card in any of
these viewers, the known hand included, opens no side preview panel.

- Why: the user asked for the viewer to be MTG Arena's, fan and scroll included (23-nov-2026). The
  rule it replaces wrapped the cards into rows because one fixed 760 px row of full cards spread ten
  of them over 2 300 px and the player had to slide sideways to see them all (reported 2026-10-30);
  the fan shows seven or so at once and the thumb makes the slide a deliberate gesture. A first
  version grew the pointed card in place, so it covered the next card's slice and a sweep to the
  right jumped over it (user report, same day); the sweep guard fails with that version restored.
  The cards out of the window first vanished, so nothing said a longer pile went on; the user
  asked for Arena's small heap at each side (same day). The side preview panel that also opened on
  hover was dropped at the user's request (24-nov-2026): the lifted copy already shows the card
  large, and the panel beside it was a second, redundant copy. The same day the user extended it to
  every Arena-style viewer, the known hand too: the lifted card is large enough to read.
  The pile viewers first opened on their left end, so a graveyard showed its oldest cards and a
  library put #1 at the left, the opposite of the stack viewer; the user asked for the first card at
  the right, like the stack (25-nov-2026). The same day the user asked to drop the #N badges on every
  card for one label at each end: the order is the fan's, and a number per card was noise.
- Guard: `src/board/zoneFan.test.ts` · `src/board/HandViewer.test.tsx` · `src/board/PileOverlay.test.tsx` · `e2e/cross-zone-layout.spec.ts`

### BRD-25 · The same board in the same window always looks the same
Every card size, band width and number of lines on the board is a function of the game view, the
window (the board's box) and the settings, and of nothing else: not of the sizes chosen a moment
earlier, not of the path the window took to reach its size, not of whether a scrollbar happened
to be showing. A board resized from 1600 to 1000 px and back to 1600 px is identical, pixel for
pixel, to the same board drawn at 1600 px; drawn at 1000 px it is identical to the one resized
into 1000 px. All sizes come from a single pure function for the whole board,
`solveBoardLayout` (`web/src/board/layout/`): it reads the board's measured boxes once (each
seat's box and its status row, which the function never writes), computes every seat, row and
band in one pass, and the result is written in one frame. No band, seat or hand measures a size
that another part of the board wrote. Rules that span seats (an opponent's cards are never larger
than your own, BRD-3; the focused seat's cap) are comparisons inside that function, never a seat
reading another seat's applied size.

- Why: seven independent fitters (a scale hook per seat, five band fitters per seat, the own-card
  cap, the hand) each measured DOM the others wrote, and every loop found so far was patched with
  memory (a growth hysteresis, an overflow ceiling, a pinned status height for the gallery). With
  memory the same window gave different boards: measured 2026-11-01, a 4-seat Arena board resized
  1600 → 1000 → 1600 px came back with bands at 106 px where the fresh draw had 101, and a band at
  its full size where the fresh draw had shrunk it.
- Guard: `src/board/layout/layoutEngine.test.ts` · `src/board/layout/solveBoardLayout.test.ts` · `e2e/board-resize.spec.ts`

### BRD-26 · Bands that share a row share it by what they hold
The bands of one row (creatures, marquee and commander in the creatures row; lands and other
permanents in the other row) use one card size: the largest, up to
the seat's cap, at which every band of the row fits its cards inside the row's width and height,
going no deeper than three lines of classic cards would. How deep a band may go is that height, not
a count of lines, so the compact tile (0.75 of its width against the printed card's 1.4) opens the
lines that height holds: five of them, not three. Each band is then as wide as its cards need at that size, and the width
left over is shared in proportion to that need, unless a band takes fewer lines than the row is
tall for and grows its own cards into the room it leaves (BRD-50). So a band never shrinks to the floor or scrolls
while a band beside it in the same row keeps room it does not use. Only when not even the floor
size fits does the row stay at the floor and the bands that overflow scroll (BRD-27). Rows of the
same seat may use different sizes.

- Why: measured 2026-11-01 on a 4-seat Table board at 1000 px, the creatures band of the own seat
  was 38 px wide (the floor) for seven creatures, scrolling 294 px of content, while the marquee
  band beside it kept 122 px for one planeswalker: each band fitted itself inside a width that
  flex had already handed out. The depth was a count of lines, which is the same number for two
  card shapes of very different height: measured on the showcase at 1024 px, the own lands band
  drew its twelve piles in three lines of 52 px tiles, 108 px of a band 305 px tall, and could not
  make them wider because a fourth line was not allowed (user report, 23-nov-2026). As a height it
  is four lines of 74 px there, and the classic board is untouched.
- Guard: `src/board/layout/layoutEngine.test.ts` · `src/board/layout/solveBoardLayout.test.ts` · `src/board/layout/solveRow.test.ts` · `e2e/board-resize.spec.ts` · `e2e/board-fill.spec.ts`

### BRD-27 · A band that scrolls takes no room for its scrollbar
A band that cannot fit its cards even at the floor size scrolls sideways (wheel, drag, keyboard
focus) without a visible scrollbar: the scrollbar never takes height from the cards, and a soft
fade at the clipped edge shows there is more, on each side only while cards are left there: none on
the right once the band is scrolled to its end. Showing or hiding the scroll never changes any size
on the board. A band that overflows in several lines keeps them, with the same count on each
(BRD-35), and scrolls them together, on every seat: no card drops to a line the band cuts.

- Why: the horizontal scrollbar took about 10 px of a band's height, so a band that overflowed
  measured less room, chose smaller wrapped cards, stopped overflowing, measured more room and
  grew back: the 2-cycle behind both the "vibrating compact board" (`docs/lessons.md`) and the
  2026-11-01 resize loop. Headless Chromium hides scrollbars, so no spec saw it. A band in several
  lines did not scroll at all: its lines wrapped again at the narrower width, into one more than its
  height holds, and an opponent's lands on the four-player showcase came out cut above and below,
  five of ten at 1366 px and six at 1280 px, with no way to reach them (user report, 2026-12-23).
  The fade was always on the right, so the last card stayed half faded with nothing after it.
- Guard: `src/board/layout/layoutEngine.test.ts` · `src/board/useDragScroll.test.tsx` · `e2e/board-resize.spec.ts` · `e2e/band-clip.spec.ts`

### BRD-28 · The board's size model matches what the browser draws
`solveBoardLayout` predicts each item's width from the card size (a card, a tapped card, a card that
lies down (BRD-81), a pile of lands or tokens, tapped or not, a permanent with attachments, tapped or not (BRD-88), both card styles, upright or tilted
tapped cards) without measuring it. Those predictions match the width Chromium lays out for the
same item at two card sizes within one pixel, so a CSS change to a card's margins or a pile's
overlap that the model does not follow fails a test instead of overflowing a band. The command zone
is modelled slot by slot (commanders and companions; emblems and planes are not in it, BRD-78). A
permanent that carries an attachment (an aura, an equipment) or is mutated is never part of a pile:
it is not identical to the others (BRD-20) and stays a single card with its attachments beside it.

- Why: a model that drifts from the CSS silently overflows or wastes room; measuring each item
  instead would bring back the measure-what-you-wrote loop of BRD-25.
- Guard: `src/board/layout/itemModel.test.ts` · `src/board/stackGroups.test.ts` · `e2e/board-item-model.spec.ts`

### BRD-29 · The classic bar's waiting pill keeps its text, clock and arrow aligned
The action button shows "Waiting for <name>" while another player
holds priority. Its text sits on one line, or on two when it does not fit, breaking only between
words ("ESPERANDO / A" is a bug); a name that still does not fit its line is cut with an ellipsis,
never clipped at the pill's edge, and stays whole in the button's tooltip. The hourglass sits in its
own column, centred on the whole text block, and the clock line ("thinking 0:13", plus the time left
when the match has a timer) starts at the same x as the text above it. When the clock line is too
narrow, the time left moves under "thinking" as a whole. The arrow box beside the pill is as tall as
the pill, starts at the same y, and its arrow is centred in it. This holds for a 14-character name
(the server's maximum) in the nine languages, on desktop and on a 390 px phone. The other modes of
the button (pass, resolve, combat) use the same columns: the icon centred on the label and the line
under it aligned with the label.

- Why: the label was a flex row, so its translated prefix became a shrinking flex item that split
  ("ESPERANDO / A"), the name had no room to shrink and was clipped, and the clock started under the
  hourglass instead of under the text (user report with a production screenshot, 2026-11-11).
- Guard: `e2e/action-bar-waiting.spec.ts`

### BRD-30 · A seat out of the game folds to its head in the side panel
In the main board mode (BRD-6) a player who is out of the game (`hasLeft` in the current game
view: they conceded, lost on life, poison or an effect, or quit the match) keeps its turn-order place
in the panel folded to its head (BRD-31): the seat colour, the name and why they are out, greyed
out, with no copy of their board under it. The reason comes from the game log, since the view only
says `hasLeft`: a skull and "has died" for a loss (0 life, poison, an effect), a white flag and "has
conceded" for a concession, and a door and "has left the game" for a player who quit the match or ran
out of time. A concession or a quit is logged next to the loss it causes, so the more specific
reason wins, and a player already out keeps the reason they had (a dead player who then closes the
table stays dead). Without a log line (the game was opened after they left), 0 life reads as a death
and anything else as leaving. It folds as soon as a game view marks the player out. The folded head is not a
button: it never brings the seat to the main area. The copies of the players still in the game keep
the size they had (it follows the panel's width). The player's own seat folds the same way once they are out, since
the server empties it too and the main area has already moved to a seat still playing (BRD-57);
the one cell that never folds is the board drawn at full size, which keeps its mark (BRD-6) even
when nobody is left in the game. A player
who only lost the connection is still in the game for the server until it drops them
(`PlayerView` carries no connection state), so the seat stays a copy until then.

- Why: the panel drew an out seat as a full-size copy holding the board's narrow strip scaled down
  to a few pixels, so a player who had conceded, died or quit looked like a player with an empty
  board still in the game (user report, 2026-11-11; reproduced in a four-player game against a
  local server, where the out seat kept the same 178 px slot as the live copies and stayed
  clickable). Removing the seat altogether lost track of who had been at the table, so the user
  asked for it to stay folded, saying whether they died, conceded or left (2026-11-12). There is
  nothing to unfold: when a player leaves, the
  server empties their hand, library and graveyard and removes what they own from the battlefield
  (CR 800.4a). The own seat was left out of this at first, as a precaution; the user was eliminated
  in a four-player game and his own cell went on holding a full-size copy of that emptied board
  (user report, 2026-11-28), which is the same thing the rule was written against, so the
  exception went.
- Guard: `src/board/SpotlightBoard.test.tsx` · `src/board/outReason.test.ts`

### BRD-31 · Each copy in the side panel shows its player's name and life
In the main board mode (BRD-6) every copy in the panel has a head above it, drawn at full size and
not scaled with the board: the player's name (cut with an ellipsis when it does not fit) and their
life with a heart, updated with every game view. The life opens the head on the left and the name
closes it on the right, with the air between them; a name too long for what is left is cut at its
tail, never at its start. No bar of the seat colour beside the name: the
board under the head already carries that colour, and a second copy of it only drew a line. The head of the player whose turn
it is carries a turn badge and a gold edge. A click on the head brings that seat to the main area,
as a click on the copy does (BRD-7). The board in the main area has no head: its own status row is
already readable.

- Why: a scaled copy is a few hundred pixels wide, so its own status row is too small to tell whose
  board it is or how much life they have; the user asked for the name and life on each box, as
  EDHPlay shows them (user report, 2026-11-12). The look follows the panel, not EDHPlay's.
- Guard: `src/board/SpotlightBoard.test.tsx` · `e2e/spotlight.spec.ts`

### BRD-32 · The board at the bottom is framed around the hand
The board drawn at the bottom, with or without the side panel (BRD-6), keeps the battlefield clear
of everything around it. It is the frame of the seat in that place, not a reward for owning it: a
spectator, and a second window watching a game of your own (which carries no controlled seat), get
the same frame around the seat they are watching. The player chip sits at the top-left corner
with no frame: the photo, the name and a large life total. The creatures only leave it room when
they would actually reach it in height. The bottom row is as tall as the resting hand (BRD-16) and
holds, from left to right, the library, graveyard and exile and, when the player can play
something from another zone, a fourth "Playable" pile. Each pile is drawn as the top half of a
card the size of the board's cards (three quarters of it on screens up to 1500 px wide, so the
hand keeps more room), under a caption with its name and count, and opens the same
viewer as before. The hand fans beside them. The action button sits in the bottom-right corner, with
the player's floating mana right above it while there is any (MNA-12); on a board that is
not the player's own it hangs under the chip. The chip, the piles and the button stay 20 px inside the board's gold
edge at the sides; at the bottom the piles' row stops on the same floor as the hand bar, the
hand's own bottom inset, so an empty graveyard and an empty exile leave no band of nothing
between them and the edge of the window. Nothing draws a line between the creatures and the other permanents. Lands start at the
bottom-left and two identical lands already pile up, the other non-creature permanents sit flush
with the right edge, and the two zones keep 48 px between them. The creatures stay on one line
while that keeps their cards at least 75% of the size more lines would give, and only then wrap
to two or three. The chip has no turn bar or tint (the strip and the board frame mark the turn).
Its counters (poison, experience, energy) fill a column beside the photo and the life, three high,
and only then open a column to the side (in an opponent's column they stay on one line, so every
seat's status row is the same height); the priority clock sits on its own line under the photo
and the life. On the same layout every opponent's chip also has no frame. At phone width
(600 px or less) the own board keeps the previous arrangement, and so do BRD-33 and BRD-34: the
bottom row and the planeswalker zone do not fit there.

- Why: the user's rework of the Arena layout (2026-11-12), after comparing it with MTG Arena and
  EDHPlay. Before, the action button covered enchantments, the chips sat in boxes, the hand covered
  the bottom of the board with the side panel open (its reserve did not reach `.spotlight-seat`) and
  hid the floating mana there.
- Guard: `src/board/BoardZone.arenaOwn.test.tsx` · `src/board/chipReserve.test.ts` · `src/board/layout/solveRow.test.ts` · `src/board/stackGroups.test.ts` · `e2e/spotlight.spec.ts` · `e2e/arena-board.spec.ts` · `src/game/GameScreen.test.tsx`

### BRD-33 · The own planeswalkers take the right edge of both rows, as in MTG Arena
On the own board of the Arena layout (BRD-32) planeswalkers, sagas and battles (BRD-2) take a zone
at the right edge that runs from the top of the creatures row down to the bottom of the lands row,
starting at the top, and the lands row leaves that width free. A zone of a single line stands in
the middle of that height instead, since a lone card hanging from the top reads as misplaced
beside a full creatures row. One card stands alone; two or more
take at least two lines, filled from left to right with the same count on each line. Among the
line counts the height holds with cards of at least 75% of the creatures' size, the zone takes the
one that needs the least width, so the room it frees goes to the lands and the other permanents:
without the side panel two stand one above the other, three or four make a 2×2 square and five or
six three columns of two; with the side panel's extra height four stand in one column. The zone's
cards are as large as that height allows for its lines, never larger than the creatures', and the
creatures keep their own size.

The width stays free when the lands row runs out of room too. With the cards already at the floor
size and no height for another line, the lands and the other permanents share what is left of the
row (BRD-26) and the band that does not fit scrolls sideways inside its share, from its first card
(BRD-27); it never runs under the zone.

- Why: in the creatures row two stacked planeswalkers only had half its height, and making them
  larger shrank every creature to half (tried and dropped, 2026-11-12). The user looked up MTG Arena,
  whose screenshots show the same zone on the right of both rows growing sideways in two lines
  (three cards as 2 + 1, five as 3 + 2). With the side panel two lines left most of the height
  empty, and the user asked for the zone to use it (2026-11-12); a 2×2 square of four still left
  a column's width unused below it (2026-11-13). The bands of the lands row were always drawn as wide
  as their own cards (BRD-48), over the share the layout had given them: on the four-player showcase
  at 1366 px the last enchantment lay under the saga, and two cards at 1280 px (2026-12-23).
- Guard: `src/board/layout/solveRow.test.ts` · `src/board/BoardZone.css.test.ts` · `e2e/lands-row-marquee.spec.ts`

### BRD-34 · The uncast own commander is drawn with the hand
On the own board of the Arena layout (BRD-32) the commander and the companion in the command zone
are drawn with the hand, which is where their owner looks for something to cast: the last cards of
the fan, apart from it by a gap of 0.4 of a card and with a gold edge; under the hand column,
behind a line of its own; at the end of the hand row, past a gap. Wherever the hand draws it, the fan of the own hand and
the zone a watched seat or a panel copy draws, it is read the way the
piles beside it are (BRD-32): the top half of a card, on a card a seventh wider than that hand's, so
its art and its name carry at a glance without the hand giving up the room a whole card would take.
That width is part of what the bar fits its cards in, not one more card of the fan, so the
commander is drawn whole and inside the bar instead of past its edge. Pointing at it grows it to a
whole card, the way pointing at a card of the fan does, upward from its own bottom edge, because
what it shows is the top half and the rest hangs below the window; its cost bubbles are posed on
its own card, at rest and grown, so they never hang off it. The hand's band keeps clear
of the game dock before anything else, because the dock takes the clicks and the hover and a card
under it can be neither read nor picked; when there is not room for everything, what gives way is
the piles row, half cards the fan may lean over, and the cards shrink to what is left. They follow the hand in every
hand layout, because the question they answer is the same in all of them. A seat drawn
at full size that is not mine, the main area of the main-board mode (BRD-6), carries its hand the
same way: the backs of the cards it holds, with its uncast commander at the end of them, instead
of a command zone of its own. A card that is face down stays face down there, known or not
(BRD-7). Their cost bubbles (HND-6) already include the commander tax: the tax
is generic mana, so it adds to the cost's generic pip (`{2}{R}{R}` with a tax of 2 reads
`{4}{R}{R}`) or becomes one in front of the coloured pips (`{G}{W}{U}{B}` reads
`{2}{G}{W}{U}{B}`), after `{X}` when the cost has one, and it grows with every cast. A first cast
and a companion show the printed cost. A click casts them as a click on the command zone does. Emblems, planes and dungeons are
plaques at the edge of the board (BRD-78), which is what a hand cannot hold. A phone keeps the
commander in the command zone on the board: the hand has no room to spare at that width.

- Why: in the middle of the board the uncast commander took room from the creatures; the user
  asked for MTG Arena's Brawl arrangement, the commander as a hand card set apart (2026-11-12).
  The bar counted the commander as about two cards of the fan while it draws it 1.55 cards wide, so
  at 1024x768 with the side panel the slot ran from x 890 to x 1093 in a window 1024 wide: half of
  it off screen and the rest under the dock, where its hover barely opened (user report,
  25-nov-2026, who also asked for it a little smaller: a seventh wider than a hand card, not a
  third). Underneath that, the reserve the bar asks for (the piles on one side, the dock on the
  other) came to more than the bar's whole width and the measurement simply gave up, leaving the
  bar with the size it starts with and no reserve at all, which is what drew the commander out of
  the window. Measured after: the slot ends at 737 px with the dock starting at 754, nothing off
  screen, and the cards at that width come down to their minimum, which is what fits between the
  panel and the dock. The hover was the other half of the same report: the hand's rule grows
  `.hand-card` and the commander's picture is a `.hand-trailing-card`, so it was the one card in
  the hand that answered a point with nothing, and its bubbles, sized and hung for a fan card,
  floated half a card above it (user, 26-nov-2026). The
  tax drawn in the card's corner sat below the board edge in the hand, a "+" drawn next to a pip did
  not read against the gold edge, and a separate "+N" still had to be added up by eye. It was the
  fanned hand of the v1 chrome only until the user asked for it everywhere (2026-11-21): with the
  v2 chrome the commander sat in the left column and read as one more thing on the board. The wider
  half-card box then never reached the screen: the bar sizes itself for one card per slot, so the
  wider slot was the item the tight row shrank (23 px, with the card spilling out of it), and the
  card inside still took the fan's tuck on top of the half it already is, which slid its visible
  half past the bottom of the window. The user looked for it with and without the panel and found
  it in neither (25-nov-2026); measured at 1024x768 the visible half now ends 8 px above the
  window's edge, with the panel open and closed. The half card was then only the own fan's: a hand
  drawn as a zone, which is what a watched seat and every copy in the panel use, still drew a whole
  card, and the user, watching a game, saw his own seat's commander whole while the opponents'
  read right (same day).
- Guard: `src/board/HandBar.test.tsx` · `src/board/HandBar.css.test.ts` · `src/board/handCommander.css.test.ts` · `src/board/commanders.test.ts` · `src/board/BoardZone.arenaOwn.test.tsx` · `src/board/HandRail.test.tsx` · `src/board/HandRow.test.tsx` · `src/board/SpotlightBoard.test.tsx` · `src/board/handSizing.test.ts`

### BRD-35 · A band in several lines holds the same count on each line
A band that wraps into several lines puts the same number of items on each line, or fewer on the
last, on every board and in every layout: ten land piles in two lines are five and five, not eight
and two, and seven in two lines are four and three even when five would fit on the first. The
board's layout function (BRD-25) chooses the card size for those even lines, so when wide tapped
cards would not fit four to a line the cards shrink a little instead of breaking the count. The layout engine then
measures the items as drawn (a tapped card with its margins) and narrows the band's line to the
widest even line, so the browser breaks the lines there: the width the row gave the band over that
line is kept half on each side, or, on the own board of the Arena layout (BRD-32), on the side the
band is not aligned to. The lines are centred in that width, so the full lines stay in place and a
short last line sits in the middle: five land piles above and two centred below, not two at the left and three gaps.

- Why: lines filled to the edge and a short last one made the board look like a grid of leftovers;
  even lines read cleaner (user request, 2026-11-12). It held only on the own Arena board at first,
  so a rival's seven lands still broke five and two; the user asked for the even split wherever a
  band wraps (14-nov-2026).
- Guard: `src/board/layout/layoutEngine.test.ts` · `src/board/layout/solveRow.test.ts`

### BRD-36 · Each opponent column of the Arena layout shows its piles, mirrored
With no side panel, every opponent column keeps its place
facing the own board and shows its library, graveyard and exile as small piles at the right end of
its status row, instead of chips: each one half a card, smaller than the own piles, with a caption
with its name and count. The opponent's board is mirrored vertically, so the piles hang from the
top edge with the caption under them, and the cards are turned round: the half that shows is the
top of the card, upside down, as the rest of a mirrored board would be. The captions always use the
short names ("Lib", "GY"), because the same row also holds the chip, the hand and the commander
(BRD-40). That row never breaks into a second line: under it the battlefield starts straight away,
so a second line has nowhere to go but over the cards. What gives way when the column is narrow is
the chip, which spends height instead of width (its clock and its counters hang under the photo,
BRD-32 and BRD-54) and truncates its name last of all; the piles stay at the right end of the row
whatever it holds. A click opens the same viewer, and a pile glows in the same cases as the own
(BRD-12).

At phone width the columns keep their chips, with mana in the opponent's pool or without it: the
library, the graveyard and the exile one under another at the right end of the row, each opening its
viewer. They spend height, so the name, the life and the hand stay on their line, and the battlefield
starts under the row. With two opponents the photo shrinks, and then the heart beside the life goes,
before the life is cut. Three opponents leave columns of about 100 px, which do not hold all of it on
one line: there the three chips are a strip of the row, under the chip and the hand and over the
floating mana (MNA-12). It is not a wrap: the row grows by the strip and the battlefield starts under
it.

A board drawn whole at phone width, the own one at the bottom or whichever is in the main area beside
the side panel (BRD-6), has its piles as chips too, on screen and in reach like a rival's: beside the
chip in its place at the bottom, and as a strip under the chip and the hand in the main area, which is
narrower. The empty mana pool gives up its place there as well. In the main area that row stands over
the own hand, the action button stands over the row, and an opponent's hand is one back with its count.

On a phone held sideways three opponents leave columns with no room for three captions in a row: there
the caption is the count alone, under the card that says which pile it is, and the piles and the hand
close up. In every column the piles keep their width and never run into each other.

- Why: the own board got its piles with captions (BRD-32); the user wanted the opponents to show
  theirs the same way, smaller, as long as they fit (2026-11-12, checked at 1920, 1366 and 390 px
  with three opponents). At 1366 a column with counters on the chip wrapped its status row and the
  piles landed on the lands, hence the short names and no wrapping. The column then forbade the
  chip a second line, which was right while the counters stacked beside the photo and wrong as soon
  as they moved under it (BRD-54, 23-nov-2026): the clock and the counters crowded one line, the
  name came out as a letter and the piles fell onto the battlefield anyway. Reported on a
  four-player Commander table (24-nov-2026): the cap belongs to the row, not to the chip. At phone
  width the rule that hid the empty mana pool hid the bar the chips share with it, so a rival's piles
  could be neither seen nor opened unless it had floating mana, and with two rivals and mana the chips
  pushed the name and the life out of the chip (measured at 390 and 360 px, 28-dec-2026). For three
  rivals the strip was chosen over a single line without the photo and over one button for the three
  piles, because it is the one that takes no information away. The own graveyard and exile were left
  out of the window by the card-sized piles, and in the main area beside the panel the whole row,
  photo and life included, was under the own hand, because the hand's reserve did not reach that
  board; the piles in the corner (BRD-12) then lay over the action button (reported 31-dec-2026).
- Guard: `src/board/BoardZone.arenaOwn.test.tsx` · `e2e/arena-board.spec.ts` · `e2e/phone-rival-piles.spec.ts` · `e2e/phone-piles.spec.ts`

### BRD-37 · The Arena layout shows the same turn order strip with and without the side panel
The strip in the divider (or at the top of the board with the side
panel) always shows the turn order ring: every player in turn order, with arrows, the active one
marked and "Your turn" on the own pill. The pills carry no life: every board of the layout shows
it already. A click on an opponent's pill brings that board to the main area with the side panel
(BRD-7) and focuses it without (BRD-3).

Every pill whose click does something carries the board icon, dim at rest and lit when that pill is
pointed at, focused by the keyboard or already focused, where it turns into the icon that brings
all the boards back; its tooltip names the action after the player and the life. Pointing at a pill
lights its opponent's column, and pointing at that column lights the pill, so the strip reads as
the control of the boards above it. The pill is the only way in, for whoever is reading those boards:
a spectator gets the same pills and the same lit pair, and no board draws a focus button of its own.

- Why: without the side panel the strip was the opponent switcher of the Standard layout (with
  life and paging arrows) and with it the turn order ring, so the same layout read two ways; the
  user asked for one, without life (2026-11-13). A button on every column said what a click does
  but took the width the status row needed, while the pill said nothing at all, so the icon and the
  lit pair moved that offer to the strip, where there is room for it (2026-11-13). A spectator kept the button
  because their pills did nothing, which left one seat focused from two different controls and the
  button back on the boards for anyone watching (user report, 25-nov-2026): the pills answer for
  them too now, since focusing a board is reading it, not playing it.

The ring never clips a name. When the band gives the row less room than it needs it gives up, in
order, its spacing and the size of its type (nothing is lost), and then the names of the seats that
are not playing, which stay as their dot and their seat colour while the seat that is playing keeps
its name whole. The mark before a name is centred in a box of its own, so it sits on
the middle of the pill at rest and stays there while it pulses. Which of those fits is measured against hidden rulers (`useRingFit`), never decided
by a width.

- Why: four seats with the 14-character names the server allows need more than the band has at
  1366px, and the only thing that could shrink was the active seat's name, so the player's own name
  read "Youxxxxxxxxx…" while the row spilled over the phase badges on its left. It is the same
  promise the 1v1 walkway already makes, and for the same reason: the width a name needs is a
  property of the font the platform resolves, not of the layout.
  The mark hung off the text's baseline, which left it 1.5 px low, and the pulse scaled that
  offset with it, so it bobbed as it beat (user report, 12-dec-2026).
- Guard: `src/board/TurnOrderRing.test.tsx` · `src/board/TurnOrderRing.css.test.ts` · `src/board/laneFit.test.ts` · `src/board/ArenaBoard.test.tsx` · `e2e/seat-focus.spec.ts`

### BRD-38 · Opponents' hands: tucked fan facing the player, full fan in the side panel mode
An opponent's hidden hand is one pile of backs with its
count, drawn as a small fan of up to ten backs, each turned a little, with the count on it.
Without the side panel the opponent faces the player, so the fan is turned round and tucked flush
under the top strip's bottom separator (`.board-shell-top-strip`), with its upper edge hidden behind
the bar and never bleeding into it, at the size of that seat's piles (a narrow column closes it to
almost one card). It never takes its size
from the status row's height, which grows with the chip's counters and would leave one seat's hand
much larger than another's.
With the side panel (BRD-6) the fan sits upright in the bottom row of that board (BRD-39), drawn
whole wherever that row is: the main area, the board at the bottom without the panel (BRD-32) and
every copy in the panel, which is a miniature of the main area and must read like one. Nothing
clips it. A known card still shows face up and the pile
still opens the hand viewer.

- Why: a whole card back took a column's height for a number, and a stacked pile read less like a
  hand than a fan (user request, 2026-11-13). The tuck was then a sliver of about a seventh of the
  card, which in the main area read as a cut, not as a hand (user report, 23-nov-2026). Once the top
  strip moved above the opponents' row (BRD-11), keeping `.arena-opp-row` flush with the top bar's
  separator lets the tucked fan emerge cleanly from beneath the bar without a mid-air gap (user
  report, 24-nov-2026). Tucking it on a panel copy read as a cut there too: measured at 1600×900 the
  copy's fan box was 19 px tall around cards 30 px tall, so each back lost 7 px at the waist (user
  report, 25-nov-2026). Whole, the box is 27 px and the backs are painted entire.
- Guard: `src/board/HandZone.test.tsx` · `src/board/ArenaBoard.css.test.ts`

### BRD-39 · With the side panel every board is drawn like the own Arena board
With the side panel on (BRD-6), every player's board, the one
in the main area and every copy in the panel, the own and the opponents', uses the arrangement of
the own Arena board: the frameless chip at the top-left (BRD-32), the bottom row with the piles
and their captions, the floating mana and the command zone, the planeswalker zone on the right
edge (BRD-33), lands from the bottom-left piling from two, no line across the board and even lines
(BRD-35). An opponent's bottom row also holds its hand as a fan (BRD-38). The own commander is
always the last card of the own hand (BRD-34), whichever board is in the main area.

- Why: the side panel looked like another layout, with framed chips and the old arrangement on the
  opponents' boards; the user asked for the panel to be the same as the own full view (2026-11-13).
- Guard: `src/board/BoardZone.arenaOwn.test.tsx` · `src/board/SpotlightBoard.test.tsx` · `e2e/spotlight.spec.ts`

### BRD-40 · An Arena opponent's uncast commander sits beside its hand, not on its board
With no side panel, an opponent's command zone is drawn in
its status row, right after its hand and before its piles, instead of in its creatures row, and
drawn like one more card of that hand (BRD-38): half a card hanging from the top edge, turned
round, with the crown and the commander tax on the half that shows, both of them turned back so
they read. It takes no more height than the hand beside it, and a click and a hover do what they do
anywhere else. A narrow column (520 px or less) shrinks it with the piles. The creatures row keeps
that slot for creatures. With the side panel every board already
holds its command zone in its bottom row (BRD-39), and the own board puts the commander in the hand
(BRD-34).

- Why: a commander waiting in the command zone took a full card slot of the opponent's creatures
  row all game, which in a four-player pod is board space for a card nobody can play yet; the user
  asked for it to be drawn like the own one, out of the battlefield (2026-11-13). Upright and whole
  in the status row it made the row taller and pushed the opponent's lands down, so it is drawn
  like the hand beside it.
- Guard: `src/board/BoardZone.arenaOwn.test.tsx`

### BRD-41 · An attached card shows itself, not a tab with its name
A permanent that carries auras or equipment keeps them behind it, each one
peeking 28 px to the right, which is what the row reserves for it (BRD-28), also while the card it is
on is tapped (BRD-88).
What shows in that strip is the card: its edge, its mana cost and a slice of
its art, and nothing else, because the art of each card is what tells one
attachment from the next. Pointing at a strip slides that card a little further
out and opens the usual preview, which is where the name and the text are read;
a click still picks that card, not its host.

- Why: the strip used to be a dark tab with the name written sideways, which
  named the card but hid it, and made a board of equipped creatures a column of
  labels. The user asked to see the card instead and to leave the name to the
  preview, for four more pixels and no coloured edge around it: a drawn border
  between two cards says what the two arts already say (2026-11-13).
- Guard: `src/board/OpponentZone.test.tsx` · `e2e/mechanics.spec.ts`

### BRD-42 · A card on the battlefield never shows the same number twice
These are rules about the card itself, so they hold on every board, in the main area and in the
copies, with the side panel and without it, and in both card styles.

A planeswalker's loyalty, a battle's defense and a saga's chapter have their own badge, so the
counter the server sends for them ("loyalty 7", "defense 3", "lore 2") is left out of the counter
badges, whatever the card style is. Every other counter (+1/+1, charge, poison, oil, stun…) keeps
its badge. The level of a Class is on its "Lv. 2" badge, so the icon the server sends with the same
number is left out.

- Why: the board drew "+7" beside the loyalty shield and "3" beside the defense, the same number
  twice, on a card that has little room for badges. The filter existed for the compact tiles only,
  so the full board, which is where the player looks, was the one place that showed the pair
  (13-nov-2026).
- Guard: `src/board/CardSlot.compact.test.tsx` · `src/board/CardSlot.test.tsx`

### BRD-43 · Loyalty and defense are printed on their own plates
Like BRD-42, this is the card and not the board: it holds in every layout and card style, and in the
preview that opens under the pointer, which draws the same plates over the same corner.

A planeswalker on the battlefield carries its loyalty on the shape the card prints it on, and a
battle its defense on its shield: a vector with a light rim and the number inside it, sized from the
card's width, instead of a rounded pill with an icon beside the number. The number is sized from the
plate and not from the card, so the two always scale together, and a longer number takes a smaller
size rather than a wider box: it never reaches the edge of the shape, at any card size, in any
layout and in either card style.

A planeswalker or a battle that is also a creature shows both numbers: the loyalty or the defense
above, the power and toughness below, never one over the other. That order is the same on the board,
in the preview at every size and in both card styles. In the preview, the plate of a planeswalker
that is not a creature covers the whole shield the card prints, so its loyalty reads once.

- Why: the badges were generic pills, a shield icon for loyalty and crossed swords for defense,
  which said "some stat" and not which one, and the user wants the counters drawn as the game draws
  them, one kind at a time (13-nov-2026). The number first scaled from the card width while the
  plate scaled from its own clamp, so at 1366 it reached past the plate's bottom point.
  Grist, the Hunger Tide, assimilated by The Borg Queen, was a 5/5 with loyalty 3 on the board and
  only a "3" over another "3" in the preview: the plate sat on the power and toughness, at the same
  corner, and was too small and too low to cover the printed shield. The rendered style left the
  power and toughness of such a planeswalker out, and drew a battle's defense over them (28-dec-2026).
  The outline comes from the Mana icon set (font under SIL OFL 1.1, styles under MIT; the symbol
  itself is Wizards of the Coast's, like the mana symbols already served from `public/symbols`),
  drawn inline so the colours come from the theme and the plate can be animated with the number.
- Guard: `src/board/CardSlot.test.tsx` · `src/board/CardSlot.compact.test.tsx` · `src/board/FloatingCardPreview.test.tsx` · `src/cards/rendered/cardLayout.test.ts` · `e2e/preview-stats.spec.ts`

### BRD-44 · A saga shows its chapters, however many it has
A saga on the battlefield carries a row of hexagons along its bottom edge, one per chapter, each
with its roman numeral: the chapters already read and the one it is on are gold, the one it is on
brighter and ringed, and the ones to come stay in the dark of the board. The count comes from the
card, not from a constant: the highest numeral of its chapter rows, its reminder text ("Sacrifice
after IV") as a fallback, and three when the rules say nothing, so a saga of four or five chapters
gets four or five hexagons. The chapter it is on is its lore counter, which is therefore not drawn
again as a counter badge (BRD-42), on the board or in the preview under the pointer, which carries
the same track.

- Why: the chapter was a counter badge with a book icon and a number, which said how many counters
  were on it but not how far along the saga was or how much was left. The user asked for the
  hexagons of the card (13-nov-2026).
- Guard: `src/board/saga.test.ts` · `src/board/CardSlot.compact.test.tsx` · `src/board/FloatingCardPreview.test.tsx`

### BRD-45 · A commander carries the Commander symbol, in gold
The badge on a commander is the Commander symbol itself, in gold on the same dark plate the loyalty
and the defense use, instead of a generic crown on a gold disc. A companion keeps its star.

- Why: the crown was a lucide icon, the same glyph the monarch designation uses, so the badge read
  as "someone's crown" and not as "this is the commander"; and a gold disc with a dark glyph was
  the one badge of the board painted the other way round (13-nov-2026).
- Guard: `src/board/CommandZone.test.tsx`

### BRD-46 · The +1/+1 and the -1/-1 counters carry their own symbol
A card with +1/+1 or -1/-1 counters shows the count and then the symbol of that counter, the banner
with the sign cut into it, centred together on the dark plate the other badges of the card use: the
count in white, the symbol in gold for +1/+1 and in red for -1/-1, and the plate ringed in the same
colour. The number is the count alone, with no sign of its own, because the symbol already carries
it, and the power and toughness badge keeps showing what the creature ends up with. Wherever a
counter is named to the player, under the pointer on the board and in the preview, it is named the
way the cards print it: the wire's "P1P1" reads +1/+1, and any other counter keeps its word.

- Why: the badge was a solid green or red pill reading "+2", so two counters of three looked like a
  value of +2 and nothing said which counter it was; the user asked for the symbols of the game,
  one kind of counter at a time, starting with these two (13-nov-2026). The symbol is taken whole
  from the Mana icon set, sign included, so the number sits beside it instead of over it, and the
  user asked for the count first and for the gold of the rest of the badges. The tooltip still read
  the engine's id, "P1P1: 2", which is not what a card says (14-nov-2026).
- Guard: `src/board/CardSlot.compact.test.tsx` · `src/board/counterName.test.ts`
### BRD-47 · Keyword badges are drawn one way: the keyword's own symbol on a square
The keyword badges a card carries (`KeywordGlyph`) are drawn one way and one way only: the symbol
of that keyword, dark, on a square of the keyword's colour with the corner radius of the other
badges of the card and no border, centred in it and the same visual weight as every other symbol:
each file is framed on the ink it paints, not on its path's bounding box, and padded so the ink
covers the same share of the square (`node scripts/ability-symbols.mjs` reports it, `--write`
fixes it: it first widens a file's viewBox to hold its whole drawing, so a symbol whose art pokes
outside it is not measured on the part that happened to fit, then centres the frame on the ink's
own box and leaves a sliver of air, so a sharp tip never lands on the edge and reads as cut). The symbol is the published vector of the game wherever there is
one (`public/symbols/abilities`, the ids listed in `glyphs/abilityArt.ts`), painted through a mask
so the colour comes from the badge, and is requested by its absolute URL, resolved against the page
(`glyphs/symbolUrl.ts`), so the browser and the desktop app load the same file; a keyword with no
published symbol keeps the glyph drawn in `glyphs/`, and none is ever an emoji. The same badge is used everywhere a keyword is named: on the
board, in the preview under the pointer, in the card inspector and in the wiki's glossary. There is
no setting to pick between sets: a stored choice from the versions that had one (coins, outline,
emoji) is ignored, and the rest of the appearance blob is read as before.

- Why: the emoji set depended on the font the system happened to have, so the same board looked
  different on each machine (2026-11-13); the circles then went square with the rest of the card
  badges, and with one way of drawing them left there was nothing to choose, so the picker went
  too; the drawn glyphs then gave way to the published symbols, which are the ones a player already
  knows from the cards. They arrived with the framing of the set, each with its own margin, so one
  symbol filled its square while another floated in it; the script above measures both the centre
  and the weight from a real render, because a path's bounding box counts geometry the fill rule
  leaves invisible (13-nov-2026). The desktop build is served from a relative base, and a relative
  `url()` read from a custom property resolves against the stylesheet, in `assets/`: every symbol
  missed its file there and the badge was a square of plain colour (issue 145, 23-dec-2026).
- Guard: `src/board/CardSlot.test.tsx` · `src/board/KeywordGlyph.test.tsx` · `src/state/persistence.test.ts` · `src/settings/BoardDemo.test.tsx` · `src/board/glyphs/abilityArt.test.ts` · `src/board/maskSymbolUrls.test.tsx`

### BRD-48 · The width a row has to spare buys fewer lines, not empty space
When the row's card size is settled (BRD-25) and the bands still leave width unused, a band takes
fewer lines instead of leaving that width empty: the cards keep the size already solved, so a band
only unwraps when the slack pays for its whole line, and the cheapest unwrap goes first so the
slack frees as many bands as it can. Thirteen lands in two lines and eight artifacts in one, all at
the same card size, is the answer when the row has room for the artifacts' line and not for the
lands'. What is still left over stays at the far side of the row: on the own board of the Arena
layout (BRD-32) the lands and the other permanents are each as wide as their own widest line
(BRD-35), so the two groups sit side by side and the slack ends up past them, instead of being
shared out between the bands and opening a hole in the middle of the board. A band that overflows
has no slack to place and keeps the width its row gave it (BRD-33).

- Why: on a four-player Commander board the lands and the artifacts sat in two lines each with a
  third of the row empty, because the row's height caps the card size long before its width does;
  the leftover first opened a gap between the two groups, and then, once the bands were tied to
  their own lines, a gap before the planeswalker zone. Spending it on lines costs nothing, since
  the cards do not shrink (user request, 14-nov-2026).
- Guard: `src/board/layout/solveRow.test.ts` · `e2e/kind-bands.spec.ts`

### BRD-49 · A power or toughness that is not the printed one is coloured
The power and toughness badge of a creature colours each half on its own: the number is white while
it is what the card prints, green while it is above it and red while it is below, and the slash
between them stays white whatever happens, so a creature with a +1/+0 until end of turn shows a
green power beside a white toughness. The printed values are the ones the server sends with the
card (`originalPower`, `originalToughness`), not a count of its +1/+1 counters, so an anthem, an
aura or a pump spell colours the badge just as counters do, and the badge names the printed pair in
its tooltip. The printed value is the `baseValue` of what the engine sends, which never moves, and
not the `cardValue` string beside it, which the engine overwrites whenever an effect gives the
permanent a new base. A card the server sends no printed value for is left white, and so is one
whose printed value is a `*`, where there is nothing to compare against.

- Why: the badge showed what the creature ends up with and nothing said whether that was its own
  size, so a 5/5 Champion of Lambholt read like a printed 5/5; the user asked for the changed half
  to stand out and for the slash to stay out of it (14-nov-2026). The dev tables sent no printed
  value, which is why the colours never showed there. Reading the `cardValue` string instead of the
  base made a whole class of effects invisible: "creatures your opponents control have base
  toughness 1" (Maha, Its Feathers Night) reaches the client with that 1 already written into the
  printed field, so a 2/3 stood at 2/1 with both numbers white (28-nov-2026), and a printed `*`
  arrived as a 0 that made every Tarmogoyf look grown.
- Guard: `src/board/ptTrend.test.tsx`

### BRD-50 · A band with fewer lines grows into the room it leaves
A band that ends up with fewer lines than the row's tallest band draws its own cards bigger, so the
air above a single line of artifacts becomes card instead of background: the row's height says how
big a card may be at that many lines, the width still free says how big it can afford to be, the
seat's card size caps it as it caps everything else, and the growth stops a third over the row's
own size. That last bound is what keeps the row one board: the height alone would let a lone
artifact on one line be drawn twice the size of the lands in two lines beside it. The bands with
the fewest lines are served first, because they are the ones sitting in the most air, and a band
that shares the tallest line count keeps the row's size exactly.

- Why: with the lands wrapped into two lines and the other permanents on one (BRD-48), the row's
  one card size left the others band floating at the bottom of its half of the row, with air above
  it and width to its right; the user asked why the cards did not take that room, since they would
  still fit (14-nov-2026). On the four-player Commander board at 1920 that takes the other
  permanents from 80 px to 107 px, where the width runs out before the height does.
- Guard: `src/board/layout/solveRow.test.ts`

### BRD-51 · A keyword is explained on the same card wherever it is explained
Pointing at a keyword badge and reading the panel beside a card give the same thing: a plate with
the keyword's symbol on its square, the name in the keyword's own colour, the English name in grey
beside it when the board is in another language, and what the keyword does underneath. The colour
is the one the badge carries (`kw-tone`), so the chip, the rim of the plate and the name always
agree. The bubble around the plate adds nothing of its own, and the badge still names the keyword
and its summary for a reader that cannot see the plate.

- Why: the badge showed a plain tooltip with the name in bold while the panel showed a boxed row
  with a gold name, so the same keyword looked like two different things depending on where you
  read it; the user asked for one ficha, and for the panel to take the colours of the keywords
  (14-nov-2026).
- Guard: `src/board/CardSlot.test.tsx` · `src/board/FloatingCardPreview.test.tsx`

### BRD-52 · The keyword badges go in columns of four
The badges of a card run down its right edge in columns of four, and the number of columns follows
the number of badges, not the height of the card: one to four fill a single column, five to eight
open a second one towards the middle of the card, nine a third, and so on, with the first column
always where it was. Four is what keeps a column clear of the type line, so a card too short for
four badges of the usual size draws them smaller instead of breaking the group. Nothing caps the
badges a card may show other than the columns its width has room for; what does not fit becomes
the "+N" chip, which counts those columns as well.

- Why: the column grew with the card's keywords and a fifth badge would have crossed the type
  line. The first answer broke the column wherever the card ran out of height, which put four
  badges in two columns on a rival's short card; the user asked for the columns to follow the
  count, four at a time (14-nov-2026). The five-badge cap that came before this went with it: the
  room on the card is what decides.
- Guard: `src/board/badgeFit.test.ts` · `src/board/CardSlot.test.tsx` · `e2e/card-values.spec.ts`

### BRD-53 · A counter carries the symbol of the game
A counter is drawn with the symbol the game prints for it, on a player and on a card alike: poison,
energy, experience, radiation, ticket and acorn on the player chip; charge, time, stun, shield,
flame, gold, ki, verse and the rest of the published ones on a card. The symbol is painted through
a mask so it takes the colour of the badge it sits in (`public/symbols/counters`, listed in
`glyphs/counterArt.ts`), requested by its absolute URL like the keyword symbols (BRD-47), and the
name is matched exactly, so a counter the game spells differently
is left alone rather than drawn as something else. A counter with no published symbol shows a plain
mark and its count, and every badge, symbol or not, names the counter and its count under the
pointer. On a card the chip is of the same family as the rest of the card's badges: a dark plate
with the number in white and the counter's colour on the rim and the symbol, the colour saying
something where the counter has one (a blue shield, an amber stun, a red flame) and the gold of
the other badges where it does not. The files are framed by `node scripts/ability-symbols.mjs counters
--write`, the same tool that frames the keyword symbols (BRD-47), which first widens each file's
viewBox to hold its whole drawing and then centres it on the ink it paints.

- Why: every counter but poison and energy showed the same sparkles, so experience, radiation,
  tickets and acorns were indistinguishable on the bar (user request, 16-nov-2026). The cards had
  the same problem, with shields and stuns drawn as a shield and a bolt of our own and everything
  else as a "+N": 21 more symbols came from the set for them, and the ones the set has none for
  (blood, quest, level and the long tail of the engine's 227 counter types) say their name under
  the pointer instead (17-nov-2026). The gold chip those counters sat on came from before the
  rework and clashed with the dark plates the board had grown into, so the chip follows the
  loyalty, defense and +1/+1 badges now, with the colour moved to the rim and the symbol. Poison, energy,
  the ticket and the acorn come from the Mana icon set; experience and radiation have no vector in
  it and come from mtg.wiki (`Exp.svg`, `Rad.svg`), whose radiation file carries its own yellow
  disc, dropped here so the trefoil can take the badge's colour. The absolute URL is there because the
  desktop build missed these files the same way it missed the keyword symbols (23-dec-2026).
- Guard: `src/game/PlayerInfoBar.counters.test.tsx` · `src/board/CardSlot.test.tsx` · `src/board/maskSymbolUrls.test.tsx`

### BRD-54 · A player's counters hang under the chip, with no box around them
The counters of a player are drawn beside the photo, the name and the life as their symbol and
their number in the counter's own colour (BRD-53), with no plate, border or background: the symbol
sits right against its number and the counters sit apart from one another, which is what tells one
from the next, and they read at the interface's small size so a number beside a symbol is
legible at a glance. A counter that changes lights its own symbol and number and sends out a
round halo; it never flashes a plate or a square ring, because the counter has no box for
either to belong to. They hang under the chip, on a line of their own under the photo,
the name and the life, and run sideways from the left edge, wrapping onto another line when there
are many: the width beside the photo belongs to the board, and the chip has the height to spare.

- Why: the counters ran along the top of the chip in one line, which on a rival's column pushed
  them clear of the photo and the name; the user asked for them to stack like the keyword badges of
  a card (BRD-52), bounded by the chip's own height, and for the boxes to go, since the colour and
  the spacing already separate them (16-nov-2026). The change animation kept drawing one: a glow
  the size of a box and a ring with a square corner around a badge that has neither, which on a
  live board read as a green rectangle floating beside the chip, and the counters were a size
  smaller than anything else on the chip (user report, 23-nov-2026).
  Stacking them in columns beside the life solved the height but spent
  width the board wanted, so they moved under the chip (user request, 23-nov-2026).
- Guard: `src/game/PlayerInfoBar.counters.test.tsx` · `src/game/PlayerInfoBar.css.test.ts`

### BRD-55 · The number on a badge stands level with its symbol
Every number the board writes inside a badge, a counter, a power and toughness, a damage mark, the
counters of a player chip and its clock, is written in the interface face, whose figures all stand
on the baseline and reach the same height, and is lifted onto the middle of its plate by the slack
its line box leaves above the digits (`--digit-shift-ui`, measured from the font at start-up and
again once the web fonts land). The display face of the board keeps the titles, the names and the
life total.

- Why: the badges were written in the display face, which draws its figures old style: a 3, a 4, a
  5, a 7 and a 9 hang below the baseline while a 6 and an 8 rise above the others, so "3" sat lower
  than "2" in the same chip and no two chips lined up, which the user saw on the +1/+1 counters
  first (17-nov-2026). Lining figures fix the dance between digits; the lift fixes the line box,
  which in both faces leaves more room above the digits than below (measured at 100 px: the
  interface face reports an ascent of 108 and a descent of 25 for an ink that reaches 71).
- Guard: `src/ui/digitShift.test.ts`

### BRD-56 · A board is not a card viewer
The cards of a seat never grow past a size of their own, whatever room the seat has: 180 px wide
for the player and 160 for an opponent with the classic card, 150 and 130 with the compact one. A
seat's card size comes from the height of its rows (BRD-25), so a board holding one land has
nothing pulling the size down and the card grows until it meets that cap; past it the row simply
keeps the space. A crowded board never reaches the cap and is left exactly as it was. The tool
that checks the board fills its rooms reads the cap from the solver instead of carrying its own
copy of the numbers.

- Why: with a single land on the table the card came out 280 px wide with the side panel open and
  260 without it, at 1920, which is larger than the preview the pointer opens and reads as a card
  viewer rather than a board (user request, 17-nov-2026). Measured on the four-player showcase, a
  full board draws its creatures at 162 px and its lands at 80, so nothing there moves.
- Guard: `src/board/layout/solveBoardLayout.test.ts`

### BRD-57 · The main area never holds a seat that is out
A player who has left or lost is never the board drawn at full size while anybody is still
playing. Their pill in the turn strip takes no click, their copy in the side panel is folded to its
head and takes none either, and neither does any other way of picking a seat. A seat that goes out
while it is in the main area hands it back at once: to the player's own board, or, when that board
is out too because the player lost or is watching, to the first seat still in the game. The seat a
spectator opens on is chosen the same way, so joining a game in progress never starts on a dead
board. When nobody is left in the game the home seat stays, because there is nothing else to show.

- Why: the spectator's home seat was the last in turn order whatever its state, so watching a game
  where that player had already lost opened on their empty board (user report, 2026-11-22). The
  fallback had the same hole from the other side: a chosen seat that died fell back to the home
  seat without asking whether the home seat was still playing.
- Guard: `src/board/spotlight.test.ts` · `src/board/SpotlightBoard.test.tsx`

### BRD-58 · A seat in a game carries no rank
The chip of a player in a game shows who they are and what they hold, never how the server rates
them: no rank badge beside the name, no emblem on the photo and no rating anywhere on it. The
ranking lives in the lobby, in the ranking screen and in a player's profile, which is where
somebody goes to look it up.

- Why: the rank was the widest thing on the chip ("BRONCE I (1052)" beside a four-letter name) and
  said nothing about the game being played; the user asked for it off the chip (23-nov-2026).
- Guard: `src/game/PlayerInfoBar.test.tsx`

### BRD-59 · A commander on the battlefield wears the Commander symbol
The server marks a commander with a card icon that carries no text of its own, only the hint
`Card is commander`. That card draws the Commander symbol (BRD-45) in a coin of its own, on the
left of the row the keyword coins start on: the same size as one of those coins, ringed in the
symbol's own gold, with the symbol filling it as a keyword's art fills its coin. The coin never
rides under the badge that owns the card's top-left corner. It is never abbreviated from its hint.

- Why: the generic fallback turns an icon with no text into the initials of its hint, so a
  commander wore a badge reading "CI" (user report, 23-nov-2026). The symbol is the one the rest of
  the client already uses for a commander, in the command zone and with the hand. Drawn flat in the
  corner it was hard to pick out on a busy board, so it went into a bubble (user request,
  23-nov-2026). That first bubble was wider than a keyword coin yet its symbol filled barely half
  of it, inside a pale ring: it read as an empty circle rather than as a mark, and the card's marks
  did not line up (user report, 23-nov-2026). A card already has a vocabulary for a round mark, the
  keyword coin, so the commander wears one of those.
- Guard: `src/board/CardIcons.test.tsx`, `src/board/CardSlot.css.test.ts`

### BRD-60 · A band draws no box
The bands a board lays its cards in, the creatures row, the lands, the other permanents and the
planeswalker zone, draw no background, border, tint or halo, empty or full. The cards rest on the
mat; the only line the board draws between them is the thin fading rule between the creatures and
the other permanents.

- Why: BRD-32 had already taken the frame off the planeswalker zone in the Arena layout, but the
  box survived in the shared rules and in the other layouts, and an empty band left a soft ellipse
  behind it. On a real table they read as faint rectangles around the groups, which is the layout's
  scaffolding showing through (user report, 23-nov-2026).
- Guard: `src/board/BoardZone.css.test.ts`

### BRD-61 · A permanent says on the table which mode it was given
A permanent that chose a mode as it entered carries that mode's name as a badge on the card, beside
its other designations (BRD-52), with the full line in its tooltip. The engine writes the choice
into the card's text as an info line ("Chosen mode: Mardu"), so until now it could only be read by
opening the card.

- Why: a modal enchantment on the table gave no sign of which half of it was live, and the player
  had to right-click every one of them to tell (user report, 23-nov-2026).
- Guard: `src/board/designations.test.ts` · `src/board/CardSlot.test.tsx`


### BRD-62 · The phase ladder sits inline beside the turn counter in the top strip
The turn's steps are a single horizontal row of ten icons beside the turn counter at the left of the
top control strip (BRD-11), and nowhere else: there is no text phase strip and no second ladder above
the action button. All ten steps sit inline in one row: upkeep, draw, the first main phase, the five
combat steps (begin, attackers, blockers, damage, end) grouped together in an inline combat pill so
nothing drops down over the opponent's hand, the second main phase and the end step; the two main
phases are the biggest and carry distinct I / II diamond glyphs, with a progress rail behind the row
filling up to the current step. Cleanup lights the end step icon. The step being played is lit in the
active player's seat colour and briefly swells when it changes, the steps already played are dimmed,
and a step the ladder does not show (untap) lights nothing; both combat damage steps light the damage
icon. The row always speaks about the turn being played: a click on a step toggles its stop for that
turn (on an opponent's turn, the opponent-turn stop), and a right click (or a touch long-press)
toggles the other turn's stop. Each icon shows both turns at once: an aligned notch under it when the
turn shown stops there, and a corner dot in the other seat's colour when the other turn does. A step
with no stop (attackers, blockers, damage) lights up as a non-interactive indicator (`is-static`) and
takes no click, and a spectator, who has no stops, sees the row but cannot change it. Each icon is
drawn optically centred in its slot, the nudge living in the drawing and not in the row, so an icon
is centred wherever it is used, and the progress rail runs from the first icon's centre to the last
one's. The rail passes behind the icons and never across them: each icon is drawn over a halo of
itself in the colour of the plate it stands on, so the line is covered exactly where the drawing is,
and whatever dims a step, being already played or not clickable, dims its mark and not that plate.
The icons carry
no text code: hovering or focusing a step opens an instant styled tooltip below the ladder with the
step's name, both turns' stops and a stop/smart-stop hint, and the accessible name carries the same
information. The stops are the one `phaseStops` setting (SET-11).

- Why: the user asked for the phase selector to be MTG Arena's SVG icon ladder with no text strip
  (24-nov-2026), moved it beside the turn counter in the top strip, and then asked for all steps
  including combat to run inline in one row so no combat flyout covers the opponent's hand below it
  (same day). Arena's row edits the stops of the turn on screen, so the right click keeps the other
  turn one gesture away. The icons were drawn wherever each shape fell inside its 24x24 box, so
  the flag sat 1.5 units left of its slot and the crescent 1.1 right of it and the rail ran 3 px
  past both ends of the row: the user asked for the dial to be squared up (12-dec-2026). The rail
  was drawn over the icons, a blue line straight through the middle of every drawing, and the user
  asked for it not to show over them (12-dec-2026).
- Guard: `src/game/ladderSteps.test.ts` · `src/game/PhaseLadder.test.tsx` · `src/game/PhaseLadder.css.test.ts` · `src/dev/galleryFixtures.test.ts` · `e2e/phase-stops.spec.ts`

### BRD-63 · Damage is read on the creature's own toughness, in red
Damage marked on a creature is not a badge of its own: the power and toughness badge shows what the
creature has left, the toughness dropping by the damage on it and painted red (never below zero, so
an indestructible creature holding lethal damage reads "5/0"). The badge is shown while damage is
marked even when the player chose to see power and toughness only when it changes, or not at all,
because marked damage is state the player has to see; the badge's tooltip carries the printed
numbers and the exact damage. Damage clears when the turn does, and with it the red.

- Why: a red "4" badge under a 5/2 read as a number without a unit, and the player asked what it was;
  it was the damage the server marks on the permanent (`PermanentView.damage`), on a creature that
  survived it because it was indestructible. MTG Arena writes the same thing on the creature's own
  toughness, which is where a player looks to know whether it dies (user request, 25-nov-2026).
- Guard: `src/board/CardSlot.test.tsx`

### BRD-64 · A token says on the table that it is a token
A token on the battlefield carries a small tag with the word the hover preview uses, in the middle,
under the printed name (over the name plate on a compact tile) and clear of the counters and the power
and toughness. On a small card, as on a phone, the tag loses the air around its letters and goes up to
the card's edge before it is cut or dropped. It is drawn face up in both card renderings and at every
card size, because at board size a token's type line ("Token Creature — Goblin") cannot be read, and a player has to know a token
from a real card: a token leaves the game when it changes zone and cannot be returned to a hand. A
token that is a copy of a card is a token like any other and carries the tag, here and in the hover
preview. A real card that is a copy (a Clone) is not a token, whatever it copies, and carries none. The
dialog that shares out an amount (CMB-8) draws its cards too small for the tag and says it in words, so
two rows with one name can be told apart.

- Why: the player saw the tag in the hover preview and asked why the table did not show it
  (25-nov-2026). The slot under the card was free, since damage moved onto the toughness. The first
  version left out every permanent marked as a copy, and the engine marks so each token made from a
  card, so a token copy of Hare Apparent looked like the real one: the player returned it to hand with
  Cloudstone Curio and it was gone (play report, 2027-01-01). Only `isToken` tells the two apart.
- Guard: `src/board/CardSlot.test.tsx` · `src/board/FloatingCardPreview.test.tsx` · `src/game/feedbackModes/AmountSplitBody.test.tsx` · `src/board/gameTransitionEngine.resolve.test.ts` · `src/board/badgeLayout.test.ts` · `e2e/token-tag.spec.ts`

### BRD-65 · A seat out of the game says why on every board, not only in the panel
Wherever a seat that is out of the game is drawn, it says which of the three things happened: a skull
and "has died" for a loss (0 life, poison, an effect), a white flag and "has conceded" for a
concession, and a door and "has left the game" for a player who quit the match or ran out of time.
That covers the panel's folded head (BRD-30), the strip an Arena column folds to, and the overlay
over a seat the player reopens. The reason is read once, from the game log, because the game view
only says `hasLeft`; without a log line, 0 life reads as a death and anything else as leaving. The
line under the overlay's title stays as it was, since it describes the state and not the reason.

- Why: the panel learned the three reasons in #81 and the other boards kept a two-way guess, so the
  same seat said "has been defeated" in the Arena strip and "has conceded" in the panel at the same
  time, and a player who conceded with life left was shown as having walked out (request of
  2026-11-25).
- Guard: `src/board/defeatedSeats.test.tsx`

### BRD-66 · A look or a reveal that asks nothing of the player is a notice in the corner
When the engine reveals cards or lets the player look at them (`GameView.revealed` / `lookedAt`)
and none of those cards can be played or targeted from there, the client shows a notice in the
top-left corner of the table instead of the full viewer (BRD-24): the window's title, the cards as
small thumbnails that preview on hover, a close button and a `View` button that opens the full
viewer. The notice goes away by itself after `REVEAL_TOAST_MS` (8 s), a thin bar under it counting
down; pointing at it, focusing it or previewing one of its cards holds it until the pointer or the
focus leaves. A notice that went away or was closed does not come back while the same cards stay in
the view (the same rule as closing the viewer). A window with a card the player can play or target,
and every companion window, still opens the full viewer, since it is a place to act; the viewer the
player opened from `View` stays until closed.

- Why: casting Kodama's Reach revealed the two lands and the full viewer opened in the middle of
  the board and latched there, on top of the "put one onto the battlefield" pick and the board
  after it; a player who did not know why it was open thought the game had broken (play report,
  2026-11-25). MTG Arena shows a reveal as a passing notice in the corner.
- Guard: `src/game/InfoWindows.test.tsx` · `e2e/info-windows.spec.ts` · `e2e/kodamas-reach.spec.ts`

### BRD-67 · A seat is solved before the paint that shows its new contents
When a seat's contents change, the layout is solved and written before the browser paints that
change, in a microtask after the commit that registered it, so every seat of that render is counted
in the one solve. The engine still watches sizes with its observer and still coalesces those into
one animation frame (BRD-25); what does not wait for a frame is the solve a new set of cards asks
for. Until it is written the seat's cards are laid out at the card size the previous contents were
given, and a pile is the worst of it: every card's overlap is a share of that stale size, so the
error adds along the pile and its tail is drawn far outside the band, which clips it.

- Why: the other half of the sliced-lands report of BRD-66. Measured in the gallery on
  `frame:mass-tokens` reached from another board, six runs each way: solving on the next frame drew
  45 of the 51-card pile outside their band every run, the furthest 5839 px out; solving before the
  paint, none in any run. A window with no frames to spare (hidden or covered, where
  `requestAnimationFrame` nearly stops) holds that first frame on screen, which is how a player
  comes to screenshot a board with a card cut down the middle. Solving inside the commit instead of
  after it was tried first and broke the settle sweep: it solves the board once per seat and writes
  sizes the next seat changes.
- Guard: `src/board/layout/BoardLayoutProvider.test.tsx`

### BRD-68 · A card's margins are layout, never an animation
No card slot animates `margin`, on the battlefield or in a pile. A slot's margins are the layout's
own numbers, computed from `--card-w` (the pile's overlap, the footprint a tilted tapped card gives
back), so the browser must apply them in the same frame the card size changes. Animated, the row is
drawn at the previous card size for the length of the transition, and in a pile each card's error
adds to the one before it: the tail leaves the band, which clips it, and the player sees a card
sliced by a straight edge. What a card does animate is unchanged: its transform, its lift, its
shadow, its ring, its opacity, and `left`, which is what fans a pile open on hover without touching
its footprint (BRD-20).

- Why: reported as "las tierras que estaban cortadas" over a screenshot of a board whose lands ended
  in a card cut down the middle (2026-11-25). Measured in the gallery on `frame:mass-tokens` reached
  from another board: with the margin animated the 51-card pile hung 19 px outside its band for
  about 120 ms at 60 fps, and a slot's `margin-left` computed to `-120px`, the card size before the
  change, while the slot itself was already 46 px wide. With no frames to spare (the same
  measurement in a hidden window, where `requestAnimationFrame` falls to about 1 Hz) the transition
  threw the pile's tail 3659 px out and held it there for over a second. A slot's width and its
  margins then answer to two card sizes at once; with no animation they always answer to the same
  one, so the pile's footprint is right in whatever frame it is drawn.
- Guard: `src/board/CardSlot.css.test.ts`

### BRD-69 · A card the game hides is not named by the client, whoever owns it
What the player may know about a face-down card is decided by this client, not by what the server
sends. The engine hands the owner or controller the real name of their own face-down card wherever
it is, exile included, labelled with how it got there ("Morph: Den Protector", "Face Down:
Lightning Bolt"). The client reveals it only for the labels that come with a permission to look:
a face-down permanent you control (`Morph`, `Manifest`, `Disguise`, `Cloak`) and a card you
foretold. Under the engine's generic label, `Face Down`, the card is drawn, previewed, inspected
and read aloud as what it is on the table: a card that is face down. Known gap: the
`data-card-name` attribute the board and the tests look cards up by still carries the name the
server sent.

- Why: an opponent exiled one of the player's cards face down and hovering it showed which card it
  was ("me han exiliado una carta boca abajo pero el hover sí funcionaba y era yo capaz de ver qué
  carta era", 27-nov-2026). `ExileView` builds every card with
  `CardUtil.canShowAsControlled(card, viewer)`, which is true for the owner, so `CardView` fills
  the visible name with `getCardNameForGUI` and the real name arrives; the desktop client shows it
  too. Nothing in the view says whether the player may look, so the label is all the client has to
  go on, and under the generic one the answer is no. A rare effect that does let its owner look at
  a card exiled face down will be hidden by this too, which is the side to err on.
- Guard: `src/cards/cardImages.test.ts`

### BRD-70 · What you can do with a card is marked outside it, one state at a time
Inside a card belongs to the card: the keyword auras draw their rings and glows inwards, in the
colour of the ability (`KeywordAura.css`). So what the player can do with it is marked outside: the
card's own edge ring takes the colour of its state and a short glow sits around it, close enough
that the bands that clip (the ones that scroll sideways, BRD-76) keep it whole. Those bands reserve the room for
it in their padding.

A card carries one state at a time, decided in `CardSlot` and not by the order of the stylesheet:
the answer you have already given (`chosen`, red), then the question on screen (`target`, gold),
then what the card under the pointer would tap (`pays`, white, MNA-15), then what you could cast or
activate (`playable`, green). Red on a card is not an error, it is
committed: the attacker and the blocker wear it too, and damage is a flash of brightness, never
this ring. A required choice adds a second ring just outside the first, fading in and out; an
optional one does not move.

A seat you can aim at is marked on its photo, which is the one solid thing a chip has. Nothing
else on the board changes while a question is open: what is not a legal answer keeps its own light
and simply carries no ring.

- Why: the player asked for the whole thing to be redone, and the three faults behind it were
  measured. The green of a playable card was a `box-shadow` spilling 14 px, which every band cuts
  (`overflow-y: hidden`) and which reaches the neighbours of the hand's fan. Each state wrote the
  whole shadow, so a card in two states took the colour of whichever rule sat lower in the file.
  And an inner ring, which is what this rule first proposed, is exactly what an aura draws:
  hexproof is `--ok` and lifelink is `--gold`, the very colours of playable and target
  (27-nov-2026).
- Guard: `src/board/cardState.css.test.ts` · `src/board/CardSlot.test.tsx` · `src/board/OpponentZone.test.tsx`

### BRD-71 · The main board can follow the turn
With the side panel on (BRD-6), a setting under its switch makes every new turn bring the active
player's board to the main area, as if the player had clicked that seat's copy. It is off until
asked for. What it changes is the same choice a click makes, so a board picked during the turn
stands until the next one, and a seat out of the game is never followed. With the setting off
nothing moves on its own: the board stays where the player left it, which is how it worked before.

- Why: at a full table the player was clicking the copy of whoever was playing, turn after turn,
  and asked for the client to do it (28-nov-2026). It is a setting and not the default because the
  other half of the time what you want is to watch one board while the turn goes round, which is
  what the panel is for.
- Guard: `src/board/spotlight.test.ts`

### BRD-72 · Every seat is drawn on the mat that player chose
The mat is the surface of one board, not a backdrop for the window: each seat is drawn on the
mat its own player chose, and the table around the seats keeps its own neutral surface under
them all. My mat follows my board wherever it is drawn, the main area, a column of the Arena row
and my copy in the side panel (BRD-6) alike, and so does every other seat's.

A player declares a mat the way they declare a sleeve, in the same token of `userIdStr`
(`nxs1;slv=nebula;mat=ember`, APR-6), so it reaches the table on connecting, on sitting down and
on changing mat mid-game. A seat that declares nothing is drawn in that seat's own colour
(`seatColor.ts`), at the weight of a felt: quieter than any declared mat, because "I do not know
their mat" must not read louder than "this is their mat", and never a gap, a wait or a spinner.
So is a seat that declares a mat this client cannot draw, an id from a newer catalogue or a
`custom` image among them: a custom mat is an image only its owner holds, it is never sent
anywhere, and it is never shown to anyone else. The `identity` mat takes the colours of the
commanders of the seat it is drawn in, not those of whoever is looking.

A mat is a surface and not a lighting: it gives a tint, an accent and at most one texture, and a
single geometry anchored to the seat's near edge draws all of them. That is what lets one mat
read the same on a board 1600 px wide, a rival's column of 370 and a copy of 165 in the panel,
and it is the geometry the swatches in Settings show.

- Why: with the side panel on, the player's own mat was spread over the whole table, under
  everyone's boards, because there was one layer at board size (user request, 2026-12-12). The
  nine mats of the catalogue were gradients calibrated for a full 16:9 table with `inset: -15%`;
  cropped to a seat they came out as a blob stuck to one edge with the rest black, and tides'
  rings read as a target in the corner, so moving the layer meant redrawing them.
- Guard: `src/appearance/ZonePlaymat.test.tsx` · `src/appearance/appearanceToken.test.ts` · `src/game/GameScreen.test.tsx`

### BRD-73 · The side panel runs to the bottom of the board
With the side panel on (BRD-6), the panel reserves no room for the action dock at its bottom: its
copies use the panel's whole height, down to the board's bottom edge, with only the panel's own
padding below the last one. The dock is anchored to the bottom-right corner of the board and the
panel to its left edge, so the two never meet at any panel width (BRD-13) or board size.

- Why: the panel reserved the dock's height as bottom padding, from when the dock could sit over
  the last copy. Since the panel moved to the left edge that reserve covers nothing: it only cut
  the panel short, leaving a dead band of 83 px under the copies at every size (user report,
  12-dec-2026). Measured over 1024x700 to 2560x1440 at 15%, 22% and 35%, the horizontal gap
  between the panel's inner edge and the dock is never below 395 px.
- Guard: `e2e/spotlight.spec.ts`

### BRD-74 · A light travels the edge of the mat of whoever is playing
The seat whose turn it is carries a gold hairline around the whole edge of its mat, and a brighter
light of that same gold that travels that edge without stopping, told apart by how lit it is and
never by its colour. The line is drawn whole and not cut against the box it is painted on, so it is
one width the whole way round, its corners following the ones it frames; in the panel the head of
that seat carries no gold of its own. In the main area the seat is rounded while it has the turn or
priority, by one radius for both, so its corners keep their shape as priority comes and goes; a seat
with neither frame keeps its mat square. A seat there with both draws the gold line alone, and the
dot of its pill in the turn order strip says that it holds priority too. It is drawn inside the
seat, so wherever that seat is drawn, the main area or a copy in the side panel (BRD-6), it carries
the light with it, and a seat that is out of the game (BRD-30) never does. In the panel the frame
goes round the copy's whole cell, the life and the name included, and follows its corners, so the
seat that is playing is ringed as one piece; a copy draws the line wider than the main area does, so
the same edge reads on a cell a third of the size. The frame is over its own cell and nothing else:
a card of the own hand that passes over the panel (HND-2) covers it. Gold now says whose turn it is, so the frame that
marks who holds priority is blue, the colour the turn order ring has used for priority since BRD-37.
With the effects off (FX-1) or when the system asks for reduced motion (FX-2) nothing travels and
the hairline alone stays lit, which is the same news; the loop divides by the animation speed (FX-3)
like every other.

- Why: whose turn it is was only written in the strip, at the top of the screen, while the player
  is reading the mats; the user asked for a yellow animation running along the border of the active
  player's table (12-dec-2026). It is painted over the mat and not around it because the seat clips
  what it draws, so an outer glow would be cut by the seat next to it. The frame started under the copy's
  head, which left the gold open across the life and the name, and the cell read as unfinished
  (user report, 12-dec-2026); the priority frame was gold too, so two golds meant two things. Half
  the stroke fell outside the drawing, which clipped it, and the rounded corners came out cut flat;
  the line was the amber token at half strength next to the pale gold of the light, and the active
  head tinted two of its borders in a third gold, so the user read the frame as two yellows
  (12-dec-2026). The rule already asked for matching corners, but only the panel gave the line its
  radius: in the main area the line was square, the seat was rounded only while it held priority, and
  its corners cut the gold off and left the blue frame showing there (user report, 28-dec-2026). With
  the radius matched the blue line still came through as a fringe round the curve on ordinary
  screens, so the two are no longer drawn one over the other. The guard measured the straight edges
  and never the corners. In the panel the cell was no stacking context, so the frame's own layer
  (z 25) competed with the hand's (z 20) and its right side was drawn across a hand card from top to
  bottom (user report with a screenshot, 1-jan-2027).
- Guard: `src/board/TurnSweep.css.test.ts` · `src/board/BoardZone.css.test.ts` · `e2e/spotlight.spec.ts` · `e2e/hand-panel.spec.ts`

### BRD-75 · The turn recap is read and closed over the board's chrome
The recap of the turn that has just been played (SET-2) is drawn at the top of the board, which is
where the board paints its own top strip: the turn, the phases, the turn order and the controls.
The recap is painted over that strip, so the strip never covers what the recap says and its close
button answers its own click. It stays under what is deliberately in front of the board: the stack
when it is tall (z 38), the combat arrows (TGT-10, z 39), and the strip itself while a menu of its
own is open (DLG-15), which rises over everything.

- Why: the recap was drawn at z-index 28 and the board's top strip at 30, so the strip was painted
  over the notice and swallowed the click on its close button. The turn order ring reached the
  button once it grew to the height of the strip's other pills (BRD-11): measured on the fake
  server, the ring went from 10..38 px to 6..42 px, the button at 19..43 px stopped answering and
  `elementFromPoint` on its middle returned the ring (12-dec-2026). The same mistake was corrected
  once before for the combat arrows, drawn at that same 28 under the strip and lifted over the
  board's chrome (TGT-10), so the layer is not a number picked by eye.
- Guard: `src/game/TurnRecapStrip.css.test.ts` · `e2e/game-assist.spec.ts`

### BRD-76 · A band clips only the cards that do not fit it
A card's shadow reaches further than the padding of its band, so a band whose cards fit lets it
through, and so does its row: the shadow fades out over the mat instead of ending in a straight
line. The band that clips is the one whose cards do not fit. If the width is short it scrolls
sideways (BRD-27); if the row is shorter than a card at the floor size, it keeps the cards off the
row beside it. The layout decides which is which when it sizes the row (BRD-25). A seat still clips
at its own edge, which is where its mat ends.

- Why: every band clipped, whether or not it had anything to hide, and a card's shadow (12 px to the
  sides, 16 below) was cut by a padding of 8 and 6 px in nearly every band of every seat (user
  report, 2026-12-23). Opening every band that does not scroll was not enough: at 1366x600 the
  creatures do not fit the height of their row, and they would have been drawn over the lands.
- Guard: `src/board/layout/solveRow.test.ts` · `e2e/band-clip.spec.ts`

### BRD-77 · A revealed top card is seen wherever its library is drawn
While the server reveals the top card of a player's library to everyone (`PlayerView.topCard`:
Oracle of Mul Daya, Courser of Kruphix), that card is drawn face up in every form the library takes,
for any seat and for a spectator too, with a gold edge and the revealed mark, so it does not read as
one more graveyard. As a pile (BRD-12, BRD-32, BRD-36) it is the top of the pile; in an opponent's
mirrored column it is the one card that is not turned round, because it is there to be read. As a
chip (a shrunk seat, BRD-3, and an opponent at phone width) the card itself takes the place of the
book, and with three opponents at phone width (BRD-36) it is the card alone, without the count.
The compact spectator view of a phone, which draws no cards, writes the card's name beside the
library's count. The one place too small to read it is a side panel copy at phone width, whose piles are
a few pixels wide: there the card is seen once the board is in the main area.

Pointing at it previews the card at full size and a click or a tap opens the library's viewer, with
that card at its top. It follows the view: another top card replaces it, and with no `topCard` the
back (or the book) returns at once. Only `topCard` is drawn this way. The private look of
`LookAtTopCardOfLibraryAnyTimeEffect` is the player's own (`game/topCardPeek.ts`) and is never drawn
on another seat.

- Why: the XMage desktop client opens a window with the card, "X's top library card", so nobody
  misses it. Here it was a half card upside down, the size and look of the graveyard beside it; on a
  shrunk seat it was a 10 px icon whose name needed a hover; and on a phone it was nowhere, because
  the rule that hides an empty mana pool in a narrow column hides the whole bar, chips included
  (checked on 15 layouts, 2026-12-28).
- Guard: `src/game/ResourceBar.test.tsx` · `src/game/MobileSpectator.test.tsx` · `e2e/revealed-top-card.spec.ts`

### BRD-78 · Emblems and mechanics are plaques at the left edge of their player's board
What a player has beyond their cards is a column of small plaques at the left edge of that player's
own board, from their chip down to their piles: planeswalker emblems, the Ring, speed, the city's blessing, the
monarch, the initiative, the dungeon and any other designation. Day and night and the current plane
belong to the table, so they are drawn once, on the seat of whoever is looking (for a spectator, on
the seat drawn at the bottom). The column is there only while it has something in it; a board with
no plaques keeps the whole width for its cards, and one with plaques keeps them clear of the column.
None of this is drawn anywhere else: not as a badge on the chip, which keeps counters and curses,
not as a card in the command zone, which keeps commanders and companions, and not in a panel.

The shape says what it is. A shield is a planeswalker's emblem or the Ring; everything else is a
rectangle. Its picture is always the art of its own token or card (CRD-19), day and night included, each with its
side of the token. Only while that art loads, or when there is none, does it show an icon, which
never leaves the frame. A number appears only where there is something to count: the level of the Ring,
the speed (no number while the client has not been told it), and `×N` on equal emblems, which share
one plaque. When the column has no room for all of them, the last place says `+N` and opens the
whole list. The plane is the first of the column: its planar die is rolled with a click on it, which
the list does not offer, so it must not be one of those left in the `+N`. A plaque the prompt can pick
is lit and is picked with a click, like a card.

- Why: each of these looked different and only some had a number: square badges on the chip, whole
  cards in the bottom row for emblems, a tab for the rest. Emblems took the room of cards nobody can
  play. The user asked for MTG Arena's arrangement, the left edge and each player's in their own
  half, and for the mechanics tab to go (2026-12-28). The plane was near the end of the column, and a
  full one hid it with no way to roll the die; the user asked for it first (2026-12-30).
- Guard: `src/board/plaques.test.ts` · `src/board/PlaqueColumn.test.tsx` · `src/board/BoardZone.arenaOwn.test.tsx` · `src/board/CommandZone.test.tsx` · `src/game/PlayerInfoBar.test.tsx` · `src/game/GameScreen.test.tsx` · `src/board/gameLogFx.wiring.test.ts` · `e2e/plaques.spec.ts` · `e2e/mechanics.spec.ts`

### BRD-79 · Every plaque is read the same way
Pointing at a plaque, or reaching it with the keyboard, opens its detail beside it: its name,
its level or count, whose it is and what it does. The Ring lists its four levels with the current one marked, and
its bearer; a dungeon draws its map with the current room. A click, a tap or a right click keeps the
detail open until a click outside, another click on the plaque or Escape. It is drawn at its normal
size whatever the scale of the board under it, inside the window, and never under the chip or the
stack. In a side panel copy (BRD-39) the column has the scale of the copy, and a click on a plaque
reads it: it does not bring that board to the main area.
The name an animation shows for a plaque (a dungeon entered, its next room) floats beside it, whole.

- Why: a badge showed the card, an emblem opened the card preview, and the dungeon map was two clicks
  away in a tab. The user asked for the map on hover or right click of its own plaque (2026-12-28).
- Guard: `src/board/PlaqueColumn.test.tsx` · `src/board/feedbackFx.test.ts` · `e2e/plaques.spec.ts` · `e2e/mechanics.spec.ts`

### BRD-80 · On a phone the plaques are a row over the own chip and one by each photo
At phone width (600 px or less) there is no column. The own plaques are a row over the own chip, and
each opponent has a single plaque beside their photo, or under it when several opponents share the
width: the one they have, or a count when there are several, which opens the list. The own row
holds four and ends in `+N` like the column. The touch area of each is at least 44 px. A board narrowed to its
status row shows them the same way.

- Why: a column would take a fifth of a 390 px screen from cards that are already at their minimum.
- Guard: `src/board/PlaqueColumn.test.tsx` · `e2e/plaques.spec.ts`

### BRD-81 · A battle and a Room lie down, as they are printed
Their image comes standing up like every other card's, with the text running up the side. On the
battlefield, in the hover preview and in the inspector the card lies down, turned a quarter to the
right, so its name, art and rules read straight. On the battlefield the slot itself lies down: it is
as wide as a card is tall and keeps the height of a standing card in the row, so no other card
moves up or down for it. The badges are not turned: the defense reads upright, and its plate covers the
one the card prints, on the board and in the preview. Tapped, the card turns another quarter and
stands up. In the inspector it is drawn at the size of any other card. An aura attached to it peeks
from its right edge, as with any host.

A compact tile and a rendered card already read straight, so they do not lie down, and neither does a
face-down card or the back of a battle, which is a card of its own. In the hand, on the stack and in
the piles the card stands as the others do, and its preview reads straight. Identical tokens in a pile
(BRD-20) stand too, so the pile keeps its edges.

- Why: a battle and a Room had to be read with the head on one side, on the board and in the preview
  that is there to read them, and the preview showed the defense twice. The user chose to lie them
  down (28-dec-2026).
- Guard: `src/cards/sidewaysCard.test.ts` · `src/board/layout/itemModel.test.ts` · `src/board/FloatingCardPreview.test.tsx` · `e2e/sideways-cards.spec.ts`

### BRD-82 · A card says the number its condition counts
A card whose text depends on a count (lands you control, devotion to red, card types in your graveyard)
carries that count on a small gold plate, and the plate says what it is under the pointer: "Lands you
control: 4". The number is the one the engine calculates and sends with the card as a hint; the client
counts nothing, and a number printed in the rules text is never taken for one.

The plate stands on the right edge, over the power and toughness, the loyalty or the defense, drawn as
a badge or only printed, and in the corner itself on a card with none. In hand it goes under the name,
on the left, because the foot of the card is off the screen and its neighbour covers the right side. It
touches no other mark of the card, upright or tapped, in the three card styles. The keyword column
(BRD-52) ends above it, with badges as small as the ones the card has need. A card too short for both
gives the number up, and the preview still says it.

- One plate per card: with several counts it draws the first the engine sends, and the tooltip lists all.
- A zero is drawn, dimmed: that nothing counts yet is what the player has to know.
- What the table already shows with a mark of its own is left out: the class level and the speed.
- Only public numbers are drawn, the same for the whole table. What a card counts in a hand or a
  sideboard is on no plate: the player who controls the card reads it in the preview (CRD-22).
- A face-down card says no number.

- Why: "Can't attack" on Topiary Stomper did not say how many lands were missing, and the count was only
  in the text of the hover preview. The user asked for the number on the card, as MTG Arena shows it, and
  chose the place over the power and toughness from three mockups (28-dec-2026). Arena uses the opposite
  corner, which here belongs to the counters. The plate is part of the table, so the user asked for
  public numbers only (30-dec-2026): the player who controls the card still had the private ones there.
- Guard: `src/board/hintValues.test.ts` · `src/board/useHintRoom.test.ts` · `src/board/CardSlot.test.tsx` · `src/game/hiddenHandHints.test.tsx` · `e2e/card-values.spec.ts`

### BRD-83 · A Room shows which of its doors are open
Where the Room lies down as it is printed (BRD-81), on the battlefield and in its preview, the half of a
locked door is darkened under a lock, which stays clear of its name and of the cost that opens it. An
open door is drawn as printed, so a Room with both open has no mark. A compact tile and a rendered card
show one half or none, so they carry a badge with a lock for each door, open or closed, that says it in
words under the pointer. A rival's Room says the same. In the hand and in the piles a Room has no doors
to tell. A Room has one face: no sun or moon, and nothing to turn over with Shift or F.

- Why: a Room looked the same with one door open or two. The badge there was waited for a line of the
  chat and matched it by name, but the server writes the line before the Room has the name of the door it
  opens, so it never came out in a game (28-dec-2026). The doors are read from the view: the ability that
  unlocks a half is in the rules only while it is locked, and both names are joined only when both are open.
- Guard: `src/game/rooms.test.ts` · `src/board/CardSlot.test.tsx` · `src/board/CardInspector.test.tsx` · `e2e/sideways-cards.spec.ts`

### BRD-84 · A phased-out permanent stays in its place, out of play
A permanent that phases out stays where it stood, on its controller's side and on a rival's, faded under
a blue ripple with a ghost on it that says "Phased out" and what that means under the pointer. Its
attachments, and the cards under a mutated one, fade with it. It has no summoning sickness and no keyword
aura, and a phased-out copy never stands in the pile of the ones that are in play. It still opens its
preview and its inspector. Phasing out and in is a fade in the same place.

- Why: the card vanished, as in the desktop client, and the player had to remember that it was coming back
  and with what on it (28-dec-2026). MTG Arena keeps it on the battlefield under a ripple and says that it
  is phased out.
- Guard: `src/board/BoardZone.phased.test.tsx` · `src/board/bandWeights.test.ts` · `src/board/stackGroups.test.ts` · `src/board/gameTransitionEngine.resolve.test.ts` · `e2e/card-shapes.spec.ts`

### BRD-85 · A mutated pile taps whole
When a mutated permanent taps, every card of its pile turns with it, a quarter turn or tilted as the
setting says, and each one keeps showing the same edge behind the top card. The row gives the pile the
room of a tapped card plus those edges, so it never lies over its neighbour, on either side of the table.
An attachment stays upright behind it, as behind any tapped card (BRD-88).

- Why: only the top card turned, so the pile was a cross drawn over the next card (28-dec-2026).
- Guard: `src/board/layout/itemModel.test.ts` · `src/board/BoardZone.battlefield.test.tsx` · `e2e/board-item-model.spec.ts` · `e2e/card-shapes.spec.ts`

### BRD-86 · Only a card that can turn over in play is marked as having another face
A permanent that can transform or convert carries two arrows in a circle, gold on its front and violet on
its back, that name the face under the pointer. On a card shown whole they stand under the name, on a
drawn card at its foot and on a compact tile over its plate, so they never cover the name. In play nothing
else carries them: not a copy, which has one face, nor a modal card, which stays on the face it was cast
with, a Room or a flip card. Out of play every card with two faces does, since either may be cast.

- Why: the mark was a sun or a moon over the name, on a copy and on the land of a modal card too: the
  server sends the name of the printed card in `alternateName` (`PermanentView`), and the client took it for
  a face. The user took it for a bug (30-dec-2026). The sun and the moon are the plaque of the day and
  night (BRD-78), and most cards that transform have nothing to do with it. `transformable` is also true on
  a modal card with two permanents (`ModalDoubleFacedCard.isTransformable`), so what tells them apart is the
  text of the two faces: transform, convert, daybound, nightbound or craft.
- Guard: `src/board/cardFaces.test.ts` · `src/board/CardSlot.test.tsx` · `e2e/card-shapes.spec.ts`

### BRD-87 · The clock of a creature that just arrived never covers its name
The summoning sickness clock stands on the left under the name of a card shown whole, with the mark of
BRD-86 below it. On a drawn card both stand side by side at the foot, across from the power, and the rules
text keeps clear of them. A compact tile has its name at the bottom, so its clock stays at the top.

- Why: the clock sat on the corner where the name starts, so a creature that had just arrived read "ver of
  Secrets" (30-dec-2026), and with the mana pill in that corner it moved to the middle of the name.
- Guard: `e2e/card-marks.spec.ts`

### BRD-88 · A tapped card with attachments has the room of a tapped card
When a permanent that carries auras or equipment taps, the row gives it the width of a tapped card plus
the strips of its attachments (BRD-41). The attachments stay upright behind it and move out with its edge,
so each one peeks as much as before and nothing lies over the next card, on either side of the table and in
a full row, where every card shrinks to fit. A compact tile gets narrower when it taps, so there the
upright attachment sets the width.

- Why: the row kept the width of the upright card, so a tapped creature with one aura lay 29 px over its
  neighbour (30-dec-2026). BRD-28 had that width written down only because it was what the CSS drew.
- Guard: `src/board/layout/itemModel.test.ts` · `e2e/board-item-model.spec.ts`

### BRD-89 · A face-down permanent says how it is face down once
A permanent that is face down says how it got there (morph, manifest, disguise or cloak) in one place. Over
its picture, on a card shown whole and on a compact tile, it is a label, whose tooltip explains it. On a card
shown whole the label stands under the printed name, and under the clock of BRD-87 while it is there. A
compact tile has its name at the foot, so its label stays at the top, and that name is then only that of the
card, for the player who may look at it (BRD-69); nobody else gets a name there. A card drawn as text says it in its name, "Disguise: Unyielding Gatekeeper"
or "Manifest", so it carries no label.

A card drawn as text is drawn so from the start and does not show its back first: it has no picture to wait
for. A face-down card the game says nothing about is a back in every look.

- Why: the tile read "DISGUISE" on the label and "DISGUISE: ..." at the foot, with no room left for the name of
  the card, and on a drawn card the label lay over that same name. The drawn card was also a back until the
  picture it does not use had loaded, and then changed under the player (30-dec-2026). On a card shown whole
  the label sat on the printed name, unless the clock was in that corner and pushed it down.
- Guard: `src/board/CardSlot.test.tsx` · `e2e/card-marks.spec.ts`

### BRD-90 · A game without a time limit shows no clock
A player's clock is drawn only in a game with a time limit, wherever the chip is drawn: the main area, the
copies in the side panel, a phone, a duel, a pod and a watched game. Without a limit there is no clock for
anybody, whoever has priority, and no buffer time, and the chip keeps no room for them. With a limit every
player shows the time they have left, and the one who has priority with none left stays at 00:00.

The server has two ways to say "no limit": 0 seconds in the first game of a match, and `Integer.MAX_VALUE`
in the later ones and after a restart (Karn). Those 0 seconds are also what a player who ran out has, so the
limit of the game (`GameView.priorityTime`, 0 = none) decides. `timerActive` does not say there is a clock:
it is on for whoever has priority. While the game is not known, a clock needs time left to be drawn.

- Why: the chip took `timerActive` for a clock, so an untimed game drew a green 00:00 under whoever had
  priority, and its chip changed size each time priority moved; on the classic board that pushed the row of
  cards 50 px to the side and back (user report, 2027-01-01).
- Guard: `src/game/PlayerInfoBar.test.tsx` (recorded frames)

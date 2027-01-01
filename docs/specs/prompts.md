# Prompts and decisions

Prefix: `PRM`

A prompt is a server request for a decision (`GAME_TARGET`, `GAME_ASK`, `GAME_CHOOSE_*`,
`GAME_GET_AMOUNT`, …), parsed into a `FeedbackPrompt` and rendered by
`web/src/game/FeedbackDialog.tsx`. The guiding principle: **the player decides with the board in
view whenever the decision allows it**, and the UI never offers an answer the server will reject.

### PRM-1 · Only prompts that cover the screen count as blocking
`isBlockingModal` (`web/src/state/selectors.ts`) is true for prompts rendered as a screen-covering
dialog (card grids, modes, colours, library order, starting player) and for the other modals
(user request, sideboard, viewer, inspected card, draft, construct). It is false for in-board
interactions: mana payment, combat, plain targeting, the keep/mulligan bar, plain yes/no asks and
hand picks. While it is true, the board's hover preview and stack hover stand down.

- Why: the floating preview and the stack must keep working during in-board decisions, where the
  player is reading the board to answer, and must not float above a dialog (`89746e1dff`).
- Guard: `src/state/selectors.test.ts`

### PRM-2 · The opening hand takes the whole screen
Both halves of the mulligan, keep-or-mulligan and the London bottom pick, are one full-screen
decision: the board dims behind it, the hand is dealt as a fan of cards at the size of a card, and
the title says who plays first (or, for the bottom pick, how many cards are still to go down). The
decision sits under the fan as a row of buttons, and one of them, `View battlefield`, turns the
screen transparent for as long as the player wants to read the board. That peek never lets a click
through: the screen stays in front, so the board behind it can be read but not played.

The bottom pick is a choice the player makes before anything is sent: clicking a card marks it for
the bottom and clicking it again takes the mark off, the count under the title says how many of
how many are chosen, and `Keep hand` cannot be pressed until exactly that many are. Confirming is
what sends them, one card per server ask, from the plan the confirmation made
(`mulliganBottomPlan.ts`).

- Why: this is the one decision in a game of Magic that is only about the cards in hand, and the
  hand is what the player must be able to read. A bar over the raised hand gave the cards the
  width of the hand strip (`web/src/board/HandBar.css`), so seven cards came out as thumbnails
  next to a wall of text. A full screen is also what every player already knows from Arena. The
  board does not disappear, because the hand is judged against the table it will be played on:
  it is one button away and the game cannot move while the ask is open. The bottom pick waits for
  a confirmation because the server asks for the cards one at a time and each answer is final: a
  player who clicked the wrong card had already lost it, with one card of information about what
  they were choosing between.
- Guard: `src/state/selectors.test.ts` · `src/game/MulliganDialog.test.tsx` · `src/game/promptCardZoom.test.tsx` · `e2e/mulligan.spec.ts`

### PRM-3 · A plain yes/no is a bar that names its source
A `GAME_ASK` yes/no with no dedicated dialog (pay life, optional costs, ward, cascade) is a
non-modal bar that names the card asking. Asks with a dedicated dialog (voting, starting player)
stay modal.

- Why: these asks are frequent and depend on the board state; they used a full-screen backdrop
  that hid the board and its hover previews (`89746e1dff`).
- Guard: `src/game/handPick.test.ts` · `src/state/selectors.test.ts` · `src/game/FeedbackDialog.test.tsx`

### PRM-4 · A pick from your own hand happens in the hand
When every card shown, and every legal option, is in the controller's hand (discard, put a card
back), the grid is skipped: the hand strip is highlighted and clickable and a compact bar shows
progress; the grid stays one click away. If any candidate lives elsewhere the grid is the picker.

- Why: the hand strip is already the natural picker, and the grid covered the board
  (`89746e1dff`).
- Guard: `src/game/handPick.test.ts` · `src/state/selectors.test.ts` · `src/game/FeedbackDialog.test.tsx`

### PRM-5 · Card grids show the legal cards first
A card grid shows only the cards the server will accept (`options.possibleTargets`) by default,
with a toggle to show every candidate; in the full list the illegal cards are disabled. A card
already chosen stays visible even when it is no longer selectable.

- Why: the grid showed every candidate, including the ones the target's filter rejects (a
  non-artifact in an "artifact card" tutor), and picking one did nothing (`6fccc8e84a`).
- Guard: `src/game/CardGrid.test.tsx`

### PRM-6 · A pick of several cards is chosen on the grid and sent once, with Confirm
A `GAME_TARGET` card grid whose message states a maximum above one ("Select basic land cards
(selected 0 of 2)") collects the player's picks on the grid: a click marks or unmarks a card, no
more than the maximum, the progress line counts the marked cards, and nothing goes to the server
until Confirm. Confirm turns the picks into a plan that answers the engine's re-asks one card per
prompt, the same runner as PRM-20: the next marked card the prompt does not list as chosen, and Done
once every marked card is in when fewer than the maximum were marked. A library search asks for
Done twice (`TargetCardInLibrary.choose` wraps the pick in a second loop), so the plan answers Done
at most twice; a prompt over other cards, or one that does not offer the next card, is shown
normally and ends the plan. A grid with no stated maximum above one still sends a card per click.

- Why: each click went to the server at once and the engine closes the pick when the last card
  fits, so the second land of a Kodama's Reach was gone before the player could look at the pair,
  and a player who wanted one land had to press Done twice (play report, 2026-11-25). A single
  batched confirm is still wrong: the engine keeps only the latest answer that arrives while it is
  busy (`df969dee61`), which is why the plan sends one card per re-ask. Checked live against the
  local server: one land and two lands both resolve with no extra question.
- Guard: `src/game/CardGrid.test.tsx` · `src/game/feedback/libraryPlan.test.ts` · `fixtures/recordedPrompts.test.ts` · `e2e/kodamas-reach.spec.ts`

### PRM-7 · A required prompt has no cancel
A required prompt shows no cancel button, in a card grid or on the targeting bar; an optional one
shows a finish button instead of cancel, in the big button's place (PRM-19), unless declining it
backs out of the spell or ability being played, where the same button says Cancel (PRM-13).

- Why: answering a required prompt with "cancel" makes the server ask again, so the button looked
  broken.
- Guard: `src/game/CardGrid.test.tsx` · `src/game/feedbackModes/promptBars.test.tsx`

### PRM-8 · The board shows where the choice lives
During a target choice the board rings the zone the candidates live in when that zone is one the
player cannot see into: a graveyard, an exile, a library, either hand, and a seat drawn too small
to read (BRD-4, BRD-8). It is resolved per owner from the game view, with the prompt's
`targetZone` as fallback. A graveyard, exile or library pile holding the real target opens by
itself and closes when the targeting ends. The battlefield is never ringed: its cards are in plain
sight and each one carries its own mark (BRD-70).

- Why: many prompts never say where the card comes from, and players read them as bugs.
- Guard: `src/board/targetZones.test.ts` · `e2e/graveyard-target.spec.ts`

### PRM-9 · An acknowledgement clears only the prompt it answered
When the proxy acknowledges an answer, the client clears the prompt only if it is still the one
that was answered.

- Why: callbacks and acks travel on different sockets, so the next prompt can arrive before the
  ack of the previous answer; clearing unconditionally wiped the new prompt and left the player
  waiting forever.
- Guard: `src/game/useFeedbackForm.test.ts`

### PRM-10 · Long choices are searchable and keyboard-driven
A choice grid with more than 7 options has a search box that filters while typing; Enter picks the
filtered option, and with a single option Enter sends it directly. In a single-choice grid a
double-click picks.

- Why: long choice lists (creature types, card names) are faster to answer by typing than by
  scanning (`1e5c54e840`).
- Guard: `src/game/FeedbackDialog.test.tsx` · `e2e/grid-search.spec.ts`

### PRM-11 · A target prompt with no legal card offers no card
A `GAME_TARGET` prompt that lists cards but carries no `options.possibleTargets` has no legal pick:
the engine omits that list only when it is empty. No shown card is selectable, the hand strip is not
a picker, and the prompt is answered by its finish button (the server sends it optional). A card
click there is never sent as an answer.

- Why: the client treated every shown card as a candidate when the list was missing. Each click was
  then refused, the engine asked the same discard again, and the dialog stayed open until the next
  priority pass, so the player saw a prompt they had already answered.
- Guard: `src/game/handPick.test.ts` · `src/game/feedback.test.ts`

### PRM-12 · The finish and confirm buttons of a card grid stay inside the dialog, whatever the list length
A card grid lists its cards in a scrolling area, and its footer (the confirm and finish buttons) sits
under that area. The dialog is a column whose list takes the space left over, so the footer is always
inside the dialog box: a long list of lands (30 cards) scrolls the list, never the buttons out of reach.

- Why: the list had its own height cap but the dialog did not shrink it, so the footer fell below the
  panel and the player had to scroll the dialog to find "Finish selection", which read as a forced
  pick of two lands (reported 2026-10-30, on the "up to two" land prompt).
- Guard: `e2e/card-grid-footer.spec.ts`

### PRM-13 · A spell or ability being played can always be backed out of
While the player is playing a spell or an activated ability, every step the server lets them back
out of offers Cancel, and Escape does the same: the ability picker ("Choose spell or ability to
play", including the planeswalker one), an activation's target, a cost picked on the board or in a
card grid, and the mana payment. Cancel answers `sendPlayerBoolean(false)`, which the engine reads as
abandoning the activation and rolls the game back to the state before it (nothing tapped, nothing
paid, priority back). A target says Cancel while the server sends it optional with no "Done" label
(`options['UI.right.btn.text']`) and Finish once it sends one, as the desktop client labels its
button. A mode picker that already lists the server's own Cancel entry gets no second one; Escape
picks that entry. Escape never cancels while another layer is open, while typing in a text field, or
when another handler (rewind, a menu) already used the key.

- Why: the engine never suppresses the ability picker for a non-mana activated ability
  (`HumanPlayer.suppressAbilityPicker`), and the web sent it as a required choice with no way out, so
  a player who clicked a permanent by mistake was stuck in the dialog; the activation's target said
  "Finish" where the desktop client says "Cancel", and Escape did nothing on any of these steps. The
  desktop client always adds Cancel to its ability picker and cancels it with the keyboard
  (`AbilityPicker.show`, `tryChoiceCancel`).
- Guard: `src/game/promptCancel.test.tsx` · `e2e/activated-ability-cancel.spec.ts`

### PRM-14 · Every trigger to order shows its source and the card it points at
Ordering simultaneous triggers uses a full-screen Arena overlay laid out like the stack:
one draggable horizontal fan of source cards with `Last` on the left (bottom of the stack, sent
first) and `First` on the right (top of the stack, resolves first), a stack-style speech bubble
on the right showing the active trigger's text and targets without shifting the fan height, and
`Done` underneath to confirm and chain the engine's one-pick-at-a-time prompts. No card and no
bubble carries a `#N` rank: `Last` and `First` at the ends of the fan say the order, and a trigger
already placed carries only a check. Each trigger shows the live source card
(right click opens the live permanent in the inspector) and, when it points at objects
(`CardView.targets`: chosen targets or the card its effect follows, like Tergrid's "that card"),
each of those cards in the bubble named with the zone it is in now ("in Rival's graveyard").
Triggers of the same source also carry a target badge on the fan card so duplicate sources are told
apart at a glance. Every object card has the same preview as the board: pointing at it or focusing
it shows the floating preview, a touch shows it without placing the trigger and keeps it until the
next touch, and a right click, a long press or Enter opens the card inspector. The server's "Related
objects" line is shown only when one of the objects is not in the view. Remembering an order (always
first or last, by card or by text) and resetting saved rules stay available without leaving the
overlay.

- Why: with Tergrid, God of Fright and several opponents discarding at once, the dialog listed three
  identical Tergrid rows whose only difference was a card name in small print, and that card, already
  in a graveyard, could not be looked at (reported 2026-11-11). The Swing client shows the trigger as
  a card and repeats the related object only as text. The `#N` ranks on the fan and in the bubble
  went at the user's request (26-nov-2026), as they did on the stack (STK-11).
- Guard: `src/game/TriggerOrderDialog.test.tsx` · `src/game/triggerOrder.test.ts` · `e2e/trigger-order.spec.ts`

### PRM-15 · Every card a prompt shows can be looked at without choosing it
Every card shown inside a prompt can be seen enlarged, as on the board, and looking at it never answers
the prompt: the Arena library overlay, the London mulligan's bottom
pick, and the revealed and looked-at cards inside a prompt. The zone viewers (graveyard, exile, library,
the revealed and looked-at windows, the known hand, the cards playable from other zones) and the Arena
fans (`CardGrid`, `PileDialog`, `ArenaLibraryPrompt`) lift their own card large on hover and open no floating preview; right
clicking any card (even a non-selectable one) opens the card inspector without
choosing it. A card that only shows (a revealed card nobody can play) is itself the preview
control: pointing at it or focusing it shows the floating preview, a touch shows it and keeps it until the
next touch (ACC-9), and a right click, a long press or Enter opens the card inspector. A card that is
chosen or played by a click keeps that click, on a tap too; pointing at it with a mouse or reaching it
with the keyboard shows the preview, and a zoom button in its corner, named "Zoom" and the card name,
shows the preview on a touch and opens the inspector on a click, Enter or Space. A card the prompt does not
accept (the full list of a grid) can still be looked at. A face-down card nobody may see has no zoom.

- Why: the dialogs that show cards to choose from had no preview on a phone and none at all in the card
  grid and the library order dialog, so a player searching a library or scrying could not read the cards
  (reported 2026-11-12). A tap on a grid card already answers the prompt, so on a touch screen the preview
  needs its own control; the mouse and the keyboard reach the preview without one, as on the board.
  The zone viewers lost their preview at the user's request (24-nov-2026): the lifted copy already
  shows the card large and the side panel was a second, redundant copy.
- Guard: `src/game/promptCardZoom.test.tsx`

### PRM-16 · The only decision the client answers for you at the start of a game is who plays first
The "Auto starting player" setting (`autoStartingPlayer`, Gameplay › Automation) answers the
starting player prompt by sending the first option the server offers, and nothing else: the opening
hand is always asked, so keeping it or taking a mulligan is the player's decision whatever the
setting says. A spectator is a separate path, not a setting: having no seat, they cannot answer, so
both prompts are answered for them and never shown.

- Why: one setting did two unrelated things and its text said so ("keeps your opening hand and
  picks who plays first"); a player who wanted the coin toss out of the way lost the mulligan with
  it (2026-11-13).
- Guard: `src/state/store.test.ts` · `src/settings/settingsIndex.test.tsx`

### PRM-17 · A target prompt takes one pick
A click on a target (a card in the hand, on the board, on the stack, or a player) answers the open
target prompt; further clicks on that same prompt are ignored until the server sends the next one
or rejects the pick.

- Why: discarding down to the hand size asks once per card. Two quick clicks both went out against
  the first prompt; the server applied the second to the re-ask that followed and finished, but that
  re-ask had arrived before the second acknowledgement, so PRM-9 kept it. The discard bar and the
  highlighted hand stayed until a reload (reported 2026-11-16).
- Guard: `src/game/useTargetPick.test.ts`

### PRM-18 · The order is read across the board, the controls stay in the dock
What the player is being told to do is one line, drawn over the middle of the board in the display
face, with nothing around it: no box, no border, and no click of its own. It is the most specific
thing the server said — the cost for a mana payment, what to choose for a target, "declare
attackers" for combat — and the dock keeps the buttons that answer it
and nothing else: not the order again, and no hint explaining it, since whatever is asking is on
the stack and what can be clicked is lit on the board. The line steps aside while the turn
banner is up (FX-10), and it is drawn over the stack and over the arrows (TGT-10), because an arrow
crossing the letters makes the order unreadable; it takes no clicks, so nothing it covers becomes
unreachable. Where there is no board to lay it over, a prompt that stands as a dialog of its own, the
line falls back into the dock, so nothing of it is lost. A yes/no is an order like any other: its
question is read across the board, with its two answers in the corner (PRM-19) and no copy of it in
the bar. What the server sends as that question is sometimes the whole rules text of the ability it
is asking about, which the stack already shows while it resolves; a paragraph of that in the display
face would cover the board, so a message too long to read there (over 120 characters) stays in the
bar and the board names the source instead.

While there is a target to choose, the order covers none of the candidates, the wash behind the
words included: a card that can be picked is seen whole, on every board, and so is a seat's chip. It
keeps its place when nothing to choose is under it; otherwise it moves to the nearest free place,
keeping its size, and only when it fits nowhere does it get smaller. It may cover cards that cannot
be chosen, and it never goes over the own hand or the dock. It is placed again when the board moves
or the candidates change. On a board so full that no size fits, it stands where it covers the least.

- Why: the dock carried the order, the hint, the source and the controls in one corner panel, so
  the sentence that matters most was the smallest text on the screen and sat furthest from where
  the player was looking. Every other client of this game puts that sentence across the middle of
  the table (user request, with screenshots, 23-nov-2026). It is text and not a panel because the
  board underneath is what the order is about. Asks went to the board too at first and came back:
  Slicer's trigger read as seven lines of display caps over the whole table (measured in the
  gallery, 24-nov-2026).
  A target order had no such limit: the one of Cloudstone Curio takes four lines and hid the top of
  the nine creatures it asked about, their TOKEN tag (BRD-64) included, for as long as the question
  was open (measured at 1600x900, 1-jan-2027). Shown a small line between the two boards and the
  same order moved off the candidates, the user chose to keep the size and move it.
- Guard: `src/game/feedbackModes/boardOrder.test.tsx` · `src/game/feedbackModes/AskBar.test.tsx` · `src/game/orderPlacement.test.ts` · `e2e/order-clear.spec.ts`

### PRM-19 · One primary in the corner: the prompt's action takes the big button
While a prompt is open the big action button has nothing of its own to do — it reads "Loading…" or
waits — so the one action that answers the prompt stands there instead of opening a second box
beside it: leaving a mana payment, finishing or cancelling an optional target. What the button
already carries, it keeps: a combat declaration is confirmed on the button itself (CMB-11), and the
bar does not repeat it. A plain yes/no answers from there too: its two answers are the same pair
the corner holds everywhere, the first one on the big key and the second on the small one above it
(CMB-13), each with the digit that presses it on its cap (KEY-7, KEY-8), while the question itself
stays in its bar (PRM-18). A question with more than two answers keeps them listed in the bar, where
a choice belongs. Whatever the button cannot do stays there as well, as real buttons and not as
links: the special action of a payment, "attack with everything" and the grid expander. The corner
never shows two primaries.

- Why: with the order moved to the board (PRM-18) the corner was a box of leftovers beside a button
  that said "Loading…", and a combat declaration showed "Confirm attackers" twice, once in each
  (user report, with a screenshot, 24-nov-2026). A yes/no was left out of that first pass and the
  button went on saying "Loading…" beside the two answers it could have carried (second report,
  also with a screenshot, 24-nov-2026): two answers are not a choice to scan, they are the forward
  and the way back this corner is built for.
  An option's label is the server's own sentence ("Leave in current zone (Graveyard)"), so a button
  in this corner wraps it instead of letting it run out of its shape (user, with a screenshot of a
  label hanging off both ends of its pill, 26-nov-2026).
- Guard: `src/game/feedbackModes/boardOrder.test.tsx` · `src/game/feedbackModes/AskBar.test.tsx` · `src/game/feedbackModes/promptBars.css.test.ts`

### PRM-20 · Surveil, scry and library orderings are one screen; the client answers the engine's chain from it
A surveil, scry, or standalone library/graveyard ordering (`top-order`, `bottom-order`, `grave-order`,
such as Ponder, Impulse or graveyard ordering) is decided on one screen. A surveil shows two boxes (graveyard on the left, library
on the right); the leftmost card of the library box ends on top of the library and the rightmost card of
the graveyard box ends on top of the graveyard. A scry shows one box with the library card back in the
middle and `Bottom` / `Top` under its corners: cards placed to the left of the card back tuck under the
library (the leftmost card ends at the very bottom) and cards placed to the right sit on top of it (the
rightmost card ends on top of the library). A standalone ordering shows one borderless draggable fan with
`Bottom` on the left and `Top` on the right: for top-of-library and graveyard orderings the rightmost card
ends topmost (sent last), and for bottom-of-library orderings the leftmost card ends bottommost (sent last).
Done turns the arrangement into a plan, and the client
answers each prompt of the engine's chain from it as the prompt arrives, one answer per prompt (PRM-17):
the cards to move, the yes to ordering the graveyard, and one pick per card for each order. A pick over
cards other than the ones on screen, or for a card the prompt does not offer, is not the plan. A surveil
that leaves at most one card on top is over at its last pick answer, whatever goes to the graveyard; a
graveyard-order question arriving after that is shown normally. A prompt the plan does not recognise is
shown normally and ends the plan.

- Why: XMage asks one Arena decision as a chain: a pick of the cards to move, then one order pick per
  card but the last for each pile, each "last one chosen will be topmost/bottommost"
  (`docs/plans/2026-11-24-arena-surveil-design.md`, 2026-11-24). Scry uses one stack around the deck
  back instead of two piles so putting cards underneath the library matches MTG Arena directly
  (user request, 2026-11-24). The graveyard-order question
  comes only with the user data's `askMoveToGraveOrder` on (fork `PlayerImpl.java`), which
  `Mage.Proxy` never sets, so waiting for it left a dead "Sending…" overlay up for seconds; and a
  plan still running when a later surveil arrived answered it with a card it did not offer, which
  the engine ignores and asks again, forever (2026-11-24).
- Guard: `src/game/feedback/libraryPlan.test.ts` · `src/state/events/prompts.libraryPlan.test.ts` · `src/game/ArenaLibraryPrompt.test.tsx` · `e2e/arena-surveil.spec.ts`

### PRM-21 · A card that rises to the pointer keeps the pointer
A card of the opening hand rises when it is pointed at (PRM-2), and the rise moves it out from
under the pointer that asked for it: the hover is dropped as soon as it is taken, the card falls
back under the pointer, and it is taken again. So a raised card keeps every point it was raised
from: behind it, for as long as it is raised, there is a hit area that covers where it lay at rest,
and a click there is a click on the card. At rest that area does not exist, so a pointer beside or
below a card raises nothing. No point on or around a card makes it rise and fall by itself.

- Why: the player reported it twice in the mulligan. First at the bottom of the cards ("si pongo el
  ratón en la parte de abajo de las cartas, se bugea con el hover", 26-nov-2026), which was answered
  with a skirt always present under each card, 26 px deep. Then below them ("si pongo el raton en un
  punto concreto debajo de una carta esa carta se buguea y está infinitamente haciendo hover y
  quitando", 28-dec-2026): a pointer in the skirt raised a card it was not on, and the skirt rose
  away with the card. The skirt was also too short away from the middle of the fan. A card does not
  only rise, it straightens: with seven cards 200 px wide the outermost one leaves 65 px below it
  and 36 px on its outer side, against 23 px and none for the middle one. The hit area is therefore
  computed from the pose (rise, arc and tilt), not from the rise alone. Choosing cards for the
  bottom had a second loop inside the first: the card slot lifts 6 px of its own on hover, which the
  fan now leaves to the wrapper. The hand's own fan avoids all this by growing around a pivot that
  keeps its bottom edge (`HandBar.css`); the opening hand lifts instead, which is the pose it was
  designed with, so what changes here is the hit area and not the movement.
- Guard: `e2e/mulligan.spec.ts`

### PRM-22 · A mode question names the card that asks it
A `GAME_CHOOSE_MODE` is drawn like every other ability prompt: the card asking is named and shown
beside the options, and the question keeps only its own words. The engine does not send the card
as a field; it glues it to the end of the message after a `<br>`, with the colours of its log name,
so the client splits it there.

- Why: the player chose between two modes of a trigger with nothing on screen saying whose trigger
  it was ("el trigger de jin sakai que me daba a elegir inbloqueable o double strike y no me decía
  quién era el target de la habilidad", 26-nov-2026). Known limit, and not ours to fix here: a mode
  of that card reads "It gains double strike until end of turn", where "it" is the attacking
  creature the ability points at with a `FixedTarget`. A target pointer is engine state that never
  reaches a `mage.view.*` DTO, so no remote client can name that creature, the desktop one
  included; naming the source is what the wire allows.
- Guard: `src/game/feedback/detect.test.ts`

### PRM-23 · The board marks the exact card a prompt comes from
While a prompt is open, the card it comes from is ringed on the board and tagged "Asking"; the mark
goes away with the prompt. The card is the object the server names as the prompt's source
(`object_id` in the source name it sends with a yes/no ask, a target, a choice or an amount), so with
several copies of a card only the one asking is marked. A prompt that names no object marks nothing.
On that card the tag replaces the turn recap's New/Changed tag.

- Why: with three Aether Vials out, the upkeep asked "Put a charge counter on Aether Vial?" three
  times and the bar named only "Aether Vial", so the player could not tell which Vial each answer
  went to (reported 2026-11-30). The same holds for any card with several copies in play.
- Guard: `src/game/feedback.promptSource.test.ts` · `src/board/CardSlot.promptSource.test.tsx` · `e2e/gallery.spec.ts`

### PRM-24 · The opening-hand screen stays until the game starts
From the first keep-or-mulligan question of a game until the game is running, the opening-hand
screen is up. Answering it does not close it: the keep and the mulligan give way to one line
saying who is still deciding and how long, their time left when the server sends one and the time
waited when it does not, and the hand stays on screen behind it (the hand already shown, until
another is dealt). The board is still one button away (BRD-58) and so is conceding. The screen
yields to the next question instead of standing in front of it, and goes as soon as the game
leaves the pre-game, or if the view belongs to another game.

- Why: the screen closed on the answer and came back when the next question arrived, so between
  the two the player was on a board that was not playing, with nothing saying what was being
  waited for: "hacía mulligan, se cerraba y no sabía qué estaba pasando hasta que me abría otra
  vez el mulligan" (user report, 2026-12-05, asking for EDHPlay's line in that place, which reads
  "Game starts in 28s"; here it names the player instead of counting down to a start nobody has
  promised). The pieces were already there: the dock says "Mulligan — waiting for X" (`waitingState`)
  behind a screen nobody could see.
- Guard: `src/board/openingHand.test.ts` · `src/game/MulliganDialog.test.tsx`

### PRM-25 · The priority button says what pressing it does
With nothing else to confirm, the big action button names the effect of a pass:

- On the player's own turn with an empty stack it names the step the turn goes to, and draws that
  step's glyph: to draw, to main 1, to combat, to attackers, to blockers, to damage, end combat, to
  main 2, end turn. The line under it says "Your turn".
- With something on the stack, in anybody's turn, it says "Resolve" in blue with the bolt, and under
  it the name of the object on top (its source, for an ability) and how many the stack holds. A pass
  there does not change the phase, so no phase is named.
- On an opponent's turn with an empty stack it says "Pass", with whose turn and which step it is.
- Declaring attackers and blockers (CMB-11), waiting for somebody (BRD-29), a press on its way, an
  active skip and a turn the player controls read as they did.

It names where the press leads, not where the game will next stop: the phase stops and the smart
stops (SET-17) may pass more windows after it. The turn only moves if every player passes, which the
tooltip says. The step comes from the normal order of a turn plus what the view tells: with no
attacker left the engine skips blockers and damage, so the button says "End combat"; after first
strike it says "Regular damage". Where the next step cannot be told it says "Next phase": the upkeep
of turn 1 (whether the starting player draws depends on the format) and the way out of a phase a
card added, which shows as the turn going backwards. The view does not carry the phases a card has
added or taken away until they happen, so the phase before the first added one still names the
normal order, and so does a draw step a card makes the player skip.

The button has one size in all its states, in the nine languages, on desktop and on a 390 px phone.
Its label takes two lines at most, and a name that does not fit gives way with an ellipsis while the
step or the count beside it stays whole.

- Why: it said "Pass priority" with whose turn it was, so the player could not tell a press that
  ends the phase from one that only lets a spell resolve (asked for by the user after a game,
  2027-01-01, with MTG Arena's button as the model). It also changed height between states, between
  46 and 76 px in Spanish, which moved everything over it.
- Guard: `src/game/nextStep.test.ts` · `src/game/ActionButton.test.tsx` · `src/dev/galleryFixtures.test.ts` · `e2e/action-button-states.spec.ts`

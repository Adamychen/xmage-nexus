# Board FX and animations

Prefix: `FX`

Board animations are driven by the MTG Arena-style two-layer engine in `web/src/fx/` (`fxEngine.ts`
using GSAP `Flip`/`MotionPathPlugin`/timelines + `vfxEngine.ts`/`VfxCanvas.tsx` Canvas 2D particle
& VFX overlay), orchestrated by `web/src/board/gameTransitionEngine.ts`, per-component hooks
(`useTapFlip`, `useDrawSlide`, `useTokenPop`, `useUntapWave`), and the fixed FX overlays
(`web/src/board/*Overlay.tsx`). Motion preferences live in `web/src/board/fx.ts` and sync directly
to `gsap.globalTimeline.timeScale`. The guiding principle: **an animation answers "what happened?"
and never stands between the player and the game**. How the FX layer stacks against dialogs is DLG-1
and DLG-7 (`dialogs.md`). The design history is `docs/plans/2026-10-16-game-animations.md`.

### FX-1 · Turning effects off stops every animation, in every screen
With the effects setting off, the document root carries `html.fx-off` and no CSS animation or
transition runs anywhere: in a game, in the lobby, in the deck screens. The JS-driven effects
(flights, the coin, the draw slide, token pops, the untap wave, source pulses) do not start at all,
so nothing is left to wait for.

- Why: `4b3228b639` added the single global `html.fx-off` rule and moved `applyFxRoot` to `App`;
  before, it ran only inside the game screen, so the lobby ignored the setting.
- Guard: `src/board/deathFx.test.ts` · `src/board/fx.test.ts` · `src/board/gameTransitionEngine.test.ts` · `src/board/coinFlipFx.test.ts` · `src/board/useDrawSlide.test.tsx` · `src/board/useTokenPop.test.tsx` · `src/board/useUntapWave.test.tsx` · `src/board/KeywordAura.css.test.ts` · `src/fx/fxEngine.test.ts` · `src/fx/vfxEngine.test.ts` · `src/fx/cardBreak.test.ts` · `src/fx/spellEffects.test.ts` · `src/fx/entryEffects.test.ts`

### FX-2 · Reduced motion drops the movement and keeps short fades
When the system asks for reduced motion, nothing moves: no flight, no spin, no shake, no scale, no
wave. Feedback that is only a change of opacity still plays, capped at 150 ms, so the player still
sees that something changed (the coin fades instead of spinning, a drawn card or a new token fades
in). Durations are not zeroed for those fades.

- Why: plan §2 made this the single rule after the draft contradicted itself ("0 ms or opacity" in
  one section, zeroed duration tokens in another); `4b3228b639` split `fxMotionDuration` from
  `fxOpacityDuration` to implement it.
- Guard: `src/board/fx.test.ts` · `src/board/gameTransitionEngine.test.ts` · `src/board/CoinFlipOverlay.test.tsx` · `src/board/useDrawSlide.test.tsx` · `src/board/useTokenPop.test.tsx` · `src/board/useUntapWave.test.tsx` · `src/board/KeywordAura.css.test.ts` · `e2e/game-feel.spec.ts` · `src/fx/vfxEngine.test.ts` · `src/fx/cardBreak.test.ts` · `src/fx/spellEffects.test.ts` · `src/fx/entryEffects.test.ts`

### FX-3 · Animation speed is a player setting
The player picks half, normal or 1.5x speed (`FX_SPEEDS`); every client-timed animation divides
its duration by it, and none gets shorter than 60 ms. Speed only scales: it never turns an
animation off, which is the effects switch's job (FX-1).

- Why: so that a player who finds the board slow or busy can tune it without losing the
  information the animations carry; plan §2 settled that "off" is a separate boolean, not a speed
  of 0.
- Guard: `src/board/fx.test.ts` · `src/board/combatStrikes.test.ts` · `src/board/projectileFx.test.ts`

### FX-4 · Animations never hold up play
While any animation runs the board stays clickable: a card in flight does not delay passing
priority or the next click. Overlays are visual only. A reload in the middle of an animation leaves
nothing hanging: no hidden slot, no half-entered card, no orphan flight.

- Why: plan §1 ("never block input while an animation runs"); the e2e guards came with the game-feel
  pass (`791af62e87`).
- Guard: `e2e/game-feel.spec.ts` · `src/board/FlyingCardOverlay.test.tsx`

### FX-5 · Only a real change animates
An animation plays when the value it shows changes between two views, never because a view
arrived or a component mounted. The opening hand, a full hand refresh and the mulligan do not
slide; tokens already on the battlefield at mount do not pop; cards already untapped do not wave;
a re-render with the same state starts nothing. A token created on the battlefield was never in
any zone, so it does not fly in from anywhere: it pops in its own slot, as in MTG Arena, while a
card that enters from the hand, the stack, the graveyard or the exile still flies from there.

- Why: plan §1 ("animate only when the underlying value actually changes, never on every
  `GAME_UPDATE`"); `4b3228b639` kept initial hands, full refreshes and mulligans still. A new
  permanent with no known origin was flown in from the hand, so a token rose like a played card
  and then popped on top of that (user report, 26-nov-2026).
- Guard: `src/board/useDrawSlide.test.tsx` · `src/board/useTokenPop.test.tsx` · `src/board/useUntapWave.test.tsx` · `src/board/gameTransitionEngine.test.ts`

### FX-6 · A hit shows when it lands
Combat strikes start when combat damage is dealt, never while attackers or blockers are being
declared nor while a player is still sharing that damage out (CMB-6). A creature's damage and a player's life keep their previous value on screen until the
strike or the spell projectile aimed at them lands, then change with the hit, however late the
strike runs; a strike that never lands lets go after a 3 s safety net. A strike whose animation
ends before its impact still shows the hit. When several attackers hit the same player, the whole
loss shows on the first hit. With effects off nothing is held, and a frozen (rewound) view shows
the real game.

- Why: `94c95017d1` (the life counter dropped before the attacker even moved) and `5dd25ca220` (the
  same for spell hits). The real server usually sends no frame for the damage steps, so damage is
  detected by the transition crossing them (`docs/lessons.md`, Web client). Release on the landing,
  not on a clock: under CI load the strike's timers ran ~1 s late and the life still dropped on the
  planned 280 ms (`combat-strikes.spec.ts` red as `life,hit,hit` on five branches).
- Guard: `src/board/useCombatHeld.test.ts` · `src/board/damageHold.test.ts` · `src/board/combatStrikes.test.ts` · `src/board/projectileFx.test.ts` · `src/board/gameTransitionEngine.resolve.test.ts` · `e2e/combat-strikes.spec.ts` · `e2e/combat-multiblock.spec.ts` · `src/fx/spellEffects.test.ts`

### FX-7 · Spells leave the stack one at a time
When several spells leave the stack in one update, they resolve on screen one after another: each
stays visible while its projectiles fly and it exits to its zone, and the next starts only after
the previous one is done plus a short beat (120 ms). A spell still on the stack is never removed
by this queue; a new game drops whatever was held, and so does a fresh screen: the hold lives in
module state, so a remount must not inherit a spell from the previous instance, even when it comes
back with the same game id. A resolution that never reports back is released by a 2.5 s watchdog,
and a burst beyond six queued resolutions drops the rest instead of replaying them: after a
reconnect or a hidden tab the board has already moved on, and animating the backlog would keep old
spells on the stack for seconds.

This only applies while the stack is being **resolved**. A stack can also be **replaced**: a
rollback rewinds it, a Karn restart empties it inside the same game, a resync hands over a fresh
one. Nothing resolved in any of those, so nothing is held and nothing flies. A resolution takes
objects off one at a time and so always leaves one of the previous ids behind unless the stack is
now empty, which makes "non-empty and sharing no id with the one before it" the reading of a
replacement (`isStackReplacement`).

- Why: `5dd25ca220`. The transition engine still diffs the real game; only the rendered stack is
  held (`stackHold.ts`), so the board never disagrees with the server once the queue drains. The
  replacement case came from the gallery, where switching between two stack states played a
  resolution for each spell of the first: six cards drained out of the cascade over 1.8 s, and in a
  game the same shape would animate spells that never resolved.
- Guard: `src/board/stackHold.test.ts`

### FX-8 · Only heavy spells slam, and only when they resolve
A spell of mana value 5 or more, or any mythic, is heavy; 7 or more, or a mythic of 5 or more, is
epic, with a bigger quake. Abilities weigh nothing. The slam fires when the spell resolves: a
permanent when it lands on the battlefield, an instant or sorcery when it reaches the graveyard or
exile. A card that makes an entrance (FX-20) lands on its own and does not slam as well. A countered spell or a cast cancelled back to hand never slams.

- Why: XMage puts a spell on the stack before targets and costs are chosen and auto-payment settles
  the cast within milliseconds, so neither moment reads as one to the player (`docs/lessons.md`,
  Web client); `c9ae83a3cd` moved the slam from 320 ms after resolution to the card's landing.
- Guard: `src/board/impactFx.test.ts` · `src/board/grandEntry.test.ts`

### FX-9 · The starting-player coin runs once, at the real start of the game
The coin that shows who plays first spins once per game, on the first view with turn 1 and a phase
and step set (after the mulligan), and lands on the active player. A client whose first view
is mid-game (a spectator, a reconnect) never sees it. It is skipped with effects off and only fades
under reduced motion. Its layering against dialogs is DLG-7.

The front is the first player, their initial in relief over their seat's colour; in a game of two
the back is the rival, and with more players a plain star, since no single player stands for the
rest. It touches the board once, face up: the burst and the clink happen on that instant, at any
effects speed, and only then is the whole name read under it, never cut and never on the disc
("Empieza Bob", or "Empiezas tú" for the viewer). It leaves under the first frames of the turn
banner (FX-10), which it does not delay.

- Why: the server never sends the real flip result, so the first player is the active player of
  that view (`2916b985f4`); it never sends a turn-0 view either, and the first trigger waited for
  one and never fired in real games (`e30ae35277`). The coin was then moved by a CSS animation and
  a GSAP timeline at once: the CSS one won, so the burst went off with the coin in the air, it
  landed on its blank face, the name was cut by the disc and it vanished in one frame. One timeline
  moves all of it now, and the stylesheet animates nothing.
- Guard: `src/board/coinFlipFx.test.ts` · `src/board/CoinFlipOverlay.test.tsx` · `src/board/CoinFlipOverlay.css.test.ts`

### FX-10 · The turn banner announces each new turn once
The banner names whose turn it is when the turn changes, on the first view of that turn with a
phase, never for the mulligan view. On turn 1 it waits for the coin (FX-9). A banner still pending
when its game ends or another game starts is dropped instead of firing in the next one.

It names the player, not the turn number, which the strip already carries: a label reading
"Turno de" over the name of whoever is playing, and for the viewer's own turn the name is dropped
for "Tu turno" and the band takes the board's gold instead of the blue another player gets. A
spectator controls nobody, so every turn reads as somebody else's. The band is a layer across the
whole window, not a part of a seat, so it reaches each player on their own screen whatever board
they have in the main area. Two rules open from the centre, the band lights between them, a
specular pass runs along it and the name settles out of a blur, every part on the one duration the
effects speed sets.

While a dialog covers the board the turn passes unannounced: the banner is dropped, never queued
for when the dialog closes.

- Why: `e30ae35277` tied the banner to the first phased view so it still appears when the turn
  number does not change after the mulligan; the drop guard came with the bounded timers of
  `8fbb005e7b`. It read "Turno 11 · Pablo" on a grey band, which says what the strip says and does
  not land as an announcement; the user asked for the shape every other client of this game uses,
  where the name is the headline (user request, 23-nov-2026). Queueing it behind a dialog would
  announce a turn that had already moved on, so a covered board gets no banner at all.
- Guard: `src/board/gameTransitionEngine.resolve.test.ts` · `src/board/gameTransitionEngine.timers.test.tsx` · `src/board/coinFlipFx.test.ts` · `src/board/feedbackFx.test.ts` · `src/board/FeedbackOverlay.test.tsx` · `src/game/feedbackModes/boardOrder.test.tsx`

### FX-11 · Board effects stay inside the style system
FX colours come from `web/src/ui/tokens.css` (`--mana-*-rgb`, `--ember-rgb`, …), never from
literals; the app-wide style ratchet (`styleTokens.test.ts`) refuses new literal colours. Effects
animate `transform` and `opacity` only, and on a card they use the independent `translate` and
`scale` properties, so a tapped card stays tapped through every hover and effect. A looping status
effect lives on a child element, never on the card slot. The same holds while a cost is being
paid: a land tapped by clicking it reads 90° from the frame the view reports the tap, through the
regrouping that follows.

- Why: `docs/lessons.md`, Web client: the tap rotation lives in `transform`, so an effect writing
  `transform` straightened tapped cards; an infinite animation on the slot froze the hover lift or
  erased the target glow. The payment case was added after a report of a land that stayed drawn
  straight until the board was redrawn (28-nov-2026); it does not reproduce, so the spec pins the
  behaviour that holds instead of describing a defect.
- Guard: `src/board/KeywordAura.css.test.ts` · `e2e/tapped-rotation.spec.ts` (the colour part is
  held by the app-wide `styleTokens.test.ts` ratchet, which does not carry the id)

### FX-12 · Every animation has a gallery entry that replays it
Each animation has its own entry in the dev gallery (`#/gallery`, group "Animaciones") with a
Replay control that runs it through the real engine, and a real-browser spec presses Replay and
reads the computed `animationName`, so an effect that is wired but silently overridden fails.

- Why: `4b3228b639` gave every animation state its own entry and action. jsdom does not apply the
  CSS cascade: the countered and fizzle effects never played on the new stack because a later
  stylesheet won, and only the real-browser check caught it (`5359c64366`, `docs/lessons.md`).
- Guard: `src/dev/galleryFixtures.test.ts` · `e2e/animations-play.spec.ts`

### FX-13 · A card in flight wears the picture it had on the board
A flying card shows the same image the card was showing where it left from. The card cache answers
asynchronously, so a card whose art was not already loaded would spend its whole flight as a grey
plate with its name written on it; the board it is leaving had the picture on screen, so the
registry that already remembers where a card was also remembers what it was wearing, and the
flight borrows that. A card that was wearing none follows FX-21.

- Why: a spell resolving off the stack flew as an empty frame reading "Lightning Bolt", which is
  the one moment the card most needs to be recognisable. It only showed for cards whose art had
  not been drawn yet, so it looked intermittent.
- Guard: `src/board/cardPositionRegistry.test.ts`


### FX-14 · A spell flying to the stack is handed over where it lands
A spell cast onto the stack flies there as a clone, and the card it is flying to is not drawn on
the cascade while the clone is in the air: from the first frame its place is empty, and it is shown
the instant the clone lands on it, already in place underneath while the clone fades out over it.
The flight only starts two frames after the view is drawn, so the object is marked as an arrival
while the view renders (`primeStackArrivals`), and an object that is marked but never flown shows
itself a tenth of a second later with the entry animation it would have had.

- Why: the card was dealt onto the cascade, taken away again two frames later, and then dealt a
  second time 150 ms after the clone had already vanished, sliding in from the side as if a second
  copy were arriving. Measured against the gallery's entry animation: the clone landed at 1050 ms
  and the card only appeared at 1290 ms, from 38 px away.
- Guard: `src/board/stackLinks.test.ts` · `src/board/StackZone.arrival.test.tsx`

### FX-15 · Two unrelated views are never diffed
Animations are the difference between one view and the next of the same game. When the screen is
handed a view of a different game, nothing is compared: whatever is in the air is dropped and the
new view is simply drawn. The store's game id is what tells two games apart, and the state gallery
hands the screen one fixture after another under a single id, so it says so itself
(`forgetPreviousView`). The card positions go blind for a moment around the swap as well, because
two fixtures share the ids of the cards they are built from and each card would otherwise fly in
from wherever its namesake stood.

- Why: switching between two gallery entries dealt a flight for every card the two had in common,
  including three Lightning Bolts shrinking into nothing, and ran the resolutions the previous
  entry's stack was still holding. The gallery is also how every animation is reviewed, so a bug
  that only shows there still shows on everything else.
- Guard: `src/board/cardPositionRegistry.test.ts` · `src/board/gameTransitionEngine.timers.test.tsx`

### FX-16 · A tap slide starts from the place the board gave the card, never from mid-air
When a tap regroups a pile the cards it displaced slide in from where they were, and "where they
were" is the position the layout had given them, not wherever an animation had them at that instant.
The reference is read with any slide the card is carrying taken back out: the one this animation is
playing and the lunge an attacker or a blocker holds in CSS. A card whose only movement is such an
offset has not changed place and is not animated at all. The slide runs on its own: the card's CSS
transition on `transform` is taken out while the tween writes it, because a transition on the same
property interpolates towards every frame the animation writes instead of towards the destination.

- Why: the reference was the plain bounding box, taken on every commit, so a commit landing in the
  middle of a slide recorded a transient position and the next tap animated that card in from a
  place it had never occupied. The user saw cards moving and returning "very fast, and it looks
  random" (25-nov-2026). The jump that report started from was the chip reserve (BRD-21); this is
  the other half, and it is what made the movement look arbitrary rather than like a regroup.
  When the board's animations moved to GSAP (2026-12) the slide kept starting from the right place
  but stopped being visible: the card landed in its new pile and bounced ~50 px there, because
  `.card-slot` transitions `transform` and the transition chased each frame. The guard could not see
  it — it watched for a Web Animations call, which GSAP does not make — so it now samples the card's
  centre inside the page, frame by frame, and asks for a frame between the two piles.
- Guard: `src/board/useTapFlip.test.ts` · `e2e/mana-stack.spec.ts` · `src/fx/fxEngine.test.ts`

### FX-17 · A hit weighs what it deals
A combat strike's shake, pause on contact, recoil, particles and damage number grow with the
attacker's power, from a graze at 1 to the full effect at 10 or more. The last strike at a player who
dies of it gets a finisher of its own. No hit takes longer than another: the weight is spent inside
the same strike time, and the damage number is always drawn above the effect.

- Why: a 1/1 and a 12/12 landed with the same shake and flash, so the biggest moment of a combat read
  like the smallest (user decision, 23-dec-2026). The number is drawn over the particles because the
  fire of a heavy hit hid the figure the player was waiting for.
- Guard: `src/board/hitWeight.test.ts` · `src/board/combatStrikes.test.ts` · `src/board/DamageNumber.test.tsx` · `src/board/useTapFlip.test.ts` · `src/fx/fxEngine.test.ts` · `src/fx/vfxEngine.test.ts` · `e2e/animations-play.spec.ts`

### FX-18 · A spell looks like its colours
A spell flying from the stack to its target is drawn by its whole colour identity, not by its first
colour. Each single colour, each pair, colourless and all five colours have an effect of their own;
three and four colours are a braid of theirs, and each leaves its mark in turn on arrival. The impact
starts when the hit lands (FX-6), on the target's place at that moment, and nothing of it is left on
the target a second later. The effect does not say whether the spell helps or harms: roots surround
the target, they never squeeze it.

- Why: every colour threw the same orb with another tint, and a multicolour spell showed one of its
  colours only (user decision, 23-dec-2026). All 32 identities are not authored one by one because in
  half a second most three and four colour spells would look alike. The server does not tell a
  Giant Growth from a removal spell, so the effect must suit both.
- Guard: `src/fx/spellIdentity.test.ts` · `src/fx/spellEffects.test.ts` · `src/board/projectileFx.test.ts` · `e2e/animations-play.spec.ts`

### FX-19 · A card that dies comes apart in its own picture
A permanent that leaves the battlefield for a graveyard or exile, and a token that ceases to exist,
breaks where it stood, in the picture it was wearing (FX-13): burnt from the bottom up when a red
spell killed it, turned to ash when a black one did, dissolved into light when it is exiled, and
shattered in any other case. The cause is the spell that has just resolved, if it was aimed at the
card or at nothing at all, and a permanent entering the battlefield is never one; a creature that was in combat shatters unless a spell was aimed at it. The
card stands still until the hit that kills it lands (FX-6), with its impact and its damage number
where it stood and never on the pile, and is gone within a second. No second
copy of it flies: a small light goes to the pile, and nothing goes anywhere for a token. The more
cards die at once, the fewer pieces each one breaks into. Sacrifices, lands and bounces are not
deaths of this kind and keep their own animation.

- Why: every death was the same burst of embers, drawn twice, over a darkened copy of the card (user
  decision, 23-dec-2026). The server says that a card died, never why, so the cause is a deduction and
  the plain shatter is the answer whenever it is in doubt. It also deals a spell's damage in one view
  and buries the creature in the next one (`GameImpl.playPriority` updates the players before it
  checks state-based actions), so the cause and the wait for the hit both outlive the view.
- Guard: `src/fx/cardBreak.test.ts` · `src/board/deathFx.test.ts` · `src/board/impactFx.test.ts` · `src/board/FlyingCardOverlay.test.tsx` · `src/board/useBattlefieldDissolve.test.tsx` · `e2e/animations-play.spec.ts`

### FX-20 · A mythic or legendary permanent makes an entrance, once
When it resolves, the table dims, the card rises to the centre, holds large enough to be read and
falls on its place. A legendary one shows its short name in gold; a mythic one turns as it rises,
over rays of its colours, and cracks the ground where it lands. One that is both does everything. It
is played only the first time a card of that name enters in the game, for either player, and only by
the most important card of an update: mythic before legendary, then by mana value. Lands, tokens and
face-down cards never make one, and neither does a countered spell. Entering from elsewhere (a
reanimated legend) is the same entrance from where the card was. While such a spell waits on the
stack a soft light glows behind it. Anything the player has to answer, declaring blockers
and choosing a target included, cuts the entrance short.

- Why: the cards a deck is built around entered like any other; repeating the moment, or playing it
  for four cards at once, would turn it into a wait.
- Guard: `src/board/grandEntry.test.ts` · `src/fx/entryEffects.test.ts` · `src/board/FlyingCardOverlay.test.tsx` · `src/board/impactFx.test.ts` · `src/board/StackZone.test.tsx` · `e2e/animations-play.spec.ts`

### FX-21 · A card just played never shows a plate with its name
A card that leaves a hand or a library the player cannot see travels as its back, in its player's
sleeve, for as long as its picture is on its way, and turns face up when the picture is ready, in the
air or where it landed. It waits for 0.8 s from the moment it was played: then it is shown as its
text, the way a player who chose text cards sees every card, and the picture fades in over it when it comes. A
picture that is ready is there from the first frame. A card the player already knew (from their own
hand, a graveyard, exile, the command zone or the stack) and an ability are never turned down:
without a picture they are their text at once. A compact tile has no room for the text: it waits as
the same back and is then a field of its mana, with its symbols and its name, until its art comes.

The bubble of the stack says the name and the text of a spell from the first moment (STK-10), so the
wait hides nothing the player can answer to, and it holds up neither the board nor a question of the
game (FX-4). A face-down card stays a back with nothing written on it. With reduced motion the
picture fades in instead of turning, and with effects off it is simply there.

The place of a permanent that flies in from a hidden hand is empty until the flight lands on it, as
the stack does it (FX-14); if no flight has come for it in 0.12 s it shows itself.

- Why: the art of a card the client had never seen takes two answers from Scryfall, and in that time
  the card flew and landed as a grey plate with its name: 0.5 s with answers of 0.25 s, 2 s with
  answers of 1 s (user report, 31-dec-2026). A land of an opponent was also drawn in its place while
  its copy was still flying to it. Asking sooner gains nothing, because the client already asks in
  the frame the card arrives in, and the small picture is too small to read.
- Guard: `src/board/playedFaces.test.ts` · `src/board/playedCardArt.test.tsx` · `src/board/CardSlot.flight.test.tsx` · `e2e/played-card-art.spec.ts`

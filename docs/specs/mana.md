# Mana payment

Prefix: `MNA`

Paying a cost is a server loop: the engine sends `GAME_PLAY_MANA` once per payment step, the
client answers with one source (a permanent UUID, a pool colour, the special action or cancel)
and the engine asks again with the remaining cost. The prompt renders as
`web/src/game/feedbackModes/ManaBar.tsx`; the pool is `web/src/game/ManaPoolView.tsx`; the
optional auto-tap solver is `web/src/game/smartManaPayment.ts`, and what it remembers from one prompt
to the next is in `web/src/game/smartManaRun.ts`. That the payment is in-board and
never blocks the board is PRM-1 (`prompts.md`). The guiding principle: **the server decides what
pays; the client sends what the player clicked, and only taps on its own when it is sure.**

### MNA-1 · You pay by clicking your sources; the order names the cost
The remaining cost (localised) is the order read across the board (PRM-18), and it is what gets
announced to screen readers. The dock keeps the buttons and nothing else: no hint naming what can
be clicked, and no colour buttons of its own, because the player taps lands, rocks and creatures on
the board.

- Why: `GAME_PLAY_MANA` carries only `queryType: PLAY_MANA`, never the colours that would pay, so
  the bar has nothing to build colour buttons from; the official client also pays by clicking
  the sources. The hint ("click your mana sources, creatures for Convoke, artifacts for Improvise")
  went with the move to the board: whatever is asking for the payment is on the stack and its legal
  sources are lit, so the sentence repeated what the board was already showing (user request,
  23-nov-2026). What it taught, that creatures and artifacts can be clicked for Convoke and
  Improvise, is lost with it.
- Guard: `src/game/feedback.test.ts` · `src/game/feedbackModes/promptBars.test.tsx` · `src/game/FeedbackDialog.test.tsx`

### MNA-2 · During a payment every permanent you click reaches the server
While a mana prompt is open, a click on any permanent is sent to the server even when the server
did not list it as playable, and the server accepts or rejects it. Combat, target and playable
clicks keep priority over this fallback; outside a payment an unlisted permanent stays inert.

- Why: in the "pay {2} to attack" loop (Propaganda) `canPlayObjects` arrives empty although
  untapped lands and Treasures are on the board, so a player reported that nothing could be
  clicked to pay; the desktop client never gates the click on `isPlayable` (`4acbbb2160`,
  `docs/lessons.md`).
- Guard: `src/board/useBoardPresenter.test.ts`

### MNA-3 · Floating mana is spent by clicking its symbol
Your own pool symbols are buttons: a click spends one mana of that colour. Outside a payment the
pool shows only the colours holding mana (a dash when it is empty); during a payment your pool
shows all six, zeros included. An opponent's pool is never clickable.

- Why: with "Pool mana needs manual use" on (the default, MNA-4) mana already floating is only
  spent when its symbol is clicked, as in the desktop's per-colour pool buttons (`723b17b98e`).
  Six permanent zeros were noise outside a payment, while "I have no blue" is actionable during
  one (`1539207e13`).
- Guard: `src/game/ManaPoolView.test.tsx` · `src/game/ResourceBar.test.tsx` · `src/game/manaPayment.test.ts` · `e2e/mana-payment.spec.ts`

### MNA-4 · Payment preferences are the server's and are re-sent at every game start
The *Mana payment* group of Settings, Gameplay, holds the server's three toggles: pay automatically,
pool mana needs manual use and use the first mana ability when tapping. Whatever changes one, a
switch or a preset, the change is sent at once to every game being played (SET-19), every value is stored
locally, and all of them are sent again when a game starts with a seat the player controls. A
spectator sends nothing.

- Why: they are the same toggles as the desktop's play-area menu and only the engine applies them,
  so the stored choice must reach each new game before its first payment (`723b17b98e`). The send used
  to live in the game menu's own checkboxes, so the same switch in Settings changed nothing in the
  running game, and a spectator who picked a preset sent the modes of a seat they did not have
  (2027-01-01).
- Guard: `src/game/manaPayment.test.ts` · `src/state/store.test.ts` · `src/settings/SettingsModal.test.tsx` · `e2e/mana-payment.spec.ts`

### MNA-5 · The "mana will be lost" warning comes from the server only
"Confirm passing with mana in pool" is a server preference (`confirmEmptyManaPool`). When it is on,
the server asks before priority passes with mana floating and the client renders that ask with
the server's Yes/No; the client never shows a warning of its own, so with the option off a pass
goes straight through.

- Why: a local confirmation dialog duplicated the server's ask; it was removed so the server's
  `GAME_ASK` is the single source of truth (`88e82ae6cf`).
- Guard: `src/game/feedback.test.ts` · `e2e/mana-payment.spec.ts`

### MNA-6 · Special and Cancel are always on the mana bar
The bar always offers *Special Action* (asks the server for a special payment such as Convoke,
Improvise or Delve) and *Cancel*, which abandons the payment: the engine stops the payment loop
on any yes/no answer and the spell or ability is not cast. Escape does the same (PRM-13).

- Why: special payments are not mana abilities, so the server only offers them on request
  (`sendPlayerString('special')`); without a cancel a player who started a cast they cannot
  afford has no way out.
- Guard: none yet (no test clicks either button on the mana bar or asserts what it sends;
  `e2e/complex-costs.spec.ts` clicks Special during Convoke without asserting the answer)

### MNA-7 · Smart payment is opt-in and steps aside when it is not sure
*Smart mana payment* is what the Simple and Balanced presets turn on, and the Simple one is where a
player who has set nothing starts (SET-15), so it is on until they say otherwise. When on, it
taps one source per mana prompt and re-solves at the next one. It does nothing while an answer is
in flight, when the cost holds a symbol it cannot model, or when nothing on your board could cover
the cost (MNA-13).

It stops for the rest of that payment when the player steps in (a click on a source or on floating
mana, or *Special*), when a send fails (the error is shown), when it has nothing to tap, or when its
own tap paid for nothing. How much the cost dropped does not matter: Wild Growth or the three lands
of Urza can make a tap pay for more than the card says. The payment is still the same one after the
engine asks something else in the middle, such as the color of a Mana Confluence, and it stays
stopped if it was. It ends when the engine gives priority again or asks for the cost of something
else.

Beside the plain symbols it pays {W/B}, {C/G}, {U/P} and {G/U/P} (with mana: the life is asked for
before), {S} with a snow permanent, never with floating mana, whose origin the view does not say,
and {2/W} with its color while there is one, or with two of anything. Half of a {2/W} can be paid
and its symbol still reads the same, so that half is remembered.

- Why: the server asks once per tap, so the solver must re-plan at every prompt, and a guess
  that taps the wrong land cannot be undone; the player clicking a source is the way to take
  over (`d92e29804f`, `docs/lessons.md`). The engine spends all the mana of a tap on the cost at
  once (`ManaCostsImpl.assignPayment`), so with "exactly one" a Sol Ring tapped for {3} looked
  like the player taking over and left the last mana to be paid by hand (31-dec-2026). A range did
  not do either, because an aura on a land falls outside it, so what counts is the player's own
  click and not a guess from the cost. The memory used to live in the mana bar, which goes away while
  the engine asks something else, so a payment the player had taken over was resumed on its own
  (31-dec-2026).
- Guard: `src/game/feedbackModes/ManaBar.smart.test.tsx` · `src/game/smartManaPayment.test.ts` · `src/game/smartManaPayment.sources.test.ts` · `e2e/smart-mana-real.spec.ts`

### MNA-8 · Smart payment taps like a careful player, from public information
The solver reads sources from your battlefield's mana abilities (untapped, not summoning-sick
creatures, not phased out; nothing that costs more than the tap, nothing whose mana may only be
spent on something else) and spends floating mana first. The wordings it reads are the symbol runs
(`{G}`, and `{C}{C}` for the two mana of a Sol Ring, whose count it records), the lists of symbols
(`{W} or {U}`), "one mana of any color" and "three mana of any one color" (Gilded Lotus), the lands
of Urza once the three are there, "one mana of any color in your commander's color
identity", "one mana of any of this creature's colors" and the two that ask the board back,
"one mana of any color that a land an opponent controls could produce" (Exotic Orchard, Fellwar
Stone) and "one mana of any type that a land you control could produce" (Reflecting Pool); a
sentence after the mana clause is a bonus, not a restriction, so Path of Ancestry is read and
Cavern of Souls is not. The commander's identity comes from `commandersOf` and
`originalColorIdentity`, with partners united. The two board questions are answered from the
lands in the view, tapped ones included, because "could produce" is about the abilities and not
about being untapped (CR 106.7); "color" drops colourless and "type" keeps it, and while
answering them those same wordings read as nothing, so two Reflecting Pools do not feed each
other. It matches
coloured and hybrid pips, reassigning sources when a greedy pick would strand a later pip;
colourless sources pay generic before coloured ones and any-colour sources are kept for last.
A source that only works under a condition ("Activate only if", as Temple of the False God or the
second color of a Verge) is used only while the server lists that ability as usable, and the mana of
a Powerstone never goes to a nonartifact spell. Lands and rocks go before creatures, which could
attack or block. What your hand can still cast comes before that order (MNA-14). Among equal choices it keeps open
the last producer of a colour an instant or flash card in your hand needs, weighted by the mana
your opponents have untapped, but that reserve never makes a payable cost unpayable. It uses only
your hand, your command zone, your board and the opponents' visible untapped mana.

- Why: `canPlayObjects` is empty in non-cast payments, so sources come from the battlefield
  `rules`; a client-side helper must not use hidden information (`d92e29804f`,
  `docs/lessons.md`). The rule text is the only channel there is: the engine knows the answer
  (`ManaAbility.getProducableManaTypes`) but no `mage.view.*` DTO carries it, and Nexus plays
  against stock XMage servers, so a field added to our fork would arrive empty from
  `beta.xmage.today`. It is safe to parse because the engine builds it from the ability classes'
  own `staticText` and no card text is ever localised, server side or client side
  (25-nov-2026). The commander's identity is not read from `PlayerView.commandList`: that list
  holds a commander only while it waits in the command zone, so the Signet would have stopped
  working the moment the commander was cast. The two board questions were left unread at first,
  on the grounds that their answer moves with what the opponents play and a source that is
  sometimes spent on its own is harder to explain than one that never is; the user asked for them
  to be read anyway, after an Exotic Orchard was the only untapped source left for a black pip and
  had to be tapped by hand (28-nov-2026). The shape copies the engine's own
  `AnyColorLandsProduceManaEffect`, down to its `inManaTypeCalculation` loop guard. Conditions are
  not worked out from their text, because `canPlayObjects` already carries the engine's answer in a
  cast; when it lists no mana at all (an attack tax) the source is left to the player (MNA-13).
  Between a Forest and a Llanowar Elves the random id used to decide (31-dec-2026).
- Guard: `src/game/smartManaPayment.test.ts` · `src/game/smartManaPayment.sources.test.ts` · `e2e/smart-mana-real.spec.ts`

### MNA-9 · Smart payment never spends a pain land on generic while a painless source is open
A source whose tap-for-mana rules deal damage to you or make you lose life (`tapPainOf`; an
enters-the-battlefield "pay life" does not count) pays generic mana only when no painless source
is left. For a coloured pip it is used when no painless source makes that colour: then the damage is
the price of the colour.

- Why: tapping sends only the permanent's UUID, and for a generic remainder the engine fires the
  first usable mana ability without asking, so a Llanowar Wastes tapped for generic could deal
  damage for nothing (`b4f7cd72b9`, `docs/lessons.md`). Any-colour sources being kept for last made
  {W} cost a damage from Adarkar Wastes with a Command Tower open (31-dec-2026).
- Guard: `src/game/smartManaPayment.test.ts` · `src/game/smartManaPayment.hand.test.ts` · `src/game/smartManaPayment.sources.test.ts`

### MNA-10 · X is announced as a number, and only a value in range is sent
The value of X is asked before the payment as an amount prompt (`GAME_GET_AMOUNT`). Confirm is
disabled and the allowed range is flagged while the typed value is outside `[min, max]`, so an
out-of-range answer is never sent. `GAME_PLAY_XMANA` is kept as a Confirm/Cancel prompt, the
desktop's shape, although the 1.4.62 engine never sends it (nothing calls `firePlayXManaEvent`).

- Why: the engine silently re-asks on an out-of-range value (`HumanPlayer.announceX`), so the
  button would look broken; amounts were range-checked in `8fbb005e7b`.
- Guard: `src/game/feedbackModes/GenericDialog.test.tsx` · `src/game/feedback.test.ts`

### MNA-11 · In the v2 table, an opponent's floating mana shows in their panel
Retired 2026-11-23: the Table (v2) interface was removed when every game moved to the one Arena layout; every player's pool shows on their board, and at the foot of their copy in the side panel (MNA-12).

- Guard: none yet (retired)

### MNA-12 · Floating mana covers nothing and nothing covers it
Every pool on screen has room of its own, only while there is mana in it and with no box around it:
no card, pile, hand, name or button shares the place of a symbol, over it or under it. What makes
that room is the layout, never a layer: the pool is not floated over the board. The count of a
colour sits against its own symbol, with more air between one colour and the next than inside the
pair, so a number is never read as belonging to the symbol beside it.

- The player's own pool sits right above the action button, flush with its right edge. It is the top
  of the dock's own column, so it moves up when the dock grows (a second button, a prompt), and the
  stack and its bubble keep clear of it as they do of the dock. The board's cards stop above it even
  when the hand is too short to keep them that high. During a payment the prompt's pool
  takes that same place, so there is one pool and it does not move. The mana orbs land there and
  leave from there, also when the pool is empty.
- In an opponent's column (BRD-36) the pool is a line under the piles, flush with their right end.
  The status row grows by that line and the piles keep their size and their captions whatever mana
  that opponent floats. A very narrow column breaks it in lines of three colours.
- A board drawn whole that is not the player's own (a watched one, or an opponent's in the main area)
  has the pool under its chip, three colours a line, so whose mana it is reads from the name and the
  life over it. The creatures keep clear of it as they do of the chip (BRD-21).
- In the side panel each seat's copy is scaled to fit its slot, which leaves the pool inside it a few
  pixels tall, so that one is not drawn. The mana of the seat has a strip at the foot of the slot, at
  the size the panel reads at. The copy keeps its width and its scale and lays its board out in the
  height that is left (BRD-6), and the slot and the other seats stay where they are. The height
  comes out of the air over the piles, and what that falls short by out of the creatures row, so
  with one line of mana no card changes size or line. The cards only get smaller with the two lines
  of a narrow panel.
- At phone width the pool is a strip of the status row: under it for an opponent, over it for the
  player, to the left of the action button. A payment is made from that same pool.

What passes over the whole board for a moment (an arrow, a card being hovered or dragged) still
passes over the mana too.

- Why: measured on the four-player board at 1920 and 1366 with the panel open, an opponent's pips
  came out 6 px wide inside the copy, against 22 px for the player's own pool on the board
  (17-nov-2026). It went in the head of the copy first, which the user did not want, so it moved
  over the copy itself. The own pool had a line of its own in the bottom row too, centred on it, and
  a player reported not seeing their floating mana any more (issue 145): at 1280×800 the line ran
  under the fan and every symbol had a hand card on top, with 5 or 7 cards, with and without the
  panel. Aligning it to the left was not enough, because seven cards start around x 140, and beside
  the life total it ran into the creatures of a crowded board. Above the button it is clear of the
  cards in every scene measured, and it is where a payment already showed the pool (23-dic-2026).
  In an opponent's column the pool was one more item of the status row and the piles were what gave
  way: with three opponents at 1280×800 one colour already narrowed a column's piles and six left
  them 3 px wide or off the column (user, on a screenshot, 23-dic-2026).
  A watched board had the pool in its bottom row, where it landed on "LIBRARY 84" first (report of
  25-nov-2026) and under the hands of a narrow window later. With an opponent in the main area that
  row is under the player's own hand, and a line laid out over the hand read as the player's own
  mana (user, on a screenshot, 23-dic-2026), so it went to the chip.
  The pools that were floated instead were still wrong on a full board: under the piles the symbols
  landed on up to four cards of a column at 1366×768, over a copy in the panel they covered its piles,
  and with an opponent in the main area the own hand covered five of six symbols at 1280×800. On a
  phone six colours ran over the next seat. The user asked for the rule as it is now (23-dic-2026).
  The copy used to shrink in both directions to leave the strip, so each land tapped for mana drew
  that seat smaller than the ones beside it, with a margin at each side, and spending it drew it
  back (user, on a screenshot, 31-dic-2026). The air over the piles is the room of the own hand,
  and no hand lies over a copy. Taking the height from the two rows of cards alike was tried: at
  1366×768 six pixels less broke the lands of a full board into other lines at each tap.
- Guard: `e2e/mana-payment.spec.ts` · `e2e/arena-board.spec.ts` · `src/game/GameDock.test.tsx` · `src/game/feedbackModes/ManaBar.smart.test.tsx` · `src/board/BoardZone.arenaOwn.test.tsx` · `src/board/manaParticle.test.ts` · `src/board/SpotlightBoard.test.tsx` · `src/board/ArenaBoard.css.test.ts`

### MNA-13 · Smart payment taps what it can read and hands the rest over
Smart payment pays as far as it can instead of all or nothing: it taps the sources that cover the
pips it can cover, and the player finishes the cost by hand. Before it taps anything it checks the
cost against what the board could produce, counting each source for the mana one activation adds
and counting, for the mana they announce, the untapped permanents whose tap-for-mana wording it
could not read. An amount only the board can tell (Gaea's Cradle) or a permanent that makes a tap
add more (Wild Growth) counts as enough. So a cost nothing on the board could cover is still left untouched, while a single unreadable
card no longer freezes the whole payment.

- Why: with two Forests and an Arcane Signet on the board, the auto-payment of a Kodama's Reach
  did nothing at all. The Signet's wording was unreadable, so the feasibility check saw two
  sources against a three-mana cost and returned before tapping even the two Forests it did
  understand; the player tapped all three by hand and read it as the feature being broken (report
  of 25-nov-2026). Partial payment is safe because the mana of a tap the player does not finish
  stays in the pool, where the next prompt spends it, and the "cost did not drop as expected"
  stop of MNA-7 still catches a tap that did not help. The unknown count is what keeps it from
  starting a payment it could never finish, which on an optional cost (an attack tax, a kicker)
  would waste the lands it tapped. They counted as one mana each until a cost that a big rock would
  have covered was left untouched (31-dec-2026).
- Guard: `src/game/smartManaPayment.test.ts` · `src/game/smartManaPayment.sources.test.ts`

### MNA-14 · Smart payment leaves open the mana the rest of the hand can use
Before each tap it looks for the set of cards you could still cast *together* with what the payment
leaves, and only taps a source that keeps that set castable. The best set is the one that spends
most mana; then the one with more cards; then, if an opponent has an untapped source, the one with
more mana at instant speed; then the one with more coloured pips. When several taps keep it, it
takes the one after which more cards are each still castable on their own, then the one that wastes
least mana (a Forest and not a Sol Ring for {1}), then the order of MNA-8,
then the colour the castable cards ask for least, then the colour with most sources left, and the
id of the permanent only when nothing else tells them apart.

What counts as castable: on your own turn, until the end step, every card in hand and your
commander in the command zone with its tax, whatever is on the stack; in your end step and on
another player's turn, only instants and flash. Either half of a split card, an adventure or a
modal double-faced card counts. {X} is priced as one mana. A card whose own ability is being paid
(cycling) does not count. The hand only ever chooses between ways of paying: it never makes a
payable cost unpayable, and it never spends a pain land on generic while a painless one is open
(MNA-9).

A card is priced with what the permanents on the table say about its cost: "Goblin spells you cast
cost {1} less to cast", the type chosen for a Herald's Horn, the tax of a Thalia. Only whole
sentences with a fixed amount are read (`web/src/game/spellCostChanges.ts`), because the server never
sends the changed cost. It does not know about the rest ("for each", "from your graveyard", what a
card says of its own cost, as affinity does), about a land still to be played (the view does not say
whether you have played one), or about abilities of permanents that cost mana.

- Why: with three Plains, a Forest and a Mountain, a Renewed Solidarity ({2}{W}) was paid with the
  three Plains and a Hare Apparent ({1}{W}) stayed in hand with two useless lands open (report of
  31-dec-2026). All basics had the same score and the random id of the permanent broke the tie, so
  it was luck. Mana comes before number of cards because an open land that nothing can use is the
  waste that was reported. The stack does not have to be empty because the question is what the
  lands are good for before they untap, not what can be cast this instant: a spell being paid is
  always on the stack, and an attack tax is paid with a second main phase still to come. The plan
  cannot change its mind between prompts: a tap that keeps the chosen set castable only rules
  other sets out. The search stops at 1024 combinations, cheapest cards first, which keeps a prompt
  at 1 to 3 ms with 36 to 60 sources and 10 to 14 cards (14 ms the first time). With the printed
  costs, a Mirrormind Crown ({4}) paid from five lands could take both Plains and leave a Hare
  Apparent in hand that a Herald's Horn had made cost {W} (report of 1-jan-2027).
- Guard: `src/game/smartManaPayment.hand.test.ts` · `src/game/smartManaPayment.sources.test.ts` · `src/game/spellCostChanges.test.ts`

### MNA-15 · Pointing at a card shows what smart payment would tap for it
While the pointer (or the keyboard) is on a card of the own hand, or on the commander drawn with it,
that the server lists as castable, the permanents smart payment would tap light up in white. The
light goes when the pointer leaves, when the card leaves the hand or when a dialog opens. It is the
whole payment played out by the solver that will do it, with that card no longer in the hand, so
what is lit is what gets tapped. Nothing is lit when smart payment is off, because then the player
chooses.

It lights what the payment would do, not what the card needs: if a Treasure has to be sacrificed
the lands are lit and the Treasure is not (MNA-8, MNA-13), and with {X} or a delve that can be used
(MNA-17), which smart payment leaves to the player, nothing is. The price is the one MNA-14 gives the card, of the main half of
a card with two; a reduction MNA-14 cannot read or a kicker is not known before casting. In
those cases only the hint is off: the payment is planned again with the cost the server asks for.
On a phone there is no pointer, so there is no preview.

- Why: asked for as MTG Arena does it, in white (31-dec-2026), so the player sees before casting
  whether the lands they want to keep are the ones that go. White is the one colour no other state
  of a card has (BRD-70).
- Guard: `src/game/smartManaPayment.hand.test.ts` · `src/game/smartManaPayment.sources.test.ts` · `src/board/useBoardPresenter.test.ts` · `src/board/CardSlot.test.tsx` · `e2e/mana-preview.spec.ts`

### MNA-16 · Smart payment uses the Signets
A permanent that asks for generic mana to make mana (`{1}, {T}: Add {U}{B}`) is tapped when the cost
cannot be paid without it, or when using it leaves more mana of the hand castable. The engine then
asks for its {1} with a prompt of its own, named after the Signet, and that one is paid with a source
the rest of the cost can do without. A Signet can pay for another one: the second is tapped while the
first is asking for its cost. Lands with several of these abilities (Cascade Bluffs) are left to the
player, because tapping one opens a choice.

- Why: with two Forests and a Dimir Signet nothing was paid of a {3} (31-dec-2026). The order matters
  because the engine spends the mana of a tap at once on the cost that is open, takes generic mana in
  a fixed order (`ManaCostImpl.assignGeneric`) and lets float only what does not fit; the tests check
  the solver against every possible order on random boards. At most four Signets are considered,
  because every order of using them is tried.
- Guard: `src/game/smartManaPayment.sources.test.ts` · `e2e/smart-mana-real.spec.ts`

### MNA-17 · Smart payment leaves delve, convoke, improvise and assist to the player
When the spell being paid has one of them and there is something to use (a card in your graveyard, an
untapped creature, an untapped artifact; assist always), smart payment taps nothing. With nothing to
use, the spell is paid like any other.

- Why: a Treasure Cruise with nine Islands had eight tapped before *Special* could be pressed. How
  much to exile is the player's decision, and it comes with the lands: once one of these has been
  used the engine takes no more mana abilities (`AlternateManaPaymentAbility`), so tapping first and
  asking later is not a way out (31-dec-2026).
- Guard: `src/game/smartManaPayment.sources.test.ts` · `e2e/smart-mana-real.spec.ts`

### MNA-18 · A source that does not untap is tapped only when the cost needs it
Mana Vault, Basalt Monolith and the like ("doesn't untap during your untap step") are left alone while
anything else can pay. When they are needed they go first, so that no land is tapped for mana they
already make.

- Why: a Mana Vault was tapped for {1} with a Forest open, which wasted two mana and left it tapped
  for the rest of the game (31-dec-2026).
- Guard: `src/game/smartManaPayment.sources.test.ts`

### MNA-19 · The mana undo stands beside the floating mana, and only when it does something
"Undo mana" is drawn next to the player's own floating mana while pressing it would give that mana
back: the server has a state saved for the player (`statesSavedSize > 0`), the stack is empty, the
player has priority and mana floating, and there is no prompt, payment, attack or block being
declared, request dialog, rollback vote or finished game. A spectator and a player looking at an
earlier moment of the game never have it. It is no longer in the rewind dialog, which only rewinds
turns.

One press takes back every mana made since the player's last play (a land, a spell, an ability, a
pass), not one land at a time: three lands tapped untap together. Mana that was already floating
before that play stays. The tooltip says so. A mana ability the engine cannot undo clears what was
saved, and the button goes. A source that made no mana leaves nothing floating, so there is no button.

On the desktop it is to the left of the pool, which does not move. With four colours or more both do
not fit in the dock and it goes on a line over them. At phone width it takes the gap between the
chip and the piles, under the line of the pool: nothing moves, and a long name is shortened.

Once pressed it is disabled until the server answers, and nothing on the board changes until then. If
the answer leaves the mana where it was, the button is usable again; it never shows an undo that did
not happen.

- Why: the undo was a box in the rewind dialog, always there, and Darío had never got it to do
  anything (1-jan-2027). Most of the time there was nothing saved. When there was, a 1.4.63 server
  answered with the view from before the undo: `GameImpl.undo` runs on the thread of the request, and
  there `GameSessionPlayer.getGameView` hands out the last view it had sent, so three Forests stayed
  tapped on screen with the mana already gone. After such an answer the client replies to the priority
  with the id of the game, which is no card, player or target; `HumanPlayer.priority` takes it as no
  action and asks again with the real state. Nothing is passed by it. With nothing saved the server
  sends nothing at all. Attackers and blockers also save a state, with the same counter, which is why
  a declaration being made hides the button.
- Guard: `src/state/manaUndo.test.ts` · `src/game/ManaUndoButton.test.tsx` · `src/game/RollbackDialog.test.tsx` · `e2e/mana-undo.spec.ts`

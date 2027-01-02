# Decks

Prefix: `DCK`

The deck screens: the gallery (`web/src/decks/DecksGallery.tsx`) and the deck editor
(`DeckBuilder.tsx`): its catalogue drawer (search grid and filter bar `ArenaFilterBar.tsx`,
suggestions), its five views of the deck (Piles, drawn with `ArenaCardStacks.tsx`, and Text, Table,
Grid and Images, drawn with `DeckCardsView.tsx`, all from the columns of `stackColumns.ts`), the
sideboard band and the card panel. Until 2026-10-28 the piles lived in a separate screen, `DeckStacksEditor.tsx` (DCK-5).

### DCK-1 · The views that draw cards have a card size slider up to 200%
Piles, Grid and Images have a "Card size" slider in the toolbar's Display menu, the same control the
catalogue shows in its filter bar (label, range input, value as a percentage). It goes from 50% to
200% in steps of 10%, 100% by default. It scales the cards of the main deck and of the sideboard
alike: tile width, the peek height of each stacked card and the column width grow and shrink
together, so a stack stays readable at every size, and the columns wrap instead of making the page
scroll sideways. Clicking, Shift-clicking and the copy-count badge behave the same at every size. The
value (`deckStacksScale`) is a player setting kept across sessions.

- Why: at the default size a 60-card deck's columns are small to read on a large screen, and the
  deck builder already let players choose a card size; the user asked for the same in the stacks
  view, up to 200% (2026-10-24).
  In the menus rework of 2026-12 the sideboard became part of the same page, so one size serves both.
- Guard: `src/decks/DeckEditorToolbar.test.tsx` · `src/state/persistence.test.ts` · `e2e/deck-editor-piles.spec.ts` · `src/decks/DeckBuilder.test.tsx`

### DCK-2 · Picking a deck file imports it and clears the picker, so the same file can be picked again
Importing a deck or restoring a backup from a file picker reads the file, applies it, and then
empties the picker. The picker is emptied even when the read fails, and the same file can be picked
again straight after. A failed read never surfaces as an unhandled error.

- Why: the report of 22 Oct 2026 (app 0.5.0): the handler read the input's `currentTarget` after
  `await`, when React has already cleared it, so every pick threw `TypeError: Cannot set properties
  of null` and the picker kept its value.
- Guard: `src/decks/DeckImportModal.test.tsx` · `src/decks/ImportDeckDialog.test.tsx` · `src/decks/DecksGallery.test.tsx`

### DCK-3 · The hover preview shows the whole card, the same in every deck screen
Hovering a card in the deck builder, the construct screen, the draft or the sideboard shows one
enlarged preview (`DeckHoverPreview`): the whole card, never cropped, up to 420 px wide and never
wider than half the window or taller than the window, with both faces side by side for a
double-faced card. It opens beside the hovered card, on the side with room, and stays inside the
window. Its styles live only in `DeckHoverPreview.css`. One exception: in the editor, hovering a card
of the deck or the sideboard shows it in the card panel (DCK-10) instead, in every view, so the
floating preview does not cover the deck; it still opens for the catalogue.

- Why: each screen kept its own copy of the preview markup and of the global
  `.arena-floating-preview` rules. When the deck builder preview grew to 420 px (`a594f15186`),
  the draft screen's `img { max-width: 255px }` still applied, so every deck builder preview showed
  a 255 px strip of the card cropped by `object-fit: cover` inside a 420 px frame. The position also
  assumed a 255 px preview, so the larger one could cover the hovered card or leave the window.
- Guard: `src/decks/DeckHoverPreview.test.tsx` · `src/decks/hoverPreviewCss.test.ts` · `src/decks/DeckBuilder.test.tsx`

### DCK-4 · On a touch screen the actions of a deck line are always shown
Each line of the deck has its actions (one copy more, one copy less and the card's menu) shown without a
hover on a screen that has no hover. On a pointer device they stay hidden until hover or keyboard focus,
as before.

- Why: the actions only appeared on hover or focus-within, so a phone player could not reach them (the
  review of 2026-10-25). Offering an alternative to a hover gesture is the rule in ACC-9.
- Guard: `e2e/decks-touch.spec.ts`

### DCK-5 · One deck editor with five views
The gallery opens a deck by clicking its cover. The editor is one page: a header over the cover's art,
the numbers (DCK-10), a toolbar and the deck. The header holds the way back to My decks, the editable
name, the format selector, the deck's colours, the main and sideboard counts, the legality ("Legal in
<format>" or what is wrong; clicking it opens the issue list) and the save state (saving, saved,
failed with retry); then Sample hand, Import, Export and Done. The toolbar stays in sight while the
deck scrolls. It holds "Add a card" (DCK-38), the catalogue toggle (DCK-12), the view (Text, Table,
Piles, Grid, Images), Group and Sort (DCK-6, DCK-25) and the Display menu with what the current view
offers: copies (DCK-8), card size (DCK-1), separate creatures (DCK-16), text layout (DCK-25) and the
card language. Text and Table list one line per card; Grid draws whole cards in the groups; Images
draws every card in one run, without groups. Everything the editor offers is reachable in every view:
server and XMage format issue banners with repair, commander and partner, printings, cover, custom
art, curve, basic lands, the deck inspector, suggestions, dropping a deck file. The view is a player
setting (`deckEditorView`, default Piles) kept across sessions; a List saved by an older version
opens as Text.

- Why: the review of 2026-10-28 found two screens for one job with different features (the stacks
  screen had no curve, validation, commander, printings or cover; the builder had no piles), and a
  builder that gave the catalogue 70% of the width while the deck showed one card; the user asked
  to implement the single editor of that review.
  In the menus rework of 2026-12 the user asked for several ways to see the deck, as deck sites offer,
  keeping every function the editor had.
- Guard: `src/decks/DeckEditorTopBar.test.tsx` · `src/decks/DeckEditorToolbar.test.tsx` · `src/state/persistence.test.ts` · `src/decks/DecksGallery.test.tsx` · `src/decks/DeckBuilder.test.tsx` · `e2e/deck-editor-piles.spec.ts`

### DCK-6 · Piles group by type, mana value, colour, rarity or freely
Group picks how the main deck splits into piles, or into sections in Text, Table and Grid: Type (creatures, planeswalkers,
instants, sorceries, artifacts, enchantments, lands, other, as today), Mana value (one pile per
value 0 to 5, then 6+, with lands in their own last pile), Colour (white, blue, black, red, green,
multicolour, colourless, then lands), Rarity (mythic, rare, uncommon, common, then any other) or
Free (DCK-7). A pile with no cards is not drawn, except in Free. Sort orders the cards inside a
pile: by mana value then name (default) or by name; in Mana value grouping the mana value sort
orders by type, then name. The sideboard band is grouped the same way, except in Free, where it is
a single pile. In a commander format the commander and partner are a fixed first pile,
"Commander", in every grouping. Group and Sort are player settings (`deckStacksGroup`, default
Type; `deckStacksSort`, default mana value) kept across sessions.

- Why: player feedback of 2026-10-28 ("it needs free stacking, ability to stack by type, cmc, and
  free"); XMage desktop's deck editor (`DragCardGrid`) offers the same choice (No Sort, Card Type,
  Mana Value, Color, Rarity…), so players coming from it expect it.
- Guard: `src/state/persistence.test.ts` · `src/decks/stackColumns.test.ts` · `src/decks/DeckEditorToolbar.test.tsx` · `src/decks/DeckBuilder.test.tsx` · `e2e/deck-editor-piles.spec.ts`

### DCK-7 · Free piles belong to the deck and travel in its .dck file
In Free grouping the main deck is drawn as the deck's own named piles, in the player's order.
Dragging a card moves the one copy that was dragged, so the copies of a card can sit in different
piles (each pile shows the copies it holds); the card panel's "Move to pile" moves every copy of the
card at once. Dropping on the trailing "+ New pile" column creates "Pile N" holding what was
dropped. A pile's name is edited in place from its header, and an empty
pile shows a remove button. A card that has no pile yet (just added, or the deck has piles from
before it) waits in a leading "Unsorted" pile that is drawn only while it holds cards. The first
time a deck is shown in Free, its piles are seeded from the Type grouping, once every card's
data has arrived; if the player makes a pile before that, their piles are kept and nothing is
seeded. The piles are saved with
the deck (`DeckV2.stackPiles`). Exporting to .dck writes XMage's layout lines: `LAYOUT MAIN:` with
one row and one column per pile, settings `(NONE,false,50)` and one `[SET:NUMBER]` per copy, and
`LAYOUT SIDEBOARD:` with the sideboard as one pile. When a card of the main deck or the sideboard has no
printing (no set code, or no card number, or number 0), the layout lines are left out of the export, so XMage never reports a count
mismatch; the piles stay in the app. Importing a .dck whose `LAYOUT MAIN:` has sort
`NONE` rebuilds the piles from it (rows read top to bottom, columns left to right, empty stacks
skipped, named "Pile 1", "Pile 2"…); any other layout line is ignored, as before.

- Why: free stacking is only worth arranging if it is kept; XMage desktop stores its arrangement in
  the same `LAYOUT` lines (`XmageDeckExporter`, `DckDeckImporter`), so a deck keeps its piles
  between both clients, and `parseDck.ts` used to drop those lines.
- Guard: `src/decks/parseDck.test.ts` · `src/decks/DeckImportModal.test.tsx` · `src/decks/useDeckMutations.test.ts` · `src/decks/stackColumns.test.ts` · `src/decks/stackPiles.test.ts` · `src/decks/ArenaCardStacks.test.tsx` · `src/decks/DeckBuilder.test.tsx` · `e2e/deck-editor-piles.spec.ts`

### DCK-8 · Copies are drawn one by one or together
Copies picks how repeated cards stack: Separate (default) draws every copy as its own card, each a
few pixels under the previous copy of the same card, while different cards step down by the height
of the title strip, so a pile's height shows how many cards it holds; Together draws one card per
distinct card. In both, the front copy of a card with more than one copy shows "×N". Copies is a
player setting (`deckStacksCopies`) kept across sessions.

- Why: the review of 2026-10-28: twenty Mountains were one tile with "20x", so a pile's height
  said nothing about its weight; XMage desktop draws every copy.
- Guard: `src/state/persistence.test.ts` · `src/decks/DeckEditorToolbar.test.tsx` · `src/decks/ArenaCardStacks.test.tsx` · `src/decks/stackLayout.test.ts` · `src/decks/DeckBuilder.test.tsx` · `e2e/deck-editor-piles.spec.ts`

### DCK-9 · Cards move by dragging, and every drag has a click, key and touch equivalent
A card of the deck can be dragged: between piles in Free (DCK-7), from the main deck to the sideboard
and back (one copy), from the catalogue onto a pile or the sideboard (adds one copy there) and from
the deck onto the catalogue (removes one copy). Clicking a card selects it (a ring) and shows it in
the card panel (DCK-10), whose buttons do the rest: −1, +1, move to the other zone, change printing,
use as cover, custom art, remove all, commander and partner in commander formats, and in Free, Move
to pile (each pile, plus New). Right-click opens a menu for that card with the same actions, plus
adding several copies at once; the menu and the panel show the key of the actions that have one. On
the selected or hovered card "P" changes the printing, "S" moves one copy to the other zone, "+" adds
one and "-" or Delete removes one; the keys do nothing while a field, a menu or a dialog has the
focus. Shift+click still moves one copy to the other zone. On a touch screen a tap selects and the
panel (the action sheet on a phone, DCK-14) is how a card is changed.

- Why: the review of 2026-10-28: the stacks screen's actions (click −1, right-click +1,
  Shift+click move) lived only in a hint line and nothing could be dragged. Selecting first gives
  every card action one visible place, and keyboard and touch get the same reach as a drag (ACC-9).
  Right-click added one copy until the user asked for a menu there (2026-12).
- Guard: `src/decks/CardFocusPanel.test.tsx` · `src/decks/ArenaCardStacks.test.tsx` · `src/decks/DeckBuilder.test.tsx` · `e2e/deck-editor-piles.spec.ts`

### DCK-10 · The card panel shows one card, and the deck's numbers sit above the deck
The editor's left panel shows, in every view, the selected card, else the last hovered card, else the
deck's cover: the whole card, its name, printing and its counts in the main deck and the sideboard,
then the actions of DCK-9 and any issue the card has (not implemented in XMage, not legal). Above the
deck a line shows the number of spells (creatures included) and lands, the average mana value and, once
games have been played with a deck of that name, its win rate. "Deck stats" opens the rest: the mana
curve of the main deck's non-land cards (0 to 6+), each colour's mana symbols beside the lands that
make it, the record and the latest results of the games kept in the match history, and a button that
opens the deck inspector. Basic lands are added from the catalogue (DCK-12), not from the numbers.

- Why: the review of 2026-10-28: the curve, pips and basic lands pushed the deck list off the
  screen in the old builder, and the stacks screen showed none of them.
  In the menus rework of 2026-12 the user asked for spells instead of creatures and spells apart, the
  win rate of the deck, and no land editing inside the numbers.
- Guard: `src/decks/CardFocusPanel.test.tsx` · `src/decks/DeckStats.test.tsx` · `src/decks/DeckBuilder.test.tsx`

### DCK-11 · A card whose data is still loading waits in a Loading pile
Until a card's Scryfall data arrives it is drawn as a card-shaped placeholder with its name, in a
"Loading…" pile that comes first in every grouping except Free, where the card keeps its own pile
(or "Unsorted") and waits there as a placeholder; it never goes to "Other", which holds only cards whose type
line is known and fits no other pile. A card counts as loaded once its type line is known. Deck
cards are fetched ahead of catalogue images, in the order they are listed and in batches (DCK-37). A failed fetch is retried
for about a minute (after 1, 10, 20 and 30 s), which covers a Scryfall rate-limit window. A rejected
Scryfall request (a TypeError: the browser reports a throttled answer as a network error) opens a pause
that holds background requests only: one window at a time, 2 s, doubling to 30 s while requests keep
failing, and reset by any response. Urgent requests are not held by it. The lookups of an import or a
resolve are urgent too, because the user is waiting for them, and a background request that an urgent
caller asks for is promoted to urgent. A card whose data still cannot be fetched stays in the Loading
pile and is tried again the next time the deck changes. The numbers of DCK-10 count only loaded cards
and say how many are still loading.

- Why: the review of 2026-10-28: while the Scryfall queue loaded, 36 of 60 cards sat in "Other"
  without images and the curve and colour share were wrong, which read as a classification bug.
  The cause: deck metadata waited at the back of the Scryfall queue behind every catalogue tile, and
  a failed fetch was dropped without a retry. Urgent requests were also queued last-in first-out, so
  the first cards of a deck were sent last and fell into a Scryfall 429 window; Scryfall's 429 has no
  CORS header, so the browser reports it as a TypeError and the queue never paused, and three quick
  retries (about 7 s) ended before the window (25 to 60 s) closed. The first pause that fixed this
  re-armed on every failure, so an unreachable Scryfall serialised the whole queue at one request per
  2 s and held the import's own lookups: the CI run of 2026-10-28 failed the import wizard's
  5 s budget after three unrouted printing lookups (see `docs/lessons.md`).
- Guard: `src/decks/stackColumns.test.ts` · `src/decks/DeckStats.test.tsx` · `src/decks/ArenaCardStacks.test.tsx` · `src/decks/DeckBuilder.test.tsx` · `src/decks/useDeckMetadata.test.ts` · `src/decks/importResolve.test.ts` · `src/cards/scryfallClient.test.ts` · `src/decks/useDeckMutations.edits.test.ts`

### DCK-12 · The catalogue opens above the deck
The catalogue (Search, Suggestions and Basic lands tabs) opens in the toolbar, across the page and
above the deck, with "Card search"; the same button or its close button shuts it. Before a search it
takes only the height of its filters. Whether it is open is a player setting (`deckEditorDrawer`,
default closed) kept across sessions. Dragging a deck card onto it removes one copy (DCK-9).

- Why: the review of 2026-10-28: the catalogue took about 70% of the width at all times, listing
  the whole card pool alphabetically, while the deck being built showed one card.
  In the menus rework of 2026-12 it stopped being a side drawer: the user did not want a menu opening
  at the side, and "Add a card" (DCK-38) covers the common case.
- Guard: `src/state/persistence.test.ts` · `src/decks/DeckEditorToolbar.test.tsx` · `src/decks/DeckBuilder.test.tsx` · `e2e/deck-editor-piles.spec.ts`

### DCK-13 · The sideboard is a band under the main deck
The sideboard is a band under the main deck, in the same view and at the same size (DCK-1, DCK-5), and
the page scrolls through both. Its header shows its count, against the format's limit when it has one
and in a warning colour above it, and a button that folds the band to its header. A folded band still
takes drops on its header, and its count updates. Cards are dragged in and out of it (DCK-9).

- Why: the old stacks screen drew the sideboard as a 250 px column of names that did not stack
  like the deck, and left half the screen empty (review of 2026-10-28).
  At 1440×900 a 60+15 deck gave the band more height than the main piles (about 290 px); the cap is
  what prevents that.
  In the menus rework of 2026-12 the page scrolls as a whole, so the band no longer needs the cap that
  kept it from taking the piles' room.
- Guard: `src/decks/DeckBuilder.test.tsx` · `e2e/deck-editor-piles.spec.ts`

### DCK-14 · On a phone the editor shows the deck first
Below 700 px of width the editor stacks: a top bar with back, the name, the format with counts and
legality, and a "⋯" menu (Import, Export, Sample hand, the view, card language); a Main | Sideboard
switch; the Group choices as a row of chips that scrolls sideways; the piles, which scroll
sideways; and a bottom bar with "+ Add cards", which opens the catalogue as a full-screen sheet, and
"Deck stats", which opens the numbers. Tapping a card opens an action sheet with the card, its counts and
−1, +1, To sideboard or To main, and Move to pile in Free. The app's bottom navigation and the
credits never cover the piles or the sheet. The five views of DCK-5 are items of the "⋯" menu, and the
zone switch and the chips serve them all.

- Why: the review of 2026-10-28: on a 390 px phone the stacks screen showed only the search panel,
  and the footer and credits covered the sideboard.
- Guard: `e2e/deck-editor-phone.spec.ts` · `src/decks/DeckBuilder.test.tsx`

### DCK-15 · Piles also group by colour identity and by EDH power level
Group also offers Colour identity (white, blue, black, red, green, multicolour, colourless, by the
card's colour identity, lands included, so a Commander deck sorts by what its commander allows) and
EDH power (one pile per level, labelled "EDH: n", lowest first). The power level is the same
heuristic XMage desktop uses (`CardViewEDHPowerLevelComparator`): the highest of the points its
rules text, keywords, types and name earn, ported rule for rule (mana value plays no part). A card whose data is still loading waits in the
Loading pile (DCK-11).

- Why: XMage desktop's deck editor groups by Color Identity and EDH Power Level as well
  (`DragCardGrid.Sort`); the first version of the piles left both out (2026-10-28),
  and the user asked to implement what was missing.
- Guard: `src/decks/edhPowerLevel.test.ts` · `src/decks/stackColumns.test.ts` · `src/state/persistence.test.ts` · `src/decks/DeckEditorToolbar.test.tsx`

### DCK-16 · Creatures can get their own row of piles
In Piles, "Separate creatures" (in the Display menu, off by default like XMage desktop) draws the main deck in two
rows: the creatures in the first row and every other card in the second, both rows grouped the same
way. It applies to every grouping except Type (which already gives creatures their own pile) and Free.
It is a player setting (`deckStacksSeparateCreatures`) kept across sessions. The sideboard band
stays one row.

- Why: XMage desktop's "Puts creatures in separate first row" (`DragCardGrid`, the
  `separateCreatures` flag of its `.dck` layout settings); the user asked to implement what the
  first version left out (2026-10-28).
- Guard: `src/state/persistence.test.ts` · `src/decks/stackColumns.test.ts` · `src/decks/DeckEditorToolbar.test.tsx` · `src/decks/DeckBuilder.test.tsx`

### DCK-17 · A new deck left without cards is not kept
"Create deck" opens the editor on a new deck that stays a draft until it gets its first card, in the main
deck, the sideboard or as commander. Leaving the editor while it still has none deletes it instead of
saving it, whatever its name or format; a draft left behind by closing or reloading the page is deleted
the next time My decks opens. Once it has had a card it is a normal deck and is kept,
even if it is emptied later, and an empty deck that was not just created is never removed.

- Why: opening "Create deck" only to check whether a card is implemented left an empty "Deck N" in My
  decks every time (report of 2026-10-31).
- Guard: `src/decks/DecksGallery.test.tsx` · `src/decks/DeckBuilder.test.tsx` · `e2e/decks-gallery.spec.ts`

### DCK-18 · A colour chip shows cards of that colour and the lands that make it
In the editor's search, picking one or more colour chips (white, blue, black, red, green) shows cards
whose colours are all among the picked ones, and lands whose colour identity is among them and not
empty, that is, lands that make one of the picked colours. Colourless cards and lands that make none of
those colours are left out. The colourless chip shows them on its own: colourless cards that are not
lands, and lands whose colour identity is colourless, so a land that makes coloured mana (Abandoned
Campground) stays out of it. Suggestions filter the same way by colour identity.

- Why: picking only red listed colourless lands that make no red (Abandoned Air Temple, Academy Ruins)
  and colourless artifacts first, because a colourless card's colours are always "within" any pick
  (report of 2026-10-31). MTG Arena's colour filter keeps colourless cards behind their own chip too.
  The colourless chip listed every land, coloured ones included, because no land has a colour (report of
  2026-11-06).
- Guard: `src/decks/filterQuery.test.ts` · `src/decks/filterMatch.test.ts`

### DCK-19 · My decks judges a deck as the editor does, and says why it is not legal
A deck's format badge in My decks takes XMage's DeckValidator verdict, the same one the editor shows and
the server applies at a table, whenever the proxy is connected and the format has a validator; the local
check against Scryfall's legalities is only the fallback without it. Each saved version of a deck is
validated once, one deck at a time. A deck that is not legal shows a warning under its name in place of
its format, with its card count when it is short, and every reason on hover and to screen readers.

- Why: a Commander deck led by Gargantos, the Endbringer was legal in the editor and not legal in My
  decks, with nothing on screen saying why (report of 2026-11-01). The list only ran the local check, and
  Scryfall marks every card of a set that is not out yet (Gargantos and The Darkhold, out 2027-04-09) as
  not legal in every format, while XMage, which implements them, accepts them.
- Guard: `src/decks/deckLegality.test.ts` · `src/decks/DecksGallery.test.tsx`

### DCK-20 · Exporting opens a window to copy the deck, and downloads only on request
Exporting a deck, from the editor on any screen size or from My decks, opens a window with the deck
written in the chosen format (Arena, .dck, Plain, .dek), which can be changed there. Copy puts the text on the clipboard and
the button says it was copied for a moment; when the browser refuses the clipboard, the text is selected
so it can be copied by hand. Download saves the file in that format, and nothing is downloaded or copied
until one of the two is pressed.

- Why: every export copied the deck and downloaded a file at once, so a player who only wanted to paste
  the list got the browser's "where to save" window each time; and in the editor, telling the player the
  copy worked rewrote the text of whatever had focus, which after the menu closed was the page itself,
  so the whole app was replaced by "Copied!" (report of 2026-11-01).
- Guard: `src/decks/DeckExportDialog.test.tsx` · `src/decks/DecksGallery.test.tsx`

### DCK-21 · The editor's search shows cards only once there is something to search for
Opening the editor's Search tab asks Scryfall for nothing: the grid says, across its whole width, to type a
name or pick a filter, and the count and load-more footer are hidden until there is a search, which then
reads "175 of 8,027 cards".
Typing a name, or picking any filter (colour, mana value, type, rarity, keyword, power, toughness or
set), runs the search; the deck's format and the sort order alone do not. Clearing the name and every
filter empties the grid again.

- Why: the grid loaded the whole of `game:paper -t:basic` with its images every time the editor opened,
  while most players import their decks and never use it (report of 2026-11-01). Every tile is a Scryfall
  image the player did not ask for.
- Guard: `src/decks/filterQuery.test.ts` · `src/decks/SearchPanel.test.tsx`

### DCK-22 · Every filter with a list of values is a dropdown
In the editor's filter bar, mana value (All, 0 to 6, 7+), card type and sort order are dropdowns, and in
the advanced filters so are rarity, keyword, set and the comparison (≥, =, ≤, >, <) of power and
toughness. All of them open the shared list of CTL-1, anchored under its button and as wide as its content;
a menu that would run past the filter bar opens toward the left, as does the card language menu. Mana
value, sort order, set and the comparisons pick one value and close; card type, rarity and keyword keep
several picks (the menu stays open and each value toggles; several types are searched as one OR group,
`(t:creature OR t:artifact)`), and the set dropdown has a search box over every paper set by code and
name (Scryfall's set list, loaded the first time the advanced filters open, without tokens, memorabilia
or digital-only sets). Picking a set applies it and closes the menu; Enter in the search applies a set
typed by its name by its code, and anything else as typed. The keyword dropdown lists the 24 common
keywords and has a search box over every keyword ability Scryfall knows, by English or translated name;
Enter picks the first match, a picked keyword outside the common list stays on top, and a keyword of two
words is searched as one phrase (`keyword:"first strike"`). A search box with no match says so. A
dropdown that filters is highlighted and names what it filters by ("Creature +1" for two types); "Any"
(or All) clears it. Escape or a click outside closes an open menu.

- Why: eight mana value chips and eight type chips took three rows of the narrow search column, the
  rarity letters sat off-centre, the keyword chips needed a "More" toggle, and the eight quick set chips
  only covered sets from 2023 and 2024; a native `datalist` for the set looked different in every browser
  and showed no list at all in Chrome until typing, and the native selects opened a different menu from the
  custom ones (reports of 2026-11-01 and 2026-11-06).
- Guard: `src/decks/ArenaFilterBar.test.tsx` · `src/decks/filterQuery.test.ts`

### DCK-23 · My decks has no equipped deck and no selection: a click opens, the menu does the rest
Neither My decks nor the editor has an Equip button, and no deck carries an "Equipped" mark: the deck
you play is the one you pick when you create a table, join one or change deck in the waiting room, and
the lobby shows no "Playing with" badge. The last deck sent to a table is still kept as the deck in play,
for the deck tracker, the mulligan help and the match history, and as the dialogs' starting suggestion.
A click on a deck opens it in the editor. A right click, or the three dots under its cover (always
visible on touch screens), opens its menu: Edit deck, Rename, Duplicate, Export and Delete. The decks that
come with the app have no Rename and no Delete, and are duplicated before they are edited. A duplicate is
named after its deck, "Burn (copy)". A popular deck
opens its preview on click, and its menu has Copy to my decks and Export. Creating a deck, importing one
and the backup of every deck are in the bar at the top, and there is no bar at the bottom.

- Why: the server never reads an equipped deck (every join carries the deck picked in its dialog), so
  equipping only changed which deck the dialogs preselected, and players who equipped one deck and
  picked another believed they had played the wrong one (report of 2026-11-12). A bar at the bottom for
  the selected deck was far from it and took room from the covers (menus rework of 2026-12).
- Guard: `src/decks/DeckBox.test.tsx` · `src/decks/DecksGallery.test.tsx` · `src/decks/DeckEditorTopBar.test.tsx` · `e2e/decks-gallery.spec.ts`

### DCK-24 · The editor's search can look for words in the rules text
The advanced filters of the editor's search have a "Rules text" field. Each word typed there must appear
in the card's Oracle text, and a phrase in quotes must appear as it is; each one becomes a Scryfall `o:`
term (`"enters tapped" draw` searches `o:"enters tapped" o:"draw"`). Text in the field is enough to start
a search (DCK-21), Clear empties it, and a hint under the field says the text is matched in English,
because Scryfall's Oracle text is English only. The suggestions panel, which filters a fixed list, has no
such field.

- Why: finding cards by what they do (draw, sacrifice, "enters tapped") needed Scryfall syntax typed by
  hand in the name box, while other deck builders offer the field (report of 2026-11-06).
- Guard: `src/decks/filterQuery.test.ts` · `src/decks/ArenaFilterBar.test.tsx` · `src/decks/SearchPanel.test.tsx`

### DCK-25 · Every view groups and sorts like Piles
Text, Table and Grid show the same Group as Piles (Type, Mana value, Colour, Rarity, Identity, EDH
power, Free) and Sort (mana value or name); Images draws no groups, so its Group is disabled. The
grouping is one setting for every view, so switching between them keeps it; Free shows the deck by its
own piles. Text flows its sections in columns, or in one column when the Display menu says so
(`deckTextOneColumn`, a player setting): a section is never split between columns, and a card's name is
never covered by its cost. The commander sits above the groups in every view. Grouping by rarity uses
each card's rarity from Scryfall.

- Why: List view only grouped by type, the horizontal list always used fixed mana value columns about
  95 px wide where the cost covered the name, grouping by rarity left a whole deck in one "other" column
  because card details dropped the rarity, a long group in the horizontal list was squeezed over the
  next row, and the board's `.commander-badge` style pulled the list's
  crown on top of the commander's name (report of 2026-11-06).
- Guard: `src/decks/DeckEditorToolbar.test.tsx` · `src/decks/deckCardOps.test.ts` · `src/decks/ArenaCardStrip.test.tsx`

### DCK-26 · An import never calls a card missing because Scryfall did not answer
When an import or a resolve has cards XMage did not place, it asks Scryfall about them by name (and by
set for "A specific set"; a split card by its first face) in batches of up to 75 per `/cards/collection`
request, and looks a card up on its own (exact name, then fuzzy, or the release-ordered search of
"Oldest printing") only when the batch reports it not found or did not answer. A name the
batch does not find is first asked again as an alternate name (DCK-35), many names per search. The
answers are cached like single lookups, so a second import of the same cards asks Scryfall nothing.
Requests to the endpoints Scryfall limits to 2 per second (`/cards/search`, `/cards/named`,
`/cards/random`, `/cards/collection`) are at least 500 ms apart, while the rest of the API keeps its 150
ms spacing and is not held behind them. A 429 pauses every
request for its `Retry-After`, or for Scryfall's full 30 s block when it has none, and a 503 for its
`Retry-After` or 2 s; the request is then sent again, up to three attempts. A card Scryfall did not
answer for (throttled past every attempt, offline, or an HTTP error other than 404) is not listed under
"Not found": the review lists it under "Scryfall did not answer", says the card stays in the deck as
written, and offers to try again, which resolves the deck again from the cache and asks only for what
is still unknown.

- Why: importing a 100-card deck whose names XMage did not resolve fired one rate-limited request per
  card at 150 ms; Scryfall answered 429 and blocked for 30 s, the 2 s back-off spent the three attempts
  inside the block, and every card that lost its lookup was shown as "No encontradas" although it exists
  (report of 2026-11-10).
- Guard: `src/cards/scryfallClient.test.ts` · `src/cards/scryfallCards.test.ts` · `src/decks/importResolve.scryfall.test.ts` · `src/decks/ImportDeckDialog.test.tsx`

### DCK-27 · Freeform Commander judges a deck by size, singleton and colour identity alone
The deck editor offers Freeform Commander as a format of its own. It asks for 100 cards with a
commander, no two alike, and every card inside the commander's colour identity, the same as Commander,
but it checks no ban list and no set legality: XMage's `mage.deck.FreeformCommander` allows every set
and clears its banned list, so a card whose set is not out yet is playable and is never reported. The
XMage DeckValidator behind the proxy (DCK-19) still has the last word, under the deck type
`Variant Magic - Freeform Commander`.

- Why: the format exists to play with cards that are not legal anywhere else, so the local check against
  Scryfall's legalities, which marks every card of an unreleased set as not legal, would report as
  illegal the very decks the format is for.
- Guard: `src/decks/formatRules.test.ts`

### DCK-28 · In Freeform Commander any legendary card or any creature leads the deck
In Freeform Commander the commander may be any legendary card, an artifact, an enchantment or a
planeswalker included, or any creature, legendary or not, which is what
`mage.deck.FreeformCommander.checkCommander` asks for. That rule is local and overrides the proxy's
answer, which reports eligibility under Commander's narrower rule (`AbstractCommander.checkCommander`)
and would refuse commanders this format takes. Everything else about a commander stays as it is in
Commander: a pair still needs a legal Partner or Background.

- Why: the proxy answers one eligibility per card name for every format at once, so without the override
  the editor would grey out the commander icon on cards that the server then accepts at the table.
- Guard: `src/decks/deckUtils.test.ts` · `src/decks/formatRules.test.ts` · `src/decks/useDeckMutations.test.ts`

### DCK-29 · A catalogue deck names the cards the server will actually load
Every entry of the deck catalogue (`web/src/decks/metaDeckCatalog.ts`), the starter decks
(`starterDeckCatalog.ts`) among them,
names the card the target server loads for that `(setCode, cardNumber)` pair. The pair is what counts:
XMage resolves a deck entry strictly by set and collector number and ignores the name, so an entry
with the wrong number is not a cosmetic slip, it puts another card in the deck. The pairs are checked
against Scryfall by `scripts/check-deck-catalog.mjs`, which keeps the answers in
`scripts/deck-catalog-printings.json`; the guard reads that table, so it needs no network, and an
entry added or edited without refreshing the table fails as unverified.

- Why: the three starter decks shipped with numbers that belong to other cards, so every member who
  used them got the deck issues dialog on every join and played with Pacifism instead of Rest in Peace,
  Kitesail Apprentice instead of Kor Firewalker, and, in Krenko, Orzhov Signet and Xathrid Necromancer,
  two cards outside a mono-red Commander deck's colour identity (report of 2026-11-13). The audit found
  28 such entries across 14 catalogue decks.
- Guard: `scripts/check-deck-catalog.test.mjs`

### DCK-30 · Repairing a deck before a table saves the repair
When the pre-join issues dialog (`web/src/lobby/DeckIssuesDialog.tsx`) repairs a deck, with
"Auto-resolve" or with one row's suggestion, the repair is written back to the player's stored deck,
not only to the copy sent to that table. It is the same repair the editor's issues banner already
persists (`DeckServerIssues` → `DeckBuilder.handleRepairIssue`): `applySuggestions(deck, fixes)` over
the stored deck, saved through `getDeckStorage().put`. So the player who auto-resolves once leaves
and joins again without the dialog, and the gallery already shows the corrected printings. The
dialog says so before the player presses, a line under the card list; it never asks and never
interrupts afterwards.

A deck that is not in the player's storage is left alone: the bundled precons and any deck without a
stable id keep today's behaviour, repaired for that table and nothing saved, and no copy of them is
created. The starter decks are not that case: adopting them clones them into storage
(`addStarterDecks` → `cloneDeckForEdit`), so they are the player's own decks and save in place.
Writes run one after another, so a second repair reads what the first one saved. The repaired deck is
handed over, and so the join sent, only once its write has finished; a failed write never blocks the
join.

- Why: the dialog applied the fixes to the deck it was about to send and dropped them, so a deck with
  outdated printings showed the same warning on every single join and the player had to auto-resolve
  again each time (left out of the catalogue fix of 2026-11-13, DCK-29, to have its own change). The
  join waits for the write since 2026-12-23: it used to go out in parallel, and a page reloaded right
  after joining lost the repair, so the dialog came back.
- Guard: `src/decks/deckRepair.test.ts` · `src/lobby/DeckIssuesDialog.test.tsx` · `e2e/deckvalidation.spec.ts`

### DCK-31 · Importing from the join dialog leaves a deck of the gallery
The quick importer of the join dialog (`web/src/lobby/JoinTableDialog.tsx`) saves what it imports
the same way the deck editor does: `loadDeckFromOnlineSource` builds the deck, with its own id, its
format and the commander the list designates, and it is written to the player's storage
(`getDeckStorage().put`). So a deck imported on the way into a table is a deck like any other,
listed in the gallery, editable, and one whose repairs are saved (DCK-30). It also accepts a
Moxfield or Archidekt link, which is what that loader does for the editor; a list with no cards is
refused and nothing is saved.

It used to call `saveCustomDecks`, which writes the old `mage_custom_decks` list. That deck was then
read with the id `legacy:<name>`, never reached the gallery and could not be repaired. The one-off
migration of those decks (`migrateIfNeeded`) had already run for most players, so decks imported
here afterwards stayed out of reach for good: the migration now runs whenever anything is left in
that list, moves it into storage and empties it, and it keeps the list untouched when the write
fails.

- Why: the player who imported a deck from the join dialog could not find it among their decks, and
  from DCK-30 its repair could not be saved either, because its id resolves to nothing in storage.
- Guard: `src/lobby/JoinTableDialog.test.tsx` · `src/decks/storage.idb.test.ts`

### DCK-32 · Every player sees the printing its owner chose
The printing a player picks for a card (the deck editor's Printing… or the card inspector's Custom
art) is sent with their deck when it is one the server has: `joinTable`, `joinTournamentTable` and
`submitDeck` (`web/src/net/commands.ts`) replace each entry's set and number with the player's
preference for that card name (`applyArtPreferences`, `web/src/cards/artPreferences.ts`). A
preference is sent only when the printings dialog confirmed it against the server's catalogue
(`onServer`), because the server loads a deck strictly by set and number and a printing it lacks
would fail the join; a printing the server does not have stays cosmetic, on the player's own screen.
Bot seats get their deck unchanged.

In a game, a card the game view places with another player — their battlefield, graveyard, exile,
sideboard, command zone, top card, a hand shown to the player, or an object on the stack they
control — is drawn with the printing the server sends, never with the viewer's own preference
(`web/src/cards/foreignCards.ts`, read by `cardKey`). The viewer's preference still decides their
own cards and any card whose owner the view does not name (a shared exile, the log, a draft pack).
A spectator has no cards of their own, so they see every player's choice.

- Why: the preference was a name-wide local setting applied to every copy on screen, so a player's
  chosen art never reached the opponent, and the opponent's copies of a card took the viewer's art
  (request of 2026-11-20).
- Guard: `src/cards/artPreferences.test.ts` · `src/cards/foreignCards.test.ts` · `src/cards/cardImages.test.ts` · `src/decks/CardPrintingsModal.test.tsx`

### DCK-33 · A card picture keeps the corner it was printed with
Every deck screen that shows a whole card rounds the picture by a share of its own size, the
`--r-card` token, and clips it: the grid, the focused card, each printing in the printings dialog,
the floating preview, the tiles of Grid and Images and the sample hand's cards. It is the same share the board rounds a
card slot by, held in one token so the two cannot drift apart. The grid's card is ringed over the
picture instead of bordered, because a border insets the picture and the arc then follows the
wrapper's edge rather than the card's corner.

The editor's piles and the cards of the sample hand are whole cards too: a pile card is drawn at
the picture's own 488 x 680 and overlapped by the next one, so the corners it shows are printed
ones. A place that shows a crop of the art rather than the whole card keeps its own rounding: the
strip rows, the deck covers and a custom art thumbnail, where no printed corner reaches the edge.

- Why: the pictures carry no transparency and hold white outside the printed corner, so a radius
  given as a length misses that corner at every size but one and leaves a white wedge. The board
  had already moved to the share, while the deck screens still rounded by `--r-base`, `--r-sm`,
  `--r-mid` and `--r-xl` (request of 2026-11-25). The piles were read as crops and left at 4 px,
  and the sample hand's cards at `--r-md`, so the editor still showed white corners the day after
  (user, 2026-11-26); a pile card measures 210 x 294 on screen, the picture's own ratio, which is
  what gives it away.
- Guard: `src/decks/cardCorners.css.test.ts`

### DCK-34 · The join dialog's importer opens by itself only for a player with no decks
The quick importer of the join dialog (DCK-31) comes closed and opens on its own only once the
dialog has read the player's decks and found none, and the player carries no deck into the table.
The player's own toggle wins from then on: a panel they opened stays open when the decks arrive,
and one they closed stays closed.

It used to decide on the first render, from `getAllAvailableDecks()`. That list is read
synchronously from `localStorage` and the bundled precons, which only exist in a dev build, while a
deck of the gallery lives in IndexedDB and is read a frame later. So in a production build every
player with a full shelf opened the dialog into the importer and had to close it before they could
pick a deck and join.

- Why: the player pressed join, got the import form over their decks, and had to cancel the import
  to join (report of 2026-11-25).
- Guard: `src/lobby/JoinTableDialog.importPanel.test.tsx`

### DCK-35 · A card listed by its alternate printed name is imported as the real card
Secret Lair and crossover reskins show a name of their own over the card's (Scryfall's
`flavor_name`): "Terran Throne Room" is Shizo, Death's Storehouse, `SDS` 30. XMage only knows the
card's own name, so every way in ends with that name: pasted text, a file, a link, the import wizard
and its quick import, a list imported into the open deck and the join dialog's importer. A deck saved
earlier with such a name is renamed and saved, without asking, when the editor opens it or on the way
into a table. A bundled deck is never written to storage by it. The rename covers the main deck, the
sideboard, the commander and partner, the cover and the piles, and copies that end up the same card
are added up.

- A name XMage has, or that Scryfall knows as a card's own, is that card, even when it equals the
  alternate name of another one.
- The printing is the one listed. A plain name gets the reskin it stands for, so the art stays, with
  every printing strategy; of several, one XMage has. When XMage has the card but none of its
  reskins, a listed printing is kept and a plain name gets the printing the chosen strategy gives.
- A double-faced card is found by either alternate face, or by both as "A // B".
- A card XMage lacks also gets its real name, and the validation still says it is not implemented.
- The import review lists each change, "Terran Throne Room → Shizo, Death's Storehouse".
- The proxy is asked once about a name it does not have, since looking it up scans every card it knows:
  what a resolve or a validation already said is remembered.
- With a proxy, Scryfall is asked only about names XMage does not have. `/cards/collection` does not
  know alternate names and `/cards/named` takes one, so what the collection does not find is asked
  in one `/cards/search` for as many names as fit in 900 characters. That search does not match the
  alternate name of one face, so it also asks for every two-faced card that has one, about twenty.
- A name Scryfall did not answer for stays as listed and is unknown, not missing (DCK-26). A quick
  import and the way into a table wait 6 s at most, and the deck is renamed when it is next used.

- Why: "Terran Throne Room" was imported as a card that is not implemented, while searching for it in
  the editor added the right one. With its set and number the server loaded the right card, and the
  deck was still flagged as a mismatch with nothing to repair it. Scryfall lists over 600 such names
  (report of 2026-12-28).
- Guard: `src/decks/alternateNames.test.ts` · `src/decks/alternateNames.flows.test.tsx` · `src/cards/scryfallCards.test.ts`

### DCK-36 · An export can keep the printings the player chose
The export window (DCK-20) has a "Keep the printings" checkbox, on by default and remembered between
exports (`deckExportPrintings`). With it on, the text carries the set and number the server would get
for each card (DCK-32): the player's chosen printing when it was confirmed against the server's
catalogue, the deck's own printing otherwise. With it off, the text is names and amounts only. The
main deck, the sideboard, the commander and the partner follow the same choice, and copies that end
up written the same way, because one choice covers every copy of a name or because the printing is
left out, become one line. The deck itself is not changed.

What the checkbox can do depends on the format, and where there is no choice it is disabled and says
why:

- **Arena** is the one with a choice: `4 Lightning Bolt (LEA) 161` or `4 Lightning Bolt`.
- **.dck** always carries the printings. Its layout lines name the cards by set and number, so the
  piles (DCK-7) are written with the same printings as the card lines.
- **Plain** and **.dek** never do. They are lists of names.

- Why: a player who picked the art of their cards lost it on export, because even .dck and Arena wrote
  the printing stored in the deck (request of 2026-12-14). XMage's `DckDeckImporter` only reads lines
  with `[SET:NUMBER]` and skips any other without a word, so a .dck without printings opens there as an
  empty deck. It reads every .txt file with `TxtDeckImporter`, which since 1.4.64 knows a set after
  the name but no number, so a plain list with `(LEA) 161` would lose the card, and the .dek this
  client writes follows `MtgOnlineDeckExporter`: an amount and a name.
- Guard: `src/decks/exportPrintings.test.ts` · `src/decks/DeckExportDialog.test.tsx` · `src/state/persistence.test.ts`

### DCK-37 · A deck is grouped as soon as it opens, and translated afterwards
The deck editor and the deck window of the gallery ask Scryfall for the cards they do not know in
`/cards/collection` requests of up to 75, with the printing the player prefers, or by name for a card
with no printing. The English answer is enough to put a card in its group, so every card leaves the
"Loading…" pile (DCK-11) with its batch, whatever the card language.

- Cards already in the browser's cache are grouped at once and do not wait for the others. A deck that
  is all cached asks for nothing. Fewer than four unknown cards are looked up one by one, as quick as a
  batch.
- In another card language the name and the images in that language arrive afterwards, card by card,
  and replace the English ones. They never change the type, mana value or colours of a card, so no card
  moves to another group. These lookups wait in the background of the queue: an import, or the next deck
  the player opens, goes ahead of them. A card with no printing in that language stays in English.
- A card the batch does not bring is looked up on its own, by its printing and then by its name. When a
  batch brings nothing, one card is asked for alone: if Scryfall answers, the rest are looked up one by
  one too, and if it does not, the whole batch is tried again with the delays of DCK-11.
- The server's validation of the deck has no part in this: the cards are grouped before it answers.

- Why: every card had a request of its own, two in a language it was not printed in, and they start
  150 ms apart. Measured against Scryfall with a deck of 100 different cards and an empty cache, the last
  card was grouped 16.4 s after opening the deck in English (98 requests) and 19.3 s in Spanish (118);
  in batches it is 1.9 s and 2.1 s, with two requests to wait for (report of 2026-12-28). The collection
  has only the English cards, which is why the translations come on their own.
- Guard: `src/decks/useDeckMetadata.test.ts` · `src/decks/DeckInspectorModal.test.tsx`

### DCK-38 · "Add a card" adds by name without opening the catalogue
The toolbar has a field that looks cards up by name, among those legal in the deck's format, from the
second letter. It lists up to six, the most played first, each with its cost and how many copies the
deck has. Clicking one, or Enter for the first, adds a copy to the main deck and keeps the field ready
for the next name. A card the server's XMage does not have says so in the list, in place of its type,
as the catalogue does; it can still be added. Escape or a click outside closes the list, and "More
filters" opens the catalogue (DCK-12).

- Why: adding a card whose name is known took opening the catalogue and reading a grid (menus rework of
  2026-12). The list did not mark the cards the server lacks, so the player only found out once the card
  was in the deck (user, 2027-01-02).
- Guard: `src/decks/QuickAddCard.test.tsx`

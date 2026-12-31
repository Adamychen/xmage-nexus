# Looking at a card

Prefix: `CRD`

The card inspector: the read-only panel a right click on a card opens during a
game (`web/src/board/CardInspector.tsx`). It shows the card large next to what the printed card
cannot tell: its state on the battlefield and its text in the player's card language. The hover
preview is a different, lighter surface and is not covered here.

### CRD-1 · The inspector shows the battlefield state the printed card cannot
For a permanent on the battlefield, an "On the battlefield" section lists what differs from the
printed card: power/toughness when an effect changed them (in green when above the printed value,
red when below, with the printed value under it), damage marked this turn with the toughness left,
loyalty when it is not the starting loyalty, defense when it is not the starting defense, every
counter with its count, and the statuses tapped, summoning sick, phased out, token and copy. What it
is attached to and what is attached to it are buttons that open that permanent in the inspector.
Controller and owner close the text. Values the printed card already shows (an unmodified 1/1, a
planeswalker at its starting loyalty) are left out, and a card that is not on the battlefield has no
such section. The section reads the live game state, so it follows the game while the inspector is
open.

- Why: the first inspector only repeated the printed card, the one thing the player could already
  read from the large image. Leaving out unchanged values follows the board's P/T badge, and keeps
  the rules text above the fold at 1280 × 720, where the 70% cap of DLG-10 leaves about 450 px.
- Guard: `src/board/cardInspectorModel.test.ts` · `e2e/card-inspector.spec.ts`

### CRD-2 · Both faces can be shown with a pointer, a key or a tap
A card with a second face (transforming, modal double-faced, or one with an alternate face) shows a
Front / Back switch above its name. The face the permanent shows on the battlefield carries a dot.
Shift or F still flips (KEY-9). The battlefield section belongs to the face in play and is hidden
while the other face is shown.

- Why: the face could only be flipped from the keyboard, so on a phone or tablet the back face of a
  card could not be read at all, and the hint that named the keys was not even on screen there.
- Guard: `e2e/card-inspector.spec.ts`

### CRD-3 · Side by side up to 70% of the screen, a bottom sheet at phone width
On a wide screen the card and a fixed-width text column sit side by side, the panel as wide as its
content and as tall as DLG-10 allows; the text column scrolls between a fixed header and a footer,
and fades at the bottom while there is more to read. At 760 px or narrower the inspector is a sheet
rising from the bottom edge: the card on top, the text under it, the whole sheet scrolling, and the
footer action pinned to the bottom, 44 px tall. No label in it is clipped.

- Why: the panel grew to `min(1120px, 96vw)` around a card that did not fill it (about 150 px of
  empty space on each side), the rules box stretched to the bottom as an empty block, the ✕ sat on the
  mana cost, the "Custom art" button was a 24 × 24 icon button with its label cut to "magen", and at
  phone width the card overflowed the top of the panel under the name.
- Guard: `e2e/card-inspector.spec.ts`

### CRD-4 · The rules text reads as abilities
Each ability is its own paragraph. A planeswalker's loyalty abilities are rows whose cost wears the
printed shield, the same one the activation dialog draws: pointing up for a plus in green, down for
a minus in red, flat for a zero. A cost with no number (an X) keeps a plain slot. An ability the
current loyalty cannot pay for is dimmed. The keyword abilities the card has are explained under the
rules, with the same glossary the hover preview uses.

- Why: the text was one block with the loyalty costs as plain "+2:" prefixes and no space between
  abilities, and a new player had no way to learn what a keyword means without leaving the game.
  The costs were then drawn as a flat badge of their own invention while the dialog that activates
  the very same ability drew the printed shield, so the player asked for the icons he knew
  (28-nov-2026).
- Guard: `src/board/cardInspectorModel.test.ts` · `src/board/cardState.css.test.ts` · `e2e/card-inspector.spec.ts`

### CRD-5 · The header names the card the way a player reads it
Under the name and mana cost come the type line, the rarity (with its color) and the printing (set
code and collector number). With no translated text the type line is built from the card's
supertypes, types and subtypes ("Legendary Planeswalker — Jace"), never the engine's raw enum
("CREATURE"). The glow behind the card takes its color.

- Why: without a translated text the type line showed `CREATURE` with no subtypes, and the set and
  rarity, which the client already receives, were nowhere.
- Guard: `src/board/cardInspectorModel.test.ts`

### CRD-6 · Cards are shown in the language the card picker shows, never the interface's
Card names, images and texts follow the card language picker alone. Until the player picks one, the
picker shows English and cards are English; the interface language never changes the card language, so
an English card language with a Spanish interface shows English cards.

- Why: the effective card language treated English as "not chosen" and fell back to the interface
  language, so a Spanish interface showed Spanish card names while the picker said English (report of
  2026-10-31, after importing a deck).
- Guard: `src/cards/cardLanguage.test.ts`

### CRD-7 · Engine text is decoded before it is read, semicolon or not
Whatever the engine writes in a card's text reaches the player as text, never as markup: HTML tags
are stripped, object hashes dropped and named entities decoded. The entities XMage writes without
their closing semicolon are decoded too (`Modes.java` writes `&bull ` in front of each mode of a
modal permanent), and a word that merely starts like one is left alone.

- Why: a modal enchantment's text read "&bull Mardu — …" in the inspector, because the decoder only
  knew the well-formed `&bull;` (user report, 23-nov-2026).
- Guard: `src/game/FormattedText.test.tsx`

### CRD-8 · A keyword chip reads in one language, qualities included
A keyword drawn from a card's text carries the parameter the engine wrote: protection names its
qualities, ward its cost, toxic its number. The chip and its summary read in the interface's
language whole, so every quality of the parameter is translated, not only the first: a colour, a
card type, "everything" and the conjunction between them. A list may be written with commas or by
repeating the preposition ("black and from green"), and either way it is read as a list. A quality
with no translation of its own, a creature type or a number, is left exactly as the engine wrote it.

- Why: Sword of Feast and Famine granted "protección contra Black and from green" in Spanish,
  because the whole tail of the line was taken as one name and dropped into the template untouched
  (user report, 25-nov-2026).
- Guard: `src/data/keywordI18n.test.ts`


### CRD-9 · The art key can be read on screen when a printing looks wrong
With `?artdebug=1` in the URL, every card drawn carries a caption with the key its art was resolved
with and the printing the server sent for it, on the board and on the stack alike. It is off unless
the URL asks for it.

- Why: a player saw his own Reconnaissance, the Secret Lair printing on the battlefield, drawn on
  the stack as an older one (28-nov-2026). Both places resolve art through the same function, from
  the same `SET/number`, and both apply the player's art preference and uploaded images, so the
  difference has to be in what each one is given; a screenshot of the art cannot tell which. No
  recorded frame holds a permanent spell on the stack, which is the shape this happened in, so
  there was nothing to read it from either. The caption answers it from a screenshot of a real
  game, and the same caption answers the next question of this kind.
- Guard: `src/cards/artDebug.test.ts`

### CRD-10 · A card is drawn as the printing it has on the table
The client remembers, from every view it receives, the printing each card on the table came with,
by its id and by its name. A view that arrives without one, which is how a triggered ability
reaches the stack, is drawn with the printing its source has on the table instead of by name
alone. Face-down cards and tokens teach nothing, and a view that carries its own printing keeps
it.

- Why: a player had the Secret Lair printing of his card on the battlefield and the trigger of
  that same card showed an older frame on the stack; with `?artdebug=1` (CRD-9) the stack read
  `named:The Warring Triad · -/0` while the battlefield read `FIC/193`, so the engine had sent the
  ability's source with no printing and the name alone fetched whatever Scryfall answers with
  (28-nov-2026). The table is the authority: the card is right there, with its printing.
- Guard: `src/cards/seenPrints.test.ts`

### CRD-16 · An emblem, a plane or a dungeon is drawn as the printing the engine chose
The engine gives these objects, and its own cards such as The Ring, a set, a name and an image number
but no collector number, the same way it names a token, and the client finds their printing in the same
table. It holds for their plaque on the board (BRD-78) and for their abilities on the stack. An object the table does not
have is still looked up by name. An emblem made from a card carries that card's number and is drawn as
that card.

- Why: only tokens used the table, so an emblem was looked up by its name, which no card on Scryfall
  has ("Emblem Ajani" is there as "Ajani Resolute Emblem"). The two lookups by name found nothing and the
  search after them answered with the emblem of another Ajani, "Ajani, Adversary of Tyrants Emblem"
  (28-dec-2026). The object type cannot tell them apart: the engine leaves it out of the command zone,
  and on the stack it marks the source of the ability as an ability.
- Guard: `src/cards/commandObjectArt.test.ts`

### CRD-19 · The art of emblems and mechanics does not wait
The pieces every game shares (the Ring, both sides of speed, of day and night, the city's blessing, the
monarch, the initiative, the dungeons and Enduring Story) have the address of their picture in the
client (`src/data/mechanicArt.ts`), so they are drawn without asking Scryfall for anything. An emblem, a
plane or any other object of the command zone asks ahead of the boards, like the player's hand
(CRD-11). An emblem Scryfall has no picture of is drawn with the art of its planeswalker.

- Why: there are a few of them and each stands for a rule in force, but they waited behind every card of
  the table and showed an icon for seconds. The user asked for the picture always (2026-12-28).
- Guard: `src/cards/cardImages.test.ts` · `src/board/plaques.test.ts`

### CRD-17 · An ability of a token is drawn with the art of that token
On the stack, the ability of a token shows the printing the token has on the board (CRD-15), the variant
that player sees for all the tokens of that kind included. A token that copies a card shows that card.

- Why: a Treasure of Ixalan was `txln/10` on the board and its ability was looked up as
  `named:Treasure Token`, so the stack could show the Treasure of any set (28-dec-2026). The engine
  marks the source of an ability on the stack as an ability, and the client stopped seeing the token in it.
- Guard: `src/cards/cardImages.test.ts`

### CRD-11 · The art of a card on screen goes before every other lookup
A card the player is looking at asks Scryfall for its art ahead of anything the client looks up for
later, whatever was queued first; the player's hand goes before the boards. A card keeps its turn
when it needs a second request (a card with no translation, which then falls back to English). While
Scryfall does not answer, the cards on screen do not wait out the pause of the background queue
(DCK-11): one of them at a time asks again, at most every 3 s, until it answers. A request that has
had no answer in 4 s is given up on and sent again. A card is asked for again for 90 s, and then
every 30 s for as long as it stays on screen; only an answer that says the printing does not exist
makes the client look the card up by name. The game and the deck editor share what they have looked
up. A card counts as having its art once the image is downloaded, one face of a double-faced card too.

- Why: a player reported art taking 5 to 10 s to appear (25-dec-2026). The art of the table waited in
  the background queue, and four things held it there. Measured with a simulated Scryfall that
  answers in 250 ms, art in another 250 ms: 3 s of network errors kept a whole hand blank for 7 to 8 s,
  because the pause of the queue doubles past the end of the failure; 40 lookups left by the lobby, 6.5 to
  7.4 s; one request with no answer, 10.6 s for its card; and a card whose lookup failed was never
  asked for again. The game also wrote the set code in capitals and the editor in lower case, so a
  deck just edited was looked up twice.
- Guard: `src/cards/cardImages.test.ts` · `src/cards/scryfallClient.test.ts` · `src/cards/useCardImageUrl.test.tsx`

### CRD-12 · Cards that appear together are looked up together
Six or more cards that come on screen at the same time with no art known yet (an opening hand, the
boards of a Commander table, a game rejoined) are asked for by set and number in one
`/cards/collection` request, 75 at a time, and their answers are stored where each single lookup would
have stored its own. Fewer than six keep their own lookups, which answer sooner. A card already known
does not wait for the others, nor does a card wait for a request that does not carry it, and the
player's hand is in the first one. A printing the batch does not bring is looked up on its own, and a
batch with no answer in 3 s gives way to single lookups.

In a card language other than English the batch is a search instead, 45 cards to a request, that brings
each card in that language and in English in the same answer. A card that comes in English alone has no
translation, and is drawn in English with no request of its own.

- Why: one lookup per card starts every 150 ms, so the 60 cards of a full Commander table took 9.3 s to
  show their art with nothing failing, and 18.4 s in a language they were not printed in. One batch
  brings the 60 in 0.9 s (simulated Scryfall: 250 ms per lookup, 650 ms per batch, 250 ms per image; the
  batch time is the one measured on 25-dec-2026).
- Why a search: the collection only has the English cards, so a full Commander table in Spanish was still
  asked for one by one, 95 requests and 15.4 s. With the same simulated Scryfall it takes 3 requests and
  2.1 s, translated or not, and 2.0 s with the real one (30-dec-2026). Scryfall refuses a search with more
  than 20 nested conditions, cuts one of about 1,000 characters and answers 175 cards to a page, which is
  what sets the 45. An index of our own from set and number to image was not needed.
- Guard: `src/cards/cardImages.test.ts`

### CRD-13 · The player's own deck is brought before it is drawn
Once the opening hand is in view, the client brings the art of the rest of the player's deck and of
its commanders: the lookups in batches (CRD-12), then the images one after another at low priority. The
hand starts first, no image of the deck is started while a card on screen is looking for its own, and
it stops when the game is left. The art is the one the game will ask for: the player's art preference and the card
language apply, and a card with an uploaded image is left out. Nothing is brought when the browser is set to save data, or
when the hand is not from the deck in the store, which is what a draft or a sealed game leaves there.

The lookups are always brought, and the images as far as the connection allows, the cards with most
copies first:

| Connection | Images |
|---|---|
| Wi-Fi or cable, or a computer | the whole deck |
| Mobile data | none |
| A phone or tablet that does not say | the ten cards with most copies |

It is read again before each image, so leaving Wi-Fi stops them.

- Why: nothing was brought ahead of time, so every draw of a new card waited for a lookup and a
  download, about half a second at best and 5 to 10 s when anything else was wrong (25-dec-2026).
- Why the connection counts: the images of a Commander deck are about 4 MB and its lookups about 0.1 MB
  (30-dec-2026). With the lookup done, a draw waits only for its image, about 0.3 s. The browser keeps the
  images for a year, so they are paid for once. Only browsers on Android name the connection; an iPhone
  never does, and there ten images, about 0.5 MB, are 63 to 93 % of the cards of the 60-card decks of the
  catalogue and 16 to 45 % of the Commander ones. The next cards of the library are not known to the
  client. A smaller image was not taken: Scryfall's next size down is 146 px wide, and a phone draws
  cards in play up to 378 px wide on its screen.
- Guard: `src/cards/deckPreload.test.ts`

### CRD-14 · Card images are asked for in WEBP
Every card image and every art crop, in the game, the deck editor and the lobby, is the WEBP version
Scryfall offers, at the same size in pixels as the JPG one. A card with no WEBP address is drawn with
its JPG. The sizes derived from an image (the art crop of a compact tile, the large card of the
inspector) keep the format of the image they start from. A stored
answer that has only the JPG address is drawn with it, not asked for again.

- Why: Scryfall now lists both formats and the client still read the JPG one. Measured on 12 cards, a
  card goes from 88 to 50 KB, a large one from 133 to 69 and an art crop from 55 to 30, so a deck of
  100 cards brought ahead of time (CRD-13) downloads about 5 MB instead of about 9. The stored answers
  were not thrown away because their JPG still works and is often in the browser cache, while asking
  again for every card a player has seen would spend the request limit on nothing they can see. CRD-25
  did throw them away, once, because they do not say whether the picture is a stand-in.
- Guard: `src/cards/cardImageUris.test.ts` · `src/cards/cardImages.test.ts` · `src/cards/scryfallClient.test.ts`

### CRD-25 · A translated card with no picture of its own is drawn with the English one
When Scryfall has a card in the player's language but no picture of it, the game and the deck editor draw
the English picture. The name and the text stay in the player's language.

- The results of a search in the deck editor still show what Scryfall sends.

- Why: Scryfall fills the gap with the English picture under a band that says "Localized Image Not
  Available", and the client drew it. It is so for the Spanish card looked at in each of 4ED, 7ED, 8ED,
  Ice Age, Odyssey and Mirrodin (30-dec-2026). The English picture comes in the same answer (CRD-12), so a
  table asks for nothing more.
- Guard: `src/cards/cardImages.test.ts` · `src/decks/useDeckMetadata.test.ts`

### CRD-15 · A token is drawn as the printing the engine chose, in every set the engine knows
The engine names a token by set, name and image number, and the client looks that up in a table taken
from the engine's own (`src/data/tokenImages.generated.json`, made by `scripts/gen-token-images.mjs`).
The table has every token of the engine the product is built on. It can have more: tokens of a newer or
an older release stay in it, because a player can be on a server of another release and an engine never
asks for a token it does not know. CI compares the table with the engine it builds with and fails when
a token is missing, or when a line of the engine's table cannot be read.

- Why: the table was last made on 22-sep-2026 and its generator was then deleted as dead code, so 130
  tokens of the engine in use, the ones of FDC, TLA, ECL and later sets among them, were looked up by
  name with nothing to say so: two answers of "not found" before the one with the card, and always the
  same printing when a set has several (the five Clues of TLA). The old generator also skipped in
  silence the addresses written with a slash before the question mark, which is all of TLA and ECL.
- Guard: `src/cards/tokenImages.test.ts`

### CRD-21 · The token table arrives with the game, before any card is drawn
The table of CRD-15 is not part of what the page opens with: it is in the chunk of the game screen
(`src/game/gameChunk.ts`), which the lobby and the waiting room fetch ahead of time. No token on the
board is ever asked for without it, so none is drawn with a stand-in first. If that chunk cannot be
downloaded there is no board either, and the player gets the recovery screen with its reload button, the same as before the table moved.

- Why: the table is 19 KB gzip that only a game reads, and the entry chunk had no room left (TST-11).
  A request of its own was the other way, and was not taken: the address of a picture is asked for
  while drawing, so a token drawn before the table would have been looked up by name, which gives the
  wrong printing when a set has several.
- Guard: `src/entryChunk.test.ts`

### CRD-18 · A click on a card counts even if its art arrives in the middle of it
A card takes the click wherever it is pressed, on the board, in hand or on the stack, whatever happens
to its picture between pressing and releasing the button.

- Why: a card with no art yet draws a placeholder, and the art takes its place. A browser gives no click
  when the element that was pressed is gone on release, so a click made at that moment was lost with no
  sign of it: the player had to click again. A slow computer loses more of them, because each press
  lasts longer. It was found through a test of TGT-7 that failed with the CPU throttled (28-dec-2026).
- Guard: `e2e/card-press.spec.ts`

### CRD-20 · The server's own notation never reaches the player
A marker the engine writes in front of a hint is drawn as a sign: ✓ and ✗ for a condition that holds or
not, ⊘ for something the card cannot do, ⚠ for something it must do, ● and → for the current and the
next room of a dungeon. The id the engine writes behind a name (`Lure [4d1]`) is never shown, in a
tooltip, a dialog, the title of a window or the log. When the card is restricted by its own text, the
source in brackets is dropped, because it says nothing: Topiary Stomper reads "Can't attack". When
another card causes it, the source stays, "Can't block (Pacifism)", and a second copy of the same card
counts as another card. One function knows this notation, `readableEngineText`, and every place that
prints engine text goes through it.

- Why: the card inspector printed "ICON_RESTRICTCan't attack (Topiary Stomper)" and the tooltip of the
  same restriction "Can't attack (Topiary Stomper [5b2])" (user report, 28-dec-2026). There were four
  cleaners, each with its own list of what to clean, and the registry of engine hints gave the two
  markers as drawn by pointing at the badge. The titles of the revealed cards windows ("Attune with
  Aether [639]"), the source named by a prompt and the trigger order dialog had the same fault.
- Guard: `src/board/engineText.test.tsx` · `src/state/hintCoverage.test.ts` · `e2e/gallery.spec.ts`

### CRD-22 · What a card counts in a hand is told only to the player who controls it
A hint that says what is in a hand or a sideboard ("Land cards in your hand: 2") is shown to the
player who controls the card, and to its owner when it is not on the battlefield or the stack. A rival
and a spectator read the rest of the card without that line: in the floating preview, the drawn card,
the inspector, the stack, the turn recap and the cards of a prompt. The number on the card (BRD-82)
leaves it out for everyone.

- How many cards a hand has is public, so "Cards in your hand: 5" stays for everyone. The two are told
  apart by the words before "in your hand": the engine names what it counts, and only the bare "cards"
  or "card" counts all of them. Any other word is taken for the contents.
- Only the hints are looked at. The printed text of a card is public and is never cut.
- The lines are taken out where a game enters the client, `hideHandHints`, and not in each place that
  prints a card. A card that nothing says is the player's, such as one found while searching a library,
  is taken for somebody else's: it is better to miss a hint than to tell a hand.
- The engine still sends the line to every player, so it can be read outside the page. Only the server
  can close that.

- Why: the number on the card already hid it, but the preview and the inspector printed the rules as
  they came, so a rival read in them what the card did not say (30-dec-2026). A player may count the
  cards in another hand but not look at them (CR 402.3), and "your" on a card with no controller means
  its owner (CR 108.4a).
- Guard: `src/game/hiddenHandHints.test.tsx` · `e2e/hidden-hand-hints.spec.ts`

### CRD-23 · A transformed permanent reads as the face in play
Over a permanent that has transformed, the hover preview and the inspector give the name, the power and
toughness, the rules and the image of the face it shows on the battlefield, and the switch says it is the
back. Shift or F turns it over to the front (KEY-9). It holds for the player's own permanents and for a
rival's.

- Why: over Insectile Aberration the preview wrote the 1/1 of Delver of Secrets on the picture of the
  insect, and as a rendered card its name and rules too (found on the card shapes table, 28-dec-2026). The
  server sends the other face in `secondCardFace` (`CardView`, `getOtherFace`), which on a transformed
  permanent is the front, and the client took it for the back.
- Guard: `src/board/cardFaces.test.ts` · `src/board/FloatingCardPreview.test.tsx` · `src/board/CardInspector.test.tsx`

### CRD-24 · A flipped Kamigawa card reads as the half in play
A flip card has two halves on one picture, the second one upside down. Once it has flipped, the
battlefield, the hover preview and the inspector turn the picture half a circle, so the half in play is
the one that reads straight, with its name, power, toughness and rules. Its printed 3/4 is its base: it
is drawn as unchanged, and only what goes over or under it counts as a bonus or a loss.

Shift or F turns the picture to the other half, and the switch calls each half by its name, not front and
back. The unflipped half of the player's own card comes whole. Of a card that has not flipped only the
name of the other half is known, so no numbers or rules are written on it. A rival's flipped card has
nothing to turn to, because the server does not send its other half. On the battlefield a flip card
carries no sun or moon: it has one face.

- An effect that gives a flipped card a new base power or toughness is drawn as unchanged, because the
  engine sends it in the same field as the printed value of that half.

- Why: a flipped Kenzo the Hardhearted showed its printed 3/4 in green, as a bonus over the 1/1 of Bushi
  Tenderfoot, and its preview showed the card the wrong way up (28-dec-2026). The desktop client turns the
  card half a circle too.
- Guard: `src/board/cardFaces.test.ts` · `src/board/FloatingCardPreview.test.tsx` · `src/board/CardInspector.test.tsx` · `src/board/CardSlot.test.tsx`

### CRD-26 · The other card of a copy is the one it was before
Over a permanent that is a copy, the hover preview and the inspector call what is in play "Copy" and turn, with
Shift or F (KEY-9), to the original card: the one it was before copying, whole, with its own name, cost,
rules, power, toughness and picture. They are two cards and not two faces, so nothing says front or back.

- It wins over any face: a copy of a flip card or of a Room turns to the original card too, and so does a
  card with two faces while it is a copy.
- A rival's copy has nothing to turn to, because the server sends the original card to its controller only,
  and neither does a copy of a card with its own name. A rival's copy of a flip card still turns to the
  other half (CRD-24).
- A token made as a copy was never another card. If it has two faces it turns between them (CRD-23).

- Why: over a Phantasmal Image that copies an Elvish Mystic the switch read "Front" and "Back", and the back was
  the name of the Image with the cost, the rules and the 1/1 of the Mystic (30-dec-2026). The server puts the
  name of the original card in `alternateName` and the whole card in `original` (`PermanentView`).
- Guard: `src/board/cardFaces.test.ts` · `src/board/FloatingCardPreview.test.tsx` · `src/board/CardInspector.test.tsx`

# User manual — playing on XMage Nexus

The web client implements the full XMage experience in the browser: no install, one link, same rules engine as desktop.

## Login

Choose where to play with **Change**: the official server, XDHS, another server, or this computer (desktop app and development only).

- **Another server**: type its address and port, or paste `host:port` into the address. The last one is remembered.
- **Advanced connection (proxy)**: the WebSocket bridge the client talks to. Each server brings its own, so it only shows for another server, or when a link or a saved connection uses a different proxy.

Note: anonymous login to the public server (`beta.xmage.today`) **works** — it was measured at 17/17 logins (~1.6 s each). If a login is refused there, it is not a handshake flake: the server rejects any username longer than `maxUserNameLength` (**14**), and the `Can't receive server state before other data` line in the logs is only the symptom of a refused login. The login form caps the name at 14 characters for that reason.

## Lobby

- Live tables, users, and room chat (broadcast ~2s). Filters, finished matches, leaderboard, and deck gallery/manager.
- **Create table** (wizard): game type, format/deck type, AI count, time limits, seats. The deck must be compatible with the chosen game (the dialog validates; `quitRatio` defaults to 100).
- **Join table**: pick a deck first. If the deck has printings the server will reject (unknown set/number or unimplemented card), a pre-join dialog lists each card with the reason, one-click suggestions for implemented printings, or "remove N and play".
- **Waiting room** (player mode): shows roster + chat. Owner starts when ready; anyone can leave; owner can delete the table. "Back to lobby" keeps your seat; the table card shows "go to table" to re-enter.

## During the game

- **Board**: your hand fans at the bottom (hover lifts it), battlefield bands (lands / creatures / other), stack, graveyard/exile/library piles with top-card preview, command zone, turn-order ring in multiplayer.
- **Priority**: when you have priority the action button lights up (orb on the board edge). `Space`/`Enter` passes, `F4` passes until something happens, `F9` passes to end of turn, holding `Ctrl` holds priority. Auto-pass settings are in the game screen; E2E never enables them.
- **Mana**: the server sends no color hints. By default the client taps your sources for you (`Settings → Gameplay → Mana payment`, auto-payment is on by default); turn on **Smart mana payment** to have it pick the exact sources for the cost being paid while keeping colors open for instants in your hand. Click any source yourself at any time to take over — the manual path (tap your lands on the board first, then pay from the pool) always works. X-costs use the stepper.
- **Targeting**: valid targets glow; dotted animated arrows show the source. Arrows to players aim at the avatar.
- **Combat**: floating declare-attackers / declare-blockers UI; attackers tap and nudge toward the defender. Multi-blocker damage order is auto-assigned.
- **Mulligan**: London rules. Keep or mulligan down to N, then bottom N cards via the targeting prompt.
- **Card selection** (tutors, scry/surveil, hand reveal): HD grid modal; click to pick, multi-select where allowed. Thoughtseize-style discard: click the revealed card to discard it.
- **Sideboard** (Bo3/Bo5): two-column editor between games with drag/click swap and a submit timer.
- **Chat tabs**: game log (rules events) vs table talk are separate channels; the action feed shows match events only.
- **New table interface** (on by default; choose Standard, Pod or Arena under `Settings → Board` to go back to the classic one): the phases become a dial of six pips (Upkeep, Draw, Main 1, Combat, Main 2, End) around the pass button, which is blue to pass, gold to resolve and grey while you wait (each pip is a stop: click for your turn, right-click for the opponents'; Combat covers beginning and end of combat); the stack is a card deck at the right edge (the next object to resolve in full, one tab per object under it, hover a tab to preview it, expand for the full timeline); every player gets a portrait in their seat colour with life, the cards in hand on the avatar, library/graveyard/exile counts you can click, mechanic chips (monarch, initiative, Ring, dungeon, speed, City's blessing) and one chip per commander that damaged them; log, chat, commander damage, mechanics and tracker share one side panel opened from the top bar; your own portrait, mana pool and the last four actions sit at the bottom left, and a combat damage window lists who hit whom after damage is dealt.

## Deck builder

- Live Scryfall search with full syntax (`t:creature c:red cmc<=3 o:haste`), filters, CMC sort, curve chart + color donut.
- Main + sideboard (the sideboard section is always visible; drag cards onto it or use the swap button).
- Import: paste list, `.dck`/text file, drag-drop, clipboard; normalizes Arena/plain formats across 9 locales.
- Export: Plain / DCK / Arena + clipboard. Live server validation marks bad printings with a badge and a top banner (repair or swap printing without leaving the builder).
- Sample-hand (Goldfish T1-3: land drops + playables), card inspector, alternate printings picker.

## Formats

- 1v1 Constructed (Standard/Modern/Pioneer/Legacy/Vintage/Pauper) at full parity: clocks, DFC/MDFC back-face, Sagas, sideboarding.
- Commander, Two-Headed Giant, Booster Draft/Sealed (8→4, 40-card build), Swiss/bracket tournaments, replay viewer. Free-for-all tables go up to **10 players** (Commander FFA and Plain FFA both accept 3-10 seats): with 4 or fewer you get the pod (2x2) or Arena view, with 5+ the board switches to the standard layout with an opponent switcher bar, because a pod only paints four seats.

## Troubleshooting for players

- Stuck login: check the server address first, then the proxy under **Advanced connection** if it shows. A refusal on the public server is a real rejection, not a flake — check the username length (≤ 14) and whether the server moved to a newer XMage release than the proxy (the client says so explicitly when that happens).
- "Card not found" on join: use the suggested printing or remove the card; the server matches by (set, number), not by name.
- Table disappeared after create: re-enter from the table card ("go to table"); if the owner left before start, the server deletes it.
- No sound: browsers require a first click before audio unlocks; check Master/SFX sliders.

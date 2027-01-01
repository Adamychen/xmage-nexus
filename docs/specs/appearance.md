# Appearance

Prefix: `APR`

Which colour appearance the client shows: light or dark, who chooses it, and which surfaces stay dark
regardless. The tokens are defined once in `web/src/ui/tokens.css`; this file says which set applies
where.

### APR-1 · The interface is dark by default and the player can choose Light or System
The client renders the dark appearance unless the player chooses otherwise. Settings › Interface offers
Dark (the default), System and Light. System renders the light appearance when the operating system asks
for light and the dark appearance otherwise. The choice is the `appearance` field of the
`mage-web-appearance` settings object, which also holds the board's other appearance settings, so saving
it never drops them. An unknown or missing value reads as Dark. It is applied as a `data-appearance`
attribute on `<html>`; System removes the attribute and follows the operating system. Both appearances are
defined in `web/src/ui/tokens.css` as the same semantic tokens, once per token value, and no component
picks a colour by appearance itself.

- Why: Apple's Dark Mode guidance asks an app to look right in both appearances, and it discourages an
  app-specific appearance setting because it doubles the settings a person must keep in sync. The
  client was forced to dark with `color-scheme: dark` in `web/src/styles.css`, which the 2026-10-25
  review flagged. The player then asked for a way to choose, and then for Dark as the default
  (2026-10-25); System and Light stay on offer, so the app opens dark for anyone who has not chosen.
- Guard: `src/appearance/appearanceTheme.test.ts` · `src/settings/appearanceSetting.test.tsx` · `e2e/appearance.spec.ts`

### APR-2 · The game screen stays dark in both appearances
The game screen keeps the dark token set whatever the system appearance: the battlefield (zones, hand,
stack, the turn ring and the play mat), the overlays drawn over it (piles, the card inspector, the
cross-zone overlay) and the in-game chrome around it (phase ladder, player bars, priority dock, log). The
game screen is the root element that carries the `board-surface` class. Dialogs and panels drawn inside
that tree (the question dialogs, the sideboard, the tournament and side panels) carry the
`chrome-surface` class, which re-applies the appearance-dependent tokens, so they follow APR-1 even
though they sit in the game's tree.

- Why: the cards are read against the table, and the game screen is the immersive surface of the game.
  Apple's Dark Mode guidance allows a permanently dark appearance in that case ("consider using only a
  dark appearance … for immersive media"). The lobby, login, deck builder and dialogs are chrome and are
  not exempt.
- Guard: `src/appearance/appearanceTheme.test.ts` · `e2e/appearance.spec.ts`

### APR-3 · Text and controls keep WCAG AA contrast in both appearances
In each appearance, every text token on its surface token reaches 4.5:1, and large text reaches 3:1. A
boundary that identifies an interactive control (an input, a button, a toggle, a tab) reaches 3:1 against
its surface. Decorative hairline dividers and panel borders are exempt, as WCAG 1.4.11 exempts them: they
reach 3:1 only under Increase Contrast (ACC-2). The test computes the ratio from the token values, so a
token change that drops below the minimum fails the unit run.

- Why: Apple's Accessibility guidance uses WCAG AA as the minimum and asks for it in light and dark.
  The base hairline borders in the dark palette sit at 1.2 to 1.9:1 on `--ink-2` and were kept as they
  were reviewed; requiring 3:1 on every divider would change the look of the whole app for a need that
  WCAG does not place on decorative lines. The light appearance did not exist at review time.
- Guard: `src/appearance/appearanceContrast.test.ts`

### APR-4 · Flag emoji show as flags on every system
The language pickers, the login country picker and the players' flags in the lobby show a flag, never two
letters, on every operating system. When the browser cannot draw flag emoji (Windows has no glyphs for
them, so 🇪🇸 shows as "ES"), the app loads a font that only holds the flags, served by the app itself so
the desktop app and offline play get it too; `--font-ui` and `--font-display` list it first, and its
unicode-range leaves every other character on the usual fonts. No screen sets an interface font of its
own that leaves the flag font out. The flags come from Twemoji under CC BY 4.0, credited in About next to
Scryfall and XMage; the page footer only credits Scryfall and XMage.

- Why: on Chrome and Edge for Windows every flag in the app read as two capital letters (report of
  2026-10-31). The deck editor still showed "GB EN" and "ES" because its stylesheet set a font stack of
  its own without the flag font, and the flags credit took a third link in the footer of every page
  (reports of 2026-11-06).
- Guard: `src/system/flagEmoji.test.ts` · `src/system/flagFontStacks.test.ts` · `src/system/Attribution.test.tsx`

### APR-5 · The client loads no font from a third-party host
Every web font the client loads is served by the app itself, so it loads under the proxy's
Content-Security-Policy (`default-src 'self'`, no font host) and in the desktop app and offline play.
Cinzel, Merriweather and IBM Plex Sans ship as woff2 files sliced by unicode-range, so a page only
fetches the slices it draws; Merriweather carries the Cyrillic that Cinzel lacks, and IBM Plex Sans is the
text face of the menus. No page or stylesheet asks a font CDN for
anything, and fonts are never inlined as `data:` URLs, which that policy blocks too. Japanese and Chinese
use the system CJK fonts their stacks list (Hiragino Sans, Yu Gothic, PingFang SC, Microsoft YaHei); the
Noto Sans JP and SC files are not bundled.

- Why: `index.html` loaded Cinzel, Merriweather and Noto Sans JP/SC from Google Fonts, which the proxy's
  CSP blocks, so on xmage-nexus.com every display title fell back to Georgia (report of 2026-11-10).
  Bundling Noto Sans JP and SC would add about 15 MB to the build and the desktop installer for fonts
  the systems that read those languages already have.
- Guard: `src/system/webFonts.test.ts`

### APR-6 · Every seat is drawn with the sleeve that player chose
A card drawn face down carries the sleeve of the player who controls it, not the sleeve of
whoever is looking: my own choice on my cards, and on another seat's cards the sleeve that
player declared. A player declares one by sending the catalogue id of their sleeve in
`userIdStr`, the one free string of XMage's `UserData`, in the `PlayerView` every client already
reads the avatar and the flag from (`nxs1;slv=nebula`, built and read by `appearanceToken.ts`).
The same token carries the mat under that player's board (BRD-72), and either half stands on its
own. Since 1.4.64 an XMage server blanks `userIdStr` in the views it sends, so the proxy writes the
token back for every seat logged in through that same proxy; a player who comes through another
proxy is drawn as one who declared nothing. It rides with the server preferences, so it reaches
the table on connecting, on sitting down and on changing sleeve mid-game, and the proxy keeps
the avatar and the flag of the live connection on every such update instead of resetting them.
A seat that declares nothing is drawn with the classic back, with no wait and no gap: that is
every desktop client, every older build and every player who kept the default. So is a seat
that declares a sleeve this client cannot draw, a `custom` image among them: a custom sleeve is
an image only its owner holds, it is never sent anywhere, and it is never shown to anyone else.
The library pile and the shuffle animation take the sleeve of the seat they belong to, by the
same rule.

- Why: the client already knew how to draw a sleeve per player and cut it off, so every
  opponent's cards came out with the stock back (user request, 2026-11-23). The id travels
  instead of the image because `UserData` is sent with every game view, for every player, and
  because an image a player uploads cannot be shown to others without moderation nobody runs.
  XMage 1.4.64 made `userIdStr` a server-only field (upstream `3e7e29d54f`). The proxy carries the
  token and not a patch in the fork, because the official server does not run the fork.
- Guard: `src/appearance/appearanceToken.test.ts` · `src/board/CardSlot.sleeves.test.tsx`

### APR-7 · Everybody sees the picture each player chose
A player has the same profile picture for every viewer and on every screen: the lobby, the table cards,
the chat, the waiting room, the ranking, the profile, the finished matches and the game. XMage only sends
a picture inside a game view, so the proxy keeps the one each account logged in with and adds it, as
`avatarId`, to the room's users it hands to every client. For a player who comes from the desktop client or
through another proxy it has nothing until they are seen in a game; from then on it reports that one to
everybody. Until the picture is known, the client draws one made from the name, which is the same on every
device. A browser keeps no memory of other players' pictures, drawing one stores nothing, and no screen
passes a default as if it were the player's choice. In a game the view has the last word, with one
exception: the server turns the animated pictures (ids from 1000) into the default, so the proxy writes
them back for the seats logged in through it. Logging in again with another picture replaces the old one
for everybody, also when the session was still alive; a window that only resumes its connection does not.
The field is optional: with an older proxy the others get the picture made from their name, and an older
client reads the same field. A desktop player sees what the server says.

- Why: in a game with three friends everyone saw different pictures of the same people (user report,
  2027-01-01). Each browser remembered the pictures of its own past games and made up the rest, and
  opening a profile or the finished matches stored the default (Jace) as the real one. The animated
  pictures travel as the seat's `avatarId` and not in the APR-6 token, so the lobby and the game read one
  source and a client without this rule shows them too. The field adds 14 bytes per user.
- Guard: `src/lobby/sharedAvatars.test.tsx`

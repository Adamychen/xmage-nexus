# Manabrew XMage runtime — design

Status: draft for approval. Origin: issue #137 (Manabrew interoperability), PR #138.

## Intent

A Manabrew player picks a real XMage server (default `beta.xmage.today`), sits at a table and plays
with the Manabrew UI, with XMage as the authoritative rules engine. Delivered as a proof-of-concept PR
to `witchesofthehill/manabrew`, which has said it would welcome one and would work through architecture
and maintenance with us.

Why: it gives Manabrew users access to a large live player base and a second rules engine, and it gives
XMage players a second client, using the bridge (`Mage.Proxy`) that already exists and is already hosted
multi-tenant.

## Goals

- One full game, start to finish, from the Manabrew UI against an XMage AI opponent on the local server
  and on `beta.xmage.today`: priority, casting, targeting, mana payment, combat, game over.
- Zero changes to Manabrew's relay, hub or node, and no new Rust or Java in their repo. Their only
  infrastructure addition is deploying the proxy image.
- Opt-in and invisible by default, following the precedent set by the Ironsmith runtime
  (feature flag plus a Settings toggle).
- Every XMage-specific assumption lives in one module, so maintainers can read, move or delete it.

## Non-goals

- Cross-engine play, shared matchmaking, or a Manabrew-hosted XMage engine.
- Drafts, tournaments, chat, spectating, reconnection and sideboarding in the first PR.
- Changing `manabrew-protocol` unless a prompt cannot be expressed at all. Protocol changes reach every
  hop in their repo and are the most expensive thing we could ask of them.

## Anti-goals

- A parallel UI. If a prompt needs bespoke screens to be playable, the mapping is wrong.
- Game state kept in the adapter beyond what XMage resends. Their invariant is that the UI renders
  protocol and holds no game state.
- A PR the maintainers cannot review in one sitting.

## Approaches considered

1. **TypeScript runtime in the browser (chosen).** A new `GameRuntime` kind implementing `IGameApi`
   (`src/platform/types.ts`), next to `ironsmith` in `src/game/runtimeRegistry.ts`. It opens a WebSocket
   to `Mage.Proxy` and translates XMage events to Manabrew `state`/`prompt` messages and responses back.
   No infrastructure, works in web and desktop, and the server is chosen in the UI.
2. **`xmage_backend.rs` in `self-hosted-node`.** Fits their node architecture, but their rooms belong to
   their relay and here the seat is at someone else's server. It would add a pointless hop and infrastructure.
3. **Tauri shell bridge in Rust.** The same translation, desktop only, and it drops the web client.

## Design

**Where it plugs in.** `GameRuntimeKind` gains `"xmage"`. `runtimeRegistry.ts` registers it gated by a
feature flag and a preferences toggle, exactly like `isIronsmithRuntimeEnabled`. The runtime's `api` is an
`XmageGameApi` implementing `IGameApi` (`startGame`, `respond`, `sendDirective`, `endGame`, `getPrompt`).

**Modules (all under `src/game/xmage/`).**
- `xmageConnection.ts` — WebSocket client for the proxy: `connect` (proxy URL, XMage host/port, username),
  request/response correlation by `requestId`, event stream, `serverLink` handling.
- `xmageProjection.ts` — XMage `GameView` to the UI's game view (`ClientGameView`), including
  `unavailableFields` for what XMage does not send.
- `xmagePrompts.ts` — XMage callbacks to Manabrew prompts and back. The core of the work.
- `xmageDeck.ts` — Manabrew deck to the proxy's deck format.
- `XmageGameApi.ts` — wires the three into `IGameApi`, owns the prompt-ID correlation.

**Mapping (initial, to be proven by recorded frames).**

| XMage callback | Manabrew prompt |
|---|---|
| `GAME_SELECT` | choose action (priority), actions from `canPlayObjects` |
| `GAME_ASK` | yes/no or mulligan |
| `GAME_TARGET`, `GAME_SELECT_TARGETS` | choose object (incremental) |
| `GAME_PLAY_MANA` | pay mana cost, manual payment by source |
| `GAME_GET_AMOUNT`, `GAME_CHOOSE_NUMBER` | choose number |
| `GAME_CHOOSE_MODE`, `GAME_CHOOSE_ONE`, `GAME_CHOOSE_ABILITY` | choose from list |
| combat selection | choose object (incremental) |

Anything unmapped is surfaced as a visible, non-fatal "unsupported prompt" with the callback name, never
swallowed, so gaps show up in play instead of as a silent hang.

**Table flow.** Manabrew's lobby (`IServerApi`) is relay-specific and is not reused. The PoC adds one small
screen: proxy URL, XMage host/port, username, then create a table against an XMage AI seat or join an open one.

**Evidence.** The proxy repo already records real frames (`scripts/record.mjs`, `web/fixtures/recorded/`).
Mapping tests replay those frames through the adapter, so correctness does not depend on a live server.

## Proxy hosting

Manabrew operates the proxy, so the PR is not only client code:
- We must hand them something deployable. There is no published image or jar today (`Mage.Proxy/README.md`,
  "Using the proxy on its own"), so we publish a versioned container image from this repo's release workflow
  before the PR lands. This is our work, in this repo.
- Their deploy side (a service in their compose files, a `wss://` endpoint, a default URL in the client) is
  theirs; the PR proposes it and they own it.
- Each XMage release needs a rebuilt proxy. We keep producing the image on every release, and the image tag
  records the XMage release it speaks. Their runtime reads `getServerInfo` and shows a clear message on
  `VERSION_MISMATCH`.
- The proxy is multi-tenant and holds one XMage session per player. Their operators need the capacity and
  health endpoints (`/ready`, `/admin/status`, watchdog line) documented for them.

## Constraints

- XMage accepts only a client of its exact release. Compatibility is the proxy's problem (`VERSION_MISMATCH`,
  `protocolVersion`), not the runtime's.
- An HTTPS Manabrew page can only open `wss://` proxies, so the proxy URL must be TLS.
- XMage usernames are limited to 14 characters.
- Manabrew rules for contributors: Conventional Commits, no code comments, wire types only from generated
  protocol bindings, diffs as small as possible, extend existing files before creating new ones.
- Manabrew's `AGENTS.md` forbids agents from running git state changes in their repo. In our fork that means
  the user runs commit and push; we leave changes in the working tree.

## Open risks

- XMage state is richer or poorer than their view in places (`unavailableFields` exists for this).
- Mana payment: XMage asks to click sources on the battlefield, Manabrew expects an offered-actions model.
- Card identity: XMage views carry name, set code and collector number; art lookup must match how
  Manabrew resolves Scryfall faces.
- Deck legality is validated by the XMage server; Manabrew decks may carry cards XMage lacks.

## Decisions needed from the user

1. Decided: Manabrew hosts `Mage.Proxy` in its own infrastructure and the runtime defaults to that proxy.
   We do not operate a public proxy. The proxy URL stays configurable for self-hosters and local testing.
2. Where we develop: a fork of Manabrew under the user's account, branch from `main`.

## What is left to the builder

Exact prompt payload shapes, the `ClientGameView` field mapping, the preferences key, and the test layout:
all are read from Manabrew's `main` while building, and any divergence from the table above is recorded in
the PR description.

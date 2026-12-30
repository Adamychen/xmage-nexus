# Docs — XMage Nexus

Start here. This folder is the onboarding path for contributors and users.
Canonical references live elsewhere; this folder indexes them instead of duplicating them.

## Reading order

1. `readme.md` (repo root) — what the project is, stack versions.
2. `AGENTS.md` (repo root) — daily operations: stack control, ports, fake vs real E2E, Sim + WS helper.
3. `docs/architecture.md` — how the three tiers fit together.
4. `docs/code-map.md` — where everything lives, with the current file counts and the biggest files (a locator, not a refactor queue).
5. `CONTRIBUTING.md` (repo root) — how to add an event, action, or type.
6. `Mage.Proxy/README.md` — full protocol reference (actions, events, serialization).
7. `docs/testing.md` — how to run and interpret the suite.
8. `docs/user-manual.md` — how to play (for users, also useful for testers).
9. `docs/deployment.md` — running the stack, deploying to the server (and the release that goes with it) and publishing the dashboard.
10. `docs/enhancements.md` — open client-only feature specs (board rewind, draft pick helper). The full historic catalog is archived in `docs/history/enhancements-catalog.md`.
11. `docs/lessons.md` — durable cross-cutting lessons worth re-reading before debugging.
12. `mcp/README.md` — MCP server: gameplay loop, the 38 `mage_*` tools, and autonomous LLM play notes (archived long-form overview in `docs/history/mcp-overview.md`).

## Status docs (what is authoritative for what)

| Doc | Answers | Freshness rule |
|---|---|---|
| `ROADMAP.md` | Vision, current state, parity matrix and **the single live list of pending work** (§4) | Update §4 when something is finished or a new pending item appears; the closed phase plan is archived in `docs/history/roadmap-phases.md` |
| `docs/lessons.md` | Durable cross-cutting lessons (one line each) | Add a line only when the lesson is reusable; the dated narrative lives in `git log` (no work log) |
| `docs/specs/` | How the web client must behave, per area, as numbered rules linked to their tests | Change a rule in the same commit as the code; enforced by `web/src/specCoverage.test.ts` (`docs/specs/README.md`) |
| `web/INTERACTION_COVERAGE.md` | Per-callback and per-mechanic coverage: implemented + tested + test ref + date | Update with every handler/interaction change; enforced by `callbackCoverage.test.ts` |
| `docs/enhancements.md` | Open client-only feature specs (board rewind, draft pick helper) | Statuses verified against the code; pending items are summarized in `ROADMAP.md` §4.2; the built/dropped catalog is archived in `docs/history/enhancements-catalog.md` |
| `docs/history/` | The closed plan (`plan4`), the archived phase plan (`roadmap-phases.md`), the closed lobby roadmap (`lobby_roadmap.md`), the archived enhancement catalog (`enhancements-catalog.md`), the resolved-work archive of the roadmap (`roadmap-resolved-2026-10.md`, `roadmap-resolved-2026-12.md`) and MCP overview (`mcp-overview.md`), and QA evidence logs (`qa/`) | Historical, **not normative**. Current behavior is defined by code + `INTERACTION_COVERAGE.md` + recorded fixtures; what is still open lives in `ROADMAP.md` §4 |
| `site/content.json` | Dashboard copy (phases, features, guards) | Keep in sync with `ROADMAP.md` when phases change |

## Ports (do not change without updating `AGENTS.md`, `scripts/lib.mjs`, `docs/deployment.md`)

| Service | Address |
|---|---|
| XMage server (testMode) | `localhost:17171` |
| Proxy WS | `ws://127.0.0.1:8787` |
| Proxy HTTP test page | `http://127.0.0.1:8788/index.html` |
| Vite dev | `http://localhost:5173` |
| FakeServer (fake-mode E2E) | port `8789` (per-test dynamic port in practice: `FakeServer.start(0)`) |
| Fake-mode E2E Vite | port `5175` (`strictPort`, `reuseExistingServer:false`) |
| `xmage-status` (ops dashboard, LAN-only, no tunnel) | `http://<host>:8790` — `ops/status/`, see `ops/status/README.md` |

## Quick commands

```bash
node scripts/ctl.mjs start all     # server + proxy + vite (non-blocking)
node scripts/ctl.mjs stop all
node scripts/test.mjs              # full suite (see docs/testing.md)
node scripts/tail.mjs proxy        # tail proxy logs (.run/*.log)
```

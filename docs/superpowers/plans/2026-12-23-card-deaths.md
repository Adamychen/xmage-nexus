# Card Deaths Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** A card that leaves the battlefield for good comes apart in its own picture, in one of four ways.

**Architecture:** `cardBreak.ts` animates one picture coming apart (step and draw, no DOM). `VfxEngine.breakCard` owns the running ones. `deathFx.ts` picks the style from the spell that just resolved and finds the picture the card was wearing. The flight to the pile stays as the clock of the handover, but its clone is not drawn: a wisp of light makes the trip.

**Tech Stack:** TypeScript, Canvas 2D, vitest, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-23-game-fx-quality-design.md`, phase 3. The look was approved on a throwaway page.

## Global Constraints

- Styles: `shatter` (default), `burn` (a red spell killed it), `wither` (a black one, not red), `light` (exile).
- The server does not say why a card died. The cause is a spell that has just left the stack and targeted it, or that targeted nothing; when in doubt, `shatter`. A creature killed in combat shatters.
- The board closes the gap exactly when it does today; the picture is gone within 1 s.
- Sacrifices, lands and bounces keep their current animation. Tokens die like cards.
- Effects off or reduced motion: nothing (FX-1, FX-2). The picture is the one the card wore (FX-13).
- Never read pixels back from the board canvas: card images come from another origin.

## Review Focus

- The picture is not in the image cache: a plate with the card's name breaks instead, never an empty hole.
- A tapped card breaks lying down; a compact tile breaks as a tile.
- A board wipe of twenty creatures: fewer pieces each, frame times hold.
- A death while the tab is hidden, or as the game is left: nothing plays later.
- A creature that blocks and dies in the same update in which an unrelated red spell resolves: shatters.

### Task 1: The picture comes apart

**Files:** create `web/src/fx/cardBreak.ts` + test; modify `vfxEngine.ts`.
**Produces:** `type DeathStyle = 'shatter' | 'burn' | 'wither' | 'light'`; `VfxEngine.breakCard(picture: HTMLCanvasElement | null, box: BreakBox, style: DeathStyle): void`; `VfxEngine.wisp(from: Point, to: Point, style: DeathStyle, durationSec: number): void`; `BreakBox { cx, cy, w, h, rotated }`.
- [x] Tests red first: each style is gone within 1 s; many at once get fewer pieces; effects off, reduced motion or a hidden tab draw nothing; `clear` drops them.

### Task 2: Cause and picture

**Files:** create `web/src/board/deathFx.ts` + test.
**Produces:** `deathStyle(id, resolved: CardView[], inCombat: boolean): DeathStyle`; `breakBox(rect, size): BreakBox`; `breakPermanent(id, name, rect, size, style): void`.
- [x] Tests red first for the rules above and the box of tapped and compact cards.

### Task 3: Wire it

**Files:** modify `gameTransitionEngine.ts`, `flightManager.ts` (option `broken: DeathStyle`), `FlyingCardOverlay.tsx/.css`, `impactFx.ts` and their tests.
- [x] A Bolt that kills burns, a black spell withers, combat shatters, exile is light, a token breaks with no flight, a sacrifice does not break.

### Task 4: Gallery, rule, browser test, checks

- [x] Entries for the four deaths and a token; rule FX-19; e2e; frame times of a twenty-creature wipe at 4x throttle; screenshots; unit, typecheck, build, related e2e; self-review; commit.

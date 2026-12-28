# Mythic and Legendary Entries Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A mythic or legendary permanent makes an entrance when it resolves.

**Architecture:** `board/grandEntry.ts` decides, as the view arrives, which entering card gets the entrance. The entry flight carries that decision and its clone plays it (`FlyingCardOverlay`), with the light, the darkness and the cracks on the canvas behind it (`fx/entryEffects.ts`).

**Tech Stack:** TypeScript, GSAP, Canvas 2D, vitest, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-23-game-fx-quality-design.md`, phase 4. The look, from the stack to the table, was approved on a throwaway page.

## Global Constraints

- Legendary: the table dims, the card holds large in the centre, its name appears in gold; lands at 1.1 s. Mythic: darker, turning, rays of its colours, foil, the ground cracks; lands at 1.13 s. Both: everything; lands at 1.33 s.
- Only the first time a card of that name enters in a game; later entries and lesser cards entering in the same update keep the short entry of today.
- Lands, tokens and face-down cards never. A countered spell never.
- On the stack such a spell only glows softly.
- Input is never blocked (FX-4). Effects off or reduced motion: nothing (FX-1, FX-2). Colours from tokens (FX-11).

## Review Focus

- The slot and the engine both start the entry flight: they must agree on its length.
- The row moves while the card is held in the centre: it must land on the slot's place at that moment.
- A heavy mythic: one impact, not the slam and the landing.
- The card dies or the game is left mid-entrance: no darkness stays behind.
- A long name, a two-faced card, an interface at 150%.

### Task 1: Who makes an entrance
**Files:** create `web/src/board/grandEntry.ts` + test; modify `flightManager.ts`, `gameTransitionEngine.ts`.
**Produces:** `grandRank(card)`, `primeGrandEntries(prev, next)`, `grandEntryOf(id): GrandEntry | null`, `isGrandName(name)`, `clearGrandEntries()`; `FlightRecord.grand`.
- [x] Tests red first for each rule above, then the code.

### Task 2: Light, darkness and cracks
**Files:** create `web/src/fx/entryEffects.ts` + test; modify `vfxEngine.ts`.
**Produces:** `VfxEngine.entrance(options)`, `VfxEngine.entranceLanding(rect, options)`.
- [x] Gone within 1.3 s of landing; nothing with effects off, reduced motion or a hidden tab; `clear` drops it.

### Task 3: The card and its name
**Files:** modify `FlyingCardOverlay.tsx/.css`, `StackZone.tsx/.css` and tests.

### Task 4: Gallery, rule FX-20, browser test, checks
- [x] Screenshots from the stack, at 150% and on a four-player table; frame times at 4x throttle; unit, typecheck, build, related e2e; self-review; commit.

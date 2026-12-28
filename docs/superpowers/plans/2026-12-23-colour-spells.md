# Colour Spells Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A spell flying from the stack to its target looks like its colours, for all 32 colour identities.

**Architecture:** `spellEffects.ts` holds the 17 authored effects and the rule for three and four colours, written against a small `SpellStage`. `spellLayer.ts` implements that stage (timed jobs, vines, bolts, beams, discs, washes) and is owned by `VfxEngine`, which keeps the textured sprites. `projectileFx.ts` stays the clock: the impact starts when the hit lands.

**Tech Stack:** TypeScript, Canvas 2D, vitest, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-23-game-fx-quality-design.md`, phase 2. The look was approved on a throwaway page.

## Global Constraints

- Flight time does not change (260-480 ms) and the hit still shows on landing (FX-4, FX-6).
- Effects off or reduced motion: nothing is drawn (FX-1, FX-2). Speed is applied once (FX-3).
- Colours come from `web/src/ui/tokens.css` (FX-11). One gallery entry replays every identity (FX-12).
- One colour, two colours, colourless and five colours are authored; three and four are a braid of their colours, each leaving its mark in turn.
- The target stays readable: everything is gone 1 s after landing, and roots are thin and brief.
- The server does not say whether a spell helps or harms, so roots surround the target and never squeeze it.

## Review Focus

- The target leaves the screen in flight: the impact lands where it was last seen.
- The game is left in flight: a late landing draws nothing on the next screen.
- One spell with ten targets: the sprite budget holds and every target still gets its impact.
- The target is a wide player bar: the effect stays the size of a card.
- A stack ability with no colour: colourless pulse, no crash.

---

### Task 1: Identity, textures and palette

**Files:** create `web/src/fx/spellIdentity.ts` + test; modify `vfxSprites.ts`, `vfxPalette.ts`, `ui/tokens.css`.

**Produces:** `spellIdentity(colors: readonly string[]): string` (letters in WUBRG order, no repeats, `'C'` when empty); `ALL_IDENTITIES: string[]` (32); sprite kinds `leaf | shard | petal | drop`.

- [x] Test `FX-18: names a spell by its colours in WUBRG order` (`['g','w']` → `WG`, `['r','r']` → `R`, `[]` and `['c']` → `C`), and that `ALL_IDENTITIES` has 32 distinct entries. See it fail, implement, see it pass, commit.

### Task 2: Spell layer and the effects

**Files:** create `web/src/fx/spellLayer.ts`, `web/src/fx/spellEffects.ts`, `web/src/fx/spellEffects.test.ts`; modify `vfxEngine.ts`.

**Produces:** `VfxEngine.spell(from: Point, target: RectLike, identity: string, durationSec: number): SpellFlight` with `land(target?: RectLike | null): void`. Replaces `VfxEngine.projectile`.

- [x] Tests, each run red first: every identity draws in flight, draws its impact on `land`, and is drained 1 s later; no two identities leave the same signature of sprites and strokes; no impact before `land`, however late; `land` after `clear` draws nothing; ten at once stay under the sprite budget and each still draws an impact; effects off or reduced motion draws nothing.
- [x] Implement, see them pass, commit.

### Task 3: Wire it to the stack

**Files:** modify `projectileFx.ts` + test, `dev/ArenaFxSandbox.tsx`, `dev/galleryFixtures.ts` (the gallery Bolt gets its red cost).

- [x] Tests, red first: the whole identity is passed, not the first colour; the duration handed to the engine is unscaled at half speed (FX-3); the impact is drawn on the rectangle measured on landing.
- [x] Implement, see them pass, commit.

### Task 4: Gallery, rule and browser test

**Files:** create `web/src/dev/SpellColoursStage.tsx`; modify `galleryFixtures.ts`, `GalleryScreen.tsx/.css`, `e2e/animations-play.spec.ts`, `docs/specs/fx.md` (FX-18), the design spec.

- [x] Entry `anim:spell-colours` "Spells by colour (all 32)": a button per identity; Replay plays them in turn.
- [x] e2e `FX-18`: a red and a blue spell paint their own colours at the target, and the canvas is empty afterwards.
- [x] Look at every identity in screenshots over a real board. Measure frame times at 4x CPU throttle against the board at rest (a stricter reference than the old projectile).
- [x] Unit suite, typecheck, build, related e2e, self-review, commit.

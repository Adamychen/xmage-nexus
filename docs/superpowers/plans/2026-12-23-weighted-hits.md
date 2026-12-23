# Weighted Hits Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A combat hit looks as heavy as the damage it deals, and the one that kills a player has its own finisher.

**Architecture:** `StrikePlan` carries the attacker's power and whether it is the lethal strike. A pure `hitWeight` turns power into 0..1, and shake, hitstop, recoil, particles and damage number all read that one value. The particles are textured sprites drawn by the existing Canvas 2D `VfxEngine`; no new dependency.

**Tech Stack:** React 19, TypeScript, GSAP 3.15, Canvas 2D, vitest, Playwright (fake mode).

**Spec:** `docs/superpowers/specs/2026-12-23-game-fx-quality-design.md` (item 1 only; items 2-4 get their own plans). Look approved by the user on 2026-12-23 from a throwaway spike: rebuild it test-first, do not copy the spike in.

## Global Constraints

- Paths are relative to `web/`; run commands there. Base the work on `master`, in its own worktree: the current checkout holds unrelated uncommitted changes.
- Turns do not get longer: a strike stays 560 ms (`STRIKE_MS`), 240 ms apart, impact planned at 280 ms. Existing `combatStrikes.test.ts` timings must pass unedited.
- Clicks are never blocked (FX-4). Life and damage change with the hit (FX-6).
- Effects off (FX-1), reduced motion (FX-2) and speed (FX-3) keep working.
- Colours come from `resolveVfxRgb` tokens (FX-11). English only. No code comments unless they state a constraint. No new dependency.
- Rule and tests travel together: test titles carry `FX-17`; `src/specCoverage.test.ts` enforces it.
- Commit only once the user has authorised commits for this work.

## Review Focus

1. **Half speed:** `durS` is already divided by the speed and GSAP's global clock divides it again, so at 0.5x the hit's 560 ms backstop fires before the lunge arrives (~985 ms). Expected: hit and arrival coincide at every speed. (Task 2)
2. **Several attackers in a row:** a heavy board shake (~420 ms) outlives the 240 ms gap. Expected: the new shake replaces the old and the board ends exactly at rest. (Task 2)
3. **Tapping during a shake:** card centres are read from the screen, so a shaken board looks like moved cards. Expected: no card slides because the board shook (FX-16). (Task 2)
4. **Odd power:** `*`, empty, negative, 0 or 40. Expected: weight 0 for the first four, 1 for the last, never NaN. (Task 1)
5. **Damage number whose card dies or scrolls mid-flight:** Expected: it finishes where it started and is removed. (Task 4)

---

### Task 1: Weight and lethality of a strike

**Files:** Create `src/board/hitWeight.ts`, `src/board/hitWeight.test.ts`. Modify `src/board/combatStrikes.ts` (`StrikePlan`, `planDamageStrikes`). Test also in `src/board/combatStrikes.test.ts`.

**Interfaces — Produces:**
- `hitWeight(damage: number | string | null | undefined): number`: `clamp(damage / 10, 0, 1)`; anything not a positive finite number is 0.
- `StrikePlan { attackerId: string; targetId: string; power?: number; lethal?: true }`. Both optional and left out when unknown/false, so the existing `toEqual` assertions hold.

- [ ] **Step 1: Write the failing tests**

```ts
it.each([[1, 0.1], ['4', 0.4], [10, 1], [40, 1], [0, 0], [-2, 0], ['*', 0], ['', 0], [undefined, 0]])(
  'FX-17: %s damage weighs %s', (damage, weight) => expect(hitWeight(damage)).toBeCloseTo(weight))
```

In `combatStrikes.test.ts`, using its `view`/`makePlayer`/`makePermanent` helpers:
- `FX-17: a strike carries its attacker's power`: attacker `{ power: '6' }` unblocked → plan `power` is `6`; attacker with no power → no `power` key.
- `FX-17: only the last strike at a player it kills is lethal`: two unblocked attackers, `p-opp` life 5 → 0: lethal flags `[undefined, true]`. Same with `hasLeft: true` in the next view. Life 5 → 1: none. A strike at a blocker: never.

- [ ] **Step 2:** `npx vitest run src/board/hitWeight.test.ts src/board/combatStrikes.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Power is read from the attacker's card (`cardOf`). Lethal: target is a player whose `life` in `nextGame` is ≤ 0, or whose `hasLeft` turned true; mark only the last plan of the final list aimed at them.
- [ ] **Step 4:** Same command. Expected: PASS, old tests included.
- [ ] **Step 5: Commit** `feat(web): combat strikes know their weight and the lethal hit (FX-17)`

### Task 2: Movement with weight

**Files:** Modify `src/fx/fxEngine.ts`, `src/board/combatStrikes.ts` (`runStrike`, `impactFeedback`), `src/board/useTapFlip.ts`. Tests in `src/fx/fxEngine.test.ts`, `src/board/combatStrikes.test.ts`, `src/board/useTapFlip.test.ts`.

**Interfaces**
- Consumes: `hitWeight`, `StrikePlan.power`.
- Produces, in `fxEngine.ts`: `fxImpactShake(target: Element, weight: number): gsap.core.Timeline | null` and `boardShakeOffset(): { x: number; y: number }` (current GSAP x/y of `.board-shell`, zeros when at rest or absent). `impactFeedback(el: Element, angle: number, weight: number, lethal: boolean): void`.

Values, with `k` the weight (all from the approved spike, fitted to the 560 ms budget):

| Part | Value |
|---|---|
| Shake | amplitude `2.5 + 15k` px, `5 + round(5k)` swings of 36 ms, decay `(1 - i/n)^1.5`, y at 0.6 of x opposed; no rotation |
| Who shakes | the target at `k`, `.board-shell` at `0.7k` |
| Wind-up | back `0.06 + 0.16k` of the vector, scale `1.04 + 0.16k`, tilt `-5k`°, 0.20 of the strike |
| Lunge | scale `1.06 + 0.12k`, tilt `3k`°, 0.24 of the strike (lands at 0.44, as today) |
| Hitstop | `30 + 100k` ms |
| Return | the rest, so the timeline totals 0.86 of the strike |

- [ ] **Step 1: Write the failing tests**
  - `FX-17: a heavier hit shakes wider and longer`: weight 1 against 0.1 → greater `duration()`; both end with x and y at 0.
  - `FX-17: a new shake on the same element replaces the one running`: two calls → one active timeline, at rest when it finishes.
  - `FX-17: a heavy strike takes no longer than a light one`: powers 1 and 12 → `holdMs` 560 for both; no ghost left at 600 ms.
  - `FX-3, FX-17: at half speed the hit waits for the lunge to arrive`: speed 0.5, sample the ghost when `combat_hit` plays → its x/y equal `strikeVector` within 2 px. Same at 1.5.
  - `FX-16: a shaken board does not make its cards slide`: `.board-shell` offset by GSAP x 12 between two commits, with one card tapped → the untapped card gets no tween.
- [ ] **Step 2:** `npx vitest run src/fx/fxEngine.test.ts src/board/combatStrikes.test.ts src/board/useTapFlip.test.ts`. Expected: new tests FAIL.
- [ ] **Step 3: Implement.** Strike tweens are built from unscaled `STRIKE_MS / 1000`, since the global GSAP clock applies the speed; `setTimeout` backstops keep the scaled duration, and the landing backstop sits at the scaled 280 ms. `useTapFlip` subtracts `boardShakeOffset()` from each centre. Keep the `took-damage` class: e2e reads it.
- [ ] **Step 4:** Same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): shake, hitstop and recoil scale with the damage (FX-17)`

### Task 3: Textured impact and the lethal finisher

**Files:** Create `src/fx/vfxSprites.ts`, `src/fx/vfxSprites.test.ts`. Modify `src/fx/vfxEngine.ts`, `src/board/combatStrikes.ts` (`impactFeedback`). Tests in `src/fx/vfxEngine.test.ts`, `src/board/combatStrikes.test.ts`.

**Interfaces**
- Produces: `getSprite(kind: 'glow' | 'streak' | 'puff' | 'ring', color: VfxColorKey, variant?: number): HTMLCanvasElement | null`: cached per key; null with no 2D context (jsdom). `clearSpriteCache(): void`, called by `clearVfxPaletteCache`.
- Produces: `VfxEngine.combatHit(x: number, y: number, angle: number, weight: number, lethal?: boolean): void`.

| Part | Count and size at weight `k` |
|---|---|
| Glow, white-hot + ember | `80 + 200k` → `120 + 300k` px, `0.1 + 0.1k` s; ember `0.22 + 0.2k` s, alpha `0.35 + 0.4k` |
| Streaks, gold, along the velocity | `round(9 + 52k)`, fan ±`0.7 + 0.7k` rad round the strike angle, speed 180 to `420 + 680k` px/s, gravity 520 |
| Dust puffs, ash, drawn below the light | `round(20k)`, thrown out in a ring |
| Soft ring, only above `k` 0.3 | 40 → `180 + 300k` px, alpha `0.75k` |
| Lethal, on top of the hit at `k` 1 | second ring in blood to 620 px, 0.6 s, and 24 rising embers for 1.1 s |

- [ ] **Step 1: Write the failing tests**
  - `FX-17: a heavier hit throws more particles`: `activeCount()` after weight 1 is over 3 times that after 0.1; both drain to 0 within 2 s of `step`.
  - `FX-17: the lethal hit adds its finisher`: lethal count is above the same weight without it.
  - `FX-1, FX-2: combatHit draws nothing with effects off or reduced motion`: count 0.
  - `getSprite returns the same canvas for the same key and null without a 2D context`.
  - `FX-17: the strike hands its weight and lethality to the impact`: spy on `vfx.combatHit`; a power 12 lethal strike → weight 1, `true`; a power 1 strike → 0.1, `false`.
- [ ] **Step 2:** `npx vitest run src/fx src/board/combatStrikes.test.ts`. Expected: new tests FAIL.
- [ ] **Step 3: Implement.** Puff: about 22 soft radial lobes with 9 bites taken out by `destination-out`, 4 variants. Streaks stretch by `1 + speed / 170`. `combatHit` replaces `vfx.slash` and `spawnImpact('sparks')` in `impactFeedback`; update the one existing assertion that counts `sparks` in a strike. A lethal strike uses weight 1 for movement too. Other callers of `slash` and `sparks` stay as they are.
- [ ] **Step 4:** Same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): textured combat impact and a lethal finisher (FX-17)`

### Task 4: The damage number stays readable

**Files:** Modify `src/board/DamageNumber.tsx`, `src/board/DamageNumber.css`, `src/board/overlayRoot.ts` (export the existing `bodySurface`). Test `src/board/DamageNumber.test.tsx`.

**Interfaces:** Consumes `hitWeight`. `<DamageNumbers targetKey>` keeps its signature; the number is portaled into `bodySurface()` with `position: fixed`, placed once at mount from an empty in-place marker's parent rect (50% across, 34% down).

- [ ] **Step 1: Write the failing tests**
  - `FX-17: the number is drawn above the particles, outside its card`: its parent is the body surface, not the render container.
  - `FX-17: a bigger hit shows a bigger number`: `--dmg-scale` is `1.09` for 1 and `1.9` for 12 (`1 + 0.9 * hitWeight(amount)`).
  - `the number finishes where it started when its card moves, and leaves with its card`: move the parent rect → same left/top; unmount → no `.damage-number` in the document.
  - Existing tests query `document` instead of `view.container`.
- [ ] **Step 2:** `npx vitest run src/board/DamageNumber.test.tsx`. Expected: new tests FAIL.
- [ ] **Step 3: Implement.** `z-index: 999997`: above `.vfx-canvas` (999995), below cards in flight (999999). Multiply the keyframes' scales by `var(--dmg-scale, 1)`.
- [ ] **Step 4:** Same command. Expected: PASS.
- [ ] **Step 5: Commit** `fix(web): damage numbers stay above the impact and grow with it (FX-17)`

### Task 5: Rule, gallery and real-browser proof

**Files:** Modify `docs/specs/fx.md`, `docs/lessons.md`, `src/dev/galleryFixtures.ts`, `src/dev/galleryFixtures.test.ts`, `e2e/animations-play.spec.ts`.

- [ ] **Step 1: Write the failing tests.** Add `anim:hit-light` (1), `anim:hit-heavy` (12, opponent survives) and `anim:hit-lethal` to the id list in `galleryFixtures.test.ts`. In `animations-play.spec.ts`:
  - `FX-17: a heavy hit shakes the board more than a light one`: sample `.board-shell` displacement every frame after Replay; heavy peak is over 2 times the light one, and both end at 0.
  - `FX-17: the damage number is above the particles`: its computed `z-index` exceeds the canvas's, and it lies inside the viewport.
- [ ] **Step 2:** `npx vitest run src/dev/galleryFixtures.test.ts`. Expected: FAIL, entries missing.
- [ ] **Step 3: Implement the entries**, group `Animaciones`, on `withTwoAttackers` + `replayQuiet` + `dealCombatDamage`, changing the attacker's power and the opponent's life.
- [ ] **Step 4: Write the rule** in `fx.md`:

> ### FX-17 · A hit weighs what it deals
> A combat strike's shake, pause on contact, recoil, particles and damage number grow with the attacker's power, from a graze at 1 to the full effect at 10 or more. The last strike at a player who dies of it gets a finisher of its own. No hit takes longer than another: the weight is spent inside the same strike time, and the damage number is always drawn above the effect.
> - Why: a 1/1 and a 12/12 landed with the same shake and flash, so the biggest moment of a combat read like the smallest (user decision, 23-dec-2026).

  Its `Guard:` line lists the test files above. Add the double speed scaling to `docs/lessons.md`; spell projectiles have it too and are fixed in the next plan.
- [ ] **Step 5: Verify, in parallel:** `npx vitest run` · `npx tsc -b --noEmit` · `npx playwright test animations-play combat-strikes game-feel tapped-rotation mana-stack`. Expected: all PASS.
- [ ] **Step 6: Look at it.** Replay the three entries, screenshot the impact and read the images. On `anim:hit-heavy` record frame times: p95 under 20 ms at 4x CPU throttling.
- [ ] **Step 7: Confirm the guard can fail.** Force `hitWeight` to 0.2, see the e2e go red, restore it.
- [ ] **Step 8: Commit** `docs(web): FX-17, gallery entries and browser guard for weighted hits`

Shipping (PR, version bump, release notes) is a separate step, on the user's word.

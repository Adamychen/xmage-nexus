# Game FX quality: design

Status: approved in conversation 2026-12-23. A throwaway spike comes first; the plan follows its verdict.

## Intent

The client already animates nearly everything that happens in a game. What makes it look less
attractive than it should is the visual quality of the effects, not their number. Working
assumption, stated to the user and not corrected: a player coming from MTG Arena should not feel a
drop when they arrive.

## What is weak today

- Particles are flat circles and thin rings: no smoke, flame, stretched sparks or glow.
- Every colour throws the same projectile with another tint; a multicolour spell uses its first
  colour only.
- Every combat hit weighs the same, a 1/1 or a 12/12.
- A destroyed card fades out behind grey squares instead of breaking up its own art.

## What we build, in order

1. **Hits with weight**: shake, hitstop and flash scale with the damage dealt; the lethal hit has
   its own finisher.
2. **A spell per colour**: red fire with embers and smoke, blue water or arcane, white light, black
   draining mist, green roots. Multicolour spells mix theirs.
   Authored: five colours, ten pairs, colourless and all five; three and four colours follow a rule.
3. **Deaths made of the card itself**: it breaks into pieces of its own art, burns, or dissolves
   into light when exiled.
4. **Mythic and legendary entries**, more theatrical, kept to those cards so they do not tire.

## Constraints and non-goals

- Turns do not get longer and clicks are never blocked (FX-4). The hit still lands with its number
  (FX-6). Effects off, reduced motion and speed keep working (FX-1, FX-2, FX-3).
- Colours come from the tokens (FX-11); each effect gets a gallery entry (FX-12).
- No new kinds of game event are animated. No phone work.
- Failure would be: prettier effects that make the board harder to read, or that drop frames.

## Approaches

| Way | Trade-off |
|---|---|
| **Textured sprites on the existing 2D canvas (chosen; builder's call)** | No new dependency, reuses the engine, its reset and its settings. Ceiling: no real distortion or bloom |
| WebGL particle library | Higher ceiling (distortion, bloom), but a second renderer, more bundle and GPU context handling |
| Pre-rendered video or sprite sheets | Best-looking single effects, but needs an artist or licensed assets, and is heavy to download |

If the spike does not convince, WebGL is the next thing to try.

## Spike

Dev gallery only: the current bolt and strike next to the new ones, with a light and a heavy hit.
Not kept: whatever it teaches goes through the plan, test-first, with rules added to
`docs/specs/fx.md`.

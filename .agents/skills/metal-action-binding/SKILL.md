---
name: metal-action-binding
description: >-
  Bind split-body waist anchors, dual upward aim, enemy state machines, and vehicle
  animations (SV-001 tank, truck, helicopter, bosses) in IRON SLUG (src/cli/h5-metalslug-client.ts).
  Use when adding new poses, weapons, enemy behaviors, or vehicle animations.
---

# Metal Slug Action Binding & Animation Rules

## 1. Hero Split-Body Waist Synthesis (`drawCommando`)

- Measure each cell's horizontal waist center (`WAIST_CX` for `p1`/`p2`, `THROW_WAIST_CX` for `throwArt`).
- Split upper torso (`0..0.64`) and lower legs (`0.62..1.0`) via `drawArtRegion`, aligning waist X using:
  `upShiftX = (WAIST_CX[lowRow][lowCol] - WAIST_CX[upRow][upCol]) * (drawSize / 64)`.
- Keep `runBob = 0` so running boots stay planted on `GROUND_Y` / platforms.
- **Full-frame override**: when idle on ground (`!moving && pl.onGround && !throwing`) or ground melee (`pl.knifeTimer > 0 && pl.onGround`), force `lowRow = upRow; lowCol = upCol` and draw a single unsplit frame.
- **Dual upward aim**: standing + `↑` uses `upCol = 1` (90° vertical shot); moving + `↑` uses `upCol = 2` (45° diagonal shot).

## 2. Enemy State Machine (`updateWorld` + `drawEnemy`)

- `soldier` state priority:
  1. `flash || en.hitTimer > 0` -> `R1C2` (`en.flash = 0.04s` white flash + `en.hitTimer = 0.14s` full-color flinch).
  2. `en.fireAnimTimer > 0` -> `R1C1` (firing frame; skip `spawnMuzzleFlash` when sprite already includes muzzle fire).
  3. `en.moving` -> `R0C0..3` walk cycle.
  4. Idle -> `R1C0` (ready stance).
- `aimGlint` coordinates per enemy type: `grenadier (-16, -36)`, `shield (22, -22)`, `soldier (24, -28)`.
- Corpse knockback (`world.corpses`): set `facing: -knockDir` so flying soldiers face the player, and clamp rotation to `±0.25 rad`.

## 3. Vehicle & Boss Animations

- **SV-001 Tank (`drawTank`)**: engine micro-vibration (`Math.sin(world.time * 28) * 1.2`), driving tread toggle (`0.85`), smooth `gunAngle` lerp (`dt * 11`), headlight beam at `(36, -34)`.
- **Enemy `truck` & `heli` (`drawEnemy`)**: apply engine vibration, driving suspension bounce & `-0.024 rad` pitch, firing `recoil` kickback & tilt, spinning rotor/wheel indicators, and dark smoke below 50% HP.
- **Bosses (`drawBoss`)**: apply `engineBob`, `gunship` banking `pitch` + thruster flames, and `bs.recoil * 0.045` firing tilt.

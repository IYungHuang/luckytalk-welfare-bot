---
name: metal-character-sprites
description: >-
  Generate, chroma-key, despill, slice, and scale-calibrate 16-bit Neo Geo Metal Slug
  sprite sheets for heroes, enemies, POWs, vehicles, and destructible structures in IRON SLUG.
  Use when adding or replacing PNG sprite assets under assets/metal/.
---

# Metal Slug Character & Prop Sprite Pipeline

## 1. AI Generation Standard

- Generate sheets on a flat, solid `#FF00FF` bright magenta background (no text, no grid lines, no borders, no cast shadows on the background).
- Prefer `gemini-api image -m gemini-nano-banana-2.1 --aspect-ratio 16:9 --output-mime-type image/png --out <path>` (or `image-generator` subagent).
- Standard grid layouts in `assets/metal/`:
  - `p1_sheet.png`, `p2_sheet.png`: `4×3` (`256×192`, `64×64` cell) — Row 0: run 0..3; Row 1: idle, aim90, aim45, crouch; Row 2: jump, knife1, knife2, airDown.
  - `throw_sheet.png`: `2×2` (`128×128`, `64×64` cell) — Row 0: P1 windup/follow-through; Row 1: P2 windup/follow-through.
  - `enemy_soldier_sheet.png`: `4×2` (`256×128`, `64×64` cell) — Row 0: walk 0..3; Row 1: idle (`R1C0`), fire (`R1C1`), hit/flinch (`R1C2`), death (`R1C3`).
  - `enemy_special_sheet.png`: `4×2` (`256×128`, `64×64` cell) — Row 0: grenadier; Row 1: shield soldier.
  - `tank_anim_sheet.png`: `4×1` (`448×84`, `112×84` cell) — idle 0..1, driving 2..3.
  - `tank_vulcan_sheet.png`: `5×1` (`240×48`, `48×48` cell) — 0°, 22.5°, 45°, 67.5°, 90°.
  - `tower_sheet.png`: `3×1` (`768×256`, `256×256` high-res cell) — intact, damaged, rubble.

## 2. Chroma-Key, Despill & Slicing

- Run `/usr/bin/python3` + Pillow (`scripts/slice_metal_sprites.py` or inline script):
  - Remove `#FF00FF` magenta (`r > 155 and b > 155 and g < 135 and r - g > 40 and b - g > 40`).
  - Despill remaining purple fringe (`r > g + 22 and b > g + 22`: clamp `r, b <= g + 18`, halve alpha).
  - Use `Image.NEAREST` for `64×64` pixel characters and `Image.LANCZOS` for `256×256` large structures (such as `tower_sheet.png`) to prevent blocky upscaling.
  - Bottom-align every cell (`dy = cell_h - nh`) with uniform scale across states of the same entity.

## 3. Scale Calibration & Registration

- Measure non-transparent bounding heights so entities maintain classic Metal Slug proportions:
  - Hero `p1`/`p2`: draw at `68×68` (~53.1px standing body).
  - Grenade `throwArt`: draw at `57×57` (~53.4px body, preventing 20% pop-in growth).
  - Enemy `soldier`/`special`: draw at `54×54` (~45.5–47px body).
  - `POW`: per-frame `POW_SZ = [36, 45, 46, 45]` (kneeling `36`, standing/saluting/running `45–46`).
- Whitelist new PNG filenames in `METAL_ASSET_FILES` (`src/cli/h5-arcade.ts`), add to `ART_SRC` (`src/cli/h5-metalslug-client.ts`), and bump `?v=N` to bust `max-age=3600` browser cache.

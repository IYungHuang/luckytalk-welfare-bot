---
name: metal-scene-level-craft
description: >-
  Author 2.5D Metal Slug stages in IRON SLUG: ground perspective, platform alignment,
  shadow clipping, organic water coves, destructible watchtowers, stage gimmicks,
  elevated loot, hidden shoot-points, and boss encounters.
---

# Metal Slug Scene & Level Design Craft

## 1. 2.5D Ground & Platform Alignment

- Canvas is `640×360` with ~30° top-down ground band: `GROUND_Y = 320` (walkable road center), `GROUND_TOP_Y = 292` (`H - 68`).
- Platform sprite offsets (`props_terrain_sheet.png`):
  - Wooden bridge (`R1C0`, `jungle`/`desert`): `dy = pl.y - 18`, `clipTop = pl.y - 18`, `clipH = 38`.
  - Sandbag/steel deck (`R1C1`, `beach`/`citadel`): `dy = pl.y - 21`, `clipTop = pl.y - 21`, `clipH = 48`.
  - Destructible watchtower (`tower_sheet.png`, `256×256` cell): `drawW = 196`, `drawH = 182`, `drawY = pl.destroyed ? GROUND_Y - drawH : pl.y - 64`, clipped at `GROUND_Y + 4`.
- Landing tolerance is `±2px` (`p.x >= pl.x - 2 && p.x <= pl.x + pl.w + 2`); elevated enemy patrol bounds are inset `20px` from each platform end.
- Always use `findFloorInfo(wx, wy)` + `drawClippedShadow(...)` so shadows never overhang platform edges.

## 2. Organic Water Coves

- Render shallow water only where appropriate (e.g., M1 Jungle creek) using `getWaterShorePoints` + `traceWaterPath` (24-point `sin^0.52` arch envelope quantized to `2px`, zero sharp corners, no `ctx.stroke()` border).
- Layer order: (1) wet mud/sand halo -> (2) shallow translucent rim -> (3) deep clipped core -> (4) subtle mossy shoreline pebbles & glints; plus foreground ankle submersion (`GROUND_Y - 7`), pixel contact foam, and footstep-synced `spawnWaterSplash`.

## 3. Metal Slug Pacing & Entertainment Loops

- Structure each stage with distinct beats: warm-up -> dual-route elevated loot (POWs/crates on `terrace`/`bridge`) -> stage-specific gimmick + Mid-Boss (`amb_1`) -> SV-001 tank push (allow tank platforming) -> Boss arena with tactical platform & parachute supply drops.
- Include 3 hidden shoot-points (`world.secrets`) per stage, shield frontal-block / truck troop-drop counters, ammo stacking, and end-of-stage survival POW + intact tank bonuses.

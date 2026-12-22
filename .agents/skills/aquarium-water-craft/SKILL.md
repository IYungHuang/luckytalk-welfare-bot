---
name: aquarium-water-craft
description: Build and refine photorealistic Three.js/WebGL aquarium tanks, curved floor-to-ceiling water walls, underwater caustics, volumetric god-rays, micro-bubble curtains, marine snow, shallow-water wave PDE ripples, and procedural GLB swimming animations for fish and jellyfish in LuckyTalk Arcade. Use when adding or upgrading aquatic exhibits, tanks, corals, mollusks, or water optics under src/cli/h5-aquarium-*.ts and src/cli/h5-island-landmarks.ts.
---

# Aquarium Water Optics, Physics & Marine Animation Craft

Use this skill for aquarium halls, display tanks, curved jellyfish walls, bounded ponds, and procedural animation of static CC0 marine GLBs. Never add/remove Three.js lights or toggle `castShadow` at runtime—drive all optical mood shifts through shader uniforms.

## 1. Display Tank & Curved Water-Wall Optics

- **Backlight & Volumetric God-Rays (`jellyBackMat` pattern)**:
  - Layer 3+ slanted curtain rays (`slant = vUv.x * 18.0 + (1.0 - h) * 2.6`, high-power sine lobes `pow(0.5 + 0.5 * sin(...), 5..7)`) over a deep sapphire-to-cyan vertical gradient.
  - Add subtle horizontal edge vignette so the panoramic curve reads with real museum depth.
  - Modulate palette and luminance smoothly with `uDayMix` (`1.0 - nightWeight`): crisp icy cyan by day, richer deep indigo by night.
- **Dual-Layer Underwater Caustics (`jFloorMat` / back panel)**:
  - Combine interfering wave sheets (`abs(w1 + w2)`) raised to `pow(..., 4.0..5.0)` for crisp shimmering caustic filaments across both the sandy seabed and upper back glass.
- **Overhead Water Surface (`jTopWaterMat`)**:
  - For tall floor-to-ceiling tanks, place a subtle undulating translucent sheet just below the cornice (`y = Y_TOP - 0.08`) so upward sightlines reveal a live rippling water ceiling.
- **Low-Iron Fresnel Curved Glass (`jGlassMat`)**:
  - Use a custom `ShaderMaterial` (`transparent: true`, `depthWrite: false`, `side: THREE.BackSide` for inward-facing arcs).
  - Keep center crystal clear (`alpha ≈ 0.045`), lift icy-cyan edge refraction via `pow(1.0 - abs(dot(N, V)), 2.8)`, add subtle top/bottom edge tint and one slow-gliding specular sheen band.

## 2. Micro-Bubbles, Marine Snow & Capillary Surface Ripples

- **Two-Layer Micro-Bubble Curtain (single GPU `Points` draw call)**:
  - Back layer (~60%): fine champagne-like curtain hugging the rear wall (`r = R_BACK - 0.09..0.33`).
  - Front/mid layer (~40%): larger crystal bubbles distributed across the water column.
  - Physical vertex shader terms:
    - Pressure-driven expansion as bubbles rise (`expand = 0.82 + hFrac * 0.56`).
    - Lateral vortex sway increasing with height (`swayAmp = 0.045 + hFrac * 0.075`).
    - Smooth top/bottom fade-in/out (`smoothstep(0.0, 0.42, yRel) * smoothstep(span, span - 0.62, yRel)`).
    - Fragment dual-specular ring (`spec1` upper-left key + `spec2` lower-right caustic bounce) on `AdditiveBlending`.
- **Marine Snow (single GPU `Points` draw call)**:
  - ~150–200 tiny low-alpha bokeh motes drifting on slow orthogonal sines (`uTime * 0.16..0.24`) for water volume and camera parallax.
- **Bounded Surface Ripples & Obstacle SDF**:
  - Run `createShallowWaterSim` (64×64 CPU 2D PDE) masked by the glass boundary and submerged sculpture contour SDF (e.g., Poseidon's 12-circle waterline SDF `POSEIDON_WATERLINE_CIRCLES`).
  - Keep flat bubble-burst capillary overlays on `NormalBlending` with low max alpha (`<= 0.14`) so bursts never blow out into HDR white rings.

## 3. Procedural Animation for Static CC0 Marine GLBs

Always inspect actual vertex bounds before assigning shader masks (`POSITION` accessor scan), compress embedded textures to `512px JPEG q76` via `sips`, and document CC0 source URLs in `assets/aquarium/LICENSES.md`.

### Fish (Aquarium & Pond Shared GLBs)
- **Axis normalization**: Mint.gg GLBs face `+Z` (`uLocalFwdZ = 1.0`, lateral `X`); `world-fish-glb` (`treasure_dragon`) faces `+X` (`uLocalFwdZ = 0.0`, lateral `Z`).
- **Cached vertex attributes**: Every loader populating `window.__LT_FISH_GLB_CACHE__` must compute `aFishU` (`0 = snout`, `1 = tail`) so switching from Main Island to Aquarium never leaves `aFishU = 0.0`.
- **Per-species fin masks (`uGlbFinMask` / `uPondFinMask`)**:
  - Never share one hardcoded lateral/vertical threshold across sleek and round species—fat bodies (puffer, clownfish) get caught inside fin masks and wobble like jelly.
  - Measure `bodyLat` / `finLat` and `bodyY` / `finY` per GLB and pass `vec4(pecMin, pecMax, finYMin, finYMax)`.
  - Keep gill breathing subtle (`0.0032` in aquarium shader, `0.0055` in pond shader) and balance fin flutter frequency/amplitude cleanly with Burst-and-Glide swimming cadence.

### Jellyfish wall depth and long-tentacle jellyfish (`h5-aquarium-jelly.ts`)
- The tank is physically deep (`JWALL_R_FRONT` to `JWALL_R_BACK`); the hall wall, dado and belt ring are cut open behind it. Derive every radius from `JWALL_DEPTH` and never fake perspective by scaling an animal with its depth.
- Colour loss comes from `JELLY_WATER_GLSL`: `jwPath` measures the sight line inside the water, `jwAbsorb` fades it to `jwColor`. Use both on anything new inside the tank, with `fog = false`.
- Each swarm species has a far layer (decimated) and a near layer, re-sorted back to front every frame because the materials do not write depth.
- `createJellySim` (Pacific sea nettle) is pure numbers: node chains with anisotropic water drag, bell jet and rim vortex, fixed 1/60 s substeps. `bellPoint` and `JELLY_BELL_GLSL` must stay the same shape, or the tentacles come off the rim.
- Thin transparent ribbons need `centroid` varyings: MSAA extrapolation at their edges gives NaN, seen as black dots.

### Jellyfish (`InstancedMesh` Swarms)
- Batch each species into **one `THREE.InstancedMesh`** (e.g., 156 jellyfish across 3 species = **3 draw calls**).
- Bake centering offset into cloned geometry (`geo.translate(-ct.x, -ct.y, -ct.z)`).
- Store per-instance `(phase, speed)` in `InstancedBufferAttribute('aJellyInst', ..., 2)` for independent bell-pulse rhythms (`transformed.xz *= jRad` on upper bell, delayed sinusoidal wave on lower tentacles).
- **Avoid robotic vertical bobbing**: drive positions with wide curved Lissajous wandering (`thOff`, `rOff`, `yWander`) + jet-pulse surge, and orient `bankZ`, `pitchX`, and `yawY` from the instantaneous horizontal velocity tangent `vTh`.

## 4. Hall Architecture & Safety Guardrails

- **No clipping wall ornaments**: skip decorative wall niches, golden arches, and sconces on bays covered by a flush water wall (e.g., bays `7..11` behind Poseidon's 120° north jellyfish wall).
- **Sightline clearance**: arrange personal mini-tank pedestals along the flanking East/West arcs so the entrance axis to Poseidon and the jellyfish wall remains unobstructed.
- **Template & asset rules**:
  - Never put unescaped backticks or `${` inside `String.raw` modules.
  - Never put `.glb`/`.gltf`/`.png`/`.jpg`/`.jpeg`/`.webp` substrings in `h5-aquarium-*.ts` or `h5-arcade.ts` (serve as `*.bin` via `AQUARIUM_ASSET_FILES`).
  - Include `UTIME_UNIFORM_GUARD` whenever vertex patches reference `uTime`.
  - Document every registered `assetId`, `*.bin` path, `https://` source URL, and `CC0` license in `assets/aquarium/LICENSES.md`.

## 5. Verification Checklist

1. `npx prettier --write <touched-files>`
2. `pnpm typecheck && npx vitest run test/cloud/aquarium.spec.ts && pnpm build:h5`
3. Headless Chrome verification on macOS using native GPU flags (`--headless=new --enable-webgl --ignore-gpu-blocklist`, no slow SwiftShader unless required): verify `0` console/WebGL errors, HTTP `200` on all asset endpoints, and visually inspect both **day** and **night** (`localStorage.luckytalk_island_v1 = {"timeStage":"night"}`) screenshots via `read_file`.

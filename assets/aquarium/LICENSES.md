# Aquarium 3D & PBR Texture Asset Licenses

All external PBR textures in this directory are sourced from **Poly Haven** under the **CC0 1.0 Universal (Public Domain Dedication)** license (`https://creativecommons.org/publicdomain/zero/1.0/`). Each texture set was downloaded as 1K PNG (`Diffuse`, `nor_gl` OpenGL tangent-space normal, `Rough`) and downsampled cleanly to `512x512` (JPEG quality ~90 for albedo/roughness, lossless 8-bit RGB PNG for normal maps). Texture files are stored with a `.bin` suffix on disk (matching `poseidon.bin`) and served via extensionless `/api/arcade/assets/aquarium/<assetId>` routes with explicit `Content-Type` headers.

## Asset Inventory

| Filename                   | Endpoint `<assetId>`   | Original Asset Name / ID                                       | Author        | Source URL                                              | License                        | Resolution / Format                   | Download Date |
| -------------------------- | ---------------------- | -------------------------------------------------------------- | ------------- | ------------------------------------------------------- | ------------------------------ | ------------------------------------- | ------------- |
| `poseidon.bin`             | `poseidon`             | Poseidon Centerpiece Statue (repo binary glTF 2.0 asset)       | Project Asset | Local repository (`assets/aquarium/poseidon.bin`)       | Repository License (`LICENSE`) | glTF 2.0 Binary (`model/gltf-binary`) | Pre-existing  |
| `tex_terracotta_map.bin`   | `tex-terracotta-map`   | Red Plaster Weathered (`red_plaster_weathered`, Diffuse)       | Amal Kumar    | https://polyhaven.com/a/red_plaster_weathered           | CC0 1.0 Universal              | `512x512` JPEG (`image/jpeg`)         | 2026-12-21    |
| `tex_terracotta_nrm.bin`   | `tex-terracotta-nrm`   | Red Plaster Weathered (`red_plaster_weathered`, Normal OpenGL) | Amal Kumar    | https://polyhaven.com/a/red_plaster_weathered           | CC0 1.0 Universal              | `512x512` PNG (`image/png`)           | 2026-12-21    |
| `tex_terracotta_rgh.bin`   | `tex-terracotta-rgh`   | Red Plaster Weathered (`red_plaster_weathered`, Roughness)     | Amal Kumar    | https://polyhaven.com/a/red_plaster_weathered           | CC0 1.0 Universal              | `512x512` JPEG (`image/jpeg`)         | 2026-12-21    |
| `tex_driftwood_map.bin`    | `tex-driftwood-map`    | Rough Wood (`rough_wood`, Diffuse)                             | Rob Tuytel    | https://polyhaven.com/a/rough_wood                      | CC0 1.0 Universal              | `512x512` JPEG (`image/jpeg`)         | 2026-12-21    |
| `tex_driftwood_nrm.bin`    | `tex-driftwood-nrm`    | Rough Wood (`rough_wood`, Normal OpenGL)                       | Rob Tuytel    | https://polyhaven.com/a/rough_wood                      | CC0 1.0 Universal              | `512x512` PNG (`image/png`)           | 2026-12-21    |
| `tex_driftwood_rgh.bin`    | `tex-driftwood-rgh`    | Rough Wood (`rough_wood`, Roughness)                           | Rob Tuytel    | https://polyhaven.com/a/rough_wood                      | CC0 1.0 Universal              | `512x512` JPEG (`image/jpeg`)         | 2026-12-21    |
| `tex_seiryu_map.bin`       | `tex-seiryu-map`       | Mossy Rock (`mossy_rock`, Diffuse)                             | Rob Tuytel    | https://polyhaven.com/a/mossy_rock                      | CC0 1.0 Universal              | `512x512` JPEG (`image/jpeg`)         | 2026-12-21    |
| `tex_seiryu_nrm.bin`       | `tex-seiryu-nrm`       | Mossy Rock (`mossy_rock`, Normal OpenGL)                       | Rob Tuytel    | https://polyhaven.com/a/mossy_rock                      | CC0 1.0 Universal              | `512x512` PNG (`image/png`)           | 2026-12-21    |
| `tex_seiryu_rgh.bin`       | `tex-seiryu-rgh`       | Mossy Rock (`mossy_rock`, Roughness)                           | Rob Tuytel    | https://polyhaven.com/a/mossy_rock                      | CC0 1.0 Universal              | `512x512` JPEG (`image/jpeg`)         | 2026-12-21    |
| `tex_sand_map.bin`         | `tex-sand-map`         | Aerial Beach 01 (`aerial_beach_01`, Diffuse)                   | Rob Tuytel    | https://polyhaven.com/a/aerial_beach_01                 | CC0 1.0 Universal              | `512x512` JPEG (`image/jpeg`)         | 2026-12-21    |
| `tex_sand_nrm.bin`         | `tex-sand-nrm`         | Aerial Beach 01 (`aerial_beach_01`, Normal OpenGL)             | Rob Tuytel    | https://polyhaven.com/a/aerial_beach_01                 | CC0 1.0 Universal              | `512x512` PNG (`image/png`)           | 2026-12-21    |
| `tex_sand_rgh.bin`         | `tex-sand-rgh`         | Aerial Beach 01 (`aerial_beach_01`, Roughness)                 | Rob Tuytel    | https://polyhaven.com/a/aerial_beach_01                 | CC0 1.0 Universal              | `512x512` JPEG (`image/jpeg`)         | 2026-12-21    |
| `fish_neon_tetra.bin`      | `fish-neon-tetra`      | Neon Tetra Fish (`neon-tetra-fish`)                            | Mint.gg       | https://github.com/mintdotgg/free-3d-models             | CC0 1.0 Universal              | glTF 2.0 Binary (`model/gltf-binary`) | 2026-12-22    |
| `fish_guppy.bin`           | `fish-guppy`           | Guppy Fish (`guppy-fish`)                                      | Mint.gg       | https://github.com/mintdotgg/free-3d-models             | CC0 1.0 Universal              | glTF 2.0 Binary (`model/gltf-binary`) | 2026-12-22    |
| `fish_clownfish.bin`       | `fish-clownfish`       | Clownfish (`clownfish`)                                        | Mint.gg       | https://github.com/mintdotgg/free-3d-models             | CC0 1.0 Universal              | glTF 2.0 Binary (`model/gltf-binary`) | 2026-12-22    |
| `fish_betta.bin`           | `fish-betta`           | Betta Fish (`betta-fish`)                                      | Mint.gg       | https://github.com/mintdotgg/free-3d-models             | CC0 1.0 Universal              | glTF 2.0 Binary (`model/gltf-binary`) | 2026-12-22    |
| `fish_puffer.bin`          | `fish-puffer`          | Porcupinefish (`porcupinefish`)                                | Mint.gg       | https://github.com/mintdotgg/free-3d-models             | CC0 1.0 Universal              | glTF 2.0 Binary (`model/gltf-binary`) | 2026-12-22    |
| `fish_angelfish.bin`       | `fish-angelfish`       | Freshwater Angelfish (`freshwater-angelfish`)                  | Mint.gg       | https://github.com/mintdotgg/free-3d-models             | CC0 1.0 Universal              | glTF 2.0 Binary (`model/gltf-binary`) | 2026-12-22    |
| `fish_koi.bin`             | `fish-koi`             | Koi Fish (`koi-fish`)                                          | Mint.gg       | https://github.com/mintdotgg/free-3d-models             | CC0 1.0 Universal              | glTF 2.0 Binary (`model/gltf-binary`) | 2026-12-22    |
| `fish_discus.bin`          | `fish-discus`          | Discus Fish (`discus-fish`)                                    | Mint.gg       | https://github.com/mintdotgg/free-3d-models             | CC0 1.0 Universal              | glTF 2.0 Binary (`model/gltf-binary`) | 2026-12-22    |
| `fish_golden_tuna.bin`     | `fish-golden-tuna`     | Yellowfin Tuna (`yellowfin-tuna`)                              | Mint.gg       | https://github.com/mintdotgg/free-3d-models             | CC0 1.0 Universal              | glTF 2.0 Binary (`model/gltf-binary`) | 2026-12-22    |
| `fish_treasure_dragon.bin` | `fish-treasure-dragon` | Asian Bonytongue (`scleropages_formosus`, fish-kit)            | @nachat_dayo  | https://huggingface.co/datasets/codepawl/world-fish-glb | CC0 1.0 Universal              | glTF 2.0 Binary (`model/gltf-binary`) | 2026-12-22    |

## Upstream Download URLs

- **Terracotta / Fired Clay (`red_plaster_weathered`)** — CC0 1.0 Universal (Amal Kumar):
  - https://dl.polyhaven.org/file/ph-assets/Textures/png/1k/red_plaster_weathered/red_plaster_weathered_diff_1k.png
  - https://dl.polyhaven.org/file/ph-assets/Textures/png/1k/red_plaster_weathered/red_plaster_weathered_nor_gl_1k.png
  - https://dl.polyhaven.org/file/ph-assets/Textures/png/1k/red_plaster_weathered/red_plaster_weathered_rough_1k.png
- **Weathered Driftwood (`rough_wood`)** — CC0 1.0 Universal (Rob Tuytel):
  - https://dl.polyhaven.org/file/ph-assets/Textures/png/1k/rough_wood/rough_wood_diff_1k.png
  - https://dl.polyhaven.org/file/ph-assets/Textures/png/1k/rough_wood/rough_wood_nor_gl_1k.png
  - https://dl.polyhaven.org/file/ph-assets/Textures/png/1k/rough_wood/rough_wood_rough_1k.png
- **Weathered Limestone / Mossy Rock (`mossy_rock`)** — CC0 1.0 Universal (Rob Tuytel):
  - https://dl.polyhaven.org/file/ph-assets/Textures/png/1k/mossy_rock/mossy_rock_diff_1k.png
  - https://dl.polyhaven.org/file/ph-assets/Textures/png/1k/mossy_rock/mossy_rock_nor_gl_1k.png
  - https://dl.polyhaven.org/file/ph-assets/Textures/png/1k/mossy_rock/mossy_rock_rough_1k.png
- **Fine Sand (`aerial_beach_01`)** — CC0 1.0 Universal (Rob Tuytel):
  - https://dl.polyhaven.org/file/ph-assets/Textures/png/1k/aerial_beach_01/aerial_beach_01_diff_1k.png
  - https://dl.polyhaven.org/file/ph-assets/Textures/png/1k/aerial_beach_01/aerial_beach_01_nor_gl_1k.png
  - https://dl.polyhaven.org/file/ph-assets/Textures/png/1k/aerial_beach_01/aerial_beach_01_rough_1k.png

## World Fish 121-Species Collection (`assets/aquarium/world-fish/`)

- **121 real-world fish species** (`mobile` optimized binary glTF tier, `10.51 MB` total) + `catalog.json` metadata (scientific name, common name, family, water type, depth range, max length, triangle count).
- Served via `GET /api/arcade/assets/aquarium/world-fish-catalog` and `GET /api/arcade/assets/aquarium/wf-<id>`.
- **Source**: https://huggingface.co/datasets/codepawl/world-fish-glb (`fish-kit` method by `@nachat_dayo`, https://x.com/nachat_dayo)
- **License**: **CC0 1.0 Universal (Public Domain)**
- **Download Date**: 2026-12-22

## Marine Invertebrates & Reef Decor Batch 1 (`assets/aquarium/inverts/`)

- **Active in Hall Jellyfish Wall & Central Reef Tank (5 models, served via `/api/arcade/assets/aquarium/<assetId>`)**:
  - `inv-moon-jellyfish` → `inverts/moon_jellyfish.bin` (Moon Jellyfish, CC0 1.0, https://mint.gg/free-3d-models/moon-jellyfish)
  - `inv-pink-jellyfish` → `inverts/pink_jellyfish.bin` (Pink Jellyfish, CC0 1.0, https://mint.gg/free-3d-models/pink-jellyfish)
  - `inv-box-jellyfish` → `inverts/box_jellyfish.bin` (Box Jellyfish, CC0 1.0, https://mint.gg/free-3d-models/box-jellyfish)
  - `inv-sea-anemone` → `inverts/sea_anemone.bin` (Sea Anemone, CC0 1.0, https://mint.gg/free-3d-models/sea-anemone)
  - `inv-blue-linckia-starfish` → `inverts/blue_linckia_starfish.bin` (Blue Linckia Starfish, CC0 1.0, https://mint.gg/free-3d-models/blue-linckia-starfish)
- **Staged Locally Pending Integration (10 models)**: `chambered_nautilus.bin`, `cuttlefish.bin`, `blue_ringed_octopus.bin`, `nudibranch_sea_slug.bin`, `giant_clam.bin`, `oyster_with_pearl.bin`, `queen_conch_shell.bin`, `abalone_shell.bin`, `brain_coral.bin`, `table_coral.bin`
- **Total Size**: `10.51 MB` after 512px JPEG q76 texture compression (down from `23.42 MB` raw).
- **Source**: https://github.com/mintdotgg/free-3d-models (`https://mint.gg/free-3d-models`)
- **License**: **CC0 1.0 Universal (Public Domain)**
- **Download Date**: 2026-12-22

## Future Expansion Candidate Sources (Recorded, Not Bulk-Bundled)

- **Mint Open 3D Models (`mintdotgg/free-3d-models`)**
  - **Repository**: https://github.com/mintdotgg/free-3d-models
  - **Browse UI**: https://mint.gg/free-3d-models
  - **License**: **CC0 1.0 Universal (Public Domain)**
  - **Status**: 9 core realistic fish species (`neon_tetra`, `guppy`, `clownfish`, `betta`, `puffer`/`porcupinefish`, `angelfish`, `koi`, `discus`, `yellowfin-tuna`) are already bundled as `assets/aquarium/fish_*.bin` above.
  - **Additional Available Assets** (~151 realistic `sea-life` + pet fish models, ~254 MB raw / ~107 MB est. compressed — not bulk-bundled to keep repo and Cloud Run image lightweight; fetch selectively on demand as needed): sharks, rays, seahorses, lionfish, blue tang, moorish idol, oarfish, corals, shells, crustaceans, eels, morays, triggerfish, boxfish, trout, salmon, swordfish, sailfish, etc.

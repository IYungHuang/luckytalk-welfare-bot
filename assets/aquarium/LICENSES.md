# Aquarium 3D & PBR Texture Asset Licenses

All external PBR textures in this directory are sourced from **Poly Haven** under the **CC0 1.0 Universal (Public Domain Dedication)** license (`https://creativecommons.org/publicdomain/zero/1.0/`). Each texture set was downloaded as 1K PNG (`Diffuse`, `nor_gl` OpenGL tangent-space normal, `Rough`) and downsampled cleanly to `512x512` (JPEG quality ~90 for albedo/roughness, lossless 8-bit RGB PNG for normal maps). Texture files are stored with a `.bin` suffix on disk (matching `poseidon.bin`) and served via extensionless `/api/arcade/assets/aquarium/<assetId>` routes with explicit `Content-Type` headers.

## Asset Inventory

| Filename                 | Endpoint `<assetId>` | Original Asset Name / ID                                       | Author        | Source URL                                        | License                        | Resolution / Format                   | Download Date |
| ------------------------ | -------------------- | -------------------------------------------------------------- | ------------- | ------------------------------------------------- | ------------------------------ | ------------------------------------- | ------------- |
| `poseidon.bin`           | `poseidon`           | Poseidon Centerpiece Statue (repo binary glTF 2.0 asset)       | Project Asset | Local repository (`assets/aquarium/poseidon.bin`) | Repository License (`LICENSE`) | glTF 2.0 Binary (`model/gltf-binary`) | Pre-existing  |
| `tex_terracotta_map.bin` | `tex-terracotta-map` | Red Plaster Weathered (`red_plaster_weathered`, Diffuse)       | Amal Kumar    | https://polyhaven.com/a/red_plaster_weathered     | CC0 1.0 Universal              | `512x512` JPEG (`image/jpeg`)         | 2026-12-21    |
| `tex_terracotta_nrm.bin` | `tex-terracotta-nrm` | Red Plaster Weathered (`red_plaster_weathered`, Normal OpenGL) | Amal Kumar    | https://polyhaven.com/a/red_plaster_weathered     | CC0 1.0 Universal              | `512x512` PNG (`image/png`)           | 2026-12-21    |
| `tex_terracotta_rgh.bin` | `tex-terracotta-rgh` | Red Plaster Weathered (`red_plaster_weathered`, Roughness)     | Amal Kumar    | https://polyhaven.com/a/red_plaster_weathered     | CC0 1.0 Universal              | `512x512` JPEG (`image/jpeg`)         | 2026-12-21    |
| `tex_driftwood_map.bin`  | `tex-driftwood-map`  | Rough Wood (`rough_wood`, Diffuse)                             | Rob Tuytel    | https://polyhaven.com/a/rough_wood                | CC0 1.0 Universal              | `512x512` JPEG (`image/jpeg`)         | 2026-12-21    |
| `tex_driftwood_nrm.bin`  | `tex-driftwood-nrm`  | Rough Wood (`rough_wood`, Normal OpenGL)                       | Rob Tuytel    | https://polyhaven.com/a/rough_wood                | CC0 1.0 Universal              | `512x512` PNG (`image/png`)           | 2026-12-21    |
| `tex_driftwood_rgh.bin`  | `tex-driftwood-rgh`  | Rough Wood (`rough_wood`, Roughness)                           | Rob Tuytel    | https://polyhaven.com/a/rough_wood                | CC0 1.0 Universal              | `512x512` JPEG (`image/jpeg`)         | 2026-12-21    |
| `tex_seiryu_map.bin`     | `tex-seiryu-map`     | Mossy Rock (`mossy_rock`, Diffuse)                             | Rob Tuytel    | https://polyhaven.com/a/mossy_rock                | CC0 1.0 Universal              | `512x512` JPEG (`image/jpeg`)         | 2026-12-21    |
| `tex_seiryu_nrm.bin`     | `tex-seiryu-nrm`     | Mossy Rock (`mossy_rock`, Normal OpenGL)                       | Rob Tuytel    | https://polyhaven.com/a/mossy_rock                | CC0 1.0 Universal              | `512x512` PNG (`image/png`)           | 2026-12-21    |
| `tex_seiryu_rgh.bin`     | `tex-seiryu-rgh`     | Mossy Rock (`mossy_rock`, Roughness)                           | Rob Tuytel    | https://polyhaven.com/a/mossy_rock                | CC0 1.0 Universal              | `512x512` JPEG (`image/jpeg`)         | 2026-12-21    |
| `tex_sand_map.bin`       | `tex-sand-map`       | Aerial Beach 01 (`aerial_beach_01`, Diffuse)                   | Rob Tuytel    | https://polyhaven.com/a/aerial_beach_01           | CC0 1.0 Universal              | `512x512` JPEG (`image/jpeg`)         | 2026-12-21    |
| `tex_sand_nrm.bin`       | `tex-sand-nrm`       | Aerial Beach 01 (`aerial_beach_01`, Normal OpenGL)             | Rob Tuytel    | https://polyhaven.com/a/aerial_beach_01           | CC0 1.0 Universal              | `512x512` PNG (`image/png`)           | 2026-12-21    |
| `tex_sand_rgh.bin`       | `tex-sand-rgh`       | Aerial Beach 01 (`aerial_beach_01`, Roughness)                 | Rob Tuytel    | https://polyhaven.com/a/aerial_beach_01           | CC0 1.0 Universal              | `512x512` JPEG (`image/jpeg`)         | 2026-12-21    |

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

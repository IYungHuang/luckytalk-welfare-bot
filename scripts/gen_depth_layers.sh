#!/bin/zsh
# 生成鋼鐵突擊的視差深度層素材（前景植被＋動態雲霧），洋紅 #FF00FF 底，16:9
# 輸出到 assets/metal/raw/，再由 scripts/slice_depth_layers.py 切片
set -u
cd "$(dirname "$0")/.."

gen() {
  local out="$1" ref="$2" prompt="$3"
  echo "=== $out ==="
  gemini-api image "$prompt" -i "$ref" --aspect-ratio 16:9 --image-size 2K --out "$out" 2>&1 | tail -2
}

# ── 前景植被層（深色剪影，中心留空）──
gen assets/metal/raw/fg_jungle.png assets/metal/raw/bg_jungle.jpg \
"16-bit Neo Geo pixel art FOREGROUND vegetation layer for a side-scrolling jungle action game stage (Metal Slug style, matching the reference's art style). Composition: large dark palm fronds and tropical leaves hanging down from the TOP-LEFT and TOP-RIGHT corners (occupying top ~30%), and dense ferns, grass tufts and undergrowth silhouettes along the BOTTOM edge (bottom ~28%). The entire center region of the frame must be completely empty flat color. Flat solid magenta #FF00FF background everywhere. Very dark moody green-black foliage silhouettes with a subtle lighter-green rim highlight on the top edges, crisp 16-bit pixel shading, flat cel-shaded colors, no text, no characters, no objects, no ground plane, no horizon line."

gen assets/metal/raw/fg_beach.png assets/metal/raw/bg_beach.jpg \
"16-bit Neo Geo pixel art FOREGROUND vegetation layer for a side-scrolling tropical beach action game stage (Metal Slug style, matching the reference's art style). Composition: large dark palm fronds hanging down from the TOP-LEFT and TOP-RIGHT corners (top ~30%), and dry beach grass tufts, small rocks and a few scattered palm leaves along the BOTTOM edge (bottom ~28%). The entire center region of the frame must be completely empty flat color. Flat solid magenta #FF00FF background everywhere. Very dark olive-green and brown-black silhouettes with a subtle warm rim highlight, crisp 16-bit pixel shading, flat cel-shaded colors, no text, no characters, no objects, no ground plane, no horizon line."

gen assets/metal/raw/fg_desert.png assets/metal/raw/bg_desert.jpg \
"16-bit Neo Geo pixel art FOREGROUND vegetation layer for a side-scrolling desert canyon action game stage (Metal Slug style, matching the reference's art style). Composition: dry scrub bushes and a tall saguaro cactus silhouette at the TOP-LEFT and TOP-RIGHT corners (top ~30%), and dead grass tufts, tumbleweeds, cracked rocks and dry weeds along the BOTTOM edge (bottom ~28%). The entire center region of the frame must be completely empty flat color. Flat solid magenta #FF00FF background everywhere. Very dark brown-black and dull olive silhouettes with a subtle warm orange rim highlight, crisp 16-bit pixel shading, flat cel-shaded colors, no text, no characters, no objects, no ground plane, no horizon line."

gen assets/metal/raw/fg_citadel.png assets/metal/raw/bg_citadel.jpg \
"16-bit Neo Geo pixel art FOREGROUND ruin layer for a side-scrolling ruined city/citadel action game stage (Metal Slug style, matching the reference's art style). Composition: broken stone pillars, crumbling wall edges and hanging ivy/vines at the TOP-LEFT and TOP-RIGHT corners (top ~30%), and rubble stones, weeds, a rusty chain and broken concrete blocks along the BOTTOM edge (bottom ~28%). The entire center region of the frame must be completely empty flat color. Flat solid magenta #FF00FF background everywhere. Very dark grey-black and mossy green silhouettes with a subtle cool rim highlight, crisp 16-bit pixel shading, flat cel-shaded colors, no text, no characters, no weapons, no ground plane, no horizon line."

# ── 動態雲霧層（只有上 ~45% 有內容，其餘全平洋紅）──
gen assets/metal/raw/cl_jungle.png assets/metal/raw/bg_jungle.jpg \
"16-bit Neo Geo pixel art SOFT CLOUD layer for a tropical jungle sky (Metal Slug style, matching the reference's art style). ONLY puffy soft white clouds with pale blue-grey undershading and a few thin horizontal mist streaks, all located in the TOP 45% of the frame. The bottom 55% of the frame must be completely empty flat color. Flat solid magenta #FF00FF background everywhere. Crisp 16-bit pixel shading, flat cel-shaded colors, clouds must be clearly separate puffy shapes with clean edges, no text, no characters, no birds, no birds silhouettes."

gen assets/metal/raw/cl_beach.png assets/metal/raw/bg_beach.jpg \
"16-bit Neo Geo pixel art SOFT CLOUD layer for a tropical beach sunset sky (Metal Slug style, matching the reference's art style). ONLY puffy clouds tinted warm peach and pale orange with soft pink undershading, plus a few thin horizontal cloud streaks, all located in the TOP 45% of the frame. The bottom 55% of the frame must be completely empty flat color. Flat solid magenta #FF00FF background everywhere. Crisp 16-bit pixel shading, flat cel-shaded colors, clouds must be clearly separate puffy shapes with clean edges, no text, no characters, no sun, no birds."

gen assets/metal/raw/cl_desert.png assets/metal/raw/bg_desert.jpg \
"16-bit Neo Geo pixel art SOFT HAZE layer for a desert canyon sky (Metal Slug style, matching the reference's art style). ONLY soft sandy tan dust clouds, thin horizontal heat-haze streaks and drifting sand bands, all located in the TOP 50% of the frame. The bottom 50% of the frame must be completely empty flat color. Flat solid magenta #FF00FF background everywhere. Crisp 16-bit pixel shading, flat cel-shaded warm sand and pale orange tones, shapes must be separate clean streaks and puffs, no text, no characters, no sun, no cacti."

gen assets/metal/raw/cl_citadel.png assets/metal/raw/bg_citadel.jpg \
"16-bit Neo Geo pixel art SOFT SMOKE layer for a ruined city overcast sky (Metal Slug style, matching the reference's art style). ONLY soft grey war-smoke clouds and thin horizontal mist bands with darker grey undershading, all located in the TOP 45% of the frame. The bottom 55% of the frame must be completely empty flat color. Flat solid magenta #FF00FF background everywhere. Crisp 16-bit pixel shading, flat cel-shaded grey and slate tones, shapes must be separate clean smoke puffs and streaks, no text, no characters, no buildings, no planes."

echo "ALL_DONE"

#!/bin/zsh
# v3 三段式前景：每關 3 張
#   fgs_<stage>.png 起點框（只貼一次，左側重）
#   fgm_<stage>.png 中段連接帶（左右各 15%＋中心 60% 全空 → 平鋪縫 invisibile）
#   fge_<stage>.png 終點框（只貼一次，兩側＋頂部包圍 Boss 場）
# 全部洋紅 #FF00FF 底，16:9，生成後由 scripts/slice_depth_layers.py 切片
set -u
cd "$(dirname "$0")/.."

gen() {
	local out="$1" ref="$2" prompt="$3"
	echo "=== $out ==="
	gemini-api image "$prompt" -i "$ref" --aspect-ratio 16:9 --image-size 2K --out "$out" 2>&1 | tail -2
}

STYLE="16-bit Neo Geo pixel art foreground frame for a side-scrolling action game (Metal Slug style, matching the reference's art style). Dark moody silhouettes with a subtle lighter rim highlight on top edges, crisp 16-bit pixel shading, flat cel-shaded colors, no text, no characters, no objects, no ground plane, no horizon line"
MAG="Flat solid magenta #FF00FF background everywhere"

# ── M1 叢林 ──
gen assets/metal/raw/fgs_jungle.png assets/metal/raw/bg_jungle.jpg \
"$STYLE. STAGE-ENTRANCE frame: dense dark palm fronds, ferns and vines spilling in from the LEFT edge (covering the left ~35% of the frame), thinner foliage accents on the right edge (right ~12%), plus a few palm fronds hanging from the top-left and top-right corners (top ~12%). The middle ~55% of the frame must be completely empty flat color. The foliage is cut off by the frame edges, as if continuing off-screen. $MAG. Very dark green-black foliage silhouettes"

gen assets/metal/raw/fgm_jungle.png assets/metal/raw/bg_jungle.jpg \
"$STYLE. CONNECTOR strip: a few ISOLATED small fern tufts and grass clumps along the bottom edge (bottom ~12%) and 2-3 small hanging twig tips near the top (~8%). STRICTLY: the left 15%, the right 15% and the entire center 60% of the frame must be completely empty flat color; plants are sparse isolated islands, never continuous; this strip will be tiled horizontally so the empty edges keep seams invisible. $MAG. Very dark green-black foliage silhouettes"

gen assets/metal/raw/fge_jungle.png assets/metal/raw/bg_jungle.jpg \
"$STYLE. BOSS-ARENA frame: broken tree trunks and dense ferns on the LEFT edge (left ~18%) and on the RIGHT edge (right ~18%), and a heavy canopy of dark palm fronds and vines spanning the TOP (~20% height) with the top-center (~40% width) open and empty. The entire center of the frame must be completely empty flat color. $MAG. Very dark green-black foliage silhouettes"

# ── M2 海邊 ──
gen assets/metal/raw/fgs_beach.png assets/metal/raw/bg_beach.jpg \
"$STYLE. STAGE-ENTRANCE frame for a tropical beach: dry palm frond tips and beach grass spilling in from the LEFT edge (left ~35%), thinner accents on the right edge (right ~12%), plus a couple of frond tips at the top corners (top ~12%). STRICTLY NO full palm trees, NO trunks. The middle ~55% must be completely empty flat color. $MAG. Dark warm green-brown silhouettes"

gen assets/metal/raw/fgm_beach.png assets/metal/raw/bg_beach.jpg \
"$STYLE. CONNECTOR strip for a tropical beach: a few ISOLATED small beach-grass tufts along the bottom edge (bottom ~12%) and 2-3 tiny frond tips near the top (~8%). STRICTLY: the left 15%, the right 15% and the entire center 60% must be completely empty flat color; plants are sparse isolated islands, never continuous; NO full palm trees, NO trunks; the strip will be tiled horizontally so empty edges keep seams invisible. $MAG. Dark warm green-brown silhouettes"

gen assets/metal/raw/fge_beach.png assets/metal/raw/bg_beach.jpg \
"$STYLE. BOSS-ARENA frame for a tropical beach: dense beach grass and dry palm leaf tips on the LEFT edge (left ~18%) and RIGHT edge (right ~18%), and a band of fronds and driftwood leaf shadows spanning the TOP (~20% height) with the top-center (~40% width) open. STRICTLY NO full palm trees, NO trunks. The entire center must be completely empty flat color. $MAG. Dark warm green-brown silhouettes"

# ── M3 沙漠 ──
gen assets/metal/raw/fgs_desert.png assets/metal/raw/bg_desert.jpg \
"$STYLE. STAGE-ENTRANCE frame for a desert wasteland: dead branches, dry scrub and a small spiky cactus tuft spilling in from the LEFT edge (left ~35%), thinner accents on the right edge (right ~12%), plus a few dry twigs at the top corners (top ~12%). The middle ~55% must be completely empty flat color. $MAG. Dark amber-brown silhouettes"

gen assets/metal/raw/fgm_desert.png assets/metal/raw/bg_desert.jpg \
"$STYLE. CONNECTOR strip for a desert wasteland: a few ISOLATED small dry scrub tufts and one tiny cactus along the bottom edge (bottom ~12%) and 2-3 dry twig tips near the top (~8%). STRICTLY: the left 15%, the right 15% and the entire center 60% must be completely empty flat color; plants are sparse isolated islands, never continuous; the strip will be tiled horizontally so empty edges keep seams invisible. $MAG. Dark amber-brown silhouettes"

gen assets/metal/raw/fge_desert.png assets/metal/raw/bg_desert.jpg \
"$STYLE. BOSS-ARENA frame for a desert wasteland: dead branches, rocks and dry scrub on the LEFT edge (left ~18%) and RIGHT edge (right ~18%), and a band of broken branches and dry vines spanning the TOP (~20% height) with the top-center (~40% width) open. The entire center must be completely empty flat color. $MAG. Dark amber-brown silhouettes"

# ── M4 廢墟 ──
gen assets/metal/raw/fgs_citadel.png assets/metal/raw/bg_citadel.jpg \
"$STYLE. STAGE-ENTRANCE frame for a ruined citadel: broken stone cornices, ivy and rubble spilling in from the LEFT edge (left ~35%), thinner accents on the right edge (right ~12%), plus a few ivy tendrils at the top corners (top ~12%). The middle ~55% must be completely empty flat color. $MAG. Dark slate-grey-blue stone silhouettes"

gen assets/metal/raw/fgm_citadel.png assets/metal/raw/bg_citadel.jpg \
"$STYLE. CONNECTOR strip for a ruined citadel: a few ISOLATED small stone chunks, dry weeds and short ivy bits along the bottom edge (bottom ~12%) and 2-3 short ivy tendrils near the top (~8%). STRICTLY: the left 15%, the right 15% and the entire center 60% must be completely empty flat color; pieces are sparse isolated islands, never continuous; the strip will be tiled horizontally so empty edges keep seams invisible. $MAG. Dark slate-grey-blue stone silhouettes"

gen assets/metal/raw/fge_citadel.png assets/metal/raw/bg_citadel.jpg \
"$STYLE. BOSS-ARENA frame for a ruined citadel: broken stone pillars and ivy on the LEFT edge (left ~18%) and RIGHT edge (right ~18%), and a heavy stone arch of broken masonry and ivy spanning the TOP (~20% height) with the top-center (~40% width) open. The entire center must be completely empty flat color. $MAG. Dark slate-grey-blue stone silhouettes"

echo "ALL DONE"

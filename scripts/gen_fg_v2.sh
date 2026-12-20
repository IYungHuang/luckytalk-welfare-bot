#!/bin/zsh
# v2：重新生成前景框景帶。v1 頂 30%／底 28% 太厚、遮住戰鬥視線。
# v2 構圖：頂角葉帶 ≤18% 高、底緣草帶 ≤14% 高、中間 70% 完全空（洋紅底）。
# 輸出到 assets/metal/raw/（覆蓋 v1 raw），再由 scripts/slice_depth_layers.py 切片。
set -u
cd "$(dirname "$0")/.."

gen() {
	local out="$1" ref="$2" prompt="$3"
	echo "=== $out ==="
	gemini-api image "$prompt" -i "$ref" --aspect-ratio 16:9 --image-size 2K --out "$out" 2>&1 | tail -2
}

gen assets/metal/raw/fg_jungle.png assets/metal/raw/bg_jungle.jpg \
"16-bit Neo Geo pixel art FOREGROUND framing strip for a side-scrolling jungle action game (Metal Slug style, matching the reference's art style). This is a SUBTLE screen-framing layer, not a dense jungle: only (a) a FEW thin dark palm fronds hanging from the very top-left and top-right corners, occupying at most the top 18% of the frame height, and (b) a LOW band of grass tufts and small fern silhouettes along the bottom edge, occupying at most the bottom 14% of the frame. The entire middle 70% of the frame MUST be completely empty flat color. Flat solid magenta #FF00FF background everywhere. Very dark moody green-black silhouettes with a subtle lighter-green rim highlight on top edges, crisp 16-bit pixel shading, flat cel-shaded colors, no text, no characters, no objects, no ground plane, no horizon line, no center content"

gen assets/metal/raw/fg_beach.png assets/metal/raw/bg_beach.jpg \
"16-bit Neo Geo pixel art FOREGROUND framing strip for a side-scrolling tropical beach action game (Metal Slug style, matching the reference's art style). SUBTLE screen-framing layer: only (a) a couple of thin palm frond tips hanging from the top-left and top-right corners, at most the top 18% of the frame height, and (b) a LOW band of beach grass and small tropical leaves along the bottom edge, at most the bottom 14% of the frame. The entire middle 70% MUST be completely empty flat color. Flat solid magenta #FF00FF background everywhere. Dark warm green-brown silhouettes with subtle lighter rim highlights, crisp 16-bit pixel shading, flat cel-shaded colors, no text, no characters, no objects, no ground plane, no horizon line, no center content"

gen assets/metal/raw/fg_desert.png assets/metal/raw/bg_desert.jpg \
"16-bit Neo Geo pixel art FOREGROUND framing strip for a side-scrolling desert wasteland action game (Metal Slug style, matching the reference's art style). SUBTLE screen-framing layer: only (a) a few dry broken branch twigs and sparse dead-leaf silhouettes hanging from the top-left and top-right corners, at most the top 18% of the frame height, and (b) a LOW band of dry scrub grass and small rocks along the bottom edge, at most the bottom 14% of the frame. The entire middle 70% MUST be completely empty flat color. Flat solid magenta #FF00FF background everywhere. Dark amber-brown silhouettes with subtle lighter rim highlights, crisp 16-bit pixel shading, flat cel-shaded colors, no text, no characters, no objects, no ground plane, no horizon line, no center content"

gen assets/metal/raw/fg_citadel.png assets/metal/raw/bg_citadel.jpg \
"16-bit Neo Geo pixel art FOREGROUND framing strip for a side-scrolling ruined citadel action game (Metal Slug style, matching the reference's art style). SUBTLE screen-framing layer: only (a) small broken stone cornice fragments and a few ivy tendrils hanging from the top-left and top-right corners, at most the top 18% of the frame height, and (b) a LOW band of rubble, small stones and dry weeds along the bottom edge, at most the bottom 14% of the frame. The entire middle 70% MUST be completely empty flat color. Flat solid magenta #FF00FF background everywhere. Dark slate-grey-blue stone silhouettes with subtle lighter rim highlights, crisp 16-bit pixel shading, flat cel-shaded colors, no text, no characters, no objects, no ground plane, no horizon line, no center content"

echo "ALL DONE"

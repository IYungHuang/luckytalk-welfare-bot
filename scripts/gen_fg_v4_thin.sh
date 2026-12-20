#!/bin/zsh
# v4 起點框（fgs）重做：極薄邊框版
# 上一版左側太厚（整棵樹伸到中央），改：只有邊緣探入的枝葉尖
#   左 ~10-12%、右 ~5-6%、頂角 ~8%，中央 75% 全空
# 洋紅 #FF00FF 底，生成後由 scripts/slice_depth_layers.py 切片
set -u
cd "$(dirname "$0")/.."

gen() {
	local out="$1" ref="$2" prompt="$3"

	echo "=== $out ==="
	gemini-api image "$prompt" -i "$ref" --aspect-ratio 16:9 --image-size 2K --out "$out" 2>&1 | tail -2
}

STYLE="16-bit Neo Geo pixel art, very thin foreground EDGE-TRIM for a side-scrolling action game (Metal Slug style, matching the reference's art style). Dark moody silhouettes with a subtle lighter rim highlight on top edges, crisp 16-bit pixel shading, flat cel-shaded colors"
MAG="Flat solid magenta #FF00FF background everywhere"
THIN="CRITICAL: this is a THIN edge trim, not a wall. Only the OUTERMOST 10-12% of the left edge and 5-6% of the right edge may have content: a few thin leaf or branch tips poking inward from the frame edge, sparse and wispy. The top-left and top-right corners may have small frond tips (top ~8% only). ABSOLUTELY NO full trees, NO trunks, NO large foliage masses, NO bushes, NO central content. The center 75% of the frame (all of it, top to bottom) must be completely empty flat magenta. It must look like a delicate thin vignette rim, never like a jungle wall"

gen assets/metal/raw/fgs_jungle.png assets/metal/raw/bg_jungle.jpg \
"$STYLE. $THIN. Very dark green-black leaf and vine tips"

gen assets/metal/raw/fgs_beach.png assets/metal/raw/bg_beach.jpg \
"$STYLE. $THIN. STRICTLY NO full palm trees, NO trunks - only thin dry frond tips poking in from the edges. Dark warm green-brown leaf tips"

gen assets/metal/raw/fgs_desert.png assets/metal/raw/bg_desert.jpg \
"$STYLE. $THIN. STRICTLY NO full dead trees, NO trunks - only a few thin dead branch tips and dry grass blades poking in from the edges. Dark amber-brown branch tips"

gen assets/metal/raw/fgs_citadel.png assets/metal/raw/bg_citadel.jpg \
"$STYLE. $THIN. Only thin broken stone cornice edges and a few ivy tendrils poking in from the frame edges, sparse. Dark slate-grey-blue stone tips"

echo "ALL DONE"

#!/bin/zsh
# 主角護甲護盾＋Boss 攻擊特效／槍口火焰 AI 像素雪碧圖（洋紅底，之後由 scripts/slice_fx_sprites.py 切片）
set -u
cd "$(dirname "$0")/.."

gen() {
	local out="$1" prompt="$2"

	echo "=== $out ==="
	gemini-api image "$prompt" \
		-i assets/metal/p1_sheet.png \
		-i assets/metal/bosses_sheet.png \
		-i assets/metal/raw/items_fx_sheet.jpg \
		--aspect-ratio 1:1 --image-size 2K --out "$out" 2>&1 | tail -2
}

STYLE="16-bit Neo Geo arcade pixel art sprite sheet, Metal Slug style matching the reference sprites, chunky visible pixels, crisp dark outlines, flat cel-shaded colors, NO smooth gradients, NO soft glow blur, NO anti-aliasing"
MAG="Flat solid pure magenta #FF00FF background everywhere, no text, no labels, no grid lines, no frames, no drop shadows"

gen assets/metal/raw/shield_sheet.png \
"$STYLE. A neat 2x2 grid of 4 animation frames showing the SAME round translucent energy forcefield bubble / personal shield aura viewed straight on. The bubble is a hollow blue-cyan hexagonal energy ring made of chunky cyan, sky-blue and pale-white highlight pixels with segmented rotating shield plates, dark navy pixel outline, mostly EMPTY transparent center showing the magenta background through it. Each of the 4 frames shows a slightly different rotation of the hexagonal shield segments and shimmering highlight pixels, same size and centered in its own cell, generous spacing between cells. $MAG, including inside the hollow center of the bubble"

gen assets/metal/raw/bossfx_sheet.png \
"$STYLE. A neat 4 columns by 2 rows grid of 8 separate video game projectile and effect sprites, each centered in its own cell with generous spacing. TOP ROW left to right: (1) blue plasma comet energy orb flying to the RIGHT with a short ragged blue plasma tail trailing to the LEFT, bright cyan-white core; (2) second animation frame of the same blue plasma comet, slightly different tail shape; (3) red-crimson plasma comet orb flying to the RIGHT with ragged orange-red plasma tail trailing to the LEFT; (4) second animation frame of the same red plasma comet. BOTTOM ROW left to right: (1) orange-yellow charging energy orb, bumpy round pixel ball of fiery light (attack warning); (2) cyan-blue charging energy orb, bumpy round pixel ball of electric light; (3) expanding shockwave ring of yellow-orange flame and dust with a hollow transparent center, chunky pixel ring; (4) rough grey-brown tumbling rock boulder projectile. $MAG"

gen assets/metal/raw/muzzle_sheet.png \
"$STYLE. A neat 2x2 grid of 4 animation frames of a bright gun muzzle flash firing to the RIGHT: star-shaped yellow-orange-white flame burst with jagged pixel spikes extending to the right, small dark orange pixel outline, flat bright colors. Each flash centered in its own cell pointing right, same scale, generous spacing between cells. $MAG"

echo "ALL DONE"

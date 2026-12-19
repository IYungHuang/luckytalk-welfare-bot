#!/bin/zsh
# 大廳輪播封面照：4 場景各一張，4 名角色同框（8-bit 趣味封面風）。
# 輸出 raw 到 assets/metal/raw/cover_<stage>.png，再由 scripts/resize_covers.py 縮成 640x360。
set -u
cd "$(dirname "$0")/.."

gen() {
	local out="$1" bg="$2" prompt="$3"

	echo "=== $out ==="
	gemini-api image "$prompt" \
		-i assets/metal/p1_sheet.png \
		-i assets/metal/p2_sheet.png \
		-i assets/metal/p3_sheet.png \
		-i assets/metal/p4_sheet.png \
		-i "$bg" \
		--aspect-ratio 16:9 --image-size 2K --out "$out" 2>&1 | tail -2
}

STYLE="16-bit Neo Geo pixel art, 8-bit retro arcade game cover illustration, Metal Slug style, vibrant saturated colors, crisp pixel shading, playful comedic action, full-bleed scene with no border and no magenta background"
CAST="The four squad heroes from the four character reference sheets, ALL FOUR together in one group shot near the center of the composition: (1) red-headband commando in white tank top with a heavy machine gun, (2) soldier with goggles, (3) soldier with dark sunglasses and a rocket launcher, (4) blonde girl with a headband and grenades. Preserve each hero's face, outfit and colors from the reference sheets. Keep all four heroes clearly visible inside the central 70% of the frame: the left 15%, right 15% and outer corners will be covered by a decorative foliage frame overlay, so do not put any hero or important face near the edges. No text, no logos, no watermark, no UI"

gen assets/metal/raw/cover_jungle.png assets/metal/raw/bg_jungle.jpg \
"$STYLE. $CAST. Scene: a fun tropical jungle waterfall adventure matching the background reference — ancient stone bridge and temple ruins in front of cascading waterfalls, lush palms. The four heroes charge forward across the bridge in dynamic poses: the red-headband commando fires his heavy machine gun with a bright muzzle flash, the goggles soldier points ahead, the sunglasses soldier shoulders his rocket launcher, the blonde girl tosses a pineapple grenade with a big grin. A cheeky little monkey swings on a vine in the background holding a stolen helmet, splashing water and a rainbow in the mist. Joyful arcade cover energy"

gen assets/metal/raw/cover_beach.png assets/metal/raw/bg_beach.jpg \
"$STYLE. $CAST. Scene: a fun tropical beach landing matching the background reference — golden sand, turquoise surf, palm trees and an amphibious landing craft on the shore. The four heroes race along the wet sand in playful action: the red-headband commando blasts his heavy machine gun at a giant armored hermit crab boss whose huge claws snap comically, the goggles soldier leaps over a wave, the sunglasses soldier slides with his rocket launcher, the blonde girl laughs while throwing a grenade. A seagull steals a fish in the foreground, splash and foam everywhere. Joyful arcade cover energy"

gen assets/metal/raw/cover_desert.png assets/metal/raw/bg_desert.jpg \
"$STYLE. $CAST. Scene: a fun desert canyon adventure matching the background reference — sandstone canyon walls, blazing sun, dusty road and a rugged tank. The four heroes ride and jump around the tank in dynamic poses: the red-headband commando mans the tank's top gun with a bright muzzle flash, the goggles soldier stands on the turret pointing forward, the sunglasses soldier fires a rocket launcher, the blonde girl jumps in the air throwing grenades. A giant sand scorpion tail bursts out of the sand dunes behind them comically, a tumbleweed rolls past. Joyful arcade cover energy"

gen assets/metal/raw/cover_citadel.png assets/metal/raw/bg_citadel.jpg \
"$STYLE. $CAST. Scene: a fun ruined citadel showdown at dusk matching the background reference — broken gothic stone arches, ivy-covered rubble and a dramatic orange violet sky. The four heroes pose heroically together on a pile of rubble in the center: the red-headband commando fires upward with a heavy machine gun muzzle flash, the goggles soldier holds a grenade, the sunglasses soldier shoulders his rocket launcher, the blonde girl flashes a peace sign while grinning. Behind them a huge explosion blasts a comical enemy soldier flying through the air with his helmet spinning off, bats scatter in the sky. Joyful arcade cover energy"

echo "ALL DONE"

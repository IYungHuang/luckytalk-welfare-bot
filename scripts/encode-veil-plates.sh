#!/usr/bin/env bash
# 把 render-veil-plates.js 拍好的 PNG 轉成 assets/veil/*.webp
set -euo pipefail
src="${1:-/tmp/veil-plates}"
out="$(cd "$(dirname "$0")/.." && pwd)/assets/veil"
mkdir -p "$out"
for f in "$src"/*.png; do
	n="$(basename "$f" .png)"
	case "$n" in
	*_far*)
		cwebp -quiet -m 6 -q 82 "$f" -o "$out/$n.webp"
		cwebp -quiet -m 6 -q 40 -resize 24 0 "$f" -o "$out/${n}_lq.webp"
		;;
	*) cwebp -quiet -m 6 -q 84 -alpha_q 92 "$f" -o "$out/$n.webp" ;;
	esac
done
du -ch "$out"/*.webp | tail -1

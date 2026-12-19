#!/usr/bin/env python3
"""
slice_depth_layers.py
Chroma-keys the generated parallax depth layers (foreground vegetation strips +
cloud/mist strips) and resizes them to 768x432 transparent PNGs under assets/metal/.

The strips are full-frame (1x1): unlike the sprite sheets, the content touches the
edges, so background is keyed against pure magenta (255,0,255) seeded from all four
borders instead of corner sampling (leaves/palm fronds may cover the corners).
"""
from __future__ import annotations

import os
from collections import deque
from PIL import Image

RAW_DIR = "assets/metal/raw"
OUT_DIR = "assets/metal"
TARGET_W, TARGET_H = 768, 432
BG = (255, 0, 255)

# (stem, hard_alpha) — foreground silhouettes get crisp binary alpha;
# cloud/mist strips keep their soft alpha so they stay hazy.
LAYERS = [
    ("fg_jungle", True),
    ("fg_beach", True),
    ("fg_desert", True),
    ("fg_citadel", True),
    # v3 三段式前景：起點 fgs / 中段連接 fgm / 終點 fge
    ("fgs_jungle", True),
    ("fgm_jungle", True),
    ("fge_jungle", True),
    ("fgs_beach", True),
    ("fgm_beach", True),
    ("fge_beach", True),
    ("fgs_desert", True),
    ("fgm_desert", True),
    ("fge_desert", True),
    ("fgs_citadel", True),
    ("fgm_citadel", True),
    ("fge_citadel", True),
    ("cl_jungle", False),
    ("cl_beach", False),
    ("cl_desert", False),
    ("cl_citadel", False),
]


def find_raw(stem: str) -> str | None:
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        p = os.path.join(RAW_DIR, stem + ext)
        if os.path.exists(p):
            return p
    return None


def is_bg(r: int, g: int, b: int, tol: int = 110) -> bool:
    if abs(r - BG[0]) + abs(g - BG[1]) + abs(b - BG[2]) < tol:
        return True
    # Strong magenta detector (high R & B, low G) catches JPEG fringe
    if r > 150 and b > 150 and g < min(r, b) - 45:
        return True
    return False


def key_strip(im: Image.Image) -> Image.Image:
    im = im.convert("RGBA")
    w, h = im.size
    px = im.load()

    visited = bytearray(w * h)
    q: deque[tuple[int, int]] = deque()

    def seed(x: int, y: int) -> None:
        i = y * w + x
        if not visited[i]:
            r, g, b, _a = px[x, y]
            if is_bg(r, g, b):
                visited[i] = 1
                q.append((x, y))

    for x in range(w):
        seed(x, 0)
        seed(x, h - 1)
    for y in range(h):
        seed(0, y)
        seed(w - 1, y)

    while q:
        x, y = q.popleft()
        px[x, y] = (0, 0, 0, 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                i = ny * w + nx
                if not visited[i]:
                    r, g, b, _a = px[nx, ny]
                    if is_bg(r, g, b, tol=130):
                        visited[i] = 1
                        q.append((nx, ny))

    # Kill leftover magenta specks (JPEG noise islands) that the flood fill missed.
    # Strips have no legitimate enclosed magenta content, so every strict-magenta
    # island is removed (stricter than the sprite sheets' test so cloud pinks survive).
    candidates: set[tuple[int, int]] = set()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            if r > 140 and b > 140 and g < min(r, b) - 90:
                candidates.add((x, y))

    while candidates:
        seedp = candidates.pop()
        stack = [seedp]
        comp = [seedp]
        while stack:
            x, y = stack.pop()
            for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if (nx, ny) in candidates:
                    candidates.remove((nx, ny))
                    stack.append((nx, ny))
                    comp.append((nx, ny))
        for x, y in comp:
            px[x, y] = (0, 0, 0, 0)

    # Despill magenta fringe bleeding into kept pixels next to transparency
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            adj_trans = (
                px[x - 1, y][3] == 0
                or px[x + 1, y][3] == 0
                or px[x, y - 1][3] == 0
                or px[x, y + 1][3] == 0
            )
            if adj_trans and r > g + 20 and b > g + 20:
                px[x, y] = (min(r, g + 14), g, min(b, g + 14), a)

    return im


def strip_floaters(im: Image.Image) -> int:
    """Remove foreground components that do not touch any image edge.

    Generated foreground strips leave isolated debris/grass clumps mid-canvas;
    drawn full-screen at GROUND_Y they float above the ground and cover the
    player. Keep only fragments anchored to an edge (hanging foliage, grass),
    matching the border-seeded keying above. Not applied to cloud layers (cl_).
    """
    w, h = im.size
    px = im.load()
    seen = bytearray(w * h)
    removed = 0
    for y in range(h):
        for x in range(w):
            if seen[y * w + x] or px[x, y][3] == 0:
                continue
            stack = [(x, y)]
            seen[y * w + x] = 1
            comp: list[tuple[int, int]] = []
            touches_edge = False
            while stack:
                cx, cy = stack.pop()
                comp.append((cx, cy))
                if cx == 0 or cy == 0 or cx == w - 1 or cy == h - 1:
                    touches_edge = True
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < w and 0 <= ny < h:
                        i = ny * w + nx
                        if not seen[i] and px[nx, ny][3] > 0:
                            seen[i] = 1
                            stack.append((nx, ny))
            if not touches_edge:
                removed += 1
                for cx, cy in comp:
                    px[cx, cy] = (0, 0, 0, 0)
    return removed


def process(stem: str, hard_alpha: bool) -> bool:
    src_path = find_raw(stem)
    if not src_path:
        print(f"[skip] missing raw for {stem}")
        return False
    clean = key_strip(Image.open(src_path))
    resized = clean.resize((TARGET_W, TARGET_H), Image.Resampling.LANCZOS)
    px = resized.load()
    for y in range(TARGET_H):
        for x in range(TARGET_W):
            r, g, b, a = px[x, y]
            if hard_alpha:
                px[x, y] = (0, 0, 0, 0) if a < 90 else (r, g, b, 255)
            else:
                px[x, y] = (0, 0, 0, 0) if a < 24 else (r, g, b, a)
    removed = strip_floaters(resized) if stem.startswith("fg") else 0
    out_path = os.path.join(OUT_DIR, stem + ".png")
    resized.save(out_path, "PNG", optimize=True)
    print(f"[ok] {out_path} ({TARGET_W}x{TARGET_H}, floaters removed: {removed})")
    return True


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    for stem, hard in LAYERS:
        process(stem, hard)


if __name__ == "__main__":
    main()

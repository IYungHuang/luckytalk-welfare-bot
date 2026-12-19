#!/usr/bin/env python3
"""
slice_fx_sprites.py
Chroma-keys the AI-generated combat FX sheets (shield bubble, boss projectiles /
telegraph orbs / shockwave / boulder, muzzle flash) under assets/metal/raw/ and
writes crisp 16-bit style transparent sprite sheets under assets/metal/.

Global magenta keying (instead of border flood fill) is used here because the
shield bubble and shockwave ring intentionally have hollow transparent centers
enclosed by the ring pixels.
"""
from __future__ import annotations

import os
from PIL import Image

RAW_DIR = "assets/metal/raw"
OUT_DIR = "assets/metal"


def find_raw(stem: str) -> str | None:
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        p = os.path.join(RAW_DIR, stem + ext)
        if os.path.exists(p):
            return p
    return None


def is_magenta(r: int, g: int, b: int) -> bool:
    # Pure magenta-ish after JPEG compression (high R & B, low G)
    if r > 120 and b > 120 and g < min(r, b) - 35:
        return True
    if abs(r - 255) + g + abs(b - 255) < 150:
        return True
    return False


def key_magenta(im: Image.Image) -> Image.Image:
    im = im.convert("RGBA")
    w, h = im.size
    px = im.load()
    for y in range(h):
        for x in range(w):
            r, g, b, _a = px[x, y]
            if is_magenta(r, g, b):
                px[x, y] = (0, 0, 0, 0)
    # Despill magenta/pink fringe on pixels touching transparency
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            touch = (
                px[x - 1, y][3] == 0
                or px[x + 1, y][3] == 0
                or px[x, y - 1][3] == 0
                or px[x, y + 1][3] == 0
            )
            if touch and r > g + 24 and b > g + 24:
                px[x, y] = (min(r, g + 16), g, min(b, g + 16), a)
    return im


def paste_crisp(out: Image.Image, cell: Image.Image, cx: int, cy: int, cw: int, ch: int, pad: int = 3) -> None:
    """Scale a keyed trimmed sprite into a (cw, ch) cell centered with crisp pixel edges."""
    bbox = cell.getbbox()
    if not bbox:
        return
    cropped = cell.crop(bbox)
    scale = min((cw - pad * 2) / cropped.width, (ch - pad * 2) / cropped.height)
    nw = max(1, int(round(cropped.width * scale)))
    nh = max(1, int(round(cropped.height * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    rpx = resized.load()
    for yy in range(nh):
        for xx in range(nw):
            rr, gg, bb, aa = rpx[xx, yy]
            if aa < 110:
                rpx[xx, yy] = (0, 0, 0, 0)
            elif rr > gg + 28 and bb > gg + 28:
                # final despill after resample
                rpx[xx, yy] = (min(rr, gg + 16), gg, min(bb, gg + 16), 255)
            else:
                rpx[xx, yy] = (rr, gg, bb, 255)
    dx = cx + (cw - nw) // 2
    dy = cy + (ch - nh) // 2
    out.paste(resized, (dx, dy), resized)


def slice_shield():
    src = key_magenta(Image.open(find_raw("shield_sheet")))
    sw, sh = src.size
    gw, gh = sw // 2, sh // 2
    cells = []
    for r in range(2):
        for c in range(2):
            cells.append(src.crop((c * gw, r * gh, (c + 1) * gw, (r + 1) * gh)))
    # Shared scale so all 4 frames keep the same bubble size
    bboxes = [cell.getbbox() for cell in cells]
    max_dim = max(max(b[2] - b[0], b[3] - b[1]) for b in bboxes if b)
    cw = ch = 64
    pad = 4
    scale = (cw - pad * 2) / max_dim
    out = Image.new("RGBA", (cw * 2, ch * 2), (0, 0, 0, 0))
    for i, cell in enumerate(cells):
        bbox = cell.getbbox()
        if not bbox:
            continue
        cropped = cell.crop(bbox)
        nw = max(1, int(round(cropped.width * scale)))
        nh = max(1, int(round(cropped.height * scale)))
        resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
        rpx = resized.load()
        for yy in range(nh):
            for xx in range(nw):
                rr, gg, bb, aa = rpx[xx, yy]
                if aa < 110:
                    rpx[xx, yy] = (0, 0, 0, 0)
                elif rr > gg + 28 and bb > gg + 28:
                    rpx[xx, yy] = (min(rr, gg + 16), gg, min(bb, gg + 16), 255)
                else:
                    rpx[xx, yy] = (rr, gg, bb, 255)
        col, row = i % 2, i // 2
        dx = col * cw + (cw - nw) // 2
        dy = row * ch + (ch - nh) // 2
        out.paste(resized, (dx, dy), resized)
    path = os.path.join(OUT_DIR, "shield_sheet.png")
    out.save(path, "PNG", optimize=True)
    print(f"[ok] {path} ({out.size[0]}x{out.size[1]}, 2x2 cells of {cw}x{ch})")


def slice_bossfx():
    src = key_magenta(Image.open(find_raw("bossfx_sheet")))
    sw, sh = src.size
    # Layout observed in the generated sheet:
    # top half: 2 rows x 2 cols (blue comets f0/f1, red comets f0/f1)
    # bottom half: first of two duplicate rows, 4 cols (orange orb, cyan orb, ring, rock)
    regions = [
        (0, 0, sw // 2, sh // 4),  # blue comet f0
        (sw // 2, 0, sw, sh // 4),  # blue comet f1
        (0, sh // 4, sw // 2, sh // 2),  # red comet f0
        (sw // 2, sh // 4, sw, sh // 2),  # red comet f1
        (0, sh // 2, sw // 4, sh * 3 // 4),  # orange charge orb
        (sw // 4, sh // 2, sw // 2, sh * 3 // 4),  # cyan charge orb
        (sw // 2, sh // 2, sw * 3 // 4, sh * 3 // 4),  # shockwave ring
        (sw * 3 // 4, sh // 2, sw, sh * 3 // 4),  # boulder
    ]
    cw = ch = 48
    out = Image.new("RGBA", (cw * 4, ch * 2), (0, 0, 0, 0))
    for i, box in enumerate(regions):
        cell = src.crop(box)
        col, row = i % 4, i // 4
        paste_crisp(out, cell, col * cw, row * ch, cw, ch, pad=3)
    path = os.path.join(OUT_DIR, "bossfx_sheet.png")
    out.save(path, "PNG", optimize=True)
    print(f"[ok] {path} ({out.size[0]}x{out.size[1]}, 4x2 cells of {cw}x{ch})")


def slice_muzzle():
    src = key_magenta(Image.open(find_raw("muzzle_sheet")))
    sw, sh = src.size
    # Top-right cell is the directional right-pointing muzzle flash
    cell = src.crop((sw // 2, 0, sw, sh // 2))
    cw = ch = 48
    out = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    paste_crisp(out, cell, 0, 0, cw, ch, pad=2)
    path = os.path.join(OUT_DIR, "muzzle_sheet.png")
    out.save(path, "PNG", optimize=True)
    print(f"[ok] {path} ({out.size[0]}x{out.size[1]}, 1x1 cell of {cw}x{ch})")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    slice_shield()
    slice_bossfx()
    slice_muzzle()


if __name__ == "__main__":
    main()

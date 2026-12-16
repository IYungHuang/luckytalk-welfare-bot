#!/usr/bin/env python3
"""
slice_metal_sprites.py
Slices AI-generated Neo Geo / Metal Slug sprite sheets into clean, transparent,
bottom-aligned PNG sprite sheets + 4 stage backgrounds under assets/metal/.

Uses border flood-fill chroma-keying + magenta edge despill so there is zero
magenta halo and interior pixels are preserved cleanly.
"""
from __future__ import annotations

import glob
import os
from collections import deque
from PIL import Image

RAW_DIR = "assets/metal/raw"
OUT_DIR = "assets/metal"


def find_raw(stem: str) -> str | None:
    matches = sorted(glob.glob(os.path.join(RAW_DIR, f"{stem}.*")))
    return matches[0] if matches else None


def is_bg_pixel(r: int, g: int, b: int, bg: tuple[int, int, int], tol: int = 85) -> bool:
    # Detect magenta-ish chroma key or close to corner background color
    dist = abs(r - bg[0]) + abs(g - bg[1]) + abs(b - bg[2])
    if dist < tol:
        return True
    # Strong magenta detector (high R & B, low G)
    if r > 150 and b > 150 and g < min(r, b) - 45:
        return True
    return False


def remove_bg_floodfill(cell: Image.Image) -> Image.Image:
    im = cell.convert("RGBA")
    w, h = im.size
    px = im.load()

    # Sample background color from 4 corners (median-ish)
    corners = [px[1, 1][:3], px[w - 2, 1][:3], px[1, h - 2][:3], px[w - 2, h - 2][:3]]
    bg = tuple(sorted(c[i] for c in corners)[1] for i in range(3))

    visited = [[False] * w for _ in range(h)]
    q = deque()

    def seed(x: int, y: int):
        if not visited[y][x]:
            r, g, b, a = px[x, y]
            if is_bg_pixel(r, g, b, bg, tol=95):
                visited[y][x] = True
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
            if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                r, g, b, a = px[nx, ny]
                if is_bg_pixel(r, g, b, bg, tol=115):
                    visited[ny][nx] = True
                    q.append((nx, ny))

    # Second pass: kill leftover magenta specks that the flood fill could not reach
    # (JPEG noise islands inside armor, rope, skin). Large enclosed magenta areas
    # (e.g. the shield's glowing visor) are recolored instead of punched through.
    candidates = set()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            if r > 115 and b > 105 and g < min(r, b) - 20:
                candidates.add((x, y))

    while candidates:
        seed = candidates.pop()
        stack = [seed]
        comp = [seed]
        touches_trans = False
        while stack:
            x, y = stack.pop()
            if (
                x == 0
                or y == 0
                or x == w - 1
                or y == h - 1
                or px[x - 1, y][3] == 0
                or px[x + 1, y][3] == 0
                or px[x, y - 1][3] == 0
                or px[x, y + 1][3] == 0
            ):
                touches_trans = True
            for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if (nx, ny) in candidates:
                    candidates.remove((nx, ny))
                    stack.append((nx, ny))
                    comp.append((nx, ny))
        if touches_trans or len(comp) < 140:
            for x, y in comp:
                px[x, y] = (0, 0, 0, 0)
        else:
            for x, y in comp:
                px[x, y] = (40, 30, 36, 255)

    # Third pass: despill magenta fringe bleeding into kept pixels next to transparency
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


def slice_grid_sheet(
    stem: str,
    cols: int,
    rows: int,
    out_name: str,
    cell_w: int,
    cell_h: int,
    inset_pct: float = 0.02,
    bottom_align: bool = True,
    uniform_scale: bool = False,
    flip_cells: set[tuple[int, int]] | None = None,
) -> Image.Image | None:
    src_path = find_raw(stem)
    if not src_path:
        print(f"[skip] missing {stem}")
        return None
    src = Image.open(src_path).convert("RGBA")
    sw, sh = src.size
    gw = sw / cols
    gh = sh / rows

    cells: list[tuple[int, int, Image.Image]] = []
    max_cw = 1
    max_ch = 1
    for r in range(rows):
        for c in range(cols):
            x0 = int(c * gw + gw * inset_pct)
            y0 = int(r * gh + gh * inset_pct)
            x1 = int((c + 1) * gw - gw * inset_pct)
            y1 = int((r + 1) * gh - gh * inset_pct)
            cell = src.crop((x0, y0, x1, y1))
            clean = remove_bg_floodfill(cell)
            bbox = clean.getbbox()
            if not bbox:
                continue
            cropped = clean.crop(bbox)
            if flip_cells and (r, c) in flip_cells:
                cropped = cropped.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            cw, ch = cropped.size
            max_cw = max(max_cw, cw)
            max_ch = max(max_ch, ch)
            cells.append((r, c, cropped))

    pad = 2
    shared_scale = min((cell_w - pad * 2) / max_cw, (cell_h - pad * 2) / max_ch)

    out = Image.new("RGBA", (cols * cell_w, rows * cell_h), (0, 0, 0, 0))
    for r, c, cropped in cells:
        cw, ch = cropped.size
        scale = (
            shared_scale
            if uniform_scale
            else min((cell_w - pad * 2) / max(1, cw), (cell_h - pad * 2) / max(1, ch))
        )
        nw = max(1, int(round(cw * scale)))
        nh = max(1, int(round(ch * scale)))
        resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
        # Crisp alpha threshold so pixel art edges stay sharp
        rpx = resized.load()
        for yy in range(nh):
            for xx in range(nw):
                rr, gg, bb, aa = rpx[xx, yy]
                if aa < 90:
                    rpx[xx, yy] = (0, 0, 0, 0)
                else:
                    rpx[xx, yy] = (rr, gg, bb, 255)
        dx = c * cell_w + (cell_w - nw) // 2
        dy = r * cell_h + (cell_h - nh - 1 if bottom_align else (cell_h - nh) // 2)
        out.paste(resized, (dx, dy), resized)

    out_path = os.path.join(OUT_DIR, out_name)
    out.save(out_path, "PNG", optimize=True)
    print(f"[ok] {out_path} ({out.size[0]}x{out.size[1]}, {cols}x{rows} cells of {cell_w}x{cell_h})")
    return out


def make_p2_variant(p1_img: Image.Image, out_name: str):
    """Create P2 (blue vest / yellow bandana) palette swap from P1 sheet."""
    im = p1_img.copy()
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            # Red headband -> bright gold/yellow
            if r > 150 and g < 95 and b < 95:
                px[x, y] = (min(255, r + 20), min(255, int(r * 0.85)), 30, a)
            # White/light-grey tactical vest -> sky blue tactical vest
            elif r > 185 and g > 185 and b > 185 and abs(r - g) < 25 and abs(g - b) < 25:
                px[x, y] = (int(r * 0.35), int(g * 0.78), min(255, int(b * 1.05)), a)
    out_path = os.path.join(OUT_DIR, out_name)
    im.save(out_path, "PNG", optimize=True)
    print(f"[ok] {out_path} (P2 palette variant)")


def slice_opaque_grid(
    stem: str,
    cols: int,
    rows: int,
    out_name: str,
    cell_w: int,
    cell_h: int,
    inset_pct: float = 0.01,
) -> Image.Image | None:
    src_path = find_raw(stem)
    if not src_path:
        print(f"[skip] missing {stem}")
        return None
    src = Image.open(src_path).convert("RGBA")
    sw, sh = src.size
    gw = sw / cols
    gh = sh / rows
    out = Image.new("RGBA", (cols * cell_w, rows * cell_h), (0, 0, 0, 0))
    for r in range(rows):
        for c in range(cols):
            x0 = int(c * gw + gw * inset_pct)
            y0 = int(r * gh + gh * inset_pct)
            x1 = int((c + 1) * gw - gw * inset_pct)
            y1 = int((r + 1) * gh - gh * inset_pct)
            cell = src.crop((x0, y0, x1, y1)).resize((cell_w, cell_h), Image.Resampling.LANCZOS)
            out.paste(cell, (c * cell_w, r * cell_h))
    out_path = os.path.join(OUT_DIR, out_name)
    out.save(out_path, "PNG", optimize=True)
    print(f"[ok] {out_path} ({out.size[0]}x{out.size[1]}, {cols}x{rows} opaque cells of {cell_w}x{cell_h})")
    return out


def slice_props_terrain():
    src_path = find_raw("props_terrain_sheet")
    if not src_path:
        print("[skip] missing props_terrain_sheet")
        return
    src = Image.open(src_path).convert("RGBA")
    sw, sh = src.size
    gw, gh = sw / 2, sh / 2
    cw, ch = 128, 64
    out = Image.new("RGBA", (cw * 2, ch * 2), (0, 0, 0, 0))
    # Row 0: seamless opaque water (0,0) & mossy stone cliff (0,1)
    for c in range(2):
        x0 = int(c * gw + gw * 0.015)
        y0 = int(0 + gh * 0.015)
        x1 = int((c + 1) * gw - gw * 0.015)
        y1 = int(gh - gh * 0.015)
        tile = src.crop((x0, y0, x1, y1)).resize((cw, ch), Image.Resampling.LANCZOS)
        out.paste(tile, (c * cw, 0))
    # Row 1: chroma-keyed wooden bridge (1,0) & sandbag steel deck (1,1)
    for c in range(2):
        x0 = int(c * gw + gw * 0.015)
        y0 = int(gh + gh * 0.015)
        x1 = int((c + 1) * gw - gw * 0.015)
        y1 = int(sh - gh * 0.015)
        clean = remove_bg_floodfill(src.crop((x0, y0, x1, y1)))
        bbox = clean.getbbox()
        if not bbox:
            continue
        cropped = clean.crop(bbox)
        scale = cw / max(1, cropped.size[0])
        nh = max(1, min(ch, int(round(cropped.size[1] * scale))))
        resized = cropped.resize((cw, nh), Image.Resampling.LANCZOS)
        out.paste(resized, (c * cw, ch + (ch - nh) // 2), resized)
    out_path = os.path.join(OUT_DIR, "props_terrain_sheet.png")
    out.save(out_path, "PNG", optimize=True)
    print(f"[ok] {out_path} ({out.size[0]}x{out.size[1]})")


def process_bg(stem: str, out_name: str):
    src_path = find_raw(stem)
    if not src_path:
        print(f"[skip] missing {stem}")
        return
    im = Image.open(src_path).convert("RGB")
    # Native 16:9 stage backdrop: the lower 56px is covered by the game's ground strip.
    resized = im.resize((640, 360), Image.Resampling.LANCZOS)
    out_path = os.path.join(OUT_DIR, out_name)
    resized.save(out_path, "PNG", optimize=True)
    print(f"[ok] {out_path} ({resized.size[0]}x{resized.size[1]})")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    p1 = slice_grid_sheet(
        "p1_v2_sheet",
        4,
        3,
        "p1_sheet.png",
        64,
        64,
        inset_pct=0.025,
        bottom_align=True,
        uniform_scale=True,
    )
    p2 = slice_grid_sheet(
        "p2_v2_sheet",
        4,
        3,
        "p2_sheet.png",
        64,
        64,
        inset_pct=0.025,
        bottom_align=True,
        uniform_scale=True,
    )
    if p1 and not p2:
        make_p2_variant(p1, "p2_sheet.png")
    slice_grid_sheet(
        "enemies_sheet",
        4,
        2,
        "enemies_sheet.png",
        64,
        64,
        inset_pct=0.025,
        bottom_align=True,
        flip_cells={(0, 0), (0, 1), (0, 2), (0, 3)},
    )
    slice_grid_sheet(
        "enemy_soldier_sheet",
        4,
        2,
        "enemy_soldier_sheet.png",
        64,
        64,
        inset_pct=0.025,
        bottom_align=True,
        uniform_scale=True,
    )
    slice_grid_sheet(
        "enemy_special_sheet",
        4,
        2,
        "enemy_special_sheet.png",
        64,
        64,
        inset_pct=0.025,
        bottom_align=True,
        uniform_scale=True,
    )
    slice_grid_sheet(
        "vehicles_props_sheet",
        3,
        2,
        "vehicles_sheet.png",
        112,
        84,
        inset_pct=0.025,
        bottom_align=True,
        flip_cells={(0, 1), (0, 2)},
    )
    slice_grid_sheet(
        "tank_vulcan_sheet",
        5,
        1,
        "tank_vulcan_sheet.png",
        48,
        48,
        inset_pct=0.03,
        bottom_align=False,
        uniform_scale=True,
    )
    slice_grid_sheet("bosses_sheet", 2, 2, "bosses_sheet.png", 184, 136, inset_pct=0.025, bottom_align=True)
    slice_grid_sheet("throw_sheet", 2, 2, "throw_sheet.png", 64, 64, inset_pct=0.025, bottom_align=True, uniform_scale=True)
    slice_grid_sheet("tank_anim_sheet", 4, 1, "tank_anim_sheet.png", 112, 84, inset_pct=0.025, bottom_align=True, uniform_scale=True)
    slice_opaque_grid("terrain_ground_sheet", 2, 2, "terrain_ground_sheet.png", 256, 68, inset_pct=0.01)
    slice_props_terrain()
    slice_grid_sheet("items_fx_sheet", 4, 2, "items_sheet.png", 32, 32, inset_pct=0.04, bottom_align=False)
    for sid in ("jungle", "beach", "desert", "citadel"):
        process_bg(f"bg_{sid}", f"bg_{sid}.png")


if __name__ == "__main__":
    main()

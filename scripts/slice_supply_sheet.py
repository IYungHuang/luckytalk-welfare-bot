"""補給站雪碧圖切片：所有洋紅（含攤位窗口透出的背景）皆透明。

用法：/usr/bin/python3 scripts/slice_supply_sheet.py
輸入 assets/metal/raw/supply_sheet.*（2×1：左 待機／右 靠近亮燈）
→ 輸出 assets/metal/supply_sheet.png（256×112，2×1 格、128×112；兩格同一比例、底部對齊）
"""
from __future__ import annotations

import glob
import os

from PIL import Image

COLS, ROWS, CW, CH = 2, 1, 128, 112
PAD = 2


def is_magenta(r: int, g: int, b: int) -> bool:
    return r > 150 and b > 150 and g < 140 and r - g > 40 and b - g > 40


def key_cell(cell: Image.Image) -> Image.Image:
    px = cell.load()
    w, h = cell.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if is_magenta(r, g, b):
                px[x, y] = (0, 0, 0, 0)
            elif r > g + 22 and b > g + 22:
                # despill 紫邊
                px[x, y] = (min(r, g + 18), g, min(b, g + 18), a // 2)
    return cell


def main() -> None:
    paths = sorted(glob.glob(os.path.join("assets/metal/raw", "supply_sheet.*")))
    src = Image.open(paths[0]).convert("RGBA")
    sw, sh = src.size

    raw_cells = []
    for c in range(COLS):
        cell = src.crop((c * sw // COLS, 0, (c + 1) * sw // COLS, sh))
        cell = key_cell(cell)
        bbox = cell.getbbox()
        raw_cells.append(cell.crop(bbox) if bbox else cell)

    # 兩格用同一縮放倍率，維持同一尺寸比例
    scale = min(
        min((CW - PAD * 2) / c.width, (CH - PAD * 2) / c.height) for c in raw_cells
    )
    out = Image.new("RGBA", (CW * COLS, CH * ROWS), (0, 0, 0, 0))
    for col, cell in enumerate(raw_cells):
        nw = max(1, round(cell.width * scale))
        nh = max(1, round(cell.height * scale))
        small = cell.resize((nw, nh), Image.LANCZOS)
        # 硬化半透明，維持像素風
        p = small.load()
        for y in range(nh):
            for x in range(nw):
                rr, gg, bb, aa = p[x, y]
                p[x, y] = (rr, gg, bb, 255 if aa >= 128 else 0)
        out.alpha_composite(small, (col * CW + (CW - nw) // 2, CH - nh))
    out.save("assets/metal/supply_sheet.png")
    print("[ok] assets/metal/supply_sheet.png", out.size)


if __name__ == "__main__":
    main()

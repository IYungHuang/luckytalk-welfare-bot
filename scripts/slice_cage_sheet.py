"""牢籠雪碧圖切片：所有洋紅（含柵欄間封閉區）皆透明，讓籠內 POW 可見。

用法：/usr/bin/python3 scripts/slice_cage_sheet.py
輸入 assets/metal/raw/cage_sheet.*（3×2：竹／鐵柵／鋼，上完好下受損）
    + assets/metal/raw/cage_beach.*（2×1：漂流木 完好／受損）
    + assets/metal/raw/cage_steel_damaged.*（選用：覆蓋鋼牢受損格）
→ 輸出 assets/metal/cage_sheet.png（256×160，4×2 格、64×80；欄 0 竹 1 鐵柵 2 鋼 3 漂流木）
"""
from __future__ import annotations

import glob
import os

from PIL import Image

COLS, ROWS, CW, CH = 4, 2, 64, 80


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
    def load(stem: str) -> Image.Image:
        return Image.open(sorted(glob.glob(os.path.join("assets/metal/raw", stem + ".*")))[0]).convert("RGBA")

    def grab(src: Image.Image, cols: int, rows: int, c: int, r: int) -> Image.Image:
        sw, sh = src.size
        cell = key_cell(src.crop((c * sw // cols, r * sh // rows, (c + 1) * sw // cols, (r + 1) * sh // rows)))
        bbox = cell.getbbox()
        return cell.crop(bbox) if bbox else cell

    main_src = load("cage_sheet")
    beach_src = load("cage_beach")
    # cells 依輸出順序：列優先，每列 4 欄
    cells = []
    for r in range(ROWS):
        for c in range(3):
            cells.append(grab(main_src, 3, 2, c, r))
        cells.append(grab(beach_src, 2, 1, r, 0))
    # 鋼牢受損版另外生成（原表受損差異太小）
    steel_dmg = glob.glob(os.path.join("assets/metal/raw", "cage_steel_damaged.*"))
    if steel_dmg:
        cells[1 * COLS + 2] = grab(load("cage_steel_damaged"), 1, 1, 0, 0)
    # 每格以寬度填滿（高度設上限）：同一種牢籠完好／受損寬度一致，比例不同也不會被縮小
    out = Image.new("RGBA", (CW * COLS, CH * ROWS), (0, 0, 0, 0))
    for i, cell in enumerate(cells):
        scale = min((CW - 2) / cell.width, (CH - 2) / cell.height)
        nw, nh = max(1, round(cell.width * scale)), max(1, round(cell.height * scale))
        small = cell.resize((nw, nh), Image.LANCZOS)
        # 硬化半透明，維持像素風
        p = small.load()
        for y in range(nh):
            for x in range(nw):
                rr, gg, bb, aa = p[x, y]
                p[x, y] = (rr, gg, bb, 255 if aa >= 128 else 0)
        c, r = i % COLS, i // COLS
        out.alpha_composite(small, (c * CW + (CW - nw) // 2, r * CH + CH - nh))
    out.save("assets/metal/cage_sheet.png")
    print("[ok] assets/metal/cage_sheet.png", out.size)


if __name__ == "__main__":
    main()

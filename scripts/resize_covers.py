#!/usr/bin/env python3
"""Downscale raw 2K lobby cover art to 640x360 PNG used by the canvas client.

Raw files live in assets/metal/raw/cover_<stage>.png (kept for regeneration);
output goes to assets/metal/cover_<stage>.png.
"""
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(ROOT, "assets", "metal", "raw")
OUT_DIR = os.path.join(ROOT, "assets", "metal")
STAGES = ("jungle", "beach", "desert", "citadel")
TARGET = (640, 360)


def process(stage: str) -> bool:
    src = os.path.join(RAW_DIR, f"cover_{stage}.png")
    if not os.path.exists(src):
        print(f"[skip] missing {src}")
        return False
    im = Image.open(src).convert("RGB")
    w, h = im.size
    # center-crop to 16:9 in case the generator returned an off-ratio image
    target_ratio = TARGET[0] / TARGET[1]
    ratio = w / h
    if abs(ratio - target_ratio) > 0.01:
        if ratio > target_ratio:
            nw = int(round(h * target_ratio))
            x0 = (w - nw) // 2
            im = im.crop((x0, 0, x0 + nw, h))
        else:
            nh = int(round(w / target_ratio))
            y0 = (h - nh) // 2
            im = im.crop((0, y0, w, y0 + nh))
    out = im.resize(TARGET, Image.Resampling.LANCZOS)
    out_path = os.path.join(OUT_DIR, f"cover_{stage}.png")
    out.save(out_path, "PNG", optimize=True)
    print(f"[ok] {out_path} ({TARGET[0]}x{TARGET[1]})")
    return True


if __name__ == "__main__":
    args = sys.argv[1:] or list(STAGES)
    for st in args:
        process(st)

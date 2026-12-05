"""Derive size variants of the ORIGINAL WINX logo files in Branding/ (never modified).

Outputs (committed, so builds need no Python):
  src/brand/assets/logo-256.png, logo-512.png  - UI / reports
  src/brand/assets/wordmark-color.png, wordmark-white.png - header/report wordmarks (height 96)
  build/icon.png (512), build/icon.ico (16..256) - desktop icon & installer
Only resampling is applied: no recolouring, cropping or redesign.
Usage: python3 scripts/make_brand_assets.py
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "Branding"
OUT = ROOT / "src" / "brand" / "assets"
BUILD = ROOT / "build"
OUT.mkdir(parents=True, exist_ok=True)
BUILD.mkdir(exist_ok=True)

logo = Image.open(SRC / "refined_logo_v1.png").convert("RGBA")
for s in (256, 512):
    logo.resize((s, s), Image.LANCZOS).save(OUT / f"logo-{s}.png", optimize=True)
logo.resize((512, 512), Image.LANCZOS).save(BUILD / "icon.png", optimize=True)
logo.save(BUILD / "icon.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])

for name, out in (("WINX_Wordmark_Color.png", "wordmark-color.png"), ("WINX_Wordmark_White.png", "wordmark-white.png")):
    im = Image.open(SRC / name).convert("RGBA")
    h = 96
    w = round(im.width * h / im.height)
    im.resize((w, h), Image.LANCZOS).save(OUT / out, optimize=True)
print("brand assets written")

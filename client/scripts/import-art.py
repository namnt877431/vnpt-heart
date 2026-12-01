#!/usr/bin/env python3
"""
Prepare an AI-made picture (ChatGPT…) for the game: trim the empty transparent border,
resize, and save as WebP (keeps transparency).

  python -I scripts/import-art.py SRC DST --width 640            # sprite with transparency
  python -I scripts/import-art.py SRC DST --width 1600 --no-trim # background picture
  python -I scripts/import-art.py SRC DST --width 640 --pad 8    # leave a margin after trimming
  python -I scripts/import-art.py SRC DST --height 600           # character poses: same body height

SRC is usually in art-source/chatgpt/ (originals, not committed); DST goes under
client/public/assets/images/ and must then be declared in src/config/assets.ts.
Needs Pillow (pip install pillow). Prints the result's size, so the code can be tuned to it.
"""
import argparse
import os

from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('src')
ap.add_argument('dst')
size = ap.add_mutually_exclusive_group(required=True)
size.add_argument('--width', type=int, help='output width in px (height keeps the ratio)')
size.add_argument('--height', type=int,
                  help='output height in px: for one character in several poses (same body size whatever the arms do)')
ap.add_argument('--quality', type=int, default=82)
ap.add_argument('--no-trim', action='store_true', help='keep the whole picture (backgrounds)')
ap.add_argument('--pad', type=int, default=4, help='transparent margin kept around the trimmed sprite')
a = ap.parse_args()

im = Image.open(a.src)
im = im.convert('RGBA') if 'A' in im.getbands() else im.convert('RGB')
if not a.no_trim and im.mode == 'RGBA':
    # ignore the faint haze AI pictures leave around the subject
    box = im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    if box:
        l, t, r, b = box
        im = im.crop((max(0, l - a.pad), max(0, t - a.pad), min(im.width, r + a.pad), min(im.height, b + a.pad)))
w, h = (a.width, round(im.height * a.width / im.width)) if a.width else (round(im.width * a.height / im.height), a.height)
im = im.resize((w, h), Image.LANCZOS)
os.makedirs(os.path.dirname(a.dst) or '.', exist_ok=True)
im.save(a.dst, 'WEBP', quality=a.quality, method=6)
print(f'{a.dst}  {im.width}x{im.height}  {os.path.getsize(a.dst) // 1024} KB')

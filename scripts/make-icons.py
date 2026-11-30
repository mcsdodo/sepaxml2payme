# Run by hand after changing the icon: python3 scripts/make-icons.py (needs Pillow).
# Draws the same picture as public/icons/icon.svg into the PNG sizes the manifest and iOS need.
from pathlib import Path
from PIL import Image, ImageDraw

GREEN, WHITE, INK = "#0d6b57", "#ffffff", "#17201d"
DARK = [(7, 7, 6, 6), (19, 7, 6, 6), (7, 19, 6, 6), (15, 7, 2, 2), (15, 11, 2, 4), (19, 15, 2, 2), (23, 15, 2, 4),
        (15, 19, 2, 2), (19, 19, 2, 2), (17, 23, 4, 2), (23, 21, 2, 4), (11, 15, 2, 2), (7, 15, 2, 2)]
HOLES = [(8, 8, 4, 4), (20, 8, 4, 4), (8, 20, 4, 4)]
DOTS = [(9, 9, 2, 2), (21, 9, 2, 2), (9, 21, 2, 2)]

def draw(size, inner_scale):
    img = Image.new("RGB", (size, size), GREEN)
    d = ImageDraw.Draw(img)
    u = size / 32 * inner_scale
    off = (size - 32 * u) / 2
    box = lambda x, y, w, h, c: d.rectangle([off + x * u, off + y * u, off + (x + w) * u - 1, off + (y + h) * u - 1], fill=c)
    box(5, 5, 22, 22, WHITE)
    for r in DARK: box(*r, INK)
    for r in HOLES: box(*r, WHITE)
    for r in DOTS: box(*r, INK)
    return img

out = Path(__file__).resolve().parent.parent / "public" / "icons"
# Maskable icons are cut to a circle of 80% diameter, so the QR must be smaller there.
for name, size, scale in [("icon-192.png", 192, 1.0), ("icon-512.png", 512, 1.0), ("icon-maskable-512.png", 512, 0.78), ("apple-touch-icon.png", 180, 1.0)]:
    draw(size, scale).save(out / name)
print("icons written to", out)

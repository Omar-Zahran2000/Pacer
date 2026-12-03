"""Generates Pacer's app icons (PNG) into /public. Run: python3 scripts/make_icons.py"""
from PIL import Image, ImageDraw, ImageFilter
import math, os

OUT = os.path.join(os.path.dirname(__file__), '..', 'public')
INK, SLATE, STEEL, MIST, FROST = (16,24,32), (53,75,96), (115,148,172), (184,208,222), (240,245,247)

def icon(size, maskable=False):
    s = size * 4  # supersample
    img = Image.new('RGB', (s, s), INK)
    # soft glow, bottom-left, echoing the palette poster
    glow = Image.new('RGB', (s, s), INK)
    g = ImageDraw.Draw(glow)
    g.ellipse((-s*0.45, s*0.25, s*0.75, s*1.45), fill=SLATE)
    g.ellipse((-s*0.25, s*0.45, s*0.45, s*1.15), fill=STEEL)
    glow = glow.filter(ImageFilter.GaussianBlur(s*0.16))
    img = Image.blend(img, glow, 0.85)
    d = ImageDraw.Draw(img)
    pad = 0.22 if maskable else 0.16
    cx, cy, r = s/2, s/2, s*(0.5-pad)
    w = int(s*0.07)
    # track
    d.ellipse((cx-r, cy-r, cx+r, cy+r), outline=SLATE, width=w)
    # progress arc (~78%)
    d.arc((cx-r, cy-r, cx+r, cy+r), start=-90, end=-90+280, fill=FROST, width=w)
    # pace dot at arc end
    a = math.radians(-90+280)
    px, py = cx + r*math.cos(a), cy + r*math.sin(a)
    dr = w*0.95
    d.ellipse((px-dr, py-dr, px+dr, py+dr), fill=MIST)
    # three rhythm bars in the center
    bw, gap = s*0.045, s*0.035
    heights = [0.12, 0.2, 0.15]
    x0 = cx - (3*bw + 2*gap)/2
    for i, h in enumerate(heights):
        x = x0 + i*(bw+gap)
        hh = s*h
        d.rounded_rectangle((x, cy-hh/2, x+bw, cy+hh/2), radius=bw/2, fill=FROST if i==1 else MIST)
    return img.resize((size, size), Image.LANCZOS)

icon(192).save(os.path.join(OUT, 'pwa-192.png'))
icon(512).save(os.path.join(OUT, 'pwa-512.png'))
icon(512, maskable=True).save(os.path.join(OUT, 'pwa-512-maskable.png'))
icon(180).save(os.path.join(OUT, 'apple-touch-icon.png'))
print('icons written')

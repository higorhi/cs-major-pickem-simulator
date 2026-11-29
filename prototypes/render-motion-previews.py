"""Render review GIFs with Pillow and NumPy; no simulator code is loaded."""
from pathlib import Path
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
W, H = 690, 450
BG = '#0c101a'
INK = '#eef3fb'
MUTED = '#a8b4c8'
ACCENT = '#a7c9ff'


def font(size, bold=False):
    for path in (('C:/Windows/Fonts/segoeuib.ttf' if bold else 'C:/Windows/Fonts/segoeui.ttf'),
                 ('DejaVuSans-Bold.ttf' if bold else 'DejaVuSans.ttf')):
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            pass
    return ImageFont.load_default(size=size)


FONTS = {(size, bold): font(size, bold) for size in (12, 13, 14, 15, 17, 24) for bold in (False, True)}


def text(im, xy, value, size=14, fill=INK, bold=False, anchor='la'):
    ImageDraw.Draw(im).text(xy, value, fill=fill, font=FONTS[size, bold], anchor=anchor)


def round_box(im, box, radius, fill, outline=None):
    ImageDraw.Draw(im).rounded_rectangle(tuple(round(v) for v in box), radius, fill=fill, outline=outline)


def canvas(title, sub, footer):
    im = Image.new('RGB', (W, H), BG)
    text(im, (24, 17), title, 24, bold=True)
    text(im, (24, 51), sub, 14, MUTED)
    text(im, (24, 421), footer, 13, MUTED)
    return im


def ease(t):
    return 1 - (1 - min(1, max(0, t))) ** 3


def backdrop():
    w, h = 642, 68
    yy, xx = np.mgrid[:h, :w]
    warm = np.exp(-(((xx - 208) / 150) ** 2 + ((yy - 7) / 53) ** 2))
    cool = np.exp(-(((xx - 464) / 180) ** 2 + ((yy - 61) / 57) ** 2))
    color = (np.array([17, 22, 34]) + warm[..., None] * np.array([76, 32, 9])
             + cool[..., None] * np.array([14, 42, 82]))
    im = Image.fromarray(color.astype('uint8'))
    grid = ImageDraw.Draw(im, 'RGBA')
    for x in range(4, w, 13):
        grid.line((x, 0, x, h), fill=(183, 207, 247, 63))
    for y in range(0, h, 10):
        grid.line((0, y, w, y), fill=(183, 207, 247, 55))
    return im


BACKDROP = backdrop()
FROSTED = BACKDROP.filter(ImageFilter.GaussianBlur(3.2))
OPTICAL = np.asarray(BACKDROP.filter(ImageFilter.GaussianBlur(.65))).astype(float)


def lens(strip, x, mode):
    w, h, y, radius = 132, 40, 14, 16
    x = round(x)
    mask = Image.new('L', (w, h))
    round_box(mask, (0, 0, w - 1, h - 1), radius, 255)
    if mode == 'frost':
        glass = FROSTED.crop((x, y, x + w, y + h))
    else:
        # Displace backdrop samples along the rounded rim normal, not the label layer.
        yy, xx = np.mgrid[:h, :w].astype(float)
        qx = np.abs(xx - (w - 1) / 2) - (w / 2 - radius)
        qy = np.abs(yy - (h - 1) / 2) - (h / 2 - radius)
        ox, oy = np.maximum(qx, 0), np.maximum(qy, 0)
        distance = np.hypot(ox, oy)
        depth = radius - (distance + np.minimum(np.maximum(qx, qy), 0))
        bend = 9 * np.exp(-((depth - 5) / 4.2) ** 2)
        nx = np.where(distance > 0, ox / np.maximum(distance, .01), qx > qy) * np.sign(xx - (w - 1) / 2)
        ny = np.where(distance > 0, oy / np.maximum(distance, .01), qy >= qx) * np.sign(yy - (h - 1) / 2)
        sx = np.clip(x + xx + nx * bend, 0, OPTICAL.shape[1] - 1)
        sy = np.clip(y + yy + ny * bend, 0, OPTICAL.shape[0] - 1)
        ix, iy = sx.astype(int), sy.astype(int)
        fx, fy = (sx - ix)[..., None], (sy - iy)[..., None]
        ix1, iy1 = np.minimum(ix + 1, OPTICAL.shape[1] - 1), np.minimum(iy + 1, OPTICAL.shape[0] - 1)
        top = OPTICAL[iy, ix] * (1 - fx) + OPTICAL[iy, ix1] * fx
        bottom = OPTICAL[iy1, ix] * (1 - fx) + OPTICAL[iy1, ix1] * fx
        glass = Image.fromarray((top * (1 - fy) + bottom * fy).astype('uint8'))
    glass = Image.blend(glass, Image.new('RGB', (w, h), '#263852'), .44)
    d = ImageDraw.Draw(glass, 'RGBA')
    d.rounded_rectangle((0, 0, w - 1, h - 1), radius, outline=(199, 223, 255, 162))
    d.line((radius, 1, w - radius, 1), fill=(241, 246, 255, 155))
    strip.paste(glass, (x, y), mask)


def tabs_frame(t):
    im = canvas('Page tabs: three treatments', 'Same tab switch, same backdrop. Watch the selection and the grid at its edge.',
                'The grid is a review aid. Refraction here is illustrated, not a browser support test.')
    variants = [('Current treatment', 'Selection changes in place', None),
                ('Frosted glass', 'One pill slides; light catches the rim', 'frost'),
                ('Refractive glass', 'Same slide and rim; the grid bends at the edge', 'refract')]
    start, end = 106, 248
    active = 0 if t < 0 else 1
    for row, (title, note, mode) in enumerate(variants):
        y = 84 + row * 108
        text(im, (24, y), title, 17, bold=True)
        text(im, (666, y + 4), note, 13, MUTED, anchor='ra')
        strip = BACKDROP.copy()
        round_box(strip, (97, 8, 542, 60), 20, None, '#8996ac')
        if mode:
            lens(strip, start + (end - start) * ease(t / 300), mode)
        else:
            x = (start, end)[active]
            round_box(strip, (x, 14, x + 132, 53), 11, '#364459', '#536177')
        for i, label in enumerate(('My picks', 'Bracket', 'Odds')):
            text(strip, (start + 66 + i * 142, 34), label, 15, INK if i == active else '#c6d0e1', True, 'mm')
        mask = Image.new('L', strip.size)
        round_box(mask, (0, 0, 641, 67), 13, 255)
        im.paste(strip, (24, y + 28), mask)
    return im


def load_logo(name):
    im = Image.open(HERE.parent / 'assets' / 'logos' / (name + '.png')).convert('RGBA')
    im.thumbnail((27, 27), Image.Resampling.LANCZOS)
    return im


LOGOS = {name: load_logo(name) for name in ('navi', 'vitality', 'faze')}


def logo(im, name, x, y):
    icon = LOGOS[name]
    im.paste(icon, (round(x - icon.width / 2), round(y - icon.height / 2)), icon)


def picks_frame(t):
    im = canvas('Swiss picks: three placement treatments', 'Same action in each row: select NAVI, then click an empty 3–0 slot.',
                'The pick updates immediately. Only the placement feedback differs.')
    variants = [('Instant', 'The logo appears in the slot'),
                ('Destination settle', 'The slot gives a quick, local confirmation'),
                ('Short logo transfer', 'The logo travels, then settles in the slot')]
    for row, (title, note) in enumerate(variants):
        y = 84 + row * 108
        cy = y + 65
        source, dest = 146, 454
        text(im, (24, y), title, 17, bold=True)
        text(im, (666, y + 4), note, 13, MUTED, anchor='ra')
        round_box(im, (24, y + 28, 666, y + 96), 13, '#141c2b', '#28364e')
        text(im, (44, cy), 'Pool', 13, MUTED, anchor='lm')
        text(im, (395, cy), '3–0', 14, '#8ee6bb', True, 'mm')
        for x, name in ((source, 'navi'), (199, 'vitality'), (252, 'faze')):
            round_box(im, (x - 21, cy - 21, x + 21, cy + 21), 8, '#222e43', '#ffd45e' if name == 'navi' and t < 0 else '#45536c')
            logo(im, name, x, cy)
        if t >= 0:
            round_box(im, (source + 10, cy + 9, source + 23, cy + 22), 6, '#185140', '#63d9a9')
            text(im, (source + 17, cy + 15), '✓', 12, '#a5f0cc', True, 'mm')
        delay = 255 if row == 2 else 0
        settle = max(0, t - delay)
        confirm = t >= delay and row > 0 and settle < 250
        lift = 3 * math.sin(math.pi * min(settle / 170, 1)) if confirm else 0
        round_box(im, (dest - 22 - lift, cy - 22 - lift, dest + 22 + lift, cy + 22 + lift),
                  9, '#24364a' if t >= 0 else '#161f2d', '#9ff5ce' if confirm else '#5c907f')
        round_box(im, (dest + 30, cy - 22, dest + 74, cy + 22), 9, '#161f2d', '#496357')
        if t >= delay:
            logo(im, 'navi', dest, cy)
        elif t >= 0 and row == 2:
            k = ease(t / delay)
            logo(im, 'navi', source + (dest - source) * k, cy - 14 * math.sin(math.pi * k))
        if 0 <= t < 180:
            # A small marker shows the click without obscuring the destination logo.
            text(im, (dest + 24, cy + 16), '•', 14, ACCENT, True, 'mm')
    return im


def render(name, frame):
    moments = [-1, *range(0, 510, 30), 650]
    frames = [frame(t).quantize(colors=255) for t in moments]
    frames[0].save(HERE / name, save_all=True, append_images=frames[1:],
                   duration=[850] + [30] * (len(moments) - 2) + [1250], loop=0)


if __name__ == '__main__':
    render('page-tab-treatments.gif', tabs_frame)
    render('swiss-placement-treatments.gif', picks_frame)

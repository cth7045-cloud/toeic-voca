#!/usr/bin/env python3
"""앱 아이콘을 그린다 (결과: public/icons/).

모양: 단어장 위에 빨간 암기 시트를 반쯤 덮은 모습. 시트 아래 글자는 희미하게 비친다.
준비: pip install pillow fonttools brotli / 실행: python scripts/make_icons.py
"""
import io
import os

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from PIL import Image, ImageChops, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'icons')
PAPER = (250, 250, 247, 255)
INK = (25, 32, 29, 255)
SHEET = (196, 53, 30, 255)
UNDER = (150, 34, 18, 255)
RULE = (214, 218, 211, 255)
RULE_UNDER = (180, 45, 24, 255)
S = 2048  # 크게 그린 뒤 줄여서 가장자리를 매끄럽게


def serif(size: int) -> ImageFont.FreeTypeFont:
    f = TTFont(os.path.join(ROOT, 'public', 'fonts', 'lexikon-serif.woff2'))
    f = instancer.instantiateVariableFont(f, {'wght': 700})
    f.flavor = None
    buf = io.BytesIO()
    f.save(buf)
    buf.seek(0)
    return ImageFont.truetype(buf, size)


def layer(bg, rule, ink, scale: float) -> Image.Image:
    """종이 한 장: 공책 줄 + 큰 글자"""
    im = Image.new('RGBA', (S, S), bg)
    d = ImageDraw.Draw(im)
    w = int(S * 0.011)
    base = int(S * (0.5 + 0.215 * scale))
    d.rectangle([0, base, S, base + w], fill=rule)
    font = serif(int(S * 0.80 * scale))
    box = d.textbbox((0, 0), 'a', font=font, anchor='ls')
    x = S / 2 - (box[0] + box[2]) / 2
    d.text((x, base), 'a', font=font, fill=ink, anchor='ls')
    return im


def art(scale: float, hole=(0.326, -0.339)) -> Image.Image:
    paper = layer(PAPER, RULE, INK, scale)
    under = layer(SHEET, RULE_UNDER, UNDER, scale)
    # 살짝 기울어진 시트의 왼쪽 가장자리
    mask = Image.new('L', (S, S), 0)
    d = ImageDraw.Draw(mask)
    top, bottom = S * 0.56, S * 0.46
    d.polygon([(top, 0), (S, 0), (S, S), (bottom, S)], fill=255)
    # 시트에 뚫린 구멍
    r = S * 0.042 * scale
    cx, cy = S * (0.5 + hole[0]), S * (0.5 + hole[1])
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=0)
    out = paper.copy()
    out.paste(under, (0, 0), mask)
    # 시트 가장자리에 얇은 그늘
    edge = ImageChops.subtract(ImageChops.offset(mask, -int(S * 0.012), 0), mask)
    shade = Image.new('RGBA', (S, S), (25, 32, 29, 34))
    out.paste(Image.alpha_composite(out, shade), (0, 0), edge)
    return out


def rounded(im: Image.Image, radius: float) -> Image.Image:
    m = Image.new('L', (S, S), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, S - 1, S - 1], radius=S * radius, fill=255)
    out = im.copy()
    out.putalpha(m)
    return out


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    full = art(1.28)
    safe = art(1.0, (0.18, -0.275))  # 기기가 둥글게 잘라도 글자가 남도록 여백을 둔 것
    jobs = [
        ('icon-192.png', rounded(full, 0.22), 192),
        ('icon-512.png', rounded(full, 0.22), 512),
        ('icon-maskable-192.png', safe, 192),
        ('icon-maskable-512.png', safe, 512),
        ('apple-touch-icon.png', safe.convert('RGB'), 180),
        ('favicon-48.png', rounded(full, 0.2), 48),
    ]
    for name, im, size in jobs:
        im.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, name), optimize=True)
        print(name, os.path.getsize(os.path.join(OUT, name)))


if __name__ == '__main__':
    main()

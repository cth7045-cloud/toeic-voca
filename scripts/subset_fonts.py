#!/usr/bin/env python3
"""앱에 넣을 글꼴을 줄여서 만든다 (결과: public/fonts/).

- 한글·숫자: Pretendard(OFL) → "Lexikon Sans"
  한글은 KS X 1001 완성형 2,350자 + 단어 데이터와 화면 문구에 실제로 쓰인 글자만 남긴다.
- 영어 표제어: Newsreader(OFL) → "Lexikon Serif" (큰 글자용 모양으로 고정)

OFL 글꼴은 고치면 원래 예약된 이름(Pretendard)을 쓸 수 없어서 이름을 바꾼다.
라이선스 원문은 public/fonts/ 에 함께 둔다.

준비: pip install fonttools brotli
      npm pack pretendard @fontsource-variable/newsreader  (받아서 압축 풀기)
실행: python scripts/subset_fonts.py --pretendard <PretendardVariable.ttf> \
          --newsreader <newsreader-latin-opsz-normal.woff2>
"""
import argparse
import glob
import os
import re

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'fonts')


def used_chars() -> set:
    text = ''
    for name in ('voca_words.json', 'voca_index.json'):
        with open(os.path.join(ROOT, 'public', 'data', name), encoding='utf-8') as f:
            text += f.read()
    for path in glob.glob(os.path.join(ROOT, 'src', '**', '*.ts*'), recursive=True):
        with open(path, encoding='utf-8') as f:
            text += f.read()
    return {c for c in text if ord(c) >= 32}


def ksx1001() -> set:
    out = set()
    for hi in range(0xB0, 0xC9):
        for lo in range(0xA1, 0xFF):
            try:
                out.add(bytes([hi, lo]).decode('euc-kr'))
            except UnicodeDecodeError:
                pass
    return out


def rename(font: TTFont, family: str) -> None:
    ps = family.replace(' ', '')
    for rec in font['name'].names:
        if rec.nameID in (1, 3, 4, 6, 16, 18, 21, 25):
            rec.string = ps if rec.nameID in (3, 6, 25) else family


def build(src: str, dst: str, family: str, chars: set, limits: dict, features) -> None:
    font = TTFont(src)
    # 교재에 쓰인 '∼'(U+223C)는 일반 물결표 모양으로 보여 준다
    for table in font['cmap'].tables:
        if table.isUnicode() and 0x7E in table.cmap and 0x223C not in table.cmap:
            table.cmap[0x223C] = table.cmap[0x7E]
    opts = subset.Options()
    opts.flavor = 'woff2'
    opts.layout_features = features
    opts.name_IDs = ['*']
    opts.notdef_outline = True
    opts.hinting = False
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=[ord(c) for c in chars])
    if 'gvar' in font:
        # 변형 정보가 없는 글리프(.notdef 등)는 빈 값으로 채워 둔다
        for g in font.getGlyphOrder():
            if g not in font['gvar'].variations:
                font['gvar'].variations[g] = []
    sub.subset(font)
    if limits:
        font = instancer.instantiateVariableFont(font, limits)
    rename(font, family)
    font.flavor = 'woff2'
    font.save(dst)
    print(f'{os.path.basename(dst)}: {os.path.getsize(dst) / 1024:.0f}KB, {len(font.getGlyphOrder())} glyphs')


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--pretendard', required=True)
    ap.add_argument('--newsreader', required=True)
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    ascii_chars = {chr(i) for i in range(32, 127)}
    latin = {chr(i) for i in range(0xA0, 0x180)} | set('–—‘’“”…•·′″‑')
    used = used_chars()
    build(
        a.pretendard,
        os.path.join(OUT, 'lexikon-sans.woff2'),
        'Lexikon Sans',
        used | ksx1001() | ascii_chars | latin,
        {'wght': (400, 800)},
        ['kern', 'tnum', 'case', 'ccmp', 'locl', 'mark', 'mkmk'],
    )
    serif_chars = ascii_chars | latin | {c for c in used if re.match(r'[ -ɏ]', c)}
    build(
        a.newsreader,
        os.path.join(OUT, 'lexikon-serif.woff2'),
        'Lexikon Serif',
        serif_chars,
        {'opsz': 30, 'wght': (500, 700)},
        ['kern', 'liga', 'ccmp', 'locl', 'mark', 'mkmk'],
    )


if __name__ == '__main__':
    main()

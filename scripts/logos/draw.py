#!/usr/bin/env python3
"""Draw a logo for every set that has no free one: all Japanese sets, and 28 English ones.

The official Japanese logos can't be had for free, so each set gets its title in big lettering with a small emblem.
scripts/japanese/sets.txt and scripts/logos/english.txt say what goes on each one:

    id | English name | date | title (/ starts a new line) | color of the letters | main color | emblem | look

The emblem is a name from emblems.py, or # and a few letters, like #151. The look is a name from STYLES below. Without
one, it goes by the age of the set. The letters are saved as shapes, so the logos look the same everywhere.

    pip install fonttools
    python scripts/logos/draw.py                 all of them, into logos/ja and logos/en
    python scripts/logos/draw.py --only M6 M6a   just these

The fonts are free to use (SIL Open Font License). They're downloaded to scripts/.cache the first time.
"""
import argparse
import io
import pathlib
import re
import urllib.request
from math import radians, sin, tan

from fontTools.pens.basePen import BasePen
from fontTools.pens.boundsPen import ControlBoundsPen
from fontTools.ttLib import TTFont

import emblems
from emblems import f

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
FONTS = {'dela': 'DelaGothicOne-Regular', 'rock': 'RocknRollOne-Regular', 'reggae': 'ReggaeOne-Regular', 'potta': 'PottaOne-Regular', 'pop': 'MochiyPopOne-Regular',
         'kaisei': 'KaiseiTokumin-ExtraBold', 'dot': 'DotGothic16-Regular', 'round': 'MPLUSRounded1c-Black'}
SMALL = set('のをにへとが')          # the little words between the big ones
W = 480


def mix(a, b, k):
    a, b = (tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) for c in (a, b))
    return '#' + ''.join(f'{round(x + (y - x) * k):02x}' for x, y in zip(a, b))


class Letters(BasePen):
    """Collects a glyph's outline, with every point moved by a function."""
    def __init__(self, glyphs, move): super().__init__(glyphs); self.move, self.out = move, []
    def _moveTo(self, p): self.out.append(('M', [self.move(p)]))
    def _lineTo(self, p): self.out.append(('L', [self.move(p)]))
    def _curveToOne(self, a, b, c): self.out.append(('C', [self.move(a), self.move(b), self.move(c)]))
    def _qCurveToOne(self, a, b): self.out.append(('Q', [self.move(a), self.move(b)]))
    def _closePath(self): self.out.append(('Z', []))


class Font:
    cache = {}
    def __init__(self, path):
        self.tt = TTFont(path); self.cmap = self.tt.getBestCmap(); self.glyphs = self.tt.getGlyphSet(); self.em = self.tt['head'].unitsPerEm
    @classmethod
    def get(cls, folder, name):
        if name not in cls.cache:
            path = pathlib.Path(folder) / f'{FONTS[name]}.ttf'
            if not path.exists():
                path.parent.mkdir(parents=True, exist_ok=True)
                family = FONTS[name].split('-')[0].lower()
                urllib.request.urlretrieve(f'https://raw.githubusercontent.com/google/fonts/main/ofl/{family}/{path.name}', path)
            cls.cache[name] = cls(path)
        return cls.cache[name]
    def line(self, text, track=0):
        """Each letter's place, for a line one unit tall."""
        x, out = 0, []
        for ch in text:
            g = self.glyphs[self.cmap[ord(ch)]]; k = .76 if ch in SMALL and len(text) > 2 else 1; w = g.width / self.em * k
            box = Box(g, self.glyphs, self.em)
            # Japanese letters sit in a square with air around them. Real logos close that up.
            left, right = box.x0 * k, w - box.x1 * k; trim = .05 if ord(ch) > 0x2000 else .02
            cutl, cutr = max(0, left - trim), max(0, right - trim)
            if ch == ' ': cutl = cutr = 0; w = .3
            out.append((g, x - cutl, k, box)); x += w - cutl - cutr + track
        return out, x - track


class Box:
    def __init__(self, g, glyphs, em):
        pen = ControlBoundsPen(glyphs); g.draw(pen); b = pen.bounds or (0, 0, 0, 0); self.x0, self.y0, self.x1, self.y1 = (v / em for v in b)


def path(segments):
    """A short way to write an outline: whole numbers, each from the last point."""
    out, at, start = [], (0, 0), (0, 0); r = lambda p: (round(p[0] * 2), round(p[1] * 2))
    last = ''
    for op, pts in segments:
        if op == 'Z': out.append('z'); at = start; last = 'z'; continue
        q = [r(p) for p in pts]
        if op == 'L' and q[0] == at: continue
        if op == 'M': start = q[0]
        nums = ''.join((' ' if i and v >= 0 else '') + str(v) for i, v in enumerate(v for p in q for v in (p[0] - at[0], p[1] - at[1])))
        cmd = op.lower(); out.append(((' ' if nums[0] != '-' else '') if cmd == last and cmd != 'm' else cmd) + nums); last = cmd; at = q[-1]
    return ''.join(out)


# How the lettering bends. u runs from -1 to 1 across the title, v is the height within the whole title (0 top, 1 bottom).
WARPS = {
    'flat': lambda x, y, u, v: (x, y),
    'arch': lambda x, y, u, v: (x, y + 26 * u * u - 6),
    'bulge': lambda x, y, u, v: (x, y + (v - .5) * 34 * (1 - u * u) - (v - .5) * 14),
    'grow': lambda x, y, u, v: (x, y + (v - .5) * 30 * u - u * 7),
    'fan': lambda x, y, u, v: (x + (v - .5) * -26 * u, y + 14 * u * u),
    'rise': lambda x, y, u, v: (x, y - 15 * u),
    'dip': lambda x, y, u, v: (x, y - 16 * u * u + 6),
    'wave': lambda x, y, u, v: (x, y - 9 * sin(u * 3.0)),
}


def title(fonts, lines, font, warp, skew, tall):
    """The outlines of each line, and where the title starts and ends."""
    face = Font.get(fonts, font); laid = [face.line(t) for t in lines]
    room = 436; most = 112 * tall if len(lines) == 1 else 84 * tall
    size = [min(most, room / (w * .76)) for _, w in laid]
    if len(size) == 2: size = [min(size[0], size[1] * 1.3), min(size[1], size[0] * 1.5)]
    gap = 5; tops, y = [], 0; heights = []
    for (line, w), s in zip(laid, size):
        top, low = max(b.y1 for _, _, _, b in line), min(min(b.y0 for _, _, _, b in line), 0.0); heights.append((top, low)); tops.append(y); y += (top - low) * s + gap
    total = y - gap; out = []
    for (line, w), s, y0, (top, low) in zip(laid, size, tops, heights):
        kx = min(1, room / (w * s)); wide = w * s * kx; segs = []
        for g, x, k, box in line:
            lift = (1 - k) * .1
            def move(p, x=x, k=k, lift=lift):
                px, py = p[0] / face.em * k + x, p[1] / face.em * k + lift
                X, Y = px * s * kx - wide / 2, y0 + (top - py) * s
                X += (total / 2 - Y) * tan(radians(skew)); u = X / (room / 2); return WARPS[warp](X, Y, u, Y / total)
            pen = Letters(face.glyphs, move); g.draw(pen); segs += pen.out
        out.append(segs)
    pts = [p for segs in out for _, ps in segs for p in ps]
    return out, min(p[1] for p in pts), max(p[1] for p in pts), min(p[0] for p in pts), max(p[0] for p in pts)


SCALE = {'wings': 1.2, 'wave': 1.12, 'cards': 1.06, 'mountain': 1.12, 'balance': .98, 'firewater': 1.05, 'infinity': 1.2, 'rainbow': 1.2, 'sword': 1.18, 'swords': 1.25, 'lance': 1.18, 'slash': 1.08, 'chain': 1.35, 'orbit': 1.15, 'fusion': 1.1, 'gem': 1.05, 'volcano': 1.1, 'sunrise': 1.12, 'island': 1.1, 'eye': 1.12, 'skyline': 1.08, 'forest': 1.08, 'beat': 1.05, 'jumbo': .82}
STYLES = {        # font, how it bends, slant, height
    'mega': ('dela', 'grow', 9, 1), 'sv': ('rock', 'bulge', 0, 1.06), 'swsh': ('dela', 'flat', 7, 1), 'sm': ('rock', 'arch', 0, 1.06), 'xy': ('reggae', 'grow', 6, 1.12), 'bw': ('reggae', 'flat', 8, 1.12),
    'legend': ('kaisei', 'arch', 0, 1.08), 'dp': ('dela', 'fan', 0, 1), 'pcg': ('potta', 'rise', 0, 1.1), 'adv': ('potta', 'grow', 4, 1.1), 'e': ('round', 'flat', 0, 1.06), 'neo': ('kaisei', 'dip', 0, 1.1), 'old': ('potta', 'arch', 0, 1.08), 'plain': ('dela', 'flat', 0, .94), 'kit': ('dela', 'flat', 8, .84),
    'web': ('dot', 'flat', 0, 1), 'pop': ('pop', 'arch', 0, 1), 'serif': ('kaisei', 'flat', 0, 1.1)}


def era(i):
    for pattern, name in ((r'M(\d|C|BG|F|-P)', 'mega'), (r'SV|WCS', 'sv'), (r'SM', 'sm'), (r'S(\d|I|-P)', 'swsh'), (r'XY|CP', 'xy'), (r'BW|DS|SC|EBB', 'bw'), (r'L', 'legend'), (r'DP|Pt', 'dp'), (r'PCG', 'pcg'), (r'ADV', 'adv'), (r'E\d', 'e'), (r'neo', 'neo'), (r'PMCG', 'old')):
        if re.match(pattern, i): return name
    return 'plain'


def draw(fonts, lines, ink, color, emblem, style):
    font, warp, skew, tall = style
    paint = {'main': color, 'light': mix(color, '#ffffff', .42), 'pale': mix(color, '#ffffff', .82), 'dark': mix(color, '#000000', .42), 'deep': mix(color, '#0b0709', .72), 'none': 'none'}
    words, y0, y1, x0, x1 = title(fonts, lines, font, warp, skew, tall)
    tall = y1 - y0; k = (.86 if tall < 118 else .98) * SCALE.get(emblem, 1); cx = W / 2
    show = 92 if tall < 118 else 78                                       # how much of the emblem stands clear of the title
    big = emblem.startswith('#')
    if big: show = 112 if tall < 118 else 104
    top = 12 + show; height = round(top + tall + 16); cy = 12 + 100 * k
    if cy + 100 * k + 10 > height and not big: cy = max(12 + 90 * k, height - 10 - 100 * k)
    defs, art = [], []
    # the emblem: a dark edge, then the shapes
    shapes = ''
    if big:                             # a number or a letter instead of a picture: 151, 25th, X
        k = 1; cy = 12; face = Font.get(fonts, 'dela'); digits = re.match(r'\d+|\w+', emblem[1:])[0]; rest = emblem[1 + len(digits):]; segs = []
        laid, w = face.line(digits, -.02); small, w2 = face.line(rest) if rest else ([], 0); hi = max(b.y1 for *_, b in laid); s = 124 / hi; total = w + w2 * .46
        for group, size, x0_, y0_ in ((laid, 1, 0, 0), (small, .46, w, hi * .54)):
            for g, x, kk, box in group:
                pen = Letters(face.glyphs, lambda q, x=x, size=size, x0_=x0_, y0_=y0_: ((q[0] / face.em * size + x * size + x0_ - total / 2) * s, (hi - y0_ - q[1] / face.em * size) * s)); g.draw(pen); segs += pen.out
        shapes += f'<path fill="url(#m)" transform="scale(.5)" d="{path(segs)}"/>'
    for d, p in [] if big else emblems.emblem(emblem):
        fill, _, stroke = p.partition('/'); color_, _, width = (stroke or p).partition(':'); c = lambda n: 'url(#e)' if n == 'main' else paint.get(n, n)
        if width: shapes += f'<path fill="none" stroke="{paint.get(color_, color_)}" stroke-width="{width}" stroke-linecap="round" d="{d}"/>'
        else: shapes += f'<path fill="{c(p)}" d="{d}"/>'
    outline = re.sub(r' stroke="[^"]*"', '', re.sub(r' fill="(?!none)[^"]*"', '', shapes)); outline = re.sub(r' stroke-width="([\d.]+)"', lambda m: f' stroke-width="{float(m[1]) + 16:g}"', outline)
    defs.append(f'<linearGradient id="e" x1="0" y1="0" x2="0" y2="1"><stop stop-color="{mix(color, "#ffffff", .22)}"/><stop offset="1" stop-color="{mix(color, "#000000", .2)}"/></linearGradient>')
    defs.append(f'<linearGradient id="m" x1="0" y1="0" x2="0" y2="1"><stop stop-color="{paint["pale"]}"/><stop offset=".5" stop-color="{paint["light"]}"/><stop offset=".5" stop-color="{color}"/><stop offset="1" stop-color="{paint["light"]}"/></linearGradient>')
    art.append(f'<g transform="translate({f(cx)} {f(cy)})scale({k:.3g})"><g stroke="{paint["deep"]}" stroke-width="{32 if big else 16}" stroke-linejoin="round" stroke-linecap="round" fill="{paint["deep"]}">{outline}</g>{shapes}</g>')
    # the title: a dark edge, a colored rim, a thin dark line, then the letters
    defs.append(f'<linearGradient id="r" gradientUnits="userSpaceOnUse" x1="0" y1="{f((y0) * 2)}" x2="0" y2="{f(y1 * 2)}"><stop stop-color="{paint["light"]}"/><stop offset="1" stop-color="{mix(color, "#000000", .12)}"/></linearGradient>')
    tops = []
    for i, segs in enumerate(words):
        ys = [p[1] for _, ps in segs for p in ps]; a, b = min(ys) * 2, max(ys) * 2
        defs.append(f'<path id="t{i}" d="{path(segs)}"/><linearGradient id="g{i}" gradientUnits="userSpaceOnUse" x1="0" y1="{f(a)}" x2="0" y2="{f(b)}"><stop stop-color="#fff"/><stop offset=".5" stop-color="{ink}"/><stop offset="1" stop-color="{mix(ink, color, .42)}"/></linearGradient>')
        tops.append(f'<use href="#t{i}" fill="url(#g{i})"/>')
    all_ = ''.join(f'<use href="#t{i}"/>' for i in range(len(words)))
    art.append(f'<g transform="translate({f(cx - (x0 + x1) / 2)} {f(top - y0)})scale(.5)" stroke-linejoin="round"><g fill="{paint["deep"]}" stroke="{paint["deep"]}" stroke-width="46">{all_}</g><g fill="url(#r)" stroke="url(#r)" stroke-width="32">{all_}</g><g fill="{paint["deep"]}" stroke="{paint["deep"]}" stroke-width="16">{all_}</g>{"".join(tops)}</g>')
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {height}" width="{W}" height="{height}"><defs>{"".join(defs)}</defs>{"".join(art)}</svg>\n'


def main():
    options = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    options.add_argument('--fonts', default=HERE.parent / '.cache' / 'fonts')
    options.add_argument('--only', nargs='*', help='IDs of the sets to draw')
    options = options.parse_args()
    for table, folder in ((HERE.parent / 'japanese' / 'sets.txt', ROOT / 'logos' / 'ja'), (HERE / 'english.txt', ROOT / 'logos' / 'en')):
        folder.mkdir(parents=True, exist_ok=True)
        count = 0
        for line in io.open(table, encoding='utf-8'):
            if line.startswith('#') or not line.strip():
                continue
            set_id, _, _, text, ink, color, emblem, *look = line.rstrip('\n').split('|')
            if options.only and set_id not in options.only:
                continue
            svg = draw(options.fonts, text.split('/'), ink, color, emblem, STYLES[look[0] if look else era(set_id)])
            (folder / f'{set_id}.svg').write_text(svg, encoding='utf-8', newline='\n')
            count += 1
        print(f'{count} logos in {folder.relative_to(ROOT).as_posix()}')


if __name__ == '__main__':
    main()

"""Simple emblems for the set logos. Each one is a list of (path, paint) drawn in a box from -100 to 100."""
from math import cos, sin, pi, hypot, tau

f = lambda n: f'{n:.1f}'.rstrip('0').rstrip('.').replace('-0.', '-.').lstrip() if abs(n) >= .05 else '0'
pt = lambda p: f'{f(p[0])} {f(p[1])}'
at = lambda a, r, x=0, y=0: (x + r * sin(a), y - r * cos(a))            # a clock hand: 0 is up


def poly(*points): return 'M' + 'L'.join(map(pt, points)) + 'Z'
def line(*points): return 'M' + 'L'.join(map(pt, points))
def disc(r, x=0, y=0, ry=None): ry = ry or r; return f'M{pt((x - r, y))}a{f(r)} {f(ry)} 0 1 0 {f(2 * r)} 0a{f(r)} {f(ry)} 0 1 0 {f(-2 * r)} 0Z'
def hole(r, x=0, y=0, ry=None): ry = ry or r; return f'M{pt((x - r, y))}a{f(r)} {f(ry)} 0 1 1 {f(2 * r)} 0a{f(r)} {f(ry)} 0 1 1 {f(-2 * r)} 0Z'
def ring(r, w, x=0, y=0): return disc(r, x, y) + hole(r - w, x, y)
def star(n, R, r, turn=0, x=0, y=0): return poly(*[at(turn + pi * i / n, r if i % 2 else R, x, y) for i in range(2 * n)])
def ngon(n, R, turn=0, x=0, y=0): return poly(*[at(turn + tau * i / n, R, x, y) for i in range(n)])


def smooth(points, closed=True):
    """A soft curve through every point."""
    n, out = len(points), 'M' + pt(points[0])
    for i in range(n if closed else n - 1):
        a, b, c, d = (points[(i + k) % n] if closed else points[max(0, min(n - 1, i + k))] for k in (-1, 0, 1, 2))
        out += 'C' + ' '.join(pt(p) for p in ((b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6), (c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6), c))
    return out + ('Z' if closed else '')


def twinkle(R, x=0, y=0, pinch=.16):
    """A four-pointed glint."""
    out = 'M' + pt((x, y - R))
    for i in range(1, 5):
        a = i * tau / 4; mid = at(a - tau / 8, R * pinch, x, y); out += f'Q{pt(mid)} {pt(at(a, R, x, y))}'
    return out + 'Z'


def crescent(R, r, dx, dy, x=0, y=0):
    d = hypot(dx, dy); a = (R * R - r * r + d * d) / (2 * d); k = (R * R - a * a) ** .5; ux, uy = dx / d, dy / d
    p, q = (x + a * ux - k * uy, y + a * uy + k * ux), (x + a * ux + k * uy, y + a * uy - k * ux)
    return f'M{pt(p)}A{f(R)} {f(R)} 0 1 1 {pt(q)}A{f(r)} {f(r)} 0 {1 if a < d else 0} 0 {pt(p)}Z'


def spin(points, a, x=0, y=0): return [(x + p[0] * cos(a) - p[1] * sin(a), y + p[0] * sin(a) + p[1] * cos(a)) for p in points]
def flip(points): return [(-p[0], p[1]) for p in points]
def shift(points, x, y, k=1): return [(p[0] * k + x, p[1] * k + y) for p in points]


FLAME = 'M2-100C20-64 64-46 64 12C64 66 36 98 0 98C-36 98-64 66-64 18C-64-10-50-26-42-50C-36-30-28-20-17-15C-26-46-16-80 2-100Z'
TONGUE = 'M4-34C10-6 36 8 36 44C36 74 18 90 0 90C-18 90-36 74-36 46C-36 28-26 18-20 4C-16 18-10 23-3 23C-8 4-6-16 4-34Z'
BOLT = [(30, -100), (-56, 14), (-10, 14), (-30, 100), (58, -24), (12, -24), (46, -100)]
SWORD = lambda a, x=0, y=0, k=1: [poly(*spin(shift(s, 0, 0, k), a, x, y)) for s in (
    [(0, -100), (15, -78), (13, 38), (-13, 38), (-15, -78)], [(0, -100), (15, -78), (13, 38), (0, 38)], [(-40, 36), (40, 36), (34, 54), (-34, 54)], [(-8, 54), (8, 54), (8, 88), (-8, 88)], [(0, 82), (13, 93), (0, 104), (-13, 93)])]
sword = lambda *o: list(zip(SWORD(*o), ('pale', 'light', 'main', 'dark', 'main')))


def slashes(n, gap, long=100):
    out = []
    for i in range(n):
        x = (i - (n - 1) / 2) * gap; k = 1 - abs(i - (n - 1) / 2) * .13; h = long * k
        out.append(f'M{pt((x + 40, -h))}Q{pt((x + 14, 6))} {pt((x - 42, h))}Q{pt((x - 26, -4))} {pt((x + 40, -h))}Z')
    return out


def feather(a, x=0, y=0, k=1):
    vane = shift([(0, -100), (22, -66), (28, -20), (20, 26), (24, 34), (12, 44), (13, 54), (2, 62), (-10, 54), (-16, 30), (-24, 24), (-24, -20), (-18, -66)], 0, 0, k)
    return [(smooth(spin(vane, a, x, y)), 'light'), (line(*spin(shift([(0, -70), (2, 20), (0, 100)], 0, 0, k), a, x, y)), 'dark:5')]


def wing(side):
    out = []
    for i, (x, y, k) in enumerate([(104, 18, .82), (108, -14, .95), (104, -48, 1), (88, -80, 1)]):
        q = [(8, 40 - i * 9), (x * .55, y + 34), (x, y), (x * .62, y + 2), (10, 2 - i * 9)]
        out.append((smooth(q if side > 0 else flip(q)), ('dark', 'main', 'light', 'pale')[i]))
    return out


def spiral(turns, R, start=6, a0=0, steps=16):
    n = int(turns * steps); return smooth([at(a0 + tau * i / steps, start + (R - start) * i / n) for i in range(n + 1)], False)


def leafy(a, x, y, k=1):
    q = spin(shift([(0, -92), (30, -50), (34, -4), (14, 40), (0, 56), (-14, 40), (-34, -4), (-30, -50)], 0, 0, k), a, x, y)
    return [(smooth(q), 'main'), (line(*spin(shift([(0, -80), (0, 96)], 0, 0, k), a, x, y)), 'pale:5'),
            *[(line(*spin(shift(s, 0, 0, k), a, x, y)), 'pale:3') for s in ([(-24, -34), (0, -12), (24, -34)], [(-26, -4), (0, 18), (26, -4)])]]


def gem(x=0, y=0, k=1):
    s = lambda *q: poly(*shift(q, x, y, k))
    return [(s((-58, -62), (58, -62), (98, -14), (0, 94), (-98, -14)), 'main'), (s((-58, -62), (0, -62), (-34, -14), (-98, -14)), 'light'), (s((0, -62), (34, -14), (-34, -14)), 'pale'),
            (s((58, -62), (98, -14), (34, -14), (0, -62)), 'main'), (s((-98, -14), (-34, -14), (0, 94)), 'main'), (s((-34, -14), (34, -14), (0, 94)), 'light'), (s((34, -14), (98, -14), (0, 94)), 'dark')]


def prism(x, y, w, h, a=0):
    s = lambda *q: poly(*spin(q, a, x, y))
    return [(s((0, -h), (w, -h + w * 1.3), (w, h - w), (0, h), (-w, h - w), (-w, -h + w * 1.3)), 'main'), (s((0, -h), (-w, -h + w * 1.3), (-w, h - w), (-w * .3, h - w * .4), (-w * .3, -h + w * 1.6)), 'light'),
            (s((0, -h), (-w * .3, -h + w * 1.6), (-w * .3, h - w * .4), (0, h), (w * .4, h - w * .5), (w * .4, -h + w * 1.6)), 'pale')]


def facets(n, R, r, turn=0, paints=('pale', 'main')):
    out = []
    for i in range(n):
        a = turn + tau * i / n; tip = at(a, R)
        out += [(poly((0, 0), at(a - pi / n, r), tip), paints[0]), (poly((0, 0), tip, at(a + pi / n, r)), paints[1])]
    return out


def card(a, x, y, k=1):
    r = [(-42, -60), (42, -60), (42, 60), (-42, 60)]; return poly(*spin(shift(r, 0, 0, k), a, x, y))


def cup():
    return [('M-54-72C-100-74-98-10-34-4', 'main:13'), ('M54-72C100-74 98-10 34-4', 'main:13'), ('M-56-88H56C58-22 40 14 12 22V52H40V78H-40V52H-12V22C-40 14-58-22-56-88Z', 'main'),
            ('M-40-88H-14C-16-30-8 4-2 20C-30 8-42-30-40-88Z', 'pale'), ('M-52 66H52V88H-52Z', 'dark')]


def emblem(name):
    e = EMBLEMS[name]; return e() if callable(e) else e


EMBLEMS = {
    'flame': [(FLAME, 'main'), (TONGUE, 'pale')],
    'bolt': [(poly(*BOLT), 'main'), (poly((30, -100), (-56, 14), (-28, 14), (46, -100)), 'pale')],
    'moon': [(crescent(92, 78, 40, -20), 'pale'), (twinkle(24, 44, -30), 'light'), (twinkle(14, 66, 14), 'light')],
    'sun': [(poly(*[at(tau * i / 32, 100 if i % 4 == 0 else 78 if i % 4 == 2 else 56) for i in range(32)]), 'main'), (disc(50), 'pale')],
    'burst': [(poly(*[at(tau * i / 32, (100, 54, 78, 50)[i % 4]) for i in range(32)]), 'main'), (poly(*[at(.2 + tau * i / 24, 52 if i % 2 else 28) for i in range(24)]), 'pale')],
    'star': lambda: facets(5, 100, 42),
    'sparkle': [(twinkle(100, -6, 6), 'pale'), (twinkle(40, 66, -60), 'light'), (twinkle(28, -72, -68), 'light'), (twinkle(24, 74, 62), 'light')],
    'eclipse': [(poly(*[at(tau * i / 48, 100 if i % 4 == 0 else 84 if i % 2 == 0 else 72) for i in range(48)]), 'main'), (disc(66), 'deep'), (crescent(66, 62, 10, 12), 'pale')],
    'gem': gem,
    'claw': lambda: [(s, p) for s, p in zip(slashes(3, 58), ('light', 'pale', 'light'))],
    'slash': lambda: [('M96-92Q20-14-98 90Q-10 44 96-92Z', 'pale'), ('M96-92Q46 0-98 90Q30 44 96-92Z', 'light'), (twinkle(30, -34, -46), 'light'), (twinkle(22, 44, 58), 'light')],
    'sword': lambda: sword(pi / 5, 0, 0, .98),
    'swords': lambda: sword(-pi / 4, 0, 0, .96) + sword(pi / 4, 0, 0, .96),
    'lance': lambda: [(poly(*spin([(0, -112), (17, 40), (-17, 40)], pi / 4)), 'pale'), (poly(*spin([(0, -112), (17, 40), (0, 40)], pi / 4)), 'light'), (poly(*spin([(-40, 58), (-20, 34), (20, 34), (40, 58)], pi / 4)), 'main'), (poly(*spin([(-8, 58), (8, 58), (8, 104), (-8, 104)], pi / 4)), 'dark'), (twinkle(30, -48, -44), 'light')],
    'wave': [('M-104 60C-72 50-64 4-30-32C4-66 62-72 92-30C74-44 44-42 38-18C34 4 58 18 82 2C74 38 34 50 6 26C18 58 62 70 104 50V92H-104Z', 'main'), ('M-88 62C-60 48-52 10-24-20C2-46 34-52 60-46C36-40 22-24 22-4C22 8 26 18 34 26C16 26 4 10 2-8C-14 20-40 54-88 62Z', 'pale'), (disc(7, 82, -56), 'pale'), (disc(5, 64, -76), 'pale')],
    'trophy': cup,
    'cyclone': lambda: [(smooth([at(a0 + .4 * i, 16 + 9 * i) for i in range(10)] + [at(a0 + .4 * i - .55 + .05 * i, 12 + 7.6 * i) for i in range(9, -1, -1)]), p) for a0, p in ((0, 'pale'), (tau / 3, 'light'), (2 * tau / 3, 'main'))] + [(disc(18), 'pale')],
    'mountain': [(poly((-104, 74), (-46, -44), (-14, 16), (28, -88), (104, 74)), 'main'), (poly((28, -88), (104, 74), (42, 74), (22, 6)), 'dark'), (poly((28, -88), (56, -28), (38, -36), (26, -16), (12, -34), (4, -28)), 'pale'), (poly((-46, -44), (-28, -10), (-42, -16), (-52, -2), (-64, -8)), 'pale')],
    'sunrise': [(poly(*[at(-pi / 2 + pi * i / 20, 100 if i % 4 == 2 else 62, 0, 34) for i in range(21)]), 'main'), ('M-52 34A52 52 0 0 1 52 34Z', 'pale'), ('M-100 50H100M-74 70H74M-44 90H44', 'light:9')],
    'eye': [('M-104 0Q0-108 104 0Q0 108-104 0Z', 'pale'), (disc(46), 'main'), ('M0-46Q24 0 0 46Q-24 0 0-46Z', 'deep'), (disc(9, -20, -20), 'pale')],
    'rocket': [('M-20 56L-58 92L-46 34ZM20 56L58 92L46 34Z', 'dark'), ('M-20 60Q0 126 20 60Z', 'pale'), ('M0-106C40-72 48-10 34 62H-34C-48-10-40-72 0-106Z', 'main'), ('M0-106C-40-72-48-10-34 62H-14C-24-10-20-72 0-106Z', 'light'), (disc(20, 0, -18), 'pale'), (disc(12, 0, -18), 'deep')],
    'crystal': lambda: prism(-52, 26, 22, 62, -.42) + prism(54, 22, 24, 66, .42) + prism(0, 0, 32, 100),
    'cards': lambda: [(card(-.36, -44, 10, 1.15), 'dark'), (card(.36, 44, 10, 1.15), 'main'), (card(0, 0, -4, 1.3), 'pale'), (ngon(4, 34, 0, 0, -4), 'main')],
    'crack': [(poly(*[at(tau * i / 14, 100 if i % 2 else 88) for i in range(14)]), 'main'), (poly((-14, -104), (10, -56), (-16, -24), (18, 10), (-8, 44), (14, 104), (34, 104), (10, 46), (42, 6), (6, -28), (30, -58), (4, -104)), 'pale'), (line((-16, -24), (-62, -40)), 'pale:6'), (line((42, 6), (80, -6)), 'pale:6'), (line((-8, 44), (-50, 62)), 'pale:6')],
    'portal': [(disc(100, 0, 0, 92), 'deep'), (spiral(3.1, 92, 4, 0, 14), 'light:13'), (disc(14), 'pale')],
    'orbit': [(disc(44), 'main'), (crescent(44, 42, 13, 11), 'pale'), ('M-94 38C-124 6 58-88 92-48C122-10-62 74-94 38', 'pale:8'), (disc(13, 92, -48), 'light'), (disc(10, -92, 38), 'light')],
    'shield': [('M0-98C34-76 64-72 88-72C92 6 62 66 0 100C-62 66-92 6-88-72C-64-72-34-76 0-98Z', 'light'), ('M0-74C28-58 50-54 70-53C70 6 46 50 0 78Z', 'dark'), ('M0-74C-28-58-50-54-70-53C-70 6-46 50 0 78Z', 'main'), (twinkle(34, 0, -4), 'pale')],
    'wings': lambda: wing(-1) + wing(1) + [(ngon(4, 26, 0, 0, 10), 'pale')],
    'meteor': [('M-34 34L92-104L20 4ZM-62 6L46-104L-20 -8ZM-8 62L104-40L30 34Z', 'light'), (disc(50, -40, 42), 'main'), (crescent(50, 46, 14, -12, -40, 42), 'pale'), (disc(9, -30, 56), 'dark'), (disc(6, -18, 32), 'dark')],
    'feather': lambda: feather(-.5, -22, 0, .98) + [(p, {'light': 'pale'}.get(c, c)) for p, c in feather(.5, 22, 0, .98)],
    'ring': [(ring(98, 24), 'main'), (ring(92, 6), 'pale'), (ngon(6, 24, 0, 0, -88), 'pale'), (ngon(6, 12, 0, 0, -88), 'dark'), (ring(40, 11, -30, 12), 'light'), (ring(26, 8, 40, 26), 'light')],
    'twin': lambda: [(star(5, 78, 33, -.2, -36, -8), 'main'), (star(5, 78, 33, .2, 40, 10), 'pale')],
    'island': [(disc(62, 34, -30), 'pale'), ('M-20 62Q-26-2-2-52L8-48Q-8 4-2 62Z', 'dark'), ('M2-54Q-30-96-76-66Q-38-70 2-54ZM2-54Q34-104 74-66Q36-74 2-54ZM2-54Q-50-60-66-14Q-40-46 2-54ZM2-54Q50-56 58-12Q36-46 2-54Z', 'main'), ('M-84 66Q0 34 84 66Z', 'light'), ('M-104 70Q-78 58-52 70T0 70T52 70T104 70V92H-104Z', 'main')],
    'heart': [('M0 92C-66 44-100 8-100-34C-100-86-32-104 0-52C32-104 100-86 100-34C100 8 66 44 0 92Z', 'main'), ('M-76-30C-76-60-46-72-26-54C-50-52-60-34-58-10C-68-14-76-20-76-30Z', 'pale')],
    'snow': lambda: [(''.join(line(at(a, 6), at(a, 98)) + line(at(a - .34, 82), at(a, 58), at(a + .34, 82)) + line(at(a - .42, 52), at(a, 32), at(a + .42, 52)) for a in [tau * i / 6 for i in range(6)]), 'pale:11'), (ngon(6, 16), 'main')],
    'beat': [(''.join(f'M{x} {-h}V{h}' for x, h in zip(range(-84, 85, 28), (30, 66, 44, 96, 58, 80, 34))), 'pale:15'), ],
    'note': [('M-36 66V-64L70-92V38', 'pale:13'), ('M-36-64L70-92V-62L-36-34Z', 'pale'), (disc(26, -58, 68, 20), 'light'), (disc(26, 48, 42, 20), 'light')],
    'galaxy': lambda: [(smooth([at(a0 + .34 * i, 12 + 8.6 * i, 0, 0) for i in range(11)] + [at(a0 + .34 * i - .1, 2 + 7.0 * i, 0, 0) for i in range(10, -1, -1)]), p) for a0, p in ((0, 'pale'), (pi, 'light'), (pi / 2, 'main'), (3 * pi / 2, 'main'))] + [(disc(20), 'pale'), (twinkle(20, -74, -62), 'pale'), (twinkle(16, 78, 66), 'pale')],
    'clock': [(ring(100, 15), 'light'), (disc(85), 'deep'), (''.join(line(at(tau * i / 12, 74), at(tau * i / 12, 60 if i % 3 else 52)) for i in range(12)), 'pale:6'), (line((0, 0), at(-.9, 40)), 'pale:11'), (line((0, 0), at(.55, 60)), 'pale:8'), (disc(9), 'light')],
    'pulse': [('M0 92C-66 44-100 8-100-34C-100-86-32-104 0-52C32-104 100-86 100-34C100 8 66 44 0 92Z', 'main'), ('M-112-4H-46L-28-44L-4 40L16-22L28-4H112', 'pale:10')],
    'volcano': [('M-30-30Q-60-104-34-96Q-14-86-8-60Q0-112 26-100Q48-88 20-52Q58-92 66-66Q68-46 30-30Z', 'pale'), (poly((-104, 90), (-34, -34), (34, -34), (104, 90)), 'main'), (poly((34, -34), (104, 90), (38, 90), (12, 0)), 'dark'), ('M-34-34H34L26 0L14-12L6 34L-8-6L-18 14L-26-10Z', 'pale')],
    'halo': lambda: [(ring(74, 13), 'pale')] + [(poly(at(a, 100), at(a + .1, 82), at(a, 56), at(a - .1, 82)), 'light' if i % 2 else 'main') for i, a in enumerate([tau * i / 12 for i in range(12)])],
    'target': [(ring(84, 14), 'main'), (ring(48, 11), 'light'), (disc(14), 'pale'), ('M0-106V-62M0 62V106M-106 0H-62M62 0H106', 'pale:12')],
    'firewater': [('M-40-96C-24-64 10-46 10 8C10 60-14 90-46 90C-80 90-104 60-104 18C-104-8-92-22-84-44C-78-28-72-18-62-14C-70-44-58-78-40-96Z', '#d8432c'), ('M-40-30C-34-6-14 8-14 42C-14 70-28 82-46 82C-64 82-78 68-78 44C-78 30-70 20-64 8C-60 18-56 24-48 24C-52 6-50-14-40-30Z', '#ffd9a0'), ('M52-92C82-44 104-14 104 24C104 62 82 88 52 88C22 88 0 62 0 24C0-14 22-44 52-92Z', '#2a7cc4'), ('M26 20C28 48 40 62 58 68C34 72 16 52 16 28C16 14 22 2 30-8C26 2 26 10 26 20Z', '#d5efff')],
    'scale': lambda: [('M0-100L88-58V20C88 58 46 86 0 102C-46 86-88 58-88 20V-58Z', 'deep')] + [(f'M{x - 21} {y - 14}H{x + 21}V{y}A21 21 0 0 1 {x - 21} {y}Z', ('pale', 'light', 'main')[(r + i) % 3]) for r, (y, xs) in enumerate(((-52, (-21, 21)), (-22, (-42, 0, 42)), (8, (-42, 0, 42)), (38, (-21, 21)), (66, (0,)))) for i, x in enumerate(xs)],
    'half': [(disc(96), 'pale'), ('M0-96A96 96 0 0 0 0 96Z', 'deep'), ('M0-44A44 44 0 0 1 0 44Z', 'deep'), ('M0-44A44 44 0 0 0 0 44Z', 'pale')],
    'ruins': [(poly((-100, -40), (0, -98), (100, -40)), 'light'), (poly((-62, -46), (0, -82), (62, -46)), 'dark'), ('M-90-34H90V-22H-90Z', 'main'), ('M-78-20H-52V58H-78ZM-13-20H13V58H-13ZM52-20H78V26L52 40Z', 'pale'), ('M-92 60H92V74H-92ZM-104 76H104V92H-104Z', 'main')],
    'shuriken': lambda: [(poly(*[p for i in range(4) for p in (at(tau * i / 4, 104), at(tau * i / 4 + .62, 34))]) + hole(13), 'main')] + [(poly(at(tau * i / 4, 104), at(tau * i / 4 + .62, 34), at(tau * i / 4 + .2, 15)), 'pale') for i in range(4)],
    'stellar': lambda: facets(8, 100, 50, pi / 8, ('light', 'main')) + facets(4, 104, 34, 0, ('pale', 'light')),
    'mask': [('M-58-52Q-104-64-92-104Q-62-92-30-72ZM58-52Q104-64 92-104Q62-92 30-72Z', 'pale'), ('M0-80C52-80 80-50 76 0C72 52 42 92 0 96C-42 92-72 52-76 0C-80-50-52-80 0-80Z', 'main'), ('M-58-16Q-34-44-10-8Q-36 4-58-16ZM58-16Q34-44 10-8Q36 4 58-16Z', 'pale'), ('M-40 44Q0 66 40 44Q34 78 0 78Q-34 78-40 44Z', 'pale'), ('M0-80L14-52L0-32L-14-52Z', 'light')],
    'balance': [('M-7-78H7V74H-7ZM-46 74H46V90H-46Z', 'light'), ('M-88-58Q0-80 88-58', 'pale:10'), (disc(13, 0, -80), 'pale'), ('M-86-54L-112 22M-86-54L-60 22M86-54L112 22M86-54L60 22', 'light:5'), ('M-120 22H-52A34 34 0 0 1-120 22ZM52 22H120A34 34 0 0 1 52 22Z', 'main')],
    'hex': lambda: [(ngon(6, 33, 0, 0, 0), 'pale')] + [(ngon(6, 33, 0, *at(pi / 6 + tau * i / 6, 61)), 'main' if i % 2 else 'light') for i in range(6)],
    'pin': [(disc(58, 0, 84, 15), 'dark'), ('M0 88C-20 46-62 16-62-36A62 62 0 0 1 62-36C62 16 20 46 0 88Z', 'main'), (disc(28, 0, -36), 'pale')],
    'fusion': [(disc(66, -34, 0), 'main'), (disc(66, 34, 0), 'light'), ('M0-56.600A66 66 0 0 1 0 56.600A66 66 0 0 1 0-56.600Z', 'pale'), (twinkle(30, 0, 0), 'main')],
    'skyline': [('M-104 90V10H-70V-30H-38V90ZM104 90V-4H72V-48H36V90Z', 'dark'), ('M-34 90V-62L0-104L34-62V90Z', 'main'), ('M-34 90V-62L0-104V90Z', 'light'), ('M-20-40H-8M-20-16H-8M-20 8H-8M-20 32H-8M-20 56H-8M10-40H22M10-16H22M10 8H22M10 32H22M10 56H22M-94 30H-80M-94 54H-80M-58-10H-46M-58 14H-46M-58 38H-46M50-26H62M50-2H62M50 22H62M50 46H62M82 20H94M82 44H94', 'pale:7')],
    'petals': lambda: [(smooth([at(a, 24), at(a - .32, 66), at(a, 100), at(a + .32, 66)]), ('pale', 'light', 'main', 'light')[i % 4]) for i, a in enumerate([tau * i / 8 for i in range(8)])] + [(disc(20), 'pale')],
    'ghost': [('M-18 96C-70 78-84 30-62-12C-44-46-6-54-8-104C44-78 78-34 72 18C68 60 40 84 10 98C30 74 36 48 24 28C16 14 0 10-4-8C-34 14-52 50-18 96Z', 'light'), ('M2 60C-10 44-6 26 6 14C8 32 20 40 14 60C12 70 6 70 2 60Z', 'pale')],
    'infinity': [('M0 0C-24-44-94-58-94 0S-24 44 0 0S94-58 94 0S24 44 0 0Z', 'main:30'), ('M0 0C-24-44-94-58-94 0S-24 44 0 0S94-58 94 0S24 44 0 0Z', 'pale:10')],
    'magnifier': [('M34 34L92 92', 'main:26'), (disc(68, -20, -20), 'light'), (disc(50, -20, -20), 'deep'), ('M-52-26A34 34 0 0 1-24-52', 'pale:9')],
    'flower': lambda: [(smooth([at(a, 14), at(a - .52, 62), at(a - .22, 100), at(a, 90), at(a + .22, 100), at(a + .52, 62)]), 'main' if i % 2 else 'light') for i, a in enumerate([tau * i / 5 for i in range(5)])] + [(star(5, 34, 14, pi / 5), 'pale')],
    'rainbow': [(f'M{-r} 30A{r} {r} 0 0 1 {r} 30', c + ':18') for r, c in ((112, '#d9584a'), (95, '#e8a04a'), (78, '#ecd06a'), (61, '#66b47c'), (44, '#5a9ad0'))],
    'crown': [('M-92-44L-46 6L0-78L46 6L92-44L74 66H-74Z', 'main'), ('M-92-44L-46 6L0-78V66H-74Z', 'light'), ('M-78 72H78V92H-78Z', 'pale'), (disc(11, -92, -50), 'pale'), (disc(13, 0, -88), 'pale'), (disc(11, 92, -50), 'pale'), (ngon(4, 18, 0, 0, 34), 'pale')],
    'gate': [('M-82 94V-14A82 86 0 0 1 82-14V94H50V-12A50 54 0 0 0-50-12V94Z', 'main'), ('M-50 94V-12A50 54 0 0 1 50-12V94Z', 'pale'), ('M-22 94L-50 94V-12A50 54 0 0 1-22-59ZM22 94L50 94V-12A50 54 0 0 0 22-59Z', 'light'), (disc(12, 0, -82), 'pale')],
    'spiral': [(spiral(3.2, 94, 4, 0, 16), 'main:19'), (spiral(3.2, 94, 4, 0, 16), 'pale:7')],
    'chain': [('M-74 28A30 30 0 0 1-32-14L-8-38A30 30 0 0 1 34 4L22 16', 'light:16'), ('M-22 4L-34 16', 'light:16'), ('M74-28A30 30 0 0 1 32 14L8 38A30 30 0 0 1-34-4L-22-16', 'main:16')],
    'hourglass': [('M-54-80C-54-30-12-14-10 0C-12 14-54 30-54 80H54C54 30 12 14 10 0C12-14 54-30 54-80Z', 'pale'), ('M-40-48C-32-26-8-14 0 0C8-14 32-26 40-48ZM0 34C-22 44-40 58-44 80H44C40 58 22 44 0 34Z', 'main'), ('M-72-98H72V-80H-72ZM-72 80H72V98H-72Z', 'light')],
    'ripple': [(''.join(disc(r, 0, 44, r * .4) for r in (100, 66, 32)), 'none/light:9'), ('M0-100C22-62 38-42 38-16A38 38 0 0 1-38-16C-38-42-22-62 0-100Z', 'main'), ('M-22-18C-22 0-10 8 2 10C-14 14-28 2-28-16C-28-26-22-36-16-46C-20-34-22-26-22-18Z', 'pale')],
    'tower': [('M-44-62A62 62 0 0 1 44-62M-70-84A98 98 0 0 1 70-84', 'light:9'), ('M-10-54H10L18-10H34V6H20L34 74H56V92H-56V74H-34L-20 6H-34V-10H-18Z', 'main'), ('M-10-54H0V92H-56V74H-34L-20 6H-34V-10H-18Z', 'light'), (disc(12, 0, -62), 'pale')],
    'forest': [('M-62-50L-26 20H-42L-16 66H-108L-82 20H-98ZM62-50L98 20H82L108 66H16L42 20H26Z', 'dark'), ('M0-104L40-36H22L58 26H34L70 78H-70L-34 26H-58L-22-36H-40Z', 'main'), ('M0-104L-40-36H-22L-58 26H-34L-70 78H0Z', 'light'), ('M-12 78H12V98H-12Z', 'pale')],
    'seal': [(ring(98, 14), 'main'), (ngon(4, 82), 'dark'), (ngon(4, 80, pi / 4), 'main'), (disc(40), 'pale'), (line((-6, -40), (8, -12), (-10, 8), (6, 40)), 'deep:7'), (''.join(disc(6, *at(tau * i / 8 + pi / 8, 78)) for i in range(8)), 'pale')],
    'compass': lambda: [(ring(92, 9), 'main')] + facets(4, 66, 22, pi / 4, ('light', 'main')) + facets(4, 106, 22, 0, ('pale', 'light')),
    'globe': [(disc(96), 'main'), ('M-96 0H96M-84-46H84M-84 46H84M0-96V96M0-96C-62-46-62 46 0 96M0-96C62-46 62 46 0 96', 'pale:6')],
    'medal': [('M-46 20L-66 100L-34 82L-12 98L-4 30ZM46 20L66 100L34 82L12 98L4 30Z', 'dark'), (ngon(8, 74, pi / 8, 0, -24), 'main'), (ngon(8, 56, pi / 8, 0, -24), 'light'), (star(5, 44, 19, 0, 0, -22), 'pale')],
    'fossil': lambda: [(disc(98), 'main'), (spiral(2.6, 84, 6, .4, 16), 'pale:13'), (''.join(line(at(a, 74), at(a, 98)) for a in [tau * i / 18 for i in range(18)]), 'dark:5')],
    'leaf': lambda: leafy(-.62, -34, 10, 1.02) + leafy(.62, 34, 10, 1.02) + leafy(0, 0, -4, 1.05),
    'promo': lambda: [(ring(100, 11), 'main'), (disc(86), 'deep')] + facets(5, 80, 33),
    'energy': lambda: [(disc(98), 'main'), (disc(80), 'deep'), (poly(*shift(BOLT, 0, 0, .66)), 'pale')],
    'deck': lambda: [(poly((-62, -78), (40, -98), (78, -76), (78, 74), (-24, 96), (-62, 74)), 'dark'), (poly((-62, -78), (-24, -58), (-24, 96), (-62, 74)), 'main'), (poly((-24, -58), (78, -76), (78, 74), (-24, 96)), 'light'), (star(5, 36, 15, -.1, 27, 8), 'pale')],
    'jumbo': lambda: [(card(0, 0, 0, 1.6), 'main'), (card(0, 0, 0, 1.36), 'pale'), ('M-30 30L30-30M-30 2V30H-2M30-2V-30H2', 'main:11')],
}

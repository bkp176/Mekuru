"""Reads the two card collections from GitHub that the card lists are made from.

TCGdex keeps one TypeScript file per card, the other collection one JSON file per card.
Both are only read as data. Nothing in them is ever run.
"""
import collections
import io
import json
import pathlib
import re
import unicodedata
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

from common import without_level

TOKEN = re.compile(r'''\s+|//[^\n]*|/\*.*?\*/|(?P<text>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(?P<number>-?\d+(?:\.\d+)?)|(?P<word>[A-Za-z_$][\w$.]*)|(?P<mark>[{}\[\]:,])|(?P<other>.)''', re.S)
ESCAPE = re.compile(r'\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|.)', re.S)
ENERGY = {'Colorless': 'C', 'Grass': 'G', 'Fire': 'F', 'Water': 'W', 'Lightning': 'L', 'Electric': 'L', 'Psychic': 'P', 'Fighting': 'O', 'Darkness': 'D', 'Metal': 'M', 'Fairy': 'Y', 'Dragon': 'N'}
STAGE = {'たね': 0, '1 進化': 1, '2 進化': 2, 'Basic': 0, 'Stage1': 1, 'Stage2': 2}

nf = lambda s: re.sub(r'\s+', ' ', unicodedata.normalize('NFKC', s or '')).strip()      # full-width and half-width letters become the same
only_digits = lambda s: re.sub(r'[^0-9]', '', str(s if s is not None else ''))


def read_text(path):
    return io.open(path, encoding='utf-8').read()


def table(path):
    """A text file with | between the columns. Lines that start with # are notes."""
    rows = {}
    for line in read_text(path).splitlines():
        if line.strip() and not line.startswith('#'):
            first, *rest = line.split('|')
            rows[first] = rest
    return rows


def unquote(s):
    swap = lambda m: chr(int(m[1][1:].strip('{}'), 16)) if m[1][0] == 'u' and len(m[1]) > 1 else {'n': '\n', 't': '\t', '\n': ''}.get(m[1], m[1])
    return ESCAPE.sub(swap, s[1:-1])


def typescript_object(source):
    """The first object in a TypeScript file, as a dictionary."""
    start = source.find('= {')
    if start < 0:
        return None
    tokens = [(m.lastgroup, m[0]) for m in TOKEN.finditer(source, start + 2) if m.lastgroup]
    at = 0

    def value():
        nonlocal at
        kind, text = tokens[at]
        at += 1
        if text == '{':
            out = {}
            while tokens[at][1] != '}':
                if tokens[at][1] == ',':
                    at += 1
                    continue
                key_kind, key = tokens[at]
                at += 1
                key = unquote(key) if key_kind == 'text' else key
                if tokens[at][1] == ':':
                    at += 1
                    out[key] = value()
                else:
                    out[key] = True
            at += 1
            return out
        if text == '[':
            out = []
            while tokens[at][1] != ']':
                if tokens[at][1] == ',':
                    at += 1
                    continue
                out.append(value())
            at += 1
            return out
        if kind == 'text':
            return unquote(text)
        if kind == 'number':
            return float(text) if '.' in text else int(text)
        return {'true': True, 'false': False, 'undefined': None, 'null': None}.get(text, text)
    return value()


def tcgdex_card(path):
    card = typescript_object(read_text(path))
    if not card:
        return None
    path = pathlib.Path(path)
    name = card.get('name') or {}
    versions = card.get('variants') or []
    if isinstance(versions, dict):                      # the older way to write them: { normal: true, reverse: false }
        versions = [{'type': kind} for kind, yes in versions.items() if yes is True]
    return {
        'folder': path.parent.name, 'series': path.parent.parent.name, 'no': path.stem, 'ja': name.get('ja'), 'en': without_level(name.get('en')),
        'cat': card.get('category'), 'rarity': card.get('rarity'), 'artist': card.get('illustrator'), 'dex': int(card['dexId'][0]) if card.get('dexId') else None,
        'hp': card.get('hp'), 'stage': STAGE.get(card.get('stage')), 'retreat': card.get('retreat'),
        'attacks': [[len(a.get('cost') or []), only_digits(a.get('damage'))] for a in card.get('attacks') or []],
        'attack_names': [(a.get('name') or {}).get('en') for a in card.get('attacks') or []],
        'versions': [{k: v[k] for k in ('type', 'foil', 'stamp', 'subtype', 'size') if v.get(k)} for v in versions if isinstance(v, dict)],
    }


def tcgdex_cards(root, language_folder):
    """Every real card in TCGdex's 'data' (Western) or 'data-asia' folder."""
    paths = [str(p) for p in (pathlib.Path(root) / language_folder).glob('*/*/*.ts') if 'Pocket' not in str(p)]       # Pocket is the phone game
    with ProcessPoolExecutor() as pool:
        return [card for card in pool.map(tcgdex_card, paths, chunksize=150) if card]


def tcgdex_sets(root, language_folder):
    """'Base/Base Set' -> the set's own file as a dictionary. In the Asian folder the file name is the set's ID."""
    out = {}
    for path in (pathlib.Path(root) / language_folder).glob('*/*.ts'):
        if 'Pocket' not in str(path):
            out[f'{path.parent.name}/{path.stem}'] = typescript_object(read_text(path)) or {}
    return out


def ptcg_card(path):
    card = json.loads(read_text(path))
    damage = lambda a: str((a.get('damage') or {}).get('amount') or '') + ((a.get('damage') or {}).get('suffix') or '')
    kind = card.get('card_type') or ''
    return {
        'folder': pathlib.Path(path).parent.name, 'id': card.get('jp_id') or 0, 'no': (card.get('number') or '').strip(), 'ja': card.get('name'),
        'cat': 'Pokemon' if kind == 'Pokémon' else 'Energy' if 'エネルギー' in kind else 'Trainer', 'rarity': card.get('rarity'), 'artist': ' & '.join(card.get('author') or []) or None,
        'dex': card.get('pokedex_number'), 'hp': card.get('hp'), 'stage': STAGE.get(card.get('stage')), 'retreat': card.get('retreat'),
        'attacks': [[len(a.get('cost') or []), only_digits(damage(a))] for a in card.get('attacks') or []],
        'came_in': [s['name'] for s in card.get('sources') or []],
    }


def ptcg_cards(root):
    """folder -> its cards, oldest first"""
    paths = [str(p) for p in (pathlib.Path(root) / 'data_jp').glob('*/*.json')]
    with ThreadPoolExecutor(8) as pool:
        cards = list(pool.map(ptcg_card, paths, chunksize=200))
    out = collections.defaultdict(list)
    for card in sorted(cards, key=lambda c: c['id']):
        out[card['folder']].append(card)
    return out

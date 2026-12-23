"""What both build scripts need: asking TCGdex, downloading the collections, and writing a card list in little space."""
import datetime
import http.client
import json
import pathlib
import re
import subprocess
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
JS = ROOT / 'js'
CACHE = HERE / '.cache'
TCGDEX = 'https://api.tcgdex.net/v2'
COLLECTIONS = {
    'tcgdex': ('https://github.com/tcgdex/cards-database.git', ['data', 'data-asia']),
    'ptcgdb': ('https://github.com/type-null/PTCG-database.git', ['data_jp']),
}


# ---------- getting the data ----------
def ask(path):
    for _ in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(TCGDEX + path, headers={'User-Agent': 'Mozilla/5.0 (card list)'}), timeout=30) as answer:
                return json.loads(answer.read())
        except (OSError, http.client.HTTPException) as error:         # including an answer that stopped halfway
            problem = error
    raise problem


# ---------- corrections made by hand ----------
def overrides(language):
    """overrides.json: set ID -> what to change. The top of that file says how it works."""
    return json.loads((HERE / 'overrides.json').read_text(encoding='utf-8'))[language]


def correct(set_id, rows, fixes, name='name'):
    """Puts the corrections for one set into its cards, in place, and adds the ones the source doesn't have.
    rows need a no: their number in the source, which is also in their ID. Returns the added cards the source has by now."""
    fix, there = fixes.get(set_id, {}), {row['no'] for row in rows}
    for no in fix.get('cards', {}):
        if no not in there:
            raise SystemExit(f'scripts/overrides.json corrects {set_id}-{no}, but there is no such card.')
    for row in rows:
        one = fix.get('cards', {}).get(row['no'], {})
        row['rarity'] = one.get('rarity') or fix.get('rarity') or row['rarity']
        row[name] = one.get('name') or row[name]
    new = [card for card in fix.get('add', []) if card['number'] not in there]
    empty = {'en': None, 'picture': False, 'versions': '', 'cat': None, 'artist': None, 'dex': None, 'hp': None, 'stage': None, 'retreat': None, 'attacks': []}
    rows += [{**empty, 'no': card['number'], name: card['name'], 'rarity': card.get('rarity', ''), 'added': True} for card in new]
    return [f"{set_id}-{card['number']}" for card in fix.get('add', []) if card['number'] in there]


def natural(text):
    """Puts 2 before 10, and numbers with letters in front, like TG01, after plain ones."""
    letters, digits, rest = re.fullmatch(r'(\D*)(\d*)(.*)', urllib.parse.unquote(text)).groups()
    return (letters != '', not letters.isalpha(), letters, int(digits or 0), rest)


def place(no, fix):
    """What to sort a set's cards by, before their number. A number is only text, so overrides.json can give a card a place
    of its own: after the numbered cards, and before the ones with letters."""
    order = fix.get('cards', {}).get(no, {}).get('order')
    return (1, order) if order is not None else (0 if no[:1].isdigit() else 2, 0)


def alternates(numbers):
    """The ones like 101a, when there's a 101 too. Those are reprints from later on, with a yellow A next to the number."""
    return [n for n in numbers if re.fullmatch(r'[A-Z]*\d+[a-z]', n) and n[:-1] in numbers]


def parts_of(s, sets, fix):
    """The cards from other sets that belong to this one: what overrides.json says, or else the smaller sets that come
    inside it, like a Trainer Gallery or a Shiny Vault. sets: set ID -> { name, numbers, total }"""
    if 'parts' not in fix:
        inside = [i for i, x in sets.items() if re.search(r'(gallery|vault|collection)$', x['name'], re.I)
                  and (x['name'].startswith(sets[s]['name'] + ' ') and i[:2] == s[:2] or i.startswith(s + '-'))]
        return [{'kind': 'subset', 'name': sets[i]['name'].removeprefix(sets[s]['name'] + ' '), 'set': i, 'n': len(sets[i]['numbers'])} for i in inside]
    out = []
    for part in fix['parts']:
        numbers, chosen = sets[part['set']]['numbers'], None
        if 'cards' in part:
            first, last = map(int, part['cards'].split('-'))
            chosen = [n for n in numbers if n.isdigit() and first <= int(n) <= last]
        out.append({'kind': part['kind'], 'name': part['name'], 'set': part['set'], **({'cards': chosen} if chosen else {}), 'n': len(chosen or numbers)})
    return out


def set_extras(s, sets, fix):
    """What js/sets.js and js/sets-ja.js say about a set on top of the usual:
        parts       cards from other sets that belong to it
        alternates  numbers of the reprints from later on. They don't count toward completing it, and neither do promos.
        printed     numbers that are different on the card itself
        size        how many cards complete it, when that isn't the source's total"""
    numbers, parts = sets[s]['numbers'], parts_of(s, sets, fix)
    size = len(numbers) - len(alternates(numbers)) + sum(part['n'] for part in parts if part['kind'] != 'promo')
    extras = {'parts': parts, 'alternates': alternates(numbers), 'printed': {no: one['number'] for no, one in fix.get('cards', {}).items() if 'number' in one},
              'size': size if size != sets[s]['total'] else None}
    return {k: v for k, v in extras.items() if v}


def read_list(language):
    """The lists these scripts made, the way js/cards.js reads them: (sets, set ID -> [(number, name, rarity)])"""
    end = {'en': ('sets.js', 'cards-en.js'), 'ja': ('sets-ja.js', 'cards-ja.js')}[language]
    sets, data = (json.loads((JS / file).read_text(encoding='utf-8').split(' = ', 1)[1].rstrip().rstrip(';')) for file in end)
    names, out = data['names'].split('\n'), {}
    for set_id, line in data['sets'].items():
        out[set_id], last = [], ''
        for card in line.split(';') if line else []:
            number, name, rarity, *_ = card.split(',')
            last = number or next_number(last)
            out[set_id].append((last, names[int(name, 36)], data['rarities'][int(rarity, 36)]))
    return sets, out


def without_level(name):
    """'Beedrill G LV. 56' -> 'Beedrill G'. TCGdex writes the level behind the name of a few old cards."""
    return re.sub(r'\s+LV\. ?\d+$', '', name) if name else name


def every_card(language):
    """TCGdex's whole card list. In one piece it's so big that it sometimes stops halfway."""
    size, cards = 1500, {}
    page = lambda n: ask(f'/{language}/cards?pagination:page={n}&pagination:itemsPerPage={size}')
    with ThreadPoolExecutor(8) as pool:
        for first in range(1, 100, 8):
            pages = list(pool.map(page, range(first, first + 8)))
            cards.update((card['id'], card) for found in pages for card in found)
            if any(len(found) < size for found in pages):
                return list(cards.values())


def download(names, cache):
    """Collections from GitHub. The first time all of it, after that only what changed."""
    cache.mkdir(exist_ok=True)
    for name in names:
        address, parts = COLLECTIONS[name]
        folder = cache / name
        git = ['git', '-C', str(folder)]
        if folder.exists():
            subprocess.run([*git, 'fetch', '--quiet', '--depth', '1', 'origin', 'HEAD'], check=True)
            subprocess.run([*git, 'reset', '--quiet', '--hard', 'FETCH_HEAD'], check=True)
        else:
            subprocess.run(['git', 'clone', '--quiet', '--depth', '1', '--filter=blob:none', '--sparse', address, str(folder)], check=True)
            subprocess.run([*git, 'sparse-checkout', 'set', *parts], check=True)


# ---------- writing it down ----------
compact = lambda data: json.dumps(data, ensure_ascii=False, separators=(',', ':'))


def base36(n):
    digits = '0123456789abcdefghijklmnopqrstuvwxyz'
    out = ''
    while True:
        n, rest = divmod(n, 36)
        out = digits[rest] + out
        if not n:
            return out


def next_number(number):
    """9 -> 10, 099 -> 100, TG09 -> TG10"""
    m = re.fullmatch(r'(\D*)(\d+)', number)
    return m and m[1] + str(int(m[2]) + 1).zfill(len(m[2]))


def version_words(card):
    """'normal;reverse;reverse|pokeball': kind, foil, stamps, what else is different, and size. js/versions.js reads it."""
    word = lambda s: s.strip().lower().replace(' ', '-')
    text = lambda v: '|'.join((v.get('type') or 'normal', word(v.get('foil') or ''), '+'.join(map(word, v.get('stamp') or [])), word(v.get('subtype') or ''), v['size'] if v.get('size') not in (None, 'standard') else '')).rstrip('|')
    return ';'.join(dict.fromkeys(map(text, card['versions'])))


def folders(links, language, known):
    """set ID -> its folder on TCGdex's picture server. Stops if a picture link isn't put together the usual way."""
    for (set_id, no), link in links.items():
        found = re.fullmatch(rf'https://assets\.tcgdex\.net/{language}/([^/]+)/{re.escape(set_id)}/{re.escape(no)}', link)
        if not found or known.setdefault(set_id, found[1]) != found[1]:
            raise SystemExit(f'The picture link of {set_id}-{no} looks different from the others: {link}')
    return known


def save_cards(file, script, about, variable, sets, where):
    """sets: set ID -> rows with no, name, rarity, versions, own (it has a picture) and, for an English reprint without one,
    twin (the card it was first printed as, whose picture stands in).
    One line of text per set. js/cards.js reads it, and says there how."""
    names, rarities, versions, lines = {}, {'': 0}, {'': 0}, {}
    place = lambda table, value: base36(table.setdefault(value, len(table)))
    for set_id, rows in sets.items():
        cards, last_set, last_number = [], '', ''
        for row in rows:
            picture = '=' if row['own'] else ''
            if not row['own'] and row.get('twin'):
                other_set, other_number = row['twin']
                picture = ('' if other_set == last_set else other_set) + ':' + other_number
                last_set = other_set
            number = '' if row['no'] == next_number(last_number) else row['no']
            last_number = row['no']
            cards.append(','.join((number, place(names, row['name']), place(rarities, row['rarity']), picture, place(versions, row['versions']))))
        lines[set_id] = ';'.join(cards)
    save(file, script, about, variable, '{\n"folders":' + compact(dict(sorted(where.items()))) + ',\n"rarities":' + compact(list(rarities)) + ',\n"versions":' + compact(list(versions))
         + ',\n"names":' + compact('\n'.join(names)) + ',\n"sets":{\n' + ',\n'.join(f'{compact(s)}:{compact(line)}' for s, line in lines.items()) + '\n}}')


def save(file, script, about, variable, data):
    (JS / file).write_text(f'// Made by scripts/{script} on {datetime.date.today().isoformat()}. Don’t edit it by hand: run the script again.\n'
                           f'// {about}\nwindow.{variable} = {data};\n', encoding='utf-8', newline='\n')

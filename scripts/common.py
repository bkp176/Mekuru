"""What both build scripts need: asking TCGdex, downloading the collections, and writing a card list in little space."""
import datetime
import http.client
import json
import pathlib
import re
import subprocess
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
    """sets: set ID -> rows with no, name, rarity, versions, own (it has a picture) and twin (the card whose picture stands in).
    One line of text per set. js/cards.js reads it, and says there how."""
    names, rarities, versions, lines = {}, {'': 0}, {'': 0}, {}
    place = lambda table, value: base36(table.setdefault(value, len(table)))
    for set_id, rows in sets.items():
        cards, last_set, last_number = [], '', ''
        for row in rows:
            picture = '=' if row['own'] else ''
            if not row['own'] and row['twin']:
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

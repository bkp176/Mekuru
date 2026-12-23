#!/usr/bin/env python3
"""Make the list of Japanese sets and cards: js/sets-ja.js and js/cards-ja.js.

TCGdex knows many Japanese sets, but not all of them, has no English names for them, and has a picture for
only one card in five. So this puts two collections from GitHub together, both free to use (MIT license):

    tcgdex/cards-database       most sets, and which versions of a card were printed
    type-null/PTCG-database     the sets TCGdex lacks, mostly from 2006 to 2019

Then it gives every card its English name, and finds the English card with the same picture for the ones
without a picture of their own.

Run it again when a new set comes out:

    python scripts/build_english.py
    python scripts/build_japanese.py

Needs Python 3.9 or newer and git, nothing else. The first time it downloads about 300 MB into scripts/.cache,
after that only what changed. Takes one to three minutes.

What to do by hand for a new set: add a line to scripts/japanese/sets.txt (its English name and how its logo looks)
and run scripts/logos/draw.py. If there are Trainers without an English name, the last lines this prints say which.
Put those in scripts/japanese/trainers.txt and run this again. Wrong or missing cards go in scripts/overrides.json, and
scripts/check_sets.py shows what's still missing.
"""
import argparse
import collections
import json
import pathlib
import re
from concurrent.futures import ThreadPoolExecutor

import sources
from common import CACHE, HERE, JS, ROOT, ask, compact, correct, download, every_card, folders, overrides, place, save, save_cards, set_extras
from japanese import merge, names
from japanese.pictures import Matcher
from links import dead_links

SCRIPT = 'build_japanese.py'


def pictures_js():
    """What scripts/build_english.py found: English card ID -> picture link"""
    return json.loads(re.search(r'\{.*\}', (JS / 'pictures.js').read_text(encoding='utf-8'), re.S)[0])


def main():
    options = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    options.add_argument('--cache', type=pathlib.Path, default=CACHE, help='where the two collections are kept')
    options.add_argument('--offline', action='store_true', help='use the collections as they are, without looking for changes')
    options = options.parse_args()

    if not options.offline:
        print('Downloading the two collections...')
        download(['tcgdex', 'ptcgdb'], options.cache)
    root = options.cache / 'tcgdex'

    print('Reading them, and TCGdex’s lists of pictures...')
    asking = ThreadPoolExecutor(3)
    english_list, japanese_list, service = asking.submit(every_card, 'en'), asking.submit(every_card, 'ja'), {s['id']: s for s in ask('/ja/sets')}
    own = {(c['id'].removesuffix('-' + c['localId']), c['localId']): c['image'] for c in japanese_list.result() if c.get('image')}
    dead = dead_links([f'{link}/low.webp' for link in own.values()])
    own = {key: link for key, link in own.items() if f'{link}/low.webp' not in dead}
    sets = merge.merge(sources.tcgdex_cards(root, 'data-asia'), ptcg := sources.ptcg_cards(options.cache / 'ptcgdb'), service, own)
    fixes, known = overrides('ja'), []
    for s in [s for s in sets if 'hide' in fixes.get(s, {})]:
        del sets[s]
    for s in sets:
        known += correct(s, sets[s], fixes, 'ja')
        if s in fixes:
            sets[s].sort(key=lambda row: place(row['no'], fixes[s]))

    by_hand = sources.table(HERE / 'japanese' / 'sets.txt')
    files = {data['id']: data for data in sources.tcgdex_sets(root, 'data-asia').values() if data.get('id')}
    released = lambda s: day if isinstance(day := files.get(s, {}).get('releaseDate'), str) else (day or {}).get('ja')
    dates = {s: by_hand[s][1] if s in by_hand else released(s) for s in sets}
    printed = {s: merge.MORE_SETS[s][1] if s in merge.MORE_SETS else (service[s].get('cardCount') or {}).get('official') or None for s in sets}

    print('Looking for the same pictures on English cards...')
    fill_ins = pictures_js()
    english_links = {c['id']: c['image'] for c in english_list.result() if c.get('image')}
    set_info = {key: (data['id'], day if isinstance(day := data.get('releaseDate'), str) else (day or {}).get('en')) for key, data in sources.tcgdex_sets(root, 'data').items() if data.get('id')}
    matches = Matcher(sources.tcgdex_cards(root, 'data'), set_info, {**english_links, **fill_ins}).match_all(sets, dates, printed)
    stand_ins = {s: {no: m['id'] for no, m in found.items() if m['use']} for s, found in matches.items()}

    # js/cards.js puts picture links together itself: https://assets.tcgdex.net/en/<folder>/<set>/<number>
    where = folders(own, 'ja', {})
    folders({tuple(i.rsplit('-', 1)): english_links[i] for found in stand_ins.values() for i in found.values() if i not in fill_ins}, 'en', where)

    line_of = {s: n for n, s in enumerate(by_hand)}
    newest_first = sorted(sets, key=lambda s: (-int((dates[s] or '0').replace('-', '')), line_of.get(s, -1)))
    total = {s: len(sets[s]) or service[s]['cardCount']['total'] for s in sets}
    lists, rows = {s: {'name': by_hand[s][0] if s in by_hand else s, 'numbers': [row['no'] for row in sets[s]], 'total': total[s]} for s in newest_first}, []
    for s in newest_first:
        ja = merge.MORE_SETS[s][0] if s in merge.MORE_SETS else merge.RENAMED.get(s, service[s]['name'])
        logo = f'logos/ja/{s}.svg'
        rows.append(compact({'id': s, 'name': by_hand[s][0] if s in by_hand else ja, 'ja': ja, **({'logo': logo} if (ROOT / logo).exists() else {}), 'date': dates[s], 'cardCount': {'official': printed[s], 'total': total[s]}, **set_extras(s, lists, fixes.get(s, {}))}))
    rows += [compact({'id': s, 'hidden': True}) for s, fix in fixes.items() if 'hide' in fix]
    save('sets-ja.js', SCRIPT, 'Japanese sets, newest first', 'SETS_JA', '[\n' + ',\n'.join(rows) + '\n]')
    line = lambda s, row: {**row, 'name': f"{names.tidy(row['ja'])}|{row['en'] or ''}", 'own': row['picture'], 'twin': (stand_ins[s].get(row['no']) or '').rsplit('-', 1) if stand_ins[s].get(row['no']) else None}
    save_cards('cards-ja.js', SCRIPT, 'Every card in the Japanese sets. js/cards.js reads it, when it’s needed.', 'CARDS_JA', {s: [line(s, row) for row in sets[s]] for s in newest_first}, where)

    cards = [(s, row) for s, found in sets.items() for row in found]
    own_picture = sum(row['picture'] for _, row in cards)
    borrowed = sum(not row['picture'] and row['no'] in stand_ins[s] for s, row in cards)
    print(f'\n{len(sets)} sets, {len(cards):,} cards')
    print(f'Own picture:             {own_picture:,}' + (f' ({len(dead)} dead links left out)' if dead else ''))
    print(f'Picture of the English:  {borrowed:,}')
    print(f'No picture:              {len(cards) - own_picture - borrowed:,}')
    print('Sets without cards:      ' + (', '.join(s for s in newest_first if not sets[s]) or 'none'))
    if known:
        print('\nThe collections have these by now, so take them out of "add" in scripts/overrides.json: ' + ', '.join(known))
    new = [s for s in newest_first if s not in by_hand]
    if new:
        print('\nNot in scripts/japanese/sets.txt yet:\n  ' + '\n  '.join(f"{s}  {service[s]['name']}  {dates[s]}" for s in new))
    nameless = collections.Counter(row['ja'] for _, row in cards if not row['en'])
    if nameless:
        print('\nNo English name yet, for scripts/japanese/trainers.txt:\n  ' + '\n  '.join(nameless))
    used = {f for s in sets for f in merge.FOLDERS.get(s, [s])}
    unused = {f: len(c) for f, c in ptcg.items() if f not in used and len(c) > 20}
    if unused:
        print('\nBig folders in PTCG-database that aren’t used:\n  ' + ', '.join(f'{f} ({n})' for f, n in sorted(unused.items())))
    return sets, matches


if __name__ == '__main__':
    main()

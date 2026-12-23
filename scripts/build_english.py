#!/usr/bin/env python3
"""Make the lists of English sets and cards, and find the pictures and logos TCGdex doesn't have.

It writes three files the site uses:

    js/sets.js        every set, with its logo
    js/cards-en.js    every card: name, number, rarity, and which versions of it were printed
    js/pictures.js    card ID -> picture link, for cards TCGdex has no picture of

TCGdex is missing pictures for about 7% of English cards, and a few of its picture links don't work, like the ones of
the RGB Rare Mews. Many of those cards are in the PokemonTCG/pokemon-tcg-data repo on GitHub, so this matches the two
card by card. Some of the rest are reprints, like the ones in trainer kits, so js/cards-en.js says which other card has
the same art.

A set's logo is the drawn one in logos/en if there is one (see scripts/logos/draw.py), or else TCGdex's, or else the
one from pokemon-tcg-data.

What TCGdex has wrong or doesn't have at all is in scripts/overrides.json. That's written by hand, and used every time.
To see what's still missing, run scripts/check_sets.py afterwards.

Run it again now and then, for example when a new set comes out:

    python scripts/build_english.py

Needs Python 3.9 or newer and git, nothing else. The first time it downloads about 300 MB into scripts/.cache, after
that only what changed. Takes about two minutes, because it tries every picture link.
"""
import argparse
import collections
import datetime
import http.client
import json
import pathlib
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import sources
from common import CACHE, ROOT, ask, correct, download, folders, natural, overrides, place, save, save_cards, set_extras, version_words, without_level
from links import dead_links

SCRIPT = 'build_english.py'
GITHUB = 'https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master'

# TCG Pocket, the phone game, is in the same list. Those aren't real cards. Same check as js/api.js.
DIGITAL = re.compile(r'([A-Z]\d+[a-z]?|P-[A-Z])')
# Sets whose ID and name are both different on GitHub. The rest are worked out in github_set().
SAME_SET = {'30th-c': 'me55c', 'exu': 'ex10', 'sv10.5b': 'zsv10pt5', 'sv10.5w': 'rsv10pt5'}
# These reprints are numbered differently in the two places, so only the name can match them.
BY_NAME = {'cel25cc', '30th-c'}
# Sets without a logo that belong to one that has one: promos, basic energy and McDonald's
SAME_LOGO = {'mep': 'svp', 'mee': 'me01', 'sve': 'sv01', '2023sv': '2021swsh', '2024sv': '2021swsh'}
# One picture host never says a picture is missing. It sends the back of a card, so this shows what that looks like.
NO_SUCH_CARD = 'https://images.scrydex.com/pokemon/no-such-card/small'
# A connection that failed or was cut off halfway.
BROKEN = (OSError, http.client.HTTPException)


def fetch(url, method='GET'):
    request = urllib.request.Request(url, method=method, headers={'User-Agent': 'Mozilla/5.0 (card picture check)'})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=40) as answer:
                return answer.read() if method == 'GET' else (answer.headers.get('Content-Type', ''), answer.headers.get('Content-Length'))
        except urllib.error.HTTPError as error:
            if error.code < 500 and error.code != 429:
                raise
            problem = error
        except BROKEN as error:
            problem = error
        time.sleep(attempt + 1)
    raise problem


def read(url):
    return json.loads(fetch(url))


def plain(text):
    """'Rocket’s Scizor-GX' and "Rocket's Scizor GX" both become 'rocketsscizorgx'."""
    text = unicodedata.normalize('NFKD', text.replace('&', ' and ').replace('★', '☆').replace('☆', ' star '))
    return re.sub(r'[^a-z0-9]', '', text.lower())


def number(text):
    """'085' and '85' are the same number, and so are 'H01' and 'H1'."""
    return re.sub(r'(?<!\d)0+(?=\d)', '', urllib.parse.unquote(text)).lower()


def same_name(a, b):
    """Allows for 'Grass Energy' / 'Basic Grass Energy' and "Boss's Orders" / "Boss's Orders (Cyrus)"."""
    a, b = plain(a), plain(b)
    return a.startswith(b) or b.startswith(a) or a.removeprefix('basic') == b.removeprefix('basic')


def github_set(set_id, name, by_id, by_name):
    """'swsh12.5gg' is 'swsh12pt5gg' on GitHub, 'sm3.5' is 'sm35' and 'sv03' is 'sv3'."""
    short = re.sub(r'(?<=[a-z])0+(?=\d)', '', set_id)
    for guess in (SAME_SET.get(set_id), set_id, short, short.replace('.', 'pt'), short.replace('.', '')):
        if guess in by_id:
            return guess
    return by_name.get(plain(name))


def match(gaps, theirs, all_numbers, by_name_only):
    """Pairs of (TCGdex card, GitHub card) for one set."""
    if by_name_only:
        pairs, left = [], list(theirs)              # two halves of one card share a name, so keep them in order
        for same in (lambda a, b: plain(a) == plain(b), same_name):     # 'Palkia' is 'Palkia LV.X' on GitHub
            for card in [c for c in gaps if c not in [done for done, _ in pairs]]:
                other = next((o for o in left if same(card['name'], o['name'])), None)
                if other:
                    pairs.append((card, other))
                    left.remove(other)
        return pairs
    found = {number(card['number']): card for card in theirs}
    pairs = []
    for card in gaps:
        n = number(card['localId'])
        if n not in found and n.endswith('a') and n[:-1] not in all_numbers:
            n = n[:-1]                              # Aquapolis has 50a and 50b. GitHub has 50a, listed as 50.
        if n in found and same_name(card['name'], found[n]['name']):
            pairs.append((card, found[n]))
    return pairs


def picture_size(link):
    """In bytes. None if there's no picture there."""
    try:
        kind, size = fetch(link, 'HEAD')
        return size if kind.startswith('image/') else None
    except BROKEN:
        return None


def large(link):
    """The big version of a small picture. js/api.js does the same."""
    return re.sub(r'/small$', '/large', re.sub(r'\.png$', '_hires.png', link))


def set_line(s, logo, extras):
    """The same as in TCGdex's list of sets, plus the code printed on the cards, the day it came out, and set_extras()."""
    row = {'id': s['id'], 'name': s['name'], 'code': (s.get('abbreviation') or {}).get('official'), 'logo': logo, 'date': s.get('releaseDate'),
           'cardCount': {k: s['cardCount'][k] for k in ('official', 'total')}, **extras}
    return json.dumps({k: v for k, v in row.items() if v}, separators=(',', ':'), ensure_ascii=False)


def day(date):
    return datetime.date(*map(int, date.split('-'))).toordinal()


# ---------- cards nobody has a picture of ----------
FANCY = {'Secret Rare', 'Hyper rare', 'Mega Hyper Rare', 'Illustration rare', 'Special illustration rare', 'Shiny rare', 'Shiny Ultra Rare', 'Black White Rare', 'Mega Attack Rare'}


def same_art(card, other):
    """Whether one card is a reprint of the other: the same HP, attacks and artist."""
    a, b = card['file'], other['file']
    if b['rarity'] in FANCY or b['rarity'] == 'Ultra Rare' and not re.match('xy|sm', other['set']):         # there, plain EX and GX cards are Ultra Rare too
        return False
    sure = a['attacks'] and a['artist'] and b['artist']
    if a['cat'] != b['cat'] or a['hp'] != b['hp'] or abs(card['day'] - other['day']) > (3000 if sure else 700):
        return False
    if a['artist'] and b['artist']:
        if plain(a['artist']) != plain(b['artist']):
            return False
    elif card['set'].startswith('tk-') and not a['attacks']:
        return True                                 # trainer kits reprint cards from their own time, and some are listed without attacks
    return a['attacks'] == b['attacks'] and a['attack_names'] == b['attack_names']


def reprints(cards):
    """card ID -> (set, number) of the card whose picture can stand in, for cards without a picture"""
    pool, out = collections.defaultdict(list), {}
    for card in cards:
        if card['picture'] and card['file']:
            pool[plain(card['name'])].append(card)
    for card in cards:
        if not card['picture'] and card['file']:
            alike = [other for other in pool[plain(card['name'])] if same_art(card, other)]
            # Same Pokémon and HP isn't enough when that fits two different cards
            if alike and (card['file']['attacks'] or len({(o['file']['artist'], str(o['file']['attacks'])) for o in alike}) == 1 or card['file']['cat'] != 'Pokemon'):
                best = min(alike, key=lambda o: (abs(card['day'] - o['day']), natural(o['no'])))        # full art ones come later in a set
                out[card['id']] = (best['set'], best['no'])
    return out


# ---------- versions ----------
def has_reverse(card):
    """TCGdex doesn't say which versions the cards of most XY and Sun & Moon sets come in. Every common, uncommon and
    rare one has a reverse holo, but basic Energy only has one in Generations."""
    return (re.match(r'(xy\d|g1$|dc1$|sm\d)', card['set']) and card['set'] != 'xy0' and card['no'].isdigit()
            and card['rarity'] in ('Common', 'Uncommon', 'Rare', 'Holo Rare') and not (card['file']['cat'] == 'Energy' and card['rarity'] == 'Common' and card['set'] != 'g1'))


def drop_strays(cards):
    """TCGdex lists a reverse holo for two or three cards in sets that never had any, like Jungle. Those are mistakes."""
    by_set = collections.defaultdict(list)
    for card in cards:
        by_set[card['set']].append(card)
    for found in by_set.values():
        stray = [c for c in found if 'reverse' in c['versions'].split(';')]
        if len(stray) < len(found) / 10:
            for card in stray:
                card['versions'] = ';'.join(v for v in card['versions'].split(';') if v != 'reverse')


def main():
    options = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    options.add_argument('--force', action='store_true', help='write the files even if many links are dead')
    options.add_argument('--cache', type=pathlib.Path, default=CACHE, help='where TCGdex’s own files are kept')
    options.add_argument('--offline', action='store_true', help='use those files as they are, without looking for changes')
    options = options.parse_args()
    force, pool = options.force, ThreadPoolExecutor(24)

    if not options.offline:
        print('Downloading TCGdex’s own files...')
        download(['tcgdex'], options.cache)
    print('Reading the card lists...')
    their_sets = pool.submit(read, f'{GITHUB}/sets/en.json')
    listed = ask('/en/sets?sort:field=releaseDate&sort:order=DESC')
    sets = list(pool.map(ask, [f"/en/sets/{urllib.parse.quote(s['id'])}" for s in listed if not DIGITAL.fullmatch(s['id'])]))
    their_sets = their_sets.result()
    fixes, known = overrides('en'), []
    hidden = [s['id'] for s in sets if 'hide' in fixes.get(s['id'], {})]
    sets = [s for s in sets if s['id'] not in hidden]
    names = {s['id']: s['name'] for s in sets}
    for s in sets:
        for c in s['cards']:
            c.update(name=without_level(c['name']), no=c['localId'], rarity='')
        known += correct(s['id'], s['cards'], fixes)
        for c in s['cards']:
            c.update(localId=c['no'], id=f"{s['id']}-{c['no']}")
    total = sum(len(s['cards']) for s in sets)
    print('Trying every picture link on TCGdex...')
    small = lambda card: f"{card['image']}/low.webp"
    gone = dead_links([small(c) for s in sets for c in s['cards'] if c.get('image')])
    if len(gone) > total / 50 and not force:
        sys.exit(f'{len(gone):,} of TCGdex’s picture links didn’t work, so nothing was written. Check your connection, or add --force if the pictures really are gone.')
    gaps = {s['id']: missing for s in sets if (missing := [c for c in s['cards'] if not c.get('image') or small(c) in gone])}
    numbers = {s['id']: {number(c['localId']) for c in s['cards']} for s in sets}
    before = sum(map(len, gaps.values()))

    by_id = {s['id']: s for s in their_sets}
    by_name = {plain(s['name']): s['id'] for s in their_sets}
    twin = {set_id: github_set(set_id, name, by_id, by_name) for set_id, name in names.items()}
    wanted = sorted({twin[set_id] for set_id in gaps} - {None})
    theirs = dict(zip(wanted, pool.map(read, [f'{GITHUB}/cards/en/{s}.json' for s in wanted])))

    links = {}
    for set_id, missing in gaps.items():
        if twin[set_id]:
            for card, other in match(missing, theirs[twin[set_id]], numbers[set_id], set_id in BY_NAME):
                link = other.get('images', {}).get('small')
                if link and large(link) == other['images'].get('large'):
                    links[card['id']] = link

    print(f'Checking {len(links):,} picture links...')
    missing_size = picture_size(NO_SUCH_CARD)
    alive = {card_id: size not in (None, missing_size) for card_id, size in zip(links, pool.map(picture_size, links.values()))}
    dead = [card_id for card_id in links if not alive[card_id]]
    if len(dead) > len(links) / 4 and not force:
        sys.exit(f'{len(dead):,} of {len(links):,} links didn’t work, so nothing was written. Check your connection, '
                 'or add --force if the pictures really are gone.')
    links = {card_id: link for card_id, link in sorted(links.items()) if alive[card_id]}

    print('Checking the logos...')
    working = {s['id']: f"{s['logo']}.webp" for s in sets if s.get('logo')}
    broken = dead_links(list(working.values()))
    working = {set_id: link for set_id, link in working.items() if link not in broken}
    others = {set_id: logo for set_id in names if set_id not in working and (logo := by_id.get(twin[set_id], {}).get('images', {}).get('logo'))}
    working.update((set_id, logo) for (set_id, logo), size in zip(others.items(), pool.map(picture_size, others.values())) if size not in (None, missing_size))
    logo_of = lambda set_id: f'logos/en/{set_id}.svg' if (ROOT / 'logos' / 'en' / f'{set_id}.svg').exists() else working.get(set_id) or working.get(SAME_LOGO.get(set_id))

    print('Looking for versions and reprints...')
    root = options.cache / 'tcgdex'
    ids = {key: data['id'] for key, data in sources.tcgdex_sets(root, 'data').items() if data.get('id')}
    files = {(ids.get(f"{c['series']}/{c['folder']}"), c['no']): c for c in sources.tcgdex_cards(root, 'data')}
    cards, unknown = [], []
    for s in sets:
        for c in sorted(s['cards'], key=lambda c: (place(c['localId'], fixes.get(s['id'], {})), natural(c['localId']))):
            own = bool(c.get('image')) and small(c) not in gone
            file = files.get((s['id'], c['localId'])) or files.get((s['id'], urllib.parse.unquote(c['localId'])))
            card = {'id': c['id'], 'set': s['id'], 'no': c['localId'], 'name': c['name'], 'day': day(s['releaseDate']), 'own': own, 'picture': own or c['id'] in links, 'link': c.get('image'), 'file': file,
                    'rarity': c['rarity'] or (file['rarity'] if file and file['rarity'] != 'None' else ''), 'versions': version_words(file) if file else ''}
            if c.get('added'):
                pass
            elif not file:
                unknown.append(c['id'])
            elif not card['versions'] and has_reverse(card):
                card['versions'] = 'normal;reverse'
            cards.append(card)
    drop_strays(cards)
    twins = reprints(cards)
    rows = {s['id']: [] for s in sets}
    for card in cards:
        rows[card['set']].append({**card, 'twin': twins.get(card['id'])})
    save_cards('cards-en.js', SCRIPT, 'Every English card. js/cards.js reads it, when it’s needed.', 'CARDS_EN', rows, folders({(c['set'], c['no']): c['link'] for c in cards if c['own']}, 'en', {}))

    save('pictures.js', SCRIPT, 'Pictures for English cards that TCGdex has none for, or only a dead link.', 'PICTURES', json.dumps(links, indent=0, separators=(',', ':'), ensure_ascii=False))
    lists = {s['id']: {'name': s['name'], 'numbers': [card['no'] for card in rows[s['id']]], 'total': s['cardCount']['total']} for s in sets}
    lines = [set_line(s, logo_of(s['id']), set_extras(s['id'], lists, fixes.get(s['id'], {}))) for s in sets] + [json.dumps({'id': set_id, 'hidden': True}, separators=(',', ':')) for set_id in hidden]
    save('sets.js', SCRIPT, 'English sets, newest first. code is the one printed on the cards. js/api.js and js/groups.js use the rest.', 'SETS', '[\n' + ',\n'.join(lines) + '\n]')

    after = before - len(links)
    print(f'\n{total:,} English cards, {len(gone)} with a dead picture link on TCGdex')
    print(f'No picture before: {before:,} ({before / total:.1%})')
    print(f'Found elsewhere:   {len(links):,}')
    print(f'Picture of the card it’s a reprint of: {len(twins):,}')
    print(f'No picture now:    {after - len(twins):,} ({(after - len(twins)) / total:.1%})')
    if dead:
        print(f'Skipped {len(dead)} dead links: ' + ', '.join(dead[:12]) + ('...' if len(dead) > 12 else ''))
    print('\nStill missing:')
    for set_id, missing in sorted(gaps.items(), key=lambda item: -len(item[1])):
        left = [c for c in missing if c['id'] not in links and c['id'] not in twins]
        if left:
            print(f"  {len(left):4} of {len(missing):<4} {names[set_id]}" + ('' if twin[set_id] else '  (not on GitHub)'))
    bare = [f"{s['name']} ({s['id']})" for s in sets if not logo_of(s['id'])]
    if bare:
        print('\nNo logo yet. Add a line to scripts/logos/english.txt, run scripts/logos/draw.py, then this again:\n  ' + '\n  '.join(bare))
    if unknown:
        print(f'\nNot in TCGdex’s own files, so without a rarity: {", ".join(unknown[:30])}')
    print(f'\nFrom scripts/overrides.json: {sum(c.get("added", False) for s in sets for c in s["cards"])} cards added, {sum(len(f.get("cards", {})) for f in fixes.values())} corrected, left out {", ".join(hidden) or "no sets"}')
    if known:
        print('TCGdex has these by now, so take them out of "add" there: ' + ', '.join(known))
    print(f'\n{len(sets)} sets, {sum(bool(logo_of(s["id"])) for s in sets)} with a logo')
    return cards, twins


if __name__ == '__main__':
    main()

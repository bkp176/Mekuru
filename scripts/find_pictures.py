#!/usr/bin/env python3
"""Find pictures for English cards that TCGdex has none for.

TCGdex is missing pictures for about 7% of English cards. Many of them are in the
PokemonTCG/pokemon-tcg-data repo on GitHub, so this matches the two card by card and
writes js/pictures.js: card ID -> picture link. The site looks links up when it draws a card.

It also saves the list of sets as js/sets.js, so nobody has to wait for it before searching.

Run it again now and then, for example when a new set comes out:

    python scripts/find_pictures.py

Needs Python 3.9 or newer and nothing else. Takes under a minute.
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

TCGDEX = 'https://api.tcgdex.net/v2/en'
GITHUB = 'https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master'
JS = pathlib.Path(__file__).resolve().parent.parent / 'js'

# TCG Pocket, the phone game, is in the same list. Those aren't real cards. Same check as js/api.js.
DIGITAL = re.compile(r'([A-Z]\d+[a-z]?|P-[A-Z])')
# Sets whose ID and name are both different on GitHub. The rest are worked out in github_set().
SAME_SET = {'30th-c': 'me55c', 'exu': 'ex10', 'sv10.5b': 'zsv10pt5', 'sv10.5w': 'rsv10pt5'}
# These reprints are numbered differently in the two places, so only the name can match them.
BY_NAME = {'cel25cc', '30th-c'}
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


def set_line(s):
    """The same as in TCGdex's list of sets, plus the code printed on the cards."""
    row = {'id': s['id'], 'name': s['name'], 'code': (s.get('abbreviation') or {}).get('official'), 'logo': s.get('logo'),
           'cardCount': {k: s['cardCount'][k] for k in ('official', 'total')}}
    return json.dumps({k: v for k, v in row.items() if v}, separators=(',', ':'), ensure_ascii=False)


def save(file, what, name, data):
    (JS / file).write_text(f'// Made by scripts/find_pictures.py on {datetime.date.today().isoformat()}. Don’t edit it by hand: run the script again.\n'
                           f'// {what}\nwindow.{name} = {data};\n', encoding='utf-8', newline='\n')


def main():
    options = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    options.add_argument('--force', action='store_true', help='write the file even if many links are dead')
    force = options.parse_args().force
    pool = ThreadPoolExecutor(24)

    print('Reading both card lists...')
    listed, their_sets = pool.map(read, [f'{TCGDEX}/sets?sort:field=releaseDate&sort:order=DESC', f'{GITHUB}/sets/en.json'])
    sets = list(pool.map(read, [f"{TCGDEX}/sets/{urllib.parse.quote(s['id'])}" for s in listed if not DIGITAL.fullmatch(s['id'])]))
    names = {s['id']: s['name'] for s in sets}
    total = sum(len(s['cards']) for s in sets)
    gaps = {s['id']: missing for s in sets if (missing := [c for c in s['cards'] if not c.get('image')])}
    numbers = {s['id']: {number(c['localId']) for c in s['cards']} for s in sets}
    before = sum(map(len, gaps.values()))

    by_id = {s['id'] for s in their_sets}
    by_name = {plain(s['name']): s['id'] for s in their_sets}
    twin = {set_id: github_set(set_id, names[set_id], by_id, by_name) for set_id in gaps}
    wanted = sorted(set(filter(None, twin.values())))
    theirs = dict(zip(wanted, pool.map(read, [f'{GITHUB}/cards/en/{s}.json' for s in wanted])))

    links = {}
    for set_id, missing in gaps.items():
        if twin[set_id]:
            for card, other in match(missing, theirs[twin[set_id]], numbers[set_id], set_id in BY_NAME):
                small = other.get('images', {}).get('small')
                if small and large(small) == other['images'].get('large'):
                    links[card['id']] = small

    print(f'Checking {len(links):,} picture links...')
    missing_size = picture_size(NO_SUCH_CARD)
    alive = {card_id: size not in (None, missing_size) for card_id, size in zip(links, pool.map(picture_size, links.values()))}
    dead = [card_id for card_id in links if not alive[card_id]]
    if len(dead) > len(links) / 4 and not force:
        sys.exit(f'{len(dead):,} of {len(links):,} links didn’t work, so nothing was written. Check your connection, '
                 'or add --force if the pictures really are gone.')
    links = {card_id: link for card_id, link in sorted(links.items()) if alive[card_id]}

    save('pictures.js', 'Pictures for English cards that TCGdex has none for.', 'PICTURES', json.dumps(links, indent=0, separators=(',', ':'), ensure_ascii=False))
    save('sets.js', 'English sets, newest first. code is the one printed on the cards.', 'SETS', '[\n' + ',\n'.join(map(set_line, sets)) + '\n]')

    after = before - len(links)
    print(f'\n{total:,} English cards')
    print(f'No picture before: {before:,} ({before / total:.1%})')
    print(f'No picture now:    {after:,} ({after / total:.1%}), after filling {len(links):,}')
    if dead:
        print(f'Skipped {len(dead)} dead links: ' + ', '.join(dead[:12]) + ('...' if len(dead) > 12 else ''))
    print('\nStill missing:')
    for set_id, missing in sorted(gaps.items(), key=lambda item: -len(item[1])):
        left = [c for c in missing if c['id'] not in links]
        if left:
            print(f"  {len(left):4} of {len(missing):<4} {names[set_id]}" + ('' if twin[set_id] else '  (not on GitHub)'))
    print(f'\nWrote js/pictures.js and js/sets.js ({len(sets)} sets)')


if __name__ == '__main__':
    main()

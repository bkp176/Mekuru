"""Makes supabase/facts/cards.json: what the AI binder builder may know about every English card, besides what its picture
shows. That last part is written by an AI (supabase/functions/card-facts) and only kept in the database.

    python scripts/build_facts.py

Run it after build_english.py, so it has the same cards as the site. What a card is, its types and who drew it come from
TCGdex (https://tcgdex.dev, MIT). The file is only for the server. Browsers never load it.
"""
import datetime
import json
import re
import time
import unicodedata
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from common import JS, ROOT, TCGDEX

OUT = ROOT / 'supabase' / 'facts' / 'cards.json'
KINDS = ['Pokemon', 'Trainer', 'Energy']


def in_file(name):
    """What a file in js/ gives a name to: window.SETS = [...]"""
    text = (JS / name).read_text(encoding='utf-8')
    return json.JSONDecoder().raw_decode(text, re.search(r'^window\.\w+ = ', text, re.M).end())[0]


def next_number(no):
    letters, digits = re.fullmatch(r'(\D*)(\d+)', no).groups()
    return letters + str(int(digits) + 1).zfill(len(digits))


def our_cards():
    """The cards in js/cards-en.js, read the same way js/cards.js does it."""
    data, pictures, names = in_file('cards-en.js'), in_file_loosely('pictures.js'), {s['id']: s['name'] for s in in_file('sets.js') if not s.get('hidden')}
    words = [line.split('|')[0] for line in data['names'].split('\n')]
    for set_id, line in data['sets'].items():
        if set_id not in names:
            continue
        no = ''
        for row in line.split(';') if line else []:
            number, name, rarity, picture, _ = (row + ',,,,').split(',')[:5]
            no = number or next_number(no)
            card_id = f'{set_id}-{no}'
            link = f"https://assets.tcgdex.net/en/{data['folders'][set_id]}/{set_id}/{no}" if picture == '=' else None
            yield {'id': card_id, 'name': words[int(name, 36)], 'set': set_id, 'set_name': names[set_id], 'rarity': data['rarities'][int(rarity, 36)] if rarity else '',
                   'picture': link, 'pictured': bool(link) or card_id in pictures}


def in_file_loosely(name):
    """js/pictures.js has a comma after its last line, which JSON doesn't allow."""
    return set(re.findall(r'^"([^"]+)":', (JS / name).read_text(encoding='utf-8'), re.M))


def ask(kind, page, size=2000):
    query = f'{{ cards(filters:{{category:"{kind}"}}, pagination:{{page:{page}, itemsPerPage:{size}}}) {{ id types illustrator }} }}'
    for attempt in range(4):
        try:
            request = urllib.request.Request(TCGDEX + '/graphql', json.dumps({'query': query}).encode(), {'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (card list)'})
            with urllib.request.urlopen(request, timeout=60) as answer:
                return json.loads(answer.read())['data']['cards'] or []
        except (OSError, KeyError, TypeError) as error:
            problem = error
            time.sleep(2 * attempt)
    raise problem


def key(text):
    """The way names are compared: small letters without accents, and nothing but letters and numbers."""
    text = ''.join(c for c in unicodedata.normalize('NFD', text) if not unicodedata.combining(c))
    return re.sub(r'[^a-z0-9]+', ' ', text.lower().replace('☆', ' star ').replace('★', ' star ').replace('δ', ' delta ')).strip()


def main():
    facts = {}
    for kind in KINDS:
        first = 1
        while True:                                     # four pages at a time, until one isn't full
            with ThreadPoolExecutor(4) as pool:
                pages = list(pool.map(lambda page: ask(kind, page), range(first, first + 4)))
            facts.update({c['id']: (kind.lower(), c['types'] or [], (c['illustrator'] or '').strip()) for some in pages for c in some})
            if len(pages[-1]) < 2000:
                break
            first += 4
    cards = list(our_cards())
    if len(facts) < len(cards) * .9:
        raise SystemExit(f'TCGdex only told about {len(facts)} cards. Nothing was written.')
    artists, rows, unknown = [''], [], 0
    at = {'': 0}
    for c in cards:
        kind, types, artist = facts.get(c['id'], ('', [], ''))
        unknown += not kind
        if artist not in at:
            at[artist] = len(artists)
            artists.append(artist)
        rows.append([c['id'], c['name'], key(c['name']), c['set'], c['rarity'], kind, '/'.join(t.lower() for t in types), at[artist], c['picture'] or '', int(c['pictured'])])
    sets = {c['set']: c['set_name'] for c in cards}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    # The picture's address is the same for the whole set, up to the number.
    lines = [json.dumps([*r[:8], r[8] and r[8].split('/')[-3], r[9]], ensure_ascii=False, separators=(',', ':')) for r in rows]
    OUT.write_text('{"made":"%s","columns":["id","name","key","set","rarity","kind","types","artist","folder","pictured"],\n"sets":%s,\n"artists":%s,\n"cards":[\n%s\n]}\n' % (
        datetime.date.today().isoformat(), json.dumps(sets, ensure_ascii=False, separators=(',', ':')), json.dumps(artists, ensure_ascii=False, separators=(',', ':')), ',\n'.join(lines)), encoding='utf-8', newline='\n')
    print(f'{len(rows):,} cards, {unknown:,} that TCGdex says nothing about, {sum(bool(r[8]) for r in rows):,} with a picture an AI can look at, {OUT.stat().st_size // 1024:,} KB')


if __name__ == '__main__':
    main()

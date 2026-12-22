"""For each Japanese card, the English card with the same picture.

Only one Japanese card in five has a picture of its own on TCGdex. Most of the others were also printed in English
with the same art, so the site shows that one and says so. Two cards count as the same when it's the same Pokémon or
Trainer with the same HP, attacks and artist, in a similar rarity, and out at about the same time.
"""
import collections
import datetime
import re
import unicodedata


# ---------- kinds of cards: a plain one never has the same art as a full art one ----------
# n plain, p promo, f full art, g gold or rainbow, a illustration rare, s special illustration rare, z and y shiny,
# m mega hyper rare, b black white rare, k mega attack rare, c classic collection, x the ones there are only a few of
ENGLISH_KIND = {
    'Common': 'n', 'Uncommon': 'n', 'Rare': 'n', 'Holo Rare': 'n', 'Rare Holo': 'n', 'None': 'n', 'Promo': 'p', 'Double rare': 'n', 'Holo Rare V': 'n', 'Holo Rare VMAX': 'n', 'Holo Rare VSTAR': 'n', 'Rare Holo LV.X': 'n',
    'Radiant Rare': 'n', 'Amazing Rare': 'n', 'ACE SPEC Rare': 'n', 'Classic Collection': 'n', 'LEGEND': 'n', 'Rare PRIME': 'n', 'Pikachu Rare': 'n', 'Ultra Rare': 'f', 'Full Art Trainer': 'f', 'Secret Rare': 'g',
    'Hyper rare': 'g', 'Illustration rare': 'a', 'Special illustration rare': 's', 'Shiny rare': 'z', 'Shiny rare V': 'y', 'Shiny rare VMAX': 'y', 'Shiny Ultra Rare': 'y', 'Mega Hyper Rare': 'm', 'Black White Rare': 'b',
    'Mega Attack Rare': 'k', 'RGB Rare': 'x', 'Futuristic Rare': 'x',
}
JAPANESE_KIND = {
    'C': 'n', 'U': 'n', 'R': 'n', 'H': 'n', '': 'n', 'RR': 'n', 'RRR': 'n', 'K': 'n', 'A': 'n', 'PR': 'n', 'ACE': 'n', 'TR': 'n', 'SS': 'n', 'ST': 'n', 'P': 'p', 'SR': 'f', 'HR': 'g', 'UR': 'g', 'X': 'g', 'AR': 'a',
    'SAR': 's', 'CHR': 'a', 'CSR': 's', 'S': 'z', 'SSR': 'y', 'MUR': 'm', 'BWR': 'b', 'MA': 'k', 'CC': 'c', 'FR': 'x', 'RGB': 'x',
}
# How well two different kinds go together. Anything that isn't here is a clear no.
GO_TOGETHER = {
    ('n', 'p'): 1, ('p', 'n'): 1, ('f', 'n'): -8, ('n', 'f'): -8, ('f', 'g'): -5, ('g', 'f'): -5, ('a', 'n'): -5, ('s', 'f'): -3, ('s', 'g'): -3, ('a', 'f'): -3, ('p', 'a'): 0, ('p', 'f'): 0, ('p', 's'): 0, ('a', 'p'): 0,
    ('s', 'p'): 0, ('f', 'p'): 0, ('g', 'p'): 0, ('m', 'g'): 2, ('g', 'm'): 2, ('a', 'g'): 0, ('y', 'g'): -3,
}
PLAIN_RARITIES = ('Common', 'Uncommon', 'Rare', 'Holo Rare', 'Rare Holo')
PROMOS = re.compile(r'[A-Za-z]+-P')
BASIC_ENERGY = re.compile(r'(Basic )?(Grass|Fire|Water|Lightning|Psychic|Fighting|Darkness|Metal|Fairy) Energy')


def ascii_only(text):
    return unicodedata.normalize('NFKD', text or '').encode('ascii', 'ignore').decode().lower()


def plain(name):
    """The same key for the same card in both lists: "Team Rocket's Mewtwo-EX" and "Rocket's Mewtwo EX"."""
    for symbol, word in (('☆', ' star'), ('★', ' star'), ('δ', ' delta'), ('◇', ' prism'), ('♀', ' f'), ('♂', ' m')):
        name = name.replace(symbol, word)
    key = re.sub(r'[^a-z0-9&?!]', '', ascii_only(name))
    key = re.sub(r'^basic(?=\w+energy$)', '', key)
    return re.sub(r'^rockets(?=.)', 'teamrockets', key).replace('andfriends', '')


def day(date):
    return datetime.date(*map(int, (date + '-01-01')[:10].split('-'))).toordinal() if date else None


def surnames(artist):
    return {w for w in re.split(r'[^a-z]+', ascii_only(artist)) if len(w) > 1}


def by_number(card_id):
    return [part.zfill(6) for part in re.split(r'(\d+)', card_id) if part]


class Matcher:
    def __init__(self, english, set_info, links):
        """english: cards from TCGdex. set_info: 'Base/Jungle' -> (set ID, date). links: card ID -> picture link."""
        self.pool, self.favourites = collections.defaultdict(list), {}
        # In XY and Sun & Moon sets plain EX and GX cards are "Ultra Rare" too. The full art ones come after the last common card.
        last = collections.defaultdict(int)
        mine = [(card, *set_info[key]) for card in english if (key := f"{card['series']}/{card['folder']}") in set_info]
        for card, set_id, _ in mine:
            if card['no'].isdigit() and card['rarity'] in PLAIN_RARITIES:
                last[set_id] = max(last[set_id], int(card['no']))
        for card, set_id, date in mine:
            card_id, no = f"{set_id}-{card['no']}", card['no']
            if not card['en'] or card_id not in links:
                continue
            kind = 'c' if set_id in ('30th-c', 'cel25cc') else ENGLISH_KIND.get(card['rarity'], 'n')
            if kind == 'f' and re.match(r'(xy|sm|g1|dc1|det)', set_id) and no.isdigit() and int(no) <= last[set_id]:
                kind = 'n'
            if re.match(r'TG|GG', no):                  # Trainer Gallery and Galarian Gallery
                kind = 'a' if int(re.sub(r'\D', '', no) or 0) <= (11 if no[0] == 'T' else 30) else 's'
            if re.match(r'SV\d', no) and kind not in 'zy':
                kind = 'z'
            self.pool[plain(card['en'])].append({**card, 'id': card_id, 'set': set_id, 'day': day(date), 'kind': kind, 'link': links[card_id]})

    def score(self, ja, en, kind, out_on, set_id):
        """How alike two cards are, and whether the artist is the same (None if one of them isn't known)."""
        points = 0
        if ja['cat'] == 'Pokemon' or ja['hp']:
            if ja['hp'] and en['hp']:
                points += 3 if int(ja['hp']) == int(en['hp']) else -6
            damage, theirs = [a[1] for a in ja['attacks']], [a[1] for a in en['attacks']]
            points += 3 if damage == theirs else -1 if set(damage) & set(theirs) - {''} else -4
            points += 1 if [a[0] for a in ja['attacks']] == [a[0] for a in en['attacks']] else -1
            if ja['retreat'] is not None and en['retreat'] is not None:
                points += .5 if int(ja['retreat']) == int(en['retreat']) else -1
        a, b = surnames(ja['artist']), surnames(en['artist'])
        same = bool(a & b) if a and b else None
        points += {True: 5, False: -5, None: 0}[same]
        points += 3 if kind == en['kind'] else 0 if kind == 'u' else -3 if (kind, en['kind']) == ('f', 'z') and ja['cat'] == 'Trainer' else GO_TOGETHER.get((kind, en['kind']), -8)
        points += 1.5 * self.favourites.get(set_id, {}).get(en['set'], 0)
        if out_on and en['day']:
            later = en['day'] - out_on
            if PROMOS.fullmatch(set_id):                # they came out over several years
                points += 0 if -400 <= later <= 1800 else -2
            else:
                points += 2 if -60 <= later <= 420 else 0 if -400 <= later <= 900 else -2
        return points, same

    def match(self, set_id, rows, date, printed_total):
        """number -> the best English card for each row of a set. When several fit equally well, they're handed out in number order."""
        out_on, found, alike = day(date), {}, collections.defaultdict(list)
        for ja in rows:
            # u: a secret card whose rarity nobody wrote down
            secret = not ja['rarity'] and printed_total and ja['no'].isdigit() and int(ja['no']) > printed_total
            kind = 'u' if secret else JAPANESE_KIND.get(ja['rarity'], 'n')
            ranked = sorted(((*self.score(ja, en, kind, out_on, set_id), en) for en in self.pool.get(plain(ja['en']), [])), key=lambda x: (-x[0], x[2]['id'])) if ja['en'] else []
            if ranked:
                best = [en['id'] for points, _, en in ranked if points >= ranked[0][0] - .1]
                found[ja['no']] = (ja, kind, ranked, best)
                alike[tuple(sorted(best, key=by_number))].append(ja['no'])
        out = {}
        for best, numbers in alike.items():
            for k, no in enumerate(numbers):
                ja, kind, ranked, own = found[no]
                pick = best[k] if len(best) >= len(numbers) > 1 else own[0]
                points, same, en = next(x for x in ranked if x[2]['id'] == pick)
                fits = kind == en['kind'] or kind == 'u' or GO_TOGETHER.get((kind, en['kind']), -8) > -5 or (kind, en['kind'], ja['cat']) == ('f', 'z', 'Trainer')
                # An artist often drew the same Pokémon twice, so a promo with other attacks is another picture
                if PROMOS.fullmatch(set_id) and all(a[k] != b[k] for k in (0, 1) for a, b in [(list(zip(*ja['attacks'])) or [0, 0], list(zip(*en['attacks'])) or [0, 0])]):
                    fits = False
                # Without an artist to compare, it has to be from the same years. web1 is all reprints of older cards.
                if same is None and ja['cat'] == 'Pokemon' and set_id != 'web1' and out_on and en['day'] and not -400 <= en['day'] - out_on <= 1800:
                    fits = False
                special_energy = ja['cat'] == 'Energy' and not BASIC_ENERGY.fullmatch(ja['en'])
                out[no] = {'id': pick, 'points': points, 'use': fits and same is not False and points >= (0 if special_energy else 4)}
        return out

    def match_all(self, sets, dates, printed):
        """Twice: the first round shows which English sets a Japanese set's cards ended up in, and that helps the second."""
        for _ in range(2):
            out = {set_id: self.match(set_id, rows, dates.get(set_id), printed.get(set_id)) for set_id, rows in sets.items()}
            for set_id, matches in out.items():
                sure = collections.Counter(m['id'].rsplit('-', 1)[0] for m in matches.values() if m['points'] >= 10)
                self.favourites[set_id] = {s: n / (sum(sure.values()) or 1) for s, n in sure.items()}
        return out

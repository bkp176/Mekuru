"""Makes one Japanese card list out of the two collections: TCGdex first, the other one for what it lacks."""
import collections
import pathlib
import re

from common import version_words
from sources import nf, table

from . import names

HERE = pathlib.Path(__file__).resolve().parent
# The same set has other IDs in the second collection
FOLDERS = {
    'DP1': ['DP1'], 'DP2': ['DP2'], 'DP3': ['DP3'], 'DP4a': ['DP4'], 'DP4b': ['DP4'], 'DP5a': ['DP5'], 'DP5b': ['DP5'], 'DP6': ['DPs-B'], 'Pt1': ['DPt1-B'], 'Pt2': ['DPt2-B'],
    'Pt3': ['DPt3-B'], 'Pt4': ['DPt4-B'], 'PCG10': ['WCP'], 'L1a': ['L1-Bhg'], 'L1b': ['L1-Bss'], 'L2': ['L2-B'], 'L3': ['L3-B'], 'BW1a': ['BW1-Bb'], 'BW1b': ['BW1-Bw'], 'BW2': ['BW2-B'],
    'BW3a': ['BW3-Bp'], 'BW3b': ['BW3-Bh'], 'BW4': ['BW4-B'], 'BW5a': ['BW5-Brz'], 'BW5b': ['BW5-Brn'], 'BW6a': ['BW6-Bf'], 'BW6b': ['BW6-Bc'], 'BW7': ['BW7-B'], 'BW8a': ['BW8-Brf'],
    'BW8b': ['BW8-Brn'], 'BW9': ['BW9-B'], 'EBB': ['BW10-B'], 'XY1a': ['XY1-Bx'], 'XY1b': ['XY1-By'], 'XY5a': ['XY5-Bg'], 'XY5b': ['XY5-Bt'], 'XY6': ['XY6-B', 'XY6'], 'XY7': ['XY7-B', 'XY7'],
    'XY8a': ['XY8-Bb'], 'XY8b': ['XY8-Br'], 'XY9': ['XY9-B'], 'XY10': ['XY10-B'], 'XY11a': ['XY11-Bb'], 'XY11b': ['XY11-Br'], 'DP-P': ['DPP'], 'DPt-P': ['DPtP'], 'L-P': ['LP'],
    'BW-P': ['BWP'], 'XY-P': ['XYP'], 'SM-P': ['SMP'],
}
# Sets TCGdex's service doesn't list: the Japanese name and the number printed on the cards
MORE_SETS = {
    'DP1': ('時空の創造', None), 'DP2': ('湖の秘密', None), 'DP3': ('ひかる闇', None), 'DP4a': ('月光の追跡', None), 'DP4b': ('夜明けの疾走', None), 'DP5a': ('秘境の叫び', None), 'DP5b': ('怒りの神殿', None),
    'DP6': ('破空の激闘', 92), 'Pt1': ('ギンガの覇道', 96), 'Pt2': ('時の果ての絆', 90), 'Pt3': ('フロンティアの鼓動', 100), 'Pt4': ('アルセウス光臨', 90), 'XY': ('THE BEST OF XY', 171), 'SI': ('スタートデッキ100', 414),
    'S8a-P': ('プロモカードパック 25th ANNIVERSARY edition', 25), 'DP-P': ('DP プロモカード', None), 'DPt-P': ('DPt プロモカード', None), 'L-P': ('LEGEND プロモカード', None), 'BW-P': ('BW プロモカード', None),
    'XY-P': ('XY プロモカード', None), 'SM-P': ('サン&ムーン プロモカード', None), 'S-P': ('ソード&シールド プロモカード', None),
}
RENAMED = {'CP5': '幻・伝説ドリームキラコレクション'}
# Chinese sets, and sets TCGdex lists twice
HIDDEN = re.compile(r'CS.*|SM1\+|sm2\+|SM4\+|SM5\+')
# These folders also hold cards from starter decks. Only cards from these packs count, and here cards without a number stay.
PACKS = {'DP1': '時空の創造', 'DP2': '湖の秘密', 'DP3': 'ひかる闇', 'DP4a': '月光の追跡', 'DP4b': '夜明けの疾走', 'DP5a': '秘境の叫び', 'DP5b': '怒りの神殿'}

# ---------- rarities: both collections' words to the letters printed on the cards ----------
# H is a holo rare, K shining or radiant, A amazing, PR prism star, X a secret rare of an unknown kind. The rest are printed as they are.
PTCG_RARITY = {
    'rare_c': 'C', 'rare_c_c': 'C', 'rare_c2': 'C', 'rare_u': 'U', 'rare_u_c': 'U', 'rare_u2': 'U', 'rare_r': 'R', 'rare_r_c': 'R', 'rare_rr': 'RR', 'rare_sr_c': 'SR', 'rare_ar': 'AR', 'rare_sar': 'SAR', 'rare_ur_c': 'UR',
    'rare_hr': 'HR', 'rare_s': 'H', 'rare_s_2': 'S', 'rare_ssr': 'SSR', 'rare_chr': 'CHR', 'rare_csr': 'CSR', 'rare_tr': 'TR', 'prismstar': 'PR', 'rare_ss': 'SS', 'rare_ma': 'MA', 'rare_MUR': 'MUR', 'hikaru': 'K',
}
TCGDEX_RARITY = {
    'common': 'C', 'uncommon': 'U', 'rare': 'R', 'holo rare': 'H', 'double rare': 'RR', 'triple rare': 'RRR', 'ultra rare': 'SR', 'illustration rare': 'AR', 'special illustration rare': 'SAR', 'character rare': 'CHR',
    'character super rare': 'CSR', 'radiant rare': 'K', 'amazing rare': 'A', 'rare shining': 'K', 'rare holo': 'PR', 'shiny rare v': 'SSR', 'shiny rare vmax': 'SSR', 'shiny ultra rare': 'SSR', 'ace spec rare': 'ACE',
    'black white rare': 'BWR', 'promo': 'P', 'classic collection': 'CC', 'futuristic rare': 'FR', 'rgb rare': 'RGB',
}


def rarity(set_id, tcgdex, ptcg):
    word = (tcgdex or '').lower()
    ours = TCGDEX_RARITY.get(word)
    if word == 'hyper rare':
        ours = 'UR' if set_id.startswith(('SV', 'M')) else 'HR'
    elif word == 'mega hyper rare':
        ours = 'MUR' if re.match(r'M\d', set_id) else 'UR'
    elif word == 'secret rare':
        ours = 'UR' if re.match(r'S\d|SM|SV|BW|XY', set_id) else 'SR' if set_id == 'M1S' else 'X'
    elif word == 'shiny rare':
        ours = 'ST' if set_id.startswith('PCG') else 'S'
    elif word == 'holo rare' and re.match(r'S\d', set_id):
        ours = 'HR'
    if ours in ('RRR', 'K', 'A', 'PR', 'ACE', 'BWR', 'CC', 'FR', 'RGB'):
        return ours                                     # the other collection has no word for these
    return PTCG_RARITY.get(ptcg) or ours or ('P' if set_id.endswith('-P') else '')


# ---------- one list ----------
def order(row):
    number = re.match(r'\d+', row['no'])
    return (int(number[0]) if number else 9999, row['no'])


def printed_number(card):
    """'DPBP#269' -> '269', '012a' -> '012'. Blank if the card has none."""
    m = re.fullmatch(r'DPBP#(\d+)', card['no']) or re.match(r'(\d+)', card['no'])
    return m[1] if m else ''


def merge(tcgdex, ptcg, service_sets, has_picture):
    """set ID -> rows. has_picture is a set of (set ID, number)."""
    by_set = collections.defaultdict(list)
    for card in tcgdex:
        if card['ja']:
            by_set[card['folder']].append(card)
    shared = ('cat', 'artist', 'dex', 'hp', 'stage', 'retreat', 'attacks')
    out = {}
    for set_id in [s for s in service_sets if not HIDDEN.fullmatch(s)] + list(MORE_SETS):
        rows = {}
        for card in by_set[set_id]:
            no = '024' if (set_id, card['no']) == ('neo4', '229') else card['no']           # a typing mistake at the source
            ja, en = names.both_names(card)
            rows[no] = {'no': no, 'ja': ja, 'en': en, 'words': (card['rarity'], None), 'picture': (set_id, card['no']) in has_picture, 'versions': version_words(card), 'from': 'tcgdex', **{k: card[k] for k in shared}}
        for card in (c for folder in FOLDERS.get(set_id, [set_id]) for c in ptcg.get(folder, [])):
            no = printed_number(card)
            if set_id in PACKS and not any('拡張パック' in s and PACKS[set_id] in s for s in card['came_in']):
                continue
            if not no and (set_id in PACKS or set_id == 'EBB'):
                no = f"jp{card['id']}"                  # its number in the official database. The site shows no number.
            if not no:
                continue
            row = rows.get(no)
            if not row:
                rows[no] = {'no': no, 'ja': nf(card['ja']), 'en': None, 'words': (None, card['rarity']), 'picture': (set_id, no) in has_picture, 'versions': '', 'from': 'ptcg', **{k: card[k] for k in shared}}
            elif row['from'] == 'tcgdex':
                for k in shared:
                    if row[k] is None or row[k] == []:
                        row[k] = card[k]
                if not row['words'][1]:
                    row['words'] = (row['words'][0], card['rarity'])
        # The two halves of a LEGEND card and the four quarters of a V-UNION are listed once
        for no, row in list(rows.items()):
            parts = 2 if 'LEGEND' in row['ja'] else 4 if 'V-UNION' in row['ja'] and set_id == 'S8a' else 1
            for k in range(1, parts):
                other = f'{int(no) + k:03}' if no.isdigit() else None
                if other and other not in rows:
                    rows[other] = {**row, 'no': other, 'picture': (set_id, other) in has_picture, 'half': k}
        if set_id == 'S12a':                            # five golden Energy cards, and only the last one is listed
            for no, kind in (('251', '草'), ('252', '炎'), ('253', '水'), ('254', '雷')):
                rows[no] = {**rows['255'], 'no': no, 'ja': rows['255']['ja'].replace('超', kind), 'picture': False, 'en': None, 'dex': None}
        for row in rows.values():
            row['rarity'] = rarity(set_id, *row['words'])
            if not row['en']:
                as_trainer = names.trainer(row['ja'])
                found = None if row['cat'] in ('Trainer', 'Energy') and as_trainer else names.pokemon(row['ja'])
                row['en'], row['dex'] = (found[0], found[1] or row['dex']) if found else (as_trainer, row['dex'])
            if row['rarity'] == 'PR' and row['en'] and '◇' not in row['en']:
                row['en'] += ' ◇'
        out[set_id] = sorted(rows.values(), key=order)
    add_secret_rares(out, has_picture)
    return out


def add_secret_rares(sets, has_picture):
    """The ones neither collection has: the same card as the plain one, in another rarity."""
    everywhere = {}
    for set_id, rows in sets.items():
        if re.match(r'S\d', set_id):
            for row in rows:
                everywhere.setdefault(row['en'], row)
    for key, (en, kind) in table(HERE / 'secret-rares.txt').items():
        set_id, no = key.split(' ')
        if any(row['no'] == no for row in sets[set_id]):
            continue
        plain = next((row for row in sets[set_id] if row['en'] == en), None) or everywhere[en]
        sets[set_id] = sorted(sets[set_id] + [{**plain, 'no': no, 'rarity': kind, 'picture': (set_id, no) in has_picture, 'versions': '', 'from': 'hand', 'artist': None}], key=order)

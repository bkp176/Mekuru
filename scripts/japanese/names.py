"""English names for Japanese cards.

Pokémon are worked out by rules: "ナンジャモのズピカ" is Iono's Tadbulb, "リザードンex" is Charizard ex.
Trainers and Energy cards can't be, so those come from trainers.txt.
"""
import collections
import json
import pathlib
import re

from sources import nf, read_text, table

HERE = pathlib.Path(__file__).resolve().parent
JS = HERE.parent.parent / 'js'


def species():
    """[English, Japanese] for every Pokémon, in Pokédex order. The site uses the same file."""
    text = read_text(JS / 'names.js')
    return json.loads(text[text.index('['):text.rindex(']') + 1])


def katakana(s):
    return ''.join(chr(ord(c) + 96) if 'ぁ' <= c <= 'ゖ' else c for c in s)


SPECIES = species()
LONGEST_FIRST = sorted(((katakana(nf(ja)), en, i + 1) for i, (en, ja) in enumerate(SPECIES)), key=lambda x: -len(x[0]))
TRAINERS = {nf(ja): en[0] for ja, en in table(HERE / 'trainers.txt').items()}
TRAINERS_BACK = {}
for _ja, _en in TRAINERS.items():
    TRAINERS_BACK.setdefault(_en, _ja)
FIXES = table(HERE / 'fixes.txt')

# "エリカの…" is "Erika's …"
OWNER = {
    'エリカ': "Erika's", 'カスミ': "Misty's", 'ナツメ': "Sabrina's", 'タケシ': "Brock's", 'カツラ': "Blaine's", 'キョウ': "Koga's", 'N': "N's", 'マチス': "Lt. Surge's", 'サカキ': "Giovanni's",
    'ホップ': "Hop's", 'マグマ団': "Team Magma's", 'アクア団': "Team Aqua's", 'ヒビキ': "Ethan's", 'シロナ': "Cynthia's", 'マリィ': "Marnie's", 'アオキ': "Larry's", 'ダイゴ': "Steven's",
    'ペパー': "Arven's", 'ナンジャモ': "Iono's", 'リーリエ': "Lillie's", 'サトシ': "Ash's", 'レッド': "Red's", 'イマクニ?': "Imakuni?'s", 'R団': "Rocket's", 'ロケット団': "Team Rocket's",
    '_______': "_____'s", '_____': "_____'s", 'ハヤト': "Falkner's", 'ツクシ': "Bugsy's", 'アカネ': "Whitney's", 'マツバ': "Morty's", 'ミカン': "Jasmine's", 'シジマ': "Chuck's",
    'ヤナギ': "Pryce's", 'イブキ': "Clair's", 'アンズ': "Janine's", 'イツキ': "Will's", 'シバ': "Bruno's", 'カリン': "Karen's", 'ワタル': "Lance's", 'ホロン': "Holon's",
}
# What can stand before the Pokémon
FRONT = {
    'わるい': 'Dark', 'やさしい': 'Light', 'ひかる': 'Shining', 'かがやく': 'Radiant', 'ガラル': 'Galarian', 'ヒスイ': 'Hisuian', 'アローラ': 'Alolan', 'パルデア': 'Paldean', 'オリジン': 'Origin Forme',
    'ブラック': 'Black', 'ホワイト': 'White', 'ウルトラ': 'Ultra', 'ヒート': 'Heat', 'ウォッシュ': 'Wash', 'フロスト': 'Frost', 'カット': 'Mow', 'スピン': 'Fan', 'いちげき': 'Single Strike',
    'れんげき': 'Rapid Strike', 'はくば': 'Ice Rider', 'こくば': 'Shadow Rider', 'なみのり': 'Surfing', 'そらをとぶ': 'Flying', 'メガ': 'Mega', 'mega': 'M', 'ゲンシ': 'Primal', '名探偵': 'Detective',
    'ギザみみ': 'Spiky-eared', 'アーマード': 'Armored', 'エンシェント': 'Ancient', '現実世界の': 'Real World', '反転世界の': 'Distortion World', '幻影の': 'Illusion', '水の都の': 'Water Capital',
    'ポンチョを着た': 'Poncho-wearing', 'シブヤの': 'Shibuya', 'トウホクの': 'Tohoku', 'ヒロシマの': 'Hiroshima', 'フクオカの': 'Fukuoka', 'カナザワの': 'Kanazawa', 'サッポロの': 'Sapporo', 'ヨコハマの': 'Yokohama',
    'メガトウキョーの': 'Mega Tokyo', '救助隊DXの': 'Rescue Team DX', 'まるのみされた': 'Swallowed-Up', 'いたずら好きの': 'Mischievous', 'おかいもの': 'Shopping', 'スカル団ごっこ': 'Pretend Team Skull',
    '団員ごっこ': 'Pretend Grunt', 'お茶会ごっこ': 'Pretend Tea Ceremony', '漫才ごっこ': 'Pretend Comedian', 'コイキングごっこ': 'Pretend Magikarp', 'ギャラドスごっこ': 'Pretend Gyarados',
    'イースターの': 'Easter', '袴姿の': 'Hakama', '火消し姿の': 'Firefighter', '紳士風の': 'Gentleman', '桜アフロの': 'Cherry Blossom Afro', '海で遊ぶ': 'Playing in the Sea', '日本代表の': 'Team Japan',
    'ポケテレのAD': 'Poké TV', 'あったか': 'Cozy', 'おきがえ': 'Dress-up', 'お公家さまと舞妓はん': 'Okuge-sama and Maiko-han', 'マスクド・': 'Masked', 'マリオ': 'Mario', 'ルイージ': 'Luigi',
    '逆襲の': 'Counterattacking', '爆誕の': 'Revelation', '結晶塔の': 'Crystal Tower', '時を超えた': 'Time-Traveling', '七夜の': 'Seven Nights', '裂空の訪問者': 'Sky-Splitting Visitor',
    '波導の勇者': 'Aura Hero', 'はじまりの樹の': 'Tree of Beginning', '蒼海の王子': 'Prince of the Sea', '氷空の': 'Sky', 'ボスごっこ': 'Pretend Boss',
}
# Names no rule fits
WHOLE = {
    'ピッチのピカチュウ': 'Pikachu on the Ball', 'megaサチコEX': 'M Sachiko EX', 'ココ': 'Coco', 'サトシゲッコウガEX': 'Ash Greninja EX', 'ナッシー[Exeggutor]': 'Exeggutor', '埋もれた化石': 'Buried Fossil',
    'ポケモンセンターのお姉さん': 'Pokémon Center Lady',
}
# What can stand after the Pokémon. {} is its English name.
AFTER = [
    (' あかつきのつばさGX', 'Dawn Wings {} GX'), (' たそがれのたてがみGX', 'Dusk Mane {} GX'), (' あかつきのつばさ', 'Dawn Wings {}'), (' たそがれのたてがみ', 'Dusk Mane {}'), (' アカツキex', 'Bloodmoon {} ex'),
    (' アカツキ', 'Bloodmoon {}'), (' みどりのめんex', 'Teal Mask {} ex'), (' かまどのめんex', 'Hearthflame Mask {} ex'), (' いどのめんex', 'Wellspring Mask {} ex'),
    (' いしずえのめんex', 'Cornerstone Mask {} ex'), (' みどりのめん', 'Teal Mask {}'), (' かまどのめん', 'Hearthflame Mask {}'), (' いどのめん', 'Wellspring Mask {}'),
    (' いしずえのめん', 'Cornerstone Mask {}'), (' すなちのミノ', '{} Sandy Cloak'), (' くさきのミノ', '{} Plant Cloak'), (' ゴミのミノ', '{} Trash Cloak'), (' ひがしのうみ', '{} East Sea'),
    (' にしのうみ', '{} West Sea'), (' 太陽の姿', '{} Sunny Form'), (' 雨水の姿', '{} Rain Form'), (' 雪雲の姿', '{} Snow-cloud Form'), (' たいようのすがた', '{} Sunny Form'),
    (' あまみずのすがた', '{} Rainy Form'), (' ゆきぐものすがた', '{} Snowy Form'), (' ノーマルフォルム', '{} Normal Forme'), (' アタックフォルム', '{} Attack Forme'), (' ディフェンスフォルム', '{} Defense Forme'),
    (' スピードフォルム', '{} Speed Forme'), ('G[ギンガ] LV.X', '{} G LV.X'), ('GL[ジムリーダー] LV.X', '{} GL LV.X'), ('四[してんのう] LV.X', '{} E4 LV.X'), ('FB[フロンティアブレーン] LV.X', '{} FB LV.X'),
    ('C[チャンピオン] LV.X', '{} C LV.X'), ('M[ムービー] LV.X', '{} M LV.X'), ('G[ギンガ]', '{} G'), ('GL[ジムリーダー]', '{} GL'), ('四[してんのう]', '{} E4'), ('FB[フロンティアブレーン]', '{} FB'),
    ('C[チャンピオン]', '{} C'), ('M[ムービー]', '{} M'), (' LV.X', '{} LV.X'), ('LEGEND', '{} LEGEND'), ('V-UNION', '{} V-UNION'), ('VSTAR', '{} VSTAR'), ('VMAX', '{} VMAX'),
    ('BREAK', '{} BREAK'), ('prismstar', '{} ◇'), ('Xex', '{} X ex'), ('Yex', '{} Y ex'), ('GX', '{} GX'), ('EX', '{} EX'), ('ex', '{} ex'), ('☆', '{} ☆'), ('V', '{} V'),
    ('G', '{} G'), (' ロケット団', '{} (Team Rocket)'), (' アクア団', '{} (Team Aqua)'), (' マグマ団', '{} (Team Magma)'), (' ギンガ団', '{} (Team Galactic)'), (' プラズマ団', '{} (Team Plasma)'),
    (' フレア団', '{} (Team Flare)'), (' スカル団', '{} (Team Skull)'),
]


def one_pokemon(name):
    """'アローラ ナッシー' -> ('Alolan Exeggutor', 103). None if it can't be worked out."""
    owner = next((o for o in sorted(OWNER, key=len, reverse=True) if name.startswith(o + 'の') and len(name) > len(o) + 1), None)
    if owner:                                   # taken off first, because the Pokémon モノズ hides in "ナンジャモのズピカ"
        rest = one_pokemon(name[len(owner) + 1:])
        if rest:
            return f'{OWNER[owner]} {rest[0]}', rest[1]
    text = katakana(name)
    hit = next((s for s in LONGEST_FIRST if s[0] in text), None)
    if not hit:
        return None
    at = text.index(hit[0])
    front, back, words = name[:at].strip(), name[at + len(hit[0]):], []
    while front:
        owner = next((o for o in OWNER if front in (o + 'の', o)), None)
        if owner:
            words.append(OWNER[owner])
            break
        word = next((f for f in sorted(FRONT, key=len, reverse=True) if front.startswith(f)), None)
        if not word:
            return None
        words.append(FRONT[word])
        front = front[len(word):].strip()
    letter = re.fullmatch(r'\[(.)\]', back)             # Unown [A]
    english, shape = hit[1], '{}'
    if letter:
        english += f' [{letter[1]}]'
    elif back:
        shape = next((en for ja, en in AFTER if ja == back or ja.strip() == back.strip()), None)
        if not shape:
            return None
    return ' '.join(words + [shape.format(english)]), hit[2]


def pokemon(name):
    """The English name and Pokédex number, or None"""
    name = nf(name)
    if name in WHOLE:
        return WHOLE[name], None
    if '&' in name:                             # TAG TEAM and LEGEND cards show two or three
        kind = re.search(r'(GX|LEGEND)$', name)
        parts = [one_pokemon(p) for p in re.sub(r'(GX|LEGEND)$', '', name).split('&')]
        return (' & '.join(p[0] for p in parts) + (' ' + kind[1] if kind else ''), parts[0][1]) if all(parts) else None
    return one_pokemon(name)


def trainer(name):
    return TRAINERS.get(nf(name))


def tidy(name):
    """How the name is shown. The sources write some of the small symbols out as words."""
    name = re.sub(r'^mega(.+)EX$', r'M\1EX', name).replace('prismstar', '◇')
    return re.sub(r'\[(ギンガ|ジムリーダー|してんのう|フロンティアブレーン|チャンピオン|ムービー)\]', '', name)


# ---------- the sets from 2000 to 2006 ----------
# TCGdex has their names in machine translation, there and back again. The Pokédex number is right, though, so the
# Pokémon's name comes from that, and what kind of card it is from what's left of the name.
GARBLED = set('neo1 neo2 neo3 neo4 VS1 web1 E1 E2 E3 E4 E5 PCG1 PCG2 PCG3 PCG4 PCG5 PCG6 PCG7 PCG8 PCG9'.split())
GARBLED_OWNER = [
    (r'フォークナー|Falkner', 'ハヤト'), (r'Bugsy', 'ツクシ'), (r'ホイットニー|Whitney', 'アカネ'), (r'モーティ|Morty', 'マツバ'), (r'ジャスミン|Jasmine', 'ミカン'), (r'チャック|Chuck', 'シジマ'),
    (r'プライス|Pryce', 'ヤナギ'), (r'クレア|Clair', 'イブキ'), (r'Surge', 'マチス'), (r'サブリナ', 'ナツメ'), (r'ミスティ', 'カスミ'), (r'エリカ', 'エリカ'), (r'ジャニーン', 'アンズ'), (r'ブロック', 'タケシ'),
    (r'ブレイン', 'カツラ'), (r'ウィル', 'イツキ'), (r'コガ|Koga', 'キョウ'), (r'ブルーノ', 'シバ'), (r'カレン', 'カリン'), (r'ロケット|Rocket', 'ロケット団'), (r'ランス', 'ワタル'),
]
FORMS = {
    '日当たり': ('ポワルン 太陽の姿', 'Sunny Castform'), '雨の': ('ポワルン 雨水の姿', 'Rain Castform'), 'スノークラウド': ('ポワルン 雪雲の姿', 'Snow-cloud Castform'),
}
UNOWN = {'未作外': 'N', 'd': 'D', 'f': 'F', '未定のm': 'M', 'Unown u': 'U', 'a': 'A', 'k': 'K', 'b': 'B', 'yなしy': 'Y', 'l': 'L', 's': 'S', '未定のt': 'T', 'v': 'V', 'c': 'C', '未定のp': 'P', 'Q': 'Q', 'ZなしZ': 'Z', 'g': 'G', 'hなしh': 'H', 'w': 'W', '未作たx': 'X'}
MISSPELLED = {
    'ウィンディ': 'ウインディ', 'タッツ': 'タッツー', 'タケシサンド': 'タケシのサンド', 'ジョバンニのニドラン♀': 'サカキのニドラン♀', 'ジョバンニのニドラン♂': 'サカキのニドラン♂', '_____のチャンシー': '_____のラッキー', 'ナンジャモのズピカ': 'ナンジャモのズピカ',
    'エビワラーex': 'エビワラーex',
}


def garbled(card):
    """The real Japanese name (blank when nobody knows) and the English one, None when a rule can still find it."""
    set_id, name = card['folder'], re.sub(r'\s*-\d+/\d+$', '', nf(card['ja']))
    key = f"{set_id}-{card['no']}"
    if key in FIXES:
        en, ja = FIXES[key]
        return ja or TRAINERS_BACK.get(en, ''), en
    owner = next((o for pattern, o in GARBLED_OWNER if re.match(pattern, name)), None) if set_id == 'VS1' else None
    owners = "Rocket's" if owner == 'ロケット団' else OWNER.get(owner)
    machine = re.search(r'(?:テクニカルマシン|Technical Machine )(\d+)$', name)
    if machine and owner:
        return f'{owner}のわざマシン{machine[1]}', f'{owners} Technical Machine {machine[1]}'
    if not card['dex']:
        return ('', 'Buried Fossil') if name == '埋もれた化石' else (name, None)
    en, ja = SPECIES[card['dex'] - 1]
    delta, base = 'デルタ種' in name, re.sub(r'\s*\(?デルタ種\)?', '', name)
    if en == 'Castform':
        for start, both in FORMS.items():
            if base.startswith(start):
                return both
    late = set_id.startswith('PCG')
    star = late and bool(re.search(r'スター$|の星$| Star$', base)) and not re.search(r'OMASTAR|Omastar', base)
    ex = late and bool(re.search(r'(?i)[^a-z]ex$|エクス$', base))
    en_end = (' ☆' if star else ' ex' if ex else '') + (' δ' if delta else '')
    ja_end = ('☆' if star else 'ex' if ex else '') + (' δ-デルタ種' if delta else '')
    if owner:
        return f'{owner}の{ja}', f'{owners} {en}'
    if late and 'ホロンの' in base:
        return f'ホロンの{ja}', f"Holon's {en}"
    if set_id == 'PCG3' and re.match(r'ロケットの|Rocket', base):
        return f'ロケット団の{ja}{ja_end}', f"Rocket's {en}{en_end}"
    if set_id in ('neo2', 'neo4', 'web1', 'PCG3') and re.match(r'暗い|ダーク|Dark ', base) and not base.startswith('暗闇'):
        return f'わるい{ja}{ja_end}', f'Dark {en}{en_end}'
    if set_id in ('neo3', 'neo4') and re.match(r'輝く|Shining', base):
        return f'ひかる{ja}', f'Shining {en}'
    if set_id == 'neo4' and re.match(r'軽|ライト|光から光', base) and en != 'Raichu':
        return f'やさしい{ja}', f'Light {en}'
    if set_id == 'web1' and base.startswith('サーフィン'):
        return f'なみのり{ja}', f'Surfing {en}'
    if en == 'Unown' and base in UNOWN:
        return f'{ja}[{UNOWN[base]}]', f'{en} [{UNOWN[base]}]'
    return ja + ja_end, en + en_end


def both_names(card):
    """(Japanese, English or None) for a card from TCGdex"""
    ja, en = garbled(card) if card['folder'] in GARBLED else (nf(card['ja']), None)
    return MISSPELLED.get(ja, ja), en

#!/usr/bin/env python3
"""Compare how many cards every set should have with how many the site has, and list the gaps.

    python scripts/check_sets.py              the sets that aren't right
    python scripts/check_sets.py --all        every set
    python scripts/check_sets.py --offline    only what can be checked without the internet

It changes nothing. What a set should have comes from four places:

    by hand    the counts per group in scripts/overrides.json, taken from card lists on the web
    TCGdex     its total for the set
    GitHub     every card in PokemonTCG/pokemon-tcg-data, a second list to compare with (English sets only)
    numbers    a number that's skipped, like a 35 that isn't there when there's a 34 and a 36

A card you find that way can go in scripts/overrides.json, if a real card list has it. Needs Python 3.9 or newer, nothing
else. Takes about ten seconds.
"""
import argparse
import collections
import re
import sys
from concurrent.futures import ThreadPoolExecutor

from build_english import BROKEN, BY_NAME, GITHUB, github_set, number, plain, read
from common import ask, overrides, read_list

NAMES = {'en': 'English', 'ja': 'Japanese'}
# The Unown of EX Unseen Forces are a set of their own here, and part of it on GitHub.
ELSEWHERE = {'ex10': 'exu', 'exu': 'ex10'}


def count_groups(s, cards):
    """How many cards are in each group: the main set, secret rares, the RGB Mews, and every part from another set.
    js/groups.js does this for the site, with more groups."""
    out, official = collections.Counter(), s['cardCount']['official']
    for no, _, rarity in cards[s['id']]:
        if no in s.get('alternates', []):
            out['alternates'] += 1
        elif re.match('rgb', rarity, re.I):
            out['rgb'] += 1
        else:
            out['secret' if no.isdigit() and official and int(no) > official else 'main'] += 1
    for part in s.get('parts', []):
        out[part['set']] = sum(1 for no, *_ in cards.get(part['set'], []) if no in part.get('cards', [no]))
    return out


def skipped(s, numbers):
    """Numbers that aren't there, up to the last one or the total printed on the cards. For TG01 and the like, from the
    first one there is."""
    found, out = collections.defaultdict(dict), []
    for no in numbers:
        m = re.fullmatch(r'([A-Z]*)(\d+)[a-z]?', no)            # Aquapolis has a 50a and a 50b, and no 50
        if m:
            found[m[1]][int(m[2])] = m[2]
    for letters, there in found.items():
        width = max(map(len, there.values())) if any(text.startswith('0') for text in there.values()) else 0
        last, end = min(there) - 1 if letters else 0, [] if letters else [(s['cardCount']['official'] or 0) + 1]
        for n in sorted([*there, *end]):
            if n - last <= 100:                                 # one promo is numbered 500, and nothing before it is missing
                out += [letters + str(k).zfill(width) for k in range(last + 1, n)]
            last = max(last, n)
    return out if len(out) < len(numbers) else []               # Japanese sets from 2006 are numbered through, over all sets


def ranges(numbers):
    """['35', '36', '37', '40'] -> '35-37, 40'"""
    out = []
    for no in numbers:
        m, last = re.fullmatch(r'(\D*)(\d+)', no), out[-1] if out else None
        if m and last and last[2] == m[1] and last[3] + 1 == int(m[2]):
            last[1], last[3] = no, int(m[2])
        else:
            out.append([no, no, m[1] if m else None, int(m[2]) if m else -9])
    return ', '.join(a if a == b else f'{a}-{b}' for a, b, *_ in out)


def github_lists(sets, pool):
    """set ID -> the cards of that set on GitHub: [(number, name)]. A set it doesn't have isn't in there."""
    theirs = read(f'{GITHUB}/sets/en.json')
    by_id, by_name = {s['id']: s for s in theirs}, {plain(s['name']): s['id'] for s in theirs}
    where = {s['id']: found for s in sets if (found := github_set(s['id'], s['name'], by_id, by_name))}
    files = sorted(set(where.values()))
    found = dict(zip(files, pool.map(lambda f: [(c['number'], c['name']) for c in read(f'{GITHUB}/cards/en/{f}.json')], files)))
    return {s: found[f] for s, f in where.items()}


def check(language, offline, pool):
    """[(set, cards we have, cards there should be, [what's wrong], the counts made by hand)]"""
    sets, cards = read_list(language)
    fixes, sets, out = overrides(language), [s for s in sets if not s.get('hidden')], []
    totals = {} if offline else {s['id']: s['cardCount']['total'] for s in ask(f'/{language}/sets')}
    github = {} if offline or language != 'en' else github_lists(sets, pool)
    for s in sets:
        numbers = [no for no, *_ in cards[s['id']]]
        have, total = len(numbers), totals.get(s['id'], s['cardCount']['total'])
        if not have:
            out.append((s, 0, total, ['no card list at all'], {}))
            continue
        wrong, should, groups = [], have, count_groups(s, cards)
        by_hand = fixes.get(s['id'], {}).get('expected', {})
        wrong += [f'by hand: {group} should have {n} cards, and has {groups[group]}' for group, n in by_hand.items() if groups[group] != n]
        if gone := skipped(s, numbers):
            blank = sum(no.startswith('jp') for no in numbers)
            wrong.append(f'numbers: no {ranges(gone)}' + (f', but {blank} cards here have no number' if blank else ''))
            should = have + len(gone)
        if s['id'] in github:
            ours = {number(no) for i in (s['id'], ELSEWHERE.get(s['id'])) for no, *_ in cards.get(i, [])}
            lost = [f'{no} {name}' for no, name in github[s['id']] if not {number(no), number(no) + 'a'} & ours] if s['id'] not in BY_NAME else ['more cards'] * (len(github[s['id']]) - have)
            if lost:
                wrong.append(f'GitHub: also has {", ".join(lost[:12])}' + (f' and {len(lost) - 12} more' if len(lost) > 12 else ''))
                should = max(should, have + len(lost))
        if total > have:
            wrong.append(f'TCGdex: says {total}')
            should = max(should, total)
        out.append((s, have, should, wrong, {group: groups[group] for group in by_hand}))
    return out


def main():
    options = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    options.add_argument('--all', action='store_true', help='print every set, also the ones that are right')
    options.add_argument('--offline', action='store_true', help='don’t ask TCGdex and GitHub')
    options = options.parse_args()
    sys.stdout.reconfigure(encoding='utf-8')
    pool, broken = ThreadPoolExecutor(16), False
    for language in ('en', 'ja'):
        try:
            rows = check(language, options.offline, pool)
        except BROKEN as error:
            sys.exit(f'Couldn’t get the other lists ({error}). Try again, or add --offline.')
        bad = [row for row in rows if row[3]]
        print(f'\n{NAMES[language]}: {len(rows)} sets, {sum(row[1] for row in rows):,} cards. {len(rows) - len(bad)} sets are complete, {len(bad)} have gaps' + (':' if bad or options.all else '.'))
        print(f'\n  {"set":<11}{"name":<42}{"has":>5}{"should":>8}')
        for s, have, should, wrong, _ in rows if options.all else bad:
            print(f'  {s["id"]:<11}{s["name"][:40]:<42}{have:>5}{should:>8}' + ''.join(f'\n  {"":<11}{text}' for text in wrong))
        for s, *_, by_hand in rows:
            if by_hand:
                size, promos = s.get('size') or s['cardCount']['total'], any(part['kind'] == 'promo' for part in s.get('parts', []))
                print(f'\n  By hand, {s["name"]}: ' + ', '.join(f'{group} {n}' for group, n in by_hand.items()) + (f'. Without the promos that makes {size}.' if promos else '.'))
        broken |= any(text.startswith('by hand') for *_, wrong, _ in rows for text in wrong)
    sys.exit(broken)


if __name__ == '__main__':
    main()

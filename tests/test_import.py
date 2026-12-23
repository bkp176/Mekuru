#!/usr/bin/env python3
"""Tests for the scripts that make the card lists, and for the lists themselves.

    python tests/test_import.py

Needs Python 3.9 or newer, nothing else, and no internet. It writes only to a temporary folder. The tests for the site
itself are in tests/index.html: open that in a browser.
"""
import copy
import json
import pathlib
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / 'scripts'))
import check_sets  # noqa: E402
import common  # noqa: E402

LISTS = {language: common.read_list(language) for language in ('en', 'ja')}
FIXES = {'x1': {'cards': {'R': {'number': 'R/RGB', 'order': 1}, '002': {'name': 'Right name', 'rarity': 'RGB Rare'}},
                'add': [{'number': '004', 'name': 'Not in the source', 'rarity': 'Common'}, {'number': 'TG01', 'name': 'Letters'}]}}


def source(*extra):
    """What the source says about a made-up set: a rarity nobody knows, one card without any, and a number that isn't one."""
    rows = [('001', 'One', 'Common'), ('002', 'Wrong name', 'Common'), ('003', 'Three', 'Hyper Mega Rare Nobody Heard Of'), ('R', 'Mew ex', ''), *extra]
    return [{'no': no, 'name': name, 'rarity': rarity} for no, name, rarity in rows]


class Corrections(unittest.TestCase):
    """scripts/overrides.json is used again on every import, so nothing in it can get lost."""

    def test_added_and_corrected(self):
        rows = source()
        self.assertEqual(common.correct('x1', rows, FIXES), [])
        cards = {row['no']: (row['name'], row['rarity']) for row in rows}
        self.assertEqual(cards['002'], ('Right name', 'RGB Rare'))
        self.assertEqual(cards['004'], ('Not in the source', 'Common'))
        self.assertEqual(cards['TG01'], ('Letters', ''))
        self.assertEqual(len(rows), 6)

    def test_the_same_after_every_import(self):
        first, second, fixes = source(), source(), copy.deepcopy(FIXES)
        common.correct('x1', first, FIXES)
        common.correct('x1', second, FIXES)
        self.assertEqual(first, second)
        self.assertEqual(FIXES, fixes, 'the corrections themselves changed')

    def test_the_source_has_it_by_now(self):
        rows = source(('004', 'From the source', 'Rare'))
        self.assertEqual(common.correct('x1', rows, FIXES), ['x1-004'])
        self.assertEqual([row['name'] for row in rows if row['no'] == '004'], ['From the source'])

    def test_unknown_rarity_and_no_rarity_stay(self):
        rows = source()
        common.correct('x1', rows, FIXES)
        self.assertEqual([row['rarity'] for row in rows if row['no'] in ('003', 'R')], ['Hyper Mega Rare Nobody Heard Of', ''])

    def test_a_correction_for_a_card_that_is_not_there_stops_it(self):
        with self.assertRaises(SystemExit):
            common.correct('x1', [row for row in source() if row['no'] != 'R'], FIXES)


class Numbers(unittest.TestCase):
    """A number is only text. What comes first is decided apart from it."""

    def test_order(self):
        numbers = ['TG10', 'R', '10', '2', 'TG02', '101a', '101', 'G', '1']
        fix = {'cards': {'R': {'order': 1}, 'G': {'order': 2}}}
        self.assertEqual(sorted(numbers, key=lambda no: (common.place(no, fix), common.natural(no))), ['1', '2', '10', '101', '101a', 'R', 'G', 'TG02', 'TG10'])

    def test_written_and_read_back(self):
        numbers = ['001', '002', 'R', 'TG01', 'TG02', '100a', '7', '%3F']
        rows = [{'no': no, 'name': f'Card {i % 3}', 'rarity': '' if i % 2 else 'Odd one', 'versions': '', 'own': i < 4, 'twin': ('x9', '5') if i > 5 else None} for i, no in enumerate(numbers)]
        js = common.JS
        with tempfile.TemporaryDirectory() as folder:
            try:
                common.JS = pathlib.Path(folder)
                common.save_cards('cards-en.js', 'x.py', 'About', 'CARDS_EN', {'x1': rows}, {'x1': 'x'})
                common.save('sets.js', 'x.py', 'About', 'SETS', '[{"id":"x1"}]')
                sets, cards = common.read_list('en')
            finally:
                common.JS = js
        self.assertEqual(sets, [{'id': 'x1'}])
        self.assertEqual(cards['x1'], [(row['no'], row['name'], row['rarity']) for row in rows])

    def test_gaps_are_found(self):
        s = {'cardCount': {'official': 8}}
        self.assertEqual(check_sets.ranges(check_sets.skipped(s, ['1', '2', '5', '6', 'R'])), '3-4, 7-8')
        self.assertEqual(check_sets.skipped(s, [str(n) for n in range(1, 12)]), [])


class Lists(unittest.TestCase):
    """The lists that are in js/ now"""

    def test_30th_celebration(self):
        sets, cards = LISTS['en']
        s = next(s for s in sets if s['id'] == '30th')
        self.assertEqual(dict(check_sets.count_groups(s, cards)), {'main': 128, 'secret': 30, 'rgb': 3, '30th-c': 30, 'mee': 8, 'mep': 17})
        self.assertEqual(s['size'], 199)
        self.assertEqual({no: s['printed'][no] for no in 'RGB'}, {'R': 'R/RGB', 'G': 'G/RGB', 'B': 'B/RGB'})
        self.assertEqual([no for no, *_ in cards['30th']][-3:], ['R', 'G', 'B'])

    def test_every_card_has_its_own_id(self):
        for language, (sets, cards) in LISTS.items():
            ids = [f'{set_id}-{no}' for set_id, rows in cards.items() for no, *_ in rows]
            self.assertGreater(len(ids), 20000)
            self.assertEqual(len(ids), len(set(ids)), f'two cards with one ID ({language})')
            self.assertTrue(all(no and name for rows in cards.values() for no, name, _ in rows), 'a card without a number or a name')

    def test_japanese_cards_have_a_japanese_picture_or_none(self):
        """= is the card's own picture. Anything else would be the one of an English card (js/cards.js says how it's written)."""
        data = json.loads((common.JS / 'cards-ja.js').read_text(encoding='utf-8').split(' = ', 1)[1].rstrip().rstrip(';'))
        pictures = {set_id: [card.split(',')[3] for card in line.split(';')] for set_id, line in data['sets'].items() if line}
        wrong = [set_id for set_id, found in pictures.items() if set(found) - {'', '='}]
        self.assertEqual(wrong, [], 'these sets show pictures of English cards')
        self.assertGreater(sum(found.count('=') for found in pictures.values()), 4000)
        self.assertEqual(sorted(data['folders']), sorted(set_id for set_id, found in pictures.items() if '=' in found))

    def test_counts_made_by_hand(self):
        for language, (sets, cards) in LISTS.items():
            fixes = common.overrides(language)
            for s in sets:
                for group, n in fixes.get(s['id'], {}).get('expected', {}).items():
                    self.assertEqual(check_sets.count_groups(s, cards)[group], n, f"{s['id']}: {group}")

    def test_added_by_hand_is_in_there(self):
        for language, (sets, cards) in LISTS.items():
            for set_id, fix in common.overrides(language).items():
                there = {no for no, *_ in cards.get(set_id, [])}
                lost = [card['number'] for card in fix.get('add', []) if card['number'] not in there]
                self.assertEqual(lost, [], f'{set_id}: run the import again')

    def test_every_correction_says_where_it_is_from(self):
        for language in LISTS:
            for set_id, fix in common.overrides(language).items():
                self.assertTrue('hide' in fix or fix.get('sources') and fix.get('checked'), f'{set_id} has no sources')


if __name__ == '__main__':
    unittest.main()

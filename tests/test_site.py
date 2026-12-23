#!/usr/bin/env python3
"""Tests for what has to match between the site's files.

    python tests/test_site.py

Needs Python 3.9 or newer, nothing else, and no internet. It only reads.
"""
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent


def read(name):
    return (ROOT / name).read_text(encoding='utf-8')


def contrast(a, b):
    """How well one color can be read on another, from 1 to 21 (WCAG)."""
    def light(color):
        parts = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        r, g, b = [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in parts]
        return .2126 * r + .7152 * g + .0722 * b
    high, low = sorted([light(a), light(b)], reverse=True)
    return (high + .05) / (low + .05)


class Backgrounds(unittest.TestCase):
    def test_the_database_allows_the_patterns_the_site_has(self):
        allowed = re.search(r"background ->> 'pattern' in \(([^)]*)\)", read('supabase/schema.sql')).group(1)
        look = read('js/look.js')
        drawn = re.findall(r"^    (\w+): \['", look[look.index('const PATTERNS = {'):], re.M)
        self.assertEqual(sorted(re.findall(r"'(\w+)'", allowed)), sorted(drawn))
        self.assertEqual(len(drawn), 9)

    def test_the_default_colors_can_be_read(self):
        root = re.search(r':root\{(.*?)\n\}', read('styles.css'), re.S).group(1)
        color = dict(re.findall(r'--([\w-]+):(#[0-9a-f]{6})', root))
        look = re.search(r"DEFAULT = \{ color: '(#[0-9a-f]{6})'", read('js/look.js')).group(1)
        self.assertEqual(color['bg'], look)
        page = [color[name] for name in ('bg', 'raise', 'high', 'glow', 'tabs')]
        for words in ('text', 'soft', 'brass', 'bad', 'up'):
            for behind in page:
                self.assertGreaterEqual(contrast(color[words], behind), 4.5, f'--{words} on {behind}')

    def test_the_background_is_there_before_the_page_is_drawn(self):
        for page in ('index.html',):
            head = read(page).split('</head>')[0]
            self.assertLess(head.index('name="theme-color"'), head.index('src="js/look.js"'), page)
            self.assertLess(head.index('src="js/look.js"'), head.index('href="styles.css"'), page)


if __name__ == '__main__':
    unittest.main()

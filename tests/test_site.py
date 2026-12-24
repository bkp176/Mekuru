#!/usr/bin/env python3
"""Tests for what has to match between the site's files.

    python tests/test_site.py

Needs Python 3.9 or newer, nothing else, and no internet. It only reads.
"""
import datetime
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
LEGAL = ['terms.html', 'privacy.html', 'copyright.html', 'credits.html', 'contact.html']     # in the order of the footer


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

    def test_the_logo_is_the_same_everywhere(self):
        logo = re.search(r'aria-label="Mekuru">(<svg.*?</svg>)</a>', read('index.html')).group(1)
        for page in LEGAL:
            self.assertIn(f'<a class="brand" href="./#/" aria-label="Mekuru">{logo}</a>', read(page), page)
        turning = re.search(r'class="turning" d="([^"]*)"', logo).group(1)
        self.assertIn(turning, read('icon.svg'))

    def test_every_icon_is_there_in_its_size(self):
        size = lambda name: tuple(int.from_bytes((ROOT / name).read_bytes()[i:i + 4], 'big') for i in (16, 20))
        for icon in json.loads(read('manifest.webmanifest'))['icons']:
            self.assertEqual('%dx%d' % size(icon['src']), icon['sizes'], icon['src'])
        self.assertEqual(size('apple-touch-icon.png'), (180, 180))
        self.assertEqual(size('share.png'), (1200, 630))

    def test_the_background_is_there_before_the_page_is_drawn(self):
        for page in ['index.html'] + LEGAL:
            head = read(page).split('</head>')[0]
            self.assertLess(head.index('name="theme-color"'), head.index('src="js/look.js"'), page)
            self.assertLess(head.index('src="js/look.js"'), head.index('href="styles.css"'), page)


class FirstPage(unittest.TestCase):
    def test_the_examples_are_full_pages_of_real_cards(self):
        """The AI made them. This only checks that nothing in them was broken since."""
        app, facts = read('js/app.js'), json.loads(read('supabase/facts/cards.json'))
        pictured = {card[0] for card in facts['cards'] if card[facts['columns'].index('pictured')]}
        found = re.findall(r"^  \{ name: '[^']+', say: '([^']+)', cols: (\d), rows: (\d), cards: '([^']+)'", app[app.index('const EXAMPLES = ['):], re.M)
        self.assertEqual(len(found), 4)
        for say, cols, rows, cards in found:
            cards = cards.split(' ')
            self.assertEqual(len(cards), int(cols) * int(rows), say)
            self.assertEqual(len(set(cards)), len(cards), say)
            self.assertLessEqual(set(cards), pictured, say)


class LegalPages(unittest.TestCase):
    def test_the_footer_is_the_same_everywhere(self):
        footer = re.search(r'<footer>.*?</footer>', read('index.html'), re.S).group()
        self.assertEqual(re.findall(r'href="([^"]*)"', footer), LEGAL)
        for page in LEGAL:
            self.assertIn(footer, read(page), page)

    def test_the_menu_is_the_one_of_the_site(self):
        app = read('js/app.js')
        icons = dict(re.findall(r"(\w+): '(M[^']*)'", app[app.index('const I = {'):].split('\n')[0]))
        menu = [(f'./#/{to}', icons[icon], name) for to, name, icon in re.findall(r"\['(\w*)', (?:S\.user \|\| !sb \? )?'([\w ]+)'(?: : 'Sign up')?, I\.(\w+)\]", app[app.index('function nav()'):])]
        self.assertEqual(len(menu), 4)
        for page in LEGAL:
            nav = re.search(r'<nav.*?</nav>', read(page), re.S).group()
            self.assertEqual(re.findall(r'<a href="([^"]*)"><svg[^>]*><path d="([^"]*)"/></svg>([^<]*)</a>', nav), menu, page)

    def test_every_link_leads_somewhere(self):
        for page in ['index.html'] + LEGAL:
            for link in re.findall(r'(?:href|src)="([^"]*)"', read(page)):
                if link.startswith(('https://', 'mailto:', './#/', '#/')):
                    continue
                name, _, part = link.partition('#')
                self.assertTrue((ROOT / (name or page)).is_file(), f'{page}: {link}')
                if part:
                    self.assertIn(f'id="{part}"', read(name or page), f'{page}: {link}')

    def test_there_is_one_contact_address(self):
        links = {page: re.findall(r'<a href="mailto:([^"]*)">([^<]*)</a>', read(page)) for page in LEGAL}
        self.assertEqual(sum(read(page).count('mailto:') for page in LEGAL), sum(map(len, links.values())), links)
        self.assertTrue(all(to == words for found in links.values() for to, words in found), links)
        self.assertLessEqual(len({to for found in links.values() for to, _ in found}), 1, links)

    def test_every_license_is_linked_from_the_credits(self):
        linked = re.findall(r'href="licenses/([^"]*)"', read('credits.html'))
        self.assertEqual(sorted(linked), sorted(file.name for file in (ROOT / 'licenses').iterdir()))

    def test_what_still_has_to_be_filled_in_is_marked(self):
        for page in LEGAL:
            gaps = re.findall(r'\[[^\]]*\]', read(page))
            self.assertEqual(gaps, re.findall(r'<mark>(\[[^\]]*\])</mark>', read(page)), page)
            self.assertLessEqual(set(gaps), {'[LEGAL OWNER NAME]', '[CONTACT EMAIL]', '[COUNTRY/STATE]', '[MINIMUM AGE]'}, page)

    def test_every_page_has_its_date(self):
        for page in LEGAL:
            day, words = re.search(r'Last updated: <time datetime="([\d-]*)">([^<]*)</time>', read(page)).groups()
            self.assertEqual(datetime.date.fromisoformat(day).strftime('%B {}, %Y').format(int(day[-2:])), words, page)


class Privacy(unittest.TestCase):
    """If one of these fails, the site now stores, keeps, shows or contacts something new. Say so in privacy.html, change its
    date, and only then add it here."""

    def test_what_the_database_stores_about_people(self):
        tables = dict(re.findall(r'^create table if not exists public\.(\w+) \((.*?)^\);', read('supabase/schema.sql'), re.S | re.M))
        self.assertEqual({table: re.findall(r'^  (?!primary key)(\w+) ', columns, re.M) for table, columns in tables.items()}, {
            'profiles': ['id', 'display_name', 'has_paid', 'background', 'created_at'],
            'binders': ['id', 'user_id', 'name', 'color', 'page_cols', 'page_rows', 'share_id', 'share_values', 'goal', 'created_at'],
            'cards': ['id', 'user_id', 'binder_id', 'card_id', 'lang', 'name', 'number', 'set_id', 'set_name', 'set_total', 'image',
                      'position', 'finish', 'grader', 'grade', 'cert', 'custom_usd', 'prices', 'missing', 'quantity', 'created_at'],
            'shared_pages': ['id', 'user_id', 'name', 'color', 'page_cols', 'page_rows', 'cards', 'created_at'],
            'ai_runs': ['id', 'user_id', 'kind', 'usd', 'ok', 'at'],
            # these three are about cards, not people
            'card_facts': ['card_id', 'name', 'key', 'set_id', 'set_name', 'rarity', 'kind', 'types', 'artist', 'picture', 'pictured', 'shows', 'colors', 'tries', 'batch', 'sent_at', 'words'],
            'prices': ['lang', 'card_id', 'source', 'prices', 'checked_at', 'due_at'],
            'price_days': ['lang', 'card_id', 'day', 'prices']})
        later = re.findall(r'^alter table public\.(\w+) add column if not exists (\w+) ', read('supabase/schema.sql'), re.M)
        new = {(table, column) for table, column in later if column not in re.findall(r'^  (\w+) ', tables[table], re.M)}
        # guest: the scrambled address of someone without an account. fresh: whether it was for a new page
        self.assertEqual(new, {('ai_runs', 'guest'), ('ai_runs', 'fresh')})

    def test_a_guest_s_address_is_scrambled_and_goes_away(self):
        picks, server, jobs = read('supabase/functions/_shared/picks.js'), read('supabase/functions/_shared/server.js'), read('supabase/schedule.sql')
        self.assertIn('return scramble(', picks[picks.index('function guest('):])
        self.assertIn("name: 'HMAC', hash: 'SHA-256'", server[server.index('scramble'):])
        self.assertNotRegex(read('supabase/functions/page-ai/index.js'), r'cf-connecting-ip|x-forwarded-for')
        time, days = re.search(r"'mekuru-old-guests', '([^']*)', \$\$\s*update public\.ai_runs set guest = '' where guest <> '' and at < now\(\) - interval '(\d+) days'", jobs).groups()
        self.assertRegex(time, r'^\d+ \d+ \* \* \*$')          # once a day, so it's gone a day after that at the latest
        self.assertIn(f'The scrambled address is deleted within {int(days) + 1} days', read('privacy.html'))
        self.assertIn(f'within {int(days) + 1} days', read('README.md'))

    def test_what_a_shared_binder_shows(self):
        sql = read('supabase/schema.sql')
        shared = sql[sql.index('function public.get_shared_binder'):].split('$$')[1]
        always, _, only_with_values = shared.partition('case when b.share_values')
        self.assertEqual(re.findall(r"'(\w+)', (?:[bc]\.|\(|coalesce)", always), [
            'name', 'color', 'page_cols', 'page_rows', 'share_values', 'goal', 'owner', 'cards', 'id', 'card_id', 'lang', 'name', 'number',
            'set_id', 'set_name', 'set_total', 'image', 'position', 'finish', 'grader', 'grade', 'missing', 'quantity'])
        self.assertEqual(re.findall(r"'(\w+)', (?:[bc]\.|\(|coalesce)", only_with_values), ['custom_usd', 'prices'])

    def test_what_a_link_to_a_page_shows(self):
        sql = read('supabase/schema.sql')
        shared = sql[sql.index('function public.get_shared_page'):].split('$$')[1]
        self.assertEqual(re.findall(r"'(\w+)', (?:\w\.|\()", shared), ['name', 'color', 'page_cols', 'page_rows', 'cards', 'owner'])
        table = sql[sql.index('create table if not exists public.shared_pages'):]
        self.assertRegex(table[:table.index(');')], r'user_id .*references auth\.users.* on delete cascade')          # deleting an account deletes its links
        self.assertRegex(sql, r'alter table public\.shared_pages enable row level security')

    def test_an_image_of_a_page_stays_in_the_browser(self):
        code = read('js/snap.js')
        self.assertEqual(re.findall(r'\bfetch\((\w+)', code), ['url'])          # only the pictures of the cards
        self.assertNotRegex(code, r"method:|body:|sendBeacon|XMLHttpRequest|\bS\.")

    def test_what_stays_in_the_browser(self):
        kept = set()
        for file in (ROOT / 'js').glob('*.js'):
            kept.update(re.findall(r"'mekuru\.([\w-]+)'|(?:mem|memory)\.set\('([\w-]+)'", file.read_text(encoding='utf-8')))
        self.assertEqual({a or b for a, b in kept}, {'guest', 'look', 'recent', 'binder', 'pages', 'emptied', 'lang', 'ways', 'euro', 'euro-at', 'ai', 'chat', 'chat-guest', 'after'})

    def test_what_the_ai_gets(self):
        """The text of a question to the AI has nothing in it about who asks."""
        shared, picks = read('supabase/functions/_shared/server.js'), read('supabase/functions/_shared/picks.js')
        binder, page = read('supabase/functions/binder-ai/index.js'), read('supabase/functions/page-ai/index.js')
        server = shared + picks + binder + page
        asked = re.findall(r"gpt\('responses', \{(.*?)\}\);", server)
        self.assertEqual(asked, [" model: MODEL, instructions: system, input: text, text: { format }, reasoning: { effort }, max_output_tokens: out, store: false "])
        texts = [code[m.start():code.index(end, m.start())] for code, end in ((binder, 'return ask(user'), (page, 'return put(who')) for m in re.finditer(r'const (?:text|must) =', code)]
        self.assertEqual(len(texts), 3)          # a binder, what a message is about, and a page
        for text in texts:
            self.assertNotRegex(text, r'\b(?:user|email|req|who|guest)\b')

    def test_the_limits_are_in_the_readme(self):
        page, readme = read('supabase/functions/page-ai/index.js'), read('README.md')
        for name in ('MESSAGES_A_DAY', 'MESSAGES_A_MONTH', 'DOLLARS_A_MONTH'):
            most = re.search(name + r' = (\d+)', page)[1]
            self.assertIn(f'`{name}` ({most})', readme)
        guests = re.findall(r'\b(GUEST_\w+) = ([\d.]+)', page)
        self.assertEqual(len(guests), 5)
        for name, most in guests:
            self.assertIn(f'`{name}` ({most})', readme)
        self.assertLess(float(dict(guests)['GUEST_DOLLARS_A_MONTH']), float(re.search(r'DOLLARS_A_MONTH = (\d+)', page)[1]))

    def test_who_is_contacted(self):
        names = {'assets.tcgdex.net': 'TCGdex', 'api.tcgdex.net': 'TCGdex', 'api.frankfurter.dev': 'Frankfurter', 'images.pokemontcg.io': 'images.pokemontcg.io', 'images.scrydex.com': 'images.scrydex.com',
                 'www.tcgplayer.com': 'TCGplayer', 'www.pricecharting.com': 'PriceCharting', 'www.ebay.com': 'eBay', 'www.psacard.com': 'PSA'}
        found = set()
        for file in (ROOT / 'js').glob('*.js'):
            code = re.sub(r'^\s*//.*$', '', file.read_text(encoding='utf-8'), flags=re.M)
            found.update(re.findall(r'https://([\w.-]+)', code))
        self.assertEqual(found, set(names))
        for file in ['index.html', 'styles.css'] + LEGAL:          # these load nothing from anywhere else
            self.assertNotRegex(read(file), r'(?:src="|url\(["\']?|<link[^>]*href=")https?:', file)
        for name in set(names.values()) | {'Cardmarket', 'Netlify', 'Supabase', 'Google', 'OpenAI'}:
            self.assertIn(name, read('privacy.html'))
        self.assertRegex(read('config.js'), r"supabaseUrl: 'https://\w+\.supabase\.co'")


if __name__ == '__main__':
    unittest.main()

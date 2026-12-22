# Mekuru

An online binder for a trading card collection. English and Japanese cards, phone and computer.

The name is from めくる, Japanese for flipping a page or a card. To change it, edit `config.js`, `index.html` and `manifest.webmanifest`.

## 1. Try it (no setup)

Open `index.html` in a browser. Cards are saved in that browser only.

If you downloaded a zip on Windows, right-click it and choose **Extract All** first. It won't work from inside the zip.

## 2. Turn on accounts (Supabase, free to start)

1. Make a project at supabase.com. Save the database password somewhere safe.
2. Open **SQL Editor**, paste in all of `supabase/schema.sql`, press **Run**.
3. In the project's API settings, copy the **Project URL** and the **publishable** (or "anon") key into `config.js`.
   Those two are fine to have in Git. The **secret** (or "service_role") key is not: it lets anyone read and
   change everyone's cards. Never put it in this project.
4. While testing, turn off **Confirm email** in the Email sign-in settings. Supabase's built-in email only
   sends to your own team, so anyone else would never get their confirmation.

## 3. Put it online

Connect this repo to a static host such as Cloudflare Pages or Netlify. Leave the build command empty and
publish the main folder. After that, every push updates the site.

Two things to know about Netlify's free plan:

- Keep the GitHub repo public. Pushes from a private one were blocked with "Unrecognized Git contributor".
- New projects are private, so only you can open the site. To let everyone in, change it under
  **Project configuration > General > Visitor access > Project visibility**.

Then in Supabase under **Authentication > URL Configuration**, set the Site URL to your web address
and add `https://your-address/**` to the redirect URLs. Password reset links need this.

On a phone, open the site and choose "Add to Home Screen" to get it as an icon.

**Updating later:** if `supabase/schema.sql` changed, run the whole file again in the SQL Editor *before* the new
version goes live. It adds what's missing and leaves everyone's cards alone. If the site goes live first, some things
won't save for signed-in people until you do.

## 4. Before strangers use it

- Connect your own email sender (custom SMTP) in Supabase, then turn **Confirm email** back on.
- Free Supabase projects pause after about a week without activity.
- Write a privacy policy. You are storing emails.
- Check the rules on using card images and names, and on showing price data, before charging money.

## Binders

A new binder starts empty or with a whole set. With a set, the pages fill themselves, with one of these:

- **One of each card**
- **Master set:** also the reverse holos, and patterns like Poké Ball and Master Ball
- **Grandmaster set:** also every other version, like 1st Edition, cosmos holo and stamped cards

Only the ones that make a difference for that set are offered. What counts as which is decided in `js/versions.js`.

People who are still collecting tap the cards they have. The rest stay faded: they keep their pocket but don't count
toward the value.

**Add many**, on a set's page and in search, adds as many cards as you like in one go. On a computer, hold Shift to pick
everything in between.

## Searching

People can type a name, a set, a number, or any mix: `umbreon evolving skies`, `OBF 125`, `4/102`, `charizard SIR`.
Spelling mistakes are fixed, and words the card data doesn't know are ignored, and the page says which.
Nicknames (Moonbreon), rarity short forms (SIR) and words to skip (alt art) are lists at the top of `js/search.js`.

Japanese cards can be found by their English name, their Japanese name, or a set code like `SV8a`.

To leave Japanese cards out, set `japanese: false` in `config.js`. Japanese cards people already saved always show.

## Cards, pictures and logos

The site has its own list of every card, so search and sets work right away. In December 2026 it had:

| | English | Japanese |
|---|---|---|
| Sets | 206 | 207 |
| Cards | 21,439 | 21,019 |
| With their own picture | 20,700 | 4,006 |
| Showing another card with the same art | 446 | 16,007 |
| Without a picture | 293 | 1,006 |

- **English:** most pictures come from TCGdex. For 900 cards it had none or a dead link, so those are links from the
  `pokemon-tcg-data` project. Some reprints show the card they were first printed as.
- **Japanese:** a card without its own picture shows the English card with the same art, and says so when you open it.
- **Without a picture:** a plain card with the name, number and set.

Every set has a logo. 178 English sets show the real one. No free collection has one for the other 28, or for any
Japanese set, so the ones in `logos/` were drawn for this site.

Some Japanese starter decks aren't in the list, and a few sets are there without their cards, like four Japanese ones from
2003 and 2004. People can add missing cards themselves with "Add it yourself".

The pictures sit on other people's servers (`assets.tcgdex.net`, `images.pokemontcg.io` and `images.scrydex.com`). If one
goes away, its cards go back to the plain version and nothing else breaks.

### When a new set comes out

It shows up by itself once TCGdex has it. To give it a place in the site's own list, run these and commit what changed
in `js/`:

    python scripts/build_english.py
    python scripts/build_japanese.py

They need Python 3.9 or newer and git. The first run downloads about 300 MB into `scripts/.cache`, which stays out of Git.
They try every picture link and leave out dead ones, so give them a few minutes.

A new Japanese set also needs a line in `scripts/japanese/sets.txt` with its English name and what goes on its logo. Then:

    pip install fonttools
    python scripts/logos/draw.py

## Prices

Prices come from TCGplayer in dollars or, for cards that only have a euro price, from Cardmarket. Each version of a card has
its own. Japanese cards only have Cardmarket prices, and many of the older ones have none.

They aren't live to the minute. TCGdex passes them on, and gets new ones once a day. The site checks again when a price is
more than a day old, or more than an hour old when someone opens the card, and shows the day it's from. The links under
a price go to TCGplayer, Cardmarket and sold listings on eBay, for what the card goes for right now.

One visit looks up at most 500 cards, and only cards people have, not the ones they still need.

Euro prices are turned into dollars and marked with ≈. The exchange rate comes from [Frankfurter](https://frankfurter.dev),
which is free and needs no key. It's only asked for when a card needs it, at most once a day. If it can't be reached,
the last known rate is used, or `dollarsPerEuro` in `config.js` if there isn't one yet.

## Kept on each device

The page each binder was last on, and recent searches, stay in that browser. They aren't part of the account.

## Covers

Each cover color is a material: silk, denim, leather, linen, waves, corduroy or nylon. Only the color is saved with a binder.
The pictures in `textures/` are see-through light and shadow, so the color shows through from underneath.

To add one: put a repeating 256-pixel picture in `textures/`, name it in `styles.css` next to `.silk`, and add a line to
`COVERS` at the top of `js/app.js`. Don't change a color people already use, or their binders lose the material.

## Where things are

| File | What it does |
|---|---|
| `config.js` | Site name, Supabase keys, the Japanese switch, and a backup exchange rate |
| `js/api.js` | Sets, pictures and prices, and everything that talks to the card database. Also the exchange rate |
| `js/cards.js` | Reads the card lists |
| `js/versions.js` | Reverse holo, 1st Edition and so on: their names, and what counts as a master set |
| `js/search.js` | Works out what someone typed and puts the best match first |
| `js/cards-en.js`, `js/sets.js`, `js/pictures.js` | English cards, sets, and pictures the card database is missing. Made by `scripts/build_english.py` |
| `js/cards-ja.js`, `js/sets-ja.js` | Japanese cards and sets. Made by `scripts/build_japanese.py` |
| `logos/` | Logos drawn for sets that have no free one. Made by `scripts/logos/draw.py` |
| `js/store.js` | Saving: Supabase if signed in, this browser if not |
| `js/app.js` | Every screen |
| `js/motion.js` | Turning pages, opening a binder, tilting a card |
| `js/names.js` | English and Japanese Pokémon names, used by search |
| `styles.css` | How it looks |
| `textures/` | Cover materials and the paper strip |
| `sw.js` | Lets the site open with a bad connection |
| `supabase/schema.sql` | Database tables and the rules that keep collections private |
| `vendor/supabase.js` | Supabase's own code, version 2.121.0. Don't edit it |

There is no build step. Edit a file, refresh the page.

## Later

- **App:** Capacitor can wrap this same folder as an iPhone and Android app.
- **One-time fee:** `profiles.has_paid` is ready. Only a payment webhook on a server should set it; users can't.
- **Find by photo:** turn a photo into a card ID and feed it into the existing "Add to binder" step.

## Credits

Card data: [TCGdex](https://tcgdex.dev) (MIT) and, for Japanese cards, [PTCG-database](https://github.com/type-null/PTCG-database)
(MIT). Missing pictures: links from [pokemon-tcg-data](https://github.com/PokemonTCG/pokemon-tcg-data). Species names:
`pokemon` npm package (MIT). Font: Zen Maru Gothic (SIL OFL). See `licenses/`.

Lettering on the drawn logos: Dela Gothic One, RocknRoll One, Reggae One, Potta One, Mochiy Pop One, Kaisei Tokumin,
M PLUS Rounded 1c and DotGothic16 (all SIL OFL).

Unofficial. Not made or endorsed by Nintendo, Creatures, GAME FREAK or The Pokémon Company.

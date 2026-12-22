# Mekuru

An online binder for a trading card collection. English cards, phone and computer.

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
version goes live. It adds what's missing and leaves everyone's cards alone. If the site goes live first, signed-in
people can't save binders until you do.

## 4. Before strangers use it

- Connect your own email sender (custom SMTP) in Supabase, then turn **Confirm email** back on.
- Free Supabase projects pause after about a week without activity.
- Write a privacy policy. You are storing emails.
- Check the rules on using card images and names, and on showing price data, before charging money.

## Searching

People can type a name, a set, a number, or any mix: `umbreon evolving skies`, `OBF 125`, `4/102`, `charizard SIR`.
Spelling mistakes are fixed, and words the card data doesn't know are ignored, and the page says which.
Nicknames (Moonbreon), rarity short forms (SIR) and words to skip (alt art) are lists at the top of `js/search.js`.

**Japanese cards** are turned off for now. Set `japanese: true` in `config.js` to bring back the switch.
Japanese cards people already saved always show.

## Pictures

Cards come from TCGdex, which is free and open source. In December 2026 it had no picture for 1,629 of its 21,439
English cards. `js/pictures.js` fills in 890 of those with links from the `pokemon-tcg-data` project, which leaves 739.
Most of those are trainer kits, energy cards and the newest promos. They show as a plain card with the name, number and set.

When a new set comes out, run this and commit the two files it writes, `js/pictures.js` and `js/sets.js`:

    python scripts/find_pictures.py

It needs Python 3.9 or newer and takes under a minute. It checks every picture link and leaves out dead ones.
`js/sets.js` is the list of sets, so the first search doesn't have to wait for it. Newer sets still show up without it,
just a moment later.

The pictures sit on other people's servers (`images.pokemontcg.io` and `images.scrydex.com`). If those ever go away,
the cards go back to the plain version and nothing else breaks.

TCGdex also has almost no Japanese cards from about 2010 to 2016, and some cards have no price.
People can add missing cards themselves with "Add it yourself".

## Prices

Prices come with the card data: TCGplayer in dollars or, for cards that only have a euro price, Cardmarket. They're saved
with each card, refreshed about once a day, and shown with the day they're from.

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
| `js/api.js` | Everything that talks to the card database: cards, sets, prices, pictures. Also the exchange rate |
| `js/search.js` | Works out what someone typed and puts the best match first |
| `js/pictures.js` | Pictures the card database is missing. Made by the script below |
| `js/sets.js` | The list of English sets. Made by the same script |
| `scripts/find_pictures.py` | Makes those two files |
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

Card data: TCGdex (MIT). Missing pictures: links from [pokemon-tcg-data](https://github.com/PokemonTCG/pokemon-tcg-data). Species names: `pokemon` npm package (MIT). Font: Zen Maru Gothic (SIL OFL). See `licenses/`.

Unofficial. Not made or endorsed by Nintendo, Creatures, GAME FREAK or The Pokémon Company.

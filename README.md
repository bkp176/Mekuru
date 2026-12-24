<img src="icon.svg" width="72" alt="">

# Mekuru

Say what binder page you want, and an AI designs it with you from real cards. It's also an online binder for a whole trading card
collection. English and Japanese cards, phone and computer.

The name is from めくる, Japanese for flipping a page or a card. To change it, edit `config.js`, `index.html`,
`manifest.webmanifest` and the legal pages. The logo is a drawing, so a new name needs a new one: at the top of `index.html` and of
each legal page, `icon.svg`, the `.png` icons and `share.png`.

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

### Continue with Google

The button shows up by itself once Google is switched on in Supabase, and goes away when it's off. Nothing in the code has
to change.

1. In [Google Cloud](https://console.cloud.google.com), make a project and open **Google Auth Platform**. Fill in
   **Branding** (name, support email, your web address, and the links to `/privacy.html` and `/terms.html`). Under
   **Audience**, pick **External** and publish the app.
2. Under **Clients**, make one of the type **Web application**:
   - Authorized JavaScript origins: `https://your-address`
   - Authorized redirect URIs: `https://your-project-id.supabase.co/auth/v1/callback`
3. In Supabase, under **Authentication > Sign In / Providers > Google**, switch it on and paste in the client ID and the
   client secret. The secret belongs there and nowhere else: not in `config.js`, not in this project.
4. In the same place, switch on **Allow manual linking**. Without it, people can't connect or disconnect Google on their
   account page.
5. Under **URL Configuration**, the Site URL and redirect URLs from step 4 below have to be right, or people don't come
   back to the site.

How it works:

- Someone with an email account who uses Google with the same address gets into the same account. Supabase sees to that.
- Google's name isn't used, because the display name is public on shared binders and pages. New people pick one the first time.
- Binders made before signing in stay in the browser, and people are asked whether to move them, like with email.
- Nobody can disconnect their only way in.

To add Discord or Apple: switch it on in Supabase, add a line to `WAYS` in `js/app.js` and its logo to `providers/`, and give
its button the look that company asks for in `styles.css`.

## 3. Turn on daily prices

A small program on Supabase (an Edge Function) looks up prices every day and keeps them in the database, so visitors'
browsers don't have to. It needs step 2 first.

1. Install the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started). Then, in this folder:

       supabase login
       supabase functions deploy prices --project-ref your-project-id

2. In `supabase/schedule.sql`, put in your own project's address and publishable key, the same two as in `config.js`.
   Paste all of it into the **SQL Editor** and press **Run**.

Within ten minutes the `prices` table starts to fill, if there are cards in anyone's binders. If it doesn't, look at the
function's logs under **Edge Functions**, and at the schedule's under **Integrations > Cron**.

Without this step the site still works. Each browser then asks the price source itself, one card at a time, and there are no
changes over 7 and 30 days.

### The AI

People can design a binder page in a chat with an AI, or have it fill a whole binder from a theme, like "cozy sleeping Pokémon".
This needs a paid key, so it stays off until you add one. What it costs and how it works is under **Design a page** and **Create
with AI** below.

1. Run `supabase/schema.sql` again if you ran it before December 2026.
2. Make an account at [platform.openai.com](https://platform.openai.com), buy some credit (5 dollars is the least, and the model
   isn't there without it), and make an API key. A ChatGPT subscription doesn't count. Set a hard monthly limit there too, under
   **Settings > Limits**, and leave sharing your data with OpenAI off, because the privacy page doesn't mention it.
3. In Supabase, under **Edge Functions > Secrets**, add the key with the name `OPENAI_API_KEY`. It belongs there and nowhere
   else: not in `config.js`, not in this project. Whoever has it can spend your money.
4. In this folder:

       supabase functions deploy page-ai --project-ref your-project-id
       supabase functions deploy binder-ai --project-ref your-project-id
       supabase functions deploy card-facts --project-ref your-project-id

5. Run `supabase/schedule.sql` again, with your own address and key in it like in step 2 above. During the next day an AI looks
   at every card picture once and writes down what's on it. Most of the 1,500 people want most are done in the first hour. To start
   right away instead of at 4:07 at night (UTC), run the part under "is there a new list of cards" from `select net.http_post(` on.

`card-facts` reads the card list from this repo on GitHub, so put your own address in `LIST` at the top of its `index.js` if yours
is somewhere else, and push before you deploy.

## 4. Put it online

Connect this repo to a static host such as Cloudflare Pages or Netlify. Leave the build command empty and
publish the main folder. After that, every push updates the site.

Three things to know about Netlify's free plan:

- Keep the GitHub repo public. Pushes from a private one were blocked with "Unrecognized Git contributor".
- New projects are private, so only you can open the site. To let everyone in, change it under
  **Project configuration > General > Visitor access > Project visibility**.
- It has 300 credits a month, and every push to `main` costs 15, so that's about 20 updates. After that, Netlify skips new ones
  until the next month starts, and when nothing is left at all, the site goes offline until then. Put several changes in one
  push, and look under **Deploys** if it went through. Previews of pull requests cost nothing.

Then in Supabase under **Authentication > URL Configuration**, set the Site URL to your web address
and add `https://your-address/**` to the redirect URLs. Password reset links need this.

On a phone, open the site and choose "Add to Home Screen" to get it as an icon.

**Updating later:** if `supabase/schema.sql` changed, run the whole file again in the SQL Editor *before* the new
version goes live. It adds what's missing and leaves everyone's cards alone. If the site goes live first, some things
won't save for signed-in people until you do.

If something in `supabase/functions`, `js/price-source.js`, `js/versions.js` or `js/theme.js` changed, deploy the functions again
(step 3).

## 5. Before strangers use it

- Connect your own email sender (custom SMTP) in Supabase, then turn **Confirm email** back on.
- Free Supabase projects pause after about a week without activity.
- Fill in the marked gaps on the legal pages, and have someone who knows the law read them. See **Footer and legal pages** below.
- Check the rules on using card images and names, and on showing price data, before charging money.

## Binders

A new binder is one of two kinds. A **custom binder** starts empty, for any cards. **Complete a set** makes a pocket for
every card of a set, in order, depending on the goal:

| Goal | What goes in |
|---|---|
| Base set | The main numbered cards |
| Master set | Also secret rares, cards without a number like the RGB Mews, reverse holos, and patterns like Poké Ball and Master Ball |
| Grandmaster set | Also the subsets, energy and promos that belong to it, and versions like 1st Edition, cosmos holo and stamped cards |
| Custom | The groups you check |

The cards start faded, with their name and number. People tap the ones they have, or check "I already have all of these"
when they make the binder. Under the pages, every group shows how far along it is, like "RGB Mew 1 of 3".

What the groups are is worked out in `js/groups.js`, and what counts as which version in `js/versions.js`. Cards that are in
another set in the card data, like the energy and promos of 30th Celebration, are named in `scripts/overrides.json`.

### Adding many cards at once

**Select**, on a set's page and in search, adds as many cards as you like in one go:

- Tap the cards. To take everything in between, tap **Range** and then the first and last card, or hold Shift on a computer.
- **Select all** and **Select all missing** take everything that's shown. Pick a group or a rarity first to narrow it down.
- **Paste numbers** takes a list like `1-20, 45, 152, R/RGB`.

Cards they have already are skipped, unless they ask for another copy. All of it is saved in one request, and **Undo**
takes all of it back. In a set binder the cards go into their own pockets, in any other into the next empty ones.

## Design a page

Someone picks a page size and, if they want, cards that must be on the page, and says what it should look like. The AI fills the
page and says in one sentence why the cards go together. After that they keep chatting: "make it darker", "swap the middle card",
"keep it under $30", "only use cards I have". Undo goes back up to 20 steps. They can also swap, lock, move and remove cards by
hand. A page is saved as a new binder, or as the next page of one with the same page size. Saving needs an account, trying it out
doesn't.

This is also the first page of the site for anyone without binders. The examples there are pages the AI really made from those words
(`EXAMPLES` in `js/app.js`). If you add one, use a page it made, not one you put together.

What happens with a message, in `supabase/functions/page-ai`:

1. The AI works out what the message asks for: which pockets, a budget, other rules, another size, cards it names.
2. The browser does what needs no AI: moving cards, taking them out, putting in a card they named, another size.
3. If other cards are needed, the database finds up to 400 that fit, and the AI picks from about 12 for every pocket.
4. Code checks the answer (`js/theme.js`), on the server and again in the browser. Every pocket the message wasn't about stays
   exactly as it was, except for cards that break a rule, like one that's too dear for the budget. Locked cards and cards they
   asked for always stay. A card that isn't on the list never gets in, and a sentence that talks about prices, or about a card
   that isn't on the page, isn't shown.

The limits are at the top of `page-ai/index.js`: `MESSAGES_A_DAY` (30) and `MESSAGES_A_MONTH` (150) for each account, and
`DOLLARS_A_MONTH` (5) for everyone together, binders made with **Create with AI** included. After a change, deploy it again. Undo
and changes by hand don't count. The database keeps when someone sent a message and what it cost, never what it said.

### Without an account

People can try it before they sign up. The page stays in their browser, and comes along when they make an account. "Only use cards I
have" doesn't work for them, because the server can't know what they have. Their limits are in the same place:

| | |
|---|---|
| `GUEST_PAGES_A_DAY` (2) | New pages for one internet address. Only pages that worked count |
| `GUEST_CHANGES_A_DAY` (4) | Messages after that, on the same address |
| `GUEST_QUESTIONS_A_DAY` (16) | Everything one address asks, also what goes wrong |
| `GUEST_DOLLARS_A_DAY` (0.3) | What all guests together can cost in a day |
| `GUEST_DOLLARS_A_MONTH` (1.5) | The same for a month. It's part of the 5 dollars for everyone, so guests can't use up all of it |

A day here is the last 24 hours. The function and the database keep to these, not the browser. The address is saved scrambled, with
the secret key of the Supabase project, and `supabase/schedule.sql` takes it away within 3 days.

Someone can still get more tries with another internet address (a VPN, or a phone that switches networks), or with an account they
make for it. People who share an address, like at a school, share the tries too. What nobody gets around is the limit in dollars.

The address comes from `cf-connecting-ip`, which Cloudflare sets in front of Supabase. If the functions run anywhere else, guests
are turned away until `guest` in `supabase/functions/_shared/picks.js` reads the right one.

## Share a page

**Share** in the page chat, or **Share > Share one page** in a binder, opens one window for both ways:

- **An image.** The browser draws it (`js/snap.js`), with the title and a small Mekuru logo under the page. It works without an
  account, and nothing is uploaded. The pictures come from other sites, and a browser only lets a page save them if those sites
  allow it. All three do. `images.pokemontcg.io` only says so when it's asked in a certain way, so those pictures are loaded a
  second time. If a picture doesn't load, the card is drawn with its name and number, like in a binder.
- **A link**, like `#/p/abcdefgh12345678`. It needs an account, a page from 2×2 to 4×4, and English cards from the list. The database
  keeps the title, the color, the size and the card IDs in `shared_pages`, never the chat. A link always shows the page as it was
  when the link was made. People delete their links on the account page, and they go when the account is deleted.

Whoever opens a link can press **Remix**. That puts a copy in their own page chat, also without an account, and the first message
counts as a change, not as a new page. The title of a shared page never goes to the AI, because someone else wrote it. When a link is
sent in a chat, the preview is always `share.png`. A preview of the page itself would need a server.

## Create with AI

Someone types a theme and picks a page size, the number of pages and, if they want, a budget, cards that must be in it, and
"Only use cards I have". They get a full binder. They can swap, remove, lock and drag cards, change the page size, or ask for
another try, and then save it. It needs an account.

How a binder is made, in `supabase/functions/binder-ai`:

1. The AI turns the theme into search words, and copies out any card the theme names.
2. The site looks up those named cards with its own search. One match goes in. Several: it asks which one. None: it says so.
3. The database finds up to 400 cards that fit, by what's on the picture, colors, names, types, artists, rarities and sets.
4. The AI picks from that list and puts the cards in order.
5. Code checks the answer (`js/theme.js`), first on the server and again in the browser. A card that isn't on the list goes out,
   a second copy goes out, cards that must be in go in, locked cards stay in their pockets, and the budget is kept.

So the AI can't make up a card, forget one that must be in, or say anything about prices. Prices and totals are the same as
everywhere else on the site.

What it costs:

- The AI is GPT-6 Luna, the cheapest one from OpenAI. A binder should cost well under one cent. To use another one, change `MODEL`
  and `PRICE` in `supabase/functions/_shared/server.js`.
- `LIMITS` in `binder-ai/index.js`: 10 binders a day for each person, new tries included, and 5 dollars a month for everyone
  together. The most a question can cost is put aside before it's asked, so the limit holds with many people at once too.
- Looking at all the pictures costs about 1 dollar, once. Most of them go in batches, which cost half and can take a day. `MOST`
  in `card-facts/index.js` stops it at 3.

Good to know:

- Until the pictures are done, it only goes by names, types, artists, rarities and sets. So do 1,706 cards after that: TCGdex has
  no picture of them, or nothing else about them.
- It only uses English cards.
- A saved binder is a normal one. It only remembers that an AI made it, so its cards aren't faded, and shows a list of the cards
  on the page with their prices. Themes aren't saved in the database.
- What OpenAI gets is on the privacy page. If you change what's sent, change it there as well.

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
| Sets | 205 | 207 |
| Cards | 21,506 | 21,019 |
| With their own picture | 20,755 | 4,006 |
| Showing the card they're a reprint of | 446 | 0 |
| Without a picture | 305 | 17,013 |

- **English:** most pictures come from TCGdex. For 955 cards it had none or a dead link, so those are links from the
  `pokemon-tcg-data` project. Some reprints show the card they were first printed as.
- **Japanese:** only Japanese pictures, never the one of an English card. The tests check that. All of them come from TCGdex,
  which has them for 34 sets that came out between January 2022 and April 2025, and for no others. PTCG-database links to
  the official ones on www.pokemon-card.com, but the terms of that site don't allow showing them anywhere else.
- **Without a picture:** a plain card with the name, number and set.

To pick up Japanese pictures TCGdex got since, run `python scripts/build_japanese.py` again. It also says which sets have
them. Cards already in binders get them too, because a picture is looked up each time a card is drawn.

Every set has a logo. 177 English sets show the real one. No free collection has one for the other 28, or for any
Japanese set, so the ones in `logos/` were drawn for this site.

Some Japanese starter decks aren't in the list, and a few sets are there without their cards, like four Japanese ones from
2003 and 2004. People can add missing cards themselves with "Add it yourself".

A card is known by its ID, never by its number alone. The number is only text (`4`, `TG01`, `R/RGB`, or nothing), and its
place in the set is kept apart from it.

The pictures sit on other people's servers (`assets.tcgdex.net`, `images.pokemontcg.io` and `images.scrydex.com`). If one
goes away, its cards go back to the plain version and nothing else breaks.

### When a card is missing or wrong

    python scripts/check_sets.py

lists every set that doesn't have the cards it should, by comparing it with counts made by hand, TCGdex's own totals and a
second card list, and by looking for skipped numbers. In December 2026, 200 of the 205 English sets and 196 of the 207
Japanese ones were complete. Most of the gaps are promos.

Put corrections in `scripts/overrides.json`. The top of that file says how. Every import reads it, so they aren't lost, while
a change in the lists in `js/` would be. Only add what's on a real card list, and say which one. Then run the import below.

### When a new set comes out

It shows up by itself once TCGdex has it. To give it a place in the site's own list, run these and commit what changed
in `js/`:

    python scripts/build_english.py
    python scripts/build_japanese.py
    python scripts/build_facts.py

The last one is for **Create with AI**. It writes `supabase/facts/cards.json`, and the server looks at the new cards within a day
after you push it.

They need Python 3.9 or newer and git. The first run downloads about 300 MB into `scripts/.cache`, which stays out of Git.
They try every picture link and leave out dead ones, so give them a few minutes.

A new Japanese set also needs a line in `scripts/japanese/sets.txt` with its English name and what goes on its logo. Then:

    pip install fonttools
    python scripts/logos/draw.py

## Prices

Prices come from TCGplayer in dollars or, for cards that only have a euro price, from Cardmarket. They're for ungraded cards,
and each version of a card has its own. In December 2026 about 97% of the English cards had one. Of the Japanese cards it
was less than half, in euros only.

[TCGdex](https://tcgdex.dev) passes them on for free, without a key, and gets new ones once a day. Every 10 minutes the
database has the function in `supabase/functions/prices` look up the cards in people's binders that are due. It keeps the
last price, and one for every day of the last 100. So changes over 7 and 30 days need a week and a month of prices first.

- If TCGdex is down, the last prices stay, with the time they're from.
- A card nobody has a price for says "No price". It's left out of the total, and the page says how many are.
- Graded cards say "Graded price not available". Their owner can fill in what they're worth.
- What someone still needs never counts as theirs. It adds up to what finishing the binder costs.

The links under a price go to TCGplayer, a search on PriceCharting and sold listings on eBay, for what the card goes for
right now. Mekuru only links to PriceCharting. It takes no prices from there. The search has the English name, the number
and the set, the way PriceCharting writes them (`priceCharting` in `js/api.js`). A card someone added by hand only gets that
link, if there's enough to search for.

To get prices from somewhere else, write another source with the same parts in `js/price-source.js` and deploy the function
again.

Euro prices are turned into dollars and marked with ≈. The exchange rate comes from [Frankfurter](https://frankfurter.dev),
which is free and needs no key. It's only asked for when a card needs it, at most once a day. If it can't be reached,
the last known rate is used, or `dollarsPerEuro` in `config.js` if there isn't one yet.

## Kept on each device

The page each binder was last on, recent searches, and a binder or page made with AI that isn't saved yet, with the chat about it,
stay in that browser. They aren't part of the account, but deleting the account clears them. A page someone makes without an account
is kept apart from the one of an account that was used there before, and goes to the account they sign in with.

The background is part of the account. The browser keeps a copy, so the right one is there from the first moment.

## Tests

- Open `tests/index.html` in a browser. It checks the card lists, pictures, binders that fill themselves, binders and pages made
  with AI, adding many cards at once, price totals and backgrounds. It uses made-up binders and a stand-in for the database, so it
  can't touch anyone's real ones.
- `python tests/test_import.py` checks the scripts that make the card lists, and the lists themselves.
- `python tests/test_site.py` checks that files that belong together match: the patterns on the site and in the database, the
  footer on every page, the licenses and the credits, and what the privacy page says with what the code does.
- The first two fail if a Japanese card could show the picture of an English one.

## Covers

Each cover color is a material: silk, denim, leather, linen, waves, corduroy or nylon. Only the color is saved with a binder.
The pictures in `textures/` are see-through light and shadow, so the color shows through from underneath.

To add one: put a repeating 256-pixel picture in `textures/`, name it in `styles.css` next to `.silk`, and add a line to
`COVERS` at the top of `js/app.js`. Don't change a color people already use, or their binders lose the material.

## Backgrounds

Signed-in people can change the background of the whole site under **Account > Appearance**: any color, and one of eight
patterns over it. Someone who isn't signed in sees the default. On a shared binder, visitors see their own background, not
the owner's.

- All of it is in `js/look.js`. It runs before the page is drawn, so nobody sees the default flash by first.
- The page gets exactly the color someone picked. The other shades (boxes, lines, text, buttons) are worked out from it, so
  that text always has a contrast of at least 4.5 and edges at least 3 (WCAG AA). Light colors get dark text.
- The default isn't worked out. It's at the top of `styles.css`.
- Binders, the shelf and cards keep their own colors, and patterns are behind everything.

To add a ready-made color, add it to `COLORS` in `js/look.js`. To add a pattern, add a drawing to `PATTERNS` there *and* its name
to `profiles_background_check` in `supabase/schema.sql`, then run that file again. The database refuses names it doesn't know.
Don't rename or remove a pattern people already use. Changing a ready-made color is fine: people who picked the old one keep
it.

## Footer and legal pages

`terms.html`, `privacy.html`, `copyright.html`, `credits.html` and `contact.html` are plain pages. They open without signing in,
and without JavaScript. The footer and the menu are the same on each of them, so change them everywhere.

- **Who runs the site, the contact address and the minimum age** are written in the pages themselves. The address is on four of
  them, always as a link: `<a href="mailto:you@example.com">you@example.com</a>`. Mark what isn't known yet like this:
  `<mark>[CONTACT EMAIL]</mark>`.
- **When the owner moves:** the country, or the state in the US, is in `terms.html` (whose law applies), `privacy.html` and
  `contact.html`.
- **When the site stores, shows, keeps or contacts something new,** say so in `privacy.html`. `tests/test_site.py` has lists of
  all that, and fails when the code no longer matches them. It can't see what you set up elsewhere. If you connect your own email
  sender, for example, it belongs under "Who else is contacted".
- **When you change a page,** change its date too, in both places. If the change matters to people, the pages promise a notice on
  the site as well.

## Where things are

| File | What it does |
|---|---|
| `config.js` | Site name, Supabase keys, the Japanese switch, and a backup exchange rate |
| `js/api.js` | Sets and pictures, and everything that talks to the card database. Also the exchange rate |
| `js/cards.js` | Reads the card lists |
| `js/versions.js` | Reverse holo, 1st Edition and so on: their names, and what counts as a master set |
| `js/groups.js` | What a set is made of: main cards, secret rares, subsets, promos. Fills set binders and counts progress |
| `js/price-source.js` | Where prices come from. The function on Supabase uses it too |
| `js/theme.js` | The rules for binders and pages made with AI: which cards get in, what stays, the budget, and other page sizes. The server uses it too |
| `js/prices.js` | What cards are worth, totals, and changes over 7 and 30 days |
| `js/search.js` | Works out what someone typed and puts the best match first |
| `js/cards-en.js`, `js/sets.js`, `js/pictures.js` | English cards, sets, and pictures the card database is missing. Made by `scripts/build_english.py` |
| `js/cards-ja.js`, `js/sets-ja.js` | Japanese cards and sets. Made by `scripts/build_japanese.py` |
| `scripts/overrides.json` | Corrections to the card data, made by hand |
| `scripts/check_sets.py` | Lists the sets with missing cards |
| `icon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable.png`, `apple-touch-icon.png` | Mekuru's icon: browser tab, installed app, Android and iPhone |
| `share.png` | The picture people see when a link to the site is sent in a chat. Its address is written out in `index.html`, so change it there if the site moves |
| `logos/` | Logos drawn for sets that have no free one. Made by `scripts/logos/draw.py` |
| `js/store.js` | Saving: Supabase if signed in, this browser if not |
| `js/app.js` | Every screen |
| `js/snap.js` | Draws the image of a page |
| `js/motion.js` | Turning pages, opening a binder, tilting a card |
| `js/look.js` | Backgrounds: the colors, the patterns, and the shades that go with them |
| `js/names.js` | English and Japanese Pokémon names, used by search |
| `terms.html`, `privacy.html`, `copyright.html`, `credits.html`, `contact.html` | The pages the footer links to |
| `styles.css` | How it looks |
| `textures/` | Cover materials and the paper strip |
| `sw.js` | Lets the site open with a bad connection |
| `supabase/schema.sql` | Database tables and the rules that keep collections private |
| `supabase/functions/prices/` | Looks up prices and saves them in the database |
| `supabase/functions/page-ai/` | Works out what a message in the page chat asks for, and has the AI pick the cards |
| `supabase/functions/binder-ai/` | Asks the AI to fill a binder, and checks what it says |
| `supabase/functions/card-facts/` | Has the AI look at every card picture once |
| `supabase/functions/_shared/` | What those three have in common: the model, its price, the limits, and the key |
| `supabase/facts/cards.json` | Types, artist and more of every English card, for the server. Made by `scripts/build_facts.py` |
| `supabase/schedule.sql` | Has the database do prices every day, and pictures until they're done, and delete what's only kept for a while |
| `tests/` | See Tests |
| `vendor/supabase.js` | Supabase's own code, version 2.121.0. Don't edit it |

There is no build step. Edit a file, refresh the page.

## Later

- **App:** Capacitor can wrap this same folder as an iPhone and Android app.
- **One-time fee:** `profiles.has_paid` is ready. Only a payment webhook on a server should set it; users can't.
- **Find by photo:** turn a photo into a card ID and feed it into the existing "Add to binder" step.

## Credits

Visitors find these on `credits.html`.

Card data: [TCGdex](https://tcgdex.dev) (MIT) and, for Japanese cards, [PTCG-database](https://github.com/type-null/PTCG-database)
(MIT). Missing pictures: links from [pokemon-tcg-data](https://github.com/PokemonTCG/pokemon-tcg-data). Species names:
`pokemon` npm package (MIT). Font: Zen Maru Gothic (SIL OFL). See `licenses/`.

Lettering on the drawn logos: Dela Gothic One, RocknRoll One, Reggae One, Potta One, Mochiy Pop One, Kaisei Tokumin,
M PLUS Rounded 1c and DotGothic16 (all SIL OFL).

Unofficial. Not made or endorsed by Nintendo, Creatures, GAME FREAK or The Pokémon Company.

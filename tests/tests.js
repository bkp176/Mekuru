// Tests for the parts of the site that decide things: what's in a set, which picture a card shows, how a binder fills itself,
// adding many cards at once, adding up prices, and the shades that go with a background. Open tests/index.html to run them. They run on the real card lists, with
// stand-ins for the database, the internet and the browser's storage (tests/stand-ins.js).
(async () => {
  const { db, storage, reset } = STAND_INS, S = STORE, list = document.getElementById('list'), result = document.getElementById('result');
  if (localStorage !== storage) { result.textContent = 'This browser won’t give the tests a storage of their own, so they didn’t run. They must never touch real binders.'; window.RESULT = { passed: 0, failed: ['storage'] }; return; }

  const all = []; let part = '';
  const about = name => { part = name; }, test = (name, run) => all.push({ part, name, run });
  const text = x => { const t = JSON.stringify(x) ?? String(x); return t.length > 300 ? t.slice(0, 300) + '…' : t; };
  const same = (got, want, what = 'It') => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what} should be ${text(want)}, and is ${text(got)}`); };
  const yes = (ok, what) => { if (!ok) throw new Error(what); };
  const unique = things => new Set(things).size === things.length, count = n => Array.from({ length: n }, (_, i) => i);
  const wait = ms => new Promise(done => setTimeout(done, ms));

  // Signed in, with these binders and cards in the database. guest: not signed in, and they're in the browser.
  async function start({ guest, ...rows } = {}) {
    reset(guest ? {} : { ...rows, binders: (rows.binders || []).map(b => ({ user_id: 'me', goal: null, ...b })), cards: (rows.cards || []).map(c => ({ user_id: 'me', missing: false, quantity: 1, ...c })) });
    if (guest) storage.setItem('mekuru.guest', JSON.stringify(rows));
    S.user = guest ? null : { id: 'me' }; S.prices.clear(); await S.load(); db.log.length = 0;
  }
  const BINDER = { id: 'b1', name: 'Mine', color: '#7a2e5d', share_id: null, share_values: false, page_cols: 3, page_rows: 3, created_at: '2026-01-01T00:00:00Z' };
  // A card in binder b1. id: "sv03.5-001"
  const card = (id, position, more) => { const { card_id, lang, name, number, set_id, set_name, set_total, image } = CARDS.get('en', id); return { id: `${id}@${position}`, binder_id: 'b1', card_id, lang, name, number, set_id, set_name, set_total, image, position, finish: null, grader: null, grade: null, cert: null, custom_usd: null, prices: null, created_at: '2026-01-01T00:00:00Z', ...more }; };
  const brief = (id, finish = null) => ({ ...CARDS.get('en', id), finish }), key = GROUPS.keyOf;
  const goal = (id, name, lang = 'en', sort) => { const groups = GROUPS.of(lang, id); return GROUPS.fill(lang, groups, GROUPS.upTo(groups, GROUPS.GOALS.find(g => g.id === name).goal), sort); };
  const sizes = id => Object.fromEntries(GROUPS.of('en', id).map(g => [g.name, g.slots.length]));
  // A set binder, made the same way the site does it
  async function make(id, name, have = false) {
    const slots = goal(id, name), { binder, saved } = S.addBinder({ name: id, color: '#7a2e5d', page_cols: 3, page_rows: 3, goal: { lang: 'en', set: id, goal: name } });
    await Promise.all([saved, S.addCards(binder.id, slots.map((c, position) => ({ ...c, position, missing: !have }))).saved]); return binder;
  }
  // db without what's only different because time went by
  const inside = id => copy(db.cards.filter(c => !id || c.binder_id === id).sort((a, b) => a.position - b.position)), copy = x => JSON.parse(JSON.stringify(x));

  /* ---------- the card lists ---------- */
  about('The card lists');
  test('The three RGB Mews are there, with their own number and picture', () => {
    const mews = ['30th-R', '30th-G', '30th-B'].map(id => CARDS.get('en', id)); yes(mews.every(Boolean), 'One of them is missing');
    same(mews.map(c => c.number), ['R/RGB', 'G/RGB', 'B/RGB'], 'Their numbers'); same(mews.map(c => c.name), ['Mew', 'Mew', 'Mew'], 'Their names');
    yes(mews.every(c => API.pictures(c).length), 'One has no picture');
  });
  test('Search finds all three', async () => { const { cards } = await SEARCH.find('rgb mew', 'en'); same(cards.slice(0, 3).map(c => c.card_id).sort(), ['30th-B', '30th-G', '30th-R'], 'The first three cards'); });
  test('30th Celebration has 199 cards in the right groups, and its promos apart', () => {
    same(sizes('30th'), { 'Main set': 128, 'Secret rares': 30, 'RGB Mew': 3, 'Classic Collection': 30, 'Basic Energy': 8, Promos: 18 }, 'The groups'); same(API.sizeOf(API.setOf('en', '30th')), 199, 'The size');
    same(GROUPS.of('en', '30th').filter(g => g.apart).map(g => g.name), ['Promos'], 'What doesn’t count toward the set');
  });
  test('The Classic Collection keeps its old numbers', () => { const nos = GROUPS.of('en', '30th').find(g => g.id === '30th-c').slots.map(API.printed); yes(nos.includes('4/102') && nos.every(n => /^\d+\/\d+$/.test(n)), text(nos)); });
  test('Every card has an ID of its own, and a number that’s text', () => {
    for (const lang of ['en', 'ja']) { const cards = CARDS.all(lang); yes(cards.length > 20000, `Only ${cards.length} cards in ${lang}`); yes(unique(cards.map(c => c.card_id)), `Two cards with one ID in ${lang}`); yes(cards.every(c => typeof c.number === 'string'), `A number that isn’t text in ${lang}`); }
  });
  test('Cards without a plain number or a rarity aren’t left out of their set', () => {
    for (const lang of ['en', 'ja']) for (const s of API.sets(lang)) {
      const cards = CARDS.inSet(lang, s.id), slots = new Set(GROUPS.of(lang, s.id).filter(g => !g.part).flatMap(g => g.slots).map(c => c.card_id)), lost = cards.filter(c => !slots.has(c.card_id) && CARDS.versions(c).some(v => v.level < 4));
      yes(!lost.length, `${s.name} (${s.id}) loses ${lost.slice(0, 5).map(c => c.card_id).join(', ')}`);
    }
  });

  /* ---------- pictures ---------- */
  about('Pictures');
  // Everything the site would try to show for a card
  const shown = c => ['low', 'high'].flatMap(quality => API.pictures(c, quality)), JAPANESE = 'https://assets.tcgdex.net/ja/', ENGLISH = 'https://assets.tcgdex.net/en/swsh/swsh7/215';
  test('No Japanese card can show an English picture', () => {
    const cards = CARDS.all('ja'), ways = { 'as it is in the list': c => c, 'saved without a picture': c => ({ ...c, image: null }), 'saved with an English link': c => ({ ...c, image: ENGLISH }) };
    for (const [how, make] of Object.entries(ways)) {
      const wrong = cards.map(make).filter(c => shown(c).some(link => !link.startsWith(JAPANESE)) || CARDS.twin(c));
      yes(!wrong.length, `${wrong.length} of them can, ${how}: ${wrong.slice(0, 5).map(c => c.card_id).join(', ')}`);
      const some = cards.map(make).filter(c => shown(c).length).length; yes(some > 4000, `Only ${some} of them have a picture, ${how}`);
    }
  });
  test('An English reprint without a picture still shows the card it was first printed as', () => {
    const reprints = CARDS.all('en').filter(c => !API.hasPicture(c) && CARDS.twin(c)); yes(reprints.length > 400, `Only ${reprints.length} do`); yes(reprints.every(c => shown(c).length), 'One of them shows nothing');
  });
  test('A card that was saved before it had a picture shows it by now', () => {
    for (const lang of ['en', 'ja']) { const c = CARDS.all(lang).find(c => c.image), saved = { ...c, image: null }; same(shown(saved), shown(c), `What ${c.card_id} shows`); yes(API.hasPicture(saved), `${c.card_id} counts as a card without a picture`); }
  });

  /* ---------- binders that fill themselves ---------- */
  about('Binders that fill themselves');
  test('30th Celebration: 128 for the base set, 161 for the master set, 217 for the grandmaster set', () => same(['base', 'master', 'grand'].map(g => goal('30th', g).length), [128, 161, 217], 'The sizes'));
  test('A grandmaster binder gets every card once, in order, none of them owned', async () => {
    await start(); const b = await make('30th', 'grand'), cards = inside(b.id), ids = new Set(cards.map(c => c.card_id));
    same(cards.map(c => c.position), count(217), 'The pockets'); yes(unique(cards.map(key)), 'A card is in there twice'); yes(cards.every(c => c.missing), 'Something counts as owned already');
    yes(['30th-R', '30th-G', '30th-B'].every(id => ids.has(id)), 'An RGB Mew is missing'); const lost = GROUPS.of('en', '30th').flatMap(g => g.slots).filter(c => !cards.some(x => key(x) === key(c))); same(lost.length, 0, 'The number of cards that were left out');
    same(cards.filter(c => c.card_id === 'mep-101').length, 2, 'MEP 101 and its Pokémon Center version'); same(db.log, [['insert', 'binders', 1], ['insert', 'cards', 217]], 'The requests');
  });
  test('“I already have all of these” fills it in full color', async () => { await start(); const b = await make('30th', 'base', true); yes(inside(b.id).length === 128 && inside(b.id).every(c => !c.missing), 'Some are missing'); });
  test('A master set has the reverse holos, next to their card or after all the others', () => {
    same([goal('sv03.5', 'base').length, goal('sv03.5', 'master').length], [165, 360], 'The sizes of 151'); same(goal('sv03.5', 'master').slice(0, 2).map(c => [c.number, c.finish]), [['001', null], ['001', 'reverse-holofoil']], 'The first two');
    const last = goal('sv03.5', 'master', 'en', 'groups'); yes(last.slice(0, 207).every(c => !c.finish) && last.slice(207).every(c => c.finish), 'They’re mixed');
  });
  test('Every set and every goal: no card twice, and a bigger goal has all of the smaller one', () => {
    for (const lang of ['en', 'ja']) for (const s of API.sets(lang)) {
      const [base, master, grand] = ['base', 'master', 'grand'].map(g => goal(s.id, g, lang).map(key)), m = new Set(master), g = new Set(grand), name = `${s.name} (${s.id})`;
      yes([base, master, grand].every(unique), `${name} has a card twice`); yes(base.every(k => m.has(k)) && master.every(k => g.has(k)), `${name} loses cards in a bigger goal`);
    }
  });
  test('A card that’s in two groups gets one pocket', () => { const groups = GROUPS.of('en', '30th'); same(GROUPS.fill('en', [...groups, { ...groups[0], id: 'again' }], ['main', 'again']).length, 128, 'The size'); });
  test('4, 9 and 12 pockets a page', () => same([4, 9, 12].map(n => Math.ceil(goal('30th', 'grand').length / n)), [55, 25, 19], 'The pages'));
  test('Progress goes by group, and copies count once', async () => {
    await start(); const b = await make('30th', 'grand'), mew = S.cards.find(c => c.card_id === '30th-G'), first = S.cards.find(c => c.card_id === '30th-001'); await S.updateCards([mew.id, first.id], { missing: false }); await S.updateCard(first.id, { quantity: 3 });
    same(GROUPS.progress(GROUPS.of('en', '30th'), S.inBinder(b.id)).map(g => [g.name, g.have, g.of]), [['Main set', 1, 128], ['Secret rares', 0, 30], ['RGB Mew', 1, 3], ['Classic Collection', 0, 30], ['Basic Energy', 0, 8], ['Promos', 0, 18]], 'The progress');
  });

  /* ---------- adding many ---------- */
  about('Adding many cards at once');
  const sixty = () => count(60).map(i => brief(`sv03.5-${String(i + 1).padStart(3, '0')}`));
  test('60 cards are saved in one request, and Undo takes them back in one', async () => {
    await start({ binders: [BINDER], cards: [card('30th-001', 0), card('30th-002', 5)] }); const before = inside();
    const { all, saved, undo } = S.put('b1', sixty()); await saved; same(all.length, 60, 'What was added'); same(db.log, [['upsert', 'cards', 60]], 'The requests'); same(inside().length, 62, 'What’s in the binder');
    db.log.length = 0; await undo(); same(db.log, [['delete', 'cards', 60]], 'The requests for Undo'); same(inside(), before, 'The binder after Undo');
  });
  test('In a custom binder they go into the empty pockets, in order', async () => {
    await start({ binders: [BINDER], cards: [card('30th-001', 0), card('30th-002', 2), card('30th-003', 3)] }); await S.put('b1', sixty().slice(0, 4)).saved; same(inside().map(c => [c.position, c.number]), [[0, '001'], [1, '001'], [2, '002'], [3, '003'], [4, '002'], [5, '003'], [6, '004']], 'The pockets');
    await start({ binders: [BINDER], cards: [card('30th-001', 0), card('30th-002', 4)] }); await S.put('b1', sixty().slice(0, 2), 4).saved; same(inside().map(c => c.position), [0, 4, 5, 6], 'The pockets, starting at a taken one');
  });
  test('In a set binder they go into their own pockets, and Undo makes them gray again', async () => {
    await start(); const b = await make('sv03.5', 'master'), before = inside(b.id); db.log.length = 0; const { saved, undo } = S.put(b.id, sixty()); await saved; const mine = inside(b.id).filter(c => !c.missing);
    same(db.log, [['upsert', 'cards', 60]], 'The requests'); same(inside(b.id).length, 360, 'The number of cards'); same(mine.map(c => c.number), sixty().map(c => c.number), 'The ones they have now'); yes(mine.every(c => !c.finish), 'A reverse holo was marked too'); await undo(); same(inside(b.id), before, 'The binder after Undo');
  });
  test('Cards they have already are skipped, in any binder and version by version', async () => {
    await start({ binders: [BINDER, { ...BINDER, id: 'b2' }], cards: [card('sv03.5-001', 0), card('sv03.5-002', 0, { id: 'x', binder_id: 'b2' }), card('sv03.5-003', 1, { missing: true }), card('sv03.5-004', 2, { finish: 'reverse-holofoil' })] });
    same(S.toAdd(sixty().slice(0, 5)).map(c => c.number), ['003', '004', '005'], 'What’s left to add'); same(S.toAdd([brief('sv03.5-004', 'reverse-holofoil')]).length, 0, 'The reverse holo they have');
  });
  test('Another copy only when they ask for it: the number goes up, without a second pocket', async () => {
    await start({ binders: [BINDER], cards: [card('sv03.5-001', 0, { prices: { usd: { normal: 4 } } }), card('sv03.5-002', 1, { quantity: 4 })] }); S.cards[0].prices = null; const before = inside(), add = S.toAdd(sixty().slice(0, 3), true), { saved, undo } = S.put('b1', add, null, true); await saved;
    same(inside().map(c => [c.number, c.quantity]), [['001', 2], ['002', 5], ['003', 1]], 'The copies'); same(inside()[0].prices, { usd: { normal: 4 } }, 'What was saved about its price'); same(db.log, [['upsert', 'cards', 3]], 'The requests'); await undo(); same(inside(), before, 'The binder after Undo');
  });
  test('Numbers someone types: ranges, single ones, R/RGB, and codes for promos', () => {
    const pick = text => { const { slots, missed } = GROUPS.byNumber(text, 'en', '30th'); return [slots.map(c => c.card_id), missed]; };
    const [ids, missed] = pick('1-20, 45, 152, R/RGB'); same([ids.length, missed], [23, []], '“1-20, 45, 152, R/RGB”'); yes(['30th-001', '30th-020', '30th-045', '30th-152', '30th-R'].every(id => ids.includes(id)), text(ids));
    same(pick('MEP 94-96, 4/102'), [['30th-c-001', 'mep-094', 'mep-095', 'mep-096'], []], '“MEP 94-96, 4/102”'); same(pick('157-160, X9'), [['30th-157', '30th-158'], ['159-160', 'X9']], '“157-160, X9”');
  });

  /* ---------- prices ---------- */
  about('Prices');
  const HOUR = 36e5, iso = (hours = 0) => new Date(Date.now() - hours * HOUR).toISOString(), near = (a, b, what) => { if (!(Math.abs(a - b) < .005)) throw new Error(`${what} should be ${b}, and is ${a}`); };
  // What the server says about a card. of: { '': { usd, eur } }
  const price = (of, more) => ({ usd_at: iso(5), eur_at: iso(5), of, source: 'tcgdex', at: iso(1), due: iso(-20), was: {}, ...more });
  const known = o => Object.fromEntries(Object.entries(o).map(([id, p]) => ['en:sv03.5-' + id, p])), c151 = (n, more) => card(`sv03.5-${n}`, Number(n) - 1, more);
  test('What they still need never counts as theirs. It’s what finishing costs', async () => {
    await start({ binders: [BINDER], cards: [c151('001'), c151('002', { quantity: 3 }), c151('003', { missing: true }), c151('004', { missing: true, quantity: 2 })], prices: known({ '001': price({ '': { usd: 1 } }), '002': price({ '': { usd: 2 } }), '003': price({ '': { usd: 40 } }), '004': price({ '': { usd: 80 } }) }) });
    const own = PRICES.owned(S.cards), rest = PRICES.toFinish(S.cards); near(own.usd, 7, 'What they have'); same([own.counted, own.none], [2, 0], 'How many count'); near(rest.usd, 120, 'What’s left'); same(rest.counted, 2, 'How many are left');
  });
  test('No price is never 0. Those cards are left out, and counted', async () => {
    await start({ binders: [BINDER], cards: ['001', '002', '003', '004'].map(n => c151(n)), prices: known({ '001': price({ '': { usd: 5 } }), '002': price({}), '003': price({ '': { usd: 0, eur: 0 } }) }) });
    same(PRICES.worth(S.cards[1]), {}, 'A card without a price'); same(PRICES.worth(S.cards[2]), {}, 'A price of 0'); const own = PRICES.owned(S.cards); near(own.usd, 5, 'The total'); same([own.counted, own.none, own.graded], [1, 3, 0], 'Counted, left out, graded');
  });
  test('Graded cards have no market price, but their own price counts', async () => {
    await start({ binders: [BINDER], cards: [c151('001', { grader: 'PSA', grade: '10' }), c151('002', { grader: 'PSA', custom_usd: 90 }), c151('003', { custom_usd: 7 })], prices: known({ '001': price({ '': { usd: 5 } }), '002': price({ '': { usd: 5 } }), '003': price({ '': { usd: 5 } }) }) });
    same(PRICES.worth(S.cards[0]), { graded: true }, 'A graded card'); const own = PRICES.owned(S.cards); near(own.usd, 97, 'The total'); same([own.counted, own.none, own.graded], [2, 1, 1], 'Counted, left out, graded');
  });
  test('Each version has its own price', async () => {
    await start({ binders: [BINDER], cards: [c151('001'), c151('002', { card_id: 'sv03.5-001', finish: 'reverse-holofoil' }), c151('003', { card_id: 'sv03.5-001', finish: 'pokeball' })], prices: known({ '001': price({ '': { usd: 1 }, 'reverse-holofoil': { usd: 6 } }) }) });
    same(S.cards.map(c => PRICES.worth(c).usd), [1, 6, undefined], 'The prices');
  });
  test('A euro price is turned into dollars and marked, and a dollar price comes first', async () => {
    await start({ binders: [BINDER], cards: [c151('001'), c151('002')], prices: known({ '001': price({ '': { eur: 8 } }), '002': price({ '': { usd: 3, eur: 9 } }) }) });
    PRICES.worth(S.cards[0]); await wait(20); const [a, b] = S.cards.map(c => PRICES.worth(c)); near(a.usd, 10, '€8 at 1.25'); same([a.about, a.eur, a.shop, b.usd, b.about, b.shop], [true, 8, 'Cardmarket', 3, undefined, 'TCGplayer'], 'Where they’re from'); same(PRICES.owned(S.cards).about, true, 'The total is marked');
  });
  test('Changes over 7 and 30 days, only when most of the value had a price then', async () => {
    const was = (a, b) => ({ was: { ...a && { 7: { '': { usd: a } } }, ...b && { 30: { '': { usd: b } } } } }), cards = [c151('001', { quantity: 2 }), c151('002'), c151('003', { missing: true })], big = c151('004');
    await start({ binders: [BINDER], cards, prices: known({ '001': price({ '': { usd: 10 } }, was(8)), '002': price({ '': { usd: 30 } }, was(33, 20)), '003': price({ '': { usd: 500 } }, was(1, 1)), '004': price({ '': { usd: 80 } }) }) }); S.prices.set('en:sv03.5-004', db.prices['en:sv03.5-004']);
    const week = PRICES.change(S.cards, 7), month = PRICES.change(S.cards, 30); near(week.usd, 1, 'In 7 days, 2 × $2 up and $3 down'); near(week.part, 1 / 49, 'As a part'); near(month.usd, 10, 'In 30 days'); same(PRICES.change([S.cards[0]], 30), null, 'Without a price from then'); same(PRICES.change([...S.cards, big], 30), null, 'With one for less than half of the value');
  });
  test('The server is asked for 100 cards at a time, and only for the ones that are due', async () => {
    const cards = CARDS.inSet('en', 'sv08').slice(0, 250).map((c, i) => card(c.card_id, i)), prices = Object.fromEntries(cards.map((c, i) => ['en:' + c.card_id, price({ '': { usd: 1 } }, i < 30 ? {} : { due: iso(1) })]));
    await start({ binders: [BINDER], cards, prices }); await PRICES.want(S.cards); same(db.log.map(l => l[2]).sort((a, b) => a - b), [20, 100, 100], 'The requests'); db.log.length = 0; await PRICES.want(S.cards); same(db.log, [], 'Asked again right away');
  });
  test('The server is down: the last prices stay, with their own date', async () => {
    const old = iso(80); await start({ binders: [BINDER], cards: [c151('010'), c151('011')], prices: known({ '010': price({ '': { usd: 7 } }, { usd_at: old, due: iso(1) }) }) }); db.down = true; await PRICES.want(S.cards);
    const w = PRICES.worth(S.cards[0]); same([w.usd, w.at], [7, old], 'The price and its date'); same(PRICES.of(S.cards[1]), null, 'A card that never had one'); same(PRICES.waiting(S.cards), false, 'Still waiting');
  });
  test('Reading TCGdex’s answer: each version, both shops, and nothing for a price of 0', () => {
    const at = '2026-12-22T09:53:00.000Z', shops = (usd, usd2, eur, eur2) => ({ tcgplayer: { updated: at, unit: 'USD', normal: { productId: 7, marketPrice: usd }, 'reverse-holofoil': { productId: 7, marketPrice: usd2 } }, cardmarket: { updated: at, unit: 'EUR', idProduct: 9, trend: eur, 'trend-holo': eur2 } });
    const raw = pricing => ({ id: 'sv03.5-001', rarity: 'Common', set: { id: 'sv03.5' }, variants_detailed: [{ type: 'normal' }, { type: 'reverse' }], pricing });
    same(PRICE_SOURCE.read(raw(shops(1.5, 4, 1.2, 3))), { of: { '': { usd: 1.5, tp: 7, eur: 1.2, cm: 9 }, 'reverse-holofoil': { usd: 4, tp: 7, eur: 3, cm: 9 } }, usd_at: at, eur_at: at }, 'What it reads');
    const none = PRICE_SOURCE.read(raw(shops(0, null, 0, 0))); yes(Object.values(none.of).every(p => p.usd === undefined && p.eur === undefined) && !none.usd_at && !none.eur_at, text(none));
  });
  test('What to search for on PriceCharting', () => {
    const find = (lang, id) => { const c = CARDS.get(lang, id); return API.priceCharting(c, lang === 'ja' ? c.en : c.name); };
    same(['30th-140', 'swsh7-215', 'base1-4', 'swshp-SWSH039', 'swsh12.5gg-GG69', '30th-c-001', 'sv03.5-199', 'ex6-105'].map(id => find('en', id)), ['Scraggy 140 pokemon 30th Celebration', 'Umbreon VMAX 215 pokemon Evolving Skies', 'Charizard 4 pokemon Base Set', 'Pikachu SWSH039 pokemon Promo',
      'Giratina VSTAR GG69 pokemon Crown Zenith', 'Charizard 4 pokemon 30th Celebration', 'Charizard ex 199 pokemon Scarlet & Violet 151', 'Charizard ex 105 pokemon Fire Red & Leaf Green'], 'English cards');
    same(find('ja', 'S6a-095'), 'Umbreon VMAX 95 pokemon japanese Eevee Heroes', 'A Japanese card'); same(find('ja', 'SV-P-001').split(' ').slice(-4), ['1/SV-P', 'pokemon', 'japanese', 'Promo'], 'A Japanese promo');
    same(API.priceCharting({ ...CARDS.get('en', 'base1-4'), number: '' }, 'Charizard'), 'Charizard pokemon Base Set', 'A card without a number');
    const bad = ['en', 'ja'].flatMap(lang => API.sets(lang).flatMap(s => CARDS.inSet(lang, s.id)).filter(c => !/^[\x20-\x7e]{12,}$/.test(API.priceCharting(c, lang === 'ja' ? c.en || API.englishHint(c.name) || c.name : c.name)))); same(bad.map(c => c.card_id), [], 'Cards in our lists without a search');
  });
  test('A card someone added by hand gets a PriceCharting search only if there’s enough to go by', () => {
    const hand = (name, number, set_name, lang = 'en') => API.priceCharting({ card_id: 'manual-1', set_id: 'manual', lang, name, number, set_name, set_total: null }, name);
    same([hand('Pikachu', '025', 'My set'), hand('Pikachu', '', 'My set'), hand('Pikachu', '25', '')], ['Pikachu 25 pokemon My set', 'Pikachu pokemon My set', 'Pikachu 25 pokemon'], 'With enough'); same([hand('Pikachu', '', ''), hand('', '', 'My set'), hand('ピカチュウ', '', '', 'ja'), hand('謎', '1', '謎', 'ja')], ['', '', '', ''], 'Without');
  });

  /* ---------- binders from before ---------- */
  about('Binders people made before');
  test('Opening one from before sizes, goals and copies changes nothing in the database', async () => {
    const { page_cols, page_rows, ...old } = BINDER; await start({ binders: [old], cards: [c151('001', { prices: { at: iso(30), usd: { normal: 4 }, eur: 3 } }), c151('002', { position: 9 })] }); const before = copy([db.binders, db.cards]); await S.load(); await PRICES.want(S.cards);
    same([db.binders, db.cards], before, 'What’s saved'); same(S.size(S.binders[0]), { cols: 3, rows: 3 }, 'Its size'); same(PRICES.worth(S.cards[0]).usd, 4, 'A price that was saved with the card'); yes(!db.log.some(([what]) => ['insert', 'upsert', 'update', 'delete'].includes(what)), 'Something was saved');
  });
  test('Supabase says twice who’s signed in, as it does after an hour away: the binders still open', async () => {
    await start({ binders: [BINDER], cards: [card('sv03.5-001', 0)] }); S.binders = S.cards = []; const loading = S.load(); S.user = { id: 'me' }; await loading; same([S.binders.length, S.cards.length], [1, 1], 'Binders and cards');
  });
  test('Not signed in: adding cards keeps the old ones as they are, and signing up brings all of it along', async () => {
    const { page_cols, page_rows, ...old } = BINDER, cards = [c151('001'), c151('002', { position: 9 })]; await start({ guest: true, binders: [old], cards }); await S.put('b1', [brief('sv03.5-003')]).saved;
    const kept = JSON.parse(storage.getItem('mekuru.guest')); same(kept.cards.slice(0, 2), cards, 'The old cards'); same(kept.binders, [old], 'The binder'); same(kept.cards.map(c => c.position), [0, 9, 1], 'The pockets');
    S.user = { id: 'me' }; await S.importGuest(); same([db.binders.length, db.cards.length, storage.getItem('mekuru.guest')], [1, 3, null], 'What’s in the account'); same(inside().map(c => [c.position, c.card_id]), [[0, 'sv03.5-001'], [1, 'sv03.5-003'], [9, 'sv03.5-002']], 'Its cards');
  });

  /* ---------- backgrounds ---------- */
  about('Backgrounds');
  test('Every word, line and button can be read on any color, with a pattern or without', () => {
    const steps = ['00', '33', '66', '99', 'cc', 'ff'], colors = [...steps.flatMap(r => steps.flatMap(g => steps.map(b => '#' + r + g + b))), ...LOOK.COLORS.slice(1).map(([, color]) => color), '#777777', '#ffe600', '#39ff14', '#ff10f0'];
    for (const color of colors) for (const pattern of [false, true]) {
      const { vars, print } = LOOK.shades(color, pattern), page = ['--bg', '--raise', '--high', '--glow', '--tabs'].map(k => vars[k]).concat(print), { contrast } = LOOK;
      const least = (what, want, on = page) => { const worst = Math.min(...on.map(c => contrast(vars[what], c))); yes(worst >= want, `${what} on ${color} is only ${worst.toFixed(2)}`); };
      same(vars['--bg'], color, 'The page'); yes(contrast(color, print) >= 1.3, `the strongest pattern can hardly be seen on ${color}`); for (const words of ['--text', '--soft', '--brass', '--bad', '--up']) least(words, 4.5);
      least('--edge', 3); least('--hint', 4.5, [vars['--raise']]); least('--on-brass', 4.5, [vars['--brass']]); if (vars['--btn']) { least('--on-btn', 4.5, [vars['--btn']]); least('--on-btn', 4.5, [vars['--btn-hover']]); least('--btn', 3); }
    }
  });
  test('The default changes nothing, and going back to it leaves nothing behind', () => {
    const { style } = document.documentElement; same(LOOK.shades(LOOK.DEFAULT.color, false).vars, {}, 'Its shades'); LOOK.apply({ color: '#ffffff', pattern: 'foil', strength: 10 });
    const during = [LOOK.now?.pattern, style.getPropertyValue('--bg'), style.getPropertyValue('color-scheme')]; LOOK.apply(null); same(during, ['foil', '#ffffff', 'light'], 'White with card foil'); same([LOOK.now, style.length], [null, 0], 'And then the default');
  });
  test('Only a background this site can draw counts', () => {
    const good = { color: '#1a2747', pattern: 'stars', strength: 4 }; same(LOOK.valid({ ...good, more: 1 }), good, 'A good one, without what else is in it');
    const wrong = [{ color: 'red' }, { color: '#FFFFFF' }, { color: '#fff' }, { color: '#1a2747;' }, { pattern: 'dots' }, { pattern: 'toString' }, { pattern: null }, { strength: 0 }, { strength: 11 }, { strength: 2.5 }, { strength: '4' }].map(l => ({ ...good, ...l }));
    for (const bad of [null, 'stars', [], {}, ...wrong]) same(LOOK.valid(bad), null, text(bad));
  });
  test('Patterns are plain drawings, and a stronger one has more color', () => {
    for (const name of Object.keys(LOOK.PATTERNS).filter(n => n !== 'none')) {
      const draw = strength => new DOMParser().parseFromString(decodeURIComponent(LOOK.tile(name, '#523e2d', strength).slice('url("data:image/svg+xml,'.length, -2)), 'image/svg+xml'), svg = draw(1), strong = d => +d.querySelector('g').getAttribute('opacity');
      yes(svg.documentElement.localName === 'svg' && !svg.querySelector('parsererror'), `${name} isn’t a drawing`); same([...svg.querySelectorAll('script,style,image,text,a,foreignObject,animate,animateTransform,set')].map(e => e.localName), [], `What doesn’t belong in ${name}`);
      yes(strong(svg) < strong(draw(5)) && strong(draw(5)) < strong(draw(10)) && strong(draw(10)) === 1, `${name} doesn’t get stronger`);
    }
  });
  test('It’s kept in one’s own account and in the browser, and nothing is kept for the default', async () => {
    const look = { color: '#1a2747', pattern: 'stars', strength: 4 }, people = () => copy(db.profiles).map(p => [p.id, p.display_name, p.background]); await start({ profiles: [{ id: 'me', display_name: 'Ann', background: null }, { id: 'you', display_name: 'Bo', background: null }] });
    await S.setLook(look); same(people(), [['me', 'Ann', look], ['you', 'Bo', null]], 'The accounts'); same(S.profile.background, look, 'What the site knows'); await S.setLook(null); same(people(), [['me', 'Ann', null], ['you', 'Bo', null]], 'Back to the default');
    LOOK.keep(look); same(JSON.parse(storage.getItem('mekuru.look')), look, 'The browser’s copy'); LOOK.keep({ ...LOOK.DEFAULT }); same(storage.getItem('mekuru.look'), null, 'For the default');
  });

  /* ---------- the binder an AI fills ---------- */
  // What the AI picks from here: real cards, and what they'd cost. The AI itself is a list of IDs, right or wrong.
  about('A binder made with AI');
  const POOL = count(60).map(i => `sv03.5-${String(i + 1).padStart(3, '0')}`), isKnown = id => POOL.includes(id) || id === 'swsh7-215', wish = more => THEME.request({ theme: 'cozy sleeping Pokémon', cols: 3, rows: 3, pages: 2, ...more });
  const filled = (more, rest) => THEME.fill({ request: wish(more), known: isKnown, ...rest }), pagesOf = (ids, n) => Array.from({ length: Math.ceil(ids.length / n) }, (_, i) => ids.slice(i * n, i * n + n)), inIt = out => out.slots.filter(Boolean), A = 'swsh7-215';
  test('3×3 and 2 pages: 18 cards that exist, no two the same', () => { const out = filled({}, { pages: pagesOf(POOL.slice(0, 18), 9) }); same(out.slots, POOL.slice(0, 18), 'The pockets, in the order the AI chose'); yes(inIt(out).every(id => CARDS.get('en', id)) && unique(out.slots) && !out.empty, 'Something is wrong with them'); });
  test('A made-up card never gets in, and a spare takes its pocket', () => {
    const out = filled({}, { pages: [['sv03.5-999', 'nope', '', null, 7, 'constructor', ...POOL.slice(0, 9)], POOL.slice(9, 17)], spares: ['fake-1', POOL[30]] }); yes(inIt(out).every(isKnown) && unique(inIt(out)), 'There’s a card in it that isn’t on the list'); same([out.empty, out.slots.includes(POOL[30]), out.wrong], [0, true, 7], 'Empty pockets, the spare, and wrong ones');
  });
  test('Twice the same card: only if they asked for that', () => { const twice = { pages: [Array(9).fill(POOL[0]), POOL.slice(1, 10)] }; same(inIt(filled({}, twice)).filter(id => id === POOL[0]).length, 1, 'Not asked for'); same(inIt(filled({}, { ...twice, again: true })).filter(id => id === POOL[0]).length, 9, 'Asked for'); });
  test('A must-include card is in, also when the AI forgets it', () => {
    for (const pages of [[], [[]], pagesOf(POOL.slice(0, 18), 9), [['nope']], [[A], []]]) { const out = filled({ must: [A] }, { pages, spares: POOL.slice(20, 40) }); same(out.slots.filter(id => id === A).length, 1, 'How often it’s in there'); yes(unique(inIt(out)), 'Something is in there twice'); }
    same(inIt(filled({ must: POOL.slice(0, 18) }, { pages: pagesOf(POOL.slice(30, 48), 9) })).sort(), POOL.slice(0, 18), 'Eighteen of them, for eighteen pockets');
  });
  test('Trying again keeps locked cards in their pockets, and must-include cards', () => {
    let slots = filled({ must: [A] }, { pages: pagesOf(POOL.slice(0, 18), 9) }).slots;
    for (const from of [20, 30, 40]) { const locked = [[0, slots[0]], [13, slots[13]]], out = filled({ must: [A], locked, seen: slots }, { pages: pagesOf(POOL.slice(from, from + 18), 9) }); same([out.slots[0], out.slots[13], out.slots.includes(A), out.empty], [slots[0], slots[13], true, 0], 'After trying again'); yes(unique(out.slots), 'Something is in there twice'); slots = out.slots; }
  });
  test('Never over the budget, and cards without a price stay out of it', () => {
    const cost = id => id === A ? 6 : POOL.indexOf(id) === 3 ? null : POOL.indexOf(id) === 5 ? 0 : 2, out = filled({ budget: 20, must: [A] }, { pages: pagesOf(POOL.slice(0, 18), 9), cost }), usd = inIt(out).reduce((n, id) => n + cost(id), 0);
    yes(usd <= 20 && usd > 16, `It costs ${usd}`); yes(out.slots.includes(A) && out.slots.includes(POOL[5]) && !out.slots.includes(POOL[3]), 'The one they asked for, the one they have, or the one without a price'); same(out.empty, 18 - inIt(out).length, 'Empty pockets');
    same(inIt(filled({ budget: 0 }, { pages: pagesOf(POOL.slice(0, 18), 9), cost })), [POOL[5]], 'With nothing to spend');
  });
  test('Must-include cards that can’t fit: it says so before asking the AI', () => {
    same(THEME.trouble(wish({ pages: 1, must: POOL.slice(0, 10) }), () => 0), { kind: 'room', cards: 10, pockets: 9 }, 'Too many'); same(THEME.trouble(wish({ budget: 10, must: POOL.slice(0, 3) }), () => 4), { kind: 'budget', usd: 12, budget: 10 }, 'Too expensive');
    same(THEME.trouble(wish({ budget: 12, must: POOL.slice(0, 3) }), () => 4), null, 'Just enough'); same(THEME.trouble(wish({ must: POOL.slice(0, 18) }), () => 9), null, 'No budget');
  });
  test('Too few cards: the rest of the pockets stay empty', () => { const out = filled({}, { pages: [POOL.slice(0, 5), []], spares: [POOL[7]] }); same([inIt(out).length, out.empty, out.slots[5]], [6, 12, POOL[7]], 'Cards, empty pockets, and the spare'); });
  test('Other pages keep every card, in the same order', () => {
    const at = (cols, rows) => ({ cols, rows }), was = POOL.slice(0, 18);
    let { slots, pages } = THEME.reflow(was, at(2, 2)); same([pages, slots.length, slots.filter(Boolean)], [5, 20, was], '3×3 to 2×2'); for (const [c, r] of [[4, 4], [4, 3], [2, 2], [3, 3]]) { ({ slots, pages } = THEME.reflow(slots, at(c, r))); same(slots.filter(Boolean), was, `To ${c}×${r}`); same(slots.length, pages * c * r, 'Pockets'); }
    const gaps = [null, POOL[0], null, null, null, null, null, null, null, null, POOL[1], ...Array(7).fill(null)]; same(THEME.reflow(gaps, at(2, 2)), { pages: 3, slots: [null, POOL[0], ...Array(8).fill(null), POOL[1], null] }, 'With empty pockets in between'); same(THEME.reflow([], at(3, 3)).pages, 1, 'Without cards');
    let most = { slots: Array(160).fill('x-1'), pages: 10 }; for (const [c, r] of [[3, 3], [4, 3], [2, 2], [4, 4]]) { most = THEME.reflow(most.slots, at(c, r)); yes(THEME.request({ theme: 'x', ...at(c, r), pages: most.pages }), `The biggest binder can still be made again as ${c}×${r}`); }
  });
  test('Totals are the priced cards added up, and change after a swap', async () => {
    const FOUR = count(4).map(i => `swsh10-00${i + 1}`), price = n => ({ usd_at: '2026-12-20T00:00:00.000Z', of: { '': { usd: n } } }); await start({ binders: [BINDER], prices: { 'en:swsh10-001': price(1.5), 'en:swsh10-002': price(2.25), 'en:swsh10-004': price(10), 'en:swsh10-003': { of: {} } } });
    const draft = ids => ids.map((id, position) => ({ ...CARDS.get('en', id), position, missing: position > 0 })), sums = cards => [PRICES.sum(cards.map(c => ({ ...c, missing: false }))), PRICES.owned(cards), PRICES.toFinish(cards)].map(s => [Math.round(s.usd * 100) / 100, s.none]); let cards = draft(FOUR.slice(0, 3));
    await PRICES.want([...cards, CARDS.get('en', FOUR[3])]); same(sums(cards), [[3.75, 1], [1.5, 0], [2.25, 1]], 'All of it, what they have, and what’s left to buy, with how many have no price'); cards = draft([FOUR[0], FOUR[3], FOUR[2]]); same(sums(cards), [[11.5, 1], [1.5, 0], [10, 1]], 'After swapping the second one');
  });
  test('What doesn’t make sense isn’t asked', () => { for (const x of [null, {}, { theme: ' ' }, { theme: 'x'.repeat(301) }, { cols: 5 }, { rows: 2 }, { pages: 0 }, { pages: 23 }, { pages: 1.5 }, { budget: -1 }, { budget: 'lots' }]) same(x && Object.keys(x).length ? wish(x) : THEME.request(x), null, text(x)); same([wish({ budget: '' }).budget, wish({ budget: '25' }).budget, wish({ must: [A, A, 'a b', 5] }).must], [null, 25, [A]], 'Tidied up'); });
  test('Cards named in the text are found without the AI too', () => {
    const said = t => THEME.named(t).map(x => x.said), all = (t, ai) => THEME.allNamed(t, ai).map(x => x.longer || x.said);
    same(said('all-blue ocean page, include Umbreon VMAX 215/203'), ['Umbreon VMAX 215/203'], 'One'); same(said('sunsets. Must include “Charizard ex”, Mew and Lapras please!'), ['Charizard ex', 'Mew', 'Lapras'], 'Three'); same(said('cozy sleeping Pokémon'), [], 'None'); same(said('include lots of blue cards and only holos'), [], 'Nothing that’s a card');
    same(all('blue page, include Umbreon VMAX 215/203', ['Umbreon VMAX']), ['Umbreon VMAX 215/203'], 'The AI’s, and more of it in the text'); same(all('blue page, include Mew', []), ['Mew'], 'Missed by the AI'); same(all('blue page', ['Charizard']), [], 'Made up by the AI'); same(all('a page for Pikachu and friends, plus Flabébé', ['Flabebe']), ['Flabebe'], 'Accents');
  });

  /* ---------- a page, designed in a chat ---------- */
  about('A page designed in a chat');
  const NINE = POOL.slice(0, 9), pageOf = more => THEME.page({ theme: 'calm night', cols: 3, rows: 3, slots: NINE, locked: [], must: [], budget: null, own: false, without: [], seen: [], ...more }), turned = (p, more) => THEME.change({ page: p, open: [], known: isKnown, ...more }), others = (a, b) => a.flatMap((id, i) => id === b[i] ? [] : [i]);
  test('Only the pockets a message is about change', () => {
    const p = pageOf(), out = turned(p, { open: [4], picks: [[4, POOL[20]], [0, POOL[21]], [8, POOL[22]]] }); same([others(out.slots, NINE), out.slots[4], out.empty], [[4], POOL[20], 0], 'The middle one'); same(turned(p, { open: [4], picks: [], spares: [POOL[30]] }).slots[4], POOL[30], 'A spare when the AI says nothing');
    same(turned(p, { open: [4], picks: [[4, 'made-up'], [4, NINE[0]], [4, null], 7] }).slots, NINE, 'Nothing it can use: the card that was there stays');
  });
  test('Locked cards and cards they asked for stay', () => {
    const p = pageOf({ locked: [0], must: [NINE[8]] }), all9 = [...NINE.keys()], out = turned(p, { open: all9, picks: all9.map(i => [i, POOL[20 + i]]) }); same(out.slots[0], NINE[0], 'Locked'); same(out.slots.filter(id => id === NINE[8]).length, 1, 'Asked for'); same(out.slots.filter(id => NINE.includes(id)).length, 2, 'Old cards that are left'); yes(unique(out.slots), 'Something is on it twice');
    yes(THEME.held(p, 0) && THEME.held(p, 8) && !THEME.held(p, 4), 'Which ones have to stay');
  });
  test('Another order keeps the same cards', () => { const out = turned(pageOf({ locked: [4] }), { open: [...NINE.keys()], arrange: true, picks: [...NINE].reverse().map((id, i) => [i, id]) }); same([[...out.slots].sort(), out.slots[4], out.slots[0]], [NINE, NINE[4], NINE[8]], 'After turning it around'); });
  test('A page stays within the budget, and has no hole if a cheaper card fits', () => {
    const cost = id => id === POOL[59] ? null : POOL.indexOf(id) < 20 ? 1 : POOL.indexOf(id) < 40 ? 6 : 2, usd = ids => ids.reduce((n, id) => n + (id ? cost(id) : 0), 0), empty = pageOf({ slots: Array(9).fill(null), budget: 20 }), open = [...NINE.keys()];
    const out = turned(empty, { open, cost, picks: open.map(i => [i, POOL[20 + i]]), spares: [POOL[59], ...POOL.slice(40, 58)] }); yes(usd(out.slots) <= 20 && !out.empty && !out.slots.includes(POOL[59]), `It costs ${usd(out.slots)}, with ${out.empty} empty pockets`); same(turned(empty, { open, cost, picks: open.map(i => [i, POOL[20 + i]]) }).empty, 6, 'Nothing cheaper: three of 6 dollars, and empty pockets');
    const dear = pageOf({ slots: [...NINE.slice(0, 8), POOL[30]], budget: 9 }); same(turned(dear, { open: [8], cost, gone: [POOL[30]], spares: [POOL[31], POOL[12]] }).slots, [...NINE.slice(0, 8), POOL[12]], 'Only the dear one goes'); same(turned(dear, { open: [8], cost, gone: [POOL[30]] }).slots[8], null, 'And leaves an empty pocket if nothing else fits');
  });
  test('A full page stays full when the new cards are dearer than the old ones', () => {
    const cost = id => POOL.indexOf(id) < 20 ? 1 : 2, open = [...NINE.keys()], out = turned(pageOf({ budget: 10 }), { open, cost, picks: open.map(i => [i, POOL[40 + i]]) });
    same([out.empty, out.slots.reduce((n, id) => n + (id ? cost(id) : 0), 0), out.changed.length], [0, 10, 1], 'Empty pockets, dollars, and new cards'); yes(out.slots.every((id, i) => id === NINE[i] || !NINE.includes(id)), 'An old card is in another pocket');
  });
  test('A card they name goes where they said, or in an empty pocket', () => {
    same(others(THEME.place(pageOf(), [A], [4]).slots, NINE), [4], 'In the middle'); same(THEME.place(pageOf({ slots: [...NINE.slice(0, 8), null] }), [A]).slots, [...NINE.slice(0, 8), A], 'The empty one'); const p = THEME.place(pageOf({ locked: [8] }), [A]); same([others(p.slots, NINE), p.must], [[7], [A]], 'A full page: the last one that may go'); same(THEME.place(pageOf({ locked: [...NINE.keys()] }), [A]), null, 'Everything locked');
  });
  test('Two cards change places, but not a locked one', () => { const p = pageOf({ locked: [8] }); same(others(THEME.swap(p, 0, 1).slots, NINE), [0, 1], 'The first two'); same(THEME.swap(p, 0, 8).slots, NINE, 'With a locked one'); same(THEME.swap(p, 0, 40).slots, NINE, 'With one that isn’t there'); });
  test('Another page size keeps every card in its row and column', () => {
    const big = THEME.resize(pageOf({ locked: [4] }), { cols: 4, rows: 4 }); yes(NINE.every((id, i) => big.slots[Math.floor(i / 3) * 4 + i % 3] === id), 'A card moved'); same([big.slots.length, big.locked, big.gone], [16, [5], []], 'Pockets, the locked one, and what had to go');
    const small = THEME.resize(pageOf({ locked: [8], must: [NINE[2]] }), { cols: 2, rows: 2 }); same([small.slots.includes(NINE[8]), small.slots.includes(NINE[2]), small.gone.length, small.locked], [true, true, 5, [small.slots.indexOf(NINE[8])]], 'A smaller one'); same(THEME.resize(pageOf({ must: NINE.slice(0, 5) }), { cols: 2, rows: 2 }), null, 'Too small for the ones that have to stay');
  });
  test('A page that can’t be right isn’t taken', () => { for (const x of [{ slots: NINE.slice(1) }, { slots: [...NINE.slice(0, 8), NINE[0]] }, { slots: [...NINE.slice(0, 8), 5] }, { cols: 5 }, { budget: -1 }, { theme: 'x'.repeat(301) }]) same(pageOf(x), null, text(x)); same(THEME.page(null), null, 'Nothing'); same(pageOf({ locked: [0, 0, 99], without: ['Pikachu', 'pikachu', ''] }).locked, [0], 'Pockets that don’t exist'); same(pageOf({ without: ['Pikachu', 'pikachu', ''] }).without, ['pikachu'], 'Twice the same Pokémon'); });

  /* ---------- running them ---------- */
  await Promise.all([CARDS.load('en'), CARDS.load('ja')]);
  const failed = [], place = new Map(), add = (tag, parent, words, kind) => { const el = document.createElement(tag); el.textContent = words; if (kind) el.className = kind; parent.append(el); return el; };
  for (const { part, name, run } of all) {
    if (!place.has(part)) { add('h2', list, part); place.set(part, add('ul', list, '')); }
    try { await run(); add('li', place.get(part), name); }
    catch (e) { failed.push(name); add('p', add('li', place.get(part), name, 'bad'), e.message); console.error(name, e); }
    await wait(0);
  }
  result.textContent = failed.length ? `${failed.length} of ${all.length} went wrong.` : `All ${all.length} passed.`; document.title = (failed.length ? '✗ ' : '✓ ') + document.title;
  window.RESULT = { passed: all.length - failed.length, failed };
})();

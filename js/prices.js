// What cards are worth. The prices are on the server, which gets new ones every day (supabase/functions/prices). Here
// they're read and added up, and the server is asked about cards that have none yet. They're all for ungraded cards.
(() => {
  const S = STORE, MINUTE = 6e4, SHOPS = PRICE_SOURCE.shops;
  const keyOf = c => c.lang + ':' + c.card_id;
  const copies = c => c.quantity > 1 && !c.missing ? c.quantity : 1;       // a pocket that's still empty needs just one
  // onChange: new prices came in, or a new exchange rate
  const P = window.PRICES = { source: PRICE_SOURCE.name, shops: Object.values(SHOPS).join(' and '), onChange: () => {} };

  /* ---------- euros ---------- */
  // Some cards only have a euro price. Those are turned into dollars. Today's rate is asked for the first time one of
  // them shows up.
  const memory = { get: k => { try { return localStorage.getItem('mekuru.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('mekuru.' + k, v); } catch {} } };
  let euro = Number(memory.get('euro')) || CONFIG.dollarsPerEuro, rate;
  const inDollars = eur => {
    rate ||= Date.now() - memory.get('euro-at') < 864e5 ? 1 : API.dollarsPerEuro().then(r => { if (r !== euro) { euro = r; P.onChange(); } memory.set('euro', r); memory.set('euro-at', Date.now()); }).catch(() => {});
    return eur * euro;
  };

  P.euro = () => euro;

  /* ---------- adding up ---------- */
  // Everything known about a card's price: from the server, or what was saved with the card before the server had any.
  // { usd_at, eur_at, of, at, was } (see js/price-source.js). was: what it went for 7 and 30 days before.
  P.of = c => S.prices.get(keyOf(c)) || c.prices || null;
  // One version of it: { usd, eur, tp, cm }. Prices from before versions had their own go by TCGplayer's words.
  P.one = (c, key = VERSIONS.clean(c.finish)) => {
    const p = P.of(c); if (!p) return {}; if (p.of) return p.of[key] || {};
    const old = p.usd || {}, k = key ? [key, key + '-holofoil'] : ['normal', 'holofoil', 'unlimited', 'unlimited-holofoil', ...Object.keys(old)];
    return { usd: old[k.find(k => old[k])], eur: key ? null : p.eur };
  };
  // What a card is worth in dollars, with the shop, and the time that price is from. No usd: nobody has a price for it.
  // about: it was turned into dollars. own: they set it themselves. graded: market prices don't fit it.
  P.worth = (c, key) => {
    if (c.custom_usd != null && key === undefined) return { usd: Number(c.custom_usd), own: true };
    if (c.grader) return { graded: true };
    const p = P.of(c), { usd, eur } = P.one(c, key);
    return usd > 0 ? { usd, shop: SHOPS.usd, at: p.usd_at || p.at } : eur > 0 ? { usd: inDollars(eur), about: true, eur, shop: SHOPS.eur, at: p.eur_at || p.at } : {};
  };
  // All of these together. Cards without a price are left out: none says how many, and graded how many of those are graded.
  P.sum = cards => {
    const all = { usd: 0, about: false, counted: 0, none: 0, graded: 0, at: '' };
    for (const c of cards) {
      const w = P.worth(c); if (w.usd == null) { all.none++; if (w.graded) all.graded++; continue; }
      all.counted++; all.usd += w.usd * copies(c); all.about ||= !!w.about; if (w.at > all.at) all.at = w.at;
    }
    return all;
  };
  P.owned = cards => P.sum(cards.filter(c => !c.missing));
  P.toFinish = cards => P.sum(cards.filter(c => c.missing));
  // How much the cards they have went up or down over the last 7 or 30 days, in dollars and as a part of what it was.
  // Only cards that had a price then count. Null when that's less than half of what it's all worth.
  P.change = (cards, days) => {
    let all = 0, now = 0, was = 0;
    for (const c of cards) {
      const w = c.missing ? {} : P.worth(c); if (!w.usd || w.own) continue; all += w.usd * copies(c);
      const then = ((P.of(c).was || {})[days] || {})[VERSIONS.clean(c.finish)] || {}, old = w.about ? then.eur && inDollars(then.eur) : then.usd;
      if (old) { now += w.usd * copies(c); was += old * copies(c); }
    }
    return was && now >= all / 2 ? { usd: now - was, part: now / was - 1 } : null;
  };

  /* ---------- asking ---------- */
  // Cards wait here until the server answers: up to 100 at a time, two times at once. Without a database there's no
  // server, so this browser asks the source itself, one card at a time and at most once a day for each.
  const EACH = S.sb ? 100 : 1, AT_ONCE = S.sb ? 2 : 6, PER_HOUR = S.sb ? 5000 : 500;
  const queue = new Map(), waiting = new Map(), asked = new Map(); let working = 0, failed = 0;
  // A card that's due, and that nobody asked about in the last half hour. After a try that failed: in the last minute.
  const isDue = c => c.set_id !== 'manual' && !(Date.parse((P.of(c) || {}).due) > Date.now()) && !(Date.now() - asked.get(keyOf(c)) < 30 * MINUTE);
  // Asks about the ones of these that are due, before any that were still waiting. Gives back a promise that they're done.
  P.want = cards => {
    const first = new Map(); let left = PER_HOUR; for (const t of asked.values()) if (Date.now() - t < 60 * MINUTE) left--;
    for (const c of cards) if (left > 0 && isDue(c)) { const k = keyOf(c); left--; asked.set(k, Date.now()); first.set(k, c); let done; const p = new Promise(d => { done = d; }); waiting.set(k, { p, done }); }
    const rest = [...queue]; queue.clear(); for (const [k, c] of [...first, ...rest]) queue.set(k, c);
    while (working < AT_ONCE && queue.size) work();
    return Promise.all(cards.map(c => (waiting.get(keyOf(c)) || {}).p));
  };
  P.waiting = cards => waiting.size > 0 && cards.some(c => waiting.has(keyOf(c)));
  async function work() {
    working++;
    while (queue.size) {
      const [{ lang }] = queue.values(), some = [...queue].filter(([, c]) => c.lang === lang).slice(0, EACH); for (const [k] of some) queue.delete(k);
      const end = (keys, again) => { for (const k of keys) { const w = waiting.get(k); waiting.delete(k); if (again) asked.set(k, Date.now() - 29 * MINUTE); if (w) w.done(); } };
      let ok = false; try { await S.askPrices(lang, some.map(([, c]) => c.card_id)); ok = true; failed = 0; } catch { failed++; }
      if (failed >= AT_ONCE) { end(queue.keys(), true); queue.clear(); }        // nobody answers, so leave it for now. The last prices stay
      end(some.map(([k]) => k), !ok); P.onChange();
    }
    working--;
  }
})();

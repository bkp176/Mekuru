// Where market prices come from. The server uses this file (supabase/functions/prices), and so does the browser when the
// site has no database. To get prices from somewhere else, write another source with the same parts and name it at the end.
//   id, name, shops   where it gets its prices. Shown next to them.
//   card(lang, id)    the prices of one card, or null if it doesn't know the card. No answer at all is an error.
//   again(prices)     when to look at that card again
// Prices look the same whatever the source is: when each shop's were last updated, and per version of the card (see
// js/versions.js) what it goes for in dollars and in euros, with the shop's product number. A price that isn't there is
// left out, never 0, and so is the date if a shop has no price at all.
// { usd_at, eur_at, of: { '': { usd, eur, tp, cm }, 'reverse-holofoil': { ... } } }
(() => {
  const more = n => n > 0, HOUR = 36e5, date = text => Number.isNaN(Date.parse(text)) ? undefined : new Date(text).toISOString();

  // TCGdex: free, no key needed, new prices once a day. https://tcgdex.dev
  const tcgdex = {
    id: 'tcgdex', name: 'TCGdex', shops: { usd: 'TCGplayer', eur: 'Cardmarket' },
    async card(lang, id) {
      const r = await fetch(`https://api.tcgdex.net/v2/${lang}/cards/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout?.(12000) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('TCGdex returned ' + r.status);
      return tcgdex.read(await r.json());
    },
    // It has new prices once a day, so there should be some 25 hours after the last. If not, try every 6 hours. Cards
    // without a price are tried every 3 days.
    again(prices) {
      const { usd_at, eur_at } = prices || {}, at = Math.max(Date.parse(usd_at) || 0, Date.parse(eur_at) || 0), now = Date.now();
      return new Date(at ? Math.max(at + 25 * HOUR, now + 6 * HOUR) : now + 72 * HOUR).toISOString();
    },
    read(card) {
      const raw = card.variants_detailed || [], main = card.pricing || {}, all = new Map(VERSIONS.list(raw, card.set ? card.set.id : '', card.rarity).map(v => [v.key, raw[v.i] || {}]));
      // It doesn't list the reverse holo of many older cards, but the shops sell it.
      const shop = main.cardmarket || {}, sold = main.tcgplayer && main.tcgplayer['reverse-holofoil'] || more(shop.trend) && more(shop['trend-holo']) && (all.get('').type || 'normal') === 'normal';
      if (sold && !all.has('reverse-holofoil')) all.set('reverse-holofoil', {});
      const out = { of: {} }, keys = [...all.keys()];
      // Only the regular card and the plain reverse holo can go by the card's own prices. The others need theirs.
      const from = new Map(keys.map(key => [key, all.get(key).pricing || (key === '' || key === 'reverse-holofoil' ? main : {})]));
      const product = (key, shop, id) => { const p = (from.get(key) || {})[shop]; return p && id(p); };
      const tpId = p => (Object.values(p).find(x => x && x.productId) || {}).productId, cmId = p => p.idProduct;
      for (const key of keys) {
        const v = all.get(key), tp = from.get(key).tcgplayer, cm = from.get(key).cardmarket, one = {};
        if (tp) {
          const reverse = v.type === 'reverse' || key === 'reverse-holofoil', first = /1st-edition/.test(key), holo = v.type === 'holo';
          const names = first ? ['1st-edition-holofoil', '1st-edition'] : reverse ? ['reverse-holofoil'] : holo ? ['holofoil', 'unlimited-holofoil'] : ['normal', 'unlimited'];
          const lists = Object.keys(tp).filter(k => tp[k] && typeof tp[k] === 'object'), alone = key !== '' && product('', 'tcgplayer', tpId) !== tpId(tp);
          const k = names.find(k => tp[k]) || (key === '' ? ['normal', 'holofoil', 'unlimited', 'unlimited-holofoil'].find(k => tp[k]) : alone && lists.length === 1 && lists[0]);
          const usd = k && (tp[k].marketPrice ?? tp[k].midPrice); if (more(usd)) { one.usd = usd; out.usd_at ??= date(tp.updated); }
          if (k && tp[k].productId) one.tp = tp[k].productId;
        }
        if (!one.tp && v.thirdParty && v.thirdParty.tcgplayer) one.tp = v.thirdParty.tcgplayer;
        if (cm) {
          // One product there can cover several versions. Then its price is for the regular card, and trend-holo for the reverse.
          const shared = keys.some(k => k !== key && !(k === '' && key === 'reverse-holofoil') && product(k, 'cardmarket', cmId) === cm.idProduct), withBase = key !== '' && product('', 'cardmarket', cmId) === cm.idProduct;
          const eur = key === '' ? [cm.trend, cm.avg, ...from.has('reverse-holofoil') ? [] : [cm['trend-holo'], cm['avg-holo']]] : key === 'reverse-holofoil' && withBase ? [cm['trend-holo'], cm['avg-holo']] : shared ? [] : [cm.trend, cm.avg, cm['trend-holo'], cm['avg-holo']];
          const price = eur.find(more); if (price) { one.eur = price; out.eur_at ??= date(cm.updated); }
          if (cm.idProduct) one.cm = cm.idProduct;
        }
        if (one.usd || one.eur || one.tp || one.cm) out.of[key] = one;
      }
      return out;
    },
  };

  globalThis.PRICE_SOURCE = tcgdex;
})();

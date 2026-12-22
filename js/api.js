// Card data. Everything that talks to TCGdex (https://tcgdex.dev) lives here,
// so swapping to another card database later only means changing this file.
(() => {
  const BASE = 'https://api.tcgdex.net/v2';
  const IMG = 'https://assets.tcgdex.net/';
  const mem = new Map();

  async function ask(path) {
    const r = await fetch(BASE + path, { signal: AbortSignal.timeout?.(12000) });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('Card database returned ' + r.status);
    return r.json();
  }
  function get(path) {
    if (!mem.has(path)) {
      // Now and then an answer never comes. After 12 seconds, ask once more.
      const p = ask(path).catch(e => { if (e.name === 'TimeoutError') return ask(path); throw e; });
      mem.set(path, p);
      p.catch(() => mem.delete(path));
    }
    return mem.get(path);
  }

  /* ---------- sets ---------- */
  // The English list also holds TCG Pocket, the phone game (set codes A1, B2a, P-A). Those aren't real cards.
  // Real Japanese sets have codes that look the same (S8b, M2a), so this check is for English only.
  const isDigital = (lang, setId) => lang === 'en' && /^([A-Z]\d+[a-z]?|P-[A-Z])$/.test(setId);
  const setIdOf = c => c.id.slice(0, c.id.length - c.localId.length - 1);

  async function liveSets(lang) {                   // newest first
    const all = await get(`/${lang}/sets?sort:field=releaseDate&sort:order=DESC`) || [];
    return all.filter(s => !isDigital(lang, s.id));
  }
  // The English sets come with the site (js/sets.js), because waiting for the live list made the first search slow.
  let english = window.SETS;
  const sets = async lang => lang === 'en' && english || liveSets(lang);
  // Gets the live list behind the scenes, and says if anything in it is newer than what we had.
  async function freshSets() {
    const was = english || [], now = await liveSets('en'), look = all => all.map(s => [s.id, s.cardCount.total, s.logo].join()).sort().join();
    english = now;
    return { changed: look(was) !== look(now), newSet: now.some(s => !was.some(x => x.id === s.id)) };
  }
  async function set(lang, id) {
    const s = await get(`/${lang}/sets/${encodeURIComponent(id)}`);
    return s && { ...s, cards: (s.cards || []).map(c => brief(c, lang, s)) };
  }
  function brief(c, lang, set) {
    let number = c.localId;
    try { number = decodeURIComponent(number); } catch {}      // one Unown is numbered "?"
    return {
      card_id: c.id, lang, name: c.name, number,
      set_id: set ? set.id : setIdOf(c), set_name: set ? set.name : setIdOf(c),
      set_total: set && set.cardCount && set.cardCount.official || null,
      image: c.image || null,
    };
  }

  // Any mix of the card list's filters, like { name: 'like:charizard', rarity: 'like:special illustration' }.
  // The list only has names, numbers and pictures. Rarity can be asked for, but isn't in the answer.
  async function list(filters) {
    const p = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
    const cards = (await get(`/en/cards?${p}`) || []).filter(c => !isDigital('en', setIdOf(c)));
    const known = async () => new Map((await sets('en')).map(s => [s.id, s]));
    let set = await known();
    if (cards.some(c => !set.has(setIdOf(c)))) { await freshSets().catch(() => {}); set = await known(); }       // from a brand-new set
    return cards.map(c => brief(c, 'en', set.get(setIdOf(c))));
  }
  // The code printed on the card, like OBF. Sub-sets share it: BRS:TG is the Trainer Gallery in BRS.
  const knownCode = code => (window.SETS || []).filter(s => s.code === code.toUpperCase()).map(s => s.id);
  async function setsByCode(code) {
    const known = knownCode(code); if (known.length) return known;
    const found = await get('/en/sets?abbreviation.official=eq:' + encodeURIComponent(code.toUpperCase()));
    return (found || []).map(s => s.id).filter(id => !isDigital('en', id));
  }

  /* ---------- names ---------- */
  // "Farfetch’d" -> "farfetchd", "Pokémon" -> "pokemon", "Nidoran♀" -> "nidoran f"
  const fold = s => s.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '')
    .replace(/♀/g, ' f').replace(/♂/g, ' m').replace(/[^a-z0-9 ]/g, '').replace(/ +/g, ' ').trim();
  // Same idea for Japanese: full-width and half-width match, and so do りざーどん and リザードン
  const foldJa = s => s.normalize('NFKC').toLowerCase().replace(/[\u3041-\u3096]/g, c => String.fromCharCode(c.charCodeAt(0) + 96)).replace(/[\s・:]/g, '');
  const isJapanese = s => /[\u3040-\u30ff\u3400-\u9fff]/.test(s);

  // Longest first, so "Mewtwo" is found before "Mew"
  const species = [...window.SPECIES.map(([en, ja]) => ({ en, ja, key: fold(en), jaKey: foldJa(ja) })), { en: 'Nidoran', ja: 'ニドラン', key: 'nidoran', jaKey: 'ニドラン' }];
  const byEnglish = [...species].sort((a, b) => b.key.length - a.key.length);
  const byJapanese = [...species].sort((a, b) => b.jaKey.length - a.jaKey.length);
  const unusual = species.filter(s => /[^A-Za-z0-9 ]/.test(s.en));
  const inJapanese = { mega: 'メガ', dark: 'わるい', light: 'やさしい', shining: 'ひかる', radiant: 'かがやく', alolan: 'アローラ', galarian: 'ガラル', hisuian: 'ヒスイ', paldean: 'パルデア', rockets: 'ロケット団', ex: 'ex', gx: 'gx', v: 'v', vmax: 'vmax', vstar: 'vstar' };

  function findSpecies(q) {
    if (isJapanese(q)) { const f = foldJa(q); return byJapanese.find(s => f.includes(s.jaKey)); }
    const f = ` ${fold(q)} `, tight = f.replace(/ /g, '');
    return byEnglish.find(s => f.includes(` ${s.key} `)) || byEnglish.find(s => s.key.length > 3 && tight.includes(s.key.replace(/ /g, '')));
  }
  function englishHint(jaName) { const s = isJapanese(jaName) && findSpecies(jaName); return s ? s.en : ''; }

  // The database matches exact spelling, so we ask it for a loose list ("probes", any of which may match)
  // and then check every word ourselves ("fits").
  const spellings = s => [s.ja, s.ja.normalize('NFKC'), s.ja.normalize('NFD'), s.en];     // some Japanese cards are listed in English
  const chunks = s => s.normalize('NFKC').split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort((a, b) => b.length - a.length);
  function nameSearch(lang, name) {
    if (lang === 'ja') {
      const s = findSpecies(name);
      if (isJapanese(name)) {
        const words = name.normalize('NFKC').split(/\s+/).filter(Boolean), longest = chunks(name)[0];
        const rest = s ? foldJa(name).replace(s.jaKey, '') : '';
        return {
          probes: s ? spellings(s) : [longest, foldJa(longest)],
          fits: n => words.every(w => foldJa(n).includes(foldJa(w))) || !!s && fold(n).startsWith(s.key) && fold(n).includes(rest),
        };
      }
      if (s) {
        const extra = fold(name).replace(s.key, ' ').split(' ').map(w => inJapanese[w]).filter(Boolean).map(foldJa);
        const words = fold(name).split(' ');
        return {
          probes: spellings(s),
          fits: n => foldJa(n).includes(s.jaKey) && extra.every(w => foldJa(n).includes(w)) || words.every(w => fold(n).includes(w)),
        };
      }
    }
    const words = fold(name.replace(/-(?=(ex|gx|v|vmax|vstar|legend|break)\b)/gi, ' ')).split(' ').filter(w => w && w !== 'and');
    const fits = n => { const f = fold(n); return words.every(w => f.includes(w)); };
    const tight = words.join(''), key = s => s.key.replace(/ /g, ''), plain = s => s.en.split(/[^A-Za-z0-9 -]/).sort((a, b) => b.length - a.length)[0].trim();
    const exact = unusual.filter(s => key(s) === tight).map(plain);          // "ho oh" -> "Ho-Oh"
    if (exact.length) return { probes: exact.flatMap(e => [e, e.replace(/-/g, ' ')]), fits };
    const pick = chunks(name).find(w => !/^(ex|gx|v|vmax|vstar|the|of|and)$/i.test(w)) || chunks(name)[0] || name;
    const stem = pick.length > 4 ? pick.replace(/s$/i, '') : pick;           // "rockets" also finds "Rocket's"
    const probes = [stem, ...unusual.filter(s => key(s).includes(fold(pick))).map(plain)];
    if (/poke/i.test(stem)) probes.push(stem.replace(/poke/i, 'Poké'));
    return { probes, fits };
  }

  /* ---------- Japanese search (English search is in search.js) ---------- */
  const tidy = q => q.normalize('NFKC').replace(/[|,*#]/g, ' ').replace(/\s+/g, ' ').trim();
  const num = s => /^\d+$/.test(s) ? String(parseInt(s, 10)) : String(s).toLowerCase();

  // "Charizard 4/102" -> { name: 'Charizard', no: '4', of: 102 }.  "012/SV-P" -> { no: '012', promo: 'sv-p' }
  function parseQuery(q) {
    q = tidy(q);
    let no = null, of = null, promo = null, m;
    if ((m = q.match(/(?:^| )([a-z]{0,5}\d+[a-z]?) ?\/ ?([a-z]{0,5}\d+|[a-z]{1,3}-p)(?= |$)/i))) {
      no = m[1];
      if (/-p$/i.test(m[2])) promo = m[2].toLowerCase(); else if (/^\d+$/.test(m[2])) of = parseInt(m[2], 10);
    } else if ((m = q.match(/(?:^| )([a-z]{0,5}\d+[a-z]?)$/i))) no = m[1];
    if (m) q = q.replace(m[0], ' ').replace(/\s+/g, ' ').trim();
    return { name: q, no, of, promo };
  }

  async function find(lang, { name, no, of, promo }) {
    if (!name && !no) return [];
    const p = new URLSearchParams(), who = name ? nameSearch(lang, name) : null;
    if (who) p.set('name', 'like:' + [...new Set(who.probes)].join('|'));
    if (no) p.set('localId', 'like:' + no);
    if (of) p.set('set.cardCount.official', 'eq:' + of);
    if (promo) p.set('set.id', 'like:' + promo);
    const [raw, setList] = await Promise.all([get(`/${lang}/cards?${p}`), sets(lang).catch(() => [])]);
    const known = new Map(setList.map((s, i) => [s.id.toLowerCase(), { s, i }]));
    return (raw || [])
      .filter(c => !isDigital(lang, setIdOf(c)) && (!who || who.fits(c.name)) && (!no || num(c.localId) === num(no)) && (!promo || setIdOf(c).toLowerCase() === promo))
      .map(c => ({ c, k: known.get(setIdOf(c).toLowerCase()) }))
      .sort((a, b) => (a.k ? a.k.i : 1e4) - (b.k ? b.k.i : 1e4))            // newest set first
      .map(({ c, k }) => brief(c, lang, k && k.s));
  }

  async function search(lang, q) {
    const ask = parseQuery(q), whole = tidy(q).toLowerCase(), words = whole.split(' ');
    const named = (list, t) => list.filter(s => s.id.toLowerCase() === t || s.name.normalize('NFKC').toLowerCase().includes(t));
    const inSets = async (ids, rest) => (await find(lang, parseQuery(rest))).filter(c => ids.has(c.set_id));
    const setList = await sets(lang).catch(() => []);
    // "umbreon s8b": the last word is exactly a set's code
    const coded = words.length > 1 && setList.find(s => s.id.toLowerCase() === words[words.length - 1]);
    let cards = coded ? await inSets(new Set([coded.id]), words.slice(0, -1).join(' ')) : [];
    if (!cards.length) cards = await find(lang, ask);
    // "mewtwo 151" could mean card number 151 or the set called 151, so show both
    const last = words[words.length - 1];
    if (!coded && ask.name && /^\d{3}$/.test(last) && !/\//.test(q)) {
      const ids = new Set(setList.filter(s => new RegExp(`(^|\\D)${last}$`).test(s.name)).map(s => s.id)), seen = new Set(cards.map(c => c.card_id));
      if (ids.size) cards = [...cards, ...(await inSets(ids, words.slice(0, -1).join(' '))).filter(c => !seen.has(c.card_id))];
    }
    if (!cards.length && ask.of) cards = await find(lang, { ...ask, of: null });
    if (!cards.length && ask.no && ask.name) cards = await find(lang, { name: tidy(q).replace(/\/.*/, '') });   // "Energy Removal 2"
    // "pikachu 151" or "umbreon evolving skies": try the end of the search as a set name
    for (let i = Math.max(1, words.length - 4); i < words.length && !cards.length; i++) {
      const ids = new Set(named(setList, words.slice(i).join(' ')).map(s => s.id));
      if (ids.size) cards = await inSets(ids, words.slice(0, i).join(' '));
    }
    return { cards, sets: named(setList, whole).slice(0, 4) };
  }

  /* ---------- prices ---------- */
  // Boil the price data down to what we store with each card. usd_at and eur_at are when each price was last updated.
  function prices(card) {
    const out = { at: new Date().toISOString(), usd: {}, eur: null };
    const tp = card.pricing && card.pricing.tcgplayer, cm = card.pricing && card.pricing.cardmarket;
    if (tp) for (const [k, v] of Object.entries(tp)) {
      const price = v && typeof v === 'object' ? (v.marketPrice ?? v.midPrice) : null;
      if (price > 0) out.usd[k] = price;
    }
    if (cm) out.eur = [cm.trend, cm.avg, cm['trend-holo'], cm['avg-holo']].find(n => n > 0) ?? null;
    if (tp && tp.updated) out.usd_at = tp.updated;
    if (cm && cm.updated) out.eur_at = cm.updated;
    return out;
  }
  async function details(lang, id, fresh) {
    const path = `/${lang}/cards/${encodeURIComponent(id)}`;
    if (fresh) mem.delete(path);
    const c = await get(path);
    return c && { prices: prices(c), holo: !!(c.variants && c.variants.holo && !c.variants.normal) };      // holo: it was only ever printed shiny
  }

  // Today's exchange rate. Free, and needs no key (https://frankfurter.dev).
  async function dollarsPerEuro() {
    const r = await fetch('https://api.frankfurter.dev/v2/rate/EUR/USD'), { rate } = await r.json();
    if (!(rate > .5 && rate < 2)) throw new Error('No exchange rate');
    return rate;
  }

  /* ---------- pictures ---------- */
  // Links to try, best first. js/pictures.js fills in English cards TCGdex has no picture of. It's looked up here,
  // each time a card is drawn, so cards that were saved without a picture get one too.
  function pictures(card, quality) {
    const links = [], extra = card.lang === 'en' && (window.PICTURES || {})[card.card_id];
    if (card.image && card.image.startsWith(IMG)) links.push(`${card.image}/${quality}.webp`);
    if (extra && quality === 'high') links.push(extra.replace(/\.png$/, '_hires.png').replace(/\/small$/, '/large'));
    if (extra) links.push(extra);
    return links;
  }
  // When the second kind of link is dead, we're sent the back of a card instead of an error.
  // No real picture has any of these sizes.
  const isStandIn = img => ['640x892', '245x341', '734x1023'].includes(`${img.naturalWidth}x${img.naturalHeight}`);

  window.API = { sets, freshSets, set, list, knownCode, setsByCode, search, details, dollarsPerEuro, pictures, isStandIn, englishHint, fold, species };
})();

// Everything that isn't in the site's own files: pictures, and sets that came out since js/cards-en.js and js/cards-ja.js
// were made. All of it comes from TCGdex (https://tcgdex.dev), so swapping to another card database later mostly means
// changing this file. Prices are in js/price-source.js.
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
  // Newest first. They come with the site (js/sets.js and js/sets-ja.js). A hidden one is only there so it doesn't come
  // back as a new set.
  const files = { en: window.SETS || [], ja: window.SETS_JA || [] }, known = {};
  const lists = { en: files.en.filter(s => !s.hidden), ja: files.ja.filter(s => !s.hidden) };
  const sets = lang => lists[lang];
  const setOf = (lang, id) => { if (!known[lang] || known[lang].from !== lists[lang]) known[lang] = { from: lists[lang], map: new Map(lists[lang].map(s => [s.id, s])) }; return known[lang].map.get(id); };
  // TCGdex's English list also holds TCG Pocket, the phone game (set codes A1, B2a, P-A). Those aren't real cards. Its
  // Japanese list has Chinese sets in it, and a few sets twice.
  const isReal = (lang, id) => !(lang === 'en' ? /^([A-Z]\d+[a-z]?|P-[A-Z])$/ : /^CS|\+$/).test(id) && !files[lang].some(s => s.hidden && s.id === id);
  // Other things people call a set
  const ALSO = { en: { cel25: '25th anniversary', cel25cc: '25th anniversary', '2021swsh': '25th anniversary', '30th': 'anniversary', '30th-c': 'anniversary' }, ja: { S8a: '25th', 'S8a-P': '25th', M6a: 'anniversary', CP6: '20th' } };
  const nicknames = (lang, id) => ALSO[lang][id] || '';
  // Sets that have every typed word in their name, code or nicknames
  function findSets(lang, text) {
    const words = text.trim().split(/\s+/).filter(Boolean).map(w => isJapanese(w) ? foldJa(w) : fold(w)).filter(Boolean);
    return lists[lang].filter(s => { const all = `${fold(`${s.name} ${s.id} ${s.code || ''} ${nicknames(lang, s.id)}`)} ${foldJa(s.ja || '')}`; return words.every(w => all.includes(w)); });
  }
  // Smaller sets that come inside another one, like a Trainer Gallery or a Shiny Vault
  const isSubset = s => /(gallery|vault|collection)$/i.test(s.name);
  const subsets = (lang, set) => (set.parts || []).filter(p => p.kind === 'subset').map(p => setOf(lang, p.set)).filter(Boolean);
  // How many cards complete a set, with the ones from other sets that belong to it
  const sizeOf = s => s.size || s.cardCount.total || s.cardCount.official || 0;
  // How many different cards of each set are among these: set ID -> number. Counts the same cards as sizeOf does.
  function countSets(lang, cards) {
    const mine = new Map(), out = new Map();
    for (const c of cards) if (c.lang === lang) { if (!mine.has(c.set_id)) mine.set(c.set_id, new Set()); mine.get(c.set_id).add(noOf(c)); }
    for (const s of lists[lang]) {
      const count = (set, fits) => [...mine.get(set) || []].filter(fits).length;
      const n = (s.parts || []).reduce((n, p) => n + (p.kind === 'promo' ? 0 : count(p.set, no => !p.cards || p.cards.includes(no))), count(s.id, no => !(s.alternates || []).includes(no)));
      if (n || mine.has(s.id)) out.set(s.id, n);
    }
    return out;
  }
  // A card's number in the card data, which is also the end of its ID
  const noOf = c => c.card_id.slice(c.set_id.length + 1);
  // The number that's really on a card, when the card data has another one: 4/102 or R/RGB
  const printed = c => ((setOf(c.lang, c.set_id) || {}).printed || {})[noOf(c)] || '';
  const readable = text => { try { return decodeURIComponent(text); } catch { return text; } };       // one Unown is numbered "?"

  // Looks for sets and cards that came out since our lists were made, once per visit. Promo sets keep growing, so the
  // newest sets are compared by how many cards they have. Says if there was anything new.
  const looks = {};
  const freshSets = lang => looks[lang] ||= look(lang).catch(e => { delete looks[lang]; throw e; });
  async function look(lang) {
    const [all] = await Promise.all([get(`/${lang}/sets?sort:field=releaseDate&sort:order=DESC`), CARDS.load(lang)]), ours = lists[lang];
    const due = (all || []).filter(s => isReal(lang, s.id) && (!setOf(lang, s.id) || ours.indexOf(setOf(lang, s.id)) < 15 && s.cardCount.total > setOf(lang, s.id).cardCount.total));
    const found = (await Promise.all(due.map(s => get(`/${lang}/sets/${encodeURIComponent(s.id)}`).catch(() => null)))).filter(Boolean), more = []; let count = 0;
    for (const s of found) {
      let set = setOf(lang, s.id); if (set) set.cardCount = s.cardCount;
      else more.push(set = { id: s.id, name: s.name, ...lang === 'ja' && { ja: s.name }, code: s.abbreviation && s.abbreviation.official, logo: s.logo && s.logo + '.webp', date: s.releaseDate, cardCount: s.cardCount });
      const extra = CARDS.add(lang, (s.cards || []).map(c => ({ card_id: c.id, lang, name: c.name, en: lang === 'ja' ? englishHint(c.name) : c.name, rarity: '', version: -1, number: readable(c.localId),
        set_id: s.id, set_name: set.ja || set.name, set_total: set.cardCount.official || null, image: c.image || null, twin: null })));
      count += extra; if (set.size) set.size += extra;
    }
    if (more.length) lists[lang] = [...more, ...ours];
    return more.length + count > 0;
  }

  /* ---------- names ---------- */
  // "Farfetch’d" -> "farfetchd", "Pokémon" -> "pokemon", "Nidoran♀" -> "nidoran f"
  const fold = s => s.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '')
    .replace(/♀/g, ' f').replace(/♂/g, ' m').replace(/[^a-z0-9 ]/g, '').replace(/ +/g, ' ').trim();
  // Same idea for Japanese: full-width and half-width match, and so do りざーどん and リザードン
  const foldJa = s => s.normalize('NFKC').toLowerCase().replace(/[\u3041-\u3096]/g, c => String.fromCharCode(c.charCodeAt(0) + 96)).replace(/[\s・:]/g, '');
  const isJapanese = s => /[\u3040-\u30ff\u3400-\u9fff]/.test(s);
  const species = [...window.SPECIES.map(([en, ja]) => ({ en, ja, key: fold(en), jaKey: foldJa(ja) })), { en: 'Nidoran', ja: 'ニドラン', key: 'nidoran', jaKey: 'ニドラン' }];
  const longestFirst = [...species].sort((a, b) => b.jaKey.length - a.jaKey.length);            // so ミュウツー is found before ミュウ
  // The Pokémon in a Japanese card name, in English. For cards that aren't in our lists.
  const englishHint = name => { const f = foldJa(name), s = isJapanese(name) && longestFirst.find(s => f.includes(s.jaKey)); return s ? s.en : ''; };

  /* ---------- PriceCharting ---------- */
  // What to search for there to find exactly this card, or '' if there's too little to go by. name: its English name.
  // They write 4 for 4/102 and 95 for 095/069, put smaller sets under the set they came in, and call these sets something else.
  const THEIRS = { 'sv03.5': 'Scarlet & Violet 151', SV2a: 'Scarlet & Violet 151', ex6: 'Fire Red & Leaf Green', hgss1: 'HeartGold & SoulSilver', ecard1: 'Expedition', ex4: 'Team Magma & Team Aqua' };
  function priceCharting(c, name) {
    const plain = s => (s || '').normalize('NFKD').replace(/[‘’]/g, "'").replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]+/g, ' ').replace(/ +/g, ' ').trim();
    const inside = lists[c.lang].find(s => (s.parts || []).some(p => p.kind === 'subset' && p.set === c.set_id)), own = setOf(c.lang, c.set_id), full = plain((inside || own || {}).name || c.set_name);
    const set = THEIRS[c.set_id] || (/\bPromos$/.test(full) ? 'Promo' : full), promo = c.lang === 'ja' && /^[a-z]+-P$/i.test(c.set_id);
    const no = plain(printed(c) || c.number).replace(/\/\d+$/, '').replace(/^0+(?=\d+$)/, ''), called = isJapanese(name) ? '' : plain(name);
    if (!(called ? no || set : no && set)) return '';
    return [called, no && promo ? `${no}/${c.set_id}` : no, 'pokemon', c.lang === 'ja' && 'japanese', set].filter(Boolean).join(' ');
  }

  /* ---------- money ---------- */
  // Today's exchange rate. Free, and needs no key (https://frankfurter.dev).
  async function dollarsPerEuro() {
    const r = await fetch('https://api.frankfurter.dev/v2/rate/EUR/USD'), { rate } = await r.json();
    if (!(rate > .5 && rate < 2)) throw new Error('No exchange rate');
    return rate;
  }

  /* ---------- pictures ---------- */
  // The card's own picture on TCGdex: the one it was saved with, or else the one from the card list, so a card that was
  // saved before there was a picture gets it later on. For a Japanese card, only a Japanese picture will do.
  function own(card) {
    const from = card.lang === 'ja' ? IMG + 'ja/' : IMG, listed = CARDS.get(card.lang, card.card_id);
    return [card.image, listed && listed.image].find(link => link && link.startsWith(from)) || null;
  }
  // Links to try, best first. js/pictures.js has English cards TCGdex has no picture of, or only a dead link. An English
  // reprint with no picture anywhere borrows the one from the card it was first printed as (CARDS.twin). It's all looked
  // up here, each time a card is drawn, so cards that were saved without a picture get one too.
  // A Japanese card has its own picture or none. It never shows an English one.
  function pictures(card, quality) {
    const links = [], extra = card.lang === 'en' && (window.PICTURES || {})[card.card_id], link = own(card), twin = CARDS.twin(card);
    if (extra && quality === 'high') links.push(extra.replace(/\.png$/, '_hires.png').replace(/\/small$/, '/large'));
    if (extra) links.push(extra);
    if (link) links.push(`${link}/${quality}.webp`);
    if (twin) links.push(...pictures(twin, quality));
    return links;
  }
  const hasPicture = card => !!own(card) || card.lang === 'en' && !!(window.PICTURES || {})[card.card_id];
  // When some of these links are dead, we're sent the back of a card instead of an error.
  // No real picture has any of these sizes.
  const isStandIn = img => ['640x892', '245x341', '734x1023'].includes(`${img.naturalWidth}x${img.naturalHeight}`);

  window.API = { sets, setOf, findSets, isSubset, subsets, sizeOf, countSets, noOf, printed, nicknames, freshSets, priceCharting, dollarsPerEuro, pictures, hasPicture, isStandIn, englishHint, fold, foldJa, isJapanese, species };
})();

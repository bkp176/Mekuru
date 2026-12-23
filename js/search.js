// Card search, in English and in Japanese. Every card comes with the site (see js/cards.js), so nothing has to be asked for.
// 1. read():  work out what each typed word is: a Pokémon, a number, a rarity, or some other word.
// 2. run():   check the cards against every word.
// 3. find():  if some words fit nothing, try other spellings, then settle for the closest cards.
(() => {
  const { fold, foldJa, isJapanese, species } = API;

  /* ---------- words collectors use ---------- */
  // Nicknames and the cards they mean. Look the card up on tcgdex.dev before adding one.
  const NICKNAMES = {
    en: { 'Moonbreon': ['swsh7-215'], 'Bubble Mew': ['sv04.5-232'], 'Van Gogh Pikachu': ['svp-085'], 'Chonkachu': ['swsh4-188', 'swsh4-44'], 'Fat Pikachu': ['base1-58'], 'Birthday Pikachu': ['basep-24', 'cel25cc-CC008'] },
    ja: { 'Moonbreon': ['S6a-095'], 'Bubble Mew': ['SV4a-347'], 'Chonkachu': ['S4-114', 'S4-031'], 'Fat Pikachu': ['PMCG1-035'], 'Birthday Pikachu': ['S8a-P-007'] },
  };
  // is: how the card data spells it. says: what people type. The first one that fits wins, so order matters.
  const RARITIES = {
    en: [
      { id: 'sir', name: 'Special Illustration Rare', is: /^special illustration/i, says: /\b(special (illustration|art)( rare)?|sir|sar)\b/i },
      { id: 'ir', name: 'Illustration Rare', is: /^illustration rare/i, says: /\b((illustration|art) rare|ir|ar)\b/i },
      { id: 'hyper', name: 'Hyper Rare', is: /hyper rare/i, says: /\b((mega )?hyper rare|m?hr)\b/i },
      { id: 'secret', name: 'Secret Rare', is: /^secret rare/i, says: /\b((secret|rainbow)( rare)?|sr)\b/i },
      { id: 'ultra', name: 'Ultra Rare and Full Art', is: /^(ultra rare|full art)/i, says: /\b(ultra rare|full[- ]?arts?|ur|fa)\b/i },
      { id: 'double', name: 'Double Rare', is: /^double rare/i, says: /\b(double rare|rr)\b/i },
      { id: 'shiny', name: 'Shiny', is: /shiny/i, says: /\bshiny( (ultra )?rare)?\b(?! vault)/i },
      { id: 'rgb', name: 'RGB Rare', is: /^rgb/i, says: /\brgb( rare)?\b/i },
      { id: 'future', name: 'Futuristic Rare', is: /^futuristic/i, says: /\bfuturistic( rare)?\b/i },
      { id: 'pikachu', name: 'Pikachu Rare', is: /^pikachu rare/i },
      { id: 'attack', name: 'Mega Attack Rare', is: /^mega attack/i, says: /\bmega attack( rare)?\b/i },
      { id: 'bw', name: 'Black White Rare', is: /^black white/i, says: /\b(black (and )?white rare|bwr)\b/i },
      { id: 'amazing', name: 'Amazing Rare', is: /^amazing/i, says: /\bamazing( rare)?\b/i },
      { id: 'radiant', name: 'Radiant Rare', is: /^radiant/i },
      { id: 'ace', name: 'ACE SPEC', is: /^ace spec/i, says: /\bace ?spec\b/i },
      { id: 'classic', name: 'Classic Collection', is: /^classic/i },
      { id: 'legend', name: 'LEGEND', is: /^legend/i },
      { id: 'prime', name: 'Prime', is: /prime$/i },
      { id: 'lvx', name: 'LV.X', is: /lv\.x$/i },
      { id: 'holo', name: 'Holo Rare', is: /holo/i },
      { id: 'rare', name: 'Rare', is: /^rare$/i },
      { id: 'uncommon', name: 'Uncommon', is: /^uncommon/i, says: /\buncommon\b/i },
      { id: 'common', name: 'Common', is: /^common/i, says: /\bcommon\b/i },
      { id: 'promo', name: 'Promo', is: /^promo/i },
    ],
    ja: [
      { id: 'sar', name: 'Special Art Rare (SAR)', is: /^SAR$/, says: /\b(special (illustration|art)( rare)?|sir|sar)\b/i },
      { id: 'ar', name: 'Art Rare (AR)', is: /^AR$/, says: /\b((illustration|art) rare|ir|ar)\b/i },
      { id: 'mur', name: 'Mega Ultra Rare (MUR)', is: /^MUR$/, says: /\b(mega ultra rare|mur)\b/i },
      { id: 'ur', name: 'Ultra Rare (UR)', is: /^UR$/, says: /\b(ultra rare|ur)\b/i },
      { id: 'hr', name: 'Hyper Rare (HR)', is: /^HR$/, says: /\b((hyper|rainbow)( rare)?|hr)\b/i },
      { id: 'csr', name: 'Character Super Rare (CSR)', is: /^CSR$/, says: /\b(character super rare|csr)\b/i },
      { id: 'chr', name: 'Character Rare (CHR)', is: /^CHR$/, says: /\b(character rare|chr)\b/i },
      { id: 'ssr', name: 'Shiny Super Rare (SSR)', is: /^SSR$/, says: /\b(shiny super rare|ssr)\b/i },
      { id: 'sr', name: 'Super Rare (SR)', is: /^SR$/, says: /\b((super|secret) rare|full[- ]?arts?|sr|fa)\b/i },
      { id: 'rrr', name: 'Triple Rare (RRR)', is: /^RRR$/, says: /\b(triple rare|rrr)\b/i },
      { id: 'rr', name: 'Double Rare (RR)', is: /^RR$/, says: /\b(double rare|rr)\b/i },
      { id: 's', name: 'Shiny (S and SSR)', is: /^SS?R?$|^S$/, says: /\bshiny( rare)?\b/i },
      { id: 'rgb', name: 'RGB Rare', is: /^RGB$/, says: /\brgb( rare)?\b/i },
      { id: 'fr', name: 'Futuristic Rare', is: /^FR$/, says: /\bfuturistic( rare)?\b/i },
      { id: 'ma', name: 'Mega Attack Rare (MA)', is: /^MA$/, says: /\bmega attack( rare)?\b/i },
      { id: 'bwr', name: 'Black White Rare (BWR)', is: /^BWR$/, says: /\b(black (and )?white rare|bwr)\b/i },
      { id: 'a', name: 'Amazing Rare (A)', is: /^A$/, says: /\bamazing( rare)?\b/i },
      { id: 'k', name: 'Radiant (K)', is: /^K$/ },
      { id: 'ace', name: 'ACE SPEC', is: /^ACE$/, says: /\bace ?spec\b/i },
      { id: 'pr', name: 'Prism Star', is: /^PR$/ },
      { id: 'cc', name: 'Classic Collection', is: /^CC$/ },
      { id: 'st', name: 'Gold Star', is: /^ST$/ },
      { id: 'ss', name: 'LEGEND and Secret', is: /^SS$/ },
      { id: 'x', name: 'Crystal and Shining', is: /^X$/ },
      { id: 'h', name: 'Holo Rare', is: /^H$/ },
      { id: 'r', name: 'Rare (R)', is: /^R$/ },
      { id: 'u', name: 'Uncommon (U)', is: /^U$/, says: /\buncommon\b/i },
      { id: 'c', name: 'Common (C)', is: /^C$/, says: /\bcommon\b/i },
      { id: 'p', name: 'Promo', is: /^P$/ },
    ],
  };
  // From the rarest to the most common, for sorting
  const RANKS = {
    en: 'rgb hyper bw attack sir future pikachu secret ir shiny ultra classic legend lvx prime amazing radiant ace double holo rare uncommon common promo'.split(' '),
    ja: 'rgb mur ur bwr sar ma fr hr csr ssr sr st x ss ar chr s cc k a ace pr rrr rr h r u c p'.split(' '),
  };
  // Hundreds of cards have no rarity in the card data. They can be picked from the list of rarities too.
  const NONE = { id: 'none', name: 'No rarity listed', is: { test: () => false } };
  const kindOf = { en: new Map(), ja: new Map() };         // what the card data says -> which one of RARITIES that is
  const rarityOf = (lang, text) => { const m = kindOf[lang]; if (!m.has(text)) m.set(text, RARITIES[lang].find(r => r.is.test(text)) || NONE); return m.get(text); };
  const rank = (lang, c) => { const at = RANKS[lang].indexOf(rarityOf(lang, c.rarity).id); return at < 0 ? 99 : at; };
  // Real words for cards that the card lists don't mention. Dropped, and the page says so.
  const NOT_LISTED = /\b(alt(ernat(e|ive))?[- ]?arts?|alts?|tag team|(psa|bgs|cgc|sgc|ace|tag) ?\d+(\.\d)?|psa|bgs|cgc|sgc|graded|near ?mint|nm|lp|mp|lightly played|(1st|first) ed(ition)?|shadowless|unlimited|reverse( holo(foil)?)?(?! valley)|holo(foil)?s?|foil)\b/gi;
  // Eras aren't in the names of their sets
  const ERAS = {
    en: { sv: 'scarlet violet', swsh: 'sword shield', sm: 'sun moon', xy: 'xy', bw: 'black white', hgss: 'heartgold soulsilver', dp: 'diamond pearl' },
    ja: { sv: 'scarlet violet', s: 'sword shield', sm: 'sun moon', xy: 'xy', bw: 'black white', l: 'heartgold soulsilver legend', dp: 'diamond pearl', m: 'mega' },
  };
  const FILLER = new Set('a an and the of in from card cards pokemon tcg set rare english japanese'.split(' '));     // fine if they fit, fine if they don't
  const VARIANTS = new Set('ex gx v vmax vstar break legend prime lvx star'.split(' '));                             // part of a card's name, never of a set's

  /* ---------- small tools ---------- */
  const tidy = q => q.normalize('NFKC').replace(/[|,*#"“”]/g, ' ').replace(/\s+/g, ' ').trim();
  // "Umbreon ★" -> "umbreon star", "Charizard-GX" -> "charizard gx", "Bagon δ" -> "bagon delta"
  const plain = s => fold(s.replace(/[☆★]/g, ' star ').replace(/◇/g, ' prism star ').replace(/δ/g, ' delta ').replace(/LV\.X/gi, ' lvx ').replace(/-(?=(ex|gx|v|vmax|vstar|legend|break)\b)/gi, ' '));
  const tight = s => s.replace(/ /g, '');
  const digits = n => String(n).toLowerCase().replace(/(^|\D)0+(?=\d)/g, '$1');           // "085" and "85" are the same number, so are "TG06" and "TG6"
  const setId = id => digits(id.toLowerCase().replace('pt', '.')).replace(/-/g, '');      // "sv3", "sv03" and "SV3PT5" are how people write sv03 and sv03.5
  const speciesByKey = new Map(species.map(s => [tight(s.key), s])), speciesByJa = new Map(species.map(s => [s.jaKey, s]));

  // How many typing mistakes apart two words are. Two swapped letters count as one.
  function mistakes(a, b, limit) {
    if (Math.abs(a.length - b.length) > limit) return limit + 1;
    let before = [], last = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      for (let j = 1; j <= b.length; j++) {
        row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
      }
      before = last; last = row;
    }
    return last[b.length];
  }
  const allowed = word => word.length < 4 ? 0 : word.length < 6 ? 1 : word.length < 9 ? 2 : 3;

  /* ---------- what we know about every set and card ---------- */
  // Each word only has to be checked once per name and once per set, so that's how the cards are kept here.
  const indexes = {};
  async function ready(lang) { await CARDS.load(lang); return index(lang); }
  function index(lang) {
    const all = CARDS.all(lang), old = indexes[lang]; if (old && old.from === all) return old;
    const sets = new Map(API.sets(lang).filter(s => s.cardCount.total > 0).map((s, order) => {              // newest first
      const words = plain(s.name).split(' ').filter(Boolean), sub = API.isSubset(s) && words.slice(-2).map(w => w[0]).join('');
      const era = Object.keys(ERAS[lang]).find(k => new RegExp(`^${k}[\\dp-]`, 'i').test(s.id));
      return [s.id, { set: s, order, id: setId(s.id), name: words.join(' '), ja: foldJa(s.ja || ''), era: era ? [era, ...ERAS[lang][era].split(' ')] : [],
        words: [...words, ...sub ? [sub] : [], ...API.nicknames(lang, s.id).split(' ').filter(Boolean)] }];      // "Trainer Gallery" is also "TG"
    }));
    // The code printed on the card, like OBF. It also covers the set's own Trainer Gallery, Shiny Vault and so on.
    const codes = new Map();
    for (const x of sets.values()) if (x.set.code) {
      const key = x.set.code.toLowerCase(); codes.set(key, new Set([...codes.get(key) || [], x.set.id, ...API.subsets(lang, x.set).map(s => s.id)]));
    }
    // Sets with a Pokémon in their name, like Eevee Heroes. Typing the whole name means the set.
    const phrases = [...sets.values()].filter(x => x.name.includes(' ') && x.name.split(' ').some(w => speciesByKey.has(w))).map(x => ({ keys: x.name.split(' '), id: x.set.id, name: x.set.name }));
    const names = new Map(), rows = all.map((c, at) => {
      const id = c.name + '|' + c.en; let name = names.get(id);
      if (!name) { const words = plain(c.en || c.name).split(' ').filter(Boolean); names.set(id, name = { shown: c.en || c.name, words, text: words.join(' '), tight: words.join(''), ja: lang === 'ja' ? foldJa(c.name) : '' }); }
      return { c, at, name, info: sets.get(c.set_id), no: digits(c.number) };
    });
    return indexes[lang] = { lang, from: all, sets, codes, phrases, names: [...names.values()], rows };
  }

  /* ---------- 1. what was typed ---------- */
  function read(q, lang = 'en') {
    const ignored = [];
    let text = tidy(q).replace(/ ?\/ ?/g, '/').replace(/\b(lv\.?|level) ?x\b/gi, 'lvx').replace(/\bgold star\b/gi, 'star')
      .replace(/(\S) delta species\b|\bdelta species(?= \S)/gi, '$1 delta')
      .replace(/\b([a-z]{2,5}\d*(?:\.\d\w*)?)-([a-z]{0,4}\d+[a-z]?)\b/gi, '$1 $2')        // "sv03-223"
      .replace(/([\u3040-\u30ff\u3400-\u9fffー])(?=[a-z\d])|([a-z\d])(?=[\u3040-\u30ff\u3400-\u9fff])/gi, '$1$2 ');      // "ブラッキーVMAX"
    text = text.replace(NOT_LISTED, m => { ignored.push(m); return ' '; }).replace(/(^|\s)([rgb])\/rgb(?!\S)/gi, '$1$2_rgb');       // "R/RGB" is a number, not a rarity
    let rarity = null;
    for (const r of RARITIES[lang]) {
      const m = r.says && text.match(r.says); if (!m) continue;
      const rest = text.replace(m[0], ' ').trim();
      if (m[0].length < 3 && !rest) continue;           // "ar" is more likely the start of "Arceus"
      rarity = { ...r, raw: m[0] }; text = rest; break;
    }
    let words = text.split(/\s+/).flatMap(raw => {
      const m = raw.match(/^([a-z]{0,5}\d+[a-z]?)\/([a-z]{0,5}\d+|[a-z]{1,3}-?p)$/i), bare = raw.replace(/[^\w.!?]/g, '');
      if (/^[rgb]_rgb$/i.test(raw)) return [{ kind: 'num', raw: raw.replace('_', '/').toUpperCase(), key: raw.toLowerCase(), no: lang === 'ja' ? raw[0].toLowerCase() : raw.replace('_', '/').toLowerCase(), of: null }];
      if (m) return [{ kind: 'num', raw, key: m[1].toLowerCase(), no: digits(m[1]), of: /^\d+$/.test(m[2]) ? Number(m[2]) : null, promo: /p$/i.test(m[2]) ? setId(m[2]) : null }];     // "012/SV-P" is from the promo set SV-P
      if (isJapanese(raw)) { const key = foldJa(raw), sp = speciesByJa.get(key); return sp ? [{ kind: 'species', raw, key: tight(sp.key), sp }] : [{ kind: 'ja', raw, key }]; }
      if (/^[a-z]{0,5}\d{1,4}[a-z]?$/i.test(bare)) return [{ kind: 'num', raw, key: bare.toLowerCase(), no: digits(bare), of: null, id: setId(bare) }];
      return plain(raw).split(' ').filter(Boolean).map(key => ({ kind: 'word', raw: fold(raw) === key ? raw : key, key, id: setId(raw) }));
    });
    for (const [nick, ids] of Object.entries(NICKNAMES[lang])) {
      const keys = fold(nick).split(' ');
      if (!keys.every(k => words.some(w => w.key === k))) continue;
      words = [{ kind: 'nick', raw: nick, key: fold(nick), ids }, ...words.filter(w => !keys.includes(w.key))]; break;
    }
    for (const { keys, id, name } of indexes[lang] ? indexes[lang].phrases : []) for (let i = 0; i + keys.length <= words.length; i++)
      if (keys.every((k, j) => words[i + j].key === k)) words.splice(i, keys.length, { kind: 'word', raw: name, key: keys.join(' '), is: id });
    // Species can be typed as one word or several: "ho oh", "Mr. Mime", "typenull"
    for (let n = 3; n > 0; n--) for (let i = 0; i + n <= words.length; i++) {
      const run = words.slice(i, i + n), sp = run.every(w => w.kind === 'word' || w.kind === 'num' && !w.of && !w.promo) && speciesByKey.get(run.map(w => w.key).join(''));
      if (sp) words.splice(i, n, { kind: 'species', raw: run.map(w => w.raw).join(' '), key: tight(sp.key), sp });
    }
    const soft = words.filter(w => w.kind === 'word' && FILLER.has(w.key));
    if (soft.length < words.length) for (const w of soft) w.soft = true;
    return { words, rarity, ignored };
  }

  /* ---------- 2. checking ---------- */
  const looksLikeCode = w => /^[a-z0-9]{2,6}$/.test(w) && /[a-z]/.test(w) && (w.length < 4 || /\d/.test(w)) && !VARIANTS.has(w) && !ERAS.en[w] && !/^(swsh|sm|xy|bw|dp|hgss|tg|gg|sv|rc)\d/.test(w);
  // 1 if the word is in the set's name, ID or printed code. A bit less for the start of a word, so "dark charizard" isn't Charizard from Darkness Ablaze.
  function fitsSet(w, info) {
    if (w.kind === 'nick' || w.of || w.promo || VARIANTS.has(w.key)) return 0;
    if (w.kind === 'ja') return w.key.length > 1 && info.ja.includes(w.key) ? 1 : 0;
    if (w.is) return w.is === info.set.id ? 1 : 0;
    if (info.id === w.id || info.id === w.key || info.words.includes(w.key) || w.sets && w.sets.has(info.set.id)) return 1;
    return w.kind !== 'num' && (info.era.includes(w.key) || w.key.length > 2 && info.words.some(x => x.startsWith(w.key))) ? .9 : 0;
  }

  // How well one word fits a name, a number or a set. hit: 0 is not at all, 1 is fully.
  // like: names count for more than sets when both fit. rough: only part of a word fits.
  const NO = { hit: 0, like: 0, rough: 0 }, HALF = { hit: .5, like: 0, rough: 0 }, NAME = { hit: 1, like: 3, rough: 0 }, PART = { hit: 1, like: 3, rough: 1 }, NUMBER = { hit: 1, like: 1, rough: 0 }, ENDING = { hit: 1, like: 1, rough: 1 };
  const SETS = new Map([[0, NO], [.9, { hit: .9, like: 2, rough: 0 }], [1, { hit: 1, like: 2, rough: 0 }]]);
  function fitName(w, { words, text, ja }) {
    if (w.kind === 'ja') return ja.includes(w.key) ? ja === w.key ? NAME : PART : NO;
    if (w.kind === 'num') return words.includes(w.key) ? NAME : NO;               // "Energy Removal 2"
    if (w.kind === 'species') { for (let i = 0; i < words.length; i++) for (let n = 1, t = ''; n < 4 && i + n <= words.length; n++) { t += words[i + n - 1]; if (t === w.key) return NAME; } return NO; }
    const one = w.key.replace(/s$/, '');
    if (words.includes(w.key) || w.key === 'mega' && words[0] === 'm') return NAME;
    return words.some((n, i) => n.startsWith(w.key) || one.length > 3 && n === one || w.key.length > 2 && words.slice(i).join('').startsWith(w.key)) || w.key.length > 2 && !VARIANTS.has(w.key) && text.includes(w.key) ? PART : NO;
  }
  const once = (seen, key, work) => { let x = seen.get(key); if (x === undefined) seen.set(key, x = work()); return x; };
  function fit(w, { c, name, info, no }) {
    if (w.kind === 'nick') return w.ids.includes(c.card_id) ? NAME : NO;
    let half = NO;
    if (w.kind === 'num') {
      if (no === w.no) { if (w.promo ? info && info.id === w.promo : !w.of || w.of === c.set_total) return NUMBER; half = HALF; }
      else if (!w.of && !w.promo && /^\d+$/.test(w.no) && no.replace(/^\D+/, '') === w.no) return ENDING;      // "262" for SWSH262
    }
    const named = once(w.byName ||= new Map(), name, () => fitName(w, name)); if (named.hit) return named;
    const inSet = info ? once(w.bySet ||= new Map(), info, () => fitsSet(w, info)) : 0;
    return inSet ? SETS.get(inSet) : half;
  }

  function run(ask, ix) {
    const words = ask.words.map(({ byName, bySet, sets, ...w }) => w), { rarity } = ask, hard = words.filter(w => !w.soft), { sets } = ix;
    const text = hard.filter(w => w.kind === 'word' || w.kind === 'ja'), nums = hard.filter(w => w.kind === 'num'), nick = hard.find(w => w.kind === 'nick'), sp = hard.find(w => w.kind === 'species');
    const real = rarity ? ix.rows.filter(r => rarity.is.test(r.c.rarity)) : ix.rows, found = new Set();
    const take = test => { for (const r of real) if (test(r)) found.add(r); };

    // Printed set codes. "MEW" is also a Pokémon, so names are only tried as codes when nothing else fits.
    const codes = list => { for (const w of list) if (looksLikeCode(w.key)) { w.sets = ix.codes.get(w.key); w.bySet = null; } };
    // Sets that explain every typed word, leaving at most one card number over
    const named = () => [...sets.values()].map(info => {
      const left = hard.filter(w => !fitsSet(w, info));
      return left.length < hard.length && left.length < 2 && left.every(w => w.kind === 'num') && { info, no: left[0], extra: info.words.filter(x => !words.some(w => w.key.length && x.startsWith(w.key))).length };
    }).filter(Boolean).sort((a, b) => a.extra - b.extra || a.info.order - b.info.order);
    const fromSets = () => {
      const list = named(), whole = list.filter(x => !x.no), byNo = new Map(list.filter(x => x.no).map(x => [x.info, x.no]));
      if (byNo.size) take(r => byNo.has(r.info) && fit(byNo.get(r.info), r).hit);
      if (whole.length && !sp && (whole.reduce((n, x) => n + x.info.set.cardCount.total, 0) < 700 || rarity)) { const infos = new Set(whole.map(x => x.info)); take(r => infos.has(r.info)); }
      return list;
    };

    let list = [];
    if (nick) take(r => fit(nick, r).hit);
    else if (sp) { codes(text); take(r => fitName(sp, r.name).hit); }
    else {
      codes([...text, ...nums]); list = fromSets();
      const unknown = text.filter(w => ![...sets.values()].some(info => fitsSet(w, info))), pick = (unknown.length ? unknown : list.length && nums.length ? [] : text).filter(w => !VARIANTS.has(w.key) || text.length === 1);
      const long = pick.filter(w => w.key.length > 2 || w.kind === 'ja'), useful = long.filter(w => w.key !== 'energy').length ? long.filter(w => w.key !== 'energy') : long;
      if (useful.length) take(r => useful.some(w => once(w.byName ||= new Map(), r.name, () => fitName(w, r.name)).hit));
      if (!long.length && pick.length) take(r => pick.some(w => r.name.text === w.key));                                        // the Trainer called N
      if (!text.length && nums.length) take(r => nums.some(w => fit(w, r).like === 1 && (nums.length > 1 || fit(w, r) === NUMBER || !w.of)));
      if (!hard.length && rarity) take(() => true);
    }
    let r = rate();
    if (r.short && sp && nums.length) { codes([...text, ...hard.filter(w => w.kind === 'species')]); list = fromSets(); r = rate(); }
    // "foo evolving skies": the set explains more words than cards with foo in their name do
    else if (r.short && !sp && !nick) { const more = real.filter(r => r.info && text.some(w => fit(w, r).like === 2)); if (more.length < 700) { more.forEach(r => found.add(r)); r = rate(); } }
    return { ...r, sets: sp || nick ? [] : list.map(x => x.info.set), found: [...found] };

    function rate() {
      const exact = [...sets.values()].find(s => s.name === words.map(w => w.key).join(' ')), inName = new Map(), inSet = new Map();
      const said = w => words.some(x => x.key === w || x.kind === 'species' && x.key.includes(w));
      const rows = [...found].map(r => {
        const { info } = r, row = { c: r.c, at: r.at, score: 0, like: 0, rough: 0, extra: 0, order: info ? info.order : 1e4, hits: new Set() };
        for (const w of words) {
          const f = fit(w, r);
          if (w.soft) { row.like += f.hit / 10; continue; }
          row.score += w.is ? f.hit * w.key.split(' ').length : f.hit; row.like += f.like; row.rough += f.rough; if (f.hit > .5) row.hits.add(w);
        }
        if (exact && !sp && info === exact) row.like += 10;       // someone typed a set's full name
        // Two cards say 4/102: the first one, and a reprint years later that kept the number. The first one goes first.
        row.extra = once(inName, r.name, () => r.name.words.filter(w => !said(w)).length) + (info && nums.some(w => w.of) && r.c.set_total !== (info.set.cardCount.official || null) ? .01 : 0)
          + (info ? once(inSet, info, () => words.some(w => !w.soft && w.kind === 'word' && fitsSet(w, info)) ? info.words.filter(w => !words.some(x => w.startsWith(x.key))).length / 10 : 0) : 0);
        return row;
      });
      const best = rows.reduce((m, r) => Math.max(m, r.score), 0);
      const top = rows.filter(r => r.score === best && (best > 0 || !hard.length)).sort((a, b) => b.like - a.like || a.rough - b.rough || a.extra - b.extra || a.order - b.order || a.at - b.at);
      const missed = hard.filter(w => !top.some(r => r.hits.has(w)));
      return { score: best, short: !top.some(r => r.hits.size === hard.length), cards: top.map(r => r.c), missed: ask.words.filter((_, i) => missed.includes(words[i])) };
    }
  }

  /* ---------- 3. spelling, and the closest cards ---------- */
  function respell(ask, result, ix) {
    const near = (key, options) => {
      let best = null, limit = allowed(key);
      for (const [word, show] of options) { const n = mistakes(key, word, limit); if (n <= limit && (!best || n < best.n || n === best.n && word[0] === key[0] && best.word[0] !== key[0])) best = { word, show, n }; }
      return best;
    };
    const shown = list => [...new Set(list)].flatMap(name => name.split(/[\s-]+/)).map(w => [tight(plain(w)), w]).filter(([k]) => k.length > 3);
    const names = species.map(s => [tight(s.key), s.en]), setWords = shown([...ix.sets.values()].map(s => s.set.name));
    const swap = new Map();
    for (const w of result.missed) {
      if (w.kind === 'ja' && w.key.length > 3) { const to = near(w.key, species.map(s => [s.jaKey, s.ja])); if (to) swap.set(w, to.show); }
      if (w.kind !== 'word' || w.key.length < 4) continue;
      let to = near(w.key, [...names, ...setWords, ...shown(result.found.map(r => r.name.shown))]);
      if (!to && !result.cards.length) {              // maybe a Trainer: try names that share three letters in a row
        const bits = Array.from({ length: w.key.length - 2 }, (_, i) => w.key.slice(i, i + 3));
        to = near(w.key, shown(ix.names.filter(n => bits.some(b => n.tight.includes(b))).map(n => n.shown)));
      }
      if (to) swap.set(w, to.show);
    }
    ask.words.forEach((w, i) => {
      const next = ask.words[i + 1], pair = next && w.kind === 'word' && next.kind === 'word' && (result.missed.includes(w) || result.missed.includes(next)) && near(w.key + next.key, names);
      if (pair && pair.n < 3 && !swap.has(w)) { swap.set(w, pair.show); swap.set(next, ''); }
    });
    if (!swap.size) return null;
    const text = ask.words.map(w => swap.has(w) ? swap.get(w) : w.raw).filter(Boolean).join(' ');
    return { text, ask: { ...read(text, ix.lang), rarity: ask.rarity, ignored: ask.ignored } };
  }

  const closer = (a, b) => a.score > b.score || b.short && !a.short && a.cards.length > 0;

  // rarity: an id from RARITIES, '' for any, or undefined to go by what was typed
  async function find(q, lang = 'en', rarity) {
    const ix = await ready(lang);
    let ask = read(q, lang), fixed = null;
    if (rarity) {                                       // picked from the list: narrow down what's there
      const all = await find(q, lang, ''); return { ...all, cards: all.cards.filter(c => hasRarity(lang, rarity, c)), rarity };
    }
    if (rarity === '') ask.rarity = null;
    if (!ask.words.length && !ask.rarity) return { cards: [], sets: [], ignored: ask.ignored, short: false, rarity: '', ask };
    let r = run(ask, ix);
    const respelled = (ask, r) => { const again = respell(ask, r, ix), better = again && run(again.ask, ix); return better && closer(better, r) && { ...again, r: better }; };
    if (r.missed.length && !(ask.rarity && !r.found.length)) {
      const better = respelled(ask, r); if (better) { fixed = better.text; ask = better.ask; r = better.r; }
    }
    // No card has that rarity too? Then leaving the rarity out may be closer than leaving out other words.
    if (ask.rarity && ask.rarity.raw && (r.short || !r.cards.length)) {
      const without = { ...ask, rarity: null }; let any = run(without, ix);
      if (any.missed.length && !fixed) { const better = respelled(without, any); if (better) { fixed = better.text; any = better.r; } }
      if (any.cards.length && any.score >= r.score + 1 || !r.cards.length) { ask = { ...ask, rarity: null, ignored: [...ask.ignored, ask.rarity.raw] }; r = { ...any, short: true }; }
    }
    const loosely = (words, more) => { ask = { ...ask, words }; r = { ...run(ask, ix), short: true, ...more }; };
    if (!r.cards.length && ask.words.some(w => w.of || w.promo)) loosely(ask.words.map(w => ({ ...w, of: null, promo: null })));
    // A number nobody has, in a set we know: show the set
    if (!r.cards.length && r.sets.length) { const kept = ask.words.filter(w => w.kind !== 'num' || r.sets.some(s => fitsSet(w, ix.sets.get(s.id)))); if (kept.length < ask.words.length) loosely(kept, { missed: ask.words.filter(w => !kept.includes(w)) }); }
    // Still nothing: leave out the words that aren't in any name or set
    if (!r.cards.length && !r.sets.length) { const kept = ask.words.filter(w => w.soft || ix.names.some(n => fitName(w, n).hit) || [...ix.sets.values()].some(s => fitsSet(w, s))); if (kept.length < ask.words.length && kept.some(w => !w.soft)) loosely(kept, { missed: ask.words.filter(w => !kept.includes(w)) }); }
    const nick = ask.words.find(w => w.kind === 'nick');
    return { cards: r.cards, sets: r.sets, fixed, nick: nick && r.cards.length ? nick.raw : null, rarity: ask.rarity ? ask.rarity.id : '', short: r.short, ask, ignored: [...ask.ignored, ...r.cards.length ? r.missed.map(w => w.raw) : []] };
  }

  /* ---------- suggestions while typing ---------- */
  // Finishes the last word or two: "evolving skies umb" -> "evolving skies Umbreon"
  function suggest(q, lang = 'en', cards = []) {
    const words = tidy(q).split(' ').filter(Boolean), out = new Map(), whole = plain(q), ix = indexes[lang];
    if (!ix) return [];
    if (isJapanese(q)) {                                 // "ブラ" -> ブラッキー
      const tail = foldJa(words.at(-1)), head = words.slice(0, -1);
      return species.filter(s => s.jaKey.startsWith(tail) && s.jaKey !== tail).slice(0, 8).map(s => ({ name: `${s.ja} (${s.en})`, text: [...head, s.ja].join(' ') }));
    }
    if (whole.length < 2) return [];
    const add = (head, name) => { const text = [...head, name].join(' '); if (plain(text) !== whole && !out.has(plain(text))) out.set(plain(text), { name, text }); };
    for (let n = Math.min(3, words.length); n > 0 && !out.size; n--) {
      const tail = plain(words.slice(-n).join(' ')), head = words.slice(0, -n); if (tail.length < 2 || VARIANTS.has(tail)) continue;
      if (!read(head.join(' '), lang).words.some(w => w.kind === 'species')) {
        for (const s of species) if (s.key.startsWith(tail)) add(head, s.en);
        for (const nick of Object.keys(NICKNAMES[lang])) if (fold(nick).startsWith(tail)) add(head, nick);
      }
      if (tail.length > 2 && !speciesByKey.has(tight(tail))) for (const s of [...ix.sets.values()].sort((a, b) => b.name.startsWith(tail) - a.name.startsWith(tail))) if (` ${s.name}`.includes(' ' + tail)) add(head, s.set.name);
    }
    const names = new Map(); for (const c of cards) { const name = c.en || c.name; if (plain(name).startsWith(whole)) names.set(name, (names.get(name) || 0) + 1); }
    for (const [name] of [...names].sort((a, b) => b[1] - a[1])) add([], name);
    return [...out.values()].slice(0, 8);
  }

  // The rarities some cards come in, for picking one from a list: [{ id, name, n }]
  const rarities = (lang, cards) => [...RARITIES[lang], NONE].map(({ id, name }) => ({ id, name, n: cards.filter(c => hasRarity(lang, id, c)).length })).filter(r => r.n);
  const hasRarity = (lang, id, c) => { const r = RARITIES[lang].find(r => r.id === id); return r ? r.is.test(c.rarity) : id !== 'none' || rarityOf(lang, c.rarity) === NONE; };

  window.SEARCH = { find, suggest, ready, rarities, hasRarity, rank, read };
})();

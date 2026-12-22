// English card search.
// 1. read():  work out what each typed word is: a Pokémon, a number, a rarity, or some other word.
// 2. run():   ask the card database for a loose list, then check every card against every word right here.
// 3. find():  if some words fit nothing, try other spellings, then settle for the closest cards.
(() => {
  const { fold, species } = API;

  /* ---------- words collectors use ---------- */
  // Nicknames and the cards they mean. Look the card up on tcgdex.dev before adding one.
  const NICKNAMES = {
    'Moonbreon': ['swsh7-215'],
    'Bubble Mew': ['sv04.5-232'],
    'Van Gogh Pikachu': ['svp-085'],
    'Chonkachu': ['swsh4-188', 'swsh4-44'],
    'Fat Pikachu': ['base1-58'],
    'Birthday Pikachu': ['basep-24', 'cel25cc-CC008'],
  };
  // says: what people type. ask: how the database spells it. The first one that fits wins, so order matters.
  const RARITIES = [
    { id: 'sir', name: 'Special Illustration Rare', says: /\b(special (illustration|art)( rare)?|sir|sar)\b/i, ask: 'like:special illustration' },
    { id: 'ir', name: 'Illustration Rare', says: /\b((illustration|art) rare|ir|ar)\b/i, ask: 'eq:Illustration rare' },
    { id: 'hyper', name: 'Hyper Rare', says: /\b((mega )?hyper rare|m?hr)\b/i, ask: 'like:hyper rare' },
    { id: 'secret', name: 'Secret Rare', says: /\b((secret|rainbow)( rare)?|sr)\b/i, ask: 'eq:Secret Rare' },
    { id: 'ultra', name: 'Ultra Rare and Full Art', says: /\b(ultra rare|full[- ]?arts?|ur|fa)\b/i, ask: 'eq:Ultra Rare|Full Art Trainer' },
    { id: 'double', name: 'Double Rare', says: /\b(double rare|rr)\b/i, ask: 'eq:Double rare' },
    { id: 'shiny', name: 'Shiny', says: /\bshiny( (ultra )?rare)?\b(?! vault)/i, ask: 'like:shiny' },
    { id: 'amazing', name: 'Amazing Rare', says: /\bamazing( rare)?\b/i, ask: 'like:amazing' },
    { id: 'ace', name: 'ACE SPEC', says: /\bace ?spec\b/i, ask: 'like:ace spec' },
    { id: 'holo', name: 'Holo Rare', ask: 'like:holo' },
    { id: 'rare', name: 'Rare', ask: 'eq:Rare' },
    { id: 'uncommon', name: 'Uncommon', says: /\buncommon\b/i, ask: 'eq:Uncommon' },
    { id: 'common', name: 'Common', says: /\bcommon\b/i, ask: 'eq:Common' },
  ];
  // Real words for cards that the card lists don't mention. Dropped, and the page says so.
  const NOT_LISTED = /\b(alt(ernat(e|ive))?[- ]?arts?|alts?|tag team|(psa|bgs|cgc|sgc|ace|tag) ?\d+(\.\d)?|psa|bgs|cgc|sgc|graded|near ?mint|nm|lp|mp|lightly played|(1st|first) ed(ition)?|shadowless|unlimited|reverse( holo(foil)?)?(?! valley)|holo(foil)?s?|foil)\b/gi;
  // Eras, and other things people call a set that aren't in its name
  const ERAS = { sv: 'scarlet violet', swsh: 'sword shield', sm: 'sun moon', xy: 'xy', bw: 'black white', hgss: 'heartgold soulsilver', dp: 'diamond pearl' };
  const ALSO = { cel25: '25th anniversary', cel25cc: '25th anniversary', '2021swsh': '25th anniversary', '30th': 'anniversary', '30th-c': 'anniversary' };
  const FILLER = new Set('a an and the of in from card cards pokemon tcg set rare english'.split(' '));     // fine if they fit, fine if they don't
  const VARIANTS = new Set('ex gx v vmax vstar break legend prime lvx star'.split(' '));                    // part of a card's name, never of a set's

  /* ---------- small tools ---------- */
  const tidy = q => q.normalize('NFKC').replace(/[|,*#"“”]/g, ' ').replace(/\s+/g, ' ').trim();
  // "Umbreon ★" -> "umbreon star", "Charizard-GX" -> "charizard gx", "Bagon δ" -> "bagon delta"
  const plain = s => fold(s.replace(/[☆★]/g, ' star ').replace(/◇/g, ' prism star ').replace(/δ/g, ' delta ').replace(/LV\.X/gi, ' lvx ').replace(/-(?=(ex|gx|v|vmax|vstar|legend|break)\b)/gi, ' '));
  const tight = s => s.replace(/ /g, '');
  const digits = n => String(n).toLowerCase().replace(/(^|\D)0+(?=\d)/g, '$1');           // "085" and "85" are the same number, so are "TG06" and "TG6"
  const setId = id => digits(id.toLowerCase().replace('pt', '.'));                        // "sv3", "sv03" and "SV3PT5" are how people write sv03 and sv03.5
  const SUBSET = /(gallery|vault|collection)$/;                                           // smaller sets that come inside another set
  const memo = fn => { const seen = new Map(); return x => { if (!seen.has(x)) seen.set(x, fn(x)); return seen.get(x); }; };
  const nameWords = memo(name => plain(name).split(' ').filter(Boolean));
  const speciesByKey = new Map(species.map(s => [tight(s.key), s]));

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

  // What we know about each set, newest first
  let setInfo = null;
  async function loadSets() {
    const all = await API.sets('en');
    if (!setInfo || setInfo.from !== all) {
      setInfo = new Map(all.filter(s => s.cardCount.total > 0).map((s, order) => {
        const words = plain(s.name).split(' ').filter(Boolean), sub = SUBSET.test(s.name.toLowerCase()) && words.slice(-2).map(w => w[0]).join('');
        const era = Object.keys(ERAS).find(k => new RegExp(`^${k}[\\dp]`).test(s.id));
        return [s.id, { set: s, order, id: setId(s.id), name: words.join(' '), era: era ? [era, ...ERAS[era].split(' ')] : [],
          words: [...words, ...sub ? [sub] : [], ...(ALSO[s.id] || '').split(' ').filter(Boolean)] }];      // "Trainer Gallery" is also "TG"
      }));
      setInfo.from = all;
    }
    return setInfo;
  }

  /* ---------- 1. what was typed ---------- */
  function read(q) {
    const ignored = [];
    let text = tidy(q).replace(/ ?\/ ?/g, '/').replace(/\b(lv\.?|level) ?x\b/gi, 'lvx').replace(/\bgold star\b/gi, 'star')
      .replace(/(\S) delta species\b|\bdelta species(?= \S)/gi, '$1 delta')
      .replace(/\b([a-z]{2,5}\d*(?:\.\d\w*)?)-([a-z]{0,4}\d+[a-z]?)\b/gi, '$1 $2');        // "sv03-223"
    text = text.replace(NOT_LISTED, m => { ignored.push(m); return ' '; });
    let rarity = null;
    for (const r of RARITIES) {
      const m = r.says && text.match(r.says); if (!m) continue;
      const rest = text.replace(m[0], ' ').trim();
      if (m[0].length < 3 && !rest) continue;           // "ar" is more likely the start of "Arceus"
      rarity = { ...r, raw: m[0] }; text = rest; break;
    }
    let words = text.split(/\s+/).flatMap(raw => {
      const m = raw.match(/^([a-z]{0,5}\d+[a-z]?)\/([a-z]{0,5}\d+)$/i), bare = raw.replace(/[^\w.!?]/g, '');
      if (m) return [{ kind: 'num', raw, key: m[1].toLowerCase(), no: digits(m[1]), of: /^\d+$/.test(m[2]) ? Number(m[2]) : null }];
      if (/^[a-z]{0,5}\d{1,4}[a-z]?$/i.test(bare)) return [{ kind: 'num', raw, key: bare.toLowerCase(), no: digits(bare), of: null, id: setId(bare) }];
      return plain(raw).split(' ').filter(Boolean).map(key => ({ kind: 'word', raw: fold(raw) === key ? raw : key, key, id: setId(raw) }));
    });
    for (const [nick, ids] of Object.entries(NICKNAMES)) {
      const keys = fold(nick).split(' ');
      if (!keys.every(k => words.some(w => w.key === k))) continue;
      words = [{ kind: 'nick', raw: nick, key: fold(nick), ids }, ...words.filter(w => !keys.includes(w.key))]; break;
    }
    // Species can be typed as one word or several: "ho oh", "Mr. Mime", "typenull"
    for (let n = 3; n > 0; n--) for (let i = 0; i + n <= words.length; i++) {
      const run = words.slice(i, i + n), sp = run.every(w => w.kind === 'word' || w.kind === 'num' && !w.of) && speciesByKey.get(run.map(w => w.key).join(''));
      if (sp) words.splice(i, n, { kind: 'species', raw: run.map(w => w.raw).join(' '), key: tight(sp.key), sp });
    }
    const soft = words.filter(w => w.kind === 'word' && FILLER.has(w.key));
    if (soft.length < words.length) for (const w of soft) w.soft = true;
    return { words, rarity, ignored };
  }

  /* ---------- 2. asking and checking ---------- */
  const looksLikeCode = w => /^[a-z0-9]{2,6}$/.test(w) && /[a-z]/.test(w) && (w.length < 4 || /\d/.test(w)) && !VARIANTS.has(w) && !ERAS[w] && !/^(swsh|sm|xy|bw|dp|hgss|tg|gg|sv|rc)\d/.test(w);
  const probe = s => { const main = s.en.split(/[^A-Za-z0-9 -]/).sort((a, b) => b.length - a.length)[0].trim(); return [main, main.replace(/-/g, ' ')]; };
  // 1 if the word is in the set's name, ID or printed code. A bit less for the start of a word, so "dark charizard" isn't Charizard from Darkness Ablaze.
  function fitsSet(w, info) {
    if (w.kind === 'nick' || w.of || VARIANTS.has(w.key)) return 0;
    if (info.id === (w.id || w.key) || info.words.includes(w.key) || w.sets && w.sets.has(info.set.id)) return 1;
    return w.kind !== 'num' && (info.era.includes(w.key) || w.key.length > 2 && info.words.some(x => x.startsWith(w.key))) ? .9 : 0;
  }

  // How well one word fits one card. 0 is not at all, 1 is fully.
  // like: names count for more than sets when both fit. rough: only part of a word fits.
  function fit(w, c, info) {
    const names = nameWords(c.name), no = { hit: 0, like: 0, rough: 0 };
    if (w.kind === 'nick') return w.ids.includes(c.card_id) ? { hit: 1, like: 3, rough: 0 } : no;
    if (w.kind === 'species') {
      for (let i = 0; i < names.length; i++) for (let n = 1, t = ''; n < 4 && i + n <= names.length; n++) { t += names[i + n - 1]; if (t === w.key) return { hit: 1, like: 3, rough: 0 }; }
    } else if (w.kind === 'num') {
      const own = digits(c.number);
      if (own === w.no) { if (!w.of || w.of === c.set_total) return { hit: 1, like: 1, rough: 0 }; no.hit = .5; }
      else if (!w.of && /^\d+$/.test(w.no) && own.replace(/^\D+/, '') === w.no) return { hit: 1, like: 1, rough: 1 };      // "262" for SWSH262
      if (names.includes(w.key)) return { hit: 1, like: 3, rough: 0 };                                                      // "Energy Removal 2"
    } else {
      const one = w.key.replace(/s$/, '');
      if (names.includes(w.key) || w.key === 'mega' && names[0] === 'm') return { hit: 1, like: 3, rough: 0 };
      if (names.some(n => n.startsWith(w.key) || one.length > 3 && n === one) || w.key.length > 2 && names.join('').includes(w.key)) return { hit: 1, like: 3, rough: 1 };
    }
    const inSet = info ? fitsSet(w, info) : 0;
    return inSet ? { hit: inSet, like: 2, rough: 0 } : no;
  }

  async function run(ask, sets) {
    const { words, rarity } = ask, hard = words.filter(w => !w.soft), found = new Map(), asked = new Set(), coded = new Set();
    const load = async filters => {
      const id = JSON.stringify(filters); if (asked.has(id)) return; asked.add(id);
      for (const c of await API.list({ ...filters, rarity: rarity && rarity.ask })) found.set(c.card_id, c);
    };
    const text = hard.filter(w => w.kind === 'word'), nums = hard.filter(w => w.kind === 'num'), nick = hard.find(w => w.kind === 'nick'), sp = hard.find(w => w.kind === 'species');

    // Printed set codes. "MEW" is also a Pokémon, so names are only tried as codes when nothing else fits.
    const codes = list => Promise.all(list.map(async w => {
      if (coded.has(w) || !looksLikeCode(w.key)) return; coded.add(w);
      const ids = await API.setsByCode(w.key).catch(() => []);
      // A code also covers the set's own Trainer Gallery, Shiny Vault and so on
      const family = ids.flatMap(id => [...sets.values()].filter(x => sets.has(id) && x.name.startsWith(sets.get(id).name + ' ') && SUBSET.test(x.name)).map(x => x.set.id));
      w.sets = new Set([...ids, ...family]);
    }));
    // Sets that explain every typed word, leaving at most one card number over
    const named = () => [...sets.values()].map(info => {
      const left = hard.filter(w => !fitsSet(w, info));
      return left.length < hard.length && left.length < 2 && left.every(w => w.kind === 'num') && { info, no: left[0], extra: info.words.filter(x => !words.some(w => w.key.length && x.startsWith(w.key))).length };
    }).filter(Boolean).sort((a, b) => a.extra - b.extra || a.info.order - b.info.order);
    const fromSets = async () => {
      const list = named(), whole = list.filter(x => !x.no), byNo = list.filter(x => x.no);
      const ids = l => 'eq:' + l.map(x => x.info.set.id).join('|');
      await Promise.all([
        byNo.length && load({ 'set.id': ids(byNo), localId: 'like:' + byNo[0].no.no.replace(/^\D+/, '') }),
        whole.length && !sp && (whole.reduce((n, x) => n + x.info.set.cardCount.total, 0) < 700 || rarity) && load({ 'set.id': ids(whole) }),
      ]);
      return list;
    };

    let list = [];
    if (nick) await load({ id: 'eq:' + nick.ids.join('|') });
    else if (sp) await Promise.all([load({ name: 'like:' + [...new Set(probe(sp.sp))].join('|') }), codes(text)]);
    else {
      await codes([...text, ...nums].filter(w => API.knownCode(w.key).length));      // these don't have to be asked for
      list = named();
      const unknown = text.filter(w => ![...sets.values()].some(info => fitsSet(w, info))), pick = (unknown.length ? unknown : list.length && nums.length ? [] : text).filter(w => !VARIANTS.has(w.key) || text.length === 1);
      const long = pick.filter(w => w.key.length > 2), useful = long.filter(w => w.key !== 'energy').length ? long.filter(w => w.key !== 'energy') : long;
      const stem = w => w.raw.replace(/[’'].*$/, '').length > 2 ? w.raw.replace(/[’'].*$/, '').replace(/(\w{4,})s$/, '$1') : w.raw;       // "rockets" also finds "Rocket's"
      await Promise.all([
        useful.length && load({ name: 'like:' + useful.map(w => /^poke/i.test(w.key) ? 'Poké' : stem(w)).join('|') }),
        !long.length && pick.length && load({ name: 'eq:' + pick.map(w => w.key.toUpperCase()).join('|') }),       // the Trainer called N
        !text.length && nums.length && load({ localId: 'like:' + [...new Set(nums.flatMap(w => variants(w.no)))].join('|'), 'set.cardCount.official': nums.length === 1 && nums[0].of ? 'eq:' + nums[0].of : null }),
        !hard.length && rarity && load({}),
        codes([...text, ...nums]),
        list.length && fromSets(),
      ]);
      list = await fromSets();
    }
    let r = rate();
    if (r.short && sp && nums.length) { await codes([...text, ...hard.filter(w => w.kind === 'species')]); list = await fromSets(); r = rate(); }
    return { ...r, sets: sp || nick ? [] : list.map(x => x.info.set), found: [...found.values()] };

    function rate() {
      const exact = sets && [...sets.values()].find(s => s.name === words.map(w => w.key).join(' '));
      const rows = [...found.values()].map(c => {
        const info = sets.get(c.set_id), row = { c, score: 0, like: 0, rough: 0, extra: 0, order: info ? info.order : 1e4, hits: new Set() };
        for (const w of words) {
          const f = fit(w, c, info);
          if (w.soft) { row.like += f.hit / 10; continue; }
          row.score += f.hit; row.like += f.like; row.rough += f.rough; if (f.hit > .5) row.hits.add(w);
        }
        if (exact && !sp && info && info.set.id === exact.set.id) row.like += 10;       // someone typed a set's full name
        const said = w => words.some(x => x.key === w || x.kind === 'species' && x.key.includes(w));
        row.extra = nameWords(c.name).filter(w => !said(w)).length + (info && words.some(w => !w.soft && w.kind === 'word' && fitsSet(w, info)) ? info.words.filter(w => !words.some(x => w.startsWith(x.key))).length / 10 : 0);
        return row;
      });
      const best = rows.reduce((m, r) => Math.max(m, r.score), 0);
      const top = rows.filter(r => r.score === best && (best > 0 || !hard.length)).sort((a, b) => b.like - a.like || a.rough - b.rough || a.extra - b.extra || a.order - b.order || a.c.number.localeCompare(b.c.number, 'en', { numeric: true }));
      return { score: best, short: !top.some(r => r.hits.size === hard.length), cards: top.map(r => r.c), missed: hard.filter(w => !top.some(r => r.hits.has(w))) };
    }
  }
  // The database looks numbers up as text, and some sets write 85 as 085
  const variants = no => { const [, a, n] = no.match(/^(\D*)(.*)$/); return a ? [a + n, a + n.padStart(2, '0'), a + n.padStart(3, '0')] : [n]; };

  /* ---------- 3. spelling, and the closest cards ---------- */
  async function respell(ask, result, sets) {
    const near = (key, options) => {
      let best = null, limit = allowed(key);
      for (const [word, show] of options) { const n = mistakes(key, word, limit); if (n <= limit && (!best || n < best.n || n === best.n && word[0] === key[0] && best.word[0] !== key[0])) best = { word, show, n }; }
      return best;
    };
    const shown = list => list.flatMap(name => name.split(/[\s-]+/)).map(w => [tight(plain(w)), w]).filter(([k]) => k.length > 3);
    const names = species.map(s => [tight(s.key), s.en]), setWords = shown([...sets.values()].map(s => s.set.name));
    const swap = new Map();
    for (const w of result.missed) {
      if (w.kind !== 'word' || w.key.length < 4) continue;
      let to = near(w.key, [...names, ...setWords, ...shown(result.found.map(c => c.name))]);
      if (!to && !result.cards.length) {              // maybe a Trainer: get names that share three letters in a row
        const bits = Array.from({ length: w.key.length - 2 }, (_, i) => w.key.slice(i, i + 3));
        to = near(w.key, shown((await API.list({ name: 'like:' + bits.join('|') })).map(c => c.name)));
      }
      if (to) swap.set(w, to.show);
    }
    ask.words.forEach((w, i) => {
      const next = ask.words[i + 1], pair = next && w.kind === 'word' && next.kind === 'word' && (result.missed.includes(w) || result.missed.includes(next)) && near(w.key + next.key, names);
      if (pair && pair.n < 3 && !swap.has(w)) { swap.set(w, pair.show); swap.set(next, ''); }
    });
    if (!swap.size) return null;
    const text = ask.words.map(w => swap.has(w) ? swap.get(w) : w.raw).filter(Boolean).join(' ');
    return { text, ask: { ...read(text), rarity: ask.rarity, ignored: ask.ignored } };
  }

  const closer = (a, b) => a.score > b.score || b.short && !a.short && a.cards.length > 0;

  // rarity: an id from RARITIES, '' for any, or undefined to go by what was typed
  async function find(q, rarity) {
    const sets = await loadSets();
    let ask = read(q), fixed = null;
    if (rarity) {                                       // picked from the list: narrow down what's there
      const all = await find(q, ''), ids = new Set((await run({ ...all.ask, rarity: RARITIES.find(r => r.id === rarity) }, sets)).found.map(c => c.card_id));
      return { ...all, cards: all.cards.filter(c => ids.has(c.card_id)), rarity };
    }
    if (rarity === '') ask.rarity = null;
    if (!ask.words.length && !ask.rarity) return { cards: [], sets: [], ignored: ask.ignored, short: false, rarity: '', ask };
    let r = await run(ask, sets);
    if (r.missed.length && !(ask.rarity && !r.found.length)) {
      const again = await respell(ask, r, sets), better = again && await run(again.ask, sets);
      if (better && closer(better, r)) { fixed = again.text; ask = again.ask; r = better; }
    }
    // No card has that rarity too? Then leaving the rarity out may be closer than leaving out other words.
    if (ask.rarity && ask.rarity.raw && (r.short || !r.cards.length)) {
      const without = { ...ask, rarity: null }; let any = await run(without, sets);
      if (any.missed.length && !fixed) { const again = await respell(without, any, sets), better = again && await run(again.ask, sets); if (better && closer(better, any)) { fixed = again.text; any = better; } }
      if (any.cards.length && any.score >= r.score + 1 || !r.cards.length) { ask = { ...ask, rarity: null, ignored: [...ask.ignored, ask.rarity.raw] }; r = { ...any, short: true }; }
    }
    if (!r.cards.length && ask.words.some(w => w.of)) { ask = { ...ask, words: ask.words.map(w => ({ ...w, of: null })) }; r = { ...await run(ask, sets), short: true }; }
    // A number nobody has, in a set we know: show the set
    if (!r.cards.length && r.sets.length) { const word = ask.words.filter(w => w.kind !== 'num' || r.sets.some(s => fitsSet(w, sets.get(s.id)))); if (word.length < ask.words.length) r = { ...await run({ ...ask, words: word }, sets), short: true, missed: ask.words.filter(w => !word.includes(w)) }; }
    const nick = ask.words.find(w => w.kind === 'nick');
    return { cards: r.cards, sets: r.sets, fixed, nick: nick && r.cards.length ? nick.raw : null, rarity: ask.rarity ? ask.rarity.id : '', short: r.short, ask, ignored: [...ask.ignored, ...r.cards.length ? r.missed.map(w => w.raw) : []] };
  }

  /* ---------- suggestions while typing ---------- */
  // Finishes the last word or two: "evolving skies umb" -> "evolving skies Umbreon"
  function suggest(q, cards = []) {
    const words = tidy(q).split(' ').filter(Boolean), out = new Map(), whole = plain(q);
    if (!setInfo || whole.length < 2) return [];
    const add = (head, name) => { const text = [...head, name].join(' '); if (plain(text) !== whole && !out.has(plain(text))) out.set(plain(text), { name, text }); };
    for (let n = Math.min(3, words.length); n > 0 && !out.size; n--) {
      const tail = plain(words.slice(-n).join(' ')), head = words.slice(0, -n); if (tail.length < 2 || VARIANTS.has(tail)) continue;
      if (!read(head.join(' ')).words.some(w => w.kind === 'species')) {
        for (const s of species) if (s.key.startsWith(tail)) add(head, s.en);
        for (const nick of Object.keys(NICKNAMES)) if (fold(nick).startsWith(tail)) add(head, nick);
      }
      if (tail.length > 2) for (const s of [...setInfo.values()].sort((a, b) => b.name.startsWith(tail) - a.name.startsWith(tail))) if (` ${s.name}`.includes(' ' + tail)) add(head, s.set.name);
    }
    const names = new Map(); for (const c of cards) if (nameWords(c.name).join(' ').startsWith(whole)) names.set(c.name, (names.get(c.name) || 0) + 1);
    for (const [name] of [...names].sort((a, b) => b[1] - a[1])) add([], name);
    return [...out.values()].slice(0, 8);
  }

  window.SEARCH = { find, suggest, ready: loadSets, rarities: RARITIES.map(({ id, name }) => ({ id, name })), read };
})();

// Every card there is, in English and in Japanese, so searching and looking through a set needs no other server.
// The two lists (js/cards-en.js and js/cards-ja.js) are big, so each is only loaded the first time it's needed.
// scripts/build_english.py and scripts/build_japanese.py make them.
(() => {
  const IMG = 'https://assets.tcgdex.net/', FILE = { en: ['js/cards-en.js', 'CARDS_EN', 'SETS'], ja: ['js/cards-ja.js', 'CARDS_JA', 'SETS_JA'] };
  const lists = {}, loading = {};
  // 9 -> 10, 099 -> 100, TG09 -> TG10
  const next = no => { const m = no.match(/^(\D*)(\d+)$/); return m ? m[1] + String(Number(m[2]) + 1).padStart(m[2].length, '0') : ''; };

  // A set is one line of text, with ; between cards and , between the parts of a card: number, name, rarity, picture, versions.
  // No number means one more than the last. Name, rarity and versions say where to look in the lists of those, in base 36.
  // The picture is = if TCGdex has one. Otherwise, for an English reprint, swsh7:215 is the card it was first printed as,
  // and :216 is from the same set as the one before.
  // A card is known by its card_id. Its number is only text: 4, TG01, R/RGB, or nothing at all. order is its place in the set.
  function read(lang) {
    const [, from, setList] = FILE[lang], { folders, rarities, versions, names, sets } = window[from], known = new Map(window[setList].map(s => [s.id, s]));
    const words = names.split('\n').map(n => n.split('|')), at = s => parseInt(s, 36), list = { folders, versions, byId: new Map(), bySet: new Map(), all: null };
    for (const [id, line] of Object.entries(sets)) {
      const s = known.get(id), cards = [], printed = s.printed || {}; let no = '', other = '';
      for (const row of line ? line.split(';') : []) {
        const [number, name, rarity, picture, version] = row.split(','), [first, second] = words[at(name)], [twinSet, twinNo] = picture.split(':');
        no = number || next(no); if (twinNo && twinSet) other = twinSet;
        const [, own, of] = (printed[no] || '').match(/^(\d+)\/(\d+)$/) || [];       // a reprint with the number it had in another set, like 4/102
        cards.push({
          card_id: `${id}-${no}`, lang, name: first || second, en: second ?? first, rarity: rarities[at(rarity)], version: at(version),
          number: own || printed[no] || (no.startsWith('jp') ? '' : decodeURIComponent(no)),       // jp: it has no number on the card, only in the official database
          order: cards.length, set_id: id, set_name: s.ja || s.name, set_total: of ? Number(of) : printed[no] ? null : s.cardCount.official || null,
          image: picture === '=' ? `${IMG}${lang}/${folders[id]}/${id}/${no}` : null, twin: twinNo ? `${other}-${twinNo}` : null,
        });
      }
      list.bySet.set(id, cards); for (const c of cards) list.byId.set(c.card_id, c);
    }
    delete window[from]; lists[lang] = list;
  }
  function load(lang) {
    return loading[lang] ||= new Promise((done, fail) => {
      const file = document.createElement('script'), failed = () => { delete loading[lang]; file.remove(); fail(new Error('Load failed')); }; file.src = FILE[lang][0];
      file.onload = () => { try { read(lang); done(); } catch { failed(); } };
      file.onerror = failed;
      document.head.append(file);
    });
  }
  const get = (lang, id) => lists[lang] && lists[lang].byId.get(id);
  // Cards that came out after the lists were made. Returns how many we didn't have.
  function add(lang, cards) {
    const { byId, bySet } = lists[lang], more = cards.filter(c => !byId.has(c.card_id)); if (more.length) lists[lang].all = null;
    for (const c of more) { if (!bySet.has(c.set_id)) bySet.set(c.set_id, []); const set = bySet.get(c.set_id); c.order = set.length; set.push(c); byId.set(c.card_id, c); }
    return more.length;
  }

  // The card whose picture stands in for an English reprint: the one it was first printed as. Never for a Japanese card,
  // whatever its list says: those must not show an English picture.
  function twin(card) {
    const c = card.lang === 'en' && get('en', card.card_id); if (!c || !c.twin) return null;
    const cut = c.twin.lastIndexOf('-'), set = c.twin.slice(0, cut), folder = lists.en.folders[set];
    return { lang: 'en', card_id: c.twin, set_id: set, image: folder ? `${IMG}en/${folder}/${set}/${c.twin.slice(cut + 1)}` : null };
  }
  // Every version of a card (see js/versions.js)
  const seen = new Map();
  function versions(card) {
    const c = get(card.lang, card.card_id), text = c && c.version >= 0 ? lists[card.lang].versions[c.version] : '', id = c ? [c.set_id, c.rarity, text].join() : '';
    if (!seen.has(id)) seen.set(id, VERSIONS.list(text ? text.split(';') : [], c && c.set_id, c && c.rarity));
    return seen.get(id);
  }

  window.CARDS = { load, get, add, twin, versions, ready: lang => !!lists[lang], all: lang => lists[lang].all ||= [...lists[lang].byId.values()], inSet: (lang, id) => lists[lang].bySet.get(id) || [] };
})();

// What a set is made of: its main cards, secret rares, reverse holos, subsets, promos and so on. A set's page, its filters,
// the goals of a set binder and its progress all use the same groups. Nothing here touches the page, so tests/ can check it.
//
// A slot is one card in one version: a card from js/cards.js with a finish, or null for the regular one.
(() => {
  // Cards numbered with letters, like H01 in Aquapolis. Goal 2 means they belong to a master set, 3 to a grandmaster set.
  const LETTERS = { H: ['Holo rares', 2], SH: ['Shiny Pokémon', 2], SL: ['Shiny legendaries', 2], AR: ['Arceus', 2], RT: ['Rotom', 2], RC: ['Radiant Collection', 3] };
  const ENERGY = /^(GRA|FIR|WAT|LIG|PSY|FIG|DAR|MET|FAI|DRA|COL)$/;
  const GOALS = [{ id: 'base', name: 'Base set', goal: 1 }, { id: 'master', name: 'Master set', goal: 2 }, { id: 'grand', name: 'Grandmaster set', goal: 3 }];
  const BIG = 20;             // a kind of version that this many cards of a set have, like 1st Edition, gets a group of its own

  const slot = (c, key) => ({ ...c, finish: key || null });
  const keyOf = c => `${c.lang}:${c.card_id}|${VERSIONS.clean(c.finish)}`;
  const numbered = c => /^\d+$/.test(c.number);
  // Every version of a card up to a level (see js/versions.js). Level 4, like misprints and jumbo cards, is never part of a set.
  const slotsOf = (c, from = 1, to = 3) => CARDS.versions(c).filter(v => v.level >= from && v.level <= to).map(v => slot(c, v.key));

  // Which group of its own set a card is in: [id, name, goal]
  const MAIN = ['main', 'Main set', 1], SECRET = ['secret', 'Secret rares', 2];
  function kindOf(c, s, whole) {
    if ((s.alternates || []).includes(API.noOf(c))) return ['alternates', 'Alternate prints', 2];
    if (/^rgb/i.test(c.rarity)) return ['rgb', 'RGB Mew', 2];
    if (whole || !c.number) return MAIN;
    if (numbered(c)) return c.set_total && c.set_total === s.cardCount.official && Number(c.number) > c.set_total ? SECRET : MAIN;
    if (ENERGY.test(c.number)) return ['energy', 'Basic Energy', 3];
    const letters = (c.number.match(/^([A-Z]+)\d/) || [])[1]; if (letters) return [letters, ...LETTERS[letters] || [`Numbered ${letters}`, 2]];
    return /^[A-Z]+$/.test(c.number) ? SECRET : MAIN;          // Alph Lithograph ONE to FOUR. 50a and 50b in Aquapolis are ordinary cards.
  }

  // The groups of a set, in order: [{ id, name, goal, slots, versions, apart }]
  // goal: the first goal it's part of, from 1 to 3. versions: it's other versions of cards that are in the groups before it.
  // apart: it doesn't count toward completing the set.
  const seen = new Map();
  function of(lang, id) {
    const s = API.setOf(lang, id), own = s && CARDS.ready(lang) ? CARDS.inSet(lang, id) : [], old = seen.get(lang + id); if (old && old.own === own && old.n === own.length) return old.groups;
    const groups = new Map(), add = (id, name, goal, slots, more) => { if (!slots.length) return; if (!groups.has(id)) groups.set(id, { id, name, goal, slots: [], versions: false, apart: false, ...more }); groups.get(id).slots.push(...slots); };
    // Promos, energy, and sets where a letter is just part of every number, like SWSH001 or TG01: all of it is the main set.
    const whole = s && (/promos?\b|energy$/i.test(s.name) || /-P$/.test(id) || own.filter(numbered).length < own.length / 2), others = [];
    for (const c of own) {
      const [kind, name, goal] = kindOf(c, s, whole);
      add(kind, name, goal, goal < 3 ? [slot(c)] : slotsOf(c), kind === 'alternates' && { apart: true }); if (goal < 3) others.push(c);
    }
    const last = groups.get('alternates'); if (last) { groups.delete('alternates'); groups.set('alternates', last); }
    // Other versions: every pattern has a group, and so does a print run like 1st Edition. The rest go together.
    const kinds = new Map(); for (const c of others) for (const v of CARDS.versions(c)) if (v.key && v.level < 4) kinds.set(v.key, [...kinds.get(v.key) || [], c]);
    const levelOf = key => CARDS.versions(kinds.get(key)[0]).find(v => v.key === key).level, keys = [...kinds.keys()].sort((a, b) => levelOf(a) - levelOf(b) || (b === 'reverse-holofoil') - (a === 'reverse-holofoil') || kinds.get(b).length - kinds.get(a).length);
    const alone = new Set(keys.filter(key => levelOf(key) === 2 || kinds.get(key).length >= BIG));
    for (const key of keys) if (alone.has(key)) add('v-' + key, groupName(key, levelOf(key)), levelOf(key), kinds.get(key).map(c => slot(c, key)), { versions: true });
    add('versions', 'Other versions', 3, others.flatMap(c => slotsOf(c, 3, 3).filter(x => !alone.has(x.finish))), { versions: true });
    // Cards from other sets that belong to this one (see "parts" in scripts/overrides.json)
    for (const part of s && s.parts || []) {
      const from = CARDS.ready(lang) ? CARDS.inSet(lang, part.set) : [], only = part.cards && new Set(part.cards);
      add(part.set, part.name, 3, (only ? from.filter(c => only.has(API.noOf(c))) : from).flatMap(c => slotsOf(c)), { part: part.kind, apart: part.kind === 'promo' });
    }
    const list = [...groups.values()]; seen.set(lang + id, { own, n: own.length, groups: list });
    return list;
  }
  const groupName = (key, level) => key === 'reverse-holofoil' ? 'Reverse holos' : level === 2 && !/pattern$/.test(VERSIONS.name(key)) ? VERSIONS.name(key) + ' pattern' : VERSIONS.name(key);

  /* ---------- filling a binder ---------- */
  const SORTS = [['set', 'Set order', 'By number, with every version next to its card.'], ['groups', 'Set order, other versions last', 'By number. Reverse holos and other versions come after all the cards.'], ['rarity', 'Rarity', 'The rarest first.'], ['name', 'Name', 'From A to Z.']];
  // The groups a goal has. goal: 1 to 3
  const upTo = (groups, goal) => groups.filter(g => g.goal <= goal).map(g => g.id);
  // Every slot in the chosen groups, in order, and never one twice
  function fill(lang, groups, ids, sort = 'set') {
    const rows = [], have = new Set(), inSet = groups.some(g => g.part) ? groups.findIndex(g => g.part) : groups.length;
    groups.forEach((g, at) => { if (ids.includes(g.id)) for (const c of g.slots) {
      if (have.has(keyOf(c))) continue; have.add(keyOf(c));
      rows.push({ c, at, part: Math.max(0, at - inSet + 1), version: CARDS.versions(c).findIndex(v => v.key === VERSIONS.clean(c.finish)), rank: sort === 'rarity' ? SEARCH.rank(lang, c) : 0 });
    } });
    const inOrder = (a, b) => a.part - b.part || a.c.order - b.c.order || a.version - b.version;
    const by = { set: inOrder, groups: (a, b) => a.at - b.at || inOrder(a, b), rarity: (a, b) => a.rank - b.rank || inOrder(a, b), name: (a, b) => (a.c.en || a.c.name).localeCompare(b.c.en || b.c.name, 'en') || inOrder(a, b) };
    return rows.sort(by[sort] || inOrder).map(r => r.c);
  }

  /* ---------- picking by number ---------- */
  const bare = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}/!?-]+/gu, '').replace(/(^|[^\d])0+(?=\d)/g, '$1');       // "TG01" and "tg1" are the same
  const words = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const RANGE = /^([^\d/-]*)(\d+)[a-z]?(?:\/[^-]*)?-([^\d/-]*)(\d+)[a-z]?(?:\/.*)?$/i;
  // What someone typed, like "1-20, 45, 152, R/RGB", as slots of a set: { slots, missed }. missed: the ones that aren't in it.
  // id: the group that's chosen, if any. Without one, a plain number is a card of the set itself. Cards from other sets that
  // belong to it have numbers of their own, so they need their code, like "MEP 94-110", or their whole number, like "4/102".
  function byNumber(text, lang, setId, id) {
    const groups = of(lang, setId), one = groups.find(g => g.id === id), extra = g => g.part || g.apart, out = new Set(), missed = [];
    // One card for each number: the regular one, if there are several versions
    const cardsOf = list => { const seen = new Set(); return list.flatMap(g => g.slots).filter(c => !seen.has(c.card_id) && seen.add(c.card_id)); };
    const own = cardsOf(one ? [one] : groups.filter(g => !g.versions && !extra(g))), others = one ? [] : cardsOf(groups.filter(g => !g.versions && extra(g))), codes = new Map();
    const codeOf = id => (API.setOf(lang, id) || {}).code || id; codes.set(bare(codeOf(setId)), own);
    for (const g of groups) if (g.part && !one) for (const code of [codeOf(g.id), g.id]) if (!codes.has(bare(code))) codes.set(bare(code), cardsOf([g]));
    const named = c => [c.number, API.noOf(c), API.printed(c), c.set_total && `${c.number}/${c.set_total}`, `${c.number}/${c.set_id}`].filter(Boolean).map(bare);
    const between = (cards, letters, from, to) => cards.map(c => [c, /^([a-z]*)(\d+)/.exec(bare(c.number))]).filter(([, m]) => m && m[1] === letters && m[2] >= from && m[2] <= to).map(([c, m]) => [c, Number(m[2])]);
    const take = (token, scope) => {
      const m = RANGE.exec(token), letters = m && m[1].toLowerCase(), [from, to] = m ? [Number(m[2]), Number(m[4])].sort((a, b) => a - b) : [];
      if (!m || m[3] && m[3].toLowerCase() !== letters || to - from > 2000) {
        const name = bare(token), hit = cards => cards.filter(c => named(c).includes(name)), found = scope ? hit(scope) : hit(own).length ? hit(own) : hit(others);
        for (const c of found) out.add(keyOf(c)); if (!found.length) missed.push(token); return;
      }
      let found = between(scope || own, letters, from, to); if (!found.length && !scope) found = between(others, letters, from, to);
      const nos = new Set(found.map(([, n]) => n)), label = n => letters.toUpperCase() + n; for (const [c] of found) out.add(keyOf(c));
      for (let n = from; n <= to; n++) if (!nos.has(n)) { const start = n; while (n < to && !nos.has(n + 1)) n++; missed.push(start === n ? label(n) : `${label(start)}-${label(n)}`); }
    };
    const clean = text.replace(/[\u2010-\u2015\u2212~\u301c\uff5e]/g, '-').replace(/(\d[a-z]?)\s*(?:-|\bto\b|\.{2,})\s*(?=[a-z]*\d)/gi, '$1-');
    for (const part of clean.split(/[,;\n\uff0c\u3001]+/)) {
      const group = groups.find(g => words(g.name) === words(part) || g.id === words(part)); if (group && words(part)) { for (const c of group.slots) out.add(keyOf(c)); continue; }        // "RGB Mew", all of them
      const tokens = part.trim().split(/\s+/).map(t => t.replace(/^#/, '')).filter(t => t && !/^(and|&|nos?\.?)$/i.test(t)), scope = tokens.length > 1 ? codes.get(bare(tokens[0])) : null;
      for (const t of scope ? tokens.slice(1) : tokens) take(t, scope);
    }
    return { slots: groups.flatMap(g => g.slots).filter(c => out.delete(keyOf(c))), missed };
  }

  /* ---------- progress ---------- */
  // How far a binder is, group by group: [{ id, name, have, of, position }]. cards: what's in the binder, in order.
  // Every slot counts once, however many copies there are. position: the first pocket of that group.
  function progress(groups, cards) {
    const home = new Map(), out = new Map(), got = new Map(); for (const g of groups) for (const c of g.slots) home.set(keyOf(c), g);
    for (const c of cards) {
      const key = keyOf(c), g = home.get(key); if (!g) continue;
      if (!out.has(g.id)) out.set(g.id, { id: g.id, name: g.name, have: 0, of: 0, position: c.position });
      const row = out.get(g.id); if (!got.has(key)) { got.set(key, false); row.of++; } if (!c.missing && !got.get(key)) { got.set(key, true); row.have++; }
    }
    return groups.map(g => out.get(g.id)).filter(Boolean);
  }

  window.GROUPS = { of, fill, upTo, byNumber, progress, keyOf, slot, GOALS, SORTS };
})();

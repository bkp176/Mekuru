// The rules for a binder that an AI fills from a theme, like "cozy sleeping Pokémon", and for a page that someone designs in
// a chat with it. The server uses this file (supabase/functions/binder-ai and page-ai), and so does the browser, so whatever
// the AI answers is checked twice.
// The AI only suggests. What ends up in the binder is decided here:
//   every card is one we know, and none is in there twice, unless they asked for that
//   the cards they named or picked are always in, and locked cards stay in their pockets
//   the cards they'd still have to buy never cost more than their budget
(() => {
  const SIZES = [{ cols: 2, rows: 2 }, { cols: 3, rows: 3 }, { cols: 4, rows: 3 }, { cols: 4, rows: 4 }];
  const MAX = { theme: 300, pages: 10, pockets: 200, budget: 1e6 };          // 10 pages of 4×4 are 160 pockets. On pages of another size it can be a few more
  const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'brown', 'black', 'white', 'gray', 'gold', 'silver', 'rainbow'];
  const isId = id => typeof id === 'string' && /^[\w.%!?-]{1,60}$/.test(id), unique = list => [...new Set(list)];
  const room = r => r.cols * r.rows * r.pages;

  // What someone asked for, tidied up, or null if it can't be right. must: IDs of the cards that have to be in it.
  // locked: [[pocket, ID]]. seen: cards they were shown before, so a new try brings others first.
  function request(x) {
    const theme = String(x && x.theme || '').replace(/\s+/g, ' ').trim(), size = x && SIZES.find(s => s.cols === x.cols && s.rows === x.rows), ids = list => unique((Array.isArray(list) ? list : []).filter(isId));
    if (!theme || theme.length > MAX.theme || !size || !Number.isInteger(x.pages) || x.pages < 1 || size.cols * size.rows * x.pages > MAX.pockets) return null;
    const budget = x.budget == null || x.budget === '' ? null : Number(x.budget); if (budget !== null && !(budget >= 0 && budget <= MAX.budget)) return null;
    const locked = (Array.isArray(x.locked) ? x.locked : []).filter(l => Array.isArray(l) && Number.isInteger(l[0]) && l[0] >= 0 && l[0] < MAX.pockets && isId(l[1])).slice(0, MAX.pockets);
    return { theme, ...size, pages: x.pages, budget, own: !!x.own, must: ids(x.must).slice(0, 200), locked, seen: ids(x.seen).slice(0, 400) };
  }

  // What can't work, whatever the AI says: more cards than pockets, or cards that cost more than the budget.
  // cost(id): what it takes to get that card. 0 if they have it, null if nobody has a price for it.
  function trouble(r, cost) {
    const fixed = unique([...r.must, ...r.locked.map(([, id]) => id)]), usd = fixed.reduce((n, id) => n + (cost(id) || 0), 0);
    if (fixed.length > room(r)) return { kind: 'room', cards: fixed.length, pockets: room(r) };
    return r.budget !== null && usd > r.budget + .004 ? { kind: 'budget', usd, budget: r.budget } : null;
  }

  // Puts the binder together. pages: what the AI picked, a list of IDs for each page. spares: what else fits, best first.
  // known(id): is this one of the cards it could choose from? again: they asked for the same card more than once.
  // Gives back { slots: an ID or null for every pocket, spares: what's left, empty: how many pockets stayed empty,
  // wrong: how many of the AI's cards were left out because they don't exist or were in there already }
  function fill({ request: r, pages = [], spares = [], known, cost = () => null, again = false }) {
    const n = room(r), per = r.cols * r.rows, slots = Array(n).fill(null), held = new Set(), used = new Set(), extra = []; let wrong = 0;
    const put = (at, id) => { slots[at] = id; used.add(id); }, gap = () => slots.indexOf(null);
    // Locked cards first, each in its own pocket. If that one is gone or taken, the next free one.
    const homeless = [];
    for (const [at, id] of r.locked) if (known(id) && !used.has(id)) { if (at < n && !slots[at]) { put(at, id); held.add(id); } else homeless.push(id); }
    for (const id of homeless) if (!used.has(id) && gap() >= 0) { put(gap(), id); held.add(id); }
    for (const id of r.must) if (known(id)) held.add(id);
    // Without a price nobody can say if a card fits the budget, so then it only goes in if they asked for it.
    const fits = id => r.budget === null || cost(id) !== null, good = id => { const ok = isId(id) && known(id) && (held.has(id) || fits(id)); if (!ok) wrong++; return ok; };
    pages.slice(0, r.pages).forEach((ids, p) => {
      const free = slots.slice(p * per, (p + 1) * per).flatMap((id, i) => id ? [] : [p * per + i]);
      for (const id of Array.isArray(ids) ? ids : []) { if (!good(id)) continue; if (used.has(id) && !(again && !r.locked.some(l => l[1] === id))) { wrong++; continue; } if (free.length) put(free.shift(), id); else extra.push(id); }
    });
    // The cards they asked for by name. If the AI forgot one, it takes an empty pocket, or that of the last card it did pick.
    for (const id of r.must) if (known(id) && !used.has(id)) {
      let at = gap(); if (at < 0) { at = slots.findLastIndex(x => !held.has(x)); if (at < 0) at = slots.findLastIndex((x, i) => slots.indexOf(x) < i); if (at < 0) continue; if (!held.has(slots[at])) extra.unshift(slots[at]); }
      put(at, id);
    }
    // Too expensive? Then the dearest ones go, but never one they asked for.
    const total = () => slots.reduce((sum, id) => sum + (id && cost(id) || 0), 0), left = () => r.budget === null ? Infinity : r.budget - total() + .004, out = new Set();
    while (left() < 0) { let at = -1; slots.forEach((id, i) => { if (id && !held.has(id) && cost(id) > 0 && (at < 0 || cost(id) > cost(slots[at]))) at = i; }); if (at < 0) break; out.add(slots[at]); slots[at] = null; }
    const inside = new Set(slots.filter(Boolean)), rest = unique([...extra, ...(Array.isArray(spares) ? spares : []).filter(good), ...out]).filter(id => !inside.has(id));
    for (const id of [...rest]) { if (gap() < 0) break; if (!out.has(id) && (cost(id) || 0) <= left()) { put(gap(), id); rest.splice(rest.indexOf(id), 1); } }
    return { slots, spares: rest, empty: slots.filter(id => !id).length, wrong };
  }

  // The same cards on pages of another size, in the same order. No card is ever left out: there are as many pages as it takes.
  function reflow(slots, size) {
    const per = size.cols * size.rows, last = slots.findLastIndex(Boolean), pages = Math.max(1, Math.ceil((last + 1) / per));
    return { pages, slots: Array.from({ length: pages * per }, (_, i) => slots[i] ?? null) };
  }

  /* ---------- one page, in a chat ---------- */
  // The page as it is now, tidied up, or null if it can't be right. slots: an ID or null for every pocket. locked: the pockets
  // whose card stays there. must: cards that stay on the page. without: Pokémon they don't want, in small letters.
  function page(x) {
    const r = x && request({ ...x, theme: x.theme || '-', pages: 1, locked: [], seen: x.seen }), slots = x && x.slots; if (!r || !Array.isArray(slots) || slots.length !== r.cols * r.rows || !slots.every(id => id === null || isId(id))) return null;
    const on = slots.filter(Boolean); if (unique(on).length !== on.length) return null;
    return { theme: r.theme === '-' ? '' : r.theme, cols: r.cols, rows: r.rows, slots, locked: unique(Array.isArray(x.locked) ? x.locked : []).filter(i => slots[i]), must: r.must, budget: r.budget, own: r.own, seen: r.seen,
      without: unique((Array.isArray(x.without) ? x.without : []).map(w => plain(String(w))).filter(w => w && w.length < 61)).slice(0, 40) };
  }
  // Is the card in this pocket one that has to stay on the page?
  const held = (p, i) => !!p.slots[i] && (p.locked.includes(i) || p.must.includes(p.slots[i]));

  // Changes some pockets of a page. open: the ones that may change. Every other pocket stays exactly as it is.
  // picks: [[pocket, ID]], what the AI wants there. spares: what else fits, best first. arrange: the cards in the open pockets
  // stay on the page, in another order. gone: cards that can't stay in any case, because they're too expensive, for example.
  // Gives back { slots, spares, changed: the pockets that have another card now, empty: how many open ones have none }
  function change({ page: p, open, picks = [], spares = [], known, cost = () => null, arrange = false, gone = [] }) {
    const free = unique(open).filter(i => i >= 0 && i < p.slots.length && !p.locked.includes(i)).sort((a, b) => a - b), slots = p.slots.map((id, i) => free.includes(i) ? null : id), used = new Set(slots.filter(Boolean));
    const old = free.map(i => p.slots[i]).filter(Boolean), no = new Set(gone.filter(id => !p.must.includes(id))), back = arrange ? old.filter(id => !no.has(id)) : [], must = unique([...p.must, ...back]), extra = [];
    if (!arrange) for (const id of old) if (!p.must.includes(id)) no.add(id);          // asked for another card, so not the same one again
    const put = (at, id) => { slots[at] = id; used.add(id); }, gap = () => free.find(i => !slots[i]) ?? -1, usd = id => cost(id) || 0;
    const good = id => isId(id) && known(id) && !used.has(id) && !no.has(id) && (must.includes(id) || p.budget === null || cost(id) !== null), left = () => p.budget === null ? Infinity : p.budget - slots.reduce((sum, id) => sum + (id ? usd(id) : 0), 0) + .004;
    for (const pick of Array.isArray(picks) ? picks : []) { const [at, id] = Array.isArray(pick) ? pick : []; if (good(id)) { if (free.includes(at) && !slots[at]) put(at, id); else extra.push(id); } }
    for (const id of must) if (good(id)) {
      let at = gap(); if (at < 0) { at = free.findLast(i => !must.includes(slots[i])) ?? (old.includes(id) ? free.findLast(i => !old.includes(slots[i])) : -1) ?? -1; if (at < 0) continue; used.delete(slots[at]); extra.unshift(slots[at]); } put(at, id);
    }
    // Too expensive? Then the dearest of the new ones goes, but never one that has to stay
    const out = new Set(), dearest = than => { const at = free.filter(i => slots[i] && slots[i] !== p.slots[i] && !must.includes(slots[i]) && usd(slots[i]) > than).sort((a, b) => usd(slots[b]) - usd(slots[a]))[0]; if (at === undefined) return false; out.add(slots[at]); used.delete(slots[at]); slots[at] = null; return true; };
    while (left() < 0 && dearest(0));
    // What else fits goes in the empty ones, none dearer than its share of what's left. If nothing is that cheap, the dearest
    // one makes room, because a full page is better than one with a dear card and a hole.
    const rest = unique([...extra, ...(Array.isArray(spares) ? spares : [])]).filter(id => good(id) && !out.has(id)), take = most => { const id = rest.find(id => usd(id) <= most); if (id) { put(gap(), id); rest.splice(rest.indexOf(id), 1); } return !!id; };
    while (gap() >= 0 && rest.length && (take(left() / free.filter(i => !slots[i]).length) || dearest(Math.min(...rest.map(usd)))));
    while (gap() >= 0 && take(left()));
    // Nothing else fits there: then the card that was in it stays, unless it can't. If the new ones left no money for it, the
    // dearest of those makes room. So a page that was full stays full.
    const homes = () => free.filter(i => !slots[i] && p.slots[i] && !used.has(p.slots[i]) && !gone.includes(p.slots[i]) && !out.has(p.slots[i])).sort((a, b) => usd(p.slots[a]) - usd(p.slots[b]));
    for (let [i] = homes(); i !== undefined; [i] = homes()) { if (usd(p.slots[i]) <= left()) put(i, p.slots[i]); else if (!dearest(usd(p.slots[i]))) break; }
    return { slots, spares: rest, changed: slots.flatMap((id, i) => id === p.slots[i] ? [] : [i]), empty: free.filter(i => !slots[i]).length };
  }
  // Puts cards they asked for on the page: in these pockets, else in empty ones, else instead of the last card that may go.
  // Null if there's no room for them.
  function place(p, ids, pockets = []) {
    const slots = [...p.slots], next = unique(ids).filter(id => !slots.includes(id)), may = i => !held(p, i), spots = unique([...pockets.filter(i => i >= 0 && i < slots.length && may(i)), ...slots.flatMap((id, i) => id ? [] : [i]), ...slots.map((_, i) => i).reverse().filter(may)]);
    if (next.length > spots.length) return null; next.forEach((id, k) => { slots[spots[k]] = id; }); return { ...p, slots, must: unique([...p.must, ...ids]) };
  }
  // Two pockets change places. A locked card stays where it is.
  function swap(p, a, b) {
    if (a === b || ![a, b].every(i => i >= 0 && i < p.slots.length && !p.locked.includes(i))) return p; const slots = [...p.slots]; [slots[a], slots[b]] = [slots[b], slots[a]]; return { ...p, slots };
  }
  // The same page in another size. A card stays in its row and column if that's still there. When there's no room for all of
  // them some go, but never one that has to stay. Null if even those don't fit.
  function resize(p, { cols, rows }) {
    const n = cols * rows, slots = Array(n).fill(null), stay = p.slots.filter((_, i) => held(p, i)), locks = p.locked.map(i => p.slots[i]), left = []; if (stay.length > n) return null;
    p.slots.forEach((id, i) => { if (!id) return; const c = i % p.cols, r = Math.floor(i / p.cols); if (c < cols && r < rows) slots[r * cols + c] = id; else left.push(id); });
    const gone = []; for (const id of [...left.filter(id => stay.includes(id)), ...left.filter(id => !stay.includes(id))]) {
      let at = slots.indexOf(null); if (at < 0 && stay.includes(id)) { at = slots.findLastIndex(x => !stay.includes(x)); gone.push(slots[at]); } if (at < 0) gone.push(id); else slots[at] = id;
    }
    return { ...p, cols, rows, slots, locked: slots.flatMap((id, i) => id && locks.includes(id) ? [i] : []), gone };
  }

  /* ---------- cards named in the text ---------- */
  // The AI is asked which cards a theme names, but it could miss one. So the text is also read here: what comes after
  // "include" and the like, and what's between quotes. sure: it does look like the name of a card.
  const ASKS = /\b(?:must[- ]haves?|(?:must )?includ(?:e|es|ing)|featuring|add|plus|contain(?:s|ing)?)\b:?\s+([^.;!?\n]+)/gi, QUOTED = /[“"«[]([^”"»\]]{2,60})[”"»\]]/g;
  const LOOSE = /\b(types?|pok[eé]mons?|cards?|colou?rs?|colou?red|art|arts|artworks?|holos?|some|lots?|only|more|any|all|every|mostly|other|things?|stuff|vibes?|evolutions?|sets?|rares?|duplicates?|cop(y|ies)|pages?)\b/i;
  const trim = s => s.replace(/^(?:(?:and|also|the|my|an?|one|at least|both|either)\s+)+/i, '').replace(/\s+(?:too|please|somewhere|in it|on it|as well|if possible|cards?)$/i, '').trim();
  function named(text) {
    const out = [], add = (said, sure) => { said = trim(said); if (said.length > 1 && said.length < 61 && !out.some(x => x.said.toLowerCase() === said.toLowerCase())) out.push({ said, sure }); };
    for (const [, said] of text.matchAll(QUOTED)) add(said, true);
    for (const [, list] of text.replace(QUOTED, ' ').matchAll(ASKS)) for (const said of list.split(/\s*(?:,|&|\+|\band\b|\bplus\b)\s*/i)) if (!LOOSE.test(trim(said))) add(said, /^[A-Z]|\d/.test(trim(said)));
    return out;
  }
  // Every card the text names, once. ai: what the AI found, word for word. What isn't in the text like that is dropped.
  const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  function allNamed(text, ai = []) {
    const whole = plain(text), theirs = unique(ai.filter(s => typeof s === 'string').map(s => s.trim())).filter(s => plain(s) && ` ${whole} `.includes(` ${plain(s)} `)), out = theirs.map(said => ({ said, sure: true }));
    for (const x of named(text)) {
      const k = ` ${plain(x.said)} `, same = out.filter(o => k.includes(` ${plain(o.said)} `) || ` ${plain(o.said)} `.includes(k));
      if (!same.length) out.push(x); else if (same.length === 1 && plain(same[0].said).length < k.length - 2) same[0].longer = x.said;         // "Umbreon VMAX 215/203" says more than "Umbreon VMAX"
    }
    return out;
  }

  globalThis.THEME = { SIZES, MAX, COLORS, isId, room, request, trouble, fill, reflow, page, held, change, place, swap, resize, named, allNamed, plain };
})();

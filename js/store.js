// Where the collection is kept. Signed in: Supabase. Not signed in: this browser only.
(() => {
  const cfg = window.CONFIG;
  // The secret key would let any visitor read and change everyone's cards. Refuse to run with it.
  function isSecret(k) {
    if (/^sb_secret_/.test(k)) return true;
    try { return JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'; } catch { return false; }
  }
  const wrongKey = isSecret(cfg.supabaseKey || '');
  // Google sends people back here, and so do the links in emails. The address then says what it was about (?via and ?for, or
  // ?reset) and how it went: a code to sign in with, or what went wrong. What went wrong is read and taken out here, before
  // Supabase looks at the address. app.js decides what to say about it.
  const back = (() => {
    const at = new URL(location.href), q = at.searchParams, hash = new URLSearchParams(at.hash.slice(1)), get = k => q.get(k) || hash.get(k);
    const out = { via: q.get('via'), why: q.get('for'), reset: q.has('reset'), code: q.has('code'), error: get('error_code') || get('error') };
    if (out.error) { at.search = at.hash = ''; history.replaceState(null, '', at); }
    return out;
  })();
  const sb = cfg.supabaseUrl && cfg.supabaseKey && !wrongKey
    ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { flowType: 'pkce' } })
    : null;
  const KEY = 'mekuru.guest';
  const uid = () => crypto.randomUUID ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
  // prices: "en:base1-4" -> what's known about that card's price, whoever has it (see js/prices.js)
  const S = { sb, wrongKey, back, user: null, profile: null, binders: [], cards: [], prices: new Map(), onError: () => {}, onChange: () => {} };

  const blank = () => ({ binders: [], cards: [] });
  // look = { name, color, page_cols, page_rows }, and goal if it's for a set: { lang, set, goal, groups, sort } (see js/groups.js),
  // or { ai: true } if an AI filled it from a theme
  const newBinder = look => ({ id: uid(), ...look, share_id: null, share_values: false, created_at: new Date().toISOString() });
  // Pockets on one page, across and down. Binders saved before sizes existed have none: those are 3 by 3.
  const side = n => Number.isInteger(n) && n >= 1 && n <= 5 ? n : 3;
  S.size = b => ({ cols: side(b.page_cols), rows: side(b.page_rows) });
  function readGuest() {
    try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.binders.length) return d; } catch {}
    return null;
  }
  // Not signed in, prices of the cards they have are kept in the browser too, to have some without a connection.
  const openGuest = () => { const { binders, cards, prices } = readGuest() || blank(); Object.assign(S, { binders, cards }); for (const [k, p] of Object.entries(prices || {})) S.prices.set(k, p); };
  function saveGuest() {
    const prices = {}; for (const c of S.cards) { const k = c.lang + ':' + c.card_id; if (S.prices.has(k)) { prices[k] = S.prices.get(k); c.prices = null; } }      // null: they used to be with each card
    try { localStorage.setItem(KEY, JSON.stringify({ binders: S.binders, cards: S.cards, prices })); }
    catch { S.onError(new Error(readGuest() ? 'This browser has no room left. Create an account to keep more cards.' : 'This browser is blocking storage, so these cards won’t be kept.')); }
  }
  // Prices come in one after another. Not signed in, that's one long text to write each time, so save up a few.
  let soon = 0;
  const saveGuestSoon = () => { soon ||= setTimeout(() => { soon = 0; if (!S.user) saveGuest(); }, 800); };
  addEventListener('pagehide', () => { if (soon && !S.user) saveGuest(); });
  // Not signed in, with the site open in two tabs: keep them the same.
  addEventListener('storage', e => { if (e.key === KEY && !S.user) { openGuest(); S.onChange(); } });

  async function ok(q) { const { data, error } = await q; if (error) throw error; return data; }
  async function all(table) {           // Supabase returns 1,000 rows at a time
    const out = [];
    for (let from = 0; ; from += 1000) {
      const rows = await ok(sb.from(table).select('*').order('created_at').order('id').range(from, from + 999));
      out.push(...rows);
      if (rows.length < 1000) return out;
    }
  }

  S.load = async () => {
    const user = S.user;
    if (!user) { S.profile = null; openGuest(); return; }
    // Prices can come a little later. Nobody should have to wait for them, or see nothing when they don't come at all.
    let late = false; const prices = sb.rpc('my_prices').then(({ data }) => { for (const [k, p] of Object.entries(data || {})) S.prices.set(k, p); if (late) PRICES.onChange(); }, () => {});
    const [binders, cards, profile] = await Promise.all([all('binders'), all('cards'),
      ok(sb.from('profiles').select('*').eq('id', user.id).maybeSingle())]);
    await Promise.race([prices, new Promise(done => setTimeout(done, 1500))]); late = true;
    if (!S.user || S.user.id !== user.id) return;
    Object.assign(S, { binders, cards, profile });
    // Two devices adding at once can pick the same pocket. Move the second card, never hide it.
    for (const b of S.binders) {
      const seen = new Set();
      for (const c of S.inBinder(b.id)) {
        if (seen.has(c.position)) S.updateCard(c.id, { position: S.freeSlot(b.id) }).catch(() => {});
        seen.add(c.position);
      }
    }
  };

  // Saves for the same card go out one after another, so a quick "add, then move" can't arrive backwards.
  // ids: the cards or binder it's about. waitFor: what else has to be saved before it.
  const pending = new Map();
  function inOrder(ids, waitFor, job) {
    const run = Promise.all([...ids, waitFor].map(id => pending.get(id))).then(job);
    const settled = run.catch(() => {}).then(() => { for (const id of ids) if (pending.get(id) === settled) pending.delete(id); });
    for (const id of ids) pending.set(id, settled);
    return run;
  }
  // Update the screen first, then save. If saving fails, reload the truth.
  async function write(ids, job, waitFor) {
    if (!S.user) return saveGuest();
    try { await inOrder([ids].flat(), waitFor, job); }
    catch (e) { await S.load().catch(() => {}); S.onError(e); throw e; }
  }
  // Big jobs go in pieces: rows of cards 1,000 at a time, and card IDs 100 at a time, because those are part of a link.
  async function pieces(list, size, job) { for (let i = 0; i < list.length; i += size) await ok(job(list.slice(i, i + size))); }
  // Rows sent together need the same columns. These two are only sent when a card has something else in them than usual, or
  // when they were just changed.
  const USUAL = { missing: false, quantity: 1 };
  function even(rows, changed = []) {
    const cols = Object.keys(USUAL).filter(k => changed.includes(k) || rows.some(r => (r[k] ?? USUAL[k]) !== USUAL[k]));
    return rows.map(({ missing, quantity, ...r }) => { const all = { missing, quantity }; for (const k of cols) r[k] = all[k] ?? USUAL[k]; return r; });
  }
  // Cards that are there already, to save them again in one go with others. Without their prices: the saved ones stay.
  const COLUMNS = ['id', 'binder_id', 'card_id', 'lang', 'name', 'number', 'set_id', 'set_name', 'set_total', 'image', 'position', 'finish', 'grader', 'grade', 'cert', 'custom_usd', 'missing', 'quantity', 'created_at'];
  const again = (cards, changed) => even(cards.map(c => ({ ...Object.fromEntries(COLUMNS.map(k => [k, c[k] ?? null])), user_id: S.user && S.user.id })), changed);

  S.inBinder = id => S.cards.filter(c => c.binder_id === id).sort((a, b) => a.position - b.position);
  // The first empty pocket, or the first one from a certain pocket on
  S.freeSlot = (id, from = 0) => { const used = new Set(S.inBinder(id).map(c => c.position)); let i = from; while (used.has(i)) i++; return i; };

  S.addBinder = look => {
    const binder = newBinder(look); S.binders.push(binder);
    const row = { ...binder };
    return { binder, saved: write(binder.id, () => ok(sb.from('binders').insert(row))) };
  };
  S.updateBinder = (id, patch) => { const b = S.binders.find(b => b.id === id); if (!b) return Promise.resolve(); Object.assign(b, patch); return write(id, () => ok(sb.from('binders').update(patch).eq('id', id))); };
  S.removeBinder = id => {
    S.binders = S.binders.filter(b => b.id !== id); S.cards = S.cards.filter(c => c.binder_id !== id);
    return write(id, () => ok(sb.from('binders').delete().eq('id', id)));
  };

  // brief: a card from js/cards.js, with a finish if it isn't the regular version (see js/versions.js), and missing if
  // it only keeps a pocket free for a card they still need. Or a card that was just removed, to put it back.
  const newCard = (binderId, { card_id, lang, name, number, set_id, set_name, set_total, image, finish, grader, grade, cert, custom_usd, prices, missing, quantity }, position) => ({
    id: uid(), binder_id: binderId, card_id, lang, name, number, set_id, set_name, set_total, image, position, finish: finish || null, grader: grader ?? null, grade: grade ?? null, cert: cert ?? null,
    custom_usd: custom_usd ?? null, prices: prices ?? null, created_at: new Date().toISOString(), ...missing && { missing: true }, ...quantity > 1 && { quantity } });
  // New cards go into the pockets that are still empty, from a certain one on. at: the pocket a card should be in, if it matters.
  function place(binderId, briefs, from) {
    const used = new Set(S.inBinder(binderId).map(c => c.position)); let at = from || 0;
    const cards = briefs.map(b => { at = b.at ?? at; while (used.has(at)) at++; return newCard(binderId, b, at++); }); S.cards.push(...cards); return cards;
  }
  S.addCards = (binderId, briefs, from) => {
    const cards = place(binderId, briefs, from), rows = even(cards);
    return { cards, saved: write(cards.map(c => c.id), () => pieces(rows, 1000, some => sb.from('cards').insert(some)), binderId) };
  };
  // Everything from one tap on "Add 52 cards", in one request: new cards, pockets that get filled, and extra copies.
  // changes: [[card ID, what's new]]. undo takes all of it back.
  S.addMany = (binderId, briefs, changes, from) => {
    const at = new Map(S.cards.map(c => [c.id, c])), list = changes.filter(([id]) => at.has(id)), changed = [...new Set(list.flatMap(([, patch]) => Object.keys(patch)))];
    const before = list.map(([id, patch]) => [id, Object.fromEntries(Object.keys(patch).map(k => [k, at.get(id)[k] ?? USUAL[k]]))]);
    for (const [id, patch] of list) Object.assign(at.get(id), patch);
    const cards = place(binderId, briefs, from), all = [...list.map(([id]) => at.get(id)), ...cards], rows = again(all, changed);
    return { cards, saved: all.length ? write(all.map(c => c.id), () => pieces(rows, 1000, some => sb.from('cards').upsert(some)), binderId) : Promise.resolve(),
      undo: () => Promise.all([cards.length && S.removeCards(cards.map(c => c.id)), before.length && S.addMany(binderId, [], before).saved]) };
  };
  // How many they have of each card, and of each version of it: "en:swsh7-215" and "en:swsh7-215|reverse-holofoil" -> 2
  const copies = c => c.quantity > 1 ? c.quantity : 1;
  S.owned = () => { const m = new Map(); for (const c of S.cards) if (!c.missing) for (const k of [c.lang + ':' + c.card_id, GROUPS.keyOf(c)]) m.set(k, (m.get(k) || 0) + copies(c)); return m; };
  // The ones of these to add. What they have already, in any binder, is skipped, unless they asked for another copy.
  S.toAdd = (briefs, stack) => { const own = S.owned(); return stack ? briefs : briefs.filter(c => !own.has(GROUPS.keyOf(c))); };
  // Puts cards into a binder. briefs: cards from js/cards.js, with a finish if they aren't the regular version. from: the
  // pocket to start at. stack: another copy of a card that's in this binder goes into the same pocket.
  // A card the binder was still missing takes the pocket that was kept free for it. The rest go into the next empty ones.
  S.put = (binderId, briefs, from, stack) => {
    const needed = new Map(), mine = new Map(), fresh = [], filled = [], more = [];
    if (briefs.length > 1 || from == null) for (const c of S.inBinder(binderId)) { const m = c.missing ? needed : mine, k = GROUPS.keyOf(c); if (!c.grader && !m.has(k)) m.set(k, c); }
    for (const c of briefs) {
      const k = GROUPS.keyOf(c), spot = needed.get(k), same = stack && mine.get(k);
      if (spot) { needed.delete(k); filled.push(spot); } else if (same) more.push(same); else fresh.push(c);
    }
    const { cards, saved, undo } = S.addMany(binderId, fresh, [...filled.map(c => [c.id, { missing: false }]), ...more.map(c => [c.id, { quantity: Math.min(999, copies(c) + 1) }])], from);
    return { all: [...filled, ...more, ...cards], filled, saved, undo };
  };
  S.addCard = (binderId, brief, position) => {
    const taken = position != null && S.inBinder(binderId).some(c => c.position === position), { cards, saved } = S.addCards(binderId, [brief], taken ? 0 : position);
    return { card: cards[0], saved };
  };
  S.updateCards = (ids, patch) => { const all = new Set(ids); for (const c of S.cards) if (all.has(c.id)) Object.assign(c, patch); return write(ids, () => pieces(ids, 100, some => sb.from('cards').update(patch).in('id', some)), patch.binder_id); };
  // Moves cards to another binder, each into a pocket of its own. places: [[card ID, position]]
  S.placeCards = (binderId, places) => {
    const to = new Map(places), cards = S.cards.filter(c => to.has(c.id)); for (const c of cards) Object.assign(c, { binder_id: binderId, position: to.get(c.id) });
    const rows = again(cards);
    return write(cards.map(c => c.id), () => pieces(rows, 1000, some => sb.from('cards').upsert(some)), binderId);
  };
  S.removeCards = ids => { const all = new Set(ids); S.cards = S.cards.filter(c => !all.has(c.id)); return write(ids, () => pieces(ids, 100, some => sb.from('cards').delete().in('id', some))); };
  S.updateCard = (id, patch) => { const c = S.cards.find(c => c.id === id); if (!c) return Promise.resolve(); Object.assign(c, patch); return write(id, () => ok(sb.from('cards').update(patch).eq('id', id)), patch.binder_id); };
  S.removeCard = id => { S.cards = S.cards.filter(c => c.id !== id); return write(id, () => ok(sb.from('cards').delete().eq('id', id))); };
  S.moveCard = async (id, position) => {
    const c = S.cards.find(c => c.id === id), other = S.inBinder(c.binder_id).find(o => o.position === position);
    if (other && other.id !== id) {
      const from = c.position;
      await Promise.all([S.updateCard(id, { position }), S.updateCard(other.id, { position: from })]);
    } else await S.updateCard(id, { position });
  };

  // Prices of these cards, all in one language. With a database that's up to 100 of them, from the server
  // (supabase/functions/prices). Without one it's a single card, straight from the source.
  S.askPrices = async (lang, ids) => {
    let prices;
    if (sb) {
      const r = await fetch(cfg.supabaseUrl + '/functions/v1/prices', { method: 'POST', headers: { apikey: cfg.supabaseKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ lang, ids }), signal: AbortSignal.timeout?.(60000) });
      if (!r.ok) throw new Error('No prices: ' + r.status); ({ prices } = await r.json());
    } else {
      const p = await PRICE_SOURCE.card(lang, ids[0]); prices = { [ids[0]]: { ...p || { of: {} }, source: PRICE_SOURCE.id, at: new Date().toISOString(), due: PRICE_SOURCE.again(p) } };
    }
    for (const [id, p] of Object.entries(prices)) S.prices.set(lang + ':' + id, p);
    if (!S.user) saveGuestSoon();
  };

  // Asks the AI on the server for something (supabase/functions/binder-ai says what). If that doesn't work it throws an error
  // with why: one of the words that function uses, or nothing if there's no connection. A guest can only try the page chat.
  S.askAI = async (body, signal, name = 'binder-ai') => {
    const { data } = await sb.auth.getSession(), stop = why => { throw Object.assign(new Error('No answer from the AI: ' + why), { why }); }; if (!data.session && (S.user || name !== 'page-ai')) stop('signin');
    const r = await fetch(cfg.supabaseUrl + '/functions/v1/' + name, { method: 'POST', headers: { apikey: cfg.supabaseKey, ...data.session && { Authorization: 'Bearer ' + data.session.access_token }, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
    const out = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error('No answer from the AI: ' + r.status), { why: out.error || 'failed', trouble: out.trouble, lost: out.lost });
    return out;
  };

  // Binders made before signing up
  S.guest = () => { const g = readGuest(); return g && { binders: g.binders.length, cards: g.cards.length }; };
  S.importGuest = async () => {
    const g = readGuest(); if (!g || !S.user) return 0;
    const ids = new Map(), binders = [], cards = [], goals = g.binders.some(b => b.goal);        // rows sent together need the same columns
    for (const b of g.binders) {
      const { cols, rows } = S.size(b);
      const n = { ...newBinder({ name: b.name, color: b.color, page_cols: cols, page_rows: rows, ...goals && { goal: b.goal || null } }), created_at: b.created_at };    // same date, so they stay in order
      ids.set(b.id, n.id); binders.push(n);
    }
    for (const c of g.cards) if (ids.has(c.binder_id)) cards.push({ ...c, id: uid(), binder_id: ids.get(c.binder_id) });
    await ok(sb.from('binders').insert(binders));
    try { await pieces(even(cards), 1000, some => sb.from('cards').insert(some)); }
    catch (e) { await sb.from('binders').delete().in('id', binders.map(b => b.id)); throw e; }
    localStorage.removeItem(KEY);
    await S.load();
    return { binders: binders.length, cards: cards.length, ids };        // ids: old binder ID to new
  };

  S.setName = async name => { await ok(sb.from('profiles').update({ display_name: name }).eq('id', S.user.id)); S.profile = { ...S.profile, display_name: name }; };
  // Their background (js/look.js), or null for the default
  S.setLook = async background => { const { id } = S.user; await ok(sb.from('profiles').update({ background }).eq('id', id)); if (S.user && S.user.id === id) S.profile = { ...S.profile, background }; };
  // The ways to sign in that are switched on in Supabase, like ['email', 'google']. A button for any other would lead nowhere.
  let asked = null;
  S.waysIn = () => asked ||= fetch(cfg.supabaseUrl + '/auth/v1/settings', { headers: { apikey: cfg.supabaseKey }, signal: AbortSignal.timeout?.(10000) })
    .then(r => r.ok ? r.json() : Promise.reject(new Error('No settings: ' + r.status)))
    .then(({ external }) => Object.keys(external).filter(k => external[k] === true)).catch(e => { asked = null; throw e; });
  // Someone's own account, as Supabase has it now. Another device can have changed it.
  S.checkUser = async () => { const { data, error } = await sb.auth.getUser(); if (!error && S.user && data.user.id === S.user.id) S.user = data.user; };
  // Takes one way to sign in off the account. Supabase refuses if it's the last one.
  S.disconnect = async way => {
    await ok(sb.auth.unlinkIdentity(way)); S.user = { ...S.user, identities: S.user.identities.filter(i => i !== way) };
    const { data } = await sb.auth.refreshSession(); if (data.user && S.user && data.user.id === S.user.id) S.user = data.user;        // so the browser's own copy knows too
  };
  S.shared = async id => sb ? ok(sb.rpc('get_shared_binder', { p_share_id: id })) : null;
  S.shareCode = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), n => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');
  // Links to one page: { id: the code in it, name, color, page_cols, page_rows, cards: an ID or null for every pocket }. A link never
  // changes. id: to put one back that was just deleted.
  S.linkPage = async ({ name, color, page_cols, page_rows, cards, id = S.shareCode() }) => { await ok(sb.from('shared_pages').insert({ id, name, color, page_cols, page_rows, cards })); return id; };
  S.pageLinks = () => ok(sb.from('shared_pages').select('id,name,color,page_cols,page_rows,cards,created_at').order('created_at', { ascending: false }));
  S.unlinkPage = id => ok(sb.from('shared_pages').delete().eq('id', id));
  S.linkedPage = async id => sb ? ok(sb.rpc('get_shared_page', { p_id: id })) : null;
  S.deleteAccount = async () => { await ok(sb.rpc('delete_my_account')); await sb.auth.signOut({ scope: 'local' }); };
  S.newId = uid;
  window.STORE = S;
})();

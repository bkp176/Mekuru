// Where the collection is kept. Signed in: Supabase. Not signed in: this browser only.
(() => {
  const cfg = window.CONFIG;
  // The secret key would let any visitor read and change everyone's cards. Refuse to run with it.
  function isSecret(k) {
    if (/^sb_secret_/.test(k)) return true;
    try { return JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'; } catch { return false; }
  }
  const wrongKey = isSecret(cfg.supabaseKey || '');
  const sb = cfg.supabaseUrl && cfg.supabaseKey && !wrongKey
    ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { flowType: 'pkce' } })
    : null;
  const KEY = 'mekuru.guest';
  const uid = () => crypto.randomUUID ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
  const S = { sb, wrongKey, user: null, profile: null, binders: [], cards: [], onError: () => {}, onChange: () => {} };

  const blank = () => ({ binders: [], cards: [] });
  // look = { name, color, page_cols, page_rows }
  const newBinder = look => ({ id: uid(), ...look, share_id: null, share_values: false, created_at: new Date().toISOString() });
  // Pockets on one page, across and down. Binders saved before sizes existed have none: those are 3 by 3.
  const side = n => Number.isInteger(n) && n >= 1 && n <= 5 ? n : 3;
  S.size = b => ({ cols: side(b.page_cols), rows: side(b.page_rows) });
  function readGuest() {
    try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.binders.length) return d; } catch {}
    return null;
  }
  function saveGuest() {
    try { localStorage.setItem(KEY, JSON.stringify({ binders: S.binders, cards: S.cards })); }
    catch { S.onError(new Error('This browser is blocking storage, so these cards won’t be kept.')); }
  }
  // Not signed in, with the site open in two tabs: keep them the same.
  addEventListener('storage', e => { if (e.key === KEY && !S.user) { Object.assign(S, readGuest() || blank()); S.onChange(); } });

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
    if (!user) { Object.assign(S, { profile: null }, readGuest() || blank()); return; }
    const [binders, cards, profile] = await Promise.all([all('binders'), all('cards'),
      ok(sb.from('profiles').select('display_name,has_paid').eq('id', user.id).maybeSingle())]);
    if (S.user !== user) return;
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
  const pending = new Map();
  function inOrder(id, waitFor, job) {
    const run = Promise.all([pending.get(id), pending.get(waitFor)]).then(job);
    const settled = run.catch(() => {}).then(() => { if (pending.get(id) === settled) pending.delete(id); });
    pending.set(id, settled);
    return run;
  }
  // Update the screen first, then save. If saving fails, reload the truth.
  async function write(id, job, waitFor) {
    if (!S.user) return saveGuest();
    try { await inOrder(id, waitFor, job); }
    catch (e) { await S.load().catch(() => {}); S.onError(e); throw e; }
  }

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

  S.addCard = (binderId, brief, position) => {
    const taken = position != null && S.inBinder(binderId).some(c => c.position === position);
    const { card_id, lang, name, number, set_id, set_name, set_total, image } = brief;
    const card = { id: uid(), binder_id: binderId, card_id, lang, name, number, set_id, set_name, set_total, image,
      position: position == null || taken ? S.freeSlot(binderId) : position,
      finish: null, grader: null, grade: null, cert: null, custom_usd: null, prices: null, created_at: new Date().toISOString() };
    S.cards.push(card);
    const row = { ...card };
    return { card, saved: write(card.id, () => ok(sb.from('cards').insert(row)), binderId) };
  };
  S.updateCard = (id, patch) => { const c = S.cards.find(c => c.id === id); if (!c) return Promise.resolve(); Object.assign(c, patch); return write(id, () => ok(sb.from('cards').update(patch).eq('id', id)), patch.binder_id); };
  S.removeCard = id => { S.cards = S.cards.filter(c => c.id !== id); return write(id, () => ok(sb.from('cards').delete().eq('id', id))); };
  S.moveCard = async (id, position) => {
    const c = S.cards.find(c => c.id === id), other = S.inBinder(c.binder_id).find(o => o.position === position);
    if (other && other.id !== id) {
      const from = c.position;
      await Promise.all([S.updateCard(id, { position }), S.updateCard(other.id, { position: from })]);
    } else await S.updateCard(id, { position });
  };

  // Binders made before signing up
  S.guest = () => { const g = readGuest(); return g && { binders: g.binders.length, cards: g.cards.length }; };
  S.importGuest = async () => {
    const g = readGuest(); if (!g || !S.user) return 0;
    const ids = new Map(), binders = [], cards = [];
    for (const b of g.binders) {
      const { cols, rows } = S.size(b);
      const n = { ...newBinder({ name: b.name, color: b.color, page_cols: cols, page_rows: rows }), created_at: b.created_at };    // same date, so they stay in order
      ids.set(b.id, n.id); binders.push(n);
    }
    for (const c of g.cards) if (ids.has(c.binder_id)) cards.push({ ...c, id: uid(), binder_id: ids.get(c.binder_id) });
    await ok(sb.from('binders').insert(binders));
    try { for (let i = 0; i < cards.length; i += 500) await ok(sb.from('cards').insert(cards.slice(i, i + 500))); }
    catch (e) { await sb.from('binders').delete().in('id', binders.map(b => b.id)); throw e; }
    localStorage.removeItem(KEY);
    await S.load();
    return { binders: binders.length, cards: cards.length, ids };        // ids: old binder ID to new
  };

  S.setName = async name => { await ok(sb.from('profiles').update({ display_name: name }).eq('id', S.user.id)); S.profile = { ...S.profile, display_name: name }; };
  S.shared = async id => sb ? ok(sb.rpc('get_shared_binder', { p_share_id: id })) : null;
  S.shareCode = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), n => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');
  S.deleteAccount = async () => { await ok(sb.rpc('delete_my_account')); await sb.auth.signOut({ scope: 'local' }); };
  S.newId = uid;
  window.STORE = S;
})();

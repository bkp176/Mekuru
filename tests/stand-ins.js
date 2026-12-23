// Stand-ins for everything the site talks to: the browser's storage, the database and the internet. All of it is in memory
// and gone when the page closes, so the tests never touch real binders, a real account or anyone's server.
(() => {
  const kept = new Map(), storage = { getItem: k => kept.has(k) ? kept.get(k) : null, setItem: (k, v) => { kept.set(k, String(v)); }, removeItem: k => { kept.delete(k); }, clear: () => kept.clear() };
  try { Object.defineProperty(window, 'localStorage', { value: storage, configurable: true }); } catch {}

  // The database. log: every request, as [what, table, how many rows]. prices: "en:base1-4" -> what the price server knows.
  // down: the price server doesn't answer.
  const db = { binders: [], cards: [], profiles: [], prices: {}, log: [], down: false };
  const COLUMNS = {
    binders: ['id', 'user_id', 'name', 'color', 'share_id', 'share_values', 'page_cols', 'page_rows', 'goal', 'created_at'],
    cards: ['id', 'user_id', 'binder_id', 'card_id', 'lang', 'name', 'number', 'set_id', 'set_name', 'set_total', 'image', 'position', 'finish', 'grader', 'grade', 'cert', 'custom_usd', 'prices', 'missing', 'quantity', 'created_at'],
    profiles: ['id', 'display_name', 'has_paid', 'background', 'created_at'],
  };
  const EMPTY = { cards: { missing: false, quantity: 1, prices: null }, binders: { goal: null } }, copy = x => JSON.parse(JSON.stringify(x));
  // Says no to the same things as the real one: columns it doesn't have, and rows with different columns in one request.
  function run({ how, table, rows, patch, keep, range, one }) {
    const mine = db[table], sent = rows && [rows].flat(); db.log.push([how, table, sent ? sent.length : mine.filter(keep).length]);
    const wrong = [...sent || [], patch || {}].flatMap(r => Object.keys(r)).find(k => !COLUMNS[table].includes(k)); if (wrong) return { error: new Error(`no column ${wrong} in ${table}`) };
    if (sent && new Set(sent.map(r => Object.keys(r).sort().join())).size > 1) return { error: new Error('All object keys must match') };
    if (how === 'select') { const found = copy(mine.filter(keep)); return { data: one ? found[0] || null : range ? found.slice(range[0], range[1] + 1) : found }; }
    if (how === 'delete') { const gone = mine.filter(keep); db[table] = mine.filter(r => !keep(r)); if (table === 'binders') db.cards = db.cards.filter(c => !gone.some(b => b.id === c.binder_id)); }
    if (how === 'update') for (const r of mine) if (keep(r)) Object.assign(r, copy(patch));
    for (const r of sent || []) {
      const old = mine.find(x => x.id === r.id); if (old && how === 'insert') return { error: new Error('duplicate key') };
      if (old) Object.assign(old, copy(r)); else mine.push({ user_id: 'me', ...EMPTY[table], ...copy(r) });
    }
    return { data: null };
  }
  const from = table => {
    const q = { table, how: 'select', keep: () => true }, and = test => { const before = q.keep; q.keep = r => before(r) && test(r); return b; }, set = (how, more) => { Object.assign(q, { how }, more); return b; };
    const b = { select: () => b, order: () => b, range: (a, z) => { q.range = [a, z]; return b; }, maybeSingle: () => { q.one = true; return b; },
      eq: (k, v) => and(r => r[k] === v), in: (k, list) => and(r => list.includes(r[k])),
      insert: rows => set('insert', { rows }), upsert: rows => set('upsert', { rows }), update: patch => set('update', { patch }), delete: () => set('delete'),
      then: (yes, no) => new Promise(done => setTimeout(() => done({ data: null, error: null, ...run(q) }))).then(yes, no) };
    return b;
  };
  const rpc = async name => ({ data: name === 'my_prices' ? copy(Object.fromEntries(Object.entries(db.prices).filter(([k]) => db.cards.some(c => k === c.lang + ':' + c.card_id)))) : null, error: null });
  window.supabase = { createClient: () => ({ from, rpc, auth: { signOut: async () => ({}) } }) };

  // The internet: only the price server and the exchange rate. Anything else is a mistake.
  window.fetch = async (url, options = {}) => {
    const answer = data => ({ ok: true, status: 200, json: async () => copy(data) });
    if (/\/functions\/v1\/prices$/.test(url)) {
      const { lang, ids } = JSON.parse(options.body); db.log.push(['prices', lang, ids.length]); if (db.down) throw new TypeError('Failed to fetch');
      return answer({ prices: Object.fromEntries(ids.map(id => [id, db.prices[lang + ':' + id]]).filter(([, p]) => p)) });
    }
    if (/EUR\/USD$/.test(url)) return answer({ rate: 1.25 });
    throw new Error('The tests don’t go on the internet: ' + url);
  };

  // Start over, with this in the database
  const reset = (now = {}) => { kept.clear(); Object.assign(db, { binders: [], cards: [], profiles: [], prices: {}, log: [], down: false }, copy(now)); };
  window.STAND_INS = { db, storage, reset };
})();

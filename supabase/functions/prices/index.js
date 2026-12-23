// Gets market prices and keeps them in the database, so browsers never have to ask the price source themselves.
// Call it with the project's publishable key in the apikey header, and one of these:
//   {}                               looks up cards in people's binders that are due. The database does this every 10
//                                    minutes (supabase/schedule.sql). Someone else doing it only gets the same work done sooner.
//   { "lang": "en", "ids": [...] }   the prices of up to 100 cards: what's saved, after a look at the source for the ones
//                                    that are due.
// When the source is down, the last saved prices stay as they are.
import '../../../js/versions.js';
import '../../../js/price-source.js';

const SOURCE = globalThis.PRICE_SOURCE, PER_RUN = 250, AT_ONCE = 12;
const env = name => Deno.env.get(name) || '';
const keys = name => { try { return JSON.parse(env(name)); } catch { return {}; } };
const allowed = [...Object.values(keys('SUPABASE_PUBLISHABLE_KEYS')), env('SUPABASE_ANON_KEY')].filter(Boolean);
const secret = keys('SUPABASE_SECRET_KEYS').default || env('SUPABASE_SERVICE_ROLE_KEY');

// Runs one of the functions in supabase/schema.sql
async function db(name, args) {
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(args),
    headers: { apikey: secret, 'Content-Type': 'application/json', ...!secret.startsWith('sb_') && { Authorization: 'Bearer ' + secret } } });
  const text = await r.text(); if (!r.ok) throw new Error(`${name}: ${r.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

// Asks the source about these cards, [[lang, id]], and saves what it says. A card it doesn't answer about keeps what it
// had. If that happens 10 times in a row the source is down, and the rest has to wait for the next time.
async function look(cards) {
  const left = [...cards], rows = []; let failed = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (left.length && failed < 10) {
      const [lang, card_id] = left.shift();
      try { const prices = await SOURCE.card(lang, card_id); failed = 0; rows.push({ lang, card_id, prices, due_at: SOURCE.again(prices) }); }
      catch (e) { if (++failed === 10) console.error(`${SOURCE.name} isn't answering: ${e.message}`); }
    }
  }));
  if (rows.length) await db('save_prices', { p_source: SOURCE.id, p_rows: rows });
  return rows;
}

async function answer({ lang, ids }) {
  if (ids === undefined) {
    const due = await db('due_prices', { p_limit: PER_RUN }), rows = await look(due.map(c => [c.lang, c.card_id]));
    return { due: due.length, done: rows.length };
  }
  if (!['en', 'ja'].includes(lang) || !Array.isArray(ids) || ids.length > 100 || !ids.every(id => /^[\w.%!-]{1,60}$/.test(id))) return null;
  const read = some => db('read_prices', { p_lang: lang, p_ids: some }), prices = await read(ids);
  const due = [...new Set(ids)].filter(id => !(Date.parse(prices[id] && prices[id].due) > Date.now()));
  if (due.length) {
    const rows = await look(due.map(id => [lang, id])), now = await read(due);
    // A card nobody has in a binder and the source doesn't know isn't saved, but whoever asked should hear about it.
    for (const { card_id, due_at } of rows) prices[card_id] = now[card_id] || { of: {}, source: SOURCE.id, at: new Date().toISOString(), due: due_at };
  }
  return { prices };
}

Deno.serve(async req => {
  const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey, content-type', 'Access-Control-Max-Age': '86400', 'Content-Type': 'application/json' };
  const say = (status, body) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return say(405, { error: 'Use POST' });
  if (!allowed.includes(req.headers.get('apikey'))) return say(401, { error: 'Send the publishable key in the apikey header' });
  try { const found = await answer(await req.json().catch(() => null) || { ids: 0 }); return found ? say(200, found) : say(400, { error: 'Send {} or { lang, ids } with up to 100 card IDs' }); }
  catch (e) { console.error(e); return say(500, { error: 'That didn’t work' }); }
});

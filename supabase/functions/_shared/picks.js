// What the functions that pick cards with an AI have in common: the words to search with, prices, the limits, and who asks.
import '../../../js/theme.js';
import { answer, broke, cost, db, env, gpt, MODEL, most, publishable, refused, scramble } from './server.js';

const T = globalThis.THEME;
export const FACETS = ['names', 'colors', 'types', 'artists', 'rarities', 'sets'];
export const TYPES = ['colorless', 'darkness', 'dragon', 'fairy', 'fighting', 'fire', 'grass', 'lightning', 'metal', 'psychic', 'water'];
export const RARITIES = ['common', 'uncommon', 'rare', 'rare holo', 'holo rare', 'double rare', 'ultra rare', 'illustration rare', 'special illustration rare', 'secret rare', 'hyper rare', 'mega hyper rare', 'shiny rare', 'shiny ultra rare', 'full art trainer', 'amazing rare',
  'radiant rare', 'ace spec rare', 'legend', 'rare prime', 'rare holo lv.x', 'holo rare v', 'holo rare vmax', 'holo rare vstar', 'shiny rare v', 'shiny rare vmax', 'classic collection', 'pikachu rare', 'mega attack rare', 'black white rare', 'rgb rare', 'futuristic rare', 'promo'];

const small = list => [...new Set((Array.isArray(list) ? list : []).map(x => T.plain(String(x))).filter(x => x && x.length < 61))];
// The search words, only the kinds we know and never too many, whoever sends them
export function tidy(ask) {
  const a = ask && typeof ask === 'object' ? ask : {}, lower = (list, all) => [...new Set((Array.isArray(list) ? list : []).map(x => String(x).toLowerCase().trim()).filter(x => all ? all.includes(x) : x && x.length < 61))];
  const out = { looks: lower(a.looks).slice(0, 30), names: small(a.names).slice(0, 80), colors: lower(a.colors, T.COLORS), types: lower(a.types, TYPES), artists: lower(a.artists).slice(0, 10), rarities: lower(a.rarities, RARITIES), sets: lower(a.sets).slice(0, 40) };
  return { ...out, only: lower(a.only, FACETS).filter(k => out[k].length) };          // nothing can be a must if there's nothing to match
}
// How a card is written down for the AI
export const line = (c, tags) => [c.id, c.name, c.set, c.colors.join(' '), c.shows || [c.types.join(' '), c.rarity].filter(Boolean).join(', '), tags].filter(Boolean).join(' | ');

// What a card costs in dollars, from the prices the site shows. Null if nobody has one. The prices function asks the source
// about the ones that are due, 100 at a time.
export async function pricesOf(ids, euro) {
  const prices = {};
  await Promise.all(Array.from({ length: Math.ceil(ids.length / 100) }, async (_, i) => {
    const some = ids.slice(i * 100, i * 100 + 100);
    try {
      const r = await fetch(`${env('SUPABASE_URL')}/functions/v1/prices`, { method: 'POST', headers: { apikey: publishable[0], 'Content-Type': 'application/json' }, body: JSON.stringify({ lang: 'en', ids: some }), signal: AbortSignal.timeout(45000) });
      if (!r.ok) throw new Error('prices: ' + r.status); Object.assign(prices, (await r.json()).prices);
    } catch (e) { console.error(e); Object.assign(prices, await db('read_prices', { p_lang: 'en', p_ids: some })); }          // then the last ones we have
  }));
  return id => { const p = prices[id] && prices[id].of && prices[id].of['']; return p && p.usd > 0 ? p.usd : p && p.eur > 0 ? p.eur * euro : null; };
}

/* ---------- asking ---------- */
// One question to the AI, within the limits (see ai_start in supabase/schema.sql). done turns its answer into ours, and gets
// what's left of the limits. guest: { id, fresh }, for someone without an account (see ai_start_guest there).
export async function ask(user, kind, limits, { system, text, format, effort, out }, done, guest) {
  const hold = most(system + text + JSON.stringify(format), out), start = { p_kind: kind, p_most: hold, p_limits: limits };
  const may = await (guest ? db('ai_start_guest', { ...start, p_guest: guest.id, p_fresh: guest.fresh }) : db('ai_start', { ...start, p_user: user })); if (may.no) return [429, { error: may.no }];
  const over = (usd, ok) => db('ai_done', { p_run: may.run, p_usd: usd, p_ok: ok });
  let reply;
  try { reply = await gpt('responses', { model: MODEL, instructions: system, input: text, text: { format }, reasoning: { effort }, max_output_tokens: out, store: false }); }
  catch (e) {
    // It said no: that's free. No answer at all: it may still have worked on it, so count the most it can cost.
    console.error(e); await over(e.status ? 0 : hold, false);
    if (e.code === 'invalid_prompt') return [502, { error: 'refused' }];
    return [503, { error: [401, 403, 404].includes(e.status) || broke(e) ? 'off' : [429, 503].includes(e.status) ? 'busy' : 'failed' }];          // 403, 404: this key can't use this model
  }
  const said = answer(reply), usd = reply.usage ? cost(reply.usage) : hold; if (!said) { console.error('No answer:', reply.status, reply.incomplete_details); await over(usd, false); return [502, { error: refused(reply) ? 'refused' : 'failed' }]; }
  const result = done(said, may); await over(usd, true);
  return [200, result];
}

// Whose sign-in this is, or null. Supabase says so, not the browser.
export async function whose(req) {
  const token = req.headers.get('authorization'); if (!/^Bearer \S+$/.test(token || '')) return null;
  const r = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { apikey: req.headers.get('apikey'), Authorization: token } });
  return r.ok ? (await r.json()).id || null : null;
}

// Which guest this is: the internet address it comes from, scrambled, so we never keep the address itself. Cloudflare, which all
// requests to Supabase go through, writes it in this header, whatever the browser sends. Null without one, and for someone who
// did send a sign-in: if that's no good anymore, they have to sign in again. One home has millions of the long addresses with
// colons, which all start the same, so only that start counts.
export async function guest(req) {
  const from = (req.headers.get('cf-connecting-ip') || '').trim().toLowerCase(); if (!from || req.headers.has('authorization')) return null;
  const short = from.match(/(?:^|:)(\d+(?:\.\d+){3})$/); if (short) return scramble('guest ' + short[1]);
  const [start, end] = from.split('::').map(s => s ? s.split(':') : []), all = end ? [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end] : start;
  return all.length === 8 && all.every(x => /^[0-9a-f]{1,4}$/.test(x)) ? scramble('guest ' + all.slice(0, 4).map(x => parseInt(x, 16).toString(16)).join(':')) : null;
}

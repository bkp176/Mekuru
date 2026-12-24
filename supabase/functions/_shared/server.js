// What the two functions that use an AI have in common: the database, answering, and GPT.

export const env = name => Deno.env.get(name) || '';
const keys = name => { try { return JSON.parse(env(name)); } catch { return {}; } };
export const publishable = [...Object.values(keys('SUPABASE_PUBLISHABLE_KEYS')), env('SUPABASE_ANON_KEY')].filter(Boolean);
const secret = keys('SUPABASE_SECRET_KEYS').default || env('SUPABASE_SERVICE_ROLE_KEY');

// Runs one of the functions in supabase/schema.sql
export async function db(name, args) {
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(args),
    headers: { apikey: secret, 'Content-Type': 'application/json', ...!secret.startsWith('sb_') && { Authorization: 'Bearer ' + secret } } });
  const text = await r.text(); if (!r.ok) throw new Error(`${name}: ${r.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

// Scrambles a text with our key: always the same way, and nobody without the key can tell what it was
export async function scramble(text) {
  const bytes = s => new TextEncoder().encode(s), key = await crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes(text))), b => b.toString(16).padStart(2, '0')).join('');
}

// Answers requests from a browser. work gives back [status, what to say].
export const serve = work => Deno.serve(async req => {
  const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey, authorization, content-type', 'Access-Control-Max-Age': '86400', 'Content-Type': 'application/json' };
  const say = (status, body) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return say(405, { error: 'Use POST' });
  if (!publishable.includes(req.headers.get('apikey'))) return say(401, { error: 'Send the publishable key in the apikey header' });
  try { return say(...await work(await req.json().catch(() => null) || {}, req)); }
  catch (e) { console.error(e); return say(500, { error: 'failed' }); }
});

/* ---------- GPT ---------- */
export const MODEL = 'gpt-6-luna';
// Dollars for a million tokens, for questions of the length we ask. Batches cost half.
// written and cached: OpenAI remembers a long question for a while. Remembering costs a little more, the same start again far less.
// https://developers.openai.com/api/docs/models/gpt-6-luna
const PRICE = { in: .1, written: .125, cached: .01, out: .5 };
export function cost(u, part = 1) {
  const { cached_tokens: cached = 0, cache_write_tokens: written = 0 } = u.input_tokens_details || {};
  return part * ((u.input_tokens - cached - written) * PRICE.in + written * PRICE.written + cached * PRICE.cached + u.output_tokens * PRICE.out) / 1e6;
}
// The most one question can cost. Text like ours has far fewer tokens than letters.
export const most = (text, out) => (text.length * PRICE.written + out * PRICE.out) / 1e6;
// The key is a secret of the project. Without one, the builder isn't switched on.
export const on = () => !!env('OPENAI_API_KEY');
// Is there no money left, or did it reach a limit that was set at OpenAI? Then trying again won't help.
export const broke = e => /quota|credit|spend_limit|usage_limit/.test(e.code);
// Asks OpenAI something. If it's only busy, once more. Errors have the status and the code it gave. Without those, it never answered.
export async function gpt(path, body, { read = r => r.json(), again = true } = {}) {
  const form = body instanceof FormData;
  const r = await fetch('https://api.openai.com/v1/' + path, { method: body ? 'POST' : 'GET', body: form || !body ? body : JSON.stringify(body), signal: AbortSignal.timeout(70000),
    headers: { Authorization: 'Bearer ' + env('OPENAI_API_KEY'), ...body && !form && { 'Content-Type': 'application/json' } } });
  if (r.ok) return read(r);
  const { error } = await r.json().catch(() => ({})), e = Object.assign(new Error(`OpenAI ${path}: ${r.status} ${error?.message || ''}`), { status: r.status, code: error?.code || '' });
  if (!again || r.status !== 429 && r.status < 500 || broke(e)) throw e;
  await new Promise(done => setTimeout(done, 1500)); return gpt(path, body, { read, again: false });
}
// What it said, in the shape that was asked for. Null if it stopped early or wouldn't answer.
const parts = reply => (reply.output || []).filter(o => o.type === 'message').flatMap(o => o.content);
export const refused = reply => reply.error?.code === 'invalid_prompt' || reply.incomplete_details?.reason === 'content_filter' || parts(reply).some(p => p.type === 'refusal');
export function answer(reply) {
  if (reply.status !== 'completed' || refused(reply)) return null;
  try { return JSON.parse(parts(reply).filter(p => p.type === 'output_text').map(p => p.text).join('')); } catch { return null; }
}
const list = (items, description) => ({ type: 'array', items, description });
export const shape = properties => ({ type: 'json_schema', name: 'answer', strict: true, schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false } });
export const words = description => list({ type: 'string' }, description), choices = (all, description) => list({ type: 'string', enum: all }, description), lists = description => list(list({ type: 'string' }), description);

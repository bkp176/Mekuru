// What the two functions that use an AI have in common: the database, answering, and Claude.
import Anthropic from 'npm:@anthropic-ai/sdk@1.25.0';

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

/* ---------- Claude ---------- */
export const MODEL = 'claude-haiku-5-5';
// Dollars for a million tokens, in and out, for questions of up to 100,000 tokens. Ours are far shorter. Batches cost half.
// https://platform.claude.com/docs/en/about-claude/pricing
const PRICE = { in: .1, out: .5 };
export const cost = (u, part = 1) => part * (((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * .1) * PRICE.in + (u.output_tokens || 0) * PRICE.out) / 1e6;
// The most one question can cost: a letter is never more than one token.
export const most = (text, out) => (text.length * PRICE.in + out * PRICE.out) / 1e6;
// The key is a secret of the project. Without one, the builder isn't switched on.
export const claude = () => env('ANTHROPIC_API_KEY') ? new Anthropic({ apiKey: env('ANTHROPIC_API_KEY'), timeout: 70000, maxRetries: 1 }) : null;
// What it said, in the shape that was asked for. Null if it stopped early or wouldn't answer.
export function answer(message) {
  if (message.stop_reason !== 'end_turn') return null;
  const text = message.content.filter(b => b.type === 'text').map(b => b.text).join('');
  try { return JSON.parse(text); } catch { return null; }
}
const list = (items, description) => ({ type: 'array', items, description });
export const shape = properties => ({ type: 'json_schema', schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false } });
export const words = description => list({ type: 'string' }, description), choices = (all, description) => list({ type: 'string', enum: all }, description), lists = description => list(list({ type: 'string' }), description);

// Has an AI look at every card picture once and write down what's on it, so the binder builder can find "a sleeping
// Pokémon". Call it with the publishable key in the apikey header and {}. The database does that every 10 minutes for as
// long as there's something left (supabase/schedule.sql). Someone else doing it only gets the same work done sooner: every
// picture is looked at twice at most, and all of it together never costs more than MOST dollars.
// Each time it does the next step: get the list of cards, collect what the AI has finished, and send it more pictures.
// Most of them go in batches, which cost half but can take a day. The ones people want most are asked about right away.
import { answer, choices, cost, db, gpt, MODEL, on, serve, shape } from '../_shared/server.js';
import '../../../js/theme.js';

const LIST = 'https://raw.githubusercontent.com/bkp176/Mekuru/main/supabase/facts/cards.json', MOST = 3, EACH = 1000, AT_ONCE = 20, GUESS = .00013;          // GUESS: the most one picture can cost in a batch
const LOOK = `Describe the illustration on this Pokémon card for a search index. One plain sentence, up to 30 words: who is in it, what they're doing, where they are, the time of day or weather, and the mood, using everyday words people would search for. Only say what you can see. Ignore the text, the frame and the game symbols. If there's no scene behind it, say "plain background".`;
const SHAPE = shape({ shows: { type: 'string' }, colors: choices(globalThis.THEME.COLORS, 'The main colors of the illustration, not of the frame. The most common one first, 1 to 4 of them.') });

// The first ones: every illustration rare, then these Pokémon, newest sets first. NOW of them each time, SIDE at once.
const FIRST = 1500, NOW = 300, SIDE = 50, FAMOUS = new Set(('pikachu raichu eevee vaporeon jolteon flareon espeon umbreon leafeon glaceon sylveon charmander charmeleon charizard bulbasaur ivysaur venusaur squirtle wartortle blastoise '
  + 'mew mewtwo gastly haunter gengar munchlax snorlax dratini dragonair dragonite rayquaza lugia magikarp gyarados riolu lucario ralts gardevoir froakie greninja mimikyu lapras jigglypuff psyduck togepi cubone ditto growlithe arcanine vulpix ninetales articuno zapdos moltres').split(' '));
function best(rows) {
  const seen = rows.filter(c => c.picture), art = seen.filter(c => /illustration rare/i.test(c.rarity)), known = seen.filter(c => !/illustration rare/i.test(c.rarity) && c.key.split(' ').some(w => FAMOUS.has(w)));
  return [...art, ...known].slice(0, FIRST).map(c => c.card_id);
}

// The list from GitHub, 3,000 cards at a time. A new list there is read the next day.
let read = 0, first = [];
async function cards() {
  const r = await fetch(LIST); if (!r.ok) throw new Error('No list: ' + r.status);
  const { sets, artists, cards } = await r.json(), rows = cards.map(([card_id, name, key, set_id, rarity, kind, types, artist, folder, pictured]) => ({ card_id, name, key, set_id, set_name: sets[set_id], rarity, kind, types: types ? types.split('/') : [], artist: artists[artist],
    picture: folder ? `https://assets.tcgdex.net/en/${folder}/${set_id}/${card_id.slice(set_id.length + 1)}/low.webp` : null, pictured: !!pictured }));
  for (let i = 0; i < rows.length; i += 3000) await db('facts_put', { p_rows: rows.slice(i, i + 3000) });
  read = Date.now(); first = best(rows); return rows.length;
}

const question = c => ({ model: MODEL, max_output_tokens: 400, reasoning: { effort: 'none' }, text: { format: SHAPE }, store: false,
  input: [{ role: 'user', content: [{ type: 'input_image', image_url: c.picture, detail: 'low' }, { type: 'input_text', text: `${LOOK}\nThe card is called ${JSON.stringify(c.name)}.` }] }] });
// What it saw on one card, or null
function seen(id, reply) {
  const a = answer(reply); if (!a || !a.shows) return null;
  return { id, shows: a.shows.replace(/\s+/g, ' ').trim(), colors: [...new Set((a.colors || []).map(c => c.toLowerCase()))].filter(c => globalThis.THEME.COLORS.includes(c)).slice(0, 4) };
}
// Asks about some of the first ones right away, SIDE at once, for up to a minute. If none of those could be asked, that
// isn't a try, and it stops. A picture the AI can't open, or takes too long for, is one.
async function look() {
  const until = Date.now() + 6e4; let looked = 0;
  for (let i = 0; i < NOW && Date.now() < until; i += SIDE) {
    const job = crypto.randomUUID(), some = await db('facts_take', { p_job: job, p_limit: SIDE, p_ids: first }), rows = []; let usd = 0, asked = 0, bad = null; if (!some.length) break;
    await Promise.all(some.map(async c => { try { const reply = await gpt('responses', question(c)); asked++; usd += cost(reply.usage); const s = seen(c.id, reply); if (s) rows.push(s); } catch (e) { bad = e; if (e.status === 400 || e.name === 'TimeoutError') asked++; } }));
    await db('facts_save', { p_batch: 'sending ' + job, p_rows: rows, p_usd: asked ? usd : null }); looked += rows.length;
    if (bad) console.error('Pictures that failed:', some.length - rows.length, 'of', some.length, bad); if (!asked) break;
  }
  return looked;
}

// Batches cost half and are done within a day, most of them sooner. What they say is in a file with an answer on every line.
async function collect(id) {
  const batch = await gpt('batches/' + id); if (['validating', 'in_progress', 'finalizing', 'cancelling'].includes(batch.status)) return null;
  if (batch.status === 'failed') { console.error('Batch turned away:', JSON.stringify(batch.errors)); await notAsked(id); return 0; }
  if (batch.request_counts?.failed) console.error('Pictures that failed:', batch.request_counts.failed, 'of', batch.request_counts.total, 'in', batch.error_file_id);
  const lines = batch.output_file_id ? (await gpt(`files/${batch.output_file_id}/content`, null, { read: r => r.text() })).split('\n').filter(Boolean) : [], rows = []; let usd = 0;
  for (const line of lines) {
    const { custom_id, response } = JSON.parse(line); if (response?.status_code !== 200) continue;
    usd += cost(response.body.usage, .5); const s = seen(custom_id, response.body); if (s) rows.push(s);
  }
  await db('facts_save', { p_batch: id, p_rows: rows, p_usd: usd }); return rows.length;
}
// The AI never got to see these, so it doesn't count as a try
const notAsked = batch => db('facts_save', { p_batch: batch, p_rows: [], p_usd: null });
async function send() {
  const job = crypto.randomUUID(), some = await db('facts_take', { p_job: job, p_limit: EACH }); if (!some.length) return 0;
  const lines = some.map(c => JSON.stringify({ custom_id: c.id, method: 'POST', url: '/v1/responses', body: question(c) }));
  const form = new FormData(); form.append('purpose', 'batch'); form.append('file', new Blob([lines.join('\n')], { type: 'application/jsonl' }), 'pictures.jsonl');
  let batch;
  try { batch = await gpt('batches', { input_file_id: (await gpt('files', form)).id, endpoint: '/v1/responses', completion_window: '24h' }); }
  catch (e) { await notAsked('sending ' + job); throw e; }
  await db('facts_sent', { p_job: job, p_batch: batch.id }); return some.length;
}

serve(async () => {
  if (!on()) return [503, { error: 'off' }];
  let state = await db('facts_state', {}), listed = 0, got = 0, sent = 0, looked = 0, finished = 0;
  if (!state.cards || Date.now() - read > 864e5) { listed = await cards(); state = await db('facts_state', {}); }
  // Three finished batches each time, and four new ones, as long as there's money left for the ones that are on their way
  // too. Asking right away costs twice as much.
  for (const id of state.batches) { if (finished === 3) break; const n = await collect(id); if (n !== null) { got += n; finished++; } }
  if (finished) state = await db('facts_state', {});
  let open = state.batches.length, held = state.open * GUESS;
  if (state.left && state.usd + held + NOW * GUESS * 2 <= MOST) { looked = await look(); held += looked * GUESS * 2; }
  for (let i = 0; i < 4 && state.left > looked + sent && open < AT_ONCE && state.usd + held + EACH * GUESS <= MOST; i++) { const n = await send(); if (!n) break; sent += n; open++; held += EACH * GUESS; }
  const { cards: all, done, left, usd } = await db('facts_state', {});
  return [200, { cards: all, done, left, usd, listed, looked, got, sent }];
});

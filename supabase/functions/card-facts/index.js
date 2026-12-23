// Has an AI look at every card picture once and write down what's on it, so the binder builder can find "a sleeping
// Pokémon". Call it with the publishable key in the apikey header and {}. The database does that every 10 minutes for as
// long as there's something left (supabase/schedule.sql). Someone else doing it only gets the same work done sooner: every
// picture is looked at twice at most, and all of it together never costs more than MOST dollars.
// Each time it does the next step: get the list of cards, collect what the AI has finished, and send it more pictures.
import { answer, choices, cost, db, gpt, MODEL, on, serve, shape } from '../_shared/server.js';
import '../../../js/theme.js';

const LIST = 'https://raw.githubusercontent.com/bkp176/Mekuru/main/supabase/facts/cards.json', MOST = 3, EACH = 1000, AT_ONCE = 5, GUESS = .00013;          // GUESS: the most one picture can cost
const LOOK = `Describe the illustration on this Pokémon card for a search index. One plain sentence, up to 30 words: who is in it, what they're doing, where they are, the time of day or weather, and the mood, using everyday words people would search for. Only say what you can see. Ignore the text, the frame and the game symbols. If there's no scene behind it, say "plain background".`;
const SHAPE = shape({ shows: { type: 'string' }, colors: choices(globalThis.THEME.COLORS, 'The main colors of the illustration, not of the frame. The most common one first, 1 to 4 of them.') });

// The list from GitHub, 3,000 cards at a time. A new list there is read the next day.
let read = 0;
async function cards() {
  const r = await fetch(LIST); if (!r.ok) throw new Error('No list: ' + r.status);
  const { sets, artists, cards } = await r.json(), rows = cards.map(([card_id, name, key, set_id, rarity, kind, types, artist, folder, pictured]) => ({ card_id, name, key, set_id, set_name: sets[set_id], rarity, kind, types: types ? types.split('/') : [], artist: artists[artist],
    picture: folder ? `https://assets.tcgdex.net/en/${folder}/${set_id}/${card_id.slice(set_id.length + 1)}/low.webp` : null, pictured: !!pictured }));
  for (let i = 0; i < rows.length; i += 3000) await db('facts_put', { p_rows: rows.slice(i, i + 3000) });
  read = Date.now(); return rows.length;
}

// Batches cost half and are done within a day, most of them sooner. What they say is in a file with an answer on every line.
async function collect(id) {
  const batch = await gpt('batches/' + id); if (['validating', 'in_progress', 'finalizing', 'cancelling'].includes(batch.status)) return 0;
  if (batch.status === 'failed') { console.error('Batch turned away:', JSON.stringify(batch.errors)); await notAsked(id); return 0; }
  if (batch.request_counts?.failed) console.error('Pictures that failed:', batch.request_counts.failed, 'of', batch.request_counts.total, 'in', batch.error_file_id);
  const lines = batch.output_file_id ? (await gpt(`files/${batch.output_file_id}/content`, null, { read: r => r.text() })).split('\n').filter(Boolean) : [], rows = []; let usd = 0;
  for (const line of lines) {
    const { custom_id, response } = JSON.parse(line); if (response?.status_code !== 200) continue;
    const a = answer(response.body); usd += cost(response.body.usage, .5);
    if (a && a.shows) rows.push({ id: custom_id, shows: a.shows.replace(/\s+/g, ' ').trim(), colors: [...new Set((a.colors || []).map(c => c.toLowerCase()))].filter(c => globalThis.THEME.COLORS.includes(c)).slice(0, 4) });
  }
  await db('facts_save', { p_batch: id, p_rows: rows, p_usd: usd }); return rows.length;
}
// The AI never got to see these, so it doesn't count as a try
const notAsked = batch => db('facts_save', { p_batch: batch, p_rows: [], p_usd: null });
async function send() {
  const job = crypto.randomUUID(), some = await db('facts_take', { p_job: job, p_limit: EACH }); if (!some.length) return 0;
  const lines = some.map(c => JSON.stringify({ custom_id: c.id, method: 'POST', url: '/v1/responses', body: { model: MODEL, max_output_tokens: 400, reasoning: { effort: 'none' }, text: { format: SHAPE }, store: false,
    input: [{ role: 'user', content: [{ type: 'input_image', image_url: c.picture, detail: 'low' }, { type: 'input_text', text: `${LOOK}\nThe card is called ${JSON.stringify(c.name)}.` }] }] } }));
  const form = new FormData(); form.append('purpose', 'batch'); form.append('file', new Blob([lines.join('\n')], { type: 'application/jsonl' }), 'pictures.jsonl');
  let batch;
  try { batch = await gpt('batches', { input_file_id: (await gpt('files', form)).id, endpoint: '/v1/responses', completion_window: '24h' }); }
  catch (e) { await notAsked('sending ' + job); throw e; }
  await db('facts_sent', { p_job: job, p_batch: batch.id }); return some.length;
}

serve(async () => {
  if (!on()) return [503, { error: 'off' }];
  let state = await db('facts_state', {}), listed = 0, got = 0, sent = 0;
  if (!state.cards || Date.now() - read > 864e5) { listed = await cards(); state = await db('facts_state', {}); }
  for (const id of state.batches.slice(0, 3)) got += await collect(id);
  // Two new batches each time, as long as there's money left for the ones that are on their way too
  let open = state.batches.length, held = (state.open + EACH) * GUESS;
  for (let i = 0; i < 2 && state.left > sent && open < AT_ONCE && state.usd + held <= MOST; i++) { sent += await send(); open++; held += EACH * GUESS; }
  const { cards: all, done, left, usd } = await db('facts_state', {});
  return [200, { cards: all, done, left, usd, listed, got, sent }];
});

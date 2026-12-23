// Has an AI look at every card picture once and write down what's on it, so the binder builder can find "a sleeping
// Pokémon". Call it with the publishable key in the apikey header and {}. The database does that every 10 minutes for as
// long as there's something left (supabase/schedule.sql). Someone else doing it only gets the same work done sooner: every
// picture is looked at twice at most, and all of it together never costs more than MOST dollars.
// Each time it does the next step: get the list of cards, collect what the AI has finished, and send it more pictures.
import { answer, choices, claude, cost, db, MODEL, serve, shape } from '../_shared/server.js';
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

// Batches cost half and are done within a day, most of them within an hour.
async function collect(ai, id) {
  const batch = await ai.messages.batches.retrieve(id); if (batch.processing_status !== 'ended') return 0;
  const rows = []; let usd = 0;
  for await (const { custom_id, result } of await ai.messages.batches.results(id)) {
    if (result.type !== 'succeeded') continue;
    const a = answer(result.message); usd += cost(result.message.usage, .5);
    if (a && a.shows) rows.push({ id: ids(custom_id), shows: a.shows.replace(/\s+/g, ' ').trim(), colors: [...new Set((a.colors || []).map(c => c.toLowerCase()))].filter(c => globalThis.THEME.COLORS.includes(c)).slice(0, 4) });
  }
  await db('facts_save', { p_batch: id, p_rows: rows, p_usd: usd }); return rows.length;
}
// A batch only takes letters, numbers, - and _ in its IDs, up to 64. Card IDs have dots and more.
const code = id => [...new TextEncoder().encode(id)].map(b => /[a-zA-Z0-9-]/.test(String.fromCharCode(b)) ? String.fromCharCode(b) : '_' + b.toString(16).padStart(2, '0')).join('');
const ids = text => decodeURIComponent(text.replace(/_([0-9a-f]{2})/g, '%$1'));
async function send(ai) {
  const job = crypto.randomUUID(), some = await db('facts_take', { p_job: job, p_limit: EACH }); if (!some.length) return 0;
  const { id } = await ai.messages.batches.create({ requests: some.map(c => ({ custom_id: code(c.id), params: { model: MODEL, max_tokens: 400, thinking: { type: 'disabled' }, output_config: { effort: 'low', format: SHAPE },
    messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'url', url: c.picture } }, { type: 'text', text: `${LOOK}\nThe card is called ${JSON.stringify(c.name)}.` }] }] } })) });
  await db('facts_sent', { p_job: job, p_batch: id }); return some.length;
}

serve(async () => {
  const ai = claude(); if (!ai) return [503, { error: 'off' }];
  let state = await db('facts_state', {}), listed = 0, got = 0, sent = 0;
  if (!state.cards || Date.now() - read > 864e5) { listed = await cards(); state = await db('facts_state', {}); }
  for (const id of state.batches.slice(0, 3)) got += await collect(ai, id);
  // Two new batches each time, as long as there's money left for the ones that are on their way too
  let open = state.batches.length, held = (state.open + EACH) * GUESS;
  for (let i = 0; i < 2 && state.left > sent && open < AT_ONCE && state.usd + held <= MOST; i++) { sent += await send(ai); open++; held += EACH * GUESS; }
  const { cards: all, done, left, usd } = await db('facts_state', {});
  return [200, { cards: all, done, left, usd, listed, got, sent }];
});

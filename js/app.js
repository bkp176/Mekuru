(() => {
const S = STORE, sb = S.sb, $ = s => document.querySelector(s);
const main = $('#main'), sheet = $('#sheet'), toastBox = $('#toast');
// Every cover color is a material. Only the color is saved with a binder. The pictures are in textures/, named in styles.css.
const COVERS = [['#7a2e5d', 'silk', 'Plum'], ['#2b4c9b', 'denim', 'Cobalt'], ['#1f6b4f', 'leather', 'Forest'], ['#a63a24', 'linen', 'Brick'], ['#0f6674', 'waves', 'Teal'], ['#855600', 'corduroy', 'Ochre'], ['#3a424b', 'nylon', 'Graphite']];
const material = color => (COVERS.find(c => c[0] === color) || [])[1] || 'plain';
const GRADERS = ['PSA', 'BGS', 'CGC', 'SGC'];
const wide = matchMedia('(min-width:900px)'), coarse = matchMedia('(pointer:coarse)'), calm = matchMedia('(prefers-reduced-motion:reduce)');

const mem = { get: (k, d = '') => { try { return localStorage.getItem('mekuru.' + k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('mekuru.' + k, v); } catch {} } };
const JAPANESE = !!CONFIG.japanese;        // off: everything is in English, whatever this browser used last
const ui = { lang: JAPANESE && mem.get('lang') === 'ja' ? 'ja' : 'en', binder: mem.get('binder', ''), moving: null, slot: null, waiting: null, marking: null, query: '', rarity: undefined, ready: false, after: '' };          // after: where they go once they've signed in

/* ---------- tiny helpers ---------- */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [a, b] of Object.entries(v)) el.style.setProperty(a, b);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter(x => x != null && x !== false));
  return el;
}
function icon(d) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', d); s.append(p); return s;
}
const I = { binder: 'M5 3h14v18H5zM9 3v18', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', sets: 'M4 6h2M4 12h2M4 18h2M10 6h10M10 12h10M10 18h10', user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c1-4 4-6 8-6s7 2 8 6', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18', down: 'M6 9l6 6 6-6', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.500 2', check: 'M5 12.500l4.500 4.500L19 7.500', mail: 'M3.500 6h17v12.500h-17zM4 6.500l8 6.500 8-6.500', key: 'M8 11.500a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM11 12.500l8.500-8.500M16 7.500l3 3', out: 'M13.500 4H5v16h8.500M10 12h11M17 8l4 4-4 4', lock: 'M6 11h12v9.500H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', devices: 'M12.500 16.500H3.500v-11h14v3M2 19.500h9M15 11h6.500v9.500H15z', link: 'M10 14.500a4 4 0 0 0 5.700 0l3.600-3.600a4 4 0 0 0-5.700-5.700l-1.100 1.100M14 9.500a4 4 0 0 0-5.700 0l-3.600 3.600a4 4 0 0 0 5.700 5.700l1.100-1.100' };
let toastTimer;
// Each button is [label, what it does, true if it's the main one].
function toast(text, ...buttons) {
  clearTimeout(toastTimer);
  const close = () => toastBox.replaceChildren();
  toastBox.replaceChildren(h('div', {}, h('span', {}, text), buttons.map(([label, fn, main]) => h('button', { class: main ? 'btn' : null, onclick: () => { close(); fn(); } }, label))));
  toastBox.dataset.at = location.hash;
  // The top layer hides everything outside an open dialog, so put the message in there.
  (sheet.open ? sheet : document.body).append(toastBox);
  toastTimer = setTimeout(close, [4000, 6000, 15000][buttons.length]);
}
// "Fill the next one" only makes sense on the page it came up on.
const dropOffer = () => { if ($('#toast .btn')) toastBox.replaceChildren(); };
const WHY = {
  invalid_credentials: 'That email and password don’t match.', email_not_confirmed: 'Open the link in the email we sent you first. Then you can sign in.',
  same_password: 'That’s already your password. Choose a different one.', over_email_send_rate_limit: 'Too many emails were sent just now. Wait an hour, then try again.',
  over_request_rate_limit: 'Too many tries just now. Wait a few minutes, then try again.', email_address_not_authorized: 'This site can’t send an email to that address yet.',
  reauthentication_needed: 'You signed in a while ago. Sign out, use “Forgot password”, and choose a new one there.', current_password_required: 'Sign out, use “Forgot password”, and choose a new one there.',
  manual_linking_disabled: 'Connecting isn’t switched on for this site yet.', single_identity_not_deletable: 'That’s your only way in, so it can’t be disconnected.'
};
const plain = e => WHY[e && e.code] || (/fetch|network|load failed/i.test(e && e.message || '') ? 'Can’t reach the server. Check your connection and try again.' : (e && e.message) || 'That didn’t work. Try again.');
S.onError = e => { toast('Not saved. ' + plain(e)); render(); };
const quiet = p => p && p.catch(() => {});       // store.js has already reported it
const usd = n => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const eur = n => n.toLocaleString('en-US', { style: 'currency', currency: 'EUR' });
const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;
const listed = (words, and = 'and') => words.length > 1 ? `${words.slice(0, -1).join(', ')} ${and} ${words.at(-1)}` : words[0] || '';
const wait = ms => new Promise(done => setTimeout(done, ms));

function dialog(title, ...body) {
  sheet.replaceChildren(h('div', { class: 'dlg' }, h('div', { class: 'dlg-head' }, h('h2', { id: 'dlg-t' }, title), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => sheet.close() }, icon(I.close))), ...body));
  sheet.setAttribute('aria-labelledby', 'dlg-t');
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
sheet.addEventListener('close', () => { if (sheet.open) return; repaint = null; document.body.append(toastBox); sheet.replaceChildren(); });      // open: another window took its place already
// A button that's busy says so and can't be pressed twice. This gives back how to undo that.
function working(btn, text) {
  const was = [...btn.childNodes], held = document.activeElement === btn; btn.disabled = true; if (text) btn.replaceChildren(text);
  return () => { btn.disabled = false; btn.replaceChildren(...was); if (held && document.activeElement === document.body) btn.focus(); };
}
function confirmBox(title, text, label, fn, safe, doing) {
  dialog(title, h('p', {}, text), h('div', { class: 'actions' }, h('button', { class: 'btn' + (safe ? '' : ' bad solid'), onclick: async e => { working(e.currentTarget, doing); await fn(); if (sheet.open) sheet.close(); } }, label), h('button', { class: 'btn quiet', onclick: () => sheet.close() }, 'Cancel')));
}

/* ---------- cards ---------- */
// Cards without a picture get a blank card with their name, number and set on it. Every card from one set shares a color.
const TINTS = ['#dba58d', '#dcc07a', '#afc286', '#8fbcae', '#98b3d2', '#b3a8cd', '#d3a1b8', '#c4b79f'];
const tint = id => TINTS[[...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % TINTS.length];
const onBlank = c => ({ name: label(c), no: (API.printed(c) || c.number).replace(/\/\d+$/, ''), set: setName(c) });
// now: load it right away, even if it isn't on screen yet
function face(c, quality = 'low', now) {
  const { name, no, set } = onBlank(c);
  const blank = () => h('div', { class: 'face noimg', style: { '--tint': tint(byHand(c) ? c.set_name : c.set_id), '--len': no.length || 1 } }, h('div', {}, h('b', {}, name), h('i', {}, no), h('span', {}, set)));
  const links = API.pictures(c, quality);
  if (!links.length) {
    const el = blank();
    // There may be a picture in the card lists, or a card to borrow one from. They may not be here yet.
    if (!byHand(c) && !CARDS.ready(c.lang)) CARDS.load(c.lang).then(() => el.replaceWith(face(c, quality, now)), () => {});
    return el;
  }
  // Until the picture is here it's a soft blank card, or the small picture if the big one is on its way.
  const small = quality === 'high' && API.pictures(c, 'low')[0];
  const img = h('img', { class: 'face wait', style: small && { '--small': `url(${JSON.stringify(small)})`, animation: 'none' }, alt: '', loading: now || quality === 'high' ? null : 'lazy', decoding: now ? 'sync' : null, draggable: 'false' });
  const next = () => { const src = links.shift(); if (!src) return img.replaceWith(blank()); img.src = src; if (img.complete) ready(); };
  const ready = () => { if (img.naturalWidth && !API.isStandIn(img)) img.classList.remove('wait'); };
  img.addEventListener('error', next);
  img.addEventListener('load', () => { if (API.isStandIn(img)) next(); else ready(); });
  next(); return img;
}
// Search results and sets are drawn again a lot. The pictures that were there stay, so nothing flickers.
let faces = new Map(), oldFaces = new Map();
const keptFace = c => { const k = versionKey(c), el = oldFaces.get(k) || h('span', { class: 'kept' }, face(c)); faces.set(k, el); return el; };
// Draws a part of the page again, with whatever make() gives back. You stay where you were, with a keyboard too.
function refill(box, make) {
  const all = () => [...box.querySelectorAll('button,a,select,input')], at = all().indexOf(document.activeElement), y = scrollY;
  oldFaces = faces; faces = new Map(); box.replaceChildren(...make().filter(Boolean));
  const el = at >= 0 && !box.contains(document.activeElement) && all()[at]; if (el) el.focus({ preventScroll: true });
  if (scrollY !== y) scrollTo(0, y);
}
const byHand = c => c.set_id === 'manual';
// Japanese cards go by their English name here, with the Japanese one under it.
const label = c => c.lang === 'ja' ? (CARDS.get('ja', c.card_id) || {}).en || API.englishHint(c.name) || c.name : c.name;
const original = c => c.lang === 'ja' && label(c) !== c.name && c.name;
const setName = c => c.lang === 'ja' && (API.setOf('ja', c.set_id) || {}).name || c.set_name;
// As it's printed on the card: 4/102, R/RGB, 095/069 or 012/SV-P. English promos have no total on them.
function numberOf(c) {
  const own = API.printed(c); if (own) return own;
  if (c.lang === 'ja' && /^[a-z]+-P$/i.test(c.set_id)) return c.number && `${c.number}/${c.set_id}`;
  return c.number + (c.set_total && /^\d+$/.test(c.number) && !/Promos$/.test(c.set_name) ? '/' + String(c.set_total).padStart(c.number.length, '0') : '');
}
const where = c => [numberOf(c), setName(c)].filter(Boolean).join(', ');
// Which version it is: { key, name, shiny } (see js/versions.js)
function versionOf(c) { const key = VERSIONS.clean(c.finish); return !byHand(c) && CARDS.versions(c).find(v => v.key === key) || { key, name: VERSIONS.name(key), shiny: !!key }; }
const about = c => label(c) + ', ' + where(c) + (!c.missing && copies(c) > 1 ? `, ${copies(c)} copies` : '') + (VERSIONS.tag(c.finish) ? ', ' + VERSIONS.words(VERSIONS.clean(c.finish)) : '') + (c.missing ? ', still needed' : '');
// The card whose picture this one borrows, if it does. Only some English reprints do.
const borrowed = c => !byHand(c) && !API.hasPicture(c) && CARDS.twin(c);
const has = cards => cards.filter(c => !c.missing);
const copies = c => c.quantity > 1 ? c.quantity : 1;

/* ---------- prices ---------- */
// How prices look. Adding them up, and asking for new ones, is in js/prices.js. ≈ marks what was turned from euros into dollars.
const HOUR = 36e5, money = w => (w.about ? '≈\u00a0' : '') + usd(w.usd);
// "3 hours ago"
function ago(at) {
  const min = Math.max(0, (Date.now() - Date.parse(at)) / 6e4), [n, unit] = min < 90 ? [min, 'minute'] : min < 2880 ? [min / 60, 'hour'] : [min / 1440, 'day'];
  return min < 1 ? 'just now' : `${plural(Math.round(n), unit)} ago`;
}
// "Up $1.20 (4%) in 7 days". Nothing for a card that has no price from back then.
function changes(cards) {
  return [7, 30].map(days => {
    const c = PRICES.change(cards, days); if (!c) return null;
    const part = Math.abs(c.part * 100), same = part < .05, by = `${usd(Math.abs(c.usd))} (${part.toLocaleString('en-US', { maximumFractionDigits: part < 10 ? 1 : 0 })}%)`;
    return h('p', { class: 'small ' + (same ? 'soft' : c.usd > 0 ? 'up' : 'down') }, same ? `The same as ${days} days ago` : `${c.usd > 0 ? 'Up' : 'Down'} ${by} in ${days} days`);
  }).filter(Boolean);
}
// A price, the shop it's from, how old it is, how it changed, and where to see what's for sale this minute
function priceBox(c) {
  const w = PRICES.worth(c), key = VERSIONS.clean(c.finish), soft = text => h('p', { class: 'soft small' }, text), none = text => h('p', {}, h('b', {}, text));
  return h('div', { class: 'prices' }, w.usd != null && h('p', { class: 'price' }, money(w), h('span', { class: 'soft' }, 'USD' + (w.at ? `, updated ${ago(w.at)}` : ''))),
    w.own ? soft('Your own price') : w.graded ? [none('Graded price not available'), soft('Market prices are for ungraded cards, so this one isn’t counted.')]
      : w.usd != null ? [soft(`${w.shop} price${w.about ? ` of ${eur(w.eur)}` : ''} via ${PRICES.source}, ungraded${key ? ', ' + VERSIONS.words(key) : ''}`), changes([{ ...c, quantity: 1, missing: false }])]
      : none(PRICES.waiting([c]) ? 'Checking the price…' : byHand(c) || PRICES.of(c) ? 'No price' : 'Couldn’t check the price'),
    shops(c));
}
const priceText = c => { const w = PRICES.worth(c); return w.usd != null ? money(w) : PRICES.waiting([c]) ? 'Checking…' : 'No price'; };
function shops(c) {
  const { tp } = PRICES.one(c), hand = byHand(c), search = API.priceCharting(c, label(c)), words = [label(c), numberOf(c), c.lang === 'ja' ? 'Japanese' : setName(c), VERSIONS.tag(c.finish), c.grader, c.grade].filter(Boolean).join(' ');
  const links = [!hand && tp && ['TCGplayer', `https://www.tcgplayer.com/product/${tp}`], search && ['PriceCharting', `https://www.pricecharting.com/search-products?${new URLSearchParams({ type: 'prices', q: search })}`], !hand && ['eBay sales', `https://www.ebay.com/sch/i.html?${new URLSearchParams({ _nkw: words, LH_Sold: 1, LH_Complete: 1 })}`]].filter(Boolean);
  return links.length > 0 && h('p', { class: 'shops small' }, h('span', { class: 'soft' }, 'Right now on'), links.map(([name, href]) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, name)));
}
// "3 cards aren't counted: 2 without a price, 1 graded"
function leftOut({ none, graded }) {
  const plainly = none - graded, are = none === 1 ? 'isn’t' : 'aren’t'; if (!none) return '';
  return graded && plainly ? `${plural(none, 'card')} ${are} counted: ${plainly.toLocaleString()} without a price, ${graded.toLocaleString()} graded` : `${none.toLocaleString()} ${graded ? 'graded ' : ''}card${none === 1 ? '' : 's'}${graded ? '' : ' without a price'} ${are} counted`;
}
// What the cards in a binder are worth, and about what the rest of them would cost. theirs: someone shared this binder.
// all: also say what everything in it goes for together.
function valueBox(cards, theirs, all) {
  const whole = all && PRICES.sum(cards.map(c => ({ ...c, missing: false }))), own = PRICES.owned(cards), rest = PRICES.toFinish(cards), at = own.at > rest.at ? own.at : rest.at, need = rest.counted + rest.none, late = PRICES.waiting(cards), change = changes(cards);
  if (!cards.length) return [];
  const tile = (name, sum, ...more) => h('div', {}, h('dt', {}, name), h('dd', {}, sum.counted ? money(sum) : late ? 'Checking…' : 'No price'), h('dd', { class: 'soft small' }, more, sum.none > 0 && !late && h('p', {}, leftOut(sum))));
  return [h('h2', {}, 'Value', h('span', {}, late ? 'Updating prices…' : at ? `Updated ${ago(at)}` : '')),
    h('dl', {}, whole && own.counted + own.none > 0 && need > 0 && tile('Whole binder', whole), own.counted + own.none > 0 && tile(theirs ? 'The cards in it' : 'Your cards', own, change), need > 0 && tile('To finish it', rest, h('p', {}, `An estimate for the ${need === 1 ? 'one card' : plural(need, 'card')} ${theirs ? 'still needed' : 'you still need'}`))),
    h('p', { class: 'soft small' }, `In US dollars, for ungraded cards. ${PRICES.shops} prices via ${PRICES.source}${own.about || rest.about ? ', and ≈ is turned from euros into dollars' : ''}.${S.user && !theirs && own.counted && !change.length ? ' Changes over 7 and 30 days show up once there’s a week of prices.' : ''}`)];
}
let painting = 0, repaint = null, paintPages = null;       // repaint: draws the prices in the open card window again. paintPages: those next to the open pages
const paintSoon = () => { painting ||= setTimeout(() => { painting = 0; paintStats(); if (repaint) repaint(); }, 300); };
PRICES.onChange = paintSoon;
// Every card in their binders, the ones they still need too, starting with the binder they used last.
const refreshPrices = () => PRICES.want([...S.cards].sort((a, b) => (b.binder_id === ui.binder) - (a.binder_id === ui.binder)));

/* ---------- putting cards in ---------- */
const ownKey = c => c.lang + ':' + c.card_id;
// The binder new cards go into: the last one used. Null when there are no binders at all.
const activeBinder = () => S.binders.find(b => b.id === ui.binder) || S.binders[0] || null;
function useBinder(id) { if (ui.binder === id) return; ui.binder = id; mem.set('binder', id); ui.moving = ui.slot = null; }
// The page each binder was last open on, kept in this browser. keepPage(id) forgets it.
const lastPages = (() => { try { return JSON.parse(mem.get('pages', '{}')); } catch { return {}; } })();
const pageAt = id => lastPages[id] || 0;
function keepPage(id, page) { lastPages[id] = page; mem.set('pages', JSON.stringify(lastPages)); }
const perPage = size => size.cols * size.rows;
const sizeText = size => `${size.cols}×${size.rows}`;
const pageOf = (b, position) => Math.floor(position / perPage(S.size(b)));

const versionKey = GROUPS.keyOf, owned = S.owned;
// Puts cards into a binder, and asks what they're worth. See S.put in js/store.js for which pockets they go to.
function put(b, briefs, slot, stack) {
  const { all, filled, saved, undo } = S.put(b.id, briefs, slot, stack); quiet(saved); PRICES.want(all);
  return { all, filled, undo: () => quiet(undo()) };
}
// Puts cards into the binder in use, and says so. skipped: how many of the selected ones they had already.
function addCards(briefs, { stack, skipped } = {}) {
  const b = activeBinder(), slot = ui.slot, one = briefs.length === 1, from = location.hash, had = one && owned().get(versionKey(briefs[0])); ui.slot = null;
  if (!b) { ui.waiting = briefs; location.hash = '#/new'; return; }      // make a binder first, then these go in
  if (route().name === 'search') remember();
  const { all, filled, undo } = put(b, briefs, slot, stack), at = all.map(c => pageOf(b, c.position)), first = Math.min(...at), last = Math.max(...at), takeBack = ['Undo', () => { undo(); redraw(); }];
  keepPage(b.id, first); stopPicking();
  if (one && slot != null) {          // they tapped a pocket, so go back to it and offer the next empty one
    location.hash = '#/binder/' + b.id;
    return toast('Added', takeBack, ['Fill the next one', () => { ui.slot = S.freeSlot(b.id, all[0].position + 1); location.hash = from; }, true]);
  }
  redraw();
  const page = `page${first === last ? '' : 's'} ${first + 1}${first === last ? '' : ` to ${last + 1}`}`, rest = skipped ? `. Skipped ${skipped.toLocaleString()} you already have` : '';
  if (one) return toast((filled.length ? `Got it. It was still missing from ${b.name}, ${page}` : `Added ${had ? 'another copy ' : ''}to ${b.name}, ${page}`) + rest, takeBack);
  toast(`Added ${plural(all.length, 'card')} to ${b.name}, ${page}${rest}`, takeBack, ['Open binder', () => { location.hash = '#/binder/' + b.id; }, true]);
}

// Search results stay put when a card is added. Only the "You have 2" lines change.
const redraw = () => { const { name, b } = route(); if (name === 'search') $('.pickbar') ? paintSearch() : paintOwned(); else if (name === 'sets' && b && paintSet) paintSet(); else render(); };
function paintOwned() { const own = owned(); for (const el of document.querySelectorAll('[data-own]')) { const key = el.dataset.own, n = own.get(key); el.textContent = n ? `You have ${n.toLocaleString()}` : own.has(key.split('|')[0]) ? 'You have another version' : ''; } }

/* ---------- selecting many cards ---------- */
// On a set's page and in search results: tap every card you want, then add them all in one go.
// finish: the version that's being selected, in search results. picks: "en:swsh7-215|reverse-holofoil" -> the card, with that
// finish. last: the card that was tapped last, for Shift. range: true while it's waiting for the first card, then that card.
// stack: also add another copy of the ones they have. order and shown: the cards on the page, before and after filtering.
const many = { on: false, finish: '', picks: new Map(), last: null, range: null, stack: false, order: new Map(), shown: new Set() };
function stopPicking() { Object.assign(many, { on: false, finish: '', last: null, range: null, stack: false }); many.picks.clear(); }
const pick = (c, on) => { if (on) many.picks.set(versionKey(c), c); else many.picks.delete(versionKey(c)); };
const pickAll = (cards, on = true) => { for (const c of cards) pick(c, on); many.last = many.range = null; paintPicks(); };
// The versions these cards come in: [{ key, level, name, n }], the most common first
function kinds(cards) {
  const m = new Map(); for (const c of cards) for (const v of CARDS.versions(c)) if (v.level < 4) { const k = m.get(v.key) || { key: v.key, level: v.level, name: v.key ? v.name : 'Regular', n: 0 }; k.n++; m.set(v.key, k); }
  return [...m.values()].sort((a, b) => !b.key - !a.key || b.n - a.n);
}
// While selecting a certain version in search results, only the cards that have it, in that version
function pickable(cards) {
  const come = () => many.finish ? cards.filter(c => CARDS.versions(c).some(v => v.key === many.finish)).map(c => GROUPS.slot(c, many.finish)) : cards; if (!many.on) return cards;
  if (!come().length) many.finish = ''; return come();
}
// Do they have this one? A regular card counts in any version, unless that version is on the page too. cards: what's on the page
function gotten(cards) {
  const kinds = new Map(), here = new Set(cards.map(versionKey)); for (const c of has(S.cards)) kinds.set(ownKey(c), [...kinds.get(ownKey(c)) || [], VERSIONS.clean(c.finish)]);
  return c => { const mine = kinds.get(ownKey(c)) || [], key = VERSIONS.clean(c.finish); return mine.includes(key) || !key && mine.some(k => !here.has(ownKey(c) + '|' + k)); };
}
const pickButton = paint => h('button', { class: 'btn quiet', onclick: () => { if (many.on) stopPicking(); else many.on = true; paint(); } }, many.on ? 'Cancel' : 'Select');
// While selecting: everything that's shown, or only what they don't have. cards: what's shown.
// all: search results before choosing a version. numbers: opens the box for typing numbers, on a set's page.
function pickTools(cards, paint, { all, numbers }) {
  if (!many.on) return null;
  const list = all ? kinds(all) : [], got = gotten(cards), lack = cards.filter(c => !got(c));
  const every = (text, those) => h('button', { class: 'btn quiet', disabled: !those.length, onclick: () => pickAll(those) }, `${text} (${those.length.toLocaleString()})`);
  return [list.length > 1 && h('select', { 'aria-label': 'Version', onchange: e => { many.finish = e.target.value; many.range = null; paint(); } }, list.map(v => h('option', { value: v.key, selected: v.key === many.finish }, `${v.name} (${v.n.toLocaleString()})`))),
    numbers && h('button', { class: 'btn quiet', onclick: numbers }, 'Paste numbers'), every('Select all', cards), every('Select all missing', lack)];
}
// A card you can select. With Shift, or after tapping Range, everything in between goes along.
function pickTile(c, cards, caption) {
  return h('li', { class: 'tile', 'data-pick': versionKey(c) }, h('button', { class: 'open', role: 'checkbox', 'aria-label': about({ ...c, missing: false }), onclick: e => {
    const key = versionKey(c), start = many.range === true ? null : many.range || e.shiftKey && many.last, i = cards.indexOf(c), from = cards.findIndex(x => versionKey(x) === start), on = !!many.range || !many.picks.has(key);
    for (const x of from < 0 ? [c] : cards.slice(Math.min(i, from), Math.max(i, from) + 1)) pick(x, on);
    many.range = many.range && from < 0 ? key : null; many.last = key; paintPicks();
  } }, keptFace(c), h('span', { class: 'tick' }, icon(I.check))), caption);
}
// What's selected, in the order it's on the page, whatever order it was tapped in. Versions of a card go together.
function picked() {
  const at = c => many.order.get(versionKey(c)) ?? many.order.get(ownKey(c) + '|') ?? 1e6, nth = c => CARDS.versions(c).findIndex(v => v.key === VERSIONS.clean(c.finish));
  return [...many.picks.values()].sort((a, b) => at(a) - at(b) || nth(a) - nth(b));
}
// The ones they have already, in any binder, are skipped unless they asked for another copy: [the cards to add, how many are skipped]
function toAdd() { const all = picked(), add = S.toAdd(all, many.stack); return [add, all.length - add.length]; }
// The bar at the bottom: how many, where they go, and one button to add them. all: every card on the page, in order. cards: what's shown
function pickBar(all, cards) {
  if (!many.on) return null;
  many.order = new Map(all.map((c, i) => [versionKey(c), i])); many.shown = new Set(cards.map(versionKey));
  return h('div', { class: 'pickbar', role: 'group', 'aria-label': 'Selected cards' },
    h('div', { class: 'tools' }, h('p', { role: 'status' }),
      h('button', { class: 'btn quiet', 'data-range': true, onclick: () => { many.range = many.range ? null : true; paintPicks(); } }, 'Range'), h('button', { class: 'btn quiet', 'data-clear': true, onclick: () => { many.picks.clear(); pickAll([]); } }, 'Clear'),
      h('button', { class: 'x', 'aria-label': 'Stop selecting', onclick: () => { stopPicking(); redraw(); } }, icon(I.close))),
    h('label', { class: 'check', hidden: true }, h('input', { type: 'checkbox', name: 'stack', checked: many.stack, onchange: e => { many.stack = e.target.checked; paintPicks(); } }), h('span')),
    h('div', { class: 'go' }, target(), h('button', { class: 'btn', 'data-picked': true, onclick: () => { const [add, skipped] = toAdd(); addCards(add, { stack: many.stack, skipped }); } })));
}
function paintPicks() {
  for (const el of document.querySelectorAll('[data-pick]')) { const on = many.picks.has(el.dataset.pick); el.classList.toggle('picked', on); el.firstElementChild.setAttribute('aria-checked', String(on)); }
  for (const el of document.querySelectorAll('[data-part]')) {
    el.textContent = [...el.closest('.part').querySelectorAll('[data-pick]')].every(x => many.picks.has(x.dataset.pick)) ? 'Select none' : 'Select all'; el.setAttribute('aria-label', `${el.textContent}, ${el.dataset.part}`);
  }
  const bar = $('.pickbar'); if (!bar) return;
  const n = many.picks.size, own = owned(), have = [...many.picks.keys()].filter(k => own.has(k)).length, off = [...many.picks.keys()].filter(k => !many.shown.has(k)).length, count = many.stack ? n : n - have;
  const notes = [off && `${off.toLocaleString()} not shown`, have && !many.stack && `skipping ${have.toLocaleString()} you have`].filter(Boolean);
  bar.querySelector('[role=status]').replaceChildren(...many.range ? [h('b', {}, many.range === true ? 'Tap the first card' : 'Now tap the last one')]
    : n ? [h('b', {}, `${n.toLocaleString()} selected`), notes.length > 0 && h('span', { class: 'soft small' }, notes.join(', '))].filter(Boolean) : [h('span', { class: 'soft' }, coarse.matches ? 'Tap the cards you want' : 'Click cards, or hold Shift for a range')]);
  bar.querySelector('[data-range]').setAttribute('aria-pressed', String(!!many.range)); bar.querySelector('[data-clear]').disabled = !n;
  const more = bar.querySelector('.check'); more.hidden = !have; more.lastChild.textContent = have === 1 ? 'Also add another copy of the one you have' : `Also add another copy of the ${have.toLocaleString()} you have`;
  const add = bar.querySelector('[data-picked]'); add.disabled = !count; add.textContent = count ? `Add ${plural(count, 'card')}` : n ? 'Nothing to add' : 'Add cards';
}
// "1-20, 45, 152, R/RGB": selects cards of a set by their numbers. group: the part of the set that's chosen, if any
function numbersBox(lang, id, group) {
  const groups = GROUPS.of(lang, id), one = groups.find(g => g.id === group), own = (one ? [one] : groups.filter(g => !g.versions && !g.part && !g.apart)).flatMap(g => g.slots), no = c => API.printed(c) || c.number;
  const plain = own.filter(c => /^\d+$/.test(c.number)), odd = own.find(c => c.number && !/^\d+$/.test(c.number)), code = id => (API.setOf(lang, id) || {}).code, part = !one && groups.findLast(g => g.part && code(g.id) && code(g.id) !== code(id) && /^\d+$/.test(g.slots[0].number));
  const example = [...plain.length > 20 ? [`${Number(plain[0].number)}-${Number(plain[19].number)}`, Number(plain[Math.min(44, plain.length - 1)].number)] : [], ...odd ? [no(odd)] : []].join(', ') || own.slice(0, 2).map(no).join(', ');
  const box = h('textarea', { name: 'numbers', rows: 3, placeholder: example, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', oninput: () => look() }), say = h('p', { role: 'status', class: 'small' }), go = h('button', { class: 'btn' });
  let found = [];
  const look = () => {
    const r = GROUPS.byNumber(box.value, lang, id, group); found = r.slots;
    say.textContent = r.missed.length ? `Couldn’t find ${listed(r.missed.length > 6 ? [...r.missed.slice(0, 5), `${r.missed.length - 5} more`] : r.missed)}.` : ''; say.className = r.missed.length ? 'small error' : 'small';
    go.disabled = !found.length; go.textContent = found.length ? `Select ${plural(found.length, 'card')}` : 'Select';
  };
  dialog('Paste numbers', h('form', { class: 'fields', onsubmit: e => { e.preventDefault(); if (found.length) { sheet.close(); pickAll(found); } } },
    h('label', {}, one ? `Numbers in ${one.name}` : 'Card numbers', box), say,
    h('p', { class: 'soft small' }, `Put commas between numbers and a dash in a range, like “${example}”.`, part && ` ${part.name} need their set code, like “${code(part.id)} ${Number(part.slots[0].number)}-${Number(part.slots.at(-1).number)}”.`), h('div', {}, go)));
  look(); box.focus();
}

/* ---------- binder ---------- */
let pages = null;          // the pages on screen (see js/motion.js)
const byAI = b => !!(b.goal && b.goal.ai);
// What happens when someone taps a card, taps an empty pocket or drags a card. A binder that isn't saved yet has its own (see draftPage).
const HANDS = { knows: id => S.cards.some(c => c.id === id), open: c => editCard(c), fill: pos => { ui.slot = pos; location.hash = '#/search'; }, move: (id, pos) => move(id, pos) };
// o.marking: tapping a card says if they have it. o.mixed: there are Japanese and English cards in this binder. o.hands: see HANDS
function pocket(c, pos, o) {
  const hands = o.hands || HANDS;
  const props = { class: 'pocket' + (c ? c.grader ? ' full slab' : ' full' : pos === o.free ? ' first' : '') + (c && c.missing ? ' missing' : '') + (c && ui.moving === c.id ? ' picked' : '') + (o.busy && o.busy.includes(pos) ? ' busy' : ''), 'data-pos': pos };
  const tag = c && [o.mixed && c.lang === 'ja' && 'JP', VERSIONS.tag(c.finish)].filter(Boolean).join(' ');
  const inside = c && [face(c, o.quality, true), c.grader && h('span', { class: 'grade' }, h('span', {}, c.grader), ' ', h('span', {}, c.grade || '')), tag && h('span', { class: 'tag' }, tag), !c.missing && copies(c) > 1 && h('span', { class: 'times' }, '×' + copies(c)), c.lock && h('span', { class: 'held' }, icon(I.lock)),
    (c.missing || o.marking) && h('span', { class: 'cap' }, h('span', {}, h('b', {}, API.printed(c) || c.number), tag && h('i', {}, tag)), h('span', {}, label(c)))];
  if (!c && (o.readOnly || o.marking)) return h('div', { class: 'pocket' });
  if (o.readOnly) return h('button', { ...props, 'aria-label': about(c), onclick: () => o.open ? o.open(c) : viewCard(c) }, inside);
  if (o.marking) return h('button', { ...props, role: 'checkbox', 'aria-checked': String(!c.missing), 'aria-label': about({ ...c, missing: false }), onclick: e => {
    const got = !!c.missing, el = e.currentTarget; quiet(S.updateCards([c.id], { missing: !got }));
    el.classList.toggle('missing', !got); el.setAttribute('aria-checked', String(got)); paintStats();
  } }, inside, h('span', { class: 'tick' }, icon(I.check)));
  const drag = {
    ondragover: e => { e.preventDefault(); e.currentTarget.classList.add('drop'); },
    ondragleave: e => e.currentTarget.classList.remove('drop'),
    ondrop: e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (hands.knows(id)) hands.move(id, pos); },
  };
  const click = () => {
    if (ui.moving) return hands.move(ui.moving, pos);
    if (c) return hands.open(c);
    hands.fill(pos);
  };
  const nth = pos % perPage(o.size) + 1, name = ui.moving ? `Move here, pocket ${nth}` : c ? about(c) + (c.lock ? ', locked' : '') : `Add a card to pocket ${nth}`;
  return h('button', { ...props, ...drag, 'aria-label': name, onclick: click, draggable: c ? 'true' : null,
    ondragstart: c && (e => { e.dataTransfer.setData('text/plain', c.id); e.dataTransfer.effectAllowed = 'move'; }) }, inside || h('span', { class: 'plus' }, icon(I.plus)));
}
function move(id, pos) {
  const c = S.cards.find(x => x.id === id), from = c.position, other = S.inBinder(c.binder_id).find(x => x.position === pos); ui.moving = null;
  if (pos !== from) {
    quiet(S.moveCard(id, pos));
    toast(other ? `Swapped ${label(c)} and ${label(other)}` : `Moved ${label(c)}`, ['Undo', () => { quiet(S.moveCard(id, from)); render(); }]);
  }
  render();
}

// The open binder. b: its color and size. o: where to keep the page we're on, and if it can only be looked at. o.pages: exactly
// this many pages. o.hands: see HANDS. o.single: just this one page. o.busy: the pockets an AI is picking new cards for. o.open:
// what tapping a card does in one that can only be looked at.
function book(b, cards, o) {
  const byPos = new Map(cards.map(c => [c.position, c])), size = S.size(b), n = perPage(size), step = wide.matches && !o.single ? 2 : 1;
  const last = cards.reduce((m, c) => Math.max(m, c.position), -1);
  // There's always an empty page after the last card, except in a binder that can only be looked at, or that's for a set.
  const exact = o.readOnly || b.goal && last >= 0, full = Math.max(1, Math.floor(last / n) + 1);
  const count = o.pages || (exact ? full : full + 1 + (full + 1) % 2);
  let at = Math.floor(Math.min(o.page(), count - 1) / step) * step;
  o.setPage(Math.max(at, Math.min(o.page(), at + step - 1)));
  // Big pockets on sharp screens need the big pictures.
  const how = { ...o, size, free: o.readOnly ? -1 : o.hands ? o.hands.free : S.freeSlot(b.id), mixed: new Set(cards.map(c => c.lang)).size > 1, quality: (wide.matches ? 480 : innerWidth - 48) / size.cols * devicePixelRatio > 360 ? 'high' : 'low' };
  const made = new Map(), make = p => h('div', { class: 'sheet' }, Array.from({ length: n }, (_, i) => pocket(byPos.get(p * n + i), p * n + i, how)));
  const page = p => made.get(p) || made.set(p, make(p)).get(p), blank = () => h('div', { class: 'sheet' }, Array.from({ length: n }, () => h('div', { class: 'pocket' })));
  const halves = Array.from({ length: step }, () => h('div', { class: 'half' }));
  // Tap "Page 3 of 10" to see every page small and jump to one.
  const jump = () => {
    dialog('Go to a page', h('div', { class: 'pagelist' }, Array.from({ length: count }, (_, p) => h('button', { 'aria-current': p >= at && p < at + step ? 'page' : null, onclick: () => { sheet.close(); pages.go(p - p % step); } },
      miniPage(size, i => { const c = byPos.get(p * n + i); return c && h('span', { class: c.missing ? 'missing' : null }, face(c)); }), `Page ${p + 1}`))));
    sheet.querySelector('[aria-current]').scrollIntoView({ block: 'center' });
  };
  const says = h('span', { 'aria-live': 'polite' }), counter = h('button', { class: 'count', 'aria-haspopup': 'dialog', disabled: count <= step, onclick: jump }, says, icon(I.down));
  const stage = h('div', { class: 'stage' }, halves, h('div', { class: 'rings' }, ['14%', '50%', '86%'].map(top => h('i', { style: { top } }))));
  const el = h('div', { class: `book ${material(b.color)}` + (step === 2 ? ' two' : '') + (ui.moving ? ' moving' : '') + (byAI(b) && !o.marking ? ' vivid' : ''), style: { '--c': size.cols, '--r': size.rows, '--cover': b.color }, role: 'group', 'aria-label': 'Binder pages' }, stage);
  const can = p => p >= 0 && p < count;
  const prev = h('button', { class: 'step prev', 'aria-label': 'Previous page', onclick: () => pages.turn(-1) }, icon(I.left));
  const next = h('button', { class: 'step next', 'aria-label': 'Next page', onclick: () => pages.turn(1) }, icon(I.right));
  const show = () => {
    halves.forEach((half, i) => half.replaceChildren(o.pages && at + i >= count ? blank() : page(at + i)));
    says.textContent = step === 2 && at + 1 < count ? `Pages ${at + 1}–${at + 2} of ${count}` : `Page ${at + 1} of ${count}`;
    prev.disabled = !can(at - step); next.disabled = !can(at + step);
    setTimeout(() => { if (el.isConnected) for (let p = at - step; p < at + 2 * step; p++) if (p >= 0 && p < count) page(p); }, 500);      // get the pages on either side ready
  };
  show();
  pages = MOTION.pager({ book: el, stage, halves, cols: size.cols, at: () => at, page, blank, can, turned: p => { at = p; o.setPage(p); show(); dropOffer(); } });
  if (o.hands) MOTION.carry(el, (from, to) => o.hands.move(byPos.get(from).id, to));
  return h('div', { class: 'reader' + (o.single ? ' solo' : '') }, ...o.single ? [el] : [prev, el, next, counter]);
}
// "23 of 161 cards"
const howMany = cards => (has(cards).length < cards.length ? `${has(cards).length.toLocaleString()} of ` : '') + plural(cards.length, 'card');
// How many cards and what they're worth. full: there's room to say how new the prices are.
function stats(cards, full) {
  const mine = has(cards), t = PRICES.owned(cards), late = PRICES.waiting(mine), more = mine.reduce((n, c) => n + copies(c) - 1, 0);
  return [h('span', { class: 'soft' }, howMany(cards) + (full && more ? `, ${more.toLocaleString()} extra ${more === 1 ? 'copy' : 'copies'}` : '') + (full && t.none && !late ? `, ${t.none.toLocaleString()} without a price` : '')), t.counted > 0 && h('b', {}, money(t)),
    full && (late || t.at) && h('span', { class: 'soft small' }, late ? 'Updating prices…' : `Updated ${ago(t.at)}`)].filter(Boolean);
}
// What a set binder is for: { lang, set, name, groups }. Binders from before goals were saved have none, so if one still
// needs cards, it's for the set most of its cards are from.
function goalOf(b, cards) {
  if (byAI(b)) return null; const g = b.goal, s = g && ['en', 'ja'].includes(g.lang) && API.setOf(g.lang, g.set);
  if (s) return { lang: g.lang, set: s.id, name: (GROUPS.GOALS.find(x => x.id === g.goal) || { name: 'Your goal' }).name, groups: Array.isArray(g.groups) ? g.groups : [] };
  const n = new Map(); if (cards.some(c => c.missing)) for (const c of cards) if (!byHand(c)) { const k = c.lang + c.set_id; n.set(k, [(n.get(k) || [0])[0] + 1, c]); }
  const [, most] = [...n.values()].sort((a, b) => b[0] - a[0])[0] || []; return most ? { lang: most.lang, set: most.set_id, name: 'Your progress', groups: [] } : null;
}
// How far a set binder is, group by group: "RGB Mew 1 of 3". Tap a group to go to its first page.
function goalRows(b, cards) {
  const goal = goalOf(b, cards); if (!goal) return [];
  if (!CARDS.ready(goal.lang)) { CARDS.load(goal.lang).then(paintStats, () => {}); return []; }
  const all = GROUPS.of(goal.lang, goal.set), picked = all.filter(g => goal.groups.includes(g.id)), rows = GROUPS.progress(picked.length ? picked : all, cards), sum = k => rows.reduce((n, r) => n + r[k], 0);
  const go = r => { const p = pageOf(b, r.position), step = wide.matches ? 2 : 1; $('.reader').scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); pages.go(p - p % step); };
  return rows.length ? [h('h2', {}, goal.name, h('span', {}, `${sum('have').toLocaleString()} of ${sum('of').toLocaleString()}`)),
    h('ul', {}, rows.map(r => h('li', {}, h('button', { class: r.have === r.of ? 'done' : null, onclick: () => go(r) }, h('span', {}, r.name), h('span', {}, `${r.have.toLocaleString()} of ${r.of.toLocaleString()}`), meter(r.have, r.of, r.name)))))] : [];
}
// What the cards are worth, "$37.00". Nothing if none of them has a price.
const worthText = cards => { const t = PRICES.owned(cards); return t.counted ? money(t) : ''; };
function paintStats() {
  for (const box of document.querySelectorAll('[data-goal]')) { const b = S.binders.find(b => b.id === box.dataset.goal) || shared && shared.data; if (b) refill(box, () => goalRows(b, b.cards || S.inBinder(b.id))); }
  for (const box of document.querySelectorAll('[data-stats]')) box.replaceChildren(...stats(S.inBinder(box.dataset.stats), 'full' in box.dataset));
  for (const box of document.querySelectorAll('[data-value]')) { const b = S.binders.find(b => b.id === box.dataset.value) || shared && shared.data; if (b) box.replaceChildren(...valueBox(b.cards || S.inBinder(b.id), !!b.cards, byAI(b))); }
  if (paintPages) paintPages();
  const el = $('[data-shared]'); if (el && shared && shared.data) el.textContent = worthText(shared.data.cards);
}
// What's on the open pages, by name and price, because on a phone the cards of a big page are small. o.now(): the page that's open.
// o.count: how many there are. o.open(c): what tapping one does. own: they have it, if that isn't what missing says (see draftCards).
function onPage(cards, size, o) {
  const box = h('section', { class: 'onpage' }), n = perPage(size), got = c => 'own' in c ? c.own : !c.missing;
  box.paint = () => {
    const step = wide.matches ? 2 : 1, first = Math.floor(o.now() / step) * step;
    refill(box, () => Array.from({ length: step }, (_, i) => first + i).filter(p => p < o.count).map(p => {
      const here = cards.filter(c => Math.floor(c.position / n) === p), sum = PRICES.sum(here.map(c => ({ ...c, missing: false }))), late = PRICES.waiting(here); if (!here.length) return null;
      return h('div', {}, h('h2', {}, `Page ${p + 1}`, h('span', {}, sum.counted ? money(sum) : late ? 'Checking prices…' : 'No price')),
        h('ul', { class: 'lines' }, here.map(c => h('li', {}, h('button', { onclick: () => o.open(c) }, h('span', {}, h('b', {}, label(c)), h('span', { class: 'small' }, h('span', { class: 'soft' }, where(c)), ' ', o.bare ? null : got(c) ? h('span', { class: 'got' }, 'You have it') : h('span', { class: 'soft' }, 'You need it'))), c.lock && h('span', { class: 'held', role: 'img', 'aria-label': 'Locked' }, icon(I.lock)), h('span', { class: 'cost' }, priceText(c)))))),
        sum.none > 0 && !late && h('p', { class: 'soft small' }, leftOut(sum)));
    }));
  };
  return box;
}
const back = (href, text) => h('a', { class: 'back', href }, icon(I.left), h('span', {}, text)), toStart = () => back('#/', S.binders.length ? 'All binders' : 'Back');
// Where someone was going before they had to sign in. It stays in this browser for a day, because Google and the link in an email
// open the site again.
const comeBack = to => mem.set('after', JSON.stringify({ to, at: Date.now() }));
function cameFor() { let kept = {}; try { kept = JSON.parse(mem.get('after', '{}')) || {}; } catch {} mem.set('after', '{}'); return Date.now() - kept.at < 24 * HOUR ? kept.to : '#/'; }
function binderPage(b) {
  const cards = S.inBinder(b.id), marking = ui.marking === b.id && cards.length > 0;
  if (ui.moving && !S.cards.some(c => c.id === ui.moving)) ui.moving = null;
  const moving = S.cards.find(c => c.id === ui.moving);
  const list = byAI(b) && cards.length > 0 && !marking && onPage(cards, S.size(b), { count: pageOf(b, cards.at(-1).position) + 1, now: () => pageAt(b.id), open: c => editCard(c) }); if (list) paintPages = list.paint;
  main.replaceChildren(
    ...[h('div', { class: 'binder-head' }, back('#/', 'All binders'),
      h('div', { class: 'head-actions' }, h('a', { class: 'btn quiet', href: '#/edit/' + b.id }, 'Edit'), h('button', { class: 'btn quiet', onclick: () => shareBinder(b) }, 'Share')),
      h('div', { class: 'title' }, h('h1', {}, b.name), h('div', { class: 'stats', 'data-stats': b.id, 'data-full': true }))),
    marking && markBar(b, cards),
    moving && h('div', { class: 'note' }, h('p', {}, `Tap the pocket where ${label(moving)} should go. Turn pages to go further.`), h('button', { class: 'btn quiet', onclick: () => { ui.moving = null; render(); } }, 'Cancel')),
    book(b, cards, { marking, page: () => pageAt(b.id), setPage: p => { keepPage(b.id, p); if (list) list.paint(); } }),
    !cards.length && h('p', { class: 'hint' }, 'Tap any pocket to find a card and slide it in.'),
    has(cards).length < cards.length && !marking && h('p', { class: 'hint' }, h('button', { class: 'btn quiet', onclick: () => startMarking(b) }, 'Mark the cards you have')),
    list, h('section', { class: 'goal', 'data-goal': b.id }), h('section', { class: 'value', 'data-value': b.id }),
    !S.user && cards.length > 0 && h('p', { class: 'hint soft small' }, sb ? [h('a', { href: '#/account' }, 'Create an account'), ' to keep this binder and see it on your other devices.'] : 'Saved in this browser only.')].filter(Boolean));
  PRICES.want(cards); paintStats();
}
// For binders of a whole set: tap a card to say you have it, or that you still need it.
function startMarking(b) { ui.marking = b.id; ui.moving = null; if (route().name === 'binder') render(); else location.hash = '#/binder/' + b.id; }
function markBar(b, cards) {
  const step = wide.matches ? 2 : 1, n = perPage(S.size(b)) * step;
  const flip = list => {
    const got = list.some(c => c.missing), ids = list.filter(c => !!c.missing === got).map(c => c.id); if (!ids.length) return;
    quiet(S.updateCards(ids, { missing: !got })); render();
    toast(`${plural(ids.length, 'card')} marked as ${got ? 'yours' : 'still needed'}`, ['Undo', () => { quiet(S.updateCards(ids, { missing: got })); render(); }]);
  };
  return h('div', { class: 'note marking' }, h('p', {}, 'Tap the cards you have. The rest stay faded.'), h('div', { class: 'actions' },
    h('button', { class: 'btn quiet', onclick: () => { const at = Math.floor(pageAt(b.id) / step) * n; flip(cards.filter(c => c.position >= at && c.position < at + n)); } }, step > 1 ? 'Both pages' : 'Whole page'),
    h('button', { class: 'btn quiet', onclick: () => flip(cards) }, 'Every card'), h('button', { class: 'btn', onclick: () => { ui.marking = null; render(); } }, 'Done')));
}

/* ---------- shelf ---------- */
// A closed binder: its material, the first card showing through a window, and a paper strip around it.
// Thicker with more pages in use, and shaped like its pages.
function cover(b, cards = S.inBinder(b.id)) {
  const size = S.size(b), used = cards.length ? pageOf(b, cards.at(-1).position) + 1 : 0, front = has(cards)[0] || cards[0];
  return h('span', { class: 'cover ' + material(b.color), style: { '--cover': b.color, '--shape': Math.min(.98, Math.max(.64, .735 * size.cols / size.rows)), '--thick': Math.min(8, 2 + Math.ceil(used / 2)) } },
    h('span', { class: 'window', 'aria-hidden': 'true' }, front && face(front, 'low', true)),
    h('span', { class: 'strip' }, h('b', {}, b.name || 'Your binder'), h('span', { class: 'stats', 'data-stats': b.id }, stats(cards))));
}
const chip = b => h('i', { class: 'chip ' + material(b.color), style: { '--cover': b.color } });
function shelfPage() {
  if (sb) openChat(); const moves = S.user && S.guest(), title = text => h('div', { class: 'shelf-head' }, h('h1', {}, text), sb && h('a', { class: 'btn', href: '#/page' }, chat.page || chat.job ? 'Go on with your page' : 'Design a page'));
  if (!S.binders.length) return moves ? main.replaceChildren(title('Welcome'), guestNote(), h('a', { class: 'link', href: '#/new' }, 'Or start with a new binder')) : sb ? homePage() : kindPage();
  main.replaceChildren(...[moves && guestNote(), title('Your binders'),
    h('ul', { class: 'shelf' },
      S.binders.map(b => h('li', {}, h('a', { href: '#/binder/' + b.id }, cover(b)))),
      h('li', {}, h('a', { href: '#/new' }, h('span', { class: 'cover new' }, icon(I.plus), h('span', { class: 'strip' }, h('b', {}, 'New binder'))))))].filter(Boolean));
}
function guestNote() {
  const g = S.guest(), what = plural(g.binders, 'binder') + (g.cards ? ` with ${plural(g.cards, 'card')}` : '');
  return h('div', { class: 'note' }, h('p', {}, `You made ${what} on this device before signing in.`), h('button', { class: 'btn', onclick: async e => {
    e.currentTarget.disabled = true;
    try {
      const moved = await S.importGuest();
      if (moved) { for (const [old, id] of moved.ids) { keepPage(id, pageAt(old)); keepPage(old); } toast(`Moved ${plural(moved.binders, 'binder')} into your account`); }
    } catch (x) { toast(plain(x)); }
    render();
  } }, 'Move to my account'));
}

/* ---------- make or edit a binder ---------- */
const SIZES = [{ cols: 1, rows: 1 }, { cols: 2, rows: 2 }, { cols: 3, rows: 3 }, { cols: 4, rows: 3 }, { cols: 4, rows: 4 }];
const miniPage = (size, inside) => h('span', { class: 'mini', 'aria-hidden': 'true', style: { '--c': size.cols, '--r': size.rows } }, Array.from({ length: perPage(size) }, (_, i) => h('i', {}, inside && inside(i))));
const option = (name, on, title, side, note, go) => h('label', { class: 'option' }, h('input', { type: 'radio', name, checked: on, onchange: go }), h('b', {}, title), side && h('span', { class: 'soft' }, side), note && h('span', { class: 'soft small' }, note));

// Every set in a list, to choose one from
function chooseSet(done) {
  const list = h('div', { class: 'setpick' }), box = h('input', { type: 'search', placeholder: 'Set name or code', 'aria-label': 'Set name or code', autocomplete: 'off', oninput: () => paint() });
  const paint = () => {
    const lang = ui.lang, hit = API.findSets(lang, box.value).filter(s => !CARDS.ready(lang) || CARDS.inSet(lang, s.id).length);
    list.replaceChildren(...hit.map(s => h('button', { type: 'button', class: 'pick', onclick: () => { sheet.close(); done(lang, s.id); } }, logo(s), h('span', {}, h('b', {}, s.name), h('span', { class: 'soft small' }, setNote(lang, s))))), hit.length ? '' : h('p', {}, 'No set has that name.'));
  };
  const draw = () => { dialog('Which set?', h('div', { class: 'toolbar' }, langSwitch(draw), box), list); paint(); if (!coarse.matches) box.focus(); };
  draw();
}

// The cards someone already has, for a list of cards: its place in the list -> their card
function already(cards) {
  const mine = new Map(), out = new Map();
  for (const c of has(S.cards)) { const k = versionKey(c); if (mine.has(k)) mine.get(k).push(c); else mine.set(k, [c]); }
  cards.forEach((c, i) => { const one = (mine.get(versionKey(c)) || []).shift(); if (one) out.set(i, one); });
  return out;
}

// The kinds of binder to choose from, on a shelf. page: a page on its own is one of them.
function binderKinds(page) {
  const kind = (color, name, note, inside) => h('span', { class: 'cover ' + material(color), style: { '--cover': color } }, h('span', { class: 'window', 'aria-hidden': 'true' }, inside),
    h('span', { class: 'strip' }, h('b', {}, name), h('span', { class: 'stats' }, h('span', { class: 'soft' }, note))));
  const pockets = full => miniPage(SIZES[2], i => i < full && h('b', { style: { '--tint': TINTS[i % 8] } }));
  return h('ul', { class: 'shelf kinds' },
    h('li', {}, h('button', { onclick: () => chooseSet((lang, id) => { location.hash = `#/new/${lang}/${encodeURIComponent(id)}`; }) }, kind(COVERS[3][0], 'Complete a set', 'Fills itself. You mark off the cards you have.', pockets(9)))),
    h('li', {}, h('a', { href: '#/new/custom' }, kind(COVERS[1][0], 'Custom binder', 'Starts empty. Put in any cards you like.', pockets(0)))),
    sb && h('li', {}, h('a', { href: '#/new/ai' }, kind(COVERS[4][0], 'Create with AI', 'Describe a theme. An AI fills up to 10 pages.', miniPage(SIZES[2], i => h('b', { style: { '--tint': TINTS[2 + i % 3 + Math.floor(i / 3)] } }))))),
    sb && page && h('li', {}, h('a', { href: '#/page' }, kind(COVERS[0][0], 'Design a page', 'Say what you want. Then chat to change it.', miniPage(SIZES[2], i => h('b', { style: { '--tint': TINTS[[5, 6, 5, 6, 0, 6, 5, 6, 5][i]] } }))))));
}
// A new binder starts with one question: what kind is it? Without a database, this is also the first page of the site.
function kindPage() {
  const first = !S.binders.length, emptied = mem.get('emptied');
  main.replaceChildren(...[(sb || !first) && toStart(), h('h1', {}, first ? emptied ? 'Your shelf is empty' : 'Make your first binder' : 'New binder'),
    h('p', { class: 'soft' }, first && emptied ? 'Make a new binder to start again. What kind should it be?' : 'What kind of binder should it be?'), binderKinds(true)].filter(Boolean));
}
// b: the binder to edit, or nothing for a new one. lang and setId: the set a new one should complete.
function makePage(b, lang, setId) {
  const was = S.size(b || {}), preset = SIZES.some(z => sizeText(z) === sizeText(was));
  const look = { name: b ? b.name : '', color: b ? b.color : COVERS[(S.binders.length + 3) % 7][0], ...was };
  // fill: how much of the set goes in. groups: picked one by one, for a goal of their own. move: the ones in other binders come along.
  const fill = setId ? { lang, id: setId, goal: 'master', groups: [], sort: 'set', have: false, move: false } : null;
  let custom = !preset, cards = [], ours = '';       // cards: what goes in from the start. ours: the name we filled in ourselves
  const count = b ? S.inBinder(b.id).length : 0, waiting = !b && !fill && ui.waiting;
  const preview = h('div', { class: 'preview', 'aria-hidden': 'true' }, h('i'), h('i')), warning = h('p', { class: 'soft small', role: 'status' }), sizes = h('div', { class: 'sizes' }), sides = h('div', { class: 'sides' }), sum = h('p', { class: 'sum', role: 'status' }), go = h('button', { class: 'btn' });
  const resized = () => count > 0 && sizeText(look) !== sizeText(was);
  const paintCover = () => preview.firstElementChild.replaceWith(cover({ ...look, id: b && b.id, page_cols: look.cols, page_rows: look.rows }, cards.length ? cards : undefined));
  const paint = () => {
    const page = miniPage(look, i => cards[i] && face(cards[i], 'low', true)); if (fill && !fill.have) page.classList.add('missing');
    paintCover(); preview.lastElementChild.replaceWith(page);
    warning.textContent = resized() ? `Your ${plural(count, 'card')} will move to different pockets.` : '';
    sides.hidden = !custom;
    const own = sizes.querySelector('[data-custom]'); if (own) own.replaceChildren(miniPage(custom ? look : { cols: 5, rows: 3 }));
    sum.textContent = cards.length ? `${plural(cards.length, 'card')} on ${plural(Math.ceil(cards.length / perPage(look)), 'page')}` : '';
    go.textContent = b ? 'Save changes' : 'Make binder'; go.disabled = !!fill && !cards.length;
  };
  const size = (value, on, picture, title, note) => h('label', { class: 'size' }, h('input', { type: 'radio', name: 'size', value, checked: on, onchange: () => {
    custom = value === 'custom';
    if (!custom) [look.cols, look.rows] = value.split('×').map(Number);
    fillSides(); paint();
  } }), picture, h('b', {}, title), note && h('span', { class: 'soft small' }, note));
  sizes.append(...SIZES.map(z => size(sizeText(z), !custom && sizeText(z) === sizeText(was), miniPage(z), sizeText(z), perPage(z) + '-pocket')),
    size('custom', custom, h('span', { 'data-custom': true }), 'Custom', '1 to 5 each way'));
  const fillSides = () => sides.replaceChildren(...[['cols', 'Across'], ['rows', 'Down']].map(([k, t]) => h('div', { class: 'side-row' }, h('span', { id: 'side-' + k }, t), h('div', { class: 'seg', role: 'group', 'aria-labelledby': 'side-' + k },
    [1, 2, 3, 4, 5].map(n => h('button', { type: 'button', 'aria-pressed': String(look[k] === n), onclick: () => { look[k] = n; fillSides(); paint(); sides.querySelectorAll('.seg')[k === 'cols' ? 0 : 1].children[n - 1].focus(); } }, n))))));

  // Completing a set: which one, how much of it, and in what order
  const setPart = h('div', { class: 'fields' }), order = h('div'), moving = h('div'), mine = h('span', { class: 'soft' });
  const groups = () => CARDS.ready(fill.lang) ? GROUPS.of(fill.lang, fill.id) : [];
  const idsOf = goal => goal === 'custom' ? fill.groups : GROUPS.upTo(groups(), GROUPS.GOALS.find(g => g.id === goal).goal);
  const slotsOf = goal => GROUPS.fill(fill.lang, groups(), idsOf(goal), fill.sort);
  async function useSet(lang, id) {
    const s = API.setOf(lang, id); Object.assign(fill, { lang, id, goal: fill.goal === 'custom' ? 'master' : fill.goal, sort: 'set', failed: false });
    if (!look.name.trim() || look.name === ours) form.elements.name.value = look.name = ours = s.name.slice(0, 60);
    drawSet(); if (CARDS.ready(lang)) return;
    const loaded = await CARDS.load(lang).then(() => true, () => false);
    if (fill.id === id && form.isConnected) { fill.failed = !loaded; drawSet(); }
  }
  const change = () => chooseSet((lang, id) => { history.replaceState(null, '', `#/new/${lang}/${encodeURIComponent(id)}`); useSet(lang, id); });
  const recount = () => {
    cards = slotsOf(fill.goal).map((c, position) => ({ ...c, position, missing: !fill.have }));
    if (fill.goal === 'custom') mine.textContent = cards.length.toLocaleString();
    const n = already(cards).size;
    moving.replaceChildren(...n ? [h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'move', checked: fill.move, onchange: e => { fill.move = e.target.checked; } }), h('span', {}, n === 1 ? 'Move in the one you already have' : `Move in the ${n.toLocaleString()} you already have`, h('span', { class: 'soft small' }, n === 1 ? 'It leaves the binder it’s in now.' : 'They leave the binders they’re in now.')))] : []);
    paint();
  };
  function drawSet() {
    const s = API.setOf(fill.lang, fill.id), list = groups(), ready = CARDS.ready(fill.lang);
    // What a goal has that the one before it doesn't: "Adds Secret rares (30) and RGB Mew (3)"
    const adds = goal => { const more = list.filter(g => g.goal === goal).map(g => `${g.name} (${g.slots.length.toLocaleString()})`); return more.length ? `Adds ${listed(more.length > 4 ? [...more.slice(0, 3), `${more.length - 3} more groups`] : more)}.` : 'This set has nothing to add here, so it’s the same.'; };
    const picks = h('div', { class: 'picks', role: 'group', 'aria-label': 'What goes in', hidden: true });
    const choose = goal => { if (goal === 'custom') fill.groups = idsOf(fill.goal); fill.goal = goal; drawPicks(); recount(); if (goal === 'custom') picks.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); };
    const drawPicks = () => {
      picks.hidden = fill.goal !== 'custom'; mine.textContent = '';
      picks.replaceChildren(...list.map(g => h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'group', value: g.id, checked: fill.groups.includes(g.id), onchange: e => { fill.groups = list.filter(x => x === g ? e.target.checked : fill.groups.includes(x.id)).map(x => x.id); recount(); } }), h('span', {}, g.name), h('span', { class: 'soft' }, g.slots.length.toLocaleString()))));
    };
    setPart.replaceChildren(...[h('button', { type: 'button', class: 'target setbtn', onclick: change }, logo(s), h('span', {}, h('b', {}, s.name), h('span', { class: 'soft small' }, setNote(fill.lang, s))), h('u', {}, 'Change')),
      !ready && (fill.failed ? h('p', { class: 'error' }, 'Couldn’t load the cards. Check your connection, then pick the set again.') : h('p', { class: 'soft' }, 'Loading the cards…')),
      ready && !list.length && h('p', {}, 'There’s no list of the cards in this set yet. Pick another one, or make a custom binder.'),
      list.length === 1 && h('p', { class: 'soft' }, `The card data has no secret rares or other versions for this set. These ${plural(list[0].slots.length, 'card')} are its base set and its master set.`),
      list.length > 1 && h('fieldset', {}, h('legend', {}, 'What’s your goal?'), h('div', { class: 'options' },
        GROUPS.GOALS.map(g => option('goal', fill.goal === g.id, g.name, slotsOf(g.id).length.toLocaleString(), g.goal === 1 ? 'The main numbered cards, one of each.' : adds(g.goal), () => choose(g.id))),
        option('goal', fill.goal === 'custom', 'Custom', mine, 'Pick what goes in yourself.', () => choose('custom'))), picks,
        CARDS.inSet(fill.lang, fill.id).some(c => CARDS.versions(c).some(v => v.level > 3)) && h('p', { class: 'soft small' }, 'Jumbo cards, misprints and tournament prizes are left out.'))].filter(Boolean));
    setPart.querySelectorAll('[name=goal]').forEach((el, i) => { el.value = [...GROUPS.GOALS.map(g => g.id), 'custom'][i]; });
    const sorts = GROUPS.SORTS.filter(([id]) => id !== 'groups' || list.some(g => g.versions)), note = h('span', { class: 'soft small' }), say = () => { note.textContent = fill.sort === 'set' && !list.some(g => g.versions) ? 'By number.' : sorts.find(([id]) => id === fill.sort)[2]; };
    order.replaceChildren(h('label', {}, 'Order', h('select', { name: 'sort', onchange: e => { fill.sort = e.target.value; say(); recount(); } }, sorts.map(([id, name]) => h('option', { value: id, selected: id === fill.sort }, name))), note)); say();
    drawPicks(); recount();
  }

  const save = () => {
    const row = { name: look.name.trim(), color: look.color, page_cols: look.cols, page_rows: look.rows };
    if (b) {
      // Stay with the same cards when the pages change size.
      keepPage(b.id, Math.floor(pageAt(b.id) * perPage(was) / perPage(look)));
      quiet(S.updateBinder(b.id, row)); location.hash = '#/binder/' + b.id; return;
    }
    const { binder, saved } = S.addBinder({ ...row, ...fill && { goal: { lang: fill.lang, set: fill.id, goal: fill.goal, groups: idsOf(fill.goal), sort: fill.sort } } }); quiet(saved);
    useBinder(binder.id); ui.waiting = null;
    if (fill) {
      const come = fill.move ? already(cards) : new Map(), rest = cards.filter((_, i) => !come.has(i));
      if (come.size) quiet(S.placeCards(binder.id, [...come].map(([i, c]) => [c.id, i])));
      if (rest.length) quiet(S.addCards(binder.id, rest).saved);
      if (!fill.have) ui.marking = binder.id;
    }
    if (waiting) put(binder, waiting);
    location.hash = '#/binder/' + binder.id;
  };
  const form = h('form', { class: 'make', onsubmit: e => {
    e.preventDefault(); if (!look.name.trim()) return form.elements.name.focus();
    if (!resized()) return save();
    const pages = size => plural(Math.floor(S.inBinder(b.id).at(-1).position / perPage(size)) + 1, 'page');
    confirmBox(`Change to ${sizeText(look)} pages?`, `Your ${plural(count, 'card')} will stay in the same order but move to different pockets, from ${pages(was)} to ${pages(look)}. You can change the size back later.`, 'Change page size', save, true);
  } },
    preview,
    h('div', { class: 'fields' },
      fill && setPart,
      h('label', { style: fill && { order: 1 } }, 'Name', h('input', { name: 'name', required: true, maxlength: 60, value: look.name, placeholder: '30th Celebration', autocomplete: 'off', oninput: e => { look.name = e.target.value; paintCover(); } })),
      h('fieldset', {}, h('legend', {}, 'Page size, across × down'), sizes, sides, warning),
      fill && order,
      fill && h('fieldset', {}, h('legend', {}, 'Cards you have'), h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'have', onchange: e => { fill.have = e.target.checked; recount(); } }), h('span', {}, 'I already have all of these', h('span', { class: 'soft small' }, 'If not, they start faded, and you tap the ones you have.'))), moving),
      h('fieldset', { class: 'swatches', style: fill && { order: 1 } }, h('legend', {}, 'Cover'), COVERS.map(([c, tex, name]) => h('label', { class: tex, style: { '--cover': c } }, h('input', { type: 'radio', name: 'color', value: c, checked: c === look.color, 'aria-label': `${name} ${tex}`, onchange: () => { look.color = c; paintCover(); } }), h('i'), tex[0].toUpperCase() + tex.slice(1)))),
      h('div', { class: 'actions' + (b ? '' : ' stick'), style: fill && { order: 2 } }, fill && sum, go, count > 0 && h('button', { type: 'button', class: 'btn quiet', onclick: () => startMarking(b) }, 'Mark which cards you have'),
        b && h('button', { type: 'button', class: 'btn bad', onclick: () => confirmBox(`Delete ${b.name}?`, count ? `This removes the binder and the ${plural(count, 'card')} in it. It can’t be undone.` : 'This binder is empty. It can’t be undone.', 'Delete binder', async () => { await quiet(S.removeBinder(b.id)); keepPage(b.id); mem.set('emptied', '1'); location.hash = '#/'; }) }, 'Delete binder'))));
  fillSides(); if (!fill) paint();
  main.replaceChildren(...[b ? back('#/binder/' + b.id, 'Back to binder') : waiting ? S.binders.length > 0 && back('#/', 'All binders') : back('#/new', 'New binder'),
    h('h1', {}, b ? 'Edit binder' : fill ? 'Complete a set' : waiting ? 'New binder' : 'Custom binder'),
    waiting ? h('p', { class: 'soft' }, waiting.length === 1 ? `${label(waiting[0])} will go in first.` : `Your ${plural(waiting.length, 'card')} will go in first.`)
      : !b && !fill && h('p', { class: 'soft' }, 'It starts empty, and you put in any cards you like.'), form].filter(Boolean));
  if (fill) useSet(lang, setId);
}
const home = () => location.href.split(/[?#]/)[0];
// A link in a window, with ways to copy it or send it to someone
const linkTools = (url, title, ...more) => [h('input', { readonly: true, value: url, 'aria-label': 'Link', onfocus: e => e.target.select() }),
  h('div', { class: 'actions' }, h('button', { class: 'btn', 'data-copy': true, onclick: async () => { try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast('Press and hold the link to copy it'); } } }, 'Copy link'),
    navigator.share && h('button', { class: 'btn quiet', onclick: () => navigator.share({ title, url }).catch(() => {}) }, 'Send to…'), more),
  location.protocol === 'file:' && h('p', { class: 'error' }, 'This link only works once your site is online.')];
function shareBinder(b) {
  const one = S.inBinder(b.id).length > 0 && h('div', { class: 'also' }, h('p', {}, 'Or only one page of it, as an image.'), h('button', { class: 'btn quiet', onclick: () => sharePageOf(b) }, 'Share one page'));
  if (!S.user) return dialog('Share this binder', h('p', {}, 'You need an account to share, so the link keeps working when you close this page.'), h('div', {}, h('a', { class: 'btn', href: '#/account', onclick: () => sheet.close() }, 'Go to account')), one);
  const url = b.share_id && `${home()}#/b/${b.share_id}`;
  const again = async p => { await quiet(p); if (sheet.open) shareBinder(b = S.binders.find(x => x.id === b.id)); };
  dialog('Share this binder',
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!b.share_id, onchange: e => again(S.updateBinder(b.id, { share_id: e.target.checked ? S.shareCode() : null })) }), 'Anyone with the link can look through it'),
    b.share_id ? [
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: b.share_values, onchange: e => again(S.updateBinder(b.id, { share_values: e.target.checked })) }), 'Show what the cards are worth'),
      linkTools(url, b.name),
      h('p', { class: 'soft small' }, 'Turning this off breaks the old link for good. Turning it back on makes a new one.')] : h('p', { class: 'soft' }, 'Right now only you can see this binder.'), one);
}

/* ---------- one page, as an image or a link ---------- */
// p: { name, color, cols, rows, slots }, with a card or null for every pocket. The image is drawn in the browser (js/snap.js) and
// needs no account. A link does. o.rename: what to do with another title. o.top: something to put above the title.
// o.back: where someone goes on after signing up for a link.
let sharing = null;          // stops the one that's open
function sharePage(p, o = {}) {
  if (sharing) sharing(); const stop = new AbortController(), cards = p.slots.map(c => c && { links: API.pictures(c, 'high'), ...onBlank(c), tint: tint(byHand(c) ? c.set_name : c.set_id) });
  let name = p.name, pictures = null, file = null, url = '', turn = 0, timer = 0; const over = () => stop.signal.aborted;
  const [w, tall] = SNAP.size(p), img = h('img', { alt: '', hidden: true }), says = h('div', { role: 'status' }), view = h('div', { class: 'snap', style: { '--w': w, '--h': tall } }, img, says);
  const can = (() => { try { return navigator.canShare({ files: [new File(['x'], 'x.jpg', { type: 'image/jpeg' })] }); } catch { return false; } })(), phone = coarse.matches && can;
  const send = can && h('button', { class: phone ? 'btn' : 'btn quiet', disabled: true, onclick: () => navigator.share({ files: [file] }).catch(e => { if (e.name !== 'AbortError') toast('That didn’t work here. Save the image instead.'); }) }, 'Send image');
  const save = h('button', { class: phone ? 'btn quiet' : 'btn', disabled: true, onclick: () => h('a', { href: url, download: file.name }).click() }, 'Save image');
  const say = (text, again) => says.replaceChildren(...text ? [h('p', { class: again ? 'error' : 'soft' }, text), ...again ? [h('button', { class: 'btn quiet', onclick: load }, 'Try again')] : []] : []);
  // Sending has to start right at the tap, so the image is always made before that
  const draw = async () => {
    const me = ++turn; if (!pictures) return;
    try {
      const blob = await SNAP.draw({ ...p, cards, title: name.trim() }, pictures); if (me !== turn || over()) return;
      const words = name.normalize('NFKD').replace(/[^\w\s-]+/g, '').trim().replace(/[\s_-]+/g, '-').toLowerCase(), old = url; file = new File([blob], `mekuru-${words || 'page'}.jpg`, { type: blob.type });
      url = URL.createObjectURL(blob); Object.assign(img, { src: url, alt: `The image: ${p.slots.filter(Boolean).map(label).join(', ')}`, hidden: false }); if (old) URL.revokeObjectURL(old); for (const b of [send, save]) if (b) b.disabled = false;
      const n = pictures.lost; if (n) say(`${plural(n, 'card')} ${n === 1 ? 'is' : 'are'} blank, because the picture${n === 1 ? '' : 's'} didn’t load.`, true); else say('');
    } catch { if (me === turn && !over()) say('That didn’t work. Your page is fine, only the image is missing.', true); }
  };
  async function load() {
    pictures = null; img.hidden = true; for (const b of [send, save]) if (b) b.disabled = true; say('Making the image…');
    try { const got = await SNAP.load(cards, stop.signal); if (over()) return; pictures = got; } catch { return; } draw();
  }
  const title = h('input', { name: 'title', maxlength: 60, value: name, autocomplete: 'off', oninput: () => { name = title.value; clearTimeout(timer); timer = setTimeout(draw, 250); if (name.trim() && o.rename) o.rename(name.trim()); links.changed(); } });
  const links = linkBox(p, () => name.trim() || p.name, o.back || '#/');
  sharing = () => { stop.abort(); clearTimeout(timer); sheet.removeEventListener('close', shut); sharing = null; const was = url; setTimeout(() => URL.revokeObjectURL(was), 6e4); };          // saving it can still be going on
  const shut = () => { if (!sheet.open && sharing) sharing(); }; sheet.addEventListener('close', shut);
  dialog('Share this page', h('div', { class: 'snapview' }, view, h('div', { class: 'fields' }, o.top, h('label', {}, 'Title', title), h('div', { class: 'actions' }, phone ? [send, save] : [save, send]), coarse.matches && h('p', { class: 'soft small' }, 'You can also press and hold the image to save it.'), links)));
  load();
}
// A page of a binder. at: which one
function sharePageOf(b, at = pageAt(b.id), name = b.name) {
  const size = S.size(b), n = perPage(size), cards = S.inBinder(b.id), full = ONLY(cards.map(c => Math.floor(c.position / n))), page = full.includes(at) ? at : full[0], slots = Array(n).fill(null);
  for (const c of cards) if (Math.floor(c.position / n) === page) slots[c.position % n] = c;
  sharePage({ name, color: b.color, cols: size.cols, rows: size.rows, slots }, { top: full.length > 1 && h('label', {}, 'Page', h('select', { name: 'page', onchange: e => { sharePageOf(b, Number(e.target.value), sheet.querySelector('[name=title]').value); sheet.querySelector('[name=page]').focus(); } }, full.map(i => h('option', { value: i, selected: i === page }, `Page ${i + 1}`)))) });
}
const linkNot = e => /^(?:PGRST20[25]|42P01)$/.test(e && e.code) ? 'Links to a page aren’t switched on yet.' : plain(e);
const pageUrl = id => `${home()}#/p/${id}`;
// The part of that window about the link. A link always shows the page as it was when the link was made.
function linkBox(p, named, back) {
  const box = h('section', { class: 'also' }), err = h('p', { class: 'error', role: 'alert' }); let made = null;
  const fits = () => THEME.SIZES.some(z => sizeText(z) === sizeText(p)) && p.slots.every(c => !c || c.lang === 'en' && briefOf(c.card_id)), look = () => ({ name: named(), color: p.color, page_cols: p.cols, page_rows: p.rows, cards: p.slots.map(c => c && c.card_id) });
  const same = l => { const x = look(); return l.name === x.name && JSON.stringify([l.page_cols, l.page_rows, l.cards]) === JSON.stringify([x.page_cols, x.page_rows, x.cards]); };
  const draw = () => {
    if (!S.user) return box.replaceChildren(h('h3', {}, 'Or send a link'), h('p', { class: 'soft' }, 'With a free account you can also make a link. Whoever opens it can make their own version of the page.'), h('div', { class: 'actions' }, toAccount('btn quiet', back), toAccount('link', back, 'signin')));
    if (!fits()) return box.replaceChildren(h('h3', {}, 'Or send a link'), h('p', { class: 'soft' }, 'A link to one page only works with English cards from our list, on pages from 2×2 to 4×4. You can still share the whole binder.'));
    if (made) return box.replaceChildren(...[h('h3', {}, 'Anyone with this link can open the page'), linkTools(pageUrl(made.id), made.name, h('button', { class: 'btn quiet', onclick: gone }, 'Delete link')), err, h('p', { class: 'soft small' }, 'It shows the page the way it is now, not what you change later. Your account page has all your links, if you want to delete one.')].flat().filter(Boolean));
    box.replaceChildren(h('h3', {}, 'Or send a link'), h('p', { class: 'soft' }, `Whoever has it sees this page, its title and your name, ${myName()}. They can make their own version, and yours stays the same.`), err, h('div', { class: 'actions' }, h('button', { class: 'btn quiet', onclick: make }, 'Make a link')));
  };
  // The same page twice gets the same link, so there's only one to delete
  const make = async e => {
    const stop = working(e.currentTarget, 'Making a link…'); err.textContent = '';
    try { const x = look(), old = (await S.pageLinks()).find(same); made = old || { ...x, id: await S.linkPage(x) }; draw(); if (sheet.contains(box)) box.querySelector('[data-copy]').focus(); } catch (x) { stop(); err.textContent = linkNot(x); }
  };
  const gone = async e => { const stop = working(e.currentTarget, 'Deleting…'); err.textContent = ''; try { await dropLink(made); made = null; draw(); box.querySelector('button').focus(); } catch (x) { stop(); err.textContent = plain(x); } };
  draw(); if (S.user && !CARDS.ready('en')) CARDS.load('en').then(draw, () => {});
  return Object.assign(box, { changed: () => { if (made && !same(made)) { made = null; draw(); } } });
}
// Deletes a link for good, unless they take that back. after: what to draw again then
async function dropLink(l, after = () => {}) { await S.unlinkPage(l.id); toast('Link deleted. It doesn’t open anymore', ['Undo', () => { S.linkPage(l).then(() => { toast('The link works again'); after(); }, e => toast(linkNot(e))); }]); }

/* ---------- a binder from a theme, with AI ---------- */
// They type a theme, and on the server an AI picks cards out of our own list (supabase/functions/binder-ai). What it sends back
// goes through the rules in js/theme.js again here, so only cards we know get in, and the ones they asked for always do.
// wish: what's in the form. said: which card they meant by a name in the theme, "umbreon vmax" -> its ID, or '' to leave it out.
// draft: the binder it made, until it's saved. These two stay in this browser, so nothing is lost if a try fails or the page closes.
// read: what the theme asks for. job: the try that's going on. bad: why the last one failed. of: whose all of this is.
const ai = { of: 0, wish: null, draft: null, read: null, left: null, job: null, bad: null };
const WISH = { theme: '', cols: 3, rows: 3, pages: 1, budget: '', own: false, must: [], said: {} }, ONLY = list => [...new Set(list)];
const keepAI = () => mem.set('ai', JSON.stringify({ by: ai.of, wish: ai.wish, draft: ai.draft }));
function openAI() {
  const me = S.user ? S.user.id : null; if (ai.of === me) return; let kept = {}; try { kept = JSON.parse(mem.get('ai', '{}')) || {}; } catch {}
  if (kept.by && kept.by !== me) kept = {}; if (ai.job) ai.job.stop.abort();
  Object.assign(ai, { of: me, wish: { ...WISH, ...kept.wish }, draft: kept.draft || null, read: null, left: null, job: null, bad: null });
}
const briefOf = id => CARDS.ready('en') && CARDS.get('en', id) || null;
// What it takes to get a card: nothing if they have it, and null if there's no price for it
function costs() { const own = owned(); return id => own.has('en:' + id) ? 0 : PRICES.worth(briefOf(id)).usd ?? null; }
const NOPE = {
  signin: 'You’re signed out. Sign in and try again. Your theme stays here.', day: 'That was your last try for today. You get new ones within a day.', off: 'Making binders with AI isn’t switched on yet.',
  busy: 'The AI is very busy right now. Try again in a minute.', refused: 'The AI can’t work with this theme. Try other words.', failed: 'That didn’t work this time. Nothing is lost, so you can try again.', wrong: 'Something in there can’t be right. Check your theme and the cards you added.'
};
function whyNot({ why, trouble: t, lost }) {
  if (why === 'trouble') return t.kind === 'room' ? `You asked for ${plural(t.cards, 'card')}, and there ${t.pockets === 1 ? 'is 1 pocket' : `are ${t.pockets} pockets`}. Add pages, or leave some out.` : `The cards you asked for cost about ${usd(t.usd)}, and your limit is ${usd(t.budget)}. Raise it, or leave some out.`;
  if (why === 'month') return `The AI is at its limit for this month. It’s back on ${nextMonth()}.`;
  if (lost) return `${listed(lost.map(id => briefOf(id) ? about(briefOf(id)) : id))} can’t go in, because the AI’s list doesn’t have ${lost.length > 1 ? 'them' : 'it'}. Pick another card.`;
  return NOPE[why] || 'Can’t reach the server. Check your connection and try again.';
}

// Finds one card in a window. fits: cards to show before they type. leave: they can also do without it.
// Gives back its ID, '' to leave it out, or null if they closed the window. It stays open, because there may be another one to ask about.
function pickCard(title, { note, q = '', fits = [], leave } = {}) {
  return new Promise(done => {
    let turn = 0, show = 24, timer; const end = id => { clearTimeout(timer); turn = -1; sheet.removeEventListener('close', shut); repaint = null; done(id); }, shut = () => { if (!sheet.open) end(null); };
    const box = h('input', { type: 'search', value: q, placeholder: 'Charizard 4/102', 'aria-label': 'Card name, set or number', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search', oninput: () => { show = 24; clearTimeout(timer); timer = setTimeout(look, 180); } });
    const say = h('p', { class: 'soft small', role: 'status' }), list = h('ul', { class: 'grid dense' }), more = h('div', { class: 'actions' });
    const prices = () => { for (const el of list.querySelectorAll('[data-cost]')) el.textContent = priceText(briefOf(el.dataset.cost)); };
    const draw = cards => {
      const some = cards.slice(0, show); list.hidden = !some.length;
      list.replaceChildren(...some.map(c => h('li', { class: 'tile' }, h('button', { type: 'button', class: 'open', 'aria-label': `Pick ${label(c)}, ${where(c)}`, onclick: () => end(c.card_id) }, face(c)), h('div', { class: 'meta small' }, h('b', {}, label(c)), h('span', { class: 'soft' }, where(c)), h('span', { 'data-cost': c.card_id })))));
      more.replaceChildren(...[cards.length > show && h('button', { type: 'button', class: 'btn quiet', onclick: () => { show += 24; draw(cards); } }, `Show more (${(cards.length - show).toLocaleString()} left)`)].filter(Boolean));
      PRICES.want(some); prices();
    };
    const look = async () => {
      const me = ++turn, text = box.value.trim(); if (text.length < 2 && !/^n$/i.test(text)) { say.textContent = ''; return draw(fits); }
      try { const r = await SEARCH.find(text, 'en', ''); if (me !== turn) return; say.textContent = !r.cards.length ? 'No cards match that.' : (r.fixed ? `Showing results for ${r.fixed}. ` : r.short ? 'No exact match, so these are the closest. ' : '') + plural(r.cards.length, 'card'); draw(r.cards); }
      catch { if (me === turn) say.textContent = 'Couldn’t load the cards. Check your connection.'; }
    };
    dialog(title, note && h('p', {}, note), h('div', { class: 'toolbar' }, box, leave && h('button', { type: 'button', class: 'btn quiet', onclick: () => end('') }, 'Leave it out')), say, list, more);
    repaint = prices; sheet.addEventListener('close', shut); look(); if (!coarse.matches && !q) box.focus();
  });
}
// The cards a theme names. One that can only be one card is taken. For all the others they say which one it is, because
// another card should never get in without them knowing. Gives back the IDs, or null if they closed the window.
async function pickNamed(named, was = ai.wish.said, keep = said => { ai.wish = { ...ai.wish, said }; keepAI(); }, from = 'theme') {
  let known = was; const out = [], sharp = r => r.cards.length > 0 && !r.short && !r.fixed && !r.ignored.length;
  try {
    for (const { said, sure, longer } of named) {
      const q = longer || said, key = THEME.plain(q); if (Object.hasOwn(known, key)) { out.push(known[key]); continue; }
      const r = await SEARCH.find(q, 'en', ''), good = sharp(r); if (!sure && !(good && r.cards.some(c => THEME.plain(label(c)) === key))) continue;        // "include beaches" isn't about a card
      const id = good && r.cards.length === 1 ? r.cards[0].card_id : await pickCard('Which card do you mean?', { q, leave: true,
        note: good ? `Your ${from} names “${q}”, and that could be ${plural(r.cards.length, 'card')}.` : r.cards.length ? `Your ${from} names “${q}”, but no card is called exactly that. Is it one of these?` : `Your ${from} names “${q}”, but we have no card like that. Search for another one, or leave it out.` });
      if (id === null) return null; known = { ...known, [key]: id }; keep(known); out.push(id);
    }
  } finally { if (sheet.open) sheet.close(); }
  return out.filter(Boolean);
}

// One try, from the theme to a full binder. again: other cards for the one that's open. Locked cards stay in their pockets, and
// the ones they asked for stay in the binder.
async function runAI(again) {
  const from = again ? ai.draft : ai.wish, before = ai.draft, job = { again, says: again ? 'Picking other cards…' : 'Reading your theme…', stop: new AbortController() }, on = () => ai.job === job;
  const ask = async body => { const r = await S.askAI(body, job.stop.signal); if (on() && r.left != null) ai.left = r.left; return r; }, halt = (why, more) => { throw Object.assign(new Error(why), { why, ...more }); };
  Object.assign(ai, { job, bad: null }); render(); if (!again) scrollTo(0, 0);
  try {
    await CARDS.load('en'); const inside = again ? from.slots.filter(Boolean).map(s => s.id) : [], locked = again ? from.slots.flatMap((s, i) => s && s.lock ? [[i, s.id]] : []) : [];
    const wish = must => THEME.request({ ...from, must: must.filter(briefOf), locked, seen: again ? ONLY([...from.seen, ...inside]).slice(-400) : [] }) || halt('wrong');
    // Cards that can't fit, whatever the AI does, are told before it's asked
    const check = async r => { if (r.budget !== null) await PRICES.want(r.must.map(briefOf)); const trouble = THEME.trouble(r, costs()); if (trouble) halt('trouble', { trouble }); return r; };
    let r = await check(wish(from.must)), read = again ? from.read : ai.read && ai.read.theme === r.theme ? ai.read : null; if (!on()) return;
    if (!read) { read = { theme: r.theme, ...await ask({ step: 'read', theme: r.theme }) }; if (!on()) return; ai.read = read; }
    if (!again) {
      const named = await pickNamed(read.named); if (!on()) return; if (!named) { ai.job = null; return render(); }
      r = await check(wish(ONLY([...from.must, ...named]))); if (!on()) return; job.says = 'Picking the cards…'; const el = $('[data-says]'); if (el) el.textContent = job.says;
    }
    const got = await ask({ step: 'fill', ask: read.ask, again: read.again, euro: PRICES.euro(), ...r }); if (!on()) return;
    const n = perPage(r), pages = Array.from({ length: r.pages }, (_, p) => (got.slots || []).slice(p * n, p * n + n)), held = new Set(locked.map(l => l[1]));
    const { slots } = THEME.fill({ request: { ...r, budget: null }, pages, known: id => !!briefOf(id), again: read.again });          // no budget here: the server just made sure of that, with the same prices
    ai.draft = { theme: r.theme, cols: r.cols, rows: r.rows, pages: r.pages, budget: r.budget, own: r.own, must: r.must, seen: r.seen, read: { ask: read.ask, again: read.again }, few: !!got.few, page: again ? from.page : 0,
      slots: slots.map(id => id && { key: S.newId(), id, lock: held.has(id) }), spares: (got.spares || []).filter(briefOf), name: again ? from.name : got.name || r.theme.slice(0, 60), color: again ? from.color : COVERS[(S.binders.length + 3) % 7][0] };
    ai.job = null; keepAI(); const there = route(), here = there.name === 'new' && there.a === 'ai', open = () => { location.hash = '#/new/ai/result'; };
    if (!here) return toast('Your binder is ready', ['See it', open, true]);
    if (there.b === 'result') render(); else open();
    if (again) toast('These are other cards', ['Undo', () => { ai.draft = before; keepAI(); render(); }]);
  } catch (e) {
    if (!on()) return; ai.job = null; ai.bad = { why: e.why, trouble: e.trouble, lost: e.lost }; if (route().name !== 'new') return toast(whyNot(ai.bad)); render(); const el = $('[data-bad]'); if (el) el.scrollIntoView({ block: 'center' });
  }
}
const stopAI = () => { if (!ai.job) return; ai.job.stop.abort(); ai.job = null; render(); };
const badNote = () => ai.bad && h('p', { class: 'error', role: 'alert', 'data-bad': true }, whyNot(ai.bad), ai.bad.why === 'signin' && [' ', h('a', { href: '#/account', onclick: () => comeBack('#/new/ai') }, 'Sign in')]);

// #/new/ai is the form, and #/new/ai/result the binder that came out
function aiPage(step) {
  openAI(); if (step === 'result' && ai.draft) return draftPage(); if (step) history.replaceState(null, '', '#/new/ai');
  return ai.job && !ai.job.again ? makingPage() : wishPage();
}
const sizeField = (now, pick) => h('fieldset', {}, h('legend', {}, 'Page size, across × down'), h('div', { class: 'sizes' }, THEME.SIZES.map(z => h('label', { class: 'size' }, h('input', { type: 'radio', name: 'size', value: sizeText(z), checked: sizeText(z) === sizeText(now), onchange: () => pick(z) }), miniPage(z), h('b', {}, sizeText(z)), h('span', { class: 'soft small' }, perPage(z) + '-pocket')))));
// The cards they picked to be in it. asked: gives [[ID, takes it out]]. put: adds one. paint: when there's another one, or one less.
function mustField(asked, put, paint) {
  const list = h('ul', { class: 'lines' }), add = h('button', { type: 'button', class: 'btn quiet', onclick: async () => { const id = await pickCard('Add a card'); if (sheet.open) sheet.close(); if (id) { put(id); draw(); paint(); } } }, 'Add a card');
  const draw = () => {
    if (!CARDS.ready('en')) { list.hidden = true; if (asked().length) CARDS.load('en').then(() => { if (list.isConnected) { draw(); paint(); } }, () => {}); return; }
    list.replaceChildren(...asked().map(([id, drop]) => { const c = briefOf(id); return c && h('li', {}, face(c), h('span', {}, h('b', {}, label(c)), h('span', { class: 'soft small' }, where(c))), h('button', { type: 'button', class: 'x', 'aria-label': `Take out ${label(c)}, ${where(c)}`, onclick: () => { drop(); draw(); paint(); add.focus(); } }, icon(I.close))); }).filter(Boolean)); list.hidden = !list.childElementCount;
  };
  return { el: h('fieldset', {}, h('legend', {}, 'Cards it must include'), list, add), draw };
}
function wishPage() {
  const set = patch => { ai.wish = { ...ai.wish, ...patch }; keepAI(); }, w = ai.wish, preview = h('div', { class: 'preview', 'aria-hidden': 'true' }, h('i'), h('i')), sum = h('p', { class: 'sum', role: 'status' });
  // The ones they picked, and the ones they said their theme means. Taking one of those out means they'll be asked again.
  const asked = () => { const { must, said } = ai.wish; return [...must.map(id => [id, () => set({ must: ai.wish.must.filter(x => x !== id) })]), ...Object.entries(said).filter(([, id]) => id && !must.includes(id)).map(([k, id]) => [id, () => { const { [k]: _, ...rest } = ai.wish.said; set({ said: rest }); }])]; };
  const paint = () => {
    const w = ai.wish, cards = asked().map(([id]) => briefOf(id)).filter(Boolean), room = w.cols * w.rows * w.pages;
    const front = cover({ name: w.theme.trim() || 'Your theme', color: COVERS[(S.binders.length + 3) % 7][0], page_cols: w.cols, page_rows: w.rows }, []); front.querySelector('.stats').remove(); preview.firstElementChild.replaceWith(front); preview.lastElementChild.replaceWith(miniPage(w, i => cards[i] && face(cards[i], 'low', true)));
    sum.textContent = `${plural(w.pages, 'page')}, up to ${plural(room, 'card')}`;
  };
  const { el: musts, draw: drawMusts } = mustField(asked, id => set({ must: ONLY([...ai.wish.must, id]) }), paint);
  const theme = h('textarea', { name: 'theme', rows: 3, required: true, maxlength: THEME.MAX.theme, placeholder: 'cozy sleeping Pokémon', 'aria-describedby': 'theme-tip', value: w.theme, oninput: () => { set({ theme: theme.value, said: {} }); drawMusts(); paint(); } });
  const count = h('input', { id: 'pages', name: 'pages', type: 'number', min: 1, max: THEME.MAX.pages, step: 1, required: true, inputmode: 'numeric', value: w.pages, oninput: () => pagesTo(count.value, true) });
  const pagesTo = (n, typing) => { n = Math.min(THEME.MAX.pages, Math.max(1, parseInt(n, 10) || 1)); if (!typing) count.value = n; set({ pages: n }); paint(); }, step = (by, sign, name) => h('button', { type: 'button', class: 'btn quiet', 'aria-label': name, onclick: () => pagesTo(ai.wish.pages + by) }, sign);
  const budget = h('input', { name: 'budget', type: 'number', min: 0, max: THEME.MAX.budget, step: '0.01', inputmode: 'decimal', placeholder: 'No limit', value: w.budget, oninput: () => set({ budget: budget.value }) });
  const go = S.user ? h('button', { class: 'btn' }, ai.bad ? 'Try again' : 'Create binder') : h('a', { class: 'btn', href: '#/account', onclick: () => comeBack('#/new/ai') }, 'Sign in to create it');
  main.replaceChildren(...[back('#/new', 'New binder'), h('h1', {}, 'Create with AI'), h('p', { class: 'soft' }, 'Describe a theme, and an AI picks cards that fit and arranges them.'),
    ai.draft && h('div', { class: 'note' }, h('p', {}, `${ai.draft.name} isn’t saved yet.`), h('a', { class: 'btn quiet', href: '#/new/ai/result' }, 'Open it')),
    h('form', { class: 'make wish', onsubmit: e => { e.preventDefault(); if (!theme.value.trim()) { theme.value = ''; return theme.reportValidity(); } if (S.user) runAI(); } }, preview, h('div', { class: 'fields' },
      h('div', { class: 'field' }, h('label', {}, 'Theme', theme), h('p', { class: 'soft small', id: 'theme-tip' }, 'To have a certain card in it, name it, like “all-blue ocean page, include Umbreon VMAX 215/203”.')),
      sizeField(w, z => { set(z); paint(); }),
      h('div', { class: 'howmany' }, h('label', { for: 'pages' }, 'Pages'), h('div', {}, step(-1, '−', 'One page less'), count, step(1, '+', 'One page more'))),
      musts,
      h('div', { class: 'field' }, h('label', {}, 'Most it may cost, in US dollars', budget), h('p', { class: 'soft small' }, 'Cards you already have don’t count.')),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'own', checked: w.own, onchange: e => set({ own: e.target.checked }) }), h('span', {}, 'Only use cards I have', h('span', { class: 'soft small' }, 'Cards it must include go in anyway.'))),
      badNote(), h('p', { class: 'soft small' }, 'Your theme is sent to OpenAI, the company behind the AI. ', h('a', { href: 'privacy.html' }, 'Privacy'), ai.left != null && ` You have ${ai.left === 1 ? '1 try' : `${ai.left} tries`} left today.`),
      h('div', { class: 'actions stick' }, sum, go)))].filter(Boolean));
  drawMusts(); paint(); CARDS.load('en').catch(() => {});
}
// While it's being made: an empty binder with the pages they asked for
function makingPage() {
  const { cols, rows, theme } = ai.wish, color = COVERS[(S.binders.length + 3) % 7][0], half = () => h('div', { class: 'half' }, h('div', { class: 'sheet' }, Array.from({ length: cols * rows }, (_, i) => h('div', { class: 'pocket', style: { '--i': i } }))));
  main.replaceChildren(h('h1', {}, 'Making your binder'), h('p', { class: 'soft' }, `“${theme.trim()}”`), h('div', { class: 'reader making' }, h('div', { class: `book ${material(color)}` + (wide.matches ? ' two' : ''), 'aria-hidden': 'true', style: { '--c': cols, '--r': rows, '--cover': color } }, h('div', { class: 'stage' }, half(), wide.matches && half(), h('div', { class: 'rings' }, ['14%', '50%', '86%'].map(top => h('i', { style: { top } })))))),
    h('div', { class: 'waiting' }, h('p', { role: 'status', 'data-says': true }, ai.job.says), h('p', { class: 'soft small' }, 'This can take up to a minute. You can keep using the rest of the site.'), h('button', { class: 'btn quiet', onclick: stopAI }, 'Cancel')));
}

// What isn't saved yet is the binder from the form, or the page from the chat. Both have the same windows for a card.
// d: the one it's about. keep: remembers it in this browser. later: when the AI could change it.
const DRAFT = { get d() { return ai.draft; }, set d(x) { ai.draft = x; }, keep: keepAI, it: 'binder', later: 'when you regenerate', done: () => { ai.draft = null; ai.wish = { ...WISH }; ai.read = null; } };
// The cards of the draft, as if they were in a binder. own: the card of theirs that this one is, if they have it.
function draftCards(d = ai.draft) {
  const mine = new Map(), odd = c => !!(c.finish || c.grader); for (const c of has(S.cards).sort((a, b) => odd(a) - odd(b))) if (c.lang === 'en') mine.set(c.card_id, [...mine.get(c.card_id) || [], c]);
  return d.slots.flatMap((s, position) => {
    const c = s && briefOf(s.id); if (!c) return []; const own = (mine.get(s.id) || []).shift();
    return [{ ...c, ...own && { finish: own.finish, grader: own.grader, grade: own.grade, custom_usd: own.custom_usd }, id: s.key, position, lock: s.lock, own }];
  });
}
// Changes the draft, says so, and can take it back
function tweak(text, fn, k = DRAFT) {
  const was = JSON.stringify(k.d); if (k.before) k.before(was); fn(k.d); k.keep(); render();
  if (text) toast(text, ['Undo', () => { if (k.undo) return k.undo(); k.d = JSON.parse(was); k.keep(); render(); }]);
}
// Puts a card they picked themselves in a pocket. It's locked, so it's still there after "Regenerate".
async function fillPocket(at, k = DRAFT) {
  const d = k.d, old = d.slots[at], inside = new Set(d.slots.map(s => s && s.id)), c = old && briefOf(old.id);
  const id = await pickCard(c ? `Swap ${label(c)}` : 'Add a card', { fits: d.spares.filter(x => !inside.has(x)).map(briefOf), note: d.spares.some(x => !inside.has(x)) && 'These fit your theme too. Or search for any other card.' }); if (sheet.open) sheet.close(); if (!id || k.d !== d) return;
  if (inside.has(id) && !d.read.again) return toast(`${label(briefOf(id))} is in this ${k.it} already`);
  tweak(c ? `Swapped ${label(c)} for ${label(briefOf(id))}` : `Added ${label(briefOf(id))}`, d => { d.slots[at] = { key: S.newId(), id, lock: true }; if (old) { d.must = d.must.filter(x => x !== old.id); d.spares = ONLY([...d.spares, old.id]); } }, k); PRICES.want([briefOf(id)]);
}
async function openDraft(c, k = DRAFT) {
  await listFor(c); const d = k.d, at = c.position, big = art(c), [, price] = cardPrices({ ...c }, big), act = (text, fn) => () => { sheet.close(); tweak(text, fn, k); }, key = VERSIONS.clean(c.finish);
  dialog(label(c), h('div', { class: 'cardview' }, big, h('div', { class: 'fields' }, facts(c, true), price, !c.grader && h('p', { class: 'soft small' }, `That’s for the ${key ? VERSIONS.words(key) : 'regular'} version. ${PRICES.source} doesn’t say which condition.`),
    h('p', {}, c.own ? 'You have this card.' : 'You don’t have this card yet.', d.must.includes(c.card_id) ? ` You asked for it, so it stays ${k.later}.` : c.lock ? ` It’s locked, so it stays in this pocket ${k.later}.` : ''),
    h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => fillPocket(at, k) }, 'Swap'),
      h('button', { class: 'btn quiet', onclick: act(c.lock ? `Unlocked ${label(c)}` : `Locked ${label(c)}`, d => { d.slots[at].lock = !c.lock; }) }, c.lock ? 'Unlock' : 'Lock'),
      h('button', { class: 'btn quiet', onclick: () => { ui.moving = c.id; sheet.close(); render(); } }, 'Move'),
      h('button', { class: 'btn bad', onclick: act(`Removed ${label(c)}`, d => { d.slots[at] = null; d.must = d.must.filter(x => x !== c.card_id); }) }, 'Remove')))));
}
// What tapping and dragging do there (see HANDS)
const draftHands = (d, cards, k = DRAFT) => ({ free: d.slots.indexOf(null), knows: id => cards.some(c => c.id === id), open: c => openDraft(c, k), fill: at => fillPocket(at, k), move: (id, pos) => {
  const from = d.slots.findIndex(s => s && s.key === id), a = cards.find(c => c.id === id), b = cards.find(c => c.position === pos); ui.moving = null; if (from === pos) return render();
  tweak(b ? `Swapped ${label(a)} and ${label(b)}` : `Moved ${label(a)}`, d => { [d.slots[from], d.slots[pos]] = [d.slots[pos], d.slots[from]]; }, k);
} });
// Why pockets are empty
const emptyWhy = (d, empty) => `${empty === 1 ? '1 pocket is' : `${empty} pockets are`} empty, because ${d.own ? 'you don’t have more cards that fit' : d.budget !== null ? `there’s nothing else that fits and stays within ${usd(d.budget)}` : 'no other cards fit well'}. Tap one to put a card in yourself.`;
const movingNote = (moving, single) => h('div', { class: 'note' }, h('p', {}, `Tap the pocket where ${label(moving)} should go.${single ? '' : ' Turn pages to go further.'}`), h('button', { class: 'btn quiet', onclick: () => { ui.moving = null; render(); } }, 'Cancel'));
function draftPage() {
  const d = ai.draft, size = { cols: d.cols, rows: d.rows }, job = ai.job;
  if (!CARDS.ready('en')) {
    main.replaceChildren(h('p', { class: 'soft', role: 'status' }, 'Opening your binder…')); const here = location.hash;
    return CARDS.load('en').then(() => { if (location.hash === here) render(); }, () => { if (location.hash === here) main.replaceChildren(h('p', { class: 'error' }, 'Couldn’t load the cards. Check your connection.'), h('button', { class: 'btn', onclick: render }, 'Try again')); });
  }
  const cards = draftCards(), moving = cards.find(c => c.id === ui.moving), empty = d.slots.length - cards.length; if (!moving) ui.moving = null;
  const hands = draftHands(d, cards);
  const list = onPage(cards, size, { count: d.pages, now: () => d.page, open: c => openDraft(c) }), sums = h('section', { class: 'value' }), locks = cards.filter(c => c.lock).length;
  const el = book({ id: 'ai', color: d.color, page_cols: d.cols, page_rows: d.rows }, cards, { hands, pages: d.pages, page: () => d.page, setPage: p => { d.page = p; keepAI(); list.paint(); } }); if (job) el.inert = true;
  const why = !cards.length ? d.own ? 'None of your cards fit this theme. Try other words, or let it use cards you don’t have.' : 'No cards fit this theme. Try other words.' : emptyWhy(d, empty);
  main.replaceChildren(...[h('div', { class: 'binder-head alone' }, back('#/new/ai', 'Change the theme'), h('div', { class: 'title' }, h('h1', {}, d.name), h('p', { class: 'soft idea' }, `“${d.theme}”`))),
    d.few && empty > 0 && h('div', { class: 'note' }, h('p', {}, why)),
    moving && movingNote(moving),
    el, cards.length > 0 && h('p', { class: 'hint soft small' }, `${coarse.matches ? 'Tap a card to swap, lock or remove it. Press and hold one to drag it.' : 'Click a card to swap, lock or remove it. Drag one to move it.'}`),
    h('div', { class: 'toolbar mid' }, h('label', {}, 'Page size', h('select', { name: 'layout', disabled: !!job, onchange: e => {
      const to = THEME.SIZES[e.target.selectedIndex], { slots, pages } = THEME.reflow(d.slots, to); tweak(`Now ${sizeText(to)}, on ${plural(pages, 'page')}`, d => { Object.assign(d, to, { slots, pages, page: Math.min(pages - 1, Math.floor(d.page * perPage(size) / perPage(to))) }); });
    } }, THEME.SIZES.map(z => h('option', { selected: sizeText(z) === sizeText(d) }, sizeText(z)))))),
    list, sums, badNote(),
    h('div', { class: 'actions stick two' }, job ? [h('p', { class: 'sum', role: 'status', 'data-says': true }, job.says), h('button', { class: 'btn quiet', onclick: stopAI }, 'Cancel')]
      : [h('p', { class: 'sum' }, [locks && `${locks} locked`, ai.left != null && `${ai.left === 1 ? '1 try' : `${ai.left} tries`} left today`].filter(Boolean).join(', ')), h('button', { class: 'btn quiet', onclick: () => runAI(true) }, 'Regenerate'), h('button', { class: 'btn', disabled: !cards.length, onclick: () => saveDraft(cards) }, 'Save binder')])].filter(Boolean));
  paintPages = () => { list.paint(); sums.replaceChildren(...draftValue(cards, d)); }; PRICES.want(cards); paintPages();
}
// What the whole draft goes for, what they have of it, and what's left to buy
function draftValue(cards, d) {
  if (!cards.length) return []; const all = PRICES.sum(cards), own = PRICES.sum(cards.filter(c => c.own)), buy = PRICES.sum(cards.filter(c => !c.own)), late = PRICES.waiting(cards), n = cards.filter(c => c.own).length, over = d.budget !== null && buy.usd - d.budget;
  const tile = (name, sum, note) => h('div', {}, h('dt', {}, name), h('dd', {}, sum.counted ? money(sum) : late ? 'Checking…' : 'No price'), h('dd', { class: 'soft small' }, note, sum.none > 0 && !late && h('p', {}, leftOut(sum))));
  return [h('h2', {}, 'Value', h('span', {}, late ? 'Updating prices…' : all.at ? `Updated ${ago(all.at)}` : '')),
    h('dl', {}, tile(d.talked ? 'Whole page' : 'Whole binder', all, h('p', {}, plural(cards.length, 'card'))), n > 0 && tile('Cards you have', own, h('p', {}, plural(n, 'card'))), n < cards.length && !d.bare && tile('Cards to buy', buy, [h('p', {}, plural(cards.length - n, 'card')), over !== false && h('p', { class: over > .004 ? 'error' : '' }, over > .004 ? `${usd(over)} over your limit of ${usd(d.budget)}` : `Within your limit of ${usd(d.budget)}`)])),
    h('p', { class: 'soft small' }, `In US dollars, for ungraded cards in the regular version${cards.some(c => c.own && (c.finish || c.grader)) ? ', or the one you have' : ''}. ${PRICES.shops} prices via ${PRICES.source}, which doesn’t say which condition they’re for.${all.about ? ' ≈ is turned from euros into dollars.' : ''}`)];
}
// Saves it as a new binder. A page can also go into one that's there already, after its last page, if the pages have the same
// size. Not into a binder for a set, because that's for the cards of that set.
function saveDraft(cards, k = DRAFT) {
  const d = k.d, mine = cards.filter(c => c.own), look = { name: d.name, color: d.color }, per = perPage(d), next = b => { const last = S.inBinder(b.id).at(-1); return last ? Math.floor(last.position / per) + 1 : 0; };
  const fits = k === DRAFT ? [] : S.binders.filter(b => b.id !== d.binder && sizeText(S.size(b)) === sizeText(d) && !(b.goal && b.goal.set)); if (d.into && !fits.some(b => b.id === d.into.id)) d.into = null; let come = d.own, to = d.into ? d.into.id : '';
  const name = h('label', {}, 'Name', h('input', { name: 'name', required: true, maxlength: 60, value: look.name, autocomplete: 'off' }));
  const covers = h('fieldset', { class: 'swatches' }, h('legend', {}, 'Cover'), COVERS.map(([c, tex, name]) => h('label', { class: tex, style: { '--cover': c } }, h('input', { type: 'radio', name: 'color', value: c, checked: c === look.color, 'aria-label': `${name} ${tex}`, onchange: () => { look.color = c; } }), h('i'), tex[0].toUpperCase() + tex.slice(1))));
  const spot = fits.length > 0 && !d.binder && h('select', { name: 'to', disabled: !!d.into, onchange: e => { to = e.target.value; swap(); } }, h('option', { value: '' }, 'A new binder'), fits.map(b => h('option', { value: b.id, selected: b.id === to }, `${b.name}, as page ${(d.into ? d.into.at / per : next(b)) + 1}`)));
  const swap = () => { name.hidden = covers.hidden = !!to; name.firstElementChild.disabled = !!to; go.textContent = to ? 'Save page' : 'Save binder'; };
  const go = h('button', { class: 'btn' }, 'Save binder'), bad = h('p', { class: 'error', role: 'alert', hidden: true });
  const form = h('form', { class: 'fields', onsubmit: async e => {
    e.preventDefault(); look.name = form.elements.name.value.trim(); if (!to && !look.name) return form.elements.name.focus();
    go.disabled = true; go.textContent = 'Saving…'; bad.hidden = true;
    // The draft only goes away once all of it is saved. d.binder: the one a try that failed was making. Maybe it's there, or half
    // of it. d.into: the binder that was there already, and the pocket the page starts at.
    try {
      if (d.binder || d.into) await S.load();
      if (to) { d.into = d.into || { id: to, at: next(fits.find(b => b.id === to)) * per }; k.keep(); }
      else if (!S.binders.some(b => b.id === d.binder)) { const { binder, saved } = S.addBinder({ ...look, page_cols: d.cols, page_rows: d.rows, goal: { ai: true } }); d.binder = binder.id; k.keep(); try { await saved; } catch (e) { S.binders = S.binders.filter(b => b.id !== d.binder); throw e; } }
      else S.updateBinder(d.binder, { ...look, page_cols: d.cols, page_rows: d.rows }).catch(() => {});
      // A card can only be in one binder. The ones they have come along, or stay where they are and are still needed here.
      const id = to || d.binder, at = to ? d.into.at : 0, there = new Map(S.inBinder(id).map(c => [c.position - at, c.card_id])), left = cards.filter(c => there.get(c.position) !== c.card_id), moved = left.filter(c => come && c.own), rest = left.filter(c => !moved.includes(c));
      await Promise.all([moved.length && S.placeCards(id, moved.map(c => [c.own.id, at + c.position])), rest.length && S.addCards(id, rest.map(c => ({ ...briefOf(c.card_id), at: at + c.position, missing: true }))).saved]);
      const into = to && S.binders.find(b => b.id === to); if (k.d === d) { k.done(); k.keep(); } sheet.close(); useBinder(id); keepPage(id, at / per); location.hash = '#/binder/' + id; toast(into ? `Saved as page ${at / per + 1} of ${into.name}` : `Saved ${look.name}`);
    } catch { go.disabled = false; go.textContent = 'Try again'; bad.textContent = `That didn’t work. Your ${k.it} is still here, so you can try again.`; bad.hidden = false; if (spot) spot.disabled = true; }
  } },
    spot && h('label', {}, 'Where', spot), name,
    mine.length > 0 && h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'move', checked: come, onchange: e => { come = e.target.checked; } }), h('span', {}, mine.length === 1 ? 'Move in the one you already have' : `Move in the ${mine.length} you already have`, h('span', { class: 'soft small' }, `${mine.length === 1 ? 'It leaves the binder it’s in now. If not, it’s' : 'They leave the binders they’re in now. If not, they’re'} marked as still needed here.`))),
    covers,
    bad, h('div', { class: 'actions' }, go));
  swap(); dialog(`Save this ${k.it}`, form);
}

/* ---------- a page, designed in a chat ---------- */
// They say what the page should look like, and after that what should change. On the server an AI works out what a message is
// about, and picks cards out of our own list (supabase/functions/page-ai). Which pockets change is up to the rules in
// js/theme.js, there and here again, so the rest of the page always stays as it was.
// start: what's in the form before there's a page. page: the page, until it's saved. talk: what was said, [{ who, text, more }].
// past: the pages before this one, to go back to. typed: a message that isn't sent yet. All of these stay in this browser.
// job: the message that's being worked on. bad: why that one failed. of: whose all of this is, null for a guest.
// left, later: messages left today and this month. tries: { pages, changes }, what a guest has left today.
const chat = { of: 0, start: null, page: null, talk: [], past: [], typed: '', job: null, bad: null, left: null, later: null, tries: null, all: false };
const START = { cols: 3, rows: 3, must: [], say: '' };
// A guest's page has a place of its own, so it never replaces the one of someone who signed out here.
function keepChat() {
  if (chat.of === 0) return;          // it's nobody's: the account was just deleted
  const all = JSON.stringify({ by: chat.of, start: chat.start, page: chat.page, talk: chat.talk.slice(-40), past: chat.past.slice(-20), typed: chat.typed });
  if (chat.of) mem.set('chat', all); else mem.set('chat-guest', all);
}
const keptChat = (key, by) => { let kept = {}; try { kept = JSON.parse(mem.get(key, '{}')) || {}; } catch {} return (kept.by || null) === by ? kept : {}; };
function openChat() {
  const me = S.user ? S.user.id : null; if (chat.of === me) return; if (chat.job) chat.job.stop.abort();
  // Whoever signs in takes along what they made as a guest. If their account had a page here that isn't saved, Undo goes back to it.
  const guest = keptChat('chat-guest', null), mine = me ? keptChat('chat', me) : {}, wrote = guest.start && (guest.start.say || guest.start.must.length), came = me && (guest.page || wrote);
  const kept = !me ? guest : guest.page ? { ...guest, past: [...mine.past || [], ...mine.page ? [JSON.stringify(mine.page)] : [], ...guest.past || []] } : wrote ? { ...mine, start: guest.start } : mine;
  Object.assign(chat, { of: me, start: { ...START, ...kept.start }, page: kept.page || null, talk: kept.talk || [], past: kept.past || [], typed: kept.typed || '', job: null, bad: null, left: null, later: null, tries: null, all: false });
  const last = chat.talk.at(-1); if (last && last.who === 'me' && !last.quiet) { chat.talk.pop(); chat.typed = chat.typed || last.text; }          // left while that one was still being worked on
  if (came) { keepChat(); mem.set('chat-guest', '{}'); }
}
const PAGE = { get d() { return chat.page; }, set d(x) { chat.page = x; }, keep: keepChat, it: 'page', later: 'when you ask for changes', before: was => { chat.past.push(was); }, undo: () => undoPage(), done: () => Object.assign(chat, { page: null, talk: [], past: [], typed: '', bad: null }) };
// The page the way the rules and the server know it, and back
const wire = d => ({ theme: d.theme, cols: d.cols, rows: d.rows, slots: d.slots.map(s => s && s.id), locked: d.slots.flatMap((s, i) => s && s.lock ? [i] : []), must: d.must, budget: d.budget, own: d.own, without: d.without, seen: d.seen.slice(-300) });
function unwire(d, p) { const had = new Map(d.slots.filter(Boolean).map(s => [s.id, s])); return { ...d, theme: p.theme, cols: p.cols, rows: p.rows, must: p.must, budget: p.budget, own: p.own, without: p.without, slots: p.slots.map(id => id && (had.get(id) || { key: S.newId(), id, lock: false })) }; }
const newPage = ({ cols, rows, must }) => ({ talked: true, theme: '', cols, rows, pages: 1, page: 0, slots: Array(cols * rows).fill(null), must, spares: [], budget: null, own: false, without: [], seen: [], ask: null, read: { again: false }, name: '', color: COVERS[(S.binders.length + 3) % 7][0] });

const nextMonth = () => { const now = new Date(); return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' }); };
// What a guest needs an account for. to: where they are once they're signed in.
const toAccount = (look, to = '#/page', way = 'signup') => h('a', { class: look, href: '#/account', onclick: () => { mode = way; comeBack(to); } }, way === 'signup' ? 'Create a free account' : 'I already have an account');
const askAccount = (title, text, ...more) => dialog(title, h('p', {}, text), h('div', { class: 'actions' }, toAccount('btn', '#/page/save'), ...more), toAccount('link', '#/page/save', 'signin'));
const needsAccount = () => !S.user && !!chat.bad && ['day', 'guests', 'signin'].includes(chat.bad.why);
function chatNot({ why, trouble: t, lost }) {
  const first = !chat.page, stays = first ? '' : ' Your page is still here.';
  if (!S.user && ['day', 'guests', 'signin'].includes(why)) return `${why === 'day' ? `You’ve used your free ${first ? 'pages' : 'changes'} for today.` : why === 'guests' ? 'The free tries for people without an account are used up for now.' : 'This only works with an account here.'} With a free account you can go on right away.${first ? ' What you typed stays here.' : stays}`;
  if (why === 'trouble') return t.kind === 'none' ? (t.own ? 'You don’t have cards that fit this.' : 'No cards fit this. Try other words.') + (first ? '' : ' So the page stayed as it was.')
    : t.kind === 'room' ? `${plural(t.cards, 'card')} would have to be on it, and there ${t.pockets === 1 ? 'is 1 pocket' : `are ${t.pockets} pockets`}. Take a bigger page, or leave some out.` : `The cards that have to stay cost about ${usd(t.usd)}, and the limit is ${usd(t.budget)}. Raise it, or take one of them out.`;
  if (why === 'day') return `That was your last message for today. You get new ones within a day.${stays}`;
  if (why === 'person') return `You’ve used all your messages for this month. You get new ones on ${nextMonth()}.${stays}`;
  if (why === 'signin') return `You’re signed out. Sign in and try again.${stays}`;
  if (why === 'refused') return 'The AI can’t help with that. Try other words.';
  if (why === 'wrong' && !lost) return 'Something in there can’t be right. Try other words.';
  return whyNot({ why, trouble: t, lost });
}

// Sends a message. again: the same one once more, after it went wrong, with what the server already made of it.
async function tell(say, again) {
  say = say.replace(/\s+/g, ' ').trim(); if (!say || chat.job) return; const first = !chat.page;
  if (!first && /^(?:undo|undo (?:that|it|this|the last one)|go back)[.!]*$/i.test(say)) { chat.typed = ''; return chat.past.length ? undoPage() : (render(), toast('There’s nothing to undo')); }
  const from = chat.page || newPage(chat.start), ids = wire(from).slots, job = { say, says: first ? 'Reading your idea…' : 'Reading your message…', busy: [], heard: again && again.heard, said: again && again.said || {}, stop: new AbortController() }, on = () => chat.job === job;
  const ask = async body => { const r = await S.askAI(body, job.stop.signal, 'page-ai'); if (on() && r.left != null) { chat.left = r.left; chat.later = r.later; } if (on() && r.tries) chat.tries = r.tries; return r; }, halt = (why, more) => { throw Object.assign(new Error(why), { why, ...more }); };
  if (chat.bad && !again && !first) chat.talk.pop();          // the one that failed makes room for this one
  if (!first && !again) chat.talk.push({ who: 'me', text: say }); Object.assign(chat, { job, bad: null, typed: '' }); keepChat(); if (coarse.matches && document.activeElement) document.activeElement.blur(); render(); if (first) scrollTo(0, 0); else seeAnswer();
  try {
    await CARDS.load('en');
    const got = job.heard || await ask({ step: 'hear', page: wire(from), say, chat: (first ? [] : chat.talk.slice(0, -1)).slice(-6).map(m => ({ who: m.who, text: m.text })) }); if (!on()) return; job.heard = got;
    const picked = await pickNamed(got.named, job.said, x => { job.said = x; }, 'message'); if (!on()) return; if (!picked) return stopChat();

    // What code can do by itself: the rules, taking cards out, moving them, another size, and putting in the ones they named.
    // The server can't know which cards a guest has, so that rule isn't one for them, and they're told.
    const unseen = !S.user && got.rules.own === true, rules = unseen ? { ...got.rules, own: false } : got.rules;
    let p = { ...THEME.page(wire(from)), theme: got.theme, ...rules }, pockets = got.pockets.filter(i => !THEME.held(p, i)), smaller = 0; const pictured = picked.filter(briefOf);
    p.slots = p.slots.map((id, i) => got.clear.includes(i) && !THEME.held(p, i) ? null : id); for (const [a, b] of got.moves) p = THEME.swap(p, a, b);
    if (got.size) {
      const r = THEME.resize(p, got.size); if (!r) halt('trouble', { trouble: { kind: 'room', cards: p.slots.filter((_, i) => THEME.held(p, i)).length, pockets: got.size.cols * got.size.rows } });
      pockets = ONLY([...pockets.map(i => p.slots[i] ? r.slots.indexOf(p.slots[i]) : -1).filter(i => i >= 0), ...r.slots.length > p.slots.length ? r.slots.flatMap((id, i) => id ? [] : [i]) : []]); smaller = r.gone.length; p = r;
    }
    if (first) p.must = ONLY([...p.must, ...pictured]);
    else if (pictured.length) {
      const was = p.slots, put = THEME.place(p, pictured, pockets); if (!put) halt('trouble', { trouble: { kind: 'room', cards: p.slots.filter((_, i) => THEME.held(p, i)).length + pictured.length, pockets: p.slots.length } });
      p = put; pockets = pockets.filter(i => p.slots[i] === was[i]);
    }
    // Then the AI picks other cards, if any are needed. If the message didn't say what they should be like, the last words that did still count.
    const words = got.ask && Object.entries(got.ask).some(([k, list]) => k !== 'only' && list.length) ? got.ask : from.ask || got.ask; let out = null, same = 0;
    if (first || pockets.length || got.arrange || p.own || p.budget !== null || p.without.length) {
      job.says = 'Picking the cards…'; job.busy = first ? [] : got.arrange ? p.slots.flatMap((id, i) => id && !p.locked.includes(i) ? [i] : []) : pockets; if (route().name === 'page') render();
      out = await ask({ step: 'page', page: p, say, change: { pockets, arrange: got.arrange, ask: words }, euro: PRICES.euro() }); if (!on()) return;
      // Checked here once more: nothing else may have changed, and every card is one we know
      const next = THEME.page({ ...p, slots: out.slots }), may = new Set(out.open), held = p.slots.filter((_, i) => THEME.held(p, i));
      if (!next || !next.slots.every((id, i) => (id === p.slots[i] || may.has(i) && !p.locked.includes(i)) && (!id || briefOf(id))) || !held.every(id => next.slots.includes(id)) || !p.must.every(id => next.slots.includes(id))) halt('failed');
      same = pockets.filter(i => p.slots[i] && p.slots[i] === next.slots[i]).length; p = { ...p, slots: next.slots };
    }

    const page = unwire(from, p), now = p.slots, gone = ids.filter(id => id && !now.includes(id)), changed = gone.length || now.some((id, i) => id !== ids[i]) || p.cols !== from.cols, empty = now.filter(id => !id).length;
    Object.assign(page, { ask: words, seen: ONLY([...from.seen, ...gone]).slice(-300), spares: ONLY([...(out && out.spares || []), ...from.spares]).filter(id => briefOf(id) && !now.includes(id)).slice(0, 40), name: (first || out && out.open.length === now.length) && out.name || from.name || say.slice(0, 60) });
    const stuck = got.stuck.map(i => from.slots[i]).filter(Boolean), stay = stuck.map(s => briefOf(s.id)).filter(Boolean).map(label), wanted = pockets.length || got.arrange;
    const text = unseen && !changed ? 'I can’t see which cards you have without an account, so the page stayed as it was.' : !first && wanted && !changed ? 'I couldn’t find other cards that fit, so the page stayed as it was.' : out && out.why || got.reply || (changed ? rules.budget != null ? `Everything on it fits within ${usd(rules.budget)} now.` : 'Done.' : rules.budget != null ? `Everything on it already fits within ${usd(rules.budget)}.` : rules.own ? 'You already have every card on it.' : 'Okay.');
    const more = [unseen && changed && 'I can’t see which cards you have without an account, so these can be any cards.', stay.length && `${listed(stay)} stayed, because ${stay.length === 1 ? stuck[0].lock ? 'it’s locked' : 'you asked for it' : 'they’re locked or you asked for them'}.`, changed && !got.arrange && same > 0 && `${plural(same, 'card')} stayed, because I couldn’t find another one that fits.`, smaller > 0 && `${plural(smaller, 'card')} had to go, because the page is smaller.`, out && out.few && empty > 0 && emptyWhy(page, empty)].filter(Boolean);
    if (first) chat.talk = [{ who: 'me', text: say }]; else if (changed || JSON.stringify(wire(page)) !== JSON.stringify(wire(from))) chat.past.push(JSON.stringify(from));
    chat.talk.push({ who: 'ai', text, ...more.length && { more } }); Object.assign(chat, { page, job: null, start: { ...START } }); keepChat();
    if (route().name === 'home' && !sheet.open) render(); if (route().name !== 'page') return toast('Your page is ready', ['See it', () => { location.hash = '#/page'; }, true]); render(); if (first) scrollTo(0, 0); else seeAnswer();
  } catch (e) {
    if (!on()) return; chat.job = null; chat.bad = { say, heard: job.heard, said: job.said, why: e.why, trouble: e.trouble, lost: e.lost }; keepChat();
    if (route().name === 'home' && !sheet.open) render(); if (route().name !== 'page') return toast(chatNot(chat.bad)); render(); const el = $('[data-bad]'); if (el) el.scrollIntoView({ block: 'nearest' });
  }
}
// On a phone the chat is under the page, so the last thing said may have to come into view
const seeAnswer = () => { const last = $('.said li:last-child'); if (last && !wide.matches) last.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); };
// Stops it. What they typed goes back in the box, so nothing is lost.
function stopChat() {
  const job = chat.job; if (!job) return; job.stop.abort(); chat.job = null; if (chat.page) { chat.talk.pop(); chat.typed = chat.typed || job.say; } keepChat(); render();
}
function undoPage() {
  if (chat.job || !chat.page) return; const { binder, into } = chat.page, now = JSON.stringify(chat.page), was = chat.past.pop(); if (!was) return; chat.page = { ...JSON.parse(was), binder, into };          // those two: a save that's halfway
  chat.talk.push({ who: 'me', text: 'Undo', quiet: true }); keepChat(); render(); const back = chat.page, left = chat.past.length;
  toast('Back to the page before this one', ['Redo', () => { if (chat.job || chat.page !== back || chat.past.length !== left) return; chat.past.push(was); chat.page = JSON.parse(now); if ((chat.talk.at(-1) || {}).quiet) chat.talk.pop(); keepChat(); render(); }]);
}
function startOver() {
  const was = { page: chat.page, talk: chat.talk, past: chat.past }; Object.assign(chat, { page: null, talk: [], past: [], typed: '', bad: null, start: { ...START } }); keepChat(); render(); scrollTo(0, 0);
  toast('Started a new page', ['Undo', () => { if (chat.job) stopChat(); Object.assign(chat, was); keepChat(); render(); }]);
}
// A guest's page isn't saved, so a new one would replace it.
const another = () => S.user ? startOver() : chat.tries && !chat.tries.pages ? askAccount('Make another page', 'You’ve used your free pages for today. With a free account you can save this one and go on right away.')
  : askAccount('Save this page first?', 'A new page takes the place of this one. With a free account you can keep it.', h('button', { type: 'button', class: 'btn quiet', onclick: () => { sheet.close(); startOver(); } }, 'Replace it'));
const badChat = () => chat.bad && h('div', { class: 'error', role: 'alert', 'data-bad': true }, h('p', {}, chatNot(chat.bad), S.user && chat.bad.why === 'signin' && [' ', h('a', { href: '#/account', onclick: () => comeBack('#/page') }, 'Sign in')]));
// "28 messages left today", or this month if that's sooner. For a guest: "3 changes left today"
const leftOver = () => !S.user ? chat.tries ? `${chat.page ? plural(chat.tries.changes, 'change') : plural(chat.tries.pages, 'new page')} left today` : '' : chat.left == null ? '' : `${plural(Math.max(0, Math.min(chat.left, chat.later ?? chat.left)), 'message')} left ${chat.later != null && chat.later < chat.left ? 'this month' : 'today'}`;
const toOpenAI = () => ['What you write is sent to OpenAI, the company behind the AI. ', h('a', { href: 'privacy.html' }, 'Privacy')];

// #/page: the form for the first message, and then the page with the chat. #/page/save and #/page/share are for someone who just
// signed in to do that.
function chatPage(step) {
  openChat(); if (step) { history.replaceState(null, '', '#/page'); ui.then = S.user ? step : ''; }
  document.title = `Design a page, ${CONFIG.siteName}`; return chat.page ? designPage() : chat.job ? drawingPage() : startPage();
}
// Pages the AI really made from these words, so people can see what to expect. A tap fills in the words and the size.
const EXAMPLES = [
  { name: 'Calm night', say: 'A calm night page, with the moon and sleeping Pokémon', cols: 3, rows: 3, cards: 'sv10.5w-101 sv10.5w-142 me01-143 sv10-183 sv10.5b-116 sv10.5b-117 me04-092 sv03-202 sv08.5-161'.split(' ') },
  { name: 'Sea to sunset', say: 'From deep blue sea at the top to a warm orange sunset at the bottom', cols: 3, rows: 3, cards: 'sv04.5-225 sv09-162 sv04-192 sv10-195 me05-088 sv10.5w-107 sv04-203 sv10.5b-099 sv02-222'.split(' ') },
  { name: 'Eevee’s family', say: 'Eevee and all its evolutions in soft pastel colors', cols: 4, rows: 3, cards: 'sv08.5-144 sv08.5-155 swsh7-75 sv08.5-150 swshp-SWSH065 sv08.5-156 sv08.5-149 sv08.5-153 sv08.5-146 swsh7-41 sv08.5-161 swsh7-65'.split(' ') },
  { name: 'Autumn under $40', say: 'Cozy autumn day: brown and orange leaves, food and friends, under $40', cols: 2, rows: 2, cards: 'me03-093 sv04.5-235 sv03-227 sv10-205'.split(' ') },
];
// home: the same form, but as the first page of the site (see homePage)
function startPage(home) {
  const set = patch => { chat.start = { ...chat.start, ...patch }; keepChat(); }, s = chat.start; let shown = EXAMPLES.find(x => x.say === s.say) || EXAMPLES[0];
  // The example, until they add cards or take another size: then it's their own page, with what's on it so far
  const preview = h('div', { class: 'preview solo', 'aria-hidden': 'true' }, h('i')), caption = h('p', { class: 'soft small', role: 'status' }), picture = h('div', { class: 'example' }, preview, caption);
  const paint = () => {
    const { must, ...size } = chat.start, own = must.length > 0 || sizeText(size) !== sizeText(shown), cards = own ? must.map(briefOf).filter(Boolean) : shown.cards.map(briefOf);
    preview.firstElementChild.replaceWith(miniPage(size, i => cards[i] && face(cards[i], 'low', true))); const text = own ? '' : `Example: the AI made this page from “${shown.say}”`; if (caption.textContent !== text) caption.textContent = text;
  };
  const say = h('textarea', { name: 'say', rows: 3, required: true, maxlength: THEME.MAX.theme, placeholder: EXAMPLES[0].say, 'aria-labelledby': home && 'ask', 'aria-describedby': 'say-tip', value: s.say, oninput: () => set({ say: say.value }) });
  const sizes = sizeField(s, z => { set({ cols: z.cols, rows: z.rows }); paint(); }), fill = was => { set(was); say.value = was.say; sizes.querySelector(`[value="${sizeText(was)}"]`).checked = true; paint(); };
  const ideas = h('div', { class: 'ideas', role: 'group', 'aria-label': 'Examples' }, h('span', { class: 'soft small' }, 'Or start with'), EXAMPLES.map(x => h('button', { type: 'button', class: 'rule', onclick: () => {
    const was = { say: say.value, cols: chat.start.cols, rows: chat.start.rows }; shown = x; fill({ say: x.say, cols: x.cols, rows: x.rows });
    if (was.say.trim() && !EXAMPLES.some(x => x.say === was.say)) toast('Your words made room for the example', ['Undo', () => fill(was)]);
  } }, x.name)));
  const must = mustField(() => chat.start.must.map(id => [id, () => set({ must: chat.start.must.filter(x => x !== id) })]), id => set({ must: ONLY([...chat.start.must, id]) }), paint);
  const go = needsAccount() ? toAccount('btn') : h('button', { class: 'btn' }, chat.bad ? 'Try again' : 'Design my page');
  main.replaceChildren(...[!home && toStart(), h('h1', { id: 'ask' }, home ? 'What page do you want to make?' : 'Design a page'),
    h('p', { class: 'soft lead' }, 'Describe it, and an AI picks the cards and arranges them. Then keep chatting to change it.', home && !S.user && [' Already have binders here? ', h('a', { href: '#/account', onclick: () => { mode = 'signin'; } }, 'Sign in')]),
    h('form', { class: 'make wish', onsubmit: e => {
      e.preventDefault(); if (!say.value.trim()) { say.value = ''; return say.reportValidity(); } if (needsAccount()) return;
      const again = chat.bad && chat.bad.say === say.value.replace(/\s+/g, ' ').trim() ? chat.bad : null; if (home) location.hash = '#/page'; tell(say.value, again);
    } }, picture, h('div', { class: 'fields' },
      h('div', { class: 'field' }, home ? say : h('label', {}, 'What should the page look like?', say), h('p', { class: 'soft small', id: 'say-tip' }, `You can also say “keep it under $30”${S.user ? ' or “only use cards I have”' : ' or “no Pikachu”'}.`), ideas),
      sizes, must.el, badChat(), h('p', { class: 'soft small' }, leftOver() ? `${leftOver()}. ` : !S.user && !needsAccount() && 'You can try it without an account. ', toOpenAI()), h('div', { class: 'actions stick' }, go)))].filter(Boolean));
  must.draw(); paint(); CARDS.load('en').then(() => { if (preview.isConnected) paint(); }, () => {});
}
// A page in small. The card list may still be on its way.
function smallPage(d) {
  const el = h('div', { class: 'preview solo', 'aria-hidden': 'true' }, h('i')), paint = () => el.firstElementChild.replaceWith(miniPage(d, i => { const c = d.slots[i] && briefOf(d.slots[i].id); return c && face(c, 'low', true); }));
  paint(); if (!CARDS.ready('en')) CARDS.load('en').then(paint, () => {}); return el;
}
// What someone without binders sees first: the form for a page, or the page they're making, and under it the other ways to start
function homePage() {
  const d = chat.page, emptied = mem.get('emptied');
  if (!d && !chat.job) startPage(true);
  else main.replaceChildren(h('div', { class: 'still' }, h('div', {}, h('h1', {}, d ? 'Your page isn’t saved yet' : 'Your page is being made'), h('p', { class: 'soft lead' }, d ? `“${d.name}” is still here, in this browser.` : `“${chat.job.say}”`),
    h('div', { class: 'actions' }, h('a', { class: 'btn', href: '#/page' }, d ? 'Go on with it' : 'See it'), d && !chat.job && h('button', { class: 'btn quiet', onclick: another }, 'New page'))), d && smallPage(d)));
  main.append(h('section', { class: 'otherwise' }, h('h2', {}, emptied ? 'Your shelf is empty' : 'Or start a binder yourself'), h('p', { class: 'soft' }, emptied ? 'Make a page, or a new binder to start again.' : 'For cards you have, or a set you want to complete.'), binderKinds()));
}
function drawingPage() {
  const { cols, rows } = chat.start, color = COVERS[(S.binders.length + 3) % 7][0];
  main.replaceChildren(h('h1', {}, 'Designing your page'), h('p', { class: 'soft' }, `“${chat.job.say}”`), h('div', { class: 'reader solo making' }, h('div', { class: `book ${material(color)}`, 'aria-hidden': 'true', style: { '--c': cols, '--r': rows, '--cover': color } }, h('div', { class: 'stage' }, h('div', { class: 'half' }, h('div', { class: 'sheet' }, Array.from({ length: cols * rows }, (_, i) => h('div', { class: 'pocket', style: { '--i': i } })))), h('div', { class: 'rings' }, ['14%', '50%', '86%'].map(top => h('i', { style: { top } })))))),
    h('div', { class: 'waiting' }, h('p', { role: 'status', 'data-says': true }, chat.job.says), h('p', { class: 'soft small' }, 'This can take up to a minute. You can keep using the rest of the site.'), h('button', { class: 'btn quiet', onclick: stopChat }, 'Cancel')));
}
function designPage() {
  const d = chat.page, job = chat.job;
  if (!CARDS.ready('en')) {
    main.replaceChildren(h('p', { class: 'soft', role: 'status' }, 'Opening your page…')); const here = location.hash;
    return CARDS.load('en').then(() => { if (location.hash === here) render(); }, () => { if (location.hash === here) main.replaceChildren(h('p', { class: 'error' }, 'Couldn’t load the cards. Check your connection.'), h('button', { class: 'btn', onclick: render }, 'Try again')); });
  }
  const active = document.activeElement, typing = active && active.name === 'say' ? [active.selectionStart, active.selectionEnd] : null;
  const size = { cols: d.cols, rows: d.rows }, cards = draftCards(d), moving = cards.find(c => c.id === ui.moving); if (!moving) ui.moving = null;
  const list = onPage(cards, size, { count: 1, now: () => 0, open: c => openDraft(c, PAGE) }), sums = h('section', { class: 'value' });
  const el = book({ id: 'chat', color: d.color, goal: { ai: true }, page_cols: d.cols, page_rows: d.rows }, cards, { hands: draftHands(d, cards, PAGE), pages: 1, single: true, busy: job && job.busy, page: () => 0, setPage: () => {} }); if (job) el.inert = true;
  // What still counts from what they said. Each of these can be taken away with a tap.
  const rule = (text, name, said, fn) => h('button', { type: 'button', class: 'rule', disabled: !!job, 'aria-label': name, onclick: () => tweak(said, fn, PAGE) }, text, icon(I.close));
  const held = [d.budget !== null && rule(`Up to ${usd(d.budget)} to buy`, `Take away the limit of ${usd(d.budget)}`, 'No limit anymore', d => { d.budget = null; }), d.own && rule('Only cards you have', 'Allow cards you don’t have', 'Other cards are fine again', d => { d.own = false; }),
    ...d.without.map(w => { const name = w.replace(/\b\w/g, x => x.toUpperCase()); return rule(`No ${name}`, `Allow ${name} again`, `${name} is fine again`, d => { d.without = d.without.filter(x => x !== w); }); })].filter(Boolean);
  const box = h('textarea', { name: 'say', rows: 1, maxlength: THEME.MAX.theme, placeholder: 'What should change?', 'aria-label': 'What should change?', enterkeyhint: 'send', value: chat.typed, oninput: () => { chat.typed = box.value; keepChat(); fit(); }, onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } } });
  const fit = () => { box.style.height = 'auto'; box.style.height = Math.min(140, box.scrollHeight + 2) + 'px'; };
  const form = h('form', { class: 'say', onsubmit: e => { e.preventDefault(); if (box.value.trim()) tell(box.value); else box.focus(); } }, box, job ? h('button', { type: 'button', class: 'btn quiet', onclick: stopChat }, 'Cancel') : h('button', { class: 'btn' }, 'Send'));
  const said = chat.talk.map((m, i) => h('li', { class: (m.who === 'me' ? 'asked' : 'answer') + (m.quiet ? ' quiet' : '') + (i < chat.talk.length - 1 ? ' old' : '') }, h('span', { class: 'unseen' }, m.who === 'me' ? 'You: ' : 'AI: '), h('p', {}, m.text), (m.more || []).map(x => h('p', { class: 'soft small' }, x))));
  const log = h('ol', { class: 'said' + (chat.all ? ' all' : '') }, said, job && h('li', { class: 'answer' }, h('p', { class: 'soft', role: 'status', 'data-says': true }, job.says)));
  const share = () => sharePage({ name: d.name, color: d.color, ...size, slots: d.slots.map(s => s && briefOf(s.id)) }, { back: '#/page/share', rename: name => { d.name = name; keepChat(); $('.binder-head h1').textContent = name; } });
  const older = chat.talk.length > 1 && !chat.all && h('button', { type: 'button', class: 'link older', onclick: () => { chat.all = true; render(); } }, 'Show the whole chat');
  main.replaceChildren(h('div', { class: 'binder-head tight' }, toStart(),
      h('div', { class: 'head-actions' }, h('button', { class: 'btn quiet', disabled: !!job, onclick: another }, 'New page'), h('button', { class: 'btn quiet', disabled: !!job || !cards.length, onclick: share }, 'Share'), h('button', { class: 'btn', disabled: !!job || !cards.length, onclick: () => S.user ? saveDraft(cards, PAGE) : askAccount('Save this page', 'With a free account it goes into a binder that you can open on any device. The page stays here while you sign up.') }, 'Save')),
      h('div', { class: 'title' }, h('h1', {}, d.name))),
    h('div', { class: 'desk' },
      h('div', { class: 'board' }, moving && movingNote(moving, true), el),
      h('section', { class: 'talk', 'aria-label': 'Chat' }, h('div', { class: 'log', role: 'log', 'aria-live': 'polite' }, log, badChat(), chat.bad && h('div', { class: 'actions' }, needsAccount() ? toAccount('btn') : h('button', { type: 'button', class: 'btn quiet', onclick: () => tell(chat.bad.say, chat.bad) }, 'Try again')),
        !S.user && !job && !chat.bad && h('p', { class: 'soft small trying' }, leftOver() && `${leftOver()}. `, 'With a free account you can save this page and make more. ', toAccount('', '#/page/save')), older), form),
      h('div', { class: 'under' },
        h('div', { class: 'toolbar mid' }, h('button', { class: 'btn quiet', disabled: !!job || !chat.past.length, onclick: undoPage }, 'Undo'), h('label', {}, 'Page size', h('select', { name: 'layout', disabled: !!job, onchange: e => {
          const to = THEME.SIZES[e.target.selectedIndex], p = THEME.resize(wire(d), to); if (!p) { render(); return toast('There’s no room for the cards that have to stay'); }
          tweak(`Now ${sizeText(to)}` + (p.gone.length ? `, without ${plural(p.gone.length, 'card')}` : ''), d => { Object.assign(d, unwire(d, p), { spares: ONLY([...p.gone, ...d.spares]) }); }, PAGE);
        } }, THEME.SIZES.map(z => h('option', { selected: sizeText(z) === sizeText(d) }, sizeText(z)))))),
        held.length > 0 && h('div', { class: 'rules' }, held),
        h('p', { class: 'hint soft small' }, `${coarse.matches ? 'Tap a card to swap, lock or remove it. Press and hold one to drag it.' : 'Click a card to swap, lock or remove it. Drag one to move it.'}${cards.length < d.slots.length ? ' Ask to have the empty pockets filled, or fill them yourself.' : ''}`),
        list, sums, h('p', { class: 'hint soft small' }, toOpenAI(), S.user && leftOver() && ` ${leftOver()}.`))));
  paintPages = () => { list.paint(); sums.replaceChildren(...draftValue(cards, d)); }; PRICES.want(cards); paintPages(); fit();
  const pane = $('.log'); pane.scrollTop = pane.scrollHeight; if (typing) { box.focus({ preventScroll: true }); box.setSelectionRange(...typing.map(n => Math.min(n, box.value.length))); }
  const { then } = ui; ui.then = ''; if (cards.length && then === 'save') saveDraft(cards, PAGE); if (cards.length && then === 'share') share();
}

/* ---------- card windows ---------- */
// The big card. Drag it to tilt it, tap it to see it even bigger. Holo cards also get a foil shine.
const shine = (el, c) => el.classList.toggle('shiny', versionOf(c).shiny);
function tilting(c, props) { const el = h('div', { class: 'art', ...props }, h('div', { class: 'leans' }, face(c, 'high'), h('span', { class: 'foil' }))); shine(el, c); MOTION.tilt(el); return el; }
// Runs fn when el is tapped, but not after dragging it to tilt it
function onTap(el, fn) {
  let at = null;
  el.addEventListener('pointerdown', e => { at = [e.clientX, e.clientY]; });
  el.addEventListener('click', e => { const far = at && e.detail && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 10; at = null; if (!far) fn(); });
}
function art(c) {
  const el = tilting(c, { role: 'button', tabindex: 0, 'aria-label': `Zoom in on ${label(c)}` });
  onTap(el, () => zoom(c, el)); el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) zoom(c, el); } });
  return el;
}
// The card flies from its window to the middle of the screen. A tap anywhere, or Escape, sends it back.
function zoom(c, from) {
  if ($('#zoom')) return;
  const big = tilting(c), box = h('dialog', { id: 'zoom', 'aria-label': label(c) }, big, h('button', { class: 'x', 'aria-label': 'Close' }, icon(I.close))); let leaving = false;
  big.classList.toggle('shiny', from.classList.contains('shiny'));          // the version that's picked in the window
  const gone = () => { from.style.opacity = ''; sheet.removeEventListener('close', gone); if (box.open) box.close(); box.remove(); };
  const back = () => { if (leaving) return; leaving = true; MOTION.zoom(box, big, from, true).then(gone); };
  onTap(box, back); box.addEventListener('cancel', e => { e.preventDefault(); back(); }); box.addEventListener('close', gone); sheet.addEventListener('close', gone);
  document.body.append(box); box.showModal(); MOTION.zoom(box, big, from); from.style.opacity = 0;
}
// Versions and prices need the card list. It's nearly always here already.
const listFor = c => byHand(c) || CARDS.ready(c.lang) ? null : Promise.race([CARDS.load(c.lang).catch(() => {}), wait(1500)]);
function facts(c, version) {
  const twin = borrowed(c), set = twin && API.setOf('en', twin.set_id);
  return h('div', { class: 'facts' }, original(c) && h('p', { lang: 'ja' }, c.name), h('p', {}, where(c)), version && versionOf(c).key && h('p', {}, versionOf(c).name),
    twin && h('p', { class: 'soft small' }, `The picture is of the same card in ${set ? set.name : 'another set'}.`));
}
// Which version of the card it is, with what each one goes for. Nothing if there's only one.
function versionPicker(c, go) {
  const key = VERSIONS.clean(c.finish), list = byHand(c) ? [] : CARDS.versions(c), all = list.some(v => v.key === key) ? list : [versionOf(c), ...list]; if (all.length < 2) return null;
  return h('label', {}, 'Version', h('select', { name: 'finish', onchange: e => go(e.target.value || null) }, all.map(v => { const w = PRICES.worth(c, v.key); return h('option', { value: v.key, selected: v.key === key }, v.name + (w.usd != null ? ', ' + money(w) : '')); })));
}
// Prices and versions of the card in the window. now: the card, as it's picked in there. Gives back [versions, prices, paint].
function cardPrices(now, big) {
  const price = h('div'), versions = h('div', { hidden: true }); let shown = '';
  const paint = () => {
    price.replaceChildren(priceBox(now)); const v = versionPicker(now, key => { now.finish = key; shine(big, now); paint(); }), text = v ? v.textContent : '';
    if (text !== shown) { shown = text; versions.hidden = !v; versions.replaceChildren(v || ''); }        // the same choices: leave them, someone may be choosing
  };
  PRICES.want([now]).then(paint); paint(); repaint = paint; return [versions, price, paint];
}
async function editCard(c) {
  await listFor(c);
  const was = { binder_id: c.binder_id, position: c.position }, now = { ...c }, big = art(c), [versions, price, paint] = cardPrices(now, big);
  const more = [h('button', { type: 'button', class: 'btn quiet', onclick: () => { ui.moving = c.id; sheet.close(); render(); } }, 'Move'),
    h('button', { type: 'button', class: 'btn bad', onclick: () => {
      const copy = { ...c }; quiet(S.removeCard(c.id)); sheet.close(); render();
      toast(`Removed ${label(c)}`, ['Undo', () => { quiet(S.addCard(copy.binder_id, copy, copy.position).saved); render(); }]);
    } }, 'Remove')];
  // In the binder of a set, a card they don't have after all keeps its pocket.
  const home = S.binders.find(b => b.id === c.binder_id); if (!c.missing && home && (byAI(home) || goalOf(home, S.inBinder(home.id)))) more.splice(1, 0, h('button', { type: 'button', class: 'btn quiet', onclick: () => {
    quiet(S.updateCards([c.id], { missing: true })); sheet.close(); render();
    toast(`${label(c)} is still needed`, ['Undo', () => { quiet(S.updateCards([c.id], { missing: false })); render(); }]);
  } }, 'I don’t have it'));
  if (c.missing) return dialog(label(c), h('div', { class: 'cardview' }, big, h('div', { class: 'fields' }, facts(c, true), h('p', {}, h('b', {}, 'You still need this one.')), price, h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => {
    quiet(S.updateCards([c.id], { missing: false })); sheet.close(); render();
    toast(`${label(c)} is yours`, ['Undo', () => { quiet(S.updateCards([c.id], { missing: true })); render(); }]);
  } }, 'I have this card'), more))));
  const cert = h('input', { name: 'cert', value: c.cert, inputmode: 'numeric', pattern: '[0-9]*', maxlength: 14 });
  const certLink = h('a', { class: 'small', target: '_blank', rel: 'noopener' }, 'Look up this cert on PSA');
  const grader = h('select', { name: 'grader' }, h('option', { value: '' }, 'Not graded'), GRADERS.map(g => h('option', { value: g, selected: g === c.grader }, g)));
  const extra = h('div', { class: 'fields' }, h('div', { class: 'row' }, h('label', {}, 'Grade', h('input', { name: 'grade', value: c.grade, maxlength: 10, inputmode: 'decimal' })), h('label', {}, 'Cert number', cert)), certLink);
  const count = h('input', { name: 'quantity', id: 'quantity', type: 'number', min: 1, max: 999, step: 1, required: true, inputmode: 'numeric', value: copies(c) });
  const step = (by, sign, name) => h('button', { type: 'button', class: 'btn quiet', 'aria-label': name, onclick: () => { count.value = Math.min(999, Math.max(1, (parseInt(count.value, 10) || 1) + by)); } }, sign);
  const howmany = h('div', { class: 'howmany' }, h('label', { for: 'quantity' }, 'How many'), h('div', {}, step(-1, '−', 'One less'), count, step(1, '+', 'One more')));
  const own = h('input', { name: 'custom', type: 'number', min: 0, max: 99999999, step: '0.01', inputmode: 'decimal', value: c.custom_usd });
  const sync = () => { own.placeholder = byHand(c) || grader.value ? 'What it’s worth' : 'Leave empty to use the market price'; extra.hidden = !grader.value; howmany.hidden = !!grader.value; certLink.hidden = grader.value !== 'PSA' || !/^\d+$/.test(cert.value); certLink.href = 'https://www.psacard.com/cert/' + encodeURIComponent(cert.value); };
  grader.addEventListener('change', () => { sync(); now.grader = grader.value; paint(); }); cert.addEventListener('input', sync); sync();
  const form = h('form', { class: 'fields', onsubmit: e => {
    e.preventDefault(); const f = new FormData(form), g = f.get('grader') || null, typed = f.get('custom'), to = f.get('binder');
    const patch = { finish: now.finish, grader: g, grade: g && f.get('grade').trim() || null, cert: g && f.get('cert').trim() || null, custom_usd: typed === '' ? null : Number(typed) }, n = g ? 1 : Math.min(999, Math.max(1, parseInt(f.get('quantity'), 10) || 1)); if (n !== copies(c)) patch.quantity = n;       // a graded card is one of a kind
    const moved = to && to !== c.binder_id && S.binders.find(b => b.id === to);
    if (moved) Object.assign(patch, { position: S.freeSlot(to), binder_id: to });
    quiet(S.updateCard(c.id, patch));
    sheet.close(); render(); if (!moved) return toast('Changes saved');
    toast(`Moved to ${moved.name}`, ['Undo', () => {
      const taken = S.inBinder(was.binder_id).some(x => x.position === was.position);
      quiet(S.updateCard(c.id, taken ? { ...was, position: S.freeSlot(was.binder_id) } : was)); render();
    }]);
  } },
    facts(c), price, versions, howmany, h('label', {}, 'Grading', grader), extra,
    S.binders.length > 1 && h('label', {}, 'Binder', h('select', { name: 'binder' }, S.binders.map(b => h('option', { value: b.id, selected: b.id === c.binder_id }, b.name)))),
    h('label', {}, 'Your own price in USD', own),
    h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Save changes'), more));
  dialog(label(c), h('div', { class: 'cardview' }, big, form));
}
// A card that isn't in a binder of yours. adding: it can be added. If not, it's in a binder someone shared.
async function viewCard(c, adding) {
  await listFor(c);
  const have = owned().get(ownKey(c)) || 0, now = { ...c }, big = art(c), [versions, price] = adding || shared.data.share_values ? cardPrices(now, big) : [];
  dialog(label(c), h('div', { class: 'cardview' }, big, h('div', { class: 'fields' }, facts(c, !adding), c.grader && h('p', {}, h('b', {}, `${c.grader} ${c.grade || ''}`)), c.missing && h('p', {}, 'Still needed'), price, adding && versions,
    adding && have > 0 && h('p', {}, `You have ${have} of these.`),
    adding && target(c), adding && h('div', {}, h('button', { class: 'btn', onclick: () => { sheet.close(); addCards([now]); } }, have ? 'Add another' : 'Add to binder')))));
}

/* ---------- search ---------- */
let found = null, searchId = 0, typing;
// Says which binder the next card goes into. Tap it to switch.
function target(c) {
  const b = activeBinder(), el = b ? h('button', { type: 'button', class: 'target', onclick: () => pickBinder(c) }, chip(b),
    h('span', {}, h('span', { class: 'verb' }, 'Adding to '), h('b', {}, b.name), ui.slot != null && h('span', { class: 'soft small' }, `Page ${pageOf(b, ui.slot) + 1}, pocket ${ui.slot % perPage(S.size(b)) + 1}`)), h('u', {}, 'Switch'))
    : h('p', { class: 'target soft' }, 'No binder yet. You’ll make one next.');
  return el;
}
function pickBinder(c) {          // c: the card being looked at, if any
  const done = () => { for (const bar of document.querySelectorAll('main .target')) bar.replaceWith(target()); if (c) viewCard(c, true); else sheet.close(); };
  dialog('Which binder?', h('div', {}, S.binders.map(b => h('button', { class: 'pick', 'aria-current': b === activeBinder() ? 'true' : null, onclick: () => { useBinder(b.id); done(); } },
    chip(b), h('b', {}, b.name), h('span', { class: 'soft' }, howMany(S.inBinder(b.id)))))),
    h('div', {}, h('button', { class: 'btn quiet', onclick: () => { const some = many.picks.size ? toAdd()[0] : []; ui.waiting = c ? [c] : some.length ? some : null; location.hash = '#/new'; } }, 'New binder')));
}
const speak = lang => { ui.lang = lang; mem.set('lang', lang); };
const langSwitch = go => JAPANESE && h('div', { class: 'seg', role: 'group', 'aria-label': 'Card language' }, [['en', 'English'], ['ja', 'Japanese']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(ui.lang === k), onclick: () => { speak(k); go(); } }, t)));
const searchAgain = () => { found = null; stopPicking(); searchPage(); };
function searchPage() {
  const lang = ui.lang, input = h('input', { type: 'search', id: 'q', value: ui.query, placeholder: lang === 'ja' ? 'Umbreon 095/069' : 'Charizard 4/102', 'aria-label': 'Card name, set or number', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search',
    oninput: () => { ui.query = input.value; ui.rarity = undefined; paintSuggestions(); clearTimeout(typing); typing = setTimeout(runSearch, 180); } });
  main.replaceChildren(h('h1', {}, 'Find a card'),
    h('form', { class: 'searchbar', role: 'search', onsubmit: e => { e.preventDefault(); clearTimeout(typing); remember(); runSearch(); input.blur(); } }, langSwitch(searchAgain), input),
    h('div', { id: 'suggest', role: 'group', 'aria-label': 'Suggestions' }),
    target(),
    h('div', { id: 'say', role: 'status' }), h('div', { id: 'results' }));
  focusSearch();
  SEARCH.ready(lang).then(paintSuggestions, () => {});
  // If there's a set newer than our lists and this search didn't quite work out, try again.
  API.freshSets(lang).then(isNew => { if (isNew && found && (found.short || found.fixed || !found.cards.length)) runSearch(); }, () => {});
  if (found && found.lang === lang) paintSearch(); else runSearch();
}
// The cursor goes in the box with the last search selected, so typing replaces it. On a phone that opens the
// keyboard, so there it's only for filling a pocket.
function focusSearch() { const q = $('#q'); if (!coarse.matches || ui.slot != null) { q.focus({ preventScroll: true }); q.select(); } }
// Picked from a list: on a phone put the keyboard away, on a computer go back to the box.
function searchFor(q) {
  const box = $('#q'); ui.query = box.value = q; ui.rarity = undefined; clearTimeout(typing); remember(); runSearch();
  if (coarse.matches) box.blur(); else box.focus();
}
// Recent searches: ones sent with Enter, picked from a list, or that a card was opened or added from
const recent = () => { try { return JSON.parse(mem.get('recent', '[]')); } catch { return []; } };
function remember() { const q = ui.query.trim(); if (q) mem.set('recent', JSON.stringify([q, ...recent().filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 8))); }
function recentList() {
  const list = recent(); if (!list.length) return [];
  return [h('div', { class: 'recent' }, h('h2', {}, 'Recent searches'), h('button', { class: 'link', onclick: () => { mem.set('recent', '[]'); runSearch(); focusSearch(); } }, 'Clear')),
    h('ul', { class: 'recents' }, list.map(q => h('li', {}, h('button', { class: 'pick', onclick: () => searchFor(q) }, icon(I.clock), q))))];
}
function paintSuggestions() {
  const box = $('#suggest'); if (!box) return;
  box.replaceChildren(...SEARCH.suggest(ui.query, ui.lang, found ? found.cards : []).map(s => h('button', { type: 'button', onclick: () => searchFor(s.text) }, s.name)));
  box.scrollLeft = 0;
}
async function runSearch() {
  const box = $('#results'), say = $('#say'), q = ui.query.trim(), id = ++searchId; if (!box) return;
  if (JAPANESE && ui.lang === 'en' && API.isJapanese(q)) { speak('ja'); $('.searchbar .seg').replaceWith(langSwitch(searchAgain)); }
  const lang = ui.lang;
  if (q.length < 2 && !/^n$/i.test(q) && !API.isJapanese(q)) {        // there's a Trainer called N
    found = null; stopPicking(); box.classList.remove('busy'); box.replaceChildren(...recentList());
    say.replaceChildren(h('p', { class: 'soft' }, lang === 'ja' ? 'Type a name, a set, a number, or a mix, like “umbreon eevee heroes” or “SV8a 217”. Japanese works too.' : 'Type a name, a set, a number, or a mix, like “umbreon evolving skies” or “OBF 125”.')); return;
  }
  if (!CARDS.ready(lang)) { say.replaceChildren(h('p', { class: 'soft' }, 'Searching…')); box.classList.add('busy'); }
  try {
    const r = await SEARCH.find(q, lang, ui.rarity), pool = r.rarity ? (await SEARCH.find(q, lang, '')).cards : r.cards;
    if (id !== searchId) return;
    found = { ...r, pool, q, lang, show: 60, set: found && found.q === q ? found.set : '' };       // pool: before picking a rarity
    paintSearch(); paintSuggestions();
  } catch { if (id === searchId && box.isConnected) { found = null; say.replaceChildren(h('p', { class: 'error' }, 'Couldn’t load the cards. Check your connection.')); box.classList.remove('busy'); box.replaceChildren(h('button', { class: 'btn', onclick: () => runSearch() }, 'Try again')); } }
}
// "Showing results for Charizard", and which words were left out
function sayFound(n) {
  const f = found, words = f.ignored.map(w => `“${w}”`), list = listed(words);
  return [f.fixed && h('p', {}, 'Showing results for ', h('b', {}, f.fixed)),
    f.nick && h('p', {}, `“${f.nick}” is a nickname for ${label(f.cards[0])} ${numberOf(f.cards[0])}.`),
    n > 0 && f.short && h('p', {}, 'No exact match, so these are the closest.', list && ` Ignored ${list}.`),
    n > 0 && !f.short && list && h('p', {}, `Ignored ${list}, because the card data doesn’t mention ${words.length > 1 ? 'them' : 'it'}.`),
    n > 0 && h('p', { class: 'unseen' }, plural(n, 'card'))];
}
const choice = (name, value, options, go) => h('select', { 'aria-label': name, onchange: e => go(e.target.value) }, options.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
const rarityChoice = (lang, value, cards, go) => { const list = SEARCH.rarities(lang, cards); return (list.length > 1 || value) && choice('Rarity', value, [['', 'Any rarity'], ...list.map(r => [r.id, `${r.name} (${r.n.toLocaleString()})`])], go); };
function filters(inSet) {
  const sets = new Map(); for (const c of found.cards) sets.set(c.set_id, { name: setName(c), n: (sets.get(c.set_id) || { n: 0 }).n + 1 });
  if (found.pool.length < 2) return null;
  return h('div', { class: 'filters' },
    choice('Set', inSet, [['', 'All sets'], ...[...sets].map(([id, s]) => [id, `${s.name} (${s.n})`])], v => { found.set = v; found.show = 60; paintSearch(); }),
    rarityChoice(found.lang, found.rarity, found.pool, v => { ui.rarity = v; runSearch(); }));
}
const caption = c => h('div', { class: 'meta' }, h('b', {}, label(c)), original(c) && h('span', { class: 'small', lang: 'ja' }, c.name), h('span', { class: 'soft small' }, where(c)), h('span', { class: 'have small', 'data-own': versionKey(c) }));
function tile(c) {
  return h('li', { class: 'tile' },
    h('button', { class: 'open', 'aria-label': `See ${label(c)}, ${where(c)}`, onclick: () => { remember(); viewCard(c, true); } }, keptFace(c)),
    h('div', { class: 'foot' }, caption(c), h('button', { class: 'add', 'aria-label': `Add ${label(c)} ${numberOf(c)} to binder`, onclick: () => addCards([c]) }, icon(I.plus))));
}
function paintSearch() {
  const box = $('#results'); if (!box || !found) return;
  const { sets, lang, show } = found, inSet = found.cards.some(c => c.set_id === found.set) ? found.set : '', here = inSet ? found.cards.filter(c => c.set_id === inSet) : found.cards, cards = pickable(here);
  const other = lang === 'ja' ? 'en' : 'ja', names = { en: 'English', ja: 'Japanese' };
  $('#say').replaceChildren(...sayFound(cards.length).filter(Boolean)); box.classList.remove('busy');
  refill(box, () => [
    sets.length > 0 && h('p', { class: 'setlinks' }, sets.length > 1 ? 'Sets: ' : 'Set: ', sets.slice(0, cards.length ? 4 : 12).map((s, i) => [i > 0 && ', ', h('a', { href: `#/sets/${lang}/${encodeURIComponent(s.id)}` }, s.name)])),
    cards.length > 0 && h('div', { class: 'tally' }, h('p', { class: 'soft', 'aria-hidden': 'true' }, plural(cards.length, 'card')), here.length > 1 && pickButton(paintSearch)),
    filters(inSet), many.on && h('div', { class: 'toolbar picking' }, pickTools(cards, paintSearch, { all: here })),
    !cards.length && !sets.length && h('p', {}, `No ${JAPANESE ? names[lang] + ' ' : ''}cards match that. Check the spelling, or try just the name.`),
    cards.length > 0 && h('ul', { class: 'grid' }, cards.slice(0, show).map(c => many.on ? pickTile(c, cards, h('div', { class: 'foot' }, caption(c))) : tile(c))),
    h('div', { class: 'actions after' },
      cards.length > show && h('button', { class: 'btn', onclick: () => { found.show += 60; paintSearch(); } }, `Show more (${(cards.length - show).toLocaleString()} left)`),
      JAPANESE && !cards.length && h('button', { class: 'btn', onclick: () => { speak(other); searchAgain(); } }, `Search ${names[other]} cards`),
      h('button', { class: 'btn quiet', onclick: () => addByHand() }, cards.length ? 'Not here? Add it yourself' : 'Add it yourself')),
    pickBar(found.cards, cards)]);
  paintOwned(); paintPicks();
}
// For cards that aren't in the card lists. set: the name of the set it's from, if we know.
function addByHand(set = '') {
  const form = h('form', { class: 'fields', onsubmit: e => {
    e.preventDefault(); const f = new FormData(form), name = f.get('name').trim(), [, no = '', of] = f.get('number').trim().match(/^([^/]*)(?:\/(.*))?$/) || [];
    if (!name) return;
    sheet.close();
    addCards([{ card_id: 'manual-' + S.newId(), lang: ui.lang, name, number: no.trim(), set_id: 'manual', set_name: f.get('set').trim(), set_total: /^\d{1,4}$/.test((of || '').trim()) ? Number(of) : null, image: null }]);
  } },
    h('label', {}, 'Name', h('input', { name: 'name', required: true, maxlength: 100, value: set || /\d/.test(ui.query) ? '' : ui.query.trim(), autocomplete: 'off' })),
    h('div', { class: 'row' }, h('label', {}, 'Number', h('input', { name: 'number', maxlength: 14, placeholder: '012/080', autocomplete: 'off' })), h('label', {}, 'Set', h('input', { name: 'set', maxlength: 100, value: set, autocomplete: 'off' }))),
    h('p', { class: 'soft small' }, 'It won’t have a picture or a market price. You can set your own price after adding it.'),
    h('div', {}, h('button', { class: 'btn' }, 'Add to binder')));
  dialog('Add a card yourself', form);
}

/* ---------- sets ---------- */
// A set's logo. If it doesn't load, its name.
function logo(s, name = h('b', {}, s.name)) {
  const box = h('span', { class: 'logo' }), noLogo = () => { box.classList.add('none'); box.replaceChildren(name); };
  if (s.logo) box.append(h('img', { src: s.logo, alt: '', loading: 'lazy', onerror: noLogo })); else noLogo();
  return box;
}
// The code printed on its cards. Japanese ones started having it in 2007.
const setCode = (lang, s) => lang === 'en' ? s.code : /^(PMCG|neo|VS|web|E\d|ADV|PCG)/.test(s.id) ? '' : s.id;
const setNote = (lang, s) => [setCode(lang, s), plural(API.sizeOf(s), 'card')].filter(Boolean).join(', ');
const meter = (n, of, name) => h('div', { class: 'meter', role: 'progressbar', 'aria-label': name, 'aria-valuenow': n, 'aria-valuemin': 0, 'aria-valuemax': of }, h('i', { style: { width: Math.min(100, n / of * 100) + '%' } }));
let setsText = '', setsY = 0;       // what's typed above the list of sets, and how far down it was
function setsPage() {
  const lang = ui.lang, list = h('div'), box = h('input', { type: 'search', value: setsText, placeholder: 'Set name or code', 'aria-label': 'Filter by set name or code', autocomplete: 'off', oninput: () => { setsText = box.value; paint(); } });
  const paint = () => {
    const have = API.countSets(lang, has(S.cards));
    const row = s => { const n = have.get(s.id) || 0, of = API.sizeOf(s); return h('li', {}, h('a', { href: `#/sets/${lang}/${encodeURIComponent(s.id)}` }, logo(s), h('span', { class: 'name' }, s.name), h('span', { class: 'soft' }, n ? [setCode(lang, s), `${n} of ${of}`].filter(Boolean).join(', ') : setNote(lang, s)), n > 0 && meter(n, of, s.name))); };
    const hit = API.findSets(lang, box.value), mine = hit.filter(s => have.has(s.id)), rest = hit.filter(s => !have.has(s.id));
    list.replaceChildren(...[mine.length && h('section', {}, h('h2', {}, 'Sets you’ve started'), h('ul', { class: 'setlist' }, mine.map(row))), rest.length && h('section', { class: mine.length ? 'section' : '' }, mine.length > 0 && h('h2', {}, 'All other sets'), h('ul', { class: 'setlist' }, rest.map(row))), !hit.length && h('p', {}, `No ${JAPANESE ? lang === 'ja' ? 'Japanese ' : 'English ' : ''}set has that name.`)].filter(Boolean));
  };
  main.replaceChildren(h('h1', {}, 'Sets'), h('div', { class: 'toolbar' }, langSwitch(setsPage), box), list); paint();
  API.freshSets(lang).then(isNew => { if (isNew && list.isConnected) paint(); }, () => {});
}
let setFilter = 'all', paintSet = null;       // paintSet draws the open set again
// The parts of a set to pick from: the main set, secret rares, reverse holos and so on (see js/groups.js)
const groupChoice = (groups, value, go) => groups.length > 1 && choice('Part of the set', value, [['', 'Every card'], ...groups.map(g => [g.id, `${g.name} (${g.slots.length.toLocaleString()})`])], go);
async function setPage(lang, id) {
  const hold = h('p', { class: 'soft' }, 'Loading set…'), up = back('#/sets', 'All sets'); main.replaceChildren(up, hold); if (ui.lang !== lang) speak(lang);
  try { await CARDS.load(lang); if (!API.setOf(lang, id)) await API.freshSets(lang); }
  catch { if (hold.isConnected) hold.replaceWith(h('p', { class: 'error' }, 'Couldn’t load the cards. Check your connection.'), h('button', { class: 'btn', onclick: () => setPage(lang, id) }, 'Try again')); return; }
  if (!hold.isConnected) return;
  const s = API.setOf(lang, id), body = h('div'); let rarity = '', group = '';
  if (!s) return hold.replaceWith(h('p', {}, 'That set isn’t in the card database.'));
  const date = s.date && new Date(s.date + 'T12:00').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }), known = CARDS.inSet(lang, id).length, short = known && s.cardCount.total - known;
  paintSet = () => {
    // Without a choice it's every card once, in its groups. Other versions, like the reverse holos, are there to choose.
    const groups = GROUPS.of(lang, id), one = groups.find(g => g.id === group), shown = one ? [one] : groups.filter(g => !g.versions), all = shown.flatMap(g => g.slots), got = gotten(all);
    if (rarity && !all.some(c => SEARCH.hasRarity(lang, rarity, c))) rarity = '';
    const n = API.countSets(lang, has(S.cards)).get(id) || 0, of = groups.length ? API.sizeOf(s) : 0, fits = c => (!rarity || SEARCH.hasRarity(lang, rarity, c)) && (setFilter === 'all' || got(c) === (setFilter === 'have'));
    const parts = shown.map(g => ({ name: g.name, slots: g.slots, cards: g.slots.filter(fits) })).filter(g => g.cards.length), cards = parts.flatMap(g => g.cards);
    const name = c => [API.printed(c) || c.number, label(c)].filter(Boolean).join(' '), kind = c => c.finish && h('span', { class: 'soft' }, versionOf(c).name);
    const drawn = c => many.on ? pickTile(c, cards, h('p', { class: 'small' }, name(c), kind(c), h('span', { class: 'have', 'data-own': versionKey(c) })))
      : h('li', { class: 'tile' + (got(c) ? '' : ' missing') }, h('button', { class: 'open', 'aria-label': `${about({ ...c, missing: false })}, ${got(c) ? 'in your collection' : 'missing'}`, onclick: () => viewCard(c, true) }, keptFace(c)), h('p', { class: 'small' }, name(c), kind(c)));
    refill(body, () => [h('div', { class: 'set-head' }, logo(s, ''), h('div', {}, h('h1', {}, s.name), h('p', { class: 'soft' }, [s.ja !== s.name && s.ja, setCode(lang, s), date].filter(Boolean).join(', ')),
      of ? h('div', { class: 'progress' }, h('p', {}, `${n} of ${of} cards, ${n === of ? '100' : Math.min(99, Math.round(n / of * 100))}% complete`), meter(n, of, s.name), short > 0 && h('p', { class: 'soft small' }, `${short} of this set’s ${s.cardCount.total} cards aren’t in our card list yet.`))
        : h('p', { class: 'progress' }, 'There’s no list of the cards in this set yet. You can still add yours by hand.'))),
      h('div', { class: 'toolbar picking' }, of ? [pickButton(paintSet), pickTools(cards, paintSet, { numbers: () => numbersBox(lang, id, group) }), !many.on && h('a', { class: 'btn quiet', href: `#/new/${lang}/${encodeURIComponent(id)}` }, 'Make a binder of this set')] : h('button', { class: 'btn', onclick: () => addByHand(s.name) }, 'Add a card yourself')),
      of > 0 && h('div', { class: 'toolbar' }, h('div', { class: 'seg', role: 'group', 'aria-label': 'Show' }, [['all', 'All'], ['have', 'Have'], ['need', 'Missing']].map(([k, t]) => h('button', { 'aria-pressed': String(setFilter === k), onclick: () => { setFilter = k; paintSet(); } }, t))),
        h('div', { class: 'pair' }, groupChoice(groups, group, v => { group = v; paintSet(); }), rarityChoice(lang, rarity, all, v => { rarity = v; paintSet(); }))),
      ...parts.map(g => h('section', { class: 'part' }, groups.length > 1 && h('div', { class: 'part-head' }, h('h2', {}, g.name, h('span', {}, `${g.slots.filter(got).length} of ${g.slots.length}`)), many.on && h('button', { class: 'link', 'data-part': g.name, onclick: () => pickAll(g.cards, !g.cards.every(c => many.picks.has(versionKey(c)))) })), h('ul', { class: 'grid dense' }, g.cards.map(drawn)))),
      of > 0 && !cards.length && h('p', {}, rarity ? 'No cards like that here.' : setFilter === 'need' ? one ? 'Nothing missing here. You have them all!' : 'Nothing missing. You finished this set!' : `You don’t have any ${one ? 'of these' : 'cards from this set'} yet.`),
      of > 0 && pickBar(groups.filter(g => !g.versions).flatMap(g => g.slots), cards)]);
    paintOwned(); paintPicks();
  };
  hold.replaceWith(body); paintSet();
}

/* ---------- account ---------- */
// Ways to sign in besides email. Only the ones that are switched on in Supabase are shown. To add one, like Discord or Apple:
// switch it on there, add a line here, put its logo in providers/, and give its button that company's own look in styles.css.
// ask: something extra for the provider. This has Google always show its list of accounts, so people can pick another one.
const WAYS = [{ id: 'google', name: 'Google', logo: 'providers/google.png', ask: { prompt: 'select_account' } }];
let on = mem.get('ways', null);       // the ones that are on, as far as this browser knows. null: it has never asked
const waysOn = () => location.protocol === 'file:' ? [] : on == null ? null : WAYS.filter(w => on.split(',').includes(w.id));
const askWays = async () => { on = (await S.waysIn()).join(); mem.set('ways', on); };
// Off to Google, to sign in or to connect it. It sends people back here with ?via and ?for in the address (see landed).
let stay = () => {};                  // for someone who presses Back while they're at Google: makes the button work again
addEventListener('pageshow', e => { if (e.persisted) stay(); });
async function leave(way, why) {
  if (!navigator.onLine) throw new Error('network');
  const { error } = await sb.auth[why === 'connect' ? 'linkIdentity' : 'signInWithOAuth']({ provider: way.id, options: { redirectTo: `${home()}?via=${way.id}&for=${why}`, queryParams: way.ask } });
  if (error) throw error;
}

let mode = 'signup', typed = '', said = null;       // said: what to tell someone who just came back from Google or an email, { text, good }
function accountPage() {
  if (S.wrongKey) return main.replaceChildren(h('h1', {}, 'That’s the secret key'), h('p', { style: { 'max-width': '60ch', 'margin-top': '10px' } }, 'config.js has your secret Supabase key in it. Anyone who visits could use it to read and change everyone’s cards, so accounts are switched off. Put the publishable key there instead. Then delete the secret key in Supabase and make a new one, because this one has been exposed.'));
  if (!sb) return main.replaceChildren(h('h1', {}, 'Accounts aren’t connected yet'), h('p', { style: { 'max-width': '56ch', 'margin-top': '10px' } }, 'Everything else works, and your cards are saved in this browser. To let people sign up, follow step 2 in README.md.'));
  if (!S.user) return signInPage();
  if (mode === 'newpass') return main.replaceChildren(h('h1', {}, 'Choose a new password'), passwordForm(() => { mode = 'signin'; accountPage(); }));
  main.replaceChildren(h('h1', {}, 'Your account'), h('div', { class: 'account' }, profileBox(), waysBox(), securityBox(), lookBox(), linksBox(), deleteBox()));
  S.checkUser().then(repaintWays, () => {});
}

// What an account is for, on the strips of three binders. A phone has no room for those and gets one sentence.
const REASONS = [['#7a2e5d', I.lock, 'Kept safe', 'even if this browser is cleared'], ['#2b4c9b', I.devices, 'On every device', 'sign in and they’re there'], ['#1f6b4f', I.link, 'Shared by link', 'only the ones you choose']];
// By every button that can make an account. The pages open in a new tab, so what someone typed isn't lost.
const agree = () => {
  const page = (href, name) => h('a', { href, target: '_blank', rel: 'noopener' }, name);
  return h('p', { class: 'soft small agree' }, 'By creating an account, you agree to the ', page('terms.html', 'Terms'), ' and ', page('privacy.html', 'Privacy Policy'), '.');
};
function signInPage() {
  const T = { signup: ['Create your account', 'Create account', 'Creating your account…'], forgot: ['Reset your password', 'Email me a link', 'Sending…'] }[mode] || ['Sign in', 'Sign in', 'Signing in…'];
  openChat(); const page = chat.page;          // what they made as a guest
  const top = h('p', { class: said && said.good ? 'good' : 'error', role: 'alert' }, said && said.text), err = h('p', { class: 'error', role: 'alert' }), btn = h('button', { class: 'btn' }, T[1]); said = null;
  const email = h('input', { name: 'email', type: 'email', autocomplete: 'email', required: true, value: typed });
  const swap = (m, t) => h('button', { type: 'button', class: 'link', onclick: () => { typed = email.value; mode = m; accountPage(); main.focus({ preventScroll: true }); } }, t);
  const form = h('form', { class: 'form', onsubmit: async e => {
    e.preventDefault(); const f = new FormData(form), to = f.get('email').trim(), password = f.get('password'); err.textContent = ''; const stop = working(btn, T[2]);
    try {
      const r = mode === 'signup' ? await sb.auth.signUp({ email: to, password, options: { data: { display_name: f.get('name').trim() }, emailRedirectTo: home() } })
        : mode === 'forgot' ? await sb.auth.resetPasswordForEmail(to, { redirectTo: home() + '?reset=1' })
        : await sb.auth.signInWithPassword({ email: to, password });
      if (r.error) throw r.error;
      typed = ''; if (mode !== 'forgot' && r.data.session) return;          // signed in: start() opens their binders
      const sure = mode === 'forgot' ? 'Look in your spam folder, and check that the address is right.' : 'Look in your spam folder. You may also have an account already, so try signing in.';
      main.replaceChildren(h('h1', {}, 'Check your email'), h('p', { class: 'lead' }, `If ${to} can be used here, a link is on its way. Open it on this device to continue.`), page && h('p', { class: 'lead' }, 'Your page stays in this browser. If the link opens in another one, come back here and sign in.'), h('p', { class: 'soft lead' }, `Nothing after a few minutes? ${sure}`), swap('signin', 'Back to sign in')); main.focus({ preventScroll: true });
    } catch (x) { err.textContent = plain(x) + (x.code === 'invalid_credentials' && (waysOn() || []).length ? ` If you came with ${listed(waysOn().map(w => w.name), 'or')} before, use that button.` : ''); stop(); }
  } },
    mode === 'signup' && h('label', {}, 'Display name', h('input', { name: 'name', autocomplete: 'nickname', maxlength: 40, required: true }), h('span', { class: 'soft small' }, 'People see this name on binders you share')),
    h('label', {}, 'Email', email),
    mode !== 'forgot' && h('label', {}, 'Password', h('input', { name: 'password', type: 'password', autocomplete: mode === 'signup' ? 'new-password' : 'current-password', minlength: mode === 'signup' ? 8 : null, required: true }), mode === 'signup' && h('span', { class: 'soft small' }, 'At least 8 characters')),
    err, btn, mode === 'signup' && agree());
  // Google and the like go first. On someone's very first visit there's a soft blank button until it's known which ones are on.
  const quick = h('div', { class: 'quick' }), paint = () => {
    const ways = waysOn(), or = h('span', { role: 'status' }, 'or'); quick.hidden = !!ways && !ways.length;
    quick.replaceChildren(...ways ? ways.map(w => {
      const btn = h('button', { type: 'button', class: 'way ' + w.id, onclick: async () => {
        top.textContent = ''; or.textContent = `Opening ${w.name}…`; const stop = working(btn); stay = () => { or.textContent = 'or'; stop(); };
        try { await leave(w, mode); } catch (x) { stay(); top.className = 'error'; top.textContent = plain(x); }
      } }, h('img', { src: w.logo, alt: '' }), `Continue with ${w.name}`); return btn;
    }) : [h('span', { class: 'way wait' })], agree(), h('p', { class: 'or' }, or));
  };
  if (mode === 'forgot') quick.hidden = true;
  else { const was = on; paint(); askWays().then(() => { if (on !== was) paint(); }, () => { if (on == null) quick.hidden = true; }); }
  const mine = S.binders.slice(0, 3);
  main.replaceChildren(h('div', { class: 'join' },
    h('div', {}, h('h1', {}, T[0]), h('p', { class: 'soft lead' + (mode === 'forgot' || page || mine.length ? '' : ' short') }, mode === 'forgot' ? 'Type your email and we’ll send a link to choose a new one.' : page ? 'Your page comes along. Then you can save it in a binder, and open that on any device.' : 'An account keeps your binders, opens them on any device, and lets you share them with a link.'),
      top, quick, form, h('div', { class: 'actions swaps' }, mode !== 'signin' && swap('signin', 'I already have an account'), mode !== 'signup' && swap('signup', 'Create an account'), mode === 'signin' && swap('forgot', 'Forgot password'))),
    page ? smallPage(page) : mine.length ? h('div', { class: 'preview', 'aria-hidden': 'true' }, mine.map(b => cover(b)))
      : h('ul', { class: 'preview' }, REASONS.map(([color, sign, title, text]) => h('li', {}, h('span', { class: 'cover ' + material(color), style: { '--cover': color } }, h('span', { class: 'window' }, icon(sign)), h('span', { class: 'strip' }, h('b', {}, title), h('span', { class: 'stats' }, text))))))));
}

const myName = () => S.profile && S.profile.display_name || '';
// Save is off until there's something new to save.
function nameForm(label, note, done, typing = () => {}) {
  const input = h('input', { name: 'name', required: true, maxlength: 40, autocomplete: 'nickname', value: myName() }), btn = h('button', { class: 'btn', disabled: true }, label), err = h('p', { class: 'error', role: 'alert' });
  const fresh = () => { const name = input.value.trim(); return name !== myName() && name; }, check = () => { btn.disabled = !fresh(); };
  input.addEventListener('input', () => { err.textContent = ''; check(); typing(input.value.trim()); });
  return h('form', { class: 'naming', onsubmit: async e => {
    e.preventDefault(); const name = fresh(); if (!name) return;
    err.textContent = ''; const stop = working(btn, 'Saving…');
    try { await S.setName(name); } catch (x) { stop(); err.textContent = 'Not saved. ' + plain(x); return; }
    stop(); check(); toast('Name saved'); done();
  } }, h('label', { class: 'named' }, 'Display name', input), btn, note && h('p', { class: 'soft small' }, note), err);
}
// Someone new who came with Google has no display name yet. The name Google knows isn't used or suggested, because this one is public.
function namePage() {
  document.body.dataset.page = 'name';
  const seen = h('b', {}, '…'), b = S.binders[0] || { id: '', name: 'Your binder', color: COVERS[0][0] };
  main.replaceChildren(h('div', { class: 'join' }, h('div', {}, h('h1', {}, 'Pick a display name'), h('p', { class: 'soft lead' }, 'People see it on binders you share, so it doesn’t have to be your real name. You can change it any time.'),
      nameForm('Save and continue', '', () => { render(); scrollTo(0, 0); main.focus({ preventScroll: true }); }, name => { seen.textContent = name || '…'; }),
      h('p', { class: 'soft small' }, `You’re signed in as ${S.user.email}. `, h('button', { type: 'button', class: 'link', onclick: e => signOut(e.currentTarget) }, 'Sign out'))),
    h('div', { class: 'preview one' }, cover(b), h('p', {}, 'Shared binders say', h('span', {}, 'collected by ', seen)))));
}

const section = (name, title, ...body) => h('section', { class: name }, h('h2', {}, title), ...body);
const initial = text => (window.Intl && Intl.Segmenter ? [...new Intl.Segmenter().segment(text)].map(x => x.segment) : [...text])[0].toUpperCase();
function profileBox() {
  const face = h('span', { class: 'avatar', 'aria-hidden': 'true' }), who = h('b');
  const fill = () => { face.textContent = initial(myName() || S.user.email || '?'); who.textContent = myName() || 'No display name yet'; }; fill();
  return section('me', 'Profile', h('div', { class: 'plate' }, face, h('p', {}, who, h('span', {}, S.user.email), h('span', { class: 'small' }, 'Member since ' + new Date(S.user.created_at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })))),
    nameForm('Save', 'People see this name on binders you share.', fill));
}

// Supabase keeps a list of the ways someone can sign in. A person who came with Google and set a password later can sign in with
// that too, but it isn't always on the list. So their account remembers it.
const wayIn = id => (S.user.identities || []).find(i => i.provider === id);
const hasPassword = () => !!wayIn('email') || !!(S.user.user_metadata || {}).has_password;
// Draws both boxes again, but only when something changed. A message stays, and so does the place the keyboard is at.
const waysNow = () => JSON.stringify([waysOn() && on, (S.user.identities || []).map(i => i.identity_id), hasPassword()]);
function repaintWays() {
  const at = $('.account .in'); if (!at || !S.user || at.dataset.now === waysNow()) return;
  const was = document.activeElement, row = was.closest('[data-way]'), i = [...document.querySelectorAll('.security button')].indexOf(was), text = at.querySelector('.error').textContent; if (text) said = { text };
  at.replaceWith(waysBox()); $('.account .security').replaceWith(securityBox());
  if (row || i >= 0) (row && $(`[data-way=${row.dataset.way}] button`) || document.querySelectorAll('.security button')[Math.max(i, 0)]).focus();
}
function waysBox() {
  const err = h('p', { class: 'error', role: 'alert' }, said && said.text), ways = waysOn() || []; said = null;
  const row = (id, mark, name, about, ...side) => h('li', { 'data-way': id }, h('span', { class: 'mark' }, mark), h('p', {}, h('b', {}, name), about && h('span', { class: 'soft small' }, about)), h('div', { class: 'state' }, side));
  const yes = () => h('span', { class: 'yes' }, icon(I.check), 'Connected');
  const others = WAYS.filter(w => wayIn(w.id) || ways.includes(w)).map(w => {
    const mine = wayIn(w.id), logo = h('img', { src: w.logo, alt: '' });
    if (!mine) return row(w.id, logo, w.name, '', h('button', { class: 'btn quiet', 'aria-label': 'Connect ' + w.name, onclick: async e => {
      err.textContent = ''; const stop = stay = working(e.currentTarget, 'Opening…'); try { await leave(w, 'connect'); } catch (x) { stop(); err.textContent = plain(x); }
    } }, 'Connect'));
    // Supabase only takes one off the list if there's another. What's left also has to be something that still works.
    const left = S.user.identities.filter(i => i !== mine && (i.provider === 'email' || ways.some(o => o.id === i.provider))), about = (mine.identity_data || {}).email;
    return row(w.id, logo, w.name, about, yes(), left.length ? h('button', { class: 'btn quiet', 'aria-label': 'Disconnect ' + w.name, onclick: () => confirmBox(`Disconnect ${w.name}?`, `From now on you’ll sign in with ${hasPassword() ? `${S.user.email} and your password` : listed(WAYS.filter(o => o !== w && wayIn(o.id)).map(o => o.name), 'or')}.`, 'Disconnect', async () => {
      try { await S.disconnect(mine); toast(`${w.name} is disconnected`); } catch (x) { toast(plain(x)); }
      sheet.close(); repaintWays();
    }, true, 'Disconnecting…') }, 'Disconnect') : !hasPassword() && h('span', { class: 'soft small' }, 'Your only way in'));
  });
  if (on == null) askWays().then(repaintWays, () => {});
  const box = section('in', 'Sign-in methods', h('ul', { class: 'rows' }, row('email', icon(I.mail), 'Email and password', S.user.email, hasPassword() ? yes() : h('button', { class: 'btn quiet', 'aria-label': 'Connect email and password', onclick: passwordBox }, 'Connect')), others), err);
  box.dataset.now = waysNow(); return box;
}
function securityBox() {
  const row = (sign, text, note, go) => h('li', {}, h('button', { onclick: go }, h('span', { class: 'mark' }, icon(sign)), h('span', {}, h('b', {}, text), note && h('span', { class: 'soft small' }, note))));
  return section('security', 'Security', h('ul', { class: 'rows' }, row(I.key, hasPassword() ? 'Change password' : 'Set a password', hasPassword() ? '' : 'To sign in with your email too', passwordBox), row(I.out, 'Sign out', '', e => signOut(e.currentTarget)),
    row(I.devices, 'Sign out on all devices', 'For a lost phone or a shared computer', () => confirmBox('Sign out on all devices?', 'This signs you out here too. A device that’s using your account right now can take up to an hour to follow.', 'Sign out everywhere', async () => {
      const { error } = await sb.auth.signOut({ scope: 'global' }).catch(error => ({ error })); toast(error ? 'Not signed out. ' + plain(error) : 'Signed out on all devices');
    }, true, 'Signing out…'))));
}
// This browser forgets who's signed in first, so it works without a connection too.
async function signOut(btn) { btn.disabled = true; (btn.querySelector('b') || btn).textContent = 'Signing out…'; await sb.auth.signOut({ scope: 'local' }).catch(() => {}); toast('Signed out'); }

// The background of the whole site. What someone picks is on the page right away, and goes to their account a moment after the
// last change, so dragging a slider is one save and not fifty. This browser's own copy (LOOK.keep) is only of what's saved.
const looks = { soon: 0, busy: false, say: () => {} };
function wear(look) { LOOK.apply(look); looks.say('Saving…'); clearTimeout(looks.soon); looks.soon = setTimeout(saveLook, 500); }
async function saveLook() {
  looks.soon = 0; if (looks.busy || !S.user) return;
  const user = S.user.id, look = LOOK.now; let bad = null; looks.busy = true;
  try { await S.setLook(look); } catch (e) { bad = e; }
  looks.busy = false; if (!S.user || S.user.id !== user) return;
  if (!bad) LOOK.keep(look);
  if (looks.soon) return; if (LOOK.now !== look) return saveLook();          // they picked another one meanwhile
  const why = bad && 'Not saved. ' + (['PGRST204', '42501', '23514'].includes(bad.code) ? 'This site’s database isn’t ready for backgrounds yet.' : plain(bad)), again = () => wear(LOOK.now);
  if (bad && !$('.looks')) toast(why, ['Try again', again]); else looks.say(why || 'Saved', bad && again);
}
// What's saved in their account counts, unless they're changing it right now. Someone who isn't signed in gets the default.
function dress() { if (looks.soon || looks.busy) return; const look = S.user && S.profile ? S.profile.background : null; LOOK.apply(look); LOOK.keep(look); }
const colorCode = text => { const t = text.trim().replace(/^#/, '').toLowerCase(); return /^[0-9a-f]{6}$/.test(t) ? '#' + t : /^[0-9a-f]{3}$/.test(t) ? '#' + t.replace(/./g, '$&$&') : null; };
function lookBox() {
  let { strength } = LOOK.now || LOOK.DEFAULT, frame = 0, gone = 0;
  const pick = (change, typing) => { wear({ ...LOOK.now || LOOK.DEFAULT, strength, ...change }); cancelAnimationFrame(frame); frame = requestAnimationFrame(() => paint(typing)); };
  const choice = (kind, value, name) => h('label', {}, h('input', { type: 'radio', name: 'look-' + kind, value, onchange: () => pick({ [kind]: value }) }), h('i', { style: kind === 'color' && { background: value } }), name);
  const colors = LOOK.COLORS.map(([name, c]) => choice('color', c, name)), patterns = Object.entries(LOOK.PATTERNS).map(([id, [name]]) => choice('pattern', id, name));
  const err = h('p', { class: 'error', id: 'code-e', role: 'alert' }), wheel = h('input', { type: 'color', 'aria-label': 'Color picker', oninput: () => pick({ color: wheel.value }) });
  const code = h('input', { id: 'code', type: 'text', maxlength: 7, spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-describedby': 'code-e', oninput: () => { wrong(''); const c = colorCode(code.value); if (c && code.value.length > 5) pick({ color: c }, true); },
    onchange: () => { const c = colorCode(code.value); if (c) { pick({ color: c }); code.value = c; } else wrong('Use a code like #1d2a44.'); } });
  const wrong = text => { err.textContent = text; code.setAttribute('aria-invalid', !!text); };
  const slider = h('input', { type: 'range', min: 1, max: LOOK.MOST, 'aria-describedby': 'soft-strong', oninput: () => { strength = +slider.value; pick({}); } });
  const force = h('div', { class: 'force' }, h('label', {}, 'Strength', slider), h('p', { class: 'soft small', id: 'soft-strong' }, h('span', {}, 'Subtle'), ' ', h('span', {}, 'Strong')));
  const says = h('div', { class: 'says', role: 'status' });
  looks.say = (text, again) => {
    says.className = again ? 'says bad' : 'says'; clearTimeout(gone); if (text === 'Saved') gone = setTimeout(() => says.replaceChildren(), 3000);
    says.replaceChildren(h('span', {}, text), ...again ? [h('button', { class: 'link', onclick: again }, 'Try again')] : []);
  };
  // The pictures of the patterns are on the chosen color, and always strong enough to see.
  const paint = typing => {
    const { color, pattern } = LOOK.now || LOOK.DEFAULT, { print } = LOOK.shades(color, true);
    for (const l of colors) l.firstChild.checked = l.firstChild.value === color;
    for (const l of patterns) { const id = l.firstChild.value, [, w] = LOOK.PATTERNS[id]; l.firstChild.checked = id === pattern; if (w) l.children[1].style.background = `${LOOK.tile(id, print, 8)} 0 0/${Math.round(w * .46)}px var(--bg)`; }
    wheel.value = color; if (!typing) { code.value = color; wrong(''); }
    slider.value = strength; force.hidden = pattern === 'none';
  };
  paint();
  return section('looks', 'Appearance', h('div', { class: 'rail' }, says), h('p', { class: 'soft' }, 'The background of the whole site, on every device you sign in on. Only you see it.'),
    h('div', {}, h('fieldset', { class: 'swatches' }, h('legend', {}, 'Color'), colors), h('div', { class: 'own' }, h('label', { for: 'code' }, 'Your own color'), wheel, code, err)),
    h('div', {}, h('fieldset', { class: 'swatches prints' }, h('legend', {}, 'Pattern'), patterns), force),
    h('button', { class: 'btn quiet', onclick: () => { strength = LOOK.DEFAULT.strength; wrong(''); wear(null); paint(); } }, 'Reset to default'));
}
addEventListener('storage', () => { if ($('.looks')) $('.looks').replaceWith(lookBox()); });          // changed in another tab

// The links to single pages they made, to look at or to delete. Nothing here if there are none.
function linksBox() {
  const list = h('ul', { class: 'rows' }), err = h('p', { class: 'error', role: 'alert' }), box = section('links', 'Links to your pages', h('p', { class: 'soft' }, 'Anyone who has one of these can open that page.'), list, err); box.hidden = true;
  const load = async () => {
    try {
      const all = await S.pageLinks(); box.hidden = !all.length; err.replaceChildren();
      list.replaceChildren(...all.map(l => h('li', {}, h('p', {}, h('b', {}, l.name), h('span', { class: 'soft small' }, `${l.page_cols}×${l.page_rows}, ${new Date(l.created_at).toLocaleDateString('en-US', { dateStyle: 'medium' })}`)), h('div', { class: 'state' }, h('a', { class: 'btn quiet', href: '#/p/' + l.id, 'aria-label': 'Open ' + l.name }, 'Open'),
        h('button', { class: 'btn quiet', 'aria-label': 'Delete the link to ' + l.name, onclick: async e => { const stop = working(e.currentTarget, 'Deleting…'); try { await dropLink(l, load); await load(); (box.querySelector('li button') || main).focus({ preventScroll: true }); } catch (x) { stop(); toast('Not deleted. ' + plain(x)); } } }, 'Delete')))));
    } catch (e) { if (/^(?:PGRST205|42P01)$/.test(e.code)) return; box.hidden = false; err.replaceChildren(plain(e) + ' ', h('button', { class: 'link', onclick: load }, 'Try again')); }
  };
  load(); return box;
}
// What this browser remembers about someone who deleted their account goes too: which binders and pages they had open, and their searches.
function forget() { for (const id in lastPages) delete lastPages[id]; ui.binder = ui.query = ''; found = null; ai.of = chat.of = 0; for (const [k, v] of Object.entries({ binder: '', pages: '{}', recent: '[]', emptied: '', ai: '{}', chat: '{}', 'chat-guest': '{}', after: '{}' })) mem.set(k, v); }
const deleteBox = () => section('leaving', 'Delete account', h('p', { class: 'soft' }, 'This deletes your account, every binder, every card in it and your links.'), h('button', { class: 'btn bad', onclick: () => confirmBox('Delete your account?', 'This deletes your account, every binder, every card in it and your links. It can’t be undone.', 'Delete my account', async () => {
  try { await S.deleteAccount(); forget(); location.hash = '#/'; toast('Account deleted'); } catch (e) { toast('Not deleted. ' + plain(e)); }
}, false, 'Deleting…') }, 'Delete account'));

function passwordForm(done, cancel) {
  const first = !hasPassword(), err = h('p', { class: 'error', role: 'alert' }), btn = h('button', { class: 'btn' }, 'Save password');
  const form = h('form', { class: 'form', onsubmit: async e => {
    e.preventDefault(); err.textContent = ''; const stop = working(btn, 'Saving…');
    const { data, error } = await sb.auth.updateUser({ password: new FormData(form).get('password'), ...!wayIn('email') && { data: { has_password: true } } }).catch(error => ({ error }));
    if (error) { stop(); err.textContent = plain(error); return; }
    S.user = data.user; toast(first ? 'Password set' : 'Password changed'); done();
  } }, h('input', { type: 'email', name: 'username', autocomplete: 'username', value: S.user.email || '', readonly: true, hidden: true }),       // so a password manager knows which account it's for
    h('label', {}, 'New password', h('input', { name: 'password', type: 'password', autocomplete: 'new-password', minlength: 8, required: true }), h('span', { class: 'soft small' }, 'At least 8 characters')), err, h('div', { class: 'actions' }, btn, cancel && h('button', { type: 'button', class: 'btn quiet', onclick: cancel }, 'Cancel')));
  return form;
}
const passwordBox = () => dialog(hasPassword() ? 'Change password' : 'Set a password', !hasPassword() && h('p', {}, `Then you can also sign in with ${S.user.email} and this password.`), passwordForm(() => { sheet.close(); repaintWays(); }, () => sheet.close()));

/* ---------- shared binder ---------- */
let shared = null;
const sharedCover = d => { const el = cover({ ...d, page_cols: S.size(d).cols, page_rows: S.size(d).rows }, d.cards); if (!d.share_values) el.querySelector('.stats b')?.remove(); return el; };
async function sharedPage(id) {
  if (!shared || shared.id !== id) {
    main.replaceChildren(h('p', { class: 'soft' }, 'Opening binder…'));
    try { shared = { id, page: 0, data: await S.shared(id) }; if (shared.data) await listsFor(shared.data.cards); } catch (e) { shared = null; return main.replaceChildren(h('p', { class: 'error' }, plain(e)), h('button', { class: 'btn', onclick: () => sharedPage(id) }, 'Try again')); }
    if (route().name !== 'b') return;
  }
  const d = shared.data;
  if (!d) return main.replaceChildren(h('h1', {}, 'This binder isn’t shared anymore'), h('p', { style: { 'margin-top': '10px' } }, 'Ask the owner for a new link, or ', h('a', { href: '#/' }, 'start your own binder'), '.'));
  document.title = `${d.name} on ${CONFIG.siteName}`;
  main.replaceChildren(h('div', { class: 'binder-head shared' }, h('div', { class: 'title' }, h('h1', {}, d.name), h('div', { class: 'stats' }, h('span', { class: 'soft' }, howMany(d.cards) + (d.owner ? `, collected by ${d.owner}` : '')), d.share_values && h('b', { 'data-shared': true }, worthText(d.cards)))),
    !S.user && h('div', { class: 'head-actions' }, h('a', { class: 'btn', href: '#/' }, 'Start your own'))),
    book(d, d.cards, { readOnly: true, page: () => shared.page, setPage: p => { shared.page = p; } }), h('section', { class: 'goal', 'data-goal': 'shared' }), d.share_values && h('section', { class: 'value', 'data-value': 'shared' }));
  paintStats();
  if (!shared.opened) { shared.opened = true; MOTION.open($('.book'), sharedCover(d)); }
}

/* ---------- a page someone shared ---------- */
let linked = null;
async function linkedPage(id) {
  if (!linked || linked.id !== id) {
    main.replaceChildren(h('p', { class: 'soft', role: 'status' }, 'Opening page…')); const here = location.hash, open = () => location.hash === here;
    try { const [data] = await Promise.all([S.linkedPage(id), CARDS.load('en')]); if (!open()) return; linked = { id, data }; }
    catch (e) { if (open()) main.replaceChildren(h('p', { class: 'error', role: 'alert' }, linkNot(e)), h('button', { class: 'btn', onclick: () => linkedPage(id) }, 'Try again')); return; }
  }
  const d = linked.data;
  if (!d) return main.replaceChildren(h('h1', {}, 'This page isn’t shared anymore'), h('p', { style: { 'margin-top': '10px' } }, 'Ask the owner for a new link, or ', h('a', { href: '#/page' }, 'design your own page'), '.'));
  document.title = `${d.name} on ${CONFIG.siteName}`; const size = { cols: d.page_cols, rows: d.page_rows }, ids = d.cards.map(x => x && briefOf(x) ? x : null), cards = draftCards({ slots: ids.map((x, i) => x && { key: 'p' + i, id: x, lock: false }) }), open = c => viewCard(briefOf(c.card_id), true), bare = !cards.some(c => c.own);
  const list = onPage(cards, size, { count: 1, now: () => 0, open, bare }), sums = h('section', { class: 'value' });
  main.replaceChildren(...[h('div', { class: 'binder-head shared' }, h('div', { class: 'title' }, h('h1', {}, d.name), h('div', { class: 'stats' }, h('span', { class: 'soft' }, plural(cards.length, 'card') + (d.owner ? `, page by ${d.owner}` : '')))),
      h('div', { class: 'head-actions' }, h('button', { class: 'btn', onclick: () => remix(d, ids) }, 'Remix'))),
    book({ id: 'link', color: d.color, ...d }, cards, { readOnly: true, open, pages: 1, single: true, page: () => 0, setPage: () => {} }),
    h('p', { class: 'hint soft small' }, `Remix makes your own copy, and you change it in a chat with an AI.${S.user ? '' : ' You can try that without an account.'}`), list, sums]);
  paintPages = () => { list.paint(); sums.replaceChildren(...draftValue(cards, { talked: true, budget: null, bare })); }; PRICES.want(cards); paintPages();
}
// Their own copy of it, in the page chat. If they were working on a page there, Undo goes back to it, right away or later.
function remix(d, ids) {
  openChat(); if (chat.job) return toast('The AI is still working on your own page', ['See it', () => { location.hash = '#/page'; }, true]);
  const { page, talk, past, typed, bad } = chat, size = { cols: d.page_cols, rows: d.page_rows };
  const copy = { ...newPage({ ...size, must: [] }), slots: ids.map((id, i) => id && ids.indexOf(id) === i ? { key: S.newId(), id, lock: false } : null), name: d.name, color: d.color };
  Object.assign(chat, { page: copy, talk: [{ who: 'ai', text: 'This is your own copy now. What should change?' }], past: page ? [...past, JSON.stringify(page)] : [], typed: '', bad: null }); keepChat(); location.hash = '#/page';
  if (page) toast(`“${page.name}” made room for this page`, ['Undo', () => { if (chat.job) stopChat(); Object.assign(chat, { page, talk, past, typed, bad }); keepChat(); render(); }]);
}

/* ---------- navigation ---------- */
function route() { const [name = 'home', a, b] = location.hash.replace(/^#\/?/, '').split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } }); return { name: name || 'home', a, b }; }
function nav() {
  const r = route().name;
  const tab = ['search', 'sets', 'account'].includes(r) ? r : ['b', 'p'].includes(r) ? null : '';
  $('nav').replaceChildren(...[['', 'Binders', I.binder], ['search', 'Add cards', I.search], ['sets', 'Sets', I.sets], ['account', S.user || !sb ? 'Account' : 'Sign up', I.user]].map(([k, t, i]) => h('a', { href: '#/' + k, 'aria-current': tab === k ? 'page' : null }, icon(i), t)));
}
function render() {
  if (!ui.ready) return;
  const r = route(), one = ['binder', 'edit'].includes(r.name) && S.binders.find(b => b.id === r.a); nav(); pages = paintSet = paintPages = null; faces.clear(); document.title = CONFIG.siteName; document.body.dataset.page = r.name;
  if (one) useBinder(one.id);
  if (!['search', 'sets'].includes(r.name)) ui.slot = null;
  if (!one || r.name !== 'binder') ui.marking = null;
  if (r.name !== 'new') ui.waiting = null;
  if (S.user && S.profile && !myName() && mode !== 'newpass' && !['b', 'p'].includes(r.name)) return namePage();
  if (r.name === 'search') return searchPage();
  if (r.name === 'sets') { if (r.a === 'ja' && !JAPANESE) history.replaceState(null, '', '#/sets'); else if (r.b) return setPage(r.a === 'ja' ? 'ja' : 'en', r.b); return setsPage(); }
  if (r.name === 'account') return accountPage();
  if (r.name === 'b') return sharedPage(r.a);
  if (r.name === 'p') return linkedPage(r.a);
  if (r.name === 'new' && r.a === 'ai' && sb) return aiPage(r.b);
  if (r.name === 'page' && sb) return chatPage(r.a);
  if (r.name === 'new') { const lang = r.a === 'ja' && JAPANESE ? 'ja' : 'en'; return r.b && API.setOf(lang, r.b) ? makePage(null, lang, r.b) : r.a === 'custom' || ui.waiting ? makePage() : kindPage(); }
  if (one) return r.name === 'edit' ? makePage(one) : binderPage(one);
  if (r.a) history.replaceState(null, '', '#/');       // that binder is gone
  shelfPage();
}
let last = route(), shelfY = 0;
const onShelf = id => $(`.shelf a[href="#/binder/${CSS.escape(id)}"] .cover`);
addEventListener('hashchange', () => {
  if (sheet.open) sheet.close();
  if (toastBox.dataset.at !== location.hash) dropOffer();
  const from = last, to = last = route(), leaving = $('.shelf');
  // A binder opens from where its cover was, and goes back there.
  const opens = to.name === 'binder' && from.name !== 'edit' && (onShelf(to.a) || $('.preview .cover')), closes = from.name === 'binder' && to.name === 'home' && $('.book');
  const spot = opens ? opens.getBoundingClientRect() : closes ? MOTION.closed(closes) : null;
  if (leaving) shelfY = scrollY;
  if (from.name === 'sets' && !from.b) setsY = scrollY;
  stopPicking(); render(); scrollTo(0, closes ? shelfY : from.b && to.name === 'sets' && !to.b ? setsY : 0); main.focus({ preventScroll: true });
  if (to.name === 'search') focusSearch();
  MOTION.clear();
  const b = S.binders.find(b => b.id === (opens ? to.a : from.a));
  if (opens && b && $('.book')) MOTION.open($('.book'), cover(b), spot);
  if (closes && b && onShelf(b.id)) MOTION.shut(spot, cover(b), onShelf(b.id));
});
addEventListener('keydown', e => { if (sheet.open || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; if (pages && e.key === 'ArrowRight') pages.turn(1); if (pages && e.key === 'ArrowLeft') pages.turn(-1); if (e.key === 'Escape' && many.range) { many.range = null; paintPicks(); } else if (e.key === 'Escape' && (ui.moving || ui.marking || many.on)) { ui.moving = ui.marking = null; stopPicking(); redraw(); } });
// An open binder shows two pages on a wide screen and one on a narrow one. If a page is turning, let it land first.
// Other screens stay as they are, so turning a phone sideways doesn't empty a form.
const relayout = () => { if (pages && pages.busy()) setTimeout(relayout, 100); else if (pages) render(); };
wide.addEventListener('change', relayout);

const busy = () => sheet.open || pages && pages.busy() || many.on || !!$('.make,.form,.naming');       // don't redraw over a form someone is filling in, or cards they're selecting
S.onChange = () => { if (ui.ready && !busy()) render(); };
let hiddenAt = 0;       // coming back after a while: pick up changes made on another device
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { hiddenAt = Date.now(); if (looks.soon) { clearTimeout(looks.soon); saveLook(); } return; }          // don't wait with saving: they may be closing the page
  if (Date.now() - hiddenAt > HOUR) refreshPrices();
  if (!S.user || busy() || Date.now() - hiddenAt < 30000 || !['home', 'binder', 'sets'].includes(route().name)) return;
  try { await S.load(); dress(); if (!busy()) render(); } catch {}
});

/* ---------- start ---------- */
// English names of Japanese cards, and pictures for cards that have none of their own, are in the card lists.
// Give those a moment to get here. If it takes longer, they show up when they do.
function listsFor(cards) {
  const need = ['en', 'ja'].filter(lang => !CARDS.ready(lang) && cards.some(c => c.lang === lang && !byHand(c) && (lang === 'ja' || !API.hasPicture(c)))); if (!need.length) return;
  let late = false; const here = Promise.all(need.map(lang => CARDS.load(lang).catch(() => {}))).then(() => { if (late && !busy()) render(); });
  return Promise.race([here, wait(900).then(() => { late = true; })]);
}
// Someone Google sent back, or who tapped a link in an email: where they start, and what they're told. Gives back what to say once it's open.
async function landed(user) {
  const { via, why, reset, code, error } = S.back, way = WAYS.find(w => w.id === via), go = hash => history.replaceState(null, '', home() + hash); if (!code && !error) return;
  if (!error && user && !(await sb.auth.initialize()).error) {
    if (reset) mode = 'newpass';
    go(reset || why === 'connect' ? '#/account' : cameFor()); return way && why === 'connect' && `${way.name} is connected`;
  }
  const canceled = error === 'access_denied', name = way && way.name;
  go(user && !way && !reset ? '' : '#/account'); if (user && !way) return;
  if (user) said = { text: canceled ? `You canceled, so ${name} isn’t connected.` : error === 'identity_already_exists' ? `That ${name} account is already connected to a ${CONFIG.siteName} account.` : `${name} couldn’t be connected. Try again.` };
  else if (way) { mode = why === 'signup' ? why : 'signin'; said = { text: canceled ? 'You canceled, so you’re not signed in. Try again, or use your email.' : `Signing in with ${name} didn’t work. Try again, or use your email.` }; }
  else if (reset) { mode = 'forgot'; said = { text: error ? 'That link has expired or was used already. Get a new one here.' : 'That link only works in the browser where you asked for it. Get a new one here.' }; }
  else { mode = 'signin'; said = error ? { text: 'That link has expired or was used already. Try signing in. If that doesn’t work, create your account again to get a new link.' } : { text: 'Your email address is confirmed. Sign in to continue.', good: true }; }
}
async function start(user, came) {
  S.user = user; found = shared = linked = null; ui.moving = ui.marking = null; clearTimeout(looks.soon); looks.soon = 0; looks.busy = false;
  const slow = setTimeout(() => { if (user && !ui.ready) main.replaceChildren(h('p', { class: 'soft', role: 'status' }, 'Opening your binders…')); }, 700);
  try { await S.load(); }
  catch (e) { main.replaceChildren(h('h1', {}, 'Couldn’t open your collection'), h('p', { style: { margin: '10px 0' } }, plain(e)), h('button', { class: 'btn', onclick: () => start(user, came) }, 'Try again')); return; } finally { clearTimeout(slow); }
  dress(); await listsFor(S.cards); if ((S.user || {}).id !== (user || {}).id) return;          // someone else signed in meanwhile
  ui.ready = true; if (came && route().name === 'account') location.hash = cameFor(); else render();         // came: they just signed in on the account page
  refreshPrices();
  // Searching and looking through sets need the card list, so get it while nothing else is going on.
  (window.requestIdleCallback || setTimeout)(() => { CARDS.load(ui.lang).catch(() => {}); if (sb && !user && on == null) askWays().catch(() => {}); });
}
if (!sb) start(null);
else {
  if (S.back.code) main.replaceChildren(h('p', { class: 'soft', role: 'status' }, S.back.why === 'connect' ? 'Connecting…' : S.back.reset ? 'One moment…' : 'Signing you in…'));
  let current;
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') mode = 'newpass';
    const user = session ? session.user : null, id = user ? user.id : null;
    const first = current === undefined, same = current === id; current = id;
    // Supabase asks that no other calls run inside this callback, so step out of it.
    setTimeout(async () => {
      const news = first && await landed(user);
      if (mode === 'newpass' && user) { history.replaceState(null, '', location.pathname + '#/account'); }
      if (first || !same) { if (!first && mode !== 'newpass') { mode = 'signin'; if (!id) location.hash = '#/'; } await start(user, !first && mode !== 'newpass'); if (news) toast(news); }
      else if (event === 'PASSWORD_RECOVERY') render();
      else S.user = user;
    });
  });
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();

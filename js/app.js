(() => {
const S = STORE, sb = S.sb, $ = s => document.querySelector(s);
const main = $('#main'), sheet = $('#sheet'), toastBox = $('#toast');
// Every cover color is a material. Only the color is saved with a binder. The pictures are in textures/, named in styles.css.
const COVERS = [['#7a2e5d', 'silk', 'Plum'], ['#2b4c9b', 'denim', 'Cobalt'], ['#1f6b4f', 'leather', 'Forest'], ['#a63a24', 'linen', 'Brick'], ['#0f6674', 'waves', 'Teal'], ['#855600', 'corduroy', 'Ochre'], ['#3a424b', 'nylon', 'Graphite']];
const material = color => (COVERS.find(c => c[0] === color) || [])[1] || 'plain';
const GRADERS = ['PSA', 'BGS', 'CGC', 'SGC'];
const wide = matchMedia('(min-width:900px)'), coarse = matchMedia('(pointer:coarse)');

const mem = { get: (k, d = '') => { try { return localStorage.getItem('mekuru.' + k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('mekuru.' + k, v); } catch {} } };
const JAPANESE = !!CONFIG.japanese;        // off: everything is in English, whatever this browser used last
const ui = { lang: JAPANESE && mem.get('lang') === 'ja' ? 'ja' : 'en', binder: mem.get('binder', ''), page: 0, moving: null, slot: null, waiting: null, query: '', rarity: undefined, ready: false };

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
const I = { binder: 'M5 3h14v18H5zM9 3v18', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', sets: 'M4 6h2M4 12h2M4 18h2M10 6h10M10 12h10M10 18h10', user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c1-4 4-6 8-6s7 2 8 6', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18' };
let toastTimer;
function toast(text, action, fn) {
  clearTimeout(toastTimer);
  const close = () => toastBox.replaceChildren();
  toastBox.replaceChildren(h('div', {}, h('span', {}, text), action && h('button', { onclick: () => { close(); fn(); } }, action)));
  // The top layer hides everything outside an open dialog, so put the message in there.
  (sheet.open ? sheet : document.body).append(toastBox);
  toastTimer = setTimeout(close, action ? 6000 : 4000);
}
const plain = e => /fetch|network|load failed/i.test(e && e.message || '') ? 'Can’t reach the server. Check your connection and try again.' : (e && e.message) || 'That didn’t work. Try again.';
S.onError = e => { toast('Not saved. ' + plain(e)); render(); };
const quiet = p => p && p.catch(() => {});       // store.js has already reported it
const usd = n => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const eur = n => n.toLocaleString('en-US', { style: 'currency', currency: 'EUR' });
const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;

function dialog(title, ...body) {
  sheet.replaceChildren(h('div', { class: 'dlg' }, h('div', { class: 'dlg-head' }, h('h2', { id: 'dlg-t' }, title), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => sheet.close() }, icon(I.close))), ...body));
  sheet.setAttribute('aria-labelledby', 'dlg-t');
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
sheet.addEventListener('close', () => { document.body.append(toastBox); sheet.replaceChildren(); });
function confirmBox(title, text, label, fn, safe) {
  dialog(title, h('p', {}, text), h('div', { class: 'actions' }, h('button', { class: 'btn' + (safe ? '' : ' bad solid'), onclick: async e => { e.currentTarget.disabled = true; await fn(); if (sheet.open) sheet.close(); } }, label), h('button', { class: 'btn quiet', onclick: () => sheet.close() }, 'Cancel')));
}

/* ---------- cards ---------- */
// Cards without a picture get a blank card with their name, number and set on it. Every card from one set shares a color.
const TINTS = ['#dba58d', '#dcc07a', '#afc286', '#8fbcae', '#98b3d2', '#b3a8cd', '#d3a1b8', '#c4b79f'];
const tint = id => TINTS[[...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % TINTS.length];
// now: load it right away, even if it isn't on screen yet
function face(c, quality = 'low', now) {
  const blank = () => h('div', { class: 'face noimg', style: { '--tint': tint(c.set_id === 'manual' ? c.set_name : c.set_id), '--len': c.number.length || 1 } }, h('div', {}, h('b', {}, c.name), h('i', {}, c.number), h('span', {}, c.set_name)));
  const links = API.pictures(c, quality); if (!links.length) return blank();
  const img = h('img', { class: 'face', alt: '', loading: now || quality === 'high' ? null : 'lazy', decoding: now ? 'sync' : null, draggable: 'false' });
  const next = () => { const src = links.shift(); if (src) img.src = src; else img.replaceWith(blank()); };
  img.addEventListener('error', next);
  img.addEventListener('load', () => { if (API.isStandIn(img)) next(); });
  next(); return img;
}
const label = c => { const en = c.lang === 'ja' ? API.englishHint(c.name) : ''; return en ? `${c.name} (${en})` : c.name; };
const numberOf = c => c.number + (c.set_total && /^\d+$/.test(c.number) && !/Promos$/.test(c.set_name) ? '/' + c.set_total : '');     // promos have no total on the card
const where = c => [numberOf(c), c.set_name].filter(Boolean).join(', ');
const byHand = c => c.set_id === 'manual';
const finishName = k => k.replace(/-/g, ' ').replace('holofoil', 'holo').replace(/^./, m => m.toUpperCase());
function bestFinish(p) { const k = Object.keys(p && p.usd || {}); return ['normal', 'holofoil', 'unlimited', 'unlimited-holofoil'].find(x => k.includes(x)) || k[0] || null; }
function worth(c) {
  if (c.custom_usd != null) return { usd: Number(c.custom_usd), from: 'Your own price' };
  const p = c.prices; if (!p) return {};
  const f = c.finish && p.usd && p.usd[c.finish] ? c.finish : bestFinish(p);
  if (f) return { usd: p.usd[f], from: `TCGplayer price, ${finishName(f).toLowerCase()}, ungraded` };
  if (p.eur) return { eur: p.eur, from: 'Cardmarket price, ungraded' };
  return {};
}
function total(cards) {
  let u = 0, e = 0, none = 0;
  for (const c of cards) { const w = worth(c); if (w.usd != null) u += w.usd; else if (w.eur) e += w.eur; else none++; }
  return { text: [u || !e ? usd(u) : null, e ? eur(e) : null].filter(Boolean).join(' + '), none };
}
const ownKey = c => c.lang + ':' + c.card_id;
const owned = () => { const m = new Map(); for (const c of S.cards) m.set(ownKey(c), (m.get(ownKey(c)) || 0) + 1); return m; };
// The binder new cards go into: the last one used. Null when there are no binders at all.
const activeBinder = () => S.binders.find(b => b.id === ui.binder) || S.binders[0] || null;
function useBinder(id) { if (ui.binder === id) return; ui.binder = id; mem.set('binder', id); ui.page = 0; ui.moving = ui.slot = null; }
const perPage = size => size.cols * size.rows;
const sizeText = size => `${size.cols}×${size.rows}`;
const pageOf = (b, position) => Math.floor(position / perPage(S.size(b)));

function addCard(brief) {
  const b = activeBinder(), slot = ui.slot; ui.slot = null;
  if (!b) { ui.waiting = brief; location.hash = '#/new'; return; }      // make a binder first, then this card goes in
  const { card, saved } = S.addCard(b.id, brief, slot);
  const page = ui.page = pageOf(b, card.position);
  if (slot != null) location.hash = '#/binder/' + b.id;
  else redraw();
  toast(`Added to ${b.name}, page ${page + 1}`, 'Undo', () => { quiet(S.removeCard(card.id)); redraw(); });
  quiet(saved.then(() => refreshPrice([card])));
  return card;
}

// Search results stay put when a card is added. Only the "You have 2" lines change.
const redraw = () => route().name === 'search' ? paintOwned() : render();
function paintOwned() { const own = owned(); for (const el of document.querySelectorAll('[data-own]')) { const n = own.get(el.dataset.own); el.textContent = n ? `You have ${n}` : ''; } }

/* Prices are kept with each card and refreshed about once a day. */
async function refreshPrice(cards, fresh) {
  const groups = new Map();
  for (const c of cards) if (!byHand(c)) (groups.get(ownKey(c)) || groups.set(ownKey(c), []).get(ownKey(c))).push(c);
  const queue = [...groups.values()]; let changed = false;
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let g; (g = queue.shift());) {
      try {
        const d = await API.details(g[0].lang, g[0].card_id, fresh); if (!d) continue;
        for (const c of g) if (S.cards.some(x => x.id === c.id)) { await S.updateCard(c.id, { prices: d.prices }); changed = true; }
      } catch {}
    }
  }));
  if (changed) paintStats();
}
function refreshStale() {
  const old = Date.now() - 864e5;
  const stale = S.cards.filter(c => !byHand(c) && (!c.prices || Date.parse(c.prices.at) < old)).slice(0, 100);
  if (stale.length) refreshPrice(stale, true);
}

/* ---------- binder ---------- */
let pages = null;          // the pages on screen (see js/motion.js)
function pocket(c, pos, o) {
  const props = { class: 'pocket' + (c ? c.grader ? ' full slab' : ' full' : pos === o.free ? ' first' : '') + (c && ui.moving === c.id ? ' picked' : ''), 'data-pos': pos };
  if (o.readOnly) {
    if (!c) return h('div', { class: 'pocket' });
    return h('button', { ...props, 'aria-label': `${label(c)}, ${where(c)}`, onclick: () => viewCard(c) }, face(c, o.quality, true), gradeTag(c));
  }
  const drag = {
    ondragover: e => { e.preventDefault(); e.currentTarget.classList.add('drop'); },
    ondragleave: e => e.currentTarget.classList.remove('drop'),
    ondrop: e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (S.cards.some(x => x.id === id)) move(id, pos); },
  };
  const click = () => {
    if (ui.moving) return move(ui.moving, pos);
    if (c) return editCard(c);
    ui.slot = pos; location.hash = '#/search';
  };
  const nth = pos % perPage(o.size) + 1;
  const name = ui.moving ? `Move here, pocket ${nth}` : c ? `${label(c)}, ${where(c)}` : `Add a card to pocket ${nth}`;
  return h('button', { ...props, ...drag, 'aria-label': name, onclick: click, draggable: c ? 'true' : null,
    ondragstart: c && (e => { e.dataTransfer.setData('text/plain', c.id); e.dataTransfer.effectAllowed = 'move'; }) },
    c ? [face(c, o.quality, true), gradeTag(c)] : h('span', { class: 'plus' }, icon(I.plus)));
}
const gradeTag = c => c.grader && h('span', { class: 'grade' }, h('span', {}, c.grader), ' ', h('span', {}, c.grade || ''));
function move(id, pos) { ui.moving = null; quiet(S.moveCard(id, pos)); render(); }

// The open binder. b: its color and size. o: where to keep the page we're on, and if it can only be looked at.
function book(b, cards, o) {
  const byPos = new Map(cards.map(c => [c.position, c])), size = S.size(b), n = perPage(size), step = wide.matches ? 2 : 1;
  const last = cards.reduce((m, c) => Math.max(m, c.position), -1);
  let count = Math.max(2, Math.floor(last / n) + (o.readOnly ? 1 : 2)); if (count % 2) count++;
  if (o.readOnly && step === 1) count = Math.max(1, Math.floor(last / n) + 1);
  let at = Math.min(Math.floor(o.page() / step) * step, count - step); if (at < 0) at = 0;
  o.setPage(Math.max(at, Math.min(o.page(), at + step - 1)));
  // Big pockets on sharp screens need the big pictures.
  const how = { ...o, size, free: o.readOnly ? -1 : S.freeSlot(b.id), quality: (wide.matches ? 480 : innerWidth - 48) / size.cols * devicePixelRatio > 360 ? 'high' : 'low' };
  const made = new Map(), make = p => h('div', { class: 'sheet' }, Array.from({ length: n }, (_, i) => pocket(byPos.get(p * n + i), p * n + i, how)));
  const page = p => made.get(p) || made.set(p, make(p)).get(p), blank = () => h('div', { class: 'sheet' }, Array.from({ length: n }, () => h('div', { class: 'pocket' })));
  const halves = Array.from({ length: step }, () => h('div', { class: 'half' })), says = h('span', { class: 'count', 'aria-live': 'polite' });
  const stage = h('div', { class: 'stage' }, halves, h('div', { class: 'rings' }, ['14%', '50%', '86%'].map(top => h('i', { style: { top } }))));
  const el = h('div', { class: `book ${material(b.color)}` + (step === 2 ? ' two' : '') + (ui.moving ? ' moving' : ''), style: { '--c': size.cols, '--r': size.rows, '--cover': b.color }, role: 'group', 'aria-label': 'Binder pages' }, stage);
  const can = d => at + d * step >= 0 && at + d * step < count;
  const prev = h('button', { class: 'step prev', 'aria-label': 'Previous page', onclick: () => pages.turn(-1) }, icon(I.left));
  const next = h('button', { class: 'step next', 'aria-label': 'Next page', onclick: () => pages.turn(1) }, icon(I.right));
  const show = () => {
    halves.forEach((half, i) => half.replaceChildren(page(at + i)));
    says.textContent = step === 2 ? `Pages ${at + 1}–${at + 2} of ${count}` : `Page ${at + 1} of ${count}`;
    prev.disabled = !can(-1); next.disabled = !can(1);
    setTimeout(() => { if (el.isConnected) for (let p = at - step; p < at + 2 * step; p++) if (p >= 0 && p < count) page(p); }, 500);      // get the pages on either side ready
  };
  show();
  pages = MOTION.pager({ book: el, stage, halves, cols: size.cols, at: () => at, page, blank, can, turned: d => { at += d * step; o.setPage(at); show(); } });
  return h('div', { class: 'reader' }, prev, el, next, says);
}
function stats(cards, full) {
  const t = total(cards);
  return [h('span', { class: 'soft' }, plural(cards.length, 'card') + (t.none && full ? `, ${t.none} without a price` : '')), cards.length ? h('b', {}, t.text) : ''];
}
function paintStats() {
  for (const box of document.querySelectorAll('[data-stats]')) {
    box.replaceChildren(...stats(S.inBinder(box.dataset.stats), box.dataset.full));
  }
}
const back = (href, text) => h('a', { class: 'back', href }, icon(I.left), text);
function binderPage(b) {
  const cards = S.inBinder(b.id);
  if (ui.moving && !S.cards.some(c => c.id === ui.moving)) ui.moving = null;
  const moving = S.cards.find(c => c.id === ui.moving);
  main.replaceChildren(
    ...[h('div', { class: 'binder-head' }, back('#/', 'All binders'),
      h('div', { class: 'head-actions' }, h('a', { class: 'btn quiet', href: '#/edit/' + b.id }, 'Edit'), h('button', { class: 'btn quiet', onclick: () => shareBinder(b) }, 'Share')),
      h('div', { class: 'title' }, h('h1', {}, b.name), h('div', { class: 'stats', 'data-stats': b.id, 'data-full': true }))),
    moving && h('div', { class: 'note' }, h('p', {}, `Tap the pocket where ${label(moving)} should go. Turn pages to go further.`), h('button', { class: 'btn quiet', onclick: () => { ui.moving = null; render(); } }, 'Cancel')),
    book(b, cards, { page: () => ui.page, setPage: p => { ui.page = p; } }),
    !cards.length && h('p', { class: 'hint' }, 'Tap any pocket to find a card and slide it in.'),
    !S.user && cards.length > 0 && h('p', { class: 'hint soft small' }, sb ? [h('a', { href: '#/account' }, 'Create an account'), ' to keep this binder and see it on your other devices.'] : 'Saved in this browser only.')].filter(Boolean));
  paintStats();
}

/* ---------- shelf ---------- */
// A closed binder: its material, the first card showing through a window, and a paper strip around it.
// Thicker with more pages in use, and shaped like its pages.
function cover(b, cards = S.inBinder(b.id)) {
  const size = S.size(b), used = cards.length ? pageOf(b, cards.at(-1).position) + 1 : 0;
  return h('span', { class: 'cover ' + material(b.color), style: { '--cover': b.color, '--shape': Math.min(.98, Math.max(.64, .735 * size.cols / size.rows)), '--thick': Math.min(8, 2 + Math.ceil(used / 2)) } },
    h('span', { class: 'window', 'aria-hidden': 'true' }, cards.length > 0 && face(cards[0], 'low', true)),
    h('span', { class: 'strip' }, h('b', {}, b.name || 'Your binder'), h('span', { class: 'stats', 'data-stats': b.id }, stats(cards))));
}
const chip = b => h('i', { class: 'chip ' + material(b.color), style: { '--cover': b.color } });
function shelfPage() {
  if (!S.binders.length) return S.user && S.guest() ? main.replaceChildren(h('h1', {}, 'Welcome'), guestNote(), h('a', { class: 'link', href: '#/new' }, 'Or start with a new binder')) : makePage();
  main.replaceChildren(...[S.user && S.guest() && guestNote(), h('h1', {}, 'Your binders'),
    h('ul', { class: 'shelf' },
      S.binders.map(b => h('li', {}, h('a', { href: '#/binder/' + b.id }, cover(b)))),
      h('li', {}, h('a', { href: '#/new' }, h('span', { class: 'cover new' }, icon(I.plus), h('span', { class: 'strip' }, h('b', {}, 'New binder'))))))].filter(Boolean));
}
function guestNote() {
  const g = S.guest(), what = plural(g.binders, 'binder') + (g.cards ? ` with ${plural(g.cards, 'card')}` : '');
  return h('div', { class: 'note' }, h('p', {}, `You made ${what} on this device before signing in.`), h('button', { class: 'btn', onclick: async e => {
    e.currentTarget.disabled = true;
    try { const n = await S.importGuest(); toast(`Moved ${plural(n.binders, 'binder')} into your account`); } catch (x) { toast(plain(x)); }
    render();
  } }, 'Move to my account'));
}

/* ---------- make or edit a binder ---------- */
const SIZES = [{ cols: 1, rows: 1 }, { cols: 2, rows: 2 }, { cols: 3, rows: 3 }, { cols: 4, rows: 3 }, { cols: 4, rows: 4 }];
const miniPage = size => h('span', { class: 'mini', 'aria-hidden': 'true', style: { '--c': size.cols, '--r': size.rows } }, Array.from({ length: perPage(size) }, () => h('i')));
function makePage(b) {
  const was = S.size(b || {}), preset = SIZES.some(z => sizeText(z) === sizeText(was));
  const look = { name: b ? b.name : '', color: b ? b.color : COVERS[(S.binders.length + 3) % 7][0], ...was };
  let custom = !preset;
  const count = b ? S.inBinder(b.id).length : 0, waiting = !b && ui.waiting;
  const preview = h('div', { class: 'preview', 'aria-hidden': 'true' }), warning = h('p', { class: 'soft small', role: 'status' }), sizes = h('div', { class: 'sizes' }), sides = h('div', { class: 'sides' });
  const resized = () => count > 0 && sizeText(look) !== sizeText(was);
  const paint = () => {
    preview.replaceChildren(cover({ ...look, id: b && b.id, page_cols: look.cols, page_rows: look.rows }), miniPage(look));
    warning.textContent = resized() ? `Your ${plural(count, 'card')} will move to different pockets.` : '';
    sides.hidden = !custom;
    const own = sizes.querySelector('[data-custom]'); if (own) own.replaceChildren(miniPage(custom ? look : { cols: 5, rows: 3 }));
  };
  const option = (value, on, picture, title, note) => h('label', { class: 'size' }, h('input', { type: 'radio', name: 'size', value, checked: on, onchange: () => {
    custom = value === 'custom';
    if (!custom) [look.cols, look.rows] = value.split('×').map(Number);
    fillSides(); paint();
  } }), picture, h('b', {}, title), note && h('span', { class: 'soft small' }, note));
  sizes.append(...SIZES.map(z => option(sizeText(z), !custom && sizeText(z) === sizeText(was), miniPage(z), sizeText(z), perPage(z) + '-pocket')),
    option('custom', custom, h('span', { 'data-custom': true }), 'Custom', '1 to 5 each way'));
  const fillSides = () => sides.replaceChildren(...[['cols', 'Across'], ['rows', 'Down']].map(([k, t]) => h('div', { class: 'side-row' }, h('span', { id: 'side-' + k }, t), h('div', { class: 'seg', role: 'group', 'aria-labelledby': 'side-' + k },
    [1, 2, 3, 4, 5].map(n => h('button', { type: 'button', 'aria-pressed': String(look[k] === n), onclick: () => { look[k] = n; fillSides(); paint(); sides.querySelectorAll('.seg')[k === 'cols' ? 0 : 1].children[n - 1].focus(); } }, n))))));
  const save = () => {
    const row = { name: look.name.trim(), color: look.color, page_cols: look.cols, page_rows: look.rows };
    if (b) {
      // Stay with the same cards when the pages change size.
      if (ui.binder === b.id) ui.page = Math.floor(ui.page * perPage(was) / perPage(look));
      quiet(S.updateBinder(b.id, row)); location.hash = '#/binder/' + b.id; return;
    }
    const { binder, saved } = S.addBinder(row); quiet(saved);
    useBinder(binder.id); ui.waiting = null; location.hash = '#/binder/' + binder.id;
    if (waiting) addCard(waiting);
  };
  const form = h('form', { class: 'make', onsubmit: e => {
    e.preventDefault(); if (!look.name.trim()) return form.elements.name.focus();
    if (!resized()) return save();
    const pages = size => plural(Math.floor(S.inBinder(b.id).at(-1).position / perPage(size)) + 1, 'page');
    confirmBox(`Change to ${sizeText(look)} pages?`, `Your ${plural(count, 'card')} will stay in the same order but move to different pockets, from ${pages(was)} to ${pages(look)}. You can change the size back later.`, 'Change page size', save, true);
  } },
    preview,
    h('div', { class: 'fields' },
      h('label', {}, 'Name', h('input', { name: 'name', required: true, maxlength: 60, value: look.name, placeholder: '30th Celebration', autocomplete: 'off', oninput: e => { look.name = e.target.value; paint(); } })),
      h('fieldset', {}, h('legend', {}, 'Page size, across × down'), sizes, sides, warning),
      h('fieldset', { class: 'swatches' }, h('legend', {}, 'Cover'), COVERS.map(([c, tex, name]) => h('label', { class: tex, style: { '--cover': c } }, h('input', { type: 'radio', name: 'color', value: c, checked: c === look.color, 'aria-label': `${name} ${tex}`, onchange: () => { look.color = c; paint(); } }), h('i'), tex[0].toUpperCase() + tex.slice(1)))),
      h('div', { class: 'actions' }, h('button', { class: 'btn' }, b ? 'Save changes' : 'Make binder'),
        b && h('button', { type: 'button', class: 'btn bad', onclick: () => confirmBox(`Delete ${b.name}?`, count ? `This removes the binder and the ${plural(count, 'card')} in it. It can’t be undone.` : 'This binder is empty. It can’t be undone.', 'Delete binder', async () => { await quiet(S.removeBinder(b.id)); mem.set('emptied', '1'); location.hash = '#/'; }) }, 'Delete binder'))));
  fillSides(); paint();
  main.replaceChildren(...[(b || S.binders.length > 0) && back(b ? '#/binder/' + b.id : '#/', b ? 'Back to binder' : 'All binders'),
    h('h1', {}, b ? 'Edit binder' : S.binders.length ? 'New binder' : mem.get('emptied') ? 'Your shelf is empty' : 'Make your first binder'),
    waiting ? h('p', { class: 'soft' }, `${label(waiting)} will go in first.`) : !b && !S.binders.length && h('p', { class: 'soft' }, mem.get('emptied') ? 'Make a new binder to start again.' : 'Give it a name, pick a page size and a cover, then fill it with cards.'), form].filter(Boolean));
}
const home = () => location.href.split(/[?#]/)[0];
function shareBinder(b) {
  if (!S.user) return dialog('Share this binder', h('p', {}, 'You need an account to share, so the link keeps working when you close this page.'), h('div', {}, h('a', { class: 'btn', href: '#/account', onclick: () => sheet.close() }, 'Go to account')));
  const url = b.share_id && `${home()}#/b/${b.share_id}`;
  const again = async p => { await quiet(p); if (sheet.open) shareBinder(b = S.binders.find(x => x.id === b.id)); };
  dialog('Share this binder',
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!b.share_id, onchange: e => again(S.updateBinder(b.id, { share_id: e.target.checked ? S.shareCode() : null })) }), 'Anyone with the link can look through it'),
    b.share_id ? [
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: b.share_values, onchange: e => again(S.updateBinder(b.id, { share_values: e.target.checked })) }), 'Show what the cards are worth'),
      h('input', { readonly: true, value: url, 'aria-label': 'Link', onfocus: e => e.target.select() }),
      h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast('Press and hold the link to copy it'); } } }, 'Copy link'),
        navigator.share && h('button', { class: 'btn quiet', onclick: () => navigator.share({ title: b.name, url }).catch(() => {}) }, 'Send to…')),
      location.protocol === 'file:' && h('p', { class: 'error' }, 'This link only works once your site is online.'),
      h('p', { class: 'soft small' }, 'Turning this off breaks the old link for good. Turning it back on makes a new one.')] : h('p', { class: 'soft' }, 'Right now only you can see this binder.'));
}

/* ---------- card windows ---------- */
// The big card. Drag it to tilt it. Holo cards also get a foil shine.
function art(c) { const el = h('div', { class: 'art' }, h('div', { class: 'leans' }, face(c, 'high'), h('span', { class: 'foil' }))); MOTION.tilt(el); return el; }
const isHolo = finish => /holofoil/.test(finish || '');
async function shine(el, c) {
  const finish = c.finish || bestFinish(c.prices);
  el.classList.toggle('shiny', finish ? isHolo(finish) : !byHand(c) && !!(await API.details(c.lang, c.card_id).catch(() => null) || {}).holo);
}
function editCard(c) {
  const finishes = Object.keys(c.prices && c.prices.usd || {}), w = worth(c), big = art(c); shine(big, c);
  const cert = h('input', { name: 'cert', value: c.cert, inputmode: 'numeric', pattern: '[0-9]*', maxlength: 14 });
  const certLink = h('a', { class: 'small', target: '_blank', rel: 'noopener' }, 'Look up this cert on PSA');
  const grader = h('select', { name: 'grader' }, h('option', { value: '' }, 'Not graded'), GRADERS.map(g => h('option', { value: g, selected: g === c.grader }, g)));
  const extra = h('div', { class: 'fields' }, h('div', { class: 'row' }, h('label', {}, 'Grade', h('input', { name: 'grade', value: c.grade, maxlength: 10, inputmode: 'decimal' })), h('label', {}, 'Cert number', cert)), certLink);
  const sync = () => { extra.hidden = !grader.value; certLink.hidden = grader.value !== 'PSA' || !/^\d+$/.test(cert.value); certLink.href = 'https://www.psacard.com/cert/' + encodeURIComponent(cert.value); };
  grader.addEventListener('change', sync); cert.addEventListener('input', sync); sync();
  const form = h('form', { class: 'fields', onsubmit: e => {
    e.preventDefault(); const f = new FormData(form), g = f.get('grader') || null, own = f.get('custom'), to = f.get('binder');
    const patch = { finish: f.get('finish') || c.finish, grader: g, grade: g && f.get('grade').trim() || null, cert: g && f.get('cert').trim() || null, custom_usd: own === '' ? null : Number(own) };
    const moved = to && to !== c.binder_id && S.binders.find(b => b.id === to);
    if (moved) Object.assign(patch, { position: S.freeSlot(to), binder_id: to });
    quiet(S.updateCard(c.id, patch));
    sheet.close(); render(); toast(moved ? `Moved to ${moved.name}` : 'Changes saved');
  } },
    h('div', {}, h('p', {}, where(c)), h('p', { class: 'price' }, w.usd != null ? usd(w.usd) : w.eur ? eur(w.eur) : 'No price yet'), w.from && h('p', { class: 'soft small' }, w.from)),
    finishes.length > 1 && h('label', {}, 'Finish', h('select', { name: 'finish', onchange: e => big.classList.toggle('shiny', isHolo(e.target.value)) }, finishes.map(k => h('option', { value: k, selected: k === (c.finish || bestFinish(c.prices)) }, `${finishName(k)}, ${usd(c.prices.usd[k])}`)))),
    h('label', {}, 'Grading', grader), extra,
    S.binders.length > 1 && h('label', {}, 'Binder', h('select', { name: 'binder' }, S.binders.map(b => h('option', { value: b.id, selected: b.id === c.binder_id }, b.name)))),
    h('label', {}, 'Your own price in USD', h('input', { name: 'custom', type: 'number', min: 0, max: 99999999, step: '0.01', inputmode: 'decimal', value: c.custom_usd, placeholder: byHand(c) ? 'What it’s worth' : 'Leave empty to use the market price' })),
    h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Save changes'),
      h('button', { type: 'button', class: 'btn quiet', onclick: () => { ui.moving = c.id; sheet.close(); render(); } }, 'Move'),
      h('button', { type: 'button', class: 'btn bad', onclick: () => {
        const copy = { ...c }; quiet(S.removeCard(c.id)); sheet.close(); render();
        toast(`Removed ${c.name}`, 'Undo', () => { const r = S.addCard(copy.binder_id, copy, copy.position); const { finish, grader, grade, cert, custom_usd, prices } = copy; quiet(r.saved.then(() => S.updateCard(r.card.id, { finish, grader, grade, cert, custom_usd, prices }))); render(); });
      } }, 'Remove')));
  dialog(label(c), h('div', { class: 'cardview' }, big, form));
}
function viewCard(c, adding) {
  const have = owned().get(ownKey(c)) || 0, price = h('div', {}), big = art(c);
  const showPrice = p => { const w = worth({ ...c, prices: p }); price.replaceChildren(...(w.from ? [h('p', { class: 'price' }, w.usd != null ? usd(w.usd) : eur(w.eur)), h('p', { class: 'soft small' }, w.from)] : adding ? [h('p', { class: 'soft' }, 'No market price for this card')] : [])); };
  dialog(label(c), h('div', { class: 'cardview' }, big, h('div', { class: 'fields' }, h('p', {}, where(c)), c.grader && h('p', {}, h('b', {}, `${c.grader} ${c.grade || ''}`)), price,
    adding && have > 0 && h('p', {}, `You have ${have} of these.`),
    adding && target(c), adding && h('div', {}, h('button', { class: 'btn', onclick: () => { sheet.close(); addCard(c); } }, have ? 'Add another' : 'Add to binder')))));
  if (!adding) { shine(big, c); return showPrice(c.prices); }
  price.replaceChildren(h('p', { class: 'soft' }, 'Checking the price…'));
  API.details(c.lang, c.card_id).then(d => { showPrice(d && d.prices); shine(big, { ...c, prices: d && d.prices }); }, () => price.replaceChildren(h('p', { class: 'soft' }, 'Couldn’t check the price')));
}

/* ---------- search ---------- */
let found = null, searchId = 0, typing;
// Says which binder the next card goes into. Tap it to switch.
function target(c) {
  const b = activeBinder(), el = b ? h('button', { type: 'button', class: 'target', onclick: () => pickBinder(c) }, chip(b),
    h('span', {}, 'Adding to ', h('b', {}, b.name), ui.slot != null && h('span', { class: 'soft small' }, `Page ${pageOf(b, ui.slot) + 1}, pocket ${ui.slot % perPage(S.size(b)) + 1}`)), h('u', {}, 'Switch'))
    : h('p', { class: 'target soft' }, 'You don’t have a binder yet. You’ll make one when you add a card.');
  return el;
}
function pickBinder(c) {          // c: the card being looked at, if any
  const done = () => { const bar = $('main .target'); if (bar) bar.replaceWith(target()); if (c) viewCard(c, true); else sheet.close(); };
  dialog('Which binder?', h('div', {}, S.binders.map(b => h('button', { class: 'pick', 'aria-current': b === activeBinder() ? 'true' : null, onclick: () => { useBinder(b.id); done(); } },
    chip(b), h('b', {}, b.name), h('span', { class: 'soft' }, plural(S.inBinder(b.id).length, 'card'))))),
    h('div', {}, h('button', { class: 'btn quiet', onclick: () => { if (c) ui.waiting = c; location.hash = '#/new'; } }, 'New binder')));
}
const langSwitch = go => JAPANESE && h('div', { class: 'seg', role: 'group', 'aria-label': 'Card language' }, [['en', 'English'], ['ja', 'Japanese']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(ui.lang === k), onclick: () => { ui.lang = k; mem.set('lang', k); go(); } }, t)));
function searchPage() {
  const input = h('input', { type: 'search', id: 'q', value: ui.query, placeholder: 'Charizard 4/102', 'aria-label': 'Card name, set or number', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search',
    oninput: () => { ui.query = input.value; ui.rarity = undefined; paintSuggestions(); clearTimeout(typing); typing = setTimeout(runSearch, 400); } });
  main.replaceChildren(h('h1', {}, 'Find a card'),
    h('form', { class: 'searchbar', role: 'search', onsubmit: e => { e.preventDefault(); clearTimeout(typing); runSearch(); input.blur(); } }, langSwitch(() => { found = null; searchPage(); runSearch(); }), input),
    h('div', { id: 'suggest', role: 'group', 'aria-label': 'Suggestions' }),
    target(),
    h('div', { id: 'say', role: 'status' }), h('div', { id: 'results' }));
  if (!coarse.matches || ui.slot != null) input.focus();
  SEARCH.ready().then(paintSuggestions, () => {});
  // If there's a set newer than js/sets.js and this search didn't quite work out, try again.
  API.freshSets().then(({ newSet }) => { if (newSet && found && (found.short || found.fixed || !found.cards.length)) runSearch(); }, () => {});
  if (found) paintSearch(); else runSearch();
}
function paintSuggestions() {
  const box = $('#suggest'); if (!box) return;
  const list = ui.lang === 'en' ? SEARCH.suggest(ui.query, found ? found.cards : []) : [];
  box.replaceChildren(...list.map(s => h('button', { type: 'button', onclick: () => { ui.query = $('#q').value = s.text; ui.rarity = undefined; clearTimeout(typing); runSearch(); } }, s.name)));
  box.scrollLeft = 0;
}
async function runSearch() {
  const box = $('#results'), say = $('#say'), q = ui.query.trim(), lang = ui.lang, id = ++searchId; if (!box) return;
  if (q.length < 2 && q.toLowerCase() !== 'n') {        // there's a Trainer called N
    found = null; box.replaceChildren(); say.replaceChildren(h('p', { class: 'soft' }, lang === 'ja' ? 'Type a name, a number like 006/165, or both. English names work for Japanese cards too.' : 'Type a name, a set, a number, or a mix, like “umbreon evolving skies” or “OBF 125”.')); return;
  }
  say.replaceChildren(h('p', { class: 'soft' }, 'Searching…')); box.classList.add('busy');
  try {
    const r = lang === 'ja' ? await API.search(lang, q) : await SEARCH.find(q, ui.rarity);
    if (id !== searchId) return;
    found = { ...r, q, lang, show: 60, set: found && found.q === q ? found.set : '' };
    paintSearch(); paintSuggestions();
  } catch (e) { if (id === searchId && box.isConnected) { found = null; say.replaceChildren(h('p', { class: 'error' }, 'Couldn’t reach the card database. Check your connection.')); box.classList.remove('busy'); box.replaceChildren(h('button', { class: 'btn', onclick: () => runSearch() }, 'Try again')); } }
}
// "Showing results for Charizard", and which words were left out
function sayFound(n) {
  const f = found, words = (f.ignored || []).map(w => `“${w}”`), list = words.length > 1 ? words.slice(0, -1).join(', ') + ' and ' + words.at(-1) : words[0];
  return [f.fixed && h('p', {}, 'Showing results for ', h('b', {}, f.fixed)),
    f.nick && h('p', {}, `“${f.nick}” is a nickname for ${label(f.cards[0])} ${numberOf(f.cards[0])}.`),
    n > 0 && f.short && h('p', {}, 'No exact match, so these are the closest.', list && ` Ignored ${list}.`),
    n > 0 && !f.short && list && h('p', {}, `Ignored ${list}, because the card data doesn’t mention ${words.length > 1 ? 'them' : 'it'}.`),
    n > 0 && h('p', { class: 'soft' }, plural(n, 'card'))];
}
function filters(inSet) {
  const sets = new Map(), pick = (name, value, options, go) => h('select', { 'aria-label': name, onchange: e => go(e.target.value) }, options.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
  for (const c of found.cards) sets.set(c.set_id, { name: c.set_name, n: (sets.get(c.set_id) || { n: 0 }).n + 1 });
  if (found.cards.length < 2 && !found.rarity) return null;
  return h('div', { class: 'filters' },
    pick('Set', inSet, [['', 'All sets'], ...[...sets].map(([id, s]) => [id, `${s.name} (${s.n})`])], v => { found.set = v; found.show = 60; paintSearch(); }),
    found.lang === 'en' && pick('Rarity', found.rarity, [['', 'Any rarity'], ...SEARCH.rarities.map(r => [r.id, r.name])], v => { ui.rarity = v; runSearch(); }));
}
function tile(c) {
  return h('li', { class: 'tile' },
    h('button', { class: 'open', 'aria-label': `See ${label(c)}, ${where(c)}`, onclick: () => viewCard(c, true) }, face(c)),
    h('div', { class: 'foot' }, h('div', { class: 'meta' }, h('b', {}, label(c)), h('span', { class: 'soft small' }, where(c)), h('span', { class: 'have small', 'data-own': ownKey(c) })),
      h('button', { class: 'add', 'aria-label': `Add ${label(c)} ${numberOf(c)} to binder`, onclick: () => addCard(c) }, icon(I.plus))));
}
function paintSearch() {
  const box = $('#results'); if (!box || !found) return;
  const { sets, lang, show } = found, inSet = found.cards.some(c => c.set_id === found.set) ? found.set : '';
  const cards = inSet ? found.cards.filter(c => c.set_id === inSet) : found.cards, rarity = found.rarity && SEARCH.rarities.find(r => r.id === found.rarity);
  const other = lang === 'ja' ? 'en' : 'ja', otherName = lang === 'ja' ? 'English' : 'Japanese';
  $('#say').replaceChildren(...sayFound(cards.length).filter(Boolean)); box.classList.remove('busy');
  box.replaceChildren(...[
    sets.length > 0 && h('p', { class: 'setlinks' }, sets.length > 1 ? 'Sets: ' : 'Set: ', sets.slice(0, cards.length ? 4 : 12).map((s, i) => [i > 0 && ', ', h('a', { href: `#/sets/${lang}/${encodeURIComponent(s.id)}` }, s.name)])),
    filters(inSet),
    !cards.length && !sets.length && h('p', {}, rarity ? `None of these come in ${rarity.name}.` : JAPANESE ? `No ${lang === 'ja' ? 'Japanese' : 'English'} cards match that.` : 'No cards match that. Check the spelling, or try just the name.'),
    cards.length > 0 && h('ul', { class: 'grid' }, cards.slice(0, show).map(tile)),
    h('div', { class: 'actions after' },
      cards.length > show && h('button', { class: 'btn', onclick: () => { found.show += 60; paintSearch(); } }, `Show more (${(cards.length - show).toLocaleString()} left)`),
      JAPANESE && !cards.length && h('button', { class: 'btn', onclick: () => { ui.lang = other; mem.set('lang', other); found = null; searchPage(); } }, `Search ${otherName} cards`),
      h('button', { class: 'btn quiet', onclick: addByHand }, cards.length ? 'Not here? Add it yourself' : 'Add it yourself'))].filter(Boolean));
  paintOwned();
}
// For cards the database doesn't have (many Japanese ones from about 2010 to 2016)
function addByHand() {
  const form = h('form', { class: 'fields', onsubmit: e => {
    e.preventDefault(); const f = new FormData(form), name = f.get('name').trim(), [, no = '', of] = f.get('number').trim().match(/^([^/]*)(?:\/(.*))?$/) || [];
    if (!name) return;
    sheet.close();
    addCard({ card_id: 'manual-' + S.newId(), lang: ui.lang, name, number: no.trim(), set_id: 'manual', set_name: f.get('set').trim(), set_total: /^\d{1,4}$/.test((of || '').trim()) ? Number(of) : null, image: null });
  } },
    h('label', {}, 'Name', h('input', { name: 'name', required: true, maxlength: 100, value: /\d/.test(ui.query) ? '' : ui.query.trim(), autocomplete: 'off' })),
    h('div', { class: 'row' }, h('label', {}, 'Number', h('input', { name: 'number', maxlength: 14, placeholder: '012/080', autocomplete: 'off' })), h('label', {}, 'Set', h('input', { name: 'set', maxlength: 100, autocomplete: 'off' }))),
    h('p', { class: 'soft small' }, 'It won’t have a picture or a market price. You can set your own price after adding it.'),
    h('div', {}, h('button', { class: 'btn' }, 'Add to binder')));
  dialog('Add a card yourself', form);
}

/* ---------- sets ---------- */
// A set's logo, or its name if it has none
function logo(s, name = h('b', {}, s.name)) {
  const box = h('span', { class: 'logo' }), noLogo = () => { box.classList.add('none'); box.replaceChildren(name); };
  if (s.logo) box.append(h('img', { src: s.logo + '.webp', alt: '', loading: 'lazy', onerror: noLogo })); else noLogo();
  return box;
}
const meter = (n, of, name) => h('div', { class: 'meter', role: 'progressbar', 'aria-label': name, 'aria-valuenow': n, 'aria-valuemin': 0, 'aria-valuemax': of }, h('i', { style: { width: Math.min(100, n / of * 100) + '%' } }));
async function setsPage() {
  const list = h('div', {}, h('p', { class: 'soft' }, 'Loading sets…')), lang = ui.lang;
  const filter = h('input', { type: 'search', placeholder: 'Filter by set name', 'aria-label': 'Filter by set name', oninput: () => paint() });
  main.replaceChildren(h('h1', {}, 'Sets'), h('div', { class: 'toolbar' }, langSwitch(setsPage), filter), list);
  let sets = [];
  const paint = () => {
    const have = new Map(), seen = new Set();
    for (const c of S.cards) if (c.lang === lang && !seen.has(ownKey(c))) { seen.add(ownKey(c)); have.set(c.set_id, (have.get(c.set_id) || 0) + 1); }
    const f = filter.value.trim().toLowerCase(), hit = sets.filter(s => (s.name + ' ' + s.id).toLowerCase().includes(f));
    const row = s => { const n = have.get(s.id) || 0, of = s.cardCount.total || s.cardCount.official; return h('li', {}, h('a', { href: `#/sets/${lang}/${encodeURIComponent(s.id)}` }, logo(s), h('span', { class: 'name' }, s.name), h('span', { class: 'soft' }, n ? `${n} of ${of}` : plural(of, 'card')), n > 0 && meter(n, of, s.name))); };
    const mine = hit.filter(s => have.has(s.id)), rest = hit.filter(s => !have.has(s.id));
    list.replaceChildren(...[mine.length && h('section', {}, h('h2', {}, 'Sets you’ve started'), h('ul', { class: 'setlist' }, mine.map(row))), rest.length && h('section', { class: mine.length ? 'section' : '' }, mine.length > 0 && h('h2', {}, 'All other sets'), h('ul', { class: 'setlist' }, rest.map(row))), !hit.length && h('p', {}, 'No set has that name.')].filter(Boolean));
  };
  try {
    sets = await API.sets(lang); if (list.isConnected) paint();
    if (lang === 'en' && (await API.freshSets().catch(() => ({}))).changed && list.isConnected) { sets = await API.sets(lang); paint(); }
  }
  catch { list.replaceChildren(h('p', { class: 'error' }, 'Couldn’t reach the card database. Check your connection.'), h('button', { class: 'btn', onclick: setsPage }, 'Try again')); }
}
let setFilter = 'all';
async function setPage(lang, id) {
  const up = back('#/sets', 'All sets'), hold = h('p', { class: 'soft' }, 'Loading set…'); main.replaceChildren(up, hold);
  let s; try { s = await API.set(lang, id); } catch { if (hold.isConnected) hold.replaceWith(h('div', {}, h('p', { class: 'error' }, 'Couldn’t reach the card database. Check your connection.'), h('button', { class: 'btn', onclick: () => setPage(lang, id) }, 'Try again'))); return; }
  if (!hold.isConnected) return;
  if (!s) return hold.replaceWith(h('p', {}, 'That set isn’t in the card database.'));
  const own = owned(), n = s.cards.filter(c => own.has(ownKey(c))).length, of = s.cards.length;
  const cards = s.cards.filter(c => setFilter === 'all' || own.has(ownKey(c)) === (setFilter === 'have'));
  main.replaceChildren(...[up, h('div', { class: 'set-head' }, s.logo && logo(s, ''), h('div', {}, h('h1', {}, s.name),
    of ? h('div', { style: { 'max-width': '420px', margin: '8px 0 0' } }, h('p', {}, `${n} of ${of} cards, ${n === of ? '100' : Math.min(99, Math.round(n / of * 100))}% complete`), meter(n, of, s.name)) : h('p', { style: { 'margin-top': '8px', 'max-width': '56ch' } }, 'The card database doesn’t have a card list for this set yet. You can still add your cards yourself from the Add cards page.'))),
    of > 0 && h('div', { class: 'toolbar' }, h('div', { class: 'seg', role: 'group', 'aria-label': 'Show' }, [['all', 'All'], ['have', 'Have'], ['need', 'Missing']].map(([k, t]) => h('button', { 'aria-pressed': String(setFilter === k), onclick: () => { setFilter = k; setPage(lang, id); } }, t)))),
    cards.length || !of ? h('ul', { class: 'grid dense' }, cards.map(c => h('li', { class: 'tile' + (own.has(ownKey(c)) ? '' : ' missing') }, h('button', { class: 'open', 'aria-label': `${label(c)}, ${c.number}, ${own.has(ownKey(c)) ? 'in your collection' : 'missing'}`, onclick: () => viewCard(c, true) }, face(c)), h('p', { class: 'small', style: { 'margin-top': '4px' } }, `${c.number} ${c.name}`)))) : h('p', {}, setFilter === 'need' ? 'Nothing missing. You finished this set!' : 'You don’t have any cards from this set yet.')].filter(Boolean));
}

/* ---------- account ---------- */
let mode = 'signup';
function accountPage() {
  if (S.wrongKey) return main.replaceChildren(h('h1', {}, 'That’s the secret key'), h('p', { style: { 'max-width': '60ch', 'margin-top': '10px' } }, 'config.js has your secret Supabase key in it. Anyone who visits could use it to read and change everyone’s cards, so accounts are switched off. Put the publishable key there instead. Then delete the secret key in Supabase and make a new one, because this one has been exposed.'));
  if (!sb) return main.replaceChildren(h('h1', {}, 'Accounts aren’t connected yet'), h('p', { style: { 'max-width': '56ch', 'margin-top': '10px' } }, 'Everything else works, and your cards are saved in this browser. To let people sign up, follow step 2 in README.md.'));
  if (mode === 'newpass' && S.user) return passwordForm();
  if (S.user) {
    const all = total(S.cards);
    return main.replaceChildren(h('h1', {}, S.profile && S.profile.display_name || 'Your account'), h('p', { class: 'soft' }, S.user.email),
      h('p', { style: { margin: '16px 0 24px' } }, `${plural(S.cards.length, 'card')} in ${plural(S.binders.length, 'binder')}, worth ${all.text}`),
      nameForm(),
      h('div', { class: 'panel' }, h('button', { class: 'btn quiet', onclick: () => { mode = 'newpass'; accountPage(); } }, 'Change password'), h('button', { class: 'btn quiet', onclick: () => sb.auth.signOut({ scope: 'local' }) }, 'Sign out')),
      h('div', { class: 'panel' }, h('button', { class: 'btn bad', style: { 'padding-left': '0' }, onclick: () => confirmBox('Delete your account?', 'This deletes your account, every binder and every card in it. It can’t be undone.', 'Delete my account', async () => { try { await S.deleteAccount(); location.hash = '#/'; toast('Account deleted'); } catch (e) { toast(plain(e)); } }) }, 'Delete account')));
  }
  const T = { signup: ['Create your account', 'Create account'], signin: ['Sign in', 'Sign in'], forgot: ['Reset your password', 'Email me a link'] }[mode] || ['Sign in', 'Sign in'];
  const err = h('p', { class: 'error', role: 'alert' }), btn = h('button', { class: 'btn' }, T[1]);
  const swap = (m, t) => h('button', { type: 'button', class: 'link', onclick: () => { mode = m; accountPage(); } }, t);
  const form = h('form', { class: 'form', onsubmit: async e => {
    e.preventDefault(); const f = new FormData(form), email = f.get('email').trim(), password = f.get('password'); err.textContent = ''; btn.disabled = true;
    try {
      const r = mode === 'signup' ? await sb.auth.signUp({ email, password, options: { data: { display_name: f.get('name').trim() }, emailRedirectTo: home() } })
        : mode === 'forgot' ? await sb.auth.resetPasswordForEmail(email, { redirectTo: home() + '?reset=1' })
        : await sb.auth.signInWithPassword({ email, password });
      if (r.error) throw r.error;
      if (mode === 'forgot' || (mode === 'signup' && !r.data.session)) return main.replaceChildren(h('h1', {}, 'Check your email'), h('p', { style: { 'margin-top': '10px', 'max-width': '50ch' } }, `If ${email} can be used here, a link is on its way. Open it on this device to continue.`), swap('signin', 'Back to sign in'));
      location.hash = '#/';
    } catch (x) { err.textContent = plain(x); btn.disabled = false; }
  } },
    mode === 'signup' && h('label', {}, 'Display name', h('input', { name: 'name', autocomplete: 'nickname', maxlength: 40, required: true })),
    h('label', {}, 'Email', h('input', { name: 'email', type: 'email', autocomplete: 'email', required: true })),
    mode !== 'forgot' && h('label', {}, 'Password', h('input', { name: 'password', type: 'password', autocomplete: mode === 'signup' ? 'new-password' : 'current-password', minlength: mode === 'signup' ? 8 : null, required: true }), mode === 'signup' && h('span', { class: 'soft small', style: { 'font-weight': '500' } }, 'At least 8 characters')),
    err, btn);
  const [first, second] = S.binders;
  main.replaceChildren(h('h1', {}, T[0]), h('p', { class: 'soft', style: { margin: '6px 0 20px', 'max-width': '46ch' } }, mode === 'forgot' ? 'Type your email and we’ll send a link to choose a new one.' : 'An account keeps your binders, opens them on any device, and lets you share them with a link.'),
    h('div', { class: 'join' }, h('div', {}, form, h('div', { class: 'actions', style: { 'margin-top': '10px', gap: '0 22px' } }, mode !== 'signin' && swap('signin', 'I already have an account'), mode !== 'signup' && swap('signup', 'Create an account'), mode === 'signin' && swap('forgot', 'Forgot password'))),
      first && h('div', { class: 'preview', 'aria-hidden': 'true' }, cover(first), second ? cover(second) : miniPage(S.size(first)))));
}
function nameForm() {
  const form = h('form', { class: 'panel', onsubmit: async e => {
    e.preventDefault(); const name = new FormData(form).get('name').trim(); if (!name) return;
    try { await S.setName(name); toast('Name saved'); accountPage(); } catch (x) { toast('Not saved. ' + plain(x)); }
  } }, h('label', { class: 'named' }, 'Display name', h('input', { name: 'name', required: true, maxlength: 40, autocomplete: 'nickname', value: S.profile && S.profile.display_name || '' })), h('p', { class: 'soft small' }, 'People see this on binders you share.'), h('button', { class: 'btn quiet' }, 'Save name'));
  return form;
}
function passwordForm() {
  const err = h('p', { class: 'error', role: 'alert' });
  const form = h('form', { class: 'form', onsubmit: async e => { e.preventDefault(); const { error } = await sb.auth.updateUser({ password: new FormData(form).get('password') }).catch(error => ({ error })); if (error) { err.textContent = plain(error); return; } mode = 'signin'; toast('Password changed'); accountPage(); } },
    h('label', {}, 'New password', h('input', { name: 'password', type: 'password', autocomplete: 'new-password', minlength: 8, required: true })), err, h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Save password'), h('button', { type: 'button', class: 'btn quiet', onclick: () => { mode = 'signin'; accountPage(); } }, 'Cancel')));
  main.replaceChildren(h('h1', {}, 'Choose a new password'), form);
}

/* ---------- shared binder ---------- */
let shared = null;
const sharedCover = d => { const el = cover({ ...d, page_cols: S.size(d).cols, page_rows: S.size(d).rows }, d.cards); if (!d.share_values) el.querySelector('.stats b')?.remove(); return el; };
async function sharedPage(id) {
  if (!shared || shared.id !== id) {
    main.replaceChildren(h('p', { class: 'soft' }, 'Opening binder…'));
    try { shared = { id, page: 0, data: await S.shared(id) }; } catch (e) { shared = null; return main.replaceChildren(h('p', { class: 'error' }, plain(e)), h('button', { class: 'btn', onclick: () => sharedPage(id) }, 'Try again')); }
    if (route().name !== 'b') return;
  }
  const d = shared.data;
  if (!d) return main.replaceChildren(h('h1', {}, 'This binder isn’t shared anymore'), h('p', { style: { 'margin-top': '10px' } }, 'Ask the owner for a new link, or ', h('a', { href: '#/' }, 'start your own binder'), '.'));
  document.title = `${d.name} on ${CONFIG.siteName}`;
  main.replaceChildren(h('div', { class: 'binder-head shared' }, h('div', { class: 'title' }, h('h1', {}, d.name), h('div', { class: 'stats' }, h('span', { class: 'soft' }, plural(d.cards.length, 'card') + (d.owner ? `, collected by ${d.owner}` : '')), d.share_values && h('b', {}, total(d.cards).text))),
    !S.user && h('div', { class: 'head-actions' }, h('a', { class: 'btn', href: '#/' }, 'Start your own'))),
    book(d, d.cards, { readOnly: true, page: () => shared.page, setPage: p => { shared.page = p; } }));
  if (!shared.opened) { shared.opened = true; MOTION.open($('.book'), sharedCover(d)); }
}

/* ---------- navigation ---------- */
function route() { const [name = 'home', a, b] = location.hash.replace(/^#\/?/, '').split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } }); return { name: name || 'home', a, b }; }
function nav() {
  const r = route().name;
  const tab = ['search', 'sets', 'account'].includes(r) ? r : r === 'b' ? null : '';
  $('nav').replaceChildren(...[['', 'Binders', I.binder], ['search', 'Add cards', I.search], ['sets', 'Sets', I.sets], ['account', S.user || !sb ? 'Account' : 'Sign up', I.user]].map(([k, t, i]) => h('a', { href: '#/' + k, 'aria-current': tab === k ? 'page' : null }, icon(i), t)));
}
function render() {
  if (!ui.ready) return;
  const r = route(), one = ['binder', 'edit'].includes(r.name) && S.binders.find(b => b.id === r.a); nav(); pages = null; document.title = CONFIG.siteName; document.body.dataset.page = r.name;
  if (one) useBinder(one.id);
  if (r.name !== 'search') ui.slot = null;
  if (r.name !== 'new') ui.waiting = null;
  if (r.name === 'search') return searchPage();
  if (r.name === 'sets') { if (r.a === 'ja' && !JAPANESE) history.replaceState(null, '', '#/sets'); else if (r.b) return setPage(r.a === 'ja' ? 'ja' : 'en', r.b); return setsPage(); }
  if (r.name === 'account') return accountPage();
  if (r.name === 'b') return sharedPage(r.a);
  if (r.name === 'new') return makePage();
  if (one) return r.name === 'edit' ? makePage(one) : binderPage(one);
  if (r.a) history.replaceState(null, '', '#/');       // that binder is gone
  shelfPage();
}
let last = route(), shelfY = 0;
const onShelf = id => $(`.shelf a[href="#/binder/${CSS.escape(id)}"] .cover`);
addEventListener('hashchange', () => {
  if (sheet.open) sheet.close();
  const from = last, to = last = route(), leaving = $('.shelf');
  // A binder opens from where its cover was, and goes back there.
  const opens = to.name === 'binder' && from.name !== 'edit' && (onShelf(to.a) || $('.preview .cover')), closes = from.name === 'binder' && to.name === 'home' && $('.book');
  const spot = opens ? opens.getBoundingClientRect() : closes ? MOTION.closed(closes) : null;
  if (leaving) shelfY = scrollY;
  render(); scrollTo(0, closes ? shelfY : 0); main.focus({ preventScroll: true });
  if (to.name === 'search' && !coarse.matches) $('#q').focus();
  MOTION.clear();
  const b = S.binders.find(b => b.id === (opens ? to.a : from.a));
  if (opens && b && $('.book')) MOTION.open($('.book'), cover(b), spot);
  if (closes && b && onShelf(b.id)) MOTION.shut(spot, cover(b), onShelf(b.id));
});
addEventListener('keydown', e => { if (sheet.open || /INPUT|SELECT/.test(e.target.tagName)) return; if (pages && e.key === 'ArrowRight') pages.turn(1); if (pages && e.key === 'ArrowLeft') pages.turn(-1); if (e.key === 'Escape' && ui.moving) { ui.moving = null; render(); } });
// An open binder shows two pages on a wide screen and one on a narrow one. If a page is turning, let it land first.
// Other screens stay as they are, so turning a phone sideways doesn't empty a form.
const relayout = () => { if (pages && pages.busy()) setTimeout(relayout, 100); else if (pages) render(); };
wide.addEventListener('change', relayout);

const busy = () => sheet.open || pages && pages.busy() || !!$('.make');       // don't redraw over a form someone is filling in
S.onChange = () => { if (ui.ready && !busy()) render(); };
let hiddenAt = 0;       // coming back after a while: pick up changes made on another device
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (!S.user || busy() || Date.now() - hiddenAt < 30000 || !['home', 'binder', 'sets'].includes(route().name)) return;
  try { await S.load(); if (!busy()) render(); } catch {}
});

/* ---------- start ---------- */
$('.brand span').textContent = CONFIG.siteName;
async function start(user) {
  S.user = user; found = null; shared = null; ui.moving = null;
  try { await S.load(); }
  catch (e) { main.replaceChildren(h('h1', {}, 'Couldn’t open your collection'), h('p', { style: { margin: '10px 0' } }, plain(e)), h('button', { class: 'btn', onclick: () => start(user) }, 'Try again')); return; }
  ui.ready = true; render(); refreshStale();
}
if (!sb) start(null);
else {
  if (new URLSearchParams(location.search).get('reset')) mode = 'newpass';
  let current;
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') mode = 'newpass';
    const user = session ? session.user : null, id = user ? user.id : null;
    const first = current === undefined, same = current === id; current = id;
    // Supabase asks that no other calls run inside this callback, so step out of it.
    setTimeout(() => {
      if (mode === 'newpass' && user) { history.replaceState(null, '', location.pathname + '#/account'); }
      if (first || !same) { if (!first && mode !== 'newpass') { mode = 'signin'; if (!id) location.hash = '#/'; } start(user); }
      else if (event === 'PASSWORD_RECOVERY') render();
      else S.user = user;
    });
  });
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();

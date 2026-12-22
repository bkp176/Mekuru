(() => {
const S = STORE, sb = S.sb, $ = s => document.querySelector(s);
const main = $('#main'), sheet = $('#sheet'), toastBox = $('#toast');
const COLORS = { Plum: '#7a2e5d', Cobalt: '#2b4c9b', Forest: '#1f6b4f', Brick: '#a63a24', Teal: '#0f6674', Ochre: '#855600', Graphite: '#3a424b' };
const GRADERS = ['PSA', 'BGS', 'CGC', 'SGC'];
const wide = matchMedia('(min-width:900px)'), calm = matchMedia('(prefers-reduced-motion:reduce)');

const mem = { get: (k, d) => { try { return localStorage.getItem('ninepocket.' + k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('ninepocket.' + k, v); } catch {} } };
const ui = { lang: mem.get('lang', 'en') === 'ja' ? 'ja' : 'en', binder: mem.get('binder', ''), page: 0, moving: null, slot: null, query: '', ready: false };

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
const I = { binder: 'M5 3h14v18H5zM9 3v18', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', sets: 'M4 6h2M4 12h2M4 18h2M10 6h10M10 12h10M10 18h10', user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c1-4 4-6 8-6s7 2 8 6', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', down: 'M5 9l7 7 7-7' };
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
  sheet.replaceChildren(h('div', { class: 'dlg' }, h('div', { class: 'dlg-head' }, h('h2', { id: 'dlg-t' }, title), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => sheet.close() }, '×')), ...body));
  sheet.setAttribute('aria-labelledby', 'dlg-t');
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
sheet.addEventListener('close', () => { document.body.append(toastBox); sheet.replaceChildren(); });
function confirmBox(title, text, label, fn) {
  dialog(title, h('p', {}, text), h('div', { class: 'actions' }, h('button', { class: 'btn bad solid', onclick: async e => { e.currentTarget.disabled = true; await fn(); if (sheet.open) sheet.close(); } }, label), h('button', { class: 'btn quiet', onclick: () => sheet.close() }, 'Cancel')));
}

/* ---------- cards ---------- */
// Cards without a picture get a plain colored card. Every card from one set shares a color.
const TINTS = ['#f2c4b0', '#f0dc93', '#cbdf9f', '#a3d8cc', '#aecdf0', '#c8c0ee', '#efbbd5', '#ddd6c6'];
const tint = id => TINTS[[...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % TINTS.length];
function face(c, quality = 'low') {
  const blank = () => h('div', { class: 'face noimg', style: { '--tint': tint(c.set_id === 'manual' ? c.set_name : c.set_id), '--len': c.number.length || 1 } }, h('b', {}, c.name), h('i', {}, c.number), h('span', {}, c.set_name));
  const src = API.image(c.image, quality);
  if (!src) return blank();
  const img = h('img', { class: 'face', src, alt: '', loading: quality === 'low' ? 'lazy' : null, draggable: 'false' });
  img.addEventListener('error', () => img.replaceWith(blank()), { once: true });
  return img;
}
const label = c => { const en = c.lang === 'ja' ? API.englishHint(c.name) : ''; return en ? `${c.name} (${en})` : c.name; };
const numberOf = c => c.number + (c.set_total && /^\d+$/.test(c.number) ? '/' + c.set_total : '');     // promos like SWSH050 have no total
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
const activeBinder = () => S.binders.find(b => b.id === ui.binder) || S.binders[0];

function addCard(brief) {
  const b = activeBinder(), slot = ui.slot; ui.slot = null;
  const { card, saved } = S.addCard(b.id, brief, slot);
  const page = Math.floor(card.position / 9);
  if (slot != null) { ui.page = page; location.hash = '#/binder'; }
  else { ui.page = page; if (route().name !== 'search') render(); else paintSearch(); }
  toast(`Added to ${b.name}, page ${page + 1}`, 'Undo', () => { quiet(S.removeCard(card.id)); render(); });
  quiet(saved.then(() => refreshPrice([card])));
  return card;
}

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
  if (changed && route().name === 'binder') paintStats();
}
function refreshStale() {
  const old = Date.now() - 864e5;
  const stale = S.cards.filter(c => !byHand(c) && (!c.prices || Date.parse(c.prices.at) < old)).slice(0, 100);
  if (stale.length) refreshPrice(stale, true);
}

/* ---------- binder ---------- */
let turning = false, turnBinder = () => {};
function pocket(c, pos, o) {
  const props = { class: 'pocket' + (c ? ' full' : '') + (c && ui.moving === c.id ? ' picked' : ''), 'data-pos': pos };
  if (o.readOnly) {
    if (!c) return h('div', { class: 'pocket' });
    return h('button', { ...props, 'aria-label': `${label(c)}, ${where(c)}`, onclick: () => viewCard(c) }, face(c), gradeTag(c));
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
  const name = ui.moving ? `Move here, pocket ${pos % 9 + 1}` : c ? `${label(c)}, ${where(c)}` : `Add a card to pocket ${pos % 9 + 1}`;
  return h('button', { ...props, ...drag, 'aria-label': name, onclick: click, draggable: c ? 'true' : null,
    ondragstart: c && (e => { e.dataTransfer.setData('text/plain', c.id); e.dataTransfer.effectAllowed = 'move'; }) },
    c ? [face(c), gradeTag(c)] : h('span', { class: 'plus', 'aria-hidden': 'true' }, '+'));
}
const gradeTag = c => c.grader && h('span', { class: 'grade' }, `${c.grader} ${c.grade || ''}`.trim());
function move(id, pos) { ui.moving = null; quiet(S.moveCard(id, pos)); render(); }

function book(cards, o) {
  const byPos = new Map(cards.map(c => [c.position, c]));
  const last = cards.reduce((m, c) => Math.max(m, c.position), -1);
  const step = wide.matches ? 2 : 1;
  let pages = Math.max(2, Math.floor(last / 9) + (o.readOnly ? 1 : 2)); if (pages % 2) pages++;
  if (o.readOnly && step === 1) pages = Math.max(1, Math.floor(last / 9) + 1);
  let at = Math.min(Math.floor(o.page() / step) * step, pages - step); if (at < 0) at = 0;
  o.setPage(Math.max(at, Math.min(o.page(), at + step - 1)));
  const page = n => h('div', { class: 'sheet' }, Array.from({ length: 9 }, (_, i) => pocket(byPos.get(n * 9 + i), n * 9 + i, o)));
  const stage = h('div', { class: 'stage' }), count = h('span', { 'aria-live': 'polite' });
  const prev = h('button', { 'aria-label': 'Previous page', onclick: () => turn(-1) }, icon(I.left));
  const next = h('button', { 'aria-label': 'Next page', onclick: () => turn(1) }, icon(I.right));
  const show = () => {
    stage.replaceChildren(...Array.from({ length: step }, (_, i) => page(at + i)));
    count.textContent = step === 2 ? `Pages ${at + 1}–${at + 2} of ${pages}` : `Page ${at + 1} of ${pages}`;
    prev.disabled = at === 0; next.disabled = at + step >= pages;
  };
  async function turn(d) {
    const to = at + d * step;
    if (turning || to < 0 || to >= pages) return;
    const from = at; at = to; o.setPage(at);
    if (calm.matches) return show();
    turning = true;
    const fwd = d > 0, blank = () => h('div', { class: 'sheet back-blank' });
    let front, back, origin, angles;
    if (step === 2) {
      stage.replaceChildren(page(fwd ? from : to), page(fwd ? to + 1 : from + 1));
      [front, back] = fwd ? [page(from + 1), page(to)] : [page(from), page(to + 1)];
      origin = fwd ? 'left' : 'right'; angles = fwd ? [0, -180] : [0, 180];
    } else {
      stage.replaceChildren(page(fwd ? to : from));
      [front, back] = [page(fwd ? from : to), blank()];
      origin = 'left'; angles = fwd ? [0, -180] : [-180, 0];
    }
    const leaf = h('div', { class: 'leaf', inert: true, style: { 'transform-origin': origin + ' center', [origin]: step === 2 ? '50%' : '0' } }, front, back);
    stage.append(leaf);
    const anim = leaf.animate(angles.map(a => ({ transform: `rotateY(${a}deg)` })), { duration: step === 2 ? 620 : 460, easing: 'cubic-bezier(.45,.05,.3,1)', fill: 'both' });
    await Promise.race([anim.finished, new Promise(r => setTimeout(r, 900))]).catch(() => {});
    turning = false; show();
  }
  turnBinder = turn;
  const el = h('div', { class: 'book' + (step === 2 ? ' two' : '') + (ui.moving ? ' moving' : ''), role: 'group', 'aria-label': 'Binder pages' }, stage);
  let x0, y0;
  el.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', e => { const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) { if (e.cancelable) e.preventDefault(); turn(dx < 0 ? 1 : -1); } });
  show();
  return [el, h('div', { class: 'turn' }, prev, count, next)];
}
function paintStats() {
  const box = $('#stats'); if (!box) return;
  const t = total(S.inBinder(activeBinder().id)), n = S.inBinder(activeBinder().id).length;
  box.replaceChildren(h('b', {}, t.text), h('span', { class: 'soft' }, plural(n, 'card') + (t.none && n ? `, ${t.none} without a price` : '')));
}
function binderPage() {
  const b = activeBinder(), cards = S.inBinder(b.id), guests = S.user ? S.guestCount() : 0;
  document.documentElement.style.setProperty('--cover', b.color);
  if (ui.moving && !S.cards.some(c => c.id === ui.moving)) ui.moving = null;
  const moving = S.cards.find(c => c.id === ui.moving);
  main.replaceChildren(
    ...[guests > 0 && h('div', { class: 'note' }, h('p', {}, `You added ${plural(guests, 'card')} on this device before signing in.`), h('button', { class: 'btn', onclick: async e => { e.currentTarget.disabled = true; try { const n = await S.importGuest(); toast(`Moved ${plural(n, 'card')} into your account`); } catch (x) { toast(plain(x)); } render(); } }, 'Move them to my account')),
    h('div', { class: 'binder-head' },
      h('div', {}, h('h1', {}, h('button', { 'aria-label': `${b.name}. Switch binder`, onclick: chooseBinder }, b.name, icon(I.down))), h('div', { class: 'stats', id: 'stats' })),
      h('div', { class: 'head-actions' }, h('button', { class: 'btn quiet', onclick: () => binderSettings(b) }, 'Edit'), h('button', { class: 'btn quiet', onclick: () => shareBinder(b) }, 'Share'))),
    moving && h('div', { class: 'note' }, h('p', {}, `Tap the pocket where ${label(moving)} should go. Turn pages to go further.`), h('button', { class: 'btn quiet', onclick: () => { ui.moving = null; render(); } }, 'Cancel')),
    ...book(cards, { page: () => ui.page, setPage: p => { ui.page = p; } }),
    !cards.length && h('p', { class: 'hint' }, 'Tap any pocket to find a card and slide it in.'),
    !S.user && cards.length > 0 && h('p', { class: 'hint soft small' }, sb ? [h('a', { href: '#/account' }, 'Create an account'), ' to keep this binder and see it on your other devices.'] : 'Saved in this browser only.')].filter(Boolean));
  paintStats();
}
function chooseBinder() {
  dialog('Your binders', h('div', {}, S.binders.map(b => h('button', { class: 'pick', 'aria-current': b === activeBinder() ? 'true' : null, onclick: () => { ui.binder = b.id; mem.set('binder', b.id); ui.page = 0; ui.moving = null; sheet.close(); render(); } },
    h('i', { style: { '--c': b.color } }), h('b', {}, b.name), h('span', { class: 'soft' }, plural(S.inBinder(b.id).length, 'card'))))),
    h('div', {}, h('button', { class: 'btn', onclick: () => binderSettings(null) }, 'New binder')));
}
function binderSettings(b) {
  const color = b ? b.color : Object.values(COLORS)[S.binders.length % 7];
  const form = h('form', { class: 'fields', onsubmit: async e => {
    e.preventDefault(); const f = new FormData(form), name = f.get('name').trim(); if (!name) return;
    if (b) quiet(S.updateBinder(b.id, { name, color: f.get('color') }));
    else { const p = S.addBinder(name, f.get('color')); const made = S.binders.at(-1); ui.binder = made.id; mem.set('binder', made.id); ui.page = 0; quiet(p); }
    sheet.close(); render();
  } },
    h('label', {}, 'Name', h('input', { name: 'name', required: true, maxlength: 60, value: b ? b.name : '', placeholder: '30th Celebration' })),
    h('fieldset', { class: 'swatches' }, h('legend', {}, 'Cover'), Object.entries(COLORS).map(([n, c]) => h('label', {}, h('input', { type: 'radio', name: 'color', value: c, checked: c === color, 'aria-label': n, style: { '--c': c } })))),
    h('div', { class: 'actions' }, h('button', { class: 'btn' }, b ? 'Save changes' : 'Create binder'),
      b && S.binders.length > 1 && h('button', { type: 'button', class: 'btn bad', onclick: () => confirmBox(`Delete ${b.name}?`, `This removes the binder and the ${plural(S.inBinder(b.id).length, 'card')} in it. It can’t be undone.`, 'Delete binder', async () => { await quiet(S.removeBinder(b.id)); ui.page = 0; render(); }) }, 'Delete binder')));
  dialog(b ? 'Edit binder' : 'New binder', form);
}
const home = () => location.href.split(/[?#]/)[0];
function shareBinder(b) {
  if (!S.user) return dialog('Share this binder', h('p', {}, 'You need an account to share, so the link keeps working when you close this page.'), h('div', {}, h('a', { class: 'btn', style: { 'text-decoration': 'none', display: 'inline-block' }, href: '#/account', onclick: () => sheet.close() }, 'Go to account')));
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
function editCard(c) {
  const finishes = Object.keys(c.prices && c.prices.usd || {}), w = worth(c);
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
    finishes.length > 1 && h('label', {}, 'Finish', h('select', { name: 'finish' }, finishes.map(k => h('option', { value: k, selected: k === (c.finish || bestFinish(c.prices)) }, `${finishName(k)}, ${usd(c.prices.usd[k])}`)))),
    h('label', {}, 'Grading', grader), extra,
    S.binders.length > 1 && h('label', {}, 'Binder', h('select', { name: 'binder' }, S.binders.map(b => h('option', { value: b.id, selected: b.id === c.binder_id }, b.name)))),
    h('label', {}, 'Your own price in USD', h('input', { name: 'custom', type: 'number', min: 0, max: 99999999, step: '0.01', inputmode: 'decimal', value: c.custom_usd, placeholder: byHand(c) ? 'What it’s worth' : 'Leave empty to use the market price' })),
    h('div', { class: 'actions' }, h('button', { class: 'btn' }, 'Save changes'),
      h('button', { type: 'button', class: 'btn quiet', onclick: () => { ui.moving = c.id; sheet.close(); render(); } }, 'Move'),
      h('button', { type: 'button', class: 'btn bad', onclick: () => {
        const copy = { ...c }; quiet(S.removeCard(c.id)); sheet.close(); render();
        toast(`Removed ${c.name}`, 'Undo', () => { const r = S.addCard(copy.binder_id, copy, copy.position); const { finish, grader, grade, cert, custom_usd, prices } = copy; quiet(r.saved.then(() => S.updateCard(r.card.id, { finish, grader, grade, cert, custom_usd, prices }))); render(); });
      } }, 'Remove')));
  dialog(label(c), h('div', { class: 'cardview' }, face(c, 'high'), form));
}
function viewCard(c, adding) {
  const have = owned().get(ownKey(c)) || 0;
  const price = h('div', {});
  const showPrice = p => { const w = worth({ ...c, prices: p }); price.replaceChildren(...(w.from ? [h('p', { class: 'price' }, w.usd != null ? usd(w.usd) : eur(w.eur)), h('p', { class: 'soft small' }, w.from)] : adding ? [h('p', { class: 'soft' }, 'No market price for this card')] : [])); };
  dialog(label(c), h('div', { class: 'cardview' }, face(c, 'high'), h('div', { class: 'fields' }, h('p', {}, where(c)), c.grader && h('p', {}, h('b', {}, `${c.grader} ${c.grade || ''}`)), price,
    adding && have > 0 && h('p', {}, `You have ${have} of these.`),
    adding && h('div', {}, h('button', { class: 'btn', onclick: () => { sheet.close(); addCard(c); } }, have ? 'Add another' : 'Add to binder')))));
  if (!adding) return showPrice(c.prices);
  price.replaceChildren(h('p', { class: 'soft' }, 'Checking the price…'));
  API.details(c.lang, c.card_id).then(d => showPrice(d && d.prices), () => price.replaceChildren(h('p', { class: 'soft' }, 'Couldn’t check the price')));
}

/* ---------- search ---------- */
let found = null, searchId = 0, typing;
const langSwitch = go => h('div', { class: 'seg', role: 'group', 'aria-label': 'Card language' }, [['en', 'English'], ['ja', 'Japanese']].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(ui.lang === k), onclick: () => { ui.lang = k; mem.set('lang', k); go(); } }, t)));
function searchPage() {
  const input = h('input', { type: 'search', id: 'q', value: ui.query, placeholder: 'Charizard 4/102', 'aria-label': 'Card name or number', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search',
    oninput: () => { ui.query = input.value; clearTimeout(typing); typing = setTimeout(runSearch, 400); } });
  main.replaceChildren(h('h1', {}, 'Find a card'),
    h('form', { class: 'searchbar', role: 'search', onsubmit: e => { e.preventDefault(); clearTimeout(typing); runSearch(); input.blur(); } }, langSwitch(() => { found = null; searchPage(); runSearch(); }), input),
    h('div', { id: 'results', 'aria-live': 'polite' }));
  if (!matchMedia('(pointer:coarse)').matches || ui.slot != null) input.focus();
  if (found) paintSearch(); else runSearch();
}
async function runSearch() {
  const box = $('#results'), q = ui.query.trim(), lang = ui.lang, id = ++searchId; if (!box) return;
  if (q.length < 2) { found = null; box.replaceChildren(h('p', { class: 'soft' }, lang === 'ja' ? 'Type a name, a number like 006/165, or both. English names work for Japanese cards too.' : 'Type a name, a number like 4/102, or both. The number is at the bottom of the card.')); return; }
  box.replaceChildren(h('p', { class: 'soft' }, 'Searching…'));
  try {
    const r = await API.search(lang, q);
    if (id !== searchId) return;
    found = { ...r, q, lang, show: 60 };
    paintSearch();
  } catch (e) { if (id === searchId && box.isConnected) box.replaceChildren(h('p', { class: 'error' }, 'Couldn’t reach the card database. Check your connection.'), h('button', { class: 'btn', onclick: () => runSearch() }, 'Try again')); }
}
function paintSearch() {
  const box = $('#results'); if (!box || !found) return;
  const own = owned(), { cards, sets, lang, show } = found, other = lang === 'ja' ? 'en' : 'ja', otherName = lang === 'ja' ? 'English' : 'Japanese';
  box.replaceChildren(...[
    sets.length > 0 && h('p', { class: 'setlinks' }, sets.length > 1 ? 'Sets: ' : 'Set: ', sets.map((s, i) => [i > 0 && ', ', h('a', { href: `#/sets/${lang}/${encodeURIComponent(s.id)}` }, s.name)])),
    !cards.length && !sets.length && h('p', {}, `No ${lang === 'ja' ? 'Japanese' : 'English'} cards match that.`),
    cards.length > 0 && h('ul', { class: 'grid' }, cards.slice(0, show).map(c => { const n = own.get(ownKey(c)) || 0; return h('li', { class: 'tile' },
      h('button', { class: 'open', 'aria-label': `See ${label(c)}, ${where(c)}`, onclick: () => viewCard(c, true) }, face(c)),
      h('div', { class: 'meta' }, h('p', {}, h('b', {}, label(c))), h('p', { class: 'soft small' }, where(c))),
      h('button', { class: 'btn' + (n ? ' quiet' : ''), 'aria-label': `Add ${label(c)} ${numberOf(c)} to binder`, onclick: () => addCard(c) }, n ? `Have ${n}, add another` : 'Add to binder')); })),
    h('div', { class: 'actions after' },
      cards.length > show && h('button', { class: 'btn', onclick: () => { found.show += 60; paintSearch(); } }, `Show more (${(cards.length - show).toLocaleString()} left)`),
      !cards.length && h('button', { class: 'btn', onclick: () => { ui.lang = other; mem.set('lang', other); found = null; searchPage(); } }, `Search ${otherName} cards`),
      h('button', { class: 'btn quiet', onclick: addByHand }, cards.length ? 'Not here? Add it yourself' : 'Add it yourself'))].filter(Boolean));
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
    const row = s => { const n = have.get(s.id) || 0, of = s.cardCount.total || s.cardCount.official; return h('li', {}, h('a', { href: `#/sets/${lang}/${encodeURIComponent(s.id)}` }, h('b', {}, s.name), h('span', { class: 'soft' }, n ? `${n} of ${of}` : plural(of, 'card')), n > 0 && meter(n, of, s.name))); };
    const mine = hit.filter(s => have.has(s.id)), rest = hit.filter(s => !have.has(s.id));
    list.replaceChildren(...[mine.length && h('section', {}, h('h2', {}, 'Sets you’ve started'), h('ul', { class: 'setlist' }, mine.map(row))), rest.length && h('section', { class: mine.length ? 'section' : '' }, mine.length > 0 && h('h2', {}, 'All other sets'), h('ul', { class: 'setlist' }, rest.map(row))), !hit.length && h('p', {}, 'No set has that name.')].filter(Boolean));
  };
  try { sets = await API.sets(lang); if (list.isConnected) paint(); }
  catch { list.replaceChildren(h('p', { class: 'error' }, 'Couldn’t reach the card database. Check your connection.'), h('button', { class: 'btn', onclick: setsPage }, 'Try again')); }
}
let setFilter = 'all';
async function setPage(lang, id) {
  const back = h('a', { href: '#/sets', class: 'link', style: { display: 'inline-block' } }, 'All sets');
  const hold = h('p', { class: 'soft' }, 'Loading set…'); main.replaceChildren(back, hold);
  let s; try { s = await API.set(lang, id); } catch { if (hold.isConnected) hold.replaceWith(h('div', {}, h('p', { class: 'error' }, 'Couldn’t reach the card database. Check your connection.'), h('button', { class: 'btn', onclick: () => setPage(lang, id) }, 'Try again'))); return; }
  if (!hold.isConnected) return;
  if (!s) return hold.replaceWith(h('p', {}, 'That set isn’t in the card database.'));
  const own = owned(), n = s.cards.filter(c => own.has(ownKey(c))).length, of = s.cards.length;
  const cards = s.cards.filter(c => setFilter === 'all' || own.has(ownKey(c)) === (setFilter === 'have'));
  main.replaceChildren(...[back, h('h1', {}, s.name),
    of ? h('div', { style: { 'max-width': '420px', margin: '8px 0 0' } }, h('p', {}, `${n} of ${of} cards, ${n === of ? '100' : Math.min(99, Math.round(n / of * 100))}% complete`), meter(n, of, s.name)) : h('p', { style: { 'margin-top': '8px', 'max-width': '56ch' } }, 'The card database doesn’t have a card list for this set yet. You can still add your cards yourself from the Add cards page.'),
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
      h('div', { class: 'panel' }, h('button', { class: 'btn bad', style: { 'padding-left': '0' }, onclick: () => confirmBox('Delete your account?', 'This deletes your account, every binder and every card in it. It can’t be undone.', 'Delete my account', async () => { try { await S.deleteAccount(); location.hash = '#/binder'; toast('Account deleted'); } catch (e) { toast(plain(e)); } }) }, 'Delete account')));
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
      location.hash = '#/binder';
    } catch (x) { err.textContent = plain(x); btn.disabled = false; }
  } },
    mode === 'signup' && h('label', {}, 'Display name', h('input', { name: 'name', autocomplete: 'nickname', maxlength: 40, required: true })),
    h('label', {}, 'Email', h('input', { name: 'email', type: 'email', autocomplete: 'email', required: true })),
    mode !== 'forgot' && h('label', {}, 'Password', h('input', { name: 'password', type: 'password', autocomplete: mode === 'signup' ? 'new-password' : 'current-password', minlength: mode === 'signup' ? 8 : null, required: true }), mode === 'signup' && h('span', { class: 'soft small', style: { 'font-weight': '500' } }, 'At least 8 characters')),
    err, btn);
  main.replaceChildren(h('h1', {}, T[0]), form, h('div', { class: 'actions', style: { 'margin-top': '10px', gap: '0 22px' } }, mode !== 'signin' && swap('signin', 'I already have an account'), mode !== 'signup' && swap('signup', 'Create an account'), mode === 'signin' && swap('forgot', 'Forgot password')));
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
async function sharedPage(id) {
  if (!shared || shared.id !== id) {
    main.replaceChildren(h('p', { class: 'soft' }, 'Opening binder…'));
    try { shared = { id, page: 0, data: await S.shared(id) }; } catch (e) { shared = null; return main.replaceChildren(h('p', { class: 'error' }, plain(e)), h('button', { class: 'btn', onclick: () => sharedPage(id) }, 'Try again')); }
    if (route().name !== 'b') return;
  }
  const d = shared.data;
  if (!d) return main.replaceChildren(h('h1', {}, 'This binder isn’t shared anymore'), h('p', { style: { 'margin-top': '10px' } }, 'Ask the owner for a new link, or ', h('a', { href: '#/binder' }, 'start your own binder'), '.'));
  document.documentElement.style.setProperty('--cover', d.color); document.title = `${d.name} on ${CONFIG.siteName}`;
  main.replaceChildren(h('div', { class: 'binder-head' }, h('div', {}, h('h1', {}, d.name), h('div', { class: 'stats' }, d.share_values && h('b', {}, total(d.cards).text), h('span', { class: 'soft' }, plural(d.cards.length, 'card') + (d.owner ? `, collected by ${d.owner}` : '')))),
    !S.user && h('a', { class: 'btn', href: '#/binder', style: { 'text-decoration': 'none' } }, 'Start your own')),
    ...book(d.cards, { readOnly: true, page: () => shared.page, setPage: p => { shared.page = p; } }));
}

/* ---------- navigation ---------- */
function route() { const [name = 'binder', a, b] = location.hash.replace(/^#\/?/, '').split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } }); return { name: name || 'binder', a, b }; }
function nav() {
  const r = route().name;
  $('nav').replaceChildren(...[['binder', 'Binder', I.binder], ['search', 'Add cards', I.search], ['sets', 'Sets', I.sets], ['account', S.user || !sb ? 'Account' : 'Sign up', I.user]].map(([k, t, i]) => h('a', { href: '#/' + k, 'aria-current': r === k ? 'page' : null }, icon(i), t)));
}
function render() {
  if (!ui.ready) return;
  const r = route(); nav(); turnBinder = () => {}; document.title = CONFIG.siteName;
  document.documentElement.style.setProperty('--cover', activeBinder().color);
  if (r.name !== 'search') ui.slot = null;
  if (r.name === 'search') return searchPage();
  if (r.name === 'sets') return r.b ? setPage(r.a === 'ja' ? 'ja' : 'en', r.b) : setsPage();
  if (r.name === 'account') return accountPage();
  if (r.name === 'b') return sharedPage(r.a);
  binderPage();
}
addEventListener('hashchange', () => { if (sheet.open) sheet.close(); render(); scrollTo(0, 0); main.focus({ preventScroll: true }); if (route().name === 'search' && !matchMedia('(pointer:coarse)').matches) $('#q').focus(); });
addEventListener('keydown', e => { if (sheet.open || /INPUT|SELECT/.test(e.target.tagName)) return; if (e.key === 'ArrowRight') turnBinder(1); if (e.key === 'ArrowLeft') turnBinder(-1); if (e.key === 'Escape' && ui.moving) { ui.moving = null; render(); } });
wide.addEventListener('change', () => { if (!turning) render(); });

S.onChange = () => { if (ui.ready && !sheet.open) render(); };
let hiddenAt = 0;       // coming back after a while: pick up changes made on another device
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (!S.user || sheet.open || turning || Date.now() - hiddenAt < 30000 || !['binder', 'sets'].includes(route().name)) return;
  try { await S.load(); if (!sheet.open) render(); } catch {}
});

/* ---------- start ---------- */
$('.brand').textContent = CONFIG.siteName;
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
      if (first || !same) { if (!first && mode !== 'newpass') { mode = 'signin'; if (!id) location.hash = '#/binder'; } start(user); }
      else if (event === 'PASSWORD_RECOVERY') render();
      else S.user = user;
    });
  });
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();

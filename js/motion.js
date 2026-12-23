// Everything that moves: turning a page, opening and closing a binder, tilting a card.
// It only knows about boxes on the screen. What's in them comes from app.js.
// If someone's device asks for less motion, pages just change and nothing flies or tilts.
(() => {
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
  const div = (name, ...kids) => { const el = document.createElement('div'); el.className = name; el.append(...kids); return el; };
  const smooth = t => t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2, slowing = t => 1 - (1 - t) ** 3;

  // Calls draw with 0 to 1 over some milliseconds. Gives back a way to skip to the end.
  function play(ms, ease, draw, done) {
    let frame, start;
    const finish = () => { cancelAnimationFrame(frame); draw(1); done(); };
    const tick = now => { start ??= now; const t = (now - start) / ms; if (t >= 1) return finish(); draw(ease(t)); frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    return finish;
  }

  /* ---------- a page on its way over ---------- */
  // Where each pocket sits on a page, and where the seams between the columns are.
  function measure(sheet, cols) {
    const box = sheet.getBoundingClientRect(), cuts = [0];
    const spots = [...sheet.children].map(p => { const r = p.getBoundingClientRect(); return { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height }; });
    for (let c = 1; c < cols; c++) cuts.push((spots[c - 1].x + spots[c - 1].w + spots[c].x) / 2);
    return { w: box.width, cuts: [...cuts, box.width], spots };
  }
  // The same page seen from behind
  const mirror = (m, cols) => ({ w: m.w, cuts: m.cuts.map(x => m.w - x).reverse(), spots: m.spots.map((_, i) => { const c = i % cols, s = m.spots[i - c + cols - 1 - c]; return { ...s, x: m.w - s.x - s.w }; }) });

  // A page bends at the seams between its pockets, because the cards inside stay flat. So it's built as one strip
  // per column, each hinged on the one before. The first strip is hinged on the spine.
  function makeLeaf(front, back, f, b, cols) {
    const el = div('leaf'), strips = [];
    el.inert = true;
    const side = (name, sheet, m, col) => {
      const s = div('side ' + name);
      [...sheet.children].forEach((pocket, i) => {
        if (i % cols !== col) return;
        const copy = pocket.cloneNode(true), at = m.spots[i];
        copy.style.cssText = `position:absolute;left:${at.x - m.cuts[col]}px;top:${at.y}px;width:${at.w}px;height:${at.h}px`; s.append(copy);
      });
      s.append(div('light')); return s;
    };
    for (let k = 0, into = el, x = 0; k < cols; k++) {
      const w = f.cuts[k + 1] - f.cuts[k], strip = { w, front: side('front', front, f, k), back: side('rear', back, b, cols - 1 - k) };
      strip.el = div('strip3d', strip.front, strip.back); strip.el.style.cssText = `left:${x}px;width:${w}px`;
      into.append(strip.el); into = strip.el; x = w; strips.push(strip);
    }
    // t is how far over the page is: 0 is flat on the right, 1 is flat on the left. The outer edge goes first.
    const lag = .1 * (cols - 1) / (1 + .1 * (cols - 1));
    const angle = (t, k) => 180 * clamp((t - (cols > 1 ? lag * (1 - k / (cols - 1)) : 0)) / (1 - lag));
    const rad = Math.PI / 180;
    return {
      el,
      draw(t, fade = 1) {
        let before = 0;
        strips.forEach((s, k) => {
          const a = angle(t, k); s.el.style.transform = `rotateY(${before - a}deg)`; before = a;
          // A lifted page turns away from the light, and a shine slides across the plastic.
          for (const [side, up] of [[s.front, a], [s.back, 180 - a]]) {
            side.style.setProperty('--dark', (Math.sin(clamp(up, 0, 90) * rad) ** 2 * .62).toFixed(3));
            side.style.setProperty('--slide', (clamp(up / 62) * 100).toFixed(1) + '%');
            side.style.opacity = fade;
          }
        });
      },
      // How far over the page has to be for the point that was r away from the spine to be at x.
      reach(x, r) {
        let lo = 0, hi = 1;
        for (let i = 0; i < 14; i++) {
          const t = (lo + hi) / 2; let at = 0, left = r;
          strips.forEach((s, k) => { const w = k === cols - 1 ? left : Math.min(left, s.w); at += w * Math.cos(angle(t, k) * rad); left -= w; });
          if (at > x) lo = t; else hi = t;
        }
        return lo;
      },
    };
  }

  /* ---------- turning pages ---------- */
  // halves: where pages lie. One on a phone, two on a computer.
  // at() is the first page showing, page(n) and blank() make pages, can(n) says if the binder can lie open at page n,
  // and turned(n) is called when it does.
  function pager({ book, stage, halves, cols, at, page, blank, can, turned }) {
    const step = halves.length, left = halves[0], right = halves[step - 1], GONE = step === 2 ? 1 : .6;     // on a phone a turned page leaves the screen
    let now = null, grab = null, dragged = false;

    function lift(to) {
      const d = to > at() ? 1 : -1, low = Math.min(to, at()), high = Math.max(to, at()), f = measure(right.firstElementChild, cols);
      const leaf = step === 2 ? makeLeaf(page(low + 1), page(high), f, measure(left.firstElementChild, cols), cols) : makeLeaf(page(low), blank(), f, mirror(f, cols), cols);
      // The page being turned stays where it was, hidden, so the finger on it isn't lost. The next one goes underneath.
      const half = d > 0 ? right : step === 2 ? left : null, old = half && half.firstElementChild, shade = div('shade');
      if (half) { old.style.visibility = 'hidden'; half.append(page(d > 0 ? to + step - 1 : to)); }
      leaf.el.style.left = step === 2 ? '50%' : '0'; stage.append(shade, leaf.el);
      const from = d > 0 ? 0 : GONE;
      now = { to, leaf, half, old, shade, from, end: GONE - from, t: from, draw() {
        leaf.draw(this.t, step === 2 ? 1 : clamp((GONE - this.t) / .12)); shade.style.opacity = Math.sin(Math.PI * clamp(this.t / GONE)).toFixed(3);
      } };
      now.draw();
    }
    function land(over) {          // over: the page went across. If not, it fell back.
      const { to, leaf, half, old, shade } = now; now = null;
      if (half) { old.style.visibility = ''; if (!over) half.lastElementChild.remove(); }
      if (over) turned(to);
      leaf.el.remove(); shade.remove();
    }
    function glide(over, ms, ease, then) {
      const n = now, a = n.t, b = over ? n.end : n.from;
      n.skip = play(ms, ease, u => { n.t = a + (b - a) * u; n.draw(); }, () => { land(over); if (then) then(); });
    }
    const hurry = () => { while (now && now.skip) now.skip(); };      // finish what's still turning right away
    // Turn to another page. If it's far away, a few pages fly past first.
    function go(to) {
      hurry(); const first = at(), away = (to - first) / step; if (now || !away || !can(to)) return;
      if (calm.matches) return turned(to);
      const turns = Math.min(4, Math.abs(away)); let i = 0;
      const next = () => {
        lift(first + step * Math.round(away * ++i / turns));
        if (i < turns) glide(true, 170, t => t, next); else glide(true, step === 2 ? 640 : 460, turns > 1 ? slowing : smooth);
      };
      next();
    }
    const turn = d => { hurry(); go(at() + d * step); };

    book.addEventListener('pointerdown', e => {
      dragged = false;
      // With a mouse, dragging a card moves the card.
      if (e.button || !e.isPrimary || e.pointerType === 'mouse' && e.target.closest('[draggable]')) return;
      grab = { id: e.pointerId, x: e.clientX, y: e.clientY, last: e.clientX, time: e.timeStamp, speed: 0 };
    });
    book.addEventListener('pointermove', e => {
      const g = grab; if (!g || g.id !== e.pointerId) return;
      if (!g.d) {
        const dx = e.clientX - g.x, dy = e.clientY - g.y, d = dx < 0 ? 1 : -1;
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
        hurry(); dragged = true;
        if (now || !can(at() + d * step) || calm.matches) { grab = null; if (!now) turn(d); return; }
        const r = right.getBoundingClientRect(); let hold = d > 0 ? g.x - r.left : step === 2 ? r.left - g.x : 0;
        if (hold < r.width * .45) hold = r.width * .85;            // too close to the spine to pull on, so hold the outer edge
        Object.assign(g, { d, hold, start: e.clientX, base: d > 0 ? hold : step === 2 ? -hold : 0 });
        book.setPointerCapture(g.id); lift(at() + d * step); follow(now);
      }
      const ms = e.timeStamp - g.time; if (ms > 0) { g.speed = g.speed * .4 + (e.clientX - g.last) / ms * .6; g.last = e.clientX; g.time = e.timeStamp; }
      now.want = Math.min(GONE, now.leaf.reach(g.base + e.clientX - g.start, g.hold));
    });
    function follow(n) { n.want = n.t; const tick = () => { if (now !== n || n.skip) return; n.t += (n.want - n.t) * .38; n.draw(); requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
    function drop(e) {
      const g = grab; if (!g || g.id !== e.pointerId) return; grab = null;
      if (!g.d || !now) return;
      const done = Math.abs(now.t - now.from) / GONE, push = -g.speed * g.d;             // push: finger speed in the direction of the turn
      const far = (g.start - e.clientX) * g.d / right.offsetWidth;                       // how much of a page the finger crossed
      const over = e.type === 'pointerup' && (push > .3 || far > .3 && push > -.15);
      glide(over, 160 + 340 * (over ? 1 - done : done), slowing);
    }
    book.addEventListener('pointerup', drop); book.addEventListener('pointercancel', drop);
    book.addEventListener('click', e => { if (dragged) { e.preventDefault(); e.stopPropagation(); dragged = false; } }, true);      // letting go isn't a tap
    return { turn, go, busy: () => !!now };
  }

  /* ---------- picking up a card ---------- */
  // On a touch screen: hold a card to pick it up, and let go of it over another pocket. With a mouse the browser does that itself.
  // drop(from, to): the numbers of the two pockets
  function carry(book, drop) {
    let hold = 0, held = null, at = null, spot = null, done = false, touch = false;          // hold: still waiting. held: the card that's up. at: where the finger came down
    const over = el => { if (spot === el) return; if (spot) spot.classList.remove('drop'); spot = el; if (el) el.classList.add('drop'); };
    const end = () => { clearTimeout(hold); hold = 0; over(null); if (held) { held.ghost.remove(); held.el.classList.remove('picked'); held = null; } };
    book.addEventListener('pointerdown', e => {
      if (!e.isPrimary) return end(); end(); done = false; touch = e.pointerType !== 'mouse'; const el = e.target.closest('.pocket.full'); if (!el) return;
      el.draggable = !touch; if (!touch) return; const x = e.clientX, y = e.clientY, id = e.pointerId;
      hold = setTimeout(() => {
        hold = 0; const r = el.getBoundingClientRect(), ghost = div('ghost', el.querySelector('.face').cloneNode(true)); ghost.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
        document.body.append(ghost); el.classList.add('picked'); held = { el, ghost, x, y, id }; if (navigator.vibrate) navigator.vibrate(12);
      }, 360);
      at = { x, y };
    }, true);
    book.addEventListener('pointermove', e => {
      if (hold && Math.hypot(e.clientX - at.x, e.clientY - at.y) > 9) { clearTimeout(hold); hold = 0; }          // that's turning a page, or scrolling
      if (!held || held.id !== e.pointerId) return; e.stopPropagation();
      held.ghost.style.transform = `translate(${e.clientX - held.x}px,${e.clientY - held.y}px) scale(1.06)`;
      const el = document.elementFromPoint(e.clientX, e.clientY), p = el && el.closest('.pocket[data-pos]'); over(p && p !== held.el && book.contains(p) ? p : null);
    }, true);
    book.addEventListener('pointerup', () => { if (!held) return end(); const from = held.el, to = spot; done = true; end(); if (to) drop(+from.dataset.pos, +to.dataset.pos); }, true);
    book.addEventListener('pointercancel', end, true);
    book.addEventListener('touchmove', e => { if (held) e.preventDefault(); }, { passive: false });          // the page stays still under the card
    book.addEventListener('contextmenu', e => { if (touch) e.preventDefault(); });
    book.addEventListener('click', e => { if (done) { done = false; e.preventDefault(); e.stopPropagation(); } }, true);
  }

  /* ---------- opening and closing a binder ---------- */
  const fly = (flap, cover, r) => { const el = div('fly', flap); el.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;--cover:${cover.style.getPropertyValue('--cover')}`; el.inert = true; document.body.append(el); return el; };
  const between = (a, b) => `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${a.width / b.width},${a.height / b.height})`;
  const clear = () => { for (const f of document.querySelectorAll('.fly')) f.remove(); };
  // Where the closed binder lies: over the whole book on a phone, over its right half on a computer.
  const closed = book => { const r = book.getBoundingClientRect(); return book.classList.contains('two') ? new DOMRect(r.left + r.width / 2, r.top, r.width / 2, r.height) : r; };

  // The cover flies from the shelf to where the book is, then swings open. from: where it stood, if it was on screen.
  function open(book, cover, from) {
    clear(); if (calm.matches) return;
    const two = book.classList.contains('two'), to = closed(book), back = div('flap-back'), wait = from ? 230 : 420;
    if (two) back.append(book.cloneNode(true));                    // the inside of the cover is the left-hand page
    const flap = div('flap', div('flap-front', cover), back), box = fly(flap, cover, to);
    book.style.opacity = 0; if (two) book.style.clipPath = 'inset(-80px -80px -80px 50%)';
    if (from) box.animate([{ transform: between(from, to) }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2,.75,.25,1)' });
    setTimeout(() => { book.style.opacity = ''; }, from ? wait : 0);
    flap.animate([{ transform: 'rotateY(0deg)' }, { transform: `rotateY(${two ? -180 : -150}deg)` }], { delay: wait, duration: 600, easing: 'cubic-bezier(.45,.05,.25,1)', fill: 'both' });
    const end = () => { box.remove(); book.style.opacity = book.style.clipPath = ''; };
    if (!two) box.animate([{ opacity: 1 }, { opacity: 0 }], { delay: wait + 330, duration: 220, fill: 'both' });
    setTimeout(end, wait + (two ? 610 : 560));
  }
  // And back again. from: where the closed binder would lie. spot: its cover on the shelf.
  function shut(from, cover, spot) {
    clear(); if (calm.matches) return;
    const to = spot.getBoundingClientRect(), flap = div('flap', div('flap-front', cover)), box = fly(flap, cover, to);
    spot.style.visibility = 'hidden';
    flap.animate([{ transform: 'rotateY(-85deg)' }, { transform: 'rotateY(0deg)' }], { duration: 240, easing: 'ease-out' });
    box.animate([{ transform: between(from, to) }, { transform: between(from, to), offset: .25 }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,.1,.2,1)' });
    setTimeout(() => { box.remove(); spot.style.visibility = ''; }, 420);
  }

  /* ---------- tilting a card ---------- */
  // Drag the card, or move a mouse over it, and it leans that way. The shine follows (see .art in styles.css).
  function tilt(art) {
    if (calm.matches) return;
    const goal = { x: 0, y: 0, on: 0 }, is = { ...goal }; let frame = 0, from = null;
    const draw = () => {
      let far = 0;
      for (const k in is) { is[k] += (goal[k] - is[k]) * .17; far = Math.max(far, Math.abs(goal[k] - is[k])); art.style.setProperty('--' + k, is[k].toFixed(3)); }
      frame = far > .002 && art.isConnected ? requestAnimationFrame(draw) : 0;
    };
    const lean = (x, y, on) => { Object.assign(goal, { x: clamp(x, -1, 1), y: clamp(y, -1, 1), on }); frame ||= requestAnimationFrame(draw); };
    const rest = () => { from = null; lean(0, 0, 0); };
    art.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') from = { x: e.clientX, y: e.clientY }; });
    art.addEventListener('pointermove', e => {
      const r = art.getBoundingClientRect();
      if (e.pointerType === 'mouse') lean((e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1, 1);
      else if (from) lean((e.clientX - from.x) / r.width * 1.7, (e.clientY - from.y) / r.height * 1.7, 1);
    });
    art.addEventListener('pointerleave', rest);
    for (const t of ['pointerup', 'pointercancel']) art.addEventListener(t, e => { if (e.pointerType !== 'mouse') rest(); });
    // A small lean when it opens, to show it can move.
    setTimeout(() => { if (!frame && art.isConnected) { lean(.42, -.12, .9); setTimeout(() => { if (!from && goal.x === .42) rest(); }, 420); } }, 260);
  }

  /* ---------- a card that comes closer ---------- */
  // Flies big, in the middle of the screen, from where the card is in its window, or back there. Done when it has landed.
  function zoom(box, big, from, back) {
    if (calm.matches) return Promise.resolve();
    const r = from.getBoundingClientRect(), pad = getComputedStyle(from), left = parseFloat(pad.paddingLeft), width = r.width - left - parseFloat(pad.paddingRight), to = big.getBoundingClientRect();
    const start = { left: r.left + left, top: r.top + parseFloat(pad.paddingTop), width, height: width * to.height / to.width };
    const how = { duration: back ? 240 : 340, easing: back ? 'cubic-bezier(.4,0,.3,1)' : 'cubic-bezier(.2,.8,.25,1)', direction: back ? 'reverse' : 'normal', fill: back ? 'both' : 'none' };
    box.animate([{ backgroundColor: 'transparent' }, {}], how);
    return big.animate([{ transform: between(start, to) }, { transform: 'none' }], how).finished.catch(() => {});
  }

  window.MOTION = { pager, carry, open, shut, closed, clear, tilt, zoom, calm };
})();

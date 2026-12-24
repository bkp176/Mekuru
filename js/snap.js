// Draws one page as an image to save or send: the cards in their pockets, the title, and a small Mekuru mark.
// It all happens in the browser, and the image isn't uploaded anywhere. Which cards, and what they're called, comes from app.js.
(() => {
  // How wide a card gets, by how many are next to each other. The pictures are 600 to 734 wide, so none is blown up.
  const CARD = { 1: 600, 2: 540, 3: 420, 4: 330, 5: 280 }, SHAPE = 63 / 88, LATE = 20000;
  const FONT = 'Zen,"Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic",Meiryo,system-ui,sans-serif';
  // The colors of the site's default look (see styles.css), whatever background someone picked for themselves
  const PAGE = '#17110d', GLOW = '#3b2a1d', VINYL = '#27221f', TEXT = '#f5ebdc', SOFT = '#c3b29d', INK = '#2a1d12', LOGO = '#f1f5ef', TURNING = '#ff5a36';

  /* ---------- the pictures ---------- */
  // The servers allow drawing with their pictures, but only if they're asked the right way (CORS). images.pokemontcg.io only says
  // so when that's the question. What's in the cache from showing the card is an answer to another one, so then it's fetched again.
  async function get(url, signal) {
    const ask = cache => fetch(url, { mode: 'cors', credentials: 'omit', cache, signal }), r = await ask('default').catch(e => { if (signal.aborted) throw e; return ask('reload'); });
    if (!r.ok) throw new Error('No picture: ' + r.status); return createImageBitmap(await r.blob());
  }
  // The picture of every card, or null: { all, lost: how many should have one, but it didn't come }. card.links: best first.
  async function load(cards, signal) {
    let lost = 0;
    const one = async card => {
      for (const url of card && card.links || []) try {
        let timer; const late = new Promise((_, no) => { timer = setTimeout(no, LATE, new Error('Too slow')); }), img = await Promise.race([get(url, signal), late]).finally(() => clearTimeout(timer));
        if (!API.isStandIn({ naturalWidth: img.width, naturalHeight: img.height })) return img;
      } catch (e) { if (signal.aborted) throw e; }
      if (card && card.links.length) lost++; return null;
    };
    return { all: await Promise.all(cards.map(one)), get lost() { return lost; } };
  }

  /* ---------- drawing ---------- */
  const box = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const write = (g, size, weight = 900) => { g.font = `${weight} ${size}px ${FONT}`; };
  // Breaks a text into lines. What doesn't fit in the last one is cut off with three dots. most: how many lines there can be
  function lines(g, text, width, most) {
    const fits = s => g.measureText(s).width <= width, out = []; let rest = text.trim();
    while (rest && out.length < most) {
      if (fits(rest)) { out.push(rest); rest = ''; break; }
      let n = [...rest].length, letters = [...rest]; while (n > 1 && !fits(letters.slice(0, n).join(''))) n--;
      const part = letters.slice(0, n).join(''), space = part.lastIndexOf(' '), end = rest[part.length] === ' ' || space < 1 ? part.length : space;
      out.push(rest.slice(0, end).trim()); rest = rest.slice(end).trim();
    }
    if (rest) { let last = [...out.at(-1) + ' ' + rest]; while (last.length > 1 && !fits(last.join('').trim() + '…')) last.pop(); out[out.length - 1] = last.join('').trim() + '…'; }
    return out;
  }
  // A card without a picture: blank, with its name, number and set on it, like everywhere on the site (.noimg in styles.css)
  function blank(g, card, x, y, w, h) {
    const u = w / 100, edge = 3.5 * u, side = 9 * u; g.fillStyle = card.tint; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(255,250,240,.82)'; g.fillRect(x + edge, y + edge, w - 2 * edge, h - 2 * edge);
    g.fillStyle = INK; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; let top = y + 8.5 * u;
    write(g, 11.2 * u); const name = lines(g, card.name, w - 2 * side, 2); name.forEach((s, i) => g.fillText(s, x + side, top + (10 + i * 13.2) * u)); top += name.length * 13.2 * u;
    write(g, 8.6 * u, 700); const set = lines(g, card.set, w - 2 * side, 2), foot = y + h - 8.5 * u - set.length * 10.2 * u; set.forEach((s, i) => g.fillText(s, x + side, foot + (8 + i * 10.2) * u));
    const from = top + 4 * u, tall = foot - 4 * u - from; g.save(); box(g, x + side, from, w - 2 * side, tall, 2.5 * u); g.clip(); g.fillStyle = card.tint; g.fillRect(x, from, w, tall); g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 5 * u;
    for (let i = -tall; i < w; i += 14.1 * u) { g.beginPath(); g.moveTo(x + i, from + tall); g.lineTo(x + i + tall, from); g.stroke(); } g.restore();
    let size = 28 * u; write(g, size); size *= Math.min(1, (w - 2 * side - 6 * u) / Math.max(1, g.measureText(card.no).width)); write(g, size); g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(card.no, x + w / 2, from + tall / 2 + size * .04);
  }
  // The logo, from the one in the header, so there's only one to look after. Its right edge is at x.
  function logo(g, x, y, height) {
    const svg = document.querySelector('.brand svg'), [, , w, h] = svg.getAttribute('viewBox').split(' ').map(Number), k = height / h; g.save(); g.translate(x - w * k, y); g.scale(k, k);
    for (const p of svg.querySelectorAll('path')) {
      const [dx, dy] = p.parentNode.getAttribute('transform').match(/-?[\d.]+/g).map(Number), shape = new Path2D(p.getAttribute('d')); g.save(); g.translate(dx, dy);
      if (p.hasAttribute('stroke')) { g.strokeStyle = LOGO; g.lineWidth = Number(p.getAttribute('stroke-width')); g.stroke(shape); } else { g.fillStyle = p.classList.contains('turning') ? TURNING : LOGO; g.fill(shape); }
      g.restore();
    }
    g.restore(); return w * k;
  }
  // Where everything goes, in pixels. rim: around the page. pad: between its edge and the cards. foot: under it, for the title
  function measure({ cols, rows }) {
    const w = CARD[cols], h = Math.round(w / SHAPE), gap = Math.round(w * .042), pad = Math.round(gap * 1.5), rim = 40, foot = 132, sheet = { w: cols * w + (cols - 1) * gap + 2 * pad, h: rows * h + (rows - 1) * gap + 2 * pad };
    return { w, h, gap, pad, rim, foot, sheet, width: sheet.w + 2 * rim, height: rim + sheet.h + foot };
  }
  // page: { title, cols, rows, cards }, with null for an empty pocket and { name, no, set, tint } for a card. pictures: what load gave
  async function draw({ title, cols, rows, cards }, pictures) {
    await Promise.all([900, 700].map(w => document.fonts.load(`${w} 40px Zen`, title || 'a'))).catch(() => {});
    const { w, h, gap, pad, rim, foot, sheet, width, height } = measure({ cols, rows }), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = width; c.height = height; g.imageSmoothingQuality = 'high';
    g.fillStyle = PAGE; g.fillRect(0, 0, width, height); const glow = g.createRadialGradient(width / 2, 0, 0, width / 2, 0, width * .9); glow.addColorStop(0, GLOW); glow.addColorStop(1, 'rgba(59,42,29,0)'); g.fillStyle = glow; g.fillRect(0, 0, width, height);
    const shade = (blur, down, alpha, fn) => { g.save(); g.shadowColor = `rgba(0,0,0,${alpha})`; g.shadowBlur = blur; g.shadowOffsetY = down; fn(); g.restore(); };
    g.fillStyle = VINYL; shade(36, 14, .55, () => { box(g, rim, rim, sheet.w, sheet.h, 14); g.fill(); });

    cards.forEach((card, i) => {
      const x = rim + pad + i % cols * (w + gap), y = rim + pad + Math.floor(i / cols) * (h + gap), img = pictures.all[i], r = w * .045;
      if (!card) { box(g, x, y, w, h, r); g.fillStyle = 'rgba(255,255,255,.06)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 2; g.stroke(); return; }
      // Nearly every picture has the shape of a card. One that doesn't is shown whole.
      const k = img ? img.width / img.height / SHAPE : 1, odd = Math.abs(k - 1) > .05, iw = odd && k < 1 ? w * k : w, ih = odd && k > 1 ? h / k : h, ix = x + (w - iw) / 2, iy = y + (h - ih) / 2;
      g.fillStyle = VINYL; shade(16, 6, .5, () => { box(g, ix + 1, iy + 1, iw - 2, ih - 2, r); g.fill(); });
      g.save(); box(g, ix, iy, iw, ih, r); g.clip(); if (img) g.drawImage(img, ix, iy, iw, ih); else blank(g, card, x, y, w, h); g.restore();
    });

    // Under the page: what it's called, and who made the page. The mark says that it's about the page, because the art isn't ours.
    const mid = rim + sheet.h + foot / 2 + 4, size = 34, right = width - rim - 6, mark = logo(g, right, mid - size / 2, size), by = 'Page made with'; write(g, 23, 700); g.fillStyle = SOFT; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(by, right - mark - 16, mid + 1);
    const room = right - mark - 16 - g.measureText(by).width - 44 - rim - 6; g.fillStyle = TEXT; g.textAlign = 'left'; let tall = 50; for (; tall > 34; tall -= 4) { write(g, tall); if (g.measureText(title).width <= room) break; }
    write(g, tall); const said = title ? lines(g, title, room, 2) : []; said.forEach((s, i) => g.fillText(s, rim + 6, mid + 1 + (i - (said.length - 1) / 2) * tall * 1.16));
    const blob = await new Promise(done => c.toBlob(done, 'image/jpeg', .92)); c.width = 0; if (!blob) throw new Error('No image'); return blob;          // width 0: gives the memory back right away, which iPhones need
  }

  window.SNAP = { size: page => { const { width, height } = measure(page); return [width, height]; }, load, draw };
})();

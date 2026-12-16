// Drawing helpers for the printed matter (build time only: runs in the headless browser that
// tools/print/build.js drives). Every sheet is drawn in MILLIMETRES on a canvas scaled to its
// resolution, so the type sizes are real ones (a programme's body text is 9 points, a poster's
// title 120 mm) and a sheet can be redrawn at any resolution without changing its layout.

// ---------------------------------------------------------------- random numbers and noise
// A small fast generator: the same seed always draws the same sheet (builds are repeatable).
export function rng(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = (R, list) => list[Math.floor(R() * list.length) % list.length];
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// Smooth random field: a grid of random values (cells across the larger side) read with
// cosine interpolation, W x H values in 0..1. Sum several (fbm) for paper cloudiness and stains.
export function field(W, H, cells, R) {
  const gw = Math.max(2, Math.ceil((cells * W) / Math.max(W, H)) + 2), gh = Math.max(2, Math.ceil((cells * H) / Math.max(W, H)) + 2);
  const g = new Float32Array(gw * gh);
  for (let i = 0; i < g.length; i++) g[i] = R();
  const out = new Float32Array(W * H), sx = (gw - 2) / W, sy = (gh - 2) / H;
  const cx = new Float32Array(W), ix = new Int32Array(W);
  for (let x = 0; x < W; x++) { const fx = x * sx; ix[x] = fx | 0; const t = fx - ix[x]; cx[x] = (1 - Math.cos(t * Math.PI)) / 2; }
  for (let y = 0; y < H; y++) {
    const fy = y * sy, iy = fy | 0, ty = (1 - Math.cos((fy - iy) * Math.PI)) / 2;
    const r0 = iy * gw, r1 = r0 + gw;
    for (let x = 0; x < W; x++) {
      const i = ix[x], t = cx[x];
      const a = g[r0 + i] + (g[r0 + i + 1] - g[r0 + i]) * t, b = g[r1 + i] + (g[r1 + i + 1] - g[r1 + i]) * t;
      out[y * W + x] = a + (b - a) * ty;
    }
  }
  return out;
}
// Fractal noise: octaves of field() each twice as fine and half as strong. Result about 0..1.
export function fbm(W, H, cells, octaves, R, gain = 0.5) {
  const out = new Float32Array(W * H);
  let amp = 1, sum = 0;
  for (let o = 0; o < octaves; o++) {
    const f = field(W, H, cells * 2 ** o, R);
    for (let i = 0; i < out.length; i++) out[i] += f[i] * amp;
    sum += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}

// ---------------------------------------------------------------- canvases
export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}
// A sheet's drawing surface: W x H pixels showing w x h millimetres, white like fresh paper.
// Returns { c, x (2D context, scaled to mm), W, H, w, h, u (pixels per mm) }.
export function sheetCanvas(wmm, hmm, ppm) {
  const u = ppm / 1000, c = canvas(wmm * u, hmm * u), x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.setTransform(c.width / wmm, 0, 0, c.height / hmm, 0, 0);
  return { c, x, W: c.width, H: c.height, w: wmm, h: hmm, u: c.width / wmm };
}

// Points to mm (type sizes are given in points, as a printer would).
export const pt = (p) => p * 0.3528;

// ---------------------------------------------------------------- type
// font(x, { family, size (mm), weight, style, stretch, spacing (mm between letters) })
export function font(x, { family = 'PT Serif', size = 4, weight = 400, style = 'normal', stretch = 'normal', spacing = 0, caps = false } = {}) {
  x.font = `${style} ${weight} ${size}px "${family}"`;
  x.fontStretch = stretch;
  x.letterSpacing = spacing + 'px';
  x.fontVariantCaps = caps ? 'small-caps' : 'normal';
  x.fontKerning = 'normal';
  return x;
}
export const width = (x, s) => x.measureText(s).width;

// One line of text. align: 'left' | 'center' | 'right'. Letter spacing adds a trailing space
// after the last letter in the browser; centred and right-aligned lines take it back off.
export function text(x, s, X, Y, o = {}) {
  font(x, o);
  x.fillStyle = o.color || '#000';
  x.textBaseline = o.baseline || 'alphabetic';
  const w = width(x, s) - (o.spacing || 0);
  const left = o.align === 'center' ? X - w / 2 : o.align === 'right' ? X - w : X;
  x.textAlign = 'left';
  if (o.stroke) { x.strokeStyle = o.stroke; x.lineWidth = o.strokeWidth || 0.3; x.lineJoin = 'round'; x.strokeText(s, left, Y); }
  if (o.color !== 'none') x.fillText(s, left, Y);
  return w;
}
// A line set to fill an exact width: the size is chosen so it does (poster titles, mastheads).
// Optional maxSize caps it. Returns the size used.
export function fitText(x, s, X, Y, w, o = {}) {
  font(x, { ...o, size: 10 });
  const n = Math.max(1, [...s].length - 1);
  const raw = width(x, s) - (o.spacing || 0);
  let size = (10 * w) / raw;
  if (o.spacing) size = (10 * (w - o.spacing * n)) / (raw - o.spacing * (n + 1) + 1e-6 + o.spacing);
  if (o.maxSize) size = Math.min(size, o.maxSize);
  text(x, s, X, Y, { ...o, size });
  return size;
}

// Splits text into lines no wider than w (greedy, as a compositor would set a column).
export function wrap(x, str, w, o = {}) {
  font(x, o);
  const out = [];
  for (const par of String(str).split('\n')) {
    const words = par.split(/\s+/).filter(Boolean);
    let line = [];
    for (const word of words) {
      const t = [...line, word].join(' ');
      if (line.length && width(x, t) > w) { out.push({ words: line, last: false }); line = [word]; }
      else line.push(word);
    }
    out.push({ words: line, last: true });
  }
  return out;
}
// A paragraph: wraps and sets it, left, centred or justified (the last line of each paragraph
// left-aligned, as in any book). Returns the y below the last line.
export function para(x, str, X, Y, w, o = {}) {
  const size = o.size || pt(9), lead = o.lead || size * 1.25, align = o.align || 'left';
  const lines = wrap(x, str, w - (o.indent || 0), o);
  font(x, o); x.fillStyle = o.color || '#000'; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  let y = Y;
  for (let i = 0; i < lines.length; i++) {
    const L = lines[i], ind = i === 0 ? o.indent || 0 : 0;
    if (o.maxLines && i >= o.maxLines) break;
    if (align === 'justify' && !L.last && L.words.length > 1) {
      const ww = L.words.map((s) => width(x, s)), sum = ww.reduce((a, b) => a + b, 0);
      const gap = (w - ind - sum) / (L.words.length - 1);
      let cx = X + ind;
      L.words.forEach((s, k) => { x.fillText(s, cx, y); cx += ww[k] + gap; });
    } else {
      const s = L.words.join(' '), sw = width(x, s);
      const cx = align === 'center' ? X + (w - sw) / 2 : align === 'right' ? X + w - sw : X + ind;
      x.fillText(s, cx, y);
    }
    y += lead;
  }
  return y;
}
// Dot leaders between a left and a right text (menus, programmes, timetables).
export function leaders(x, left, right, X, Y, w, o = {}) {
  font(x, o); x.fillStyle = o.color || '#000'; x.textAlign = 'left';
  const a = width(x, left), b = width(x, right);
  x.fillText(left, X, Y); x.fillText(right, X + w - b, Y);
  const dot = o.dot || '.', dw = width(x, dot + ' ');
  for (let cx = X + a + dw; cx < X + w - b - dw * 0.8; cx += dw) x.fillText(dot, cx, Y);
}

// ---------------------------------------------------------------- lines and shapes
export function rule(x, x0, y, x1, lw = 0.3, color = '#000') {
  x.fillStyle = color; x.fillRect(x0, y - lw / 2, x1 - x0, lw);
}
export function frame(x, x0, y0, x1, y1, lw = 0.3, color = '#000') {
  x.strokeStyle = color; x.lineWidth = lw; x.strokeRect(x0, y0, x1 - x0, y1 - y0);
}
// A Victorian printer's border: thick and thin rules with corner squares.
export function printerBorder(x, x0, y0, x1, y1, color = '#000', k = 1) {
  frame(x, x0, y0, x1, y1, 1.6 * k, color);
  frame(x, x0 + 2.4 * k, y0 + 2.4 * k, x1 - 2.4 * k, y1 - 2.4 * k, 0.35 * k, color);
  x.fillStyle = color;
  for (const [cx, cy] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) x.fillRect(cx - 3 * k, cy - 3 * k, 6 * k, 6 * k);
}
export function circle(x, cx, cy, r, fill, stroke, lw = 0.3) {
  x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2);
  if (fill) { x.fillStyle = fill; x.fill(); }
  if (stroke) { x.strokeStyle = stroke; x.lineWidth = lw; x.stroke(); }
}
export function poly(x, pts, fill, stroke, lw = 0.3) {
  x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath();
  if (fill) { x.fillStyle = fill; x.fill(); }
  if (stroke) { x.strokeStyle = stroke; x.lineWidth = lw; x.stroke(); }
}
// A pencil or ink line that wobbles like a hand drew it.
export function handLine(x, pts, R, { color = 'rgba(60,60,70,0.8)', lw = 0.35, wobble = 0.25 } = {}) {
  x.strokeStyle = color; x.lineWidth = lw; x.lineCap = 'round'; x.lineJoin = 'round';
  x.beginPath();
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = pts[i], [c, d] = pts[i + 1], n = Math.max(2, Math.ceil(Math.hypot(c - a, d - b) / 3));
    for (let k = 0; k <= n; k++) {
      const t = k / n, px = a + (c - a) * t + (R() - 0.5) * wobble, py = b + (d - b) * t + (R() - 0.5) * wobble;
      if (i === 0 && k === 0) x.moveTo(px, py); else x.lineTo(px, py);
    }
  }
  x.stroke();
}
// A hand-drawn ellipse round something (a date circled on a calendar, a bar circled in a score).
export function handCircle(x, cx, cy, rx, ry, R, o = {}) {
  const pts = [], turns = 1.12, n = 40, a0 = R() * Math.PI * 2;
  for (let i = 0; i <= n; i++) {
    const a = a0 + (i / n) * Math.PI * 2 * turns, k = 1 + (R() - 0.5) * 0.06 + (i / n) * 0.07;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  handLine(x, pts, R, { wobble: 0.1, ...o });
}

// ---------------------------------------------------------------- printing processes
// Plates: a colour poster was printed one ink at a time. Each plate is drawn on its own white
// layer and laid over the sheet with 'multiply' (inks overprint like real transparent inks),
// a little out of register, and with the ink's own unevenness. fn(layerContext) draws in mm.
export function plate(S, ink, fn, { R = Math.random, shift = 0.35, speckle = 0, grain = 0, mode = 'multiply' } = {}) {
  // mode 'over': an opaque ink (screen printing, or a light ink on a dark ground) covers what is
  // under it instead of darkening it
  const over = mode === 'over';
  const L = canvas(S.W, S.H), lx = L.getContext('2d', { willReadFrequently: true });
  if (!over) { lx.fillStyle = '#fff'; lx.fillRect(0, 0, S.W, S.H); }
  lx.setTransform(S.u, 0, 0, S.u, 0, 0);
  lx.fillStyle = ink; lx.strokeStyle = ink;
  fn(lx, ink);
  if (speckle > 0 || grain > 0) inkTexture(lx, L, R, speckle, grain, S.u, over);
  const dx = (R() - 0.5) * 2 * shift * S.u, dy = (R() - 0.5) * 2 * shift * S.u;
  S.x.save(); S.x.setTransform(1, 0, 0, 1, 0, 0);
  S.x.globalCompositeOperation = over ? 'source-over' : 'multiply';
  S.x.drawImage(L, dx, dy);
  S.x.restore();
}
// Uneven ink: speckle = small pale spots where the ink did not take (wood type, worn plates);
// grain = a fine mottle across solid areas (paper texture showing through).
export function inkTexture(lx, L, R, speckle, grain, u, over = false) {
  const W = L.width, H = L.height, d = lx.getImageData(0, 0, W, H), p = d.data;
  const big = field(W, H, Math.max(4, W / (u * 3)), R), fine = field(W, H, Math.max(8, W / (u * 0.45)), R);
  for (let i = 0, j = 0; i < p.length; i += 4, j++) {
    const s = clamp((big[j] - (1 - speckle * 0.55)) * 4) * 0.85 + clamp((fine[j] - 0.82) * 6) * speckle * 0.6;
    const g = (fine[j] - 0.5) * grain;
    const k = clamp(s + g, -0.2, 1);
    if (over) p[i + 3] = p[i + 3] * (1 - clamp(k));
    else for (let c = 0; c < 3; c++) p[i + c] = 255 - (255 - p[i + c]) * (1 - k);
  }
  lx.putImageData(d, 0, 0);
}

// Halftone: a picture made of dots, as newspapers and cheap posters print photographs.
// src: a canvas holding the picture (grey), drawn at (X, Y, w, h) mm with `lpi` lines per inch.
export function halftone(x, src, X, Y, w, h, { lpi = 65, angle = 0.785, ink = '#111', gain = 1.1 } = {}) {
  const sc = src.getContext('2d', { willReadFrequently: true }), d = sc.getImageData(0, 0, src.width, src.height).data;
  const cell = 25.4 / lpi, ca = Math.cos(angle), sa = Math.sin(angle);
  const diag = Math.hypot(w, h), cx = X + w / 2, cy = Y + h / 2;
  x.save(); x.beginPath(); x.rect(X, Y, w, h); x.clip(); x.fillStyle = ink;
  for (let v = -diag / 2; v < diag / 2; v += cell) for (let u = -diag / 2; u < diag / 2; u += cell) {
    const px = cx + u * ca - v * sa, py = cy + u * sa + v * ca;
    if (px < X - cell || px > X + w + cell || py < Y - cell || py > Y + h + cell) continue;
    const sx = clamp(Math.floor(((px - X) / w) * src.width), 0, src.width - 1), sy = clamp(Math.floor(((py - Y) / h) * src.height), 0, src.height - 1);
    const lum = d[(sy * src.width + sx) * 4] / 255, dark = clamp((1 - lum) * gain);
    if (dark < 0.03) continue;
    const r = (cell / 2) * Math.sqrt(dark) * 1.12;
    x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
  }
  x.restore();
}

// Typewriter text: each letter struck a little harder or softer, a little off the line, the
// ribbon's ink uneven. lines: array of strings; X, Y top-left of the first baseline, in mm.
export function typed(x, lines, X, Y, R, { size = pt(11), lead = pt(13), color = [25, 25, 35], family = 'Courier Prime', weight = 400, ribbon = 0.25 } = {}) {
  font(x, { family, size, weight });
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  const adv = width(x, 'M');
  lines.forEach((line, li) => {
    let cx = X;
    for (const ch of line) {
      if (ch !== ' ') {
        const a = clamp(0.62 + R() * 0.38 - (R() < 0.04 ? 0.3 : 0) - ribbon * 0.2);
        x.fillStyle = `rgba(${color[0]},${color[1]},${color[2]},${a})`;
        x.fillText(ch, cx + (R() - 0.5) * 0.08, Y + li * lead + (R() - 0.5) * 0.1 + (R() < 0.03 ? 0.18 : 0));
        if (R() < 0.15) x.fillText(ch, cx + 0.05, Y + li * lead);   // a double strike: darker
      }
      cx += adv;
    }
  });
  return adv;
}

// Handwriting: a font for the letters, drawn with a little drift so lines are not ruler-straight.
export function hand(x, s, X, Y, R, { family = 'Caveat', size = 5, color = 'rgba(40,40,60,0.85)', weight = 500, rot = 0 } = {}) {
  x.save(); x.translate(X, Y); x.rotate(rot + (R() - 0.5) * 0.03);
  font(x, { family, size, weight }); x.fillStyle = color; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  let cx = 0;
  for (const ch of s) {
    x.fillText(ch, cx, (R() - 0.5) * size * 0.04 + cx * 0.004);
    cx += width(x, ch) * (0.97 + R() * 0.06);
  }
  x.restore();
  return cx;
}

// ---------------------------------------------------------------- picture helpers
// A grey picture (for halftones and photographs) drawn by fn into a w x h px canvas.
export function picture(w, h, fn) {
  const c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
  fn(x, c.width, c.height);
  return c;
}
// Blurs a canvas in place (the browser's own filter; for soft focus and ink spread).
export function blur(c, px) {
  const t = canvas(c.width, c.height), tx = t.getContext('2d');
  tx.filter = `blur(${px}px)`; tx.drawImage(c, 0, 0);
  const x = c.getContext('2d'); x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.drawImage(t, 0, 0); x.restore();
  return c;
}

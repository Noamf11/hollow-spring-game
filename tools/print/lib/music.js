// Engraved music: staves, clefs, notes, beams, slurs, dynamics, drawn in mm the way a music
// engraver lays them out (proportional spacing, stems an octave long, beams sloping with the
// melody, ledger lines). The music is invented: a random walk with rhythms that read as real
// orchestral parts. Symbols that are hard to draw by hand (clefs, rests, accidentals, dynamics,
// fermatas) come from the Noto Music font.
import { clamp, pick, font, text, width } from './core.js';

const G = {
  treble: '\u{1D11E}', bass: '\u{1D122}', alto: '\u{1D121}',
  sharp: '♯', flat: '♭', natural: '♮',
  rest1: '\u{1D13B}', rest2: '\u{1D13C}', rest4: '\u{1D13D}', rest8: '\u{1D13E}', rest16: '\u{1D13F}',
  flag8u: '\u{1D16E}', flag16u: '\u{1D16F}',
  fermata: '\u{1D110}', p: '\u{1D18F}', m: '\u{1D190}', f: '\u{1D191}', s: '\u{1D18D}', z: '\u{1D18E}',
};
const SYM = 'Noto Music';

// Rhythms of one 4/4 bar, in eighths (negative = rest). Slow movements lean on long notes,
// fast ones on runs.
const RHYTHMS = {
  slow: [[8], [4, 4], [6, 2], [4, 2, 2], [2, 2, 4], [3, 1, 4], [4, -4], [2, 2, 2, 2], [-2, 2, 4], [8]],
  mid: [[2, 2, 2, 2], [1, 1, 2, 2, 2], [4, 2, 2], [3, 1, 2, 2], [2, 1, 1, 4], [1, 1, 1, 1, 2, 2], [2, -2, 2, 2], [4, 4], [6, 2]],
  fast: [[1, 1, 1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 2, 2], [2, 1, 1, 1, 1, 2], [0.5, 0.5, 0.5, 0.5, 1, 1, 2, 2], [1, 1, 2, 1, 1, 2], [-1, 1, 1, 1, 2, 2], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 4]],
};

// Generates bars of a part: [{ notes: [{ d (eighths, < 0 rest), p (staff step), acc }] }].
// p: 0 = bottom line, 8 = top line. range keeps the part on (and a little off) its staff.
export function compose(R, nBars, { pace = 'mid', range = [-3, 11], start = 4, rests = 0.08, accidentals = 0.08, tacet = 0 } = {}) {
  const bars = [];
  let p = start;
  for (let b = 0; b < nBars; b++) {
    if (R() < tacet) { bars.push({ rest: true, notes: [] }); continue; }
    const rh = pick(R, RHYTHMS[pace]);
    const notes = rh.map((d) => {
      if (d < 0 || R() < rests * 0.3) return { d: -Math.abs(d) };
      p = clamp(p + Math.round((R() - 0.5) * 4.2), range[0], range[1]);
      const acc = R() < accidentals ? pick(R, ['sharp', 'flat', 'natural']) : null;
      return { d, p, acc, dot: d === 3 || d === 6 };
    });
    bars.push({ notes });
  }
  return bars;
}

// How much room a bar wants (busy bars get more).
export const barWeight = (b) => (b.rest ? 2.5 : b.notes.reduce((s, n) => s + 0.9 + Math.sqrt(Math.abs(n.d)) * 0.55, 0.6));

// Note geometry: x of the head's centre, staff top Y, spacing sp.
const yOf = (Y, sp, p) => Y + 4 * sp - (p * sp) / 2;

function head(x, cx, cy, sp, filled, whole) {
  x.save(); x.translate(cx, cy); x.rotate(whole ? 0 : -0.35);
  const rx = sp * (whole ? 0.78 : 0.62), ry = sp * 0.44;
  x.beginPath(); x.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  if (filled) x.fill();
  else {
    // a hollow head: the outer oval minus a thinner inner one turned the other way
    x.beginPath(); x.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    x.ellipse(0, 0, rx * (whole ? 0.45 : 0.72), ry * (whole ? 0.66 : 0.48), whole ? 0.9 : 0.55, 0, Math.PI * 2, true);
    x.fill('evenodd');
  }
  x.restore();
}
function ledgers(x, cx, Y, sp, p, ink) {
  x.fillStyle = ink;
  for (let q = -2; q >= p; q -= 2) x.fillRect(cx - sp * 0.95, yOf(Y, sp, q) - sp * 0.06, sp * 1.9, sp * 0.12);
  for (let q = 10; q <= p; q += 2) x.fillRect(cx - sp * 0.95, yOf(Y, sp, q) - sp * 0.06, sp * 1.9, sp * 0.12);
}
function glyph(x, g, gx, gy, size, ink) { font(x, { family: SYM, size }); x.fillStyle = ink; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.fillText(g, gx, gy); }

// One staff line of music from X to X + w, top line at Y. Draws staff lines, clef, key and
// time signatures (if `first`), bars, bar lines and bar numbers. Returns the x of each bar line.
export function staff(x, R, X, Y, w, bars, o = {}) {
  const sp = o.sp || 1.75, ink = o.ink || '#111', clef = o.clef || 'treble', lw = sp * 0.07;
  x.fillStyle = ink; x.strokeStyle = ink;
  for (let l = 0; l < 5; l++) x.fillRect(X, Y + l * sp - lw / 2, w, lw);
  let cx = X + sp * 0.6;
  // clef (the font's clefs sit on their reference line: G on line 2, F on line 4, C on line 3)
  const clefY = clef === 'treble' ? yOf(Y, sp, 2) : clef === 'bass' ? yOf(Y, sp, 6) : yOf(Y, sp, 4);
  glyph(x, G[clef], cx, clefY, sp * 4, ink);
  cx += sp * 3.4;
  const key = o.key || 0;   // number of flats (< 0) or sharps (> 0)
  const kp = key > 0 ? [8, 5, 9, 6, 3, 7, 4] : [4, 7, 3, 6, 2, 5, 1];
  for (let k = 0; k < Math.abs(key); k++) { glyph(x, key > 0 ? G.sharp : G.flat, cx, yOf(Y, sp, kp[k] + (clef === 'bass' ? -2 : 0)) + sp * 0.35, sp * 2.6, ink); cx += sp * 0.95; }
  if (o.first && o.time) {
    font(x, { family: 'Bodoni Moda', size: sp * 2.6, weight: 800 });
    x.textAlign = 'center';
    x.fillText(String(o.time[0]), cx + sp * 0.8, Y + sp * 1.85); x.fillText(String(o.time[1]), cx + sp * 0.8, Y + sp * 3.85);
    x.textAlign = 'left';
    cx += sp * 2.4;
  }
  cx += sp * 0.6;
  // in a score every staff of a system starts its bars at the same x and shares bar widths, so
  // bar lines line up down the page (o.barStart, o.widths); a part spaces each line by itself
  if (o.barStart != null) cx = Math.max(cx, X + o.barStart);
  // bars share the rest of the width, each in proportion to how busy it is
  const weight = o.widths || bars.map(barWeight);
  const tot = weight.reduce((a, b) => a + b, 0), avail = X + w - cx;
  const lines = [];
  bars.forEach((b, bi) => {
    const bw = (avail * weight[bi]) / tot, bx0 = cx;
    if (b.rest) {
      glyph(x, G.rest1, bx0 + bw / 2 - sp * 0.6, yOf(Y, sp, 6) + sp * 0.5, sp * 3, ink);
      if (b.count > 1) { font(x, { family: 'Bodoni Moda', size: sp * 2.4, weight: 800 }); x.textAlign = 'center'; x.fillText(String(b.count), bx0 + bw / 2, Y - sp * 0.9); x.textAlign = 'left'; }
    } else drawBar(x, R, bx0 + sp * 0.9, Y, bw - sp * 1.3, b, sp, ink, o);
    cx += bw;
    const last = bi === bars.length - 1;
    if (last && o.end) { x.fillRect(cx - sp * 0.55, Y, sp * 0.4, sp * 4); x.fillRect(cx - sp * 0.95, Y, lw * 1.6, sp * 4); }
    else x.fillRect(cx - lw * 0.8, Y, lw * 1.6, sp * 4);
    lines.push(cx);
  });
  if (o.number) { font(x, { family: 'Bodoni Moda', size: sp * 1.35, style: 'italic' }); x.fillText(String(o.number), X + sp * 0.2, Y - sp * 1.1); }
  return lines;
}

function drawBar(x, R, X, Y, w, bar, sp, ink, o) {
  const notes = bar.notes, total = notes.reduce((s, n) => s + 0.9 + Math.sqrt(Math.abs(n.d)) * 0.55, 0);
  let cx = X;
  const placed = [];
  for (const n of notes) {
    const nw = (w * (0.9 + Math.sqrt(Math.abs(n.d)) * 0.55)) / total, hx = cx + sp * 0.8;
    if (n.d < 0) {
      const d = -n.d, g = d >= 8 ? G.rest1 : d >= 4 ? G.rest2 : d >= 2 ? G.rest4 : d >= 1 ? G.rest8 : G.rest16;
      glyph(x, g, hx - sp * 0.5, yOf(Y, sp, d >= 4 ? 6 : 4) + (d >= 4 ? sp * 0.5 : sp * 0.2), sp * 3, ink);
    } else {
      const cy = yOf(Y, sp, n.p);
      if (n.acc) glyph(x, G[n.acc], hx - sp * 1.9, cy + sp * 0.75, sp * 2.6, ink);
      x.fillStyle = ink;
      head(x, hx, cy, sp, n.d < 4, n.d >= 8);
      ledgers(x, hx, Y, sp, n.p, ink);
      if (n.dot) { x.beginPath(); x.arc(hx + sp * 1.0, cy - (n.p % 2 === 0 ? sp * 0.25 : 0), sp * 0.16, 0, Math.PI * 2); x.fill(); }
      placed.push({ ...n, x: hx, y: cy });
    }
    cx += nw;
  }
  // stems, beams and flags. Eighths and sixteenths are beamed per half bar.
  const up = (n) => n.p < 4;
  let group = [], acc = 0;
  const flush = () => {
    if (!group.length) return;
    if (group.length === 1) {
      const n = group[0], u = up(n), sx = n.x + (u ? sp * 0.58 : -sp * 0.58);
      const ey = n.y + (u ? -3.5 : 3.5) * sp;
      x.fillRect(sx - sp * 0.06, Math.min(n.y, ey), sp * 0.12, Math.abs(ey - n.y));
      if (n.d < 2) {
        // a flag (drawn as a curved wedge: steadier than the font's at small sizes)
        const s = u ? 1 : -1;
        for (let f = 0; f < (n.d < 1 ? 2 : 1); f++) {
          const fy = ey + s * f * sp * 0.8;
          x.beginPath(); x.moveTo(sx, fy); x.bezierCurveTo(sx + sp * 0.2, fy + s * sp * 1.0, sx + sp * 1.4, fy + s * sp * 1.4, sx + sp * 0.9, fy + s * sp * 2.6);
          x.bezierCurveTo(sx + sp * 1.0, fy + s * sp * 1.7, sx + sp * 0.5, fy + s * sp * 1.4, sx, fy + s * sp * 1.1); x.fill();
        }
      }
    } else {
      const avg = group.reduce((s, n) => s + n.p, 0) / group.length, u = avg < 4;
      const a = group[0], b = group[group.length - 1];
      const slope = clamp((b.y - a.y) / Math.max(1, b.x - a.x), -0.25, 0.25) * 0.6;
      const xs = (n) => n.x + (u ? sp * 0.58 : -sp * 0.58);
      // beam far enough from every head
      let base = u ? Infinity : -Infinity;
      for (const n of group) { const lineY = n.y + (u ? -3.3 : 3.3) * sp - slope * (xs(n) - xs(a)); base = u ? Math.min(base, lineY) : Math.max(base, lineY); }
      const by = (n) => base + slope * (xs(n) - xs(a));
      for (const n of group) x.fillRect(xs(n) - sp * 0.06, Math.min(n.y, by(n)), sp * 0.12, Math.abs(by(n) - n.y));
      const beam = (n0, n1, off) => {
        const t = sp * 0.48, s = u ? 1 : -1;
        x.beginPath(); x.moveTo(xs(n0) - sp * 0.06, by(n0) + s * off); x.lineTo(xs(n1) + sp * 0.06, by(n1) + s * off);
        x.lineTo(xs(n1) + sp * 0.06, by(n1) + s * (off + t)); x.lineTo(xs(n0) - sp * 0.06, by(n0) + s * (off + t)); x.closePath(); x.fill();
      };
      beam(a, b, 0);
      for (let i = 0; i < group.length; i++) if (group[i].d < 1) {
        const n = group[i], m = group[i + 1] && group[i + 1].d < 1 ? group[i + 1] : null;
        if (m) beam(n, m, sp * 0.75); else if (!(i > 0 && group[i - 1].d < 1)) beam(n, { ...n, x: n.x + (i ? -sp * 1.1 : sp * 1.1) }, sp * 0.75);
      }
    }
    group = [];
  };
  for (const n of placed) {
    if (n.d < 2) { group.push(n); acc += n.d; if (acc >= 4) { flush(); acc = 0; } }
    else { flush(); acc = 0; group.push(n); flush(); }
  }
  flush();
  // a slur over a run, articulation, now and then a dynamic under the staff
  if (placed.length > 2 && R() < (o.slurs ?? 0.5)) {
    const a = placed[0], b = placed[placed.length - 1], u = (a.p + b.p) / 2 >= 4;
    const yA = a.y + (u ? -sp * 1.3 : sp * 1.3), yB = b.y + (u ? -sp * 1.3 : sp * 1.3), lift = (u ? -1 : 1) * sp * 1.6;
    x.beginPath(); x.moveTo(a.x, yA); x.bezierCurveTo(a.x + (b.x - a.x) * 0.3, yA + lift, a.x + (b.x - a.x) * 0.7, yB + lift, b.x, yB);
    x.bezierCurveTo(a.x + (b.x - a.x) * 0.7, yB + lift * 0.8, a.x + (b.x - a.x) * 0.3, yA + lift * 0.8, a.x, yA); x.fill();
  }
  if (R() < (o.dynamics ?? 0.18)) {
    const d = pick(R, ['p', 'pp', 'mf', 'f', 'mp', 'sf']);
    const g = [...d].map((c) => G[c]).join('');
    glyph(x, g, X, Y + sp * 7.2, sp * 2.6, ink);
  } else if (R() < (o.hairpins ?? 0.12)) {
    const y0 = Y + sp * 6.4, open = R() < 0.5, x0 = X + sp, x1 = X + w * 0.8;
    x.strokeStyle = ink; x.lineWidth = sp * 0.08; x.beginPath();
    if (open) { x.moveTo(x1, y0 - sp * 0.6); x.lineTo(x0, y0); x.lineTo(x1, y0 + sp * 0.6); } else { x.moveTo(x0, y0 - sp * 0.6); x.lineTo(x1, y0); x.lineTo(x0, y0 + sp * 0.6); }
    x.stroke();
  }
}

// A rehearsal mark: a boxed letter or number above the staff.
export function rehearsal(x, s, X, Y, sp, ink = '#111') {
  font(x, { family: 'Bodoni Moda', size: sp * 2.2, weight: 800 });
  const w = width(x, s) + sp * 0.9;
  x.strokeStyle = ink; x.lineWidth = sp * 0.12; x.strokeRect(X, Y - sp * 2.2, w, sp * 2.8);
  x.fillStyle = ink; x.fillText(s, X + sp * 0.45, Y - sp * 0.05);
}
// A tempo or expression marking in bold or italic serif.
export function marking(x, s, X, Y, sp, { italic = false, ink = '#111', size = 2.3 } = {}) {
  text(x, s, X, Y, { family: 'Bodoni Moda', size: sp * size, weight: italic ? 400 : 700, style: italic ? 'italic' : 'normal', color: ink });
}
export const SYMBOLS = G;
export { yOf };
export function fermata(x, X, Y, sp, ink = '#111') { glyph(x, G.fermata, X - sp, Y, sp * 3, ink); }

// A brace (piano) or a bracket (a section of the orchestra) joining staves from y0 to y1.
export function bracket(x, X, y0, y1, sp, ink = '#111') {
  x.fillStyle = ink; x.fillRect(X - sp * 0.9, y0 - sp * 0.3, sp * 0.45, y1 - y0 + sp * 0.6);
  for (const [yy, s] of [[y0 - sp * 0.3, -1], [y1 + sp * 0.3, 1]]) {
    x.beginPath(); x.moveTo(X - sp * 0.9, yy); x.quadraticCurveTo(X + sp * 0.4, yy + s * sp * 0.1, X + sp * 0.9, yy + s * sp * 0.9);
    x.quadraticCurveTo(X + sp * 0.2, yy + s * sp * 0.1, X - sp * 0.45, yy - s * sp * 0.05); x.closePath(); x.fill();
  }
}

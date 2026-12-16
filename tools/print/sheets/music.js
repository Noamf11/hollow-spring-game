// Music on the stands: orchestral parts from the music library (engraved by the Kursaal's
// invented publisher, with the players' pencil marks), a part folder, and the conductor's score
// lying open at bar 147 of "III. Les Bassins", where the music stopped.
import { text, rule, frame, hand, handLine, handCircle, rng } from '../lib/core.js';
import { compose, staff, rehearsal, marking, fermata, bracket, barWeight } from '../lib/music.js';
import { COMPOSERS, HALL } from './story.js';

const ENGR = '#16130f';
const PENCIL = 'rgba(72,72,80,0.78)', BLUE = 'rgba(40,60,150,0.8)', RED = 'rgba(175,40,35,0.85)';
const PUBLISHER = 'Éditions Merlerond, Paris';

// Pencil marks players add: up-bow and down-bow signs, fingerings, breath marks, a pair of
// spectacles where they must watch the conductor, circled dynamics.
function downBow(x, X, Y, s, R) { handLine(x, [[X, Y + s], [X, Y], [X + s * 1.2, Y], [X + s * 1.2, Y + s]], R, { color: PENCIL, lw: 0.28, wobble: 0.08 }); }
function upBow(x, X, Y, s, R) { handLine(x, [[X, Y], [X + s * 0.55, Y + s * 1.2], [X + s * 1.1, Y]], R, { color: PENCIL, lw: 0.28, wobble: 0.08 }); }
function glasses(x, X, Y, R) {
  handCircle(x, X, Y, 1.6, 1.3, R, { color: PENCIL, lw: 0.3 }); handCircle(x, X + 4.2, Y, 1.6, 1.3, R, { color: PENCIL, lw: 0.3 });
  handLine(x, [[X + 1.5, Y - 0.3], [X + 2.7, Y - 0.3]], R, { color: PENCIL, lw: 0.3 });
}

// A tempo marking; '♩' in it is drawn as a small quarter note (the serif font has no such sign).
function metronome(x, s, X, Y, sp) {
  const [a, b] = s.split('♩');
  marking(x, a, X, Y, sp, { ink: ENGR });
  if (b == null) return;
  x.font = `700 ${sp * 2.3}px "Bodoni Moda"`;
  let cx = X + x.measureText(a).width + sp * 0.9;
  x.save(); x.fillStyle = ENGR; x.translate(cx, Y - sp * 0.3); x.rotate(-0.35); x.beginPath(); x.ellipse(0, 0, sp * 0.5, sp * 0.36, 0, 0, Math.PI * 2); x.fill(); x.restore();
  x.fillStyle = ENGR; x.fillRect(cx + sp * 0.42, Y - sp * 2.5, sp * 0.1, sp * 2.2);
  marking(x, b, cx + sp * 0.9, Y, sp, { ink: ENGR });
}

// One orchestral part page. lines: how many staves; firstBar: the bar number the page starts
// at; marks(x, R, lineInfo) adds what the player pencilled in.
function part({ instrument, work, by, mvt, tempo, clef = 'treble', key = -1, pace = 'mid', range, page, firstBar = 1, lines = 11, rests = [], pencil, plateNo }) {
  return (S, R) => {
    const { w, h } = S, x = S.x, sp = 1.75, X0 = 16, X1 = w - 14;
    // header
    text(x, instrument, X0, 16, { family: 'Bodoni Moda', weight: 700, size: 5.4, color: ENGR });
    text(x, String(page), X1, 14, { family: 'Bodoni Moda', size: 4, align: 'right', color: ENGR });
    if (mvt) {
      text(x, work, w / 2, 16, { family: 'Bodoni Moda', size: 4, align: 'center', color: ENGR, style: 'italic' });
      text(x, mvt, w / 2, 26, { family: 'Bodoni Moda', weight: 800, size: 5.6, align: 'center', color: ENGR });
      text(x, COMPOSERS[by].name, X1, 22, { family: 'Bodoni Moda', size: 3.4, align: 'right', color: ENGR, caps: true });
    }
    let bar = firstBar, Y = mvt ? 44 : 30;
    const gap = (h - Y - 26) / lines, info = [];
    for (let l = 0; l < lines; l++) {
      // a line of 3 to 6 bars; some lines are long rests (counted bars) where the part is silent
      const rest = rests.find((r) => r.line === l);
      const bars = rest ? [{ rest: true, count: rest.count }, ...compose(R, 2, { pace, range })] : compose(R, 3 + Math.floor(R() * 3.2), { pace, range, tacet: 0.04 });
      const lx = staff(x, R, X0, Y, X1 - X0, bars, { sp, clef, key, time: [3, 4], first: l === 0, number: l ? bar : null, ink: ENGR, end: l === lines - 1 && !!mvt, slurs: 0.55, dynamics: 0.2 });
      if (l === 0 && tempo) metronome(x, tempo, X0 + sp * 6, Y - sp * (rest ? 5 : 2.6), sp);
      if (l === 3 || l === 7) rehearsal(x, String.fromCharCode(65 + (firstBar > 100 ? 8 : 0) + (l === 3 ? 0 : 1) + Math.floor(page / 2)), lx[0] - sp * 1.2, Y - sp * 1.3, sp, ENGR);
      info.push({ Y, lx, bar, n: bars.length });
      bar += bars.reduce((s, b) => s + (b.count || 1), 0);
      Y += gap;
    }
    // footer: the publisher's line and the plate number engraved on every page
    text(x, PUBLISHER, X0, h - 10, { family: 'Bodoni Moda', size: 2.6, color: ENGR });
    text(x, 'E. M. ' + plateNo, w / 2, h - 10, { family: 'Bodoni Moda', size: 2.8, align: 'center', color: ENGR });
    text(x, 'Tous droits réservés', X1, h - 10, { family: 'Bodoni Moda', size: 2.6, align: 'right', color: ENGR, style: 'italic' });
    if (pencil) pencil(x, R, info, S);
  };
}

const marksViolin = (x, R, info, S) => {
  // bowings in the first lines, a fingering, glasses before a tricky entry, a breath of a joke
  for (let l = 0; l < 3; l++) { const L = info[l]; for (let k = 0; k < L.lx.length - 1; k += 2) (k % 4 ? upBow : downBow)(x, L.lx[k] + 3, L.Y - 7.2, 1.6, R); }
  for (const [l, d] of [[2, '4'], [4, '2'], [5, '3'], [8, '1']]) hand(x, d, info[l].lx[1] + 6, info[l].Y - 4.5, R, { family: 'Reenie Beanie', size: 4.8, color: PENCIL });
  glasses(x, info[6].lx[0] - 3, info[6].Y - 6.8, R);
  handCircle(x, info[3].lx[1] + 4, info[3].Y + 12.6, 4.5, 2.6, R, { color: PENCIL, lw: 0.3 });
  hand(x, 'ne pas presser !', info[9].lx[0] + 4, info[9].Y - 4.5, R, { family: 'Reenie Beanie', size: 5.6, color: PENCIL });
  hand(x, 'div.', info[5].lx[2] + 2, info[5].Y - 5, R, { family: 'Reenie Beanie', size: 5, color: PENCIL });
  // bar 147, where it stopped: someone ringed it in red afterwards
  const L = info.find((l) => l.bar <= 147 && 147 < l.bar + l.n);
  if (L) {
    const k = 147 - L.bar, a = k ? L.lx[k - 1] : L.lx[0] - 18, b = L.lx[k];
    handCircle(x, (a + b) / 2, L.Y + 3.5, (b - a) / 2 + 2, 7, R, { color: RED, lw: 0.45 });
    hand(x, '147', b - 4, L.Y - 7, R, { family: 'Caveat', size: 4.5, color: RED });
  }
};
const marksCello = (x, R, info) => {
  // the soloist's own copy: fingerings over every run, a breath mark, her blue pencil
  for (let l = 0; l < info.length; l++) {
    const L = info[l];
    for (let k = 0; k < L.lx.length - 1; k++) if (R() < 0.6) hand(x, String(1 + Math.floor(R() * 4)), L.lx[k] + 2 + R() * 10, L.Y - 3.8, R, { family: 'Reenie Beanie', size: 4.6, color: BLUE });
    if (l % 3 === 1) handLine(x, [[L.lx[1] - 1.5, L.Y - 4.5], [L.lx[1] - 0.6, L.Y - 2.8]], R, { color: BLUE, lw: 0.35 });
  }
  hand(x, 'respirer – chanter', info[2].lx[0] + 5, info[2].Y + 13.5, R, { family: 'Caveat', size: 5, color: BLUE });
  hand(x, 'I.V.', 190, 20, R, { family: 'Caveat', size: 6, color: BLUE, weight: 700 });
  glasses(x, info[7].lx[0] - 4, info[7].Y - 7, R);
};
const marksOboe = (x, R, info) => {
  hand(x, 'solo ! (avec la flûte)', info[1].lx[0] + 4, info[1].Y - 5, R, { family: 'Reenie Beanie', size: 5.6, color: PENCIL });
  handLine(x, [[info[4].lx[1] - 1, info[4].Y - 4.5], [info[4].lx[1], info[4].Y - 2.5]], R, { color: PENCIL, lw: 0.4 });
  handLine(x, [[info[6].lx[2] - 1, info[6].Y - 4.5], [info[6].lx[2], info[6].Y - 2.5]], R, { color: PENCIL, lw: 0.4 });
  hand(x, 'anche n° 3', 150, 19, R, { family: 'Kalam', size: 4, color: PENCIL });
  glasses(x, info[3].lx[0] - 2, info[3].Y - 7, R);
};

// The folder each part lived in: grey-blue card, a printed label filled in by hand, the
// library's stamp and number.
function folder(S, R) {
  const { w, h } = S, x = S.x;
  x.fillStyle = '#7d8c95'; x.fillRect(0, 0, w, h);
  // a cloth spine down the left
  x.fillStyle = '#3e3a36'; x.fillRect(0, 0, 18, h);
  for (let i = 0; i < 600; i++) { x.fillStyle = `rgba(255,255,255,${R() * 0.04})`; x.fillRect(R() * 18, R() * h, 0.3, 4 + R() * 10); }
  // the pasted label
  const lx = 48, ly = 50, lw = w - 96, lh = 76;
  x.fillStyle = '#efe6cf'; x.fillRect(lx, ly, lw, lh);
  frame(x, lx + 2.5, ly + 2.5, lx + lw - 2.5, ly + lh - 2.5, 0.5, '#2c3e5e'); frame(x, lx + 3.6, ly + 3.6, lx + lw - 3.6, ly + lh - 3.6, 0.2, '#2c3e5e');
  text(x, 'BIBLIOTHÈQUE DE L’ORCHESTRE', lx + lw / 2, ly + 12, { family: 'Josefin Sans', weight: 700, size: 3.6, spacing: 0.5, align: 'center', color: '#2c3e5e' });
  text(x, HALL, lx + lw / 2, ly + 17.5, { family: 'Fraunces', style: 'italic', size: 3.4, align: 'center', color: '#2c3e5e' });
  const field = (lab, y, val, o = {}) => {
    text(x, lab, lx + 8, y, { family: 'Josefin Sans', size: 3, color: '#2c3e5e' });
    x.setLineDash([0.5, 0.7]); rule(x, lx + 26, y + 0.6, lx + lw - 8, 0.2, '#2c3e5e'); x.setLineDash([]);
    hand(x, val, lx + 28, y - 0.4, R, { family: 'Caveat', size: 6.2, color: 'rgba(20,20,30,0.85)', ...o });
  };
  field('Auteur', ly + 30, 'A. Brisemoure');
  field('Œuvre', ly + 42, 'Symphonie n° 3 « La Source »');
  field('Pupitre', ly + 54, 'Violons I  (8 ex.)');
  field('Cote', ly + 66, 'S. 214 – armoire 3');
  // the round library stamp, struck slightly crooked, in violet ink
  x.save(); x.translate(w - 64, h - 58); x.rotate(-0.25);
  x.strokeStyle = 'rgba(95,60,140,0.7)'; x.lineWidth = 0.8; x.beginPath(); x.arc(0, 0, 17, 0, Math.PI * 2); x.stroke(); x.lineWidth = 0.4; x.beginPath(); x.arc(0, 0, 12.5, 0, Math.PI * 2); x.stroke();
  x.fillStyle = 'rgba(95,60,140,0.7)'; x.font = '700 2.8px "Josefin Sans"'; x.textAlign = 'center';
  const s = 'KURSAAL • ORCHESTRE • AIGUECREUSE • ';
  [...s].forEach((c, i) => { x.save(); x.rotate((i / s.length) * Math.PI * 2); x.fillText(c, 0, -13.6); x.restore(); });
  x.font = '800 5px "Josefin Sans"'; x.fillText('214', 0, 2);
  x.restore();
  hand(x, 'NE PAS SORTIR DE LA SALLE', lx, h - 30, R, { family: 'Kalam', size: 5, color: 'rgba(160,30,30,0.85)', weight: 700, rot: -0.03 });
}

// ---------------------------------------------------------------- the conductor's score
// An open spread: two pages of full score, 14 staves, four bars a page. Bar 147 is on the right
// page; the conductor's blue pencil marked the horns there long before; someone else wrote the
// time it stopped.
const SCORE = [
  ['Fl.', 'treble', 'mid', 0.25], ['Hb.', 'treble', 'slow', 0.3], ['Cl. (Si♭)', 'treble', 'mid', 0.3], ['Bons', 'bass', 'slow', 0.35],
  ['Cors (Fa)', 'treble', 'slow', 0.25], ['Tromp.', 'treble', 'slow', 0.7], ['Trb.', 'bass', 'slow', 0.7], ['Timb.', 'bass', 'slow', 0.6],
  ['Harpe', 'treble', 'fast', 0.3],
  ['Vl. I', 'treble', 'mid', 0], ['Vl. II', 'treble', 'mid', 0], ['Altos', 'alto', 'mid', 0], ['Vc.', 'bass', 'slow', 0], ['Cb.', 'bass', 'slow', 0.1],
];
const GROUPS = [[0, 3], [4, 7], [8, 8], [9, 13]];

function scorePage(S, R, X, w, firstBar, pageNo) {
  const x = S.x, h = S.h, sp = 1.45, top = 40, pitch = (h - top - 34) / SCORE.length, X0 = X + 30, X1 = X + w - 14;
  const parts = SCORE.map(([, , pace, tacet]) => compose(R, 4, { pace, tacet, range: [-2, 10], rests: 0.1 }));
  // shared bar widths, from the busiest staff in each bar, so the bar lines line up
  const widths = [0, 1, 2, 3].map((b) => Math.max(...parts.map((p) => barWeight(p[b]))));
  let lx = [];
  SCORE.forEach(([name, clef], i) => {
    const Y = top + i * pitch;
    lx = staff(x, R, X0, Y, X1 - X0, parts[i], { sp, clef, key: -1, ink: ENGR, widths, barStart: sp * 9, number: i === 0 ? firstBar : null, slurs: 0.4, dynamics: 0.12 });
    text(x, name, X0 - 2.5, Y + sp * 2.6, { family: 'Bodoni Moda', style: 'italic', size: 3.1, align: 'right', color: ENGR });
  });
  // bar lines run through each group of instruments; brackets join the groups
  for (const [a, b] of GROUPS) {
    const y0 = top + a * pitch, y1 = top + b * pitch + sp * 4;
    x.fillStyle = ENGR;
    for (const bx of [X0, ...lx]) x.fillRect(bx - 0.1, y0, 0.2, y1 - y0);
    if (b > a) bracket(x, X0 - 1, y0, y1, sp, ENGR);
  }
  text(x, String(pageNo), pageNo % 2 ? X1 : X0, 18, { family: 'Bodoni Moda', size: 4, align: pageNo % 2 ? 'right' : 'left', color: ENGR });
  text(x, 'E. M. 3906', X + w / 2, h - 12, { family: 'Bodoni Moda', size: 2.8, align: 'center', color: ENGR });
  return { lx, top, pitch, sp, X0, X1 };
}

function score(S, R) {
  const { w, h } = S, x = S.x, half = w / 2;
  const L = scorePage(S, R, 0, half, 143, 52);
  marking(x, 'Adagio', L.X0 + 12, 30, 1.45, { ink: ENGR });
  marking(x, 'molto sostenuto', L.X0 + 32, 30, 1.45, { ink: ENGR, italic: true });
  const P = scorePage(S, rng(91), half, half, 147, 53);
  rehearsal(x, 'R', P.lx[0] - 6, P.top - 4, 1.45, ENGR);
  fermata(x, P.lx[2] - 6, P.top - 3, 1.45, ENGR);
  // the conductor's own pencil: horns in blue, a big crescendo in red, beat marks
  const yHorn = P.top + 4 * P.pitch, yStr = P.top + 9 * P.pitch;
  handCircle(x, P.X0 + (P.lx[0] - P.X0) / 2 + 6, yHorn + 3, (P.lx[0] - P.X0) / 2 + 2, 7, R, { color: BLUE, lw: 0.6 });
  hand(x, 'Cors : p !', P.X0 + 4, yHorn - 6.5, R, { family: 'Caveat', size: 7, color: BLUE, weight: 700 });
  handLine(x, [[P.lx[0] + 6, yStr - 9], [P.lx[2] - 4, yStr - 13], [P.lx[0] + 6, yStr - 17]], R, { color: RED, lw: 0.7 });
  for (let k = 0; k < 4; k++) hand(x, '/', L.X0 + 14 + k * 3.2, L.top - 6, R, { family: 'Caveat', size: 5, color: BLUE });
  hand(x, 'en 6', L.X0 + 30, L.top + 2 * L.pitch - 5, R, { family: 'Caveat', size: 6, color: BLUE });
  // a later hand: the time it stopped (pencil, written on the score as it lay open)
  hand(x, 'arrêt ici – 21 h 47', P.X0 + 6, h - 22, R, { family: 'Reenie Beanie', size: 8, color: PENCIL, rot: -0.05 });
  handLine(x, [[P.X0 + 20, h - 28], [P.X0 + 12, P.top + 14 * P.pitch]], R, { color: PENCIL, lw: 0.35 });
  // the gutter: the pages dip into the binding, darker towards it
  const g = x.createLinearGradient(half - 22, 0, half + 22, 0);
  g.addColorStop(0, 'rgba(60,45,30,0)'); g.addColorStop(0.45, 'rgba(60,45,30,0.22)'); g.addColorStop(0.5, 'rgba(40,30,20,0.42)'); g.addColorStop(0.55, 'rgba(60,45,30,0.22)'); g.addColorStop(1, 'rgba(60,45,30,0)');
  x.fillStyle = g; x.fillRect(half - 22, 0, 44, h);
}

const musicAge = (o = {}) => ({ paper: 'music', tone: 0.6, edgeTone: 0.8, fade: 0.05, foxing: 0.85, foxBias: 'edges', dirt: 0.25, cockle: 0.25, torn: 0.08, ...o });

export const MUSIC = [
  { name: 'music.violin1', kind: 'music', size: [240, 320], ppm: 2100, seed: 401, back: 'music',
    draw: part({ instrument: 'Violon I', work: 'Symphonie n° 3 « La Source »', by: 'brisemoure', mvt: 'III. Les Bassins', tempo: 'Adagio  (♩ = 52)', page: 17, firstBar: 110, plateNo: '3906', pencil: marksViolin, key: -1 }),
    age: musicAge({ corners: [{ c: 3, size: 14 }], rings: [{ x: 0.78, y: 0.1, r: 30, k: 0.25, arc: 0.55 }], tide: 0.18, tideK: 0.55 }) },
  { name: 'music.cello', kind: 'music', size: [240, 320], ppm: 2100, seed: 402, back: 'music',
    draw: part({ instrument: 'Violoncelle solo', work: 'Concerto en ré mineur', by: 'valombre', mvt: 'II. Barcarolle', tempo: 'Andante cantabile', page: 9, firstBar: 1, clef: 'bass', range: [-2, 12], pace: 'slow', plateNo: '2671', pencil: marksCello, key: -1 }),
    age: musicAge({ folds: [[0, 0.5, 1, 0.5, 1, 1.1]], crumple: 0.15 }) },
  { name: 'music.oboe', kind: 'music', size: [240, 320], ppm: 1900, seed: 403, back: 'music',
    draw: part({ instrument: 'Hautbois I', work: '« Les Eaux du Matin », ouverture', by: 'taulade', mvt: 'Ouverture', tempo: 'Allegretto', page: 1, firstBar: 1, pace: 'mid', plateNo: '118', pencil: marksOboe, key: 2, rests: [{ line: 0, count: 12 }, { line: 5, count: 8 }] }),
    age: musicAge({ tone: 0.9, edgeTone: 1.1, foxing: 1, tide: 0.35, tideK: 0.7, mould: 0.4, mouldBias: 'bottom' }) },
  { name: 'music.page', kind: 'music', size: [240, 320], ppm: 1700, seed: 404, back: 'music',
    draw: part({ instrument: 'Violon II', work: 'Symphonie n° 3', by: 'brisemoure', mvt: null, page: 18, firstBar: 131, plateNo: '3906', lines: 12 }),
    age: musicAge({ tide: 0.55, tideK: 0.9, crumple: 0.4, foxing: 1.1, torn: 0.3 }) },
  { name: 'music.folder', kind: 'folder', size: [250, 330], ppm: 1300, seed: 405, back: 'card', draw: folder,
    age: { paper: 'card', tone: 0.3, edgeTone: 0.9, fade: 0.2, dirt: 0.6, wear: 0.45, foxing: 0.3, torn: 0.15, tide: 0.3, tideK: 0.6 } },
  { name: 'score.spread', kind: 'score', size: [560, 380], ppm: 2300, seed: 411, draw: score,
    age: musicAge({ folds: [[0.5, 0, 0.5, 1, -1, 9]], foldDirt: 0.05, foldCrack: 0, rings: [{ x: 0.12, y: 0.83, r: 38, k: 0.55, double: true }], tide: 0.22, tideK: 0.75, fadeDir: [0, -1], fade: 0.15, torn: 0.04 }) },
];

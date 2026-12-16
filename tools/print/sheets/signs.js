// Signs of the house: the enamel plates of the 1958 refit (white on blue, green for the exits),
// a few survivors of 1912 (gold on black glass, red on white), the oval door numbers, the little
// row letters on the seat ends, the box plates, and the letter board outside the hall with its
// set of white plastic letters for "CE SOIR".
import { text, fitText, frame, poly, font, width } from '../lib/core.js';

const BLUE = '#1f3c78', GREEN = '#1d6b45', WHITE = '#f4f1e8', RED = '#b3261e', GOLD = '#c9a24a', BLACK = '#121212';

// An arrow pointing right (dir 1) or left (-1), or up (dir 0), centred at (cx, cy), length L.
function arrow(x, cx, cy, L, dir, color) {
  x.save(); x.translate(cx, cy); if (dir === -1) x.scale(-1, 1); if (dir === 0) x.rotate(-Math.PI / 2);
  const t = L * 0.16;
  poly(x, [[-L / 2, -t / 2], [L / 2 - L * 0.32, -t / 2], [L / 2 - L * 0.32, -L * 0.3], [L / 2, 0], [L / 2 - L * 0.32, L * 0.3], [L / 2 - L * 0.32, t / 2], [-L / 2, t / 2]], color);
  x.restore();
}
function hanger(x, cx, cy, s, color) {
  x.strokeStyle = color; x.lineWidth = s * 0.07; x.lineJoin = 'round'; x.lineCap = 'round';
  x.beginPath(); x.moveTo(cx - s / 2, cy + s * 0.3); x.lineTo(cx, cy - s * 0.05); x.lineTo(cx + s / 2, cy + s * 0.3); x.closePath(); x.stroke();
  x.beginPath(); x.moveTo(cx, cy - s * 0.05); x.lineTo(cx, cy - s * 0.18); x.arc(cx + s * 0.08, cy - s * 0.26, s * 0.1, Math.PI * 0.6, Math.PI * 2.1); x.stroke();
}
function hand1912(x, cx, cy, s, color) {
  // the printer's pointing hand (a manicule), drawn in a few strokes
  x.fillStyle = color;
  x.beginPath(); x.ellipse(cx - s * 0.25, cy, s * 0.28, s * 0.2, 0, 0, Math.PI * 2); x.fill();
  x.fillRect(cx - s * 0.05, cy - s * 0.18, s * 0.6, s * 0.1);
  for (let i = 0; i < 3; i++) { x.beginPath(); x.ellipse(cx + s * 0.06, cy - s * 0.02 + i * s * 0.08, s * 0.13, s * 0.045, 0, 0, Math.PI * 2); x.fill(); }
  x.fillRect(cx - s * 0.62, cy - s * 0.12, s * 0.16, s * 0.26);
  x.fillStyle = color; x.fillRect(cx - s * 0.8, cy - s * 0.15, s * 0.14, s * 0.32);
}

// A 1958 enamel plate: a coloured ground, a fine white line inset from the edge, white letters.
function enamel({ ground = BLUE, ink = WHITE, word, sub, pict, family = 'Josefin Sans', weight = 700, spacing = 2 }) {
  return (S) => {
    const { w, h } = S, x = S.x;
    x.fillStyle = ground; x.fillRect(0, 0, w, h);
    frame(x, 7, 7, w - 7, h - 7, 1.4, ink);
    let left = 18, right = w - 18;
    if (pict) { pict(x, w, h, ink); if (pict.side === 'left') left += h * pict.room; else right -= h * pict.room; }
    fitText(x, word, left, h / 2 + (sub ? h * 0.06 : h * 0.17), right - left, { family, weight, spacing, color: ink, maxSize: h * (sub ? 0.4 : 0.48) });
    if (sub) text(x, sub, (left + right) / 2, h - 17, { family, weight: 500, size: h * 0.12, spacing: 1, align: 'center', color: ink });
  };
}
// each picture says which side it is on and how much of the width (in plate heights) it takes
const right = (L = 0.6) => { const f = (x, w, h, ink) => arrow(x, w - h * 0.55, h / 2, h * L, 1, ink); f.side = 'right'; f.room = 0.65 + L / 2; return f; };
const leftArrow = (L = 0.6) => { const f = (x, w, h, ink) => arrow(x, h * 0.55, h / 2, h * L, -1, ink); f.side = 'left'; f.room = 0.65 + L / 2; return f; };
const upArrow = () => { const f = (x, w, h, ink) => arrow(x, w - h * 0.55, h / 2, h * 0.62, 0, ink); f.side = 'right'; f.room = 0.75; return f; };
const coat = () => { const f = (x, w, h, ink) => hanger(x, h * 0.6, h / 2 + h * 0.05, h * 0.58, ink); f.side = 'left'; f.room = 0.85; return f; };

// 1912: gilded letters on black, a double line border, the pointing hand
function bar1912(S) {
  const { w, h } = S, x = S.x;
  x.fillStyle = BLACK; x.fillRect(0, 0, w, h);
  frame(x, 6, 6, w - 6, h - 6, 1.2, GOLD); frame(x, 9, 9, w - 9, h - 9, 0.4, GOLD);
  text(x, 'Bar  –  Foyer', w / 2 + 14, h / 2 + 9, { family: 'Cinzel', weight: 700, size: 30, spacing: 1.5, align: 'center', color: GOLD });
  hand1912(x, 40, h / 2, 34, GOLD);
}
function fumer(S) {
  const { w, h } = S, x = S.x;
  x.fillStyle = WHITE; x.fillRect(0, 0, w, h);
  frame(x, 5, 5, w - 5, h - 5, 2.4, RED); frame(x, 9, 9, w - 9, h - 9, 0.6, RED);
  fitText(x, 'DÉFENSE DE FUMER', 18, h / 2 + 4, w - 36, { family: 'Josefin Sans', weight: 700, spacing: 1.2, color: RED });
  text(x, 'dans la salle et les couloirs', w / 2, h / 2 + 18, { family: 'PT Serif', style: 'italic', size: 9, align: 'center', color: RED });
  text(x, 'Arrêté municipal du 4 mai 1912', w / 2, h - 15, { family: 'PT Serif', size: 5.5, align: 'center', color: RED });
}
function artistes(S) {
  const { w, h } = S, x = S.x;
  x.fillStyle = '#2b2b2b'; x.fillRect(0, 0, w, h);
  frame(x, 7, 7, w - 7, h - 7, 1.2, WHITE);
  fitText(x, 'ENTRÉE DES ARTISTES', 18, h * 0.52, w - 36, { family: 'Josefin Sans', weight: 700, spacing: 1.5, color: WHITE });
  text(x, 'Personnel et musiciens seulement', w / 2, h - 16, { family: 'Josefin Sans', weight: 500, size: 8, align: 'center', color: '#e0b84a' });
}

// The oval door plates: a number in a ring, white enamel, blue.
const doorPlate = (n) => (S) => {
  const { w, h } = S, x = S.x;
  x.fillStyle = WHITE; x.fillRect(0, 0, w, h);
  x.strokeStyle = BLUE; x.lineWidth = 2.6; x.beginPath(); x.ellipse(w / 2, h / 2, w / 2 - 6, h / 2 - 6, 0, 0, Math.PI * 2); x.stroke();
  x.lineWidth = 0.8; x.beginPath(); x.ellipse(w / 2, h / 2, w / 2 - 9.5, h / 2 - 9.5, 0, 0, Math.PI * 2); x.stroke();
  text(x, String(n), w / 2, h / 2 + h * 0.2, { family: 'Bodoni Moda', weight: 800, size: h * 0.56, align: 'center', color: BLUE });
};
// Row letters on the seat ends: a small round plate, black letter on cream.
const rowPlate = (L) => (S) => {
  const { w, h } = S, x = S.x;
  x.fillStyle = '#efe7d2'; x.fillRect(0, 0, w, h);
  x.strokeStyle = BLACK; x.lineWidth = 1; x.beginPath(); x.arc(w / 2, h / 2, w / 2 - 3.5, 0, Math.PI * 2); x.stroke();
  text(x, L, w / 2, h / 2 + h * 0.19, { family: 'Josefin Sans', weight: 700, size: h * 0.52, align: 'center', color: BLACK });
};
// The box plates: gold letters on deep red, a gold rule, as on the box doors of 1912.
const boxPlate = (n) => (S) => {
  const { w, h } = S, x = S.x;
  x.fillStyle = '#5e1414'; x.fillRect(0, 0, w, h);
  frame(x, 4, 4, w - 4, h - 4, 0.9, GOLD);
  text(x, 'LOGE', w / 2 - 12, h / 2 + 7, { family: 'Cinzel', weight: 700, size: 20, spacing: 2, align: 'center', color: GOLD });
  text(x, String(n), w - 26, h / 2 + 10, { family: 'Cinzel', weight: 700, size: 30, align: 'center', color: GOLD });
  x.fillStyle = GOLD; x.fillRect(w - 44, 10, 0.6, h - 20);
};

// ---------------------------------------------------------------- the letter board
// The board: black ribbed felt in a frame with a painted header "Ce soir".
function board(S, R) {
  const { w, h } = S, x = S.x;
  x.fillStyle = '#4a3523'; x.fillRect(0, 0, w, h);                  // the oak frame
  for (let i = 0; i < 90; i++) { x.strokeStyle = `rgba(30,18,10,${0.2 + R() * 0.3})`; x.lineWidth = 0.3 + R() * 0.6; const y = R() * h; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(w * 0.3, y + R() * 4 - 2, w * 0.6, y + R() * 4 - 2, w, y + R() * 4 - 2); x.stroke(); }
  x.fillStyle = '#16120f'; x.fillRect(24, 96, w - 48, h - 120);      // felt
  for (let y = 96 + 6; y < h - 24; y += 6) {                          // the ribs the letters push into
    x.fillStyle = 'rgba(255,255,255,0.06)'; x.fillRect(24, y - 0.6, w - 48, 0.6);
    x.fillStyle = 'rgba(0,0,0,0.5)'; x.fillRect(24, y, w - 48, 0.9);
  }
  x.fillStyle = '#1b2b45'; x.fillRect(24, 14, w - 48, 72);           // header plate
  frame(x, 29, 19, w - 29, 81, 0.9, GOLD); frame(x, 31.5, 21.5, w - 31.5, 78.5, 0.3, GOLD);
  text(x, 'Ce soir', w / 2, 62, { family: 'Playfair Display', weight: 700, style: 'italic', size: 46, align: 'center', color: GOLD });
  text(x, '— au Kursaal —', w / 2, 74, { family: 'Playfair Display', style: 'italic', size: 8, align: 'center', color: GOLD });
}

// One plastic letter: white on black (the age step turns brightness into the cut-out).
const LETTER_FONT = { family: 'Oswald', weight: 500 }, LETTER_H = 50, LETTER_SIZE = 52;
const letterSize = (ch) => (m) => { font(m, { ...LETTER_FONT, size: LETTER_SIZE }); return [Math.max(10, width(m, ch) + 5), LETTER_H]; };
const letterDraw = (ch) => (S) => {
  const { w, h } = S, x = S.x;
  x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
  font(x, { ...LETTER_FONT, size: LETTER_SIZE });
  const capH = x.measureText('H').actualBoundingBoxAscent;
  text(x, ch, w / 2, h / 2 + capH / 2, { ...LETTER_FONT, size: LETTER_SIZE, align: 'center', color: '#fff' });
};
const LETTER_NAMES = { "'": 'apos', '-': 'dash', '.': 'dot', ':': 'colon', '/': 'slash', 'É': 'E-acute', '&': 'amp', ',': 'comma' };
const GLYPHS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', 'É', '-', '.', ':', '/', '&', "'", ','];

// enamel hardly fades; what 47 years do to it is grime, chips down to the iron and rust runs
const signAge = (o = {}) => ({ paper: 'enamel', tone: 0.6, edgeTone: 0.6, fade: 0.3, foxing: 0, dirt: 0.9, wear: 0.15, chips: 0.6, round: 6, rim: 0.4, relief: 0.6, lift: 0.92, ...o });
const screws = (a = 0.03, b = 0.5) => [[a, b, 1.6], [1 - a, b, 1.6]];

const SIGN = (name, size, draw, age, extra = {}) => ({ name, kind: 'sign', size, ppm: 1500, seed: name.length * 97 + size[0], draw, age, rough: 0.25, ...extra });

export const SIGNS = [
  SIGN('sign.parterre', [500, 130], enamel({ word: 'PARTERRE', pict: right() }), signAge({ pins: screws() })),
  SIGN('sign.balcon', [500, 130], enamel({ word: 'BALCON', pict: upArrow() }), signAge({ pins: screws(), chips: 0.7 })),
  SIGN('sign.vestiaire', [500, 130], enamel({ word: 'VESTIAIRE', pict: coat() }), signAge({ pins: screws(), chips: 0.35 })),
  SIGN('sign.sortie', [420, 150], enamel({ ground: GREEN, word: 'SORTIE', pict: right(0.62) }), signAge({ pins: screws(), chips: 0.45, fade: 0.4 })),
  SIGN('sign.sortie-left', [420, 150], enamel({ ground: GREEN, word: 'SORTIE', pict: leftArrow(0.62) }), signAge({ pins: screws(), chips: 0.8, tide: 0.3, tideK: 0.8 })),
  SIGN('sign.loges', [500, 130], enamel({ word: 'LOGES', sub: 'numéros 1 à 6', pict: right() }), signAge({ pins: screws() })),
  SIGN('sign.toilettes', [360, 110], enamel({ word: 'LAVABOS', pict: leftArrow() }), signAge({ pins: screws(), chips: 0.6 })),
  SIGN('sign.bar', [520, 120], bar1912, { paper: 'enamel', tone: 0.1, fade: 0.1, dirt: 0.5, wear: 0.35, round: 3, relief: 0.4, pins: [[0.02, 0.1, 1.4], [0.98, 0.1, 1.4], [0.02, 0.9, 1.4], [0.98, 0.9, 1.4]] }, { rough: 0.15 }),
  SIGN('sign.fumer', [400, 160], fumer, signAge({ chips: 0.9, round: 4, pins: [[0.025, 0.06, 1.5], [0.975, 0.06, 1.5], [0.025, 0.94, 1.5], [0.975, 0.94, 1.5]], tone: 0.6 })),
  SIGN('sign.artistes', [460, 120], artistes, signAge({ chips: 0.4, round: 3, pins: screws() })),
  ...[1, 2, 3, 4, 5, 6].map((n) => SIGN('door.' + n, [110, 76], doorPlate(n), signAge({ oval: true, round: 0, chips: 0.25 + (n % 3) * 0.2, rim: 0.6, pins: [[0.12, 0.5, 1], [0.88, 0.5, 1]] }), { kind: 'door', ppm: 2200 })),
  ...[...'ABCDEFGHIJKLMNOPQRSTUVWX'].map((L, i) => SIGN('row.' + L, [44, 44], rowPlate(L), signAge({ oval: true, round: 0, chips: 0.15 + (i % 5) * 0.1, rim: 0.5, dirt: 0.7, pins: [[0.5, 0.13, 0.7]] }), { kind: 'row', ppm: 2600 })),
  ...[1, 2, 3, 4, 5, 6].map((n) => SIGN('box.' + n, [150, 60], boxPlate(n), { paper: 'enamel', tone: 0.2, fade: 0.3, dirt: 0.6, wear: 0.4, round: 2, relief: 0.4 }, { kind: 'box', ppm: 2200, rough: 0.45 })),
  { name: 'board.ce-soir', kind: 'board', size: [700, 520], ppm: 900, seed: 611, draw: board, age: { paper: 'coated', tone: 0.2, edgeTone: 0.3, fade: 0.2, dirt: 0.7, wear: 0.2, foxing: 0, round: 3, relief: 0.5, tide: 0.15, tideK: 0.6 }, rough: 0.8 },
  ...GLYPHS.map((ch, i) => ({ name: 'letter.' + (LETTER_NAMES[ch] || ch), kind: 'letter', group: 'letter', size: letterSize(ch), ppm: 2600, seed: 700 + i, draw: letterDraw(ch),
    age: { paper: 'plastic', cutout: 'luma', bevel: 0.7, height: 0.8, tone: 0.5 + (i % 4) * 0.15, edgeTone: 0.3, fade: 0, dirt: 0.5, foxing: 0, relief: 0.7 }, rough: 0.4 })),
];

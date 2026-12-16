// The programme of the last night (cover, inside spread, back page of advertisements), the
// tickets for it, the cloakroom tickets, and the bar's price card.
import { plate, text, fitText, para, font, width, rule, frame, circle, pt, leaders, hand, handLine, handCircle, lerp } from '../lib/core.js';
import { HALL, TOWN, ORCH, PEOPLE, COMPOSERS, LAST_NIGHT, PLAYERS, SHOPS } from './story.js';

// The crest in one colour (a spring rising through a lyre), small.
function crest(x, cx, cy, s, ink) {
  x.save(); x.translate(cx, cy); x.scale(s / 100, s / 100);
  x.strokeStyle = ink; x.fillStyle = ink; x.lineWidth = 4.5; x.lineCap = 'round';
  for (const k of [-1, 1]) { x.beginPath(); x.moveTo(k * 12, 40); x.bezierCurveTo(k * 40, 30, k * 44, -10, k * 26, -30); x.bezierCurveTo(k * 18, -40, k * 30, -48, k * 36, -44); x.stroke(); }
  x.fillRect(-30, 36, 60, 6); x.fillRect(-26, -32, 52, 4.5);
  x.lineWidth = 1.4; for (let i = -2; i <= 2; i++) { x.beginPath(); x.moveTo(i * 6, -30); x.lineTo(i * 5, 38); x.stroke(); }
  x.lineWidth = 3.6; x.beginPath(); x.moveTo(0, 30); x.bezierCurveTo(0, -20, 2, -50, 0, -64); x.stroke();
  for (const k of [-1, 1]) { x.beginPath(); x.moveTo(0, -60); x.bezierCurveTo(k * 18, -76, k * 34, -62, k * 38, -40); x.stroke(); circle(x, k * 40, -32, 3, ink); circle(x, k * 42, -22, 2.2, ink); }
  x.restore();
}

// ---------------------------------------------------------------- the programme
function cover(S, R) {
  const { w, h } = S, brown = '#4b2e1e', gold = '#b8893a';
  plate(S, '#e3d3b0', (x) => x.fillRect(0, 0, w, h), { R, grain: 0.12 });     // the tinted card
  plate(S, gold, (x) => {
    frame(x, 8, 8, w - 8, h - 8, 0.9, gold); frame(x, 10, 10, w - 10, h - 10, 0.3, gold);
    crest(x, w / 2, 70, 62, gold);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; x.fillRect(w / 2 + Math.cos(a) * 40 - 0.4, 70 + Math.sin(a) * 40 - 0.4, 0.8, 0.8); }
  }, { R, speckle: 0.12, grain: 0.08 });
  plate(S, brown, (x) => {
    text(x, HALL.toUpperCase(), w / 2, 22, { family: 'Josefin Sans', weight: 700, size: 4.2, spacing: 1.2, align: 'center', color: brown });
    text(x, 'Saison 1978 – 1979', w / 2, 28, { family: 'Josefin Sans', size: 3.6, align: 'center', color: brown });
    text(x, 'Concert', w / 2, 132, { family: 'Fraunces', weight: 800, size: 16, align: 'center', color: brown });
    text(x, 'de Printemps', w / 2, 146, { family: 'Fraunces', weight: 800, style: 'italic', size: 13, align: 'center', color: brown });
    rule(x, w / 2 - 22, 153, w / 2 + 22, 0.4, brown);
    text(x, LAST_NIGHT.date, w / 2, 162, { family: 'Josefin Sans', weight: 600, size: 4.4, align: 'center', color: brown });
    text(x, LAST_NIGHT.time, w / 2, 168, { family: 'Josefin Sans', size: 4.2, align: 'center', color: brown });
    text(x, ORCH, w / 2, 182, { family: 'Fraunces', size: 4.2, align: 'center', color: brown });
    text(x, 'direction ' + PEOPLE.conductor, w / 2, 187.5, { family: 'Fraunces', style: 'italic', size: 3.8, align: 'center', color: brown });
    text(x, 'PROGRAMME – 3 F', w / 2, h - 14, { family: 'Josefin Sans', weight: 700, size: 3, spacing: 0.8, align: 'center', color: brown });
  }, { R, speckle: 0.05 });
  // the seat number someone pencilled on it
  hand(S.x, 'F 14', w - 34, h - 20, R, { family: 'Reenie Beanie', size: 7, color: 'rgba(70,70,80,0.75)', rot: -0.1 });
}

function inner(S, R) {
  const { w, h } = S, ink = '#24201c', half = w / 2;
  const x = S.x;
  // left page: the works
  text(x, 'PROGRAMME', half / 2, 22, { family: 'Josefin Sans', weight: 700, size: 5, spacing: 1.6, align: 'center', color: ink });
  rule(x, 20, 26, half - 20, 0.3, ink);
  let y = 40;
  for (const wk of LAST_NIGHT.works) {
    if (wk.interval) { text(x, 'ENTRACTE – vingt minutes', half / 2, y + 2, { family: 'Josefin Sans', weight: 600, size: 3.4, spacing: 0.8, align: 'center', color: ink }); text(x, 'le bar du foyer est ouvert', half / 2, y + 7, { family: 'Fraunces', style: 'italic', size: 3.2, align: 'center', color: ink }); y += 18; continue; }
    const c = COMPOSERS[wk.by];
    text(x, c.name, 20, y, { family: 'Fraunces', weight: 700, size: 4.6, color: ink });
    text(x, '(' + c.years + ')', half - 20, y, { family: 'Fraunces', size: 3.4, align: 'right', color: ink });
    y = para(x, wk.title + (wk.form ? ', ' + wk.form : ''), 20, y + 6, half - 40, { family: 'Fraunces', style: 'italic', size: 3.8, lead: 4.6, color: ink });
    for (const m of wk.mvts) { text(x, m, 26, y, { family: 'Fraunces', size: 3.3, color: ink }); y += 4.4; }
    if (wk.note) { text(x, wk.note, 20, y + 1, { family: 'Josefin Sans', size: 2.9, color: ink }); y += 5; }
    y += 9;
  }
  rule(x, 20, h - 34, half - 20, 0.3, ink);
  para(x, 'Le public est prié de ne pas applaudir entre les mouvements. Les retardataires ne seront placés qu’à l’entracte. Il est interdit de fumer dans la salle.', 20, h - 28, half - 40, { family: 'Fraunces', style: 'italic', size: 2.9, lead: 3.6, align: 'center', color: ink });
  text(x, '2', half / 2, h - 8, { family: 'Fraunces', size: 3, align: 'center', color: ink });
  // right page: the orchestra
  const X0 = half + 18, cw = (half - 36) / 2;
  text(x, ORCH.toUpperCase(), half + half / 2, 22, { family: 'Josefin Sans', weight: 700, size: 4.4, spacing: 1.2, align: 'center', color: ink });
  text(x, 'direction musicale : ' + PEOPLE.conductor + '  –  violon solo : ' + PEOPLE.leader, half + half / 2, 28, { family: 'Fraunces', style: 'italic', size: 3, align: 'center', color: ink });
  rule(x, X0, 32, w - 18, 0.3, ink);
  let col = 0; y = 40;
  for (const [sec, names] of Object.entries(PLAYERS)) {
    const need = 5 + names.length * 3.6;
    if (y + need > h - 46 && col === 0) { col = 1; y = 40; }
    const cx = X0 + col * (cw + 6);
    text(x, sec, cx, y, { family: 'Josefin Sans', weight: 700, size: 3, color: ink }); y += 4;
    for (const n of names) { text(x, n, cx + 2, y, { family: 'Fraunces', size: 3, color: ink }); y += 3.6; }
    y += 2.4;
  }
  rule(x, X0, h - 40, w - 18, 0.3, ink);
  para(x, 'Irène Vasseraud, née à Aiguecreuse, premier prix du Conservatoire à dix-neuf ans, joue un violoncelle de 1781. Elle créa au Kursaal la Sonate des Bassins en 1974.', X0, h - 33, w - 18 - X0, { family: 'Fraunces', size: 3, lead: 3.7, align: 'justify', color: ink });
  text(x, '3', half + half / 2, h - 8, { family: 'Fraunces', size: 3, align: 'center', color: ink });
  // the gutter: shadow of the fold, a staple
  const g = x.createLinearGradient(half - 6, 0, half + 6, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(90,70,50,0.18)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(half - 6, 0, 12, h);
  for (const sy of [h * 0.3, h * 0.7]) { x.fillStyle = 'rgba(120,120,125,0.9)'; x.fillRect(half - 0.35, sy - 6, 0.7, 12); }
  // someone ticked off the works as they went by, in pencil, and stopped
  handLine(x, [[14, 38], [15.5, 40.5], [18.5, 35]], R, { color: 'rgba(80,80,90,0.7)', lw: 0.35 });
  handLine(x, [[14, 72], [15.5, 74.5], [18.5, 69]], R, { color: 'rgba(80,80,90,0.7)', lw: 0.35 });
}

function back(S, R) {
  const { w, h } = S, ink = '#2a2420', x = S.x;
  const cell = (cx, cy, cw, ch, shop, k) => {
    frame(x, cx, cy, cx + cw, cy + ch, 0.3, ink);
    const fams = ['Playfair Display', 'Josefin Sans', 'Fraunces', 'Limelight', 'Archivo', 'Yeseva One'];
    text(x, shop.name, cx + cw / 2, cy + ch * 0.42, { family: fams[k % fams.length], weight: k % 2 ? 700 : 400, size: Math.min(6, (cw - 6) / shop.name.length * 1.9), align: 'center', color: ink });
    para(x, shop.line, cx + 3, cy + ch * 0.62, cw - 6, { family: 'Fraunces', style: 'italic', size: 2.8, lead: 3.4, align: 'center', color: ink });
    if (shop.tel) text(x, shop.tel, cx + cw / 2, cy + ch - 3, { family: 'Josefin Sans', size: 2.6, align: 'center', color: ink });
  };
  const top = 14, cw = (w - 30) / 2, ch = (h - 52) / 3;
  SHOPS.forEach((s, i) => cell(12 + (i % 2) * (cw + 6), top + Math.floor(i / 2) * (ch + 4), cw, ch, s, i));
  text(x, 'Prochain concert : samedi 21 avril, Requiem pour les Thermes', w / 2, h - 18, { family: 'Fraunces', style: 'italic', size: 3.2, align: 'center', color: ink });
  text(x, 'Imp. Vasselot & Fils – Aiguecreuse – 1979', w / 2, h - 9, { family: 'Josefin Sans', size: 2.3, align: 'center', color: ink });
}

// ---------------------------------------------------------------- tickets
// A ticket: a security pattern of fine waves in a tint, the stub on the left behind a row of
// perforations, a serial number in red. torn: the stub was torn off at the door.
function ticket(tint, place, rang, seat, price, serial) {
  return (S, R) => {
    const { w, h } = S, ink = '#1e1c1a';
    plate(S, tint, (x) => {
      x.lineWidth = 0.18; x.strokeStyle = tint;
      for (let i = 0; i < 46; i++) { x.beginPath(); for (let X = 0; X <= w; X += 1) x.lineTo(X, i * 1.5 + Math.sin(X / 5 + i * 0.5) * 1.6 + Math.sin(X / 17) * 1.2); x.stroke(); }
      x.globalAlpha = 0.6; x.fillRect(0, 0, w, 9); x.globalAlpha = 1;
    }, { R, grain: 0.06 });
    plate(S, ink, (x) => {
      const sx = 42;
      for (let y = 2; y < h; y += 2.2) circle(x, sx, y, 0.45, '#fff');   // (perforations: punched, see age)
      text(x, 'KURSAAL', 21, 16, { family: 'Josefin Sans', weight: 700, size: 4.4, spacing: 0.6, align: 'center', color: ink });
      text(x, place, 21, 28, { family: 'Josefin Sans', weight: 700, size: 4.6, align: 'center', color: ink });
      text(x, 'Rang ' + rang + '  Pl. ' + seat, 21, 36, { family: 'Josefin Sans', size: 3.6, align: 'center', color: ink });
      text(x, '23.III.79', 21, 46, { family: 'Josefin Sans', size: 3.4, align: 'center', color: ink });
      text(x, HALL.toUpperCase(), sx + 6, 14, { family: 'Josefin Sans', weight: 700, size: 4.4, spacing: 1, color: ink });
      text(x, 'Concert de Printemps', sx + 6, 24, { family: 'Fraunces', weight: 800, style: 'italic', size: 6.4, color: ink });
      text(x, LAST_NIGHT.date + ' à ' + LAST_NIGHT.time, sx + 6, 31, { family: 'Josefin Sans', size: 3.4, color: ink });
      text(x, place, sx + 6, 44, { family: 'Josefin Sans', weight: 700, size: 7.5, color: ink });
      text(x, 'RANG', w - 44, 38, { family: 'Josefin Sans', size: 2.6, color: ink }); text(x, rang, w - 44, 47, { family: 'Josefin Sans', weight: 700, size: 8, color: ink });
      text(x, 'PLACE', w - 24, 38, { family: 'Josefin Sans', size: 2.6, color: ink }); text(x, String(seat), w - 24, 47, { family: 'Josefin Sans', weight: 700, size: 8, color: ink });
      text(x, 'Prix ' + price + ' (taxes comprises) – ce billet doit être présenté à toute réquisition', sx + 6, h - 6, { family: 'Josefin Sans', size: 2.3, color: ink });
    }, { R, speckle: 0.06 });
    plate(S, '#c0281f', (x) => { text(x, 'N° ' + serial, w - 6, 10, { family: 'Courier Prime', weight: 700, size: 3.8, align: 'right', color: '#c0281f' }); text(x, serial, 21, h - 5, { family: 'Courier Prime', weight: 700, size: 3, align: 'center', color: '#c0281f' }); }, { R, shift: 0.6 });
  };
}

// A cloakroom ticket: a numbered card with a reinforced hole for the string.
function cloak(n) {
  return (S, R) => {
    const { w, h } = S, red = '#b8261e', ink = '#24201c';
    plate(S, ink, (x) => {
      text(x, 'VESTIAIRE', w / 2, 21, { family: 'Josefin Sans', weight: 700, size: 4, spacing: 1, align: 'center', color: ink });
      rule(x, 6, 24, w - 6, 0.3, ink);
      text(x, 'Kursaal', w / 2, h - 10, { family: 'Fraunces', style: 'italic', size: 3.6, align: 'center', color: ink });
      text(x, 'non responsable des objets de valeur', w / 2, h - 5, { family: 'Josefin Sans', size: 1.9, align: 'center', color: ink });
      circle(x, w / 2, 9, 3.4, null, ink, 0.5);
    }, { R, speckle: 0.1 });
    plate(S, red, (x) => fitText(x, String(n), 8, h * 0.68, w - 16, { family: 'Alfa Slab One', maxSize: 26, color: red, align: 'left' }), { R, speckle: 0.2, shift: 0.5 });
  };
}

// ---------------------------------------------------------------- the bar's price card
function menu(S, R) {
  const { w, h } = S, maroon = '#6b1f2a', ink = '#221c18', x = S.x;
  plate(S, maroon, (xx) => {
    frame(xx, 9, 9, w - 9, h - 9, 1.2, maroon); frame(xx, 12, 12, w - 12, h - 12, 0.3, maroon);
    text(xx, 'Buvette', w / 2, 42, { family: 'Limelight', size: 18, align: 'center', color: maroon });
    text(xx, 'DU KURSAAL', w / 2, 52, { family: 'Josefin Sans', weight: 700, size: 6, spacing: 2.5, align: 'center', color: maroon });
    for (let i = 0; i < 3; i++) circle(xx, w / 2 - 8 + i * 8, 60, 1, maroon);
  }, { R, speckle: 0.1 });
  const items = [
    ['Café express', '1,20', '2,50'], ['Café crème', '1,60', '3,20'], ['Chocolat chaud', '1,80', '3,50'], ['Thé de Ceylan', '1,50', '3,00'],
    ['Eau d’Aiguecreuse, la carafe', '0,50', '1,00'], ['Limonade', '1,20', '2,40'], ['Bière pression', '2,00', '4,00'], ['Kir au vin blanc', '2,50', '5,00'],
    ['Porto', '3,00', '6,00'], ['Coupe de champagne', '8,00', '15,00'], ['Sandwich jambon', '3,00', '6,00'], ['Bains-de-mousse Lamourette', '2,50', '5,00'],
  ];
  let y = 78;
  plate(S, ink, (xx) => {
    for (const [a, p0] of items) { leaders(xx, a, p0 + ' F', 22, y, w - 44, { family: 'Josefin Sans', size: 4.4, color: ink }); y += 11.5; }
    text(xx, 'Service compris 15 %', w / 2, h - 30, { family: 'Fraunces', style: 'italic', size: 3.6, align: 'center', color: ink });
    text(xx, 'Ouverte à l’entracte et après le spectacle', w / 2, h - 24, { family: 'Fraunces', style: 'italic', size: 3.6, align: 'center', color: ink });
  }, { R });
  // the 1958 prices were never reprinted: struck through and rewritten by hand, more than once
  y = 78;
  for (const [, p0, p1] of items) {
    const pw = 12;
    handLine(x, [[w - 22 - pw, y - 1.6], [w - 22, y - 1.2]], R, { color: 'rgba(30,40,110,0.85)', lw: 0.4, wobble: 0.15 });
    hand(x, p1, w - 21, y + 0.5, R, { family: 'Caveat', size: 5.2, color: 'rgba(30,40,110,0.85)', weight: 600 });
    y += 11.5;
  }
}

const cardAge = (o = {}) => ({ paper: 'card', tone: 0.45, edgeTone: 0.6, fade: 0.15, foxing: 0.5, dirt: 0.35, torn: 0.15, cockle: 0.12, ...o });
export const PROGRAMME = [
  { name: 'programme.cover', kind: 'programme', size: [148, 210], ppm: 2400, seed: 201, draw: cover, back: 'card', age: cardAge({ paper: 'card', folds: [], rings: [{ x: 0.62, y: 0.7, r: 29, k: 0.3, arc: 0.8 }], crumple: 0.15 }) },
  { name: 'programme.inner', kind: 'programme', size: [296, 210], ppm: 2400, seed: 202, draw: inner, back: 'card', age: cardAge({ paper: 'card', folds: [[0.5, 0, 0.5, 1, -1, 1.2]], foldDirt: 0.05, tide: 0.12, tideK: 0.4, crumple: 0.1 }) },
  { name: 'programme.back', kind: 'programme', size: [148, 210], ppm: 2200, seed: 203, draw: back, back: 'card', age: cardAge({ foxing: 0.8, wear: 0.2, dirt: 0.5 }) },
  { name: 'ticket.parterre', kind: 'ticket', size: [150, 60], ppm: 2600, seed: 211, draw: ticket('#e6a0a8', 'PARTERRE', 'F', 14, '25 F', '004317'), back: 'card', age: cardAge({ rips: [[0.29, -0.05, 0.29, 1.05, 1, 0.9]], torn: 0.3, crumple: 0.2 }) },
  { name: 'ticket.balcon', kind: 'ticket', size: [150, 60], ppm: 2600, seed: 212, draw: ticket('#9fc9a3', 'BALCON', 'C', 7, '20 F', '006928'), back: 'card', age: cardAge({ folds: [[0.62, 0, 0.62, 1, 1, 0.8]], foxing: 0.9 }) },
  { name: 'ticket.loge', kind: 'ticket', size: [150, 60], ppm: 2600, seed: 213, draw: ticket('#e9d07a', 'LOGE 4', '–', 2, '35 F', '001154'), back: 'card', age: cardAge({ tide: 0.4, tideK: 0.6, mould: 0.6 }) },
  ...[12, 47, 103, 117, 208, 233].map((n, i) => ({ name: 'cloak.' + n, kind: 'cloak', size: [44, 66], ppm: 2800, seed: 220 + i, draw: cloak(n), back: 'card',
    age: cardAge({ paper: 'card', pins: [[0.5, 0.136, 1.4]], dirt: 0.5 + (i % 3) * 0.15, folds: i % 2 ? [[0, 0.55, 1, 0.5, 1, 0.6]] : [], foxing: 0.6 }) })),
  { name: 'menu.bar', kind: 'menu', size: [200, 290], ppm: 1900, seed: 231, draw: menu, back: 'card', age: cardAge({ rings: [{ x: 0.3, y: 0.86, r: 34, k: 0.45, double: true }, { x: 0.72, y: 0.18, r: 26, k: 0.3, arc: 0.6 }], dirt: 0.55, wear: 0.25, edgeTone: 0.9 }) },
];

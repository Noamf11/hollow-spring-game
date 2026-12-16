// Posters of the 1978/79 season (offset and screen printed, in the graphic styles of the 1970s)
// and older bills from the walls: the 1912 opening night, the 1913 season, a 1925 gala, the 1958
// reopening. Each is drawn as separate ink plates (see core.js plate) so the colours overprint
// and sit slightly out of register, as real posters do.
import { plate, text, fitText, para, font, width, rule, frame, circle, poly, pt, printerBorder, halftone, picture, lerp, leaders, hand } from '../lib/core.js';
import { HALL, TOWN, ORCH, PEOPLE, COMPOSERS, LAST_NIGHT, SEASON } from './story.js';

const PRINTER = 'Imp. Vasselot & Fils – ' + 'Aiguecreuse';
const imprint = (x, S, color = '#222') => text(x, PRINTER, S.w - 10, S.h - 6, { family: 'Archivo', size: 2.2, color, align: 'right' });

// Ageing presets for paper on walls and in display cases (sun-faded, pinned, a little torn).
const wallAge = (o = {}) => ({ paper: 'poster', tone: 0.45, edgeTone: 0.6, fade: 0.45, fadeDir: [0.3, -1], foxing: 0.35, dirt: 0.35, wear: 0.15, torn: 0.6, cockle: 0.12, ...o });

// The town crest as the posters use it: a spring rising through a lyre.
function crest(x, cx, cy, s, ink) {
  x.save(); x.translate(cx, cy); x.scale(s / 100, s / 100);
  x.strokeStyle = ink; x.fillStyle = ink; x.lineWidth = 5; x.lineCap = 'round';
  // the lyre's two arms
  for (const k of [-1, 1]) { x.beginPath(); x.moveTo(k * 12, 40); x.bezierCurveTo(k * 40, 30, k * 44, -10, k * 26, -30); x.bezierCurveTo(k * 18, -40, k * 30, -48, k * 36, -44); x.stroke(); }
  x.fillRect(-30, 36, 60, 7); x.fillRect(-26, -32, 52, 5);
  x.lineWidth = 1.6; for (let i = -2; i <= 2; i++) { x.beginPath(); x.moveTo(i * 6, -30); x.lineTo(i * 5, 38); x.stroke(); }
  // the spring: a jet rising and falling in drops
  x.lineWidth = 4; x.beginPath(); x.moveTo(0, 30); x.bezierCurveTo(0, -20, 2, -50, 0, -64); x.stroke();
  for (const k of [-1, 1]) { x.beginPath(); x.moveTo(0, -60); x.bezierCurveTo(k * 18, -76, k * 34, -62, k * 38, -40); x.stroke(); circle(x, k * 40, -32, 3.2, ink); circle(x, k * 42, -22, 2.4, ink); }
  x.restore();
}

// ---------------------------------------------------------------- 1978/79
function printemps(S, R) {
  const { w, h } = S;
  const sunY = h * 0.47, sunR = w * 0.3, sea = h * 0.47;
  plate(S, '#e9732a', (x) => {                  // orange: the sun going down into the water
    x.save(); x.beginPath(); x.rect(0, 0, w, sea); x.clip(); circle(x, w / 2, sunY, sunR, '#e9732a'); x.restore();
    // its reflection: broken bands under the waterline
    for (let i = 0; i < 9; i++) { const y = sea + 6 + i * 9.5, hw = sunR * (1 - i * 0.09) * (0.8 + R() * 0.3); x.fillRect(w / 2 - hw, y, hw * 2, 3.2 - i * 0.18); }
  }, { R, speckle: 0.15, grain: 0.12 });
  plate(S, '#1d5a4a', (x) => {                  // green: wavy lines of the water, the title
    x.lineWidth = 2.2; x.strokeStyle = '#1d5a4a';
    for (let i = 0; i < 12; i++) {
      const y0 = sea + 2 + i * 9.5; x.beginPath();
      for (let X = 0; X <= w; X += 3) x.lineTo(X, y0 + Math.sin(X / (30 + i * 3) + i * 1.3) * (1.5 + i * 0.25));
      x.stroke();
    }
    x.fillRect(0, sea - 1.2, w, 2.4);
    fitText(x, 'Concert', 34, h * 0.2, w - 68, { family: 'Fraunces', weight: 900, color: '#1d5a4a' });
    fitText(x, 'de Printemps', 34, h * 0.295, w - 68, { family: 'Fraunces', weight: 900, style: 'italic', color: '#1d5a4a' });
    x.fillRect(0, h - 120, w, 120);
  }, { R, speckle: 0.1, grain: 0.1 });
  plate(S, '#2a1c14', (x) => {                  // brown-black: the small type
    text(x, HALL.toUpperCase(), w / 2, 34, { family: 'Archivo', weight: 700, size: 11, spacing: 4.2, align: 'center', color: '#2a1c14' });
    rule(x, 34, 42, w - 34, 0.8, '#2a1c14');
    text(x, LAST_NIGHT.date + '  \u00b7  ' + LAST_NIGHT.time, w / 2, h * 0.345, { family: 'Archivo', weight: 600, size: 15, align: 'center', color: '#2a1c14' });
    let y = h * 0.64;
    for (const wk of LAST_NIGHT.works) {
      if (wk.interval) { text(x, '\u2014 entracte \u2014', w / 2, y - 4, { family: 'Fraunces', style: 'italic', size: 9, align: 'center', color: '#2a1c14' }); y += 12; continue; }
      const c = COMPOSERS[wk.by];
      text(x, c.name.toUpperCase(), w / 2, y, { family: 'Archivo', weight: 800, size: 11, spacing: 1.5, align: 'center', color: '#2a1c14' });
      text(x, wk.title, w / 2, y + 12, { family: 'Fraunces', weight: 500, size: 10.5, align: 'center', color: '#2a1c14' });
      y += 31;
    }
  }, { R, speckle: 0.05 });
  // the cream type on the green band is unprinted paper
  const x = S.x;
  text(x, ORCH + ' \u2013 direction ' + PEOPLE.conductor, w / 2, h - 88, { family: 'Archivo', weight: 600, size: 11, align: 'center', color: '#f1e8cf' });
  text(x, 'soliste : ' + PEOPLE.cellist + ', violoncelle', w / 2, h - 72, { family: 'Fraunces', style: 'italic', size: 11, align: 'center', color: '#f1e8cf' });
  text(x, 'Location au Kursaal de 10 h \u00e0 12 h et de 15 h \u00e0 18 h  \u2013  Places : 15 F, 20 F, 25 F, 35 F', w / 2, h - 46, { family: 'Archivo', size: 6.4, align: 'center', color: '#f1e8cf' });
  imprint(x, S, '#f1e8cf');
}

function season(S, R) {
  const { w, h } = S, red = '#d8432b', ink = '#161412';
  plate(S, red, (x) => {
    fitText(x, '78/79', 18, 150, w - 36, { family: 'Archivo', weight: 900, stretch: 'condensed', color: red });
    circle(x, w - 70, h - 120, 52, red);
  }, { R, speckle: 0.08, grain: 0.08 });
  plate(S, '#e3a72f', (x) => { x.fillRect(18, 172, w - 36, 10); circle(x, w - 105, h - 150, 52, '#e3a72f'); }, { R });
  plate(S, ink, (x) => {
    text(x, 'KURSAAL', 18, 34, { family: 'Archivo', weight: 900, size: 30, spacing: 1, color: ink });
    text(x, TOWN, 18, 48, { family: 'Archivo', weight: 400, size: 11, color: ink });
    text(x, 'Saison', w - 18, 34, { family: 'Archivo', weight: 300, size: 30, color: ink, align: 'right' });
    let y = 205;
    for (const e of SEASON) {
      rule(x, 18, y - 9, w - 18, 0.5, ink);
      text(x, e.date, 18, y, { family: 'Archivo', weight: 700, size: 8.6, color: ink });
      text(x, e.what, 112, y, { family: 'Archivo', weight: 800, size: 9.4, color: ink });
      text(x, e.who, 112, y + 9, { family: 'Archivo', weight: 400, size: 6.8, color: ink });
      y += 28;
    }
    rule(x, 18, y - 9, w - 18, 0.5, ink);
    text(x, 'Abonnements : 6 concerts 120 F – 9 concerts 165 F', 18, h - 22, { family: 'Archivo', weight: 600, size: 7.5, color: ink });
    imprint(x, S, ink);
  }, { R });
}

function jazz(S, R) {
  const { w, h } = S, brown = '#3e2316', orange = '#e7681f', mustard = '#e9b636';
  plate(S, brown, (x) => { x.fillRect(0, 0, w, h); }, { R, grain: 0.18 });
  // op-art: concentric stripes swelling out of a trumpet's bell, in two inks over the brown
  plate(S, orange, (x) => {
    for (let r = 20; r < 520; r += 16) { x.lineWidth = 6 + r * 0.012; x.strokeStyle = orange; x.beginPath(); x.ellipse(w * 0.62, h * 0.38, r * 0.75, r, -0.3, 0, Math.PI * 2); x.stroke(); }
  }, { R, grain: 0.1, mode: 'over' });
  plate(S, mustard, (x) => {
    for (let r = 28; r < 520; r += 16) { x.lineWidth = 3; x.strokeStyle = mustard; x.beginPath(); x.ellipse(w * 0.62, h * 0.38, r * 0.75, r, -0.3, 0, Math.PI * 2); x.stroke(); }
    x.fillStyle = mustard; x.fillRect(0, h * 0.62, w, h * 0.38);
  }, { R, grain: 0.1, mode: 'over' });
  plate(S, '#1a0f0a', (x) => {
    fitText(x, 'JAZZ', 20, h * 0.58, w - 40, { family: 'Monoton', color: '#1a0f0a' });
    text(x, 'Nuit du', 24, h * 0.33, { family: 'Righteous', size: 40, color: '#1a0f0a' });
    text(x, 'LES PLUVIERS', w / 2, h * 0.71, { family: 'Righteous', size: 30, align: 'center', color: '#1a0f0a' });
    text(x, 'quintette', w / 2, h * 0.75, { family: 'Righteous', size: 13, align: 'center', color: '#1a0f0a' });
    text(x, 'SAMEDI 18 NOVEMBRE 1978 · 21 H', w / 2, h * 0.83, { family: 'Archivo', weight: 800, size: 12, align: 'center', color: '#1a0f0a' });
    text(x, HALL + ' – bar ouvert toute la nuit – entrée 20 F', w / 2, h * 0.87, { family: 'Archivo', weight: 500, size: 8, align: 'center', color: '#1a0f0a' });
    imprint(x, S, '#1a0f0a');
  }, { R, speckle: 0.06 });
}

function noel(S, R) {
  const { w, h } = S, green = '#1f4a34', red = '#c2312a', cream = '#f2e3bd';
  plate(S, green, (x) => { x.fillRect(0, 0, w, h); }, { R, grain: 0.16 });
  plate(S, red, (x) => {
    // a sunburst of rays from a red disc: the warm room on a winter night
    x.save(); x.translate(w / 2, h * 0.42);
    for (let i = 0; i < 36; i++) { x.rotate(Math.PI / 18); x.beginPath(); x.moveTo(0, 0); x.lineTo(-14, -400); x.lineTo(14, -400); x.closePath(); x.globalAlpha = 0.45; x.fill(); }
    x.globalAlpha = 1; x.restore();
    circle(x, w / 2, h * 0.42, 92, red);
  }, { R, grain: 0.1, mode: 'over' });
  plate(S, '#e9c46a', (x) => {     // gold: the clock face, stars
    circle(x, w / 2, h * 0.42, 70, null, '#e9c46a', 4);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; x.fillRect(w / 2 + Math.cos(a) * 60 - 2, h * 0.42 + Math.sin(a) * 60 - 2, 4, 4); }
    x.save(); x.translate(w / 2, h * 0.42); x.lineWidth = 4; x.lineCap = 'round'; x.strokeStyle = '#e9c46a'; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -48); x.moveTo(0, 0); x.lineTo(30, -12); x.stroke(); x.restore();
    for (let i = 0; i < 40; i++) { const sx = R() * w, sy = R() * h * 0.25; circle(x, sx, sy, 1 + R() * 2, '#e9c46a'); }
  }, { R, mode: 'over' });
  // the cream lettering is paper left unprinted: knocked out of the green (drawn as a light plate)
  const { x } = S;
  x.save(); x.globalCompositeOperation = 'source-over';
  fitText(x, 'Valses', 30, 100, w - 60, { family: 'Yeseva One', color: cream });
  fitText(x, 'de Noël', 50, 150, w - 100, { family: 'Yeseva One', color: cream });
  text(x, ORCH.toUpperCase(), w / 2, h * 0.68, { family: 'Josefin Sans', weight: 700, size: 13, spacing: 2, align: 'center', color: cream });
  text(x, 'dir. ' + PEOPLE.conductor, w / 2, h * 0.72, { family: 'Fraunces', style: 'italic', size: 13, align: 'center', color: cream });
  text(x, 'du 24 au 31 décembre 1978', w / 2, h * 0.8, { family: 'Fraunces', weight: 800, size: 18, align: 'center', color: '#e9c46a' });
  text(x, 'chaque soir à 21 h – le 31 : réveillon et bal jusqu’à l’aube', w / 2, h * 0.84, { family: 'Josefin Sans', size: 8, align: 'center', color: cream });
  text(x, HALL, w / 2, h * 0.91, { family: 'Josefin Sans', weight: 700, size: 10, spacing: 1, align: 'center', color: cream });
  imprint(x, S, cream);
  x.restore();
}

function bal(S, R) {
  const { w, h } = S, cols = ['#5b3a22', '#b5532a', '#e38b2d', '#efc04a'];
  // 1970s supergraphic: four bands sweeping up across the sheet
  cols.forEach((c, i) => plate(S, c, (x) => {
    x.lineWidth = 34; x.strokeStyle = c; x.lineCap = 'butt';
    x.beginPath(); x.moveTo(-20, h * 0.82 - i * 34); x.bezierCurveTo(w * 0.35, h * 0.82 - i * 34, w * 0.55 - i * 34, h * 0.55, w * 0.55 - i * 34, h * 0.2); x.lineTo(w * 0.55 - i * 34, -20); x.stroke();
  }, { R, grain: 0.08 }));
  plate(S, '#2b1a10', (x) => {
    text(x, 'BAL', w - 22, 120, { family: 'Staatliches', size: 110, align: 'right', color: '#2b1a10' });
    text(x, 'DES', w - 22, 170, { family: 'Staatliches', size: 50, align: 'right', color: '#2b1a10' });
    text(x, 'SOURCES', w - 22, 230, { family: 'Staatliches', size: 66, align: 'right', color: '#2b1a10' });
    text(x, 'grand bal costumé', w - 22, 258, { family: 'Righteous', size: 15, align: 'right', color: '#2b1a10' });
    text(x, 'SAMEDI', w - 22, h * 0.78, { family: 'Staatliches', size: 22, align: 'right', color: '#2b1a10' });
    text(x, '24 FÉVRIER 1979', w - 22, h * 0.83, { family: 'Staatliches', size: 30, align: 'right', color: '#2b1a10' });
    text(x, 'de 21 h à l’aube – orchestre Les Pluviers', w - 22, h * 0.87, { family: 'Archivo', size: 8.5, weight: 600, align: 'right', color: '#2b1a10' });
    text(x, 'Prix du plus beau costume – tombola – buffet', w - 22, h * 0.9, { family: 'Archivo', size: 8.5, align: 'right', color: '#2b1a10' });
    text(x, HALL.toUpperCase(), w - 22, h - 20, { family: 'Archivo', weight: 800, size: 9, spacing: 1.5, align: 'right', color: '#2b1a10' });
    imprint(x, S, '#2b1a10');
  }, { R, speckle: 0.06 });
}

// A cello in a halftone duotone, as a 1970s recital poster prints its photograph.
function celloPicture(W, H) {
  return picture(W, H, (x) => {
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#d0d0d0'); g.addColorStop(1, '#7a7a7a');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.save(); x.translate(W * 0.52, H * 0.55); x.rotate(-0.18); x.scale(W / 300, H / 420);
    const body = x.createRadialGradient(-20, 30, 10, 0, 40, 150); body.addColorStop(0, '#8a8a8a'); body.addColorStop(1, '#1a1a1a');
    x.fillStyle = body; x.beginPath();
    x.moveTo(0, -60); x.bezierCurveTo(60, -62, 80, -40, 62, 0); x.bezierCurveTo(48, 20, 48, 30, 70, 60); x.bezierCurveTo(95, 110, 70, 170, 0, 172);
    x.bezierCurveTo(-70, 170, -95, 110, -70, 60); x.bezierCurveTo(-48, 30, -48, 20, -62, 0); x.bezierCurveTo(-80, -40, -60, -62, 0, -60); x.fill();
    x.fillStyle = '#0c0c0c'; x.fillRect(-7, -230, 14, 200);                 // neck
    x.beginPath(); x.ellipse(0, -240, 12, 18, 0, 0, Math.PI * 2); x.fill();   // scroll
    x.strokeStyle = '#e0e0e0'; x.lineWidth = 1.2; for (let i = -1.5; i <= 1.5; i++) { x.beginPath(); x.moveTo(i * 3, -225); x.lineTo(i * 4, 140); x.stroke(); }
    x.strokeStyle = '#050505'; x.lineWidth = 4; for (const k of [-1, 1]) { x.beginPath(); x.moveTo(k * 26, 40); x.bezierCurveTo(k * 34, 60, k * 20, 80, k * 28, 100); x.stroke(); }
    x.fillStyle = '#2a2a2a'; x.fillRect(-16, 118, 32, 10); x.fillRect(-2, 172, 4, 60);   // bridge, end pin
    x.restore();
    x.strokeStyle = '#111'; x.lineWidth = W * 0.012; x.beginPath(); x.moveTo(W * 0.05, H * 0.62); x.lineTo(W * 0.95, H * 0.48); x.stroke();   // the bow
  });
}
function recital(S, R) {
  const { w, h } = S, mag = '#b3245a';
  const pic = celloPicture(Math.round(w * 1.4), Math.round(h * 0.75 * 1.4));
  plate(S, mag, (x) => { x.fillRect(0, 0, w, h * 0.75); halftone(x, pic, 0, 0, w, h * 0.75, { lpi: 22, angle: 0.26, ink: '#fff', gain: 1.0 }); }, { R, grain: 0.1 });
  plate(S, '#121212', (x) => {
    halftone(x, pic, 0, 0, w, h * 0.75, { lpi: 22, angle: 1.31, ink: '#121212', gain: 0.75 });
    text(x, 'Récital', 24, h * 0.82, { family: 'Bodoni Moda', style: 'italic', size: 40, color: '#121212' });
    text(x, PEOPLE.cellist.toUpperCase(), 24, h * 0.87, { family: 'Bodoni Moda', weight: 700, size: 17, spacing: 1.5, color: '#121212' });
    text(x, 'violoncelle', 24, h * 0.9, { family: 'Bodoni Moda', style: 'italic', size: 12, color: '#121212' });
    text(x, 'Samedi 10 février 1979', w - 24, h * 0.82, { family: 'Bodoni Moda', weight: 600, size: 11, align: 'right', color: '#121212' });
    text(x, '21 heures', w - 24, h * 0.845, { family: 'Bodoni Moda', size: 11, align: 'right', color: '#121212' });
    text(x, 'Valombre – Lunel – Sarrebrune', w - 24, h * 0.88, { family: 'Bodoni Moda', style: 'italic', size: 9, align: 'right', color: '#121212' });
    text(x, 'au piano : Blandine Aurouze', w - 24, h * 0.9, { family: 'Bodoni Moda', style: 'italic', size: 9, align: 'right', color: '#121212' });
    rule(x, 24, h - 26, w - 24, 0.5, '#121212');
    text(x, HALL + ' – salle des fêtes', 24, h - 16, { family: 'Bodoni Moda', size: 8, color: '#121212' });
    imprint(x, S, '#121212');
  }, { R });
}

function operette(S, R) {
  const { w, h } = S, night = '#202f5a', moon = '#f0d36b', rose = '#d9586b';
  plate(S, night, (x) => { x.fillRect(0, 0, w, h * 0.74); }, { R, grain: 0.22, speckle: 0.12 });
  plate(S, moon, (x) => {
    // a crescent moon, hand-cut shapes: the painterly poster school of the period
    x.beginPath(); x.arc(w * 0.66, h * 0.24, 70, 0, Math.PI * 2); x.arc(w * 0.62, h * 0.21, 62, 0, Math.PI * 2, true); x.fill('evenodd');
    for (let i = 0; i < 26; i++) { const sx = R() * w, sy = R() * h * 0.55; x.beginPath(); x.moveTo(sx, sy - 4); x.lineTo(sx + 1.2, sy); x.lineTo(sx, sy + 4); x.lineTo(sx - 1.2, sy); x.fill(); }
    x.fillRect(0, h * 0.74, w, 3);
  }, { R, grain: 0.15, mode: 'over' });
  plate(S, rose, (x) => {
    // a bathing cap and a swimmer's arm curving out of rippled water
    x.beginPath(); x.ellipse(w * 0.36, h * 0.56, 46, 38, -0.2, Math.PI * 0.95, Math.PI * 2.05); x.fill();
    for (let i = 0; i < 9; i++) { x.beginPath(); x.ellipse(w * 0.36 + (i - 4) * 9, h * 0.52 - Math.abs(i - 4) * 2, 6, 9, 0, 0, Math.PI * 2); x.fill(); }   // rubber petals
    x.lineWidth = 16; x.lineCap = 'round'; x.strokeStyle = rose; x.beginPath(); x.moveTo(w * 0.47, h * 0.6); x.bezierCurveTo(w * 0.55, h * 0.45, w * 0.62, h * 0.42, w * 0.7, h * 0.47); x.stroke();
    for (let i = 0; i < 5; i++) { x.lineWidth = 3; x.beginPath(); x.ellipse(w * 0.4, h * 0.64, 60 + i * 22, 8 + i * 3, 0, 0, Math.PI * 2); x.stroke(); }
  }, { R, grain: 0.14, mode: 'over' });
  plate(S, '#1b1b1b', (x) => {
    text(x, 'La Baigneuse', w / 2, h * 0.81, { family: 'Fraunces', weight: 900, style: 'italic', size: 34, align: 'center', color: '#1b1b1b' });
    text(x, 'de Minuit', w / 2, h * 0.86, { family: 'Fraunces', weight: 900, style: 'italic', size: 34, align: 'center', color: '#1b1b1b' });
    text(x, 'opérette en trois actes de Gaspard Lunel', w / 2, h * 0.9, { family: 'Fraunces', size: 9.5, align: 'center', color: '#1b1b1b' });
    text(x, '13 et 14 janvier 1979 · 20 h 45 · matinée le 14 à 15 h', w / 2, h * 0.93, { family: 'Archivo', weight: 700, size: 8.5, align: 'center', color: '#1b1b1b' });
    text(x, HALL, w / 2, h * 0.96, { family: 'Archivo', size: 7.5, align: 'center', color: '#1b1b1b' });
  }, { R });
  const x = S.x;
  text(x, 'Opérette', 26, 40, { family: 'Kalam', weight: 700, size: 20, color: '#f3e7c9' });
}

function trio(S, R) {
  const { w, h } = S;
  plate(S, '#d43b2c', (x) => circle(x, w * 0.4, h * 0.34, 92, '#d43b2c'), { R, grain: 0.08 });
  plate(S, '#2b59a8', (x) => x.fillRect(w * 0.42, h * 0.22, 150, 150), { R, grain: 0.08 });
  plate(S, '#f2c230', (x) => poly(x, [[w * 0.18, h * 0.6], [w * 0.5, h * 0.1], [w * 0.78, h * 0.6]], '#f2c230'), { R, grain: 0.08 });
  plate(S, '#111', (x) => {
    text(x, 'trio', 24, h * 0.72, { family: 'Josefin Sans', weight: 700, size: 70, color: '#111' });
    text(x, 'corvelle', 24, h * 0.8, { family: 'Josefin Sans', weight: 300, size: 52, color: '#111' });
    rule(x, 24, h * 0.83, w - 24, 1.2, '#111');
    text(x, 'piano · violon · violoncelle', 24, h * 0.86, { family: 'Josefin Sans', weight: 600, size: 11, color: '#111' });
    text(x, 'samedi 2 décembre 1978 – 21 h', 24, h * 0.89, { family: 'Josefin Sans', weight: 400, size: 11, color: '#111' });
    text(x, 'Taulade – Sarrebrune – Marchetaine (création)', 24, h * 0.92, { family: 'Josefin Sans', weight: 400, size: 9, color: '#111' });
    text(x, 'kursaal', w - 24, h - 22, { family: 'Josefin Sans', weight: 700, size: 14, align: 'right', color: '#111' });
    imprint(x, S, '#111');
  }, { R });
}

function cine(S, R) {
  const { w, h } = S, black = '#151515', yellow = '#f1c94a';
  plate(S, black, (x) => {
    x.fillRect(0, 0, w, h);
  }, { R, grain: 0.15 });
  const x = S.x;
  // the film strip and the projector beam are the paper left unprinted
  x.save();
  x.fillStyle = '#f1ead8';
  x.beginPath(); x.moveTo(w * 0.85, 40); x.lineTo(20, h * 0.42); x.lineTo(20, h * 0.62); x.closePath(); x.globalAlpha = 0.22; x.fill(); x.globalAlpha = 1;
  x.translate(w * 0.5, h * 0.52); x.rotate(-0.25);
  x.fillRect(-w, -40, w * 2, 80);
  x.fillStyle = black; for (let i = -30; i < 30; i++) { x.fillRect(i * 16, -34, 8, 8); x.fillRect(i * 16, 26, 8, 8); }
  for (let i = -4; i < 4; i++) x.fillRect(i * 70 + 4, -22, 62, 44);
  x.fillStyle = '#f1ead8'; for (let i = -4; i < 4; i++) { x.globalAlpha = 0.25 + (i % 2 ? 0.15 : 0); x.beginPath(); x.arc(i * 70 + 35, 0, 12, 0, Math.PI * 2); x.fill(); }
  x.restore();
  plate(S, yellow, (xx) => {
    text(xx, 'CINÉ-CLUB', w / 2, 80, { family: 'Oswald', weight: 700, size: 58, align: 'center', color: yellow });
    text(xx, 'AU KURSAAL', w / 2, 112, { family: 'Oswald', weight: 400, size: 26, spacing: 6, align: 'center', color: yellow });
  }, { R });
  x.save(); x.fillStyle = '#f1ead8';
  const films = [['9 nov.', 'Le Rivage bleu', '1962'], ['23 nov.', 'Trois jours à Valsaigues', '1971'], ['7 déc.', 'La Nuit des grilles', '1958'], ['11 janv.', 'Monsieur Pluvine', '1966'], ['25 janv.', 'Les Hauts Bassins', '1974'], ['8 fév.', 'Un hiver sans neige', '1977'], ['22 fév.', 'L’Accordeur', '1969'], ['8 mars', 'La Femme du Kiosque', '1975'], ['29 mars', 'Fontaine de nuit', '1973']];
  let y = h * 0.7;
  for (const [d, t, yr] of films) { leaders(x, d + '   ' + t, yr, 40, y, w - 80, { family: 'Oswald', weight: 400, size: 10, color: '#f1ead8' }); y += 15; }
  text(x, 'chaque jeudi à 20 h 30 – salle des fêtes – adhésion 30 F', w / 2, h - 26, { family: 'Oswald', size: 8, align: 'center', color: '#f1ead8' });
  x.restore();
}

// The two concerts after the flood never happened: someone pasted a strip over their posters.
function annule(x, w, h, R, y = 0.45, txt = 'ANNULÉ') {
  x.save(); x.translate(w / 2, h * y); x.rotate(-0.38 + R() * 0.08);
  x.fillStyle = '#f4f0e2'; x.fillRect(-w * 0.75, -26, w * 1.5, 52);
  text(x, txt, 0, 18, { family: 'Alfa Slab One', size: 46, spacing: 4, align: 'center', color: '#c22a22' });
  x.restore();
}
function requiem(S, R) {
  const { w, h } = S, ink = '#1b1b1b';
  plate(S, '#6f7c86', (x) => { x.fillRect(0, 0, w, h * 0.6); }, { R, grain: 0.16 });
  plate(S, ink, (x) => {
    // a column of rising bubbles over the dark water
    for (let i = 0; i < 80; i++) { const r = 2 + R() * 9; circle(x, w * 0.5 + (R() - 0.5) * 120 * (1 - i / 80), h * 0.58 - i * 4.2, r, null, ink, 1.2); }
    text(x, 'REQUIEM', w / 2, h * 0.7, { family: 'Cinzel', weight: 700, size: 46, spacing: 4, align: 'center', color: ink });
    text(x, 'pour les Thermes', w / 2, h * 0.75, { family: 'Cormorant Garamond', style: 'italic', size: 26, align: 'center', color: ink });
    text(x, 'Rosalie Marchetaine – création mondiale', w / 2, h * 0.81, { family: 'Cormorant Garamond', weight: 600, size: 13, align: 'center', color: ink });
    text(x, 'Samedi 21 avril 1979 · 21 heures', w / 2, h * 0.86, { family: 'Cormorant Garamond', weight: 700, size: 15, align: 'center', color: ink });
    text(x, ORCH + ' et Chœur des Sources – dir. ' + PEOPLE.conductor, w / 2, h * 0.9, { family: 'Cormorant Garamond', size: 11, align: 'center', color: ink });
    imprint(x, S, ink);
  }, { R });
  annule(S.x, w, h, R, 0.42);
}
function cloture(S, R) {
  const { w, h } = S, gold = '#c69535', ink = '#2a2018';
  plate(S, '#7a2430', (x) => x.fillRect(14, 14, w - 28, h - 28), { R, grain: 0.14 });
  plate(S, gold, (x) => {
    // organ pipes in a fan, the season's last night
    for (let i = 0; i < 19; i++) { const px = w * 0.2 + (i * w * 0.6) / 18, ph = 120 + 140 * Math.sin((i / 18) * Math.PI); x.fillRect(px - 6, h * 0.55 - ph, 12, ph); x.beginPath(); x.moveTo(px - 6, h * 0.55 - ph); x.lineTo(px, h * 0.55 - ph - 10); x.lineTo(px + 6, h * 0.55 - ph); x.fill(); }
    x.fillRect(w * 0.15, h * 0.55, w * 0.7, 8);
    text(x, 'Clôture de la Saison', w / 2, h * 0.66, { family: 'Playfair Display', weight: 900, size: 30, align: 'center', color: gold });
    text(x, 'GRAND CONCERT D’ORGUE', w / 2, h * 0.72, { family: 'Playfair Display', weight: 700, size: 18, spacing: 2, align: 'center', color: gold });
  }, { R, grain: 0.08 });
  const x = S.x;
  text(x, PEOPLE.organist, w / 2, h * 0.78, { family: 'Playfair Display', style: 'italic', size: 18, align: 'center', color: '#f2e6cc' });
  text(x, 'Samedi 19 mai 1979 – 21 h', w / 2, h * 0.83, { family: 'Playfair Display', weight: 700, size: 14, align: 'center', color: '#f2e6cc' });
  text(x, 'Taulade – Lunel – Brisemoure – improvisations', w / 2, h * 0.87, { family: 'Playfair Display', style: 'italic', size: 10, align: 'center', color: '#f2e6cc' });
  text(x, HALL, w / 2, h - 30, { family: 'Playfair Display', weight: 700, size: 11, spacing: 2, align: 'center', color: '#f2e6cc' });
  annule(x, w, h, R, 0.36, 'ANNULÉ');
}

// ---------------------------------------------------------------- older bills
function bill1912(S, R) {
  const { w, h } = S, red = '#a3261d', ink = '#1a1612';
  plate(S, red, (x) => {
    fitText(x, 'INAUGURATION', 40, 138, w - 80, { family: 'Alfa Slab One', color: red });
    text(x, 'SAMEDI 1er JUIN 1912', w / 2, 330, { family: 'Abril Fatface', size: 30, align: 'center', color: red });
    for (const y of [360, 560]) { rule(x, 60, y, w - 60, 1.6, red); rule(x, 60, y + 3, w - 60, 0.5, red); }
    text(x, 'PRIX DES PLACES', w / 2, 600, { family: 'Holtwood One SC', size: 13, align: 'center', color: red });
  }, { R, speckle: 0.4, shift: 0.8 });
  plate(S, ink, (x) => {
    printerBorder(x, 14, 14, w - 14, h - 14, ink, 1.6);
    text(x, 'VILLE D’AIGUECREUSE-LES-BAINS', w / 2, 56, { family: 'Old Standard TT', weight: 700, size: 13, spacing: 2, align: 'center', color: ink });
    rule(x, w / 2 - 60, 66, w / 2 + 60, 0.6, ink);
    text(x, 'du', w / 2, 168, { family: 'Old Standard TT', style: 'italic', size: 16, align: 'center', color: ink });
    fitText(x, 'KURSAAL', 46, 240, w - 92, { family: 'Abril Fatface', color: ink });
    text(x, 'GRAND CONCERT DE GALA', w / 2, 284, { family: 'Holtwood One SC', size: 17, align: 'center', color: ink });
    text(x, 'avec le concours de l’Orchestre Municipal renforcé (soixante exécutants)', w / 2, 300, { family: 'Old Standard TT', style: 'italic', size: 9, align: 'center', color: ink });
    let y = 390;
    const prog = [['1. Ouverture « Les Eaux du Matin » (première audition)', 'F. TAULADE'], ['2. Air de la Naade, chanté par Mlle Adèle Fourcassié', 'O. SARREBRUNE'], ['3. Suite des Bains, pour orchestre', 'G. LUNEL'], ['4. Marche Inaugurale', 'F. TAULADE']];
    for (const [a, b] of prog) { leaders(x, a, b, 60, y, w - 120, { family: 'Old Standard TT', size: 10, color: ink }); y += 22; }
    text(x, 'Le Concert sera suivi d’un FEU D’ARTIFICE sur la Promenade des Sources', w / 2, y + 16, { family: 'Old Standard TT', weight: 700, size: 9.5, align: 'center', color: ink });
    text(x, 'et d’un BAL dans les salons illuminés à l’électricité', w / 2, y + 30, { family: 'Old Standard TT', size: 9.5, align: 'center', color: ink });
    y = 625;
    for (const [a, b] of [['Fauteuils d’orchestre', '5 fr.'], ['Loges (la place)', '6 fr.'], ['Balcon', '3 fr.'], ['Promenoir', '1 fr.']]) { leaders(x, a, b, 120, y, w - 240, { family: 'Old Standard TT', size: 11, color: ink }); y += 18; }
    text(x, 'Les portes ouvriront à 8 heures. — On commencera à 8 heures et demie précises.', w / 2, h - 46, { family: 'Old Standard TT', style: 'italic', size: 8.5, align: 'center', color: ink });
    text(x, 'Imprimerie Vasselot, rue des Thermes, Aiguecreuse.', w / 2, h - 28, { family: 'Old Standard TT', size: 6, align: 'center', color: ink });
  }, { R, speckle: 0.3, shift: 0.5 });
}

function saison1913(S, R) {
  const { w, h } = S;
  const sage = '#7d9a73', gold = '#c8a14a', plum = '#5a3a4a', ink = '#2a241e';
  plate(S, '#e9dcc0', (x) => x.fillRect(0, 0, w, h), { R, grain: 0.1 });
  plate(S, sage, (x) => {
    // whiplash border: lily stems curling up both sides, joined at the top in an arch
    x.lineWidth = 7; x.lineCap = 'round'; x.strokeStyle = sage;
    for (const k of [-1, 1]) {
      x.beginPath(); x.moveTo(w / 2 + k * (w / 2 - 30), h - 30);
      x.bezierCurveTo(w / 2 + k * (w / 2 - 10), h * 0.6, w / 2 + k * (w / 2 - 60), h * 0.4, w / 2 + k * (w / 2 - 26), h * 0.22);
      x.bezierCurveTo(w / 2 + k * (w / 2 - 10), h * 0.1, w / 2 + k * 60, 20, w / 2, 60); x.stroke();
      for (let i = 0; i < 6; i++) { const yy = h * (0.3 + i * 0.1); x.beginPath(); x.ellipse(w / 2 + k * (w / 2 - 34), yy, 26, 10, k * 0.6, 0, Math.PI * 2); x.fill(); }
    }
    x.fillRect(30, h * 0.66, w - 60, h * 0.3);
  }, { R, grain: 0.18, speckle: 0.1 });
  plate(S, gold, (x) => {
    circle(x, w / 2, h * 0.36, 120, gold);
    for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; x.save(); x.translate(w / 2, h * 0.36); x.rotate(a); x.fillRect(-1.5, 128, 3, 26 + (i % 2) * 14); x.restore(); }
  }, { R, grain: 0.2 });
  plate(S, plum, (x) => {
    crest(x, w / 2, h * 0.37, 180, plum);
    text(x, 'AIGUECREUSE', w / 2, 112, { family: 'Federant', size: 44, align: 'center', color: plum });
    text(x, 'les Bains', w / 2, 140, { family: 'Federant', size: 22, align: 'center', color: plum });
    text(x, 'SAISON 1913', w / 2, h * 0.6, { family: 'Federant', size: 40, align: 'center', color: plum });
  }, { R, grain: 0.15 });
  const x = S.x;
  const lines = ['Eaux thermales chaudes – Bains – Douches – Massages', 'KURSAAL – Concerts deux fois par jour', 'Théâtre – Bals – Fêtes de nuit', 'Parc de quarante hectares – Promenade des Sources', 'Du 15 mai au 30 septembre'];
  lines.forEach((l, i) => text(x, l, w / 2, h * 0.72 + i * 22, { family: 'Macondo', size: i === 1 ? 17 : 13, align: 'center', color: '#f3ead2' }));
  text(x, 'Chemins de fer du Midi – billets d’aller et retour à prix réduits', w / 2, h - 44, { family: 'Old Standard TT', style: 'italic', size: 8, align: 'center', color: '#f3ead2' });
}

function gala1925(S, R) {
  const { w, h } = S, gold = '#c9a24a', black = '#14110e';
  plate(S, black, (x) => x.fillRect(0, 0, w, h), { R, grain: 0.12 });
  plate(S, gold, (x) => {
    // a deco sunrise: stepped arcs and rays
    for (let i = 0; i < 7; i++) { x.lineWidth = 3; x.strokeStyle = gold; x.beginPath(); x.arc(w / 2, h * 0.5, 60 + i * 26, Math.PI, 0); x.stroke(); }
    for (let i = 0; i <= 16; i++) { const a = Math.PI + (i / 16) * Math.PI; x.save(); x.translate(w / 2, h * 0.5); x.rotate(a); x.fillRect(60, -1.2, 230, 2.4); x.restore(); }
    x.fillRect(30, h * 0.5, w - 60, 4);
    frame(x, 20, 20, w - 20, h - 20, 2, gold); frame(x, 28, 28, w - 28, h - 28, 0.8, gold);
  }, { R, speckle: 0.1, mode: 'over' });
  const x = S.x;
  text(x, 'GRAND GALA', w / 2, h * 0.6, { family: 'Limelight', size: 40, align: 'center', color: '#efe2c2' });
  text(x, 'DE LA SAISON 1925', w / 2, h * 0.65, { family: 'Poiret One', size: 20, spacing: 3, align: 'center', color: '#efe2c2' });
  text(x, 'au Kursaal', w / 2, h * 0.71, { family: 'Poiret One', size: 22, align: 'center', color: '#c9a24a' });
  text(x, 'samedi 15 août – souper dansant – attractions', w / 2, h * 0.77, { family: 'Poiret One', size: 12, align: 'center', color: '#efe2c2' });
  text(x, 'L’orchestre de jazz « Les Ondins »', w / 2, h * 0.81, { family: 'Poiret One', size: 12, align: 'center', color: '#efe2c2' });
  text(x, 'TENUE DE SOIRÉE DE RIGUEUR', w / 2, h * 0.88, { family: 'Josefin Sans', weight: 700, size: 9, spacing: 3, align: 'center', color: '#c9a24a' });
}

function reopen1958(S, R) {
  const { w, h } = S, teal = '#2f8f8a', coral = '#e86a4f', ink = '#1f2a2c';
  plate(S, teal, (x) => {
    x.beginPath(); x.moveTo(0, h * 0.15); x.lineTo(w, h * 0.05); x.lineTo(w, h * 0.55); x.lineTo(0, h * 0.62); x.fill();
  }, { R, grain: 0.12 });
  plate(S, coral, (x) => {
    // boomerangs and starbursts: the atomic-age optimism of the refit
    for (const [cx, cy, r] of [[w * 0.25, h * 0.25, 40], [w * 0.75, h * 0.42, 28], [w * 0.55, h * 0.18, 18]]) {
      x.save(); x.translate(cx, cy); for (let i = 0; i < 8; i++) { x.rotate(Math.PI / 4); x.beginPath(); x.moveTo(0, 0); x.lineTo(-3, -r); x.lineTo(0, -r * 1.15); x.lineTo(3, -r); x.fill(); } x.restore();
    }
    x.beginPath(); x.moveTo(w * 0.1, h * 0.5); x.quadraticCurveTo(w * 0.3, h * 0.3, w * 0.5, h * 0.45); x.quadraticCurveTo(w * 0.3, h * 0.38, w * 0.1, h * 0.5); x.fill();
    x.fillRect(0, h * 0.86, w, 12);
  }, { R, grain: 0.1 });
  plate(S, ink, (x) => {
    text(x, 'Réouverture', 30, h * 0.7, { family: 'Josefin Sans', weight: 300, size: 48, color: ink });
    text(x, 'DU KURSAAL', 30, h * 0.76, { family: 'Josefin Sans', weight: 700, size: 40, spacing: 2, color: ink });
    text(x, 'samedi 4 octobre 1958', 30, h * 0.81, { family: 'Josefin Sans', weight: 600, size: 18, color: ink });
    text(x, 'salle entièrement rénovée – chauffage – éclairage moderne – bar', 30, h * 0.84, { family: 'Josefin Sans', size: 9.5, color: ink });
    text(x, 'Gala d’ouverture : ' + ORCH + ', dir. Gaspard Lunel', 30, h * 0.92, { family: 'Josefin Sans', weight: 600, size: 10, color: ink });
    imprint(x, S, ink);
  }, { R });
}

// A small A3 flyer for the Sunday tea dances, pasted up all season.
function theDansant(S, R) {
  const { w, h } = S, ink = '#4a2a1a';
  plate(S, '#e88f3a', (x) => { for (let i = 0; i < 6; i++) { x.fillRect(0, 20 + i * 14, w, 7); } }, { R, grain: 0.1 });
  plate(S, ink, (x) => {
    text(x, 'Thé', w / 2, 150, { family: 'Fraunces', weight: 900, style: 'italic', size: 60, align: 'center', color: ink });
    text(x, 'DANSANT', w / 2, 192, { family: 'Archivo', weight: 900, stretch: 'expanded', size: 34, spacing: 2, align: 'center', color: ink });
    text(x, 'tous les dimanches de 16 h à 19 h', w / 2, 222, { family: 'Fraunces', size: 13, align: 'center', color: ink });
    text(x, 'au Foyer du Kursaal', w / 2, 240, { family: 'Fraunces', size: 13, align: 'center', color: ink });
    text(x, 'orchestre – pâtisseries Lamourette', w / 2, 272, { family: 'Archivo', weight: 600, size: 9, align: 'center', color: ink });
    text(x, 'entrée et consommation : 12 F', w / 2, 290, { family: 'Archivo', weight: 800, size: 11, align: 'center', color: ink });
    imprint(x, S, ink);
  }, { R });
}

export const POSTERS = [
  { name: 'poster.printemps', kind: 'poster', size: [600, 800], ppm: 820, seed: 101, draw: printemps, age: wallAge({ fade: 0.35, pins: [[0.03, 0.02], [0.97, 0.02]], corners: [{ c: 3, size: 46 }], shade: [[0, 0.93, 1, 1]] }) },
  { name: 'poster.season', kind: 'poster', size: [400, 600], ppm: 900, seed: 102, draw: season, age: wallAge({ fade: 0.6, rings: [], tape: [[0.5, 0.01, 60, 18, 0.05]] }) },
  { name: 'poster.jazz', kind: 'poster', size: [400, 600], ppm: 880, seed: 103, draw: jazz, age: wallAge({ fade: 0.55, rips: [[0.55, 1.02, 1.02, 0.6, 1, 10]], pins: [[0.04, 0.03]] }) },
  { name: 'poster.noel', kind: 'poster', size: [400, 600], ppm: 860, seed: 104, draw: noel, age: wallAge({ fade: 0.7, tide: 0.16, tideK: 0.6, corners: [{ c: 1, size: 40 }] }) },
  { name: 'poster.bal', kind: 'poster', size: [400, 600], ppm: 860, seed: 105, draw: bal, age: wallAge({ fade: 0.65, fadeDir: [-1, -0.3], staples: [[0.5, 0.015, 10, 0], [0.5, 0.985, 10, 0]] }) },
  { name: 'poster.recital', kind: 'poster', size: [400, 600], ppm: 860, seed: 106, draw: recital, age: wallAge({ fade: 0.4, rings: [{ x: 0.7, y: 0.2, r: 34, k: 0.28, arc: 0.7 }], folds: [[0, 0.5, 1, 0.5, 1, 1.2]] }) },
  { name: 'poster.operette', kind: 'poster', size: [400, 600], ppm: 840, seed: 107, draw: operette, age: wallAge({ fade: 0.6, foxing: 0.6, pins: [[0.03, 0.02], [0.97, 0.02], [0.97, 0.98]] }) },
  { name: 'poster.trio', kind: 'poster', size: [400, 600], ppm: 840, seed: 108, draw: trio, age: wallAge({ fade: 0.75, wear: 0.3, tape: [[0.08, 0.02, 50, 16, -0.6], [0.92, 0.02, 50, 16, 0.6]] }) },
  { name: 'poster.cine', kind: 'poster', size: [400, 600], ppm: 840, seed: 109, draw: cine, age: wallAge({ fade: 0.3, dirt: 0.5, rips: [[-0.02, 0.25, 0.3, -0.02, 1, 8]] }) },
  { name: 'poster.requiem', kind: 'poster', size: [400, 600], ppm: 840, seed: 110, draw: requiem, age: wallAge({ fade: 0.3, mould: 0.4, tide: 0.1 }) },
  { name: 'poster.cloture', kind: 'poster', size: [400, 600], ppm: 820, seed: 111, draw: cloture, age: wallAge({ fade: 0.4, pins: [[0.03, 0.02], [0.97, 0.02]] }) },
  { name: 'poster.theDansant', kind: 'poster', size: [297, 420], ppm: 1000, seed: 112, draw: theDansant, age: wallAge({ fade: 0.8, folds: [[0.5, 0, 0.5, 1, 1, 1], [0, 0.5, 1, 0.5, -1, 1]], torn: 0.8 }) },
  { name: 'bill.1912', kind: 'bill', size: [500, 750], ppm: 760, seed: 121, draw: bill1912, age: { paper: 'buff', tone: 0.8, edgeTone: 0.9, fade: 0.3, foxing: 1.2, dirt: 0.5, torn: 1.0, corners: [{ c: 2, size: 55 }, { c: 0, size: 20 }], folds: [[0.5, 0, 0.5, 1, 1, 1.4], [0, 0.33, 1, 0.33, -1, 1.2], [0, 0.66, 1, 0.66, 1, 1.2]], cockle: 0.25, wear: 0.25, shade: [[0.04, 0.04, 0.96, 0.1]] } },
  { name: 'bill.1913', kind: 'bill', size: [500, 750], ppm: 760, seed: 122, draw: saison1913, age: { paper: 'buff', tone: 0.6, edgeTone: 0.8, fade: 0.5, foxing: 0.9, dirt: 0.4, torn: 0.8, wear: 0.2, cockle: 0.2, mould: 0.2 } },
  { name: 'bill.1925', kind: 'bill', size: [400, 600], ppm: 800, seed: 123, draw: gala1925, age: { paper: 'card', tone: 0.6, edgeTone: 0.7, fade: 0.4, foxing: 0.7, dirt: 0.35, torn: 0.5, wear: 0.3, pins: [[0.5, 0.015]] } },
  { name: 'bill.1958', kind: 'bill', size: [400, 600], ppm: 800, seed: 124, draw: reopen1958, age: wallAge({ paper: 'poster', fade: 0.85, tone: 0.7, foxing: 0.5, wear: 0.25 }) },
];

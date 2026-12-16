// The call board backstage and the stage manager's box: typed notices, the ushers' rota, the
// rehearsal list, the 1958 fire instructions, a note about a lost mute, the coach that never
// left, the cue sheet of the last night, and the calendar page of March 1979.
import { plate, text, fitText, para, font, width, rule, frame, circle, poly, pt, typed, hand, handLine, handCircle, leaders, halftone, picture } from '../lib/core.js';
import { HALL, PEOPLE, LAST_NIGHT } from './story.js';

const PENCIL = 'rgba(70,70,78,0.8)', BLUE = 'rgba(25,40,120,0.88)', RED = 'rgba(170,30,30,0.85)';
const noticeAge = (o = {}) => ({ paper: 'bond', tone: 0.5, edgeTone: 0.7, fade: 0.12, foxing: 0.7, dirt: 0.35, torn: 0.25, cockle: 0.15, pins: [[0.5, 0.025]], ...o });

// A typed letterhead: the Kursaal's name in small print at the top.
function letterhead(x, w) {
  text(x, HALL.toUpperCase(), 22, 18, { family: 'Josefin Sans', weight: 700, size: 3.6, spacing: 0.8, color: '#3a2a22' });
  text(x, 'Direction – Place des Sources – Tél. 2-14', 22, 22.5, { family: 'Josefin Sans', size: 2.6, color: '#3a2a22' });
  rule(x, 22, 25, w - 22, 0.25, '#3a2a22');
}

function avis(S, R) {
  const { w } = S, x = S.x;
  letterhead(x, w);
  typed(x, ['', 'AVIS AU PERSONNEL', '', '', 'Aiguecreuse, le 19 mars 1979', '',
    'Suite aux infiltrations d’eau constatées dans la',
    'chaufferie et sous la fosse d’orchestre, il est',
    'demandé à tout le personnel de ne pas descendre',
    'aux caves sans l’autorisation de M. Tisserand.', '',
    'Les pompes ont été mises en marche. Le niveau',
    'sera relevé chaque soir et noté ci-dessous.', '',
    'Le concert du vendredi 23 mars est MAINTENU.', '', '',
    '                         La Directrice,', '', '', '                         H. Balaguier'], 26, 36, R, { size: pt(11), lead: pt(13.5) });
  // her signature, and the caretaker's readings of the water level, the last one shaky
  hand(x, 'H. Balaguier', 92, 124, R, { family: 'Nothing You Could Do', size: 6.5, color: BLUE, rot: -0.04 });
  const lv = [['19/3', '6 cm'], ['20/3', '9 cm'], ['21/3', '12 cm'], ['22/3', '18 cm'], ['23/3', '31 cm !']];
  lv.forEach(([d, v], i) => hand(x, d + '  –  ' + v, 30, 168 + i * 9, R, { family: 'Reenie Beanie', size: 6.6, color: i === 4 ? RED : PENCIL, rot: (R() - 0.5) * 0.05 }));
  handLine(x, [[28, 200], [70, 198.5]], R, { color: RED, lw: 0.45 });
}

function rota(S, R) {
  const { w, h } = S, x = S.x, ink = '#2a2622';
  letterhead(x, w);
  text(x, 'TABLEAU DE SERVICE – CONTRÔLE ET OUVREUSES', w / 2, 36, { family: 'Courier Prime', weight: 700, size: 4.2, align: 'center', color: ink });
  text(x, 'semaine du 19 au 25 mars 1979', w / 2, 42, { family: 'Courier Prime', size: 3.6, align: 'center', color: ink });
  const days = ['Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven. 23', 'Sam.', 'Dim.'], names = ['Mme Combes', 'Mlle Vidal', 'Mme Ozenne', 'M. Lagarde', 'Mlle Ferrat', 'Mme Pujol', 'M. Brunel', 'Mlle Sarda'];
  const X0 = 22, cw0 = 42, cw = (w - 44 - cw0) / 7, Y0 = 52, rh = 11;
  for (let i = 0; i <= names.length + 1; i++) rule(x, X0, Y0 + i * rh, w - 22, i < 2 ? 0.45 : 0.25, ink);
  for (let j = 0; j <= 8; j++) { const xx = j === 0 ? X0 : X0 + cw0 + (j - 1) * cw; x.fillStyle = ink; x.fillRect(xx - 0.12, Y0, 0.24, rh * (names.length + 1)); }
  days.forEach((d, j) => text(x, d, X0 + cw0 + j * cw + cw / 2, Y0 + 7.5, { family: 'Courier Prime', weight: 700, size: 3.2, align: 'center', color: ink }));
  names.forEach((n, i) => {
    text(x, n, X0 + 2, Y0 + (i + 1) * rh + 7.5, { family: 'Courier Prime', size: 3.3, color: ink });
    days.forEach((d, j) => {
      if ((i + j) % 3 === 0 || j === 4) {
        const post = j === 4 ? ['Parterre', 'Balcon', 'Loges', 'Contrôle', 'Vestiaire', 'Parterre', 'Balcon', 'Bar'][i] : ['P', 'B', 'V', 'C'][(i + j) % 4];
        hand(x, post, X0 + cw0 + j * cw + 2, Y0 + (i + 1) * rh + 7.6, R, { family: 'Caveat', size: j === 4 ? 4.2 : 5, color: BLUE });
      }
    });
  });
  hand(x, 'Vendredi : tout le monde à 18 h 45 !', 26, Y0 + (names.length + 1) * rh + 16, R, { family: 'Caveat', size: 6.5, color: RED, weight: 600 });
  hand(x, 'Bottes dans le vestiaire du personnel', 26, Y0 + (names.length + 1) * rh + 26, R, { family: 'Reenie Beanie', size: 6.4, color: PENCIL });
}

function rehearsals(S, R) {
  const { w } = S, x = S.x;
  letterhead(x, w);
  typed(x, ['', '    RÉPÉTITIONS DE L’ORCHESTRE', '    Concert de Printemps du 23 mars', '',
    'Lundi 19      14 h - 17 h   Brisemoure, Symph. 3',
    '                            (mouvements I et II)',
    'Mardi 20      14 h - 17 h   Brisemoure III et IV',
    'Mercredi 21   10 h - 12 h   Valombre, avec soliste',
    '              14 h - 16 h   Taulade, ouverture',
    'Jeudi 22      19 h 30       RÉPÉTITION GÉNÉRALE',
    '                            (tenue de ville)',
    'Vendredi 23   18 h 30       raccord, accord général',
    '              20 h 30       CONCERT', '',
    'Les musiciens sont priés de laisser la fosse',
    'libre : le plancher est humide. Les pupitres',
    'des contrebasses sont montés sur la scène.', '',
    '                         A. Darrigaud'], 22, 36, R, { size: pt(10.5), lead: pt(13) });
  hand(x, 'Salle 2 (chauffée) pour les vents', 30, 205, R, { family: 'Caveat', size: 6, color: BLUE });
  handCircle(x, 92, 104, 32, 5, R, { color: RED, lw: 0.5 });
}

function fire(S, R) {
  const { w, h } = S, red = '#c42b22', ink = '#1d1b19';
  plate(S, red, (x) => {
    x.fillRect(12, 12, w - 24, 34);
    // a flame pictogram
    x.beginPath(); x.moveTo(w / 2, 62); x.bezierCurveTo(w / 2 + 22, 84, w / 2 + 18, 104, w / 2, 110); x.bezierCurveTo(w / 2 - 18, 104, w / 2 - 22, 84, w / 2 - 4, 76); x.bezierCurveTo(w / 2 - 2, 86, w / 2 + 4, 88, w / 2, 62); x.fill();
    frame(x, 8, 8, w - 8, h - 8, 1.2, red);
  }, { R, speckle: 0.12 });
  const x = S.x;
  text(x, 'EN CAS D’INCENDIE', w / 2, 34, { family: 'Josefin Sans', weight: 700, size: 11, align: 'center', color: '#f6efe0' });
  plate(S, ink, (xx) => {
    const lines = ['Gardez votre calme. Prévenez immédiatement le régisseur ou le pompier de service.', 'Appelez les pompiers : composez le 18.', 'Attaquez le feu avec les extincteurs placés près des sorties. Ne jamais utiliser d’eau sur un appareil électrique.', 'Faites évacuer le public par les SORTIES les plus proches, sans courir. Ouvrez toutes les portes.', 'Baissez le rideau de fer.', 'Ne revenez jamais en arrière chercher un objet.'];
    let y = 128;
    lines.forEach((l, i) => { text(xx, String(i + 1), 18, y, { family: 'Josefin Sans', weight: 700, size: 7, color: ink }); y = para(xx, l, 30, y, w - 48, { family: 'Josefin Sans', weight: 400, size: 4.6, lead: 5.8, color: ink }) + 4; });
    text(xx, 'Arrêté préfectoral du 12 septembre 1958 – à afficher dans chaque local', w / 2, h - 16, { family: 'Josefin Sans', size: 2.8, align: 'center', color: ink });
  }, { R });
}

function sourdine(S, R) {
  const { w, h } = S, x = S.x;
  // a sheet of squared paper torn from a notebook (the torn edge is on the left: see age)
  x.strokeStyle = 'rgba(80,120,170,0.45)'; x.lineWidth = 0.15;
  for (let X = 5; X < w; X += 5) { x.beginPath(); x.moveTo(X, 0); x.lineTo(X, h); x.stroke(); }
  for (let Y = 5; Y < h; Y += 5) { x.beginPath(); x.moveTo(0, Y); x.lineTo(w, Y); x.stroke(); }
  x.strokeStyle = 'rgba(200,60,70,0.6)'; x.lineWidth = 0.3; x.beginPath(); x.moveTo(18, 0); x.lineTo(18, h); x.stroke();
  hand(x, 'Qui a emprunté ma sourdine ?', 22, 22, R, { family: 'Kalam', size: 6, color: BLUE });
  hand(x, 'Merci de la rapporter au', 22, 32, R, { family: 'Kalam', size: 6, color: BLUE });
  hand(x, '2e pupitre des altos.', 22, 42, R, { family: 'Kalam', size: 6, color: BLUE });
  hand(x, 'Yvette M.', 70, 56, R, { family: 'Kalam', size: 6, color: BLUE, weight: 700 });
  hand(x, 'regarde dans ta poche !', 30, 80, R, { family: 'Reenie Beanie', size: 8, color: PENCIL, rot: -0.12 });
}

function coach(S, R) {
  const { w } = S, x = S.x;
  letterhead(x, w);
  typed(x, ['', 'TOURNÉE DE PRINTEMPS', '', 'Le car pour Valsaigues partira le',
    'dimanche 25 mars à 8 heures précises,', 'devant l’entrée des artistes.', '',
    'Retour le mardi 27 dans la soirée.', 'Les instruments lourds (contrebasses,', 'timbales, harpe) partent la veille',
    'avec le camion Bressolier.', '', 'Inscriptions ci-dessous :'], 22, 34, R, { size: pt(11), lead: pt(13.5) });
  const names = ['Morvaine', 'Peyrelade', 'Castagnet', 'Lestrade', 'Bouscatel', 'Escande', 'Malbec', 'Puyrenier', 'Combarieu'];
  names.forEach((n, i) => hand(x, n, 28 + (i % 2) * 70, 140 + Math.floor(i / 2) * 9, R, { family: ['Caveat', 'Kalam', 'Reenie Beanie', 'Nothing You Could Do'][i % 4], size: i % 4 === 3 ? 5 : 6.2, color: i % 3 ? BLUE : PENCIL }));
}

// The stage manager's cue sheet ("conduite") for the last night: typed columns, then pencil.
function cuesheet(S, R) {
  const { w, h } = S, x = S.x, ink = '#26232a';
  text(x, 'CONDUITE – CONCERT DE PRINTEMPS – 23.III.79', 16, 16, { family: 'Courier Prime', weight: 700, size: 4.6, color: ink });
  text(x, 'Régie : G. Ferrat        feuille 1/1', w - 16, 16, { family: 'Courier Prime', size: 3.6, align: 'right', color: ink });
  rule(x, 16, 19, w - 16, 0.4, ink);
  const cols = [16, 32, 52, 170, w - 16];
  ['TOP', 'HEURE', 'ACTION', 'REMARQUES'].forEach((c, i) => text(x, c, cols[i] + 1, 26, { family: 'Courier Prime', weight: 700, size: 3.4, color: ink }));
  rule(x, 16, 28.5, w - 16, 0.3, ink);
  const cues = [
    ['1', '19.45', 'Salle ouverte. Lumière salle 100 %', 'portes vestibule'], ['2', '20.25', 'Sonnerie 1', ''], ['3', '20.28', 'Sonnerie 2 – lumière salle 60 %', ''],
    ['4', '20.30', 'Noir salle 20 %. Plein feu plateau', 'attendre le chef'], ['5', '20.31', 'Entrée du chef', 'applaudissements'], ['6', '20.42', 'Changement de plateau : soliste', 'chaise + praticable'],
    ['7', '21.12', 'ENTRACTE. Lumière salle 100 %', 'bar ouvert'], ['8', '21.30', 'Sonnerie fin d’entracte', ''], ['9', '21.34', 'Noir salle 20 %. Plein feu plateau', ''],
    ['10', '22.15', 'Fin. Rappels : lumière salle 50 %', 'fleurs soliste'], ['11', '22.25', 'Rideau. Lumière salle 100 %', ''],
  ];
  cues.forEach((c, i) => {
    const y = 36 + i * 9;
    typed(x, [c[0].padStart(3)], cols[0], y, R, { size: pt(10) }); typed(x, [c[1]], cols[1], y, R, { size: pt(10) });
    typed(x, [c[2]], cols[2], y, R, { size: pt(10) }); typed(x, [c[3]], cols[3], y, R, { size: pt(10) });
    rule(x, 16, y + 3, w - 16, 0.12, 'rgba(40,40,50,0.5)');
  });
  // pencil: ticks as the evening went on, then the hurried notes of 21 h 47
  for (let i = 0; i < 9; i++) handLine(x, [[10, 33 + i * 9], [11.5, 35.5 + i * 9], [14, 31 + i * 9]], R, { color: PENCIL, lw: 0.35 });
  hand(x, '21 h 47 – bruit sous la fosse. EAU !', 52, 36 + 11 * 9 + 8, R, { family: 'Reenie Beanie', size: 8, color: PENCIL, rot: -0.03 });
  hand(x, 'arrêt – salle plein feu – évacuation par le foyer', 52, 36 + 11 * 9 + 18, R, { family: 'Reenie Beanie', size: 7.2, color: PENCIL, rot: -0.05 });
  hand(x, 'rideau de fer ? → bloqué à mi-hauteur', 60, 36 + 11 * 9 + 28, R, { family: 'Reenie Beanie', size: 7, color: PENCIL, rot: 0.02 });
  handLine(x, [[48, 36 + 9 * 9 - 3], [w - 20, 36 + 10 * 9 + 1]], R, { color: PENCIL, lw: 0.5 });   // cues 10 and 11 struck out
  handLine(x, [[48, 36 + 10 * 9 + 2], [w - 20, 36 + 9 * 9 - 2]], R, { color: PENCIL, lw: 0.5 });
  hand(x, 'G.F.', w - 36, h - 14, R, { family: 'Nothing You Could Do', size: 6, color: PENCIL });
}

// March 1979 from the Pharmacie des Sources' calendar: a picture of the springs, the month's
// grid, and the notes someone wrote in the squares.
function calendar(S, R) {
  const { w, h } = S, ink = '#1f2a2e', green = '#2d6e5c';
  const pic = picture(300, 180, (x, W, H) => {
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#9cc0c8'); g.addColorStop(0.55, '#e0d6b4'); g.addColorStop(1, '#5c7a54'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = '#e9e1cc'; x.fillRect(W * 0.3, H * 0.35, W * 0.4, H * 0.3); x.fillStyle = '#7a6a52'; x.beginPath(); x.ellipse(W * 0.5, H * 0.35, W * 0.1, H * 0.12, 0, Math.PI, 0); x.fill();
    x.fillStyle = '#4f7a8a'; x.fillRect(0, H * 0.7, W, H * 0.3);
    for (let i = 0; i < 30; i++) { x.fillStyle = `rgba(${40 + R() * 40},${80 + R() * 50},${40},0.8)`; x.beginPath(); x.arc(R() * W, H * (0.4 + R() * 0.3), 8 + R() * 14, 0, Math.PI * 2); x.fill(); }
  });
  // the picture: a four-colour print of the springs, as such calendars had
  S.x.drawImage(pic, 14, 14, w - 28, (w - 28) * 0.55);
  const x = S.x;
  const top = 14 + (w - 28) * 0.55 + 8;
  text(x, 'MARS', 16, top + 14, { family: 'Archivo', weight: 900, size: 16, color: green });
  text(x, '1979', w - 16, top + 14, { family: 'Archivo', weight: 300, size: 16, align: 'right', color: green });
  const days = ['L', 'M', 'M', 'J', 'V', 'S', 'D'], cw = (w - 32) / 7, ch = 21, Y0 = top + 22;
  days.forEach((d, j) => text(x, d, 16 + j * cw + cw / 2, Y0 + 5, { family: 'Archivo', weight: 700, size: 4, align: 'center', color: j > 5 ? '#b33' : ink }));
  for (let d = 1; d <= 31; d++) {
    const k = d + 2, j = k % 7, i = Math.floor(k / 7), cx = 16 + j * cw, cy = Y0 + 8 + i * ch;   // 1 March 1979 was a Thursday
    rule(x, cx + 1, cy, cx + cw - 1, 0.2, 'rgba(31,42,46,0.5)');
    text(x, String(d), cx + cw - 2, cy + 8, { family: 'Archivo', weight: 600, size: 6, align: 'right', color: j === 6 ? '#b33' : ink });
  }
  const at = (d) => { const k = d + 2; return [16 + (k % 7) * cw, Y0 + 8 + Math.floor(k / 7) * ch]; };
  const note = (d, s, o = {}) => { const [cx, cy] = at(d); hand(x, s, cx + 1.5, cy + 15, R, { family: 'Caveat', size: 4.6, color: BLUE, ...o }); };
  note(5, 'accordeur'); note(12, 'paie'); note(19, 'rép. 14 h'); note(22, 'générale'); note(25, 'car 8 h !', { color: PENCIL }); note(30, 'loyer');
  const [cx, cy] = at(23); handCircle(x, cx + cw / 2, cy + 10, cw * 0.48, 9, R, { color: RED, lw: 0.6 }); hand(x, 'CONCERT', cx + 1.5, cy + 16.5, R, { family: 'Caveat', size: 4.4, color: RED, weight: 700 });
  text(x, 'PHARMACIE DES SOURCES – Tél. 3-17 – Pastilles à l’eau d’Aiguecreuse', w / 2, h - 10, { family: 'Archivo', weight: 600, size: 3.6, align: 'center', color: green });
}

export const NOTICES = [
  { name: 'notice.avis', kind: 'notice', size: [210, 297], ppm: 1800, seed: 301, draw: avis, age: noticeAge({ drips: 2, rings: [] }) },
  { name: 'notice.rota', kind: 'notice', size: [297, 210], ppm: 1700, seed: 302, draw: rota, age: noticeAge({ pins: [[0.03, 0.04], [0.97, 0.04]], fade: 0.25, foxing: 0.9 }) },
  { name: 'notice.rehearsals', kind: 'notice', size: [210, 297], ppm: 1700, seed: 303, draw: rehearsals, age: noticeAge({ folds: [[0, 0.33, 1, 0.33, 1, 0.9], [0, 0.66, 1, 0.66, -1, 0.9]], foldDirt: 0.25, corners: [{ c: 2, size: 18 }] }) },
  { name: 'notice.fire', kind: 'notice', size: [210, 297], ppm: 1500, seed: 304, draw: fire, age: noticeAge({ paper: 'card', tone: 0.7, fade: 0.55, pins: [[0.04, 0.025], [0.96, 0.025], [0.04, 0.975], [0.96, 0.975]], dirt: 0.5, drips: 3 }) },
  { name: 'notice.sourdine', kind: 'notice', size: [105, 148], ppm: 2400, seed: 305, draw: sourdine, age: noticeAge({ rips: [[0.03, -0.05, 0.02, 1.05, 1, 1.6]], pins: [[0.6, 0.04]], foxing: 0.4 }) },
  { name: 'notice.coach', kind: 'notice', size: [210, 297], ppm: 1600, seed: 306, draw: coach, age: noticeAge({ tape: [[0.5, 0.008, 40, 14, 0.04]], pins: [], wear: 0.15 }) },
  { name: 'cuesheet', kind: 'cuesheet', size: [297, 210], ppm: 2000, seed: 311, draw: cuesheet, back: 'bond', age: noticeAge({ pins: [], rings: [{ x: 0.82, y: 0.7, r: 36, k: 0.55, double: true }], tide: 0.08, folds: [[0.5, 0, 0.5, 1, 1, 0.8]], crumple: 0.3 }) },
  { name: 'calendar.1979-03', kind: 'calendar', size: [240, 340], ppm: 1500, seed: 321, draw: calendar, age: { paper: 'coated', tone: 0.6, edgeTone: 0.7, fade: 0.5, foxing: 0.4, dirt: 0.4, torn: 0.2, pins: [[0.5, 0.015]], cockle: 0.2 } },
];

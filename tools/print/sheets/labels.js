// Labels on the crates under the stage and in the store rooms: shipping labels, a "fragile"
// label, the organ builder's label, the spring water's bottle-crate label, a railway parcel
// label, and a stencil sprayed straight onto the wood (a cut-out of paint).
import { plate, text, fitText, frame, rule, poly, hand } from '../lib/core.js';

const RED = '#b5291f', INK = '#1e1a16';

function fragile(S, R) {
  const { w, h } = S;
  plate(S, RED, (x) => {
    frame(x, 4, 4, w - 4, h - 4, 1.4, RED);
    fitText(x, 'FRAGILE', 12, 34, w - 24, { family: 'Alfa Slab One', color: RED });
    // a stemmed glass, and arrows pointing up
    x.lineWidth = 2; x.strokeStyle = RED;
    x.beginPath(); x.moveTo(w / 2 - 12, 46); x.quadraticCurveTo(w / 2 - 12, 66, w / 2, 68); x.quadraticCurveTo(w / 2 + 12, 66, w / 2 + 12, 46); x.closePath(); x.stroke();
    x.fillRect(w / 2 - 1, 68, 2, 14); x.fillRect(w / 2 - 9, 82, 18, 2.2);
    for (const ax of [22, w - 22]) poly(x, [[ax, 46], [ax + 9, 58], [ax + 3, 58], [ax + 3, 82], [ax - 3, 82], [ax - 3, 58], [ax - 9, 58]], RED);
    text(x, 'HAUT', w / 2, h - 10, { family: 'Josefin Sans', weight: 700, size: 7, spacing: 1, align: 'center', color: RED });
  }, { R, speckle: 0.2, grain: 0.1 });
}

function organ(S, R) {
  const { w, h } = S;
  plate(S, INK, (x) => {
    frame(x, 5, 5, w - 5, h - 5, 0.8, INK); frame(x, 7, 7, w - 7, h - 7, 0.25, INK);
    text(x, 'BRESSOLIER & FILS', w / 2, 22, { family: 'Playfair Display', weight: 900, size: 11, spacing: 0.6, align: 'center', color: INK });
    text(x, 'Facteurs d’orgues et de pianos – Maison fondée en 1871', w / 2, 29, { family: 'Playfair Display', style: 'italic', size: 4, align: 'center', color: INK });
    text(x, '14, rue des Bains – AIGUECREUSE-LES-BAINS', w / 2, 35, { family: 'Josefin Sans', size: 3.4, align: 'center', color: INK });
    rule(x, 14, 39, w - 14, 0.4, INK);
    text(x, 'Destinataire :', 14, 48, { family: 'Josefin Sans', weight: 700, size: 3.6, color: INK });
    for (let i = 0; i < 3; i++) { x.setLineDash([0.6, 0.8]); rule(x, 40, 48 + i * 9, w - 14, 0.2, INK); x.setLineDash([]); }
    text(x, 'Contenu :', 14, 76, { family: 'Josefin Sans', weight: 700, size: 3.6, color: INK });
    x.setLineDash([0.6, 0.8]); rule(x, 34, 76, w - 14, 0.2, INK); x.setLineDash([]);
    fitText(x, 'NE PAS RENVERSER', 14, h - 12, w - 28, { family: 'Josefin Sans', weight: 700, spacing: 1.5, color: INK });
  }, { R, speckle: 0.06 });
  const x = S.x, pen = 'rgba(25,25,60,0.85)';
  hand(x, 'M. le Directeur du Kursaal', 42, 47, R, { family: 'Caveat', size: 6, color: pen });
  hand(x, 'Place des Sources', 42, 56, R, { family: 'Caveat', size: 6, color: pen });
  hand(x, 'pour l’orgue – urgent', 42, 65, R, { family: 'Caveat', size: 6, color: pen });
  hand(x, 'Tuyaux, jeu de Voix céleste (12)', 36, 75, R, { family: 'Caveat', size: 6, color: pen });
}

function eaux(S, R) {
  const { w, h } = S, green = '#2f6b55', cream = '#efe4c4';
  plate(S, '#e9dcb4', (x) => x.fillRect(0, 0, w, h), { R, grain: 0.1 });
  plate(S, green, (x) => {
    x.fillRect(0, 0, w, 30); x.fillRect(0, h - 18, w, 18);
    frame(x, 3, 33, w - 3, h - 21, 0.6, green);
    // the spring: rising lines in a circle
    x.lineWidth = 0.9; x.beginPath(); x.arc(30, h / 2 + 6, 18, 0, Math.PI * 2); x.stroke();
    for (let i = -2; i <= 2; i++) { x.beginPath(); x.moveTo(30 + i * 4, h / 2 + 20); x.bezierCurveTo(30 + i * 5, h / 2 + 6, 30 + i * 3, h / 2 - 2, 30 + i * 6, h / 2 - 10); x.stroke(); }
    text(x, 'Source Cazenave', 58, h / 2 + 2, { family: 'Fraunces', weight: 700, style: 'italic', size: 9, color: green });
    text(x, 'Eau thermale naturelle – 31 °C au griffon', 58, h / 2 + 10, { family: 'Fraunces', size: 4.2, color: green });
    text(x, 'Bicarbonatée, calcique, légèrement gazeuse', 58, h / 2 + 16, { family: 'Fraunces', style: 'italic', size: 3.6, color: green });
    text(x, '24 BOUTEILLES – 75 cl', 58, h / 2 + 25, { family: 'Josefin Sans', weight: 700, size: 4, spacing: 0.6, color: green });
  }, { R, speckle: 0.08 });
  plate(S, cream, (x) => {
    fitText(x, 'EAUX D’AIGUECREUSE', 10, 22, w - 20, { family: 'Abril Fatface', color: cream });
    text(x, 'Consigne : la caisse 5 F – Retour obligatoire', w / 2, h - 6.5, { family: 'Josefin Sans', weight: 600, size: 4, align: 'center', color: cream });
  }, { R, mode: 'over' });
}

function rail(S, R) {
  const { w, h } = S;
  plate(S, '#e7a33b', (x) => x.fillRect(0, 0, w, h), { R, grain: 0.15 });
  plate(S, INK, (x) => {
    frame(x, 3, 3, w - 3, h - 3, 0.6, INK);
    text(x, 'CHEMINS DE FER – MESSAGERIES', w / 2, 13, { family: 'Archivo', weight: 800, size: 5, align: 'center', color: INK });
    rule(x, 6, 16, w - 6, 0.4, INK);
    text(x, 'GARE DE', 8, 26, { family: 'Archivo', weight: 600, size: 4, color: INK });
    fitText(x, 'AIGUECREUSE', 30, 29, w - 40, { family: 'Archivo', weight: 900, color: INK, maxSize: 14 });
    rule(x, 6, 34, w - 6, 0.4, INK);
    text(x, 'Colis n°', 8, 44, { family: 'Archivo', size: 4, color: INK });
    text(x, 'Poids', w / 2 + 4, 44, { family: 'Archivo', size: 4, color: INK });
    x.fillRect(w / 2 - 0.2, 36, 0.4, 14);
    rule(x, 6, 50, w - 6, 0.4, INK);
    text(x, 'PORT DÛ', w / 2, h - 7, { family: 'Archivo', weight: 900, size: 8, spacing: 1.5, align: 'center', color: INK });
  }, { R, speckle: 0.1 });
  hand(S.x, '41 207', 26, 44.5, R, { family: 'Caveat', size: 6.5, color: 'rgba(30,30,40,0.9)' });
  hand(S.x, '62 kg', w / 2 + 18, 44.5, R, { family: 'Caveat', size: 6.5, color: 'rgba(30,30,40,0.9)' });
}

// A stencil sprayed on the crate: white on black here, the age step cuts it out; the colour is the
// paint (black, a little worn). Stencil letters keep their bridges.
function stencil(S, R) {
  const { w, h } = S, x = S.x;
  x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
  fitText(x, 'KURSAAL', 10, 52, w - 20, { family: 'Stardos Stencil', weight: 700, color: '#fff' });
  fitText(x, 'SCÈNE  –  CAISSE 3', 10, 82, w - 20, { family: 'Saira Stencil One', color: '#fff' });
  // overspray: a soft halo and specks
  for (let i = 0; i < 900; i++) { const v = 120 + R() * 120; x.fillStyle = `rgba(${v},${v},${v},${R() * 0.5})`; x.beginPath(); x.arc(R() * w, 20 + R() * (h - 40), 0.15 + R() * 0.35, 0, Math.PI * 2); x.fill(); }
  // the paint wore off where crates scraped each other
  for (let i = 0; i < 40; i++) { x.fillStyle = '#000'; x.fillRect(R() * w, R() * h, 4 + R() * 30, 0.5 + R() * 1.5); }
}

const labelAge = (o = {}) => ({ paper: 'buff', tone: 0.6, edgeTone: 1, fade: 0.3, foxing: 0.6, dirt: 0.75, wear: 0.4, torn: 0.35, cockle: 0.4, ...o });

export const LABELS = [
  { name: 'crate.fragile', kind: 'label', size: [110, 130], ppm: 2000, seed: 801, draw: fragile, age: labelAge({ paper: 'poster', corners: [{ c: 1, size: 14 }] }) },
  { name: 'crate.organ', kind: 'label', size: [160, 110], ppm: 2000, seed: 802, draw: organ, age: labelAge({ tide: 0.25, tideK: 0.7, mould: 0.5, mouldBias: 'bottom' }) },
  { name: 'crate.eaux', kind: 'label', size: [190, 90], ppm: 1900, seed: 803, draw: eaux, age: labelAge({ paper: 'poster', fade: 0.6, rips: [[0.85, -0.05, 1.05, 0.5, -1, 4]] }) },
  { name: 'crate.rail', kind: 'label', size: [110, 75], ppm: 2200, seed: 804, draw: rail, age: labelAge({ paper: 'bond', fade: 0.45, staples: [[0.04, 0.06, 7, 0.3], [0.96, 0.94, 7, -0.2]] }) },
  { name: 'crate.stencil', kind: 'stencil', size: [300, 100], ppm: 1500, seed: 805, draw: stencil, rough: 0.8,
    age: { paper: 'plastic', paperOverride: { color: [0.11, 0.1, 0.09], rough: 0.75, yellow: 0 }, cutout: 'luma', bevel: 0.2, height: 0.05, tone: 0, edgeTone: 0, fade: 0, dirt: 0.4, foxing: 0, relief: 0.3 } },
];

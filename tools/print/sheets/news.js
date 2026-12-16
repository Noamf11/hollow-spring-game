// The local paper of the morning after: front page about the flood, and the back page of small
// advertisements, cinema times and the television programme (the other side of the world going
// on as usual). Body text is the story's own sentences, set in justified columns.
import { text, fitText, para, rule, frame, pt, canvas, halftone, hand, rng, width, font } from '../lib/core.js';
import { sceneCanvas } from '../lib/photo.js';
import { filler, PEOPLE, SHOPS } from './story.js';

const INK = '#141414';
const MAST = "Le Courrier d'Aiguecreuse";

// Justified columns of filler text filling a box; subheads now and then. Returns nothing: the
// column just runs to the bottom of the box, cut off like a real page.
function columns(x, R, X, Y, w, h, n, { gap = 4, size = pt(8.4), heads = [], intro } = {}) {
  const cw = (w - gap * (n - 1)) / n, lead = size * 1.18;
  let hi = 0;
  for (let c = 0; c < n; c++) {
    const cx = X + c * (cw + gap);
    let y = Y + size;
    if (c > 0) { x.fillStyle = INK; x.fillRect(cx - gap / 2 - 0.08, Y, 0.16, h); }
    x.save(); x.beginPath(); x.rect(cx - 0.5, Y, cw + 1, h); x.clip();
    if (c === 0 && intro) y = para(x, intro, cx, y, cw, { family: 'PT Serif', weight: 700, size: size * 1.08, lead: lead * 1.06, align: 'justify', color: INK }) + 1.5;
    while (y < Y + h) {
      y = para(x, filler(R, 3 + Math.floor(R() * 3)), cx, y, cw, { family: 'PT Serif', size, lead, align: 'justify', color: INK, indent: 2.5 });
      if (heads[hi] && R() < 0.5 && y < Y + h - 20) { y += 1.5; y = para(x, heads[hi++], cx, y + size, cw, { family: 'PT Serif', weight: 700, size: size * 1.12, lead, align: 'center', color: INK }) + 1; }
    }
    x.restore();
  }
}

// Text from the other side, seen through thin paper: mirrored, very faint.
function showThrough(S, R) {
  const L = canvas(S.W, S.H), lx = L.getContext('2d');
  lx.setTransform(-S.u, 0, 0, S.u, S.W, 0);
  for (let c = 0; c < 6; c++) for (let y = 30; y < S.h - 10; y += 3.4) if (R() < 0.93) { lx.fillStyle = '#000'; lx.fillRect(10 + c * (S.w - 20) / 6, y, (S.w - 20) / 6 - 4 - (R() < 0.1 ? R() * 20 : 0), 1.3); }
  lx.font = `900 40px "Oswald"`; lx.fillText('PETITES ANNONCES', 20, 26);
  S.x.save(); S.x.setTransform(1, 0, 0, 1, 0, 0); S.x.globalAlpha = 0.045; S.x.drawImage(L, 0, 0); S.x.restore();
}

function front(S, R) {
  const { w, h } = S, x = S.x, M = 14;
  showThrough(S, R);
  // ears either side of the title
  frame(x, M, 12, M + 52, 34, 0.3, INK);
  text(x, 'TEMPS PROBABLE', M + 26, 17.5, { family: 'Libre Franklin', weight: 700, size: 2.6, align: 'center', color: INK });
  para(x, 'Couvert et doux. Averses en soirée. Max. 14°, min. 8°.', M + 3, 22, 46, { family: 'Libre Franklin', size: 2.5, lead: 2.9, align: 'center', color: INK });
  frame(x, w - M - 52, 12, w - M, 34, 0.3, INK);
  text(x, 'ÉDITION', w - M - 26, 19, { family: 'Libre Franklin', weight: 700, size: 2.8, align: 'center', color: INK });
  text(x, 'DU MATIN', w - M - 26, 24, { family: 'Libre Franklin', weight: 700, size: 2.8, align: 'center', color: INK });
  text(x, 'Vallée des Sources', w - M - 26, 29.5, { family: 'Libre Franklin', size: 2.4, align: 'center', color: INK });
  // masthead in blackletter
  fitText(x, MAST, M + 62, 34, w - 2 * M - 124, { family: 'UnifrakturMaguntia', color: INK, maxSize: 26 });
  rule(x, M, 39, w - M, 0.9, INK); rule(x, M, 40.4, w - M, 0.25, INK);
  text(x, '35e ANNÉE – N° 10 482', M, 44.6, { family: 'Libre Franklin', weight: 600, size: 2.8, color: INK });
  text(x, 'SAMEDI 24 MARS 1979', w / 2, 44.6, { family: 'Libre Franklin', weight: 800, size: 3.2, spacing: 0.4, align: 'center', color: INK });
  text(x, 'QUOTIDIEN RÉGIONAL – 1,20 F', w - M, 44.6, { family: 'Libre Franklin', weight: 600, size: 2.8, align: 'right', color: INK });
  rule(x, M, 46.6, w - M, 0.25, INK); rule(x, M, 47.6, w - M, 0.6, INK);
  // the headline, as wide as the page
  fitText(x, 'LA SOURCE ENVAHIT LE KURSAAL', M, 78, w - 2 * M, { family: 'Oswald', weight: 700, color: INK });
  para(x, 'Le Concert de Printemps interrompu à 21 h 47 – Le public évacué dans le calme – Trente et un degrés dans la fosse d’orchestre – La salle fermée « provisoirement »',
    M + 20, 88, w - 2 * M - 40, { family: 'Libre Franklin', weight: 600, style: 'italic', size: 5.2, lead: 6.2, align: 'center', color: INK });
  rule(x, M, 101, w - M, 0.3, INK);
  // the press photograph, halftoned, and its caption
  const pw = 232, ph = 150, py = 105;
  halftone(x, sceneCanvas('flood', 640, 414, 23), M, py, pw, ph, { lpi: 40, angle: 0.785, ink: INK, gain: 1.05 });
  frame(x, M, py, M + pw, py + ph, 0.25, INK);
  para(x, 'Vendredi soir, vers 23 heures. Les pompiers dans le parterre du Kursaal, où l’eau atteignait le huitième rang. Sur la scène, les pupitres et les chaises de l’orchestre sont restés en place. (Photo « Le Courrier »)',
    M, py + ph + 5, pw, { family: 'Libre Franklin', weight: 600, size: 2.9, lead: 3.5, color: INK });
  // the lead story beside the photo
  const sx = M + pw + 6, sw = w - M - sx;
  text(x, 'par notre envoyé', sx, py + 4, { family: 'PT Serif', style: 'italic', size: 3, color: INK });
  text(x, 'Jean-Baptiste Cauterets', sx, py + 8.5, { family: 'PT Serif', weight: 700, size: 3.2, color: INK });
  columns(x, R, sx, py + 11, sw, ph + 10, 1, { intro: 'Le Concert de Printemps de l’' + 'Orchestre du Kursaal s’est achevé hier soir d’une manière que personne n’oubliera dans notre ville. À 21 h 47, au milieu du troisième mouvement de la Symphonie de Brisemoure, l’eau de la source chaude a jailli sous la fosse d’orchestre.' });
  rule(x, M, py + ph + 18, w - M, 0.4, INK);
  // five columns of the story continued, with the conductor's words as a subhead
  const cy = py + ph + 22, ch = h - cy - 64;
  text(x, '« Nous avons d’abord cru à un orage »', M, cy + 5, { family: 'PT Serif', weight: 700, style: 'italic', size: 6, color: INK });
  columns(x, R, M, cy + 9, w - 2 * M, ch - 9, 5, { heads: ['Trente et un degrés', 'Les instruments restés sur la scène', 'Une source capricieuse', 'Les billets remboursés'] });
  rule(x, M, h - 60, w - M, 0.9, INK);
  // the rest of the world, at the bottom of the page
  const bx = [M, M + 120, M + 240], bw = 112;
  text(x, 'THERMES : LA SAISON COMPROMISE ?', bx[0], h - 53, { family: 'Oswald', weight: 600, size: 4.4, color: INK });
  para(x, filler(rng(5), 3), bx[0], h - 47.5, bw, { family: 'PT Serif', size: pt(8), lead: pt(9.4), align: 'justify', color: INK, maxLines: 11 });
  text(x, 'FOOTBALL : L’E.S.A. TIENT LE NUL', bx[1], h - 53, { family: 'Oswald', weight: 600, size: 4.4, color: INK });
  para(x, 'Valsaigues 1 – Aiguecreuse 1. Sur un terrain lourd, nos joueurs ont arraché le match nul dans les dernières minutes grâce à Puyrenier, de la tête. Prochain match dimanche au stade des Sources contre Montferrand-le-Haut, qui reste invaincu depuis novembre.',
    bx[1], h - 47.5, bw, { family: 'PT Serif', size: pt(8), lead: pt(9.4), align: 'justify', color: INK, maxLines: 11 });
  frame(x, bx[2], h - 56, w - M, h - 14, 0.5, INK);
  text(x, 'PHARMACIE DE GARDE', (bx[2] + w - M) / 2, h - 49, { family: 'Libre Franklin', weight: 800, size: 3.6, align: 'center', color: INK });
  text(x, SHOPS[1].name, (bx[2] + w - M) / 2, h - 42, { family: 'PT Serif', weight: 700, size: 4.4, align: 'center', color: INK });
  text(x, 'place des Sources – ' + SHOPS[1].tel, (bx[2] + w - M) / 2, h - 36.5, { family: 'PT Serif', size: 3.2, align: 'center', color: INK });
  text(x, 'Médecin de service : Dr Lafforgue, Tél. 4-28', (bx[2] + w - M) / 2, h - 28, { family: 'PT Serif', size: 3, align: 'center', color: INK });
  text(x, 'Pompiers : 18 – Gendarmerie : 17', (bx[2] + w - M) / 2, h - 22, { family: 'PT Serif', size: 3, align: 'center', color: INK });
  rule(x, M, h - 10, w - M, 0.3, INK);
  text(x, 'Imprimerie du Courrier – Directeur de la publication : P. Escoubès – Tirage du jour : 18 400 ex.', w / 2, h - 6.5, { family: 'Libre Franklin', size: 2.2, align: 'center', color: INK });
  // someone at the café wrote on it
  hand(x, 'garder pour Mamie', w / 2 + 40, 9, R, { family: 'Kalam', size: 6, color: 'rgba(30,40,110,0.8)', rot: -0.08 });
}

// Small advertisements: invented, in the voice of the place and time.
const ADS = [
  'Vds 2CV 1971, bon état, 4 pneus neufs. Tél. 6-12 après 19 h.', 'Cherche femme de ménage sérieuse, 3 matinées par semaine, quartier des Thermes.',
  'Perdu chat tigré, collier rouge, rue des Bains. Récompense.', 'Pianiste donne leçons tous niveaux, solfège. S’adresser Pianos Bressolier.',
  'Loue meublé 2 pièces, vue sur le parc, saison thermale. Tél. 12-40.', 'Vds poussette, parc bébé, chaise haute, le tout 150 F.',
  'Échange timbres France et colonies. Écrire au journal, réf. 412.', 'Recherche orgue de salon ancien, même en mauvais état.',
  'Jeune homme 19 ans cherche emploi magasinier ou livreur, permis B.', 'Bal du samedi soir à la salle des fêtes de Vernières, orchestre Les Pluviers.',
  'Vds bois de chauffage, chêne sec, livré. Tél. 31-07.', 'Couturière fait retouches, robes de bal, rideaux. Prix modérés.',
  'Garage du Parc : vidange + graissage 85 F jusqu’au 31 mars.', 'Vds vélo homme 10 vitesses, peu servi, 400 F.',
  'Dame seule cherche chambre au rez-de-chaussée près des Thermes.', 'Achète vieux disques 78 tours, opérettes, chansons. Tél. 9-55.',
];
function backPage(S, R) {
  const { w, h } = S, x = S.x, M = 14;
  text(x, MAST, M, 16, { family: 'UnifrakturMaguntia', size: 6, color: INK });
  text(x, 'Samedi 24 mars 1979 – page 8', w - M, 16, { family: 'Libre Franklin', size: 3, align: 'right', color: INK });
  rule(x, M, 19, w - M, 0.6, INK);
  fitText(x, 'PETITES ANNONCES', M, 34, 200, { family: 'Oswald', weight: 700, color: INK });
  // six columns of small ads, each with a bold first word
  const n = 6, cw = (w - 2 * M - 5 * 3) / n;
  for (let c = 0; c < n; c++) {
    const cx = M + c * (cw + 3);
    let y = 44;
    if (c) { x.fillStyle = INK; x.fillRect(cx - 1.58, 40, 0.16, h - 150); }
    while (y < h - 112) {
      const ad = ADS[Math.floor(R() * ADS.length)];
      const first = ad.split(' ')[0];
      font(x, { family: 'PT Serif', weight: 700, size: pt(7.5) }); x.fillStyle = INK; x.fillText(first, cx, y);
      y = para(x, ad.slice(first.length), cx, y, cw, { family: 'PT Serif', size: pt(7.5), lead: pt(8.6), align: 'justify', color: INK, indent: width(x, first + ' ') + 0.1 }) + 1.2;
      rule(x, cx + cw * 0.35, y - 1.6, cx + cw * 0.65, 0.12, INK);
      y += 1.5;
    }
  }
  // the cinema and the television, boxed
  const by = h - 104;
  frame(x, M, by, M + 150, h - 14, 0.7, INK);
  text(x, 'CINÉMA LE LUX', M + 75, by + 10, { family: 'Oswald', weight: 700, size: 7, align: 'center', color: INK });
  const films = [['Les Noyés du lac Vert', '14 h 30 – 21 h'], ['Un oncle de province', '16 h 45'], ['Le Retour du capitaine', '18 h 30'], ['La Baigneuse de minuit (reprise)', 'dim. 10 h 30']];
  films.forEach(([t, s], i) => { text(x, t, M + 6, by + 22 + i * 10, { family: 'PT Serif', weight: 700, size: 4, color: INK }); text(x, s, M + 144, by + 22 + i * 10, { family: 'PT Serif', size: 3.6, align: 'right', color: INK }); });
  text(x, 'Séance du samedi 21 h annulée par solidarité', M + 75, h - 22, { family: 'PT Serif', style: 'italic', size: 3.2, align: 'center', color: INK });
  frame(x, M + 158, by, w - M, h - 14, 0.7, INK);
  text(x, 'TÉLÉVISION – CE SOIR', (M + 158 + w - M) / 2, by + 10, { family: 'Oswald', weight: 700, size: 6, align: 'center', color: INK });
  const tv = [['1re chaîne', '20 h 30 Variétés : « Samedi en fête »  21 h 45 Série : Les Gens du fleuve  22 h 40 Téléfilm'], ['2e chaîne', '20 h 35 Le Jeu des villes  21 h 40 Concert : l’orchestre de la Radio  23 h Journal'], ['3e chaîne', '20 h 30 Les Trésors de nos régions  21 h 30 Film : « Le Phare des Cormorans » (1952)']];
  tv.forEach(([c, s], i) => { text(x, c, M + 164, by + 22 + i * 24, { family: 'Libre Franklin', weight: 800, size: 3.8, color: INK }); para(x, s, M + 164, by + 27 + i * 24, w - M - 170 - M, { family: 'PT Serif', size: 3.1, lead: 3.8, color: INK }); });
  void PEOPLE;
}

const newsAge = (o = {}) => ({ paper: 'newsprint', tone: 1.0, edgeTone: 1.2, fade: 0.08, foxing: 0.25, dirt: 0.4, torn: 0.35, cockle: 0.3, crumple: 0.25, ...o });

export const NEWS = [
  { name: 'news.front', kind: 'news', size: [380, 540], ppm: 1700, seed: 501, back: 'newsprint', draw: front,
    age: newsAge({ folds: [[0, 0.5, 1, 0.5, 1, 1.4], [0.5, 0.5, 0.5, 1, -1, 1]], foldDirt: 0.4, tide: 0.18, tideK: 0.6, corners: [{ c: 3, size: 22 }], rings: [{ x: 0.75, y: 0.36, r: 36, k: 0.35, double: true }] }) },
  { name: 'news.back', kind: 'news', size: [380, 540], ppm: 1300, seed: 502, back: 'newsprint', draw: backPage,
    age: newsAge({ folds: [[0, 0.5, 1, 0.5, -1, 1.4]], foldDirt: 0.4, tide: 0.4, tideK: 0.8, mould: 0.4, rips: [[0.7, -0.05, 1.05, 0.35, -1, 6]] }) },
];

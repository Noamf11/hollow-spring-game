// Photographs that hung in the foyer and the director's office, and a postcard: prints made by
// code (lib/photo.js) on their mounts. The part of a print under a frame's rebate kept its tone
// while the window faded (the `shade` band in the ageing).
import { text, frame, hand } from '../lib/core.js';
import { photograph } from '../lib/photo.js';
import { PEOPLE } from './story.js';

const GILT = '#b89548';

// A photographer's mount: a dark card, a gilt line round the print, the studio's name below.
function mounted({ scene, tone, fade, oval, caption, studio, seed, pw, ph, mount = '#2d2a26' }) {
  return (S) => {
    const { w, h } = S, x = S.x, X = (w - pw) / 2, Y = (h - ph) / 2 - 8;
    x.fillStyle = mount; x.fillRect(0, 0, w, h);
    if (oval) {
      x.save(); x.beginPath(); x.ellipse(X + pw / 2, Y + ph / 2, pw / 2, ph / 2, 0, 0, Math.PI * 2); x.clip();
      photograph(S, X, Y, pw, ph, { scene, tone, fade, seed, vignette: 0.6, silvering: 0.4, blur: 2.2 });
      x.restore();
      x.strokeStyle = GILT; x.lineWidth = 0.8; x.beginPath(); x.ellipse(X + pw / 2, Y + ph / 2, pw / 2 + 2.5, ph / 2 + 2.5, 0, 0, Math.PI * 2); x.stroke();
    } else {
      photograph(S, X, Y, pw, ph, { scene, tone, fade, seed, silvering: 0.35 });
      frame(x, X - 2.5, Y - 2.5, X + pw + 2.5, Y + ph + 2.5, 0.6, GILT);
    }
    if (caption) text(x, caption, w / 2, Y + ph + 13, { family: 'Cormorant Garamond', weight: 600, style: 'italic', size: 6, align: 'center', color: GILT });
    if (studio) text(x, studio, w / 2, h - 9, { family: 'Cinzel', weight: 600, size: 3.4, spacing: 0.8, align: 'center', color: GILT });
  };
}

// A glossy print with a white border (1958), the lab's date on the margin.
function bordered({ scene, tone, fade, colour, seed, stamp, note }) {
  return (S, R) => {
    const { w, h } = S, x = S.x, m = 6;
    x.fillStyle = '#f7f5ee'; x.fillRect(0, 0, w, h);
    photograph(S, m, m, w - 2 * m, h - 2 * m - (note ? 10 : 0), { scene, tone, fade, colour, seed, blur: 1.3, vignette: 0.3, silvering: 0.15 });
    if (stamp) text(x, stamp, w - m, h - 1.8, { family: 'Josefin Sans', weight: 600, size: 2.4, align: 'right', color: '#a8a39a' });
    if (note) hand(x, note, m + 2, h - 6, R, { family: 'Caveat', size: 5.6, color: 'rgba(35,35,60,0.85)' });
  };
}

// The postcard: the picture to the edge, a caption in a white strip, the publisher's line.
function postcard(S) {
  const { w, h } = S, x = S.x;
  x.fillStyle = '#f2ede0'; x.fillRect(0, 0, w, h);
  photograph(S, 4, 4, w - 8, h - 16, { scene: 'promenade', tone: 'warm', fade: 0.45, seed: 31, blur: 1.4, vignette: 0.2, silvering: 0 });
  text(x, 'AIGUECREUSE-LES-BAINS – La Promenade des Sources', 6, h - 5, { family: 'Libre Franklin', weight: 600, size: 3.2, color: '#3a332a' });
  text(x, 'Éd. Delmas-Ferrand', w - 6, h - 5, { family: 'Libre Franklin', size: 2.6, align: 'right', color: '#3a332a' });
}

// a band round the edge that the frame's rebate covered (did not fade)
const rebate = (mm, w, h) => { const a = mm / w, b = mm / h; return [[0, 0, 1, b], [0, 1 - b, 1, 1], [0, 0, a, 1], [1 - a, 0, 1, 1]]; };
const photoAge = (o = {}) => ({ paper: 'card', tone: 0.5, edgeTone: 0.6, fade: 0.1, foxing: 0.5, dirt: 0.25, cockle: 0.1, ...o });

export const PHOTOS = [
  { name: 'photo.facade1912', kind: 'photo', size: [300, 240], ppm: 2000, seed: 901, back: 'card',
    draw: mounted({ scene: 'facade', tone: 'sepia', fade: 0.45, seed: 11, pw: 230, ph: 160, caption: 'Inauguration du Kursaal – 1er juin 1912', studio: 'Photographie Delmas-Ferrand – Aiguecreuse' }),
    age: photoAge({ shade: rebate(9, 300, 240), foxing: 0.8, tide: 0.12, tideK: 0.5 }) },
  { name: 'photo.founder', kind: 'photo', size: [200, 260], ppm: 2000, seed: 902, back: 'card',
    draw: mounted({ scene: 'portrait', tone: 'sepia', fade: 0.35, seed: 12, pw: 120, ph: 160, oval: true, caption: PEOPLE.founder, studio: 'Delmas-Ferrand – 1911', mount: '#3a2f26' }),
    age: photoAge({ shade: rebate(8, 200, 260), foxing: 1 }) },
  { name: 'photo.orchestra1958', kind: 'photo', size: [240, 180], ppm: 2100, seed: 903, back: 'photo',
    draw: bordered({ scene: 'orchestra', tone: 'silver', fade: 0.3, seed: 13, stamp: 'OCT 1958', note: 'Réouverture – 4 octobre 1958' }),
    age: photoAge({ paper: 'photo', fade: 0.08, foxing: 0.2, corners: [{ c: 0, size: 8 }], crumple: 0.1 }) },
  { name: 'photo.snapshot1977', kind: 'photo', size: [127, 89], ppm: 3000, seed: 904, back: 'photo',
    draw: bordered({ scene: 'auditorium', colour: true, fade: 0.7, seed: 14, stamp: 'MAR 77' }),
    age: photoAge({ paper: 'photo', fade: 0.1, tone: 0.3, foxing: 0.1, crumple: 0.15, rings: [{ x: 0.7, y: 0.3, r: 20, k: 0.3, arc: 0.5 }] }) },
  { name: 'photo.postcard', kind: 'photo', size: [140, 90], ppm: 2800, seed: 905, back: 'card', draw: postcard,
    age: photoAge({ paper: 'card', fade: 0.3, foxing: 0.6, corners: [{ c: 2, size: 7 }], folds: [[0.62, 0, 0.6, 1, 1, 0.6]] }) },
];

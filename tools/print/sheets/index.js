// Every printed sheet of the Kursaal, in one list (tools/print/build.js packs them into atlases).
// A sheet: { name, kind, size: [width, height] in mm, ppm (pixels per metre it is drawn at before
// the build scales everything to fit the budget), seed, draw(S, R), age: { ... } (see lib/age.js) }.
import { POSTERS } from './posters.js';
import { PROGRAMME } from './programme.js';
import { NOTICES } from './notices.js';
import { MUSIC } from './music.js';
import { NEWS } from './news.js';
import { SIGNS } from './signs.js';
import { LABELS } from './labels.js';
import { PHOTOS } from './photos.js';

export const SHEETS = [...POSTERS, ...PROGRAMME, ...NOTICES, ...MUSIC, ...NEWS, ...SIGNS, ...LABELS, ...PHOTOS];

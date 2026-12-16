// What to do next, without a menu: the story's open mission, its step as one short line for the
// screen, the place to point at, when Dutoit's radio repeats the advice, and the name of the area
// you walk into. Pure logic, no three.js (src/play/story.js shows it; tests read it in Node).
import { CHAIN } from './chain.js';
import { DEEP } from '../../world/zones/deep.layout.js';

// The open mission of the chain and its current step: { mission, title, step, text, target, hint }
// (target: { zone, pos } or null; hint: the newest hint { level, text } or null), or null when no
// mission is open (before the van's starts, and after the story's end).
export function objective(quests, chain = CHAIN) {
  for (const id of chain) {
    const v = quests.view(id);
    if (!v || v.state !== 'active' || !v.current) continue;
    const p = v.current.progress;
    const count = p && p.total > 1 ? `  ${p.n} / ${p.total}` : '';
    return { mission: id, title: v.title, step: v.current.id, text: v.current.text + count, target: v.target, hint: v.hint };
  }
  return null;
}

// Dutoit's reminder over the radio: once a step has stood still for `after` seconds, and again each
// time a clearer hint is due (the quest file's hints come later and later), never two within
// `gap` seconds. Call update(dt, objective) every frame while playing; it returns the line to say,
// or null.
export class Nudge {
  constructor({ after = 60, gap = 45 } = {}) { this.after = after; this.gap = gap; this.key = null; this.t = 0; this.since = 0; this.said = -1; }
  update(dt, o) {
    const key = o ? o.mission + '.' + o.step : null;
    if (key !== this.key) { this.key = key; this.t = 0; this.said = -1; }
    this.since += dt;
    if (!o) return null;
    this.t += dt;
    const level = o.hint ? o.hint.level : 0;
    if (this.t < this.after || level <= this.said || this.since < this.gap) return null;
    this.said = level; this.since = 0;
    return o.hint && o.hint.text ? o.hint.text : o.text;
  }
}

// The areas a title is shown for, as you walk (or dive) into them. The Deep's districts are named
// from its layout; the shaft under the Kursaal is the way down.
const AREAS = {
  town: { id: 'town', title: 'The square', sub: 'Aiguecreuse-les-Bains' },
  greatHall: { id: 'greatHall', title: 'The Great Hall' },
  kursaal: { id: 'kursaal', title: 'The Kursaal', sub: 'The concert hall, 1912' },
  street: { id: 'street', title: 'Rue Tiède' },
  hotel: { id: 'hotel', title: 'The Hôtel des Cures' },
  baths: { id: 'baths', title: 'The roofs of the baths' },
  bathsEntrance: { id: 'bathsEntrance', title: 'The baths’ entrance' },
  'deep.shaft': { id: 'deep.shaft', title: 'The breach', sub: 'Under the orchestra pit' },
};
export function areaOf(zone) {
  if (!zone) return null;
  if (AREAS[zone]) return AREAS[zone];
  const d = Object.values(DEEP.districts).find((x) => x.zone === zone);
  return d ? { id: zone, title: 'The drowned city', sub: d.title } : null;
}

// When to show an area's title: each time you come into another area, unless you left it less than
// `cool` seconds ago (walking along an edge between two must not flash titles). `first` is true the
// first time ever, when the picture also dips to dark for a moment.
export class Arrivals {
  constructor({ cool = 25 } = {}) { this.cool = cool; this.cur = null; this.left = new Map(); this.seen = new Set(); this.t = 0; }
  update(dt, zone) {
    this.t += dt;
    const a = areaOf(zone);
    if (!a || (this.cur && a.id === this.cur.id)) return null;
    if (this.cur) this.left.set(this.cur.id, this.t);
    this.cur = a;
    const back = this.left.get(a.id);
    if (back !== undefined && this.t - back < this.cool) return null;
    const first = !this.seen.has(a.id); this.seen.add(a.id);
    return { ...a, first };
  }
}

// What to do next, without a menu: the story's open mission, its step as one short line for the
// screen, the place to point at, when Dutoit's radio repeats the advice, and the name of the area
// you walk into. Pure logic, no three.js (src/play/story.js shows it; tests read it in Node).
import { CHAIN } from './chain.js';
import { DEEP } from '../../world/zones/deep.layout.js';
import { K } from '../../world/zones/kursaal.layout.js';
import { T } from '../../world/zones/town.layout.js';
import { roomsAt } from '../places.js';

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

// The named rooms inside an area: a smaller title the first time you walk (or swim) into each one,
// so a large place reads as many places. Feet positions; the first room that holds you wins, so the
// small rooms come before the big ones around them. A zone with a map (the Great Hall) names its
// map's rooms instead.
const near = (c, r) => (p) => Math.hypot(p.x - c[0], p.z - c[1]) < r;
const rect = (b, m = 0) => (p) => p.x >= b.x0 - m && p.x <= b.x1 + m && p.z >= b.z0 - m && p.z <= b.z1 + m;
const A = K.auditorium, ST = K.stage, OP = DEEP.districts.opera;
const ROOMS = {
  kursaal: [
    { id: 'booth', title: 'The projection booth', at: (p) => p.y > 11 && p.z > -94 && p.z < A.z1 },
    { id: 'upperCircle', title: 'The upper circle', at: (p) => p.y > A.upperCircle - 2 && p.z < A.z1 && p.z > -106.6 },
    { id: 'boxes', title: 'The boxes', at: (p) => p.y > A.dressCircle - 2 && p.z <= -106.6 && p.z > A.z0 },
    { id: 'dressCircle', title: 'The dress circle', at: (p) => p.y > A.dressCircle - 2 && p.z < A.z1 && p.z > A.z0 },
    { id: 'flies', title: 'The fly galleries', at: (p) => p.y > K.flyTower.galleries[0] - 1 && p.z < A.z0 },
    { id: 'promptCorner', title: 'The prompt corner', sub: 'The stage manager’s desk', at: rect(K.stageManager) },
    { id: 'wings', title: 'The wings', at: (p) => p.z < A.z0 && Math.abs(p.x) > ST.x1 },
    { id: 'stage', title: 'The stage', at: (p) => p.z < A.z0 },
    { id: 'pit', title: 'The orchestra pit', at: (p) => p.y < A.stallsFront - 0.6 && rect(A.pit)(p) },
    { id: 'stalls', title: 'The stalls', at: (p) => p.z < K.WALL.z1 },
    { id: 'foyerGallery', title: 'The foyer gallery', at: (p) => p.y > K.foyer.balconyY - 1.5 && rect(K.foyer)(p) },
    { id: 'foyer', title: 'The foyer', at: rect(K.foyer) },
    { id: 'vestibule', title: 'The vestibule', at: rect(K.vestibule) },
  ],
  town: [
    { id: 'van', title: 'The company van', at: rect(T.van, 2.5) },
    { id: 'bandstand', title: 'The bandstand', at: near(T.bandstand.c, T.bandstand.r) },
    { id: 'buvette', title: 'The buvette', sub: 'Where the spring water was drunk', at: near(T.buvette.c, T.buvette.r) },
    { id: 'fountain', title: 'The lyre fountain', at: near(T.fountain.c, T.fountain.r + 1) },
    { id: 'tramStop', title: 'The tram stop', at: rect(T.tramStop.shelter, 1.5) },
    { id: 'kiosk', title: 'The newspaper kiosk', at: near(T.kiosk.c, 2.5) },
    { id: 'backRoom', title: 'Bressolier’s back room', at: rect(T.backRoom) },
    { id: 'pianoShop', title: 'Pianos Bressolier', at: rect(T.pianoShop) },
    { id: 'cafe', title: 'The café', at: rect(T.cafe) },
    { id: 'terrace', title: 'The café terrace', at: rect(T.terrace) },
    { id: 'colonnade', title: 'The colonnade', at: rect(T.colonnade) },
    { id: 'rueDuParc', title: 'Rue du Parc', at: rect(T.rueDuParc) },
    { id: 'garage', title: 'The garage', at: rect(T.garage) },
    { id: 'flat', title: 'The flat over the pâtisserie', at: (p) => p.y > 2.5 && rect(T.patisserie)(p) },
    { id: 'patisserie', title: 'The pâtisserie', at: rect(T.patisserie) },
    { id: 'lowCorner', title: 'The sunken corner', at: rect(T.lowCorner) },
    { id: 'perron', title: 'The Great Hall’s steps', at: rect({ ...T.perron, z0: T.perron.steps.z0 }) },
  ],
  // Rue Tiède: the shops are shut, so their fronts are named from the pavement.
  street: [
    { id: 'footbridge', title: 'The footbridge', sub: 'Over Rue Tiède', at: (p) => p.y > 4 && rect(T.roofs.bridge, 0.5)(p) },
    { id: 'pharmacy', title: 'Pharmacie de la Source', at: rect(T.pharmacy) },
    { id: 'phone', title: 'The telephone kiosk', at: rect(T.hotel.phoneKiosk, 0.8) },
    { id: 'marquee', title: 'Under the hotel’s marquee', at: rect(T.hotel.marquee) },
    { id: 'bathSteps', title: 'The steps of the Grands Bains', at: rect({ x0: -5.5, x1: 5.5, z0: 32.6, z1: 35.2 }) },
    { id: 'music', title: 'Musique', sub: 'Sheet music, shut', at: rect({ x0: 0, x1: 6, z0: 45.6, z1: 48.6 }) },
    { id: 'sideLane', title: 'The side lane', at: (p) => p.x > 16 && p.x < 20 && p.z > 45.6 },
    { id: 'flood', title: 'The flooded end', sub: 'The street runs down into cold water', at: (p) => p.x > 27 },
    { id: 'westEnd', title: 'The barber’s corner', at: (p) => p.x < -29 },
  ],
  // The Hôtel des Cures (hotel.js: LODGE, DESK, STAIR, ATR; numbers copied, that file needs three.js)
  hotel: [
    { id: 'lift', title: 'The lift', at: rect(T.hotel.elevator) },
    { id: 'gallery', title: 'The gallery', at: (p) => p.y > T.hotel.gallery - 1.2 },
    { id: 'lodge', title: 'The porter’s lodge', at: rect({ x0: -29.4, x1: -25.6, z0: 49.2, z1: 52.8 }) },
    { id: 'stair', title: 'The stair', at: rect({ x0: -28.9, x1: -27.1, z0: 54.4, z1: 59 }) },
    { id: 'desk', title: 'The front desk', at: rect({ x0: -21, x1: -15, z0: 55.6, z1: 58.6 }) },
    { id: 'atrium', title: 'The atrium', sub: 'Under the glass roof', at: rect({ x0: -24, x1: -12, z0: 52, z1: 63.4 }) },
    { id: 'lobby', title: 'The lobby', at: () => true },
  ],
  bathsEntrance: [
    { id: 'booth', title: 'The ticket booth', at: near(T.entranceHall.booth, 1.6) },
    { id: 'cloakroom', title: 'The cloakroom', at: (p) => p.x < -4.7 },
    { id: 'towels', title: 'The towel room', at: (p) => p.x > 4.7 },
    { id: 'dome', title: 'Under the dome', at: () => true },
  ],
  // The baths from outside: the roof route and the lane below it.
  baths: [
    { id: 'lane', title: 'The service lane', at: (p) => p.y < 3 },
    { id: 'chimney', title: 'The boiler-house chimney', at: near([-24.6, 25.0], 2.2) },
    { id: 'boilerRoof', title: 'The boiler-house roof', at: (p) => p.z > 22.6 },
    { id: 'tank', title: 'The water tank', at: near([-30.6, 10.4], 2.4) },
    { id: 'domes', title: 'Among the domes', at: (p) => Math.abs(p.x + 27.3) < 3.8 && [-12, 0, 12].some((z) => Math.abs(p.z - z) < 3.8) },
    { id: 'ledge', title: 'The ledge', at: (p) => p.x > -17.6 },
    { id: 'steamRoof', title: 'The steam-wing roof', at: () => true },
  ],
  'deep.opera': [
    { id: 'arrival', title: 'The Arrival', sub: 'Under the breach', at: rect(OP.arrival) },
    { id: 'flats', title: 'The painted flats', at: (p) => rect(OP.street)(p) && p.z >= OP.flats.z0 && p.z <= OP.flats.z1 },
    { id: 'street', title: 'The Opera Street', at: rect(OP.street) },
    { id: 'stage', title: 'The sunken stage', at: rect(OP.stage) },
  ],
};
// The named room a point (feet) is in, as { id: 'zone.room', title, sub }, or null.
export function roomOf(zone, p, map = null) {
  if (!zone || !p) return null;
  const list = ROOMS[zone];
  if (list) {
    const r = list.find((x) => x.at(p));
    return r ? { id: zone + '.' + r.id, title: r.title, sub: r.sub } : null;
  }
  if (!map || !map.rooms) return null;
  const id = roomsAt(map, p.x, p.y, p.z)[0];
  const r = id && map.rooms.find((x) => x.id === id);
  return r ? { id: zone + '.' + r.id, title: r.name } : null;
}
export const ROOM_COUNT = Object.values(ROOMS).reduce((n, l) => n + l.length, 0);

// When to show an area's title: each time you come into another area, unless you left it less than
// `cool` seconds ago (walking along an edge between two must not flash titles). `first` is true the
// first time ever, when the picture also dips to dark for a moment. A room's title (`room: true`)
// shows once ever, at least `gap` seconds after the last title, under the area's name.
export class Arrivals {
  constructor({ cool = 25, gap = 4 } = {}) { this.cool = cool; this.gap = gap; this.cur = null; this.left = new Map(); this.seen = new Set(); this.t = 0; this.shown = -Infinity; }
  update(dt, zone, pos = null, map = null) {
    this.t += dt;
    const a = areaOf(zone);
    if (a && !(this.cur && a.id === this.cur.id)) {
      if (this.cur) this.left.set(this.cur.id, this.t);
      this.cur = a;
      const back = this.left.get(a.id);
      if (back === undefined || this.t - back >= this.cool) {
        const first = !this.seen.has(a.id); this.seen.add(a.id); this.shown = this.t;
        return { ...a, first };
      }
    }
    if (!pos || this.t - this.shown < this.gap) return null;
    const r = roomOf(zone, pos, map);
    if (!r || this.seen.has(r.id)) return null;
    this.seen.add(r.id); this.shown = this.t;
    return { ...r, sub: r.sub || (a ? a.title : ''), first: false, room: true };
  }
}

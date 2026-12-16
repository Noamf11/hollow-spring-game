// The finds: what the company pays for (docs/dive.md, "Finds"). Pure data and logic, no three.js.
//
// Each find: id `find.<zone>.<name>`, a name, a value in francs, a weight in kg, where it lies
// (zone + place, world metres) and where to stand it: the zone's salvage basket (`basket`).
// Flags (set by the zone's play file, like every other flag):
//   <find id>         the diver has picked it up
//   <find id>.sent    it is in the salvage basket and was sent up: the company pays for it
// The last find of the game, find.deep.prompterBook, also sets deep.cityAwake when it is lifted
// (src/world/zones/deep.story.js).
//
// The places are real ones in the built zones: the Great Hall (greatHall.js: the pool x -6..6,
// z -13..13, the hot basin on the north dais), the Kursaal (kursaal.layout.js: the orchestra pit
// x -7..7, z -113..-109, floor -4.2; the stage at y 0.6; the stage boxes at x +-9..12), and the
// Deep, from its plan (deep.layout.js): each district's find lies on its stage, where its
// performance plays, and the Book on the first stage of all, at the foot of the backdrop cliffs.
import { DEEP } from '../world/zones/deep.layout.js';

// (face: for a find that hangs on a wall, the way the wall faces, a level unit vector)
const at = (zone, x, y, z, face) => (face ? { zone, pos: [x, y, z], face } : { zone, pos: [x, y, z] });
// (lift: the stage's own boards above the plan's point, where a riser stands on it)
const stageOf = (zone, lift = 0) => { const s = DEEP.stages.find((x) => x.id === zone + '.stage'); return at(zone, s.pos[0], s.pos[1] + lift, s.pos[2]); };
const L = DEEP.lastFind, arrival = DEEP.airStations.find((s) => s.id === 'deep.station.arrival');

// The salvage baskets: one by the air station of each place (you breathe, then send up).
export const BASKETS = {
  greatHall: { id: 'basket.greatHall', at: at('greatHall', 7.0, 0, -8.2) },          // beside air station 2, east of the deep end
  kursaal: { id: 'basket.kursaal', at: at('kursaal', -9.4, -0.44, -88.7) },         // beside air station 3, inside the west stalls door
  deep: { id: 'basket.deep', at: at('deep.opera', arrival.x - 0.6, arrival.y, arrival.z + 1.6) },   // at the Arrival, in the aisle under the shaft
};

export const FINDS = [
  // The Great Hall: shallow, the first finds teach you the gear
  { id: 'find.greatHall.swimCup', zone: 'greatHall', name: 'The 1926 swimming cup', value: 400, weight: 3, basket: 'greatHall', lies: at('greatHall', -2.5, -2.25, -11.5) },     // on the floor of the pool's deep end
  { id: 'find.greatHall.spaMedal', zone: 'greatHall', name: 'A spa founders’ medal', value: 250, weight: 0.4, basket: 'greatHall', lies: at('greatHall', -7.55, 0.45, 3.0) },    // on a lounger, west side of the pool
  { id: 'find.greatHall.bronzeNymph', zone: 'greatHall', name: 'The bronze nymph from the fountain', value: 700, weight: 12, basket: 'greatHall', lies: at('greatHall', 1.6, 0.5, -19.6) },   // in the hot basin on the north dais
  // The Kursaal: the orchestra pit, the stage, a stage box
  { id: 'find.kursaal.baton', zone: 'kursaal', name: 'The conductor’s silver baton', value: 600, weight: 0.5, basket: 'kursaal', lies: at('kursaal', -3.2, -4.15, -109.6) },
  { id: 'find.kursaal.violin', zone: 'kursaal', name: 'A second violin, still in its case', value: 1200, weight: 2, basket: 'kursaal', lies: at('kursaal', 4.6, -4.15, -110.4) },
  { id: 'find.kursaal.goldLyre', zone: 'kursaal', name: 'The Golden Lyre award', value: 2500, weight: 5, basket: 'kursaal', lies: at('kursaal', 1.5, 0.6, -117.5) },              // centre stage, behind the fire curtain
  { id: 'find.kursaal.tragedyMask', zone: 'kursaal', name: 'A gilded tragedy mask', value: 900, weight: 1, basket: 'kursaal', lies: at('kursaal', 11.97, 7.0, -109.6, [-1, 0, 0]) },   // hung on the back wall of the middle stage box, east side
  // The Deep: one find on each district's stage, then the Prompter's Book
  { id: 'find.deep.operaTiara', zone: 'deep.opera', name: 'The prima donna’s tiara', value: 4000, weight: 1, basket: 'deep', lies: stageOf('deep.opera') },
  { id: 'find.deep.saxophone', zone: 'deep.cabaret', name: 'A brass saxophone, still warm-looking', value: 3000, weight: 3, basket: 'deep', lies: stageOf('deep.cabaret') },
  { id: 'find.deep.magicWand', zone: 'deep.variety', name: 'The magician’s silver wand', value: 3500, weight: 1, basket: 'deep', lies: stageOf('deep.variety') },
  { id: 'find.deep.goldRecord', zone: 'deep.rock', name: 'A gold record', value: 5000, weight: 2, basket: 'deep', lies: stageOf('deep.rock', 0.9) },
  { id: 'find.deep.ringBell', zone: 'deep.circus', name: 'The ringmaster’s brass bell', value: 3200, weight: 4, basket: 'deep', lies: stageOf('deep.circus') },
  { id: 'find.deep.puppet', zone: 'deep.marionette', name: 'A marionette with a porcelain face', value: 3800, weight: 2, basket: 'deep', lies: stageOf('deep.marionette') },
  // (deep.layout.js calls the last find's place DEEP.lastFind; its id and value are the story's)
  { id: 'find.deep.prompterBook', zone: L.zone, name: 'The Prompter’s Book', value: 50000, weight: 6, basket: 'deep', last: true, lies: at(L.zone, L.x, L.y, L.z) },
];

export const FIND = Object.fromEntries(FINDS.map((f) => [f.id, f]));
export const idsOf = (zone) => FINDS.filter((f) => f.zone === zone || f.zone.startsWith(zone + '.')).map((f) => f.id);
export const GREAT_HALL = idsOf('greatHall'), KURSAAL = idsOf('kursaal');
export const DEEP_FINDS = idsOf('deep').filter((id) => !FIND[id].last);   // the six district finds
export const LAST = FINDS.find((f) => f.last).id;
export const sentFlag = (id) => id + '.sent';
export const sentIds = (ids) => ids.map(sentFlag);

// The company's list in the journal. ctx: { flag(name) }.
export function list(ctx) {
  return FINDS.map((f) => {
    const sent = !!ctx.flag(sentFlag(f.id));
    return { id: f.id, name: f.name, value: f.value, state: sent ? 'sent' : ctx.flag(f.id) ? 'found' : 'missing' };
  });
}
// Francs earned so far (finds sent up) and francs still on the list.
export function money(ctx) {
  let earned = 0, missing = 0;
  for (const f of FINDS) { if (ctx.flag(sentFlag(f.id))) earned += f.value; else missing += f.value; }
  return { earned, missing, total: earned + missing };
}

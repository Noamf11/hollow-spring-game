// The town square, "Place du Kursaal" (zone `town`, docs/town.md section 1): the open square
// between the Kursaal's steps and the Great Hall's north door, with the bandstand in the middle,
// the Lyre Fountain and its travertine, the stranded tram, the buvette over the spring.
//
// Built by more than one hand: town.square.js (the square itself) and town.shops.js (the
// buildings round it: the colonnade, the café, the piano shop, the pâtisserie, Rue du Parc and
// the garage; another builder's file, built in here when it is present). Where the parts meet is
// written down once, in town.layout.js.
//
// Outdoors several zones are drawn at once, so what the square draws is split in two cells
// (ZoneBuilder.region): `low`, everything below 4 m that only matters close by, and `high`, the
// facades above 4 m, roofs, tree crowns and the domes, which are what the rooftops see of it.
import { ZoneBuilder } from '../kit/builder.js';
import { buildSquare } from './town.square.js';
import { buildVan } from './town.van.js';
import { T } from './town.layout.js';

export async function buildTown(mats) {
  const b = new ZoneBuilder('town', mats);
  // (each part builds into the `low` cell unless it says otherwise; see town.square.js)
  b.region = 'low';
  buildSquare(b);
  buildVan(b);          // the salvage company's van and the first air station's spot (docs/dive.md)
  // The shops round the square: another builder's file. Until it exists, the square stands alone.
  let shops = null;
  try { shops = await import('./town.shops.js'); } catch (e) { shops = null; }
  if (shops && shops.buildShops) { if (shops.prepareShops) await shops.prepareShops(mats, { quality: mats.quality || 'medium' }); b.region = 'low'; shops.buildShops(b); }
  b.region = null;
  const zone = b.build();
  zone.title = 'the square';
  zone.parts = b.parts || {};
  zone.cellOf = (name) => { const out = []; zone.full.traverse((o) => { if (o.isMesh && o.userData.region === name) out.push(o); }); return out; };
  return zone;
}

// Joins the zones that touch outdoors (docs/town.md section 8): each zone's area boxes (which zone
// the player stands in, world.zoneAt) and the neighbours drawn and solid with it. The Great Hall is
// drawn from the square only near its north door, once that door is open; the square is drawn
// from the hall when the door is open (or you stand in it).
export function wireTown(world) {
  const flag = (n) => { const p = world.game.play; return !!(p && p.state.flag(n)); };
  const D = T.doors.northDoor, nearDoor = (p, r) => Math.hypot(p.x - D.x, p.z - D.z) < r && p.y > -2 && p.y < 6;
  for (const [name, z] of world.zones) {
    if (T.areas[name]) z.areas = T.areas[name];
    if (T.neighbors[name]) z.neighbors = [...new Set([...z.neighbors, ...T.neighbors[name]])];
  }
  const town = world.zones.get('town'), hall = world.zones.get('greatHall'), kursaal = world.zones.get('kursaal');
  if (town) town.drawNear = { greatHall: (p) => (flag(D.flag) || flag('greatHall.northDoorOpen')) && nearDoor(p, 6) };
  // The baths' entrance lies behind the hall's south door. Looking steeply north (the view up the
  // hall from that door, the heaviest one) it is behind the camera: its 14 000 triangles would be
  // drawn for nothing, and the hall's medium budget is tight. 0.8 is well past the edge of the view.
  const northward = (g) => { const q = g && g.camera && g.camera.quaternion; return !!q && -(1 - 2 * (q.x * q.x + q.y * q.y)) < -0.8; };
  if (hall) hall.drawNear = { town: (p) => flag(D.flag) || nearDoor(p, 1.2), bathsEntrance: (p, g) => !northward(g) };
  // From the Kursaal, the square shows only from the forecourt and the portico (the Kursaal's
  // own walls hide it from inside).
  if (kursaal) kursaal.drawNear = { town: (p) => p.z > -72.5 };
  // From the square only the Kursaal's front is seen: its auditorium, stage, fly tower and back
  // rooms stand behind the foyer (src/world/zones/kursaal.hall.js puts them in these regions).
  // The corridors round the hall, the booth and the dressing of the hall and the backstage are
  // inside walls too. The foyer is not: it shows through the facade's windows (pictures from every
  // town bookmark, with and without it).
  if (town) town.hideFrom = { kursaal: ['house', 'seats', 'stage', 'fly', 'corridors', 'booth',
    'dress:hall', 'dress:backstage', 'dress:booth'] };
}

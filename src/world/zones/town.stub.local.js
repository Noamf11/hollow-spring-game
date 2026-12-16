// LOCAL TEST STUB (not committed): a bare town zone with the square's floor, so the shops can be
// looked at before town.js (T1a) is merged.
import { ZoneBuilder } from '../kit/builder.js';
import { buildShops } from './town.shops.js';
export function buildTownStub(mats) {
  const b = new ZoneBuilder('town', mats);
  b.region = 'low';
  b.box(-38, -1.2, -50, 52, -0.9, -22.6, 'cobbles', { bevel: 0 });
  buildShops(b);
  b.spawns.start = { pos: [-20, -0.85, -36], yaw: Math.PI / 2 };
  const zone = b.build();
  zone.title = 'the town square (stub)';
  return zone;
}

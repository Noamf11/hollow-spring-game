// The Deep's plan (src/world/zones/deep.layout.js): everything sits where the design says, inside
// the Deep, and the pieces meet: the shaft under the Kursaal's pit, the air in its own zone, the
// avenues joining districts, each district deeper than the way in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEEP, deepZones, deepZoneAt, inDeep, inBox, distToBox, operaFloorAt } from '../../src/world/zones/deep.layout.js';
import { K } from '../../src/world/zones/kursaal.layout.js';

const B = DEEP.bounds;
const areaOf = (zone) => deepZones().find((e) => e.zone === zone).area;

test('the Deep lies where docs/dive.md says: y -12 to about -90, x -300..300, z -420..120', () => {
  assert.equal(DEEP.top, -12);
  assert.ok(B.x0 >= -300 && B.x1 <= 300 && B.z0 >= -420 && B.z1 <= 120 && B.y0 >= -95);
  for (const e of deepZones()) {
    const a = e.area;
    assert.ok(a.x0 < a.x1 && a.y0 < a.y1 && a.z0 < a.z1, `${e.zone}: a real box`);
    assert.ok(inBox(B, a.x0, a.y0, a.z0) && inBox(B, a.x1, a.y1, a.z1), `${e.zone} inside the Deep`);
    assert.match(e.zone, /^deep\.[a-z]+$/, 'zone ids are deep.<name>');
  }
});

test('the shaft starts at the breach in the Kursaal pit floor', () => {
  const p = K.auditorium.pit, br = DEEP.shaft.breach;
  assert.equal(br.y, p.floor, 'the breach is in the pit floor');
  assert.ok(br.x - br.w / 2 > p.x0 && br.x + br.w / 2 < p.x1 && br.z - br.d / 2 > p.z0 && br.z + br.d / 2 < p.z1, 'inside the pit');
  const u = DEEP.shaft.understage;
  for (const y of u.levels) assert.ok(y < DEEP.shaft.throat.y0 + 0.01 && y > DEEP.shaft.mouth.y, 'under-stage levels between the throat and the mouth');
  assert.ok(DEEP.shaft.mouth.y > DEEP.districts.opera.floor + 5, 'the mouth opens well above the Arrival');
  assert.equal(deepZoneAt(0, -20, -111), 'deep.shaft');
  assert.equal(deepZoneAt(0, -36, -111), 'deep.opera', 'below the mouth is the Arrival');
  assert.equal(inDeep(0, -2, -111), false, 'the pit itself is the Kursaal');
  assert.equal(inDeep(0, -6, -111), true);
});

test('districts do not overlap (the shaft sits over the opera)', () => {
  const ds = Object.values(DEEP.districts);
  for (let i = 0; i < ds.length; i++) for (let j = i + 1; j < ds.length; j++) {
    const a = ds[i].area, b = ds[j].area;
    const overlap = a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1 && a.z0 < b.z1 && b.z0 < a.z1;
    assert.ok(!overlap, `${ds[i].zone} and ${ds[j].zone} overlap`);
  }
});

test('deeper and later: the opera is the way in, the cliffs the deepest', () => {
  const D = DEEP.districts, depth = (k) => D[k].floor;
  for (const k of ['cabaret', 'variety', 'rock', 'circus', 'cliffs', 'crossing']) assert.ok(depth(k) < depth('opera'), `${k} below the opera`);
  for (const k of Object.keys(D)) if (k !== 'cliffs') assert.ok(depth('cliffs') < depth(k), 'the cliffs are deepest');
  assert.ok(D.variety.floor > D.rock.floor && D.rock.floor > D.circus.floor, 'variety, rock, big top: each deeper');
  for (const d of Object.values(D)) assert.ok(d.floor > d.area.y0 && d.floor < d.area.y1, `${d.zone}: its floor inside its area`);
  assert.ok(D.opera.built, 'district 1 is built');
});

test('the opera street: a canyon 30 m tall, falling gently north, ending at the stage', () => {
  const o = DEEP.districts.opera, s = o.street;
  assert.ok(s.wallTop - s.floorS >= 22, 'canyon walls over 22 m');
  assert.equal(operaFloorAt(s.z1), s.floorS); assert.equal(operaFloorAt(s.z0), s.floorN);
  assert.ok(operaFloorAt(-160) < s.floorS && operaFloorAt(-160) > s.floorN);
  assert.ok(o.stage.z1 >= s.z0 - 0.01 && o.stage.portal.z === o.stage.z1, 'the stage closes the street');
  assert.ok(o.chandelier.z < s.z1 && o.chandelier.z > s.z0, 'the chandelier lies across the street');
  assert.ok(o.boxesEast.tiers * o.boxesEast.tierH > 20, 'boxes stacked like flats, over 20 m');
});

test('air: every pocket and station in its own zone, and none far from another', () => {
  for (const a of DEEP.airPockets) {
    assert.match(a.id, /^deep\.[a-z]+\.[a-zA-Z]+$/);
    assert.ok(a.top > a.y, `${a.id}: the air is above its surface`);
    assert.ok(inBox(areaOf(a.zone), a.x, a.y, a.z), `${a.id} in ${a.zone}`);
  }
  for (const s of DEEP.airStations) {
    assert.match(s.id, /^deep\.station\.[a-z]+$/);
    assert.ok(inBox(areaOf(s.zone), s.x, s.y + 1, s.z), `${s.id} in ${s.zone}`);
  }
  // Air is "almost unlimited": a few minutes of tank. Along the way in (shaft, opera street,
  // crossing) no stretch between two places to breathe is longer than about a minute's swim.
  const way = [[0, -4.2, -111], ...DEEP.airPockets.filter((a) => /shaft|opera/.test(a.zone)).map((a) => [a.x, a.y, a.z]), [6.5, -38, -116], [-7, -38.8, -214]];
  for (const p of way) {
    const near = way.filter((q) => q !== p).map((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]));
    assert.ok(Math.min(...near) < 110, 'air within 110 m');
  }
  const ids = [...DEEP.airPockets, ...DEEP.airStations].map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
});

test('avenues: each starts where another place is, and belongs to a zone', () => {
  const zones = new Set(deepZones().map((e) => e.zone));
  for (const a of DEEP.avenues) {
    assert.ok(zones.has(a.zone), a.id);
    const [x, y, z] = a.path[0], [x1, y1, z1] = a.path[a.path.length - 1];
    assert.ok(deepZoneAt(x, y + 1, z) || y >= DEEP.shaft.breach.y, `${a.id} starts in the Deep (or at the breach)`);
    assert.ok(deepZoneAt(x1, y1 + 1, z1), `${a.id} ends in the Deep`);
  }
});

test('the last find: on the first stage at the foot of the cliffs, the deepest place', () => {
  const f = DEEP.lastFind, c = DEEP.districts.cliffs;
  assert.equal(f.zone, c.zone);
  assert.ok(inBox(c.area, f.x, f.y, f.z) && inBox(f.stage, f.x, f.y, f.z));
  for (const s of DEEP.airStations) assert.ok(f.y < s.y, 'deeper than every air station');
  assert.ok(distToBox(DEEP.shaft.area, f.x, f.y, f.z) > 250, 'far from the way in');
});

test('water and streaming numbers are sane', () => {
  const w = DEEP.water, s = DEEP.stream;
  const seen = Math.log(20) / w.density;      // where 5 % of the colour is left
  assert.ok(seen >= 20 && seen <= 35, `you see about ${seen.toFixed(0)} m`);
  assert.ok(s.draw > seen && s.draw < s.load && s.load < s.unload, 'draw past the fog, load before you get there, unload later still');
});

// The map's arithmetic (src/game/places.js) and the Great Hall's plan (GREAT_HALL_MAP).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { levelAt, inShape, roomsAt, boundsOf, fitPlan, scaleBar, headingOnMap } from '../../src/game/places.js';
import { GREAT_HALL_MAP as M } from '../../src/world/zones/greatHall.js';
import { PLACES } from '../../src/game/quests/greatHall.js';

test('levels: the floor you stand on decides', () => {
  assert.equal(levelAt(M, 0), 0);
  assert.equal(levelAt(M, -1.2), 0, 'in the pool is the ground floor');
  assert.equal(levelAt(M, 2.5), 0, 'half way up the stairs');
  assert.equal(levelAt(M, 5), 1, 'on a gallery');
  assert.equal(levelAt({ levels: [] }, 3), 0);
});

test('rooms: rectangles and polygons', () => {
  assert.equal(inShape({ rect: [2, 2, -2, -2] }, 0, 0), true, 'corners in any order');
  assert.equal(inShape({ rect: [0, 0, 1, 1] }, 2, 0), false);
  const L = { poly: [[0, 0], [4, 0], [4, 1], [1, 1], [1, 4], [0, 4]] };
  assert.equal(inShape(L, 0.5, 3), true);
  assert.equal(inShape(L, 3, 3), false, 'the cut-out corner of an L');
});

test('the great hall plan names where the player is', () => {
  assert.deepEqual(roomsAt(M, 0, 0.05, 19.4).sort(), ['nave'], 'the start, inside the entrance');
  assert.deepEqual(roomsAt(M, 0, -1.5, 0).sort(), ['nave', 'pool'], 'swimming in the pool');
  assert.deepEqual(roomsAt(M, 12.6, 0, 0), ['eastAisle']);
  assert.deepEqual(roomsAt(M, 12.6, 5, 0), ['eastGallery'], 'the same spot one floor up');
  assert.deepEqual(roomsAt(M, 0, 0.45, -19), ['dais']);
  assert.deepEqual(roomsAt(M, 0, 5, -20), ['bridge']);
  // every quest place in the hall lies in some room on the map
  // (a window sill lies in the wall itself: measured from just inside it)
  for (const [name, p] of Object.entries(PLACES)) assert.ok(roomsAt(M, Math.max(-15.9, Math.min(15.9, p.pos[0])), p.pos[1] - 0.9, p.pos[2]).length > 0, name);
});

test('the plan is well formed', () => {
  const ids = new Set();
  for (const r of M.rooms) {
    assert.ok(!ids.has(r.id), 'room ids are unique'); ids.add(r.id);
    assert.ok(r.name && r.label && (r.rect || r.poly), r.id);
    assert.ok(inShape(r, r.label[0], r.label[1]), `${r.id}: its label sits inside it`);
    assert.ok(r.level >= 0 && r.level < M.levels.length);
  }
  const b = boundsOf(M);
  assert.deepEqual([b.x0, b.z0, b.x1, b.z1], [-16.6, -22.6, 16.6, 22.6]);
});

test('fitting the plan on the sheet keeps its shape and centres it', () => {
  const b = { x0: -10, z0: -20, x1: 10, z1: 20 };
  const f = fitPlan(b, 100, 50, 400, 400);
  assert.equal(f.s, 10, 'the tall side decides the scale');
  assert.equal(f.px(-10), 200); assert.equal(f.px(10), 400);
  assert.equal(f.py(-20), 50); assert.equal(f.py(20), 450);
  assert.equal(scaleBar(33), 5);
  assert.equal(scaleBar(130), 20);
});

test('the heading arrow: north is up, west is left', () => {
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
  assert.ok(near(headingOnMap(0), [-0, -1]));
  assert.ok(near(headingOnMap(Math.PI / 2), [-1, -6.123233995736766e-17]));
  assert.ok(near(headingOnMap(Math.PI), [-1.2246467991473532e-16, 1]));
});

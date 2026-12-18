// Drawing only what can be seen (src/engine/cells.js) on the Kursaal, built in Node with stand-in
// materials: from the portico the hall is not drawn, from the stage the street is not, and the
// parts left out still cast the sun's shadow where it can fall in sight.
// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildKursaal } from '../../src/world/zones/kursaal.js';
import { decide, screenRect, cellAt, onScreen, clusterTris } from '../../src/engine/cells.js';

const fakeMats = () => new Proxy({}, { get(t, k) { if (typeof k !== 'string') return undefined; if (!t[k]) { t[k] = new THREE.MeshStandardMaterial(); t[k].name = k; t[k].userData.texScale = 1; } return t[k]; } });
const zone = buildKursaal(fakeMats(), { detail: 0 });
zone.group.updateMatrixWorld(true);
zone.cullables = [];
zone.full.traverse((o) => { if (o.isMesh && o.userData.region) zone.cullables.push(o); });

// per region, what happens to its meshes: 'draw', 'shadow' (only its shadow), 'off', 'noshadow'
function view(mark) {
  const m = zone.marks[mark], cam = new THREE.PerspectiveCamera(74, 16 / 9, 0.08, 3000);
  cam.position.fromArray(m.pos); cam.lookAt(...m.look); cam.updateMatrixWorld(true);
  const how = decide(zone, cam), by = {}, casting = {};
  for (const o of zone.cullables) {
    const r = o.userData.region, h = how.get(o) || 'draw';
    (by[r] = by[r] || new Set()).add(h);
    if (o.castShadow) (casting[r] = casting[r] || new Set()).add(h);
  }
  return { ...by, casting };
}

test('every region of the Kursaal belongs to a room, and the bookmarks stand in rooms', () => {
  const named = new Set(zone.cells.flatMap((c) => c.regions));
  for (const o of zone.cullables) assert.ok(named.has(o.userData.region), o.userData.region);
  for (const mark of ['portico', 'vestibule', 'foyer', 'stair', 'stalls', 'fromStage', 'dressCircle', 'pit', 'flyGrid', 'organ']) {
    assert.ok(cellAt(zone.cells, new THREE.Vector3(...zone.marks[mark].pos)), mark);
  }
});

test('from the portico the hall is neither drawn nor shadowed; the street is drawn', () => {
  const by = view('portico');
  for (const r of ['seats', 'stage', 'fly']) assert.deepEqual([...by[r]], ['off'], r);
  assert.ok(by.street.has('draw'));
});

test('from the stage the auditorium is drawn; the front casts no shadow into the hall', () => {
  const by = view('fromStage');
  assert.ok(by.seats.has('draw') && by.house.has('draw'));
  // (the foyer shows through the doors at the back of the stalls, so a little of it is drawn)
  for (const r of ['street', 'vestibule', 'foyer']) assert.ok(!by.casting[r].has('shadow') && !by.casting[r].has('draw'), r);
  assert.deepEqual([...by.vestibule], ['off']);
});

test('a doorway right in front covers the whole screen, a far one a small part of it', () => {
  const cam = new THREE.PerspectiveCamera(74, 1, 0.1, 100); cam.updateMatrixWorld(true);
  const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const near = screenRect([[-1, -1, -0.05], [1, -1, -0.05], [1, 1, -0.05], [-1, 1, -0.05]], vp);
  assert.ok(near[0] <= -1 && near[1] <= -1 && near[2] >= 1 && near[3] >= 1);
  const r = screenRect([[-1, -1, -10], [1, -1, -10], [1, 1, -10], [-1, 1, -10]], vp);
  assert.ok(r[0] > -0.2 && r[2] < 0.2 && r[1] > -0.2 && r[3] < 0.2);
});

test('standing in a doorway, looking along the wall, the room behind it is still drawn', () => {
  const cam = new THREE.PerspectiveCamera(74, 16 / 9, 0.08, 3000);
  cam.position.set(8, 1.62, -86.4); cam.lookAt(0, 1.62, -86.4); cam.updateMatrixWorld(true);   // (in the foyer, just)
  const how = decide(zone, cam);
  assert.ok(zone.cullables.some((o) => o.userData.region === 'seats' && !how.has(o)));
});

test('a small thing without a part is drawn with the room it stands in', () => {
  const box = (x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1)); m.position.set(x, y, z); zone.group.add(m); m.updateMatrixWorld(true); return m; };
  const onStage = box(-10.9, 1.5, -115.4), onSteps = box(1, 0.2, -60);
  const big = new THREE.Mesh(new THREE.BoxGeometry(20, 0.1, 20)); big.position.set(0, 0, -100); zone.group.add(big); big.updateMatrixWorld(true);
  try {
    const at = (mark) => {
      const m = zone.marks[mark], cam = new THREE.PerspectiveCamera(74, 16 / 9, 0.08, 3000);
      cam.position.fromArray(m.pos); cam.lookAt(...m.look); cam.updateMatrixWorld(true);
      return decide(zone, cam);
    };
    const fromPortico = at('portico');
    assert.equal(fromPortico.get(onStage), 'off');
    assert.equal(fromPortico.get(onSteps), undefined);
    assert.equal(fromPortico.get(big), undefined, 'big things are left alone');
    assert.equal(at('wings').get(onStage), undefined);
  } finally { zone.group.remove(onStage, onSteps, big); }
});

test('a wall behind and beside the camera is not on screen; one ahead is', () => {
  const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 3000);
  cam.position.set(0.6, 1.62, 31.5); cam.lookAt(0, 2.6, 24); cam.updateMatrixWorld();
  const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const wall = (z) => [[-10.3, -0.1, z], [10.3, -0.1, z], [10.3, 12, z], [-10.3, 12, z]];
  assert.equal(onScreen(wall(32.6), vp), false);   // the entrance hall's south wall, 1.1 m behind
  assert.equal(onScreen(wall(22.3), vp), true);    // its north wall, ahead
});

test('coarse shadow stand-ins keep a flat wall flat and drop what shrinks to nothing', () => {
  // a 2 m wall square (two triangles) and a 2 cm sliver that fits inside one 5 cm cell
  const pos = [0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 0, 0, 2, 2, 0, 0, 2, 0, 1.001, 1.001, 0.5, 1.02, 1.001, 0.5, 1.001, 1.02, 0.5];
  const out = clusterTris(pos, 0.05);
  assert.equal(out.length, 18);                    // the wall's two triangles, no sliver
  for (let i = 2; i < out.length; i += 3) assert.equal(out[i], 0);
});

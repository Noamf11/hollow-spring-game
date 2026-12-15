// Checks of the construction kit (src/world/kit): that surfaces face the right way, that floor
// pieces tile without gaps or overlaps, that wall faces know left from right, and that the
// columns block exactly as much floor as they look like they do. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sweep, lathe, profileNormals } from '../../src/world/kit/geom.js';
import { ZoneBuilder } from '../../src/world/kit/builder.js';
import { PROFILES, columnParts, coffers, wallFace, terrazzoField, inlaidBand, area2 } from '../../src/world/kit/ornament.js';
import { TUNING } from '../../src/tuning.js';

// Stand-in materials: the builder only needs a name, a texture size and two flags.
function fakeMats() {
  return new Proxy({}, {
    get(t, k) {
      if (typeof k !== 'string') return undefined;
      if (!t[k]) {
        const m = new THREE.MeshStandardMaterial(); m.name = k; m.userData.texScale = 1;
        m.vertexColors = k === 'terrazzo'; m.userData.wet = k === 'terrazzo';
        t[k] = m;
      }
      return t[k];
    },
  });
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// signed volume of a closed triangle mesh: positive when its faces point outward
function volume(pos) {
  let v = 0;
  for (let i = 0; i < pos.length; i += 9) {
    const a = V(pos[i], pos[i + 1], pos[i + 2]), b = V(pos[i + 3], pos[i + 4], pos[i + 5]), c = V(pos[i + 6], pos[i + 7], pos[i + 8]);
    v += a.dot(b.clone().cross(c)) / 6;
  }
  return v;
}
// every triangle of a bucket: [area seen from above (signed: + when it faces up), normal y]
function floorTris(b, key) {
  const out = [], bk = b.buckets.get(key);
  for (const pos of bk.pos) for (let i = 0; i < pos.length; i += 9) {
    const ux = pos[i + 3] - pos[i], uz = pos[i + 5] - pos[i + 2], vx = pos[i + 6] - pos[i], vz = pos[i + 8] - pos[i + 2];
    out.push((uz * vx - ux * vz) / 2);   // y of (u x v) / 2
  }
  return out;
}

test('profile normals point out of the solid side, whichever way the profile was drawn', () => {
  // a skirting: [out from the wall, up]; its front face (a = 0.035) must face +a
  const p = PROFILES.skirting, n = profileNormals(p);
  assert.ok(n[1][0][0] > 0.99, 'front face of the skirting faces out of the wall');
  // drawn the other way: the front face is the second-last segment; its foot end (next to the
  // sharp corner at the floor, so not smoothed) must face out too
  const r = p.slice().reverse(), nr = profileNormals(r);
  assert.ok(nr[nr.length - 2][1][0] > 0.99, 'the same profile drawn the other way still faces out');
});

test('a swept bar and a lathe are closed solids with outward faces', () => {
  const box = [[0, 0], [0.05, 0], [0.05, 0.04], [0, 0.04], [0, 0]];
  for (const flip of [false, true]) {
    const g = sweep(box, [V(0, 0, 0), V(1, 0, 0)], { up: V(0, 1, 0), caps: true, flip });
    const vol = volume(g.attributes.position.array);
    assert.ok(Math.abs(vol - 0.002) < 1e-4, `bar volume ${vol} (flip ${flip})`);
  }
  // a cylinder of radius 0.1, 1 m tall: every normal points away from the axis
  const g = lathe([[0.1, 0], [0.1, 1]], 16), P = g.attributes.position, N = g.attributes.normal;
  for (let i = 0; i < P.count; i++) assert.ok(P.getX(i) * N.getX(i) + P.getZ(i) * N.getZ(i) > 0);
});

test('floor rings and patches face up', () => {
  const b = new ZoneBuilder('t', fakeMats());
  b.ring(-2, -3, 2, 3, 0.5, 0, 'terrazzo');
  b.patch([[0, 0], [1, 0], [1, 1], [0, 1]], 0, 'terrazzo', { holes: [[[0.3, 0.3], [0.6, 0.3], [0.6, 0.6], [0.3, 0.6]]] });
  b.patch([[0, 0], [0, 1], [1, 1], [1, 0]], 0, 'terrazzo');   // drawn the other way round
  for (const a of floorTris(b, 'terrazzo')) assert.ok(a > 0, 'triangle faces up');
  for (const nor of b.buckets.get('terrazzo').nor) for (let i = 1; i < nor.length; i += 3) assert.ok(nor[i] > 0.99);
});

test('a terrazzo field tiles its rectangle exactly: no gaps, no overlaps, a middle panel', () => {
  const b = new ZoneBuilder('t', fakeMats());
  const tints = { margin: [1, 1, 1], frame: [1, 1, 1], field: [[1, 1, 1], [1, 1, 1]], band: [1, 1, 1], diamond: [1, 1, 1], star: [1, 1, 1] };
  const r = terrazzoField(b, 9.65, -19.1, 16, -13.9, 0, { tints });
  assert.equal(r.nx % 2, 1); assert.equal(r.nz % 2, 1);
  assert.ok(r.nx >= 3 && r.nz >= 3, 'a 6 x 5 m bay is cut into panels');
  const area = floorTris(b, 'terrazzo').reduce((s, a) => s + a, 0);
  assert.ok(Math.abs(area - 6.35 * 5.2) < 1e-3, `area ${area} = ${6.35 * 5.2}`);
});

test('an inlaid band covers exactly the ring it stands for', () => {
  const b = new ZoneBuilder('t', fakeMats());
  const r = inlaidBand(b, -7.39, -14.39, 7.39, 14.39, 0.56, 0, { tints: { field: [1, 1, 1], inlay: [[1, 1, 1], [1, 1, 1]] }, wet: [1, 0] });
  assert.ok(r.nx > 10 && r.nz > 20);
  const area = floorTris(b, 'terrazzo').reduce((s, a) => s + a, 0), want = (14.78 + 1.12) * (28.78 + 1.12) - 14.78 * 28.78;
  assert.ok(Math.abs(area - want) < 1e-3, `area ${area} = ${want}`);
  // wet at the inner edge, dry at the outer
  const w = b.buckets.get('terrazzo').wet.filter(Boolean);
  assert.ok(w.some((a) => a.some((x) => x > 0.99)) && w.some((a) => a.some((x) => x < 0.01)));
});

test('wallFace knows which way is right, seen from the room', () => {
  const b = new ZoneBuilder('t', fakeMats());
  for (const axis of ['x', 'z']) for (const f of [1, -1]) {
    const F = wallFace(b, axis, 0, f);
    const along = F.P(1, 0).sub(F.P(0, 0));
    const look = F.n.clone().negate();                    // standing in the room, looking at the wall
    const right = look.clone().cross(V(0, 1, 0));
    assert.equal(along.dot(right) > 0, F.right, `axis ${axis} f ${f}`);
  }
  assert.ok(area2([[0, 0], [1, 0], [1, 1]]) > 0 && area2([[0, 0], [1, 1], [1, 0]]) < 0);
});

test('coffers: centers, and a design per coffer', () => {
  const b = new ZoneBuilder('t', fakeMats());
  const c = coffers(b, { x0: 0, x1: 3, z0: 0, z1: 2, y: 5, nx: 3, nz: 2 });
  assert.equal(c.length, 6);
  assert.deepEqual(c[0], [0.5, 0.5]);
  assert.equal(coffers.cell(1, 0, 3), 0, 'the middle of a row of three gets the wreath');
  assert.notEqual(coffers.cell(0, 0, 2), coffers.cell(1, 0, 2), 'neighbours alternate');
  assert.equal(coffers.cell(0, 0, 3, true), 3, 'a lost coffer');
  // every panel's texture stays inside one cell of the sheet
  for (const uv of b.buckets.get('coffer').uv) for (let i = 0; i < uv.length; i += 12) {
    const u = [uv[i], uv[i + 2], uv[i + 4], uv[i + 6], uv[i + 8], uv[i + 10]], v = [uv[i + 1], uv[i + 3], uv[i + 5], uv[i + 7], uv[i + 9], uv[i + 11]];
    assert.equal(new Set(u.map((x) => Math.floor(x * 2))).size, 1); assert.equal(new Set(v.map((x) => Math.floor(x * 2))).size, 1);
  }
});

test('a column on a pedestal blocks the pedestal, and the hall arcade leaves room to walk', () => {
  const r = 0.34, ped = columnParts({ r, h: 3, pedestal: 0.45 }).pedHalf;
  assert.ok(Math.abs(ped - Math.max(r * 1.35 * 1.02, r * 1.45)) < 1e-9);
  const b = new ZoneBuilder('t', fakeMats());
  b.column(9, -13.75, 0, 3, { r, pedestal: 0.45 });
  b.box(-1, -1, -1, -0.9, -0.9, -0.9, 'stone');   // (the zone needs something visible)
  const z = b.build(), box = new THREE.Box3();
  z.bvh.getBoundingBox(box);
  assert.ok(Math.abs(box.max.x - (9 + ped)) < 1e-4 && Math.abs(box.min.z - (-13.75 - ped)) < 1e-4, 'the pedestal is solid to its edge');
  // between two columns of the arcade (5.5 m apart) a player fits through with room to spare
  assert.ok(5.5 - 2 * ped > 2 * TUNING.player.radius + 3);
  // the walk past the column at the dais corner (x 7.4, see tests/e2e/movement.js) clears it
  assert.ok(9 - ped - 7.4 > TUNING.player.radius);
});

test('stairs: a curtail step and a newel at the foot of the rail; rail panels are not sheared', () => {
  const b = new ZoneBuilder('t', fakeMats());
  const nw = b.stairs({ x: 0, y: 0, z: 0, dir: '-z', steps: 10, rise: 0.17, run: 0.29, w: 2, mat: 'marble', curtail: -1 });
  assert.ok(Math.abs(nw[0] + 0.98) < 1e-9 && Math.abs(nw[1] - 0.17) < 1e-9 && nw[2] < 0 && nw[2] > -0.3);
  b.rail([nw, [nw[0], 1.7, -2.7]], 0, { h: 0.95, newel: true });
  let newels = 0;
  for (const e of b.insts.values()) {
    for (const m of e.matrices) {
      const X = V(), Y = V(), Z = V(); m.extractBasis(X, Y, Z);
      assert.ok(Math.abs(X.dot(Y)) < 1e-6 && Math.abs(Y.dot(Z)) < 1e-6 && Math.abs(X.dot(Z)) < 1e-6, 'an instance is only turned and stretched');
    }
    if (e.geo.attributes.position.count > 0 && Math.abs(e.matrices[0].elements[12] - nw[0]) < 1e-9 && Math.abs(e.matrices[0].elements[14] - nw[2]) < 1e-9) newels++;
  }
  assert.ok(newels >= 1, 'a post stands on the curtail step');
  assert.equal(b.stairs({ x: 0, y: 0, z: 0, dir: '+x', steps: 2, mat: 'marble' }), null);
});

test('mesh names are <zone>:<material>; decals and shadows are flags', () => {
  const b = new ZoneBuilder('z', fakeMats());
  b.box(0, 0, 0, 1, 1, 1, 'stone'); b.box(2, 0, 0, 3, 1, 1, 'stone', { shadow: false });
  b.decal([0, 0, 0], [0, 1, 0], 1, 1, [0, 0]);
  b.rail([[0, 0], [2, 0]], 0);
  const z = b.build(), names = z.full.children.map((m) => m.name);
  for (const n of names) assert.match(n, /^z:[A-Za-z]+$/);
  const decal = z.full.children.find((m) => m.name === 'z:decal');
  assert.ok(decal.userData.decal && decal.userData.noShadow);
  assert.ok(z.full.children.some((m) => m.name === 'z:stone' && m.userData.noShadow) && z.full.children.some((m) => m.name === 'z:stone' && !m.userData.noShadow));
});

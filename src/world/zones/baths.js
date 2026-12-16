// The baths seen from outside (zone `baths`, docs/town.md section 2) and the roofs the rooftop
// route runs over (section 4).
//
// The baths block wraps round the Great Hall (greatHall.js, not rebuilt here): the steam wing on
// its west side (x -38..-16.6), the boiler house and laundry to the south-west, the entrance hall's
// block on the street (its inside is bathsEntrance.js), the offices and the 1958 wave hall on the
// east. This zone builds only their outsides and their roofs; the rooms inside the wings are P4's,
// and their windows show dark rooms behind the glass.
//
// The roofs, in the order the route crosses them (every number in town.layout.js):
//   the steam wing's north parapet coping (y 6.0), climbed from the colonnade's roof walk (y 4.6);
//   the steam wing's lead roof (y 5.4) with its duckboards, three glass domes (the middle one
//   broken, a wire mesh over it), the collapsed bay z 4..8.5 (a slick trough 1.5 m deep) crossed
//   on the west coping or on the flashing ledge against the Great Hall's wall (y 5.6);
//   the water tank (lid y 7.4, token t5) and two chimney stacks;
//   the boiler house's parapet coping (y 7.4) and its roof (y 6.8), the tall chimney, and the open
//   gate in the south parapet onto the footbridge's roof (the street zone's).
//
// Cells: everything below 4 m is built in region 'low', the rest in 'high' (T.cellSplitY): the
// town draws only `high` from far away (docs/town.md section 8).
import * as THREE from 'three';
import { ZoneBuilder } from '../kit/builder.js';
import { wallFace, PROFILES } from '../kit/ornament.js';
import * as wear from '../kit/wear.js';
import { T, MARKS } from './town.layout.js';
import { facade, darkBehind, coping, leadRolls, runs, SPLIT } from './baths.kit.js';
import { buildHallWrap } from './baths.hall.js';
import { buildBoilerHouse } from './baths.boiler.js';
import { buildStreetFront } from './baths.front.js';
import { rng } from '../../util.js';

const Y0 = T.y.street;                       // -0.9: the square, the lane, the street
const S = T.roofs.steamWing;                 // the steam wing and its roof
const H = T.greatHall;                       // the Great Hall's outer walls

export function buildBaths(mats) {
  const b = new ZoneBuilder('baths', mats);
  const rnd = rng(1910);
  steamWing(b, rnd);
  steamRoof(b, rnd);
  domes(b, rnd);
  collapsedBay(b, rnd);
  roofThings(b, rnd);
  buildBoilerHouse(b, rnd);
  buildHallWrap(b, rnd);
  buildStreetFront(b, rnd);
  serviceLane(b, rnd);
  b.region = null;

  // shader wear: dust on every upward face, the old flood line on the lane's walls
  wear.dust(b, 0.45);

  // ---------------------------------------------------------------- light and bookmarks
  // Probes over the roofs and the lane (the outside is open: few probes, far apart).
  b.gi = { min: [-46, -1.5, -24], max: [12, 16, 34], res: [10, 5, 10] };
  b.env = { pos: [-27, 7.5, 6], min: [-60, -1, -60], max: [40, 40, 60] };
  b.bake = { times: { golden: 0, dusk: 2 }, time: 0, glass: 1 };

  b.spawns.start = { pos: [-33.0, S.y + 0.05, -20.6], yaw: Math.PI };            // on the steam wing roof, facing south
  b.spawns.roofEdge = { pos: [-35.0, T.roofs.colonnadeWalk.y + 0.05, -23.3], yaw: Math.PI };   // the colonnade's roof walk at its south end
  b.marks.steamRoof = { pos: [-33.2, S.y + 1.62, -20.4], look: [-23.5, 6.4, 6] };
  b.marks.dome = { pos: [-23.6, S.y + 1.62, -1.6], look: [-27.3, 3.0, 0.4] };
  b.marks.ledge = { pos: [-16.97, S.ledge.y + 1.62, 2.2], look: [-16.2, 6.9, 9.5] };
  b.marks.chimney = { pos: [-24.6, T.roofs.boilerHouse.y + 1.62, 25.0], look: [-28, 22, 27.6] };
  b.marks.lane = { pos: [-41.0, Y0 + 1.62, -16.0], look: [-37.6, 3.5, 6] };
  b.marks.tank = { pos: [-30.6, S.y + 1.62, 10.4], look: [-34, 7.0, 14] };

  const zone = b.build();
  zone.title = 'the roofs of the baths';
  zone.areas = T.areas.baths;
  zone.neighbors = (T.neighbors.baths || []).slice();
  return zone;
}

// ------------------------------------------------------------------ the steam wing's walls
// Cream sandstone on a moulded plinth, tall round-headed windows of obscured glass (steam rooms
// behind), a string course, a cornice, and a parapet with a 0.45 m coping you can walk along.
function steamWing(b, rnd) {
  const tN = 0.6, cw = S.copingW, parTop = S.coping - 0.12;
  const win = (c) => ({ c, w: 1.7, y: 0.95, h: 2.15, arch: true, rise: 0.75, fill: 'window' });   // top 3.85 (below the cell cut)
  // north wall, on the square (the colonnade's south end covers x -38..-32 up to its roof walk)
  const nx = [-29.4, -24.8, -20.2];
  facade(b, { axis: 'x', at: S.z0 + tN / 2, s0: S.x0, s1: S.x1, y0: Y0, y1: S.y, t: tN, mat: 'bathStone', openings: nx.map(win), face: -1 });
  for (const x of nx) darkBehind(b, 'x', S.z0 + tN, x, 1.7, 0.95, 2.9, -1, 0.1);
  // west wall, on the service lane
  const wz = [-18, -9, 0, 9, 18];
  facade(b, { axis: 'z', at: S.x0 + tN / 2, s0: S.z0, s1: S.z1, y0: Y0, y1: S.y, t: tN, mat: 'bathStone', openings: wz.map(win), face: -1 });
  for (const z of wz) darkBehind(b, 'z', S.x0 + tN, z, 1.7, 0.95, 2.9, -1, 0.1);

  b.region = 'high';
  // parapets: 0.45 thick, from the roof to the coping
  b.box(S.x0, S.y, S.z0, S.x1, parTop, S.z0 + cw, 'bathStone', { bevel: 0 });
  b.box(S.x0, S.y, S.z0 + cw, S.x0 + cw, parTop, S.z1, 'bathStone', { bevel: 0 });
  coping(b, 'x', S.z0, S.z0 + cw, S.x0, S.x1, S.coping, { out: -1 });
  coping(b, 'z', S.x0, S.x0 + cw, S.z0 + cw, S.z1, S.coping, { out: -1 });
  // mouldings: plinth, string course under the windows' heads, the cornice under the parapet
  const N = wallFace(b, 'x', S.z0, -1), W = wallFace(b, 'z', S.x0, -1);
  b.region = 'low';
  N.box(S.x0, Y0, S.x1, 0.05, 0, 0.07, 'bathDress', { collide: true });
  W.box(S.z0, Y0, S.z1, 0.05, 0, 0.07, 'bathDress', { collide: true });
  N.moulding(PROFILES.string, S.x0, S.x1, 0.05, 'bathDress'); W.moulding(PROFILES.string, S.z0, S.z1, 0.05, 'bathDress');
  b.region = 'high';
  N.moulding(PROFILES.string, S.x0, S.x1, 4.2, 'bathDress'); W.moulding(PROFILES.string, S.z0, S.z1, 4.2, 'bathDress');
  N.moulding(PROFILES.cornice, S.x0, S.x1, S.y - 0.25, 'bathDress'); W.moulding(PROFILES.cornice, S.z0, S.z1, S.y - 0.25, 'bathDress');

  // wear: rain off the cornice and the sills, damp rising from the lane, moss on the north face
  const north = { axis: 'x', at: S.z0 + tN / 2, t: tN, face: -1, s0: S.x0, s1: S.x1, y0: Y0, y1: S.y };
  const west = { axis: 'z', at: S.x0 + tN / 2, t: tN, face: -1, s0: S.z0, s1: S.z1, y0: Y0, y1: S.y };
  b.region = 'low';
  wear.streaksUnder(b, nx.map((x) => wear.under(north, x - 0.85, x + 0.85, 0.95)), { kinds: { drips: 2, wash: 1 }, len: [0.4, 1.0], seed: 3 });
  wear.streaksUnder(b, wz.map((z) => wear.under(west, z - 0.85, z + 0.85, 0.95)), { kinds: { drips: 2, algae: 1 }, len: [0.4, 1.1], seed: 4 });
  wear.damp(b, west, { count: 5, size: [0.8, 1.8], seed: 5 });
  wear.damp(b, north, { count: 3, size: [0.8, 1.6], seed: 6 });
  b.region = 'high';
  wear.streaksUnder(b, [wear.under(north, S.x0 + 6.5, S.x1, S.y - 0.25), wear.under(west, S.z0, S.z1, S.y - 0.25)], { kinds: { drips: 3, wash: 1, algae: 1 }, len: [0.6, 1.8], every: 0.9, wash: true, seed: 7 });
  wear.moss(b, north, { y: S.y - 0.3, count: 6, seed: 8 });
}

// ------------------------------------------------------------------ the steam wing's roof
// Lead on boards, laid in bays between wooden rolls; duckboards for the men who cleaned the domes.
// The roof is cut where the three domes stand (square stone kerbs) and where a bay collapsed.
function steamRoof(b, rnd) {
  b.region = 'high';
  const D = S.domes, k = D.r + 0.35;       // the domes' square kerbs reach k from their centres
  const xi0 = S.x0 + S.copingW, xi1 = S.x1;  // inside the west parapet .. the Great Hall's wall
  const zi0 = S.z0 + S.copingW, zi1 = S.z1;
  const holes = D.z.map((z) => [D.x - k, z - k, D.x + k, z + k]);
  const bay = [xi0, S.collapsed.z0, S.ledge.x0, S.collapsed.z1];
  // the slab, in pieces round the holes (solid; you walk on its top at S.y)
  const zCuts = [zi0, ...D.z.flatMap((z) => [z - k, z + k]), S.collapsed.z0, S.collapsed.z1, zi1].sort((p, q) => p - q);
  for (let i = 0; i < zCuts.length - 1; i++) {
    const za = zCuts[i], zb = zCuts[i + 1], zm = (za + zb) / 2;
    if (zb - za < 1e-3) continue;
    const inBay = zm > S.collapsed.z0 && zm < S.collapsed.z1;
    const dome = holes.find((h) => zm > h[1] && zm < h[3]);
    const xs = inBay ? [[S.ledge.x0, xi1]] : dome ? [[xi0, dome[0]], [dome[2], xi1]] : [[xi0, xi1]];
    for (const [xa, xc] of xs) {
      if (inBay) continue;            // the flashing ledge is built on its own (below)
      b.box(xa, S.y - 0.35, za, xc, S.y, zb, 'bathLead', { bevel: 0 });
    }
  }
  // lead rolls running north-south every 0.75 m, round the holes
  leadRolls(b, xi0, zi0, S.ledge.x0, zi1, S.y, { along: 'z', skip: [...holes, bay] });
  // the flashing ledge against the Great Hall's wall: 0.4 m wide, 0.2 m above the roof, all along
  b.box(S.ledge.x0, S.y - 0.35, zi0, S.ledge.x1, S.ledge.y, zi1, 'bathLead', { bevel: 0.01 });
  // where the flashing turns up the hall's wall (a lead apron 0.3 m high)
  b.box(S.ledge.x1 - 0.02, S.ledge.y, zi0, S.ledge.x1, S.ledge.y + 0.3, zi1, 'bathLead', { bevel: 0, collide: false, shadow: false });

  // duckboards: from where the route comes over the north parapet south to the collapsed bay, and
  // from beyond it to the boiler house's wall; a second run along the hall's side to the ledge
  const duck = (x, za, zb, w = 0.7) => {
    b.box(x - w / 2, S.y, za, x + w / 2, S.y + 0.03, zb, 'bathBoards', { bevel: 0, shadow: false });   // runners (also what you walk on)
    for (let z = za + 0.06; z < zb - 0.05; z += 0.16) b.box(x - w / 2, S.y + 0.03, z, x + w / 2, S.y + 0.055, z + 0.11, 'bathBoards', { bevel: 0, collide: false, shadow: false });
  };
  duck(-33.2, zi0 + 0.6, S.collapsed.z0 - 0.4);
  duck(-31.3, S.collapsed.z1 + 0.4, zi1 - 0.5);
  duck(-18.4, zi0 + 0.6, -15.6); duck(-18.4, -8.4, -3.6); duck(-18.4, 3.6, S.collapsed.z0 - 0.2);
  duck(-18.4, S.collapsed.z1 + 0.2, 8.4); duck(-18.4, 15.6, zi1 - 0.5);

  // wear on the roof: puddle rings and grime in the hollows, moss in the corners by the parapet
  wear.floor(b, [xi0 + 0.4, zi0 + 0.4, xi1 - 0.6, S.collapsed.z0 - 0.4], S.y + 0.002, { count: 9, kinds: { ring: 3, blotch: 2, damp: 2 }, size: [0.7, 1.8], seed: 31 });
  wear.floor(b, [xi0 + 0.4, S.collapsed.z1 + 0.4, xi1 - 0.6, zi1 - 0.4], S.y + 0.002, { count: 8, kinds: { ring: 3, blotch: 2, damp: 2 }, size: [0.7, 1.8], seed: 32 });
  for (const [x, z] of [[xi0 + 0.5, zi0 + 0.5], [xi0 + 0.6, zi1 - 0.6], [xi0 + 0.5, -3.2], [xi1 - 0.7, zi0 + 0.6]]) wear.decal(b, [x, S.y + 0.004, z], [0, 1, 0], 1.3, 1.1, 'moss', { rot: rnd() * 6 });
}

// ------------------------------------------------------------------ the three glass domes
// Each sits on a square stone kerb (0.6 m high: its top at the coping's height, 6.0). The glass is
// a shallow cap rising to 7.6 on sixteen iron ribs. The middle one lost its glass years ago: a wire
// safety mesh is stretched over the hole at the kerb's top, and steam from the warm room below
// drifts up through it.
function domes(b, rnd) {
  b.region = 'high';
  const D = S.domes, k = D.r + 0.35, top = S.coping, rise = D.crown - top, rb = D.r - 0.05;
  const Rs = (rb * rb + rise * rise) / (2 * rise), cy = D.crown - Rs, th = Math.acos((top - cy) / Rs);
  const ribGeo = b.cached('domeRib', () => {
    const pts = []; for (let i = 0; i <= 14; i++) { const a = (th * i) / 14; pts.push([Math.sin(a) * Rs, cy + Math.cos(a) * Rs]); }
    return pts;
  });
  D.z.forEach((z, i) => {
    const broken = i === 1, x = D.x;
    // kerb: four stone walls round the hole, the top flat from the square's edge to the glass
    b.box(x - k, S.y - 0.35, z - k, x + k, top, z - D.r, 'bathDress', { bevel: 0.015 });
    b.box(x - k, S.y - 0.35, z + D.r, x + k, top, z + k, 'bathDress', { bevel: 0.015 });
    b.box(x - k, S.y - 0.35, z - D.r, x - D.r, top, z + D.r, 'bathDress', { bevel: 0.015 });
    b.box(x + D.r, S.y - 0.35, z - D.r, x + k, top, z + D.r, 'bathDress', { bevel: 0.015 });
    // the corners between the square and the circle of glass: a lead skirt, solid
    const circle = []; for (let j = 0; j < 32; j++) { const a = (j / 32) * Math.PI * 2; circle.push([x + Math.cos(a) * rb, z + Math.sin(a) * rb]); }
    b.patch([[x - D.r, z - D.r], [x + D.r, z - D.r], [x + D.r, z + D.r], [x - D.r, z + D.r]], top - 0.01, 'bathLead', { holes: [circle] });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.solid(x + sx * 2.25, top - 0.15, z + sz * 2.25, x + sx * D.r, top - 0.01, z + sz * D.r);
    // the base ring and the ribs
    b.add(new THREE.TorusGeometry(rb, 0.05, 6, 40).rotateX(Math.PI / 2).translate(x, top + 0.03, z), 'bathIron', { collide: false, proxy: false });
    const ribs = broken ? [0, 1, 3, 4, 6, 9, 10, 12, 14] : [...Array(16).keys()];
    const tee = [[-0.03, 0], [0.03, 0], [0.03, 0.012], [0.008, 0.012], [0.008, 0.07], [-0.008, 0.07], [-0.008, 0.012], [-0.03, 0.012]];
    for (const j of ribs) {
      const a = (j / 16) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      // a broken dome's ribs end short, bent where the glass came down
      const n = broken && j % 3 === 0 ? 9 : ribGeo.length;
      const path = ribGeo.slice(0, n).map(([r, y]) => new THREE.Vector3(x + ca * r, y + 0.005, z + sa * r));
      b.sweep(tee, path.reverse(), 'bathIron', { up: new THREE.Vector3(-ca, 0, -sa).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0), shadow: true });
    }
    // crown: a cast-iron ring and finial
    if (!broken) {
      b.add(new THREE.TorusGeometry(0.32, 0.04, 6, 20).rotateX(Math.PI / 2).translate(x, D.crown - 0.01, z), 'bathIron', { collide: false, proxy: false });
      b.cyl(x, D.crown - 0.02, z, 0.06, 0.35, 'bathIron', { rTop: 0.02, seg: 8, collide: false });
      b.sphere(x, D.crown + 0.35, z, 0.07, 'bathIron', { seg: 10 });
      // the glass: a cap of the sphere, two panes missing (a dark hole each, edges of shards)
      const g = new THREE.SphereGeometry(Rs, 32, 7, 0, Math.PI * 2, 0, th);
      const pos = g.attributes.position, keep = [];
      const idx = g.index.array;
      for (let t = 0; t < idx.length; t += 3) {
        const p = [0, 1, 2].map((q) => new THREE.Vector3().fromBufferAttribute(pos, idx[t + q]));
        const m = p[0].clone().add(p[1]).add(p[2]).multiplyScalar(1 / 3);
        const az = Math.atan2(m.z, m.x), el = m.y / Rs;
        const hole = (Math.abs(az - (i ? 2.1 : -0.7)) < 0.2 && el > 0.82 && el < 0.92) || (Math.abs(az - (i ? -2.6 : 1.6)) < 0.18 && el > 0.9 && el < 0.97);
        if (!hole) keep.push(idx[t], idx[t + 1], idx[t + 2]);
      }
      g.setIndex(keep);
      g.translate(x, cy, z);
      const uv = g.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setXY(q, uv.getX(q) * 6, uv.getY(q) * 2);
      b.add(g, 'glass', { uv: 'keep', collide: false, proxy: false });
      // solid: a low cap the player slides off (you cannot walk on the glass)
      const c = new THREE.SphereGeometry(Rs, 12, 4, 0, Math.PI * 2, 0, th).translate(x, cy, z);
      b.col.push(new Float32Array(c.toNonIndexed().attributes.position.array));
    } else {
      // the wire mesh over the hole, stretched from the kerb: walkable
      b.add(new THREE.CircleGeometry(rb, 32).rotateX(-Math.PI / 2).translate(x, top - 0.02, z), 'bathMesh', { collide: false, proxy: false });
      b.solid(x - D.r, top - 0.05, z - D.r, x + D.r, top - 0.02, z + D.r);
      // a few shards still in the base ring
      for (let j = 0; j < 7; j++) {
        const a = rnd() * Math.PI * 2, w = 0.25 + rnd() * 0.35;
        const sh = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2((rnd() - 0.5) * w, 0.2 + rnd() * 0.4)]);
        const g = new THREE.ShapeGeometry(sh).rotateX(-0.5).rotateY(-a + Math.PI / 2).translate(x + Math.cos(a) * (rb - 0.05), top + 0.04, z + Math.sin(a) * (rb - 0.05));
        b.add(g, 'glass', { collide: false, proxy: false, shadow: false });
      }
      steamRoom(b, x, z, rb);
    }
  });
}

// What you see through the broken dome's mesh: the round steam room below (P4 builds the real
// one), a dark well with a tiled plunge pool far down and the warm water's glow.
function steamRoom(b, x, z, r) {
  const prev = b.region; b.region = 'high';
  const y0 = 0, y1 = S.y - 0.35;
  for (let j = 0; j < 12; j++) {
    const a0 = (j / 12) * Math.PI * 2, a1 = ((j + 1) / 12) * Math.PI * 2;
    const p0 = [x + Math.cos(a0) * (r + 0.1), z + Math.sin(a0) * (r + 0.1)], p1 = [x + Math.cos(a1) * (r + 0.1), z + Math.sin(a1) * (r + 0.1)];
    const g = new THREE.BufferGeometry();
    const P = [p0[0], y0, p0[1], p1[0], y0, p1[1], p1[0], y1, p1[1], p0[0], y0, p0[1], p1[0], y1, p1[1], p0[0], y1, p0[1]];
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
    // (wound so the faces look inward)
    const n = g.attributes.normal; if (n.getX(0) * (x - p0[0]) + n.getZ(0) * (z - p0[1]) < 0) { g.index = null; const a = g.attributes.position.array; for (let q = 0; q < a.length; q += 9) for (let c = 0; c < 3; c++) { const t = a[q + 3 + c]; a[q + 3 + c] = a[q + 6 + c]; a[q + 6 + c] = t; } g.computeVertexNormals(); }
    b.add(g, 'bathTiles', { collide: false, proxy: false, shadow: false });
  }
  b.add(new THREE.CircleGeometry(r + 0.1, 24).rotateX(-Math.PI / 2).translate(x, y0, z), 'bathDark', { collide: false, proxy: false, shadow: false });
  b.add(new THREE.CircleGeometry(1.4, 24).rotateX(-Math.PI / 2).translate(x, y0 + 0.02, z), 'bathTiles', { collide: false, proxy: false, shadow: false });
  b.region = prev;
}

// ------------------------------------------------------------------ the collapsed bay
// z 4..8.5 across the whole roof: the boards rotted, the lead sagged into a steep, slick trough
// 1.5 m deep. You cannot walk its sides (too steep); at the bottom you can climb out at either end
// of a broken joist. Two ways across: along the west coping, or along the flashing ledge.
function collapsedBay(b, rnd) {
  b.region = 'high';
  const C = S.collapsed, x0 = S.x0 + S.copingW, x1 = S.ledge.x0, yb = S.y - C.depth, side = 0.55;
  const zs = [C.z0, C.z0 + side, C.z1 - side, C.z1], ys = [S.y, yb, yb, S.y];
  // solid: the clean section
  for (let i = 0; i < 3; i++) {
    const g = new THREE.BufferGeometry();
    const P = [x0, ys[i], zs[i], x1, ys[i], zs[i], x1, ys[i + 1], zs[i + 1], x0, ys[i], zs[i], x1, ys[i + 1], zs[i + 1], x0, ys[i + 1], zs[i + 1]];
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    b.col.push(new Float32Array(P));
  }
  // seen: the same section, sagging unevenly (a grid of points pushed about by a seeded dice roll)
  const nx = 18, nz = 9, pos = [], nor = [];
  const at = (i, j) => {
    const x = x0 + ((x1 - x0) * i) / nx, t = j / nz;
    const zz = C.z0 + t * (C.z1 - C.z0);
    let y = zz < zs[1] ? S.y - ((zz - zs[0]) / side) * C.depth : zz > zs[2] ? yb + ((zz - zs[2]) / side) * C.depth : yb;
    const edge = i === 0 || i === nx || j === 0 || j === nz;
    if (!edge) y += Math.sin(i * 1.7 + j * 2.3) * 0.05 + (Math.sin(i * 0.6) * 0.08) * (y < S.y - 0.2 ? 1 : 0);
    return [x, Math.min(S.y, y), zz];
  };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = at(i, j), c = at(i + 1, j), d = at(i + 1, j + 1), e = at(i, j + 1);
    for (const tri of [[a, c, d], [a, d, e]]) {
      const u = [tri[1][0] - tri[0][0], tri[1][1] - tri[0][1], tri[1][2] - tri[0][2]], v = [tri[2][0] - tri[0][0], tri[2][1] - tri[0][1], tri[2][2] - tri[0][2]];
      let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      if (n[1] < 0) { n = n.map((q) => -q); tri.reverse(); }
      const l = Math.hypot(...n);
      for (const p of tri) { pos.push(...p); nor.push(n[0] / l, n[1] / l, n[2] / l); }
    }
  }
  b.addArrays(new Float32Array(pos), new Float32Array(nor), 'bathLead', null, [1, 1], true, true);
  // the east end under the flashing ledge: a lead-faced board from the trough up to the ledge
  b.box(x1, yb, C.z0, x1 + 0.05, S.y - 0.35, C.z1, 'bathLead', { bevel: 0 });
  // broken joists still spanning part of the hole, their ends splintered
  for (const [x, l, s] of [[-35.6, 1.4, 1], [-31.9, 1.9, -1], [-27.0, 1.2, 1], [-22.4, 2.2, -1], [-19.1, 0.9, 1]]) {
    const z = s > 0 ? C.z0 : C.z1, dz = s * l;
    b.obox(x, S.y - 0.42 - l * 0.12, z + dz / 2, 0.08, 0.2, Math.abs(dz), 0, 'bathBoards', { collide: false, bevel: 0.01 });
  }
  // rubble and torn boards lying in the bottom; a moss of algae where rain water stands
  for (let i = 0; i < 14; i++) {
    const x = x0 + 0.6 + rnd() * (x1 - x0 - 1.2), z = zs[1] + 0.2 + rnd() * (zs[2] - zs[1] - 0.4), s = 0.2 + rnd() * 0.5;
    b.obox(x, yb + 0.05, z, s * 2.4, 0.03, s * 0.5, rnd() * 6.28, 'bathBoards', { collide: false, bevel: 0, shadow: false });
  }
  wear.floor(b, [x0 + 0.3, zs[1] + 0.1, x1 - 0.3, zs[2] - 0.1], yb + 0.01, { count: 10, kinds: { ring: 2, blotch: 2, damp: 3 }, size: [0.8, 2.0], seed: 41 });
}

// ------------------------------------------------------------------ on the steam wing roof
// The water tank on its iron legs (token t5 on its lid), two chimney stacks, vent pipes, roof
// lights over the corridors, a 1970s television aerial, birch saplings in the gutter by the
// parapet, a bucket and a fallen slate.
function roofThings(b, rnd) {
  b.region = 'high';
  // the water tank: timber staves in iron bands, on four iron legs
  const [tx, tz] = S.tank.pos, hw = 1.2, lid = S.tank.lid, bot = lid - 1.3;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(tx + sx * (hw - 0.05) - 0.07, S.y, tz + sz * (hw - 0.05) - 0.07, tx + sx * (hw - 0.05) + 0.07, bot, tz + sz * (hw - 0.05) + 0.07, 'bathIron', { bevel: 0.005 });
  b.box(tx - hw - 0.05, bot - 0.12, tz - hw - 0.05, tx + hw + 0.05, bot, tz + hw + 0.05, 'bathIron', { bevel: 0.01 });
  b.box(tx - hw, bot, tz - hw, tx + hw, lid - 0.04, tz + hw, 'bathBoards', { bevel: 0.02 });
  for (const y of [bot + 0.25, bot + 0.7, lid - 0.25]) b.box(tx - hw - 0.02, y, tz - hw - 0.02, tx + hw + 0.02, y + 0.06, tz + hw + 0.02, 'bathIron', { collide: false, bevel: 0.005, shadow: false });
  // the lid: boards, one missing; a small hatch
  for (let i = 0; i < 9; i++) {
    if (i === 6) continue;
    const z = tz - hw + 0.02 + i * 0.265;
    b.box(tx - hw - 0.04, lid - 0.04, z, tx + hw + 0.04, lid, z + 0.245, 'bathBoards', { bevel: 0.006 });
  }
  b.solid(tx - hw, lid - 0.06, tz - hw, tx + hw, lid - 0.04, tz + hw);   // (a missing board is no hole for feet)
  b.box(tx - 0.95, lid, tz - 0.9, tx - 0.35, lid + 0.04, tz - 0.3, 'bathIron', { collide: false, bevel: 0.005 });
  b.cyl(tx + hw + 0.1, S.y, tz + 0.6, 0.05, bot - S.y + 0.4, 'bathIron', { seg: 8, collide: false });   // the down pipe to the cisterns
  // two chimney stacks of brick with stone caps and clay pots
  for (const [x, z] of S.chimneys) {
    b.box(x - 0.7, S.y - 0.35, z - 0.45, x + 0.7, 8.25, z + 0.45, 'bathBrick', { bevel: 0.01 });
    b.box(x - 0.78, 8.25, z - 0.53, x + 0.78, 8.42, z + 0.53, 'bathDress', { bevel: 0.015 });
    for (const dx of [-0.42, 0, 0.42]) b.cyl(x + dx, 8.42, z, 0.13, 0.55 + rnd() * 0.15, 'bathBrick', { rTop: 0.1, seg: 10, collide: false });
    b.box(x - 0.72, S.y, z - 0.47, x + 0.72, S.y + 0.25, z + 0.47, 'bathLead', { collide: false, bevel: 0 });     // the lead apron round its foot
    wear.decal(b, [x, 7.7, z - 0.452], [0, 0, -1], 1.2, 1.1, 'blotch', { up: [0, 1, 0], tint: wear.TINT.soot });
  }
  // roof lights over the corridor along the hall: low pitched glass boxes in iron frames
  for (const z of [-19.2, -5.8, 18.6]) skylight(b, -21.6, z, 1.2, 1.8);
  for (const z of [-19.0, -4.6]) skylight(b, -35.8, z + 9.5, 1.0, 1.4);
  // vent pipes with cowls
  for (const [x, z] of [[-36.6, -14.2], [-20.0, -11.0], [-33.6, -2.6], [-20.0, 11.6], [-36.4, 2.5], [-28.6, 19.6], [-23.0, 20.8]]) {
    b.cyl(x, S.y, z, 0.08, 0.95, 'bathIron', { seg: 10, collide: true });
    b.cyl(x, S.y + 0.95, z, 0.16, 0.18, 'bathIron', { rTop: 0.05, seg: 10, collide: false });
  }
  // a 1970s television aerial on a pole lashed to the stack
  const [ax, az] = S.chimneys[0];
  b.cyl(ax + 0.85, 8.0, az, 0.025, 2.6, 'bathIron', { seg: 6, collide: false });
  for (let i = 0; i < 6; i++) b.box(ax + 0.85 - 0.01, 9.6 + i * 0.16, az - 0.45 + i * 0.04, ax + 0.85 + 0.01, 9.615 + i * 0.16, az + 0.45 - i * 0.04, 'bathIron', { collide: false, bevel: 0, shadow: false });
  b.box(ax + 0.85 - 0.6, 10.45, az - 0.01, ax + 0.85 + 0.6, 10.47, az + 0.01, 'bathIron', { collide: false, bevel: 0, shadow: false });
  // birch saplings rooted in the gutter behind the parapet, a bucket, a slate
  for (const [x, z, h] of [[S.x0 + 0.62, -15.4, 1.6], [S.x0 + 0.6, 10.5, 1.1], [-31.0, S.z0 + 0.62, 1.3]]) sapling(b, rnd, x, S.y, z, h);
  b.cyl(-24.6, S.y, -18.8, 0.15, 0.3, 'bathIron', { rTop: 0.17, seg: 12, collide: false, open: true });
  b.obox(-29.4, S.y + 0.01, -6.3, 0.3, 0.012, 0.55, 0.6, 'bathDress', { collide: false, bevel: 0 });
}

function skylight(b, x, z, w, l) {
  const y = S.y, h = 0.5;
  b.box(x - w / 2 - 0.1, y, z - l / 2 - 0.1, x + w / 2 + 0.1, y + 0.25, z + l / 2 + 0.1, 'bathLead', { bevel: 0.01 });
  // two sloping panes meeting at a ridge along z
  for (const s of [-1, 1]) {
    const g = new THREE.PlaneGeometry(Math.hypot(w / 2, h), l).rotateX(-Math.PI / 2).rotateZ(s * Math.atan2(h, w / 2)).translate(x + s * w / 4, y + 0.25 + h / 2, z);
    b.add(g, 'glass', { collide: false, proxy: false, uv: 'keep' });
  }
  b.box(x - 0.025, y + 0.25 + h - 0.03, z - l / 2, x + 0.025, y + 0.25 + h + 0.02, z + l / 2, 'bathIron', { collide: false, bevel: 0 });
  b.solid(x - w / 2, y, z - l / 2, x + w / 2, y + 0.25 + h, z + l / 2);
}

// A birch sapling: a thin pale stem and a few cards of leaves (the ivy sheet, tinted by light).
function sapling(b, rnd, x, y, z, h) {
  b.cyl(x, y, z, 0.018, h, 'bathDress', { rTop: 0.006, seg: 5, collide: false });
  for (let i = 0; i < 4; i++) {
    const a = rnd() * 6.28, yy = y + h * (0.45 + i * 0.15);
    b.decal([x + Math.cos(a) * 0.12, yy, z + Math.sin(a) * 0.12], [Math.cos(a), 0.3, Math.sin(a)], 0.45, 0.4, [Math.floor(rnd() * 2), Math.floor(rnd() * 2)], { mat: 'ivy', grid: [0.5, 0.5], lift: 0, rot: rnd() });
  }
}

// ------------------------------------------------------------------ the service lane
// West of the steam wing: the garage's back yard and a lane down to Rue Tiède, cobbled, closed at
// both ends by the fire brigade's 1979 fence. Seen from the roofs and through the fence.
function serviceLane(b, rnd) {
  b.region = 'low';
  const x0 = -44, x1 = S.x0, z0 = -24, z1 = T.roofs.boilerHouse.z1;
  b.box(x0, Y0 - 0.3, z0, x1, Y0, z1, 'bathCobble', { bevel: 0 });
  // the garden walls on its west side (behind them, the backs of Rue du Parc's gardens)
  b.box(x0 - 0.4, Y0, z0, x0, Y0 + 2.6, z1, 'bathBrick', { bevel: 0.01 });
  b.box(x0 - 0.45, Y0 + 2.6, z0, x0 + 0.05, Y0 + 2.72, z1, 'bathDress', { bevel: 0.01 });
  // the fire brigade's fences: corrugated sheets on posts, across both ends
  for (const z of [z0 + 0.3, z1 - 0.3]) {
    b.box(x0, Y0, z - 0.03, x1, Y0 + 2.2, z + 0.03, 'bathIron', { bevel: 0 });
    for (let x = x0 + 0.2; x < x1; x += 1.9) b.box(x - 0.04, Y0, z - 0.08, x + 0.04, Y0 + 2.3, z - 0.03, 'bathBoards', { collide: false, bevel: 0 });
  }
  // a drain down the middle, weeds along the walls, the tide of the old floods
  b.box(-41.1, Y0 - 0.02, z0, -40.9, Y0 + 0.005, z1, 'bathIron', { collide: false, bevel: 0, shadow: false });
  wear.floor(b, [x0 + 0.3, z0 + 0.6, x1 - 0.3, z1 - 0.6], Y0 + 0.003, { count: 14, kinds: { ring: 2, blotch: 3, damp: 3 }, size: [0.8, 2.2], seed: 51 });
  for (let z = z0 + 2; z < z1 - 1; z += 3.1 + rnd() * 2) wear.decal(b, [x1 - 0.25, Y0 + 0.004, z], [0, 1, 0], 0.5, 1.4, 'moss', { rot: rnd() * 0.4 });
}

export { MARKS, SPLIT, runs };

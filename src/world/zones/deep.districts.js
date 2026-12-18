// deep.districts.js: the later districts of the Deep and the avenues that join them (DEEP-2).
//   deep.crossing  the round plaza where the avenues meet, like an orchestra pit seen from above
//   deep.variety   the variety theatre of 1955: marquee, starburst sign, band on risers, balcony
//   deep.rock      the rock stage of 1974: truss, speaker stacks, a standing crowd with raised arms
//   deep.circus    the big top of 1931: striped canvas, the ring, bleachers, wagons, a carousel
//   deep.cliffs    the backdrop cliffs: painted scenery as tall as cliffs, the descent, the first stage
// Where everything is: deep.layout.js. The kit (cells, people, seats, stages): deep.sets.js.
// The people are made by deep.sets.js (figureGeo, audience): this file only places them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../../util.js';
import { DEEP } from './deep.layout.js';
import { Cells, audience, stage, facade, streetLamp, litter, figureGeo, figuresFirst, seatGeos, FIGURE_KINDS } from './deep.sets.js';
import { dressCrossing, dressVariety, dressRock, dressCircus, dressCliffs, dressed } from './deep.dress.js';

const TAU = Math.PI * 2;
// a figure kind that exists (the people kit is being rewritten elsewhere: names may change)
const fig = (...kinds) => figureGeo(kinds.find((k) => FIGURE_KINDS.includes(k)) || FIGURE_KINDS[0]);
const SEATED = ['seatedSuit', 'seatedGown', 'seatedBlue', 'seatedBowed'];

// A piece of canvas or rock drawn from both sides (a tent, a backdrop): the geometry and its mirror.
function twoSided(g) {
  const a = g.index ? g.toNonIndexed() : g.clone(), p = a.attributes.position.array, n = a.attributes.normal.array, N = p.length;
  const P = new Float32Array(N * 2), M = new Float32Array(N * 2);
  P.set(p); M.set(n);
  for (let i = 0; i < N; i += 9) for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) { const s = [0, 6, 3][k]; P[N + i + k * 3 + c] = p[i + s + c]; M[N + i + k * 3 + c] = -n[i + s + c]; }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.BufferAttribute(M, 3));
  return o;
}
// A carousel horse, mid-gallop: body, neck, head, four legs, tail, in its own space with the
// origin at the middle of its body and the head toward -z (as the figures face). Made once.
let _horse = null;
function horseGeo() {
  if (_horse) return _horse;
  const part = (g, [x, y, z], [rx = 0, ry = 0, rz = 0] = [], [sx = 1, sy = 1, sz = 1] = []) => {
    g.scale(sx, sy, sz); g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); return g.translate(x, y, z);
  };
  const leg = (x, z, rx) => part(new THREE.CylinderGeometry(0.05, 0.035, 0.62, 6).translate(0, -0.31, 0), [x, -0.12, z], [rx]);
  _horse = mergeGeometries([
    part(new THREE.SphereGeometry(1, 12, 8), [0, 0, 0], [], [0.24, 0.27, 0.62]),
    part(new THREE.CylinderGeometry(0.11, 0.17, 0.62, 8), [0, 0.32, -0.52], [-0.65]),
    part(new THREE.SphereGeometry(1, 10, 6), [0, 0.6, -0.8], [0.5], [0.11, 0.13, 0.27]),
    part(new THREE.BoxGeometry(0.03, 0.12, 0.5), [0, 0.5, -0.6], [-0.65]),                       // the mane, carved
    leg(-0.11, -0.42, -1.1), leg(0.11, -0.36, -0.7), leg(-0.11, 0.42, 0.75), leg(0.11, 0.4, 0.5),
    part(new THREE.CylinderGeometry(0.06, 0.02, 0.5, 6), [0, 0.05, 0.75], [1.1]),
  ]);
  _horse.userData.hsId = 'deep.horse';
  return _horse;
}
// A world-space piece placed in the cell of (x, z).
const piece = (C, x, z, geo, mat, tint, o = {}) => { C.at(x, z).shape(geo, mat, { pos: [0, 0, 0], collide: false, tint, proxy: false, ...o }); };

// A road: slabs of silt along a path of [x, floor, z] (the avenue), kerbs, a lamp now and then and,
// every `every` metres, a stage portal (two gilt piers and a lintel) you swim through.
// base: the district's floor under a road that comes down into it: the road is a causeway
// filled down to it (else it would float over the silt like a plank).
function road(C, path, w, { every = 36, lamps = true, portals = true, seed = 1, mat = 'silt', tint = null, base = null } = {}) {
  const R = rng(seed); let run = every * 0.5;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz), n = Math.max(1, Math.ceil(len / 5));
    if (len < 0.5) continue;
    // each piece tilted along the slope, so a road that climbs is a ramp, not a flight of slabs
    const pitch = Math.atan2(a[1] - b[1], len), piece = len / n / Math.cos(pitch);
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, x = a[0] + dx * t, z = a[2] + dz * t, y = a[1] + (b[1] - a[1]) * t;
      const T = 1.2 + (base !== null ? Math.max(0, y - base + Math.abs(a[1] - b[1]) / n) : 0);
      C.at(x, z).shape(new THREE.BoxGeometry(w + 2.4, T, piece + 0.4).translate(0, -T / 2, 0).rotateX(pitch).rotateY(yaw), mat, { pos: [x, y, z], collide: true, tint });
      if (k % 2 === 0) for (const s of [-1, 1]) C.at(x, z).shape(new THREE.BoxGeometry(0.5, 0.5, piece * 0.9).rotateX(pitch).rotateY(yaw), 'stone', { pos: [x + Math.cos(yaw) * s * (w / 2 + 0.6), y + 0.2, z - Math.sin(yaw) * s * (w / 2 + 0.6)] });
    }
    for (let d = run; d < len; d += every) {
      const t = d / len, x = a[0] + dx * t, z = a[2] + dz * t, y = a[1] + (b[1] - a[1]) * t, cs = Math.cos(yaw), sn = Math.sin(yaw);
      if (portals && ((i + Math.round(d / every)) % 2 === 0)) {
        const h = 7 + R() * 2.5;
        for (const s of [-1, 1]) {
          C.obox(x + cs * s * (w / 2 + 1), y + h / 2, z - sn * s * (w / 2 + 1), 1.2, h, 1.2, yaw, 'plaster', { collide: false });
          C.obox(x + cs * s * (w / 2 + 1), y + 0.5, z - sn * s * (w / 2 + 1), 1.8, 1, 1.8, yaw, 'gilt', { collide: false });
        }
        C.obox(x, y + h + 0.6, z, w + 4, 1.2, 1.4, yaw, 'plaster', { collide: false });
        C.obox(x, y + h + 1.3, z, w + 4.4, 0.2, 1.7, yaw, 'gilt', { collide: false });
        // a swag of bulbs under the lintel, a few dead
        for (let q = 0; q < 9; q++) if (R() > 0.25) C.sphere(x + cs * (q / 8 - 0.5) * (w + 1.6), y + h - 0.1 - Math.sin((q / 8) * Math.PI) * 0.5, z - sn * (q / 8 - 0.5) * (w + 1.6), 0.07, 'bulb', { seg: 6 });
      } else if (lamps) streetLamp(C, x + cs * (w / 2 + 0.8), y, z - sn * (w / 2 + 0.8), { power: 11, range: 11, color: 0xffc896 });
    }
    run = ((run - len) % every + every) % every;
  }
}

// Seats on an arc facing the centre, a frozen person in most of them (circus bleachers, the Crossing).
function arcSeats(C, cx, cz, r, a0, a1, y, { gap = 0.7, empty = 0.25, seed = 1, kinds = SEATED, climb = 0 } = {}) {
  const R = rng(seed), S = seatGeos(), n = Math.floor(((a1 - a0) * r) / gap);
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, yaw = Math.atan2(x - cx, z - cz) + (R() - 0.5) * 0.06 + Math.PI * 0;
    // facing the centre: yaw 0 faces -z, so turn to look from the seat toward (cx, cz)
    const face = Math.atan2(x - cx, z - cz), yy = y + climb * ((a - a0) / (a1 - a0));
    C.put(S.velvet, 'velvet', x, yy, z, { yaw: face }); C.put(S.frame, 'iron', x, yy, z, { yaw: face });
    if (R() < empty) continue;
    C.put(figureGeo(R() < 0.03 ? 'seatedTurned' : kinds[Math.floor(R() * kinds.length)]), 'figure', x, yy, z + 0.0, { yaw: face + (yaw - face) });
  }
}

// A long box cut into pieces 16 m long (each cell keeps its own piece of it).
function wide(C, x0, y0, z0, x1, y1, z1, mat, o) { for (let x = x0; x < x1 - 0.01; x += 16) C.box(x, y0, z0, Math.min(x + 16, x1), y1, z1, mat, o); }

// An arc of a ring (a torus) in eighths, so no piece is wider than a cell.
function ringArcs(C, cx, cz, r, w, y, mat, tint) {
  for (let i = 0; i < 8; i++) { const a0 = (i / 8) * TAU, len = TAU / 8, g = new THREE.TorusGeometry(r, w / 2, 4, 12, len).rotateZ(a0).rotateX(Math.PI / 2).translate(cx, y, cz); const m = a0 + len / 2; C.at(cx + Math.cos(m) * r, cz + Math.sin(m) * r).shape(g, mat, { pos: [0, 0, 0], tint, proxy: false }); }
}

// A steel truss girder between two points along x or z (two chords, struts) at height y.
function truss(C, x0, z0, x1, z1, y, { h = 1.2, mat = 'iron' } = {}) {
  const len = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(x1 - x0, z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  for (const dy of [0, h]) for (const s of [-0.5, 0.5]) C.obox(mx + Math.cos(yaw) * s * h, y + dy, mz - Math.sin(yaw) * s * h, 0.07, 0.07, len, yaw, mat, { collide: false });
  for (let d = 0; d <= len; d += 1.5) { const t = d / len, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; C.obox(x, y + h / 2, z, 0.05, h, 0.05, yaw, mat, { collide: false, bevel: 0 }); }
}

// ---------------------------------------------------------------- the Crossing
export function* buildCrossing(mats) {
  const D = DEEP.districts.crossing, C = new Cells(D.zone, mats, D.area), R = rng(77), F = D.floor, cx = D.centre.x, cz = D.centre.z, rr = D.centre.r;
  // the plaza: a terrazzo disc, rings of darker stone, a sunken pit at its heart
  // (a ring, not a disc: the pit at its heart is open, else the orchestra 4 m down lies under the floor)
  const pit = 9, py = F - 4;
  for (let i = 0; i < 8; i++) {
    const t0 = (i / 8) * TAU, m = t0 + TAU / 16, at = C.at(cx + Math.cos(m) * rr * 0.6, cz - Math.sin(m) * rr * 0.6);
    at.shape(new THREE.RingGeometry(pit, rr, 6, 2, t0, TAU / 8).rotateX(-Math.PI / 2).translate(cx, F, cz), 'terrazzo', { pos: [0, 0, 0], collide: true, tint: [0.42, 0.42, 0.4] });
    at.shape(new THREE.CylinderGeometry(rr, rr, 2, 6, 1, true, Math.PI / 2 + t0, TAU / 8).translate(cx, F - 1, cz), 'terrazzo', { pos: [0, 0, 0], collide: true, tint: [0.42, 0.42, 0.4] });
  }
  for (const [r, w] of [[rr - 2, 0.5], [22, 0.4], [14, 0.4]]) ringArcs(C, cx, cz, r, w, F + 0.02, 'brass', null);
  // the pit: a ring wall, a floor 4 m down, the orchestra still in it, the conductor on his podium
  C.at(cx, cz).shape(new THREE.CylinderGeometry(pit, pit, 0.6, 32).translate(cx, py - 0.3, cz), 'wood', { pos: [0, 0, 0], collide: true });
  piece(C, cx, cz, twoSided(new THREE.CylinderGeometry(pit, pit, 4, 32, 1, true).translate(cx, F - 2, cz)), 'plaster', [0.5, 0.4, 0.3]);
  C.at(cx, cz).shape(new THREE.TorusGeometry(pit + 0.3, 0.07, 6, 48).rotateX(Math.PI / 2).translate(cx, F + 1, cz), 'brass', { pos: [0, 0, 0], collide: false });
  for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; C.cyl(cx + Math.cos(a) * (pit + 0.3), F, cz + Math.sin(a) * (pit + 0.3), 0.04, 1, 'brass', { seg: 5, collide: false }); }
  yield;
  for (const [r, n] of [[3.6, 7], [5.6, 11], [7.5, 14]]) for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + r, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    C.put(figureGeo(i % 3 === 0 ? 'cellist' : i % 3 === 1 ? 'violinist' : 'pianist'), 'figure', x, py, z, { yaw: Math.atan2(x - cx, z - cz) });
    // the stand: its desk with the part on it, and the little stand lamp, still lit (no real light:
    // the bulbs glow, and the pit glows with them)
    const sx = x - Math.cos(a) * 0.5, sz = z - Math.sin(a) * 0.5, yaw = Math.atan2(x - cx, z - cz);
    C.cyl(sx, py, sz, 0.02, 1.1, 'iron', { seg: 4, collide: false });
    C.at(sx, sz).shape(new THREE.BoxGeometry(0.52, 0.36, 0.03).rotateX(-0.5).rotateY(yaw), 'iron', { pos: [sx, py + 1.22, sz], proxy: false });
    if (R() > 0.2) C.sphere(sx - Math.cos(a) * 0.12, py + 1.48, sz - Math.sin(a) * 0.12, 0.05, 'bulb', { seg: 6 });
  }
  C.box(cx - 0.8, py, cz - 0.8, cx + 0.8, py + 0.5, cz + 0.8, 'wood');
  C.put(fig('chorus', 'soprano'), 'figure', cx, py + 0.5, cz, { yaw: 0 });
  C.lamp(cx, F + 5, cz, { drop: 0.3, r: 0.2, power: 14, range: 16, color: 0xffc890, group: 'crossing' });
  yield;
  // two rings of benches round the pit, everyone looking down into it
  arcSeats(C, cx, cz, 14.5, 0, TAU, F, { gap: 0.9, empty: 0.4, seed: 5, kinds: SEATED });
  arcSeats(C, cx, cz, 16.5, 0, TAU, F, { gap: 1.0, empty: 0.45, seed: 6, kinds: SEATED });
  // the rim: eight lamps, and the giant singers standing guard between the avenues
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.39; streetLamp(C, cx + Math.cos(a) * (rr - 1.5), F, cz + Math.sin(a) * (rr - 1.5), { power: 13, range: 13, color: 0xffd0a0 }); }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.5, x = cx + Math.cos(a) * (rr + 1.5), z = cz + Math.sin(a) * (rr + 1.5);
    C.box(x - 1.8, F - 1.5, z - 1.8, x + 1.8, F + 1.2, z + 1.8, 'marble');
    C.put(fig('soprano', 'chorus'), 'figure', x, F + 1.2, z, { yaw: Math.atan2(x - cx, z - cz), s: 4.2 });
  }
  yield;
  // the avenues' mouths: gilt proscenia round the plaza at each road (built by their roads below)
  const mouths = [[0, -240, 0], [-28, -275, Math.PI / 2], [0, -302, 0], [20, -296, 0.8], [-20, -296, -0.8]];
  for (const [x, z, yaw] of mouths) {
    for (const s of [-1, 1]) { C.obox(x + Math.cos(yaw) * s * 8, F + 5, z - Math.sin(yaw) * s * 8, 1.6, 10, 1.6, yaw, 'plaster', { collide: false }); C.obox(x + Math.cos(yaw) * s * 8, F + 0.5, z - Math.sin(yaw) * s * 8, 2.4, 1, 2.4, yaw, 'gilt', { collide: false }); }
    C.obox(x, F + 10.6, z, 18, 1.2, 1.8, yaw, 'plaster', { collide: false }); C.obox(x, F + 11.4, z, 18.4, 0.2, 2.1, yaw, 'gilt', { collide: false });
  }
  yield;
  // the roads: from the opera's stage, and the long Descent down to the cliffs
  road(C, DEEP.avenues.find((a) => a.id === 'toCrossing').path.map((p, i) => i === 0 ? [0, -41, -232] : p), 12, { seed: 3, every: 30 });
  const desc = DEEP.avenues.find((a) => a.id === 'theDescent').path.filter((p) => p[2] > -372);
  road(C, [...desc, [0, -76.5, -372]], 14, { seed: 4, every: 30 });
  // the Descent's flanks: painted flats stood on end, leaning, as the cliffs begin
  const tints = [[0.28, 0.36, 0.42], [0.22, 0.3, 0.18], [0.45, 0.3, 0.32], [0.4, 0.36, 0.24], [0.3, 0.3, 0.45]];
  for (let z = -312; z > -370; z -= 7) for (const s of [-1, 1]) {
    const y = -46 + ((z + 305) / -67) * -30 - 1, w = 4 + R() * 3, hgt = 14 + R() * 12, x = s * (13 + R() * 6);
    C.at(x, z).shape(new THREE.BoxGeometry(w, hgt, 0.25), 'canvas', { pos: [x, y + hgt / 2 - 1, z], rot: [0, s * (0.4 + R() * 0.4), s * (0.08 + R() * 0.12)], tint: tints[Math.floor(R() * 5)], collide: false, proxy: false });
  }
  // Down the Descent: the audience's long walk into the dark. A queue of them stands on the road,
  // spaced as people walk, all facing downhill with their backs to you; only the last one, where
  // the lamps give out, has turned round. Between them lies what they let fall on the way: cases,
  // a coat, pages of a score, a lamp post that came down across the road.
  const yAt = (z) => {
    const P = [...desc, [0, -76.5, -372]];
    for (let i = 0; i < P.length - 1; i++) { const [, ya, za] = P[i], [, yb, zb] = P[i + 1]; if (z <= za && z >= zb) return ya + ((yb - ya) * (z - za)) / (zb - za); }
    return P[P.length - 1][1];
  };
  const tilt = (z) => -Math.atan2(yAt(z + 0.5) - yAt(z - 0.5), 1);   // lying along the slope
  const lay = (geo, mat, x, z, yaw, lift, tint) => C.at(x, z).shape(geo, mat, { pos: [x, yAt(z) + lift, z], rot: [tilt(z), yaw, 0], tint, collide: false, proxy: false });
  const walkers = ['standingBack', 'chorus', 'standingBack', 'standingBack', 'chorus'];
  let n = 0;
  for (let z = -316; z > -362; z -= 2.2 + R() * 1.6, n++) {
    const x = (R() - 0.5) * 5, last = z - 4 <= -362;
    C.put(fig(walkers[n % walkers.length]), 'figure', x, yAt(z), z, { yaw: last ? 0.2 : Math.PI + (R() - 0.5) * 0.3 });
  }
  for (let i = 0; i < 16; i++) {
    const z = -314 - R() * 50, x = (R() - 0.5) * 9, yaw = R() * TAU, k = R();
    if (k < 0.3) lay(new THREE.BoxGeometry(0.42, 0.24, k < 0.12 ? 1.3 : 0.75), 'wood', x, z, yaw, 0.12, [0.32, 0.2, 0.14]);          // instrument cases
    else if (k < 0.75) lay(new THREE.BoxGeometry(0.22, 0.004, 0.3), 'canvas', x, z, yaw, 0.02, [0.8, 0.76, 0.62]);               // pages of a score
    else lay(new THREE.BoxGeometry(0.7, 0.06, 1.1), 'canvas', x, z, yaw, 0.04, [0.12, 0.12, 0.14]);                              // a coat, flat in the silt
  }
  lay(new THREE.CylinderGeometry(0.09, 0.12, 5.5, 8).rotateZ(Math.PI / 2), 'iron', 0.5, -333, 0.35, 0.12, null);   // the fallen lamp post
  litter(C, R, -14, 14, -300, -250, F, 14);
  yield* dressCrossing(C); dressed(C);
  C.spawns.arrival = { pos: [0, F + 0.05, -255], yaw: 0 };
  C.marks.arrival = { pos: [4, F + 1.62, -263], look: [-5, F + 3.5, -292] };
  C.marks.pit = { pos: [cx + 8.5, F + 5.5, cz + 8.5], look: [cx - 1, py + 0.8, cz - 1] };
  C.marks.singers = { pos: [-8, F + 2, -258], look: [cx + 14, F + 8, cz + 20] };
  C.marks.descent = { pos: [2, -46.9, -312], look: [0, -62, -352] };
  return yield* C.finish();
}

// ---------------------------------------------------------------- the variety theatre, 1955
export function* buildVariety(mats) {
  const D = DEEP.districts.variety, A = D.area, C = new Cells(D.zone, mats, A), R = rng(1955), F = D.floor;
  C.silt(A.x0, A.x1, A.z0, A.z1, F, { t: 2 });
  yield;
  // the Row from the Crossing, then the plaza of shop fronts and the side street to the theatre
  road(C, [...DEEP.avenues.find((a) => a.id === 'varietyRow').path, [-92, -55, -262]], 10, { seed: 8, every: 28, base: F });
  facade(C, { axis: 'x', at: -290, s0: -104, s1: -44, y0: F, y1: F + 16, face: 1, storey: 3.6, glowP: 0.35, seed: 21, tint: [0.62, 0.5, 0.48] });
  facade(C, { axis: 'x', at: -244, s0: -86, s1: -44, y0: F, y1: F + 12, face: -1, storey: 3.6, glowP: 0.3, seed: 22, tint: [0.5, 0.56, 0.52] });
  facade(C, { axis: 'z', at: -98, s0: -243, s1: -212, y0: F, y1: F + 13, face: 1, storey: 3.6, glowP: 0.25, seed: 23, tint: [0.6, 0.46, 0.5] });
  facade(C, { axis: 'z', at: -84, s0: -243, s1: -212, y0: F, y1: F + 13, face: -1, storey: 3.6, glowP: 0.25, seed: 24, tint: [0.5, 0.5, 0.6] });
  for (const [x, z] of [[-91, -236], [-91, -220], [-60, -262], [-60, -280]]) streetLamp(C, x, F, z, { power: 11, range: 11, color: 0xffd0a0 });
  // shop signs: a hanging blade with a ring of bulbs
  for (const [x, z] of [[-70, -287.6], [-52, -287.6], [-97.4, -228], [-84.6, -222]]) for (let i = 0; i < 8; i++) if (R() > 0.2) C.sphere(x + (x < -90 ? 0.3 : 0), F + 4 + Math.sin((i / 8) * TAU) * 0.6, z + Math.cos((i / 8) * TAU) * 0.6 * (x < -90 ? 1 : 0.0) + (x < -90 ? 0 : 0.3), 0.06, 'bulb', { seg: 6 });
  yield;
  // the theatre: stalls and stage under one roof, x -150..-100, z -264..-212
  const X0 = -150, X1 = -100, Z0 = -264, Z1 = -212, T = F + 17;
  for (let z = Z0; z < Z1; z += 16) { C.box(X0 - 0.6, F, z, X0, T, Math.min(z + 16, Z1), 'plaster', { tint: [0.4, 0.34, 0.36] }); C.box(X1, F, z, X1 + 0.6, T, Math.min(z + 16, Z1), 'plaster', { tint: [0.4, 0.34, 0.36] }); }
  C.box(X0, F, Z0 - 0.6, X1, T + 6, Z0, 'plaster', { tint: [0.35, 0.3, 0.32] });
  C.box(X0, T, Z0, X1, T + 0.8, Z1, 'plaster', { tint: [0.3, 0.28, 0.3], collide: false });
  for (const s of [-1, 1]) C.box(s > 0 ? X1 - 0.3 : X0 + 0.1, F, Z0 + 28, s > 0 ? X1 - 0.1 : X0 + 0.3, F + 12, Z1 - 1, 'velvet', { collide: false, tint: [0.18, 0.05, 0.1] });
  yield;
  // the stage: raised two metres, the band on risers, the star at the front, a dancing line
  stage(C, { x: -125, z: -238, floor: F + 2, w: 22, d: 24, h: 9, dir: 1, curtain: [0.05, 0.14, 0.2], lamps: 3, power: 28, lampColor: 0xffe0b0, backdrop: [0.12, 0.2, 0.28],
    performers: [{ kind: 'soprano', x: 0, d: 3.5 }, ...[-6, -3, 3, 6].map((x, i) => ({ kind: 'dancer', x, d: 5.5, yaw: (i - 1.5) * 0.05 })), { kind: 'pianist', x: -8, d: 9 }, { kind: 'cellist', x: 8.5, d: 10 }, { kind: 'violinist', x: 5.5, d: 10 }, { kind: 'violinist', x: -5.5, d: 10 }] });
  for (let r = 0; r < 3; r++) C.box(-135, F + 2, -250 - r * 2.2, -115, F + 2.5 + r * 0.5, -248.4 - r * 2.2 - 0.2, 'wood', { collide: false });
  // the band on its risers: rows of players on stools behind lettered stand fronts (the red and
  // brass of a 1955 dance band), the drummer at the top in the middle, an upright for the pianist.
  // Some stools are empty, their stands still there; the players face the stalls and watch.
  const players = ['violinist', 'seatedTux', 'seatedTux', 'violinist', 'seatedTux', 'seatedTux'];
  for (let r = 0; r < 3; r++) {
    const fy = F + 2.5 + r * 0.5, oz = -249.3 - r * 2.2;
    for (let i = 0; i < 6; i++) {
      const x = -133.2 + i * 3.3 + (r % 2) * 0.8;
      if (r === 2 && Math.abs(x + 125) < 2.2) continue;                         // the drums
      C.box(x - 0.22, fy, oz - 0.45, x + 0.22, fy + 0.45, oz, 'wood', { collide: false, tint: [0.3, 0.22, 0.16] });
      C.box(x - 0.34, fy, oz + 0.5, x + 0.34, fy + 0.86, oz + 0.56, 'velvet', { collide: false, tint: [0.55, 0.1, 0.08] });   // the stand front
      C.box(x - 0.36, fy + 0.86, oz + 0.48, x + 0.36, fy + 0.92, oz + 0.58, 'brass', { collide: false });
      C.box(x - 0.08, fy + 0.4, oz + 0.565, x + 0.08, fy + 0.56, oz + 0.58, 'brass', { collide: false });                    // the band's badge
      if (R() < 0.8) C.put(fig(players[(i + r) % 6]), 'figure', x, fy, oz, { yaw: Math.PI + (R() - 0.5) * 0.2 });
    }
  }
  {
    const fy = F + 3.5, x = -125, oz = -253.7;
    C.box(x - 0.22, fy, oz - 0.45, x + 0.22, fy + 0.45, oz, 'wood', { collide: false, tint: [0.3, 0.22, 0.16] });
    C.put(fig('seatedTux'), 'figure', x, fy, oz, { yaw: Math.PI });
    C.at(x, oz).shape(new THREE.CylinderGeometry(0.34, 0.34, 0.38, 14).rotateX(Math.PI / 2), 'velvet', { pos: [x, fy + 0.34, oz + 0.62], tint: [0.4, 0.06, 0.06], proxy: false });
    C.at(x, oz).shape(new THREE.CircleGeometry(0.33, 14), 'canvas', { pos: [x, fy + 0.34, oz + 0.815], tint: [0.62, 0.58, 0.5], proxy: false });
    for (const [dx, h, r] of [[0.42, 0.62, 0.17], [-0.36, 0.78, 0.14], [0.08, 0.82, 0.13]]) C.cyl(x + dx, fy + h, oz + 0.45, r, 0.16, 'velvet', { seg: 10, collide: false });
    for (const [dx, h] of [[-0.75, 1.15], [0.8, 1.05]]) { C.cyl(x + dx, fy, oz + 0.5, 0.012, h, 'iron', { seg: 4, collide: false }); C.cyl(x + dx, fy + h, oz + 0.5, 0.26, 0.012, 'brass', { seg: 14, collide: false }); }
  }
  // the pianist's upright, its back to the stalls
  C.box(-133.8, F + 2, -246.45, -132.2, F + 3.3, -245.85, 'black', { collide: false });
  C.box(-133.7, F + 2.72, -246.75, -132.3, F + 2.8, -246.45, 'canvas', { collide: false, tint: [0.7, 0.66, 0.58] });
  // the starburst: a sputnik of rods and bulbs over the proscenium, a sun for a crowd
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU, L = i % 2 ? 2.2 : 3.4;
    C.at(-125, -238).shape(new THREE.CylinderGeometry(0.04, 0.04, L, 4).translate(0, L / 2 + 0.5, 0).rotateZ(a), 'brass', { pos: [-125, F + 14.6, -236.6] });
    C.sphere(-125 - Math.sin(a) * (L + 0.6), F + 14.6 + Math.cos(a) * (L + 0.6), -236.6, 0.12, R() > 0.15 ? 'bulb' : 'brass', { seg: 6 });
  }
  yield;
  // the stalls: row on row, the aisle between, the pit's players below the stage
  audience(C, { x0: -137, x1: -113, z0: -235, rows: 12, y: F, pitch: 1.0, gap: 0.58, aisle: [-125, 2.4], seed: 11, empty: 0.12 });
  C.box(-138, F, -236.8, -112, F + 1.7, -236.2, 'velvet', { collide: false });
  yield;
  // the balcony: a deep slab on columns, three rows, its front a gilt rail; follow-spot lamps
  C.box(-139, F + 5.6, -224, -111, F + 6.1, -212, 'plaster');
  for (const x of [-138, -125, -112]) C.cyl(x, F, -224.4, 0.3, 5.6, 'iron', { seg: 10 });
  C.box(-139, F + 6.1, -224.2, -111, F + 7, -224, 'gilt', { collide: false });
  audience(C, { x0: -137, x1: -113, z0: -222.4, rows: 5, y: F + 6.1, pitch: 0.95, gap: 0.58, aisle: [-125, 2.4], seed: 12, empty: 0.2 });
  C.sconce(X0 + 0.4, F + 5, -226, 1, 0, { power: 9, range: 10, color: 0xffb877 }); C.sconce(X1 - 0.4, F + 5, -226, -1, 0, { power: 9, range: 10, color: 0xffb877 });
  yield;
  // the front: a lobby wall with doors, the canopy over it, and the blade sign rising 24 m
  facade(C, { axis: 'x', at: Z1, s0: X0 - 4, s1: X1 + 4, y0: F, y1: F + 20, face: 1, storey: 4.2, bay: 3.4, glowP: 0.25, seed: 27, tint: [0.55, 0.52, 0.5] });
  C.box(-129, F, Z1 + 0.05, -121, F + 5, Z1 + 0.3, 'black', { collide: false, bevel: 0 });
  C.box(-134, F + 5.6, Z1, -116, F + 6.2, Z1 + 7, 'brass');
  for (let i = 0; i <= 22; i++) { const x = -134 + (i * 18) / 22; C.sphere(x, F + 5.6, Z1 + 7, 0.09, R() > 0.12 ? 'bulb' : 'brass', { seg: 6 }); }
  for (let i = 0; i <= 7; i++) for (const x of [-134, -116]) C.sphere(x, F + 5.6, Z1 + i, 0.07, R() > 0.12 ? 'bulb' : 'brass', { seg: 6 });
  C.box(-125.6, F + 6.2, Z1 + 0.4, -124.4, F + 25, Z1 + 1.6, 'brass');
  for (let k = 0; k < 28; k++) for (const s of [-1, 1]) if (R() > 0.18) C.sphere(-125 + s * 0.65, F + 7 + k * 0.62, Z1 + 1, 0.07, 'bulb', { seg: 6 });
  for (const x of [-142, -108]) streetLamp(C, x, F, Z1 + 8, { power: 13, range: 12, color: 0xffd8a0 });
  litter(C, R, -165, -45, -210, -200, F, 20); litter(C, R, X0, X1, -234, -214, F, 14);
  yield;
  yield* dressVariety(C); dressed(C);
  C.spawns.arrival = { pos: [-125, F + 0.05, -203], yaw: 0 };
  C.marks.arrival = { pos: [-110, F + 1.62, -190], look: [-124, F + 8, -212] };
  C.marks.marquee = { pos: [-138, F + 7.5, -196], look: [-125, F + 14, -212] };
  C.marks.stalls = { pos: [-125, F + 2.4, -221], look: [-125, F + 4.6, -246] };
  C.marks.band = { pos: [-123, F + 4.4, -243.5], look: [-128, F + 4.2, -253] };
  C.marks.row = { pos: [-47, -46.8, -271.5], look: [-92, F + 2.5, -262] };
  return yield* C.finish();
}

// ---------------------------------------------------------------- the rock stage, 1974
export function* buildRock(mats) {
  const D = DEEP.districts.rock, A = D.area, C = new Cells(D.zone, mats, A), R = rng(1974), F = D.floor, SX = 152;
  C.silt(A.x0, A.x1, A.z0, A.z1, F, { t: 2 });
  const rr = DEEP.avenues.find((a) => a.id === 'rockRoad').path;
  road(C, [...rr, [118, -62, -312], [130, -62, -300]], 12, { seed: 9, every: 30, base: F });
  road(C, DEEP.avenues.find((a) => a.id === 'rockPromenade').path, 12, { seed: 10, every: 32, base: F });
  yield;
  // the gates: turnstile boxes and fences across the way in, a ticket booth, bills flyposted
  for (let i = 0; i < 7; i++) { const x = 112 + i * 3.4; C.box(x, F, -299.6, x + 1.4, F + 1.2, -298.4, 'iron', { collide: true }); C.cyl(x + 0.7, F + 1.2, -299, 0.04, 0.5, 'iron', { seg: 4, collide: false }); }
  C.box(106, F, -301, 110, F + 3.2, -297, 'wood'); C.box(106.3, F + 1.4, -297.05, 109.7, F + 2.2, -296.95, 'black', { collide: false, bevel: 0 });
  for (let x = 100; x < 140; x += 2.4) C.box(x, F, -306 - (x % 5 > 2 ? 0 : 0.4), x + 2, F + 3, -305.8, 'iron', { collide: false, tint: null });
  yield;
  // the stage: a deep steel deck, 40 m wide, facing south over the pit
  stage(C, { x: SX, z: -322, floor: F + 2, w: 40, d: 18, h: 14, dir: 1, curtain: [0.02, 0.02, 0.03], frame: 'iron', lamps: 4, power: 34, lampColor: 0xff7a5a, backdrop: [0.06, 0.02, 0.05],
    performers: [{ kind: 'soprano', x: 0, d: 4 }, { kind: 'dancer', x: -7, d: 5, yaw: 0.1 }, { kind: 'dancer', x: 7, d: 5, yaw: -0.1 }, { kind: 'dancer', x: -13, d: 7 }, { kind: 'violinist', x: 12, d: 9 }, { kind: 'pianist', x: 0, d: 11 }] });
  // the kit on its riser: bass drum, toms, cymbals, the drummer behind it
  const dz = -322 - 11 + 1;
  C.box(SX - 3, F + 2, dz - 2.4, SX + 3, F + 2.9, dz + 2.4, 'iron', { collide: false });
  C.at(SX, dz).shape(new THREE.CylinderGeometry(0.5, 0.5, 0.45, 18).rotateX(Math.PI / 2).translate(SX, F + 3.5, dz + 0.9), 'brass', { pos: [0, 0, 0] });
  for (const [dx, dy, dd] of [[-1.2, 4.1, -0.1], [1.2, 4.1, -0.1], [-2, 3.8, 0.6], [2.1, 3.8, 0.6]]) C.at(SX, dz).shape(new THREE.CylinderGeometry(0.34, 0.34, 0.25, 14).translate(SX + dx, F + dy, dz + dd), 'brass', { pos: [0, 0, 0] });
  for (const dx of [-2.7, 2.7]) { C.cyl(SX + dx, F + 2.9, dz + 0.9, 0.015, 1.6, 'iron', { seg: 4, collide: false }); C.cyl(SX + dx, F + 4.5, dz + 0.9, 0.42, 0.02, 'brass', { seg: 14, collide: false }); }
  // the wall of amplifiers behind the band, and the PA stacks either side of the stage
  for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) { const x = SX - 12 + i * 3, y = F + 2 + k * 1.3; C.box(x, y, -338.6, x + 2.8, y + 1.25, -337.4, 'black', { tint: [0.4, 0.4, 0.4] }); C.cyl(x + 1.4, y + 0.2, -337.3, 0.38, 0.03, 'iron', { seg: 10, collide: false }); }
  yield;
  for (const s of [-1, 1]) for (const dz2 of [0, 3.4]) {
    const x = SX + s * 26, z = -322 + dz2 + 3;
    for (let k = 0; k < 7; k++) {
      C.box(x - 1.6, F + k * 1.7, z - 1.4, x + 1.6, F + (k + 1) * 1.7 - 0.05, z + 1.4, 'black', { tint: [0.35, 0.35, 0.37] });
      for (const cx of [-0.7, 0.7]) C.cyl(x + cx, F + k * 1.7 + 0.85, z + 1.42, 0.5, 0.05, 'iron', { seg: 12, collide: false });
    }
    C.cyl(x, F + 12, z, 0.1, 6, 'iron', { seg: 6, collide: false });
  }
  // the lighting rig: truss over the stage and the pit, par cans hanging in rows, most still lit
  for (const z of [-326, -334]) truss(C, SX - 19, z, SX + 19, z, F + 16, { h: 1.4 });
  for (const x of [SX - 19, SX - 6, SX + 6, SX + 19]) truss(C, x, -326, x, -334, F + 16, { h: 1.4 });
  for (const x of [SX - 19, SX + 19]) for (const z of [-326, -334]) C.cyl(x, F + 2, z, 0.2, 15.5, 'iron', { seg: 8 });
  truss(C, SX - 19, -308, SX + 19, -308, F + 14, { h: 1.2 }); for (const x of [SX - 19, SX + 19]) C.cyl(x, F, -308, 0.18, 14, 'iron', { seg: 8 });
  for (let i = 0; i < 26; i++) {
    const x = SX - 18 + (i % 13) * 3, z = i < 13 ? -326 : -308, y = (i < 13 ? F + 16 : F + 14) - 0.4;
    C.cyl(x, y - 0.5, z, 0.22, 0.6, 'iron', { seg: 8, collide: false }); C.sphere(x, y - 0.55, z + 0.2, 0.13, R() > 0.22 ? 'bulb' : 'brass', { seg: 6 });
  }
  yield;
  // the crowd: standing, packed, arms up, all turned to the stage (each kind built in its own frame)
  yield* figuresFirst(['rocker', 'rockerF']);
  const kinds = ['rocker', 'rockerF', 'rocker', 'rockerF'];
  for (let z = -318; z < -298.5; z += 1.5) for (let x = SX - 27; x <= SX + 27; x += 1.7) {
    if (R() < 0.35 || (Math.abs(x - SX) < 5 && z > -308 && z < -304)) continue;
    C.put(fig(kinds[Math.floor(R() * 4)]), 'figure', x + (R() - 0.5) * 0.4, F, z + (R() - 0.5) * 0.4, { yaw: Math.PI + (R() - 0.5) * 0.35, s: 0.92 + R() * 0.16 });
  }
  wide(C, SX - 28, F, -319.8, SX + 28, F + 1.2, -319.2, 'iron', { collide: false });   // the crush barrier
  // the mixing desk in the pit: a tent of canvas over the sound engineer, who has not moved
  C.box(SX - 3, F, -305, SX + 3, F + 1.1, -302.6, 'black'); C.put(fig('pianist'), 'figure', SX, F, -301.6, { yaw: Math.PI });
  yield;
  // the stands: concrete steps along the south wall, seated rows looking north at the stage
  for (let r = 0; r < 4; r++) wide(C, SX - 40, F, -296 + r * 1, SX + 40, F + 0.45 * (r + 1), -295 + r * 1, 'stone', { bevel: 0 });
  audience(C, { x0: SX - 36, x1: SX + 36, z0: -295.8, rows: 4, y: F, floorAt: (z) => F + 0.45 * (Math.round(z + 295.8) + 1) - 0.0, pitch: 1.0, gap: 0.9, aisle: [SX, 3], seed: 41, empty: 0.3, kinds: SEATED });
  for (const x of [SX - 60, SX + 60]) for (const z of [-340, -310]) streetLamp(C, x, F, z, { power: 12, range: 13, color: 0xff9a7a });
  litter(C, R, 95, 205, -365, -296, F, 40);
  yield* dressRock(C); dressed(C);
  C.spawns.arrival = { pos: [112, F + 0.05, -292], yaw: 0 };
  C.marks.arrival = { pos: [128, F + 1.62, -296], look: [SX, F + 9, -326] };
  C.marks.crowd = { pos: [SX - 6, F + 3.2, -297], look: [SX, F + 6, -325] };
  C.marks.stage = { pos: [SX - 3, F + 4.4, -317], look: [SX, F + 5, -331] };
  C.marks.stacks = { pos: [SX - 36, F + 3, -306], look: [SX - 26, F + 6, -322] };
  C.marks.rig = { pos: [SX + 24, F + 9, -304], look: [SX - 4, F + 16, -330] };
  return yield* C.finish();
}

// ---------------------------------------------------------------- the big top, 1931
export function* buildCircus(mats) {
  const D = DEEP.districts.circus, A = D.area, C = new Cells(D.zone, mats, A), R = rng(1931), F = D.floor, cx = -170, cz = -336, TR = 44, WH = 7, PEAK = -27;
  C.silt(A.x0, A.x1, A.z0, A.z1, F, { t: 2 });
  // (lamps but no portals on the way in: the big top's own lit entrance is the portal here)
  road(C, [...DEEP.avenues.find((a) => a.id === 'circusWay').path, [-126, -68, -338]], 10, { seed: 12, every: 30, base: F, portals: false });
  road(C, DEEP.avenues.find((a) => a.id === 'vaudevilleWay').path, 10, { seed: 13, every: 30, base: F });
  yield;
  // the tent: striped canvas in 28 wedges, wall and roof, with a gap on the east side for the entrance
  const NW = 28, red = [0.5, 0.08, 0.07], cream = [0.62, 0.56, 0.42];
  for (let i = 0; i < NW; i++) {
    const t0 = (i / NW) * TAU, len = TAU / NW, mid = t0 + len / 2, tint = i % 2 ? cream : red;
    const H = PEAK - (F + WH), yAt = (r) => F + WH + H * (1 - r / TR);
    for (const [ra, rb] of [[0.5, 15], [15, 30], [30, TR]]) {
      const roof = new THREE.CylinderGeometry(ra, rb, (H * (rb - ra)) / TR, 2, 1, true, t0, len).translate(cx, (yAt(ra) + yAt(rb)) / 2, cz);
      piece(C, cx + Math.sin(mid) * (ra + rb) / 2, cz + Math.cos(mid) * (ra + rb) / 2, twoSided(roof), 'canvas', tint);
    }
    if (!(Math.abs(Math.sin(mid + Math.PI / 2 * 0)) < 0 )) {
      const wall = new THREE.CylinderGeometry(TR, TR, WH, 2, 1, true, t0, len).translate(cx, F + WH / 2, cz);
      const gap = Math.cos(mid - Math.PI / 2) > 0.985;    // toward +x: three-sided wedge missing
      if (!gap) piece(C, cx + Math.sin(mid) * TR, cz + Math.cos(mid) * TR, twoSided(wall), 'canvas', tint);
    }
    if (i % 3 === 0) yield;
  }
  // king poles and guy lines, a bunting of bulbs round the eaves
  for (const dx of [-12, 12]) C.cyl(cx + dx, F, cz, 0.55, PEAK - F - 1, 'iron', { seg: 10 });
  for (let i = 0; i < 28; i++) { const a = (i / 28) * TAU; if (R() > 0.2) C.sphere(cx + Math.sin(a) * (TR - 0.4), F + WH - 0.6, cz + Math.cos(a) * (TR - 0.4), 0.09, 'bulb', { seg: 6 }); }
  yield;
  // the ring: a drum of boards edged in red, sawdust, and the act frozen on it
  C.at(cx, cz).shape(new THREE.CylinderGeometry(9, 9, 2, 36).translate(cx, F + 1, cz), 'wood', { pos: [0, 0, 0], collide: true, tint: [0.6, 0.5, 0.35] });
  C.at(cx, cz).shape(new THREE.TorusGeometry(9, 0.22, 6, 40).rotateX(Math.PI / 2).translate(cx, F + 2, cz), 'canvas', { pos: [0, 0, 0], tint: red });
  C.put(fig('soprano'), 'figure', cx + 1, F + 2, cz - 2, { yaw: 0.5, s: 1.3 });
  for (const [dx, dz2, k] of [[-3, -1, 'dancer'], [-2, 3, 'puppet'], [3.5, 2, 'puppet'], [4, -3, 'dancer'], [0, 4.5, 'chorus']]) C.put(fig(k), 'figure', cx + dx, F + 2, cz + dz2, { yaw: Math.atan2(dx, dz2) + 3 });
  C.sphere(cx - 6, F + 2.9, cz + 3, 0.9, 'canvas', { seg: 12 });   // a painted ball
  yield;
  // the high wire and two trapezes, their ropes lost in the dark of the roof
  C.cyl(cx - 12, F + 14, cz, 0.02, 0.01, 'iron', { seg: 3, collide: false });
  C.obox(cx, F + 14, cz, 24, 0.05, 0.05, 0, 'iron', { collide: false, bevel: 0 });
  for (const [dx, dz2] of [[-5, 6], [6, -7]]) {
    C.cyl(cx + dx - 0.6, F + 12, cz + dz2, 0.012, 14, 'fabric', { seg: 3, collide: false }); C.cyl(cx + dx + 0.6, F + 12, cz + dz2, 0.012, 14, 'fabric', { seg: 3, collide: false });
    C.cyl(cx + dx - 0.6, F + 12, cz + dz2, 0.03, 0.01, 'iron', { seg: 3, collide: false });
    C.obox(cx + dx, F + 12, cz + dz2, 1.2, 0.05, 0.05, 0, 'iron', { collide: false, bevel: 0 });
  }
  C.put(fig('dancer'), 'figure', cx - 6, F + 12.05, cz + 6, { yaw: 1.5, s: 0.95 });
  C.lamp(cx, F + 5, cz + 5, { drop: 0.3, r: 0.2, power: 20, range: 16, color: 0xffb070, group: 'bigTop' });
  C.lamp(cx, F + 18, cz, { drop: 0.4, r: 0.25, power: 24, range: 22, color: 0xffc080, group: 'bigTop' });
  C.lamp(cx - 9, F + 6, cz + 14, { drop: 0.3, r: 0.2, power: 14, range: 14, color: 0xff9a6a, group: 'bigTop' });
  yield;
  // the bleachers: five tiers of boards round the ring, seats and the whole town on them
  for (let t = 0; t < 5; t++) {
    const r = 16 + t * 2.6, y = F + 0.7 * (t + 1);
    for (let a = 0.35; a < TAU - 0.35; a += 2.2 / r) C.obox(cx + Math.cos(a) * r, y - 0.35, cz + Math.sin(a) * r, 2.7, 0.7, 2.4, -a + Math.PI / 2, 'wood', { bevel: 0, collide: t < 1 });
    arcSeats(C, cx, cz, r - 0.2, 0.4, TAU - 0.4, y, { gap: 0.72, empty: 0.28, seed: 50 + t, kinds: [...SEATED, 'seatedSuit'] });
    yield;
  }
  yield;
  // wagons parked along the way in: a painted body, canvas roof, spoked wheels, a cage with its bars
  for (let i = 0; i < 5; i++) {
    const x = -128 - i * 9, z = -312 - (i % 2) * 4, yaw = 0.2 * (i - 2);
    C.obox(x, F + 1.6, z, 6, 2.2, 2.6, yaw, 'wood', { tint: [[0.5, 0.1, 0.08], [0.15, 0.3, 0.4], [0.5, 0.4, 0.1]][i % 3] });
    C.obox(x, F + 3.1, z, 6.4, 0.5, 2.9, yaw, 'canvas', { collide: false, tint: cream });
    for (const [dx, dz2] of [[-2, -1.3], [2, -1.3], [-2, 1.3], [2, 1.3]]) C.at(x, z).shape(new THREE.CylinderGeometry(0.7, 0.7, 0.14, 12).rotateX(Math.PI / 2).translate(x + dx * Math.cos(yaw) + dz2 * Math.sin(yaw), F + 0.7, z - dx * Math.sin(yaw) + dz2 * Math.cos(yaw)), 'wood', { pos: [0, 0, 0], tint: [0.3, 0.2, 0.1] });
    if (i % 2 === 0) for (let k = 0; k < 16; k++) { const bz = z - 1.3 + (k / 15) * 2.6; C.cyl(x + Math.cos(yaw) * 3.05, F + 0.9, bz, 0.03, 1.4, 'iron', { seg: 4, collide: false }); }
  }
  // the carousel: a canopy on poles, horses that are not horses, riders on the poles
  const kx = -118, kz = -318;
  C.cyl(kx, F, kz, 0.3, 6, 'brass', { seg: 10 });
  C.at(kx, kz).shape(new THREE.CylinderGeometry(0.2, 4.4, 1.6, 24).translate(kx, F + 6.8, kz), 'canvas', { pos: [0, 0, 0], tint: red, collide: false });
  C.cyl(kx, F, kz, 4.2, 0.4, 'wood', { seg: 24 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU, x = kx + Math.cos(a) * 3.2, z = kz + Math.sin(a) * 3.2, cy = F + 1.35 + (i % 2) * 0.5;
    C.cyl(x, F + 0.4, z, 0.03, 5.2, 'brass', { seg: 5, collide: false });
    C.put(horseGeo(), i % 3 === 1 ? 'gilt' : 'plaster', x, cy, z, { yaw: -a, tilt: (i % 2 ? 0.12 : -0.08) });
    if (i % 4 !== 3) C.put(fig('puppet'), 'figure', x, cy - 0.25, z, { yaw: -a, s: 0.6 });   // a rider, limp in the saddle
  }
  yield;
  for (let x = -135; x > -226; x -= 14) streetLamp(C, x, F, -300, { power: 11, range: 12, color: 0xffa070 });
  litter(C, R, -230, -110, -366, -292, F, 36);
  yield* dressCircus(C); dressed(C);
  C.spawns.arrival = { pos: [-124, F + 0.05, -340], yaw: Math.PI / 2 };
  C.marks.arrival = { pos: [-104, F + 1.62, -331], look: [-126, F + 5, -336] };
  C.marks.ring = { pos: [cx + 14, F + 4.5, cz + 2], look: [cx, F + 3, cz - 1] };
  C.marks.bleachers = { pos: [cx - 10, F + 4.6, cz - 6], look: [cx + 18, F + 4, cz + 12] };
  C.marks.wagons = { pos: [-108, F + 2.4, -306], look: [-132, F + 2, -314] };
  C.marks.carousel = { pos: [-111.5, F + 2.6, -313], look: [-118, F + 1.8, -318] };
  C.marks.roof = { pos: [cx + 8, F + 4, cz + 16], look: [cx, F + 22, cz - 4] };
  return yield* C.finish();
}

// ---------------------------------------------------------------- the backdrop cliffs
// One cliff: a theatre flat as tall as a cliff, painted as a landscape for some show nobody
// remembers. Painted scenery is made of flat shapes laid over each other (sky, far peaks, sea,
// hills, a line of pines), each with a hard edge: from the city those edges are what you read in
// the murk, where a plain slab reads as a wall. Then what the water did to it: silt stains up to
// the height it lay buried, and now and then a rip with its flap of canvas hanging out.
// Each shape is a thin cut-out laid 2-8 cm in front of the canvas (one material, merged with the
// rest of the cell: no extra draw calls). base: the floor of the flat; R: its own random numbers.
const SCENE = {
  sky: [[0.42, 0.5, 0.6], [0.56, 0.46, 0.38], [0.36, 0.4, 0.54], [0.5, 0.36, 0.32]],
  rock: [[0.52, 0.44, 0.36], [0.46, 0.38, 0.34], [0.42, 0.42, 0.46]],
  sea: [0.2, 0.34, 0.44], hills: [[0.3, 0.42, 0.22], [0.36, 0.4, 0.2]], pines: [0.1, 0.19, 0.11],
  moon: [0.86, 0.82, 0.66], cloud: [0.7, 0.68, 0.64], stain: [0.13, 0.11, 0.08], rip: [0.02, 0.02, 0.025],
};
function paintedFlat(C, x, z, base, w, hgt, yaw, lean, R) {
  const H = hgt / 2, X = w / 2, pos = [x, base + H, z], rot = [lean, yaw, 0];
  const pick = (a) => a[Math.floor(R() * a.length)], jit = (c, k = 0.12) => c.map((v) => v * (1 - k + R() * 2 * k));
  const paint = (geo, tint, layer) => C.at(x, z).shape(geo.translate(0, 0, 0.16 + layer * 0.02), 'canvas', { pos, rot, tint, collide: false, proxy: false });
  // a shape from the bottom edge up to a line across the flat (heights in metres above the bottom)
  const upTo = (line, y0 = 0) => {
    const sh = new THREE.Shape(); sh.moveTo(-X, y0 - H);
    for (const [u, v] of line) sh.lineTo(u, v - H);
    sh.lineTo(X, y0 - H); return new THREE.ShapeGeometry(sh);
  };
  const across = (N, f) => Array.from({ length: N + 1 }, (_, i) => { const u = -X + (w * i) / N; return [u, f(u, i)]; });
  const sky = pick(SCENE.sky), kind = Math.floor(R() * 3);           // 0 peaks, 1 sea cliffs, 2 hills
  // the canvas itself, painted sky (the back is bare: the timber frame is drawn by the braces)
  C.at(x, z).shape(new THREE.BoxGeometry(w, hgt, 0.3), 'canvas', { pos, rot, tint: jit(sky, 0.06), collide: false, proxy: false });
  // painted sky: a pale band at the horizon, clouds, a moon on some
  const horizon = hgt * (kind === 2 ? 0.42 : 0.3);
  paint(upTo(across(8, () => horizon + hgt * 0.12 + (R() - 0.5) * 1.2)), sky.map((v) => Math.min(1, v * 1.25)), 0);
  for (let i = 0, nc = 1 + Math.floor(R() * 3); i < nc; i++) {
    const cw = 3 + R() * 4, cy = hgt * (0.62 + R() * 0.3) - H, cx = (R() - 0.5) * (w - cw * 2);
    paint(new THREE.CircleGeometry(1, 14).scale(cw, cw * 0.22, 1).translate(cx, cy, 0), jit(SCENE.cloud), 1);
  }
  if (R() < 0.3) paint(new THREE.CircleGeometry(1.4 + R() * 1.4, 20).translate((R() - 0.5) * (w - 6), hgt * (0.7 + R() * 0.2) - H, 0), SCENE.moon, 1);
  // far peaks: jagged on mountain flats, flat-topped headlands over the sea, low on the hills
  const rock = jit(pick(SCENE.rock)), peaks = Array.from({ length: 2 + Math.floor(R() * 2) }, () => [(R() - 0.5) * w, 4 + R() * 5]);
  const ridge = (u) => {
    if (kind === 1) return horizon + 2 + (Math.abs(u) > X * 0.35 ? hgt * 0.22 : 0) + (R() - 0.5) * 1.5;      // headlands both sides
    const top = kind === 0 ? hgt * 0.32 : hgt * 0.1;
    let v = horizon + top * 0.35;
    for (const [pu, pw] of peaks) v = Math.max(v, horizon + top * (1 - Math.abs(u - pu) / (pw * (kind === 0 ? 1 : 2.2))));
    return v + (R() - 0.5) * (kind === 0 ? 1.6 : 0.5);
  };
  paint(upTo(across(kind === 0 ? 22 : 12, ridge)), rock, 2);
  // the scene painter's strata: darker strokes across the rock, below its lowest edge
  for (let i = 0, ns = kind === 2 ? 0 : 3 + Math.floor(R() * 3); i < ns; i++) {
    const v = horizon + 1 + R() * (kind === 0 ? hgt * 0.1 : 1.5) - H, u0 = -X + R() * w * 0.5, l = 3 + R() * w * 0.4;
    paint(new THREE.PlaneGeometry(l, 0.22 + R() * 0.2).translate(Math.min(u0 + l / 2, X - l / 2), v, 0), rock.map((c) => c * 0.62), 3);
  }
  // the sea, flat to the horizon, with a few white strokes for waves
  if (kind === 1) {
    paint(new THREE.PlaneGeometry(w * (0.7 + R() * 0.2), 2.4).translate((R() - 0.5) * w * 0.2, horizon + 0.8 - H, 0), jit(SCENE.sea), 3);
    for (let i = 0; i < 4; i++) paint(new THREE.PlaneGeometry(1 + R() * 2, 0.12).translate((R() - 0.5) * w * 0.6, horizon + R() * 1.4 - H, 0), SCENE.cloud, 4);
  }
  // rolling hills in front, then a row of pines along their foot
  const hb = horizon - (kind === 1 ? 2 : 0), hill = jit(pick(SCENE.hills)), ph = R() * TAU;
  paint(upTo(across(14, (u) => hb - 1 + 2.2 * Math.sin(u * 0.32 + ph) + 1.2 * Math.sin(u * 0.71 + ph * 2))), hill, 5);
  const tb = hb - 6 - R() * 3, trees = [];
  for (let u = -X; u < X - 0.4; ) {
    const tw = 0.9 + R() * 0.9, th = 2.2 + R() * 2.6;
    trees.push([u, tb], [u + tw / 2, tb + th], [Math.min(X, u + tw), tb]);
    u += tw * (0.75 + R() * 0.4);
  }
  paint(upTo(trees), jit(SCENE.pines), 6);
  // the water's work: silt stain up to where it lay buried, ragged at its top
  paint(upTo(across(10, () => 3.5 + R() * 2.5)), jit(SCENE.stain, 0.2), 7);
  // a rip now and then: the dark gap, and its flap of canvas hanging forward
  if (R() < 0.28) {
    const ru = (R() - 0.5) * (w - 6), rv = 8 + R() * (hgt - 20) - H, rw = 1.6 + R() * 2.5, rh = 3 + R() * 5;
    const sh = new THREE.Shape(); sh.moveTo(ru - rw / 2, rv + rh / 2); sh.lineTo(ru + rw / 2, rv + rh / 2 - 0.4);
    sh.lineTo(ru + rw * 0.2, rv - rh * 0.1); sh.lineTo(ru + rw * 0.35, rv - rh / 2); sh.lineTo(ru - rw * 0.15, rv); sh.closePath();
    paint(new THREE.ShapeGeometry(sh), SCENE.rip, 8);
    const flap = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-rw / 2, 0, 0), new THREE.Vector3(rw * 0.3, -rh * 0.8, 0), new THREE.Vector3(rw / 2, -0.4, 0)]);
    flap.computeVertexNormals(); flap.rotateX(-0.5 - R() * 0.4).translate(ru, rv + rh / 2, 0.12);
    paint(twoSided(flap), jit(sky.map((v) => v * 0.8)), 8);
  }
}

export function* buildCliffs(mats) {
  const D = DEEP.districts.cliffs, A = D.area, C = new Cells(D.zone, mats, A), R = rng(88), F = D.floor;
  C.silt(-110, 110, -420, -372, F, { t: 3 });
  const desc = DEEP.avenues.find((a) => a.id === 'theDescent').path.filter((p) => p[2] <= -372);
  road(C, [[0, -76.5, -372], ...desc], 14, { seed: 14, every: 26, base: F });
  yield;
  // the cliffs: three ranks of painted scenery, each flat as tall as a cliff, each a landscape
  // painted for some forgotten show (see paintedFlat). They rise from the floor to 50-62 m and run
  // the city's whole north edge (and round its corners); each leans a little, braced from behind.
  const bands = [[0.34, 0.4, 0.5], [0.2, 0.3, 0.4], [0.16, 0.26, 0.17], [0.08, 0.12, 0.08]];     // sky, sea, hills, wood (the rubble's colours)
  let n = 0;
  for (let rank = 0; rank < 3; rank++) {
    const z = -417 + rank * 12;
    for (let x = -290 + rank * 11; x < 290; x += 22 + R() * 4) {
      if (rank < 2 && Math.abs(x) < 14) continue;            // leave the way to the first stage open
      const w = 16 + R() * 6, hgt = 46 + R() * 16 - rank * 6, yaw = (R() - 0.5) * 0.3, lean = (R() - 0.5) * 0.06;
      paintedFlat(C, x, z, F - 2, w, hgt, yaw, lean, rng(9000 + n * 7 + rank));
      const y0 = F - 2 + hgt;
      // the batten at its top and the ropes running up out of sight; braces behind
      C.obox(x, y0, z, w + 1, 0.5, 0.6, yaw, 'wood', { collide: false });
      for (const s of [-0.3, 0.3]) C.cyl(x + s * w, y0, z, 0.03, 18, 'fabric', { seg: 3, collide: false });
      for (const s of [-0.35, 0.35]) C.obox(x + s * w * Math.cos(yaw), F + hgt * 0.35, z + 4 - s * w * Math.sin(yaw), 0.4, hgt * 0.7, 0.4, yaw, 'wood', { collide: false });
      n++;
    }
    yield;
  }
  // rubble of old sets heaped at their feet: wrecked flats, columns, cut-out trees
  for (let i = 0; i < 46; i++) {
    const x = -140 + R() * 280, z = -412 + R() * 36;
    if (Math.abs(x) < 20 && z > -412) continue;
    C.obox(x, F + 0.2 + R() * 0.6, z, 1 + R() * 4, 0.3 + R(), 1 + R() * 3, R() * 3, R() < 0.5 ? 'silt' : 'canvas', { collide: false, bevel: 0, tint: R() < 0.5 ? null : bands[Math.floor(R() * 3)] });
  }
  yield;
  // the first stage: the 1912 opening night's boards, small and plain at the foot of the cliffs
  const s = DEEP.lastFind.stage;
  C.box(s.x0, s.y0, s.z0, s.x1, s.y1, s.z1, 'wood', { tint: [0.4, 0.34, 0.3] });
  for (const sx of [-1, 1]) { C.box(sx * 9.6 - 0.5, s.y1, s.z0 + 1, sx * 9.6 + 0.5, s.y1 + 9, s.z0 + 2, 'plaster'); C.box(sx * 9.6 - 0.5, s.y1, s.z1 - 2, sx * 9.6 + 0.5, s.y1 + 9, s.z1 - 1, 'plaster'); }
  C.box(-10, s.y1 + 9, s.z0 + 1, 10, s.y1 + 10.2, s.z0 + 2, 'gilt', { collide: false });
  C.box(-9, s.y1, s.z0 - 1, 9, s.y1 + 9, s.z0 - 0.6, 'canvas', { tint: [0.22, 0.2, 0.28], collide: false, bevel: 0 });
  for (let i = 0; i < 9; i++) C.sphere(-8 + i * 2, s.y1 + 0.1, s.z1 + 0.15, 0.06, i === 4 ? 'brass' : 'bulb', { seg: 6 });     // the footlights, the middle one dead
  C.box(-9.4, s.y0, s.z1, 9.4, s.y1 - 0.5, s.z1 + 3, 'wood', { collide: false });                           // the apron steps
  C.lamp(0, s.y1 + 7, -402, { drop: 0.3, r: 0.2, power: 26, range: 18, color: 0xffd7a0, group: 'firstStage' });
  C.lamp(-6, s.y1 + 1, -392, { drop: 0.2, r: 0.12, power: 8, range: 9, color: 0xffb877, group: 'firstStage' });
  // an audience of one: the first rows are empty, and a single chair stands at the centre
  C.put(seatGeos().frame, 'iron', 0, F, -388, { yaw: 0 }); C.put(seatGeos().velvet, 'velvet', 0, F, -388, { yaw: 0 });
  litter(C, R, -20, 20, -394, -372, F, 14);
  yield* dressCliffs(C); dressed(C);
  C.spawns.arrival = { pos: [0, -77.5, -372], yaw: 0 };
  C.marks.arrival = { pos: [3, -74.6, -370], look: [0, -82, -404] };
  C.marks.stage = { pos: [6, -85.4, -394.5], look: [0, s.y1 + 1.6, -404] };
  C.marks.cliffs = { pos: [0, F + 8, -380], look: [-10, F + 30, -418] };
  C.marks.painted = { pos: [-60, F + 6, -396], look: [-90, F + 28, -416] };
  return yield* C.finish();
}

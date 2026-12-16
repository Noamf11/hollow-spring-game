// The baths' entrance hall (zone `bathsEntrance`): the way in from Rue Tiède to the Great Hall.
// You came in this way before the game starts, with the key; both doors stand open.
//
//   street door (x 0, z 32.3) --- ticket hall under the dome --- the Great Hall's south door (z 22.3)
//
// Three bays across x -9.7..9.7 (z 22.6..32.0, floor y 0, terrazzo like the hall's):
//   - the middle one under a dome on pendentives: the four arches spring at y 2.3 and meet the
//     dome's ring at 7.0, the dome rises to 11.5 round a 1.6 m oculus of glass (cracked: rain
//     comes in, there is a puddle by the booth); eight globes hang round the ring (lamp group `dome`);
//   - the ticket booth in the middle (2.4 x 1.6 m, mahogany and brass), its last ticket half torn
//     off the roll, the brass turnstiles either side, the tariff board on the booth's roof;
//   - west, the cloakroom: 24 tall lockers, some doors open; the locked service door at z 30;
//   - east, the waiting room: benches, the lost-property shelf, the laundry counter under the
//     towel hatch, stacks of mildewed towels.
// Only the inner half of the shell is here (the street face is z 32.0..32.3, the side walls
// x +-9.7..10.0); the outer half and the roof are the `baths` zone's (baths.front.js).
import * as THREE from 'three';
import { ZoneBuilder } from '../kit/builder.js';
import { wallFace, PROFILES } from '../kit/ornament.js';
import { openDoor, closedDoor } from '../kit/props.js';
import * as wear from '../kit/wear.js';
import { T } from './town.layout.js';
import { GROUND_WINDOWS } from './baths.front.js';
import { rng } from '../../util.js';

const E = T.entranceHall, F0 = T.y.floor, FR = T.bathsFront;
const [RX0, RX1, RZ0, RZ1] = E.room;               // -9.7, 9.7, 22.6, 32.0
const BAY = 4.7, PIER = 0.2;                       // the middle bay is x -4.7..4.7; its walls 0.4 thick
const CZ = (RZ0 + RZ1) / 2, HALF = (RZ1 - RZ0) / 2;  // the dome's centre (27.3) and half-span (4.7)
const SPRING = 7.0 - HALF, RING = 7.0, CROWN = 11.5, OCULUS = 0.8, SIDE_CEIL = 5.5;
const RP = Math.hypot(HALF, HALF);                 // the pendentives' sphere
const SD = T.doors.streetDoor, GD = T.doors.southDoor;

export function buildBathsEntrance(mats) {
  const b = new ZoneBuilder('bathsEntrance', mats);
  const rnd = rng(1898);
  shell(b, rnd);
  dome(b, rnd);
  booth(b, rnd);
  cloakroom(b, rnd);
  waitingRoom(b, rnd);
  smallThings(b, rnd);

  wear.dust(b, 0.5);

  b.gi = { min: [RX0 - 0.3, -0.2, RZ0 - 0.6], max: [RX1 + 0.3, CROWN + 0.2, RZ1 + 0.3], res: [8, 5, 5] };
  b.env = { pos: [0, 1.7, 30.2], min: [RX0, F0, RZ0], max: [RX1, CROWN, RZ1] };
  b.bake = { times: { golden: 0, dusk: 2 }, time: 0, glass: 1 };
  b.spawns.start = { pos: [0, F0 + 0.05, 31.2], yaw: 0 };
  b.marks.ticketHall = { pos: [0.6, F0 + 1.62, 31.5], look: [0, 2.6, 24.0] };
  b.marks.cloakroom = { pos: [-5.2, F0 + 1.62, 31.4], look: [-9.2, 1.1, 24.0] };
  b.marks.dome = { pos: [2.4, F0 + 1.62, 29.6], look: [0, CROWN, CZ] };
  b.marks.southDoor = { pos: [0, F0 + 1.62, 25.6], look: [0, 1.4, 18.0] };

  const zone = b.build();
  zone.title = 'the baths’ entrance hall';
  zone.areas = T.areas.bathsEntrance;
  zone.neighbors = (T.neighbors.bathsEntrance || []).slice();
  // both doors of the way in stand open from the start (see docs/town.md)
  zone.doors = [{ id: SD.id, open: true, at: [SD.x, SD.sill, SD.z] }, { id: GD.id, open: true, at: [GD.x, GD.sill, GD.z] }];
  return zone;
}

// ------------------------------------------------------------------ floor, walls, ceilings
function shell(b, rnd) {
  // the floor: terrazzo on a slab, with a threshold of solid stone under each door (the Great
  // Hall's own threshold is drawn by the hall; here it only carries you)
  b.box(RX0, F0 - 0.3, RZ0, RX1, F0, RZ1, 'bathTerrazzo', { bevel: 0 });
  b.solid(GD.x - GD.w / 2, F0 - 0.3, RZ0 - 0.62, GD.x + GD.w / 2, F0, RZ0);
  b.box(SD.x - SD.w / 2, F0 - 0.3, RZ1, SD.x + SD.w / 2, F0, RZ1 + 0.3, 'bathDress', { bevel: 0.01 });
  // a border of dark marble round the room and a compass rose under the dome (terrazzo strips)
  for (const [a, c, d, e] of [[RX0, RZ0, RX1, RZ0 + 0.25], [RX0, RZ1 - 0.25, RX1, RZ1], [RX0, RZ0, RX0 + 0.25, RZ1], [RX1 - 0.25, RZ0, RX1, RZ1]]) b.box(a, F0, c, d, F0 + 0.002, e, 'bathBlack', { collide: false, bevel: 0, shadow: false });
  b.add(new THREE.RingGeometry(3.3, 3.42, 48).rotateX(-Math.PI / 2).translate(0, F0 + 0.003, CZ), 'bathBronze', { collide: false, proxy: false, shadow: false });
  // the street front's inner half: the door, its transom, the windows; the towel hatch's back
  const ops = [{ c: SD.x, w: SD.w, sill: 0, h: SD.h }, { c: 0, w: SD.w, sill: 3.56, h: 0.42 },
    ...GROUND_WINDOWS.map((c) => ({ c, w: 1.4, sill: 0.9, h: 2.2, arch: true, rise: 0.5 }))];
  b.wallX({ z: RZ1 + 0.15, x0: RX0 - 0.3, x1: RX1 + 0.3, y0: F0, y1: RING + 0.2, t: 0.3, mat: 'bathPlasterIn', openings: ops, trim: { faces: [-1], mat: 'bathMahogany', profile: PROFILES.architrave, sill: true } });
  const hx = (FR.towelHatch.x0 + FR.towelHatch.x1) / 2;
  b.box(FR.towelHatch.x0 - 0.04, F0 + 0.9, RZ1 - 0.04, FR.towelHatch.x1 + 0.04, F0 + 1.32, RZ1, 'bathBoards', { collide: false, bevel: 0.005 });
  void hx;
  // the side walls' inner halves (the boiler house west, the offices east); the service door
  b.wallZ({ x: RX0 - 0.15, z0: RZ0, z1: RZ1, y0: F0, y1: SIDE_CEIL + 0.2, t: 0.3, mat: 'bathPlasterIn', openings: [{ c: 30, w: 1.1, h: 2.3, arch: false }] });
  closedDoor(b, 'z', RX0 - 0.05, 30, 1.1, 2.3, F0, { mat: 'bathBoards', arch: false });
  b.wallZ({ x: RX1 + 0.15, z0: RZ0, z1: RZ1, y0: F0, y1: SIDE_CEIL + 0.2, t: 0.3, mat: 'bathPlasterIn' });
  // the north wall is the Great Hall's south wall; this is its face on this side, in the
  // entrance hall's finish, with the arch of the hall's door
  b.wallX({ z: RZ0 + 0.01, x0: RX0, x1: RX1, y0: F0, y1: RING + 0.2, t: 0.02, mat: 'bathPlasterIn', openings: [{ c: GD.x, w: GD.w, sill: 0, h: GD.h, arch: true, rise: GD.w / 2 }],
    trim: { faces: [1], mat: 'bathDress', profile: PROFILES.archivolt } });
  // the middle bay's walls toward the side bays: an arched opening under each great arch
  for (const sx of [-1, 1]) bayWall(b, sx * BAY);
  // the side bays' flat ceilings (coffered with plain beams), a cornice round them
  for (const sx of [-1, 1]) {
    const xa = sx < 0 ? RX0 : BAY + PIER, xb = sx < 0 ? -BAY - PIER : RX1;
    b.box(xa, SIDE_CEIL, RZ0, xb, SIDE_CEIL + 0.15, RZ1, 'bathStucco', { bevel: 0 });
    for (let z = RZ0 + 1.55; z < RZ1 - 0.5; z += 1.55) b.box(xa, SIDE_CEIL - 0.22, z - 0.1, xb, SIDE_CEIL, z + 0.1, 'bathStucco', { collide: false, bevel: 0.015 });
  }
  // a dado of green-glazed tiles to 1.4 m on every wall, a bronze-coloured border on top

  const dado = (axis, at, f, s0, s1, gaps) => {
    const F = wallFace(b, axis, at, f);
    let s = s0;
    for (const [a, c] of [...gaps, [s1, s1]]) { if (a - s > 0.1) { F.box(s, F0 + 0.12, a, F0 + 1.4, 0, 0.015, 'bathTiles'); F.box(s, F0, a, F0 + 0.12, 0, 0.03, 'bathBlack'); F.box(s, F0 + 1.4, a, F0 + 1.46, 0, 0.03, 'bathDress'); } s = c; }
  };
  dado('x', RZ1, -1, RX0, RX1, [[-SD.w / 2 - 0.12, SD.w / 2 + 0.12], [FR.towelHatch.x0 - 1.6, FR.towelHatch.x1 + 1.2]]);
  dado('x', RZ0 + 0.02, 1, RX0, RX1, [[-GD.w / 2 - 0.25, GD.w / 2 + 0.25], [-BAY - PIER, -BAY + PIER], [BAY - PIER, BAY + PIER]]);
  dado('z', RX0, 1, RZ0, RZ1, [[29.4, 30.6], [RZ0, 28.2]]);
  dado('z', RX1, -1, RZ0, RZ1, []);

  // wear: damp rising from the floor, the plaster blown over the side walls, a water stain on
  // the ceiling under the roof's bad corner
  const walls = [
    { axis: 'x', at: RZ1 + 0.15, t: 0.3, face: -1, s0: RX0, s1: RX1, y0: F0, y1: SIDE_CEIL },
    { axis: 'z', at: RX0 - 0.15, t: 0.3, face: 1, s0: RZ0, s1: RZ1, y0: F0, y1: SIDE_CEIL },
    { axis: 'z', at: RX1 + 0.15, t: 0.3, face: -1, s0: RZ0, s1: RZ1, y0: F0, y1: SIDE_CEIL },
  ];
  for (const [i, w] of walls.entries()) {
    wear.damp(b, w, { count: 3, size: [0.8, 1.6], seed: 120 + i });
    wear.cracks(b, w, { count: 2, seed: 130 + i });
  }
  wear.decal(b, [7.6, SIDE_CEIL - 0.005, 24.4], [0, -1, 0], 2.6, 2.0, 'ring', { tint: wear.TINT.damp });
  wear.decal(b, [-7.2, SIDE_CEIL - 0.005, 30.6], [0, -1, 0], 1.8, 1.4, 'mould', { tint: wear.TINT.damp });
  wear.floor(b, [RX0, RZ0, RX1, RZ1], F0, { kinds: { walk: 3, blotch: 2, damp: 1, ring: 1 }, seed: 140 });
}

// The wall between the middle bay and a side bay: up to the great arch (a half circle springing at
// y 2.3), with an arched opening 4.2 m wide through it.
function bayWall(b, x) {
  const s = new THREE.Shape();
  s.moveTo(RZ0, F0); s.lineTo(RZ1, F0); s.lineTo(RZ1, SPRING);
  s.absarc(CZ, SPRING, HALF, 0, Math.PI, false); s.lineTo(RZ0, F0);
  const hole = new THREE.Path(), w = 4.2, h = 3.0, rise = 1.0;
  hole.moveTo(CZ - w / 2, F0 + 0.001); hole.lineTo(CZ + w / 2, F0 + 0.001); hole.lineTo(CZ + w / 2, F0 + h);
  hole.absellipse(CZ, F0 + h, w / 2, rise, 0, Math.PI, false); hole.closePath();
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: 2 * PIER, bevelEnabled: false, curveSegments: 24 });
  // the drawing's x is z, its y is y, its depth is x
  g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)).setPosition(x + PIER, 0, 0));
  b.add(g, 'bathPlasterIn');
  // the archivolt on both faces and a keystone
  for (const f of [-1, 1]) {
    const F = wallFace(b, 'z', x + f * PIER, f);
    const pts = []; for (let i = 0; i <= 16; i++) { const a = Math.PI - (Math.PI * i) / 16; pts.push([CZ + Math.cos(a) * w / 2, F0 + h + Math.sin(a) * rise]); }
    F.box(CZ - w / 2 - 0.25, F0, CZ - w / 2, F0 + h, 0, 0.04, 'bathDress');
    F.box(CZ + w / 2, F0, CZ + w / 2 + 0.25, F0 + h, 0, 0.04, 'bathDress');
    for (let i = 0; i < pts.length - 1; i++) F.box(Math.min(pts[i][0], pts[i + 1][0]), Math.min(pts[i][1], pts[i + 1][1]), Math.max(pts[i][0], pts[i + 1][0]), Math.max(pts[i][1], pts[i + 1][1]) + 0.22, 0, 0.04, 'bathDress');
    F.moulding(PROFILES.string, RZ0, RZ1, SPRING, 'bathDress');
  }
}

// ------------------------------------------------------------------ the dome on pendentives
// One sheet: from the corners (y 2.3) the pendentives curve up to the ring (y 7.0), then the dome
// rises to the oculus. Both are drawn in rings round the centre so there is no seam between them.
function dome(b, rnd) {

  const segs = 48, pos = [], idx = [];
  const rows = [];
  // pendentives: from the square's edge in to the ring
  for (let k = 0; k <= 6; k++) rows.push({ kind: 'pend', t: 1 - k / 6 });
  // the dome: from the ring up to the oculus
  const phiMax = Math.acos(OCULUS / HALF);
  for (let k = 1; k <= 12; k++) rows.push({ kind: 'dome', phi: (phiMax * k) / 12 });
  for (const r of rows) {
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      let rad, y;
      if (r.kind === 'pend') {
        const edge = HALF / Math.max(Math.abs(ca), Math.abs(sa));      // the square's edge this way
        rad = HALF + (edge - HALF) * r.t;
        y = SPRING + Math.sqrt(Math.max(0, RP * RP - rad * rad));
      } else {
        rad = HALF * Math.cos(r.phi);
        y = RING + (CROWN - RING) * Math.sin(r.phi);
      }
      pos.push(ca * rad, y, CZ + sa * rad);
    }
  }
  const W = segs + 1;
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < segs; i++) {
    const a = j * W + i, c = a + 1, d = a + W, e = d + 1;
    idx.push(a, d, c, c, d, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g.computeVertexNormals();
  // the sheet is seen from below: make sure its faces point down into the room
  const n = g.attributes.normal; let down = 0; for (let i = 0; i < n.count; i++) down += n.getY(i);
  if (down > 0) { g.setIndex(idx.map((v, i) => idx[i - (i % 3) + [0, 2, 1][i % 3]])); g.computeVertexNormals(); }
  const flat = g.toNonIndexed(); flat.computeVertexNormals();
  b.add(flat, 'bathStucco', { collide: false });
  // the ring's moulding, the oculus's bronze rim and its glass (one pane cracked through), the
  // shaft up to the roof's lantern, gilded ribs down the dome
  b.add(new THREE.TorusGeometry(HALF - 0.06, 0.09, 6, 64).rotateX(Math.PI / 2).translate(0, RING, CZ), 'bathDress', { collide: false });
  b.add(new THREE.TorusGeometry(OCULUS + 0.05, 0.06, 6, 32).rotateX(Math.PI / 2).translate(0, CROWN, CZ), 'bathBronze', { collide: false });
  b.add(new THREE.CylinderGeometry(OCULUS, OCULUS, 12.2 - CROWN, 24, 1, true).translate(0, (CROWN + 12.2) / 2, CZ), 'bathPlasterIn', { collide: false, shadow: false });
  const glass = new THREE.CircleGeometry(OCULUS, 24, 0.3, Math.PI * 2 - 0.9).rotateX(Math.PI / 2).translate(0, 12.15, CZ);
  b.add(glass, 'glass', { collide: false, shadow: false });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, pts = [];
    for (let k = 0; k <= 8; k++) { const p = (phiMax * k) / 8; const rr = HALF * Math.cos(p) - 0.03; pts.push(new THREE.Vector3(Math.cos(a) * rr, RING + (CROWN - RING) * Math.sin(p) - 0.03, CZ + Math.sin(a) * rr)); }
    b.sweep([[-0.05, 0], [0.05, 0], [0.04, 0.05], [-0.04, 0.05]], pts, 'bathDress', { shadow: false });
  }
  // eight globes round the ring (lamp group `dome`)
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2, r = HALF - 0.5;
    b.lamp(Math.cos(a) * r, RING - 0.05, CZ + Math.sin(a) * r, { group: 'dome', id: 'domeGlobe' + (i + 1), drop: 0.9, r: 0.17, power: 16, range: 11, color: 0xffcf98 });
  }
  // rain through the cracked pane: the stain down the dome, the puddle by the booth
  wear.decal(b, [0.4, CROWN - 0.25, CZ + 0.9], [-0.1, -0.6, -0.8], 1.2, 2.2, 'drips', { tint: wear.TINT.damp });
  b.water({ id: 'oculusPuddle', x0: -1.5, z0: CZ + 0.85, x1: 1.2, z1: CZ + 2.1, floorY: F0 - 0.03, level: F0 + 0.006, fullLevel: F0 + 0.006, emptyLevel: F0 - 0.035, caustics: 0, murk: 0.15, leaves: 3 });

}

// ------------------------------------------------------------------ booth and turnstiles
function booth(b, rnd) {

  const x0 = -1.2, x1 = 1.2, z0 = CZ - 0.8, z1 = CZ + 0.8, ft = 1.05, top = 2.25;
  // mahogany base with panels, a brass-framed glass upper, a roof with a cornice
  b.box(x0, F0, z0, x1, F0 + ft, z1, 'bathMahogany', { bevel: 0.01 });
  for (const [a, c] of [[-1.05, -0.15], [0.15, 1.05]]) b.box(a, F0 + 0.18, z1, c, F0 + ft - 0.12, z1 + 0.02, 'bathMahogany', { collide: false, bevel: 0.006 });
  b.box(x0 - 0.04, F0 + ft, z0 - 0.04, x1 + 0.04, F0 + ft + 0.05, z1 + 0.06, 'bathMahogany', { collide: false, bevel: 0.01 });
  for (const [a, c, d, e] of [[x0, z0, x1, z0 + 0.02], [x0, z0, x0 + 0.02, z1], [x1 - 0.02, z0, x1, z1]]) b.box(a, F0 + ft + 0.05, c, d, top, e, 'glass', { collide: false, bevel: 0, shadow: false });
  // the front glass with the ticket window (an arched hole at the counter)
  b.box(x0, F0 + ft + 0.45, z1 - 0.02, x1, top, z1, 'glass', { collide: false, bevel: 0, shadow: false });
  b.box(x0, F0 + ft + 0.05, z1 - 0.02, -0.25, F0 + ft + 0.45, z1, 'glass', { collide: false, bevel: 0, shadow: false });
  b.box(0.25, F0 + ft + 0.05, z1 - 0.02, x1, F0 + ft + 0.45, z1, 'glass', { collide: false, bevel: 0, shadow: false });
  for (const x of [x0, -0.25, 0.25, x1]) b.box(x - 0.02, F0 + ft, z1 - 0.03, x + 0.02, top, z1 + 0.01, 'bathBronze', { collide: false, bevel: 0 });
  for (const x of [x0, x1]) b.box(x - 0.02, F0 + ft, z0 - 0.03, x + 0.02, top, z0 + 0.01, 'bathBronze', { collide: false, bevel: 0 });
  b.box(x0 - 0.1, top, z0 - 0.1, x1 + 0.1, top + 0.18, z1 + 0.1, 'bathMahogany', { bevel: 0.02 });
  b.solid(x0, F0 + ft, z0, x1, top, z1);
  // the speaking grille and the ticket roll on the counter: the last ticket half torn off
  b.add(new THREE.CircleGeometry(0.09, 16).translate(0, F0 + ft + 0.32, z1 + 0.012), 'bathBronze', { collide: false, proxy: false });
  b.cyl(0.55, F0 + ft + 0.05, z1 - 0.25, 0.045, 0.07, 'bathEnamel', { collide: false, seg: 12 });
  b.obox(0.5, F0 + ft + 0.052, z1 - 0.12, 0.05, 0.002, 0.2, 0.25, 'bathEnamel', { collide: false, bevel: 0 });
  b.obox(0.47, F0 + ft + 0.051, z1 - 0.02, 0.05, 0.002, 0.05, 0.7, 'bathEnamel', { collide: false, bevel: 0 });
  // the tariff board on the roof, facing the street door; its little brass lamp is dead
  b.box(-1.0, top + 0.18, CZ + 0.3, 1.0, top + 1.18, CZ + 0.36, 'bathBlack', { bevel: 0.01 });
  b.box(-1.04, top + 0.14, CZ + 0.28, 1.04, top + 1.22, CZ + 0.3, 'bathMahogany', { collide: false, bevel: 0.01 });
  for (let i = 0; i < 6; i++) b.box(-0.85, top + 1.0 - i * 0.13, CZ + 0.361, -0.85 + 0.9 + (i % 3) * 0.15, top + 1.03 - i * 0.13, CZ + 0.363, 'bathEnamel', { collide: false, bevel: 0, shadow: false });
  for (let i = 0; i < 6; i++) b.box(0.45, top + 1.0 - i * 0.13, CZ + 0.361, 0.85, top + 1.03 - i * 0.13, CZ + 0.363, 'bathEnamel', { collide: false, bevel: 0, shadow: false });
  // turnstiles: a brass post with three arms, one each side of the booth
  for (const x of E.turnstiles) {
    b.cyl(x, F0, CZ, 0.09, 0.95, 'bathBronze', { seg: 12, collide: false });
    b.cyl(x, F0 + 0.95, CZ, 0.12, 0.08, 'bathBronze', { seg: 12, collide: false });
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.4, L = 0.48;
      b.add(new THREE.CylinderGeometry(0.022, 0.022, L, 8).rotateZ(Math.PI / 2 - 0.35).rotateY(a).translate(x + Math.cos(a) * L / 2, F0 + 0.88, CZ - Math.sin(a) * L / 2), 'bathBronze', { collide: false });
    }
    b.solid(x - 0.45, F0, CZ - 0.45, x + 0.45, F0 + 1.0, CZ + 0.45);
    // a brass rail from the turnstile to the arch's pier: you go round by the booth
    const xe = Math.sign(x) * (BAY - PIER);
    b.rail([[x + Math.sign(x) * 0.45, CZ], [xe, CZ]], F0, { h: 0.95, mat: 'bathBronze', ornate: false });
  }
  wear.floor(b, [-2.2, CZ + 0.9, 2.2, CZ + 3.0], F0, { kinds: { walk: 3, ring: 1 }, seed: 150 });

}

// ------------------------------------------------------------------ the cloakroom
function cloakroom(b, rnd) {

  // 24 lockers: 12 along the west wall, 12 back to back on a bench row in the bay
  const bank = (x, z0, face, n, seed) => {
    const w = 0.4, d = 0.5, h = 1.95, R = rng(seed);
    const xa = face > 0 ? x : x - d, xb = face > 0 ? x + d : x;
    b.box(xa, F0 + 0.1, z0, xb, F0 + h, z0 + n * w, 'bathLocker', { bevel: 0.01 });
    b.box(xa + 0.03, F0, z0 + 0.03, xb - 0.03, F0 + 0.1, z0 + n * w - 0.03, 'bathBlack', { collide: false, bevel: 0 });
    const fx = face > 0 ? xb : xa;
    for (let i = 0; i < n; i++) {
      const zc = z0 + (i + 0.5) * w;
      // the door's edges (dark gaps), louvres, a brass number plate
      b.box(fx - 0.004, F0 + 0.12, zc - w / 2, fx + 0.004, F0 + h - 0.02, zc - w / 2 + 0.008, 'bathBlack', { collide: false, bevel: 0, shadow: false });
      for (let k = 0; k < 4; k++) b.box(fx - 0.006, F0 + 1.55 + k * 0.06, zc - 0.1, fx + 0.006, F0 + 1.57 + k * 0.06, zc + 0.1, 'bathBlack', { collide: false, bevel: 0, shadow: false });
      b.box(fx - 0.008, F0 + 1.35, zc - 0.04, fx + 0.008, F0 + 1.41, zc + 0.04, 'bathBronze', { collide: false, bevel: 0 });
      // a few doors stand open: the inside dark, the door swung out
      if (R() < 0.22) {
        b.box(face > 0 ? fx - 0.012 : fx + 0.002, F0 + 0.14, zc - w / 2 + 0.02, face > 0 ? fx - 0.002 : fx + 0.012, F0 + h - 0.04, zc + w / 2 - 0.02, 'bathDark', { collide: false, bevel: 0, shadow: false });
        const ang = 0.6 + R() * 1.0;
        b.obox(fx + face * Math.sin(ang) * w / 2, F0 + (h + 0.12) / 2, zc - w / 2 + Math.cos(ang) * w / 2, w - 0.02, h - 0.16, 0.02, face > 0 ? -ang : ang, 'bathLocker', { collide: false, bevel: 0.004 });
      }
    }
  };
  bank(RX0, 23.0, 1, 12, 161);
  bank(-6.6, 23.4, -1, 6, 162);
  bank(-6.6, 23.4, 1, 6, 163);
  // a bench in front of the wall lockers, a towel left on it, a coat hook rail on the bay wall
  b.box(-8.75, F0 + 0.42, 23.2, -8.35, F0 + 0.47, 27.6, 'bathBoards', { bevel: 0.01 });
  for (const z of [23.5, 25.4, 27.3]) b.box(-8.7, F0, z - 0.03, -8.4, F0 + 0.42, z + 0.03, 'bathIron', { collide: false, bevel: 0 });
  b.solid(-8.75, F0, 23.2, -8.35, F0 + 0.47, 27.6);
  b.obox(-8.55, F0 + 0.5, 25.0, 0.42, 0.05, 0.55, 0.2, 'bathTowel', { collide: false, bevel: 0.02 });
  b.box(-BAY - PIER - 0.04, F0 + 1.7, 28.6, -BAY - PIER, F0 + 1.76, 31.4, 'bathMahogany', { collide: false, bevel: 0.005 });
  for (let z = 28.8; z < 31.3; z += 0.35) b.box(-BAY - PIER - 0.12, F0 + 1.66, z - 0.01, -BAY - PIER - 0.04, F0 + 1.72, z + 0.01, 'bathBronze', { collide: false, bevel: 0 });
  // a dressing gown on one hook
  b.obox(-BAY - PIER - 0.16, F0 + 1.15, 29.85, 0.12, 1.1, 0.5, 0, 'bathTowel', { collide: false, bevel: 0.04 });
  wear.floor(b, [RX0, 23.0, -4.9, 31.8], F0, { kinds: { walk: 2, blotch: 1 }, seed: 164 });

}

// ------------------------------------------------------------------ the waiting room and laundry
function waitingRoom(b, rnd) {

  // two benches along the east wall, backs to it
  for (const [z0, z1] of [[23.2, 25.6], [26.4, 28.8]]) {
    b.box(RX1 - 0.55, F0 + 0.42, z0, RX1 - 0.1, F0 + 0.47, z1, 'bathBoards', { bevel: 0.01 });
    b.box(RX1 - 0.12, F0 + 0.5, z0, RX1 - 0.08, F0 + 0.95, z1, 'bathBoards', { collide: false, bevel: 0.01 });
    for (const z of [z0 + 0.15, (z0 + z1) / 2, z1 - 0.15]) b.box(RX1 - 0.5, F0, z - 0.03, RX1 - 0.15, F0 + 0.42, z + 0.03, 'bathIron', { collide: false, bevel: 0 });
    b.solid(RX1 - 0.55, F0, z0, RX1 - 0.08, F0 + 0.47, z1);
  }
  // the laundry counter under the towel hatch: mahogany top, a brass bell, stacked towels
  const c0 = FR.towelHatch.x0 - 1.4, c1 = FR.towelHatch.x1 + 1.0;
  b.box(c0, F0, RZ1 - 0.75, c1, F0 + 0.92, RZ1 - 0.15, 'bathMahogany', { bevel: 0.01 });
  b.box(c0 - 0.04, F0 + 0.92, RZ1 - 0.8, c1 + 0.04, F0 + 0.97, RZ1 - 0.12, 'bathMahogany', { collide: false, bevel: 0.01 });
  b.cyl(c0 + 0.4, F0 + 0.97, RZ1 - 0.5, 0.05, 0.04, 'bathBronze', { collide: false, seg: 12, rTop: 0.01 });
  const R = rng(171);
  for (let s = 0; s < 3; s++) {
    let y = F0 + 0.97; const x = c0 + 1.1 + s * 0.5;
    for (let k = 0; k < 4 + Math.floor(R() * 4); k++) { const hh = 0.05 + R() * 0.02; b.obox(x + (R() - 0.5) * 0.04, y + hh / 2, RZ1 - 0.45, 0.4, hh, 0.32, (R() - 0.5) * 0.12, 'bathTowel', { collide: false, bevel: 0.015 }); y += hh; }
  }
  // more towels on the floor, mildewed, in a heap by the counter
  for (let k = 0; k < 5; k++) b.obox(c1 + 0.3 + R() * 0.4, F0 + 0.03 + k * 0.045, RZ1 - 1.1 + R() * 0.3, 0.5, 0.05, 0.38, R() * 3, 'bathTowel', { collide: false, bevel: 0.02 });
  wear.decal(b, [c1 + 0.5, F0 + 0.004, RZ1 - 1.0], [0, 1, 0], 1.2, 1.0, 'mould', { tint: wear.TINT.damp });
  // the lost-property shelf on the east wall: umbrellas, a hat, odd shoes, a parcel
  const sx = RX1 - 0.02;
  for (const y of [1.2, 1.65]) b.box(sx - 0.35, F0 + y - 0.03, 29.4, sx, F0 + y, 31.2, 'bathMahogany', { bevel: 0.006 });
  b.cyl(sx - 0.18, F0 + 1.2, 29.7, 0.12, 0.1, 'bathBlack', { collide: false, seg: 14 });
  b.cyl(sx - 0.18, F0 + 1.3, 29.7, 0.07, 0.07, 'bathBlack', { collide: false, seg: 14 });
  b.obox(sx - 0.17, F0 + 1.24, 30.3, 0.1, 0.08, 0.26, 0.2, 'bathMahogany', { collide: false, bevel: 0.02 });
  b.obox(sx - 0.17, F0 + 1.24, 30.55, 0.1, 0.08, 0.26, -0.1, 'bathBlack', { collide: false, bevel: 0.02 });
  b.obox(sx - 0.17, F0 + 1.74, 30.8, 0.26, 0.18, 0.34, 0.1, 'bathBoards', { collide: false, bevel: 0.01 });
  for (const [z, a] of [[29.6, 0.12], [29.8, -0.08]]) b.add(new THREE.CylinderGeometry(0.012, 0.03, 0.9, 6).rotateX(a).translate(sx - 0.2, F0 + 0.46, z), 'bathBlack', { collide: false });

}

// ------------------------------------------------------------------ the small things
function smallThings(b, rnd) {

  // the street door's two leaves, open into the hall against the wall
  openDoor(b, 'x', RZ1 + 0.15, SD.x, SD.w, SD.h, F0, { mat: 'bathBoards', swing: -1, depth: -0.15, arch: false, knob: 'bathIron', t: 0.08 });
  // its iron night bar, lifted off and lying on the floor
  b.obox(1.7, F0 + 0.035, 31.25, 2.7, 0.07, 0.06, 0.18, 'bathIron', { collide: false, bevel: 0.01 });
  for (const x of [-1.45, 1.45]) b.box(x - 0.05, F0 + 1.05, RZ1 - 0.08, x + 0.05, F0 + 1.2, RZ1, 'bathIron', { collide: false, bevel: 0.005 });
  // the hook by the street door where a lantern can hang (empty for now)
  b.box(1.66, F0 + 1.82, RZ1 - 0.05, 1.7, F0 + 1.9, RZ1, 'bathIron', { collide: false, bevel: 0 });
  b.add(new THREE.TorusGeometry(0.035, 0.008, 6, 12, Math.PI).rotateY(Math.PI / 2).translate(1.68, F0 + 1.8, RZ1 - 0.08), 'bathIron', { collide: false, proxy: false });
  // a child's rubber duck by the puddle, a little lost
  const dx = -1.85, dz = CZ + 2.3;
  b.sphere(dx, F0 + 0.045, dz, 0.05, 'bathDuck', { seg: 12 });
  b.sphere(dx + 0.035, F0 + 0.105, dz - 0.01, 0.032, 'bathDuck', { seg: 10 });
  b.add(new THREE.ConeGeometry(0.014, 0.035, 8).rotateZ(-Math.PI / 2).translate(dx + 0.075, F0 + 0.1, dz - 0.01), 'bathBronze', { collide: false, proxy: false, shadow: false });
  // a mop bucket, a chair knocked over in the waiting room, a newspaper's worth of leaves blown in
  b.cyl(7.6, F0, 25.6, 0.17, 0.3, 'bathIron', { collide: false, seg: 14, rTop: 0.19 });
  b.obox(6.6, F0 + 0.22, 27.4, 0.42, 0.04, 0.42, 0.7, 'bathBoards', { collide: false, bevel: 0.01 });
  b.obox(6.85, F0 + 0.21, 27.15, 0.04, 0.42, 0.42, 0.7, 'bathBoards', { collide: false, bevel: 0.01 });
  for (let i = 0; i < 14; i++) wear.decal(b, [(rnd() - 0.5) * 4, F0 + 0.004, RZ1 - 0.4 - rnd() * 3], [0, 1, 0], 0.18, 0.12, 'blotch', { tint: wear.TINT.silt, rot: rnd() * 6 });

}

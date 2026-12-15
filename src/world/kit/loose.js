// loose.js: loose things made in code, for any zone: café chairs and tables, crates, bottles, a
// lifebuoy, planks, and light things the air plays with: sheets of music, a programme, a hat, an
// umbrella, a music stand. They are not part of the architecture: each one moves by real physics (see
// src/physics/rigid.js) and can be pushed over, carried and thrown (src/play/play.js).
//
// Each maker returns a description:
//   { name ('the chair'), sound (the knock it makes, see play.js), parts (the shape the physics
//     feels: boxes, cylinders, capsules, hulls; see src/physics/shapes.js), mass (kg), volume
//     (water it pushes aside, when not the parts' own), friction, restitution,
//     pieces: [{ role, geo }] }
// `role` names the material a zone gives the piece ('wood', 'marble', 'iron', 'glass', 'canvas'),
// so the same chair can be dark in one room and pale in another. All geometry is in the thing's
// own frame: +y up, its front toward -z, the origin near its middle (where the physics holds it).
// The physics shape is simpler than the picture (four legs are four boxes, the curved back one
// slab), but always the same size, so a chair stands on its legs, not on air.
//
// make(desc, mats) turns the pieces into one mesh per material (a chair is one draw call);
// new LooseSet(desc, mats, n) draws n of the same thing together (six chairs: still one).
import * as THREE from 'three';
import { boxUV } from './geom.js';
import { rng } from '../../util.js';

const Q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const place = (g, at = [0, 0, 0], rot = null) => {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...at), rot || new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
  return (g.index ? g.toNonIndexed() : g).applyMatrix4(m);
};
const box = (hx, hy, hz, at, rot) => place(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), at, rot);
const cyl = (rTop, rBot, h, seg, at, rot) => place(new THREE.CylinderGeometry(rTop, rBot, h, seg), at, rot);

// A bentwood café chair: round seat, four legs, a ring between them, a back of two posts and
// two rails. About 4 kg.
export function chair() {
  const legs = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  const wood = [
    cyl(0.21, 0.205, 0.03, 22, [0, 0, 0]),                                  // seat
    ...legs.map(([sx, sz]) => cyl(0.014, 0.012, 0.435, 8, [sx * 0.155, -0.2325, sz * 0.155])),
    place(new THREE.TorusGeometry(0.155 * Math.SQRT2, 0.008, 5, 24), [0, -0.27, 0], Q(Math.PI / 2, 0, 0)),   // the ring holding the legs
    ...[-1, 1].map((sx) => cyl(0.013, 0.014, 0.42, 8, [sx * 0.15, 0.21, 0.185])),                          // back posts
    box(0.17, 0.035, 0.012, [0, 0.38, 0.19]),                                                               // top rail
    box(0.15, 0.014, 0.01, [0, 0.22, 0.19]),                                                                // middle rail
  ];
  return {
    name: 'the chair', sound: 'chairClatter',
    parts: [
      { cylinder: [0.015, 0.21], mass: 1.3 },
      ...legs.map(([sx, sz]) => ({ box: [0.015, 0.2175, 0.015], at: [sx * 0.155, -0.2325, sz * 0.155], mass: 0.45 })),
      { box: [0.17, 0.2, 0.015], at: [0, 0.215, 0.185], mass: 1.1 },
    ],
    volume: 0.0075,                 // (wood about 0.6 as heavy as water: a chair in the pool floats)
    friction: 0.5, restitution: 0.15,
    height: 0.45,                   // its origin above the floor when it stands
    pieces: [{ role: 'wood', geo: wood }],
  };
}

// A small round café table: a marble top on a cast-iron stem and a heavy cast-iron foot, 35 kg.
// The foot is the heaviest part (as in real bistro tables) so a bump slides the table along
// instead of tipping it; a hard knock at the top edge can still put it over.
export function cafeTable() {
  return {
    name: 'the café table', sound: 'tableClank',
    parts: [
      { cylinder: [0.0125, 0.3], at: [0, 0.3475, 0], mass: 13 },
      { cylinder: [0.33, 0.022], mass: 1.5 },
      { cylinder: [0.015, 0.23], at: [0, -0.345, 0], mass: 20 },
    ],
    friction: 0.6, restitution: 0.05,
    height: 0.36,
    pieces: [
      { role: 'marble', geo: [cyl(0.3, 0.3, 0.025, 30, [0, 0.3475, 0])] },
      { role: 'iron', geo: [
        cyl(0.022, 0.026, 0.66, 10, [0, 0.005, 0]),
        cyl(0.06, 0.03, 0.03, 12, [0, 0.32, 0]),           // the collar under the top
        cyl(0.2, 0.23, 0.03, 26, [0, -0.345, 0]),          // the foot
        cyl(0.03, 0.07, 0.06, 12, [0, -0.3, 0]),
      ] },
    ],
  };
}

// A wooden crate, 50 x 40 x 40 cm, 11 kg: boards round a box, a post at each corner. Empty and
// nailed shut, so it floats. Heavy enough to stand on (see TUNING.physics.solidMass).
export function crate() {
  const wood = [box(0.235, 0.19, 0.185, [0, 0, 0])];
  for (const sy of [-1, 1]) {
    for (const sz of [-1, 1]) wood.push(box(0.21, 0.07, 0.012, [0, sy * 0.1, sz * 0.188]));   // boards on the long sides
    for (const sx of [-1, 1]) wood.push(box(0.012, 0.07, 0.16, [sx * 0.238, sy * 0.1, 0]));   // ...and the short ones
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) wood.push(box(0.022, 0.2, 0.022, [sx * 0.228, 0, sz * 0.178]));
  return {
    name: 'the crate', sound: 'crateThud',
    parts: [{ box: [0.25, 0.2, 0.2] }], mass: 11,
    friction: 0.75, restitution: 0.03,
    height: 0.2,
    pieces: [{ role: 'wood', geo: wood }],
  };
}

// A green glass bottle, corked and empty (it floats). Its shape for the physics is three
// cylinders: body, shoulder and neck. (A hull, the smallest dent-free shape round the outline,
// fits better, but the engine finds only one or two touching points between a hull and a floor
// made of many triangles, and a standing bottle then topples over by itself. Round cylinders
// stand, and roll like a bottle.)
export function bottle() {
  const prof = [[0, -0.15], [0.032, -0.15], [0.036, -0.14], [0.036, 0.055], [0.03, 0.09], [0.018, 0.115], [0.0145, 0.135], [0.0165, 0.142], [0.015, 0.16], [0, 0.16]];
  const glass = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 14);
  return {
    name: 'the bottle', sound: 'bottleClink',
    parts: [{ cylinder: [0.105, 0.036], at: [0, -0.045, 0] }, { cylinder: [0.015, 0.027], at: [0, 0.08, 0] }, { cylinder: [0.035, 0.0155], at: [0, 0.125, 0] }],
    mass: 0.5, volume: 0.00085,
    friction: 0.4, restitution: 0.3,
    height: 0.15,
    pieces: [{ role: 'glass', geo: [place(glass)] }],
  };
}

// A lifebuoy: a cork ring in painted canvas, 72 cm across. The physics sees eight short capsules
// round the ring (a ring has a hole, so it cannot be one hull).
export function lifebuoy() {
  const R = 0.3, r = 0.055, n = 8, parts = [];
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a).multiply(Q(Math.PI / 2, 0, 0));
    parts.push({ capsule: [R * Math.tan(Math.PI / n), r], at: [Math.cos(a) * R, 0, Math.sin(a) * R], rot: q.toArray() });
  }
  return {
    name: 'the lifebuoy', sound: 'buoyThump',
    parts, mass: 2.5, volume: 2 * Math.PI * Math.PI * R * r * r,
    friction: 0.8, restitution: 0.25,
    height: r,
    pieces: [{ role: 'canvas', geo: [place(new THREE.TorusGeometry(R, r, 10, 32), [0, 0, 0], Q(Math.PI / 2, 0, 0))], keepUv: true }],
  };
}

// A pine plank, 1.3 m long: the kind left lying about in a building being repaired.
export function plank(len = 1.3) {
  return {
    name: 'the plank', sound: 'plankKnock',
    parts: [{ box: [len / 2, 0.0175, 0.08] }], mass: 3.6 * (len / 1.3),
    friction: 0.6, restitution: 0.1,
    height: 0.0175,
    pieces: [{ role: 'wood', geo: [box(len / 2, 0.0175, 0.08)] }],
  };
}

// ---- light things: they fall, flutter and blow about (the air: src/physics/aero.js) ----------
// A thing with `aero` is pushed by the air according to how it faces it: area (m²) and chord (m)
// of its flat face (its own +y side), cn (how hard the air pushes square on), ct (the rub along
// it), lift (how readily a gust lifts its edge off a floor), spinDrag (the air holding back its
// tumbling). `shove`: its share of a walk-into (paper slides away from a shoe; see push.js).

// A loose sheet: 'music' (two leaves of music paper, 23.5 x 31 cm, 6 g) or 'programme' (a folded
// concert programme of thin card, 15 x 21 cm, 20 g). Thicker than real paper (3-4 mm), because
// the physics needs a little thickness to keep a sheet from slipping into a floor, and nobody
// sees a sheet edge-on from closer than that. Its printed side is up (+y); the zone paints it
// (role 'paper', see sheetTexture()).
export function sheet(kind = 'music') {
  const prog = kind === 'programme';
  const w = prog ? 0.15 : 0.235, l = prog ? 0.21 : 0.31, t = prog ? 0.002 : 0.0015;
  return {
    name: prog ? 'the programme' : 'the sheet of music', sound: 'paperSlide',
    parts: [{ box: [w / 2, t, l / 2] }], mass: prog ? 0.02 : 0.006,
    friction: 0.45, restitution: 0,
    angularDamping: 0.8,
    aero: { area: w * l, chord: (w + l) / 2, cn: 1.2, ct: 0.04, lift: prog ? 0.25 : 0.4, spinDrag: 0.25 },
    shove: 0.5,
    height: t,
    pieces: [{ role: 'paper', geo: [box(w / 2, t, l / 2)], keepUv: true }],
  };
}

// A cylinder from point a to point b (a leg, a rod), radius r at a and r2 at b.
function rod(a, b, r, r2 = r, seg = 6) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  return place(new THREE.CylinderGeometry(r2, r, len, seg), A.addScaledVector(d, 0.5).toArray(), q);
}

// An iron music stand: three splayed legs, a rod and a tilted desk with a ledge for the music,
// 1.2 m to the top of the desk, 3 kg. Most of its weight is high up in the desk, so a bump at
// chest height tips it over (as a real one goes over when a musician brushes past). The desk
// faces -z (where the player sits); its face leans back 20 degrees. The physics stands it on
// three small feet at the leg tips.
export function musicStand() {
  const F = -0.55, hub = -0.36, legR = 0.3;
  const legs = [0, 1, 2].map((i) => { const a = (i / 3) * Math.PI * 2 + Math.PI / 6; return [Math.sin(a) * legR, Math.cos(a) * legR]; });
  const tilt = Q(0.35, 0, 0), desk = [0, 0.64, 0.04];
  const iron = [
    ...legs.map(([x, z]) => rod([x, F + 0.008, z], [0, hub, 0], 0.008, 0.01)),
    ...legs.map(([x, z]) => place(new THREE.SphereGeometry(0.014, 6, 4), [x, F + 0.01, z])),     // the feet
    cyl(0.02, 0.022, 0.05, 8, [0, hub, 0]),                                // the hub the legs meet at
    cyl(0.011, 0.011, 1.0, 8, [0, hub + 0.5, 0]),                          // the rod
    cyl(0.016, 0.016, 0.05, 8, [0, 0.23, 0]),                              // the clamp that sets its height
    box(0.25, 0.165, 0.003, desk, tilt),                                    // the desk
    // its frame (thin bars round the edge, standing a little proud of the face)
    ...[-1, 1].map((sy) => box(0.25, 0.007, 0.006, new THREE.Vector3(0, sy * 0.16, -0.004).applyQuaternion(tilt).add(new THREE.Vector3(...desk)).toArray(), tilt)),
    ...[-1, 1].map((sx) => box(0.007, 0.165, 0.006, new THREE.Vector3(sx * 0.245, 0, -0.004).applyQuaternion(tilt).add(new THREE.Vector3(...desk)).toArray(), tilt)),
    // the ledge the music stands on, along the desk's bottom edge
    box(0.25, 0.004, 0.024, new THREE.Vector3(0, -0.165, -0.022).applyQuaternion(tilt).add(new THREE.Vector3(...desk)).toArray(), tilt),
    rod([0, 0.48, 0], [0, 0.56, 0.01], 0.011),                            // the neck up into the desk
  ];
  return {
    name: 'the music stand', sound: 'standClatter',
    parts: [
      ...legs.map(([x, z]) => ({ box: [0.014, 0.03, 0.014], at: [x, F + 0.03, z], mass: 0.4 })),
      { cylinder: [0.46, 0.012], at: [0, hub + 0.46, 0], mass: 0.7 },
      { box: [0.25, 0.165, 0.012], at: desk, rot: tilt.toArray(), mass: 1.1 },
    ],
    friction: 0.5, restitution: 0.1,
    height: -F,
    pieces: [{ role: 'iron', geo: iron }],
  };
}

// A straw boater, the summer hat of 1912: a flat crown, a stiff brim 32 cm across and a ribbon
// round the crown. 150 g. The brim catches the air, so a hat sails a little as it falls. Roles:
// 'straw' and 'band' (the ribbon).
export function hat() {
  return {
    name: 'the hat', sound: 'hatPat',
    parts: [{ cylinder: [0.003, 0.16], at: [0, -0.032, 0], mass: 0.06 }, { cylinder: [0.035, 0.085], mass: 0.09 }],
    volume: 0.0009,
    friction: 0.6, restitution: 0.15,
    aero: { area: Math.PI * 0.16 * 0.16, chord: 0.3, cn: 0.9, ct: 0.05, lift: 0.15, spinDrag: 0.3 },
    shove: 0.7,
    height: 0.035,
    pieces: [
      { role: 'straw', geo: [cyl(0.16, 0.16, 0.006, 32, [0, -0.032, 0]), cyl(0.083, 0.086, 0.064, 24, [0, 0.003, 0])] },
      { role: 'band', geo: [cyl(0.0875, 0.0875, 0.026, 24, [0, -0.015, 0])] },
    ],
  };
}

// A gentleman's umbrella, rolled and lying on the floor: 90 cm from the steel tip (+x) to the
// crook of the handle (-x), half a kilo. Roles: 'cloth' (the furled canopy), 'wood' (the
// handle), 'iron' (the shaft and the tip).
export function umbrella() {
  // the furled canopy: fattest near the handle where the cloth is gathered, tapering to the tip
  const prof = [[0, 0.36], [0.006, 0.36], [0.016, 0.3], [0.03, 0.05], [0.036, -0.12], [0.03, -0.18], [0.012, -0.21], [0, -0.21]];
  const canopy = place(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 10), [0, 0, 0], Q(0, 0, -Math.PI / 2));
  const along = Q(0, 0, -Math.PI / 2);   // a cylinder's +y laid along +x
  return {
    name: 'the umbrella', sound: 'umbrellaClack',
    parts: [{ capsule: [0.27, 0.033], at: [0.06, 0, 0], rot: along.toArray(), mass: 0.38 }, { box: [0.06, 0.012, 0.05], at: [-0.44, -0.021, 0.03], mass: 0.14 }],
    friction: 0.55, restitution: 0.1,
    height: 0.033,
    pieces: [
      { role: 'cloth', geo: [canopy] },
      { role: 'iron', geo: [cyl(0.006, 0.006, 0.86, 6, [0.02, 0, 0], along), cyl(0.0015, 0.006, 0.05, 6, [0.43, 0, 0], along)] },
      // the grip and its crook, lying flat (in the floor's plane)
      { role: 'wood', geo: [cyl(0.013, 0.012, 0.12, 8, [-0.4, 0, 0], along), place(new THREE.TorusGeometry(0.045, 0.012, 6, 12, Math.PI), [-0.46, 0, 0.045], Q(Math.PI / 2, 0, Math.PI / 2))] },
    ],
  };
}

// The print on a sheet: 'music' (staves of handwritten notes, foxed with age, a tide line where
// it lay in water) or 'programme' (a printed concert programme in a ruled border). Painted in
// code; `seed` makes each copy's wear its own. u runs across the sheet, v along it.
export function sheetTexture(kind = 'music', seed = 7) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 340;
  const g = c.getContext('2d'), R = rng(seed);
  g.fillStyle = kind === 'programme' ? '#e8dcc0' : '#ece3cb'; g.fillRect(0, 0, 256, 340);
  // the paper's own grain and the foxing of fifty years (small brown spots)
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${120 + R() * 40},${100 + R() * 30},60,${R() * 0.06})`; g.fillRect(R() * 256, R() * 340, 1 + R() * 3, 1 + R() * 3); }
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(150,105,55,${0.08 + R() * 0.18})`; g.beginPath(); g.arc(R() * 256, R() * 340, 1 + R() * 3.5, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = '#3a3128'; g.fillStyle = '#2e2620';
  if (kind === 'programme') {
    g.lineWidth = 3; g.strokeRect(12, 12, 232, 316); g.lineWidth = 1; g.strokeRect(19, 19, 218, 302);
    g.textAlign = 'center'; g.font = 'bold 22px serif'; g.fillText('PROGRAMME', 128, 64);
    g.font = 'italic 15px serif'; g.fillText('Afternoon Concert', 128, 88); g.fillText('on the Bath Terrace', 128, 106);
    g.fillRect(96, 118, 64, 1.5);
    g.font = '11px serif'; g.textAlign = 'left';
    for (let i = 0; i < 7; i++) {
      const y = 146 + i * 22;
      g.fillText(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][i] + '.', 30, y);
      g.fillRect(52, y - 4, 70 + R() * 60, 2.2);                     // the title, too faded to read
      for (let x = 160; x < 210; x += 4) g.fillRect(x, y - 1, 1.2, 1.2);   // dotted leader to the page edge
      g.fillRect(214, y - 4, 12, 2.2);
    }
    g.textAlign = 'center'; g.font = 'italic 10px serif'; g.fillText('Admission to the Terrace with the Bath Ticket', 128, 308);
  } else {
    g.fillRect(70, 22, 116, 3);                                       // the title, inked over
    g.lineWidth = 0.9;
    for (let st = 0; st < 9; st++) {
      const y0 = 44 + st * 32;
      for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(16, y0 + k * 4); g.lineTo(240, y0 + k * 4); g.stroke(); }
      for (const x of [16, 72 + R() * 6, 128 + R() * 6, 184 + R() * 6, 240]) { g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + 16); g.stroke(); }
      // notes: heads on lines and spaces, stems up or down
      for (let x = 26; x < 232; x += 9 + R() * 9) {
        if (R() < 0.15) continue;
        const y = y0 + Math.round(R() * 10 - 1) * 2, up = y > y0 + 8;
        g.beginPath(); g.ellipse(x, y, 2.6, 1.8, -0.4, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.moveTo(up ? x + 2.4 : x - 2.4, y); g.lineTo(up ? x + 2.4 : x - 2.4, up ? y - 12 : y + 12); g.stroke();
      }
    }
  }
  // the tide line of an old soaking across one corner
  g.strokeStyle = 'rgba(120,85,45,0.35)'; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(0, 250 + R() * 30); g.bezierCurveTo(80, 270, 150, 320, 190 + R() * 30, 340); g.stroke();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

// Turns a description's pieces into a mesh (or a group of meshes, one per material).
// mats: role -> material. Geometry uv is in metres, scaled by the material's texture size.
export function make(desc, mats) {
  const meshes = desc.pieces.map((p) => {
    const m = new THREE.Mesh(pieceGeometry(p, mats), mats[p.role]); m.castShadow = true; m.receiveShadow = true;
    return m;
  });
  if (meshes.length === 1) return meshes[0];
  const grp = new THREE.Group(); grp.add(...meshes);
  return grp;
}
function pieceGeometry(p, mats) {
  const mat = mats[p.role];
  if (!mat) throw new Error(`no material for "${p.role}"`);
  const g = merge(p.geo, p.keepUv);
  if (!p.keepUv) boxUV(g, mat.userData.texScale || 1);
  return g;
}

// Several of the same thing (six chairs) drawn together: one InstancedMesh per material, so the
// whole set costs as many draw calls as one of them. Each copy is moved through its slot: set the
// slot's position and quaternion like any object's, then call commit(). Add `meshes` to the scene.
// (The set is never left out of view as a whole: its copies move, so the box three.js would test
// against the view goes stale. The hall is one room; drawing a chair behind you costs little.)
export class LooseSet {
  constructor(desc, mats, count) {
    this.meshes = desc.pieces.map((p) => {
      const m = new THREE.InstancedMesh(pieceGeometry(p, mats), mats[p.role], count);
      m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      return m;
    });
    this.slots = Array.from({ length: count }, (_, i) => new Slot(this, i));
  }
}
class Slot extends THREE.Object3D {
  constructor(set, i) { super(); this.set = set; this.index = i; }
  commit() {
    this.updateMatrix();
    for (const m of this.set.meshes) { m.setMatrixAt(this.index, this.matrix); m.instanceMatrix.needsUpdate = true; }
  }
}

// Joins geometries (non-indexed) into one, keeping position and normal (three.js's own normals,
// smooth round a leg or a seat's edge), and uv when asked.
function merge(list, keepUv) {
  const geos = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const n = geos.reduce((s, g) => s + g.attributes.position.count, 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = keepUv ? new Float32Array(n * 2) : null;
  let o = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, o * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
    if (uv && g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (uv) out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

// The lifebuoy's paint: four red and four white bands round the ring, sun-faded, with the grime
// of years in a corner of the hall. Painted in code (u runs round the ring).
export function buoyTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d'), R = rng(41);
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#e9e1cf' : '#b9402e'; g.fillRect(i * 32, 0, 33, 64); }
  for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${70 + R() * 50},${60 + R() * 40},40,${R() * 0.12})`; g.fillRect(R() * 256, R() * 64, 1 + R() * 5, 1 + R() * 3); }
  // the rope lines where the grab rope was tied (dark stripes across each white band)
  g.fillStyle = 'rgba(60,45,30,0.55)';
  for (let i = 1; i < 8; i += 2) g.fillRect(i * 32 + 14, 0, 4, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

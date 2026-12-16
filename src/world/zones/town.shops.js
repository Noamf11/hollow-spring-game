// The buildings round the square (docs/town.md, section 1): the colonnade on the west side with
// the Café du Kursaal and Pianos Bressolier in its back half, the piano shop's back room on the
// park's retaining wall, Rue du Parc running west with Odette's Garage du Parc and its petrol pump,
// the newspaper kiosk by the tram stop, and the east row of four-floor houses with the tobacconist,
// the florist and Pâtisserie Lamourette (its yard, the outside stair with the broken step, Théo's
// kitchen upstairs with page 4 of the Sigh framed above the range).
//
// Two kinds of place. The lived-in ones (Lucienne's shop and back room, Théo's shop, yard and
// kitchen, Odette's garage) are clean, warm-lit and present-day: a kettle, a radio, fresh flowers,
// a bicycle, handwritten cards. Everything else stopped on 23 March 1979: roll shutters down,
// paint flaking, curtains drawn for 47 years.
//
// Every meeting point comes from town.layout.js (T); this file builds only what stands on it.
// Exports buildShops(b), called by town.js inside the zone `town`. Its things to use with E (the
// piano benches, the framed page) and the hiding places are in town.shops.play.js.
//
// Cells: what stands below 4 m goes into b.region 'low', the upper facades and roofs into 'high'
// (town.layout.js cellSplitY), so the square can draw only the low part from far away.
import * as THREE from 'three';
import { T, bayZ } from './town.layout.js';
import { PROFILES, cornice } from '../kit/ornament.js';
import { lathe } from '../kit/geom.js';
import * as print from '../kit/print.js';
import { addShopMaterials, TINTS } from './town.shops.mats.js';
import { face, P, fbox, wall, surround, houseWindow, downpipe, gutter, rng, uprightPiano, grandPiano, pianoBench, bicycle, kettle, mug, flowers, radio, lanternCage, lanternGlow, signLetters, cyl, ball, stain, drips, wallFoot, printed } from './town.shops.parts.js';
export { signLetters };
import { buildEastRow } from './town.shops.east.js';
import { buildParc } from './town.shops.parc.js';

const Y = T.y.street;                 // -0.9: the square, the walk, Rue du Parc
const FL = Y + 0.012;                 // the shops' own floors, a hair over the square's paving
const C = T.colonnade;

// Where things stand that town.shops.play.js and the people need (world metres).
// Before buildShops: load the kit's printed sheets (the shop signs are cut from them) and add
// their materials to the set the builder uses. town.js awaits this once while the town loads; if
// the sheets cannot be loaded (a unit test in Node), the signs are left out and nothing fails.
export async function prepareShops(mats, { quality = 'medium', anisotropy = 8 } = {}) {
  try {
    await print.load({ quality, anisotropy });
    for (const [k, m] of Object.entries(print.materials())) if (!(k in mats) || !mats[k]) mats[k] = m;
    return true;
  } catch (e) { return false; }
}

export const SHOP_PLACES = {
  benches: [],                        // the six piano benches of the back room (filled while building)
  pianoBench: T.backRoom.bench.pos,   // the third one: page 3
  framedPage: T.patisserie.framedPage.pos,
  hides: T.attendant.hides,
};
// Where the townsfolk stand (another builder's people code places them here): position, the way
// they face (yaw: 0 = north, -z; PI/2 = west), and the free space kept in front of each (1.5 m).
export const SHOP_PEOPLE = {
  lucienne: { pos: T.people.lucienne.pos, yaw: -Math.PI / 2, zone: 'town', note: 'at the door of Pianos Bressolier, facing the square' },
  theo: { pos: T.people.theo.pos, yaw: Math.PI / 2, zone: 'town', note: 'leaning in the door of Pâtisserie Lamourette, facing west' },
  odette: { pos: T.people.odette.pos, yaw: 0, zone: 'town', note: 'by the petrol pump of the Garage du Parc, facing north' },
};

export function buildShops(b) {
  addShopMaterials(b.mats);
  const region0 = b.region;
  b.region = 'low';
  colonnade(b);
  cafe(b);
  pianoShop(b);
  backRoom(b);
  buildParc(b);
  buildEastRow(b);
  b.region = 'low';
  marks(b);
  b.region = region0;
  return b;
}

// ---------------------------------------------------------------- the colonnade ("la Galerie")
// Tuscan columns of cream sandstone on two lines, an entablature, a coffered ceiling where the
// pigeons live, the lead roof walk with its balustrade (taken down over bays 1 and 2, where the
// restoration scaffold reaches it). Ten lanterns hang in the walk, one per bay.
function colZ(i) { return i === 0 ? C.z0 + 0.32 : i === C.bays ? C.z1 - 0.32 : C.z0 + i * C.bay; }
function tuscanColumn(b, x, z) {
  const geo = b.cached('tsTuscan', () => {
    const h = C.columnTop - Y, r = C.colD / 2;
    // plinth, torus, shaft with a gentle taper and swelling, astragal, echinus, abacus
    const prof = [[0, 0], [r * 1.36, 0], [r * 1.36, 0.16], [r * 1.22, 0.17], [r * 1.24, 0.22], [r * 1.18, 0.29], [r * 1.06, 0.31], [r, 0.36],
      [r * 1.012, h * 0.33], [r * 0.95, h * 0.7], [r * 0.87, h - 0.42], [r * 0.93, h - 0.4], [r * 0.93, h - 0.36], [r * 0.87, h - 0.34],
      [r * 0.92, h - 0.3], [r * 1.12, h - 0.2], [r * 1.2, h - 0.15], [0, h - 0.15]];
    return lathe(prof, 14);
  });
  b.add(geo.clone().translate(x, Y, z), 'tsStone', { collide: false, proxy: true });
  // the square abacus on top, and a box to bump into
  b.box(x - 0.36, C.columnTop - 0.15, z - 0.36, x + 0.36, C.columnTop, z + 0.36, 'tsStone', { collide: false, bevel: 0.015 });
  b.solid(x - 0.3, Y, z - 0.3, x + 0.3, C.columnTop, z + 0.3);
}
function colonnade(b) {
  const R = rng(41), xF = C.front, xB = C.back;
  // the walk's floor: big worn flags (the square's paving stops at x -32)
  b.box(C.x0, Y - 0.3, C.z0, C.x1, Y + 0.004, C.z1, 'tsLead', { tint: TINTS.stoneFloor, bevel: 0, collide: true });
  b.box(C.x1 - 0.08, Y - 0.3, C.z0, C.x1 + 0.12, Y + 0.02, C.z1, 'tsStone', { tint: TINTS.stoneDark, bevel: 0.01 });   // the kerb stone
  for (let i = 0; i <= C.bays; i++) { tuscanColumn(b, xF, colZ(i)); tuscanColumn(b, xB, colZ(i)); }
  // entablature over the front line: architrave, frieze, cornice; a lighter one over the back line
  const E0 = C.columnTop, E1 = C.entablature;
  b.box(xF - 0.36, E0, C.z0, xF + 0.36, E0 + 0.34, C.z1, 'tsStone', { collide: false, bevel: 0.02 });
  b.box(xF - 0.33, E0 + 0.34, C.z0, xF + 0.33, E1 - 0.18, C.z1, 'tsStone', { collide: false, bevel: 0.01, tint: [0.96, 0.95, 0.92] });
  b.region = 'high';
  cornice(b, { axis: 'z', face: xF + 0.33, f: 1, s0: C.z0, s1: C.z1, y: E1 - 0.18, profile: PROFILES.cornice.map(([a, c]) => [a * 0.72, c * 0.72]), mat: 'tsStone' });
  b.region = 'low';
  b.box(xB - 0.36, E0, C.z0, xB + 0.36, E0 + 0.34, C.z1, 'tsStone', { collide: false, bevel: 0.02 });
  // the ceiling: transverse beams on the column lines, coffers between (a stepped frame in each)
  for (let i = 0; i <= C.bays; i++) b.box(xB, E0 + 0.05, colZ(i) - 0.26, xF, E1 - 0.02, colZ(i) + 0.26, 'tsStone', { collide: false, bevel: 0.015, tint: TINTS.stoneDark });
  b.box(-35.2, E0 + 0.05, C.z0, -34.8, E1 - 0.02, C.z1, 'tsStone', { collide: false, bevel: 0.015, tint: TINTS.stoneDark });
  b.box(C.x0, E1 - 0.02, C.z0, C.x1, E1 + 0.02, C.z1, 'tsPlasterOld', { collide: false, bevel: 0, tint: [0.9, 0.86, 0.78] });
  for (let i = 0; i < C.bays; i++) {
    const z0 = colZ(i) + 0.26, z1 = colZ(i + 1) - 0.26;
    for (const [x0, x1] of [[xB + 0.36, -35.2], [-34.8, xF - 0.36]]) {
      const ins = 0.12;
      b.box(x0, E1 - 0.14, z0, x0 + ins, E1 - 0.02, z1, 'tsStone', { collide: false, bevel: 0, shadow: false });
      b.box(x1 - ins, E1 - 0.14, z0, x1, E1 - 0.02, z1, 'tsStone', { collide: false, bevel: 0, shadow: false });
      b.box(x0 + ins, E1 - 0.14, z0, x1 - ins, E1 - 0.02, z0 + ins, 'tsStone', { collide: false, bevel: 0, shadow: false });
      b.box(x0 + ins, E1 - 0.14, z1 - ins, x1 - ins, E1 - 0.02, z1, 'tsStone', { collide: false, bevel: 0, shadow: false });
    }
    // a lantern per bay, over the middle of the walk
    const zc = (colZ(i) + colZ(i + 1)) / 2, ly = E1 - 0.85;
    lanternCage(b, -33.6, ly, zc);
    cyl(b, -33.6, ly + 0.54, zc, 0.006, E1 - 0.02 - ly - 0.54, 'tsMetal', { seg: 4, collide: false, shadow: false });
    b.lamp(-33.6, ly, zc, { glow: lanternGlow(-33.6, ly, zc), cord: false, group: 'colonnade', id: 'colonnade' + (i + 1), power: 14, range: 9, color: 0xffc27a });
    // the pigeons' mess under the coffers
    if (R() < 0.6) stain(b, [-33.6 + (R() - 0.5) * 2, Y + 0.006, zc + (R() - 0.5) * 1.6], [0, 1, 0], 0.5 + R() * 0.5, 0.5 + R() * 0.5, 'blotch', { rot: R() * 6, tint: [1.9, 1.85, 1.7] });
  }
  // the roof walk: a lead-covered slab at y 4.6; a low parapet on the park side and the north end;
  // the stone balustrade on the square side, taken down over bays 1 and 2 (the scaffold)
  b.region = 'high';
  b.box(C.x0, E1, C.z0, C.x1, C.roof, C.z1, 'tsLead', { bevel: 0, collide: true, tint: TINTS.lead });
  b.box(C.x0, C.roof, C.z0, C.x0 + 0.3, C.roof + 0.5, C.z1, 'tsStone', { bevel: 0.015, tint: TINTS.stoneDark });
  b.box(C.x0, C.roof, C.z0, C.x1, C.roof + 0.5, C.z0 + 0.3, 'tsStone', { bevel: 0.015, tint: TINTS.stoneDark });
  const gap = T.roofs.colonnadeWalk.balustradeGap;
  balustrade(b, -32.25, gap[1], C.z1, R);
  // where it was taken down: the plinth stays, a few balusters lie on the lead, wrapped in netting
  b.box(-32.45, C.roof, C.z0 + 0.3, -32.05, C.roof + 0.15, gap[1], 'tsStone', { bevel: 0.01, tint: TINTS.stoneDark });
  const bal = b.cached('tsBaluster', balusterGeo);
  for (let i = 0; i < 6; i++) {
    const g = bal.clone().rotateZ(Math.PI / 2).rotateY(R() * 0.6 - 0.3).translate(-33.0 - R() * 1.5, C.roof + 0.09, gap[0] + 1.2 + i * 0.5 + R() * 0.2);
    b.add(g, 'tsStone', { collide: false, proxy: false });
  }
  gutter(b, face('z', C.x0, -1), C.z0, C.z1, E1);
  b.region = 'low';
  // the north end: a wall with an arch onto the Kursaal gardens, closed by a chained iron gate
  const FN = face('x', C.z0, -1);
  wall(b, FN, C.x0, C.x1, Y, C.entablature, 0.3, 'tsStone', [{ c: -33.7, w: 1.9, h: 2.9, arch: true, rise: 0.95 }], { tint: [0.95, 0.92, 0.86] });
  for (let s = -34.55; s <= -32.8; s += 0.13) b.box(s - 0.012, Y, C.z0 - 0.16, s + 0.012, Y + 2.9 + (0.95 * Math.sqrt(Math.max(0, 1 - ((s + 33.7) / 0.95) ** 2))) - 0.05, C.z0 - 0.14, 'tsMetal', { collide: false, bevel: 0, tint: TINTS.bottleGreen });
  b.solid(-34.65, Y, C.z0 - 0.2, -32.75, Y + 3.8, C.z0 - 0.1);
  // wear: grime at the columns' feet, a worn line down the walk
  for (let i = 0; i <= C.bays; i++) stain(b, [xF, Y + 0.004, colZ(i)], [0, 1, 0], 1.2, 1.2, 'blotch', { rot: i * 1.7, tint: [0.85, 0.8, 0.75] });   // grime round each column's foot
}
function balusterGeo() {
  return lathe([[0, 0], [0.085, 0], [0.085, 0.05], [0.06, 0.08], [0.05, 0.14], [0.085, 0.3], [0.06, 0.48], [0.045, 0.52], [0.07, 0.56], [0.07, 0.6], [0, 0.6]], 7);
}
function balustrade(b, x, z0, z1, R) {
  const y = C.roof, bal = b.cached('tsBaluster', balusterGeo);
  b.box(x - 0.2, y, z0, x + 0.2, y + 0.15, z1, 'tsStone', { bevel: 0.01, tint: TINTS.stoneDark });
  b.box(x - 0.24, y + 0.75, z0, x + 0.24, C.balustrade, z1, 'tsStone', { bevel: 0.02, collide: false });
  for (let z = z0 + 0.25; z < z1 - 0.1; z += 0.29) {
    if (R() < 0.04) continue;          // a baluster broken out
    b.add(bal.clone().translate(x, y + 0.15, z), 'tsStone', { collide: false, proxy: false });
  }
  for (let i = 0; i <= C.bays; i++) { const z = colZ(i); if (z < z0 - 0.1) continue; b.box(x - 0.22, y + 0.15, z - 0.22, x + 0.22, y + 0.75, z + 0.22, 'tsStone', { bevel: 0.015, collide: false }); }
  b.solid(x - 0.24, y, z0, x + 0.24, C.balustrade, z1);
}

// ---------------------------------------------------------------- shop units under the colonnade
// The glazed front of a shop on the walk (face F, looking east at x -35): stall riser, display
// windows, the door, a transom, the fascia (its name painted in gold), pilasters at the ends.
function shopfront(b, F, s0, s1, { door, doorW = 1.05, tint, name = null, open = false, seed = 1 }) {
  const y0 = Y, top = C.columnTop - 0.1, fasc0 = 2.55, fasc1 = 3.05;
  const dh = 2.4;
  // pilasters at the ends and the fascia over everything
  for (const s of [s0, s1 - 0.22]) fbox(b, F, s, s + 0.22, y0, top, -0.05, 0.1, 'tsWood', { tint, bevel: 0.015 });
  fbox(b, F, s0, s1, fasc0, fasc1, -0.05, 0.08, 'tsWood', { tint, bevel: 0.015, collide: false });
  fbox(b, F, s0 - 0.03, s1 + 0.03, fasc1, fasc1 + 0.08, -0.05, 0.14, 'tsWood', { tint, bevel: 0.01, collide: false });
  fbox(b, F, s0, s1, fasc1 + 0.08, top, -0.12, -0.05, 'tsWood', { tint, collide: false, bevel: 0 });
  // windows either side of the door: riser, glass, glazing bars, transom
  const parts = [[s0 + 0.22, door - doorW / 2 - 0.08], [door + doorW / 2 + 0.08, s1 - 0.22]];
  for (const [a, c] of parts) {
    if (c - a < 0.3) continue;
    fbox(b, F, a, c, y0, y0 + 0.55, -0.12, 0.02, 'tsWood', { tint, bevel: 0.01 });             // stall riser
    fbox(b, F, a + 0.06, c - 0.06, y0 + 0.12, y0 + 0.45, 0.02, 0.04, 'tsWood', { tint, bevel: 0.005, collide: false });   // its raised panel
    fbox(b, F, a, c, y0 + 0.55, y0 + 0.63, -0.12, 0.05, 'tsWood', { tint, bevel: 0.01, collide: false });   // window board
    const gy0 = y0 + 0.63, gy1 = fasc0 - 0.38;
    paneOn(b, F, a, c, gy0, gy1, -0.06);
    fbox(b, F, a, c, gy1, gy1 + 0.07, -0.1, 0.0, 'tsWood', { tint, collide: false, bevel: 0 });
    paneOn(b, F, a, c, gy1 + 0.07, fasc0, -0.06);
    const n = Math.max(1, Math.round((c - a) / 0.9));
    for (let k = 1; k < n; k++) { const s = a + ((c - a) * k) / n; fbox(b, F, s - 0.025, s + 0.025, gy0, fasc0, -0.1, -0.02, 'tsWood', { tint, collide: false, bevel: 0 }); }
    for (let k = 1; k < 4; k++) { const s = a + ((c - a) * k) / 4; fbox(b, F, s - 0.012, s + 0.012, gy1 + 0.07, fasc0, -0.08, -0.04, 'tsWood', { tint, collide: false, bevel: 0 }); }
    b.solid(...P(F, a, y0, -0.12), ...P(F, c, fasc0, 0));
  }
  // the door: frame, a leaf (glazed above a panel) and its transom light
  const d0 = door - doorW / 2, d1 = door + doorW / 2;
  for (const s of [d0 - 0.08, d1]) fbox(b, F, s, s + 0.08, y0, fasc0, -0.12, 0.03, 'tsWood', { tint, bevel: 0.01 });
  fbox(b, F, d0, d1, y0 + dh, y0 + dh + 0.08, -0.12, 0.03, 'tsWood', { tint, collide: false, bevel: 0 });
  paneOn(b, F, d0, d1, y0 + dh + 0.08, fasc0, -0.06);
  b.solid(...P(F, d0, y0 + dh, -0.12), ...P(F, d1, fasc0, 0));
  fbox(b, F, d0, d1, y0, y0 + 0.02, -0.14, 0.06, 'tsStone', { tint: TINTS.stoneDark, bevel: 0, collide: false });   // the step
  const leafAt = (open) => {
    // a door leaf hinged at d0: closed (in the frame) or swung 80 degrees into the shop
    const lw = doorW - 0.02, h = dh - 0.02, ang = open ? 1.4 : 0;
    const g = new THREE.Group();
    const parts2 = [];
    const add = (x0, y0_, x1, y1_, z0, z1, mat, tt) => parts2.push([new THREE.BoxGeometry(x1 - x0, y1_ - y0_, z1 - z0).translate((x0 + x1) / 2, (y0_ + y1_) / 2, (z0 + z1) / 2), mat, tt]);
    add(0, 0, lw, 0.9, -0.025, 0.025, 'tsWood', tint);
    add(0, 0.9, 0.09, h, -0.025, 0.025, 'tsWood', tint); add(lw - 0.09, 0.9, lw, h, -0.025, 0.025, 'tsWood', tint); add(0, h - 0.1, lw, h, -0.025, 0.025, 'tsWood', tint);
    add(lw - 0.14, 1.0, lw - 0.1, 1.06, 0.025, 0.06, 'brassWorn', null);
    const hinge = P(F, d0, y0, -0.08), rot = (F.axis === 'z' ? (F.n > 0 ? 0 : Math.PI) : 0) + (F.n > 0 ? 1 : -1) * 0;
    for (const [geo, mat, tt] of parts2) {
      // local x runs along the face from the hinge, z out of the face; turn it into the shop
      const m = new THREE.Matrix4();
      const al = F.axis === 'z' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0), nn = F.axis === 'z' ? new THREE.Vector3(F.n, 0, 0) : new THREE.Vector3(0, 0, F.n);
      const ax = al.clone().multiplyScalar(Math.cos(ang)).addScaledVector(nn, -Math.sin(ang)), az = nn.clone().multiplyScalar(Math.cos(ang)).addScaledVector(al, Math.sin(ang));
      m.makeBasis(ax, new THREE.Vector3(0, 1, 0), az).setPosition(hinge[0], hinge[1], hinge[2]);
      if (m.determinant() < 0) m.makeBasis(ax, new THREE.Vector3(0, 1, 0), az.clone().negate()).setPosition(hinge[0], hinge[1], hinge[2]);
      b.add(geo.applyMatrix4(m), mat, { tint: tt, collide: false, proxy: false });
    }
    void rot; void g;
  };
  leafAt(open);
  if (!open) b.solid(...P(F, d0, y0, -0.1), ...P(F, d1, y0 + dh, -0.06));
  return { fasc0, fasc1 };
}
function paneOn(b, F, s0, s1, y0, y1, d) {
  const g = new THREE.PlaneGeometry(s1 - s0, y1 - y0).translate((s0 + s1) / 2 - (F.axis === 'x' ? 0 : 0), (y0 + y1) / 2, 0);
  const rot = F.axis === 'x' ? (F.n > 0 ? 0 : Math.PI) : (F.n > 0 ? Math.PI / 2 : -Math.PI / 2);
  // (the plane is laid out along x; for a face along z, turn it and put its middle at s)
  const mid = (s0 + s1) / 2, w = s1 - s0, h = y1 - y0;
  const pg = new THREE.PlaneGeometry(w, h);
  const C0 = P(F, mid, (y0 + y1) / 2, d);
  b.shape(pg, 'glass', { pos: C0, rot: [0, rot, 0], uv: 'keep', collide: false, proxy: false });
  void g;
}
// Gold letters on a fascia (a sign painted on the board): print letters when the sheets are in.

// The café: bays 1 and 2. Zinc counter and the 1958 espresso machine under the mirrors, a few
// marble tables where the last coffees dried, the coat cupboard by the door (a hiding place,
// placed by town.shops.play.js: the cupboard itself is the locker of src/play/hide.js).
function cafe(b) {
  const U = T.cafe, F = face('z', U.x1, 1);     // its front on the walk, looking east
  const tint = TINTS.umber, R = rng(7);
  shopfront(b, F, U.z0, U.z1, { door: -47.6, tint: [0.45, 0.28, 0.18], open: true, seed: 3 });
  // walls: the north end is the colonnade's end wall; the back looks over the park through two
  // windows; the south wall is the piano shop's
  const FW = face('z', U.x0, -1);
  wall(b, FW, U.z0, U.z1, Y, C.columnTop, 0.25, 'tsStone', [{ c: -48.6, w: 1.2, sill: 1.0, h: 1.9 }, { c: -45.45, w: 1.0, sill: 1.0, h: 1.9 }], { tint: [0.95, 0.92, 0.86] });
  for (const [c, w] of [[-48.6, 1.2], [-45.45, 1.0]]) houseWindow(b, FW, { c, w, sill: 1.0, h: 1.9 }, Y, { depth: 0.25, shutters: 'none', room: false, frameTint: [0.45, 0.28, 0.18], setback: 0.08 });
  wall(b, face('x', U.z1, 1), U.x0, U.x1, Y, C.columnTop, 0.2, 'tsPlaster', [], { tint: TINTS.cream });
  b.box(U.x0, Y - 0.3, U.z0, U.x1, FL, U.z1, 'stageBoards', { bevel: 0 });
  b.box(U.x0, 3.2, U.z0, U.x1, 3.25, U.z1, 'tsPlasterOld', { collide: false, bevel: 0, tint: [0.75, 0.68, 0.58] });    // ceiling, yellowed by smoke
  // the counter along the north wall, its zinc top, the espresso machine, the mirror wall
  b.box(-37.8, FL, -49.9, -35.6, FL + 1.05, -49.3, 'tsWood', { tint: [0.4, 0.26, 0.17], bevel: 0.015 });
  b.box(-37.85, FL + 1.05, -49.95, -35.55, FL + 1.09, -49.22, 'tsLead', { tint: TINTS.zinc, bevel: 0.01, collide: false });
  const mir = b.mats.mirrorGlass ? 'mirrorGlass' : 'tsGloss';
  b.box(-37.7, FL + 1.35, -49.98, -35.7, FL + 2.75, -49.95, mir, { collide: false, bevel: 0, tint: [0.7, 0.7, 0.7] });
  b.box(-37.75, FL + 1.3, -49.99, -35.65, FL + 1.35, -49.9, 'tsWood', { tint: [0.4, 0.26, 0.17], collide: false, bevel: 0 });
  b.box(-37.75, FL + 2.75, -49.99, -35.65, FL + 2.85, -49.88, 'tsWood', { tint: [0.4, 0.26, 0.17], collide: false, bevel: 0 });
  espresso(b, -36.9, FL + 1.09, -49.6);
  for (let i = 0; i < 7; i++) cyl(b, -37.6 + i * 0.12, FL + 1.09, -49.82, 0.03, 0.09, 'glass', { seg: 8, collide: false, shadow: false });   // glasses on the back of the counter
  // two marble-topped tables by the windows, the chairs pushed back the way people left them
  for (const [tx, tz, seed] of [[-37.1, -48.3, 1], [-37.0, -45.2, 2]]) {
    cyl(b, tx, FL, tz, 0.2, 0.04, 'tsMetal', { seg: 12, collide: false, tint: TINTS.iron });
    cyl(b, tx, FL + 0.04, tz, 0.03, 0.66, 'tsMetal', { seg: 6, collide: false });
    cyl(b, tx, FL + 0.7, tz, 0.3, 0.03, 'tsStone', { seg: 18, collide: true, tint: [1.08, 1.06, 1.02] });
    for (let k = 0; k < 2; k++) cafeChair(b, tx + 0.5 + R() * 0.2, tz + (k ? 0.45 : -0.45), Math.PI / 2 + (R() - 0.5) * 0.8);
    cyl(b, tx + 0.05, FL + 0.73, tz - 0.08, 0.035, 0.09, 'glass', { seg: 8, collide: false, shadow: false });
  }
  // the coat cupboard's place: a hook rail beside it and an umbrella stand
  b.box(-37.98, FL + 1.75, -47.4, -37.92, FL + 1.8, -46.9, 'tsWood', { collide: false, tint: [0.4, 0.26, 0.17] });
  cyl(b, -37.55, FL, -47.55, 0.12, 0.55, 'tsMetal', { seg: 10, tint: TINTS.bottleGreen });
  // its name over the door, and the menu card in the window
  b.region = 'low';
  signLetters(b, F, 'CAFÉ DU KURSAAL', (U.z0 + U.z1) / 2, 2.8, { height: 0.2 });
  printed(b, 'menu.bar', { pos: [U.x1 - 0.12, Y + 1.45, -49.2], normal: [1, 0, 0], size: [0.2, 0.29], seed: 2 });
  printed(b, 'poster.theDansant', { pos: [U.x1 - 0.12, Y + 1.55, -45.4], normal: [1, 0, 0], size: [0.297, 0.42], peel: 0.1, seed: 3 });
}
function espresso(b, x, y, z) {
  // the 1958 machine: a chrome body with a domed top and two group heads; mirror-bright metal
  const chrome = b.mats.mirrorGlass ? 'mirrorGlass' : 'tsGloss';
  b.box(x - 0.42, y, z - 0.2, x + 0.42, y + 0.42, z + 0.2, chrome, { collide: false, bevel: 0.03 });
  b.add(lathe([[0.32, 0], [0.3, 0.12], [0.22, 0.22], [0.05, 0.26], [0.04, 0.32], [0.0, 0.33]], 16).scale(1.2, 1, 0.6).translate(x, y + 0.42, z), chrome, { collide: false, proxy: false });
  for (const dx of [-0.2, 0.2]) {
    cyl(b, x + dx, y + 0.18, z + 0.22, 0.05, 0.1, chrome, { seg: 10, collide: false });
    b.box(x + dx - 0.015, y + 0.2, z + 0.24, x + dx + 0.015, y + 0.24, z + 0.42, 'tsGloss', { tint: [0.05, 0.05, 0.05], collide: false, bevel: 0 });
  }
  b.box(x - 0.36, y + 0.05, z + 0.2, x + 0.36, y + 0.07, z + 0.32, chrome, { collide: false, bevel: 0 });
}
function cafeChair(b, x, z, rot) {
  // a bentwood café chair: round seat, legs, the hooped back
  const put = (g) => { g.rotateY(rot); g.translate(x, FL, z); return g; };
  b.add(put(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 12).translate(0, 0.46, 0)), 'tsWood', { tint: TINTS.walnut, collide: false, proxy: false });
  for (const [lx, lz] of [[0.13, 0.13], [-0.13, 0.13], [0.13, -0.13], [-0.13, -0.13]]) b.add(put(new THREE.CylinderGeometry(0.012, 0.014, 0.46, 5).translate(lx, 0.23, lz)), 'tsWood', { tint: TINTS.walnut, collide: false, proxy: false });
  b.add(put(new THREE.TorusGeometry(0.17, 0.012, 5, 12, Math.PI).rotateY(Math.PI / 2).translate(-0.17, 0.75, 0)), 'tsWood', { tint: TINTS.walnut, collide: false, proxy: false });
  b.add(put(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 5).translate(-0.17, 0.6, 0.17)), 'tsWood', { tint: TINTS.walnut, collide: false, proxy: false });
  b.add(put(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 5).translate(-0.17, 0.6, -0.17)), 'tsWood', { tint: TINTS.walnut, collide: false, proxy: false });
}

// Pianos Bressolier: bays 3 and 4. Black woodwork and gold letters, a dusty upright in the window
// (the shop window was never cleaned: Lucienne lives at the back), the door onto the walk where she
// stands, and the doorway through to the back room.
function pianoShop(b) {
  const U = T.pianoShop, F = face('z', U.x1, 1);
  const door = U.door[2];
  shopfront(b, F, U.z0, U.z1, { door, tint: TINTS.shopBlack, open: true, seed: 5 });
  b.box(U.x0, Y - 0.3, U.z0, U.x1, FL, U.z1, 'tsFloor', { bevel: 0, tint: TINTS.oak });
  b.box(U.x0, 3.2, U.z0, U.x1, 3.25, U.z1, 'tsPlasterOld', { collide: false, bevel: 0, tint: [0.9, 0.85, 0.75] });
  // the north wall it shares with the café (built there); the back wall with the back room's door
  const FB = face('z', U.x0, -1);
  wall(b, FB, U.z0, U.z1, Y, C.columnTop, 0.2, 'tsPlaster', [{ c: -40.15, w: 1.0, h: 2.3 }], { tint: TINTS.cream });
  // the door to the back room stands open against the wall
  b.box(-38.12, FL, -40.65 - 0.92, -38.06, FL + 2.28, -40.65, 'tsWood', { tint: TINTS.walnut, collide: false });
  // the window: the old upright, under a sheet of dust, its back to the north wall
  uprightPiano(b, -36.8, FL, -43.95, 0, 1, { tint: [0.09, 0.075, 0.065] });
  // Lucienne's counter by the door: a ledger, her spectacles, a jar of flowers, the price cards
  // (along the south wall, clear of the way from the street door to the back room's door)
  b.box(-37.0, FL, -39.95, -35.8, FL + 0.92, -39.35, 'tsWood', { tint: TINTS.shopBlack, bevel: 0.015 });
  b.box(-37.05, FL + 0.92, -40.0, -35.75, FL + 0.96, -39.3, 'tsWood', { tint: TINTS.walnut, bevel: 0.01, collide: false });
  flowers(b, -36.0, FL + 0.96, -39.55, { seed: 4, head: [1.2, 0.55, 0.3] });
  mug(b, -36.7, FL + 0.96, -39.75, [0.5, 0.62, 0.75]);
  // sheet music in a rack on the south wall, and the sign over the door
  b.box(-37.9, FL + 0.6, -39.3, -37.5, FL + 1.6, -39.12, 'tsWood', { tint: TINTS.walnut, collide: false });
  b.lamp(-36.5, 3.2, -41.8, { drop: 0.6, r: 0.13, group: 'shops', id: 'pianoShop', power: 12, range: 7, color: 0xffc98a });
  signLetters(b, F, 'PIANOS BRESSOLIER', (U.z0 + U.z1) / 2, 2.8, { height: 0.22 });
  printed(b, 'poster.recital', { pos: [U.x1 - 0.12, Y + 1.5, -43.6], normal: [1, 0, 0], size: [0.4, 0.6], seed: 4 });
  for (const [z, nm] of [[-39.15, 'music.page'], [-38.95, 'music.violin1']]) printed(b, nm, { pos: [-37.7 + (z + 39.15) * 0.5, FL + 1.25, -39.13], normal: [0, 0.25, -1], size: [0.24, 0.32], seed: 6 });
  // Lucienne's bicycle leans on the pilaster outside, the only new thing under the colonnade
  bicycle(b, -34.85, Y, -39.55, 0, 1, { tint: [0.1, 0.3, 0.35], lean: -0.1 });
}

// The back room: Lucienne's workshop. Three uprights against the north wall with a bench in front
// of each, three more benches along the south wall (the third from the door, town.pianoBench,
// holds page 3), the baby grand in the middle with her tuning stool and tool roll, a kettle and a
// radio on the side table. The west window looks over the park; the low sun comes in through it.
function backRoom(b) {
  const U = T.backRoom, top = 2.95;            // the room's ceiling (its flat roof above, y 3.4..3.7)
  const t = 0.25;
  // walls: west (the big window over the park), south (a window onto Rue du Parc), north (park side)
  const FW = face('z', U.x0, -1), FS = face('x', U.z1, 1), FN = face('x', U.z0, -1);
  const win = { c: -41.8, w: 1.6, sill: 0.85, h: 1.9 };
  wall(b, FW, U.z0, U.z1, Y - 0.1, 3.7, t, 'tsPlaster', [win], { tint: TINTS.cream });
  houseWindow(b, FW, win, Y, { depth: t, shutters: 'open', shutterTint: TINTS.shutterGrey, room: false, setback: 0.08, seed: 3 });
  surround(b, FW, win, Y, { mat: 'tsStone', scale: 0.55 });
  const swin = { c: -41.0, w: 1.1, sill: 1.0, h: 1.6 };
  wall(b, FS, U.x0, U.x1, Y - 0.1, 3.7, t, 'tsPlaster', [swin], { tint: TINTS.cream });
  houseWindow(b, FS, swin, Y, { depth: t, shutters: 'open', shutterTint: TINTS.shutterGrey, room: false, setback: 0.08, seed: 5 });
  surround(b, FS, swin, Y, { mat: 'tsStone', scale: 0.55 });
  wall(b, FN, U.x0, U.x1, Y - 0.1, 3.7, t, 'tsPlaster', [], { tint: TINTS.cream });
  // the retaining wall it stands on, down to the park
  b.box(U.x0 - 0.35, T.y.park, U.z0 - 0.35, U.x0 + 0.05, Y - 0.1, U.z1, 'tsStone', { tint: TINTS.stoneDark, bevel: 0.02 });
  b.box(U.x0, T.y.park, U.z0 - 0.35, U.x1, Y - 0.1, U.z0 + 0.05, 'tsStone', { tint: TINTS.stoneDark, bevel: 0.02 });
  // roof: a flat zinc roof behind a low parapet, its gutter and downpipe on the street side
  b.box(U.x0, 3.4, U.z0, U.x1, 3.7, U.z1, 'tsLead', { tint: TINTS.zinc, bevel: 0 });
  b.box(U.x0 - 0.05, 3.7, U.z1 - 0.3, U.x1, 3.95, U.z1 + 0.05, 'tsStone', { tint: TINTS.stoneDark, bevel: 0.015 });
  b.box(U.x0 - 0.05, 3.7, U.z0 - 0.05, U.x0 + 0.25, 3.95, U.z1, 'tsStone', { tint: TINTS.stoneDark, bevel: 0.015 });
  downpipe(b, FS, -43.6, Y, 3.6);
  // floor, ceiling, skirting
  b.box(U.x0, Y - 0.3, U.z0, U.x1, FL, U.z1, 'tsFloor', { bevel: 0, tint: TINTS.oak });
  b.box(U.x0, top, U.z0, U.x1, top + 0.05, U.z1, 'tsPlasterOld', { collide: false, bevel: 0, tint: [1.0, 0.96, 0.88] });
  const ix0 = U.x0 + t, ix1 = U.x1 - 0.1, iz0 = U.z0 + t, iz1 = U.z1 - t;
  for (const [a, c, d, e] of [[ix0, iz0, ix1, iz0 + 0.02], [ix0, iz1 - 0.02, ix1, iz1], [ix0, iz0, ix0 + 0.02, iz1]]) b.box(a, FL, c, d, FL + 0.16, e, 'tsWood', { tint: TINTS.walnut, collide: false, bevel: 0 });
  // three uprights against the north wall, a bench in front of each (benches 4, 5, 6)
  const benches = [];
  const ups = [-39.1, -40.75, -42.4];
  const cases = [[0.07, 0.06, 0.05], [0.3, 0.17, 0.1], [0.12, 0.07, 0.05]];
  ups.forEach((x, i) => uprightPiano(b, x, FL, iz0 + 0.3, 0, 1, { tint: cases[i], lidOpen: i === 1 }));
  // three benches along the south wall, numbered from the door (bench 3 holds the page)
  for (const x of [-39.6, -41.2, -42.8]) benches.push({ x, z: -40.0, rotY: 0 });
  for (const x of ups) benches.push({ x, z: -43.3, rotY: 0 });
  benches.forEach((p, i) => {
    const lid = pianoBench(b, p.x, FL, p.z, p.rotY, { tint: i === 2 ? [0.2, 0.12, 0.08] : i % 2 ? [0.06, 0.05, 0.045] : [0.28, 0.16, 0.09] });
    SHOP_PLACES.benches[i] = Object.assign({ n: i + 1, id: i === 2 ? T.backRoom.bench.id : `town.pianoBench${i + 1}` }, lid);
  });
  // the baby grand, keyboard to the east, and Lucienne's tuning stool with her tool roll
  grandPiano(b, -40.75, FL, -42.0 + 0.0, 1, 0, { tint: [0.05, 0.045, 0.04] });
  cyl(b, -40.05, FL, -42.05, 0.17, 0.5, 'tsWood', { seg: 12, tint: TINTS.walnut });
  cyl(b, -40.05, FL + 0.5, -42.05, 0.19, 0.06, 'tsCloth', { seg: 14, collide: false, tint: [0.5, 0.2, 0.18] });
  b.box(-40.2, FL + 0.56, -42.2, -39.88, FL + 0.6, -41.92, 'tsCloth', { collide: false, tint: [0.35, 0.25, 0.18], bevel: 0 });    // the tool roll
  for (let i = 0; i < 5; i++) b.box(-40.17 + i * 0.06, FL + 0.6, -42.14, -40.16 + i * 0.06, FL + 0.61, -41.98, 'tsMetal', { collide: false, tint: [0.9, 0.9, 0.88], bevel: 0 });
  // the side table by the shop door: the kettle, two mugs, the radio, flowers
  b.box(-38.85, FL, -42.2, -38.4, FL + 0.78, -41.3, 'tsWood', { tint: TINTS.oak, bevel: 0.012 });
  kettle(b, -38.62, FL + 0.78, -42.0);
  mug(b, -38.6, FL + 0.78, -41.55, [0.85, 0.3, 0.2]); mug(b, -38.5, FL + 0.78, -41.42, [0.9, 0.88, 0.8]);
  radio(b, -38.6, FL + 0.78, -41.78, -Math.PI / 2);
  flowers(b, -43.35, FL + 0.95 + Y - Y, -41.0, { seed: 9, head: [1.15, 0.85, 0.25] });
  // a plant stand by the west window (flowers in the sun), and the low sun's warm square on the floor
  b.box(-43.55, FL, -41.2, -43.15, FL + 0.95, -40.8, 'tsWood', { tint: TINTS.walnut, bevel: 0.01 });
  b.lamp(-41.0, top, -41.4, { drop: 0.7, r: 0.15, group: 'shops', id: 'backRoom', power: 14, range: 8, color: 0xffc98a });
}

// ---------------------------------------------------------------- bookmarks and the people's places
function marks(b) {
  const M = b.marks;
  M.colonnade = { pos: [-33.4, Y + 1.62, -48.6], look: [-33.0, Y + 1.1, -24.0] };
  M.cafe = { pos: [-35.5, Y + 1.62, -45.0], look: [-37.4, Y + 1.2, -48.8] };
  M.pianoShop = { pos: [-33.1, Y + 1.62, -43.2], look: [-35.6, Y + 1.25, -41.2] };
  M.backRoom = { pos: [-38.9, Y + 1.62, -40.4], look: [-44.0, Y + 1.0, -42.1] };
  M.rueDuParc = { pos: [-39.8, Y + 1.62, -37.3], look: [-58.0, Y + 1.3, -36.2] };
  M.garage = { pos: [-44.2, Y + 1.62, -37.6], look: [-47.4, Y + 1.0, -32.2] };
  M.patisserie = { pos: [30.8, Y + 1.62, -40.2], look: [34.0, Y + 1.4, -38.4] };
  M.backStair = { pos: [45.8, Y + 1.62, -35.8], look: [42.6, Y + 1.5, -39.6] };
  M.upstairs = { pos: [39.3, T.patisserie.flat + 1.62, -36.9], look: [41.7, 5.0, -38.0] };
  M.colonnadeRoof = { pos: [-34.6, C.roof + 1.62, -46.4], look: [-34.2, C.roof + 0.6, -24.0] };
  // where the three townsfolk stand (the people code reads b.spawns; 'npc.' names)
  for (const [k, p] of Object.entries(SHOP_PEOPLE)) b.spawns['npc.' + k] = { pos: p.pos.slice(), yaw: p.yaw };
  b.spawns.backRoom = { pos: [-38.9, FL + 0.05, -40.6], yaw: Math.PI / 2 };
  b.spawns.backStair = { pos: [44.6, Y + 0.05, -35.6], yaw: Math.PI / 4 };
  b.spawns.upstairs = { pos: [40.0, T.patisserie.flat + 0.05, -37.5], yaw: -Math.PI / 2 };
}
void bayZ;

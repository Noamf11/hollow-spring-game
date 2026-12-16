// The boiler house and laundry (zone `baths`): x -38..-10.3, z 22.6..32.6, south of the steam
// wing, on the street. Brick with dressed-stone bands: the boilers and the coal store on the street
// floor (y -0.9), the laundry above (floor y 4.4), whose glazed footbridge crosses the street to
// the hotel. Its flat roof (y 6.8, parapet coping 7.4) is the rooftop route's last roof: the gate
// in the south parapet stands open onto the bridge's roof. The chimney is the quarter's landmark.
import * as THREE from 'three';
import { wallFace, PROFILES } from '../kit/ornament.js';
import * as wear from '../kit/wear.js';
import { T } from './town.layout.js';
import { facade, darkBehind, coping, leadRolls } from './baths.kit.js';

const Y0 = T.y.street;
const BH = T.roofs.boilerHouse, S = T.roofs.steamWing, BR = T.roofs.bridge;

export function buildBoilerHouse(b, rnd) {
  const t = 0.45, cw = 0.45, parTop = BH.coping - 0.12;
  const zN = BH.z0, zS = BH.z1, xW = BH.x0, xE = BH.x1;
  // ---- walls
  // north: only its upper part shows, above the steam wing's roof (and against the hall beyond)
  b.region = 'high';
  b.box(xW, S.y - 0.35, zN, H_X(), parTop, zN + t, 'bathBrick', { bevel: 0 });
  b.box(H_X(), BH.y - 0.35, zN, xE, parTop, zN + t, 'bathBrick', { bevel: 0 });
  coping(b, 'x', zN, zN + cw, xW, xE, BH.coping, { out: -1 });
  wallFace(b, 'x', zN, -1).moulding(PROFILES.string, xW, H_X(), 6.35, 'bathDress');
  // west, on the lane
  const lw = (c, y, h, rise = 0.45, w = 1.5) => ({ c, w, y, h, arch: true, rise, fill: 'window' });
  facade(b, { axis: 'z', at: xW + t / 2, s0: zN, s1: zS, y0: Y0, y1: parTop, t, mat: 'bathBrick',
    openings: [lw(25.4, 0.6, 2.4), lw(29.8, 0.6, 2.4), lw(25.4, 4.75, 1.5, 0.4, 1.8), lw(29.8, 4.75, 1.5, 0.4, 1.8)], face: -1 });
  // south, on Rue Tiède: the coal doors and the boiler room's windows below, the laundry's big
  // windows above, the bridge's door (boarded: the laundry is P4's) and the parapet gate
  const bx0 = BR.x0, bx1 = BR.x1, bc = (bx0 + bx1) / 2;
  const south = [
    { c: -33.6, w: 2.6, y: Y0, h: 3.0, arch: true, rise: 0.6 },                     // the coal store's doors
    lw(-28.0, 0.4, 2.6, 0.5, 1.6), lw(-24.6, 0.4, 2.6, 0.5, 1.6), lw(-14.2, 0.4, 2.6, 0.5, 1.6),
    { c: -12.2, w: 1.2, y: Y0, h: 2.4 },                                            // the stokers' door
    lw(-34.4, 4.65, 1.6, 0.4, 2.0), lw(-30.4, 4.65, 1.6, 0.4, 2.0), lw(-26.4, 4.65, 1.6, 0.4, 2.0), lw(-15.4, 4.65, 1.6, 0.4, 2.0), lw(-12.3, 4.65, 1.6, 0.4, 1.4),
    { c: bc, w: 1.4, y: BR.floor, h: 2.0, arch: true, rise: 0.3 },                  // the bridge door
  ];
  facade(b, { axis: 'x', at: zS - t / 2, s0: xW, s1: xE, y0: Y0, y1: BH.y, t, mat: 'bathBrick', openings: south, face: 1 });
  for (const o of south) if (o.fill) darkBehind(b, 'x', zS - t, o.c, o.w, o.y, o.h + (o.rise || 0), 1, 0.12);
  // doors: the coal doors and the stokers' door, shut, planks on iron straps
  b.region = 'low';
  b.box(-33.6 - 1.3, Y0, zS - t / 2 - 0.04, -33.6 + 1.3, Y0 + 3.0, zS - t / 2 + 0.04, 'bathBoards', { bevel: 0.01 });
  b.box(-12.2 - 0.6, Y0, zS - t / 2 - 0.04, -12.2 + 0.6, Y0 + 2.4, zS - t / 2 + 0.04, 'bathBoards', { bevel: 0.01 });
  for (const y of [Y0 + 0.5, Y0 + 1.5, Y0 + 2.5]) b.box(-33.6 - 1.25, y, zS - t / 2 + 0.04, -33.6 + 1.25, y + 0.08, zS - t / 2 + 0.06, 'bathIron', { collide: false, bevel: 0, shadow: false });
  b.region = 'high';
  b.box(bc - 0.7, BR.floor, zS - t / 2 - 0.04, bc + 0.7, BR.floor + 2.0, zS - t / 2 + 0.03, 'bathBoards', { bevel: 0.01 });
  for (const y of [BR.floor + 0.4, BR.floor + 1.5]) b.box(bc - 0.75, y, zS - t / 2 + 0.03, bc + 0.75, y + 0.18, zS - t / 2 + 0.06, 'bathBoards', { collide: false, bevel: 0.005 });
  // the parapet on the street: 0.45 thick, with the gate's gap
  for (const [xa, xc] of [[xW, bx0], [bx1, xE]]) {
    b.box(xa, BH.y, zS - cw, xc, parTop, zS, 'bathBrick', { bevel: 0 });
    coping(b, 'x', zS - cw, zS, xa, xc, BH.coping, { out: 1 });
  }
  // west parapet (the lane's wall carries on up to it)
  coping(b, 'z', xW, xW + cw, zN + cw, zS - cw, BH.coping, { out: -1 });
  // stone bands and the brick cornice
  const SF = wallFace(b, 'x', zS, 1), WF = wallFace(b, 'z', xW, -1);
  b.region = 'low';
  SF.box(xW, Y0, xE, Y0 + 0.5, 0, 0.05, 'bathDress', { collide: true }); WF.box(zN, Y0, zS, Y0 + 0.5, 0, 0.05, 'bathDress', { collide: true });
  SF.moulding(PROFILES.string, xW, xE, 3.85, 'bathDress');
  b.region = 'high';
  SF.moulding(PROFILES.string, xW, xE, BR.floor - 0.1, 'bathDress'); WF.moulding(PROFILES.string, zN, zS, BR.floor - 0.1, 'bathDress');
  SF.moulding(PROFILES.crown, xW, bx0, BH.y - 0.2, 'bathDress'); SF.moulding(PROFILES.crown, bx1, xE, BH.y - 0.2, 'bathDress'); WF.moulding(PROFILES.crown, zN, zS, BH.y - 0.2, 'bathDress');
  // painted sign on the brick, faded: BLANCHISSERIE (laundry) would need a print sheet; a pale band stands in
  SF.quad(-31.2, 6.3, -27.0, 6.62, 0.006, 'bathDress', { tint: [0.95, 0.92, 0.85] });

  // ---- the roof walk
  b.box(xW + cw, BH.y - 0.35, zN + t, xE, BH.y, zS - cw, 'bathLead', { bevel: 0 });
  b.box(bx0, BH.y - 0.35, zS - cw, bx1, BH.y, zS, 'bathLead', { bevel: 0 });          // through the gate
  const C = BH.chimney, cb = C.base - 0.2;
  leadRolls(b, xW + cw, zN + t, xE, zS - cw, BH.y, { along: 'x', every: 0.8, skip: [[C.pos[0] - cb / 2, C.pos[1] - cb / 2, C.pos[0] + cb / 2, C.pos[1] + cb / 2]] });
  // the gate in the parapet: two iron leaves, the west one standing open back against the parapet,
  // the east one gone (it lies on the roof)
  const gy = BH.y, gh = 1.05;
  b.box(bx0 - 0.08, gy, zS - 0.35, bx0, gy + gh + 0.2, zS - 0.1, 'bathIron', { bevel: 0.005 });          // posts
  b.box(bx1, gy, zS - 0.35, bx1 + 0.08, gy + gh + 0.2, zS - 0.1, 'bathIron', { bevel: 0.005 });
  gateLeaf(b, bx0 - 0.02, zS - cw - 0.06, gy, 1.45, gh, -1);
  b.obox(-15.0, gy + 0.03, 30.2, 1.4, 0.04, gh, 0.35, 'bathIron', { collide: false, bevel: 0 });
  // the chimney: square brick, tapering from 3.0 m at the roof to 1.8 m at the top, banded with
  // stone, a corbelled cap; lightning conductor down one face; soot round the top
  chimney(b, C);
  // the laundry's roof light: a long pitched glass ridge in an iron frame
  for (const [x0, x1] of [[-36.6, -30.4], [-25.8, -19.2]]) {
    const z0 = 26.0, z1 = 29.6, h = 0.8, zc = (z0 + z1) / 2;
    b.box(x0, BH.y, z0, x1, BH.y + 0.3, z1, 'bathLead', { bevel: 0.01 });
    for (const s of [-1, 1]) {
      const g = new THREE.PlaneGeometry(x1 - x0, Math.hypot((z1 - z0) / 2, h)).rotateX(-Math.PI / 2 + s * Math.atan2(h, (z1 - z0) / 2)).translate((x0 + x1) / 2, BH.y + 0.3 + h / 2, zc - s * (z1 - z0) / 4);
      b.add(g, 'glass', { collide: false, proxy: false, uv: 'keep' });
    }
    for (let x = x0; x <= x1 + 1e-6; x += (x1 - x0) / 6) b.obox(x, BH.y + 0.3 + h / 2, zc, 0.04, 0.04, z1 - z0, 0, 'bathIron', { collide: false, bevel: 0 });
    b.box(x0, BH.y + 0.3 + h - 0.03, zc - 0.03, x1, BH.y + 0.3 + h + 0.03, zc + 0.03, 'bathIron', { collide: false, bevel: 0 });
    b.solid(x0, BH.y, z0, x1, BH.y + 0.3 + h, z1);
  }
  // wear: soot and rain on the brick, moss on the roof by the parapet, damp rising from the street
  const southW = { axis: 'x', at: zS - t / 2, t, face: 1, s0: xW, s1: xE, y0: Y0, y1: BH.y };
  b.region = 'low';
  wear.damp(b, southW, { count: 6, size: [0.9, 1.9], seed: 61 });
  wear.streaksUnder(b, south.filter((o) => o.fill && o.y < 4).map((o) => wear.under(southW, o.c - o.w / 2, o.c + o.w / 2, o.y)), { kinds: { drips: 2, rust: 1 }, seed: 62 });
  b.region = 'high';
  wear.streaksUnder(b, [wear.under(southW, xW, bx0, BH.y - 0.2), wear.under(southW, bx1, xE, BH.y - 0.2)], { kinds: { drips: 2, wash: 1 }, every: 0.8, wash: true, seed: 63 });
  wear.floor(b, [xW + 0.8, zN + 0.8, xE - 0.8, zS - 0.8], BH.y + 0.002, { count: 9, kinds: { ring: 3, blotch: 2, damp: 2 }, size: [0.8, 1.9], seed: 64 });
  for (const [x, z] of [[xW + 0.7, zS - 0.7], [xW + 0.7, zN + 0.7], [-13, zS - 0.7], [-22.5, zS - 0.75]]) wear.decal(b, [x, BH.y + 0.004, z], [0, 1, 0], 1.2, 1.0, 'moss', { rot: rnd() * 6 });
}

// Where the boiler house's north wall stops showing above the steam wing (east of it the Great
// Hall stands, whose south wall rises far above the boiler house's roof).
function H_X() { return S.x1; }

function gateLeaf(b, hx, hz, y, w, h, dir) {
  // a leaf of bars between a top and a bottom rail, swung open 100 degrees (lying along the parapet)
  const g = (x0, y0, z0, x1, y1, z1) => b.box(x0, y0, z0, x1, y1, z1, 'bathIron', { collide: false, bevel: 0, shadow: true });
  g(hx + dir * w, y + 0.08, hz - 0.03, hx, y + 0.13, hz + 0.03);
  g(hx + dir * w, y + h - 0.05, hz - 0.03, hx, y + h, hz + 0.03);
  for (let i = 0; i <= 10; i++) { const x = hx + dir * (w * i) / 10; g(x - 0.012, y + 0.08, hz - 0.012, x + 0.012, y + h + 0.12, hz + 0.012); }
  b.solid(Math.min(hx, hx + dir * w), y, hz - 0.05, Math.max(hx, hx + dir * w), y + h, hz + 0.05);
}

function chimney(b, C) {
  const [x, z] = C.pos, y0 = BH.y - 0.35, yTop = C.top, w0 = C.base - 0.2, w1 = 1.8;
  const at = (y) => w0 + ((w1 - w0) * (y - y0)) / (yTop - 1.2 - y0);
  // the stack in four lifts (each a tapered box), stone bands between
  const lifts = [y0, 12, 18, 24, yTop - 1.2];
  for (let i = 0; i < lifts.length - 1; i++) {
    const ya = lifts[i], yb = lifts[i + 1], wa = at(ya) / 2, wb = at(yb) / 2;
    const g = new THREE.CylinderGeometry(wb * Math.SQRT2, wa * Math.SQRT2, yb - ya, 4, 1, true).rotateY(Math.PI / 4).translate(x, (ya + yb) / 2, z).toNonIndexed();
    g.deleteAttribute('normal'); g.deleteAttribute('uv'); g.computeVertexNormals();     // flat faces: a square stack, not a round one
    b.add(g, 'bathBrick', { collide: i === 0, uv: 'box' });
    if (i > 0) b.box(x - wa - 0.06, ya - 0.12, z - wa - 0.06, x + wa + 0.06, ya + 0.06, z + wa + 0.06, 'bathDress', { collide: false, bevel: 0.01 });
  }
  b.solid(x - w0 / 2, y0, z - w0 / 2, x + w0 / 2, 12, z + w0 / 2);
  // the corbelled cap and its iron band
  const wc = w1 / 2;
  b.box(x - wc - 0.12, yTop - 1.2, z - wc - 0.12, x + wc + 0.12, yTop - 0.9, z + wc + 0.12, 'bathBrick', { collide: false, bevel: 0.01 });
  b.box(x - wc - 0.2, yTop - 0.9, z - wc - 0.2, x + wc + 0.2, yTop - 0.55, z + wc + 0.2, 'bathBrick', { collide: false, bevel: 0.01 });
  b.box(x - wc - 0.1, yTop - 0.55, z - wc - 0.1, x + wc + 0.1, yTop, z + wc + 0.1, 'bathBrick', { collide: false, bevel: 0.01 });
  b.box(x - wc + 0.25, yTop - 0.3, z - wc + 0.25, x + wc - 0.25, yTop + 0.005, z + wc - 0.25, 'bathDark', { collide: false, bevel: 0 });
  // the lightning conductor: a copper strip down the north face, on brackets
  b.box(x - 0.02, BH.y, z - w0 / 2 - 0.06, x + 0.02, yTop + 0.8, z - w0 / 2 - 0.05, 'bathBronze', { collide: false, bevel: 0, shadow: false });
  // its foot on the roof: a lead apron, soot and rust stains down the faces near the top
  b.box(x - w0 / 2 - 0.08, BH.y, z - w0 / 2 - 0.08, x + w0 / 2 + 0.08, BH.y + 0.3, z + w0 / 2 + 0.08, 'bathLead', { collide: false, bevel: 0 });
  for (const [nx, nz] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    const w = at(yTop - 4) / 2;
    wear.decal(b, [x + nx * (w + 0.01), yTop - 3.0, z + nz * (w + 0.01)], [nx, 0, nz], w * 1.8, 4.0, 'drips', { up: [0, 1, 0], tint: wear.TINT.soot });
    wear.decal(b, [x + nx * (w0 / 2 + 0.01), BH.y + 1.1, z + nz * (w0 / 2 + 0.01)], [nx, 0, nz], w0 * 0.9, 1.6, 'damp', { up: [0, 1, 0] });
  }
}

// Ornament: the parts that make a room look built by craftsmen rather than blocked out.
// Turned column bases and leafy capitals, fluted shafts, pilasters, cornices with dentils,
// coffered ceilings with gilded bosses, brass railings with whiplash curves, wall lamps, carved
// brackets. Everything is made from the shape makers in geom.js and added through the builder,
// so it is merged or instanced and stays cheap to draw.
//
// The style is our own take on Central-European spa architecture of about 1910 ("art nouveau"):
// classical bones (bases, shafts, capitals, cornices) dressed in plant forms that grow and curl,
// glazed tiles in deep green and gold, gilding on the high points.
import * as THREE from 'three';
import { sweep, lathe, flutedShaft, leaf, bentBar, curve2d, boxUV, merge, placed, archPoints } from './geom.js';

// Cross-sections, in metres. For mouldings on a wall face: [a, b] = [out from the edge they
// follow, out of the wall]. For cornices and bases: [out from the wall, up].
export const PROFILES = {
  // frame round a window or door: a flat band stepping up to a rounded outer edge
  architrave: [[0.24, 0], [0.24, 0.028], [0.225, 0.045], [0.2, 0.052], [0.185, 0.04], [0.16, 0.04], [0.15, 0.055], [0.085, 0.055], [0.075, 0.07], [0.02, 0.075], [0.0, 0.065], [0, 0]],
  // round an arch on columns: three stepped bands (fasciae) and a moulded outer edge
  archivolt: [[0.3, 0], [0.3, 0.03], [0.28, 0.06], [0.25, 0.075], [0.23, 0.07], [0.22, 0.08], [0.15, 0.08], [0.14, 0.095], [0.07, 0.095], [0.06, 0.11], [0.0, 0.11], [0, 0]],
  // a heavy crown cornice: bed moulding, a band where dentils sit, the overhanging corona, a cyma on top
  cornice: [[0, 0], [0.03, 0], [0.04, 0.02], [0.06, 0.05], [0.08, 0.06], [0.08, 0.14], [0.1, 0.15], [0.2, 0.17], [0.22, 0.17], [0.22, 0.24], [0.25, 0.26], [0.28, 0.3], [0.3, 0.34], [0.3, 0.37], [0, 0.37]],
  // a lighter one, for under ceilings and gallery edges
  crown: [[0, 0], [0.02, 0.01], [0.035, 0.035], [0.05, 0.05], [0.05, 0.09], [0.07, 0.1], [0.12, 0.13], [0.15, 0.16], [0.15, 0.19], [0, 0.19]],
  // skirting at the foot of a wall
  skirting: [[0, 0], [0.035, 0], [0.035, 0.13], [0.028, 0.145], [0.02, 0.17], [0.012, 0.18], [0, 0.185]],
  // a thin cap on a band of tiles, or a string course between floors
  string: [[0, 0], [0.012, 0], [0.03, 0.015], [0.05, 0.03], [0.05, 0.06], [0.035, 0.07], [0, 0.075]],
  // the cap of a pedestal: a cyma curving out under a flat top
  capCyma: [[0, 0], [0.006, 0], [0.012, 0.012], [0.022, 0.03], [0.04, 0.05], [0.06, 0.06], [0.065, 0.065], [0.065, 0.095], [0, 0.095]],
  // the foot of a pedestal: a torus and a plinth band
  footTorus: [[0, 0.11], [0.03, 0.11], [0.045, 0.09], [0.05, 0.06], [0.06, 0.05], [0.06, 0], [0, 0]],
  // a brass handrail, round-topped (centered on its path)
  handrail: [[-0.012, -0.032], [0.012, -0.032], [0.014, -0.014], [0.03, -0.008], [0.036, 0.008], [0.028, 0.026], [0, 0.034], [-0.028, 0.026], [-0.036, 0.008], [-0.03, -0.008], [-0.014, -0.014], [-0.012, -0.032]],
  // coffer frame: steps down from the ceiling panel into the beam
  cofferFrame: [[0, 0], [0.09, 0], [0.09, -0.02], [0.06, -0.035], [0.045, -0.065], [0.02, -0.08], [0.02, -0.1], [0, -0.11]],
};

// ---------------------------------------------------------------- columns
// Parts of one column standing at the origin, its base at y = 0 and its capital's top at y = h:
//   body (marble): turned base, fluted shaft, bell of the capital, abacus
//   trim (gilt):   ring at the top of the shaft, the leaves of the capital
//   tile (eosin):  the glazed tiles on the pedestal's die;  stone: pedestal foot and cap
export function columnParts({ r, h, pedestal = 0, abacus = r * 1.35, style = 'leaf' }) {
  const body = [], trim = [], tile = [], stone = [];
  let y = 0;
  const pedHalf = Math.max(abacus * 1.02, r * 1.45);
  if (pedestal > 0) {
    const sq = (hw, yy) => [[-hw, yy, -hw], [hw, yy, -hw], [hw, yy, hw], [-hw, yy, hw]].map((p) => new THREE.Vector3(...p));
    stone.push(sweep(PROFILES.footTorus, sq(pedHalf, 0), { closed: true }));
    const die = boxUV(new THREE.BoxGeometry(pedHalf * 2, pedestal - 0.205, pedHalf * 2).translate(0, 0.11 + (pedestal - 0.205) / 2, 0).toNonIndexed());
    tile.push(die);
    stone.push(sweep(PROFILES.capCyma, sq(pedHalf, pedestal - 0.095), { closed: true }));
    stone.push(boxUV(new THREE.BoxGeometry((pedHalf + 0.065) * 2, 0.01, (pedHalf + 0.065) * 2).translate(0, pedestal - 0.005, 0).toNonIndexed()));
    y = pedestal;
  }
  // Attic base: plinth disc, lower torus, a hollow (scotia), upper torus, fillet
  const bh = r * 0.55, R = r;
  // (point counts are kept low on purpose: 32 columns stand in the hall, and every triangle of
  // one column is drawn 32 times, twice over with the sun's shadow)
  const baseProf = [[1.32, 0], [1.32, 0.13], [1.33, 0.2], [1.29, 0.31], [1.18, 0.37], [1.13, 0.44], [1.17, 0.55], [1.17, 0.62], [1.1, 0.69], [1.04, 0.8], [1.0, 1.0]]
    .map(([a, b]) => [a * R, y + b * bh]);
  body.push(lathe(baseProf, 20));
  y += bh;
  const capH = style === 'plain' ? r * 1.0 : r * 1.55, astr = 0.055;
  const shaftH = h - y - capH - astr;
  const rTop = r * 0.88;
  body.push(placed(flutedShaft(r, rTop, shaftH, { flutes: 20, depth: r * 0.05, rows: 2, perFlute: 3 }), { pos: [0, y, 0] }));
  y += shaftH;
  // astragal: a gilt ring where shaft meets capital
  trim.push(lathe([[rTop, y - 0.005], [rTop + 0.018, y + 0.008], [rTop + 0.024, y + astr * 0.5], [rTop + 0.018, y + astr - 0.008], [rTop, y + astr + 0.004]], 18));
  y += astr;
  // the bell of the capital flares out to carry the square abacus
  const abH = 0.12, bellH = capH - abH, y0 = y;
  const bell = [[0.97, 0], [0.99, 0.08], [1.03, 0.3], [1.1, 0.55], [1.22, 0.78], [1.34, 0.92], [1.38, 1.0]].map(([a, b]) => [a * rTop, y0 + b * bellH]);
  body.push(lathe(bell, 20));
  if (style === 'leaf') {
    // two rows of broad leaves with curled tips: the lower row hugs the bell, the upper row,
    // turned half a step, rolls out under the corners of the abacus like a volute
    const L1 = leaf(bellH * 0.62, ((2 * Math.PI * rTop) / 8) * 1.35, { curl: 0.55, lean: 0.12, rib: 0.22, rows: 3 });
    const L2 = leaf(bellH * 0.78, ((2 * Math.PI * rTop) / 8) * 1.25, { curl: 1.1, lean: 0.32, rib: 0.25, rows: 4, lobes: 1 });
    for (let i = 0; i < 8; i++) {
      const a1 = (i / 8) * Math.PI * 2, a2 = a1 + Math.PI / 8;
      trim.push(placed(L1, { pos: [Math.sin(a1) * rTop * 0.97, y0 + 0.005, Math.cos(a1) * rTop * 0.97], rot: [0, a1, 0] }));
      trim.push(placed(L2, { pos: [Math.sin(a2) * rTop * 1.04, y0 + bellH * 0.24, Math.cos(a2) * rTop * 1.04], rot: [0, a2, 0] }));
    }
  }
  // abacus: a square slab with a moulded underside
  const ah = abacus;
  const sq2 = [[-ah + 0.05, y0 + bellH - 0.055, -ah + 0.05], [ah - 0.05, y0 + bellH - 0.055, -ah + 0.05], [ah - 0.05, y0 + bellH - 0.055, ah - 0.05], [-ah + 0.05, y0 + bellH - 0.055, ah - 0.05]].map((p) => new THREE.Vector3(...p));
  body.push(sweep([[0, 0], [0.012, 0.006], [0.03, 0.025], [0.045, 0.05], [0.05, 0.055], [0, 0.055]], sq2, { closed: true }));
  body.push(boxUV(bevelBox(ah * 2, abH, ah * 2, 0.018).translate(0, y0 + bellH + abH / 2, 0)));
  trim.push(boxUV(new THREE.BoxGeometry(ah * 2 + 0.012, 0.022, ah * 2 + 0.012).translate(0, y0 + bellH + 0.03, 0).toNonIndexed()));
  return { geos: { body: merge(body), trim: trim.length ? merge(trim) : null, tile: tile.length ? merge(tile) : null, stone: stone.length ? merge(stone) : null }, pedHalf };
}

// A box with chamfered edges (non-indexed), centered at the origin.
export function bevelBox(sx, sy, sz, b = 0.015) {
  const g = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed();
  if (b <= 0) return g;
  // chamfer by sweeping a beveled square section: simpler to build from an extrusion
  const s = new THREE.Shape(); const hx = sx / 2 - b, hz = sz / 2 - b;
  s.moveTo(-hx, -hz); s.lineTo(hx, -hz); s.lineTo(hx, hz); s.lineTo(-hx, hz); s.closePath();
  const e = new THREE.ExtrudeGeometry(s, { depth: sy - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: 1 });
  e.rotateX(-Math.PI / 2).translate(0, -(sy - 2 * b) / 2, 0);
  return e;   // an extrusion is already a plain triangle list
}

// ---------------------------------------------------------------- railings
// One panel of a brass railing, 0.78 m wide, centered on x = 0, standing from y = 0 (the floor
// line) to the handrail at y = h. Its bars: one upright at the right edge (the next panel's left
// edge), a central stem with a lily bud, and two whiplash curves that rise, swing in, and roll
// up into a curl. The builder stretches it a little to fit each run exactly.
export function railPanel(h) {
  const lo = 0.1, hi = h - 0.034, H = hi - lo, Y = (f) => lo + f * H;
  const bars = [];
  bars.push(bentBar([[0.39, lo], [0.39, hi]], 0.012, 0.012));
  bars.push(bentBar([[0, lo], [0, Y(0.47)]], 0.011, 0.011));
  bars.push(bentBar([[0, Y(0.9)], [0, hi]], 0.011, 0.011));
  const half = (sx) => {
    // the bud: a pointed loop round the stem
    bars.push(bentBar(curve2d([[0, Y(0.47)], [sx * 0.075, Y(0.6)], [sx * 0.06, Y(0.76)], [0, Y(0.9)]], 5)));
    // the whiplash: from the foot of the panel, up and in, out again, ending in a curl
    const w = [[sx * 0.36, lo], [sx * 0.31, Y(0.2)], [sx * 0.15, Y(0.38)], [sx * 0.15, Y(0.56)], [sx * 0.27, Y(0.7)], [sx * 0.31, Y(0.83)], [sx * 0.24, Y(0.91)], [sx * 0.18, Y(0.84)], [sx * 0.22, Y(0.78)]];
    bars.push(bentBar(curve2d(w, 11)));
    // a small ring at the top corner, tying the curl to the handrail
    const ring = []; for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI * 2; ring.push([sx * 0.31 + Math.cos(a) * 0.035, Y(0.955) + Math.sin(a) * 0.035]); }
    bars.push(bentBar(ring, 0.009, 0.009));
  };
  half(-1); half(1);
  return merge(bars);
}
// A turned brass post with a ball on top, standing at the origin, its handrail at y = h.
railPanel.post = (h) => lathe([[0.03, 0], [0.03, 0.05], [0.02, 0.07], [0.017, 0.1], [0.016, h - 0.06], [0.022, h - 0.04], [0.022, h + 0.02], [0.016, h + 0.035], [0.028, h + 0.055], [0.034, h + 0.08], [0.028, h + 0.105], [0.012, h + 0.12], [0.0, h + 0.122]], 8);
// The newel: the heavy post at the foot of a grand stair that the handrail runs into. A square-ish
// foot, a swelling vase, a slim fluted-looking neck, a collar at the handrail and a big onion
// finial with a bud on top: the first thing your hand finds when you start up the stairs.
railPanel.newel = (h) => lathe([[0.085, 0], [0.085, 0.04], [0.07, 0.06], [0.062, 0.1], [0.075, 0.18], [0.08, 0.26], [0.07, 0.36], [0.045, 0.44], [0.036, 0.5],
  [0.034, h - 0.1], [0.05, h - 0.07], [0.055, h - 0.02], [0.05, h + 0.02], [0.03, h + 0.05], [0.05, h + 0.09], [0.068, h + 0.13], [0.062, h + 0.18], [0.035, h + 0.22], [0.016, h + 0.25], [0.022, h + 0.27], [0.01, h + 0.3], [0, h + 0.305]], 14);

// ---------------------------------------------------------------- wall lamp
// A brass back plate on the wall, an arm curving out and up, a small cup, and a glass tulip
// opening upward with a scalloped rim. Local frame: the wall is the plane z = 0, the room is +z.
export function sconceParts() {
  const plate = placed(lathe([[0.075, 0], [0.075, 0.008], [0.06, 0.018], [0.03, 0.026], [0.012, 0.032], [0, 0.034]], 16), { rot: [Math.PI / 2, 0, 0], scale: [1, 1, 1.35] });
  const arm = sweep([[-0.009, -0.009], [0.009, -0.009], [0.009, 0.009], [-0.009, 0.009], [-0.009, -0.009]],
    curve2d([[0.02, 0], [0.14, -0.05], [0.26, 0.02], [0.3, 0.12]], 10).map(([z, y]) => new THREE.Vector3(0, y, z)), { up: new THREE.Vector3(1, 0, 0) });
  const curl = sweep([[-0.006, -0.006], [0.006, -0.006], [0.006, 0.006], [-0.006, 0.006], [-0.006, -0.006]],
    curve2d([[0.12, -0.045], [0.12, -0.11], [0.07, -0.13], [0.06, -0.09], [0.09, -0.08]], 8).map(([z, y]) => new THREE.Vector3(0, y, z)), { up: new THREE.Vector3(1, 0, 0) });
  const cup = placed(lathe([[0.012, 0], [0.03, 0.01], [0.045, 0.03], [0.05, 0.04], [0.035, 0.045]], 14), { pos: [0, 0.115, 0.3] });
  const shade = placed(lathe([[0.03, 0], [0.05, 0.03], [0.075, 0.08], [0.095, 0.14], [0.1, 0.18], [0.092, 0.2]], 18,
    { rMod: (th, j) => (j >= 4 ? 1 + 0.07 * Math.cos(th * 6) : 1) }), { pos: [0, 0.15, 0.3] });
  return { metal: merge([plate, arm, curl, cup]), shade, lightAt: new THREE.Vector3(0, 0.25, 0.3) };
}

// ---------------------------------------------------------------- brackets and bosses
// A carved console bracket: a block against the wall whose front rolls down in an S-curve into
// a scroll. Local: the wall is z = 0, the bracket sticks out along +z, top at y = 0, depth `d`
// out of the wall, height `hgt`, thickness `w` (along x).
export function consoleBracket(d = 0.32, hgt = 0.42, w = 0.16) {
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(d, 0); s.lineTo(d, -0.04);
  s.bezierCurveTo(d * 0.9, -hgt * 0.2, d * 0.35, -hgt * 0.3, d * 0.3, -hgt * 0.62);
  s.bezierCurveTo(d * 0.26, -hgt * 0.9, d * 0.08, -hgt * 1.02, 0.0, -hgt);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 8 });
  // the shape is drawn in (z, y): turn x -> z, and center the thickness on x = 0
  g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0))).translate(w / 2, 0, 0);
  const scroll = placed(new THREE.TorusGeometry(hgt * 0.1, 0.018, 6, 14), { pos: [0, -hgt * 0.86, d * 0.14], rot: [0, Math.PI / 2, 0] });
  return merge([boxUV(g), boxUV(scroll.toNonIndexed())]);   // (an extrusion is already a plain triangle list)
}

// A gilded boss for the middle of a coffer: a lobed flower on a round foot. Faces down (-y).
export function rosetteBoss(r = 0.13, seg = 12, plain = false) {
  // (a few hundred of these hang in the hall: six profile points are enough for a small boss;
  // plain, for low and medium quality: a dome of four points and six petals, 36 triangles
  // instead of 96, the same size: seen from the floor five metres below it reads the same)
  if (plain) return lathe([[0.0, 0], [r, -0.03], [r * 0.55, -0.07], [0, -0.092]].reverse(), 6, { rMod: (th, j) => 1 + 0.15 * Math.cos(th * 3) * (j === 1 || j === 2 ? 1 : 0) });
  const g = lathe([[0.0, 0], [r * 0.8, -0.016], [r, -0.032], [r * 0.7, -0.058], [r * 0.3, -0.08], [0, -0.092]].reverse(), seg,
    { rMod: (th, j) => 1 + 0.18 * Math.cos(th * seg / 2) * (j > 1 && j < 5 ? 1 : 0) });
  return g;
}

// ---------------------------------------------------------------- walls
// A pilaster: a flat column standing against a wall, with a moulded base, three flutes, and a
// capital. axis/at/f say which wall face (as in the builder's walls: the face at at + f * t / 2
// is passed in directly as `face`), s = its center along the wall.
export function pilaster(b, { axis, face, f, s, y0, y1, w = 0.6, d = 0.1, mat = 'stone', flutes = 3, cap = 'gilt', capH = 0.34, baseH = 0.26 }) {
  const P = (ss, y, out) => (axis === 'x' ? new THREE.Vector3(ss, y, face + f * out) : new THREE.Vector3(face + f * out, y, ss));
  const up = new THREE.Vector3(0, 1, 0);
  // three-sided run round the pilaster's foot and head (mitred at the front corners)
  const run = (y, grow) => [P(s - w / 2 - grow, y, 0), P(s - w / 2 - grow, y, d + grow), P(s + w / 2 + grow, y, d + grow), P(s + w / 2 + grow, y, 0)];
  // shaft: the cross-section (with flutes) pulled straight up
  const sec = new THREE.Shape();
  sec.moveTo(-w / 2, 0); sec.lineTo(-w / 2, d);
  const fw = (w * 0.62) / flutes;
  for (let i = 0; i < flutes; i++) {
    const cx = -w * 0.31 + fw * (i + 0.5);
    sec.lineTo(cx - fw * 0.38, d);
    sec.absarc(cx, d, fw * 0.38, Math.PI, 0, false);   // a groove into the face
  }
  sec.lineTo(w / 2, d); sec.lineTo(w / 2, 0); sec.closePath();
  const shaftH = y1 - y0 - baseH - capH;
  const sg = new THREE.ExtrudeGeometry(sec, { depth: shaftH, bevelEnabled: false, curveSegments: 3 });
  // drawing (x along the wall, y out of the wall, extruded along z) -> world (z becomes up).
  // The bases are chosen right-handed, so the faces are not turned inside out.
  const M = axis === 'x'
    ? new THREE.Matrix4().makeBasis(new THREE.Vector3(-f, 0, 0), new THREE.Vector3(0, 0, f), new THREE.Vector3(0, 1, 0)).setPosition(s, y0 + baseH, face)
    : new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, f), new THREE.Vector3(f, 0, 0), new THREE.Vector3(0, 1, 0)).setPosition(face, y0 + baseH, s);
  b.add(sg.applyMatrix4(M), mat, { collide: false, proxy: false });
  // base: a plinth block and a torus moulding
  const ba = P(s - w / 2 - 0.05, y0, 0), bb = P(s + w / 2 + 0.05, y0 + baseH * 0.45, d + 0.05);
  b.box(Math.min(ba.x, bb.x), ba.y, Math.min(ba.z, bb.z), Math.max(ba.x, bb.x), bb.y, Math.max(ba.z, bb.z), mat, { collide: false, bevel: 0.012 });
  b.sweep([[0, 0], [0.035, 0], [0.045, 0.02], [0.045, 0.045], [0.03, 0.07], [0.01, 0.09], [0, baseH * 0.55]], run(y0 + baseH * 0.45, 0.0), mat, { up, flip: axis === 'x' ? f > 0 : f < 0, caps: false });
  // capital: a gilt necking, a bell of leaves pressed flat, and an abacus block
  const ya = y1 - capH;
  b.sweep([[0, 0], [0.012, 0.004], [0.016, 0.02], [0.012, 0.034], [0, 0.04]], run(ya, 0), cap, { up, flip: axis === 'x' ? f > 0 : f < 0, caps: false, shadow: false });
  b.sweep([[0, 0], [0.01, 0.0], [0.03, 0.08], [0.06, capH * 0.55], [0.075, capH * 0.66], [0.075, capH * 0.72], [0, capH * 0.72]], run(ya + 0.04, 0), mat, { up, flip: axis === 'x' ? f > 0 : f < 0, caps: false });
  const ca = P(s - w / 2 - 0.09, y1 - capH * 0.26, 0), cb = P(s + w / 2 + 0.09, y1, d + 0.09);
  b.box(Math.min(ca.x, cb.x), ca.y, Math.min(ca.z, cb.z), Math.max(ca.x, cb.x), cb.y, Math.max(ca.z, cb.z), mat, { collide: false, bevel: 0.015 });
  // a pair of gilt leaves on the capital's face, curling apart
  const lf = b.cached('pilasterLeaf', () => leaf(capH * 0.55, 0.13, { curl: 0.9, lean: 0.25, rows: 4 }));
  for (const side of [-1, 1]) {
    const p = P(s + side * w * 0.16, ya + 0.05, d + 0.004);
    const rotY = (axis === 'x' ? (f > 0 ? 0 : Math.PI) : (f > 0 ? Math.PI / 2 : -Math.PI / 2));
    const m = new THREE.Matrix4().makeRotationY(rotY).multiply(new THREE.Matrix4().makeRotationZ(-side * 0.45)).setPosition(p.x, p.y, p.z);
    b.inst(lf, cap, m, { shadow: false });
  }
}

// A cornice along a wall face, from s0 to s1, its foot at height y. face/f/axis as for pilaster.
// dentils: little blocks under the overhang, spaced like teeth (instanced, no shadow).
export function cornice(b, { axis, face, f, s0, s1, y, profile = PROFILES.cornice, mat = 'stone', dentils = null, caps = true }) {
  const P = (ss, yy, out) => (axis === 'x' ? new THREE.Vector3(ss, yy, face + f * out) : new THREE.Vector3(face + f * out, yy, ss));
  const path = [P(s0, y, 0), P(s1, y, 0)];
  const flip = (axis === 'x' ? f > 0 : f < 0) !== (s1 < s0);
  b.sweep(profile, path, mat, { up: new THREE.Vector3(0, 1, 0), flip, caps });
  if (dentils) {
    const { at = 0.08, size = [0.07, 0.09, 0.08], gap = 0.15, height = 0.09 } = dentils;
    const geo = b.cached('dentil|' + size.join(','), () => boxUV(new THREE.BoxGeometry(size[0], size[1], size[2]).toNonIndexed()));
    const n = Math.floor(Math.abs(s1 - s0) / gap), off = (Math.abs(s1 - s0) - (n - 1) * gap) / 2, dir = Math.sign(s1 - s0);
    for (let i = 0; i < n; i++) {
      const p = P(s0 + dir * (off + i * gap), y + height, at + size[2] / 2 - 0.004);
      b.inst(geo, mat, new THREE.Matrix4().makeRotationY(axis === 'x' ? 0 : Math.PI / 2).setPosition(p.x, p.y, p.z), { shadow: false });
    }
  }
}

// A coffered ceiling over the rectangle x0..x1, z0..z1 whose underside is at height y.
// nx x nz coffers; between them beams `beam` wide hanging `depth` below; in each coffer a painted
// panel (one picture per coffer: the material 'coffer'), a stepped frame, and a gilt boss.
// Returns the centers of the coffers (lamps can hang from them).
// shadow: ceilings under a floor are lit by bounced light only, so by default their many small
// parts cast no sun shadow (cheaper to draw).
export function coffers(b, { x0, x1, z0, z1, y, nx, nz, beam = 0.16, depth = 0.16, frameMat = 'stone', panelMat = 'coffer', bossMat = 'gilt', boss = true, skip = null, shadow = false }) {
  const cw = (x1 - x0) / nx, cd = (z1 - z0) / nz, centers = [];
  const yb = y - depth;
  // beams: the ones along z run the full length; the ones along x stop at them (no overlaps)
  for (let i = 0; i <= nx; i++) { const x = x0 + i * cw; const a = i === 0 ? x : x - beam / 2, c = i === nx ? x : x + beam / 2; b.box(Math.max(x0, a), yb, z0, Math.min(x1, c), y, z1, frameMat, { collide: false, bevel: 0, shadow }); }
  for (let k = 0; k <= nz; k++) for (let i = 0; i < nx; i++) {
    const z = z0 + k * cd, xa = x0 + i * cw + (i === 0 ? 0 : beam / 2), xb = x0 + (i + 1) * cw - (i === nx - 1 ? 0 : beam / 2);
    const a = k === 0 ? z : z - beam / 2, c = k === nz ? z : z + beam / 2;
    b.box(xa, yb, Math.max(z0, a), xb, y, Math.min(z1, c), frameMat, { collide: false, bevel: 0, shadow: false });
  }
  const bossGeo = b.cached('boss|' + b.detail, () => (b.detail ? rosetteBoss(0.12, 12) : rosetteBoss(0.12, 6, true)));
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    const cx = x0 + (i + 0.5) * cw, cz = z0 + (k + 0.5) * cd;
    centers.push([cx, cz]);
    const ax = cw / 2 - beam / 2, az = cd / 2 - beam / 2;
    if (skip && skip(i, k, cx, cz)) continue;     // a fallen coffer: the bare boards show (see the zone)
    // The painted panel: one of the four designs of the coffer sheet (textures/ornate.js
    // COFFER_SHEET). A ceiling painter alternated two designs like a chequer and gave the middle
    // of each row the richest one; damp has since taken the paint off a few, at random. Each
    // design is symmetric but its stains are not: every coffer also gets it mirrored its own way,
    // so no two neighbours show the same stain in the same place.
    const vh = Math.imul(Math.round(cx * 7.3) * 73856093 ^ Math.round(cz * 5.1) * 19349663, 83492791) >>> 0;
    const fu = vh & 1, fv = (vh >> 1) & 1, lost = ((vh >>> 8) & 255) < 20;
    const cell = coffers.cell(i, k, nx, lost);
    const g = new THREE.PlaneGeometry(ax * 2, az * 2).rotateX(Math.PI / 2).translate(cx, y - 0.012, cz);
    const guv = g.attributes.uv, cu = cell % 2, cv = Math.floor(cell / 2);
    // (a hair inside the cell, so the neighbouring design never bleeds in at the edge)
    const inCell = (t, c) => (c + 0.01 + t * 0.98) / 2;
    for (let q = 0; q < guv.count; q++) guv.setXY(q, inCell(fu ? 1 - guv.getX(q) : guv.getX(q), cu), inCell(fv ? 1 - guv.getY(q) : guv.getY(q), cv));
    b.add(g, panelMat, { uv: 'keep', collide: false, proxy: true });
    // the stepped frame round it, hanging from the panel down to the beams
    const R = [[cx - ax, cz - az], [cx + ax, cz - az], [cx + ax, cz + az], [cx - ax, cz + az]].map(([x, z]) => new THREE.Vector3(x, y - 0.012, z));
    b.sweep(PROFILES.cofferFrame.map(([p, q]) => [p, q * (depth / 0.11) * 0.8]), R, frameMat, { up: new THREE.Vector3(0, 1, 0), closed: true, flip: true, shadow: false });
    if (boss && cell !== 3) b.inst(bossGeo, bossMat, new THREE.Matrix4().makeTranslation(cx, y - 0.012, cz), { shadow: false });   // a lost coffer lost its boss too
  }
  return centers;
}
// Which design of the sheet coffer (i, k) of a row of nx shows: 0 wreath (the middle of a row
// with a middle), 1 quatrefoil and 2 plain with fans in a chequer, 3 lost to the damp.
coffers.cell = (i, k, nx, lost = false) => (lost ? 3 : nx % 2 === 1 && nx > 1 && i === (nx - 1) / 2 ? 0 : (i + k) % 2 ? 1 : 2);

// ---------------------------------------------------------------- working on a wall face
// Most ornament sits on the face of a wall. wallFace(b, axis, at, f) describes one face:
// axis 'x' = a wall running along x whose face is the plane z = at; axis 'z' = along z, face
// x = at; f = +1 / -1 = which way the room is from the face. Positions on it are (s, y, d):
// s along the wall (x or z), y up, d out of the face into the room. Everything is decoration
// (not solid) unless said otherwise, so adding ornament never changes where you can walk.
export function wallFace(b, axis, at, f) {
  const n = axis === 'x' ? new THREE.Vector3(0, 0, f) : new THREE.Vector3(f, 0, 0);
  const P = (s, y, d = 0) => (axis === 'x' ? new THREE.Vector3(s, y, at + f * d) : new THREE.Vector3(at + f * d, y, s));
  // Seen from the room, does +s run to the right? (Pictures must not come out mirrored.) The same
  // test says which way a sweep round a rectangle lays its profile (see geom.js sweep).
  const right = (axis === 'x') === (f > 0);
  const W = {
    axis, at, f, n, P, right,
    // a block standing out of the face: s0..s1 along, y0..y1 up, d0..d1 out
    box(s0, y0, s1, y1, d0, d1, mat, opts = {}) {
      const a = P(s0, y0, d0), c = P(s1, y1, d1);
      b.box(Math.min(a.x, c.x), a.y, Math.min(a.z, c.z), Math.max(a.x, c.x), c.y, Math.max(a.z, c.z), mat, Object.assign({ collide: false }, opts));
      return W;
    },
    // a level moulding (cornice, string course, skirting) from s0 to s1, its foot at height y
    moulding(profile, s0, s1, y, mat, opts = {}) { cornice(b, Object.assign({ axis, face: at, f, s0, s1, y, profile, mat }, opts)); return W; },
    // a moulding round a rectangle, laid inside it (a panel frame), mitred at the corners
    frame(profile, s0, y0, s1, y1, mat, { d = 0, shadow = true } = {}) {
      const path = [P(s0, y0, d), P(s1, y0, d), P(s1, y1, d), P(s0, y1, d)];
      b.sweep(profile, path, mat, { up: n, closed: true, flip: !right, shadow });
      return W;
    },
    // the same round any outline of [s, y] points (a raking panel under a stair), laid inside it
    outline(profile, pts, mat, { d = 0, shadow = true } = {}) {
      const ccw = area2(pts) > 0 ? pts : pts.slice().reverse();     // the frame lies inside when the outline runs anticlockwise
      b.sweep(profile, ccw.map(([s, y]) => P(s, y, d)), mat, { up: n, closed: true, flip: !right, shadow });
      return W;
    },
    // a flat polygon on the face (points [s, y]), d out of it: for shapes that are not
    // rectangles, like tiles under a stair's sloping string. Texture laid in metres.
    poly(pts, d, mat, { shadow = false, holes = [] } = {}) {
      const sg = right ? 1 : -1;      // drawn so that +x of the drawing is "right" seen from the room
      const sh = new THREE.Shape(pts.map(([s, y]) => new THREE.Vector2(sg * s, y)));
      for (const h of holes) sh.holes.push(new THREE.Path(h.map(([s, y]) => new THREE.Vector2(sg * s, y))));
      const X = axis === 'x' ? new THREE.Vector3(sg, 0, 0) : new THREE.Vector3(0, 0, sg);
      const o = P(0, 0, d);
      const g = new THREE.ShapeGeometry(sh).applyMatrix4(new THREE.Matrix4().makeBasis(X, new THREE.Vector3(0, 1, 0), n).setPosition(axis === 'x' ? 0 : o.x, 0, axis === 'x' ? o.z : 0));
      b.add(g, mat, { collide: false, proxy: false, shadow });
      return W;
    },
    // a flat rectangle facing the room, d out of the face. uv: per corner [u, v] for
    // (s0, y0), (s1, y0), (s1, y1), (s0, y1); without it the texture is laid in metres.
    quad(s0, y0, s1, y1, d, mat, { uv = null, shadow = false, proxy = false, tint = null } = {}) {
      const c = [P(s0, y0, d), P(s1, y0, d), P(s1, y1, d), P(s0, y1, d)];
      const nrm = new THREE.Vector3().subVectors(c[1], c[0]).cross(new THREE.Vector3().subVectors(c[2], c[0]));
      const order = nrm.dot(n) > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
      const pos = [], nor = [], tuv = [];
      for (const i of order) { pos.push(c[i].x, c[i].y, c[i].z); nor.push(n.x, n.y, n.z); if (uv) tuv.push(uv[i][0], uv[i][1]); }
      b.addArrays(new Float32Array(pos), new Float32Array(nor), mat, uv ? new Float32Array(tuv) : null, [1, 1], proxy, shadow, tint);
      return W;
    },
    // a glazed tile picture from the inlay sheet (0 = water lily, 1 = irises; textures/ornate.js)
    picture(s0, y0, s1, y1, which, d = 0.014) {
      const u0 = which * 0.5 + 0.004, u1 = which * 0.5 + 0.496, v0 = 0.004, v1 = 0.496;
      const [ua, ub] = right ? [u0, u1] : [u1, u0];
      return W.quad(s0, y0, s1, y1, d, 'inlay', { uv: [[ua, v0], [ub, v0], [ub, v1], [ua, v1]] });
    },
    // a round plaque (a disc of glazed tiles) with a gilt ring round it
    roundel(s, y, r, { mat = 'eosin', ring = 'gilt', d = 0.012 } = {}) {
      // discs and rings are made lying in the XY plane facing +z; this basis stands them on
      // the face: x along the wall (seen from the room), y up, z out of the face
      const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3().crossVectors(up, n);
      const basis = (p) => new THREE.Matrix4().makeBasis(side, up, n).setPosition(p);
      const disc = b.cached('roundelDisc|' + r, () => new THREE.CircleGeometry(r, 20));
      b.add(disc.clone().applyMatrix4(basis(P(s, y, d))), mat, { collide: false, proxy: false, shadow: false });
      const rg = b.cached('roundelRing|' + r, () => new THREE.TorusGeometry(r + 0.02, 0.028, 5, 22));
      b.inst(rg, ring, basis(P(s, y, d + 0.01)), { shadow: false });
      return W;
    },
    // a patch of dirt, damp, moss or soot on the face (see the builder's decal)
    // (opts.d: lay it on something standing proud of the face: tiles, a pilaster)
    decal(s, y, w, h, cell, opts = {}) { const p = P(s, y, opts.d || 0); b.decal([p.x, p.y, p.z], [n.x, n.y, n.z], w, h, cell, Object.assign({ up: [0, 1, 0] }, opts)); return W; },
    // a wall lamp, registered with the lighting (builder sconce)
    sconce(s, y, d = 0, opts = {}) { const p = P(s, y, d); b.sconce(p.x, p.y, p.z, n.x, n.z, opts); return W; },
    pilaster(s, y0, y1, opts = {}) { pilaster(b, Object.assign({ axis, face: at, f, s, y0, y1 }, opts)); return W; },
  };
  return W;
}

// Twice the signed area of a polygon of [a, b] points: positive when it runs anticlockwise.
export function area2(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; s += p[0] * q[1] - q[0] * p[1]; }
  return s;
}

// The parts of [s0, s1] left between gaps [[a, b], ...]: a dado runs past the doors.
export function spans(s0, s1, gaps = []) {
  const out = []; let a = s0;
  for (const [g0, g1] of gaps.slice().sort((p, q) => p[0] - q[0])) { if (g0 > a) out.push([a, Math.min(g0, s1)]); a = Math.max(a, g1); }
  if (a < s1) out.push([a, s1]);
  return out.filter(([p, q]) => q - p > 0.05);
}

// The foot of a wall, the same all round a room: a stone skirting, a dado of glazed tiles, a band
// of relief tiles and a stone capping moulding. F = a wallFace; from s0 to s1, its foot at height
// y, past the gaps (doors). top = height of the plain tiles.
export function dado(F, s0, s1, { y = 0, gaps = [], top = 1.2, tile = 'tileGreen', band = 'eosin', stone = 'stone' } = {}) {
  for (const [a, c] of spans(s0, s1, gaps)) {
    F.quad(a, y, c, y + top, 0.012, tile);
    F.quad(a, y + top, c, y + top + 0.3, 0.012, band);
    F.moulding(PROFILES.skirting, a, c, y, stone);
    F.moulding(PROFILES.string, a, c, y + top + 0.3, stone);
  }
}

// A glazed tile picture (which: 0 = water lilies, 1 = irises; textures/ornate.js INLAY) in a frame
// of ochre tiles and a thin stone moulding. s = its center along the face, y0 = its foot.
export function tilePicture(F, s, y0, { w = 1.5, h = 1.5, which = 0, frame = 'tileOchre' } = {}) {
  const m = 0.15;
  F.quad(s - w / 2 - m, y0 - m, s + w / 2 + m, y0 + h + m, 0.012, frame);
  F.picture(s - w / 2, y0, s + w / 2, y0 + h, which, 0.016);
  F.frame(PROFILES.string, s - w / 2 - m, y0 - m, s + w / 2 + m, y0 + h + m, 'stone', { shadow: false });
}

// A tiled wall panel: a field of plain glazed tiles in a border of another tile, framed by a thin
// stone moulding. Behind a hot basin the builders tiled the wall rather than paint it (steam
// ruins paint), and broke the stretch into panels like this. Laid 8 mm proud of the face, so a
// tile picture (12 mm) can sit inside it.
export function tiledPanel(F, s0, y0, s1, y1, { field = 'tileCream', border = 'tileGreen', bw = 0.15, d = 0.008 } = {}) {
  F.quad(s0, y0, s1, y0 + bw, d, border); F.quad(s0, y1 - bw, s1, y1, d, border);
  F.quad(s0, y0 + bw, s0 + bw, y1 - bw, d, border); F.quad(s1 - bw, y0 + bw, s1, y1 - bw, d, border);
  F.quad(s0 + bw, y0 + bw, s1 - bw, y1 - bw, d, field);
  F.frame(PROFILES.string, s0, y0, s1, y1, 'stone', { shadow: false });
}

// A fanlight: the glazed half-ellipse over a door or a shutter, with iron bars fanning out from a
// hub. In a wall along `axis` ('x' or 'z') whose middle plane is at `at`; c = its center along the
// wall, y = where the curve starts, r = half its width, rise = its height. Solid, like any pane.
export function fanlight(b, axis, at, c, y, r, rise) {
  const s = new THREE.Shape(); s.moveTo(c + r, y); s.absellipse(c, y, r, rise, 0, Math.PI, false); s.closePath();
  const g = new THREE.ShapeGeometry(s, 16), uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) - c, p.getY(i) - y);
  b.shape(g, 'glass', { pos: axis === 'x' ? [0, 0, at] : [at, 0, 0], rot: [0, axis === 'x' ? 0 : -Math.PI / 2, 0], uv: 'keep' });
  const P = (ss, yy) => (axis === 'x' ? new THREE.Vector3(ss, yy, at) : new THREE.Vector3(at, yy, ss));
  const up = axis === 'x' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const bar = [[-0.015, -0.02], [0.015, -0.02], [0.015, 0.02], [-0.015, 0.02], [-0.015, -0.02]];
  for (let i = 1; i < 6; i++) { const a = Math.PI * (1 - i / 6); b.sweep(bar, [P(c + Math.cos(a) * r * 0.22, y + Math.sin(a) * rise * 0.22), P(c + Math.cos(a) * r * 0.99, y + Math.sin(a) * rise * 0.99)], 'iron', { up, shadow: false }); }
  b.sweep(bar, archPoints(c, y, r * 0.22, rise * 0.22, 8).map(([ss, yy]) => P(ss, yy)), 'iron', { up, shadow: false });
  b.sweep(bar, archPoints(c, y, r * 0.99, rise * 0.99, 18).map(([ss, yy]) => P(ss, yy)), 'iron', { up, shadow: false });
  const a0 = P(c - r, y), a1 = P(c + r, y + rise);
  b.solid(Math.min(a0.x, a1.x) - (axis === 'z' ? 0.04 : 0), y, Math.min(a0.z, a1.z) - (axis === 'x' ? 0.04 : 0), Math.max(a0.x, a1.x) + (axis === 'z' ? 0.04 : 0), y + rise, Math.max(a0.z, a1.z) + (axis === 'x' ? 0.04 : 0));
}

// ---------------------------------------------------------------- floors
// Outlines in the floor plane ([x, z] points): an n-pointed star and a circle.
export function starOutline(cx, cz, r, n = 8, inner = 0.42) {
  const out = [];
  for (let j = 0; j < n * 2; j++) { const a = (j / (n * 2)) * Math.PI * 2 + Math.PI / (n * 2), rr = j % 2 ? r * inner : r; out.push([cx + Math.cos(a) * rr, cz + Math.sin(a) * rr]); }
  return out;
}
export function circleOutline(cx, cz, r, n = 16) {
  const out = [];
  for (let j = 0; j < n; j++) { const a = (j / n) * Math.PI * 2; out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
  return out;
}
const oddRound = (v) => Math.max(1, 2 * Math.round((v - 1) / 2) + 1);

// A terrazzo floor field, laid the way it was done about 1910: a darker margin, a coloured frame
// band, and inside it a field cut into panels by narrow bands of another colour (terrazzo cracks
// if it is poured in one big sheet, so floor layers divided it, and made a pattern of the
// divisions). Where four panels meet, a two-tone diamond is set in; in the middle panel, a star.
// The panels alternate between two close tones, and each batch is mixed a little differently.
// Every piece fits its neighbours edge to edge without overlapping, so nothing flickers.
//   tints: { margin, frame, field: [a, b], band, diamond: [outer, inner], star: [outer, inner] }
//   panel: about how big a panel is (the counts across are odd, so there is a middle panel)
// Returns the panel counts and sizes (for tests and for things placed on the floor).
export function terrazzoField(b, x0, z0, x1, z1, y, { tints, margin = 0.3, frame = 0.18, panel = 1.3, band = 0.06, diamond = 0.17, star = true, seed = 1, mat = 'terrazzo' } = {}) {
  const R4 = (a, c, d, e) => [[a, c], [d, c], [d, e], [a, e]];
  if (margin > 0) b.patch(R4(x0, z0, x1, z1), y, mat, { holes: [R4(x0 + margin, z0 + margin, x1 - margin, z1 - margin)], tint: tints.margin });
  const m = margin + frame;
  if (frame > 0) b.ring(x0 + m, z0 + m, x1 - m, z1 - m, frame, y, mat, { tint: tints.frame });
  const fx0 = x0 + m, fz0 = z0 + m, fx1 = x1 - m, fz1 = z1 - m;
  const nx = oddRound((fx1 - fx0) / panel), nz = oddRound((fz1 - fz0) / panel);
  const cw = (fx1 - fx0) / nx, cd = (fz1 - fz0) / nz, hb = band / 2;
  // D: half the diagonal of a diamond. A panel's corner is cut along the diamond's edge, c long.
  const D = Math.min(diamond, cw * 0.3, cd * 0.3), c = D - 2 * hb;
  const X = (i) => fx0 + i * cw, Z = (k) => fz0 + k * cd;
  const hash = (i, k) => (Math.imul((i * 73856093) ^ (k * 19349663) ^ (seed * 83492791), 2654435761) >>> 0) / 4294967296;
  const vary = (t, i, k) => { const s = 1 + 0.06 * (hash(i, k) - 0.5); return [t[0] * s, t[1] * s, t[2] * s]; };
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    const a = X(i) + (i > 0 ? hb : 0), e = X(i + 1) - (i < nx - 1 ? hb : 0);
    const p = Z(k) + (k > 0 ? hb : 0), q = Z(k + 1) - (k < nz - 1 ? hb : 0);
    // corners in turn (low x low z, high x low z, high x high z, low x high z); a corner at an
    // inner crossing is cut off where the diamond sits
    const pts = [];
    const corner = (cx, cz, sx, sz, inner, xFirst) => {
      if (!inner || c <= 0) { pts.push([cx, cz]); return; }
      const px = [cx, cz + sz * c], pz = [cx + sx * c, cz];
      if (xFirst) pts.push(px, pz); else pts.push(pz, px);
    };
    corner(a, p, 1, 1, i > 0 && k > 0, true);
    corner(e, p, -1, 1, i < nx - 1 && k > 0, false);
    corner(e, q, -1, -1, i < nx - 1 && k < nz - 1, true);
    corner(a, q, 1, -1, i > 0 && k < nz - 1, false);
    const middle = star && i === (nx - 1) / 2 && k === (nz - 1) / 2;
    const sr = Math.min(e - a, q - p) * 0.36, sc = [(a + e) / 2, (p + q) / 2];
    const starPts = middle ? starOutline(sc[0], sc[1], sr, 8) : null;
    b.patch(pts, y, mat, { holes: middle ? [starPts] : [], tint: vary((i + k) % 2 ? tints.field[1] : tints.field[0], i, k) });
    if (middle) {
      const disc = circleOutline(sc[0], sc[1], sr * 0.34, 16);
      b.patch(starPts, y, mat, { holes: [disc], tint: tints.star[0] });
      b.patch(disc, y, mat, { tint: tints.star[1] });
    }
  }
  // the bands: along each inner line of z, then of x; their ends are pointed where a diamond sits
  for (let k = 1; k < nz; k++) for (let i = 0; i < nx; i++) {
    const zc = Z(k), xa = X(i), xb = X(i + 1), lo = i > 0, hi = i < nx - 1;
    const pts = lo ? [[xa + D, zc], [xa + D - hb, zc - hb]] : [[xa, zc - hb]];
    pts.push(...(hi ? [[xb - D + hb, zc - hb], [xb - D, zc], [xb - D + hb, zc + hb]] : [[xb, zc - hb], [xb, zc + hb]]));
    pts.push(lo ? [xa + D - hb, zc + hb] : [xa, zc + hb]);
    b.patch(pts, y, mat, { tint: tints.band });
  }
  for (let i = 1; i < nx; i++) for (let k = 0; k < nz; k++) {
    const xc = X(i), za = Z(k), zb = Z(k + 1), lo = k > 0, hi = k < nz - 1;
    const pts = lo ? [[xc, za + D], [xc + hb, za + D - hb]] : [[xc + hb, za]];
    pts.push(...(hi ? [[xc + hb, zb - D + hb], [xc, zb - D], [xc - hb, zb - D + hb]] : [[xc + hb, zb], [xc - hb, zb]]));
    pts.push(lo ? [xc - hb, za + D - hb] : [xc - hb, za]);
    b.patch(pts, y, mat, { tint: tints.band });
  }
  for (let i = 1; i < nx; i++) for (let k = 1; k < nz; k++) {
    const xc = X(i), zc = Z(k), d2 = D * 0.5;
    const outer = [[xc - D, zc], [xc, zc - D], [xc + D, zc], [xc, zc + D]], inner = [[xc - d2, zc], [xc, zc - d2], [xc + d2, zc], [xc, zc + d2]];
    b.patch(outer, y, mat, { holes: [inner], tint: tints.diamond[0] });
    b.patch(inner, y, mat, { tint: tints.diamond[1] });
  }
  return { nx, nz, cw, cd, field: [fx0, fz0, fx1, fz1] };
}

// A border band w wide laid round the outside of the rectangle (x0, z0)-(x1, z1), like b.ring,
// with a row of two-tone diamonds set into it about every `step` metres and a disc in each
// corner square: the kind of running border laid round a pool. Pieces fit edge to edge.
//   tints: { field, inlay: [outer, inner] };  wet: [inside, outside] as for b.ring
// Returns how many diamonds went along x and along z (one side each).
export function inlaidBand(b, x0, z0, x1, z1, w, y, { tints, step = 0.75, wet = null, mat = 'terrazzo' } = {}) {
  const R4 = (a, c, d, e) => [[a, c], [d, c], [d, e], [a, e]];
  // wetness falls off with the distance out from the rectangle (the pool's edge)
  const wf = wet ? (x, z) => { const d = Math.max(x0 - x, x - x1, z0 - z, z - z1, 0) / w; return wet[0] + (wet[1] - wet[0]) * Math.min(1, d); } : null;
  const along = (len) => Math.max(1, Math.round(len / step));
  const ea = w * 0.42, ec = w * 0.3;            // a diamond's half-diagonals: along the band, across it
  const side = (ax, az, bx, bz, n, horiz) => {
    // the strip from (ax, az) to (bx, bz), n diamonds evenly along its length
    const holes = [], dia = [];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, cx = horiz ? ax + (bx - ax) * t : (ax + bx) / 2, cz = horiz ? (az + bz) / 2 : az + (bz - az) * t;
      const ux = horiz ? ea : ec, uz = horiz ? ec : ea;
      const outer = [[cx - ux, cz], [cx, cz - uz], [cx + ux, cz], [cx, cz + uz]], inner = outer.map(([px, pz]) => [cx + (px - cx) * 0.45, cz + (pz - cz) * 0.45]);
      holes.push(outer); dia.push([outer, inner]);
    }
    b.patch(R4(ax, az, bx, bz), y, mat, { holes, tint: tints.field, wet: wf });
    for (const [outer, inner] of dia) { b.patch(outer, y, mat, { holes: [inner], tint: tints.inlay[0], wet: wf }); b.patch(inner, y, mat, { tint: tints.inlay[1], wet: wf }); }
  };
  const nx = along(x1 - x0), nz = along(z1 - z0);
  side(x0, z0 - w, x1, z0, nx, true); side(x0, z1, x1, z1 + w, nx, true);
  side(x0 - w, z0, x0, z1, nz, false); side(x1, z0, x1 + w, z1, nz, false);
  for (const [cx, cz] of [[x0 - w / 2, z0 - w / 2], [x1 + w / 2, z0 - w / 2], [x1 + w / 2, z1 + w / 2], [x0 - w / 2, z1 + w / 2]]) {
    const disc = circleOutline(cx, cz, w * 0.3, 16);
    b.patch(R4(cx - w / 2, cz - w / 2, cx + w / 2, cz + w / 2), y, mat, { holes: [disc], tint: tints.field, wet: wf });
    b.patch(disc, y, mat, { tint: tints.inlay[1], wet: wf });
  }
  return { nx, nz };
}

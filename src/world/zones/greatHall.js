// The Great Thermal Hall: the heart of the baths.
// A long nave under a glass barrel vault, a 26 m pool down the middle, arcades on both
// sides carrying a gallery, tall west windows that let the evening sun rake across the water.
//
// It was built about 1910 by people who were proud of their trade: marble columns on tiled
// pedestals with gilded leaf capitals, moulded arches and cornices, coffered ceilings under and
// over the galleries, terrazzo floors laid in fields and borders, glazed tiles in deep green,
// gold and ochre, brass railings bent into whiplash curves. Then it stood empty for decades:
// panes broke, rain came in, ivy and moss followed, plaster fell, the palms died in their pots.
//
// Coordinates: x runs west (-) to east (+), z runs north (-) to south (+), y is up.
// The hall's floor is at y = 0 and its center is at x = 0, z = 0.
import * as THREE from 'three';
import { ZoneBuilder } from '../kit/builder.js';
import { palm, lounger, bench, chandelier, poolLadder, fountain, closedDoor, openDoor, fallenFrond, rubble, ivy } from '../kit/props.js';
import { PROFILES, coffers, consoleBracket, rosetteBoss, wallFace, dado, tilePicture, tiledPanel, fanlight, terrazzoField, inlaidBand } from '../kit/ornament.js';
import { rng } from '../../util.js';

const BAYS = [-16.5, -11, -5.5, 0, 5.5, 11, 16.5];          // centers of the 7 arches (z)
const COLS = [-19.25, -13.75, -8.25, -2.75, 2.75, 8.25, 13.75, 19.25]; // columns between them

const W = 16, L = 22, NAVE = 9;            // half-width, half-length, half-width of the nave
const GAL = 5.0, TOP = 10.0;               // gallery floor height, top of the side walls
const POOL = { x0: -6, x1: 6, z0: -13, z1: 13 };
const dS = -1.2, dN = -2.4;                // pool depth: 1.2 m at the south end, 2.4 m at the north

// The two arcades. Ground floor: slim columns on pedestals of glazed tiles, low elliptical
// arches. Gallery: slimmer columns, taller arches up to the vault. (Arch width = the column
// spacing less the abacus, the square slab on top of each capital.)
const GC = { r: 0.34, h: 3.0, ped: 0.45, rise: 1.05 };
const UC = { r: 0.27, h: 2.9, rise: 1.2 };
const abacusHalf = (r) => r * 1.35;
// Archivolt: the moulded band round an arch on columns (a little slimmer than the kit's default).
const AV = PROFILES.archivolt.map(([a, c]) => [a * 0.8, c]);

// Terrazzo is one material; each field gets its own pigment (a tint that multiplies the
// texture). Kept between about 0.2 and 0.6 in reflectance, like real stone.
const TINT = {
  cream: [0.86, 0.8, 0.66], sand: [0.8, 0.7, 0.55], warm: [0.72, 0.6, 0.47], green: [0.28, 0.43, 0.33],
  rust: [0.72, 0.4, 0.27], ochre: [0.93, 0.64, 0.31],
};
// The hall's floor fields (see ornament.js terrazzoField): pale panels in two close tones,
// green bands between them, ochre-and-green diamonds where the bands cross, an ochre star.
const FLOOR = {
  margin: TINT.warm, frame: TINT.ochre, field: [TINT.cream, TINT.sand], band: TINT.green,
  diamond: [TINT.ochre, TINT.green], star: [TINT.ochre, TINT.rust],
};

const R4 = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

export function buildGreatHall(mats) {
  const b = new ZoneBuilder('greatHall', mats);
  const rnd = rng(1910);

  // ---------------------------------------------------------------- shared pieces
  // Tile pictures take turns: water lilies, irises, water lilies...
  let pic = 0;
  const picture = (F, s, y0, w = 1.5, h = 1.5) => tilePicture(F, s, y0, { w, h, which: (pic++) % 2 });
  // One bay of floor: a terrazzo field cut into panels, in an ochre frame on a darker margin.
  // Each bay is mixed a little differently (the seed comes from where it lies).
  const bayFloor = (xa, xb, za, zb, y, o = {}) => terrazzoField(b, xa, za, xb, zb, y, { tints: FLOOR, seed: Math.round(xa * 13 + za * 7 + y * 3), ...o });
  // An aisle floor (x0 < x1): one framed field per bay, a green band under each line of
  // columns. cut = [x0, z0, x1, z1]: a stairwell to leave open (it lies at the outer wall).
  const aisleFloor = (x0, x1, y, cut = null) => {
    const edges = [-L, ...COLS.flatMap((c) => [c - 0.15, c + 0.15]), L];
    for (let i = 0; i < edges.length; i += 2) {
      const za = edges[i], zb = edges[i + 1];
      if (cut && zb > cut[1] && za < cut[3]) {
        if (x0 < cut[0]) bayFloor(x0, cut[0], za, zb, y); else bayFloor(cut[2], x1, za, zb, y);
        if (za < cut[1]) b.rect(cut[0], za, cut[2], cut[1], y, 'terrazzo', { tint: TINT.warm });
        if (zb > cut[3]) b.rect(cut[0], cut[3], cut[2], zb, y, 'terrazzo', { tint: TINT.warm });
      } else bayFloor(x0, x1, za, zb, y);
    }
    for (const c of COLS) {
      if (cut && c > cut[1] && c < cut[3]) { if (x0 < cut[0]) b.rect(x0, c - 0.15, cut[0], c + 0.15, y, 'terrazzo', { tint: TINT.green }); else b.rect(cut[2], c - 0.15, x1, c + 0.15, y, 'terrazzo', { tint: TINT.green }); }
      else b.rect(x0, c - 0.15, x1, c + 0.15, y, 'terrazzo', { tint: TINT.green });
    }
  };
  // A picture laid flat in the floor (the entrance carpet): corners south-west, south-east,
  // north-east, north-west; the picture's top points north, the way you walk in.
  const floorPicture = (x0, z0, x1, z1, y, mat, [u0, v0, u1, v1]) => {
    const P = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]], U = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    const pos = [], nor = [], uv = [];
    for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(P[i][0], y, P[i][1]); nor.push(0, 1, 0); uv.push(U[i][0], U[i][1]); }
    b.addArrays(new Float32Array(pos), new Float32Array(nor), mat, new Float32Array(uv), [1, 1], true);
  };
  const floorDecal = (x, z, y, w, h, cell, rot = rnd() * 6.28) => b.decal([x, y, z], [0, 1, 0], w, h, cell, { rot });

  // ---------------------------------------------------------------- floor
  // Solid for walking: the slab round the pool. Seen only from above, where it is laid with
  // terrazzo in bands round the pool: a mosaic wave; a band of pale terrazzo that splashing keeps
  // wet (darker and glossy, see materials.js), soaked for its first half metre and drying over
  // the next; a running border of diamonds; thin green and cream lines; then the arcade strip
  // and the aisle fields.
  b.solid(-W - 0.6, -0.5, -L - 0.6, W + 0.6, 0, POOL.z0); b.solid(-W - 0.6, -0.5, POOL.z1, W + 0.6, 0, L + 0.6);
  b.solid(-W - 0.6, -0.5, POOL.z0, POOL.x0, 0, POOL.z1); b.solid(POOL.x1, -0.5, POOL.z0, W + 0.6, 0, POOL.z1);
  const cop = 0.34;
  b.ring(POOL.x0 - cop, POOL.z0 - cop, POOL.x1 + cop, POOL.z1 + cop, 0.5, 0, 'waveBand', { along: true, alongScale: 0.75, wet: [1, 1] });
  let ix = POOL.x1 + cop + 0.5, iz = POOL.z1 + cop + 0.5;
  b.ring(-ix, -iz, ix, iz, 0.55, 0, 'terrazzo', { tint: TINT.cream, wet: [1, 0.92] }); ix += 0.55; iz += 0.55;
  inlaidBand(b, -ix, -iz, ix, iz, 0.56, 0, { tints: { field: TINT.warm, inlay: [TINT.green, TINT.ochre] }, step: 0.8, wet: [0.92, 0] }); ix += 0.56; iz += 0.56;
  b.ring(-ix, -iz, ix, iz, 0.2, 0, 'terrazzo', { tint: TINT.green }); ix += 0.2; iz += 0.2;
  b.ring(-ix, -iz, ix, iz, 0.2, 0, 'terrazzo', { tint: TINT.cream }); ix += 0.2; iz += 0.2;   // now 8.35, 15.35
  const AX = NAVE + 0.65;          // where the aisle floors begin; the arcade strip lies between
  // Inside the entrance: a mosaic carpet (the inlay sheet's top right) in a green border, and a
  // panelled field on each side of it, all on a warm margin.
  const C = { x0: -2.2, z0: 16.3, x1: 2.2, z1: 20.7 }, cb = 0.12, m = 0.45;
  b.patch(R4(-ix, iz, ix, L), 0, 'terrazzo', { holes: [R4(-ix + m, iz + m, ix - m, L - m)], tint: TINT.warm });
  for (const sx of [-1, 1]) {
    const xa = sx > 0 ? C.x1 + cb : -ix + m, xb = sx > 0 ? ix - m : C.x0 - cb;
    bayFloor(xa, xb, iz + m, L - m, 0, { margin: 0.12, panel: 1.15 });
  }
  b.rect(C.x0 - cb, iz + m, C.x1 + cb, C.z0 - cb, 0, 'terrazzo', { tint: TINT.warm });
  b.rect(C.x0 - cb, C.z1 + cb, C.x1 + cb, L - m, 0, 'terrazzo', { tint: TINT.warm });
  b.ring(C.x0, C.z0, C.x1, C.z1, cb, 0, 'terrazzo', { tint: TINT.green });
  floorPicture(C.x0, C.z0, C.x1, C.z1, 0, 'inlay', [0.504, 0.504, 0.996, 0.996]);
  b.rect(-ix, -L, ix, -iz, 0, 'terrazzo', { tint: TINT.cream });                 // north end (mostly under the dais)
  for (const sx of [-1, 1]) {
    b.rect(sx * ix, -L, sx * AX, L, 0, 'terrazzo', { tint: TINT.rust });         // the strip the columns stand on
    aisleFloor(sx > 0 ? AX : -W, sx > 0 ? W : -AX, 0);
  }
  // thresholds under the doors and the shutters (you see the floor through the wall there)
  for (const c of [-11, 11]) b.box(-W - 0.31, 0, c - 1.1, -W, 0.015, c + 1.1, 'marble', { collide: false, bevel: 0.005 });
  for (const c of [-5.5, 5.5]) b.box(W, 0, c - 1.8, W + 0.22, 0.015, c + 1.8, 'marble', { collide: false, bevel: 0.005 });
  b.box(-1.5, 0, L, 1.5, 0.015, L + 0.31, 'marble', { collide: false, bevel: 0.005 });
  b.box(-1.5, 0, -L - 0.31, 1.5, 0.45, -L, 'stone', { collide: false, bevel: 0.01 });

  // ---------------------------------------------------------------- the pool
  // Shell: tiled walls (their tops just under the coping) and a floor that slopes from 1.2 m
  // deep (south) to 2.4 m (north).
  const shell = (x0, z0, x1, z1) => b.box(x0, dN - 0.4, z0, x1, -0.01, z1, 'tileTeal', { bevel: 0 });
  shell(POOL.x0 - 0.4, POOL.z0 - 0.4, POOL.x0, POOL.z1 + 0.4); shell(POOL.x1, POOL.z0 - 0.4, POOL.x1 + 0.4, POOL.z1 + 0.4);
  shell(POOL.x0, POOL.z0 - 0.4, POOL.x1, POOL.z0); shell(POOL.x0, POOL.z1, POOL.x1, POOL.z1 + 0.4);
  const poolY = (x, z) => dN + ((z - POOL.z0) / (POOL.z1 - POOL.z0)) * (dS - dN);
  {
    const g = new THREE.BufferGeometry();
    const x0 = POOL.x0, x1 = POOL.x1, z0 = POOL.z0, z1 = POOL.z1;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([x0, dN, z0, x0, dS, z1, x1, dS, z1, x0, dN, z0, x1, dS, z1, x1, dN, z0]), 3));
    g.computeVertexNormals();
    b.add(g, 'tileTeal');
  }
  // On the pool floor: a wave border along the walls, and in the middle a mosaic medallion
  // (the inlay sheet's top left) of water lilies round a sun.
  b.ring(POOL.x0 + 0.55, POOL.z0 + 0.55, POOL.x1 - 0.55, POOL.z1 - 0.55, 0.45, (x, z) => poolY(x, z) + 0.004, 'waveBand', { along: true, alongScale: 0.75, proxy: false });
  {
    const g = new THREE.CircleGeometry(2.1, 40), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.004 + uv.getX(i) * 0.492, 0.504 + uv.getY(i) * 0.492);
    g.rotateX(-Math.PI / 2 - Math.atan2(dS - dN, POOL.z1 - POOL.z0)).translate(0, poolY(0, 0) + 0.006, 0);
    b.add(g, 'inlay', { uv: 'keep', collide: false, proxy: false, shadow: false });
  }
  // a mosaic band at the waterline
  b.box(POOL.x0 - 0.02, -0.5, POOL.z0, POOL.x0 + 0.02, -0.08, POOL.z1, 'mosaic', { collide: false, bevel: 0 });
  b.box(POOL.x1 - 0.02, -0.5, POOL.z0, POOL.x1 + 0.02, -0.08, POOL.z1, 'mosaic', { collide: false, bevel: 0 });
  b.box(POOL.x0, -0.5, POOL.z0 - 0.02, POOL.x1, -0.08, POOL.z0 + 0.02, 'mosaic', { collide: false, bevel: 0 });
  b.box(POOL.x0, -0.5, POOL.z1 - 0.02, POOL.x1, -0.08, POOL.z1 + 0.02, 'mosaic', { collide: false, bevel: 0 });
  // coping: the raised marble rim round the pool, its edge rounded by a century of hands
  const coping = (x0, z0, x1, z1) => b.box(x0, -0.02, z0, x1, 0.05, z1, 'marble', { bevel: 0.022 });
  coping(POOL.x0 - cop, POOL.z0 - cop, POOL.x0 + 0.04, POOL.z1 + cop); coping(POOL.x1 - 0.04, POOL.z0 - cop, POOL.x1 + cop, POOL.z1 + cop);
  coping(POOL.x0 + 0.04, POOL.z0 - cop, POOL.x1 - 0.04, POOL.z0 + 0.04); coping(POOL.x0 + 0.04, POOL.z1 - 0.04, POOL.x1 - 0.04, POOL.z1 + cop);
  // steps into the shallow end
  for (let i = 0; i < 4; i++) b.box(-2.2, dS, POOL.z1 - 0.34 * (i + 1), 2.2, -0.24 * (i + 1), POOL.z1 - 0.34 * i, 'tileTeal', { bevel: 0.01 });
  poolLadder(b, POOL.x0, -7, 0, -1); poolLadder(b, POOL.x1, -7, 0, 1); poolLadder(b, POOL.x0, 5, 0, -1); poolLadder(b, POOL.x1, 5, 0, 1);
  // Left half full for years: green and cloudy (murk), a few dead leaves drifting on it. The
  // spring still seeps in under the north end, which keeps the water turning very slowly round
  // the pool (swirl, m/s): what floats on it goes round in a slow circle over a quarter of an hour.
  b.water({ id: 'greatPool', x0: POOL.x0, z0: POOL.z0, x1: POOL.x1, z1: POOL.z1, floorY: dN, level: -0.6, fullLevel: -0.13, emptyLevel: dN - 0.1, caustics: 1,
    slope: { axis: 'z', y0: dN, y1: dS }, murk: 0.55, leaves: 30, swirl: 0.025 });

  // ---------------------------------------------------------------- outer walls
  // Upper windows: round-headed, framed, on projecting sills (things lie on two of them).
  const upper = (c) => ({ c, w: 3.0, sill: 5.9, h: 1.9, rise: 1.5, arch: true, fill: 'window' });
  // west: gallery windows face the evening sun; two doors lead to the steam rooms
  b.wallZ({ x: -W - 0.3, z0: -L - 0.6, z1: L + 0.6, y0: 0, y1: TOP + 0.4, t: 0.6, mat: 'plaster',
    openings: [...BAYS.map(upper), { c: -11, w: 2.2, h: 2.5, arch: true }, { c: 11, w: 2.2, h: 2.5, arch: true }], glassOpts: { nx: 2, ny: 2 }, trim: { faces: [1] } });
  closedDoor(b, 'z', -W - 0.3, -11, 2.2, 2.5, 0); closedDoor(b, 'z', -W - 0.3, 11, 2.2, 2.5, 0);
  // east: the same windows, and two wide shuttered arches toward the wave hall
  b.wallZ({ x: W + 0.3, z0: -L - 0.6, z1: L + 0.6, y0: 0, y1: TOP + 0.4, t: 0.6, mat: 'plaster',
    openings: [...BAYS.map(upper), { c: -5.5, w: 3.6, h: 2.2, arch: true, rise: 1.5 }, { c: 5.5, w: 3.6, h: 2.2, arch: true, rise: 1.5 }], glassOpts: { nx: 2, ny: 2 }, trim: { faces: [-1] } });
  for (const c of [-5.5, 5.5]) {            // iron roll shutters, pulled down; a fanlight above
    b.box(W + 0.22, 0, c - 1.8, W + 0.3, 2.2, c + 1.8, 'iron', { bevel: 0 });
    for (let i = 0; i < 11; i++) b.box(W + 0.19, 0.05 + i * 0.2, c - 1.8, W + 0.22, 0.15 + i * 0.2, c + 1.8, 'iron', { collide: false, bevel: 0 });
    b.box(W + 0.12, 2.1, c - 1.8, W + 0.3, 2.32, c + 1.8, 'iron', { collide: false, bevel: 0.02 });
    fanlight(b, 'z', W + 0.3, c, 2.2, 1.8, 1.5);
  }
  // south: entrance door, and above it the great stained window (its picture faces the room)
  b.wallX({ z: L + 0.3, x0: -W - 0.6, x1: W + 0.6, y0: 0, y1: 14.9, t: 0.6, mat: 'plaster', trim: { faces: [-1] },
    openings: [{ c: 0, w: 3.0, h: 2.7, arch: true }, { c: 0, w: 8.6, sill: 6.0, h: 3.0, arch: true, fill: 'stained', style: 1, inside: -1, trim: { profile: PROFILES.archivolt } }] });
  // north: the grand door to the concert hall, and a second stained window
  b.wallX({ z: -L - 0.3, x0: -W - 0.6, x1: W + 0.6, y0: 0, y1: 14.9, t: 0.6, mat: 'plaster', trim: { faces: [1] },
    openings: [{ c: 0, w: 3.0, h: 2.6, arch: true }, { c: 0, w: 6.4, sill: 7.2, h: 2.2, arch: true, fill: 'stained', style: 2, inside: 1, trim: { profile: PROFILES.archivolt } }] });
  // (the north door onto the town square is a real door on hinges: greatHall.northDoor, in
  // town.play.js; only the fixed board in the arch above it is built here)
  { const g = new THREE.CircleGeometry(1.5, 20, 0, Math.PI); for (const r of [0, Math.PI]) b.shape(g, 'wood', { pos: [0, 2.6, -L - 0.3], rot: [0, r, 0] }); b.solid(-1.5, 2.6, -L - 0.35, 1.5, 4.1, -L - 0.25); }
  // the south door (greatHall.southDoor) to the baths entrance hall stands open: the way you came in

  openDoor(b, 'x', L + 0.3, 0, 3.0, 2.7, 0, { mat: 'wood', swing: -1, depth: -0.3 });


  // ---------------------------------------------------------------- arcades and galleries
  const ga = abacusHalf(GC.r), ua = abacusHalf(UC.r);
  // the arches at the ends, between the last column and a pilaster on the end wall
  const endArch = (aw, rise) => [-1, 1].map((e) => { const s0 = COLS[7] + aw, s1 = L - 0.12; return { c: e * (s0 + s1) / 2, w: s1 - s0, h: 0.02, arch: true, rise }; });
  for (const sx of [-1, 1]) {
    const x = sx * NAVE;
    // ground floor: columns on tiled pedestals, elliptical arches with moulded archivolts
    for (const z of COLS) b.column(x, z, 0, GC.h, { r: GC.r, pedestal: GC.ped });
    b.wallZ({ x, z0: -L, z1: L, y0: GC.h, y1: GAL - 0.4, t: 0.8, mat: 'plaster', trim: { faces: [-1, 1], profile: AV },
      openings: [...BAYS.map((c) => ({ c, w: 5.5 - 2 * ga, h: 0.02, arch: true, rise: GC.rise })), ...endArch(ga, 0.75)] });
    // gallery level: slimmer columns and a second row of arches up to the vault
    for (const z of COLS) b.column(x, z, GAL, UC.h, { r: UC.r });
    b.wallZ({ x, z0: -L, z1: L, y0: GAL + UC.h, y1: TOP, t: 0.7, mat: 'plaster', trim: { faces: [-1, 1], profile: AV },
      openings: [...BAYS.map((c) => ({ c, w: 5.5 - 2 * ua, h: 0.02, arch: true, rise: UC.rise })), ...endArch(ua, 0.9)] });
    const GN = wallFace(b, 'z', sx * (NAVE - 0.4), -sx);    // ground arcade, the face toward the nave
    const GA = wallFace(b, 'z', sx * (NAVE + 0.4), sx);     //   and toward the aisle
    const UN = wallFace(b, 'z', sx * (NAVE - 0.35), -sx);   // gallery arcade, toward the nave
    const UA = wallFace(b, 'z', sx * (NAVE + 0.35), sx);
    // a frieze of relief tiles and a cornice with dentils carry the gallery's edge; a cornice on
    // brackets crowns the gallery arcade where the vault springs
    GN.quad(-L, 4.3, L, GAL - 0.4, 0.012, 'eosin');
    GN.moulding(PROFILES.cornice, -L, L, GAL - 0.4, 'stone', { dentils: {} });
    UN.moulding(PROFILES.cornice, -L, L, TOP - 0.37, 'stone', { dentils: {} });
    b.solid(sx * (NAVE - 0.65), TOP - 0.25, -L, sx * (NAVE - 0.35), TOP, L);   // a ledge you can stand on, if you can get up there
    const bracket = b.cached('vaultBracket', () => consoleBracket(0.28, 0.42, 0.16));
    for (const z of COLS) {
      // glazed roundels in the spandrels between the arches, on both faces
      GN.roundel(z, 3.75, 0.26); GA.roundel(z, 3.75, 0.26);
      UN.roundel(z, 8.6, 0.24); UA.roundel(z, 8.6, 0.24);
      b.inst(bracket, 'stone', new THREE.Matrix4().makeRotationY(-sx * Math.PI / 2).setPosition(sx * (NAVE - 0.35), TOP - 0.37, z), { shadow: false });
    }
    // gallery floor slab with the stairwell cut out; the roof above the gallery
    const hole = [sx > 0 ? W - 2.2 : -W, 12.0, sx > 0 ? W : -W + 2.2, 20.6];
    b.slab(sx > 0 ? NAVE - 0.4 : -W - 0.3, -L, sx > 0 ? W + 0.3 : -NAVE + 0.4, L, GAL, 0.4, { hole });
    aisleFloor(sx > 0 ? NAVE - 0.4 : -W, sx > 0 ? W : -NAVE + 0.4, GAL, hole);
    b.box(Math.min(x, sx * (W + 0.3)), TOP, -L - 0.3, Math.max(x, sx * (W + 0.3)), TOP + 0.4, L + 0.3, 'plaster', { bevel: 0 });
    // coffered ceilings: under the gallery (painted panels, gilt bosses, the lamps hang from the
    // middle coffer of each bay) and over it, in bigger squares
    const inX = sx * (NAVE + 0.4), outX = sx * W, lo = Math.min(inX, outX), hi = Math.max(inX, outX);
    const besideStair = sx > 0 ? [lo, W - 2.2] : [-W + 2.2, hi], overStair = sx > 0 ? [W - 2.2, W] : [-W, -W + 2.2];
    const bays = [[-L, COLS[0]], ...COLS.slice(0, -1).map((c, i) => [c, COLS[i + 1]]), [COLS[7], L]];
    for (const [za, zb] of bays) {
      const nz = zb - za > 4 ? 3 : 1;
      if (zb <= 8.3) coffers(b, { x0: lo, x1: hi, z0: za, z1: zb, y: GAL - 0.4, nx: 3, nz });
      else coffers(b, { x0: besideStair[0], x1: besideStair[1], z0: za, z1: zb, y: GAL - 0.4, nx: 2, nz });
      const ulo = Math.min(sx * (NAVE + 0.35), outX), uhi = Math.max(sx * (NAVE + 0.35), outX);
      coffers(b, { x0: ulo, x1: uhi, z0: za, z1: zb, y: TOP, nx: 2, nz: nz > 1 ? 2 : 1, depth: 0.2, beam: 0.2 });
    }
    coffers(b, { x0: overStair[0], x1: overStair[1], z0: 8.25, z1: 12, y: GAL - 0.4, nx: 1, nz: 2 });
    coffers(b, { x0: overStair[0], x1: overStair[1], z0: 20.6, z1: L, y: GAL - 0.4, nx: 1, nz: 1 });
    // Staircase from the south end of the aisle up to the gallery. Its bottom step curls out
    // round the foot of the rail (a curtail step); the rail starts there at a big newel post and
    // runs all the way up the open side, as on any grand stair.
    const nw = b.stairs({ x: sx * (W - 1.1), y: 0, z: 20.5, dir: '-z', steps: 29, rise: GAL / 29, run: 0.29, w: 2.1, mat: 'marble', curtail: -sx });
    b.rail([nw, [sx * (W - 2.13), GAL - 0.31, 12.6]], 0, { h: 0.95, newel: true });
    {
      // Its open side, panelled the way a joiner would: a sloping stone string over the step
      // ends; below it the hall's dado of tiles (cut off by the slope); above the dado, raking
      // panels of cream tiles in green borders, the stone between them left as stiles, holding a
      // tile picture and a roundel. Its back (under the gallery) gets the dado and a picture too.
      const rise = GAL / 29, k = rise / 0.29, top = 20.5 - 29 * 0.29, yb = (z) => k * (20.5 - z) - 0.25;
      const zAt = (y) => 20.5 - (y + 0.25) / k;
      const S = wallFace(b, 'z', sx * (W - 2.15), -sx);
      S.poly([[20.52, 0], [20.52, rise + 0.05], [top, GAL + 0.22], [top, yb(top)], [zAt(0), 0]], 0.02, 'stone');
      const up = S.n, lineP = (z, y, d = 0.02) => S.P(z, y, d);
      b.sweep([[0.06, 0], [0.04, 0.025], [0, 0.032], [-0.04, 0.025], [-0.06, 0]], [lineP(20.52, rise + 0.05), lineP(top, GAL + 0.22)], 'stone', { up });
      b.sweep([[0.05, 0], [0.03, 0.02], [0, 0.026], [-0.03, 0.02], [-0.05, 0]], [lineP(zAt(0) + 0.02, 0), lineP(top, yb(top))], 'stone', { up });
      // a bead along the middle of the string, so it reads as a moulded stone and not a plank
      b.sweep([[0.018, 0], [0.012, 0.012], [0, 0.017], [-0.012, 0.012], [-0.018, 0]], [lineP(20.3, yb(20.3) + 0.24), lineP(top + 0.05, yb(top + 0.05) + 0.24)], 'stone', { up, shadow: false });
      S.poly([[zAt(0), 0], [zAt(1.2), 1.2], [top, 1.2], [top, 0]], 0.012, 'tileGreen');
      S.poly([[zAt(1.2), 1.2], [zAt(1.5), 1.5], [top, 1.5], [top, 1.2]], 0.012, 'eosin');
      S.moulding(PROFILES.string, top, zAt(1.5), 1.5, 'stone');
      S.moulding(PROFILES.skirting, top, zAt(0), 0, 'stone');
      // the raking panels: between za and zb along the stair, from y0 up to a line `off` below
      // the string (where that line comes down to y0 the panel ends in a point)
      S.poly([[top, 1.5], [zAt(1.5), 1.5], [top, yb(top)]], 0.003, 'stone');
      const shape = (za, zb, y0, off) => {
        const e = Math.min(zb, 20.5 - (y0 + off + 0.25) / k), pts = [[za, y0], [e, y0]];
        if (e >= zb - 1e-6) pts.push([zb, yb(zb) - off]);
        pts.push([za, yb(za) - off]);
        return pts;
      };
      const bw = 0.12, slant = Math.hypot(1, k);
      for (const [za, zb] of [[top + 0.12, 14.15], [14.35, 19]]) {
        const outer = shape(za, zb, 1.62, 0.12), inner = shape(za + bw, zb - bw, 1.62 + bw, 0.12 + bw * slant);
        S.poly(outer, 0.007, 'tileGreen', { holes: [inner] });
        S.poly(inner, 0.007, 'tileCream');
        S.outline(PROFILES.string, outer, 'stone', { d: 0.007, shadow: false });
      }
      picture(S, 13.18, 1.95, 1.2, 1.2);
      S.roundel(15.0, 2.2, 0.3);
      const B = wallFace(b, 'x', top - 0.02, -1);
      dado(B, sx > 0 ? W - 2.15 : -W, sx > 0 ? W : -W + 2.15);
      picture(B, sx * (W - 1.1), 1.95, 1.2, 1.4);
    }
    b.rail([[hole[sx > 0 ? 0 : 2], 20.6], [hole[sx > 0 ? 0 : 2], 12.0]], GAL, { h: 1.0 });
    b.rail([[hole[0], 20.6], [hole[2], 20.6]], GAL, { h: 1.0 });
    // railing along the gallery edge, between the columns
    for (let i = 0; i < COLS.length - 1; i++) b.rail([[x - sx * 0.05, COLS[i] + 0.45], [x - sx * 0.05, COLS[i + 1] - 0.45]], GAL, { h: 1.05 });
    b.rail([[x - sx * 0.05, -L], [x - sx * 0.05, COLS[0] - 0.45]], GAL, { h: 1.05 });
    b.rail([[x - sx * 0.05, COLS[7] + 0.45], [x - sx * 0.05, L]], GAL, { h: 1.05 });
    // lamps hanging under the gallery, free on their cords: a knock or a gust sets them swinging
    BAYS.forEach((z, i) => b.lamp(sx * 12.7, GAL - 0.5, z, { drop: 0.75, swing: { id: `galleryLamp${sx < 0 ? 'W' : 'E'}${i}` } }));

    // ---- the outer wall's inside face: tiles, pilasters, tile pictures, wall lamps
    const F = wallFace(b, 'z', sx * W, -sx);
    const openGaps = sx < 0 ? [-11, 11].map((c) => [c - 1.36, c + 1.36]) : [-5.5, 5.5].map((c) => [c - 2.06, c + 2.06]);
    dado(F, -L, L, { gaps: openGaps });
    dado(F, -L, L, { y: GAL, top: 0.3 });
    const inStair = (z) => z > 11.9 && z < 20.7;
    for (const z of COLS) {
      if (!inStair(z)) F.pilaster(z, 0, GAL - 0.56, { w: 0.6, d: 0.1 });
      F.pilaster(z, GAL, TOP - 0.2, { w: 0.55, d: 0.1 });
      F.sconce(z, 7.3, 0.1);
      F.decal(z, 7.95, 0.55, 0.8, [2, 1], { d: 0.1 });                 // soot from a century of lamps
    }
    for (const c of BAYS) {
      const door = sx < 0 ? Math.abs(Math.abs(c) - 11) < 0.1 : Math.abs(Math.abs(c) - 5.5) < 0.1;
      if (!door && !inStair(c)) picture(F, c, 1.95);
      // rain from the leaking sills ran down the wall
      if (rnd() < 0.6) F.decal(c + (rnd() - 0.5) * 1.2, 5.25, 1.1, 1.2, [0, 1], { d: 0.014 });
    }
    // rising damp at the foot of the wall, worst at the north end
    for (const z of [-20.4, -14.5, -3.6, 7.0]) F.decal(z + (rnd() - 0.5) * 1.5, 0.75, 2.4, 1.5, [1, 1], { d: 0.014 });
  }
  // the gallery bridge across the north end: a slab on the end wall, coffered underneath,
  // its front a cornice like the galleries'
  b.slab(-NAVE + 0.4, -L, NAVE - 0.4, -L + 3.2, GAL, 0.4);
  bayFloor(-NAVE + 0.4, NAVE - 0.4, -L, -L + 3.2, GAL);
  coffers(b, { x0: -NAVE + 0.4, x1: NAVE - 0.4, z0: -L, z1: -L + 3.2, y: GAL - 0.4, nx: 6, nz: 1 });
  const BF = wallFace(b, 'x', -L + 3.2, 1);
  BF.quad(-NAVE + 0.4, 4.3, NAVE - 0.4, GAL - 0.4, 0.012, 'eosin');
  BF.moulding(PROFILES.cornice, -NAVE + 0.4, NAVE - 0.4, GAL - 0.4, 'stone', { dentils: {} });
  b.rail([[-NAVE, -L + 3.2], [NAVE, -L + 3.2]], GAL, { h: 1.05 });
  // two ledges on the south wall with a gap to jump, carried on stone brackets
  b.box(-NAVE, GAL - 0.3, L - 1.25, -1.6, GAL, L, 'marble', { bevel: 0.02 });
  b.box(1.6, GAL - 0.3, L - 1.25, NAVE, GAL, L, 'marble', { bevel: 0.02 });
  {
    const big = b.cached('ledgeBracket', () => consoleBracket(0.95, 0.55, 0.18));
    for (const x of [-8.1, -5.7, -3.3, -2.0, 2.0, 3.3, 5.7, 8.1]) b.inst(big, 'stone', new THREE.Matrix4().makeRotationY(Math.PI).setPosition(x, GAL - 0.3, L), { shadow: true });
  }

  // ---------------------------------------------------------------- end walls
  for (const [zf, f] of [[L, -1], [-L, 1]]) {
    const F = wallFace(b, 'x', zf, f), north = f > 0;
    const door = [[-1.76, 1.76]];
    if (north) { dado(F, -W, -8.5); dado(F, -8.5, 8.5, { y: 0.45, gaps: door }); dado(F, 8.5, W); }
    else dado(F, -W, W, { gaps: door });
    dado(F, -W, W, { y: GAL, top: 0.3 });
    if (north) {
      // Under the bridge, beside the hot basin, the wall is tiled rather than plastered (steam
      // ruins paint): tiled panels between stone pilasters, and over them a frieze of relief
      // tiles on a stone string, broken by the door's arch.
      for (const [a, c] of [[-8.6, -1.9], [1.9, 8.6]]) {
        F.moulding(PROFILES.string, a, c, 3.98, 'stone');
        F.quad(a, 4.05, c, 4.44, 0.012, 'eosin');
      }
      for (const sx of [-1, 1]) {
        for (const s of [2.3, 7.7]) F.pilaster(sx * s, 0.45, 3.98, { w: 0.5, d: 0.1, flutes: 2, capH: 0.28, baseH: 0.22 });
        tiledPanel(F, sx > 0 ? 2.65 : -7.35, 2.12, sx > 0 ? 7.35 : -2.65, 3.9);
        tiledPanel(F, sx > 0 ? 8.04 : -8.52, 2.12, sx > 0 ? 8.52 : -8.04, 3.9, { bw: 0.1 });
      }
    }
    // pilasters at the ends of the arcades, carrying the last arches
    for (const sx of [-1, 1]) {
      F.pilaster(sx * NAVE, 0, GC.h, { w: 0.8, d: 0.12 });
      F.pilaster(sx * NAVE, GAL, GAL + UC.h, { w: 0.7, d: 0.12 });
      if (north) picture(F, sx * 5.0, 2.4, 1.2, 1.2);                             // beside the door, in its panel
      else picture(F, sx * 5.0, 1.95);
      picture(F, sx * 12.7, 1.95);                                                // in the aisles
      picture(F, sx * 12.7, 6.3);                                                 // at the end of the galleries
      F.pilaster(sx * (north ? 6.0 : 6.6), GAL, TOP - 0.37, { w: 0.55, d: 0.1 });  // beside the stained window
      const wx = north ? 3.55 : 4.65;
      F.moulding(PROFILES.cornice, sx > 0 ? wx : -NAVE + 0.35, sx > 0 ? NAVE - 0.35 : -wx, TOP - 0.37, 'stone', { dentils: {} });
      F.roundel(sx * (north ? 6.3 : 6.7), 11.0, 0.42);                             // in the lunette under the vault
      F.decal(sx * (1.6 + rnd() * 1.6), north ? 6.6 : 5.4, 1.2, 1.3, [0, 1], { d: 0.014 });      // below the stained window
      F.decal(sx * (10 + rnd() * 4), 0.75, 2.6, 1.5, [1, 1], { d: 0.014 });                      // rising damp
    }
  }

  // ---------------------------------------------------------------- glass barrel vault
  // The vault is a slice of a circle: it starts at the wall tops and rises 4 m in the middle.
  // Ribs are riveted I-beams, purlins run along the hall, gilt bosses hide the joints.
  const R = (NAVE * NAVE + 16) / 8, cy = TOP + 4 - R, half = Math.asin(NAVE / R);
  const arc = (r, z, n = 24) => { const out = []; for (let i = 0; i <= n; i++) { const a = -half + (2 * half * i) / n; out.push(new THREE.Vector3(Math.sin(a) * r, cy + Math.cos(a) * r, z)); } return out; };
  const IBEAM = [[-0.3, -0.08], [-0.26, -0.08], [-0.26, -0.016], [-0.04, -0.016], [-0.04, -0.06], [0, -0.06], [0, 0.06], [-0.04, 0.06], [-0.04, 0.016], [-0.26, 0.016], [-0.26, 0.08], [-0.3, 0.08], [-0.3, -0.08]];
  const purlins = [-3, -2, -1, 0, 1, 2, 3].map((i) => (i / 3.5) * half);
  const boss = b.cached('vaultBoss', () => rosetteBoss(0.17));
  for (const z of [-L, ...COLS, L]) {
    b.sweep(IBEAM, arc(R, z), 'iron', { up: new THREE.Vector3(0, 0, 1) });
    if (Math.abs(z) < L) for (const a of purlins) b.inst(boss, 'gilt', new THREE.Matrix4().makeRotationZ(-a).setPosition(Math.sin(a) * (R - 0.3), cy + Math.cos(a) * (R - 0.3), z), { shadow: false });
  }
  for (const a of purlins) b.box(Math.sin(a) * R - 0.06, cy + Math.cos(a) * R - 0.14, -L, Math.sin(a) * R + 0.06, cy + Math.cos(a) * R, L, 'iron', { collide: false, bevel: 0 });
  for (let z = -L + 1.375; z < L; z += 1.375) {   // thin glazing bars
    const s = new THREE.Shape();
    s.absarc(0, 0, R + 0.03, Math.PI / 2 - half, Math.PI / 2 + half, false);
    s.absarc(0, 0, R - 0.03, Math.PI / 2 + half, Math.PI / 2 - half, true);
    b.shape(new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false, curveSegments: 16 }), 'iron', { pos: [0, cy, z - 0.02], proxy: false });
  }
  // The panes. About a third were painted over long ago: they come in clusters (a dice roll
  // smoothed by noise), mostly on the sunny west slope, so the evening sun falls in patches.
  // Nine are broken: rain and leaves come in there, ivy hangs down, puddles lie below.
  const edges = [-half, ...purlins, half];
  const PANE = 1.375, segs = Math.round((L * 2) / PANE);
  const R3 = (i, j) => { let h = Math.imul(i * 374761393 + j * 668265263, 1274126177) >>> 0; h = Math.imul(h ^ (h >>> 13), 1103515245) >>> 0; return (h & 0xffff) / 65536; };
  const broken = new Set(['0,5', '1,9', '1,22', '7,14', '6,18', '6,26', '3,28', '2,12', '5,7']);
  {
    const pos = [], nor = [], uv = [];
    // (ou, ov: where in the grime picture this pane starts, see below)
    let ou = 0, ov = 0;
    const vtx = (a, z) => { pos.push(Math.sin(a) * R, cy + Math.cos(a) * R, z); nor.push(Math.sin(a), Math.cos(a), 0); uv.push(a * R + ou, z + ov); };
    const quad = (a0, a1, z0, z1) => { vtx(a0, z0); vtx(a1, z0); vtx(a1, z1); vtx(a0, z0); vtx(a1, z1); vtx(a0, z1); };
    const tri = (p, q, r) => { vtx(...p); vtx(...q); vtx(...r); };
    for (let s = 0; s < edges.length - 1; s++) {
      const west = (edges[s] + edges[s + 1]) / 2 < 0 ? 1 : 0;   // sin(angle) < 0 means x < 0 (west)
      for (let k = 0; k < segs; k++) {
        const z0 = -L + k * PANE, th0 = edges[s], th1 = edges[s + 1];
        // Every pane shows its own part of the grime picture (moved by a dice roll), so the
        // blotches of moss and soot do not line up pane after pane down the hall.
        ou = R3(s + 51, k + 3) * 3; ov = R3(s + 57, k + 13) * 3;
        if (broken.has(s + ',' + k)) {
          // a few shards still stuck in the frame
          const da = th1 - th0;
          tri([th0, z0], [th0 + da * 0.4, z0], [th0, z0 + 0.55]);
          tri([th1, z0 + PANE], [th1 - da * 0.25, z0 + PANE], [th1, z0 + PANE - 0.8]);
          continue;
        }
        const cluster = 0.5 * (R3(s >> 1, k >> 2) + R3(s, k >> 1));
        if (cluster * 0.75 + R3(s + 11, k) * 0.25 >= 0.66 - west * 0.12) {
          // Each pane a slightly different wash: some fresher, some greyed by soot and rain. Its
          // texture is laid in metres (u down the slope, v along the hall) from a place of its
          // own in the limewash picture, so no two neighbours show the same strokes and flakes.
          const w = R3(s + 31, k + 7), tint = [0.62 + 0.38 * w, 0.62 + 0.36 * w, 0.6 + 0.32 * w];
          const g = new THREE.CylinderGeometry(R - 0.04, R - 0.04, PANE, 3, 1, true, Math.PI + th0, th1 - th0).rotateX(Math.PI / 2), guv = g.attributes.uv;
          const pu = R3(s + 41, k + 5) * 1.5, pv = R3(s + 43, k + 17) * 1.5;   // (the picture repeats every 1.5 m)
          for (let i = 0; i < guv.count; i++) guv.setXY(i, guv.getX(i) * (th1 - th0) * R + pu, guv.getY(i) * PANE + pv);
          b.shape(g, 'paintedGlass', { pos: [0, cy, z0 + PANE / 2], uv: 'keep', tint });
          continue;
        }
        // clear glass, in three strips so the flat panes follow the curve
        for (let q = 0; q < 3; q++) quad(th0 + ((th1 - th0) * q) / 3, th0 + ((th1 - th0) * (q + 1)) / 3, z0, z0 + PANE);
      }
    }
    b.addArrays(new Float32Array(pos), new Float32Array(nor), 'glass', new Float32Array(uv), [1, 1], true, false);
  }
  // below each broken pane: ivy hanging in, and on the floor a puddle with moss and litter
  for (const key of broken) {
    const [s, k] = key.split(',').map(Number);
    const a = (edges[s] + edges[s + 1]) / 2, x = Math.sin(a) * (R - 0.3), y = cy + Math.cos(a) * (R - 0.3), z = -L + (k + 0.5) * PANE;
    // the evening air falls in through the hole, down and toward the middle of the hall
    b.draft({ id: `pane${s}_${k}`, at: [x, y, z], dir: [-Math.sin(a) * 0.5, -1, 0], strength: 0.7, radius: 0.6, reach: 9 });
    ivy(b, rnd, [x, y - 0.9, z - 0.4], [1, 0, 0], 1.0, 1.7);
    ivy(b, rnd, [x + 0.3, y - 0.7, z + 0.2], [0, 0, 1], 0.9, 1.3);
    const inPool = Math.abs(x) < POOL.x1 + cop && Math.abs(z) < POOL.z1 + cop;
    if (!inPool) {
      floorDecal(x, z, 0, 1.9 + rnd() * 0.8, 1.5 + rnd() * 0.6, [0, 0]);
      floorDecal(x + (rnd() - 0.5) * 1.2, z + (rnd() - 0.5) * 1.2, 0, 1.4, 1.4, [2, 0]);
      floorDecal(x + (rnd() - 0.5) * 1.6, z + (rnd() - 0.5) * 1.6, 0, 1.2, 1.2, [3, 0]);
      for (let i = 0; i < 2; i++) fallenFrond(b, x + (rnd() - 0.5) * 1.5, z + (rnd() - 0.5) * 1.5, 0, rnd() * 6.28, { len: 0.6 + rnd() * 0.5, w: 0.2, seed: s * 31 + k + i });
    }
  }
  // solid (invisible) vault so nothing leaves through the roof
  b.solid(-NAVE, TOP + 4, -L, NAVE, TOP + 4.3, L);

  // ---------------------------------------------------------------- north dais with the hot basin
  b.box(-NAVE + 0.5, 0, -L, NAVE - 0.5, 0.446, -16.4, 'stone', { collide: false, bevel: 0.02 });
  b.solid(-NAVE + 0.5, 0, -L, NAVE - 0.5, 0.45, -16.4);
  bayFloor(-NAVE + 0.5, NAVE - 0.5, -L, -16.4, 0.45, { panel: 1.4, star: false });   // (its middle lies under the basin)
  for (let i = 0; i < 2; i++) b.box(-NAVE + 0.5, 0, -16.4 + i * 0.32, NAVE - 0.5, 0.3 - i * 0.15, -16.08 + i * 0.32, 'marble', { bevel: 0.015 });
  const BX = 2.9, BZ0 = -20.7, BZ1 = -17.2, rim = 1.0;
  b.box(-BX - 0.35, 0.45, BZ0 - 0.35, BX + 0.35, rim, BZ0, 'marble', { bevel: 0.03 }); b.box(-BX - 0.35, 0.45, BZ1, BX + 0.35, rim, BZ1 + 0.35, 'marble', { bevel: 0.03 });
  b.box(-BX - 0.35, 0.45, BZ0, -BX, rim, BZ1, 'marble', { bevel: 0.03 }); b.box(BX, 0.45, BZ0, BX + 0.35, rim, BZ1, 'marble', { bevel: 0.03 });
  // relief tiles round the outside of the basin
  wallFace(b, 'x', BZ1 + 0.35, 1).quad(-BX - 0.3, 0.52, BX + 0.3, 0.9, 0.006, 'eosin');
  wallFace(b, 'z', -BX - 0.35, -1).quad(BZ0 - 0.3, 0.52, BZ1 + 0.3, 0.9, 0.006, 'eosin');
  wallFace(b, 'z', BX + 0.35, 1).quad(BZ0 - 0.3, 0.52, BZ1 + 0.3, 0.9, 0.006, 'eosin');
  b.box(-BX, 0.45, BZ0, BX, 0.5, BZ1, 'mosaic', { bevel: 0 });
  fountain(b, 0, 0.5, (BZ0 + BZ1) / 2);
  // The spring still runs: warm, fairly clear, and a trickle spills over the fountain's big bowl.
  b.water({ id: 'hotBasin', x0: -BX, z0: BZ0, x1: BX, z1: BZ1, floorY: 0.5, level: 0.62, fullLevel: 0.9, emptyLevel: 0.45, caustics: 0.6, warm: true,
    murk: 0.12, fountain: { x: 0, z: (BZ0 + BZ1) / 2, r: 1.0, y: 0.5 + 1.47 } });

  // ---------------------------------------------------------------- chandeliers and furniture
  [-11, 0, 11].forEach((z, i) => chandelier(b, 0, cy + R - 0.2, z, { drop: 4.6, ring: 1.7, n: 10, swing: { id: `chandelier${i}` } }));
  for (const sx of [-1, 1]) {
    for (const z of [-9.6, -3.0, 3.0, 9.6]) lounger(b, sx * 7.55, z, 0, sx > 0 ? Math.PI / 2 + 0.06 : -Math.PI / 2 - 0.05);
    bench(b, sx * 15.0, 0, 0, Math.PI / 2, 2.6); bench(b, sx * 15.0, -16.5, 0, Math.PI / 2, 2.6);
    palm(b, sx * 8.0, 16.6, 0, { seed: sx + 5, dry: 0.35 }); palm(b, sx * 8.0, -15.0, 0, { seed: sx + 9, dry: 0.6, h: 1.7 });
    palm(b, sx * 14.9, 6.4, 0, { seed: sx + 13, dry: 0.5, h: 1.5 });
    // dead fronds dropped round the pots
    for (const [px, pz, py] of [[sx * 8.0, 16.6, 0], [sx * 8.0, -15.0, 0], [sx * 14.9, 6.4, 0]]) {
      for (let i = 0; i < 2; i++) { const a = rnd() * 6.28, d = 0.65 + rnd() * 0.3; fallenFrond(b, px + Math.cos(a) * d, pz + Math.sin(a) * d, py, a + (rnd() - 0.5), { len: 1.2 + rnd() * 0.7, seed: Math.round(px * 7 + pz * 3) + i }); }
      floorDecal(px, pz, py, 2.2, 2.2, [3, 0]);
    }
  }
  palm(b, -6.4, -18.9, 0.45, { seed: 21, dry: 0.3, h: 2.3 }); palm(b, 6.4, -18.9, 0.45, { seed: 22, dry: 0.7, h: 2.1 });
  fallenFrond(b, 5.3, -18.1, 0.45, 2.6, { len: 1.6, seed: 77 });

  // ---------------------------------------------------------------- a century of neglect
  // fallen tiles and plaster in the aisles: small rotated slabs, placed by a seeded dice roll
  {
    let s = 4242; const R2 = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < 46; i++) {
      const side = R2() < 0.5 ? -1 : 1, x = side * (9.8 + R2() * 5.6), z = -20 + R2() * 40, sz = 0.06 + R2() * 0.16;
      if (Math.abs(z - 16) < 5 && Math.abs(Math.abs(x) - 15) < 1.4) continue;
      b.obox(x, 0.012 + sz * 0.1, z, sz, 0.02 + R2() * 0.02, sz * (0.6 + R2() * 0.6), R2() * 6.28, R2() < 0.4 ? 'tileGreen' : 'plaster', { collide: false, bevel: 0, shadow: false });
    }
  }
  // holes where plaster fell from the walls, and the pieces below them (on the floor at fy)
  for (const [axis, at, f, s, y, fy] of [
    ['z', -W, 1, -3.9, 3.95, 0], ['z', W, -1, 9.3, 3.95, 0], ['z', W, -1, -18.2, 3.9, 0], ['z', -NAVE + 0.4, 1, -13.0, 4.0, 0],
    ['z', NAVE - 0.35, -1, 4.0, 9.45, 0], ['z', -NAVE + 0.35, 1, -6.8, 9.4, 0], ['x', -L, 1, -7.6, 8.8, GAL], ['x', L, -1, 7.4, 3.9, 0]]) {
    const F = wallFace(b, axis, at, f);
    F.decal(s, y, 1.0 + rnd() * 0.5, 0.8 + rnd() * 0.4, [3, 1], { rot: (rnd() - 0.5) * 0.6 });
    const p = F.P(s, fy, 0.6);
    rubble(b, rnd, p.x, p.z, fy, { n: 7, spread: 0.6 });
  }
  // ivy creeping up the damp north-west corner and round the west door
  for (const [x, y, z, nx, nz] of [[-16, 1.1, -21.2, 1, 0], [-16, 2.4, -20.5, 1, 0], [-15.3, 1.2, -22, 0, 1], [-16, 1.15, -12.9, 1, 0], [16, 6.2, 20.9, -1, 0], [-16, 6.3, 21.2, 1, 0]]) ivy(b, rnd, [x, y, z], [nx, 0, nz], 1.3, 2.2);
  floorDecal(-15.2, -21.2, 0, 1.8, 1.8, [2, 0]); floorDecal(-15.3, -13.0, 0, 1.4, 1.4, [2, 0]);
  // paths worn smooth by a million bare feet: from the door to the pool, round it, along the aisles
  for (const z of [20.1, 18.4, 16.6]) floorDecal((rnd() - 0.5) * 0.4, z, 0, 1.3, 1.9, [1, 0], (rnd() - 0.5) * 0.3);
  for (const sx of [-1, 1]) {
    for (let z = -12; z <= 12; z += 2.4) floorDecal(sx * 7.35, z + (rnd() - 0.5) * 0.6, 0, 0.95, 2.4, [1, 0], (rnd() - 0.5) * 0.2);
    for (let z = -19; z <= 19; z += 2.6) floorDecal(sx * 12.7, z, 0, 1.2, 2.5, [1, 0], (rnd() - 0.5) * 0.25);
    for (let z = -19; z <= 10; z += 3.0) floorDecal(sx * 12.4, z, GAL, 1.0, 2.6, [1, 0], (rnd() - 0.5) * 0.25);
    // dust and leaves gathered in the corners
    for (const z of [-21.3, 21.3]) floorDecal(sx * 15.3, z, 0, 1.6, 1.6, [3, 0]);
    floorDecal(sx * 15.4, -21.4, GAL, 1.4, 1.4, [3, 0]);
  }

  // foundations: the ground under the floor is closed, so no daylight creeps in from below
  b.box(-W - 0.9, -3.2, -L - 0.9, W + 0.9, -2.9, L + 0.9, 'concrete', { collide: false, bevel: 0 });
  b.box(-W - 0.9, -2.9, -L - 0.9, -W - 0.6, -0.5, L + 0.9, 'concrete', { collide: false, bevel: 0 }); b.box(W + 0.6, -2.9, -L - 0.9, W + 0.9, -0.5, L + 0.9, 'concrete', { collide: false, bevel: 0 });
  b.box(-W - 0.6, -2.9, -L - 0.9, W + 0.6, -0.5, -L - 0.6, 'concrete', { collide: false, bevel: 0 }); b.box(-W - 0.6, -2.9, L + 0.6, W + 0.6, -0.5, L + 0.9, 'concrete', { collide: false, bevel: 0 });

  // ---------------------------------------------------------------- the air
  // Old doors and shutters do not close tight: air comes in round them (src/engine/wind.js). The
  // entrance faces the evening wind, so its draft is the strongest; the closed doors to the steam
  // rooms and the Kursaal leak a little; the wave hall's roll shutters let it through their slats.
  // (The broken roof panes add theirs above.)
  b.draft({ id: 'entrance', at: [0, 1.3, L + 0.2], dir: [0, 0, -1], strength: 1.1, radius: 1.4, reach: 13 });
  b.draft({ id: 'entranceArch', at: [0, 3.6, L + 0.2], dir: [0, 0.1, -1], strength: 0.7, radius: 1.2, reach: 7 });   // round the door's shrunken arch
  b.draft({ id: 'kursaalDoor', at: [0, 1.2, -L - 0.2], dir: [0, 0, 1], strength: 0.4, radius: 1.3, reach: 7 });
  for (const c of [-11, 11]) b.draft({ id: `steamDoor${c < 0 ? 'N' : 'S'}`, at: [-W - 0.2, 1.1, c], dir: [1, 0, 0], strength: 0.35, radius: 1, reach: 6 });
  for (const c of [-5.5, 5.5]) b.draft({ id: `shutter${c < 0 ? 'N' : 'S'}`, at: [W + 0.15, 1.1, c], dir: [-1, 0.05, 0], strength: 0.55, radius: 1.6, reach: 8 });

  // ---------------------------------------------------------------- things that move
  // A pair of old canvas curtains in the west arcade's arch nearest the entrance: once the screen
  // of the ladies' side of the aisle, now faded and frayed at the hem. You walk through them; they
  // part round you and fall back. (Moved by src/engine/motion.js; see docs/motion.md.)
  b.cloth({ id: 'arcadeCurtain', kind: 'curtain', pin: [[-NAVE, 2.95, BAYS[6] - 2.2], [-NAVE, 2.95, BAYS[6] + 2.2]], size: [4.4, 2.92],
    material: 'fabric', color: 0x5d6f5f, front: [1, 0], floor: 0, torn: 0.15, seed: 4, rod: 'brass' });
  // Over the entrance, slung between the two high ledges: the banner that once welcomed bathers,
  // torn along its hem, stirring in the air that leaks round the door below it.
  b.cloth({ id: 'entranceBanner', kind: 'banner', pin: [[-1.55, 4.62, L - 1.15], [1.55, 4.62, L - 1.15]], size: [3.1, 1.35],
    material: 'fabric', color: 0x8a3e2c, front: [0, -1], torn: 0.5, seed: 7, rod: 'brass' });

  // ---------------------------------------------------------------- light probes and reflections
  // Probe positions are chosen to sit in open air: between the columns, not inside walls or slabs.
  b.gi = { min: [-W, -2.5, -L], max: [W, 10, L], res: [10, 5, 16] };
  b.env = { pos: [0, 3.4, 0], min: [-W, 0, -L], max: [W, 14.1, L] };

  // ---------------------------------------------------------------- baked light (tools/bake)
  // time: the time of day the still light is baked for (env.js: 0 = golden hour).
  // glass: how much of the sky's light gets through the roof and window glass. Decades of grime
  // on every pane let only part of it in; at full strength the photographed sky floods the shade
  // and the hall turns grey and flat, the low sun and its shafts no longer standing out. Applied to
  // the baked sky light only (nearly all of it comes in through the glass); the sun is not changed.
  // An art choice, picked by looking: 0.35 brings the contrast between sun and shade back to that
  // of the earlier bake (about 3 stops). It changes how bright the shade is, hardly its colour:
  // that comes from the photographed sky itself (0.45 and 0.35 tint the shade the same).
  b.bake = { time: 0, glass: 0.35 };

  // ---------------------------------------------------------------- places and bookmarks
  b.spawns.start = { pos: [0, 0.05, 19.4], yaw: 0 };                       // just inside the south door, facing north
  b.marks.nave = { pos: [0.6, 1.62, 19.0], look: [0, 4.6, -10] };
  b.marks.poolside = { pos: [-7.6, 1.62, 9.5], look: [3, 1.0, -8] };
  b.marks.gallery = { pos: [-12.4, 6.62, 14.0], look: [4, 3.5, -8] };
  b.marks.vault = { pos: [0, 1.4, 4], look: [0, 12, -6] };
  b.marks.aisle = { pos: [12.6, 1.62, 18.5], look: [11.4, 2.2, -10] };
  b.marks.dais = { pos: [3.8, 2.1, -14.6], look: [-1.5, 1.2, -19.5] };
  b.marks.high = { pos: [14.0, 8.6, 20.0], look: [-4, 2.0, -6] };
  const zone = b.build();
  zone.title = 'the Great Hall';     // used in messages such as "All of them in the Great Hall!"
  zone.map = GREAT_HALL_MAP;         // [systems] the plan the map page draws (M)
  return zone;
}

// [systems] The hall as the town's guide map shows it (format: src/game/places.js). Seen from
// above, north up; the numbers are the ones the architecture above is built from.
export const GREAT_HALL_MAP = {
  name: 'The Great Hall', note: 'Thermal baths, opened 1910',
  levels: [{ name: 'Ground floor', y: -5 }, { name: 'Galleries', y: 3.5 }],
  outline: R4(-W - 0.6, -L - 0.6, W + 0.6, L + 0.6), wall: 0.6,
  rooms: [
    { id: 'nave', name: 'The Nave', level: 0, rect: [-NAVE, -16.1, NAVE, L], label: [0, 17.2] },
    { id: 'pool', name: 'The Great Pool', level: 0, rect: [POOL.x0, POOL.z0, POOL.x1, POOL.z1], label: [0, 0] },
    { id: 'dais', name: 'The Warm Basin', level: 0, rect: [-NAVE + 0.5, -L, NAVE - 0.5, -16.1], label: [0, -18.95] },
    { id: 'westAisle', name: 'West Aisle', level: 0, rect: [-W, -L, -NAVE, L], label: [-12.6, 0] },
    { id: 'eastAisle', name: 'East Aisle', level: 0, rect: [NAVE, -L, W, L], label: [12.6, 0] },
    { id: 'westGallery', name: 'West Gallery', level: 1, rect: [-W, -L, -NAVE + 0.4, L], label: [-12.6, 0] },
    { id: 'eastGallery', name: 'East Gallery', level: 1, rect: [NAVE - 0.4, -L, W, L], label: [12.6, 0] },
    { id: 'bridge', name: 'North Bridge', level: 1, rect: [-NAVE + 0.4, -L, NAVE - 0.4, -L + 3.2], label: [0, -20.4] },
    { id: 'ledges', name: 'The High Ledges', level: 1, rect: [-NAVE, L - 1.25, NAVE, L], label: [0, 21.35] },
  ],
  water: [{ level: 0, rect: [POOL.x0, POOL.z0, POOL.x1, POOL.z1] }, { level: 0, rect: [-2.9, -20.7, 2.9, -17.2] }],
  columns: [{ level: 0, r: 0.45, pts: [-1, 1].flatMap((sx) => COLS.map((z) => [sx * NAVE, z])) },
    { level: 1, r: 0.27, pts: [-1, 1].flatMap((sx) => COLS.map((z) => [sx * NAVE, z])) }],
  stairs: [-1, 1].flatMap((sx) => [0, 1].map((level) => ({ level, rect: [sx * (W - 2.15), 12.1, sx * (W - 0.05), 20.5], steps: 29, axis: 'z' }))),
  edges: [
    ...[-1, 1].map((sx) => ({ level: 1, line: [[sx * NAVE, -L + 3.2], [sx * NAVE, L]] })),
    { level: 1, line: [[-NAVE, -L + 3.2], [NAVE, -L + 3.2]] },
    { level: 0, line: [[-NAVE + 0.5, -16.1], [NAVE - 0.5, -16.1]] },
  ],
  doors: [
    { level: 0, at: [0, L + 0.3], w: 3.0, axis: 'x', label: 'Entrance' },
    { level: 0, at: [0, -L - 0.3], w: 3.0, axis: 'x', label: 'To the Kursaal' },
    { level: 0, at: [-W - 0.3, -11], w: 2.2, axis: 'z', label: 'Steam rooms' },
    { level: 0, at: [-W - 0.3, 11], w: 2.2, axis: 'z', label: 'Steam rooms' },
    { level: 0, at: [W + 0.3, -5.5], w: 3.6, axis: 'z', label: 'Wave hall' },
    { level: 0, at: [W + 0.3, 5.5], w: 3.6, axis: 'z', label: 'Wave hall' },
  ],
};
// [/systems]

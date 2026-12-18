// human.js: the human kit. Every person in the game is built here from a `look`: the townsfolk
// (src/actors/npc.js: skinned, alive), the echoes of 1912, and the drowned audiences and
// performers of the Deep (src/world/zones/deep.sets.js: posed once by bake(), then frozen).
//
// A body is smooth simple shapes (a lathed torso, arms and legs each ONE lathe that bends at the
// elbow or knee, a sculpted head with brow, sockets, cheekbones, nose and chin), each fixed to a
// bone or blended between two where the body bends, merged into one geometry coloured per corner:
// one draw call however it is dressed. Clothes are mostly colour on that body (a tailcoat's open
// front, a gown's neckline) plus a few shells over it (skirts, coat tails, hats, hair).
//
// `detail` 0..1 sets how many corners: 1 for a townsperson you talk to, 0.62 for a drowned figure
// a few metres away, 0.22 for the rows beyond (see deep.crowd.js, which swaps them).
//
// A look: { age: 'young' | 'adult' | 'old', build: 'slight' | 'average' | 'heavy', form: 'm' | 'f',
//   height: 1.7, skin, hair (null: bald), hairStyle, top, bottom, hat, extra: [...], wear, mouth }
//   colours: '#rrggbb', or [r, g, b, tint] in linear light (tint 1: the Deep recolours that cloth
//   per figure, see withFigure in src/engine/materials.js)
//   wear: what they have on (WEARS below); hat: HATS; hairStyle: 'short' | 'long' | 'bob' |
//   'slick' | 'updo' | 'curls'; extra: 'apron' 'glasses' 'cane' 'beard' 'bag' 'gloves' 'skirt' 'pearls' 'veil' 'wethair'
//
// Figure space: feet at y = 0, facing -z. Sizes are a real person's: everything below is drawn for
// a 1.70 m person and scaled to the look's height.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, rng } from '../util.js';

export const REF = 1.70;
export const ARM_Y = 0.125;   // the shoulder joint above the chest bone: 1.365 m on a 1.70 m person

// 1912: tails, suit, uniform, gown; the stage: stage (a diva's gown), robe (chorus), dancer;
// the 1920s cabaret: tux, flapper; the 1950s town: shirt, jacket, cardigan, dress50, overalls, coat.
export const WEARS = ['plain', 'skirt', 'tails', 'tux', 'suit', 'uniform', 'gown', 'stage', 'robe', 'flapper', 'dancer', 'shirt', 'jacket', 'cardigan', 'dress50', 'overalls', 'coat'];
export const HATS = ['none', 'cap', 'hat', 'scarf', 'top', 'bowler', 'fedora', 'cloche', 'plume', 'tiara', 'pillbox', 'band'];

// colours: [r, g, b] or [r, g, b, tint]; the tint mark rides along unchanged
const lin = (v, fallback) => { if (Array.isArray(v)) return v.slice(); const c = new THREE.Color(); try { c.set(v || fallback); } catch (e) { c.set(fallback); } return [c.r, c.g, c.b]; };
const mul = (c, k) => c.map((v, i) => (i < 3 ? v * (Array.isArray(k) ? k[i] : k) : v));
const mix = (a, b, t) => { const o = [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t); const f = t < 0.5 ? a[3] : b[3]; if (f) o.push(f); return o; };
const between = (y, a, b) => clamp((y - a) / (b - a), 0, 1);
const gauss = (dx, dy, sx, sy) => Math.exp(-(dx * dx) / (2 * sx * sx) - (dy * dy) / (2 * sy * sy));

// The head: one sphere pushed into a skull and a face (brow ridge, eye sockets, cheekbones, the
// nose's ridge, mouth, chin, a narrower jaw), coloured per corner (sockets, lips). Head bone space
// is figure space: the skull's middle at 1.588 m.
function headGeo(ws, hs, skin, { fem, drowned }) {
  const g = new THREE.SphereGeometry(1, ws, hs, Math.PI / 2);   // (the seam at the back, under the hair)
  const P = g.attributes.position, n = P.count, col = new Float32Array(n * 3);
  const lips = drowned ? mix(skin, [0.16, 0.15, 0.2], 0.55) : mul(skin, [0.82, 0.6, 0.58]);
  const socket = drowned ? [0.03, 0.03, 0.035] : mul(skin, 0.78);
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ax = Math.abs(x);
    const front = smoothstep(0.1, -0.5, z), low = smoothstep(0.15, -0.9, y);
    let px = x * 0.074 * (1 - (fem ? 0.27 : 0.2) * low), py = y * 0.1, pz = z * (fem ? 0.088 : 0.092);
    pz -= front * low * 0.012;                                        // jaw and mouth forward of the skull's round
    if (z > 0) pz *= 1 + 0.1 * smoothstep(-0.3, 0.5, y);              // the back of the skull
    let b = 0;
    b += 0.0065 * gauss(ax, y - 0.3, 0.5, 0.09) * front;              // the brow ridge
    b -= (drowned ? 0.016 : 0.009) * gauss(ax - 0.34, y - 0.15, 0.17, 0.12) * front;   // eye sockets
    b += 0.006 * gauss(ax - 0.55, y + 0.05, 0.16, 0.14) * front;      // cheekbones
    b -= (drowned ? 0.005 : 0.002) * gauss(ax - 0.45, y + 0.3, 0.14, 0.12) * front;   // under them, hollow
    b += 0.012 * gauss(x, y + 0.02, 0.09, 0.22) * front;              // the nose's ridge
    b += 0.004 * gauss(x, y + 0.48, 0.3, 0.1) * front;                // the mouth
    b += 0.006 * gauss(x, y + 0.78, 0.2, 0.12) * front;               // the chin
    b -= 0.004 * gauss(ax - 0.8, y - 0.35, 0.2, 0.2);                 // the temples
    const len = Math.hypot(px, py, pz) || 1;
    P.setXYZ(i, px + (px / len) * b, py + (py / len) * b + 1.588, pz + (pz / len) * b + 0.004);
    let c = skin;
    const ks = gauss(ax - 0.34, y - 0.15, drowned ? 0.19 : 0.15, drowned ? 0.13 : 0.1) * front, kl = gauss(x, y + 0.47, 0.22, 0.05) * front;
    c = mix(c, socket, clamp(ks * (drowned ? 1.4 : 0.8), 0, 1));
    c = mix(c, lips, clamp(kl * 1.3, 0, 1));
    if (!drowned) c = mix(c, mul(skin, [1.04, 0.9, 0.88]), 0.5 * gauss(ax - 0.55, y + 0.15, 0.18, 0.15) * front);   // a little colour in the cheeks
    else {
      // The drowned keep their faces in shadow: only what stands out (the brow, the bridge of the
      // nose, the cheekbones) catches the lamp; the rest has sunk back, darker toward the jaw. The
      // helmet lamp shines from your own eyes, so it casts no shadow of its own: they are painted.
      const lift = clamp(gauss(ax, y - 0.3, 0.45, 0.1) + gauss(x, y + 0.05, 0.09, 0.22) + 0.8 * gauss(ax - 0.55, y + 0.02, 0.15, 0.1), 0, 1);
      c = mix(c, mul(skin, 0.45), clamp((0.2 + 0.5 * low) * front * (1 - lift) + 0.2 * low * (1 - front), 0, 0.75));
      c = mul(c, 0.9 + 0.1 * Math.sin(x * 23 + y * 17) * Math.sin(z * 19 - y * 11));   // mottled: a century in the water
    }
    col.set([c[0], c[1], c[2]], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------------------- the body
// Returns { geo, bones, list, S, W, stoop, hasCane, age, headK } for a look: geometry in figure
// space with colours, bone indices and weights, and the bones (not yet bound).
// opts: detail (0..1), drowned (pale skin, sunken clouded eyes, no lids or brows), props (the
// cane and the stool a townsperson may need; the Deep's people need neither).
export function buildBody(look = {}, seed = 1, { detail = 1, drowned = false, props = true } = {}) {
  const R = rng(seed);
  const age = look.age || 'adult', build = look.build || 'average', fem = look.form === 'f';
  const S = clamp(look.height || (age === 'young' ? 1.66 : age === 'old' ? 1.64 : 1.72), 1.2, 2.1) / REF;
  const W = (build === 'slight' ? 0.88 : build === 'heavy' ? 1.17 : 1) * (look.thin ? 0.72 : 1);   // widths
  const extra = new Set(look.extra || []);
  const wear = look.wear || (extra.has('skirt') ? 'skirt' : 'plain');
  const q = (n, min = 3) => Math.max(min, Math.round(n * detail));
  const hiD = detail >= 0.8, midD = detail >= 0.5;
  const C = {
    skin: lin(look.skin, '#c8a08a'), top: lin(look.top, '#5a4a3a'), bottom: lin(look.bottom, '#3a3530'),
    shoe: lin(null, R() < 0.5 ? '#2b2119' : '#1d1a18'), sole: [0.012, 0.01, 0.009],
    iris: lin(null, R.pick(['#4a3424', '#3a2a1e', '#56604f', '#4d5a66'])), white: [0.5, 0.47, 0.43],
    metal: [0.03, 0.028, 0.026], leather: lin(null, '#5a3e28'), wood: lin(null, '#6b4f35'), linen: lin(look.shirt, '#cfc6b2'),
    gilt: [0.5, 0.38, 0.14], black: [0.02, 0.02, 0.022],
  };
  C.hair = look.hair ? lin(look.hair, '#3a2e24') : null;
  C.brow = C.hair ? mul(C.hair, 0.8) : age === 'old' ? [0.35, 0.34, 0.32] : mul(C.skin, 0.35);
  C.lips = mul(C.skin, [0.82, 0.6, 0.58]);
  const longGloves = wear === 'gown' || wear === 'stage';
  C.glove = longGloves ? [0.6, 0.57, 0.5] : lin(null, '#3a2a20');
  C.hand = extra.has('gloves') ? C.glove : C.skin;
  C.hat = look.hatColor ? lin(look.hatColor) : look.hat === 'scarf' ? mix(C.top, [0.55, 0.5, 0.42], 0.45) : mul(mix(C.bottom, C.top, 0.4), 0.85);
  C.collar = mix(C.top, [0.7, 0.68, 0.62], 0.25);
  C.tie = look.tie ? lin(look.tie) : mul(mix(C.bottom, [0.25, 0.05, 0.05], 0.5), 0.8);
  C.stocking = mul(mix(C.skin, [0.2, 0.18, 0.17], 0.35), 0.85);
  const tucked = R() < 0.5;           // a shirt tucked in at a belt, or a jumper over the hips
  const style = look.hairStyle || (!C.hair || R() < 0.6 ? 'short' : 'long');
  const stoop = age === 'old' ? 1 : 0;

  // bones, in reference units (positions relative to their parents)
  const bone = (name, x, y, z, parent) => { const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); if (parent) parent.add(b); return b; };
  const sx = (0.168 + 0.07 * (W - 1)) * (fem ? 0.93 : 1), hx = 0.09 * W * (fem ? 1.05 : 1);
  const root = bone('root', 0, 0, 0);
  const hips = bone('hips', 0, 0.94, 0, root);
  const spine = bone('spine', 0, 0.1, 0, hips);
  const chest = bone('chest', 0, 0.2, 0, spine);
  const head = bone('head', 0, 0.23, 0.005, chest);              // the neck's pivot, at 1.47
  const eyeR = bone('eyeR', 0.032, 0.137, -0.073, head), eyeL = bone('eyeL', -0.032, 0.137, -0.073, head);
  const mouth = bone('mouth', 0, 0.066, -0.09, head);
  const armR = bone('armR', sx, ARM_Y, 0, chest), foreR = bone('foreR', 0, -0.29, 0, armR), handR = bone('handR', 0, -0.255, 0, foreR);
  const armL = bone('armL', -sx, ARM_Y, 0, chest), foreL = bone('foreL', 0, -0.29, 0, armL), handL = bone('handL', 0, -0.255, 0, foreL);
  const thighR = bone('thighR', hx, -0.04, 0, hips), shinR = bone('shinR', 0, -0.43, 0, thighR), footR = bone('footR', 0, -0.395, 0, shinR);
  const thighL = bone('thighL', -hx, -0.04, 0, hips), shinL = bone('shinL', 0, -0.43, 0, thighL), footL = bone('footL', 0, -0.395, 0, shinL);
  const cane = bone('cane', 0, 0, 0, root), stool = bone('stool', 0, 0, 0.06, root);
  const list = [root, hips, spine, chest, head, eyeR, eyeL, mouth, armR, foreR, handR, armL, foreL, handL, thighR, shinR, footR, thighL, shinL, footL, cane, stool];
  for (const b of [head, armR, armL, foreR, foreL, handR, handL, chest, spine]) b.rotation.order = 'YXZ';
  const idx = (b) => list.indexOf(b);
  root.updateMatrixWorld(true);
  const wp = (b) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);

  const parts = [];   // { geo, color(x, y, z) | rgb | null (the geo's own), weights(x, y, z) -> [[bone, w], ...] }
  const add = (geo, color, b, weights = null) => { parts.push({ geo, color, weights: weights || (() => [[idx(b), 1]]) }); return geo; };
  const sph = (r, ws = 14, hs = 10) => new THREE.SphereGeometry(1, q(ws, 4), q(hs, 3)).scale(r[0], r[1], r[2]);
  const cyl = (rt, rb, h, seg = 12, open = false) => new THREE.CylinderGeometry(rt, rb, h, q(seg, 4), 1, open);
  const lathe = (prof, seg, low) => new THREE.LatheGeometry((midD ? prof : low.map((i) => prof[i])).map(([r, y]) => new THREE.Vector2(r, y)), q(seg, 5));
  const hi = idx(hips), si = idx(spine), ci = idx(chest);

  // ---- what they have on: which cloth covers which part
  const bareArms = wear === 'flapper' || wear === 'dancer' || wear === 'gown' || wear === 'stage';
  const coatFront = { tails: 1.04, tux: 1.08, suit: 1.16, jacket: 1.14, cardigan: 1.06 }[wear];   // where an open coat's front V starts
  const torsoColor = (x, y, z) => {
    const front = z < 0, ax = Math.abs(x);
    if (wear === 'plain' || wear === 'skirt' || wear === 'shirt') {
      const hem = wear === 'shirt' || tucked ? 0.985 : 0.875;
      if (y < hem) return mul(C.bottom, 0.9 + 0.1 * between(y, 0.8, 0.95));
      if ((wear === 'shirt' || tucked) && y < 1.005) return mul(C.leather, 0.55);    // a belt
      return mul(C.top, 0.86 + 0.14 * between(y, hem, 1.3));                         // a little darker toward the hem
    }
    if (coatFront) {
      const slope = { tails: 0.15, tux: 0.14, suit: 0.13, jacket: 0.15, cardigan: 0.3 }[wear], v = front && ax < (y - coatFront) * slope;
      if (wear === 'tails' && front && y < 1.02) return C.bottom;                    // a tailcoat is cut away at the waist in front
      if (v) {
        if ((wear === 'suit' || wear === 'jacket') && ax < 0.014 && y < 1.43) return C.tie;
        if (wear === 'tails' && y < 1.22) return [0.62, 0.6, 0.54];                  // the white waistcoat
        if (wear === 'cardigan') return C.linen;                                     // a blouse
        return C.linen;                                                              // the shirt front
      }
      if (wear === 'cardigan' && y < 1.0) return C.bottom;
      if (front && ax < (y - coatFront) * slope + 0.025 && y > coatFront) return mul(C.top, 0.7);   // the lapels' edge
      return mul(C.top, 0.88 + 0.12 * between(y, 0.85, 1.3));
    }
    if (wear === 'gown' || wear === 'stage' || wear === 'flapper' || wear === 'dancer') {
      const neck = front ? (wear === 'flapper' ? 1.37 : 1.33) : 1.38;
      if (y > neck || (ax > 0.13 && y > 1.36)) return C.skin;                       // bare shoulders, a low neckline
      if (wear === 'gown' && y > 1.0 && y < 1.05) return mul(C.top, 0.6);             // the sash
      if (wear === 'flapper' && y > 0.88 && y < 0.93) return mul(C.top, 0.55);        // the dropped waist
      return mul(C.top, 0.9 + 0.1 * between(y, 0.9, 1.3));
    }
    if (wear === 'robe' && y > 0.99 && y < 1.04) return C.gilt;                       // a cord at the waist
    if ((wear === 'uniform' || wear === 'coat') && front && ax < 0.008 && y > 0.9 && Math.round(y * 14) % 2 === 0) return C.gilt;   // buttons down the front
    if (wear === 'overalls' && y > 0.98 && y < 1.01) return mul(C.leather, 0.55);
    if (wear === 'dress50' && y > 0.99 && y < 1.03) return mul(C.top, 0.45);         // a narrow belt
    if ((wear === 'dress50') && front && y > 1.36 && ax < (y - 1.36) * 0.8) return C.skin;   // a small V at the neck
    return mul(C.top, 0.88 + 0.12 * between(y, 0.85, 1.3));
  };
  // creases where cloth bunches: darker bands at the elbow, behind the knee, across the lap
  const crease = (d, at, w = 0.035, k = 0.3) => 1 - k * Math.exp(-(((d - at) / w) ** 2));
  const sleeveColor = (dy) => mul(sleeveBase(dy), crease(dy, -0.29) * crease(dy, -0.16, 0.02, 0.15) * crease(dy, -0.4, 0.02, 0.15));
  const sleeveBase = (dy) => {   // dy: below the shoulder (0) to the wrist (-0.545)
    if (wear === 'flapper' || wear === 'dancer') return C.skin;
    if (longGloves) return dy < -0.24 ? C.glove : C.skin;
    if (wear === 'shirt' && dy < -0.36) return C.skin;                              // sleeves rolled up
    const top = wear === 'tails' || wear === 'tux' || wear === 'suit' ? mul(C.top, 0.95) : C.top;
    if (coatFront && dy < -0.515) return C.linen;                                   // the shirt's cuff below the coat's sleeve
    return dy < -0.52 ? mul(top, 0.8) : top;
  };
  const legColor = (dy) => mul(legBase(dy), crease(dy, -0.43, 0.04, 0.28) * crease(dy, -0.05, 0.03, 0.2) * crease(dy, -0.22, 0.02, 0.12));
  const legBase = (dy) => {
    if (wear === 'dancer') return mix(C.skin, [0.5, 0.45, 0.4], 0.3);
    if (wear === 'flapper' || wear === 'dress50' || wear === 'cardigan' || wear === 'gown' || wear === 'stage' || wear === 'skirt' || wear === 'robe') return C.stocking;
    if (wear === 'overalls' || wear === 'coat' || wear === 'uniform') return dy < -0.79 ? mul(C.bottom, 0.85) : C.bottom;
    return dy < -0.79 ? mul(C.bottom, 0.85) : C.bottom;
  };

  // ---- the torso: one lathe from the hips to the neck, flatter front to back
  const prof = fem
    ? [[0, 0.80], [0.11, 0.805], [0.165, 0.83], [0.182, 0.88], [0.18, 0.95], [0.15, 1.03], [0.138, 1.08], [0.148, 1.17], [0.16, 1.25], [0.164, 1.32], [0.135, 1.405], [0.07, 1.45], [0, 1.462]]
    : [[0, 0.80], [0.1, 0.805], [0.15, 0.83], [0.168, 0.88], [0.172, 0.95], [0.158, 1.03], [0.155, 1.1], [0.165, 1.2], [0.176, 1.29], [0.172, 1.36], [0.14, 1.415], [0.075, 1.452], [0, 1.465]];
  const torso = lathe(prof.map(([r, y]) => [r * W, y]), 22, [0, 2, 4, 6, 8, 10, 12]);
  { // flatter front to back; a belly for a heavy build, a bust, a slight hollow of the back
    const P = torso.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const y = P.getY(i); let z = P.getZ(i) * 0.64;
      if (z < 0 && build === 'heavy') z *= 1 + 0.32 * Math.exp(-(((y - 1.08) / 0.11) ** 2));
      if (z < 0 && fem) z *= 1 + 0.28 * Math.exp(-(((y - 1.24) / 0.065) ** 2));
      if (z > 0) z *= 1 - 0.06 * Math.exp(-(((y - 1.05) / 0.08) ** 2));
      P.setZ(i, z);
    }
    torso.computeVertexNormals();
  }
  add(torso, torsoColor, null, (x, y) => {
    if (y < 0.99) return [[hi, 1]];
    if (y < 1.1) { const k = between(y, 0.99, 1.1); return [[hi, 1 - k], [si, k]]; }
    if (y < 1.2) return [[si, 1]];
    if (y < 1.3) { const k = between(y, 1.2, 1.3); return [[si, 1 - k], [ci, k]]; }
    return [[ci, 1]];
  });
  // a collar, and the neck in it
  const neckline = bareArms || wear === 'dress50';
  if (!neckline && midD) add(cyl(0.064 * W, 0.075 * W, 0.035, 16).translate(0, 1.448, 0.004), coatFront ? C.linen : C.collar, chest);
  add(cyl(0.047 * (fem ? 0.9 : 1), 0.052 * (fem ? 0.9 : 1), 0.14, 12).translate(0, 1.48, 0.008), drowned ? mul(C.skin, 0.55) : C.skin, null, (x, y) => { const k = between(y, 1.44, 1.52); return [[ci, 1 - k], [idx(head), k]]; });
  if (midD && (wear === 'tails' || wear === 'tux')) for (const s of [-1, 1]) add(sph([0.024, 0.011, 0.008], 8, 5).translate(s * 0.018, 1.436, -0.07), C.black, chest);   // the bow tie
  if (midD && extra.has('pearls')) add(new THREE.TorusGeometry(0.07, 0.006, 4, q(18, 8)).rotateX(Math.PI / 2 - 0.35).scale(1, 1, 0.85).translate(0, 1.39, -0.035), [0.6, 0.58, 0.52], chest);

  // ---- the head: the sculpted skull and face; ears, nose, eyes, lips up close
  const hd = (geo, color) => add(geo, color, head);
  hd(headGeo(q(30, 8), q(24, 7), C.skin, { fem, drowned }), null);
  if (midD) {
    for (const s of [-1, 1]) hd(sph([0.012, 0.027, 0.018], 8, 6).translate(s * 0.074, 1.59, 0.012), mul(C.skin, [1, 0.9, 0.88]));
    // the nose: a wedge from the brow, its tip and wings
    hd(sph([0.0105, 0.025, 0.015], 8, 6).rotateX(-0.32).translate(0, 1.582, -0.088), C.skin);
    if (hiD) hd(sph([0.0115, 0.0095, 0.0105], 8, 6).translate(0, 1.565, -0.098), mul(C.skin, [1, 0.92, 0.9]));
  }
  if (!drowned) {
    for (const [b, s] of [[eyeR, 1], [eyeL, -1]]) {
      const e = wp(b);
      add(sph([0.0112, 0.0112, 0.0112], 10, 8).translate(e.x, e.y, e.z), C.white, b);
      add(sph([0.0062, 0.0062, 0.004], 8, 6).translate(e.x, e.y, e.z - 0.0092), C.iris, b);
      // the lids: a cap of skin over the top of the eye, so a blink reads as the lid coming down,
      // and a lower one, so only an almond of the eye shows (a whole round eye stares)
      hd(new THREE.SphereGeometry(0.0124, q(10, 6), 4, 0, Math.PI * 2, 0, Math.PI * 0.42).translate(e.x, e.y + 0.0006, e.z), mul(C.skin, 0.94));
      hd(new THREE.SphereGeometry(0.0122, q(10, 6), 3, 0, Math.PI * 2, Math.PI * 0.7, Math.PI * 0.3).translate(e.x, e.y, e.z), mul(C.skin, 0.97));
      hd(new THREE.BoxGeometry(0.033, 0.0065, 0.012).rotateZ(s * -0.12).translate(s * 0.034, 1.629, -0.083), C.brow);
    }
    add(sph([0.022, 0.0058, 0.009], 10, 6).translate(0, 1.535, -0.088), C.lips, mouth);
    add(new THREE.BoxGeometry(0.03, 0.0022, 0.004).translate(0, 1.5352, -0.0965), mul(C.lips, 0.35), mouth);
  } else {
    // the drowned: eyes open and clouded milk-white, deep in the dark of their sockets. In a face
    // kept in shadow they are all that catches the lamp: two pale glints, even rows away.
    for (const b of [eyeR, eyeL]) { const e = wp(b); add(midD ? sph([0.0105, 0.0095, 0.0095], 8, 6).translate(e.x, e.y - 0.002, e.z + 0.004) : new THREE.PlaneGeometry(0.02, 0.013).rotateY(Math.PI).translate(e.x, e.y - 0.002, e.z - 0.004), [0.78, 0.84, 0.8], b); }   // (far: a flat glint, two triangles)
  }
  if (look.mouth === 'open') add(sph([0.015, 0.021, 0.008], 8, 6).translate(0, 1.53, -0.086), [0.015, 0.012, 0.012], mouth);   // a held note

  // ---- hair: a shell over the skull, cut along a hairline (high over the forehead, over or behind
  // the ears, low at the nape), shaped by the style
  if (C.hair && look.hat !== 'scarf') {
    const st = { short: [0.024, -0.072, 1], long: [-0.035, -0.072, 1], slick: [0.03, -0.06, 0.98], bob: [-0.05, -0.058, 1.1], updo: [0.012, -0.045, 1.08], curls: [-0.012, -0.05, 1.12] }[style] || [0.024, -0.072, 1];
    const [ear, nape, puff] = st;
    const shell = new THREE.SphereGeometry(1, q(22, 7), q(14, 4), Math.PI / 2, Math.PI * 2, 0, Math.PI * 0.72);
    const rx = 0.0815 * puff, ry = 0.106 * (puff > 1 ? 1.03 : 1), rz = 0.1 * puff, cy = 1.6, cz = 0.007;
    const line = (phi) => { // phi: 0 in front, PI at the back
      if (phi < 0.55) return lerp(0.046, 0.04, phi / 0.55);
      if (phi < 1.35) return lerp(0.04, ear, (phi - 0.55) / 0.8);
      if (phi < 1.9) return ear;
      return lerp(ear, nape, smoothstep(1.9, 2.6, phi));
    };
    const P = shell.attributes.position;
    for (let i = 0; i < P.count; i++) {
      let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      const phi = Math.atan2(Math.abs(x), -z), minY = line(phi) / ry;
      if (y < minY) { const k = Math.sqrt(Math.max(0, 1 - minY * minY)) / Math.max(1e-4, Math.hypot(x, z)); x *= k; z *= k; y = minY; }
      let bump = 1;
      if (style === 'curls' && hiD) bump = 1 + 0.045 * Math.sin(x * 40) * Math.sin(z * 40 + y * 30);
      P.setXYZ(i, x * rx * bump, y * ry * bump + cy, z * rz * bump + cz);
    }
    shell.computeVertexNormals();
    hd(shell, (x, y) => mul(C.hair, 0.82 + 0.18 * between(y, 1.55, 1.7)));
    if (style === 'long') hd(sph([0.045, 0.04, 0.04], 10, 8).translate(0, 1.64, 0.098), mul(C.hair, 0.9));
    if (style === 'updo') hd(sph([0.058, 0.045, 0.05], 12, 8).translate(0, 1.7, 0.045), mul(C.hair, 0.92));   // hair piled up and pinned, 1912
  }
  if (extra.has('beard')) {
    const bc = C.hair || [0.42, 0.41, 0.39];
    hd(new THREE.SphereGeometry(1, q(16, 6), q(8, 4), Math.PI, Math.PI, Math.PI * 0.5, Math.PI * 0.45).scale(0.066, 0.064, 0.078).translate(0, 1.55, -0.016), mul(bc, 0.9));
    if (midD) hd(new THREE.BoxGeometry(0.046, 0.01, 0.012).translate(0, 1.548, -0.094), bc);
  }
  const hat = look.hat || 'none';
  if (hat === 'cap') {
    hd(new THREE.SphereGeometry(1, q(18, 6), q(6, 3), 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.094, 0.05, 0.105).translate(0, 1.672, 0.0), C.hat);
    hd(cyl(0.088, 0.088, 0.03, 18).translate(0, 1.66, 0.005), mul(C.hat, 0.9));
    hd(new THREE.CylinderGeometry(0.075, 0.075, 0.006, q(14, 5), 1, false, Math.PI / 2, Math.PI).scale(1, 1, 0.75).rotateX(0.12).translate(0, 1.652, -0.07), mul(C.hat, 0.8));
  } else if (hat === 'hat' || hat === 'fedora') {
    // a fedora: a soft crown pinched at the front, a band, a brim turned down in front
    const crown = cyl(0.074, 0.086, 0.1, 18);
    { const P = crown.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i), z = P.getZ(i), x = P.getX(i); if (y > 0) { P.setY(i, y - 0.012 * Math.exp(-(x * x) / 0.0008)); if (z < 0) P.setX(i, x * 0.85); } } crown.computeVertexNormals(); }
    hd(crown.translate(0, 1.716, 0.004), C.hat);
    hd(cyl(0.088, 0.088, 0.022, 18).translate(0, 1.68, 0.004), mul(C.hat, 0.45));
    const brim = cyl(0.158, 0.158, 0.008, 24);
    { const P = brim.attributes.position; for (let i = 0; i < P.count; i++) { const z = P.getZ(i), r = Math.hypot(P.getX(i), z); P.setY(i, P.getY(i) - (z < 0 ? 0.03 : -0.012) * between(r, 0.09, 0.158) * Math.abs(z) / Math.max(r, 1e-3)); } brim.computeVertexNormals(); }
    hd(brim.scale(1, 1, 1.06).translate(0, 1.666, 0.004), C.hat);
  } else if (hat === 'top') {
    hd(cyl(0.084, 0.08, 0.17, 18).translate(0, 1.755, 0.006), C.black);
    hd(cyl(0.14, 0.14, 0.008, 22).scale(1, 1, 1.12).translate(0, 1.672, 0.006), C.black);
    hd(cyl(0.085, 0.085, 0.024, 18).translate(0, 1.684, 0.006), [0.04, 0.035, 0.035]);
  } else if (hat === 'bowler') {
    hd(new THREE.SphereGeometry(1, q(18, 6), q(8, 4), 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.088, 0.085, 0.1).translate(0, 1.67, 0.004), C.hat);
    hd(cyl(0.125, 0.125, 0.008, 22).scale(1, 1, 1.12).translate(0, 1.668, 0.004), C.hat);
  } else if (hat === 'cloche') {
    // the bell-shaped hat of the 1920s, pulled down to the brows
    hd(new THREE.SphereGeometry(1, q(20, 7), q(10, 4), 0, Math.PI * 2, 0, Math.PI * 0.62).scale(0.092, 0.1, 0.104).translate(0, 1.6, 0.006), C.hat);
    hd(cyl(0.1, 0.11, 0.018, 20, true).translate(0, 1.618, 0.004), mul(C.hat, 0.85));
  } else if (hat === 'plume') {
    // 1912: a wide picture hat, its crown wound with ribbon, ostrich plumes over the brim
    hd(cyl(0.24, 0.25, 0.01, 26).scale(1, 1, 0.92).rotateX(-0.1).translate(0, 1.7, 0.01), C.hat);
    hd(cyl(0.085, 0.095, 0.08, 18).translate(0, 1.74, 0.01), mul(C.hat, 0.8));
    if (midD) for (let i = 0; i < 3; i++) hd(sph([0.03, 0.02, 0.13], 8, 5).rotateY(0.6 + i * 0.5).rotateZ(0.3).translate(0.06 + i * 0.025, 1.77 + i * 0.01, 0.02 - i * 0.03), mix(C.hat, [0.6, 0.58, 0.52], 0.6));
  } else if (hat === 'tiara') {
    hd(new THREE.TorusGeometry(0.075, 0.006, 4, q(20, 8), Math.PI).rotateX(-1.2).translate(0, 1.67, -0.01), C.gilt);
  } else if (hat === 'pillbox') {
    hd(cyl(0.07, 0.072, 0.06, 16).rotateX(0.1).translate(0.01, 1.7, 0.0), C.hat);
  } else if (hat === 'band') {
    hd(cyl(0.083, 0.083, 0.014, 18, true).translate(0, 1.64, 0.006), C.hat);   // a headband over a bob, a feather in it
    if (midD) hd(sph([0.008, 0.07, 0.012], 6, 5).rotateZ(-0.3).translate(0.055, 1.7, 0.03), mix(C.hat, [0.6, 0.58, 0.52], 0.5));
  } else if (hat === 'scarf') {
    // a headscarf: over the hair and the sides of the face, tied under the chin
    const shell = new THREE.SphereGeometry(1, q(22, 7), q(14, 4), 0, Math.PI * 2, 0, Math.PI * 0.8);
    const P = shell.attributes.position;
    for (let i = 0; i < P.count; i++) {
      let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      const phi = Math.atan2(Math.abs(x), -z), minY = (phi < 0.5 ? 0.4 : phi < 1.0 ? lerp(0.4, -0.75, (phi - 0.5) / 0.5) : -0.75);
      if (y < minY) { const k = Math.sqrt(Math.max(0, 1 - minY * minY)) / Math.max(1e-4, Math.hypot(x, z)); x *= k; z *= k; y = minY; }
      P.setXYZ(i, x * 0.088, y * 0.112 + 1.598, z * 0.106 + 0.008);
    }
    shell.computeVertexNormals();
    hd(shell, C.hat);
    hd(sph([0.024, 0.02, 0.02], 8, 6).translate(0, 1.478, -0.05), mul(C.hat, 0.9));
  }
  if (extra.has('veil')) {
    // a mourning veil of black net from the hat's brim to below the chin: the face behind it is
    // only a darker shape (front half of a shell a little bigger than the head, flaring at the hem)
    const v = new THREE.SphereGeometry(1, q(16, 6), q(9, 4), Math.PI, Math.PI, 0.7, 2.05);
    const P = v.attributes.position;
    for (let i = 0; i < P.count; i++) { const y = P.getY(i), k = 1 + 0.18 * clamp(-y, 0, 1); P.setXYZ(i, P.getX(i) * 0.094 * k, y * 0.12 + 1.588, P.getZ(i) * 0.108 * k - 0.004); }
    v.computeVertexNormals();
    hd(v, (x, y) => mul([0.045, 0.042, 0.048], 0.8 + 0.3 * Math.abs(Math.sin(x * 160) * Math.sin(y * 150))));   // the net's mesh, faintly
  }
  if (extra.has('wethair')) {
    // long hair come loose in the water and plastered down over the face in strands, from the crown
    // to below the chin; a gap over one eye, so one glint shows through
    const n = q(11, 5), gap = R() < 0.5 ? 0.032 : -0.032;
    for (let i = 0; i < n; i++) {
      const x = -0.082 + (0.164 * (i + 0.5)) / n; if (Math.abs(x - gap) < 0.016) continue;
      const len = 0.2 + 0.07 * R(), w = 0.02 + 0.008 * R(), zf = -0.1 - 0.012 * (1 - Math.abs(x) / 0.09);
      const st = new THREE.BoxGeometry(w, len, 0.005, 1, q(4, 2), 1);
      const P = st.attributes.position;
      for (let k = 0; k < P.count; k++) { const y = P.getY(k), t = 0.5 - y / len; P.setXYZ(k, P.getX(k) + x * (1 + 0.25 * t) + 0.01 * Math.sin(t * 5 + i), y, P.getZ(k) + 0.03 * t * t); }
      st.computeVertexNormals();
      hd(st.translate(0, 1.66 - len / 2, zf), mul(C.hair || [0.02, 0.018, 0.016], 0.55 + 0.25 * R()));
    }
  }
  if (extra.has('glasses')) {
    for (const s of [-1, 1]) {
      hd(new THREE.TorusGeometry(0.0165, 0.0017, 4, 16).translate(s * 0.032, 1.607, -0.095), C.metal);
      hd(new THREE.BoxGeometry(0.0025, 0.0025, 0.095).translate(s * 0.074, 1.612, -0.05), C.metal);
    }
    hd(new THREE.BoxGeometry(0.015, 0.0025, 0.0025).translate(0, 1.611, -0.097), C.metal);
  }

  // ---- arms: one lathe each from the shoulder to the wrist, bending at the elbow; hands
  const fw = W * (fem ? 0.9 : 1);
  const armProf = [[0, -0.55], [0.026, -0.545], [0.029, -0.52], [0.036, -0.45], [0.043, -0.37], [0.041, -0.31], [0.04, -0.27], [0.044, -0.2], [0.049, -0.1], [0.052, -0.02], [0.046, 0.025], [0, 0.045]];
  for (const [arm, fore, hand, s] of [[armR, foreR, handR, 1], [armL, foreL, handL, -1]]) {
    const a = wp(arm), w = wp(hand);
    const ai = idx(arm), fi = idx(fore);
    const g = lathe(armProf.map(([r, y]) => [r * fw, y]), 12, [0, 2, 4, 6, 8, 11]).translate(a.x, a.y, a.z);
    add(g, (x, y) => sleeveColor(y - a.y), null, (x, y) => {
      const dy = y - a.y, k = between(dy, -0.25, -0.33), top = between(dy, -0.04, 0.045) * 0.45;
      return [[ai, (1 - k) * (1 - top)], [fi, k], [ci, top * (1 - k)]];
    });
    // the shoulder's round only just shows above the torso's slope (bigger, it reads as a pad)
    if (midD) add(sph([0.054 * fw, 0.05 * fw, 0.052 * fw], 12, 8).translate(a.x - s * 0.012, a.y + 0.004, a.z), sleeveColor(0), arm);
    // the hand: palm, fingers together, thumb
    add(cyl(0.025, 0.027, 0.04, 8).translate(w.x, w.y - 0.005, w.z), C.hand, hand);
    add(sph([0.021, 0.05, 0.041], 10, 8).translate(w.x, w.y - 0.055, w.z), C.hand, hand);
    if (midD) {
      add(sph([0.018, 0.045, 0.037], 10, 8).rotateX(0.15).translate(w.x - s * 0.002, w.y - 0.118, w.z - 0.006), C.hand, hand);
      add(cyl(0.0095, 0.0085, 0.05, 6).rotateX(0.5).rotateZ(-s * 0.35).translate(w.x - s * 0.012, w.y - 0.062, w.z - 0.034), C.hand, hand);
    }
  }

  // ---- legs: one lathe each from the hip to the ankle, bending at the knee; shoes
  const legProf = [[0, -0.835], [0.033, -0.83], [0.035, -0.79], [0.042, -0.72], [0.055, -0.62], [0.058, -0.55], [0.052, -0.47], [0.054, -0.43], [0.062, -0.34], [0.072, -0.2], [0.08, -0.08], [0.082, 0.0], [0.07, 0.04], [0, 0.06]];
  for (const [thigh, shin, foot] of [[thighR, shinR, footR], [thighL, shinL, footL]]) {
    const t = wp(thigh), f = wp(foot), ti = idx(thigh), shi = idx(shin);
    const g = lathe(legProf.map(([r, y]) => [r * W, y]), 12, [0, 2, 5, 7, 9, 11, 13]).translate(t.x, t.y, t.z);
    add(g, (x, y) => legColor(y - t.y), null, (x, y) => {
      const dy = y - t.y, k = between(dy, -0.38, -0.48), top = between(dy, 0.0, 0.06) * 0.5;
      return [[ti, (1 - k) * (1 - top)], [shi, k], [hi, top * (1 - k)]];
    });
    const sw = fem ? 0.85 : 1;
    add(sph([0.047 * sw, 0.05 * sw, 0.125 * sw], 10, 8).translate(f.x, 0.05 * sw, f.z - 0.045), C.shoe, foot);
    if (hiD) add(new THREE.BoxGeometry(0.092 * sw, 0.02, 0.255 * sw).translate(f.x, 0.01, f.z - 0.045), C.sole, foot);
  }

  // ---- shells over the body: skirts, a coat's skirts, a tailcoat's tails
  const ti = idx(thighR), tl = idx(thighL), shr = idx(shinR), shl = idx(shinL);
  // a skirt lower down follows the leg on its side, so it swings with a step and drapes over the
  // knees of someone sitting (the hips let go before the shins take a share: at most 4 bones)
  const skirtWeights = (x, y) => {
    if (y > 0.92) return [[hi, 1]];
    const side = clamp(x / (0.2 * W), -1, 1), r = 0.5 + 0.5 * side, l = 0.5 - 0.5 * side;
    const w = clamp((0.92 - y) / 0.4, 0, 1) * 0.8 + 0.2 * clamp((0.52 - y) / 0.1, 0, 1), low = clamp((0.42 - y) / 0.3, 0, 1) * 0.5;
    return [[hi, 1 - w], [ti, w * r * (1 - low)], [tl, w * l * (1 - low)], [shr, w * r * low], [shl, w * l * low]];
  };
  const skirt = (yTop, yHem, rTop, rHem, color, { rows = 8, train = 0, open = 0, flat = 0.8 } = {}) => {
    const g = open ? new THREE.CylinderGeometry(rTop * W, rHem * W, yTop - yHem, q(22, 7), q(rows, 2), true, Math.PI + open / 2, Math.PI * 2 - open)
      : new THREE.CylinderGeometry(rTop * W, rHem * W, yTop - yHem, q(22, 7), q(rows, 2), true);
    g.scale(1, 1, flat).translate(0, (yTop + yHem) / 2, 0.004);
    { // folds: the cloth falls in deep pleats that open toward the hem
      const P = g.attributes.position, nf = midD ? 9 : 5;
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), z = P.getZ(i) - 0.004, a = Math.atan2(x, z), k = 1 + 0.07 * between(yTop - P.getY(i), 0, yTop - yHem) * Math.sin(a * nf + 0.7);
        P.setX(i, x * k); P.setZ(i, z * k + 0.004);
      }
      g.computeVertexNormals();
    }
    if (train) { // the back of the hem lies out along the floor
      const P = g.attributes.position;
      for (let i = 0; i < P.count; i++) { const z = P.getZ(i), k = between(yTop - P.getY(i), (yTop - yHem) * 0.5, yTop - yHem) * clamp(z / (rHem * W * flat), 0, 1); P.setZ(i, z + k * train); P.setY(i, P.getY(i) - k * (yHem - 0.01)); }
      g.computeVertexNormals();
    }
    // ...and the colour darkens in the folds' hollows
    add(g, (x, y, z) => mul(color, (0.84 + 0.16 * between(y, yHem, yTop)) * (0.86 + 0.14 * Math.sin(Math.atan2(x, z - 0.004) * (midD ? 9 : 5) + 0.7))), null, skirtWeights);
  };
  if (wear === 'skirt' || (extra.has('skirt') && wear === 'plain')) skirt(1.0, 0.1, 0.168, 0.27, C.bottom);   // a long skirt to the ankles (most women in 1912)
  else if (wear === 'gown') skirt(1.0, 0.02, 0.16, 0.3, C.top, { train: look.seated ? 0 : 0.25 });
  else if (wear === 'stage') skirt(1.02, 0.02, 0.165, 0.5, C.top, { train: 0.5, rows: 10 });
  else if (wear === 'robe') skirt(1.0, 0.03, 0.175, 0.28, C.top);
  else if (wear === 'flapper') {
    skirt(0.95, 0.42, 0.17, 0.2, C.top, { rows: 4 });
    if (midD) for (const y of [0.62, 0.5]) skirt(y + 0.08, y - 0.06, 0.205, 0.215, mul(C.top, 0.75), { rows: 1 });   // tiers of fringe
  } else if (wear === 'dancer') skirt(0.9, 0.8, 0.17, 0.36, C.top, { rows: 2, flat: 0.9 });
  else if (wear === 'dress50' || wear === 'cardigan') skirt(1.0, 0.36, 0.16, 0.3, wear === 'cardigan' ? C.bottom : C.top, { rows: 5 });
  else if (wear === 'coat') skirt(1.0, 0.5, 0.19, 0.26, C.top, { rows: 4, open: 0.35 });
  if (wear === 'tails') {
    for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.1 * W, 0.5, 0.012, 1, q(4, 1), 1).rotateX(-0.06).translate(s * 0.055 * W, 0.78, 0.112 * W);
      add(g, mul(C.top, 0.85), null, (x, y) => { const w = clamp((0.92 - y) / 0.4, 0, 1) * 0.6; return [[hi, 1 - w], [s > 0 ? ti : tl, w]]; });
    }
  }

  // ---- extras
  if (extra.has('apron')) {
    // A work apron of linen, greyed with use: a skirt from the waist to below the knees, gathered
    // at the waistband into soft folds that open toward the hem, with a pocket; a bib that lies on
    // the chest (shaped to the torso below, not a flat board), on a strap round the neck; the
    // ties hanging at the back. Darker toward the hem, where hands are wiped.
    const L = mul(C.linen, 0.84);
    const fold = (x, z) => Math.sin(Math.atan2(x, -z / 0.72) * 9 + 0.7);
    const ap = new THREE.CylinderGeometry(0.182 * W, 0.224 * W, 0.52, q(30, 8), q(6, 2), true, Math.PI / 2 + 0.3, Math.PI - 0.6);
    {
      const P = ap.attributes.position;
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = Math.atan2(x, -z), d = (0.26 - y) / 0.52;   // d: 0 at the waist, 1 at the hem
        const k = 1 + d * (0.04 * Math.sin(a * 9 + 0.7) + 0.012 * Math.sin(a * 23 + 2.1));
        P.setX(i, x * k); P.setZ(i, z * k);
      }
    }
    ap.scale(1, 1, 0.72).translate(0, 0.76, -0.004); ap.computeVertexNormals();
    add(ap, (x, y, z) => {
      if (y > 0.985) return mul(L, 0.8);                                                   // the waistband
      const d = between(1.0, y, 0.5), ax = Math.abs(x);
      let c = mul(L, (0.8 + 0.2 * between(y, 0.5, 0.98)) * (1 - 0.1 * d * (0.5 - 0.5 * fold(x, z))));
      if (y > 0.76 && y < 0.88 && ax < 0.075 && (y > 0.868 || ax > 0.063)) c = mul(c, 0.78);   // the pocket's seams
      return c;
    }, null, (x, y) => {
      if (y > 0.92) return [[hi, 1]];
      const w = clamp((0.92 - y) / 0.4, 0, 1) * 0.85, side = clamp(x / (0.18 * W), -1, 1);
      return [[hi, 1 - w], [ti, w * (0.5 + 0.5 * side)], [tl, w * (0.5 - 0.5 * side)]];
    });
    // the bib: a grid laid on the front of the torso (the same profile and flattening as above)
    const front = (x, y) => {
      let k = 1; while (k < prof.length - 1 && prof[k][1] < y) k++;
      const [r0, y0] = prof[k - 1], [r1, y1] = prof[k], r = (r0 + (r1 - r0) * clamp((y - y0) / (y1 - y0), 0, 1)) * W;
      let z = Math.sqrt(Math.max(r * r - x * x, 0)) * 0.64;
      if (build === 'heavy') z *= 1 + 0.32 * Math.exp(-(((y - 1.08) / 0.11) ** 2));
      if (fem) z *= 1 + 0.28 * Math.exp(-(((y - 1.24) / 0.065) ** 2));
      return z;
    };
    const bib = new THREE.PlaneGeometry(1, 1, q(6, 2), q(8, 2)).rotateY(Math.PI), BP = bib.attributes.position;   // (facing -z, out of the chest)
    for (let i = 0; i < BP.count; i++) {
      const u = BP.getX(i), v = BP.getY(i) + 0.5, y = 1.02 + v * 0.27, x = u * W * (0.2 - 0.03 * v);   // narrower toward the top
      BP.setXYZ(i, x, y, -(front(x, y) + 0.007));
    }
    bib.computeVertexNormals();
    add(bib, (x, y) => mul(L, 1.04 - 0.08 * between(y, 1.25, 1.05)), null, (x, y) => (y < 1.2 ? [[si, 1]] : [[ci, 1]]));
    if (midD) {
      // the strap from the bib's corners round the back of the neck, and the ties at the back
      const band = (a, b, w, color, bone) => {
        const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
        const g = new THREE.BoxGeometry(w, len, 0.005).translate(0, len / 2, 0);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(A.x, A.y, A.z);
        add(g, color, bone);
      };
      for (const sx of [-1, 1]) {
        const x0 = sx * 0.085 * W;
        // up the chest on its surface, over the collarbone, round the back of the neck
        const x1 = sx * 0.07 * W, x2 = sx * 0.06;
        const pts = [[x0, 1.285, -(front(x0, 1.285) + 0.006)], [x1, 1.39, -(front(x1, 1.39) + 0.006)], [x2, 1.445, -0.035], [x2 + sx * 0.004, 1.455, 0.02], [sx * 0.025, 1.44, 0.064]];
        for (let k = 0; k + 1 < pts.length; k++) band(pts[k], pts[k + 1], 0.02, mul(L, 0.92), chest);
        band([sx * 0.02, 1.0, 0.11 * W], [sx * 0.05, 0.72, 0.125 * W], 0.024, mul(L, 0.9), hips);
      }
      add(sph([0.03, 0.02, 0.012], 8, 5).translate(0, 1.0, 0.112 * W), mul(L, 0.85), hips);   // the knot
    }
  }
  if (extra.has('bag')) {
    add(new THREE.BoxGeometry(0.07, 0.18, 0.22).translate(-0.205 * W, 0.94, 0.02), C.leather, hips);
    add(new THREE.BoxGeometry(0.074, 0.07, 0.224).translate(-0.205 * W, 1.005, 0.02), mul(C.leather, 0.8), hips);
    // the strap across the chest and back, from the right shoulder to the left hip
    for (const z of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.03, 0.62, 0.006).rotateZ(-0.5).translate(-0.02, 1.2, z * (0.118 * W));
      add(g, mul(C.leather, 0.7), null, (x, y) => (y > 1.2 ? [[ci, 1]] : [[si, 1]]));
    }
  }
  if (props) {
    // the cane: placed every frame between the hand and the floor (see Figure._props)
    if (extra.has('cane')) {
      add(cyl(0.011, 0.013, 0.84, 8).translate(0, -0.42, 0), C.wood, cane);
      add(new THREE.TorusGeometry(0.035, 0.011, 6, 10, Math.PI).rotateY(Math.PI / 2).translate(0, 0, -0.035), C.wood, cane);
    }
    // a stool, for sitting where there is no seat (hidden when there is one)
    add(cyl(0.165, 0.16, 0.035, 18).translate(0, 0.433, 0), C.wood, stool);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.3;
      add(cyl(0.016, 0.019, 0.43, 6).rotateX(Math.sin(a) * 0.12).rotateZ(-Math.cos(a) * 0.12).translate(Math.cos(a) * 0.12, 0.208, Math.sin(a) * 0.12), mul(C.wood, 0.8), stool);
    }
  }

  // ---- one geometry: positions, normals, colours, the tint mark and the bone weights of every corner
  const geo = assemble(parts, S, R);
  for (const b of list) b.position.multiplyScalar(S);
  const bones = { root, hips, spine, chest, head, eyeR, eyeL, mouth, armR, foreR, handR, armL, foreL, handL, thighR, shinR, footR, thighL, shinL, footL, cane, stool };
  // a child's head is big for their height (a 1.2 m child's head is nearly an adult's)
  const headK = 1 + clamp((1.5 - S * REF) * 0.55, 0, 0.25);
  return { geo, bones, list, S, W, stoop, hasCane: extra.has('cane'), age, headK, drowned, seed };
}

// Parts into one skinned geometry. Big pieces first: an echo is drawn in one pass that keeps
// depth, so what is drawn first hides what lies inside it (with the large shells first, the joints
// and the skull under the hair stay unseen instead of glowing through as rings).
// parts: { geo, color: (x, y, z) => rgb[a] | rgb[a] | null (the geo's own colours), weights }.
export function assemble(parts, S = 1, R = Math.random) {
  for (const p of parts) { p.geo.computeBoundingSphere(); p.r = p.geo.boundingSphere.radius; }
  parts.sort((a, b) => b.r - a.r);
  const geos = parts.map((p) => (p.geo.index ? p.geo.toNonIndexed() : p.geo));
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), tint = new Float32Array(n), si4 = new Uint16Array(n * 4), sw4 = new Float32Array(n * 4);
  let o = 0;
  geos.forEach((g, gi) => {
    const P = g.attributes.position, N = g.attributes.normal, K = g.attributes.color, part = parts[gi];
    const shade = 0.97 + 0.06 * R();     // no two pieces of cloth quite the same
    for (let i = 0; i < P.count; i++, o++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      pos[o * 3] = x * S; pos[o * 3 + 1] = y * S; pos[o * 3 + 2] = z * S;
      nor.set([N.getX(i), N.getY(i), N.getZ(i)], o * 3);
      const c = part.color === null ? [K.getX(i), K.getY(i), K.getZ(i)] : typeof part.color === 'function' ? part.color(x, y, z) : part.color;
      col[o * 3] = c[0] * shade; col[o * 3 + 1] = c[1] * shade; col[o * 3 + 2] = c[2] * shade;
      tint[o] = c[3] || 0;
      const ws = part.weights(x, y, z).filter(([, w]) => w > 1e-4).slice(0, 4);
      const sum = ws.reduce((s, [, w]) => s + w, 0) || 1;
      ws.forEach(([b, w], k) => { si4[o * 4 + k] = b; sw4[o * 4 + k] = w / sum; });
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('hsTint', new THREE.BufferAttribute(tint, 1));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si4, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw4, 4));
  return geo;
}

// ------------------------------------------------------------------------------- frozen poses
// The Deep's people hold one pose for ever. Each sets the bones of a body at rest (rotations in
// radians: on an arm or leg +x swings it forward, on the spine and head -x bends forward; +y turns
// the face to their left; on the right arm +z lifts it out to the side, on the left arm -z).
const sitLegs = (B, S, seat) => {
  const L1 = 0.43 * S, L2 = 0.395 * S, hipY = seat + 0.075 * S;
  B.hips.position.y = hipY;
  const a = Math.acos(clamp((hipY - (0.07 * S + L2 * Math.cos(0.2))) / L1, -0.6, 0.27));
  const kneeY = hipY - L1 * Math.cos(a), b = Math.acos(clamp((kneeY - 0.07 * S) / L2, 0.2, 1));
  for (const [th, sh, ft, s] of [[B.thighR, B.shinR, B.footR, 1], [B.thighL, B.shinL, B.footL, -1]]) { th.rotation.x = a; th.rotation.z = s * 0.06; sh.rotation.x = b - a; ft.rotation.x = -b * 0.6; }
};
// gait: +1 and -1 are the two halves of its scuttle (the right arm and left knee forward, then the others)
const crawlPose = (B, S, gait) => {
  B.hips.position.y = 0.52 * S;
  B.spine.rotation.x = -1.32; B.chest.rotation.x = -0.18;
  B.thighR.rotation.set(0.12 + 0.22 * gait, 0, 0.32); B.thighL.rotation.set(0.12 - 0.22 * gait, 0, -0.32);
  B.shinR.rotation.x = B.shinL.rotation.x = -1.55; B.footR.rotation.x = B.footL.rotation.x = 0.7;
  B.armR.rotation.set(1.62 + 0.3 * gait, 0, 0.62); B.foreR.rotation.x = 0.55;
  B.armL.rotation.set(1.62 - 0.3 * gait, 0, -0.62); B.foreL.rotation.x = 0.55;
  B.handR.rotation.x = B.handL.rotation.x = -0.9;
  B.head.rotation.set(0.25, Math.PI, 0.3);
};
const lap = (B) => { for (const [arm, fore, hand, s] of [[B.armR, B.foreR, B.handR, 1], [B.armL, B.foreL, B.handL, -1]]) { arm.rotation.x = 0.32; arm.rotation.z = s * 0.1; fore.rotation.x = 1.0; fore.rotation.y = -s * 0.25; hand.rotation.x = -0.25; } };
export const POSES = {
  stand(B) { B.armR.rotation.z = 0.07; B.armL.rotation.z = -0.07; B.foreR.rotation.x = B.foreL.rotation.x = 0.12; },
  // in a theatre seat: hands in the lap, eyes on the stage
  sit(B, S) { sitLegs(B, S, 0.47); lap(B); B.spine.rotation.x = -0.04; },
  // bolt upright, chin up, hands on the knees: the ones that watch
  sitStiff(B, S) { sitLegs(B, S, 0.47); lap(B); B.armR.rotation.x = B.armL.rotation.x = 0.5; B.foreR.rotation.x = B.foreL.rotation.x = 0.75; B.spine.rotation.x = 0.03; B.head.rotation.x = 0.1; },
  // the head sunk on the chest, as if asleep; the only one that does not watch
  sitBowed(B, S) { sitLegs(B, S, 0.47); lap(B); B.spine.rotation.x = -0.18; B.chest.rotation.x = -0.15; B.head.rotation.x = -0.7; B.head.rotation.z = 0.15; B.foreR.rotation.x = B.foreL.rotation.x = 0.7; },
  // turned the wrong way round in its seat: the body twisted right round over the seat's back, one
  // arm hooked over it, the head further round still, looking back at whoever swims in behind
  sitTurned(B, S) { sitLegs(B, S, 0.47); lap(B); B.spine.rotation.y = 0.45; B.chest.rotation.y = 0.85; B.head.rotation.y = 1.55; B.head.rotation.x = 0.12; B.armR.rotation.set(0.25, 0, 0.55); B.foreR.rotation.x = 1.35; B.armL.rotation.set(-0.2, 0, -0.1); },
  // standing in the aisle with its back to you: the shoulders up, the head hung forward and over,
  // the long arms down at its sides
  standBack(B) { B.spine.rotation.x = -0.12; B.chest.rotation.x = -0.12; B.head.rotation.set(-0.55, 0, 0.42); B.armR.rotation.set(0.05, 0, 0.04); B.armL.rotation.set(-0.04, 0, -0.05); B.foreR.rotation.x = 0.1; B.foreL.rotation.x = 0.06; B.footR.rotation.x = B.footL.rotation.x = 0.35; },
  cello(B, S) {
    sitLegs(B, S, 0.47); B.thighR.rotation.z = 0.3; B.thighL.rotation.z = -0.3;
    B.armL.rotation.set(0.95, 0, -0.35); B.foreL.rotation.set(1.3, 0.3, 0); B.handL.rotation.x = -0.4;
    B.armR.rotation.set(0.6, 0, 0.45); B.foreR.rotation.set(0.9, 0.7, 0);
    B.spine.rotation.x = -0.08; B.head.rotation.set(-0.15, 0.25, 0.08);
  },
  violin(B, S) {
    sitLegs(B, S, 0.47); lap(B);
    B.armL.rotation.set(1.25, 0, -0.35); B.foreL.rotation.set(1.1, 0.6, 0);
    B.armR.rotation.set(0.95, 0, 0.65); B.foreR.rotation.set(1.35, -0.2, 0);
    B.head.rotation.set(-0.12, 0.38, 0.28);
  },
  piano(B, S) {
    sitLegs(B, S, 0.47); B.spine.rotation.x = -0.14; B.chest.rotation.x = -0.06; B.head.rotation.x = 0.12;
    for (const [arm, fore, hand, s] of [[B.armR, B.foreR, B.handR, 1], [B.armL, B.foreL, B.handL, -1]]) { arm.rotation.set(0.7, 0, s * 0.12); fore.rotation.set(0.7, -s * 0.2, 0); hand.rotation.x = -0.35; }
  },
  // the conductor, the baton up for a beat that never comes down
  conduct(B) {
    B.spine.rotation.x = -0.05; B.head.rotation.x = 0.12;
    B.armR.rotation.set(2.1, 0, 0.45); B.foreR.rotation.set(0.35, 0, 0); B.handR.rotation.x = 0.3;
    B.armL.rotation.set(1.35, 0, -0.55); B.foreL.rotation.set(0.6, 0, 0); B.handL.rotation.x = -0.7;
    B.thighR.rotation.z = 0.04; B.thighL.rotation.z = -0.04;
  },
  // the soprano, arms flung up and out, the last note held for a century
  sing(B) {
    B.chest.rotation.x = 0.1; B.head.rotation.x = 0.38;
    B.armR.rotation.set(0.35, 0, 2.15); B.foreR.rotation.x = 0.25; B.handR.rotation.x = -0.3;
    B.armL.rotation.set(0.35, 0, -2.15); B.foreL.rotation.x = 0.25; B.handL.rotation.x = -0.3;
  },
  // the chorus: hands clasped in front, faces up
  chorus(B) {
    B.head.rotation.x = 0.18;
    for (const [arm, fore, s] of [[B.armR, B.foreR, 1], [B.armL, B.foreL, -1]]) { arm.rotation.set(0.42, 0, -s * 0.1); fore.rotation.set(1.25, s * 0.55, 0); }
  },
  // the rock crowd of 1974: both arms thrown up for the encore, the head back
  rock(B) {
    B.chest.rotation.x = 0.08; B.head.rotation.x = 0.42;
    B.armR.rotation.set(0.25, 0, 2.7); B.foreR.rotation.x = 0.35; B.handR.rotation.x = -0.2;
    B.armL.rotation.set(0.25, 0, -2.6); B.foreL.rotation.x = 0.45; B.handL.rotation.x = -0.2;
  },
  // one fist up, the other arm hanging, the head on one side
  fist(B) {
    B.head.rotation.set(0.3, 0, 0.18);
    B.armR.rotation.set(0.4, 0, 2.5); B.foreR.rotation.x = 0.7; B.handR.rotation.x = -0.4;
    B.armL.rotation.z = -0.1; B.foreL.rotation.x = 0.2;
  },
  // a kick-line dancer of the 1920s, one leg high, arms out
  dance(B, S) {
    B.thighR.rotation.x = 1.35; B.shinR.rotation.x = -0.1; B.footR.rotation.x = 0.5;
    B.thighL.rotation.x = -0.05; B.hips.position.y = 0.94 * S;
    B.armR.rotation.set(0.1, 0, 1.35); B.foreR.rotation.x = 0.25;
    B.armL.rotation.set(0.1, 0, -1.35); B.foreL.rotation.x = 0.25;
    B.chest.rotation.x = 0.06; B.head.rotation.set(0.12, -0.2, 0);
  },
  // ---- the hunting anomalies (src/actors/anomalies.js)
  // both arms out toward you, the head on one side: the last thing you see
  reach(B) {
    B.spine.rotation.x = -0.08; B.head.rotation.set(-0.22, 0.1, 0.24);
    B.armR.rotation.set(1.38, 0, 0.02); B.foreR.rotation.x = 0.18; B.handR.rotation.x = -0.15;
    B.armL.rotation.set(1.3, 0, -0.06); B.foreL.rotation.x = 0.28; B.handL.rotation.x = -0.25;
    B.footR.rotation.x = B.footL.rotation.x = 0.45;
  },
  // risen from its seat and drifting after you: limp arms, the head lolled, toes hanging down
  follow(B) {
    B.chest.rotation.z = 0.07; B.head.rotation.set(-0.34, 0.12, -0.28);
    B.armR.rotation.z = 0.04; B.armL.rotation.z = -0.03; B.foreR.rotation.x = 0.08; B.foreL.rotation.x = 0.16;
    B.thighR.rotation.x = 0.1; B.shinR.rotation.x = -0.18; B.footR.rotation.x = B.footL.rotation.x = 0.55;
  },
  // on hands and knees, spread like a spider, the head turned right round on its neck. It is drawn
  // upside down on what is above you, so the twisted face looks down at you.
  crawl(B, S) { crawlPose(B, S, 1); },
  crawl2(B, S) { crawlPose(B, S, -1); },
  // a marionette with no one at the strings: limp, toes down, the head lolled over
  puppet(B) {
    B.footR.rotation.x = 0.7; B.footL.rotation.x = 0.6;
    B.thighR.rotation.x = 0.25; B.shinR.rotation.x = -0.35; B.thighL.rotation.x = -0.08;
    B.armR.rotation.set(0.15, 0, 0.75); B.foreR.rotation.x = 0.7; B.handR.rotation.x = 0.6;
    B.armL.rotation.set(-0.1, 0, -0.55); B.foreL.rotation.x = 0.4; B.handL.rotation.x = 0.5;
    B.spine.rotation.z = 0.08; B.head.rotation.set(-0.3, 0.1, 0.5);
  },
};

// The drowned are people, but not quite any more: arms a little too long (the elbow and the wrist
// each a few centimetres further out, the skinned sleeve stretching to follow), a neck too long, the
// shoulders hunched up round it, and the head tilted further over than a living neck would hold it.
// Nothing you could point to at first; the whole hall of them reads as wrong.
function wrong(B, S, seed) {
  const R = rng(seed * 7 + 3);
  for (const [fore, hand] of [[B.foreR, B.handR], [B.foreL, B.handL]]) { fore.position.y *= 1.1; hand.position.y *= 1.14; }
  B.head.position.y += 0.032 * S;
  B.armR.position.y += 0.016 * S; B.armL.position.y += 0.016 * S;
  B.armR.position.x *= 0.94; B.armL.position.x *= 0.94;
  B.chest.rotation.x -= 0.1; B.head.rotation.x += 0.08;
  B.head.rotation.z += (R() < 0.5 ? -1 : 1) * (0.16 + 0.2 * R());
}

// A body posed and frozen: the skinning done once, here, into a plain geometry (no bones to
// update, so hundreds can be drawn as instances). Returns { geo, pivot, bones }: geo has position,
// normal, color, and for the Deep's shader (withFigure) hsPivot (the neck's pivot after the pose)
// and hsPart (x: how much the corner belongs to the head, y: the tint mark). `at`: where the
// figure's origin lies in pose space (a seated one's origin is under the seat's front edge).
export function bake(body, pose, { at = [0, 0, 0] } = {}) {
  const B = body.bones, list = body.list, S = body.S;
  B.root.updateMatrixWorld(true);
  const inv = list.map((b) => b.matrixWorld.clone().invert());
  B.hips.position.y = 0.94 * S;
  (POSES[pose] || POSES.stand)(B, S);
  if (body.drowned) wrong(B, S, body.seed);
  B.root.position.set(-at[0], -at[1], -at[2]);
  B.root.updateMatrixWorld(true);
  const M = list.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, inv[i]));
  const N = M.map((m) => new THREE.Matrix3().getNormalMatrix(m));
  const g = body.geo, P = g.attributes.position, Nr = g.attributes.normal, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, T = g.attributes.hsTint;
  const n = P.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), part = new Float32Array(n * 2), pv = new Float32Array(n * 3);
  const headSet = new Set(['head', 'eyeR', 'eyeL', 'mouth'].map((k) => list.indexOf(B[k])));
  const pivot = new THREE.Vector3().setFromMatrixPosition(B.head.matrixWorld);
  const v = new THREE.Vector3(), w = new THREE.Vector3(), acc = new THREE.Vector3(), nac = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    acc.set(0, 0, 0); nac.set(0, 0, 0);
    let hw = 0;
    for (let k = 0; k < 4; k++) {
      const wt = SW.getComponent(i, k); if (wt <= 0) continue;
      const bi = SI.getComponent(i, k);
      v.fromBufferAttribute(P, i).applyMatrix4(M[bi]); acc.addScaledVector(v, wt);
      w.fromBufferAttribute(Nr, i).applyMatrix3(N[bi]); nac.addScaledVector(w, wt);
      if (headSet.has(bi)) hw += wt;
    }
    nac.normalize();
    pos.set([acc.x, acc.y, acc.z], i * 3); nor.set([nac.x, nac.y, nac.z], i * 3);
    part[i * 2] = hw; part[i * 2 + 1] = T ? T.getX(i) : 0;
    pv.set([pivot.x, pivot.y, pivot.z], i * 3);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', g.attributes.color.clone());
  out.setAttribute('hsPivot', new THREE.BufferAttribute(pv, 3));
  out.setAttribute('hsPart', new THREE.BufferAttribute(part, 2));
  return { geo: out, pivot, bones: B };
}

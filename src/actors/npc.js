// The people of Hollow Spring, drawn: the townsfolk who stayed, and the echoes of 1912.
//
// Every person is built by code from a `look` (see src/game/dialogue.js for where it comes from):
//   { age: 'young' | 'adult' | 'old', build: 'slight' | 'average' | 'heavy', height: 1.7 (m),
//     skin: '#c8a08a', hair: '#d8d4cc' or null (bald), top: '#5a4a3a', bottom: '#3a3530',
//     hat: 'none' | 'cap' | 'hat' | 'scarf', extra: ['apron', 'glasses', 'cane', 'beard', 'bag', 'gloves', 'skirt'] }
// and stands in one of four poses:
//   stand   upright, arms at the sides (a cane, if any, in the right hand)
//   sit     on whatever seat is under their hips (a bench, a step, a low wall 0.12-0.75 m above
//           `pos`, which is the floor under their FEET); with none there they bring a small stool
//   lean    back against something about 0.25 m behind them (a wall, a pillar), arms folded
//   work    bent a little over their hands, which keep busy about 0.95 m high and 0.4 m in front
//           (put a counter, a table or a crate there)
//
// A townsperson is ONE skinned mesh with one material coloured per vertex (one draw call; its
// shadow in the sun one more) and a soft contact shadow on the floor (one more): at most 3.
// They breathe, shift their weight, blink, turn head and eyes to you when you come within a few
// metres, nod and move their lips while they speak.
//
// An echo figure is the same body in warm light: additive, brighter at its edges, shimmering
// slowly, with motes of light drifting up around it. Two draw calls (the body, the motes), no
// shadow and no light of its own (the number of lights stays the same; see AGENTS.md).
//
// Figure space: feet at y = 0, facing -z. Sizes are a real person's: everything below is drawn for
// a 1.70 m person and scaled to the look's height.
import * as THREE from 'three';
import { patchStandard } from '../engine/materials.js';
import { raycast } from '../physics/capsule.js';
import { TUNING } from '../tuning.js';
import { clamp, damp, lerp, smoothstep, rng } from '../util.js';

const T = TUNING.talk;
const REF = 1.70;
const DOWN = new THREE.Vector3(0, -1, 0);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _hit = { distance: 0, point: new THREE.Vector3(), ny: 0 };
const Y_UP = new THREE.Vector3(0, 1, 0);

// a stable number from an id, so a person looks the same every time the game starts
export function seedOf(id) { let h = 2166136261; for (const c of String(id)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

const lin = (hex, fallback) => { const c = new THREE.Color(); try { c.set(hex || fallback); } catch (e) { c.set(fallback); } return [c.r, c.g, c.b]; };
const mul = (c, k) => c.map((v, i) => v * (Array.isArray(k) ? k[i] : k));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const ARM_Y = 0.125;   // the shoulder joint above the chest bone: 1.365 m on a 1.70 m person
const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));   // an angle the short way round

// ------------------------------------------------------------------------------- the body
// Returns { geo, bones, list, seatY } for a look: geometry in figure space with colours, bone
// indices and weights, and the bones (not yet bound). Built like the Attendant: simple shapes,
// each fixed to one bone (or shared between two where cloth bends), merged into one geometry.
export function buildBody(look = {}, seed = 1) {
  const R = rng(seed);
  const age = look.age || 'adult', build = look.build || 'average';
  const S = clamp(look.height || (age === 'young' ? 1.66 : age === 'old' ? 1.64 : 1.72), 1.2, 2.1) / REF;
  const W = build === 'slight' ? 0.88 : build === 'heavy' ? 1.17 : 1;          // widths
  const extra = new Set(look.extra || []);
  const C = {
    skin: lin(look.skin, '#c8a08a'), top: lin(look.top, '#5a4a3a'), bottom: lin(look.bottom, '#3a3530'),
    shoe: lin(null, R() < 0.5 ? '#2b2119' : '#1d1a18'), sole: [0.012, 0.01, 0.009],
    iris: lin(null, R.pick(['#4a3424', '#3a2a1e', '#56604f', '#4d5a66'])), white: [0.5, 0.47, 0.43],
    metal: [0.03, 0.028, 0.026], leather: lin(null, '#5a3e28'), wood: lin(null, '#6b4f35'), linen: lin(null, '#cfc6b2'),
  };
  C.hair = look.hair ? lin(look.hair, '#3a2e24') : null;
  C.brow = C.hair ? mul(C.hair, 0.8) : age === 'old' ? [0.35, 0.34, 0.32] : mul(C.skin, 0.35);
  C.lips = mul(C.skin, [0.82, 0.6, 0.58]);
  C.hand = extra.has('gloves') ? lin(null, '#3a2a20') : C.skin;
  C.hat = look.hat === 'scarf' ? mix(C.top, [0.55, 0.5, 0.42], 0.45) : mul(mix(C.bottom, C.top, 0.4), 0.85);
  C.collar = mix(C.top, [0.7, 0.68, 0.62], 0.25);
  const tucked = R() < 0.5;           // a shirt tucked in at a belt, or a jumper over the hips
  const short = !C.hair || R() < 0.6; // short hair (ears show) or longer, gathered in a bun
  const stoop = age === 'old' ? 1 : 0;

  // bones, in reference units (positions relative to their parents)
  const bone = (name, x, y, z, parent) => { const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); if (parent) parent.add(b); return b; };
  const sx = 0.168 + 0.07 * (W - 1), hx = 0.09 * W;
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

  const parts = [];   // { geo, color(x, y, z) | rgb, weights(x, y, z) -> [[bone, w], ...] }
  const add = (geo, color, b, weights = null) => { parts.push({ geo, color, weights: weights || (() => [[idx(b), 1]]) }); return geo; };
  const sph = (r, ws = 14, hs = 10) => new THREE.SphereGeometry(1, ws, hs).scale(r[0], r[1], r[2]);
  const cyl = (rt, rb, h, seg = 12, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
  const between = (y, a, b) => clamp((y - a) / (b - a), 0, 1);

  // ---- the torso: one lathe from the hips to the neck, flatter front to back
  const prof = [[0, 0.80], [0.1, 0.805], [0.15, 0.83], [0.168, 0.88], [0.172, 0.95], [0.158, 1.03], [0.155, 1.1], [0.165, 1.2], [0.176, 1.29], [0.172, 1.36], [0.14, 1.415], [0.075, 1.452], [0, 1.465]];
  const torso = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r * W, y)), 22);
  { // flatter front to back; a belly for a heavy build, a slight hollow of the back
    const P = torso.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const y = P.getY(i); let z = P.getZ(i) * 0.64;
      if (z < 0 && build === 'heavy') z *= 1 + 0.32 * Math.exp(-(((y - 1.08) / 0.11) ** 2));
      if (z > 0) z *= 1 - 0.06 * Math.exp(-(((y - 1.05) / 0.08) ** 2));
      P.setZ(i, z);
    }
    torso.computeVertexNormals();
  }
  const hem = tucked ? 0.985 : 0.875;
  const torsoColor = (x, y) => {
    if (y < hem) return mul(C.bottom, 0.9 + 0.1 * between(y, 0.8, 0.95));
    if (tucked && y < 1.005) return mul(C.leather, 0.55);                         // a belt
    return mul(C.top, 0.86 + 0.14 * between(y, hem, 1.3));                        // a little darker toward the hem
  };
  const hi = idx(hips), si = idx(spine), ci = idx(chest);
  add(torso, torsoColor, null, (x, y) => {
    if (y < 0.99) return [[hi, 1]];
    if (y < 1.1) { const k = between(y, 0.99, 1.1); return [[hi, 1 - k], [si, k]]; }
    if (y < 1.2) return [[si, 1]];
    if (y < 1.3) { const k = between(y, 1.2, 1.3); return [[si, 1 - k], [ci, k]]; }
    return [[ci, 1]];
  });
  // a collar, and the neck in it
  add(cyl(0.064 * W, 0.075 * W, 0.035, 16).translate(0, 1.448, 0.004), C.collar, chest);
  add(cyl(0.047, 0.052, 0.14, 12).translate(0, 1.48, 0.008), C.skin, null, (x, y) => { const k = between(y, 1.44, 1.52); return [[ci, 1 - k], [idx(head), k]]; });

  // ---- the head: skull, jaw, ears, nose, eyes under their lids, brows, lips
  const hd = (geo, color) => add(geo, color, head);
  hd(sph([0.076, 0.1, 0.095], 18, 14).translate(0, 1.6, 0.005), C.skin);
  hd(sph([0.06, 0.052, 0.07], 16, 10).translate(0, 1.527, -0.022), C.skin);
  for (const s of [-1, 1]) hd(sph([0.012, 0.028, 0.019], 8, 6).translate(s * 0.077, 1.595, 0.01), mul(C.skin, [1, 0.9, 0.88]));
  hd(sph([0.0115, 0.026, 0.016], 8, 6).rotateX(-0.3).translate(0, 1.583, -0.091), C.skin);
  hd(sph([0.0105, 0.0095, 0.0105], 8, 6).translate(0, 1.565, -0.1), mul(C.skin, [1, 0.92, 0.9]));
  for (const [b, s] of [[eyeR, 1], [eyeL, -1]]) {
    const e = wp(b);
    add(sph([0.0112, 0.0112, 0.0112], 10, 8).translate(e.x, e.y, e.z), C.white, b);
    add(sph([0.0062, 0.0062, 0.004], 8, 6).translate(e.x, e.y, e.z - 0.0092), C.iris, b);
    // the lids: a cap of skin over the top of the eye, so a blink reads as the lid coming down,
    // and a lower one, so only an almond of the eye shows (a whole round eye stares)
    hd(new THREE.SphereGeometry(0.0124, 10, 4, 0, Math.PI * 2, 0, Math.PI * 0.42).translate(e.x, e.y + 0.0006, e.z), mul(C.skin, 0.94));
    hd(new THREE.SphereGeometry(0.0122, 10, 3, 0, Math.PI * 2, Math.PI * 0.7, Math.PI * 0.3).translate(e.x, e.y, e.z), mul(C.skin, 0.97));
    hd(new THREE.BoxGeometry(0.033, 0.0065, 0.012).rotateZ(s * -0.12).translate(s * 0.034, 1.629, -0.083), C.brow);
  }
  add(sph([0.022, 0.0058, 0.009], 10, 6).translate(0, 1.535, -0.088), C.lips, mouth);
  add(new THREE.BoxGeometry(0.03, 0.0022, 0.004).translate(0, 1.5352, -0.0965), mul(C.lips, 0.35), mouth);

  // ---- hair, beard, hat
  if (C.hair && look.hat !== 'scarf') {
    // a shell over the skull, cut along a hairline: high over the forehead, over or behind the
    // ears, low at the nape
    const shell = new THREE.SphereGeometry(1, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.7);
    const rx = 0.0815, ry = 0.106, rz = 0.1, cy = 1.6, cz = 0.007;
    const line = (phi) => { // phi: 0 in front, PI at the back
      const ear = short ? 0.024 : -0.035;
      if (phi < 0.55) return lerp(0.046, 0.04, phi / 0.55);
      if (phi < 1.35) return lerp(0.04, ear, (phi - 0.55) / 0.8);
      if (phi < 1.9) return ear;
      return lerp(ear, -0.072, smoothstep(1.9, 2.6, phi));
    };
    const P = shell.attributes.position;
    for (let i = 0; i < P.count; i++) {
      let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      const phi = Math.atan2(Math.abs(x), -z), minY = line(phi) / ry;
      if (y < minY) { const k = Math.sqrt(Math.max(0, 1 - minY * minY)) / Math.max(1e-4, Math.hypot(x, z)); x *= k; z *= k; y = minY; }
      P.setXYZ(i, x * rx, y * ry + cy, z * rz + cz);
    }
    shell.computeVertexNormals();
    hd(shell, (x, y) => mul(C.hair, 0.82 + 0.18 * between(y, 1.55, 1.7)));
    if (!short) hd(sph([0.045, 0.04, 0.04], 10, 8).translate(0, 1.64, 0.098), mul(C.hair, 0.9));
  }
  if (extra.has('beard')) {
    const bc = C.hair || [0.42, 0.41, 0.39];
    hd(new THREE.SphereGeometry(1, 16, 8, Math.PI, Math.PI, Math.PI * 0.5, Math.PI * 0.45).scale(0.066, 0.064, 0.078).translate(0, 1.55, -0.016), mul(bc, 0.9));
    hd(new THREE.BoxGeometry(0.046, 0.01, 0.012).translate(0, 1.548, -0.094), bc);
  }
  if (look.hat === 'cap') {
    hd(new THREE.SphereGeometry(1, 18, 6, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.094, 0.05, 0.105).translate(0, 1.672, 0.0), C.hat);
    hd(cyl(0.088, 0.088, 0.03, 18).translate(0, 1.66, 0.005), mul(C.hat, 0.9));
    hd(new THREE.CylinderGeometry(0.075, 0.075, 0.006, 14, 1, false, Math.PI / 2, Math.PI).scale(1, 1, 0.75).rotateX(0.12).translate(0, 1.652, -0.07), mul(C.hat, 0.8));
  } else if (look.hat === 'hat') {
    hd(cyl(0.156, 0.156, 0.008, 24).scale(1, 1, 1.06).translate(0, 1.664, 0.004), C.hat);
    hd(cyl(0.078, 0.086, 0.1, 18).translate(0, 1.716, 0.004), C.hat);
    hd(cyl(0.088, 0.088, 0.022, 18).translate(0, 1.68, 0.004), mul(C.hat, 0.45));
  } else if (look.hat === 'scarf') {
    // a headscarf: over the hair and the sides of the face, tied under the chin
    const shell = new THREE.SphereGeometry(1, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.8);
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
  if (extra.has('glasses')) {
    for (const s of [-1, 1]) {
      hd(new THREE.TorusGeometry(0.0165, 0.0017, 4, 16).translate(s * 0.032, 1.607, -0.095), C.metal);
      hd(new THREE.BoxGeometry(0.0025, 0.0025, 0.095).translate(s * 0.074, 1.612, -0.05), C.metal);
    }
    hd(new THREE.BoxGeometry(0.015, 0.0025, 0.0025).translate(0, 1.611, -0.097), C.metal);
  }

  // ---- arms: a round shoulder, sleeves to the wrist, a cuff, hands (palm, fingers, thumb)
  for (const [arm, fore, hand, s] of [[armR, foreR, handR, 1], [armL, foreL, handL, -1]]) {
    const a = wp(arm), f = wp(fore), w = wp(hand);
    // the shoulder's round only just shows above the torso's slope (bigger, it reads as a pad)
    add(sph([0.054 * W, 0.05 * W, 0.052 * W], 12, 8).translate(a.x - s * 0.012, a.y + 0.004, a.z), mul(C.top, 0.97), arm);
    add(cyl(0.052 * W, 0.046 * W, 0.3, 12).translate(a.x, (a.y + f.y) / 2, a.z), C.top, arm);
    add(sph([0.046 * W, 0.046 * W, 0.046 * W], 10, 8).translate(f.x, f.y, f.z), C.top, fore);
    add(cyl(0.045 * W, 0.037 * W, 0.25, 12).translate(f.x, f.y - 0.125, f.z), C.top, fore);
    add(cyl(0.041 * W, 0.041 * W, 0.025, 12).translate(f.x, w.y + 0.012, f.z), mul(C.top, 0.8), fore);
    add(cyl(0.025, 0.027, 0.04, 8).translate(w.x, w.y - 0.005, w.z), C.hand, hand);
    add(sph([0.021, 0.05, 0.041], 10, 8).translate(w.x, w.y - 0.055, w.z), C.hand, hand);
    add(sph([0.018, 0.045, 0.037], 10, 8).rotateX(0.15).translate(w.x - s * 0.002, w.y - 0.118, w.z - 0.006), C.hand, hand);
    add(cyl(0.0095, 0.0085, 0.05, 6).rotateX(0.5).rotateZ(-s * 0.35).translate(w.x - s * 0.012, w.y - 0.062, w.z - 0.034), C.hand, hand);
  }

  // ---- legs: trousers, knees, shoes
  for (const [thigh, shin, foot] of [[thighR, shinR, footR], [thighL, shinL, footL]]) {
    const t = wp(thigh), k = wp(shin), f = wp(foot);
    add(cyl(0.08 * W, 0.059 * W, 0.45, 12).translate(t.x, (t.y + k.y) / 2 + 0.01, t.z), C.bottom, thigh);
    add(sph([0.059 * W, 0.06 * W, 0.059 * W], 10, 8).translate(k.x, k.y, k.z), C.bottom, shin);
    add(cyl(0.057 * W, 0.049 * W, 0.36, 12).translate(k.x, k.y - 0.18, k.z), C.bottom, shin);
    add(cyl(0.052 * W, 0.054 * W, 0.05, 12).translate(k.x, f.y + 0.045, k.z), mul(C.bottom, 0.85), shin);
    add(sph([0.047, 0.05, 0.125], 10, 8).translate(f.x, 0.05, f.z - 0.045), C.shoe, foot);
    add(new THREE.BoxGeometry(0.092, 0.02, 0.255).translate(f.x, 0.01, f.z - 0.045), C.sole, foot);
  }

  // ---- extras
  if (extra.has('skirt')) {
    // a long skirt to the ankles (most women in 1912, and some today): wide at the hem, held at
    // the waist; lower down it follows the leg on its side, so it swings with a step and drapes
    // over the knees of someone sitting
    const sk = new THREE.CylinderGeometry(0.168 * W, 0.27 * W, 0.9, 22, 8, true);
    sk.scale(1, 1, 0.8).translate(0, 0.545, 0.004);
    const ti = idx(thighR), tl = idx(thighL), shr = idx(shinR), shl = idx(shinL);
    add(sk, (x, y) => mul(C.bottom, 0.86 + 0.14 * between(y, 0.2, 0.95)), null, (x, y) => {
      if (y > 0.92) return [[hi, 1]];
      const side = clamp(x / (0.2 * W), -1, 1), r = 0.5 + 0.5 * side, l = 0.5 - 0.5 * side;
      // (the hips let go before the shins take a share: a corner carries at most 4 bones)
      const w = clamp((0.92 - y) / 0.4, 0, 1) * 0.8 + 0.2 * clamp((0.52 - y) / 0.1, 0, 1), low = clamp((0.42 - y) / 0.3, 0, 1) * 0.5;
      return [[hi, 1 - w], [ti, w * r * (1 - low)], [tl, w * l * (1 - low)], [shr, w * r * low], [shl, w * l * low]];
    });
  }
  if (extra.has('apron')) {
    // a work apron: a skirt of linen from the waist to below the knees, and a bib up the chest
    const ap = new THREE.CylinderGeometry(0.182 * W, 0.215 * W, 0.52, 16, 4, true, Math.PI / 2 + 0.3, Math.PI - 0.6);
    ap.scale(1, 1, 0.72).translate(0, 0.76, -0.004);
    const ti = idx(thighR), tl = idx(thighL);
    add(ap, (x, y) => mul(C.linen, 0.85 + 0.15 * between(y, 0.5, 1.0)), null, (x, y) => {
      if (y > 0.92) return [[hi, 1]];
      const w = clamp((0.92 - y) / 0.4, 0, 1) * 0.85, side = clamp(x / (0.18 * W), -1, 1);
      return [[hi, 1 - w], [ti, w * (0.5 + 0.5 * side)], [tl, w * (0.5 - 0.5 * side)]];
    });
    const front = 0.166 * W * 0.64 * (build === 'heavy' ? 1.12 : 1) + 0.006;
    add(new THREE.BoxGeometry(0.2 * W, 0.24, 0.008).translate(0, 1.15, -front), mul(C.linen, 0.95), null, (x, y) => (y < 1.2 ? [[si, 1]] : [[ci, 1]]));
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

  // ---- one geometry: positions, normals, colours and the bone weights of every corner
  // Big pieces first. An echo is drawn in one pass that keeps depth, so what is drawn first hides
  // what lies inside it: with the large shells first, the joints and the skull under the hair stay
  // unseen instead of glowing through as rings.
  for (const p of parts) { p.geo.computeBoundingSphere(); p.r = p.geo.boundingSphere.radius; }
  parts.sort((a, b) => b.r - a.r);
  const geos = parts.map((p) => (p.geo.index ? p.geo.toNonIndexed() : p.geo));
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), si4 = new Uint16Array(n * 4), sw4 = new Float32Array(n * 4);
  let o = 0;
  geos.forEach((g, gi) => {
    const P = g.attributes.position, N = g.attributes.normal, part = parts[gi];
    const tint = 0.97 + 0.06 * R();     // no two pieces of cloth quite the same
    for (let i = 0; i < P.count; i++, o++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      pos[o * 3] = x * S; pos[o * 3 + 1] = y * S; pos[o * 3 + 2] = z * S;
      nor.set([N.getX(i), N.getY(i), N.getZ(i)], o * 3);
      const c = typeof part.color === 'function' ? part.color(x, y, z) : part.color;
      col.set(mul(c, tint), o * 3);
      const ws = part.weights(x, y, z).filter(([, w]) => w > 1e-4).slice(0, 4);
      const sum = ws.reduce((s, [, w]) => s + w, 0) || 1;
      ws.forEach(([b, w], k) => { si4[o * 4 + k] = b; sw4[o * 4 + k] = w / sum; });
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si4, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw4, 4));
  for (const b of list) b.position.multiplyScalar(S);
  const bones = { root, hips, spine, chest, head, eyeR, eyeL, mouth, armR, foreR, handR, armL, foreL, handL, thighR, shinR, footR, thighL, shinL, footL, cane, stool };
  // a child's head is big for their height (a 1.2 m child's head is nearly an adult's)
  const headK = 1 + clamp((1.5 - S * REF) * 0.55, 0, 0.25);
  return { geo, bones, list, S, W, stoop, hasCane: extra.has('cane'), age, headK };
}

// A skinned mesh for a body and a material, its bones bound.
function skinned(body, mat) {
  const mesh = new THREE.SkinnedMesh(body.geo, mat);
  mesh.add(body.bones.root);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(body.list));
  mesh.computeBoundingSphere(); mesh.boundingSphere.center.set(0, 0.9 * body.S, 0); mesh.boundingSphere.radius = 1.3 * body.S;
  return mesh;
}

// ------------------------------------------------------------------------------- materials
let PERSON_MAT = null, SHADOW_MAT = null, SHADOW_GEO = null;
// One material for every townsperson: the same shader, built once.
export function personMaterial() {
  if (!PERSON_MAT) {
    const m = (PERSON_MAT = patchStandard(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 })));
    m.name = 'townsfolk';
    // A person takes more of the room's soft light than the probe grid says: the grid is coarse
    // and sinks toward the floor, and a face you talk to must read even under the arcades. Scaled,
    // not added, so a dark cellar still keeps its people dark.
    const base = m.onBeforeCompile, key = m.customProgramCacheKey();
    m.onBeforeCompile = (shader, r) => {
      base(shader, r);
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse *= ${TUNING.talk.personFill.toFixed(2)};`);
    };
    m.customProgramCacheKey = () => key + '-person';
  }
  return PERSON_MAT;
}
// The soft dark patch on the floor where someone stands: their contact with the ground, which the
// sun's shadow does not give indoors.
function contactShadow() {
  if (!SHADOW_MAT) {
    let map = null;
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      // grey on black, not white on clear: an alpha map reads the green channel, not the alpha
      const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, 'rgb(255,255,255)'); r.addColorStop(0.3, 'rgb(150,150,150)'); r.addColorStop(0.65, 'rgb(40,40,40)'); r.addColorStop(1, 'rgb(0,0,0)');
      g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
      map = new THREE.CanvasTexture(c);
    }
    SHADOW_MAT = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: map, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    SHADOW_MAT.name = 'contactShadow';
    SHADOW_GEO = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  }
  const m = new THREE.Mesh(SHADOW_GEO, SHADOW_MAT);
  m.name = 'contactShadow'; m.renderOrder = 1;
  return m;
}

// The echo's light: additive, brighter toward the edges, slow bands drifting upward, and on
// fading a soft dissolve (the figure comes out of the air in patches, not all at once).
const NOISE = /* glsl */`
  float hsHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float hsNoise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hsHash(i), hsHash(i + vec3(1, 0, 0)), f.x), mix(hsHash(i + vec3(0, 1, 0)), hsHash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hsHash(i + vec3(0, 0, 1)), hsHash(i + vec3(1, 0, 1)), f.x), mix(hsHash(i + vec3(0, 1, 1)), hsHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }`;
export function echoMaterial() {
  const m = new THREE.ShaderMaterial({
    name: 'echo',
    uniforms: { uTime: { value: 0 }, uFade: { value: 0 }, uSeed: { value: 0 }, uColor: { value: new THREE.Color(1.5, 0.7, 0.24) } },
    // depth is kept so the figure's inside does not add up through its skin (see buildBody's order)
    vertexColors: true, transparent: true, depthWrite: true, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      #include <common>
      #include <skinning_pars_vertex>
      varying vec3 vN; varying vec3 vV; varying vec3 vW; varying float vLum; varying float vH;
      void main() {
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        vN = normalize(transformedNormal); vV = -mvPosition.xyz;
        vW = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vLum = dot(color, vec3(0.3, 0.59, 0.11));
        vH = transformed.y;
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform float uFade; uniform float uSeed; uniform vec3 uColor;
      varying vec3 vN; varying vec3 vV; varying vec3 vW; varying float vLum; varying float vH;
      ${NOISE}
      void main() {
        float ndv = abs(dot(normalize(vN), normalize(vV)));
        float rim = pow(1.0 - ndv, 1.7);
        float n1 = hsNoise(vW * 7.0 + vec3(uSeed, -uTime * 0.4, uSeed * 0.3));
        float band = 0.5 + 0.5 * sin(vW.y * 11.0 - uTime * 1.2 + n1 * 2.5);
        // mostly an outline of light: the middle stays thin enough to see the room through it.
        // Lighter cloth reads a little brighter, so the figure is dressed, not a lump of light.
        float body = 0.008 + 0.035 * sqrt(clamp(vLum, 0.0, 1.0));
        float a = (body + rim * 0.85) * (0.5 + 0.5 * band) * (0.7 + 0.6 * n1);
        // thinning out toward the feet: they stand in the light of their day, not on our floor
        a *= 0.35 + 0.65 * smoothstep(0.0, 0.6, vH);
        float d = hsNoise(vW * 4.0 + uSeed);
        a *= smoothstep(d - 0.2, d + 0.05, uFade * 1.25 - 0.1) * uFade;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
  });
  return m;
}
// Motes of light drifting up around an echo figure.
function motes(n, S, seed) {
  const R = rng(seed), a = new Float32Array(n * 4), p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([R(), R(), R(), R()], i * 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(a, 4));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.6 * S);
  const m = new THREE.ShaderMaterial({
    name: 'echoMotes',
    uniforms: { uTime: { value: 0 }, uFade: { value: 0 }, uScale: { value: 400 }, uH: { value: 1.9 * S }, uColor: { value: new THREE.Color(1.6, 1.0, 0.5) } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec4 seed; uniform float uTime; uniform float uScale; uniform float uH; varying float vA;
      void main() {
        float h = mod(seed.y * uH + uTime * (0.08 + 0.1 * seed.z), uH);
        float ang = seed.x * 6.2832 + uTime * (0.15 + 0.2 * seed.w) * (seed.z > 0.5 ? 1.0 : -1.0);
        float r = 0.14 + 0.26 * seed.w + 0.05 * sin(uTime * 0.7 + seed.y * 9.0);
        vec3 p = vec3(cos(ang) * r, h, sin(ang) * r * 0.7);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (0.016 + 0.018 * seed.z) * uScale / max(0.2, -mv.z);
        float edge = smoothstep(0.0, 0.25, h / uH) * (1.0 - smoothstep(0.7, 1.0, h / uH));
        vA = edge * (0.55 + 0.45 * sin(uTime * (1.3 + seed.x * 2.0) + seed.w * 20.0));
      }`,
    fragmentShader: /* glsl */`
      uniform float uFade; uniform vec3 uColor; varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * vA * uFade;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
  });
  const pts = new THREE.Points(g, m);
  pts.name = 'echoMotes';
  return pts;
}

// ------------------------------------------------------------------------------- a figure
// One person in the world: a townsperson (echo = false) or a figure of an echo (echo = true).
//   new Figure(game, { id, look, pose, pos, yaw }, { echo })
//   figure.object        what to add to the scene
//   figure.update(dt, { time, eye, talking, fade, walk })   eye: the player's eye (world), or null
//   figure.say(seconds)  lips move and the head nods: this person is speaking
//   figure.facePos(out)  the middle of the face (world), for the camera to turn to
//   figure.dispose()
export class Figure {
  constructor(game, def, { echo = false } = {}) {
    this.game = game; this.def = def; this.echo = echo;
    this.seed = seedOf(def.id || def.name || 'someone');
    const R = (this.R = rng(this.seed ^ 0x5bd1e995));
    this.body = buildBody(def.look || {}, this.seed);
    this.B = this.body.bones; this.S = this.body.S;
    this.pose = def.pose || 'stand';
    this.mat = echo ? echoMaterial() : personMaterial();
    if (echo) this.mat.uniforms.uSeed.value = (this.seed % 1000) / 37;
    const mesh = (this.mesh = skinned(this.body, this.mat));
    mesh.name = (echo ? 'echo:' : 'person:') + (def.id || '');
    const root = (this.object = new THREE.Group()); root.name = mesh.name;
    root.add(mesh);
    if (echo) {
      mesh.layers.set(2); mesh.renderOrder = 6;            // drawn with the other see-through light (post.js)
      this.motes = motes(36, this.S, this.seed);
      this.motes.layers.set(2); this.motes.renderOrder = 7;
      root.add(this.motes);
    } else {
      mesh.layers.set(3);                                   // drawn, but left out of the light probes
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.shadow = contactShadow();
      this.shadow.layers.set(3);
      root.add(this.shadow);
    }
    // life: every person breathes and sways at their own pace
    this.t = R() * 100;
    this.breathP = (this.body.age === 'old' ? 4.6 : 3.9) * (0.9 + 0.2 * R());
    this.swayP = 8 + 6 * R(); this.swayPh = R() * 6.28;
    this.blinkIn = 1 + R() * 3; this.blinkT = -1;
    this.look = { yaw: 0, pitch: 0, eyeY: 0, eyeP: 0, chest: 0 };
    this.glance = { yaw: 0, pitch: 0, in: 2 + R() * 4 };
    this.nodT = -1; this.mouthT = 0;
    this.seat = null;              // the seat height under a sitter, once looked for
    this._stool = true;            // ...and whether they brought their own stool
    this.own = [];                 // their own solid (the wiring's): not a seat to sit on
    this.walk = { phase: 0, gait: 0 };
    this.place(def.pos || [0, 0, 0], def.yaw || 0);
  }

  place(pos, yaw = this.yaw) {
    this.object.position.fromArray(pos); this.yaw = yaw; this.object.rotation.y = yaw;
    this.seat = null; this._stool = true;
  }

  facePos(out = new THREE.Vector3()) {
    this.B.head.updateWorldMatrix(true, false);
    return out.set(0, 0.11 * this.S, -0.05 * this.S).applyMatrix4(this.B.head.matrixWorld);
  }

  // Speaking for `seconds`: the lips move, and the head nods once as the line begins.
  say(seconds) { this.mouthT = seconds; this.nodT = 0; }
  // Listening: a small nod after a while.
  listen() { this.nodT = -0.6; this.mouthT = 0; }

  update(dt, { time = 0, eye = null, talking = false, fade = 1, walk = 0 } = {}) {
    this.t += dt;
    const B = this.B, S = this.S, t = this.t, pose = this.pose;
    if (this.echo) {
      this.mat.uniforms.uTime.value = time; this.mat.uniforms.uFade.value = fade;
      const mu = this.motes.material.uniforms; mu.uTime.value = time; mu.uFade.value = fade;
      const r = this.game && this.game.renderer; if (r) mu.uScale.value = r.domElement.height * 0.5 / Math.tan((this.game.camera.fov * Math.PI) / 360);
      this.object.visible = fade > 0.001;
    }
    if (pose === 'sit' && this.seat === null) this._findSeat();
    // Someone standing turns to face you while you talk (the head alone cannot look behind them),
    // and back the way they were after. Sitting, leaning or busy, they only turn their head.
    if (!this.echo && pose === 'stand') {
      const P = this.object.position, cur = this.object.rotation.y;
      let want = this.yaw;
      if (talking && eye) { const toYou = Math.atan2(-(eye.x - P.x), -(eye.z - P.z)); if (this._facing || Math.abs(turn(toYou - this.yaw)) > 0.6) { want = toYou; this._facing = true; } }
      else this._facing = false;
      this.object.rotation.y = cur + turn(want - cur) * (1 - Math.exp(-2.2 * dt));
    }

    // ---- the pose, then life on top of it
    const breath = Math.sin((t / this.breathP) * Math.PI * 2), sway = Math.sin((t / this.swayP) * Math.PI * 2 + this.swayPh);
    const stoop = this.body.stoop;
    // walking (echo figures on a path): the gait eases in and out
    const w = this.walk; w.gait = damp(w.gait, walk > 0.05 ? 1 : 0, 6, dt);
    if (walk > 0) w.phase += (walk * dt / (0.68 * S)) * Math.PI;
    const ws = Math.sin(w.phase) * w.gait, wc = Math.cos(w.phase);
    reset(B);
    B.hips.position.y = 0.94 * S;
    B.head.scale.setScalar(this.body.headK);
    B.spine.rotation.x = -0.05 * stoop; B.chest.rotation.x = -0.08 * stoop + 0.012 * breath;
    B.head.rotation.x = 0.06 * stoop;
    B.armR.rotation.z = 0.07; B.armL.rotation.z = -0.07;
    B.foreR.rotation.x = 0.12; B.foreL.rotation.x = 0.12;
    B.armR.position.y = B.armL.position.y = (ARM_Y + 0.0035 * breath) * S;
    let headBase = 0, workLook = 0;
    if (pose === 'sit') {
      // the thighs as near level as the seat allows: knees up on a low step, feet hanging from a
      // high wall; the shins reach for the floor
      const seat = this.seat || 0.45 * S, L1 = 0.43 * S, L2 = 0.395 * S;
      const hipY = seat + 0.075 * S;
      B.hips.position.y = hipY;
      const a = Math.acos(clamp((hipY - (0.07 * S + L2 * Math.cos(0.2))) / L1, -0.6, 0.27));
      const kneeY = hipY - L1 * Math.cos(a), need = kneeY - 0.07 * S;
      const b = Math.acos(clamp(need / L2, 0.2, 1));
      for (const [th, sh, ft, s] of [[B.thighR, B.shinR, B.footR, 1], [B.thighL, B.shinL, B.footL, -1]]) {
        th.rotation.x = a; th.rotation.z = s * 0.06; sh.rotation.x = b - a; ft.rotation.x = -b * 0.6;
      }
      B.spine.rotation.x = -0.04 - 0.06 * stoop; B.chest.rotation.x += -0.04;
      // hands resting on the thighs
      for (const [arm, fore, hand, s] of [[B.armR, B.foreR, B.handR, 1], [B.armL, B.foreL, B.handL, -1]]) {
        arm.rotation.x = 0.32; arm.rotation.z = s * 0.1; fore.rotation.x = 1.0; fore.rotation.y = -s * 0.25; hand.rotation.x = -0.25;
      }
      B.spine.rotation.z = 0.012 * sway;
    } else if (pose === 'lean') {
      // back against the wall: the whole body tilted a little, one ankle over the other, arms folded
      B.root.rotation.x = 0.07;
      B.hips.position.z = -0.04 * S;
      B.thighR.rotation.x = 0.06; B.thighR.rotation.z = -0.05; B.shinR.rotation.x = -0.05;
      B.thighL.rotation.x = -0.02; B.thighL.rotation.z = 0.03;
      B.footR.rotation.z = 0.1;
      B.spine.rotation.x = -0.05; B.chest.rotation.x += -0.02;
      B.armR.rotation.x = 0.42; B.armR.rotation.z = -0.12; B.foreR.rotation.x = 1.55; B.foreR.rotation.y = 0.95;
      B.armL.rotation.x = 0.38; B.armL.rotation.z = 0.12; B.foreL.rotation.x = 1.45; B.foreL.rotation.y = -0.9;
      B.handR.rotation.z = 0.3; B.handL.rotation.z = -0.3;
      B.head.rotation.z = 0.04 * sway;
      headBase = 0.04;
    } else if (pose === 'work') {
      // bent over busy hands: sorting, scrubbing, mending
      const k1 = Math.sin(t * 1.9), k2 = Math.sin(t * 1.9 + 2.1), slow = Math.sin(t * 0.37);
      B.spine.rotation.x = -0.2 - 0.04 * stoop; B.chest.rotation.x += -0.12;
      B.armR.rotation.x = 0.55 + 0.1 * k1; B.armR.rotation.z = 0.12; B.foreR.rotation.x = 0.85 + 0.15 * k2; B.foreR.rotation.y = 0.3;
      B.armL.rotation.x = 0.5 + 0.08 * k2 * (0.5 + 0.5 * slow); B.armL.rotation.z = -0.12; B.foreL.rotation.x = 0.9 + 0.1 * k1; B.foreL.rotation.y = -0.3;
      B.handR.rotation.x = -0.3; B.handL.rotation.x = -0.3;
      B.hips.position.x = 0.008 * sway * S;
      workLook = -0.42;
    } else {
      // standing: the weight moves slowly from one leg to the other; the arms swing when walking
      B.hips.position.x = 0.011 * sway * S * (1 - w.gait); B.hips.rotation.z = 0.022 * sway * (1 - w.gait);
      B.spine.rotation.z = -0.03 * sway * (1 - w.gait);
      B.thighR.rotation.z = -0.022 * sway; B.thighL.rotation.z = -0.022 * sway;
      B.thighR.rotation.x = 0.4 * ws; B.thighL.rotation.x = -0.4 * ws;
      B.shinR.rotation.x = -Math.max(0, -wc) * 0.6 * w.gait; B.shinL.rotation.x = -Math.max(0, wc) * 0.6 * w.gait;
      B.hips.position.y = 0.94 * S + (Math.abs(wc) * 0.022 - 0.012) * S * w.gait;
      B.armR.rotation.x = -0.3 * ws; B.armL.rotation.x = 0.3 * ws;
      B.foreR.rotation.x += 0.15 * w.gait; B.foreL.rotation.x += 0.15 * w.gait;
      if (this.body.hasCane) { B.armR.rotation.x = 0.28; B.armR.rotation.z = 0.12; B.foreR.rotation.x = 0.42; B.foreR.rotation.y = -0.2; }
    }

    // ---- where the eyes go: to you when you are near (always while you talk), else a glance now and then
    let tyaw = this.glance.yaw, tpitch = this.glance.pitch + workLook;
    this.glance.in -= dt;
    if (this.glance.in <= 0) { const R = this.R; this.glance.in = 2.5 + R() * 5; this.glance.yaw = (R() - 0.5) * 0.9; this.glance.pitch = (R() - 0.5) * 0.2; }
    let looking = false;
    if (eye && !this.echo) {
      this.object.updateMatrixWorld(true);
      _v.copy(eye); this.object.worldToLocal(_v);
      _v.y -= (pose === 'sit' ? B.hips.position.y + 0.6 * S : 1.5 * S);
      const d = Math.hypot(_v.x, _v.z), yaw = Math.atan2(-_v.x, -_v.z), pitch = Math.atan2(_v.y, Math.max(0.3, d));
      if (talking || (d < T.lookNear && Math.abs(yaw) < 2.1)) { tyaw = yaw; tpitch = pitch; looking = true; }
    }
    const L = this.look, maxY = T.headYaw;
    const wantChest = looking ? clamp(tyaw * 0.3, -0.35, 0.35) : 0;
    L.chest = damp(L.chest, wantChest, 3, dt);
    const wantHead = clamp(tyaw - L.chest, -maxY, maxY), wantP = clamp(tpitch, -T.headPitch, T.headPitch);
    L.yaw = damp(L.yaw, wantHead, looking ? 4 : 2, dt); L.pitch = damp(L.pitch, wantP, 4, dt);
    // the eyes get there first, then the head catches up
    L.eyeY = damp(L.eyeY, clamp(wantHead - L.yaw, -0.4, 0.4), 18, dt); L.eyeP = damp(L.eyeP, clamp(wantP - L.pitch, -0.25, 0.25), 18, dt);
    B.chest.rotation.y = L.chest;
    B.head.rotation.y = L.yaw; B.head.rotation.x += L.pitch + headBase;
    B.eyeR.rotation.set(-L.eyeP, L.eyeY, 0); B.eyeL.rotation.set(-L.eyeP, L.eyeY, 0);
    // a nod as a line begins (or, listening, a little after you have spoken)
    if (this.nodT > -1) {
      this.nodT += dt;
      if (this.nodT >= 0) { const k = this.nodT / 0.55; if (k >= 1) this.nodT = -1; else B.head.rotation.x -= 0.12 * Math.sin(Math.PI * k); }
    }
    // blinking
    this.blinkIn -= dt;
    if (this.blinkIn <= 0 && this.blinkT < 0) { this.blinkT = 0; const [lo, hi] = T.blinkEvery; this.blinkIn = lo + this.R() * (hi - lo); }
    let lid = 1;
    if (this.blinkT >= 0) { this.blinkT += dt; const k = this.blinkT / 0.15; if (k >= 1) this.blinkT = -1; else lid = 1 - 0.9 * Math.sin(Math.PI * k); }
    B.eyeR.scale.y = B.eyeL.scale.y = lid;
    // the lips, while speaking: open and close in an uneven rhythm, like words
    let open = 0;
    if (this.mouthT > 0) { this.mouthT -= dt; open = Math.max(0, Math.sin(t * 13.1) * 0.6 + Math.sin(t * 5.3 + 1.1) * 0.5) * smoothstep(0, 0.3, this.mouthT); }
    B.mouth.scale.y = 1 + 2.2 * open; B.mouth.position.y = (0.066 - 0.004 * open) * S;

    this._props();
    this.object.updateMatrixWorld(true);
  }

  // The cane between the right hand and the floor; the stool under a sitter with no seat; the
  // contact shadow under the feet (bigger and further forward for a sitter).
  _props() {
    const B = this.B, S = this.S;
    B.stool.scale.setScalar(this.pose === 'sit' && this._stool ? 1 : 1e-4);
    if (this.shadow) {
      const sit = this.pose === 'sit';
      this.shadow.scale.set((sit ? 0.85 : 0.7) * S, 1, (sit ? 1.05 : 0.6) * S);
      this.shadow.position.set(0, 0.012, sit ? -0.12 * S : this.pose === 'work' ? -0.04 * S : 0);
    }
    if (!this.body.hasCane) { B.cane.scale.setScalar(1e-4); return; }
    B.cane.scale.setScalar(1);
    this.object.updateMatrixWorld(true);
    let top, bottom;
    if (this.pose === 'sit') {
      B.shinR.getWorldPosition(_v); this.object.worldToLocal(_v);
      top = _w.set(_v.x + 0.09 * S, _v.y + 0.12 * S, _v.z - 0.02 * S); bottom = new THREE.Vector3(_v.x + 0.2 * S, 0, _v.z - 0.18 * S);
    } else {
      B.handR.getWorldPosition(_v); this.object.worldToLocal(_v);
      top = _w.set(_v.x, _v.y - 0.07 * S, _v.z - 0.012 * S); bottom = new THREE.Vector3(_v.x + 0.05 * S, 0, _v.z - 0.06 * S);
    }
    // the cane's bone sits at its top and points down to the floor
    B.cane.position.copy(top);
    const dir = _v.subVectors(top, bottom).normalize();
    B.cane.quaternion.setFromUnitVectors(Y_UP, dir);
    B.cane.scale.set(1, top.distanceTo(bottom) / (0.84 * S), 1);
  }

  // Is there a seat under a sitter (a bench, a low wall)? Looked for once their zone is the one the
  // player is in (its solids are loaded then). With none, they bring their stool.
  _findSeat() {
    const g = this.game, cols = g && g.world ? g.world.colliders : null;
    if (!cols || !cols.length) return;
    const o = this.object, S = this.S;
    _v.set(0, 0, 0.04 * S).applyQuaternion(o.quaternion).add(o.position); _v.y += 0.85 * S;
    const hit = raycast(this.own.length ? cols.filter((c) => !this.own.includes(c)) : cols, _v, DOWN, 1.0 * S, _hit);
    const h = hit ? hit.point.y - o.position.y : 0;
    this._stool = !(h > 0.12 && h < 0.75);
    this.seat = this._stool ? 0.45 * S : h;
  }

  dispose() {
    this.object.removeFromParent();
    this.mesh.geometry.dispose();
    if (this.echo) { this.mat.dispose(); this.motes.geometry.dispose(); this.motes.material.dispose(); }
  }
}

// Every bone back to rest (positions are kept: the bones' own places).
function reset(B) {
  for (const k in B) { const b = B[k]; b.rotation.set(0, 0, 0); if (k !== 'cane') b.scale.set(1, 1, 1); }
  B.root.position.set(0, 0, 0); B.hips.position.x = 0; B.hips.position.z = 0;
}

// Builds the shaders of the townsfolk and the echoes while the game loads, so the first person
// who appears does not freeze the game for a moment. One of each is drawn (never culled, so
// wherever the camera looks) in two real frames of the game: a shader's make-up depends on
// the pass that draws it (its layers decide which lights it sees, and the sun's shadow pass takes
// the lights of the pass before it), so only the game's own passes build exactly the shaders it
// will ask for later, the townsfolk's sun shadow included.
export function precompile(game) {
  const r = game.renderer, scene = game.scene, cam = game.camera;
  if (!r || !scene || !cam) return;
  const group = new THREE.Group(); group.name = 'talkPrecompile';
  const person = new Figure(game, { id: 'precompile', look: { extra: ['cane'] }, pose: 'stand' });
  const echo = new Figure(game, { id: 'precompileEcho', look: {}, pose: 'stand' }, { echo: true });
  person.update(0); echo.update(0, { fade: 1 });
  group.add(person.object, echo.object);
  group.position.copy(cam.position); group.position.y -= 1.6;
  scene.add(group);
  group.traverse((o) => { o.frustumCulled = false; });
  const prev = r.getRenderTarget();
  try {
    if (typeof game.render === 'function') { game.render(); game.render(); }
    else {
      // (no game loop to borrow: compile into a target like the scene's, whose colour output
      // differs from the screen's)
      const rt = game.post && game.post._rt ? game.post._rt(4, 4, { depth: true }) : null;
      cam.layers.enableAll(); if (rt) r.setRenderTarget(rt);
      r.compile(group, cam, scene);
      if (rt) rt.dispose();
    }
  } catch (e) { /* only a speed-up */ }
  cam.layers.set(0);             // as a frame leaves it, even if one stopped half way
  r.setRenderTarget(prev);
  group.removeFromParent();
  // The echo's materials are kept, not disposed: three frees a shader program when the last
  // material using it goes, and every echo that ends disposes its own, so without a lasting owner
  // the next echo would build its shaders again (a stall just as it appears).
  KEEP.push(echo.mat, echo.motes.material);
  person.dispose(); echo.mesh.geometry.dispose(); echo.motes.geometry.dispose();
}
const KEEP = [];

// An echo figure's place and facing at time t of its echo: it waits at `pos`, and walks on to
// each point of its path so as to arrive at that point's t (at an easy pace, not before it must).
// Returns { x, z, yaw, speed (m/s) }.
const WALK = 0.95;
export function pathAt(f, t) {
  const pts = [[f.pos[0], f.pos[2], 0], ...(f.path || [])];
  let yaw = f.yaw || 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    const segYaw = len > 0.01 ? Math.atan2(-dx, -dz) : yaw;
    if (t < b[2]) {
      const walkTime = Math.min(Math.max(1e-3, b[2] - a[2]), len / WALK + 0.2), start = b[2] - walkTime;
      if (t < start || len <= 0.01) return { x: a[0], z: a[1], yaw, speed: 0 };
      const k = (t - start) / walkTime;
      return { x: a[0] + dx * k, z: a[1] + dz * k, yaw: segYaw, speed: len / walkTime };
    }
    yaw = segYaw;
  }
  const last = pts[pts.length - 1];
  return { x: last[0], z: last[1], yaw, speed: 0 };
}

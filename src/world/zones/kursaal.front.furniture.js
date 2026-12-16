// The fixed furniture of the front of house: the 1958 ticket kiosk of glass and brass, the glass
// poster cases, the programme rack, the "Ce soir" letter board, the cloakroom counter with its
// numbered hooks, and the foyer bar. (The things left lying about: coats, glasses, the cash in
// the drawer, come from another builder.)
//
// Printed matter (posters, programmes, the board's letters, signs) is drawn by code later. Here
// each place for it is a named panel: a Mesh called 'print:<id>' with userData.print = { id,
// kind, w, h } showing blank aged paper, listed in PRINT_PANELS. Whoever draws the paper finds
// the panel by name and gives it a material; its size and which way it faces stay as they are.
import * as THREE from 'three';
import { lathe, boxUV } from '../kit/geom.js';

export const PRINT_PANELS = [];

// A blank panel for printed matter, w x h, its middle at pos, facing n ([nx, ny, nz]).
// lift: how far in front of what it is fixed to (a poster under glass, a sign on a wall).
// round: a disc w across (a clock face) instead of a rectangle; its uv still run 0..1 across.
export function printPanel(b, id, kind, pos, n, w, h, { mat = 'printBlank', tilt = 0, round = false } = {}) {
  const g = round ? new THREE.CircleGeometry(w / 2, 48) : new THREE.PlaneGeometry(w, h);
  const m = new THREE.Mesh(g, b.mats[mat]);
  const N = new THREE.Vector3(...n).normalize();
  m.position.set(pos[0], pos[1], pos[2]);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), N);
  if (tilt) m.rotateX(-tilt);
  m.name = 'print:' + id;
  m.userData.print = { id, kind, w, h };
  m.userData.detail = true;
  m.castShadow = false; m.receiveShadow = true;
  m.updateMatrixWorld(true);
  b.extras.push(m);
  PRINT_PANELS.push({ id, kind, w, h, pos: [...pos], n: [...n] });
  return m;
}

// Boxes in a local frame: origin (x, y, z), turned by rotY about the vertical (0 = local +z
// faces world +z). Returns a function box(x0, y0, z0, x1, y1, z1, mat, opts) in local metres.
export function localFrame(b, x, y, z, rotY) {
  const c = Math.cos(rotY), s = Math.sin(rotY);
  const box = (x0, y0, z0, x1, y1, z1, mat, opts = {}) => {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    b.obox(x + cx * c + cz * s, y + (y0 + y1) / 2, z - cx * s + cz * c, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), rotY, mat, Object.assign({ collide: false, bevel: 0.006 }, opts));
  };
  box.at = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
  box.dir = (lx, lz) => [lx * c + lz * s, 0, -lx * s + lz * c];
  return box;
}

// ---------------------------------------------------------------- the ticket kiosk (1958)
// A booth of glass in a brass frame on a panelled oak base, its front (local +z) rounded at the
// corners, a marble counter ledge with a brass ticket tray, a speaking grille in the glass, a sign
// band on top. The cash drawer under the counter stands open, rusted. x, z: the middle of the
// floor plan; rotY: which way its window faces (0 = +z).
export function kiosk(b, id, x, z, y, rotY) {
  const W = 1.6, D = 1.2, hb = 1.0, hg = 2.25, hs = 2.6;
  const box = localFrame(b, x, y, z, rotY);
  // base: oak panels with a brass kick band
  box(-W / 2, 0, -D / 2, W / 2, hb, D / 2, 'oakDoor', { bevel: 0.01 });
  box(-W / 2 - 0.005, 0, -D / 2 - 0.005, W / 2 + 0.005, 0.12, D / 2 + 0.005, 'brass58', { bevel: 0.004 });
  for (const lx of [-0.4, 0.4]) { box(lx - 0.32, 0.22, D / 2, lx + 0.32, 0.88, D / 2 + 0.018, 'oakDoor', { bevel: 0.008 }); box(lx - 0.27, 0.27, D / 2 + 0.018, lx + 0.27, 0.83, D / 2 + 0.026, 'oakDoor', { bevel: 0.006 }); }
  for (const sx of [-1, 1]) box(sx * W / 2, 0.22, -0.4, sx * W / 2 + sx * 0.018, 0.88, 0.4, 'oakDoor', { bevel: 0.008 });
  // counter ledge in marble, and the brass tray dished into it under the window
  box(-W / 2 - 0.06, hb, -D / 2 - 0.02, W / 2 + 0.06, hb + 0.05, D / 2 + 0.16, 'marble', { bevel: 0.012 });
  box(-0.22, hb + 0.05, D / 2 - 0.05, 0.22, hb + 0.062, D / 2 + 0.12, 'brass58', { bevel: 0.004 });
  // glass box with brass posts and rails (front, sides, back)
  const posts = [[-W / 2, -D / 2], [W / 2, -D / 2], [W / 2, D / 2], [-W / 2, D / 2], [-W / 6, D / 2], [W / 6, D / 2], [-W / 2, 0], [W / 2, 0]];
  for (const [px, pz] of posts) box(px - 0.025, hb + 0.05, pz - 0.025, px + 0.025, hg, pz + 0.025, 'brass58', { bevel: 0.005 });
  for (const yy of [hb + 0.05, hg - 0.03]) {
    box(-W / 2, yy, D / 2 - 0.02, W / 2, yy + 0.04, D / 2 + 0.02, 'brass58', { bevel: 0.004 });
    box(-W / 2, yy, -D / 2 - 0.02, W / 2, yy + 0.04, -D / 2 + 0.02, 'brass58', { bevel: 0.004 });
    for (const sx of [-1, 1]) box(sx * W / 2 - 0.02, yy, -D / 2, sx * W / 2 + 0.02, yy + 0.04, D / 2, 'brass58', { bevel: 0.004 });
  }
  const glass = (x0, z0, x1, z1) => box(x0, hb + 0.09, z0, x1, hg - 0.03, z1, 'glass', { bevel: 0, shadow: false });
  glass(-W / 2 + 0.02, D / 2 - 0.004, W / 2 - 0.02, D / 2 + 0.004);
  for (const sx of [-1, 1]) glass(sx * W / 2 - 0.004, -D / 2 + 0.02, sx * W / 2 + 0.004, D / 2 - 0.02);
  // the back is a door of oak with a small window, and a dark curtain behind the glass
  box(-W / 2 + 0.02, hb + 0.05, -D / 2 - 0.01, W / 2 - 0.02, hg, -D / 2 + 0.02, 'oakDoor', { bevel: 0.008 });
  // the speaking grille: a brass ring with a rosette of holes, and the ticket slot below it
  const ring = b.cached('kfGrille', () => new THREE.TorusGeometry(0.09, 0.012, 6, 24).toNonIndexed());
  const gp = box.at(0, hb + 0.55, D / 2 + 0.01);
  b.inst(ring, 'brass58', new THREE.Matrix4().makeRotationY(rotY).setPosition(...gp), { shadow: false });
  box(-0.08, hb + 0.55 - 0.08, D / 2 + 0.004, 0.08, hb + 0.55 + 0.08, D / 2 + 0.009, 'brass58', { bevel: 0 });
  box(-0.2, hb + 0.06, D / 2 - 0.006, 0.2, hb + 0.13, D / 2 + 0.006, 'felt', { bevel: 0 });
  // roof: a stepped brass cornice and a sign band
  box(-W / 2 - 0.05, hg, -D / 2 - 0.05, W / 2 + 0.05, hg + 0.06, D / 2 + 0.05, 'brass58', { bevel: 0.01 });
  box(-W / 2 - 0.02, hg + 0.06, -D / 2 - 0.02, W / 2 + 0.02, hs - 0.06, D / 2 + 0.02, 'oakDoor', { bevel: 0.01 });
  box(-W / 2 - 0.06, hs - 0.06, -D / 2 - 0.06, W / 2 + 0.06, hs, D / 2 + 0.06, 'brass58', { bevel: 0.012 });
  printPanel(b, id + ':sign', 'sign', box.at(0, (hg + hs) / 2, D / 2 + 0.025), box.dir(0, 1), W - 0.1, hs - hg - 0.16);
  // inside: a shelf of ticket rolls (paper), the open drawer, a stool
  box(-W / 2 + 0.05, hb + 0.3, -D / 2 + 0.03, W / 2 - 0.05, hb + 0.33, -D / 2 + 0.25, 'oakDoor');
  const roll = b.cached('kfRoll', () => new THREE.CylinderGeometry(0.06, 0.06, 0.05, 12).toNonIndexed());
  for (let i = 0; i < 5; i++) { const p = box.at(-0.5 + i * 0.25, hb + 0.36, -D / 2 + 0.14); b.inst(roll, 'printBlank', new THREE.Matrix4().makeRotationX(Math.PI / 2).premultiply(new THREE.Matrix4().makeRotationY(rotY)).setPosition(...p), { shadow: false }); }
  // the cash drawer, pulled out through the front under the counter and left open: rust
  box(-0.3, hb - 0.2, D / 2 - 0.05, 0.3, hb - 0.04, D / 2 + 0.32, 'ironRusty', { bevel: 0.004 });
  box(-0.27, hb - 0.17, D / 2 - 0.02, 0.27, hb - 0.05, D / 2 + 0.29, 'black', { bevel: 0 });
  for (let i = 0; i < 3; i++) box(-0.27 + i * 0.18 + 0.005, hb - 0.17, D / 2 - 0.02, -0.27 + i * 0.18 + 0.012, hb - 0.05, D / 2 + 0.29, 'ironRusty', { bevel: 0 });
  b.obox(...box.at(0, 0.45, -0.2), 0.36, 0.04, 0.36, rotY, 'oakDoor', { collide: false });
  for (const [lx, lz] of [[-0.14, -0.06], [0.14, -0.06], [-0.14, -0.34], [0.14, -0.34]]) b.obox(...box.at(lx, 0.22, lz), 0.03, 0.44, 0.03, rotY, 'brass58', { collide: false, bevel: 0 });
  // solid: you walk round the kiosk (the open drawer too)
  const c = box.at(0, 0, 0.1), hw = Math.max(Math.abs(Math.cos(rotY)) * W + Math.abs(Math.sin(rotY)) * (D + 0.5), 0.1) / 2, hd = Math.max(Math.abs(Math.sin(rotY)) * W + Math.abs(Math.cos(rotY)) * (D + 0.5), 0.1) / 2;
  b.solid(c[0] - hw, y, c[2] - hd, c[0] + hw, y + hs, c[2] + hd);
}

// ---------------------------------------------------------------- a poster case
// A shallow glass case on a wall: oak frame with a brass edge, a felt back, the poster (a print
// panel) and the glass. pos: the middle of its face on the wall; n: the wall's normal (into the
// room); w x h the poster's size.
export function posterCase(b, id, pos, n, w = 0.8, h = 1.15) {
  const N = new THREE.Vector3(...n).normalize(), up = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3().crossVectors(up, N);
  const P = (s, yy, d) => [pos[0] + X.x * s + N.x * d, pos[1] + yy, pos[2] + X.z * s + N.z * d];
  const bx = (s0, y0, d0, s1, y1, d1, mat, bevel = 0.006) => { const a = P(s0, y0, d0), c = P(s1, y1, d1); b.box(Math.min(a[0], c[0]), a[1], Math.min(a[2], c[2]), Math.max(a[0], c[0]), c[1], Math.max(a[2], c[2]), mat, { collide: false, bevel, shadow: false }); };
  const fw = 0.07, d = 0.09, hw = w / 2 + fw, hh = h / 2 + fw;
  bx(-hw, -hh, 0, hw, hh, 0.012, 'felt', 0);                       // back board
  bx(-hw, -hh, 0, -w / 2, hh, d, 'oakDoor'); bx(w / 2, -hh, 0, hw, hh, d, 'oakDoor');
  bx(-w / 2, -hh, 0, w / 2, -h / 2, d, 'oakDoor'); bx(-w / 2, h / 2, 0, w / 2, hh, d, 'oakDoor');
  bx(-hw - 0.008, -hh - 0.008, d - 0.012, hw + 0.008, -hh + 0.012, d + 0.004, 'brass58', 0.003);   // brass lip below
  bx(-hw - 0.008, hh - 0.012, d - 0.012, hw + 0.008, hh + 0.008, d + 0.004, 'brass58', 0.003);
  bx(-w / 2, -h / 2, d - 0.02, w / 2, h / 2, d - 0.014, 'glass', 0);
  // a small brass lock on the side
  bx(hw - 0.004, -0.04, d * 0.4, hw + 0.012, 0.04, d * 0.7, 'brass58', 0.002);
  printPanel(b, id, 'poster', P(0, 0, 0.016), [N.x, 0, N.z], w - 0.02, h - 0.02);
}

// ---------------------------------------------------------------- the programme rack
// A brass stand: two uprights on splayed feet, three tiers of slanted wooden pockets, each
// holding a stack of the evening's programmes (the top one of each stack is a print panel).
export function programmeRack(b, id, x, z, y, rotY) {
  const box = localFrame(b, x, y, z, rotY);
  for (const sx of [-0.38, 0.38]) {
    box(sx - 0.015, 0, -0.015, sx + 0.015, 1.5, 0.015, 'brass58', { bevel: 0.004 });
    box(sx - 0.02, 0, -0.22, sx + 0.02, 0.03, 0.22, 'brass58', { bevel: 0.006 });
    b.sphere(...box.at(sx, 1.52, 0), 0.025, 'brass58', { seg: 10 });
  }
  const tilt = 0.35;
  for (let k = 0; k < 3; k++) {
    const yy = 0.55 + k * 0.36, zz = 0.04 - k * 0.07;
    box(-0.4, yy, zz - 0.02, 0.4, yy + 0.02, zz + 0.14, 'oakDoor', { bevel: 0.004 });     // the pocket's floor
    box(-0.4, yy, zz + 0.12, 0.4, yy + 0.11, zz + 0.14, 'oakDoor', { bevel: 0.004 });     // its lip
    for (let p = 0; p < 2; p++) {
      const px = -0.2 + p * 0.4, at = box.at(px, yy + 0.16, zz + 0.07), dir = box.dir(0, 1);
      // the stack: a block of paper, then the top programme as a panel leaning back
      b.obox(at[0], yy + 0.1, at[2], 0.16, 0.16, 0.05, rotY, 'printBlank', { collide: false, bevel: 0.002, shadow: false });
      printPanel(b, `${id}:${k * 2 + p + 1}`, 'programme', [at[0] + dir[0] * 0.03, yy + 0.14, at[2] + dir[2] * 0.03], [dir[0], Math.sin(tilt), dir[2]], 0.15, 0.21);
    }
  }
  b.solid(...[box.at(-0.42, 0, -0.22), box.at(0.42, 1.55, 0.22)].reduce((a, c) => [Math.min(a[0], c[0]), y, Math.min(a[2], c[2]), Math.max(a[3], c[0]), y + 1.55, Math.max(a[5], c[2])], [Infinity, 0, Infinity, -Infinity, 0, -Infinity]));
}

// ---------------------------------------------------------------- the "Ce soir" board
// A letter board on a brass easel: black felt with grooves for loose white letters (many have
// fallen out since 1979), in an oak frame, with a brass header plate. The felt face is the print
// panel ('letterboard'): whoever draws it writes the evening's programme there.
export function letterBoard(b, id, x, z, y, rotY) {
  const box = localFrame(b, x, y, z, rotY);
  const W = 0.95, H = 1.3, y0 = 0.75;
  // easel: two legs in front, one behind
  for (const sx of [-0.38, 0.38]) b.obox(...box.at(sx, 0.95, 0.05), 0.035, 1.95, 0.035, rotY, 'brass58', { collide: false, bevel: 0.006 });
  b.obox(...box.at(0, 0.85, -0.38), 0.035, 1.75, 0.035, rotY, 'brass58', { collide: false, bevel: 0.006 });
  box(-0.42, y0 - 0.06, 0.02, 0.42, y0 - 0.02, 0.12, 'brass58', { bevel: 0.006 });          // the ledge it stands on
  box(-W / 2, y0, 0.05, W / 2, y0 + H, 0.1, 'oakDoor', { bevel: 0.01 });                      // frame
  box(-W / 2 + 0.05, y0 + 0.05, 0.1, W / 2 - 0.05, y0 + H - 0.18, 0.104, 'felt', { bevel: 0 });
  box(-W / 2 + 0.04, y0 + H - 0.16, 0.1, W / 2 - 0.04, y0 + H - 0.04, 0.112, 'brass58', { bevel: 0.004 });   // header plate
  printPanel(b, id + ':header', 'sign', box.at(0, y0 + H - 0.1, 0.114), box.dir(0, 1), W - 0.12, 0.1);
  printPanel(b, id, 'letterboard', box.at(0, y0 + 0.05 + (H - 0.23) / 2, 0.106), box.dir(0, 1), W - 0.12, H - 0.25, { mat: 'felt' });
  const c = box.at(0, 0, -0.15);
  b.solid(c[0] - 0.5, y, c[2] - 0.5, c[0] + 0.5, y + 2, c[2] + 0.5);
}

// ---------------------------------------------------------------- cloakroom and bar
// A long counter along z, from z0 to z1, its front facing `face` (+1 = +x, -1 = -x), at x.
// Oak front in panels with a brass foot rail, a marble top; a lifting flap at the z1 end lets
// the attendant through (left open: you can walk behind).
export function counter(b, x, z0, z1, y, face, { top = 'marble', front = 'oakDoor', h = 1.05, d = 0.62, flap = 0.8 } = {}) {
  const xf = x, xb = x - face * d, X0 = Math.min(xf, xb), X1 = Math.max(xf, xb);
  const zb = z1 - flap;
  b.box(X0, y, z0, X1, y + h - 0.05, zb, front, { bevel: 0.01 });
  b.box(Math.min(xf + face * 0.04, xb), y + h - 0.05, z0 - 0.04, Math.max(xf + face * 0.04, xb), y + h, zb, top, { bevel: 0.015, collide: false });
  // panels on the front
  const n = Math.max(1, Math.round((zb - z0) / 0.9));
  for (let i = 0; i < n; i++) {
    const a = z0 + ((zb - z0) * i) / n + 0.08, c = z0 + ((zb - z0) * (i + 1)) / n - 0.08;
    b.box(Math.min(xf, xf + face * 0.02), y + 0.2, a, Math.max(xf, xf + face * 0.02), y + h - 0.16, c, front, { collide: false, bevel: 0.008 });
    b.box(Math.min(xf, xf + face * 0.032), y + 0.26, a + 0.06, Math.max(xf, xf + face * 0.032), y + h - 0.22, c - 0.06, front, { collide: false, bevel: 0.006 });
  }
  // brass foot rail on little brackets
  b.shape(new THREE.CylinderGeometry(0.022, 0.022, zb - z0, 10).rotateX(Math.PI / 2), 'brass58', { pos: [xf + face * 0.16, y + 0.16, (z0 + zb) / 2], uv: 'keep', proxy: false });
  for (let zz = z0 + 0.3; zz < zb; zz += 1.4) b.box(Math.min(xf, xf + face * 0.16), y + 0.14, zz - 0.015, Math.max(xf, xf + face * 0.16), y + 0.18, zz + 0.015, 'brass58', { collide: false, bevel: 0 });
  // the flap, lifted and leaning back against the wall side (open)
  b.box(Math.min(xb, xb - face * 0.04), y + h - 0.05, zb, Math.max(xb, xb - face * 0.04), y + h - 0.05 + flap * 0.95, z1, top, { collide: false, bevel: 0.01 });
  return { X0, X1 };
}

// Numbered hooks: a run of oak rails on the wall (face at x = wx, facing `face`), from z0 to z1,
// at two heights, with a brass double hook and a small enamel number disc every 0.2 m.
export function hookRails(b, wx, z0, z1, face, y = 0, { heights = [1.45, 1.85] } = {}) {
  const hook = b.cached('kfHook', () => {
    const g = lathe([[0.006, 0], [0.008, 0.01], [0.006, 0.06], [0, 0.065]], 6);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const yy = p.getY(i); p.setXYZ(i, p.getX(i), yy - 0.03, p.getZ(i) + Math.sin(yy * 26) * 0.04); }
    g.computeVertexNormals(); return g;
  });
  const disc = b.cached('kfHookNo', () => boxUV(new THREE.CylinderGeometry(0.02, 0.02, 0.004, 10).rotateX(Math.PI / 2).toNonIndexed()));
  for (const hy of heights) {
    b.box(Math.min(wx, wx + face * 0.05), y + hy - 0.05, z0, Math.max(wx, wx + face * 0.05), y + hy + 0.05, z1, 'oakDoor', { collide: false, bevel: 0.008 });
    for (let zz = z0 + 0.12; zz < z1 - 0.05; zz += 0.2) {
      b.inst(hook, 'brass58', new THREE.Matrix4().makeRotationY(face > 0 ? Math.PI / 2 : -Math.PI / 2).setPosition(wx + face * 0.06, y + hy - 0.01, zz), { shadow: false });
      b.inst(disc, 'porcelain', new THREE.Matrix4().makeRotationY(face > 0 ? Math.PI / 2 : -Math.PI / 2).setPosition(wx + face * 0.052, y + hy + 0.03, zz), { shadow: false });
    }
  }
}

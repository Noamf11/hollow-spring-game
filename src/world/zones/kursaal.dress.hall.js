// kursaal.dress.hall.js: the auditorium, as the water left it. Programmes, a newspaper and pages of
// music afloat on the stalls with the seat cushions that came loose; the pit's lifebuoy drifted off
// its rail; a cello case half sunk where the pit ends; a chair from the pit floating legs up.
// Up in the dry: a coat thrown over a box's ledge, opera glasses and programmes on the ledges,
// a coat over a seat back in the dress circle, programmes on the circles' walkways, and in the
// projection booth the operator's paper and his cup.
import * as THREE from 'three';
import { H, stallsY } from './kursaal.hall.plan.js';
import { BOX_LEVELS, BOX_Z } from './kursaal.hall.house.js';
import { BOOTH } from './kursaal.hall.back.js';
import { cushion, celloCase, drape, operaGlasses, hat, cupSaucer, mat4, rng } from './kursaal.dress.kit.js';

export function dressHall(d) {
  d.in('hall');
  const R = rng(321);
  afloat(d, R);
  boxes(d, R);
  circles(d, R);
  d.in('booth');
  booth(d);
}

// ---------------------------------------------------------------- on the water
function afloat(d, R) {
  const level = H.water;
  const W = { x0: H.rect[0] + 0.6, x1: H.rect[2] - 0.6 };
  // Where the seat backs stand out of the water (the back rows) only the aisles are clear: paper
  // floats there; further forward the seats are under water and it floats anywhere.
  const deep = -98;
  const things = [];   // [x, z, r] of the floating things, kept clear of each other and of paper
  const clear = (x, z, r) => things.every(([a, b, q]) => Math.hypot(a - x, b - z) > r + q);
  const float = (x, z, r) => { things.push([x, z, r]); return [x, level, z]; };

  // the lifebuoy from the pit rail, lying flat, half its depth in the water
  const lb = float(3.4, -108.3, 0.45);
  // (the model stands upright, its ring's middle 0.42 m up: lay it down about that middle)
  const Mlb = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.PI / 2 + 0.06, 0.7, 0.04, 'YXZ')).setPosition(lb[0], level + 0.02, lb[2]).multiply(new THREE.Matrix4().makeTranslation(0, -0.42, 0));
  d.modelMatrix('lifebuoy', Mlb, { id: 'lifebuoy', on: 'water', pos: lb, loose: true });
  // a cello case, one end sunk deeper than the other
  const cc = float(-2.4, -107.4, 0.75);
  d.put(celloCase(), mat4(cc[0], level - 0.16, cc[2], 0.08, 0.75, 0.05));
  d.note('celloCase', cc, { id: 'celloCase', on: 'water', size: [1.4, 0.3, 0.5], walls: false });
  // a chair from the pit, floating legs up over the pit
  const ch = float(4.6, -110.7, 0.5);
  d.model('painted_wooden_chair_02', ch[0], level + 0.42, ch[2], { rot: [Math.PI, 2.1, 0.12], on: 'water', id: 'floatingChair', loose: true });
  // seat cushions that floated off their seats
  for (let i = 0, tries = 0; i < 8 && tries < 80; tries++) {
    const z = -108.5 + R() * (108.5 + deep), x = W.x0 + R() * (W.x1 - W.x0);
    if (!clear(x, z, 0.5)) continue;
    d.put(cushion(), mat4(x, level - 0.012, z, (R() - 0.5) * 0.08, R() * 6.28, (R() - 0.5) * 0.08));
    float(x, z, 0.35); d.note('cushion', [x, level, z], { on: 'water', size: [0.46, 0.08, 0.4], walls: false });
    i++;
  }
  // paper: programmes, music, tickets, a newspaper, over the deep part and down the aisles
  const avoid = things.map(([x, z, r]) => [x - r - 0.2, z - r - 0.2, x + r + 0.2, z + r + 0.2]);
  const list = ['programme.cover', 'programme.inner', 'programme.back', 'music.page', 'music.violin1', 'ticket.parterre', 'programme.cover', 'music.cello'];
  d.floating(list, { x0: W.x0, z0: -108.6, x1: W.x1, z1: deep, level }, 22, { seed: 17, avoid, margin: 0 });
  d.floating(['news.back'], { x0: -3, z0: -104, x1: 3, z1: -100, level }, 1, { seed: 3, avoid, margin: 0 });
  for (const [x0, x1, seed] of [[-0.45, 0.45, 41], [-8.3, -7.3, 42], [7.3, 8.3, 43]]) d.floating(['programme.cover', 'ticket.parterre', 'programme.back'], { x0, z0: deep, x1, z1: -88.6, level }, 3, { seed, margin: 0 });
  void stallsY;
}

// ---------------------------------------------------------------- the boxes
function boxes(d, R) {
  const [low] = BOX_LEVELS;
  const zc = (i) => (BOX_Z[i] + BOX_Z[i + 1]) / 2;
  const top = (L) => L.y + 0.9, mid = (sx) => sx * (H.boxes.x - 0.1);
  // a coat thrown over the ledge of the middle box on the east side, hanging into the house
  {
    const L = low, x = mid(1), z = zc(1) + 0.15;
    const M = new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(x, top(L), z);
    d.put(drape({ width: 0.5, front: 0.32, back: 0.72, depth: 0.27, seed: 9, hemW: 0.6 }), M);
    d.note('coat', [x, top(L), z], { id: 'boxCoat', on: 'surface', size: [0.6, 0.8, 0.3], walls: false });
  }
  // opera glasses and programmes left on the ledges (along the ledge, on the velvet)
  {
    const x = mid(-1), z = zc(0) - 0.2;
    d.put(operaGlasses(), [x, top(low), z, 0.3]);
    d.note('operaGlasses', [x, top(low), z], { id: 'operaGlasses', on: 'surface', size: [0.1, 0.05, 0.1] });
  }
  for (const [sx, L, i, name] of [[-1, low, 0, 'programme.cover'], [-1, low, 2, 'programme.inner'], [1, low, 0, 'programme.cover'], [1, BOX_LEVELS[1], 1, 'programme.back'], [-1, BOX_LEVELS[1], 2, 'programme.cover']]) {
    const nm = name === 'programme.inner';
    d.paper(name, mid(sx), top(L) + 0.002, zc(i) + (R() - 0.5) * 0.6, { yaw: (nm ? 0 : Math.PI / 2) + (R() - 0.5) * 0.25, size: nm ? [0.24, 0.17] : undefined, curl: 'u', bend: 0.01, on: 'surface', res: 3 });
  }
  // a ticket and a programme on the floor of a box
  d.paper('ticket.loge', 10.2, null, zc(1) - 0.4, { yaw: 2, curl: 'corner', bend: 0.006, from: low.y + 0.3, res: 2 });
  d.paper('programme.cover', -10.5, null, zc(2) + 0.3, { yaw: 0.7, curl: 'roll', bend: 0.02, from: low.y + 0.3, res: 3 });
}

// ---------------------------------------------------------------- the circles
// Seat backs of the circles are instances of the architecture's seat shape: found by position.
function seatBack(d, target) {
  const parts = d.b._cache.get('seatParts');
  if (!parts) return null;
  const id = parts.back.userData.hsId;
  let best = null, bd = Infinity;
  const p = new THREE.Vector3();
  for (const [key, e] of d.b.insts) {
    if (!key.startsWith(id + '|')) continue;
    for (const m of e.matrices) { p.setFromMatrixPosition(m); const dd = p.distanceToSquared(target); if (dd < bd) { bd = dd; best = m; } }
  }
  return best;
}
// the frame on top of a seat's back (and its shell): x along the top edge, y up the back, z behind
function backTop(M) {
  return M.clone().multiply(new THREE.Matrix4().makeRotationX(-0.21).setPosition(0, 0.46, 0.24)).multiply(new THREE.Matrix4().makeTranslation(0, 0.5, 0.012));
}
function circles(d, R) {
  // the dress circle: a coat over a seat back in the last rows; programmes on seats' level and on
  // the walkway at the back (by the bookmark)
  const s = seatBack(d, new THREE.Vector3(-4.8, H.dress.top - 0.3, -91.6));
  if (s) {
    d.put(drape({ width: 0.46, front: 0.36, back: 0.55, depth: 0.1, seed: 4 }), backTop(s));
    d.note('coat', new THREE.Vector3().setFromMatrixPosition(backTop(s)).toArray(), { id: 'circleCoat', on: 'prop', size: [0.5, 0.9, 0.2], walls: false });
  }
  d.scatter(['programme.cover', 'ticket.balcon', 'programme.back', 'programme.inner'], { x0: -7.8, z0: -89.4, x1: -3.2, z1: -88.0 }, 5, { seed: 61, from: H.dress.top + 0.3 });
  d.scatter(['programme.cover', 'ticket.balcon'], { x0: 2.5, z0: -89.4, x1: 6.5, z1: -88.0 }, 3, { seed: 62, from: H.dress.top + 0.3 });
  // the upper circle: a hat left on the walkway, programmes
  const hx = 6.4, hz = -89.1, hy = d.floor(hx, hz, H.upper.top + 0.3);
  d.put(hat(), [hx, hy, hz, 2.2]);
  d.note('hat', [hx, hy, hz], { id: 'upperHat', size: [0.34, 0.13, 0.38] });
  d.scatter(['programme.cover', 'ticket.balcon', 'programme.back'], { x0: 4.0, z0: -89.4, x1: 8.4, z1: -88.0 }, 4, { seed: 63, from: H.upper.top + 0.3 });
  d.scatter(['programme.cover', 'ticket.balcon'], { x0: -7.5, z0: -89.4, x1: -3.5, z1: -88.0 }, 2, { seed: 64, from: H.upper.top + 0.3 });
}

// ---------------------------------------------------------------- the projection booth
function booth(d) {
  // the operator's evening paper left on his chair by the follow-spot, his cup on the rewind bench
  // between the spools (both in the booth's architecture, kursaal.hall.back.js)
  const B = BOOTH;
  d.paper('news.front', -0.22, B.y + 0.48, B.z0 + 1.27, { yaw: 1.75, curl: 'tent', bend: 0.025, size: [0.34, 0.48], on: 'surface', id: 'boothNewspaper', res: 4 });
  const rx = B.x0 + 0.12 + 0.2, rz = (B.z0 + B.z1) / 2, ry = B.y + 0.83;
  d.put(cupSaucer(false), [rx, ry, rz, 1.0]);
  d.note('cup', [rx, ry, rz], { id: 'boothCup', on: 'surface' });
  d.poster('programme.cover', [0.4, B.y + 1.6, B.z1 - 0.002], [0, 0, -1], { rot: 0.05, peel: 0.3, corner: 3, seed: 2 });
}

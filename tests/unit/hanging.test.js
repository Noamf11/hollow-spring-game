// Hanging things (src/physics/hanging.js): they swing like pendulums, settle by themselves, heavy
// ones barely move, ropes bend, and the wind leans them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Hanging } from '../../src/physics/hanging.js';
import { TUNING } from '../../src/tuning.js';

const DT = 1 / 60, g = TUNING.motion.gravity;

test('a lamp swings with the period of a pendulum', () => {
  for (const L of [0.8, 1.5, 4.6]) {
    const h = new Hanging({ anchor: [0, 5, 0], length: L, kind: 'lamp', settle: 1e6 });
    h.push(0.3 * h.mass, 0, 0);       // a small knock: 0.3 m/s sideways
    // time between the end crossing x = 0 going the same way
    const cross = []; let lastX = 0, t = 0;
    for (; t < 30 && cross.length < 5; t += DT) {
      h.step(DT); const x = h.pos[h.links * 3];
      if (lastX < 0 && x >= 0) cross.push(t - DT * (x / (x - lastX)));
      lastX = x;
    }
    const T = (cross[cross.length - 1] - cross[0]) / (cross.length - 1), want = 2 * Math.PI * Math.sqrt(L / g);
    assert.ok(Math.abs(T - want) / want < 0.02, `L = ${L} m: period ${T.toFixed(3)} s, a pendulum's is ${want.toFixed(3)} s`);
  }
});

test('a knock swings it, and it settles back to straight below its anchor', () => {
  const h = new Hanging({ anchor: [0, 5, 0], length: 1, kind: 'lamp' });
  h.push(1.2 * h.mass, 0, 0.5 * h.mass);
  let most = 0;
  for (let t = 0; t < 2; t += DT) { h.step(DT); most = Math.max(most, h.offset()); }
  assert.ok(most > 0.2, `swung ${most.toFixed(2)} m out`);
  for (let t = 0; t < 40; t += DT) h.step(DT);
  assert.ok(h.offset() < 0.005 && h.asleep, `settled (${h.offset().toFixed(4)} m), at rest`);
  const e = h.end([0, 0, 0]);
  assert.ok(Math.abs(e[1] - 4) < 1e-6 && Math.hypot(e[0], e[2]) < 1e-6, 'straight below, cord at its length');
});

test('the same knock barely moves a chandelier, and swings a rope more than a lamp', () => {
  const swing = (o) => { const h = new Hanging(Object.assign({ anchor: [0, 10, 0] }, o)); h.push(20, 0, 0); let m = 0; for (let t = 0; t < 4; t += DT) { h.step(DT); m = Math.max(m, h.offset()); } return m; };
  const ch = swing({ length: 4.6, kind: 'chandelier' }), lamp = swing({ length: 1, kind: 'lamp', mass: 6 }), rope = swing({ length: 3, kind: 'sandbag', mass: 4 });
  assert.ok(ch < 0.25 * lamp, `chandelier ${ch.toFixed(3)} m, cord lamp ${lamp.toFixed(3)} m`);
  assert.ok(rope > lamp * 0.8, `sandbag on a rope ${rope.toFixed(3)} m`);
});

test('a rope keeps its length and bends', () => {
  const h = new Hanging({ anchor: [0, 10, 0], length: 4, kind: 'rope' });
  h.push(3, 0, 0);
  let bent = 0;
  for (let t = 0; t < 1.5; t += DT) {
    h.step(DT);
    // its middle is not on the line from the anchor to its end
    const m = Math.floor(h.links / 2) * 3, e = h.links * 3, f = Math.floor(h.links / 2) / h.links;
    bent = Math.max(bent, Math.hypot(h.pos[m] - (h.pos[0] + (h.pos[e] - h.pos[0]) * f), h.pos[m + 1] - (h.pos[1] + (h.pos[e + 1] - h.pos[1]) * f)));
  }
  let len = 0; for (let i = 0; i < h.links; i++) len += Math.hypot(h.pos[i * 3 + 3] - h.pos[i * 3], h.pos[i * 3 + 4] - h.pos[i * 3 + 1], h.pos[i * 3 + 5] - h.pos[i * 3 + 2]);
  assert.ok(Math.abs(len - 4) < 0.08, `length ${len.toFixed(3)} m`);
  assert.ok(bent > 0.01, `bent ${bent.toFixed(3)} m`);
});

test('a steady wind leans a light lamp a little, and not a chandelier', () => {
  const windAt = (x, y, z, o) => { o.x = 2; o.y = 0; o.z = 0; return o; };
  const lean = (o) => { const h = new Hanging(Object.assign({ anchor: [0, 10, 0] }, o)); for (let t = 0; t < 20; t += DT) h.step(DT, windAt); return h.pos[h.links * 3]; };
  const lamp = lean({ length: 1, kind: 'lamp' }), ch = lean({ length: 4.6, kind: 'chandelier' });
  assert.ok(lamp > 0.01 && lamp < 0.2, `lamp leans ${lamp.toFixed(3)} m downwind`);
  assert.ok(ch < lamp, `chandelier ${ch.toFixed(4)} m`);
});

test('turn(): carries straight down onto the cord', () => {
  const h = new Hanging({ anchor: [0, 5, 0], length: 1 });
  h.pos[3] = Math.sin(0.3); h.pos[4] = 5 - Math.cos(0.3); h.pos[5] = 0;
  const q = h.turn([0, 0, 0, 1]);
  // rotate (0, -1, 0) by q
  const [x, y, z, w] = q, vx = 0, vy = -1, vz = 0;
  const ix = w * vx + y * vz - z * vy, iy = w * vy + z * vx - x * vz, iz = w * vz + x * vy - y * vx, iw = -x * vx - y * vy - z * vz;
  const rx = ix * w + iw * -x + iy * -z - iz * -y, ry = iy * w + iw * -y + iz * -x - ix * -z;
  assert.ok(Math.abs(rx - Math.sin(0.3)) < 1e-9 && Math.abs(ry + Math.cos(0.3)) < 1e-9);
});

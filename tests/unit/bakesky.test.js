// The bake's sky (tools/bake/skyhdr.py): the photographed sky the game draws, with the photo's own
// sun taken out (the sun layer and the live sun already hold the sun) and turned the way the game
// turns it (turnFor in src/engine/skydome.js), so the baked light and the visible sky agree.
// Checked on a made-up sky whose sun we placed ourselves, and on the game's real golden hour sky.
// Needs python3 with numpy (Pillow for the .webp); skipped without them. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { turnFor } from '../../src/engine/skydome.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const SCRIPT = path.join(ROOT, 'tools', 'bake', 'skyhdr.py');
const python = spawnSync('python3', ['-I', '-c', 'import numpy, PIL'], { encoding: 'utf8' });
const noPython = python.status !== 0 && 'needs python3 with numpy and Pillow';
// the bake's sun: where the committed bake put it (golden hour, low in the west-south-west)
const BAKE_SUN = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/lightmaps/greatHall/lightmap.json'), 'utf8')).bake.sun.dir;

function check(picture, sunU, sunDir, extra = []) {
  const r = spawnSync('python3', ['-I', SCRIPT, '--check', picture, '--sun-u', String(sunU), '--sun-dir', sunDir.join(','), ...extra],
    { encoding: 'utf8', maxBuffer: 1 << 24 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

// the game's layout of a sky picture: row 0 straight up, column u = atan2(z, x) / 2pi + 0.5
const dirOf = (r, c, W, H) => {
  const lat = (0.5 - (r + 0.5) / H) * Math.PI, phi = ((c + 0.5) / W - 0.5) * 2 * Math.PI;
  return [Math.cos(lat) * Math.cos(phi), Math.sin(lat), Math.cos(lat) * Math.sin(phi)];
};
const angleDeg = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180 / Math.PI;
const uOf = (d) => Math.atan2(d[2], d[0]) / (2 * Math.PI) + 0.5;

function writeNpy(file, data, shape) {
  let head = `{'descr': '<f4', 'fortran_order': False, 'shape': (${shape.join(', ')}), }`;
  head += ' '.repeat(63 - ((10 + head.length) % 64)) + '\n';
  const pre = Buffer.alloc(10);
  Buffer.from('\x93NUMPY', 'latin1').copy(pre); pre[6] = 1; pre[7] = 0; pre.writeUInt16LE(head.length, 8);
  fs.writeFileSync(file, Buffer.concat([pre, Buffer.from(head, 'latin1'), Buffer.from(data.buffer)]));
}

test('bake sky: a made-up sky loses exactly its sun, keeps its cloud, and turns its sun onto ours', { skip: noPython }, (t) => {
  const W = 1024, H = 512, rs = 228, cs = 371;           // the sun: about 9.8 degrees up, u = 0.363
  const sunD = dirOf(rs, cs, W, H), cloudD = dirOf(110, 150, W, H);
  const data = new Float32Array(W * H * 3);
  let sunEnergy = 0;                                      // the sun's own light, as the picture holds it
  for (let r = 0; r < H; r++) {
    const dOmega = (2 * Math.PI / W) * (Math.PI / H) * Math.cos((0.5 - (r + 0.5) / H) * Math.PI);
    for (let c = 0; c < W; c++) {
      const d = dirOf(r, c, W, H), a = angleDeg(d, sunD), k = (r * W + c) * 3;
      const sky = 1 + 0.4 * Math.sin(c / W * 6.283) * Math.max(0, d[1]);
      const cloud = angleDeg(d, cloudD) < 3 ? 6 : 0;      // a bright cloud, dimmer than the sun
      const sun = 2000 * Math.exp(-((a / 0.3) ** 2)) + 3 * Math.exp(-((a / 0.6) ** 2));
      sunEnergy += sun * dOmega * Math.cos(a * Math.PI / 180);
      data[k] = 0.6 * sky + cloud + sun; data[k + 1] = 0.75 * sky + cloud + 0.75 * sun; data[k + 2] = 1.1 * sky + cloud + 0.4 * sun;
    }
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-sky-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'made-up.npy');
  writeNpy(file, data, [H, W, 3]);
  const sunU = (cs + 0.5) / W;
  const out = check(file, sunU, BAKE_SUN, ['--range', '100000']);
  const p = out.report.pictures[0];
  // the sun is found where we put it
  assert.deepEqual([p.sun.row, p.sun.col], [rs, cs]);
  // masking: the brightest point left is the cloud, not the sun
  assert.ok(out.brightestAfter.degFromPhotoSun > p.sun.radiusDeg + 1, JSON.stringify(out.brightestAfter));
  assert.ok(angleDeg(dirOf(out.brightestAfter.row, Math.round(out.brightestAfter.u * W - 0.5), W, H),
    dirOf(110, (Math.round(150 + (out.turnedSunU - sunU) * W) % W + W) % W, W, H)) < 4, 'the brightest point is the cloud');
  // and what it took out is the sun's light (its luminance, on a surface facing it)
  const removed = p.sun.removedFacingSun, want = sunEnergy * (0.2126 + 0.7152 * 0.75 + 0.0722 * 0.4);
  assert.ok(removed > 0.9 * want && removed < 1.05 * want, `removed ${removed}, the sun had ${want}`);
  // turning: the photo's sun lands on the bake sun's column, by the same number the game turns by
  assert.ok(Math.abs(out.turnedSunU - uOf(BAKE_SUN)) <= 1 / W, `${out.turnedSunU} vs ${uOf(BAKE_SUN)}`);
  assert.equal(out.turnedSunRow, rs, 'turning keeps the height');
  const game = turnFor({ sunU }, { x: BAKE_SUN[0], y: BAKE_SUN[1], z: BAKE_SUN[2] });
  assert.ok(Math.abs(p.turn - game) < 1e-9, `bake turns ${p.turn}, the game ${game}`);
});

test('bake sky: the game\'s golden hour sky, its sun masked and turned like the game turns it', { skip: noPython }, () => {
  const info = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/skies/index.json'), 'utf8')).golden_hour;
  const pictures = [path.join(ROOT, 'assets/skies/golden_hour.webp')];         // the game's own copy
  if (fs.existsSync(path.join(ROOT, info.hdr))) pictures.push(path.join(ROOT, info.hdr));   // the raw HDR, if here
  for (const f of pictures) {
    const out = check(f, info.sunU, BAKE_SUN, ['--range', String(info.range), '--gain', '1.13']);
    const p = out.report.pictures[0], W = out.size[0];
    assert.equal(p.sun.col, Math.round(info.sunU * W - 0.5), `${f}: the sun is in the column the game turns to ours`);
    assert.ok(p.sun.elevationDeg > 0 && p.sun.elevationDeg < 20, `${f}: a low sun (${p.sun.elevationDeg})`);
    assert.ok(out.brightestAfter.degFromPhotoSun > 2 * p.sun.radiusDeg, `${f}: brightest point after masking ${JSON.stringify(out.brightestAfter)}`);
    // the photo's sun is behind a cloud bank: taking it out costs little of the sky's light
    assert.ok(p.sunRemovedPercent > 0 && p.sunRemovedPercent < 1, `${f}: removed ${p.sunRemovedPercent} %`);
    assert.ok(Math.abs(out.turnedSunU - uOf(BAKE_SUN)) <= 1 / W, `${f}: ${out.turnedSunU} vs ${uOf(BAKE_SUN)}`);
    assert.ok(Math.abs(p.turn - turnFor(info, { x: BAKE_SUN[0], y: BAKE_SUN[1], z: BAKE_SUN[2] })) < 1e-9);
  }
});

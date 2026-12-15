// Small textures the water and steam paint for themselves at start-up (no image files).
import * as THREE from 'three';
import { rng } from '../../util.js';
import { fbm } from '../textures/noise.js';

// A tile of gentle wave slopes for the water surface. The height field is a sum of waves whose
// counts per tile are whole numbers, so the tile repeats with no seam. Long waves are stronger
// than short ones, like on real calm water. Each pixel stores the slope in x (red) and in z
// (green), mapped from -1..1 to 0..255. The shader layers three copies of it at different
// sizes, drifting in different directions, so the repeat never shows. Blue holds a separate
// soft noise for the dusty film on murky water.
export function waveSlopeTexture(size = 256, seed = 11) {
  const R = rng(seed), waves = [];
  for (let i = 0; i < 40; i++) {
    const k = 2 + Math.floor(Math.pow(R(), 1.7) * 20);
    const a = R() * Math.PI * 2;
    let kx = Math.round(Math.cos(a) * k), ky = Math.round(Math.sin(a) * k);
    if (!kx && !ky) kx = 1;
    const kk = Math.hypot(kx, ky);
    waves.push([kx, ky, Math.pow(kk, -1.55) * (0.6 + R() * 0.8), R() * Math.PI * 2]);
  }
  const n = size * size, sx = new Float32Array(n), sz = new Float32Array(n);
  let maxS = 1e-6;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size; let gx = 0, gy = 0;
    for (const [kx, ky, amp, ph] of waves) {
      const s = Math.sin(6.2831853 * (kx * u + ky * v) + ph) * amp * 6.2831853;
      gx -= s * kx; gy -= s * ky;
    }
    const i = y * size + x; sx[i] = gx; sz[i] = gy;
    maxS = Math.max(maxS, Math.abs(gx), Math.abs(gy));
  }
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    data[i * 4] = Math.round((sx[i] / maxS * 0.5 + 0.5) * 255);
    data[i * 4 + 1] = Math.round((sz[i] / maxS * 0.5 + 0.5) * 255);
    // Blue: patches of dust and pollen floating on still water that nobody has skimmed for
    // years (the shader thresholds it into blotches and drifting streaks).
    const x = i % size, y = (i / size) | 0;
    data[i * 4 + 2] = Math.round(fbm(x / size, y / size, 3, 5, seed + 7, 0.55) * 255); data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  t.name = 'water-slopes';
  return t;
}

// Soft cloudy noise for steam wisps: two different noises in red and green, so one sprite can
// look different from the next by mixing them.
export function wispTexture(size = 64, seed = 5) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = (y * size + x) * 4;
    data[i] = Math.round(fbm(u, v, 4, 4, seed) * 255);
    data[i + 1] = Math.round(fbm(u, v, 3, 4, seed + 101) * 255);
    data[i + 2] = 0; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true; t.name = 'steam-wisps';
  return t;
}

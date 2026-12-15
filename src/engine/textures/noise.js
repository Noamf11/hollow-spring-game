// Noise functions used to paint textures in code. Everything here is "periodic": the pattern
// repeats exactly after `period` cells, so a painted texture tiles without visible seams.

export function hash(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const mod = (a, n) => ((a % n) + n) % n;

// Value noise: smooth random values between grid points.
export function vnoise(x, y, px, py, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const xa = mod(x0, px), xb = (xa + 1) % px, ya = mod(y0, py), yb = (ya + 1) % py;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hash(xa, ya, seed), b = hash(xb, ya, seed), c = hash(xa, yb, seed), d = hash(xb, yb, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// Fractal noise: several layers of value noise, each twice as fine and half as strong.
export function fbm(u, v, period, octaves, seed, gain = 0.5) {
  let amp = 0.5, sum = 0, norm = 0, f = period;
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(u * f, v * f, f, f, seed + i * 31);
    norm += amp; amp *= gain; f *= 2;
  }
  return sum / norm;
}

// Like fbm but stretched: different periods along u and v (wood grain, drip streaks, scratches).
export function fbm2(u, v, pu, pv, octaves, seed, gain = 0.5) {
  let amp = 0.5, sum = 0, norm = 0, fu = pu, fv = pv;
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(u * fu, v * fv, fu, fv, seed + i * 31);
    norm += amp; amp *= gain; fu *= 2; fv *= 2;
  }
  return sum / norm;
}

// Ridged noise: sharp creases, good for veins and cracks. Returns 1 on the crease lines.
export function ridged(u, v, period, octaves, seed) {
  let amp = 0.5, sum = 0, norm = 0, f = period;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(2 * vnoise(u * f, v * f, f, f, seed + i * 31) - 1);
    sum += amp * n * n; norm += amp; amp *= 0.5; f *= 2;
  }
  return sum / norm;
}

// Cellular (Worley) noise. out[0] = distance to nearest cell point, out[1] = second nearest,
// out[2] = a random number that identifies the nearest cell.
export function worley(u, v, period, seed, out) {
  const x = u * period, y = v * period;
  const xi = Math.floor(x), yi = Math.floor(y);
  let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j;
    const wx = mod(cx, period), wy = mod(cy, period);
    const px = cx + hash(wx, wy, seed), py = cy + hash(wx, wy, seed + 7);
    const dx = px - x, dy = py - y, d = Math.sqrt(dx * dx + dy * dy);
    if (d < d1) { d2 = d1; d1 = d; id = hash(wx, wy, seed + 13); } else if (d < d2) d2 = d;
  }
  out[0] = d1; out[1] = d2; out[2] = id;
  return out;
}

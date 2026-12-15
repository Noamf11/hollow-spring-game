// Cloth: curtains, banners and drapes as a net of small weights joined by threads that keep their
// length (position-based "verlet" cloth). Plain numbers only (no three.js), so Node can test it;
// src/world/kit/moving.js makes the mesh and src/engine/motion.js runs it in the game.
//
// How it moves, each fixed step:
//   1. every weight keeps going the way it went (its last two positions), a little slowed by the
//      air, pulled down by gravity and pushed by the wind: only the part of the wind that hits the
//      cloth face-on pushes, as on a sail (so a curtain edge-on to a draft hardly moves);
//   2. the threads are pulled back to their length a few times over: along and across the weave
//      (stretch: fabric hardly gives) and across two weights (bend: velvet falls in soft folds,
//      canvas in stiff ones);
//   3. weights on the rail stay on the rail (the rail can move: a curtain drawn open), weights in a
//      tie-back stay within its loop, and nothing passes through the floor, the wall behind, the
//      player's body or a thrown ball. What a ball pushes aside it pays for: the push is counted, so
//      the ball loses the same speed (a ball thrown into a heavy curtain drops).
// A cloth that has hung still for a while sleeps (costs nothing) until something touches it, the
// air picks up, or its rail moves.
import { TUNING } from '../tuning.js';

// The look of the cloth far away, where it is not simulated: the vertex shader leans it in the wind
// and lets it flutter (src/world/kit/moving.js, SWAY_GLSL). This is the same formula in JavaScript,
// so that when a far cloth comes near, the simulation can start exactly where the shader had it
// (no jump). rest: [x, y, z] of the weight, depth: how far below the rail it hangs (m),
// W: the wind at the cloth {x, y, z}, K: { lean, flutter, time }.
export function swayOffset(rx, rz, depth, W, K, out) {
  const s2 = W.x * W.x + W.z * W.z, s = Math.sqrt(s2);
  const lean = Math.min(K.lean * s2, 0.6);                   // tan of the lean angle
  const c = 1 / Math.sqrt(1 + lean * lean), sn = lean * c;   // its cos and sin
  const dx = s > 1e-4 ? W.x / s : 0, dz = s > 1e-4 ? W.z / s : 0;
  const fl = K.flutter * s * depth * Math.sin(K.time * 2.3 - depth * 1.7 + rx * 1.3 + rz * 0.9);
  out[0] = dx * (depth * sn + fl); out[1] = -depth * (1 - c); out[2] = dz * (depth * sn + fl);
  return out;
}
// The same in GLSL (kept next to the JavaScript so the two never drift apart).
export const SWAY_GLSL = /* glsl */ `
vec3 hsSway( vec4 r ) {
  vec2 wh = uClothW.xz; float s2 = dot( wh, wh ); float s = sqrt( s2 );
  float lean = min( uClothK.x * s2, 0.6 );
  float c = inversesqrt( 1.0 + lean * lean ); float sn = lean * c;
  vec2 dir = s > 1e-4 ? wh / s : vec2( 0.0 );
  float fl = uClothK.y * s * r.w * sin( uClothK.z * 2.3 - r.w * 1.7 + r.x * 1.3 + r.z * 0.9 );
  return vec3( dir.x * ( r.w * sn + fl ), -r.w * ( 1.0 - c ), dir.y * ( r.w * sn + fl ) );
}`;

// ---------------------------------------------------------------------------------------------
// Making a cloth: one or more panels, each a grid of weights hanging below a rail.
//
// panels: [{ a: [x,y,z], b: [x,y,z], height, gather: 'a'|'b'|null, front: [x, z] }]
//   a -> b is the rail (the top edge), height the drop; gather: the end the panel is drawn to when
//   opened; front: which side the folds bulge to first (the room side).
// spacing: [across, down] between weights (m) along the fabric
// fullness: how much more fabric than rail (1 = flat like a banner, 1.5 = a well gathered curtain):
//   the extra width hangs in folds, `foldColumns` weights per fold
// pins: 'all' (every top weight on the rail), 'ends' (only the two top corners: a drape), or a
//   number n (every n-th top weight: rings)
// torn: 0..1, how ragged the bottom edge is (and a few slits up from it); seed: which rags
export function clothGrid({ panels, spacing = [0.16, 0.2], fullness = 1.5, foldColumns = 4, pins = 'all', torn = 0, seed = 1 }) {
  const P = [], UV = [], DEPTH = [], ALIVE = [], COL = [], ROW = [];
  const grids = [], pinList = [];
  let uOff = 0;
  const rnd = mulberry(seed * 977 + 13);
  for (const pa of panels) {
    const ax = pa.a[0], ay = pa.a[1], az = pa.a[2], bx = pa.b[0], by = pa.b[1], bz = pa.b[2];
    const rail = Math.hypot(bx - ax, by - ay, bz - az);
    const fabric = rail * Math.max(1, fullness);
    const nx = Math.max(2, Math.round(fabric / spacing[0]) + 1), ny = Math.max(2, Math.round(pa.height / spacing[1]) + 1);
    const sx = fabric / (nx - 1), sy = pa.height / (ny - 1);
    // the folds: the fabric zig-zags in and out of the rail's line, so its length fits the rail
    const step = rail / (nx - 1), amp = fullness > 1.0001 ? foldDepth(sx, step, foldColumns) : 0;
    let fx = pa.front ? pa.front[0] : 0, fz = pa.front ? pa.front[1] : 0;
    if (!pa.front) { fx = -(bz - az) / rail; fz = (bx - ax) / rail; }   // default: the rail's left side
    const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    const base = P.length / 3;
    // torn: each column ends a little higher than the full drop (its weights a little closer
    // together), by a random amount that wanders from column to column: a frayed, uneven hem
    const ragged = [];
    for (let c = 0; c < nx; c++) ragged.push(torn > 0 ? 1 - torn * 0.35 * Math.min(1, Math.max(0, 0.45 + 0.35 * Math.sin(c * 0.9 + seed) * Math.sin(c * 0.37 + seed * 2.1) + 0.45 * (rnd() - 0.3))) : 1);
    const slits = new Set();
    if (torn > 0.2) for (let k = 0; k < Math.floor(torn * 3); k++) slits.add(1 + Math.floor(rnd() * (nx - 2)));
    for (let r = 0; r < ny; r++) {
      for (let c = 0; c < nx; c++) {
        const f = c / (nx - 1), off = amp * Math.sin((c / foldColumns) * Math.PI * 2);
        const dy = r * sy * ragged[c];
        P.push(ax + (bx - ax) * f + fx * off, ay + (by - ay) * f - dy, az + (bz - az) * f + fz * off);
        UV.push(uOff + c * sx, dy);
        DEPTH.push(dy);
        ALIVE.push(1);
        COL.push(c); ROW.push(r);
      }
    }
    // a slit: the threads between two columns are cut from the bottom up to a third of the drop
    const cut = (c, r) => slits.has(c) && r > (ny - 1) * 0.62;
    grids.push({ base, nx, ny, sx, sy, amp, fx, fz, ax, ay, az, bx, by, bz, gather: pa.gather || null, cut, foldColumns });
    for (let c = 0; c < nx; c++) {
      const on = pins === 'all' || (pins === 'ends' && (c === 0 || c === nx - 1)) || (typeof pins === 'number' && (c % pins === 0 || c === nx - 1));
      if (on) pinList.push({ i: base + c, g: grids.length - 1, c });
    }
    uOff += fabric + 0.5;
  }
  const n = P.length / 3;
  // threads: [a, b, rest length, stiffness 0..1]
  const ca = [], cb = [], cl = [], ck = [];
  const pos = new Float32Array(P);
  const add = (i, j, k) => {
    if (!ALIVE[i] || !ALIVE[j]) return;
    ca.push(i); cb.push(j); ck.push(k);
    cl.push(Math.hypot(pos[i * 3] - pos[j * 3], pos[i * 3 + 1] - pos[j * 3 + 1], pos[i * 3 + 2] - pos[j * 3 + 2]));
  };
  const tris = [];
  for (const g of grids) {
    const id = (c, r) => g.base + r * g.nx + c;
    for (let r = 0; r < g.ny; r++) for (let c = 0; c < g.nx; c++) {
      if (c + 1 < g.nx && !g.cut(c, r)) add(id(c, r), id(c + 1, r), 1);          // across the weave
      if (r + 1 < g.ny) add(id(c, r), id(c, r + 1), 1);                            // down
      if (c + 2 < g.nx && !g.cut(c, r) && !g.cut(c + 1, r)) add(id(c, r), id(c + 2, r), -1);   // bend (stiffness set below)
      if (r + 2 < g.ny) add(id(c, r), id(c, r + 2), -1);
      if (c + 1 < g.nx && r + 1 < g.ny && !g.cut(c, r)) {
        const i00 = id(c, r), i10 = id(c + 1, r), i01 = id(c, r + 1), i11 = id(c + 1, r + 1);
        if (ALIVE[i00] && ALIVE[i10] && ALIVE[i01] && ALIVE[i11]) tris.push(i00, i01, i10, i10, i01, i11);
        else if (ALIVE[i00] && ALIVE[i10] && ALIVE[i01]) tris.push(i00, i01, i10);
      }
    }
  }
  // per weight: which grid, column and row (for normals and the wind's spread over the cloth)
  return {
    n, pos, uv: new Float32Array(UV), depth: new Float32Array(DEPTH), alive: new Uint8Array(ALIVE),
    col: new Int16Array(COL), row: new Int16Array(ROW), grids, pins: pinList,
    cons: { a: Int32Array.from(ca), b: Int32Array.from(cb), len: Float32Array.from(cl), k: Float32Array.from(ck) },
    tris: Uint32Array.from(tris),
  };
}

// How far the fabric must zig-zag in and out so that `fabricStep` of cloth spans `railStep` of
// rail, with a fold every `cols` weights (a sine: the steepest part is 2*PI*amp/cols per weight).
function foldDepth(fabricStep, railStep, cols) {
  if (fabricStep <= railStep) return 0;
  // the mean stretch of a sine of amplitude A sampled every step: solve by a few halvings
  let lo = 0, hi = fabricStep * cols;
  for (let k = 0; k < 40; k++) {
    const A = (lo + hi) / 2;
    let len = 0;
    for (let c = 0; c < cols; c++) { const d = A * (Math.sin(((c + 1) / cols) * Math.PI * 2) - Math.sin((c / cols) * Math.PI * 2)); len += Math.hypot(railStep, d); }
    if (len / cols > fabricStep) hi = A; else lo = A;
  }
  return lo;
}

// Where rail weight c of panel g hangs when the panel is drawn t open (0..1), into out.
export function railPoint(g, c, t, stack, out) {
  const f = c / (g.nx - 1);
  // toward the gather end: the panel's rail weights close up into `stack` of the rail
  const fo = g.gather === 'b' ? 1 - stack * (1 - f) : stack * f;
  const fp = f + (fo - f) * t;
  const rail = Math.hypot(g.bx - g.ax, g.by - g.ay, g.bz - g.az);
  const step = (rail * (1 + (stack - 1) * t)) / (g.nx - 1);
  const amp = g.amp > 0 || t > 0 ? foldDepth(g.sx, step, g.foldColumns) : 0;
  const off = amp * Math.sin((c / g.foldColumns) * Math.PI * 2);
  out[0] = g.ax + (g.bx - g.ax) * fp + g.fx * off; out[1] = g.ay + (g.by - g.ay) * fp; out[2] = g.az + (g.bz - g.az) * fp + g.fz * off;
  return out;
}

function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------------------------------------
// The simulation of one cloth (made from clothGrid()).
// opts: density (kg per m² of fabric: velvet 0.6, canvas 0.35, silk 0.1), bend (0..1, how stiff
// its folds are), floor (y or null), wall ({ n: [x,y,z], d } or null: the plane the cloth stays in
// front of, n . p >= d), ties ([{ at: [x,y,z], row: 0..1 from the top, radius }] per grid: a loop
// that gathers the panel at that height and holds it to a hook at the side).
export class ClothSim {
  constructor(grid, { density = 0.4, bend = 0.25, floor = null, wall = null, ties = [], T = TUNING.motion } = {}) {
    this.T = T; this.grid = grid;
    const n = (this.n = grid.n);
    this.pos = new Float32Array(grid.pos);
    this.prev = new Float32Array(grid.pos);
    this.rest = new Float32Array(grid.pos);
    this.nor = new Float32Array(n * 3);
    this.inv = new Float32Array(n).fill(1);
    this.alive = grid.alive;
    for (let i = 0; i < n; i++) if (!grid.alive[i]) this.inv[i] = 0;
    this.density = density;
    const g0 = grid.grids[0];
    this.area = g0 ? g0.sx * g0.sy : 0.03;            // fabric per weight (m²)
    this.mass = this.area * density;                 // kg per weight
    this.gap = g0 ? 0.55 * Math.hypot(g0.sx, g0.sy) : 0.1;   // half the widest hole between weights
    // threads: bend threads get the cloth's own bend stiffness
    this.ca = grid.cons.a; this.cb = grid.cons.b; this.cl = grid.cons.len;
    this.ck = Float32Array.from(grid.cons.k, (k) => (k < 0 ? bend : k));
    // the rail
    this.pinIdx = Int32Array.from(grid.pins.map((p) => p.i));
    this.pinAt = new Float32Array(this.pinIdx.length * 3);
    for (let k = 0; k < this.pinIdx.length; k++) { const i = this.pinIdx[k]; this.inv[i] = 0; this.pinAt.set(this.pos.subarray(i * 3, i * 3 + 3), k * 3); }
    // tie-backs: every weight of one row of a panel held within `radius` of a hook
    this.ties = [];
    ties.forEach((t, gi) => {
      if (!t) return;
      const g = grid.grids[t.grid ?? gi]; if (!g) return;
      const r = Math.round((g.ny - 1) * t.row), idx = [];
      for (let c = 0; c < g.nx; c++) { const i = g.base + r * g.nx + c; if (this.alive[i]) idx.push(i); }
      this.ties.push({ idx, x: t.at[0], y: t.at[1], z: t.at[2], radius: t.radius ?? 0.1, on: 1 });
    });
    this.floor = floor; this.wall = wall;
    this.time = 0;
    this.asleep = false; this.still = 0;
    this.touched = 0;                 // seconds since something last touched it (for the rustle)
    this.contact = 0;                 // how hard it was pushed in the last step (m of push)
    this.bounds = { x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0 };
    this._w = { x: 0, y: 0, z: 0 }; this._cw = new Float32Array(12);
    this._updateBounds();
    this.normals();
  }

  // The rail's weights go to new places (a curtain being drawn): pin k to (x, y, z).
  setPin(k, x, y, z) {
    const o = k * 3;
    if (this.pinAt[o] !== x || this.pinAt[o + 1] !== y || this.pinAt[o + 2] !== z) { this.pinAt[o] = x; this.pinAt[o + 1] = y; this.pinAt[o + 2] = z; this.wake(); this._pinsMoved = true; }
  }
  wake() { this.asleep = false; this.still = 0; }

  // Put every weight at p[i] = rest + offset(i), moving at velocity vel (for starting the
  // simulation exactly where the shader's sway had the cloth). offset(i, out) fills [dx, dy, dz].
  startFrom(offset, dt = 1 / 60) {
    const o = [0, 0, 0], o2 = [0, 0, 0];
    for (let i = 0; i < this.n; i++) {
      offset(i, o, 0); offset(i, o2, -dt);
      for (let k = 0; k < 3; k++) { this.pos[i * 3 + k] = this.rest[i * 3 + k] + o[k]; this.prev[i * 3 + k] = this.rest[i * 3 + k] + o2[k]; }
    }
    for (let k = 0; k < this.pinIdx.length; k++) { const i = this.pinIdx[k]; this.pos.set(this.pinAt.subarray(k * 3, k * 3 + 3), i * 3); this.prev.set(this.pinAt.subarray(k * 3, k * 3 + 3), i * 3); }
    this.wake(); this._updateBounds();
  }

  // One step of dt seconds. env: { gravity, time, windAt(x, y, z, out) or null, bodies: [...] }
  // bodies: { kind: 'capsule', ax, ay, az, bx, by, bz, r } (the player: a segment and a radius)
  //      or { kind: 'sphere', x0, y0, z0, x1, y1, z1, r, mass, hit: {x, y, z} } (a ball moving from
  //      0 to 1 during this step; hit collects the push the cloth gave it, in kg m/s)
  // Returns true if it moved.
  step(dt, env) {
    if (this.asleep && !this._rouse(env)) return false;
    const T = this.T, n = this.n, p = this.pos, q = this.prev, inv = this.inv;
    this.time = env.time ?? this.time + dt;
    const g = env.gravity ?? T.gravity, dt2 = dt * dt, damp = T.clothDamping;
    // 1. the wind: sampled at the four corners of each panel and spread between them
    const W = this._windField(env);
    const rho = 0.5 * T.airDensity * T.clothDrag * this.area / this.mass;   // a = rho * |u.n| (u.n) per unit
    // (the normals are those of the last step's end: the same ones the picture shows)
    const nor = this.nor, col = this.grid.col, row = this.grid.row;
    let moved2 = 0;
    for (let i = 0; i < n; i++) {
      if (inv[i] === 0) continue;
      const o = i * 3;
      const vx = (p[o] - q[o]) / dt, vy = (p[o + 1] - q[o + 1]) / dt, vz = (p[o + 2] - q[o + 2]) / dt;
      let ax = 0, ay = -g, az = 0;
      if (W) {
        const gi = this._gridOf(i), gg = this.grid.grids[gi], s = col[i] / (gg.nx - 1), t = row[i] / (gg.ny - 1), w = W[gi];
        // bilinear between the corners, with a ripple running down the cloth (air is never even)
        const rip = 1 + T.clothRipple * Math.sin(this.time * 4.1 - t * 5 + s * 3.3 + gi);
        const wx = ((w[0] * (1 - s) + w[3] * s) * (1 - t) + (w[6] * (1 - s) + w[9] * s) * t) * rip;
        const wy = ((w[1] * (1 - s) + w[4] * s) * (1 - t) + (w[7] * (1 - s) + w[10] * s) * t) * rip;
        const wz = ((w[2] * (1 - s) + w[5] * s) * (1 - t) + (w[8] * (1 - s) + w[11] * s) * t) * rip;
        const ux = wx - vx, uy = wy - vy, uz = wz - vz;
        const un = ux * nor[o] + uy * nor[o + 1] + uz * nor[o + 2];
        const f = rho * Math.abs(un) * un;
        ax += f * nor[o] + T.clothSkin * ux; ay += f * nor[o + 1] + T.clothSkin * uy; az += f * nor[o + 2] + T.clothSkin * uz;
      }
      const x = p[o], y = p[o + 1], z = p[o + 2];
      p[o] = x + (x - q[o]) * (1 - damp) + ax * dt2;
      p[o + 1] = y + (y - q[o + 1]) * (1 - damp) + ay * dt2;
      p[o + 2] = z + (z - q[o + 2]) * (1 - damp) + az * dt2;
      q[o] = x; q[o + 1] = y; q[o + 2] = z;
    }
    // 2. + 3. threads, rail, ties, and what it may not pass through
    for (let k = 0; k < this.pinIdx.length; k++) { const o = this.pinIdx[k] * 3, s = k * 3; q[o] = p[o]; q[o + 1] = p[o + 1]; q[o + 2] = p[o + 2]; p[o] = this.pinAt[s]; p[o + 1] = this.pinAt[s + 1]; p[o + 2] = this.pinAt[s + 2]; }
    const iters = T.clothIterations, ca = this.ca, cb = this.cb, cl = this.cl, ck = this.ck, m = ca.length;
    this.contact = 0;
    const bodies = env.bodies || [];
    for (let it = 0; it < iters; it++) {
      for (let c = 0; c < m; c++) {
        const i = ca[c], j = cb[c], wi = inv[i], wj = inv[j], ws = wi + wj;
        if (ws === 0) continue;
        const oi = i * 3, oj = j * 3;
        const dx = p[oj] - p[oi], dy = p[oj + 1] - p[oi + 1], dz = p[oj + 2] - p[oi + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < 1e-9) continue;
        const s = (ck[c] * (d - cl[c])) / (d * ws);
        p[oi] += dx * s * wi; p[oi + 1] += dy * s * wi; p[oi + 2] += dz * s * wi;
        p[oj] -= dx * s * wj; p[oj + 1] -= dy * s * wj; p[oj + 2] -= dz * s * wj;
      }
      for (const t of this.ties) {
        if (!t.on) continue;
        for (const i of t.idx) {
          const o = i * 3, dx = p[o] - t.x, dy = p[o + 1] - t.y, dz = p[o + 2] - t.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d > t.radius && inv[i] > 0) { const k = t.radius / d; p[o] = t.x + dx * k; p[o + 1] = t.y + dy * k; p[o + 2] = t.z + dz * k; }
        }
      }
      // bodies last in each round, so the cloth ends up outside them
      if (bodies.length && (it === iters - 1 || it === (iters >> 1))) this._bodies(bodies, dt, it === iters - 1);
    }
    this._limits();
    // 4. still? (the biggest move of any weight in this step)
    for (let i = 0; i < n; i++) {
      if (inv[i] === 0) continue;
      const o = i * 3, dx = p[o] - q[o], dy = p[o + 1] - q[o + 1], dz = p[o + 2] - q[o + 2], d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > moved2) moved2 = d2;
    }
    const pinsMoving = this._pinsMoved;
    this._pinsMoved = false;
    if (Math.sqrt(moved2) < T.clothSleep && this.contact === 0 && !pinsMoving) {
      this.still += dt;
      if (this.still > T.clothSleepTime) {
        this.asleep = true; for (let i = 0; i < n * 3; i++) q[i] = p[i];
        // the air it fell asleep in: a gust that changes it wakes the cloth again
        const w = this._w, B = this.bounds;
        if (env.windAt) env.windAt((B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2, (B.z0 + B.z1) / 2, w); else w.x = w.y = w.z = 0;
        this._sleptIn = [w.x, w.y, w.z];
      }
    } else this.still = 0;
    this.touched = this.contact > 0 ? 0 : this.touched + dt;
    this._updateBounds();
    this.normals();
    return true;
  }

  // Asleep: does anything want it awake? A body near it, or the air changed.
  _rouse(env) {
    const B = this.bounds, m = 0.05;
    for (const b of env.bodies || []) {
      const r = b.r + m;
      const x0 = b.kind === 'capsule' ? Math.min(b.ax, b.bx) : Math.min(b.x0, b.x1), x1 = b.kind === 'capsule' ? Math.max(b.ax, b.bx) : Math.max(b.x0, b.x1);
      const y0 = b.kind === 'capsule' ? Math.min(b.ay, b.by) : Math.min(b.y0, b.y1), y1 = b.kind === 'capsule' ? Math.max(b.ay, b.by) : Math.max(b.y0, b.y1);
      const z0 = b.kind === 'capsule' ? Math.min(b.az, b.bz) : Math.min(b.z0, b.z1), z1 = b.kind === 'capsule' ? Math.max(b.az, b.bz) : Math.max(b.z0, b.z1);
      if (x0 - r <= B.x1 && x1 + r >= B.x0 && y0 - r <= B.y1 && y1 + r >= B.y0 && z0 - r <= B.z1 && z1 + r >= B.z0) { this.wake(); return true; }
    }
    if (env.windAt && this._sleptIn) {
      const w = this._w, s = this._sleptIn;
      env.windAt((B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2, (B.z0 + B.z1) / 2, w);
      if (Math.hypot(w.x - s[0], w.y - s[1], w.z - s[2]) > this.T.clothWake) { this.wake(); return true; }
    }
    return false;
  }

  // Draw the curtain: t = 0 closed (as built), 1 fully open (each panel gathered at its `gather`
  // end, in T.clothStack of its rail). The rail weights keep the fabric between them at its own
  // length by folding deeper as they close up, so it gathers in folds and does not crumple.
  open(t) {
    const stack = this.T.clothStack, o = [0, 0, 0];
    this.grid.pins.forEach((pn, k) => {
      const g = this.grid.grids[pn.g];
      if (!g.gather) return;
      railPoint(g, pn.c, t, stack, o);
      this.setPin(k, o[0], o[1], o[2]);
    });
    this.openness = t;
  }

  _gridOf(i) { const gs = this.grid.grids; for (let g = gs.length - 1; g > 0; g--) if (i >= gs[g].base) return g; return 0; }

  // The wind at the four corners of every panel ([x,y,z] x 4: top-left, top-right, bottom-left,
  // bottom-right), or null when there is no wind function.
  _windField(env) {
    if (!env.windAt) return null;
    const gs = this.grid.grids, p = this.pos, w = this._w;
    if (!this._W || this._W.length !== gs.length) this._W = gs.map(() => new Float32Array(12));
    gs.forEach((g, gi) => {
      const c = [g.base, g.base + g.nx - 1, g.base + (g.ny - 1) * g.nx, g.base + g.ny * g.nx - 1], out = this._W[gi];
      c.forEach((i, k) => { env.windAt(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], w); out[k * 3] = w.x; out[k * 3 + 1] = w.y; out[k * 3 + 2] = w.z; });
    });
    return this._W;
  }

  // The player and thrown things push the cloth out of their way.
  _bodies(bodies, dt, last) {
    const p = this.pos, q = this.prev, inv = this.inv, n = this.n, th = this.T.clothThickness, keep = this.T.clothPushKeep;
    const B = this.bounds;
    for (const b of bodies) {
      if (b.kind === 'capsule') {
        // A person: an upright body from the feet (ay - r) to the top of the head (by + r). It
        // pushes cloth sideways only: cloth under the feet or brushing the head is not carried
        // along (a curtain's hem trailing on the floor would otherwise be dragged with you).
        const r = b.r + th, y0 = b.ay - b.r, y1 = b.by + b.r;
        if (b.ax - r > B.x1 || b.ax + r < B.x0 || b.az - r > B.z1 || b.az + r < B.z0 || y0 > B.y1 || y1 < B.y0) continue;
        // Walking into cloth, a person does not shove it ahead: the cloth in front is swept aside,
        // each part to the side of the body it is on (where it hung before, if it is dead ahead),
        // so it slides round and falls in behind. hx, hz: the way the body goes; lx, lz: across it.
        const bv = Math.hypot(b.vx || 0, b.vz || 0), hx = bv > 0.2 ? b.vx / bv : 0, hz = bv > 0.2 ? b.vz / bv : 0, lx = -hz, lz = hx;
        const R = this.rest, cx = b.ax, cz = b.az;
        for (let i = 0; i < n; i++) {
          if (inv[i] === 0) continue;
          const o = i * 3, y = p[o + 1];
          if (y < y0 || y > y1) continue;
          let dx = p[o] - cx, dz = p[o + 2] - cz;
          const d2 = dx * dx + dz * dz;
          if (d2 >= r * r) continue;
          let d = Math.sqrt(d2);
          if (d < 1e-5) { dx = hx || 1; dz = hz; d = Math.hypot(dx, dz) || 1; }
          // the way out: straight away from the body's middle, or slanted to the side when ahead
          let ux = dx / d, uz = dz / d;
          const ahead = ux * hx + uz * hz;
          if (ahead > 0.2) {
            let side = dx * lx + dz * lz;
            if (Math.abs(side) < 0.08 * r) side = (R[o] - cx) * lx + (R[o + 2] - cz) * lz || 1;
            const k2 = (side > 0 ? 1 : -1) * ahead * 1.6;
            ux += lx * k2; uz += lz * k2; const ul = Math.hypot(ux, uz); ux /= ul; uz /= ul;
          }
          // out along (ux, uz) to the circle round the body
          const bq = dx * ux + dz * uz, tq = -bq + Math.sqrt(Math.max(0, bq * bq - (d2 - r * r)));
          const mx = ux * tq, mz = uz * tq;
          p[o] += mx; p[o + 2] += mz;
          // most of the push is a move, a little becomes speed (cloth swings away and falls back)
          q[o] += mx * keep; q[o + 2] += mz * keep;
          this.contact += tq;
        }
      } else {
        // a ball: swept along its path in small steps, so a fast one cannot pass between weights.
        // The cloth is only its weights: a small ball could slip through the gap between four of
        // them, so it meets the cloth at least as big as that gap.
        const r = Math.max(b.r, this.gap) + th;
        const mx0 = Math.min(b.x0, b.x1) - r, mx1 = Math.max(b.x0, b.x1) + r, my0 = Math.min(b.y0, b.y1) - r, my1 = Math.max(b.y0, b.y1) + r, mz0 = Math.min(b.z0, b.z1) - r, mz1 = Math.max(b.z0, b.z1) + r;
        if (mx0 > B.x1 || mx1 < B.x0 || my0 > B.y1 || my1 < B.y0 || mz0 > B.z1 || mz1 < B.z0) continue;
        const len = Math.hypot(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0), steps = Math.min(12, Math.max(1, Math.ceil(len / (r * 0.5))));
        let jx = 0, jy = 0, jz = 0;
        for (let s = 1; s <= steps; s++) {
          const f = s / steps, cx = b.x0 + (b.x1 - b.x0) * f, cy = b.y0 + (b.y1 - b.y0) * f, cz = b.z0 + (b.z1 - b.z0) * f;
          for (let i = 0; i < n; i++) {
            if (inv[i] === 0) continue;
            const o = i * 3, dx = p[o] - cx, dy = p[o + 1] - cy, dz = p[o + 2] - cz, d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= r * r || d2 < 1e-12) continue;
            const d = Math.sqrt(d2), k = (r - d) / d;
            p[o] += dx * k; p[o + 1] += dy * k; p[o + 2] += dz * k;
            jx += dx * k; jy += dy * k; jz += dz * k;
            this.contact += r - d;
          }
        }
        // the cloth gained this much momentum; the ball loses it (only once per step)
        if (last && b.hit) { const m = this.mass / dt; b.hit.x -= jx * m; b.hit.y -= jy * m; b.hit.z -= jz * m; }
      }
    }
  }

  // floor and wall: the cloth lies on the one and hangs in front of the other
  _limits() {
    const p = this.pos, q = this.prev, inv = this.inv, n = this.n, th = this.T.clothThickness;
    if (this.floor !== null && this.floor !== undefined) {
      const fy = this.floor + th;
      for (let i = 0; i < n; i++) {
        const o = i * 3;
        if (inv[i] === 0 || p[o + 1] >= fy) continue;
        p[o + 1] = fy;
        // fabric on a floor does not slide freely
        q[o] = p[o] - (p[o] - q[o]) * 0.8; q[o + 2] = p[o + 2] - (p[o + 2] - q[o + 2]) * 0.8; q[o + 1] = fy;
      }
    }
    const w = this.wall;
    if (w) {
      const d0 = w.d + th;
      for (let i = 0; i < n; i++) {
        const o = i * 3; if (inv[i] === 0) continue;
        const d = p[o] * w.n[0] + p[o + 1] * w.n[1] + p[o + 2] * w.n[2];
        if (d < d0) { const k = d0 - d; p[o] += w.n[0] * k; p[o + 1] += w.n[1] * k; p[o + 2] += w.n[2] * k; }
      }
    }
  }

  // Normals for the light: across the weave x down the weave at every weight (cheap: two
  // differences and a cross product), so velvet shades by its folds.
  normals() {
    const p = this.pos, nor = this.nor, al = this.alive;
    for (const g of this.grid.grids) {
      const { base, nx, ny } = g;
      for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
        const i = base + r * nx + c, o = i * 3;
        if (!al[i]) continue;
        let l = c > 0 && al[i - 1] ? i - 1 : i, rr = c < nx - 1 && al[i + 1] ? i + 1 : i;
        let u = r > 0 && al[i - nx] ? i - nx : i, d = r < ny - 1 && al[i + nx] ? i + nx : i;
        if (l === rr) { l = i; rr = i; }
        const ax = p[rr * 3] - p[l * 3], ay = p[rr * 3 + 1] - p[l * 3 + 1], az = p[rr * 3 + 2] - p[l * 3 + 2];
        const bx = p[d * 3] - p[u * 3], by = p[d * 3 + 1] - p[u * 3 + 1], bz = p[d * 3 + 2] - p[u * 3 + 2];
        // (down x across: the side the folds bulge to first, the room side, is the front)
        let x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax;
        const len = Math.sqrt(x * x + y * y + z * z);
        if (len > 1e-12) { x /= len; y /= len; z /= len; nor[o] = x; nor[o + 1] = y; nor[o + 2] = z; }
      }
    }
    return nor;
  }

  _updateBounds() {
    const p = this.pos, B = this.bounds;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i]) continue;
      const o = i * 3, x = p[o], y = p[o + 1], z = p[o + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    B.x0 = x0; B.y0 = y0; B.z0 = z0; B.x1 = x1; B.y1 = y1; B.z1 = z1;
  }

  // How far the cloth is from where it hangs at rest (m): the largest distance of any weight, or
  // with mean = true the average (a curtain that fell back with a fold or two the other way round
  // than before is back, though a weight or two hangs 20 cm from where it was).
  displacement(mean = false) {
    let m = 0, s = 0, k = 0;
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i]) continue;
      const o = i * 3, d = Math.hypot(this.pos[o] - this.rest[o], this.pos[o + 1] - this.rest[o + 1], this.pos[o + 2] - this.rest[o + 2]);
      if (d > m) m = d;
      s += d; k++;
    }
    return mean ? s / Math.max(1, k) : m;
  }
}

// bodies.js: the plain facts about each body of water, with no drawing in it.
// Where is it, how deep is the floor here, how high is the water right now, is it filling?
// No three.js in this file, so the Node unit tests can check every rule exactly.
//
// A zone file registers water like this (see greatHall.js):
//   b.water({ id, x0, z0, x1, z1, floorY, level, fullLevel, emptyLevel, caustics, warm,
//             // optional:
//             slope: { axis: 'z', y0, y1 },  floor height at the low end (z0) and high end (z1) of
//                                             the axis; without it the floor is flat at floorY
//             murk: 0..1,                    0 = clear teal, 1 = green and cloudy (abandoned)
//             leaves: n,                     dead leaves drifting on it
//             fountain: { x, z, r, y },      a fountain whose rim (radius r, height y) drips into it
//             current: [vx, vz],             slow flow in m/s, for things floating on it
//             swirl: m/s })                  a slow loop round the middle of the pool (positive:
//                                             clockwise seen from above), fastest half-way out and
//                                             still at the middle and at the walls, so floats
//                                             circle the pool instead of piling up at one end

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ease = (t) => t * t * (3 - 2 * t);   // slow start, slow finish: valves open and close gently

// Turns a zone file's definition into a body the water system can work with.
export function makeBody(def) {
  const x0 = Math.min(def.x0, def.x1), x1 = Math.max(def.x0, def.x1);
  const z0 = Math.min(def.z0, def.z1), z1 = Math.max(def.z0, def.z1);
  const emptyLevel = def.emptyLevel ?? def.floorY;
  const fullLevel = Math.max(def.fullLevel ?? def.level ?? emptyLevel, emptyLevel);
  const body = {
    id: def.id, def, zone: def.zone || null,
    x0, z0, x1, z1, floorY: def.floorY, slope: def.slope || null,
    emptyLevel, fullLevel,
    level: clamp(def.level ?? fullLevel, emptyLevel, fullLevel),
    anim: null,                          // { from, to, t, dur } while the level is moving
    murk: clamp(def.murk ?? 0, 0, 1), murkAnim: null,
    caustics: def.caustics ?? 1,
    warm: !!def.warm,
    current: def.current ? [def.current[0], def.current[1]] : [0, 0],
    swirl: def.swirl || 0,
  };
  return body;
}

// Floor height under (x, z). Pools are deeper at one end so you can stand at the other.
export function floorAt(body, x, z) {
  const s = body.slope;
  if (!s) return body.floorY;
  const t = s.axis === 'x' ? (x - body.x0) / (body.x1 - body.x0) : (z - body.z0) / (body.z1 - body.z0);
  return s.y0 + (s.y1 - s.y0) * clamp(t, 0, 1);
}

// An empty pool has no water surface at all: nothing to swim in, nothing drawn.
export const isEmpty = (body) => body.level <= body.emptyLevel + 1e-4;

export const inside = (body, x, z) => x >= body.x0 && x <= body.x1 && z >= body.z0 && z <= body.z1;

// Starts moving the water level toward `level` over `seconds` (0 = at once).
// The target is kept between the drained and the brimming level.
export function setLevel(body, level, seconds = 0) {
  const to = clamp(level, body.emptyLevel, body.fullLevel);
  if (!(seconds > 0) || Math.abs(to - body.level) < 1e-6) { body.level = to; body.anim = null; return; }
  body.anim = { from: body.level, to, t: 0, dur: seconds };
}

// The same for murk (how cloudy the water is), so cleaning the pool can happen slowly too.
export function setMurk(body, murk, seconds = 0) {
  const to = clamp(murk, 0, 1);
  if (!(seconds > 0)) { body.murk = to; body.murkAnim = null; return; }
  body.murkAnim = { from: body.murk, to, t: 0, dur: seconds };
}

// Moves the animations forward by dt seconds. Returns true while the level is changing.
export function stepBody(body, dt) {
  const a = body.anim;
  if (a) {
    a.t = Math.min(a.dur, a.t + dt);
    body.level = a.from + (a.to - a.from) * ease(a.t / a.dur);
    if (a.t >= a.dur - 1e-6) { body.level = a.to; body.anim = null; }   // (sums of frame times are never exact)
  }
  const m = body.murkAnim;
  if (m) {
    m.t = Math.min(m.dur, m.t + dt);
    body.murk = m.from + (m.to - m.from) * ease(m.t / m.dur);
    if (m.t >= m.dur - 1e-6) { body.murk = m.to; body.murkAnim = null; }
  }
  return !!a;
}

// The flow at (x, z) in m/s, into out [vx, vz]: the body's current plus its swirl. The swirl goes
// round the middle along rings shaped like the pool (ellipses in a long pool), fastest at about
// 0.58 of the way out (the speed grows as r (1 - r²): still in the middle and at the walls).
export function currentAt(b, x, z, out) {
  out[0] = b.current[0]; out[1] = b.current[1];
  if (!b.swirl) return out;
  const hw = (b.x1 - b.x0) / 2, hl = (b.z1 - b.z0) / 2;
  const u = (x - (b.x0 + hw)) / hw, w = (z - (b.z0 + hl)) / hl, r = Math.hypot(u, w);
  if (r < 1e-6 || r >= 1) return out;
  // along the ring: (-w, u) in the pool's own stretched frame, back in metres, made unit length
  let tx = -w * hw, tz = u * hl;
  const tl = Math.hypot(tx, tz); tx /= tl; tz /= tl;
  const sp = (b.swirl * r * (1 - r * r)) / 0.385;     // (0.385: the most r (1 - r²) reaches)
  out[0] += tx * sp; out[1] += tz * sp;
  return out;
}

// The water at (x, z), as the contract in water.js describes, or null.
export function queryBodies(bodies, x, y, z) {
  for (const b of bodies) {
    if (!inside(b, x, z) || isEmpty(b)) continue;
    return { id: b.id, surfaceY: b.level, floorY: floorAt(b, x, z), depth: b.level - y, warm: b.warm, current: currentAt(b, x, z, [0, 0]) };
  }
  return null;
}

// The same as queryBodies, written into `out` instead of a new object (the physics asks this for
// every floating thing sixty times a second; new objects each time would make the browser stop
// now and then to clean them up). out.current must be a two-number array. Returns out or null.
export function queryBodiesInto(bodies, x, y, z, out) {
  for (const b of bodies) {
    if (!inside(b, x, z) || isEmpty(b)) continue;
    out.id = b.id; out.surfaceY = b.level; out.floorY = floorAt(b, x, z); out.depth = b.level - y; out.warm = b.warm;
    currentAt(b, x, z, out.current);
    return out;
  }
  return null;
}

// Shortest distance on the ground (x, z) from a point to a body's rectangle (0 inside it).
export function distanceTo(body, x, z) {
  const dx = Math.max(body.x0 - x, 0, x - body.x1), dz = Math.max(body.z0 - z, 0, z - body.z1);
  return Math.hypot(dx, dz);
}

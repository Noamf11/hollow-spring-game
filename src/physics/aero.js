// aero.js: how air pushes on a flat, light thing (a sheet of paper, a programme, a hat's brim),
// as plain numbers so the Node tests can check it. rigid.js applies it to the things whose
// description has `aero` (see loose.js sheet()).
//
// A ball falls the same whichever way it faces. A sheet of paper does not: flat-on to the air it
// is a parachute, edge-on a knife. So the air's push is worked out from how the sheet faces the
// air moving past it:
//   - across the face (the part of the air hitting the sheet square on): a strong push along the
//     sheet's normal, growing with the square of that speed (a parachute);
//   - along the face: only a light rub (skin friction).
// A tilted sheet falling therefore gets pushed sideways as well as held up: it glides. And the
// push does not act at the middle: on a plate meeting the air at a shallow angle it acts about a
// quarter of the way in from the edge the air arrives at (the "centre of pressure"). That turns
// the sheet up, it slows and stalls, swings back the other way: the side-to-side flutter of a
// falling leaf or page. Head-on (falling flat) the push is at the middle and only holds it up.
//
// Lying on a floor, a sheet with air streaming over it is lifted at the edge the air comes from
// (the air gets under the edge, as it does under a real sheet that never lies perfectly flat).
// That is how a gust lifts a page and slides it along.

export const AIR_DENSITY = 1.2;    // kg per cubic metre at room temperature

// The push of air on a flat plate. u: the air's velocity as the plate feels it (the air's own
// motion minus the plate's, m/s); n: the plate's normal (unit length); A: its area (m²);
// cn: how strongly it resists air square on (a flat plate about 1.2); ct: the rub along its face.
// Writes the force (N) into out [x, y, z] and returns how square on the air meets it
// (0 = edge-on, 1 = flat-on), from which the centre of pressure follows.
export function plateForce(ux, uy, uz, nx, ny, nz, A, cn, ct, out, rho = AIR_DENSITY) {
  const un = ux * nx + uy * ny + uz * nz;                        // air speed across the face
  const tx = ux - un * nx, ty = uy - un * ny, tz = uz - un * nz;  // ...and along it
  const u = Math.sqrt(ux * ux + uy * uy + uz * uz);
  const q = 0.5 * rho * A;
  const fn = q * cn * un * Math.abs(un);                         // square on: the parachute part
  const ft = q * ct * u;                                         // along the face: a rub
  out[0] = fn * nx + ft * tx; out[1] = fn * ny + ft * ty; out[2] = fn * nz + ft * tz;
  return u > 1e-6 ? Math.abs(un) / u : 1;
}

// Where the push acts, as an offset from the plate's middle (m), written into out [x, y, z].
// It lies toward the edge the air arrives at: from the middle against the air's flow along the
// face, a quarter of the chord at a shallow angle, the middle when the air meets it square on.
export function pressureOffset(ux, uy, uz, nx, ny, nz, chord, square, out) {
  const un = ux * nx + uy * ny + uz * nz;
  let tx = ux - un * nx, ty = uy - un * ny, tz = uz - un * nz;
  const t = Math.sqrt(tx * tx + ty * ty + tz * tz);
  if (t < 1e-6) { out[0] = out[1] = out[2] = 0; return out; }
  const k = (-0.25 * chord * (1 - square)) / t;                 // against the flow: the leading edge
  out[0] = tx * k; out[1] = ty * k; out[2] = tz * k;
  return out;
}

// The lift that raises a sheet lying on a floor when air streams over it (N, upward), from the
// air's speed along the floor (m/s). Only for a sheet lying about flat (ny: its normal's height,
// 1 = flat) and not already rising or falling fast (vy).
export function floorLift(uh, ny, vy, A, cl, rho = AIR_DENSITY) {
  if (Math.abs(ny) < 0.85 || Math.abs(vy) > 0.4) return 0;
  return 0.5 * rho * cl * A * uh * uh * (Math.abs(ny) - 0.85) / 0.15;
}

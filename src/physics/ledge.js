// Ledge finding: is there something in front of the player that they could climb onto (a
// "mantle"), or a railing they could swing their legs over (a "vault")?
//
// How it looks: like a hand feeling along a wall. We drop test rays straight down at points a
// little further ahead each time. Close to the body they hit the floor we stand on; as soon as one
// lands on a surface higher up (within reach), we have found the top of the ledge. A few more rays
// find the exact edge and how deep the top is. Then we check that the body actually fits up there
// (and on the way up), so a climb never ends inside a wall or under a ceiling.
import { Vector3 } from 'three';
import { raycast, overlaps, capsuleAt } from './capsule.js';
import { Line3 } from 'three';

const DOWN = new Vector3(0, -1, 0);
const _o = new Vector3(), _hit = { distance: 0, point: new Vector3(), ny: 0 }, _seg = new Line3(), _p = new Vector3();

// Is this point in open air? (A ray that starts inside a wall would give nonsense.)
function free(cols, p, r = 0.04) { _seg.start.copy(p); _seg.end.copy(p); return !overlaps(cols, _seg, r, 0); }

// Height of the walkable surface under (x, z), searching from y = top down to y = bottom; null if none.
function surfaceY(cols, x, z, top, bottom, groundY) {
  _o.set(x, top, z);
  if (!free(cols, _o)) return null;
  const h = raycast(cols, _o, DOWN, top - bottom, _hit);
  if (!h || h.ny < groundY) return null;
  return h.point.y;
}

// Looks for a ledge in horizontal direction `dir` (unit vector, y = 0) from a body whose feet are at `feet`.
//   opts.minH / maxH   how high above the feet the top may be
//   opts.reach         how far ahead of the body's center the edge may be
//   opts.radius, height, crouchHeight, groundY, vaultDrop   body and world numbers
// Returns null or { kind: 'mantle' | 'vault', top, edge, to: Vector3 (feet at the end), apexY,
//                   climbHeight (capsule height to use on the way), stand (room to stand at the end) }
export function findLedge(cols, feet, dir, opts) {
  const { radius: r, height, crouchHeight, groundY = 0.62, minH, maxH, reach, vaultDrop = 0.6 } = opts;
  if (!cols.length) return null;
  const top = feet.y + maxH + 0.05, low = feet.y + minH - 0.02;
  // 1. walk forward until a ray lands on a top within reach
  let sMiss = 0, sHit = -1, H = 0;
  for (let s = r * 0.5; s <= reach + 1e-6; s += 0.07) {
    const y = surfaceY(cols, feet.x + dir.x * s, feet.z + dir.z * s, top, low, groundY);
    if (y !== null && y - feet.y >= minH && y - feet.y <= maxH) { sHit = s; H = y; break; }
    sMiss = s;
  }
  if (sHit < 0) return null;
  // 2. find the edge precisely (to about 2 mm), between the last miss and the first hit
  const probeTop = Math.min(top, H + 0.35);
  const onTop = (s) => { const y = surfaceY(cols, feet.x + dir.x * s, feet.z + dir.z * s, probeTop, H - 0.08, groundY); return y !== null && Math.abs(y - H) < 0.06; };
  let lo = sMiss, hi = sHit;
  for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2; if (onTop(m)) hi = m; else lo = m; }
  const edge = hi;
  // 3. how deep is the top (a wide ledge, a narrow rim, or a thin railing)?
  let depth = 0;
  for (let k = 1; k <= 10; k++) { if (!onTop(edge + k * 0.08)) break; depth = k * 0.08; }
  const apexY = H + 0.03;
  const fitsAt = (x, y, z, h) => { _p.set(x, y, z); return !overlaps(cols, capsuleAt(_p, r, h, _seg), r, 0.004); };
  // The body rises in place first (hands on the edge), then moves over: both must have room.
  const pathOk = (h, overS) => fitsAt(feet.x, apexY, feet.z, h) && fitsAt(feet.x + dir.x * overS, apexY, feet.z + dir.z * overS, h);

  // 4a. mantle: stand on the top. Wide top: a full body width in from the edge. Narrow rim:
  //     stand on its middle (the capsule hangs over both sides, like balancing on a wall).
  if (depth >= 0.14) {
    const s = depth >= 2 * r + 0.04 ? edge + r + 0.03 : edge + depth / 2;
    const x = feet.x + dir.x * s, z = feet.z + dir.z * s;
    const y = surfaceY(cols, x, z, probeTop, H - 0.08, groundY);
    if (y !== null) {
      const stand = fitsAt(x, y + 0.002, z, height), crouch = stand || fitsAt(x, y + 0.002, z, crouchHeight);
      if (crouch) {
        const climbHeight = stand && pathOk(height, Math.min(s, edge + 0.05)) ? height : crouchHeight;
        if (climbHeight === height || pathOk(crouchHeight, Math.min(s, edge + 0.05))) {
          return { kind: 'mantle', top: H, edge, to: new Vector3(x, y + 0.002, z), apexY, climbHeight, stand };
        }
      }
    }
  }
  // 4b. vault: a thin top (a railing) with a floor behind it at about our own height.
  if (depth < 0.3) {
    const s = edge + depth + r + 0.08;
    const x = feet.x + dir.x * s, z = feet.z + dir.z * s;
    const y = surfaceY(cols, x, z, apexY + 0.2, feet.y - vaultDrop - 0.02, groundY);
    if (y !== null && y >= feet.y - vaultDrop && y <= H - 0.25) {
      const stand = fitsAt(x, y + 0.002, z, height), crouch = stand || fitsAt(x, y + 0.002, z, crouchHeight);
      const over = edge + depth / 2;
      // Over a railing you tuck your legs in: the crouched body has to fit along the way.
      if (crouch && pathOk(crouchHeight, over)) {
        return { kind: 'vault', top: H, edge, to: new Vector3(x, y + 0.002, z), apexY, climbHeight: crouchHeight, stand, over };
      }
    }
  }
  return null;
}

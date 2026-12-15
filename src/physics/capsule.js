// Capsule collision: how the player's body touches the world.
//
// The player is a capsule: a pill shape made of a line (the "spine", from the center of the bottom
// ball to the center of the top ball) and a radius around it. To collide, we ask the world's
// collision trees (MeshBVH, one per zone, in world coordinates) for every triangle near the capsule
// and measure the shortest distance from the spine to that triangle. If it is shorter than the
// radius, the capsule has sunk into the triangle and we push it back out, along the line that joins
// the two closest points. This is the method of three-mesh-bvh's "characterMovement" example.
//
// Pushing out only works if the capsule never jumps all the way through a thin surface in one go,
// so every move is cut into pieces ("substeps") shorter than half the radius (see slide()).
import { Vector3, Line3, Box3, Ray, DoubleSide } from 'three';

const _box = new Box3();
const _triP = new Vector3(), _capP = new Vector3(), _dir = new Vector3(), _mid = new Vector3(), _fn = new Vector3();
const _ray = new Ray();

// One contact found while pushing out. The pool is reused every frame (no garbage for the
// browser to clean up in the middle of a jump). `ground` = this contact holds the body up.
export class Contacts {
  constructor() { this.list = []; this.count = 0; }
  clear() { this.count = 0; }
  add(nx, ny, nz, depth, ground) {
    let c = this.list[this.count];
    if (!c) this.list.push((c = { nx: 0, ny: 0, nz: 0, depth: 0, ground: false }));
    c.nx = nx; c.ny = ny; c.nz = nz; c.depth = depth; c.ground = ground; this.count++;
    return c;
  }
  hasGround() { for (let i = 0; i < this.count; i++) if (this.list[i].ground) return true; return false; }
  // The flattest supporting contact (or null).
  ground() {
    let best = null;
    for (let i = 0; i < this.count; i++) { const c = this.list[i]; if (c.ground && (!best || c.ny > best.ny)) best = c; }
    return best;
  }
}

// Bounding box of the capsule (plus a margin), used to ask the tree only for nearby triangles.
function capsuleBox(seg, r) {
  _box.makeEmpty(); _box.expandByPoint(seg.start); _box.expandByPoint(seg.end);
  _box.min.x -= r; _box.min.y -= r; _box.min.z -= r; _box.max.x += r; _box.max.y += r; _box.max.z += r;
  return _box;
}

// Pushes the capsule `seg` (a Line3, changed in place) out of every triangle it sinks into.
//   r          radius
//   groundY    a flat surface whose normal points up more than this is a floor (steeper = wall)
//   vertical   walking mode: lift the body straight UP out of floors instead of pushing it along
//              their normal. Without that, standing on a ramp would push you a little sideways
//              every frame and you would slowly slide down every slope.
//              Also in walking mode: a low EDGE (a kerb, a step, the pool's rim) touched by the
//              round bottom of the capsule lifts the body just enough to sit on that edge. So the
//              body rolls up a step the way a ball rolls over a kerb: smoothly, over a few frames.
//   stepHeight edges higher than this above the feet are walls, never lifted onto
//   ref        a point where the capsule was a moment ago (outside the walls). Only used in the
//              rare case where the spine passes exactly through a triangle and the direction to
//              push is unknown: we push back toward the side we came from.
//   contacts   receives one entry per triangle touched
// Returns the deepest penetration found (0 = was not touching anything).
export function pushOut(colliders, seg, r, { groundY = 0.62, vertical = false, stepHeight = 0.38, ref = null, contacts = null, iterations = 3 } = {}) {
  let deepest = 0;
  for (let it = 0; it < iterations; it++) {
    let maxDepth = 0;
    for (let k = 0; k < colliders.length; k++) {
      const bvh = colliders[k];
      capsuleBox(seg, r);
      bvh.shapecast({
        intersectsBounds: (box) => box.intersectsBox(_box),
        intersectsTriangle: (tri) => {
          const d = tri.closestPointToSegment(seg, _triP, _capP);
          if (d >= r) return false;
          let depth = r - d;
          if (d > 1e-7) _dir.subVectors(_capP, _triP).multiplyScalar(1 / d);
          else {
            // The spine passes through the triangle. Push along the triangle's normal, toward the
            // side the capsule came from, far enough to clear it.
            tri.getNormal(_dir);
            _mid.copy(seg.start).add(seg.end).multiplyScalar(0.5);
            const from = ref || _mid;
            if (_dir.dot(_fn.subVectors(from, tri.a)) < 0) _dir.negate();
            const ds = Math.min(_dir.dot(_fn.subVectors(seg.start, tri.a)), _dir.dot(_fn.subVectors(seg.end, tri.a)));
            depth = r - ds;
            _triP.copy(seg.start).addScaledVector(_dir, -ds);
          }
          let lift = -1;
          if (vertical && _dir.y > 0.02) {
            tri.getNormal(_fn);
            // A contact in the middle of a face pushes exactly along the face's normal; anything
            // else (even a hair off) is an edge or a corner.
            if (Math.abs(_fn.dot(_dir)) > 0.99995) {
              // touching a face: a floor if flat enough
              if (_dir.y > groundY) lift = depth / _dir.y;
            } else if (_triP.y < seg.start.y - 1e-4 && _triP.y - (seg.start.y - r) <= stepHeight) {
              // touching a low edge with the round bottom: sit exactly on it
              const hx = _triP.x - seg.start.x, hz = _triP.z - seg.start.z, h2 = hx * hx + hz * hz;
              if (h2 < r * r) lift = Math.max(0, _triP.y + Math.sqrt(r * r - h2) - seg.start.y);
            }
          }
          if (lift >= 0) { seg.start.y += lift; seg.end.y += lift; }
          else { seg.start.addScaledVector(_dir, depth); seg.end.addScaledVector(_dir, depth); }
          if (contacts) contacts.add(_dir.x, _dir.y, _dir.z, depth, lift >= 0 || (!vertical && _dir.y > groundY));
          if (depth > maxDepth) maxDepth = depth;
          return false;
        },
      });
    }
    if (it === 0) deepest = maxDepth;
    if (maxDepth < 1e-5) break;
  }
  return deepest;
}

// Does a capsule at `seg` overlap anything (by more than `margin`)? Nothing is moved.
export function overlaps(colliders, seg, r, margin = 0.005) {
  const rr = r - margin;
  for (let k = 0; k < colliders.length; k++) {
    capsuleBox(seg, rr);
    const hit = colliders[k].shapecast({
      intersectsBounds: (box) => box.intersectsBox(_box),
      intersectsTriangle: (tri) => tri.closestPointToSegment(seg, _triP, _capP) < rr,
    });
    if (hit) return true;
  }
  return false;
}

// The deepest any triangle reaches into the capsule (0 when it is free). Nothing is moved.
export function penetration(colliders, seg, r) {
  let deepest = 0;
  for (let k = 0; k < colliders.length; k++) {
    capsuleBox(seg, r);
    colliders[k].shapecast({
      intersectsBounds: (box) => box.intersectsBox(_box),
      intersectsTriangle: (tri) => { const d = tri.closestPointToSegment(seg, _triP, _capP); if (r - d > deepest) deepest = r - d; return false; },
    });
  }
  return deepest;
}

// Nearest hit of a ray against all colliders, or null. { distance, point, ny } where ny is how
// much the hit surface faces up or down (absolute value: the collision triangles are not all
// wound the same way, so the sign of a normal cannot be trusted).
export function raycast(colliders, origin, dir, far = Infinity, out = null) {
  _ray.origin.copy(origin); _ray.direction.copy(dir);
  let best = null;
  for (let k = 0; k < colliders.length; k++) {
    const h = colliders[k].raycastFirst(_ray, DoubleSide, 0, far);
    if (h && (!best || h.distance < best.distance)) best = h;
  }
  if (!best) return null;
  const o = out || { distance: 0, point: new Vector3(), ny: 0 };
  o.distance = best.distance; o.point.copy(best.point); o.ny = best.face ? Math.abs(best.face.normal.y) : 1;
  return o;
}

// The capsule of a body standing with its feet at `feet`: the spine runs from r above the feet
// to r below the top of the head.
export function capsuleAt(feet, r, height, seg = new Line3()) {
  seg.start.set(feet.x, feet.y + r, feet.z);
  seg.end.set(feet.x, feet.y + Math.max(r, height - r), feet.z);
  return seg;
}

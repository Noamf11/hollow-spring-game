// Body: a capsule that moves through the world and stops at walls and floors.
//
// move(dx, dy, dz) cuts the move into small pieces ("substeps"). Each piece is shorter than half
// the capsule's radius, so even falling at full speed on a slow computer (38 m/s at 30 frames a
// second is 1.3 m per frame) the capsule can never pass a floor in one piece: it always sinks in
// a little first, and pushOut() sends it back to the side it came from.
import { Vector3, Line3 } from 'three';
import { pushOut, overlaps, penetration, capsuleAt, Contacts } from './capsule.js';

const _seg = new Line3(), _ref = new Vector3(), _step = new Vector3(), _test = new Vector3();

export class Body {
  constructor({ radius = 0.3, height = 1.75, groundY = 0.62, stepHeight = 0.38, colliders = () => [] } = {}) {
    this.radius = radius;
    this.height = height;          // can change (crouching)
    this.groundY = groundY;        // a contact normal pointing up more than this is a floor
    this.stepHeight = stepHeight;  // edges up to this high are stepped onto (see pushOut)
    this.colliders = colliders;    // function returning the list of MeshBVH to collide with
    this.feet = new Vector3();     // bottom of the capsule
    this.contacts = new Contacts();
    this.depth = 0;                // deepest penetration met during the last move (for "am I stuck?")
  }

  get maxStep() { return this.radius * 0.45; }

  // Moves the feet by (dx, dy, dz), sliding along whatever is in the way.
  //   vertical: push straight up out of floors (see pushOut), used when walking and landing
  //   stopOnGround: stop as soon as a floor is touched (used to look for the ground below)
  //   maxStep: shorter pieces. Looking for the ground uses 5 cm: with longer pieces the round
  //            bottom could drop past the corner of a kerb in one go and miss that it rests on it.
  // Returns the contacts met (this.contacts, cleared first).
  move(dx, dy, dz, { vertical = false, stopOnGround = false, maxStep = this.maxStep } = {}) {
    const cols = this.colliders(), r = this.radius, c = this.contacts;
    c.clear(); this.depth = 0;
    const len = Math.hypot(dx, dy, dz);
    if (cols.length === 0) { this.feet.x += dx; this.feet.y += dy; this.feet.z += dz; return c; }
    const n = Math.max(1, Math.ceil(len / Math.min(maxStep, this.maxStep)));
    _step.set(dx / n, dy / n, dz / n);
    for (let i = 0; i < n; i++) {
      _ref.copy(this.feet); _ref.y += this.height * 0.5;
      _test.copy(this.feet).add(_step);
      capsuleAt(_test, r, this.height, _seg);
      const first = c.count;
      const d = pushOut(cols, _seg, r, { groundY: this.groundY, vertical, stepHeight: this.stepHeight, ref: _ref, contacts: c });
      if (d > this.depth) this.depth = d;
      this.feet.set(_seg.start.x, _seg.start.y - r, _seg.start.z);
      // Slide: take out the part of the remaining move that goes into what we just touched,
      // so the next pieces glide along a wall instead of ramming it again and again.
      for (let k = first; k < c.count; k++) {
        const ct = c.list[k];
        if (ct.ground) continue;   // floors and kerbs were handled by lifting us
        const into = _step.x * ct.nx + _step.y * ct.ny + _step.z * ct.nz;
        if (into < 0) { _step.x -= ct.nx * into; _step.y -= ct.ny * into; _step.z -= ct.nz * into; }
      }
      if (stopOnGround && c.hasGround()) break;
    }
    return c;
  }

  // Would a capsule of this height fit with its feet at `feet` (default: where it is now)?
  fits(feet = this.feet, height = this.height, margin = 0.01) {
    return !overlaps(this.colliders(), capsuleAt(feet, this.radius, height, _seg), this.radius, margin);
  }

  // How deep is the body sunk into the world right now (0 = free)?
  penetration() { return penetration(this.colliders(), capsuleAt(this.feet, this.radius, this.height, _seg), this.radius); }
}

// What are you standing on? Footsteps sound different on stone, tiles, wood or brass, so once per
// footstep we look straight down and see which visible mesh is under the feet. Zone meshes are
// named '<zone>:<material>' (see the ZoneBuilder), so the material name comes from the mesh name.
// In the Great Hall you can walk on: terrazzo (the floors), waveBand (the mosaic round the pool),
// marble (stairs, copings, dais steps), stone (the dais's sides, ledges), inlay (the entrance
// carpet), mosaic and tileTeal (the pool's floor and walls), wood, brass, water. The sound needs
// a voice for each; 'floorStone' is what you get when nothing is found under the feet.
//
// The visible meshes are big (one mesh holds every stone floor of a room), so a plain ray test
// would check tens of thousands of triangles. Each mesh gets its own small search tree (a BVH)
// the first time we need it, or earlier, in quiet moments (see warm()). "indirect" mode keeps the
// mesh's own data untouched, so drawing is not affected.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const _ray = new THREE.Ray(), _inv = new THREE.Matrix4(), _p = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);

export class SurfaceProbe {
  constructor() { this.trees = new WeakMap(); this.queue = []; this._timer = null; }

  _tree(mesh) {
    let t = this.trees.get(mesh.geometry);
    if (!t) { t = new MeshBVH(mesh.geometry, { indirect: true }); this.trees.set(mesh.geometry, t); }
    return t;
  }

  // Build the trees of a zone. now = true: all of them, right away (used while the loading screen
  // is up, where a fifth of a second does not matter). Otherwise a little at a time, while the
  // browser has nothing better to do; but on a busy page "nothing better to do" may never come,
  // so each piece gets built after at most half a second anyway (the timeout): long before the
  // player can walk into a new zone and need it.
  warm(zone, { now = false } = {}) {
    if (!zone || !zone.full) return;
    const walkable = (m) => m.isMesh && !m.isInstancedMesh && !m.userData.decal;
    if (now) { for (const m of zone.full.children) if (walkable(m)) this._tree(m); return; }
    if (typeof window === 'undefined') return;
    for (const m of zone.full.children) if (walkable(m) && !this.trees.has(m.geometry)) this.queue.push(m);
    const idle = window.requestIdleCallback ? (f) => window.requestIdleCallback(f, { timeout: 500 }) : (f) => setTimeout(f, 30);
    const next = () => {
      this._timer = null;
      const m = this.queue.shift();
      if (m && !this.trees.has(m.geometry)) this._tree(m);
      if (this.queue.length) this._timer = idle(next);
    };
    if (!this._timer && this.queue.length) this._timer = idle(next);
  }

  // Material name of the visible surface under (x, y, z), looking down from a little above
  // (so a foot that sank a centimeter into the floor still finds it). null when nothing is there.
  materialAt(zone, x, y, z, reach = 0.9) {
    if (!zone || !zone.full) return null;
    let best = null, bestD = Infinity;
    for (const mesh of zone.full.children) {
      // Skipped: decals (a puddle or a worn patch is a film on the floor; the floor under it
      // decides the sound) and instanced meshes (their one shared shape sits at the origin; the
      // copies are placed only by the graphics card, so a ray test here would hit a phantom).
      if (!mesh.isMesh || !mesh.visible || mesh.isInstancedMesh || mesh.userData.decal) continue;
      const bb = mesh.geometry.boundingBox;
      if (bb && (x < bb.min.x || x > bb.max.x || z < bb.min.z || z > bb.max.z || y + 0.3 < bb.min.y || y - reach > bb.max.y)) continue;
      // the ray in the mesh's own coordinates (zone meshes sit at the origin, but be safe)
      _inv.copy(mesh.matrixWorld).invert();
      _ray.origin.set(x, y + 0.3, z).applyMatrix4(_inv); _ray.direction.copy(DOWN).transformDirection(_inv);
      const hit = this._tree(mesh).raycastFirst(_ray, THREE.DoubleSide, 0, reach + 0.3);
      if (hit) {
        _p.copy(hit.point).applyMatrix4(mesh.matrixWorld);
        const d = y + 0.3 - _p.y;
        if (d < bestD) { bestD = d; best = mesh; }
      }
    }
    if (!best) return null;
    const i = best.name.indexOf(':');
    return i >= 0 ? best.name.slice(i + 1) : best.name;
  }
}

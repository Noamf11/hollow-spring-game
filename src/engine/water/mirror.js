// mirror.js: a true mirror image of the room for the pool nearest the camera (better quality
// presets only). We put a second camera upside down under the water, exactly as far below the
// surface as the real camera is above it, and photograph the room from there. Seen from above,
// that photo is what the flat water reflects. Anything below the water line is cut away with
// a tilted near plane (cheaper than a clip plane: no shader has to change).
//
// Drawing the room twice is the most expensive thing water does, so the photo is kept small
// and narrow:
//   - at most half the screen's resolution (and never wider than MAX_W pixels), whatever the
//     preset asks for: the waves blur the reflection anyway;
//   - the mirror camera only looks at the part of its view where the pool is (its frame is
//     cropped to the pool's rectangle). Everything outside that crop is skipped by three.js
//     before it is drawn, and the pixels of the photo all land on the pool.
// water.js decides whether a photo is worth taking at all (pool on screen and not tiny).
import * as THREE from 'three';

const MAX_SCALE = 0.5, MAX_W = 1280;
const _n = new THREE.Vector3(0, 1, 0), _p = new THREE.Vector3(), _c = new THREE.Vector3(), _l = new THREE.Vector3();
const _rot = new THREE.Matrix4(), _t = new THREE.Vector3(), _plane = new THREE.Plane(), _clip = new THREE.Vector4(), _q = new THREE.Vector4();
const _rect = [0, 0, 0, 0];

// Where the rectangle x0..x1, z0..z1 at height y shows up on the screen of a camera with
// view matrix `view` and projection `proj`: writes [minX, minY, maxX, maxY] in -1..1 screen
// units into `out` (cut to the screen) and returns it, or returns null when it is not on
// screen at all. Corners behind the camera are cut off first (at its near plane), so a pool
// that runs under your feet and behind you still gets the right rectangle.
const _corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _v = new THREE.Vector3();
export function screenRect(view, proj, near, x0, z0, x1, z1, y, out) {
  _corners[0].set(x0, y, z0); _corners[1].set(x1, y, z0); _corners[2].set(x1, y, z1); _corners[3].set(x0, y, z1);
  _box[0] = _box[1] = Infinity; _box[2] = _box[3] = -Infinity;
  let any = false;
  const zc = -near;   // view space: in front of the camera means z < -near
  for (let i = 0; i < 4; i++) {
    _a.copy(_corners[i]).applyMatrix4(view); _b.copy(_corners[(i + 1) & 3]).applyMatrix4(view);
    const ain = _a.z < zc, bin = _b.z < zc;
    if (ain) { _grow(_v.copy(_a), proj); any = true; }
    if (ain !== bin) { const k = (zc - _a.z) / (_b.z - _a.z); _grow(_v.lerpVectors(_a, _b, k).setZ(zc - 1e-4), proj); any = true; }
  }
  if (!any || _box[2] < -1 || _box[0] > 1 || _box[3] < -1 || _box[1] > 1) return null;
  out[0] = Math.max(_box[0], -1); out[1] = Math.max(_box[1], -1); out[2] = Math.min(_box[2], 1); out[3] = Math.min(_box[3], 1);
  return out;
}
// Widens _box (minX, minY, maxX, maxY) to take in the view-space point p, projected to the screen.
const _box = [0, 0, 0, 0];
function _grow(p, proj) {
  p.applyMatrix4(proj);   // applyMatrix4 divides by w: gives screen units directly
  _box[0] = Math.min(_box[0], p.x); _box[1] = Math.min(_box[1], p.y); _box[2] = Math.max(_box[2], p.x); _box[3] = Math.max(_box[3], p.y);
}

export class Mirror {
  constructor(renderer, scale) {
    this.r = renderer; this.scale = Math.min(scale, MAX_SCALE);
    this.cam = new THREE.PerspectiveCamera();
    this.cam.layers.set(0); this.cam.layers.enable(3);   // the room and its small things, not water or particles
    this.matrix = new THREE.Matrix4();                    // world position -> mirror photo coordinates
    this.rt = null; this.active = false; this.level = 0;
  }

  _target(w, h) {
    const k = Math.min(this.scale, MAX_W / Math.max(w, 1));
    const W = Math.max(16, Math.round(w * k)), H = Math.max(16, Math.round(h * k));
    if (this.rt && this.rt.width === W && this.rt.height === H) return this.rt;
    if (this.rt) this.rt.dispose();
    this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, generateMipmaps: false });
    this.rt.texture.name = 'water-mirror';
    return this.rt;
  }

  // Photographs the reflection of the plane y = level as seen by `camera`; `rect` is the pool
  // { x0, z0, x1, z1 }, so the photo can be cropped to it.
  render(scene, camera, level, w, h, rect) {
    const cam = this.cam, r = this.r;
    _p.set(camera.matrixWorld.elements[12], level, camera.matrixWorld.elements[14]);
    _c.setFromMatrixPosition(camera.matrixWorld);
    if (_c.y <= level + 0.01) { this.active = false; return; }   // under or at the surface: no mirror
    // Mirror the camera position and its line of sight in the water plane.
    _t.subVectors(_p, _c).reflect(_n).negate().add(_p);
    _rot.extractRotation(camera.matrixWorld);
    _l.set(0, 0, -1).applyMatrix4(_rot).add(_c);
    const target = _l.subVectors(_p, _l).reflect(_n).negate().add(_p);
    cam.position.copy(_t);
    cam.up.set(0, 1, 0).applyMatrix4(_rot).reflect(_n);
    cam.lookAt(target);
    cam.near = camera.near; cam.far = camera.far;
    cam.updateMatrixWorld();
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    const e = cam.projectionMatrix.elements;
    // Crop the frame to where the pool is in the mirror camera's view (with a margin, because
    // the waves look up the photo a little beside the straight reflection).
    if (rect && screenRect(cam.matrixWorldInverse, cam.projectionMatrix, cam.near, rect.x0, rect.z0, rect.x1, rect.z1, level, _rect)) {
      const m = 0.06;
      const ax = Math.max(_rect[0] - m, -1), bx = Math.min(_rect[2] + m, 1), ay = Math.max(_rect[1] - m, -1), by = Math.min(_rect[3] + m, 1);
      const sx = 2 / (bx - ax), ox = -(bx + ax) / (bx - ax), sy = 2 / (by - ay), oy = -(by + ay) / (by - ay);
      // new screen x = sx * x + ox (in clip space: rows 0 and 1 take in a share of row 3, the w)
      for (let col = 0; col < 4; col++) {
        const i = col * 4;
        e[i] = sx * e[i] + ox * e[i + 3]; e[i + 1] = sy * e[i + 1] + oy * e[i + 3];
      }
    }
    // Tilted near plane (Lengyel's trick): the near clip plane becomes the water plane.
    _plane.setFromNormalAndCoplanarPoint(_n, _p).applyMatrix4(cam.matrixWorldInverse);
    _clip.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant);
    _q.set((Math.sign(_clip.x) + e[8]) / e[0], (Math.sign(_clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    _clip.multiplyScalar(2 / _clip.dot(_q));
    e[2] = _clip.x; e[6] = _clip.y; e[10] = _clip.z + 1 - 0.003; e[14] = _clip.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);

    const rt = this._target(w, h), prev = r.getRenderTarget(), ac = r.autoClear;
    r.autoClear = true; r.setRenderTarget(rt); r.render(scene, cam);
    r.setRenderTarget(prev); r.autoClear = ac;
    this.active = true; this.level = level;
  }
}

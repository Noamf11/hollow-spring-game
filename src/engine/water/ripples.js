// ripples.js: rings on the water, worked out the way real waves move.
//
// The pool is laid over a 256 x 256 grid of heights. Each step, every cell looks at its four
// neighbours: if they are higher it is pulled up, if lower it is pulled down, and it keeps the
// speed it had (that is the "wave equation"). A drop pushes a small dent into the grid and the
// rule above turns it into rings that spread, bounce off the pool walls and slowly die away.
// Two images take turns being "now" and "before" (ping-pong), entirely on the graphics card.
//
// The grid always covers the whole pool, so its cells are not square in a long pool (12 x 26 m:
// 4.7 cm across, 10 cm along). The pull from each direction is scaled by the cell size, so
// rings stay round.
import * as THREE from 'three';

const MAX_DROPS = 8;   // drops added per simulation step (more wait for the next step)
const QUEUE = 64;      // drops that can wait
const _cc = new THREE.Color();

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const STEP = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tState; uniform vec2 uPx, uK; uniform float uDamp, uAspect;
  uniform vec4 uDrops[${MAX_DROPS}];   // u, v, radius (in u units), height (m)
  void main() {
    vec2 s = texture2D(tState, vUv).rg;           // r = height now, g = height one step ago
    float h = s.r, hp = s.g;
    float hl = texture2D(tState, vUv - vec2(uPx.x, 0.0)).r, hr = texture2D(tState, vUv + vec2(uPx.x, 0.0)).r;
    float hd = texture2D(tState, vUv - vec2(0.0, uPx.y)).r, hu = texture2D(tState, vUv + vec2(0.0, uPx.y)).r;
    float hn = 2.0 * h - hp + uK.x * (hl + hr - 2.0 * h) + uK.y * (hd + hu - 2.0 * h);
    // A whisper of smoothing keeps the finest grid-sized wiggles from piling up into noise.
    hn = mix(hn, (hl + hr + hd + hu) * 0.25, 0.012);
    hn *= uDamp;
    for (int i = 0; i < ${MAX_DROPS}; i++) {
      vec4 d = uDrops[i];
      if (d.w == 0.0) continue;
      vec2 q = (vUv - d.xy) / vec2(d.z, d.z * uAspect);   // round in metres, whatever the grid
      float r2 = dot(q, q);
      // a smooth dent with a raised lip, the shape a drop or a hand leaves
      hn += d.w * (exp(-r2 * 2.5) - 0.35 * exp(-r2 * 0.8));
    }
    gl_FragColor = vec4(hn, h, 0.0, 1.0);
  }`;

export class RippleSim {
  constructor(renderer, size = 256) {
    this.r = renderer; this.size = size;
    const opts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping };
    this.a = new THREE.WebGLRenderTarget(size, size, opts); this.b = new THREE.WebGLRenderTarget(size, size, opts);
    this.a.texture.name = 'ripples-a'; this.b.texture.name = 'ripples-b';
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: STEP, depthTest: false, depthWrite: false,
      uniforms: { tState: { value: null }, uPx: { value: new THREE.Vector2(1 / size, 1 / size) }, uK: { value: new THREE.Vector2(0.1, 0.1) },
        uAspect: { value: 1 }, uDamp: { value: 0.993 }, uDrops: { value: Array.from({ length: MAX_DROPS }, () => new THREE.Vector4()) } },
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    this.quad = new THREE.Mesh(g, this.mat); this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    // Drops waiting for the next step: a fixed ring of QUEUE slots (u, v, radius, height), so
    // a running fountain's 30 drops a second create nothing new. When it is full the oldest go.
    this.queue = new Float32Array(QUEUE * 4); this.qHead = 0; this.qLen = 0;
    this.body = null; this.acc = 0; this.needsClear = true;
    this.stepRate = 60;          // simulation steps per second, whatever the frame rate
  }

  get texture() { return this.a.texture; }

  // Moves the grid onto another pool (the one nearest the camera). Old rings are wiped.
  attach(body) {
    if (this.body === body) return;
    this.body = body; this.qLen = 0; this.needsClear = true;
    if (!body) return;
    const w = body.x1 - body.x0, l = body.z1 - body.z0, dx = w / this.size, dz = l / this.size;
    // Wave speed in metres per second. Small ripples on still water spread at well under a
    // metre a second; the grid allows at most what it can carry without blowing up.
    let c = 1.0;
    const kOf = (cc) => [(cc / (dx * this.stepRate)) ** 2, (cc / (dz * this.stepRate)) ** 2];
    let [kx, kz] = kOf(c);
    if (kx + kz > 0.45) { c *= Math.sqrt(0.45 / (kx + kz)); [kx, kz] = kOf(c); }
    this.mat.uniforms.uK.value.set(kx, kz); this.mat.uniforms.uAspect.value = w / l;
    this.cell = [dx, dz]; this.speed = c;
  }

  // A drop at (x, z) with radius r metres and height h metres (negative = a dent).
  drop(x, z, r, h) {
    const b = this.body; if (!b) return;
    if (x < b.x0 - r || x > b.x1 + r || z < b.z0 - r || z > b.z1 + r) return;
    if (this.qLen === QUEUE) { this.qHead = (this.qHead + 1) % QUEUE; this.qLen--; }
    const k = ((this.qHead + this.qLen) % QUEUE) * 4, q = this.queue;
    q[k] = (x - b.x0) / (b.x1 - b.x0); q[k + 1] = (z - b.z0) / (b.z1 - b.z0); q[k + 2] = r / (b.x1 - b.x0); q[k + 3] = h;
    this.qLen++;
  }

  _clear() {
    const r = this.r, cc = r.getClearColor(_cc), ca = r.getClearAlpha();
    r.setClearColor(0x000000, 0);
    for (const t of [this.a, this.b]) { r.setRenderTarget(t); r.clear(true, false, false); }
    r.setClearColor(cc, ca);
    this.needsClear = false;
  }

  // Runs as many fixed steps as dt asks for (at most 4, so a slow frame cannot snowball).
  update(dt) {
    if (!this.body) return;
    const r = this.r, prevTarget = r.getRenderTarget(), prevAuto = r.autoClear;
    if (this.needsClear) this._clear();
    this.acc = Math.min(this.acc + dt, 4 / this.stepRate);
    const u = this.mat.uniforms;
    r.autoClear = false;
    while (this.acc >= 1 / this.stepRate) {
      this.acc -= 1 / this.stepRate;
      for (let i = 0; i < MAX_DROPS; i++) {
        if (this.qLen > 0) {
          const k = this.qHead * 4, q = this.queue;
          u.uDrops.value[i].set(q[k], q[k + 1], q[k + 2], q[k + 3]);
          this.qHead = (this.qHead + 1) % QUEUE; this.qLen--;
        } else u.uDrops.value[i].set(0, 0, 0, 0);
      }
      u.tState.value = this.a.texture;
      r.setRenderTarget(this.b); r.render(this.scene, this.cam);
      const t = this.a; this.a = this.b; this.b = t;
    }
    r.autoClear = prevAuto; r.setRenderTarget(prevTarget);
  }
}

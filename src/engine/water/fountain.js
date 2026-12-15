// fountain.js: thin threads of water spilling over a fountain bowl's rim into the pool below.
// Each thread is a narrow ribbon bent along the arc a falling stream really follows (a little
// outward push at the rim, then gravity), turned to face the camera. Streaks slide down it,
// faster toward the bottom, the way falling water stretches. The water system adds a ring of
// small drops where the threads land, so the pool around the fountain is never quite still.
import * as THREE from 'three';
import { GU } from '../materials.js';

const THREADS = 14, SEGS = 10;
const G = 9.81, V0 = 0.22;   // gravity, and the outward speed the water leaves the rim with

const VERT = /* glsl */ `
  attribute vec2 aThread;            // angle around the rim, random 0..1
  uniform vec3 uCenter; uniform float uR, uTop, uLevel, uTime;
  uniform samplerCube tEnvCube;
  uniform float uEnvScale;
  varying vec2 vUv; varying float vFall; varying vec3 vAmb; varying vec4 vSeed;
  void main() {
    float H = max(uTop - uLevel, 0.01), tf = sqrt(2.0 * H / ${G.toFixed(2)});
    float s = position.y, t = s * tf;
    float ang = aThread.x;
    vec3 outw = vec3(cos(ang), 0.0, sin(ang));
    vec3 p = uCenter + outw * (uR + ${V0.toFixed(2)} * t * (0.7 + 0.6 * aThread.y));
    p.y = uTop - 0.5 * ${G.toFixed(2)} * t * t;
    vec3 tang = normalize(outw * ${V0.toFixed(2)} - vec3(0.0, ${G.toFixed(2)} * t + 0.2, 0.0));
    vec3 side = normalize(cross(tang, cameraPosition - p));
    float w = mix(0.016, 0.008, s) * (0.7 + 0.6 * aThread.y);   // the thread thins as it speeds up
    p += side * position.x * w;
    vUv = vec2(position.x, s); vFall = t; vSeed = vec4(aThread, 0.0, 0.0);
    vAmb = textureLod(tEnvCube, vec3(0.0, 1.0, 0.0), 6.0).rgb * uEnvScale;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const FRAG = /* glsl */ `
  uniform sampler2D tWisp; uniform float uTime, uOn;
  varying vec2 vUv; varying float vFall; varying vec3 vAmb; varying vec4 vSeed;
  void main() {
    float across = 1.0 - vUv.x * vUv.x;
    float streak = texture2D(tWisp, vec2(vSeed.y * 3.7 + vUv.x * 0.05, vFall * 1.6 - uTime * 0.9 + vSeed.x)).r;
    float a = across * smoothstep(0.4, 0.72, streak + 0.12) * 0.6 * uOn;
    a *= smoothstep(0.0, 0.06, vUv.y) * (1.0 - smoothstep(0.92, 1.0, vUv.y));
    if (a < 0.01) discard;
    gl_FragColor = vec4(vAmb * (1.1 + across * 1.4), a);
  }`;

export class Fountain {
  // envScale: shared { value } dimming the room light from the reflection photo (see water.js).
  constructor(body, def, wisps, parent, envScale = { value: 1 }) {
    this.body = body; this.def = def;
    const g = new THREE.InstancedBufferGeometry();
    const P = [], I = [];
    for (let i = 0; i <= SEGS; i++) { P.push(-1, i / SEGS, 0, 1, i / SEGS, 0); if (i < SEGS) { const k = i * 2; I.push(k, k + 1, k + 3, k, k + 3, k + 2); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    const th = new Float32Array(THREADS * 2);
    for (let i = 0; i < THREADS; i++) { th[i * 2] = (i + 0.3 * Math.sin(i * 12.9)) / THREADS * Math.PI * 2; th[i * 2 + 1] = 0.5 + 0.5 * Math.sin(i * 78.2); }
    g.setAttribute('aThread', new THREE.InstancedBufferAttribute(th, 2));
    g.instanceCount = THREADS;
    this.angles = Array.from({ length: THREADS }, (_, i) => [th[i * 2], th[i * 2 + 1]]);
    this.u = { uCenter: { value: new THREE.Vector3(def.x, 0, def.z) }, uR: { value: def.r }, uTop: { value: def.y }, uLevel: { value: body.level },
      uTime: { value: 0 }, uOn: { value: 1 }, tEnvCube: GU.tEnvCube, uEnvScale: envScale, tWisp: { value: wisps } };
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    m.name = 'fountainThreads';
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'fountain:' + body.id; this.mesh.frustumCulled = false; this.mesh.layers.set(2); this.mesh.renderOrder = 9;
    parent.add(this.mesh);
    this.on = def.on !== false;
  }

  // Where thread i lands right now: writes [x, z] into `out` (reused, so 30 drops a second
  // make no garbage) and returns it.
  landing(i, out = [0, 0]) {
    const d = this.def, H = Math.max(d.y - this.body.level, 0.01), tf = Math.sqrt(2 * H / G);
    const a = this.angles[i][0], k = this.angles[i][1], r = d.r + V0 * tf * (0.7 + 0.6 * k);
    out[0] = d.x + Math.cos(a) * r; out[1] = d.z + Math.sin(a) * r;
    return out;
  }

  get threads() { return THREADS; }

  update(time, running) {
    this.u.uTime.value = time; this.u.uLevel.value = this.body.level; this.u.uOn.value = running ? 1 : 0;
    this.mesh.visible = running;
  }
}

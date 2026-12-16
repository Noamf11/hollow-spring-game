// The people of Hollow Spring, drawn: the townsfolk who stayed, and the echoes of 1912.
//
// Every person is built by code from a `look` (see src/game/dialogue.js for where it comes from):
//   { age: 'young' | 'adult' | 'old', build: 'slight' | 'average' | 'heavy', height: 1.7 (m),
//     skin: '#c8a08a', hair: '#d8d4cc' or null (bald), top: '#5a4a3a', bottom: '#3a3530',
//     hat: 'none' | 'cap' | 'hat' | 'scarf', extra: ['apron', 'glasses', 'cane', 'beard', 'bag', 'gloves', 'skirt'] }
// and stands in one of four poses:
//   stand   upright, arms at the sides (a cane, if any, in the right hand)
//   sit     on whatever seat is under their hips (a bench, a step, a low wall 0.12-0.75 m above
//           `pos`, which is the floor under their FEET); with none there they bring a small stool
//   lean    back against something about 0.25 m behind them (a wall, a pillar), arms folded
//   work    bent a little over their hands, which keep busy about 0.95 m high and 0.4 m in front
//           (put a counter, a table or a crate there)
//
// A townsperson is ONE skinned mesh with one material coloured per vertex (one draw call; its
// shadow in the sun one more) and a soft contact shadow on the floor (one more): at most 3.
// They breathe, shift their weight, blink, turn head and eyes to you when you come within a few
// metres, nod and move their lips while they speak.
//
// An echo figure is the same body in warm light: additive, brighter at its edges, shimmering
// slowly, with motes of light drifting up around it. Two draw calls (the body, the motes), no
// shadow and no light of its own (the number of lights stays the same; see AGENTS.md).
//
// Figure space: feet at y = 0, facing -z. Sizes are a real person's: everything below is drawn for
// a 1.70 m person and scaled to the look's height.
import * as THREE from 'three';
import { patchStandard } from '../engine/materials.js';
import { buildBody, ARM_Y, REF } from './human.js';
import { raycast } from '../physics/capsule.js';
import { TUNING } from '../tuning.js';
import { clamp, damp, lerp, smoothstep, rng } from '../util.js';

const T = TUNING.talk;
const DOWN = new THREE.Vector3(0, -1, 0);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _hit = { distance: 0, point: new THREE.Vector3(), ny: 0 };
const Y_UP = new THREE.Vector3(0, 1, 0);

// a stable number from an id, so a person looks the same every time the game starts
export function seedOf(id) { let h = 2166136261; for (const c of String(id)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));   // an angle the short way round

// The body itself is the human kit's (src/actors/human.js), the same one the Deep's drowned people
// are made of; the townsfolk wear the 1950s clothes their looks name (src/game/dialogue/cast.js).
export { buildBody };

// A skinned mesh for a body and a material, its bones bound.
function skinned(body, mat) {
  const mesh = new THREE.SkinnedMesh(body.geo, mat);
  mesh.add(body.bones.root);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(body.list));
  mesh.computeBoundingSphere(); mesh.boundingSphere.center.set(0, 0.9 * body.S, 0); mesh.boundingSphere.radius = 1.3 * body.S;
  return mesh;
}

// ------------------------------------------------------------------------------- materials
let PERSON_MAT = null, SHADOW_MAT = null, SHADOW_GEO = null;
// One material for every townsperson: the same shader, built once.
export function personMaterial() {
  if (!PERSON_MAT) {
    const m = (PERSON_MAT = patchStandard(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 })));
    m.name = 'townsfolk';
    // A person takes more of the room's soft light than the probe grid says: the grid is coarse
    // and sinks toward the floor, and a face you talk to must read even under the arcades. Scaled,
    // not added, so a dark cellar still keeps its people dark.
    const base = m.onBeforeCompile, key = m.customProgramCacheKey();
    m.onBeforeCompile = (shader, r) => {
      base(shader, r);
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse *= ${TUNING.talk.personFill.toFixed(2)};`);
    };
    m.customProgramCacheKey = () => key + '-person';
  }
  return PERSON_MAT;
}
// The soft dark patch on the floor where someone stands: their contact with the ground, which the
// sun's shadow does not give indoors.
function contactShadow() {
  if (!SHADOW_MAT) {
    let map = null;
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      // grey on black, not white on clear: an alpha map reads the green channel, not the alpha
      const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, 'rgb(255,255,255)'); r.addColorStop(0.3, 'rgb(150,150,150)'); r.addColorStop(0.65, 'rgb(40,40,40)'); r.addColorStop(1, 'rgb(0,0,0)');
      g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
      map = new THREE.CanvasTexture(c);
    }
    SHADOW_MAT = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: map, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    SHADOW_MAT.name = 'contactShadow';
    SHADOW_GEO = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  }
  const m = new THREE.Mesh(SHADOW_GEO, SHADOW_MAT);
  m.name = 'contactShadow'; m.renderOrder = 1;
  return m;
}

// The echo's light: additive, brighter toward the edges, slow bands drifting upward, and on
// fading a soft dissolve (the figure comes out of the air in patches, not all at once).
const NOISE = /* glsl */`
  float hsHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float hsNoise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hsHash(i), hsHash(i + vec3(1, 0, 0)), f.x), mix(hsHash(i + vec3(0, 1, 0)), hsHash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hsHash(i + vec3(0, 0, 1)), hsHash(i + vec3(1, 0, 1)), f.x), mix(hsHash(i + vec3(0, 1, 1)), hsHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }`;
export function echoMaterial() {
  const m = new THREE.ShaderMaterial({
    name: 'echo',
    uniforms: { uTime: { value: 0 }, uFade: { value: 0 }, uSeed: { value: 0 }, uColor: { value: new THREE.Color(1.5, 0.7, 0.24) } },
    // depth is kept so the figure's inside does not add up through its skin (see buildBody's order)
    vertexColors: true, transparent: true, depthWrite: true, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      #include <common>
      #include <skinning_pars_vertex>
      varying vec3 vN; varying vec3 vV; varying vec3 vW; varying float vLum; varying float vH;
      void main() {
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        vN = normalize(transformedNormal); vV = -mvPosition.xyz;
        vW = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vLum = dot(color, vec3(0.3, 0.59, 0.11));
        vH = transformed.y;
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform float uFade; uniform float uSeed; uniform vec3 uColor;
      varying vec3 vN; varying vec3 vV; varying vec3 vW; varying float vLum; varying float vH;
      ${NOISE}
      void main() {
        float ndv = abs(dot(normalize(vN), normalize(vV)));
        float rim = pow(1.0 - ndv, 1.7);
        float n1 = hsNoise(vW * 7.0 + vec3(uSeed, -uTime * 0.4, uSeed * 0.3));
        float band = 0.5 + 0.5 * sin(vW.y * 11.0 - uTime * 1.2 + n1 * 2.5);
        // mostly an outline of light: the middle stays thin enough to see the room through it.
        // Lighter cloth reads a little brighter, so the figure is dressed, not a lump of light.
        float body = 0.008 + 0.035 * sqrt(clamp(vLum, 0.0, 1.0));
        float a = (body + rim * 0.85) * (0.5 + 0.5 * band) * (0.7 + 0.6 * n1);
        // thinning out toward the feet: they stand in the light of their day, not on our floor
        a *= 0.35 + 0.65 * smoothstep(0.0, 0.6, vH);
        float d = hsNoise(vW * 4.0 + uSeed);
        a *= smoothstep(d - 0.2, d + 0.05, uFade * 1.25 - 0.1) * uFade;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
  });
  return m;
}
// Motes of light drifting up around an echo figure.
function motes(n, S, seed) {
  const R = rng(seed), a = new Float32Array(n * 4), p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([R(), R(), R(), R()], i * 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(a, 4));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.6 * S);
  const m = new THREE.ShaderMaterial({
    name: 'echoMotes',
    uniforms: { uTime: { value: 0 }, uFade: { value: 0 }, uScale: { value: 400 }, uH: { value: 1.9 * S }, uColor: { value: new THREE.Color(1.6, 1.0, 0.5) } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec4 seed; uniform float uTime; uniform float uScale; uniform float uH; varying float vA;
      void main() {
        float h = mod(seed.y * uH + uTime * (0.08 + 0.1 * seed.z), uH);
        float ang = seed.x * 6.2832 + uTime * (0.15 + 0.2 * seed.w) * (seed.z > 0.5 ? 1.0 : -1.0);
        float r = 0.14 + 0.26 * seed.w + 0.05 * sin(uTime * 0.7 + seed.y * 9.0);
        vec3 p = vec3(cos(ang) * r, h, sin(ang) * r * 0.7);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (0.016 + 0.018 * seed.z) * uScale / max(0.2, -mv.z);
        float edge = smoothstep(0.0, 0.25, h / uH) * (1.0 - smoothstep(0.7, 1.0, h / uH));
        vA = edge * (0.55 + 0.45 * sin(uTime * (1.3 + seed.x * 2.0) + seed.w * 20.0));
      }`,
    fragmentShader: /* glsl */`
      uniform float uFade; uniform vec3 uColor; varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * vA * uFade;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
  });
  const pts = new THREE.Points(g, m);
  pts.name = 'echoMotes';
  return pts;
}

// ------------------------------------------------------------------------------- a figure
// One person in the world: a townsperson (echo = false) or a figure of an echo (echo = true).
//   new Figure(game, { id, look, pose, pos, yaw }, { echo })
//   figure.object        what to add to the scene
//   figure.update(dt, { time, eye, talking, fade, walk })   eye: the player's eye (world), or null
//   figure.say(seconds)  lips move and the head nods: this person is speaking
//   figure.facePos(out)  the middle of the face (world), for the camera to turn to
//   figure.dispose()
export class Figure {
  constructor(game, def, { echo = false } = {}) {
    this.game = game; this.def = def; this.echo = echo;
    this.seed = seedOf(def.id || def.name || 'someone');
    const R = (this.R = rng(this.seed ^ 0x5bd1e995));
    this.body = buildBody(def.look || {}, this.seed);
    this.B = this.body.bones; this.S = this.body.S;
    this.pose = def.pose || 'stand';
    this.mat = echo ? echoMaterial() : personMaterial();
    if (echo) this.mat.uniforms.uSeed.value = (this.seed % 1000) / 37;
    const mesh = (this.mesh = skinned(this.body, this.mat));
    mesh.name = (echo ? 'echo:' : 'person:') + (def.id || '');
    const root = (this.object = new THREE.Group()); root.name = mesh.name;
    root.add(mesh);
    if (echo) {
      mesh.layers.set(2); mesh.renderOrder = 6;            // drawn with the other see-through light (post.js)
      this.motes = motes(36, this.S, this.seed);
      this.motes.layers.set(2); this.motes.renderOrder = 7;
      root.add(this.motes);
    } else {
      mesh.layers.set(3);                                   // drawn, but left out of the light probes
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.shadow = contactShadow();
      this.shadow.layers.set(3);
      root.add(this.shadow);
    }
    // life: every person breathes and sways at their own pace
    this.t = R() * 100;
    this.breathP = (this.body.age === 'old' ? 4.6 : 3.9) * (0.9 + 0.2 * R());
    this.swayP = 8 + 6 * R(); this.swayPh = R() * 6.28;
    this.blinkIn = 1 + R() * 3; this.blinkT = -1;
    this.look = { yaw: 0, pitch: 0, eyeY: 0, eyeP: 0, chest: 0 };
    this.glance = { yaw: 0, pitch: 0, in: 2 + R() * 4 };
    this.nodT = -1; this.mouthT = 0;
    this.seat = null;              // the seat height under a sitter, once looked for
    this._stool = true;            // ...and whether they brought their own stool
    this.own = [];                 // their own solid (the wiring's): not a seat to sit on
    this.walk = { phase: 0, gait: 0 };
    this.place(def.pos || [0, 0, 0], def.yaw || 0);
  }

  place(pos, yaw = this.yaw) {
    this.object.position.fromArray(pos); this.yaw = yaw; this.object.rotation.y = yaw;
    this.seat = null; this._stool = true;
  }

  facePos(out = new THREE.Vector3()) {
    this.B.head.updateWorldMatrix(true, false);
    return out.set(0, 0.11 * this.S, -0.05 * this.S).applyMatrix4(this.B.head.matrixWorld);
  }

  // Speaking for `seconds`: the lips move, and the head nods once as the line begins.
  say(seconds) { this.mouthT = seconds; this.nodT = 0; }
  // Listening: a small nod after a while.
  listen() { this.nodT = -0.6; this.mouthT = 0; }

  update(dt, { time = 0, eye = null, talking = false, fade = 1, walk = 0 } = {}) {
    this.t += dt;
    const B = this.B, S = this.S, t = this.t, pose = this.pose;
    if (this.echo) {
      this.mat.uniforms.uTime.value = time; this.mat.uniforms.uFade.value = fade;
      const mu = this.motes.material.uniforms; mu.uTime.value = time; mu.uFade.value = fade;
      const r = this.game && this.game.renderer; if (r) mu.uScale.value = r.domElement.height * 0.5 / Math.tan((this.game.camera.fov * Math.PI) / 360);
      this.object.visible = fade > 0.001;
    }
    if (pose === 'sit' && this.seat === null) this._findSeat();
    // Someone standing turns to face you while you talk (the head alone cannot look behind them),
    // and back the way they were after. Sitting, leaning or busy, they only turn their head.
    if (!this.echo && pose === 'stand') {
      const P = this.object.position, cur = this.object.rotation.y;
      let want = this.yaw;
      if (talking && eye) { const toYou = Math.atan2(-(eye.x - P.x), -(eye.z - P.z)); if (this._facing || Math.abs(turn(toYou - this.yaw)) > 0.6) { want = toYou; this._facing = true; } }
      else this._facing = false;
      this.object.rotation.y = cur + turn(want - cur) * (1 - Math.exp(-2.2 * dt));
    }

    // ---- the pose, then life on top of it
    const breath = Math.sin((t / this.breathP) * Math.PI * 2), sway = Math.sin((t / this.swayP) * Math.PI * 2 + this.swayPh);
    const stoop = this.body.stoop;
    // walking (echo figures on a path): the gait eases in and out
    const w = this.walk; w.gait = damp(w.gait, walk > 0.05 ? 1 : 0, 6, dt);
    if (walk > 0) w.phase += (walk * dt / (0.68 * S)) * Math.PI;
    const ws = Math.sin(w.phase) * w.gait, wc = Math.cos(w.phase);
    reset(B);
    B.hips.position.y = 0.94 * S;
    B.head.scale.setScalar(this.body.headK);
    B.spine.rotation.x = -0.05 * stoop; B.chest.rotation.x = -0.08 * stoop + 0.012 * breath;
    B.head.rotation.x = 0.06 * stoop;
    B.armR.rotation.z = 0.07; B.armL.rotation.z = -0.07;
    B.foreR.rotation.x = 0.12; B.foreL.rotation.x = 0.12;
    B.armR.position.y = B.armL.position.y = (ARM_Y + 0.0035 * breath) * S;
    let headBase = 0, workLook = 0;
    if (pose === 'sit') {
      // the thighs as near level as the seat allows: knees up on a low step, feet hanging from a
      // high wall; the shins reach for the floor
      const seat = this.seat || 0.45 * S, L1 = 0.43 * S, L2 = 0.395 * S;
      const hipY = seat + 0.075 * S;
      B.hips.position.y = hipY;
      const a = Math.acos(clamp((hipY - (0.07 * S + L2 * Math.cos(0.2))) / L1, -0.6, 0.27));
      const kneeY = hipY - L1 * Math.cos(a), need = kneeY - 0.07 * S;
      const b = Math.acos(clamp(need / L2, 0.2, 1));
      for (const [th, sh, ft, s] of [[B.thighR, B.shinR, B.footR, 1], [B.thighL, B.shinL, B.footL, -1]]) {
        th.rotation.x = a; th.rotation.z = s * 0.06; sh.rotation.x = b - a; ft.rotation.x = -b * 0.6;
      }
      B.spine.rotation.x = -0.04 - 0.06 * stoop; B.chest.rotation.x += -0.04;
      // hands resting on the thighs
      for (const [arm, fore, hand, s] of [[B.armR, B.foreR, B.handR, 1], [B.armL, B.foreL, B.handL, -1]]) {
        arm.rotation.x = 0.32; arm.rotation.z = s * 0.1; fore.rotation.x = 1.0; fore.rotation.y = -s * 0.25; hand.rotation.x = -0.25;
      }
      B.spine.rotation.z = 0.012 * sway;
    } else if (pose === 'lean') {
      // back against the wall: the whole body tilted a little, one ankle over the other, arms folded
      B.root.rotation.x = 0.07;
      B.hips.position.z = -0.04 * S;
      B.thighR.rotation.x = 0.06; B.thighR.rotation.z = -0.05; B.shinR.rotation.x = -0.05;
      B.thighL.rotation.x = -0.02; B.thighL.rotation.z = 0.03;
      B.footR.rotation.z = 0.1;
      B.spine.rotation.x = -0.05; B.chest.rotation.x += -0.02;
      B.armR.rotation.x = 0.42; B.armR.rotation.z = -0.12; B.foreR.rotation.x = 1.55; B.foreR.rotation.y = 0.95;
      B.armL.rotation.x = 0.38; B.armL.rotation.z = 0.12; B.foreL.rotation.x = 1.45; B.foreL.rotation.y = -0.9;
      B.handR.rotation.z = 0.3; B.handL.rotation.z = -0.3;
      B.head.rotation.z = 0.04 * sway;
      headBase = 0.04;
    } else if (pose === 'work') {
      // bent over busy hands: sorting, scrubbing, mending
      const k1 = Math.sin(t * 1.9), k2 = Math.sin(t * 1.9 + 2.1), slow = Math.sin(t * 0.37);
      B.spine.rotation.x = -0.2 - 0.04 * stoop; B.chest.rotation.x += -0.12;
      B.armR.rotation.x = 0.55 + 0.1 * k1; B.armR.rotation.z = 0.12; B.foreR.rotation.x = 0.85 + 0.15 * k2; B.foreR.rotation.y = 0.3;
      B.armL.rotation.x = 0.5 + 0.08 * k2 * (0.5 + 0.5 * slow); B.armL.rotation.z = -0.12; B.foreL.rotation.x = 0.9 + 0.1 * k1; B.foreL.rotation.y = -0.3;
      B.handR.rotation.x = -0.3; B.handL.rotation.x = -0.3;
      B.hips.position.x = 0.008 * sway * S;
      workLook = -0.42;
    } else {
      // standing: the weight moves slowly from one leg to the other; the arms swing when walking
      B.hips.position.x = 0.011 * sway * S * (1 - w.gait); B.hips.rotation.z = 0.022 * sway * (1 - w.gait);
      B.spine.rotation.z = -0.03 * sway * (1 - w.gait);
      B.thighR.rotation.z = -0.022 * sway; B.thighL.rotation.z = -0.022 * sway;
      B.thighR.rotation.x = 0.4 * ws; B.thighL.rotation.x = -0.4 * ws;
      B.shinR.rotation.x = -Math.max(0, -wc) * 0.6 * w.gait; B.shinL.rotation.x = -Math.max(0, wc) * 0.6 * w.gait;
      B.hips.position.y = 0.94 * S + (Math.abs(wc) * 0.022 - 0.012) * S * w.gait;
      B.armR.rotation.x = -0.3 * ws; B.armL.rotation.x = 0.3 * ws;
      B.foreR.rotation.x += 0.15 * w.gait; B.foreL.rotation.x += 0.15 * w.gait;
      if (this.body.hasCane) { B.armR.rotation.x = 0.28; B.armR.rotation.z = 0.12; B.foreR.rotation.x = 0.42; B.foreR.rotation.y = -0.2; }
    }

    // ---- where the eyes go: to you when you are near (always while you talk), else a glance now and then
    let tyaw = this.glance.yaw, tpitch = this.glance.pitch + workLook;
    this.glance.in -= dt;
    if (this.glance.in <= 0) { const R = this.R; this.glance.in = 2.5 + R() * 5; this.glance.yaw = (R() - 0.5) * 0.9; this.glance.pitch = (R() - 0.5) * 0.2; }
    let looking = false;
    if (eye && !this.echo) {
      this.object.updateMatrixWorld(true);
      _v.copy(eye); this.object.worldToLocal(_v);
      _v.y -= (pose === 'sit' ? B.hips.position.y + 0.6 * S : 1.5 * S);
      const d = Math.hypot(_v.x, _v.z), yaw = Math.atan2(-_v.x, -_v.z), pitch = Math.atan2(_v.y, Math.max(0.3, d));
      if (talking || (d < T.lookNear && Math.abs(yaw) < 2.1)) { tyaw = yaw; tpitch = pitch; looking = true; }
    }
    const L = this.look, maxY = T.headYaw;
    const wantChest = looking ? clamp(tyaw * 0.3, -0.35, 0.35) : 0;
    L.chest = damp(L.chest, wantChest, 3, dt);
    const wantHead = clamp(tyaw - L.chest, -maxY, maxY), wantP = clamp(tpitch, -T.headPitch, T.headPitch);
    L.yaw = damp(L.yaw, wantHead, looking ? 4 : 2, dt); L.pitch = damp(L.pitch, wantP, 4, dt);
    // the eyes get there first, then the head catches up
    L.eyeY = damp(L.eyeY, clamp(wantHead - L.yaw, -0.4, 0.4), 18, dt); L.eyeP = damp(L.eyeP, clamp(wantP - L.pitch, -0.25, 0.25), 18, dt);
    B.chest.rotation.y = L.chest;
    B.head.rotation.y = L.yaw; B.head.rotation.x += L.pitch + headBase;
    B.eyeR.rotation.set(-L.eyeP, L.eyeY, 0); B.eyeL.rotation.set(-L.eyeP, L.eyeY, 0);
    // a nod as a line begins (or, listening, a little after you have spoken)
    if (this.nodT > -1) {
      this.nodT += dt;
      if (this.nodT >= 0) { const k = this.nodT / 0.55; if (k >= 1) this.nodT = -1; else B.head.rotation.x -= 0.12 * Math.sin(Math.PI * k); }
    }
    // blinking
    this.blinkIn -= dt;
    if (this.blinkIn <= 0 && this.blinkT < 0) { this.blinkT = 0; const [lo, hi] = T.blinkEvery; this.blinkIn = lo + this.R() * (hi - lo); }
    let lid = 1;
    if (this.blinkT >= 0) { this.blinkT += dt; const k = this.blinkT / 0.15; if (k >= 1) this.blinkT = -1; else lid = 1 - 0.9 * Math.sin(Math.PI * k); }
    B.eyeR.scale.y = B.eyeL.scale.y = lid;
    // the lips, while speaking: open and close in an uneven rhythm, like words
    let open = 0;
    if (this.mouthT > 0) { this.mouthT -= dt; open = Math.max(0, Math.sin(t * 13.1) * 0.6 + Math.sin(t * 5.3 + 1.1) * 0.5) * smoothstep(0, 0.3, this.mouthT); }
    B.mouth.scale.y = 1 + 2.2 * open; B.mouth.position.y = (0.066 - 0.004 * open) * S;

    this._props();
    this.object.updateMatrixWorld(true);
  }

  // The cane between the right hand and the floor; the stool under a sitter with no seat; the
  // contact shadow under the feet (bigger and further forward for a sitter).
  _props() {
    const B = this.B, S = this.S;
    B.stool.scale.setScalar(this.pose === 'sit' && this._stool ? 1 : 1e-4);
    if (this.shadow) {
      const sit = this.pose === 'sit';
      this.shadow.scale.set((sit ? 0.85 : 0.7) * S, 1, (sit ? 1.05 : 0.6) * S);
      this.shadow.position.set(0, 0.012, sit ? -0.12 * S : this.pose === 'work' ? -0.04 * S : 0);
    }
    if (!this.body.hasCane) { B.cane.scale.setScalar(1e-4); return; }
    B.cane.scale.setScalar(1);
    this.object.updateMatrixWorld(true);
    let top, bottom;
    if (this.pose === 'sit') {
      B.shinR.getWorldPosition(_v); this.object.worldToLocal(_v);
      top = _w.set(_v.x + 0.09 * S, _v.y + 0.12 * S, _v.z - 0.02 * S); bottom = new THREE.Vector3(_v.x + 0.2 * S, 0, _v.z - 0.18 * S);
    } else {
      B.handR.getWorldPosition(_v); this.object.worldToLocal(_v);
      top = _w.set(_v.x, _v.y - 0.07 * S, _v.z - 0.012 * S); bottom = new THREE.Vector3(_v.x + 0.05 * S, 0, _v.z - 0.06 * S);
    }
    // the cane's bone sits at its top and points down to the floor
    B.cane.position.copy(top);
    const dir = _v.subVectors(top, bottom).normalize();
    B.cane.quaternion.setFromUnitVectors(Y_UP, dir);
    B.cane.scale.set(1, top.distanceTo(bottom) / (0.84 * S), 1);
  }

  // Is there a seat under a sitter (a bench, a low wall)? Looked for once their zone is the one the
  // player is in (its solids are loaded then). With none, they bring their stool.
  _findSeat() {
    const g = this.game, cols = g && g.world ? g.world.colliders : null;
    if (!cols || !cols.length) return;
    const o = this.object, S = this.S;
    _v.set(0, 0, 0.04 * S).applyQuaternion(o.quaternion).add(o.position); _v.y += 0.85 * S;
    const hit = raycast(this.own.length ? cols.filter((c) => !this.own.includes(c)) : cols, _v, DOWN, 1.0 * S, _hit);
    const h = hit ? hit.point.y - o.position.y : 0;
    this._stool = !(h > 0.12 && h < 0.75);
    this.seat = this._stool ? 0.45 * S : h;
  }

  dispose() {
    this.object.removeFromParent();
    this.mesh.geometry.dispose();
    if (this.echo) { this.mat.dispose(); this.motes.geometry.dispose(); this.motes.material.dispose(); }
  }
}

// Every bone back to rest (positions are kept: the bones' own places).
function reset(B) {
  for (const k in B) { const b = B[k]; b.rotation.set(0, 0, 0); if (k !== 'cane') b.scale.set(1, 1, 1); }
  B.root.position.set(0, 0, 0); B.hips.position.x = 0; B.hips.position.z = 0;
}

// Builds the shaders of the townsfolk and the echoes while the game loads, so the first person
// who appears does not freeze the game for a moment. One of each is drawn (never culled, so
// wherever the camera looks) in two real frames of the game: a shader's make-up depends on
// the pass that draws it (its layers decide which lights it sees, and the sun's shadow pass takes
// the lights of the pass before it), so only the game's own passes build exactly the shaders it
// will ask for later, the townsfolk's sun shadow included.
export function precompile(game) {
  const r = game.renderer, scene = game.scene, cam = game.camera;
  if (!r || !scene || !cam) return;
  const group = new THREE.Group(); group.name = 'talkPrecompile';
  const person = new Figure(game, { id: 'precompile', look: { extra: ['cane'] }, pose: 'stand' });
  const echo = new Figure(game, { id: 'precompileEcho', look: {}, pose: 'stand' }, { echo: true });
  person.update(0); echo.update(0, { fade: 1 });
  group.add(person.object, echo.object);
  group.position.copy(cam.position); group.position.y -= 1.6;
  scene.add(group);
  group.traverse((o) => { o.frustumCulled = false; });
  const prev = r.getRenderTarget();
  try {
    if (typeof game.render === 'function') { game.render(); game.render(); }
    else {
      // (no game loop to borrow: compile into a target like the scene's, whose colour output
      // differs from the screen's)
      const rt = game.post && game.post._rt ? game.post._rt(4, 4, { depth: true }) : null;
      cam.layers.enableAll(); if (rt) r.setRenderTarget(rt);
      r.compile(group, cam, scene);
      if (rt) rt.dispose();
    }
  } catch (e) { /* only a speed-up */ }
  cam.layers.set(0);             // as a frame leaves it, even if one stopped half way
  r.setRenderTarget(prev);
  group.removeFromParent();
  // The echo's materials are kept, not disposed: three frees a shader program when the last
  // material using it goes, and every echo that ends disposes its own, so without a lasting owner
  // the next echo would build its shaders again (a stall just as it appears).
  KEEP.push(echo.mat, echo.motes.material);
  person.dispose(); echo.mesh.geometry.dispose(); echo.motes.geometry.dispose();
}
const KEEP = [];

// An echo figure's place and facing at time t of its echo: it waits at `pos`, and walks on to
// each point of its path so as to arrive at that point's t (at an easy pace, not before it must).
// Returns { x, z, yaw, speed (m/s) }.
const WALK = 0.95;
export function pathAt(f, t) {
  const pts = [[f.pos[0], f.pos[2], 0], ...(f.path || [])];
  let yaw = f.yaw || 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    const segYaw = len > 0.01 ? Math.atan2(-dx, -dz) : yaw;
    if (t < b[2]) {
      const walkTime = Math.min(Math.max(1e-3, b[2] - a[2]), len / WALK + 0.2), start = b[2] - walkTime;
      if (t < start || len <= 0.01) return { x: a[0], z: a[1], yaw, speed: 0 };
      const k = (t - start) / walkTime;
      return { x: a[0] + dx * k, z: a[1] + dz * k, yaw: segYaw, speed: len / walkTime };
    }
    yaw = segYaw;
  }
  const last = pts[pts.length - 1];
  return { x: last[0], z: last[1], yaw, speed: 0 };
}

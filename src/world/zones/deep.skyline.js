// deep.skyline.js: the drowned city seen from far away.
//
// The districts are streamed and only the cells within DEEP.stream.draw metres are drawn
// (deep.js). Past that the water hides almost everything, but not quite: a theatre forty metres
// tall still blocks the faint light coming down from the surface, and a sign of a thousand bulbs
// still glows through the murk. Without those the city ends where the cells end, in a flat haze
// (the "fog wall"); with them it goes on, vast and dark, in every direction.
//
//   masses  the big shapes of every district (a theatre's block, the big top's cone, the cliffs),
//           a little inside the real buildings, drawn dark and ONLY where they are further than
//           NEAR metres from the eye: nearer, the real cells are drawn and these vanish (each
//           fragment checks its own distance), so they never show inside a building. The haze
//           (post.js waterSil) keeps them darker than the open water above them: silhouettes.
//   glows   the lights of every district (marquees, sign columns, lamp rows, the big top's
//           bunting) as soft points, drawn after the haze with a haze of their own that is
//           lighter than the water's (light scattered forward keeps going), fading in past
//           GLOW_IN metres where the real bulbs and their bloom have gone. Hidden behind what the
//           picture shows there (the depth image), so a sign behind a theatre does not shine
//           through it.
// Both are built once from the plan (deep.layout.js): they exist whether a district is loaded or
// not. One draw call each.
//
// Contract:
//   const sky = new Skyline()            sky.mesh (add to the scene), sky.glowScene (drawn by draw())
//   sky.update(camera, { density })      every frame in the Deep
//   sky.draw(renderer, target, depth, camera)   post.js afterComp
//   SKYLINE.masses / SKYLINE.glows       the lists (tests check them against the plan)
import * as THREE from 'three';
import { DEEP } from './deep.layout.js';
import { cliffLights } from './deep.dress.js';

const NEAR = DEEP.stream.draw - 6;      // nearer than this the real cells are drawn instead
const GLOW_IN = [24, 40];               // glows fade in between these distances

const TAU = Math.PI * 2;
// A box [x0, y0, z0, x1, y1, z1]; a turned box { c: [x, y, z], s: [sx, sy, sz], yaw };
// a cylinder or cone { cyl: [x, y0, z, rBottom, rTop, h] }.
const B = (x0, y0, z0, x1, y1, z1) => ({ box: [x0, y0, z0, x1, y1, z1] });
const O = (x, y, z, sx, sy, sz, yaw) => ({ obox: [x, y, z, sx, sy, sz, yaw] });
const CYL = (x, y0, z, r0, r1, h, seg = 24) => ({ cyl: [x, y0, z, r0, r1, h, seg] });

// The masses, district by district (world metres; the numbers follow the builders' own).
function masses() {
  const out = [], D = DEEP.districts;
  // the opera: the palace front, the stacked boxes, the stage house with its fly tower
  {
    const St = D.opera.street;
    out.push(B(-22, St.floorN, St.z0 + 1, St.x0 - 0.7, St.wallTop - 0.6, St.z1 - 1));
    out.push(B(DEEP.districts.opera.boxesEast.x + 0.3, -37.2, St.z0 + 1, 11.2, St.wallTop - 0.6, St.z1 - 1));
    out.push(B(-11.5, -38.8, -231.4, 11.5, -14.6, -205));
  }
  // the cabaret: the club fronts round the square and the glass dome's drum
  {
    const F = D.cabaret.floor;
    out.push(B(42, F, -199.5, 55.5, F + 13.6, -158.5), B(46, F, -145.5, 55.5, F + 11.6, -127));
    out.push(B(57, F, -213, 139.5, F + 15.6, -200.7), B(57, F, -125.3, 139.5, F + 11.6, -116));
    out.push(CYL(100, F, -165, 12.6, 12.6, 13.8, 20), CYL(100, F + 13.8, -165, 12.4, 3, 6, 20));
  }
  // the variety theatre: its block with the lobby front, the blade sign, the shops round the row
  {
    const F = D.variety.floor;
    out.push(B(-153.4, F, -263.4, -96.6, F + 19.4, -212.7), B(-149.4, F + 19.4, -263.4, -100.6, F + 23, -250));
    out.push(B(-125.5, F + 6.3, -211.5, -124.5, F + 24.8, -210.5));
    out.push(B(-104, F, -301, -44.5, F + 15.4, -290.7), B(-86, F, -255, -44.5, F + 11.4, -244.7), B(-83.5, F, -242.5, -70, F + 12.4, -212.5));
  }
  // the rock stage: the stage house, the speaker stacks, the lighting towers and their truss
  {
    const F = D.rock.floor, SX = 152;
    out.push(B(SX - 21.5, F, -339.5, SX + 21.5, F + 18, -322.6));
    for (const s of [-1, 1]) out.push(B(SX + s * 26 - 1.5, F, -320.3, SX + s * 26 + 1.5, F + 11.8, -312.3), B(SX + s * 26 - 0.08, F + 11.8, -315, SX + s * 26 + 0.08, F + 18, -314.8));
    for (const x of [SX - 19, SX + 19]) for (const z of [-326, -334, -308]) out.push(B(x - 0.18, F, z - 0.18, x + 0.18, F + 17.4, z + 0.18));
    out.push(B(SX - 19, F + 16, -334.4, SX + 19, F + 17.4, -325.6), B(SX - 19, F + 14, -308.5, SX + 19, F + 15.2, -307.5));
  }
  // the big top: the striped wall and the cone of its roof up to the king poles' peak
  {
    const F = D.circus.floor, cx = -170, cz = -336, TR = 44, WH = 7, PEAK = -27;
    out.push(CYL(cx, F, cz, TR - 0.4, TR - 0.4, WH, 28), CYL(cx, F + WH, cz, TR - 0.4, 0.6, PEAK - F - WH - 0.4, 28));
    for (let i = 0; i < 5; i++) out.push(O(-128 - i * 9, F + 1.8, -312 - (i % 2) * 4, 5.6, 3.4, 2.4, 0.2 * (i - 2)));
  }
  // the Crossing: the giant singers on their plinths, the proscenia at the avenues' mouths
  {
    const F = D.crossing.floor, { x: cx, z: cz, r } = D.crossing.centre;
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.5, x = cx + Math.cos(a) * (r + 1.5), z = cz + Math.sin(a) * (r + 1.5); out.push(B(x - 1.6, F - 1.5, z - 1.6, x + 1.6, F + 1.2, z + 1.6), B(x - 0.9, F + 1.2, z - 0.9, x + 0.9, F + 8.4, z + 0.9)); }
    for (const [x, z, yaw] of [[0, -240, 0], [-28, -275, Math.PI / 2], [0, -302, 0], [20, -296, 0.8], [-20, -296, -0.8]]) {
      for (const s of [-1, 1]) out.push(O(x + Math.cos(yaw) * s * 8, F + 5, z - Math.sin(yaw) * s * 8, 1.4, 10, 1.4, yaw));
      out.push(O(x, F + 10.6, z, 17.6, 1.1, 1.6, yaw));
    }
  }
  // the marionette quarter: the great puppet theatre and the blind walls along the steps
  {
    const F = D.marionette.floor;
    out.push(B(-7.4, F, 55.6, 7.4, F + 11.4, 65), B(-4.4, -38, -98, -3.6, -27, -2), B(3.6, -38, -98, 4.4, -27, -2));
  }
  // the backdrop cliffs: three ranks of painted flats as tall as cliffs, along the whole north
  // edge (one slab per stretch, its height varying: from afar the flats' gaps close up)
  {
    const F = D.cliffs.floor;
    for (let rank = 0; rank < 3; rank++) {
      const z = -417 + rank * 12;
      for (let x = -290; x < 290; x += 24) {
        if (rank < 2 && Math.abs(x + 12) < 20) continue;            // the way to the first stage
        const h = 44 + 12 * (0.5 + 0.5 * Math.sin(x * 0.071 + rank * 2.1)) - rank * 6;
        out.push(B(x + 2, F - 2, z - 0.1, x + 21, F - 2 + h, z + 0.1));
      }
    }
  }
  return out;
}

// The glows: [x, y, z, radius of the halo (m), colour, strength]. Rows of bulbs are a few points.
function glows() {
  const out = [], D = DEEP.districts, warm = 0xffb066, pale = 0xffd8a8, red = 0xff5a3c;
  const row = (x0, y0, z0, x1, y1, z1, n, r, col, k) => { for (let i = 0; i < n; i++) { const t = n === 1 ? 0.5 : i / (n - 1); out.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t, r, col, k]); } };
  // opera: the stage's footlights and lamps, the sconces on the boxes, the street lamps
  { const Sg = D.opera.stage; row(-7, Sg.floor + 0.3, -204.4, 7, Sg.floor + 0.3, -204.4, 5, 1.2, warm, 1); row(-5, Sg.floor + 7, -210, 5, Sg.floor + 7, -210, 3, 2, pale, 1.4);
    for (const z of [-196, -170, -150, -128]) out.push([8.9, -29.4, z, 1.4, pale, 0.9]);
    for (const z of [-182, -160, -134]) out.push([-7.2, -39.6 + 4.6, z, 1.6, pale, 1]); }
  // cabaret: the dome lit from inside, the signs, the bulb arch at the way in, the lamps
  { const F = D.cabaret.floor; out.push([86.9, F + 16, -165, 2.2, 0xff44b8, 1.2]);
    row(57.3, F + 4.4, -182.5, 57.3, F + 4.4, -177.5, 3, 1.4, warm, 1.2); row(57.3, F + 4.4, -138, 57.3, F + 4.4, -134, 2, 1.4, warm, 1.2);
    row(77, F + 4.4, -199, 83, F + 4.4, -199, 3, 1.4, warm, 1.2); row(115, F + 4.4, -127, 121, F + 4.4, -127, 3, 1.4, warm, 1.2);
    for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI; out.push([76, F + 0.5 + Math.sin(a) * 6.5, -150 + Math.cos(a) * 6.5, 1.1, warm, 1]); }
    for (const [x, z] of [[64, -146], [64, -170], [82, -131], [78, -196]]) out.push([x, F + 4.8, z, 1.8, warm, 1.2]); }
  // variety: the blade sign's column of bulbs, the canopy, the shop signs, the lamps
  { const F = D.variety.floor; row(-125, F + 7.5, -210.9, -125, F + 24, -210.9, 9, 1.4, 0xfff0c8, 1.4);
    row(-134, F + 5.6, -205, -116, F + 5.6, -205, 6, 1.4, warm, 1.2);
    for (const [x, z] of [[-70, -287.6], [-52, -287.6], [-97.4, -228], [-84.6, -222]]) out.push([x, F + 4, z, 1.3, warm, 1]);
    for (const [x, z] of [[-91, -236], [-91, -220], [-60, -262], [-60, -280], [-142, -204], [-108, -204]]) out.push([x, F + 4.75, z, 1.6, pale, 1]); }
  // rock: the par cans on the truss, the stage's red lamps, the lamps round the field
  { const F = D.rock.floor, SX = 152; row(SX - 18, F + 15.05, -326, SX + 18, F + 15.05, -326, 7, 1.6, 0xffd0a0, 1.2); row(SX - 18, F + 13.05, -308, SX + 18, F + 13.05, -308, 7, 1.6, 0xffd0a0, 1.2);
    row(SX - 12, F + 9.5, -329, SX + 12, F + 9.5, -329, 4, 2.6, red, 1.2);
    for (const x of [SX - 60, SX + 60]) for (const z of [-340, -310]) out.push([x, F + 4.75, z, 1.6, 0xff9a7a, 1]); }
  // big top: the bunting of bulbs round the eaves, the lamps along the way in
  { const F = D.circus.floor; for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; out.push([-170 + Math.sin(a) * 43.6, F + 6.4, -336 + Math.cos(a) * 43.6, 1.3, warm, 1]); }
    for (let x = -135; x > -226; x -= 14) out.push([x, F + 4.75, -300, 1.6, 0xffa070, 1]); }
  // Crossing: the eight lamps round the rim, the lamp over the pit
  { const F = D.crossing.floor, { x: cx, z: cz, r } = D.crossing.centre; for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.39; out.push([cx + Math.cos(a) * (r - 1.5), F + 4.75, cz + Math.sin(a) * (r - 1.5), 1.6, pale, 1]); }
    out.push([cx, F + 4.6, cz, 2.4, pale, 1.2]); }
  // marionettes: the lamps of the square and the theatre's stage lamps
  { const F = D.marionette.floor; for (const [x, z] of [[-10, 4], [10, 4], [-10, 36], [10, 36]]) out.push([x, F + 4.75, z, 1.5, pale, 1]); row(-3.6, F + 8.4, 59, 3.6, F + 8.4, 59, 2, 2, 0xffd29a, 1.2); }
  // the cliffs: the first stage's lamp at their foot
  { const F = D.cliffs.floor; out.push([0, F + 1.4 + 7, -402, 3, 0xffd7a0, 1.6]);
    for (const [x, y, z] of cliffLights()) row(x, y, z, x + 14, y, z, 4, 1.4, 0xffd8a8, 1); }
  return out;
}

export const SKYLINE = { masses: masses(), glows: glows(), near: NEAR, glowIn: GLOW_IN };

// ---------------------------------------------------------------- drawing

function massGeometry(list) {
  const parts = [];
  for (const m of list) {
    let g;
    if (m.box) { const [x0, y0, z0, x1, y1, z1] = m.box; g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); }
    else if (m.obox) { const [x, y, z, sx, sy, sz, yaw] = m.obox; g = new THREE.BoxGeometry(sx, sy, sz).rotateY(yaw).translate(x, y, z); }
    else { const [x, y0, z, r0, r1, h, seg] = m.cyl; g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, false).translate(x, y0 + h / 2, z); }
    g = g.index ? g.toNonIndexed() : g;
    parts.push(g.attributes.position.array);
  }
  let n = 0; for (const p of parts) n += p.length;
  const pos = new Float32Array(n); let o = 0; for (const p of parts) { pos.set(p, o); o += p.length; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.computeVertexNormals(); geo.computeBoundingSphere();
  return geo;
}

const massVertex = /* glsl */ `
varying vec3 vWorld; varying float vUp;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vUp = normal.y; gl_Position = projectionMatrix * viewMatrix * w; }`;
const massFragment = /* glsl */ `
uniform float uNear; uniform vec3 uColor;
varying vec3 vWorld; varying float vUp;
void main() {
  if (distance(vWorld, cameraPosition) < uNear) discard;
  // (tops catch a trace of the light from above: the shapes keep a little form)
  gl_FragColor = vec4(uColor * (1.0 + 1.5 * max(vUp, 0.0)), 1.0);
}`;

const glowVertex = /* glsl */ `
uniform float uPx, uDensity, uIn0, uIn1;
uniform highp sampler2D tDepth;
attribute vec3 aColor; attribute float aSize;
varying vec3 vCol;
void main() {
  vec4 clip = projectionMatrix * viewMatrix * vec4(position, 1.0);
  vec3 ndc = clip.xyz / max(clip.w, 1e-5);
  vec2 uv = ndc.xy * 0.5 + 0.5;
  float dist = distance(position, cameraPosition);
  bool hidden = clip.w <= 0.05 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0
    || ndc.z * 0.5 + 0.5 > textureLod(tDepth, uv, 0.0).x + 1e-6;
  // light scattered forward keeps going further than an image does: a lighter haze of its own
  vCol = aColor * exp(-dist * uDensity) * smoothstep(uIn0, uIn1, dist);
  float px = aSize * uPx / max(dist, 1.0);
  bool dark = hidden || max(vCol.r, max(vCol.g, vCol.b)) < 1e-5;
  gl_PointSize = dark ? 0.0 : clamp(px, 2.0, 96.0);
  gl_Position = dark ? vec4(2.0, 2.0, 2.0, 1.0) : clip;
}`;
const glowFragment = /* glsl */ `
varying vec3 vCol;
void main() {
  vec2 d = gl_PointCoord * 2.0 - 1.0; float r2 = dot(d, d);
  if (r2 > 1.0) discard;
  gl_FragColor = vec4(vCol * (exp(-r2 * 7.0) + 0.25 * exp(-r2 * 2.0)), 1.0);
}`;

export class Skyline {
  constructor() {
    this.uniforms = { uNear: { value: NEAR }, uColor: { value: new THREE.Color(0.0012, 0.0024, 0.0028) } };
    const mat = new THREE.ShaderMaterial({ vertexShader: massVertex, fragmentShader: massFragment, uniforms: this.uniforms });
    mat.name = 'skyline'; mat.userData.rt = false;   // (not part of the ray-traced picture)
    this.mesh = new THREE.Mesh(massGeometry(SKYLINE.masses), mat);
    this.mesh.name = 'deep:skyline'; this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
    // the glows
    const G = SKYLINE.glows, pos = new Float32Array(G.length * 3), col = new Float32Array(G.length * 3), size = new Float32Array(G.length), c = new THREE.Color();
    G.forEach((g, i) => { pos.set([g[0], g[1], g[2]], i * 3); c.set(g[4]).multiplyScalar(g[5]); col.set([c.r, c.g, c.b], i * 3); size[i] = g[3]; });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3)); geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    this.glowUniforms = { uPx: { value: 500 }, uDensity: { value: 0.04 }, uIn0: { value: GLOW_IN[0] }, uIn1: { value: GLOW_IN[1] }, tDepth: { value: null } };
    const gm = new THREE.ShaderMaterial({ vertexShader: glowVertex, fragmentShader: glowFragment, uniforms: this.glowUniforms,
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
    this.glows = new THREE.Points(geo, gm); this.glows.frustumCulled = false; this.glows.name = 'deep:glows';
    this.glowScene = new THREE.Scene(); this.glowScene.add(this.glows);
    this.on = false;
  }

  // density: the water's haze per metre (the glows use a share of it)
  update(camera, { density = 0.09, height = 720, glow = 0.45 } = {}) {
    this.glowUniforms.uPx.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    this.glowUniforms.uDensity.value = density * glow;
  }

  draw(renderer, target, depthTexture, camera) {
    if (!this.on) return;
    this.glowUniforms.tDepth.value = depthTexture;
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.render(this.glowScene, camera);
    renderer.autoClear = ac;
  }
}

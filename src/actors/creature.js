// The hunt in the game: the scare director, the Understudy's figure, and the kill (design:
// docs/creatures.md, rules: src/game/hunt.js, numbers: TUNING.hunt). An attack sends the Understudy
// or one of the hunting anomalies (src/actors/anomalies.js), as the director picks; the kill is the
// same for all of them.
//
//   new Hunt(game)
//   hunt.update(dt)      after the player and the dive (it reads where you are and moves the camera
//                        while it has you)
//   hunt.force('attack' | 'glimpse' | 'buildup', kind)   tests and the console (kind: who attacks)
//   hunt.killing         the kill is playing
//   events: game.events 'hunt' { type: 'cue', cue } | { type: 'attack', kind } | { type: 'glimpse' } |
//           { type: 'seize', kind } | { type: 'kill', kind } | { type: 'escape', why } | { type: 'state', to } |
//           { type: 'tell', kind } | { type: 'anomaly', kind, to } (an anomaly's warning, its states)
//
// Where it hunts: zones whose name starts with 'deep.' (the drowned city). Until the Deep is
// built, ?hunt=1 in the address lets it hunt in any water (tried in the Great Hall's pool).
// Spooky 'off' keeps it away everywhere. Death is shown by motion, sound and darkness only.
import * as THREE from 'three';
import { ScareDirector, UnderstudyBrain, huntLevel, edgeSpots } from '../game/hunt.js';
import { Anomalies } from './anomalies.js';
import { buildBody, assemble, REF } from './human.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { floorAt } from '../engine/water/bodies.js';
import { patchStandard, withLampKnee } from '../engine/materials.js';
import { TUNING } from '../tuning.js';
import { clamp, smoothstep } from '../util.js';

// ---- the mask (docs/creatures.md): a calm porcelain face, a little too big, with narrow slanted
// eye slits, no nose, and a thin closed smile that is too wide; a crack runs from the brow down
// through its left eye, mended with a line of worn gilt. It faces +z (turned to you by _pose).
// The smile can open (setSmile): in the lunge it splits, far wider than a mouth goes.
const MW = 0.13, MH = 0.19;   // half its width and height, metres
const gauss = (x, y, cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2) - (((y - cy) / sy) ** 2));
function maskZ(x, y) {
  const u = x / MW, v = y / MH, r2 = Math.min(1, u * u + v * v);
  let z = 0.085 * (1 - r2) ** 0.6 - 0.015 * r2 * r2;
  z += 0.012 * Math.exp(-(((y - 0.045) / 0.02) ** 2)) * Math.exp(-((x / 0.1) ** 4));   // the brow
  for (const sx of [-1, 1]) {
    z -= 0.018 * gauss(x, y, sx * 0.048, 0.02, 0.032, 0.022);                             // the eye sockets
    z += 0.008 * gauss(x, y, sx * 0.062, -0.035, 0.03, 0.025);                            // cheekbones
  }
  z += 0.004 * gauss(x, y, 0, -0.005, 0.012, 0.05);                                        // no nose: a ridge
  z -= 0.004 * gauss(x, y, 0, -0.095, 0.09, 0.012) - 0.006 * gauss(x, y, 0, -0.15, 0.04, 0.025);
  return z;
}
const CRACK = [[0.03, 0.17], [0.04, 0.115], [0.036, 0.077], [0.051, 0.045], [0.046, 0.02], [0.059, -0.012], [0.052, -0.05], [0.067, -0.086], [0.06, -0.125]];
const CRACK2 = [[0.036, 0.077], [0.022, 0.066], [0.012, 0.07]];
function distToLine(x, y, pts) {
  let d = 1;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1], dx = bx - ax, dy = by - ay;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
    d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return d;
}
// a flat strip lying on the face along a line of points, half-width w(i), lifted off it by lift
function ribbon(pts, w, lift) {
  const pos = [];
  const side = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, ww = typeof w === 'function' ? w(i) : w;
    return [-dy / l * ww, dx / l * ww];
  });
  const P = (p, s, k) => [p[0] + s[0] * k, p[1] + s[1] * k, maskZ(p[0] + s[0] * k, p[1] + s[1] * k) + lift];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a0 = P(pts[i], side[i], -1), a1 = P(pts[i], side[i], 1), b0 = P(pts[i + 1], side[i + 1], -1), b1 = P(pts[i + 1], side[i + 1], 1);
    pos.push(...a0, ...b0, ...a1, ...a1, ...b0, ...b1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}
function buildMask(porcelain, gilt, black) {
  const mask = new THREE.Group(); mask.name = 'understudyMask';
  // the face: rings out from its middle, narrowing to the chin
  const RINGS = 22, SEG = 56, pos = [], col = [], idx = [];
  for (let r = 0; r <= RINGS; r++) for (let a = 0; a < SEG; a++) {
    const rr = r / RINGS, th = (a / SEG) * Math.PI * 2, s = Math.sin(th);
    const x = MW * rr * Math.cos(th) * (1 - 0.2 * Math.max(0, -s)), y = MH * rr * s;
    pos.push(x, y, r === RINGS ? maskZ(x, y) - 0.02 : maskZ(x, y));
    let c = 0.93 + 0.07 * clamp(y / MH + 0.5, 0, 1);                    // greyer toward the chin
    for (const sx of [-1, 1]) {
      c *= 1 - 0.55 * gauss(x, y, sx * 0.048, 0.02, 0.045, 0.032);       // shadowed sockets
      c *= 1 - 0.3 * Math.exp(-(((x - sx * 0.05) / 0.006) ** 2)) * clamp((0.0 - y) / 0.02, 0, 1) * clamp((y + 0.1) / 0.03, 0, 1);   // stains run down from the eyes
    }
    c *= 1 - 0.5 * Math.exp(-((Math.min(distToLine(x, y, CRACK), distToLine(x, y, CRACK2)) / 0.007) ** 2));   // grime in the crack
    col.push(c, c * 0.98, c * 0.93);
  }
  for (let a = 0; a < SEG; a++) idx.push(0, a + SEG, (a + 1) % SEG + SEG);
  for (let r = 1; r < RINGS; r++) for (let a = 0; a < SEG; a++) {
    const i0 = r * SEG + a, i1 = r * SEG + (a + 1) % SEG, j0 = i0 + SEG, j1 = i1 + SEG;
    idx.push(i0, j0, i1, j0, j1, i1);
  }
  const face = new THREE.BufferGeometry();
  face.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); face.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  face.setIndex(idx); face.computeVertexNormals();
  mask.add(new THREE.Mesh(face, porcelain));
  // the eye slits, slanting up toward the temples, and the crack itself: black, nothing behind them
  const slits = [-1, 1].map((sx) => {
    const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10 - 0.5; pts.push([sx * 0.048 + t * 0.064, 0.018 + sx * t * 0.024 + Math.abs(t) * 0.01 * (t * sx > 0 ? 1 : -0.3)]); }
    return ribbon(pts, (i) => 0.0065 * Math.sin(Math.PI * i / 10) + 0.0003, 0.0015);
  });
  mask.add(new THREE.Mesh(mergeGeometries([...slits, ribbon(CRACK, 0.0009, 0.002), ribbon(CRACK2, 0.0007, 0.002)]), black));
  mask.add(new THREE.Mesh(mergeGeometries([ribbon(CRACK, 0.0026, 0.0012), ribbon(CRACK2, 0.0018, 0.0012)]), gilt));
  // the smile: a closed line nearly from ear to ear, turned up at the ends
  const N = 24, smile = new THREE.BufferGeometry();
  smile.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 2 * 3), 3));
  const si = []; for (let i = 0; i < N; i++) { const a = i * 2; si.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  smile.setIndex(si);
  const sm = new THREE.Mesh(smile, black); mask.add(sm);
  mask.setSmile = (open) => {
    const P = smile.attributes.position;
    for (let i = 0; i <= N; i++) {
      const t = i / N * 2 - 1, x = t * 0.105, yc = -0.095 + 0.03 * t * t, h = 0.0012 + open * 0.03 * (1 - t * t) ** 2.5;
      const yt = yc + h * 0.3, yb = yc - h * 1.7;
      P.setXYZ(i * 2, x, yt, maskZ(x, yt) + 0.0025 + open * 0.004); P.setXYZ(i * 2 + 1, x, yb, maskZ(x, yb) + 0.0025 + open * 0.004);
    }
    P.needsUpdate = true; mask.smileOpen = open;
  };
  mask.setSmile(0);
  return mask;
}

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _ray = new THREE.Ray();
const P = (o) => ({ x: o.x, y: o.y, z: o.z });
// geometries (position, normal, color) glued into one
const cat = (list) => {
  const parts = list.map((g) => (g.index ? g.toNonIndexed() : g)), out = new THREE.BufferGeometry();
  for (const [k, n] of [['position', 3], ['normal', 3], ['color', 3]]) {
    const a = new Float32Array(parts.reduce((t, g) => t + g.attributes[k].count * n, 0)); let o = 0;
    for (const g of parts) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
    out.setAttribute(k, new THREE.BufferAttribute(a, n));
  }
  return out;
};

export class Hunt {
  constructor(game) {
    this.game = game;
    this.T = TUNING.hunt;
    this.director = new ScareDirector({ seed: 1912 });
    this.brain = new UnderstudyBrain({ seed: 1913 });
    let anywhere = false;
    try { anywhere = new URLSearchParams(location.search).has('hunt'); } catch (e) { /* not in a browser */ }
    this.anywhere = anywhere;
    this.kill = null;              // the kill playing: { phase, t }
    this.grace = 0;                // seconds after waking during which nothing comes
    this.body = null;              // the water it swims in
    this._flick = 0;
    this._figure();
    this._overlay();
    this.anomalies = new Anomalies(game, this);
  }

  get level() { return huntLevel(this.game.settings && this.game.settings.spooky); }
  get killing() { return !!this.kill; }
  hunts(zone) { return this.anywhere || (typeof zone === 'string' && zone.startsWith('deep.')); }

  // ---- every frame ---------------------------------------------------------------------------
  update(dt) {
    if (!this._compiled) this._precompile();
    const g = this.game, p = g.player, L = this.level, dive = g.dive;
    if (this.kill) { this._killStep(dt); return; }
    this.grace = Math.max(0, this.grace - dt);
    const zn = g.world && g.world.current ? g.world.current.name : null;
    const playing = (g.started || g.test) && p && p.controlling && !p.pin && !(dive && dive.busy);
    const eye = g.camera.position;
    const q = playing && g.water ? g.water.query(eye.x, eye.y, eye.z) : null;
    const active = !!(L && playing && p.underwater && q && this.hunts(zn) && this.grace <= 0);
    if (q && g.water.byId) this.body = g.water.byId.get(q.id) || this.body;
    const safe = !!(dive && dive.rules.source === 'station');
    for (const e of this.director.update(dt, { level: L, active, depth: q ? q.depth : 0, safe })) this._directed(e);
    // the creature
    const b = this.brain;
    b.setLevel(L);
    if (b.present) {
      for (const e of b.update(dt, this._senses(safe))) this._brained(e);
    }
    // the anomaly hunting now: it sees a little wider than the view (an arm at the edge counts)
    const an = this.anomalies;
    if (an.brain) { const s = this._senses(safe); s.fov += 0.12; an.update(dt, s); }
    const near = an.present && an.brain.dangerous && an.brain.inView;
    if (dive) dive.rules.panic = Math.max(dive.rules.panic, this.director.panic, (b.present && b.lit) || near ? this.T.panic.lit : 1);
    this._flicker(dt);
    this._pose(dt);
  }

  // Tests and the console: start something now (in the water, with a level that is not off).
  force(what, kind = null) {
    if (what === 'attack' || what === 'buildup') { for (const e of this.director.force(what, kind)) this._directed(e); }
    else if (what === 'glimpse') this._appear('glimpse');
    return this.director.state;
  }

  // ---- what the director asks for -------------------------------------------------------------
  _directed(e) {
    const g = this.game, a = g.audio;
    if (e.type === 'cue') {
      if (e.cue === 'whisper' && a) a.play('whisper');
      if (e.cue === 'flicker') this._flick = 0.12;
      g.events.emit('hunt', { type: 'cue', cue: e.cue });
    } else if (e.type === 'attack') {
      // one of the anomalies, if it can come here (the risen needs an audience); else the Understudy
      const kind = e.kind && e.kind !== 'understudy' && this.anomalies.begin(e.kind) ? e.kind : 'understudy';
      if (kind === 'understudy') this._appear('attack');
      g.events.emit('hunt', { type: 'attack', kind });
    }
    else if (e.type === 'falseAlarm' && e.kind === 'glimpse') { this._appear('glimpse'); g.events.emit('hunt', { type: 'glimpse' }); }
    else if (e.type === 'abort') { this.brain.vanish(); this.anomalies.vanish('abort'); }
    else if (e.type === 'state') g.events.emit('hunt', { type: 'state', to: e.to });
  }

  // It shows itself at the edge of your lamp, in open water and in sight.
  _appear(mode) {
    const g = this.game, eye = P(g.camera.position), look = P(g.camera.getWorldDirection(_v));
    const spots = edgeSpots(eye, look, this.brain.rnd);
    let at = null;
    for (const s of spots) { const c = this._swim(s, s); if (Math.hypot(c.x - s.x, c.y - s.y, c.z - s.z) < 0.5 && this._clear(eye, c)) { at = c; break; } }
    at = at || this._swim(spots[0], spots[0]);
    this.brain.begin(mode, at);
  }

  _brained(e) {
    const g = this.game, a = g.audio;
    if (e.type === 'stinger' && a) a.play('stinger');
    else if (e.type === 'flicker') this._flick = 0.1;
    else if (e.type === 'seize') this._startKill();
    else if (e.type === 'gone') {
      if (this.brain.mode === 'attack' && this.director.state === 'attack') { this.director.end('escape'); g.events.emit('hunt', { type: 'escape', why: e.why }); }
    } else if (e.type === 'state') {
      if (e.to === 'stalk' && a) a.play('joints', { pos: this.root.position });
    }
  }

  // ---- what it senses ------------------------------------------------------------------------
  _senses(safe) {
    const g = this.game, cam = g.camera, fl = g.player && g.player.flashlight;
    const eye = P(cam.position), look = P(cam.getWorldDirection(_v));
    const on = !!(fl && fl.on && fl.level > 0.5 && this._flick <= 0);
    const s = this._s || (this._s = { clear: (a, b) => this._clear(a, b), swim: (a, b) => this._swim(a, b) });
    s.eye = eye; s.look = look; s.lamp = { on, x: eye.x, y: eye.y, z: eye.z, dir: look };
    s.fov = THREE.MathUtils.degToRad(cam.fov) * 0.5 * Math.max(1, cam.aspect * 0.8);
    s.safe = safe ? { x: eye.x, y: eye.y, z: eye.z, r: TUNING.dive.stationReach } : null;
    return s;
  }

  // Nothing solid between two points (the world's collision meshes).
  _clear(a, b) {
    const cols = this.game.world && this.game.world.colliders; if (!cols) return true;
    _v.set(b.x - a.x, b.y - a.y, b.z - a.z); const d = _v.length() - 0.05;
    if (d <= 0) return true;
    _ray.origin.set(a.x, a.y, a.z); _ray.direction.copy(_v).normalize();
    for (const bvh of cols) { const hit = bvh.raycastFirst(_ray, THREE.DoubleSide, 0, d); if (hit && hit.distance < d) return false; }
    return true;
  }

  // Where it gets to: it stays inside its water, under the surface and above the floor.
  _swim(from, to) {
    const b = this.body; if (!b) return { x: to.x, y: to.y, z: to.z };
    const r = this.T.creature.bodyRadius;
    const x = clamp(to.x, b.x0 + r, b.x1 - r), z = clamp(to.z, b.z0 + r, b.z1 - r);
    const lo = floorAt(b, x, z) + 0.3, hi = b.level - 0.25;
    return { x, y: clamp(to.y, Math.min(lo, hi), hi), z };
  }

  // The cue 'flicker' and the tableau's stutter: the lamp drops out for a moment.
  _flicker(dt) {
    const fl = this.game.player && this.game.player.flashlight;
    if (this._flick > 0) { this._flick -= dt; if (fl && fl.on) { fl.level = 0.05; fl.light.intensity = 0; } }
  }

  // ---- the kill: seized, yanked to the mask, shaken, darkness tears across, black, the station --
  // by: the Anomalies when one of them has you; null: the Understudy
  _startKill(by = null) {
    const g = this.game, p = g.player;
    if (this.kill) return;
    if (g.play && g.play.carried) g.play.drop();
    this.kill = { phase: 'seize', t: 0, from: g.camera.quaternion.clone(), by, kind: by ? by.kind : 'understudy' };
    this._pin = this._pin || { update: () => {} };
    if (p) p.pin = this._pin;
    if (g.dive) g.dive.holdBy = 'hunt';
    if (g.audio) g.audio.play('stinger');
    g.events.emit('hunt', { type: 'seize', kind: this.kill.kind });
  }

  _killStep(dt) {
    const g = this.game, K = this.T.kill, k = this.kill, cam = g.camera, dive = g.dive;
    k.t += dt;
    if (k.phase === 'seize' || k.phase === 'shake') {
      // the mask (or the face of whatever has you), right in front of you; the view is dragged to it and shaken
      if (k.by) k.by.hold(cam, _v);
      else {
        cam.getWorldDirection(_w);
        this.root.position.copy(cam.position).addScaledVector(_w, 0.75); this.root.position.y -= this.T.creature.height * 0.3 * this.root.scale.y;
        this.mask.getWorldPosition(_v);
      }
      _m.lookAt(cam.position, _v, cam.up); _q.setFromRotationMatrix(_m);
      cam.quaternion.slerpQuaternions(k.from, _q, smoothstep(0, K.seize, k.phase === 'seize' ? k.t : K.seize));
      if (k.phase === 'shake') {
        const a = K.shakeAmount * (1 - 0.4 * k.t / K.shake), r = this.brain.rnd;
        _q.setFromEuler(new THREE.Euler((r() - 0.5) * 2 * a, (r() - 0.5) * 2 * a, (r() - 0.5) * 2 * a * 1.5));
        cam.quaternion.multiply(_q);
        this._tear(smoothstep(K.shake * 0.25, K.shake, k.t));
      }
      cam.updateMatrixWorld();
      if (!k.by) this._pose(dt, true);
      if (k.phase === 'seize' && k.t >= K.seize) { k.phase = 'shake'; k.t = 0; if (g.audio) g.audio.play('scream'); }
      else if (k.phase === 'shake' && k.t >= K.shake) {
        k.phase = 'black'; k.t = 0; this._tear(0);
        if (dive) dive.dark(1);
        if (k.by) k.by.vanish('kill');
        else { this.brain.why = 'kill'; this.brain.vanish(); this.top.visible = false; }
        this.director.end('kill');
        g.events.emit('hunt', { type: 'kill', kind: k.kind });
      }
    } else if (k.phase === 'black') {
      if (dive) dive.dark(1);
      if (k.t >= K.black) {
        const p = g.player; if (p && p.pin === this._pin) p.pin = null;
        if (dive) dive.respawn();
        k.phase = 'wake'; k.t = 0;
      }
    } else if (k.phase === 'wake') {
      if (dive) dive.dark(1 - smoothstep(0, K.wake, k.t));
      if (k.t >= K.wake) {
        if (dive) { dive.dark(0); dive.holdBy = null; }
        this.kill = null; this.grace = K.grace;
      }
    }
  }

  // Darkness tearing across the picture: a jagged black edge sweeping over it, k = 0..1.
  _tear(k) {
    const el = this.tearEl; if (!el) return;
    if (k <= 0) { el.style.visibility = 'hidden'; return; }
    const pts = [], n = 9, x = k * 130 - 15;
    for (let i = 0; i <= n; i++) { const y = (i / n) * 100; pts.push(`${(x + (i % 2 ? 9 : -7) + Math.sin(i * 7.3 + k * 20) * 6).toFixed(1)}% ${y.toFixed(1)}%`); }
    el.style.clipPath = `polygon(0% 0%, ${pts.join(', ')}, 0% 100%)`;
    el.style.visibility = 'visible';
  }

  // Its own shaders (the body, mask and rags squeeze the helmet lamp's near field, see
  // withLampKnee) are built while loading, as the Attendant's are: building them as it first
  // lunges would freeze the game at exactly that moment.
  _precompile() {
    this._compiled = true;
    const g = this.game, r = g.renderer;
    if (!r || !g.camera || !g.scene || !this.top) return;
    const was = this.top.visible, prev = r.getRenderTarget(), rt = g.post && g.post._rt ? g.post._rt(4, 4, { depth: true }) : null;
    this.top.visible = true;
    try { if (rt) r.setRenderTarget(rt); r.compile(this.top, g.camera, g.scene); } catch (e) { /* only a speed-up */ }
    this.top.visible = was;
    r.setRenderTarget(prev);
    if (rt) rt.dispose();
  }

  // ---- the figure ----------------------------------------------------------------------------
  // A performer far too tall and thin, in a stage robe of oxblood velvet rotted to tatters that
  // trail below where its feet should be; arms too long, a neck too long; a pale porcelain mask
  // that stays level and turned to you, and glows faintly in the dark. Built with the people's
  // kit (src/actors/human.js), in its own materials (_precompile). It moves like
  // stop-motion: its limbs hold still, then are somewhere else (_pose).
  _figure() {
    const g = this.game, H = this.T.creature.height;
    // (wear 0: the silt and water lines the Deep lays on every still surface by where it is,
    // src/engine/materials.js WEAR, would paint a thing that swims about a sandy cream)
    const std = (o) => { const m = withLampKnee(patchStandard(new THREE.MeshStandardMaterial(o))); m.userData.wear = 0; return m; };
    // (pale, a little under white: a mask at arm's length in the lamp must not burn out; the
    // vertex colours darken the eye sockets and the grime in the crack)
    const porcelain = std({ color: 0xb4ada0, vertexColors: true, roughness: 0.32, emissive: 0x2e2e29, emissiveIntensity: 0.6 });
    const gilt = std({ color: 0x9a7128, metalness: 1, roughness: 0.38 });
    const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
    const top = (this.top = new THREE.Group()); top.name = 'understudy'; top.visible = false;
    const root = (this.root = new THREE.Group()); top.add(root);
    const velvet = [0.0065, 0.0014, 0.0017];                   // oxblood gone black
    const body = buildBody({ wear: 'robe', top: velvet, bottom: velvet, hair: null, hat: 'scarf', hatColor: [0.012, 0.002, 0.003], build: 'slight', thin: true, height: 2.1, extra: ['gloves'] }, 1913, { detail: 0.8, drowned: true, props: false });
    const B = (this.B = body.bones), S = (this.S = body.S);
    // what the people's kit does not have, skinned into the same body (one draw): long gloved
    // fingers, as long as a hand, a little curled; and a collar of tarnished gold braid
    {
      const root0 = B.root; root0.updateMatrixWorld(true);
      const at = (b) => b.getWorldPosition(new THREE.Vector3()).divideScalar(S);
      const parts = [], glove = [0.42, 0.40, 0.36], braid = [0.2, 0.13, 0.04];
      for (const [hand, side] of [[B.handR, 1], [B.handL, -1]]) {
        const h = at(hand), bi = body.list.indexOf(hand);
        for (let f = 0; f < 5; f++) {
          const thumb = f === 4, len = thumb ? 0.11 : 0.2 - Math.abs(f - 1.5) * 0.02;
          const geo = new THREE.CylinderGeometry(0.0035, 0.0075, len, 5, 6).translate(0, -len / 2, 0);
          const P = geo.attributes.position;
          for (let i = 0; i < P.count; i++) {       // curled toward the palm, more at the tip
            const t = -P.getY(i) / len; P.setX(i, P.getX(i) - side * 0.05 * t * t);
          }
          if (thumb) geo.rotateZ(side * 0.5).rotateX(-0.25);
          geo.translate(h.x - side * (thumb ? 0.025 : 0.004), h.y - (thumb ? 0.04 : 0.08), h.z + (thumb ? -0.03 : (f - 1.5) * 0.017));
          parts.push({ geo, color: glove, weights: () => [[bi, 1]] });
        }
      }
      const c = at(B.head), ci = body.list.indexOf(B.chest);
      parts.push({ geo: new THREE.TorusGeometry(0.058, 0.014, 6, 18).rotateX(Math.PI / 2).translate(c.x, c.y - 0.015, c.z), color: braid, weights: () => [[ci, 1]] });
      // no legs and no skirt: everything of the body below the waist folds up into it (the strips
      // hang there instead), and the cord at the waist goes the colour of the robe
      const G0 = body.geo, P = G0.attributes.position, SI = G0.attributes.skinIndex, K = G0.attributes.color;
      const low = new Set([B.hips, B.thighR, B.shinR, B.footR, B.thighL, B.shinL, B.footL].map((b) => body.list.indexOf(b)));
      const hands = new Set([B.handR, B.handL].map((b) => body.list.indexOf(b)));
      for (let i = 0; i < P.count; i++) {
        const y = P.getY(i) / S;
        if (y < 0.93 && low.has(SI.getX(i))) { P.setXYZ(i, P.getX(i) * 0.6, 0.93 * S, P.getZ(i) * 0.6); K.setXYZ(i, velvet[0], velvet[1], velvet[2]); }
        if (hands.has(SI.getX(i))) K.setXYZ(i, glove[0], glove[1], glove[2]);   // white stage gloves
        if (y > 1.36 && y < 1.53 && Math.abs(P.getX(i) / S) < 0.09) K.setXYZ(i, velvet[0], velvet[1], velvet[2]);   // the neck in black, so the face hangs alone
        if (y > 0.95 && y < 1.07 && Math.abs(P.getX(i) / S) < 0.26 && K.getX(i) > 0.08) K.setXYZ(i, velvet[0], velvet[1], velvet[2]);
      }
      const extra = assemble(parts, S);
      const t0 = body.geo.attributes.hsTint; extra.attributes.hsTint.array.fill(t0 ? t0.array[0] : 0);
      body.geo = mergeGeometries([body.geo, extra]);
    }
    const k = (H * 0.83) / (S * REF);                         // its crown at 0.83 of its height; the tatters hang the rest
    const mesh = (this.figureMesh = new THREE.SkinnedMesh(body.geo, std({ vertexColors: true, roughness: 0.8 })));
    mesh.add(B.root); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(body.list));
    // stretched after binding, so the skin stretches with them: arms and neck too long; no legs
    // below the waist (folded away into the hips), only the strips
    for (const [arm, fore, hand] of [[B.armR, B.foreR, B.handR], [B.armL, B.foreL, B.handL]]) { arm.position.y += 0.03 * S; fore.position.y *= 1.35; hand.position.y *= 1.45; }
    B.head.position.y += 0.16 * S;
    // the group's origin is its chest, as the brain moves it; the mask hangs H * 0.3 above that
    mesh.updateMatrixWorld(true);
    const headY = B.head.getWorldPosition(_v).y;
    mesh.scale.setScalar(k);
    mesh.position.y = H * 0.3 - (headY + 0.1 * S) * k;
    mesh.frustumCulled = false;
    // the tatters: the train rotted into strips, hanging from the hips down past where feet would
    // be, ragged at the ends
    const strips = [], R = (i) => { const x = Math.sin(i * 91.7) * 43758.5; return x - Math.floor(x); };
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + R(i) * 0.5, len = 1.4 + 1.0 * R(i + 20), w = 0.03 + 0.05 * R(i + 40);
      const st = new THREE.PlaneGeometry(w, len, 1, 6).translate(0, -len / 2, 0);
      const P = st.attributes.position;
      for (let j = 0; j < P.count; j++) {            // narrowing to a frayed end, and not quite flat
        const t = -P.getY(j) / len;
        P.setX(j, P.getX(j) * (1 - 0.75 * t * t) + Math.sin(t * 5 + i) * 0.03 * t);
        P.setZ(j, Math.sin(t * 3.1 + i * 1.7) * 0.06 * t);
      }
      st.rotateX((R(i + 80) - 0.5) * 0.5).rotateZ((R(i + 90) - 0.5) * 0.4).rotateY(-a).translate(Math.sin(a) * 0.13 * body.W * S, -0.02 * S, Math.cos(a) * 0.1 * body.W * S);   // (splayed a little, each its own way)
      const v = 0.5 + 0.7 * R(i + 60), c = new THREE.Color().setRGB(velvet[0] * v, velvet[1] * v, velvet[2] * v);
      const col = new Float32Array(P.count * 3); for (let j = 0; j < col.length; j += 3) { col[j] = c.r; col[j + 1] = c.g; col[j + 2] = c.b; }
      st.setAttribute('color', new THREE.BufferAttribute(col, 3));
      strips.push(st);
    }
    const rag = (this.rag = new THREE.Mesh(cat(strips), std({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide })));
    B.hips.add(rag);
    const mask = (this.mask = buildMask(porcelain, gilt, black));
    root.add(mesh, mask);
    top.traverse((c) => { if (c.isMesh) { c.castShadow = false; c.receiveShadow = false; c.frustumCulled = false; } });
    this._jerk = { next: 0, tw: [0, 0, 0, 0] };
    if (g.scene) g.scene.add(top);
  }

  _pose(dt, held = false) {
    const b = this.brain, g = this.game, H = this.T.creature.height, B = this.B;
    const show = b.present || held;
    this.top.visible = show;
    if (!show) return;
    // it fits the water it is in (a shallow pool squeezes it)
    const room = this.body ? this.body.level - floorAt(this.body, b.pos.x, b.pos.z) : H;
    this.root.scale.setScalar(clamp(room / (H * 0.9), 0.55, 1));
    if (!held) this.root.position.set(b.pos.x, b.pos.y, b.pos.z);
    const t = g.time || 0, st = b.state, J = this._jerk;
    // Stop-motion: the limbs are posed only every few frames (more often when it lunges), with a
    // twitch thrown in; in between they hold. Frozen in the lamp, it does not move at all.
    if (st !== 'frozen' && t >= J.next) {
      const R = b.rnd;
      J.next = t + (st === 'lunge' || held ? 0.05 : 0.09 + 0.2 * R());
      J.tw = [(R() - 0.5) * 0.5, (R() - 0.5) * 0.4, (R() - 0.5) * 0.7, R() < 0.15 ? (R() - 0.5) * 0.6 : 0];
      this.root.rotation.y = Math.atan2(b.facing.x, b.facing.z) + Math.PI + J.tw[3];
      if (held) { const c = g.camera.position, p = this.root.position; this.root.rotation.y = Math.atan2(c.x - p.x, c.z - p.z) + Math.PI + J.tw[3]; }   // it has you: face to face
      // arms: slow strokes while stalking, flung wide in the lunge, still in the tableau
      // (the elbows bend the wrong way: backwards, more as it draws back to strike)
      let swing = 0, spread = 0.12, reach = 0, elbow = -0.5;
      if (st === 'stalk' || st === 'withdraw') swing = Math.sin(t * 2.4) * 0.9;
      else if (st === 'windup') { spread = 0.7; reach = 0.4; elbow = -1.2; }
      else if (st === 'lunge' || st === 'seize' || held) { spread = 0.45; reach = 1.45; elbow = -0.4; }
      else if (st === 'bow') swing = -0.6;
      B.armR.rotation.set(swing + reach + J.tw[0] * 0.5, 0, spread);
      B.armL.rotation.set(-swing + reach - J.tw[0] * 0.5, 0, -spread);
      B.foreR.rotation.x = elbow + J.tw[1]; B.foreL.rotation.x = elbow - J.tw[1];
      B.chest.rotation.set(-0.25 + J.tw[1] * 0.3, 0, J.tw[0] * 0.2);   // hunched over
      B.head.rotation.set(0, 0, 0.3 + J.tw[2] * 0.6);                    // the head lolled too far over
      B.thighR.rotation.x = 0.2 + J.tw[1]; B.thighL.rotation.x = -0.1 - J.tw[1];
      B.footR.rotation.x = B.footL.rotation.x = 0.9;                  // toes down, hanging
    }
    this.rag.rotation.set(Math.sin(t * 0.7) * 0.06, 0, Math.sin(t * 0.53 + 1) * 0.05);   // only the rags drift smoothly
    // the smile splits open as it comes for you, and closes again when it lets go
    const open = st === 'lunge' || st === 'seize' || held ? 1 : st === 'windup' ? 0.12 : 0, M = this.mask;
    if (Math.abs(M.smileOpen - open) > 0.01) M.setSmile(M.smileOpen + (open - M.smileOpen) * Math.min(1, dt * (open > M.smileOpen ? 9 : 3)));
    // the mask: on the face, level and turned to you, whatever the head under it does
    this.root.updateMatrixWorld(true);
    B.head.localToWorld(_v.set(0, 0.11, 0).multiplyScalar(this.S));
    this.mask.position.copy(this.root.worldToLocal(_w.copy(_v)));
    this.mask.getWorldPosition(_v);
    this.mask.quaternion.copy(this.root.quaternion).invert();
    _m.lookAt(g.camera.position, _v, THREE.Object3D.DEFAULT_UP); _q.setFromRotationMatrix(_m);
    this.mask.quaternion.multiply(_q);
    this.mask.translateZ(0.2 * this.root.scale.y);   // out in front of the head, from wherever you see it
  }

  _overlay() {
    if (typeof document === 'undefined') return;
    const root = document.getElementById('ui'); if (!root) return;
    const el = (this.tearEl = document.createElement('div'));
    el.className = 'hs-tear'; el.setAttribute('aria-hidden', 'true');
    Object.assign(el.style, { position: 'fixed', inset: '0', zIndex: '1', pointerEvents: 'none', visibility: 'hidden', background: '#000' });
    const hud = root.querySelector('.hs-hud');
    if (hud) root.insertBefore(el, hud); else root.appendChild(el);
  }
}

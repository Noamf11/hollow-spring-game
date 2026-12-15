// The hunt in the game: the scare director, the Understudy's figure, and the kill (design:
// docs/creatures.md, rules: src/game/hunt.js, numbers: TUNING.hunt).
//
//   new Hunt(game)
//   hunt.update(dt)      after the player and the dive (it reads where you are and moves the camera
//                        while it has you)
//   hunt.force('attack' | 'glimpse' | 'buildup')   tests and the console
//   hunt.killing         the kill is playing
//   events: game.events 'hunt' { type: 'cue', cue } | { type: 'attack' } | { type: 'glimpse' } |
//           { type: 'seize' } | { type: 'kill' } | { type: 'escape', why } | { type: 'state', to }
//
// Where it hunts: zones whose name starts with 'deep.' (the drowned city). Until the Deep is
// built, ?hunt=1 in the address lets it hunt in any water (tried in the Great Hall's pool).
// Spooky 'off' keeps it away everywhere. Death is shown by motion, sound and darkness only.
import * as THREE from 'three';
import { ScareDirector, UnderstudyBrain, huntLevel, edgeSpots } from '../game/hunt.js';
import { floorAt } from '../engine/water/bodies.js';
import { patchStandard } from '../engine/materials.js';
import { TUNING } from '../tuning.js';
import { clamp, smoothstep } from '../util.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _ray = new THREE.Ray();
const P = (o) => ({ x: o.x, y: o.y, z: o.z });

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
  }

  get level() { return huntLevel(this.game.settings && this.game.settings.spooky); }
  get killing() { return !!this.kill; }
  hunts(zone) { return this.anywhere || (typeof zone === 'string' && zone.startsWith('deep.')); }

  // ---- every frame ---------------------------------------------------------------------------
  update(dt) {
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
    if (dive) dive.rules.panic = Math.max(dive.rules.panic, this.director.panic, b.present && b.lit ? this.T.panic.lit : 1);
    this._flicker(dt);
    this._pose(dt);
  }

  // Tests and the console: start something now (in the water, with a level that is not off).
  force(what) {
    if (what === 'attack' || what === 'buildup') { for (const e of this.director.force(what)) this._directed(e); }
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
    } else if (e.type === 'attack') { this._appear('attack'); g.events.emit('hunt', { type: 'attack' }); }
    else if (e.type === 'falseAlarm' && e.kind === 'glimpse') { this._appear('glimpse'); g.events.emit('hunt', { type: 'glimpse' }); }
    else if (e.type === 'abort') this.brain.vanish();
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
  _startKill() {
    const g = this.game, p = g.player;
    if (this.kill) return;
    if (g.play && g.play.carried) g.play.drop();
    this.kill = { phase: 'seize', t: 0, from: g.camera.quaternion.clone() };
    this._pin = this._pin || { update: () => {} };
    if (p) p.pin = this._pin;
    if (g.dive) g.dive.holdBy = 'hunt';
    if (g.audio) g.audio.play('stinger');
    g.events.emit('hunt', { type: 'seize' });
  }

  _killStep(dt) {
    const g = this.game, K = this.T.kill, k = this.kill, cam = g.camera, dive = g.dive;
    k.t += dt;
    if (k.phase === 'seize' || k.phase === 'shake') {
      // the mask, right in front of you; the view is dragged to it and shaken
      cam.getWorldDirection(_w);
      this.root.position.copy(cam.position).addScaledVector(_w, 0.75); this.root.position.y -= this.T.creature.height * 0.3 * this.root.scale.y;
      this.mask.getWorldPosition(_v);
      _m.lookAt(cam.position, _v, cam.up); _q.setFromRotationMatrix(_m);
      cam.quaternion.slerpQuaternions(k.from, _q, smoothstep(0, K.seize, k.phase === 'seize' ? k.t : K.seize));
      if (k.phase === 'shake') {
        const a = K.shakeAmount * (1 - 0.4 * k.t / K.shake), r = this.brain.rnd;
        _q.setFromEuler(new THREE.Euler((r() - 0.5) * 2 * a, (r() - 0.5) * 2 * a, (r() - 0.5) * 2 * a * 1.5));
        cam.quaternion.multiply(_q);
        this._tear(smoothstep(K.shake * 0.25, K.shake, k.t));
      }
      cam.updateMatrixWorld();
      this._pose(dt, true);
      if (k.phase === 'seize' && k.t >= K.seize) { k.phase = 'shake'; k.t = 0; if (g.audio) g.audio.play('scream'); }
      else if (k.phase === 'shake' && k.t >= K.shake) {
        k.phase = 'black'; k.t = 0; this._tear(0);
        if (dive) dive.dark(1);
        this.brain.why = 'kill'; this.brain.vanish(); this.top.visible = false;
        this.director.end('kill');
        g.events.emit('hunt', { type: 'kill' });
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

  // ---- the figure ----------------------------------------------------------------------------
  // A tall performer in rotted oxblood velvet with no legs, only drifting strips; arms too long;
  // a pale porcelain mask that stays level and turned to you, and glows faintly in the dark.
  _figure() {
    const g = this.game, H = this.T.creature.height;
    const std = (o) => patchStandard(new THREE.MeshStandardMaterial(o));
    const velvet = std({ color: 0x2a0608, roughness: 0.9 });
    const porcelain = std({ color: 0xe8e2d6, roughness: 0.3, emissive: 0x3a3a34, emissiveIntensity: 0.6 });
    const glove = std({ color: 0xc8c2b4, roughness: 0.7 });
    const top = (this.top = new THREE.Group()); top.name = 'understudy'; top.visible = false;
    const root = (this.root = new THREE.Group()); top.add(root);
    // the body hangs from the chest (the root): costume down to the strips, shoulders above
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.42, H * 0.8, 9, 1, true), velvet);
    body.position.y = -H * 0.2;
    const armGeo = new THREE.BoxGeometry(0.07, H * 0.45, 0.07); armGeo.translate(0, -H * 0.225, 0);
    const armL = (this.armL = new THREE.Mesh(armGeo, glove)), armR = (this.armR = new THREE.Mesh(armGeo, glove));
    armL.position.set(-0.26, H * 0.18, 0); armR.position.set(0.26, H * 0.18, 0);
    const mask = (this.mask = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), porcelain));
    mask.scale.set(0.9, 1.25, 0.5); mask.position.y = H * 0.3;
    root.add(body, armL, armR, mask);
    top.traverse((c) => { if (c.isMesh) { c.castShadow = false; c.receiveShadow = false; c.frustumCulled = false; } });
    if (g.scene) g.scene.add(top);
  }

  _pose(dt, held = false) {
    const b = this.brain, g = this.game, H = this.T.creature.height;
    const show = b.present || held;
    this.top.visible = show;
    if (!show) return;
    // it fits the water it is in (a shallow pool squeezes it)
    const room = this.body ? this.body.level - floorAt(this.body, b.pos.x, b.pos.z) : H;
    this.root.scale.setScalar(clamp(room / (H * 0.9), 0.55, 1));
    if (!held) this.root.position.set(b.pos.x, b.pos.y, b.pos.z);
    this.root.rotation.y = Math.atan2(b.facing.x, b.facing.z);
    const t = g.time || 0, st = b.state;
    // arms: slow strokes while stalking, flung wide in the lunge, still in the tableau
    let swing = 0, spread = 0.12;
    if (st === 'stalk' || st === 'withdraw') swing = Math.sin(t * 2.4) * 0.9;
    else if (st === 'windup') spread = 0.5;
    else if (st === 'lunge' || st === 'seize' || held) spread = 1.25;
    else if (st === 'bow') swing = -0.6;
    if (st !== 'frozen') { this.armL.rotation.set(swing, 0, -spread); this.armR.rotation.set(-swing, 0, spread); }
    // the mask stays level and turned to you, whatever the body does
    this.mask.getWorldPosition(_v);
    this.mask.quaternion.copy(this.root.quaternion).invert();
    _m.lookAt(g.camera.position, _v, THREE.Object3D.DEFAULT_UP); _q.setFromRotationMatrix(_m);
    this.mask.quaternion.multiply(_q);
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

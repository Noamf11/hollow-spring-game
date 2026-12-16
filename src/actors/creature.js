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
import { buildBody, REF } from './human.js';
import { personMaterial } from './npc.js';
import { floorAt } from '../engine/water/bodies.js';
import { patchStandard } from '../engine/materials.js';
import { TUNING } from '../tuning.js';
import { clamp, smoothstep } from '../util.js';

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

  // ---- the figure ----------------------------------------------------------------------------
  // A performer far too tall and thin, in a stage robe of oxblood velvet rotted to tatters that
  // trail below where its feet should be; arms too long, a neck too long; a pale porcelain mask
  // that stays level and turned to you, and glows faintly in the dark. Built with the people's
  // kit (src/actors/human.js) and drawn with the townsfolk's material, whose shader is built while
  // the game loads (precompile in npc.js), so its first appearance costs no pause. It moves like
  // stop-motion: its limbs hold still, then are somewhere else (_pose).
  _figure() {
    const g = this.game, H = this.T.creature.height;
    const std = (o) => patchStandard(new THREE.MeshStandardMaterial(o));
    const porcelain = std({ color: 0xa8a296, roughness: 0.45, emissive: 0x3a3a34, emissiveIntensity: 0.6 });   // (pale, a little under white: a mask at arm's length in the lamp must not burn out)
    const top = (this.top = new THREE.Group()); top.name = 'understudy'; top.visible = false;
    const root = (this.root = new THREE.Group()); top.add(root);
    const velvet = [0.05, 0.006, 0.009];
    const body = buildBody({ wear: 'robe', top: velvet, bottom: velvet, hair: null, hat: 'scarf', hatColor: [0.03, 0.004, 0.006], build: 'slight', thin: true, height: 2.1, extra: ['gloves'] }, 1913, { detail: 0.8, drowned: true, props: false });
    const k = (H * 0.83) / (body.S * REF);                     // its crown at 0.83 of its height; the tatters hang the rest
    const mesh = (this.figureMesh = new THREE.SkinnedMesh(body.geo, personMaterial()));
    mesh.add(body.bones.root); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(body.list));
    const B = (this.B = body.bones);
    // stretched after binding, so the skin stretches with them: arms and neck too long
    for (const [fore, hand] of [[B.foreR, B.handR], [B.foreL, B.handL]]) { fore.position.y *= 1.3; hand.position.y *= 1.35; }
    B.head.position.y += 0.07 * body.S;
    // the group's origin is its chest, as the brain moves it; the mask hangs H * 0.3 above that
    mesh.updateMatrixWorld(true);
    const headY = B.head.getWorldPosition(_v).y;
    mesh.scale.setScalar(k);
    mesh.position.y = H * 0.3 - (headY + 0.1 * body.S) * k;
    mesh.frustumCulled = false;
    // the tatters: strips of the robe's hem hanging from the hips down past where its feet are
    const strips = [], R = (i) => { const x = Math.sin(i * 91.7) * 43758.5; return x - Math.floor(x); };
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2 + R(i) * 0.4, len = 0.9 + 0.7 * R(i + 20), w = 0.05 + 0.05 * R(i + 40);
      const st = new THREE.PlaneGeometry(w, len, 1, 4).translate(0, -len / 2, 0).rotateY(-a);
      st.translate(Math.sin(a) * 0.16 * body.W * body.S, -0.42 * body.S, Math.cos(a) * 0.12 * body.W * body.S);
      const c = new THREE.Color().setRGB(velvet[0] * (0.6 + 0.5 * R(i + 60)), velvet[1], velvet[2]);
      const col = new Float32Array(st.attributes.position.count * 3); for (let j = 0; j < col.length; j += 3) { col[j] = c.r; col[j + 1] = c.g; col[j + 2] = c.b; }
      st.setAttribute('color', new THREE.BufferAttribute(col, 3));
      strips.push(st);
    }
    const rag = (this.rag = new THREE.Mesh(cat(strips), std({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide })));
    B.hips.add(rag);
    const mask = (this.mask = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), porcelain));
    mask.scale.set(1.0, 1.35, 0.6);
    // the mask's two eye holes: black, with nothing behind them
    const holes = cat([-1, 1].map((sx) => { const h = new THREE.SphereGeometry(1, 10, 6).scale(0.024, 0.011, 0.012).rotateZ(sx * 0.25).translate(sx * 0.047, 0.022, 0.141); h.setAttribute('color', new THREE.BufferAttribute(new Float32Array(h.attributes.position.count * 3), 3)); return h; }));
    mask.add(new THREE.Mesh(holes, new THREE.MeshBasicMaterial({ color: 0x000000 })));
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
      // arms: slow strokes while stalking, flung wide in the lunge, still in the tableau
      let swing = 0, spread = 0.12, reach = 0;
      if (st === 'stalk' || st === 'withdraw') swing = Math.sin(t * 2.4) * 0.9;
      else if (st === 'windup') { spread = 0.6; reach = 0.6; }
      else if (st === 'lunge' || st === 'seize' || held) { spread = 0.9; reach = 1.3; }
      else if (st === 'bow') swing = -0.6;
      B.armR.rotation.set(swing + reach + J.tw[0] * 0.5, 0, spread);
      B.armL.rotation.set(-swing + reach - J.tw[0] * 0.5, 0, -spread);
      B.foreR.rotation.x = 0.3 + J.tw[1]; B.foreL.rotation.x = 0.3 - J.tw[1];
      B.chest.rotation.set(-0.25 + J.tw[1] * 0.3, 0, J.tw[0] * 0.2);   // hunched over
      B.head.rotation.set(0, 0, 0.3 + J.tw[2] * 0.6);                    // the head lolled too far over
      B.thighR.rotation.x = 0.2 + J.tw[1]; B.thighL.rotation.x = -0.1 - J.tw[1];
      B.footR.rotation.x = B.footL.rotation.x = 0.9;                  // toes down, hanging
    }
    this.rag.rotation.set(Math.sin(t * 0.7) * 0.06, 0, Math.sin(t * 0.53 + 1) * 0.05);   // only the rags drift smoothly
    // the mask: on the face, level and turned to you, whatever the body does
    this.root.updateMatrixWorld(true);
    B.head.getWorldPosition(_v); _v.y += 0.12 * this.root.scale.y;
    this.mask.position.copy(this.root.worldToLocal(_w.copy(_v)));
    this.mask.getWorldPosition(_v);
    this.mask.quaternion.copy(this.root.quaternion).invert();
    _m.lookAt(g.camera.position, _v, THREE.Object3D.DEFAULT_UP); _q.setFromRotationMatrix(_m);
    this.mask.quaternion.multiply(_q);
    this.mask.translateZ(0.05);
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

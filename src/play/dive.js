// The dive in the game: the scuba tank, the air stations (the checkpoints), the blackout and
// waking at the last station. The rules (how fast air goes, phases, which station you wake at)
// are in src/game/dive.js; this file asks the world the questions those rules need every frame
// (are the eyes under water? is the head in an air pocket? is a station within reach?) and plays
// what follows: the alarm, the narrowing view, the blackout, the respawn.
//
//   new Dive(game)
//   dive.station({ id, zone, pos: [x, y, z], yaw })   a place a station stands (from <zone>.play.js);
//                     hold E there to set it up. pos is its foot on the floor; yaw the way it faces.
//   dive.update(dt)
//   dive.respawn()    wake at the last station that was set up (a full tank); returns its id or null
//   dive.dark(v)      the black over the picture, 0..1 (also used by the creature's kill)
//   dive.busy         a blackout or a kill is playing: the hunt and the air wait
//   events: game.events 'dive' { type: 'low' | 'alarm' | 'empty' | 'blackout' | 'breathe' |
//           'refilled' | 'station' | 'setup' | 'respawn', station }
import * as THREE from 'three';
import { DiveRules } from '../game/dive.js';
import { TUNING } from '../tuning.js';
import { patchStandard } from '../engine/materials.js';
import { clamp, smoothstep } from '../util.js';

const _eye = new THREE.Vector3();

export class Dive {
  constructor(game) {
    this.game = game;
    this.T = TUNING.dive;
    this.rules = new DiveRules(this.T);
    this.places = new Map();       // id -> { def, group }
    this.seq = null;               // the blackout playing: { phase, t }
    this.holdBy = null;            // who holds the picture dark (the kill), besides the blackout
    this.depth = 0;
    this._overlay();
  }

  get busy() { return !!this.seq || !!this.holdBy; }

  // ---- stations ------------------------------------------------------------------------------
  station(def) {
    const g = this.game, st = g.play && g.play.state, flagId = def.id + '.set';
    const set = !!(st && st.flag(flagId));
    this.rules.addStation({ id: def.id, zone: def.zone, pos: def.pos, yaw: def.yaw || 0, set });
    const group = this._model(def);
    this._show(group, set);
    this.places.set(def.id, { def, group });
    if (g.play) {
      g.play.thing({
        id: def.id, zone: def.zone, pos: [def.pos[0], def.pos[1] + 0.75, def.pos[2]], radius: 0.4, hold: this.T.setupTime,
        prompt: () => (this.rules.isSet(def.id) ? null : { key: 'E', text: 'Set up the air station' }),
        enabled: () => !this.rules.isSet(def.id),
        use: () => this.setUp(def.id),
      });
    }
    return def.id;
  }

  // Set a station up: the regulator and the float go on, and it is where you wake from now on.
  setUp(id) {
    const g = this.game, first = this.rules.setUp(id), pl = this.places.get(id);
    if (!first) return false;
    if (g.play && g.play.state) g.play.state.setFlag(id + '.set', true);
    if (pl) this._show(pl.group, true);
    if (g.audio) g.audio.play('valve', { pos: pl ? new THREE.Vector3().fromArray(pl.def.pos) : null, volume: 0.7 });
    if (g.ui) g.ui.toast('Air station set up. You will wake here.', 3);
    g.events.emit('dive', { type: 'setup', station: id });
    return true;
  }

  // ---- every frame ---------------------------------------------------------------------------
  update(dt) {
    const g = this.game, p = g.player;
    if (this.seq) { this._blackout(dt); return; }
    if (this.holdBy) return;                 // the creature has you: the air waits
    if (!p || !(g.started || g.test) || !p.controlling) return;
    const eye = _eye.copy(g.camera.position);
    const q = g.water && g.water.query ? g.water.query(eye.x, eye.y, eye.z) : null;
    const under = !!p.underwater;
    this.depth = q ? Math.max(0, q.surfaceY - eye.y) : 0;
    const body = q && g.water.byId ? g.water.byId.get(q.id) : null;
    const inAir = under ? null : body && body.pocket ? 'pocket' : 'surface';
    const v = p.velocity, speed = v ? Math.hypot(v.x, v.y, v.z) : 0;
    const ctx = { under, inAir, station: this._stationNear(eye), speed, sprint: !!(p._intent && p._intent.sprint) };
    for (const e of this.rules.step(dt, ctx)) this._event(e);
    // With the kit on, the lungs are the tank: the HUD's breath ring shows it, and the body's own
    // "out of breath: head for the surface" never fires (running dry is the blackout, above).
    if (p.motor) p.motor.breath = Math.max(0.001, this.rules.share);
    // the view narrows and darkens as you come close to passing out
    if (!this.holdBy) this._vignette(this.rules.danger());
  }

  // A station that is set up, within reach of the eyes (its hose reaches into the water).
  _stationNear(eye) {
    const R = this.T.stationReach;
    for (const s of this.rules.stations.values()) {
      if (!s.set) continue;
      const dx = eye.x - s.pos[0], dz = eye.z - s.pos[2], dy = eye.y - s.pos[1];
      if (Math.hypot(dx, dz) <= R && dy > -3.5 && dy < 2.5) return s.id;
    }
    return null;
  }

  _event(type) {
    const g = this.game, a = g.audio;
    g.events.emit('dive', { type, station: this.rules.last });
    if (type === 'alarm' && g.ui) g.ui.toast('Air low. Surface, or find an air station.', 3);
    if ((type === 'alarm' || type === 'empty') && a) a.play('airAlarm');
    if (type === 'breathe' && a) a.play('gasp', { volume: this.rules.share < this.T.low ? 1 : 0.4 });
    if (type === 'blackout') this.seq = { phase: 'fade', t: 0 };
  }

  // ---- the blackout: the picture goes black, you wake at the last station ---------------------
  _blackout(dt) {
    const s = this.seq, T = this.T, p = this.game.player;
    s.t += dt;
    if (p) p.pin = p.pin || (this._pin = this._pin || { update: () => {} });
    if (s.phase === 'fade') { this.dark(smoothstep(0, T.blackoutFade, s.t)); if (s.t >= T.blackoutFade) { s.phase = 'black'; s.t = 0; this.dark(1); } }
    else if (s.phase === 'black') { if (s.t >= T.blackoutHold) { this.respawn(); s.phase = 'wake'; s.t = 0; } }
    else if (s.phase === 'wake') {
      this.dark(1 - smoothstep(0, T.wakeFade, s.t));
      if (s.t >= T.wakeFade) { this.dark(0); this.seq = null; if (p && p.pin === this._pin) p.pin = null; }
    }
  }

  // Wake at the last station set up (or the zone's start, if none is yet), with a full tank.
  respawn() {
    const g = this.game, p = g.player, st = this.rules.respawn();
    let pos, yaw;
    if (st) {
      // standing a step back from the station, facing it
      const f = st.yaw || 0;
      pos = [st.pos[0] + Math.sin(f) * 0.9, st.pos[1] + 0.02, st.pos[2] + Math.cos(f) * 0.9]; yaw = f;
    } else {
      const z = g.world && g.world.current, sp = z && z.spawns && z.spawns.start;
      pos = sp ? sp.pos : [0, 0, 0]; yaw = sp ? sp.yaw : 0;
    }
    if (p) { if (p.pin === this._pin) p.pin = null; p.teleport(pos, yaw, -0.05); }
    this._vignette(0);
    if (g.ui && st) g.ui.subtitle('You come round at the air station, breathing hard. Everything you found is still with you.', 5);
    g.events.emit('dive', { type: 'respawn', station: st ? st.id : null });
    return st ? st.id : null;
  }

  // ---- the picture ---------------------------------------------------------------------------
  dark(v) {
    const el = this.darkEl; if (!el) return;
    el.style.opacity = clamp(v, 0, 1).toFixed(3);
    el.style.visibility = v > 0 ? 'visible' : 'hidden';
  }
  _vignette(k) {
    const el = this.vigEl; if (!el) return;
    const v = clamp(k, 0, 1);
    if (Math.abs(v - (this._vig || 0)) < 0.004) return;
    this._vig = v;
    el.style.opacity = v.toFixed(3);
    el.style.visibility = v > 0 ? 'visible' : 'hidden';
  }
  _overlay() {
    if (typeof document === 'undefined') return;
    const root = document.getElementById('ui'); if (!root) return;
    const mk = (cls, bg) => {
      const el = document.createElement('div'); el.className = cls; el.setAttribute('aria-hidden', 'true');
      Object.assign(el.style, { position: 'fixed', inset: '0', zIndex: '1', pointerEvents: 'none', opacity: '0', visibility: 'hidden', background: bg });
      const hud = root.querySelector('.hs-hud');
      if (hud) root.insertBefore(el, hud); else root.appendChild(el);
      return el;
    };
    this.vigEl = mk('hs-dive-vignette', 'radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 22%, rgba(0,0,0,0.75) 62%, #000 100%)');
    this.darkEl = mk('hs-dive-dark', '#000');
  }

  // ---- the model: a tank on a stand; set up, the regulator hangs on its hose and a float glows --
  _model(def) {
    const g = this.game;
    if (!g.scene || !g.mats) return null;
    const M = this._mats || (this._mats = {
      tank: patchStandard(new THREE.MeshStandardMaterial({ color: 0xd8c25a, roughness: 0.45, metalness: 0.3 })),
      dark: g.mats.iron || patchStandard(new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.6 })),
      float: patchStandard(new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.5, emissive: 0x6a1a00, emissiveIntensity: 1.2 })),
    });
    const grp = new THREE.Group(); grp.name = 'airStation:' + def.id;
    grp.position.fromArray(def.pos); grp.rotation.y = def.yaw || 0;
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.7, 14), M.tank); tank.position.y = 0.45;
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.34), M.dark); stand.position.y = 0.05;
    const reg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.14), M.dark); reg.position.set(0, 0.86, 0);
    const flt = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), M.float); flt.position.set(0, 1.0, -0.35);
    reg.name = 'regulator'; flt.name = 'float';
    grp.add(tank, stand, reg, flt);
    grp.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
    // In its zone's group where there is one, so a station two zones away is not drawn through
    // the walls; a station of the Deep (its districts come and go) stays in the scene.
    const z = g.world && g.world.zones ? g.world.zones.get(def.zone) : null;
    (z && z.group ? z.group : g.scene).add(grp);
    return grp;
  }
  _show(group, set) {
    if (!group) return;
    for (const n of ['regulator', 'float']) { const o = group.getObjectByName(n); if (o) o.visible = set; }
  }
}

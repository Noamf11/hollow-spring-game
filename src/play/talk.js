// Talking to the townsfolk, and the echoes of 1912: the rules (src/game/dialogue.js), the people
// and the light figures (src/actors/npc.js) and the talk box (src/ui/dialogue.js), brought together.
//
// CONTRACT (src/play/systems.js):
//   new Talk(game, systems)     after the quest book exists (talks ask the same conditions)
//   talk.update(dt, playing)    every frame (paused too: then nothing moves)
//   talk.engine                 the Dialogue (tests and the console: window.__game.dialogue)
//   talk.add(cast)              more people, lines and echoes at run time (tests: __game.addCast)
//   talk.open(id)               start talking to a townsperson (what E on them does)
//   game.events.emit('talk', e) for each of the engine's events (see src/game/dialogue.js)
//
// While you talk your body stands still and your view turns to the face of the one you talk to
// (a "pin", see src/player/player.js). The mouse is let go, so you can click the answers; it is
// locked again when a click ends the talk, otherwise by the next click on the game (the same as
// after closing the journal). Flags go through the zones' own path (game.net.share), so they are
// saved, seen by the quests and shared when playing together; each player's talk is their own.
//
// Sound cue ids: talkOpen (a talk opens), echoShimmer (an echo begins).
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { Dialogue } from '../game/dialogue.js';
import { CAST } from '../game/dialogue/index.js';
import { Figure, pathAt, precompile } from '../actors/npc.js';
import { TalkBox } from '../ui/dialogue.js';
import { raycast } from '../physics/capsule.js';
import { TUNING } from '../tuning.js';
import { clamp } from '../util.js';

const T = TUNING.talk;
const DOWN = new THREE.Vector3(0, -1, 0);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _hit = { distance: 0, point: new THREE.Vector3(), ny: 0 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Talk {
  constructor(game, systems) {
    this.game = game; this.sys = systems;
    const st = game.play.state;
    this.engine = new Dialogue({
      ctx: systems.quests.ctx,
      // the zones' path for a world flag: saved, and shared when playing together
      set: (n, v) => (game.net ? game.net.share(n, v) : st.setFlag(n, v)),
      onEvent: (e) => this._event(e),
    });
    this.box = new TalkBox(game, { next: (click) => this._go(() => this.engine.next(), click), choose: (i, click) => this._go(() => this.engine.choose(i), click) });
    this.group = new THREE.Group(); this.group.name = 'talk';
    if (game.scene) game.scene.add(this.group);
    this.people = new Map();       // townsperson id -> { def, fig, thing, solid, shown }
    this.echoNow = null;           // the echo on screen: { id, figs: [{ def, fig, yaw, y }], out: seconds left of a fade-out or -1 }
    this.pin = { update: (dt, mouse, use) => this._pinned(dt, mouse, use) };
    this._showT = 0; this._dirty = true; this._compiled = false; this._click = false; this._listened = new Set();
    if (typeof window !== 'undefined') this._listen();
    this.add(CAST);
  }

  // ---- the cast ------------------------------------------------------------------------------
  add(cast) {
    this.engine.add(cast);       // its 'cast' event registers the new people (see _event)
    // flags another player may set: when one arrives, who is here may change
    const net = this.game.net;
    if (net) for (const id of this.engine.flagNames()) if (!this._listened.has(id)) { this._listened.add(id); net.on(id, () => { this._dirty = true; }); }
    this._dirty = true;
    return this;
  }

  // The echoes seen to the end, for the journal.
  echoesSeen() { return this.engine.seenEchoes(); }
  echoTotal() { return this.engine.echoes.size; }

  _register(def) {
    const p = { def, fig: null, solid: null, shown: false };
    p.thing = this.game.play.thing({
      id: def.id, zone: def.zone, pos: [def.pos[0], def.pos[1] + 1.2, def.pos[2]], radius: 0.36, own: [],
      prompt: () => (p.shown && this.engine.canTalk(def.id) ? { key: 'E', text: 'Talk to ' + def.name } : null),
      use: () => this.open(def.id),
    });
    this.people.set(def.id, p);
  }

  // ---- talking -------------------------------------------------------------------------------
  open(id) {
    const g = this.game;
    if (this.engine.talking || g.paused || !(g.started || g.test)) return false;
    return this.engine.start(id);
  }

  // A choice or "go on" from a click: a click that ends the talk may lock the mouse again.
  _go(fn, click) { this._click = !!click; try { fn(); } finally { this._click = false; } }

  // E, Space, Enter or a click: take the marked answer, or go on.
  _confirm(click = false) { this._go(() => (this.box.count ? this.engine.choose(this.box.mark) : this.engine.next()), click); }

  // The pin: your body waits, your view turns to the face, the keys answer.
  _pinned(dt, mouse, use) {
    const g = this.game, P = g.player, m = P.motor, inp = P.input, conv = this.engine.conv;
    if (!conv) { if (P.pin === this.pin) P.pin = null; return; }
    const p = this.people.get(conv.npc);
    if (p && p.fig) {
      p.fig.facePos(_v);
      _w.copy(P.position); _w.y += TUNING.player.eyeHeight;
      const dx = _v.x - _w.x, dy = _v.y - _w.y, dz = _v.z - _w.z;
      const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, Math.hypot(dx, dz));
      const k = 1 - Math.exp(-T.turnToTalk * dt);
      m.yaw += wrap(yaw - m.yaw) * k; m.pitch += (clamp(pitch, -1.2, 1.2) - m.pitch) * k;
    }
    P.view.update(dt, m, g.camera, g.settings || {});
    const tap = (...c) => inp.tapped(...c);
    if (this.box.count) {
      if (tap('ArrowUp', 'KeyW')) this.box.setMark(this.box.mark - 1);
      if (tap('ArrowDown', 'KeyS')) this.box.setMark(this.box.mark + 1);
      for (let i = 0; i < 3; i++) if (tap('Digit' + (i + 1), 'Numpad' + (i + 1))) { this.engine.choose(i); return; }
    }
    if (use || tap('Space', 'Enter', 'NumpadEnter')) this._confirm(false);
  }

  _listen() {
    const g = this.game;
    // Escape leaves the talk, before the player's input hears it (it would open the pause menu)
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !this.engine.talking || g.paused || (g.ui && g.ui.screen)) return;
      e.preventDefault(); e.stopPropagation(); this.engine.leave();
    }, true);
    // a click on the game while the mouse is locked: go on (or take the marked answer)
    if (g.canvas) g.canvas.addEventListener('mousedown', (e) => {
      const inp = g.player && g.player.input;
      if (e.button !== 0 || !this.engine.talking || g.paused || !(inp && inp.locked)) return;
      this._confirm(true);
    });
  }

  // ---- events --------------------------------------------------------------------------------
  _event(e) {
    const g = this.game, P = g.player;
    switch (e.type) {
      case 'cast':
        for (const id of e.npcs) this._register(this.engine.npcs.get(id));
        break;
      case 'start': {
        if (P) {
          P.pin = this.pin; P.motor.velocity.set(0, 0, 0);
          // let the mouse go, so the answers can be clicked (and losing the lock is no pause)
          P.input.letGo = true; P.input.unlock();
        }
        this._cue('talkOpen', 0.5);
        break;
      }
      case 'line': {
        this.box.show(e);
        const p = this.people.get(e.npc);
        if (p && p.fig) { if (e.speaker === e.npc) p.fig.say(e.seconds * 0.8); else p.fig.listen(); }
        const sp = this.people.get(e.speaker);
        if (sp && sp !== p && sp.fig) sp.fig.say(e.seconds * 0.8);
        break;
      }
      case 'end':
        this.box.hide();
        if (P) {
          if (P.pin === this.pin) P.pin = null;
          P.input.letGo = false;
          // ended by a click: lock the mouse again in that click (browsers allow it only there)
          try { if (this._click && !g.test) P.input.lock(); } catch (err) { /* drag to look instead */ }
        }
        break;
      case 'echoStart': this._echoStart(e); break;
      case 'echoLine': {
        this.box.echo(e.name, e.text, e.seconds);
        const f = this.echoNow && this.echoNow.figs.find((x) => x.def.id === e.who);
        if (f) f.fig.say(e.seconds * 0.8);
        break;
      }
      case 'echoEnd':
        this.box.echoStop();
        if (this.echoNow && this.echoNow.id === e.echo) this.echoNow.out = e.done ? 0 : 1.0;
        break;
    }
    if (e.cue === 'echoShimmer') this._cue('echoShimmer', 0.7, e.at ? [e.at[0], e.at[1] + 1.2, e.at[2]] : null);
    g.events.emit('talk', e);
  }

  _echoStart(e) {
    const g = this.game, def = this.engine.echoes.get(e.echo);
    this._clearEcho();
    const figs = (def.figures || []).map((f) => {
      const fig = new Figure(g, { id: def.id + ':' + f.id, look: f.look || {}, pose: f.pose || 'stand', pos: f.pos, yaw: f.yaw || 0 }, { echo: true });
      this.group.add(fig.object);
      return { def: f, fig, yaw: f.yaw || 0, y: f.pos[1] };
    });
    this.echoNow = { id: def.id, figs, out: -1, fade: 0 };
    if (g.ui && def.title) g.ui.toast('An echo of 1912  ' + def.title, 3.2);
  }

  _clearEcho() {
    if (!this.echoNow) return;
    for (const f of this.echoNow.figs) f.fig.dispose();
    this.echoNow = null;
  }

  _cue(id, volume, pos = null) { try { if (this.game.audio) this.game.audio.play(id, pos ? { volume, pos } : { volume }); } catch (e) { /* sound is optional */ } }

  // ---- every frame ---------------------------------------------------------------------------
  update(dt, playing) {
    const g = this.game;
    if (!this._compiled) { this._compiled = true; precompile(g); }
    const zone = g.world && g.world.current ? g.world.current.name : null;
    // back at the title (or the game reset): a talk does not wait there
    if (this.engine.talking && !g.started && !g.test) this.engine.leave();
    if (!g.paused) {
      this._showT -= dt;
      if (this._dirty || this._showT <= 0) { this._showT = 0.25; this._dirty = false; this._presence(zone); }
      const pos = g.player ? g.player.position : null;
      if (playing || g.test) this.engine.update(dt, pos ? { zone, pos } : null);
      this._animate(dt);
    }
    this.box.update(dt);
  }

  // Who is here now: built when their zone is near, shown while their `show` holds, solid while shown.
  _presence(zone) {
    const g = this.game, near = new Set(zone ? [zone, ...((g.world.current && g.world.current.neighbors) || [])] : []);
    // People of the zone next door only count when they are close: three.js cannot tell that a
    // wall hides them, so from the far end of a hall the whole square's people were drawn unseen.
    const at = g.camera ? g.camera.position : null;
    const close = (p) => {
      if (p.def.zone === zone) return true;
      const z = g.world.zones ? g.world.zones.get(p.def.zone) : null;
      if (z && z.group && z.group.visible === false) return false;      // (the square is not drawn from inside the hall: nor are its people)
      return !at || Math.hypot(p.def.pos[0] - at.x, p.def.pos[2] - at.z) < T.nextDoor;
    };
    for (const p of this.people.values()) {
      const want = near.has(p.def.zone) && close(p) && this.engine.shown(p.def.id);
      if (want && !p.fig) this._build(p);
      if (want !== p.shown || (p.fig && p.fig.object.visible !== want)) {
        p.shown = want;
        if (p.fig) p.fig.object.visible = want;
        this._solid(p, want);
      }
    }
  }

  _build(p) {
    const fig = (p.fig = new Figure(this.game, p.def));
    fig.object.visible = false;
    this.group.add(fig.object);
    fig.update(0);
    // the thing you aim at to talk: the middle of the chest
    p.fig.B.chest.getWorldPosition(p.thing.pos);
  }

  // A person is solid for you while they are here (you do not walk through them).
  _solid(p, on) {
    const g = this.game, z = g.world.zones.get(p.def.zone);
    if (!z) return;
    const list = z.extraColliders || (z.extraColliders = []);
    if (on && !p.solid) {
      const d = p.def, S = p.fig ? p.fig.S : 1, pose = d.pose || 'stand';
      const [w, h, depth, fwd] = pose === 'sit' ? [0.5, 1.35, 0.8, 0.16] : pose === 'work' ? [0.5, 1.7, 0.55, 0.08] : [0.48, 1.72, 0.42, 0];
      const geo = new THREE.BoxGeometry(w * S, h * S, depth * S).translate(0, h * S / 2, -fwd * S).rotateY(d.yaw || 0).translate(d.pos[0], d.pos[1], d.pos[2]);
      p.solid = new MeshBVH(geo.toNonIndexed());
      p.thing.own = [p.solid]; if (p.fig) p.fig.own = [p.solid];
    }
    const i = p.solid ? list.indexOf(p.solid) : -1;
    if (on && i < 0) list.push(p.solid);
    else if (!on && i >= 0) list.splice(i, 1);
    else return;
    g.world.refreshColliders();
  }

  _animate(dt) {
    const g = this.game, eye = g.camera ? g.camera.position : null, conv = this.engine.conv;
    for (const p of this.people.values()) if (p.fig && p.shown) p.fig.update(dt, { time: g.time, eye, talking: !!conv && conv.npc === p.def.id });
    // the echo: its figures where they were at this moment of it, brightening, then fading
    const E = this.echoNow;
    if (!E) return;
    const play = this.engine.playing;
    if (play && play.id === E.id) {
      E.fade = Math.min(1, play.t / T.echoFadeIn) * clamp((play.length - play.t) / T.echoFadeOut, 0, 1);
    } else {
      if (E.out < 0) E.out = 0.6;
      E.out -= dt; E.fade = Math.min(E.fade, Math.max(0, E.out));
      if (E.out <= 0) { this._clearEcho(); return; }
    }
    const t = play && play.id === E.id ? play.t : null;
    for (const f of E.figs) {
      let speed = 0;
      if (t !== null) {
        const at = pathAt(f.def, t);
        speed = at.speed;
        if (speed > 0) {
          // follow the floor (a step, a ramp) as it walks
          _v.set(at.x, f.y + 1.0, at.z);
          const hit = raycast(g.world.colliders, _v, DOWN, 2.5, _hit);
          if (hit) f.y += (hit.point.y - f.y) * Math.min(1, dt * 12);
        }
        f.yaw += wrap(at.yaw - f.yaw) * (1 - Math.exp(-6 * dt));
        f.fig.object.position.set(at.x, f.y, at.z); f.fig.object.rotation.y = f.yaw;
      }
      f.fig.update(dt, { time: g.time, fade: E.fade, walk: speed });
    }
  }
}

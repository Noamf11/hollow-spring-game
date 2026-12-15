// Playing together: friends who have this page open at the same time see each other, wave (G),
// mark spots for each other (T), see who is here (Tab held), and share one world: a valve one of
// them opens is open for all of them. Tokens stay personal.
//
// CONTRACT (main.js and the zones' play files rely on this):
//   new Net(game)              before the zones' play files run (they register with net.on)
//   net.start()                after loading: starts looking for a room (see transport.js). With no
//                              room the game is exactly the solo game: nothing is drawn or sent
//   net.update(dt)             every frame, paused or not, BEFORE the player's update (it reads
//                              the G and T presses the player's update would clear)
//   net.share(id, value)       a zone's world flag changed here ('greatHall.valveOpen', true).
//                              Sets the flag in the saved state (alone, that is all it does) and,
//                              in a room, tells everyone. Returns the value
//   net.on(id, fn)             fn(value, { live, name }) when the flag changed because of someone
//                              else: the flag is already set in the state, fn makes the world match
//                              (seat the wheel, start the water). live is false while catching up
//                              on arriving (no sounds or messages then); name is who did it
//   net.inRoom                 true once the room answered
//   net.wave(), net.ping()     what G and T do (tests call them too)
//   net.people()               who is here, for the Tab list and tests
// Tests reach it as __game.game.net.
import * as THREE from 'three';
import { encode, decode, diff, cleanName } from './protocol.js';
import { Track } from './interp.js';
import { SendPacer, PeerGuard, Gate, nearest } from './limits.js';
import { SharedWorld } from './world.js';
import { Transport } from './transport.js';
import { Figure } from './figure.js';
import { Markers } from './markers.js';
import { CoopUi, DOING } from './coopUi.js';
import { raycast } from '../physics/capsule.js';
import { TUNING } from '../tuning.js';

const C = TUNING.coop;
const ARRIVING = 2000;     // ms after the room answers: what arrives now is catching up, not news
const PRESENCE_MAX = 3800; // bytes: the room allows 4 KiB per presence
const rid = () => { let s = ''; const a = 'abcdefghijkmnpqrstuvwxyz23456789'; for (let i = 0; i < 10; i++) s += a[Math.floor(Math.random() * 32)]; return s; };
const _o = new THREE.Vector3(), _d = new THREE.Vector3();

export class Net {
  constructor(game) {
    this.game = game;
    this.tab = rid();                     // this page, in world entries
    this.world = new SharedWorld(this.tab);
    this.handlers = new Map();            // world flag id -> [fn]
    this.remotes = new Map();             // the room's peer label -> another player
    this.live = false;                    // the room answered
    this.clock = 0;                       // ms; wall clock when playing, game steps in test mode
    this.pacer = new SendPacer();
    this.waveGate = new Gate(1 / C.waveEvery, 1); this.pingGate = new Gate(1 / C.pingEvery, 2);
    this.me = { wave: 0, ping: null, pingN: 0, jumps: 0, name: 'You', color: '#d9a441' };
    this.uid = null;
    this.transport = null; this.ui = null; this.markers = null;
    this._sent = null; this._key = ''; this._last = null; this._dbSeen = false;
    this._namesIn = 0; this._count = -1; this._spots = [];
  }

  get inRoom() { return this.live; }

  // ---- for the zones ---------------------------------------------------------------------------
  share(id, value = true) {
    const st = this._state();
    if (st) st.setFlag(id, value);
    const e = this.world.set(id, value);
    if (e && this.live) { this.pacer.urge(); if (this.transport) this.transport.writeWorld(id, e); }
    return value;
  }

  on(id, fn) {
    if (!this.handlers.has(id)) {
      this.handlers.set(id, []);
      const v = this._flag(id);
      if (v !== undefined) this.world.seed(id, v);       // what our own save brings along
    }
    this.handlers.get(id).push(fn);
    // a zone that registers after the room answered catches up at once
    if (this.live && this.world.has(id) && this._flag(id) !== this.world.value(id)) this._apply(id, { live: false, name: this._author(id) });
  }

  // ---- life ------------------------------------------------------------------------------------
  start() {
    if (this.transport) return;
    const t = new Transport({
      peers: (c) => this._peers(c),
      world: (entries) => this._fromDb(entries),
      user: () => { this._names(); this._whoAmI(); },
      lost: () => this._lost(),
    });
    if (t.open()) this.transport = t;
  }

  update(dt) {
    const g = this.game;
    this.clock = g.test ? this.clock + dt * 1000 : performance.now();
    if (!this.live) return;
    const P = g.player, inp = P && P.input;
    const playing = g.started && !g.paused && P && P.controlling;
    if (playing && inp) {
      if (inp.tapped('KeyG')) this.wave();
      if (inp.tapped('KeyT')) this.ping();
    }
    this._send();
    this._others(dt);
    const menu = g.ui && (g.ui.stack.length > 0 || g.ui.titleOn);
    if (this.ui) {
      const tab = !!(playing && inp && inp.held('Tab'));
      this.ui.showList(tab, tab ? this.people() : null);
      this.ui.update(dt, !menu);
      const n = this.remotes.size + 1;
      if (n !== this._count) { this._count = n; this.ui.pauseCount(n); }
    }
    if (this.clock > this._namesIn) { this._namesIn = this.clock + 10000; this._names(); }
  }

  // ---- G and T ---------------------------------------------------------------------------------
  wave() {
    if (!this.live || !this.waveGate.take(this.clock)) return false;
    this.me.wave++; this.pacer.urge();
    if (this.ui) this.ui.say('You wave');
    return true;
  }

  // Marks the first surface where you look (within TUNING.coop.pingReach).
  ping() {
    if (!this.live) return false;
    const g = this.game, cam = g.camera;
    cam.getWorldPosition(_o); cam.getWorldDirection(_d);
    const hit = raycast(g.world.colliders, _o, _d, C.pingReach);
    if (!hit) { if (this.ui) this.ui.say('Too far to mark'); return false; }
    if (!this.pingGate.take(this.clock)) return false;
    const p = hit.point;
    this.me.ping = { n: ++this.me.pingN, x: p.x, y: p.y, z: p.z, t: Math.round(this.clock) };
    this.pacer.urge();
    if (this.markers) this.markers.show(this.tab, p, this.me.color);
    if (this.ui) this.ui.say('You marked a spot');
    return true;
  }

  // Who is here, you first: [{ key, name, me, color, where, doing, dist }]
  people() {
    const g = this.game, P = g.player, cur = g.world.current;
    const out = [{ key: this.tab, name: this.me.name, me: 'you', color: this.me.color, where: this._where(cur && cur.name), doing: g.started ? this._doingText(this._doing()) : 'arriving' }];
    for (const r of this.remotes.values()) {
      const d = r.d, s = r.s;
      const dist = d && cur && d.zone === cur.name && s && P ? Math.round(Math.hypot(s.x - P.position.x, s.z - P.position.z)) + ' m away' : '';
      out.push({ key: r.key, name: r.name, me: r.isMe ? 'you, in another tab' : '', color: r.color, where: d ? this._where(d.zone) : '', doing: !d ? 'arriving' : !d.active ? 'arriving' : this._doingText(d.state, s), dist });
    }
    return out;
  }

  // ---- what we tell the others -----------------------------------------------------------------
  _send() {
    const g = this.game, P = g.player, cur = g.world.current;
    if (!P || !cur || !this.transport) return;
    const p = P.position;
    // a teleport (a respawn, the debug camera): the others snap instead of gliding through walls
    if (this._last && Math.hypot(p.x - this._last.x, p.y - this._last.y, p.z - this._last.z) > 3) this.me.jumps++;
    this._last = { x: p.x, y: p.y, z: p.z };
    const full = encode({
      x: p.x, y: p.y, z: p.z, yaw: P.yaw, pitch: P.pitch, t: Math.round(this.clock), jumps: this.me.jumps,
      state: this._doing(), zone: cur.name, active: !!g.started, lamp: !!(P.flashlight && P.flashlight.on),
      wave: this.me.wave, ping: this.me.ping, entries: this.world.list(40), uid: this.uid, tab: this.tab,
    });
    while (full.f && full.f.length && JSON.stringify(full).length > PRESENCE_MAX) full.f.pop();
    const key = JSON.stringify([full.m.slice(0, 5), full.m[6], full.s, full.z, full.a, full.l, full.g, full.k, full.f, full.u]);
    if (!this.pacer.tick(this.clock, key !== this._key)) return;
    this._key = key;
    this.transport.presence(diff(full, this._sent));
    this._sent = full;
  }

  _doing() {
    const g = this.game, m = g.player.motor;
    if (m.state === 'swim' || m.state === 'climb' || m.state === 'air') return m.state;
    if (m.crouched) return 'crouch';
    if (g.play && g.play.carried) return 'carry';
    return m.sprinting ? 'run' : 'walk';
  }

  // ---- what we hear ----------------------------------------------------------------------------
  _peers(change) {
    if (!this.live) this._lightUp();
    const arriving = this.clock - this._litAt < ARRIVING;
    const here = new Set();
    for (const p of change.peers) {
      if (p.sameTab || p.kind !== 'viewer') continue;      // ourselves; the publishing session is not a player
      here.add(p.peer);
      let r = this.remotes.get(p.peer);
      if (!r) {
        r = { key: p.peer, by: p.by || null, isMe: !!p.isMe, name: 'Someone', color: null, named: false, track: new Track(), guard: new PeerGuard(),
          presence: null, d: null, s: null, figure: null, seenAt: this.clock, announce: !arriving, first: true };
        this.remotes.set(p.peer, r);
        this._namesIn = 0;           // ask for the newcomer's name at the next frame
      }
      if (p.presence !== r.presence) { r.presence = p.presence; const d = decode(p.presence); if (d) this._hear(r, d, arriving); }
    }
    for (const [k, r] of this.remotes) if (!here.has(k)) this._leave(r);
  }

  _hear(r, d, arriving) {
    const first = r.first; r.first = false;
    r.d = d;
    if (!r.by && d.uid && d.uid !== r.uid) { r.uid = d.uid; this._namesIn = 0; }
    r.tab = d.tab;
    r.track.push({ t: d.t, x: d.x, y: d.y, z: d.z, yaw: d.yaw, pitch: d.pitch, jumps: d.jumps, zone: d.zone }, this.clock);
    if (r.guard.acceptWave(d.wave, this.clock)) { r.waveT = 0; if (r.figure) r.figure.wave(); if (this.ui) this.ui.say(`${r.name} waves`); }
    // A spot seen in the first presence may be old (presence is only sent while something
    // changes), so only spots marked while we watch are shown.
    if (d.ping) {
      const age = (d.t - d.ping.t) / 1000;
      if (r.guard.acceptPing(d.ping.n, !first && age > -1 && age < C.pingSeconds, this.clock)) this._spot(r, d.ping, C.pingSeconds - Math.max(0, age));
    }
    this._merge(d.entries, r, !first && !arriving);
  }

  _fromDb(entries) {
    const live = this._dbSeen;
    if (!this._dbSeen) {
      this._dbSeen = true;
      // changes made here before the stored world could be reached: keep them now
      const stored = new Map(entries.map((e) => [e[0], e]));
      for (const [id, v, n, by] of this.world.list(200)) {
        const s = stored.get(id);
        if (by === this.tab && n > 0 && (!s || n > s[2])) this.transport.writeWorld(id, { v, n, by });
      }
    }
    this._merge(entries, null, live);
  }

  // World entries from a player (r) or the stored world (r = null). A player changing the world
  // faster than anyone could by hand is not listened to for a moment.
  _merge(entries, r, live) {
    for (const [id, v, n, by] of entries) {
      if (!this.world.wouldChange(id, v, n, by)) { this.world.merge(id, v, n, by); continue; }
      if (r && !r.guard.acceptWorld(this.clock)) continue;
      if (this.world.merge(id, v, n, by)) this._apply(id, { live, name: this._nameOfTab(by) });
    }
  }

  _apply(id, info) {
    const fns = this.handlers.get(id), v = this.world.value(id), st = this._state();
    if (!fns || this._flag(id) === v) return;      // a flag no zone here knows: kept, passed on, nothing to change
    if (st) st.setFlag(id, v);
    for (const fn of fns) { try { fn(v, info); } catch (e) { console.warn('Hollow Spring: a shared change could not be shown', id, e); } }
  }

  _leave(r) {
    this.remotes.delete(r.key);
    if (r.figure) r.figure.dispose();
    if (this.markers) this.markers.remove(r.key);
    if (this.ui) { this.ui.forget(r.key); if (!r.announce) this.ui.say(`${r.name} left`); }
  }

  // ---- drawing the others ----------------------------------------------------------------------
  _others(dt) {
    const g = this.game, cam = g.camera, cur = g.world.current && g.world.current.name;
    const list = [];
    for (const r of this.remotes.values()) {
      r.s = r.track.sample(this.clock, dt * 1000);
      if (r.waveT >= 0) { r.waveT += dt; if (r.waveT > C.waveSeconds) r.waveT = -1; }
      if (r.announce && (r.named || this.clock - r.seenAt > 2500)) { r.announce = false; if (this.ui) this.ui.say(`${r.name} is here`); }
      if (r.s && r.d && r.d.active && r.s.zone === cur) list.push(r);
    }
    const shown = new Set(nearest(list, C.maxOthers, cam.position.x, cam.position.z, (r) => r.s));
    const w = g.canvas.clientWidth || innerWidth, h = g.canvas.clientHeight || innerHeight;
    if (this.ui) this.ui.begin();
    for (const r of this.remotes.values()) {
      if (!shown.has(r)) { if (r.figure) r.figure.visible = false; continue; }
      if (!r.figure) {
        r.figure = new Figure(g, r.by || r.uid || r.tab || r.key);
        g.scene.add(r.figure.group);
        if (r.waveT >= 0) r.figure.wave();
      }
      r.figure.visible = true;
      r.figure.update(dt, r.s, { state: r.d.state, lamp: r.d.lamp });
      if (this.ui) this.ui.tag({ key: r.key, name: r.name, color: r.color, waving: r.waveT >= 0, figure: r.figure }, dt, cam, w, h);
    }
    if (this.markers) {
      this.markers.update(dt);
      if (this.ui) for (const m of this.markers.visible(this._spots)) {
        const r = this.remotes.get(m.key), mine = m.key === this.tab;
        this.ui.spot(m.key, mine ? 'Your spot' : r ? r.name : 'Someone', mine ? this.me.color : r && r.color, m.pos, m.alpha, dt, cam, w, h);
      }
    }
    if (this.ui) this.ui.end();
  }

  _spot(r, p, seconds) {
    if (!this.markers) return;
    this.markers.show(r.key, p, r.color, seconds);
    if (this.ui) this.ui.say(`${r.name} marked a spot`);
  }

  // ---- names -----------------------------------------------------------------------------------
  async _names() {
    const t = this.transport; if (!t || !t.user) return;
    const ids = [...new Set([...this.remotes.values()].map((r) => r.by || r.uid).filter(Boolean))];
    if (!ids.length) return;
    const ps = await t.profiles(ids);
    for (const r of this.remotes.values()) {
      const p = ps[r.by || r.uid]; if (!p) continue;
      r.name = cleanName(p.name); r.color = typeof p.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(p.color) ? p.color : null;
      r.named = true;
    }
  }

  async _whoAmI() {
    const t = this.transport; if (!t || !t.user) return;
    try {
      this.uid = await t.myId();
      const me = await t.user.me();
      if (me) { this.me.name = cleanName(me.name, 'You'); if (typeof me.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(me.color)) this.me.color = me.color; }
    } catch (e) { /* the tag says "Someone" */ }
  }

  _nameOfTab(by) {
    if (by === this.tab) return 'You';
    for (const r of this.remotes.values()) if (r.tab === by) return r.name;
    return 'Someone';
  }
  _author(id) { const e = this.world.get(id); return e ? this._nameOfTab(e.by) : 'Someone'; }

  // ---- the room comes and goes -----------------------------------------------------------------
  _lightUp() {
    this.live = true; this._litAt = this.clock;
    const g = this.game;
    try {
      this.ui = new CoopUi(g);
      this.markers = new Markers(g);
      Figure.warm(g);
    } catch (e) { console.warn('Hollow Spring: playing together could not draw', e); }
    this.pacer.urge();
    // what our save brings along goes out with our first presence (see world.js)
  }

  _lost() {
    this.live = false;
    for (const r of [...this.remotes.values()]) { if (r.figure) r.figure.dispose(); }
    this.remotes.clear();
    if (this.markers) { this.markers.dispose(); this.markers = null; }
    if (this.ui) { this.ui.dispose(); this.ui = null; }
    this.transport = null;
  }

  // ---- small things ----------------------------------------------------------------------------
  _state() { return this.game.play && this.game.play.state; }
  _flag(id) { const st = this._state(); return st && Object.hasOwn(st.data.flags, id) ? st.data.flags[id] : undefined; }
  _where(zone) { const z = zone && this.game.world.zones.get(zone); return z ? (z.title || zone) : 'somewhere else'; }
  _doingText(state, s) {
    if (state === 'walk' && s && Math.hypot(s.vx, s.vz) < 0.3) return 'standing';
    if (state === 'walk' && !s) return 'standing';
    return DOING[state] || 'walking';
  }
}

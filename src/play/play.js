// Play: the things you can DO in the world (as opposed to walking around in it).
//
//   - things you use with E: valves, switches, doors. Some need E held for a moment.
//   - brass tokens hidden around each zone: walk into one (or press E on it) to collect it;
//     score pages (the organ's music) are found the same way and counted on their own
//   - things you can carry (E picks up and puts down) and throw (left mouse button)
//
// What you have done is kept in a GameState (src/game/state.js), which is saved, so the hall
// stays lit and the pool stays full when you come back. Each zone adds its own things in a
// separate file next to its architecture (e.g. src/world/zones/greatHall.play.js).
//
// Aiming: of everything within reach, the thing nearest to the middle of the screen wins, as long
// as no wall is in between. That is checked with a ray against the zone's collision mesh.
//
// Loose things move by real physics when the engine runs (game.physics, src/physics/dynamics.js):
// then a carryable is a rigid body of any shape (a chair, a crate, a ball). When the engine could
// not start, balls fall back to the simple sphere physics in bodies.js, and things of any other
// shape are "frozen": drawn and solid where they stand, but not carried.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { GameState } from '../game/state.js';
import { Bodies, collide, BODY_DEFAULTS } from './bodies.js';
import { partsOf, proxyTriangles } from '../physics/shapes.js';
import { storage } from '../storage.js';
import { TUNING } from '../tuning.js';
import { clamp } from '../util.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _p = new THREE.Vector3(), _eye = new THREE.Vector3(), _dir = new THREE.Vector3(), _ray = new THREE.Ray();
const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s1 = new THREE.Vector3(1, 1, 1);

export class Play {
  constructor(game) {
    this.game = game;
    // In test mode nothing is loaded or saved, so every test starts from the beginning; unless
    // the test asks for saving (?test=1&save=1, game.keepSave): then it saves and loads like a game.
    this.saves = !game.test || !!game.keepSave;
    this.state = new GameState(this.saves ? storage.get('save', null) : null, (kind, key, value) => this._changed(kind, key, value));
    this.things = []; this.tokens = []; this.carryables = [];
    this.bodies = new Bodies();
    // the real physics, when it runs (else null: balls use this.bodies, other things are frozen)
    this.physics = game.physics && game.physics.on ? game.physics : null;
    this.frozen = [];              // things that would move by physics, standing still (no engine)
    this.carried = null;           // the carryable in the player's hands
    this.focus = null;             // what the player is aiming at
    this.holding = null;           // a hold-E thing being worked on
    this.holdT = 0;
    this.saveIn = -1;
    this.anims = [];               // little one-off animations: fn(dt) returns false when done
    this._prompt = undefined;
    this._lastFeet = null; this.playerVel = new THREE.Vector3();
    this.totals = new Map();       // zone -> number of tokens in it
    this.pageTotals = new Map();   // zone -> number of score pages in it

    // Tests and the console reach this as __game.game.play (not __game.play: that name is the
    // debug command that hands the camera to the player).
    game.events.on('interact', () => this.press());
    game.events.on('pause', (on) => {
      if (!on) return;
      // the menu covers the game: let go of a half-turned valve and hide the prompt
      if (this.holding) { if (this.holding.onHold) this.holding.onHold(-1); this.holding = null; this.holdT = 0; }
      this._prompt = null; this._progress = 0; if (game.ui) game.ui.prompt(null, 0);
      this.save();
    });
    // the sound and ripple hooks for the balls, made once (not every frame)
    // (b.size: how big a splash it makes, as the radius of a ball of the same volume; a plank's
    // bounding radius is its half length, far too big for the little splash a plank makes)
    this._hooks = {
      onSplash: (b, x, y, z, s) => { const r = b.size ?? b.radius; game.water.splash(x, y, z, s * r * 4); if (game.audio) game.audio.splash(x, y, z, s * r * 3); },
      onImpact: (b, speed) => {
        if (game.audio) game.audio.play(b.sound || 'bounce', { pos: b.pos, volume: clamp(speed / 8, 0.1, 1) });
        // a knock squeezes the air out round it: the dust near it puffs up (see engine/air.js)
        if (game.air && !b.inWater) game.air.knock(b.pos, speed, b.size ?? b.radius ?? 0.2);
      },
    };
    if (typeof window !== 'undefined') {
      game.canvas.addEventListener('mousedown', (e) => {
        const inp = game.player && game.player.input;
        const locked = (inp && inp.locked) || document.pointerLockElement === game.canvas;
        // (not while something holds the body: a click while talking goes on with the talk)
        if (e.button === 0 && game.started && !game.paused && locked && this.carried && !(game.player && game.player.pin)) { e.preventDefault(); this.throw(); }
      });
      window.addEventListener('pagehide', () => this.save());
      document.addEventListener('visibilitychange', () => { if (document.hidden) this.save(); });
    }
  }

  // ---- registration (called from the zone's .play.js file) --------------------------------
  // A thing used with E. def: { id, zone, pos, radius, prompt() -> { key, text } | null,
  //   use(), hold (seconds; 0 = a press is enough; or a function returning the seconds still to
  //   hold, for a winch that keeps what was wound), onHold(t 0..1), progress(t) -> 0..1 (what the
  //   ring shows while holding; default t), accepts(carryable), useWith(carryable),
  //   own: [the thing's own solids, from solids()]: they never hide the thing from view }
  thing(def) {
    const t = Object.assign({ radius: 0.3, hold: 0, enabled: () => true }, def);
    t.pos = vec(def.pos); t.type = 'thing'; t.own = def.own || [];
    this.things.push(t);
    return t;
  }

  // A brass token. def: { id, zone, pos, mesh (the coin), glint (optional sprite), set,
  //   kind ('token', or 'page' for a score page: counted on its own, and found = the flag with its
  //   id is true, so the journal's notes (src/game/quests/<zone>.js, kind 'score') know it),
  //   spin (default true; a page lies still and only sways a little) }
  // set: the name it is counted under (default: its zone). The town's eight tokens lie in four
  // zones (the square, the baths' roofs, the street, the hotel) but count as one set, 'town';
  // each still belongs to the zone it lies in (drawn and collected with it).
  token(def) {
    const t = Object.assign({ type: 'token', kind: 'token', spin: true, radius: 0.12, got: false, phase: this.tokens.length * 1.7 }, def);
    t.pos = vec(def.pos); t.home = t.pos.clone(); t.set = def.set || t.zone;
    if (t.mesh && !t.spin) t.restRot = t.mesh.rotation.clone();
    this.tokens.push(t);
    const totals = t.kind === 'page' ? this.pageTotals : this.totals;
    totals.set(t.set, (totals.get(t.set) || 0) + 1);
    if (this._has(t)) this._hideToken(t);
    return t;
  }
  _has(t) { return t.kind === 'page' ? !!this.state.flag(t.id) : this.state.hasToken(t.id); }

  // Something you can pick up. def: { id, zone, name ('the beach ball'), mesh (or a slot of a set
  //   drawn together, see kit/loose.js: anything with position and quaternion, and commit()), pos, rot (optional
  //   [x, y, z, w]), upright (keep the mesh's own orientation instead of rolling), offset (mesh
  //   position vs. body center), and its body, one of:
  //     body: { radius, bounce, friction, roll, airDrag, density, gravity }   a ball (see bodies.js)
  //     rigid: a shape for the real physics (see rigid.js add(): parts or shape, mass, ...)
  //   A def may carry both (the handwheel: a ball without the engine, a real wheel with it). }
  // With the engine, a thing heavier than TUNING.physics.carryMass stays where it is (too heavy).
  carryable(def) {
    const c = Object.assign({ type: 'carry', upright: false, offset: [0, 0, 0] }, def);
    const placed = this.state.itemPlace(c.id);
    const saved = placed && placed.zone === c.zone ? placed : null;
    const start = saved ? saved.pos : def.pos, rot = (saved && saved.rot) || def.rot || null;
    c.restQuat = c.mesh.quaternion.clone();
    const ph = this.physics;
    if (ph) {
      c.body = ph.add(rigidDef(def, start, rot), c.zone); c.rigid = true;
      c.own = c.body.solid ? [ph.proxy(c.body)] : [];
      c.radius = Math.max(c.body.radius, def.reach || 0);
    } else if (def.body) {
      c.body = this.bodies.add(Object.assign({}, def.body, { pos: start, home: def.pos }));
      c.radius = Math.max(def.body.radius, def.reach || 0);
    } else return this._freeze(c, start, rot);
    c.pos = c.body.pos;
    this.carryables.push(c);
    this._sync(c);
    return c;
  }

  // No engine: a thing that is not a ball stands still where it was left, drawn there and solid
  // (you bump into it and can stand on it), but not something you can pick up.
  _freeze(c, pos, rot) {
    c.frozen = true;
    c.mesh.position.fromArray(pos); if (rot) c.mesh.quaternion.fromArray(rot);
    const o = c.offset; c.mesh.position.x += o[0]; c.mesh.position.y += o[1]; c.mesh.position.z += o[2];
    if (c.mesh.commit) c.mesh.commit();
    const tris = proxyTriangles(partsOf(c.rigid));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(tris, 3));
    g.applyMatrix4(_m.compose(_v.fromArray(pos), rot ? _q2.fromArray(rot) : _q2.identity(), _s1));
    c.own = [this.solids(c.zone, [g])];
    this.frozen.push(c);
    return c;
  }

  // Extra solid shapes for play props (a valve riser, a switch box), so the player and balls bump
  // into them. Geometry in world coordinates. Returns the collider, to pass as a thing's `own`.
  solids(zone, geos) {
    const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g).attributes.position.array);
    const n = parts.reduce((s, p) => s + p.length, 0), all = new Float32Array(n); let o = 0;
    for (const p of parts) { all.set(p, o); o += p.length; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(all, 3));
    const z = this.game.world.zones.get(zone);
    const bvh = new MeshBVH(g);
    (z.extraColliders || (z.extraColliders = [])).push(bvh);
    this.game.world.refreshColliders();
    // loose things bump into it too
    if (this.physics) this.physics.addSolid(`${zone}:solid${z.extraColliders.length}`, g);
    return bvh;
  }

  // After a zone's things are registered: make the world match the saved progress.
  addZone(zone, setup) {
    setup(this, zone, this.game);
  }

  // Every carryable's mesh where its body is now (after loading: see main.js).
  syncAll() { for (const c of this.carryables) { this._sync(c); c._ver = c.body.version; } }

  // ---- what happens each frame --------------------------------------------------------------
  update(dt) {
    const g = this.game;
    if (!g.paused && g.started) this.state.tick(dt);   // play time: not while the title or a menu is up
    this._trackPlayer(dt);
    // 1. aim
    const cam = g.camera; cam.getWorldPosition(_eye); cam.getWorldDirection(_dir);
    this.focus = (g.started || g.test) && !g.paused && !(g.player && g.player.pin) ? this._aim(_eye, _dir) : null;   // [attendant] (hidden or held: nothing to aim at)
    // 2. hold-E work (a valve turning while E is held)
    if (this.holding) {
      const h = this.holding, inp = g.player && g.player.input;
      // (a player without held() cannot tell; then looking at it keeps the hold going)
      // TODO when the player branch is merged: every input has held(); drop the fallback, which
      // lets a single tap finish a hold as long as you keep looking.
      const still = inp && typeof inp.held === 'function' ? inp.held('KeyE') : true;
      if (still && this.focus === h) {
        this.holdT += dt;
        const k = clamp(this.holdT / this._hold(h), 0, 1);
        if (h.onHold) h.onHold(k);
        if (k >= 1) { this.holding = null; this.holdT = 0; h.use(this); }
      } else { if (h.onHold) h.onHold(-1); this.holding = null; this.holdT = 0; }
    }
    // 3. tokens: spin, bob, and collect by touch
    const feet = g.player ? g.player.position : _eye;
    for (const t of this.tokens) {
      if (t.got) continue;
      const time = g.time + t.phase;
      if (t.spin) {
        t.pos.y = t.home.y + Math.sin(time * 1.7) * 0.025;
        if (t.mesh) { t.mesh.position.copy(t.pos); t.mesh.rotation.y = time * 1.6; }
      } else if (t.mesh && t.restRot) {
        // a sheet of paper: it stays put, stirring a little in the air (or the water)
        t.mesh.position.copy(t.pos);
        t.mesh.rotation.set(t.restRot.x + Math.sin(time * 0.9) * 0.04, t.restRot.y + Math.sin(time * 0.53) * 0.05, t.restRot.z + Math.sin(time * 0.71 + 1) * 0.03);
      }
      if (t.glint) {
        // a soft glow that flares every few seconds, each token at its own moment
        // drawn a little toward the eye, so the floor a token lies on does not cut the glow in half
        _v.subVectors(_eye, t.pos); const toEye = _v.length();
        t.glint.position.copy(t.pos).addScaledVector(_v, Math.min(0.3, toEye * 0.4) / Math.max(toEye, 1e-3));
        const p = Math.pow(Math.max(0, Math.sin(time * 1.3)), 40);
        t.glint.material.opacity = 0.5 + 0.5 * p; t.glint.scale.setScalar(0.22 + 0.4 * p);
      }
      if (g.started || g.test) {
        // Touch: the eye comes close, or the body does. The body is a capsule, so measure from
        // the nearest point of its upright axis: a token lying on the floor is picked up by
        // walking over it, one at head height by walking into it.
        const dEye = t.pos.distanceTo(_eye);
        const P = TUNING.player;
        _v.set(feet.x, clamp(t.pos.y, feet.y + P.radius, feet.y + P.height - P.radius), feet.z);
        if (dEye < TUNING.play.touchEye || t.pos.distanceTo(_v) < P.radius + TUNING.play.touchBody) this.collect(t);
      }
    }
    // 4. bodies: physics, kicks, carried thing follows the hands
    const cols = g.world.colliders, ph = this.physics;
    if (this.carried) { if (this.carried.rigid) this._carryRigid(dt, cols); else this._carry(dt, cols); }
    if (g.player && g.started) this.bodies.kick(feet, this.playerVel, TUNING.player.radius, TUNING.player.height, cols);
    this.bodies.update(dt, cols, g.water, this._hooks);
    if (ph) {
      // the player's body shoves light things and leans on heavy ones (only when someone plays:
      // a debug camera flying through a chair must not knock it over)
      if (g.player && g.started && !g.freeCam) ph.pushByPlayer(g.player, dt);
      ph.step(dt, this._hooks);
    }
    // (a rigid thing at rest is drawn once more after it moved, e.g. put somewhere by a test)
    for (const c of this.carryables) { const b = c.body; if (!b.asleep || b.held || c._ver !== b.version) { this._sync(c); c._ver = b.version; } }
    // 5. little animations (in place: no new array every frame), prompt, saving
    let n = 0;
    for (const a of this.anims) if (a(dt) !== false) this.anims[n++] = a;
    this.anims.length = n;
    this._showPrompt();
    if (this.saveIn >= 0) { this.saveIn -= dt; if (this.saveIn < 0) this.save(); }
  }

  // ---- actions -------------------------------------------------------------------------------
  // E was pressed.
  press() {
    const g = this.game;
    if (g.paused || (!g.started && !g.test)) return;
    const f = this.focus;
    if (f && f.type === 'thing') {
      if (this.carried && f.accepts && f.accepts(this.carried)) { f.useWith(this.carried, this); return; }
      if (!f.enabled(this)) { if (f.refuse) f.refuse(this); return; }
      if (this._hold(f) > 0) { if (this.holding !== f) { this.holding = f; this.holdT = 0; } return; }
      f.use(this); return;
    }
    if (f && f.type === 'token') { this.collect(f); return; }
    if (f && f.type === 'carry' && !this.carried) { this.pickUp(f); return; }
    if (this.carried) this.drop();
  }

  // Tests and the console: use a thing by id right away (a hold counts as completed).
  use(id) {
    const t = this.things.find((x) => x.id === id); if (!t) throw new Error('no thing ' + id);
    if (this.carried && t.accepts && t.accepts(this.carried)) return t.useWith(this.carried, this);
    if (!t.enabled(this)) return false;
    t.use(this); return true;
  }

  collect(t) {
    if (t.got) return;
    t.got = true;
    const page = t.kind === 'page';
    const first = page ? this.state.setFlag(t.id, true) : this.state.collectToken(t.id);
    // count by the set each token was registered in (its zone, unless it names a set), as the total is counted
    const g = this.game, n = this.tokens.filter((x) => x.set === t.set && x.kind === t.kind && this._has(x)).length;
    const total = (page ? this.pageTotals : this.totals).get(t.set) || n;
    if (first) {
      if (g.audio) g.audio.play(page ? 'page' : 'token', { pos: t.pos, volume: 0.9 });
      const z = g.world.zones.get(t.zone), where = z && z.title ? ` in ${z.title}` : ' here';
      const what = page ? 'Score page' : 'Brass token';
      if (g.ui) g.ui.toast(n >= total ? `${what}  ${n} / ${total}   All of them${where}!` : `${what}  ${n} / ${total}`, n >= total ? 4 : 2.4);
      g.events.emit(page ? 'page' : 'token', { id: t.id, count: n, total });
    }
    // a little flourish: the coin spins fast, rises and shrinks away
    let a = 0; const y0 = t.pos.y;
    this.anims.push((dt) => {
      a += dt / 0.45;
      if (t.mesh) { t.mesh.position.y = y0 + a * 0.35; t.mesh.rotation.y += dt * 30; t.mesh.scale.setScalar(Math.max(0.001, 1 - a)); }
      if (t.glint) { t.glint.position.y = y0 + a * 0.35; t.glint.material.opacity = 1 - a; t.glint.scale.setScalar(0.3 + a * 0.4); }
      if (a >= 1) { this._hideToken(t); return false; }
    });
  }

  // Too heavy to lift, or the thing you are standing on (you would lift yourself)?
  canLift(c) {
    if (!c.rigid) return true;
    return c.body.mass <= TUNING.physics.carryMass && this.physics.standingOn !== c.body;
  }

  pickUp(c) {
    if (!this.canLift(c)) return false;
    this.carried = c;
    if (c.rigid) {
      this.physics.hold(c.body, true); c.holdQ = null; c._snag = 0; c._gap = undefined; this._holdTurn(c);
      // lifted straight up first, as you would: dragged sideways at once, the top crate of a
      // column would pull the ones under it along and the column would fall
      c._lift = c.body.cur.y + TUNING.play.liftFirst; c._liftT = 0;
    }
    else { c.body.held = true; c.body.wake(); c.body.vel.set(0, 0, 0); }
    this._carryEye = null;         // a new carry: no "the player jumped" from an old position
    if (this.game.audio) this.game.audio.play('pickup', { pos: c.body.pos, volume: 0.6 });
    this.game.events.emit('pickup', c.id);
  }

  // Put the carried thing down gently, in front of you.
  drop() {
    const c = this.carried; if (!c) return;
    this.carried = null;
    const k = TUNING.play.keepSpeed, v = this.playerVel;
    if (c.rigid) this.physics.release(c.body, v.x * k, v.y * k, v.z * k);
    else { c.body.held = false; c.body.wake(); c.body.vel.copy(v).multiplyScalar(k); }
    this._remember(c);
    this.game.events.emit('drop', c.id);
  }

  // Throw it where you look. Running adds to the throw, as it would in real life.
  throw() {
    const c = this.carried; if (!c) return;
    this.carried = null;
    this.game.camera.getWorldDirection(_dir);
    // A heavy thing leaves the hands slower: the same push gives a crate less speed than a ball.
    const heavy = c.rigid ? Math.min(1, Math.sqrt(TUNING.physics.throwMass / c.body.mass)) : 1;
    _w.copy(_dir).multiplyScalar(TUNING.interact.throwSpeed * (c.throwScale ?? 1) * heavy).addScaledVector(this.playerVel, TUNING.play.keepSpeed);
    _w.y += TUNING.play.throwLift;
    if (c.rigid) {
      // and it turns over as it flies, end over end, about the line from the left hand to the right
      const s = c.body.ball || c.upright ? 0 : TUNING.physics.throwSpin;
      _v.set(-_dir.z, 0, _dir.x).normalize().multiplyScalar(s);
      this.physics.release(c.body, _w.x, _w.y, _w.z, _v.x, _v.y, _v.z);
    } else { c.body.held = false; c.body.wake(); c.body.vel.copy(_w); }
    if (this.game.audio) this.game.audio.play('throw', { pos: c.body.pos, volume: 0.5 });
    this._remember(c);
    this.game.events.emit('throw', c.id);
  }

  // A carryable that was used up (the handwheel, once fitted): forget its physics, keep its mesh.
  consume(c) {
    if (this.carried === c) this.carried = null;
    if (c.rigid) this.physics.remove(c.body); else this.bodies.remove(c.body);
    this.state.forgetItem(c.id);   // it is part of something else now (the valve): no place of its own
    const i = this.carryables.indexOf(c); if (i >= 0) this.carryables.splice(i, 1);
  }

  // ---- saving -------------------------------------------------------------------------------
  // Things are saved where they are, also one in the hands (it then falls from there on loading).
  save() {
    if (!this.saves || this._resetting) return false;
    for (const c of this.carryables) this.state.setItemPlace(c.id, c.zone, c.body.pos.toArray(), c.rigid && !c.upright ? c.body.quat.toArray() : null);
    this.saveIn = -1;
    return storage.set('save', this.state.toJSON());
  }
  // Start over: forget the save and reload the page (the simplest way to put every lamp,
  // valve and ball back where it started). Nothing may save after this, not even the page
  // closing, or the balls would come back where they were.
  // In test mode only the saved state is cleared; the world (tokens already taken, the fitted
  // wheel) is not rebuilt, so tests that need a fresh world load the page again.
  newGame() {
    this.state.reset(); this.saveIn = -1;
    if (this.game.test) return;
    this._resetting = true;
    storage.set('save', this.state.toJSON());
    location.reload();
  }

  // ---- inside -------------------------------------------------------------------------------
  _changed() { this.saveIn = 1.0; }          // save a second after the last change
  // How long a thing wants E held right now (a number, or a function of the play state).
  _hold(t) { return typeof t.hold === 'function' ? t.hold(this) : t.hold || 0; }
  _remember(c) { this.saveIn = Math.max(this.saveIn, 3); }   // after it has landed

  _hideToken(t) { t.got = true; if (t.mesh) t.mesh.visible = false; if (t.glint) t.glint.visible = false; }

  _trackPlayer(dt) {
    const p = this.game.player ? this.game.player.position : null;
    if (!p || dt <= 0) return;
    if (this._lastFeet) this.playerVel.subVectors(p, this._lastFeet).divideScalar(dt);
    if (this.playerVel.lengthSq() > 400) this.playerVel.set(0, 0, 0);     // a teleport, not a walk
    this._lastFeet = (this._lastFeet || new THREE.Vector3()).copy(p);
  }

  _aim(eye, dir) {
    const reach = TUNING.interact.reach, aim = TUNING.interact.aimRadius;
    let best = null, bestScore = Infinity;
    const consider = (t, speaks = null) => {
      _v.subVectors(t.pos, eye);
      const along = _v.dot(dir);
      if (along < 0.05 || along > reach + t.radius) return;
      const off = Math.sqrt(Math.max(0, _v.lengthSq() - along * along));
      const allow = aim * 0.6 + t.radius;
      if (off > allow) return;
      const score = off / allow + (along / reach) * 0.35;
      if (score >= bestScore || (speaks && !speaks(t))) return;     // prompt() only for things in view
      if (this._visible(eye, t)) { best = t; bestScore = score; }
    };
    const zone = this.game.world.current ? this.game.world.current.name : null;
    // a thing with nothing to say right now (the valve once open) does not take the aim, so E
    // still puts down what you carry
    const speaks = (t) => !t.prompt || t.prompt(this) || (this.carried && t.accepts && t.accepts(this.carried));
    // (the Deep's districts are one water: a thing on the far side of a district's line, an arm's
    // length away, is still in reach)
    const here = (z) => !zone || z === zone || (zone.startsWith('deep.') && typeof z === 'string' && z.startsWith('deep.'));
    for (const t of this.things) if (here(t.zone)) consider(t, speaks);
    for (const t of this.tokens) if (!t.got && here(t.zone)) consider(t);
    if (!this.carried) for (const c of this.carryables) if (here(c.zone) && this.canLift(c)) consider(c);
    return best;
  }

  // Is there a wall between the eye and this thing? Two lines are tried: to its middle, and to its
  // top (a thing lying on a shelf a little above the eyes shows its top over the shelf's front edge
  // while its middle is hidden). The thing's own solid parts (the valve's riser) are not walls.
  // Each line stops 4 cm short of its end, so the surface a thing rests on does not count either,
  // while even a thin partition right in front of it does.
  _visible(eye, t) {
    if (this._clear(eye, _w.copy(t.pos), t.own)) return true;
    _w.y += Math.min(t.radius, 0.15) * 0.9;
    return this._clear(eye, _w, t.own);
  }
  _clear(eye, to, own) {
    _v.subVectors(to, eye); const d = _v.length() - 0.04;
    if (d <= 0) return true;
    _ray.origin.copy(eye); _ray.direction.copy(_v).normalize();
    for (const bvh of this.game.world.colliders) {
      if (own && own.includes(bvh)) continue;
      const hit = bvh.raycastFirst(_ray, THREE.DoubleSide, 0, d);
      if (hit && hit.distance < d) return false;
    }
    return true;
  }

  _carry(dt, cols) {
    const c = this.carried, b = c.body, cam = this.game.camera;
    cam.getWorldPosition(_eye); cam.getWorldDirection(_dir);
    _v.copy(_eye).addScaledVector(_dir, TUNING.interact.carryDistance + b.radius * 0.5); _v.y -= TUNING.play.carryDrop;
    const prev = _p.copy(b.pos);
    // the player was moved a long way at once (respawn, a test teleport): the thing comes along
    const jumped = this._carryEye && this._carryEye.distanceTo(_eye) > 2;
    (this._carryEye || (this._carryEye = new THREE.Vector3())).copy(_eye);
    // Where the hands are, but never beyond a wall: if a wall is between the eyes and the hands
    // (walking up to it), the thing stays on this side of it.
    _ray.origin.copy(_eye); _ray.direction.subVectors(_v, _eye);
    const reach = _ray.direction.length(); _ray.direction.divideScalar(reach || 1);
    let free = reach + b.radius;
    for (const bvh of cols) {
      const hit = bvh.raycastFirst(_ray, THREE.DoubleSide, 0, free);
      if (hit && hit.distance < free) free = hit.distance;
    }
    if (free < reach + b.radius) _v.copy(_eye).addScaledVector(_ray.direction, Math.max(0, free - b.radius - 0.02));
    // Pressed right up to a wall, the thing would end up around the eyes (and the camera inside
    // it). It slides down to chest height instead, the way you would hold a ball against a wall.
    // It is lowered just far enough to be `near` from the eyes; when it was above them (looking
    // up at a low ceiling) that means moving it to the other side of eye level, not past the eyes.
    const near = b.radius + 0.14;
    _w.subVectors(_v, _eye);
    const side2 = _w.x * _w.x + _w.z * _w.z;
    if (_w.lengthSq() < near * near) _v.y = _eye.y - Math.sqrt(near * near - side2);
    if (jumped) { b.pos.copy(_v); prev.copy(_v); }
    // Follow the hands smoothly, in steps shorter than half the radius, touching walls after
    // each step: one long step could put the middle of the thing past a wall's surface, and then
    // the wall would push it out on the far side.
    _w.copy(b.pos).lerp(_v, 1 - Math.exp(-TUNING.play.carryFollow * dt)).sub(b.pos);
    const asked = _w.length();
    const steps = Math.min(24, Math.ceil(asked / (b.radius * 0.45)));
    b.vel.set(0, 0, 0);
    for (let i = 0; i < steps; i++) { b.pos.addScaledVector(_w, 1 / steps); collide(b, cols); b.vel.set(0, 0, 0); }
    if (!steps) collide(b, cols);
    b.vel.subVectors(b.pos, prev).divideScalar(Math.max(dt, 1e-4));
    // spin gently in the hands so it reads as an object, not a sticker
    if (!c.upright) b.quat.multiply(_q.setFromAxisAngle(_up, dt * 0.4));
    // Walked away while it is stuck on something: let go. Far from the hands alone is not enough:
    // just after picking something up at the edge of reach it is still on its way (at a high
    // frame rate each frame closes only a small part of the gap), and that must not count.
    if (b.pos.distanceTo(_v) > TUNING.play.snagDistance && b.pos.distanceTo(prev) < asked * 0.5) this.drop();
  }

  // The rigid version of _carry: the hands are a target the engine steers the thing toward (by
  // setting its speed), so it is stopped by walls and pushes other things aside like a real one.
  _carryRigid(dt, cols) {
    const c = this.carried, b = c.body, cam = this.game.camera, ph = this.physics;
    cam.getWorldPosition(_eye); cam.getWorldDirection(_dir);
    const r = Math.min(b.radius, 0.6);
    _v.copy(_eye).addScaledVector(_dir, TUNING.interact.carryDistance + r * 0.5); _v.y -= TUNING.play.carryDrop;
    const jumped = this._carryEye && this._carryEye.distanceTo(_eye) > 2;
    (this._carryEye || (this._carryEye = new THREE.Vector3())).copy(_eye);
    // never beyond a wall (see _carry)
    _ray.origin.copy(_eye); _ray.direction.subVectors(_v, _eye);
    const reach = _ray.direction.length(); _ray.direction.divideScalar(reach || 1);
    let free = reach + r;
    for (const bvh of cols) {
      const hit = bvh.raycastFirst(_ray, THREE.DoubleSide, 0, free);
      if (hit && hit.distance < free) free = hit.distance;
    }
    if (free < reach + r) _v.copy(_eye).addScaledVector(_ray.direction, Math.max(0, free - r - 0.02));
    // never around the eyes (see _carry): pressed to a wall it slides down to chest height
    const near = r + 0.14;
    _w.subVectors(_v, _eye);
    const side2 = _w.x * _w.x + _w.z * _w.z;
    if (_w.lengthSq() < near * near) _v.y = _eye.y - Math.sqrt(Math.max(0, near * near - side2));
    this._holdTurn(c);
    if (c._lift !== null && c._lift !== undefined) {
      c._liftT += dt;
      if (b.cur.y >= c._lift - 0.01 || c._liftT > 0.6) c._lift = null;     // up (or it cannot rise: a low ceiling)
      else _v.set(b.cur.x, Math.max(_v.y, c._lift), b.cur.z);
    }
    ph.rigid.setHoldTarget(b, _v, c.holdQ);
    // Moved a long way at once (a respawn, a test teleport), or pushed by something right into
    // the eyes: put it in the hands at once. The camera never ends up inside the thing.
    if (jumped || b.cur.distanceTo(_eye) < r + 0.05) { ph.rigid.place(b, _v.toArray(), c.holdQ ? c.holdQ.toArray() : null); ph.hold(b, true); }
    // Walked away while it is stuck on something: let go (see _carry). Far from the hands is not
    // enough (a crate needs a moment to get going): it must also stop coming closer for a while.
    const gap = b.cur.distanceTo(_v);
    if (gap > TUNING.play.snagDistance && !(gap < (c._gap ?? Infinity) - TUNING.play.snagClosing * dt)) c._snag = (c._snag || 0) + dt;
    else c._snag = 0;
    c._gap = gap;
    if (c._snag > TUNING.play.snagTime) { c._snag = 0; c._gap = undefined; this.drop(); }
  }

  // How a carried thing is turned: upright as it was built, facing you the way it faced you when
  // you picked it up (it turns with you). Balls and upright things have no wanted turn.
  _holdTurn(c) {
    const b = c.body;
    if (!c.rigid || b.ball || c.upright) { c.holdQ = null; return; }
    const yaw = this.game.player ? this.game.player.yaw : yawOf(this.game.camera.quaternion);
    // (at the pick-up: how it faces you now is kept while you turn)
    if (!c.holdQ) { c.holdQ = new THREE.Quaternion(); c.holdYaw = yawOf(b.curQ) - yaw; }
    c.holdQ.setFromAxisAngle(_up, yaw + c.holdYaw);
    if (c.carryRot) c.holdQ.multiply(_q2.fromArray(c.carryRot));
  }

  _sync(c) {
    const b = c.body, o = c.offset;
    if (c.upright || !c.rigid) c.mesh.position.set(b.pos.x + o[0], b.pos.y + o[1], b.pos.z + o[2]);
    else c.mesh.position.set(o[0], o[1], o[2]).applyQuaternion(b.quat).add(b.pos);
    if (c.upright) c.mesh.quaternion.copy(c.restQuat); else c.mesh.quaternion.copy(b.quat);
    if (c.mesh.commit) c.mesh.commit();      // one copy in a set drawn together (see kit/loose.js)
  }

  _showPrompt() {
    const f = this.focus; let p = null, progress = 0;
    if (f) {
      if (f.type === 'thing') {
        if (this.carried && f.accepts && f.accepts(this.carried)) p = f.promptWith ? f.promptWith(this.carried) : { key: 'E', text: 'Use ' + this.carried.name };
        else p = f.prompt ? f.prompt(this) : null;
        if (p && this._hold(f) > 0 && p.key === 'E' && !(this.carried && f.accepts && f.accepts(this.carried))) p = { key: 'Hold E', text: p.text };
        if (this.holding === f) { const k = clamp(this.holdT / this._hold(f), 0, 1); progress = f.progress ? clamp(f.progress(k), 0, 1) : k; }
      } else if (f.type === 'token') p = { key: 'E', text: f.kind === 'page' ? 'Take the score page' : 'Take the brass token' };
      else if (f.type === 'carry') p = { key: 'E', text: 'Pick up ' + f.name };
    } else if (this.carried) p = { key: 'Click', text: 'Throw      E  Put down' };
    const text = p ? (p.key ? `${p.key}  ${p.text}` : p.text) : null;
    if (text !== this._prompt || progress !== this._progress) {
      this._prompt = text; this._progress = progress;
      if (this.game.ui) this.game.ui.prompt(text, progress);
    }
  }
}

const vec = (p) => (p instanceof THREE.Vector3 ? p : new THREE.Vector3().fromArray(p));

// Which way a thing faces, seen from above (radians, like the player's yaw: 0 = north). Taken from
// its own front (z) axis, or its side (x) axis when the front points up or down (a chair on its back).
const _ax = new THREE.Vector3();
function yawOf(q) {
  _ax.set(0, 0, 1).applyQuaternion(q);
  if (_ax.x * _ax.x + _ax.z * _ax.z > 0.25) return Math.atan2(_ax.x, _ax.z);
  _ax.set(1, 0, 0).applyQuaternion(q);
  return Math.atan2(-_ax.z, _ax.x);
}

// A carryable's description for the engine (rigid.js add()). A ball defined for the simple
// physics (def.body) becomes a real ball with the same feel: bounce -> restitution, roll -> how
// fast its turning dies away, airDrag -> air, density (compared with water) -> mass.
function rigidDef(def, pos, rot) {
  const base = { id: def.id, pos, rot: rot || undefined, home: def.pos, sound: def.sound, upright: !!def.upright };
  if (def.rigid) return Object.assign(base, def.rigid, { pos, rot: rot || def.rigid.rot || undefined, sound: def.sound ?? def.rigid.sound });
  const b = Object.assign({}, BODY_DEFAULTS, def.body);
  return Object.assign(base, {
    shape: { sphere: b.radius }, density: b.density * 1000, restitution: b.bounce, friction: b.friction,
    angularDamping: b.roll, linearDamping: b.airDrag, gravity: b.gravity,
  });
}

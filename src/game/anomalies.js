// The hunting anomalies: things of the drowned city that are not the Understudy and still want you
// dead (design: docs/creatures.md). The scare director (hunt.js) sends one when an attack comes:
// which, by TUNING.hunt.attackKinds. Pure logic, no three.js: the figures, the sounds and the
// raycasts are src/actors/anomalies.js; tests/unit/anomalies.test.js tries every rule.
//
// Every one has a tell, so a death is never out of nowhere:
//   mannequin  a frozen performer that moves only while you are not looking at it. You hear it:
//              a wooden creak each time it starts moving, and again while it keeps coming.
//              Looking at it is enough to hold it (it has no reason to fear the lamp); turn your
//              back long enough and it is at your shoulder.
//   stagehand  a stagehand of the flies, crawling along whatever is above you, too fast. You hear
//              its knuckles ticking; when it is over you it stops, ticks once more (the windup)
//              and drops. Your lamp drives it back up into the dark.
//   risen      a frozen audience: every head turns to you at once (a murmur through the rows),
//              then one of them stands and follows. It walks while you watch, hurries when you
//              do not, and the lamp holds it still, like the Understudy.
// States: gone, tell (it shows itself, its sound plays), hunt, recoil (the stagehand driven off),
// windup, lunge, seize (it has you: the actor plays the death), leave (it gives up; gone the
// moment you are not looking).
import { TUNING } from '../tuning.js';
import { rng } from '../util.js';
import { vec, angleBetween, inBeam, pickAttacker } from './hunt.js';

export const ANOMALY_KINDS = ['mannequin', 'stagehand', 'risen'];
export const ANOMALY_STATES = ['gone', 'tell', 'hunt', 'recoil', 'windup', 'lunge', 'seize', 'leave'];
const { v3, sub, len, norm, addS } = vec;

export class AnomalyBrain {
  // kind: one of ANOMALY_KINDS; level: huntLevel(...) (its `anomaly` scales speed and windups);
  // T: TUNING.hunt.anomalies; C: TUNING.hunt.creature (the lamp's reach and cone)
  constructor({ kind, level = null, T = TUNING.hunt.anomalies, C = TUNING.hunt.creature, seed = 1914 } = {}) {
    if (!ANOMALY_KINDS.includes(kind)) throw new Error('no anomaly ' + kind);
    this.kind = kind; this.K = T[kind]; this.T = T; this.C = C; this.L = level;
    this.rnd = rng(seed);
    this.state = 'gone'; this.stateT = 0; this.t = 0;
    this.pos = v3(0, -1000, 0); this.vel = v3(); this.facing = v3(0, 0, -1);
    this.seen = false; this.inView = false; this.lit = false; this.still = true;
    this.moving = false; this.speed = 0; this.why = null; this.tickIn = 0;
    this.events = []; this.log = [];
  }

  get present() { return this.state !== 'gone'; }
  get dangerous() { return this.present && this.state !== 'leave' && this.state !== 'recoil'; }
  setLevel(L) { this.L = L; }

  // It appears at `at`; its tell plays now.
  begin(at) {
    this.pos = v3(at.x, at.y, at.z); this.vel = v3(); this.t = 0; this.why = null; this.still = true;
    this.events = [];
    this._set('tell');
    this.events.push({ type: 'tell', kind: this.kind });
    return this;
  }

  vanish() { if (this.state !== 'gone') { this.why = this.why || 'abort'; this._set('gone'); } }

  // One frame. s: the same senses as the Understudy's (UnderstudyBrain.update): eye, look, lamp,
  // fov, clear(a, b), swim(from, to), safe; and ceiling (optional, for the stagehand). Returns events: { type: 'state', from, to } |
  // { type: 'tell', kind } | { type: 'creak' } | { type: 'tick' } | { type: 'rise' } |
  // { type: 'stinger' } | { type: 'seize' } | { type: 'gone', why }.
  update(dt, s) {
    const K = this.K, T = this.T, L = this.L;
    this.events = [];
    this.stateT += dt; this.moving = false; this.speed = 0;
    if (this.state === 'gone') return this.events;
    if (!L) { this.vanish(); return this.events; }
    this.t += dt;
    const f = L.anomaly || 1, eye = s.eye, toEye = sub(eye, this.pos), dist = len(toEye);
    this.seen = s.clear ? s.clear(this.pos, eye) : true;
    this.inView = this.seen && angleBetween(s.look, sub(this.pos, eye)) < (s.fov || 0.75);
    this.lit = this.seen && inBeam(this.pos, s.lamp, this.C);
    if (this.state !== 'seize' && this.state !== 'leave') {
      if (this.t > T.life) { this._leave('timeout'); return this.events; }
      if (dist > T.goneDist) { this._leave('lost'); return this.events; }
      if (s.safe && this.state !== 'lunge') { this._leave('refuge'); return this.events; }
    }
    switch (this.state) {
      case 'tell':
        this._face(toEye);
        if (this.stateT >= K.tell) { if (this.kind === 'risen') this.events.push({ type: 'rise' }); this._set('hunt'); }
        break;
      case 'hunt':
        if (this.kind === 'mannequin') this._mannequin(dt, s, eye, toEye, dist, f);
        else if (this.kind === 'stagehand') this._stagehand(dt, s, eye, toEye, f);
        else this._risen(dt, s, toEye, dist, f);
        break;
      case 'recoil':
        // driven off by the light: away from you and up into the dark, then back to it
        this._move(dt, norm(addS(norm(sub(this.pos, eye)), v3(0, 1, 0), 0.8)), K.recoilSpeed * f, s);
        if (this.stateT >= K.recoil) this._set('hunt');
        break;
      case 'windup':
        this._face(toEye);
        if (this.kind === 'stagehand' && this.lit) { this._set('recoil'); this.events.push({ type: 'tick' }); break; }
        if (this.kind === 'risen' && this.lit) { this._set('hunt'); break; }
        if (this.stateT >= K.windup / f) { this._set('lunge'); this.vel = addS(v3(), norm(toEye), K.lungeSpeed * f); }
        break;
      case 'lunge': {
        // homing, but only so fast: a quick dodge sideways can still make it miss
        const want = norm(toEye), cur = this.vel.x || this.vel.y || this.vel.z ? norm(this.vel) : want;
        const ang = angleBetween(cur, want), k = Math.min(1, (K.lungeTurn * dt) / Math.max(ang, 1e-4));
        const before = dist;
        this._move(dt, norm(addS(cur, sub(want, cur), k)), K.lungeSpeed * f, s);
        const after = len(sub(eye, this.pos));
        if (after <= T.seize && !s.safe) { this._set('seize'); this.events.push({ type: 'seize' }); break; }
        if (this.stateT >= K.lungeTime || (after > before + 0.01 && this.stateT > 0.2)) this._set(this.kind === 'stagehand' ? 'recoil' : 'hunt');
        break;
      }
      case 'seize': this.vel = v3(); break;
      case 'leave':
        // it does not swim off: it is simply not there the next time you look
        if (!this.inView || this.stateT > 4) this._set('gone');
        break;
      default: break;
    }
    return this.events;
  }

  // Only while you are not looking. Seen, it holds, wherever it is.
  _mannequin(dt, s, eye, toEye, dist, f) {
    const K = this.K;
    if (this.inView) { this.still = true; return; }
    if (dist <= K.reach) { this._set('seize'); this.events.push({ type: 'seize' }); return; }
    if (this.still) { this.still = false; this.tickIn = K.creakEvery; this.events.push({ type: 'creak' }); }
    this.tickIn -= dt;
    if (this.tickIn <= 0) { this.tickIn = K.creakEvery; this.events.push({ type: 'creak' }); }
    this._move(dt, norm(toEye), K.speed * f, s);
  }

  // Along whatever is over you, ticking; over you, it stops and drops. The lamp drives it off.
  _stagehand(dt, s, eye, toEye, f) {
    const K = this.K;
    if (this.lit) { this._set('recoil'); this.events.push({ type: 'tick' }); return; }
    if (Math.hypot(toEye.x, toEye.z) <= K.drop && this.seen) { this._set('windup'); this.events.push({ type: 'tick' }, { type: 'stinger' }); return; }
    this.tickIn -= dt;
    if (this.tickIn <= 0) { this.tickIn = K.tickEvery; this.events.push({ type: 'tick' }); }
    // `above` over your head, or just under whatever is lower (s.ceiling: the height of the
    // nearest solid thing over you, from the actor's raycast)
    const above = s.ceiling != null ? Math.max(0.9, Math.min(K.above, s.ceiling - eye.y - 0.4)) : K.above;
    this._move(dt, norm(sub(v3(eye.x, eye.y + above, eye.z), this.pos)), K.speed * f, s);
    this._face(toEye);
  }

  // Walks while you watch, hurries when you do not; the lamp holds it.
  _risen(dt, s, toEye, dist, f) {
    const K = this.K;
    this._face(toEye);
    if (this.lit) return;
    if (dist <= K.lungeRange && this.seen) { this._set('windup'); this.events.push({ type: 'stinger' }); return; }
    this._move(dt, norm(toEye), (this.inView ? K.slow : K.speed) * f, s);
  }

  _leave(why) { this.why = why; this._set(this.inView ? 'leave' : 'gone'); }
  _face(dir) { const l = len(dir); if (l > 1e-4) this.facing = v3(dir.x / l, dir.y / l, dir.z / l); }
  _move(dt, dir, speed, s) {
    const to = addS(this.pos, dir, speed * dt);
    const got = s.swim ? s.swim(this.pos, to) : to;
    const d = sub(got, this.pos), moved = len(d);
    this.vel = dt > 0 ? v3(d.x / dt, d.y / dt, d.z / dt) : v3();
    this.pos = v3(got.x, got.y, got.z);
    this.moving = moved > 1e-4; this.speed = dt > 0 ? moved / dt : 0;
  }
  _set(to) {
    if (this.state === to) return;
    const from = this.state;
    this.state = to; this.stateT = 0;
    if (to === 'gone') this.events.push({ type: 'gone', why: this.why || 'gone' });
    this.events.push({ type: 'state', from, to });
    this.log.push({ from, to });
    if (this.log.length > 60) this.log.shift();
  }
}

// Which one an attack sends is the director's choice (pickAttacker in hunt.js); re-exported here.
export { pickAttacker };

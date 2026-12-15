// Keeping the room calm: how often we speak, and how much we listen to. Pure logic.
//
// The room lets a page send about 40 messages a second in all; we use far less (TUNING.coop.
// sendHz, and nothing while you stand still). What others send is untrusted: a page that waves
// a hundred times a second, or marks spots without pause, is shown at the normal pace and the
// rest is ignored.
import { TUNING } from '../tuning.js';

// A bucket that fills with `rate` tokens a second, holding at most `burst`. Each action takes
// one; with none left, the action waits (the caller drops it). Times in ms.
export class Gate {
  constructor(rate, burst = 1) { this.rate = rate; this.burst = burst; this.tokens = burst; this.at = null; }
  take(now) {
    if (this.at !== null) this.tokens = Math.min(this.burst, this.tokens + ((now - this.at) / 1000) * this.rate);
    this.at = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

// When to send our own presence. At most sendHz times a second, only when something changed,
// and once more after the last change: that last update repeats the place at a later time, so
// the others see you stop where you stopped instead of coasting on past it.
export class SendPacer {
  constructor(hz = TUNING.coop.sendHz) { this.interval = 1000 / hz; this.lastSent = -Infinity; this.dirty = false; this.rest = false; }
  // changed: anything to say since the last frame? now: our clock (ms). True = send now.
  tick(now, changed) {
    if (changed) this.dirty = true;
    if (now - this.lastSent < this.interval - 0.5) return false;
    if (this.dirty) { this.dirty = false; this.rest = true; this.lastSent = now; return true; }
    if (this.rest) { this.rest = false; this.lastSent = now; return true; }
    return false;
  }
  // something must go out at the next chance (a wave, a marked spot, a world change)
  urge() { this.dirty = true; }
}

// What we accept from one other player. Counters (waves, marked spots) seen for the first time
// only set where we start: someone arriving does not see waves that happened before they came.
export class PeerGuard {
  constructor() {
    const C = TUNING.coop;
    this.waveGate = new Gate(1 / C.waveEvery, 1);
    this.pingGate = new Gate(1 / C.pingEvery, 2);
    this.worldGate = new Gate(4, 12);     // world changes applied from this player
    this.wave = null; this.ping = null;
  }
  // A new wave to show? (n: their wave counter)
  acceptWave(n, now) {
    if (this.wave === null) { this.wave = n; return false; }
    if (n === this.wave) return false;
    this.wave = n;
    return this.waveGate.take(now);
  }
  // A new marked spot to show? (n: their spot counter; fresh: is it recent enough to be shown,
  // decided by the caller from its age). The first one seen counts when it is still fresh.
  acceptPing(n, fresh, now) {
    if (this.ping === n) return false;
    this.ping = n;
    return !!fresh && this.pingGate.take(now);
  }
  acceptWorld(now) { return this.worldGate.take(now); }
}

// The n entries nearest to (x, z) by `pos` ({x, z}), nearest first. Used to choose which other
// players get a figure when more than TUNING.coop.maxOthers are here.
export function nearest(list, n, x, z, pos = (e) => e) {
  return list.map((e) => { const p = pos(e); return [e, p ? (p.x - x) ** 2 + (p.z - z) ** 2 : Infinity]; })
    .sort((a, b) => a[1] - b[1]).slice(0, n).map((a) => a[0]);
}

// dynres.js: automatic resolution. When frames run long, draw fewer pixels; when there is room
// again, more. Pure arithmetic (no three.js, no page), so Node can test it (tests/unit/dynres.test.js).
//
// It only sees the real time between the frames the browser shows (requestAnimationFrame), the
// one number that includes everything: our JavaScript, the graphics card, the browser. From it:
//   - frames slower than the target for a moment: one level down (two if far too slow)
//   - frames on target for a while: one level up, as a try. If that level turns out too slow
//     again, back down, and the next try waits twice as long (up to a minute). So a computer
//     that sits just between two levels does not swap back and forth ("pumping"): it tries now
//     and then, quietly.
//   - single long frames (a hiccup, a tab switch) are not counted at all
//   - if a step down did not make frames faster, the pixels were not what made them slow (it is
//     the processor, not the graphics card): the step is undone and no new step down is taken
//     for a while, so the picture does not get blurry for nothing.
// The scale it gives is a share of the quality preset's own render scale (1 = as the preset says).
export const DYNRES = {
  levels: [1, 0.9, 0.8, 0.7, 0.6, 0.5],   // shares of the preset's scale (pixels: their squares)
  target: 1000 / 60,      // ms per frame aimed for: 60 frames a second
  slow: 1.2,              // smoothed frame time over target x this: too slow (under 50 a second)
  verySlow: 1.8,          // over target x this: two levels at once (under about 33 a second)
  good: 1.08,             // at most target x this: on target (a 60 Hz screen never shows less)
  downHold: 0.5,          // seconds too slow before a step down
  upHold: 4,              // seconds on target before the first try one level up
  settle: 1,              // seconds after a change during which nothing is judged
  backoff: 2,             // a failed try makes the next one wait this many times longer
  maxWait: 60,            // seconds at most between tries
  noGain: 0.93,           // a step down that left frames above this share of before did nothing
  noGainWait: 30,         // seconds without steps down after one that did nothing
  smooth: 0.12,           // weight of each new frame in the smoothed frame time
  spike: 250,             // ms: a longer frame is a hiccup, not a frame rate
};

export class DynRes {
  constructor(opts = {}) {
    this.o = Object.assign({}, DYNRES, opts);
    this.enabled = true;
    this.reset();
  }

  reset() {
    this.level = 0;
    this.avg = 0;               // smoothed ms per frame (0: nothing seen yet)
    this.slowT = 0; this.goodT = 0; this.settleT = 0;
    this.wait = this.o.upHold;  // seconds on target before the next try up
    this.trying = false;        // the current level is a try (just went up)
    this.dropFrom = 0;          // smoothed ms just before the last step down (0: none to check)
    this.blockDown = 0;         // seconds left without steps down
    this.noGainWait = 0;        // how long the last "a step down did nothing" blocked them
  }

  // The share of the preset's render scale to draw at right now.
  get scale() { return this.enabled ? this.o.levels[this.level] : 1; }

  setEnabled(on) {
    if (this.enabled === !!on) return false;
    this.enabled = !!on; this.reset();
    return true;
  }

  // ms: the real time since the previous shown frame. Returns true when the scale changed.
  push(ms) {
    const o = this.o;
    if (!this.enabled || !(ms > 0) || !Number.isFinite(ms) || ms > o.spike) return false;
    const sec = ms / 1000;
    this.avg = this.avg ? this.avg + (ms - this.avg) * o.smooth : ms;
    if (this.blockDown > 0) this.blockDown -= sec;
    if (this.settleT > 0) { this.settleT -= sec; return false; }
    const t = o.target, last = o.levels.length - 1;
    if (this.avg > t * o.slow) { this.slowT += sec; this.goodT = 0; }
    else {
      this.slowT = 0; this.dropFrom = 0;
      if (this.avg <= t * o.good) this.goodT += sec; else this.goodT = 0;
    }
    // a try up that held for as long as the first wait: it worked, the next try may come sooner
    if (this.trying && this.goodT >= o.upHold) { this.trying = false; this.wait = o.upHold; }
    if (this.slowT >= o.downHold) {
      // still slow after a step down had its time: if it did not help, undo it and leave the
      // resolution alone for a while (longer each time this happens)
      if (this.dropFrom && this.avg >= this.dropFrom * o.noGain) {
        this.dropFrom = 0; this.trying = false;
        this.blockDown = this.noGainWait = Math.min(8 * o.noGainWait, this.noGainWait ? this.noGainWait * o.backoff : o.noGainWait);
        return this._set(this.level - 1);
      }
      if (this.level < last && this.blockDown <= 0) {
        if (this.trying) { this.trying = false; this.wait = Math.min(o.maxWait, this.wait * o.backoff); }
        this.dropFrom = this.avg;
        return this._set(Math.min(last, this.level + (this.avg > t * o.verySlow ? 2 : 1)));
      }
    }
    if (this.goodT >= this.wait && this.level > 0) { this.trying = true; return this._set(this.level - 1); }
    return false;
  }

  _set(level) {
    level = Math.max(0, Math.min(this.o.levels.length - 1, level));
    if (level === this.level) return false;
    this.level = level;
    this.slowT = 0; this.goodT = 0; this.settleT = this.o.settle;
    this.avg = 0;   // judge the new size by its own frames only
    return true;
  }
}

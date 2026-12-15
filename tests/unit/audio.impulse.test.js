// The room echo worked out from the room: the great hall must ring for about 3.5 s, with a little
// pre-delay and early reflections, and the generated recording must really decay that way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomAcoustics, makeImpulse, underwaterImpulse, measureRT60, BANDS, biquad, filterInPlace } from '../../src/audio/impulse.js';
import { ZONE_SOUND, zoneSound } from '../../src/audio/zones.js';

const SR = 24000;     // enough for the bands up to 8 kHz, and quick
const hall = roomAcoustics(ZONE_SOUND.greatHall.acoustics);
const ir = makeImpulse(hall, SR, 5);

test('the great hall rings for about 3.5 s (stone and glass)', () => {
  assert.ok(hall.rtMid > 3.2 && hall.rtMid < 3.8, `RT60 ${hall.rtMid.toFixed(2)} s`);
  // highs die sooner than mids (the air and the soft things swallow them)
  const r = (f) => hall.rt[BANDS.indexOf(f)];
  assert.ok(r(4000) < r(1000) && r(8000) < r(4000));
  assert.ok(hall.preDelay >= 0.01 && hall.preDelay <= 0.04, 'a little pre-delay');
  assert.ok(hall.criticalDistance > 2 && hall.criticalDistance < 8, `critical distance ${hall.criticalDistance.toFixed(1)} m`);
});

test('the generated response decays at the designed rate', () => {
  for (const f of [500, 1000, 2000]) {
    const want = hall.rt[BANDS.indexOf(f)];
    for (const ch of ir.channels) {
      const got = measureRT60(ch, SR, f);
      assert.ok(Math.abs(got - want) / want < 0.2, `${f} Hz: measured ${got.toFixed(2)} s, designed ${want.toFixed(2)} s`);
    }
  }
  assert.ok(measureRT60(ir.channels[0], SR, 4000) < measureRT60(ir.channels[0], SR, 1000));
});

test('pre-delay, then early reflections, then the tail; no NaN, no clipping', () => {
  const [L, R] = ir.channels;
  for (const ch of [L, R]) {
    let bad = 0, peak = 0;
    for (const v of ch) { if (!Number.isFinite(v)) bad++; peak = Math.max(peak, Math.abs(v)); }
    assert.equal(bad, 0);
    assert.ok(peak < 0.5);
    // silence before the first echo
    const first = ch.findIndex((v) => Math.abs(v) > 1e-6);
    assert.ok(first / SR >= hall.preDelay * 0.9, `first sound at ${(first / SR * 1000).toFixed(1)} ms`);
  }
  assert.ok(hall.early.length >= 6, `${hall.early.length} early reflections`);
  assert.ok(hall.early[0].t > hall.preDelay && hall.early[0].t < 0.06);
  // left and right differ (a wide echo, not a mono one)
  let lr = 0, ll = 0, rr = 0; for (let i = 0; i < L.length; i++) { lr += L[i] * R[i]; ll += L[i] * L[i]; rr += R[i] * R[i]; }
  assert.ok(Math.abs(lr / Math.sqrt(ll * rr)) < 0.5);
});

// Energy in one octave band: the IR's, and white noise's (the same filter, so the two compare).
const bandEnergy = (x, f, from = 0, to = x.length) => {
  const k = biquad('bandpass', f, 1.0, SR), y = Float32Array.from(x);
  for (let i = 0; i < 3; i++) filterInPlace(y, k);
  let e = 0; for (let n = from; n < to; n++) e += y[n] * y[n];
  return e;
};
const white = (() => { let s = 1; const x = new Float32Array(SR * 4); for (let i = 0; i < x.length; i++) { s = (s * 16807) % 2147483647; x[i] = s / 1073741823.5 - 1; } return x; })();
const share = (f) => { let e = 0; for (const v of white) e += v * v; return bandEnergy(white, f) / e; };

test('the echo is as loud as the room makes it, and not boomy', () => {
  // at 1 kHz the echo carries the energy the room gives it (direct sound at 1 m = 1): 16 pi / R
  const g = bandEnergy(ir.channels[0], 1000) / share(1000);
  assert.ok(Math.abs(g - hall.reverbEnergy) / hall.reverbEnergy < 0.3, `echo energy at 1 kHz ${g.toFixed(4)} vs ${hall.reverbEnergy.toFixed(4)}`);
  // the low pitches ring longer, so they carry more echo, but per hertz only a few times more than
  // 2 kHz: a bass-heavy echo turns every footstep into a rumble that hangs in the hall
  const low = (bandEnergy(ir.channels[0], 250) / share(250)) / (bandEnergy(ir.channels[0], 2000) / share(2000));
  assert.ok(low > 1 && low < 4, `250 Hz vs 2 kHz, per hertz: ${low.toFixed(2)}`);
});

test('under water the echo is short and dark', () => {
  const u = underwaterImpulse(SR);
  assert.ok(u.length / SR < 1.2);
  const t = measureRT60(u.channels[0], SR, 500);
  assert.ok(t > 0.2 && t < 0.9, `RT60 ${t.toFixed(2)} s`);
});

test('a room nobody described still gets an echo from its walls', () => {
  const z = zoneSound({ name: 'somewhereNew', bounds: { min: { x: -5, y: 0, z: -4 }, max: { x: 5, y: 4, z: 4 } } });
  const ac = roomAcoustics(z.acoustics);
  assert.ok(ac.rtMid > 0.3 && ac.rtMid < 10);
  assert.ok(z.ambience.roomTone > 0);
  const small = makeImpulse(ac, SR, 2);
  assert.ok(small.length > 0 && small.channels[0].every(Number.isFinite));
});

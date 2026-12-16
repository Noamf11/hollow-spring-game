// The Kursaal's sound (docs/kursaal.md, "Sound"): a large warm echo of about 2.4 s in the
// auditorium, a drier and brighter foyer, the water slapping at the stage front, pigeons in the
// laylight and the fly tower, and the loops that belong to places (radio, organ pipe, winch).
// The parts that need a stand-in AudioContext (rooms switching, loops starting) are in
// audio.engine.test.js with the others.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomAcoustics, makeImpulse, measureRT60, BANDS } from '../../src/audio/impulse.js';
import { ZONE_SOUND, zoneSound } from '../../src/audio/zones.js';
import { Ambience } from '../../src/audio/ambience.js';
import { LOOPS, SOUNDS } from '../../src/audio/sounds.js';
import { rng } from '../../src/util.js';

const K = ZONE_SOUND.kursaal;
const hall = roomAcoustics(K.acoustics);
const room = (id) => K.rooms.find((r) => r.id === id);
const foyer = roomAcoustics(room('foyer').acoustics);
const band = (ac, f) => ac.rt[BANDS.indexOf(f)];

test('the auditorium rings for about 2.4 s, and warm: the lows ring longest', () => {
  assert.ok(Math.abs(hall.rtMid - 2.4) < 0.25, `RT60 ${hall.rtMid.toFixed(2)} s`);
  assert.ok(band(hall, 125) > 1.3 * band(hall, 1000), `125 Hz ${band(hall, 125).toFixed(2)} s, 1 kHz ${band(hall, 1000).toFixed(2)} s`);
  assert.ok(band(hall, 4000) < band(hall, 1000));
  // and the recording made from it really decays that way
  const SR = 24000, ir = makeImpulse(hall, SR, 5);
  const got = measureRT60(ir.channels[0], SR, 1000), want = band(hall, 1000);
  assert.ok(Math.abs(got - want) / want < 0.2, `1 kHz: measured ${got.toFixed(2)} s, designed ${want.toFixed(2)} s`);
});

test('the foyer is drier and brighter than the auditorium', () => {
  assert.ok(foyer.rtMid < hall.rtMid - 0.5 && foyer.rtMid > 1, `foyer ${foyer.rtMid.toFixed(2)} s, auditorium ${hall.rtMid.toFixed(2)} s`);
  const bright = (ac) => band(ac, 4000) / band(ac, 1000), warm = (ac) => band(ac, 125) / band(ac, 1000);
  assert.ok(bright(foyer) > bright(hall), `highs hold up: ${bright(foyer).toFixed(2)} vs ${bright(hall).toFixed(2)}`);
  assert.ok(warm(foyer) < warm(hall));
  // the stage manager's box is small and close
  assert.ok(roomAcoustics(room('smBox').acoustics).rtMid < 0.7);
});

test('the rooms are boxes that do not overlap, and the zone keeps its own echo for the rest', () => {
  const z = zoneSound({ name: 'kursaal' });
  assert.equal(z.acoustics, K.acoustics);
  const inside = (b, p) => p[0] >= b[0] && p[0] <= b[3] && p[1] >= b[1] && p[1] <= b[4] && p[2] >= b[2] && p[2] <= b[5];
  for (const r of K.rooms) { assert.equal(r.box.length, 6); assert.ok(r.box[0] < r.box[3] && r.box[1] < r.box[4] && r.box[2] < r.box[5], r.id); }
  const places = { foyer: [0, 1.6, -79], vestibule: [0, 1.6, -69], smBox: [-12, 2.2, -115], none: [-7.75, 0.2, -100] };
  for (const [want, p] of Object.entries(places)) {
    const hits = K.rooms.filter((r) => inside(r.box, p)).map((r) => r.id);
    assert.deepEqual(hits, want === 'none' ? [] : [want], `${want}: ${hits}`);
  }
});

// A stand-in engine that only writes down what the ambience asks it to play. (It makes no
// voices, so the steady loops, room tone and wind, are left out.)
function recorder() {
  const played = [];
  const eng = {
    R: rng(7), now: 0,
    play: (name, o) => { played.push({ name, ...o }); return { moveTo() {} }; },
    voice: () => null,
  };
  return { eng, played };
}
const stalls = { rect: () => ({ x0: -12, z0: -113, x1: 12, z1: -87.02 }), surfaceY: () => -0.25, floorY: () => -2.2 };

test('the ambience: water slaps along the stage front, drips fall in the stalls, pigeons coo and fly where they live', () => {
  const { eng, played } = recorder();
  const a = new Ambience(eng, K.ambience, stalls, { first: { pigeon: 5, coo: 3, vault: 2 } });
  a.start(0); a.schedule(600);
  const of = (n) => played.filter((p) => p.name === n);
  const slaps = of('slap');
  assert.ok(slaps.length > 40, `${slaps.length} slaps in 10 minutes`);
  for (const s of slaps) assert.ok(Math.abs(s.pos[2] + 112.9) < 1e-9 && s.pos[0] >= -6.4 && s.pos[0] <= 6.4 && s.pos[1] === -0.25, JSON.stringify(s.pos));
  assert.equal(of('lap').length, 0, 'the stage front slaps; nothing laps elsewhere');
  const drips = of('drip');
  assert.ok(drips.length > 30, `${drips.length} drips`);
  for (const d of drips) assert.ok(d.pos[0] > -12 && d.pos[0] < 12 && d.pos[2] > -113 && d.pos[2] < -87 && !d.hard);
  const inPlace = (p) => K.ambience.pigeon.places.some((b) => p[0] >= b.x[0] && p[0] <= b.x[1] && p[1] >= b.y[0] && p[1] <= b.y[1] && p[2] >= b.z[0] && p[2] <= b.z[1]);
  const coos = of('coo'), flights = of('pigeon');
  assert.ok(coos.length >= 15 && flights.length >= 4, `${coos.length} coos, ${flights.length} take-offs`);
  for (const p of [...coos, ...flights]) assert.ok(inPlace(p.pos), JSON.stringify(p.pos));
  // both places are used: up in the laylight and in the fly tower
  assert.ok(coos.some((c) => c.pos[2] > -103) && coos.some((c) => c.pos[2] < -114));
  assert.ok(of('vaultTick').length > 10, 'the laylight frame ticks');
});

test('the great hall\'s ambience is unchanged by the new options (same rim, same pigeon box)', () => {
  const { eng, played } = recorder();
  const H = ZONE_SOUND.greatHall.ambience;
  const pool = { rect: () => ({ x0: -6, z0: -13, x1: 6, z1: 13 }), surfaceY: () => -1.15, floorY: () => -2.4 };
  const a = new Ambience(eng, H, pool); a.start(0); a.schedule(400);
  const laps = played.filter((p) => p.name === 'lap');
  assert.ok(laps.length > 20);
  for (const l of laps) assert.ok(Math.abs(Math.abs(l.pos[0]) - 5.85) < 1e-9 || Math.abs(Math.abs(l.pos[2]) - 12.85) < 1e-9, 'on the rim');
  assert.equal(played.filter((p) => p.name === 'coo').length, 0, 'no cooing in the hall');
});

test('the Kursaal\'s loops and one-shots exist', () => {
  for (const L of K.loops) assert.ok(LOOPS[L.sound], L.sound);
  for (const n of ['page', 'fuse', 'ratchet', 'curtainStop', 'organKey', 'organNote', 'coo', 'slap']) assert.ok(SOUNDS[n], n);
  const flags = new Set(), flag = (n) => flags.has(n);
  const on = (id, game = null) => !!K.loops.find((l) => l.id === id).when(flag, {}, game);
  assert.ok(on('radio'), 'the radio is always on');
  assert.ok(!on('organPipe')); flags.add('kursaal.curtainUp'); assert.ok(on('organPipe'), 'the pipe breathes once the curtain is up');
  assert.ok(!on('winch', { play: { holding: null } }) && !on('winch', null));
  assert.ok(on('winch', { play: { holding: { id: 'kursaal.winch' } } }));
  assert.ok(!on('winch', { play: { holding: { id: 'greatHall.valve' } } }));
});

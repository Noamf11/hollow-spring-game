// Browser test of the sound, in two parts.
//
// 1. Every sound rendered into a file. The game's own sound code runs in the browser on an
//    OfflineAudioContext (which computes sound as fast as it can instead of playing it) with the
//    hall's echo, the limiter and all: each footstep surface, splashes, every one-shot, 20 s of
//    ambience, the pour, the lamp hum, under water, and 30 s of music across the loop's
//    cross-fade; then the Kursaal's sounds in its own echo (the organ, its breathing pipe, the
//    winch, the fuse and the radio in the stage manager's box, a score page, the slap at the stage
//    front, pigeons, 20 s of the flooded stalls' ambience; files named k_*). Each is checked: not silent, and its peak below -1 dBFS; the raw mix (before the
//    limiter) must already stay below 0 dBFS, so no single sound leans on the limiter.
//    WAV files and spectrograms (pictures of the sound: time left to right, pitch bottom to top,
//    loudness as colour) go to shots/audio/.
// 2. The live game: nothing sounds or warns before the first click; a real click starts sound;
//    the listener follows the camera; the music file loads and loops; one-shots let go of their
//    voices; the pour, lamp hum, menus, settings and under water all react; the output never
//    passes -1 dBFS even with 40 sounds at once; and the console stays clean.
//
//   node tests/e2e/audio.js [--port 8144] [--out shots/audio] [--only live|render]
// Fails (exit code 1) on any broken check or any console error or warning.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

// A spectrogram per WAV: time left to right, pitch bottom to top on a log scale (40 Hz to
// 16 kHz), loudness as colour (dark violet quiet, yellow loud). Above it, the peak level over time
// with a line at -1 dBFS. Plus contact.png: all of them on one sheet.
const SPECTROGRAM = String.raw`
import sys, os, wave, numpy as np
from PIL import Image, ImageDraw
out, names = sys.argv[1], sys.argv[2:]
W, H, TOP = 900, 300, 70
def cmap(x):
    stops = np.array([[0,0,4],[40,11,84],[101,21,110],[159,42,99],[212,72,66],[245,125,21],[250,193,39],[252,255,164]], float)
    x = np.clip(x, 0, 1) * (len(stops) - 1); i = np.minimum(x.astype(int), len(stops) - 2); f = (x - i)[..., None]
    return (stops[i] * (1 - f) + stops[i + 1] * f).astype(np.uint8)
def read(p):
    w = wave.open(p); sr = w.getframerate(); ch = w.getnchannels(); a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    return a.reshape(-1, ch).mean(axis=1), np.abs(a).max(), sr
def picture(name):
    x, peak, sr = read(os.path.join(out, name + '.wav'))
    n = 2048; hop = max(64, len(x) // W); win = np.hanning(n); cols = []
    for c in range(W):
        s = c * hop; seg = x[s:s + n]
        if len(seg) < n: seg = np.pad(seg, (0, n - len(seg)))
        cols.append(np.abs(np.fft.rfft(seg * win)) / (n / 4))
    S = 20 * np.log10(np.array(cols).T + 1e-9)
    fr = np.fft.rfftfreq(n, 1 / sr); ys = np.geomspace(40, min(16000, sr / 2), H)
    img = np.array([np.interp(ys, fr, S[:, c]) for c in range(W)]).T[::-1]
    rgb = cmap((img + 100) / 90)
    full = Image.new('RGB', (W + 60, H + TOP + 30), (18, 16, 22)); full.paste(Image.fromarray(rgb), (50, TOP)); d = ImageDraw.Draw(full)
    env = [np.abs(x[c * hop:(c + 1) * hop]).max() if len(x[c * hop:(c + 1) * hop]) else 0 for c in range(W)]
    yof = lambda v: TOP - 6 - (max(-60, 20 * np.log10(v + 1e-9)) + 60) / 60 * (TOP - 22)
    d.line([(50, yof(10 ** (-1 / 20))), (50 + W, yof(10 ** (-1 / 20)))], fill=(200, 60, 60))
    d.line([(50 + c, yof(e)) for c, e in enumerate(env)], fill=(230, 220, 200))
    d.text((52, 2), '%s   peak %.1f dBFS   %.1f s   (red line: -1 dBFS)' % (name, 20 * np.log10(peak + 1e-9), len(x) / sr), fill=(240, 240, 240))
    for f in [100, 300, 1000, 3000, 10000]:
        y = TOP + H - 1 - int(np.log(f / 40) / np.log(ys[-1] / 40) * (H - 1)); d.line([(44, y), (50, y)], fill=(200, 200, 200)); d.text((2, y - 6), ('%dk' % (f // 1000)) if f >= 1000 else str(f), fill=(200, 200, 200))
    secs = len(x) / sr; step = 1 if secs <= 12 else 5
    for s in np.arange(0, secs, step):
        X = 50 + int(s * sr / hop); d.line([(X, TOP + H), (X, TOP + H + 5)], fill=(200, 200, 200)); d.text((X + 2, TOP + H + 8), '%gs' % s, fill=(200, 200, 200))
    full.save(os.path.join(out, name + '.png'))
    return full
pics = [picture(n) for n in names]
cw, ch = pics[0].width // 2, pics[0].height // 2; cols = 4; rows = (len(pics) + cols - 1) // cols
sheet = Image.new('RGB', (cw * cols, ch * rows), (0, 0, 0))
for i, p in enumerate(pics): sheet.paste(p.resize((cw, ch)), ((i % cols) * cw, (i // cols) * ch))
sheet.save(os.path.join(out, 'contact.png'))
`;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; };
const port = Number(arg('port', 8144)), out = path.resolve(root, arg('out', 'shots/audio')), only = arg('only', 'all');
fs.mkdirSync(out, { recursive: true });

const server = spawn(process.execPath, [path.join(root, 'tools/serve.js'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch({ args: ['--use-gl=angle', (process.env.HS_ANGLE || '--use-angle=swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver Message/.test(t) && (m.type() === 'error' || m.type() === 'warning')) logs.push(`[${m.type()}] ${t}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
await page.goto(`http://127.0.0.1:${port}/?test=1&q=low&gi=0&w=640&h=360`);
await page.waitForFunction(() => window.__game && (window.__game.ready || window.__game.failed), null, { timeout: 180000 });

let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? '   ' + detail : ''}`); if (!ok) failed++; };
const ev = (fn, a) => page.evaluate(fn, a);
const db = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const fmt = (x) => (Number.isFinite(x) ? x.toFixed(1).padStart(6) : '  -inf');

// ------------------------------------------------------------------ 1. rendered sounds
const rows = [];
if (only !== 'live') {
  // helpers living in the page: render a scene of sounds, measure it, pack it as a WAV
  await ev(async () => {
    const [{ SoundEngine }, { Ambience }, { Music }, { LOOPS }, { ZONE_SOUND }, { HUM }] = await Promise.all(['engine', 'ambience', 'music', 'sounds', 'zones', 'audio'].map((m) => import(`/src/audio/${m}.js`)));
    const SR = 48000, HALL = ZONE_SOUND.greatHall;
    const EAR = [-7.6, 1.62, 6];                 // the listener: on the pool's west side, facing north
    const front = (dx, dy, dz) => [EAR[0] + dx, EAR[1] + dy, EAR[2] + dz];
    const pool = HALL.ambience && { rect: () => ({ x0: -6, z0: -13, x1: 6, z1: 13 }), surfaceY: () => -1.15, floorY: () => -2.4 };
    let music = null;
    // peak, rms, and the loudness as an ear judges it: the level of each 0.4 s (the loudest such
    // moment, and the level the sound stays under 95 % of the time)
    const stats = (buf) => {
      let peak = 0, sum = 0, n = 0, bad = 0;
      for (let c = 0; c < buf.numberOfChannels; c++) for (const v of buf.getChannelData(c)) { if (!Number.isFinite(v)) bad++; const a = Math.abs(v); if (a > peak) peak = a; sum += v * v; n++; }
      const w = Math.round(buf.sampleRate * 0.4), hop = Math.round(buf.sampleRate * 0.1), mom = [];
      const ch = [...Array(buf.numberOfChannels)].map((_, c) => buf.getChannelData(c));
      for (let s = 0; s + w <= buf.length; s += hop) { let e = 0; for (const d of ch) for (let i = s; i < s + w; i++) e += d[i] * d[i]; mom.push(Math.sqrt(e / (w * ch.length))); }
      mom.sort((a, b) => a - b);
      return { peak, rms: Math.sqrt(sum / n), bad, loud: mom[mom.length - 1] || 0, loud95: mom[Math.floor((mom.length - 1) * 0.95)] || 0 };
    };
    const wav = (buf) => {
      const ch = buf.numberOfChannels, len = buf.length, data = new DataView(new ArrayBuffer(44 + len * ch * 2));
      const str = (o, s) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
      str(0, 'RIFF'); data.setUint32(4, 36 + len * ch * 2, true); str(8, 'WAVEfmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true);
      data.setUint16(22, ch, true); data.setUint32(24, buf.sampleRate, true); data.setUint32(28, buf.sampleRate * ch * 2, true); data.setUint16(32, ch * 2, true); data.setUint16(34, 16, true);
      str(36, 'data'); data.setUint32(40, len * ch * 2, true);
      const cs = [...Array(ch)].map((_, c) => buf.getChannelData(c));
      for (let i = 0, o = 44; i < len; i++) for (let c = 0; c < ch; c++, o += 2) data.setInt16(o, Math.max(-32768, Math.min(32767, Math.round(cs[c][i] * 32767))), true);
      const bytes = new Uint8Array(data.buffer); let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(s);
    };
    // One render. `scene(eng, ctx)` schedules the sounds. With raw = true there is no limiter.
    const once = async (dur, scene, raw) => {
      const ctx = new OfflineAudioContext(2, Math.ceil(dur * SR), SR);
      const eng = new SoundEngine(ctx, { seed: 17, limiter: !raw, room: HALL.acoustics });
      eng.setListener(EAR, [0, 0, -1], [0, 1, 0]);
      eng.setLevels({ volume: 1, music: 0.6 });
      await scene(eng, ctx);
      const buf = await ctx.startRendering();
      return { buf, voicesLeft: eng.voices.size };
    };
    // Without python: a small spectrogram drawn on a canvas (log pitch scale, loudness as colour).
    window.__spectrogram = (b64) => {
      const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i);
      const dv = new DataView(u.buffer), ch = dv.getUint16(22, true), sr = dv.getUint32(24, true), n = (u.length - 44) / 2 / ch, x = new Float32Array(n);
      for (let i = 0; i < n; i++) { let s = 0; for (let c = 0; c < ch; c++) s += dv.getInt16(44 + (i * ch + c) * 2, true); x[i] = s / ch / 32768; }
      const W = 900, H = 300, N = 2048, hop = Math.max(64, Math.floor(n / W)), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const g = cv.getContext('2d'), img = g.createImageData(W, H), re = new Float32Array(N), im = new Float32Array(N);
      for (let c = 0; c < W; c++) {
        for (let i = 0; i < N; i++) { const v = x[c * hop + i] || 0; re[i] = v * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); im[i] = 0; }
        for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
        for (let len = 2; len <= N; len <<= 1) { const a = -2 * Math.PI / len; for (let i = 0; i < N; i += len) for (let k = 0; k < len / 2; k++) { const wr = Math.cos(a * k), wi = Math.sin(a * k), p = i + k, q = p + len / 2, tr = re[q] * wr - im[q] * wi, ti = re[q] * wi + im[q] * wr; re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; } }
        for (let y = 0; y < H; y++) {
          const f = 40 * Math.pow(Math.min(16000, sr / 2) / 40, 1 - y / (H - 1)), k = Math.round(f / sr * N), m = Math.hypot(re[k], im[k]) / (N / 4);
          const v = Math.max(0, Math.min(1, (20 * Math.log10(m + 1e-9) + 100) / 90)), o = (y * W + c) * 4;
          img.data[o] = 255 * Math.min(1, v * 1.6); img.data[o + 1] = 255 * Math.max(0, v * 1.4 - 0.4); img.data[o + 2] = 255 * (v < 0.5 ? v * 1.4 : 1.4 - v * 1.4); img.data[o + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
      return cv.toDataURL('image/png');
    };
    window.__audioRender = async (name, dur, sceneName, opts = {}) => {
      const scene = window.__scenes[sceneName];
      const a = await once(dur, scene, false), b = opts.raw === false ? null : await once(dur, scene, true);
      return { name, dur, final: stats(a.buf), raw: b ? stats(b.buf) : null, wav: wav(a.buf) };
    };
    const S = (window.__scenes = {});
    for (const surf of ['floorStone', 'marble', 'tileTeal', 'black', 'brass', 'iron', 'wood', 'leafDry', 'water']) {
      // four walking steps, four sprinting, three creeping, then a landing from a jump
      S['step_' + surf] = (eng) => {
        let t = 0.2;
        for (let i = 0; i < 4; i++, t += 0.5) eng.footstep(surf, 3.3, { at: t });
        for (let i = 0; i < 4; i++, t += 0.32) eng.footstep(surf, 5.8, { at: t });
        t += 0.3;
        for (let i = 0; i < 3; i++, t += 0.75) eng.footstep(surf, 1.7, { at: t });
        eng.land(surf, 0.85, { at: t + 0.4 });
      };
    }
    S.splash = (eng) => { eng.splash(front(1, -2.7, -3), 0.15, { at: 0.2 }); eng.splash(front(1, -2.7, -3), 0.6, { at: 2.4 }); eng.splash(front(1, -2.7, -3), 1.8, { at: 4.8 }); };
    const P = front(1.2, -0.6, -2.5);
    const one = (name, o = {}) => (eng) => { eng.play(name, Object.assign({ pos: P, at: 0.2 }, o)); };
    S.click = one('click', { pos: null }); S.ui = one('ui', { pos: null }); S.door = one('door'); S.pickup = one('pickup'); S.throw = one('throw');
    S.token = one('token', { n: 1, total: 8 });
    S.token_last = one('token', { n: 8, total: 8 });
    S.tokens_all = (eng) => { for (let n = 1; n <= 8; n++) eng.play('token', { pos: P, at: 0.2 + (n - 1) * 1.6, n, total: 8, volume: 0.9 }); };
    S.bounce = (eng) => { let t = 0.2, g = 0.45; for (const k of [1, 0.75, 0.55, 0.4, 0.28, 0.18]) { eng.play('bounce', { pos: front(1.2, -1.5, -2.5), at: t, volume: k }); t += g; g *= 0.72; } };
    S.bounceSoft = (eng) => { let t = 0.2, g = 0.7; for (const k of [1, 0.7, 0.45, 0.3]) { eng.play('bounceSoft', { pos: front(1.2, -1.4, -2.5), at: t, volume: k }); t += g; g *= 0.7; } };
    S.clank = (eng) => { eng.play('clank', { pos: P, at: 0.2, volume: 0.8 }); eng.play('clank', { pos: P, at: 1.6, volume: 1 }); };
    S.creak = (eng) => { for (let i = 0; i < 9; i++) eng.play('creak', { pos: P, at: 0.2 + i * 0.178, volume: 0.5 }); };
    S.valve = one('valve'); S.switch = one('switch', { volume: 0.9 });
    // the quiet life of the hall, with the swifts, the pigeon and the vault asked to come early
    S.ambience = (eng) => { const a = new Ambience(eng, HALL.ambience, pool, { first: { vault: 3, swifts: 7.5, pigeon: 13 } }); a.start(0); a.schedule(20); };
    S.amb_drips = (eng) => { for (let i = 0; i < 5; i++) eng.play('drip', { pos: [-2 + i, -1.15, -2 - i * 1.5], at: 0.2 + i * 0.9 }); };
    S.amb_vault = (eng) => { for (let i = 0; i < 4; i++) eng.play('vaultTick', { pos: [-3 + i, 13, 0], at: 0.2 + i * 0.6 }); };
    S.amb_swifts = (eng) => { const a = new Ambience(eng, HALL.ambience, pool); a.started = true; a._swifts(0.2); };
    S.amb_pigeon = (eng) => { const a = new Ambience(eng, HALL.ambience, pool); a.started = true; a._pigeon(0.2); };
    S.amb_lap = (eng) => { for (let i = 0; i < 3; i++) eng.play('lap', { pos: [-5.85, -1.15, 4 - i * 2], at: 0.2 + i * 1.4 }); };
    S.amb_wind = (eng) => { const a = new Ambience(eng, { wind: HALL.ambience.wind }, pool); a.start(0); a.schedule(10); };
    S.amb_room = (eng) => { const a = new Ambience(eng, { roomTone: 1 }, pool); a.start(0); a.schedule(8); };
    S.pour = (eng) => { const v = eng.voice({ pos: [-3.2, -0.34, -12.98], at: 0 }); LOOPS.pour(v); v.stop(3, 7); };
    S.fountain = (eng) => { const v = eng.voice({ bus: 'ambience', pos: [0, 1.1, -18.95], at: 0 }); LOOPS.trickle(v); v.stop(2, 6); };
    S.lamp_hum = (eng) => { const v = eng.voice({ bus: 'ambience', pos: front(0.8, 1.6, -1), wet: 0.2, falloff: { model: 'exponential', rolloff: 2 }, at: 0 }); const c = LOOPS.hum(v); c.level.setValueAtTime(HUM.level, 0.5); c.level.setValueAtTime(HUM.level * 0.2, 2.6); c.level.setValueAtTime(HUM.level, 2.7); v.stop(1, 5); };
    // under water from 2.5 s: muffled drips and a splash, the pressure hum, bubbles
    S.underwater = (eng) => {
      const a = new Ambience(eng, Object.assign({}, HALL.ambience, { swifts: null, pigeon: null }), pool, { first: { vault: 1 } }); a.start(0); a.schedule(10);
      eng.splash(front(1, -2.7, -3), 0.8, { at: 1.2 });
      eng.setUnderwater(true, 2.5);
      const p = eng.voice({ bus: 'sfx', wet: 0, at: 2.5 }); LOOPS.pressure(p); p.stop(0.5, 9.5);
      for (let t = 3.2; t < 9.5; t += 1.6) eng.play('bubbles', { at: t, pan: Math.sin(t) * 0.5 });
      eng.splash(front(1, -2.7, -3), 1.2, { at: 5.5 });
    };
    // 30 s of music starting 15 s before the file's end: the cross-fade to its beginning is at 12 s
    S.music = async (eng, ctx) => {
      if (!music) { const r = await fetch('/assets/audio/music_hall.mp3'); music = await new OfflineAudioContext(2, 1, 24000).decodeAudioData(await r.arrayBuffer()); }
      const m = new Music(eng); m.setBed(music); m.start(0, { offset: music.duration - 15, fadeIn: 0.5, bellsAt: 2 }); m.schedule(30);
    };
    // the worst moment: forty sounds within half a second
    S.pileup = (eng) => {
      const names = ['clank', 'bounce', 'bounceSoft', 'switch', 'valve', 'token', 'door', 'pickup', 'throw', 'creak'];
      for (let i = 0; i < 40; i++) {
        const t = 0.1 + (i % 10) * 0.05, n = names[i % names.length];
        if (i % 4 === 0) eng.splash(front((i % 3) - 1, -2.7, -2), 2, { at: t }); else if (i % 4 === 1) eng.footstep('iron', 5.8, { at: t }); else eng.play(n, { pos: front((i % 5) - 2, 0, -1.5), at: t + 0.003 * i });
      }
    };
    // ---- the Kursaal, in its own echo (the auditorium's, or the stage manager's box's)
    const KS = ZONE_SOUND.kursaal, kroom = (id) => KS.rooms.find((r) => r.id === id).acoustics;
    const inK = (ear, fwd, room, fn) => (eng, ctx) => { eng.setRoom(room || KS.acoustics); eng.setListener(ear, fwd, [0, 1, 0]); return fn(eng, ctx); };
    const STAGE = [5, 2.22, -119.5], SMB = [-11.6, 2.22, -115.2];          // on the stage before the organ; in the stage manager's box
    const kloop = (name, pos, dur, o = {}) => (eng) => { const v = eng.voice(Object.assign({ bus: 'ambience', pos, at: 0 }, o)); LOOPS[name](v); v.stop(1, dur); };
    S.k_organ = inK(STAGE, [0, 0, -1], null, (eng) => {
      eng.play('organKey', { pos: [6.95, 1.4, -122.77], at: 0.2 });                  // the dead key, before the curtain is up
      eng.play('organKey', { pos: [6.95, 1.4, -122.77], at: 1.4 });
      eng.play('organNote', { pos: [0, 4.8, -126.9], at: 1.4 });                     // the one key that sounds
    });
    S.k_organPipe = inK(STAGE, [0, 0, -1], null, kloop('organPipe', [0, 4.8, -126.9], 13));
    S.k_fuse = inK(SMB, [1, 0, 0], kroom('smBox'), (eng) => {
      eng.play('pickup', { pos: [-10.92, 1.48, -115.42], at: 0.2 });
      eng.play('fuse', { pos: [-13.16, 2.42, -115.08], at: 1.0, volume: 1 });          // into the cabinet's clips
      eng.play('fuse', { pos: [-11.3, 0.62, -115.3], at: 2.0, volume: 0.4 });          // dropped on the boards
    });
    S.k_radio = inK(SMB, [1, 0, 0], kroom('smBox'), kloop('radio', KS.loops[0].pos, 6, { wet: 0.3, falloff: KS.loops[0].falloff }));
    // the winch: the motor runs while E is held, the ratchet clicks, and at the top the curtain stops
    S.k_winch = inK([-8.9, 2.22, -115.6], [0, 0, 1], null, (eng) => {
      const v = eng.voice({ bus: 'sfx', pos: [-8.85, 1.3, -114.3], at: 0.2 }); LOOPS.winch(v); v.stop(0.3, 4.2);
      for (let t = 0.3; t < 4.2; t += 0.15) eng.play('ratchet', { pos: [-9.15, 1.52, -114.3], at: t, volume: 0.7 });
      eng.play('curtainStop', { pos: [0, 10.5, -114.12], at: 4.2 });
    });
    S.k_page = inK([-1.6, -2.6, -110.3], [0, -1, 0.0001], null, one('page', { pos: [-1.6, -4.185, -110.45] }));
    S.k_slap = inK([0, 0.2, -110], [0, 0, -1], null, (eng) => { for (let i = 0; i < 4; i++) eng.play('slap', { pos: [-3 + i * 2, -0.25, -112.9], at: 0.2 + i * 1.5 }); });
    S.k_coo = inK([0, 18, -120], [0, 0, -1], null, (eng) => { for (let i = 0; i < 3; i++) eng.play('coo', { pos: [2, 20, -122], at: 0.2 + i * 1.6, pitch: 1 }); });
    // twenty seconds swimming in the stalls: drips, the slap at the stage front, the laylight's
    // wind and frame, a pigeon taking off and cooing, the room tone, all in the auditorium's echo
    S.k_ambience = inK([-4, 0.2, -108], [0, 0, -1], null, (eng) => {
      const stalls = { rect: () => ({ x0: -12, z0: -113, x1: 12, z1: -87.02 }), surfaceY: () => -0.25, floorY: () => -2.2 };
      const a = new Ambience(eng, KS.ambience, stalls, { first: { vault: 3, pigeon: 9, coo: 5 } }); a.start(0); a.schedule(20);
    });
  });
  const plan = [
    ...['floorStone', 'marble', 'tileTeal', 'black', 'brass', 'iron', 'wood', 'leafDry', 'water'].map((s) => ['step_' + s, 9.5]),
    ['splash', 9], ['click', 2.5], ['ui', 1.5], ['door', 5], ['token', 5], ['token_last', 6.5], ['tokens_all', 15.5], ['pickup', 2.5], ['throw', 2.5],
    ['bounce', 4], ['bounceSoft', 4], ['clank', 5], ['creak', 4.5], ['valve', 8], ['switch', 6],
    ['ambience', 20], ['amb_drips', 7.5], ['amb_vault', 6], ['amb_swifts', 9], ['amb_pigeon', 6], ['amb_lap', 6.5], ['amb_wind', 10], ['amb_room', 8],
    ['pour', 10], ['fountain', 8], ['lamp_hum', 6], ['underwater', 10], ['music', 30], ['pileup', 6],
    ['k_organ', 6], ['k_organPipe', 14], ['k_fuse', 3.5], ['k_radio', 7], ['k_winch', 9], ['k_page', 3], ['k_slap', 7.5], ['k_coo', 6], ['k_ambience', 20],
  ];
  const t0 = Date.now();
  for (const [name, dur] of plan) {
    const r = await ev(([n, d]) => window.__audioRender(n, d, n), [name, dur]);
    fs.writeFileSync(path.join(out, name + '.wav'), Buffer.from(r.wav, 'base64'));
    rows.push(r);
    const fp = db(r.final.peak), rp = r.raw ? db(r.raw.peak) : NaN, rms = db(r.final.rms);
    const loud = fp > -50 && rms > -75;
    const ok = loud && fp < -1 && r.final.bad === 0 && (!r.raw || rp < 0 || name === 'pileup');
    check(ok, `${name.padEnd(16)} peak ${fmt(fp)} dBFS  (raw ${fmt(rp)})  rms ${fmt(rms)}  loudest 0.4 s ${fmt(db(r.final.loud))}`, !loud ? 'SILENT' : fp >= -1 ? 'TOO LOUD' : r.final.bad ? 'NaN' : rp >= 0 && name !== 'pileup' ? 'raw mix clips' : '');
  }
  console.log(`rendered ${plan.length} files in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  // The mix. The music is a bed under the hall: most of the time (95 %) quieter than the hall's
  // small events (a drip, a tick of the vault) at their loudest, and far under the main reward.
  const L = (n, k = 'loud') => db(rows.find((r) => r.name === n).final[k]);
  const bal = { music: L('music', 'loud95'), drips: L('amb_drips'), ambience: L('ambience'), steps: L('step_floorStone'), token: L('token') };
  console.log('balance (loudest 0.4 s, dBFS):', Object.entries(bal).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '));
  check(bal.music < bal.drips && bal.music < bal.ambience && bal.token > bal.music + 6 && bal.token > bal.steps + 6, 'the music sits under the hall; the token rings out over everything');
}

// ------------------------------------------------------------------ 2. the live game
if (only !== 'render') {
  // A new game starts in the Kursaal; the live checks below are the great hall's (its fountain,
  // pour and lamps), so go there first. The Kursaal's own come at the end.
  await ev(() => __game.go('greatHall'));
  // before any click: the play layer makes sounds, nothing is heard, nothing is created
  const pre = await ev(() => {
    const G = __game.game;
    G.play.use('greatHall.lampSwitch'); __game.step(3);
    G.audio.footstep('marble', 3.3); G.audio.splash(0, -1, 0, 1); G.audio.setUnderwater(true); G.audio.setUnderwater(false);
    return { ctx: G.audio.ctx === null, started: G.audio.started };
  });
  check(pre.ctx && !pre.started, 'no sound and no AudioContext before the first click');
  check(logs.length === 0, 'and no warnings', logs.join(' | '));
  // a real click, as on the title screen's Begin button
  await ev(() => { window.addEventListener('click', () => __game.game.start(), { once: true }); });
  await page.mouse.click(320, 180);
  await page.waitForTimeout(600);
  const live = await ev(() => { const a = __game.game.audio; __game.step(2); return { started: a.started, state: a.ctx && a.ctx.state, room: !!(a.engine && a.engine.rooms[a.engine.roomIndex].conv.buffer), amb: !!(a.ambience && a.ambience.started), fountain: a.loops.has('fountain'), voices: a.engine ? a.engine.voices.size : -1 }; });
  check(live.started && live.state === 'running', 'a click starts the sound', JSON.stringify(live));
  check(live.room && live.amb && live.fountain, 'the hall echo, its ambience and the fountain are running', `${live.voices} voices`);
  // the listener follows the camera
  const lis = await ev(() => { __game.look([3, 1.62, -7], [-10, 1.62, -7]); __game.step(1); const L = __game.game.audio.ctx.listener; return [L.positionX.value, L.positionY.value, L.positionZ.value, L.forwardX.value, L.forwardZ.value]; });
  check(Math.abs(lis[0] - 3) < 1e-3 && Math.abs(lis[2] + 7) < 1e-3 && lis[3] < -0.99, 'the listener follows the camera', lis.map((x) => x.toFixed(2)).join(' '));
  // the music file loads (decoded small) and plays
  // (the wait is printed: it grows a lot when other browsers share the processor)
  const waited = Date.now();
  await page.waitForFunction(() => __game.game.audio.music && __game.game.audio.music.bed, null, { timeout: 90000 }).catch(() => {});
  const mus = await ev(() => { const m = __game.game.audio.music; __game.step(1); return m.bed ? { dur: m.bed.duration, sr: m.bed.sampleRate, copies: m.copies.size } : null; });
  if (mus) mus.after = ((Date.now() - waited) / 1000).toFixed(1) + ' s';
  check(mus && Math.abs(mus.dur - 180) < 1 && mus.copies >= 1, 'the hall music is loaded and playing', JSON.stringify(mus));
  // a clean console so far, then an unknown name warns exactly once
  check(logs.length === 0, 'no warnings after starting', logs.join(' | '));
  await ev(() => { __game.game.audio.play('kazoo'); __game.game.audio.play('kazoo'); });
  const kazoo = logs.filter((l) => /kazoo/.test(l));
  check(kazoo.length === 1, 'an unknown sound name warns once', kazoo.join(' | '));
  for (const k of kazoo) logs.splice(logs.indexOf(k), 1);
  // one-shots come and go: no voice is left behind
  const before = await ev(() => __game.game.audio.engine.voices.size);
  const { during, t0 } = await ev(() => {
    const a = __game.game.audio, P = [2, 1, -8];
    for (const n of ['click', 'ui', 'door', 'token', 'pickup', 'throw', 'bounce', 'bounceSoft', 'clank', 'creak', 'valve', 'switch']) a.play(n, { pos: P, volume: 0.8 });
    for (const s of ['floorStone', 'marble', 'tileTeal', 'black', 'brass', 'iron', 'wood', 'water', 'carpet']) a.footstep(s, 3.3);
    a.land('marble', 0.8); a.splash(0, -1.15, -6, 1.2);
    return { during: a.engine.voices.size, t0: a.ctx.currentTime };
  });
  // A voice lets go when the sound card has played it to the end, so wait 7 s of SOUND time, not
  // of wall-clock time: on a busy machine the sound clock falls behind the wall clock.
  const wall = Date.now();
  let heard = 0;
  while (Date.now() - wall < 45000) {
    await page.waitForTimeout(500);
    heard = await ev((t) => { __game.step(1); return __game.game.audio.ctx.currentTime - t; }, t0);
    if (heard >= 7) break;
  }
  await page.waitForTimeout(300);   // the last 'ended' events reach the page
  const after = await ev(() => __game.game.audio.engine.voices.size);
  check(during >= before + 20 && after <= before + 4, 'one-shots let go of their voices',
    `${before} -> ${during} -> ${after}  (${heard.toFixed(1)} s of sound in ${((Date.now() - wall) / 1000).toFixed(1)} s)`);
  // the pour at the spout while the pool fills, gone when it is full
  const pour1 = await ev(() => { const G = __game.game; G.play.state.setFlag('greatHall.valveOpen', true); __game.step(1); return G.audio.loops.has('pour'); });
  const pour2 = await ev(() => { const G = __game.game; G.play.state.setFlag('greatHall.poolFull', true); __game.step(1); return G.audio.loops.has('pour'); });
  check(pour1 && !pour2, 'water pours at the spout while the pool fills');
  // lamps: a faint hum near a lit one
  const hum = await ev(() => {
    const G = __game.game; G.lamps.set('greatHall', null, true, { instant: true });
    // (the hall's own: the Kursaal's lamps stay off; not the Attendant's lantern, dark while he is
    // away, nor the townsfolk's, which are registered for every zone)
    const l = [...G.lamps.known].filter((x) => x.zone === 'greatHall' && x.group !== 'lantern' && !String(x.id || '').includes('.npc.')).sort((a, b) => a.pos.y - b.pos.y)[0];
    __game.look([l.pos.x - 1.2, l.pos.y - 0.4, l.pos.z], [l.pos.x, l.pos.y, l.pos.z]); __game.step(2);
    const h = G.audio.hums || [];
    return { voices: h.length, near: h.some((x) => x.lamp === l), level: Math.max(0, ...h.map((x) => x.c.level.value)) };
  });
  await page.waitForTimeout(300);
  const humLevel = await ev(() => { __game.step(1); return Math.max(0, ...(__game.game.audio.hums || []).map((x) => x.c.level.value)); });
  check(hum.voices === 3 && hum.near && humLevel > 0.003, 'lit lamps hum', JSON.stringify(Object.assign(hum, { level: +humLevel.toFixed(3) })));
  // menus soften the music; settings change the volume
  const m0 = await ev(() => __game.game.audio.engine.bus.music.gain.value);
  await ev(() => __game.game.events.emit('menu', { open: true, screen: 'pause' }));
  await page.waitForTimeout(1500);
  const m1 = await ev(() => __game.game.audio.engine.bus.music.gain.value);
  await ev(() => { __game.game.events.emit('menu', false); __game.game.applySettings({ volume: 0.5 }); });
  await page.waitForTimeout(800);
  const m2 = await ev(() => ({ music: __game.game.audio.engine.bus.music.gain.value, master: __game.game.audio.engine.master.gain.value }));
  check(m1 < m0 * 0.6 && Math.abs(m2.music - m0) < m0 * 0.1, 'a menu softens the music', `${m0.toFixed(3)} -> ${m1.toFixed(3)} -> ${m2.music.toFixed(3)}`);
  check(Math.abs(m2.master - 0.25) < 0.02, 'the volume setting applies live', m2.master.toFixed(3));
  // under water and back
  await ev(() => __game.game.audio.setUnderwater(true));
  await page.waitForTimeout(600);
  const uw = await ev(() => ({ f: __game.game.audio.engine.worldFilter.frequency.value, p: !!__game.game.audio.pressure }));
  await ev(() => __game.game.audio.setUnderwater(false));
  await page.waitForTimeout(900);
  const up = await ev(() => __game.game.audio.engine.worldFilter.frequency.value);
  check(uw.f < 700 && uw.p && up > 10000, 'under water: muffled, then clear again', `${uw.f.toFixed(0)} Hz -> ${up.toFixed(0)} Hz`);
  // the worst moment, live: the output never reaches -1 dBFS
  const peak = await ev(async () => {
    const a = __game.game.audio, ctx = a.ctx, an = ctx.createAnalyser(); an.fftSize = 2048;
    a.engine.ceiling.connect(an);
    __game.game.applySettings({ volume: 1 });
    const buf = new Float32Array(an.fftSize); let peak = 0;
    for (let i = 0; i < 40; i++) {
      if (i % 4 === 0) a.splash(0, -1.15, -6, 2); else if (i % 4 === 1) a.footstep('iron', 5.8); else a.play(['clank', 'switch', 'valve', 'token', 'bounce'][i % 5], { pos: [1, 1, -7] });
    }
    for (let k = 0; k < 60; k++) { await new Promise((r) => setTimeout(r, 40)); an.getFloatTimeDomainData(buf); for (const v of buf) peak = Math.max(peak, Math.abs(v)); }
    a.engine.ceiling.disconnect(an);
    return peak;
  });
  check(peak > 0.01 && db(peak) < -1, 'forty sounds at once stay below -1 dBFS', `peak ${db(peak).toFixed(1)} dBFS`);
  // the Kursaal: its own echo, the radio hissing in the stage manager's box, a smaller echo
  // inside the box, the foyer's drier one, and the organ pipe once the curtain is up
  const k = await ev(async () => {
    const g = __game, G = g.game, a = G.audio, eng = a.engine;
    g.go('kursaal'); g.step(2);
    const vol = () => +eng.acoustics.volume.toFixed(0);
    // which room the ear is in is looked up every 0.2 s of SOUND time, so let the sound clock run
    const settle = async () => { for (let i = 0; i < 3; i++) { await new Promise((r) => setTimeout(r, 250)); g.step(2); } };
    g.look([-7.75, 0.2, -100], [-7.75, 0.2, -110]); await settle(); const stalls = { vol: vol(), radio: a.loops.has('radio'), pipe: a.loops.has('organPipe') };
    g.look([-12, 2.22, -115], [-10.8, 1.5, -115.4]); await settle(); const box = { vol: vol(), room: a.room && a.room.id };
    g.look([0, 1.62, -79], [0, 1.62, -86]); await settle(); const foyer = { vol: vol(), room: a.room && a.room.id, rt: +eng.acoustics.rtMid.toFixed(2) };
    G.play.state.setFlag('kursaal.curtainUp', true); g.step(3); const pipe = a.loops.has('organPipe');
    G.play.state.setFlag('kursaal.curtainUp', false); g.step(3);
    return { stalls, box, foyer, pipe };
  });
  check(k.stalls.vol === 17500 && k.stalls.radio && !k.stalls.pipe, 'the Kursaal: the auditorium echo, the radio hissing', JSON.stringify(k.stalls));
  check(k.box.room === 'smBox' && k.box.vol < 100 && k.foyer.room === 'foyer' && k.foyer.vol === 3100, 'its rooms: the stage manager\'s box, the foyer', JSON.stringify([k.box, k.foyer]));
  check(k.pipe, 'the organ pipe breathes once the curtain is up');
  check(logs.length === 0, 'console still clean', logs.slice(0, 3).join(' | '));
}

// ------------------------------------------------------------------ spectrograms
if (only !== 'live') {
  const names = rows.map((r) => r.name);
  const py = spawnSync('python3', ['-c', 'import numpy, PIL'], { encoding: 'utf8' });
  if (py.status === 0) {
    const r = spawnSync('python3', ['-c', SPECTROGRAM, out, ...names], { encoding: 'utf8' });
    check(r.status === 0, `spectrograms (python) in ${path.relative(root, out)}/`, (r.stderr || '').trim().split('\n').slice(-3).join(' | '));
  } else {
    // no python: draw them in the browser instead
    for (const n of names) {
      const png = await ev(([b64]) => window.__spectrogram(b64), [fs.readFileSync(path.join(out, n + '.wav')).toString('base64')]).catch(() => null);
      if (png) fs.writeFileSync(path.join(out, n + '.png'), Buffer.from(png.split(',')[1], 'base64'));
    }
    check(true, 'spectrograms (canvas) written');
  }
}

check(logs.length === 0, 'console clean', logs.slice(0, 8).join(' | '));
await browser.close();
server.kill();
console.log(failed ? `${failed} check(s) FAILED` : 'all audio checks passed');
process.exit(failed ? 1 : 0);

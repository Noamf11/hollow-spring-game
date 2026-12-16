// Old photographs, made by code: a scene drawn in shapes (a facade, an orchestra on a stage, a
// promenade, a portrait), then everything a camera and fifty to a hundred years do to it: soft
// focus, grain, vignetting, a toned print (sepia or neutral silver), faded blacks, yellowed
// whites, silver mirroring creeping in from the edges. The shapes are simple; the photographic
// treatment is what makes them read as photographs at a glance.
import { canvas, rng, field, fbm, clamp, lerp, smooth } from './core.js';

// person seen from afar: hat, head, shoulders, coat. s = height in px.
function figure(x, cx, by, s, R, tone, hat) {
  const g = Math.round(tone * 255); x.fillStyle = `rgb(${g},${g},${g})`;
  const hw = s * (0.13 + R() * 0.04), bodyH = s * 0.62;
  x.beginPath();
  x.moveTo(cx - hw, by); x.lineTo(cx - hw * 1.05, by - bodyH * 0.55); x.quadraticCurveTo(cx - hw * 1.1, by - bodyH, cx, by - bodyH * 1.02);
  x.quadraticCurveTo(cx + hw * 1.1, by - bodyH, cx + hw * 1.05, by - bodyH * 0.55); x.lineTo(cx + hw, by); x.closePath(); x.fill();
  if (R() < 0.5) { const lg = Math.round(lerp(tone, 1, 0.15) * 255); x.fillStyle = `rgb(${lg},${lg},${lg})`; x.fillRect(cx - hw * 0.25, by - bodyH * 0.95, hw * 0.5, bodyH * 0.3); x.fillStyle = `rgb(${g},${g},${g})`; }
  const hr = s * 0.075, hy = by - bodyH - hr * 0.9;
  const fg = Math.round(lerp(tone, 0.75, 0.55) * 255); x.fillStyle = `rgb(${fg},${fg},${fg})`;
  x.beginPath(); x.ellipse(cx, hy, hr * 0.85, hr, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = `rgb(${g},${g},${g})`;
  if (hat === 'boater') { x.fillRect(cx - hr * 1.6, hy - hr * 0.7, hr * 3.2, hr * 0.28); x.fillRect(cx - hr * 0.9, hy - hr * 1.3, hr * 1.8, hr * 0.65); }
  else if (hat === 'bowler') { x.beginPath(); x.ellipse(cx, hy - hr * 0.6, hr * 0.95, hr * 0.7, 0, Math.PI, 0); x.fill(); x.fillRect(cx - hr * 1.25, hy - hr * 0.65, hr * 2.5, hr * 0.2); }
  else if (hat === 'wide') { x.beginPath(); x.ellipse(cx, hy - hr * 0.55, hr * 2.1, hr * 0.45, 0, 0, Math.PI * 2); x.fill(); x.beginPath(); x.ellipse(cx, hy - hr * 0.9, hr * 0.9, hr * 0.55, 0, 0, Math.PI * 2); x.fill(); }
  else { x.beginPath(); x.ellipse(cx, hy - hr * 0.35, hr * 0.92, hr * 0.75, 0, Math.PI, 0); x.fill(); }
}
const grey = (v) => { const g = Math.round(clamp(v) * 255); return `rgb(${g},${g},${g})`; };

// Scenes. Each draws in grey (or colour for the snapshot) into a W x H canvas.
const SCENES = {
  // The Kursaal's facade on opening day: a dome over an arched front, flags, a crowd.
  facade(x, W, H, R) {
    const sky = x.createLinearGradient(0, 0, 0, H * 0.6); sky.addColorStop(0, grey(0.93)); sky.addColorStop(1, grey(0.84));
    x.fillStyle = sky; x.fillRect(0, 0, W, H);
    const cx = W / 2, base = H * 0.78, bw = W * 0.8, bh = H * 0.42;
    // trees left and right
    for (const side of [-1, 1]) for (let i = 0; i < 26; i++) { x.fillStyle = grey(0.2 + R() * 0.15); x.beginPath(); x.ellipse(cx + side * (bw * 0.5 + R() * W * 0.12), base - R() * bh * 0.9, W * (0.03 + R() * 0.05), H * (0.04 + R() * 0.06), 0, 0, Math.PI * 2); x.fill(); }
    // dome on a drum
    x.fillStyle = grey(0.52); x.beginPath(); x.ellipse(cx, base - bh - H * 0.06, bw * 0.17, H * 0.15, 0, Math.PI, 0); x.fill();
    x.fillStyle = grey(0.62); for (let i = -4; i <= 4; i++) x.fillRect(cx + i * bw * 0.035 - 1, base - bh - H * 0.2, 2, H * 0.14);
    x.fillStyle = grey(0.72); x.fillRect(cx - bw * 0.18, base - bh - H * 0.06, bw * 0.36, H * 0.07);
    x.fillStyle = grey(0.35); x.fillRect(cx - 1.5, base - bh - H * 0.28, 3, H * 0.08);   // lantern spike
    // main block, cornice, attic
    x.fillStyle = grey(0.76); x.fillRect(cx - bw / 2, base - bh, bw, bh);
    x.fillStyle = grey(0.45); x.fillRect(cx - bw / 2 - 4, base - bh, bw + 8, H * 0.012);
    x.fillStyle = grey(0.86); x.fillRect(cx - bw / 2 - 4, base - bh - H * 0.012, bw + 8, H * 0.012);
    x.fillStyle = grey(0.7); x.fillRect(cx - bw * 0.5, base - bh * 0.52, bw, H * 0.008);
    // central pediment
    x.fillStyle = grey(0.8); x.beginPath(); x.moveTo(cx - bw * 0.2, base - bh); x.lineTo(cx, base - bh - H * 0.07); x.lineTo(cx + bw * 0.2, base - bh); x.fill();
    // arched windows on two floors, dark glass with a lighter frame
    const nW = 9;
    for (let i = 0; i < nW; i++) {
      const wx = cx - bw / 2 + (bw * (i + 0.5)) / nW, ww = (bw / nW) * 0.48;
      for (const [y0, hh] of [[base - bh * 0.92, bh * 0.3], [base - bh * 0.45, bh * 0.38]]) {
        x.fillStyle = grey(0.88); x.beginPath(); x.moveTo(wx - ww / 2 - 2, y0 + hh); x.lineTo(wx - ww / 2 - 2, y0 + ww / 2); x.arc(wx, y0 + ww / 2, ww / 2 + 2, Math.PI, 0); x.lineTo(wx + ww / 2 + 2, y0 + hh); x.fill();
        x.fillStyle = grey(0.16 + R() * 0.12); x.beginPath(); x.moveTo(wx - ww / 2, y0 + hh); x.lineTo(wx - ww / 2, y0 + ww / 2); x.arc(wx, y0 + ww / 2, ww / 2, Math.PI, 0); x.lineTo(wx + ww / 2, y0 + hh); x.fill();
        x.fillStyle = grey(0.5); x.fillRect(wx - 0.6, y0 + ww * 0.2, 1.2, hh - ww * 0.2); x.fillRect(wx - ww / 2, y0 + hh * 0.55, ww, 1.2);
      }
      // pilasters
      x.fillStyle = grey(0.83); x.fillRect(cx - bw / 2 + (bw * i) / nW - 2, base - bh, 4, bh);
    }
    // flags on the roof line
    for (const fx of [-0.42, -0.2, 0.2, 0.42]) { const px = cx + fx * bw; x.fillStyle = grey(0.3); x.fillRect(px, base - bh - H * 0.11, 1.5, H * 0.11); x.fillStyle = grey(0.4 + R() * 0.3); x.beginPath(); x.moveTo(px + 1.5, base - bh - H * 0.11); x.quadraticCurveTo(px + W * 0.03, base - bh - H * 0.1, px + W * 0.05, base - bh - H * 0.095); x.lineTo(px + 1.5, base - bh - H * 0.07); x.fill(); }
    // steps and ground
    x.fillStyle = grey(0.66); x.fillRect(0, base, W, H - base);
    for (let s = 0; s < 4; s++) { x.fillStyle = grey(0.7 - s * 0.04); x.fillRect(cx - bw * 0.3 - s * 6, base + s * H * 0.012, bw * 0.6 + s * 12, H * 0.012); }
    // the crowd, smaller towards the building
    for (let i = 0; i < 260; i++) {
      const d = Math.pow(R(), 0.7), by = base + H * 0.02 + d * (H - base) * 1.05, s = H * (0.05 + d * 0.14);
      figure(x, R() * W, by, s, R, 0.08 + R() * 0.25, pick3(R, ['boater', 'bowler', 'wide', 'cloche']));
    }
  },
  // The orchestra on the stage, seen from the dress circle: a semicircle of players.
  orchestra(x, W, H, R) {
    x.fillStyle = grey(0.1); x.fillRect(0, 0, W, H);
    // proscenium opening and the back wall lit from above
    const g = x.createRadialGradient(W / 2, H * 0.35, 10, W / 2, H * 0.45, W * 0.6); g.addColorStop(0, grey(0.55)); g.addColorStop(1, grey(0.15));
    x.fillStyle = g; x.fillRect(W * 0.08, H * 0.08, W * 0.84, H * 0.75);
    // organ pipes at the back
    for (let i = 0; i < 31; i++) { const px = W * 0.28 + (i * W * 0.44) / 30, ph = H * (0.18 + 0.12 * Math.sin((i / 30) * Math.PI)); x.fillStyle = grey(0.62 + (i % 3) * 0.06); x.fillRect(px, H * 0.42 - ph, W * 0.009, ph); }
    // stage floor
    x.fillStyle = grey(0.42); x.beginPath(); x.moveTo(W * 0.08, H * 0.6); x.lineTo(W * 0.92, H * 0.6); x.lineTo(W, H * 0.9); x.lineTo(0, H * 0.9); x.fill();
    // proscenium frame (gilded: lighter) and curtains
    x.fillStyle = grey(0.7); x.fillRect(W * 0.05, H * 0.05, W * 0.04, H * 0.85); x.fillRect(W * 0.91, H * 0.05, W * 0.04, H * 0.85); x.fillRect(W * 0.05, H * 0.03, W * 0.9, H * 0.06);
    x.fillStyle = grey(0.25); for (let i = 0; i < 9; i++) { x.fillRect(W * 0.09 + i * W * 0.006, H * 0.09, W * 0.006, H * 0.8); x.fillRect(W * 0.86 + i * W * 0.006, H * 0.09, W * 0.006, H * 0.8); }
    // rows of musicians on arcs, stands in front of them
    for (let row = 0; row < 5; row++) {
      const ry = H * (0.5 + row * 0.07), rr = W * (0.2 + row * 0.07), n = 9 + row * 4;
      for (let i = 0; i < n; i++) {
        const a = Math.PI * (0.12 + (0.76 * i) / (n - 1)), px = W / 2 - Math.cos(a) * rr, py = ry - Math.sin(a) * H * 0.07 * (1 - row * 0.1);
        const s = H * (0.07 + row * 0.012);
        figure(x, px, py + s * 0.4, s * 0.8, R, 0.06 + R() * 0.08, 'none');
        x.fillStyle = grey(0.85); x.fillRect(px - s * 0.06, py - s * 0.02, s * 0.25, s * 0.06);   // white shirt front / music
        x.fillStyle = grey(0.18); x.fillRect(px + s * 0.12, py - s * 0.1, 1.2, s * 0.4);           // stand
        x.fillStyle = grey(0.9); x.fillRect(px + s * 0.03, py - s * 0.18, s * 0.22, s * 0.1);
      }
    }
    figure(x, W / 2, H * 0.86, H * 0.22, R, 0.05, 'none');            // the conductor, standing
    x.fillStyle = grey(0.5); x.fillRect(W / 2 - W * 0.03, H * 0.86, W * 0.06, H * 0.03);
    // the stalls' front rows in silhouette
    for (let i = 0; i < 40; i++) { x.fillStyle = grey(0.04); x.beginPath(); x.ellipse(R() * W, H * (0.95 + R() * 0.05), W * 0.02, H * 0.035, 0, 0, Math.PI * 2); x.fill(); }
  },
  // The promenade of the springs: an avenue of plane trees, a bandstand, strollers.
  promenade(x, W, H, R) {
    const sky = x.createLinearGradient(0, 0, 0, H * 0.5); sky.addColorStop(0, grey(0.9)); sky.addColorStop(1, grey(0.8)); x.fillStyle = sky; x.fillRect(0, 0, W, H);
    const vx = W * 0.55, vy = H * 0.48;
    x.fillStyle = grey(0.72); x.beginPath(); x.moveTo(vx - 4, vy); x.lineTo(vx + 4, vy); x.lineTo(W * 1.1, H); x.lineTo(-W * 0.1, H); x.fill();
    // trees: trunks shrinking towards the vanishing point, crowns as dark masses
    for (let i = 0; i < 9; i++) for (const side of [-1, 1]) {
      const t = Math.pow(0.72, i), bx = vx + side * W * 0.62 * t, by = vy + (H - vy) * t, th = H * 0.75 * t;
      x.fillStyle = grey(0.28 + i * 0.04); x.fillRect(bx - 4 * t - 1, by - th, 8 * t + 2, th);
      for (let k = 0; k < 10; k++) { x.fillStyle = grey(0.22 + i * 0.05 + R() * 0.08); x.beginPath(); x.ellipse(bx + (R() - 0.5) * W * 0.25 * t, by - th - R() * H * 0.25 * t, W * 0.12 * t, H * 0.09 * t, 0, 0, Math.PI * 2); x.fill(); }
    }
    // the bandstand: octagonal roof on thin columns
    const kx = W * 0.3, ky = H * 0.62, kw = W * 0.16;
    x.fillStyle = grey(0.55); x.fillRect(kx - kw / 2, ky, kw, H * 0.04);
    x.fillStyle = grey(0.3); for (let i = 0; i < 6; i++) x.fillRect(kx - kw / 2 + (i * kw) / 5 - 1, ky - H * 0.12, 2, H * 0.12);
    x.fillStyle = grey(0.35); x.beginPath(); x.moveTo(kx - kw * 0.62, ky - H * 0.12); x.lineTo(kx, ky - H * 0.22); x.lineTo(kx + kw * 0.62, ky - H * 0.12); x.fill();
    for (let i = 0; i < 70; i++) {
      const d = Math.pow(R(), 0.8), by = vy + (H - vy) * (0.15 + d * 0.85), s = H * (0.04 + d * 0.3);
      const px = vx + (R() - 0.5) * W * 1.1 * (0.15 + d * 0.85);
      figure(x, px, by, s, R, 0.1 + R() * 0.3, pick3(R, ['boater', 'wide', 'wide', 'bowler']));
      if (R() < 0.15) { x.fillStyle = grey(0.85); x.beginPath(); x.ellipse(px, by - s * 1.02, s * 0.28, s * 0.1, 0, Math.PI, 0); x.fill(); }   // a parasol
    }
  },
  // A head-and-shoulders portrait in an oval vignette (the founder of the Kursaal, 1911): a man
  // of sixty in a dark frock coat and high collar, side whiskers, lit by a studio window on the
  // left. Built from soft gradients (the lens blur does the rest), not outlines.
  portrait(x, W, H, R) {
    const g = (v, a = 1) => `rgba(${Math.round(v * 255)},${Math.round(v * 255)},${Math.round(v * 255)},${a})`;
    const soft = (cx, cy, rx, ry, v, a, rot = 0) => {
      // a soft-edged blob: a radial gradient squashed into an ellipse
      x.save(); x.translate(cx, cy); x.rotate(rot); x.scale(1, ry / rx);
      const gr = x.createRadialGradient(0, 0, 0, 0, 0, rx); gr.addColorStop(0, g(v, a)); gr.addColorStop(0.6, g(v, a * 0.7)); gr.addColorStop(1, g(v, 0));
      x.fillStyle = gr; x.beginPath(); x.arc(0, 0, rx, 0, Math.PI * 2); x.fill(); x.restore();
    };
    const bg = x.createRadialGradient(W * 0.36, H * 0.32, 5, W / 2, H / 2, W * 0.75); bg.addColorStop(0, grey(0.5)); bg.addColorStop(1, grey(0.2));
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    // coat: shoulders sloping, lapels a shade lighter where the window light catches them
    x.fillStyle = grey(0.13); x.beginPath(); x.moveTo(W * 0.02, H); x.bezierCurveTo(W * 0.06, H * 0.78, W * 0.2, H * 0.68, W * 0.4, H * 0.64); x.lineTo(W * 0.6, H * 0.64); x.bezierCurveTo(W * 0.8, H * 0.68, W * 0.94, H * 0.78, W * 0.98, H); x.fill();
    x.fillStyle = grey(0.22); x.beginPath(); x.moveTo(W * 0.4, H * 0.65); x.lineTo(W * 0.3, H); x.lineTo(W * 0.44, H); x.lineTo(W * 0.47, H * 0.78); x.fill();
    x.fillStyle = grey(0.17); x.beginPath(); x.moveTo(W * 0.6, H * 0.65); x.lineTo(W * 0.7, H); x.lineTo(W * 0.56, H); x.lineTo(W * 0.53, H * 0.78); x.fill();
    // shirt front, high collar, dark cravat
    x.fillStyle = grey(0.72); x.beginPath(); x.moveTo(W * 0.43, H * 0.63); x.lineTo(W * 0.47, H * 0.92); x.lineTo(W * 0.53, H * 0.92); x.lineTo(W * 0.57, H * 0.63); x.fill();
    x.fillStyle = grey(0.8); x.fillRect(W * 0.41, H * 0.585, W * 0.18, H * 0.05);
    x.fillStyle = grey(0.1); x.beginPath(); x.moveTo(W * 0.44, H * 0.64); x.quadraticCurveTo(W * 0.5, H * 0.75, W * 0.56, H * 0.64); x.lineTo(W * 0.52, H * 0.66); x.lineTo(W * 0.5, H * 0.8); x.lineTo(W * 0.48, H * 0.66); x.fill();
    soft(W * 0.5, H * 0.73, W * 0.012, W * 0.012, 0.85, 0.9);   // a pearl tie pin
    // neck and the head, three-quarter turned to the left
    x.fillStyle = grey(0.5); x.fillRect(W * 0.45, H * 0.5, W * 0.1, H * 0.1);
    const hx = W * 0.49, hy = H * 0.38;
    soft(hx, hy, W * 0.18, H * 0.235, 0.6, 1);
    x.fillStyle = grey(0.62); x.beginPath(); x.ellipse(hx, hy, W * 0.135, H * 0.18, 0, 0, Math.PI * 2); x.fill();
    soft(hx - W * 0.04, hy - H * 0.03, W * 0.1, H * 0.13, 0.82, 0.85);      // the lit cheek and brow
    soft(hx + W * 0.09, hy + H * 0.02, W * 0.07, H * 0.14, 0.38, 0.7);      // the far side in shade
    soft(hx + W * 0.135, hy + H * 0.01, W * 0.025, H * 0.045, 0.5, 0.9);    // ear
    // receding grey hair and whiskers down to the jaw, a full moustache
    soft(hx, hy - H * 0.17, W * 0.13, H * 0.06, 0.75, 0.9);
    soft(hx - W * 0.12, hy - H * 0.06, W * 0.035, H * 0.08, 0.7, 0.9);
    soft(hx + W * 0.12, hy - H * 0.06, W * 0.035, H * 0.08, 0.55, 0.9);
    soft(hx - W * 0.115, hy + H * 0.08, W * 0.05, H * 0.11, 0.78, 0.95);
    soft(hx + W * 0.115, hy + H * 0.08, W * 0.05, H * 0.11, 0.6, 0.95);
    soft(hx, hy + H * 0.085, W * 0.075, H * 0.025, 0.72, 0.95);
    soft(hx, hy + H * 0.1, W * 0.04, H * 0.018, 0.3, 0.6);                   // shadow under the moustache
    // eyes in the shadow of the brow, nose lit on its left, its shadow to the right
    soft(hx - W * 0.05, hy - H * 0.01, W * 0.03, H * 0.016, 0.22, 0.9);
    soft(hx + W * 0.045, hy - H * 0.008, W * 0.028, H * 0.015, 0.2, 0.9);
    soft(hx - W * 0.05, hy - H * 0.012, W * 0.008, H * 0.007, 0.9, 0.7);    // catch light
    soft(hx + W * 0.012, hy + H * 0.04, W * 0.012, H * 0.045, 0.3, 0.6);
    soft(hx - W * 0.008, hy + H * 0.035, W * 0.01, H * 0.04, 0.9, 0.6);
    soft(hx - W * 0.06, hy - H * 0.045, W * 0.04, H * 0.008, 0.35, 0.7);    // brows
    soft(hx + W * 0.05, hy - H * 0.042, W * 0.037, H * 0.008, 0.3, 0.7);
  },
  // A colour snapshot of 1977: the auditorium from the stalls, red seats, gold balcony fronts.
  // Drawn in colour; the treatment then fades it the way 1970s colour prints fade.
  auditorium(x, W, H, R) {
    x.fillStyle = 'rgb(40,24,18)'; x.fillRect(0, 0, W, H);
    // stage lit, musicians, organ
    const st = x.createRadialGradient(W / 2, H * 0.35, 5, W / 2, H * 0.35, W * 0.4); st.addColorStop(0, 'rgb(240,200,140)'); st.addColorStop(1, 'rgb(90,55,30)');
    x.fillStyle = st; x.fillRect(W * 0.22, H * 0.1, W * 0.56, H * 0.38);
    for (let i = 0; i < 24; i++) { x.fillStyle = 'rgb(220,190,120)'; x.fillRect(W * 0.32 + i * W * 0.015, H * 0.12 + Math.abs(i - 12) * H * 0.006, W * 0.007, H * 0.16); }
    for (let i = 0; i < 40; i++) { const px = W * 0.25 + R() * W * 0.5, py = H * (0.38 + R() * 0.08); x.fillStyle = 'rgb(20,16,14)'; x.fillRect(px, py - H * 0.05, W * 0.012, H * 0.05); x.fillStyle = 'rgb(225,200,170)'; x.fillRect(px + 1, py - H * 0.065, W * 0.009, H * 0.016); }
    // proscenium gold frame
    x.strokeStyle = 'rgb(190,150,70)'; x.lineWidth = W * 0.025; x.strokeRect(W * 0.21, H * 0.08, W * 0.58, H * 0.42);
    // balcony fronts sweeping round, gold on cream
    for (const [y, a] of [[0.06, 0.18], [0.2, 0.22]]) { x.strokeStyle = 'rgb(200,165,90)'; x.lineWidth = H * 0.035; x.beginPath(); x.ellipse(W / 2, H * (y + 0.5), W * 0.62, H * (0.5 - a), 0, Math.PI * 1.02, Math.PI * 1.25); x.stroke(); x.beginPath(); x.ellipse(W / 2, H * (y + 0.5), W * 0.62, H * (0.5 - a), 0, Math.PI * 1.75, Math.PI * 1.98); x.stroke(); }
    // rows of red seats with heads in them
    for (let row = 0; row < 9; row++) {
      const y = H * (0.55 + row * 0.055), n = 14 + row * 2;
      for (let i = 0; i < n; i++) {
        const px = W * (0.5 + (i - n / 2 + 0.5) * (0.9 / n) * (1 + row * 0.08)), sw = (W / n) * 0.85;
        x.fillStyle = `rgb(${150 + R() * 30},${22 + R() * 10},${26 + R() * 10})`; x.beginPath(); x.ellipse(px, y, sw * 0.5, H * 0.03, 0, Math.PI, 0); x.fill(); x.fillRect(px - sw / 2, y, sw, H * 0.02);
        if (R() < 0.7) { x.fillStyle = R() < 0.5 ? 'rgb(40,30,24)' : 'rgb(110,90,70)'; x.beginPath(); x.ellipse(px, y - H * 0.035, sw * 0.28, H * 0.025, 0, 0, Math.PI * 2); x.fill(); }
      }
    }
    // the chandelier glow at the top
    const ch = x.createRadialGradient(W / 2, H * 0.02, 2, W / 2, H * 0.02, W * 0.15); ch.addColorStop(0, 'rgba(255,240,200,0.9)'); ch.addColorStop(1, 'rgba(255,200,120,0)'); x.fillStyle = ch; x.fillRect(0, 0, W, H * 0.25);
  },
  // The press photograph of the night of the flood: the stalls under water by the light of the
  // firemen's lamps, seat backs just showing, the proscenium in the dark, two men wading.
  flood(x, W, H, R) {
    x.fillStyle = grey(0.06); x.fillRect(0, 0, W, H);
    // the stage opening, faintly lit, the organ pipes catching the light
    const g = x.createRadialGradient(W * 0.55, H * 0.3, 4, W * 0.55, H * 0.32, W * 0.45); g.addColorStop(0, grey(0.5)); g.addColorStop(1, grey(0.08));
    x.fillStyle = g; x.fillRect(W * 0.18, H * 0.08, W * 0.7, H * 0.4);
    for (let i = 0; i < 25; i++) { x.fillStyle = grey(0.4 + (i % 3) * 0.07); x.fillRect(W * 0.38 + i * W * 0.014, H * (0.14 + Math.abs(i - 12) * 0.006), W * 0.006, H * 0.15); }
    x.fillStyle = grey(0.55); x.fillRect(W * 0.16, H * 0.06, W * 0.03, H * 0.46); x.fillRect(W * 0.86, H * 0.06, W * 0.03, H * 0.46); x.fillRect(W * 0.16, H * 0.04, W * 0.73, H * 0.04);
    // chairs and music stands left on the stage
    for (let i = 0; i < 22; i++) { const px = W * (0.24 + R() * 0.58), py = H * (0.4 + R() * 0.07); x.fillStyle = grey(0.18); x.fillRect(px, py - H * 0.05, W * 0.004, H * 0.05); x.fillStyle = grey(0.7); x.fillRect(px - W * 0.01, py - H * 0.06, W * 0.022, H * 0.012); }
    // the water: a flat sheet from the stage lip to the camera, brighter where the lamps hit it
    const wy = H * 0.5;
    const wg = x.createLinearGradient(0, wy, 0, H); wg.addColorStop(0, grey(0.38)); wg.addColorStop(0.35, grey(0.22)); wg.addColorStop(1, grey(0.12));
    x.fillStyle = wg; x.fillRect(0, wy, W, H - wy);
    // reflection of the stage opening, broken by ripples
    for (let y = wy; y < H; y += 2) { const t = (y - wy) / (H - wy), a = 0.35 * (1 - t); x.fillStyle = `rgba(200,200,200,${a * (0.3 + R() * 0.7)})`; x.fillRect(W * (0.2 + (R() - 0.5) * 0.03), y, W * 0.66, 1.2); }
    // rows of seat backs just above the water, smaller towards the stage
    for (let row = 0; row < 9; row++) {
      const t = row / 8, y = wy + (H - wy) * (0.08 + t * t * 0.9), n = 18 - row, sw = W * (0.03 + t * 0.06);
      for (let i = 0; i < n; i++) {
        const px = W * (0.5 + (i - n / 2 + 0.5) * (0.92 / n) * (1 + t * 0.6));
        if (R() < 0.12) continue;
        x.fillStyle = grey(0.04 + R() * 0.06); x.beginPath(); x.ellipse(px, y, sw * 0.42, sw * 0.18, 0, Math.PI, 0); x.fill(); x.fillRect(px - sw * 0.42, y, sw * 0.84, sw * 0.08);
        x.fillStyle = grey(0.5); x.fillRect(px - sw * 0.4, y + sw * 0.09, sw * 0.8, 1);   // the water line on the seat back
      }
    }
    // two firemen wading with lamps: helmets catch the light, the beams fan out over the water
    for (const [fx, s] of [[0.3, 0.3], [0.66, 0.24]]) {
      const px = W * fx, by = H * 0.83;
      const beam = x.createRadialGradient(px + s * W * 0.05, by - s * H * 0.5, 2, px + s * W * 0.2, by - s * H * 0.3, W * 0.25);
      beam.addColorStop(0, 'rgba(255,255,255,0.55)'); beam.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = beam; x.beginPath(); x.moveTo(px + s * W * 0.04, by - s * H * 0.5); x.lineTo(px + W * 0.3, by - s * H * 0.05); x.lineTo(px + W * 0.25, by + s * H * 0.2); x.fill();
      figure(x, px, by, H * s * 1.2, R, 0.05, 'none');
      x.fillStyle = grey(0.8); x.beginPath(); x.ellipse(px, by - H * s * 1.2 * 0.7, H * s * 0.12, H * s * 0.07, 0, Math.PI, 0); x.fill();   // the helmet
      x.fillStyle = grey(0.95); x.beginPath(); x.arc(px + s * W * 0.05, by - s * H * 0.5, W * 0.008, 0, Math.PI * 2); x.fill();
    }
  },
};
function pick3(R, l) { return l[Math.floor(R() * l.length) % l.length]; }

// A scene drawn raw (grey shapes, no photographic treatment) into a new W x H canvas: the source
// for a newspaper halftone.
export function sceneCanvas(name, W, H, seed = 7) {
  const c = canvas(W, H), x = c.getContext('2d', { willReadFrequently: true });
  SCENES[name](x, W, H, rng(seed));
  return c;
}

// Toning: grey value -> print colour. sepia = warm brown-black to cream; silver = neutral.
const TONES = {
  sepia: [[0.16, 0.1, 0.06], [0.95, 0.88, 0.74]],
  silver: [[0.09, 0.09, 0.1], [0.95, 0.94, 0.9]],
  warm: [[0.13, 0.11, 0.09], [0.95, 0.92, 0.84]],
};

// Draws the scene with its photographic treatment into the sheet context at (X, Y, w, h) mm.
// o: { scene, tone, fade (0..1), blur (px), grain, vignette, oval, colour, seed, silvering }
export function photograph(S, X, Y, w, h, o = {}) {
  const R = rng(o.seed || 7), u = S.u, W = Math.round(w * u), H = Math.round(h * u);
  const c = canvas(W, H), x = c.getContext('2d', { willReadFrequently: true });
  SCENES[o.scene](x, W, H, R);
  // soft focus of an old lens, a little motion in the crowd
  const b = canvas(W, H), bx = b.getContext('2d', { willReadFrequently: true });
  bx.filter = `blur(${(o.blur ?? 1.2) * (u / 4)}px)`; bx.drawImage(c, 0, 0);
  const d = bx.getImageData(0, 0, W, H), p = d.data;
  const grain = field(W, H, Math.max(16, W / 1.4), R), grain2 = field(W, H, Math.max(16, W / 3.5), R);
  const fadeN = fbm(W, H, 3, 3, R);
  const [dk, lt] = TONES[o.tone || 'sepia'];
  const fade = o.fade ?? 0.3, vig = o.vignette ?? 0.35, silver = o.silvering ?? 0.3;
  for (let yy = 0, i = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++, i++) {
    const j = i * 4, fx = xx / W - 0.5, fy = yy / H - 0.5, r2 = fx * fx + fy * fy;
    let L;
    if (o.colour) {
      // 1970s colour print: the cyan dye fades first, so the picture drifts to red and magenta;
      // the blacks lift, the whites go cream
      let r = p[j] / 255, g = p[j + 1] / 255, bl = p[j + 2] / 255;
      const v = 1 - vig * r2 * 2.2;
      r = clamp(r * v * 1.04 + 0.1 * fade + (grain[i] - 0.5) * 0.05); g = clamp(g * v * (0.9 - fade * 0.12) + 0.05 * fade + (grain[i] - 0.5) * 0.05); bl = clamp(bl * v * (0.8 - fade * 0.2) + 0.03 + (grain2[i] - 0.5) * 0.05);
      const lift = 0.08 + fade * 0.12;
      p[j] = (lift + r * (1 - lift)) * 255; p[j + 1] = (lift * 0.85 + g * (1 - lift)) * 255; p[j + 2] = (lift * 0.7 + bl * (1 - lift) * 0.95) * 255;
      continue;
    }
    L = p[j] / 255;
    L = L * (1 - vig * r2 * 2.4) + (grain[i] - 0.5) * 0.09 + (grain2[i] - 0.5) * 0.05;
    if (o.oval) { const e = Math.hypot(fx / 0.46, fy / 0.47); L = lerp(L, 0.97, smooth(0.82, 1.0, e)); }
    L = clamp(L);
    // fading: the blacks lift and turn brown, the whites yellow, unevenly across the print
    const f = clamp(fade * (0.7 + fadeN[i] * 0.6));
    const D = dk.map((v, k) => lerp(v, [0.42, 0.33, 0.24][k], f * 0.6)), Lt = lt.map((v, k) => lerp(v, [0.93, 0.85, 0.66][k], f * 0.5));
    for (let k = 0; k < 3; k++) p[j + k] = lerp(D[k], Lt[k], Math.pow(L, 1.1 - f * 0.25)) * 255;
    // silver mirroring: a blue-grey metallic sheen creeping in from the edges over dark areas
    const edge = Math.max(Math.abs(fx), Math.abs(fy)) * 2;
    const sm = silver * smooth(0.55, 1, edge + (fadeN[i] - 0.5) * 0.5) * (1 - L);
    if (sm > 0) { p[j] = lerp(p[j], 120, sm); p[j + 1] = lerp(p[j + 1], 128, sm); p[j + 2] = lerp(p[j + 2], 140, sm); }
  }
  bx.putImageData(d, 0, 0);
  S.x.drawImage(b, X, Y, w, h);
  return c;
}
export const SCENE_NAMES = Object.keys(SCENES);

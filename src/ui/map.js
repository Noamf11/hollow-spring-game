// The map (M): the zone you are in, drawn by code as a page from a 1912 guide to the spa town.
// Our own style: warm paper with foxing and two fold creases, walls in engraved hatching, rooms
// in fine ink with a pale wash, water in wavy lines, a small compass rose, a legend and a scale
// bar. Rooms appear only once you have been in them (they fade in the next time you open the
// map); a red-brown arrow shows where you stand and which way you look; a brass ring marks
// where the current quest wants you to go.
//
// Each zone gives its plan as zone.map (format: src/game/places.js); a zone without one gets a
// blank page that says so. The game is paused while the map is open (src/play/systems.js).
// Keyboard: the floor buttons (arrow keys between them), M or Escape closes. Mouse: click.
import { h } from './dom.js';
import { boundsOf, fitPlan, levelAt, inShape, scaleBar, headingOnMap } from '../game/places.js';

const SERIF = "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', 'URW Palladio L', P052, Georgia, serif";
const INK = '#3a2e22', RED = '#9a321f', BRASS = '#a6721c', PAPER = '#eadfc4', WASH = 'rgba(176, 142, 92, 0.13)', WATER = 'rgba(96, 132, 130, 0.30)';
const FADE = 1.3;                 // seconds a newly visited room takes to appear

export class MapPage {
  constructor(game, systems) {
    this.game = game; this.sys = systems;
    this.level = 0;               // the floor shown
    this.alpha = new Map();       // room id -> 0..1, how far it has faded in
    this.shownBefore = new Set(); // rooms already drawn once (in this visit to the game)
    this.canvas = h('canvas', { class: 'hs-map-canvas', role: 'img', 'aria-label': 'Map', 'data-box': '' });
    this.levelsEl = h('span', { class: 'hs-seg hs-map-levels', role: 'radiogroup', 'aria-label': 'Floor', 'data-box': '' });
    this.closeBtn = h('button', { type: 'button', class: 'hs-btn', 'data-box': '', 'data-default': '', onclick: () => { this._sound(); systems.close(true); } }, 'Close', h('kbd', { class: 'hs-jkey' }, 'M'));
    this.journalBtn = h('button', { type: 'button', class: 'hs-btn', 'data-box': '', onclick: () => { this._sound(); systems.open('journal'); } }, 'Journal', h('kbd', { class: 'hs-jkey' }, 'J'));
    this.el = h('section', { class: 'hs-screen hs-book hs-mapscreen', 'aria-label': 'Map' },
      h('div', { class: 'hs-map-inner' }, this.canvas,
        h('div', { class: 'hs-foot hs-map-foot' }, this.levelsEl, h('span', { class: 'hs-map-gap' }), this.journalBtn, this.closeBtn)));
    if (typeof window !== 'undefined') window.addEventListener('resize', () => { if (this.sys.page === 'map') this.refresh(); });
  }

  get zone() { return this.game.world.current; }

  // Called when the map opens: size the page, pick the player's floor, start the fades.
  refresh() {
    const z = this.zone, map = z && z.map, p = this.game.player && this.game.player.position;
    this.level = map && p ? levelAt(map, p.y) : 0;
    if (map) {
      const st = this.game.play.state;
      for (const r of map.rooms) {
        const id = z.name + '.' + r.id, seen = st.hasVisited(id);
        if (!seen) this.alpha.set(id, 0);
        else if (!this.shownBefore.has(id)) { this.alpha.set(id, this.alpha.get(id) || 0); this.shownBefore.add(id); }
        else this.alpha.set(id, 1);
      }
    }
    this._levels(map);
    this._size();
    this.draw();
  }

  update(dt) {
    let moving = false;
    const z = this.zone; if (!z || !z.map) return;
    const st = this.game.play.state;
    for (const r of z.map.rooms) {
      const id = z.name + '.' + r.id, a = this.alpha.get(id) || 0;
      if (st.hasVisited(id) && a < 1) { this.alpha.set(id, Math.min(1, a + dt / FADE)); moving = true; }
    }
    if (moving) this.draw();
  }

  _levels(map) {
    const L = (map && map.levels) || [];
    const name = 'hs-map-level';
    const btns = L.map((l, i) => {
      const r = h('input', { type: 'radio', name, value: String(i), id: `${name}-${i}` });
      r.checked = i === this.level;
      r.addEventListener('change', () => { if (r.checked) { this.level = i; this.draw(); } });
      return h('label', { class: 'hs-opt', for: `${name}-${i}` }, r, h('span', {}, l.name));
    });
    this.levelsEl.replaceChildren(...btns);
    this.levelsEl.hidden = btns.length < 2;
  }

  _size() {
    const vw = window.innerWidth, vh = window.innerHeight;
    let w = Math.min(vw * 0.94, 1180), hgt = w / 1.45;
    const maxH = vh - 104;                  // room for the buttons under the page
    if (hgt > maxH) { hgt = maxH; w = hgt * 1.45; }
    this.w = Math.max(320, Math.round(w)); this.h = Math.max(220, Math.round(hgt));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.style.width = this.w + 'px'; this.canvas.style.height = this.h + 'px';
    this.canvas.width = Math.round(this.w * dpr); this.canvas.height = Math.round(this.h * dpr);
    this.dpr = dpr;
  }

  // ---------------------------------------------------------------------------------- drawing
  draw() {
    const c = this.canvas.getContext('2d'); if (!c || !this.w) return;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const W = this.w, H = this.h, z = this.zone, map = z && z.map;
    paper(c, W, H);
    const m = Math.max(16, Math.round(H * 0.035));
    const plan = { x: m + 20, y: m + 20, w: W * 0.62 - m - 20, h: H - 2 * m - 40 };
    const side = { x: plan.x + plan.w + 24, y: m + 22, w: W - (plan.x + plan.w + 24) - m - 22, h: H - 2 * m - 44 };
    // a hairline between the plan and the margin notes
    c.strokeStyle = 'rgba(58, 46, 34, 0.35)'; c.lineWidth = 0.7;
    c.beginPath(); c.moveTo(side.x - 12, side.y + 4); c.lineTo(side.x - 12, side.y + side.h - 4); c.stroke();
    let scale = 0;
    if (map) scale = this._plan(c, z, map, plan);
    else {
      c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `italic 400 ${Math.round(H * 0.035)}px ${SERIF}`;
      c.fillText('This place is not on the guide map yet.', plan.x + plan.w / 2, plan.y + plan.h / 2);
    }
    this._side(c, z, map, side, scale);
    this.canvas.setAttribute('aria-label', map ? `Map of ${map.name}, ${map.levels[this.level] ? map.levels[this.level].name : ''}` : 'Map');
  }

  // The plan of one floor. Returns its scale (pixels per metre) for the scale bar.
  _plan(c, z, map, box) {
    const b = boundsOf(map), pad = { x: 4.2, z: 2.6 };          // room round the building for the door labels
    const f = fitPlan({ x0: b.x0 - pad.x, z0: b.z0 - pad.z, x1: b.x1 + pad.x, z1: b.z1 + pad.z }, box.x, box.y, box.w, box.h);
    const X = f.px, Y = f.py, s = f.s, lv = this.level;
    const visible = (x, zz) => {
      // a thing on the plan shows as much as the most faded-in room around it
      let a = 0;
      for (const r of map.rooms) if ((r.level || 0) === lv && inShape(r, x, zz)) a = Math.max(a, this.alpha.get(z.name + '.' + r.id) || 0);
      return a;
    };
    const rectPath = ([x0, z0, x1, z1]) => { c.rect(X(Math.min(x0, x1)), Y(Math.min(z0, z1)), Math.abs(x1 - x0) * s, Math.abs(z1 - z0) * s); };

    // rooms: a pale wash and a fine line, faded in
    for (const r of map.rooms) {
      if ((r.level || 0) !== lv) continue;
      const a = this.alpha.get(z.name + '.' + r.id) || 0; if (a <= 0) continue;
      c.globalAlpha = a;
      c.beginPath(); shapePath(c, r, X, Y, rectPath);
      c.fillStyle = WASH; c.fill();
      c.strokeStyle = INK; c.lineWidth = 0.8; c.stroke();
    }
    // water: a blue-grey wash and engraved ripples
    for (const wt of map.water || []) {
      if ((wt.level || 0) !== lv) continue;
      const [x0, z0, x1, z1] = wt.rect, a = visible((x0 + x1) / 2, (z0 + z1) / 2); if (a <= 0) continue;
      c.globalAlpha = a;
      c.save(); c.beginPath(); rectPath(wt.rect); c.fillStyle = WATER; c.fill(); c.clip();
      c.strokeStyle = 'rgba(40, 70, 72, 0.55)'; c.lineWidth = 0.6;
      const step = Math.max(4, s * 0.9);
      for (let y = Y(Math.min(z0, z1)) + step / 2; y < Y(Math.max(z0, z1)); y += step) {
        c.beginPath();
        for (let x = X(Math.min(x0, x1)); x <= X(Math.max(x0, x1)) + 4; x += 3) c.lineTo(x, y + Math.sin(x * 0.45 + y) * 0.9);
        c.stroke();
      }
      c.restore();
      c.globalAlpha = a; c.strokeStyle = INK; c.lineWidth = 1.1; c.beginPath(); rectPath(wt.rect); c.stroke();
    }
    // stairs: treads across the run, an arrow pointing up them
    for (const st of map.stairs || []) {
      if ((st.level || 0) !== lv) continue;
      const [x0, z0, x1, z1] = st.rect, a = visible((x0 + x1) / 2, (z0 + z1) / 2); if (a <= 0) continue;
      c.globalAlpha = a; c.strokeStyle = INK; c.lineWidth = 0.6;
      c.beginPath(); rectPath(st.rect); c.stroke();
      const n = Math.min(st.steps || 12, Math.floor((Math.abs(z1 - z0) * s) / 2.2));
      c.beginPath();
      for (let i = 1; i < n; i++) {
        if (st.axis === 'x') { const x = X(Math.min(x0, x1)) + (Math.abs(x1 - x0) * s * i) / n; c.moveTo(x, Y(z0)); c.lineTo(x, Y(z1)); }
        else { const y = Y(Math.min(z0, z1)) + (Math.abs(z1 - z0) * s * i) / n; c.moveTo(X(x0), y); c.lineTo(X(x1), y); }
      }
      c.stroke();
    }
    // columns: solid dots of ink
    for (const col of map.columns || []) {
      if ((col.level || 0) !== lv) continue;
      for (const [x, zz] of col.pts) {
        const a = visible(x, zz); if (a <= 0) continue;
        c.globalAlpha = a; c.fillStyle = INK;
        c.beginPath(); c.arc(X(x), Y(zz), Math.max(1.6, col.r * s), 0, Math.PI * 2); c.fill();
      }
    }
    // gallery edges and railings: a dashed line
    for (const e of map.edges || []) {
      if ((e.level || 0) !== lv) continue;
      const [[ax, az], [bx, bz]] = e.line, a = visible((ax + bx) / 2, (az + bz) / 2); if (a <= 0) continue;
      c.globalAlpha = a; c.strokeStyle = INK; c.lineWidth = 0.9; c.setLineDash([3, 2.5]);
      c.beginPath(); c.moveTo(X(ax), Y(az)); c.lineTo(X(bx), Y(bz)); c.stroke(); c.setLineDash([]);
    }
    c.globalAlpha = 1;
    // the outer walls, always: engraved hatching between two firm lines, doors left open
    this._walls(c, map, X, Y, s, lv);
    // room names, in italic with a paper halo so lines never cut through them
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const fs = Math.max(10, Math.min(15, s * 0.95));
    for (const r of map.rooms) {
      if ((r.level || 0) !== lv) continue;
      const a = this.alpha.get(z.name + '.' + r.id) || 0; if (a <= 0) continue;
      c.globalAlpha = a;
      label(c, r.name, X(r.label[0]), Y(r.label[1]), `italic 400 ${fs}px ${SERIF}`, INK);
    }
    c.globalAlpha = 1;
    // where the quest wants you: a brass ring with a small star (dashed when it is on another floor)
    const cur = this.sys.quests.current(z.name), tgt = cur && cur.target;
    if (tgt && tgt.zone === z.name) {
      const tl = levelAt(map, tgt.pos[1] - 1.0), x = X(tgt.pos[0]), y = Y(tgt.pos[2]), r = Math.max(7, s * 0.9);
      c.strokeStyle = BRASS; c.lineWidth = 2; c.setLineDash(tl === lv ? [] : [3, 3]);
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
      c.lineWidth = 0.8; c.beginPath(); c.arc(x, y, r + 3.5, 0, Math.PI * 2); c.stroke();
      star(c, x, y, r * 0.55, BRASS);
      this.targetAt = { x, y, level: tl };
    } else this.targetAt = null;
    // you are here: a red-brown arrow along your view, hollow when you stand on another floor
    const p = this.game.player && this.game.player.position;
    if (p) {
      const yaw = this.game.player.yaw ?? 0, [dx, dy] = headingOnMap(yaw), x = X(p.x), y = Y(p.z);
      const pl = levelAt(map, p.y), L = Math.max(11, s * 1.5);
      c.save(); c.translate(x, y); c.rotate(Math.atan2(dy, dx) + Math.PI / 2);
      c.beginPath(); c.moveTo(0, -L); c.lineTo(L * 0.55, L * 0.6); c.lineTo(0, L * 0.28); c.lineTo(-L * 0.55, L * 0.6); c.closePath();
      c.lineWidth = 1.4; c.strokeStyle = RED;
      if (pl === lv) { c.fillStyle = RED; c.fill(); c.strokeStyle = PAPER; c.lineWidth = 1; }
      c.stroke(); c.restore();
      this.playerAt = { x, y, level: pl, heading: [dx, dy] };
    }
    return s;
  }

  _walls(c, map, X, Y, s, lv) {
    const o = map.outline; if (!o || o.length < 3) return;
    const t = map.wall || 0.5, box = boundsOf({ outline: o });
    const outer = () => { c.moveTo(X(o[0][0]), Y(o[0][1])); for (let i = 1; i < o.length; i++) c.lineTo(X(o[i][0]), Y(o[i][1])); c.closePath(); };
    // the inner face: a rectangle shrunk by the wall's thickness (the zones so far are rectangles)
    const inner = () => { c.rect(X(box.x0 + t), Y(box.z0 + t), (box.x1 - box.x0 - 2 * t) * s, (box.z1 - box.z0 - 2 * t) * s); };
    c.save();
    c.beginPath(); outer(); inner(); c.clip('evenodd');
    c.fillStyle = 'rgba(58, 46, 34, 0.18)'; c.fillRect(X(box.x0) - 2, Y(box.z0) - 2, (box.x1 - box.x0) * s + 4, (box.z1 - box.z0) * s + 4);
    c.strokeStyle = INK; c.lineWidth = 0.55;
    const x0 = X(box.x0), y0 = Y(box.z0), w = (box.x1 - box.x0) * s, hh = (box.z1 - box.z0) * s;
    c.beginPath();
    for (let k = -hh; k < w; k += 2.6) { c.moveTo(x0 + k, y0 + hh); c.lineTo(x0 + k + hh, y0); }
    c.stroke();
    c.restore();
    c.strokeStyle = INK; c.lineWidth = 1.3; c.beginPath(); outer(); c.stroke();
    c.lineWidth = 0.9; c.beginPath(); inner(); c.stroke();
    // doors: a gap in the wall, its jambs, and where it leads, written outside
    for (const d of map.doors || []) {
      if ((d.level || 0) !== lv) continue;
      const [dx, dz] = d.at, half = d.w / 2, alongX = d.axis === 'x';
      const gx = alongX ? X(dx - half) : X(dx - t * 0.75), gy = alongX ? Y(dz - t * 0.75) : Y(dz - half);
      const gw = alongX ? d.w * s : t * 1.5 * s, gh = alongX ? t * 1.5 * s : d.w * s;
      c.fillStyle = PAPER; c.fillRect(gx, gy, gw, gh);
      c.strokeStyle = INK; c.lineWidth = 0.9; c.beginPath();
      if (alongX) { c.moveTo(gx, gy); c.lineTo(gx, gy + gh); c.moveTo(gx + gw, gy); c.lineTo(gx + gw, gy + gh); }
      else { c.moveTo(gx, gy); c.lineTo(gx + gw, gy); c.moveTo(gx, gy + gh); c.lineTo(gx + gw, gy + gh); }
      c.stroke();
      if (!d.label) continue;
      const fs = Math.max(9, Math.min(12.5, s * 0.8));
      c.textBaseline = 'middle';
      if (alongX) {
        const out = dz > (box.z0 + box.z1) / 2 ? 1 : -1;
        c.textAlign = 'center'; label(c, d.label, X(dx), Y(dz) + out * (t * s + fs * 0.9), `italic 400 ${fs}px ${SERIF}`, INK);
      } else {
        const out = dx > (box.x0 + box.x1) / 2 ? 1 : -1;
        c.textAlign = out > 0 ? 'left' : 'right';
        label(c, d.label, X(dx) + out * (t * s + 5), Y(dz), `italic 400 ${fs}px ${SERIF}`, INK);
      }
    }
  }

  // The margin: title, the zone, the floor, a compass rose, the legend and the scale bar.
  _side(c, z, map, box, scale) {
    const cx = box.x + box.w / 2, H = this.h;
    let y = box.y + 6;
    const u = Math.max(0.75, Math.min(1.25, H / 600));          // type scales with the page
    c.textAlign = 'center'; c.textBaseline = 'top'; c.fillStyle = INK;
    c.font = `400 ${Math.round(12 * u)}px ${SERIF}`;
    spaced(c, 'HOLLOW SPRING', cx, y, 3.2 * u); y += 20 * u;
    c.font = `italic 400 ${Math.round(23 * u)}px ${SERIF}`; c.fillText('Guide to the Baths', cx, y); y += 32 * u;
    rule(c, cx, y, Math.min(box.w * 0.7, 150 * u)); y += 12 * u;
    if (map) {
      c.font = `400 ${Math.round(17 * u)}px ${SERIF}`; c.fillText(map.name, cx, y); y += 23 * u;
      c.font = `italic 400 ${Math.round(12.5 * u)}px ${SERIF}`; c.fillStyle = 'rgba(58, 46, 34, 0.8)';
      if (map.note) { c.fillText(map.note, cx, y); y += 18 * u; }
      const lv = map.levels[this.level];
      if (lv) { c.fillText(lv.name, cx, y); y += 18 * u; }
    }
    // compass rose
    const rr = Math.min(34 * u, box.w * 0.18); y += rr + 10 * u;
    compass(c, cx, y, rr); y += rr + 22 * u;
    // legend
    const lx = box.x + Math.max(6, box.w * 0.1), row = 22 * u;
    c.textAlign = 'left'; c.textBaseline = 'middle'; c.font = `italic 400 ${Math.round(13 * u)}px ${SERIF}`;
    const entry = (draw, text) => { draw(lx + 9 * u, y); c.fillStyle = INK; c.fillText(text, lx + 26 * u, y); y += row; };
    entry((x, yy) => { c.save(); c.translate(x, yy); c.beginPath(); c.moveTo(0, -7 * u); c.lineTo(4.5 * u, 5 * u); c.lineTo(0, 2.5 * u); c.lineTo(-4.5 * u, 5 * u); c.closePath(); c.fillStyle = RED; c.fill(); c.restore(); }, 'You are here');
    entry((x, yy) => { c.strokeStyle = BRASS; c.lineWidth = 1.8; c.beginPath(); c.arc(x, yy, 6 * u, 0, Math.PI * 2); c.stroke(); star(c, x, yy, 3.4 * u, BRASS); }, 'Where to go next');
    entry((x, yy) => { c.fillStyle = WATER; c.fillRect(x - 8 * u, yy - 5 * u, 16 * u, 10 * u); c.strokeStyle = 'rgba(40, 70, 72, 0.7)'; c.lineWidth = 0.6; c.beginPath(); for (let i = -8; i <= 8; i += 2) c.lineTo(x + i * u, yy + Math.sin(i) * 1.1); c.stroke(); }, 'Water');
    entry((x, yy) => { c.strokeStyle = INK; c.lineWidth = 0.6; c.strokeRect(x - 8 * u, yy - 5 * u, 16 * u, 10 * u); c.beginPath(); for (let i = -6; i <= 6; i += 3) { c.moveTo(x - 8 * u, yy + i * 0.7 * u); c.lineTo(x + 8 * u, yy + i * 0.7 * u); } c.stroke(); }, 'Stairs');
    entry((x, yy) => { c.fillStyle = INK; c.beginPath(); c.arc(x, yy, 2.6 * u, 0, Math.PI * 2); c.fill(); }, 'Columns');
    y += 4 * u;
    c.font = `italic 400 ${Math.round(11.5 * u)}px ${SERIF}`; c.fillStyle = 'rgba(58, 46, 34, 0.75)';
    c.textAlign = 'center';
    c.fillText('Rooms not yet visited', cx, y); y += 15 * u;
    c.fillText('are left blank.', cx, y);
    // scale bar at the foot of the margin
    if (scale > 0) {
      const m = scaleBar((box.w * 1.6) / scale), seg = m * scale, bx = cx - seg, by = box.y + box.h - 30 * u;
      for (let i = 0; i < 2; i++) { c.fillStyle = i ? PAPER : INK; c.fillRect(bx + i * seg, by, seg, 4); }
      c.strokeStyle = INK; c.lineWidth = 0.8; c.strokeRect(bx, by, seg * 2, 4);
      c.fillStyle = INK; c.font = `400 ${Math.round(11 * u)}px ${SERIF}`; c.textBaseline = 'top';
      c.fillText('0', bx, by + 8); c.fillText(String(m), bx + seg, by + 8); c.fillText(`${m * 2} metres`, bx + seg * 2 + 14 * u, by + 8);
    }
    c.font = `italic 400 ${Math.round(10.5 * u)}px ${SERIF}`; c.fillStyle = 'rgba(58, 46, 34, 0.6)'; c.textBaseline = 'bottom';
    c.fillText('Drawn for the Spa Commission, 1912', cx, box.y + box.h + 8);
  }

  _sound() { try { if (this.game.audio) this.game.audio.play('ui', { volume: 0.4 }); } catch (e) { /* sound is optional */ } }
}

function shapePath(c, r, X, Y, rectPath) {
  if (r.rect) { rectPath(r.rect); return; }
  r.poly.forEach(([x, z], i) => (i ? c.lineTo(X(x), Y(z)) : c.moveTo(X(x), Y(z))));
  c.closePath();
}

// Text with a soft paper halo under it.
function label(c, text, x, y, font, color) {
  c.font = font; c.lineJoin = 'round';
  c.strokeStyle = 'rgba(234, 223, 196, 0.92)'; c.lineWidth = 4; c.strokeText(text, x, y);
  c.fillStyle = color; c.fillText(text, x, y);
}

function spaced(c, text, cx, y, gap) {
  const widths = [...text].map((ch) => c.measureText(ch).width), total = widths.reduce((a, b) => a + b, 0) + gap * (text.length - 1);
  let x = cx - total / 2; const al = c.textAlign; c.textAlign = 'left';
  [...text].forEach((ch, i) => { c.fillText(ch, x, y); x += widths[i] + gap; });
  c.textAlign = al;
}

function rule(c, cx, y, w) {
  c.strokeStyle = 'rgba(58, 46, 34, 0.7)'; c.lineWidth = 0.8;
  c.beginPath(); c.moveTo(cx - w / 2, y); c.lineTo(cx - 6, y); c.moveTo(cx + 6, y); c.lineTo(cx + w / 2, y); c.stroke();
  c.save(); c.translate(cx, y); c.rotate(Math.PI / 4); c.strokeRect(-2.6, -2.6, 5.2, 5.2); c.restore();
}

function star(c, x, y, r, color) {
  c.fillStyle = color; c.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.42 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  c.closePath(); c.fill();
}

// An eight-pointed rose: the four main points half dark, half light, as engravers shaded them.
function compass(c, x, y, r) {
  c.save(); c.translate(x, y);
  c.strokeStyle = INK; c.lineWidth = 0.7;
  c.beginPath(); c.arc(0, 0, r * 0.78, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.arc(0, 0, r * 0.7, 0, Math.PI * 2); c.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, main = i % 2 === 0, L = main ? r : r * 0.6, w = main ? r * 0.17 : r * 0.12;
    const tip = [Math.sin(a) * L, -Math.cos(a) * L], l = [Math.sin(a - Math.PI / 2) * w, -Math.cos(a - Math.PI / 2) * w], rt = [-l[0], -l[1]];
    c.beginPath(); c.moveTo(0, 0); c.lineTo(tip[0], tip[1]); c.lineTo(l[0], l[1]); c.closePath();
    c.fillStyle = main ? INK : 'rgba(58, 46, 34, 0.6)'; c.fill();
    c.beginPath(); c.moveTo(0, 0); c.lineTo(tip[0], tip[1]); c.lineTo(rt[0], rt[1]); c.closePath();
    c.fillStyle = PAPER; c.fill(); c.stroke();
  }
  c.fillStyle = INK; c.font = `400 ${Math.round(r * 0.42)}px ${SERIF}`; c.textAlign = 'center'; c.textBaseline = 'bottom';
  c.fillText('N', 0, -r - 2);
  c.restore();
}

// Old paper: a warm sheet, darker toward the edges, foxing spots, faint grain, two fold
// creases, and a double rule round the edge. The same spots every time (a fixed seed).
function paper(c, W, H) {
  c.clearRect(0, 0, W, H);
  const g = c.createRadialGradient(W * 0.5, H * 0.45, Math.min(W, H) * 0.2, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
  g.addColorStop(0, '#efe5cc'); g.addColorStop(0.7, '#e3d4b2'); g.addColorStop(1, '#cdb88d');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  let seed = 1912; const R = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 1400; i++) { c.fillStyle = `rgba(90, 70, 40, ${0.03 + R() * 0.05})`; c.fillRect(R() * W, R() * H, 1, 1); }
  for (let i = 0; i < 26; i++) {
    const x = R() * W, y = R() * H, r = 2 + R() * 9;
    const f = c.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, `rgba(150, 100, 45, ${0.08 + R() * 0.12})`); f.addColorStop(1, 'rgba(150, 100, 45, 0)');
    c.fillStyle = f; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // fold creases: a light ridge beside a soft shadow, a third of the way across and half way down
  for (const [x0, y0, x1, y1] of [[W * 0.62, 0, W * 0.62, H], [0, H * 0.5, W, H * 0.5]]) {
    c.strokeStyle = 'rgba(255, 250, 235, 0.35)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    c.strokeStyle = 'rgba(110, 85, 50, 0.12)'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(x0 + 1.6, y0 + (y0 === y1 ? 1.6 : 0)); c.lineTo(x1 + 1.6, y1 + (y0 === y1 ? 1.6 : 0)); c.stroke();
  }
  const m = Math.max(16, Math.round(H * 0.035));
  c.strokeStyle = INK; c.lineWidth = 1.4; c.strokeRect(m, m, W - 2 * m, H - 2 * m);
  c.lineWidth = 0.6; c.strokeRect(m + 4, m + 4, W - 2 * m - 8, H - 2 * m - 8);
}

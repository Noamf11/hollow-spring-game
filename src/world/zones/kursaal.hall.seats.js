// kursaal.hall.seats.js: the seats of the auditorium, drawn as instances (one shape per part).
// Stalls: 24 rows on arcs round a point behind the stage, a centre aisle and two side aisles in
// line with the doors, an outer block of four by each wall. Circles: one row per step.
// Tip-up seats: most were folded up when the hall was closed; a few are down, some cushions are
// gone, a few seats were wrenched off their standards and lie tipped. Rows are solid (you walk
// along the aisles), each row as a low wall along the seat backs.
import * as THREE from 'three';
import { H, stallsY, bandY } from './kursaal.hall.plan.js';
import { offset, along, Tris, dice } from './kursaal.hall.geom.js';
import { seatParts } from './kursaal.hall.orn.js';
import { circleLines, BOX_LEVELS, BOX_Z } from './kursaal.hall.house.js';

// The stalls rows: arcs round (0, ROW_C) with radius R0 + PITCH * row; row A is the front one.
export const ROWS = 24, PITCH = 0.85, ROW_C = -128, R0 = 19.7;
const SEAT = 0.54;
// Seats along a row, as distances along the arc from the centre line (negative: west).
const BLOCKS = [[0.6, 12], [8.6, 4]];      // [where the block starts, how many seats]

export function buildSeats(b) {
  const rnd = dice(1871);
  // (one shape at every quality: these are merged into the baked light, and a bake only fits the shape
  // it was made for; finer ones at high and ultra cost the Kursaal its whole bake)
  const parts = b.cached('seatParts', () => seatParts(0));
  const S = new Seats(b, parts, rnd);
  // ---- stalls
  for (let r = 0; r < ROWS; r++) {
    const R = R0 + PITCH * r;
    for (const side of [-1, 1]) for (const [s0, n] of BLOCKS) {
      const row = [];
      for (let j = 0; j < n; j++) {
        const s = side * (s0 + SEAT / 2 + SEAT * j), a = s / R;
        const x = Math.sin(a) * R, z = ROW_C + Math.cos(a) * R;
        // keep out of the pit, and leave a passage a metre wide along its rail; keep off the walls
        if (z < H.pit.z1 + 1.0 && Math.abs(x) < H.pit.x1 + 0.8) continue;
        if (Math.abs(x) > H.rect[2] - 0.5) continue;
        // facing the middle of the arc (the stage)
        row.push({ x, y: stallsY(z), z, th: Math.atan2(x, z - ROW_C), end: j === n - 1 });
      }
      S.row(row, side);
    }
  }
  // ---- circles: one row per band, set back 0.45 m from the step's front edge
  for (const c of [H.dress, H.upper]) {
    const { F, nb } = circleLines(c);
    for (let k = 0; k < nb; k++) {
      const line = offset(F, k * c.band + 0.5, H.rect);
      const pts = along(line, SEAT, { start: 0.4, keep: (p) => Math.abs(p.x) < H.rect[2] - 0.45 && p.z < H.rect[3] - 0.45 && p.z > c.zEnd + 0.35 }).pts;
      // aisles: a gap every 13 seats, so people could get in and out
      let run = [], j = 0;
      for (const p of pts) {
        if (j % 14 === 13) { S.row(run, 1); run = []; j++; continue; }
        run.push({ x: p.x, y: bandY(c, k), z: p.z, th: Math.atan2(p.nx, p.nz), end: false });
        j++;
      }
      S.row(run, 1);
    }
  }
  // ---- boxes: two pairs of seats in each, turned toward the stage
  for (const sx of [-1, 1]) for (const L of BOX_LEVELS) for (let i = 0; i < 3; i++) {
    const zc = (BOX_Z[i] + BOX_Z[i + 1]) / 2;
    for (const [dx, dz] of [[0.75, -0.35], [0.75, 0.3], [1.55, -0.3], [1.55, 0.35]]) {
      const x = sx * (H.boxes.x + dx), z = zc + dz;
      S.seat({ x, y: L.y, z, th: Math.atan2(sx, 0.55) + (rnd() - 0.5) * 0.3, end: true }, true);
    }
  }
  S.flushCollision();
}

class Seats {
  constructor(b, parts, rnd) { this.b = b; this.p = parts; this.rnd = rnd; this.col = new Tris(); }
  // one seat: a standard on its left, the back and its frame, the cushion folded up or down;
  // end: also the standard on its right (the end of a row)
  seat(s, loose = false) {
    const { b, p, rnd } = this, M = new THREE.Matrix4().makeRotationY(s.th).setPosition(s.x, s.y, s.z);
    const roll = rnd();
    if (roll < 0.025 && !loose) {
      // wrenched off: the whole seat lies tipped forward in the aisle of its row
      const T = M.clone().multiply(new THREE.Matrix4().makeRotationX(-1.2).setPosition(0, 0.12, -0.35));
      for (const k of ['seat', 'back', 'frame']) b.inst(p[k], k === 'frame' ? 'seatWood' : 'velvet', T, { shadow: false });
      b.inst(p.standard, 'ironRusty', M, { shadow: false });
      return;
    }
    b.inst(p.standard, 'ironRusty', M, { shadow: false });
    if (s.end) b.inst(p.standard, 'ironRusty', M.clone().multiply(new THREE.Matrix4().makeTranslation(0.54 - 0.04, 0, 0)), { shadow: false });
    b.inst(p.back, 'velvet', M, { shadow: false });
    b.inst(p.frame, 'seatWood', M, { shadow: false });   // the back's shell: bent wood, dark with age
    if (roll < 0.07) return;                                    // the cushion is gone (floated off)
    // tip-up: folded up about its hinge at the back, or down (sat in, or the spring broke)
    const up = roll > 0.3;
    const hinge = new THREE.Matrix4().makeTranslation(0, 0.43, 0.17).multiply(new THREE.Matrix4().makeRotationX(up ? 1.35 : 0.03 + rnd() * 0.08)).multiply(new THREE.Matrix4().makeTranslation(0, -0.43, -0.17));
    b.inst(p.seat, 'velvet', M.clone().multiply(hinge), { shadow: false });
  }
  // a row of seats next to each other; side says which end gets the closing standard
  row(seats, side) {
    if (!seats.length) return;
    if (side < 0) seats = seats.slice().reverse();
    seats.forEach((s, i) => this.seat({ ...s, end: i === seats.length - 1 }));
    // collision: a low wall along the backs of the row (a seat-back high), from the first to the last
    const off = (s, d) => [s.x + Math.sin(s.th) * d, s.z + Math.cos(s.th) * d];
    for (let i = 0; i < seats.length; i++) {
      const s = seats[i], ax = Math.cos(s.th), az = -Math.sin(s.th);   // along the row
      const [cx, cz] = off(s, 0.12);
      const a = [cx - ax * 0.29, cz - az * 0.29], c = [cx + ax * 0.29, cz + az * 0.29];
      const y0 = s.y - 0.1, y1 = s.y + 0.85;
      this.col.quad([a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]]);
    }
  }
  flushCollision() { if (!this.col.empty) this.b.col.push(new Float32Array(this.col.P)); }
}

// Marked spots (T): a thin column of warm light rising from the place a player looked at, and a
// soft ring on the surface, for TUNING.coop.pingSeconds. Seen by everyone in the room, the
// player who marked it included. Calm on purpose: a beacon to walk to, not an alarm.
//
// One marker per player (a new one replaces their old one), drawn with two meshes: two draws
// while it shows, none when it does not. No light is added; the column glows by itself (it is
// drawn brighter than white, so the bloom gives it a halo).
import * as THREE from 'three';
import { TUNING } from '../tuning.js';
import { smoothstep } from '../util.js';

const BEAM_H = 3.2;

function beamTexture() {
  // bright at the foot, fading upward; soft at the sides
  const c = document.createElement('canvas'); c.width = 32; c.height = 128;
  const g = c.getContext('2d'), img = g.createImageData(32, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 32; x++) {
    const v = y / 127, u = Math.abs(x / 31 - 0.5) * 2;
    const a = Math.pow(v, 1.6) * (1 - u * u);
    const i = (y * 32 + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.round(a * 255);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function ringTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,0.55)'); r.addColorStop(0.45, 'rgba(255,255,255,0.18)'); r.addColorStop(0.72, 'rgba(255,255,255,0.75)'); r.addColorStop(0.82, 'rgba(255,255,255,0.12)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Markers {
  constructor(game) {
    this.game = game;
    this.list = new Map();          // key (a player) -> marker
    this.group = new THREE.Group(); this.group.name = 'coopMarkers';
    game.scene.add(this.group);
    this.beamGeo = new THREE.CylinderGeometry(0.05, 0.05, BEAM_H, 10, 1, true).translate(0, BEAM_H / 2, 0);
    this.ringGeo = new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2);
    this.beamTex = beamTexture(); this.ringTex = ringTexture();
  }

  // Show (or move) the marker of `key` at p for `seconds` (less when it was marked a while ago).
  show(key, p, color, seconds = TUNING.coop.pingSeconds) {
    let m = this.list.get(key);
    if (!m) {
      const mat = (map, k) => new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1, 1, 1).multiplyScalar(k), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false });
      const beam = new THREE.Mesh(this.beamGeo, mat(this.beamTex, 2.2)), ring = new THREE.Mesh(this.ringGeo, mat(this.ringTex, 1.6));
      beam.renderOrder = ring.renderOrder = 7;
      const g = new THREE.Group(); g.add(beam, ring); this.group.add(g);
      m = { g, beam, ring, t: 0, life: seconds, pos: new THREE.Vector3() };
      this.list.set(key, m);
    }
    m.pos.set(p.x, p.y, p.z); m.g.position.copy(m.pos); m.ring.position.y = 0.02;
    m.t = 0; m.life = seconds; m.g.visible = true;
    const c = new THREE.Color(0xffd9a0);
    try { if (color) c.lerp(new THREE.Color(color), 0.45); } catch (e) { /* keep the warm white */ }
    m.beam.material.color.copy(c).multiplyScalar(2.2); m.ring.material.color.copy(c).multiplyScalar(1.6);
    return m;
  }

  update(dt) {
    for (const [key, m] of this.list) {
      if (!m.g.visible) continue;
      m.t += dt;
      // rises out of the ground, breathes gently, fades at the end
      const k = smoothstep(0, 0.5, m.t) * (1 - smoothstep(m.life - 1.5, m.life, m.t));
      const breathe = 0.85 + 0.15 * Math.sin(m.t * 2.6);
      m.beam.scale.set(1, Math.max(0.01, smoothstep(0, 0.6, m.t)), 1);
      m.beam.material.opacity = k * breathe; m.ring.material.opacity = k;
      m.ring.scale.setScalar(0.8 + 0.25 * Math.sin(m.t * 2.6) * 0.5 + 0.2 * (1 - smoothstep(0, 0.5, m.t)));
      if (m.t >= m.life) { m.g.visible = false; }
    }
  }

  // markers on screen, for their labels: [{ key, pos, alpha }]
  visible(out = []) {
    out.length = 0;
    for (const [key, m] of this.list) if (m.g.visible) out.push({ key, pos: m.pos, alpha: m.beam.material.opacity, left: m.life - m.t });
    return out;
  }

  remove(key) {
    const m = this.list.get(key); if (!m) return;
    this.group.remove(m.g); m.beam.material.dispose(); m.ring.material.dispose();
    this.list.delete(key);
  }

  dispose() {
    for (const k of [...this.list.keys()]) this.remove(k);
    this.game.scene.remove(this.group);
    this.beamGeo.dispose(); this.ringGeo.dispose(); this.beamTex.dispose(); this.ringTex.dispose();
  }
}

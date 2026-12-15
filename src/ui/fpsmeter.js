// The frame-rate meter: a small line in the top left corner, switched with F3 or in Settings
// (Performance). It shows the real speed on this computer, so a player can tell us numbers
// instead of "it feels slow":
//   frames a second · milliseconds per frame (and the worst frame of that second) · the render
//   scale (share of the screen's pixels really drawn, and the picture size)
// Updated once a second from the time between the frames the browser actually shows.
import { h } from './dom.js';
import { FrameStats } from '../engine/framestats.js';

export class FpsMeter {
  constructor(game) {
    this.game = game;
    this.stats = new FrameStats();
    this.el = h('div', { class: 'hs-fps', 'aria-hidden': 'true' });
    this.el.style.cssText = 'position:fixed;left:10px;top:8px;z-index:50;pointer-events:none;display:none;' +
      'font:500 12px/1.35 ui-monospace,Menlo,Consolas,monospace;color:#f3ead7;background:rgba(10,9,8,0.55);padding:3px 7px;border-radius:4px;white-space:pre;';
    document.body.append(this.el);
    this.on = false;
    this.show(!!game.settings.fpsMeter);
    game.events.on('settings', (s) => this.show(!!s.fpsMeter));
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'F3' || e.repeat) return;
      e.preventDefault();
      game.applySettings({ fpsMeter: !this.on });
    });
  }

  show(on) {
    if (on === this.on) return;
    this.on = on;
    this.el.style.display = on ? 'block' : 'none';
    if (on) this.el.textContent = '… fps';
  }

  // ms: time since the previous shown frame (main.js, every frame)
  frame(ms) {
    if (!this.stats.push(ms) || !this.on) return;
    const s = this.stats, g = this.game, c = g.renderer && g.renderer.domElement;
    const scale = g.renderScale ? g.renderScale() : (g.Q ? g.Q.scale : 1);
    this.el.textContent = `${s.fps} fps · ${s.avg.toFixed(1)} ms (worst ${Math.round(s.worst)})\n` +
      `scale ${Math.round(scale * 100)}%${c ? ` · ${c.width}×${c.height}` : ''}${g.hdr && g.hdr.active ? ' · HDR' : ''}`;
  }
}

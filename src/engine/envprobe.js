// envprobe.js: reflections.
//
// A shiny floor shows the room. To know what to show, we photograph the room from one point in
// all six directions (a "cube map") and let shiny surfaces look things up in that photo. Two
// extra steps make it convincing:
//   1. three.js blurs the photo into several levels of sharpness, so rough surfaces can use a
//      blurry copy and polished ones a sharp copy (this is called PMREM).
//   2. "box projection": a plain cube map behaves as if the room were infinitely far away, so
//      reflections slide around when you move. We pretend the room is a box of known size and
//      work out which spot of the box each reflected ray actually hits (see hsBoxProject in
//      materials.js). The window's reflection then stays under the window.
import * as THREE from 'three';
import { GU } from './materials.js';

export class EnvProbe {
  constructor(game) {
    this.game = game;
    const size = game.Q.envSize || 256;
    this.cubeRT = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.cubeCam = new THREE.CubeCamera(0.1, 600, this.cubeRT);
    this.pmrem = new THREE.PMREMGenerator(game.renderer);
    this.rt = null;
    this.zone = null;
    this.dirty = false;
    GU.tEnvCube.value = this.cubeRT.texture;
  }

  // A zone file says:  b.env = { pos: [x,y,z], min: [x,y,z], max: [x,y,z] }
  capture(zone) {
    if (!zone || !zone.env) return;
    const g = this.game, r = g.renderer;
    GU.uEnvPos.value.fromArray(zone.env.pos); GU.uEnvMin.value.fromArray(zone.env.min); GU.uEnvMax.value.fromArray(zone.env.max);
    const disc = g.env.sky.material.uniforms.showSunDisc, dv = disc.value, stars = g.env.stars.visible;
    const spot = g.player && g.player.flashlight ? g.player.flashlight.light : null, si = spot ? spot.intensity : 0;
    disc.value = 0; g.env.stars.visible = false; if (spot) spot.intensity = 0;
    const rt = r.getRenderTarget(), ac = r.autoClear;
    r.autoClear = true;
    r.shadowMap.needsUpdate = true;
    this.cubeCam.position.fromArray(zone.env.pos);
    this.cubeCam.update(r, g.scene);
    this.rt = this.pmrem.fromCubemap(this.cubeRT.texture, this.rt);
    g.scene.environment = this.rt.texture;
    r.setRenderTarget(rt); r.autoClear = ac;
    disc.value = dv; g.env.stars.visible = stars; if (spot) spot.intensity = si;
    this.zone = zone.name; this.dirty = false;
    r.shadowMap.needsUpdate = true;
  }
}

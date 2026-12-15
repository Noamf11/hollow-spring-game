// warmup.js: the slow first-time work, done while the loading screen is still up.
//
// The first time a material is drawn, the browser builds its shader, and on some computers (Apple
// ones in particular) the graphics driver builds it once more for the exact kind of picture it is
// drawn into. The first time a texture is drawn, it is copied to the graphics card. Each of these
// takes from a few to a few hundred milliseconds, and the frame that needs it waits. Left for
// later, they happen while playing: every new corner you turn to shows a new material, and the
// game shows a frame now and then until everything has been seen once. That is the stutter that
// "gets better after a while".
//
// So before the loading screen goes away:
//   1. every material of every loaded zone is compiled for the picture it is drawn into (in the
//      background where the browser can: compileAsync), also the ones not in view yet;
//   2. every texture is sent to the graphics card;
//   3. the scene is drawn once through the whole chain (shadow map, scene, water, see-through
//      layer, post effects) with nothing skipped for being out of view, so the driver has met
//      every material in every kind of picture it will be drawn into.
import { nextFrame } from '../util.js';

// Everything drawable under `root`, with its materials.
function eachMaterial(root, fn) {
  root.traverse((o) => {
    if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.material) return;
    if (Array.isArray(o.material)) o.material.forEach((m) => m && fn(m, o)); else fn(o.material, o);
  });
}

// The textures a material reads: its maps, and the textures among a shader's uniforms.
function texturesOf(m, out) {
  for (const k in m) { const v = m[k]; if (v && v.isTexture) out.add(v); }
  if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k] && m.uniforms[k].value; if (v && v.isTexture) out.add(v); }
}

// Sends every loaded texture to the graphics card. Pictures drawn into by the game (render
// targets) and textures whose picture has not arrived yet are left alone.
export function uploadTextures(renderer, scene) {
  const set = new Set();
  eachMaterial(scene, (m) => texturesOf(m, set));
  if (scene.environment) set.add(scene.environment);
  let n = 0;
  for (const t of set) {
    if (t.isRenderTargetTexture || t.isDepthTexture || t.version === 0) continue;
    try { renderer.initTexture(t); n++; } catch (e) { /* only a speed-up */ }
  }
  return n;
}

// The whole warm-up. `game.post` must have its pictures (call after game.resize()).
export async function warmUp(game, progress = () => {}) {
  const r = game.renderer, scene = game.scene, cam = game.camera, T = game.post.targets;
  const t0 = performance.now(), stats = { programs: 0, textures: 0, ms: 0 };
  const before = r.info.programs ? r.info.programs.length : 0;
  // 1. Shaders, for the scene's own picture (a shader drawn to a different kind of picture would
  //    be a different shader). compile() does the work now; compileAsync then waits, without
  //    blocking, for browsers that finish shaders in the background. (Where they cannot, three.js
  //    would warn in the console on every compileAsync: plain compile() there.)
  const prev = r.getRenderTarget();
  let wait = null;
  try {
    r.setRenderTarget(T.scene);
    if (r.extensions.has('KHR_parallel_shader_compile')) wait = r.compileAsync(scene, cam); else r.compile(scene, cam);
  } catch (e) { /* only a speed-up */ } finally { r.setRenderTarget(prev); }
  if (wait) { try { await wait; } catch (e) { /* only a speed-up */ } }
  progress(0.4);
  // 2. Textures.
  stats.textures = uploadTextures(r, scene);
  await nextFrame();
  progress(0.7);
  // 3. One frame with nothing culled: every visible thing is drawn once, into every picture
  //    (shadow map included) it is drawn into while playing.
  const kept = [];
  scene.traverse((o) => { if (o.frustumCulled && (o.isMesh || o.isPoints || o.isLine || o.isSprite)) { o.frustumCulled = false; kept.push(o); } });
  try { game.render(); } catch (e) { console.warn('Hollow Spring: warm-up frame failed', e); } finally { for (const o of kept) o.frustumCulled = true; }
  await nextFrame();
  progress(1);
  stats.programs = (r.info.programs ? r.info.programs.length : 0) - before;
  stats.ms = Math.round(performance.now() - t0);
  return stats;
}

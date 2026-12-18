// uniformsync.js: send the shared uniform arrays to each shader only when it lacks them.
//
// The arrays in GU (materials.js: baked-light weights, pools, tide lines, stained windows) are
// the same for every material, and a WebGL program keeps a uniform's value until it is set
// again. three.js cannot know they are shared, so it sent every one of them again each time it
// switched material: about 2 600 of the 5 000 uniform calls of a frame in the town.
// Here each program remembers which version of each array it holds. Just before three.js starts
// using a program (gl.useProgram, after which it uploads the material's uniforms), each array's
// `needsUpdate` is set to whether that program lacks its current version; three.js skips the
// ones set to false. Every draw (renderer.render) first looks for arrays that changed and marks
// them to be sent again, so a program that stays in use across a change still gets them. (They
// only change between draws: in the game's update, never while three.js is drawing.)
export function syncSharedUniforms(renderer, uniforms) {
  const gl = renderer.getContext(), list = uniforms.filter((u) => u && u.value && u.value.length !== undefined);
  const snap = list.map((u) => Float64Array.from(u.value)), ver = list.map(() => 1);
  const key = Symbol('hsShared');
  // Finds arrays whose values changed since the last look: a new version, sent to every program.
  const check = () => {
    for (let i = 0; i < list.length; i++) {
      const a = list[i].value, s = snap[i];
      let same = a.length === s.length;
      for (let k = 0; same && k < a.length; k++) if (a[k] !== s[k] && !(a[k] !== a[k] && s[k] !== s[k])) same = false;
      if (!same) { if (s.length === a.length) s.set(a); else snap[i] = Float64Array.from(a); ver[i]++; list[i].needsUpdate = true; }
    }
  };
  const use = gl.useProgram;
  gl.useProgram = function (p) {
    if (p) {
      const have = p[key] || (p[key] = new Int32Array(list.length));
      for (let i = 0; i < list.length; i++) {
        const need = have[i] !== ver[i];
        list[i].needsUpdate = need;
        if (need) have[i] = ver[i];   // three.js uploads them right after switching program
      }
    }
    return use.call(this, p);
  };
  const render = renderer.render;
  renderer.render = function (scene, camera) { check(); return render.call(this, scene, camera); };
  return { check, versions: ver };
}

// Maps the same names as the import map in index.html to files in vendor/.
const root = new URL('../vendor/', import.meta.url);
const MAP = { 'three': 'three/three.module.js', 'three-mesh-bvh': 'three-mesh-bvh/index.module.js',
  '@dimforge/rapier3d-compat': 'rapier3d-compat/rapier.js',
  'three-gpu-pathtracer': 'three-gpu-pathtracer/index.module.js',
  'three/examples/jsm/postprocessing/Pass.js': 'three-gpu-pathtracer/three-addons/Pass.js' };
export async function resolve(spec, ctx, next) {
  if (MAP[spec]) return next(new URL(MAP[spec], root).href, ctx);
  if (spec.startsWith('three/addons/')) return next(new URL('three/addons/' + spec.slice('three/addons/'.length), root).href, ctx);
  return next(spec, ctx);
}

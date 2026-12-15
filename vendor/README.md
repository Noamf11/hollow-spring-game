# vendor/: libraries the game loads, copied in so the page needs nothing from the internet

Each folder is an unmodified copy of a published package (never edit these files; to update,
copy a newer release over and note it here). The import map in `index.html` (and
`tests/resolve-vendor.mjs` for the Node tests) tells the code where each name lives.

| Folder | Package | Version | Licence | What we copied |
| --- | --- | --- | --- | --- |
| `three/` | [three](https://www.npmjs.com/package/three) | 0.187.0 | MIT (`three/LICENSE`) | `build/three.module.js`, `build/three.core.js`, the addons we use |
| `three-mesh-bvh/` | [three-mesh-bvh](https://www.npmjs.com/package/three-mesh-bvh) | 0.10.1 | MIT | `build/index.module.js` |
| `three-gpu-pathtracer/` | [three-gpu-pathtracer](https://www.npmjs.com/package/three-gpu-pathtracer) | 0.0.28 | MIT (`three-gpu-pathtracer/LICENSE`) | `build/index.module.js` |
| `three-gpu-pathtracer/three-addons/` | three, file `examples/jsm/postprocessing/Pass.js` | 0.187.0 | MIT (its `LICENSE`) | the one three.js addon the path tracer imports |

## three-gpu-pathtracer: why 0.0.28 and not the newest (0.0.31)

The ray-traced view (`src/engine/raytrace.js`) draws with the game's own WebGL2 renderer, so
it can hand its picture straight to our post effects (same tone mapping and film grade) without
copying it between two graphics contexts. From 0.0.29 on, the package only contains its WebGPU
path tracer (it needs `three/webgpu`, `three/tsl` and a WebGPU-capable browser); the WebGL
classes we use (`PathTracingRenderer`, `PathTracingSceneGenerator`) were removed. 0.0.28
(published 2 Nov 2026) is the last release that has them, and it already asks for
three >= 0.187 and three-mesh-bvh >= 0.9.17, so it runs on the copies above.

Imports it makes: `three`, `three-mesh-bvh` and `three/examples/jsm/postprocessing/Pass.js`
(mapped in the import map to `three-gpu-pathtracer/three-addons/Pass.js`). Nothing else.

Network: checked that the build makes no requests at run time (no `fetch`, no workers, no
image or HDR downloads; the blue-noise and Sobol tables it needs are computed in code). The few
web addresses in it are inside comments. The source map (`index.module.js.map`) was left out.

Files were taken from the npm tarballs (`npm pack three-gpu-pathtracer@0.0.28`,
`npm pack three@0.187.0`) on 14 Dec 2026.
SHA-256 `index.module.js` 58dfa7b7504eb76094336382da6ff73a839b4a4d2cdb475b630b8001302da6dd,
`three-addons/Pass.js` 444b409c235ead986893c472e720da1b779a56985c7d10b279c7944b52bd61c5.

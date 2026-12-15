# Rapier 3D (compat build)

The physics engine for things that move on their own: chairs, crates, bottles, balls, floating
planks (see `src/physics/rigid.js`).

- Package: `@dimforge/rapier3d-compat`, version **0.21.0**, from the npm registry (14 Dec 2026).
- File: `rapier.js` is the package's `dist/rapier.mjs`, unchanged except for its name: web
  servers send `.js` files as JavaScript, but many send `.mjs` as unknown bytes, which a browser
  refuses to run as a module. It carries the engine's WebAssembly inside it as text (base64), so
  the game never fetches a separate `.wasm` file.
- npm integrity: `sha512-tCl1HPGwOhn5a...AwDrAjAi2FdPA==` (shasum 5b2636e7fcf7360db7ad6d2caf44adc8a75cbfdc).
  sha256 of the file: 02dc6a4e2fffc013bab08fbb44fa68f501d8303615e9afe4c7d89ad4eedda0d0.
- Licence: Apache License 2.0 (see `LICENSE`, copied from the package).
- Found by the import map in `index.html` (and by `tests/resolve-vendor.mjs` in Node) under the
  name `@dimforge/rapier3d-compat`.

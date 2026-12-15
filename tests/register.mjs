// Lets Node tests import game modules that say `import ... from 'three'` (in the browser the
// import map in index.html does this). Use: node --import ./tests/register.mjs --test ...
import { register } from 'node:module';
register('./resolve-vendor.mjs', import.meta.url);

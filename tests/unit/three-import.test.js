// The Node test setup can load three.js and the collision library like the browser does.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
test('three and three-mesh-bvh load in Node', () => {
  const g = new THREE.BoxGeometry(1, 1, 1); const bvh = new MeshBVH(g);
  assert.equal(THREE.REVISION, '187'); assert.ok(bvh.geometry === g);
});

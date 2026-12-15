"""Test-only stand-in for tools/bake/bake.py (tests/unit/remotebake.test.js uploads it in its
place): takes the same options, writes a few result files where the real bake writes them,
and prints log lines, in well under a second. It needs no Blender."""
import argparse
import json
import os
import random
import time

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
ap = argparse.ArgumentParser()
ap.add_argument('--zone')
ap.add_argument('--device', default='cpu')
ap.add_argument('--samples', type=int, default=32)
ap.add_argument('--probe-samples', type=int, default=512)
ap.add_argument('--force', action='store_true')
ap.add_argument('--reference', action='store_true')
a = ap.parse_args()
scene = json.load(open(os.path.join(ROOT, 'tools', 'bake', 'cache', a.zone, 'scene.json')))
print(f'[bake] device: {a.device}, zone {a.zone}, scene {scene["name"]}', flush=True)
cache = os.path.join(ROOT, 'tools', 'bake', 'cache', a.zone, f'fake-s{a.samples}-p{a.probe_samples}')
out = os.path.join(ROOT, 'assets', 'lightmaps', a.zone)
os.makedirs(cache, exist_ok=True)
os.makedirs(out, exist_ok=True)
rng = random.Random(7)
# half random, half empty: like a lightmap page (charts on an empty background)
data = bytes(rng.getrandbits(8) for _ in range(150_000)) + bytes(150_000)
open(os.path.join(cache, 'sun-0.npy'), 'wb').write(data)
for layer in ('sun', 'sky', 'lamps'):
    print(f'[bake] {layer}: all 1 pages baked in 0 s', flush=True)
    time.sleep(0.05)
json.dump({'times': {'sun': [0.1, 0.0]}, 'samples': a.samples}, open(os.path.join(cache, 'done.json'), 'w'))
json.dump({'zone': a.zone, 'pages': 1}, open(os.path.join(out, 'lightmap.json'), 'w'))
print('[bake] done in 0 s', flush=True)

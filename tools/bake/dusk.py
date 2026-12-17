"""Adds a dusk bake to a zone's golden-hour bake, as its two dusk layers (docs/town.md, section 9).

The baked sun layer holds only bounced sunlight (the direct sun is live, with sharp shadows), so two
bakes made with the sun in two places can be cross-faded as the clock runs without doubled shadows.

    node tools/export-zone.js --zone town --time 2 --as townDusk
    node tools/bake/remote.js --zone townDusk          (or bake.py --zone townDusk on this machine)
    python3 -I tools/bake/dusk.py --zone town

Reads assets/lightmaps/<zone>Dusk/ (the same geometry, lit at dusk) and writes into
assets/lightmaps/<zone>/:
  sunDusk-<page>.webp, skyDusk-<page>.webp   (the dusk bake's sun and sky pages, as they are)
  lightmap.json   two more layers, and `bakeDusk`: the dusk sun and sky the layers were baked with
                  (src/engine/lightmaps.js weighs each layer against its own bake's light)
  probes.json     the probe grid's two dusk layers after the three golden ones
Then removes the <zone>Dusk folder. Only the standard library: no Blender needed.
"""
import argparse
import base64
import json
import os
import shutil
import struct
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DUSK = {'sun': 'sunDusk', 'sky': 'skyDusk'}


def read_probes(folder, man):
    p = json.load(open(os.path.join(folder, man['probes']['file'])))
    raw = base64.b64decode(p['data'])
    n = len(raw) // 4
    return list(struct.unpack('<%df' % n, raw))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--zone', required=True)
    ap.add_argument('--keep', action='store_true', help='keep the <zone>Dusk folder')
    a = ap.parse_args()
    out = os.path.join(ROOT, 'assets', 'lightmaps', a.zone)
    src = os.path.join(ROOT, 'assets', 'lightmaps', a.zone + 'Dusk')
    man = json.load(open(os.path.join(out, 'lightmap.json')))
    dman = json.load(open(os.path.join(src, 'lightmap.json')))
    if dman['hash'] != man['hash']:
        sys.exit(f"the dusk bake is of other geometry ({dman['hash']}, the zone's bake is {man['hash']}): export and bake both again")
    if dman['pages'] != man['pages'] or dman['size'] != man['size']:
        sys.exit('the dusk bake has other pages')
    # a second run replaces the dusk layers it added before
    man['layers'] = [l for l in man['layers'] if l['name'] not in DUSK.values()]
    for f in os.listdir(out):
        if f.startswith(tuple(v + '-' for v in DUSK.values())):
            os.remove(os.path.join(out, f))
    for name, new in DUSK.items():
        layer = next(l for l in dman['layers'] if l['name'] == name)
        files = []
        for f in layer['files']:
            ren = {k: f[k].replace(name + '-', new + '-', 1) for k in ('rgb', 'm')}
            for k in ('rgb', 'm'):
                shutil.copyfile(os.path.join(src, f[k]), os.path.join(out, ren[k]))
            files.append(ren)
        man['layers'].append({'name': new, 'range': layer['range'], 'files': files})
    man['bakeDusk'] = {k: dman['bake'][k] for k in ('time', 'sun', 'fill') if k in dman['bake']}
    man['bakeDusk']['date'] = dman['bake'].get('date')
    # probes: [layer][probe][9][3], golden layers first, then the dusk sun and sky
    pr, dpr = man['probes'], dman['probes']
    count = pr['res'][0] * pr['res'][1] * pr['res'][2] * 27
    gold = read_probes(out, man)
    dusk = read_probes(src, dman)
    keep = [n for n in pr['layers'] if n not in DUSK.values()]
    gold = gold[:len(keep) * count]
    for name in DUSK:
        li = dpr['layers'].index(name)
        gold += dusk[li * count:(li + 1) * count]
    pr['layers'] = keep + list(DUSK.values())
    if len(gold) != len(pr['layers']) * count:
        sys.exit('probe data has the wrong size')
    data = struct.pack('<%df' % len(gold), *gold)
    json.dump({'encoding': 'base64 of little-endian float32', 'count': len(gold),
               'data': base64.b64encode(data).decode('ascii')}, open(os.path.join(out, pr['file']), 'w'))
    json.dump(man, open(os.path.join(out, 'lightmap.json'), 'w'), indent=1)
    total = sum(os.path.getsize(os.path.join(out, f)) for f in os.listdir(out))
    print(f'{a.zone}: dusk layers added, {len(man["layers"])} layers, {total / 1048576:.2f} MB')
    if not a.keep:
        shutil.rmtree(src)


if __name__ == '__main__':
    main()

"""Turns a bake's raw float results into the small files the game loads (assets/lightmaps/<zone>/).

Light can be far brighter than white (a wall next to a lamp, the floor in a sun patch), but WebP
pictures hold 8 bits per channel. The trick is RGBM: store the colour scaled to fit, and next to
it a multiplier M saying how much to scale it back up. Two refinements:
  - square-root first (v = sqrt(c / range)), so dark corners keep as many steps as bright ones
    (the eye sees relative differences: a step from 0.01 to 0.02 matters as much as 1 to 2);
  - colour and M in TWO files (<layer>-<page>.webp and <layer>-<page>.m.webp): a browser that
    decodes a picture with an alpha channel multiplies the colour by it and rounds, which would
    destroy the colour of exactly the dark pixels (small M) that need it most.
Decoding (src/engine/lightmaps.js): v = rgb * M, c = v * v * range.
Rows: Blender's glTF import turns the game's v into 1 - v, so Blender bakes every page upside
down. The rows are flipped back here, so that picture row 0 (the top) is the game's v = 0: the
game copies the pixels straight into the graphics card, where row 0 is v = 0 too.

    tools/bake/.venv/bin/python -I tools/bake/encode.py --zone greatHall    (again, from the cache)
    tools/bake/.venv/bin/python -I tools/bake/encode.py --selftest
"""
import json
import os
import sys
import time

import numpy as np

ENCODING = 'rgbm-sqrt-split'


def rgbm_encode(c, rng):
    """c: (..., 3) linear values >= 0. Returns (rgb uint8 (..., 3), m uint8 (...))."""
    v = np.sqrt(np.clip(c / rng, 0, 1))
    m = np.ceil(np.clip(v.max(axis=-1), 1 / 255, 1) * 255) / 255
    rgb = np.clip(np.round(v / m[..., None] * 255), 0, 255).astype(np.uint8)
    return rgb, np.round(m * 255).astype(np.uint8)


def rgbm_decode(rgb, m, rng):
    v = rgb.astype(np.float32) / 255 * (m.astype(np.float32) / 255)[..., None]
    return v * v * rng


def layer_range(pages):
    """The brightest light worth keeping exactly: a little above nearly the brightest covered
    pixel (the few brighter ones, right next to a bulb, are clipped)."""
    vals = np.concatenate([p[..., :3].max(axis=-1)[p[..., 3] > 0.5] for p in pages])
    if not len(vals):
        return 1.0
    return float(max(1e-3, np.percentile(vals, 99.95) * 1.1))


def write_probes(info, cache, out, layers, meta):
    """A zone baked into its probe grid only (the Deep's districts): lightmap.json and probes.json,
    no pages. The game checks `probeKey` against the zone it builds (deep.sets.js)."""
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if f.endswith('.webp') or f in ('probes.bin', 'probes.json', 'lightmap.json'):
            os.remove(os.path.join(out, f))
    import base64
    pr = np.load(os.path.join(cache, 'probes.npy')).astype('<f4')      # (layers, points, 9, 3)
    json.dump({'encoding': 'base64 of little-endian float32', 'count': int(pr.size),
               'data': base64.b64encode(pr.tobytes()).decode('ascii')}, open(os.path.join(out, 'probes.json'), 'w'))
    manifest = {
        'version': 1, 'zone': info['zone'], 'probeKey': info['probeKey'], 'encoding': 'probes-only',
        'bake': {'water': info.get('water'), 'samples': meta['probe_samples'], 'seconds': round(meta['seconds']),
                 'date': time.strftime('%Y-%m-%d'), 'lamps': len(info['lamps']),
                 'meaning': {'sky': "the water's light from the surface, direct and bounced",
                             'lamps': 'all lamps and glowing bulbs, neon and windows, direct and bounced, through the water'}},
        'probes': {'file': 'probes.json', 'min': info['gi']['min'], 'max': info['gi']['max'], 'res': info['gi']['res'],
                   'layers': layers, 'layout': 'float32 [layer][probe: x fastest, then y, then z][9 coefficients][r, g, b]'},
    }
    json.dump(manifest, open(os.path.join(out, 'lightmap.json'), 'w'), indent=1)
    print(f"[encode] wrote {out}: probes only, {pr.shape[1]} points, {os.path.getsize(os.path.join(out, 'probes.json')) / 1048576:.2f} MB", flush=True)


def write_zone(info, cache, out, layers, meta, probe_pts, rgb_quality=92):
    from PIL import Image
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if f.endswith('.webp') or f in ('probes.bin', 'probes.json', 'lightmap.json'):
            os.remove(os.path.join(out, f))
    lm = info['lightmap']
    manifest = {
        'version': 1, 'zone': info['zone'], 'hash': lm['hash'], 'size': lm['size'], 'pages': lm['pages'],
        'pad': lm['pad'], 'density': lm['density'], 'encoding': ENCODING, 'layers': [],
        'bake': {
            'time': info['bakeTime'], 'sun': info['sun'], 'fill': info['fill'],
            'skyStrength': meta['sky_strength'], 'samples': meta['samples'], 'probeSamples': meta['probe_samples'],
            # where the sky light came from (bake.py photo_world / skyhdr.py): picture, turn, sun taken out
            'sky': meta.get('sky'),
            'seconds': round(meta['seconds']), 'date': time.strftime('%Y-%m-%d'),
            # what each layer holds (the game adds them up in this sense)
            'meaning': {'sun': 'sunlight after at least one bounce (direct sun is live)', 'sky': 'sky light, direct and bounced', 'lamps': 'all lamps, direct and bounced, in their colours'},
        },
    }
    total = 0
    for layer in layers:
        pages = [np.flipud(np.load(os.path.join(cache, f'{layer}-{p}.npy')).astype(np.float32)) for p in range(lm['pages'])]
        rng = layer_range(pages)
        files = []
        err = []
        for p, a in enumerate(pages):
            rgb, m = rgbm_encode(np.maximum(a[..., :3], 0), rng)
            fc, fm = f'{layer}-{p}.webp', f'{layer}-{p}.m.webp'
            if rgb_quality >= 100:
                Image.fromarray(rgb, 'RGB').save(os.path.join(out, fc), 'WEBP', lossless=True, method=6)
            else:
                Image.fromarray(rgb, 'RGB').save(os.path.join(out, fc), 'WEBP', quality=rgb_quality, method=6)
            Image.fromarray(m, 'L').save(os.path.join(out, fm), 'WEBP', lossless=True, method=6)
            back_rgb = np.array(Image.open(os.path.join(out, fc)).convert('RGB'))
            back_m = np.array(Image.open(os.path.join(out, fm)).convert('L'))
            cov = a[..., 3] > 0.5
            dec = rgbm_decode(back_rgb, back_m, rng)
            ref = np.minimum(a[..., :3], rng)
            lum = lambda x: x @ np.array([0.2126, 0.7152, 0.0722])
            rel = np.abs(lum(dec) - lum(ref))[cov] / np.maximum(lum(ref)[cov], rng * 1e-3)
            err.append(float(np.percentile(rel, 99)))
            sz = os.path.getsize(os.path.join(out, fc)) + os.path.getsize(os.path.join(out, fm))
            total += sz
            files.append({'rgb': fc, 'm': fm})
        entry = {'name': layer, 'range': rng, 'files': files}
        if layer == 'lamps':
            # which lamp groups this layer holds (the game fades it with these groups' switches)
            entry['groups'] = sorted({l['group'] for l in info['lamps']})
        manifest['layers'].append(entry)
        print(f'[encode] {layer}: range {rng:.3f}, 99% of pixels within {max(err) * 100:.1f} % of the baked value', flush=True)
    pr = np.load(os.path.join(cache, 'probes.npy')).astype('<f4')      # (layers, points, 9, 3)
    # The page host serves only known file types (no .bin), so the float32 bytes go into JSON as
    # base64: a third bigger, and read back bit for bit (src/engine/lightmaps.js, decodeProbes).
    import base64
    json.dump({'encoding': 'base64 of little-endian float32', 'count': int(pr.size),
               'data': base64.b64encode(pr.tobytes()).decode('ascii')}, open(os.path.join(out, 'probes.json'), 'w'))
    total += os.path.getsize(os.path.join(out, 'probes.json'))
    manifest['probes'] = {'file': 'probes.json', 'min': info['gi']['min'], 'max': info['gi']['max'], 'res': info['gi']['res'],
                          'layers': layers, 'layout': 'float32 [layer][probe: x fastest, then y, then z][9 coefficients][r, g, b]'}
    json.dump(manifest, open(os.path.join(out, 'lightmap.json'), 'w'), indent=1)
    print(f'[encode] wrote {out}: {total / 1048576:.2f} MB', flush=True)
    return manifest


def selftest():
    r = np.random.default_rng(3)
    c = np.concatenate([r.uniform(0, 4, (5000, 3)), r.uniform(0, 0.01, (5000, 3)), np.zeros((1, 3))])
    rgb, m = rgbm_encode(c, 4.0)
    d = rgbm_decode(rgb, m, 4.0)
    lum = lambda x: x @ np.array([0.2126, 0.7152, 0.0722])
    rel = np.abs(lum(d) - lum(c)) / np.maximum(lum(c), 4e-3)
    print('selftest: worst relative error', float(rel.max()))
    assert rel.max() < 0.03
    print('ok')


if __name__ == '__main__':
    if '--selftest' in sys.argv:
        selftest()
    else:
        here = os.path.dirname(os.path.abspath(__file__))
        sys.path.insert(0, here)
        zone = sys.argv[sys.argv.index('--zone') + 1] if '--zone' in sys.argv else 'greatHall'
        root = os.path.abspath(os.path.join(here, '..', '..'))
        src = os.path.join(root, 'tools', 'bake', 'cache', zone)
        info = json.load(open(os.path.join(src, 'scene.json')))
        # newest finished bake of this zone's current fingerprint
        cands = [d for d in os.listdir(src) if d.startswith(info['lightmap']['hash']) and os.path.exists(os.path.join(src, d, 'done.json'))]
        if not cands:
            sys.exit('no finished bake for fingerprint ' + info['lightmap']['hash'])
        cache = os.path.join(src, sorted(cands, key=lambda d: os.path.getmtime(os.path.join(src, d, 'done.json')))[-1])
        meta = json.load(open(os.path.join(cache, 'done.json')))
        q = int(sys.argv[sys.argv.index('--quality') + 1]) if '--quality' in sys.argv else 92
        write_zone(info, cache, os.path.join(root, 'assets', 'lightmaps', zone), ['sun', 'sky', 'lamps'], meta, None, q)

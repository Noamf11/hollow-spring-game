"""Fetch CC0 photo surfaces, decals and HDR skies from Poly Haven and ambientCG.

Run from the project folder, with -I because it reads downloaded files:

    python3 -I tools/cc0/fetch.py                # everything in manifest.json
    python3 -I tools/cc0/fetch.py marble_white   # only these names

Why this exists: photographed surfaces are what make a room look real, and code-drawn
textures could not get there. Downloads happen here, while building; the game itself
only ever loads its own files from assets/.

What it writes:
- assets/surfaces/<name>/albedo.webp, normal.webp, arm.webp
  (arm = ambient occlusion in red, roughness in green, metalness in blue, the order three.js
  reads them in). Decals get an alpha channel in albedo.webp.
- assets/skies/<name>.webp: the HDR sky as RGBM (see encode_rgbm) plus <name>.json with its range.
- assets/surfaces/index.json and assets/skies/index.json: size in metres, source page, use.
- a line per file in assets/SOURCES.md.
The original HDR files stay in .cache/cc0/ (not published); the light bake reads them from there.

Downloads are untrusted data: each goes into its own new, empty folder, archives are opened
by this script (never extracted blindly), and only image files are taken out of them.
"""
import hashlib
import io
import json
import os
import re
import shutil
import sys
import urllib.request
import zipfile

import numpy as np
from PIL import Image

ROOT = os.getcwd()
MANIFEST = os.path.join(ROOT, 'tools', 'cc0', 'manifest.json')
CACHE = os.path.join(ROOT, '.cache', 'cc0')
UA = {'User-Agent': 'hollow-spring-build/1.0'}
DATE = '14 Dec 2026'
NAME_OK = re.compile(r'^[a-z0-9_]+$')


def get(url, binary=True):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r:
        data = r.read()
    return data if binary else json.loads(data)


def fresh_dir(*parts):
    d = os.path.join(CACHE, 'dl', *parts)
    if os.path.isdir(d):
        shutil.rmtree(d)
    os.makedirs(d)
    return d


def save_webp(img, path, quality, lossless=False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, 'WEBP', quality=quality, method=6, lossless=lossless, exact=True)


def to_size(img, res):
    return img if img.size == (res, res) and img.width == img.height else img.resize((res, res), Image.LANCZOS)


# ---------- Poly Haven ----------

def ph_file(files, key, res, fmt='jpg'):
    try:
        return files[key][f'{res}k'][fmt]
    except KeyError:
        return None


def fetch_ph_surface(item, res):
    pid = item['id']
    info = get(f'https://api.polyhaven.com/info/{pid}', binary=False)
    files = get(f'https://api.polyhaven.com/files/{pid}', binary=False)
    work = fresh_dir(item['name'])
    maps = {}
    for key in ('Diffuse', 'nor_gl', 'arm', 'AO', 'Rough'):
        f = ph_file(files, key, res)
        if not f:
            continue
        data = get(f['url'])
        if hashlib.md5(data).hexdigest() != f['md5']:
            raise RuntimeError(f'{pid} {key}: checksum does not match')
        p = os.path.join(work, f'{key}.jpg')
        open(p, 'wb').write(data)
        maps[key] = Image.open(p)
    albedo = maps['Diffuse'].convert('RGB')
    normal = maps['nor_gl'].convert('RGB')
    if 'arm' in maps:
        arm = maps['arm'].convert('RGB')
    else:
        ao = maps.get('AO', Image.new('L', albedo.size, 255)).convert('L')
        rough = maps['Rough'].convert('L')
        arm = Image.merge('RGB', (ao, rough, Image.new('L', albedo.size, 0)))
    dims = info.get('dimensions') or [1000, 1000]
    return {
        'albedo': albedo, 'normal': normal, 'arm': arm,
        'size': [round(dims[0] / 1000, 3), round(dims[1] / 1000, 3)],
        'page': f'https://polyhaven.com/a/{pid}',
        'site': 'Poly Haven', 'title': info.get('name', pid),
    }


def fetch_ph_sky(item, res):
    pid = item['id']
    files = get(f'https://api.polyhaven.com/files/{pid}', binary=False)
    f = files['hdri'][f'{res}k']['hdr']
    work = fresh_dir('sky_' + item['name'])
    data = get(f['url'])
    if hashlib.md5(data).hexdigest() != f['md5']:
        raise RuntimeError(f'{pid}: checksum does not match')
    path = os.path.join(work, f'{pid}_{res}k.hdr')
    open(path, 'wb').write(data)
    keep = os.path.join(CACHE, 'skies')
    os.makedirs(keep, exist_ok=True)
    kept = os.path.join(keep, f'{item["name"]}.hdr')
    shutil.copyfile(path, kept)
    return read_hdr(data), kept


# ---------- ambientCG ----------

def fetch_acg(item, res):
    aid = item['id']
    q = get(f'https://ambientcg.com/api/v2/full_json?id={aid}&include=downloadData', binary=False)
    asset = q['foundAssets'][0]
    downloads = asset['downloadFolders']['default']['downloadFiletypeCategories']['zip']['downloads']
    want = f'{res}K-JPG'
    dl = next(d for d in downloads if d['attribute'] == want)
    work = fresh_dir(item['name'])
    zdata = get(dl['downloadLink'])
    zpath = os.path.join(work, 'download.zip')
    open(zpath, 'wb').write(zdata)
    imgs = {}
    with zipfile.ZipFile(zpath) as z:
        for info in z.infolist():
            base = os.path.basename(info.filename)
            # Only plain image names; nothing with folders, links or odd characters.
            if info.is_dir() or not re.match(r'^[A-Za-z0-9_\-]+\.(jpg|png)$', base):
                continue
            if info.file_size > 64 * 1024 * 1024:
                continue
            m = re.search(r'_(Color|NormalGL|Roughness|Metalness|AmbientOcclusion|Opacity)\.(jpg|png)$', base)
            if m:
                imgs[m.group(1)] = Image.open(io.BytesIO(z.read(info)))
    albedo = imgs['Color'].convert('RGB')
    size = albedo.size
    normal = imgs['NormalGL'].convert('RGB') if 'NormalGL' in imgs else Image.new('RGB', size, (128, 128, 255))
    ao = imgs['AmbientOcclusion'].convert('L') if 'AmbientOcclusion' in imgs else Image.new('L', size, 255)
    rough = imgs['Roughness'].convert('L') if 'Roughness' in imgs else Image.new('L', size, 200)
    metal = imgs['Metalness'].convert('L') if 'Metalness' in imgs else Image.new('L', size, 0)
    arm = Image.merge('RGB', (ao, rough, metal))
    if 'Opacity' in imgs:
        albedo = albedo.copy()
        albedo.putalpha(imgs['Opacity'].convert('L').resize(size))
    dx = asset.get('dimensionX') or 0
    dy = asset.get('dimensionY') or 0
    # ambientCG gives sizes in centimetres, or 0 when unknown.
    msize = [round(dx / 100, 3), round(dy / 100, 3)] if dx and dy else item.get('size', [1, 1])
    return {
        'albedo': albedo, 'normal': normal, 'arm': arm, 'size': msize,
        'page': f'https://ambientcg.com/view?id={aid}',
        'site': 'ambientCG', 'title': asset.get('displayName', aid),
    }


# ---------- HDR ----------

def read_hdr(data):
    """Read a Radiance .hdr (RGBE) file into a float32 array (h, w, 3)."""
    pos = 0
    header_end = data.index(b'\n\n') + 2
    header = data[:header_end].decode('latin-1')
    if 'FORMAT=32-bit_rle_rgbe' not in header:
        raise RuntimeError('not an RGBE .hdr file')
    line_end = data.index(b'\n', header_end)
    dims = data[header_end:line_end].decode('latin-1').split()
    if dims[0] != '-Y' or dims[2] != '+X':
        raise RuntimeError('unexpected .hdr orientation ' + ' '.join(dims))
    h, w = int(dims[1]), int(dims[3])
    pos = line_end + 1
    out = np.zeros((h, w, 4), dtype=np.uint8)
    buf = np.frombuffer(data, dtype=np.uint8)
    for y in range(h):
        if buf[pos] == 2 and buf[pos + 1] == 2 and (int(buf[pos + 2]) << 8 | int(buf[pos + 3])) == w:
            pos += 4
            for c in range(4):
                x = 0
                while x < w:
                    n = int(buf[pos]); pos += 1
                    if n > 128:
                        n -= 128
                        out[y, x:x + n, c] = buf[pos]; pos += 1
                    else:
                        out[y, x:x + n, c] = buf[pos:pos + n]; pos += n
                    x += n
        else:
            out[y] = buf[pos:pos + w * 4].reshape(w, 4)
            pos += w * 4
    e = out[..., 3].astype(np.int32)
    scale = np.where(e > 0, np.ldexp(1.0, e - 136), 0.0).astype(np.float32)
    return out[..., :3].astype(np.float32) * scale[..., None]


def encode_rgbm(rgb, rng):
    """RGBM: colour = rgb * a * range, with rgb stored as is (linear) and a the multiplier.

    8 bits per channel cannot hold a sky's range directly. Storing a shared multiplier in alpha
    keeps about 8 bits of precision at every brightness up to `range`; brighter pixels (the sun
    disc) are clipped, because the game draws the sun as its own light.
    """
    c = np.clip(rgb / rng, 0, 1)
    m = np.clip(np.max(c, axis=2), 1e-6, 1)
    m = np.ceil(m * 255) / 255
    rgb8 = np.clip(np.round(c / m[..., None] * 255), 0, 255).astype(np.uint8)
    a8 = np.clip(np.round(m * 255), 1, 255).astype(np.uint8)
    return Image.fromarray(np.dstack([rgb8, a8]), 'RGBA')


# ---------- main ----------

def sources_line(path, entry, item):
    return (f'| `{path}` | {entry["site"]}: {entry["title"]} ({entry["page"]}) | CC0 1.0 | '
            f'{item.get("use", "")} | {DATE} |')


def main():
    manifest = json.load(open(MANIFEST))
    only = set(sys.argv[1:])
    lines = []
    surf_index_path = os.path.join(ROOT, 'assets', 'surfaces', 'index.json')
    sky_index_path = os.path.join(ROOT, 'assets', 'skies', 'index.json')
    surf_index = json.load(open(surf_index_path)) if os.path.exists(surf_index_path) else {}
    sky_index = json.load(open(sky_index_path)) if os.path.exists(sky_index_path) else {}

    for item in manifest['surfaces'] + manifest['decals']:
        name = item['name']
        if not NAME_OK.match(name) or (only and name not in only):
            continue
        res = item.get('res', manifest.get('res', 1))
        print('surface', name, '<-', item['src'], item['id'], flush=True)
        e = fetch_ph_surface(item, res) if item['src'] == 'polyhaven' else fetch_acg(item, res)
        px = 1024 * res
        out = os.path.join(ROOT, 'assets', 'surfaces', name)
        decal = e['albedo'].mode == 'RGBA'
        save_webp(to_size(e['albedo'], px), os.path.join(out, 'albedo.webp'), 88 if decal else 84)
        # Normals: lossy WebP bends them visibly at low quality, so they get a high setting.
        save_webp(to_size(e['normal'], px), os.path.join(out, 'normal.webp'), 92)
        save_webp(to_size(e['arm'], px), os.path.join(out, 'arm.webp'), 86)
        surf_index[name] = {'size': e['size'], 'decal': decal, 'source': e['page'],
                            'use': item.get('use', ''), 'tint': item.get('tint')}
        for f in ('albedo', 'normal', 'arm'):
            lines.append(sources_line(f'assets/surfaces/{name}/{f}.webp', e, item))

    for item in manifest['skies']:
        name = item['name']
        if not NAME_OK.match(name) or (only and name not in only):
            continue
        print('sky', name, '<-', item['id'], flush=True)
        rgb, kept = fetch_ph_sky(item, item.get('res', 2))
        rng = float(item.get('range', 16))
        img = encode_rgbm(rgb, rng)
        out = os.path.join(ROOT, 'assets', 'skies', f'{name}.webp')
        save_webp(img, out, 92)
        lum = rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
        clipped = float(np.mean(lum > rng))
        # Where the sun (the brightest point above the horizon) is, as a fraction across the
        # picture: the game turns the sky so this side faces its own sun (src/engine/skydome.js).
        upper = lum[: lum.shape[0] // 2]
        sun_row, sun_col = np.unravel_index(np.argmax(upper), upper.shape)
        sky_index[name] = {'range': rng, 'encoding': 'rgbm', 'size': [img.width, img.height],
                           'clippedFraction': round(clipped, 6),
                           'meanLuminance': round(float(lum.mean()), 4),
                           'sunU': round((sun_col + 0.5) / lum.shape[1], 4),
                           'sunElevation': round(90 - (sun_row + 0.5) / lum.shape[0] * 180, 1),
                           'source': f'https://polyhaven.com/a/{item["id"]}', 'use': item.get('use', ''),
                           'hdr': os.path.relpath(kept, ROOT)}
        e = {'site': 'Poly Haven', 'title': item['id'], 'page': f'https://polyhaven.com/a/{item["id"]}'}
        lines.append(sources_line(f'assets/skies/{name}.webp', e, item))

    os.makedirs(os.path.dirname(surf_index_path), exist_ok=True)
    os.makedirs(os.path.dirname(sky_index_path), exist_ok=True)
    json.dump(surf_index, open(surf_index_path, 'w'), indent=1, sort_keys=True)
    json.dump(sky_index, open(sky_index_path, 'w'), indent=1, sort_keys=True)

    # Add each file's line to SOURCES.md once (a rerun replaces the old line for that file).
    src_path = os.path.join(ROOT, 'assets', 'SOURCES.md')
    text = open(src_path).read() if os.path.exists(src_path) else '# Sources\n'
    head = '\n## CC0 photo surfaces, decals and HDR skies (tools/cc0/fetch.py)\n\n| File | Source | Licence | Used for | Date |\n|---|---|---|---|---|\n'
    if head.strip() not in text:
        text = text.rstrip('\n') + '\n' + head
    for line in lines:
        path = line.split('`')[1]
        text = '\n'.join(l for l in text.split('\n') if f'`{path}`' not in l)
        text = text.rstrip('\n') + '\n' + line
    open(src_path, 'w').write(text.rstrip('\n') + '\n')
    print('done:', len(lines), 'files')


if __name__ == '__main__':
    main()

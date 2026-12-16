"""Fetch CC0 models from Poly Haven and turn each into one small GLB for the game.

Run from the project folder, with -I because it reads downloaded files:

    python3 -I tools/cc0/models.py                 # everything in tools/cc0/models.json
    python3 -I tools/cc0/models.py lifebuoy jug_01 # only these (Poly Haven ids, any case)
    python3 -I tools/cc0/models.py --index-only    # rebuild index.json from the GLBs already made

Why: furniture and small things left behind are what make a room look lived in, and Poly Haven
has well made, real-size, CC0 ones. Downloads happen here, while building; the game only ever
loads its own files from assets/models/.

For each model:
1. its glTF at 1k (the .gltf, its .bin and its 1k JPEG textures) goes into its own new, empty
   folder under .cache/cc0/models/dl/<name>/. Every file name is checked (plain names only, no
   folders other than textures/, no '..'), every file's MD5 is checked against the API, and the
   .gltf may only point at those files.
2. glTF Transform (npx @gltf-transform/cli, a build-time tool, never shipped) packs it into one
   GLB: textures resized to 512 or 1024 px and stored as WebP, the scene flattened and its meshes
   joined per material (fewer draw calls), geometry simplified down to a triangle budget and
   quantized (KHR_mesh_quantization: smaller, and three.js reads it without any decoder), then
   moved so that its origin is the middle of its footprint, on the floor.
3. this script reads the finished GLB back and writes into assets/models/index.json what the
   game needs to know without opening it: size, triangles, materials, file size, and a physics
   shape (a box, or the points of a convex hull) for the physics engine.
4. assets/SOURCES.md gets a line for the GLB.
"""
import base64
import hashlib
import json
import math
import os
import re
import shutil
import struct
import subprocess
import sys
import urllib.request

import numpy as np

ROOT = os.getcwd()
MANIFEST = os.path.join(ROOT, 'tools', 'cc0', 'models.json')
CACHE = os.path.join(ROOT, '.cache', 'cc0', 'models')
OUT = os.path.join(ROOT, 'assets', 'models')
SOURCES = os.path.join(ROOT, 'assets', 'SOURCES.md')
UA = {'User-Agent': 'hollow-spring-build/1.0'}
DATE = '14 Dec 2026'
GLTF_TRANSFORM = ['npx', '--yes', '@gltf-transform/cli@4.5.1']
FILE_OK = re.compile(r'^(textures/)?[A-Za-z0-9_\-]+(\.[A-Za-z0-9_\-]+)*\.(jpg|jpeg|png|bin|gltf)$')
SOURCES_HEAD = '## CC0 models (tools/cc0/models.py)'


def get(url, binary=True):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=180) as r:
        data = r.read()
    return data if binary else json.loads(data)


def fresh_dir(name):
    d = os.path.join(CACHE, 'dl', name)
    if os.path.isdir(d):
        shutil.rmtree(d)
    os.makedirs(d)
    return d


def reusable(work, want):
    if not os.path.isdir(work):
        return False
    have = {os.path.relpath(os.path.join(r, f), work) for r, _, fs in os.walk(work) for f in fs}
    if have != set(want):
        return False
    return all(hashlib.md5(open(os.path.join(work, k), 'rb').read()).hexdigest() == v['md5'] for k, v in want.items())


def safe_name(n):
    return bool(FILE_OK.match(n)) and '..' not in n and not n.startswith('/')


# ---------------------------------------------------------------- download

def download(item):
    pid = item['id']
    name = pid.lower()
    info = get(f'https://api.polyhaven.com/info/{pid}', binary=False)
    files = get(f'https://api.polyhaven.com/files/{pid}', binary=False)
    g = files['gltf']['1k']['gltf']
    want = {os.path.basename(g['url']): g}
    for k, v in g['include'].items():
        want[k] = v
    for k, v in want.items():
        if not safe_name(k):
            raise RuntimeError(f'{pid}: refusing odd file name {k!r}')
        if not v['url'].startswith('https://dl.polyhaven.org/'):
            raise RuntimeError(f'{pid}: file {k} is not on dl.polyhaven.org')
    work = os.path.join(CACHE, 'dl', name)
    # A folder from an earlier run is used again only if it holds exactly these files, each with
    # the checksum Poly Haven gives for it now; otherwise everything is fetched into a new folder.
    if not reusable(work, want):
        work = fresh_dir(name)
        os.makedirs(os.path.join(work, 'textures'))
    for k, v in want.items():
        if os.path.exists(os.path.join(work, k)):
            continue
        data = get(v['url'])
        if hashlib.md5(data).hexdigest() != v['md5']:
            raise RuntimeError(f'{pid} {k}: checksum does not match')
        with open(os.path.join(work, k), 'wb') as f:
            f.write(data)
    gltf_name = os.path.basename(g['url'])
    if not safe_name(gltf_name) or not gltf_name.endswith('.gltf'):
        raise RuntimeError(f'{pid}: unexpected glTF name {gltf_name!r}')
    path = os.path.join(work, gltf_name)
    doc = json.load(open(path))
    # The glTF may only reference the files we checked: nothing outside its folder, no web addresses.
    for res in doc.get('buffers', []) + doc.get('images', []):
        uri = res.get('uri')
        if uri is not None and uri not in want:
            raise RuntimeError(f'{pid}: glTF points at {uri!r}, which was not downloaded and checked')
    return path, info, src_triangles(doc, work)


def src_triangles(doc, work):
    n = 0
    for m in doc.get('meshes', []):
        for p in m['primitives']:
            if 'indices' in p:
                n += doc['accessors'][p['indices']]['count'] // 3
            else:
                n += doc['accessors'][p['attributes']['POSITION']]['count'] // 3
    # each mesh counts once per node that uses it
    uses = {}
    for node in doc.get('nodes', []):
        if 'mesh' in node:
            uses[node['mesh']] = uses.get(node['mesh'], 0) + 1
    total = 0
    for i, m in enumerate(doc.get('meshes', [])):
        t = 0
        for p in m['primitives']:
            acc = doc['accessors'][p['indices']] if 'indices' in p else doc['accessors'][p['attributes']['POSITION']]
            t += acc['count'] // 3
        total += t * uses.get(i, 0)
    return total or n


# ---------------------------------------------------------------- convert

def run(args):
    r = subprocess.run(args, cwd=ROOT, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError('command failed: ' + ' '.join(args) + '\n' + r.stdout[-2000:] + r.stderr[-2000:])
    return r.stdout


def convert(item, src, src_tris, out):
    tmp = os.path.join(CACHE, 'work')
    os.makedirs(tmp, exist_ok=True)
    name = item['id'].lower()
    a, b, c = (os.path.join(tmp, f'{name}.{k}.glb') for k in 'abc')
    cap = item.get('tris', 4000)
    tex = int(item.get('tex', 1024))
    ratio = min(1.0, cap / max(1, src_tris))
    args = GLTF_TRANSFORM + ['optimize', src, a,
                             '--compress', 'false',      # quantized at the end, with smaller normals
                             '--texture-compress', 'false', '--texture-size', str(tex),
                             '--instance', 'false', '--palette', 'false',
                             # a set (four bottles, three goblets) keeps one mesh per object, so
                             # the game can place and move each one by itself
                             '--join-meshes', 'false' if item.get('split') else 'true',
                             '--join-named', 'false' if item.get('split') else 'true',
                             '--simplify', 'true' if ratio < 0.999 else 'false']
    if ratio < 0.999:
        # error: how far (as a share of the model's size) a corner may move. Enough to reach the
        # budget on dense scans, small enough to keep the outline of legs and rims.
        args += ['--simplify-ratio', f'{ratio:.4f}', '--simplify-error', str(item.get('error', 0.004))]
    run(args)
    # The colour carries most of what the eye reads; the bumps (normal) and the occlusion /
    # roughness / metal map (arm) are kept at half size on the bigger models, which halves the file.
    # (some 1k sets come with bigger pictures: every texture is brought down to `tex` first)
    steps = [('*', tex)]
    if tex >= 1024:
        steps += [('*_nor_gl', tex // 2), ('*_arm', tex // 2), ('*_rough', tex // 2), ('*_metal', tex // 2)]
    cur, spare = a, [b, c]
    for pat, px in steps:
        dst = spare.pop(0)
        run(GLTF_TRANSFORM + ['resize', cur, dst, '--pattern', pat, '--width', str(px), '--height', str(px)])
        spare.append(cur)
        cur = dst
    # WebP: the bumps a little finer than the rest (blocky normals show as a crawling sheen)
    for slots, q in (('normalTexture', 82), ('!normalTexture', item.get('quality', 74))):
        dst = spare.pop(0)
        run(GLTF_TRANSFORM + ['webp', cur, dst, '--slots', slots, '--quality', str(q), '--effort', '90'])
        spare.append(cur)
        cur = dst
    dst = spare.pop(0)
    run(GLTF_TRANSFORM + ['center', cur, dst, '--pivot', 'below'])
    # Vertices stored as small integers (KHR_mesh_quantization: three.js reads it with no decoder):
    # positions in 14 bits of the model's box, normals in 8 bits (half a degree: not visible in the light
    # on a 2 m chair), texture places in 12. About half the bytes of plain floats.
    run(GLTF_TRANSFORM + ['quantize', dst, out, '--quantize-normal', '8'])
    for p in (a, b, c):
        if os.path.exists(p):
            os.remove(p)


# ---------------------------------------------------------------- read a GLB back

COMP = {5120: ('b', 1, 127.0), 5121: ('B', 1, 255.0), 5122: ('h', 2, 32767.0), 5123: ('H', 2, 65535.0),
        5125: ('I', 4, None), 5126: ('f', 4, None)}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def pack_glb(glb_path, dst):
    """The page host serves no .glb files, so each model ships as JSON holding its GLB bytes in
    base64 (src/world/kit/models.js unpacks it). The bytes are the GLB's, unchanged."""
    data = open(glb_path, 'rb').read()
    doc = {'encoding': 'base64 of a binary glTF (.glb)', 'bytes': len(data),
           'data': base64.b64encode(data).decode('ascii')}
    with open(dst, 'w') as f:
        json.dump(doc, f, separators=(',', ':'))


def read_glb(path):
    data = open(path, 'rb').read()
    magic, version, length = struct.unpack_from('<III', data, 0)
    if magic != 0x46546C67 or version != 2:
        raise RuntimeError(f'{path}: not a GLB 2.0 file')
    off, doc, binc = 12, None, b''
    while off < length:
        clen, ctype = struct.unpack_from('<II', data, off)
        chunk = data[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A:
            doc = json.loads(chunk.decode('utf-8'))
        elif ctype == 0x004E4942:
            binc = chunk
        off += 8 + clen
    return doc, binc


def write_glb(path, doc, binc):
    j = json.dumps(doc, separators=(',', ':')).encode('utf-8')
    j += b' ' * (-len(j) % 4)
    binc = binc + b'\0' * (-len(binc) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(j) + 8 + len(binc)))
        f.write(struct.pack('<II', len(j), 0x4E4F534A) + j)
        f.write(struct.pack('<II', len(binc), 0x004E4942) + binc)


def fit_local(item, src, dst):
    """A generated model comes at no real size (its longest side about 2 units) and with every
    surface fully rough. This copy is scaled so that its longest side is item['length'] metres
    (the real car's length) and given item['roughness'] (paint and glass have a sheen)."""
    doc, binc = read_glb(src)
    gi = glb_info(src)
    longest = max(gi['max'][i] - gi['min'][i] for i in range(3))
    k = item['length'] / longest if item.get('length') else 1.0
    scene = doc['scenes'][doc.get('scene', 0)]
    doc['nodes'].append({'name': item['id'], 'children': scene['nodes'], 'scale': [k, k, k]})
    scene['nodes'] = [len(doc['nodes']) - 1]
    if item.get('roughness') is not None:
        for m in doc.get('materials', []):
            m.setdefault('pbrMetallicRoughness', {})['roughnessFactor'] = item['roughness']
    write_glb(dst, doc, binc)
    return dst


def accessor(doc, binc, i):
    acc = doc['accessors'][i]
    if 'sparse' in acc:
        raise RuntimeError('sparse accessor not handled here')
    fmt, size, norm = COMP[acc['componentType']]
    n, k = acc['count'], NCOMP[acc['type']]
    bv = doc['bufferViews'][acc['bufferView']]
    start = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    stride = bv.get('byteStride', size * k)
    dt = np.dtype('<' + fmt)
    raw = np.frombuffer(binc, dtype=np.uint8, count=stride * (n - 1) + size * k, offset=start)
    rows = np.lib.stride_tricks.as_strided(raw, shape=(n, size * k), strides=(stride, 1))
    out = np.ascontiguousarray(rows).view(dt).reshape(n, k).astype(np.float64)
    if acc.get('normalized') and norm:
        out = np.maximum(out / norm, -1.0)
    return out


def node_matrix(node):
    if 'matrix' in node:
        return np.array(node['matrix'], dtype=np.float64).reshape(4, 4).T
    t = node.get('translation', [0, 0, 0])
    x, y, z, w = node.get('rotation', [0, 0, 0, 1])
    s = node.get('scale', [1, 1, 1])
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4)
    M[:3, :3] = R * np.array(s)[None, :]
    M[:3, 3] = t
    return M


def hull_points(P, n=64):
    # The farthest corner of the model in each of n directions spread evenly over the sphere.
    # The physics engine wraps its convex hull round them: it hugs the model closely, with few
    # enough points to stay cheap.
    k = np.arange(n) + 0.5
    phi = np.arccos(1 - 2 * k / n)
    th = math.pi * (1 + 5 ** 0.5) * k
    D = np.c_[np.cos(th) * np.sin(phi), np.cos(phi), np.sin(th) * np.sin(phi)]
    # and the six straight ways, so the hull always reaches the model's box on every side
    D = np.vstack([D, np.eye(3), -np.eye(3)])
    idx = np.unique(np.argmax(P @ D.T, axis=0))
    return np.unique(np.round(P[idx], 3), axis=0)


def glb_info(path):
    doc, binc = read_glb(path)
    pts, tris, prims, parts = [], 0, 0, []
    def walk(i, parent, top):
        nonlocal tris, prims
        node = doc['nodes'][i]
        M = parent @ node_matrix(node)
        if 'mesh' in node:
            for p in doc['meshes'][node['mesh']]['primitives']:
                P = accessor(doc, binc, p['attributes']['POSITION'])
                W = (np.c_[P, np.ones(len(P))] @ M.T)[:, :3]
                pts.append(W)
                top['pts'].append(W)
                cnt = doc['accessors'][p['indices']]['count'] if 'indices' in p else len(P)
                tris += cnt // 3
                top['tris'] += cnt // 3
                prims += 1
        for c in node.get('children', []):
            walk(c, M, top)
    scene = doc['scenes'][doc.get('scene', 0)]
    for r in scene['nodes']:
        top = {'name': doc['nodes'][r].get('name', f'part{r}'), 'node': r, 'pts': [], 'tris': 0}
        walk(r, np.eye(4), top)
        if top['pts']:
            parts.append(top)
    P = np.vstack(pts)
    lo, hi = P.min(0), P.max(0)
    hull = hull_points(P)
    for t in parts:
        Q = np.vstack(t.pop('pts'))
        t['min'] = [round(float(v), 4) for v in Q.min(0)]
        t['max'] = [round(float(v), 4) for v in Q.max(0)]
        t['hull'] = [round(float(v), 3) for v in hull_points(Q, 48).reshape(-1)]
    mats = [m.get('name', '') for m in doc.get('materials', [])]
    texsz = []
    for im in doc.get('images', []):
        texsz.append(im.get('mimeType', ''))
    return {
        'min': [round(float(v), 4) for v in lo], 'max': [round(float(v), 4) for v in hi],
        'tris': int(tris), 'draws': int(prims), 'materials': mats, 'textures': len(doc.get('images', [])),
        'hull': [round(float(v), 3) for v in hull.reshape(-1)],
        'parts': parts,
        'webp': all(t == 'image/webp' for t in texsz),
        'quantized': 'KHR_mesh_quantization' in doc.get('extensionsUsed', []),
    }


# ---------------------------------------------------------------- index and sources

def physics_for(item, info):
    lo, hi = info['min'], info['max']
    half = [round((hi[i] - lo[i]) / 2, 4) for i in range(3)]
    mid = [round((hi[i] + lo[i]) / 2, 4) for i in range(3)]
    if item.get('physics', 'box') == 'hull':
        return {'hull': info['hull']}
    return {'box': half, 'at': mid}


def parts_for(item, info):
    # The objects of a set, each with its own place in the file, size, and physics shape. The
    # mass of the set is shared out by the size of each object's box.
    if not item.get('split') or len(info['parts']) < 2:
        return None
    # The pieces of one object (a suitcase's lid, clasp and handle) stay together: the manifest's
    # `group` pattern, matched at the start of each piece's name, names the object it belongs to.
    pat = re.compile(item['group']) if item.get('group') else None
    groups = {}
    for p in info['parts']:
        m = pat.match(p['name']) if pat else None
        groups.setdefault(m.group(0) if m else p['name'], []).append(p)
    if len(groups) < 2:
        return None
    objs = []
    for key, ps in groups.items():
        H = np.vstack([np.array(p['hull'], dtype=float).reshape(-1, 3) for p in ps])
        objs.append({'name': key, 'nodes': [p['node'] for p in ps], 'tris': sum(p['tris'] for p in ps),
                     'min': [min(p['min'][i] for p in ps) for i in range(3)],
                     'max': [max(p['max'][i] for p in ps) for i in range(3)],
                     'hull': [round(float(v), 3) for v in hull_points(H, 48).reshape(-1)]})
    vols = [max(1e-6, (p['max'][0] - p['min'][0]) * (p['max'][1] - p['min'][1]) * (p['max'][2] - p['min'][2])) for p in objs]
    out = []
    for p, v in zip(objs, vols):
        out.append({'name': p['name'], 'nodes': p['nodes'], 'tris': p['tris'], 'min': p['min'], 'max': p['max'],
                    'mass': round(item.get('mass', 5) * v / sum(vols), 3), 'physics': physics_for(item, p)})
    return out


def sources_lines(entries):
    lines = [SOURCES_HEAD, '',
             'Converted by glTF Transform: textures to WebP (512 or 1024 px), geometry simplified to a triangle '
             'budget and quantized, origin moved to the middle of the footprint on the floor. Unchanged otherwise.', '',
             '| File | Source | Licence | Used for | Date |', '|---|---|---|---|---|']
    for e in sorted(entries.values(), key=lambda x: x['file']):
        src = e.get('source') or f"Poly Haven: {e['title']} ({e['page']})"
        lines.append(f"| `assets/models/{e['file']}` | {src} | {e.get('licence') or 'CC0 1.0'} | {e['use']} | {e.get('date') or DATE} |")
    lines.append(f"| `assets/models/index.json` | Written by tools/cc0/models.py: what each model above is, its size, "
                 f"mass and physics shape | ours, like the code | src/world/kit/models.js | {DATE} |")
    lines.append('')
    return lines


def write_sources(entries):
    text = open(SOURCES).read() if os.path.exists(SOURCES) else ''
    block = '\n'.join(sources_lines(entries))
    if SOURCES_HEAD in text:
        start = text.index(SOURCES_HEAD)
        nxt = text.find('\n## ', start + len(SOURCES_HEAD))
        text = text[:start] + block + (text[nxt + 1:] if nxt >= 0 else '')
    else:
        text = text.rstrip('\n') + '\n\n' + block
    open(SOURCES, 'w').write(text)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    index_only = '--index-only' in sys.argv
    manifest = json.load(open(MANIFEST))['models']
    want = {a.lower() for a in args}
    os.makedirs(OUT, exist_ok=True)
    idx_path = os.path.join(OUT, 'index.json')
    index = json.load(open(idx_path)) if os.path.exists(idx_path) else {}
    index.pop('_about', None)
    old = dict(index)
    meta_path = os.path.join(CACHE, 'meta.json')
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    failed = []
    for item in manifest:
        name = item['id'].lower()
        if want and name not in want:
            continue
        # the GLB is kept in the cache; what ships is its packed copy (see pack_glb)
        out = os.path.join(CACHE, 'glb', name + '.glb')
        packed = os.path.join(OUT, name + '.glb.json')
        try:
            if not index_only and item.get('local'):
                # A model made once elsewhere (a paid generation from a photo: see its `source`),
                # kept as a GLB in the cache. Without that file, what is already packed stays.
                src = os.path.join(ROOT, item['local'])
                if os.path.exists(src):
                    src_tris = glb_info(src)['tris']
                    os.makedirs(os.path.join(CACHE, 'work'), exist_ok=True)
                    src = fit_local(item, src, os.path.join(CACHE, 'work', name + '.src.glb'))
                    os.makedirs(os.path.dirname(out), exist_ok=True)
                    convert(item, src, src_tris, out)
                    os.remove(src)
                    meta[name] = {'title': item.get('title', item['id']), 'src_tris': src_tris, 'authors': []}
            elif not index_only:
                src, info, src_tris = download(item)
                os.makedirs(os.path.dirname(out), exist_ok=True)
                convert(item, src, src_tris, out)
                meta[name] = {'title': info.get('name', item['id']), 'src_tris': src_tris,
                              'authors': sorted((info.get('authors') or {}).keys())}
            if not os.path.exists(out):
                continue
            pack_glb(out, packed)
            gi = glb_info(out)
            m = meta.get(name, {'title': item['id'], 'src_tris': None, 'authors': []})
            size = [round(gi['max'][i] - gi['min'][i], 3) for i in range(3)]
            index[name] = {
                'file': name + '.glb.json', 'id': item['id'], 'title': m['title'], 'kind': item['kind'],
                'page': item.get('page') or f"https://polyhaven.com/a/{item['id']}", 'authors': m['authors'], 'use': item.get('use', ''),
                'bytes': os.path.getsize(out), 'tex': item.get('tex', 1024), 'tris': gi['tris'], 'srcTris': m['src_tris'],
                'draws': gi['draws'], 'materials': gi['materials'],
                'size': size, 'min': gi['min'], 'max': gi['max'],
                'mass': item.get('mass', 5), 'physics': physics_for(item, gi),
            }
            if item.get('date') or (name in old and old[name].get('date')):
                index[name]['date'] = item.get('date') or old[name]['date']
            for k in ('source', 'licence'):      # a model that is not from Poly Haven says where it is from
                if item.get(k):
                    index[name][k] = item[k]
            parts = parts_for(item, gi)
            if parts:
                index[name]['parts'] = parts
            if not gi['webp'] or not gi['quantized']:
                raise RuntimeError(f'{name}: textures not WebP or geometry not quantized')
            print(f"{name:32s} {index[name]['bytes'] / 1024:7.0f} KB  {gi['tris']:6d} tris (from {m['src_tris']})  "
                  f"{gi['draws']} draws  size {size[0]:.2f} x {size[1]:.2f} x {size[2]:.2f} m", flush=True)
        except Exception as e:  # keep going: one broken download must not stop the rest
            failed.append(name)
            print(f'{name}: FAILED {e}', file=sys.stderr, flush=True)
        os.makedirs(CACHE, exist_ok=True)
        json.dump(meta, open(meta_path, 'w'), indent=1)
    # keep only what the manifest still lists
    names = {i['id'].lower() for i in manifest}
    index = {k: v for k, v in index.items() if k in names and os.path.exists(os.path.join(OUT, v['file']))}
    total = sum(v['bytes'] for v in index.values())
    about = ('CC0 models from Poly Haven, made by tools/cc0/models.py from tools/cc0/models.json. '
             'Units are metres; the origin of each model is the middle of its footprint, on the floor. '
             'physics: { box: half sizes, at: middle } or { hull: x, y, z points } (src/physics/shapes.js). mass in kg.')
    out_doc = {'_about': about}
    out_doc.update({k: index[k] for k in sorted(index)})
    json.dump(out_doc, open(idx_path, 'w'), indent=1)
    write_sources(index)
    print(f'{len(index)} models, {total / 1048576:.2f} MiB in all' + (f'; failed: {", ".join(failed)}' if failed else ''))
    if failed:
        sys.exit(1)


if __name__ == '__main__':
    main()

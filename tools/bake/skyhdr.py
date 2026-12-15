"""The photographed sky for the bake: the very HDR picture the game draws as its sky
(src/engine/skydome.js), turned and scaled the same way, with the photo's own sun taken out.

Why: the game shows a photographed sky (assets/skies/, CC0 from Poly Haven) in its windows and in
every reflection. If the baked light came from a different sky (Blender's sky model, as before),
the light in the shadows would have another colour and strength than the sky you see. So the bake
lights the hall with the same picture, prepared exactly like the game's sky shader does:
  1. the game's copy of the picture holds at most `range` per colour (RGBM, tools/cc0/fetch.py):
     brighter pixels are clipped to it, here too;
  2. the photo's sun is taken out (see mask_sun): the bake's sun layer already holds the sun, and
     the game draws its own sun disc and casts its own sun light. Counting the photo's sun as
     well would light the hall twice from the sun's side;
  3. turned around the vertical so the photo's sun side faces our sun (turnFor in skydome.js);
  4. scaled by the gain of the time of day (env.js KEYS) and faded into the haze of the land
     below the horizon, as skydome.js does.

Pictures are kept in the game's layout: row 0 is the top (straight up), and the column of a
direction d (game axes: x east, y up, z south) is u = atan2(d.z, d.x) / 2pi + 0.5. Blender's
Environment Texture reads this layout the right way round once the game's axes are turned into
Blender's (g2b in bake.py: checked by rendering a marker painted into the picture and a glowing
ball placed in the same direction; they landed on the same pixel).

    python3 -I tools/bake/skyhdr.py --check PICTURE --sun-u U --sun-dir X,Y,Z [--range 16] [--gain 1]
        prints, as JSON, what the preparation found and did (used by tests/unit/bakesky.test.js)

Only numpy (Pillow for .webp): no Blender needed, so the steps can be tested anywhere.
"""
import json
import math
import os
import sys

import numpy as np

LUM = np.array([0.2126, 0.7152, 0.0722], dtype=np.float64)


# ---------------------------------------------------------------------------- reading
def read_hdr(path):
    """A Radiance .hdr (RGBE, as Poly Haven ships them) as float32 (h, w, 3), row 0 at the top."""
    data = open(path, 'rb').read()
    header_end = data.index(b'\n\n') + 2
    if b'32-bit_rle_rgbe' not in data[:header_end]:
        raise ValueError(f'{path}: not an RGBE .hdr file')
    line_end = data.index(b'\n', header_end)
    dims = data[header_end:line_end].decode('latin-1').split()
    if len(dims) != 4 or dims[0] != '-Y' or dims[2] != '+X':
        raise ValueError(f'{path}: unexpected .hdr layout {" ".join(dims)}')
    h, w = int(dims[1]), int(dims[3])
    buf = np.frombuffer(data, dtype=np.uint8)
    pos = line_end + 1
    out = np.zeros((h, w, 4), dtype=np.uint8)
    for y in range(h):
        if buf[pos] == 2 and buf[pos + 1] == 2 and (int(buf[pos + 2]) << 8 | int(buf[pos + 3])) == w:
            pos += 4                       # run-length packed row: each channel on its own
            for c in range(4):
                x = 0
                while x < w:
                    n = int(buf[pos])
                    pos += 1
                    if n > 128:
                        n -= 128
                        out[y, x:x + n, c] = buf[pos]
                        pos += 1
                    else:
                        out[y, x:x + n, c] = buf[pos:pos + n]
                        pos += n
                    x += n
        else:                              # a plain row
            out[y] = buf[pos:pos + w * 4].reshape(w, 4)
            pos += w * 4
    e = out[..., 3].astype(np.int32)
    scale = np.where(e > 0, np.ldexp(1.0, e - 136), 0.0).astype(np.float32)
    return out[..., :3].astype(np.float32) * scale[..., None]


def read_rgbm(path, rng):
    """The game's own copy (assets/skies/<name>.webp): colour = rgb * alpha * range."""
    from PIL import Image
    a = np.asarray(Image.open(path).convert('RGBA'), dtype=np.float32) / 255
    return a[..., :3] * a[..., 3:4] * rng


def read_picture(path, rng=16.0):
    if path.endswith('.hdr'):
        return read_hdr(path)
    if path.endswith('.npy'):
        return np.load(path).astype(np.float32)[..., :3]
    return read_rgbm(path, rng)


# ---------------------------------------------------------------------------- geometry
def pixel_dirs(h, w):
    """Unit direction (game axes) of every pixel centre: (h, w, 3)."""
    lat = (0.5 - (np.arange(h) + 0.5) / h) * math.pi           # row 0: straight up
    phi = ((np.arange(w) + 0.5) / w - 0.5) * 2 * math.pi       # u = atan2(z, x) / 2pi + 0.5
    cl = np.cos(lat)[:, None]
    return np.stack([cl * np.cos(phi)[None], np.repeat(np.sin(lat)[:, None], w, 1), cl * np.sin(phi)[None]], -1)


def solid_angle(h, w):
    """How much of the sphere one pixel of each row covers (steradians): (h, 1)."""
    lat = (0.5 - (np.arange(h) + 0.5) / h) * math.pi
    return ((2 * math.pi / w) * (math.pi / h) * np.cos(lat))[:, None]


def u_of(d):
    """The picture column (0..1) of a game direction, as the game's sky shader computes it."""
    return math.atan2(d[2], d[0]) / (2 * math.pi) + 0.5


def turn_for(sun_u, sun_dir):
    """The same number as turnFor() in src/engine/skydome.js: the game looks a direction up at
    column u(d) + turn / 2pi, so the photo's sun column sun_u lands on our sun's direction."""
    return (sun_u - u_of(sun_dir)) * 2 * math.pi


# ---------------------------------------------------------------------------- the steps
def find_sun(rgb, sun_u):
    """The photo's sun: in the column the game turns toward our sun (sun_u, measured by
    tools/cc0/fetch.py as the brightest point above the horizon), at its brightest row above the
    horizon (searched a few columns either side, for the 8-bit copy whose top is clipped flat)."""
    h, w, _ = rgb.shape
    c0 = int(round(sun_u * w - 0.5)) % w
    cols = [(c0 + k) % w for k in range(-3, 4)]
    lum = rgb[: h // 2][:, cols] @ LUM
    r, k = np.unravel_index(np.argmax(lum), lum.shape)
    return int(r), int(cols[k])


def mask_sun(rgb, sun_rc, *, margin_deg=0.35, min_deg=0.5, max_deg=6.0):
    """Takes the photo's sun out: every pixel near the sun is held down to the brightness of the
    ordinary sky around it. How near: the sun disc is half a degree wide, but the camera spreads
    its light into a glow; the radius grows (in steps of 0.1 degree) until the glow has fallen to
    the level of the sky a few degrees away (median of the ring 3-6 degrees out, times 1.5), plus
    a small margin over which the hold blends out (no hard edge). Clouds darker than the sky
    around stay as they are. Returns the new picture and a report."""
    h, w, _ = rgb.shape
    d = pixel_dirs(h, w)
    s = d[sun_rc]
    ang = np.degrees(np.arccos(np.clip(d @ s, -1, 1)))
    lum = rgb @ LUM
    near = ang < max_deg + 2
    a, l = ang[near], lum[near]
    sky = float(np.median(l[(a >= 3) & (a < 6)]))
    r = min_deg
    while r < max_deg:
        ring = (a >= r) & (a < r + 0.3)
        if ring.any() and float(np.median(l[ring])) <= 1.5 * sky:
            break
        r += 0.1
    r = max(min_deg, r)
    r_out = r + margin_deg
    ring = (ang >= r_out) & (ang < r_out + 1.0)
    fill = np.median(rgb[ring], axis=0)                            # the sky just around the sun
    wgt = np.clip((r_out - ang) / margin_deg, 0, 1)[..., None]     # 1 inside r, 0 beyond r_out
    out = rgb * (1 - wgt) + np.minimum(rgb, fill) * wgt
    dw = solid_angle(h, w)
    cosang = np.cos(np.radians(np.minimum(ang, 90)))
    removed = float((((rgb - out) @ LUM) * dw * cosang).sum())     # light lost on a surface facing the sun
    report = {'row': sun_rc[0], 'col': sun_rc[1], 'u': (sun_rc[1] + 0.5) / w,
              'elevationDeg': round(90 - (sun_rc[0] + 0.5) / h * 180, 2),
              'peak': round(float(lum[sun_rc]), 3), 'skyAround': round(sky, 4),
              'radiusDeg': round(r_out, 2), 'pixels': int((ang < r_out).sum()), 'fill': [round(float(x), 4) for x in fill],
              'removedFacingSun': removed}
    return out.astype(np.float32), report


def turn(rgb, rot):
    """The picture as the game shows it turned by `rot` (radians): the column for direction u is
    the photo's column u + rot / 2pi, read with linear filtering, all the way round."""
    h, w, _ = rgb.shape
    src = ((np.arange(w) + 0.5) / w + rot / (2 * math.pi)) * w - 0.5
    i0 = np.floor(src).astype(np.int64)
    f = (src - i0)[None, :, None].astype(np.float32)
    return rgb[:, i0 % w] * (1 - f) + rgb[:, (i0 + 1) % w] * f


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def ground_fade(col, ground):
    """skydome.js: below the horizon the photos hold a blurred mirror of the sky; the game fades
    it into a dim haze the colour of the land (same numbers as its shader)."""
    h, w, _ = col.shape
    y = pixel_dirs(h, w)[..., 1:2]
    below = smoothstep(0.0, -0.12, y)
    g = np.asarray(ground, dtype=np.float32)
    return col + (g * (0.35 + 0.65 * col) - col) * (below * 0.85)


def integrals(rgb):
    """The light of a sky picture: on a floor open to all of it (sum of radiance x cos x solid
    angle over the upper half) and from the whole sphere."""
    h, w, _ = rgb.shape
    dw = solid_angle(h, w)
    up = np.clip(pixel_dirs(h, w)[..., 1], 0, None)
    e = (rgb * (dw * up)[..., None]).sum(axis=(0, 1))
    return {'openFloor': [round(float(x), 4) for x in e], 'openFloorLum': float(e @ LUM),
            'sphereLum': float(((rgb @ LUM) * dw).sum())}


def prepare(pic, rgb, sun_dir):
    """One picture, steps 1-3 of the module notes. pic: {name, range, sunU, turn?}.
    Returns the picture in the game's layout and the report of what was done."""
    raw = integrals(rgb)
    clipped = np.minimum(rgb, pic['range'])                        # 1. the game's copy holds no more
    rc = find_sun(rgb, pic['sunU'])
    masked, sun = mask_sun(clipped, rc)                            # 2. the photo's sun out
    sun['peakInFile'] = round(float(rgb[rc] @ LUM), 3)             # (before the clip to range)
    rot = pic['turn'] if pic.get('turn') is not None else turn_for(pic['sunU'], sun_dir)
    out = turn(masked, rot)                                        # 3. its sun side toward ours
    after = integrals(masked)
    report = {'name': pic['name'], 'turn': rot, 'sun': sun,
              'clipToRange': {'range': pic['range'], 'pixels': int((rgb > pic['range']).any(-1).sum()),
                              'removedPercent': round(100 * (1 - integrals(clipped)['sphereLum'] / raw['sphereLum']), 4)},
              'sunRemovedPercent': round(100 * sun['removedFacingSun'] / raw['sphereLum'], 4),
              'openFloorBefore': raw['openFloorLum'], 'openFloorAfter': after['openFloorLum']}
    return out, report


def game_sky(sky, load, sun_dir):
    """The sky as the game draws it at the bake time, from the export's record of the sky shader
    (tools/export-zone.js): picture a (and b, cross-faded by mix), each with its turn and gain;
    the land haze below the horizon; the overall sky gain. load(picture record) -> float picture.
    Returns (picture (h, w, 3) float32 in the game's layout, report)."""
    reports = []

    def one(p):
        img, rep = prepare(p, load(p), sun_dir)
        reports.append(rep)
        return img * p['gain']

    col = one(sky['a'])
    if sky.get('mix', 0) > 0.001 and sky.get('b'):
        col = col + (one(sky['b']) - col) * sky['mix']
    col = ground_fade(col, sky['ground']) * sky.get('skyGain', 1.0)
    return col.astype(np.float32), {'pictures': reports, 'final': integrals(col)}


# ---------------------------------------------------------------------------- check (for tests)
def check(args):
    path = args[args.index('--check') + 1]
    sun_u = float(args[args.index('--sun-u') + 1])
    sun_dir = [float(x) for x in args[args.index('--sun-dir') + 1].split(',')]
    rng = float(args[args.index('--range') + 1]) if '--range' in args else 16.0
    gain = float(args[args.index('--gain') + 1]) if '--gain' in args else 1.0
    rgb = read_picture(path, rng)
    pic = {'name': os.path.basename(path), 'range': rng, 'sunU': sun_u, 'gain': gain}
    img, rep = game_sky({'a': pic, 'mix': 0, 'ground': [0.32, 0.27, 0.22], 'skyGain': 1.0}, lambda p: rgb, sun_dir)
    h, w, _ = img.shape
    d = pixel_dirs(h, w)
    nd = np.asarray(sun_dir, dtype=np.float64) / np.linalg.norm(sun_dir)
    # where the photo's sun went: turn a picture that is dark but for the sun's pixel. Its column
    # must be our sun's column; and the brightest point of the finished sky must lie away from it
    sun = rep['pictures'][0]['sun']
    marker = np.zeros((h, w, 3), dtype=np.float32)
    marker[sun['row'], sun['col']] = 1
    mk = turn(marker, rep['pictures'][0]['turn'])[..., 0]
    sr, sc = np.unravel_index(np.argmax(mk), mk.shape)
    lum = img[: h // 2] @ LUM
    br, bc = np.unravel_index(np.argmax(lum), lum.shape)
    sun_d = d[sr, sc]
    out = {
        'report': rep,
        'turnedSunU': (sc + 0.5) / w, 'turnedSunRow': int(sr), 'wantU': u_of(nd),
        'brightestAfter': {'u': (bc + 0.5) / w, 'row': int(br), 'lum': float(lum[br, bc]),
                           'degFromPhotoSun': float(np.degrees(np.arccos(np.clip(d[br, bc] @ sun_d, -1, 1))))},
        'size': [w, h],
    }
    print(json.dumps(out))


if __name__ == '__main__':
    if '--check' in sys.argv:
        check(sys.argv)
    else:
        sys.exit(__doc__)

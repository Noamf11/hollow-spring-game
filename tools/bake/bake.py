"""Bakes a zone's light with Blender's Cycles path tracer (CPU, or a GPU), offline.

    node tools/export-zone.js --zone greatHall --port 8171         (first: what the game builds)
    tools/bake/.venv/bin/python -I tools/bake/bake.py --zone greatHall [--samples 96]
        [--probe-samples 512] [--reference] [--force] [--device cpu|gpu|optix|cuda]
        [--sky photo|physical]
    node tools/bake/remote.js --zone greatHall      (the same bake on a rented GPU: remote.js)

What it makes (see AGENTS.md "Baked light"):
  lightmaps  for every lightmap page of the zone, three layers of IRRADIANCE (light arriving at the
             surface, without the surface's own colour: the game multiplies by its own colours):
               sun     sunlight after it has bounced at least once (the direct sun stays live in
                       the game, with its shadow map: sharper than 10 cm pixels, and it can move)
               sky     daylight from the sky, direct and bounced (soft shadows, dark corners)
               lamps   all the zone's lamps, direct and bounced, in their own colours
             denoised with Open Image Denoise, written as raw float pictures to the cache, then
             encoded by encode.py into assets/lightmaps/<zone>/.
             The sky is the photographed HDR sky the game draws at the bake time (skyhdr.py:
             turned, clipped and scaled like the game's sky, without the photo's own sun);
             --sky physical uses Blender's sky model instead (what bakes used before).
  probes     the same three layers at every point of the zone's probe grid, as spherical
             harmonics (9 numbers per colour): light for things that move and for repeated pieces.
  reference  (--reference) one path-traced picture from the zone's first camera bookmark, with
             the colour pictures and the same tone curve as the game, to compare against.

Nothing is baked again while the zone's fingerprint (geometry, lightmap places, lamps) and the
settings stay the same: the raw results are kept in tools/bake/cache/<zone>/<fingerprint>/.
Units: the game's light units. A bake value is irradiance / pi (Cycles' convention, checked: a
sun of strength 1 gives 1 / pi on a white floor), so the game multiplies by pi.
"""
import argparse
import json
import math
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)   # (run with -I: our own helper modules sit next to this file)

import numpy as np
import bpy
import mathutils
from mathutils.bvhtree import BVHTree

import encode
import denoise
import skyhdr

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
LAYERS = ['sun', 'sky', 'lamps']
# The Deep (under water, no sun): only the water's light from above and the lamps, in the probe grid
WATER_LAYERS = ['sky', 'lamps']
# glowing surfaces (bulbs, neon, lit windows: exported for the Deep only) as (shader, strength):
# they light the scene in the lamps layer only
EMITTERS = []
# the water's absorption (water_world), switched on for the lamps layer only: the light from the
# surface is already the light that came down through the water
WATER = {}
SETTINGS_VERSION = 5          # change when the bake itself changes (forces a rebake everywhere)
#                               5: the sky is the game's photographed sky (skyhdr.py)


def log(*a):
    print('[bake]', *a, flush=True)


def g2b(v):
    """Game coordinates (y up, z south) to Blender's (z up, y north)."""
    return mathutils.Vector((v[0], -v[2], v[1]))


def b2g(v):
    return (v[0], v[2], -v[1])


# ---------------------------------------------------------------------------- scene
def use_gpu(device):
    """Cycles on the GPU: OptiX (the RTX ray-tracing cores) if it works here, else CUDA, else
    Metal (a Mac's own graphics chip). Says which one and on which card, so a bake log shows
    what it ran on."""
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in (['OPTIX', 'CUDA', 'METAL'] if device == 'gpu' else [device.upper()]):
        try:
            prefs.compute_device_type = kind
        except TypeError:                   # this Blender was built without it
            continue
        prefs.get_devices()
        found = [d for d in prefs.devices if d.type == kind]
        if found:
            for d in prefs.devices:
                d.use = d.type == kind
            log(f'device: {kind} on {", ".join(d.name for d in found)}')
            return
        log(f'device: no {kind} device here')
    sys.exit(f'[bake] no GPU for --device {device}')


def setup_render(samples, device='cpu'):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    if device != 'cpu':
        use_gpu(device)
        sc.cycles.device = 'GPU'
    else:
        log(f'device: CPU, {os.cpu_count()} threads')
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = max(1, os.cpu_count() or 4)
    sc.cycles.samples = samples
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.use_denoising = False
    # light paths: enough bounces for a room lit mostly by bounced light; no caustics (they are
    # slow, noisy and the game has its own water caustics); clamp rare bright paths (fireflies)
    sc.cycles.max_bounces = 6
    sc.cycles.diffuse_bounces = 4
    sc.cycles.glossy_bounces = 2
    sc.cycles.transmission_bounces = 4
    sc.cycles.transparent_max_bounces = 16
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False
    sc.cycles.blur_glossy = 1.0
    sc.cycles.sample_clamp_indirect = 8.0
    sc.cycles.seed = 7
    return sc


def node(nt, kind, **props):
    n = nt.nodes.new(kind)
    for k, v in props.items():
        setattr(n, k, v)
    return n


def make_materials(info, objects):
    """One material per mesh kind. Lightmapped surfaces show a plain white diffuse surface to the
    bake itself (so the result is the light arriving, whatever the surface is made of), and their
    real colour, roughness and metal to every other ray (so bounced light takes their colour)."""
    mats = {}
    images = {}
    for m in info['meshes']:
        ob = objects.get(m['name'])
        if ob is None:
            continue
        # (lightmapped surfaces get one material per page: each page's material writes into its own picture)
        key = (m['kind'], m.get('material', ''), m['colors'], m.get('page') if m['kind'] in ('lm', 'decal') else None)
        mat = mats.get(key)
        if mat is None:
            mat = bpy.data.materials.new(f"bake:{m['kind']}:{m.get('material', '')}{':vc' if m['colors'] else ''}:{key[3]}")
            nt = mat.node_tree
            for n in list(nt.nodes):
                nt.nodes.remove(n)
            out = node(nt, 'ShaderNodeOutputMaterial')
            alb = m['albedo']
            kind = m['kind']
            if kind in ('glass',):
                # old window glass: lets sun and sky through, dimmed by its film of grime
                tr = node(nt, 'ShaderNodeBsdfTransparent')
                tr.inputs['Color'].default_value = (0.82, 0.82, 0.8, 1)
                nt.links.new(tr.outputs[0], out.inputs['Surface'])
            elif kind == 'stained':
                tr = node(nt, 'ShaderNodeBsdfTransparent')
                tr.inputs['Color'].default_value = (0.36, 0.28, 0.2, 1)
                nt.links.new(tr.outputs[0], out.inputs['Surface'])
            elif kind == 'paintedGlass':
                # limewash: scatters a share of the daylight through, reflects some of the room
                tl = node(nt, 'ShaderNodeBsdfTranslucent')
                tl.inputs['Color'].default_value = (0.42, 0.41, 0.38, 1)
                df = node(nt, 'ShaderNodeBsdfDiffuse')
                df.inputs['Color'].default_value = (0.55, 0.54, 0.5, 1)
                mx = node(nt, 'ShaderNodeMixShader')
                mx.inputs[0].default_value = 0.5
                nt.links.new(df.outputs[0], mx.inputs[1])
                nt.links.new(tl.outputs[0], mx.inputs[2])
                nt.links.new(mx.outputs[0], out.inputs['Surface'])
            else:
                # the surface as other rays see it
                pr = node(nt, 'ShaderNodeBsdfPrincipled')
                base = node(nt, 'ShaderNodeRGB')
                base.outputs[0].default_value = (alb[0], alb[1], alb[2], 1)
                col = base.outputs[0]
                if m['colors']:
                    va = node(nt, 'ShaderNodeVertexColor')
                    mul = node(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
                    mul.inputs['Factor'].default_value = 1.0
                    nt.links.new(col, mul.inputs['A'])
                    nt.links.new(va.outputs['Color'], mul.inputs['B'])
                    col = mul.outputs['Result']
                nt.links.new(col, pr.inputs['Base Color'])
                pr.inputs['Roughness'].default_value = max(0.05, float(m['roughness']))
                pr.inputs['Metallic'].default_value = float(m['metalness'])
                e = m.get('emit')
                if e and max(e) > 0:
                    k = max(e)
                    pr.inputs['Emission Color'].default_value = (e[0] / k, e[1] / k, e[2] / k, 1)
                    pr.inputs['Emission Strength'].default_value = k
                    EMITTERS.append((pr, k))
                surf = pr.outputs[0]
                if kind in ('lm', 'decal'):
                    # the bake's own look at the surface: white, plainly diffuse
                    wd = node(nt, 'ShaderNodeBsdfDiffuse')
                    wd.inputs['Color'].default_value = (1, 1, 1, 1)
                    lp = node(nt, 'ShaderNodeLightPath')
                    mx = node(nt, 'ShaderNodeMixShader')
                    nt.links.new(lp.outputs['Is Camera Ray'], mx.inputs[0])
                    nt.links.new(surf, mx.inputs[1])
                    nt.links.new(wd.outputs[0], mx.inputs[2])
                    surf = mx.outputs[0]
                    img = node(nt, 'ShaderNodeTexImage', name='bake_target')
                    uvn = node(nt, 'ShaderNodeUVMap')
                    uvn.uv_map = ob.data.uv_layers[-1].name
                    nt.links.new(uvn.outputs[0], img.inputs['Vector'])
                    nt.nodes.active = img
                nt.links.new(surf, out.inputs['Surface'])
            mats[key] = mat
        ob.data.materials.clear()
        ob.data.materials.append(mat)
        if m['kind'] in ('lm', 'decal') and len(ob.data.uv_layers) > 1:
            ob.data.uv_layers.active_index = len(ob.data.uv_layers) - 1   # the bake writes along the second set
        if m['kind'] == 'decal':
            # a decal lies 4 mm above a floor or wall: it gets that surface's light, and must not
            # throw shadow or bounce light itself
            for a in ('visible_camera', 'visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_shadow', 'visible_volume_scatter'):
                setattr(ob, a, False)
    return mats


def join_for_bake(info, objects):
    """Blender bakes object by object, and Cycles prepares the whole scene for ray tracing again
    for each one: 2.6 s each in the Kursaal with its 358 baked meshes, 16 minutes a layer on a GPU
    that traces them in seconds. Joined into one object the scene is prepared once. Every face
    keeps its material, and with it the page it is baked into; decals stay apart (they must not
    throw shadows, which is set per object). Only meshes with the same sets of texture
    coordinates are joined: the bake writes along one set per object."""
    groups = {}
    for m in info['meshes']:
        ob = objects.get(m['name'])
        if ob is None or m['kind'] not in ('lm', 'decal'):
            continue
        groups.setdefault((m['kind'], tuple(l.name for l in ob.data.uv_layers), tuple(a.name for a in ob.data.color_attributes)), []).append(m['name'])
    joined = 0
    for (kind, uvs, cols), names in groups.items():
        obs = list(dict.fromkeys(objects[n] for n in names))
        if len(obs) < 2:
            continue
        bpy.ops.object.select_all(action='DESELECT')
        for o in obs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        bpy.ops.object.join()
        keep = bpy.context.view_layer.objects.active
        if len(keep.data.uv_layers) > 1:
            keep.data.uv_layers.active_index = len(keep.data.uv_layers) - 1
        for n in names:
            objects[n] = keep
        joined += len(obs) - 1
        log(f'joined {len(obs)} {kind} meshes into one ({len(keep.data.polygons)} faces, {len(keep.data.materials)} materials)')
    return joined


def sky_world(info, strength):
    """Physical sky (multiple scattering) for the sun's place at the bake time, without the sun's
    disc (the sun is a separate lamp, so each can be switched on its own)."""
    sc = bpy.context.scene
    w = bpy.data.worlds.new('sky')
    sc.world = w
    nt = w.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = node(nt, 'ShaderNodeOutputWorld')
    bg = node(nt, 'ShaderNodeBackground')
    sky = node(nt, 'ShaderNodeTexSky', sky_type='MULTIPLE_SCATTERING', sun_disc=False)
    d = g2b(info['sun']['dir']).normalized()
    sky.sun_elevation = math.asin(max(-1.0, min(1.0, d.z)))
    # (Blender's sky puts a sun_rotation of 0 at +y and turns it toward -x: checked by calibrate)
    sky.sun_rotation = math.atan2(-d.x, d.y)
    sky.air_density = 1.0
    sky.aerosol_density = 1.6        # a little hazy: an old spa town in late summer
    sky.ozone_density = 1.0
    nt.links.new(sky.outputs[0], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = strength
    nt.links.new(bg.outputs[0], out.inputs['Surface'])
    return bg, sky


def sky_picture_file(p):
    """Where a sky picture is: the raw float HDR that tools/cc0/fetch.py keeps on this machine
    (not committed), the copy remote.js sends to a pod, or else the game's own 8-bit copy (the
    same picture clipped the same way, only in coarser steps)."""
    sent = os.path.join(ROOT, 'tools', 'bake', 'cache', 'skies', p['name'])
    for f in (os.path.join(ROOT, p['hdr']) if p.get('hdr') else None, sent + '.hdr', sent + '.webp',
              os.path.join(ROOT, 'assets', 'skies', p['name'] + '.webp')):
        if f and os.path.exists(f):
            return f
    sys.exit(f"[bake] no picture of the sky {p['name']}")


def photo_world(info):
    """The world: the photographed sky the game draws at the bake time (skyhdr.py does the
    turning, clipping, sun removal and scaling, from the export's record of the game's sky).
    The picture already holds the game's brightness, so the world's strength is 1."""
    sky = info.get('sky')
    if not sky:
        sys.exit('[bake] the export has no photographed sky (an older export, or a quality without HDR '
                 'skies): run node tools/export-zone.js again, or bake with --sky physical')
    used = {}

    def load(p):
        f = sky_picture_file(p)
        used[p['name']] = os.path.relpath(f, ROOT)
        return skyhdr.read_picture(f, p['range'])

    img, report = skyhdr.game_sky(sky, load, info['sun']['dir'])
    for rep in report['pictures']:
        s = rep['sun']
        rep['file'] = used[rep['name']]
        log(f"sky: {rep['name']} from {rep['file']}, turned {math.degrees(rep['turn']):.1f} deg (the game's turn); "
            f"{rep['clipToRange']['pixels']} pixels above the game's range {rep['clipToRange']['range']:g} clipped "
            f"({rep['clipToRange']['removedPercent']:.3f} % of its light)")
        log(f"sky: its sun at {s['elevationDeg']} deg up (peak {s['peakInFile']}, sky around {s['skyAround']}): "
            f"held down within {s['radiusDeg']} deg ({s['pixels']} pixels), {rep['sunRemovedPercent']:.3f} % of its light")
    fl = report['final']['openFloor']
    log(f"sky: light on an open floor {[round(x, 3) for x in fl]} (luminance {report['final']['openFloorLum']:.3f}); "
        f"the sun gives {info['sun']['intensity'] * max(0.0, info['sun']['dir'][1]):.3f} there")
    h, w, _ = img.shape
    im = bpy.data.images.new('sky', w, h, float_buffer=True, alpha=True)
    im.colorspace_settings.name = 'Linear Rec.709'
    # (Blender's pictures start at the bottom row; ours at the top)
    im.pixels.foreach_set(np.concatenate([img[::-1], np.ones((h, w, 1), np.float32)], -1).ravel())
    sc = bpy.context.scene
    wd = bpy.data.worlds.new('sky')
    sc.world = wd
    nt = wd.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = node(nt, 'ShaderNodeOutputWorld')
    bg = node(nt, 'ShaderNodeBackground')
    env = node(nt, 'ShaderNodeTexEnvironment', interpolation='Linear')
    env.image = im
    nt.links.new(env.outputs[0], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 1.0
    nt.links.new(bg.outputs[0], out.inputs['Surface'])
    report['strength'] = 1.0
    return bg, report


def add_lights(info):
    sc = bpy.context.scene
    s = info['sun']
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.color = s['color']
    sun.energy = s['intensity']
    sun.angle = math.radians(1.2)
    so = bpy.data.objects.new('sun', sun)
    sc.collection.objects.link(so)
    so.rotation_euler = g2b(s['dir']).to_track_quat('Z', 'Y').to_euler()
    lamps = []
    for i, l in enumerate(info['lamps']):
        where = l['globes'] or [l['pos']]
        # three.js lamps are in candela; a Blender point lamp of P watts gives P / (4 pi) of it
        power = 4 * math.pi * l['power'] / len(where)
        for j, p in enumerate(where):
            ld = bpy.data.lights.new(f'lamp{i}_{j}', 'POINT')
            ld.color = l['color']
            ld.energy = power
            ld.shadow_soft_size = l['radius']
            lo = bpy.data.objects.new(ld.name, ld)
            lo.location = g2b(p)
            sc.collection.objects.link(lo)
            lamps.append(ld)
    return sun, lamps


def set_layer(layer, sun, lamps, bg, sky_strength, power):
    sun.energy = power['sun'] if layer == 'sun' else 0.0
    for l, p in zip(lamps, power['lamps']):
        l.energy = p if layer == 'lamps' else 0.0
    bg.inputs['Strength'].default_value = sky_strength if layer == 'sky' else 0.0
    for pr, k in EMITTERS:
        pr.inputs['Emission Strength'].default_value = k if layer == 'lamps' else 0.0
    if WATER:
        nt, out, va = WATER['nt'], WATER['out'], WATER['va']
        for ln in list(out.inputs['Volume'].links):
            nt.links.remove(ln)
        if layer == 'lamps':
            nt.links.new(va.outputs[0], out.inputs['Volume'])


def water_world(info):
    """Under water (the Deep): no sun, no sky, only the faint light from the surface far above
    coming down through the water (brightest straight up, almost none from below), and water that
    swallows light over distance, so a lamp lights its own street and not the whole district."""
    w = info['water']
    sc = bpy.context.scene
    wo = bpy.data.worlds.new('water')
    sc.world = wo
    nt = wo.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = node(nt, 'ShaderNodeOutputWorld')
    bg = node(nt, 'ShaderNodeBackground')
    tc = node(nt, 'ShaderNodeTexCoord')
    sep = node(nt, 'ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    # f = 0 at and below the horizon, 1 straight up (Blender's z is up)
    mr = node(nt, 'ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = -0.1
    mr.inputs['From Max'].default_value = 1.0
    nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
    # colour = below + f * (above - below)
    va_, vb_ = w['below'], w['above']
    ma = node(nt, 'ShaderNodeVectorMath', operation='MULTIPLY_ADD')
    nt.links.new(mr.outputs['Result'], ma.inputs[0])
    ma.inputs[1].default_value = (vb_[0] - va_[0], vb_[1] - va_[1], vb_[2] - va_[2])
    ma.inputs[2].default_value = (va_[0], va_[1], va_[2])
    nt.links.new(ma.outputs['Vector'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 1.0
    nt.links.new(bg.outputs[0], out.inputs['Surface'])
    va = node(nt, 'ShaderNodeVolumeAbsorption')
    va.inputs['Density'].default_value = float(w['absorb'])
    va.inputs['Color'].default_value = (w['tint'][0], w['tint'][1], w['tint'][2], 1)
    WATER.update(nt=nt, out=out, va=va)
    return bg, {'model': 'water', 'strength': 1.0, 'water': w}


def calibrate_sky(info, bg, sky, tmp):
    """How strong the sky must be so that, next to our sun of `intensity`, it is as bright as the
    real sky is next to the real sun. Blender's sky model knows both: take an all-round picture of
    the sky (camera rays read the sky exactly) with and without the sun's disc, add up the disc's
    light, and the sky's light falling on an open floor."""
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('calib')
    cam.type = 'PANO'
    cam.panorama_type = 'EQUIRECTANGULAR'
    co = bpy.data.objects.new('calib', cam)
    sc.collection.objects.link(co)
    co.rotation_euler = (math.pi / 2, 0, 0)     # level, so picture rows are heights above the horizon
    sc.camera = co
    W, H = 1024, 512
    keep = (sc.render.resolution_x, sc.render.resolution_y, sc.cycles.samples, sc.render.filepath)
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.render.resolution_percentage = 100
    sc.cycles.samples = 16
    sc.render.image_settings.file_format = 'OPEN_EXR'
    bg.inputs['Strength'].default_value = 1.0
    hidden = [o for o in sc.objects if o.type == 'MESH' and not o.hide_render]
    for o in hidden:
        o.hide_render = True
    pics = []
    for disc in (False, True):
        sky.sun_disc = disc
        f = os.path.join(tmp, f'calib{int(disc)}.exr')
        sc.render.filepath = f
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(f)
        pics.append(np.array(im.pixels[:], dtype=np.float32).reshape(H, W, 4)[..., :3].astype(np.float64))
        bpy.data.images.remove(im)
        os.remove(f)
    sky.sun_disc = False
    for o in hidden:
        o.hide_render = False
    sc.render.resolution_x, sc.render.resolution_y, sc.cycles.samples, sc.render.filepath = keep
    bpy.data.objects.remove(co)
    lum = np.array([0.2126, 0.7152, 0.0722])
    lat = (np.arange(H) + 0.5) / H * math.pi - math.pi / 2          # row 0 is the bottom
    d_omega = (2 * math.pi / W) * (math.pi / H) * np.cos(lat)        # how much sky one pixel covers
    disc = float(((pics[1] - pics[0]) * d_omega[:, None, None]).sum(axis=(0, 1)) @ lum)
    up = lat > 0
    e_sky = (pics[0][up] * (d_omega[up] * np.sin(lat[up]))[:, None, None]).sum(axis=(0, 1))
    sky_lum = float(e_sky @ lum)
    ratio = sky_lum / max(disc, 1e-9)
    # a clear-sky handbook value for comparison: sky light on open ground is about 0.1 to 0.15 of
    # the sun's light on a surface facing it; used only if the model's answer is far off
    if not (0.03 < ratio < 0.6):
        log(f'sky: the sky model gave an odd sky-to-sun ratio ({ratio:.3g}); using 0.12 instead')
        ratio = 0.12
        disc = sky_lum / ratio
    strength = info['sun']['intensity'] / max(disc, 1e-9)
    log(f'sky: sun disc {disc:.2f}, open-sky light {np.round(e_sky, 2)} (ratio {ratio:.3f}); strength '
        f'{strength:.5f} makes the disc as bright as the game sun ({info["sun"]["intensity"]}): open-sky light {sky_lum * strength:.3f}')
    return strength


# ---------------------------------------------------------------------------- lightmaps
def bake_pages(info, objects, mats, sun, lamps, bg, sky_strength, power, samples, cache, only):
    sc = bpy.context.scene
    lm = info['lightmap']
    size, pages, pad = lm['size'], lm['pages'], lm['pad']
    sc.cycles.samples = samples
    sc.render.bake.target = 'IMAGE_TEXTURES'
    sc.render.bake.margin = pad + 2
    sc.render.bake.margin_type = 'EXTEND'
    sc.render.bake.use_clear = True
    sc.render.bake.use_pass_color = False
    # one picture per page; all pages bake in one go (Cycles writes each surface into the picture
    # its material points at), so the scene is prepared for ray tracing once per layer, not per page
    imgs = []
    for p in range(pages):
        img = bpy.data.images.new(f'page{p}', size, size, float_buffer=True, alpha=True)
        img.generated_color = (0, 0, 0, 0)
        imgs.append(img)
    for key, mat in mats.items():
        for n in mat.node_tree.nodes:
            if n.name == 'bake_target':
                n.image = imgs[key[3]]
    obs = list(dict.fromkeys(objects[m['name']] for m in info['meshes'] if m['kind'] in ('lm', 'decal') and m['name'] in objects))
    times = {}
    for layer in LAYERS:
        files = [os.path.join(cache, f'{layer}-{p}.npy') for p in range(pages)]
        if layer not in only or all(os.path.exists(f) for f in files):
            continue
        set_layer(layer, sun, lamps, bg, sky_strength, power)
        sc.render.bake.use_pass_direct = layer != 'sun'      # the direct sun stays live in the game
        sc.render.bake.use_pass_indirect = True
        bpy.ops.object.select_all(action='DESELECT')
        for o in obs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        t0 = time.time()
        bpy.ops.object.bake(type='DIFFUSE')
        raw = time.time() - t0
        t1 = time.time()
        for p, (img, f) in enumerate(zip(imgs, files)):
            a = np.array(img.pixels[:], dtype=np.float32).reshape(size, size, 4)
            rgb = denoise.lightmap(a[..., :3], a[..., 3] > 0.5)
            np.save(f, np.dstack([rgb, a[..., 3:4]]).astype(np.float16))
            log(f'page {p} {layer}: covered {(a[..., 3] > 0.5).mean() * 100:.1f} %, mean {rgb[a[..., 3] > 0.5].mean() * math.pi:.3f}')
        times[layer] = (raw, time.time() - t1)
        log(f'{layer}: all {pages} pages baked in {raw:.0f} s, denoised in {time.time() - t1:.1f} s')
    return times


# ---------------------------------------------------------------------------- probes
def probe_points(gi):
    mn, mx, res = gi['min'], gi['max'], gi['res']
    pts = []
    for iz in range(res[2]):
        for iy in range(res[1]):
            for ix in range(res[0]):
                pts.append([mn[a] + (i + 0.5) * (mx[a] - mn[a]) / res[a] for a, i in ((0, ix), (1, iy), (2, iz))])
    return pts   # (in three.js's order: x fastest, then y, then z)


SH_K = [0.886227, 1.023328, 1.023328, 1.023328, 0.858086, 0.858086, 0.743125, 0.858086, 0.429043]


def sh_basis(n):
    """The irradiance basis three.js uses (shGetIrradianceAt): E(n) = sum c_i * B_i(n), with c the
    radiance coefficients it stores. n: (N, 3) game-space unit normals."""
    x, y, z = n[:, 0], n[:, 1], n[:, 2]
    return np.stack([np.full_like(x, 0.886227), 1.023328 * y, 1.023328 * z, 1.023328 * x,
                     0.858086 * x * y, 0.858086 * y * z, 0.743125 * z * z - 0.247708, 0.858086 * x * z,
                     0.429043 * (x * x - y * y)], axis=1)


def bake_probes(info, sun, lamps, bg, sky_strength, power, samples, cache, depsgraph_objects, layers=LAYERS):
    """Light at every probe point: a tiny sphere at each point, invisible to everything, is baked
    to its corners (one value per corner = the light arriving from the way that corner faces), and
    the values are fitted with spherical harmonics. Points buried inside walls or floors are
    found by casting rays (they mostly see the backs of faces) and filled from their neighbours."""
    f = os.path.join(cache, 'probes.npy')
    if os.path.exists(f):
        return np.load(f)
    sc = bpy.context.scene
    gi = info['gi']
    pts = probe_points(gi)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.04, location=(0, 0, 0))
    unit = bpy.context.active_object
    base = [v.co.copy() for v in unit.data.vertices]
    faces = [list(p.vertices) for p in unit.data.polygons]
    bpy.data.objects.remove(unit)
    nv = len(base)
    verts, polys = [], []
    for i, p in enumerate(pts):
        c = g2b(p)
        verts += [c + v for v in base]
        polys += [[i * nv + k for k in fc] for fc in faces]
    me = bpy.data.meshes.new('probes')
    me.from_pydata([tuple(v) for v in verts], [], polys)
    me.shade_smooth()
    ob = bpy.data.objects.new('probes', me)
    sc.collection.objects.link(ob)
    for a in ('visible_camera', 'visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_shadow', 'visible_volume_scatter'):
        setattr(ob, a, False)
    mat = bpy.data.materials.new('probe')
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    df = node(nt, 'ShaderNodeBsdfDiffuse')
    out = node(nt, 'ShaderNodeOutputMaterial')
    nt.links.new(df.outputs[0], out.inputs['Surface'])
    me.materials.append(mat)
    ca = me.color_attributes.new('E', 'FLOAT_COLOR', 'POINT')
    me.color_attributes.active_color = ca
    normals = np.array([b2g(v.normalized()) for v in base], dtype=np.float64)
    B = sh_basis(normals)
    fit = np.linalg.pinv(B)                     # (9, nv): least squares, the same for every probe
    sc.cycles.samples = samples
    sc.render.bake.target = 'VERTEX_COLORS'
    sc.render.bake.use_pass_color = False
    result = np.zeros((len(layers), len(pts), 9, 3), dtype=np.float32)
    for li, layer in enumerate(layers):
        set_layer(layer, sun, lamps, bg, sky_strength, power)
        # things lit by probes also get the live sun and the nearest live lamps directly; in the
        # Deep only a few of its many lamps and none of its bulbs are live, so there the probes
        # hold the lamps' direct light too
        sc.render.bake.use_pass_direct = layer == 'sky' or (layer == 'lamps' and bool(info.get('underwater')))
        sc.render.bake.use_pass_indirect = True
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        t0 = time.time()
        bpy.ops.object.bake(type='DIFFUSE')
        col = np.zeros(len(me.vertices) * 4, dtype=np.float32)
        ca.data.foreach_get('color', col)
        E = col.reshape(len(pts), nv, 4)[..., :3] * math.pi     # irradiance per corner
        result[li] = np.einsum('kv,pvc->pkc', fit, E)
        log(f'probes {layer}: {len(pts)} points baked in {time.time() - t0:.0f} s')
    # buried points
    verts, polys = [], []
    for o in depsgraph_objects:
        mw = o.matrix_world
        base_i = len(verts)
        verts += [mw @ v.co for v in o.data.vertices]
        polys += [[base_i + i for i in p.vertices] for p in o.data.polygons]
    bvh = BVHTree.FromPolygons(verts, polys)
    dirs = [mathutils.Vector(d).normalized() for d in [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1),
            (1, 1, 1), (1, 1, -1), (1, -1, 1), (1, -1, -1), (-1, 1, 1), (-1, 1, -1), (-1, -1, 1), (-1, -1, -1)]]
    bad = np.zeros(len(pts), dtype=bool)
    for i, p in enumerate(pts):
        c = g2b(p)
        back = 0
        for d in dirs:
            hit = bvh.ray_cast(c, d, 50.0)
            if hit[0] is not None and hit[1].dot(d) > 0:
                back += 1
        bad[i] = back >= 4
    res = gi['res']
    grid = result.reshape(len(layers), res[2], res[1], res[0], 9, 3)
    ok = (~bad).reshape(res[2], res[1], res[0])
    for _ in range(12):
        if ok.all():
            break
        new_ok = ok.copy()
        for iz in range(res[2]):
            for iy in range(res[1]):
                for ix in range(res[0]):
                    if ok[iz, iy, ix]:
                        continue
                    nb = [(iz + a, iy + b, ix + c) for a, b, c in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))
                          if 0 <= iz + a < res[2] and 0 <= iy + b < res[1] and 0 <= ix + c < res[0] and ok[iz + a, iy + b, ix + c]]
                    if nb:
                        grid[:, iz, iy, ix] = np.mean([grid[:, a, b, c] for a, b, c in nb], axis=0)
                        new_ok[iz, iy, ix] = True
        ok = new_ok
    log(f'probes: {int(bad.sum())} of {len(pts)} points were inside walls or floors and took their neighbours\' light')
    result = grid.reshape(len(layers), len(pts), 9, 3)
    np.save(f, result)
    bpy.data.objects.remove(ob)
    return result


# ---------------------------------------------------------------------------- reference picture
AGX_IN = np.array([[0.856627153315983, 0.137318972929847, 0.11189821299995],
                   [0.0951212405381588, 0.761241990602591, 0.0767994186031903],
                   [0.0482516061458583, 0.101439036467562, 0.811302368396859]])
AGX_OUT = np.array([[1.1271005818144368, -0.1413297634984383, -0.14132976349843826],
                    [-0.11060664309660323, 1.157823702216272, -0.11060664309660294],
                    [-0.016493938717834573, -0.016493938717834257, 1.2519364065950405]])
SRGB_TO_2020 = np.array([[0.6274, 0.0691, 0.0164], [0.3293, 0.9195, 0.0880], [0.0433, 0.0113, 0.8956]])
B2020_TO_SRGB = np.array([[1.6605, -0.1246, -0.0182], [-0.5876, 1.1329, -0.1006], [-0.0728, -0.0083, 1.1187]])


def agx(c):
    """three.js's AgX tone curve (the game's), on linear colours (rows: pixels)."""
    c = c @ SRGB_TO_2020 @ AGX_IN
    c = np.clip((np.log2(np.maximum(c, 1e-10)) + 12.47393) / (4.026069 + 12.47393), 0, 1)
    x2 = c * c
    x4 = x2 * x2
    c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232
    c = np.power(np.maximum(c @ AGX_OUT, 0), 2.2) @ B2020_TO_SRGB
    return np.clip(c, 0, 1)


def render_reference(info, objects, sun, lamps, bg, sky, sky_strength, power, samples, out_png, mark='nave', key=None):
    """A path-traced picture with everything at once: sun (direct too), sky, the lamps as they are
    in the game's start (off), colour pictures, the pool's water as a flat clear surface."""
    from PIL import Image
    sc = bpy.context.scene
    # colour pictures for camera rays: put the imported glTF picture back in front of each colour
    for m in info['meshes']:
        ob = objects.get(m['name'])
        if ob is None or m['kind'] not in ('lm', 'occluder', 'decal') or not ob.data.materials:
            continue
        src = info['_images'].get(m['name'])
        mat = ob.data.materials[0]
        nt = mat.node_tree
        rgb = next((n for n in nt.nodes if n.bl_idname == 'ShaderNodeRGB'), None)
        if rgb is None or src is None or any(n.name == 'ref_tex' for n in nt.nodes):
            continue
        tex = node(nt, 'ShaderNodeTexImage', name='ref_tex')
        tex.image = src
        uvn = node(nt, 'ShaderNodeUVMap')
        uvn.uv_map = ob.data.uv_layers[0].name
        nt.links.new(uvn.outputs[0], tex.inputs['Vector'])
        # the plain colour was the picture's average times the material colour: keep the colour
        # factor, swap the average for the picture itself
        fac = m['albedo']
        avg = info['_avg'].get(m['name'], fac)
        k = [fac[i] / max(avg[i], 1e-4) for i in range(3)]
        mulc = node(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
        mulc.inputs['Factor'].default_value = 1.0
        nt.links.new(tex.outputs['Color'], mulc.inputs['A'])
        mulc.inputs['B'].default_value = (k[0], k[1], k[2], 1)
        for l in list(rgb.outputs[0].links):
            nt.links.new(mulc.outputs['Result'], l.to_socket)
    # the bake's white stand-in (shown to the first ray, see make_materials) is not wanted here:
    # the camera must see the real surface
    for mat in bpy.data.materials:
        if mat.node_tree is None:
            continue
        for n in mat.node_tree.nodes:
            if n.bl_idname == 'ShaderNodeLightPath':
                for l in list(n.outputs['Is Camera Ray'].links):
                    mat.node_tree.links.remove(l)
        for n in mat.node_tree.nodes:
            if n.bl_idname == 'ShaderNodeMixShader' and not n.inputs[0].is_linked and any(x.bl_idname == 'ShaderNodeLightPath' for x in mat.node_tree.nodes):
                n.inputs[0].default_value = 0.0
    for m in info['meshes']:
        ob = objects.get(m['name'])
        if ob is not None and m['kind'] == 'decal':
            ob.hide_render = True        # (decal pictures are see-through patches; left out here)
    # water: a clear, slightly green surface at each pool's level
    wmat = bpy.data.materials.new('water')
    nt = wmat.node_tree
    pr = nt.nodes['Principled BSDF']
    pr.inputs['Base Color'].default_value = (0.55, 0.7, 0.6, 1)
    pr.inputs['Roughness'].default_value = 0.03
    pr.inputs['IOR'].default_value = 1.33
    pr.inputs['Transmission Weight'].default_value = 1.0
    for w in info.get('waters', []):
        bpy.ops.mesh.primitive_plane_add(size=1)
        wo = bpy.context.active_object
        wo.scale = (w['x1'] - w['x0'], w['z1'] - w['z0'], 1)
        wo.location = g2b([(w['x0'] + w['x1']) / 2, w['level'], (w['z0'] + w['z1']) / 2])
        wo.data.materials.append(wmat)
    # all light at once; the lamps as the game starts (off)
    sun.energy = power['sun']
    for l in lamps:
        l.energy = 0.0
    bg.inputs['Strength'].default_value = sky_strength
    mk = info['marks'][mark]
    cam = bpy.data.cameras.new('cam')
    cam.sensor_fit = 'VERTICAL'
    cam.angle_y = math.radians(info['fov'])
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    co.location = g2b(mk['pos'])
    co.rotation_euler = (g2b(mk['look']) - g2b(mk['pos'])).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = co
    sc.render.resolution_x, sc.render.resolution_y = 960, 540
    sc.render.resolution_percentage = 100
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    sc.render.image_settings.file_format = 'OPEN_EXR'
    sc.render.image_settings.color_depth = '32'
    exr = out_png.replace('.png', '.exr')
    sc.render.filepath = exr
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    log(f'reference picture rendered in {time.time() - t0:.0f} s')
    im = bpy.data.images.load(exr)
    a = np.array(im.pixels[:], dtype=np.float32).reshape(540, 960, 4)[::-1, :, :3]
    # exposure like the game's automatic exposure: the average (log) brightness lands on `key`
    lum = a @ np.array([0.2126, 0.7152, 0.0722])
    avg = math.exp(float(np.log(np.maximum(lum, 1e-4)).mean()))
    ev = (key or 0.2) / avg
    c = agx(a.reshape(-1, 3) * ev).reshape(540, 960, 3)
    srgb = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)
    Image.fromarray((np.clip(srgb, 0, 1) * 255 + 0.5).astype(np.uint8)).save(out_png)
    log(f'reference picture: {out_png} (exposure x{ev:.3f})')
    return exr


# ---------------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--zone', default='greatHall')
    ap.add_argument('--samples', type=int, default=32)
    ap.add_argument('--probe-samples', type=int, default=512)
    ap.add_argument('--ref-samples', type=int, default=256)
    ap.add_argument('--layers', default=','.join(LAYERS))
    ap.add_argument('--no-join', action='store_true', help='bake every mesh as its own object (slow: see join_for_bake)')
    ap.add_argument('--reference', action='store_true')
    ap.add_argument('--ref-only', action='store_true')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--no-encode', action='store_true')
    ap.add_argument('--device', default='cpu', choices=['cpu', 'gpu', 'optix', 'cuda', 'metal'],
                    help='gpu: OptiX if it works, else CUDA (what tools/bake/remote.js uses), else Metal (a Mac)')
    ap.add_argument('--sky', default='photo', choices=['photo', 'physical'],
                    help="photo: the game's HDR sky (skyhdr.py); physical: Blender's sky model")
    a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
    src = os.path.join(ROOT, 'tools', 'bake', 'cache', a.zone)
    info = json.load(open(os.path.join(src, 'scene.json')))
    lm = info['lightmap']
    # The Deep's districts have no lightmap pages: only their probe grid is baked (sky = the water's
    # light from above, lamps = the lamps and the glowing bulbs), keyed by their lamps' places
    water = bool(info.get('underwater'))
    layers = WATER_LAYERS if water else LAYERS
    glass = float(info.get('bakeGlass', 1.0))
    key = (f"{lm['hash'] if lm else info['probeKey']}-v{SETTINGS_VERSION}-s{a.samples}-p{a.probe_samples}" + ('-physical' if a.sky == 'physical' else '')
           + (f'-g{glass:g}' if glass != 1 else ''))
    cache = os.path.join(src, key)
    os.makedirs(cache, exist_ok=True)
    done = os.path.join(cache, 'done.json')
    t_start = time.time()
    need_bake = a.force or not os.path.exists(done)
    if need_bake or a.reference or a.ref_only:
        if a.force:
            for f in os.listdir(cache):
                os.remove(os.path.join(cache, f))
        bpy.ops.wm.read_factory_settings(use_empty=True)
        setup_render(a.samples, a.device)
        t0 = time.time()
        bpy.ops.import_scene.gltf(filepath=os.path.join(src, 'scene.glb'))
        objects = {o.name: o for o in bpy.data.objects if o.type == 'MESH'}
        log(f'imported {len(objects)} meshes in {time.time() - t0:.1f} s')
        # keep the glTF colour pictures (for the reference picture) before our materials replace them
        info['_images'], info['_avg'] = {}, {}
        for m in info['meshes']:
            ob = objects.get(m['name'])
            if ob and ob.data.materials and ob.data.materials[0]:
                im = next((n.image for n in ob.data.materials[0].node_tree.nodes if n.bl_idname == 'ShaderNodeTexImage' and n.image), None)
                if im is not None:
                    info['_images'][m['name']] = im
                    px = np.array(im.pixels[:], dtype=np.float32).reshape(-1, 4)[::97, :3]
                    info['_avg'][m['name']] = list(px.mean(axis=0) * np.array([1, 1, 1]))
        mats = make_materials(info, objects)
        if lm and not (a.no_join or a.reference or a.ref_only):
            join_for_bake(info, objects)       # (the reference picture gives each mesh its own look: left apart)
        sun, lamps = add_lights(info)
        power = {'sun': sun.energy, 'lamps': [l.energy for l in lamps]}
        if water:
            bg, sky_report = water_world(info)
            sky, sky_strength = None, 1.0
        elif a.sky == 'photo':
            bg, sky_report = photo_world(info)
            sky, sky_strength = None, sky_report['strength']
        else:
            bg, sky = sky_world(info, 1.0)
            sky_strength = calibrate_sky(info, bg, sky, cache)
            sky_report = {'model': 'physical', 'strength': sky_strength}
        # the zone's grimy glass lets in only this share of the sky's light (b.bake.glass, an art
        # choice in the zone file); it scales the sky layer only, never the sun
        sky_strength *= glass
        sky_report['glass'] = glass
        log(f'sky: b.bake.glass {glass:g}: the sky layer is baked at {glass:g} x the sky')
        static = list(dict.fromkeys(objects[m['name']] for m in info['meshes'] if m['kind'] in ('lm', 'occluder') and m['name'] in objects))
        times = {}
        if not a.ref_only:
            times = bake_pages(info, objects, mats, sun, lamps, bg, sky_strength, power, a.samples, cache, a.layers.split(',')) if lm else {}
            t0 = time.time()
            if not os.path.exists(os.path.join(cache, 'probes.npy')):
                bake_probes(info, sun, lamps, bg, sky_strength, power, a.probe_samples, cache, static, layers)
            times['probes'] = time.time() - t0
            complete = (all(os.path.exists(os.path.join(cache, f'{l}-{p}.npy')) for l in LAYERS for p in range(lm['pages'])) if lm
                        else os.path.exists(os.path.join(cache, 'probes.npy')))
            if complete:
                json.dump({'sky_strength': sky_strength, 'sky': sky_report, 'times': times, 'seconds': time.time() - t_start,
                           'samples': a.samples, 'probe_samples': a.probe_samples, 'version': SETTINGS_VERSION}, open(done, 'w'), indent=1)
        if a.reference or a.ref_only:
            os.makedirs(os.path.join(ROOT, 'shots', 'bake'), exist_ok=True)
            render_reference(info, objects, sun, lamps, bg, sky, sky_strength, power, a.ref_samples,
                             os.path.join(ROOT, 'shots', 'bake', f'{a.zone}-nave-cycles.png'))
    else:
        log(f'nothing changed since the last bake ({key}): using the cached results')
    if not a.no_encode and os.path.exists(done):
        meta = json.load(open(done))
        out = os.path.join(ROOT, 'assets', 'lightmaps', a.zone)
        if lm:
            encode.write_zone(info, cache, out, LAYERS, meta, probe_points(info['gi']))
        else:
            encode.write_probes(info, cache, out, layers, meta)
    log(f'done in {time.time() - t_start:.0f} s')


if __name__ == '__main__':
    main()

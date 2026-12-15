"""Removes the grain of a short path-traced bake with Open Image Denoise (the denoiser that ships
inside Blender's own library folder, called directly). A lightmap page is many separate charts
on an empty background: the empty space is first filled with the colour of the nearest chart, so
the denoiser sees no hard black edges, which it would smear into the charts."""
import ctypes
import os

import numpy as np
import bpy

_lib = None
_dev = None


def _load():
    global _lib, _dev
    if _lib is not None:
        return _lib
    # (bpy's Python files live in bpy/<version>/scripts/modules/bpy; its libraries in bpy/lib)
    path = os.path.join(os.path.abspath(bpy.__file__).split(os.sep + 'bpy' + os.sep)[0], 'bpy', 'lib', 'libOpenImageDenoise.so.2')
    L = ctypes.CDLL(path, mode=ctypes.RTLD_GLOBAL)
    L.oidnNewDevice.restype = ctypes.c_void_p
    L.oidnNewDevice.argtypes = [ctypes.c_int]
    L.oidnCommitDevice.argtypes = [ctypes.c_void_p]
    L.oidnNewFilter.restype = ctypes.c_void_p
    L.oidnNewFilter.argtypes = [ctypes.c_void_p, ctypes.c_char_p]
    L.oidnSetSharedFilterImage.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_void_p, ctypes.c_int,
                                           ctypes.c_size_t, ctypes.c_size_t, ctypes.c_size_t, ctypes.c_size_t, ctypes.c_size_t]
    L.oidnSetFilterBool.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_bool]
    L.oidnCommitFilter.argtypes = [ctypes.c_void_p]
    L.oidnExecuteFilter.argtypes = [ctypes.c_void_p]
    L.oidnReleaseFilter.argtypes = [ctypes.c_void_p]
    L.oidnGetDeviceError.restype = ctypes.c_int
    L.oidnGetDeviceError.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_char_p)]
    _dev = L.oidnNewDevice(1)          # 1 = the CPU
    L.oidnCommitDevice(_dev)
    _lib = L
    return L


def oidn(rgb):
    """rgb: (h, w, 3) float32, high dynamic range. Returns the denoised copy."""
    L = _load()
    src = np.ascontiguousarray(rgb, dtype=np.float32)
    out = np.zeros_like(src)
    h, w = src.shape[:2]
    f = L.oidnNewFilter(_dev, b'RT')
    L.oidnSetSharedFilterImage(f, b'color', src.ctypes.data, 3, w, h, 0, 0, 0)    # 3 = three floats per pixel
    L.oidnSetSharedFilterImage(f, b'output', out.ctypes.data, 3, w, h, 0, 0, 0)
    L.oidnSetFilterBool(f, b'hdr', True)
    L.oidnCommitFilter(f)
    L.oidnExecuteFilter(f)
    msg = ctypes.c_char_p()
    if L.oidnGetDeviceError(_dev, ctypes.byref(msg)):
        raise RuntimeError('Open Image Denoise: ' + (msg.value or b'').decode())
    L.oidnReleaseFilter(f)
    return out


def dilate(rgb, mask, steps):
    """Spread the colours of the covered pixels outward, `steps` pixels (each empty pixel takes the
    average of its covered neighbours)."""
    rgb = rgb.copy()
    m = mask.copy()
    for _ in range(steps):
        acc = np.zeros_like(rgb)
        cnt = np.zeros(m.shape, dtype=np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            sm = np.roll(m, (dy, dx), axis=(0, 1))
            acc += np.roll(rgb, (dy, dx), axis=(0, 1)) * sm[..., None]
            cnt += sm
        grow = (~m) & (cnt > 0)
        if not grow.any():
            break
        rgb[grow] = acc[grow] / cnt[grow][:, None]
        m = m | grow
    return rgb, m


def lightmap(rgb, mask):
    rgb = np.nan_to_num(rgb.astype(np.float32), nan=0.0, posinf=0.0, neginf=0.0)
    filled, _ = dilate(rgb, mask, 6)
    den = oidn(np.maximum(filled, 0))
    den = np.where(mask[..., None], den, 0)
    # the margin round each chart again, from the denoised colours (the graphics card's smooth
    # filtering reads a little past every chart's edge)
    den, _ = dilate(den, mask, 3)
    return np.maximum(den, 0)

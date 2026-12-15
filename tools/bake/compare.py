"""Compares two bakes of the same zone page by page (for example a GPU bake from remote.js against
the committed CPU bake), as the game would load them: both are decoded from their WebP pages.

    tools/bake/.venv/bin/python -I tools/bake/compare.py A_DIR B_DIR [--png out.png]

A_DIR and B_DIR are lightmap folders (assets/lightmaps/<zone>/ or a copy). Per page it prints:
  mean   the mean light of A (game units, x pi like the game) over the covered pixels
  MAD    mean absolute difference, in the same units and as % of the mean
  PSNR   on the stored square-root values (0..1 of the layer's range), like the PSNR of an
         8-bit picture: above ~35 dB two pages look the same; path-tracing noise is ~30-40 dB.
--png writes page 0 of every layer, A on the left and B on the right, for looking at."""
import argparse
import json
import math
import os

import numpy as np
from PIL import Image


def load(folder):
    man = json.load(open(os.path.join(folder, 'lightmap.json')))
    pages = {}
    for layer in man['layers']:
        for p, f in enumerate(layer['files']):
            rgb = np.asarray(Image.open(os.path.join(folder, f['rgb'])).convert('RGB'), dtype=np.float32) / 255
            m = np.asarray(Image.open(os.path.join(folder, f['m'])).convert('L'), dtype=np.float32) / 255
            v = rgb * m[..., None]                       # sqrt(light / range)
            pages[(layer['name'], p)] = (v, layer['range'])
    return man, pages


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('a')
    ap.add_argument('b')
    ap.add_argument('--png')
    a = ap.parse_args()
    man_a, pa = load(a.a)
    man_b, pb = load(a.b)
    if man_a['hash'] != man_b['hash']:
        print(f"warning: the bakes are for different geometry ({man_a['hash']} / {man_b['hash']})")
    print(f"{'page':10} {'mean':>8} {'MAD':>8} {'MAD %':>6} {'PSNR dB':>8}")
    for key in sorted(pa, key=lambda k: (['sun', 'sky', 'lamps'].index(k[0]) if k[0] in ('sun', 'sky', 'lamps') else 9, k[1])):
        if key not in pb:
            print(f'{key[0]}-{key[1]}: missing in B')
            continue
        (va, ra), (vb, rb) = pa[key], pb[key]
        la, lb = va * va * ra * math.pi, vb * vb * rb * math.pi     # light, in the game's units
        cov = (va.max(axis=-1) > 0) | (vb.max(axis=-1) > 0)          # the empty background is 0 in both
        mean = float(la[cov].mean())
        mad = float(np.abs(la - lb)[cov].mean())
        # both on A's scale, so a different range does not count as a difference
        sa, sb = np.sqrt(la / (ra * math.pi)), np.sqrt(lb / (ra * math.pi))
        mse = float(((sa - sb) ** 2)[cov].mean())
        psnr = 10 * math.log10(1 / mse) if mse > 0 else float('inf')
        print(f'{key[0]}-{key[1]:<5} {mean:8.4f} {mad:8.4f} {mad / max(mean, 1e-9) * 100:6.2f} {psnr:8.2f}')
    if a.png:
        rows = []
        for layer in [l['name'] for l in man_a['layers']]:
            pair = [Image.fromarray(np.clip(p[(layer, 0)][0] * 255, 0, 255).astype(np.uint8)).resize((640, 640), Image.LANCZOS)
                    for p in (pa, pb)]
            row = Image.new('RGB', (1290, 640), (255, 255, 255))
            row.paste(pair[0], (0, 0))
            row.paste(pair[1], (650, 0))
            rows.append(row)
        sheet = Image.new('RGB', (1290, 650 * len(rows) - 10), (255, 255, 255))
        for i, r in enumerate(rows):
            sheet.paste(r, (0, 650 * i))
        sheet.save(a.png)
        print(f'wrote {a.png} (rows: {", ".join(l["name"] for l in man_a["layers"])}; left A, right B)')


if __name__ == '__main__':
    main()

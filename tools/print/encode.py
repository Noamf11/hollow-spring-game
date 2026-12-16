"""Encodes the print atlases and draws their contact sheet (build time only; called by
tools/print/build.js, run with python3 -I).

  encode.py pages <raw dir> <out dir> <pages> <size> <colour quality> <normal quality>
      page<N>.rgba -> print<N>.webp    colour; alpha = cut-out (torn edges, holes), kept exactly
      page<N>.nrm  -> print<N>_n.webp  rgb = normal, alpha = roughness
    `exact` keeps the colour under fully transparent pixels (the build spreads each sheet's edge
    colour there), so texture filtering at a torn edge never pulls in black.
  encode.py contact <atlas dir> <out png>
      every sheet cut out of the finished atlases, on grey, labelled with its name and size.
"""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont


def pages(raw, out, n, size, q, nq):
    for p in range(n):
        for src, dst, quality in (("page%d.rgba" % p, "print%d.webp" % p, q), ("page%d.nrm" % p, "print%d_n.webp" % p, nq)):
            with open(os.path.join(raw, src), "rb") as f:
                data = f.read()
            im = Image.frombytes("RGBA", (size, size), data)
            im.save(os.path.join(out, dst), "WEBP", quality=quality, alpha_quality=100, method=6, exact=True)


def contact(atlas, out):
    idx = json.load(open(os.path.join(atlas, "index.json")))
    pages = [Image.open(os.path.join(atlas, p["color"])).convert("RGBA") for p in idx["pages"]]
    names = sorted(idx["sheets"])
    cell, label = 240, 30
    cols = 12
    rows = (len(names) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell, rows * (cell + label)), (58, 58, 60))
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 11)
    except OSError:
        font = ImageFont.load_default()
    d = ImageDraw.Draw(sheet)
    for i, name in enumerate(names):
        s = idx["sheets"][name]
        x, y, w, h = s["rect"]
        im = pages[s["page"]].crop((x, y, x + w, y + h))
        k = min((cell - 16) / w, (cell - 16) / h)
        im = im.resize((max(1, int(w * k)), max(1, int(h * k))), Image.LANCZOS)
        cx, cy = (i % cols) * cell, (i // cols) * (cell + label)
        bg = Image.new("RGBA", im.size, (58, 58, 60, 255))
        bg.alpha_composite(im)
        sheet.paste(bg.convert("RGB"), (cx + (cell - im.size[0]) // 2, cy + 8 + (cell - 16 - im.size[1]) // 2))
        d.text((cx + 6, cy + cell + 2), name, fill=(235, 235, 230), font=font)
        d.text((cx + 6, cy + cell + 14), "%.2f x %.2f m, %d x %d px, p%d" % (s["size"][0], s["size"][1], w, h, s["page"]), fill=(170, 170, 165), font=font)
    sheet.save(out)
    print("contact sheet: %s (%d sheets)" % (out, len(names)))


if __name__ == "__main__":
    if sys.argv[1] == "pages":
        pages(sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5]), int(sys.argv[6]), int(sys.argv[7]))
    else:
        contact(sys.argv[2], sys.argv[3])

# Traces the surface and sunlit Flow pictures the deep-zone way: the open water is a gradient sampled from
# the picture's centre (with uneven stops, so the sharp waterline stays sharp), and only what differs from it is traced.
import re, sys, os, tempfile, json
import vtracer
MODE = int(os.environ.get('MODE', '5'))
from PIL import Image, ImageFilter, ImageChops


def profile(im):
    w, h = im.size
    strip = im.crop((int(w * 0.42), 0, int(w * 0.58), h)).resize((1, h), Image.BOX)
    return [strip.getpixel((0, y)) for y in range(h)]


def adaptive_stops(prof, max_stops=28, tol=5):
    """Fewest rows whose straight-line blend stays within tol of the profile: dense where it changes fast."""
    h = len(prof)
    keep = [0, h - 1]
    while len(keep) < max_stops:
        worst, at = 0, None
        for a, b in zip(keep, keep[1:]):
            for y in range(a + 1, b):
                t = (y - a) / (b - a)
                d = max(abs(prof[y][k] - (prof[a][k] + (prof[b][k] - prof[a][k]) * t)) for k in range(3))
                if d > worst:
                    worst, at = d, y
        if worst <= tol or at is None:
            break
        keep = sorted(keep + [at])
    return keep


def build(png, crop_top, width, colors, speckle, tol, band, view_h):
    im = Image.open(png).convert('RGB')
    im = im.crop((0, crop_top, im.width, im.height))
    h = round(im.height * width / im.width)
    im = im.resize((width, h), Image.LANCZOS).filter(ImageFilter.MedianFilter(3))
    prof = profile(im)
    water = Image.new('RGB', (width, h))
    for y, c in enumerate(prof):
        water.paste(c, (0, y, width, y + 1))
    diff = ImageChops.difference(im, water).convert('L')
    # tol: (row fraction, threshold) points, linear between; soft light differs a little from the water, solid shapes a lot
    thr = Image.new('L', (width, h))
    for y in range(h):
        f = y / (h - 1)
        a, b = max(p for p in tol if p[0] <= f), min(p for p in tol if p[0] >= f)
        t = a[1] if b[0] == a[0] else a[1] + (b[1] - a[1]) * (f - a[0]) / (b[0] - a[0])
        thr.paste(int(t), (0, y, width, y + 1))
    mask = ImageChops.subtract(diff, thr).point(lambda v: 255 if v > 0 else 0)
    mask = mask.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MedianFilter(5))
    if band:
        b = Image.new('L', (width, h), 0)
        b.paste(255, (0, 0, int(width * band), h))
        b.paste(255, (int(width * (1 - band)), 0, width, h))
        mask = ImageChops.multiply(mask, b)
    fg = im.convert('RGBA')
    fg.putalpha(mask)
    q = fg.quantize(colors=colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).filter(ImageFilter.ModeFilter(MODE)).convert('RGBA')
    q.putalpha(mask)
    ti = os.path.join(tempfile.gettempdir(), 'k3_in.png')
    to = os.path.join(tempfile.gettempdir(), 'k3_out.svg')
    q.save(ti)
    vtracer.convert_file(ti, to, vtracer.Config(filter_speckle=speckle, color_precision=8, layer_difference=8,
        corner_threshold=60, length_threshold=4.0, splice_threshold=45, path_precision=0))
    svg = open(to, encoding='utf-8').read()
    body = ''
    for tag in re.findall(r'<path\b[^>]*/>', svg):
        d = re.search(r' d="([^"]*)"', tag).group(1).replace(',-', '-').replace(' ', '')
        fill = re.search(r'fill="([^"]*)"', tag).group(1)
        tr = re.search(r'translate\(([-\d.]+),\s*([-\d.]+)\)', tag)
        t = f' transform="translate({int(float(tr.group(1)))} {int(float(tr.group(2)))})"' if tr and (float(tr.group(1)) or float(tr.group(2))) else ''
        body += f'<path d="{d}" fill="{fill}"{t}/>'
    vh = view_h(width) if view_h else h
    rows = adaptive_stops(prof)
    # offsets are along the full viewBox height; below the picture the last colour carries on
    stops = ['#%02x%02x%02x' % prof[y] for y in rows]
    offsets = [round(y / vh, 4) for y in rows]
    if vh > h:
        stops.append(stops[-1]); offsets.append(1)
    return {'w': width, 'h': vh, 'stops': stops, 'offsets': offsets, 'body': body}


def unmark(src, dst, x, y, r=26):
    im = Image.open(src).convert('RGB')
    box = (x - r, y - r, x + r, y + r)
    im.paste(im.crop(box).filter(ImageFilter.GaussianBlur(14)), box)
    im.save(dst)


if __name__ == '__main__':
    out_dir, surf_png, sun_png, b0, b1 = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
    s0, s1 = os.path.join(out_dir, 'surface3.png'), os.path.join(out_dir, 'sunlit3.png')
    unmark(surf_png, s0, 1247, 636)
    unmark(sun_png, s1, 1247, 636)
    res = {}
    # surface: waterline at row ~380 of 768; crop so it lands at 43% of a 1.6:1 viewBox (the 1600x1000 scene)
    LADDER = [(1152, 48, 4), (1024, 48, 4), (960, 40, 5), (896, 40, 5), (832, 36, 6), (768, 32, 6), (704, 32, 8), (640, 28, 8), (576, 24, 10), (512, 24, 12), (448, 20, 14)]
    for name, png, budget, tol, band, crop, vh in [
        ('surface', s0, b0, [(0, 14), (0.52, 14), (0.54, 34), (1, 34)], 0, 42, lambda w: round(w / 1.6)),
        ('sunlit', s1, b1, [(0, 255), (0.2, 255), (0.45, 30), (1, 30)], 0, 0, None),
    ]:
        for width, colors, speckle in LADDER:
            e = build(png, crop, width, colors, speckle, tol, band, vh)
            if len(e['body']) <= budget:
                break
        res[name] = e
        print(name, width, e['h'], colors, speckle, len(e['body']), 'stops', len(e['stops']))
    json.dump(res, open(os.path.join(out_dir, 'traced3.json'), 'w', encoding='utf-8'))

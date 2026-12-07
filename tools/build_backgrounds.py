# Traces only the foreground (plants, rocks, coral) of each zone picture; the open water becomes a real
# SVG gradient sampled from the picture, so the trace spends its size budget on detail, not colour bands.
import re, sys, os, tempfile, json
import vtracer
from PIL import Image, ImageFilter, ImageChops

ZONES = ['z0', 'z1', 'z2', 'z3', 'z4']


def water_profile(im):
    """Median colour of the centre columns for every row: the open water the scene's middle shows."""
    w, h = im.size
    strip = im.crop((int(w * 0.42), 0, int(w * 0.58), h)).resize((1, h), Image.BOX)
    return [strip.getpixel((0, y)) for y in range(h)]


def keyed(im, tol):
    """The picture with pixels close to their row's water colour made transparent."""
    w, h = im.size
    prof = water_profile(im)
    water = Image.new('RGB', (w, h))
    for y, c in enumerate(prof):
        water.paste(c, (0, y, w, y + 1))
    diff = ImageChops.difference(im, water).convert('L')
    mask = diff.point(lambda v: 255 if v > tol else 0).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MedianFilter(5))
    # The middle sits behind the reading veil: keep only the outer bands, where the budget shows.
    band = Image.new('L', (w, h), 0)
    band.paste(255, (0, 0, int(w * 0.34), h))
    band.paste(255, (int(w * 0.66), 0, w, h))
    mask = ImageChops.multiply(mask, band)
    out = im.convert('RGBA')
    out.putalpha(mask)
    return out, prof


def trace(png, width, colors, speckle, tol):
    im = Image.open(png).convert('RGB')
    h = round(im.height * width / im.width)
    im = im.resize((width, h), Image.LANCZOS).filter(ImageFilter.MedianFilter(3))
    fg, prof = keyed(im, tol)
    q = fg.quantize(colors=colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).convert('RGBA')
    q.putalpha(fg.getchannel('A'))
    ti = os.path.join(tempfile.gettempdir(), 'k_in.png')
    to = os.path.join(tempfile.gettempdir(), 'k_out.svg')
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
    stops = ['#%02x%02x%02x' % prof[min(h - 1, int(h * t))] for t in (0, 0.25, 0.5, 0.75, 0.999)]
    return body, width, h, stops


if __name__ == '__main__':
    SRC = sys.argv[1]
    BUDGETS = [int(b) for b in sys.argv[2].split(',')]
    TOLS = [28, 20, 16, 9, 7]  # dark zones: rocks sit close to the water colour
    out = {}
    for zi, z in enumerate(ZONES):
        png = os.path.join(SRC, f'{z}.png')
        for width, colors, speckle in [(960, 64, 4), (896, 64, 4), (832, 56, 4), (768, 56, 4), (704, 48, 5), (640, 48, 5), (640, 44, 5), (640, 40, 6), (608, 44, 5), (608, 40, 6), (576, 40, 6), (544, 40, 6), (544, 36, 7), (512, 40, 7), (512, 36, 7), (512, 36, 8), (448, 32, 10), (448, 28, 12), (384, 28, 12)]:
            body, w, h, stops = trace(png, width, colors, speckle, TOLS[zi])
            if len(body) <= BUDGETS[zi]:
                break
        out[z] = {'w': w, 'h': h, 'stops': stops, 'body': body}
        print(z, w, h, colors, speckle, len(body), 'paths', body.count('<path'), stops)
    json.dump(out, open(os.path.join(SRC, 'traced2.json'), 'w', encoding='utf-8'))

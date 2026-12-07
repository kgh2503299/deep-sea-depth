# Turns Google Flow pictures of sea creatures and objects into small traced SVG sprites and writes hooks/sprites.ts.
# Commands: generate <names...|all> (make pictures), trace (pick -> hooks/sprites.ts), selftest.
import sys, os, re, json, time, tempfile, urllib.request
import vtracer
from PIL import Image, ImageChops, ImageFilter, ImageDraw

STYLE = ('Single isolated subject, perfect side view facing right, centred, filling 70% of the frame, on a perfectly flat plain solid '
         'light grey background (#d0d0d0) with nothing else: no water, no bubbles, no shadow on the ground, no text. Polished stylised '
         'game-art illustration: clean bold silhouette, a few large flat colour areas with soft cel shading and one rim highlight, '
         'limited palette, no fine texture or noise. 16:9.')

# (name, tier, subject); tier picks the size budget below.
LIST = [
    ('diver', 'hero', 'A scuba diver swimming horizontally: black wetsuit, bright yellow air tank on the back, yellow fins, round mask with a glint, regulator hose.'),
    ('sub', 'hero', 'A small cute yellow research submarine: rounded hull, three round portholes glowing warm, a conning tower with a periscope, propeller at the back, a headlight at the front.'),
    ('turtle', 'hero', 'A green sea turtle swimming, seen from the side: domed olive-green shell with a hex pattern, paddle flippers, friendly round eye, head forward.'),
    ('stingray', 'mid', 'A stingray seen from directly above, head pointing right: a broad diamond-shaped brownish-grey body with wing-like fins, two small eyes near the front, a long thin tail trailing behind.'),
    ('octopus', 'mid', 'A pink-red octopus with a big round head, two large white eyes with black pupils, and eight curling tentacles, sitting on the sea floor.'),
    ('seahorse', 'mid', 'A single yellow seahorse, upright with its head to the right: curled tail, snout, small dorsal fin, round eye.'),
    ('moonJelly', 'mid', 'A moon jellyfish: a translucent pale blue-white bell with four pink ring shapes inside and short thin trailing tentacles.'),
    ('clamOpen', 'mid', 'A giant clam shell open with a glowing white pearl inside, ridged cream-beige shell, sitting on its base.'),
    ('clamClosed', 'mid', 'A giant clam shell fully closed, ridged cream-beige shell, sitting on its base.'),
    ('clownfish', 'small', 'A single clownfish: bright orange body with three white bands outlined in black, round dark eye.'),
    ('anemone', 'small', 'A sea anemone clump with waving pink tentacles, seen from the side, sitting on its base.'),
    ('starfish', 'small', 'An orange five-armed starfish seen from above.'),
    ('crab', 'small', 'A red crab seen from the front-side, two raised claws, eyes on short stalks, standing on its legs.'),
    ('reefFish', 'small', 'One small tropical aquarium fish with an oval sky-blue body, a yellow tail fin and a dark eye.'),
    ('sardine', 'small', 'A single slim silver sardine fish with a darker blue back.'),
    ('whale', 'hero', 'A big blue-grey baleen whale swimming, seen from the side: pale belly with throat grooves, long pectoral fin, broad tail flukes, small round eye.'),
    ('lanternfish', 'small', 'A single small slender lanternfish: dark blue-grey body, large round eye, and a row of glowing cyan-white light spots along its belly.'),
    ('wreck', 'hero', 'A sunken old wooden sailing shipwreck lying on the sea floor, bow pointing right: broken masts, torn hull planks, round portholes, a little seaweed on it.'),
    ('chestOpen', 'mid', 'A wooden treasure chest with brass bands, lid wide open, overflowing with glowing gold coins and a warm golden glow.'),
    ('chestClosed', 'mid', 'A wooden treasure chest with brass bands and a rounded lid, fully closed with a padlock.'),
    ('squid', 'mid', 'A reddish deep-sea squid swimming, head and fins to the right: torpedo-shaped mantle with two fins, one large glowing eye, ten tentacles trailing behind to the left.'),
    ('combJelly', 'mid', 'A comb jelly: a translucent oval body standing upright with eight vertical rows of glowing rainbow-coloured cilia bands, two thin trailing tentacles.'),
    ('vent', 'mid', 'A black smoker hydrothermal vent: a rough dark rock chimney with black smoke pouring from the top, a glowing orange rim, and white tube worms with red tips clustered at its base.'),
    ('angler', 'mid', 'A deep-sea anglerfish, facing right: dark brown round body, huge mouth with sharp white teeth, small eye, and a long stalk with a glowing cyan-white lure bulb over the mouth.'),
    ('atolla', 'mid', 'An atolla jellyfish: a deep crimson dome bell with a ring of glowing blue-white lights around its rim and a few short tentacles.'),
    ('jellyPurple', 'mid', 'A translucent glowing purple jellyfish: a rounded bell with softly lit rim and four long wavy trailing tentacles.'),
    ('jellyTeal', 'mid', 'A translucent glowing teal-green jellyfish: a rounded bell with softly lit rim and four long wavy trailing tentacles.'),
    ('jellyPink', 'mid', 'A translucent glowing pink jellyfish: a rounded bell with softly lit rim and four long wavy trailing tentacles.'),
    ('siphon', 'mid', 'A siphonophore: a long thin horizontal colonial chain stretching across the frame, a wavy string of glowing cyan bell-shaped zooids and tiny lights.'),
    ('snailfish', 'small', 'A pale pink hadal snailfish facing right: soft translucent tadpole-like body with a big rounded head, small dark eye, and a long tapering tail fin.'),
    ('boat', 'hero', 'A small fishing boat, side view, only the part above the waterline, flat bottom edge: a red-brown wooden hull, a small white cabin with a window, a mast with a cream sail.'),
    ('humpback', 'hero', 'A humpback whale swimming, seen from the side: dark blue-grey back with bumps on the head, pale underside with throat grooves, very long white pectoral fin, broad tail flukes, small round eye.'),
    ('dolphin', 'mid', 'A bottlenose dolphin leaping, seen from the side, head forward to the right: smooth grey-blue back, pale belly, curved dorsal fin, tail flukes, small round eye, body gracefully arched.'),
    ('gull', 'small', 'A single white seagull gliding, wings spread, seen from the side: pale grey wings with black tips, white body, yellow beak.'),
    ('shark', 'hero', 'A great white style shark swimming, seen from the side: slate-blue-grey back, white belly, tall triangular dorsal fin, crescent tail, a row of white teeth in a slightly open mouth, small dark eye.'),
    ('manta', 'hero', 'A giant manta ray seen from directly above, head pointing right: a broad dark blue-black diamond-shaped body with wide wing tips, two cephalic horns at the front, white shoulder patches, a long thin tail trailing behind.'),
    ('whaleShark', 'hero', 'A whale shark swimming, seen from the side, head to the right: a wide flat head, blue-grey body covered with white spots and pale stripes, white belly, tall dorsal fin, crescent tail.'),
    ('orca', 'hero', 'A killer whale (orca) swimming, seen from the side, head to the right: glossy black back, white belly and white eye patch, tall pointed dorsal fin, broad paddle flippers, tail flukes.'),
    ('blueWhale', 'hero', 'A huge blue whale swimming, seen from the side, head to the right: long slender mottled blue-grey body, pale throat grooves, tiny dorsal fin, broad tail flukes, small round eye.'),
    ('spermWhale', 'hero', 'A sperm whale swimming, seen from the side, head to the right: a huge blunt box-shaped head, dark grey wrinkled skin, narrow lower jaw, small flippers, broad tail flukes, small round eye.'),
    ('megalodon', 'hero', 'A prehistoric giant megalodon shark swimming, seen from the side, head to the right: massive dark charcoal-grey scarred body, big old battle scars across the flank, huge wide open jaw full of large white triangular teeth, cold pale eye, tall dorsal fin, crescent tail. Menacing but game-art stylised.'),
    ('kraken', 'hero', 'A mythical kraken sea monster: a big purple-red bulbous head with a large glowing yellow eye, and eight thick suckered tentacles curled in close around the body in a compact bunch, not spread out.'),
    ('sunfish', 'mid', 'An ocean sunfish (mola mola) seen from the side, facing right: a tall round flat silvery-grey disc body, a tall dorsal fin on top and a tall anal fin below, a short rounded tail fringe at the back, small mouth and a round eye.'),
    ('oarfish', 'mid', 'An oarfish: a very long ribbon-like silvery body with a red crest of dorsal fin spines running along its length, shown as a gentle S-curve across the frame, head to the right, big dark eye, red feathery head crest.'),
    ('dumbo', 'mid', 'A dumbo octopus, facing front-right: a soft pink rounded body with two big ear-like fins on top of the head, large dark eyes, short webbed tentacles hanging beneath.'),
    ('mermaid', 'mid', 'A cartoon mermaid, a mythical sea maiden from a fairytale, swimming gracefully sideways facing right: long flowing red hair, a long shimmering teal scaled tail with a fan-shaped fin, a modest high-neck green scale-pattern tunic, a kind gentle smile.'),
    ('ghost', 'mid', 'A translucent pale ghostly deep-sea spirit fish: a cute rounded sheet-like glowing white-blue body with a wavy ragged trailing tail, two big round glowing cyan eyes, friendly not scary, facing right.'),
    ('atlantis', 'mid', 'A small ruined ancient Greek temple on the seabed: a flat stone base, four weathered marble columns of different heights, a broken triangular roof pediment, a little seaweed and moss, a flat bottom edge.'),
    ('xmasCoral', 'mid', 'A Christmas-tree-shaped green coral: a tiered fir-tree silhouette made of coral branches, decorated with small glowing red, gold and blue bauble lights and a gold star on top, sitting on its base.'),
    ('yellowtail', 'small', 'A single yellowtail (amberjack) fish: a slim silver-blue body with a yellow stripe along the side and a yellow tail fin, dark eye, facing right.'),
    ('flag', 'small', 'A small flag planted in the seabed: a thin silver pole with a red rectangular flag waving to the right, a little mound of sand at its base, flat bottom edge.'),
]

# The variant a human picked for each name: 'v1' or 'v2'.
PICKS = {'diver': 'v1', 'sub': 'v1', 'turtle': 'v1', 'stingray': 'v1', 'octopus': 'v1', 'seahorse': 'v1', 'moonJelly': 'v1', 'clamOpen': 'v1', 'clamClosed': 'v1', 'clownfish': 'v1', 'anemone': 'v1', 'starfish': 'v1', 'crab': 'v1', 'sardine': 'v1', 'reefFish': 'v1', 'whale': 'v1', 'lanternfish': 'v1', 'wreck': 'v1', 'chestOpen': 'v2', 'chestClosed': 'v1', 'squid': 'v1', 'combJelly': 'v1', 'angler': 'v1', 'atolla': 'v1', 'jellyPurple': 'v1', 'jellyTeal': 'v1', 'jellyPink': 'v1', 'siphon': 'v2', 'snailfish': 'v1', 'vent': 'v2', 'boat': 'v1', 'humpback': 'v1', 'dolphin': 'v2', 'gull': 'v1', 'shark': 'v1', 'manta': 'v1', 'whaleShark': 'v1', 'orca': 'v1', 'blueWhale': 'v2', 'spermWhale': 'v1', 'megalodon': 'v1', 'kraken': 'v1', 'sunfish': 'v2', 'oarfish': 'v1', 'dumbo': 'v2', 'ghost': 'v1', 'atlantis': 'v2', 'xmasCoral': 'v1', 'yellowtail': 'v1', 'flag': 'v2', 'mermaid': 'v1'}

# Tighter per-sprite budgets, so the busy sunlit scene still fits the painting with every sprite.
BUDGET = {'turtle': 5000, 'seahorse': 3000, 'clamClosed': 2800}
# Heavy everyday sunlit sprites traced at a hand-picked (width, colours, speckle) between the ladder's coarse steps, so the sunlit scene fits the painting.
STEP = {'diver': (160, 8, 12), 'turtle': (120, 8, 12), 'octopus': (90, 6, 16), 'moonJelly': (70, 8, 14), 'stingray': (160, 8, 12), 'clamOpen': (70, 8, 14), 'yellowtail': (70, 8, 14)}
LIMITS = {'hero': 8000, 'mid': 4000, 'small': 2000}
LADDER = [(280, 20, 4), (240, 16, 6), (220, 16, 6), (200, 12, 8), (180, 10, 10), (160, 10, 12), (140, 8, 12), (120, 8, 14), (100, 6, 16), (90, 6, 18), (80, 5, 20), (70, 5, 24), (60, 4, 28)]

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_TS = os.path.join(HERE, '..', 'hooks', 'sprites.ts')
PIC_DIR = os.path.join(os.path.expanduser('~'), 'flow-mcp-out', 'deep-sea-sprites')
FLOW = 'http://127.0.0.1:8797'
HEADER = '// Generated by tools/build_sprites.py from Google Flow pictures traced with vtracer. Do not edit by hand.\n'


def trace_once(src, width, colors, speckle):
    im = Image.open(src).convert('RGB')
    ImageDraw.Draw(im).rectangle((1180, 580, 1376, 768), fill=im.getpixel((10, 10)))  # the Flow sparkle sits in this corner
    bg = Image.new('RGB', im.size, im.getpixel((10, 10)))
    m = ImageChops.difference(im, bg).convert('L').point(lambda v: 255 if v > 18 else 0).filter(ImageFilter.MedianFilter(5))
    box = m.getbbox()
    im, m = im.crop(box), m.crop(box)
    h = round(im.height * width / im.width)
    im, m = im.resize((width, h), Image.LANCZOS), m.resize((width, h), Image.LANCZOS).point(lambda v: 255 if v > 128 else 0)
    q = im.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGBA')
    q.putalpha(m)
    ti, to = os.path.join(tempfile.gettempdir(), 'sp_in.png'), os.path.join(tempfile.gettempdir(), 'sp_out.svg')
    q.save(ti)
    vtracer.convert_file(ti, to, vtracer.Config(filter_speckle=speckle, color_precision=8, layer_difference=8, corner_threshold=60,
                                                length_threshold=3.5, splice_threshold=45, path_precision=0))
    body = ''
    for tag in re.findall(r'<path\b[^>]*/>', open(to, encoding='utf-8').read()):
        d = re.search(r' d="([^"]*)"', tag).group(1).replace(',-', '-').replace(' ', '')
        fill = re.search(r'fill="([^"]*)"', tag).group(1)
        tr = re.search(r'translate\(([-\d.]+),\s*([-\d.]+)\)', tag)
        t = f' transform="translate({int(float(tr.group(1)))} {int(float(tr.group(2)))})"' if tr and (float(tr.group(1)) or float(tr.group(2))) else ''
        body += f'<path d="{d}" fill="{fill}"{t}/>'
    return {'w': width, 'h': h, 'body': body}


def trace(src, tier, limit=None):
    """First ladder step whose body fits the limit; the smallest step if none does (callers check the size)."""
    limit = limit or LIMITS[tier]
    for step in LADDER:
        e = trace_once(src, *step)
        if len(e['body']) <= limit:
            break
    return e


def cmd_trace():
    lines, over = [], []
    for name, tier, _ in LIST:
        if name not in PICKS:
            continue
        src = os.path.join(PIC_DIR, f'{name}-{PICKS[name]}.png')
        e = trace_once(src, *STEP[name]) if name in STEP else trace(src, tier, BUDGET.get(name))
        n = len(e['body'])
        print(f"{name} {e['w']}x{e['h']} {n} " + (f'<={LIMITS[tier]}' if n <= LIMITS[tier] else f'OVER LIMIT {LIMITS[tier]}') + (f' budget {BUDGET[name]}' + (' OVER BUDGET' if n > BUDGET[name] else '') if name in BUDGET else ''))
        if n > LIMITS[tier]:
            over.append(name)
        lines.append(f"  {name}: {{ w: {e['w']}, h: {e['h']}, body: '{e['body']}' }},")
    with open(OUT_TS, 'w', encoding='utf-8', newline='\n') as f:
        f.write(HEADER + 'export const SPRITES: Readonly<Record<string, { w: number; h: number; body: string }>> = {\n' + '\n'.join(lines) + '\n}\n')
    if over:
        sys.exit('OVER LIMIT: ' + ', '.join(over))  # the file is written; the run still fails visibly


def flow(method, args):
    token = open(os.path.join(os.path.expanduser('~'), '.flow-mcp', 'token'), encoding='utf-8').read().strip()
    req = urllib.request.Request(f'{FLOW}/api/{method}', json.dumps(args).encode(), {'content-type': 'application/json', 'x-flow-token': token})
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req, timeout=120) as r:
        return json.load(r)


def cmd_generate(names):
    todo = [e for e in LIST if e[0] in names or (names == ['all'] and e[0] not in PICKS)]
    if not todo:
        sys.exit('nothing to generate')
    diver = os.path.join(PIC_DIR, 'diver-v1.png')
    scenes = []
    for name, _, subject in todo:
        s = {'prompt': subject + ' ' + STYLE, 'type': 'image', 'aspect_ratio': '16:9', 'variants': 2, 'max_credits': 0}
        if name != 'diver':
            s['reference_images'] = [diver]  # keeps the sprites in one art style
        scenes.append(s)
    jobs = flow('generate', {'project': 'deep-sea-sprites', 'scenes': scenes})['jobs']
    ids = [j['id'] for j in jobs]
    while True:
        res = flow('wait', {'job_ids': ids, 'timeout_seconds': 90})
        if res['finished']:
            break
    for (name, _, _), job in zip(todo, res['jobs']):
        if job['status'] != 'done':
            print(name, 'failed:', job.get('error'))
            continue
        for f in job['files']:
            m = re.match(r'scene-\d+-(v\d+)\.png$', os.path.basename(f))
            if m:
                # Never overwrite a picture: number new ones after the highest existing variant.
                top = max([int(x) for g in os.listdir(PIC_DIR) for x in re.findall(rf'^{name}-v(\d+)\.png$', g)] + [0])
                dst = os.path.join(PIC_DIR, f'{name}-v{top + 1}.png')
                os.replace(f, dst)
                print(name, '->', dst)


def cmd_selftest():
    d = tempfile.mkdtemp()
    a, b = os.path.join(d, 'a.png'), os.path.join(d, 'b.png')
    im = Image.new('RGB', (1376, 768), (208, 208, 208))
    ImageDraw.Draw(im).ellipse((400, 250, 900, 500), fill=(240, 130, 20))
    im.save(a)
    ImageDraw.Draw(im).ellipse((1250, 650, 1300, 700), fill=(0, 0, 0))  # the mark must be ignored
    im.save(b)
    ea, eb = trace(a, 'small'), trace(b, 'small')
    assert ea['body'] and ea['w'] <= 280 and len(ea['body']) <= LIMITS['small'], ea
    assert ea['h'] == eb['h'], (ea['h'], eb['h'])
    assert len(trace(a, 'small', limit=10)['body']) > 10  # an unreachable limit gives a result the caller can flag as over
    print('ok')


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'generate' and len(sys.argv) > 2:
        cmd_generate(sys.argv[2:])
    elif cmd == 'trace':
        cmd_trace()
    elif cmd == 'selftest':
        cmd_selftest()
    else:
        sys.exit('usage: build_sprites.py generate <names...|all> | trace | selftest')

# Starship interior props (Starship.js): swivel chair, cargo crate, potted plant.
# Run: blender -b --factory-startup --python tools/blender/starship.py -- <out.glb> [preview.png]
# Local metres, origin on the floor. Chair: the sitter faces -z (back toward +z).
# Crate: a unit box [-0.5, 0.5] x [0, 1] x [-0.5, 0.5], scaled to the hitbox by the game; its lit
# stripe is on the -z face. Plant: leaves only, 1 m high, standing on y = 0 (the pot's soil).
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mk
from mk import Part, box, cyl, lathe, prism, torus, sphere, tube_path, cut, loft, octa, rings_loft

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(__file__), '../../assets/models/starship.glb')
PREV = argv[1] if len(argv) > 1 else None
mk.reset()


def chair():
    R = mk.root('ship_chair')
    st = Part('ch_seat', 'seat', R)
    box(st, (0, 0.5, -0.02), (0.5, 0.09, 0.48))
    loft(st, [(0.17, octa(0.24, 0.6, 1.08, 0.06, 0.1)), (0.21, octa(0.25, 0.58, 1.1, 0.06, 0.12)), (0.26, octa(0.24, 0.62, 1.06, 0.06, 0.1))])
    st.done(bevel=0.025, seg=2, angle=30)
    fr = Part('ch_frame', 'frame', R)
    box(fr, (0, 0.445, 0), (0.42, 0.04, 0.4))
    for s in (-1, 1):
        tube_path(fr, [(s * 0.27, 0.46, 0.1), (s * 0.28, 0.66, 0.08), (s * 0.28, 0.67, -0.16)], 0.022, seg=6)
        box(fr, (s * 0.28, 0.68, -0.06), (0.05, 0.03, 0.26))
    prism(fr, [(0.12, 0.47), (0.2, 0.47), (0.27, 0.66), (0.22, 0.66)], -0.06, 0.06)
    fr.done(bevel=0.01, seg=1)
    bs = Part('ch_base', 'base', R)
    cyl(bs, (0, 0.06, 0), (0, 0.44, 0), 0.035, seg=8)
    cyl(bs, (0, 0.06, 0), (0, 0.24, 0), 0.05, seg=8)
    for k in range(5):
        a = k * 2 * math.pi / 5
        tube_path(bs, [(0, 0.08, 0), (math.cos(a) * 0.26, 0.05, math.sin(a) * 0.26)], 0.022, seg=5)
        sphere(bs, (math.cos(a) * 0.27, 0.03, math.sin(a) * 0.27), 0.03, seg=6, rings=4)
    bs.done(bevel=0.0, smooth=50)
    return R


def crate():
    R = mk.root('ship_crate')
    b = Part('cr_body', 'body', R)
    box(b, (0, 0.5, 0), (0.97, 0.97, 0.97))
    ob = b.done(bevel=0.02, seg=2)
    cs = []
    for s in (-1, 1):   # recessed panels on four sides and the lid
        p = Part('cut', 'dark'); box(p, (0, 0.5, s * 0.5), (0.66, 0.62, 0.04)); cs.append(p.done(weighted=False))
        p = Part('cut', 'dark'); box(p, (s * 0.5, 0.5, 0), (0.04, 0.62, 0.66)); cs.append(p.done(weighted=False))
    p = Part('cut', 'dark'); box(p, (0, 0.99, 0), (0.66, 0.04, 0.66)); cs.append(p.done(weighted=False))
    cut(ob, *cs)
    c = Part('cr_corners', 'corner', R)
    for sx in (-1, 1):
        for sz in (-1, 1):
            for y in (0.0, 1.0):
                box(c, (sx * 0.45, abs(y - 0.06), sz * 0.45), (0.1, 0.12, 0.1))
            box(c, (sx * 0.475, 0.5, sz * 0.475), (0.05, 1.0, 0.05))
    c.done(bevel=0.012, seg=2)
    h = Part('cr_handles', 'corner', R)
    for s in (-1, 1):
        tube_path(h, [(s * 0.49, 0.62, -0.16), (s * 0.53, 0.62, -0.12), (s * 0.53, 0.62, 0.12), (s * 0.49, 0.62, 0.16)], 0.016, seg=6)
    h.done(bevel=0.0)
    g = Part('cr_glow', 'glow', R)
    box(g, (0, 0.5, -0.5), (0.6, 0.05, 0.012))
    box(g, (0.24, 0.8, -0.485), (0.08, 0.05, 0.012))
    g.done(bevel=0.0)
    l = Part('cr_label', 'label', R)
    box(l, (-0.18, 0.8, -0.486), (0.24, 0.1, 0.01))
    l.done(bevel=0.0)
    return R


def plant():
    rnd = random.Random(7)
    R = mk.root('ship_plant')
    parts = [Part('pl_leafA', 'leaf', R), Part('pl_leafB', 'leafDark', R)]
    for k in range(16):
        a = k * 2.4 + rnd.uniform(-0.3, 0.3)
        tilt = rnd.uniform(0.15, 0.55)
        L = rnd.uniform(0.6, 1.0)
        w = rnd.uniform(0.05, 0.08)
        d = (math.cos(a), math.sin(a))
        secs = []
        N = 7
        for i in range(N + 1):
            t = i / N
            bend = tilt * t + 0.9 * t * t * tilt
            cx = d[0] * L * math.sin(bend) * 0.9 * t + d[0] * 0.03
            cz = d[1] * L * math.sin(bend) * 0.9 * t + d[1] * 0.03
            cy = L * t * math.cos(bend * 0.8)
            ww = w * math.sin(math.pi * (0.15 + 0.85 * t)) ** 0.7 + 0.004
            px, pz = -d[1] * ww, d[0] * ww
            secs.append([(cx - px, cy, cz - pz), (cx, cy + 0.006, cz), (cx + px, cy, cz + pz), (cx, cy - 0.006, cz)])
        rings_loft(parts[k % 2], secs)
    for p in parts:
        p.done(bevel=0.0, smooth=70, weighted=False)
    return R


roots = [chair(), crate(), plant()]
mk.finish_and_export(os.path.abspath(OUT), roots)
if PREV:
    mk.render_preview(PREV, roots, [(35, 25)], size=(500, 450))
print('EXPORTED', OUT)

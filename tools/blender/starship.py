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


# Command chair (local, facing +z: toward the window; back toward -z). Starship.js hitboxes:
# pedestal disc r 0.34 to 0.45, seat x +-0.43 y 0.45..0.61 z -0.37..0.41, back x +-0.45
# y 0.57..1.49 z -0.44..-0.30, headrest x +-0.25 y 1.49..1.68 z -0.45..-0.29 (all times the scale).
def captain():
    # TNG command chair: compact pedestal, dark upholstered seat, curved armrest consoles with
    # small lit buttons, a low headrest and walnut caps. Starship.js scales this 0.84.
    R = mk.root('ship_captain')
    bs = Part('cc_base', 'base', R)
    lathe(bs, [(0.0, 0.0), (0.5, 0.0), (0.5, 0.03), (0.43, 0.05), (0.38, 0.1),
               (0.33, 0.19), (0.3, 0.38), (0.28, 0.45), (0.0, 0.45)], (0, 0, 0), (0, 1, 0), seg=48)
    torus(bs, (0, 0.4, 0), 0.295, 0.026, axis=(0, 1, 0), seg=40, rseg=6)
    for k in range(5):   # low feet under the pedestal rim
        a = k * 2 * math.pi / 5 + 0.3
        box(bs, (math.cos(a) * 0.4, 0.022, math.sin(a) * 0.4), (0.15, 0.045, 0.09), rot=(0, -a, 0))
    bs.done(bevel=0.0, smooth=40)
    fr = Part('cc_frame', 'frame', R)
    box(fr, (0, 0.465, 0.02), (0.78, 0.05, 0.7))                                   # seat pan
    box(fr, (0, 0.95, -0.37), (0.8, 0.78, 0.085))                                  # back shell
    box(fr, (0, 1.33, -0.345), (0.76, 0.1, 0.18))                                  # shoulder rail
    for s in (-1, 1):
        box(fr, (s * 0.41, 0.96, -0.33), (0.06, 0.72, 0.2))                        # back wings
        box(fr, (s * 0.46, 0.62, -0.2), (0.06, 0.3, 0.07))                         # armrest posts
        tube_path(fr, [(s * 0.45, 0.82, -0.3), (s * 0.51, 0.84, -0.12),
                       (s * 0.51, 0.84, 0.14), (s * 0.49, 0.83, 0.3)], 0.03, seg=8)
        box(fr, (s * 0.48, 0.855, 0.01), (0.15, 0.045, 0.48))                      # armrest pad
    fr.done(bevel=0.016, seg=2)
    st = Part('cc_seat', 'seat', R)
    box(st, (0, 0.55, 0.02), (0.62, 0.12, 0.6))
    for s in (-1, 1):
        box(st, (s * 0.33, 0.58, 0.02), (0.1, 0.16, 0.62))                         # seat bolsters
    ob = st.done(bevel=0.04, seg=3)
    cut(ob, *[cbox((x, 0.61, 0.02), (0.012, 0.028, 0.62)) for x in (-0.11, 0.11)])
    pd = Part('cc_pads', 'seat', R)
    for y, h in ((0.68, 0.22), (0.92, 0.22), (1.16, 0.22)):
        box(pd, (0, y, -0.31), (0.7, h, 0.065))
        for s in (-1, 1):
            box(pd, (s * 0.31, y, -0.295), (0.09, h, 0.11))                        # side rolls
    box(pd, (0, 1.45, -0.34), (0.46, 0.18, 0.15))                                  # headrest
    for s in (-1, 1):
        box(pd, (s * 0.25, 1.45, -0.34), (0.07, 0.15, 0.12))                       # headrest ears
    pd.done(bevel=0.022, seg=2)
    tr = Part('cc_trim', 'trim', R)
    for s in (-1, 1):
        box(tr, (s * 0.48, 0.881, 0.01), (0.12, 0.01, 0.26))                       # arm console glass
        for k in range(3):
            box(tr, (s * 0.48, 0.889, -0.07 + k * 0.085), (0.065 - k * 0.011, 0.005, 0.022))
        box(tr, (s * 0.5, 0.84, 0.31), (0.045, 0.018, 0.028))
    box(tr, (0, 1.37, -0.415), (0.56, 0.022, 0.012))                               # status strip
    box(tr, (0, 1.53, -0.425), (0.24, 0.016, 0.01))
    tr.done(bevel=0.0)
    dk = Part('cc_dark', 'dark', R)
    for s in (-1, 1):
        box(dk, (s * 0.48, 0.885, 0.01), (0.1, 0.007, 0.22))
    dk.done(bevel=0.0)
    wd = Part('cc_wood', 'wood', R)
    for s in (-1, 1):
        box(wd, (s * 0.5, 0.85, 0.3), (0.06, 0.025, 0.07))                         # armrest end caps
    box(wd, (0, 1.345, -0.405), (0.62, 0.04, 0.075))                               # walnut back rail
    torus(wd, (0, 0.065, 0), 0.49, 0.014, axis=(0, 1, 0), seg=48, rseg=5)          # pedestal ring
    wd.done(bevel=0.008, seg=1)
    return R


def cbox(c, s):
    p = Part('cut', 'dark'); box(p, c, s); return p.done(weighted=False)


# Reactor core housing (origin at the core's foot). Starship.js: disc r 2.0 to 6.5, base disc
# r 2.45 to 0.55. The glass column (r 1.95) and the energy inside stay in the game.
def core():
    R = mk.root('ship_core')
    b = Part('co_base', 'base', R)
    lathe(b, [(0.0, 0.0), (2.5, 0.0), (2.5, 0.08), (2.42, 0.12), (2.38, 0.42), (2.3, 0.5), (2.3, 0.55), (1.9, 0.55), (1.9, 0.6), (0.0, 0.6)], (0, 0, 0), (0, 1, 0), seg=64)
    lathe(b, [(0.0, 6.0), (1.9, 6.0), (1.9, 6.04), (2.1, 6.04), (2.3, 6.2), (2.3, 6.42), (2.15, 6.5), (0.0, 6.5)], (0, 0, 0), (0, 1, 0), seg=64)
    b.done(bevel=0.0, smooth=35)
    v = Part('co_vents', 'dark', R)
    for k in range(16):
        a = k * 2 * math.pi / 16
        box(v, (math.cos(a) * 2.39, 0.27, math.sin(a) * 2.39), (0.04, 0.22, 0.36), rot=(0, -a, 0))
    v.done(bevel=0.0)
    m = Part('co_frame', 'frame', R)
    for y in (0.62, 1.6, 3.3, 5.0, 5.98):
        torus(m, (0, y, 0), 1.97, 0.07 if y not in (0.62, 5.98) else 0.05, axis=(0, 1, 0), seg=64, rseg=8)
    for k in range(6):
        a = k * math.pi / 3
        box(m, (math.cos(a) * 1.97, 3.3, math.sin(a) * 1.97), (0.12, 5.4, 0.12), rot=(0, -a, 0))
        for y in (0.9, 2.45, 4.15, 5.6):   # clamps on the ribs
            box(m, (math.cos(a) * 1.99, y, math.sin(a) * 1.99), (0.1, 0.16, 0.2), rot=(0, -a, 0))
    m.done(bevel=0.01, seg=1)
    pp = Part('co_pipes', 'pipe', R)
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        c, sn = math.cos(a), math.sin(a)
        tube_path(pp, [(c * 2.2, 0.55, sn * 2.2), (c * 2.2, 0.75, sn * 2.2), (c * 2.02, 0.95, sn * 2.02), (c * 2.02, 1.35, sn * 2.02)], 0.07, seg=10)
        cyl(pp, (c * 2.02, 1.3, sn * 2.02), (c * 2.02, 1.42, sn * 2.02), 0.1, seg=12)
    pp.done(bevel=0.0, smooth=40)
    # TNG reactor trim: black base panels, amber hazard bands, blue status strips.
    dk = Part('co_panels', 'dark', R)
    for k in range(8):
        a = k * math.pi / 4 + math.pi / 8
        box(dk, (math.cos(a) * 2.44, 0.33, math.sin(a) * 2.44), (0.34, 0.32, 0.05), rot=(0, -a, 0))
    dk.done(bevel=0.0)
    gl = Part('co_glow', 'glow', R)
    torus(gl, (0, 0.5, 0), 2.44, 0.035, axis=(0, 1, 0), seg=64, rseg=6)
    for k in range(4):
        a = k * math.pi / 2
        box(gl, (math.cos(a) * 2.015, 3.3, math.sin(a) * 2.015), (0.06, 1.55, 0.035), rot=(0, -a, 0))
    gl.done(bevel=0.0)
    gt = Part('co_trim', 'trim', R)
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        box(gt, (math.cos(a) * 2.02, 3.3, math.sin(a) * 2.02), (0.035, 2.6, 0.025), rot=(0, -a, 0))
    torus(gt, (0, 0.66, 0), 2.38, 0.02, axis=(0, 1, 0), seg=64, rseg=5)
    torus(gt, (0, 5.96, 0), 2.05, 0.02, axis=(0, 1, 0), seg=64, rseg=5)
    torus(gt, (0, 6.06, 0), 1.94, 0.025, axis=(0, 1, 0), seg=64, rseg=5)
    gt.done(bevel=0.0)
    # A lit rim under the cap keeps the reactor head from reading as a black ceiling disc.
    gl2 = Part('co_capglow', 'glow', R)
    torus(gl2, (0, 6.08, 0), 2.16, 0.055, axis=(0, 1, 0), seg=64, rseg=6)
    gl2.done(bevel=0.0)
    return R


# Holo table: pedestal flaring to the top (Starship.js disc r 0.75 to 1.0; the top glows in the game).
def holotable():
    R = mk.root('ship_holotable')
    b = Part('ht_body', 'base', R)
    lathe(b, [(0.0, 0.0), (0.6, 0.0), (0.6, 0.05), (0.5, 0.08), (0.42, 0.3), (0.5, 0.7), (0.74, 0.92), (0.8, 0.95), (0.8, 1.0), (0.0, 1.0)], (0, 0, 0), (0, 1, 0), seg=48)
    b.done(bevel=0.0, smooth=35)
    f = Part('ht_frame', 'frame', R)
    torus(f, (0, 0.97, 0), 0.78, 0.03, axis=(0, 1, 0), seg=48, rseg=6)
    for k in range(8):
        a = k * math.pi / 4
        tube_path(f, [(math.cos(a) * 0.5, 0.08, math.sin(a) * 0.5), (math.cos(a) * 0.43, 0.3, math.sin(a) * 0.43), (math.cos(a) * 0.51, 0.7, math.sin(a) * 0.51), (math.cos(a) * 0.75, 0.92, math.sin(a) * 0.75)], 0.018, seg=5)
    f.done(bevel=0.0, smooth=40)
    g = Part('ht_glow', 'glow', R)
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        box(g, (math.cos(a) * 0.455, 0.5, math.sin(a) * 0.455), (0.012, 0.25, 0.08), rot=(0, -a, 0))
    g.done(bevel=0.0)
    return R


# Telescope on a tripod (origin at its foot, aimed toward +x and up). Starship.js: post x/z +-0.07
# to 1.15, the tube box x 20.75..21.55 (local -0.25..0.55), y 1.18..1.42, z +-0.12.
def telescope():
    R = mk.root('ship_telescope')
    m = Part('ts_metal', 'base', R)
    for k in range(3):
        a = k * 2 * math.pi / 3 + 0.5
        tube_path(m, [(0, 0.9, 0), (math.cos(a) * 0.32, 0.0, math.sin(a) * 0.32)], 0.025, seg=6)
        sphere(m, (math.cos(a) * 0.32, 0.015, math.sin(a) * 0.32), 0.03, seg=8, rings=5)
    cyl(m, (0, 0.85, 0), (0, 1.15, 0), 0.06, seg=12)
    box(m, (0, 1.17, 0), (0.12, 0.06, 0.16))
    m.done(bevel=0.0, smooth=40)
    t = Part('ts_tube', 'tube', R)
    d = (math.cos(0.35), math.sin(0.35))
    a, b = (-0.25 * d[0], 1.3 - 0.25 * d[1], 0), (0.5 * d[0], 1.3 + 0.5 * d[1], 0)
    lathe(t, [(0.0, 0.0), (0.08, 0.0), (0.09, 0.05), (0.1, 0.6), (0.12, 0.62), (0.12, 0.8), (0.0, 0.8)], a, (a[0] + d[0], a[1] + d[1], 0), seg=24)
    t.done(bevel=0.0, smooth=40)
    r = Part('ts_rings', 'frame', R)
    for u in (0.2, 0.55):
        torus(r, (a[0] + d[0] * u, a[1] + d[1] * u, 0), 0.105, 0.012, axis=(d[0], d[1], 0), seg=24, rseg=4)
    cyl(r, (a[0] - d[0] * 0.05, a[1] - d[1] * 0.05, 0), (a[0] + d[0] * 0.02, a[1] + d[1] * 0.02, 0), 0.03, seg=10)
    r.done(bevel=0.0, smooth=40)
    gl = Part('ts_lens', 'lens', R)
    cyl(gl, (a[0] + d[0] * 0.79, a[1] + d[1] * 0.79, 0), (a[0] + d[0] * 0.8, a[1] + d[1] * 0.8, 0), 0.1, seg=20)
    gl.done(bevel=0.0)
    return R


# Console body: a unit box [-0.5, 0.5] x [0, 1] x [-0.5, 0.5] scaled by the game to the hitbox,
# front toward -z. The top 0.12 m is left to the game's slanted screen: the body stops at 0.88.
def console():
    # TNG helm/navigation console: dark pedestal, cream trim, amber and blue key rows.
    R = mk.root('ship_console')
    b = Part('cn_body', 'body', R)
    box(b, (0, 0.44, 0.0), (0.98, 0.72, 0.98))
    box(b, (0, 0.055, 0.02), (0.92, 0.11, 0.94))                                   # plinth
    box(b, (0, 0.84, 0.0), (1.0, 0.08, 1.0))                                       # upper shelf
    ob = b.done(bevel=0.012, seg=2)
    cut(ob, *[cbox((x, 0.44, -0.5), (0.014, 0.52, 0.02)) for x in (-0.26, 0.26)])
    tr = Part('cn_trim', 'frame', R)
    box(tr, (0, 0.895, 0), (1.0, 0.035, 1.0))
    for sx in (-1, 1):
        box(tr, (sx * 0.5, 0.47, 0), (0.02, 0.75, 1.0))
        box(tr, (sx * 0.46, 0.12, -0.49), (0.12, 0.13, 0.03))
    box(tr, (0, 0.12, 0.5), (0.7, 0.16, 0.02))
    tr.done(bevel=0.005, seg=1)
    dk = Part('cn_dark', 'dark', R)
    box(dk, (0, 0.2, -0.492), (0.84, 0.18, 0.025))                                 # angled front inset
    box(dk, (0, 0.72, -0.492), (0.88, 0.1, 0.02))
    for k in range(6):
        box(dk, (-0.3 + k * 0.12, 0.55, -0.496), (0.085, 0.055, 0.014))
    dk.done(bevel=0.0)
    gl = Part('cn_glow', 'glow', R)
    box(gl, (0, 0.62, -0.498), (0.78, 0.016, 0.01))
    for k in range(4):
        box(gl, (0.32 - k * 0.07, 0.44, -0.498), (0.035, 0.025, 0.008))
    for k in range(3):
        box(gl, (-0.3 + k * 0.3, 0.79, -0.492), (0.13, 0.012, 0.01))
    box(gl, (0, 0.115, -0.505), (0.55, 0.012, 0.008))
    gl.done(bevel=0.0)
    return R


# TNG door surround: opening 2.2 x 2.9, origin at the floor centre of the wall. Starship.js scales
# x by (door width / 2.2); the jambs span both faces of a 0.4 m wall. Also gets LCARS strips in game.
def doorframe():
    R = mk.root('ship_doorframe')
    fr = Part('df_frame', 'frame', R)
    for s in (-1, 1):
        box(fr, (s * 1.19, 1.53, 0), (0.18, 3.06, 0.46))                           # jambs
        box(fr, (s * 1.06, 1.46, 0), (0.06, 2.86, 0.5))                            # inner liner
        box(fr, (s * 1.2, 0.045, 0), (0.3, 0.09, 0.55))                            # foot plates
    box(fr, (0, 2.98, 0), (2.56, 0.16, 0.46))                                      # header
    box(fr, (0, 3.09, 0), (2.72, 0.07, 0.5))                                       # crown
    box(fr, (0, 0.035, 0), (2.36, 0.07, 0.52))                                     # threshold
    fr.done(bevel=0.012, seg=2)
    dk = Part('df_dark', 'dark', R)
    for s in (-1, 1):
        box(dk, (s * 1.1, 1.45, 0), (0.09, 2.78, 0.52))                            # recessed channel
    box(dk, (0, 2.9, 0), (2.22, 0.07, 0.52))
    box(dk, (0, 2.99, 0.24), (1.3, 0.05, 0.012))                                   # status panel, front
    box(dk, (0, 2.99, -0.24), (1.3, 0.05, 0.012))
    dk.done(bevel=0.0)
    gl = Part('df_glow', 'glow', R)
    for s in (-1, 1):
        for z in (-0.233, 0.233):
            box(gl, (s * 1.075, 1.46, z), (0.022, 2.62, 0.012))                    # LCARS edge strips
        box(gl, (s * 1.16, 2.5, 0.235), (0.09, 0.05, 0.008))
    for z in (-0.233, 0.233):
        box(gl, (0, 2.875, z), (2.12, 0.022, 0.012))                               # header light bar
    box(gl, (0, 3.065, 0.235), (0.7, 0.03, 0.02))                                  # amber lintel lamp
    box(gl, (0, 3.065, -0.235), (0.7, 0.03, 0.02))
    gl.done(bevel=0.0)
    return R


roots = [chair(), crate(), plant(), captain(), core(), holotable(), telescope(), console(), doorframe()]
mk.finish_and_export(os.path.abspath(OUT), roots)
if PREV:
    mk.render_preview(PREV, roots, [(35, 25)], size=(500, 450))
print('EXPORTED', OUT)

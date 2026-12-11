# Forest camp (Forest.js): pines, the picnic tables, camp chairs, log benches, the campfire, the canoe
# on its trestles, the pickup, the camper with its awning, the outhouse, the notice board and the
# fallen tree.
# Run: blender -b --factory-startup --python tools/blender/forest.py -- <out.glb>
# Models named *_w are in Forest.js coordinates (north half, the kit mirrors them); the rest are
# local (origin on the ground). Visible surfaces keep to the hitboxes Forest.js sets: paint lands
# where you see something.
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import bmesh
from mathutils import Vector, Matrix
import mk
from mk import Part, box, cyl, lathe, torus, sphere, tube_path, prism, loft, octa
from nature import taper_tube, curve, blob, roots, ngon_lathe

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(__file__), '../../assets/models/forest.glb')
mk.reset()
ROOTS = []


def new_root(name):
    r = mk.root(name)
    ROOTS.append(r)
    return r


def done(*parts, bevel=0.0, smooth=40):
    for p in parts:
        if not p.bm.verts:
            p.bm.free()
            continue
        if bevel:
            p.done(bevel=bevel, seg=1, smooth=smooth)
        else:
            p.done(smooth=smooth)


# ------------------------------------------------------------------ pine (h 15, r 3: Forest.js scales it)
# the needles start at 0.27 h, so even the shortest field pine (h 11) keeps them above head height
def pine(name, seed, H=15.0, R=3.0):
    rt = new_root(name)
    rnd = random.Random(seed)
    bark = Part(name + '_bark', 'bark', rt)
    nd = Part(name + '_needles', 'needles', rt)
    tr = 0.14 + H * 0.018
    taper_tube(bark, [(0, -0.1, 0), (0, H * 0.25, 0), (0, H * 0.6, 0), (0, H * 0.92, 0)], [tr * 1.04, tr * 0.83, tr * 0.6, tr * 0.12], seg=12, rough=0.12, seed=seed)
    roots(bark, tr, n=5, seed=seed, height=0.55, reach=0.45, r=tr * 0.32, seg=6)
    y0, n = H * 0.27, 6
    for i in range(n):
        t = i / n
        rr = R * (1 - t * 0.8) * rnd.uniform(0.92, 1.06)
        hh = (H - y0) / n * 2.0
        base = y0 + (H - y0) * t
        # a ragged skirt of drooping branches: the cone's rim dips between the branch tips
        m = 20
        ph, br = rnd.uniform(0, 6), 7 + (n - i) // 2
        rings = []
        for j, (k, yy) in enumerate(((1.0, 0.0), (0.82, 0.12), (0.6, 0.32), (0.35, 0.6), (0.06, 0.95))):
            ring = []
            for q in range(m):
                a = 2 * math.pi * q / m
                tip = 0.5 + 0.5 * math.cos(a * br + ph)
                jag = 1 + (0.2 * tip - 0.08 if j == 0 else 0.05 * math.sin(a * 5 + ph + j))
                droop = (0.22 * (1 - tip) + 0.05) * rr * 0.35 if j == 0 else 0
                ring.append((math.cos(a) * rr * k * jag, base + yy * hh - droop, math.sin(a) * rr * k * jag))
            rings.append(ring)
        mk.rings_loft(nd, rings, caps=True)
        # branch tips sticking out of the skirt
        for q in range(br):
            a = 2 * math.pi * q / br - ph / br + rnd.uniform(-0.15, 0.15)
            d = Vector((math.cos(a), 0, math.sin(a)))
            c = d * rr * 0.92 + Vector((0, base + hh * 0.05, 0))
            blob(nd, tuple(c), rr * 0.16, seed=seed * 40 + i * 13 + q, sub=0, scale=(1.4 if abs(d.x) > 0.6 else 0.8, 0.35, 1.4 if abs(d.z) > 0.6 else 0.8), amp=0.3)
    cyl(nd, (0, H * 0.94, 0), (0, H * 1.02, 0), 0.06, 0.01, seg=6)
    bark.done()
    nd.done(weighted=False, smooth=70)


pine('forest_pine_a', 3)
pine('forest_pine_b', 8)


# ------------------------------------------------------------------ picnic table (local, 2.4 x 2.0)
# top 0.72..0.78 (0.8 deep), benches 0.42..0.46 at z +-0.7, A-frame legs at x +-0.9
def leg_line(y):
    """z of the A-frame leg centre at height y (foot 0.55 out, meets the top at 0.12)."""
    return 0.55 - 0.43 * y / 0.72


def picnic_table():
    rt = new_root('forest_table')
    w = Part('table_wood', 'wood', rt)
    d = Part('table_dark', 'dark', rt)
    mt = Part('table_metal', 'metal', rt)
    for k in range(5):                         # top planks with small gaps
        z = -0.32 + k * 0.16
        box(w, (0, 0.75, z), (2.4, 0.06, 0.15))
    for s in (-1, 1):                          # bench planks (two each)
        for k in (-1, 1):
            box(w, (0, 0.44, s * 0.7 + k * 0.065), (2.4, 0.04, 0.12))
    for x in (-0.9, 0.9):
        for s in (-1, 1):
            a = (0, 0.72, s * 0.12)
            b = (0, 0.0, s * 0.55)
            v = Vector(b) - Vector(a)
            rot = (-s * math.atan2(abs(v.z), abs(v.y)), 0, 0)
            box(d, (x, 0.36, s * leg_line(0.36)), (0.09, 0.79, 0.12), rot=rot)
        box(d, (x, 0.4, 0), (0.09, 0.05, 1.68))        # bench support
        box(d, (x, 0.69, 0), (0.09, 0.05, 0.78))       # top cleat
        for s in (-1, 1):                              # bolts
            cyl(mt, (x - 0.05, 0.4, s * 0.62), (x + 0.05, 0.4, s * 0.62), 0.018, seg=6)
    for s in (-1, 1):                          # diagonal braces from the support to the top
        tube_path(d, [(s * 0.9, 0.42, 0), (s * 0.3, 0.68, 0)], 0.03, seg=6)
    done(w, d, bevel=0.01)
    done(mt)


picnic_table()


# ------------------------------------------------------------------ folding camp chair (local, faces -z)
# seat 0.40..0.46 (0.5 x 0.44), back 0.46..0.92 at z 0.17..0.25
def camp_chair():
    rt = new_root('forest_chair')
    f = Part('chair_fabric', 'fabric', rt)
    m = Part('chair_frame', 'frame', rt)
    cup = Part('chair_cup', 'cup', rt)
    # sagging seat, back panel
    rings = []
    for k in range(6):
        z = -0.22 + 0.44 * k / 5
        sag = 0.03 * math.sin(math.pi * k / 5)
        rings.append([(-0.25, 0.46, z), (0.25, 0.46, z), (0.25, 0.43 - sag, z), (-0.25, 0.43 - sag, z)])
    mk.rings_loft(f, rings, caps=True)
    box(f, (0, 0.69, 0.21), (0.5, 0.46, 0.03), rot=(-0.08, 0, 0))
    box(f, (0, 0.62, 0.225), (0.42, 0.18, 0.025), rot=(-0.08, 0, 0))   # back pocket
    # frame: X legs on both sides and front/back, armrests, back uprights
    for x in (-0.26, 0.26):
        tube_path(m, [(x, 0.0, -0.22), (x, 0.44, 0.2)], 0.012, seg=6)
        tube_path(m, [(x, 0.0, 0.22), (x, 0.44, -0.2)], 0.012, seg=6)
        tube_path(m, [(x, 0.44, 0.22), (x, 0.93, 0.25)], 0.012, seg=6)
        tube_path(m, [(x, 0.44, -0.2), (x, 0.62, -0.2), (x, 0.64, 0.2)], 0.012, seg=6)
        box(f, (x * 1.06, 0.635, 0.0), (0.07, 0.025, 0.38))              # armrest pad
        for z in (-0.22, 0.22):
            sphere(m, (x, 0.012, z), 0.02, seg=6, rings=4, scale=(1, 0.6, 1))
    for z in (-0.22, 0.22):
        tube_path(m, [(-0.26, 0.0, z), (0.26, 0.44, z)], 0.01, seg=5)
        tube_path(m, [(0.26, 0.0, z), (-0.26, 0.44, z)], 0.01, seg=5)
    # cup holder on the right armrest, with a mug in it
    lathe(f, [(0.001, 0), (0.05, 0), (0.05, 0.08), (0.045, 0.08), (0.045, 0.01), (0.001, 0.01)], (0.31, 0.56, -0.14), (0.31, 0.64, -0.14), seg=10)
    lathe(cup, [(0.001, 0.01), (0.035, 0.01), (0.038, 0.11), (0.033, 0.11), (0.033, 0.02), (0.001, 0.02)], (0.31, 0.57, -0.14), (0.31, 0.68, -0.14), seg=10)
    done(f, m, cup)


camp_chair()


# ------------------------------------------------------------------ log bench (local, 2 m along z, r 0.3)
def log_bench():
    rt = new_root('forest_logbench')
    b = Part('lb_bark', 'bark', rt)
    e = Part('lb_end', 'end', rt)
    ms = Part('lb_moss', 'moss', rt)
    pts = [(0, 0.27, -1.0), (0, 0.275, -0.5), (0, 0.27, 0.0), (0, 0.265, 0.5), (0, 0.27, 1.0)]
    taper_tube(b, pts, [0.31, 0.3, 0.31, 0.3, 0.3], seg=14, rough=0.06, seed=4, caps=False)
    for z, sg in ((-1.0, -1), (1.0, 1)):
        # sawn ends with growth rings (a slightly sunken face and a rim)
        lathe(e, [(0.001, 0.0), (0.12, 0.004), (0.2, 0.0), (0.27, 0.006), (0.3, 0.0)], (0, 0.27, z), (0, 0.27, z + sg * 0.02), seg=14)
    for z in (-0.55, 0.3):                    # flattened seat strip and knots
        blob(b, (0.29 * math.cos(2.2), 0.27 + 0.29 * math.sin(2.2), z), 0.06, seed=int(z * 10) + 20, sub=1, amp=0.3)
    blob(ms, (0.18, 0.5, -0.2), 0.16, seed=9, sub=2, scale=(0.8, 0.22, 2.2), amp=0.25)
    # a wedge under each end so it does not roll
    for z in (-0.8, 0.8):
        box(e, (0.3, 0.05, z), (0.14, 0.1, 0.12), rot=(0, 0, 0.3))
    done(b, e, ms)


log_bench()


# ------------------------------------------------------------------ campfire (local): stone ring r 0.84 h 0.2, teepee r 0.22 h 0.65
def campfire():
    rt = new_root('forest_campfire')
    st = Part('cf_stone', 'stone', rt)
    lg = Part('cf_log', 'log', rt)
    ch = Part('cf_char', 'char', rt)
    em = Part('cf_ember', 'ember', rt)
    ash = Part('cf_ash', 'ash', rt)
    rnd = random.Random(5)
    for i in range(14):
        a = 2 * math.pi * i / 14 + rnd.uniform(-0.05, 0.05)
        r = rnd.uniform(0.15, 0.2)
        blob(st, (math.cos(a) * 0.66, 0.0, math.sin(a) * 0.66), r, seed=i + 30, sub=2, scale=(1.1, 1.05, 1.0), amp=0.3, flat_bottom=0.0)
    lathe(ash, [(0.001, 0.03), (0.3, 0.025), (0.5, 0.0)], (0, 0, 0), (0, 1, 0), seg=16)
    # teepee: five half-burnt logs leaning together, charred at the bottom
    for i in range(5):
        a = i / 5 * 2 * math.pi + 0.3
        d = Vector((math.cos(a), 0, math.sin(a)))
        foot = d * 0.36 + Vector((0, 0.03, 0))
        top = d * 0.04 + Vector((0, 0.66, 0))
        mid = foot.lerp(top, 0.4)
        taper_tube(ch, [tuple(foot), tuple(mid)], [0.07, 0.062], seg=7, rough=0.15, seed=i)
        taper_tube(lg, [tuple(mid), tuple(top)], [0.062, 0.045], seg=7, rough=0.1, seed=i + 7)
    # glowing coals in the middle
    for i in range(9):
        a, r = rnd.uniform(0, 6.3), rnd.uniform(0, 0.25)
        blob(em, (math.cos(a) * r, 0.03, math.sin(a) * r), rnd.uniform(0.05, 0.08), seed=60 + i, sub=1, scale=(1, 0.6, 1), amp=0.35, flat_bottom=0.02)
    # a blackened pot on a little grate at the side
    for x in (-0.38, 0.38):
        cyl(ch, (x, 0.0, -0.36), (x, 0.28, -0.36), 0.012, seg=5)
    for k in range(5):
        cyl(ch, (-0.4, 0.28, -0.46 + k * 0.05), (0.4, 0.28, -0.46 + k * 0.05), 0.008, seg=4)
    done(st)
    done(lg, ch, smooth=60)
    done(em, ash)


campfire()


# ------------------------------------------------------------------ canoe on two trestles (local, centre at the canoe's middle)
A, B, D, Y0 = 2.05, 0.44, 0.36, 0.70      # half length, half beam, depth, rim height (it lies upside down)


def hull_b(u):
    return B * max(0.0, 1 - u * u) ** 0.4


def hull_d(u):
    return D * max(0.0, 1 - u ** 8) ** 0.5


def canoe():
    rt = new_root('forest_canoe')
    h = Part('cn_hull', 'hull', rt)
    cv = Part('cn_cover', 'cover', rt)
    tr = Part('cn_trim', 'trim', rt)
    wd = Part('cn_wood', 'wood', rt)
    st = Part('cn_stripe', 'stripe', rt)
    n, m = 28, 14
    rings, cover = [], []
    for i in range(n + 1):
        u = -1 + 2 * i / n
        u = math.copysign(abs(u) ** 0.8, u) * 0.995
        x, b, d = u * A, max(hull_b(u), 0.012), max(hull_d(u), 0.05)
        ring = []
        for j in range(m + 1):
            t = math.pi * j / m
            ring.append((x, Y0 + d * math.sin(t), b * math.cos(t)))
        rings.append(ring)
    tmp = bmesh.new()
    R = [[tmp.verts.new(v) for v in r] for r in rings]
    for a, bb in zip(R, R[1:]):
        for j in range(m):
            tmp.faces.new((a[j], bb[j], bb[j + 1], a[j + 1]))
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    mk._merge(h, tmp)
    # the canvas cover over the open side (it is stored upside down)
    tmp = bmesh.new()
    E1 = [tmp.verts.new((r[0][0], Y0 + 0.005, r[0][2] * 0.97)) for r in rings]
    E2 = [tmp.verts.new((r[-1][0], Y0 + 0.005, r[-1][2] * 0.97)) for r in rings]
    for k in range(n):
        tmp.faces.new((E1[k], E2[k], E2[k + 1], E1[k + 1]))
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    mk._merge(cv, tmp)
    # gunwales round the rim, the keel strip on top, a painted stripe near the rim
    for s in (0, -1):
        tube_path(tr, [(r[s][0], Y0 + 0.012, r[s][2] * 1.01) for r in rings[1:-1]], 0.022, seg=6)
        tube_path(st, [(r[s][0], Y0 + 0.11, r[s][2] * 0.995) for r in rings[3:-3]], 0.012, seg=4)
    tube_path(tr, [(r[m // 2][0], r[m // 2][1] + 0.01, 0) for r in rings[1:-1]], 0.018, seg=6)
    # trestles (sawhorses) at x -1.2 and 1.2: a top beam 0.62..0.70, splayed legs
    for x in (-1.2, 1.2):
        box(wd, (x, 0.66, 0), (0.1, 0.08, 1.0))
        for s in (-1, 1):
            box(wd, (x, 0.31, s * 0.43), (0.06, 0.66, 0.06), rot=(-s * 0.28, 0, 0))
            box(wd, (x - 0.06, 0.31, s * 0.43), (0.025, 0.08, 0.05))           # gusset
        box(wd, (x, 0.22, 0), (0.04, 0.05, 0.86))                               # brace
    # paddle on the ground beside it
    p = Part('cn_paddle', 'paddle', rt)
    box(p, (0.6, 0.03, 1.05), (1.1, 0.03, 0.04), rot=(0, 0.3, 0))
    blob(p, (-0.1, 0.03, 1.27), 0.2, seed=3, sub=2, scale=(1.3, 0.1, 0.6), amp=0.05)
    done(h, cv, st, smooth=80)
    done(tr, wd, p)


canoe()


# ------------------------------------------------------------------ pickup truck (world): x -18.1..-15.9, nose at z 9.9
X0, X1 = -18.1, -15.9
XM = (X0 + X1) / 2


def truck():
    rt = new_root('forest_truck_w')
    body = Part('tk_body', 'body', rt)
    dk = Part('tk_dark', 'dark', rt)
    ch = Part('tk_chrome', 'chrome', rt)
    gl = Part('tk_glass', 'glass', rt)
    rb = Part('tk_rubber', 'rubber', rt)
    hl = Part('tk_head', 'headlight', rt)
    tl = Part('tk_tail', 'taillight', rt)
    hw = 1.1
    # front section: hood (sloping a little to the nose), fenders, the cab, the bed: one shell lofted along z
    def sec(w, y0, y1, cb, ct):
        return [(XM + x, y) for x, y in octa(w, y0, y1, cb, ct)]
    loft(body, [(9.92, sec(hw - 0.04, 0.4, 0.98, 0.05, 0.12)), (10.1, sec(hw, 0.38, 1.03, 0.05, 0.12)),
                (11.0, sec(hw, 0.38, 1.07, 0.05, 0.1)), (11.95, sec(hw, 0.38, 1.09, 0.05, 0.08))], axis='z')
    # cab: lower doors, then the greenhouse with pillars and glass, a roof
    loft(body, [(11.92, sec(hw - 0.03, 0.4, 1.2, 0.05, 0.03)), (13.72, sec(hw - 0.03, 0.4, 1.2, 0.05, 0.03))], axis='z')
    loft(gl, [(12.0, sec(hw - 0.1, 1.18, 1.86, 0.0, 0.12)), (13.6, sec(hw - 0.1, 1.18, 1.86, 0.0, 0.12))], axis='z')
    loft(body, [(12.06, sec(hw - 0.09, 1.86, 1.95, 0.0, 0.05)), (13.56, sec(hw - 0.09, 1.86, 1.95, 0.0, 0.05))], axis='z')
    for z in (12.06, 12.85, 13.52):            # A, B, C pillars
        for s in (-1, 1):
            box(body, (XM + s * (hw - 0.12), 1.53, z), (0.08, 0.72, 0.1))
    for z in (12.03, 13.56):                   # windscreen and rear frames
        box(body, (XM, 1.2, z), (2 * hw - 0.18, 0.05, 0.1))
        box(body, (XM, 1.88, z), (2 * hw - 0.18, 0.06, 0.1))
    # bed: walls, tailgate, floor
    for s in (-1, 1):
        box(body, (XM + s * (hw - 0.04), 0.72, 14.75), (0.08, 0.66, 2.1))
        box(ch, (XM + s * (hw - 0.04), 1.06, 14.75), (0.1, 0.03, 2.1))     # rail caps
    box(body, (XM, 0.72, 15.76), (2 * hw, 0.66, 0.08))
    box(body, (XM, 0.72, 13.74), (2 * hw, 0.66, 0.06))
    box(dk, (XM, 0.9, 14.75), (2 * hw - 0.16, 0.03, 2.0))
    for k in range(5):                         # bed ribs
        box(dk, (XM - 0.8 + k * 0.4, 0.925, 14.75), (0.05, 0.02, 1.96))
    # cargo: a cooler and a spare tyre in the bed
    box(dk, (XM + 0.45, 0.99, 14.3), (0.6, 0.15, 0.4))
    torus(rb, (XM - 0.45, 0.98, 15.1), 0.3, 0.1, axis=(0, 1, 0), seg=16, rseg=6)
    # rocker panels down to the axles, running boards
    for s in (-1, 1):
        box(dk, (XM + s * (hw - 0.03), 0.32, 12.8), (0.06, 0.12, 1.7))
        box(ch, (XM + s * (hw + 0.06), 0.36, 12.8), (0.14, 0.04, 1.6))
    box(dk, (XM, 0.3, 12.85), (2 * hw - 0.2, 0.2, 5.8))                       # chassis between the wheels
    # wheels with arches
    for z in (10.8, 14.9):
        for s in (-1, 1):
            x = XM + s * (hw + 0.02)
            lathe(rb, [(0.24, -0.15), (0.38, -0.15), (0.42, -0.1), (0.42, 0.1), (0.38, 0.15), (0.24, 0.15)], (x - s * 0.15, 0.42, z), (x + s * 0.15, 0.42, z), seg=20, closed=True)
            lathe(ch, [(0.001, 0.16), (0.1, 0.16), (0.2, 0.15), (0.24, 0.12)], (x - s * 0.15, 0.42, z), (x + s * 0.15, 0.42, z), seg=16)
            for k in range(5):
                a = 2 * math.pi * k / 5
                sphere(dk, (x + s * 0.155, 0.42 + math.cos(a) * 0.14, z + math.sin(a) * 0.14), 0.02, seg=5, rings=3)
            arch = [(z + 0.5 * math.cos(a), 0.42 + 0.5 * math.sin(a)) for a in [math.pi * k / 8 for k in range(9)]]
            tube_path(dk, [(x + s * 0.03, y, zz) for zz, y in arch], 0.04, seg=6)
    # front: grille with bars, bumper, headlights, badge; mirrors; door handles; tail lights
    box(dk, (XM, 0.72, 9.9), (1.4, 0.4, 0.04))
    for k in range(6):
        box(ch, (XM, 0.56 + k * 0.065, 9.88), (1.44, 0.025, 0.03))
    box(ch, (XM, 0.4, 9.86), (2 * hw + 0.06, 0.2, 0.12))
    box(ch, (XM, 0.4, 15.84), (2 * hw + 0.06, 0.16, 0.1))
    for s in (-1, 1):
        cyl(hl, (XM + s * 0.8, 0.82, 9.92), (XM + s * 0.8, 0.82, 9.86), 0.12, seg=14)
        torus(ch, (XM + s * 0.8, 0.82, 9.88), 0.125, 0.018, axis=(0, 0, 1), seg=14, rseg=4)
        box(tl, (XM + s * 0.85, 0.82, 15.82), (0.25, 0.14, 0.04))
        box(dk, (XM + s * (hw + 0.1), 1.35, 12.15), (0.06, 0.16, 0.22))       # mirror
        box(dk, (XM + s * (hw + 0.03), 1.35, 12.2), (0.1, 0.03, 0.03))
        box(ch, (XM + s * (hw - 0.01), 1.05, 13.1), (0.03, 0.03, 0.14))       # door handle
        box(dk, (XM + s * (hw - 0.015), 0.8, 12.88), (0.015, 0.78, 0.012))    # door seam
    sphere(ch, (XM, 1.0, 9.89), 0.06, seg=10, rings=6, scale=(1, 1, 0.3))
    done(body, gl, smooth=30)
    done(dk, ch, rb, hl, tl)


truck()


# ------------------------------------------------------------------ camper trailer (world): x 17.6..23.2, z 8.7..11.0, door side -z
def camper():
    rt = new_root('forest_camper_w')
    sh = Part('cp_shell', 'shell', rt)
    lo = Part('cp_lower', 'lower', rt)
    bd = Part('cp_band', 'band', rt)
    al = Part('cp_alu', 'alu', rt)
    dk = Part('cp_dark', 'dark', rt)
    rb = Part('cp_rubber', 'rubber', rt)
    aw = Part('cp_awning', 'awning', rt)
    tk = Part('cp_tank', 'tank', rt)
    # the side profile (x, y), rounded nose at the front (low x) and tail
    prof = []
    def arc(cx, cy, r, a0, a1, k=6):
        for i in range(k + 1):
            a = a0 + (a1 - a0) * i / k
            prof.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    prof.append((17.6 + 0.0, 0.3))
    prof.append((17.6 + 5.4, 0.3))
    arc(23.0, 0.5, 0.2, -math.pi / 2, 0, 3)
    arc(22.6, 2.02, 0.6, 0, math.pi / 2, 6)
    arc(18.5, 1.82, 0.8, math.pi / 2, math.pi, 8)
    def band(y0, y1):
        out = []
        for x, y in prof:
            out.append((x, min(max(y, y0), y1)))
        return out
    # three colour bands: lower skirt (< 1.18), the stripe, the cream top
    zs, ze = 8.7, 11.0
    for part, y0, y1 in ((lo, 0.3, 1.18), (bd, 1.18, 1.42), (sh, 1.42, 2.62)):
        pts = []
        for x, y in prof:
            if y0 - 1e-6 <= y <= y1 + 1e-6:
                pts.append((x, y))
        # clip the polygon to the band: front and back edges at the band limits
        def xs_at(yy):
            xs = []
            P = prof + [prof[0]]
            for (ax, ay), (bx, by) in zip(P, P[1:]):
                if (ay - yy) * (by - yy) <= 0 and ay != by:
                    xs.append(ax + (bx - ax) * (yy - ay) / (by - ay))
            return min(xs), max(xs)
        l0, r0 = xs_at(y0 + 1e-4)
        l1, r1 = xs_at(y1 - 1e-4)
        right = [(x, y) for x, y in prof if x > 20.4 and y0 < y < y1]
        left = [(x, y) for x, y in prof if x < 20.4 and y0 < y < y1]
        right.sort(key=lambda p: p[1])
        left.sort(key=lambda p: -p[1])
        poly = [(l0, y0), (r0, y0)] + right + [(r1, y1), (l1, y1)] + left
        clean = []
        for p in poly:
            if not clean or (abs(p[0] - clean[-1][0]) > 1e-4 or abs(p[1] - clean[-1][1]) > 1e-4):
                clean.append(p)
        if abs(clean[0][0] - clean[-1][0]) < 1e-4 and abs(clean[0][1] - clean[-1][1]) < 1e-4:
            clean.pop()
        prism(part, clean, zs, ze, axis='z')
    # windows (frames only: the lit panes stay in Forest.js), the door frame, roof vent, trim
    for cx in (18.6, 22.2):
        for dy in (-0.37, 0.37):
            box(al, (cx, 1.75 + dy, 8.67), (1.2, 0.05, 0.06))
        for dx in (-0.57, 0.57):
            box(al, (cx + dx, 1.75, 8.67), (0.05, 0.78, 0.06))
        box(al, (cx, 2.17, 8.62), (1.3, 0.04, 0.14), rot=(0.3, 0, 0))           # rain gutter
    for dx in (-0.42, 0.42):
        box(al, (20.5 + dx, 1.3, 8.67), (0.05, 1.95, 0.06))
    box(al, (20.5, 2.27, 8.67), (0.9, 0.05, 0.06))
    box(al, (20.5, 1.85, 8.645), (0.44, 0.39, 0.02))
    box(dk, (20.82, 1.05, 8.64), (0.04, 0.12, 0.05))                         # handle
    box(al, (20.5, 0.22, 8.5), (0.6, 0.04, 0.3))                             # step
    for dx in (-0.28, 0.28):
        box(al, (20.5 + dx, 0.12, 8.5), (0.03, 0.2, 0.25))
    box(al, (20.4, 0.27, 9.85), (5.65, 0.06, 2.32))                         # trim / frame
    box(al, (21.3, 2.66, 9.85), (0.6, 0.1, 0.6))                            # roof vent
    for z in (8.72, 10.98):
        tube_path(al, [(18.0, 0.31, z), (23.1, 0.31, z)], 0.015, seg=4)
    # wheel with a skirt, the hitch tongue with the propane tank, a jack
    for x in (21.7,):
        for z in (8.66, 11.04):   # one axle, a wheel each side
            lathe(rb, [(0.2, -0.1), (0.32, -0.1), (0.34, -0.06), (0.34, 0.06), (0.32, 0.1), (0.2, 0.1)], (x, 0.34, z - 0.1), (x, 0.34, z + 0.1), seg=18, closed=True)
            cyl(al, (x, 0.34, z - 0.11 if z < 9 else z + 0.11), (x, 0.34, z - 0.1 if z < 9 else z + 0.1), 0.18, seg=12)
    tube_path(dk, [(17.6, 0.34, 9.2), (16.4, 0.34, 9.85), (17.6, 0.34, 10.5)], 0.04, seg=6)
    box(dk, (17.0, 0.34, 9.9), (1.2, 0.08, 0.3))                             # tongue plate (hitbox)
    sphere(al, (16.35, 0.36, 9.85), 0.06, seg=8, rings=5)
    cyl(al, (16.55, 0.0, 9.85), (16.55, 0.3, 9.85), 0.03, seg=6)
    box(al, (16.55, 0.01, 9.85), (0.14, 0.02, 0.14))
    # propane tank on the tongue (round 0.16, 0.38..1.08)
    lathe(tk, [(0.001, 0.38), (0.14, 0.38), (0.16, 0.42), (0.16, 0.86), (0.13, 0.96), (0.07, 1.0), (0.001, 1.0)], (16.9, 0, 9.9), (16.9, 1, 9.9), seg=14)
    cyl(al, (16.9, 1.0, 9.9), (16.9, 1.07, 9.9), 0.025, seg=6)
    torus(al, (16.9, 1.02, 9.9), 0.09, 0.012, axis=(0, 1, 0), seg=12, rseg=4)
    # awning: canvas from the wall (2.5) to the front (2.38), valance with scallops, roller, rafters, poles
    n = 12
    tmp = bmesh.new()
    A0 = [tmp.verts.new((18.2 + 4.6 * i / n, 2.5, 8.62)) for i in range(n + 1)]
    A1 = [tmp.verts.new((18.2 + 4.6 * i / n, 2.38, 7.02)) for i in range(n + 1)]
    for i in range(n):
        tmp.faces.new((A0[i], A0[i + 1], A1[i + 1], A1[i]))
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    bmesh.ops.solidify(tmp, geom=tmp.faces[:], thickness=0.02)
    mk._merge(aw, tmp)
    for i in range(n):
        x0, x1 = 18.2 + 4.6 * i / n, 18.2 + 4.6 * (i + 1) / n
        pts = [(x0, 2.38), (x1, 2.38), (x1, 2.3), ((x0 + x1) / 2, 2.25), (x0, 2.3)]
        prism(aw, [(x, y) for x, y in pts], 7.0, 7.02, axis='z')
    for x0 in (18.2, 22.78):                   # stepped end flaps under the canvas (as the two hitbox steps)
        prism(aw, [(7.02, 2.36), (8.62, 2.36), (8.62, 2.505), (7.8, 2.505), (7.8, 2.445), (7.02, 2.385)], x0, x0 + 0.02, axis='x')
    cyl(al, (18.15, 2.52, 8.6), (22.85, 2.52, 8.6), 0.05, seg=10)
    cyl(al, (18.2, 2.38, 7.0), (22.8, 2.38, 7.0), 0.03, seg=8)
    for x in (18.25, 22.75):
        cyl(al, (x, 0.0, 7.02), (x, 2.38, 7.02), 0.022, seg=6)
        box(al, (x, 0.01, 7.02), (0.12, 0.02, 0.12))
        tube_path(al, [(x, 2.36, 7.03), (x, 2.5, 8.6)], 0.014, seg=5)
        tube_path(al, [(x, 1.3, 8.66), (x, 2.3, 7.05)], 0.012, seg=5)
    done(sh, lo, bd, smooth=50)
    done(al, dk, rb, aw, tk)


camper()


# ------------------------------------------------------------------ outhouse (world): x 12.9..14.3, z 16.7..18.1, door at -z
def outhouse():
    rt = new_root('forest_outhouse_w')
    w = Part('oh_wall', 'wall', rt)
    tr = Part('oh_trim', 'trim', rt)
    rf = Part('oh_roof', 'roof', rt)
    mt = Part('oh_metal', 'metal', rt)
    # vertical boards on all four walls (the door face has its own planks)
    rnd = random.Random(2)
    for side in ('x0', 'x1', 'z1'):
        for k in range(7):
            t = (k + 0.5) / 7
            hgt = 2.25 + rnd.uniform(-0.03, 0.0)
            if side == 'x0':
                box(w, (12.93, hgt / 2, 16.7 + 1.4 * t), (0.06, hgt, 0.19))
            elif side == 'x1':
                box(w, (14.27, hgt / 2, 16.7 + 1.4 * t), (0.06, hgt, 0.19))
            else:
                box(w, (12.9 + 1.4 * t, hgt / 2, 18.07), (0.19, hgt, 0.06))
    box(w, (13.02, 1.1, 16.73), (0.25, 2.2, 0.06))
    box(w, (14.18, 1.1, 16.73), (0.25, 2.2, 0.06))
    box(w, (13.6, 2.2, 16.73), (1.4, 0.1, 0.06))
    # door: planks, Z brace, hinges, latch
    for k in range(5):
        box(tr, (13.15 + 0.09 + k * 0.18, 1.07, 16.685), (0.17, 2.04, 0.04))
    for y in (0.35, 1.6):
        box(tr, (13.6, y, 16.655), (0.86, 0.1, 0.03))
    box(tr, (13.6, 0.98, 16.655), (0.1, 1.38, 0.03), rot=(0, 0, -0.55))
    for y in (0.35, 1.6):
        box(mt, (13.22, y, 16.635), (0.2, 0.04, 0.01))
    box(mt, (13.95, 1.06, 16.64), (0.06, 0.12, 0.04))
    # corner posts, roof (sloping down to the back) with a rim, a vent pipe
    for x in (12.95, 14.25):
        for z in (16.75, 18.05):
            box(tr, (x, 1.17, z), (0.1, 2.34, 0.1))
    box(rf, (13.6, 2.38, 17.4), (1.7, 0.08, 1.7), rot=(-0.18, 0, 0))
    box(tr, (13.6, 2.52, 16.57), (1.72, 0.08, 0.04), rot=(-0.18, 0, 0))
    cyl(mt, (14.0, 2.2, 17.9), (14.0, 2.75, 17.9), 0.05, seg=8)
    cyl(mt, (14.0, 2.75, 17.9), (14.0, 2.8, 17.9), 0.07, 0.07, seg=8)
    box(mt, (13.6, 2.38, 16.55), (0.08, 0.04, 0.1))                          # lamp bracket
    done(w, tr, rf, bevel=0.008)
    done(mt)


outhouse()


# ------------------------------------------------------------------ notice board (world): posts at x 9.65 / 11.55, z 13
def notice_board():
    rt = new_root('forest_notice_w')
    w = Part('nb_wood', 'wood', rt)
    dk = Part('nb_dark', 'dark', rt)
    ck = Part('nb_cork', 'cork', rt)
    mt = Part('nb_metal', 'metal', rt)
    pp = Part('nb_paper', 'paper', rt)
    for x in (9.65, 11.55):
        box(dk, (x, 1.2, 13.0), (0.12, 2.4, 0.16))
        box(dk, (x, 0.04, 13.0), (0.2, 0.08, 0.24))
    box(w, (10.6, 1.525, 13.035), (1.96, 1.25, 0.17))          # the board 0.9..2.15
    box(ck, (10.6, 1.525, 12.945), (1.76, 1.07, 0.02))         # cork face (posters on it come from Forest.js)
    for y in (0.93, 2.12):
        box(dk, (10.6, y, 12.94), (2.0, 0.06, 0.04))
    for x in (9.62, 11.58):
        box(dk, (x, 1.525, 12.94), (0.06, 1.25, 0.04))
    # little roof 2.4..2.56, a ridge cap at the back
    box(w, (10.6, 2.48, 13.05), (2.4, 0.05, 0.7), rot=(0.2, 0, 0))
    box(dk, (10.6, 2.43, 12.72), (2.42, 0.08, 0.04), rot=(0.2, 0, 0))
    for x in (9.65, 11.55):
        box(dk, (x, 2.44, 13.05), (0.1, 0.08, 0.6), rot=(0.2, 0, 0))
    for x0 in (9.4, 11.77):                    # barge boards on the ends, down to the posts' tops
        prism(dk, [(12.72, 2.4), (13.38, 2.4), (13.38, 2.54), (12.72, 2.42)], x0, x0 + 0.03, axis='x')
    # pushpins, a note flapping, the lantern bracket
    rnd = random.Random(4)
    for i in range(10):
        sphere(mt, (9.9 + rnd.random() * 1.4, 1.1 + rnd.random() * 0.9, 12.93), 0.012, seg=5, rings=3)
    box(pp, (11.3, 1.15, 12.93), (0.18, 0.24, 0.005), rot=(0, 0, 0.12))
    tube_path(mt, [(11.6, 2.15, 12.95), (11.85, 2.15, 12.8), (11.85, 2.1, 12.8)], 0.015, seg=5)
    done(w, dk, ck, bevel=0.008)
    done(mt, pp)


notice_board()


# ------------------------------------------------------------------ fallen tree (world): log x -13.7..-6.2 (r .52 at y .5, z 5.55), root plate at -14.15
def fallen_tree():
    rt = new_root('forest_fallen_w')
    b = Part('ft_bark', 'bark', rt)
    e = Part('ft_end', 'end', rt)
    dr = Part('ft_dirt', 'dirt', rt)
    ms = Part('ft_moss', 'moss', rt)
    rnd = random.Random(17)
    pts = [(-13.75, 0.5, 5.55), (-11.5, 0.5, 5.56), (-9.0, 0.49, 5.54), (-6.25, 0.48, 5.55)]
    taper_tube(b, pts, [0.52, 0.51, 0.5, 0.48], seg=16, rough=0.07, seed=17)
    # broken end: jagged splinters
    lathe(e, [(0.001, 0.0), (0.2, 0.02), (0.44, 0.0), (0.47, -0.01)], (-6.24, 0.48, 5.55), (-6.0, 0.48, 5.55), seg=12)
    for i in range(7):
        a = 2 * math.pi * i / 7 + rnd.uniform(-0.2, 0.2)
        c = (-6.22, 0.48 + math.sin(a) * 0.3, 5.55 + math.cos(a) * 0.3)
        cyl(e, c, (-6.22 + rnd.uniform(0.1, 0.22), c[1] + math.sin(a) * 0.05, c[2] + math.cos(a) * 0.05), 0.07, 0.005, seg=4)
    # branch stubs pointing up
    for x, a in ((-11.5, 0.7), (-8.8, -0.5), (-7.2, 0.9)):
        top = (x + math.sin(-a) * 0.7, 0.95 + math.cos(a) * 0.7, 5.55)
        taper_tube(b, [(x, 0.9, 5.55), top], [0.08, 0.03], seg=6)
    # root plate: a ragged disc of earth and roots on its side
    tmp = bmesh.new()
    n = 20
    F, Bk = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        r = 1.38 * (1 + 0.06 * math.sin(a * 5) + rnd.uniform(-0.03, 0.03))
        y, z = 1.25 + math.sin(a) * r, 5.55 + math.cos(a) * r
        y = max(y, 0.0)
        F.append(tmp.verts.new((-14.65, y, z)))
        Bk.append(tmp.verts.new((-13.7, 1.25 + (y - 1.25) * 0.97, 5.55 + (z - 5.55) * 0.97)))
    for i in range(n):
        j = (i + 1) % n
        tmp.faces.new((F[i], F[j], Bk[j], Bk[i]))
    tmp.faces.new(F)
    tmp.faces.new(list(reversed(Bk)))
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    mk._merge(dr, tmp)
    for i in range(11):                        # roots sticking out of the plate
        a = rnd.uniform(0, 2 * math.pi)
        r0 = rnd.uniform(0.2, 1.1)
        p0 = Vector((-14.6, 1.25 + math.sin(a) * r0, 5.55 + math.cos(a) * r0))
        p1 = p0 + Vector((-rnd.uniform(0.2, 0.45), math.sin(a) * 0.3, math.cos(a) * 0.3))
        if p1.y < 0.05:
            continue
        taper_tube(b, [tuple(p0), tuple(p1)], [0.06, 0.015], seg=5)
    for i in range(6):                         # stones caught in the roots
        a = rnd.uniform(0, 6.3)
        blob(dr, (-14.66, 1.25 + math.sin(a) * 0.7, 5.55 + math.cos(a) * 0.7), 0.1, seed=i + 80, sub=1, scale=(0.4, 1, 1), amp=0.3)
    # moss along the top of the log, a few mushrooms on the side
    blob(ms, (-10.5, 0.98, 5.5), 0.5, seed=5, sub=2, scale=(4.5, 0.12, 0.55), amp=0.3)
    for x in (-12.2, -9.4, -8.1):
        cyl(e, (x, 0.35, 5.0), (x, 0.35, 4.97), 0.12, 0.08, seg=10)
    done(b, smooth=60)
    done(e, dr, ms)


fallen_tree()

mk.finish_and_export(OUT, ROOTS)
print('exported', OUT)

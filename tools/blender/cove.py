# Pirate cove (Cove.js): the two halves of the wrecked ship, the fallen mast with its crow's nest and
# sail, the upturned rowboat, a cannon, a wooden barrel and two palms.
# Run: blender -b --factory-startup --python tools/blender/cove.py -- <out.glb> [preview.png]
# Coordinates are those of Cove.js for ALPHA's half (the Kit turns them for BRAVO's); rowboat,
# cannon, barrel and palms are local (origin on the ground, palms lean toward +x).
# The hull keeps the surface Cove.js steps its hitboxes inside (W, H, HW below).
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import bmesh
from mathutils import Vector
import mk
from nature import taper_tube, blob
from mk import Part, box, cyl, lathe, prism, torus, sphere, tube_path, cut

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(__file__), '../../assets/models/cove.glb')
PREV = argv[1] if len(argv) > 1 else None
mk.reset()


def rings_loft(p, rings, caps=True):
    """Skin through rings of 3D points (same count each)."""
    tmp = bmesh.new()
    R = [[tmp.verts.new(v) for v in ring] for ring in rings]
    n = len(R[0])
    for A, B in zip(R, R[1:]):
        for k in range(n):
            tmp.faces.new((A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]))
    if caps:
        tmp.faces.new(R[0])
        tmp.faces.new(list(reversed(R[-1])))
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    mk._merge(p, tmp)


def tris(p, list_of_tris):
    tmp = bmesh.new()
    for a, b, c in list_of_tris:
        tmp.faces.new((tmp.verts.new(a), tmp.verts.new(b), tmp.verts.new(c)))
    mk._merge(p, tmp)


def grid(nx, ny, pos, keep):
    """A sheet of nx*ny cells; pos(i, j) -> point, keep(i, j) -> part or None for a hole."""
    tmps = {}
    for i in range(nx):
        for j in range(ny):
            part = keep(i, j)
            if part is None:
                continue
            tmp = tmps.setdefault(part, bmesh.new())
            tmp.faces.new([tmp.verts.new(pos(a, b)) for a, b in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))])
    for part, tmp in tmps.items():
        bmesh.ops.remove_doubles(tmp, verts=tmp.verts, dist=1e-5)
        mk._merge(part, tmp)


# ------------------------------------------------------------------ the wreck's hull (as Cove.js)
def W(x):
    return 2.2 if x <= 6 else 2.2 * math.sqrt(max(0.0, 1 - ((x - 6) / 3.35) ** 2))


def H(x):
    return 2.95 + max(0.0, x - 5) * 0.12


def HW(t):
    return 1 - 0.32 * (1 - t / 0.4) ** 2 if t < 0.4 else 1 + 0.03 * math.sin((t - 0.4) / 0.6 * math.pi)


def zo(x, t):
    return W(x) * HW(t) + 0.02


X0, X1, NS = 1.2, 9.35, 11
XS = [X0 + (X1 - X0) * math.sin(u / 52 * math.pi / 2) for u in range(53)]


def strake_role(j):
    return 'algae' if j < 2 else 'stripe' if j == 6 else 'hullTop' if j >= 9 else 'hull'


def hull(R, rnd):
    parts = {r: Part('hull_' + r, r, R) for r in ('algae', 'hull', 'stripe', 'hullTop')}
    for s in (-1, 1):
        for j in range(NS):
            t0, t1 = max(0.0, j / NS - 0.012), (j + 1) / NS
            ext = rnd.choice([0.0, 0.0, 0.1, 0.18, 0.28, 0.4])
            xs = [X0 - ext] + [x for x in XS if x > X0 - ext + 0.01]
            slant = rnd.uniform(-0.16, 0.16) if ext > 0 else 0.0
            rings = []
            for k, x in enumerate(xs):
                jb, jt = (slant, -slant) if k == 0 else (0.0, 0.0)
                yb, yt = t0 * H(x), t1 * H(x)
                rings.append([(x + jb, yb, s * (zo(x, t0) + 0.022)), (x + jt, yt, s * zo(x, t1)),
                              (x + jt, yt, s * max(zo(x, t1) - 0.05, 0.004)), (x + jb, yb, s * max(zo(x, t0) - 0.028, 0.004))])
            rings_loft(parts[strake_role(j)], rings)
    for r, p in parts.items():
        p.done(bevel=0.0, smooth=50, weighted=False)


def wale(p, t, x0=1.1, x1=9.3, off=0.04, r=0.045):
    for s in (-1, 1):
        pts = [(x, t * H(x), s * (zo(x, t) + off)) for x in XS if x0 <= x <= x1]
        pts = [(x0, t * H(x0), s * (zo(x0, t) + off))] + pts
        tube_path(p, pts, r, seg=6)


def wreck(name, bow, seed):
    rnd = random.Random(seed)
    R = mk.root(name)
    hull(R, rnd)
    tb = Part(name + '_timber', 'timber', R)
    wale(tb, 0.45)
    wale(tb, 0.9)
    # ribs left standing beyond the break
    for x in (0.95, 0.6, 0.3):
        for s in (-1, 1):
            top = rnd.uniform(0.45, 0.95)
            pts = [(x, t * 2.95, s * (zo(x, t) - 0.07)) for t in [k / 10 * top for k in range(11)]]
            tube_path(tb, pts, 0.07, seg=4)
    # floor timber across the bottom at the break
    box(tb, (0.95, 0.06, 0), (0.14, 0.12, 2.9))
    # rail: posts and a cap following the sheer, broken in places
    for s in (-1, 1):
        posts = [x for x in [1.5 + 0.8 * k for k in range(10)] if x < 8.9]
        gap = rnd.choice([(2.6, 3.5), (5.6, 6.5), (7.2, 7.9)])
        for x in posts:
            if gap[0] < x < gap[1]:
                continue
            z = s * (zo(x, 0.99) - 0.06)
            box(tb, (x, (2.88 + H(x) + 0.42) / 2, z), (0.08, H(x) + 0.42 - 2.88, 0.08))
        for a, b in ((1.3, gap[0]), (gap[1], 9.0)):
            pts = [(x, H(x) + 0.42, s * (zo(x, 0.99) - 0.06)) for x in [a + (b - a) * k / 8 for k in range(9)]]
            tube_path(tb, pts, 0.05, seg=6)
    # gun ports with their frames and muzzles
    dk = Part(name + '_dark', 'dark', R)
    mt = Part(name + '_metal', 'metal', R)
    for s in (-1, 1):
        for x in (2.8, 4.6):
            box(dk, (x, 1.925, s * 2.31), (0.64, 0.55, 0.03))
            for dy in (-0.31, 0.31):
                box(tb, (x, 1.925 + dy, s * 2.335), (0.78, 0.08, 0.05))
            for dx in (-0.36, 0.36):
                box(tb, (x + dx, 1.925, s * 2.335), (0.08, 0.62, 0.05))
            cyl(mt, (x, 1.92, s * 2.3), (x, 1.92, s * 2.6), 0.13, 0.125, seg=14)
            cyl(mt, (x, 1.92, s * 2.56), (x, 1.92, s * 2.64), 0.155, seg=14)
            cyl(dk, (x, 1.92, s * 2.6), (x, 1.92, s * 2.645), 0.08, seg=12)
    # bulkhead closing the broken end, its planks splintered above the deck
    bk = Part(name + '_bulk', 'bulk', R)
    outline = [(zo(1.2, t) - 0.03, t * 2.95) for t in [k / 14 for k in range(15)]]
    outline = outline + [(-z, y) for z, y in reversed(outline)]
    prism(bk, outline, 1.16, 1.27)
    ob = bk.done(bevel=0.0, smooth=30)
    cut(ob, *[mk_cut((1.16, 1.5, z), (0.02, 3.2, 0.025)) for z in [-2.0 + 0.27 * k for k in range(16)]])
    sp = Part(name + '_splinters', 'bulk', R)
    for k in range(15):
        z = -1.9 + 0.27 * k
        h = rnd.uniform(0.04, 0.55)
        if h > 0.1:
            prism(sp, [(z - 0.12, 2.93), (z + 0.12, 2.93), (z + 0.12, 2.93 + h * rnd.uniform(0.5, 1)), (z + rnd.uniform(-0.08, 0.08), 2.93 + h), (z - 0.12, 2.93 + h * rnd.uniform(0.4, 1))], 1.18, 1.25)
    sp.done(bevel=0.0, smooth=30)
    # deck with plank seams
    dc = Part(name + '_deck', 'deck', R)
    xs = [x for x in XS if x <= 9.3]
    pts = [(x, zo(x, 2.9 / H(x)) - 0.04) for x in xs]
    pts = pts + [(x, -z) for x, z in reversed(pts)]
    prism(dc, pts, 2.8, 2.91, axis='y')
    ob = dc.done(bevel=0.0, smooth=30, weighted=False)
    cut(ob, *[mk_cut((5.0, 2.91, z), (9.0, 0.016, 0.012)) for z in [-2.1 + 0.2 * k for k in range(22)]])
    # mast stump: bands and a splintered top
    ms = Part(name + '_mast', 'mast', R)
    prof = [(0.0, 0.0), (0.31, 0.0)]
    for t in (0.35, 1.0, 1.6):
        prof += [(0.305 - t * 0.008, t - 0.04), (0.325, t - 0.03), (0.325, t + 0.03), (0.305 - t * 0.008, t + 0.04)]
    prof += [(0.29, 2.28), (0.0, 2.28)]
    lathe(ms, prof, (4.2, 2.86, 0), (4.2, 5.14, 0), seg=16)
    for k in range(9):
        a = k * 2 * math.pi / 9 + rnd.uniform(-0.2, 0.2)
        rr = rnd.uniform(0.08, 0.24)
        base = (4.2 + math.cos(a) * rr, 5.1, math.sin(a) * rr)
        tip = (base[0] + rnd.uniform(-0.08, 0.08), 5.14 + rnd.uniform(0.12, 0.5), base[2] + rnd.uniform(-0.08, 0.08))
        cyl(ms, base, tip, rnd.uniform(0.05, 0.09), 0.004, seg=4)
    # the stump of the yard and the torn sail hanging from it
    cyl(ms, (4.48, 4.86, -1.05), (4.48, 4.9, 0.75), 0.075, 0.06, seg=8)
    ms.done(bevel=0.0, smooth=40)
    rp = Part(name + '_rope', 'rope', R)
    for z in (-0.2, 0.25):
        torus(rp, (4.42, 4.88, z), 0.1, 0.02, axis=(0, 0, 1), seg=10, rseg=4)
    torus(rp, (3.4, 2.98, 0.9), 0.28, 0.06, axis=(0, 1, 0), seg=18, rseg=6)      # coiled line on deck
    torus(rp, (3.4, 3.08, 0.9), 0.2, 0.05, axis=(0, 1, 0), seg=16, rseg=6)
    rp.done(bevel=0.0, smooth=60)
    sl = Part(name + '_sail', 'sail', R)
    I, J = 9, 10
    bottom = [1.15 + 0.45 * rnd.random() for _ in range(I)]
    holes = {(rnd.randrange(2, I - 2), rnd.randrange(3, J - 3)) for _ in range(3)}

    def sail_pos(i, j):
        z = -0.9 + 1.5 * i / I
        d = 1.6 * j / J
        return (4.56 + 0.1 * math.sin(z * 4 + d * 2.4) * d / 1.6 + 0.08 * d, 4.84 - d, z + 0.06 * math.sin(d * 3))
    def keep(i, j):
        if (i, j) in holes or 1.6 * (j + 1) / J > bottom[i]:
            return None
        return sl
    grid(I, J, sail_pos, keep)
    sl.done(bevel=0.0, smooth=70, weighted=False)
    # bow: stem, bowsprit, a gilded scroll | stern: sternpost, castle with lit windows, rudder
    st = Part(name + '_stem', 'timber', R)
    gd = Part(name + '_gold', 'gold', R)
    if bow:
        tube_path(st, [(9.22, 0.0, 0), (9.43, 1.2, 0), (9.6, 2.4, 0), (9.76, 3.45, 0), (9.88, 3.85, 0)], 0.12, seg=6)
        cyl(st, (8.9, 3.15, 0), (12.3, 4.38, 0), 0.15, 0.08, seg=10)
        for t in (0.25, 0.5, 0.78):
            torus(st, (8.9 + 3.4 * t, 3.15 + 1.23 * t, 0), 0.14 - 0.05 * t, 0.025, axis=(0.94, 0.34, 0), seg=12, rseg=4)
        spiral = [(9.86 + 0.3 * (1 - a / 10) * math.cos(a), 2.7 + 0.3 * (1 - a / 10) * math.sin(a), 0) for a in [k * 0.35 for k in range(24)]]
        tube_path(gd, spiral, 0.055, seg=6)
        sphere(gd, (9.72, 2.35, 0), 1.0, seg=12, rings=8, scale=(0.16, 0.42, 0.12))
    else:
        tube_path(st, [(9.28, 0.0, 0), (9.38, 1.5, 0), (9.46, 3.0, 0), (9.5, 3.75, 0)], 0.12, seg=6)
        prism(st, [(9.4, 0.12), (10.02, 0.12), (10.02, 2.25), (9.7, 2.7), (9.56, 3.4), (9.44, 3.4)], -0.07, 0.07, axis='z')
        for y in (0.6, 1.4, 2.2):
            box(mt, (9.5, y, 0), (0.24, 0.06, 0.17))
        cs = Part(name + '_castle', 'castle', R)
        for k in range(6):
            y0 = 2.9 + k * 0.2183
            box(cs, (6.1, y0 + 0.1092, 0), (3.02, 0.2183, 3.52))
        cs.done(bevel=0.012, seg=1)
        roof = Part(name + '_castle_roof', 'deck', R)
        box(roof, (6.1, 4.25, 0), (3.2, 0.08, 3.68))
        roof.done(bevel=0.01, seg=1)
        for x in (4.62, 5.6, 6.6, 7.58):
            for s in (-1, 1):
                box(st, (x, 4.5, s * 1.78), (0.07, 0.44, 0.07))
        for s in (-1, 1):
            box(st, (6.1, 4.72, s * 1.78), (3.04, 0.06, 0.09))
        box(st, (7.58, 4.72, 0), (0.09, 0.06, 3.6))
        wn = Part(name + '_win', 'win', R)
        for z in (-1.0, 0.0, 1.0):
            box(wn, (7.615, 3.6, z), (0.012, 0.6, 0.5))
            for dz in (-0.29, 0.29):
                box(st, (7.63, 3.6, z + dz), (0.05, 0.7, 0.07))
            for dy in (-0.33, 0.33):
                box(st, (7.63, 3.6 + dy, z), (0.05, 0.07, 0.65))
            box(st, (7.63, 3.6, z), (0.03, 0.6, 0.03))
            box(st, (7.63, 3.6, z), (0.03, 0.03, 0.5))
        for x in (5.3, 6.9):
            for s in (-1, 1):
                box(wn, (x, 3.55, s * 1.765), (0.3, 0.3, 0.012))
                box(st, (x, 3.55, s * 1.775), (0.4, 0.4, 0.012))
        box(dk, (4.585, 3.45, 0), (0.03, 1.1, 0.7))
        wn.done(bevel=0.0)
    st.done(bevel=0.0, smooth=40)
    gd.done(bevel=0.0, smooth=60)
    tb.done(bevel=0.0, smooth=40)
    dk.done(bevel=0.0)
    mt.done(bevel=0.0, smooth=40)
    return R


def mk_cut(c, s):
    p = Part('cut', 'dark')
    box(p, c, s)
    return p.done(weighted=False)


# ------------------------------------------------------------------ fallen mast with crow's nest and sail
def fallen_mast():
    rnd = random.Random(4)
    R = mk.root('cove_mast')
    x = -3.5
    ms = Part('fm_log', 'mast', R)
    prof = [(0.0, 0.0), (0.43, 0.0)]
    for t in (1.2, 3.0, 4.8, 6.6):
        prof += [(0.43, t - 0.06), (0.452, t - 0.04), (0.452, t + 0.04), (0.43, t + 0.06)]
    prof += [(0.43, 7.5), (0.25, 7.52), (0.25, 7.75), (0.0, 7.75)]
    lathe(ms, prof, (x, 0.37, 3.25), (x, 0.37, 11.0), seg=20)
    for k in range(10):
        a = k * 2 * math.pi / 10 + rnd.uniform(-0.2, 0.2)
        rr = rnd.uniform(0.1, 0.36)
        base = (x + math.cos(a) * rr, 0.37 + math.sin(a) * rr, 3.27)
        tip = (base[0] + rnd.uniform(-0.05, 0.05), base[1] + rnd.uniform(-0.05, 0.05), 3.25 - rnd.uniform(0.15, 0.5))
        cyl(ms, base, tip, rnd.uniform(0.07, 0.12), 0.004, seg=4)
    ms.done(bevel=0.0, smooth=30)
    nest = Part('fm_nest', 'nest', R)
    lathe(nest, [(0.0, 0.0), (0.6, 0.0), (0.62, 0.5), (0.66, 0.98), (0.66, 1.0), (0.0, 1.0)], (x, 0, 11.3), (x, 1, 11.3), seg=18)
    nest.done(bevel=0.0, smooth=12, weighted=False)
    nt = Part('fm_nest_top', 'deck', R)
    cyl(nt, (x, 0.985, 11.3), (x, 1.02, 11.3), 0.62, seg=18)
    nt.done(bevel=0.0)
    mt = Part('fm_bands', 'metal', R)
    for y, rr in ((0.18, 0.607), (0.78, 0.652)):
        torus(mt, (x, y, 11.3), rr, 0.022, axis=(0, 1, 0), seg=24, rseg=4)
    mt.done(bevel=0.0, smooth=60)
    rim = Part('fm_rim', 'timber', R)
    torus(rim, (x, 1.02, 11.3), 0.64, 0.045, axis=(0, 1, 0), seg=24, rseg=6)
    # the yard lies across the sand at the sail's outer edge
    cyl(rim, (x + 3.25, 0.13, 3.7), (x + 2.95, 0.13, 8.7), 0.13, 0.1, seg=10)
    rim.done(bevel=0.0, smooth=50)
    # sail spread over the sand between log and yard, folds, torn edges, a faded stripe
    sl, ss = Part('fm_sail', 'sail', R), Part('fm_stripe', 'sailStripe', R)
    I, J = 18, 12
    edge = [rnd.uniform(0.0, 0.35) for _ in range(I + 1)]

    def pos(i, j):
        u, v = i / I, j / J
        xx = x + 0.4 + 2.75 * v
        zz = 3.9 + 4.6 * u
        lift = 0.3 * max(0.0, 1 - v / 0.12) + 0.24 * max(0.0, (v - 0.86) / 0.14)
        fold = 0.07 * max(0.0, math.sin(u * 19 + v * 3)) + 0.04 * math.sin(v * 11 + u * 5)
        return (xx, 0.035 + lift + fold, zz)

    holes = {(rnd.randrange(3, I - 3), rnd.randrange(2, J - 2)) for _ in range(4)}

    def keep(i, j):
        u = i / I
        if (i, j) in holes or (u < edge[j] * 0.3 and j > 2) or ((1 - u) < edge[j] * 0.25 and j < J - 2):
            return None
        return ss if 0.55 <= (j + 0.5) / J <= 0.7 else sl
    grid(I, J, pos, keep)
    sl.done(bevel=0.0, smooth=70, weighted=False)
    ss.done(bevel=0.0, smooth=70, weighted=False)
    rp = Part('fm_rope', 'rope', R)
    for z in (4.6, 6.4, 8.0):
        pts = [pos(round((z + 0.15 * (k / 6) - 3.9) / 4.6 * I), round(k / 6 * J)) for k in range(7)]
        tube_path(rp, [(px, py + 0.03, pz) for px, py, pz in pts], 0.022, seg=5)
    tube_path(rp, [(x + 0.35, 0.62, 9.6), (x + 0.6, 0.06, 9.9), (x + 1.2, 0.03, 10.4), (x + 1.8, 0.03, 9.7), (x + 1.4, 0.03, 9.1), (x + 0.9, 0.03, 9.4)], 0.028, seg=5)
    rp.done(bevel=0.0, smooth=60)
    return R


# ------------------------------------------------------------------ upturned rowboat (local, bow +x)
BL, BB, BD = 1.78, 0.7, 0.74


def boat_hb(u):
    return BB * (1 - abs(u) ** 2.4) ** 0.55 if u >= 0 else BB * (1 - 0.5 * abs(u) ** 2.6)


def boat_k(u):
    return BD * (1 - 0.12 * u * u)


def boat_z(u, s):
    return boat_hb(u) * max(0.0, 1 - s ** 2.5) ** 0.6


def rowboat():
    R = mk.root('cove_rowboat')
    roles = ['boatPaint', 'boatPaint', 'boatHull', 'boatHull', 'boatHull']
    parts = {r: Part('rb_' + r, r, R) for r in set(roles)}
    us = [-1 + 2 * k / 30 for k in range(31)]
    for side in (-1, 1):
        for j in range(5):
            s0, s1 = max(0.0, j / 5 - 0.02), (j + 1) / 5
            rings = []
            for u in us:
                k = boat_k(u)
                x = u * BL
                rings.append([(x, s0 * k, side * (boat_z(u, s0) + 0.016)), (x, s1 * k, side * boat_z(u, s1)),
                              (x, s1 * k, side * max(boat_z(u, s1) - 0.03, 0.003)), (x, s0 * k, side * max(boat_z(u, s0) - 0.014, 0.003))])
            rings_loft(parts[roles[j]], rings)
    for p in parts.values():
        p.done(bevel=0.0, smooth=50, weighted=False)
    tb = Part('rb_timber', 'timber', R)
    keel = [(u * BL, boat_k(u) + 0.025, 0) for u in us]
    keel += [(BL + 0.05, 0.4, 0), (BL + 0.07, 0.02, 0)]
    tube_path(tb, keel, 0.045, seg=4)
    outline = [(boat_z(-1, t / 10) - 0.005, t / 10 * boat_k(-1)) for t in range(11)]
    outline = outline + [(-z, y) for z, y in reversed(outline)]
    prism(tb, outline, -BL - 0.04, -BL + 0.02)
    for side in (-1, 1):   # gunwale rubbing strip on the sand
        tube_path(tb, [(u * BL, 0.04, side * (boat_hb(u) + 0.02)) for u in us], 0.035, seg=5)
    # an oar beside it
    cyl(tb, (-1.25, 0.05, 1.0), (1.05, 0.05, 1.12), 0.035, seg=8)
    box(tb, (1.28, 0.035, 1.13), (0.55, 0.018, 0.15), rot=(0, -0.05, 0))
    tb.done(bevel=0.0, smooth=40)
    zs = []
    for y, X in ((0.35, 1.25), (0.6, 0.85)):
        zs.append(min(boat_z(x / BL, y / boat_k(x / BL)) for x in [-X + 2 * X * k / 40 for k in range(41)]))
    print('ROWBOAT tiers: y0..0.35 |x|<=1.25 |z|<=%.3f ; y0.35..0.6 |x|<=0.85 |z|<=%.3f' % tuple(zs))
    return R


# ------------------------------------------------------------------ cannon (local, muzzle toward -z)
def cannon():
    R = mk.root('cove_cannon')
    tb = Part('cn_timber', 'timber', R)
    for s in (-1, 1):
        prism(tb, [(-0.7, 0.15), (0.7, 0.15), (0.7, 0.45), (0.62, 0.6), (-0.7, 0.6)], s * 0.47, s * 0.6)
        box(tb, (s * 0.535, 0.73, -0.1), (0.13, 0.26, 0.22))           # trunnion brackets
    box(tb, (0, 0.49, 0), (0.94, 0.14, 1.32))                          # bed
    box(tb, (0, 0.36, -0.65), (0.94, 0.42, 0.1))                       # front transom
    box(tb, (0, 0.3, 0.65), (0.94, 0.3, 0.1))
    for z in (-0.5, 0.5):
        box(tb, (0, 0.24, z), (1.34, 0.14, 0.16))                      # axletrees
    tb.done(bevel=0.012, seg=1)
    wh = Part('cn_wheels', 'wheel', R)
    for s in (-1, 1):
        for z in (-0.5, 0.5):
            cyl(wh, (s * 0.6, 0.24, z), (s * 0.71, 0.24, z), 0.24, seg=16)
    wh.done(bevel=0.01, seg=1)
    mt = Part('cn_metal', 'metal', R)
    for s in (-1, 1):
        for z in (-0.5, 0.5):
            cyl(mt, (s * 0.7, 0.24, z), (s * 0.76, 0.24, z), 0.07, seg=10)
            torus(mt, (s * 0.655, 0.24, z), 0.24, 0.016, axis=(1, 0, 0), seg=18, rseg=4)
        box(mt, (s * 0.535, 0.875, -0.1), (0.15, 0.04, 0.24))          # cap squares
        cyl(mt, (s * 0.2, 0.8, -0.1), (s * 0.55, 0.8, -0.1), 0.06, seg=10)
    prof = [(0.0, 0.0), (0.2, 0.0), (0.2, 0.02), (0.235, 0.03), (0.235, 0.1), (0.208, 0.16), (0.205, 0.3), (0.212, 0.9),
            (0.235, 0.92), (0.235, 0.98), (0.222, 1.0), (0.225, 1.45), (0.25, 1.47), (0.25, 1.53), (0.24, 1.55), (0.255, 1.88),
            (0.24, 1.94), (0.0, 1.94)]
    lathe(mt, prof, (0, 0.8, -1.2), (0, 0.8, 0.74), seg=24)
    cyl(mt, (0, 0.8, 0.74), (0, 0.8, 0.82), 0.05, seg=10)
    sphere(mt, (0, 0.8, 0.86), 0.075, seg=12, rings=8)
    mt.done(bevel=0.0, smooth=40)
    dk = Part('cn_bore', 'dark', R)
    cyl(dk, (0, 0.8, -1.206), (0, 0.8, -1.19), 0.11, seg=14)
    dk.done(bevel=0.0)
    bl = Part('cn_balls', 'iron', R)
    for c in ((0.88, 0.13, 0.3), (1.12, 0.13, 0.3), (1.0, 0.13, 0.52), (1.0, 0.34, 0.37)):
        sphere(bl, c, 0.13, seg=14, rings=10)
    bl.done(bevel=0.0, smooth=60)
    return R


# ------------------------------------------------------------------ wooden barrel r 0.38, 1.0 high
def barrel():
    R = mk.root('cove_barrel')
    st = Part('br_staves', 'staves', R)
    prof = [(0.0, 0.03), (0.35, 0.03), (0.35, 0.0), (0.383, 0.0)]
    prof += [(0.383 + 0.047 * math.sin(math.pi * t / 8), t / 8) for t in range(1, 8)]
    prof += [(0.383, 1.0), (0.35, 1.0), (0.35, 0.975), (0.0, 0.975)]
    lathe(st, prof, (0, 0, 0), (0, 1, 0), seg=22)
    st.done(bevel=0.0, smooth=12, weighted=False)
    hp = Part('br_hoops', 'hoops', R)
    for y in (0.08, 0.3, 0.7, 0.92):
        rr = 0.383 + 0.047 * math.sin(math.pi * y) + 0.006
        torus(hp, (0, y, 0), rr, 0.02, axis=(0, 1, 0), seg=22, rseg=4)
    hp.done(bevel=0.0, smooth=60)
    ld = Part('br_lid', 'lid', R)
    for k in range(5):
        z = -0.28 + k * 0.14
        hw = math.sqrt(max(0.0, 0.35 ** 2 - z ** 2))
        box(ld, (0, 0.98, z), (2 * hw - 0.01, 0.012, 0.13))
    ld.done(bevel=0.0)
    return R


# ------------------------------------------------------------------ palm (lean toward +x, 6.2 m)
def palm(name, seed):
    rnd = random.Random(seed)
    R = mk.root(name)
    C = lambda t: Vector((2.2 * t * t, 6.2 * t, 0.0))
    T = lambda t: Vector((4.4 * t, 6.2, 0.0)).normalized()
    bark = [Part(name + '_bark', 'bark', R), Part(name + '_bark2', 'barkDark', R)]
    nseg, per = 20, 3
    for k in range(nseg):
        rings = []
        for q in range(per + 1):
            t = (k + q / per) / nseg
            r = (0.25 - 0.09 * t) * (1.08 - 0.13 * q / per)
            c, tg = C(t), T(t)
            n1 = Vector((0, 0, 1))
            n2 = tg.cross(n1).normalized()
            rings.append([tuple(c + (n1 * math.cos(a) + n2 * math.sin(a)) * r) for a in [2 * math.pi * m / 9 for m in range(9)]])
        rings_loft(bark[k % 2], rings, caps=False)
    for b in bark:
        b.done(bevel=0.0, smooth=50, weighted=False)
    top = C(1.0)
    cr = Part(name + '_crown', 'barkDark', R)
    sphere(cr, tuple(top + Vector((0.03, 0.05, 0))), 1.0, seg=10, rings=6, scale=(0.24, 0.3, 0.24))
    cr.done(bevel=0.0, smooth=60)
    nuts = Part(name + '_nuts', 'coconut', R)
    for k in range(5):
        a = k * 1.3 + rnd.uniform(-0.2, 0.2)
        sphere(nuts, tuple(top + Vector((math.cos(a) * 0.2, -0.18 - (k % 2) * 0.08, math.sin(a) * 0.2))), 0.12, seg=10, rings=6)
    nuts.done(bevel=0.0, smooth=60)
    fronds = [Part(name + '_frondA', 'frondA', R), Part(name + '_frondB', 'frondB', R), Part(name + '_frondDry', 'frondDry', R)]
    stems = Part(name + '_stems', 'frondStem', R)
    nf = 9
    for f in range(nf + 2):
        dry = f >= nf
        a = (f * 2 * math.pi / nf + rnd.uniform(-0.25, 0.25)) if not dry else rnd.uniform(0, 6.28)
        e = rnd.uniform(0.35, 0.65) if not dry else -0.9
        L = rnd.uniform(2.6, 3.3) if not dry else 1.8
        N = 12
        q = [top + Vector((0, 0.02, 0))]
        dirs = []
        for i in range(N):
            ee = e - (1.7 if not dry else 0.6) * i / N
            d = Vector((math.cos(ee) * math.cos(a), math.sin(ee), math.cos(ee) * math.sin(a)))
            dirs.append(d)
            q.append(q[-1] + d * (L / N))
        tube_path(stems, [tuple(v) for v in q], 0.03, seg=3)
        part = fronds[2] if dry else fronds[f % 2]
        tl = []
        for i in range(N):
            s = (i + 0.5) / N
            lat = dirs[i].cross(Vector((0, 1, 0)))
            if lat.length < 1e-4:
                continue
            lat.normalize()
            l = 0.62 * math.sin(math.pi * (0.08 + 0.9 * s)) ** 0.8 * (0.7 if dry else 1)
            mid = (q[i] + q[i + 1]) / 2
            for side in (-1, 1):
                tip = mid + lat * side * l + Vector((0, -0.38 * l, 0)) + dirs[i] * 0.18 * l
                tl.append((tuple(q[i]), tuple(q[i + 1]), tuple(tip)))
        tris(part, tl)
    for p in fronds:
        p.done(bevel=0.0, smooth=80, weighted=False)
    stems.done(bevel=0.0, smooth=60)
    return R


# ------------------------------------------------------------------ ghost ship on the horizon (one role)
def ghost():
    rnd = random.Random(9)
    R = mk.root('cove_ghost')
    g = Part('gh_ship', 'ghost', R)
    secs = []
    for k in range(25):
        x = -9.3 + 18.6 * k / 24
        ax = abs(x) - 1.2 + 1.2
        w = W(abs(x)) if abs(x) > 1.2 else 2.2
        hh = H(abs(x)) + (0.9 if x < -4.5 else 0.0)
        secs.append((x, [(w * HW(t / 6) + 0.02, t / 6 * hh) for t in range(7)] + [(-(w * HW(t / 6) + 0.02), t / 6 * hh) for t in range(6, -1, -1)]))
    mk.loft(g, secs, axis='x')
    box(g, (-6.2, 4.2, 0), (4.2, 1.6, 3.4))                              # stern castle
    cyl(g, (8.9, 3.4, 0), (13.5, 5.2, 0), 0.18, 0.08, seg=6)              # bowsprit
    for mx, h in ((-3.5, 13.0), (1.2, 16.0), (5.6, 12.0)):
        cyl(g, (mx, 2.9, 0), (mx, 2.9 + h, 0), 0.28, 0.16, seg=8)
        for y, half in ((0.45, 3.6), (0.8, 2.6)):
            cyl(g, (mx, 2.9 + h * y, -half), (mx, 2.9 + h * y, half), 0.1, seg=6)
    g.done(bevel=0.0, smooth=40)
    sl = Part('gh_sails', 'ghost', R)
    for mx, h in ((-3.5, 13.0), (1.2, 16.0), (5.6, 12.0)):
        for y0, y1, half in ((0.45, 0.78, 3.5), (0.8, 0.98, 2.5)):
            I, J = 8, 6
            holes = {(rnd.randrange(1, I - 1), rnd.randrange(1, J - 1)) for _ in range(4)}
            bottom = [rnd.uniform(0.65, 1.0) for _ in range(I)]
            def pos(i, j, mx=mx, h=h, y0=y0, y1=y1, half=half):
                z = -half + 2 * half * i / I
                v = j / J
                return (mx + 0.35 + 0.6 * math.sin(math.pi * v) * (1 - (z / half) ** 2), 2.9 + h * (y0 + (y1 - y0) * (1 - v)) - 0.1, z)
            grid(I, J, pos, lambda i, j: None if (i, j) in holes or (j + 1) / J > bottom[i] else sl)
    sl.done(bevel=0.0, smooth=70, weighted=False)
    return R


# ------------------------------------------------------------------ pier (world coords, ALPHA's half)
# Cove.js: deck solid x 23..29.9, z 5..7, top 0.55; north pilings carry the rail (z 6.98..7.18),
# the lantern post stands at (23.2, 5.1), a bollard at (29.3, 5.3), a rope coil at (27.6, 5.6),
# a bucket at (25.0, 5.45).
def pier():
    rnd = random.Random(21)
    R = mk.root('cove_pier_w')
    pl = [Part('pr_planks', 'planks', R), Part('pr_planks2', 'planksDark', R)]
    x, k = 23.0, 0
    while x < 31.5:
        w = 0.2 + rnd.uniform(-0.01, 0.01)
        box(pl[k % 2], (x + w / 2, 0.52 + rnd.uniform(-0.006, 0.006), 6.0 + rnd.uniform(-0.03, 0.03)), (w - 0.012, 0.06, 2.0), rot=(rnd.uniform(-0.01, 0.01), rnd.uniform(-0.015, 0.015), 0))
        x += w + 0.016
        k += 1
    for p in pl:
        p.done(bevel=0.006, seg=1)
    tb = Part('pr_timber', 'timber', R)
    for z in (5.25, 6.75):
        box(tb, (27.25, 0.43, z), (8.5, 0.12, 0.12))
    for z in (5.03, 6.97):
        box(tb, (27.25, 0.4, z), (8.5, 0.18, 0.06))
    box(tb, (23.03, 0.4, 6.0), (0.06, 0.18, 1.88))
    for k in range(6):
        px = 23.4 + 1.6 * k
        cyl(tb, (px, -0.4, 4.92), (px, 0.6, 4.92), 0.1, 0.095, seg=10)
        cyl(tb, (px, -0.4, 7.08), (px, 0.56, 7.08), 0.1, 0.095, seg=10)
        box(tb, (px, 0.84, 7.08), (0.11, 0.56, 0.11))                     # rail post on the piling
        box(tb, (px, 0.3, 6.0), (0.08, 0.08, 2.3), rot=(math.atan2(0.42, 2.16), 0, 0))   # cross brace
    box(tb, (27.25, 1.17, 7.08), (8.5, 0.1, 0.14))                         # hand rail
    box(tb, (27.25, 0.82, 7.1), (8.5, 0.06, 0.04))                          # middle rail
    tb.done(bevel=0.008, seg=1)
    al = Part('pr_algae', 'algae', R)
    rp = Part('pr_rope', 'rope', R)
    for k in range(6):
        px = 23.4 + 1.6 * k
        for z in (4.92, 7.08):
            cyl(al, (px, -0.05, z), (px, 0.16 + rnd.uniform(0, 0.1), z), 0.108, seg=10)
            for b in range(5):
                a = rnd.uniform(0, 2 * math.pi)
                sphere(al, (px + math.cos(a) * 0.1, rnd.uniform(0.02, 0.3), z + math.sin(a) * 0.1), 0.025, seg=6, rings=4)
        if k % 2 == 0:
            for j in range(3):
                torus(rp, (px, 0.3 + j * 0.035, 4.92), 0.11, 0.018, axis=(0, 1, 0), seg=14, rseg=4)
    # bollard with a rope loop, a coil of rope, a bucket
    bl = Part('pr_bollard', 'metal', R)
    lathe(bl, [(0.0, 0.0), (0.15, 0.0), (0.13, 0.04), (0.11, 0.24), (0.15, 0.3), (0.15, 0.35), (0.0, 0.35)], (29.3, 0.55, 5.3), (29.3, 1.6, 5.3), seg=16)
    bl.done(bevel=0.0, smooth=40)
    torus(rp, (29.3, 0.72, 5.3), 0.13, 0.025, axis=(0, 1, 0), seg=16, rseg=5)
    tube_path(rp, [(29.43, 0.72, 5.3), (29.6, 0.6, 5.2), (29.9, 0.58, 5.1), (30.4, 0.3, 4.95), (30.8, -0.1, 4.9)], 0.025, seg=5)
    for j in range(4):
        torus(rp, (27.6, 0.585 + j * 0.04, 5.6), 0.28 - j * 0.035, 0.03, axis=(0, 1, 0), seg=20, rseg=5)
    rp.done(bevel=0.0, smooth=50)
    bk = Part('pr_bucket', 'bucket', R)
    lathe(bk, [(0.0, 0.0), (0.13, 0.0), (0.16, 0.3), (0.145, 0.3), (0.12, 0.02), (0.0, 0.02)], (25.0, 0.55, 5.45), (25.0, 1.6, 5.45), seg=14)
    bk.done(bevel=0.0, smooth=40)
    hp = Part('pr_hoops', 'metal', R)
    for t in (0.05, 0.25):
        torus(hp, (25.0, 0.55 + t, 5.45), 0.135 + t * 0.1, 0.01, axis=(0, 1, 0), seg=16, rseg=3)
    # lantern post: square post, an arm, a lantern with four panes under a pyramid roof
    box(tb2 := Part('pr_post', 'timber', R), (23.2, 1.075, 5.1), (0.12, 2.15, 0.12))
    box(tb2, (23.2, 2.13, 5.1), (0.22, 0.04, 0.22))
    tb2.done(bevel=0.006, seg=1)
    for dx in (-0.1, 0.1):
        for dz in (-0.1, 0.1):
            box(hp, (23.2 + dx, 2.32, 5.1 + dz), (0.025, 0.34, 0.025))
    lathe(hp, [(0.0, 0.0), (0.17, 0.0), (0.0, 0.1)], (23.2, 2.49, 5.1), (23.2, 3.0, 5.1), seg=4)
    torus(hp, (23.2, 2.63, 5.1), 0.035, 0.008, axis=(1, 0, 0), seg=10, rseg=3)
    hp.done(bevel=0.0, smooth=40)
    gl = Part('pr_glass', 'win', R)
    box(gl, (23.2, 2.32, 5.1), (0.19, 0.32, 0.19))
    gl.done(bevel=0.0)
    return R


# ------------------------------------------------------------------ campfire (local, fire at the origin)
# Cove.js: stone ring disc r 0.66 h 0.2, the log teepee disc r 0.3 from 0.2 to 0.5, spit posts
# at x +-0.75 (|z| < 0.04, up to 0.95), the bar y 0.87..0.93, the fish |x| < 0.22, y 0.82..0.98.
def campfire():
    rnd = random.Random(5)
    R = mk.root('cove_campfire')
    st = [Part('cf_stone', 'stone', R), Part('cf_stone2', 'stoneDark', R)]
    for k in range(13):
        a = 2 * math.pi * k / 13 + rnd.uniform(-0.08, 0.08)
        r = rnd.uniform(0.13, 0.17)
        blob(st[k % 2], (math.cos(a) * 0.56, r * 0.55, math.sin(a) * 0.56), r, seed=k + 3, sub=2, scale=(1.1, 0.8, 0.95), amp=0.18, flat_bottom=0.0)
    for p in st:
        p.done(bevel=0.0, smooth=40)
    ash = Part('cf_ash', 'ash', R)
    cyl(ash, (0, 0.0, 0), (0, 0.03, 0), 0.46, 0.42, seg=18)
    ash.done(bevel=0.0, smooth=40)
    ch = Part('cf_logs', 'char', R)
    for k in range(6):
        a = k * 1.05 + rnd.uniform(-0.1, 0.1)
        b = (math.cos(a) * 0.38, 0.04, math.sin(a) * 0.38)
        t = (-math.cos(a) * 0.04, 0.56 + rnd.uniform(-0.04, 0.03), -math.sin(a) * 0.04)
        taper_tube(ch, [b, tuple((Vector(b) + Vector(t)) / 2), t], [0.055, 0.05, 0.035], seg=7, rough=0.15, seed=k)
    for k in range(3):   # half-burnt logs lying across the ashes
        a = k * 2.1 + 0.4
        taper_tube(ch, [(math.cos(a) * 0.36, 0.05, math.sin(a) * 0.36), (-math.cos(a) * 0.1, 0.06, -math.sin(a) * 0.1)], [0.06, 0.05], seg=7, rough=0.15, seed=k + 9)
    ch.done(bevel=0.0, smooth=40)
    em = Part('cf_embers', 'ember', R)
    for k in range(14):
        a, r = rnd.uniform(0, 2 * math.pi), rnd.uniform(0.0, 0.3)
        blob(em, (math.cos(a) * r, 0.04, math.sin(a) * r), rnd.uniform(0.03, 0.06), seed=k + 40, sub=1, scale=(1, 0.6, 1), flat_bottom=0.01)
    em.done(bevel=0.0, smooth=40)
    wd = Part('cf_spit', 'timber', R)
    for sx in (-1, 1):
        taper_tube(wd, [(sx * 0.78, 0.0, 0), (sx * 0.76, 0.5, 0), (sx * 0.75, 0.84, 0)], [0.032, 0.03, 0.026], seg=6)
        for dx in (-0.07, 0.07):
            taper_tube(wd, [(sx * 0.75, 0.82, 0), (sx * 0.75 + dx, 0.95, 0)], [0.022, 0.016], seg=5)
    cyl(wd, (-0.86, 0.9, 0), (0.86, 0.9, 0), 0.018, seg=6)
    wd.done(bevel=0.0, smooth=40)
    fs = Part('cf_fish', 'fish', R)
    lathe(fs, [(0.0, -0.2), (0.035, -0.16), (0.065, -0.06), (0.068, 0.04), (0.05, 0.12), (0.02, 0.17), (0.0, 0.18)], (0, 0.9, 0), (1, 0.9, 0), seg=10)
    fs.done(bevel=0.0, smooth=50)
    fn = Part('cf_tail', 'fishDark', R)
    for dy in (-1, 1):
        box(fn, (0.215, 0.9 + dy * 0.035, 0), (0.07, 0.06, 0.01), rot=(0, 0, dy * 0.5))
    box(fn, (0.0, 0.965, 0), (0.12, 0.02, 0.008))
    fn.done(bevel=0.0)
    return R


# ------------------------------------------------------------------ hammock with a napping skeleton (world, ALPHA)
# Shared with Cove.js: A -> B on the ground plan, fabric for t in 0.12..0.88, bottom yb(t), half width hw(t).
HA, HB = Vector((17.1, 0, 17.55)), Vector((20.5, 0, 16.45))
HL = (HB - HA).length
HD = (HB - HA).normalized()
HN = Vector((-HD.z, 0, HD.x))


def ham_v(t):
    return math.sin(math.pi * min(1, max(0, (t - 0.12) / 0.76)))


def ham_p(t, s):
    v = ham_v(t)
    yb = 1.45 - 0.62 * v
    w = 0.24 + 0.14 * v
    return HA + HD * (t * HL) + HN * (s * w) + Vector((0, yb + (0.04 + 0.14 * v) * s * s, 0))


def hammock():
    R = mk.root('cove_hammock_w')
    fab = [Part('hm_cloth', 'sail', R), Part('hm_stripe', 'sailStripe', R)]
    I, J = 30, 10
    for j in range(J):
        part = fab[1 if j in (2, 7) else 0]
        tmp = bmesh.new()
        rows = []
        for i in range(I + 1):
            t = 0.12 + 0.76 * i / I
            rows.append([tmp.verts.new(tuple(ham_p(t, -1 + 2 * (j + q) / J))) for q in (0, 1)])
        for a, b in zip(rows, rows[1:]):
            tmp.faces.new((a[0], b[0], b[1], a[1]))
        mk._merge(part, tmp)
    for p in fab:
        p.done(bevel=0.0, smooth=60, weighted=False)
    rp = Part('hm_rope', 'rope', R)
    for side in (-1, 1):
        tube_path(rp, [tuple(ham_p(0.12 + 0.76 * i / 20, side)) for i in range(21)], 0.018, seg=5)
    trunks = (Vector((16.87, 1.75, 17.72)), Vector((20.74, 1.75, 16.30)))
    for t0, tip, trunk in ((0.12, 0.04, trunks[0]), (0.88, 0.96, trunks[1])):
        c = ham_p(t0, 0)
        cyl(rp, tuple(ham_p(t0, -1.12)), tuple(ham_p(t0, 1.12)), 0.03, seg=8)   # spreader bar
        ring = HA + HD * (tip * HL) + Vector((0, 1.62, 0))
        for k in range(7):
            s = -1 + 2 * k / 6
            tube_path(rp, [tuple(ham_p(t0, s)), tuple(ring)], 0.008, seg=3)
        torus(rp, tuple(ring), 0.04, 0.01, axis=tuple(HD), seg=10, rseg=3)
        tube_path(rp, [tuple(ring), tuple(trunk + (ring - trunk).normalized() * 0.2)], 0.02, seg=5)
        for j in range(3):
            torus(rp, tuple(trunk + Vector((0, (j - 1) * 0.045, 0))), 0.215, 0.02, axis=(0, 1, 0), seg=16, rseg=4)
    rp.done(bevel=0.0, smooth=50)
    # the skeleton lies along the middle, head toward A, a bottle in one hand
    up = Vector((0, 1, 0))
    C = lambda t, s=0.0, h=0.0: ham_p(t, s) + up * (0.04 + h)
    bn = Part('hm_bones', 'bone', R)
    sphere(bn, tuple(C(0.235, 0, 0.1)), 0.11, seg=14, rings=10, scale=(1.0, 1.05, 1.0))
    box(bn, tuple(C(0.205, 0, 0.06)), (0.09, 0.05, 0.12))
    tube_path(bn, [tuple(C(t, 0, 0.03)) for t in (0.265, 0.33, 0.4, 0.47, 0.52)], 0.022, seg=6)
    for k in range(6):
        t = 0.3 + 0.03 * k
        w = 0.13 - 0.008 * k
        for sd in (-1, 1):
            tube_path(bn, [tuple(C(t, 0, 0.03) + HN * (sd * w * math.sin(a)) + up * (0.07 * math.cos(a))) for a in [m * 0.35 for m in range(6)]], 0.013, seg=4)
    blob(bn, tuple(C(0.53, 0, 0.04)), 0.11, seed=3, sub=2, scale=(0.8, 0.45, 1.25), amp=0.12)
    for sd in (-1, 1):
        hip, knee, foot = C(0.54, sd * 0.25, 0.04), C(0.66, sd * 0.3, 0.08), C(0.79, sd * 0.28, 0.03)
        tube_path(bn, [tuple(hip), tuple(knee)], 0.026, seg=6)
        tube_path(bn, [tuple(knee), tuple(foot)], 0.022, seg=6)
        sphere(bn, tuple(knee), 0.035, seg=8, rings=6)
        box(bn, tuple(foot + HD * 0.05 + up * 0.03), (0.06, 0.05, 0.1))
        sh = C(0.305, sd * 0.42, 0.05)
        el = C(0.4, sd * 0.5, 0.03)
        hand = C(0.46, sd * 0.2, 0.09)
        tube_path(bn, [tuple(sh), tuple(el)], 0.022, seg=6)
        tube_path(bn, [tuple(el), tuple(hand)], 0.018, seg=6)
        sphere(bn, tuple(hand), 0.035, seg=8, rings=6, scale=(1.2, 0.6, 1.2))
    bn.done(bevel=0.0, smooth=50)
    dk = Part('hm_dark', 'dark', R)
    for sd in (-1, 1):
        sphere(dk, tuple(C(0.235, sd * 0.12, 0.13) - HD * 0.085), 0.03, seg=8, rings=6)
    dk.done(bevel=0.0, smooth=50)
    ht = Part('hm_hat', 'hat', R)
    hc = C(0.235, 0, 0.2)
    lathe(ht, [(0.0, 0.0), (0.2, 0.0), (0.21, 0.02), (0.1, 0.03), (0.095, 0.13), (0.0, 0.15)], tuple(hc - HD * 0.02), tuple(hc - HD * 0.02 + Vector((0.25, 1, 0.1)).normalized()), seg=3)
    ht.done(bevel=0.0, smooth=20)
    bt = Part('hm_bottle', 'bottle', R)
    b0 = C(0.47, -0.2, 0.06)
    lathe(bt, [(0.0, 0.0), (0.045, 0.0), (0.045, 0.14), (0.016, 0.19), (0.016, 0.24), (0.0, 0.24)], tuple(b0), tuple(b0 + HD), seg=10)
    bt.done(bevel=0.0, smooth=40)
    return R


roots = [ghost(), wreck('cove_bow', True, 11), wreck('cove_stern', False, 12), fallen_mast(), rowboat(), cannon(), barrel(),
         palm('cove_palm_a', 31), palm('cove_palm_b', 32),
         pier(), campfire(), hammock()]
mk.finish_and_export(os.path.abspath(OUT), roots)
if PREV:
    mk.render_preview(PREV, roots, [(35, 25)], size=(700, 500))
print('EXPORTED', OUT)

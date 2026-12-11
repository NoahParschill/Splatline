# DOCKING BAY 7 ships: fighter, shuttle (wings folded) and the cargo hauler.
# Run: blender -b --factory-startup --python tools/blender/hangar.py -- <out.glb> [preview.png]
# Game coordinates of Hangar.js: fighter and shuttle around their own centre (cx, cz = 0), the
# hauler in place (map centre). Every visible shape wraps the collision boxes Hangar.js gives the
# ship (paint lands on the surface), so the sections below are tied to those boxes.
# Roles: hull, hull2 (darker panels), metal, dark, glass, glow (engine light), win (lit windows),
# trim (team colour), trimB (the other team's colour, hauler south flank).
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mk
from mk import Part, box, cyl, lathe, prism, torus, sphere, tube_path, cut, loft, octa, boolean, xform, shear_x_by_y
from mathutils import Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(__file__), '../../assets/models/hangar.glb')
PREV = argv[1] if len(argv) > 1 else None
mk.reset()


def cbox(c, s, rot=(0, 0, 0)):
    p = Part('cut', 'dark'); box(p, c, s, rot); return p.done(weighted=False)


def engine(R, name, ex, ey, z0, z1, r, glow_r, fan=True, axis='z'):
    """Nacelle along +z (front z0 -> exhaust z1): intake lip, body, nozzle petals, fan, glow."""
    if axis == 'z':
        A = lambda t: (ex, ey, z0 + t)
        a, b = (ex, ey, z0), (ex, ey, z1)
    L = z1 - z0
    n = Part(name, 'hull2', R)
    lathe(n, [(r * 0.8, 0), (r * 0.95, 0.02), (r * 1.03, 0.1), (r * 1.04, 0.3), (r * 1.02, L * 0.5), (r * 1.0, L - 0.35), (r * 0.9, L - 0.1), (r * 0.86, L), (r * 0.8, L)],
          a, b, seg=40, closed=True)
    n.done(bevel=0.0, smooth=40)
    ring = Part(name + '_bands', 'metal', R)
    for t in (0.35, L * 0.45, L - 0.4):
        lathe(ring, [(r * 1.0, 0), (r * 1.06, 0.02), (r * 1.06, 0.1), (r * 1.0, 0.12)], A(t), A(t + 0.12), seg=40, closed=True)
    ring.done(bevel=0.0)
    d = Part(name + '_intake', 'dark', R)
    lathe(d, [(r * 0.78, 0), (r * 0.8, 0.0), (r * 0.8, 0.45), (r * 0.25, 0.5), (0.0, 0.42)], A(-0.01), A(0.5), seg=40)
    # nozzle: petals round the exhaust
    for k in range(16):
        ang = k * math.pi / 8
        box(d, (ex + math.cos(ang) * r * 0.78, ey + math.sin(ang) * r * 0.78, z1 + 0.12), (r * 0.26, 0.03, 0.3), rot=(0, 0, ang + math.pi / 2))
    lathe(d, [(r * 0.6, 0), (r * 0.82, 0), (r * 0.82, 0.05), (r * 0.6, 0.05)], A(L - 0.02), A(L + 0.03), seg=40, closed=True)
    d.done(bevel=0.0)
    if fan:
        f = Part(name + '_fan', 'metal', R)
        # the fan sits right behind the lip (the collision box starts there)
        cyl(f, A(-0.02), A(0.14), r * 0.1, r * 0.26, seg=20)
        for k in range(16):
            ang = k * 2 * math.pi / 16
            box(f, (ex + math.cos(ang) * r * 0.48, ey + math.sin(ang) * r * 0.48, z0 + 0.05), (r * 0.62, 0.02, 0.09), rot=(0.4, 0, ang))
        f.done(bevel=0.0)
    g = Part(name + '_glow', 'glow', R)
    cyl(g, A(L + 0.0), A(L + 0.02), glow_r, seg=32)
    g.done(bevel=0.0)


# ------------------------------------------------------------------ fighter (cx = cz = 0)
def fighter():
    R = mk.root('hangar_fighter')
    pod = Part('f_pod', 'hull', R)
    S = [(-3.92, octa(0.12, 1.33, 1.47, 0.04, 0.04)), (-3.8, octa(0.28, 1.1, 1.72, 0.1, 0.1)), (-3.4, octa(0.52, 0.8, 2.0, 0.08, 0.08)),
         (-2.6, octa(0.96, 0.25, 2.3, 0.33, 0.2)), (-2.2, octa(0.98, 0.25, 2.63, 0.34, 0.38)), (1.0, octa(0.99, 0.25, 2.65, 0.34, 0.38)),
         (2.42, octa(0.98, 0.26, 2.62, 0.34, 0.38)), (2.8, octa(0.94, 0.32, 2.32, 0.3, 0.2)), (3.0, octa(0.78, 0.5, 2.1, 0.24, 0.2))]
    loft(pod, S)
    ob = pod.done(bevel=0.02, seg=2, angle=25, smooth=32)
    # panel seams and the side intakes
    cs = [cbox((0, 1.2, z), (2.2, 1.0, 0.025)) for z in (-1.6, 0.2, 1.9)]
    cs += [cbox((sx * 0.99, 1.45, -0.1), (0.1, 0.5, 1.3)) for sx in (-1, 1)]
    cut(ob, *cs)
    v = Part('f_vents', 'dark', R)
    for sx in (-1, 1):
        for i in range(6):
            box(v, (sx * 0.955, 1.25 + i * 0.075, -0.1), (0.04, 0.03, 1.24))
    v.done(bevel=0.0)
    t = Part('f_trim', 'trim', R)
    for sx in (-1, 1):
        box(t, (sx * 0.985, 2.05, 0.4), (0.02, 0.09, 3.6))
    t.done(bevel=0.0)
    sk = Part('f_skid', 'metal', R)
    prism(sk, [(-0.72, 0.0), (0.72, 0.0), (0.72, 0.22), (0.6, 0.3), (-0.6, 0.3), (-0.72, 0.22)], -2.4, 2.6, axis='z')
    for sx in (-1, 1):
        box(sk, (sx * 0.55, 0.05, 0.1), (0.14, 0.1, 5.4))
    sk.done(bevel=0.012, seg=1)
    # canopy: glass dome with a frame, ahead of the wing
    c = Part('f_canopy', 'glass', R)
    sphere(c, (0, 2.48, -1.72), 1.0, seg=32, rings=16, scale=(0.6, 0.47, 1.02))
    c.done(bevel=0.0, smooth=70)
    cf = Part('f_canopyframe', 'metal', R)
    for z in (-2.25, -1.45):
        pts = []
        dz = (z + 1.72) / 1.02
        k = math.sqrt(max(0.0, 1 - dz * dz))
        for i in range(13):
            a = math.pi * i / 12
            pts.append((math.cos(a) * 0.6 * k * 1.02, 2.48 + math.sin(a) * 0.47 * k * 1.02, z))
        tube_path(cf, pts, 0.03, seg=6)
    tube_path(cf, [(0, 2.48 + 0.47 * 1.02 * math.sqrt(1 - ((zz + 1.72) / 1.02) ** 2), zz) for zz in [-2.6 + i * 0.1 for i in range(20)]], 0.028, seg=6)
    cf.done(bevel=0.0)
    # spine fairing up to the wing
    sp = Part('f_spine', 'hull2', R)
    loft(sp, [(-0.75, octa(0.12, 2.45, 2.6, 0.04, 0.05)), (-0.25, octa(0.39, 2.45, 2.98, 0.1, 0.12)), (2.45, octa(0.39, 2.45, 2.98, 0.1, 0.12)), (2.75, octa(0.25, 2.45, 2.8, 0.08, 0.1))])
    sp.done(bevel=0.01, seg=1)
    # wing: thick airfoil plate covering the wing box, flap seams, team panels, tip fins and guns
    w = Part('f_wing', 'hull', R)
    prism(w, [(-1.19, 3.075), (-1.1, 3.24), (-0.6, 3.26), (1.4, 3.24), (1.97, 3.21), (1.97, 2.935), (1.4, 2.92), (-0.6, 2.915), (-1.1, 2.91)], -5.05, 5.05)
    ob = w.done(bevel=0.015, seg=2, angle=20)
    cut(ob, *[cbox((sx * xx, 3.24, 1.45), (0.02, 0.1, 1.2)) for sx in (-1, 1) for xx in (1.2, 3.3, 4.6)], *[cbox((sx * 2.25, 3.25, 1.45), (4.1, 0.04, 0.02)) for sx in (-1, 1)])
    tp = Part('f_wingtrim', 'trim', R)
    for sx in (-1, 1):
        box(tp, (sx * 2.2, 3.262, 0.4), (1.2, 0.012, 2.4))
    tp.done(bevel=0.0)
    fin = Part('f_fins', 'hull2', R)
    for sx in (-1, 1):
        prism(fin, [(0.15, 3.2), (1.97, 3.2), (2.25, 4.65), (1.45, 4.65)], sx * 4.87, sx * 4.98)
    fin.done(bevel=0.012, seg=1)
    gun = Part('f_guns', 'dark', R)
    for sx in (-1, 1):
        x = sx * 5.02
        lathe(gun, [(0.0, 0), (0.1, 0), (0.12, 0.08), (0.12, 0.9), (0.07, 0.95), (0.06, 2.1), (0.075, 2.15), (0.075, 2.35), (0.03, 2.38), (0.0, 2.38)], (x, 3.07, -0.7), (x, 3.07, -3.08), seg=16)
    gun.done(bevel=0.0, smooth=40)
    for sx in (-1, 1):
        ex = sx * 4.3
        engine(R, f'f_engine{sx}', ex, 1.8, -2.08, 2.85, 0.605, 0.44)
        py = Part(f'f_pylon{sx}', 'hull2', R)
        prism(py, [(-0.8, 2.3), (1.6, 2.3), (1.35, 2.96), (-0.45, 2.96)], ex - 0.11, ex + 0.11)
        py.done(bevel=0.02, seg=1)
        lg = Part(f'f_gear{sx}', 'metal', R)
        for dz in (-1.4, 2.0):
            cyl(lg, (ex, 0.06, dz), (ex, 1.26, dz), 0.07, seg=12)
            cyl(lg, (ex, 0.3, dz), (ex, 0.85, dz), 0.1, seg=12)
            cyl(lg, (ex, 0.08, dz), (ex, 0.14, dz), 0.2, 0.17, seg=20)
            cyl(lg, (ex, 0.0, dz), (ex, 0.08, dz), 0.25, seg=20)
            tube_path(lg, [(ex, 0.85, dz), (ex + 0.0, 1.2, dz + (0.35 if dz < 0 else -0.35))], 0.04, seg=8)
        lg.done(bevel=0.0)
    tail = Part('f_tail', 'dark', R)
    lathe(tail, [(0.2, 0), (0.32, 0), (0.32, 0.18), (0.26, 0.22), (0.2, 0.22)], (0, 1.3, 2.95), (0, 1.3, 3.17), seg=24, closed=True)
    tail.done(bevel=0.0)
    tg = Part('f_tailglow', 'glow', R)
    cyl(tg, (0, 1.3, 3.1), (0, 1.3, 3.12), 0.22, seg=24)
    tg.done(bevel=0.0)
    return R


# ------------------------------------------------------------------ shuttle (cx = cz = 0)
M_W = 0.109                      # folded wing slant (x per metre of height)
def wing_x(y):                   # inner face of the folded wing (s = +1)
    return 1.08 + M_W * (y - 2.9)


def shuttle():
    R = mk.root('hangar_shuttle')
    fu = Part('s_fuselage', 'hull', R)
    def sec(ya, xb, yb):
        return [(-1.0, 0.25), (1.0, 0.25), (1.5, 0.65), (1.5, ya), (xb, yb), (-xb, yb), (-1.5, ya), (-1.5, 0.65)]
    loft(fu, [(-4.07, sec(1.5, 1.42, 1.56)), (-3.79, sec(2.45, 1.42, 2.5)), (-3.52, sec(2.45, 1.05, 2.92)), (4.22, sec(2.45, 1.05, 2.92))])
    ob = fu.done(bevel=0.03, seg=2, angle=25, smooth=30)
    cs = [cbox((0, 1.4, z), (3.2, 3.2, 0.03)) for z in (-1.2, 1.6)]
    cs += [cbox((sx * 1.5, 1.35, 0.6), (0.05, 1.5, 0.035)) for sx in (-1, 1)]
    cut(ob, *cs)
    hatch = Part('s_hatch', 'hull2', R)
    box(hatch, (1.505, 1.45, -0.25), (0.02, 1.3, 1.0))
    hatch.done(bevel=0.004, seg=1)
    # windshield: glass band on the slanted top of the nose, with frame bars
    ws = Part('s_windows', 'win', R)
    import mathutils
    ang = math.atan2(2.92 - 2.5, -3.52 + 3.79)
    ws_c = (0, (2.5 + 2.92) / 2 + 0.012, (-3.79 - 3.52) / 2 - 0.01)
    box(ws, ws_c, (1.9, 0.02, math.hypot(0.42, 0.27) * 0.92), rot=(-(math.pi / 2 - ang), 0, 0))
    box(ws, (0, 2.03, -4.075), (2.3, 0.5, 0.02))
    ws.done(bevel=0.0)
    fb = Part('s_winframe', 'metal', R)
    for x in (-0.95, -0.32, 0.32, 0.95):
        box(fb, (x, ws_c[1] + 0.012, ws_c[2]), (0.05, 0.03, math.hypot(0.42, 0.27)), rot=(-(math.pi / 2 - ang), 0, 0))
        box(fb, (x * 1.15, 2.03, -4.085), (0.06, 0.54, 0.03))
    fb.done(bevel=0.0)
    sk = Part('s_skids', 'metal', R)
    prism(sk, [(-1.22, 0.0), (1.22, 0.0), (1.22, 0.2), (1.1, 0.3), (-1.1, 0.3), (-1.22, 0.2)], -3.8, 3.8, axis='z')
    sk.done(bevel=0.015, seg=1)
    eb = Part('s_engineblock', 'hull2', R)
    loft(eb, [(4.15, octa(1.1, 0.2, 2.5, 0.08, 0.08)), (5.45, octa(1.1, 0.2, 2.5, 0.08, 0.08))])
    eb.done(bevel=0.03, seg=2)
    for sx in (-1, 1):
        engine(R, f's_engine{sx}', sx * 0.55, 1.35, 5.3, 5.75, 0.46, 0.38, fan=False)
    # folded wings: slanted plates, hinge blocks under the roots, team stripe
    for sx in (-1, 1):
        wp = Part(f's_wing{sx}', 'hull', R)
        prism(wp, [(-2.6, 2.9), (3.6, 2.9), (3.2, 8.4), (0.6, 8.4)], 1.08, 1.28)
        xform(wp, shear_x_by_y(M_W, 2.9))
        if sx < 0:
            xform(wp, Matrix.Diagonal((-1, 1, 1, 1)))
        wp.done(bevel=0.03, seg=2, angle=25)
        hg = Part(f's_hinge{sx}', 'metal', R)
        prism(hg, [(1.0, 2.86), (1.34, 2.6), (1.34, 2.96), (1.0, 2.96)], -2.3, 3.4, axis='z')
        for z in (-1.6, 0.4, 2.4):
            cyl(hg, (1.0, 2.86, z), (1.0, 2.86, z + 0.5), 0.1, seg=14)
        if sx < 0:
            xform(hg, Matrix.Diagonal((-1, 1, 1, 1)))
        hg.done(bevel=0.01, seg=1)
        st = Part(f's_wingtrim{sx}', 'trim', R)
        y0 = 5.2
        prism(st, [(-1.15, 5.2), (3.38, 5.2), (3.36, 5.7), (-0.88, 5.7)], 1.281, 1.29)
        xform(st, shear_x_by_y(M_W, 2.9))
        if sx < 0:
            xform(st, Matrix.Diagonal((-1, 1, 1, 1)))
        st.done(bevel=0.0)
        tip = Part(f's_wingtip{sx}', 'dark', R)
        box(tip, (wing_x(8.4) + 0.1, 8.43, 1.9), (0.22, 0.06, 2.5))
        if sx < 0:
            xform(tip, Matrix.Diagonal((-1, 1, 1, 1)))
        tip.done(bevel=0.01, seg=1)
    st = Part('s_steps', 'metal', R)
    for i, (y, dz) in enumerate([(0.1, 0.0), (0.22, 0.0)]):
        box(st, (1.68, y + 0.04, -0.3), (0.45 - i * 0.18, 0.08, 1.4))
    st.done(bevel=0.01, seg=1)
    return R


# ------------------------------------------------------------------ hauler (map centre)
def hauler():
    R = mk.root('hangar_hauler')
    # hull: the octagon across (z, y) intersected with the octagon along (x, y); both wrap the five
    # stacked collision layers (2.95 .. 5.4)
    hz = [(-2.93, 2.92), (2.93, 2.92), (3.37, 3.38), (3.63, 3.83), (3.63, 4.57), (3.37, 5.02), (2.93, 5.43), (-2.93, 5.43), (-3.37, 5.02), (-3.63, 4.57), (-3.63, 3.83), (-3.37, 3.38)]
    hx = [(-7.33, 2.92), (7.33, 2.92), (7.78, 3.38), (8.13, 3.83), (8.13, 4.57), (7.78, 5.02), (7.33, 5.43), (-7.33, 5.43), (-7.78, 5.02), (-8.13, 4.57), (-8.13, 3.83), (-7.78, 3.38)]
    a = Part('h_hull', 'hull', R)
    loft(a, [(-8.3, hz), (8.3, hz)], axis='x')
    ob = a.done(weighted=False)
    b = Part('h_hullx', 'hull', R)
    loft(b, [(-3.8, hx), (3.8, hx)])
    obx = b.done(weighted=False)
    boolean(ob, obx, 'INTERSECT')
    cs = [cbox((x, 4.2, 0), (0.04, 3.2, 8.0)) for x in (-5.0, -1.6, 1.8, 5.2)]
    cs += [cbox((0, 3.6, sz * 3.5), (16.6, 0.04, 0.4)) for sz in (-1, 1)]
    cs += [cbox((-0.2, 4.2, sz * 3.63), (4.4, 1.0, 0.08)) for sz in (-1, 1)]       # cargo doors
    cut(ob, *cs)
    for mod in [('bevel', 'BEVEL')]:
        bm = ob.modifiers.new(*mod); bm.width, bm.segments, bm.limit_method = 0.04, 2, 'ANGLE'; bm.angle_limit = math.radians(25); bm.use_clamp_overlap = True; bm.harden_normals = True
    w = ob.modifiers.new('wn', 'WEIGHTED_NORMAL'); w.keep_sharp = True
    dr = Part('h_doors', 'hull2', R)
    for sz in (-1, 1):
        box(dr, (-0.2, 4.2, sz * 3.6), (4.3, 0.95, 0.04))
        for i in range(4):
            box(dr, (-2.0 + i * 1.2, 4.2, sz * 3.625), (0.05, 0.9, 0.02))
    dr.done(bevel=0.005, seg=1)
    tr = Part('h_trimA', 'trim', R)
    box(tr, (0, 3.73, 3.552), (12.0, 0.2, 0.02), rot=(-0.95, 0, 0))
    tr.done(bevel=0.0)
    tr = Part('h_trimB', 'trimB', R)
    box(tr, (0, 3.73, -3.552), (12.0, 0.2, 0.02), rot=(0.95, 0, 0))
    tr.done(bevel=0.0)
    # deck and bridge
    dk = Part('h_deck', 'hull2', R)
    loft(dk, [(-6.06, [(-2.26, 5.38), (2.26, 5.38), (2.26, 5.78), (2.1, 5.93), (-2.1, 5.93), (-2.26, 5.78)]), (5.06, [(-2.26, 5.38), (2.26, 5.38), (2.26, 5.78), (2.1, 5.93), (-2.1, 5.93), (-2.26, 5.78)])], axis='x')
    dk.done(bevel=0.02, seg=1)
    br = Part('h_bridge', 'hull', R)
    sec = [(-1.56, 5.88), (1.56, 5.88), (1.56, 7.05), (1.25, 7.48), (-1.25, 7.48), (-1.56, 7.05)]
    loft(br, [(3.83, sec), (6.6, sec), (7.02, [(-1.4, 5.88), (1.4, 5.88), (1.4, 6.55), (1.0, 7.0), (-1.0, 7.0), (-1.4, 6.55)])], axis='x')
    ob = br.done(bevel=0.03, seg=2, angle=25)
    wn = Part('h_bridgewin', 'win', R)
    box(wn, (6.83, 6.78, 0), (0.02, 0.38, 2.5), rot=(0, 0, -0.85))
    for sz in (-1, 1):
        box(wn, (5.4, 6.85, sz * 1.565), (2.2, 0.3, 0.02))
    wn.done(bevel=0.0)
    # engines at the back end (x -10 .. -8), along -x
    for sz in (-1, 1):
        z = sz * 2.0
        e = Part(f'h_eng{sz}', 'hull2', R)
        lathe(e, [(0.0, 0), (1.12, 0), (1.18, 0.3), (1.26, 1.2), (1.26, 2.2), (1.2, 2.5), (1.12, 2.6), (0.0, 2.6)], (-7.5, 4.2, z), (-10.1, 4.2, z), seg=40)
        e.done(bevel=0.0, smooth=40)
        rg = Part(f'h_engring{sz}', 'metal', R)
        for t in (0.6, 1.6, 2.35):
            lathe(rg, [(1.2, 0), (1.31, 0.03), (1.31, 0.15), (1.2, 0.18)], (-7.5 - t, 4.2, z), (-7.68 - t, 4.2, z), seg=40, closed=True)
        rg.done(bevel=0.0)
        nz = Part(f'h_nozzle{sz}', 'dark', R)
        lathe(nz, [(0.9, 0), (1.12, 0), (1.0, 0.45), (0.86, 0.5), (0.8, 0.45)], (-10.05, 4.2, z), (-10.55, 4.2, z), seg=40, closed=True)
        nz.done(bevel=0.0, smooth=40)
        gl = Part(f'h_glow{sz}', 'glow', R)
        cyl(gl, (-10.1, 4.2, z), (-10.12, 4.2, z), 0.95, seg=40)
        gl.done(bevel=0.0)
    # landing struts (round collision r 0.21 at the four corners) with hydraulics and feet
    st = Part('h_struts', 'metal', R)
    for x, z in [(5.6, 2.5), (-5.6, -2.5), (-5.6, 2.5), (5.6, -2.5)]:
        cyl(st, (x, 0.12, z), (x, 2.96, z), 0.235, seg=20)
        cyl(st, (x, 0.12, z), (x, 1.3, z), 0.31, seg=20)
        cyl(st, (x, 1.3, z), (x, 1.38, z), 0.33, 0.29, seg=20)
        cyl(st, (x, 0.0, z), (x, 0.14, z), 0.62, 0.55, seg=28)
        box(st, (x, 2.85, z), (0.8, 0.24, 0.8))
        for k in (-1, 1):
            tube_path(st, [(x + k * 0.32, 0.6, z), (x + k * 0.34, 2.75, z)], 0.06, seg=8)
    st.done(bevel=0.0)
    bel = Part('h_belly', 'dark', R)
    box(bel, (0, 2.9, 0), (6.0, 0.04, 3.2))
    for x in (-2.0, 0.0, 2.0):
        box(bel, (x, 2.885, 0), (0.06, 0.02, 3.0))
    bel.done(bevel=0.0)
    # greebles on the deck
    g = Part('h_greebles', 'metal', R)
    import random
    rnd = random.Random(31)
    for i in range(30):
        x, z = -5.6 + rnd.random() * 10.2, (rnd.random() - 0.5) * 3.6
        w, d, h = 0.3 + rnd.random() * 0.8, 0.25 + rnd.random() * 0.55, 0.08 + rnd.random() * 0.32
        if 3.6 < x < 7.1 and abs(z) < 1.7:
            continue
        box(g, (x, 5.93 + h / 2, z), (w, h, d))
    for z in (-1.6, 1.6):
        tube_path(g, [(-5.8, 6.06, z), (3.4, 6.06, z)], 0.07, seg=10)
    cyl(g, (-3.4, 5.93, 0.4), (-3.4, 6.6, 0.4), 0.06, seg=10)
    lathe(g, [(0.0, 0), (0.55, 0.08), (0.62, 0.2), (0.58, 0.22), (0.0, 0.14)], (-3.4, 6.55, 0.4), (-3.4, 6.85, 0.4), seg=28)
    cyl(g, (5.0, 7.48, 0.6), (5.0, 8.4, 0.6), 0.04, seg=8)
    g.done(bevel=0.008, seg=1)
    return R


# ------------------------------------------------------------------ cargo (local: origin on the floor)
# Fuel drum: Hangar.js disc r 0.39, h 1.05. Rolling hoops and chimes stand 0.02 proud.
def drum():
    R = mk.root('hangar_drum')
    b = Part('d_body', 'body', R)
    lathe(b, [(0.0, 0.03), (0.385, 0.03), (0.39, 0.05), (0.39, 1.0), (0.385, 1.02), (0.0, 1.02)], (0, 0, 0), (0, 1, 0), seg=32)
    b.done(bevel=0.0, smooth=40)
    m = Part('d_metal', 'metal', R)
    for y in (0.0, 1.0):   # chimes: rolled rims at both ends
        lathe(m, [(0.37, 0), (0.405, 0), (0.41, 0.025), (0.405, 0.05), (0.37, 0.05)], (0, y, 0), (0, y + 1, 0), seg=32, closed=True)
    for y in (0.34, 0.68):   # rolling hoops
        torus(m, (0, y, 0), 0.392, 0.018, axis=(0, 1, 0), seg=40, rseg=6)
    for x, r in ((0.2, 0.055), (-0.22, 0.035)):   # bungs in the lid
        cyl(m, (x, 1.02, 0.05), (x, 1.045, 0.05), r, seg=14)
        cyl(m, (x, 1.045, 0.05), (x, 1.055, 0.05), r * 0.6, seg=6)
    m.done(bevel=0.0, smooth=40)
    bd = Part('d_band', 'band', R)
    lathe(bd, [(0.391, 0.0), (0.391, 0.12)], (0, 0.36, 0), (0, 1.36, 0), seg=32)
    bd.done(bevel=0.0, smooth=40)
    return R


# Tool cart: Hangar.js box x0..x1, z0..z1, 0..1.0 with a handle on top up to 1.12. Wheels and
# frame stay inside the footprint, the chest of drawers fills it from 0.42 to 1.0.
def cart(name, L, W):
    R = mk.root(name)
    hx, hz = L / 2, W / 2
    fr = Part(name + '_frame', 'dark', R)
    box(fr, (0, 0.33, 0), (L - 0.04, 0.1, W - 0.04))
    box(fr, (0, 0.18, 0), (L - 0.1, 0.2, W - 0.36))   # undercarriage between the wheels
    for sx in (-1, 1):
        for sz in (-1, 1):
            box(fr, (sx * (hx - 0.25), 0.22, sz * (hz - 0.2)), (0.08, 0.14, 0.08))   # wheel forks
    fr.done(bevel=0.012, seg=1)
    tr = Part(name + '_tire', 'tire', R)
    hb = Part(name + '_hub', 'metal', R)
    for sx in (-1, 1):
        for sz in (-1, 1):
            c = (sx * (hx - 0.25), 0.17, sz * (hz - 0.13))
            lathe(tr, [(0.1, -0.05), (0.15, -0.05), (0.17, -0.03), (0.17, 0.03), (0.15, 0.05), (0.1, 0.05)], (c[0], c[1], c[2] - 0.0), (c[0], c[1], c[2] + 1), seg=20, closed=True)
            cyl(hb, (c[0], c[1], c[2] - 0.055), (c[0], c[1], c[2] + 0.055), 0.1, seg=14)
    tr.done(bevel=0.0, smooth=40)
    body = Part(name + '_body', 'body', R)
    box(body, (0, 0.71, 0), (L - 0.02, 0.58, W - 0.02))
    ob = body.done(bevel=0.02, seg=2)
    nd = max(2, round(L / 0.6))
    cut(ob, *[cbox((-hx + L * (i + 0.5) / nd, 0.71, sz * hz), (L / nd - 0.06, 0.5, 0.03)) for i in range(nd) for sz in (-1, 1)])
    dr = Part(name + '_drawers', 'body2', R)
    for i in range(nd):
        x = -hx + L * (i + 0.5) / nd
        for sz in (-1, 1):
            for j, (y, h) in enumerate(((0.56, 0.2), (0.8, 0.22))):
                box(dr, (x, y, sz * (hz - 0.012)), (L / nd - 0.08, h - 0.03, 0.02))
    dr.done(bevel=0.004, seg=1)
    hd = Part(name + '_handles', 'metal', R)
    for i in range(nd):
        x = -hx + L * (i + 0.5) / nd
        for sz in (-1, 1):
            for y in (0.6, 0.86):
                cyl(hd, (x - 0.12, y, sz * (hz + 0.0)), (x + 0.12, y, sz * (hz + 0.0)), 0.012, seg=6)
    # push handle on top at the -x end (Hangar.js: x0+0.1..x0+0.5, z0+0.1..z0+0.5, 1.0..1.12)
    box(hd, (-hx + 0.3, 1.06, -hz + 0.3), (0.4, 0.12, 0.4))
    hd.done(bevel=0.01, seg=1)
    tp = Part(name + '_top', 'dark', R)
    box(tp, (0, 1.0, 0), (L - 0.02, 0.012, W - 0.02))
    tp.done(bevel=0.0)
    return R


# Cargo container lying along x (4.4 x 2.2 x 2.6): corrugated walls flush with the hitbox faces,
# yellow corner posts, rails, doors with locking bars at the +x end.
def container():
    R = mk.root('hangar_container')
    L, W, H = 4.4, 2.2, 2.6
    hx, hz = L / 2, W / 2
    core = Part('ct_core', 'ribs', R)
    box(core, (0, H / 2, 0), (L - 0.04, H - 0.04, W - 0.08))
    core.done(bevel=0.0)
    rb = Part('ct_ribs', 'ribs', R)
    n = int((L - 0.3) / 0.28)
    for i in range(n):
        x = -hx + 0.15 + (i + 0.5) * (L - 0.3) / n
        for sz in (-1, 1):
            box(rb, (x, H / 2, sz * (hz - 0.02)), (0.13, H - 0.28, 0.04))
    for i in range(7):   # roof dents
        box(rb, (-hx + 0.3 + i * (L - 0.6) / 6, H - 0.02, 0), (0.3, 0.02, W - 0.3))
    rb.done(bevel=0.008, seg=1)
    po = Part('ct_posts', 'post', R)
    for sx in (-1, 1):
        for sz in (-1, 1):
            box(po, (sx * (hx - 0.08), H / 2, sz * (hz - 0.08)), (0.16, H, 0.16))
    for y in (0.07, H - 0.07):
        for sz in (-1, 1):
            box(po, (0, y, sz * (hz - 0.07)), (L - 0.2, 0.14, 0.14))
        for sx in (-1, 1):
            box(po, (sx * (hx - 0.07), y, 0), (0.14, 0.14, W - 0.2))
    po.done(bevel=0.01, seg=1)
    cc = Part('ct_castings', 'metal', R)
    for sx in (-1, 1):
        for sz in (-1, 1):
            for y in (0.09, H - 0.09):
                box(cc, (sx * (hx - 0.09), y, sz * (hz - 0.09)), (0.18, 0.18, 0.18))
    cc.done(bevel=0.01, seg=1)
    dr = Part('ct_doors', 'ribs', R)
    for sz in (-1, 1):
        for k in range(4):
            box(dr, (hx - 0.02, H / 2, sz * (0.08 + k * 0.24 + 0.12)), (0.04, H - 0.32, 0.18))
    dr.done(bevel=0.006, seg=1)
    lb = Part('ct_bars', 'metal', R)
    for z in (-0.75, -0.3, 0.3, 0.75):
        cyl(lb, (hx + 0.0, 0.2, z), (hx + 0.0, H - 0.2, z), 0.022, seg=8)
        for y in (0.45, H - 0.45):
            box(lb, (hx + 0.0, y, z), (0.03, 0.1, 0.09))
        box(lb, (hx + 0.0, 1.2, z + 0.12), (0.03, 0.05, 0.26))
    lb.done(bevel=0.0, smooth=40)
    return R


roots = [fighter(), shuttle(), hauler(), drum(), cart('hangar_cart_s', 1.8, 1.0), cart('hangar_cart_l', 2.6, 1.6), container()]
mk.finish_and_export(os.path.abspath(OUT), roots)
if PREV:
    mk.render_preview(PREV, roots, [(60, 18), (230, 25)], size=(1000, 600))
print('EXPORTED', OUT)

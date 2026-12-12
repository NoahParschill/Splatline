# DOCKING BAY 7 ships: fighter, shuttle (wings folded) and the cargo hauler.
# Run: blender -b --factory-startup --python tools/blender/hangar.py -- <out.glb> [preview.png]
# Game coordinates of Hangar.js: fighter and shuttle around their own centre (cx, cz = 0), the
# hauler in place (map centre). Every visible shape wraps the collision boxes Hangar.js gives the
# ship (paint lands on the surface), so the sections below are tied to those boxes.
# Roles: hull, hull2 (darker panels), metal, dark, glass, glow (engine light), win (lit windows),
# trim (team colour), trimB (the other team's colour, hauler south flank).
import sys, os, math, random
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
# X-wing-inspired rebel fighter: long octagonal fuselage, four S-foils in an X, four engine
# nacelles with intake fans and glowing exhausts, astromech dome, canopy, four wingtip cannons.
# The fuselage keeps the old loft sections (and therefore the pod hitboxes in Hangar.js), while the
# wings and engines stay inside the old overall footprint (x +-5.1, z -3.92 .. 3.17).
def wing_section(zc, hc, yc, ht):
    return [(z + zc, y) for z, y in octa(hc, yc - ht, yc + ht, 0.05, 0.03)]


def wing_y_at(stations, x):
    for (xa, _, _, ya, _), (xb, _, _, yb, _) in zip(stations, stations[1:]):
        if xa <= x <= xb:
            t = (x - xa) / (xb - xa)
            return ya + (yb - ya) * t
    return stations[-1][3]


W_UP = [(0.85, -0.10, 1.78, 2.50, 0.10), (2.35, -0.20, 1.66, 2.92, 0.09),
        (3.70, -0.34, 1.44, 3.40, 0.08), (5.05, -0.52, 1.12, 3.92, 0.07)]
W_LO = [(0.85, -0.10, 1.78, 1.62, 0.10), (2.35, -0.20, 1.66, 1.28, 0.09),
        (3.70, -0.34, 1.44, 0.92, 0.08), (5.05, -0.52, 1.12, 0.62, 0.07)]


def fighter():
    R = mk.root('hangar_fighter')
    pod = Part('f_pod', 'hull', R)
    S = [(-3.92, octa(0.12, 1.33, 1.47, 0.04, 0.04)), (-3.8, octa(0.28, 1.1, 1.72, 0.1, 0.1)), (-3.4, octa(0.52, 0.8, 2.0, 0.08, 0.08)),
         (-2.6, octa(0.96, 0.25, 2.3, 0.33, 0.2)), (-2.2, octa(0.98, 0.25, 2.63, 0.34, 0.38)), (1.0, octa(0.99, 0.25, 2.65, 0.34, 0.38)),
         (2.42, octa(0.98, 0.26, 2.62, 0.34, 0.38)), (2.8, octa(0.94, 0.32, 2.32, 0.3, 0.2)), (3.0, octa(0.78, 0.5, 2.1, 0.24, 0.2))]
    loft(pod, S)
    ob = pod.done(bevel=0.02, seg=2, angle=25, smooth=32)
    # panel seams along the long fuselage (the old cut recipe)
    cs = [cbox((0, 1.2, z), (2.2, 1.0, 0.025)) for z in (-1.6, 0.2, 1.9)]
    cs += [cbox((sx * 0.99, 1.45, -0.1), (0.1, 0.5, 1.3)) for sx in (-1, 1)]
    cut(ob, *cs)
    v = Part('f_vents', 'dark', R)
    for sx in (-1, 1):
        for i in range(6):
            box(v, (sx * 0.955, 1.25 + i * 0.075, -0.1), (0.04, 0.03, 1.24))
    # small side intakes / greeble strips just behind the canopy
    for sx in (-1, 1):
        box(v, (sx * 0.86, 2.05, -0.35), (0.03, 0.16, 0.8))
        box(v, (sx * 0.86, 1.25, 1.45), (0.03, 0.12, 0.5))
    v.done(bevel=0.0)

    # ---------------- four S-foils, one plate each, arranged in an X
    for wi, stations in enumerate((W_UP, W_LO)):
        for sx in (-1, 1):
            w = Part(f'f_wing{wi}{sx}', 'hull', R)
            secs = [(sx * x, wing_section(zc, hc, yc, ht)) for x, zc, hc, yc, ht in stations]
            if sx < 0:
                secs.reverse()
            loft(w, secs, axis='x')
            w.done(bevel=0.012, seg=2, angle=25)

            # leading and trailing edge trim (darker, so the X reads from the front too)
            le = Part(f'f_wingle{wi}{sx}', 'hull2', R)
            tube_path(le, [(sx * x, yc + ht * 0.2, zc - hc) for x, zc, hc, yc, ht in stations], 0.035, seg=8)
            le.done(bevel=0.0)
            te = Part(f'f_wingte{wi}{sx}', 'dark', R)
            tube_path(te, [(sx * x, yc, zc + hc - 0.02) for x, zc, hc, yc, ht in stations], 0.025, seg=6)
            te.done(bevel=0.0)

            # raised hull2 panels and a dark chord-wise seam on the upper surface
            pn = Part(f'f_wingpan{wi}{sx}', 'hull2', R)
            for x, zc, hc, yc, ht in stations[1:3]:
                box(pn, (sx * x, yc + ht - 0.004, zc + 0.05), (0.52, 0.02, hc * 0.9))
            seam = Part(f'f_wingseam{wi}{sx}', 'dark', R)
            for x in (2.95, 4.15):
                y = wing_y_at(stations, x)
                box(seam, (sx * x, y + 0.055, -0.28), (0.028, 0.012, 1.25))
            seam.done(bevel=0.0)
            pn.done(bevel=0.004, seg=1)

            # team stripe close to the tip (glow material via the trim role)
            tr = Part(f'f_wingtrim{wi}{sx}', 'trim', R)
            y = wing_y_at(stations, 4.55)
            box(tr, (sx * 4.55, y + 0.072, -0.35), (0.62, 0.02, 0.78))
            tr.done(bevel=0.0)

    # ---------------- four wingtip laser cannons
    guns = Part('f_guns', 'dark', R)
    gring = Part('f_gunrings', 'metal', R)
    gtip = Part('f_guntips', 'trim', R)
    for sx in (-1, 1):
        for yc, zc in ((3.92, -0.52), (0.62, -0.52)):
            x = sx * 5.02
            z0, z1 = -1.05, -3.02
            lathe(guns, [(0.0, 0), (0.08, 0), (0.09, 0.08), (0.085, 0.3), (0.07, 0.55), (0.07, 1.6),
                         (0.085, 1.72), (0.085, 1.9), (0.0, 1.92)], (x, yc, z0), (x, yc, z1), seg=16)
            for t in (0.45, 1.05, 1.6):
                lathe(gring, [(0.075, 0), (0.105, 0.02), (0.105, 0.08), (0.075, 0.1)],
                      (x, yc, z0 - t), (x, yc, z0 - t - 0.1), seg=16, closed=True)
            cyl(gtip, (x, yc, z1), (x, yc, z1 - 0.12), 0.058, seg=12)
            cyl(gtip, (x, yc, z1 - 0.12), (x, yc, z1 - 0.17), 0.032, seg=12)
            box(gring, (x, yc - 0.16, -0.88), (0.16, 0.12, 0.34))
    guns.done(bevel=0.0, smooth=40)
    gring.done(bevel=0.0)
    gtip.done(bevel=0.0)

    # ---------------- four engine nacelles at the wing roots (X-wing layout)
    for sx in (-1, 1):
        for ey in (2.50, 1.62):
            engine(R, f'f_eng{sx}_{int(ey * 100)}', sx * 1.55, ey, -1.55, 2.65, 0.46, 0.35)
    # little fairings where each nacelle meets its S-foil
    fa = Part('f_engfair', 'hull2', R)
    for sx in (-1, 1):
        for ey in (2.50, 1.62):
            box(fa, (sx * 1.55, ey + (0.42 if ey > 2 else -0.42), 0.45), (0.55, 0.16, 2.6))
    fa.done(bevel=0.02, seg=1)

    # ---------------- astromech dome behind the cockpit
    db = Part('f_droidbase', 'hull2', R)
    cyl(db, (0, 2.54, 0.35), (0, 2.66, 0.35), 0.36, seg=24)
    db.done(bevel=0.0, smooth=40)
    dr = Part('f_droid', 'hull', R)
    sphere(dr, (0, 2.73, 0.35), 0.41, seg=24, rings=12)
    dr.done(bevel=0.0, smooth=60)
    dm = Part('f_droidmetal', 'metal', R)
    lathe(dm, [(0.34, 0), (0.44, 0), (0.44, 0.05), (0.34, 0.07)], (0, 2.68, 0.35), (0, 2.76, 0.35), seg=28, closed=True)
    dm.done(bevel=0.0, smooth=40)
    de = Part('f_droideye', 'dark', R)
    sphere(de, (0, 2.87, 0.01), 0.078, seg=12, rings=8)
    de.done(bevel=0.0, smooth=50)
    dp = Part('f_droidpanels', 'dark', R)
    for z in (0.18, 0.52):
        box(dp, (0, 2.84, z), (0.16, 0.02, 0.12))
    dp.done(bevel=0.0)
    dt = Part('f_droidtrim', 'trim', R)
    box(dt, (0, 2.99, 0.35), (0.07, 0.1, 0.18))
    dt.done(bevel=0.0)

    # ---------------- cockpit canopy (glass bubble + metal frames)
    c = Part('f_canopy', 'glass', R)
    sphere(c, (0, 2.58, -1.6), 1.0, seg=28, rings=14, scale=(0.52, 0.42, 1.05))
    c.done(bevel=0.0, smooth=70)
    cf = Part('f_canopyframe', 'metal', R)
    for z in (-2.35, -1.75, -1.05):
        dz = (z + 1.6) / 1.05
        k = math.sqrt(max(0.0, 1 - dz * dz))
        pts = []
        for i in range(13):
            a = math.pi * i / 12
            pts.append((math.cos(a) * 0.52 * k, 2.58 + math.sin(a) * 0.42 * k, z))
        tube_path(cf, pts, 0.028, seg=6)
    tube_path(cf, [(0, 2.58 + 0.42 * math.sqrt(max(0.0, 1 - ((zz + 1.6) / 1.05) ** 2)), zz)
                   for zz in [-2.52 + i * 0.08 for i in range(22)]], 0.026, seg=6)
    for sx in (-1, 1):
        box(cf, (sx * 0.54, 2.52, -1.6), (0.05, 0.08, 1.95))
    cf.done(bevel=0.0)

    # ---------------- spine fairing and tail
    sp = Part('f_spine', 'hull2', R)
    loft(sp, [(-0.9, octa(0.20, 2.58, 2.72, 0.04, 0.04)), (2.55, octa(0.20, 2.58, 2.72, 0.04, 0.04))])
    sp.done(bevel=0.01, seg=1)
    tail = Part('f_tail', 'dark', R)
    lathe(tail, [(0.2, 0), (0.32, 0), (0.32, 0.18), (0.26, 0.22), (0.2, 0.22)], (0, 1.3, 2.95), (0, 1.3, 3.17), seg=24, closed=True)
    tail.done(bevel=0.0)
    tg = Part('f_tailvent', 'dark', R)
    cyl(tg, (0, 1.3, 3.17), (0, 1.3, 3.185), 0.15, seg=24)
    tg.done(bevel=0.0)
    tring = Part('f_tailring', 'metal', R)
    lathe(tring, [(0.15, 0), (0.22, 0), (0.22, 0.03), (0.15, 0.04)], (0, 1.3, 3.17), (0, 1.3, 3.21), seg=24, closed=True)
    tring.done(bevel=0.0, smooth=40)
    # a couple of hull2 panels on the spine / tail
    tp = Part('f_panels', 'hull2', R)
    for z in (-0.2, 1.2, 2.2):
        box(tp, (0, 2.73, z), (0.34, 0.02, 0.55))
    tp.done(bevel=0.004, seg=1)

    # ---------------- landing gear: nose wheel plus two main legs under the engines
    lg = Part('f_gear', 'metal', R)
    for x, z, top in ((0.0, -2.9, 1.25), (1.55, 1.75, 1.18), (-1.55, 1.75, 1.18)):
        cyl(lg, (x, 0.07, z), (x, top, z), 0.075, seg=12)
        cyl(lg, (x, 0.05, z), (x, 0.16, z), 0.18, 0.23, seg=18)
        cyl(lg, (x, top - 0.3, z), (x, top, z), 0.12, 0.09, seg=14)
    for sx in (-1, 1):
        tube_path(lg, [(sx * 0.15, 0.9, -2.9), (sx * 0.55, 1.05, -2.45)], 0.035, seg=6)
        tube_path(lg, [(sx * 1.55, 0.85, 1.75), (sx * 1.1, 1.05, 2.25)], 0.035, seg=6)
    lg.done(bevel=0.0)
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
    box(hatch, (-1.505, 1.45, -0.25), (0.02, 1.3, 1.0))
    box(hatch, (0, 2.925, 1.9), (1.3, 0.02, 2.2))
    hatch.done(bevel=0.004, seg=1)

    # ---------------- cockpit: three lit panes on the slanted nose + side windows
    ang = math.atan2(2.92 - 2.5, -3.52 + 3.79)
    ws = Part('s_windows', 'win', R)
    ws_rot = (-math.atan((2.92 - 2.5) / (-3.52 + 3.79)), 0, 0)   # plate lies on the slanted nose
    ws_c = (0, (2.5 + 2.92) / 2 + 0.005, (-3.79 - 3.52) / 2 - 0.008)
    for x in (-0.62, 0.0, 0.62):
        box(ws, (x, ws_c[1], ws_c[2]), (0.54, 0.02, math.hypot(0.42, 0.27) * 0.74), rot=ws_rot)
    box(ws, (0, 2.94, -3.15), (0.7, 0.015, 0.62))
    for sx in (-1, 1):
        box(ws, (sx * 1.508, 2.15, -3.02), (0.015, 0.3, 0.52))
    ws.done(bevel=0.0)
    fb = Part('s_winframe', 'metal', R)
    for x in (-0.93, -0.31, 0.31, 0.93):
        box(fb, (x, ws_c[1], ws_c[2]), (0.05, 0.03, math.hypot(0.42, 0.27)), rot=ws_rot)
    for dy in (-0.26, 0.26):
        box(fb, (0, ws_c[1] + dy * 0.841, ws_c[2] + dy * 0.541), (1.92, 0.03, 0.04), rot=ws_rot)
    for sx in (-1, 1):
        box(fb, (sx * 1.51, 2.15, -3.02), (0.03, 0.38, 0.62))
        box(fb, (sx * 1.51, 1.96, -3.02), (0.03, 0.04, 0.62))
    fb.done(bevel=0.0)
    # chin sensor / nose plate
    ch = Part('s_chin', 'hull2', R)
    prism(ch, [(-4.08, 0.25), (-3.55, 0.25), (-3.42, 0.55), (-3.95, 0.55)], -1.02, 1.02, axis='x')
    ch.done(bevel=0.01, seg=1)
    ns = Part('s_nose', 'metal', R)
    cyl(ns, (0, 1.05, -4.02), (0, 1.05, -4.16), 0.18, 0.12, seg=16)
    for sx in (-1, 1):
        box(ns, (sx * 0.55, 0.7, -3.98), (0.22, 0.12, 0.12))
    ns.done(bevel=0.0)
    # pointed prow under the windshield: kills the boxy slab nose
    pw = Part('s_prow', 'hull', R)
    loft(pw, [(-4.16, octa(0.24, 1.48, 1.82, 0.05, 0.05)),
              (-4.02, octa(0.78, 1.34, 2.14, 0.18, 0.12)),
              (-3.82, octa(1.08, 1.28, 2.30, 0.24, 0.16))], axis='z')
    pw.done(bevel=0.02, seg=2, angle=25)
    pd = Part('s_prowdark', 'dark', R)
    box(pd, (0, 1.34, -4.04), (1.3, 0.06, 0.22))
    pd.done(bevel=0.0)
    pt = Part('s_prowtip', 'metal', R)
    sphere(pt, (0, 1.65, -4.15), 0.08, seg=10, rings=6)
    pt.done(bevel=0.0, smooth=40)
    ch = Part('s_cheek', 'hull2', R)
    for sx in (-1, 1):
        box(ch, (sx * 1.46, 1.6, -3.55), (0.12, 0.9, 1.0))
    ch.done(bevel=0.008, seg=1)

    # ---------------- skids, engine block, rear ramp
    sk = Part('s_skids', 'metal', R)
    prism(sk, [(-1.22, 0.0), (1.22, 0.0), (1.22, 0.2), (1.1, 0.3), (-1.1, 0.3), (-1.22, 0.2)], -3.8, 3.8, axis='z')
    sk.done(bevel=0.015, seg=1)
    eb = Part('s_engineblock', 'hull2', R)
    loft(eb, [(4.15, octa(1.1, 0.2, 2.5, 0.08, 0.08)), (5.45, octa(1.1, 0.2, 2.5, 0.08, 0.08))])
    eb.done(bevel=0.03, seg=2)
    # engine block greebles: side vents and a pair of fairings
    eg = Part('s_engblockgreeble', 'metal', R)
    for sx in (-1, 1):
        for i in range(4):
            box(eg, (sx * 1.105, 1.15 + i * 0.26, 4.8), (0.03, 0.14, 0.9))
        box(eg, (sx * 1.0, 2.45, 4.8), (0.18, 0.08, 1.0))
    eg.done(bevel=0.0)
    # rear ramp on the engine block's rear face
    rp = Part('s_ramp', 'dark', R)
    box(rp, (0, 0.72, 5.46), (1.65, 0.72, 0.04))
    rp.done(bevel=0.0)
    rf = Part('s_rampframe', 'metal', R)
    box(rf, (0, 0.35, 5.47), (1.75, 0.08, 0.05))
    for x in (-0.84, 0.84):
        box(rf, (x, 0.72, 5.47), (0.06, 0.8, 0.05))
    for y in (0.5, 0.7, 0.9):
        box(rf, (0, y, 5.475), (1.6, 0.03, 0.03))
    rf.done(bevel=0.0)
    for sx in (-1, 1):
        engine(R, f's_engine{sx}', sx * 0.55, 1.35, 5.28, 5.78, 0.5, 0.55, fan=False)
        sh = Part(f's_engshroud{sx}', 'metal', R)
        lathe(sh, [(0.48, 0), (0.58, 0), (0.58, 0.08), (0.48, 0.1)], (sx * 0.55, 1.35, 5.26), (sx * 0.55, 1.35, 5.36), seg=28, closed=True)
        sh.done(bevel=0.0, smooth=40)

    # ---------------- the tall central fin (the Lambda silhouette from the front)
    fin = Part('s_fin', 'hull', R)
    prism(fin, [(0.7, 2.55), (4.35, 2.55), (4.1, 7.6), (3.55, 9.4), (1.55, 9.4), (0.95, 8.0)], -0.22, 0.22)
    fin.done(bevel=0.02, seg=2, angle=20)
    fp = Part('s_finpan', 'hull2', R)
    for sy in (-1, 1):
        for y, z0, z1 in ((3.4, 1.45, 3.9), (4.6, 1.25, 4.0), (5.9, 1.05, 3.95), (7.0, 1.2, 3.85), (8.5, 1.3, 3.75)):
            box(fp, (sy * 0.225, y, (z0 + z1) / 2), (0.012, 0.62, z1 - z0))
    fp.done(bevel=0.0)
    ft = Part('s_fintrim', 'trim', R)
    for sy in (-1, 1):
        box(ft, (sy * 0.227, 8.65, 2.55), (0.012, 0.3, 1.55))
    box(ft, (0, 9.41, 2.55), (0.46, 0.06, 0.5))
    ft.done(bevel=0.0)
    fe = Part('s_finedge', 'dark', R)
    tube_path(fe, [(0, 2.56, 0.7), (0, 5.2, 0.84), (0, 7.9, 0.94), (0, 9.4, 1.55)], 0.05, seg=8)
    tube_path(fe, [(0, 2.56, 4.35), (0, 7.3, 4.2), (0, 9.4, 3.55)], 0.045, seg=8)
    tube_path(fe, [(0, 9.4, 1.55), (0, 9.4, 3.55)], 0.06, seg=8)
    fe.done(bevel=0.0, smooth=40)
    fb = Part('s_finbase', 'hull2', R)
    box(fb, (0, 2.95, 2.45), (0.62, 0.35, 3.7))
    fb.done(bevel=0.02, seg=1)

    # ---------------- folded side wings (parking pose), hinges, panels and team stripes
    for sx in (-1, 1):
        def wing_edges(y):
            """Leading/trailing z at height y for the swept, tapered wing planform."""
            if y <= 6.6:
                t = (y - 2.9) / 3.7
                return (-2.6 + t * 2.95, 3.6 - t * 0.25)
            t = (y - 6.6) / 1.8
            return (0.35 + t * 1.0, 3.35 - t * 0.30)

        wp = Part(f's_wing{sx}', 'hull', R)
        prism(wp, [(-2.6, 2.9), (3.6, 2.9), (3.35, 6.6), (3.05, 8.4), (1.35, 8.4), (0.35, 6.6)], 1.08, 1.28)
        xform(wp, shear_x_by_y(M_W, 2.9))
        if sx < 0:
            xform(wp, Matrix.Diagonal((-1, 1, 1, 1)))
        wp.done(bevel=0.03, seg=2, angle=25)

        pn = Part(f's_wingpan{sx}', 'hull2', R)
        for yc, zh in ((3.6, 1.1), (4.9, 0.95), (6.2, 0.8), (7.45, 0.6)):
            y0, y1 = yc - zh / 2, yc + zh / 2
            zf0, zb0 = wing_edges(y0)
            zf1, zb1 = wing_edges(y1)
            prism(pn, [(zf0 + 0.12, y0), (zb0 - 0.12, y0), (zb1 - 0.12, y1), (zf1 + 0.12, y1)], 1.283, 1.288)
        xform(pn, shear_x_by_y(M_W, 2.9))
        if sx < 0:
            xform(pn, Matrix.Diagonal((-1, 1, 1, 1)))
        pn.done(bevel=0.0)

        le = Part(f's_wingle{sx}', 'dark', R)
        for edge, rad in ((0, 0.05), (1, 0.035)):
            pts = []
            for y in (2.9, 4.4, 6.0, 7.4, 8.4):
                zf, zb = wing_edges(y)
                z = (zf, zb - 0.02)[edge]
                pts.append((1.08 + M_W * (y - 2.9) + 0.10, y, z))
            tube_path(le, pts, rad, seg=8)
        for yc in (4.25, 5.55, 6.85):
            zf, zb = wing_edges(yc)
            box(le, (1.29, yc, (zf + zb) / 2), (0.012, 0.035, (zb - zf) * 0.82))
        if sx < 0:
            xform(le, Matrix.Diagonal((-1, 1, 1, 1)))
        le.done(bevel=0.0, smooth=40)

        st = Part(f's_wingtrim{sx}', 'trim', R)
        zf0, zb0 = wing_edges(5.2)
        zf1, zb1 = wing_edges(5.7)
        prism(st, [(zf0 + 0.2, 5.2), (zb0 - 0.1, 5.2), (zb1 - 0.1, 5.7), (zf1 + 0.2, 5.7)], 1.282, 1.292)
        xform(st, shear_x_by_y(M_W, 2.9))
        if sx < 0:
            xform(st, Matrix.Diagonal((-1, 1, 1, 1)))
        st.done(bevel=0.0)

        tip = Part(f's_wingtip{sx}', 'dark', R)
        box(tip, (wing_x(8.4) + 0.1, 8.43, 2.2), (0.24, 0.07, 1.9))
        if sx < 0:
            xform(tip, Matrix.Diagonal((-1, 1, 1, 1)))
        tip.done(bevel=0.01, seg=1)
        pod = Part(f's_wingpod{sx}', 'metal', R)
        cyl(pod, (wing_x(8.4) + 0.09, 8.46, 1.5), (wing_x(8.4) + 0.09, 8.46, 2.95), 0.10, seg=12)
        if sx < 0:
            xform(pod, Matrix.Diagonal((-1, 1, 1, 1)))
        pod.done(bevel=0.0, smooth=40)
        nl = Part(f's_winglight{sx}', 'glow', R)
        cyl(nl, (wing_x(8.4) + 0.08, 8.44, 3.0), (wing_x(8.4) + 0.08, 8.45, 3.0), 0.06, seg=10)
        if sx < 0:
            xform(nl, Matrix.Diagonal((-1, 1, 1, 1)))
        nl.done(bevel=0.0)

        wi = Part(f's_wingin{sx}', 'hull2', R)
        prism(wi, [(-2.55, 3.0), (3.55, 3.0), (3.3, 6.6), (3.0, 8.35), (1.4, 8.35), (0.4, 6.6)], 1.073, 1.075)
        xform(wi, shear_x_by_y(M_W, 2.9))
        if sx < 0:
            xform(wi, Matrix.Diagonal((-1, 1, 1, 1)))
        wi.done(bevel=0.0)


        hg = Part(f's_hinge{sx}', 'metal', R)
        prism(hg, [(1.0, 2.86), (1.34, 2.6), (1.34, 2.96), (1.0, 2.96)], -2.3, 3.4, axis='z')
        for z in (-1.6, 0.4, 2.4):
            cyl(hg, (1.0, 2.86, z), (1.0, 2.86, z + 0.5), 0.1, seg=14)
        for z in (-1.0, 1.4):
            tube_path(hg, [(1.1, 2.95, z), (1.22, 4.2, z)], 0.045, seg=6)
        if sx < 0:
            xform(hg, Matrix.Diagonal((-1, 1, 1, 1)))
        hg.done(bevel=0.01, seg=1)

    st = Part('s_steps', 'metal', R)
    for i, (y, dz) in enumerate([(0.1, 0.0), (0.22, 0.0)]):
        box(st, (1.68, y + 0.04, -0.3), (0.45 - i * 0.18, 0.08, 1.4))
    st.done(bevel=0.01, seg=1)
    return R


# ------------------------------------------------------------------ hauler (map centre)
# YT-1300-inspired light freighter: an elliptical saucer hull on four struts, offset cockpit on
# the starboard side, twin forward mandibles, a bank of three glowing engines and weathered panels.
# The overall footprint (x -10.35 .. 8.12, z +-3.62, walk-under belly at 2.95) is the old one.
def hauler():
    R = mk.root('hangar_hauler')
    RX, RZ, RY, YC = 8.12, 3.62, 1.23, 4.175

    def topy(x, z):
        return YC + RY * math.sqrt(max(0.0, 1 - (x / RX) ** 2 - (z / RZ) ** 2))

    def boty(x, z):
        return YC - RY * math.sqrt(max(0.0, 1 - (x / RX) ** 2 - (z / RZ) ** 2))

    def zsec(zc, w, y0, y1, cb=0.1, ct=0.1):
        return [(z + zc, y) for z, y in octa(w, y0, y1, cb, ct)]

    def csec(zc, yc, r, n=16):
        return [(zc + r * math.sin(2 * math.pi * i / n), yc + r * math.cos(2 * math.pi * i / n))
                for i in range(n)]

    # ---------------- saucer hull: an ellipsoid 16.24 x 7.24 x 2.46, smooth and slightly domed
    hull = Part('h_hull', 'hull', R)
    secs = []
    for x in (-8.12, -7.8, -7.2, -6.0, -4.2, -2.0, 0.0, 2.0, 4.2, 6.0, 7.2, 7.8, 8.12):
        s = math.sqrt(max(0.0004, 1 - (abs(x) / RX) ** 2))
        rz, ry = RZ * s, RY * s
        secs.append((x, [(rz * math.cos(2 * math.pi * i / 24), YC + ry * math.sin(2 * math.pi * i / 24)) for i in range(24)]))
    loft(hull, secs, axis='x')
    hull_obj = hull.done(bevel=0.0, smooth=50)
    # open the forward cargo jaw between the mandibles: the YT-1300 read needs a real slot
    cut(hull_obj, cbox((7.55, 4.4, 0), (2.1, 0.92, 2.02)))

    # rim band around the equator and glowing team lines on each flank
    rim = Part('h_rim', 'metal', R)
    tube_path(rim, [(RX * math.cos(2 * math.pi * i / 64), YC, RZ * math.sin(2 * math.pi * i / 64)) for i in range(64)],
              0.10, seg=8, closed=True)
    rim.done(bevel=0.0, smooth=40)
    for sgn, role in ((1, 'trim'), (-1, 'trimB')):
        tr = Part('h_trim' + ('A' if sgn > 0 else 'B'), role, R)
        pts = []
        for i in range(33):
            a = math.pi * i / 32 if sgn > 0 else math.pi + math.pi * i / 32
            pts.append((RX * math.cos(a), YC + 0.15, RZ * math.sin(a)))
        tube_path(tr, pts, 0.045, seg=8)
        tr.done(bevel=0.0, smooth=30)

    # raised panels and seams on the top and bottom surfaces (weathered panel work)
    pan = Part('h_panels', 'hull2', R)
    rnd = random.Random(7)
    for i in range(18):
        x = -6.2 + rnd.random() * 12.0
        z = (rnd.random() - 0.5) * 4.6
        q = 1 - (x / RX) ** 2 - (z / RZ) ** 2
        if q < 0.18:
            continue
        w, d = 0.35 + rnd.random() * 0.55, 0.3 + rnd.random() * 0.45
        box(pan, (x, topy(x, z) - 0.025, z), (w, 0.05, d))
        if q > 0.35:
            box(pan, (x * 0.85, boty(x, z) + 0.02, z), (w * 0.8, 0.04, d * 0.8))
    for i in range(10):
        x = -5.8 + i * 1.3
        for z in (-1.8, 1.8):
            if 1 - (x / RX) ** 2 - (z / RZ) ** 2 > 0.2:
                box(pan, (x, topy(x, z) - 0.02, z), (0.9, 0.04, 0.28))
    pan.done(bevel=0.0)
    seam = Part('h_seams', 'dark', R)
    for x0 in (-5.2, -2.7, 0.0, 2.7, 5.2):
        for z in (-2.5, -1.4, -0.4, 0.6, 1.6, 2.5):
            if 1 - (x0 / RX) ** 2 - (z / RZ) ** 2 > 0.15:
                y = topy(x0, z)
                box(seam, (x0, y - 0.005, z), (0.035, 0.02, 0.42))
    seam.done(bevel=0.0)
    # radial plating spokes: the YT-1300 read comes from these top-surface divisions
    rad = Part('h_radial', 'dark', R)
    for k in range(8):
        a = k * math.pi / 4 + math.pi / 8
        pts = []
        for i in range(8):
            t = 0.16 + 0.78 * i / 7
            x, z = RX * t * math.cos(a), RZ * t * math.sin(a)
            pts.append((x, topy(x, z) + 0.012, z))
        tube_path(rad, pts, 0.018, seg=4)
    rad.done(bevel=0.0)
    # exposed hull pipes along both flanks, the other YT-1300 tell
    pip = Part('h_pipes', 'metal', R)
    for s in (-1, 1):
        pts = []
        for i in range(15):
            x = -6.1 + i * 0.82
            z = s * 2.25
            pts.append((x, topy(x, z) + 0.035, z))
        tube_path(pip, pts, 0.055, seg=8)
    pip.done(bevel=0.0, smooth=40)

    # top deck, quad laser turret, hatch, antenna and pipes
    dk = Part('h_deck', 'hull2', R)
    box(dk, (0, 5.31, 0), (8.0, 0.36, 2.5))
    dk.done(bevel=0.04, seg=2)
    ha = Part('h_hatch', 'metal', R)
    torus(ha, (-1.6, topy(-1.6, 0) + 0.03, 0), 0.72, 0.06, axis=(0, 1, 0), seg=40, rseg=6)
    cyl(ha, (-1.6, topy(-1.6, 0) + 0.01, 0), (-1.6, topy(-1.6, 0) + 0.06, 0), 0.68, seg=32)
    ha.done(bevel=0.0, smooth=40)
    tur = Part('h_turret', 'metal', R)
    cyl(tur, (1.15, 5.42, 0), (1.15, 5.8, 0), 0.36, seg=22)
    sphere(tur, (1.15, 5.86, 0), 0.32, seg=20, rings=10, scale=(1, 0.8, 1))
    tur.done(bevel=0.0, smooth=45)
    tb = Part('h_turretbarrels', 'dark', R)
    for dz in (-0.13, 0.13):
        for dy in (-0.075, 0.075):
            cyl(tb, (1.30, 5.86 + dy, dz), (2.15, 5.86 + dy, dz), 0.038, seg=10)
            cyl(tb, (2.15, 5.86 + dy, dz), (2.20, 5.86 + dy, dz), 0.055, seg=10)
    tb.done(bevel=0.0)
    g = Part('h_greebles', 'metal', R)
    rnd = random.Random(31)
    for i in range(22):
        x, z = -5.2 + rnd.random() * 9.8, (rnd.random() - 0.5) * 2.1
        if 1 - (x / RX) ** 2 - (z / RZ) ** 2 < 0.25:
            continue
        if 2.6 < x < 5.4 and abs(z) < 1.1:      # keep the cockpit neck free
            continue
        w, d, h = 0.18 + rnd.random() * 0.55, 0.16 + rnd.random() * 0.4, 0.08 + rnd.random() * 0.28
        box(g, (x, topy(x, z) + h / 2 - 0.02, z), (w, h, d))
    for z in (-0.85, 0.85):
        pts = []
        for i in range(9):
            x = -5.4 + i * 1.15
            pts.append((x, topy(x, z) + 0.08, z))
        tube_path(g, pts, 0.055, seg=8)
    # a little pedestal under the rubber duck that lives on the hull in Hangar.js
    box(g, (1.5, 5.62, 0.8), (0.34, 0.5, 0.34))
    g.done(bevel=0.008, seg=1)
    # radar dish on a short mast (port side of the deck)
    rd = Part('h_radar', 'metal', R)
    cyl(rd, (-4.0, 5.12, 1.15), (-4.0, 5.98, 1.15), 0.055, seg=10)
    lathe(rd, [(0.03, 0.0), (0.16, 0.025), (0.32, 0.08), (0.46, 0.16), (0.57, 0.28)],
          (-4.0, 5.96, 1.15), (-4.0, 6.26, 1.15), seg=30)
    torus(rd, (-4.0, 6.26, 1.15), 0.57, 0.035, axis=(0, 1, 0), seg=30, rseg=6)
    cyl(rd, (-4.0, 6.08, 1.15), (-4.0, 6.38, 1.15), 0.022, seg=8)
    sphere(rd, (-4.0, 6.40, 1.15), 0.055, seg=8, rings=6)
    rd.done(bevel=0.0, smooth=40)

    # ---------------- offset cockpit on the starboard side
    ck = Part('h_cockpit', 'hull', R)
    loft(ck, [(5.2, csec(2.62, 4.50, 0.36)),
              (6.2, csec(2.80, 4.52, 0.46)),
              (7.2, csec(2.85, 4.53, 0.52)),
              (8.03, csec(2.85, 4.52, 0.44))], axis='x')
    ck.done(bevel=0.01, seg=2, angle=20, smooth=40)
    # canopy: front panes, a raised bubble and a starboard side window
    cw = Part('h_cockpitwin', 'win', R)
    for z in (2.67, 3.03):
        box(cw, (8.056, 4.52, z), (0.02, 0.52, 0.28))
    sphere(cw, (7.15, 5.02, 2.85), 0.45, seg=20, rings=10, scale=(1.25, 0.4, 0.9))
    box(cw, (7.2, 4.56, 3.40), (0.5, 0.3, 0.02))
    cw.done(bevel=0.0)
    cf = Part('h_cockpitframe', 'metal', R)
    for z in (2.45, 2.85, 3.21):
        box(cf, (8.06, 4.55, z), (0.03, 0.58, 0.06))
    for y in (4.25, 4.85):
        box(cf, (8.06, y, 2.85), (0.03, 0.06, 0.88))
    box(cf, (7.48, 4.5, 2.85), (1.0, 0.06, 0.05))
    box(cf, (7.5, 5.02, 2.54), (0.9, 0.035, 0.04))
    box(cf, (7.5, 5.02, 3.16), (0.9, 0.035, 0.04))
    box(cf, (7.2, 4.56, 3.44), (0.56, 0.36, 0.03))
    for z in (2.47, 3.23):
        box(cf, (7.15, 5.02, z), (0.85, 0.035, 0.04))
    torus(cf, (8.065, 4.55, 2.85), 0.58, 0.045, axis=(1, 0, 0), seg=30, rseg=6)
    cf.done(bevel=0.0)
    cd = Part('h_cockpitdark', 'dark', R)
    box(cd, (6.6, 4.0, 2.8), (1.5, 0.08, 0.46))

    # ---------------- forward mandibles (symmetric about the centreline, cockpit outboard)
    man = Part('h_mandibles', 'hull', R)
    for zc in (-1.5, 1.5):
        loft(man, [(5.85, zsec(zc, 0.44, 4.0, 4.74, 0.08, 0.08)),
                   (7.0, zsec(zc, 0.50, 3.92, 4.84, 0.1, 0.1)),
                   (7.8, zsec(zc, 0.46, 3.96, 4.80, 0.09, 0.09)),
                   (8.12, zsec(zc, 0.28, 4.18, 4.60, 0.06, 0.06))], axis='x')
    man.done(bevel=0.02, seg=2, angle=25)
    mt = Part('h_mandibletop', 'hull2', R)
    for zc in (-1.5, 1.5):
        box(mt, (7.0, 4.87, zc), (2.1, 0.05, 0.74))
        box(mt, (8.06, 4.82, zc), (0.12, 0.05, 0.58))
        box(mt, (7.0, 3.91, zc), (2.0, 0.05, 0.66))
    mt.done(bevel=0.004, seg=1)
    md = Part('h_mandibledark', 'dark', R)
    for zc, inner in ((-1.5, -1.04), (1.5, 1.04)):
        box(md, (6.95, 4.38, inner), (2.1, 0.84, 0.04))
    md.done(bevel=0.0)
    # dark cargo-jaw interior between the mandibles, with a lit door at the back
    jw = Part('h_jaw', 'dark', R)
    box(jw, (6.62, 4.36, 0), (0.12, 0.84, 2.02))
    box(jw, (7.38, 3.99, 0), (1.55, 0.05, 2.02))
    box(jw, (7.38, 4.73, 0), (1.55, 0.05, 2.02))
    for z in (-1.02, 1.02):
        box(jw, (7.35, 4.36, z), (1.65, 0.82, 0.04))
    jw.done(bevel=0.0)
    jd = Part('h_jawdoor', 'hull2', R)
    box(jd, (6.66, 4.36, 0), (0.03, 0.74, 1.82))
    jd.done(bevel=0.0)
    jl = Part('h_jawlight', 'win', R)
    box(jl, (6.64, 4.56, 0), (0.01, 0.05, 1.2))
    jl.done(bevel=0.0)
    jc = Part('h_jawbrace', 'hull2', R)
    box(jc, (6.55, 4.78, 0), (0.2, 0.1, 2.1))
    jc.done(bevel=0.0)

    # ---------------- rear engine bank: housing + three nozzles
    eb = Part('h_engblock', 'hull2', R)
    box(eb, (-8.6, 4.2, 0), (1.35, 1.75, 5.3))
    for z in (-2.3, 2.3):
        box(eb, (-8.6, 4.2, z), (1.2, 1.2, 0.4))
    eb.done(bevel=0.08, seg=2)
    ev = Part('h_engvents', 'dark', R)
    for z in (-2.05, -1.4, -0.75, 0.75, 1.4, 2.05):
        box(ev, (-8.6, 5.09, z), (1.0, 0.03, 0.08))
    for sx in (-1, 1):
        for y in (3.8, 4.2, 4.6):
            box(ev, (-8.6, y, sx * 2.66), (1.0, 0.08, 0.03))
    ev.done(bevel=0.0)
    er = Part('h_engring', 'metal', R)
    for i, z in enumerate((-1.85, 0.0, 1.85)):
        for t in (0.35, 0.9):
            lathe(er, [(0.9, 0), (1.02, 0.03), (1.02, 0.12), (0.9, 0.15)],
                  (-9.05 - t, 4.2, z), (-9.2 - t, 4.2, z), seg=32, closed=True)
    er.done(bevel=0.0)
    for z in (-1.85, 0.0, 1.85):
        nz = Part(f'h_nozzle{int(z * 10)}', 'dark', R)
        lathe(nz, [(0.0, 0), (0.78, 0), (0.9, 0.18), (0.93, 0.8), (0.85, 1.05), (0.7, 1.2)],
              (-9.1, 4.2, z), (-10.35, 4.2, z), seg=32)
        nz.done(bevel=0.0, smooth=45)
        inner = Part(f'h_nozzleinner{int(z * 10)}', 'metal', R)
        cyl(inner, (-9.3, 4.2, z), (-10.28, 4.2, z), 0.66, 0.56, seg=28)
        inner.done(bevel=0.0, smooth=40)
        gl = Part(f'h_glow{int(z * 10)}', 'glow', R)
        cyl(gl, (-10.34, 4.2, z), (-10.36, 4.2, z), 0.62, seg=28)
        torus(gl, (-9.45, 4.2, z), 0.80, 0.05, axis=(1, 0, 0), seg=28, rseg=6)
        gl.done(bevel=0.0)

    # ---------------- belly hatch, light pods and cargo doors
    bel = Part('h_belly', 'dark', R)
    box(bel, (0, 2.94, 0), (2.8, 0.04, 1.55))
    for x in (-1.6, 0.0, 1.6):
        box(bel, (x, 2.932, 0), (0.06, 0.025, 1.4))
    bel.done(bevel=0.0)
    bf = Part('h_bellyframe', 'hull2', R)
    for z in (-0.85, 0.85):
        box(bf, (0, 2.945, z), (3.0, 0.05, 0.12))
    for x in (-1.5, 1.5):
        box(bf, (x, 2.945, 0), (0.12, 0.05, 1.5))
    bf.done(bevel=0.0)
    lp = Part('h_lightpods', 'metal', R)
    for x, z in ((4.0, 0.0), (-4.0, 0.0), (0.0, 2.4), (0.0, -2.4)):
        y = boty(x, z)
        cyl(lp, (x, 2.87, z), (x, y + 0.05, z), 0.16, 0.22, seg=14)
        box(lp, (x, 2.86, z), (0.34, 0.03, 0.34))
    lp.done(bevel=0.0)
    # ---------------- side docking hatches and hull panels (replaces the old cargo-door strips)
    dk = Part('h_dock', 'metal', R)
    dp = Part('h_dockdark', 'dark', R)
    dg = Part('h_dockglass', 'win', R)
    for s in (-1, 1):
        x, y = -1.0, 4.2
        z = s * (RZ * math.sqrt(max(0.0, 1 - (x / RX) ** 2 - ((y - YC) / RY) ** 2)) + 0.01)
        cyl(dk, (x, y, z - s * 0.03), (x, y, z + s * 0.04), 0.56, seg=28)
        torus(dk, (x, y, z + s * 0.045), 0.46, 0.05, axis=(0, 0, 1), seg=32, rseg=6)
        cyl(dp, (x, y, z + s * 0.04), (x, y, z + s * 0.07), 0.40, seg=28)
        cyl(dg, (x, y, z + s * 0.07), (x, y, z + s * 0.08), 0.18, seg=20)
    dk.done(bevel=0.0, smooth=40)
    dp.done(bevel=0.0)
    dg.done(bevel=0.0)
    # flush hull panels on both flanks, aligned along the ship
    side = Part('h_sidepan', 'hull2', R)
    for s in (-1, 1):
        for x in (-4.6, -2.3, 0.0, 2.3, 4.6):
            z = s * (RZ * math.sqrt(max(0.0, 1 - (x / RX) ** 2)) - 0.01)
            box(side, (x, 4.15, z), (1.25, 0.62, 0.04))
    side.done(bevel=0.0)

    # ---------------- landing struts with hydraulics and feet
    st = Part('h_struts', 'metal', R)
    for x, z in ((5.6, 2.5), (-5.6, -2.5), (-5.6, 2.5), (5.6, -2.5)):
        top = boty(x, z) + 0.05
        cyl(st, (x, 0.12, z), (x, top, z), 0.235, seg=20)
        cyl(st, (x, 0.12, z), (x, 1.3, z), 0.31, seg=20)
        cyl(st, (x, 1.3, z), (x, 1.38, z), 0.33, 0.29, seg=20)
        cyl(st, (x, 0.0, z), (x, 0.14, z), 0.62, 0.55, seg=28)
        box(st, (x, top - 0.08, z), (0.8, 0.24, 0.8))
        for k in (-1, 1):
            tube_path(st, [(x + k * 0.32, 0.6, z), (x + k * 0.34, top - 0.2, z)], 0.06, seg=8)
        box(st, (x - 0.5, top - 0.45, z), (0.12, 0.5, 0.12))
    st.done(bevel=0.0)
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
    mk.render_preview(PREV, roots[:3], [(135, 20), (315, 20), (90, 12), (0, 12)], size=(1280, 720))
print('EXPORTED', OUT)

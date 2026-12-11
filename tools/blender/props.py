# Cover props of Props.js (yard, storm drain): car wreck, forklift, tyre, straw bale, sandbag wall,
# IBC tank, site toilet, cable spool, pallet, drum, water barrier, crate.
# Run: blender -b --factory-startup --python tools/blender/props.py -- <out.glb> [preview.png]
# Local metres as in Props.js BUILD: origin on the ground at the prop's centre, front toward +z.
# Each model wraps the collision parts PARTS gives the prop (paint lands on the surface).
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mk
from mk import Part, box, cyl, lathe, prism, torus, sphere, tube_path, cut, loft, octa

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(__file__), '../../assets/models/props.glb')
PREV = argv[1] if len(argv) > 1 else None
mk.reset()


def cbox(c, s, rot=(0, 0, 0)):
    p = Part('cut', 'dark'); box(p, c, s, rot); return p.done(weighted=False)


def ccyl(a, b, r, seg=24):
    p = Part('cut', 'dark'); cyl(p, a, b, r, seg=seg); return p.done(weighted=False)


def wheel(R, name, x, y, z, r, w, rim_r):
    t = Part(name, 'tire', R)
    s = 1 if x > 0 else -1
    lathe(t, [(rim_r * 0.98, 0), (r * 0.86, -0.004), (r * 0.97, 0.02), (r, 0.06), (r, w - 0.06), (r * 0.97, w - 0.02), (r * 0.86, w + 0.004), (rim_r * 0.98, w)],
          (x - s * w / 2, y, z), (x + s * w / 2, y, z), seg=32, closed=True)
    t.done(bevel=0.0, smooth=35)
    m = Part(name + '_rim', 'rim', R)
    lathe(m, [(0.0, 0), (rim_r * 0.3, 0.0), (rim_r * 0.35, 0.02), (rim_r, 0.03), (rim_r, w * 0.7), (0.0, w * 0.7)], (x + s * w * 0.47, y, z), (x - s * w * 0.23, y, z), seg=24)
    for k in range(5):
        a = k * 2 * math.pi / 5
        cyl(m, (x + s * w * 0.48, y + math.cos(a) * rim_r * 0.55, z + math.sin(a) * rim_r * 0.55), (x + s * w * 0.5, y + math.cos(a) * rim_r * 0.55, z + math.sin(a) * rim_r * 0.55), 0.02, seg=8)
    m.done(bevel=0.0, smooth=40)


# ------------------------------------------------------------------ car wreck (x +-0.95, z +-2.1)
def car():
    R = mk.root('prop_car')
    b = Part('car_body', 'body', R)
    loft(b, [(-2.13, octa(0.95, 0.17, 0.86, 0.06, 0.1)), (-1.95, octa(0.97, 0.13, 0.94, 0.05, 0.06)), (1.95, octa(0.97, 0.13, 0.94, 0.05, 0.06)), (2.13, octa(0.95, 0.17, 0.88, 0.06, 0.12))])
    ob = b.done(bevel=0.02, seg=2, angle=25)
    cs = [ccyl((sx * 0.62, 0.34, z), (sx * 1.2, 0.34, z), 0.42, seg=28) for sx in (-1, 1) for z in (-1.35, 1.35)]
    cs += [cbox((sx * 0.975, 0.62, z), (0.02, 0.6, 0.012)) for sx in (-1, 1) for z in (-0.95, 0.15, 0.95)]
    cs += [cbox((0, 0.94, 1.45), (1.4, 0.02, 0.012)), cbox((0, 0.94, -1.55), (1.4, 0.02, 0.012))]
    cut(ob, *cs)
    c = Part('car_glass', 'glass', R)
    loft(c, [(-1.78, octa(0.8, 0.9, 0.95, 0.01, 0.02)), (-1.23, octa(0.79, 0.9, 1.45, 0.01, 0.04)), (0.83, octa(0.79, 0.9, 1.45, 0.01, 0.04)), (1.38, octa(0.8, 0.9, 0.95, 0.01, 0.02))])
    c.done(bevel=0.0, smooth=30)
    rf = Part('car_roof', 'body', R)
    box(rf, (0, 1.465, -0.2), (1.6, 0.05, 2.08))
    for sx in (-1, 1):
        tube_path(rf, [(sx * 0.795, 0.93, 1.37), (sx * 0.78, 1.44, 0.83)], 0.045, seg=8)        # A pillar
        tube_path(rf, [(sx * 0.795, 0.93, -1.76), (sx * 0.78, 1.44, -1.22)], 0.06, seg=8)       # C pillar
        box(rf, (sx * 0.795, 1.18, -0.2), (0.03, 0.52, 0.09))                                    # B pillar
    rf.done(bevel=0.012, seg=2)
    ru = Part('car_rust', 'rust', R)
    for sx in (-1, 1):
        box(ru, (sx * 0.972, 0.27, 0), (0.02, 0.22, 1.3))
    ru.done(bevel=0.0)
    ch = Part('car_chrome', 'chrome', R)
    for z, s in ((2.18, 1), (-2.18, -1)):
        prism(ch, [(-0.98, 0.3), (0.98, 0.3), (0.98, 0.44), (-0.98, 0.44)], z - s * 0.08, z, axis='z')
    for sx in (-1, 1):
        box(ch, (sx * 1.0, 1.02, 0.95), (0.1, 0.09, 0.14))
        for z in (0.35, -0.55):
            box(ch, (sx * 0.98, 0.82, z), (0.02, 0.03, 0.14))
    ch.done(bevel=0.01, seg=1)
    gr = Part('car_grille', 'dark', R)
    box(gr, (0, 0.62, 2.13), (1.0, 0.24, 0.03))
    gr.done(bevel=0.005, seg=1)
    li = Part('car_lights', 'light', R)
    for sx in (-1, 1):
        cyl(li, (sx * 0.68, 0.64, 2.1), (sx * 0.68, 0.64, 2.15), 0.1, seg=20)
    li.done(bevel=0.0)
    tl = Part('car_tail', 'tail', R)
    for sx in (-1, 1):
        box(tl, (sx * 0.7, 0.7, -2.13), (0.3, 0.12, 0.03))
    tl.done(bevel=0.004, seg=1)
    for sx in (-1, 1):
        for z in (-1.35, 1.35):
            wheel(R, f'car_wheel{sx}{z}', sx * 0.8, 0.34, z, 0.34, 0.24, 0.2)
    return R


# ------------------------------------------------------------------ forklift (forks toward +z)
def forklift():
    R = mk.root('prop_forklift')
    b = Part('fl_body', 'body', R)
    prism(b, [(-1.01, 0.1), (0.81, 0.1), (0.81, 0.84), (-1.01, 0.84)], -0.56, 0.56)
    prism(b, [(0.32, 0.83), (0.8, 0.83), (0.8, 0.95), (0.62, 1.12), (0.42, 1.12)], -0.42, 0.42)
    ob = b.done(bevel=0.03, seg=2)
    cut(ob, *[ccyl((sx * 0.4, 0.3, 0.45), (sx * 0.8, 0.3, 0.45), 0.36) for sx in (-1, 1)], *[ccyl((sx * 0.4, 0.25, -0.7), (sx * 0.8, 0.25, -0.7), 0.31) for sx in (-1, 1)])
    cw = Part('fl_counter', 'dark', R)
    prism(cw, [(-1.0, 0.82), (-0.56, 0.82), (-0.56, 1.25), (-0.96, 1.25), (-1.005, 1.21)], -0.56, 0.56)
    cw.done(bevel=0.025, seg=2)
    st = Part('fl_seat', 'seat', R)
    box(st, (0, 0.9, -0.2), (0.5, 0.12, 0.45))
    prism(st, [(-0.52, 0.84), (-0.4, 0.84), (-0.42, 1.36), (-0.52, 1.36)], -0.255, 0.255)
    st.done(bevel=0.03, seg=2)
    g = Part('fl_guard', 'body', R)
    for sx in (-1, 1):
        for z in (-0.65, 0.55):
            tube_path(g, [(sx * 0.5, 0.82, z), (sx * 0.5, 2.15, z)], 0.04, seg=10)
    g.done(bevel=0.0)
    gt = Part('fl_roof', 'dark', R)
    box(gt, (0, 2.175, -0.05), (1.12, 0.06, 1.37))
    ob = gt.done(bevel=0.01, seg=1)
    cut(ob, *[cbox((0, 2.205, -0.5 + i * 0.18), (0.9, 0.03, 0.09)) for i in range(6)])
    ms = Part('fl_mast', 'mast', R)
    for sx in (-1, 1):
        xo, xi = sx * 0.42, sx * 0.3
        xw = xo - sx * 0.03
        prism(ms, [(xi, 0.95), (xo, 0.95), (xo, 0.975), (xw, 0.975), (xw, 1.125), (xo, 1.125), (xo, 1.15), (xi, 1.15)], 0.0, 2.31, axis='y')
    box(ms, (0, 2.24, 1.05), (0.84, 0.1, 0.14))
    box(ms, (0, 0.6, 1.05), (0.72, 0.08, 0.1))
    ms.done(bevel=0.008, seg=1)
    hy = Part('fl_hydraulic', 'steel', R)
    cyl(hy, (0, 0.12, 1.0), (0, 1.95, 1.0), 0.045, seg=14)
    cyl(hy, (0, 0.12, 1.0), (0, 1.2, 1.0), 0.06, seg=14)
    hy.done(bevel=0.0)
    cp = Part('fl_carriage', 'dark', R)
    box(cp, (0, 0.7, 1.14), (0.86, 1.22, 0.07))
    ob = cp.done(bevel=0.008, seg=1)
    cut(ob, *[cbox((0, 0.55 + i * 0.3, 1.19), (0.3, 0.1, 0.05)) for i in range(3)])
    fk = Part('fl_forks', 'dark', R)
    for sx in (-1, 1):
        box(fk, (sx * 0.25, 0.45, 1.2), (0.13, 0.8, 0.06))
        box(fk, (sx * 0.25, 0.05, 1.73), (0.13, 0.06, 1.1))
    fk.done(bevel=0.008, seg=1)
    sw = Part('fl_steer', 'seat', R)
    tube_path(sw, [(0, 1.0, 0.42), (0, 1.25, 0.25)], 0.03, seg=8)
    torus(sw, (0, 1.27, 0.24), 0.16, 0.022, axis=(0, 0.9, -0.42), seg=24, rseg=8)
    sw.done(bevel=0.0)
    bc = Part('fl_beacon', 'beacon', R)
    cyl(bc, (0.4, 2.2, -0.6), (0.4, 2.32, -0.6), 0.06, 0.05, seg=16)
    bc.done(bevel=0.0)
    for sx in (-1, 1):
        wheel(R, f'fl_front{sx}', sx * 0.5, 0.3, 0.45, 0.3, 0.22, 0.17)
        wheel(R, f'fl_rear{sx}', sx * 0.5, 0.25, -0.7, 0.25, 0.2, 0.14)
    return R


# ------------------------------------------------------------------ single tyre (stacked in the game)
def tyre():
    R = mk.root('prop_tire')
    t = Part('tyre', 'tire', R)
    # sidewalls and a tread with two grooves round it; tread blocks stand on the shoulders
    lathe(t, [(0.2, 0.012), (0.3, 0.0), (0.405, 0.012), (0.432, 0.05), (0.432, 0.115), (0.422, 0.12), (0.422, 0.13), (0.432, 0.135),
              (0.432, 0.2), (0.405, 0.238), (0.3, 0.25), (0.2, 0.238), (0.185, 0.125)], (0, 0, 0), (0, 1, 0), seg=32, closed=True)
    t.done(bevel=0.0, smooth=35)
    tb = Part('tyre_tread', 'tire', R)
    for k in range(20):
        a = (k + 0.5) * 2 * math.pi / 20
        for y in (0.08, 0.17):
            box(tb, (math.cos(a) * 0.433, y, math.sin(a) * 0.433), (0.014, 0.04, 0.07), rot=(0, -a, 0.3 if y < 0.1 else -0.3))
    tb.done(bevel=0.0)
    return R


# ------------------------------------------------------------------ straw bale 1.2 x 0.6 x 0.7
def bale():
    R = mk.root('prop_bale')
    b = Part('bale', 'straw', R)
    box(b, (0, 0.3, 0), (1.21, 0.6, 0.71))
    b.done(bevel=0.06, seg=3)
    tw = Part('bale_twine', 'twine', R)
    for x in (-0.3, 0.3):
        tube_path(tw, [(x, 0.03, -0.362), (x, 0.03, 0.362), (x, 0.57, 0.362), (x, 0.607, 0.33), (x, 0.607, -0.33), (x, 0.57, -0.362)], 0.008, seg=6, closed=True)
    tw.done(bevel=0.0)
    return R


# ------------------------------------------------------------------ sandbag wall 2.36 x 0.98 x 0.38
def sandbags():
    R = mk.root('prop_sandbags')
    rnd = random.Random(5)
    parts = [Part(f'bags{k}', f'bag{k}', R) for k in range(3)]
    k = 0
    for r in range(4):
        y = 0.125 + r * 0.245
        xs = [(-1.07, 0.5), (-0.6, 1), (0, 1), (0.6, 1), (1.07, 0.5)] if r % 2 else [(-0.9, 1), (-0.3, 1), (0.3, 1), (0.9, 1)]
        for x, l in xs:
            p = parts[k % 3]; k += 1
            w = 0.6 * l + 0.02 if l == 1 else 0.24
            sphere(p, (x, y, rnd.uniform(-0.01, 0.01)), 1.0, seg=14, rings=8, scale=(w / 2 + 0.02, 0.14, 0.215))
    for p in parts:
        p.done(bevel=0.0, smooth=80)
    return R


# ------------------------------------------------------------------ IBC tank in its cage 1.16 cube
def ibc():
    R = mk.root('prop_ibc')
    pl = Part('ibc_pallet', 'pallet', R)
    box(pl, (0, 0.125, 0), (1.17, 0.03, 1.17))
    for x in (-0.5, 0, 0.5):
        for z in (-0.5, 0, 0.5):
            box(pl, (x, 0.055, z), (0.14, 0.11, 0.14))
    box(pl, (0, 0.015, 0), (1.17, 0.03, 1.17))
    pl.done(bevel=0.004, seg=1)
    tk = Part('ibc_tank', 'tank', R)
    box(tk, (0, 0.655, 0), (1.11, 1.01, 1.11))
    tk.done(bevel=0.06, seg=3)
    cg = Part('ibc_cage', 'cage', R)
    e = 0.575
    for s in (-1, 1):
        for i in range(5):
            o = -e + i * (2 * e / 4)
            tube_path(cg, [(o, 0.14, s * e), (o, 1.19, s * e)], 0.017, seg=6)
            tube_path(cg, [(s * e, 0.14, o), (s * e, 1.19, o)], 0.017, seg=6)
        for y in (0.45, 0.8, 1.19):
            tube_path(cg, [(-e, y, s * e), (e, y, s * e)], 0.017, seg=6)
            tube_path(cg, [(s * e, y, -e), (s * e, y, e)], 0.017, seg=6)
    for o in (-0.3, 0.3):
        tube_path(cg, [(o, 1.19, -e), (o, 1.19, e)], 0.017, seg=6)
    cg.done(bevel=0.0)
    cp = Part('ibc_cap', 'cap', R)
    cyl(cp, (0, 1.155, 0), (0, 1.21, 0), 0.14, seg=24)
    cp.done(bevel=0.006, seg=1)
    vv = Part('ibc_valve', 'valve', R)
    cyl(vv, (0, 0.24, 0.55), (0, 0.24, 0.64), 0.05, seg=16)
    box(vv, (0, 0.3, 0.62), (0.04, 0.1, 0.03))
    vv.done(bevel=0.004, seg=1)
    return R


# ------------------------------------------------------------------ site toilet 1.25 x 2.32 x 1.25 (door +z)
def booth():
    R = mk.root('prop_booth')
    bs = Part('bo_base', 'base', R)
    box(bs, (0, 0.045, 0), (1.27, 0.09, 1.27))
    bs.done(bevel=0.01, seg=1)
    sh = Part('bo_shell', 'shell', R)
    box(sh, (0, 1.15, 0), (1.25, 2.12, 1.25))
    ob = sh.done(bevel=0.03, seg=2)
    cut(ob, *[cbox((sx * 0.627, 1.15, z), (0.02, 1.8, 0.04)) for sx in (-1, 1) for z in (-0.35, 0.0, 0.35)])
    dr = Part('bo_door', 'door', R)
    box(dr, (0, 1.1, 0.632), (0.8, 1.9, 0.03))
    dr.done(bevel=0.008, seg=1)
    rf = Part('bo_roof', 'roof', R)
    box(rf, (0, 2.24, 0), (1.29, 0.1, 1.29))
    sphere(rf, (0, 2.27, 0), 1.0, seg=24, rings=10, scale=(0.6, 0.08, 0.6))
    rf.done(bevel=0.015, seg=2)
    dk = Part('bo_details', 'dark', R)
    box(dk, (0.3, 1.1, 0.655), (0.05, 0.16, 0.04))
    box(dk, (0, 1.98, -0.632), (0.34, 0.22, 0.03))
    cyl(dk, (-0.45, 2.2, -0.45), (-0.45, 2.45, -0.45), 0.05, seg=12)
    dk.done(bevel=0.005, seg=1)
    sg = Part('bo_sign', 'sign', R)
    box(sg, (0, 1.72, 0.65), (0.3, 0.14, 0.01))
    sg.done(bevel=0.0)
    return R


# ------------------------------------------------------------------ cable spool (flanges r 0.8)
def spool():
    R = mk.root('prop_spool')
    f = Part('sp_flanges', 'wood', R)
    for y0 in (0.0, 0.83):
        cyl(f, (0, y0, 0), (0, y0 + 0.07, 0), 0.81, seg=40)
    ob = f.done(bevel=0.008, seg=1)
    cut(ob, *[cbox((x, y + 0.07, 0), (0.008, 0.012, 1.8)) for y in (0.0, 0.83) for x in (-0.48, -0.24, 0.0, 0.24, 0.48)])   # plank seams
    cb = Part('sp_cable', 'cable', R)
    cyl(cb, (0, 0.07, 0), (0, 0.83, 0), 0.6, seg=36)
    for i in range(12):
        torus(cb, (0, 0.1 + i * 0.0625, 0), 0.6, 0.032, axis=(0, 1, 0), seg=28, rseg=5)
    cb.done(bevel=0.0, smooth=60)
    bl = Part('sp_bolts', 'bolt', R)
    for y in (-0.005, 0.905):
        cyl(bl, (0, y, 0), (0, y + 0.01, 0), 0.16, seg=24)
        for k in range(6):
            a = k * math.pi / 3
            cyl(bl, (math.cos(a) * 0.3, y, math.sin(a) * 0.3), (math.cos(a) * 0.3, y + 0.012, math.sin(a) * 0.3), 0.025, seg=8)
    bl.done(bevel=0.0)
    return R


# ------------------------------------------------------------------ pallet 1.2 x 0.122 x 0.8
def pallet():
    R = mk.root('prop_pallet')
    p = Part('pallet', 'board', R)
    for z in (-0.35, 0, 0.35):
        box(p, (0, 0.011, z), (1.2, 0.022, 0.1))
    for i in range(7):
        box(p, (-0.555 + i * 0.185, 0.111, 0), (0.1, 0.022, 0.8))
    p.done(bevel=0.003, seg=1)
    k = Part('pallet_blocks', 'block', R)
    for x in (-0.55, 0, 0.55):
        for z in (-0.35, 0, 0.35):
            box(k, (x, 0.061, z), (0.1, 0.078, 0.1))
    k.done(bevel=0.004, seg=1)
    return R


# ------------------------------------------------------------------ steel drum r 0.3, 0.9 high
def drum():
    R = mk.root('prop_drum')
    d = Part('drum', 'drum', R)
    prof = [(0.0, 0.0), (0.29, 0.0), (0.302, 0.006), (0.302, 0.012), (0.296, 0.02)]
    for yc in (0.3, 0.6):
        prof += [(0.296, yc - 0.03), (0.308, yc - 0.012), (0.308, yc + 0.012), (0.296, yc + 0.03)]
    prof += [(0.296, 0.88), (0.302, 0.888), (0.302, 0.9), (0.29, 0.9), (0.285, 0.886), (0.0, 0.886)]
    lathe(d, prof, (0, 0, 0), (0, 1, 0), seg=36)
    d.done(bevel=0.0, smooth=40)
    b = Part('drum_bungs', 'bung', R)
    for x, r in ((0.17, 0.04), (-0.17, 0.025)):
        cyl(b, (x, 0.884, 0.05), (x, 0.9, 0.05), r, seg=16)
    b.done(bevel=0.002, seg=1)
    return R


# ------------------------------------------------------------------ water barrier, two segments of 0.98
def barrier():
    R = mk.root('prop_barrier')
    prof = [(-0.3, 0.0), (0.3, 0.0), (0.3, 0.1), (0.272, 0.3), (0.205, 0.36), (0.2, 0.985), (0.185, 1.005), (-0.185, 1.005), (-0.2, 0.985), (-0.205, 0.36), (-0.272, 0.3), (-0.3, 0.1)]
    for z0, role in ((-1.0, 'segA'), (0.02, 'segB')):
        s = Part('barrier' + role, role, R)
        prism(s, prof, z0, z0 + 0.98, axis='z')
        ob = s.done(bevel=0.025, seg=2, angle=25)
        cut(ob, cbox((0, 0.06, z0 + 0.49), (0.8, 0.12, 0.34)), *[cbox((sx * 0.21, 0.65, z0 + 0.49), (0.02, 0.4, 0.7)) for sx in (-1, 1)])
        c = Part('barriercap' + role, 'cap', R)
        cyl(c, (0, 1.0, z0 + 0.49), (0, 1.03, z0 + 0.49), 0.065, seg=16)
        c.done(bevel=0.004, seg=1)
    return R


# ------------------------------------------------------------------ wooden crate 0.8 cube
def crate():
    R = mk.root('prop_crate')
    pn = Part('crate_panels', 'panel', R)
    box(pn, (0, 0.4, 0), (0.78, 0.78, 0.78))
    ob = pn.done(bevel=0.004, seg=1)
    cut(ob, *[cbox((0, y, 0), (0.9, 0.006, 0.9)) for y in (0.21, 0.4, 0.59)])   # plank seams
    fr = Part('crate_frame', 'frame', R)
    e, t = 0.4, 0.06
    for sx in (-1, 1):
        for sz in (-1, 1):
            box(fr, (sx * (e - t / 2 + 0.004), 0.4, sz * (e - t / 2 + 0.004)), (t, 0.8, t))
        for y in (t / 2, 0.8 - t / 2):
            box(fr, (sx * (e - t / 2 + 0.004), y, 0), (t, t, 0.8))
            box(fr, (0, y, sx * (e - t / 2 + 0.004)), (0.8, t, t))
    for sx in (-1, 1):   # diagonal braces on the four sides
        box(fr, (sx * 0.405, 0.4, 0), (0.03, 0.07, 0.95), rot=(0.785, 0, 0))
        box(fr, (0, 0.4, sx * 0.405), (0.95, 0.07, 0.03), rot=(0, 0, 0.785 * sx))
    fr.done(bevel=0.005, seg=1)
    return R


roots = [car(), forklift(), tyre(), bale(), sandbags(), ibc(), booth(), spool(), pallet(), drum(), barrier(), crate()]
mk.finish_and_export(os.path.abspath(OUT), roots)
if PREV:
    mk.render_preview(PREV, roots, [(40, 22)], size=(600, 450))
print('EXPORTED', OUT)

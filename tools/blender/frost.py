# Frost pass (Frostpass.js): snowy pines, snowmen, the snowcat, street lamps and the bench.
# Run: blender -b --factory-startup --python tools/blender/frost.py -- <out.glb>
# The snowcat is in Frostpass.js coordinates (north half); the rest is local (origin on the ground).
# Visible surfaces keep to the hitboxes Frostpass.js sets: paint lands where you see something.
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import bmesh
from mathutils import Vector, Matrix
import mk
from mk import Part, box, cyl, lathe, torus, sphere, tube_path, prism, loft, octa
from nature import taper_tube, curve, blob, ngon_lathe

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(__file__), '../../assets/models/frost.glb')
mk.reset()
ROOTS = []


def new_root(name):
    r = mk.root(name)
    ROOTS.append(r)
    return r


def done(*parts, bevel=0.0):
    for p in parts:
        if not p.bm.verts:
            p.bm.free()
            continue
        if bevel:
            p.done(bevel=bevel, seg=1)
        else:
            p.done()


# ------------------------------------------------------------------ pine (h 6, r 1.25: Frostpass.js scales it)
def pine(name, seed, H=6.0, R=1.25):
    rt = new_root(name)
    rnd = random.Random(seed)
    bark = Part(name + '_bark', 'bark', rt)
    nd = Part(name + '_needles', 'needles', rt)
    sn = Part(name + '_snow', 'snow', rt)
    taper_tube(bark, [(0, -0.1, 0), (0, H * 0.3, 0), (0, H * 0.9, 0)], [R * 0.13, R * 0.09, R * 0.03], seg=10, rough=0.1, seed=seed)
    for i in range(4):
        k = i / 4
        tr, th, base = R * (1 - k * 0.72), H * (0.36 - k * 0.04), H * (0.14 + k * 0.62)
        # the core cone, on the hitbox silhouette, with a ragged drooping rim
        n = 22
        rings = []
        ph = rnd.uniform(0, 6)
        for j, (rr, yy) in enumerate(((tr * 1.0, 0.0 if i == 0 else -0.04), (tr * 0.75, 0.18), (tr * 0.5, 0.45), (tr * 0.25, 0.72), (tr * 0.04, 0.98))):
            ring = []
            for q in range(n):
                a = 2 * math.pi * q / n
                jag = 1 + (0.12 * math.sin(a * 7 + ph) if j == 0 else 0.04 * math.sin(a * 5 + ph + j))
                droop = (0.03 * th * (1 + math.sin(a * 5 + ph))) if (j == 0 and i > 0) else 0
                ring.append((math.cos(a) * rr * jag, base + yy * th - droop, math.sin(a) * rr * jag))
            rings.append(ring)
        mk.rings_loft(nd, rings, caps=True)
        # branch fronds lying on the cone (the hitbox follows the cone), each with snow on its back
        m = 9 - i
        for q in range(m):
            a = 2 * math.pi * (q + rnd.uniform(-0.25, 0.25)) / m
            d = Vector((math.cos(a), 0, math.sin(a)))
            f = rnd.uniform(0.15, 0.4)                  # height on the tier (0 rim .. 1 tip)
            rc = tr * (1 - f)
            ctr = d * rc * 0.82 + Vector((0, base + th * f, 0))
            pr = tr * 0.24
            blob(nd, tuple(ctr), pr, seed=seed * 50 + i * 10 + q, sub=2, scale=(1.25 if abs(d.x) > 0.7 else 1, 0.4, 1.25 if abs(d.z) > 0.7 else 1), amp=0.25)
            blob(sn, tuple(ctr + Vector((0, pr * 0.3, 0)) - d * pr * 0.15), pr * 0.8, seed=seed * 70 + i * 10 + q, sub=2, scale=(1.15, 0.25, 1.15), amp=0.2)
        # a snow cap round the top of each tier
        blob(sn, (0, base + th * 0.62, 0), tr * 0.42, seed=seed * 90 + i, sub=2, scale=(1, 0.55, 1), amp=0.18)
    sphere(sn, (0, H * 0.88 + 0.12, 0), 0.14, seg=10, rings=6, scale=(1, 0.7, 1))
    bark.done()
    nd.done(weighted=False, smooth=70)
    sn.done(weighted=False, smooth=180)


pine('frost_pine_a', 1)
pine('frost_pine_b', 2)


# ------------------------------------------------------------------ snowman (two: with and without hat)
def snowman(name, hat):
    rt = new_root(name)
    sn = Part(name + '_snow', 'snow', rt)
    coal = Part(name + '_coal', 'coal', rt)
    car = Part(name + '_carrot', 'carrot', rt)
    sc = Part(name + '_scarf', 'scarf', rt)
    wd = Part(name + '_twig', 'twig', rt)
    hp = Part(name + '_hat', 'hat', rt)
    for i, (r, y) in enumerate(((0.72, 0.62), (0.52, 1.45), (0.36, 2.0))):
        blob(sn, (0, y, 0), r, seed=11 + i, sub=3, scale=(1, 0.96, 1), amp=0.035, freq=2.2, flat_bottom=0.0 if i == 0 else None)
    # rolled-up snow round the foot
    blob(sn, (0, 0.06, 0), 0.78, seed=19, sub=2, scale=(1, 0.12, 1), amp=0.2)
    # carrot nose: a ridged cone
    pts = [(0, 2.0, -0.3), (0, 1.99, -0.5), (0, 1.97, -0.68)]
    taper_tube(car, pts, [0.065, 0.04, 0.008], seg=10, rough=0.15, seed=3)
    for dx in (-0.13, 0.13):
        sphere(coal, (dx, 2.1, -0.315), 0.045, seg=10, rings=7)
    for i in range(5):   # coal smile
        a = math.radians(-40 + 20 * i)
        x, y = math.sin(a) * 0.16, 1.9 - math.cos(a) * 0.06
        z = -math.sqrt(max(0.0, 0.36 ** 2 - x * x - (y - 2.0) ** 2)) + 0.01
        sphere(coal, (x, y, z), 0.026, seg=8, rings=5)
    for y in (1.3, 1.5, 1.7):
        sphere(coal, (0, y, -math.sqrt(0.27 - (y - 1.45) ** 2) - 0.01), 0.05, seg=10, rings=6, scale=(1, 1, 0.6))
    # scarf: a thick knitted ring with ribs and two hanging ends with fringes
    torus(sc, (0, 1.82, 0), 0.36, 0.085, axis=(0, 1, 0), seg=28, rseg=10)
    for i in range(14):
        a = 2 * math.pi * i / 14
        torus(sc, (math.cos(a) * 0.36, 1.82, math.sin(a) * 0.36), 0.088, 0.012, axis=(-math.sin(a), 0, math.cos(a)), seg=10, rseg=4)
    for j, (x0, ang) in enumerate(((0.2, 0.0), (0.3, 0.15))):
        box(sc, (x0, 1.53 - j * 0.04, -0.38 - j * 0.02), (0.17, 0.52, 0.045), (0.25, 0, ang))
        for f in range(5):
            cyl(sc, (x0 - 0.06 + f * 0.03 + math.sin(ang) * 0.27, 1.27 - j * 0.04, -0.44 - j * 0.02), (x0 - 0.06 + f * 0.03 + math.sin(ang) * 0.3, 1.18 - j * 0.04, -0.46 - j * 0.02), 0.012, 0.008, seg=5)
    # twig arms with fingers
    for d in (-1, 1):
        a = (d * 0.45, 1.55, 0)
        b = (d * 0.95, 1.9, 0.05)
        c = (d * 1.25, 2.12, -0.05)
        taper_tube(wd, [a, b, c], [0.035, 0.025, 0.012], seg=6)
        for f, (dx, dy) in enumerate(((0.15, 0.18), (0.22, 0.0), (0.05, 0.22))):
            taper_tube(wd, [b if f == 0 else c, (c[0] + d * dx, c[1] + dy, c[2] + 0.02 * f)], [0.015, 0.006], seg=5)
    if hat:   # top hat with a band
        cyl(hp, (0, 2.29, 0), (0, 2.34, 0), 0.38, 0.37, seg=28)
        lathe(hp, [(0.235, 0), (0.245, 0.2), (0.255, 0.38), (0.0, 0.39)], (0, 2.33, 0), (0, 3.33, 0), seg=28)
        band = Part(name + '_band', 'band', rt)
        torus(band, (0, 2.38, 0), 0.245, 0.022, axis=(0, 1, 0), seg=28, rseg=4)
        done(band)
    done(sn, coal, car, sc, wd, hp)


snowman('frost_snowman_hat', True)
snowman('frost_snowman', False)


# ------------------------------------------------------------------ snowcat (Frostpass.js coordinates)
def snowcat():
    rt = new_root('frost_snowcat')
    body = Part('cat_body', 'body', rt)
    dark = Part('cat_dark', 'dark', rt)
    metal = Part('cat_metal', 'metal', rt)
    steel = Part('cat_steel', 'steel', rt)
    glass = Part('cat_glass', 'glass', rt)
    yel = Part('cat_yellow', 'yellow', rt)
    glow = Part('cat_glow', 'glow', rt)
    sn = Part('cat_snow', 'snow', rt)
    rub = Part('cat_rubber', 'rubber', rt)
    # tracks: a slightly rounded loop, grousers over the top and the ends, road wheels on the outside
    for z0, z1 in ((6.5, 7.3), (8.5, 9.3)):
        prof = [(12.0, 0.12), (12.12, 0.0), (17.08, 0.0), (17.2, 0.12), (17.2, 0.86), (17.06, 1.0), (12.14, 1.0), (12.0, 0.86)]
        prism(rub, prof, z0, z1, axis='z')
        for x in [12.16 + 0.3 * i for i in range(17)]:
            box(dark, (x, 1.03, (z0 + z1) / 2), (0.1, 0.06, z1 - z0 + 0.04))
        outer = z0 if z0 < 7 else z1
        sgn = -1 if z0 < 7 else 1
        for x in (12.9, 13.9, 14.9, 15.9):
            cyl(metal, (x, 0.45, outer), (x, 0.45, outer + sgn * 0.05), 0.36, 0.36, seg=24)
            cyl(steel, (x, 0.45, outer + sgn * 0.05), (x, 0.45, outer + sgn * 0.09), 0.14, 0.12, seg=16)
            for b in range(6):   # bolts
                a = 2 * math.pi * b / 6
                cyl(dark, (x + math.cos(a) * 0.22, 0.45 + math.sin(a) * 0.22, outer + sgn * 0.05), (x + math.cos(a) * 0.22, 0.45 + math.sin(a) * 0.22, outer + sgn * 0.075), 0.025, 0.025, seg=6)
        for x in (12.35, 16.85):   # sprocket and idler
            cyl(metal, (x, 0.5, outer), (x, 0.5, outer + sgn * 0.06), 0.3, 0.3, seg=20)
            for t in range(10):
                a = 2 * math.pi * t / 10
                box(dark, (x + math.cos(a) * 0.32, 0.5 + math.sin(a) * 0.32, outer + sgn * 0.03), (0.08, 0.08, 0.05), (0, 0, a))
    box(dark, (14.6, 0.65, 7.9), (5.0, 0.7, 1.2))      # chassis between the tracks
    # main body: chamfered, front hood lower (hitbox 12.5..16.2, 0.6/1.0..1.7, 6.8..9.0)
    sec = octa(1.1, 0.6, 1.7, 0.05, 0.12)
    loft(body, [(12.5, [(z + 7.9, y) for z, y in sec]), (16.2, [(z + 7.9, y) for z, y in sec])], axis='x')
    box(body, (12.25, 1.225, 7.9), (0.5, 0.45, 1.2))  # nose (12.0 .. 12.5)
    for i in range(6):   # grille slats
        box(dark, (11.995, 1.1 + i * 0.06, 7.9), (0.02, 0.03, 1.0))
    for z in (7.45, 8.35):   # headlights
        cyl(steel, (12.0, 1.38, z), (11.96, 1.38, z), 0.09, 0.09, seg=16)
        cyl(glow, (11.96, 1.38, z), (11.95, 1.38, z), 0.075, 0.075, seg=16)
    for s, z in ((-1, 6.8), (1, 9.0)):   # side vents, a step and a stripe
        for i in range(5):
            box(dark, (12.8 + i * 0.12, 1.2, z + s * 0.005), (0.05, 0.35, 0.02))
        box(yel, (14.3, 0.72, z + s * 0.005), (3.6, 0.08, 0.02))
        box(steel, (13.2, 0.95, z + s * 0.12), (0.5, 0.05, 0.24))
    # cab: pillars, a dark glass box inside, a white roof with a light bar
    box(body, (14.5, 1.825, 7.9), (2.2, 0.25, 2.0))
    for x in (13.475, 15.525):
        for z in (6.975, 8.825):
            box(body, (x, 2.375, z), (0.15, 0.85, 0.15))
    box(glass, (14.5, 2.375, 7.9), (1.96, 0.85, 1.9))
    for x in (13.4, 15.6):   # window frames (front / back), door frame on the sides
        box(body, (x, 2.375, 7.9), (0.03, 0.06, 1.9))
    for z in (6.9, 8.9):
        box(body, (14.5, 2.375, z), (2.1, 0.05, 0.03))
        box(dark, (14.9, 2.1, z), (0.12, 0.04, 0.04))      # door handle
        cyl(dark, (13.3, 2.5, z), (13.15, 2.5, z + (0.25 if z > 8 else -0.25)), 0.02, 0.02, seg=6)    # mirror arm
        box(dark, (13.15, 2.45, z + (0.3 if z > 8 else -0.3)), (0.05, 0.2, 0.14))
    box(mk_white := Part('cat_white', 'white', rt), (14.5, 2.875, 7.9), (2.3, 0.15, 2.1))
    blob(sn, (14.5, 2.97, 7.9), 1.0, seed=7, sub=3, scale=(1.08, 0.08, 0.95), amp=0.12)
    box(dark, (14.5, 3.01, 7.9), (1.2, 0.12, 1.0))     # light bar
    for z in (7.55, 8.25):
        box(glow, (14.5, 3.13, z), (0.5, 0.13, 0.2))
    cyl(dark, (15.8, 1.7, 7.12), (15.8, 2.2, 7.12), 0.05, 0.05, seg=10)    # exhaust
    cyl(dark, (15.8, 2.2, 7.12), (15.8, 2.28, 7.12), 0.06, 0.05, seg=10)
    # blade: a gently curved moldboard (front at x 11.3) on hydraulic arms
    n = 10
    secs = []
    for i in range(n + 1):
        y = 0.1 + 1.0 * i / n
        bow = 0.08 * math.sin(math.pi * i / n)
        secs.append((y, bow))
    tmp_pts = []
    for zi, z in enumerate((6.2, 6.6, 7.9, 9.2, 9.6)):
        wing = 0.06 if zi in (0, 4) else 0.0
        tmp_pts.append([(11.3 + bow - wing, y, z) for y, bow in secs] + [(11.55, y, z) for y, bow in reversed(secs)])
    mk.rings_loft(yel, tmp_pts, caps=True)
    box(steel, (11.48, 0.15, 7.9), (0.35, 0.1, 3.4))   # cutting edge
    box(yel, (11.78, 0.62, 7.9), (0.44, 0.96, 3.3))    # the frame behind the moldboard (fills the hitbox to 12.0)
    for z in (6.6, 7.9, 9.2):
        box(dark, (11.78, 0.62, z), (0.46, 0.9, 0.08))
    for z in (7.0, 8.8):
        cyl(steel, (11.6, 0.8, z), (12.3, 0.95, z), 0.07, 0.07, seg=10)
        cyl(metal, (11.6, 0.8, z), (11.95, 0.87, z), 0.09, 0.09, seg=10)
        box(dark, (11.6, 0.7, z), (0.12, 0.25, 0.12))
    # tiller: comb box with ribs and a rubber finisher flap
    box(body, (17.5, 0.55, 7.9), (0.6, 0.5, 2.2))
    for i in range(9):
        box(dark, (17.81, 0.55, 6.95 + i * 0.24), (0.03, 0.42, 0.05))
    box(rub, (17.5, 0.2, 7.9), (0.6, 0.2, 2.2))
    for i in range(22):
        box(rub, (17.78, 0.06, 6.85 + i * 0.1), (0.04, 0.12, 0.04))
    # snow piled on the engine hood
    blob(sn, (12.9, 1.72, 7.9), 0.5, seed=8, sub=2, scale=(0.9, 0.12, 2.0), amp=0.25)
    done(body, bevel=0.025)
    done(mk_white, bevel=0.03)
    done(dark, metal, steel, glass, yel, glow, rub)
    sn.done(weighted=False, smooth=180)


snowcat()


# ------------------------------------------------------------------ street lamp post (the lantern head stays Frostpass.js's)
def street_lamp():
    rt = new_root('frost_streetlamp')
    m = Part('lamp_iron', 'iron', rt)
    lathe(m, [(0.2, 0.0), (0.2, 0.05), (0.17, 0.08), (0.17, 0.14), (0.19, 0.17), (0.16, 0.24), (0.165, 0.3), (0.12, 0.36), (0.125, 0.4),
              (0.095, 0.44), (0.095, 0.48)], (0, 0, 0), (0, 1, 0), seg=20)
    # fluted shaft
    n = 16
    rings = []
    for yy in (0.46, 0.8, 1.6, 2.4, 3.0):
        rings.append([(math.cos(2 * math.pi * k / n) * (0.088 + (0.012 if k % 2 else 0)), yy, math.sin(2 * math.pi * k / n) * (0.088 + (0.012 if k % 2 else 0))) for k in range(n)])
    mk.rings_loft(m, rings, caps=False)
    for y in (0.8, 2.95):
        torus(m, (0, y, 0), 0.1, 0.022, axis=(0, 1, 0), seg=20, rseg=6)
    lathe(m, [(0.09, 0), (0.13, 0.05), (0.11, 0.1), (0.08, 0.16), (0.1, 0.2), (0.14, 0.22)], (0, 3.0, 0), (0, 4.0, 0), seg=16)
    for a in range(4):   # small scrolls under the head
        ang = a * math.pi / 2
        d = Vector((math.cos(ang), 0, math.sin(ang)))
        pts = [tuple(d * (0.09 + 0.14 * math.sin(t * 2.6)) + Vector((0, 2.9 + 0.3 * t, 0))) for t in (0, 0.2, 0.4, 0.6, 0.8, 1.0)]
        tube_path(m, pts, 0.014, seg=6)
    m.done()
    sn = Part('lamp_snow', 'snow', rt)
    blob(sn, (0, 0.47, 0), 0.19, seed=4, sub=2, scale=(1, 0.18, 1), amp=0.2)
    sn.done(weighted=False, smooth=180)


street_lamp()


# ------------------------------------------------------------------ bench (origin at its x0 / z0 corner, 2.4 x 0.5 x 0.5 box)
def bench():
    rt = new_root('frost_bench')
    w = Part('bench_wood', 'wood', rt)
    ir = Part('bench_iron', 'iron', rt)
    sn = Part('bench_snow', 'snow', rt)
    for i in range(6):   # seat planks, a little over the box
        box(w, (1.2, 0.47, 0.04 + i * 0.084), (2.44, 0.06, 0.076))
    for i in range(12):  # front and back boards (the box is solid to the ground)
        box(w, (0.1 + i * 0.2, 0.22, 0.02), (0.19, 0.44, 0.04))
        box(w, (0.1 + i * 0.2, 0.22, 0.48), (0.19, 0.44, 0.04))
    for x in (0.03, 2.37):
        box(w, (x, 0.22, 0.25), (0.06, 0.44, 0.46))
    for x in (0.12, 1.2, 2.28):   # iron straps and a curved back
        box(ir, (x, 0.22, -0.005), (0.06, 0.44, 0.012))
        box(ir, (x, 0.22, 0.505), (0.06, 0.44, 0.012))
        tube_path(ir, [(x, 0.5, 0.575), (x, 0.72, 0.585), (x, 0.97, 0.575)], 0.022, seg=6)
    for y in (0.6, 0.7, 0.8, 0.9):
        box(w, (1.2, y, 0.5125), (2.2, 0.098, 0.105))
    blob(sn, (1.2, 0.5, 0.21), 0.6, seed=9, sub=3, scale=(1.9, 0.08, 0.35), amp=0.2)
    blob(sn, (1.2, 0.97, 0.51), 0.5, seed=10, sub=2, scale=(2.2, 0.06, 0.08), amp=0.2)
    done(w, bevel=0.008)
    done(ir)
    sn.done(weighted=False, smooth=180)


bench()


def bent_rail(part, path, radius, sides):
    # Transport one cross-section along each bend so the tubing never twists
    # or pinches as the rail turns from horizontal to vertical.
    points = list(map(Vector, path))
    tangents = [(b-a).normalized() for a, b in zip(points, points[1:])]
    axis = tangents[0].orthogonal().normalized()
    previous = tangents[0]
    rings = []
    for i, point in enumerate(points):
        tangent = (tangents[max(i-1, 0)] + tangents[min(i, len(tangents)-1)]).normalized()
        axis = previous.rotation_difference(tangent) @ axis
        other = tangent.cross(axis)
        rings.append([point + radius * (axis * math.cos(j*math.tau/sides)
                                      + other * math.sin(j*math.tau/sides)) for j in range(sides)])
        previous = tangent
    mk.rings_loft(part, rings)


def lift_chair():
    # Local -Z faces the direction of travel. Origin is the cable grip.
    rt = new_root('frost_lift')
    steel, rubber, shell, snow, amber = [
        Part('lift_' + role, role, rt)
        for role in ('steel', 'rubber', 'shell', 'snow', 'amber')
    ]
    # The hanger steps out around the rollers, then sweeps back to the seat.
    bent_rail(steel, [(0, 0, 0), (-.18, -.03, 0), (-.24, -.18, .04),
                      (-.24, -.44, .14), (-.16, -.58, .25), (0, -.73, .32),
                      (0, -1.12, .32)], .059, 8)
    cyl(rubber, (0, 0, -.235), (0, 0, .235), .076, seg=8)
    for z in (-.14, .14):
        cyl(steel, (0, 0, z-.036), (0, 0, z+.036), .096, seg=8)
    box(steel, (0, -1.055, .32), (.38, .14, .14))
    box(amber, (0, -1.05, .24), (.27, .066, .03))
    for s in (-1, 1):
        bent_rail(steel, [(0, -1.08, .32), (.54*s, -1.15, .32), (.82*s, -1.36, .32),
                          (.877*s, -1.57, .32), (.877*s, -2.29, .28),
                          (.877*s, -2.445, .13), (.877*s, -2.445, -.345)], .044, 7)
        x = .4*s
        # Thick bolstered seats and pitched backrests, with a matching head pad.
        box(rubber, (x, -2.32, -.097), (.77, .16, .65))
        box(rubber, (x, -1.97, .188), (.767, .64, .15), (.136, 0, 0))
        box(shell, (x, -1.587, .23), (.73, .195, .199), (.136, 0, 0))
        box(snow, (x, -1.59, .122), (.43, .037, .025))
        for dx in (-.275, .275):
            box(shell, (x+dx, -1.965, .096), (.069, .514, .05), (.136, 0, 0))
        box(shell, (x, -2.303, -.421), (.69, .1, .06))
        box(rubber, (.825*s, -2.07, -.057), (.102, .084, .5))
        cyl(steel, (.825*s, -2.42, -.24), (.825*s, -2.07, -.24), .028, seg=6)
        # Hinged front bar with an individual T-shaped footrest per passenger.
        cyl(rubber, (.811*s, -1.75, .21), (.947*s, -1.75, .21), .115, seg=10)
        cyl(amber, (.947*s, -1.75, .21), (.97*s, -1.75, .21), .073, seg=8)
        bent_rail(steel, [(.91*s, -1.75, .21), (.91*s, -1.9, -.42),
                          (.82*s, -1.94, -.54), (0, -1.94, -.54)], .035, 7)
        cyl(rubber, (.09*s, -1.94, -.54), (.73*s, -1.94, -.54), .056, seg=8)
        bent_rail(steel, [(x, -1.94, -.54), (x, -2.68, -.61), (x, -2.87, -.75)], .026, 6)
        box(rubber, (x, -2.87, -.75), (.583, .058, .162))
        box(amber, (x, -2.872, -.833), (.49, .031, .012))
    # Painted underside and a white double-peak crest, legible from the piste.
    box(shell, (0, -2.434, -.06), (1.7, .116, .76))
    box(shell, (0, -2.005, .315), (1.67, .79, .124), (.117, 0, 0))
    for x in (-.57, .57):
        box(steel, (x, -2.504, -.06), (.079, .044, .732))
        box(snow, (x, -2.02, .387), (.39, .061, .041))
    for x, y, w in [(-.096, -2.055, .21), (.11, -2.035, .159)]:
        prism(snow, [(x-w,y-.114), (x,y+w), (x+w,y-.114),
                     (x+w*.61,y-.114), (x,y+w*.42), (x-w*.61,y-.114)], .35,.412,'z')
    done(rubber, bevel=.036)
    done(shell, bevel=.032)
    done(snow, steel, amber)


lift_chair()

mk.finish_and_export(OUT, ROOTS)
print('exported', OUT)

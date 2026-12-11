# Magic stadium (Stadium.js): cauldrons, training hoops, the giant chess pieces, the ball crate and
# the travel trunks.
# Run: blender -b --factory-startup --python tools/blender/stadium.py -- <out.glb>
# Local models, origin on the ground at the spot Stadium.js places them. Visible surfaces keep to
# Stadium.js's hitboxes (paint lands where you see something).
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import bmesh
from mathutils import Vector, Matrix
import mk
from mk import Part, box, cyl, lathe, torus, sphere, tube_path, prism, loft, octa
from nature import taper_tube, blob, ngon_lathe

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(__file__), '../../assets/models/stadium.glb')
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
        elif bevel:
            p.done(bevel=bevel, seg=1)
        else:
            p.done(smooth=smooth)


# ------------------------------------------------------------------ cauldron on a stone hearth
def cauldron():
    rt = new_root('stadium_cauldron')
    iron = Part('cau_iron', 'iron', rt)
    dark = Part('cau_dark', 'dark', rt)
    stone = Part('cau_stone', 'stone', rt)
    pot = Part('cau_potion', 'potion', rt)
    glow = Part('cau_glow', 'glow', rt)
    wood = Part('cau_wood', 'wood', rt)
    # hearth ring (disc r .62 to 0.45 m): eight stone blocks with glowing vents between them
    for i in range(8):
        a = 2 * math.pi * i / 8
        m = Matrix.Rotation(-a, 4, 'Y')
        c = Vector((math.cos(a) * 0.55, 0.22, math.sin(a) * 0.55))
        box(stone, tuple(c), (0.2, 0.44, 0.42), (0, -a, 0))
        cv = Vector((math.cos(a + math.pi / 8) * 0.6, 0.18, math.sin(a + math.pi / 8) * 0.6))
        box(glow, tuple(cv), (0.04, 0.22, 0.2), (0, -(a + math.pi / 8), 0))
    ngon_lathe(stone, [(0.7, 0.42), (0.7, 0.47), (0.55, 0.5)], n=16)
    cyl(glow, (0, 0.05, 0), (0, 0.3, 0), 0.5, 0.5, seg=16)              # embers inside
    for i in range(5):
        a = i * 1.257
        cyl(wood, (math.cos(a) * 0.45, 0.42, math.sin(a) * 0.45), (math.cos(a + 0.4) * 0.75, 0.47, math.sin(a + 0.4) * 0.75), 0.05, 0.05, seg=6)
    # the pot: full belly over the disc (r .95 from 0.45 to 1.28 m), thick rim, rivets, ring handles
    prof = [(0.3, 0.42), (0.7, 0.44), (0.88, 0.5), (0.97, 0.62), (1.02, 0.82), (1.0, 1.0), (0.94, 1.12), (0.9, 1.18), (0.97, 1.2),
            (1.0, 1.24), (0.98, 1.29), (0.86, 1.29), (0.84, 1.18)]
    lathe(iron, prof, (0, 0, 0), (0, 1, 0), seg=36)
    torus(dark, (0, 0.82, 0), 1.025, 0.025, axis=(0, 1, 0), seg=36, rseg=5)
    for i in range(18):
        a = 2 * math.pi * i / 18
        sphere(dark, (math.cos(a) * 1.02, 0.9, math.sin(a) * 1.02), 0.025, seg=6, rings=4)
    for s in (-1, 1):
        torus(dark, (s * 1.05, 1.0, 0), 0.12, 0.025, axis=(0, 0, 1), seg=16, rseg=5)
        box(dark, (s * 1.0, 1.1, 0), (0.06, 0.1, 0.08))
    # the potion's surface, with bubbles
    cyl(pot, (0, 1.17, 0), (0, 1.2, 0), 0.88, 0.88, seg=36)
    rnd = random.Random(5)
    for i in range(9):
        a, r = rnd.uniform(0, 6.3), rnd.uniform(0.1, 0.7)
        sphere(pot, (math.cos(a) * r, 1.21, math.sin(a) * r), rnd.uniform(0.04, 0.09), seg=10, rings=6, scale=(1, 0.6, 1))
    done(iron, smooth=50)
    done(dark, stone, pot, glow, wood)


cauldron()


# ------------------------------------------------------------------ training hoop (ring in the x-y plane, centre at 2 m)
def hoop():
    rt = new_root('stadium_hoop')
    gold = Part('hoop_gold', 'gold', rt)
    stone = Part('hoop_stone', 'stone', rt)
    wood = Part('hoop_wood', 'wood', rt)
    rune = Part('hoop_rune', 'rune', rt)
    ngon_lathe(stone, [(0.48, 0), (0.48, 0.1), (0.4, 0.16), (0.3, 0.2)], n=12)
    ngon_lathe(wood, [(0.25, 0.18), (0.24, 0.6), (0.25, 0.95)], n=8, phase=math.pi / 8)   # octagonal post over the round hitbox
    for y in (0.35, 0.7):
        ngon_lathe(gold, [(0.27, y - 0.03), (0.27, y + 0.03)], n=8, phase=math.pi / 8)
    lathe(gold, [(0.26, 0), (0.28, 0.04), (0.18, 0.08), (0.12, 0.12)], (0, 0.95, 0), (0, 1.95, 0), seg=12)
    torus(gold, (0, 2.0, 0), 1.0, 0.085, axis=(0, 0, 1), seg=64, rseg=10)
    for k in range(16):   # rune band: small studs round the front and back
        a = 2 * math.pi * k / 16
        for zz in (-0.08, 0.08):
            sphere(rune, (math.cos(a) * 1.0, 2.0 + math.sin(a) * 1.0, zz), 0.03, seg=6, rings=4)
    for a in (0, math.pi / 2, math.pi):
        sphere(gold, (math.cos(a) * 1.0, 2.0 + math.sin(a) * 1.0, 0), 0.13, seg=12, rings=8)
    lathe(gold, [(0.12, 0), (0.06, 0.2), (0.01, 0.35)], (0, 3.08, 0), (0, 4.08, 0), seg=10)
    done(gold, stone, wood, rune)


hoop()


# ------------------------------------------------------------------ chess pieces (marble role; dark trim)
def rook():
    rt = new_root('stadium_rook')
    m = Part('rook_marble', 'marble', rt)
    d = Part('rook_trim', 'trim', rt)
    lathe(m, [(0, 0), (0.98, 0), (0.98, 0.16), (0.9, 0.24), (0.94, 0.36), (0.8, 0.42), (0.74, 0.6), (0.7, 1.4), (0.69, 2.3), (0.76, 2.38),
              (0.88, 2.5), (0.92, 2.6), (0.92, 3.1), (0.0, 3.1)], (0, 0, 0), (0, 1, 0), seg=40)
    torus(d, (0, 2.5, 0), 0.9, 0.05, axis=(0, 1, 0), seg=40, rseg=6)
    torus(d, (0, 0.2, 0), 0.97, 0.04, axis=(0, 1, 0), seg=40, rseg=6)
    for k in range(6):   # merlons above the top (3.1 .. 3.5)
        a = k * math.pi / 3
        mm = Matrix.Rotation(-a, 4, 'Y')
        box(m, (math.cos(a) * 0.74, 3.3, math.sin(a) * 0.74), (0.34, 0.4, 0.32), (0, -a, 0))
    for row in range(5):   # masonry joints on the tower
        y = 0.9 + row * 0.32
        torus(d, (0, y, 0), 0.705, 0.012, axis=(0, 1, 0), seg=40, rseg=4)
    for k in range(3):   # arrow slits
        a = k * 2 * math.pi / 3 + 0.4
        box(d, (math.cos(a) * 0.69, 1.7, math.sin(a) * 0.69), (0.05, 0.4, 0.12), (0, -a, 0))
    done(m, d, smooth=35)


def knight():
    rt = new_root('stadium_knight')
    m = Part('knight_marble', 'marble', rt)
    d = Part('knight_trim', 'trim', rt)
    eye = Part('knight_eye', 'eye', rt)
    lathe(m, [(0, 0), (0.92, 0), (0.92, 0.16), (0.83, 0.24), (0.85, 0.36), (0.72, 0.42), (0.7, 0.6), (0, 0.6)], (0, 0, 0), (0, 1, 0), seg=40)
    torus(d, (0, 0.2, 0), 0.91, 0.035, axis=(0, 1, 0), seg=40, rseg=6)

    # the head's outline as Stadium.js draws it (shape x -> -z, y + 0.6), sampled along its curves
    def q(p0, c, p1, n=6):
        return [((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1]) for t in [i / n for i in range(1, n + 1)]]
    pts = [(-0.55, 0), (0.55, 0), (0.5, 0.9)]
    pts += q((0.5, 0.9), (0.8, 1.5), (0.35, 2.0))
    pts += [(-0.1, 2.25)]
    pts += q((-0.1, 2.25), (-0.45, 2.15), (-0.9, 1.55))
    pts += [(-1.05, 1.2)]
    pts += q((-1.05, 1.2), (-0.9, 1.0), (-0.5, 1.15))
    pts += q((-0.5, 1.15), (-0.6, 0.6), (-0.55, 0.0))[:-1]
    prof = [(-x, y + 0.6) for x, y in pts]
    hd = Part('knight_head_tmp', 'marble', rt)
    prism(hd, prof, -0.44, 0.44, axis='x')
    ob = hd.done(bevel=0.05, seg=2, angle=30)
    mk.apply_all(ob)
    # mane ridge, ears, eyes, nostrils and a bridle
    mane = [(0.0, 2.85, 0.2), (0.0, 2.75, -0.15), (0.0, 2.4, -0.45), (0.0, 2.0, -0.55), (0.0, 1.5, -0.5), (0.0, 1.0, -0.45)]
    taper_tube(d, mane, [0.06, 0.1, 0.12, 0.12, 0.11, 0.08], seg=8)
    for k in range(10):   # mane locks
        p = Vector(mane[min(5, k // 2)]).lerp(Vector(mane[min(5, k // 2 + 1)]), (k % 2) * 0.5)
        sphere(d, tuple(p + Vector((0, 0, -0.06))), 0.09, seg=8, rings=6, scale=(0.9, 1.2, 0.8))
    for s in (-1, 1):
        prism(m, [(-0.05, 2.75), (0.15, 2.75), (0.02, 3.05)], s * 0.2 - 0.07, s * 0.2 + 0.07, axis='x')
        sphere(eye, (s * 0.44, 2.15, 0.5), 0.07, seg=10, rings=8)
        sphere(d, (s * 0.2, 1.68, 1.07), 0.05, seg=8, rings=6)
        tube_path(d, [(s * 0.46, 1.95, 0.2), (s * 0.47, 1.75, 0.7), (s * 0.4, 1.62, 1.0)], 0.022, seg=5)
    done(m, d, eye, smooth=40)


def pawn():
    rt = new_root('stadium_pawn')
    m = Part('pawn_marble', 'marble', rt)
    d = Part('pawn_trim', 'trim', rt)
    lathe(m, [(0, 0), (0.64, 0), (0.64, 0.16), (0.58, 0.24), (0.6, 0.36), (0.5, 0.42), (0.4, 0.5), (0.33, 0.8), (0.29, 1.12), (0.42, 1.2),
              (0.44, 1.24), (0.3, 1.3), (0.26, 1.36), (0.31, 1.46), (0.34, 1.58), (0.3, 1.7), (0.18, 1.77), (0.0, 1.79)], (0, 0, 0), (0, 1, 0), seg=32)
    torus(d, (0, 0.2, 0), 0.63, 0.03, axis=(0, 1, 0), seg=32, rseg=5)
    torus(d, (0, 1.22, 0), 0.43, 0.025, axis=(0, 1, 0), seg=32, rseg=5)
    done(m, d, smooth=35)


def king():   # lying along +x from its foot at x 0 (Stadium.js puts the foot at -15.4), axis at 0.5 m
    rt = new_root('stadium_king')
    m = Part('king_marble', 'marble', rt)
    d = Part('king_trim', 'trim', rt)
    prof = [(0, 0), (0.55, 0), (0.55, 0.14), (0.48, 0.2), (0.5, 0.26), (0.44, 0.34), (0.38, 0.8), (0.37, 1.6), (0.5, 1.7), (0.52, 1.74),
            (0.36, 1.84), (0.33, 1.95), (0.42, 2.3), (0.44, 2.4), (0.3, 2.52), (0.16, 2.6), (0, 2.62)]
    lathe(m, prof, (0, 0.5, 0), (1, 0.5, 0), seg=32)
    torus(d, (0.14, 0.5, 0), 0.55, 0.03, axis=(1, 0, 0), seg=32, rseg=5)
    torus(d, (1.72, 0.5, 0), 0.51, 0.03, axis=(1, 0, 0), seg=32, rseg=5)
    for k in range(8):   # crown points
        a = 2 * math.pi * k / 8
        sphere(d, (2.42, 0.5 + math.cos(a) * 0.44, math.sin(a) * 0.44), 0.05, seg=8, rings=5)
    done(m, d, smooth=35)


def broken_cross():   # the cross knocked off the king: a stub and a lying arm (each on its own hitbox)
    rt = new_root('stadium_cross')
    m = Part('cross_marble', 'marble', rt)
    box(m, (-12.45, 0.5, 2.15), (0.5, 0.3, 0.3))
    box(m, (-11.65, 0.14, 2.85), (0.5, 0.28, 0.5))
    for i, (x, y, z) in enumerate(((-11.55, 0.3, 2.75), (-11.75, 0.3, 2.95))):
        blob(m, (x, y, z), 0.05, seed=i, sub=1, amp=0.3)
    done(m, bevel=0.02)


rook(); knight(); pawn(); king(); broken_cross()


# ------------------------------------------------------------------ ball crate (centre; 2.9 x 1.05 x 1.7) with the balls
def crate():
    rt = new_root('stadium_crate')
    wood = Part('crate_wood', 'wood', rt)
    dark = Part('crate_dark', 'darkwood', rt)
    iron = Part('crate_iron', 'iron', rt)
    gold = Part('crate_gold', 'gold', rt)
    lea = Part('crate_leather', 'leather', rt)
    strap = Part('crate_strap', 'strap', rt)
    box(dark, (0, 0.43, 0), (2.88, 0.84, 1.68))
    for i in range(6):   # planks on the long sides and the ends
        y = 0.07 + i * 0.14
        box(wood, (0, y, -0.85), (2.86, 0.12, 0.03))
        box(wood, (0, y, 0.85), (2.86, 0.12, 0.03))
        box(wood, (-1.45, y, 0), (0.03, 0.12, 1.66))
        box(wood, (1.45, y, 0), (0.03, 0.12, 1.66))
    box(wood, (0, 0.95, 0), (3.0, 0.2, 1.8))                          # lid
    for x in (-1.0, 0.0, 1.0):
        box(iron, (x, 0.53, 0), (0.14, 1.08, 1.74))
        for z in (-0.87, 0.87):
            for y in (0.25, 0.6, 0.95):
                sphere(gold, (x + 0.04, y, z), 0.02, seg=6, rings=4)
    for sx in (-1, 1):
        for sz in (-1, 1):
            box(gold, (sx * 1.45, 0.54, sz * 0.85), (0.16, 1.08, 0.16))
    torus(gold, (0, 0.55, -0.88), 0.12, 0.02, axis=(0, 0, 1), seg=16, rseg=4)
    # balls on top (each with a hitbox in Stadium.js): a red leather one, two iron ones, and their straps
    sphere(lea, (-0.6, 1.33, 0), 0.3, seg=24, rings=16)
    for k in range(4):   # stitched seams
        a = k * math.pi / 4
        torus(strap, (-0.6, 1.33, 0), 0.302, 0.006, axis=(math.cos(a), 0, math.sin(a)), seg=24, rseg=3)
    for x in (0.35, 0.95):
        sphere(iron, (x, 1.27, 0), 0.22, seg=20, rings=14)
        torus(strap, (x, 1.27, 0), 0.225, 0.008, axis=(0, 1, 0), seg=20, rseg=3)
    for x in (-0.6, 0.35, 0.95):
        torus(strap, (x, 1.27, 0), 0.24, 0.025, axis=(1, 0, 0), seg=18, rseg=5)
    done(wood, dark, bevel=0.008)
    done(iron, gold, lea, strap)


crate()


# ------------------------------------------------------------------ travel trunk (1.7 x 0.88 x 0.95; long side along x)
def trunk():
    rt = new_root('stadium_trunk')
    lea = Part('trunk_leather', 'leather', rt)
    strap = Part('trunk_strap', 'strap', rt)
    gold = Part('trunk_gold', 'gold', rt)
    W, H, D = 1.7, 0.88, 0.95
    box(lea, (W / 2, 0.31, D / 2), (W, 0.62, D))
    # domed lid (0.62 .. 0.88)
    secs = []
    for x in (0, W):
        secs.append((x, [(z, y) for z, y in [(0, 0.62), (D, 0.62), (D, 0.78), (D - 0.08, 0.85), (D / 2, 0.885), (0.08, 0.85), (0, 0.78)]]))
    loft(lea, secs, axis='x')
    box(gold, (W / 2, 0.66, D / 2), (W + 0.04, 0.08, D + 0.04))
    for k in (0.25, 0.75):   # two straps round it with buckles
        box(strap, (W * k, 0.445, D / 2), (0.1, 0.89, D + 0.03))
        box(gold, (W * k, 0.5, -0.02), (0.14, 0.12, 0.02))
    for cx in (0, W):
        for cz in (0, D):
            box(gold, (cx, 0.82, cz), (0.1, 0.15, 0.1))
            box(gold, (cx, 0.05, cz), (0.1, 0.1, 0.1))
    torus(gold, (W / 2, 0.55, -0.02), 0.08, 0.015, axis=(0, 0, 1), seg=14, rseg=4)   # lock ring
    box(gold, (W / 2, 0.6, -0.015), (0.12, 0.1, 0.015))
    for x in (0, W):   # end handles
        torus(strap, (x + (0.015 if x == 0 else -0.015) * -1, 0.5, D / 2), 0.12, 0.02, axis=(1, 0, 0), seg=14, rseg=4)
    done(lea, bevel=0.012)
    done(strap, gold)


trunk()

mk.finish_and_export(OUT, ROOTS)
print('exported', OUT)

# Night market (Market.js): the giant lucky cat, the noodle cart, the delivery scooter, vending
# machines, café tables and plastic stools.
# Run: blender -b --factory-startup --python tools/blender/market.py -- <out.glb>
# Local models (origin on the ground at the spot Market.js places them) except the scooter, which is
# in Market.js coordinates (north half). Visible surfaces keep to Market.js's hitboxes.
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import bmesh
from mathutils import Vector, Matrix
import mk
from mk import Part, box, cyl, lathe, torus, sphere, tube_path, prism, loft, octa
from nature import taper_tube, blob, ngon_lathe

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(__file__), '../../assets/models/market.glb')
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


def rbox(p, c, s, r=0.03, seg=2):
    """A box with rounded vertical edges (a loft of a rounded rectangle along y)."""
    hx, hz = s[0] / 2, s[2] / 2
    pts = []
    for (cx, cz, a0) in ((hx - r, hz - r, 0), (-hx + r, hz - r, 90), (-hx + r, -hz + r, 180), (hx - r, -hz + r, 270)):
        for k in range(seg + 1):
            a = math.radians(a0 + 90 * k / seg)
            pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    y0, y1 = c[1] - s[1] / 2, c[1] + s[1] / 2
    rings = [[(c[0] + x, y, c[2] + z) for x, z in pts] for y in (y0, y1)]
    mk.rings_loft(p, rings, caps=True)


# ------------------------------------------------------------------ lucky cat (origin at the plinth's middle, faces -z)
def lucky_cat():
    rt = new_root('market_cat')
    gold = Part('cat_gold', 'gold', rt)
    red = Part('cat_red', 'red', rt)
    blk = Part('cat_black', 'black', rt)
    pink = Part('cat_pink', 'pink', rt)
    cream = Part('cat_cream', 'cream', rt)
    trim = Part('cat_trim', 'trim', rt)
    # plinth 2.2 x 0.5 x 2.2 with a gold rim and corner feet; a tufted cushion inside the first disc
    rbox(red, (0, 0.27, 0), (2.2, 0.46, 2.2), r=0.06)
    box(trim, (0, 0.47, 0), (2.24, 0.06, 2.24))
    box(trim, (0, 0.04, 0), (2.24, 0.08, 2.24))
    for a in range(4):   # gold coin pattern on each face
        m = Matrix.Rotation(a * math.pi / 2, 4, 'Y')
        for i in range(5):
            c = m @ Vector((-0.8 + i * 0.4, 0.27, -1.105))
            cyl(trim, tuple(c), tuple(c + m.to_3x3() @ Vector((0, 0, -0.02))), 0.1, 0.1, seg=16)
    blob(red, (0, 0.67, 0), 0.75, seed=3, sub=3, scale=(1.05, 0.26, 1.05), amp=0.06)
    for sx in (-1, 1):
        for sz in (-1, 1):
            sphere(trim, (sx * 0.68, 0.6, sz * 0.68), 0.07, seg=10, rings=6)
    # body and head over the stacked discs (r .86 to 2.1 m, .68-.7 to 3.1 m, .42 to 3.45 m)
    sphere(gold, (0, 1.45, 0), 1.0, seg=40, rings=24, scale=(1.05, 1.2, 1.0))
    sphere(gold, (0, 2.75, 0), 1.0, seg=40, rings=24, scale=(0.88, 0.85, 0.8))
    for d in (-1, 1):   # ears with pink insides
        ear = [(d * 0.28, 3.2, 0.05), (d * 0.68, 3.2, 0.05), (d * 0.52, 3.82, 0.0)]
        prism(gold, [(x, y) for x, y, _ in ear], -0.12, 0.18, axis='z')
        prism(pink, [(d * 0.36, 3.28), (d * 0.62, 3.28), (d * 0.51, 3.66)], -0.135, -0.11, axis='z')
        # closed happy eyes (arcs), cheeks, whiskers
        pts = [(d * (0.18 + 0.2 * t), 2.86 + 0.07 * math.sin(math.pi * t), -0.74 + 0.06 * abs(t - 0.5)) for t in (0, 0.25, 0.5, 0.75, 1.0)]
        tube_path(blk, pts, 0.025, seg=6)
        sphere(pink, (d * 0.5, 2.6, -0.6), 0.12, seg=12, rings=8, scale=(1, 0.6, 0.4))
        for k in range(3):
            a = d * (0.12 - k * 0.12)
            box(blk, (d * 0.62, 2.58 + k * 0.06, -0.63), (0.42, 0.018, 0.018), (0, -d * 0.35, a))
    sphere(pink, (0, 2.66, -0.79), 0.07, seg=12, rings=8, scale=(1.2, 0.8, 0.8))
    tube_path(blk, [(-0.1, 2.52, -0.77), (0, 2.48, -0.78), (0.1, 2.52, -0.77)], 0.015, seg=5)
    # calico patches
    for i, (c, r, sc) in enumerate((((0.55, 3.15, -0.25), 0.25, (0.6, 0.8, 0.6)), ((-0.6, 1.0, -0.55), 0.3, (0.5, 0.9, 0.5)), ((0.7, 1.7, 0.4), 0.35, (0.5, 0.9, 0.9)))):
        blob(red if i == 0 else blk, c, r, seed=20 + i, sub=2, scale=sc, amp=0.2)
    # collar with the bell, bib
    torus(red, (0, 2.12, 0), 0.68, 0.075, axis=(0, 1, 0), seg=40, rseg=10)
    sphere(trim, (0, 1.97, -0.74), 0.14, seg=16, rings=10)
    box(blk, (0, 1.93, -0.86), (0.18, 0.02, 0.03))
    # the coin (koban) held in front, the left paw on it
    rbox(cream, (0.0, 1.35, -1.02), (1.2, 0.7, 0.18), r=0.04, seg=2)
    box(trim, (0.0, 1.35, -1.12), (0.9, 0.04, 0.02))
    box(trim, (0.0, 1.5, -1.12), (0.04, 0.2, 0.02))
    sphere(gold, (-0.5, 1.3, -1.0), 0.25, seg=18, rings=12, scale=(1, 1, 0.8))
    for k in range(3):
        sphere(gold, (-0.6 + k * 0.1, 1.12, -1.13), 0.06, seg=8, rings=6)
    # curled tail at the back
    tube_path(gold, [(0.26, 0.9, 0.81), (0.55, 1.0, 0.77), (0.72, 1.3, 0.6), (0.64, 1.6, 0.47)], 0.13, seg=10)
    done(gold, red, blk, pink, cream, trim, smooth=50)


lucky_cat()


# ------------------------------------------------------------------ noodle cart (origin at the cart's middle; front -z)
def noodle_cart():
    rt = new_root('market_cart')
    wood = Part('cart_wood', 'wood', rt)
    red = Part('cart_red', 'red', rt)
    dark = Part('cart_dark', 'dark', rt)
    metal = Part('cart_metal', 'metal', rt)
    cloth = Part('cart_cloth', 'cloth', rt)
    cloth2 = Part('cart_cloth2', 'cloth2', rt)
    bowl = Part('cart_bowl', 'bowl', rt)
    # body: a red cabinet in a wooden frame (hitbox x +-1.05, y 0..1.15, z +-0.5)
    box(red, (0, 0.6, 0), (2.06, 1.1, 0.98))
    for sx in (-1, 1):
        for sz in (-1, 1):
            box(wood, (sx * 1.0, 0.575, sz * 0.45), (0.1, 1.15, 0.1))
    for y in (0.08, 1.1):
        box(wood, (0, y, -0.49), (2.1, 0.1, 0.03))
        box(wood, (0, y, 0.49), (2.1, 0.1, 0.03))
    for x in (-0.35, 0.35):   # door panels on the back, slats on the sides
        box(wood, (x, 0.6, 0.5), (0.04, 0.9, 0.02))
    for sx in (-1, 1):
        for i in range(5):
            box(wood, (sx * 1.05, 0.2 + i * 0.19, 0), (0.02, 0.08, 0.86))
    box(wood, (0, 1.185, 0), (2.2, 0.07, 1.1))                         # counter top
    for dx in (-0.7, 0.7):   # wheels with spokes on the front
        torus(dark, (dx, 0.32, -0.57), 0.29, 0.04, axis=(0, 0, 1), seg=24, rseg=6)
        cyl(metal, (dx, 0.32, -0.6), (dx, 0.32, -0.54), 0.06, 0.06, seg=10)
        for k in range(8):
            a = k * math.pi / 4
            cyl(wood, (dx, 0.32, -0.57), (dx + math.cos(a) * 0.27, 0.32 + math.sin(a) * 0.27, -0.57), 0.015, 0.015, seg=4)
    for dz in (-0.35, 0.35):   # push handles
        cyl(wood, (1.05, 0.95, dz), (1.45, 0.98, dz), 0.03, 0.03, seg=8)
    cyl(wood, (1.45, 0.98, -0.38), (1.45, 0.98, 0.38), 0.03, 0.03, seg=8)
    # the pot (round hitbox r .26 to 1.67 m at x -0.5): steaming broth with a lid half off and a ladle
    lathe(metal, [(0.3, 0), (0.34, 0.03), (0.34, 0.42), (0.36, 0.44), (0.33, 0.46), (0.3, 0.45)], (-0.5, 1.22, 0), (-0.5, 2.22, 0), seg=24)
    cyl(dark, (-0.5, 1.6, 0), (-0.5, 1.62, 0), 0.31, 0.31, seg=24)
    lathe(metal, [(0.3, 0), (0.2, 0.08), (0.03, 0.1)], (-0.25, 1.68, 0.1), (-0.25, 2.68, 0.1), seg=20)
    tube_path(metal, [(-0.6, 1.62, -0.1), (-0.75, 1.9, -0.2), (-0.8, 2.15, -0.25)], 0.012, seg=5)
    for k in range(2):
        cyl(metal, (-0.5 + k * 0.1, 1.24, -0.38), (-0.5 + k * 0.1, 1.26, -0.38), 0.03, 0.03, seg=6)
    # bowls, chopsticks, sauce bottles on the counter
    for i, x in enumerate((0.1, 0.42, 0.74)):
        lathe(bowl, [(0.06, 0), (0.1, 0.03), (0.13, 0.08), (0.12, 0.09), (0.09, 0.03)], (x, 1.22, -0.25), (x, 2.22, -0.25), seg=16)
        for k in range(2):
            cyl(wood, (x - 0.15, 1.235 + k * 0.01, -0.36 + k * 0.03), (x + 0.12, 1.235 + k * 0.01, -0.4 + k * 0.03), 0.006, 0.006, seg=4)
    for i, (x, col) in enumerate(((0.35, red), (0.5, dark), (0.65, metal))):
        lathe(col, [(0.04, 0), (0.045, 0.02), (0.045, 0.14), (0.02, 0.18), (0.015, 0.22)], (x, 1.22, 0.25), (x, 2.22, 0.25), seg=10)
    # curtain (noren) hanging under the umbrella edge, the umbrella and its pole
    cyl(metal, (0.9, 1.22, 0), (0.9, 3.3, 0), 0.035, 0.035, seg=8)
    n = 24
    rings = []
    for k, (r, y) in enumerate(((0.05, 3.6), (0.85, 3.35), (1.7, 3.0))):
        rings.append([(0.9 + r * math.cos(2 * math.pi * q / n), y - (0.06 if (k == 2 and q % 2) else 0), r * math.sin(2 * math.pi * q / n)) for q in range(n)])
    under = [[(x, y - 0.03, z) for x, y, z in ring] for ring in reversed(rings)]
    mk.rings_loft(cloth, rings + under, caps=False)
    for q in range(n):   # ribs
        a = 2 * math.pi * q / n
        tube_path(dark, [(0.9 + 0.05 * math.cos(a), 3.56, 0.05 * math.sin(a)), (0.9 + 1.68 * math.cos(a), 2.97, 1.68 * math.sin(a))], 0.01, seg=4)
    done(red, bevel=0.01)
    done(wood, bevel=0.006)
    done(dark, metal, bowl, cloth, cloth2)


noodle_cart()


# ------------------------------------------------------------------ plastic stool (hitbox: the seat, 0.4 x 0.4 at 0.4 .. 0.48)
def stool():
    rt = new_root('market_stool')
    pl = Part('stool_plastic', 'plastic', rt)
    rbox(pl, (0, 0.445, 0), (0.42, 0.07, 0.42), r=0.05)
    for sx in (-1, 1):
        for sz in (-1, 1):
            cyl(pl, (sx * 0.17, 0.41, sz * 0.17), (sx * 0.2, 0.0, sz * 0.2), 0.03, 0.025, seg=8)
    for a in range(4):
        m = Matrix.Rotation(a * math.pi / 2, 4, 'Y')
        box(pl, tuple(m @ Vector((0, 0.2, -0.185))), (0.36, 0.03, 0.02), (0, a * math.pi / 2, 0))
    torus(pl, (0, 0.481, 0), 0.06, 0.012, axis=(0, 1, 0), seg=14, rseg=4)    # the grip hole's rim
    pl.done(smooth=50)


stool()


# ------------------------------------------------------------------ café table (disc top r .48 at 0.715 .. 0.765, stand r .05)
def table():
    rt = new_root('market_table')
    top = Part('table_top', 'top', rt)
    met = Part('table_metal', 'metal', rt)
    lathe(top, [(0.0, 0.0), (0.47, 0.0), (0.495, 0.012), (0.5, 0.03), (0.49, 0.05), (0.0, 0.05)], (0, 0.715, 0), (0, 1.715, 0), seg=32)
    torus(met, (0, 0.715, 0), 0.47, 0.012, axis=(0, 1, 0), seg=32, rseg=4)
    cyl(met, (0, 0.04, 0), (0, 0.715, 0), 0.05, 0.05, seg=14)
    cyl(met, (0, 0.6, 0), (0, 0.7, 0), 0.05, 0.12, seg=14)
    for a in range(4):
        ang = a * math.pi / 2 + math.pi / 4
        tube_path(met, [(0, 0.06, 0), (math.cos(ang) * 0.2, 0.04, math.sin(ang) * 0.2), (math.cos(ang) * 0.32, 0.015, math.sin(ang) * 0.32)], 0.025, seg=6)
        cyl(met, (math.cos(ang) * 0.32, 0.0, math.sin(ang) * 0.32), (math.cos(ang) * 0.32, 0.02, math.sin(ang) * 0.32), 0.04, 0.04, seg=8)
    done(top, met)


table()


# ------------------------------------------------------------------ vending machine (origin at its back / left corner; front +x)
def vending():
    rt = new_root('market_vending')
    body = Part('vend_body', 'body', rt)
    dark = Part('vend_dark', 'dark', rt)
    glow = Part('vend_glow', 'glow', rt)
    met = Part('vend_metal', 'metal', rt)
    W, D, Hh = 0.75, 0.88, 2.0
    rbox(body, (W / 2, Hh / 2, D / 2), (W, Hh, D), r=0.04)
    # the front: frame round the product window (Market.js lays its picture over it), header light
    box(body, (W + 0.005, 1.25, 0.04), (0.02, 1.4, 0.08))
    box(body, (W + 0.005, 1.25, D - 0.04), (0.02, 1.4, 0.08))
    box(glow, (W + 0.008, 1.94, D / 2), (0.02, 0.1, D - 0.1))
    box(met, (W + 0.008, 0.56, D / 2), (0.02, 0.04, D - 0.06))
    box(dark, (W + 0.006, 0.07, D / 2), (0.02, 0.12, D - 0.02))     # kick plate
    for i in range(6):   # selection buttons and the coin slot along the right edge
        cyl(met, (W + 0.01, 0.75 + i * 0.07, D - 0.05), (W + 0.025, 0.75 + i * 0.07, D - 0.05), 0.015, 0.015, seg=8)
    box(dark, (W + 0.012, 0.52, D - 0.06), (0.02, 0.04, 0.012))
    for i in range(5):   # side ribs
        box(met, (W / 2, 0.3 + i * 0.35, -0.005), (W - 0.1, 0.02, 0.01))
        box(met, (W / 2, 0.3 + i * 0.35, D + 0.005), (W - 0.1, 0.02, 0.01))
    done(body, dark, glow, met)


vending()


# ------------------------------------------------------------------ delivery scooter (Market.js coordinates)
def scooter():
    rt = new_root('market_scooter')
    body = Part('sc_body', 'body', rt)
    dark = Part('sc_dark', 'dark', rt)
    tire = Part('sc_tire', 'tire', rt)
    met = Part('sc_metal', 'metal', rt)
    box_ = Part('sc_box', 'box', rt)
    glow = Part('sc_glow', 'glow', rt)
    zc = 14.6
    for x in (11.45, 12.65):   # wheels (hitboxes x +-0.25, 0 .. 0.5, z 14.5 .. 14.7)
        torus(tire, (x, 0.25, zc), 0.19, 0.065, axis=(0, 0, 1), seg=28, rseg=10)
        cyl(met, (x, 0.25, 14.5), (x, 0.25, 14.7), 0.13, 0.13, seg=20)
        cyl(dark, (x, 0.25, 14.49), (x, 0.25, 14.71), 0.05, 0.05, seg=10)
    # body shell: chamfered sections from the tail (11.45) to the front (12.65), 0.35 .. 0.7
    secs = []
    for x, y0, y1, hw in ((11.45, 0.4, 0.66, 0.15), (11.55, 0.36, 0.7, 0.18), (12.0, 0.35, 0.7, 0.18), (12.5, 0.35, 0.7, 0.18), (12.65, 0.38, 0.7, 0.16)):
        secs.append((x, [(zc + z, y) for z, y in octa(hw, y0, y1, 0.04, 0.07)]))
    loft(body, secs, axis='x')
    box(dark, (12.05, 0.36, zc), (0.9, 0.02, 0.37))                    # floor mat
    # seat
    rbox(dark, (12.15, 0.8, zc), (0.7, 0.2, 0.36), r=0.08, seg=3)
    box(met, (11.78, 0.74, zc), (0.06, 0.04, 0.38))
    # front column, headlight, handlebar with grips and mirrors
    rbox(body, (12.675, 0.88, zc), (0.15, 0.4, 0.2), r=0.05)
    box(body, (12.68, 0.6, zc), (0.12, 0.25, 0.2))
    cyl(glow, (12.75, 1.02, zc), (12.77, 1.02, zc), 0.05, 0.05, seg=14)
    box(met, (12.65, 1.075, zc), (0.1, 0.05, 0.6))
    for dz in (-0.3, 0.3):
        cyl(dark, (12.65, 1.075, zc + dz), (12.65, 1.075, zc + dz * 1.15), 0.025, 0.025, seg=8)
        tube_path(met, [(12.65, 1.09, zc + dz * 0.8), (12.6, 1.25, zc + dz * 0.9)], 0.008, seg=4)
        sphere(dark, (12.6, 1.28, zc + dz * 0.9), 0.04, seg=8, rings=6, scale=(0.4, 1, 1.2))
    # front fork and fender, rear fender
    for dz in (-0.07, 0.07):
        cyl(met, (12.65, 0.25, zc + dz), (12.69, 0.65, zc + dz), 0.018, 0.018, seg=6)
    tube_path(body, [(12.45, 0.42, zc), (12.62, 0.52, zc), (12.85, 0.42, zc)], 0.06, seg=8)
    tube_path(body, [(11.2, 0.42, zc), (11.35, 0.52, zc), (11.6, 0.5, zc)], 0.06, seg=8)
    # the top box on its rack (hitbox 11.0 .. 11.5, 0.7 .. 1.05, z 14.35 .. 14.85)
    box(met, (11.3, 0.71, zc), (0.5, 0.03, 0.4))
    rbox(box_, (11.25, 0.88, zc), (0.5, 0.34, 0.5), r=0.05, seg=3)
    box(dark, (11.25, 1.05, zc), (0.52, 0.02, 0.52))
    box(glow, (10.995, 0.9, zc), (0.01, 0.12, 0.3))                   # tail light on the box
    done(body, smooth=55)
    done(dark, tire, met, box_, glow)


scooter()

mk.finish_and_export(OUT, ROOTS)
print('exported', OUT)

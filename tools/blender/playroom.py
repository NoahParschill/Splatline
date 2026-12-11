# Playroom (Playroom.js): the wooden toy train, the dump truck, the plush bear and bunny, the crayons.
# Run: blender -b --factory-startup --python tools/blender/playroom.py -- <out.glb>
# Models named *_w are in Playroom.js coordinates (north half, the kit mirrors them); the plush
# toys are local (origin where they sit, facing -z). Visible surfaces keep to the hitboxes
# Playroom.js sets: paint lands where you see something.
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import bmesh
from mathutils import Vector, Matrix
import mk
from mk import Part, box, cyl, lathe, torus, sphere, tube_path, prism, loft, octa
from nature import taper_tube, blob

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(__file__), '../../assets/models/playroom.glb')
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
            p.done(bevel=bevel, seg=2, smooth=smooth)
        else:
            p.done(smooth=smooth)


def wheel(tire, hub, x, y, z, r, w, spokes=6, side=1):
    """A toy wheel with its axis along z: rim, a hub cap with spokes on the outer face."""
    lathe(tire, [(r * 0.55, 0), (r * 0.95, 0), (r, 0.03), (r, w - 0.03), (r * 0.95, w), (r * 0.55, w)], (x, y, z - w / 2), (x, y, z + w / 2), seg=20, closed=True)
    zf = z + side * w / 2
    cyl(hub, (x, y, z - w / 2 + 0.01), (x, y, z + w / 2 - 0.01), r * 0.56, seg=16)
    cyl(hub, (x, y, zf), (x, y, zf + side * 0.02), r * 0.22, seg=12)
    for k in range(spokes):
        a = 2 * math.pi * k / spokes
        box(hub, (x + math.cos(a) * r * 0.36, y + math.sin(a) * r * 0.36, zf), (r * 0.3, 0.035, 0.02), rot=(0, 0, a))


# ------------------------------------------------------------------ toy train (world): engine 1.4..4.6, open wagon -1.7..1.1, tank wagon -4.8..-2.0
def train():
    rt = new_root('play_train_w')
    red = Part('tr_red', 'red', rt)
    tc = Part('tr_team', 'team', rt)
    yel = Part('tr_yellow', 'yellow', rt)
    grn = Part('tr_green', 'green', rt)
    blk = Part('tr_black', 'black', rt)
    gl = Part('tr_glass', 'glass', rt)
    mt = Part('tr_metal', 'metal', rt)
    z0, z1, zm = 6.05, 7.15, 6.6
    # chassis beams with buffer beams and buffers
    for xa, xb in ((1.4, 4.6), (-1.7, 1.1), (-4.8, -2.0)):
        box(red, ((xa + xb) / 2, 0.525, zm), (xb - xa, 0.45, z1 - z0))
        for x in (xa, xb):
            for z in (6.25, 6.95):
                cyl(blk, (x, 0.6, z), (x + (-0.12 if x == xa else 0.12), 0.6, z), 0.06, seg=10)
                cyl(blk, (x + (-0.12 if x == xa else 0.12), 0.6, z), (x + (-0.14 if x == xa else 0.14), 0.6, z), 0.1, seg=12)
    # engine: boiler with bands, smokebox door, dome, chimney, cab with windows and roof
    cyl(tc, (1.4, 1.3, zm), (3.4, 1.3, zm), 0.55, seg=24)
    for x in (1.9, 2.5, 3.1):
        torus(yel, (x, 1.3, zm), 0.55, 0.035, axis=(1, 0, 0), seg=24, rseg=6)
    cyl(blk, (1.38, 1.3, zm), (1.32, 1.3, zm), 0.5, seg=24)
    cyl(yel, (1.32, 1.3, zm), (1.28, 1.3, zm), 0.28, seg=16)
    lathe(yel, [(0.001, 0.0), (0.22, 0.0), (0.2, 0.12), (0.12, 0.22), (0.001, 0.25)], (2.65, 1.8, zm), (2.65, 2.05, zm), seg=16)
    lathe(blk, [(0.2, 0.0), (0.18, 0.4), (0.24, 0.62), (0.24, 0.74), (0.2, 0.74)], (1.85, 1.78, zm), (1.85, 2.52, zm), seg=16)
    box(tc, (4.0, 1.45, zm), (1.2, 1.4, 1.2))
    for z in (6.0, 7.2):
        box(gl, (4.0, 1.7, z), (0.9, 0.5, 0.04))
    box(gl, (3.4, 1.75, zm), (0.04, 0.4, 0.7))
    box(red, (4.0, 2.25, zm), (1.4, 0.2, 1.4))
    box(red, (4.0, 2.37, zm), (1.2, 0.06, 1.2))
    # cowcatcher, lamp, piston cylinders, coupling rods
    prism(blk, [(1.4, 0.32), (1.4, 0.75), (1.15, 0.32)], 6.15, 7.05, axis='z')
    cyl(yel, (1.42, 1.95, zm), (1.3, 1.95, zm), 0.09, seg=10)
    for z in (5.92, 7.28):
        cyl(mt, (1.55, 0.6, z), (2.1, 0.6, z), 0.13, seg=12)
        box(mt, (2.95, 0.38, z + (0.08 if z > 7 else -0.08)), (2.3, 0.05, 0.03))
    # wheels (engine 0.38, wagons 0.33)
    tire = Part('tr_tire', 'tire', rt)
    hub = Part('tr_hub', 'hub', rt)
    for xs, r in (((1.9, 2.8, 4.0), 0.38), ((-1.2, 0.6), 0.33), ((-4.3, -2.5), 0.33)):
        for x in xs:
            for z, sd in ((5.95, -1), (7.25, 1)):
                wheel(tire, hub, x, r, z, r, 0.2, side=sd)
    # open wagon: planked tub
    box(yel, (-0.3, 1.05, zm), (2.6, 0.6, 1.1))
    for k in range(4):
        box(red, (-1.55 + k * 0.83, 1.05, zm), (0.08, 0.62, 1.12))
    box(red, (-0.3, 1.33, zm), (2.62, 0.04, 1.12))
    # tank wagon: tank with end caps, bands, dome, ladder
    cyl(grn, (-4.7, 1.35, zm), (-2.1, 1.35, zm), 0.58, seg=24)
    for x in (-4.7, -2.1):
        sphere(grn, (x, 1.35, zm), 0.58, seg=20, rings=10, scale=(0.18, 1, 1))
    for x in (-4.1, -3.4, -2.7):
        torus(yel, (x, 1.35, zm), 0.58, 0.03, axis=(1, 0, 0), seg=24, rseg=6)
    cyl(yel, (-3.4, 1.85, zm), (-3.4, 2.15, zm), 0.26, seg=16)
    cyl(yel, (-3.4, 2.15, zm), (-3.4, 2.17, zm), 0.29, seg=16)
    for z in (5.98, 7.22):
        for y in (0.85, 1.05, 1.25):
            box(mt, (-2.1, y, z), (0.04, 0.03, 0.03))
    # couplings
    for x in (-2.0, 1.1):
        box(blk, (x + 0.1, 0.52, zm), (0.5, 0.12, 0.18))
    done(red, tc, yel, grn, blk, bevel=0.02)
    done(gl, mt, tire, hub)


train()


# ------------------------------------------------------------------ dump truck (world): x -27.4..-22.8, z 11.2..13.0, cab at -x
def dump_truck():
    rt = new_root('play_truck_w')
    y = Part('dt_yellow', 'yellow', rt)
    r = Part('dt_red', 'red', rt)
    g = Part('dt_grey', 'grey', rt)
    gl = Part('dt_glass', 'glass', rt)
    lt = Part('dt_light', 'light', rt)
    zm = 12.1
    box(g, (-25.1, 0.65, zm), (4.6, 0.4, 1.6))                        # chassis
    # cab with rounded edges, windows, a roof light, grille and headlights
    box(y, (-26.6, 1.475, zm), (1.6, 1.25, 1.8))
    box(gl, (-27.41, 1.67, zm), (0.04, 0.55, 1.5))
    for z in (11.18, 13.02):
        box(gl, (-26.65, 1.67, z), (1.1, 0.55, 0.04))
    box(r, (-26.6, 2.14, zm), (0.4, 0.1, 0.5))
    box(g, (-27.43, 1.05, zm), (0.06, 0.35, 1.2))
    for k in range(4):
        box(y, (-27.47, 0.93 + k * 0.08, zm), (0.03, 0.03, 1.1))
    for z in (11.45, 12.75):
        cyl(lt, (-27.41, 1.12, z), (-27.46, 1.12, z), 0.1, seg=12)
    box(g, (-27.5, 0.6, zm), (0.16, 0.2, 1.9))                        # bumper
    # the open bed: floor, walls, ribs, the hydraulic ram under it
    box(r, (-24.3, 0.925, zm), (3.0, 0.15, 1.8))
    for z in (11.26, 12.94):
        box(r, (-24.3, 1.35, z), (3.0, 0.7, 0.12))
        for k in range(4):
            box(r, (-25.4 + k * 0.75, 1.35, z + (0.07 if z > 12 else -0.07)), (0.08, 0.7, 0.03))
    box(r, (-22.86, 1.35, zm), (0.12, 0.7, 1.8))
    box(r, (-25.74, 1.5, zm), (0.12, 1.0, 1.8))
    box(r, (-25.6, 2.03, zm), (0.4, 0.06, 1.8))                       # cab guard
    cyl(g, (-25.0, 0.86, zm), (-24.2, 0.88, zm), 0.06, seg=8)
    # wheels with hubs, mudguards
    tire = Part('dt_tire', 'tire', rt)
    hub = Part('dt_hub', 'hub', rt)
    for x in (-26.7, -23.7):
        for z, sd in ((11.05, -1), (13.15, 1)):
            wheel(tire, hub, x, 0.5, z, 0.5, 0.32, spokes=5, side=sd)
            box(y if x < -25 else r, (x, 1.05, z), (1.1, 0.06, 0.36))
    done(y, r, g, bevel=0.03)
    done(gl, lt, tire, hub)


dump_truck()


# ------------------------------------------------------------------ plush bear and bunny (local, sitting, facing -z)
def plush(name, bunny):
    rt = new_root(name)
    f = Part(name + '_fur', 'fur', rt)
    inn = Part(name + '_inner', 'inner', rt)
    eye = Part(name + '_eye', 'eye', rt)
    rib = Part(name + '_ribbon', 'ribbon', rt)
    st = Part(name + '_stitch', 'stitch', rt)
    sphere(f, (0, 1.1, 0), 1.1, seg=24, rings=14, scale=(1, 1.1, 0.9))           # body
    sphere(inn, (0, 1.0, -0.62), 0.55, seg=18, rings=10, scale=(1, 1, 0.5))       # tummy
    sphere(f, (0, 2.55, 0), 0.85, seg=24, rings=14)                               # head
    sphere(inn, (0, 2.38, -0.72), 0.34, seg=16, rings=10, scale=(1, 0.8, 0.7))    # muzzle
    sphere(eye, (0, 2.5, -1.02), 0.11, seg=10, rings=8, scale=(1.2, 0.9, 0.7))     # nose
    tube_path(st, [(0, 2.39, -1.0), (0, 2.25, -1.02)], 0.015, seg=4)
    tube_path(st, [(-0.12, 2.18, -0.98), (0, 2.25, -1.02), (0.12, 2.18, -0.98)], 0.015, seg=4)
    for sx in (-1, 1):
        sphere(eye, (sx * 0.3, 2.72, -0.75), 0.11, seg=10, rings=8)
        sphere(st, (sx * 0.27, 2.76, -0.84), 0.03, seg=6, rings=4)
        if bunny:
            sphere(f, (sx * 0.34, 3.95, 0.1), 0.26, seg=14, rings=10, scale=(1, 3.2, 0.55))
            sphere(inn, (sx * 0.34, 3.95, -0.02), 0.17, seg=12, rings=8, scale=(1, 3.6, 0.3))
        else:
            sphere(f, (sx * 0.62, 3.2, 0), 0.34, seg=14, rings=10, scale=(1, 1, 0.6))
            sphere(inn, (sx * 0.62, 3.18, -0.12), 0.2, seg=12, rings=8, scale=(1, 1, 0.4))
        sphere(f, (sx * 1.05, 1.25, -0.25), 0.36, seg=14, rings=10, scale=(1, 1.5, 1))       # arms
        sphere(f, (sx * 0.55, 0.3, -0.6), 0.42, seg=14, rings=10, scale=(1, 0.8, 1.4))       # legs
        sphere(inn, (sx * 0.55, 0.3, -1.18), 0.26, seg=12, rings=8, scale=(1, 1, 0.3))       # foot pads
    tube_path(st, [(0, 0.2, -0.85), (0, 1.7, -0.95)], 0.012, seg=4)              # seam down the front
    # a ribbon bow at the neck
    torus(rib, (0, 1.95, 0), 0.62, 0.07, axis=(0, 1, 0), seg=24, rseg=6)
    for sx in (-1, 1):
        sphere(rib, (sx * 0.2, 1.95, -0.66), 0.16, seg=10, rings=6, scale=(1.2, 0.8, 0.4))
        tube_path(rib, [(sx * 0.05, 1.92, -0.66), (sx * 0.15, 1.6, -0.7), (sx * 0.2, 1.45, -0.68)], 0.05, seg=5)
    sphere(rib, (0, 1.95, -0.68), 0.07, seg=8, rings=5)
    done(f, inn, rib, smooth=80)
    done(eye, st)


plush('play_bear', False)
plush('play_bunny', True)


# ------------------------------------------------------------------ crayon box (world): box 27.6..29.0 x -9.2..-8.0, crayons on top
def crayons():
    rt = new_root('play_crayons_w')
    bx = Part('cr_box', 'box', rt)
    yl = Part('cr_band', 'band', rt)
    cols = []
    for i in range(6):
        cols.append((Part('cr_wax%d' % i, 'wax%d' % i, rt), Part('cr_paper%d' % i, 'paper%d' % i, rt)))
    box(bx, (28.3, 0.75, -8.6), (1.4, 1.5, 1.2))
    box(yl, (28.3, 1.05, -8.6), (1.44, 0.3, 1.24))
    prism(bx, [(-9.2, 1.5), (-9.2, 1.75), (-9.25, 1.75)], 27.6, 29.0, axis='x')     # the flap folded back
    for i in range(6):
        wax, paper = cols[i]
        x, z, h = 27.85 + (i % 3) * 0.45, -8.9 + (i // 3) * 0.6, 1.9 + ((i * 7) % 5) * 0.12
        cyl(wax, (x, 1.3, z), (x, h - 0.3, z), 0.15, seg=12)
        cyl(paper, (x, 1.45, z), (x, h - 0.45, z), 0.158, seg=12)
        for yy in (1.5, h - 0.5):
            torus(paper, (x, yy, z), 0.158, 0.012, axis=(0, 1, 0), seg=12, rseg=3)
        lathe(wax, [(0.15, 0.0), (0.13, 0.06), (0.05, 0.24), (0.001, 0.27)], (x, h - 0.3, z), (x, h, z), seg=12)
    # the crayon on the floor
    wax, paper = cols[1]
    cyl(wax, (28.4, 0.16, -10.0), (28.4, 0.16, -11.3), 0.15, seg=12)
    cyl(paper, (28.4, 0.16, -10.15), (28.4, 0.16, -11.15), 0.158, seg=12)
    lathe(wax, [(0.15, 0.0), (0.13, 0.06), (0.05, 0.24), (0.001, 0.27)], (28.4, 0.16, -11.3), (28.4, 0.16, -11.6), seg=12)
    done(bx, yl, bevel=0.02)
    for wax, paper in cols:
        done(wax, paper)


crayons()

mk.finish_and_export(OUT, ROOTS)
print('exported', OUT)

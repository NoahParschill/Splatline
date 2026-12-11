# Midnight museum (Museum.js): the marble statues, the knights in armour, the barded horse, the
# T. rex skeleton, the bronze sculptures, the urns and the weapon racks.
# Run: blender -b --factory-startup --python tools/blender/museum.py -- <out.glb>
# museum_dino_w is in Museum.js coordinates (it is built once, in the middle); the rest are local
# (origin on the ground, knights face -z, the horse's head points +x). Visible surfaces keep to the
# hitboxes Museum.js sets: paint lands where you see something.
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import bmesh
from mathutils import Vector, Matrix
import mk
from mk import Part, box, cyl, lathe, torus, sphere, tube_path, prism, loft, octa
from nature import taper_tube, blob

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(__file__), '../../assets/models/museum.glb')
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


def ellipse_ring(cx, y, cz, rx, rz, n=16, wob=0.0, ph=0.0):
    return [(cx + math.cos(2 * math.pi * k / n) * rx * (1 + wob * math.sin(3 * 2 * math.pi * k / n + ph)), y,
             cz + math.sin(2 * math.pi * k / n) * rz * (1 + wob * math.sin(3 * 2 * math.pi * k / n + ph))) for k in range(n)]


# ------------------------------------------------------------------ plinths
def plinth(p, w, h, d, cap=0.07):
    """A moulded plinth: base course, die, cap (centre at the origin)."""
    box(p, (0, 0.06, 0), (w + 0.08, 0.12, d + 0.08))
    box(p, (0, h / 2, 0), (w, h, d))
    box(p, (0, h - cap / 2, 0), (w + 0.12, cap, d + 0.12))
    box(p, (0, h - cap - 0.025, 0), (w + 0.05, 0.05, d + 0.05))


# ------------------------------------------------------------------ marble statue (plinth 1.3 x 1.0 high)
# drapery disc r 0.26 1.0..1.55, torso box 0.4 x 0.26 1.55..2.72, head 0.22 2.72..2.94
def statue(name, pose):
    rt = new_root(name)
    st = Part(name + '_plinth', 'plinth', rt)
    m = Part(name + '_marble', 'marble', rt)
    pl = Part(name + '_plaque', 'plaque', rt)
    plinth(st, 1.3, 1.0, 1.3, cap=0.1)
    box(pl, (0, 0.55, -0.651), (0.5, 0.18, 0.01))
    # the drapery: a skirt of folds from the feet up to the hips
    rings = []
    for k, (y, r) in enumerate(((1.0, 0.36), (1.12, 0.33), (1.3, 0.3), (1.45, 0.28), (1.58, 0.27))):
        rings.append(ellipse_ring(0, y, 0, r, r * 0.85, n=24, wob=0.08, ph=k * 0.5))
    mk.rings_loft(m, rings, caps=True)
    for x in (-0.1, 0.12):                       # toes peeking out under the hem
        sphere(m, (x, 1.03, -0.3), 0.06, seg=8, rings=5, scale=(1, 0.6, 1.4))
    # torso: hips to shoulders, the chiton draped across it
    sec = [(1.55, 0.2, 0.14), (1.75, 0.19, 0.13), (1.95, 0.2, 0.135), (2.2, 0.215, 0.14), (2.45, 0.23, 0.14), (2.58, 0.21, 0.13), (2.66, 0.12, 0.09)]
    mk.rings_loft(m, [ellipse_ring(0, y, 0, rx, rz, n=18) for y, rx, rz in sec], caps=True)
    tube_path(m, [(-0.2, 2.5, -0.13), (0.0, 2.15, -0.15), (0.2, 1.8, -0.14)], 0.03, seg=6)   # the drape's fold
    cyl(m, (0, 2.64, 0), (0, 2.74, 0), 0.06, 0.055, seg=10)                                     # neck
    sphere(m, (0, 2.84, 0), 0.115, seg=14, rings=10, scale=(0.95, 1.05, 1.05))
    sphere(m, (0, 2.87, 0.02), 0.12, seg=12, rings=8, scale=(1, 0.8, 1))                       # hair
    torus(m, (0, 2.9, 0), 0.115, 0.018, axis=(0, 1, 0), seg=16, rseg=5)                         # laurel
    for a in range(10):
        q = 2 * math.pi * a / 10
        sphere(m, (math.cos(q) * 0.12, 2.91, math.sin(q) * 0.12), 0.022, seg=5, rings=3, scale=(1, 0.5, 1.6))
    cyl(m, (0, 2.82, -0.115), (0, 2.82, -0.135), 0.015, 0.008, seg=5)                         # nose
    # arms
    if pose:   # one raised, the other broken off below the elbow
        taper_tube(m, [(-0.23, 2.52, 0), (-0.38, 2.82, -0.05), (-0.5, 3.05, -0.1)], [0.05, 0.045, 0.04], seg=8)
        sphere(m, (-0.52, 3.09, -0.11), 0.045, seg=8, rings=6)
        taper_tube(m, [(0.23, 2.52, 0), (0.3, 2.3, -0.08), (0.32, 2.2, -0.12)], [0.05, 0.045, 0.04], seg=8)
        sphere(m, (0.32, 2.19, -0.12), 0.042, seg=8, rings=5, scale=(1, 0.5, 1))
    else:
        taper_tube(m, [(-0.23, 2.52, 0), (-0.28, 2.25, 0.03), (-0.3, 2.05, 0.05)], [0.05, 0.045, 0.04], seg=8)
        taper_tube(m, [(0.23, 2.52, 0), (0.33, 2.3, -0.1), (0.36, 2.1, -0.2)], [0.05, 0.045, 0.04], seg=8)
        sphere(m, (-0.3, 2.02, 0.05), 0.045, seg=8, rings=6)
        sphere(m, (0.36, 2.07, -0.21), 0.045, seg=8, rings=6)
    done(st, pl, bevel=0.01)
    done(m, smooth=60)


statue('museum_statue_a', False)
statue('museum_statue_b', True)


# ------------------------------------------------------------------ knight in plate armour (faces -z)
# plinth 1.0 x 0.5, legs box 0.4 x 0.24 0.5..1.35, torso disc r 0.25 1.35..2.0, helm disc r 0.15 2.0..2.4
def knight():
    rt = new_root('museum_knight')
    st = Part('kn_plinth', 'plinth', rt)
    s = Part('kn_steel', 'steel', rt)
    dk = Part('kn_dark', 'dark', rt)
    lt = Part('kn_leather', 'leather', rt)
    pm = Part('kn_plume', 'plume', rt)
    gd = Part('kn_gold', 'gold', rt)
    plinth(st, 1.0, 0.5, 1.0)
    y = 0.5
    for x in (-0.11, 0.11):
        lathe(s, [(0.001, 0.0), (0.07, 0.0), (0.08, 0.03), (0.07, 0.07), (0.001, 0.08)], (x, y, -0.06), (x, y, -0.2), seg=10)   # sabaton
        box(s, (x, y + 0.04, -0.03), (0.13, 0.08, 0.2))
        taper_tube(s, [(x, y + 0.06, 0), (x, y + 0.3, 0), (x, y + 0.45, 0)], [0.07, 0.085, 0.075], seg=10)                        # greave
        sphere(s, (x, y + 0.47, -0.03), 0.085, seg=10, rings=7)                                                                     # poleyn
        torus(s, (x, y + 0.47, -0.08), 0.05, 0.015, axis=(0, 0, 1), seg=10, rseg=4)
        taper_tube(s, [(x, y + 0.5, 0), (x * 1.05, y + 0.7, 0), (x * 1.1, y + 0.86, 0)], [0.085, 0.095, 0.1], seg=10)               # cuisse
    # tassets (overlapping lames), fauld, breastplate with a ridge, backplate
    for k in range(3):
        yy = y + 0.84 + k * 0.07
        lathe(s, [(0.25 - k * 0.012, 0), (0.235 - k * 0.012, 0.09)], (0, yy, 0), (0, yy + 0.09, 0), seg=18)
    chest = [(y + 1.05, 0.2, 0.15), (y + 1.15, 0.22, 0.16), (y + 1.3, 0.245, 0.18), (y + 1.42, 0.245, 0.17), (y + 1.5, 0.2, 0.14), (y + 1.55, 0.09, 0.08)]
    mk.rings_loft(s, [ellipse_ring(0, yy, 0, rx, rz, n=18) for yy, rx, rz in chest], caps=True)
    tube_path(s, [(0, y + 1.08, -0.152), (0, y + 1.3, -0.182), (0, y + 1.48, -0.16)], 0.012, seg=5)
    torus(gd, (0, y + 1.06, 0), 0.205, 0.015, axis=(0, 1, 0), seg=18, rseg=4)
    for sx in (-1, 1):
        # pauldrons (three lames), rerebrace, couter, vambrace, gauntlets resting on the sword's pommel
        for k in range(3):
            sphere(s, (sx * (0.27 - k * 0.01), y + 1.44 - k * 0.07, 0), 0.13 - k * 0.012, seg=12, rings=7, scale=(1, 0.75, 1.05))
        taper_tube(s, [(sx * 0.29, y + 1.32, 0), (sx * 0.3, y + 1.08, -0.04)], [0.055, 0.05], seg=8)
        sphere(s, (sx * 0.3, y + 1.06, -0.05), 0.06, seg=8, rings=6)
        taper_tube(s, [(sx * 0.3, y + 1.04, -0.06), (sx * 0.1, y + 0.95, -0.24)], [0.05, 0.042], seg=8)
        box(s, (sx * 0.06, y + 0.95, -0.27), (0.08, 0.07, 0.09))
    # gorget and helm (an armet with a visor slit and breaths), plume
    cyl(s, (0, y + 1.53, 0), (0, y + 1.6, 0), 0.11, 0.09, seg=14)
    lathe(s, [(0.001, 0.0), (0.12, 0.0), (0.135, 0.08), (0.14, 0.18), (0.13, 0.26), (0.09, 0.33), (0.001, 0.36)], (0, y + 1.58, 0), (0, y + 1.95, 0), seg=16)
    box(dk, (0, y + 1.79, -0.135), (0.19, 0.022, 0.02))
    for k in range(4):
        box(dk, (0.05, y + 1.68 - k * 0.025, -0.13), (0.04, 0.008, 0.02))
    tube_path(s, [(0, y + 1.72, -0.14), (0, y + 1.93, -0.07)], 0.012, seg=5)   # comb
    tube_path(pm, [(0, y + 1.94, 0.0), (0, y + 2.08, 0.06), (0, y + 2.12, 0.2), (0, y + 2.0, 0.32)], 0.05, seg=8)
    # the longsword planted in front: blade, guard, grip, pommel
    box(s, (0, y + 0.42, -0.3), (0.05, 0.8, 0.012))
    box(gd, (0, y + 0.84, -0.3), (0.32, 0.03, 0.03))
    cyl(lt, (0, y + 0.85, -0.3), (0, y + 0.98, -0.3), 0.017, seg=6)
    sphere(gd, (0, y + 1.0, -0.3), 0.03, seg=8, rings=5)
    # belt with a dagger
    torus(lt, (0, y + 0.93, 0), 0.25, 0.018, axis=(0, 1, 0), seg=18, rseg=4)
    box(lt, (0.22, y + 0.82, -0.1), (0.03, 0.22, 0.05), rot=(0, 0, 0.2))
    done(st, bevel=0.01)
    done(s, smooth=55)
    done(dk, lt, pm, gd)


knight()


# ------------------------------------------------------------------ barded horse (local, head toward +x, plinth 5.2 x 2.4 x 0.5)
# body box +-1.2 x +-0.62 1.38..2.0 and +-1.0 x +-0.3 2.0..2.3; legs round 0.08 at (+-1.05, +-0.28);
# neck steps up to 3.0, the head above 2.9 (Museum.js), tail steps down to 1.2
def horse():
    rt = new_root('museum_horse')
    st = Part('hs_plinth', 'plinth', rt)
    hd = Part('hs_hide', 'hide', rt)
    mn = Part('hs_mane', 'mane', rt)
    hf = Part('hs_hoof', 'hoof', rt)
    cl = Part('hs_cloth', 'cloth', rt)
    gd = Part('hs_gold', 'gold', rt)
    s = Part('hs_steel', 'steel', rt)
    lt = Part('hs_leather', 'leather', rt)
    plinth(st, 5.2, 0.5, 2.4, cap=0.08)
    y = 0.5
    # barrel: sections along x
    secs = []
    for x, r, yc in ((-1.35, 0.25, 1.95), (-1.25, 0.4, 1.93), (-1.0, 0.5, 1.92), (-0.4, 0.52, 1.9), (0.3, 0.52, 1.9), (0.9, 0.5, 1.95), (1.2, 0.42, 2.02), (1.35, 0.3, 2.1)):
        secs.append((x, [(math.cos(2 * math.pi * k / 18) * r * 0.88, yc + math.sin(2 * math.pi * k / 18) * r) for k in range(18)]))
    loft(hd, secs, axis='x')
    # legs: forearm/gaskin, knee/hock, cannon, fetlock, hoof
    for lx in (-1.05, 1.05):
        for lz in (-0.28, 0.28):
            front = lx > 0
            top = (lx, 1.65, lz)
            joint = (lx + (0.0 if front else -0.04), 1.05, lz)
            taper_tube(hd, [top, (lx, 1.35, lz), joint], [0.15, 0.11, 0.08], seg=10)
            sphere(hd, joint, 0.085, seg=8, rings=6)
            taper_tube(hd, [joint, (lx, 0.75, lz), (lx, 0.65, lz)], [0.065, 0.06, 0.07], seg=8)
            sphere(hd, (lx, 0.66, lz - 0.0), 0.075, seg=8, rings=6)
            lathe(hf, [(0.001, 0.0), (0.095, 0.0), (0.08, 0.1), (0.065, 0.13), (0.001, 0.13)], (lx + 0.02, y, lz), (lx + 0.02, y + 0.13, lz), seg=12)
            lathe(mn, [(0.075, 0.0), (0.1, 0.03), (0.085, 0.1)], (lx, y + 0.1, lz), (lx, y + 0.2, lz), seg=10)        # feathering
    # neck up to the poll at (1.8, 3.0), with the mane on top
    taper_tube(hd, [(1.1, 2.05, 0), (1.35, 2.4, 0), (1.6, 2.75, 0), (1.78, 3.0, 0)], [0.36, 0.29, 0.22, 0.18], seg=14)
    for k in range(9):
        t = k / 8
        p = Vector((1.05, 2.3, 0)).lerp(Vector((1.7, 3.17, 0)), t)
        blob(mn, (p.x - 0.07, p.y + 0.02, 0), 0.08, seed=k + 3, sub=1, scale=(0.9, 1.2, 0.5), amp=0.3)
    # head, held high: poll (1.85, 3.15) to the muzzle (2.45, 2.98)
    taper_tube(hd, [(1.78, 3.1, 0), (2.1, 3.08, 0), (2.42, 2.98, 0)], [0.15, 0.12, 0.1], seg=12)
    sphere(hd, (2.44, 2.97, 0), 0.1, seg=10, rings=7, scale=(1, 0.9, 0.8))
    for zs in (-1, 1):
        cyl(hd, (1.8, 3.22, zs * 0.07), (1.76, 3.38, zs * 0.08), 0.04, 0.01, seg=6)       # ears
        sphere(lt, (2.02, 3.14, zs * 0.11), 0.03, seg=6, rings=4)                          # eyes behind the chanfron
    # chanfron (face plate) with a spike, crinet plates down the neck
    prism(s, [(1.82, 3.24), (2.4, 3.1), (2.42, 3.02), (1.88, 3.12)], -0.13, 0.13, axis='z')
    cyl(s, (2.05, 3.2, 0), (2.25, 3.42, 0), 0.03, 0.002, seg=6)
    for k in range(5):
        t = k / 5
        p = Vector((1.2, 2.32, 0)).lerp(Vector((1.7, 2.98, 0)), t)
        box(s, (p.x + 0.02, p.y + 0.12, 0), (0.12, 0.05, 0.34), rot=(0, 0, 0.9))
    # bridle and reins
    torus(lt, (2.25, 3.03, 0), 0.12, 0.012, axis=(1, 0, 0.2), seg=14, rseg=4)
    tube_path(lt, [(2.38, 2.96, 0.09), (1.9, 2.55, 0.25), (1.2, 2.5, 0.22)], 0.012, seg=4)
    tube_path(lt, [(2.38, 2.96, -0.09), (1.9, 2.55, -0.25), (1.2, 2.5, -0.22)], 0.012, seg=4)
    # tail, falling to 1.2
    taper_tube(mn, [(-1.35, 2.1, 0), (-1.55, 1.85, 0), (-1.65, 1.5, 0.02), (-1.62, 1.22, 0)], [0.07, 0.12, 0.14, 0.09], seg=10, rough=0.15, seed=3)
    # the caparison: draped over the body down to 1.38, a gold hem and a cross on each side
    rings = []
    for k, y0 in enumerate((1.38, 1.44, 1.7, 1.95, 2.05)):
        rx, rz = (1.42, 0.72) if y0 < 2.0 else (1.3, 0.6)
        rings.append(ellipse_ring(0, y0, 0, rx, rz, n=32, wob=0.02 if k < 2 else 0.0))
    tmp = bmesh.new()
    R = [[tmp.verts.new(v) for v in r] for r in rings]
    for a, b in zip(R, R[1:]):
        for j in range(32):
            tmp.faces.new((a[j], a[(j + 1) % 32], b[(j + 1) % 32], b[j]))
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    mk._merge(cl, tmp)
    torus(gd, (0, 1.4, 0), 1.0, 0.025, axis=(0, 1, 0), seg=40, rseg=4)
    xform_scale(gd, (1.42, 1, 0.72))
    for zs in (-1, 1):
        box(gd, (0, 1.72, zs * 0.725), (0.08, 0.4, 0.01))
        box(gd, (0, 1.78, zs * 0.725), (0.3, 0.08, 0.01))
    # saddle with a high cantle and pommel, stirrups
    lathe(lt, [(0.001, 0.0), (0.3, 0.0), (0.32, 0.06), (0.001, 0.1)], (0, 2.4, 0), (0, 2.5, 0), seg=16)
    box(lt, (-0.3, 2.56, 0), (0.08, 0.2, 0.42))
    box(lt, (0.3, 2.52, 0), (0.08, 0.14, 0.3))
    for zs in (-1, 1):
        tube_path(lt, [(0, 2.42, zs * 0.42), (0, 1.75, zs * 0.76)], 0.015, seg=4)
        torus(s, (0, 1.7, zs * 0.76), 0.07, 0.012, axis=(0, 0, 1), seg=10, rseg=4)
    done(st, bevel=0.01)
    done(hd, smooth=60)
    done(mn, hf, cl, gd, s, lt)


def xform_scale(p, s):
    """Scale what the part holds about the origin."""
    bmesh.ops.transform(p.bm, matrix=Matrix.Diagonal((*s, 1)), verts=p.bm.verts)


horse()


# ------------------------------------------------------------------ T. rex skeleton (world, on the 12.4 x 4.0 plinth in the atrium)
SPINE = [(-6.4, 1.35), (-4.6, 2.1), (-2.4, 3.0), (0.0, 3.5), (1.6, 3.45), (2.8, 3.35)]


def spine_at(t):
    """Uniform Catmull-Rom through SPINE (ends doubled); t 0..1. Museum.js has the same curve."""
    n = len(SPINE) - 1
    f = min(t * n, n - 1e-9)
    i = int(f)
    u = f - i
    P = [SPINE[max(i - 1, 0)], SPINE[i], SPINE[i + 1], SPINE[min(i + 2, n)]]
    out = []
    for k in range(2):
        p0, p1, p2, p3 = (q[k] for q in P)
        out.append(0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3))
    return out


def vert_r(t):
    return 0.05 + 0.11 * min(1, t * 1.6)


RIBS = [(0.4 + 0.27 * k, 0.24 + 0.24 * math.sin(math.pi * (k + 0.5) / 9)) for k in range(9)]   # x, depth (Museum.js too)


def dino():
    rt = new_root('museum_dino_w')
    st = Part('dn_plinth', 'plinth', rt)
    bn = Part('dn_bone', 'bone', rt)
    dk = Part('dn_dark', 'darkbone', rt)
    sl = Part('dn_steel', 'steel', rt)
    gd = Part('dn_gold', 'gold', rt)
    # plinth with a stepped cap and brass plaques on both long sides
    box(st, (0, 0.31, 0), (12.4, 0.62, 4.0))
    box(st, (0, 0.66, 0), (12.6, 0.08, 4.2))
    box(st, (0, 0.04, 0), (12.5, 0.08, 4.1))
    for zs in (-1, 1):
        box(gd, (0, 0.375, zs * 2.012), (1.0, 0.25, 0.025))
    # vertebrae along the spine: centrum, neural spine, transverse processes; chevrons under the tail
    N = 46
    for i in range(N + 1):
        t = i / N
        x, y = spine_at(t)
        x2, y2 = spine_at(min(1, t + 0.01))
        x1, y1 = spine_at(max(0, t - 0.01))
        d = Vector((x2 - x1, y2 - y1, 0)).normalized()
        r = vert_r(t)
        c = Vector((x, y, 0))
        cyl(bn, tuple(c - d * r * 0.55), tuple(c + d * r * 0.55), r, r, seg=10)
        torus(dk, tuple(c - d * r * 0.55), r * 0.95, r * 0.12, axis=tuple(d), seg=10, rseg=3)
        if t > 0.2:
            nrm = Vector((-d.y, d.x, 0))
            box(bn, tuple(c + nrm * r * 1.6), (r * 0.9, r * 2.4, r * 0.25), rot=(0, 0, math.atan2(d.y, d.x) - 0.05))
            for zs in (-1, 1):
                cyl(bn, (x, y, zs * r * 0.6), (x, y + r * 0.2, zs * r * 1.7), r * 0.18, r * 0.08, seg=4)
        if t < 0.35:
            nrm = Vector((d.y, -d.x, 0))
            cyl(bn, tuple(c + nrm * r * 0.9), tuple(c + nrm * r * 2.0 - d * r * 0.4), r * 0.2, r * 0.08, seg=4)
    # ribs: hoops from the spine, kept above 2.86 (they hang over the plinth)
    for x, D in RIBS:
        ys = spine_at_x(x) - 0.06
        W = D * 0.95
        for zs in (-1, 1):
            pts = []
            for k in range(9):
                a = 0.8 * math.pi * k / 8
                pts.append((x - 0.08 * k / 8, ys - D * (1 - math.cos(a)) / 2 * 1.0, zs * W * math.sin(a) * 1.0))
            tube_path(bn, pts, 0.035, seg=6)
    # pelvis: ilium blade, pubis down to its boot at 1.75, ischium back
    prism(bn, [(-0.5, 3.12), (0.7, 3.15), (0.6, 3.42), (-0.35, 3.45)], -0.2, 0.2, axis='z')
    for zs in (-1, 1):
        taper_tube(bn, [(0.35, 3.05, zs * 0.12), (0.1, 2.4, zs * 0.08), (-0.1, 1.9, zs * 0.05)], [0.08, 0.065, 0.06], seg=8)
        taper_tube(bn, [(-0.2, 3.05, zs * 0.12), (-0.75, 2.62, zs * 0.06)], [0.07, 0.04], seg=8)
    blob(bn, (-0.05, 1.83, 0), 0.12, seed=4, sub=2, scale=(2.0, 0.7, 0.9), amp=0.1)
    # legs (the path Museum.js boxes): femur, tibia with fibula, metatarsus, three toes with claws
    for zs in (-1, 1):
        z = zs * 0.62
        sphere(bn, (0.1, 3.05, z), 0.17, seg=10, rings=7)
        taper_tube(bn, [(0.1, 3.05, z), (0.45, 2.5, z), (0.75, 1.95, z)], [0.15, 0.12, 0.13], seg=10)
        sphere(bn, (0.75, 1.95, z), 0.14, seg=10, rings=7)
        taper_tube(bn, [(0.75, 1.95, z), (0.45, 1.45, z), (0.15, 0.95, z)], [0.12, 0.09, 0.1], seg=10)
        taper_tube(bn, [(0.68, 1.85, z + zs * 0.08), (0.2, 1.05, z + zs * 0.06)], [0.04, 0.03], seg=6)
        sphere(bn, (0.15, 0.95, z), 0.1, seg=8, rings=6)
        taper_tube(bn, [(0.15, 0.95, z), (0.3, 0.85, z), (0.45, 0.76, z)], [0.08, 0.07, 0.07], seg=8)
        for a in (-0.35, 0.0, 0.35):
            p0 = Vector((0.45, 0.75, z))
            p1 = p0 + Vector((0.45, -0.01, math.sin(a) * 0.45))
            taper_tube(bn, [tuple(p0), tuple(p1)], [0.05, 0.03], seg=6)
            cyl(dk, tuple(p1), tuple(p1 + Vector((0.12, -0.04, math.sin(a) * 0.1))), 0.028, 0.004, seg=6)
        # tiny arms with two fingers
        taper_tube(bn, [(2.5, 3.1, zs * 0.3), (2.75, 2.7, zs * 0.35), (2.95, 2.62, zs * 0.3)], [0.04, 0.03, 0.02], seg=6)
        for k in (-1, 1):
            cyl(dk, (2.95, 2.62, zs * 0.3), (3.05, 2.55, zs * 0.3 + k * 0.03), 0.015, 0.003, seg=5)
    # the steel armature: two posts with brackets
    for x, top in ((-2.6, 2.95), (2.3, 3.4)):
        cyl(sl, (x, 0.7, 0), (x, top - 0.08, 0), 0.06, seg=10)
        cyl(sl, (x, 0.7, 0), (x, 0.76, 0), 0.12, seg=12)
        torus(sl, (x, top - 0.02, 0), 0.1, 0.02, axis=(1, 0, 0), seg=12, rseg=4)
    done(st, gd, bevel=0.01)
    done(bn, dk, smooth=60)
    done(sl)


def spine_at_x(x):
    lo, hi = 0.0, 1.0
    for _ in range(40):
        mid = (lo + hi) / 2
        if spine_at(mid)[0] < x:
            lo = mid
        else:
            hi = mid
    return spine_at(lo)[1]


dino()


# ------------------------------------------------------------------ T. rex head (the view turns it; origin at the neck's base)
def dino_head():
    rt = new_root('museum_dino_head')
    bn = Part('dh_bone', 'bone', rt)
    dk = Part('dh_hole', 'hole', rt)
    th = Part('dh_tooth', 'tooth', rt)
    # neck vertebrae
    for i in range(6):
        t = i / 5
        p = Vector((0, 0, 0)).lerp(Vector((0.95, 0.55, 0)), t)
        d = Vector((0.95, 0.55, 0)).normalized()
        cyl(bn, tuple(p - d * 0.07), tuple(p + d * 0.07), 0.12 - 0.01 * t, seg=10)
        box(bn, tuple(p + Vector((-0.06, 0.16, 0))), (0.1, 0.14, 0.04), rot=(0, 0, 0.5))
    # skull: lofted sections from the back of the head (x 0.85) to the snout (2.35)
    secs = []
    for x, w, y0, y1 in ((0.85, 0.27, 0.42, 1.0), (1.05, 0.28, 0.42, 1.04), (1.35, 0.24, 0.45, 0.98), (1.7, 0.2, 0.46, 0.9), (2.05, 0.17, 0.46, 0.82), (2.3, 0.14, 0.47, 0.74), (2.38, 0.1, 0.5, 0.68)):
        secs.append((x, [(z, y) for z, y in ((-w, y0), (w, y0), (w * 1.05, (y0 + y1) / 2), (w * 0.8, y1 - 0.04), (0, y1), (-w * 0.8, y1 - 0.04), (-w * 1.05, (y0 + y1) / 2))]))
    loft(bn, secs, axis='x')
    # brow ridges and the crest behind the eyes
    for zs in (-1, 1):
        sphere(bn, (1.08, 0.97, zs * 0.2), 0.08, seg=8, rings=5, scale=(1.6, 0.7, 1))
        # eye socket and the antorbital opening (dark insets on the sides)
        sphere(dk, (1.08, 0.84, zs * 0.25), 0.075, seg=8, rings=6, scale=(1, 1.1, 0.4))
        sphere(dk, (1.5, 0.72, zs * 0.225), 0.1, seg=10, rings=6, scale=(1.7, 0.8, 0.35))
        sphere(dk, (2.28, 0.68, zs * 0.11), 0.035, seg=6, rings=4, scale=(1.4, 1, 0.5))    # nostrils
        sphere(dk, (0.92, 0.85, zs * 0.26), 0.07, seg=8, rings=5, scale=(0.8, 1.6, 0.4))   # temporal opening
    # lower jaw, a little open
    jsec = []
    for x, w, h in ((0.9, 0.22, 0.18), (1.3, 0.21, 0.15), (1.8, 0.18, 0.12), (2.3, 0.13, 0.1)):
        jsec.append((x, [(z, 0.3 - (x - 0.9) * 0.05 + y) for z, y in ((-w, 0.0), (w, 0.0), (w, h), (-w, h))]))
    loft(bn, jsec, axis='x')
    # teeth, upper and lower rows
    for i in range(10):
        x = 1.05 + i * 0.13
        for zs in (-1, 1):
            z = zs * (0.19 - i * 0.008)
            cyl(th, (x, 0.47, z), (x + 0.01, 0.34 - (0.03 if i < 4 else 0), z), 0.028, 0.004, seg=5)
            if i < 9:
                cyl(th, (x + 0.06, 0.42 - (x - 0.9) * 0.05, z * 0.95), (x + 0.06, 0.52 - (x - 0.9) * 0.05, z * 0.95), 0.022, 0.003, seg=5)
    done(bn, smooth=50)
    done(dk, th)


dino_head()


# ------------------------------------------------------------------ bronze sculpture (plinth r 0.6 to 0.9, bronze disc r 0.24 to 2.2)
def sculpture():
    rt = new_root('museum_sculpture')
    st = Part('sc_plinth', 'plinth', rt)
    b = Part('sc_bronze', 'bronze', rt)
    gd = Part('sc_plaque', 'plaque', rt)
    lathe(st, [(0.001, 0.0), (0.68, 0.0), (0.68, 0.06), (0.63, 0.1), (0.62, 0.8), (0.66, 0.84), (0.66, 0.9), (0.001, 0.9)], (0, 0, 0), (0, 1, 0), seg=32)
    box(gd, (0, 0.6, -0.62), (0.3, 0.12, 0.012))
    # a twisting three-lobed column that splits into a ring at the top
    rings = []
    n, m = 14, 36
    for i in range(n + 1):
        t = i / n
        y = 0.9 + 1.3 * t
        tw = t * 2.4
        base = 0.27 + 0.03 * math.sin(t * math.pi * 2)
        ring = []
        for k in range(m):
            a = 2 * math.pi * k / m
            r = base * (1 + 0.28 * math.cos(3 * (a - tw)))
            ring.append((math.cos(a) * r, y, math.sin(a) * r))
        rings.append(ring)
    mk.rings_loft(b, rings, caps=True)
    torus(b, (0, 2.42, 0), 0.2, 0.05, axis=(0, 0, 1), seg=24, rseg=8)
    done(st, gd, bevel=0.01)
    done(b, smooth=70)


sculpture()


# ------------------------------------------------------------------ urn (origin on its plinth top, disc r 0.3, 0.95 high)
def urn():
    rt = new_root('museum_urn')
    c = Part('urn_clay', 'clay', rt)
    k = Part('urn_band', 'band', rt)
    prof = [(0.001, 0.0), (0.18, 0.0), (0.2, 0.04), (0.16, 0.08), (0.24, 0.16), (0.34, 0.38), (0.35, 0.48), (0.3, 0.68), (0.18, 0.82), (0.15, 0.86), (0.2, 0.94), (0.21, 0.98), (0.16, 0.98), (0.12, 0.9), (0.001, 0.9)]
    lathe(c, prof, (0, 0, 0), (0, 1, 0), seg=28)
    lathe(k, [(0.342, 0.4), (0.352, 0.44), (0.352, 0.55), (0.336, 0.6)], (0, 0, 0), (0, 1, 0), seg=28)
    for zs in (-1, 1):
        tube_path(c, [(0, 0.82, zs * 0.17), (0, 0.9, zs * 0.3), (0, 0.72, zs * 0.33), (0, 0.6, zs * 0.31)], 0.025, seg=6)
    done(c, k, smooth=60)


urn()


# ------------------------------------------------------------------ weapon rack (3.0 long, centred on x; z as Museum.js: 21.5..22)
def rack():
    rt = new_root('museum_rack')
    w = Part('rk_wood', 'wood', rt)
    dk = Part('rk_dark', 'darkwood', rt)
    s = Part('rk_steel', 'steel', rt)
    lt = Part('rk_leather', 'leather', rt)
    box(w, (0, 0.15, 21.75), (3.0, 0.3, 0.5))
    box(dk, (0, 0.31, 21.75), (3.04, 0.03, 0.54))
    box(w, (0, 2.05, 21.75), (3.0, 0.3, 0.5))
    box(dk, (0, 1.89, 21.75), (3.04, 0.03, 0.54))
    box(dk, (0, 1.1, 21.86), (3.0, 1.6, 0.28))                  # back panel, its face at 21.72
    for x in (-1.48, 1.48):
        box(dk, (x, 1.1, 21.75), (0.06, 1.6, 0.5))              # end boards
    # a row of spears standing in the base, their heads through the top shelf
    for k in range(7):
        x = -1.2 + k * 0.4
        cyl(dk, (x, 0.3, 21.66), (x, 2.2, 21.66), 0.02, seg=6)
        cyl(s, (x, 2.2, 21.66), (x, 2.48, 21.66), 0.04, 0.002, seg=4)
        torus(s, (x, 2.2, 21.66), 0.022, 0.008, axis=(0, 1, 0), seg=8, rseg=3)
    # swords and an axe hung on pegs on the back panel
    for x, L in ((-1.0, 0.9), (0.0, 1.0), (1.0, 0.9)):
        box(s, (x + 0.2, 1.25, 21.705), (0.04, L, 0.008))
        box(s, (x + 0.2, 1.25 + L / 2, 21.705), (0.2, 0.025, 0.02))
        cyl(lt, (x + 0.2, 1.25 + L / 2, 21.705), (x + 0.2, 1.25 + L / 2 + 0.16, 21.705), 0.015, seg=6)
        sphere(s, (x + 0.2, 1.43 + L / 2, 21.705), 0.025, seg=6, rings=4)
    for x in (-0.5, 0.5):
        cyl(dk, (x, 0.75, 21.7), (x, 1.6, 21.7), 0.02, seg=6)
        prism(s, [(x - 0.02, 1.38), (x + 0.16, 1.32), (x + 0.18, 1.55), (x - 0.02, 1.5)], 21.695, 21.705, axis='z')
    done(w, dk, bevel=0.01)
    done(s, lt)


rack()

mk.finish_and_export(OUT, ROOTS)
print('exported', OUT)

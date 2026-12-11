# Paintball player (CharacterView / SkeletonBuilder.js): one model 'player' in the BIND POSE of the
# game's skeleton (every bone unrotated: arms hanging straight down, legs straight, facing -z).
# Run: blender -b --factory-startup --python tools/blender/player.py -- <out.glb> [preview.png]
#
# Material names are 'role|chains': the role picks the colour (team colours are filled in by the
# game), the chains say which bones the part follows. 'chest>shoulder.L>upperArm.L' = a bone chain;
# SkeletonBuilder.js projects every vertex onto the chain and blends the bones smoothly at the joints
# (several chains separated by ',' = the nearest one wins; one bone = rigid). An optional third field
# is the joint blend radius in metres.
#
# Bone heads in the bind pose (SkeletonBuilder BONES, game metres):
#   hips 0.98, spine 1.10, chest 1.30, neck 1.54, head 1.64 (x 0)
#   shoulder (+-0.17, 1.48), upperArm (+-0.23, 1.48), foreArm 1.20, hand 0.94, fingers 0.85,
#   thumb (+-0.23, 0.91, -0.035)
#   thigh (+-0.10, 0.94), shin 0.50, foot 0.07, toe (y 0.025, z -0.11)
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import mk
import bmesh
from mathutils import Vector, Matrix
from mk import Part, box, cyl, sphere, tube_path, rings_loft, loft, torus

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(__file__), '../../assets/models/player.glb')
PREV = argv[1] if len(argv) > 1 else None
mk.reset()

mk.PREVIEW.update({
    'jersey': ((0.06, 0.12, 0.35), 0.0, 0.75), 'trim': ((0.1, 0.3, 0.9), 0.0, 0.6),
    'pants': ((0.04, 0.045, 0.05), 0.0, 0.85), 'pad': ((0.02, 0.022, 0.025), 0.0, 0.6),
    'skin': ((0.7, 0.45, 0.3), 0.0, 0.6), 'mask': ((0.015, 0.016, 0.02), 0.1, 0.45),
    'lens': ((0.3, 0.5, 1.0), 0.3, 0.1), 'glove': ((0.02, 0.02, 0.02), 0.0, 0.7),
    'boot': ((0.03, 0.03, 0.03), 0.0, 0.6), 'sole': ((0.2, 0.2, 0.2), 0.0, 0.9),
    'strap': ((0.01, 0.01, 0.012), 0.0, 0.8), 'pod': ((0.2, 0.4, 0.9), 0.0, 0.2),
    'metal': ((0.6, 0.62, 0.66), 0.9, 0.3),
})

R = mk.root('player')
SIDES = (('L', -1), ('R', 1))

TORSO = 'hips>spine>chest>neck>head'
NECK = 'chest>neck>head'
def ARM(s): return f'chest>shoulder.{s}>upperArm.{s}>foreArm.{s}>hand.{s}'
def LEG(s): return f'hips>thigh.{s}>shin.{s}>foot.{s}>toe.{s}'
PELVIS = f'{LEG("L")},{LEG("R")}'

_parts = {}


def P(role, bind, r=None):
    """The open Part for role|bind (several calls with the same key add to one mesh)."""
    key = f'{role}|{bind}' + (f'|{r}' if r is not None else '')
    if key not in _parts:
        _parts[key] = Part(key, key, R)
    return _parts[key]


def done_all():
    for key, p in _parts.items():
        role = key.split('|')[0]
        smooth = 70 if role in ('jersey', 'pants', 'skin', 'trim', 'glove') else 40
        p.done(smooth=smooth, weighted=False)


# ---------- shape helpers ----------
def sexy(a, n):
    """Superellipse unit point for angle a (0 = front -z, pi/2 = +x)."""
    s, c = math.sin(a), math.cos(a)
    return math.copysign(abs(s) ** (2 / n), s), -math.copysign(abs(c) ** (2 / n), c)


def interp(table, y):
    """Linear interpolation of rows (y, v1, v2, ...)."""
    if y <= table[0][0]:
        return table[0][1:]
    for a, b in zip(table, table[1:]):
        if y <= b[0]:
            t = (y - a[0]) / (b[0] - a[0])
            return tuple(u + (v - u) * t for u, v in zip(a[1:], b[1:]))
    return table[-1][1:]


def ring(c, rx, rz, n, y, ex=2.0, cz=0.0, a0=0.0):
    return [(c[0] + rx * sexy(a0 + 2 * math.pi * k / n, ex)[0], y, c[1] + cz + rz * sexy(a0 + 2 * math.pi * k / n, ex)[1]) for k in range(n)]


def vtube(p, x, z, rows, n=16, ex=2.0, caps=True):
    """Vertical tube; rows = (y, rx, rz[, dz])."""
    rings = []
    for row in rows:
        y, rx, rz = row[:3]
        dz = row[3] if len(row) > 3 else 0
        rings.append(ring((x, z + dz), rx, rz, n, y, ex))
    rings_loft(p, rings, caps=caps)


def surface(p, fn, a0, a1, y0, y1, na, ny, off, thick=0.006):
    """A thin shell patch over a surface fn(a, y) -> (point, outward normal); off = gap above it."""
    tmp = bmesh.new()
    outer, inner = [], []
    for j in range(ny + 1):
        y = y0 + (y1 - y0) * j / ny
        ro, ri = [], []
        for i in range(na + 1):
            a = a0 + (a1 - a0) * i / na
            q, nrm = fn(a, y)
            ro.append(tmp.verts.new(q + nrm * (off + thick)))
            ri.append(tmp.verts.new(q + nrm * off))
        outer.append(ro); inner.append(ri)
    for j in range(ny):
        for i in range(na):
            tmp.faces.new((outer[j][i], outer[j][i + 1], outer[j + 1][i + 1], outer[j + 1][i]))
            tmp.faces.new((inner[j][i], inner[j + 1][i], inner[j + 1][i + 1], inner[j][i + 1]))
    for j in range(ny):     # side walls
        for col in (0, na):
            tmp.faces.new((outer[j][col], outer[j + 1][col], inner[j + 1][col], inner[j][col]))
    for row in (0, ny):
        for i in range(na):
            tmp.faces.new((outer[row][i], inner[row][i], inner[row][i + 1], outer[row][i + 1]))
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    mk._merge(p, tmp)


def surf_fn(table, cx, cz0, ex):
    """Surface function of a vertical superellipse body: table rows (y, rx, rz, dz)."""
    def f(a, y):
        rx, rz, dz = interp(table, y)
        sx, sz = sexy(a, ex)
        q = Vector((cx + rx * sx, y, cz0 + dz + rz * sz))
        e = 1e-3
        sx2, sz2 = sexy(a + e, ex)
        t1 = Vector((rx * (sx2 - sx), 0, rz * (sz2 - sz)))
        rx2, rz2, dz2 = interp(table, y + e)
        t2 = Vector((rx2 * sx - rx * sx, e, (dz2 + rz2 * sz) - (dz + rz * sz)))
        nrm = t2.cross(t1).normalized()
        if nrm.dot(Vector((sx, 0, sz))) < 0:
            nrm = -nrm
        return q, nrm
    return f


# ---------- torso (jersey) ----------
TORSO_T = [  # y, half width, half depth, z offset of the centre
    (0.86, 0.184, 0.128, 0.0), (0.92, 0.181, 0.124, 0.0), (1.00, 0.175, 0.118, 0.0), (1.08, 0.172, 0.116, -0.003),
    (1.16, 0.178, 0.12, -0.006), (1.24, 0.192, 0.128, -0.01), (1.32, 0.203, 0.134, -0.013), (1.39, 0.206, 0.133, -0.012),
    (1.445, 0.2, 0.124, -0.008), (1.49, 0.182, 0.11, -0.002), (1.52, 0.148, 0.094, 0.004), (1.545, 0.098, 0.074, 0.008),
    (1.56, 0.07, 0.062, 0.008),
]
TEX = 2.7
torso_s = surf_fn(TORSO_T, 0, 0, TEX)
j = P('jersey', TORSO)
rows = []
for k in range(len(TORSO_T) - 1):     # densify for smooth shading
    a, b = TORSO_T[k], TORSO_T[k + 1]
    for t in (0, 0.5):
        rows.append(tuple(u + (v - u) * t for u, v in zip(a, b)))
rows.append(TORSO_T[-1])
rings_loft(j, [ring((0, r[3]), r[1], r[2], 40, r[0], TEX) for r in rows])
# hem: a thicker rolled edge at the bottom
torus_rows = [(0.86, 1.0), (0.875, 1.02), (0.89, 1.0)]
rings_loft(j, [ring((0, 0), 0.184 * s + 0.004, 0.128 * s + 0.004, 40, y, TEX) for y, s in torus_rows])

# team-colour panels: side stripes, shoulder yoke, back number plate
tr = P('trim', TORSO)
for sgn in (-1, 1):
    surface(tr, torso_s, sgn * (math.pi / 2 - 0.16), sgn * (math.pi / 2 + 0.16), 0.9, 1.4, 4, 10, 0.0, 0.004)
surface(tr, torso_s, -1.3, 1.3, 1.43, 1.5, 24, 2, 0.0, 0.004)                         # front yoke band
surface(tr, torso_s, math.pi - 0.55, math.pi + 0.55, 1.18, 1.34, 10, 4, 0.0, 0.005)  # back panel
# collar
c = P('trim', NECK)
rings_loft(c, [ring((0, 0.008), 0.07 * s, 0.062 * s, 20, y) for y, s in ((1.545, 1.06), (1.565, 1.08), (1.58, 1.02), (1.585, 0.86))])

# padded quilting on the chest: shallow raised pads
qp = P('jersey', TORSO)
for sgn in (-1, 1):
    for yy in (1.25, 1.33):
        surface(qp, torso_s, sgn * 0.18, sgn * 0.62, yy - 0.032, yy + 0.032, 5, 3, 0.0, 0.007)

# ---------- harness, belt, pod pack ----------
st = P('strap', TORSO)
surface(st, torso_s, -math.pi, math.pi, 0.925, 0.985, 48, 2, 0.006, 0.008)                    # belt
for sgn in (-1, 1):                                                                       # shoulder straps
    surface(st, torso_s, sgn * 0.42, sgn * 0.6, 1.0, 1.45, 2, 12, 0.006, 0.006)               # front
    surface(st, torso_s, sgn * (math.pi - 0.62), sgn * (math.pi - 0.44), 1.0, 1.45, 2, 12, 0.006, 0.006)   # back
    # over the shoulder top
    tube_path(st, [(sgn * 0.12, 1.45, -0.115), (sgn * 0.125, 1.52, -0.07), (sgn * 0.128, 1.545, 0.0), (sgn * 0.125, 1.52, 0.07), (sgn * 0.12, 1.45, 0.115)], 0.012, seg=6)
    surface(st, torso_s, sgn * 0.62, sgn * 1.2, 1.215, 1.245, 6, 1, 0.006, 0.006)             # chest cross strap
m = P('metal', TORSO)
box(m, (0, 0.955, -0.137), (0.05, 0.04, 0.012))       # buckle
box(m, (0, 0.955, -0.145), (0.03, 0.022, 0.006))
for sgn in (-1, 1):
    box(m, (sgn * 0.1, 1.23, -0.155), (0.022, 0.036, 0.008))   # strap clips

pk2 = Part('pack', 'pad|hips', R)
box(pk2, (0, 1.0, 0.168), (0.26, 0.14, 0.075))
pk2.done(bevel=0.018, seg=2)
pods = P('pod', 'hips')
caps = P('mask', 'hips')
for i, x in enumerate((-0.085, -0.028, 0.028, 0.085)):
    tilt = x * 0.9
    a = Vector((x, 0.95, 0.172))
    b = Vector((x + tilt * 0.4, 1.17, 0.19))
    cyl(pods, a, b, 0.024, 0.024, seg=14)
    d = (b - a).normalized()
    cyl(caps, b, b + d * 0.035, 0.027, 0.027, seg=14)
    torus(caps, tuple(b + d * 0.035), 0.022, 0.006, axis=tuple(d), seg=14, rseg=5)
    cyl(caps, b - d * 0.01, b + d * 0.002, 0.0265, seg=14)
    sphere(caps, tuple(b + d * 0.038), 0.016, seg=10, rings=5)
# pack divider ribs and a pocket on the left hip
for x in (-0.056, 0, 0.056):
    box(caps, (x, 1.0, 0.207), (0.008, 0.13, 0.004))
for sgn in (-1, 1):
    box(st, (sgn * 0.19, 0.93, 0.06), (0.03, 0.09, 0.1))   # side squeegee / pouch
    box(st, (sgn * 0.2, 0.97, 0.06), (0.034, 0.012, 0.104))

# ---------- pants ----------
pa = P('pants', PELVIS)
PEL = [(0.78, 0.15, 0.108), (0.82, 0.165, 0.114), (0.88, 0.172, 0.12), (0.95, 0.172, 0.118), (1.0, 0.168, 0.115)]
rings_loft(pa, [ring((0, 0), rx, rz, 36, y, 2.4) for y, rx, rz in PEL])
LEG_T = [(0.11, 0.064, 0.066, 0.0), (0.16, 0.066, 0.068, 0.0), (0.26, 0.07, 0.074, 0.004), (0.36, 0.076, 0.08, 0.006),
         (0.44, 0.077, 0.08, 0.002), (0.5, 0.074, 0.077, -0.004), (0.56, 0.077, 0.08, -0.004), (0.66, 0.084, 0.087, -0.002),
         (0.76, 0.089, 0.093, 0.0), (0.86, 0.094, 0.098, 0.0), (0.97, 0.096, 0.1, 0.0)]
for s, sgn in SIDES:
    lp = P('pants', LEG(s))
    vtube(lp, sgn * 0.1, 0, LEG_T, n=20)
    # cuff over the boot
    vtube(lp, sgn * 0.1, 0, [(0.105, 0.066, 0.068), (0.12, 0.069, 0.071), (0.135, 0.066, 0.068)], n=20)
    leg_s = surf_fn([(y, rx, rz, dz) for y, rx, rz, dz in LEG_T], sgn * 0.1, 0, 2.0)
    pad = P('pad', LEG(s))
    surface(pad, leg_s, -0.85, 0.85, 0.42, 0.6, 10, 6, 0.004, 0.016)          # knee pad
    surface(pad, leg_s, -0.5, 0.5, 0.455, 0.565, 6, 3, 0.02, 0.006)            # its raised cap
    surface(pad, leg_s, sgn * 1.45, sgn * 2.35, 0.66, 0.8, 4, 4, 0.002, 0.014)    # cargo pocket
    stp = P('strap', LEG(s))
    surface(stp, leg_s, 0.8, 2 * math.pi - 0.8, 0.43, 0.45, 12, 1, 0.003, 0.006)   # knee pad straps (behind)
    surface(stp, leg_s, 0.8, 2 * math.pi - 0.8, 0.57, 0.59, 12, 1, 0.003, 0.006)
    surface(stp, leg_s, sgn * 1.45, sgn * 2.35, 0.79, 0.81, 4, 1, 0.016, 0.006)   # pocket flap

# ---------- boots ----------
for s, sgn in SIDES:
    x = sgn * 0.1
    bt = P('boot', f'shin.{s}>foot.{s}>toe.{s}', 0.03)
    def sec(z, hw, top, bot=0.022, n=12):
        pts = []
        for k in range(n):
            a = 2 * math.pi * k / n
            sx, sy = math.cos(a), math.sin(a)
            sx = math.copysign(abs(sx) ** 0.6, sx)
            sy = math.copysign(abs(sy) ** 0.6, sy)
            pts.append((x + hw * sx, (top + bot) / 2 + (top - bot) / 2 * sy))
        return (z, pts)
    loft(bt, [sec(0.085, 0.03, 0.09), sec(0.075, 0.045, 0.12), sec(0.04, 0.054, 0.14), sec(0.0, 0.056, 0.135),
              sec(-0.05, 0.057, 0.105), sec(-0.1, 0.057, 0.082), sec(-0.14, 0.053, 0.068), sec(-0.17, 0.045, 0.058),
              sec(-0.19, 0.03, 0.048)], axis='z')
    vtube(bt, x, 0.005, [(0.06, 0.058, 0.064), (0.12, 0.062, 0.066), (0.17, 0.063, 0.066), (0.18, 0.058, 0.06)], n=16)
    so = P('sole', f'foot.{s}>toe.{s}', 0.03)
    loft(so, [sec(0.09, 0.035, 0.026, 0.0), sec(0.08, 0.05, 0.028, 0.0), sec(0.03, 0.06, 0.028, 0.0), sec(-0.04, 0.061, 0.028, 0.0),
              sec(-0.11, 0.061, 0.03, 0.0), sec(-0.16, 0.054, 0.032, 0.0), sec(-0.19, 0.04, 0.036, 0.0), sec(-0.2, 0.02, 0.04, 0.008)], axis='z')
    for k in range(6):     # tread lugs
        box(so, (x, 0.0, 0.07 - k * 0.048), (0.1, 0.008, 0.018))
    la = P('strap', f'shin.{s}>foot.{s}>toe.{s}', 0.03)
    for k in range(5):     # laces
        z = -0.05 + k * 0.022
        y = interp([(-0.06, 0.1), (-0.02, 0.122), (0.02, 0.138), (0.04, 0.142)], z)[0]
        box(la, (x, y + 0.004, z - 0.005), (0.06, 0.006, 0.008), rot=(0.5, 0, 0))
    box(la, (x, 0.155, 0.002), (0.05, 0.008, 0.03))
    tc = P('pad', f'foot.{s}>toe.{s}', 0.03)
    surface(tc, lambda a, y, x=x: (Vector((x + 0.058 * math.sin(a), y, -0.1 - 0.09 * math.cos(a) * 0.9)), Vector((math.sin(a), 0, -math.cos(a))).normalized()),
            -1.2, 1.2, 0.028, 0.06, 8, 2, 0.0, 0.006)    # toe cap
    box(tc, (x, 0.08, 0.087), (0.05, 0.06, 0.01))         # heel counter

# ---------- arms ----------
ARM_T = [(0.965, 0.036, 0.04), (0.985, 0.041, 0.045), (1.03, 0.045, 0.049), (1.1, 0.05, 0.054), (1.16, 0.053, 0.056),
         (1.21, 0.054, 0.058), (1.27, 0.057, 0.06), (1.35, 0.062, 0.063), (1.42, 0.066, 0.066), (1.48, 0.068, 0.067),
         (1.515, 0.064, 0.064), (1.54, 0.052, 0.054), (1.555, 0.03, 0.034), (1.56, 0.01, 0.012)]
for s, sgn in SIDES:
    x = sgn * 0.23
    sl = P('jersey', ARM(s), 0.07)
    vtube(sl, x, 0, ARM_T, n=18)
    arm_s = surf_fn([(y, rx, rz, 0) for y, rx, rz in ARM_T], x, 0, 2.0)
    t2 = P('trim', ARM(s), 0.07)
    surface(t2, arm_s, -math.pi, math.pi, 1.3, 1.325, 18, 1, 0.0, 0.004)    # sleeve stripes
    surface(t2, arm_s, -math.pi, math.pi, 1.34, 1.35, 18, 1, 0.0, 0.004)
    surface(t2, arm_s, -math.pi, math.pi, 0.965, 1.0, 18, 1, 0.0, 0.006)   # cuff
    ep = P('pad', ARM(s), 0.07)
    surface(ep, arm_s, math.pi - 1.0, math.pi + 1.0, 1.15, 1.27, 8, 5, 0.003, 0.014)   # elbow pad (back)
    sp = P('pad', ARM(s), 0.07)
    surface(sp, arm_s, sgn * 0.4, sgn * (math.pi - 0.4), 1.4, 1.53, 8, 4, 0.004, 0.012)   # shoulder pad (outside)

    # gloves: palm faces the body (-sgn x), fingers point down
    g = P('glove', f'foreArm.{s}>hand.{s}', 0.025)
    vtube(g, x, 0, [(0.93, 0.03, 0.04), (0.96, 0.037, 0.043), (0.985, 0.043, 0.047), (0.995, 0.041, 0.045)], n=16)   # glove cuff
    gp = P('glove', f'hand.{s}')
    box(gp, (x, 0.9, 0.0), (0.036, 0.075, 0.084))
    gp2 = Part(f'palm{s}', f'glove|hand.{s}', R)
    box(gp2, (x, 0.898, 0.0), (0.04, 0.08, 0.088))
    gp2.done(bevel=0.012, seg=2)
    bp = P('pad', f'hand.{s}')
    box(bp, (x + sgn * 0.02, 0.905, 0.0), (0.01, 0.055, 0.07))       # knuckle guard on the back
    for k in range(3):
        box(bp, (x + sgn * 0.026, 0.875 + k * 0.022, 0.0), (0.006, 0.012, 0.07))
    fg = P('glove', f'hand.{s}>fingers.{s}', 0.012)
    for k, z in enumerate((-0.03, -0.01, 0.01, 0.03)):
        L = (0.07, 0.078, 0.074, 0.06)[k]
        cyl(fg, (x, 0.875, z), (x, 0.875 - L, z), 0.0115, 0.0105, seg=8)
        sphere(fg, (x, 0.875 - L, z), 0.0105, seg=8, rings=5)
    th = P('glove', f'hand.{s}>thumb.{s}', 0.012)
    tube_path(th, [(x - sgn * 0.012, 0.93, -0.03), (x - sgn * 0.016, 0.905, -0.05), (x - sgn * 0.016, 0.875, -0.062)], 0.012, seg=8)
    sphere(th, (x - sgn * 0.016, 0.875, -0.062), 0.012, seg=8, rings=5)

# ---------- neck, head, mask ----------
nk = P('skin', NECK)
vtube(nk, 0, 0.012, [(1.5, 0.05, 0.05), (1.6, 0.048, 0.048), (1.66, 0.05, 0.05)], n=14)
hd = P('skin', 'head')
sphere(hd, (0, 1.745, 0.012), 1.0, seg=24, rings=14, scale=(0.09, 0.11, 0.104))
for sgn in (-1, 1):
    sphere(hd, (sgn * 0.088, 1.73, 0.02), 1.0, seg=10, rings=6, scale=(0.012, 0.03, 0.02))   # ears (behind the ear guards)

mask = P('mask', 'head')
# lower mask / snout: rings around the jaw, pushed forward
SN = [(1.585, 0.062, 0.07, -0.03), (1.6, 0.08, 0.088, -0.03), (1.625, 0.092, 0.1, -0.026), (1.66, 0.098, 0.108, -0.02),
      (1.695, 0.1, 0.112, -0.014), (1.705, 0.099, 0.111, -0.012)]
rings_loft(mask, [ring((0, 0.012 + dz), rx, rz, 28, y, 2.2) for y, rx, rz, dz in SN])
sn_s = surf_fn(SN, 0, 0.012, 2.2)
# goggle frame (open front for the lens)
FR = [(1.7, 0.1, 0.112, -0.012), (1.73, 0.101, 0.113, -0.012), (1.76, 0.101, 0.113, -0.012), (1.79, 0.099, 0.112, -0.01), (1.805, 0.096, 0.109, -0.008)]
fr_s = surf_fn(FR, 0, 0.012, 2.2)
surface(mask, fr_s, -2.0, 2.0, 1.7, 1.712, 20, 1, 0.0, 0.016)    # frame bottom bar
surface(mask, fr_s, -2.0, 2.0, 1.785, 1.805, 20, 1, 0.0, 0.016)  # frame top bar
for sgn in (-1, 1):
    surface(mask, fr_s, sgn * 1.35, sgn * 2.0, 1.705, 1.8, 3, 4, 0.0, 0.016)   # frame sides
ln = P('lens', 'head')
surface(ln, fr_s, -1.4, 1.4, 1.708, 1.79, 22, 4, 0.004, 0.006)
vt = P('strap', 'head')
for k in range(4):     # vents in the snout
    y = 1.61 + k * 0.018
    surface(vt, sn_s, -0.55, -0.12, y, y + 0.008, 3, 1, 0.0, 0.004)
    surface(vt, sn_s, 0.12, 0.55, y, y + 0.008, 3, 1, 0.0, 0.004)
surface(vt, sn_s, -0.1, 0.1, 1.6, 1.68, 2, 4, 0.0, 0.006)   # central ridge
for sgn in (-1, 1):     # ear guards
    cyl(mask, (sgn * 0.094, 1.725, 0.022), (sgn * 0.118, 1.725, 0.022), 0.048, 0.044, seg=20)
    torus(vt, (sgn * 0.118, 1.725, 0.022), 0.03, 0.004, axis=(1, 0, 0), seg=16, rseg=4)
    cyl(P('metal', 'head'), (sgn * 0.118, 1.76, -0.02), (sgn * 0.122, 1.76, -0.02), 0.008, seg=10)   # visor pivots
# visor brim
vis = P('mask', 'head')
tmp_rows = []
for k in range(17):
    a = -1.5 + 3.0 * k / 16
    sx, sz = sexy(a, 2.2)
    ext = 0.045 * max(0, math.cos(a)) ** 0.7
    tmp_rows.append([(0.104 * sx, 1.812, 0.0 + 0.118 * sz), ((0.104 + ext * 0.2) * sx, 1.812 - ext * 0.15, 0.118 * sz - ext),
                     ((0.104 + ext * 0.2) * sx, 1.818 - ext * 0.15, 0.118 * sz - ext), (0.104 * sx, 1.822, 0.118 * sz)])
rings_loft(vis, [[(q[0], q[1], q[2]) for q in row] for row in tmp_rows])
# goggle strap around the back of the head
gs = P('strap', 'head')
surface(gs, fr_s, 1.85, 2 * math.pi - 1.85, 1.7, 1.79, 16, 3, 0.004, 0.007)
# headwrap (team colour): top and back of the head
hw = P('trim', 'head')
rows = []
for k in range(8):
    phi = 0.18 + (math.pi / 2 - 0.18) * k / 7       # latitude from 10 deg to the top
    y = 1.745 + 0.116 * math.sin(phi)
    rows.append(ring((0, 0.014), 0.096 * math.cos(phi) + 0.001, 0.11 * math.cos(phi) + 0.001, 24, y))
rings_loft(hw, rows)
for sgn in (-1, 1):     # knot tails at the back
    tube_path(hw, [(sgn * 0.01, 1.77, 0.118), (sgn * 0.03, 1.73, 0.13), (sgn * 0.045, 1.68, 0.132)], 0.012, seg=6)
sphere(hw, (0, 1.775, 0.118), 0.02, seg=10, rings=6)

done_all()
mk.finish_and_export(os.path.abspath(OUT), [R])
if PREV:
    mk.render_preview(PREV, [R], [(0, 5), (90, 5), (180, 5), (35, 25)], size=(500, 900))
print('exported', OUT)

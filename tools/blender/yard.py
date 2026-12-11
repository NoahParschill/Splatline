# PAINT YARD container fort (Fort.js): corrugated walls, roofs with dents, the closed containers on
# top (doors, locking bars, corner posts and castings). World coordinates of the z > 0 half (side 0);
# Arena.js turns a copy by 180 degrees for the other half and colours both by role.
# Run: blender -b --factory-startup --python tools/blender/yard.py -- <out.glb> [preview.png]
# Every surface stays inside the Fort.js boxes or flush with their faces (ribs flush, valleys
# 0.035 m in), so paint lands on the steel. Roles: <c>, <c>In (pale inside faces), <c>Top / <c>Under
# (roof slab), frame (rails, posts, jambs), bar (locking bars, hinges) with c in row, side, upper, arch.
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import mk
from mk import Part, box, cyl, prism

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(__file__), '../../assets/models/yard.glb')
PREV = argv[1] if len(argv) > 1 else None
mk.reset()

W, H, CEIL = 0.12, 2.8, 2.66
D = 0.035                      # depth of a corrugation valley
# Fort.js NORTH (z > 0 half): (part, min, max, colour role)
NORTH = [
    ('wall', (-8.4, 0, 2.2), (1.0, H, 2.2 + W), 'row'),
    ('wall', (2.8, 0, 2.2), (8.4, H, 2.2 + W), 'row'),
    ('wall', (-8.4, 0, 4.6 - W), (-3.8, H, 4.6), 'row'),
    ('wall', (-2.0, 0, 4.6 - W), (8.4, H, 4.6), 'row'),
    ('roof', (-8.4, CEIL, 2.2 + W), (8.4, H, 4.6 - W), 'row'),
    ('wall', (-4.1, 0, 4.6), (-4.1 + W, H, 9.4), 'side'),
    ('wall', (-1.7 - W, 0, 4.6), (-1.7, H, 6.6), 'side'),
    ('wall', (-1.7 - W, 0, 8.4), (-1.7, H, 9.4), 'side'),
    ('roof', (-4.1 + W, CEIL, 4.6 - W), (-1.7 - W, H, 9.4), 'side'),
    ('solid', (-6.0, H, 2.2), (0, H * 2, 4.6), 'upper'),
    ('solid', (6.0, H, -4.6), (8.4, H * 2, 4.6), 'arch'),
]
# areas under a roof and the courtyard: faces looking into them are painted pale (as Arena.js did)
INSIDE = [(p[1][0], p[1][2], p[2][0], p[2][2]) for p in NORTH if p[0] == 'roof']
INSIDE += [(-p[2][0], -p[2][2], -p[1][0], -p[1][2]) for p in NORTH if p[0] == 'roof']
INSIDE.append((-8.4, -2.2, 8.4, 2.2))


def inside(x, z):
    return any(x0 < x < x1 and z0 < z < z1 for x0, z0, x1, z1 in INSIDE)


PARTS = {}


def part(role):
    if role not in PARTS:
        PARTS[role] = Part('yf_' + role, role, ROOT)
    return PARTS[role]


def wave(u0, u1, face, sgn, pitch=0.3):
    """Points (u, offset) along one face: ribs flush at `face`, valleys D deeper (toward -sgn)."""
    pts, u = [], u0
    while u < u1 - 1e-6:
        for du, dv in ((0.0, 0), (0.1, 0), (0.15, D), (0.25, D)):
            if u + du < u1 - 0.02:
                pts.append((u + du, face - sgn * dv))
        u += pitch
    pts.append((u1, face))
    return pts


def corr_panel(role, along_x, u0, u1, a, b, y0, y1, faces=(True, True)):
    """A wall between faces a < b (across), corrugated on the faces marked True, from y0 to y1."""
    if isinstance(role, tuple) and role[0] == role[1]:
        role = role[0]
    if not isinstance(role, tuple):   # one part: a single outline with both faces
        lo = wave(u0, u1, a, -1) if faces[0] else [(u0, a), (u1, a)]
        hi = wave(u0, u1, b, 1) if faces[1] else [(u0, b), (u1, b)]
        poly = lo + list(reversed(hi))
        prism(part(role), [(u, v) if along_x else (v, u) for u, v in poly], y0, y1, axis='y')
        return
    mid = (a + b) / 2
    for k, (f0, f1, sgn) in enumerate(((a, mid, -1), (b, mid, 1))):
        r = role[k] if isinstance(role, tuple) else role
        lo = wave(u0, u1, f0, sgn) if faces[k] else [(u0, f0), (u1, f0)]
        poly = lo + [(u1, f1), (u0, f1)]
        if k == 1:
            poly = list(reversed(poly))
        pts = [(u, v) if along_x else (v, u) for u, v in poly]
        prism(part(r), pts, y0, y1, axis='y')


def face_role(c, x, z, nx, nz):
    return c + 'In' if inside(x + nx * 0.25, z + nz * 0.25) else c


def wall(mn, mx, c):
    along_x = mx[0] - mn[0] > mx[2] - mn[2]
    if along_x:
        u0, u1, a, b = mn[0], mx[0], mn[2], mx[2]
        um = (u0 + u1) / 2
        roles = (face_role(c, um, a, 0, -1), face_role(c, um, b, 0, 1))
    else:
        u0, u1, a, b = mn[2], mx[2], mn[0], mx[0]
        um = (u0 + u1) / 2
        roles = (face_role(c, a, um, -1, 0), face_role(c, b, um, 1, 0))
    corr_panel(roles, along_x, u0, u1, a, b, 0.14, H - 0.1)
    fr = part('frame')
    cx, cz = (mn[0] + mx[0]) / 2, (mn[2] + mx[2]) / 2
    sx, sz = mx[0] - mn[0], mx[2] - mn[2]
    box(fr, (cx, 0.07, cz), (sx, 0.14, sz))                      # bottom rail
    box(fr, (cx, H - 0.05, cz), (sx, 0.1, sz))                   # top rail
    for u in (u0, u1):                                           # door jambs / end posts
        uu = u + (0.04 if u == u0 else -0.04)
        if along_x:
            box(fr, (uu, H / 2, cz), (0.08, H, sz))
        else:
            box(fr, (cx, H / 2, uu), (sx, H, 0.08))


def roof(mn, mx, c):
    x0, y0, z0 = mn
    x1, y1, z1 = mx
    along_x = x1 - x0 > z1 - z0
    # underside (pale) and a core, the top with transverse dents every 0.6 m
    box(part(c + 'Under'), ((x0 + x1) / 2, y0 + 0.03, (z0 + z1) / 2), (x1 - x0, 0.06, z1 - z0))
    box(part(c + 'Top'), ((x0 + x1) / 2, (y0 + 0.06 + y1 - 0.02) / 2, (z0 + z1) / 2), (x1 - x0, y1 - 0.02 - y0 - 0.06, z1 - z0))
    L = (x1 - x0) if along_x else (z1 - z0)
    n = max(1, int(L / 0.6))
    for i in range(n):
        u = (x0 if along_x else z0) + (i + 0.5) * L / n
        w = L / n - 0.12
        if along_x:
            box(part(c + 'Top'), (u, y1 - 0.01, (z0 + z1) / 2), (w, 0.02, z1 - z0 - 0.08))
        else:
            box(part(c + 'Top'), ((x0 + x1) / 2, y1 - 0.01, u), (x1 - x0 - 0.08, 0.02, w))
    # corner posts of the tunnel container, standing just outside the walls (as Arena.js had them)
    fr = part('frame')
    ends = [(x0, z0 - 0.12), (x0, z1 + 0.12), (x1, z0 - 0.12), (x1, z1 + 0.12)] if along_x else [(x0 - 0.12, z1), (x1 + 0.12, z1)]
    for x, z in ends:
        box(fr, (x, H / 2, z), (0.18, H, 0.18))
        box(part('bar'), (x, 0.09, z), (0.2, 0.18, 0.2))


def container(mn, mx, c):
    """A closed container filling its box: corrugated long sides, doors at the +u end, posts."""
    x0, y0, z0 = mn
    x1, y1, z1 = mx
    along_x = x1 - x0 > z1 - z0
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    core = part(c)
    box(core, (cx, (y0 + y1) / 2, cz), (x1 - x0 - 2 * D, y1 - y0 - 0.04, z1 - z0 - 2 * D))
    if along_x:
        u0, u1, a, b = x0, x1, z0, z1
    else:
        u0, u1, a, b = z0, z1, x0, x1
    # long sides: corrugated skins D thick (flush outside)
    for f, sgn in ((a, -1), (b, 1)):
        lo, hi = (f, f + D) if sgn < 0 else (f - D, f)
        corr_panel((c, c), along_x, u0 + 0.16, u1 - 0.16, lo, hi, y0 + 0.14, y1 - 0.12, faces=(sgn < 0, sgn > 0))
    # ends: the -u end corrugated across, the +u end two door leaves with locking bars and hinges
    for e, ue in ((0, u0), (1, u1)):
        sgn = -1 if e == 0 else 1
        lo, hi = (ue, ue + D) if sgn < 0 else (ue - D, ue)
        if e == 0:
            corr_panel((c, c), not along_x, a + 0.16, b - 0.16, lo, hi, y0 + 0.14, y1 - 0.12, faces=(True, False))
            continue
        mid = (a + b) / 2
        for l0, l1 in ((a + 0.16, mid - 0.01), (mid + 0.01, b - 0.16)):
            corr_panel((c, c), not along_x, l0, l1, lo, hi, y0 + 0.14, y1 - 0.12, faces=(False, True))
        for t in (-0.75, -0.25, 0.25, 0.75):
            v = mid + t
            p = (ue + 0.012, 0, v) if along_x else (v, 0, ue + 0.012)
            q = (p[0], y0 + 0.15, p[2])
            r = (p[0], y1 - 0.15, p[2])
            cyl(part('bar'), q, r, 0.022, seg=8)
            for yy in (y0 + 0.45, y1 - 0.45):
                box(part('bar'), (p[0], yy, p[2]), (0.05, 0.1, 0.1) if along_x else (0.1, 0.1, 0.05))
            hy = y0 + 1.3
            box(part('bar'), (p[0], hy, p[2] + 0.12) if along_x else (p[0] + 0.12, hy, p[2]), (0.05, 0.05, 0.26) if along_x else (0.26, 0.05, 0.05))
        for v in (a + 0.2, b - 0.2):
            for yy in (y0 + 0.5, (y0 + y1) / 2, y1 - 0.5):
                p = (ue + 0.01, yy, v) if along_x else (v, yy, ue + 0.01)
                box(part('bar'), p, (0.04, 0.14, 0.1) if along_x else (0.1, 0.14, 0.04))
    # frame: corner posts, rails along all edges, corner castings, roof dents
    fr = part('frame')
    for x in (x0 + 0.08, x1 - 0.08):
        for z in (z0 + 0.08, z1 - 0.08):
            box(fr, (x, (y0 + y1) / 2, z), (0.16, y1 - y0, 0.16))
            for yy in (y0 + 0.08, y1 - 0.08):
                box(part('bar'), (x, yy, z), (0.17, 0.16, 0.17))
    for yy, hh in ((y0 + 0.07, 0.14), (y1 - 0.06, 0.12)):
        box(fr, (cx, yy, z0 + 0.07), (x1 - x0, hh, 0.14))
        box(fr, (cx, yy, z1 - 0.07), (x1 - x0, hh, 0.14))
        box(fr, (x0 + 0.07, yy, cz), (0.14, hh, z1 - z0))
        box(fr, (x1 - 0.07, yy, cz), (0.14, hh, z1 - z0))
    L = u1 - u0
    n = int(L / 0.55)
    for i in range(n):
        u = u0 + 0.16 + (i + 0.5) * (L - 0.32) / n
        w = (L - 0.32) / n - 0.1
        if along_x:
            box(core, (u, y1 - 0.01, cz), (w, 0.02, z1 - z0 - 0.3))
        else:
            box(core, (cx, y1 - 0.01, u), (x1 - x0 - 0.3, 0.02, w))


ROOT = mk.root('yard_fort_w')
for kind, mn, mx, c in NORTH:
    if kind == 'wall':
        wall(mn, mx, c)
    elif kind == 'roof':
        roof(mn, mx, c)
    else:
        container(mn, mx, c)
for p in PARTS.values():
    p.done(bevel=0.0, smooth=0)

roots = [ROOT]
mk.finish_and_export(os.path.abspath(OUT), roots)
if PREV:
    mk.render_preview(PREV, roots, [(35, 25)], size=(1000, 600))
print('EXPORTED', OUT)

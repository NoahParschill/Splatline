# Organic shapes shared by the map scripts: tapered (bent) tubes for trunks and branches, noisy
# blobs for foliage clumps, rocks and snow, root flares. Game coordinates, as mk.py.
import math, random
import bpy, bmesh
from mathutils import Vector, Matrix, noise
import mk


def taper_tube(p, pts, radii, seg=10, rough=0.0, seed=0, caps=True):
    """A tube through game points with a radius per point; rough adds bark-like noise to the rings."""
    tmp = bmesh.new()
    P = [Vector(x) for x in pts]
    n = len(P)
    rings = []
    prev_u = None
    off = Vector((seed * 3.1, seed * 1.7, seed * 2.3))
    for i in range(n):
        t = (P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized()
        if prev_u is None:
            up = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
            u = t.cross(up).normalized()
        else:   # parallel transport, so the rings do not twist
            u = (prev_u - t * prev_u.dot(t)).normalized()
        prev_u = u
        w = t.cross(u).normalized()
        ring = []
        for k in range(seg):
            a = 2 * math.pi * k / seg
            d = u * math.cos(a) + w * math.sin(a)
            r = radii[i]
            if rough:
                r *= 1 + rough * noise.noise(P[i] * 2.2 + d * 1.5 + off)
            ring.append(tmp.verts.new(P[i] + d * r))
        rings.append(ring)
    for A, B in zip(rings, rings[1:]):
        for k in range(seg):
            tmp.faces.new((A[k], A[(k + 1) % seg], B[(k + 1) % seg], B[k]))
    if caps:
        tmp.faces.new(list(reversed(rings[0])))
        tmp.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    mk._merge(p, tmp)


def curve(a, b, bend=(0, 0, 0), n=6, sag=0.0):
    """Points from a to b, bowed by `bend` at the middle (and sagging down by `sag`)."""
    a, b, bend = Vector(a), Vector(b), Vector(bend)
    out = []
    for i in range(n):
        t = i / (n - 1)
        q = a.lerp(b, t) + bend * math.sin(math.pi * t) - Vector((0, sag * math.sin(math.pi * t), 0))
        out.append(tuple(q))
    return out


def blob(p, c, r, seed=0, sub=2, scale=(1, 1, 1), amp=0.22, freq=1.6, flat_bottom=None):
    """A lumpy ball (foliage clump, rock, snow heap). flat_bottom: clamp game y to it (in metres)."""
    tmp = bmesh.new()
    bmesh.ops.create_icosphere(tmp, subdivisions=sub, radius=1.0)
    off = Vector((seed * 7.13, seed * 3.71, seed * 5.29))
    for v in tmp.verts:
        d = v.co.normalized()
        k = 1 + amp * noise.noise(d * freq + off) + amp * 0.5 * noise.noise(d * freq * 2.7 + off * 1.3)
        v.co = Vector((d.x * k * r * scale[0], d.y * k * r * scale[1], d.z * k * r * scale[2])) + Vector(c)
        if flat_bottom is not None and v.co.y < flat_bottom:
            v.co.y = flat_bottom
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    mk._merge(p, tmp)


def roots(p, base_r, n=5, seed=0, height=0.5, reach=0.45, r=0.09, seg=6):
    """Root buttresses round a trunk standing at the origin."""
    rnd = random.Random(seed)
    for i in range(n):
        a = 2 * math.pi * (i + rnd.random() * 0.5) / n
        dx, dz = math.cos(a), math.sin(a)
        L = reach * (0.8 + rnd.random() * 0.5)
        pts = [(dx * base_r * 0.5, height, dz * base_r * 0.5), (dx * (base_r + L * 0.4), height * 0.35, dz * (base_r + L * 0.4)),
               (dx * (base_r + L), -0.02, dz * (base_r + L))]
        taper_tube(p, pts, [r * 1.3, r, r * 0.35], seg=seg)


def scatter_dome(rnd, n, r0, r1, y0, y1):
    """Points spread over a dome-shaped crown (for clump centres)."""
    out = []
    for i in range(n):
        a = 2 * math.pi * (i / n) + rnd.uniform(-0.3, 0.3)
        t = rnd.random()
        rr = r0 + (r1 - r0) * math.sqrt(t)
        y = y1 - (y1 - y0) * t ** 1.4 + rnd.uniform(-0.2, 0.2)
        out.append((math.cos(a) * rr, y, math.sin(a) * rr))
    return out


def ring_of(n, r, y, phase=0.0):
    return [(r * math.cos(phase + 2 * math.pi * i / n), y, r * math.sin(phase + 2 * math.pi * i / n)) for i in range(n)]


def hexagon(r, y, n=6, phase=0.0):
    return ring_of(n, r, y, phase)


def disc_rings(p, rings, caps=True):
    """Skin through horizontal rings [(radius, y)] of n-gons (n from the first entry's count)."""
    mk.rings_loft(p, rings, caps)


def ngon_lathe(p, profile, n=6, phase=0.0, at=(0, 0, 0)):
    """A faceted lathe: profile [(radius, y)], an n-gon section (radius = corner distance)."""
    x, y0, z = at
    rings = [[(x + r * math.cos(phase + 2 * math.pi * i / n), y0 + y, z + r * math.sin(phase + 2 * math.pi * i / n)) for i in range(n)] for r, y in profile]
    mk.rings_loft(p, rings, True)

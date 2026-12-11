# Autumn shrine (Shrine.js): maples, stone lanterns, the bell pavilion, the pagoda and the torii.
# Run: blender -b --factory-startup --python tools/blender/shrine.py -- <out.glb> [preview.png]
# Every model is local: origin on the ground at the spot Shrine.js places it. The visible surfaces
# keep to the hitboxes Shrine.js sets (paint must land on what you see), the extra detail sits on
# them or inside them. Maples are modelled at s = 1 (Shrine.js scales them).
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import bmesh
from mathutils import Vector, Matrix
import mk
from mk import Part, box, cyl, lathe, torus, sphere, tube_path
from nature import taper_tube, curve, blob, roots, scatter_dome, ngon_lathe

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(__file__), '../../assets/models/shrine.glb')
PREV = argv[1] if len(argv) > 1 else None
mk.reset()
ROOTS = []


def new_root(name):
    r = mk.root(name)
    ROOTS.append(r)
    return r


# ------------------------------------------------------------------ a curved hip roof
def hip_roof(p, y0, rise, ex, ez, rx, rz, N=16, lift=0.25, thick=0.14, power=1.5, tiles=0, tile_amp=0.025, at=(0, 0, 0)):
    """Concave hip roof: eave rectangle (half ex, ez) at y0, ridge rectangle (rx, rz) at y0 + rise.
    Corners turn up by `lift`; `tiles` rows of corrugation on the top (round tiles)."""
    ox, oy, oz = at
    M = 9

    def ring(t, top):
        hx, hz = ex + (rx - ex) * t, ez + (rz - ez) * t
        y = y0 + rise * t ** power + (0 if top else -thick * (1 - t * 0.6))
        pts = []
        for side in range(4):
            for i in range(N):
                u = -1 + 2 * i / N
                if side == 0:
                    x, z = u * hx, -hz
                elif side == 1:
                    x, z = hx, u * hz
                elif side == 2:
                    x, z = -u * hx, hz
                else:
                    x, z = -hx, -u * hz
                yy = y + lift * (1 - t) ** 2 * abs(u) ** 6
                if top and tiles and t < 0.97:
                    yy += tile_amp * (0.5 + 0.5 * math.cos(u * math.pi * tiles))
                pts.append((ox + x, oy + yy, oz + z))
        return pts

    rings = [ring(j / M, True) for j in range(M + 1)]
    rings += [ring(j / M, False) for j in range(M, -1, -1)]
    rings.append(rings[0])
    mk.rings_loft(p, rings, caps=False)
    # close the ridge
    top = ring(1.0, True)
    tmp = bmesh.new()
    tmp.faces.new([tmp.verts.new(v) for v in top])
    mk._merge(p, tmp)


# ------------------------------------------------------------------ maple
LEAF_ROLES = ['leaf0', 'leaf1', 'leaf2', 'leaf3', 'leaf4']


def maple(name, seed, clumps=24, sub=2, lo=False):
    rt = new_root(name)
    rnd = random.Random(seed)
    bark = Part(name + '_bark', 'bark', rt)
    # the trunk keeps over the round hitbox (r 0.13 up to 3.2 m): radius >= 0.17, axis within 3 cm
    lean = rnd.uniform(0, 2 * math.pi)
    lx, lz = math.cos(lean), math.sin(lean)
    pts, rad = [], []
    for i in range(9):
        y = 3.5 * i / 8
        w = 0.03 * math.sin(y * 1.7 + seed) if y < 3.2 else 0.03 + 0.15 * (y - 3.2)
        pts.append((lx * w, y, lz * w))
        rad.append(0.3 - 0.11 * (y / 3.5) ** 0.8 + (0.06 if i == 0 else 0))
    taper_tube(bark, pts, rad, seg=7 if lo else 12, rough=0 if lo else 0.12, seed=seed)
    if not lo:
        roots(bark, 0.26, n=5, seed=seed, height=0.55, reach=0.5, r=0.1)
    # limbs from 2.2 .. 3.3 m out and up into the crown, each with a fork
    crown = scatter_dome(rnd, clumps, 0.3, 2.1, 3.3, 5.3)
    limbs = 3 if lo else 5
    for k in range(limbs):
        a = lean + 2 * math.pi * k / limbs + rnd.uniform(-0.3, 0.3)
        y0 = rnd.uniform(3.45, 3.7)   # above the shooting zone: limbs have no hitbox
        L = rnd.uniform(1.3, 1.9)
        end = (math.cos(a) * L, y0 + rnd.uniform(1.0, 1.6), math.sin(a) * L)
        taper_tube(bark, curve((0, y0, 0), end, bend=(0, 0.25, 0), n=4 if lo else 6), [0.12, 0.1, 0.075, 0.05, 0.04, 0.03][:4 if lo else 6], seg=5 if lo else 7)
        if not lo:
            for f in range(2):
                b = a + rnd.uniform(-0.9, 0.9)
                s = Vector(end) * 0.6
                e2 = (s.x + math.cos(b) * 0.8, s.y + rnd.uniform(0.4, 0.8), s.z + math.sin(b) * 0.8)
                taper_tube(bark, [tuple(s), tuple((s + Vector(e2)) / 2 + Vector((0, 0.1, 0))), e2], [0.045, 0.035, 0.02], seg=5)
    bark.done()
    # foliage: lumpy clumps in five autumn colours (each a role, so each can take its own colour)
    leaves = {r: Part(f'{name}_{r}', r, rt) for r in LEAF_ROLES}
    for i, c in enumerate(crown):
        r = rnd.uniform(0.75, 1.15) * (1.2 if lo else 1)
        role = LEAF_ROLES[rnd.randrange(5)]
        blob(leaves[role], c, r, seed=seed * 31 + i, sub=sub, scale=(1, 0.78, 1), amp=0.24, freq=1.3)
        if not lo:   # small tufts sticking out of the clump, so the outline is not round
            for j in range(3):
                d = Vector((rnd.uniform(-1, 1), rnd.uniform(-0.4, 0.8), rnd.uniform(-1, 1))).normalized()
                blob(leaves[LEAF_ROLES[rnd.randrange(5)]], tuple(Vector(c) + d * r * 0.85), r * 0.38, seed=seed * 97 + i * 5 + j, sub=1, amp=0.25)
    for pt in leaves.values():
        if pt.bm.verts:
            pt.done(weighted=False, smooth=180)
        else:
            pt.bm.free()


maple('shrine_maple_a', 1, clumps=22)
maple('shrine_maple_b', 2, clumps=24)
maple('shrine_maple_c', 3, clumps=20)
maple('shrine_maple_lo', 4, clumps=11, sub=2, lo=True)


# ------------------------------------------------------------------ stone lantern (kasuga style)
def lantern():
    rt = new_root('shrine_lantern')
    st = Part('lantern_stone', 'stone', rt)
    # base: a hexagon with a moulded top, inside 0..0.25 (hitbox +-0.36)
    ngon_lathe(st, [(0.47, 0.0), (0.47, 0.1), (0.44, 0.13), (0.42, 0.2), (0.36, 0.25), (0.2, 0.27)], n=6, phase=math.pi / 6)
    # shaft with two raised rings (0.25 .. 0.85, hitbox +-0.14)
    lathe(st, [(0.2, 0.0), (0.19, 0.03), (0.165, 0.05), (0.16, 0.18), (0.185, 0.2), (0.185, 0.24), (0.16, 0.26), (0.155, 0.4),
               (0.18, 0.42), (0.18, 0.46), (0.155, 0.48), (0.16, 0.56), (0.2, 0.6)], (0, 0.25, 0), (0, 1.25, 0), seg=16)
    # middle platform with lotus petals (0.85 .. 0.99)
    ngon_lathe(st, [(0.22, 0.83), (0.34, 0.88), (0.42, 0.95), (0.42, 0.99), (0.36, 1.0)], n=6, phase=math.pi / 6)
    for i in range(12):
        a = 2 * math.pi * i / 12
        sphere(st, (math.cos(a) * 0.29, 0.88, math.sin(a) * 0.29), 0.07, seg=8, rings=5, scale=(1, 0.55, 1))
    # the light box: four corner posts and a lintel round deep windows, sill and head at the hitbox (+-0.3)
    box(st, (0, 1.02, 0), (0.62, 0.06, 0.62))
    box(st, (0, 1.37, 0), (0.62, 0.06, 0.62))
    for sx in (-1, 1):
        for sz in (-1, 1):
            box(st, (sx * 0.255, 1.2, sz * 0.255), (0.1, 0.32, 0.1))
    for a in range(4):   # thin walls round the windows (frame), recessed panels below and above
        rot = (0, a * math.pi / 2, 0)
        m = Matrix.Rotation(a * math.pi / 2, 4, 'Y')
        for (cx, cy, sx, sy) in ((0, 1.09, 0.42, 0.08), (0, 1.32, 0.42, 0.04)):
            c = m @ Vector((cx, cy, -0.28))
            box(st, tuple(c), (sx, sy, 0.04), rot)
    # roof: a curved hexagon-ish hip roof with turned-up corners, then the jewel
    hip_roof(st, 1.4, 0.27, 0.46, 0.46, 0.09, 0.09, N=10, lift=0.08, thick=0.06, power=0.9)
    lathe(st, [(0.11, 0), (0.12, 0.03), (0.07, 0.06), (0.1, 0.1), (0.11, 0.15), (0.08, 0.2), (0.02, 0.26), (0.005, 0.28)], (0, 1.66, 0), (0, 2.66, 0), seg=14)
    for sx in (-1, 1):
        for sz in (-1, 1):
            sphere(st, (sx * 0.47, 1.47, sz * 0.47), 0.04, seg=8, rings=6)
    st.done()
    fire = Part('lantern_fire', 'fire', rt)
    for a in range(4):   # glowing paper behind each window
        m = Matrix.Rotation(a * math.pi / 2, 4, 'Y')
        c = m @ Vector((0, 1.2, -0.25))
        box(fire, tuple(c), (0.4, 0.22, 0.02), (0, a * math.pi / 2, 0))
    fire.done(weighted=False)
    moss = Part('lantern_moss', 'moss', rt)
    for i, (x, y, z, r) in enumerate([(0.3, 0.26, 0.2, 0.1), (-0.25, 1.0, 0.33, 0.07), (0.2, 1.5, -0.3, 0.08), (-0.38, 0.12, -0.1, 0.12)]):
        blob(moss, (x, y, z), r, seed=50 + i, sub=1, scale=(1, 0.35, 1), amp=0.3)
    moss.done(weighted=False)


lantern()


# ------------------------------------------------------------------ bell pavilion
def bell_pavilion():
    rt = new_root('shrine_bell')
    lac = Part('bell_posts', 'lacquer', rt)
    wood = Part('bell_wood', 'wood', rt)
    stone = Part('bell_stone', 'stone', rt)
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * 1.6, sz * 1.6
            cyl(lac, (x, 0.18, z), (x, 3.42, z), 0.19, 0.18, seg=16)
            ngon_lathe(stone, [(0.34, 0), (0.34, 0.12), (0.3, 0.18), (0.24, 0.2)], n=8, phase=math.pi / 8, at=(x, 0, z))
            cyl(wood, (x, 0.18, z), (x, 0.3, z), 0.22, 0.22, seg=16)     # black foot band
            # brackets under the frame
            box(wood, (x, 3.3, z), (0.5, 0.12, 0.5))
            for d in (-1, 1):
                box(wood, (x + d * 0.35, 3.18, z), (0.25, 0.1, 0.18))
                box(wood, (x, 3.18, z + d * 0.35), (0.18, 0.1, 0.25))
    # tie beams between the posts at 2.6 m and the frame at the top (hitbox +-2.3, 3.4 .. 3.85)
    box(wood, (0, 3.55, 0), (4.6, 0.3, 4.6))
    for s in (-1, 1):   # rafter ends peeking out under the roof
        for i in range(11):
            u = -2.0 + i * 0.4
            box(wood, (u, 3.67, s * 2.38), (0.08, 0.08, 0.16))
            box(wood, (s * 2.38, 3.67, u), (0.16, 0.08, 0.08))
    box(wood, (0, 3.1, 0), (3.4, 0.2, 0.2))    # the beam the bell hangs from
    wood.done(bevel=0.015, seg=1)
    lac.done(bevel=0.01, seg=1)
    stone.done()
    tile = Part('bell_roof', 'tile', rt)
    hip_roof(tile, 3.7, 1.35, 2.95, 2.95, 0.5, 0.5, N=24, lift=0.35, thick=0.16, power=1.6, tiles=9, tile_amp=0.035)
    tile.done(weighted=False)
    ridge = Part('bell_ridge', 'ridge', rt)
    box(ridge, (0, 5.1, 0), (1.15, 0.18, 1.15))
    for sx in (-1, 1):
        for sz in (-1, 1):   # hip ridges from the top down to the turned-up corners
            pts = [(sx * (0.5 + (2.95 - 0.5) * t), 3.7 + 1.35 * (1 - t) ** 1.6 + 0.35 * t ** 2 + 0.05, sz * (0.5 + (2.95 - 0.5) * t)) for t in (0, 0.25, 0.5, 0.75, 1.0)]
            tube_path(ridge, pts, 0.07, seg=8)
            sphere(ridge, pts[-1], 0.12, seg=10, rings=6)
    lathe(ridge, [(0.2, 0), (0.22, 0.1), (0.12, 0.25), (0.15, 0.4), (0.03, 0.62)], (0, 5.18, 0), (0, 6.18, 0), seg=12)
    ridge.done()
    # the bell: its rim and body keep round the two disc hitboxes (r 0.56 up to 1.9 m, r 0.42 to 2.75 m)
    br = Part('bell_bronze', 'bronze', rt)
    prof = [(0.06, 1.38), (0.4, 1.3), (0.5, 0.4), (0.54, 0.06), (0.62, 0.0), (0.645, 0.06), (0.62, 0.2), (0.59, 0.45), (0.575, 0.62),
            (0.5, 0.7), (0.48, 0.9), (0.465, 1.2), (0.45, 1.4), (0.38, 1.52), (0.2, 1.58), (0.03, 1.6)]
    lathe(br, prof, (0, 1.3, 0), (0, 3.3, 0), seg=32)
    for y, R in ((1.95, 0.49), (2.2, 0.48), (2.55, 0.47)):
        torus(br, (0, y, 0), R, 0.025, axis=(0, 1, 0), seg=32, rseg=6)
    for q in range(4):   # four panels of bosses
        for row in range(3):
            for col in range(3):
                a = q * math.pi / 2 + math.pi / 4 + (col - 1) * 0.22
                y = 2.3 + row * 0.13
                r = 0.47 - row * 0.01
                sphere(br, (math.cos(a) * r, y, math.sin(a) * r), 0.03, seg=8, rings=5)
    for d in (-1, 1):   # striking pad and the hanger
        cyl(br, (0, 2.05, 0), (d * 0.6, 2.05, 0), 0.07, 0.07, seg=12)
    torus(br, (0, 2.97, 0), 0.14, 0.04, axis=(1, 0, 0), seg=16, rseg=6)
    br.done()
    rope = Part('bell_rope', 'rope', rt)
    for dx in (0.9, 1.9):
        cyl(rope, (dx, 1.91, 0), (dx, 3.05, 0), 0.02, 0.02, seg=6)
    rope.done(weighted=False)
    log = Part('bell_log', 'log', rt)
    cyl(log, (0.6, 1.88, 0), (2.2, 1.88, 0), 0.13, 0.13, seg=14)
    torus(log, (0.9, 1.88, 0), 0.135, 0.02, axis=(1, 0, 0), seg=14, rseg=4)
    torus(log, (1.9, 1.88, 0), 0.135, 0.02, axis=(1, 0, 0), seg=14, rseg=4)
    log.done()


bell_pavilion()


# ------------------------------------------------------------------ pagoda
def pagoda():
    rt = new_root('shrine_pagoda')
    pl = Part('pag_plaster', 'plaster', rt)
    lac = Part('pag_lacquer', 'lacquer', rt)
    wood = Part('pag_wood', 'wood', rt)
    tile = Part('pag_tile', 'tile', rt)
    ridge = Part('pag_ridge', 'ridge', rt)
    stone = Part('pag_stone', 'stone', rt)
    gold = Part('pag_gold', 'gold', rt)
    box(stone, (0, 0.15, 0), (5.2, 0.3, 5.2))
    for s in (-1, 1):   # steps
        box(stone, (0, 0.08, s * 2.85), (1.6, 0.16, 0.5))
    tiers = [[2.2, 0, 3.0, 3.3], [1.7, 3.5, 5.6, 2.7], [1.2, 6.0, 7.8, 2.1]]
    for k, (hw, y0, y1, ew) in enumerate(tiers):
        yb = y0 + (0.3 if k == 0 else 0)
        box(pl, (0, (yb + y1) / 2, 0), (2 * hw, y1 - yb, 2 * hw))
        for sx in (-1, 1):
            for sz in (-1, 1):
                box(lac, (sx * hw, (y0 + y1) / 2, sz * hw), (0.28, y1 - y0, 0.28))
        for a in range(4):   # each face: two mid posts, a head and a sill beam, a lattice window / door
            m = Matrix.Rotation(a * math.pi / 2, 4, 'Y')
            R = (0, a * math.pi / 2, 0)
            for u in (-hw / 3, hw / 3):
                box(lac, tuple(m @ Vector((u, (yb + y1) / 2, -hw - 0.03))), (0.16, y1 - yb, 0.06), R)
            box(lac, tuple(m @ Vector((0, y1 - 0.2, -hw - 0.04))), (2 * hw, 0.18, 0.08), R)
            box(lac, tuple(m @ Vector((0, yb + 0.15, -hw - 0.04))), (2 * hw, 0.14, 0.08), R)
            if k == 0 and a in (0, 2):   # doors with studs
                box(wood, tuple(m @ Vector((0, yb + 1.05, -hw - 0.02))), (hw * 0.62, 1.8, 0.04), R)
                for i in range(3):
                    for j in range(4):
                        sphere(gold, tuple(m @ Vector(((i - 1) * 0.3, yb + 0.5 + j * 0.4, -hw - 0.05))), 0.03, seg=6, rings=4)
            else:   # lattice windows on the outer panels
                for u in (-hw * 2 / 3, hw * 2 / 3):
                    w, h = hw * 0.45, (y1 - yb) * 0.45
                    cy = (yb + y1) / 2 + 0.1
                    box(wood, tuple(m @ Vector((u, cy, -hw - 0.015))), (w, h, 0.03), R)
                    for i in range(4):
                        box(lac, tuple(m @ Vector((u - w / 2 + w * (i + 0.5) / 4, cy, -hw - 0.035))), (0.03, h, 0.02), R)
                    for j in range(3):
                        box(lac, tuple(m @ Vector((u, cy - h / 2 + h * (j + 0.5) / 3, -hw - 0.035))), (w, 0.03, 0.02), R)
        # bracket sets under the eaves, the eave plate (hitbox +-ew, y1 .. y1 + 0.25) and the roof
        for a in range(4):
            m = Matrix.Rotation(a * math.pi / 2, 4, 'Y')
            R = (0, a * math.pi / 2, 0)
            n = 5
            for i in range(n):
                u = -hw + 2 * hw * i / (n - 1)
                for lvl in range(3):
                    box(wood, tuple(m @ Vector((u, y1 - 0.12 + lvl * 0.1, -hw - 0.1 - lvl * 0.18 * (ew - hw) / 1.1))), (0.22 + lvl * 0.08, 0.08, 0.2 + lvl * 0.3), R)
        box(wood, (0, y1 + 0.1, 0), (2 * ew, 0.2, 2 * ew))
        for a in range(4):   # rafter ends under the eave
            m = Matrix.Rotation(a * math.pi / 2, 4, 'Y')
            for i in range(int(ew * 4)):
                u = -ew + 0.25 + i * 0.5
                box(wood, tuple(m @ Vector((u, y1 + 0.16, -ew - 0.08))), (0.1, 0.1, 0.2), (0, a * math.pi / 2, 0))
        hip_roof(tile, y1 + 0.2, 0.7, ew + 0.45, ew + 0.45, hw * 0.75, hw * 0.75, N=28, lift=0.45, thick=0.16, power=1.5, tiles=int(ew * 4), tile_amp=0.03)
        for sx in (-1, 1):
            for sz in (-1, 1):
                E, Rr = ew + 0.45, hw * 0.75
                pts = [(sx * (Rr + (E - Rr) * t), y1 + 0.2 + 0.7 * (1 - t) ** 1.5 + 0.45 * t ** 2 + 0.05, sz * (Rr + (E - Rr) * t)) for t in (0, 0.33, 0.66, 1.0)]
                tube_path(ridge, pts, 0.06, seg=8)
                sphere(gold, (sx * (E + 0.04), y1 + 0.2 + 0.47, sz * (E + 0.04)), 0.07, seg=8, rings=6)
                cyl(gold, (sx * E, y1 + 0.66, sz * E), (sx * E, y1 + 0.3, sz * E), 0.012, 0.012, seg=5)   # wind bells
                lathe(gold, [(0.05, 0), (0.06, 0.06), (0.03, 0.12)], (sx * E, y1 + 0.18, sz * E), (sx * E, y1 + 0.3, sz * E), seg=8)
    # the spire: base, nine rings, water flame and jewel
    top = 7.8 + 0.9
    ngon_lathe(gold, [(0.5, top - 0.05), (0.5, top + 0.15), (0.35, top + 0.25), (0.35, top + 0.4)], n=8)
    lathe(gold, [(0.3, 0), (0.32, 0.15), (0.2, 0.3), (0.1, 0.4)], (0, top + 0.4, 0), (0, top + 1.4, 0), seg=16)
    cyl(gold, (0, top + 0.6, 0), (0, top + 3.6, 0), 0.07, 0.05, seg=10)
    for i in range(9):
        torus(gold, (0, top + 0.95 + i * 0.25, 0), 0.24 - i * 0.012, 0.035, axis=(0, 1, 0), seg=20, rseg=6)
    for i in range(4):   # the flame (suien), four openwork leaves
        a = i * math.pi / 2
        pts = [(0, top + 3.25, 0), (math.cos(a) * 0.22, top + 3.4, math.sin(a) * 0.22), (math.cos(a) * 0.18, top + 3.65, math.sin(a) * 0.18), (0, top + 3.75, 0)]
        tube_path(gold, pts, 0.025, seg=6)
    sphere(gold, (0, top + 3.9, 0), 0.1, seg=12, rings=8, scale=(1, 1.25, 1))
    for pt, bev in ((pl, 0), (lac, 0.01), (wood, 0.012), (tile, 0), (ridge, 0), (stone, 0.02), (gold, 0)):
        pt.done(bevel=bev, seg=1) if bev else pt.done(weighted=pt is not tile)


pagoda()


# ------------------------------------------------------------------ torii (origin at the gate's middle)
def torii():
    rt = new_root('shrine_torii')
    lac = Part('torii_lacquer', 'lacquer', rt)
    blk = Part('torii_black', 'black', rt)
    gold = Part('torii_gold', 'gold', rt)
    for s in (-1, 1):
        x = s * 2.7
        cyl(lac, (x, 0.55, 0), (x, 4.25, 0), 0.25, 0.215, seg=20)    # posts lean very slightly in at the top
        ngon_lathe(blk, [(0.36, 0), (0.36, 0.08), (0.3, 0.6), (0.26, 0.64)], n=16, at=(x, 0, 0))     # black root caps
        cyl(blk, (x, 3.2, 0), (x, 3.32, 0), 0.24, 0.24, seg=20)
        for d in (-1, 1):   # wedges where the tie beam goes through
            box(lac, (x + d * 0.28, 3.55, 0), (0.12, 0.3, 0.22))
    # tie beam (nuki): hitbox +-3.4 x 3.4 .. 3.7, z +-0.15
    box(lac, (0, 3.55, 0), (6.8, 0.3, 0.3))
    # the curved top beams: red shimaki under black kasagi (hitbox +-4.0, 4.2 .. 4.65, z +-0.25)
    def beam(p, half, y0, y1, hz, curl, n=24):
        sections = []
        for i in range(n + 1):
            x = -half + 2 * half * i / n
            up = curl * (abs(x) / half) ** 4
            sections.append((x, [(-hz, y0 + up), (hz, y0 + up), (hz, y1 + up), (-hz, y1 + up)]))
        mk.loft(p, [(x, [(z, y) for z, y in pts]) for x, pts in sections], axis='x')
    beam(lac, 4.0, 4.2, 4.36, 0.23, 0.14)
    beam(blk, 4.3, 4.34, 4.68, 0.26, 0.24)
    # plaque between the beams
    box(blk, (0, 3.95, 0), (0.95, 0.55, 0.16))
    box(gold, (0, 3.95, -0.08), (0.7, 0.36, 0.02))
    box(gold, (0, 3.95, 0.08), (0.7, 0.36, 0.02))
    for pt in (lac, blk, gold):
        pt.done(bevel=0.012, seg=1)


torii()

mk.finish_and_export(OUT, ROOTS)
if PREV:
    mk.render_preview(PREV, ROOTS, [(30, 15)])
print('exported', OUT)

# Storm drain (Drain.js): the pumps in the pump rooms.
# Run: blender -b --factory-startup --python tools/blender/drain.py -- <out.glb>
# Local model: origin on the floor at the pump's axis, outlet toward -x (Drain.js turns the mirrored
# one round). r 0.72, h 1.35 as Drain.js; visible surfaces keep to its hitboxes.
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import bmesh
from mathutils import Vector
import mk
from mk import Part, box, cyl, lathe, torus, sphere, tube_path

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(__file__), '../../assets/models/drain.glb')
mk.reset()
ROOTS = []


def pump(R=0.72, H=1.35):
    rt = mk.root('drain_pump')
    ROOTS.append(rt)
    body = Part('pp_body', 'body', rt)
    dark = Part('pp_dark', 'dark', rt)
    steel = Part('pp_steel', 'steel', rt)
    yel = Part('pp_yellow', 'yellow', rt)
    hb = H * 0.75
    # volute body on a foot ring, with ribs and a flange round the top
    lathe(body, [(0.001, 0.0), (R * 1.08, 0.0), (R * 1.08, 0.06), (R * 1.02, 0.1), (R, 0.2), (R, hb - 0.08), (R * 0.97, hb - 0.02), (0.001, hb - 0.02)], (0, 0, 0), (0, 1, 0), seg=32)
    for k in range(8):
        a = 2 * math.pi * k / 8 + 0.2
        box(body, (math.cos(a) * R, hb * 0.5, math.sin(a) * R), (0.06, hb - 0.3, 0.06), rot=(0, -a, 0))
    cyl(steel, (0, hb - 0.04, 0), (0, hb + 0.04, 0), R * 1.12, seg=32)
    for k in range(12):
        a = 2 * math.pi * k / 12
        cyl(dark, (math.cos(a) * R * 1.05, hb + 0.04, math.sin(a) * R * 1.05), (math.cos(a) * R * 1.05, hb + 0.08, math.sin(a) * R * 1.05), 0.025, seg=6)
    # motor: finned drum, end cap, junction box, lifting eye
    mr = R * 0.55
    cyl(dark, (0, hb + 0.04, 0), (0, H - 0.03, 0), mr * 0.94, seg=24)
    for k in range(16):
        a = 2 * math.pi * k / 16
        box(dark, (math.cos(a) * mr * 0.95, hb + 0.22, math.sin(a) * mr * 0.95), (0.08, 0.3, 0.02), rot=(0, -a, 0))
    cyl(steel, (0, H - 0.05, 0), (0, H, 0), mr, seg=24)
    box(yel, (mr * 0.9, hb + 0.25, 0), (0.12, 0.16, 0.2))
    torus(steel, (0, H + 0.04, 0), 0.06, 0.015, axis=(1, 0, 0), seg=12, rseg=4)
    # outlet pipe toward -x with flanges and a valve wheel; inlet stub at the back
    cyl(body, (-R * 0.8, 0.6, 0), (-2.0, 0.6, 0), 0.2, seg=16)
    for x in (-R - 0.02, -1.4, -1.98):
        cyl(steel, (x - 0.03, 0.6, 0), (x + 0.03, 0.6, 0), 0.26, seg=16)
    cyl(dark, (-1.15, 0.6, 0), (-1.15, 0.84, 0), 0.03, seg=6)
    torus(yel, (-1.15, 0.86, 0), 0.13, 0.018, axis=(0, 1, 0), seg=14, rseg=4)
    for k in range(3):
        a = 2 * math.pi * k / 3
        cyl(yel, (-1.15, 0.86, 0), (-1.15 + math.cos(a) * 0.13, 0.86, math.sin(a) * 0.13), 0.012, seg=4)
    # hazard stripes round the foot
    for k in range(10):
        a = 2 * math.pi * k / 10
        box(yel, (math.cos(a) * R * 1.085, 0.03, math.sin(a) * R * 1.085), (0.04, 0.05, 0.16), rot=(0, -a, 0))
    for p in (body, dark, steel, yel):
        p.done(smooth=40)


pump()
mk.finish_and_export(OUT, ROOTS)
print('exported', OUT)

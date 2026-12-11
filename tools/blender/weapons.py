# Paint markers (and the sci-fi kits) for the first-person view and the characters.
# Run: blender -b --factory-startup --python tools/blender/weapons.py -- <out.glb> [preview.png]
# Frame (game): muzzle toward -Z, +Y up, origin at the grip. The sights stay in the game code
# (lens, reticle, iron posts) at exactly the coordinates GunModels.js uses; these meshes are only the
# bodies around them, so the optical axes below must not move:
#   spring: ACOG axis y 0.105, eyepiece lens at z 0.046
#   pump:   iron sight line y 0.098, rear notch z 0.08, front post z -0.5
#   auto:   holo window axis y 0.112, 0.04 x 0.03, z -0.07 .. -0.02
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mk
from mk import Part, box, cyl, lathe, prism, torus, sphere, tube_path, cut

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(__file__), '../../assets/models/weapons.glb')
PREV = argv[1] if len(argv) > 1 else None

mk.reset()


def cutter_box(c, s, rot=(0, 0, 0)):
    p = Part('cut', 'poly')
    box(p, c, s, rot)
    return p.done(weighted=False)


def cutter_prism(pts, x0, x1, axis='x'):
    p = Part('cut', 'poly')
    prism(p, pts, x0, x1, axis)
    return p.done(weighted=False)


def cutter_cyl(a, b, r, seg=16):
    p = Part('cut', 'poly')
    cyl(p, a, b, r, seg=seg)
    return p.done(weighted=False)


# ---------------------------------------------------------------- shared lower parts
def grip(R, name, x=0.0155, role='grip'):
    """Pistol grip with finger grooves and a beavertail, raked back."""
    pts = [(-0.004, -0.002)]
    # front edge with three finger bumps, top to bottom
    for i in range(1, 25):
        t = i / 24
        y = -0.002 - t * 0.098
        z = -0.004 + t * 0.026 + (0.0035 * math.sin(t * math.pi * 3) ** 2 if t > 0.12 else 0)
        pts.append((z, y))
    pts += [(0.026, -0.104), (0.062, -0.106), (0.068, -0.1), (0.054, -0.04), (0.05, -0.016), (0.058, -0.004), (0.06, 0.002)]
    p = Part(name, role, R)
    prism(p, pts, -x, x)
    return p.done(bevel=0.0045, seg=3, angle=30)


def trigger(R, name, z0=-0.062, z1=0.0, y0=-0.003, role='metal'):
    p = Part(name + '_guard', role, R)
    tube_path(p, [(0, y0, z0), (0, y0 - 0.03, z0 + 0.002), (0, y0 - 0.036, z0 + 0.012), (0, y0 - 0.036, z1 - 0.012), (0, y0 - 0.03, z1)], 0.0032, seg=8)
    p.done(bevel=0.0)
    t = Part(name + '_trigger', role, R)
    pts = []
    for i in range(9):
        a = i / 8
        pts.append((z0 + 0.03 - 0.006 * math.sin(a * math.pi) + a * 0.004, y0 - a * 0.026))
    back = [(z + 0.0045, y) for z, y in reversed(pts)]
    prism(t, pts + back, -0.0028, 0.0028)
    t.done(bevel=0.0012, seg=2)


def rail(R, name, z0, z1, y0, w=0.0105, role='metal'):
    p = Part(name, role, R)
    prism(p, [(-w, y0), (w, y0), (w, y0 + 0.004), (w - 0.002, y0 + 0.0055), (-w + 0.002, y0 + 0.0055)], z0, z1, axis='z')
    n = int((z1 - z0) / 0.01)
    for i in range(n):
        z = z0 + 0.005 + i * 0.01
        box(p, (0, y0 + 0.0075, z), (2 * w, 0.004, 0.0052))
    return p.done(bevel=0.0007, seg=1)


def pins(R, name, pts, r=0.0028, x=0.0235, role='metal'):
    p = Part(name, role, R)
    for z, y in pts:
        cyl(p, (-x - 0.001, y, z), (x + 0.001, y, z), r, seg=12)
    return p.done(bevel=0.0005, seg=1)


def mag(R, name, c, s, rot=(0, 0, 0), role='poly', ribs=4):
    """Box magazine: body with side ribs and a wider base plate."""
    p = Part(name, role, R)
    box(p, c, s, rot)
    p.done(bevel=0.003, seg=2)
    b = Part(name + '_base', 'metal', R)
    import mathutils
    rm = mathutils.Euler(rot, 'XYZ').to_matrix()
    down = rm @ mathutils.Vector((0, -s[1] / 2 - 0.004, 0))
    box(b, (c[0] + down.x, c[1] + down.y, c[2] + down.z), (s[0] + 0.006, 0.008, s[2] + 0.008), rot)
    b.done(bevel=0.002, seg=2)
    r = Part(name + '_ribs', role, R)
    for i in range(ribs):
        off = rm @ mathutils.Vector((0, s[1] * (0.3 - i * 0.18), 0))
        for sx in (-1, 1):
            box(r, (c[0] + sx * (s[0] / 2 + 0.0008) + off.x, c[1] + off.y, c[2] + off.z), (0.002, 0.005, s[2] * 0.7), rot)
    r.done(bevel=0.0007, seg=1)


# ---------------------------------------------------------------- SPRING: precision marker + ACOG
def build_spring():
    R = mk.root('gun_spring')
    grip(R, 'spring_grip')
    trigger(R, 'spring')
    # upper receiver: chamfered top, ejection port
    up = Part('spring_upper', 'accent', R)
    prism(up, [(-0.025, 0.028), (0.025, 0.028), (0.025, 0.054), (0.017, 0.0625), (-0.017, 0.0625), (-0.025, 0.054)], -0.29, 0.125, axis='z')
    ob = up.done(bevel=0.0018, seg=2)
    cut(ob, cutter_box((0.026, 0.044, -0.035), (0.008, 0.014, 0.07)), cutter_box((-0.026, 0.044, -0.2), (0.006, 0.01, 0.1)))
    # lower receiver with magwell
    lo = Part('spring_lower', 'accent', R)
    prism(lo, [(-0.27, 0.03), (0.12, 0.03), (0.12, 0.004), (0.05, -0.002), (-0.052, -0.002), (-0.058, -0.02), (-0.104, -0.02), (-0.11, -0.002), (-0.255, -0.002), (-0.27, 0.012)], -0.0225, 0.0225)
    lo.done(bevel=0.0018, seg=2)
    pins(R, 'spring_pins', [(-0.02, 0.012), (0.08, 0.012), (-0.2, 0.016)], x=0.0225)
    # bolt + handle on the right, dust cover
    b = Part('spring_bolt', 'metal', R)
    box(b, (0.0255, 0.044, -0.035), (0.002, 0.012, 0.064))
    cyl(b, (0.024, 0.05, 0.05), (0.04, 0.05, 0.05), 0.0045, seg=14)
    sphere(b, (0.044, 0.05, 0.05), 0.0075, seg=16, rings=10)
    b.done(bevel=0.0006, seg=1)
    rail(R, 'spring_rail', -0.17, 0.06, 0.0625)
    # free-float handguard: octagon with slots
    hg = Part('spring_handguard', 'poly', R)
    lathe(hg, [(0.0185, 0), (0.0245, 0), (0.0245, 0.2), (0.0185, 0.2)], (0, 0.045, -0.288), (0, 0.045, -0.5), seg=8, closed=True)
    ob = hg.done(bevel=0.0012, seg=1, angle=20)
    cs = []
    for i in range(4):
        z = -0.31 - i * 0.045
        cs.append(cutter_box((0, 0.045, z - 0.012), (0.07, 0.007, 0.03)))
        cs.append(cutter_box((0, 0.018, z - 0.012), (0.012, 0.03, 0.03)))
    cut(ob, *cs)
    # barrel: hollow, with rings near the muzzle; muzzle brake with ports
    br = Part('spring_barrel', 'metal', R)
    prof = [(0.0088, 0), (0.0136, 0)]
    t = 0.36
    for i in range(6):
        prof += [(0.0136, t), (0.0125, t + 0.002), (0.0125, t + 0.006), (0.0136, t + 0.008)]
        t += 0.014
    prof += [(0.0136, 0.5), (0.0088, 0.5)]
    lathe(br, prof, (0, 0.045, -0.3), (0, 0.045, -0.8), seg=24, closed=True)
    br.done(bevel=0.0, smooth=50)
    mb = Part('spring_brake', 'metal', R)
    lathe(mb, [(0.0092, 0), (0.0165, 0), (0.0172, 0.003), (0.0172, 0.04), (0.0158, 0.045), (0.0092, 0.045)], (0, 0.045, -0.79), (0, 0.045, -0.835), seg=24, closed=True)
    ob = mb.done(bevel=0.0, smooth=50)
    cut(ob, *[cutter_box((0, 0.045, -0.802 - i * 0.012), (0.05, 0.0075, 0.006)) for i in range(3)])
    # skeleton stock with thumbhole, cheek riser knob, rubber butt pad
    st = Part('spring_stock', 'accent', R)
    prism(st, [(0.118, 0.06), (0.16, 0.066), (0.31, 0.068), (0.332, 0.066), (0.332, -0.058), (0.31, -0.062), (0.26, -0.05), (0.18, -0.028), (0.135, -0.006), (0.118, 0.004)], -0.02, 0.02)
    ob = st.done(bevel=0.003, seg=2)
    cut(ob, cutter_prism([(0.165, 0.04), (0.27, 0.048), (0.294, 0.034), (0.294, -0.034), (0.268, -0.036), (0.19, -0.012), (0.165, 0.008)], -0.05, 0.05))
    k = Part('spring_knob', 'metal', R)
    cyl(k, (0.02, 0.055, 0.2), (0.032, 0.055, 0.2), 0.008, seg=18)
    cyl(k, (0.032, 0.055, 0.2), (0.036, 0.055, 0.2), 0.0065, seg=18)
    k.done(bevel=0.0008, seg=1)
    pad = Part('spring_pad', 'grip', R)
    prism(pad, [(0.332, 0.07), (0.35, 0.068), (0.352, 0.0), (0.35, -0.062), (0.332, -0.064)], -0.023, 0.023)
    pad.done(bevel=0.004, seg=3)
    mag(R, 'spring_mag', (0, -0.062, -0.081), (0.028, 0.09, 0.042), rot=(0.12, 0, 0))
    # ACOG-style 4x: hollow eyepiece around the lens (lens at z 0.046), body, objective bell
    ax = 0.105
    sc = Part('spring_scope', 'scope', R)
    prof = [(0.0198, 0), (0.0234, 0), (0.024, 0.004), (0.024, 0.016), (0.0222, 0.022), (0.0215, 0.03), (0.0215, 0.155), (0.0232, 0.161), (0.0262, 0.172),
            (0.0262, 0.19), (0.0245, 0.194), (0.0212, 0.194), (0.0212, 0.186), (0.0198, 0.18)]
    lathe(sc, prof, (0, ax, 0.05), (0, ax, -0.15), seg=32, closed=True)
    # angular upper housing and the fibre on top
    prism(sc, [(-0.0125, ax + 0.012), (0.0125, ax + 0.012), (0.0125, ax + 0.022), (0.008, ax + 0.028), (-0.008, ax + 0.028), (-0.0125, ax + 0.022)], -0.112, 0.004, axis='z')
    # turrets: elevation on top, windage on the right
    cyl(sc, (0, ax + 0.026, -0.045), (0, ax + 0.036, -0.045), 0.0085, seg=20)
    cyl(sc, (0.02, ax, -0.045), (0.031, ax, -0.045), 0.0085, seg=20)
    # mount
    prism(sc, [(-0.014, 0.0725), (0.014, 0.0725), (0.014, 0.082), (0.009, 0.088), (-0.009, 0.088), (-0.014, 0.082)], -0.095, 0.005, axis='z')
    sc.done(bevel=0.0012, seg=2, angle=30)
    fib = Part('spring_fibre', 'fibre', R)
    cyl(fib, (0, ax + 0.0295, -0.104), (0, ax + 0.0295, -0.004), 0.0028, seg=10)
    fib.done(bevel=0.0)
    kn = Part('spring_mountknob', 'metal', R)
    cyl(kn, (-0.014, 0.079, -0.045), (-0.026, 0.079, -0.045), 0.0065, seg=16)
    kn.done(bevel=0.0007, seg=1)
    gl = Part('spring_objective', 'glass', R)
    cyl(gl, (0, ax, -0.135), (0, ax, -0.1352), 0.0212, seg=32)
    gl.done(bevel=0.0)
    ring = Part('spring_eyering', 'metal', R)
    torus(ring, (0, ax, 0.0455), 0.0222, 0.0018, axis=(0, 0, 1), seg=40, rseg=8)
    ring.done(bevel=0.0)
    return R


# ---------------------------------------------------------------- PUMP: classic pump marker + irons
def build_pump():
    R = mk.root('gun_pump')
    grip(R, 'pump_grip')
    trigger(R, 'pump')
    # receiver: rounded top, side plates with screws
    rc = Part('pump_receiver', 'accent', R)
    pts = [(-0.024, -0.004), (0.024, -0.004)]
    for i in range(11):
        a = i / 10 * math.pi
        pts.append((0.024 * math.cos(a), 0.045 + 0.02 * math.sin(a)))
    prism(rc, pts, -0.19, 0.11, axis='z')
    ob = rc.done(bevel=0.002, seg=2)
    cut(ob, cutter_box((0.026, 0.035, -0.05), (0.008, 0.016, 0.07)))
    sp = Part('pump_plates', 'metal', R)
    for sx in (-1, 1):
        prism(sp, [(-0.17, 0.004), (0.09, 0.004), (0.09, 0.032), (0.05, 0.04), (-0.17, 0.04)], sx * 0.024, sx * 0.0255)
    for z, y in [(-0.15, 0.012), (-0.15, 0.032), (0.06, 0.012), (0.06, 0.03), (-0.04, 0.01)]:
        cyl(sp, (-0.027, y, z), (0.027, y, z), 0.0028, seg=12)
    sp.done(bevel=0.0006, seg=1)
    # barrel (hollow) with a crowned muzzle; pump tube under it; ribbed wooden forend
    br = Part('pump_barrel', 'metal', R)
    lathe(br, [(0.0092, 0), (0.0148, 0), (0.0148, 0.36), (0.0158, 0.362), (0.0158, 0.378), (0.0145, 0.382), (0.0092, 0.382)], (0, 0.05, -0.18), (0, 0.05, -0.562), seg=28, closed=True)
    br.done(bevel=0.0, smooth=50)
    tb = Part('pump_tube', 'metal', R)
    cyl(tb, (0, 0.014, -0.19), (0, 0.014, -0.5), 0.0085, seg=18)
    box(tb, (0, 0.032, -0.49), (0.01, 0.026, 0.014))
    tb.done(bevel=0.0008, seg=1)
    fe = Part('pump_forend', 'wood', R)
    prof = [(0.0, 0), (0.0175, 0), (0.0205, 0.006)]
    for i in range(8):
        t = 0.012 + i * 0.015
        prof += [(0.0212, t), (0.0198, t + 0.005), (0.0212, t + 0.01)]
    prof += [(0.0205, 0.14), (0.0175, 0.146), (0.0, 0.146)]
    lathe(fe, prof, (0, 0.009, -0.225), (0, 0.009, -0.371), seg=28)
    fe.done(bevel=0.0, smooth=45)
    # classic wooden stock: wrist, comb, butt plate
    st = Part('pump_stock', 'wood', R)
    prism(st, [(0.105, 0.05), (0.14, 0.036), (0.3, 0.03), (0.305, 0.026), (0.305, -0.06), (0.28, -0.062), (0.17, -0.03), (0.13, -0.012), (0.105, 0.002)], -0.019, 0.019)
    st.done(bevel=0.005, seg=3)
    bp = Part('pump_buttplate', 'grip', R)
    prism(bp, [(0.305, 0.03), (0.316, 0.029), (0.317, -0.016), (0.316, -0.06), (0.305, -0.062)], -0.02, 0.02)
    bp.done(bevel=0.003, seg=2)
    # rear sight riser on the receiver (the notch itself is in the game code at y 0.081 .. 0.102)
    rs = Part('pump_rearmount', 'metal', R)
    box(rs, (0, 0.0705, 0.08), (0.02, 0.012, 0.018))
    rs.done(bevel=0.0012, seg=1)
    mag(R, 'pump_mag', (0, -0.056, -0.041), (0.028, 0.08, 0.038), rot=(0.08, 0, 0), ribs=3)
    return R


# ---------------------------------------------------------------- AUTO: carbine marker + holo
def build_auto():
    R = mk.root('gun_auto')
    grip(R, 'auto_grip')
    trigger(R, 'auto', z0=-0.064)
    up = Part('auto_upper', 'accent', R)
    prism(up, [(-0.025, 0.028), (0.025, 0.028), (0.025, 0.054), (0.018, 0.062), (-0.018, 0.062), (-0.025, 0.054)], -0.212, 0.112, axis='z')
    ob = up.done(bevel=0.0018, seg=2)
    cut(ob, cutter_box((0.026, 0.043, -0.03), (0.008, 0.013, 0.06)))
    lo = Part('auto_lower', 'accent', R)
    prism(lo, [(-0.2, 0.03), (0.11, 0.03), (0.11, 0.004), (0.045, -0.002), (-0.03, -0.002), (-0.036, -0.022), (-0.088, -0.022), (-0.094, -0.002), (-0.19, -0.002), (-0.2, 0.012)], -0.0225, 0.0225)
    lo.done(bevel=0.0018, seg=2)
    pins(R, 'auto_pins', [(-0.012, 0.012), (0.07, 0.012)], x=0.0225)
    cb = Part('auto_charging', 'metal', R)
    box(cb, (0, 0.06, 0.113), (0.03, 0.008, 0.008))
    box(cb, (0.0255, 0.043, -0.03), (0.002, 0.011, 0.058))
    cb.done(bevel=0.0008, seg=1)
    rail(R, 'auto_rail', -0.175, 0.055, 0.062)
    # ribbed polymer handguard around the barrel with a vertical foregrip
    hg = Part('auto_handguard', 'poly', R)
    prof = [(0.0172, 0), (0.0235, 0)]
    for i in range(9):
        t = 0.012 + i * 0.019
        prof += [(0.0235, t), (0.0212, t + 0.004), (0.0212, t + 0.011), (0.0235, t + 0.015)]
    prof += [(0.0235, 0.19), (0.0172, 0.19)]
    lathe(hg, prof, (0, 0.045, -0.21), (0, 0.045, -0.4), seg=10, closed=True)
    hg.done(bevel=0.0, smooth=30)
    fg = Part('auto_foregrip', 'poly', R)
    lathe(fg, [(0.0, 0), (0.0115, 0), (0.013, 0.006), (0.0125, 0.03), (0.0135, 0.05), (0.016, 0.056), (0.0, 0.058)], (0, 0.024, -0.3), (0, -0.034, -0.302), seg=20)
    fg.done(bevel=0.0, smooth=40)
    br = Part('auto_barrel', 'metal', R)
    lathe(br, [(0.0092, 0), (0.0142, 0), (0.0142, 0.09), (0.0152, 0.094), (0.0152, 0.112), (0.0132, 0.116), (0.0132, 0.12), (0.0152, 0.124), (0.0152, 0.128), (0.0142, 0.13), (0.0092, 0.13)],
          (0, 0.05, -0.38), (0, 0.05, -0.51), seg=26, closed=True)
    br.done(bevel=0.0, smooth=50)
    # collapsible stock on a buffer tube
    bt = Part('auto_buffer', 'metal', R)
    cyl(bt, (0, 0.036, 0.11), (0, 0.036, 0.26), 0.0115, seg=20)
    bt.done(bevel=0.0006, seg=1)
    st = Part('auto_stock', 'poly', R)
    prism(st, [(0.175, 0.052), (0.272, 0.056), (0.278, 0.05), (0.278, -0.045), (0.262, -0.048), (0.215, -0.02), (0.18, 0.016)], -0.018, 0.018)
    ob = st.done(bevel=0.003, seg=2)
    cut(ob, cutter_prism([(0.2, 0.012), (0.245, 0.016), (0.255, -0.018), (0.248, -0.026)], -0.05, 0.05))
    pad = Part('auto_pad', 'grip', R)
    prism(pad, [(0.278, 0.057), (0.29, 0.055), (0.29, -0.046), (0.278, -0.049)], -0.02, 0.02)
    pad.done(bevel=0.003, seg=2)
    mag(R, 'auto_mag', (0, -0.08, -0.062), (0.028, 0.12, 0.044), rot=(0.12, 0, 0), ribs=5)
    # holo sight: base with buttons, hood around the window (window x +-0.02, y 0.097 .. 0.127)
    ho = Part('auto_holo', 'dark', R)
    prism(ho, [(-0.023, 0.068), (0.023, 0.068), (0.023, 0.09), (0.019, 0.0955), (-0.019, 0.0955), (-0.023, 0.09)], -0.096, -0.004, axis='z')
    prism(ho, [(-0.0265, 0.094), (0.0265, 0.094), (0.0265, 0.128), (0.021, 0.1365), (-0.021, 0.1365), (-0.0265, 0.128)], -0.078, -0.016, axis='z')
    ob = ho.done(bevel=0.0012, seg=2)
    cut(ob, cutter_box((0, 0.112, -0.047), (0.0405, 0.0305, 0.2)))
    bt = Part('auto_holobtn', 'metal', R)
    for i in range(3):
        box(bt, (0.0, 0.0965, 0.0 - 0.012 - i * 0.011), (0.012, 0.004, 0.007))
    cyl(bt, (0.023, 0.081, -0.05), (0.03, 0.081, -0.05), 0.006, seg=14)
    bt.done(bevel=0.0008, seg=1)
    return R


# ---------------------------------------------------------------- SCI-FI KITS (hangar / starship)
# Sights as in SciFiModels.js: blaster spring scope axis y 0.105, eye lens z 0.021, objective -0.12;
# blaster auto holo axis 0.085 window 0.036 x 0.026 at z -0.08; pulse holo axis 0.075 window
# 0.03 x 0.022 at z -0.07. Muzzle glows (tips) and the blade beam stay in the game code.
def holo_frame(R, name, ax, z0, w, h, role='dark', base_y=None):
    p = Part(name, role, R)
    ow, oh = w / 2 + 0.0045, h / 2 + 0.0045
    prism(p, [(-ow, ax - oh), (ow, ax - oh), (ow, ax + oh - 0.003), (ow - 0.003, ax + oh), (-ow + 0.003, ax + oh), (-ow, ax + oh - 0.003)], z0 - 0.004, z0 + 0.008, axis='z')
    ob = p.done(bevel=0.0008, seg=1)
    cut(ob, cutter_box((0, ax, z0), (w + 0.0005, h + 0.0005, 0.05)))
    m = Part(name + '_mount', role, R)
    by = base_y if base_y is not None else ax - oh - 0.012
    prism(m, [(-ow, by), (ow, by), (ow, ax - oh + 0.001), (-ow, ax - oh + 0.001)], z0 - 0.006, z0 + 0.032, axis='z')
    m.done(bevel=0.0012, seg=1)


def build_blaster_spring():
    R = mk.root('blaster_spring')
    grip(R, 'bls_grip', x=0.015)
    trigger(R, 'bls', z0=-0.06, role='steel')
    rc = Part('bls_receiver', 'dark', R)
    prism(rc, [(-0.025, -0.006), (0.025, -0.006), (0.027, 0.048), (0.019, 0.068), (-0.019, 0.068), (-0.027, 0.048)], -0.235, 0.075, axis='z')
    ob = rc.done(bevel=0.0016, seg=2)
    cut(ob, *[cutter_box((0, 0.05, -0.2 + i * 0.022), (0.07, 0.012, 0.009)) for i in range(5)])
    sr = Part('bls_rails', 'steel', R)
    for sx in (-1, 1):
        box(sr, (sx * 0.027, 0.022, -0.09), (0.004, 0.01, 0.2))
    box(sr, (0, 0.07, -0.05), (0.022, 0.004, 0.22))
    sr.done(bevel=0.0006, seg=1)
    # skeleton stock
    st = Part('bls_stock', 'steel', R)
    tube_path(st, [(0, 0.045, 0.07), (0, 0.045, 0.3)], 0.0065, seg=10)
    tube_path(st, [(0, -0.005, 0.07), (0, 0.005, 0.2), (0, -0.02, 0.3)], 0.0065, seg=10)
    st.done(bevel=0.0)
    bp = Part('bls_butt', 'dark', R)
    prism(bp, [(0.296, 0.062), (0.318, 0.058), (0.322, 0.0), (0.316, -0.045), (0.296, -0.042)], -0.02, 0.02)
    bp.done(bevel=0.003, seg=2)
    # perforated shroud, bare barrel with heat-sink rings, four-prong flash hider
    sh = Part('bls_shroud', 'dark', R)
    lathe(sh, [(0.0145, 0), (0.0205, 0), (0.0215, 0.006), (0.0215, 0.25), (0.0195, 0.26), (0.0145, 0.26)], (0, 0.035, -0.23), (0, 0.035, -0.49), seg=24, closed=True)
    ob = sh.done(bevel=0.0, smooth=50)
    cs = []
    for i in range(7):
        z = -0.26 - i * 0.03
        cs.append(cutter_cyl((-0.04, 0.035, z), (0.04, 0.035, z), 0.0055, seg=12))
        cs.append(cutter_cyl((0, -0.01, z - 0.015), (0, 0.08, z - 0.015), 0.0055, seg=12))
    cut(ob, *cs)
    br = Part('bls_barrel', 'steel', R)
    prof = [(0.0, 0), (0.0108, 0)]
    for i in range(5):
        t = 0.02 + i * 0.022
        prof += [(0.0108, t), (0.0155, t + 0.002), (0.0155, t + 0.008), (0.0108, t + 0.01)]
    prof += [(0.0108, 0.22), (0.0, 0.22)]
    lathe(br, prof, (0, 0.035, -0.47), (0, 0.035, -0.69), seg=20)
    br.done(bevel=0.0, smooth=50)
    fh = Part('bls_hider', 'dark', R)
    lathe(fh, [(0.0075, 0), (0.0165, 0), (0.0165, 0.016), (0.0075, 0.016)], (0, 0.035, -0.68), (0, 0.035, -0.696), seg=20, closed=True)
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4
        box(fh, (math.cos(a) * 0.0125, 0.035 + math.sin(a) * 0.0125, -0.718), (0.006, 0.006, 0.046), rot=(0, 0, a))
    fh.done(bevel=0.0008, seg=1)
    # power cell on the left with a glowing window
    pc = Part('bls_cell', 'accent', R)
    lathe(pc, [(0.0, 0), (0.0135, 0), (0.0165, 0.006), (0.0165, 0.154), (0.0135, 0.16), (0.0, 0.16)], (-0.037, 0.008, -0.04), (-0.037, 0.008, -0.2), seg=20)
    pc.done(bevel=0.0, smooth=40)
    cw = Part('bls_cellglow', 'cell', R)
    box(cw, (-0.0528, 0.008, -0.12), (0.004, 0.01, 0.1))
    cw.done(bevel=0.0)
    # sci-fi scope: hexagonal body around the lens (lens at z 0.021, radius 0.0195)
    ax = 0.105
    sc = Part('bls_scope', 'dark', R)
    lathe(sc, [(0.0199, 0), (0.0238, 0), (0.0238, 0.14), (0.0272, 0.15), (0.0272, 0.165), (0.0214, 0.165), (0.0199, 0.15)], (0, ax, 0.024), (0, ax, -0.141), seg=8, closed=True)
    prism(sc, [(-0.009, 0.072), (0.009, 0.072), (0.007, 0.088), (-0.007, 0.088)], -0.1, 0.0, axis='z')
    cyl(sc, (0.02, ax, -0.06), (0.03, ax, -0.06), 0.0075, seg=8)
    sc.done(bevel=0.0009, seg=1, angle=25)
    sg = Part('bls_scopeglow', 'cell', R)
    box(sg, (0, ax + 0.0215, -0.06), (0.004, 0.003, 0.08))
    sg.done(bevel=0.0)
    gl = Part('bls_objective', 'glass', R)
    cyl(gl, (0, ax, -0.126), (0, ax, -0.1262), 0.0214, seg=24)
    gl.done(bevel=0.0)
    return R


def build_blaster_pump():
    R = mk.root('blaster_pump')
    h = Part('blp_hilt', 'steel', R)
    prof = [(0.0, 0), (0.019, 0), (0.0215, 0.004), (0.0215, 0.016), (0.017, 0.022)]
    for i in range(7):
        t = 0.03 + i * 0.022
        prof += [(0.017, t), (0.0195, t + 0.003), (0.0195, t + 0.012), (0.017, t + 0.015)]
    prof += [(0.017, 0.2), (0.0195, 0.206), (0.024, 0.212), (0.0245, 0.255), (0.021, 0.262), (0.0, 0.262)]
    lathe(h, prof, (0, 0, 0.13), (0, 0, -0.132), seg=28)
    ob = h.done(bevel=0.0, smooth=40)
    cut(ob, *[cutter_box((0, 0, -0.112), (0.06, 0.006, 0.022), rot=(0, 0, i * math.pi / 3)) for i in range(3)])
    g = Part('blp_grips', 'grip', R)
    for i in range(7):
        t = 0.13 - (0.033 + i * 0.022)
        lathe(g, [(0.0168, 0), (0.0196, 0.001), (0.0196, 0.008), (0.0168, 0.009)], (0, 0, t), (0, 0, t - 0.009), seg=28, closed=True)
    g.done(bevel=0.0)
    ft = Part('blp_fittings', 'dark', R)
    box(ft, (0, 0.019, -0.05), (0.008, 0.008, 0.03))
    box(ft, (0, 0.022, -0.085), (0.012, 0.006, 0.04))
    prism(ft, [(0.02, 0.03), (0.02, 0.08), (0.03, 0.085), (0.03, 0.03)], -0.008, 0.008, axis='y')
    ft.done(bevel=0.001, seg=1)
    clip = Part('blp_clip', 'steel', R)
    box(clip, (0.021, 0, 0.06), (0.004, 0.026, 0.05))
    clip.done(bevel=0.001, seg=1)
    sw = Part('blp_switch', 'cell', R)
    box(sw, (0, 0.0235, -0.05), (0.005, 0.003, 0.018))
    sw.done(bevel=0.0)
    return R


def build_blaster_auto():
    R = mk.root('blaster_auto')
    gp = Part('bla_grip', 'grip', R)
    prism(gp, [(0.012, -0.002), (0.056, -0.002), (0.066, -0.06), (0.074, -0.098), (0.05, -0.102), (0.036, -0.06), (0.03, -0.03), (0.016, -0.012)], -0.016, 0.016)
    gp.done(bevel=0.0035, seg=2)
    trigger(R, 'bla', z0=-0.05, z1=0.012, role='steel')
    fr = Part('bla_frame', 'dark', R)
    prism(fr, [(-0.0225, -0.004), (0.0225, -0.004), (0.0235, 0.045), (0.016, 0.064), (-0.016, 0.064), (-0.0235, 0.045)], -0.16, 0.042, axis='z')
    ob = fr.done(bevel=0.0015, seg=2)
    cut(ob, *[cutter_box((0, 0.052, -0.13 + i * 0.02), (0.06, 0.01, 0.008)) for i in range(4)])
    br = Part('bla_barrel', 'steel', R)
    lathe(br, [(0.0, 0), (0.0148, 0), (0.0148, 0.22), (0.0, 0.22)], (0, 0.035, -0.14), (0, 0.035, -0.36), seg=24)
    br.done(bevel=0.0, smooth=50)
    rg = Part('bla_rings', 'dark', R)
    for i in range(6):
        t = -0.175 - i * 0.022
        lathe(rg, [(0.0145, 0), (0.0205, 0.0015), (0.0212, 0.005), (0.0205, 0.0085), (0.0145, 0.01)], (0, 0.035, t), (0, 0.035, t - 0.01), seg=24, closed=True)
    lathe(rg, [(0.0085, 0), (0.0185, 0), (0.0185, 0.04), (0.0085, 0.04)], (0, 0.035, -0.35), (0, 0.035, -0.39), seg=24, closed=True)
    rg.done(bevel=0.0)
    fn = Part('bla_fins', 'dark', R)
    for i in range(3):
        a = i * math.pi / 3
        box(fn, (0, 0.035, -0.378), (0.004, 0.05, 0.03), rot=(0, 0, a))
    ob = fn.done(bevel=0.0007, seg=1)
    pc = Part('bla_cell', 'accent', R)
    box(pc, (0, -0.008, -0.17), (0.028, 0.028, 0.11))
    pc.done(bevel=0.003, seg=2)
    cg = Part('bla_cellglow', 'cell', R)
    for sx in (-1, 1):
        box(cg, (sx * 0.0142, -0.008, -0.17), (0.002, 0.01, 0.07))
    cg.done(bevel=0.0)
    holo_frame(R, 'bla_holo', 0.085, -0.08, 0.036, 0.026, base_y=0.062)
    return R


def build_pulse():
    R = mk.root('pulse')
    b = Part('pul_body', 'white', R)
    pts = [(0.04, -0.12), (0.065, -0.115), (0.05, -0.02), (0.03, 0.01), (-0.2, 0.012)]
    for i in range(1, 6):
        a = i / 6 * math.pi / 2
        pts.append((-0.2 - 0.035 * math.sin(a), 0.012 - 0.027 * (1 - math.cos(a))))
    pts += [(-0.235, -0.015), (-0.2, -0.03), (-0.02, -0.03), (0.0, -0.12)]
    prism(b, [(x, y + 0.03) for x, y in pts], -0.016, 0.016)     # shape x -> game z (as in SciFiModels)
    ob = b.done(bevel=0.004, seg=3, angle=25)
    cut(ob, *[cutter_box((sx * 0.0165, 0.026, -0.11), (0.004, 0.0022, 0.17)) for sx in (-1, 1)])
    trigger(R, 'pul', z0=-0.064, z1=-0.016, y0=0.001, role='dark')
    gp = Part('pul_grip', 'grip', R)
    prism(gp, [(-0.012, -0.004), (0.046, 0.0), (0.06, -0.074), (0.004, -0.08)], -0.0178, 0.0178)
    gp.done(bevel=0.003, seg=2)
    em = Part('pul_emitter', 'steel', R)
    lathe(em, [(0.0, 0), (0.016, 0), (0.0165, 0.006), (0.014, 0.012), (0.014, 0.022), (0.012, 0.03), (0.0, 0.03)], (0, 0.03, -0.225), (0, 0.03, -0.255), seg=24)
    em.done(bevel=0.0, smooth=40)
    tp = Part('pul_top', 'dark', R)
    prism(tp, [(-0.018, 0.04), (0.018, 0.04), (0.016, 0.05), (-0.016, 0.05)], -0.18, -0.06, axis='z')
    tp.done(bevel=0.001, seg=1)
    holo_frame(R, 'pul_holo', 0.075, -0.07, 0.03, 0.022, base_y=0.049)
    return R



roots = [build_spring(), build_pump(), build_auto(), build_blaster_spring(), build_blaster_pump(), build_blaster_auto(), build_pulse()]
mk.finish_and_export(os.path.abspath(OUT), roots)
if PREV:
    mk.render_preview(PREV, roots, [(90, 0), (35, 20)])
print('EXPORTED', OUT)

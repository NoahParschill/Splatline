# Blender modelling kit for the game's assets (run inside Blender: blender -b --python <script>).
# Everything is modelled in GAME coordinates (metres, +Y up, the muzzle / front toward -Z) and turned
# into Blender's Z-up frame once at the end, so the glTF export (+Y up) gives back game coordinates.
# Material names are ROLES ('metal', 'poly', 'accent' ...): the game swaps in its own materials by
# name, so the GLB colours only matter for the preview renders.
import bpy, bmesh, math, os
from mathutils import Vector, Matrix, Euler

GAME_TO_BLENDER = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))

PREVIEW = {
    'metal': ((0.09, 0.10, 0.11), 0.8, 0.35), 'poly': ((0.03, 0.035, 0.04), 0.0, 0.7),
    'accent': ((0.25, 0.3, 0.2), 0.1, 0.55), 'grip': ((0.02, 0.02, 0.022), 0.0, 0.9),
    'scope': ((0.22, 0.2, 0.15), 0.3, 0.5), 'iron': ((0.02, 0.02, 0.02), 0.2, 0.5),
    'steel': ((0.6, 0.62, 0.66), 0.9, 0.3), 'dark': ((0.05, 0.055, 0.06), 0.4, 0.5),
    'white': ((0.75, 0.77, 0.8), 0.1, 0.35), 'cell': ((0.2, 0.7, 1.0), 0.0, 0.3),
    'glass': ((0.02, 0.05, 0.06), 0.0, 0.1), 'gold': ((0.8, 0.55, 0.2), 1.0, 0.3),
    'wood': ((0.35, 0.18, 0.08), 0.0, 0.6), 'red': ((0.7, 0.05, 0.03), 0.0, 0.4),
}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(role):
    m = bpy.data.materials.get(role)
    if m:
        return m
    m = bpy.data.materials.new(role)
    col, metal, rough = PREVIEW.get(role, ((0.5, 0.5, 0.5), 0.0, 0.5))
    m.diffuse_color = (*col, 1)
    m.metallic = metal
    m.roughness = rough
    return m


class Part:
    """One mesh object being built (game coordinates)."""

    def __init__(self, name, role, parent=None):
        self.name, self.role, self.parent = name, role, parent
        self.bm = bmesh.new()

    def done(self, bevel=0.0, seg=2, angle=35, smooth=40, weighted=True):
        me = bpy.data.meshes.new(self.name)
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-6)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(me)
        self.bm.free()
        me.materials.append(material(self.role))
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        if self.parent is not None:
            ob.parent = self.parent
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(smooth))
        if bevel > 0:
            b = ob.modifiers.new('bevel', 'BEVEL')
            b.width, b.segments, b.limit_method = bevel, seg, 'ANGLE'
            b.angle_limit = math.radians(angle)
            b.use_clamp_overlap = True
            b.harden_normals = True
        if weighted:
            w = ob.modifiers.new('wn', 'WEIGHTED_NORMAL')
            w.keep_sharp = True
            w.weight = 50
        return ob


def _xf(bm, verts, m):
    bmesh.ops.transform(bm, matrix=m, verts=verts)


def _place(rot=(0, 0, 0), at=(0, 0, 0)):
    return Matrix.Translation(Vector(at)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()


def box(p, c, s, rot=(0, 0, 0)):
    """Box centred at c with size s, rotated by game euler rot (about its centre)."""
    r = bmesh.ops.create_cube(p.bm, size=1.0)
    v = r['verts']
    _xf(p.bm, v, Matrix.Diagonal((*s, 1)))
    _xf(p.bm, v, _place(rot, c))
    return v


def cyl(p, a, b, r0, r1=None, seg=24, caps=True):
    """Cylinder / cone from point a (radius r0) to point b (radius r1)."""
    r1 = r0 if r1 is None else r1
    a, b = Vector(a), Vector(b)
    d = b - a
    res = bmesh.ops.create_cone(p.bm, cap_ends=caps, cap_tris=False, segments=seg, radius1=r0, radius2=r1, depth=d.length)
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    _xf(p.bm, res['verts'], Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4())
    return res['verts']


def lathe(p, profile, a, b, seg=24, closed=False):
    """Surface of revolution. profile = [(radius, t)], t in metres from a toward b."""
    tmp = bmesh.new()
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    vs = [tmp.verts.new((r, 0, t)) for r, t in profile]
    edges = [tmp.edges.new((vs[i], vs[i + 1])) for i in range(len(vs) - 1)]
    if closed:
        edges.append(tmp.edges.new((vs[-1], vs[0])))
    bmesh.ops.spin(tmp, geom=vs + edges, cent=(0, 0, 0), axis=(0, 0, 1), angle=2 * math.pi, steps=seg, use_merge=True)
    bmesh.ops.remove_doubles(tmp, verts=tmp.verts, dist=1e-7)
    q = Vector((0, 0, 1)).rotation_difference(d)
    bmesh.ops.transform(tmp, matrix=Matrix.Translation(a) @ q.to_matrix().to_4x4(), verts=tmp.verts)
    _merge(p, tmp)


def _merge(p, tmp):
    me = bpy.data.meshes.new('_tmp')
    tmp.to_mesh(me)
    tmp.free()
    p.bm.from_mesh(me)
    bpy.data.meshes.remove(me)


def prism(p, pts, x0, x1, axis='x'):
    """Extruded side profile. axis 'x': pts are (z, y) pairs, extruded from x0 to x1.
    axis 'y': pts are (x, z) pairs (top view), extruded from y0=x0 to y1=x1.
    axis 'z': pts are (x, y) pairs (front view), extruded from z0=x0 to z1=x1."""
    tmp = bmesh.new()
    if axis == 'x':
        vs = [tmp.verts.new((x0, y, z)) for z, y in pts]
        vec = (x1 - x0, 0, 0)
    elif axis == 'y':
        vs = [tmp.verts.new((x, x0, z)) for x, z in pts]
        vec = (0, x1 - x0, 0)
    else:
        vs = [tmp.verts.new((x, y, x0)) for x, y in pts]
        vec = (0, 0, x1 - x0)
    f = tmp.faces.new(vs)
    r = bmesh.ops.extrude_face_region(tmp, geom=[f])
    nv = [e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(tmp, vec=vec, verts=nv)
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    _merge(p, tmp)


def torus(p, c, R, r, axis=(0, 0, 1), seg=32, rseg=8):
    tmp = bmesh.new()
    vs = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        ring = []
        for j in range(rseg):
            b = 2 * math.pi * j / rseg
            rr = R + r * math.cos(b)
            ring.append(tmp.verts.new((rr * math.cos(a), rr * math.sin(a), r * math.sin(b))))
        vs.append(ring)
    for i in range(seg):
        for j in range(rseg):
            a, b = vs[i][j], vs[(i + 1) % seg][j]
            c2, d = vs[(i + 1) % seg][(j + 1) % rseg], vs[i][(j + 1) % rseg]
            tmp.faces.new((a, b, c2, d))
    q = Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized())
    bmesh.ops.transform(tmp, matrix=Matrix.Translation(Vector(c)) @ q.to_matrix().to_4x4(), verts=tmp.verts)
    _merge(p, tmp)


def sphere(p, c, r, seg=16, rings=10, scale=(1, 1, 1)):
    res = bmesh.ops.create_uvsphere(p.bm, u_segments=seg, v_segments=rings, radius=r)
    _xf(p.bm, res['verts'], Matrix.Translation(Vector(c)) @ Matrix.Diagonal((*scale, 1)))


def tube_path(p, pts, r, seg=8, closed=False):
    """A round tube along a polyline of game points (bends are mitred)."""
    tmp = bmesh.new()
    P = [Vector(x) for x in pts]
    rings = []
    n = len(P)
    for i in range(n):
        if closed:
            t = (P[(i + 1) % n] - P[i - 1]).normalized()
        else:
            t = (P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized()
        up = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
        u = t.cross(up).normalized()
        w = t.cross(u).normalized()
        rings.append([tmp.verts.new(P[i] + (u * math.cos(2 * math.pi * k / seg) + w * math.sin(2 * math.pi * k / seg)) * r) for k in range(seg)])
    for i in range(n if closed else n - 1):
        A, B = rings[i], rings[(i + 1) % n]
        for k in range(seg):
            tmp.faces.new((A[k], A[(k + 1) % seg], B[(k + 1) % seg], B[k]))
    if not closed:
        tmp.faces.new(list(reversed(rings[0])))
        tmp.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    _merge(p, tmp)


def cut(ob, *cutters):
    """Boolean difference of cutter objects (removed afterwards); applies the result in place."""
    for c in cutters:
        m = ob.modifiers.new('cut', 'BOOLEAN')
        m.operation, m.solver, m.object = 'DIFFERENCE', 'EXACT', c
    apply_all(ob, only='BOOLEAN')     # booleans first; bevel / weighted normal are added back after
    for c in cutters:
        bpy.data.objects.remove(c, do_unlink=True)
    return ob


def apply_all(ob, only=None):
    keep = [(m.type, {k: getattr(m, k) for k in ('width', 'segments', 'limit_method', 'angle_limit', 'use_clamp_overlap', 'harden_normals', 'keep_sharp', 'weight') if hasattr(m, k)}) for m in ob.modifiers if only and m.type != only]
    for m in list(ob.modifiers):
        if only and m.type != only:
            ob.modifiers.remove(m)
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    ev = ob.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev)
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    bpy.data.meshes.remove(old)
    for t, props in keep:
        m = ob.modifiers.new(t.lower(), t)
        for k, v in props.items():
            setattr(m, k, v)


def cutter(name='cutter'):
    return Part(name, 'poly')


def root(name):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    return e


def finish_and_export(path, roots):
    """Game -> Blender frame for every mesh, then export the given roots (and children) as GLB."""
    for ob in bpy.data.objects:
        if ob.type == 'MESH':
            ob.data.transform(GAME_TO_BLENDER)
    for e in roots:
        e.matrix_world = Matrix.Identity(4)
    bpy.ops.object.select_all(action='DESELECT')
    for e in roots:
        e.select_set(True)
        for c in e.children_recursive:
            c.select_set(True)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
                              export_yup=True, export_texcoords=False, export_normals=True,
                              export_materials='EXPORT', export_cameras=False, export_lights=False,
                              export_extras=False, export_animations=False)


def render_preview(path, roots, views, size=(900, 520), spacing=None):
    """Workbench renders of each root, from each view ((azimuth deg, elevation deg)), side by side
    in one image per root row. Blender frame (call after finish_and_export)."""
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sh = sc.display.shading
    sh.light, sh.color_type = 'STUDIO', 'MATERIAL'
    sh.show_cavity, sh.cavity_type = True, 'BOTH'
    sh.show_specular_highlight = True
    sc.display.render_aa = '16'
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.film_transparent = False
    sc.world = sc.world or bpy.data.worlds.new('w')
    cam_d = bpy.data.cameras.new('cam')
    cam = bpy.data.objects.new('cam', cam_d)
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam_d.type = 'ORTHO'
    out = []
    for e in roots:
        meshes = [c for c in e.children_recursive if c.type == 'MESH']
        pts = [c.matrix_world @ Vector(v) for c in meshes for v in c.bound_box]
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        mid, ext = (lo + hi) / 2, (hi - lo).length
        for obj in bpy.data.objects:
            if obj.type == 'MESH':
                obj.hide_render = obj not in meshes
        for i, (az, el) in enumerate(views):
            a, b = math.radians(az), math.radians(el)
            dvec = Vector((math.cos(b) * math.sin(a), -math.cos(b) * math.cos(a), math.sin(b)))
            cam.location = mid + dvec * ext * 2
            cam.rotation_euler = (-dvec).to_track_quat('-Z', 'Y').to_euler()
            # fit both axes: tall ships (shuttle fin) crop if the diagonal alone sets the scale
            aspect = size[0] / size[1]
            cam_d.ortho_scale = max(ext, (hi.z - lo.z) * aspect) * 1.05
            cam_d.clip_end = ext * 10
            f = path.replace('.png', f'_{e.name}_{i}.png')
            sc.render.filepath = f
            bpy.ops.render.render(write_still=True)
            out.append(f)
    return out


def octa(w, y0, y1, cb, ct, xb=None):
    """Chamfered rectangle section (x, y): half width w, bottom chamfer cb, top chamfer ct.
    Points start at the bottom left, counter-clockwise seen from +z."""
    return [(-w + cb, y0), (w - cb, y0), (w, y0 + cb), (w, y1 - ct), (w - ct, y1), (-w + ct, y1), (-w, y1 - ct), (-w, y0 + cb)]


def loft(p, sections, axis='z', caps=True):
    """Skin through cross-sections with the same point count. axis 'z': sections = [(z, [(x, y)...])];
    axis 'x': sections = [(x, [(z, y)...])]."""
    tmp = bmesh.new()
    rings = []
    for t, pts in sections:
        if axis == 'z':
            rings.append([tmp.verts.new((x, y, t)) for x, y in pts])
        else:
            rings.append([tmp.verts.new((t, y, z)) for z, y in pts])
    n = len(rings[0])
    for A, B in zip(rings, rings[1:]):
        for k in range(n):
            tmp.faces.new((A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]))
    if caps:
        tmp.faces.new(rings[0])
        tmp.faces.new(list(reversed(rings[-1])))
    bmesh.ops.remove_doubles(tmp, verts=tmp.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    _merge(p, tmp)


def boolean(ob, other, op='INTERSECT', keep=False):
    m = ob.modifiers.new('bool', 'BOOLEAN')
    m.operation, m.solver, m.object = op, 'EXACT', other
    apply_all(ob, only='BOOLEAN')
    if not keep:
        bpy.data.objects.remove(other, do_unlink=True)
    return ob


def xform(p, m):
    """Apply a 4x4 matrix to everything built in the part so far."""
    bmesh.ops.transform(p.bm, matrix=m, verts=p.bm.verts)


def shear_x_by_y(m, y0):
    """x' = x + m (y - y0)."""
    return Matrix(((1, m, 0, -m * y0), (0, 1, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))


def rings_loft(p, rings, caps=True):
    """Skin through rings of game points (same count each); caps close the ends."""
    tmp = bmesh.new()
    R = [[tmp.verts.new(v) for v in ring] for ring in rings]
    n = len(R[0])
    for A, B in zip(R, R[1:]):
        for k in range(n):
            tmp.faces.new((A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]))
    if caps:
        tmp.faces.new(R[0])
        tmp.faces.new(list(reversed(R[-1])))
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    _merge(p, tmp)

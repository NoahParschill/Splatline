"""Blender background build for Midsommarsjön. Game coordinates, unit footprints."""
import os, sys, random, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mk import reset, root, Part, finish_and_export
from math import sin, cos, tau
import bmesh

reset()
roots = []
r = random.Random(574)
def asset(name):
    roots.append(root(name))
    return roots[-1]

def hull(part, centre, scale, rings, sides, rough, slope=0):
    # Corresponding rings share edges. A correlated radial offset keeps a
    # continuous fracture running down a face without opening cracks.
    bm = part.bm
    rays = [i*tau/sides + r.uniform(-.14,.14) for i in range(sides)]
    radii = [r.uniform(1-rough,1+rough) for i in rays]
    rows = []
    for y, rad in rings:
        row=[]
        for i,a in enumerate(rays):
            size=rad*radii[i]*r.uniform(1-rough*.55,1+rough*.55)
            x,z=size*cos(a),size*sin(a)
            h=y+slope*x+rough*r.uniform(-.6,.6)
            row.append(bm.verts.new(tuple(c+d*s for c,d,s in zip(centre,(x,h,z),scale))))
        if rows:
            old=rows[-1]
            for i in range(sides):
                bm.faces.new([old[i-1],old[i],row[i],row[i-1]])
        rows.append(row)
    for row in (rows[0],rows[-1]):
        bm.faces.new(row)
def finish(p,smooth=0):
    bmesh.ops.triangulate(p.bm,faces=list(p.bm.faces))
    p.done(smooth=smooth,weighted=False)

for j in range(5):
    ob=asset('sve_granite_'+str(j))
    p=Part('bedrock','granite',ob)
    hull(p,(0,0,0),(1,1,1),[(-.13,.77),(.17,1),(.67,.89),(.94,.57)],8+j%3,.12,r.uniform(-.21,.2))
    finish(p)
    p=Part('chips','shale',ob)
    for k in range(3):
        a=r.uniform(0,tau)
        hull(p,(cos(a)*.84,0,sin(a)*.84),(.22,.15+.09*k,.22),[(-.1,.85),(.36,1),(.87,.64)],5,.16)
    finish(p)
    ob=asset('sve_hazel_'+str(j))
    for k,role in enumerate(['heart','leaf','tips']):
        p=Part('hazel',role,ob)
        for i in range([1,4,5][k]):
            a=i*2.4+j+k
            dist=[0,.47,.68][k]
            rad=[.83,.56,.27][k]
            hull(p,(cos(a)*dist,[.37,.54,.67][k]+r.uniform(-.12,.1),sin(a)*dist),
                 (rad,rad*.81,rad),[(-.85,.55),(-.1,1),(.68,.77),(.95,.33)],6,.2)
        finish(p,53)
    ob=asset('sve_tuft_'+str(j))
    p=Part('blades','tips',ob)
    for i in range(15):
        a=i*2.4
        x,z=r.uniform(-.25,.25),r.uniform(-.22,.22)
        h=r.uniform(.09,.29)
        dx,dz=.028*cos(a),.028*sin(a)
        p.bm.faces.new([p.bm.verts.new(v) for v in [(x-dx,-.01,z-dz),(x+dx,-.01,z+dz),(x+5*dz,h,z-5*dx)]])
    finish(p)

for j in range(3):
    ob=asset('sve_spruce_'+str(j))
    for k,role in enumerate(['heart','leaf']):
        p=Part('spray',role,ob)
        for i in range(k,9,2):
            a=tau*i/9
            rad=r.uniform(.4,.6)
            hull(p,(cos(a)*rad,r.uniform(-.26,-.12),sin(a)*rad),(.51,.28,.52),
                 [(-.71,1),(-.22,.74),(1,.11)],6,.15,-.26*cos(a))
        finish(p)
    ob=asset('sve_bole_'+str(j))
    p=Part('roots','wood',ob)
    hull(p,(0,0,0),(1,1,1),[(-.01,1.66),(.07,1.03),(.42,.85),(.8,.42)],8,.065)
    for i in range(6):
        a=i*2.4
        hull(p,(1.18*cos(a),.006,1.18*sin(a)),(.66,.043,.66),[(-.36,1),(.14,.81),(.86,.2)],5,.1)
    finish(p,45)
from village import village
buildings = village()
roots.extend(buildings)
finish_and_export(os.path.abspath(os.path.join(os.path.dirname(__file__),'../../assets/models/sweden.glb')), roots)

# Optional editable source, with the 17 assemblies spaced out for inspection.
# The scene layout below is applied only after the runtime GLB is exported.
if '--village-file' in sys.argv:
    import bpy
    target = os.path.abspath(sys.argv[sys.argv.index('--village-file') + 1])
    for ob in roots[:-len(buildings)]:
        for child in list(ob.children_recursive):
            bpy.data.objects.remove(child, do_unlink=True)
        bpy.data.objects.remove(ob, do_unlink=True)
    for i, ob in enumerate(buildings):
        ob.location = ((i%4 - 1.5)*30, (2-i//4)*25, 0)
    colours = dict(falun='c54230', batten='de5c42', ochre='ffc364', timber='94613e',
                   cedar='cc9059', cream='fff6df', tile='99533f', seam='594745',
                   iron='364653', stone='a69b88', slate='776f64', skyglass='38596b',
                   reflection='7dabb8', gold='ffc62f', blue='11609a', coral='ff5532',
                   moss='628141', fern='97aa52', hay='c3a65c', hide='65442e')
    for role, rgb in colours.items():
        mat = bpy.data.materials.get(role)
        if mat:
            mat.diffuse_color = [pow(v/255,2.2) for v in bytes.fromhex(rgb)] + [1]
    bpy.ops.object.select_all(action='DESELECT')
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                area.spaces.active.region_3d.view_distance = 145
                area.spaces.active.shading.color_type = 'MATERIAL'
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=target, compress=True)

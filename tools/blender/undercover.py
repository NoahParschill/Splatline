"""Blender 4.5 – Undercover shop miniatures. Rebuild from project root."""
import bpy, math, os
from mathutils import Vector
from math import sin,cos,pi
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene
S.render.engine='CYCLES'
S.cycles.samples=10
S.cycles.use_denoising=True
S.render.film_transparent=True
S.render.resolution_x=S.render.resolution_y=320
S.render.resolution_percentage=100
S.world=bpy.data.worlds.new('Studio')
S.world.color=(.28,.32,.4)
def mat(name,c,m=.55,r=.26):
    a=bpy.data.materials.new(name)
    a.diffuse_color=(*c,1);a.metallic=m;a.roughness=r
    return a
gold=mat('Antique brass',(.92,.49,.108),.82)
edge=mat('Champagne',(1,.8,.42),.72)
dark=mat('Midnight enamel',(.014,.028,.052))
teal=mat('Kingfisher',(.012,.39,.47))
sky=mat('Opal',(.21,.89,1),.23,.15)
red=mat('Crimson lacquer',(.62,.016,.047))
pink=mat('Garnet',(1,.085,.098),.2)
ivory=mat('Porcelain',(.95,.875,.64),.1)
def obj(a,c,p,scale,rot=0):
    a.data.materials.append(c);a.location=p;a.scale=scale;a.rotation_euler.z=rot
    a.parent=root
    for f in a.data.polygons:f.use_smooth=True
    return a
def ball(c,x,y,z,w,h,d):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32,ring_count=16)
    return obj(bpy.context.object,c,(x,y,z),(w,h,d))
def disc(c,x,y,z,r,h):
    bpy.ops.mesh.primitive_cylinder_add(vertices=64,radius=r,depth=h)
    a=obj(bpy.context.object,c,(x,y,z),(1,1,1))
    bevel(a,.014)
    return a
def bevel(a,w):
    b=a.modifiers.new('Soft edges','BEVEL');b.width=w;b.segments=3
    a.modifiers.new('Normals','WEIGHTED_NORMAL')
def ring(c,x,y,z,r,w):
    bpy.ops.mesh.primitive_torus_add(major_radius=r,minor_radius=w,major_segments=64,minor_segments=12)
    return obj(bpy.context.object,c,(x,y,z),(1,1,1))
def bar(c,x,y,z,w,h,d,t=0):
    bpy.ops.mesh.primitive_cube_add(size=1)
    a=obj(bpy.context.object,c,(x,y,z),(w,h,d),t)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    bevel(a,min(.045,min(w,h,d)*.33))
def poly(c,points,z,h):
    n=len(points);mesh=bpy.data.meshes.new(c.name)
    mesh.from_pydata([(x,y,v) for v in [z,z+h] for x,y in points],[],[list(reversed(range(n))),list(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)])
    a=bpy.data.objects.new('Inlay',mesh);S.collection.objects.link(a)
    obj(a,c,(0,0,0),(1,1,1));bevel(a,.022)
def radial(n,r1,r2):
    return [((r1 if i%2==0 else r2)*cos(pi*i/n+pi/2),(r1 if i%2==0 else r2)*sin(pi*i/n+pi/2)) for i in range(2*n)]
bpy.ops.object.camera_add(location=(1,-3,8))
S.camera=bpy.context.object;S.camera.data.type='ORTHO';S.camera.data.ortho_scale=2.65
S.camera.rotation_euler=(-S.camera.location).to_track_quat('-Z','Y').to_euler()
for p,power,color in [((-3,-3,5),440,(1,.86,.72)),((2,3,3),550,(.65,.84,1)),((4,0,2),160,(1,.57,.34))]:
    bpy.ops.object.light_add(type='AREA',location=p)
    l=bpy.context.object;l.rotation_euler=(-l.location).to_track_quat('-Z','Y').to_euler()
    l.data.energy=power;l.data.size=3;l.data.color=color
folder=os.path.abspath('assets/undercover');os.makedirs(folder,exist_ok=True)
for k,name in enumerate(['badge','lens','watch','mask','sand','vial','echo','beacon','census','seal','ward','lift','frame','glove','fog','hush','theft','bell','nova','phoenix','prism','confetti','swap','eclipse']):
    root=bpy.data.objects.new(name,None);S.collection.objects.link(root)
    if name=='badge':
        poly(gold,radial(7,1.08,.67),-.15,.19);poly(teal,radial(7,.94,.55),.04,.06)
        for x,y in radial(7,1.05,.6)[::2]:ball(edge,x,y,.04,.067,.067,.067)
        disc(dark,0,0,.12,.51,.09);ring(edge,0,0,.18,.48,.046);poly(edge,radial(5,.42,.18),.18,.08)
        ball(sky,0,0,.28,.112,.112,.07)
    if name=='lens':
        root.rotation_euler.z=.38
        disc(teal,0,.35,0,.62,.1);ball(sky,0,.35,.04,.56,.56,.085)
        ring(gold,0,.35,.02,.65,.089);ring(edge,0,.35,.08,.56,.023)
        bar(dark,0,-.7,0,.24,.86,.22)
        for y in [-.36,-.45,-1,-1.08]:bar(gold,0,y,0,.29,.066,.26)
        bar(ivory,-.2,.47,.14,.05,.43,.018,-.42)
    if name=='watch':
        ring(gold,0,.89,0,.188,.052);bar(gold,0,.72,0,.28,.2,.17)
        disc(gold,0,-.14,0,.9,.26);disc(ivory,0,-.14,.135,.81,.04);ring(edge,0,-.14,.17,.826,.04)
        for i in range(60):
            a=i*pi/30
            bar(dark,.70*sin(a),-.14+.70*cos(a),.17,.029 if i%5 else .056,.07 if i%5 else .17,.02,-a)
        bar(dark,.21,.07,.2,.066,.69,.05,-.785);bar(teal,-.16,-.02,.224,.07,.51,.06,.93);disc(gold,0,-.14,.26,.09,.08)
    if name=='mask':
        for s in [-1,1]:
            pts=[(0,-.46),(.34,-.6),(.87,-.24),(1.12,.62),(.42,.34),(0,.14)]
            poly(gold,[(x*s,y) for x,y in pts[::s]],-.15,.22)
            poly(red,[(x*s*.94,y*.89) for x,y in pts[::s]],.075,.1)
            for c,w,h,z in [(edge,.36,.19,.175),(dark,.31,.14,.21)]:
                eye=ball(c,s*.47,-.075,z,w,h,.05);eye.rotation_euler.z=s*.37
            for i in range(4):ball(edge,s*(.63+i*.088),.27+i*.036,.196,.03,.03,.03)
        poly(pink,[(0,-.51),(.145,.08),(0,.34),(-.145,.08)],.19,.1)
    if name=='sand':
        for s in [-1,1]:
            bar(gold,0,s*.88,0,1.57,.14,.51);bar(dark,0,s*.77,0,1.39,.09,.42)
            bar(edge,s*.62,0,0,.078,1.5,.09)
            poly(red,[(x,y*s) for x,y in [(-.56,.72),(0,-.08),(.56,.72)][::s]],-.1,.22)
            for j in [-1,1]:bar(edge,.26*j,.35*s,.136,.04,.89,.035,-s*j*.64)
        poly(edge,[(-.46,-.69),(.46,-.69),(0,-.36)],.126,.04)
        bar(edge,0,-.18,.165,.035,.48,.034)
    if name=='vial':
        ball(dark,0,-.24,0,.79,.79,.46);ball(red,0,-.24,.13,.74,.735,.42)
        bar(gold,0,.64,0,.53,.42,.44);bar(dark,0,.93,0,.67,.22,.52)
        for y in [.49,.75]:bar(edge,0,y,0,.68,.072,.46)
        poly(edge,[(-.27,-.8),(.33,-.14),(.05,-.14),(.29,.29),(-.36,-.32),(-.06,-.32)],.54,.05)
    if name=='echo':
        ring(gold,0,.92,0,.146,.039)
        for s in [-1,1]:
            ball(gold,s*.44,0,0,.54,.73,.11);ball(teal,s*.44,0,.045,.477,.656,.11)
            ball(dark,s*.44,0,.089,.42,.577,.1)
        bar(edge,0,0,.145,.084,1.08,.132)
        for j,h in enumerate([.17,.4,.7,.33,.15]):bar(sky,.24+j*.1,0,.19,.05,h,.04)
        ball(edge,-.44,.15,.19,.148,.178,.043);ball(edge,-.44,-.16,.19,.27,.15,.04)
    if name=='beacon':
        for s in [-1,1]:
            bar(gold,s*.46,0,.03,.095,1.28,.19)
            bar(dark,0,s*.619,0,1.16,.138,.5)
            bar(edge,0,s*.71,0,1.09,.062,.5)
        ring(edge,0,.933,0,.197,.038)
        ball(teal,0,0,0,.44,.69,.32)
        ball(sky,0,-.05,.27,.235,.44,.13)
        for s in [-1,1]:bar(edge,0,0,.426,.04,1.39,.06,s*.59)
    if name=='census':
        bar(teal,0,0,0,1.63,1.56,.16)
        for s in [-1,1]:bar(edge,s*.756,0,.108,.038,1.44,.026)
        for j,y in enumerate([-.44,0,.44]):
            bar(dark,0,y,.098,1.24,.043,.039)
            for i in range(4):ball(edge if i<=j else sky,-.49+i*.228+(0 if i<=j else .3),y,.177,.095,.15,.094)
    if name=='seal':
        bar(ivory,-.1,.04,0,1.29,1.73,.14)
        for j in range(5):bar(dark,-.2,.6-j*.161,.099,.82 if j!=4 else .48,.042,.029)
        for x in [.25,.52]:bar(teal,x,-.746,.11,.214,.6,.05,x-.37)
        disc(gold,.37,-.405,.169,.429,.1);disc(teal,.37,-.405,.23,.363,.072)
        ring(edge,.37,-.405,.28,.266,.029)
        for x,y,t,h in [(.29,-.47,.76,.18),(.449,-.393,-.61,.357)]:bar(edge,x,y,.3,.06,h,.036,t)
    if name=='ward':
        for sc,c,z in [(1,gold,0),(.89,teal,.098),(.765,dark,.17)]:
            poly(c,[(x*sc,y*sc) for x,y in [(0,-1),(.68,-.46),(.83,.62),(0,1),(-.83,.62),(-.68,-.46)]],z,.09)
        for w,h in [(.204,.938),(.81,.196)]:bar(sky,0,0,.31,w,h,.104)
    if name=='lift':
        for s in [-1,1]:
            for i in range(4):
                x=s*(.56-.075*i);y=.34-.23*i
                bar([edge,ivory,teal,gold][i],x,y,0,.94-.12*i,.194,.23,s*.62)
        disc(gold,0,-.15,.16,.416,.22);disc(teal,0,-.15,.29,.327,.16)
        for s in [-1,1]:bar(sky,s*.09,-.108,.397,.065,.31,.06,s*.7)
    if name=='frame':
        for a in range(2):
            for s in [-1,1]:bar(gold,.68*s*(1-a),.86*s*a,0,.16 if not a else 1.56,1.8 if not a else .158,.25)
        bar(dark,0,0,0,1.24,1.62,.123)
        ball(red,0,.17,.12,.33,.42,.128);ball(red,0,-.47,.12,.57,.292,.112)
        bar(edge,0,.05,.28,.088,1.78,.057,-.57)
    if name=='glove':
        ball(dark,0,-.16,0,.59,.56,.206)
        for i,h in enumerate([.63,.93,1,.78]):
            x=(i-1.5)*.303
            bar(dark,x,h*.45,0,.267,h,.32,(1.5-i)*.067);ball(red,x,h*.9,.005,.135,.148,.16)
        bar(dark,.646,-.14,0,.3,.77,.32,-.61)
        bar(red,0,-.73,0,.97,.318,.347);bar(gold,0,-.624,.19,1,.098,.05)
        for i in [-1,0,1]:bar(gold,.17*i,-.135,.206,.037,.403,.043)
    if name=='fog':
        ball(red,0,-.35,0,.696,.529,.436)
        bar(gold,0,.114,0,.48,.21,.23)
        for i in range(5):ball([ivory,ivory,red,ivory,dark][i],(-1)**i*.23,.32+i*.122,.12-i*.066,.271+i*.056,.177+i*.029,.148)
        for i in [-1,0,1]:bar(edge,0,-.37+.113*i,.447,.675-abs(i)*.163,.044,.042)
    if name=='hush':
        disc(dark,0,0,0,.949,.23)
        ring(gold,0,0,.153,.918,.042)
        for i,h in enumerate([.29,.57,.93,1.21,.87,.534,.277]):bar(ivory,(i-3)*.199,0,.174,.098,h,.062)
        bar(red,0,0,.265,.189,1.94,.118,-.711)
    if name=='theft':
        bar(red,0,-.196,0,1.671,1.181,.27)
        bar(dark,0,-.186,.163,1.524,.963,.096)
        for j in range(3):
            disc(gold,-.23+.251*j,.51,.041+j*.071,.415,.084)
            ring(edge,-.23+.251*j,.51,.091+j*.071,.321,.025)
        bar(red,.59,-.193,.259,.618,.416,.099);disc(edge,.465,-.193,.331,.089,.038)
    if name=='bell':
        ring(gold,0,.819,0,.187,.041)
        ball(gold,0,-.57,0,.285,.283,.23)
        ball(red,0,.103,0,.598,.576,.351)
        poly(red,[(-.83,-.5),(.83,-.5),(.58,.176),(-.58,.176)],0,.257)
        bar(gold,0,-.51,.173,1.81,.164,.354)
        bar(edge,0,-.28,.291,1.43,.07,.07)
        ball(edge,.313,.289,.302,.084,.144,.071)
    if name=='nova':
        disc(dark,0,0,-.08,.67,.18);ring(edge,0,0,.05,.67,.045)
        for i in range(6):
            a=i*pi/3
            def arm(x,y,w,h,t):
                bar(sky,x*cos(a)-y*sin(a),x*sin(a)+y*cos(a),.16,w,h,.12,a+t)
            arm(0,.52,.112,1.05,0)
            for s in [-1,1]:arm(s*.143,.687,.084,.422,-s*.76)
        poly(gold,radial(6,.39,.194),.239,.079)
        ball(teal,0,0,.314,.185,.185,.136)
    if name=='phoenix':
        for s in [-1,1]:
            for i in range(4):
                bar([gold,edge,ivory,teal][i],s*(.65-i*.092),.42-i*.226,0,.96-.151*i,.186,.126,s*(.79-.09*i))
        poly(gold,[(0,-1),(.28,.11),(.093,.52),(-.11,.48),(-.29,.11)],.1,.14)
        ball(teal,0,0,.27,.25,.367,.18);ball(edge,0,.47,.23,.166,.182,.143)
        bar(gold,.167,.46,.24,.247,.086,.084,-.24)
    if name=='prism':
        for i in range(3):
            a=i*2*pi/3
            bar(gold,-.43*sin(a),.43*cos(a),0,1.591,.15,.152,a)
            ball(sky,-.87*sin(a+pi),.87*cos(a+pi),.05,.134,.134,.115)
        poly(teal,radial(3,.807,.373),0,.1)
        ring(edge,0,0,.155,.368,.044)
        ball(sky,0,0,.17,.274,.274,.223)
    if name=='confetti':
        for i in range(12):
            a=i*pi/6
            bar([gold,pink,ivory][i%3],.852*cos(a),.852*sin(a),-.2,.37,.117,.127,a)
        for i in range(3):
            a=i*2*pi/3+pi/2
            x,y=.452*cos(a),.452*sin(a)
            ball([red,gold,pink][i],x,y,0,.369,.369,.369)
            ball(ivory,x-.083,y+.11,.338,.076,.094,.035)
    if name=='swap':
        for s in [-1,1]:
            bar([red,gold][int(s>0)],0,s*.412,0,1.4,.267,.24)
            poly([red,gold][int(s>0)],[(s*x,s*y) for x,y in [(.458,.02),(1.04,.412),(.458,.804)]],-.117,.249)
            ring(edge,-s*.678,s*.412,.136,.248,.041)
            ball(pink,-s*.678,s*.412,.14,.181,.181,.149)
    if name=='eclipse':
        for i in range(12):
            a=i*pi/6
            bar(gold,.813*cos(a),.813*sin(a),-.07,.42,.092,.11,a)
        disc(red,0,0,0,.797,.18);ring(edge,0,0,.1,.79,.052)
        disc(dark,.131,.062,.16,.725,.18)
        poly(pink,radial(4,.389,.072),.261,.043)
        ball(ivory,0,0,.338,.084,.084,.063)
    S.render.filepath=os.path.join(folder,name+'.png')
    if not os.path.exists(S.render.filepath):bpy.ops.render.render(write_still=True)
    root.location.x=3+(k%6)*3;root.location.y=-3*(k//6)
S.camera.location+=Vector((10.5,-3,0))
S.camera.data.ortho_scale=21
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath('tools/blender/Undercover.blend'),compress=True)

"""Shared environment details. Model axes and dimensions follow MapKit, +Y up."""
import os, sys, random
from math import sin, cos, tau, pi
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mk import reset, root, Part, box, cyl, lathe, prism, torus, finish_and_export
import bmesh

reset()
roots = []
def asset(name):
    roots.append(root('detail_' + name))

def part(role):
    return Part(roots[-1].name + '_' + role, role, roots[-1])

def blocks(role, items, bevel=0, seg=1):
    p = part(role)
    for x,y,z,w,h,d in items:
        box(p, (x,y,z), (w,h,d))
    p.done(bevel, seg)

def spin(role, profile, n=12):
    p = part(role)
    lathe(p, profile, (0,0,0), (0,1,0), n)
    p.done(weighted=False)

def rim(p, y0, y1, w, d, cut):
    a,b=w/2,d/2
    prism(p,[(-a+cut,-b),(a-cut,-b),(a,-b+cut),(a,b-cut),
             (a-cut,b),(-a+cut,b),(-a,b-cut),(-a,-b+cut)],y0,y1,'y')

# Normalised footprints, separate hardware for the two cargo designs.
for field in (False,True):
    asset('fieldcase' if field else 'freight')
    p=part('panel')
    rim(p,.045,.84,.964,.964,.055)
    rim(p,.85,.987,.98,.98,.072)
    p.done(.012,1)
    p=part('frame')
    rim(p,0,.088,1,1,.073)
    rim(p,.805,.859,1,1,.06)
    for s in (-1,1):
        for t in (-1,1):
            box(p,(s*.439,.445,t*.439),(.12,.744,.12))
        if field:
            for z in (-.24,0,.24):
                box(p,(s*.483,.414,z),(.031,.59,.056))
        else:
            box(p,(s*.34,.985,0),(.07,.03,.87))
    p.done(.007,1)
    blocks('metal',[(x,.813,z,.103,.155,.037) for x in (-.29,.29) for z in (-.487,.487)],.009)
    if field:
        blocks('signal',[(0,.69,z,.242,.043,.018) for z in (-.484,.484)],.006)

asset('braced')
p=part('panel')
for i in range(5):
    box(p,((i-2)*.15,.4,0),(.147,.75,.75))
p.done(.005,1)
p=part('frame')
for s in (-1,1):
    for t in (-1,1):
        box(p,(s*.354,.4,t*.354),(.087,.8,.087))
    for y in (.045,.755):
        box(p,(0,y,s*.36),(.624,.09,.078))
        box(p,(s*.36,y,0),(.078,.09,.624))
    box(p,(0,.4,s*.383),(.798,.08,.028),(0,0,s*.7854))
    box(p,(s*.383,.4,0),(.028,.08,.798),(s*.7854,0,0))
p.done(.004,1)
blocks('metal',[(x,y,z,.135,.065,.016) for x in (-.32,.32) for y in (.05,.75) for z in (-.395,.395)],.004)

# Hand-shaped radial sections. Same edge loop on each level keeps fractures continuous.
def rock(name, profile, seed):
    asset(name)
    rng=random.Random(seed)
    n=10
    p=part('stone')
    angles=[i*tau/n+rng.uniform(-.12,.12) for i in range(n)]
    radii=[rng.uniform(.96,1.08) for i in range(n)]
    for j,(y,r) in enumerate(profile):
        row=[]
        for i,a in enumerate(angles):
            d=r*radii[i]*rng.uniform(.96,1.04)
            h=y+.045*sin(a*2+seed)+rng.uniform(-.032,.032)
            row.append(p.bm.verts.new((cos(a)*d+.09*y*sin(seed),h,sin(a)*d+.08*y*cos(seed))))
        if j==0:
            p.bm.faces.new(row)
        else:
            for i in range(n):
                p.bm.faces.new([last[i-1],last[i],row[i],row[i-1]])
        last=row
    p.bm.faces.new(row)
    bmesh.ops.triangulate(p.bm,faces=list(p.bm.faces))
    p.done(smooth=16,weighted=False)

for i in range(3):
    rock('slab'+str(i),[(-.14,.79),(.17,.99),(.49,1),(.72,.86),(.89,.64),(.98,.37)],17+i)
    rock('zen'+str(i),[(-.09,.87),(.21,.92),(.5,.8),(.74,.55),(.96,.43),(1.04,.23)],28+i)
    asset('stump'+str(i))
    p=part('bark')
    n=14
    for j,(y,r) in enumerate([(-.03,1),(.23,1.02),(.58,.98),(1,.96)]):
        row=[]
        for k in range(n):
            a=k*tau/n
            d=r+.07*sin(3*a+i)+(.53 if j==0 else .19 if j==1 else 0)*(.5+.5*cos(6*a+i))
            row.append(p.bm.verts.new((d*cos(a),y,d*sin(a))))
        if j:
            for k in range(n):
                p.bm.faces.new([last[k-1],last[k],row[k],row[k-1]])
        else:
            p.bm.faces.new(row)
        last=row
    p.bm.faces.new(row)
    p.done(smooth=26,weighted=False)
    spin('cut',[(0,.988),(.865,.988),(.865,1.006),(0,1.006)],14)
    p=part('grain')
    for radius in (.24,.48,.72):
        torus(p,(.045,1.006,0),radius,.015,(0,1,0),14,4)
    p.done(weighted=False)

asset('frostlamp')
spin('frame',[(0,-.25),(.165,-.25),(.19,-.216),(.154,-.18),(.12,-.17),(0,-.17)],8)
spin('roof',[(0,.163),(.21,.163),(.216,.19),(.17,.215),(.081,.315),(.047,.326),(.036,.37),(0,.37)],8)
p=part('bars')
for i in range(4):
    a=(i+.5)*pi/2
    cyl(p,(.139*cos(a),-.2,.139*sin(a)),(.166*cos(a),.18,.166*sin(a)),.015,seg=6)
p.done()
spin('glass',[(0,-.19),(.134,-.19),(.154,.173),(0,.173)],8)

asset('paper')
profile=[(0,-.3),(.11,-.3)]
for j in range(1,12):
    y=(j-6)*.048
    r=.235*(1-(y/.322)**2)**.5
    profile.extend([(r-.009,y-.013),(r,y)])
spin('paper',profile+[(.11,.3),(0,.3)],12)
spin('fringe',[(0,-.47),(.036,-.465),(.018,-.36),(.04,-.35),(.021,-.327),(0,-.327)],6)

asset('book')
blocks('cover',[(0,y,0,1.02,.089,1.026) for y in (.045,.955)],.014,2)
p=part('cover')
spine=[(-.459,.005),(-.459,.995)]+[(-.459-.058*sin(i*pi/10),.5+.495*cos(i*pi/10)) for i in range(1,10)]
prism(p,spine,-.51,.51,'z')
p.done()
p=part('foil')
for z in (-.38,-.31,.31,.38):
    prism(p,[(x-.006,y) for x,y in spine],z-.013,z+.013,'z')
for s in (-1,1):
    box(p,(.467,.994,s*.447),(.083,.022,.111))
p.done()
blocks('pages',[(0,.172+i*.164,0,.974-.008*(i%2),.163,.976-.007*(i%2)) for i in range(5)],.004)

asset('chest')
blocks('wood',[(0,.252,0,.99,.504,.98)],.018)
p=part('wood')
def arch(r):
    return [(r*cos(i*pi/12),.51+.287*(r/.49)*sin(i*pi/12)) for i in range(13)]
prism(p,arch(.49),-.495,.495)
p.done(.005,1)
p=part('iron')
for x in (-.37,.37):
    prism(p,arch(.508)+arch(.48)[::-1],x-.039,x+.039)
    for z in (-.49,.49):
        box(p,(x,.261,z),(.078,.51,.035))
for y in (.047,.51):
    box(p,(0,y,0),(1,.047,1))
p.done(.004,1)
p=part('brass')
for s in (-1,1):
    prism(p,[(-.07,.59),(.07,.59),(.07,.444),(0,.384),(-.07,.444)],s*.506-.013,s*.506+.013,'z')
    for x in (-.37,.37):
        for y in (.12,.44):
            cyl(p,(x,y,s*.498),(x,y,s*.522),.019,seg=8)
p.done(.004,1)
blocks('iron',[(0,.486,z,.025,.071,.011) for z in (-.52,.52)])

asset('plinth')
p=part('body')
rim(p,0,.12,.97,.97,.04)
rim(p,.12,.21,.9,.9,.058)
rim(p,.21,.93,.966,.966,.044)
rim(p,.94,1,1,1,.016)
p.done(.009,1)
p=part('brass')
for y,w in [(.102,.975),(.207,.972),(.921,.987)]:
    rim(p,y,y+.024,w,w,.036)
p.done(.004,1)

asset('bench')
blocks('base',[(0,.048,0,.85,.096,.8),(0,.215,0,.8,.278,.72),(0,.36,0,.98,.084,.95)],.026,2)
blocks('seat',[(i*.331,.474,0,.326,.152,1) for i in (-1,0,1)],.036,3)
blocks('piping',[(i*.331,.457,0,.328,.016,1.004) for i in (-1,0,1)],.007)

for i in range(3):
    asset('memorial'+str(i))
    blocks('base',[(0,.058,0,1,.116,.34),(0,.15,0,.92,.075,.32)],.018)
    crown=[[(.42,.91),(.32,1.05),(0,1.15),(-.32,1.05),(-.42,.91)],
           [(.42,.84),(.31,.91),(.31,1.02),(0,1.18),(-.31,1.02),(-.31,.91),(-.42,.84)],
           [(.42,1.04),(.35,1.11),(-.35,1.11),(-.42,1.04)]][i]
    p=part('face')
    prism(p,[(-.42,.15),(.42,.15)]+crown,-.136,.136,'z')
    p.done(.027,2)
    p=part('relief')
    for z in (-.14,.14):
        box(p,(0,.731,z),(.064,.36,.025))
        box(p,(0,.791,z),(.355,.051,.028))
        for j in range(3):
            box(p,(0,.33+j*.059,z),(.29+.086*j,.023,.02))
    p.done()

asset('pan')
spin('rim',[(0,0),(.183,0),(.192,.04),(.184,.057),(.162,.057),(.152,.026),(0,.026)],16)
spin('pigment',[(0,.025),(.157,.025),(.16,.047),(.122,.044),(.063,.036),(0,.037)],16)

asset('lever')
blocks('mount',[(0,0,-.101,.51,.64,.097),(0,.466,-.078,.136,.36,.12),
                (0,.627,-.623,.136,.12,1.19),(0,-.17,0,.35,.184,.18)])
blocks('grip',[(0,.072,.089,.125,.455,.12),(0,.26,.12,.25,.14,.159)])
blocks('pins',[(x,y,-.041,.062,.062,.043) for x in (-.192,.192) for y in (-.253,.253)])

finish_and_export(os.path.abspath(os.path.join(os.path.dirname(__file__),'../../assets/models/details.glb')), roots)

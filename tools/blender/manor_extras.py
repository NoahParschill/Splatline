"""Articulated gallery armour and self-playing rosewood piano, in game metres."""
import os,sys,bpy,math
from math import sin,cos,pi
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from mk import reset,root,Part,box,cyl,prism,torus,sphere,finish_and_export
reset()
roots=[]
def asset(name):
    roots.append(root('manor_'+name))
    return [Part(name+'_'+m,m,roots[-1]) for m in ['steel','gold','dark','red']]
def finish(*parts):
    for p in parts:p.done(.004,2)
def ell(p,x,y,z,w,h,d):
    sphere(p,(x,y,z),1,16,10,(w,h,d))
def hoop(p,y,w,r=.011):
    torus(p,(0,y,0),w,r,(0,1,0),24,6)

st,br,ink,vel=asset('warden')
cyl(ink,(0,0,0),(0,.065,0),.41,.4,12)
hoop(br,.054,.4)
ell(st,0,.98,0,.302,.35,.184)
ell(ink,0,.78,0,.23,.17,.155)
cyl(st,(0,1.19,0),(0,1.32,0),.174,.132)
hoop(br,1.27,.152)
for i in range(3):
    cyl(st,(0,.6+i*.059,0),(0,.68+i*.059,0),.276-i*.016,.236-i*.016)
    hoop(br,.61+i*.059,.266-i*.016,.007)
for s in [-1,1]:
    x=.149*s
    ell(ink,x,.117,.052,.091,.073,.156)
    for i in range(3):box(st,(x,.16-i*.012,.065+i*.049),(.16,.035,.044))
    cyl(st,(x,.16,0),(x,.42,0),.061,.099,12)
    ell(ink,x,.45,0,.094,.1,.092)
    ell(st,x,.454,.049,.103,.096,.089)
    ell(br,x,.455,.135,.026,.026,.013)
    cyl(st,(x,.5,0),(x,.695,0),.095,.12,12)
    ell(ink,s*.31,1.09,0,.105,.148,.11)
    for i in range(3):
        ell(st,s*(.314-i*.012),1.091+i*.061,0,.142,.094,.153)
        ell(br,s*(.314-i*.012),1.094+i*.061,.15,.018,.018,.014)
    cyl(st,(s*.362,1.09,0),(s*.383,.895,.071),.076,.06,12)
    ell(ink,s*.383,.895,.071,.074,.074,.074)
    cyl(st,(s*.383,.895,.071),(s*.204,.84,.234),.092,.056,12)
    ell(st,s*.176,.84,.244,.079,.066,.059)
    cyl(br,(0,.98,.176),(s*.198,1.178,.106),.013,.009,8)
    box(vel,(s*.115,.876,-.162),(.27,.738,.045),(0,0,s*.14))
ell(br,0,1,.195,.065,.078,.017);ell(vel,0,1,.212,.04,.053,.013)
finish(st,br,ink,vel)
st,br,ink,vel=asset('helm')
ell(st,0,.128,0,.182,.218,.173)
ell(ink,0,.152,.093,.173,.088,.112)
ell(st,0,.071,.108,.174,.098,.119)
for i in range(-4,5):
    box(ink,(i*.029,.071,.226-abs(i)**2*.0022),(.01,.079,.012),(0,i*.13,0))
for s in [-1,1]:
    box(br,(s*.083,.205,.168),(.177,.018,.021),(0,s*.35,s*.14))
    ell(br,s*.181,.135,.013,.025,.048,.048)
    ell(vel,s*.199,.135,.013,.014,.026,.026)
box(br,(0,.217,.177),(.024,.146,.027))
cyl(br,(0,.294,0),(0,.37,0),.043,.032,12)
for i in range(8):
    a=pi*i/11
    ell(vel,0,.39+.134*sin(a),-.13+.139*cos(a),.04,.074,.066)
finish(st,br,ink,vel)

keys,br,wood,red=asset('nocturne')
outline=[(-.98,.52),(-.98,-.63),(-.91,-.76),(-.64,-.83),(-.36,-.82),(-.2,-.77),(.05,-.56),(.32,-.4),(.77,-.33),(.93,-.24),(.98,-.09),(.98,.52)]
for p,y,h in [(wood,.69,.195),(br,.879,.018),(wood,.895,.039)]:
    prism(p,outline,y,y+h,'y')
for x,z in [(-.848,.373),(.848,.373),(-.729,-.57)]:
    cyl(wood,(x,.065,z),(x,.712,z),.046,.078,12)
    for y,r in [(.06,.054),(.15,.054),(.58,.078),(.633,.086)]:
        cyl(br,(x,y-.017,z),(x,y+.017,z),r,r,16)
    ell(wood,x,.035,z,.036,.035,.04)
box(wood,(0,.882,.51),(1.96,.082,.39))
box(br,(0,.865,.711),(1.944,.017,.017))
box(red,(0,.949,.376),(1.73,.021,.024))
for s in [-1,1]:
    box(wood,(s*.924,.943,.52),(.119,.155,.39))
    box(br,(s*.924,1.019,.52),(.111,.008,.38))
    cyl(br,(s*.075,.18,.194),(s*.075,.714,.194),.016,seg=10)
    box(wood,(s*.33,1.11,.07),(.01,.32,.022),(-.35,0,0))
for i in range(28):
    if i%7 not in (2,6):box(wood,((i-13)*.061,.97,.455),(.036,.054,.173))
for i in [-1,0,1]:box(br,(i*.055,.144,.247),(.036,.021,.19))
box(wood,(0,.184,.198),(.28,.067,.111))
box(wood,(0,1.148,.061),(.8,.335,.04),(-.35,0,0))
box(br,(0,.99,.159),(.85,.024,.094))
for s in [-1,1]:
    box(keys,(s*.179,1.157,.092),(.34,.302,.011),(-.35,0,0))
    for j in range(9):box(wood,(s*.179,1.26-j*.024,.061+j*.0088),(.256,.004,.004))
finish(keys,br,wood,red)
finish_and_export(os.path.abspath('assets/models/manor_extras.glb'),roots)
for i,o in enumerate(roots):o.location.x=i*2.35
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath('tools/blender/ManorExtras.blend'),compress=True)

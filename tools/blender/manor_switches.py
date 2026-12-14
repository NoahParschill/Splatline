"""Estate mechanisms, local +Z faces the player. Units are metres."""
import os,sys,math,bpy
from math import sin,cos,pi
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from mk import reset,root,Part,box,cyl,torus,sphere,finish_and_export
reset()
roots=[]
def oval(p,c,a,b,d):
    sphere(p,c,1,12,7,(a,b,d))
def pin(p,x,y,z,r,h):
    cyl(p,(x,y,z),(x,y,z+h),r,r,16)
def ring(p,x,y,z,r,w=.007):
    torus(p,(x,y,z),r,w,(0,0,1),24,6)
def rod(p,a,b,r=.008):
    cyl(p,a,b,r,r,8)
for name in ['candle','latch','book','pull','lion','moon','valve','sluice','bell','spigot']:
    obj=root('manor_key_'+name)
    roots.append(obj)
    ink,br,china,gem=[Part(name+'_'+m,m,obj) for m in ['dark','gold','steel','red']]
    # Scalloped escutcheon, ivory crown, riveted enamel and a jewel socket.
    box(br,(0,0,.011),(.254,.342,.022))
    box(ink,(0,0,.025),(.237,.327,.019))
    for s in [-1,1]:
        pin(br,0,s*.138,.001,.076,.022)
        pin(ink,0,s*.138,.024,.064,.012)
        for v in [-1,1]:
            pin(br,.099*s,.141*v,.034,.011,.008)
            box(ink,(.099*s,.141*v,.043),(.014,.002,.002),(0,0,.68))
        rod(br,(.112*s,-.11,.037),(.112*s,.11,.037),.003)
    ring(br,0,.161,.043,.027,.006)
    oval(gem,(0,.161,.044),.024,.024,.014)
    box(br,(0,-.165,.038),(.034,.034,.009),(0,0,pi/4))
    if name=='candle':
        rod(br,(0,-.107,.032),(0,-.107,.115),.012)
        cyl(br,(0,-.113,.105),(0,-.081,.105),.025,.057,16)
        cyl(china,(0,-.081,.105),(0,.045,.105),.026,.024,16)
        oval(gem,(0,.079,.105),.017,.035,.017)
        oval(br,(0,.072,.118),.009,.019,.008)
        for i in [-1,1]:
            rod(br,(.039*i,-.058,.09),(.084*i,.066,.048),.005)
    elif name=='book':
        box(gem,(0,-.009,.071),(.148,.24,.066),(-.21,0,0))
        box(china,(0,.107,.079),(.128,.012,.05),(-.21,0,0))
        for y in [-.11,-.084,.062,.083]:
            box(br,(0,y,.108+.214*y),(.15,.009,.009),(-.21,0,0))
        box(br,(0,-.01,.108),(.076,.076,.01),(-.21,0,pi/4))
        pin(ink,0,-.01,.114,.021,.007)
    elif name in ['lion','latch']:
        for i in range(12):
            t=2*pi*i/12
            oval(br,(.071*cos(t),.042+.067*sin(t),.06),.021,.025,.026)
        oval(br,(0,.046,.078),.066,.061,.043)
        for s in [-1,1]:
            oval(ink,(s*.028,.057,.118),.012,.008,.006)
            oval(china,(s*.017,.018,.121),.022,.02,.014)
        oval(ink,(0,.029,.135),.014,.01,.007)
        if name=='lion':ring(br,0,-.062,.121,.068,.011)
        else:
            rod(br,(0,.009,.127),(0,-.104,.127),.012)
            box(br,(.018,-.095,.128),(.05,.024,.019))
    elif name in ['valve','sluice']:
        pin(br,0,-.01,.036,.03,.075)
        ring(br,0,-.01,.103,.096,.011)
        for i in range(6):
            a=i*pi/3
            rod(br,(0,-.01,.103),(.101*cos(a),-.01+.101*sin(a),.103))
        pin(gem,0,-.01,.111,.023,.013)
        pin(china,.092 if name=='valve' else -.092,-.01,.11,.014,.042)
    elif name=='bell':
        cyl(br,(0,-.06,.097),(0,.008,.097),.073,.043,20)
        oval(br,(0,.009,.097),.044,.052,.044)
        oval(gem,(0,-.076,.097),.022,.022,.022)
        rod(br,(0,.052,.097),(0,.098,.097),.009)
        rod(br,(0,.098,.097),(0,.098,.03),.009)
    elif name=='spigot':
        pin(br,0,0,.035,.052,.024)
        pin(br,0,0,.059,.022,.068)
        rod(br,(0,0,.124),(0,-.063,.124),.022)
        rod(br,(0,0,.092),(0,.075,.092),.012)
        rod(gem,(-.072,.075,.092),(.072,.075,.092),.016)
        oval(gem,(0,-.099,.124),.013,.024,.013)
    elif name=='moon':
        ring(br,0,-.009,.056,.097)
        for i in range(8):
            t=i*pi/4
            rod(br,(0,-.009,.06),(.09*cos(t),-.009+.09*sin(t),.06),.005)
        pin(china,0,-.009,.063,.065,.016)
        pin(ink,.025,.005,.079,.054,.006)
        box(br,(.043,.03,.091),(.025,.025,.01),(0,0,pi/4))
    else:
        pin(br,0,.06,.035,.05,.024)
        ring(br,0,.06,.065,.032)
        rod(br,(0,.06,.062),(0,-.073,.116),.014)
        rod(gem,(-.072,-.073,.116),(.072,-.073,.116),.019)
    for part in [ink,br,china,gem]:
        if part.bm.verts:part.done(.0018,1)
finish_and_export(os.path.abspath('assets/models/manor_switches.glb'),roots)
for i,o in enumerate(roots):
    o.location.x=(i%5)*.4
    o.location.z=(1-i//5)*.54
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath('tools/blender/ManorSwitches.blend'),compress=True)

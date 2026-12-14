"""Architectural kit for Sweden, in metres. Origin at front centre of each building."""
from math import atan2, cos, sin, hypot, tau
from mk import Part, box, cyl, torus, prism, sphere, root

SIDES = (-1, 1)


class Model:
    def __init__(self, name):
        self.node = root('sve_' + name)
        self.parts = {}

    def __getitem__(self, role):
        if role not in self.parts:
            self.parts[role] = Part(self.node.name + '_' + role, role, self.node)
        return self.parts[role]

    def block(self, role, x, y, z, w, h, d, angle=0):
        box(self[role], (x, y, z), (w, h, d), (0, 0, angle))

    def finish(self):
        for part in self.parts.values():
            part.done(smooth=28, weighted=False)
        return self.node


def roof(m, w, d, h, peak, z=0, x=0, over=.36, colour='tile', wall='falun'):
    # Standing seams, contrasting verge boards, boxed gutters and ridge flashing.
    half = w/2 + over
    rise = peak - h
    length = hypot(half, rise)
    angle = atan2(rise, half)
    B = m.block
    for end in (z, z+d):
        prism(m[wall], [(x-half,h-.01), (x,peak), (x+half,h-.01)], end-.06,end+.06,'z')
    for s in SIDES:
        mid = x+s*half/2
        B(colour,mid,h+rise/2+.065,z+d/2,length,.15,d+2*over,-s*angle)
        for i in range(round(d/.53)+1):
            B('seam',mid,h+rise/2+.165,z+d*i/round(d/.53),length,.048,.045,-s*angle)
        for end in (z-over,z+d+over):
            B('cream',mid,h+rise/2+.04,end,length+.12,.21,.115,-s*angle)
        B('cream',x+s*half,h-.05,z+d/2,.12,.17,d+2*over)
        B('iron',x+s*(half+.07),h-.125,z+d/2,.095,.075,d+2*over)
    B('iron',x,peak+.13,z+d/2,.21,.13,d+2*over+.2)


def window(m,x,y,z,w=1.1,h=1.15,side=-1,sidewall=False,flowers=False):
    def pane(role,u,v,t,a,b,c):
        if sidewall:
            m.block(role,x+side*t,y+v,z+u,c,b,a)
        else:
            m.block(role,x+u,y+v,z+side*t,a,b,c)
    pane('iron',0,0,.065,w+.15,h+.18,.1)
    pane('skyglass',0,0,.12,w,h,.03)
    pane('reflection',0,h*.32,.14,w,h*.3,.018)
    for s in SIDES:
        pane('cream',s*w/2,0,.15,.09,h+.14,.11)
        pane('cream',0,s*h/2,.16,w+.22,.1,.16)
        pane('cream',0,s*h/6,.155,w,.036,.045)
    pane('cream',0,0,.16,.052,h,.05)
    pane('timber',0,h/2+.1,.17,w+.32,.065,.24)
    if flowers:
        pane('blue',0,-h/2-.16,.19,w+.14,.2,.3)
        for i in range(7):
            u = (i-3)*w/7
            pane('moss',u,-h/2-.02,.3,.16,.15,.16)
            pane(('gold','cream','coral')[i%3],u,-h/2+.05+(i%2)*.07,.35,.095,.105,.1)


def house(name,w,d,h,peak,left,right,head,t):
    m = Model(name)
    B = m.block
    barn = name=='barn'
    bath = name=='sauna'
    boat = name=='boathouse'
    colour = 'cedar' if bath else 'ochre' if name=='guest' else 'falun'
    for a,b,z in ((-w/2,left,t/2),(right,w/2,t/2),(-w/2,w/2,d-t/2)):
        B(colour,(a+b)/2,h/2,z,b-a,h,t)
        B('stone',(a+b)/2,.1,z,b-a,.2,t+.055)
        n = round((b-a)/.35)
        for i in range(n):
            B('batten' if colour=='falun' else 'cedar',a+(i+.5)*(b-a)/n,h/2,z+(-1 if z<1 else 1)*t/2,.045,h-.1,.05)
    B(colour,(left+right)/2,(h+head)/2,t/2,right-left,h-head,t)
    B('cream',(left+right)/2,head+.09,0,right-left+.36,.18,.21)
    for x in (left-.075,right+.075):
        B('cream',x,head/2,-.04,.15,head,.16)
    for s in SIDES:
        x = s*w/2
        B(colour,x-s*t/2,h/2,d/2,t,h,d-2*t)
        B('stone',x-s*t/2,.1,d/2,t+.06,.2,d)
        for i in range(1,round(d/.38)):
            B('batten' if colour=='falun' else 'cedar',x,h/2,d*i/round(d/.38),.06,h-.1,.05)
        for z in (0,d):
            B('cream',x-s*.05,h/2,z,.2,h+.06,.22)
        for z in (d*.28,d*.72) if d>4 else (d/2,):
            window(m,x,1.43,z,.95,.94,s,True)
        B('timber',x-s*.12,h-.085,d/2,.25,.17,d+.3)
        if not barn:
            window(m,s*w*.285,1.4,d,.82,.97,1)
    B('timber',0,.012,d/2,w-.3,.036,d-.2)
    roof(m,w,d,h,peak,colour='iron' if bath or boat else 'tile',wall=colour)
    for z,s in ((0,-1),(d,1)):
        B('cream',0,h,z,w+.2,.12,.17)
        if peak-h>1.45:
            window(m,0,h+.66,z,.66,.7,s)
        else:
            for i in range(4):
                B('iron',0,h+.23+i*.12,z+s*.08,.74-i*.12,.07,.08)
    if barn:
        for x in (left-.94,right+.94):
            B('timber',x,1.26,-.16,1.72,2.52,.14)
            for s in SIDES:
                B('cedar',x,1.26,-.25,2.86,.11,.08,s*.98)
                B('cedar',x,1.26+s*1.14,-.26,1.73,.14,.12)
        B('iron',.72,2.71,-.18,7.6,.105,.13)
        for x in (-3.95,4.0):
            window(m,x,3.54,0,1.02,.92)
        B('cream',0,peak+.44,d/2,1.23,1.27,1.26)
        for i in range(4):
            for s in SIDES:
                B('iron',0,peak+.49+i*.13,d/2+s*.64,.91,.074,.05)
                B('iron',s*.63,peak+.49+i*.13,d/2,.05,.074,.91)
        cyl(m['iron'],(0,peak+1,d/2),(0,peak+1.93,d/2),1.31,.04,4)
        sphere(m['gold'],(0,peak+1.94,d/2),.135,8,5)
    elif boat:
        for s in SIDES:
            torus(m['cream'],(s*1.92,1.5,-.16),.35,.087,seg=16,rseg=5)
            for k in SIDES:
                B('coral',s*1.92+.35*k,1.5,-.16,.19,.16,.19)
                B('coral',s*1.92,1.5+k*.35,-.16,.16,.19,.19)
        for i in range(9):
            B('cedar',-.15,.025,-.14-i*.26,3.55,.055,.25)
    else:
        for s in SIDES:
            if bath and s<0:
                continue
            window(m,s*w*.31,1.47,0,.79 if bath else 1.17,.73 if bath else 1.16,flowers=not bath)
        x = w*.28
        for y,a,b,role in ((peak-.56,.57,2.23,'stone'),(peak+.54,.73,.15,'cream'),(peak+.7,.64,.17,'iron')):
            B(role,x,y,d*.68,a,b,a)
        if name=='villa':
            B('cedar',-1.5,.04,-.9,3.8,.08,1.8)
            for x in (-3.3,.3):
                B('cream',x,1.17,-1.55,.16,2.34,.16)
                B('timber',x,.51,-1.55,.31,1,.31)
                B('cream',x,1.06,-1.55,.37,.09,.37)
            for i in range(9):
                B('cream',-3.1+i*.21,.55,-1.55,.072,.91,.08)
            B('cream',-2.31,1,-1.55,2.04,.1,.15)
            roof(m,3.72,1.8,2.31,3.45,-1.8,-1.5,.18,'iron','blue')
            B('gold',-1.5,2.76,-1.89,.38,.38,.06,tau/8)
    return m.finish()

def crossing(jetty=False):
    m = Model('jetty' if jetty else 'bridge')
    B = m.block
    half = 1.5 if jetty else 3.35
    h = 1.05 if jetty else 1.9
    for a,b,n in ((-8.4,-2.4,3),(2.4,8.4,3)) if jetty else ((-8.4,8.4,6),):
        span = (b-a)/n
        # The playable deck is generated alongside the collision steps in Sweden.js.
        for s in SIDES:
            x = s*half
            B('cedar' if jetty else 'falun',x,h/2,(a+b)/2,.23,h,b-a)
            B('timber',x,h,(a+b)/2,.34,.1,b-a+.18)
            B('iron',x,.13,(a+b)/2,.32,.24,b-a+.15)
            for i in range(n+1):
                z = a+span*i
                B('timber',x,h/2,z,.36,h+1.05,.27)
                B('iron',x,h+.29,z,.38,.16,.28)
                if i<n:
                    for k in SIDES:
                        box(m['cream' if not jetty else 'timber'],(x+s*.14,h*.53,z+span/2),
                            (.08,.11,hypot(span-.2,h-.27)),(k*atan2(h-.27,span-.2),0,0))
    if jetty:
        for part in m.parts.values():
            for v in part.bm.verts:
                v.co.y += (8.4 - abs(v.co.z)) * .26
        for s in SIDES:
            B('timber',s*1.8,1.25,8.7,.22,2.5,.22)
            B('cream',s*1.47,2.2,8.7,.13,.98,.14,-s*.8)
        B('falun',0,2.64,8.7,4.36,.28,.3)
        B('iron',0,2.82,8.7,4.6,.1,.38)
    else:
        roof(m,7.36,17,2.4,3.8,-8.5,colour='iron')
        for z in (-8.4,-5.6,-2.8,0,2.8,5.6,8.4):
            B('timber',0,2.96,z,4.12,.15,.19)
            for s in SIDES:
                B('cedar',s*3.35,2.23,z,.23,.69,.25)
                B('cedar',s*1.85,3.04,z,3.98,.125,.15,-s*.333)
        for s in SIDES:
            z = s*8.6
            B('cream',0,2.42,z,7.5,.16,.16)
            B('blue',0,2.98,z,1.56,.84,.16)
            B('gold',0,2.98,z+s*.09,1.56,.16,.035)
            B('gold',-.22*s,2.98,z+s*.092,.16,.84,.04)
            for k in SIDES:
                for i in range(4):
                    B('cream',k*(1.1+i*.48),2.82-i*.064,z,.21,.21,.075,tau/8)
    return m.finish()


def cellar():
    m = Model('cellar')
    B = m.block
    for s in SIDES:
        B('stone',s*2.35,1.075,3,.3,2.15,6)
        for j in range(6):
            for i in range(6):
                B('stone' if (i+j)%3 else 'slate',s*2.5,.18+j*.36,i+.5,.102,.34,.983)
    for z,a,b in ((.15,-1.5,.9),(5.85,-1.15,1.15)):
        for lo,hi in ((-2.5,a),(b,2.5)):
            B('stone',(lo+hi)/2,1.075,z,hi-lo,2.15,.3)
            for i in range(6):
                B('slate' if i%2 else 'stone',(lo+hi)/2,.18+.36*i,z,hi-lo-.02,.34,.41)
        B('timber',(a+b)/2,2.095,z,b-a+.45,.19,.53)
    B('moss',0,2.325,3,6.4,.35,6.89)
    for i in range(27):
        sphere(m['moss' if i%3 else 'fern'],((i%5-2)*1.12,2.43,.5+i//5*1.04),1,7,4,(1,.29+(i%3)*.07,.88))
    for s in SIDES:
        B('stone',s*1.275,1.075,-3.65,.25,2.15,7.3)
    B('slate',0,2.275,-3.65,2.9,.25,7.3)
    for i in range(6):
        B('timber',0,2.183,-.2-i*1.37,2.31,.08,.13)
    return m.finish()


def skiff():
    m = Model('skiff')
    B = m.block
    for j in range(4):
        curve = [(.56*(1-.79*(i/5)**2)*(.72+.09*j),i*.265) for i in range(-5,6)]
        poly = curve+[(-x,z) for x,z in reversed(curve)]
        prism(m[('blue','falun','cream','cedar')[j]],poly,.04+j*.125,.17+j*.125,'y')
    for z in (-.68,0,.68):
        B('timber',0,.565,z,.96 if z else 1.15,.055,.25)
    return m.finish()


def wagon():
    m = Model('wagon')
    B = m.block
    B('timber',0,.766,0,3,.42,1.6)
    for s in SIDES:
        for x in (-1.12,1.12):
            z = s*.82
            torus(m['iron'],(x,.48,z),.42,.066,seg=16,rseg=5)
            for i in range(5):
                B('cedar',x,.48,z,.84,.052,.054,tau*i/10)
            cyl(m['gold'],(x,.48,z-.1),(x,.48,z+.1),.115,seg=8)
        for y in (.8,1.08):
            B('falun',0,y,s*.79,3,.12,.08)
    for i in range(5):
        x = (i-2)*.57
        B('hay',x,1.305,0,.557,.67+i%2*.094,1.48)
        for z in (-.42,.42):
            B('cedar',x,1.305,z,.564,.68+i%2*.094,.042)
    return m.finish()


def midsummer():
    m = Model('pole')
    cyl(m['cedar'],(0,0,0),(0,7.4,0),.19,.09,9)
    m.block('moss',0,6,0,5,.25,.25)
    for s in SIDES:
        x = s*1.88
        torus(m['moss'],(x,5.12,0),.79,.139,seg=24,rseg=6)
        for j in range(20):
            a = tau*j/20
            sphere(m[('cream','gold','blue','coral')[j%4]],(x+.79*cos(a),5.12+.79*sin(a),-.075),.136,6,4)
        for j in range(4):
            m.block('gold' if j%2 else 'blue',x+.19*(j-1.5),3.84,0,.13,.9+.14*j,.04,(j-1.5)*.24)
    for j in range(17):
        torus(m['fern'],(0,1.5+j*.33,0),.202,.078,axis=(.45,1,.2),seg=9,rseg=4)
    sphere(m['gold'],(0,7.41,0),.24,10,6)
    return m.finish()


def mill():
    m = Model('mill')
    B = m.block
    for i in range(9):
        a = i*tau/9
        sphere(m['stone' if i%2 else 'slate'],(5*cos(a),-.2,5*sin(a)),4.6,8,5,(1,.72,1))
    cyl(m['moss'],(0,0,0),(0,3.3,0),9,5,12)
    cyl(m['stone'],(0,3,0),(0,5,0),4.6,4.2,12)
    cyl(m['falun'],(0,5,0),(0,15,0),4.12,2.52,12)
    for i in range(12):
        a = i*tau/12
        cyl(m['cream'],(4.12*cos(a),5,4.12*sin(a)),(2.52*cos(a),15,2.52*sin(a)),.105,seg=5)
        cyl(m['cream'],(5*cos(a),8,5*sin(a)),(5*cos(a),9.2,5*sin(a)),.084,seg=5)
    torus(m['cream'],(0,9.2,0),5,.12,(0,1,0),12,5)
    cyl(m['timber'],(0,7.72,0),(0,8,0),5.24,seg=12)
    cyl(m['cream'],(0,14.61,0),(0,15,0),2.93,seg=12)
    cyl(m['iron'],(0,15,0),(0,18,0),3.49,.37,12)
    cyl(m['iron'],(0,13,0),(0,13,-5.7),.39,seg=10)
    for side in SIDES:
        window(m,0,10.8,side*3.13,1.05,1.5,side)
    return m.finish()


def overpass():
    m = Model('overpass')
    B = m.block
    for s in SIDES:
        prism(m['stone'],[(s*3.5,0),(s*11.5,0),(s*3.5,2.4)],-1.19,1.19,'z')
        for i in range(48):
            y = 2.45-i*.05
            B('timber' if i%5==0 else 'cedar',s*(3.5+(i+.5)/6),y-.06,0,.165,.12,2.4)
        for j in range(5):
            x = j*1.75-3.5
            B('timber',x,2.96,1.25*s,.16,1.05,.17)
            B('cream',x,3.48,1.25*s,.2,.1,.2)
            if j<4:
                for k in SIDES:
                    B('cream',x+.875,2.9,s*1.25,1.83,.08,.105,k*.4)
        B('falun',0,3.33,s*1.25,7.22,.13,.16)
        B('timber',0,2.34,s*1.18,7.25,.25,.19)
    for i in range(28):
        B('cedar' if i%3 else 'timber',-3.375+i*.25,2.44,0,.246,.12,2.49)
    return m.finish()


def moose():
    m = Model('moose')
    fur = m['hide']
    sphere(fur,(-.1,1.66,0),1,12,7,(1.27,.64,.58))
    sphere(fur,(.5,1.97,0),1,10,6,(.65,.58,.54))
    cyl(fur,(.69,1.9,0),(1.43,2.36,0),.51,.3,9)
    sphere(fur,(1.5,2.37,0),1,9,6,(.41,.4,.32))
    cyl(fur,(1.55,2.43,0),(2.03,2.06,0),.28,.22,9)
    sphere(m['iron'],(2.06,2.07,0),.22,8,5,(.91,.73,1.07))
    cyl(fur,(1.42,2.18,0),(1.39,1.78,0),.125,.03,6)
    for s in SIDES:
        sphere(m['iron'],(1.69,2.46,.275*s),.052,7,5)
        cyl(fur,(1.39,2.58,s*.17),(1.16,2.84,s*.48),.148,.021,7)
        for j in range(5):
            z = s*(.28+j*.21)
            cyl(m['cream'],(1.39,2.62+j*.07,z),(1.39,2.69+j*.07,z+s*.21),.074,.095,6)
            cyl(m['cream'],(1.39,2.62+j*.07,z),(1.62,2.88+j*.094,z+s*.13),.089,.01,6)
        for x in (-.94,.69):
            knee = x-.18 if x<0 else x+.07
            cyl(fur,(x,1.65,.37*s),(knee,.7,.42*s),.235,.097,8)
            cyl(m['timber'],(knee,.7,.42*s),(x,.08,.42*s),.099,.075,7)
            m.block('iron',x+.046,.073,.42*s,.24,.14,.18)
    return m.finish()


def paddock():
    m = Model('paddock')
    for x in (-1.7,1.7):
        m.block('timber',x,.8,0,.24,1.6,.24)
        m.block('cream',x,1.58,0,.28,.16,.28)
    for y in (.31,.75,1.19):
        m.block('cream',3.4,y,0,3.4,.15,.13)
    for x in (1.92,4.99):
        m.block('falun',x,.75,.1,.15,1.14,.13)
    m.block('falun',3.4,.75,.09,3.15,.11,.08,.29)
    for x,z,w,d,n in ((2,1.9,14,0,7),(2,10.9,10,0,5),(2,1.9,0,9,4),(16,1.9,0,9,4)):
        for y in (.43,.94):
            m.block('cedar',x+w/2,y,z+d/2,w or .09,.14,d or .09)
        for i in range(n+1):
            if d and (i==0 or (i==n and x==2)):
                continue
            u,v = x+w*i/n,z+d*i/n
            m.block('timber',u,.59,v,.18,1.18,.18)
            m.block('cream',u,1.18,v,.21,.115,.21)
    return m.finish()


def logs():
    m = Model('logs')
    for j in range(6):
        for i in range(5-j%2):
            z = (i-2+.5*(j%2))*.2
            y = .114+j*.213
            end = .5+.019*sin(i*3+j)
            cyl(m['hide' if (i+j)%3 else 'timber'],(-end,y,z),(end,y,z),.122,seg=7)
            for s in SIDES:
                cyl(m['cedar'],(s*end,y,z),(s*(end+.004),y,z),.098,seg=7)
    for s in SIDES:
        m.block('iron',s*.34,.65,0,.027,1.303,1.049)
    return m.finish()


def dinghy():
    m = Model('dinghy')
    for j in range(6):
        w = .82-.082*j
        curve = [(i*.266,w*(1-.83*(i/5)**2)) for i in range(-5,6)]
        poly = curve+[(x,-z) for x,z in reversed(curve)]
        prism(m['blue' if j!=1 else 'cream'],poly,j*.153,j*.153+.158,'y')
    m.block('timber',0,.95,0,2.64,.1,.12)
    return m.finish()


def village():
    return [
        house('villa',9,7,2.75,4.9,-.9,.3,2.15,.24),
        house('guest',8,5,2.55,4.6,-.6,.6,2.15,.24),
        house('barn',10,8,4.6,6.7,-1,2.5,2.5,.3),
        house('boathouse',5,3.8,2.7,4.3,-1.4,1.1,2.25,.22),
        house('sauna',4.2,3.6,2.25,3.5,-1.1,.3,1.95,.2),
        crossing(), crossing(True), cellar(), wagon(), skiff(), midsummer(), mill(),
        overpass(), moose(), paddock(), logs(), dinghy()
    ]

"""Model and triangulate modular towers for the surface renderer in a factory-startup scene."""
from math import cos, sin, tau
from pathlib import Path
import bpy
import json

root = Path(__file__).resolve().parents[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
mats = []
for name, color in [('Curtain glass', '276590'), ('Basalt', '1d283c'), ('Porcelain', 'b7c8df'),
                    ('Transit signal', '57ecd8'), ('Beacon', 'ffc55f'), ('Terrace', '2b9369')]:
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = [*(v / 255 for v in bytes.fromhex(color)), 1]
    mats.append(mat)
library = []


def tower(name):
    verts, loops, faces = [], [], []

    def storey(z, top, width, depth, material, x=0, y=0, bevel=.15, taper=1, shift=0, sides=0):
        """Extrude a chamfered, shifted or tapered floor plate along Blender Z."""
        base = len(verts)
        b = min(width, depth)*bevel
        w, d = width*.5, depth*.5
        rim = [(w-b,d), (-w+b,d), (-w,d-b), (-w,-d+b), (-w+b,-d), (w-b,-d), (w,-d+b), (w,d-b)]
        if sides:
            rim = [(w*cos(i*tau/sides), d*sin(i*tau/sides)) for i in range(sides)]
        n = len(rim)
        for h, s, dx in ((z, 1, 0), (top, taper, shift)):
            verts.extend((x+dx+cx*s, y+cy*s, h) for cx, cy in rim)
        for i in range(n):
            a = base + i
            c = base + (i+1) % n
            loops.append((a,c,c+n,a+n))
            faces.append(material)
        loops.append(tuple(range(base+n,base+n*2)))
        faces.append(material if material else 1)
        loops.append(tuple(reversed(range(base,base+n))))
        faces.append(1)

    def finish():
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(verts, [], loops)
        mesh.update()
        for mat in mats:
            mesh.materials.append(mat)
        for face, kind in zip(mesh.polygons,faces):
            face.material_index = kind
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.location = (len(library)*1.48,0,0)
        obj.scale.z = 3.2
        mesh.calc_loop_triangles()
        xyz = [round(u,5) for v in mesh.vertices for u in (v.co.x, v.co.z, -v.co.y)]
        triangles = [i for face in mesh.loop_triangles for i in (*face.vertices,face.material_index)]
        library.append([xyz,triangles])

    storey(0,.067,1,1,1)
    storey(.067,.080,.974,.974,3)
    storey(.08,.174,.935,.935,0)
    storey(.174,.187,.957,.957,2)
    storey(.187,.192,.914,.914,5)
    return storey, finish


s,finish = tower('Meridian')
s(.19,.62,.78,.74,0,taper=.8)
s(.61,.645,.7,.65,2)
s(.643,.865,.58,.54,0,taper=.52)
s(.865,.878,.34,.31,3)
s(.877,.95,.31,.29,1,taper=.32)
s(.95,.995,.05,.05,2)
s(.994,1,.054,.054,4)
for x in [-.368,.368]:
    s(.19,.56,.11,.44,2,x,taper=.62,shift=-x*.16)
    s(.19,.55,.114,.046,3,x,taper=.62,shift=-x*.16)
finish()

s,finish = tower('The Lattice')
s(.19,.88,.755,.745,0,bevel=.075)
for z in [.385,.595,.805]:
    s(z,z+.018,.808,.804,2)
    s(z+.018,z+.024,.795,.795,3)
for y in [-.31,.31]:
    s(.185,.99,.1,.13,1,-.38,y)
    s(.19,.979,.04,.05,3,-.426,y)
s(.88,.96,.58,.6,1)
s(.96,1,.39,.39,2)
finish()

s,finish = tower('Zenith')
s(.18,.945,.87,.87,0,sides=16,taper=.87)
for i,z in enumerate([.33,.61,.90,.946]):
    r=.91-i*.04
    s(z,z+.025,r,r,2 if i%2==0 else 1,sides=16)
    s(z+.026,z+.034,r-.03,r-.03,4,sides=16)
s(.971,1,.63,.63,1,sides=16)
finish()

s,finish=tower('Lighthouse')
for j,(x,y,w,z) in enumerate([(-.18,-.12,.454,.92),(.21,.041,.432,.662),(-.088,.258,.36,.484)]):
    s(.18,z,w,w*1.03,0,x,y)
    s(z,z+.024,w+.021,w+.015,3 if j==0 else 2,x,y)
    s(z+.024,z+.077,w*.76,w*.77,1,x,y)
    s(.18,z,.024,w*1.04,2,x+.096,y)
finish()

s,finish=tower('Gate')
for x in [-.25,.25]:
    s(.19,.974,.365,.662,0,x,bevel=.1)
    s(.19,.98,.088,.7,1,x*1.66)
    s(.97,1,.4,.718,2,x)
    s(.19,.969,.039,.693,4,x*.62)
s(.47,.53,.58,.41,1)
s(.83,.884,.598,.438,3)
finish()

s,finish=tower('Garden')
for i in range(5):
    w=.88-i*.128
    z=.19+.162*i
    s(z,z+.14,w,w,0)
    s(z+.14,z+.151,w+.043,w+.043,2)
    s(z+.151,z+.162,w+.04,w+.04,5)
finish()

out = root/'public'/'city'
out.mkdir(parents=True,exist_ok=True)
(out/'towers.json').write_text(json.dumps(library,separators=(',',':'))+'\n')
(root/'.local').mkdir(exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(root/'.local'/'Skyline.blend'))

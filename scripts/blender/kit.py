"""Model and triangulate the miniature architecture, inhabitants and courier ships."""
import bpy
import json
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
palette = ['213657','475777','a7bfd4','f0f6ff','ffb652','53e3ee','091629']
materials = []
for color in palette:
    m = bpy.data.materials.new(color)
    m.diffuse_color = [*(v/255. for v in bytes.fromhex(color)),1]
    materials.append(m)
models = {}
parts = []

def part(obj, color):
    obj.data.materials.append(materials[color])
    parts.append(obj)

def block(loc, size, color, tilt=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    ob = bpy.context.object
    ob.scale = size
    ob.rotation_euler.y = tilt
    part(ob,color)

def cylinder(x,y,z,r,top,h,color):
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=r, radius2=top, depth=h,location=(x,y,z))
    part(bpy.context.object,color)

def finish(name,offset):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = name
    data = obj.data
    data.calc_loop_triangles()
    vertices = []
    for v in data.vertices:
        x,y,z = obj.matrix_world @ v.co
        vertices.extend(round(val,5) for val in (x,z,-y))
    triangles = []
    for face in data.loop_triangles:
        color = materials.index(data.materials[face.material_index])
        triangles.extend([*face.vertices,color])
    models[name] = [vertices,triangles]
    obj.location.x += offset
    parts.clear()

# From a broad reinforced footing to a narrow antenna.
block((0,0,.115),(1,.92,.23),0)
block((-.15,0,.37),(.7,.74,.36),1)
block((.29,0,.26),(.4,.68,.34),2)
block((0,0,.58),(.64,.62,.47),0)
for z in [.31,.45,.61,.697,.79]:
    block((0,0,z),(.68,.65,.025),4)
block((0,0,.865),(.43,.48,.12),2)
cylinder(0,0,.966,.14,.044,.23,3)
block((0,0,1.08),(.092,.092,.04),5)
finish('spire',-1.6)

# A pressure suit with a backpack, cyan faceplate and dark boots.
for side in [-1,1]:
    block((.11*side,0,.198),(.16,.18,.27),2)
    block((.11*side,-.04,.081),(.19,.28,.13),6)
    block((.254*side,0,.49),(.13,.21,.33),3,.25*side)
block((0,0,.48),(.37,.28,.37),3)
block((0,.18,.47),(.32,.23,.38),1)
block((0,-.155,.53),(.27,.055,.12),4)
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,radius=.25,location=(0,0,.824))
part(bpy.context.object,3)
block((0,-.18,.83),(.36,.14,.25),5)
finish('pilot',0)

# Delta wings and two trailing plasma exhausts, nose points along +Z in Blender.
for side in [-1,1]:
    block((.19*side,0,-.08),(.16,.108,.69),2,-.68*side)
    block((.27*side,0,-.24),(.08,.091,.33),0)
    cylinder(side*.27,0,-.56,.006,.035,.36,5)
cylinder(0,0,.068,.151,.02,.89,3)
cylinder(0,0,-.39,.105,.122,.11,1)
cylinder(0,0,-.669,.008,.076,.45,4)
block((0,-.09,.075),(.125,.12,.21),5)
finish('courier',1.6)

target = ROOT / 'src' / 'generated'
target.mkdir(exist_ok=True)
(target / 'models.json').write_text(json.dumps({'palette':palette,**models},separators=(',',':'))+'\n')
temp = ROOT / '.local'
temp.mkdir(exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(temp / 'Miniatures.blend'))

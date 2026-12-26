"""Bake the sea-ice material in a new factory-startup Blender scene."""
from pathlib import Path
import bpy
from math import radians

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "worlds"
OUT.mkdir(exist_ok=True, parents=True)
TEMP = ROOT / ".local" / "ice"
TEMP.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 1
scene.cycles.device = 'CPU'
scene.render.bake.margin = 4
scene.render.image_settings.file_format = 'WEBP'
scene.render.image_settings.quality = 83
scene.render.image_settings.color_mode = 'RGB'
scene.view_settings.view_transform = 'Standard'
bpy.ops.mesh.primitive_uv_sphere_add(segments=256, ring_count=128, radius=1)
surface = bpy.context.object
surface.name = 'Borealis • glacial crust'
bpy.ops.object.shade_smooth()
mat = bpy.data.materials.new('Pressure ridges and brine')
mat.use_nodes = True
surface.data.materials.append(mat)
nodes = mat.node_tree.nodes
links = mat.node_tree.links
nodes.clear()

def node(kind, x, y, label):
    n = nodes.new('ShaderNode'+kind)
    n.location = (x, y)
    n.label = label
    return n

def feed(n, key, value):
    if isinstance(value, bpy.types.NodeSocket):
        links.new(value, n.inputs[key])
    else:
        n.inputs[key].default_value = value

def noise(coords, scale, detail, rough, warp, x, y, name):
    n = node('TexNoise', x, y, name)
    for k,v in zip(['Vector','Scale','Detail','Roughness','Distortion'], [coords,scale,detail,rough,warp]):
        feed(n, k, v)
    return n

def math(op, a, b, x, y):
    n = node('Math',x,y,op.title())
    n.operation = op
    feed(n,0,a)
    feed(n,1,b)
    return n.outputs[0]

def ramp(value, stops, x,y,label):
    n = node('ValToRGB', x,y,label)
    n.width = 225
    feed(n,0,value)
    gradient = n.color_ramp
    gradient.elements.remove(gradient.elements[1])
    for i,(position,color) in enumerate(stops):
        el = gradient.elements.new(position) if i else gradient.elements[0]
        el.position = position
        if isinstance(color,str):
            el.color = (*[(v/255.)**2.2 for v in bytes.fromhex(color)],1)
        else:
            el.color = (color,color,color,1)
    return n.outputs[0]

coords = node('TexCoord',-1850,260,'Sphere space').outputs['Object']
strain = noise(coords,2.1,6,.52,.45,-1600,20,'Ice flow')
warped = node('VectorMath',-1350,420,'Glacial drift')
warped.operation = 'MULTIPLY_ADD'
feed(warped,0,strain.outputs['Color'])
feed(warped,1,(.58,.58,.58))
feed(warped,2,coords)
flow = warped.outputs[0]
mask = noise(flow,1.66,9,.59,.19,-1120,830,'Blue brine channels').outputs[0]
detail = noise(flow,21,6,.7,.07,-1120,400,'Wind scouring').outputs[0]
faults = node('TexVoronoi',-1120,-28,'Plate boundaries')
faults.feature = 'DISTANCE_TO_EDGE'
feed(faults,'Scale',4.72)
feed(faults,'Vector',flow)
rift = ramp(faults.outputs['Distance'],[(0,.0),(.012,.42),(.032,.93),(.047,.97),(.09,.7),(.24,.64)],-870,-28,'Crevasse and pressure ridge')
rough = math('MULTIPLY',detail,.23,-850,350)
relief = math('ADD',mask,rough,-620,660)
combined = math('ADD',relief,math('MULTIPLY',rift,.16,-600,80),-375,480)
land = ramp(combined,[(.4,'06213c'),(.58,'063654'),(.65,'087187'),(.687,'1698ac'),(.721,'6bdccc'),(.753,'c3edf1'),(.823,'f4faff'),(.93,'fcfeff')],-120,620,'Frozen shelves')
height = ramp(combined,[(.45,.025),(.62,.085),(.72,.49),(.88,.96)],-120,280,'Bathymetry')
out = node('OutputMaterial',580,450,'Surface')
emission = node('Emission',270,600,'Bake')
links.new(emission.outputs[0],out.inputs[0])
bake = node('TexImage',240,10,'Bake target')
for name,value in [('ice',land),('ice-height',height)]:
    image = bpy.data.images.new(name, width=1536, height=768, alpha=False, float_buffer=True)
    links.new(value,emission.inputs[0])
    nodes.active = bake
    bake.image = image
    bpy.ops.object.bake(type='EMIT')
    # Heights are numeric fields. Raw avoids applying an sRGB transfer curve.
    scene.view_settings.view_transform = 'Raw' if name.endswith('height') else 'Standard'
    image.save_render(filepath=str(OUT / (name+'.webp')),scene=scene)
nodes.remove(bake)
nodes.remove(emission)
scene.view_settings.view_transform = 'Standard'
pbr = node('BsdfPrincipled',275,500,'Ice')
bump = node('Bump',-36,-40,'Relief')
feed(bump,'Height',height)
feed(bump,'Distance',.009)
feed(pbr,'Normal',bump.outputs[0])
feed(pbr,'Base Color',land)
feed(pbr,'Roughness',.39)
links.new(pbr.outputs[0],out.inputs[0])
bpy.ops.object.light_add(type='SUN',rotation=(radians(22),radians(-37),radians(20)))
bpy.context.object.data.energy = 3.8
bpy.ops.object.camera_add(location=(0,-4,0),rotation=(radians(90),0,0))
scene.camera = bpy.context.object
bpy.ops.wm.save_as_mainfile(filepath=str(TEMP / 'Borealis.blend'))

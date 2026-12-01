"""Generate the original Sông Xanh courtyard fixture. Units: metres."""
import bpy
from math import cos, sin, pi
from pathlib import Path
import sys

bpy.ops.wm.read_factory_settings(use_empty=True)
OUT=Path(sys.argv[sys.argv.index('--')+1])
bpy.context.scene.unit_settings.system='METRIC'

def material(name, rgb, roughness, metalness, glow=None):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    m.use_backface_culling=True
    node=m.node_tree.nodes.get("Principled BSDF")
    node.inputs["Base Color"].default_value=(*rgb,1)
    node.inputs["Roughness"].default_value=roughness
    node.inputs["Metallic"].default_value=metalness
    if glow:
        node.inputs["Emission Color"].default_value=(*glow,1)
        node.inputs["Emission Strength"].default_value=1
    return m

graphite=material("Powder-Coated Aluminum",(.043,.062,.060),.49,.48)
zinc=material("Satin-Anodized Aluminum",(.215,.241,.235),.38,.56)
gasket=material("Recessed Silicone",(.015,.021,.02),.79,.01)
diffuser=material("Warm LED Diffuser",(.89,.83,.70),.46,0,(1,.69,.40))
parts={m:[] for m in [graphite,zinc,gasket,diffuser]}

def add_mesh(name, vertices, faces, mat, smooth=False):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if smooth:
        for poly in mesh.polygons:
            poly.use_smooth=len(poly.vertices)==4
    parts[mat].append(obj)
    return obj

def turn(name, rings, mat, sides=16, center=(0,0), closed=True, smooth=True, phase=0):
    verts=[(center[0]+r*cos(phase+2*pi*k/sides),center[1]+r*sin(phase+2*pi*k/sides),z)
           for r,z in rings for k in range(sides)]
    faces=[(a*sides+k,a*sides+(k+1)%sides,(a+1)*sides+(k+1)%sides,(a+1)*sides+k)
           for a in range(len(rings)-1) for k in range(sides)]
    if closed: faces.extend((tuple(reversed(range(sides))), tuple((len(rings)-1)*sides+k for k in range(sides))))
    return add_mesh(name, verts, faces, mat, smooth)

# Level foundation, rolled service cover, tapered marine-grade aluminum pole.
turn("Anchor_Flange",[(.129,0),(.133,.009),(.133,.026),(.124,.035)],graphite,20)
turn("Service_Collar",[(.089,.033),(.091,.042),(.091,.157),(.079,.176),(.067,.180)],graphite,18)
turn("Gasket",[(.065,.179),(.066,.183),(.066,.188),(.063,.191)],gasket)
turn("Extruded_Shaft",[(.057,.188),(.055,.24),(.046,1.35),(.036,2.73),(.042,2.823),(.051,2.858)],graphite)
for i in range(4):
    a=pi/4+pi*i/2
    turn("Anchor_Bolt",[(.009,.035),(.009,.048),(.007,.052)],zinc,6,(.110*cos(a),.110*sin(a)),smooth=False)
# Upside-of-base access hatch, two recessed screw heads (one assembly graphic, not billboards).
add_mesh("Inspection_Plate",[
  (-.017,-.049,.22),(.017,-.049,.22),(.022,-.049,.23),(.022,-.047,.39),(.017,-.047,.40),
  (-.017,-.047,.40),(-.022,-.047,.39),(-.022,-.049,.23),
  (-.017,-.055,.22),(.017,-.055,.22),(.022,-.055,.23),(.022,-.053,.39),(.017,-.053,.40),
  (-.017,-.053,.40),(-.022,-.053,.39),(-.022,-.055,.23)],
  [tuple(reversed(range(8))),tuple(range(8,16))]+[(i,(i+1)%8,8+(i+1)%8,8+i) for i in range(8)],gasket)
# Distinct upper adapter, upward flare, shallow metal canopy with a rolled hem and underside pocket.
turn("Thread_Cover",[(.047,2.807),(.047,2.823),(.051,2.831),(.051,2.849)],zinc,18)
turn("Spun_Canopy",[(.052,2.843),(.062,2.855),(.120,2.879),(.216,2.910),(.242,2.942),(.246,2.981),
     (.238,3.001),(.204,3.023),(.145,3.043),(.092,3.054),(.038,3.062),(.016,3.066)],graphite,24)
# The visible optic lives around 2.95 m above the base, under a real projecting hood.
# Optic projects just past the tapered body at this elevation, while the rim covers glare from above.
turn("Recessed_Lens_Bezel",[(.206,2.906),(.217,2.914),(.242,2.940),(.253,2.950),(.253,2.967),(.247,2.975)],zinc,24)
turn("Optic",[(.226,2.919),(.238,2.931),(.245,2.949),(.247,2.956),(.245,2.960)],diffuser,24)
# Group by finish so each material costs one instanced draw in Three.
for mat, objs in parts.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]
    if len(objs)>1: bpy.ops.object.join()
    obj=bpy.context.view_layer.objects.active
    obj.name="LED_Optic" if mat==diffuser else "Lamp_"+mat.name.split()[0]
    obj.data.name=obj.name
bpy.ops.export_scene.gltf(filepath=str(OUT),export_format="GLB",export_yup=True,
    export_texcoords=False,export_normals=True,export_materials='EXPORT',export_animations=False)

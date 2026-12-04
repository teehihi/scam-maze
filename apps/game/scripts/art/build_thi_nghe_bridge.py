"""Rebuild the SCAMMAZE Thị Nghè visual kit in Blender (metric, Y-up glTF).

blender -b -t 2 --python scripts/art/build_thi_nghe_bridge.py -- /tmp/thi-nghe-rail-kit.raw.glb
gltf-transform meshopt /tmp/thi-nghe-rail-kit.raw.glb public/assets/saigon/bridges/thi-nghe-rail-kit.glb
Pass --preview after the output to render an isolated asset proof, not a game frame.
"""
import math
import sys
from collections import defaultdict
from pathlib import Path
import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
out = Path(args[0] if args and args[0] != "--preview" else "public/assets/saigon/bridges/thi-nghe-rail-kit.glb").resolve()
bpy.ops.wm.read_factory_settings(use_empty=True)
parts = defaultdict(lambda: [[], [], []])

def add_prism(mat, x, y, z, width, height, depth, bevel=0):
    """glTF world x, height y and length z; Blender switches axes on export."""
    w, d = width/2, depth/2
    b = min(bevel, w*.45, d*.45)
    rim = [(-w+b,-d),(w-b,-d),(w,-d+b),(w,d-b),(w-b,d),(-w+b,d),(-w,d-b),(-w,-d+b)] if b else [(-w,-d),(w,-d),(w,d),(-w,d)]
    vertices, faces, shade = parts[mat]
    offset = len(vertices)
    for lvl in [-height/2, height/2]:
        for dx,dz in rim:
            vertices.append((x+dx,-(z+dz),y+lvl))
    n=len(rim)
    for idx in range(n):
        faces.append(tuple(offset+i for i in (idx,idx+n,(idx+1)%n+n,(idx+1)%n)))
        shade.append(.90 if idx % 2 else .98)
    faces.append(tuple(offset+i for i in range(n)));shade.append(.85)
    faces.append(tuple(offset+n+i for i in range(n-1,-1,-1)));shade.append(1.)

def add_fascia(sign):
    """Single precast section, thin coping and a chamfered, recessed lower web."""
    # Outboard face steps gently back from the rounded cap into the underside.
    section = [
        (11.860, .193), (12.155, .193), (12.188, .176),
        (12.192, .154), (12.179, .137), (12.145, .124),
        (12.145, -.101), (12.091, -.173), (12.020, -.195), (11.860, -.195),
    ]
    face_tones = [
        (1.00,1.00), (1.00,.96), (.96,.91), (.91,.82), (.82,.62),
        (.94,.84), (.84,.70), (.70,.66), (.66,.66), (.82,1.00),
    ]
    verts, faces, shade = parts["Canal concrete fascia"]
    n = len(section)
    start = len(verts)
    # Add rings before export; the runtime uses one height profile for rails and road.
    steps=68
    for ring in range(steps+1):
        z=-13.60+27.2*ring/steps
        for x,y in section:
            verts.append((x*sign,-z,y))
    def put(indices, tones):
        if sign > 0:
            indices, tones = indices[::-1], tones[::-1]
        faces.append(tuple(start+i for i in indices))
        shade.append(tones)
    for ring in range(steps):
        offset=ring*n
        for i,(upper,lower) in enumerate(face_tones):
            j=(i+1)%n
            put((offset+i,offset+j,offset+j+n,offset+i+n),(upper,lower,lower,upper))
    put(tuple(range(n-1,-1,-1)),(.88,)*n)
    put(tuple(range(steps*n,(steps+1)*n)),(.88,)*n)

def material(name, rgb, metallic, roughness):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    m.use_backface_culling=True
    p=m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value=(*rgb,1)
    p.inputs["Metallic"].default_value=metallic
    p.inputs["Roughness"].default_value=roughness
    m.diffuse_color=(*rgb,1)
    return m

mats = {
    "Canal concrete fascia":material("Canal concrete fascia",(.74,.73,.69),0,.83),
    "Weathered green steel":material("Weathered green steel",(.10,.26,.20),.36,.53),
    "White kerb marks":material("White kerb marks",(.76,.72,.60),0,.78),
    "Red kerb marks":material("Red kerb marks",(.48,.085,.054),0,.80),
}
DECK_HALF=12.2
RAIL_DATUM=DECK_HALF-.275  # the widest chamfered end stays 1 cm inside the deck
for sign in (-1,1):
    x=sign*(RAIL_DATUM+.095)
    add_fascia(sign)
    # Regular posts, inset frames and vertical pickets. One joined mesh for all steel.
    posts=[-13.22+i*26.44/14 for i in range(15)]
    for z in posts:
        add_prism("Weathered green steel",x,.62,z,.075,.92,.075,.011)
        add_prism("Weathered green steel",x,.185,z,.13,.052,.13,.014)
    for z0,z1 in zip(posts,posts[1:]):
        z=(z0+z1)*.5
        add_prism("Weathered green steel",x,1.068,z,.079,.065,z1-z0+.03,.014)
        add_prism("Weathered green steel",x,.337,z,.039,.043,z1-z0-.035)
        for j in range(1,8):
            add_prism("Weathered green steel",x,.685,z0+(z1-z0)*j/8,.034,.685,.036)
    for i in range(28):
        mark="Red kerb marks" if i%2 else "White kerb marks"
        add_prism(mark,sign*11.892,.194,-12.96+i*.96,.052,.001,.91)
    # A low rounded anchor shoe instead of stacked concrete blocks.
    for z in (-13.22,13.22):
        add_prism("Canal concrete fascia",x,.221,z,.22,.054,.285,.035)

for key,(verts,faces,shade) in parts.items():
    mesh=bpy.data.meshes.new(key+" geometry")
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    obj=bpy.data.objects.new(key,mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mats[key])
    uv=mesh.uv_layers.new(name="Tile 2.2m")
    tint=mesh.color_attributes.new(name="Tint",type="FLOAT_COLOR",domain="CORNER")
    for polygon,level in zip(mesh.polygons,shade):
        levels = (level,) * len(polygon.loop_indices) if isinstance(level, float) else level
        for index, gain in zip(polygon.loop_indices, levels):
            px,py,pz=mesh.vertices[mesh.loops[index].vertex_index].co
            u,v=(py,pz) if abs(polygon.normal.x)>.7 else (px,pz) if abs(polygon.normal.y)>.7 else (px,py)
            uv.data[index].uv=(u/2.2,v/2.2)
            tint.data[index].color=(gain,gain,gain,1)
    bpy.context.view_layer.objects.active=obj
    obj.select_set(True)

out.parent.mkdir(exist_ok=True, parents=True)
bpy.ops.export_scene.gltf(filepath=str(out),export_format="GLB",export_yup=True,export_animations=False,export_cameras=False,export_lights=False)
if "--preview" in args:
    # Isolated look-development fixture, not exported or included in game.
    # Attach the same existing tiled map used by the runtime after GLB export.
    assets = Path(__file__).resolve().parents[2]/"public/assets"
    concrete_map = assets/"saigon/bridges/thi-nghe-precast.webp"
    if concrete_map.is_file():
        nodes=mats["Canal concrete fascia"].node_tree.nodes
        image=nodes.new("ShaderNodeTexImage")
        image.image=bpy.data.images.load(str(concrete_map))
        tint_attr=nodes.new("ShaderNodeVertexColor")
        tint_attr.layer_name="Tint"
        mix=nodes.new("ShaderNodeMixRGB")
        mix.blend_type="MULTIPLY"; mix.inputs[0].default_value=1
        links=mats["Canal concrete fascia"].node_tree.links
        links.new(image.outputs["Color"],mix.inputs[1])
        links.new(tint_attr.outputs["Color"],mix.inputs[2])
        finish=nodes.new("ShaderNodeMixRGB")
        finish.blend_type="MULTIPLY"; finish.inputs[0].default_value=1
        finish.inputs[2].default_value=(*mats["Canal concrete fascia"].diffuse_color[:3],1)
        links.new(mix.outputs[0], finish.inputs[1])
        links.new(finish.outputs[0],nodes.get("Principled BSDF").inputs["Base Color"])
    def cube(name,loc,scale,mat):
        bpy.ops.mesh.primitive_cube_add(size=1,location=loc)
        o=bpy.context.object;o.name=name;o.dimensions=scale;o.data.materials.append(mat)
        bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    def photo(mat, name, tile):
        nodes=mat.node_tree.nodes
        texture=nodes.new("ShaderNodeTexImage")
        texture.image=bpy.data.images.load(str(assets / name))
        uv=nodes.new("ShaderNodeTexCoord")
        scale=nodes.new("ShaderNodeVectorMath")
        scale.operation="SCALE"
        scale.inputs[3].default_value=1/tile
        links=mat.node_tree.links
        links.new(uv.outputs["Object"],scale.inputs[0])
        links.new(scale.outputs[0],texture.inputs["Vector"])
        links.new(texture.outputs["Color"],nodes.get("Principled BSDF").inputs["Base Color"])
    road=material("preview asphalt",(.13,.14,.145),0,.92)
    walk=material("preview sidewalk",(.40,.42,.40),0,.88)
    photo(road,"testbus/ow/images/survey/map.webp",10)
    photo(walk,"testbus/ow/images/drive-look/slab-map.webp",1.2)
    water=material("preview canal",(.032,.12,.124),.28,.23)
    bed=material("preview canal bank",(.26,.30,.25),0,.95)
    cube("Road (fixture)",(0,0,-.039),(21.2,46,.08),road)
    for x in [-11.4,11.4]:cube("Sidewalk (fixture)",(x,0,.10),(1.6,41,.14),walk)
    cube("Water (fixture)",(0,0,-.54),(98,24,.15),water)
    for z in [-23,23]:cube("Banks (fixture)",(0,z,-.60),(96,22,1.01),bed)
    bpy.ops.object.light_add(type='SUN',location=(0,0,10))
    bpy.context.object.rotation_euler=(math.radians(33),math.radians(-25),math.radians(-27))
    bpy.context.object.data.energy=3.0
    scene=bpy.context.scene
    scene.world=bpy.data.worlds.new("Preview atmosphere")
    scene.world.use_nodes=True
    scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.38,.49,.55,1)
    scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.75
    bpy.ops.object.camera_add(location=(28,-31,6))
    cam=bpy.context.object
    cam.rotation_euler=(Vector((5,-2.5,.15))-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.lens=40;scene.camera=cam
    scene.render.engine="CYCLES";scene.cycles.samples=48
    scene.cycles.use_denoising=False
    scene.render.resolution_x=1280;scene.render.resolution_y=720;scene.render.resolution_percentage=100
    scene.render.filepath=str(out.with_suffix(".png"))
    bpy.ops.render.render(write_still=True)

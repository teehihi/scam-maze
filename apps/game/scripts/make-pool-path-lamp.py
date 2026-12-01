"""Adapt the supplied CC BY 4.0 Streetlight GLB for the pool walk.
Run: blender -b -t 1 --python scripts/make-pool-path-lamp.py -- streetlight.glb output.glb
"""
import bpy
import json
import struct
import sys
from pathlib import Path
from mathutils import Vector

source, output = map(Path, sys.argv[sys.argv.index("--") + 1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
parts = {
    "Bottom_Metall_0": ("Cast_Iron_Post", .22, "iron"),
    "Lamp__0": ("Lantern_Cage", .64, "iron"),
    "LampCrystal_Glass_0": ("Lantern_Glass", 1.0, "glass"),
    "Bottom.001_Metall_0": ("Decorative_Collar", .19, "iron"),
}
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
assert set(o.name for o in meshes) == set(parts), [o.name for o in meshes]

for o in meshes:
    world = o.matrix_world.copy()
    o.parent = None
    o.matrix_world.identity()
    o.data.transform(world)
bpy.context.view_layer.update()
box = lambda obj, idx, op: op(v.co[idx] for v in obj.data.vertices)
lo = min(box(o, 2, min) for o in meshes)
glass = next(o for o in meshes if parts[o.name][2] == "glass")
mid = (box(glass, 2, min) + box(glass, 2, max)) / 2
scale = 2.95 / (mid - lo)
origin = Vector(((box(glass, 0, min) + box(glass, 0, max)) / 2,
                 (box(glass, 1, min) + box(glass, 1, max)) / 2, lo))
assert 0.001 < scale < 10

def material(name, rgb, roughness, metal, emission=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True
    node = mat.node_tree.nodes.get("Principled BSDF")
    node.inputs["Base Color"].default_value = (*rgb, 1)
    node.inputs["Roughness"].default_value = roughness
    node.inputs["Metallic"].default_value = metal
    if emission:
        node.inputs["Emission Color"].default_value = (*emission, 1)
        node.inputs["Emission Strength"].default_value = 1
    return mat

materials = {
    "iron": material("Weathered Cast Iron", (.065, .058, .047), .57, .26),
    "glass": material("Warm Frosted Lantern Glass", (.41, .33, .19), .57, 0, (1, .61, .27)),
}
for o in meshes:
    name, ratio, finish = parts[o.name]
    o.name = o.data.name = name
    for v in o.data.vertices:
        v.co = (v.co - origin) * scale
    o.data.materials.clear()
    o.data.materials.append(materials[finish])
    if ratio < 1:
        bpy.context.view_layer.objects.active = o
        decimate = o.modifiers.new("Runtime triangle budget", "DECIMATE")
        decimate.ratio = ratio
        bpy.ops.object.modifier_apply(modifier=decimate.name)
for o in list(bpy.context.scene.objects):
    if o.type != "MESH":
        bpy.data.objects.remove(o, do_unlink=True)

bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB")
# Preserve the source's authorship, license and attribution in the shipped file.
def read_glb(path):
    data = path.read_bytes()
    length = struct.unpack_from("<I", data, 12)[0]
    return json.loads(data[20:20+length]), data[20+length:]

original, _ = read_glb(source)
asset, body = read_glb(output)
asset["asset"]["extras"] = {
    **original["asset"]["extras"],
    "modifications": "Simplified geometry, normalized scale, replaced materials with weathered iron and emissive frosted glass.",
}
metadata = json.dumps(asset, ensure_ascii=True, separators=(",", ":")).encode("utf-8")
metadata += b" " * (-len(metadata) % 4)
output.write_bytes(struct.pack("<4sIIII", b"glTF", 2, 20+len(metadata)+len(body),
                               len(metadata), 0x4E4F534A) + metadata + body)
print([(o.name, len(o.data.polygons)) for o in meshes])

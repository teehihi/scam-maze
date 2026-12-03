"""Build localhost-only NPC derivatives from unpacked, licensed Humano FBX/LOD2 maps.

Usage: blender -b -t 2 --python apps/game/scripts/prepare-humano-motion.py -- PRIVATE_INPUT apps/game/.private-assets
PRIVATE_INPUT holds the LOD2 FBX and matching 1K Color01, Alpha (when supplied), Normal-LOD2 and Roughness JPEGs.
"""
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree


MODELS = {
    "045-3745-W5": "humano-walk-w5.glb",
    "053-2187-ST3": "humano-talk-st3.glb",
    "066-6642-SL3": "humano-listen-sl3.glb",
    "065-6052-W3": "humano-walk-w3.glb",
}


def normalize_material(original, maps, stem, alpha):
    """Build only the PBR inputs consumed by glTF; FBX specular isn't metallic."""
    original.use_nodes = True
    nodes = original.node_tree.nodes
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    pbr = nodes.new("ShaderNodeBsdfPrincipled")
    links = original.node_tree.links
    links.new(pbr.outputs["BSDF"], output.inputs["Surface"])
    pbr.inputs["Metallic"].default_value = 0
    pbr.inputs["Roughness"].default_value = 0.78

    def texture(suffix, colorspace):
        file = maps / f"{stem}_{suffix}_1K.jpg"
        if not file.is_file():
            return None
        node = nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(str(file), check_existing=True)
        node.image.colorspace_settings.name = colorspace
        return node

    color = texture("Color01", "sRGB")
    if color is None:
        raise ValueError(f"Missing required color map for {stem}")
    mask_node = texture("Alpha", "Non-Color") if alpha else None
    if mask_node is not None:
        # Blender glTF can reliably export alpha as MASK with factor 1.0 and a connected
        # map. Pack the alpha directly into the base-color texture to make it portable.
        rgba = np.empty(1024 * 1024 * 4, dtype=np.float32)
        mask = np.empty_like(rgba)
        color.image.pixels.foreach_get(rgba)
        mask_node.image.pixels.foreach_get(mask)
        rgba[3::4] = mask[0::4]
        packed = bpy.data.images.new(f"{stem}-color-mask", 1024, 1024, alpha=True)
        packed.pixels.foreach_set(rgba)
        packed.pack()
        color.image = packed
        threshold = nodes.new("ShaderNodeMath")
        threshold.operation = "GREATER_THAN"
        threshold.inputs[1].default_value = 0.5
        links.new(color.outputs["Alpha"], threshold.inputs[0])
        links.new(threshold.outputs[0], pbr.inputs["Alpha"])
    links.new(color.outputs["Color"], pbr.inputs["Base Color"])
    normal = texture("Normal-LOD2", "Non-Color")
    if normal:
        normal_map = nodes.new("ShaderNodeNormalMap")
        normal_map.inputs["Strength"].default_value = 0.7
        links.new(normal.outputs["Color"], normal_map.inputs["Color"])
        links.new(normal_map.outputs["Normal"], pbr.inputs["Normal"])
    roughness = texture("Roughness", "Non-Color")
    if roughness:
        links.new(roughness.outputs["Color"], pbr.inputs["Roughness"])


def simplify(mesh, budget):
    bpy.context.view_layer.objects.active = mesh
    mesh.data.calc_loop_triangles()
    count = len(mesh.data.loop_triangles)
    if count > budget:
        modifier = mesh.modifiers.new("NPC triangle budget", "DECIMATE")
        modifier.ratio = budget / count
        if len(mesh.modifiers) > 1:
            bpy.ops.object.modifier_move_up(modifier=modifier.name)
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    mesh.data.calc_loop_triangles()
    return len(mesh.data.loop_triangles)


def vertices(mesh):
    array = np.empty(len(mesh.data.vertices) * 3, dtype=np.float32)
    mesh.data.vertices.foreach_get("co", array)
    return array.reshape(-1, 3)


def compress_cloth(mesh, budget, begin, end, target_count):
    """Approximate the vendor's dense cloth cache using reusable low-rank morph targets."""
    scene = bpy.context.scene
    depsgraph = bpy.context.evaluated_depsgraph_get()
    frames = list(range(begin, end, 3)) + [end]
    snapshots = []
    for frame in frames:
        scene.frame_set(frame)
        snapshots.append(vertices(mesh.evaluated_get(depsgraph)))
    mesh.shape_key_clear()
    base = snapshots[0]
    mesh.data.vertices.foreach_set("co", base.ravel())
    tree = KDTree(len(base))
    for index, co in enumerate(base):
        tree.insert(Vector(co), index)
    tree.balance()
    simplify(mesh, budget)
    reduced = vertices(mesh)
    nearest = [tree.find(Vector(co))[1] for co in reduced]
    delta = (np.stack(snapshots)[:, nearest, :] - base[nearest]).reshape(len(frames), -1)
    # Diagonalize frame×frame covariance instead of a very wide dense SVD.
    eigen, modes = np.linalg.eigh(delta @ delta.T)
    keep = np.argsort(eigen)[-min(target_count, len(eigen)) :][::-1]
    basis = modes[:, keep]
    components = basis.T @ delta
    error = delta - basis @ components
    rms_mm = math.sqrt(float((error ** 2).sum()) / (len(frames) * len(reduced))) * 1000
    print(f"cloth: {len(keep)} targets, sampled RMS displacement error {rms_mm:.2f} mm", flush=True)
    if rms_mm > 5:
        raise ValueError("Cloth compression exceeded 5 mm RMS displacement error")
    mesh.shape_key_add(name="Basis")
    for index, (weights, offsets) in enumerate(zip(basis.T, components)):
        shape = mesh.shape_key_add(name=f"Cloth {index + 1:02d}")
        tolerance = 1e-6
        scale = max(tolerance, float(np.max(np.abs(weights))))
        shape.slider_min = -1
        shape.slider_max = 1
        shape.data.foreach_set("co", (reduced + offsets.reshape(-1, 3) * scale).ravel())
        for frame, weight in zip(frames, weights):
            shape.value = float(weight / scale)
            shape.keyframe_insert(data_path="value", frame=frame)
    scene.frame_set(begin)


def main():
    maps_arg, output_arg, *models = sys.argv[sys.argv.index("--") + 1 :]
    maps, output = Path(maps_arg), Path(output_arg)
    maps, output = maps.resolve(), output.resolve()
    if output.name != ".private-assets":
        raise ValueError("Licensed files can only be written directly to .private-assets")
    output.mkdir(parents=True, exist_ok=True)
    for id_ in models or MODELS:
        filename = MODELS[id_]
        stem = f"Humano_Anim_{id_}"
        path = maps / f"{stem}_01_LOD2.fbx"
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.fbx(filepath=str(path))
        scene = bpy.context.scene
        rig, = (o for o in scene.objects if o.type == "ARMATURE")
        begin, end = map(round, rig.animation_data.action.frame_range)
        scene.frame_start = begin
        scene.frame_end = end
        scene.frame_set(begin)
        meshes = [o for o in scene.objects if o.type == "MESH"]
        for mesh in meshes:
            for layer in list(mesh.data.color_attributes):
                mesh.data.color_attributes.remove(layer)
            if len(mesh.vertex_groups) == 0 and mesh.data.shape_keys:
                compress_cloth(mesh, 2500, begin, end, 28 if id_ == "065-6052-W3" else 14)
            else:
                if mesh.data.shape_keys:
                    mesh.shape_key_clear()  # facial micro-animation omitted from budgeted street representation
                simplify(mesh, 5500 if len(meshes) > 1 else 8000)
            for material in list(mesh.data.materials):
                if material:
                    normalize_material(material, maps, stem, alpha=True)
            print(f"{id_}: {mesh.name}, {len(mesh.data.loop_triangles)} triangles", flush=True)
        bpy.ops.export_scene.gltf(
            filepath=str(output / filename), export_format="GLB", export_image_format="AUTO",
            export_animations=True, export_animation_mode="SCENE",
            export_anim_scene_split_object=False, export_frame_step=2,
            export_frame_range=True, export_anim_slide_to_zero=True,
            export_optimize_animation_size=True, export_optimize_animation_keep_anim_armature=False,
            export_morph_normal=False,
        )
        print(f"Exported {filename}, {(output / filename).stat().st_size} bytes", flush=True)


if __name__ == "__main__":
    main()

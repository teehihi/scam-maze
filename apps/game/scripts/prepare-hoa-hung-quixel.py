"""Extract the licensed Fab Low pack into the local-only Hòa Hưng dev preview.

Run this script with Blender 4.x: blender -b --python-exit-code 1 --python
apps/game/scripts/prepare-hoa-hung-quixel.py -- /path/to/Fab-Low.zip
"""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json
import shutil
import struct
import sys

import bpy
import numpy as np

SURFACES = ("ugiscdsew", "ug3sbcady", "ugtmehro")
SCANS = ("ukigcctfa", "tgdtfg0da", "tl0kcdmiw")


def surface_files():
    return [f"{asset}/{asset}_1K_{kind}.jpg" for asset in SURFACES
            for kind in ("Albedo", "Normal", "Roughness", "AO")]


def scan_files():
    return [name for asset in SCANS for name in (f"{asset}/{asset}.fbx", *(
        f"{asset}/{asset}_1K_{kind}.jpg" for kind in ("BaseColor", "Normal", "Roughness")
    ))]


def reuse_scan_roughness_jpeg(glb, original_jpeg, image_name):
    """Avoid Blender's expanded ORM PNG when its only sampled value is the original green channel."""
    data = glb.read_bytes()
    magic, version, total = struct.unpack_from("<4sII", data)
    json_size, json_type = struct.unpack_from("<I4s", data, 12)
    bin_start = 20 + json_size
    bin_size, bin_type = struct.unpack_from("<I4s", data, bin_start)
    document = json.loads(data[20:bin_start])
    if (magic, version, total, json_type, bin_type, bin_start + 8 + bin_size) != (
            b"glTF", 2, len(data), b"JSON", b"BIN\0", len(data)) or len(document["buffers"]) != 1:
        raise ValueError("Unexpected Hòa Hưng GLB layout")
    images, textures, views = (document[key] for key in ("images", "textures", "bufferViews"))
    targets = [i for i, image in enumerate(images) if image.get("name") == image_name
               and image.get("mimeType") == "image/png"]
    if len(targets) != 1:
        return
    image_index = targets[0]
    texture_ids = {i for i, t in enumerate(textures) if t.get("source") == image_index}
    if not texture_ids:
        return
    for material in document["materials"]:
        pbr = material.get("pbrMetallicRoughness", {})
        mr = pbr.get("metallicRoughnessTexture", {}).get("index")
        if mr in texture_ids:
            if pbr.get("metallicFactor") != 0:
                return
        if any(value.get("index") in texture_ids for key, value in (*material.items(), *pbr.items())
               if key.endswith("Texture") and key != "metallicRoughnessTexture" and isinstance(value, dict)):
            return
    image = images[image_index]
    view_index = image["bufferView"]
    blob = data[bin_start + 8:]
    view = views[view_index]
    start = view.get("byteOffset", 0)
    original = original_jpeg.read_bytes()
    if len(original) >= view["byteLength"]:
        return

    # The authored Blender job owns these files. Confirm GREEN equality before replacing any bytes.
    with TemporaryDirectory() as tmp:
        check = Path(tmp) / "packed.png"
        check.write_bytes(blob[start:start + view["byteLength"]])
        old, new = (bpy.data.images.load(str(file)) for file in (check, original_jpeg))
        try:
            if tuple(old.size) != tuple(new.size):
                return
            pixels = [np.empty(len(img.pixels), dtype=np.float32) for img in (old, new)]
            for img, buffer in zip((old, new), pixels):
                img.colorspace_settings.name = "Non-Color"
                img.pixels.foreach_get(buffer)
            if not np.array_equal(pixels[0][1::4], pixels[1][1::4]):
                return
        finally:
            bpy.data.images.remove(old)
            bpy.data.images.remove(new)

    rebuilt = bytearray()
    for i, view in enumerate(views):
        offset = view.get("byteOffset", 0)
        payload = original if i == view_index else blob[offset:offset + view["byteLength"]]
        view["byteOffset"] = len(rebuilt)
        view["byteLength"] = len(payload)
        rebuilt.extend(payload)
        rebuilt.extend(b"\0" * (-len(rebuilt) % 4))
    image["mimeType"] = "image/jpeg"
    document["buffers"][0]["byteLength"] = len(rebuilt)
    header = json.dumps(document, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    glb.write_bytes(struct.pack("<4sIII4s", b"glTF", 2, 28 + len(header) + len(rebuilt), len(header), b"JSON")
                    + header + struct.pack("<I4s", len(rebuilt), b"BIN\0") + rebuilt)


def convert_scan(asset, source, dest):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(source / f"{asset}.fbx"))
    material = bpy.data.materials.new(asset)
    material.use_nodes = True
    tree = material.node_tree
    principled = tree.nodes.get("Principled BSDF")
    for kind, socket in (("BaseColor", "Base Color"), ("Normal", "Normal"),
                         ("Roughness", "Roughness")):
        texture = tree.nodes.new("ShaderNodeTexImage")
        texture.image = bpy.data.images.load(str(source / f"{asset}_1K_{kind}.jpg"))
        if kind != "BaseColor":
            texture.image.colorspace_settings.name = "Non-Color"
        color = texture.outputs["Color"]
        if kind == "Normal":
            normal = tree.nodes.new("ShaderNodeNormalMap")
            tree.links.new(color, normal.inputs["Color"])
            color = normal.outputs["Normal"]
        tree.links.new(color, principled.inputs[socket])
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            obj.data.materials.clear()
            obj.data.materials.append(material)
    glb = dest / f"{asset}.glb"
    bpy.ops.export_scene.gltf(filepath=str(glb),
                             export_format="GLB", export_apply=True, export_lights=False)
    reuse_scan_roughness_jpeg(glb, source / f"{asset}_1K_Roughness.jpg", f"{asset}_1K_Roughness")


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if len(args) != 1:
        raise SystemExit("Pass the original Fab Low ZIP path after --.")
    output = Path(__file__).resolve().parents[1] / ".private-assets" / "hoa-hung"
    with TemporaryDirectory() as tmp, ZipFile(Path(args[0]).expanduser()) as zip_file:
        temp = Path(tmp)
        wanted = surface_files() + scan_files()
        missing = set(wanted) - set(zip_file.namelist())
        if missing:
            raise ValueError("Wrong Fab pack; missing " + ", ".join(sorted(missing)))
        for entry in wanted:
            target = temp / entry
            target.parent.mkdir(exist_ok=True)
            with zip_file.open(entry) as source, target.open("wb") as dest:
                shutil.copyfileobj(source, dest)
        out = temp / "out"
        out.mkdir()
        for entry in surface_files():
            shutil.copy2(temp / entry, out / Path(entry).name)
        for asset in SCANS:
            convert_scan(asset, temp / asset, out)
        output.mkdir(parents=True, exist_ok=True)
        for asset in out.iterdir():
            shutil.copy2(asset, output / asset.name)
    print(f"Ready: {output}")


if __name__ == "__main__":
    main()

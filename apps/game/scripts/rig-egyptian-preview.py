"""Blender 4.3 (background): rig one standing figure from the provided multi-figure GLB.

No game assets or source files are read implicitly. Source and output stay outside public/.
"""
import argparse
import math
from pathlib import Path
import sys

import bpy
from mathutils import Quaternion, Vector


def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    result = {}
    for weights, multiplier in ((a, 1 - t), (b, t)):
        for name, weight in weights.items():
            result[name] = result.get(name, 0) + weight * multiplier
    return result


def one(name):
    return {name: 1.0}


def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--blend", type=Path)
    parser.add_argument("--renders", type=Path)
    return parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])


def import_standing_figure(source):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    actors = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"
              and obj.name.startswith("Slave_Material.")]
    if len(actors) != 1:
        raise ValueError("Expected exactly one short-hem standing figure in this source")
    actor = actors[0]
    world = actor.matrix_world.copy()
    for other in list(bpy.context.scene.objects):
        if other != actor:
            bpy.data.objects.remove(other, do_unlink=True)
    actor.parent = None
    actor.matrix_world.identity()
    actor.location = (0, 0, 0)
    actor.rotation_euler = (0, 0, 0)
    actor.scale = (1, 1, 1)
    actor.data.transform(world)
    coords = [v.co for v in actor.data.vertices]
    x0 = (min(v.x for v in coords) + max(v.x for v in coords)) / 2
    z0 = min(v.z for v in coords)
    for vertex in actor.data.vertices:
        vertex.co.x -= x0
        vertex.co.z -= z0
    actor.name = "EgyptianPedestrian"
    actor.data.update()
    bpy.data.orphans_purge(do_recursive=True)
    # This already-textured glTF source uses only opaque albedo on the selected figure.
    # Keep its UVs and texture. Tune this asset alone, not the city's shared people.
    for mat in actor.data.materials:
        surface = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        surface.inputs["Roughness"].default_value = 0.83
        surface.inputs["Metallic"].default_value = 0
    return actor


def add_rig(actor):
    rig = bpy.data.objects.new("EgyptianPedestrianRig", bpy.data.armatures.new("EgyptianPedestrianBones"))
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    actor.select_set(False)
    bpy.ops.object.mode_set(mode="EDIT")

    def bone(name, head, tail, parent=None):
        item = rig.data.edit_bones.new(name)
        item.head, item.tail = head, tail
        if parent:
            item.parent = rig.data.edit_bones[parent]

    bone("Pelvis", (0, .032, 1.034), (0, .032, 1.17))
    bone("Spine", (0, .032, 1.17), (0, .053, 1.39), "Pelvis")
    bone("Chest", (0, .053, 1.39), (0, .061, 1.68), "Spine")
    bone("Head", (0, .061, 1.68), (0, .015, 1.94), "Chest")
    for side, sign in (("L", 1), ("R", -1)):
        shoulder, elbow = (sign * .234, .080, 1.573), (sign * .441, .077, 1.415)
        wrist, fingers = (sign * .591, -.030, 1.299), (sign * .739, -.130, 1.203)
        hip, knee = (sign * .119, .032, 1.037), (sign * .139, .016, .467)
        ankle, toe = (sign * .145, .050, .095), (sign * .172, -.119, .038)
        bone("UpperArm" + side, shoulder, elbow, "Chest")
        bone("Forearm" + side, elbow, wrist, "UpperArm" + side)
        bone("Hand" + side, wrist, fingers, "Forearm" + side)
        bone("Thigh" + side, hip, knee, "Pelvis")
        bone("Shin" + side, knee, ankle, "Thigh" + side)
        bone("Foot" + side, ankle, toe, "Shin" + side)

    bpy.ops.object.mode_set(mode="OBJECT")
    groups = {b.name: actor.vertex_groups.new(name=b.name) for b in rig.data.bones}
    for vertex in actor.data.vertices:
        x, y, z = vertex.co
        side = "L" if x > 0 else "R"
        ax = abs(x)
        # Opaque continuous mesh: hold the waist and cloth core on the pelvis.
        # Only the outer skirt hem follows a small part of its nearest thigh.
        if z < .69:
            weights = mix(one("Foot" + side), one("Shin" + side), smooth(.058, .162, z))
            weights = mix(weights, one("Thigh" + side), smooth(.39, .54, z))
        elif z < 1.08:
            # Reduce leg influence before reaching the cloth itself. Closer to
            # the hem the fabric and the skin form one connected scanned mesh.
            hem = (1 - smooth(.77, 1.07, z)) * .10
            leg = 1 - smooth(.691, .744, z) * (1 - hem)
            # Cloth vertices farther from their thigh must stay with the skirt.
            blend = smooth(.698, .731, z)
            leg *= 1 - max(smooth(.079, .116, abs(y - .028)),
                           smooth(.178, .227, ax),
                           1 - smooth(.025, .066, ax)) * blend * .85
            weights = mix(one("Pelvis"), one("Thigh" + side), leg)
        else:
            weights = mix(one("Pelvis"), one("Spine"), smooth(1.08, 1.29, z))
            weights = mix(weights, one("Chest"), smooth(1.30, 1.48, z))
            weights = mix(weights, one("Head"), smooth(1.63, 1.79, z))
            arm = mix(one("UpperArm" + side), one("Forearm" + side), smooth(.363, .507, ax))
            arm = mix(arm, one("Hand" + side), smooth(.548, .626, ax))
            weights = mix(weights, arm, smooth(.197, .331, ax) * (1 - smooth(1.641, 1.748, z)))
        filtered = sorted(((k, w) for k, w in weights.items() if w > .0001),
                          key=lambda pair: -pair[1])[:4]
        total = sum(w for _, w in filtered)
        for name, weight in filtered:
            groups[name].add([vertex.index], weight / total, "REPLACE")

    modifier = actor.modifiers.new("Skin", "ARMATURE")
    modifier.object = rig
    actor.parent = rig
    return rig


def floor_check(actor):
    evaluated = actor.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return min((evaluated.matrix_world @ v.co).z for v in evaluated.data.vertices)


def animate(actor, rig):
    scene = bpy.context.scene
    scene.render.fps = 30
    metrics = {}
    rig.animation_data_create()

    def compensate_floor():
        bpy.context.view_layer.update()
        floor = floor_check(actor)
        bone = rig.pose.bones["Pelvis"]
        bone.location += bone.bone.matrix_local.to_3x3().inverted() @ Vector((0, 0, -floor))
        bpy.context.view_layer.update()

    def axis(name, vector, angle):
        bone = rig.pose.bones[name]
        basis = bone.bone.matrix_local.to_3x3()
        bone.rotation_quaternion = Quaternion(basis.inverted() @ Vector(vector), math.radians(angle))

    def key(name, count, walk):
        action = bpy.data.actions.new(name)
        action.use_fake_user = True
        rig.animation_data.action = action
        lowest, highest = 0, 0
        for f in range(count + 1):
            phase = math.tau * f / count
            for bone in rig.pose.bones:
                bone.rotation_mode = "QUATERNION"
                bone.rotation_quaternion = (1, 0, 0, 0)
                bone.location = (0, 0, 0)
            wave = math.cos(phase)
            arm_sway = 6.0 * wave if walk else 0.9 * wave
            axis("Spine", (0, 1, 0), (2.4 if walk else 1.0) * math.sin(phase))
            axis("Chest", (0, 0, 1), (4.1 if walk else 1.7) * wave)
            axis("Head", (0, 0, 1), (-2.8 if walk else 4.0) * wave)
            for side, sign in (("L", 1), ("R", -1)):
                # Bring the source's wide A-pose arms down without bending the cuffs or wrists.
                upper = rig.pose.bones["UpperArm" + side]
                rest = upper.bone.matrix_local.to_3x3().inverted()
                upper.rotation_quaternion = (
                    Quaternion(rest @ Vector((1, 0, 0)), math.radians(sign * arm_sway))
                    @ Quaternion(rest @ Vector((0, 1, 0)), math.radians(sign * 47))
                )
                axis("Forearm" + side, (1, 0, 0), 8 + max(0, sign * arm_sway))
                rig.pose.bones["Forearm" + side].rotation_quaternion @= Quaternion((0, 1, 0), math.radians(sign * 22))
                rig.pose.bones["Hand" + side].rotation_quaternion = Quaternion((0, 1, 0), math.radians(sign * 39))
                if walk:
                    cycle = (f / count + (0 if side == "L" else .5)) % 1
                    # Planted stance moves rearward in model space; the swing leg lifts.
                    # Two-link IK resolved relative to the actual authored rest joints.
                    stride = .203
                    if cycle < .60:
                        t = cycle / .60
                        y, z = -stride + 2 * stride * t, 0
                    else:
                        t = (cycle - .60) / .40
                        y = stride - 2 * stride * (1 - math.cos(math.pi * t)) / 2
                        z = .086 * (math.sin(math.pi * t) ** 1.4)
                    thigh = rig.pose.bones["Thigh" + side].bone
                    shin = rig.pose.bones["Shin" + side].bone
                    foot = rig.pose.bones["Foot" + side].bone
                    root_yz = Vector((thigh.head_local.y, thigh.head_local.z))
                    knee_yz = Vector((shin.head_local.y, shin.head_local.z))
                    ankle_yz = Vector((foot.head_local.y, foot.head_local.z))
                    a = (knee_yz - root_yz).length
                    b = (ankle_yz - knee_yz).length
                    target = ankle_yz + Vector((y, z + .046 - .009 * math.cos(2 * phase)))
                    rel = target - root_yz
                    clamped = min(a + b - .004, rel.length)
                    forward = math.atan2(-rel.x, -rel.y)
                    bend = math.acos(min(1, max(-1, (a*a + clamped*clamped - b*b) / (2*a*clamped))))
                    desired_a = forward + bend
                    midpoint = root_yz + Vector((-math.sin(desired_a), -math.cos(desired_a))) * a
                    target = root_yz + rel.normalized() * clamped
                    leg_b = target - midpoint
                    desired_b = math.atan2(-leg_b.x, -leg_b.y)
                    rest_a = math.atan2(root_yz.x - knee_yz.x, root_yz.y - knee_yz.y)
                    rest_b = math.atan2(knee_yz.x - ankle_yz.x, knee_yz.y - ankle_yz.y)
                    thigh_angle = math.degrees(rest_a - desired_a)
                    shin_angle = math.degrees(rest_b - desired_b)
                    axis("Thigh" + side, (1, 0, 0), thigh_angle)
                    axis("Shin" + side, (1, 0, 0), shin_angle - thigh_angle)
                    axis("Foot" + side, (1, 0, 0), -shin_angle)
            compensate_floor()
            floor = floor_check(actor)
            lowest, highest = min(floor, lowest), max(floor, highest)
            for bone in rig.pose.bones:
                bone.keyframe_insert("rotation_quaternion", frame=f + 1)
            rig.pose.bones["Pelvis"].keyframe_insert("location", frame=f + 1)
        for track in action.fcurves:
            for point in track.keyframe_points:
                point.interpolation = "LINEAR"
        metrics[name] = [round(lowest, 6), round(highest, 6)]
        rig.animation_data.action = None
        track = rig.animation_data.nla_tracks.new()
        track.name = name
        track.strips.new(name, 1, action)
        # Only one clip is active when viewing the editable file.
        track.mute = name != "EgyptianIdle"
    key("EgyptianIdle", 90, False)
    for track in rig.animation_data.nla_tracks:
        track.mute = True
    key("EgyptianWalk", 32, True)
    scene.frame_start, scene.frame_end = 1, 91
    print("Sampled foot-to-floor error in source units:", metrics)


def renders(actor, rig, path):
    scene = bpy.context.scene
    path.mkdir(parents=True, exist_ok=True)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = 600, 800
    scene.render.resolution_percentage = 100
    scene.world = bpy.data.worlds.new("Preview World")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (.32, .37, .42, 1)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = .32
    scene.view_settings.view_transform = "AgX"
    bpy.ops.mesh.primitive_plane_add(size=200)
    plane = bpy.context.object
    plane.location.z = -.005
    mat = bpy.data.materials.new("Preview Ground")
    mat.diffuse_color = (.19, .215, .23, 1)
    plane.data.materials.append(mat)
    camera = bpy.data.objects.new("Preview Camera", bpy.data.cameras.new("Preview Camera"))
    scene.collection.objects.link(camera)
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 2.30
    scene.camera = camera
    for name, position, energy, size, rgb in [
        ("Key", (-3, -5, 6), 475, 3.2, (1, .91, .81)),
        ("Fill", (3, -1, 4), 290, 4, (.78, .88, 1)),
        ("Edge", (1, 4, 5), 470, 3.5, (.82, .92, 1)),
    ]:
        light = bpy.data.objects.new(name, bpy.data.lights.new(name, "AREA"))
        scene.collection.objects.link(light)
        light.location = position
        light.data.energy, light.data.shape, light.data.size, light.data.color = energy, "DISK", size, rgb
        light.rotation_euler = (Vector((0, 0, 1)) - light.location).to_track_quat("-Z", "Y").to_euler()
    for name, clip, frame, position in [
        ("idle-front", "EgyptianIdle", 16, (.12, -6, 1.52)),
        ("walk-quarter", "EgyptianWalk", 3, (3.5, -5.6, 1.51)),
        ("walk-swing", "EgyptianWalk", 12, (4.3, -5.0, 1.58)),
        ("walk-opposite", "EgyptianWalk", 19, (-4.3, -5.0, 1.54)),
    ]:
        for track in rig.animation_data.nla_tracks:
            track.mute = track.name != clip
        scene.frame_set(frame)
        camera.location = position
        camera.rotation_euler = (Vector((0, 0, .99)) - camera.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(path / (name + ".png"))
        bpy.ops.render.render(write_still=True)


def main():
    args = arguments()
    actor = import_standing_figure(args.source)
    rig = add_rig(actor)
    animate(actor, rig)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    actor.select_set(True)
    rig.select_set(True)
    for track in rig.animation_data.nla_tracks:
        track.mute = False
    bpy.ops.export_scene.gltf(filepath=str(args.output), export_format="GLB", use_selection=True,
                              export_image_format="JPEG", export_jpeg_quality=85,
                              export_animations=True, export_animation_mode="NLA_TRACKS",
                              export_frame_range=False, export_yup=True)
    for track in rig.animation_data.nla_tracks:
        track.mute = track.name != "EgyptianIdle"
    bpy.context.scene.frame_set(1)
    if args.blend:
        args.blend.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(args.blend))
    if args.renders:
        renders(actor, rig, args.renders)


if __name__ == "__main__":
    main()

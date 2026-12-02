"""Author the street-scale Vietnamese tube house and narrow offices, sharing the project's atlas.

Requires ImageMagick to reproduce compact scanned maps.
Run from any directory: blender -b -t 2 --python-exit-code 1 --python path/to/build.py
"""
from pathlib import Path
import importlib.util
import sys
import subprocess
import tempfile
from mathutils import Vector
sys.dont_write_bytecode = True
import bpy

HERE = Path(__file__).resolve().parent
PUBLISH = HERE.parents[3] / "public/assets/saigon/buildings"
path = HERE.parent / "modern-limestone/modern-limestone.py"
spec = importlib.util.spec_from_file_location("limestone_geometry", path)
shared = importlib.util.module_from_spec(spec)
spec.loader.exec_module(shared)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0



class FrontageMesh(shared.Mesh):
    """Only vertical wall-tile faces get the scan; keep all other atlas faces."""
    def poly(self, points, tile):
        super().poly(points, tile)
        if tile != 15:
            return
        a, b, c = (Vector(point) for point in points[:3])
        normal = (b - a).cross(c - a)
        if normal.length_squared < 1e-10 or abs(normal.normalized().y) > .05:
            return
        # Model-local, metre-based repeat. Adjacent coplanar panels continue the
        # same repeat instead of stretching a 1:1 tile across each entire wall.
        horizontal = 2 if abs(normal.x) > abs(normal.z) else 0
        direction = (1 if normal.z > 0 else -1) if horizontal == 0 else (-1 if normal.x > 0 else 1)
        self.u[-len(points):] = [(point[horizontal] * direction / 2.7, point[1] / 2.7) for point in points]
        self.material[-1] = 2


def scan_material(near, temp):
    source = PUBLISH.parents[1] / "testbus/ow/images/q1"
    mat = bpy.data.materials.new("Exterior / scanned painted plaster" + ("" if near else " distant"))
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = .86
    bsdf.inputs["Metallic"].default_value = 0
    for key, side, quality in (("map", 512 if near else 256, 86), ("normal", 512, 90), ("rough", 256, 90)):
        if not near and key != "map":
            continue
        dest = temp / f"plaster-{key}-{side}.jpg"
        args = ["magick", str(source / f"painted_plaster_wall-{key}.webp"), "-resize", f"{side}x{side}"]
        if key == "map":
            # Align average plaster colour with the original warmer atlas tile.
            args.extend(["-channel", "R", "-evaluate", "Multiply", "1.075",
                         "-channel", "G", "-evaluate", "Multiply", "1.075", "+channel"])
        args.extend(["-sampling-factor", "4:4:4", "-quality", str(quality), "-strip", str(dest)])
        subprocess.run(args, check=True)
        node = nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(str(dest))
        if key != "map":
            node.image.colorspace_settings.name = "Non-Color"
        node.image.pack()
        if key == "map":
            links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
        elif key == "normal":
            normal = nodes.new("ShaderNodeNormalMap")
            normal.inputs["Strength"].default_value = .37
            links.new(node.outputs["Color"], normal.inputs["Color"])
            links.new(normal.outputs["Normal"], bsdf.inputs["Normal"])
        else:
            # glTF exporter packs roughness in G and leaves metallic at zero.
            sep = nodes.new("ShaderNodeSeparateColor")
            links.new(node.outputs["Color"], sep.inputs[0])
            links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    return mat


def frontage(near, mats, office):
    # +Z points at the sidewalk. Geometry occupies the exact design envelope;
    # shared normal/ORM and UV atlas match Nhà Hiên Đá without painted window cards.
    w, d, h = (7.45, 12.8, 22.0) if office else (4.90, 12.8, 16.25)
    edge, front = w / 2, d / 2
    sides = 0.22 if office else 0.19
    a, b = -edge + sides, edge - sides
    wall_z, top = front - (.74 if office else 1.05), h - .75
    m = FrontageMesh(1.0)
    q = m.box
    for l, r in [(-edge, a), (b, edge)]:
        q(l, r, 0, top+.26, -front, front-.03, 15)
    q(a, b, 0, top+.26, -front, -front+.21, 15)
    q(a, b, 0, .19, -front+.21, front, 7)
    # Recessed commercial ground level with two service bays, no neon or branded sign.
    q(a, b, .19, 3.12, wall_z-.24, wall_z, 1)
    q(a+.12, b-.12, .24, 2.91, wall_z, wall_z+.08, 4)
    center = .14 if office else .58
    q(a+.17, center-.1, .28, 2.79, wall_z+.081, wall_z+.106, 5)
    q(center+.06, b-.16, .28, 2.79, wall_z+.081, wall_z+.107, 6)
    q(center-.086, center+.053, .2, 3.03, wall_z+.11, front-.21, 7)
    for x in (a+.17, center-.13, center+.07, b-.195):
        q(x,x+.036,.27,2.84,wall_z+.1,wall_z+.13,4)
    q(a,b,2.98,3.32,wall_z-.08,front,7)
    for x0,x1 in ((-edge,a+.24),(b-.24,edge)):
        q(x0,x1,0,3.18,front-.31,front-.02,7)
    floors = 6 if office else 4
    step = (top-3.32)/floors
    for k in range(floors):
        y=3.32+step*k
        q(a,b,y-.02,y+.15,-front+.21,front-.03,15)
        q(a,b,y+.16,y+step-.10,wall_z-.20,wall_z,15)
        if office:
            # Limestone fins isolate each inset window; ground is legible as one
            # plinth while the narrower upper bays continue into a visible cornice.
            q(a,b,y+.145,y+.41,wall_z,front-.06,0)
            q(a,b,y+step-.36,y+step-.03,wall_z,front-.07,0)
            split=.28
            for l,r in ((a,a+.28),(split-.20,split+.2),(b-.28,b)):
                q(l,r,y+.36,y+step-.33,wall_z,front-.04,1)
            bays=[(a+.28,split-.20),(split+.20,b-.28)]
        else:
            # Narrow house: balcony on one side, a fixed louvred sun screen on the
            # other; top storey repeats the same structural lines, not the same decals.
            q(a,b,y+.15,y+.33,wall_z,front-.06,0)
            q(a,b,y+step-.28,y+step-.02,wall_z,front-.10,0)
            for l,r in ((a,a+.24),(b-.25,b)):
                q(l,r,y+.16,y+step-.11,wall_z,front-.09,0)
            bays=[(a+.26,b-1.11),(b-1.04,b-.29)]
            if k<3:
                l,r=a+.27,b-1.09
                for j in range(9 if near else 4):
                    x=l+(r-l)*j/(8 if near else 3)
                    q(x,x+.030,y+.33,y+1.21,front-.20,front-.17,4)
                q(l,r+.035,y+1.18,y+1.22,front-.216,front-.156,4)
                for j in range(6 if near else 3):
                    x=b-1.04+j*(.71/(5 if near else 2))
                    q(x,x+.061,y+.33,y+step-.29,front-.39,front-.17,9)
            if k in (0,2):
                q(a+.38,a+1.11,y+.31,y+.69,front-.51,front-.22,14)
                if near:
                    for j in range(7):
                        x=a+.41+.095*j
                        m.poly([(x,y+.68,front-.37),(x+.05,y+.93+.03*(j%3),front-.35),
                                (x+.10,y+.70,front-.33)],10 if j%2 else 11)
        for l,r in bays:
            q(l,r,y+.41,y+step-.35,wall_z+.012,wall_z+.061,4)
            pane=2 if near else 1
            for j in range(pane):
                x=l+(r-l)*j/pane
                q(x+.035,x+(r-l)/pane-.025,y+.46,y+step-.41,wall_z+.062,wall_z+.079,6)
    q(-edge,edge,top-.19,top+.12,-front,front,0)
    q(a,b,top+.12,top+.25,-front+.12,front-.15,12)
    # Quiet stair head at the back, kept inside the old collision envelope.
    q(-.4,min(b-.19,1.52),top+.25,h,-front+1.1,-front+3.18,15)
    return m.obj("Limestone offices" if office else "Recessed Saigon tube house",mats)

main, coarse = shared.materials()
with tempfile.TemporaryDirectory(prefix="saigon-plaster-") as directory:
    temp = Path(directory)
    main = (*main, scan_material(True, temp))
    coarse = (*coarse, scan_material(False, temp))
    for stem, office in (("saigon-loggia", False), ("saigon-limestone-office", True)):
        for near, mats in ((True, main), (False, coarse)):
            obj = frontage(near,mats,office)
            shared.export(obj,PUBLISH/(stem+("" if near else "-lod")+".glb"))
            bpy.data.objects.remove(obj,do_unlink=True)

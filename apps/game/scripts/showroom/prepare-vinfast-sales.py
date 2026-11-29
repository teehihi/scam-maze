"""Convert the owner-supplied split T-pose GLB to a lightweight NPC (Blender 4.2+)."""
import math
import sys
import bpy
from mathutils import Matrix, Vector, Quaternion

source, output = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=source, merge_vertices=True)
meshes = sorted((o for o in bpy.context.scene.objects if o.type == "MESH"), key=lambda o: o.name)

for i, obj in enumerate(meshes):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    budget = [1450,1450,5800,7250,4800,1250,1250,5100,3500,3500][i]
    mod = obj.modifiers.new("Showroom mesh budget", "DECIMATE")
    mod.ratio = min(1.0, budget / max(1, len(obj.data.polygons)))
    bpy.ops.object.modifier_apply(modifier=mod.name)

# The owner mesh uses +Z up and -Y forward after glTF import.
armature = bpy.data.armatures.new("Sales rig")
rig = bpy.data.objects.new("SalesRig", armature)
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
def bone(name, head, tail, parent=None):
    b = armature.edit_bones.new(name)
    b.head, b.tail = head, tail
    if parent:
        b.parent = armature.edit_bones[parent]

bone("Hips", (0,.004,.594),(0,.004,.73))
bone("Spine",(0,.004,.73),(0,.004,.866),"Hips")
bone("Chest",(0,.004,.866),(0,.004,.96),"Spine")
bone("Neck",(0,.002,.96),(0,-.003,1.011),"Chest")
bone("Head",(0,-.003,1.011),(0,-.003,1.145),"Neck")
for s, name in [(1,"L"),(-1,"R")]:
    bone("Arm"+name,(s*.135,.005,.951),(s*.242,.004,.933),"Chest")
    bone("ForeArm"+name,(s*.242,.004,.933),(s*.333,.004,.924),"Arm"+name)
    bone("Hand"+name,(s*.333,.004,.924),(s*.465,.004,.922),"ForeArm"+name)
    bone("Thigh"+name,(s*.103,.006,.593),(s*.092,.002,.376),"Hips")
    bone("Shin"+name,(s*.092,.002,.376),(s*.111,.002,.091),"Thigh"+name)
    bone("Foot"+name,(s*.111,.002,.091),(s*.111,-.071,.024),"Shin"+name)
bpy.ops.object.mode_set(mode="OBJECT")

def smooth(a,b,x):
    t=max(0,min(1,(x-a)/(b-a)))
    return t*t*(3-2*t)

def weights(i,x,y,z):
    ax=abs(x)
    side="L" if x>=0 else "R"
    if i in (0,1):
        return {"Hand"+side:1}
    if i == 2: # Hair and head are disconnected pieces around the same neck pivot.
        h=smooth(.82,.965,z)
        return {"Head":h,"Chest":1-h}
    if i == 4:
        return {"Head":1}
    if i == 3: # Jacket: upper body, sleeves, and wrist seam.
        arm=smooth(.105,.177,ax)*smooth(.842,.887,z)
        fore=smooth(.211,.265,ax)
        hand=smooth(.311,.344,ax)
        chest=smooth(.768,.885,z)
        return {"Spine":(1-arm)*(1-chest),"Chest":(1-arm)*chest,
                "Arm"+side:arm*(1-fore),"ForeArm"+side:arm*fore*(1-hand),"Hand"+side:arm*fore*hand}
    hips=smooth(.56,.704,z) if i==7 else 0
    shin=(1-smooth(.345,.410,z))*(1-hips)
    foot=1-smooth(.045,.125,z)
    return {"Hips":hips,"Thigh"+side:1-hips-shin,"Shin"+side:shin*(1-foot),"Foot"+side:shin*foot}

for i,obj in enumerate(meshes):
    mod=obj.modifiers.new("Sales skeleton","ARMATURE")
    mod.object=rig
    obj.parent=rig
    groups = {name:obj.vertex_groups.new(name=name) for name in armature.bones.keys()}
    for v in obj.data.vertices:
        ww=weights(i,*v.co)
        # Preserve skin deformation across mesh boundaries at elbows, wrists, knees and ankles.
        out=[(name,w) for name,w in ww.items() if w > .0005]
        total=sum(w for _,w in out)
        for name,w in out:
            groups[name].add([v.index],w/total,"REPLACE")

rest={b.name:b.matrix_local.copy() for b in armature.bones}
fps=24
bpy.context.scene.render.fps=fps
rig.animation_data_create()
# Half the cycle is offset between feet. Keep the shoe centers nearly on a
# single track, but leave room for the heel meshes to pass without clipping.
WALK_STANCE=.54
WALK_HALF_TRAVEL=.149

def walk_feet(phase, sign):
    if phase < WALK_STANCE:
        step=phase/WALK_STANCE
        return Vector((sign*.036, WALK_HALF_TRAVEL*(2*step-1), .092)), .035*smooth(.80,1,step)-.03*(1-smooth(0,.28,step))
    step=(phase-WALK_STANCE)/(1-WALK_STANCE)
    lift=math.sin(math.pi*step)
    # Keep heel clearance low. The knee follows the swing without drawing
    # the whole leg up when the next heel is about to strike.
    return Vector((sign*(.036+.007*lift), WALK_HALF_TRAVEL*(1-2*smooth(0,1,step)), .092+.011*lift)), .035*(1-step)-.03*step

WALK_THIGH=math.dist((.103,.006,.593),(.092,.002,.376))
WALK_SHIN=math.dist((.092,.002,.376),(.111,.002,.091))
WALK_REACH=WALK_THIGH+WALK_SHIN-.00009

def build_action(label,length):
    action=bpy.data.actions.new(label)
    rig.animation_data.action=action
    for frame in range(round(length*fps)+1):
        t=frame/round(length*fps)
        a=2*math.pi*t
        walking=label=="Walk"
        talking=label=="Talk"
        sway=.004*math.sin(a) if walking else .002*math.sin(a)
        drop=-.011+.0017*math.sin(2*a)
        hip_forward=0
        if walking:
            feet={sign:walk_feet((t+(0 if sign==1 else .5))%1,sign) for sign in (1,-1)}
            # Keep the pelvis centered between both feet as the weight transfers.
            # Otherwise the trailing foot can pull the pelvis low and bend the
            # other knee when the leading heel hits the floor.
            hip_forward=(feet[1][0].y+feet[-1][0].y)*.5-.006
            max_hip=[]
            for sign,(ankle,_) in feet.items():
                dx=ankle.x-(sign*.103+sway)
                dy=ankle.y-(.006+hip_forward)
                max_hip.append(ankle.z+math.sqrt(max(0,WALK_REACH**2-dx*dx-dy*dy)))
            drop=min(max_hip)-.593
        world={}
        angles={}
        yaw={}
        translations={"Hips":Vector((sway,hip_forward,drop))}
        angles["Spine"]=Vector((0,-.006,1)) if walking else Vector((.016*math.cos(a),-.015,1))
        angles["Chest"]=Vector((.011*math.sin(a),-.008,1)) if walking else Vector((.022*math.sin(a),-.043,1))
        yaw["Chest"]=(.037 if walking else .055)*math.sin(a)
        yaw["Head"]=(-.026 if walking else (.12 if talking else .075))*math.sin(a+.45)
        for side,s in [("L",1),("R",-1)]:
            phase=(t+(0 if s==1 else .5))%1
            vx=math.sin(2*math.pi*phase)
            # Preserve the stride gestures, but keep both hands at the skirt seams
            # during standing/ambient conversation instead of raising a wrist.
            f=(-.025+.13*vx) if walking else -.038
            angles["Arm"+side]=Vector((s*(.12 if walking else .125),f,-1))
            fore=f-.075-.015*abs(vx) if walking else -.092
            angles["ForeArm"+side]=Vector((s*.026,fore,-1))
            angles["Hand"+side]=angles["ForeArm"+side].copy()
            if not walking:
                angles["Hand"+side]=Vector((s*.025,-.016,-1))
            if walking:
                ankle,pitch=feet[s]
                ll,rr=WALK_THIGH,WALK_SHIN
            else:
                ankle,pitch=Vector((s*.045,.0025,.091)),0
                ll,rr=.218,.286
            hip=Vector((s*.103+sway,.006+hip_forward,.593+drop))
            v=ankle-hip
            d=min(v.length,WALK_REACH if walking else .502)
            v.normalize()
            plane=Vector((0,-1,0))
            plane=(plane-v*plane.dot(v)).normalized()
            projection=(ll*ll-rr*rr+d*d)/(2*d)
            knee=hip+v*projection+plane*math.sqrt(max(.000001,ll*ll-projection**2))
            angles["Thigh"+side]=knee-hip
            angles["Shin"+side]=hip+v*d-knee
            angles["Foot"+side]=Quaternion((1,0,0),pitch)@Vector((0,-.073,-.067))
        for b in armature.bones:
            name=b.name
            rel=rest[b.parent.name].inverted()@rest[name] if b.parent else rest[name]
            matrix=world[b.parent.name]@rel if b.parent else rel
            q=matrix.to_quaternion()
            local=Quaternion()
            if name in angles:
                v=q@Vector((0,1,0))
                local=q.inverted()@v.rotation_difference(angles[name].normalized())@q
            if name in yaw:
                local=(q.inverted()@Quaternion((0,0,1),yaw[name])@q)@local
            pose=rig.pose.bones[name]
            pose.rotation_quaternion=local
            pose.keyframe_insert("rotation_quaternion",frame=frame,group=name)
            if name in translations:
                pose.location=q.inverted()@translations[name]
                pose.keyframe_insert("location",frame=frame,group=name)
            world[name]=matrix@Matrix.Translation(pose.location)@local.to_matrix().to_4x4()
    rig.animation_data.action=None
    track=rig.animation_data.nla_tracks.new()
    track.name=label
    strip=track.strips.new(label,1,action)
    strip.name=label

for name,length in [("Idle",3.8),("Walk",1.08),("Talk",3.5)]:
    build_action(name,length)

# The single original atlas preserves the supplied face and uniform. A character-scale
# albedo is sufficient (the raw export had three separate 4K maps).
material=meshes[0].data.materials[0]
nt=material.node_tree
bsdf=next(n for n in nt.nodes if n.type=="BSDF_PRINCIPLED")
links=[l for l in nt.links if l.to_node==bsdf and l.to_socket.name!="Base Color"]
for link in links:
    nt.links.remove(link)
bsdf.inputs["Metallic"].default_value=0.0
bsdf.inputs["Roughness"].default_value=.79
bsdf.inputs["Specular IOR Level"].default_value=.30
base=next(l.from_node.image for l in nt.links if l.to_node==bsdf and l.to_socket.name=="Base Color")
base.scale(1024,1024)
base.update()
base.pack()
for n in list(nt.nodes):
    if n.type=="TEX_IMAGE" and n.image!=base:
        nt.nodes.remove(n)
rig.scale = (1.66 / 1.16,) * 3
bpy.context.scene.frame_set(0)
bpy.ops.export_scene.gltf(filepath=output,export_format="GLB",export_animations=True,
    export_animation_mode="NLA_TRACKS",export_frame_range=False,export_force_sampling=True)

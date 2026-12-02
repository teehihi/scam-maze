"""Build original Saigon modern-villa and paired LOD. blender -b -t 4 -P build.py -- [--preview]."""
import bpy, math, random, sys
from mathutils import Vector
from pathlib import Path
from math import pi,sin,cos
D=Path(__file__).parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene['Asset']='Nhà Hiên Lệch, contemporary Saigon tropical villa'
scene['Envelope']='9m × 12.8m × 11m, ground centered'
ivory,olive,ceramic,steel,wood,zinc,dark,tile,pipe,brick,brown,leaf,cloth,soil,raw,slate=range(16)
parts=[]
def face(points,slot,tint=1,col=None):
    parts.append((points,slot,tint,col))
def box(x,X,y,Y,z,Z,m,tint=1):
    assert x<X and y<Y and z<Z
    p=[(x,y,z),(X,y,z),(X,Y,z),(x,Y,z),(x,y,Z),(X,y,Z),(X,Y,Z),(x,Y,Z)]
    for ids,t in [((0,3,2,1),.82),((0,1,5,4),1),((1,2,6,5),.98),((2,3,7,6),.96),((3,0,4,7),.97),((4,5,6,7),1.02)]:
        face([p[j] for j in ids],m,tint*t)
def section(poly,y0,y1,m,tint=1):
    p=[(x,y0,z) for x,z in poly];q=[(x,y1,z) for x,z in poly]
    face(p,m,tint);face(q[::-1],m,tint)
    for i in range(len(p)):
        j=(i+1)%len(p);face([p[i],q[i],q[j],p[j]],m,tint*.98)
def cyl(x,y,z1,h,r,m,end=None,steps=10):
    r2=end or r
    p=[(x+r*cos(i*2*pi/steps),y+r*sin(i*2*pi/steps),z1) for i in range(steps)]
    q=[(x+r2*cos(i*2*pi/steps),y+r2*sin(i*2*pi/steps),z1+h) for i in range(steps)]
    face(p[::-1],m,.9);face(q,m,1)
    for i in range(steps):
        j=(i+1)%steps;face([p[i],p[j],q[j],q[i]],m,.96)
def blade(a,b,width,m,t=1):
    a,b=Vector(a),Vector(b); b.y=max(-6.38,b.y); d=b-a
    w=d.cross(Vector((0,0,1)))
    if w.length<1e-4:w=d.cross(Vector((0,1,0)))
    w=w.normalized()*width*.5
    c=a*.46+b*.54
    l,r=c-w,c+w
    c.z+=.028
    for points,tint in [([a,l,b,c],t*.95),([a,c,b,r],t),([b,l,a,c],t*.74),([b,c,a,r],t*.79)]:
        face(points,m,tint)
def planter(x,y,z,k,far=False):
    rng=random.Random(k)
    cyl(x,y,z,.32,.12,brick,.15,10 if not far else 6)
    cyl(x,y,z+.31,.024,.147,soil,.149,10 if not far else 6)
    for i in range(21 if not far else 6):
        a=rng.uniform(0,2*pi)
        d=rng.uniform(.12,.31)
        blade((x,y,z+.36),(x+d*cos(a),y+d*sin(a),z+rng.uniform(.43,.82)),rng.uniform(.11,.21),leaf,rng.uniform(.76,1.17))
def barset(x1,x2,y,z,Z,step,m,width):
    n=max(1,round((x2-x1)/step))
    for i in range(n+1):
        x=x1+(x2-x1)*i/n
        box(x-width/2,x+width/2,y,y+.034,z,Z,m)
def front_window(x,X,y,z,Z,far,divisions=3):
    # Deep façade rebate, recessed insulated glass exterior; no see-through world geometry.
    box(x,X,y+.078,y+.101,z,Z,dark)
    for a in range(divisions+1):
        u=x+.024+(X-x-.048)*a/divisions
        box(u-.023,u+.023,y,y+.080,z,Z,steel,.91)
    for h in [z+.020,Z-.020]:
        box(x,X,y,y+.083,h-.020,h+.020,steel)
    if not far:
        box(x,X,y+.004,y+.072,z+.40,z+.419,steel)
        for u in range(1,divisions,2):
            a=x+(X-x)*u/divisions+.062
            b=a+(X-x)/divisions*.18
            box(a,b,y+.074,y+.076,z+.53,Z-.055,cloth,.66)

def balustrade(x,X,y,z,far):
    # Pane color remains opaque/dark rather than enabling true transmission or blending.
    for a in [x,X,(x+X)*.5]:
        box(a-.025,a+.025,y-.025,y+.025,z,z+1.05,steel)
    box(x,X,y-.023,y+.023,z+1.015,z+1.055,steel)
    # Flat strips instead of false blue solid glass wall.
    for i in range(1,12 if not far else 7):
        a=x+(X-x)*i/(12 if not far else 7)
        box(a-.009,a+.009,y-.016,y+.017,z+.10,z+1.019,steel,.83)
    box(x,X,y-.017,y+.014,z+.092,z+.123,steel)

def side_chute(y,Y,z,Z,far):
    box(4.280,4.324,y,Y,z,Z,dark)
    if far: return
    for u in [y,Y-.025,(y+Y)*.5]:
        box(4.412,4.438,u,u+.025,z,Z,steel)
    for h in [z,Z-.023]:
        box(4.408,4.440,y,Y,h,h+.023,steel)
    if not far:
        for u in [y+.082,(y+Y)*.5+.11]:
            box(4.319,4.325,u,u+.076,z+.1,Z-.08,cloth,.69)

def make(far):
    parts.clear()
    # Property shell and split front forecourt. Building setbacks are model-space only.
    box(-4.50,4.50,-6.40,6.40,0,.135,ceramic)
    box(-4.50,-4.30,-6.40,6.40,.13,3.08,ivory,.90)
    box(4.30,4.50,-6.40,6.40,.13,3.22,olive,.93)
    box(-4.30,4.30,6.17,6.40,.13,8.94,ivory,.94)
    box(-4.50,-4.27,-4.05,6.38,3.08,8.96,ivory,.92)
    # Side elevation wraps the two pale slabs and gets a stone return with deep clerestories.
    box(4.27,4.50,-4.58,6.38,3.22,4.02,brick,.98)
    box(4.27,4.50,-4.58,6.38,5.91,6.57,ivory,.99)
    box(4.27,4.50,-4.58,6.38,8.67,9.46,ivory,.98)
    for z,Z,spans in [(4.02,5.91,[(-2.84,-1.92),(.19,2.38),(3.08,3.82)]),(6.57,8.67,[(.35,1.19),(3.1,4.94)])]:
        at=-4.58
        for y,Y in spans:
            box(4.27,4.50,at,y,z,Z,ivory,.99)
            box(4.27,4.50,y,Y,z,z+.24,ivory,1.00)
            box(4.27,4.50,y,Y,Z-.09,Z,ivory,.99)
            side_chute(y,Y,z+.24,Z-.09,far)
            box(4.43,4.50,y,Y,z+.20,z+.24,brick)
            at=Y
        box(4.27,4.50,at,6.39,z,Z,ivory,.99)
    box(4.27,4.50,-3.52,6.39,9.46,10.69,ivory,.98)
    box(1.13,4.481,-4.55,6.39,9.31,9.46,ivory)
    box(1.04,4.28,6.17,6.39,8.90,9.44,ivory)
    box(-4.30,4.31,-3.43,-3.25,.13,3.19,olive,.81)
    box(-1.33,-1.17,-6.23,-3.35,.13,3.22,olive,1.03)
    # Entry alcove and front driveway, with 2 steps only on the separate walk.
    box(-4.29,-1.34,-6.18,-3.55,.133,.159,tile,.91)
    box(-1.17,1.20,-6.34,-3.42,.133,.181,ceramic,1.02)
    box(-1.17,1.20,-5.10,-3.39,.181,.274,ceramic)
    box(-1.17,1.20,-4.81,-3.39,.274,.446,ceramic)
    # Narrow homeowner's door backed by tapering light-well; wide slatted vehicle gate.
    box(-4.29,-1.34,-3.84,-3.71,.17,2.80,dark,.83)
    box(-4.29,-1.34,-3.922,-3.874,.19,2.67,wood,.71)
    for k in range(13 if not far else 7):
        u=-4.24+k*(2.79/(13 if not far else 7))
        box(u,u+.029,-3.964,-3.919,.21,2.66,steel,.79)
    for z in [.18,2.62]:
        box(-4.29,-1.34,-3.964,-3.91,z,z+.059,steel)
    box(-3.15,-3.10,-4.015,-3.961,1.22,1.41,steel,.90)
    box(-.94,.66,-4.44,-4.34,.45,2.94,steel,.88)
    box(-.88,.33,-4.49,-4.45,.51,2.85,wood,.92)
    box(.35,.59,-4.495,-4.448,.52,2.85,dark)
    box(.245,.273,-4.526,-4.487,1.26,1.60,pipe)
    box(.79,.91,-4.54,-4.47,1.34,1.57,steel)
    # Right-hand sun wall: solid warm travertine on the bottom with a small planted cutout.
    box(1.35,4.27,-5.96,-4.40,.135,2.15,brick,.97)
    box(1.35,3.24,-5.96,-5.70,2.15,3.18,brick)
    box(3.92,4.27,-5.96,-5.70,2.15,3.18,brick)
    front_window(3.24,3.92,-5.84,2.16,3.17,far,1)
    box(1.50,4.25,-6.32,-5.96,.138,.57,olive,.84)
    box(1.60,4.16,-6.27,-6.0,.57,.603,soil)
    # Main 2nd story slab continues forward only over the entry axis.
    box(-4.50,4.487,-4.61,6.40,3.10,3.42,ivory)
    box(-4.25,1.24,-5.82,-4.605,3.11,3.42,ivory)
    section([(.50,3.09),(4.478,3.09),(4.478,3.389),(.50,3.389)],-5.93,-4.60,brick)
    box(-4.24,1.24,-5.77,-4.61,3.42,3.477,tile,.88)
    # Long horizontal, recessed living level behind a planted terraced screen.
    box(-4.27,1.16,-4.53,-4.30,3.42,3.82,ivory,.92)
    box(-4.27,1.16,-4.53,-4.30,6.13,6.42,ivory)
    for x,X in [(-4.27,-4.03),(-1.67,-1.42),(.91,1.16)]:
        box(x,X,-4.53,-4.30,3.82,6.13,olive,1)
    front_window(-4.03,-1.67,-4.458,3.82,6.13,far,3)
    front_window(-1.42,.91,-4.458,3.82,6.13,far,3)
    balustrade(-4.17,1.11,-5.72,3.477,far)
    box(-4.22,1.13,-5.81,-5.72,3.333,3.41,steel,.91)
    # Recessed tower glazing behind an open cedar screen (no overlays / alpha).
    box(1.20,4.48,-4.78,-4.52,3.389,4.13,brick)
    box(1.20,4.48,-4.78,-4.52,9.05,9.54,brick)
    for x,X in [(1.20,1.53),(4.04,4.48)]:
        box(x,X,-5.37,-4.57,4.12,9.34,brick,1.02)
    front_window(1.53,4.04,-4.692,4.13,9.05,far,2)
    box(1.35,4.48,-5.62,-5.37,4.02,4.13,steel,.90)
    box(1.35,4.48,-5.62,-5.37,9.04,9.17,steel,.90)
    for k in range(13 if not far else 8):
        u=1.60+k*(2.40/(13 if not far else 8))
        box(u,u+.072,-5.63-(k%3)*.041,-5.29,4.12,9.045,wood,.92+(k%4)*.029)
    for z in [4.47,8.69]:
        box(1.51,4.04,-5.455,-5.404,z,z+.041,steel,.88)
    # Thin long white roof and upper-story terraced bungalow offset to left.
    box(-4.50,1.16,-5.95,6.39,6.35,6.62,ivory)
    box(-4.49,1.16,-5.93,-4.52,6.34,6.389,olive,.91)
    box(-4.49,.70,-4.45,6.39,6.61,6.77,tile)
    box(-4.48,.82,-4.35,-4.15,6.74,7.30,olive)
    box(-4.22,.33,-3.25,-2.94,6.76,7.12,ivory)
    box(-4.22,.33,-3.25,-2.94,8.79,9.05,ivory)
    for x,X in [(-4.22,-3.93),(-1.95,-1.62),(.05,.33)]:
        box(x,X,-3.25,-2.94,7.12,8.79,ivory)
    front_window(-3.93,-1.95,-3.16,7.12,8.79,far,2)
    front_window(-1.62,.05,-3.16,7.12,8.79,far,2)
    box(-4.38,.47,-3.42,6.39,8.99,9.20,ivory)
    box(-4.41,.56,-4.10,-3.43,8.97,9.18,ivory)
    box(.50,1.03,-3.10,6.39,6.61,9.07,olive)
    # Roof-level tower steps back again. Vertical silhouette rises to 11.0m at parapet.
    box(1.15,4.490,-5.42,6.39,9.16,9.43,brick)
    box(2.41,4.48,-3.53,6.39,9.38,10.66,ivory)
    box(2.28,4.49,-3.62,6.40,10.65,10.83,ivory)
    box(2.28,4.49,-3.62,-3.47,10.82,11.00,olive)
    box(2.28,2.43,-3.47,6.39,10.82,11.00,olive)
    # Floor boxes and concealed planting on both corners.
    box(-3.91,-2.68,-5.50,-4.98,3.477,3.83,olive,.93)
    box(-3.85,-2.74,-5.45,-5.03,3.83,3.853,soil)
    box(-1.21,.79,-4.31,-3.82,6.66,6.99,olive)
    box(-1.16,.74,-4.27,-3.86,6.99,7.02,soil)
    for x,y,z,k in [(2.18,-5.98,.59,132),(3.40,-5.98,.59,145),(-3.55,-5.24,3.82,167),(-2.94,-5.23,3.82,171),(-.80,-4.07,7.0,201),(.28,-4.04,7.0,202)]:
        rng=random.Random(k)
        for i in range(11 if not far else 4):
            t=rng.random()*pi*2
            mag=rng.uniform(.10,.32)
            blade((x,y,z),(x+mag*cos(t),y+mag*sin(t),z+rng.uniform(.20,.64)),rng.uniform(.055,.16),leaf,rng.uniform(.65,1.18))
    if not far:
        for c in [-4.04,-3.28,-2.52,-1.76,-.97,-.22,.58]:
            box(c,c+.20,-5.62,-5.53,3.096,3.115,brown)
        for x in [-4.29,4.22]:
            box(x,x+.043,5.89,5.94,.14,8.94,pipe,.80)
    return list(parts)

def materials(far):
    # Exterior tag exempts glass, painted doors, metalwork and foliage from rain darkening.
    mats=[]
    for exterior in [False,True]:
        label=('Exterior ' if exterior else '')+'Modern Villa materials'+(' LOD' if far else '')
        m=bpy.data.materials.new(label); m.use_nodes=True
        nd=m.node_tree.nodes; link=m.node_tree.links
        bs=nd.get('Principled BSDF');bs.inputs['Roughness'].default_value=.84
        assign=nd.new('ShaderNodeVertexColor');assign.layer_name='Tint'
        image=nd.new('ShaderNodeTexImage')
        fname='modern-villa-far.jpg' if far else 'modern-villa-color.jpg'
        image.image=bpy.data.images.get(fname) or bpy.data.images.load(str(D/fname))
        image.image.pack()
        mix=nd.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1
        link.new(image.outputs['Color'],mix.inputs[1]);link.new(assign.outputs['Color'],mix.inputs[2]);link.new(mix.outputs['Color'],bs.inputs['Base Color'])
        if not far:
            norm=nd.new('ShaderNodeTexImage');nm=nd.new('ShaderNodeNormalMap')
            norm.image=bpy.data.images.get('modern-villa-normal.png') or bpy.data.images.load(str(D/'modern-villa-normal.png')); norm.image.colorspace_settings.name='Non-Color';norm.image.pack()
            nm.inputs['Strength'].default_value=.58;link.new(norm.outputs['Color'],nm.inputs['Color']);link.new(nm.outputs['Normal'],bs.inputs['Normal'])
            orm=nd.new('ShaderNodeTexImage')
            orm.image=bpy.data.images.get('modern-villa-orm.png') or bpy.data.images.load(str(D/'modern-villa-orm.png'));orm.image.colorspace_settings.name='Non-Color';orm.image.pack()
            sep=nd.new('ShaderNodeSeparateColor');link.new(orm.outputs['Color'],sep.inputs['Color'])
            link.new(sep.outputs['Green'],bs.inputs['Roughness']);link.new(sep.outputs['Blue'],bs.inputs['Metallic'])
        mats.append(m)
    return mats
def assemble(data,far):
    positions=[]; polygons=[]
    for p,_,__,___ in data:
        polygons.append(list(range(len(positions),len(positions)+len(p))))
        positions.extend(p)
    me=bpy.data.meshes.new('Saigon house LOD' if far else 'Saigon house')
    me.from_pydata(positions,[],polygons);me.update()
    for m in materials(far):me.materials.append(m)
    uv=me.uv_layers.new(name='Material atlas')
    tint=me.color_attributes.new(name='Tint',type='FLOAT_COLOR',domain='CORNER')
    uv=me.uv_layers["Material atlas"]; tint=me.color_attributes["Tint"]
    mip_pad=5/192
    for i,(p,slot,brightness,uvmanual) in enumerate(data):
        poly=me.polygons[i]; poly.material_index=int(slot in [ivory,olive,ceramic,tile,brick,raw])
        normal=(Vector(p[1])-Vector(p[0])).cross(Vector(p[2])-Vector(p[0]))
        axis=max(range(3),key=lambda k:abs(normal[k]))
        a,b=[k for k in range(3) if k!=axis]
        ra=[q[a] for q in p];rb=[q[b] for q in p]
        A=min(ra);B=min(rb);W=max(max(ra)-A,1e-6);H=max(max(rb)-B,1e-6)
        seed=((i*127+slot*29)%43)/42
        for j,k in enumerate(poly.loop_indices):
            x,y=(ra[j]-A)/W,(rb[j]-B)/H
            v=p[j]
            # Vertex AO cheat: darken only mineral contacts and deep opening soffits.
            local=1.0
            if slot in [ivory,olive,brick] and v[2]<1.2:
                local=.89+.11*v[2]/1.2
            if v[1]>-5.0 and v[1]<-3.5 and (slot in [steel,wood,olive,cloth]):
                local*=.86
            val=brightness*local
            tint.data[k].color=(val,val,val,1)
            uv.data[k].uv=((slot%4 + mip_pad+(.031*seed+x*.90))/4,(3-slot//4+mip_pad+.025*seed+y*.90)/4)
    ob=bpy.data.objects.new('House geometry LOD' if far else 'House geometry',me)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active=ob
    return ob
def export(obj,path):
    bpy.ops.object.select_all(action='DESELECT');obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(D/path),export_format='GLB',use_selection=True,export_image_format='AUTO',export_materials='EXPORT',export_vertex_color="ACTIVE",export_all_vertex_colors=False)
near=assemble(make(False),False)
far=assemble(make(True),True)
export(near,'modern-villa.glb')
export(far,'modern-villa-lod.glb')
far.hide_set(True);far.hide_render=True
scene.render.engine='CYCLES'
scene.cycles.samples=32
scene.cycles.use_denoising=False
scene.world=bpy.data.worlds.new('Saigon soft skylight')
scene.world.use_nodes=True
scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.48,.55,.63,1)
scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.49
sun=bpy.data.lights.new('Afternoon Sun','SUN');sun.energy=3.8;sun.angle=.12
sunob=bpy.data.objects.new('Afternoon Sun',sun);bpy.context.collection.objects.link(sunob)
sunob.rotation_euler=Vector((.7,1,-1.6)).to_track_quat('-Z','Y').to_euler()
ground=assemble([([(-200,-200,0),(200,-200,0),(200,200,0),(-200,200,0)],ceramic,1,None)],True)
ground.name='QC stage ground';ground.location.z=-.018
camera=bpy.data.cameras.new('QC camera'); cam=bpy.data.objects.new('QC camera',camera);bpy.context.collection.objects.link(cam)
scene.camera=cam;cam.location=(12.5,-19.6,3.0);cam.rotation_euler=(Vector((-.2,-1.4,5.15))-cam.location).to_track_quat('-Z','Y').to_euler()
camera.lens=45
scene.render.resolution_x=840;scene.render.resolution_y=840;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='JPEG';scene.render.image_settings.quality=93
scene.view_settings.view_transform='AgX'
bpy.ops.object.select_all(action='DESELECT');near.select_set(True);bpy.context.view_layer.objects.active=near
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(D/'modern-villa.blend'))
if '--preview' in sys.argv:
    scene.render.filepath=str(D/'modern-villa-preview.jpg')
    bpy.ops.render.render(write_still=True)
    for label,pos,target,lens in [
        ('front',(0,-22.8,2.9),(0,-2.9,5.3),42),
        ('roof',(13.5,-15.2,15.4),(0,-.6,5.2),44),
    ]:
        cam.location=pos;cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
        camera.lens=lens
        scene.render.filepath=str(D/f'modern-villa-preview-{label}.jpg')
        bpy.ops.render.render(write_still=True)

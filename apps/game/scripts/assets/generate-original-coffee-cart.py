import bpy, math, sys
from mathutils import Vector
from pathlib import Path
bpy.ops.wm.read_factory_settings(use_empty=True)
# Three.js customer faces -Z; after export this is Blender +Y.
out = Path(sys.argv[-1])
def mat(n,c,metal=0,rough=.5):
    m=bpy.data.materials.new(n); m.use_nodes=True
    s=m.node_tree.nodes['Principled BSDF']; s.inputs['Base Color'].default_value=(*c,1)
    s.inputs['Metallic'].default_value=metal; s.inputs['Roughness'].default_value=rough
    return m
green=mat('Dark enamel',(.034,.115,.073),.15,.38)
dark=mat('Black powder-coated steel',(.034,.037,.035),.4,.36)
wood=mat('Oiled rubberwood',(.36,.155,.065),0,.57)
wooddark=mat('Oiled rubberwood end grain',(.23,.086,.035),0,.58)
woodlight=mat('Oiled rubberwood accent',(.46,.213,.102),0,.53)
steel=mat('Brushed stainless steel',(.48,.51,.49),.68,.29)
rubber=mat('Caster tires',(.032,.031,.029),0,.84)
canvas=mat('Shrub-green canvas',(.075,.235,.151),0,.85)
ivory=mat('Cream canvas and paper',(.74,.655,.437),0,.68)
warm=mat('Honey enamel',(.68,.33,.074),.05,.39)
ceramic=mat('Ceramic and paper',(.79,.76,.65),0,.36)
coffee=mat('Brew and grips',(.064,.024,.010),0,.58)
mats={}
def register(o,m,name):
    o.data.materials.append(m)
    o.name=name
    mats.setdefault(m,[]).append(o)
    return o
def box(n,l,d,m,b=0,r=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1,location=l,rotation=r)
    o=bpy.context.object; o.dimensions=d
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if b:
        q=o.modifiers.new(name='Rolled edge',type='BEVEL');q.width=b;q.segments=1
        if min(d) < 2*b: q.width=min(d)*0.25
        q=o.modifiers.new(name='Weighted normals',type='WEIGHTED_NORMAL')
    return register(o,m,n)
def cone(n,l,r1,r2,depth,m,segments=12,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cone_add(vertices=segments,radius1=r1,radius2=r2,depth=depth,location=l,rotation=rot)
    return register(bpy.context.object,m,n)
def bar(n,a,b,w,m):
    p=Vector(a);q=Vector(b); v=q-p
    return box(n,(p+q)/2,(w,w,v.length),m,w*.12,v.to_track_quat('Z','Y').to_euler())
def txt(n,body,l,width,height,m):
    bpy.ops.object.text_add(location=l,rotation=(math.pi/2,0,math.pi))
    o=bpy.context.object; o.data.body=body
    o.data.font=bpy.data.fonts.load('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',check_existing=True)
    o.data.align_x='CENTER';o.data.align_y='CENTER';o.data.resolution_u=4
    o.data.fill_mode='FRONT';o.data.size=height
    bpy.context.view_layer.update()
    if o.dimensions.x>width:o.scale*=width/o.dimensions.x
    bpy.ops.object.convert(target='MESH')
    return register(o,m,n)
box('Main green case',(0,0,.69),(1.92,1.02,.93),green,.026)
box('Toe kick',(0,0,.185),(1.94,.99,.14),dark,.018)
box('Customer panel',(0,.522,.68),(1.80,.036,.84),wood,.019)
for i in range(9):
 x=(i-4)*.187
 box('Front slat',(x,.546,.68),(.178,.026,.77),[wood,woodlight,wood,wooddark][i%4],.005)
for t in (-1,1):
 box('Side enamel',(t*.971,0,.67),(.03,.96,.82),green,.009)
 box('Front channel',(t*.91,.55,.69),(.045,.05,.85),dark,.008)
 box('Storage door',(t*.458,-.524,.68),(.874,.037,.83),green,.015)
 box('Storage pull',(t*.16,-.553,.84),(.10,.041,.027),steel,.01)
 for yy in (-.39,.39):
  xx=t*.79
  box('Caster bracket',(xx,yy,.154),(.115,.115,.11),dark,.01)
  cone('Caster tread',(xx,yy,.083),.083,.083,.051,rubber,14,(0,math.pi/2,0))
  cone('Caster hub',(xx+t*.031,yy,.083),.032,.032,.017,steel,10,(0,math.pi/2,0))
box('Serving top',(0,0,1.207),(2.06,1.36,.082),woodlight,.02)
box('Counter steel skin',(0,0,1.249),(2.01,1.29,.018),steel,.008)
box('Front signage backer',(0,.564,.713),(1.33,.035,.48),green,.028)
txt('Sign coffee', 'CÀ PHÊ',(0,.585,.792),1.12,.22,ivory)
txt('Sign brewed by phin', 'PHA PHIN',(0,.585,.603),.96,.108,ivory)
for sign in (-1,1):
 box('Wings',(sign*1.414,0,1.209),(.79,1.27,.064),woodlight,.014)
 box('Wing rolled rim',(sign*1.415,.635,1.237),(.72,.016,.019),steel,.007)
 for pos in (-.45,.45):
  bar('Wing bracket',(sign*.952,pos,.89),(sign*1.679,pos,1.185),.032,dark)
for t in (-1,1):
 box('Uprights',(t*.949,-.372,2.022),(.058,.059,1.56),dark,.008)
 bar('Awning arms',(t*.973,-1.15,2.949),(t*.973,.63,2.666),.042,dark)
box('Rear upper brace',(0,-.372,2.823),(1.944,.05,.046),dark,.006)
box('Front canvas profile',(0,.641,2.626),(2.085,.027,.099),canvas,.007)
for i in range(9):
 # Wide and narrow cloth strips preserve a familiar street-cart silhouette.
 x=(i-4)*.224
 box('Awning panel',(x,-.225,2.804),(.228,1.85,.035),canvas if i%2==0 else ivory,.003,(-.157,0,0))
 box('Awning valance',(x,.696,2.598),(.227,.023,.195),canvas if i%2==0 else ivory,.006)
box('Hanging sign',(0,-.298,2.52),(1.598,.068,.42),green,.023)
box('Sign rim top',(0,-.260,2.71),(1.495,.013,.015),ivory,.004)
box('Sign rim lower',(0,-.260,2.331),(1.495,.013,.015),ivory,.004)
txt('Hanging title','CÀ PHÊ PHIN',(0,-.259,2.52),1.40,.193,ivory)
# Drip station, exposed on the counter, clear left-side point for the payment board.
box('Tray',(.42,-.12,1.276),(.64,.43,.032),dark,.014)
for i in range(3):
 x=.199+.205*i
 cone('Saucer',(x,-.10,1.299),.071,.071,.017,ivory,14)
 cone('Phin cup',(x,-.10,1.364),.049,.070,.117,ceramic,16)
 cone('Phin rim',(x,-.10,1.431),.069,.069,.017,steel,16)
 cone('Phin filter',(x,-.10,1.466),.059,.066,.078,steel,16)
 cone('Phin lid',(x,-.10,1.509),.066,.066,.013,steel,16)
 cone('Phin knob',(x,-.10,1.527),.017,.014,.023,coffee,12)
# Neutral travel-cup stack and compact kettle, with no real brand graphics.
for x,y,nn,m in [(1.216,.121,3,warm),(1.434,.088,4,ivory),(1.626,-.061,5,ivory)]:
 for j in range(nn):
  cone('Stacked cup',(x,y,1.31+j*.040),.042,.061,.112,m,16)
 cone('Nested cup interior',(x,y,1.357+(nn-1)*.040),.052,.052,.003,coffee,16)
cone('Kettle base',(-.4,-.235,1.29),.118,.117,.049,coffee,24)
cone('Kettle lower',(-.4,-.235,1.395),.11,.082,.20,steel,20)
cone('Kettle lid',(-.4,-.235,1.508),.080,.068,.026,steel,20)
cone('Kettle knob',(-.4,-.235,1.527),.025,.021,.020,coffee,12)
bar('Kettle spout',(-.32,-.223,1.41),(-.216,-.209,1.49),.041,steel)
bar('Kettle handle',(-.47,-.24,1.48),(-.548,-.24,1.43),.031,coffee)
bar('Kettle handle',(-.548,-.24,1.43),(-.499,-.24,1.369),.031,coffee)
box('Paper napkin holder',(1.51,.32,1.31),(.285,.187,.121),warm,.02)
box('Napkins',(1.51,.32,1.378),(.18,.11,.032),ivory,.005)
# Collapse parts by material for predictable draw calls. GLB contains no lights or cameras.
for m,items in mats.items():
 bpy.ops.object.select_all(action='DESELECT')
 for ob in items:
  ob.select_set(True);bpy.context.view_layer.objects.active=ob
  for modifier in list(ob.modifiers):
   bpy.ops.object.modifier_apply(modifier=modifier.name)
 bpy.context.view_layer.objects.active=items[0]
 if len(items)>1:bpy.ops.object.join()
 bpy.context.view_layer.objects.active.name=m.name
 bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
bpy.ops.object.select_all(action='SELECT')
bpy.context.view_layer.objects.active=next(iter(mats.values()))[0]
bpy.ops.object.join()
bpy.context.object.name='Saigon Coffee Cart - Original SCAMMAZE Asset'
out.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_texcoords=False,export_yup=True)
print(out, out.stat().st_size)

"""Original contemporary Saigon rowhouse / Nhà Hiên Đá. Blender 4.3+.
python texture.py; blender -b -t 3 -P modern-limestone.py -- [--render]
Metres, unified asset-local X/right Y/up Z/front; Blender maps (x,-z,y).
"""
from pathlib import Path
from math import pi,sin,cos
import sys
import bpy
from mathutils import Vector

P=Path(__file__).resolve().parent
DEPTH_SCALE=10.4/12.8

def materials():
 m=bpy.data.materials.new('Aluminium, wood and glazing / packed atlas')
 m.use_nodes=True
 nodes=m.node_tree.nodes
 links=m.node_tree.links
 b=nodes.get('Principled BSDF');b.inputs['Specular IOR Level'].default_value=.32
 for key in ('color','normal','orm'):
  n=nodes.new('ShaderNodeTexImage');n.label=key
  n.image=bpy.data.images.load(str(P/'maps'/f'modern-limestone-{key}.jpg'))
  if key!='color':n.image.colorspace_settings.name='Non-Color'
  n.image.pack()
  if key=='color': links.new(n.outputs['Color'],b.inputs['Base Color'])
  if key=='normal':
   norm=nodes.new('ShaderNodeNormalMap');norm.inputs['Strength'].default_value=.68
   links.new(n.outputs['Color'],norm.inputs['Color']);links.new(norm.outputs['Normal'],b.inputs['Normal'])
  if key=='orm':
   sep=nodes.new('ShaderNodeSeparateColor');links.new(n.outputs['Color'],sep.inputs[0])
   links.new(sep.outputs['Green'],b.inputs['Roughness']);links.new(sep.outputs['Blue'],b.inputs['Metallic'])
 f=bpy.data.materials.new('Aluminium, wood and glazing / distant atlas')
 f.use_nodes=True;b=f.node_tree.nodes.get('Principled BSDF');b.inputs['Roughness'].default_value=.84
 n=f.node_tree.nodes.new('ShaderNodeTexImage');n.image=bpy.data.images.load(str(P/'maps'/'modern-limestone-lod-color.jpg'));n.image.pack()
 f.node_tree.links.new(n.outputs['Color'],b.inputs['Base Color'])
 outer=m.copy();outer.name="Exterior / limestone and concrete"
 distant_outer=f.copy();distant_outer.name="Exterior / limestone and concrete distant"
 return (outer,m),(distant_outer,f)

class Mesh:
 def __init__(self, depth_scale=DEPTH_SCALE):
  self.v=[];self.f=[];self.u=[];self.material=[];self.depth_scale=depth_scale
 def poly(self,points,tile):
  # Isolated atlas tiles include a safe inside margin, with local planar UVs at the actual face.
  a,b,c=(Vector(p) for p in points[:3]); n=(b-a).cross(c-a)
  axes=[i for i in range(3) if i!=max(range(3),key=lambda i:abs(n[i]))]
  lo=[min(v[i] for v in points) for i in axes];hi=[max(v[i] for v in points) for i in axes]
  iy,ix=divmod(tile,4); pad=.025
  self.material.append(0 if tile in (0,1,2,7,12,15) else 1)
  off=len(self.v)
  self.v.extend((x,-z*self.depth_scale,y) for x,y,z in points);self.f.append(tuple(range(off,len(self.v))))
  for v in points:
   u,w=[(v[k]-lo[i])/max(.0001,hi[i]-lo[i]) for i,k in enumerate(axes)]
   self.u.append(((ix+pad+u*(1-2*pad))/4,(3-iy+pad+w*(1-2*pad))/4))
 def box(self,x0,x1,y0,y1,z0,z1,t):
  a=(x0,y0,z0);b=(x1,y0,z0);c=(x1,y1,z0);d=(x0,y1,z0)
  A=(x0,y0,z1);B=(x1,y0,z1);C=(x1,y1,z1);D=(x0,y1,z1)
  for face in ((A,B,C,D),(b,a,d,c),(a,A,D,d),(B,b,c,C),(a,b,B,A),(D,C,c,d)):self.poly(face,t)
 def rod(self,a,b,rad,t,n=6):
  a,b=Vector(a),Vector(b);u=(b-a).normalized()
  p=u.cross(Vector((0,1,0)))
  if p.length<.1:p=u.cross(Vector((1,0,0)))
  p.normalize(); q=u.cross(p).normalized()
  r0=[a+rad*(p*cos(i*2*pi/n)+q*sin(i*2*pi/n)) for i in range(n)]
  r1=[b+rad*(p*cos(i*2*pi/n)+q*sin(i*2*pi/n)) for i in range(n)]
  self.poly(r0[::-1],t);self.poly(r1,t)
  for i in range(n):j=(i+1)%n;self.poly([r0[i],r0[j],r1[j],r1[i]],t)
 def obj(self,name,m):
  mesh=bpy.data.meshes.new(name);mesh.from_pydata(self.v,[],self.f);mesh.update()
  uv=mesh.uv_layers.new(name='Packed atlas')
  for i,value in enumerate(self.u):uv.data[i].uv=value
  o=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(o);
  for mat in m:o.data.materials.append(mat)
  for poly,idx in zip(mesh.polygons,self.material):poly.material_index=idx
  return o

def house(near,m):
 # Every architectural element fits this row plot. Geometry is authored in metres.
 M=Mesh();box=M.box
 # The front wall deliberately stops well behind the street edge. Two open-air loggias
 # continue into the shell; the full shell is modelled, including unglazed side walls.
 box(-3.25,-3.07,0,10.24,-6.4,5.86,15)
 box(3.07,3.25,0,10.24,-6.4,5.86,15)
 # Finished side returns meet the limestone portal instead of exposing floor-slab joints.
 box(-3.25,-3.07,0,10.24,5.86,6.308,15)
 box(3.07,3.25,0,10.24,5.86,6.308,15)
 box(-3.07,3.07,0,10.24,-6.4,-6.22,15)
 box(-3.07,3.07,0,.20,-6.22,6.4,7)
 for y,z in ((3.29,6.30),(6.46,6.26),(9.68,6.27)):
  box(-3.07,3.07,y-.15,y,-6.22,z,15)
 box(-3.13,3.13,9.68,9.77,-6.20,6.25,12)
 box(-3.07,3.07,9.77,10.24,5.96,6.29,0)
 box(-3.07,3.07,9.77,10.21,-6.22,-6.01,15)
 # Roof stairhead supplies final height; possible adjoining rows are not encroached.
 box(.42,2.51,9.77,10.85,-4.87,-2.66,15)
 box(.38,2.55,10.85,10.90,-4.92,-2.62,12)
 # Substantial projecting stone surround with measured coping and thin shadow joints.
 box(-3.07,-2.72,2.85,10.22,5.22,6.34,0)
 box(2.65,3.07,2.85,10.22,5.22,6.34,0)
 box(-2.72,2.65,9.52,10.22,5.14,6.34,0)
 box(-3.12,3.12,10.22,10.25,5.94,6.355,12)
 box(-2.72,2.65,3.07,3.29,5.89,6.37,0)
 box(-2.72,2.65,6.24,6.46,5.89,6.34,0)
 # Stone roadway plinth, pivot front door + protected ground parking access.
 box(-3.07,3.07,.20,3.075,5.143,5.33,15)
 box(-3.07,-2.78,.20,3.075,5.33,6.28,1)
 box(2.75,3.07,.20,3.075,5.33,6.28,1)
 box(.86,1.36,.20,3.075,5.33,6.26,1)
 box(-2.78,2.75,2.77,3.075,5.33,6.35,1)
 box(-2.74,.83,.20,.245,5.65,6.26,7)
 box(1.37,2.73,.20,.265,5.67,6.28,7)
 # Gate is behind the stone jamb, using an opaque enamel/glazing layer.
 box(-2.744,.823,.246,2.66,5.328,5.52,4)
 box(-2.69,.756,.32,2.59,5.52,5.55,5)
 box(-2.686,.755,1.83,2.45,5.55,5.574,6)
 for x in ([-2.68,-2.11,-1.55,-.97,-.403,.17,.733] if near else [-2.68,-1.55,-.403,.733]):
  box(x,x+.034,.31,2.59,5.574,5.608,4)
 for y in (.50,1.75,2.50):
  box(-2.70,.763,y,y+.033,5.568,5.613,4)
 box(1.39,2.72,.266,2.70,5.331,5.552,4)
 box(1.43,2.47,.291,2.65,5.552,5.602,9)
 box(2.51,2.675,.291,2.65,5.552,5.603,6)
 box(2.32,2.339,1.00,1.30,5.615,5.66,4)
 if near:
  box(.96,1.12,1.39,1.66,6.255,6.278,4)
  box(1.005,1.07,1.557,1.61,6.28,6.295,6)
  for y in (2.87,2.92,2.97):
   box(-2.64,-1.60,y,y+.012,6.347,6.365,4)
 # Offset double-width second-floor balcony; on the upper floor the right bay opens onto a
 # distinct deep terrace. The right-side bays' glazing is one metre further from street.
 for level,y,lay,z_L,z_R,split in (
  (1,3.29,6.21,4.79,4.43,.80),
  (2,6.46,9.50,5.64,4.16,-.38)
 ):
  box(-2.72,split,y,lay,z_L-.20,z_L,15)
  box(split,2.65,y,lay,z_R-.19,z_R,15)
  # Connector wall and independent ceiling around the projection.
  box(split-.09,split,y,lay,z_R,z_L,0)
  for x0,x1,z in ((-2.72,split-.08,z_L),(split+.07,2.65,z_R)):
   box(x0+.14,x1-.14,y+.15,y+2.49,z,z+.04,4)
   panes=2 if (near or x1-x0>2.1) else 1
   p=(x1-x0-.39)/panes
   for k in range(panes):
    left=x0+.195+k*p
    tint=6
    box(left,left+p-.039,y+.213,y+2.425,z+.04,z+.054,tint)
   # Narrow horizontal head angle and vertical frame at visible real glazing seam.
   box(x0+.12,x1-.12,y+2.482,y+2.545,z+.048,z+.084,4)
   if near and x1-x0>2.1:
    box(x0+.23,x0+.45,y+.226,y+2.396,z+.052,z+.06,8)
  # Deep slab coping on each terrace for measured architectural shadow.
  box(-2.70,2.63,y,y+.022,min(z_L,z_R)+.25,6.26,7)
  if level==1:
   x0,x1=-2.68,.69
  else:
   x0,x1=-.37,2.62
  for u in range((11 if level==1 else 10) if near else 5):
   k=x0+(x1-x0)*u/((10 if level==1 else 9) if near else 4)
   box(k,k+.025,y+.045,y+.98,6.09,6.118,4)
  box(x0,x1+.039,y+.952,y+.999,6.064,6.142,4)
  box(x0,x1+.039,y+.181,y+.205,6.078,6.128,4)
  # Honey timber follows the structural opening: full-height fins to shade west windows,
  # independent of distant glass. Only the exposed right bay at level 2 has the garden.
  xa,xb=(1.34,2.51) if level==1 else (-2.56,-1.12)
  n=(7 if level==1 else 8) if near else (4 if level==1 else 5)
  for k in range(n):
   x=xa+(xb-xa)*k/(n-1)
   d=.19+(.034*(k%2) if near else 0)
   box(x,x+.077,y+.23,lay-.10,6.20-d,6.20,9 if k%3 else 3)
  for yp in (y+.25,lay-.17):
   box(xa-.035,xb+.118,yp,yp+.038,5.945,6.161,4)
 # Vertical clearly articulated retreat in top portico; thin physical aluminum top/drip edges.
 box(-.39,2.64,9.40,9.51,4.11,6.26,0)
 box(-2.64,-.40,6.535,6.61,5.66,6.22,0)
 box(-2.641,-.40,9.462,9.52,5.69,6.24,0)
 # Four thin limestone panel control joints; not dark false contrast or overlay lines.
 if near:
  for h in (4.91,5.95,7.94,9.11):
   for xa,xb in [(-3.065,-2.725),(2.655,3.065)]:
    box(xa,xb,h,h+.010,6.333,6.343,1)
 # One weatherproof planter on lower balcony and a designed garden bench at the upper loggia.
 # Lance leaves are closed four-triangle folded volumes (opaque, no billboards).
 for q,(x,y,z,w,d) in enumerate([(1.72,3.307,5.13,1.50,.47),(.65,6.477,5.84,1.58,.55),(2.19,6.477,5.84,.51,.58)]):
  box(x-w/2,x+w/2,y,y+.36,z-d/2,z+d/2,14)
  box(x-w/2-.019,x+w/2+.019,y+.335,y+.382,z-d/2-.019,z+d/2+.019,15)
  box(x-w/2+.040,x+w/2-.04,y+.38,y+.390,z-d/2+.04,z+d/2-.04,7)
  for j in range((20 if q<2 else 10) if near else (10 if q<2 else 5)):
   a=(j*2.399+q*.43);spread=.095+.04*((j*3)%4)
   root=Vector((x+(w-.25)*(.5-(j*.618)%1),y+.39,z+(d-.13)*(.5-(j*.371)%1)))
   tip=root+Vector((cos(a)*spread,.22+.061*((j+q)%6),sin(a)*spread))
   mid=root.lerp(tip,.56);dx=sin(a)*(.040+.015*(j%3));dz=-cos(a)*(.040+.015*(j%3))
   e1=(mid.x+dx,mid.y,mid.z+dz);e2=(mid.x-dx,mid.y,mid.z-dz);crease=mid+Vector((0,0,.022))
   for face in [(root,crease,e1),(crease,tip,e1),(root,e2,crease),(crease,e2,tip)]:
    M.poly(face,(10,11,13)[j%3]);M.poly(face[::-1],(10,11,13)[j%3])
 return M.obj('Nhà Hiên Đá near' if near else 'Nhà Hiên Đá distant',m)

def export(o,path):
 bpy.ops.object.select_all(action='DESELECT')
 o.select_set(True);bpy.context.view_layer.objects.active=o
 bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,export_yup=True,export_materials='EXPORT',export_cameras=False,export_lights=False)

def preview(near,far):
 s=bpy.context.scene
 far.hide_render=True
 camera_data=bpy.data.cameras.new('Camera');camera=bpy.data.objects.new('Camera',camera_data)
 s.collection.objects.link(camera);s.camera=camera
 camera.location=(9.2,-23.1,6.6)
 camera.rotation_euler=(Vector((.04,-3.25,5.35))-camera.location).to_track_quat('-Z','Y').to_euler()
 camera_data.lens=50
 world=bpy.data.worlds.new('Soft sky');s.world=world;world.use_nodes=True
 world.node_tree.nodes.get('Background').inputs[0].default_value=(.73,.82,.91,1)
 world.node_tree.nodes.get('Background').inputs[1].default_value=.56
 light_data=bpy.data.lights.new('Afternoon sun','SUN')
 light_data.energy=3.0;light_data.color=(1,.87,.72);light_data.angle=.09
 L=bpy.data.objects.new('Afternoon sun',light_data);s.collection.objects.link(L)
 L.rotation_euler=Vector((.44,.50,-.93)).to_track_quat('-Z','Y').to_euler()
 bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,-.001))
 floor=bpy.data.materials.new('Neutral clay sweep');floor.diffuse_color=(.245,.293,.320,1);bpy.context.object.data.materials.append(floor)
 s.render.engine='CYCLES';s.cycles.samples=24
 try:s.cycles.use_denoising=False
 except:pass
 s.render.resolution_percentage=100;s.render.resolution_x=860;s.render.resolution_y=760
 s.render.image_settings.file_format='JPEG';s.render.image_settings.quality=88
 s.render.filepath=str(P/'modern-limestone-preview.jpg')
 bpy.ops.render.render(write_still=True)

if __name__ == '__main__':
 bpy.ops.wm.read_factory_settings(use_empty=True)
 bpy.context.preferences.filepaths.save_version=0
 main,coarse=materials();near=house(True,main);far=house(False,coarse)
 export(near,P/'modern-limestone.glb');export(far,P/'modern-limestone-lod.glb')
 far.hide_set(True);bpy.ops.wm.save_as_mainfile(filepath=str(P/'modern-limestone.blend'))
 if '--render' in sys.argv:preview(near,far)

"""Original procedural maps. No external images or textures."""
from pathlib import Path
import numpy as np
from PIL import Image
P=Path(__file__).resolve().parent/'maps';P.mkdir(exist_ok=True)
N=256; atlas=np.zeros((1024,1024,3),np.uint8)
normal=np.zeros_like(atlas); orm=np.zeros_like(atlas)
rng=np.random.default_rng(47502)
x,y=np.meshgrid(np.linspace(0,1,N),np.linspace(0,1,N))
def noise(a,b):
 return np.asarray(Image.fromarray(np.uint8(rng.random((b,a))*255)).resize((N,N),Image.Resampling.BICUBIC),dtype=np.float32)/255-.5
pals=[
 ((222,215,198),.85,0,'limestone'),((202,191,167),.87,0,'limestone'),((114,114,103),.90,0,'concrete'),((152,107,64),.62,0,'wood'),
 ((46,49,48),.50,.24,'metal'),((56,61,62),.55,.19,'gate'),((55,70,74),.31,0,'glass'),((141,130,114),.84,0,'stone'),
 ((209,199,179),.76,0,'linen'),((178,128,78),.59,0,'wood'),((62,86,44),.86,0,'leaf'),((87,108,55),.83,0,'leaf'),
 ((179,172,160),.92,0,'roof'),((64,80,61),.84,0,'leaf'),((101,100,89),.77,0,'terracotta'),((185,176,159),.88,0,'concrete')]
for i,(rgb,r,met,k) in enumerate(pals):
 fine=rng.normal(0,1,(N,N))
 cloudy=noise(13,13); patch=noise(5,6); streak=noise(59,5)
 if k=='limestone':
  lamina=noise(7,53)+.33*noise(23,103)
  pore=(fine<-1.45)*(.4+cloudy)*np.maximum(0,patch+.62)
  value=patch*.067+cloudy*.031+lamina*.064+fine*.011-pore*.12
  bump=(fine*.0022+lamina*.0058-pore*.011)
 elif k=='plaster':
  flakes=(noise(42,48)>.34)*(cloudy+.35)
  wet=((patch+.57)**2)*(np.clip(y-.36,0,1)**1.5)*28
  value=cloudy*.080+patch*.17+streak*.046+fine*.014-wet*.009-flakes*.075
  bump=(fine*.0019+cloudy*.0035+streak*.0015+flakes*.0018)
 elif k in ('concrete','stone','roof','terracotta'):
  value=cloudy*.11+patch*.15+fine*.022+streak*.036
  if k=='stone':
   grout=((x*4)%1<.027)|((y*8)%1<.036)
   value-=grout*.16; bump=(fine*.003+cloudy*.006-grout*.005)
  else: bump=fine*.003+cloudy*.005
 elif k in ('metal','gate','equipment'):
  value=cloudy*.048+fine*.011+patch*.045
  bump=streak*.0012+fine*.0011
 elif k=='glass':
  value=(1-y)*.24+patch*.021; bump=np.zeros_like(x)
 elif k=='wood':
  grain=noise(96,4)+.26*np.sin(x*185+y*1.61+cloudy*1.3)+.08*np.sin(x*470)
  value=grain*.21+fine*.018+patch*.052; bump=grain*.014+fine*.0014
 else:
  value=cloudy*.085+patch*.036+fine*.012; bump=cloudy*.002+fine*.0012
 col=np.uint8(np.clip(np.array(rgb).reshape(1,1,3)*(1+value[:,:,None]),0,255))
 dy,dx=np.gradient(bump); normals=np.stack([-dx*8.8,dy*8.8,np.ones_like(dx)],2); normals/=np.linalg.norm(normals,axis=2)[:,:,None]
 o=np.ones((N,N,3),dtype=np.float32); o[:,:,1]=np.clip(r+patch*.09+fine*.011,.07,.96);o[:,:,2]=met
 row,colnum=divmod(i,4);z=np.s_[row*N:(row+1)*N,colnum*N:(colnum+1)*N]
 atlas[z]=col;normal[z]=np.uint8((normals*.5+.5)*255);orm[z]=np.uint8(o*255)
Image.fromarray(atlas).save(P/'modern-limestone-color.jpg',quality=88,subsampling=0,optimize=True)
Image.fromarray(normal).save(P/'modern-limestone-normal.jpg',quality=91,subsampling=0,optimize=True)
Image.fromarray(orm).resize((512,512),Image.Resampling.BOX).save(P/'modern-limestone-orm.jpg',quality=93,subsampling=0,optimize=True)
Image.fromarray(atlas).resize((512,512),Image.Resampling.LANCZOS).save(P/'modern-limestone-lod-color.jpg',quality=87,subsampling=0,optimize=True)

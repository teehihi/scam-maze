"""Original deterministic atlas, no borrowed imagery. Pillow+numpy."""
import PIL.Image as I, numpy as np
from PIL import ImageFilter
from pathlib import Path
D=Path(__file__).parent
palette=[(207,200,184),(144,129,104),(166,153,134),(71,76,74),(152,99,62),(52,62,66),(35,48,52),(140,127,105),(66,78,83),(194,170,140),(223,216,198),(85,114,54),(177,173,146),(75,68,53),(193,187,173),(88,90,83)]
rough=[.84,.72,.69,.46,.51,.63,.34,.78,.45,.65,.59,.84,.88,.81,.80,.85]
rng=np.random.default_rng(53691)
N=192
a=np.zeros((N*4,N*4,3),np.uint8)
o=np.zeros_like(a); n=np.zeros_like(a)
x,y=np.meshgrid(np.arange(N),np.arange(N))
for k,base in enumerate(palette):
    raw=rng.random((N,N))
    def noise(d):
        return np.asarray(I.fromarray((rng.random((d,d))*255).astype('uint8')).resize((N,N),I.Resampling.BICUBIC))/255-.5
    h=.110*noise(4)+.071*noise(12)+.036*noise(32)+.013*(raw-.5)
    light=1+.15*noise(4)+.09*noise(15)+.065*noise(65)+.045*(raw-.5)
    if k in (1,9):
        pores=(raw>.972).astype(float)
        light-=.073*pores
        h-=.048*pores
        veins=np.sin(y*.75+x*.15+np.sin(x*.076)*.8) + .35*np.sin(y*.21+x*.09)
        light+=.034*veins
    if k in (6,8):
        light+=.27*((N-y)/N-.5)+.09*np.sin((x+y*.63)/34)
        h*=.07
    if k in (2,7):
        tile=48 if k!=9 else 32
        gap=(y%tile<2)|((x+((y//tile)%2)*(tile//2)*(k==7))%tile<2)
        h-=.10*gap
        light-=.11*gap
    if k in (3,8,13):
        edgemetal=np.sin(x/2.7)
        light+=.03*edgemetal
        h+=.01*edgemetal
    if k in (4,):
        grain=np.sin(x*.42+.18*np.sin(y*.079))+.25*np.cos(x*.97-y*.038)
        light+=.086*grain;h+=.026*grain
    if k==12:
        rib=np.cos(x/3.8)
        light+=.116*rib;h+=.12*rib
    if k==10:
        folds=np.cos(x/16)
        light+=.16*folds;h+=.10*folds
    i,j=divmod(k,4);sl=np.s_[i*N:(i+1)*N,j*N:(j+1)*N]
    a[sl]=np.clip(np.array(base)[None,None,:]*light[:,:,None],0,255).astype(np.uint8)
    o[sl]=np.stack([np.ones_like(h)*255,np.clip(rough[k]*255+24*(light-1),0,255),np.ones_like(h)*(36 if k in (3,5,8) else 0)],axis=-1).astype(np.uint8)
    gy,gx=np.gradient(h)
    rgb=np.stack([-.90*gx,.90*gy,np.ones_like(h)*.25],axis=-1)
    rgb/=np.linalg.norm(rgb,axis=-1,keepdims=True)
    n[sl]=np.clip((rgb*.5+.5)*255,0,255).astype(np.uint8)
I.fromarray(a).save(D/'modern-villa-color.jpg',quality=86,optimize=True,subsampling=0)
I.fromarray(o).resize((384,384),I.Resampling.BOX).save(D/'modern-villa-orm.png',optimize=True)
I.fromarray(n).resize((384,384),I.Resampling.BOX).save(D/'modern-villa-normal.png',optimize=True)
I.fromarray(a).resize((384,384),I.Resampling.BOX).save(D/'modern-villa-far.jpg',quality=76,optimize=True)

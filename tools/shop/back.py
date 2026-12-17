import numpy as np
from PIL import Image
d=np.load('mesh.npz');P=d['P'];UV=d['UV'];I=d['I'].reshape(-1,3)
S=1024
pos=np.full((S,S,3),np.nan,np.float32)
for t in I:
    uv=UV[t]*S; p3=P[t]
    if not ((p3[:,1]>1.2).any() and (p3[:,1]<1.52).any() and (np.abs(p3[:,0])<0.2).any()): continue
    x0,y0=np.floor(uv.min(0)).astype(int)-1;x1,y1=np.ceil(uv.max(0)).astype(int)+1
    xs,ys=np.meshgrid(np.arange(max(x0,0),min(x1,S-1)+1),np.arange(max(y0,0),min(y1,S-1)+1))
    px=xs.ravel()+.5;py=ys.ravel()+.5
    (ax,ay),(bx,by),(cx,cy)=uv
    den=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
    if abs(den)<1e-9: continue
    l1=((by-cy)*(px-cx)+(cx-bx)*(py-cy))/den;l2=((cy-ay)*(px-cx)+(ax-cx)*(py-cy))/den;l3=1-l1-l2
    m=(l1>=-.08)&(l2>=-.08)&(l3>=-.08)
    if not m.any(): continue
    L=np.stack([l1[m],l2[m],l3[m]],1)
    pos[ys.ravel()[m],xs.ravel()[m]]=L@p3
x,h,z=pos[...,0],pos[...,1],pos[...,2]
X0,X1,H0,H1=-0.13,0.13,1.24,1.42
ok=(~np.isnan(x))&(z<-0.12)&(x>X0)&(x<X1)&(h>H0)&(h<H1)
out=np.zeros((S,S,3),np.uint8)
out[...,0][ok]=np.clip((x[ok]-X0)/(X1-X0)*255,0,255).astype(np.uint8)
out[...,1][ok]=np.clip((h[ok]-H0)/(H1-H0)*255,0,255).astype(np.uint8)
out[...,2][ok]=255
# pecho izquierdo (lado del corazón, +x): B=128, x en [CX0,CX1], altura en [CH0,CH1]
CX0,CX1,CH0,CH1=-0.02,0.18,1.30,1.50
okc=(~np.isnan(x))&(z>-0.08)&(x>CX0)&(x<CX1)&(h>CH0)&(h<CH1)&~ok
out[...,0][okc]=np.clip((x[okc]-CX0)/(CX1-CX0)*255,0,255).astype(np.uint8)
out[...,1][okc]=np.clip((h[okc]-CH0)/(CH1-CH0)*255,0,255).astype(np.uint8)
out[...,2][okc]=128
print('pecho',okc.sum())
Image.fromarray(out).save('kit_back.png')
ys,xs=np.nonzero(ok);print(ok.sum(),xs.min(),xs.max(),ys.min(),ys.max(), np.nanmin(z[ok]),np.nanmax(z[ok]))

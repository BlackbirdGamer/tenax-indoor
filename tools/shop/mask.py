import numpy as np
from PIL import Image
from scipy import ndimage
d=np.load('mesh.npz');P=d['P'];UV=d['UV'];I=d['I'].reshape(-1,3)
img=np.asarray(Image.open('skin.png')).astype(np.float32)/255;S=img.shape[0]
pos=np.full((S,S,3),np.nan,np.float32)
for t in I:
    uv=UV[t]*S; p3=P[t]
    x0,y0=np.floor(uv.min(0)).astype(int);x1,y1=np.ceil(uv.max(0)).astype(int)
    xs,ys=np.meshgrid(np.arange(max(x0,0),min(x1,S-1)+1),np.arange(max(y0,0),min(y1,S-1)+1))
    px=xs.ravel()+.5;py=ys.ravel()+.5
    (ax,ay),(bx,by),(cx,cy)=uv
    den=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
    if abs(den)<1e-9: continue
    l1=((by-cy)*(px-cx)+(cx-bx)*(py-cy))/den;l2=((cy-ay)*(px-cx)+(ax-cx)*(py-cy))/den;l3=1-l1-l2
    m=(l1>=-.02)&(l2>=-.02)&(l3>=-.02)
    if not m.any(): continue
    L=np.stack([l1[m],l2[m],l3[m]],1)
    pos[ys.ravel()[m],xs.ravel()[m]]=L@p3
# glTF uv: v down from top? glTF uv origin top-left == image row
hexc=lambda h:np.array([int(h[i:i+2],16)/255 for i in (1,3,5)],np.float32)
PAL=dict(olive='#4b5320',olive2='#3c4419',white='#f1f0ea',orange='#ff6a13',black='#141517',grey='#3a3c40',glove='#1d1f23',sock='#f5f5f3')
names=list(PAL);C=np.stack([hexc(PAL[k]) for k in names])
pix=img.reshape(-1,3)
best=np.full(len(pix),-1);bres=np.full(len(pix),9.);bs=np.zeros(len(pix))
for k,c in enumerate(C):
    s=np.clip(pix@c/(c@c),0.55,1.2);res=np.abs(pix-s[:,None]*c).max(1)
    u=res<bres;best[u]=k;bres[u]=res[u];bs[u]=s[u]
ok=bres<0.07
h=pos[...,1].ravel();ax=np.abs(pos[...,0]).ravel();inside=~np.isnan(h)
R=np.zeros(len(pix),np.uint8)
nm=np.array(names)[best]
up=h>0.97
ol=ok&np.isin(nm,['olive','olive2'])&up;  # en las piernas, el oliva solo sale de mezclar piel y negro
R[ol]=1;R[ol&(ax>0.135)&(h<1.36)]=2
R[ok&((nm=='white')|(nm=='sock'))&up]=3;R[ok&((nm=='white')|(nm=='sock'))&~up]=10
R[ok&(nm=='orange')&up&(ax<0.45)]=4;R[ok&(nm=='orange')&up&(ax>=0.45)]=9;R[ok&(nm=='orange')&~up]=11
dark=ok&np.isin(nm,['black','glove','grey'])
R[dark&up&(ax>=0.42)]=8
R[dark&up&(ax<0.42)]=6
zz=pos[...,2].ravel()
R[dark&up&(ax<0.42)&(h>1.05)]=0
R[dark&up&(ax<0.42)&((h>1.44)|((ax<0.012)&(zz>-0.12)))]=5
R[dark&~up&(h>0.35)]=6
R[ok&(nm=='grey')&~up&(h>0.35)]=7
R[dark&(h<=0.2)]=13
R[dark&(h<=0.15)]=12
R[(R==5)&(h<1.05)]=6
R[~inside]=0
R=R.reshape(S,S)
# cierre morfológico: los píxeles de borde entre dos colores de la equipación (mezcla del JPEG) pasan a la región más cercana
kit=R>0
closed=ndimage.binary_closing(kit,structure=np.ones((3,3)),iterations=5)&inside.reshape(S,S)
holes=ndimage.binary_fill_holes(kit)&~kit
lb,n=ndimage.label(holes);sz=ndimage.sum(holes,lb,range(1,n+1))
small=np.isin(lb,np.nonzero(sz<60)[0]+1)
gap=(closed|small)&~kit
ii=ndimage.distance_transform_edt(~kit,return_distances=False,return_indices=True)
R[gap]=R[ii[0][gap],ii[1][gap]]
print('relleno',gap.sum())
# bordes con la piel: píxeles de mezcla (franja naranja junto a la piel, etc.) a la región vecina si no parecen piel
img2=img.reshape(S,S,3)
kit=R>0
skin=inside.reshape(S,S)&~kit&~ndimage.binary_dilation(kit,iterations=4)
skinmed=np.median(img2[skin],0)
near=ndimage.binary_dilation(kit,iterations=2)&~kit&inside.reshape(S,S)
cand=near&(np.abs(img2-skinmed).max(2)>0.13)
ii=ndimage.distance_transform_edt(~kit,return_distances=False,return_indices=True)
R[cand]=R[ii[0][cand],ii[1][cand]]
print('borde',cand.sum())
# suavizado de los límites entre prendas (dientes del pintado original): mayoría en 5x5
kit=R>0
cnt=np.stack([ndimage.uniform_filter((R==r).astype(np.float32),5) for r in range(14)])
maj=cnt[1:].argmax(0)+1;share=cnt[1:].max(0)
fix=kit&(share>0.55)&(maj!=R)
R[fix]=maj[fix];print('suavizado',fix.sum())
# escote: línea limpia y suave alrededor del cuello (el pintado original iba a escalones por los triángulos).
# Por debajo de la línea es maillot (con un ribete del color del cuello), por encima es piel (región 14).
P3n=pos.reshape(S,S,3);xa=np.abs(P3n[...,0]);hn=P3n[...,1];fz=P3n[...,2]>-0.12
N=np.where(fz,1.572+18*xa**2,1.598+12.6*xa**2)  # sube a los lados: cubre los trapecios, que al pedalear se ven mucho
zone=inside.reshape(S,S)&(xa<0.1)&(hn>1.5)&(hn<1.675)&((R<=5))
kitn=R>0
below=zone&(hn<N);above=zone&(hn>=N)
fillk=below&~kitn
# cada píxel nuevo toma la prenda del píxel de maillot más cercano en 3D (en la textura los vecinos no siempre lo son)
from scipy.spatial import cKDTree
src=(R>0)&(R<=5)&~fillk&inside.reshape(S,S)&(hn>1.35)&~(zone&(hn>=N))
tree=cKDTree(P3n[src]);_,k=tree.query(P3n[fillk])
R[fillk]=R[src][k]
R[below&(hn>N-0.007)]=5
R[above&kitn]=14
print('escote',fillk.sum(),(above&kitn).sum())
# borde de la pernera del culote más ancho (era una línea de 2-3 px que se veía a trozos)
hh=h.reshape(S,S)
hem=R==7
for _ in range(3): hem=ndimage.binary_dilation(hem)&((R==6)|hem)&(hh<0.8)
R[hem]=7;print('borde culote',hem.sum())
R[(R==7)&(hh>0.73)]=6  # el gris de la costura lateral del muslo no es el borde
R[(R==10)&(hh>0.5)&(hh<0.8)]=6
# expand into padding (non-inside) pixels
ins=inside.reshape(S,S)
lab=R.copy()
idx=ndimage.distance_transform_edt(lab==0,return_distances=False,return_indices=True)
near=lab[idx[0],idx[1]]
dist=ndimage.distance_transform_edt(lab==0)
fill=(~ins)&(dist<=8)
lab[fill]=near[fill]
gapfull0=~ins
# shade: luminance ratio vs region's original palette color
reg2pal={14:'skin',12:'black',13:'black',1:'olive',2:'olive2',3:'white',4:'orange',5:'black',6:'black',7:'grey',8:'glove',9:'orange',10:'sock',11:'orange'}
sh=np.zeros((S,S),np.float32)
lum=img.mean(2)
for r,pn in reg2pal.items():
    pc=skinmed if pn=='skin' else hexc(PAL[pn])
    m=lab==r;sh[m]=np.clip(lum[m]/max(pc.mean(),0.03),0,4)
# for dark regions shade from absolute luminance relative to the palette is noisy -> clamp
for r in (5,6,7,8,12,13): sh[lab==r]=np.clip(sh[lab==r],0.6,1.4)
for r in (1,2,3,4,9,10,11,14): sh[lab==r]=np.clip(sh[lab==r],0.55,1.2)
sh_raw=sh

gapfull=gapfull0.copy();gapfull[gap]=True;gapfull[fillk]=True  # lo añadido en el escote era piel: sin sombreado propio
# también los bordes de cada región (mezclas del JPEG)
for r in range(1,15):
    e=(lab==r);gapfull|=e&~ndimage.binary_erosion(e,iterations=1)
sm=np.zeros_like(sh)
# el maillot (1-5) se suaviza junto: así un maillot liso no deja rayas donde el original tenía franjas
for grp in [(1,2,3,4,5)]+[(r,) for r in range(6,15)]:
    gm=np.isin(lab,grp)
    m=(gm&~gapfull).astype(np.float32)
    if m.sum()==0: continue
    num=ndimage.gaussian_filter(sh*m,6);den=ndimage.gaussian_filter(m,6)
    num2=ndimage.gaussian_filter(sh*m,24);den2=ndimage.gaussian_filter(m,24)
    v=np.where(den>0.08,num/np.maximum(den,1e-4),np.where(den2>0.02,num2/np.maximum(den2,1e-4),1.0))  # lejos de todo: sin sombra
    sm[gm]=v[gm]
sh=np.clip(sm,0.82,1.12)
# piel nueva del escote: el tono de la piel de verdad más cercana
sk14=lab==14
if sk14.any():
    real=(lab==0)&ins
    ii=ndimage.distance_transform_edt(~real,return_distances=False,return_indices=True)
    sh[sk14]=np.clip(lum[ii[0][sk14],ii[1][sk14]]/skinmed.mean(),0.6,1.25)
out=np.zeros((S,S,3),np.uint8);out[...,0]=lab*16;out[...,1]=np.clip(sh/2*255,0,255).astype(np.uint8)
Image.fromarray(out).save('kit_mask.png')
print('piel media', '#%02x%02x%02x'%tuple((skinmed*255).round().astype(int)))
# posición en reposo de cada píxel de la equipación (para dibujos: rayas, degradados...):
# altura h de 0 a 2.0 m en 15 bits (v3: incluye piernas y calcetines) (R bits 0-6 = parte alta, G = parte baja), R bit 7 = delante;
# B = lado x de -0.32 a 0.32 m (el cuerpo del maillot)
P3=pos.reshape(S,S,3)
ii=ndimage.distance_transform_edt(np.isnan(P3[...,0]),return_distances=False,return_indices=True)
Pn=P3[ii[0],ii[1]]
okp=(lab>0)
hq=np.clip(np.round(Pn[...,1]/2.0*32767),0,32767).astype(np.int32)
fr=(Pn[...,2]>-0.12).astype(np.int32)
po=np.zeros((S,S,3),np.uint8)
po[...,0]=np.where(okp,(fr<<7)|(hq>>8),0)
po[...,1]=np.where(okp,hq&255,0)
po[...,2]=np.where(okp,np.clip(np.round((Pn[...,0]+0.32)/0.64*254)+1,1,255),0)
Image.fromarray(po).save('kit_pos.png')
for r in range(14): print(r,(lab==r).sum())
# debug visual
cols=np.array([[0,0,0],[0,200,0],[0,90,0],[255,255,255],[255,120,0],[255,0,255],[0,0,255],[120,120,255],[255,255,0],[255,0,0],[0,255,255],[255,180,180],[128,64,0],[0,64,128],[255,200,150]],np.uint8)
dbg=(img*255).astype(np.uint8)//3+cols[lab]//3*2
Image.fromarray(dbg).save('dbg.png')

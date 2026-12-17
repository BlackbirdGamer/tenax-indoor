# kit_limb.png: coordenadas de manga y muslo por píxel (para pintar banderas, textos y escudos en las mangas y el culote)
# R = s, distancia a lo largo del miembro (0..255 = 0..0,51 m, 2 mm), G = ángulo alrededor del eje (0..255 = 0..2π;
# 0 = arriba en las mangas, fuera en los muslos; crece hacia delante), B = 1 manga izq (+x), 2 manga dcha, 3 muslo izq, 4 muslo dcha
import numpy as np
from PIL import Image
pos=np.load('pos.npy');S=pos.shape[0]
lab=(np.asarray(Image.open('../tenax-indoor/models/kit_mask.png'))[...,0].astype(int)+8)>>4
ok=~np.isnan(pos[...,0]);x=pos[...,0];h=pos[...,1];z=pos[...,2]
out=np.zeros((S,S,3),np.uint8)
def limb(sel,code,ref,start):
    Q=pos[sel];c=Q.mean(0);u,s_,vt=np.linalg.svd(Q-c,full_matrices=False);a=vt[0]
    if a@start<0: a=-a  # a: del hombro/cadera hacia fuera
    t=(Q-c)@a; t0=t.min(); s=t-t0
    r=(Q-c)-np.outer(t,a)
    e0=ref-a*(ref@a);e0/=np.linalg.norm(e0);e1=np.cross(a,e0)
    if e1[2]<0: e1=-e1  # el ángulo crece hacia delante
    th=np.arctan2(r@e1,r@e0)%(2*np.pi)
    print(code,'eje',a.round(3),'largo',s.max().round(3),'n',len(Q))
    o=np.zeros((len(Q),3),np.uint8)
    o[:,0]=np.clip(np.round(s/0.51*255),0,255);o[:,1]=np.round(th/(2*np.pi)*255)%256;o[:,2]=code
    out[sel]=o
kit=ok&(lab>=1)&(lab<=5)
for sx,code in [(1,1),(-1,2)]:
    limb(kit&(sx*x>0.17)&(h>1.2),code,np.array([0,1.,0]),np.array([sx,-0.3,0]))
cul=ok&((lab==6)|(lab==7))&(h<0.96)
for sx,code in [(1,3),(-1,4)]:
    limb(cul&(sx*x>0.02),code,np.array([sx,0,0.]),np.array([0,-1.,0]))
Image.fromarray(out).save('kit_limb.png')

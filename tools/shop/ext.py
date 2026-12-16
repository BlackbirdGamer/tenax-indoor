import json,struct,numpy as np,io,sys
from PIL import Image
f=sys.argv[1]
b=open(f,'rb').read();l=struct.unpack('<I',b[12:16])[0];j=json.loads(b[20:20+l]);B=20+l+8
def bv(i):
    v=j['bufferViews'][i];return b[B+v.get('byteOffset',0):B+v.get('byteOffset',0)+v['byteLength']]
def acc(i):
    a=j['accessors'][i];v=j['bufferViews'][a['bufferView']]
    n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']];dt={5126:np.float32,5123:np.uint16,5125:np.uint32,5121:np.uint8}[a['componentType']]
    raw=b[B+v.get('byteOffset',0)+a.get('byteOffset',0):]
    return np.frombuffer(raw,dtype=dt,count=a['count']*n).reshape(a['count'],n) if n>1 else np.frombuffer(raw,dtype=dt,count=a['count'])
img=Image.open(io.BytesIO(bv(j['images'][2]['bufferView']))).convert('RGB');img.save('skin.png');print(img.size)
mi=[m['name'] for m in j['materials']].index('rider_skin')
for p in j['meshes'][4]['primitives']:
    if p['material']==mi:
        P=acc(p['attributes']['POSITION']);UV=acc(p['attributes']['TEXCOORD_0']);I=acc(p['indices'])
np.savez('mesh.npz',P=P,UV=UV,I=I)
print(P.min(0),P.max(0),UV.min(0),UV.max(0),len(I)//3)

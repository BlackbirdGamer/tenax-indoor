# Mobiliario y vegetación del modo cartoon (Blender): farola de forja, banco, copa de árbol y tronco.
# Mallas ligeras con colores por vértice, exportadas a models/props.glb. La app las dibuja instanciadas.
# Uso: blender --background --python tools/build_props.py
import bpy, bmesh, math, os, random
from mathutils import Vector, Matrix, noise

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'models', 'props.glb')
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
random.seed(7)

def lin(h): return tuple((int(h[i:i + 2], 16) / 255) for i in (1, 3, 5))

class Part:
    def __init__(self): self.bm = bmesh.new(); self.col = self.bm.loops.layers.color.new('Col')
    def paint(self, faces, hexc):
        c = (*lin(hexc), 1.0)
        for f in faces:
            for l in f.loops: l[self.col] = c
    def cyl(self, a, b, r0, r1, seg, hexc, caps=True):
        a, b = Vector(a), Vector(b); d = (b - a).normalized()
        side = Vector((1, 0, 0)) if abs(d.x) < 0.9 else Vector((0, 1, 0))
        u = (side - d * side.dot(d)).normalized(); v = d.cross(u)
        rings = [[self.bm.verts.new(p + (u * math.cos(t) + v * math.sin(t)) * r) for t in (2 * math.pi * k / seg for k in range(seg))] for p, r in ((a, r0), (b, r1))]
        fs = [self.bm.faces.new((rings[0][k], rings[0][(k + 1) % seg], rings[1][(k + 1) % seg], rings[1][k])) for k in range(seg)]
        if caps: fs += [self.bm.faces.new(list(reversed(rings[0]))), self.bm.faces.new(rings[1])]
        self.paint(fs, hexc)
    def box(self, c, s, hexc, rot=None):
        ret = bmesh.ops.create_cube(self.bm, size=1.0)
        for vv in ret['verts']:
            p = Vector((vv.co.x * s[0], vv.co.y * s[1], vv.co.z * s[2]))
            if rot: p = rot @ p
            vv.co = p + Vector(c)
        self.paint(list({f for vv in ret['verts'] for f in vv.link_faces}), hexc)
    def ico(self, c, r, sub, hexc, jitter=0.0, scale=(1, 1, 1)):
        ret = bmesh.ops.create_icosphere(self.bm, subdivisions=sub, radius=r)
        for vv in ret['verts']:
            n = vv.co.normalized()
            k = 1 + jitter * noise.noise(vv.co * 3.1 + Vector(c) * 7)
            vv.co = Vector((n.x * r * k * scale[0], n.y * r * k * scale[1], n.z * r * k * scale[2])) + Vector(c)
        self.paint(list({f for vv in ret['verts'] for f in vv.link_faces}), hexc)
    def obj(self, name):
        me = bpy.data.meshes.new(name); self.bm.to_mesh(me); self.bm.free()
        for p in me.polygons: p.use_smooth = False
        o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
        return o

# Farola fernandina de forja (3,6 m), eje Y de glTF = arriba (z de Blender)
p = Part()
IRON, GLASS = '#1d1f22', '#ffe2a6'
p.cyl((0, 0, 0), (0, 0, 0.35), 0.16, 0.12, 8, IRON)
p.cyl((0, 0, 0.35), (0, 0, 0.5), 0.09, 0.07, 8, IRON)
p.cyl((0, 0, 0.5), (0, 0, 3.0), 0.055, 0.045, 8, IRON)
for z in (0.9, 2.2): p.cyl((0, 0, z), (0, 0, z + 0.06), 0.075, 0.075, 8, IRON)
p.cyl((0, 0, 3.0), (0, 0, 3.08), 0.12, 0.12, 8, IRON)
p.cyl((0, 0, 3.08), (0, 0, 3.45), 0.11, 0.17, 6, GLASS)           # farol (cristal cálido)
for k in range(6):
    t = 2 * math.pi * k / 6
    p.cyl((0.11 * math.cos(t), 0.11 * math.sin(t), 3.08), (0.17 * math.cos(t), 0.17 * math.sin(t), 3.45), 0.012, 0.012, 4, IRON, caps=False)
p.cyl((0, 0, 3.45), (0, 0, 3.55), 0.2, 0.06, 6, IRON)
p.cyl((0, 0, 3.55), (0, 0, 3.68), 0.025, 0.0, 6, IRON)
lamp = p.obj('lamp')

# Banco de listones de madera con patas de forja (1,8 m)
p = Part()
for k in range(3): p.box((0, -0.18 + k * 0.13, 0.45), (1.8, 0.1, 0.04), '#8a5a33')
for k in range(2): p.box((0, 0.24, 0.6 + k * 0.14), (1.8, 0.03, 0.1), '#8a5a33', Matrix.Rotation(-0.2, 3, 'X'))
for sx in (-0.75, 0.75):
    p.box((sx, 0, 0.22), (0.05, 0.45, 0.44), IRON)
    p.box((sx, 0.22, 0.6), (0.05, 0.05, 0.36), IRON)
bench = p.obj('bench')

# Copa de árbol: racimo de bultos (radio ~1), en blanco: el color lo pone cada instancia
p = Part()
for (c, r) in [((0, 0, 0), 0.72), ((0.42, 0.1, 0.18), 0.55), ((-0.38, 0.2, 0.12), 0.55), ((0.05, -0.42, 0.1), 0.52), ((0.0, 0.35, -0.2), 0.5), ((-0.1, -0.05, 0.48), 0.5), ((0.3, -0.3, -0.25), 0.42)]:
    p.ico(c, r, 1, '#ffffff', 0.25)
crown = p.obj('crown')
# Tronco con dos ramas (altura 1, se escala en la app)
p = Part()
p.cyl((0, 0, 0), (0, 0, 1.0), 0.2, 0.13, 6, '#ffffff')
p.cyl((0, 0, 0.75), (0.28, 0.05, 1.15), 0.07, 0.04, 5, '#ffffff')
p.cyl((0, 0, 0.8), (-0.22, -0.12, 1.12), 0.06, 0.035, 5, '#ffffff')
trunk = p.obj('trunk')
# Ciprés (copa alargada)
p = Part()
p.ico((0, 0, 0), 1.0, 2, '#ffffff', 0.12, (0.32, 0.32, 1.0))
cypress = p.obj('cypress')

for o, x in ((lamp, 0), (bench, 2), (crown, 4), (trunk, 6), (cypress, 8)): o.location = (0, 0, 0)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=True,
                          export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_normals=True)
for o in (lamp, bench, crown, trunk, cypress): print('TRIS', o.name, sum(len(p.vertices) - 2 for p in o.data.polygons))
print('DONE', os.path.getsize(OUT))

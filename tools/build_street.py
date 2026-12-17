# Ropa de calle para el ciclista del Inicio: sudadera con capucha, chaqueta con cremallera y pantalón de chándal.
# Se sacan de la piel del propio ciclista (mismas caras, mismos pesos del esqueleto) e infladas hacia fuera, así se
# mueven con cualquier animación del esqueleto (la del Inicio). Sale un GLB con el esqueleto y tres mallas:
#   street_hoodie  -> materiales street_top (tela) y street_rib (puños, cinturilla y capucha por dentro)
#   street_jacket  -> street_jacket (tela) y street_zip (cremallera y cuello)
#   street_pants   -> street_pants (tela) y street_stripe (franja lateral)
# home3d.js engancha estas mallas a los huesos del ciclista por nombre. kit.js (Tienda) pinta los materiales.
#
# Uso: python build_street.py -- models/ciclista2_carretera.glb models/calle_carretera.glb
import bpy, bmesh, sys
from mathutils import Vector
A = sys.argv[sys.argv.index('--') + 1:]
SRC, DST = A[0], A[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
rig = bpy.data.objects['Human.rig']
body = bpy.data.objects['rider_body']
M = rig.matrix_world
BH = {b.name: M @ b.head_local for b in rig.data.bones}
for o in bpy.data.objects:
    if o.animation_data: o.animation_data_clear()
rig.data.pose_position = 'REST'
bpy.context.view_layer.update()

GN = [g.name for g in body.vertex_groups]
SMOOTH = {'street_hoodie': 14, 'street_jacket': 12, 'street_pants': 8}
def mat(name, rgb):
    m = bpy.data.materials.new(name); m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*rgb, 1)
    m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.9
    return m

def garment(name, keep, offset, mats, assign, extra=None):
    """keep(v_world, w) -> ¿se queda el vértice?; assign(face_center, normal, w) -> índice de material"""
    o = body.copy(); o.data = body.data.copy(); o.name = name; o.data.name = name
    bpy.context.collection.objects.link(o)
    o.data.materials.clear()
    for m in mats: o.data.materials.append(m)
    bm = bmesh.new(); bm.from_mesh(o.data)
    dl = bm.verts.layers.deform.active
    W = o.matrix_world
    wd = lambda v: {GN[k]: x for k, x in v[dl].items()}
    # solo la piel (material 0 del cuerpo)
    skin = {f for f in bm.faces if f.material_index == 0}
    okv = {v for v in bm.verts if keep(W @ v.co, wd(v))}
    dead = [f for f in bm.faces if f not in skin or not all(v in okv for v in f.verts)]
    bmesh.ops.delete(bm, geom=dead, context='FACES_ONLY')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.normal_update()
    for f in bm.faces:
        c = W @ f.calc_center_median(); n = (W.to_3x3() @ f.normal).normalized()
        w = {}
        for v in f.verts:
            for k, x in wd(v).items(): w[k] = w.get(k, 0) + x / len(f.verts)
        f.material_index = assign(c, n, w)
    off = {v: offset(W @ v.co, wd(v)) for v in bm.verts}
    for v in bm.verts: v.co += v.normal * off[v]
    if extra: extra(bm, W, wd)
    # suavizado suave para quitar arrugas de la piel
    # suavizado fuerte: la tela no marca los músculos (los bordes quedan quietos para no abrir huecos)
    inner = [v for v in bm.verts if not v.is_boundary]
    for _ in range(SMOOTH.get(name, 6)):
        bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(o.data); bm.free()
    for p in o.data.polygons: p.use_smooth = True
    return o

def dom(w, names):
    return sum(x for k, x in w.items() if any(k.startswith(n) for n in names))
z_neck = BH['neck_01'].z; z_hip = BH['pelvis'].z
HANDS = ('hand_', 'index', 'middle', 'pinky', 'ring', 'thumb')
FRONT = -1  # en el ciclista, delante es -Y en Blender
def wrist_d(p):
    return min((p - BH['hand_' + s]).length for s in 'lr')

# ---- parte de arriba (sudadera / chaqueta)
def top_keep(p, w):
    if dom(w, HANDS + ('head',)) > 0.35: return False
    if p.z > z_neck - 0.03 and dom(w, ('neck',)) > 0.3: return False
    if p.z < z_hip - 0.07: return False
    if dom(w, ('thigh',)) > 0.45: return False
    if wrist_d(p) < 0.035: return False
    if dom(w, ('calf', 'foot')) > 0.1: return False
    return True
top_off = lambda p, w: 0.026 + 0.022 * min(1, dom(w, ('spine', 'pelvis', 'clavicle')))  # holgada en el tronco
def is_cuff(p, w): return wrist_d(p) < 0.10 or p.z < z_hip - 0.035

def hood(bm, W, wd):
    """capucha caída: rulo grueso detrás del cuello (vértices de la espalda alta empujados atrás y arriba)"""
    pass

hoodie_m = [mat('street_top', (0.29, 0.33, 0.13)), mat('street_rib', (0.2, 0.22, 0.09))]
hoodie = garment('street_hoodie', top_keep, top_off, hoodie_m,
                 lambda c, n, w: 1 if is_cuff(c, w) else 0)
jacket_m = [mat('street_jacket', (0.1, 0.12, 0.14)), mat('street_zip', (0.9, 0.42, 0.07))]
def jacket_assign(c, n, w):
    if abs(c.x) < 0.011 and n.y < -0.5 and c.z < z_neck: return 1           # cremallera delante
    if c.z > z_neck - 0.08 and dom(w, ('spine_03', 'clavicle', 'neck')) > 0.3: return 1  # cuello
    return 0
jacket = garment('street_jacket', top_keep, lambda p, w: top_off(p, w) + 0.003, jacket_m, jacket_assign)

# ---- pantalón de chándal
def pants_keep(p, w):
    if dom(w, ('foot', 'ball')) > 0.2 or p.z < 0.16: return False
    if p.z > z_hip + 0.06: return False
    if dom(w, ('spine_02', 'spine_03', 'clavicle', 'upperarm', 'lowerarm') + HANDS) > 0.2: return False
    return True
def pants_off(p, w):
    a = 0.016 + 0.016 * min(1, dom(w, ('thigh', 'pelvis')))
    if p.z < 0.30: a += 0.008 * (0.30 - p.z) / 0.14   # tobillo con puño
    return a
pants_m = [mat('street_pants', (0.13, 0.14, 0.15)), mat('street_stripe', (0.9, 0.9, 0.88))]
def pants_assign(c, n, w):
    side = 1 if c.x > 0 else -1
    if n.x * side > 0.9 and c.z < z_hip - 0.05 and c.z > 0.2: return 1
    return 0
pants = garment('street_pants', pants_keep, pants_off, pants_m, pants_assign)

# capucha: una malla aparte hecha de la parte alta de la espalda de la sudadera, más gruesa, en la misma malla
def add_hood():
    o = hoodie
    bm = bmesh.new(); bm.from_mesh(o.data)
    W = o.matrix_world
    back = [f for f in bm.faces if (W @ f.calc_center_median()).z > z_neck - 0.15 and abs((W @ f.calc_center_median()).x) < 0.11 and (W.to_3x3() @ f.normal).y > 0.35]
    if not back: bm.free(); return
    r = bmesh.ops.duplicate(bm, geom=back)
    nv = [g for g in r['geom'] if isinstance(g, bmesh.types.BMVert)]
    for v in nv:
        p = W @ v.co
        t = max(0.0, min(1.0, (p.z - (z_neck - 0.13)) / 0.13))
        v.co += Vector((0, 0.035 + 0.03 * t, 0.012 * t))   # rulo hacia atrás
    for g in r['geom']:
        if isinstance(g, bmesh.types.BMFace): g.material_index = 0
    bm.to_mesh(o.data); bm.free()
add_hood()

for o in list(bpy.data.objects):
    if o not in (rig, hoodie, jacket, pants): bpy.data.objects.remove(o, do_unlink=True)
for o in (hoodie, jacket, pants): print('MALLA', o.name, len(o.data.vertices), [m.name for m in o.data.materials])
rig.data.pose_position = 'POSE'
bpy.ops.export_scene.gltf(filepath=DST, export_format='GLB', export_animations=False, export_skins=True, export_apply=False,
                          export_yup=True, export_def_bones=False, export_materials='EXPORT')
print('DONE', DST)

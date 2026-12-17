# Ropa de calle para el ciclista del Inicio: sudadera con capucha, chaqueta con cremallera y pantalón de chándal.
# Se sacan de la piel del propio ciclista (mismas caras, mismos pesos del esqueleto) e infladas hacia fuera, así se
# mueven con cualquier animación del esqueleto (la del Inicio). Sale un GLB con el esqueleto y tres mallas:
#   street_hoodie  -> materiales street_top (tela) y street_rib (puños)
#   street_jacket  -> street_jacket (tela) y street_zip (cremallera y cuello)
#   street_pants   -> street_pants (tela) y street_stripe (franja lateral)
# home3d.js engancha estas mallas a los huesos del ciclista por nombre. kit.js (Tienda) pinta los materiales.
#
# Uso: python build_street.py -- models/ciclista2_carretera.glb models/calle_carretera.glb
import bpy, bmesh, sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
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
_bm = bmesh.new(); _bm.from_mesh(body.data); _bm.transform(body.matrix_world)
bmesh.ops.delete(_bm, geom=[f for f in _bm.faces if body.data.materials[f.material_index].name != 'rider_skin'], context='FACES')  # solo la piel
BODY_RAW = BVHTree.FromBMesh(_bm)
for _ in range(8):  # cuerpo suavizado: la tela pasa por encima de pezones y músculos sin marcarlos
    bmesh.ops.smooth_vert(_bm, verts=_bm.verts[:], factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
BODY_BVH = BVHTree.FromBMesh(_bm); _bm.free()
SMOOTH = {'street_hoodie': 14, 'street_jacket': 12, 'street_pants': 5}
def mat(name, rgb):
    m = bpy.data.materials.new(name); m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*rgb, 1)
    m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.9
    return m

def garment(name, keep, offset, mats, assign, extra=None, min_off=lambda p: 0.012):
    """keep(v_world, w) -> ¿se queda el vértice?; assign(face_center, normal, w) -> índice de material"""
    # solo la piel: se mira en el cuerpo original (al vaciar los materiales de la copia se pierde material_index)
    names = [m.name for m in body.data.materials]
    skin_idx = {p.index for p in body.data.polygons if names[p.material_index] == 'rider_skin'}
    o = body.copy(); o.data = body.data.copy(); o.name = name; o.data.name = name
    bpy.context.collection.objects.link(o)
    o.data.materials.clear()
    for m in mats: o.data.materials.append(m)
    bm = bmesh.new(); bm.from_mesh(o.data)
    dl = bm.verts.layers.deform.active
    W = o.matrix_world
    wd = lambda v: {GN[k]: x for k, x in v[dl].items()}
    bm.faces.ensure_lookup_table()
    skin = {bm.faces[i] for i in skin_idx}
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
    if name != 'street_pants':  # bajo recto: los vértices del borde de abajo, a la misma altura
        Wi = W.inverted()
        for v in bm.verts:
            p = W @ v.co
            if v.is_boundary and p.z < z_hip + 0.03 and abs(p.x) < 0.26: v.co = Wi @ Vector((p.x, p.y, z_hip - 0.075))
    # suavizado suave para quitar arrugas de la piel
    # suavizado fuerte: la tela no marca los músculos (los bordes quedan quietos para no abrir huecos)
    inner = [v for v in bm.verts if not v.is_boundary]
    for _ in range(SMOOTH.get(name, 6)):
        bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    # el suavizado encoge la tela: nada de la piel (ni las letras del maillot) puede asomar por encima
    for it in range(3):
        for v in bm.verts:
            p = W @ v.co
            for bvh, m in ((BODY_BVH, min_off(p)), (BODY_RAW, 0.01)):  # suavizado con holgura, y nunca dentro de la piel real
                loc, nrm, _, _ = bvh.find_nearest(p)
                if loc is not None and ((p - loc).dot(nrm) < m): p = loc + nrm * m
            v.co = W.inverted() @ p
        if it < 2: bmesh.ops.smooth_vert(bm, verts=inner, factor=0.3, use_axis_x=True, use_axis_y=True, use_axis_z=True)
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
    if p.z > z_neck + 0.01 and dom(w, ('neck',)) > 0.3: return False  # cuello alto: tapa el del maillot
    if p.z < z_hip - 0.07: return False
    if wrist_d(p) < 0.035: return False
    if dom(w, ('calf', 'foot')) > 0.1: return False
    return True
top_off = lambda p, w: 0.026 + 0.022 * min(1, dom(w, ('spine', 'pelvis', 'clavicle')))  # holgada en el tronco
def is_cuff(p, w): return wrist_d(p) < 0.09


hoodie_m = [mat('street_top', (0.29, 0.33, 0.13)), mat('street_rib', (0.2, 0.22, 0.09))]
def top_min(p):  # en la cadera, por encima del pantalón; en el pecho, holgada (que no marque nada)
    if p.z < z_hip + 0.10: return 0.047
    if p.z < z_neck - 0.06 and abs(p.x) < 0.2: return 0.036
    return 0.02
hoodie = garment('street_hoodie', top_keep, top_off, hoodie_m,
                 lambda c, n, w: 1 if is_cuff(c, w) else 0, min_off=top_min)
jacket_m = [mat('street_jacket', (0.1, 0.12, 0.14)), mat('street_zip', (0.9, 0.42, 0.07))]
def jacket_assign(c, n, w): return 0  # la cremallera es una cinta aparte (ribbon)
jacket = garment('street_jacket', top_keep, lambda p, w: top_off(p, w) + 0.003, jacket_m, jacket_assign, min_off=lambda p: top_min(p) + 0.003)

# ---- pantalón de chándal
def pants_keep(p, w):
    if dom(w, ('foot', 'ball')) > 0.2 or p.z < 0.16: return False
    if p.z > z_hip + 0.02: return False  # la cintura queda bajo la sudadera
    if dom(w, ('spine_02', 'spine_03', 'clavicle', 'upperarm', 'lowerarm') + HANDS) > 0.2: return False
    return True
def pants_off(p, w):
    a = 0.021 + 0.014 * min(1, dom(w, ('thigh', 'pelvis')))
    if p.z < 0.30: a += 0.008 * (0.30 - p.z) / 0.14   # tobillo con puño
    return a
pants_m = [mat('street_pants', (0.13, 0.14, 0.15)), mat('street_stripe', (0.9, 0.9, 0.88))]
def pants_assign(c, n, w): return 0  # las franjas son cintas aparte (ribbon)
pants = garment('street_pants', pants_keep, pants_off, pants_m, pants_assign)



def ribbon(o, rays, width, side_dir, mat_index=1, lift=0.0025):
    """Cinta limpia (cremallera, franja) pegada a la prenda: rays = [(origen, dirección)] en orden; side_dir(p) = hacia
    dónde se abre la cinta. Cada vértice copia los pesos del vértice de la prenda más cercano."""
    W = o.matrix_world; Wi = W.inverted()
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    dl = bm.verts.layers.deform.active
    bvh = BVHTree.FromBMesh(bm)
    orig = list(bm.verts)
    kd = KDTree(len(orig))
    for k, v in enumerate(orig): kd.insert(v.co, k)
    kd.balance()
    rows = []
    for org, d in rays:
        hit = bvh.ray_cast(Wi @ org, (Wi.to_3x3() @ d).normalized(), 2.0)
        if hit[0] is None: rows.append(None); continue
        p, n = hit[0], hit[1].normalized()
        sd = (Wi.to_3x3() @ side_dir(W @ p)).normalized()
        sd = (sd - n * sd.dot(n)).normalized()
        a = p + n * lift + sd * width / 2; b = p + n * lift - sd * width / 2
        src = orig[kd.find(p)[1]]
        row = []
        for q in (a, b):
            v = bm.verts.new(q)
            v[dl].clear()
            for k, x in src[dl].items(): v[dl][k] = x
            row.append(v)
        rows.append(row)
    for r0, r1 in zip(rows, rows[1:]):
        if r0 and r1:
            f = bm.faces.new((r0[0], r1[0], r1[1], r0[1]))
            f.material_index = mat_index; f.smooth = True
    bm.normal_update()
    bm.to_mesh(o.data); bm.free()


# cremallera delante, del bajo al cuello
ribbon(jacket, [(Vector((0, -1.0, z / 100)), Vector((0, 1, 0))) for z in range(int((z_hip - 0.07) * 100) + 1, int((z_neck - 0.02) * 100))], 0.014, lambda p: Vector((1, 0, 0)))
# franjas laterales del pantalón: por fuera de cada pierna, siguiendo el eje de la pierna
def leg_center(s, z):
    a, b, c = BH['thigh_' + s], BH['calf_' + s], BH['foot_' + s]
    if z >= b.z: t = (z - b.z) / (a.z - b.z); return b.lerp(a, t)
    t = (z - c.z) / (b.z - c.z); return c.lerp(b, max(0, t))
for s_, sx in (('l', 1), ('r', -1)):
    rays = []
    for z in range(20, int((z_hip - 0.07) * 100)):
        cpt = leg_center(s_, z / 100)
        rays.append((Vector((cpt.x + sx * 0.6, cpt.y, z / 100)), Vector((-sx, 0, 0))))
    ribbon(pants, rays, 0.026, lambda p: Vector((0, 1, 0)))

for o in list(bpy.data.objects):
    if o not in (rig, hoodie, jacket, pants): bpy.data.objects.remove(o, do_unlink=True)
for o in (hoodie, jacket, pants): print('MALLA', o.name, len(o.data.vertices), [m.name for m in o.data.materials])
rig.data.pose_position = 'POSE'
bpy.ops.export_scene.gltf(filepath=DST, export_format='GLB', export_animations=False, export_skins=True, export_apply=False,
                          export_yup=True, export_def_bones=False, export_materials='EXPORT')
print('DONE', DST)

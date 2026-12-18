# Ropa de calle para el ciclista del Inicio: sudadera con capucha, chaqueta con cremallera y pantalón de chándal.
# Se sacan de la piel del propio ciclista (mismas caras, mismos pesos del esqueleto) e infladas hacia fuera, así se
# mueven con cualquier animación del esqueleto (la del Inicio). Sale un GLB con el esqueleto y tres mallas:
#   street_hoodie  -> materiales street_top (tela) y street_rib (puños)
#   street_jacket  -> street_jacket (tela) y street_zip (cremallera y cuello)
#   street_pants   -> street_pants (tela) y street_stripe (franja lateral)
# home3d.js engancha estas mallas a los huesos del ciclista por nombre. kit.js (Tienda) pinta los materiales.
#
# Uso: python build_street.py -- models/ciclista2_carretera.glb models/calle_carretera.glb
import bpy, bmesh, sys, os
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
A = sys.argv[sys.argv.index('--') + 1:]
SRC, DST = A[0], A[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
rig = bpy.data.objects['Human.rig']
body = bpy.data.objects['rider_body']
WOMAN = 'mujer' in os.path.basename(SRC)  # ciclista2_*_mujer.glb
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
_sh = bpy.data.objects['Human.shoes06']; _sb = bmesh.new(); _sb.from_mesh(_sh.data); _sb.transform(_sh.matrix_world)
SHOE_BVH = BVHTree.FromBMesh(_sb); _sb.free()   # el puño del pantalón queda por fuera de la zapatilla
for _ in range(8):  # cuerpo suavizado: la tela pasa por encima de pezones y músculos sin marcarlos
    bmesh.ops.smooth_vert(_bm, verts=_bm.verts[:], factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
BODY_BVH = BVHTree.FromBMesh(_bm)
for _ in range(40):  # aún más suave para el pecho de la mujer (si no, la tela marca el pezón)
    bmesh.ops.smooth_vert(_bm, verts=_bm.verts[:], factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
BODY_SOFT = BVHTree.FromBMesh(_bm); _bm.free()
SMOOTH = {'street_hoodie': 6, 'street_jacket': 6, 'street_pants': 4}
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
    # el GLB trae los vértices partidos en las costuras de la textura: se unen, si no la tela se abre en rendijas
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    if WOMAN:  # agujeritos de la piel (pezón): se tapan, si no sus bordes no se suavizan y la tela marca un pico
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=12)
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
            if v.is_boundary and p.z < z_hip + 0.03 and abs(p.x) < 0.26: v.co = Wi @ Vector((p.x, p.y, Z_HEM))
    # suavizado suave para quitar arrugas de la piel
    # suavizado fuerte: la tela no marca los músculos (los bordes quedan quietos para no abrir huecos)
    inner = [v for v in bm.verts if not v.is_boundary]
    for _ in range(SMOOTH.get(name, 6)):
        bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    if name != 'street_pants':
        # parte alta de la espalda: la piel trae un relieve en «^» (entre los omóplatos) que la tela copiaba. Se alisa fuerte.
        def in_up_back(p): return p.y > 0.05 and abs(p.x) < 0.17 and z_neck - 0.30 < p.z < z_neck - 0.03
        # cuerpo de mujer: la tela tampoco marca el pecho (pezón) ni la raja de los glúteos
        def in_soft(p):
            if not WOMAN: return False
            chest = p.y < YC - 0.02 and abs(p.x) < 0.19 and z_neck - 0.34 < p.z < z_neck - 0.03
            seat = p.y > YC + 0.02 and abs(p.x) < 0.17 and Z_HEM - 0.01 < p.z < z_hip + 0.12
            return chest or seat
        ub = [v for v in inner if in_up_back(W @ v.co) or in_soft(W @ v.co)]
        for _ in range(40):
            bmesh.ops.smooth_vert(bm, verts=ub, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    # el suavizado encoge la tela: nada de la piel (ni las letras del maillot) puede asomar por encima
    for it in range(3):
        for v in bm.verts:
            p = W @ v.co
            # en la espalda la piel tiene un relieve donde iban las letras TENAX: si se empuja contra ella, la tela hace un
            # pliegue en «^». Allí solo cuenta el cuerpo suavizado (el de debajo no se dibuja de calle: no puede asomar)
            back_logo = name != 'street_pants' and (p.y > 0.05 and z_hip + 0.1 < p.z < z_neck and abs(p.x) < 0.2 or in_soft(p))
            for bvh, m in ((BODY_SOFT if back_logo and WOMAN and p.y < YC else BODY_BVH, min_off(p)),) + (() if back_logo else ((BODY_RAW, 0.006),)) + (((SHOE_BVH, 0.012),) if name == 'street_pants' and p.z < LZ(0.3) else ()):  # suavizado con holgura, y nunca dentro de la piel real
                loc, nrm, _, _ = bvh.find_nearest(p)
                if loc is not None and ((p - loc).dot(nrm) < m): p = loc + nrm * m
            v.co = W.inverted() @ p
        if it < 2: bmesh.ops.smooth_vert(bm, verts=inner, factor=0.3, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    if WOMAN and name != 'street_pants':
        # pecho: un último alisado sin volver a empujar contra la piel (de calle el cuerpo de debajo no se dibuja), así
        # la tela no marca el pezón
        cz = [v for v in inner if in_soft(W @ v.co) and (W @ v.co).y < YC]
        for _ in range(20):
            bmesh.ops.smooth_vert(bm, verts=cz, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        # y la tela del pecho, a la distancia justa del cuerpo muy suavizado (que no tiene pezón)
        Wi = W.inverted()
        for v in cz:
            q = W @ v.co
            loc, nrm, _, _ = BODY_SOFT.find_nearest(q)
            if loc is not None: v.co = Wi @ (loc + nrm * (min_off(q) + 0.002))
        for _ in range(10):
            bmesh.ops.smooth_vert(bm, verts=cz, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    if name == 'street_pants':  # bajo del puño recto a 0,14 m: la zapatilla (cortada a 0,15) queda por dentro del puño
        Wi = W.inverted()
        for v in bm.verts:
            p = W @ v.co
            if p.z < LZ(0.13): v.co = Wi @ Vector((p.x, p.y, LZ(0.13)))
    if WOMAN and name != 'street_pants':
        # la tela cae recta desde lo más saliente de los glúteos (y tapa la raja): sin esto, el bajo se metía por debajo
        # de ellos, se doblaba sobre sí mismo al ponerlo recto y salían huecos
        Wi = W.inverted()
        seat = [(v, W @ v.co) for v in bm.verts]
        seat = [(v, p) for v, p in seat if p.y > YC + 0.02 and abs(p.x) < 0.2 and Z_HEM - 0.01 < p.z < z_hip + 0.04]
        for v, p in seat:
            prof = max(q.y for _, q in seat if abs(q.x - p.x) < 0.03 and q.z >= p.z - 0.002)
            if prof > p.y: v.co = Wi @ Vector((p.x, prof, p.z))
        # delante igual: desde lo más saliente del vientre hacia abajo, recta
        front = [(v, W @ v.co) for v in bm.verts]
        front = [(v, p) for v, p in front if p.y < YC - 0.02 and abs(p.x) < 0.2 and Z_HEM - 0.01 < p.z < z_hip + 0.04]
        for v, p in front:
            prof = min(q.y for _, q in front if abs(q.x - p.x) < 0.03 and q.z >= p.z - 0.002)
            if prof < p.y: v.co = Wi @ Vector((p.x, prof, p.z))
    if name != 'street_pants':  # nada por debajo del bajo (si no, salen picos al doblarse la tela)
        Wi = W.inverted()
        for v in bm.verts:
            p = W @ v.co
            if p.z < Z_HEM: v.co = Wi @ Vector((p.x, p.y, Z_HEM))
        # canalé del bajo con el borde recto (si se asigna por caras sale a dientes)
        Wi3 = W.inverted()
        zc = Z_HEM + 0.055
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=Wi3 @ Vector((0, 0, zc)),
                               plane_no=(Wi3.to_3x3() @ Vector((0, 0, 1))).normalized())
        for f in bm.faces:
            c = W @ f.calc_center_median()
            if f.material_index in (0, 1) and wrist_d(c) > 0.12: f.material_index = 1 if c.z < zc else 0
    if name != 'street_pants':
        # espalda entre los omóplatos: pesos suavizados. Con los de la piel, al echar los hombros atrás la tela se
        # pliega sobre sí misma y sale un hueco oscuro en forma de «^»
        zone = [v for v in bm.verts if (W @ v.co).y > 0.10 and z_hip + 0.08 < (W @ v.co).z < z_neck + 0.02 and abs((W @ v.co).x) < 0.2]
        if WOMAN:
            # mujer: pecho, glúteos y bajo con pesos suavizados; el bajo sigue a la cadera y no a los muslos (si no, al
            # doblar las piernas se arruga y se abre)
            band = lambda p: Z_HEM - 0.01 < p.z < z_hip + 0.06 and abs(p.x) < 0.26
            zone = list({*zone, *[v for v in bm.verts if in_soft(W @ v.co) or band(W @ v.co)]})
            for v in bm.verts:
                if not band(W @ v.co): continue
                tk = [k for k in v[dl].keys() if GN[k].startswith('thigh')]
                th = sum(v[dl][k] for k in tk)
                if not th: continue
                for k in tk: v[dl][k] *= 0.0
                pk = GN.index('pelvis')
                v[dl][pk] = v[dl].get(pk, 0) + th
        for _ in range(12):
            new = {}
            for v in zone:
                acc = {}
                nb = [e.other_vert(v) for e in v.link_edges] + [v, v]
                for u in nb:
                    for k, x in u[dl].items(): acc[k] = acc.get(k, 0) + x / len(nb)
                new[v] = acc
            for v, acc in new.items():
                tot = sum(acc.values()) or 1
                v[dl].clear()
                for k, x in acc.items():
                    if x / tot > 0.01: v[dl][k] = x / tot
    bm.to_mesh(o.data); bm.free()
    for p in o.data.polygons: p.use_smooth = True
    return o

def ramp(x, a, b): return max(0.0, min(1.0, (x - a) / (b - a)))
def dom(w, names):
    return sum(x for k, x in w.items() if any(k.startswith(n) for n in names))
z_neck = BH['neck_01'].z; z_hip = BH['pelvis'].z
YC = BH['pelvis'].y  # centro del cuerpo de delante a atrás (detrás es +y)
# Las alturas de la pierna (puño, rodilla, zapatilla) se midieron en el ciclista hombre (suela a 0,047 m, cadera a
# 1,044 m). LZ las lleva a este cuerpo: con piernas más cortas (mujer) la zapatilla queda más alta en reposo.
_shoe = bpy.data.objects['Human.shoes06']
FOOT0 = min((_shoe.matrix_world @ v.co).z for v in _shoe.data.vertices)
# bajo de la sudadera/chaqueta: 7,5 cm bajo la cadera en el hombre; en un cuerpo con la entrepierna más alta (mujer) se
# sube para que no quede a ras de la entrepierna (parecía un pantalón corto)
_bp = [body.matrix_world @ v.co for v in body.data.vertices]
CROTCH = min(p.z for p in _bp if abs(p.x) < 0.015 and 0.5 < p.z < 1.2)
Z_HEM = z_hip - 0.075 + 2 * max(0.0, CROTCH - z_hip + 0.113)  # hombre (entrepierna 11,3 cm bajo la cadera): igual que antes
print('YC', round(YC, 3), 'CROTCH', round(CROTCH, 3), 'HIP', round(z_hip, 3), 'Z_HEM', round(Z_HEM, 3))
def LZ(z): return FOOT0 + (z - 0.047) * (z_hip - FOOT0) / (1.044 - 0.047)
print('FOOT0', round(FOOT0, 3), 'LZ(0.13)', round(LZ(0.13), 3))
HANDS = ('hand_', 'index', 'middle', 'pinky', 'ring', 'thumb')
FRONT = -1  # en el ciclista, delante es -Y en Blender
def wrist_d(p):
    return min((p - BH['hand_' + s]).length for s in 'lr')

# ---- parte de arriba (sudadera / chaqueta): corte holgado, canalé en puños y bajo
z_hem = Z_HEM            # bajo de la sudadera/chaqueta
def top_keep(p, w):
    if dom(w, HANDS + ('head',)) > 0.35: return False
    if p.z > z_neck + 0.01 and dom(w, ('neck',)) > 0.3: return False  # cuello alto: tapa el del maillot
    if p.z < z_hip - 0.07: return False
    if wrist_d(p) < 0.03: return False
    if dom(w, ('calf', 'foot')) > 0.1: return False
    return True
def is_cuff(p, w): return wrist_d(p) < 0.085          # puño de canalé (unos 5 cm)
def is_hem(p): return p.z < z_hem + 0.055            # bajo de canalé
def top_off(p, w):
    # misma silueta que el ciclista: 1-1,5 cm de holgura como mucho (pedido del CEO)
    if is_cuff(p, w): return 0.007                     # el puño ciñe la muñeca
    t = min(1, dom(w, ('spine', 'pelvis', 'clavicle')))
    a = 0.010 + 0.005 * t
    if wrist_d(p) < 0.15: a += 0.003                   # la manga «cae» sobre el puño
    return a
def top_min(p):  # holgura mínima, siempre en rampa (un escalón deja un pliegue oscuro al moverse)
    hip = 1 - ramp(p.z, z_hip + 0.06, z_hip + 0.14)                 # cadera: por encima del pantalón
    torso = ramp(z_neck - p.z, 0.02, 0.10) * (1 - ramp(abs(p.x), 0.16, 0.24))
    m = 0.011 + torso * (0.003 + 0.006 * ramp(p.y, 0.10, 0.24))     # espalda: los omóplatos se mueven
    return m * (1 - hip) + 0.024 * hip
def top_assign(c, n, w): return 1 if (is_cuff(c, w) or is_hem(c)) else 0

hoodie_m = [mat('street_top', (0.6, 0.6, 0.6)), mat('street_rib', (0.5, 0.5, 0.5)), mat('street_cord', (0.95, 0.95, 0.95))]
hoodie = garment('street_hoodie', top_keep, top_off, hoodie_m, top_assign, min_off=top_min)
jacket_m = [mat('street_jacket', (0.06, 0.09, 0.2)), mat('street_jrib', (0.05, 0.07, 0.16)), mat('street_zip', (0.75, 0.76, 0.78)),
            mat('street_jstripe', (0.95, 0.95, 0.95)), mat('street_jstripe2', (0.95, 0.95, 0.95))]
jacket = garment('street_jacket', top_keep, lambda p, w: top_off(p, w) + 0.002, jacket_m, top_assign,
                 min_off=lambda p: top_min(p) + 0.002)

# ---- pantalón jogger: pierna suelta, puño en el tobillo, cintura de canalé
def pants_keep(p, w):
    if dom(w, ('ball',)) > 0.2 or p.z < LZ(0.115): return False  # baja hasta la zapatilla: no asoma el calcetín
    if p.z > (Z_HEM + 0.04 if WOMAN else z_hip + 0.02): return False  # la cintura queda bajo la sudadera (mujer: justo por encima del bajo, que si no asoma al doblar las piernas)
    if dom(w, ('spine_02', 'spine_03', 'clavicle', 'upperarm', 'lowerarm') + HANDS) > 0.2: return False
    return True
def pants_off(p, w):
    if p.z < LZ(0.225): return 0.014                       # puño del tobillo (tapa el calcetín al doblar)
    a = 0.010 + 0.004 * min(1, dom(w, ('thigh', 'pelvis')))
    if p.z < LZ(0.34): a += 0.004 * (LZ(0.34) - p.z) / 0.115   # la pernera cae sobre el puño
    w_ = max(0, min(1, (p.z - (z_hip - 0.13)) / 0.07))  # cintura: se ciñe (queda bajo la sudadera)
    return a * (1 - w_) + 0.012 * w_
def pants_assign(c, n, w): return 1 if (c.z < LZ(0.225) or c.z > z_hip - 0.03) else 0
pants_m = [mat('street_pants', (0.06, 0.09, 0.2)), mat('street_prib', (0.05, 0.07, 0.16)),
           mat('street_stripe', (0.95, 0.95, 0.95)), mat('street_stripe2', (0.95, 0.95, 0.95))]
pants = garment('street_pants', pants_keep, pants_off, pants_m, pants_assign, min_off=lambda p: 0.013 if p.z < LZ(0.30) else 0.02 if LZ(0.45) < p.z < LZ(0.68) else 0.014 if p.z > z_hip - 0.16 else 0.011)  # rodilla: al doblarla no asoma


def ribbon(o, rays, width, side_dir, mat_index=1, lift=0.0025):
    """Cinta limpia (cremallera, franja, cordón) pegada a la prenda: rays = [(origen, dirección)] en orden;
    side_dir(p) = hacia dónde se abre la cinta. Cada vértice copia los pesos del vértice de la prenda más cercano."""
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
        if n.dot(Wi.to_3x3() @ d) > 0: n = -n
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


def panel(o, xs, zs, inside, lift=0.006, mat_index=0):
    """Pieza cosida encima (bolsillo canguro): rejilla que sigue la prenda por delante, un poco por fuera."""
    W = o.matrix_world; Wi = W.inverted()
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    dl = bm.verts.layers.deform.active
    bvh = BVHTree.FromBMesh(bm); orig = list(bm.verts)
    kd = KDTree(len(orig))
    for k, v in enumerate(orig): kd.insert(W @ v.co, k)
    kd.balance()
    V = {}
    for i, x in enumerate(xs):
        for j, z in enumerate(zs):
            if not inside(x, z): continue
            h = bvh.ray_cast(Wi @ Vector((x, -1.0, z)), (Wi.to_3x3() @ Vector((0, 1, 0))).normalized(), 2.0)
            if h[0] is None: continue
            p = W @ h[0]
            src = orig[kd.find(p)[1]]
            v = bm.verts.new(Wi @ (p + Vector((0, -lift, 0)))); v[dl].clear()
            for k, x_ in src[dl].items(): v[dl][k] = x_
            V[i, j] = v
    for i in range(len(xs) - 1):
        for j in range(len(zs) - 1):
            q = [V.get(k) for k in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
            if all(q):
                f = bm.faces.new(q); f.material_index = mat_index; f.smooth = True
    bm.normal_update()
    bm.to_mesh(o.data); bm.free()


def neck_loop(bm, W):
    """Vértices del borde del escote, ordenados alrededor del cuello."""
    C = BH['neck_01']
    vs = [v for v in bm.verts if v.is_boundary and (W @ v.co).z > z_neck - 0.12
          and ((W @ v.co) - C).xy.length < 0.15 and wrist_d(W @ v.co) > 0.2]
    import math
    vs.sort(key=lambda v: math.atan2((W @ v.co).x - C.x, (W @ v.co).y - C.y))
    return vs, C


def collar(o, rings, mat_of_ring=lambda k: 0, push=0.0):
    """Cuello / capucha que sale del escote: rings = [f(p, r, b) -> punto], r = hacia fuera del cuello (horizontal),
    b = 0 delante .. 1 detrás. El primer anillo es el propio borde del escote, así queda cosido a la prenda."""
    W = o.matrix_world; Wi = W.inverted()
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    dl = bm.verts.layers.deform.active
    orig = list(bm.verts)
    kd = KDTree(len(orig))
    for k, v in enumerate(orig): kd.insert(W @ v.co, k)
    kd.balance()
    loop, C = neck_loop(bm, W)
    gbvh = BVHTree.FromBMesh(bm)   # la prenda tal cual: la capucha no se puede meter dentro
    grid = []
    P = [W @ v.co for v in loop]; N = len(P)
    S = [sum((P[(i + d) % N] for d in range(-4, 5)), Vector()) / 9 for i in range(N)]  # escote suavizado (sin muescas)
    for i, v in enumerate(loop):
        p = S[i]
        r = Vector((p.x - C.x, p.y - C.y, 0)).normalized()
        b = (1 + r.y) / 2
        col = [v]
        for f in rings:
            q = f(p, r, b)
            if push and len(col) >= 3:
                loc, nrm, _, _ = gbvh.find_nearest(Wi @ q)
                if loc is not None:
                    lw, nw = W @ loc, (W.to_3x3() @ nrm).normalized()
                    if nw.dot(Vector((p.x - C.x, p.y - C.y, 0.3))) < 0: nw = -nw
                    if (q - lw).dot(nw) < push: q = lw + nw * push
            nv = bm.verts.new(Wi @ q); nv[dl].clear()
            for k, x in v[dl].items(): nv[dl][k] = x    # se mueve como el escote (cuello y tronco)
            col.append(nv)
        grid.append(col)
    n = len(grid)
    for i in range(n):
        a, c = grid[i], grid[(i + 1) % n]
        for k in range(len(a) - 1):
            try:
                f = bm.faces.new((a[k], c[k], c[k + 1], a[k + 1])); f.material_index = mat_of_ring(k); f.smooth = True
            except ValueError: pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.normal_update()
    bm.to_mesh(o.data); bm.free()
    return C


UP = Vector((0, 0, 1)); BACK = Vector((0, 1, 0))
# capucha caída sobre la espalda: delante es solo un cuello vuelto; detrás sube y cae sobre los hombros/espalda
collar(hoodie, [
    lambda p, r, b: p + r * 0.010 + UP * (0.018 + 0.02 * b),
    lambda p, r, b: p + r * (0.024 + 0.02 * b) + UP * (0.026 + 0.035 * b),
    lambda p, r, b: p + r * (0.038 + 0.04 * b) + UP * (0.014 + 0.03 * b),
    lambda p, r, b: p + r * (0.044 + 0.05 * b) + UP * (-0.03 * b),
    lambda p, r, b: p + r * (0.04 + 0.045 * b ** 1.5) + UP * (-0.10 * b ** 2),
    lambda p, r, b: p + r * (0.034 + 0.03 * b ** 1.5) + UP * (-0.17 * b ** 2),
], push=0.016)
# cordones de la capucha: dos cintas finas que cuelgan delante
for sx in (-1, 1):
    ribbon(hoodie, [(Vector((sx * (0.038 + 0.004 * t / 18), -1.0, z_neck - 0.035 - t * 0.01)), Vector((0, 1, 0))) for t in range(18)],
           0.007, lambda p: Vector((1, 0, 0)), mat_index=2, lift=0.006)
# bolsillo canguro: trapecio en la tripa, encima del canalé del bajo
panel(hoodie, [i / 100 for i in range(-14, 15)], [z_hem + 0.065 + j / 100 for j in range(0, 17)],
      lambda x, z: abs(x) < 0.135 - 0.25 * max(0, z - (z_hem + 0.13)))

# chaqueta: cuello alto (subido, con la cremallera hasta arriba)
collar(jacket, [
    lambda p, r, b: p + r * 0.006 + UP * 0.03,
    lambda p, r, b: p + r * 0.010 + UP * 0.058,
    lambda p, r, b: p + r * 0.004 + UP * 0.062,
])
# cremallera delante, del bajo a lo alto del cuello
ribbon(jacket, [(Vector((0, -1.0, z / 200)), Vector((0, 1, 0))) for z in range(int((z_hem + 0.005) * 200) + 1, int((z_neck + 0.06) * 200))],
       0.012, lambda p: Vector((1, 0, 0)), mat_index=2, lift=0.003)
# bolsillos: vivo de canalé inclinado a cada lado
for sx in (-1, 1):
    ribbon(jacket, [(Vector((sx * (0.10 + 0.035 * t / 14), -1.0, z_hem + 0.07 + 0.012 * t)), Vector((0, 1, 0))) for t in range(15)],
           0.009, lambda p: Vector((1, 0, 0)), mat_index=1, lift=0.003)

# dos franjas por la manga (de hombro a puño) y por el lateral de la pierna (de la cintura al puño)
def arm_pts(s):
    a, b, c = BH['upperarm_' + s], BH['lowerarm_' + s], BH['hand_' + s]
    pts = []
    for k in range(26): pts.append(a.lerp(b, k / 25))
    for k in range(1, 26): pts.append(b.lerp(c, k / 25))
    return [p for p in pts if wrist_d(p) > 0.085]
def stripes_arm(o, s, mats, gap=0.0105, width=0.0085):
    pts = arm_pts(s)
    for m_i, off in zip(mats, (-gap, gap)):
        rays = []
        for i, p in enumerate(pts):
            ax = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            out = UP - ax * UP.dot(ax)                 # por arriba/fuera de la manga
            out.normalize()
            side = ax.cross(out).normalized()
            org = p + out * 0.4 + side * off
            rays.append((org, -out))
        def side_at(q, pts=pts):
            i = min(range(len(pts)), key=lambda k: (pts[k] - q).length)
            ax = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            out = (UP - ax * UP.dot(ax)).normalized()
            return ax.cross(out)
        ribbon(o, rays, width, side_at, mat_index=m_i, lift=0.0025)
for s_ in 'lr':
    stripes_arm(jacket, s_, (3, 4))

def leg_center(s, z):
    a, b, c = BH['thigh_' + s], BH['calf_' + s], BH['foot_' + s]
    if z >= b.z: t = (z - b.z) / (a.z - b.z); return b.lerp(a, t)
    t = (z - c.z) / (b.z - c.z); return c.lerp(b, max(0, t))
for s_, sx in (('l', 1), ('r', -1)):
    for m_i, off in ((2, -0.0105), (3, 0.0105)):
        rays = []
        for z in range(int(LZ(0.26) * 100), int((z_hip - 0.09) * 100)):
            cpt = leg_center(s_, z / 100)
            rays.append((Vector((cpt.x + sx * 0.6, cpt.y + off, z / 100)), Vector((-sx, 0, 0))))
        ribbon(pants, rays, 0.0085, lambda p: Vector((0, 1, 0)), mat_index=m_i)

# ---- zapatillas blancas de calle: la forma de la zapatilla del ciclista, un poco más gruesa y con suela de goma
shoe_src = bpy.data.objects['Human.shoes06']
shoes = shoe_src.copy(); shoes.data = shoe_src.data.copy(); shoes.name = shoes.data.name = 'street_shoes'
bpy.context.collection.objects.link(shoes)
shoes.data.materials.clear()
for m in (mat('street_shoes', (0.95, 0.95, 0.94)), mat('street_sole', (0.88, 0.88, 0.86))): shoes.data.materials.append(m)
bm = bmesh.new(); bm.from_mesh(shoes.data); bm.normal_update()
Ws = shoes.matrix_world; Wsi = Ws.inverted()
# zapatilla baja: el cuello queda por debajo del puño del pantalón (que baja hasta 0,115 m), así nunca lo atraviesa
bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=Wsi @ Vector((0, 0, LZ(0.12))),
                       plane_no=(Wsi.to_3x3() @ Vector((0, 0, 1))).normalized(), clear_outer=True)  # corte limpio, no a dientes
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
bm.normal_update()
zmin = min((Ws @ v.co).z for v in bm.verts)
for v in bm.verts:
    p = Ws @ v.co
    d = 0.004 + (0.004 if p.z < zmin + 0.025 else 0)    # suela más ancha
    v.co += v.normal * d
for f in bm.faces:
    f.material_index = 1 if (Ws @ f.calc_center_median()).z < zmin + 0.028 else 0
    f.smooth = True
bm.to_mesh(shoes.data); bm.free()

for o in list(bpy.data.objects):
    if o not in (rig, hoodie, jacket, pants, shoes): bpy.data.objects.remove(o, do_unlink=True)
for o in (hoodie, jacket, pants, shoes): print('MALLA', o.name, len(o.data.vertices), [m.name for m in o.data.materials])
rig.data.pose_position = 'POSE'
if WOMAN:  # las normales venían copiadas de la piel (con su pezón): se quitan y se calculan de la tela ya alisada
    for o in bpy.data.objects:
        if o.type == 'MESH' and o.name.startswith('street_') and 'custom_normal' in o.data.attributes:
            o.data.attributes.remove(o.data.attributes['custom_normal'])
        if o.type == 'MESH' and o.name.startswith('street_'):
            for a in ('sharp_edge', 'sharp_face'):
                if a in o.data.attributes: o.data.attributes.remove(o.data.attributes[a])
bpy.ops.export_scene.gltf(filepath=DST, export_format='GLB', export_animations=False, export_skins=True, export_apply=False,
                          export_yup=True, export_def_bones=False, export_materials='EXPORT')
print('DONE', DST)

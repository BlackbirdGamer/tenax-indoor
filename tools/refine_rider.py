# Pule la postura y el pedaleo del ciclista sobre el GLB ya construido (no rehace la malla, las UV ni la textura:
# la tienda depende de ellas). Se puede repetir sobre cualquier versión nueva del GLB.
#
# Uso (bpy de pip o Blender):  python refine_rider.py -- entrada.glb salida.glb carretera|montana
#
# Qué hace:
#  - Ciclista 3,5 cm más atrás (sobre la línea del tubo de sillín, misma distancia al pedalier) y sillín adelantado,
#    para que los isquiones apoyen en la parte ancha del sillín (antes iba sentado en la punta y la cola sobraba).
#  - Tija rehecha en la línea del tubo de sillín.
#  - Manetas (carretera) con forma real: cuerpo, cuerno y palanca; potencia algo más larga.
#  - Manos: la palma apoyada encima de la maneta o del puño, la muñeca por detrás (antes el puño cerraba en el aire).
#  - Codos algo flexionados y tronco un poco más bajo (posición de carretera) o más activo (montaña).
#  - Movimiento: la cadera bascula un poco hacia la pierna que baja, los hombros compensan y giran levemente al tirar
#    del manillar, y la cabeza se mantiene estable mirando al frente.
#  - Piernas y brazos resueltos analíticamente (cinemática inversa de dos huesos) para que pies y manos no se despeguen.
import bpy, bmesh, math, sys
from mathutils import Vector, Matrix, Quaternion

ARGS = sys.argv[sys.argv.index('--') + 1:]
SRC, DST, KIND = ARGS[0], ARGS[1], ARGS[2]
ROAD = KIND == 'carretera'
FR = 24

P = dict(
    shift=0.035 if ROAD else 0.02,                                  # cadera hacia atrás (m), sobre la línea del tubo de sillín
    stem=0.04 if ROAD else 0.0,                  # potencia más larga (m)
    lean=4.0 if ROAD else 13.0,                    # tronco más bajo (grados)
    protract=0.012 if ROAD else 0.03,                               # hombros hacia delante (m)
    wrist_back=0.05 if ROAD else 0.025,          # muñeca por detrás del centro de la maneta / puño
    wrist_up=0.032 if ROAD else 0.03,
    hand_pitch=-14 if ROAD else -22,              # mano inclinada hacia abajo (grados)
    hand_roll=0.0,
    finger_curl=0.8 if ROAD else 0.95,
    pelvis_roll=1.6, pelvis_yaw=1.2, torso_roll=-0.9, torso_yaw=-1.4, bob=0.004,
)

# ---------------------------------------------------------------- carga
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
for o in bpy.data.objects:
    ad = o.animation_data
    if ad and ad.nla_tracks:
        act = ad.nla_tracks[0].strips[0].action
        for t in list(ad.nla_tracks): ad.nla_tracks.remove(t)
        ad.action = act
        if act.slots: ad.action_slot = act.slots[0]
sc = bpy.context.scene
sc.frame_start, sc.frame_end = 0, FR
rig = bpy.data.objects['Human.rig']
bike = bpy.data.objects['bike']
PB = rig.pose.bones
names = [b.name for b in rig.data.bones]

# pose original (espacio mundo) de cada fotograma
base, rigW = {}, {}
for f in range(FR + 1):
    sc.frame_set(f)
    rigW[f] = rig.matrix_world.copy()
    base[f] = {n: rig.matrix_world @ PB[n].matrix for n in names}
pos = lambda M: M.to_translation()
G0 = base[0]
grip_y = None

# ---------------------------------------------------------------- bici: sillín, tija, potencia, manetas
def mat_index(name):
    return [m.name for m in bike.data.materials].index(name)

def islands(bm, faces):
    seen, out = set(), []
    fs = set(faces)
    for f in faces:
        if f in seen: continue
        stack, isl = [f], []
        seen.add(f)
        while stack:
            x = stack.pop(); isl.append(x)
            for e in x.edges:
                for g in e.link_faces:
                    if g in fs and g not in seen: seen.add(g); stack.append(g)
        out.append(isl)
    return out

bm = bmesh.new(); bm.from_mesh(bike.data)
bm.verts.ensure_lookup_table()
iS, iT, iF, iL = mat_index('bike_saddle'), mat_index('bike_tape'), mat_index('bike_frame'), mat_index('bike_light')
sv = {v for f in bm.faces if f.material_index == iS for v in f.verts}
sy0, sy1 = min(v.co.y for v in sv), max(v.co.y for v in sv)
s_top = max(v.co.z for v in sv)
# tubo de sillín: del pedalier al extremo superior (malla del cuadro)
hipY0 = (pos(G0['thigh_l']).y + pos(G0['thigh_r']).y) / 2
hipZ0 = (pos(G0['thigh_l']).z + pos(G0['thigh_r']).z) / 2
bbz = 0.27 if ROAD else 0.31
st_top = Vector((0, 0.165, 0.80)) if ROAD else Vector((0, 0.16, 0.78))
st_dir = (st_top - Vector((0, 0, bbz))).normalized()
R0 = math.hypot(hipY0, hipZ0 - bbz)
# piernas más cortas que las del ciclista de referencia (muslo + pierna = 0,90 m): la cadera baja por el tubo de
# sillín lo que les falta, para que la rodilla no se estire del todo (cuerpo de mujer, por ejemplo).
_leg = lambda s: (rig.data.bones['thigh_' + s].length + rig.data.bones['calf_' + s].length)
LEG = (_leg('l') + _leg('r')) / 2

DROP = max(0.0, 0.90 - LEG) * 0.45
print('LEG', round(LEG, 3), 'DROP', round(DROP, 3))
R0 -= DROP
# brazos y tronco más cortos: la cadera un poco más adelante y el manillar algo más cerca
_arm = rig.data.bones['upperarm_r'].length + rig.data.bones['lowerarm_r'].length
_tor = (rig.data.bones['neck_01'].head_local - rig.data.bones['pelvis'].head_local).length
SHORT = max(0.0, 0.53 - _arm) + 0.5 * max(0.0, 0.569 - _tor)
P['shift'] -= SHORT * 0.5
P['stem'] -= SHORT * 0.4
print('SHORT', round(SHORT, 3), 'shift', round(P['shift'], 3), 'stem', round(P['stem'], 3))
hipY1 = hipY0 + P['shift']
hipZ1 = bbz + math.sqrt(R0 * R0 - hipY1 * hipY1)
SHIFT = Vector((0, hipY1 - hipY0, hipZ1 - hipZ0))
print('HIP', round(hipY0, 3), round(hipZ0, 3), '->', round(hipY1, 3), round(hipZ1, 3))

# tija vieja: piezas del material del cuadro que van del extremo del tubo de sillín hacia el sillín
fr_faces = [f for f in bm.faces if f.material_index == iF]
old_post = []
for isl in islands(bm, fr_faces):
    vs = {v for f in isl for v in f.verts}
    zmin = min(v.co.z for v in vs); zmax = max(v.co.z for v in vs)
    xs = max(abs(v.co.x) for v in vs)
    if zmin > st_top.z - 0.02 and zmax < s_top + 0.01 and xs < 0.02: old_post.append(vs)
for vs in old_post: bmesh.ops.delete(bm, geom=list(vs), context='VERTS')
print('POST islands removed', len(old_post))

bm_new_parts = []
def tube(bmx, a, b, r0, r1=None, sides=14, squash=1.0):
    r1 = r0 if r1 is None else r1
    a, b = Vector(a), Vector(b); d = (b - a).normalized()
    side = Vector((1, 0, 0)) if abs(d.x) < 0.9 else Vector((0, 1, 0))
    u = (side - d * side.dot(d)).normalized(); w = d.cross(u)
    rings = []
    for (p, r) in ((a, r0), (b, r1)):
        rings.append([bmx.verts.new(p + u * math.cos(t) * r * squash + w * math.sin(t) * r) for t in (2 * math.pi * k / sides for k in range(sides))])
    fs = []
    for k in range(sides):
        fs.append(bmx.faces.new((rings[0][k], rings[0][(k + 1) % sides], rings[1][(k + 1) % sides], rings[1][k])))
    fs.append(bmx.faces.new(list(reversed(rings[0])))); fs.append(bmx.faces.new(rings[1]))
    return fs

def loft(bmx, secs, seg=16):
    """Secciones (centro, semiancho x, semialto z) a lo largo de y -> malla cerrada lisa."""
    rings = []
    for (c, hw, hh) in secs:
        c = Vector(c)
        rings.append([bmx.verts.new(c + Vector((math.cos(t) * hw, 0, math.sin(t) * hh))) for t in (2 * math.pi * k / seg for k in range(seg))])
    fs = []
    for i in range(len(rings) - 1):
        for k in range(seg):
            fs.append(bmx.faces.new((rings[i][k], rings[i][(k + 1) % seg], rings[i + 1][(k + 1) % seg], rings[i + 1][k])))
    fs.append(bmx.faces.new(list(reversed(rings[0])))); fs.append(bmx.faces.new(rings[-1]))
    return fs

# sillín: parte ancha bajo los isquiones (que se mueven con la cadera)
SAD_DY = None  # se calcula tras posar (ver más abajo)

# potencia más larga: todo lo del manillar por delante de la dirección avanza
ht_y = -0.455 if ROAD else -0.50
tape_faces = [f for f in bm.faces if f.material_index == iT]
moved = set()
for f in tape_faces:
    for v in f.verts:
        if v.co.y < ht_y - 0.02 and v not in moved:
            moved.add(v); v.co.y -= P['stem']

# manetas viejas (caja, bulbo y palanca) fuera; manetas nuevas
grip = Vector((0.205, -0.565 - P['stem'], 0.95)) if ROAD else Vector((0.34, -0.56 - P['stem'], 1.03))
if ROAD:
    tape_faces = [f for f in bm.faces if f.material_index == iT]
    rm = []
    for isl in islands(bm, tape_faces):
        vs = {v for f in isl for v in f.verts}
        c = sum((v.co for v in vs), Vector()) / len(vs)
        if abs(abs(c.x) - 0.205) < 0.02 and c.y < grip.y + 0.03 and c.y > grip.y - 0.05 and c.z > 0.875 and len(vs) in (8, 12) or \
           (abs(abs(c.x) - 0.205) < 0.02 and abs(c.y - (grip.y - 0.027)) < 0.012 and abs(c.z - 0.95) < 0.012 and len(vs) > 30):
            rm.append(vs)
    for vs in rm: bmesh.ops.delete(bm, geom=list(vs), context='VERTS')
    print('HOOD islands removed', len(rm))
    gy, gz = grip.y, grip.z
    for sx in (-1, 1):
        x = sx * 0.205
        secs = [((x, gy + 0.052, gz - 0.032), 0.0135, 0.0145), ((x, gy + 0.035, gz - 0.025), 0.0155, 0.019),
                ((x, gy + 0.012, gz - 0.02), 0.0165, 0.024), ((x, gy - 0.012, gz - 0.019), 0.0165, 0.026),
                ((x, gy - 0.032, gz - 0.014), 0.0155, 0.026), ((x, gy - 0.045, gz - 0.004), 0.0125, 0.019),
                ((x, gy - 0.052, gz + 0.002), 0.008, 0.011), ((x, gy - 0.055, gz + 0.004), 0.003, 0.004)]
        for f in loft(bm, secs, 16): f.material_index = iT; f.smooth = True
        # palanca: delante de la curva de la bajada, plana
        pts = [Vector((x, gy - 0.046, gz - 0.035)), Vector((x, gy - 0.05, gz - 0.07)), Vector((x - sx * 0.004, gy - 0.046, gz - 0.11)),
               Vector((x - sx * 0.008, gy - 0.036, gz - 0.145))]
        for i in range(len(pts) - 1):
            for f in tube(bm, pts[i], pts[i + 1], 0.0065, 0.006 if i < 2 else 0.005, 8, 0.55): f.material_index = iT; f.smooth = True
# bidón: el original salía más inclinado que el tubo diagonal y lo atravesaba. Ahora va apoyado encima del tubo,
# paralelo a él, en su portabidón, con el tapón hacia arriba.
iB, iD = mat_index('bike_bottle'), mat_index('bike_darkmetal')
old_b = {v for f in bm.faces if f.material_index == iB for v in f.verts}
bmesh.ops.delete(bm, geom=list(old_b), context='VERTS')
bbv = Vector((0, 0, bbz))
htb = Vector((0, -0.49, 0.64)) if ROAD else Vector((0, -0.545, 0.70))
d0 = bbv + Vector((0, -0.03, 0.02)); d1 = htb + Vector((0, 0.02, 0.03))
u = (d1 - d0).normalized(); nrm = Vector((0, -u.z, u.y)) if u.y < 0 else Vector((0, u.z, -u.y))
if nrm.z < 0: nrm = -nrm
RB, LB = 0.035, 0.205
c0 = d0 + u * 0.17 + nrm * (0.028 + RB + 0.005)
secs = []
for t, r in ((0.0, 0.8), (0.01, 0.97), (0.03, 1.0), (0.09, 0.92), (0.13, 0.93), (0.175, 1.0), (0.19, 0.95), (0.198, 0.62), (0.215, 0.5), (0.235, 0.42), (0.24, 0.2)):
    secs.append((c0 + u * t, RB * r, RB * r))
# loft a lo largo de u (la función loft supone el eje y): se construye y se gira
bmb = bmesh.new()
for (c, hw, hh) in secs: pass
rings = []
side = Vector((1, 0, 0)); w2 = u.cross(side)
for (c, hw, hh) in secs:
    rings.append([bm.verts.new(c + side * math.cos(t) * hw + w2 * math.sin(t) * hh) for t in (2 * math.pi * k / 18 for k in range(18))])
for i2 in range(len(rings) - 1):
    for k in range(18):
        f = bm.faces.new((rings[i2][k], rings[i2][(k + 1) % 18], rings[i2 + 1][(k + 1) % 18], rings[i2 + 1][k])); f.material_index = iB; f.smooth = True
f = bm.faces.new(list(reversed(rings[0]))); f.material_index = iB
f = bm.faces.new(rings[-1]); f.material_index = iB
bmb.free()
# portabidón: dos varillas por los lados del bidón y un tope abajo
for sx in (-1, 1):
    pts = [d0 + u * 0.15 + nrm * 0.03, c0 + side * sx * RB * 0.9 + u * 0.02 - nrm * 0.005,
           c0 + side * sx * RB * 1.0 + u * 0.12, c0 + side * sx * RB * 0.7 + u * 0.16 - nrm * 0.02, d0 + u * 0.36 + nrm * 0.03]
    for a_, b_ in zip(pts, pts[1:]):
        for f in tube(bm, a_, b_, 0.0028, 0.0028, 6): f.material_index = iD
for f in tube(bm, c0 - u * 0.004 - nrm * RB * 0.6, c0 - u * 0.004 + nrm * RB * 0.2, 0.004, 0.004, 6): f.material_index = iD
bm.to_mesh(bike.data); bm.free()

# ---------------------------------------------------------------- pose nueva
def rot_about(M, pivot, R):
    return Matrix.Translation(pivot) @ R.to_4x4() @ Matrix.Translation(-pivot) @ M

def align(M, d, p):
    R = M.col[1].xyz.normalized().rotation_difference(d.normalized())
    return Matrix.Translation(p) @ R.to_matrix().to_4x4() @ M.to_3x3().to_4x4()

def solve2(h, a, L1, L2, hint):
    d = a - h; D = min(d.length, L1 + L2 - 1e-4); u = d.normalized()
    x = (L1 * L1 - L2 * L2 + D * D) / (2 * D); y = math.sqrt(max(0.0, L1 * L1 - x * x))
    v = hint - h; v = (v - u * v.dot(u)).normalized()
    return h + u * x + v * y, (d.length > L1 + L2)

def axisrot(axis, deg): return Matrix.Rotation(math.radians(deg), 3, axis)

hood_hand = {}
for s, sx in (('l', 1), ('r', -1)):
    w = Vector((sx * grip.x, grip.y + P['wrist_back'], grip.z + P['wrist_up']))
    hood_hand[s] = w

NEW = {}
unreach = 0
for f in range(FR + 1):
    a = 2 * math.pi * f / FR             # 0: biela derecha abajo; la derecha empuja de a=pi a 2pi
    B = base[f]; N = {}
    def dpar(n):
        p = rig.data.bones[n].parent
        if p is None: return Matrix.Identity(4)
        return N.get(p.name, B[p.name]) @ B[p.name].inverted()
    # pelvis: atrás + basculación hacia la pierna que baja (derecha abajo en a=0 → cadera derecha más baja)
    ph = pos(B['pelvis'])
    roll = P['pelvis_roll'] * math.cos(a)
    yaw = P['pelvis_yaw'] * math.sin(a)
    bob = P['bob'] * math.cos(2 * a)
    Rp = axisrot('Y', -roll) @ axisrot('Z', yaw)
    N['pelvis'] = Matrix.Translation(SHIFT + Vector((0, 0, -bob))) @ rot_about(dpar('pelvis') @ B['pelvis'], ph, Rp)
    # tronco: más bajo, compensa la cadera y gira un poco los hombros
    for i, n in enumerate(('spine_01', 'spine_02', 'spine_03')):
        M = dpar(n) @ B[n]
        k = (0.25, 0.35, 0.4)[i]
        R = axisrot('X', P['lean'] * k) @ axisrot('Y', -(P['torso_roll'] * math.cos(a)) * k * 2 + roll * (0 if i else -0.6)) @ \
            axisrot('Z', P['torso_yaw'] * math.sin(a) * k * 2 - (yaw * 0.7 if i == 0 else 0))
        N[n] = rot_about(M, pos(M), R)
    for s, sx in (('l', 1), ('r', -1)):
        M = dpar('clavicle_' + s) @ B['clavicle_' + s]
        N['clavicle_' + s] = Matrix.Translation(Vector((0, -P['protract'], -0.004))) @ M
    # cuello y cabeza: la cabeza mantiene su orientación original (mirada estable)
    M = dpar('neck_01') @ B['neck_01']
    q = (M.to_quaternion() @ B['neck_01'].to_quaternion().inverted())
    half = Quaternion().slerp(q.inverted(), 0.5)
    N['neck_01'] = rot_about(M, pos(M), half.to_matrix())
    M = dpar('head') @ B['head']
    Hq = B['head'].to_quaternion()
    N['head'] = Matrix.Translation(pos(M)) @ Hq.to_matrix().to_4x4()
    # piernas: el pie sigue en el pedal; la rodilla en su plano
    for s in 'lr':
        Mt = dpar('thigh_' + s) @ B['thigh_' + s]
        h = pos(Mt)
        a0 = pos(B['foot_' + s]); k0 = pos(B['calf_' + s]); h0 = pos(B['thigh_' + s])
        L1, L2 = (k0 - h0).length, (a0 - k0).length
        hint = k0 + (h - h0) + Vector((0, -0.05, 0))
        k, bad = solve2(h, a0, L1, L2, hint); unreach += bad
        N['thigh_' + s] = align(Mt, k - h, h)
        Mc = (N['thigh_' + s] @ B['thigh_' + s].inverted()) @ B['calf_' + s]
        N['calf_' + s] = align(Mc, a0 - k, k)
        N['foot_' + s] = Matrix.Translation(a0) @ B['foot_' + s].to_3x3().to_4x4()
    # brazos: mano sobre la maneta, codo flexionado hacia fuera y atrás
    for s, sx in (('l', 1), ('r', -1)):
        Mu = dpar('upperarm_' + s) @ B['upperarm_' + s]
        sh = pos(Mu)
        e0 = pos(B['lowerarm_' + s]); w0 = pos(B['hand_' + s]); s0 = pos(B['upperarm_' + s])
        L1, L2 = (e0 - s0).length, (w0 - e0).length
        w = hood_hand[s]
        hint = (sh + w) / 2 + Vector((sx * 0.12, 0.06, -0.06))
        e, bad = solve2(sh, w, L1, L2, hint); unreach += bad
        if f == 0: print('ARM', s, 'reach %.3f of %.3f' % ((w - sh).length, L1 + L2))
        N['upperarm_' + s] = align(Mu, e - sh, sh)
        Ml = (N['upperarm_' + s] @ B['upperarm_' + s].inverted()) @ B['lowerarm_' + s]
        N['lowerarm_' + s] = align(Ml, w - e, e)
        Mh = (N['lowerarm_' + s] @ B['lowerarm_' + s].inverted()) @ B['hand_' + s]
        fwd = Vector((0, -math.cos(math.radians(-P['hand_pitch'])), -math.sin(math.radians(-P['hand_pitch']))))
        Mh = align(Mh, fwd, w)
        if P['hand_roll']: Mh = rot_about(Mh, w, Matrix.Rotation(math.radians(P['hand_roll'] * sx), 3, Mh.col[1].xyz.normalized()))
        N['hand_' + s] = Mh
    NEW[f] = N
print('UNREACHABLE', unreach)

# ---------------------------------------------------------------- a fotogramas (matrix_basis por hueso)
act = rig.animation_data.action
for f in range(FR + 1):
    W = rigW[f]; Wi = W.inverted()
    N = NEW[f]
    arm = {}
    def armM(n):
        if n in N: return Wi @ N[n]
        return Wi @ base[f][n]
    for n in N:
        b = rig.data.bones[n]
        Mn = armM(n)
        if b.parent:
            Mp = armM(b.parent.name)
            basis = (b.parent.matrix_local.inverted() @ b.matrix_local).inverted() @ (Mp.inverted() @ Mn)
        else:
            basis = b.matrix_local.inverted() @ Mn
        pb = PB[n]
        loc, rq, scl = basis.decompose()
        pb.location = loc; pb.rotation_quaternion = rq; pb.scale = scl
        pb.keyframe_insert('location', frame=f); pb.keyframe_insert('rotation_quaternion', frame=f)
# dedos algo menos cerrados: rodean la maneta o el puño en vez de cerrar un puño
# (se leen todos los fotogramas antes de escribir: si no, cada clave nueva cambia la interpolación de las siguientes)
fing = [n for n in names if n.split('_')[0] in ('index', 'middle', 'ring', 'pinky')]
orig = {}
for f in range(FR + 1):
    sc.frame_set(f)
    for n in fing: orig[n, f] = PB[n].rotation_quaternion.copy()
for f in range(FR + 1):
    for n in fing:
        PB[n].rotation_quaternion = Quaternion().slerp(orig[n, f], P['finger_curl'])
        PB[n].keyframe_insert('rotation_quaternion', frame=f)
# continuidad de cuaterniones (sin saltos de signo)
cb = act.layers[0].strips[0].channelbag(rig.animation_data.action_slot)
for n in NEW[0]:
    fcs = [cb.fcurves.find(f'pose.bones["{n}"].rotation_quaternion', index=i) for i in range(4)]
    prev = None
    for k in range(len(fcs[0].keyframe_points)):
        q = Quaternion([fc.keyframe_points[k].co[1] for fc in fcs])
        if prev is not None and q.dot(prev) < 0:
            for i, fc in enumerate(fcs): fc.keyframe_points[k].co[1] = -fc.keyframe_points[k].co[1]
            q = -q
        prev = q
for fc in cb.fcurves:
    for k in fc.keyframe_points: k.interpolation = 'LINEAR'
    fc.update()

# ---------------------------------------------------------------- sillín bajo los isquiones
# Con la pelvis inclinada hacia delante, los isquiones quedan ~6 cm por detrás y ~5,5 cm por debajo del centro
# de la cadera (articulación del fémur). La malla del culote cae más abajo en esta pose (el esqueleto de juego
# no la sostiene), así que se coloca por anatomía y no por contacto con la piel.
bm = bmesh.new(); bm.from_mesh(bike.data)
sv = {v for f in bm.faces if f.material_index in (iS, iL) for v in f.verts}
wide_y = sy0 + (sy1 - sy0) * 0.66
dy = (hipY1 + 0.06) - wide_y
dz = (hipZ1 - 0.057) - s_top
for v in sv: v.co.y += dy; v.co.z += dz
print('SADDLE dy %.3f dz %.3f' % (dy, dz))
# tija nueva en la línea del tubo de sillín hasta los raíles
s_top2 = s_top + dz
clamp_z = s_top2 - 0.03
t = (clamp_z - st_top.z) / st_dir.z
clamp = st_top + st_dir * t
for f in tube(bm, st_top - st_dir * 0.02, clamp, 0.0135, 0.0135, 14): f.material_index = iF; f.smooth = True
for f in tube(bm, clamp + Vector((-0.022, 0, 0)), clamp + Vector((0.022, 0, 0)), 0.009, 0.009, 10): f.material_index = iF; f.smooth = True
bm.to_mesh(bike.data); bm.free()

bpy.ops.export_scene.gltf(filepath=DST, export_format='GLB', export_animations=True, export_animation_mode='ACTIONS',
                          export_skins=True, export_image_format='AUTO', export_apply=False, export_yup=True,
                          export_def_bones=False, export_optimize_animation_size=False)
print('DONE', KIND, DST)

# Pedaleo de pie (fuera del sillín) para las subidas duras y los arreones: caderas adelantadas sobre el pedalier,
# la pierna que empuja casi estirada, la cadera se desplaza sobre el pedal que baja y el tronco compensa el vaivén de
# la bici (el vaivén lo pone la app girando el grupo, ver cartoon.js). Manos en las manetas, cabeza estable.
# Sale un GLB pequeño solo con el esqueleto y la animación «de_pie» (una vuelta de biela, misma duración que el
# pedaleo sentado), que la app mezcla con la de sentado según la pendiente y la potencia.
#
# Uso:  python build_stand_pose.py -- models/ciclista2_carretera.glb models/ciclista_pie_carretera.glb carretera
import bpy, math, sys
from mathutils import Vector, Matrix, Quaternion

ARGS = sys.argv[sys.argv.index('--') + 1:]
SRC, DST, KIND = ARGS[0], ARGS[1], ARGS[2]
ROAD = KIND == 'carretera'
FR = 24
ROCK = math.radians(6.0)        # vaivén de la bici que pone la app (mismo valor en cartoon.js: STAND_ROCK)
P = dict(hip_fwd=0.21 if ROAD else 0.2, extend=0.995, lean_up=-16.0 if ROAD else -12.0, side=0.03, counter=0.7)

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
PB = rig.pose.bones
names = [b.name for b in rig.data.bones]
base, rigW, rigLoc = {}, {}, {}
for f in range(FR + 1):
    sc.frame_set(f)
    rigW[f] = rig.matrix_world.copy(); rigLoc[f] = rig.location.copy()
    base[f] = {n: rig.matrix_world @ PB[n].matrix for n in names}
pos = lambda M: M.to_translation()

def rot_about(M, pivot, R): return Matrix.Translation(pivot) @ R.to_4x4() @ Matrix.Translation(-pivot) @ M
def align(M, d, p):
    R = M.col[1].xyz.normalized().rotation_difference(d.normalized())
    return Matrix.Translation(p) @ R.to_matrix().to_4x4() @ M.to_3x3().to_4x4()
def solve2(h, a, L1, L2, hint):
    d = a - h; D = min(d.length, L1 + L2 - 1e-4); u = d.normalized()
    x = (L1 * L1 - L2 * L2 + D * D) / (2 * D); y = math.sqrt(max(0.0, L1 * L1 - x * x))
    v = hint - h; v = (v - u * v.dot(u)).normalized()
    return h + u * x + v * y
def rot(axis, deg): return Matrix.Rotation(math.radians(deg), 3, axis)

B0 = base[0]
Lleg = {s: ((pos(B0['calf_' + s]) - pos(B0['thigh_' + s])).length, (pos(B0['foot_' + s]) - pos(B0['calf_' + s])).length) for s in 'lr'}
Larm = {s: ((pos(B0['lowerarm_' + s]) - pos(B0['upperarm_' + s])).length, (pos(B0['hand_' + s]) - pos(B0['lowerarm_' + s])).length) for s in 'lr'}

# altura de cadera por fotograma: la pierna más estirada llega al P['extend'] de su largo
hz = []
for f in range(FR + 1):
    B = base[f]
    hips = {s: pos(B['thigh_' + s]) + Vector((0, -P['hip_fwd'], 0)) for s in 'lr'}
    best = 9
    for s in 'lr':
        a = pos(B['foot_' + s]); h = hips[s]
        R = (Lleg[s][0] + Lleg[s][1]) * P['extend']
        dxy = math.hypot(h.x - a.x, h.y - a.y)
        best = min(best, a.z + math.sqrt(max(0.0, R * R - dxy * dxy)))
    hz.append(best - (pos(B['thigh_l']).z + pos(B['thigh_r']).z) / 2)
# suavizado circular (el cuerpo no da saltos)
lo = min(hz[:FR])
hz = [lo + 0.3 * (x - lo) for x in hz[:FR]]          # sube y baja unos 2-3 cm, no lo que daría la pierna estirada
hz = [sum(hz[(i + k) % FR] for k in (-2, -1, 0, 1, 2)) / 5 for i in range(FR)] + [None]
hz[FR] = hz[0]
print('HIP UP', [round(x, 3) for x in hz[::4]])

NEW = {}
for f in range(FR + 1):
    a = 2 * math.pi * f / FR
    B = base[f]; N = {}
    def dpar(n):
        p = rig.data.bones[n].parent
        if p is None: return Matrix.Identity(4)
        return N.get(p.name, B[p.name]) @ B[p.name].inverted()
    rock = -ROCK * math.sin(a)                          # vaivén de la bici (lo aplica la app)
    rel = -rock * P['counter']                          # el cuerpo se queda más vertical que la bici
    ph = pos(B['pelvis'])
    shift = Vector((P['side'] * math.sin(a), -P['hip_fwd'], hz[f]))
    M = dpar('pelvis') @ B['pelvis']
    N['pelvis'] = Matrix.Translation(shift) @ rot_about(M, ph, rot('Y', -math.degrees(rel)) @ rot('X', P['lean_up'] * 0.5))
    for i, n in enumerate(('spine_01', 'spine_02', 'spine_03')):
        M = dpar(n) @ B[n]
        N[n] = rot_about(M, pos(M), rot('X', P['lean_up'] * 0.17) @ rot('Z', 3.0 * math.sin(a) * (0.3, 0.3, 0.4)[i]))
    for s in 'lr': N['clavicle_' + s] = dpar('clavicle_' + s) @ B['clavicle_' + s]
    M = dpar('neck_01') @ B['neck_01']
    q = (M.to_quaternion() @ B['neck_01'].to_quaternion().inverted())
    N['neck_01'] = rot_about(M, pos(M), Quaternion().slerp(q.inverted(), 0.5).to_matrix())
    M = dpar('head') @ B['head']
    N['head'] = Matrix.Translation(pos(M)) @ B['head'].to_quaternion().to_matrix().to_4x4()
    for s in 'lr':
        Mt = dpar('thigh_' + s) @ B['thigh_' + s]; h = pos(Mt)
        a0 = pos(B['foot_' + s]); k0 = pos(B['calf_' + s])
        k = solve2(h, a0, *Lleg[s], k0 + Vector((0, -0.25, 0.05)))
        N['thigh_' + s] = align(Mt, k - h, h)
        Mc = (N['thigh_' + s] @ B['thigh_' + s].inverted()) @ B['calf_' + s]
        N['calf_' + s] = align(Mc, a0 - k, k)
        N['foot_' + s] = Matrix.Translation(a0) @ B['foot_' + s].to_3x3().to_4x4()
    for s, sx in (('l', 1), ('r', -1)):
        Mu = dpar('upperarm_' + s) @ B['upperarm_' + s]; sh = pos(Mu)
        w = pos(B['hand_' + s])
        if f == 0: print('ARM', s, 'reach %.3f of %.3f' % ((w - sh).length, sum(Larm[s])))
        e = solve2(sh, w, *Larm[s], (sh + w) / 2 + Vector((sx * 0.14, 0.05, -0.05)))
        N['upperarm_' + s] = align(Mu, e - sh, sh)
        Ml = (N['upperarm_' + s] @ B['upperarm_' + s].inverted()) @ B['lowerarm_' + s]
        N['lowerarm_' + s] = align(Ml, w - e, e)
        N['hand_' + s] = Matrix.Translation(w) @ B['hand_' + s].to_3x3().to_4x4()
    for n in names:                                    # el resto (dedos, puntas de pie) sigue a su padre
        if n not in N: N[n] = dpar(n) @ B[n]
    NEW[f] = N

# a fotogramas, sobre una acción nueva
rig.animation_data_clear()
for o in bpy.data.objects:
    if o is not rig and o.animation_data: o.animation_data_clear()
for f in range(FR + 1):
    W = rigW[f]; Wi = W.inverted(); N = NEW[f]
    armM = lambda n: Wi @ (N[n] if n in N else base[f][n])
    for n in names:
        b = rig.data.bones[n]
        Mn = armM(n)
        if b.parent: basis = (b.parent.matrix_local.inverted() @ b.matrix_local).inverted() @ (armM(b.parent.name).inverted() @ Mn)
        else: basis = b.matrix_local.inverted() @ Mn
        loc, rq, _ = basis.decompose()
        PB[n].location = loc; PB[n].rotation_quaternion = rq
        PB[n].keyframe_insert('location', frame=f); PB[n].keyframe_insert('rotation_quaternion', frame=f)
    rig.location = rigLoc[f]; rig.keyframe_insert('location', frame=f)
act = rig.animation_data.action
act.name = 'de_pie'
cb = act.layers[0].strips[0].channelbag(rig.animation_data.action_slot)
groups = {}
for fc in cb.fcurves:
    if fc.data_path.endswith('rotation_quaternion'): groups.setdefault(fc.data_path, [None] * 4)[fc.array_index] = fc
for fcs in groups.values():
    prev = None
    for k in range(len(fcs[0].keyframe_points)):
        q = Quaternion([fc.keyframe_points[k].co[1] for fc in fcs])
        if prev is not None and q.dot(prev) < 0:
            for fc in fcs: fc.keyframe_points[k].co[1] = -fc.keyframe_points[k].co[1]
            q = -q
        prev = q
for fc in cb.fcurves:
    for k in fc.keyframe_points: k.interpolation = 'LINEAR'
    fc.update()
for f in (0, 6, 12):
    sc.frame_set(f)
    chk = lambda n: tuple(round(c, 3) for c in (rig.matrix_world @ PB[n].head))
    print('CHK', f, 'pelvis', chk('pelvis'), 'want', tuple(round(c, 3) for c in pos(NEW[f]['pelvis'])), 'hand_r', chk('hand_r'), 'want', tuple(round(c, 3) for c in pos(NEW[f]['hand_r'])), 'idx', chk('index_03_r'), tuple(round(c, 3) for c in pos(NEW[f]['index_03_r'])))
if '--preview' in ARGS:
    bpy.ops.wm.save_as_mainfile(filepath=DST.replace('.glb', '.blend'))
for a2 in list(bpy.data.actions):
    if a2 != act: bpy.data.actions.remove(a2)
for o in list(bpy.data.objects):
    if o is not rig: bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.export_scene.gltf(filepath=DST, export_format='GLB', export_animations=True, export_animation_mode='ACTIONS',
                          export_skins=True, export_apply=False, export_yup=True, export_def_bones=False,
                          export_optimize_animation_size=False, export_force_sampling=True)
print('DONE', DST)

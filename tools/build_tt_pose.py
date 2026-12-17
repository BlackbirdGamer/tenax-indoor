# Postura de contrarreloj / triatlón (bici de carretera con acoples): espalda casi plana (10-15° sobre la
# horizontal), cadera cerrada (80-90°), antebrazos apoyados en los reposabrazos con el codo a 90-110°, manos juntas
# en los acoples y la cabeza levantada mirando al frente. Las piernas siguen a los pedales del pedaleo sentado.
# Sale un GLB pequeño solo con el esqueleto y la acción «contrarreloj» (una vuelta de biela), que la app usa en vez
# del pedaleo sentado cuando la bici equipada es de contrarreloj (colors.tt). Imprime dónde quedan codos y manos
# (espacio glTF de la bici: y arriba, z adelante) para colocar los acoples.
#
# Uso:  python build_tt_pose.py -- models/ciclista2_carretera.glb models/ciclista_tt_carretera.glb carretera [--render out]
import bpy, math, sys
from mathutils import Vector, Matrix, Quaternion

ARGS = sys.argv[sys.argv.index('--') + 1:]
SRC, DST, KIND = ARGS[0], ARGS[1], ARGS[2]
ROAD = KIND == 'carretera'
FR = 24
P = dict(fwd=0.07, up=0.01, pelvis=13.0, spine=(4.0, 3.0, 2.0), back=12.0, elbow=100.0, upper_fwd=12.0, elbow_x=0.115, hand_x=0.055, head_up=24.0)
for a in ARGS[3:]:
    if '=' in a: k, v = a.split('='); P[k] = float(v)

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
FWD, UP = Vector((0, -1, 0)), Vector((0, 0, 1))      # Blender: adelante -Y, arriba Z
g = lambda v: '(x %.3f, y %.3f, z %.3f)' % (v.x, v.z, -v.y)   # a coordenadas glTF de la bici

def torso(f):
    """Pelvis adelantada y girada hacia delante, columna que acaba casi plana. Devuelve las matrices nuevas."""
    B = base[f]; N = {}
    def dpar(n):
        p = rig.data.bones[n].parent
        if p is None: return Matrix.Identity(4)
        return N.get(p.name, B[p.name]) @ B[p.name].inverted()
    ph = pos(B['pelvis'])
    M = dpar('pelvis') @ B['pelvis']
    N['pelvis'] = Matrix.Translation(FWD * P['fwd'] + UP * P['up']) @ rot_about(M, ph, rot('X', P['pelvis']))
    for i, n in enumerate(('spine_01', 'spine_02', 'spine_03')):
        M = dpar(n) @ B[n]
        N[n] = rot_about(M, pos(M), rot('X', P['spine'][i]))
    for s in 'lr': N['clavicle_' + s] = dpar('clavicle_' + s) @ B['clavicle_' + s]
    M = dpar('neck_01') @ B['neck_01']; N['neck_01'] = rot_about(M, pos(M), rot('X', -P['head_up'] * 0.5))
    M = dpar('head') @ B['head']; N['head'] = rot_about(M, pos(M), rot('X', -P['head_up'] * 0.5))
    for s in 'lr': N['upperarm_' + s] = dpar('upperarm_' + s) @ B['upperarm_' + s]
    return N, dpar

# codos y manos fijos en la bici (los acoples no se mueven): se calculan con los hombros del fotograma 0
N0, _ = torso(0)
back = pos(N0['neck_01']) - pos(N0['pelvis'])
print('ESPALDA %.1f° (pide 10-15)' % math.degrees(math.atan2(back.z, -back.y)))
ELB, HAND = {}, {}
for s, sx in (('l', 1), ('r', -1)):
    sh = pos(N0['upperarm_' + s]); Lu, Lf = Larm[s]
    a = math.radians(P['upper_fwd'])                                  # brazo casi vertical, algo adelantado
    e = sh + (FWD * math.sin(a) - UP * math.cos(a)) * Lu
    e.x = sx * P['elbow_x']
    e = sh + (e - sh).normalized() * Lu
    # dirección del antebrazo en el plano vertical: girar la del húmero (codo→hombro) el ángulo del codo hacia delante
    up_dir = (sh - e).normalized()
    ang = math.radians(P['elbow'])
    ref = Vector((0, up_dir.y, up_dir.z)).normalized()
    fa = (ref * math.cos(ang) + (FWD - ref * FWD.dot(ref)).normalized() * math.sin(ang))
    h = e + fa * Lf * 0.97
    h.x = sx * P['hand_x']
    h = e + (h - e).normalized() * Lf * 0.97
    ELB[s], HAND[s] = e, h
    print('BRAZO', s, 'codo', g(e), 'mano', g(h), 'ángulo codo %.0f' % math.degrees((sh - e).angle(h - e)))

NEW = {}
for f in range(FR + 1):
    B = base[f]
    N, dpar = torso(f)
    for s in 'lr':
        Mt = dpar('thigh_' + s) @ B['thigh_' + s]; hp = pos(Mt)
        a0 = pos(B['foot_' + s]); k0 = pos(B['calf_' + s])
        k = solve2(hp, a0, *Lleg[s], k0 + FWD * 0.25 + UP * 0.05)
        N['thigh_' + s] = align(Mt, k - hp, hp)
        Mc = (N['thigh_' + s] @ B['thigh_' + s].inverted()) @ B['calf_' + s]
        N['calf_' + s] = align(Mc, a0 - k, k)
        N['foot_' + s] = Matrix.Translation(a0) @ B['foot_' + s].to_3x3().to_4x4()
    for s, sx in (('l', 1), ('r', -1)):
        Mu = N['upperarm_' + s]; sh = pos(Mu)
        e = solve2(sh, HAND[s], *Larm[s], ELB[s] + Vector((sx * 0.03, 0, -0.03)))
        N['upperarm_' + s] = align(Mu, e - sh, sh)
        Ml = (N['upperarm_' + s] @ B['upperarm_' + s].inverted()) @ B['lowerarm_' + s]
        N['lowerarm_' + s] = align(Ml, HAND[s] - e, e)
        Mh = (N['lowerarm_' + s] @ B['lowerarm_' + s].inverted()) @ B['hand_' + s]
        N['hand_' + s] = align(Mh, (HAND[s] - e).normalized() + FWD * 0.6, HAND[s])   # mano siguiendo el acople
    if f == 0:
        for s in 'lr':
            hp = pos(N['thigh_' + s]); kn = pos(N['calf_' + s])
            print('CADERA', s, '%.0f°' % math.degrees((pos(N['neck_01']) - hp).angle(kn - hp)))
    for n in names:
        if n not in N: N[n] = dpar(n) @ B[n]
    NEW[f] = N
# rodilla y cadera a lo largo de la vuelta
kn = [math.degrees((pos(NEW[f]['thigh_r']) - pos(NEW[f]['calf_r'])).angle(pos(NEW[f]['foot_r']) - pos(NEW[f]['calf_r']))) for f in range(FR)]
hp = [math.degrees((pos(NEW[f]['neck_01']) - pos(NEW[f]['thigh_r'])).angle(pos(NEW[f]['calf_r']) - pos(NEW[f]['thigh_r']))) for f in range(FR)]
print('RODILLA máx %.0f° (pide 140-150), CADERA mín %.0f° media %.0f° (pide 80-90)' % (max(kn), min(hp), sum(hp) / len(hp)))
sp = pos(NEW[0]['pelvis']); print('PELVIS', g(sp))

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
act.name = 'contrarreloj'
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
if '--render' in ARGS:
    bpy.ops.wm.save_as_mainfile(filepath=ARGS[ARGS.index('--render') + 1])   # para revisar la pose con la malla
for a2 in list(bpy.data.actions):
    if a2 != act: bpy.data.actions.remove(a2)
for o in list(bpy.data.objects):
    if o is not rig: bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.export_scene.gltf(filepath=DST, export_format='GLB', export_animations=True, export_animation_mode='ACTIONS',
                          export_skins=True, export_apply=False, export_yup=True, export_def_bones=False,
                          export_optimize_animation_size=False, export_force_sampling=True)
print('DONE', DST)

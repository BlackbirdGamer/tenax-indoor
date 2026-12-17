# Pose del menú principal: el ciclista de pie junto a su bici, con una mano en el manillar, respirando, cargando el
# peso de una pierna a otra y mirando alrededor. Sale un GLB pequeño solo con el esqueleto y la animación «menu»
# (models/ciclista_menu_<tipo>.glb); la app la aplica al modelo del ciclista ya cargado (mismos nombres de huesos),
# así que usa la equipación y la bici de la tienda sin duplicar la malla.
#
# Uso (bpy de pip o Blender):  python build_menu_pose.py -- models/ciclista2_carretera.glb models/ciclista_menu_carretera.glb carretera
import bpy, math, sys
from mathutils import Vector, Matrix, Quaternion

ARGS = sys.argv[sys.argv.index('--') + 1:]
SRC, DST, KIND = ARGS[0], ARGS[1], ARGS[2]
ROAD = KIND == 'carretera'
FPS, SECS = 24, 8
FR = FPS * SECS

# Dónde está (coordenadas de Blender: x = izquierda de la bici, -y = delante, z arriba) y qué agarra
if ROAD:
    STAND = Vector((0.43, -0.34, 0.0)); YAW = 50.0
    GRIP = Vector((0.15, -0.535, 0.93))          # parte alta del manillar, junto a la maneta izquierda
else:
    STAND = Vector((0.58, -0.36, 0.0)); YAW = 50.0
    GRIP = Vector((0.33, -0.54, 1.03))           # puño izquierdo

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
sc = bpy.context.scene
rig = bpy.data.objects['Human.rig']
PB = rig.pose.bones
names = [b.name for b in rig.data.bones]

# dedos cerrados del agarre: los de la pose de pedaleo (fotograma 0)
ad = rig.animation_data
if ad and ad.nla_tracks:
    act = ad.nla_tracks[0].strips[0].action
    for t in list(ad.nla_tracks): ad.nla_tracks.remove(t)
    ad.action = act
    if act.slots: ad.action_slot = act.slots[0]
sc.frame_set(0)
FINGERS = [n for n in names if n.split('_')[0] in ('index', 'middle', 'ring', 'pinky', 'thumb')]
grip_q = {n: PB[n].rotation_quaternion.copy() for n in FINGERS}
rig.animation_data_clear()
for pb in PB: pb.matrix_basis.identity()
for o in bpy.data.objects:
    if o is not rig and o.animation_data: o.animation_data_clear()

# colocación del esqueleto: de pie, de cara a la cámara del menú
SOLE = 0.0175                                    # la suela queda bajo el tobillo en la pose de reposo
rig.rotation_mode = 'XYZ'
rig.location = STAND + Vector((0, 0, SOLE))
rig.rotation_euler = (0, 0, math.radians(YAW))
bpy.context.view_layer.update()
RW = rig.matrix_world.copy(); RWi = RW.inverted()
A = {n: rig.data.bones[n].matrix_local.copy() for n in names}     # reposo, espacio del esqueleto
pos = lambda M: M.to_translation()

def rot_about(M, pivot, R):
    return Matrix.Translation(pivot) @ R.to_4x4() @ Matrix.Translation(-pivot) @ M

def align(M, d, p):
    R = M.col[1].xyz.normalized().rotation_difference(d.normalized())
    return Matrix.Translation(p) @ R.to_matrix().to_4x4() @ M.to_3x3().to_4x4()

def solve2(h, a, L1, L2, hint):
    d = a - h; D = min(d.length, L1 + L2 - 1e-4); u = d.normalized()
    x = (L1 * L1 - L2 * L2 + D * D) / (2 * D); y = math.sqrt(max(0.0, L1 * L1 - x * x))
    v = hint - h; v = (v - u * v.dot(u)).normalized()
    return h + u * x + v * y

def rot(axis, deg): return Matrix.Rotation(math.radians(deg), 3, axis)
L = lambda a, b: (pos(A[b]) - pos(A[a])).length

grip_arm = RWi @ GRIP                            # agarre en espacio del esqueleto
TAU = 2 * math.pi
NEW = {}
for f in range(0, FR + 1):
    t = f / FR                                   # 0..1, bucle cerrado
    sway = math.sin(TAU * t)                     # peso de una pierna a otra (8 s)
    br = math.sin(TAU * 2 * t)                   # respiración (4 s)
    look = 11 * math.sin(TAU * t + 0.6) + 4 * math.sin(TAU * 3 * t)
    N = {}
    def dpar(n):
        p = rig.data.bones[n].parent
        if p is None: return Matrix.Identity(4)
        return N.get(p.name, A[p.name]) @ A[p.name].inverted()
    # cadera: carga en la pierna derecha (la del lado de la bici) y bascula hacia la izquierda
    px = -0.028 + 0.012 * sway
    roll = 3.0 + 1.2 * sway
    M = dpar('pelvis') @ A['pelvis']
    M = rot_about(M, pos(M), rot('Y', roll) @ rot('Z', -6 + 2 * sway))
    N['pelvis'] = Matrix.Translation(Vector((px, 0.0, -0.022 - 0.004 * (1 - sway) * 0.5))) @ M
    # tronco: compensa la cadera, respira y gira un poco hacia el manillar
    for i, n in enumerate(('spine_01', 'spine_02', 'spine_03')):
        M = dpar(n) @ A[n]
        k = (0.3, 0.35, 0.35)[i]
        R = rot('Y', -roll * 0.75 * k / 0.35 * 0.35 - 0.4 * sway) @ rot('X', -1.2 * br * k + 2.0 * k) @ rot('Z', (4 + 1.5 * sway) * k)
        N[n] = rot_about(M, pos(M), R)
    for s in 'lr':
        M = dpar('clavicle_' + s) @ A['clavicle_' + s]
        N['clavicle_' + s] = Matrix.Translation(Vector((0, 0, 0.004 * br))) @ M
    # cuello y cabeza: mirada al frente que recorre el entorno
    M = dpar('neck_01') @ A['neck_01']
    N['neck_01'] = rot_about(M, pos(M), rot('Z', look * 0.4) @ rot('X', 3))
    M = dpar('head') @ A['head']
    hq = (N['neck_01'].to_quaternion() @ A['neck_01'].to_quaternion().inverted()).inverted()
    up = rot('Z', look * 0.6 - 4) @ rot('X', -4 + 1.5 * math.sin(TAU * 2 * t + 1)) @ rot('Y', 2 * math.sin(TAU * t))
    N['head'] = Matrix.Translation(pos(M)) @ (up @ A['head'].to_3x3()).to_4x4()
    # piernas: pies fijos en el suelo, la izquierda algo adelantada y abierta, rodillas sueltas
    feet = {'r': Vector((-0.115, pos(A['foot_r']).y + 0.01, pos(A['foot_r']).z)), 'l': Vector((0.14, pos(A['foot_l']).y - 0.08, pos(A['foot_l']).z))}
    turn = {'r': -4, 'l': 12}
    for s in 'lr':
        Mt = dpar('thigh_' + s) @ A['thigh_' + s]
        h = pos(Mt); a = feet[s]
        k = solve2(h, a, L('thigh_' + s, 'calf_' + s), L('calf_' + s, 'foot_' + s), (h + a) / 2 + Vector((0, -0.3, 0)))
        N['thigh_' + s] = align(Mt, k - h, h)
        Mc = (N['thigh_' + s] @ A['thigh_' + s].inverted()) @ A['calf_' + s]
        N['calf_' + s] = align(Mc, a - k, k)
        N['foot_' + s] = Matrix.Translation(a) @ (rot('Z', turn[s]) @ A['foot_' + s].to_3x3()).to_4x4()
    # brazo derecho: mano sobre el manillar
    Mu = dpar('upperarm_r') @ A['upperarm_r']; sh = pos(Mu)
    gw = grip_arm
    wrist = gw + Vector((-0.045, 0.035, 0.035))                       # por detrás y encima del tubo
    e = solve2(sh, wrist, L('upperarm_r', 'lowerarm_r'), L('lowerarm_r', 'hand_r'), (sh + wrist) / 2 + Vector((-0.12, 0.12, 0)))
    N['upperarm_r'] = align(Mu, e - sh, sh)
    Ml = (N['upperarm_r'] @ A['upperarm_r'].inverted()) @ A['lowerarm_r']
    N['lowerarm_r'] = align(Ml, wrist - e, e)
    Mh = (N['lowerarm_r'] @ A['lowerarm_r'].inverted()) @ A['hand_r']
    d = (gw - wrist); d.z -= 0.01
    N['hand_r'] = align(Mh, d, wrist)
    # brazo izquierdo: suelto junto al muslo, se mece con el peso
    Mu = dpar('upperarm_l') @ A['upperarm_l']; sh = pos(Mu)
    wrist = sh + Vector((0.07, -0.07 + 0.015 * sway, -0.5))
    e = solve2(sh, wrist, L('upperarm_l', 'lowerarm_l'), L('lowerarm_l', 'hand_l'), (sh + wrist) / 2 + Vector((0.03, 0.12, 0)))
    N['upperarm_l'] = align(Mu, e - sh, sh)
    Ml = (N['upperarm_l'] @ A['upperarm_l'].inverted()) @ A['lowerarm_l']
    N['lowerarm_l'] = align(Ml, wrist - e, e)
    Mh = (N['lowerarm_l'] @ A['lowerarm_l'].inverted()) @ A['hand_l']
    N['hand_l'] = align(Mh, (wrist - e).normalized() + Vector((0.0, -0.15, 0)), wrist)
    NEW[f] = N

# a fotogramas
KEYS = range(0, FR + 1, 2)
for f in KEYS:
    N = NEW[f]
    for n, Mn in N.items():
        b = rig.data.bones[n]
        if b.parent:
            Mp = N.get(b.parent.name, A[b.parent.name])
            basis = (b.parent.matrix_local.inverted() @ b.matrix_local).inverted() @ (Mp.inverted() @ Mn)
        else:
            basis = b.matrix_local.inverted() @ Mn
        loc, rq, _ = basis.decompose()
        PB[n].location = loc; PB[n].rotation_quaternion = rq
        PB[n].keyframe_insert('location', frame=f); PB[n].keyframe_insert('rotation_quaternion', frame=f)
    for n in FINGERS:
        k = 1.0 if n.endswith('_r') else 0.35
        PB[n].rotation_quaternion = Quaternion().slerp(grip_q[n], k)
        PB[n].keyframe_insert('rotation_quaternion', frame=f)
    rig.keyframe_insert('location', frame=f); rig.keyframe_insert('rotation_euler', frame=f)
act = rig.animation_data.action
act.name = 'menu'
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
for fc in cb.fcurves: fc.update()
sc.frame_start, sc.frame_end = 0, FR
sc.render.fps = FPS

if '--preview' in ARGS:                          # para revisar: guarda el .blend completo
    bpy.ops.wm.save_as_mainfile(filepath=DST.replace('.glb', '.blend'))
# solo el esqueleto y su animación nueva
for a in list(bpy.data.actions):
    if a != act: bpy.data.actions.remove(a)
for o in list(bpy.data.objects):
    if o is not rig: bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.export_scene.gltf(filepath=DST, export_format='GLB', export_animations=True, export_animation_mode='ACTIONS',
                          export_skins=True, export_apply=False, export_yup=True, export_def_bones=False,
                          export_optimize_animation_size=False, export_force_sampling=True, export_frame_step=2)
print('DONE', DST)

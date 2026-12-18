# Saca de los .blend de Mesh2Motion (CC0, github.com/Mesh2Motion/mesh2motion-assets) las matrices de los huesos
# de cada animación, en el espacio del mundo de Blender, y las guarda en tools/mocap/mesh2motion/clips.npz.
# Uso: python crowd_clips.py -- <carpeta mesh2motion-assets>
# El esqueleto de Mesh2Motion usa los mismos nombres de huesos que nuestro ciclista MPFB (pelvis, spine_01, upperarm_l...).
import bpy, sys, os, numpy as np
ROOT = sys.argv[-1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mocap', 'mesh2motion', 'clips.npz')
BONES = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head',
         'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
         'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r']
# nombre de la animación -> (archivo, tipo: captura real o animada a mano)
CLIPS = {
  'cheer2': ('motion-capture/animations/human/animation-human-cheer-two-arms.blend', 'mocap'),
  'cheer1': ('motion-capture/animations/human/animation-human-cheer-one-arms.blend', 'mocap'),
  'give':   ('motion-capture/animations/human/animation-human-help-one-arm.blend', 'mocap'),
  'clap':   ('rigs/human/emotes/animation-human-clapping.blend', 'keyframe'),
  'wave':   ('rigs/human/emotes/animation-human-greeting.blend', 'keyframe'),
  'idle':   ('rigs/human/idles/animation-human-idle-a.blend', 'keyframe'),
  'idle2':  ('rigs/human/idles/animation-human-idle-subtle.blend', 'keyframe'),
  'arms':   ('rigs/human/idles/animation-human-idle-foldarms.blend', 'keyframe'),
  'walk':   ('rigs/human/locomotion/animation-human-walk-relaxed.blend', 'keyframe'),
  'crouch': ('rigs/human/idles/animation-human-crouch-idle.blend', 'keyframe'),
}
data = {}
for name, (rel, kind) in CLIPS.items():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(ROOT, rel))
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    sc = bpy.context.scene
    act = arm.animation_data.action
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    rest = np.array([np.array(arm.matrix_world @ arm.data.bones[b].matrix_local) for b in BONES])
    fr = []
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        fr.append([np.array(arm.matrix_world @ arm.pose.bones[b].matrix) for b in BONES])
    data[name] = np.array(fr, dtype=np.float32)
    data[name + '__rest'] = rest.astype(np.float32)
    data[name + '__fps'] = np.array([sc.render.fps / sc.render.fps_base])
    print(name, kind, f1 - f0 + 1, 'fotogramas a', sc.render.fps)
np.savez_compressed(OUT, bones=np.array(BONES), **data)
print('->', OUT, os.path.getsize(OUT))

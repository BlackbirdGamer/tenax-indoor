# Textura de teja árabe vista desde arriba (Blender), repetible cada 2 m x 2 m. Blanca con sombreado:
# el color de cada tejado se multiplica en la app.
# Uso: blender --background --python tools/build_roof_tiles.py
import bpy, bmesh, math, os, random
from mathutils import Vector
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'textures')
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
m = bpy.data.materials.new('t'); m.use_nodes = True
m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (1, 1, 1, 1)
m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.8
P = 2.0; COLS = 8; ROWS = 5
random.seed(3)
for r in range(-1, ROWS + 1):
    for c in range(-1, COLS + 1):
        for up in (0, 1):   # canal (cóncava, abajo) y cobija (convexa, arriba)
            x = (c + (0.5 if up else 0)) * P / COLS
            y = r * P / ROWS
            rad = P / COLS * 0.34
            bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=rad * 1.15, radius2=rad * 0.8, depth=P / ROWS * 1.08, location=(x, y + P / ROWS / 2, 0.0 if not up else 0.035),
                                                rotation=(math.pi / 2, 0, 0))
            o = bpy.context.object
            o.scale = (1, 0.55 if up else 0.35, 1)
            o.rotation_euler[0] += (random.random() - 0.5) * 0.04 + 0.06
            o.data.materials.append(m)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
cam.data.type = 'ORTHO'; cam.data.ortho_scale = P; cam.location = (P / 2, P / 2, 5); sc.camera = cam
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun)
sun.rotation_euler = (math.radians(20), math.radians(60), 0); sun.data.energy = 3.0
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.25
sc.render.engine = 'BLENDER_EEVEE'; sc.view_settings.view_transform = 'Standard'
sc.render.resolution_x = sc.render.resolution_y = 256
raw = os.path.join(OUT, '_roof_raw.png'); sc.render.filepath = raw
bpy.ops.render.render(write_still=True)
import numpy as np
img = bpy.data.images.load(raw)
px = np.array(img.pixels[:], dtype=np.float32).reshape(256, 256, 4)
ref = np.percentile(px[..., :3].mean(2), 99.5)
px[..., :3] = np.clip(px[..., :3] / ref, 0, 1)
out = bpy.data.images.new('roof', 256, 256); out.pixels[:] = px.ravel()
out.filepath_raw = os.path.join(OUT, 'roof_tiles.png'); out.file_format = 'PNG'; out.save()
os.remove(raw)
print('DONE', ref)

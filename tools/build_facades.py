# Atlas de fachadas para el modo cartoon (Blender): 4 columnas x 2 filas de "módulos" de 3,2 m x 3,0 m.
# Fila de abajo = planta baja (puerta, reja, tienda, cochera); fila de arriba = plantas altas
# (contraventanas, balcón con baranda de forja, ventana con reja, ventana sencilla).
# La pared es blanca: el color de cada edificio se multiplica en la app.
# Uso: blender --background --python tools/build_facades.py
import bpy, bmesh, math, os
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'textures')
os.makedirs(OUT, exist_ok=True)
BW, BH = 3.2, 3.0
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def mat(name, hexc, rough=0.7, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*[(int(hexc[i:i+2], 16) / 255) ** 2.2 for i in (1, 3, 5)], 1)
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    return m
M = dict(wall=mat('wall', '#ffffff', 0.95), glass=mat('glass', '#3d4a58', 0.15, 0.3), frame=mat('frame', '#f4f2ee', 0.5),
         green=mat('green', '#2f6b4a', 0.6), brown=mat('brown', '#6b4428', 0.7), iron=mat('iron', '#1c1c1e', 0.5, 0.6),
         stone=mat('stone', '#cdbb98', 0.9), plinth=mat('plinth', '#9a9188', 0.9), wood=mat('wood', '#5a3a22', 0.75),
         shop=mat('shop', '#2a3a44', 0.1, 0.4), awning=mat('awning', '#2f6b4a', 0.8), metaldoor=mat('metaldoor', '#7b8288', 0.5, 0.4),
         pot=mat('pot', '#b0552f', 0.8), plant=mat('plant', '#3f7a35', 0.9), sill=mat('sill', '#e0d6c4', 0.8))

def cube(c, s, m, name='c'):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * s[0], v.co.y * s[1], v.co.z * s[2])) + Vector(c)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); me.materials.append(M[m]); return o

def cyl(c, r, h, m, axis='Z', seg=8):
    bpy.ops.mesh.primitive_cylinder_add(vertices=seg, radius=r, depth=h, location=c,
                                        rotation=(0, math.pi / 2, 0) if axis == 'X' else (math.pi / 2, 0, 0) if axis == 'Y' else (0, 0, 0))
    o = bpy.context.object; o.data.materials.append(M[m]); return o

# ejes: x a lo ancho de la fachada, z arriba, y hacia fuera es -y (la cámara mira desde -y)
def window(x0, z0, w, h, shutters=None, sill=True, depth=0.12):
    cube((x0, 0.02, z0 + h / 2), (w, 0.04, h), 'glass')
    t = 0.07
    for (cx, cz, sx, sz) in ((x0, z0 + h - t / 2, w + 2 * t, t), (x0, z0 + t / 2, w + 2 * t, t), (x0 - w / 2 - t / 2, z0 + h / 2, t, h), (x0 + w / 2 + t / 2, z0 + h / 2, t, h)):
        cube((cx, -0.02, cz), (sx, 0.06, sz), 'frame')
    cube((x0, -0.01, z0 + h * 0.6), (w, 0.03, 0.04), 'frame')
    cube((x0, -0.01, z0 + h / 2), (0.04, 0.03, h), 'frame')
    if sill: cube((x0, -0.08, z0 - 0.05), (w + 0.3, 0.18, 0.08), 'sill')
    if shutters:
        for sx in (-1, 1):
            sh = cube((x0 + sx * (w / 2 + t + w / 4), -0.06, z0 + h / 2), (w / 2, 0.04, h), shutters)
            for k in range(6):
                cube((x0 + sx * (w / 2 + t + w / 4), -0.085, z0 + 0.15 + k * (h - 0.3) / 5), (w / 2 - 0.08, 0.01, 0.03), 'frame' if shutters == 'brown' else 'green')

def reja(x0, z0, w, h, depth=0.18):
    for k in range(int(w / 0.12) + 1):
        cyl((x0 - w / 2 + k * w / int(w / 0.12), -depth, z0 + h / 2), 0.012, h, 'iron')
    for zz in (z0, z0 + h, z0 + h * 0.5):
        cube((x0, -depth, zz), (w + 0.05, 0.025, 0.03), 'iron')
    for sx in (-1, 1):
        for zz in (z0, z0 + h):
            cube((x0 + sx * w / 2, -depth / 2, zz), (0.03, depth, 0.03), 'iron')

def balcony(x0, z0, w):
    cube((x0, -0.25, z0 - 0.06), (w + 0.4, 0.5, 0.1), 'sill')
    reja(x0, z0, w + 0.3, 0.95, 0.48)
    for sx in (-1, 1):
        cyl((x0 + sx * (w / 2 + 0.05), -0.45, z0 + 0.15), 0.1, 0.2, 'pot'); cube((x0 + sx * (w / 2 + 0.05), -0.45, z0 + 0.32), (0.22, 0.22, 0.18), 'plant')

# muro de fondo
cube((2 * BW, 0.15, BH), (4 * BW, 0.3, 2 * BH), 'wall', 'muro')
# --- fila de abajo (planta baja), z de 0 a 3
for col in range(4):
    x = col * BW + BW / 2
    cube((x, -0.03, 0.3), (BW + 0.01, 0.06, 0.6), 'plinth')     # zócalo
    if col == 0:   # puerta de madera con marco de piedra
        cube((x, 0.0, 1.15), (1.1, 0.05, 2.3), 'wood')
        for k in range(3): cube((x, -0.03, 0.45 + k * 0.7), (0.9, 0.02, 0.5), 'brown')
        cube((x - 0.66, -0.05, 1.2), (0.22, 0.1, 2.4), 'stone'); cube((x + 0.66, -0.05, 1.2), (0.22, 0.1, 2.4), 'stone'); cube((x, -0.05, 2.45), (1.54, 0.12, 0.25), 'stone')
        cyl((x + 0.3, -0.06, 1.15), 0.03, 0.04, 'iron', 'Y')
    elif col == 1:  # ventana con reja saliente
        window(x, 0.95, 1.0, 1.35, None, sill=True)
        reja(x, 0.9, 1.2, 1.5, 0.2)
    elif col == 2:  # tienda con escaparate y toldo
        cube((x, 0.02, 1.2), (2.4, 0.04, 2.1), 'shop')
        cube((x, -0.04, 2.3), (2.6, 0.08, 0.12), 'frame'); cube((x - 1.25, -0.04, 1.2), (0.1, 0.08, 2.2), 'frame'); cube((x + 1.25, -0.04, 1.2), (0.1, 0.08, 2.2), 'frame')
        cube((x + 0.45, -0.03, 1.1), (0.05, 0.05, 2.1), 'frame')
        bm = bmesh.new()
        a = [bm.verts.new((x - 1.35, 0.0, 2.7)), bm.verts.new((x + 1.35, 0.0, 2.7)), bm.verts.new((x + 1.35, -0.9, 2.35)), bm.verts.new((x - 1.35, -0.9, 2.35))]
        bm.faces.new(a); me = bpy.data.meshes.new('aw'); bm.to_mesh(me); o = bpy.data.objects.new('aw', me); sc.collection.objects.link(o); me.materials.append(M['awning'])
        for k in range(7): cube((x - 1.35 + 0.193 + k * 0.386, -0.92, 2.28), (0.19, 0.02, 0.16), 'awning' if k % 2 else 'frame')
    else:           # cochera metálica
        cube((x, 0.0, 1.15), (2.4, 0.05, 2.3), 'metaldoor')
        for k in range(12): cube((x, -0.03, 0.12 + k * 0.19), (2.4, 0.02, 0.03), 'iron')
        cube((x, -0.04, 2.38), (2.6, 0.08, 0.15), 'frame')
# --- fila de arriba (plantas altas), z de 3 a 6
for col in range(4):
    x = col * BW + BW / 2; z = BH
    if col == 0: window(x, z + 0.8, 1.0, 1.4, 'green')
    elif col == 1:
        window(x, z + 0.15, 1.0, 2.2, 'brown', sill=False)
        balcony(x, z + 0.15, 1.0)
    elif col == 2:
        window(x, z + 0.8, 1.0, 1.35, None)
        reja(x, z + 0.75, 1.2, 1.5, 0.18)
        cube((x, -0.2, z + 0.7), (1.35, 0.26, 0.06), 'iron')
    else:
        window(x, z + 0.85, 0.9, 1.25, None)
    cube((x, -0.03, z + 0.03), (BW + 0.01, 0.06, 0.06), 'sill')  # imposta entre plantas

# luz y cámara ortográfica
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 4 * BW
cam.location = (2 * BW, -20, BH); cam.rotation_euler = (math.pi / 2, 0, 0); sc.camera = cam
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun)
sun.rotation_euler = (math.radians(55), 0, math.radians(-30)); sun.data.energy = 2.2; sun.data.angle = math.radians(6)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.55
sc.render.engine = 'BLENDER_EEVEE'
sc.view_settings.view_transform = 'Standard'
sc.render.resolution_x, sc.render.resolution_y = 1024, 480
sc.render.film_transparent = False
sc.render.image_settings.file_format = 'PNG'
raw = os.path.join(OUT, '_facades_raw.png')
sc.render.filepath = raw
bpy.ops.render.render(write_still=True)

# normalizar: la pared lisa pasa a blanco puro (el color lo pone cada edificio)
import numpy as np
img = bpy.data.images.load(raw)
px = np.array(img.pixels[:], dtype=np.float32).reshape(480, 1024, 4)
wall = px[470:478, 5:60, :3].reshape(-1, 3).mean(0)   # zona lisa de la planta alta (arriba a la izquierda en la imagen = fila de arriba)
wall = px[440:470, 10:40, :3].reshape(-1, 3).mean(0)
print('WALL', wall)
px[..., :3] = np.clip(px[..., :3] / np.maximum(wall, 1e-3), 0, 1)
out = bpy.data.images.new('facades', 1024, 480)
out.pixels[:] = px.ravel()
out.filepath_raw = os.path.join(OUT, 'facades.png'); out.file_format = 'PNG'; out.save()
os.remove(raw)
print('DONE')

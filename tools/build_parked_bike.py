# Bici parada (sin ciclista) para el público: ciclistas que se paran a hacerse fotos (DEPARTAMENTO de Diseño, 19-dic).
# Sale de la MISMA bici del ciclista de la app (models/ciclista2_{montana,carretera}.glb), simplificada para que
# quepan muchas en pantalla y en el móvil. Las bielas quedan horizontales y los pedales en su sitio.
# Salida: models/bici_parada.glb con 4 mallas: {mtb|road}_frame (el cuadro: lo colorea cada persona) y
# {mtb|road}_rest (lo demás, con sus colores en COLOR_0). Bici mirando a -z (como la gente de crowd.js), ruedas en y = 0.
# Uso: python tools/build_parked_bike.py   (bpy de pip; se puede volver a lanzar sin problema)
import bpy, bmesh, os, math
from mathutils import Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
M = lambda f: os.path.join(os.path.dirname(HERE), 'models', f)
SRC = {'mtb': 'ciclista2_montana.glb', 'road': 'ciclista2_carretera.glb'}
BIKE = {'bike', 'crank', 'pedal_L', 'pedal_R', 'wheel_front', 'wheel_rear'}
FRAME_MATS = {'bike_frame'}
TRIS = {'frame': 700, 'rest': 1600, 'wheels': 2000}  # triángulos por bici. Las ruedas se simplifican aparte: si van con lo
# demás se comen el presupuesto y el manillar de carretera queda hecho un ovillo (crítica del 19-dic)


def mat_color(m):
    if m and m.use_nodes:
        for n in m.node_tree.nodes:
            if n.type == 'BSDF_PRINCIPLED':
                c = n.inputs['Base Color'].default_value
                return (c[0], c[1], c[2])
    return (0.5, 0.5, 0.5)


def build(kind):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=M(SRC[kind]))
    objs = [o for o in bpy.data.objects if o.type == 'MESH' and o.name in BIKE]
    parts = {'frame': [], 'rest': [], 'wheels': []}
    for o in objs:
        me = o.data.copy()
        me.transform(o.matrix_world)
        bm = bmesh.new(); bm.from_mesh(me)
        col = bm.loops.layers.color.new('col')
        cols = [mat_color(m) for m in me.materials] or [(0.5, 0.5, 0.5)]
        names = [m.name if m else '' for m in me.materials]
        isw = o.name.startswith('wheel')
        for key in parts:
            if (key == 'wheels') != isw:
                continue
            b2 = bm.copy()
            kill = [] if isw else [f for f in b2.faces if (names[f.material_index] in FRAME_MATS if names else False) != (key == 'frame')]
            bmesh.ops.delete(b2, geom=kill, context='FACES')
            c2 = b2.loops.layers.color['col']
            for f in b2.faces:
                c = cols[f.material_index] if f.material_index < len(cols) else (0.5, 0.5, 0.5)
                for l in f.loops:
                    l[c2] = (1, 1, 1, 1) if key == 'frame' else (*c, 1)
            if b2.faces:
                m2 = bpy.data.meshes.new(key); b2.to_mesh(m2)
                parts[key].append(m2)
            b2.free()
        bm.free()
    out = []
    for key, meshes in parts.items():
        bm = bmesh.new()
        for m2 in meshes:
            bm.from_mesh(m2)
        me = bpy.data.meshes.new(f'{kind}_{key}'); bm.to_mesh(me); bm.free()
        o = bpy.data.objects.new(f'{kind}_{key}', me); bpy.context.collection.objects.link(o)
        bmesh_weld(o)
        n = sum(len(p.vertices) - 2 for p in me.polygons)
        if n > TRIS[key]:
            md = o.modifiers.new('d', 'DECIMATE'); md.ratio = TRIS[key] / n; md.use_collapse_triangulate = True
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier='d')
        # Blender: delante -y. Se gira 180° para que en three.js mire a -z (glTF: delante +z al exportar)
        me.transform(Matrix.Rotation(math.pi, 4, 'Z'))
        print(kind, key, n, '->', sum(len(p.vertices) - 2 for p in me.polygons), 'triángulos')
        out.append(o)
    # las ruedas van en la misma malla que el resto (una sola malla instanciada)
    rest = next(o for o in out if o.name.endswith('_rest')); wh = next(o for o in out if o.name.endswith('_wheels'))
    for x in bpy.context.view_layer.objects:
        x.select_set(x in (rest, wh))
    bpy.context.view_layer.objects.active = rest
    bpy.ops.object.join()
    return [o for o in bpy.data.objects if o.name in (kind + '_frame', kind + '_rest')]


def bmesh_weld(o):
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(o.data); bm.free()


def grab(o):
    """Copia en listas (vértices, caras, color por esquina): los datos de Blender se pierden al reiniciar la escena."""
    me = o.data
    col = me.color_attributes[0] if me.color_attributes else None
    loops = [tuple(col.data[l].color) for p in me.polygons for l in p.loop_indices] if col else None
    return o.name, [tuple(v.co) for v in me.vertices], [tuple(p.vertices) for p in me.polygons], loops, col.domain if col else None


keep = []
for kind in SRC:
    keep += [grab(o) for o in build(kind)]
bpy.ops.wm.read_factory_settings(use_empty=True)
for name, V, F, C, dom in keep:
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); me.update()
    if C:
        ca = me.color_attributes.new('col', 'FLOAT_COLOR', 'CORNER')
        for i, c in enumerate(C):
            ca.data[i].color = c
    me.validate(); me.update()  # después de los colores: validate puede quitar caras repetidas
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
for m in list(bpy.data.materials):
    bpy.data.materials.remove(m)
bpy.ops.export_scene.gltf(filepath=M('bici_parada.glb'), export_format='GLB', export_materials='NONE',
                          export_attributes=True, export_vertex_color='ACTIVE', export_normals=True, export_texcoords=False)
print('->', M('bici_parada.glb'), os.path.getsize(M('bici_parada.glb')))

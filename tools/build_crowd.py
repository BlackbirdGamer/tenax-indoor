# Público y gente de los avituallamientos (DEPARTAMENTO de Diseño).
# Genera models/publico.bin: cuerpos ligeros (hombre y mujer, 2 niveles de detalle) hechos con el MISMO cuerpo MPFB
# del ciclista y su ropa de calle, más las animaciones de Mesh2Motion (CC0) pasadas a nuestro esqueleto.
#
# Uso (bpy de pip en el contenedor):
#   python tools/crowd_clips.py -- <mesh2motion-assets>      (solo si cambian las animaciones; deja clips.npz)
#   python tools/build_crowd.py
#
# Formato de publico.bin (lo lee js/crowd.js):
#   u32 largo del JSON, JSON (con espacios hasta múltiplo de 4), datos binarios.
#   JSON: fps, bones, clips {nombre: [primer fotograma, nº fotogramas]}, frames (por cuerpo), hand (palma derecha en reposo),
#         bodies {hombre|mujer: {frame0, lods: [{n, tris, pos, nrm, ski, skw, reg, idx}]}} con desplazamientos en bytes.
#   Huesos: textura de medias (half float) de 3 vec4 por hueso (matriz de piel 3x4 por filas), una fila por fotograma.
#   Ejes ya en three.js, persona mirando hacia -z, pies en y = 0.
# Regiones (reg[0]): 0 piel, 1 prenda de arriba, 2 remates de arriba, 3 pantalón, 4 remates del pantalón,
#   5 zapatilla, 6 suela, 7 pelo, 8 ojos, 9 calcetín, 10 piel bajo la manga, 11 piel bajo la pernera.
# Ciclistas parados (meta.kit, 19-dic): el mismo cuerpo SIN ropa de calle, con el maillot y el culote del ciclista de la app
#   (las zonas de kit_mask.png pasan a ser prendas: 1-5 maillot -> 1, 6 culote -> 3, 7 y guantes
#   -> 4) y sus zapatillas de ciclismo. Comparte esqueleto y animaciones con el cuerpo de calle del mismo sexo. reg[1]: en la piel, sombreado (128 = 1); en mangas y perneras,
#   128 + distancia al corte (por encima de 128 se quita en manga corta o pantalón corto).
import bpy, bmesh, os, sys, json, math, struct
import numpy as np
from mathutils import Vector, Matrix, Quaternion
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
M = lambda f: os.path.join(REPO, 'models', f)
OUT = M('publico.bin')
FPS = 24
CLIPS = ['cheer2', 'cheer1', 'give', 'clap', 'wave', 'idle', 'idle2', 'arms', 'walk', 'offer', 'photo', 'photok', 'umbrella']
# umbrella: de pie con el paraguas en la mano derecha (idle2 con el brazo derecho doblado hacia arriba)
# photo / photok: fotógrafo de pie (idle2) o agachado (crouch) con la cámara en la cara, brazos hechos aquí
# offer: tiende algo a la carretera con la mano derecha (idle2 con el brazo derecho adelantado, hecho aquí)
LOOP_BLEND = {'walk': 0.0}  # segundos de fundido al final para que la animación se repita sin salto (por defecto 0,4)
SEX = {'hombre': ('ciclista2_carretera.glb', 'calle_carretera.glb', 'hoodie'),
       'mujer': ('ciclista2_carretera_mujer.glb', 'calle_carretera_mujer.glb', 'jacket')}
# triángulos por pieza en el nivel cercano; el lejano es ~1/5
BUDGET = {'skin': 1500, 'hair': 260, 'top': 1500, 'trim': 160, 'pants': 600, 'ptrim': 120, 'shoes': 240, 'sole': 90,
          'sock': 60, 'eye': 24, 'brow': 24}
FAR = 0.2
# direcciones de los huesos del fotógrafo (ejes de Blender: delante -y, derecha -x, arriba +z)
PH = dict(ur=(-0.55, -0.35, -0.76), lr=(0.42, -0.42, 0.80), hr=(0.55, -0.70, 0.45),
          ul=(0.25, -0.45, -0.86), ll=(-0.30, -0.80, 0.52), hl=(-0.45, -0.85, 0.25))
HIDDEN = set(range(1, 8)) | {12}  # maillot, culote y pie dentro de la zapatilla: quedan bajo la ropa
SOCK = {10, 11, 13}
REG = {'skin': 0, 'top': 1, 'trim': 2, 'pants': 3, 'ptrim': 4, 'shoes': 5, 'sole': 6, 'hair': 7, 'brow': 7, 'eye': 8, 'sock': 9}
CLOTH = {'street_top': 'top', 'street_rib': 'trim', 'street_cord': 'trim',
         'street_jacket': 'top', 'street_jrib': 'trim', 'street_zip': 'trim', 'street_jstripe': 'trim', 'street_jstripe2': 'trim',
         'street_pants': 'pants', 'street_prib': 'ptrim', 'street_stripe': 'ptrim', 'street_stripe2': 'ptrim',
         'street_shoes': 'shoes', 'street_sole': 'sole'}
GROUPS = {'hoodie': {'street_top', 'street_rib', 'street_cord'},
          'jacket': {'street_jacket', 'street_jrib', 'street_zip', 'street_jstripe', 'street_jstripe2'}}

npz = np.load(os.path.join(HERE, 'mocap', 'mesh2motion', 'clips.npz'))
BONES = [str(b) for b in npz['bones']]
FINGER = lambda n: n.split('_')[0] in ('index', 'middle', 'pinky', 'ring', 'thumb')
PARENT = {'pelvis': None, 'spine_01': 'pelvis', 'spine_02': 'spine_01', 'spine_03': 'spine_02', 'neck_01': 'spine_03',
          'head': 'neck_01', 'clavicle_l': 'spine_03', 'upperarm_l': 'clavicle_l', 'lowerarm_l': 'upperarm_l',
          'hand_l': 'lowerarm_l', 'clavicle_r': 'spine_03', 'upperarm_r': 'clavicle_r', 'lowerarm_r': 'upperarm_r',
          'hand_r': 'lowerarm_r', 'thigh_l': 'pelvis', 'calf_l': 'thigh_l', 'foot_l': 'calf_l', 'ball_l': 'foot_l',
          'thigh_r': 'pelvis', 'calf_r': 'thigh_r', 'foot_r': 'calf_r', 'ball_r': 'foot_r'}
# Blender (x, y, z; delante -y) -> three.js mirando a -z: (-x, z, y)
C3 = np.array([[-1, 0, 0, 0], [0, 0, 1, 0], [0, 1, 0, 0], [0, 0, 0, 1]], dtype=np.float64)


def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def imp(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def mask_img():
    im = np.array(Image.open(M('kit_mask.png')).convert('RGB'))[..., 0].astype(np.int32)
    return (im + 8) // 16


def skin_tex(obj):
    for m in obj.data.materials:
        if m and m.name == 'rider_skin':
            for n in m.node_tree.nodes:
                if n.type == 'TEX_IMAGE' and n.image:
                    im = n.image; S = im.size
                    return np.array(im.pixels[:], dtype=np.float32).reshape(S[1], S[0], 4)[::-1]
    return None


def split_by(obj, keyfn):
    """Separa obj en objetos por la clave de cada cara (keyfn(bm, face) -> nombre o None para borrar)."""
    out = {}
    keys = {}
    bm = bmesh.new(); bm.from_mesh(obj.data)
    uv = bm.loops.layers.uv.active
    for f in bm.faces:
        keys[f.index] = keyfn(f, uv)
    bm.free()
    for k in set(keys.values()):
        if k is None:
            continue
        o = obj.copy(); o.data = obj.data.copy(); bpy.context.collection.objects.link(o)
        bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if keys[f.index] != k], context='FACES')
        bm.to_mesh(o.data); bm.free()
        out[k] = o
    return out


def weld(o, dist=1e-5):
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    bm.to_mesh(o.data); bm.free()


def decimate(o, tris):
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n <= tris:
        return
    md = o.modifiers.new('dec', 'DECIMATE'); md.ratio = max(0.02, tris / n); md.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = o
    for x in bpy.context.view_layer.objects:
        x.select_set(x is o)
    bpy.ops.object.modifier_apply(modifier='dec')


def tri_count(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


KIT_REG = {1: 'top', 2: 'top', 3: 'top', 4: 'top', 5: 'top',  # los dibujos del maillot (2-5) al simplificar salían a manchas: todo de un color
           6: 'pants', 7: 'ptrim', 8: 'ptrim', 9: 'ptrim'}
KIT_SHOES = {'kit_shoes': 'shoes', 'kit_sole': 'sole'}


def build_body(sex, kit=False):
    rider, calle, topkind = SEX[sex]
    clean()
    objs = imp(M(rider))
    arm = next(o for o in objs if o.type == 'ARMATURE')
    arm.data.pose_position = 'REST'
    body = next(o for o in objs if o.type == 'MESH' and any(m and m.name == 'rider_skin' for m in o.data.materials))
    brow = next((o for o in objs if o.type == 'MESH' and 'eyebrow' in o.name), None)
    tex = skin_tex(body)
    mask = mask_img(); MH, MW = mask.shape
    skin_i = [i for i, m in enumerate(body.data.materials) if m and m.name == 'rider_skin'][0]

    def body_key(f, uv):
        if f.material_index != skin_i:
            return None
        c = sum((l[uv].uv for l in f.loops), Vector((0, 0))) / len(f.loops)
        u, v = c.x % 1, c.y % 1
        r = mask[min(MH - 1, int((1 - v) * MH)), min(MW - 1, int(u * MW))]
        if kit and r in KIT_REG:
            return KIT_REG[r]
        if kit and r == 12:
            return None  # pie dentro de la zapatilla
        if r in HIDDEN:
            return None
        if 0.012 < u < 0.151 and 0.367 < v < 0.453:  # globos oculares (y 0,547-0,633 en la imagen de arriba abajo)
            return 'eye'
        return 'sock' if r in SOCK else 'skin'

    # sombreado de la piel (ojos, labios, cejas pintadas): luminancia del pixel / mediana de la piel
    shade_of = {}
    if tex is not None:
        TH, TW = tex.shape[:2]
        lum = tex[..., 0] * 0.3 + tex[..., 1] * 0.59 + tex[..., 2] * 0.11
        med = float(np.median(lum[mask == 0])) if (mask == 0).any() else float(np.median(lum))
        uvl = body.data.uv_layers.active.data
        acc = {}
        for p in body.data.polygons:
            for li in p.loop_indices:
                u, v = uvl[li].uv
                L = lum[min(TH - 1, int((1 - v % 1) * TH)), min(TW - 1, int(u % 1 * TW))] / max(1e-3, med)
                vi = body.data.loops[li].vertex_index
                acc.setdefault(vi, []).append(L)
        shade_of = {vi: float(np.clip(np.mean(a), 0.45, 1.25)) for vi, a in acc.items()}
    sh = body.data.attributes.new('shade', 'FLOAT', 'POINT')
    for vi in range(len(body.data.vertices)):
        sh.data[vi].value = shade_of.get(vi, 1.0)

    # hasta dónde llega por dentro el maillot (manga) y el culote: la manga corta y el pantalón corto se cortan
    # un poco más allá, para que nunca se vea un hueco en el cuerpo
    B = lambda n: arm.matrix_world @ arm.data.bones[n].head_local
    geo = {sd: dict(S=B('upperarm_' + sd), E=B('lowerarm_' + sd), K=B('calf_' + sd), Hp=B('thigh_' + sd)) for sd in 'lr'}
    gname = {g.index: g.name for g in body.vertex_groups}
    uvl = body.data.uv_layers.active.data
    tS, vP = 0.0, 1.0
    for pl in body.data.polygons:
        if pl.material_index != skin_i:
            continue
        u = sum(uvl[li].uv.x for li in pl.loop_indices) / pl.loop_total % 1
        v = sum(uvl[li].uv.y for li in pl.loop_indices) / pl.loop_total % 1
        if mask[min(MH - 1, int((1 - v) * MH)), min(MW - 1, int(u * MW))] not in HIDDEN:
            continue
        w = {}
        for vi in pl.vertices:
            for ge in body.data.vertices[vi].groups:
                n = gname.get(ge.group, ''); w[n] = w.get(n, 0) + ge.weight
        dom = max(w, key=w.get) if w else ''
        c = body.matrix_world @ pl.center
        if dom.startswith('upperarm_'):
            tS = max(tS, arm_t(c, geo[dom[-1]]))
        elif dom.startswith('thigh_'):
            vP = min(vP, leg_v(c, geo[dom[-1]]))
    cut = dict(geo=geo, tS=tS + 0.05, vP=vP - 0.05)
    if kit:
        cut.update(tS=10.0, vP=-10.0)  # nada se corta ni se mete hacia dentro: el maillot y el culote son la propia piel
    print('  manga del maillot hasta', round(tS, 2), '· culote hasta', round(vP, 2))
    parts = split_by(body, body_key)

    # pelo: piel de la cabeza por encima de la línea del pelo
    hb = arm.data.bones['head']
    Hz = (arm.matrix_world @ hb.head_local).z
    sk = parts['skin']
    vs = [sk.matrix_world @ v.co for v in sk.data.vertices]
    head = [p for p in vs if p.z > Hz]
    yc = sum(p.y for p in head) / len(head)
    top = max(p.z for p in head)
    H = top - Hz  # ~0,2 m
    longhair = sex == 'mujer'

    def hair_line(p):
        a = math.atan2(abs(p.x), -(p.y - yc))  # 0 delante, pi detrás
        front, side, back = Hz + 0.50 * H, Hz + 0.30 * H, Hz + (-0.12 if longhair else 0.02) * H
        if a < math.pi / 2:
            t = a / (math.pi / 2); return front + (side - front) * t * t
        t = (a - math.pi / 2) / (math.pi / 2); return side + (back - side) * t

    def skin_key(f, uv):
        c = sk.matrix_world @ f.calc_center_median()
        return 'hair' if c.z > hair_line(c) else 'skin'
    sp = split_by(sk, skin_key)
    bpy.data.objects.remove(sk)
    parts['skin'] = sp['skin']; parts['hair'] = sp['hair']
    hr = parts['hair']
    weld(hr)
    bm = bmesh.new(); bm.from_mesh(hr.data); bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * 0.006
    bm.to_mesh(hr.data); bm.free()
    if brow is not None:
        parts['brow'] = brow
    bpy.data.objects.remove(body)
    if kit:
        # zapatillas de ciclismo del propio ciclista (mismo esqueleto)
        for o in list(bpy.data.objects):
            if o.type != 'MESH' or o in parts.values():
                continue
            names = [m.name if m else '' for m in o.data.materials]
            for i, n in enumerate(names):
                if n not in KIT_SHOES:
                    continue
                sub = split_by(o, lambda f, uv, i=i: 'x' if f.material_index == i else None)
                if 'x' in sub:
                    parts[KIT_SHOES[n]] = sub['x']
        if longhair:
            parts['tail'] = ponytail(arm, yc, Hz, H)
        for o in parts.values():
            weld(o, 2e-5)
        return arm, parts, cut

    # ropa de calle
    cobjs = imp(M(calle))
    for o in cobjs:
        if o.type != 'MESH':
            continue
        names = [m.name if m else '' for m in o.data.materials]
        if not any(n in CLOTH for n in names):
            continue
        for i, n in enumerate(names):
            if n not in CLOTH or (n in GROUPS['hoodie'] | GROUPS['jacket'] and n not in GROUPS[topkind]):
                continue
            k = CLOTH[n]
            sub = split_by(o, lambda f, uv, i=i: 'x' if f.material_index == i else None)
            if 'x' not in sub:
                continue
            so = sub['x']
            if k in parts:
                for x in bpy.context.view_layer.objects:
                    x.select_set(x in (parts[k], so))
                bpy.context.view_layer.objects.active = parts[k]
                bpy.ops.object.join()
            else:
                parts[k] = so
    if longhair:
        parts['tail'] = ponytail(arm, yc, Hz, H)
        weld(parts['top'], 2e-5)
        smooth_chest(parts['top'], arm)

    for o in parts.values():
        weld(o, 2e-5)
    return arm, parts, cut


def arm_t(p, g):
    S, E = g['S'], g['E']; d = E - S
    return (p - S).dot(d) / d.length_squared  # 0 hombro, 1 codo


def leg_v(p, g):
    return (p.z - g['K'].z) / (g['Hp'].z - g['K'].z)  # 0 rodilla, 1 cadera


def smooth_chest(o, arm):
    """Pecho de la prenda de arriba liso (en la mujer): la tela no se pega al pecho, cae recta."""
    zN = (arm.matrix_world @ arm.data.bones['neck_01'].head_local).z
    yc = (arm.matrix_world @ arm.data.bones['pelvis'].head_local).y
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    mw = o.matrix_world
    def wgt(v):
        p = mw @ v.co
        if p.y > yc or abs(p.x) > 0.2:
            return 0.0
        z0, z1 = zN - 0.36, zN - 0.04
        if not z0 < p.z < z1:
            return 0.0
        t = (p.z - z0) / (z1 - z0)
        return min(1.0, 4 * t * (1 - t) * 1.6) * max(0.0, min(1.0, (0.2 - abs(p.x)) / 0.05))
    W = [wgt(v) for v in bm.verts]
    for _ in range(160):
        new = []
        for v, w in zip(bm.verts, W):
            if w <= 0 or not v.link_edges:
                new.append(None); continue
            avg = sum((e.other_vert(v).co for e in v.link_edges), Vector()) / len(v.link_edges)
            new.append(v.co + (avg - v.co) * 0.5 * w)
        for v, c in zip(bm.verts, new):
            if c is not None:
                v.co = c
    bm.to_mesh(o.data); bm.free()


def ponytail(arm, yc, Hz, H):
    """Coleta: un tubo que sale de la nuca y cae hacia atrás, pegado al hueso de la cabeza."""
    bm = bmesh.new()
    seg, ring = 7, 8
    base = Vector((0, yc + 0.095, Hz + 0.62 * H))
    rows = []
    for i in range(seg + 1):
        t = i / seg
        c = base + Vector((0, 0.07 * t + 0.02 * math.sin(t * 2.5), -0.19 * t))
        r = 0.036 * (1 - 0.7 * t) + 0.016 * math.sin(math.pi * min(1, t * 1.6))
        if i == 0:
            r = 0.024
        rows.append([bm.verts.new(c + Vector((r * math.cos(a), r * 0.8 * math.sin(a), 0))) for a in
                     [2 * math.pi * k / ring for k in range(ring)]])
    for i in range(seg):
        for k in range(ring):
            bm.faces.new([rows[i][k], rows[i][(k + 1) % ring], rows[i + 1][(k + 1) % ring], rows[i + 1][k]])
    tip = bm.verts.new(rows[-1][0].co * 0 + sum((v.co for v in rows[-1]), Vector()) / ring + Vector((0, 0, -0.01)))
    for k in range(ring):
        bm.faces.new([rows[-1][k], rows[-1][(k + 1) % ring], tip])
    me = bpy.data.meshes.new('tail'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('tail', me); bpy.context.collection.objects.link(o)
    g = o.vertex_groups.new(name='head')
    g.add(list(range(len(me.vertices))), 1.0, 'REPLACE')
    return o


def mesh_arrays(parts, scale_budget, cut):
    """Une las piezas (ya diezmadas) en arrays: posición, normal, huesos, pesos, región."""
    P, N, SI, SW, R, I = [], [], [], [], [], []
    base = 0
    tris = 0
    for k, o0 in parts.items():
        o = o0.copy(); o.data = o0.data.copy(); bpy.context.collection.objects.link(o)
        o.modifiers.clear()
        kk = 'hair' if k == 'tail' else k
        decimate(o, max(12, int(BUDGET.get(kk, 200) * scale_budget)))
        me = o.data
        me.calc_loop_triangles()
        bmw = o.matrix_world
        nm = bmw.to_3x3().inverted().transposed()
        gname = {g.index: g.name for g in o.vertex_groups}
        sha = me.attributes.get('shade')
        reg0 = REG['hair' if k == 'tail' else k]
        for v in me.vertices:
            p = bmw @ v.co
            n = (nm @ v.normal).normalized()
            w = {}
            for ge in v.groups:
                nme = gname.get(ge.group, '')
                if FINGER(nme):
                    nme = 'hand_' + nme[-1]
                if nme in BONES and ge.weight > 1e-4:
                    w[nme] = w.get(nme, 0) + ge.weight
            if not w:
                w = {'pelvis': 1.0}
            top4 = sorted(w.items(), key=lambda x: -x[1])[:4]
            s = sum(x[1] for x in top4)
            idx = [BONES.index(b) for b, _ in top4] + [0] * (4 - len(top4))
            ws = [x / s for _, x in top4] + [0] * (4 - len(top4))
            q = [int(round(x * 255)) for x in ws]
            q[0] += 255 - sum(q)
            dom = top4[0][0]
            b0 = dom.split('_')[0]
            reg = reg0
            # reg[1]: en la piel, el sombreado; en la ropa, 128 + lo que pasa del corte de manga corta o pantalón corto
            if k == 'skin':
                r1 = (sha.data[v.index].value if sha else 1.0) * 128
                # piel que queda bajo manga larga o pernera: se mete hacia dentro si la prenda es larga (al simplificar,
                # la tela se estrecha y la piel asomaría)
                if b0 in ('upperarm', 'lowerarm') and arm_t(p, cut['geo'][dom[-1]]) > cut['tS'] - 0.15:
                    reg = 10
                elif b0 in ('thigh', 'calf') and leg_v(p, cut['geo'][dom[-1]]) < cut['vP'] + 0.15:
                    reg = 11
            elif k in ('top', 'trim') and b0 in ('upperarm', 'lowerarm', 'hand'):
                r1 = 128 + (arm_t(p, cut['geo'][dom[-1]]) - cut['tS']) * 150
            elif k in ('pants', 'ptrim') and b0 in ('thigh', 'calf', 'foot', 'ball'):
                r1 = 128 + (cut['vP'] - leg_v(p, cut['geo'][dom[-1]])) * 150
            else:
                r1 = 128 if k == 'eye' else 0
            P.append((p.x, p.y, p.z)); N.append((n.x, n.y, n.z)); SI.append(idx); SW.append(q)
            R.append((reg, int(np.clip(r1, 0, 255))))
        for t in me.loop_triangles:
            I.append([base + t.vertices[0], base + t.vertices[1], base + t.vertices[2]])
        tris += len(me.loop_triangles)
        base += len(me.vertices)
        bpy.data.objects.remove(o)
    return dict(P=np.array(P), N=np.array(N), SI=np.array(SI, np.uint8), SW=np.array(SW, np.uint8),
                R=np.array(R, np.uint8), I=np.array(I, np.uint32), tris=tris)


def rot_between(a, b):
    a = Vector(a).normalized(); b = Vector(b).normalized()
    return np.array(a.rotation_difference(b).to_matrix())


def retarget(arm, floor):
    """Matrices de piel por fotograma (ejes de Blender) para cada animación, en nuestro esqueleto.
    Cada hueso gira como el de Mesh2Motion: Q = R_s(f) · R_s(reposo)^-1 · A, con A el giro que lleva la dirección del
    hueso en nuestro reposo (el del ciclista) a la de su reposo. La cabeza de cada hueso va pegada a su padre."""
    T = {b: np.array(arm.matrix_world @ arm.data.bones[b].matrix_local, dtype=np.float64) for b in BONES}
    h0 = {b: T[b][:3, 3] for b in BONES}
    leg_t = np.linalg.norm(T['thigh_l'][:3, 3] - T['foot_l'][:3, 3])
    out = {}
    for name in CLIPS:
        src = {'offer': 'idle2', 'photo': 'idle2', 'photok': 'crouch', 'umbrella': 'idle2'}.get(name, name)
        F = npz[src].astype(np.float64)          # (n, B, 4, 4) mundo de Mesh2Motion
        S0 = npz[src + '__rest'].astype(np.float64)
        fps = float(npz[src + '__fps'][0])
        leg_s = np.linalg.norm(S0[BONES.index('thigh_l')][:3, 3] - S0[BONES.index('foot_l')][:3, 3])
        k = leg_t / leg_s
        A = {b: rot_between(T[b][:3, 1], S0[i][:3, 1]) for i, b in enumerate(BONES)}
        S0i = {b: np.linalg.inv(S0[i][:3, :3]) for i, b in enumerate(BONES)}
        n0 = F.shape[0]
        nf = max(2, int(round((n0 - 1) / fps * FPS)))
        pel = BONES.index('pelvis')
        pmean = F[:, pel, :3, 3].mean(axis=0)

        def pose(Q, hp):
            G = {}
            for b in BONES:
                h = hp if PARENT[b] is None else (G[PARENT[b]] @ np.append(h0[b], 1))[:3]
                m = np.eye(4); m[:3, :3] = Q[b]; m[:3, 3] = h - Q[b] @ h0[b]
                G[b] = m
            return G
        frames = []
        for j in range(nf):
            x = j / nf * (n0 - 1)
            i0 = int(math.floor(x)); i1 = min(n0 - 1, i0 + 1); a = x - i0
            Q = {}
            for bi, b in enumerate(BONES):
                Ra = Matrix(F[i0, bi, :3, :3].tolist()).to_quaternion()
                Rb = Matrix(F[i1, bi, :3, :3].tolist()).to_quaternion()
                Q[b] = np.array(Ra.slerp(Rb, a).to_matrix()) @ S0i[b] @ A[b]
            if name in ('photo', 'photok'):  # cámara en la cara: codo derecho fuera, mano izquierda bajo el objetivo
                ph = 2 * math.pi * j / nf
                want = {'upperarm_r': PH['ur'], 'lowerarm_r': PH['lr'], 'hand_r': PH['hr'],
                        'upperarm_l': PH['ul'], 'lowerarm_l': PH['ll'], 'hand_l': PH['hl']}
                for b, d in want.items():
                    Q[b] = rot_between(T[b][:3, 1], d)
            if name == 'umbrella':
                ph = 2 * math.pi * j / nf
                want = {'upperarm_r': (-0.22, -0.35, -0.91), 'lowerarm_r': (-0.02, -0.78, 0.62 + 0.03 * math.sin(ph)), 'hand_r': (0.0, -0.45, 0.89)}
                for b, d in want.items():
                    Q[b] = rot_between(T[b][:3, 1], d)
            if name == 'offer':  # brazo derecho tendido hacia la carretera (delante es -y), con un leve vaivén
                ph = 2 * math.pi * j / nf
                want = {'upperarm_r': (-0.22, -0.62 - 0.05 * math.sin(ph), -0.75), 'lowerarm_r': (-0.05, -0.97, -0.12 + 0.06 * math.sin(ph)),
                        'hand_r': (-0.02, -0.98, -0.15 + 0.06 * math.sin(ph))}
                for b, d in want.items():
                    Q[b] = rot_between(T[b][:3, 1], d)
            ps = F[i0, pel, :3, 3] * (1 - a) + F[i1, pel, :3, 3] * a
            d = ps - S0[pel][:3, 3]
            if name == 'walk':  # anda en el sitio: el avance lo pone el programa
                d[:2] = ps[:2] - pmean[:2]
            frames.append((Q, h0['pelvis'] + d * k))
        bl = LOOP_BLEND.get(name, 0.4)
        nb = int(bl * FPS)
        res = []
        for j, (Q, hp) in enumerate(frames):
            if j >= nf - nb and nb > 0:
                t = (j - (nf - nb) + 1) / (nb + 1); t = t * t * (3 - 2 * t)
                Q0, hp0 = frames[0]
                Q = {b: np.array(Matrix(Q[b].tolist()).to_quaternion().slerp(Matrix(Q0[b].tolist()).to_quaternion(), t).to_matrix()) for b in BONES}
                hp = hp * (1 - t) + hp0 * t
            G = pose(Q, hp)
            res.append([G[b] for b in BONES])
        out[name] = res
        print(' ', name, nf, 'fotogramas')
    return out, T


def to3(m, floor):
    S = np.eye(4); S[2, 3] = -floor  # pies en 0
    Si = np.eye(4); Si[2, 3] = floor
    return C3 @ S @ m @ Si @ np.linalg.inv(C3)


bodies = {}
kits = {}
clips_meta = {}
mats_all = []
frame_base = 0
for sex in SEX:
    print('==', sex)
    arm, parts, cut = build_body(sex)
    floor = min((o.matrix_world @ v.co).z for k, o in parts.items() if k in ('sole', 'shoes') for v in o.data.vertices)
    lods = [mesh_arrays(parts, 1.0, cut), mesh_arrays(parts, FAR, cut)]
    anim, T = retarget(arm, floor)
    rows = []
    for name in CLIPS:
        if sex == 'hombre':
            clips_meta[name] = [len(rows), len(anim[name])]
        for fr in anim[name]:
            rows.append(np.concatenate([to3(S, floor)[:3, :].reshape(-1) for S in fr]))
    hr = T['hand_r']; palm = hr[:3, 3] + hr[:3, 1] * 0.08 + hr[:3, 2] * 0.0
    bodies[sex] = dict(lods=lods, rows=np.array(rows, np.float32), hand=[-palm[0], palm[2] - floor, palm[1]], floor=floor)
    for L in lods:
        print('  LOD', len(L['P']), 'vértices', L['tris'], 'triángulos')
    # ciclista parado: mismo esqueleto y mismo suelo (comparte las animaciones de arriba)
    karm, kparts, kcut = build_body(sex, kit=True)
    kfloor = min((o.matrix_world @ v.co).z for k, o in kparts.items() if k in ('sole', 'shoes') for v in o.data.vertices)
    print('  ciclista: suelo', round(kfloor, 4), 'frente a', round(floor, 4))
    kits[sex] = dict(lods=[mesh_arrays(kparts, 1.0, kcut), mesh_arrays(kparts, FAR, kcut)], floor=kfloor)  # pies en el suelo con su suela
    for L in kits[sex]['lods']:
        print('  LOD ciclista', len(L['P']), 'vértices', L['tris'], 'triángulos')

# --------------------------------------------------------------- escribir
blob = bytearray()


def put(arr):
    global blob
    while len(blob) % 4:
        blob += b'\0'
    off = len(blob)
    blob += arr.tobytes()
    return off


meta = dict(fps=FPS, bones=BONES, clips=clips_meta, bodies={}, kit={}, credit='Mesh2Motion (CC0)')


def put_lods(B):
    lods = []
    for L in B['lods']:
        P = np.array([(-p[0], p[2] - B['floor'], p[1]) for p in L['P']], np.float32)
        Nn = np.array([(-n[0], n[2], n[1]) for n in L['N']])
        N8 = np.clip(np.round(Nn * 127), -127, 127).astype(np.int8)
        N8 = np.concatenate([N8, np.zeros((len(N8), 1), np.int8)], axis=1)
        idx = L['I'].astype(np.uint16 if len(P) < 65536 else np.uint32)
        lods.append(dict(n=len(P), tris=int(L['tris']), pos=put(P), nrm=put(N8), ski=put(L['SI']), skw=put(L['SW']),
                         reg=put(L['R']), idx=put(idx), idx32=bool(idx.dtype == np.uint32)))
    return lods


for sex, B in bodies.items():
    lods = put_lods(B)
    rows = B['rows']
    meta['bodies'][sex] = dict(lods=lods, frames=len(rows), bones=put(rows.astype(np.float16)),
                               hand=[float(x) for x in B['hand']])
for sex, K in kits.items():
    meta['kit'][sex] = dict(lods=put_lods(K))
js = json.dumps(meta, separators=(',', ':')).encode()
while len(js) % 4:
    js += b' '
with open(OUT, 'wb') as f:
    f.write(struct.pack('<I', len(js))); f.write(js); f.write(blob)
print('->', OUT, os.path.getsize(OUT), 'bytes')

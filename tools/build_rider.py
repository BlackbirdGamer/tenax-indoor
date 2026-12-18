# Construye el ciclista realista de TENAX Indoor en Blender (con MPFB) y lo exporta a glTF.
# Uso: blender --background --python build_rider.py -- carretera|montana [preview] [mujer] [mtb]
#   mtb: ropa de montaña (camiseta suelta y pantalón corto de MakeHuman, CC0, en tools/ropa/makehuman). Sale ciclista2_<tipo>_mtb[_mujer].glb.
#   mujer: ciclista mujer (MPFB gender 0), mismo esqueleto «game_engine», UV y materiales que el hombre (la tienda vale igual).
#          Sale ciclista2_<tipo>_mujer.glb.
# Después: tools/refine_rider.py (postura, sillín, manetas y balanceo) sobre el GLB que sale de aquí.
# Ejes Blender: x lateral (+x = izquierda del ciclista), y hacia atrás (+y), z arriba. Delante = -y.
import bpy, bmesh, math, os, sys, importlib, json
from mathutils import Vector, Matrix, Euler

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['carretera']
KIND = ARGS[0]
PREVIEW = 'preview' in ARGS
WOMAN = 'mujer' in ARGS
SUF = '_mujer' if WOMAN else ''
DIAG = 'diag' in ARGS
MTB = 'mtb' in ARGS   # ropa de montaña: camiseta suelta y pantalón corto (MakeHuman, CC0) sobre el cuerpo completo
TAG = f"{KIND}_mtb{SUF}" if MTB else f"{KIND}{SUF}"
ROPA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ropa", "makehuman")
if not os.path.isdir(ROPA): ROPA = r"C:\Users\scham\Tools\ropa\makehuman"
OUT = r"C:\Users\scham\OneDrive\Escritorio\Rodillo 3D\models"
WORK = r"C:\Users\scham\Tools\rider"
D = r"C:\Users\scham\AppData\Roaming\Blender Foundation\Blender\5.2\extensions\.user\user_default\mpfb\data"
HS = importlib.import_module("bl_ext.user_default.mpfb.services.humanservice").HumanService

ROAD = KIND == 'carretera'
G = dict(
    bb=Vector((0, 0, 0.27 if ROAD else 0.31)),
    crank=0.1725 if ROAD else 0.175,
    rear=Vector((0, 0.41, 0.34 if ROAD else 0.37)),
    front=Vector((0, -0.60 if ROAD else -0.72, 0.34 if ROAD else 0.37)),
    wheelR=0.34 if ROAD else 0.37,
    hip=Vector((0, 0.165, 1.045 if ROAD else 1.085)),
    lean=58 if ROAD else 42,             # inclinación del tronco (grados desde la vertical)
    grip=Vector((0.205, -0.565, 0.95)) if ROAD else Vector((0.34, -0.56, 1.03)),
)
FRAMES = 24  # una vuelta de biela

bpy.ops.wm.read_factory_settings(use_empty=True)
# ---------------------------------------------------------------- materiales
def mat(name, color, rough=0.5, metal=0.0, emit=None):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_fake_user = True
    b = m.node_tree.nodes.get("Principled BSDF")
    c = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    c = [x ** 2.2 for x in c]
    b.inputs["Base Color"].default_value = (*c, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*[int(emit[i:i + 2], 16) / 255 for i in (1, 3, 5)], 1)
        b.inputs["Emission Strength"].default_value = 2.0
    return m

M = dict(
    frame=mat("bike_frame", "#16181b", 0.35, 0.2),
    accent=mat("bike_olive", "#4b5320", 0.35, 0.2),
    orange=mat("bike_orange", "#ff6a13", 0.35, 0.1),
    white=mat("bike_white", "#f2f2f0", 0.4),
    tire=mat("bike_tire", "#1d1d1d", 0.85),
    rim=mat("bike_rim", "#101112", 0.3, 0.3),
    metal=mat("bike_metal", "#b9bdc2", 0.25, 1.0),
    darkmetal=mat("bike_darkmetal", "#3a3d42", 0.3, 0.9),
    saddle=mat("bike_saddle", "#141414", 0.6),
    tape=mat("bike_tape", "#151515", 0.8),
    bottle=mat("bike_bottle", "#e8e6df", 0.35),
    light=mat("bike_light", "#ff2020", 0.3, 0, emit="#ff1a1a"),
    jersey=mat("kit_jersey", "#4b5320", 0.75),
    jersey2=mat("kit_jersey_white", "#f0efe9", 0.75),
    stripe=mat("kit_stripe", "#ff6a13", 0.7),
    bibs=mat("kit_bibs", "#121315", 0.8),
    socks=mat("kit_socks", "#f4f4f2", 0.85),
    shoes=mat("kit_shoes", "#e9e9e6", 0.4),
    sole=mat("kit_sole", "#1b1b1d", 0.6),
    shoe_acc=mat("kit_shoe_acc", "#ff6a13", 0.45),
    gloves=mat("kit_gloves", "#202226", 0.7),
    helmet=mat("kit_helmet", "#f4f4f4", 0.35),
    helmet2=mat("kit_helmet_vent", "#1a1a1a", 0.6),
    lens=mat("kit_lens", "#ff7a1a", 0.08, 0.9),
    glassframe=mat("kit_glassframe", "#f4f4f4", 0.3),
)

# ---------------------------------------------------------------- utilidades de malla
def new_obj(name, bm, material, parent=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    me.materials.append(material)
    for p in me.polygons: p.use_smooth = True
    if parent: o.parent = parent
    return o

def tube(bm, a, b, r0, r1=None, sides=14, squash=1.0, caps=True):
    """Tubo de a a b (radio r0→r1); squash < 1 lo hace elíptico (aero) aplastado en x."""
    r1 = r0 if r1 is None else r1
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    side = Vector((1, 0, 0)) if abs(d.x) < 0.9 else Vector((0, 1, 0))
    u = (side - d * side.dot(d)).normalized(); v = d.cross(u)
    rings = []
    for (p, r) in ((a, r0), (b, r1)):
        rings.append([bm.verts.new(p + u * math.cos(t) * r * squash + v * math.sin(t) * r)
                      for t in (2 * math.pi * k / sides for k in range(sides))])
    for k in range(sides):
        bm.faces.new((rings[0][k], rings[0][(k + 1) % sides], rings[1][(k + 1) % sides], rings[1][k]))
    if caps:
        bm.faces.new(list(reversed(rings[0]))); bm.faces.new(rings[1])

def path_tube(bm, pts, r, sides=10, squash=1.0):
    for i in range(len(pts) - 1): tube(bm, pts[i], pts[i + 1], r, r, sides, squash, caps=(i in (0, len(pts) - 2)))
    for p in pts[1:-1]: sphere(bm, p, r * 0.98, 8, 6)

def sphere(bm, c, r, seg=12, rings=8, scale=(1, 1, 1)):
    ret = bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    for vv in ret['verts']:
        vv.co = Vector((vv.co.x * scale[0], vv.co.y * scale[1], vv.co.z * scale[2])) + Vector(c)

def box(bm, c, size, rot=None):
    ret = bmesh.ops.create_cube(bm, size=1.0)
    for vv in ret['verts']:
        p = Vector((vv.co.x * size[0], vv.co.y * size[1], vv.co.z * size[2]))
        if rot: p = rot @ p
        vv.co = p + Vector(c)

def disc(bm, c, r_out, r_in, width, seg=48, teeth=0, axis='x'):
    """Anillo (llanta, plato, disco) en el plano y-z, centrado en c, con grosor en x."""
    c = Vector(c)
    outer = []
    for k in range(seg):
        t = 2 * math.pi * k / seg
        ro = r_out + (0.004 if teeth and k % 2 else 0)
        outer.append((math.cos(t), math.sin(t), ro))
    layers = []
    for x in (-width / 2, width / 2):
        o = [bm.verts.new(c + Vector((x, ca * ro, sa * ro))) for ca, sa, ro in outer]
        i = [bm.verts.new(c + Vector((x, ca * r_in, sa * r_in))) for ca, sa, _ in outer] if r_in > 0 else None
        layers.append((o, i))
    (o0, i0), (o1, i1) = layers
    for k in range(seg):
        j = (k + 1) % seg
        bm.faces.new((o0[k], o0[j], o1[j], o1[k]))
        if i0:
            bm.faces.new((i0[j], i0[k], i1[k], i1[j]))
            bm.faces.new((o0[j], o0[k], i0[k], i0[j]))
            bm.faces.new((o1[k], o1[j], i1[j], i1[k]))
    if not i0:
        bm.faces.new(list(reversed(o0))); bm.faces.new(o1)

def torus(bm, c, R, r, seg=48, sides=10, knobs=0.0):
    c = Vector(c)
    ring = []
    for k in range(seg):
        t = 2 * math.pi * k / seg
        row = []
        for s in range(sides):
            p = 2 * math.pi * s / sides
            rr = r + (knobs if knobs and (k + s) % 2 == 0 and math.cos(p) > -0.2 else 0)
            row.append(bm.verts.new(c + Vector((math.sin(p) * rr, math.cos(t) * (R + math.cos(p) * rr), math.sin(t) * (R + math.cos(p) * rr)))))
        ring.append(row)
    for k in range(seg):
        for s in range(sides):
            bm.faces.new((ring[k][s], ring[(k + 1) % seg][s], ring[(k + 1) % seg][(s + 1) % sides], ring[k][(s + 1) % sides]))

def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = name
    return objs[0]

def text_mesh(txt, size, loc, rot, material, extrude=0.0015):
    cu = bpy.data.curves.new("t_" + txt, 'FONT'); cu.body = txt; cu.size = size; cu.extrude = extrude
    cu.align_x = 'CENTER'; cu.align_y = 'CENTER'
    try: cu.font = bpy.data.fonts.load(r"C:\Windows\Fonts\arialbd.ttf")
    except Exception: pass
    o = bpy.data.objects.new("t_" + txt, cu); bpy.context.scene.collection.objects.link(o)
    o.location = loc; o.rotation_euler = rot
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.convert(target='MESH')
    o.select_set(False)
    o.data.materials.clear(); o.data.materials.append(material)
    return o

# ---------------------------------------------------------------- bici
def build_bike():
    bb, R, F = G['bb'], G['rear'], G['front']
    parts = []
    def part(name, material, fn):
        bm = bmesh.new(); fn(bm); o = new_obj(name, bm, material); parts.append(o); return o
    if ROAD:
        st_top = Vector((0, 0.165, 0.80)); ht_top = Vector((0, -0.455, 0.80)); ht_bot = Vector((0, -0.49, 0.64))
    else:
        st_top = Vector((0, 0.16, 0.78)); ht_top = Vector((0, -0.50, 0.84)); ht_bot = Vector((0, -0.545, 0.70))
    sq = 0.55 if ROAD else 0.8
    def frame(bm):
        tube(bm, bb, st_top, 0.022, 0.018, 16, sq)                       # tubo de sillín
        tube(bm, ht_bot, ht_top, 0.026, 0.024, 16, 0.7)                  # tubo de dirección
        tube(bm, ht_top + Vector((0, 0.01, -0.02)), st_top + Vector((0, -0.01, -0.03)), 0.019, 0.016, 14, 0.6)  # horizontal
        tube(bm, ht_bot + Vector((0, 0.02, 0.03)), bb + Vector((0, -0.03, 0.02)), 0.028, 0.026, 16, 0.6)        # diagonal
        sphere(bm, bb, 0.036, 14, 10, (1.2, 1, 1))                        # caja del pedalier
        for sx in (-1, 1):
            tube(bm, bb + Vector((sx * 0.03, 0.03, 0)), R + Vector((sx * 0.065, -0.01, 0)), 0.014, 0.009, 10)   # vainas
            tube(bm, st_top + Vector((sx * 0.014, 0.01, -0.06)), R + Vector((sx * 0.065, -0.005, 0.01)), 0.011, 0.008, 10)  # tirantes
            sphere(bm, R + Vector((sx * 0.065, 0, 0)), 0.012, 8, 6)
        # horquilla
        for sx in (-1, 1):
            if ROAD:
                tube(bm, ht_bot + Vector((sx * 0.032, 0, 0)), F + Vector((sx * 0.055, 0, 0)), 0.016, 0.009, 12, 0.6)
            else:
                tube(bm, ht_bot + Vector((sx * 0.06, 0.0, 0.02)), F + Vector((sx * 0.065, 0.02, 0.18)), 0.019, 0.019, 14)   # barras
                tube(bm, F + Vector((sx * 0.065, 0.025, 0.22)), F + Vector((sx * 0.065, 0, 0)), 0.024, 0.02, 14)            # botellas
        tube(bm, ht_bot + Vector((-0.07, 0, 0.0)), ht_bot + Vector((0.07, 0, 0.0)), 0.02, 0.02, 12)  # corona
    fr = part("bike_frame", M['frame'], frame)
    # tija y sillín
    s_top = G['hip'] + Vector((0, 0.035, -0.075))
    def seat(bm):
        tube(bm, st_top, s_top + Vector((0, 0.01, -0.03)), 0.0135, 0.0135, 12)
    part("bike_post", M['frame'], seat)
    def saddle(bm):
        pts = [(-0.055, 0.022), (0.0, 0.03), (0.06, 0.055), (0.12, 0.072), (0.16, 0.07), (0.185, 0.05)]
        rows = []
        for (y, w) in pts:
            yy = s_top.y + y - 0.03
            z = s_top.z - (0.006 if y < 0 else 0) + 0.004 * math.sin(y * 20)
            rows.append([bm.verts.new((sx * w, yy, z + dz)) for sx, dz in ((-1, -0.02), (-1, 0), (-0.4, 0.006), (0.4, 0.006), (1, 0), (1, -0.02))])
        for i in range(len(rows) - 1):
            for k in range(5): bm.faces.new((rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]))
        bm.faces.new(list(reversed(rows[0]))); bm.faces.new(rows[-1])
        for sx in (-1, 1): tube(bm, (sx * 0.02, s_top.y - 0.06, s_top.z - 0.018), (sx * 0.03, s_top.y + 0.1, s_top.z - 0.015), 0.0035, 0.0035, 6)
    part("bike_saddle", M['saddle'], saddle)
    # potencia y manillar
    grip = G['grip']
    def cockpit(bm):
        if ROAD:
            stem0 = ht_top + Vector((0, 0.0, 0.03)); stem1 = Vector((0, grip.y + 0.07, grip.z - 0.035))
            tube(bm, ht_top, stem0, 0.017, 0.017, 12)                       # separadores
            tube(bm, stem0, stem1, 0.017, 0.016, 12, 0.8)                   # potencia
            tops = [Vector((-0.205, stem1.y, stem1.z)), Vector((0.205, stem1.y, stem1.z))]
            tube(bm, tops[0], tops[1], 0.0135, 0.0135, 12, 0.7)
            for sx in (-1, 1):
                x = sx * 0.205
                drop = [Vector((x, stem1.y, stem1.z)), Vector((x, stem1.y - 0.05, stem1.z - 0.012)), Vector((x, stem1.y - 0.085, stem1.z - 0.05)),
                        Vector((x, stem1.y - 0.08, stem1.z - 0.1)), Vector((x, stem1.y - 0.05, stem1.z - 0.13)), Vector((x, stem1.y + 0.02, stem1.z - 0.135))]
                path_tube(bm, drop, 0.0135, 10)
        else:
            stem0 = ht_top + Vector((0, 0, 0.05)); stem1 = Vector((0, grip.y + 0.04, grip.z - 0.01))
            tube(bm, ht_top, stem0, 0.018, 0.018, 12)
            tube(bm, stem0, stem1, 0.019, 0.018, 12)
            tube(bm, Vector((-0.38, grip.y + 0.02, grip.z)), Vector((0.38, grip.y + 0.02, grip.z)), 0.0145, 0.0145, 12)
    part("bike_cockpit", M['tape'], cockpit)
    def hoods(bm):
        for sx in (-1, 1):
            if ROAD:
                c = Vector((sx * 0.205, grip.y + 0.005, grip.z - 0.012))
                box(bm, c, (0.03, 0.06, 0.035))
                sphere(bm, c + Vector((0, -0.032, 0.012)), 0.017, 10, 8)
                tube(bm, c + Vector((0, -0.03, -0.01)), c + Vector((sx * -0.008, -0.04, -0.1)), 0.006, 0.005, 6)   # maneta
            else:
                tube(bm, Vector((sx * 0.30, grip.y + 0.02, grip.z)), Vector((sx * 0.385, grip.y + 0.02, grip.z)), 0.017, 0.017, 12)  # puños
                tube(bm, Vector((sx * 0.25, grip.y + 0.02, grip.z + 0.01)), Vector((sx * 0.30, grip.y - 0.06, grip.z + 0.0)), 0.005, 0.004, 6)
    part("bike_hoods", M['tape'], hoods)
    # bidón y portabidón
    def bottle(bm):
        a = bb + Vector((0, -0.10, 0.10)); b = bb + Vector((0, -0.22, 0.25))
        tube(bm, a + Vector((0, 0.02, 0.05)), b + Vector((0, 0.02, 0.05)), 0.036, 0.036, 16)
        sphere(bm, b + Vector((0, 0.02, 0.05)), 0.02, 10, 6)
    part("bike_bottle", M['bottle'], bottle)
    # transmisión: platos, cassette, cadena, desviador
    drive_x = -0.075
    def rings(bm):
        if ROAD:
            disc(bm, bb + Vector((drive_x, 0, 0)), 0.104, 0.07, 0.004, 52, teeth=1)
            disc(bm, bb + Vector((drive_x + 0.007, 0, 0)), 0.082, 0.06, 0.004, 40, teeth=1)
        else:
            disc(bm, bb + Vector((drive_x + 0.004, 0, 0)), 0.068, 0.05, 0.005, 32, teeth=1)
        for k, r in enumerate([0.055, 0.05, 0.045, 0.04, 0.036, 0.032, 0.028, 0.025, 0.022] if ROAD else [0.09, 0.08, 0.07, 0.06, 0.05, 0.042, 0.035, 0.028, 0.022]):
            disc(bm, R + Vector((-0.04 - k * 0.0035, 0, 0)), r, 0.012, 0.0022, 28, teeth=1)
    part("bike_drive", M['metal'], rings)
    def chain(bm):
        top0 = bb + Vector((drive_x + 0.002, 0.0, (0.104 if ROAD else 0.068))); top1 = R + Vector((-0.055, 0, 0.04))
        bot0 = bb + Vector((drive_x + 0.002, 0.0, -(0.104 if ROAD else 0.068))); mid = R + Vector((-0.058, 0.02, -0.075))
        tube(bm, top0, top1, 0.004, 0.004, 6)
        tube(bm, bot0, mid, 0.004, 0.004, 6)
        box(bm, R + Vector((-0.06, 0.015, -0.05)), (0.012, 0.03, 0.07))  # desviador trasero
        sphere(bm, R + Vector((-0.06, 0.02, -0.075)), 0.014, 8, 6, (0.5, 1, 1))
        sphere(bm, R + Vector((-0.06, 0.005, -0.025)), 0.012, 8, 6, (0.5, 1, 1))
    part("bike_chain", M['darkmetal'], chain)
    # detalles de color: banda verde oliva y naranja, piloto trasero
    def bands(bm):
        tube(bm, ht_top + Vector((0, 0.02, -0.06)), ht_top + Vector((0, 0.03, -0.1)), 0.0275, 0.0285, 16, 0.72)
        tube(bm, st_top + Vector((0, -0.005, -0.06)), st_top + Vector((0, -0.016, -0.12)), 0.0195, 0.02, 16, sq * 1.03)
    part("bike_olive", M['accent'], bands)
    def orange(bm):
        tube(bm, ht_bot + Vector((0, 0.01, -0.001)), ht_bot + Vector((0, 0.003, -0.025)), 0.0272, 0.0272, 16, 0.72)
    part("bike_orange_band", M['orange'], orange)
    def light(bm):
        box(bm, Vector((0, s_top.y + 0.0, s_top.z - 0.09)) + Vector((0, 0.025, 0)), (0.025, 0.012, 0.04))
    part("bike_light", M['light'], light)
    # logotipo TENAX en el tubo diagonal (los dos lados)
    dt_mid = (ht_bot + bb) / 2 + Vector((0, 0, 0.01))
    ang = math.atan2((ht_bot - bb).z, -(ht_bot - bb).y)
    dvec = (ht_bot - bb).normalized()
    th = math.atan2(-dvec.z, -dvec.y)   # gira el eje +y hacia el pedalier
    half = 0.027 * 0.6 + 0.0025
    for sx in (-1, 1):
        t = text_mesh("TENAX", 0.034, (0, 0, 0), (0, 0, 0), M['white'], 0.001)
        if sx > 0: base_m = Matrix(((0, 0, 1), (1, 0, 0), (0, 1, 0)))
        else: base_m = Matrix(((0, 0, -1), (-1, 0, 0), (0, 1, 0)))
        R4 = (Matrix.Rotation(th, 3, 'X') @ base_m).to_4x4()
        t.matrix_world = Matrix.Translation(dt_mid + Vector((sx * half, 0, 0))) @ R4
        parts.append(t)
    frame_obj = join(parts, "bike")
    # ruedas (objetos propios, con el origen en el eje: la app las hace girar)
    wheels = {}
    for name, c in (("wheel_front", F), ("wheel_rear", R)):
        bm = bmesh.new()
        if ROAD:
            torus(bm, (0, 0, 0), 0.326, 0.0135, 64, 10)
        else:
            torus(bm, (0, 0, 0), 0.338, 0.028, 72, 10, knobs=0.006)
        w = new_obj(name, bm, M['tire'])
        bm = bmesh.new()
        if ROAD:
            disc(bm, (0, 0, 0), 0.314, 0.262, 0.024, 64)       # llanta de perfil alto
        else:
            disc(bm, (0, 0, 0), 0.312, 0.296, 0.028, 64)
        rim = new_obj(name + "_rim", bm, M['rim'])
        bm = bmesh.new()
        n = 20 if ROAD else 28
        for k in range(n):
            t = 2 * math.pi * k / n
            sx = 1 if k % 2 else -1
            tube(bm, (sx * 0.022, math.cos(t) * 0.02, math.sin(t) * 0.02), (sx * 0.004, math.cos(t + sx * 0.05) * (0.265 if ROAD else 0.297), math.sin(t + sx * 0.05) * (0.265 if ROAD else 0.297)), 0.0011, 0.0011, 4, caps=False)
        tube(bm, (-0.05, 0, 0), (0.05, 0, 0), 0.016, 0.016, 12)     # buje
        disc(bm, (0.045 if name == "wheel_front" else 0.05, 0, 0), 0.08, 0.02, 0.002, 32)  # disco de freno
        hub = new_obj(name + "_hub", bm, M['metal'])
        # rotulo en la llanta
        rim_txt = []
        if ROAD:
            for sx in (-1, 1):
                for ang2 in (0.0, math.pi):
                    t = text_mesh("TENAX", 0.022, (sx * 0.0125, 0, 0), (0, 0, 0), M['white'], 0.0008)
                    t.matrix_world = Matrix.Rotation(ang2, 4, 'X') @ Matrix.Translation((sx * 0.0125, 0, 0.288)) @ Matrix.Rotation(math.pi / 2 * sx, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'X')
                    rim_txt.append(t)
        wo = join([w, rim, hub] + rim_txt, name)
        wo.location = c
        wheels[name] = wo
    # bielas (giran alrededor del eje del pedalier) y pedales
    bm = bmesh.new()
    tube(bm, (-0.085, 0, 0), (0.085, 0, 0), 0.012, 0.012, 10)
    for sx, sgn in ((-1, 1), (1, -1)):   # derecha (-x) hacia abajo en el fotograma 0, izquierda hacia arriba
        tube(bm, (sx * 0.088, 0, 0), (sx * 0.088, 0, -sgn * G['crank']), 0.012, 0.009, 10, 0.5)
    crank = new_obj("crank", bm, M['darkmetal']); crank.location = bb
    pedals = {}
    for side, sx in (("R", -1), ("L", 1)):
        bm = bmesh.new()
        # centrado en su propio origen: la animación ya lo lleva a x = ±0,112 (antes se sumaba dos veces y quedaba fuera del pie)
        box(bm, (0, 0, 0), (0.06, 0.085, 0.016))
        tube(bm, (sx * -0.022, 0, 0), (sx * 0.028, 0, 0), 0.005, 0.005, 6)
        p = new_obj("pedal_" + side, bm, M['darkmetal'])
        pedals[side] = p
    return frame_obj, wheels, crank, pedals

# ---------------------------------------------------------------- ciclista
def build_human():
    macro = {"gender": 0.0 if WOMAN else 1.0, "age": 0.45, "muscle": 0.6 if WOMAN else 0.72, "weight": 0.35, "proportions": 0.75,
             "height": 0.6,
             "cupsize": 0.5, "firmness": 0.5, "race": {"asian": 0.0, "caucasian": 1.0, "african": 0.0}}
    bm = HS.create_human(macro_detail_dict=macro, scale=0.1)
    rig = HS.add_builtin_rig(bm, "game_engine")
    sk = "young_caucasian_female" if WOMAN and os.path.exists(os.path.join(D, "skins", "young_caucasian_female")) else "young_caucasian_male"
    HS.set_character_skin(os.path.join(D, "skins", sk, sk + ".mhmat"), bm, skin_type="MAKESKIN")
    eyebrows = HS.add_mhclo_asset(os.path.join(D, "eyebrows", "eyebrow001", "eyebrow001.mhclo"), bm, asset_type="Eyebrows", subdiv_levels=0)
    shoes = HS.add_mhclo_asset(os.path.join(D, 'clothes', 'shoes06', 'shoes06.mhclo'), bm, asset_type='Clothes', subdiv_levels=0)
    clothes = []
    if MTB:
        # camiseta suelta y pantalón corto; el cuerpo queda entero (las máscaras y grupos de borrado de MPFB se quitan más abajo)
        shirt = "joepal_crude_t-shirt_female" if WOMAN else "elvs_crude_t-shirt_male"
        for item, mname, col in ((shirt, "mtb_jersey", "#4b5320"), ("cortu_jeans_shorts", "mtb_shorts", "#232427")):
            c = HS.add_mhclo_asset(os.path.join(ROPA, item, item + ".mhclo"), bm, asset_type='Clothes', subdiv_levels=0)
            c.data.materials.clear(); c.data.materials.append(mat(mname, col, 0.8))
            clothes.append(c)
    shoes.data.materials.clear(); shoes.data.materials.append(M['shoes'])
    # zapatilla blanca con suela y talonera oscuras (las negras se perdían contra la bici y la sombra)
    shoes.data.materials.append(M['sole'])
    mw = shoes.matrix_world
    zmin = min((mw @ v.co).z for v in shoes.data.vertices)
    for poly in shoes.data.polygons:
        if (mw @ poly.center).z < zmin + 0.022: poly.material_index = 1
    # fijar las formas (shape keys de MPFB) en la malla y quitar la geometría auxiliar
    print("SHAPEKEYS", len(bm.data.shape_keys.key_blocks) if bm.data.shape_keys else 0)
    bpy.ops.object.select_all(action='DESELECT'); bm.select_set(True); bpy.context.view_layer.objects.active = bm
    if bm.data.shape_keys: bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    gi = bm.vertex_groups["body"].index
    me = bm.data
    keep = set(v.index for v in me.vertices if any(g.group == gi and g.weight > 0.5 for g in v.groups))
    bmm = bmesh.new(); bmm.from_mesh(me)
    bmesh.ops.delete(bmm, geom=[v for v in bmm.verts if v.index not in keep], context='VERTS')
    bmm.to_mesh(me); bmm.free()
    for mo in list(bm.modifiers):
        if mo.type == 'MASK': bm.modifiers.remove(mo)
    for g in list(bm.vertex_groups):
        if g.name not in rig.data.bones: bm.vertex_groups.remove(g)
    proxy = bm
    return bm, rig, proxy, eyebrows, shoes, clothes

def kit_texture(body, rig):
    """Pinta la equipación TENAX en la textura de la piel (ropa ajustada, bordes limpios) rasterizando en espacio UV."""
    import numpy as np
    me = body.data
    skin_mat = me.materials[0]
    img = None
    for n in skin_mat.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image and 'diffuse' in n.image.name.lower(): img = n.image
    if img is None:
        img = [n.image for n in skin_mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image][0]
    S = 1024
    if img.size[0] != S: img.scale(S, S)
    base = np.array(img.pixels[:], dtype=np.float32).reshape(S, S, 4)
    W = body.matrix_world
    co = np.array([tuple(W @ v.co) for v in me.vertices], dtype=np.float32)
    me.calc_loop_triangles()
    uvl = me.uv_layers.active.data
    tris = [(t.vertices[:], [tuple(uvl[l].uv) for l in t.loops]) for t in me.loop_triangles]
    PU, PV, PP = [], [], []
    for (vi, uvs) in tris:
        uv = np.array(uvs) * S
        p3 = co[list(vi)]
        x0, y0 = np.floor(uv.min(0) - 1).astype(int); x1, y1 = np.ceil(uv.max(0) + 1).astype(int)
        xs, ys = np.meshgrid(np.arange(max(x0, 0), min(x1, S - 1) + 1), np.arange(max(y0, 0), min(y1, S - 1) + 1))
        px = xs.ravel() + 0.5; py = ys.ravel() + 0.5
        (ax, ay), (bx, by), (cx, cy) = uv
        den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-9: continue
        l1 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den
        l2 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den
        l3 = 1 - l1 - l2
        tol = -1.2 / max(1.0, abs(den) ** 0.5)
        m = (l1 >= tol) & (l2 >= tol) & (l3 >= tol)
        if not m.any(): continue
        L = np.stack([l1[m], l2[m], l3[m]], 1)
        PU.append(xs.ravel()[m]); PV.append(ys.ravel()[m]); PP.append(L @ p3)
    U = np.concatenate(PU); V = np.concatenate(PV); P = np.concatenate(PP)
    X, Y, Z = P[:, 0], P[:, 1], P[:, 2]
    AX = np.abs(X)
    def bone(n):
        b = rig.data.bones[n]; return np.array(rig.matrix_world @ b.head_local), np.array(rig.matrix_world @ b.tail_local)
    def param(n, side_mask_x):
        a, b = bone(n)
        a = a.copy(); b = b.copy()
        d = b - a
        t = ((P - a) @ d) / (d @ d)
        return t
    hexc = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], dtype=np.float32)
    C = dict(olive=hexc('#4b5320'), olive2=hexc('#3c4419'), white=hexc('#f1f0ea'), orange=hexc('#ff6a13'), black=hexc('#141517'),
             grey=hexc('#3a3c40'), glove=hexc('#1d1f23'), sock=hexc('#f5f5f3'))
    col = np.zeros((len(P), 3), np.float32); kit = np.zeros(len(P), bool)
    def put(mask, c):
        col[mask] = C[c]; kit[mask] = True
    left = X > 0
    tUA = np.where(left, param('upperarm_l', 1), param('upperarm_r', -1))
    tLA = np.where(left, param('lowerarm_l', 1), param('lowerarm_r', -1))
    tTH = np.where(left, param('thigh_l', 1), param('thigh_r', -1))
    tCA = np.where(left, param('calf_l', 1), param('calf_r', -1))
    sh_x = abs(bone('upperarm_l')[0][0]); sh_z = bone('upperarm_l')[0][2]
    wrist = np.where(left[:, None], bone('hand_l')[0], bone('hand_r')[0])
    dwrist = np.linalg.norm(P - wrist, axis=1)
    def segd(a, b, tmax=1.0):
        dv = b - a
        tt = np.clip(((P - a) * dv).sum(1) / (dv * dv).sum(1), 0, tmax)
        return np.linalg.norm(P - (a + dv * tt[:, None]), axis=1)
    sh3 = np.where(left[:, None], bone('upperarm_l')[0], bone('upperarm_r')[0])
    el3 = np.where(left[:, None], bone('lowerarm_l')[0], bone('lowerarm_r')[0])
    darm = np.minimum(segd(sh3, el3), segd(el3, wrist, 1.6))
    arm = (AX > sh_x - 0.035) & (Z < sh_z + 0.06) & (tUA > 0.02) & (Z > 0.9) & (darm < 0.095)
    torso = (~arm) & (Z >= 0.99) & (Z < 1.56)
    # ---- maillot
    neck_front = 1.49 - 0.0 * (Y > 0)
    nk = bone('neck_01')[0]
    dneck = np.hypot(X - nk[0], Y - nk[1])
    neck = (Z > np.where(Y < nk[1], 1.475, 1.50)) & (dneck < 0.075)
    jersey = torso & (Z < 1.58) & ~neck
    put(jersey, 'olive')
    # costados en verde más oscuro
    put(jersey & (AX > 0.135) & (Z < 1.36), 'olive2')
    # canesú raglán (hombros) en blanco: línea diagonal del cuello a la axila
    rag = jersey & (Z > 1.37 + (0.17 - AX) * 1.1) & (AX > 0.07)
    put(rag, 'white')
    # franja naranja del pecho y la espalda
    put(jersey & (Z > 1.285) & (Z < 1.305), 'orange')
    put(jersey & (Z > 1.31) & (Z < 1.318), 'white')
    # cuello negro
    put(torso & neck & (Z < np.where(Y < nk[1], 1.505, 1.53)), 'black')
    # cremallera
    put(jersey & (Y < 0) & (AX < 0.004), 'black')
    # mangas: blancas con puño naranja
    sleeve = arm & (tUA < 0.56)
    put(sleeve, 'white'); put(sleeve & (tUA > 0.49), 'orange')
    # guantes (sin dedos)
    glove = arm & (tLA > 0.9) & (dwrist < 0.115)
    put(glove, 'glove')
    put(arm & (tLA > 0.88) & (tLA <= 0.93) & (dwrist < 0.06), 'orange')
    # ---- culotte
    bib = (Z < 1.0) & (Z > 0.35) & (tTH < 0.8) & ~arm
    put(bib, 'black')
    put((Z < 1.0) & ~arm & (tTH >= 0.76) & (tTH < 0.8), 'grey')
    put(torso & (Z < 1.0), 'black')
    # banda lateral oliva en el muslo
    # ---- calcetines y pies
    sock = (tCA > 0.55)
    put(sock & ~arm, 'sock')
    put((tCA > 0.55) & (tCA < 0.585) & ~arm, 'orange')
    put((Z < 0.13) & ~arm, 'black')   # pie bajo la zapatilla: negro para que no asome
    # composición con el sombreado de la piel (arrugas y volumen suaves)
    lum = base[V, U, :3].mean(1)
    shade = np.clip(0.72 + 0.28 * lum / max(1e-3, float(np.median(lum))), 0.6, 1.15)
    out = base.copy()
    lin = col ** 2.2
    out[V[kit], U[kit], :3] = (lin[kit] * shade[kit, None]) ** (1 / 2.2) if False else np.clip(col[kit] * shade[kit, None], 0, 1)
    new = bpy.data.images.new("rider_skin_kit", S, S)
    new.pixels[:] = out.ravel()
    new.filepath_raw = os.path.join(WORK, "rider_skin_kit.png"); new.file_format = 'PNG'; new.save()
    m = bpy.data.materials.new("rider_skin"); m.use_nodes = True; m.use_fake_user = True
    nt = m.node_tree; bsdf = nt.nodes["Principled BSDF"]
    tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = new
    nt.links.new(tx.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.62
    me.materials.clear(); me.materials.append(m)
    print("KIT pixels", int(kit.sum()), "of", len(P))

def add_accessories(body, rig, eyebrows):
    """Casco, gafas, dorsal TENAX: se unen al cuerpo pesados al hueso de la cabeza / espalda."""
    hb, ht = rig.matrix_world @ rig.data.bones['head'].head_local, rig.matrix_world @ rig.data.bones['head'].tail_local
    # medidas reales de la cabeza (malla en reposo) y de las cejas
    W = body.matrix_world
    gi = body.vertex_groups['head'].index
    hv = [W @ v.co for v in body.data.vertices if any(g.group == gi and g.weight > 0.6 for g in v.groups)]
    ebv = [eyebrows.matrix_world @ v.co for v in eyebrows.data.vertices]
    brow_z = sum(v.z for v in ebv) / len(ebv); brow_y = min(v.y for v in ebv)
    top_z = max(v.z for v in hv)
    skull = [v for v in hv if v.z > brow_z]
    x0, x1 = min(v.x for v in skull), max(v.x for v in skull); y0, y1 = min(v.y for v in skull), max(v.y for v in skull)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    print("HEAD", round(brow_z, 3), round(brow_y, 3), round(top_z, 3), round(x1 - x0, 3), round(y1 - y0, 3))
    objs = []
    # casco: carcasa ovalada, alargada atrás, con ranuras de ventilación
    rx, ry = (x1 - x0) / 2 + 0.022, (y1 - y0) / 2 + 0.03
    czz = brow_z + 0.012; rz = top_z - czz + 0.028
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=18, radius=1.0)
    for v in list(bm.verts):
        if v.co.z < -0.02 - 0.3 * max(0.0, v.co.y): bm.verts.remove(v)   # borde más bajo en la nuca
    for v in bm.verts:
        tail = 0.025 * max(0.0, v.co.y) ** 2 * (1 - abs(v.co.x))        # cola aerodinámica
        v.co = Vector((cx + v.co.x * rx, cy + 0.006 + v.co.y * ry + tail, czz + v.co.z * rz))
    h = new_obj("helmet", bm, M['helmet']); objs.append(h)
    bm = bmesh.new()
    for k in range(-2, 3):
        x = k * rx * 0.36
        for (ya, yb) in ((-0.75, -0.15), (0.05, 0.62)):
            for yy in (ya, (ya + yb) / 2, yb):
                pass
            yc = (ya + yb) / 2
            nx, ny = x / rx, yc
            nz = math.sqrt(max(0.05, 1 - nx * nx - ny * ny))
            c = Vector((cx + x, cy + 0.006 + yc * ry, czz + nz * rz - 0.002))
            box(bm, c, (0.011, (yb - ya) * ry * 0.85, 0.008), Matrix.Rotation(-math.atan2(ny, nz) * 0.9, 3, 'X') @ Matrix.Rotation(math.atan2(nx, nz) * 0.9, 3, 'Y'))
    vents = new_obj("helmet_vents", bm, M['helmet2']); objs.append(vents)
    bm = bmesh.new()
    for sx in (-1, 1):
        ear = Vector((cx + sx * (rx - 0.012), brow_y + 0.075, brow_z - 0.01))
        tube(bm, ear + Vector((0, -0.02, 0.0)), Vector((cx + sx * 0.035, brow_y + 0.05, brow_z - 0.13)), 0.004, 0.004, 5)
        tube(bm, ear + Vector((0, 0.03, 0.0)), Vector((cx + sx * 0.035, brow_y + 0.05, brow_z - 0.13)), 0.004, 0.004, 5)
    st = new_obj("straps", bm, M['helmet2']); objs.append(st)
    # gafas envolventes: lente de espejo naranja y montura blanca, justo bajo las cejas
    hw = [v for v in hv if abs(v.z - (brow_z - 0.025)) < 0.012]
    half = max(abs(v.x - cx) for v in hw) + 0.006
    ez = brow_z - 0.028; ey = brow_y - 0.012
    R = half
    def arc(t, rr, z): return Vector((cx + math.sin(t) * rr, ey + rr * (1 - math.cos(t)) * 0.95, z))
    bm = bmesh.new()
    angs = [math.radians(a) for a in range(-84, 85, 7)]
    top_r = [bm.verts.new(arc(t, R, ez + 0.022)) for t in angs]
    bot_r = [bm.verts.new(arc(t, R, ez - 0.024 + 0.012 * abs(math.sin(t)) - (0.006 if abs(t) < 0.12 else 0))) for t in angs]
    for k in range(len(angs) - 1): bm.faces.new((bot_r[k], bot_r[k + 1], top_r[k + 1], top_r[k]))
    lens = new_obj("lens", bm, M['lens']); objs.append(lens)
    bm = bmesh.new()
    pts = [arc(t, R + 0.002, ez + 0.024) for t in [math.radians(a) for a in range(-84, 85, 12)]]
    for i in range(len(pts) - 1): tube(bm, pts[i], pts[i + 1], 0.004, 0.004, 6)
    for e in (pts[0], pts[-1]): tube(bm, e, e + Vector((0, 0.11, 0.004)), 0.0028, 0.0028, 5)
    gf = new_obj("glassframe", bm, M['glassframe']); objs.append(gf)
    # dorsal: TENAX en la espalda (en reposo, de pie)
    back = None
    sp = rig.matrix_world @ rig.data.bones['spine_03'].head_local
    if not MTB:  # con la camiseta suelta de montaña el dorsal quedaría debajo y la atravesaría
        back = text_mesh("TENAX", 0.07, (0, sp.y + 0.115, sp.z + 0.07), (math.pi / 2, 0, math.pi), M['jersey2'], 0.002)
        objs.append(back)
    # todo pesado a un hueso y unido al cuerpo
    for o in objs:
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        g = o.vertex_groups.new(name='spine_03' if o is back else 'head')
        g.add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
    return objs

def pose_bone_world_rotate(rig, name, axis, deg):
    pb = rig.pose.bones[name]
    h = pb.head.copy()
    R = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-h)
    pb.matrix = R @ pb.matrix
    bpy.context.view_layer.update()

def empty(name, loc):
    e = bpy.data.objects.new(name, None); e.location = loc
    bpy.context.scene.collection.objects.link(e); return e

# ---------------------------------------------------------------- montaje
scene = bpy.context.scene
scene.render.fps = 24
basemesh, rig, body, eyebrows, shoes, clothes = build_human()
kit_texture(body, rig)
if clothes:
    # regla general: ningún punto de la ropa a menos de 7 mm (12 mm el pantalón) de la piel (antes de unir casco, gafas y dorsal),
    # medido en reposo; así no asoma la piel ni el maillot pintado por debajo al pedalear
    from mathutils.bvhtree import BVHTree
    bmw = body.matrix_world
    tree = BVHTree.FromPolygons([bmw @ v.co for v in body.data.vertices], [tuple(p.vertices) for p in body.data.polygons])
    for c in clothes:
        gap = 0.012 if 'shorts' in c.name else 0.007   # el pantalón más holgado: el muslo se mueve mucho al pedalear
        cmw = c.matrix_world; inv = cmw.inverted(); moved = 0
        for v in c.data.vertices:
            p = cmw @ v.co
            loc, n, _, _ = tree.find_nearest(p)
            if loc is None: continue
            s = (p - loc).dot(n)
            if s < gap:
                v.co = inv @ (p + n * (gap - s)); moved += 1
        print('ROPA', c.name, 'vertices separados', moved, '/', len(c.data.vertices))
acc = add_accessories(body, rig, eyebrows)
# unir accesorios al cuerpo (malla única con esqueleto)
bpy.ops.object.select_all(action='DESELECT')
for o in acc: o.select_set(True)
body.select_set(True); bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
# fuera la malla base (se usa la de baja resolución) y los ojos van tapados por las gafas
for o in list(bpy.data.objects):
    if o.type == 'MESH' and o not in [body, eyebrows, shoes] + clothes and o.parent == rig: bpy.data.objects.remove(o, do_unlink=True)
body.name = "rider_body"
for o in [body, eyebrows, shoes] + clothes:
    print('MODS', o.name, [m.type for m in o.modifiers], o.parent)
    if not any(m.type == 'ARMATURE' for m in o.modifiers):
        mo = o.modifiers.new('Armature', 'ARMATURE'); mo.object = rig


# postura: tronco inclinado, cabeza mirando al frente
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='POSE')
lean = G['lean']
pose_bone_world_rotate(rig, 'pelvis', 'X', lean * 0.6)
for n in ('spine_01', 'spine_02', 'spine_03'): pose_bone_world_rotate(rig, n, 'X', lean * 0.14)
_p = rig.matrix_world @ rig.pose.bones['pelvis'].head; _n = rig.matrix_world @ rig.pose.bones['neck_01'].head
print('TORSO_ANGLE_FROM_VERTICAL', round(math.degrees(math.atan2(-(_n.y - _p.y), _n.z - _p.z)), 1))
pose_bone_world_rotate(rig, 'neck_01', 'X', -lean * 0.45)
pose_bone_world_rotate(rig, 'head', 'X', -lean * 0.4)
for s, sx in (('l', 1), ('r', -1)):
    pose_bone_world_rotate(rig, 'clavicle_' + s, 'Y', -8 * sx)   # hombros algo bajados
bpy.ops.object.mode_set(mode='OBJECT')
# colocar la cadera sobre el sillín
bpy.context.view_layer.update()
hips = [(rig.matrix_world @ rig.pose.bones['thigh_' + s].head) for s in 'lr']
mid = (hips[0] + hips[1]) / 2
rig.location += Vector((0, G['hip'].y - mid.y, G['hip'].z - mid.z))
bpy.context.view_layer.update()

bike, wheels, crank, pedals = build_bike()

# objetivos de cinemática inversa
foot_len = (rig.data.bones['foot_r'].head_local - rig.data.bones['ball_r'].head_local).length
tg = {}
for s, sx in (('l', 1), ('r', -1)):
    tg['ball_' + s] = empty('ball_' + s, (0, 0, 0))
    tg['ankle_' + s] = empty('ankle_' + s, (0, 0, 0))
    tg['knee_' + s] = empty('knee_' + s, (sx * 0.16, G['hip'].y - 0.9, 0.62))
    tg['hand_' + s] = empty('hand_' + s, (sx * G['grip'].x, G['grip'].y, G['grip'].z + (0.025 if ROAD else 0.0)))
    tg['elbow_' + s] = empty('elbow_' + s, (sx * 0.5, G['grip'].y + 0.45, G['grip'].z + 0.05))
    tg['fwd_' + s] = empty('fwd_' + s, (sx * (G['grip'].x - (0.0 if ROAD else 0.01)), G['grip'].y - 0.2, G['grip'].z + (0.0 if ROAD else -0.02)))
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='POSE')
for s in 'lr':
    c = rig.pose.bones['calf_' + s].constraints.new('IK'); c.target = tg['ankle_' + s]; c.pole_target = tg['knee_' + s]; c.chain_count = 2; c.pole_angle = math.radians(-90)
    c = rig.pose.bones['foot_' + s].constraints.new('DAMPED_TRACK'); c.target = tg['ball_' + s]; c.track_axis = 'TRACK_Y'
    c = rig.pose.bones['lowerarm_' + s].constraints.new('IK'); c.target = tg['hand_' + s]; c.pole_target = tg['elbow_' + s]; c.chain_count = 2; c.pole_angle = math.radians(-90)
    c = rig.pose.bones['hand_' + s].constraints.new('DAMPED_TRACK'); c.target = tg['fwd_' + s]; c.track_axis = 'TRACK_Y'
    # dedos cerrados alrededor del manillar
    for f in ('index', 'middle', 'ring', 'pinky'):
        for k, ang in ((1, 55), (2, 60), (3, 40)):
            pb = rig.pose.bones[f'{f}_0{k}_{s}']; pb.rotation_mode = 'XYZ'; pb.rotation_euler = (math.radians(ang), 0, 0)
    for k, ang in ((1, 15), (2, 25), (3, 20)):
        pb = rig.pose.bones[f'thumb_0{k}_{s}']; pb.rotation_mode = 'XYZ'; pb.rotation_euler = (math.radians(ang), 0, 0)
bpy.ops.object.mode_set(mode='OBJECT')

# animación de una vuelta de biela: bielas, pedales y objetivos de los pies
bb, cr = G['bb'], G['crank']
crank.rotation_mode = 'XYZ'
for f in range(FRAMES + 1):
    a = 2 * math.pi * f / FRAMES
    scene.frame_set(f)
    crank.rotation_euler = (a, 0, 0); crank.keyframe_insert('rotation_euler', frame=f)
    for side, sx, ph in (('R', -1, 0.0), ('L', 1, math.pi)):
        aa = a + ph
        pp = bb + Vector((sx * 0.112, cr * math.sin(aa), -cr * math.cos(aa)))
        pedals[side].location = pp; pedals[side].keyframe_insert('location', frame=f)
        s = side.lower()
        ball = pp + Vector((-sx * 0.012, -0.01, 0.028))
        beta = math.radians(24 + 13 * math.sin(aa) - 4 * math.cos(aa))     # ángulo del pie (tobillo)
        ank = ball + Vector((0, foot_len * math.cos(beta), foot_len * math.sin(beta)))
        tg['ball_' + s].location = ball; tg['ball_' + s].keyframe_insert('location', frame=f)
        tg['ankle_' + s].location = ank; tg['ankle_' + s].keyframe_insert('location', frame=f)
    # leve vaivén de cadera
    rig.location.x = 0.006 * math.sin(a); rig.keyframe_insert('location', index=0, frame=f)
for o in [crank, pedals['R'], pedals['L'], rig] + list(tg.values()):
    if o.animation_data and o.animation_data.action:
        for fc in o.animation_data.action.fcurves if hasattr(o.animation_data.action, 'fcurves') else []:
            for k in fc.keyframe_points: k.interpolation = 'LINEAR'
scene.frame_start, scene.frame_end = 0, FRAMES

# Ángulo del polo de la rodilla: se busca el que deja cada rodilla en el plano de su cadera y su pie,
# apuntando hacia delante (antes las rodillas oscilaban de lado y se cruzaban, chocando entre sí).
for s in 'lr':
    ik = rig.pose.bones['calf_' + s].constraints['IK']
    def cost(ang):
        ik.pole_angle = math.radians(ang); c = 0.0
        for f in (0, 4, 8, 12, 16, 20):
            scene.frame_set(f); bpy.context.view_layer.update()
            h = rig.matrix_world @ rig.pose.bones['thigh_' + s].head
            k = rig.matrix_world @ rig.pose.bones['calf_' + s].head
            a = rig.matrix_world @ rig.pose.bones['foot_' + s].head
            want_x = (h.x + a.x) / 2 + (0.012 if s == 'l' else -0.012)     # un pelín hacia fuera
            mid_y = (h.y + a.y) / 2
            c += (k.x - want_x) ** 2 * 50 + (0 if k.y < mid_y else (k.y - mid_y) ** 2 * 200)
        return c
    best = min(range(-180, 180, 5), key=cost)
    best = min((best + d / 2 for d in range(-10, 11)), key=cost)
    ik.pole_angle = math.radians(best)
    print('POLE', s, best, round(cost(best), 5))

# hornear las restricciones a fotogramas
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True); bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='POSE')
bpy.ops.pose.select_all(action='SELECT')
bpy.ops.nla.bake(frame_start=0, frame_end=FRAMES, only_selected=False, visual_keying=True, clear_constraints=True, use_current_action=True, bake_types={'POSE', 'OBJECT'})
bpy.ops.object.mode_set(mode='OBJECT')
for e in tg.values(): bpy.data.objects.remove(e, do_unlink=True)
for o in bpy.data.objects:
    if o.type == 'MESH' and o.parent == rig:
        for mo in list(o.modifiers):
            if mo.type == 'MASK': o.modifiers.remove(mo)
        if not any(mo.type == 'ARMATURE' for mo in o.modifiers):
            mo = o.modifiers.new('Armature', 'ARMATURE'); mo.object = rig
        print('MODS2', o.name, [mo.type for mo in o.modifiers])

# textura de piel más ligera para la web
for img in bpy.data.images:
    if img.size[0] > 1024: img.scale(1024, 1024)

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, f"rider_{TAG}.blend"))

def render(name, loc, look, frame=1, lens=50):
    scene.frame_set(frame)
    cam = bpy.data.objects.get('cam') or bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    if cam.name not in scene.collection.objects: scene.collection.objects.link(cam)
    cam.location = loc; cam.data.lens = lens
    d = Vector(look) - Vector(loc); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam
    if not bpy.data.objects.get('sun'):
        sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scene.collection.objects.link(sun)
        sun.rotation_euler = (math.radians(50), 0, math.radians(30)); sun.data.energy = 3.5
        w = bpy.data.worlds.new('w'); scene.world = w; w.use_nodes = True
        w.node_tree.nodes['Background'].inputs[0].default_value = (0.6, 0.7, 0.85, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.8
        bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=4); new_obj('ground', bm, mat('ground', '#7d7f80', 0.9))
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x, scene.render.resolution_y = 900, 700
    scene.render.filepath = os.path.join(WORK, name)
    bpy.ops.render.render(write_still=True)

if DIAG:
    from mathutils import kdtree
    dg = bpy.context.evaluated_depsgraph_get()
    rest = [v.co.x for v in body.data.vertices]
    for f in range(0, FRAMES, 3):
        scene.frame_set(f); dg = bpy.context.evaluated_depsgraph_get()
        ev = body.evaluated_get(dg); me = ev.to_mesh()
        mw = body.matrix_world
        L = [mw @ me.vertices[i].co for i in range(len(rest)) if rest[i] > 0.015]
        R = [mw @ me.vertices[i].co for i in range(len(rest)) if rest[i] < -0.015]
        L = [p for p in L if 0.35 < p.z < 0.95]; R = [p for p in R if 0.35 < p.z < 0.95]
        kd = kdtree.KDTree(len(R))
        for i, p in enumerate(R): kd.insert(p, i)
        kd.balance()
        best = min(((kd.find(p)[2], p) for p in L), key=lambda t: t[0])
        kl = rig.matrix_world @ rig.pose.bones['calf_l'].head; kr = rig.matrix_world @ rig.pose.bones['calf_r'].head
        hl = rig.matrix_world @ rig.pose.bones['thigh_l'].head; hr = rig.matrix_world @ rig.pose.bones['thigh_r'].head
        al = rig.matrix_world @ rig.pose.bones['foot_l'].head; ar = rig.matrix_world @ rig.pose.bones['foot_r'].head
        print('DIAG f%02d hip x=%.3f/%.3f ankle x=%.3f/%.3f y=%.2f/%.2f' % (f, hl.x, hr.x, al.x, ar.x, al.y, ar.y))
        print('DIAG f%02d knees x=%.3f/%.3f z=%.2f/%.2f gapmin=%.3f at z=%.2f' % (f, kl.x, kr.x, kl.z, kr.z, best[0], best[1].z))
        ev.to_mesh_clear()
    for f in ([] if 'norender' in ARGS else (0, 6, 12, 18)):
        render(f"diag_{KIND}_front{f:02d}.png", (0, -3.2, 0.7), (0, 0, 0.7), f, 50)
        render(f"diag_{KIND}_side{f:02d}.png", (-2.4, 0.0, 0.65), (0, 0.0, 0.65), f, 50)
        render(f"diag_{KIND}_feet{f:02d}.png", (-0.9, -0.7, 0.45), (0, 0.05, 0.3), f, 40)
    render(f"diag_{KIND}_hands.png", (-0.7, -1.2, 1.25), (0, -0.5, 0.95), 0, 50)
    render(f"diag_{KIND}_rear.png", (0.5, 1.6, 0.6), (0, 0.1, 0.55), 6, 45)

if PREVIEW:
    render(f"prev_{TAG}_side.png", (-3.4, -0.1, 1.0), (0, -0.1, 0.8), 1, 50)
    render(f"prev_{TAG}_head.png", (-1.0, -1.4, 1.6), (0, -0.35, 1.35), 1, 60)
    render(f"prev_{TAG}_back.png", (-0.9, 3.0, 1.6), (0, 0, 0.8), 7, 50)
    render(f"prev_{TAG}_front.png", (-1.2, -2.4, 1.3), (0, -0.2, 0.95), 13, 55)
    g = bpy.data.objects.get('ground')
    if g: bpy.data.objects.remove(g, do_unlink=True)

# exportar (sin el suelo, la cámara ni la luz de las vistas previas)
for o in list(bpy.data.objects):
    if o.type in ('CAMERA', 'LIGHT') or o.name.startswith('ground'): bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, f"ciclista2_{TAG}.glb"), export_format='GLB', export_animations=True,
                          export_animation_mode='SCENE', export_skins=True, export_image_format='JPEG', export_jpeg_quality=85,
                          export_apply=False, export_yup=True, export_def_bones=True, export_optimize_animation_size=True)
params = dict(wheelR=G['wheelR'], frames=FRAMES, fps=24, bb=[0, G['bb'].z, -G['bb'].y])
with open(os.path.join(WORK, f"params_{TAG}.json"), "w") as f: json.dump(params, f)
print("DONE", KIND)

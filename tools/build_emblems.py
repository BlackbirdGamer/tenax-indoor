"""Puntos emblemáticos modelados por script (Blender en modo fondo, sin tarjeta gráfica).

uso:  python tools/build_emblems.py        (con el paquete «bpy» de PyPI, o blender -b -P tools/build_emblems.py)
salida: models/emblemas/<id>.glb  — pocos polígonos, colores por vértice, sin texturas.

Coordenadas locales de cada modelo: X a lo largo (el sentido de la ruta), Y arriba (0 = firme de la calzada),
Z de lado. La app (js/emblems.js) lo coloca en su sitio real y lo gira según la ruta.

Puente Nuevo de Ronda (1751-1793): sillares de arenisca dorada, 98 m desde el fondo del Tajo, unos 66 m de
largo arriba. Abajo un arco pequeño sobre el río, encima un gran macizo y luego el gran arco central con la
cámara (la antigua cárcel) y su ventana sobre la clave. Medidas y forma resumidas de fotos y descripciones
públicas (Ayuntamiento de Ronda, Wikipedia); no se copia ninguna imagen ni modelo ajeno."""
import bpy, bmesh, math, os
from mathutils import Vector, geometry

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'models', 'emblemas')

def hexc(h, k=1.0):
    h = h.lstrip('#'); return tuple(min(1, int(h[i:i + 2], 16) / 255 * k) for i in (0, 2, 4)) + (1.0,)

def arch(cx, half, y0, spring, n=10):
    """contorno de un hueco de arco de medio punto: base en y0, arranque en spring (sentido horario)"""
    pts = [(cx - half, y0), (cx - half, spring)]
    for k in range(1, n):
        a = math.pi - math.pi * k / n
        pts.append((cx + half * math.cos(a), spring + half * math.sin(a)))
    pts += [(cx + half, spring), (cx + half, y0)]
    return pts

def slab(bm, col, outer, holes, z0, z1, taper=None, inner_col=None):
    """muro con contorno «outer» (2D, X-Y) y huecos, de grosor z0..z1 (taper(y) ensancha por abajo)"""
    tz = taper or (lambda y: 1.0)
    loops = [outer] + holes
    tris = geometry.tessellate_polygon([[Vector((x, y, 0)) for x, y in l] for l in loops])
    flat = [p for l in loops for p in l]
    def V(p, z):
        x, y = p; return bm.verts.new((x, y, z * tz(y)))
    def shade(c, y):  # un poco más oscuro abajo, en la sombra del tajo
        k = 0.78 + 0.22 * max(0.0, min(1.0, (y + 98) / 98)); return (c[0] * k, c[1] * k, c[2] * k, 1.0)
    faces = []
    for z, flip in ((z1, False), (z0, True)):
        vs = [V(p, z) for p in flat]
        for t in tris:
            f = bm.faces.new([vs[i] for i in (t if not flip else t[::-1])]); faces.append((f, col))
    for li, l in enumerate(loops):
        c = col if li == 0 else (inner_col or col)
        for i in range(len(l)):
            a, b = l[i], l[(i + 1) % len(l)]
            q = [V(a, z0), V(b, z0), V(b, z1), V(a, z1)]
            f = bm.faces.new(q if li == 0 else q[::-1]); faces.append((f, c))
    return faces, shade

def build_puente_nuevo():
    """unos miles de triángulos: hiladas de sillares, dovelas en los arcos, contrafuertes, balcón de la cámara"""
    from shapely.geometry import Polygon, box as sbox
    bm = bmesh.new()
    col = bm.loops.layers.color.new('Col')
    stone, ring, band, dark = hexc('#c49c63'), hexc('#d2ad74'), hexc('#dcbb86'), hexc('#5a4630')
    H, top, bot = 98.0, 36.0, 15.0
    def shade(c, y, k2=1.0):
        k = (0.74 + 0.26 * max(0.0, min(1.0, (y + H) / H))) * k2
        return (min(1, c[0] * k), min(1, c[1] * k), min(1, c[2] * k), 1.0)
    def tri_fill(poly, z, flip, c, k2=1.0, thick=None):
        """rellena un polígono shapely (con huecos) en el plano z"""
        if poly.is_empty: return
        geoms = getattr(poly, 'geoms', [poly])
        for g in geoms:
            if g.geom_type != 'Polygon' or g.area < 1e-4: continue
            loops = [list(g.exterior.coords)[:-1]] + [list(i.coords)[:-1] for i in g.interiors]
            tris = geometry.tessellate_polygon([[Vector((x, y, 0)) for x, y in l] for l in loops])
            flat = [pt for l in loops for pt in l]
            for t in tris:
                idx = t if not flip else t[::-1]
                vs = [bm.verts.new((flat[i][0], flat[i][1], z * (thick(flat[i][1]) if thick else 1))) for i in idx]
                f = bm.faces.new(vs)
                for l in f.loops: l[col] = shade(c, l.vert.co.y, k2)
    def walls(poly, z0, z1, c, thick=None, k2=1.0):
        geoms = getattr(poly, 'geoms', [poly])
        for g in geoms:
            if g.geom_type != 'Polygon': continue
            for li, ring_ in enumerate([g.exterior] + list(g.interiors)):
                pts = list(ring_.coords)
                for i in range(len(pts) - 1):
                    (ax, ay), (bx, by) = pts[i], pts[i + 1]
                    t = (lambda y: thick(y) if thick else 1)
                    q = [bm.verts.new((ax, ay, z0 * t(ay))), bm.verts.new((bx, by, z0 * t(by))), bm.verts.new((bx, by, z1 * t(by))), bm.verts.new((ax, ay, z1 * t(ay)))]
                    f = bm.faces.new(q if (li == 0) == ring_.is_ccw else q[::-1])
                    for l in f.loops: l[col] = shade(c, l.vert.co.y, k2 * (0.86 if li else 1.0))
    outer = Polygon([(-bot, -H), (bot, -H), (top * 0.9, -34), (top, -2.2), (-top, -2.2), (-top * 0.9, -34)])
    low = Polygon(arch(0, 5.0, -H - 1, -93.0, 10))
    big = Polygon(arch(0, 11.0, -64.0, -38.0, 16))
    win = sbox(-1.4, -20.5, 1.4, -16.5)
    body = outer.difference(low).difference(big).difference(win)
    thick = lambda y: 1.0 + 0.2 * max(0.0, -y) / H      # más grueso abajo
    Z = 5.5
    # caras: hiladas de sillares de 1,6 m con un tono un poco distinto cada una (en las dos caras)
    y = -H
    k = 0
    while y < -2.2:
        y1 = min(-2.2, y + 1.6)
        b = body.intersection(sbox(-60, y, 60, y1))
        tone = 1.0 + (0.02 if k % 2 else -0.015) + (0.015 if k % 7 == 0 else 0)
        tri_fill(b, Z, False, stone, tone, thick)
        tri_fill(b, -Z, True, stone, tone, thick)
        y, k = y1, k + 1
    walls(body, -Z, Z, stone, thick)
    # dovelas: anillo de piedra clara alrededor de los dos arcos, que sobresale 0,35 m, a piezas
    for (cx, half, spring, n) in ((0, 11.0, -38.0, 21), (0, 5.0, -93.0, 11)):
        for i in range(n):
            a0, a1 = math.pi * i / n, math.pi * (i + 1) / n
            r0, r1 = half, half + (2.0 if half > 6 else 1.2)
            q = Polygon([(cx + r0 * math.cos(a0), spring + r0 * math.sin(a0)), (cx + r1 * math.cos(a0), spring + r1 * math.sin(a0)),
                         (cx + r1 * math.cos(a1), spring + r1 * math.sin(a1)), (cx + r0 * math.cos(a1), spring + r0 * math.sin(a1))])
            tone = 1.06 if i % 2 else 0.97
            for zf, fl in ((1, False), (-1, True)):
                zz = zf * (Z * thick(spring) + 0.35)
                tri_fill(q, zz, fl, ring, tone)
                walls(q, zf * Z * thick(spring), zz, ring, None, tone) if zf > 0 else walls(q, zz, zf * Z * thick(spring), ring, None, tone)
    # balcón de la cámara bajo la ventana y la ventana oscura
    for zf in (1, -1):
        tri_fill(win, zf * (Z * thick(-18) - 0.4), zf < 0, dark)
        bal = sbox(-2.4, -21.4, 2.4, -20.6)
        tri_fill(bal, zf * (Z * thick(-21) + 1.2), zf < 0, band)
        walls(bal, zf * Z * thick(-21) if zf > 0 else -(Z * thick(-21) + 1.2), (Z * thick(-21) + 1.2) if zf > 0 else -Z * thick(-21), band)
    # cornisa clara bajo el tablero, que sobresale
    cor = sbox(-top - 0.6, -2.2, top + 0.6, -0.4)
    for zf in (1, -1): tri_fill(cor, zf * 6.1, zf < 0, band, 1.05)
    walls(cor, -6.1, 6.1, band, None, 1.05)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    me = bpy.data.meshes.new('puente_nuevo'); bm.to_mesh(me); bm.free()
    return me

def export(me, name):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    # glTF es Y arriba: Blender es Z arriba, así que se gira (el exportador convierte Z→Y)
    me.transform(__import__('mathutils').Matrix.Rotation(math.radians(90), 4, 'X'))
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_apply=True, export_materials='NONE' if False else 'EXPORT',
                              export_vertex_color='ACTIVE', export_normals=True, export_yup=True)
    tri = sum(len(p.vertices) - 2 for p in me.polygons)
    print(f'{name}: {tri} triángulos, {os.path.getsize(path)} bytes')

bpy.ops.wm.read_factory_settings(use_empty=True)
export(build_puente_nuevo(), 'puente-nuevo-ronda')

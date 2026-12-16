"""Genera el ciclista 3D (glTF binario) para Rodillo 3D.

Crea models/ciclista_carretera.glb y models/ciclista_montana.glb, y js/rider-params.js
con las medidas que usa la animación (pedaleo con cinemática inversa de las piernas).

Ejes glTF: x = lateral (+x izquierda del ciclista), y = arriba, z = hacia delante.
Origen: en el suelo, bajo el eje del pedalier.

Uso:  py tools/make_rider.py
"""
import json, math, os, struct
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def srgb(r, g, b):
    return [round((c / 255) ** 2.2, 4) for c in (r, g, b)] + [1.0]


MATERIALS = {
    'jersey':   dict(color=srgb(255, 96, 10), rough=0.8, metal=0.0),
    'jersey2':  dict(color=srgb(245, 245, 245), rough=0.6, metal=0.0),
    'jersey3':  dict(color=srgb(22, 30, 48), rough=0.8, metal=0.0),
    'redlight': dict(color=srgb(255, 30, 30), rough=0.3, metal=0.0, emit=[1.0, 0.05, 0.05]),
    'frame_acc': dict(color=srgb(255, 96, 10), rough=0.4, metal=0.05),
    'shorts':   dict(color=srgb(12, 12, 15), rough=0.85, metal=0.0),
    'skin':     dict(color=srgb(226, 176, 146), rough=0.75, metal=0.0, emit=[0.06, 0.04, 0.03]),
    'helmet':   dict(color=srgb(240, 240, 240), rough=0.5, metal=0.0),
    'helmet2':  dict(color=srgb(255, 106, 20), rough=0.35, metal=0.0),
    'glasses':  dict(color=srgb(20, 24, 36), rough=0.12, metal=0.85, double=True),
    'shoes':    dict(color=srgb(28, 28, 32), rough=0.45, metal=0.0),
    'black':    dict(color=srgb(15, 15, 15), rough=0.8, metal=0.0),
    'socks':    dict(color=srgb(250, 250, 250), rough=0.8, metal=0.0),
    'tyre':     dict(color=srgb(22, 22, 22), rough=0.9, metal=0.0),
    'rim_road': dict(color=srgb(25, 25, 28), rough=0.3, metal=0.4),
    'rim_mtb':  dict(color=srgb(60, 60, 64), rough=0.35, metal=0.7),
    'metal':    dict(color=srgb(170, 170, 175), rough=0.3, metal=0.9),
    'darkmetal': dict(color=srgb(60, 60, 65), rough=0.35, metal=0.8),
    'frame_road': dict(color=srgb(238, 238, 240), rough=0.35, metal=0.05, emit=[0.22, 0.22, 0.23]),
    'frame_mtb':  dict(color=srgb(10, 110, 95), rough=0.45, metal=0.05),
    'fork_mtb':   dict(color=srgb(25, 25, 25), rough=0.6, metal=0.1),
    'stanchion':  dict(color=srgb(200, 160, 60), rough=0.2, metal=0.8),
    'bottle':   dict(color=srgb(235, 235, 235), rough=0.5, metal=0.0),
}


class Node:
    def __init__(self, name, translation=(0, 0, 0)):
        self.name = name
        self.translation = list(map(float, translation))
        self.prims = {}  # material -> [pos list, nrm list, idx list]

    def _get(self, mat):
        return self.prims.setdefault(mat, [[], [], []])

    def add(self, mat, pos, nrm, idx):
        p, n, i = self._get(mat)
        base = sum(len(a) for a in p)
        p.append(np.asarray(pos, np.float32))
        n.append(np.asarray(nrm, np.float32))
        i.append(np.asarray(idx, np.uint32) + base)


def _norm(v):
    v = np.asarray(v, float)
    l = np.linalg.norm(v)
    return v / l if l > 1e-12 else v


def _frame(axis):
    a = _norm(axis)
    ref = np.array([1.0, 0, 0]) if abs(a[0]) < 0.9 else np.array([0, 0, 1.0])
    u = _norm(ref - ref.dot(a) * a)
    v = np.cross(a, u)
    return a, u, v


def _grid_indices(rings, seg):
    idx = []
    for r in range(rings - 1):
        for s in range(seg):
            a = r * (seg + 1) + s
            b = a + seg + 1
            idx += [a, b, a + 1, a + 1, b, b + 1]
    return idx


def tube(node, mat, p0, p1, radii, seg=18, sx=1.0, caps=True):
    """Tubo de p0 a p1. radii: radio, o lista de (t, radio). sx escala la sección en el eje lateral."""
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    if not isinstance(radii, (list, tuple)):
        radii = [(0.0, radii), (1.0, radii)]
    elif not isinstance(radii[0], (list, tuple)):
        radii = [(0.0, radii[0]), (1.0, radii[1])]
    a, u, v = _frame(p1 - p0)
    L = np.linalg.norm(p1 - p0)
    pos, nrm = [], []
    for t, r in radii:
        c = p0 + (p1 - p0) * t
        for s in range(seg + 1):
            th = 2 * math.pi * s / seg
            ct, st = math.cos(th), math.sin(th)
            pos.append(c + r * sx * ct * u + r * st * v)
            nrm.append(_norm(ct / sx * u + st * v))
    node.add(mat, pos, nrm, _grid_indices(len(radii), seg))
    if caps:
        ellipsoid(node, mat, p0, (radii[0][1] * sx, radii[0][1], radii[0][1]), axis=a, seg=seg)
        ellipsoid(node, mat, p1, (radii[-1][1] * sx, radii[-1][1], radii[-1][1]), axis=a, seg=seg)


def ellipsoid(node, mat, c, radii, axis=(0, 0, 1), seg=18, lat=(-90, 90), lon=(0, 360)):
    """Elipsoide (o parte de él). radii = (lateral, perpendicular, a lo largo de axis)."""
    c = np.asarray(c, float)
    a, u, v = _frame(axis)
    rx, ry, rz = radii
    rings = max(4, seg // 2)
    pos, nrm = [], []
    for i in range(rings + 1):
        ph = math.radians(lat[0] + (lat[1] - lat[0]) * i / rings)
        for s in range(seg + 1):
            th = math.radians(lon[0] + (lon[1] - lon[0]) * s / seg)
            x, y, z = math.cos(ph) * math.cos(th), math.cos(ph) * math.sin(th), math.sin(ph)
            pos.append(c + rx * x * u + ry * y * v + rz * z * a)
            nrm.append(_norm((x / rx) * u + (y / ry) * v + (z / rz) * a))
    node.add(mat, pos, nrm, _grid_indices(rings + 1, seg))


def head_shell(node, mat, c, radii, lat, lon, seg=24):
    """Parte de un elipsoide con 'arriba' = +y y 'delante' = +z (para casco y gafas)."""
    c = np.asarray(c, float)
    rx, ry, rz = radii
    rings = max(4, seg // 2)
    pos, nrm = [], []
    for i in range(rings + 1):
        ph = math.radians(lat[0] + (lat[1] - lat[0]) * i / rings)
        for s in range(seg + 1):
            th = math.radians(lon[0] + (lon[1] - lon[0]) * s / seg)  # 0 = delante
            x, y, z = math.cos(ph) * math.sin(th), math.sin(ph), math.cos(ph) * math.cos(th)
            pos.append(c + np.array([rx * x, ry * y, rz * z]))
            nrm.append(_norm([x / rx, y / ry, z / rz]))
    node.add(mat, pos, nrm, _grid_indices(rings + 1, seg))


def torus(node, mat, c, R, r_rad, r_lat, seg=64, tseg=12):
    """Toro en el plano y-z (rueda que gira sobre el eje x)."""
    c = np.asarray(c, float)
    pos, nrm = [], []
    for i in range(seg + 1):
        th = 2 * math.pi * i / seg
        radial = np.array([0, math.cos(th), math.sin(th)])
        for j in range(tseg + 1):
            ph = 2 * math.pi * j / tseg
            pos.append(c + radial * (R + r_rad * math.cos(ph)) + np.array([r_lat * math.sin(ph), 0, 0]))
            nrm.append(_norm(radial * math.cos(ph) / r_rad + np.array([math.sin(ph) / r_lat, 0, 0])))
    idx = []
    for i in range(seg):
        for j in range(tseg):
            a = i * (tseg + 1) + j
            b = a + tseg + 1
            idx += [a, a + 1, b, a + 1, b + 1, b]
    node.add(mat, pos, nrm, idx)


def disk(node, mat, c, r, thick, seg=40):
    """Disco perpendicular al eje x (plato, piñones, discos de freno)."""
    c = np.asarray(c, float)
    tube(node, mat, c - [thick / 2, 0, 0], c + [thick / 2, 0, 0], r, seg=seg, caps=False)
    for side in (-1, 1):
        cc = c + [side * thick / 2, 0, 0]
        pos = [cc] + [cc + r * np.array([0, math.cos(2 * math.pi * s / seg), math.sin(2 * math.pi * s / seg)]) for s in range(seg + 1)]
        nrm = [[side, 0, 0]] * len(pos)
        idx = []
        for s in range(seg):
            idx += [0, s + 1, s + 2] if side > 0 else [0, s + 2, s + 1]
        node.add(mat, pos, nrm, idx)


def box(node, mat, c, size):
    c = np.asarray(c, float)
    hx, hy, hz = np.asarray(size, float) / 2
    faces = [((1, 0, 0), (0, 1, 0), (0, 0, 1)), ((-1, 0, 0), (0, 0, 1), (0, 1, 0)),
             ((0, 1, 0), (0, 0, 1), (1, 0, 0)), ((0, -1, 0), (1, 0, 0), (0, 0, 1)),
             ((0, 0, 1), (1, 0, 0), (0, 1, 0)), ((0, 0, -1), (0, 1, 0), (1, 0, 0))]
    h = np.array([hx, hy, hz])
    for n, a, b in faces:
        n, a, b = map(np.array, (n, a, b))
        pts = [c + h * (n + sa * a + sb * b) for sa, sb in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        node.add(mat, pts, [n] * 4, [0, 1, 2, 0, 2, 3])


def two_bone(root, target, l1, l2, pole):
    """Codo/rodilla: punto intermedio entre root y target, hacia el lado de 'pole'."""
    root, target = np.asarray(root, float), np.asarray(target, float)
    d = target - root
    dist = min(np.linalg.norm(d), l1 + l2 - 1e-4)
    a = _norm(d)
    x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
    h = math.sqrt(max(0.0, l1 * l1 - x * x))
    p = _norm(np.asarray(pole, float) - np.asarray(pole, float).dot(a) * a)
    return root + a * x + p * h


# ---------------------------------------------------------------- parámetros
KINDS = {
    'carretera': dict(
        wheelR=0.340, tyre=0.014, axleR=(0.340, -0.410), axleF=(0.340, 0.600), bb=0.270,
        saddle=(0.975, -0.200), seatCluster=(0.80, -0.157), headTop=(0.82, 0.445), headBot=(0.655, 0.490),
        hip=(1.035, -0.150), pelvis=(1.060, -0.120), chest=(1.335, 0.290), head=(1.495, 0.445),
        shoulderX=0.190, hands=(0.200, 0.915, 0.585), frame='frame_road', rim='rim_road',
    ),
    'montana': dict(
        wheelR=0.370, tyre=0.030, axleR=(0.370, -0.440), axleF=(0.370, 0.720), bb=0.330,
        saddle=(1.020, -0.210), seatCluster=(0.84, -0.170), headTop=(0.90, 0.470), headBot=(0.75, 0.530),
        hip=(1.075, -0.160), pelvis=(1.095, -0.130), chest=(1.440, 0.215), head=(1.610, 0.335),
        shoulderX=0.180, hands=(0.300, 1.020, 0.500), frame='frame_mtb', rim='rim_mtb',
    ),
}
COMMON = dict(crank=0.1725, pedalX=0.105, legX=0.098, thigh=0.45, shin=0.43, ankleOff=(0.080, -0.060))


def P(yz, x=0.0):
    return np.array([x, yz[0], yz[1]], float)


def build(kind):
    k = {**COMMON, **KINDS[kind]}
    mtb = kind == 'montana'
    F = k['frame']
    nodes = []

    # ---------------- bici (estática)
    bike = Node('bike')
    BB = P((k['bb'], 0))
    ST, HT, HB, S = P(k['seatCluster']), P(k['headTop']), P(k['headBot']), P(k['saddle'])
    AR, AF = P(k['axleR']), P(k['axleF'])
    tr = 0.024 if mtb else 0.018
    tube(bike, F, BB, ST, tr)
    tube(bike, F, ST, HT, tr * 0.95)
    tube(bike, F, BB, HB, tr * 1.35)
    tube(bike, F, HB, HT, tr * 1.25)
    tube(bike, 'black', ST, S - [0, 0.025, 0], 0.0135)
    ellipsoid(bike, 'black', S - [0, 0.012, -0.01], (0.065, 0.022, 0.135))
    ellipsoid(bike, 'black', S - [0, 0.005, 0.10], (0.075, 0.025, 0.06))
    for sx in (-1, 1):
        tube(bike, F, BB + [sx * 0.03, 0, -0.02], AR + [sx * 0.065, 0, 0], tr * 0.65)
        tube(bike, F, ST + [sx * 0.02, -0.02, 0], AR + [sx * 0.065, 0, 0], tr * 0.55)
    if mtb:
        crown = HB - [0, 0.06, -0.01]
        tube(bike, 'fork_mtb', HB, crown, 0.02)
        for sx in (-1, 1):
            top = crown + [sx * 0.065, 0, 0]
            mid = top + (AF + [sx * 0.065, 0, 0] - top) * 0.45
            tube(bike, 'stanchion', top, mid, 0.017)
            tube(bike, 'fork_mtb', mid - (mid - top) * 0.1, AF + [sx * 0.065, 0, 0], 0.022)
        tube(bike, 'fork_mtb', crown + [-0.075, 0, 0], crown + [0.075, 0, 0], 0.018)
        # potencia y manillar plano
        stemEnd = HT + [0, 0.04, 0.07]
        tube(bike, 'black', HT, HT + [0, 0.04, 0], 0.018)
        tube(bike, 'black', HT + [0, 0.035, 0], stemEnd, 0.017)
        bar_y, bar_z = k['hands'][1] - 0.005, k['hands'][2]
        tube(bike, 'black', [-0.37, bar_y - 0.01, bar_z - 0.01], [0.37, bar_y - 0.01, bar_z - 0.01], 0.0115)
        tube(bike, 'black', stemEnd, [0, bar_y - 0.01, bar_z - 0.01], 0.016, caps=True)
        for sx in (-1, 1):
            tube(bike, 'black', [sx * 0.25, bar_y - 0.01, bar_z - 0.01], [sx * 0.37, bar_y - 0.01, bar_z - 0.01], 0.017)
            tube(bike, 'darkmetal', [sx * 0.21, bar_y - 0.005, bar_z], [sx * 0.21, bar_y - 0.02, bar_z + 0.09], 0.006)
    else:
        for sx in (-1, 1):
            tube(bike, F, HB + [sx * 0.025, 0, 0], AF + [sx * 0.05, 0, 0], [0.016, 0.009])
        stemEnd = HT + [0, 0.045, 0.10]
        tube(bike, 'black', HT, HT + [0, 0.045, 0], 0.016)
        tube(bike, 'black', HT + [0, 0.04, 0], stemEnd, 0.016)
        hx, hy, hz = k['hands']
        ty, tz = stemEnd[1], stemEnd[2]
        tube(bike, 'black', [-hx, ty, tz], [hx, ty, tz], 0.0125)
        for sx in (-1, 1):
            x = sx * hx
            pts = [[x, ty, tz], [x, ty + 0.01, tz + 0.06], [x, ty - 0.03, tz + 0.10], [x, ty - 0.10, tz + 0.10],
                   [x, ty - 0.14, tz + 0.06], [x, ty - 0.14, tz]]
            for a, b in zip(pts[:-1], pts[1:]):
                tube(bike, 'black', a, b, 0.0125)
            ellipsoid(bike, 'black', [x, ty + 0.035, tz + 0.06], (0.018, 0.028, 0.045))
    lp = ST + (S - ST) * 0.35 - [0, 0, 0.03]
    box(bike, 'black', lp, (0.03, 0.05, 0.02))
    box(bike, 'redlight', lp - [0, 0, 0.011], (0.022, 0.04, 0.004))
    if not mtb:
        tube(bike, 'frame_acc', BB + (HB - BB) * 0.55, BB + (HB - BB) * 0.8, tr * 1.38, caps=False)
        tube(bike, 'frame_acc', ST + (HT - ST) * 0.1, ST + (HT - ST) * 0.25, tr * 1.0, caps=False)
    # transmisión: plato, cadena y piñones
    disk(bike, 'darkmetal', BB + [-0.055, 0, 0], 0.095 if mtb else 0.105, 0.006)
    disk(bike, 'darkmetal', AR + [-0.05, 0, 0], 0.06, 0.03)
    rr = 0.095 if mtb else 0.105
    tube(bike, 'darkmetal', BB + [-0.055, rr, 0], AR + [-0.055, 0.06, 0], 0.004, seg=6)
    tube(bike, 'darkmetal', BB + [-0.055, -rr, 0], AR + [-0.055, -0.06, 0], 0.004, seg=6)
    tube(bike, 'darkmetal', BB + [-0.08, 0, 0], BB + [0.08, 0, 0], 0.02)
    # bidón
    dtv = _norm(HB - BB)
    perp = np.array([0, dtv[2], -dtv[1]]) * -1
    bc = BB + (HB - BB) * 0.45 + perp * 0.05
    tube(bike, 'bottle', bc - dtv * 0.1, bc + dtv * 0.1, 0.034)
    if mtb:
        disk(bike, 'metal', AR + [0.06, 0, 0], 0.085, 0.003)
    nodes.append(bike)

    # ---------------- ruedas (giran sobre su eje)
    for name, axle in (('wheel_rear', AR), ('wheel_front', AF)):
        w = Node(name, axle)
        R, t = k['wheelR'], k['tyre']
        torus(w, 'tyre', [0, 0, 0], R - t, t, t * (1.0 if mtb else 0.9))
        if mtb:  # tacos
            for i in range(72):
                th = 2 * math.pi * i / 72
                c = np.array([0.0, math.cos(th), math.sin(th)]) * (R - 0.004)
                for sx in ((-0.016, 0.016) if i % 2 else (0.0,)):
                    box(w, 'tyre', c + [sx, 0, 0], (0.012, 0.01, 0.014))
        rimR = R - 2 * t - 0.012
        if mtb:
            torus(w, k['rim'], [0, 0, 0], rimR, 0.012, 0.014, tseg=8)
        else:
            torus(w, k['rim'], [0, 0, 0], rimR - 0.028, 0.040, 0.011, tseg=10)
        tube(w, 'darkmetal', [-0.05, 0, 0], [0.05, 0, 0], 0.02)
        n_sp = 28 if mtb else 20
        for i in range(n_sp):
            th = 2 * math.pi * (i + 0.5 * (i % 2)) / n_sp
            side = 0.03 if i % 2 else -0.03
            a = np.array([side, 0.022 * math.cos(th), 0.022 * math.sin(th)])
            rr_ = rimR - (0.02 if mtb else 0.06)
            b = np.array([0.0, rr_ * math.cos(th), rr_ * math.sin(th)])
            tube(w, 'metal', a, b, 0.0013, seg=5, caps=False)
        if mtb and name == 'wheel_front':
            disk(w, 'metal', [0.06, 0, 0], 0.09, 0.003)
        nodes.append(w)

    # ---------------- bielas y pedales
    crank = Node('crank', BB)
    for sx, sign in ((-1, -1), (1, 1)):  # derecha (-x) hacia abajo, izquierda hacia arriba
        a = np.array([sx * 0.08, 0, 0])
        b = np.array([sx * 0.08, sign * k['crank'], 0])
        tube(crank, 'darkmetal', a, b, [0.016, 0.011], sx=0.55)
    nodes.append(crank)
    for side, sx in (('R', -1), ('L', 1)):
        p = Node('pedal_' + side)
        box(p, 'black', [sx * k['pedalX'], 0, 0], (0.075, 0.016, 0.06))
        tube(p, 'metal', [sx * 0.085, 0, 0], [sx * 0.07, 0, 0], 0.006, caps=False)
        nodes.append(p)

    # ---------------- cuerpo (tronco, brazos y cabeza; estático)
    body = Node('body')
    PEL, CH, HD = P(k['pelvis']), P(k['chest']), P(k['head'])
    ellipsoid(body, 'shorts', PEL, (0.155, 0.10, 0.12), axis=CH - PEL)
    spine = CH - PEL
    prof = lambda t: 0.112 + 0.022 * min(1.0, t / 0.8) - (0.02 * (t - 0.85) / 0.15 if t > 0.85 else 0)
    def seg(mat, t0, t1, grow=0.0):
        tube(body, mat, PEL + spine * t0, PEL + spine * t1,
             [(u, prof(t0 + (t1 - t0) * u) + grow) for u in (0, 0.5, 1)], sx=1.45 + 0.1 * t1, caps=False)
    seg('jersey3', 0.08, 0.46)
    seg('jersey2', 0.44, 0.52, 0.004)
    seg('jersey', 0.50, 1.0)
    ellipsoid(body, 'jersey', CH, (0.18, 0.10, 0.09), axis=spine)
    # bolsillos traseros
    for sx in (-0.075, 0, 0.075):
        box(body, 'jersey3', PEL + spine * 0.3 + [sx, 0.07, -0.13], (0.065, 0.07, 0.02))
    # franjas blancas laterales del maillot
    neck0, neck1 = CH + [0, 0.035, 0.03], HD + [0, -0.085, -0.04]
    tube(body, 'skin', neck0, neck1, 0.045)
    tube(body, 'jersey2', neck0 - (neck1 - neck0) * 0.05, neck0 + (neck1 - neck0) * 0.25, 0.052, caps=False)
    ellipsoid(body, 'skin', HD, (0.072, 0.092, 0.09), axis=[0, 0, 1])  # cabeza
    ellipsoid(body, 'skin', HD + [0, -0.075, 0.035], (0.05, 0.045, 0.05), axis=[0, 0, 1])  # mandíbula
    ellipsoid(body, 'skin', HD + [0, -0.01, 0.092], (0.013, 0.02, 0.018), axis=[0, 0, 1])  # nariz
    # casco
    head_shell(body, 'helmet', HD + [0, 0.0, -0.022], (0.098, 0.118, 0.145), lat=(6, 90), lon=(-180, 180))
    head_shell(body, 'helmet2', HD + [0, 0.0, -0.012], (0.1, 0.12, 0.134), lat=(6, 16), lon=(-180, 180))
    for sx in (-1, 1):  # ventilaciones (franjas oscuras)
        head_shell(body, 'black', HD + [sx * 0.03, 0.0, -0.012], (0.072, 0.12, 0.135), lat=(40, 62), lon=(-25, 25))
    for sx in (-1, 1):  # correas
        tube(body, 'black', HD + [sx * 0.085, 0.01, -0.01], HD + [sx * 0.06, -0.09, 0.04], 0.004, seg=6)
    # gafas
    head_shell(body, 'glasses', HD + [0, 0.012, 0.004], (0.086, 0.10, 0.102), lat=(-6, 14), lon=(-75, 75))
    for sx in (-1, 1):
        tube(body, 'black', HD + [sx * 0.08, 0.025, 0.04], HD + [sx * 0.082, 0.03, -0.05], 0.003, seg=6)
    # brazos (codo con cinemática inversa, hacia fuera y abajo)
    hx, hy, hz = k['hands']
    for sx in (-1, 1):
        sh = CH + [sx * k['shoulderX'], -0.02, -0.01]
        hand = np.array([sx * hx, hy + 0.025, hz - 0.01])
        el = two_bone(sh, hand, 0.30, 0.29, pole=[sx * 0.5, -0.6, -0.3])
        ellipsoid(body, 'jersey', sh, (0.065, 0.06, 0.06), axis=el - sh)
        mid = sh + (el - sh) * 0.55
        tube(body, 'jersey', sh, mid, [0.052, 0.046], caps=False)
        tube(body, 'jersey2', mid - (el - sh) * 0.04, mid + (el - sh) * 0.01, 0.048, caps=False)
        tube(body, 'skin', mid, el, [(0, 0.041), (1, 0.036)])
        tube(body, 'skin', el, hand - (hand - el) * 0.12, [(0, 0.037), (0.4, 0.038), (1, 0.027)])
        ellipsoid(body, 'black', hand, (0.03, 0.028, 0.052), axis=hand - el)
    nodes.append(body)

    # ---------------- piernas (cadera → rodilla → tobillo; pie aparte)
    for side, sx in (('R', -1), ('L', 1)):
        lx = sx * k['legX']
        hipP = P(k['hip'], lx)
        th = Node('thigh_' + side, hipP)
        L1 = k['thigh']
        tube(th, 'shorts', [0, 0, 0], [0, -L1 * 0.8, 0], [(0, 0.085), (0.5, 0.078), (1.0, 0.064)])
        tube(th, 'shorts', [0, -L1 * 0.76, 0], [0, -L1 * 0.8, 0], 0.067, caps=False)
        tube(th, 'skin', [0, -L1 * 0.79, 0], [0, -L1, 0], [(0, 0.06), (1, 0.052)])
        nodes.append(th)
        sh = Node('shin_' + side, hipP)
        L2 = k['shin']
        tube(sh, 'skin', [0, 0, 0], [0, -L2 * 0.82, 0], [(0, 0.05), (0.3, 0.056), (0.7, 0.042), (1, 0.036)])
        tube(sh, 'socks', [0, -L2 * 0.8, 0], [0, -L2, 0], [(0, 0.038), (1, 0.035)])
        nodes.append(sh)
        ft = Node('foot_' + side, hipP)
        ellipsoid(ft, 'shoes', [0, -0.045, 0.045], (0.045, 0.042, 0.125), axis=[0, -0.15, 1])
        ellipsoid(ft, 'black', [0, -0.072, 0.05], (0.043, 0.014, 0.122), axis=[0, -0.1, 1])
        nodes.append(ft)

    params = dict(
        bb=[0, k['bb'], 0], crank=k['crank'], pedalX=k['pedalX'], legX=k['legX'],
        hip=[k['legX'], k['hip'][0], k['hip'][1]], thigh=k['thigh'], shin=k['shin'],
        ankleOff=list(k['ankleOff']), wheelR=k['wheelR'],
        axleR=[0, *k['axleR']], axleF=[0, *k['axleF']],
    )
    return nodes, params


# ---------------------------------------------------------------- glb
def write_glb(path, nodes):
    mats = list(MATERIALS)
    bin_ = bytearray()
    views, accessors, meshes, gnodes = [], [], [], []

    def add_view(data, target):
        while len(bin_) % 4:
            bin_.append(0)
        off = len(bin_)
        bin_.extend(data)
        views.append(dict(buffer=0, byteOffset=off, byteLength=len(data), target=target))
        return len(views) - 1

    used = set()
    for n in nodes:
        prims = []
        for mat, (p, nr, idx) in n.prims.items():
            P_ = np.concatenate(p).astype(np.float32)
            N_ = np.concatenate(nr).astype(np.float32)
            I_ = np.concatenate(idx).astype(np.uint32)
            vp = add_view(P_.tobytes(), 34962)
            accessors.append(dict(bufferView=vp, componentType=5126, count=len(P_), type='VEC3',
                                  min=P_.min(0).tolist(), max=P_.max(0).tolist()))
            ap = len(accessors) - 1
            vn = add_view(N_.tobytes(), 34962)
            accessors.append(dict(bufferView=vn, componentType=5126, count=len(N_), type='VEC3'))
            an = len(accessors) - 1
            vi = add_view(I_.tobytes(), 34963)
            accessors.append(dict(bufferView=vi, componentType=5125, count=len(I_), type='SCALAR'))
            ai = len(accessors) - 1
            prims.append(dict(attributes=dict(POSITION=ap, NORMAL=an), indices=ai, material=mats.index(mat)))
            used.add(mat)
        meshes.append(dict(name=n.name, primitives=prims))
        gnodes.append(dict(name=n.name, mesh=len(meshes) - 1, translation=n.translation))
    materials = []
    for m in mats:
        d = MATERIALS[m]
        materials.append(dict(name=m, doubleSided=bool(d.get('double')), pbrMetallicRoughness=dict(
            baseColorFactor=d['color'], metallicFactor=d['metal'], roughnessFactor=d['rough']),
            **({'emissiveFactor': d['emit']} if d.get('emit') else {})))
    gltf = dict(asset=dict(version='2.0', generator='Rodillo 3D make_rider.py'),
                scene=0, scenes=[dict(nodes=list(range(len(gnodes))))], nodes=gnodes, meshes=meshes,
                materials=materials, accessors=accessors, bufferViews=views,
                buffers=[dict(byteLength=len(bin_))])
    js = json.dumps(gltf, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    while len(bin_) % 4:
        bin_.append(0)
    total = 12 + 8 + len(js) + 8 + len(bin_)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack('<II', len(bin_), 0x004E4942)); f.write(bin_)
    return total


if __name__ == '__main__':
    os.makedirs(os.path.join(ROOT, 'models'), exist_ok=True)
    all_params = {}
    for kind in KINDS:
        nodes, params = build(kind)
        size = write_glb(os.path.join(ROOT, 'models', f'ciclista_{kind}.glb'), nodes)
        all_params[kind] = params
        print(kind, size // 1024, 'KB')
    with open(os.path.join(ROOT, 'js', 'rider-params.js'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('// Generado por tools/make_rider.py: medidas del ciclista 3D (ejes glTF: x lateral, y arriba, z delante).\n')
        f.write('export const RIDER_PARAMS = ' + json.dumps(all_params, indent=2) + ';\n')

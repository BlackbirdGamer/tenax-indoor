"""Edificios del Catastro (huella exacta, plantas y, si están, uso y año) alrededor de una ruta GPX,
sacados de los archivos INSPIRE del Catastro ya descargados en el ordenador, y guardados junto a la ruta
como <ruta>.edificios.json. Así la app no tiene que preguntar al Catastro mientras se rueda.

Uso:
  py tools/catastro_ruta.py samples/ruta.gpx DATOS [DATOS ...] [--franja 300] [--salida archivo.json]

DATOS puede ser:
  - un A.ES.SDGC.BU.<municipio>.buildingpart.gml (partes de edificio: planta y número de plantas)
  - un A.ES.SDGC.BU.<municipio>.building.gml (edificio entero: uso y año de construcción)
  - el zip del municipio tal como lo da el Catastro (se leen los dos de dentro sin descomprimir nada)
  - una carpeta: se usan todos los anteriores que haya dentro

No descarga nada ni necesita librerías: solo lee los archivos que se le dan.
Fuente: Dirección General del Catastro (servicio de descargas INSPIRE)."""
import argparse, io, json, math, os, re, sys, zipfile

# ---------- UTM <-> geográficas (ETRS89 = GRS80, a efectos prácticos igual que WGS84), series de Krüger ----------
A_ = 6378137.0
F_ = 1 / 298.257222101
K0 = 0.9996
N_ = F_ / (2 - F_)
AA = A_ / (1 + N_) * (1 + N_ ** 2 / 4 + N_ ** 4 / 64)
ALPHA = (N_ / 2 - 2 * N_ ** 2 / 3 + 5 * N_ ** 3 / 16, 13 * N_ ** 2 / 48 - 3 * N_ ** 3 / 5, 61 * N_ ** 3 / 240)
BETA = (N_ / 2 - 2 * N_ ** 2 / 3 + 37 * N_ ** 3 / 96, N_ ** 2 / 48 + N_ ** 3 / 15, 17 * N_ ** 3 / 480)
DELTA = (2 * N_ - 2 * N_ ** 2 / 3 - 2 * N_ ** 3, 7 * N_ ** 2 / 3 - 8 * N_ ** 3 / 5, 56 * N_ ** 3 / 15)
E2 = 2 * math.sqrt(N_) / (1 + N_)


def to_utm(lat, lon, zone):
    lon0 = math.radians(zone * 6 - 183)
    p, l = math.radians(lat), math.radians(lon) - lon0
    t = math.sinh(math.atanh(math.sin(p)) - E2 * math.atanh(E2 * math.sin(p)))
    xi, eta = math.atan2(t, math.cos(l)), math.atanh(math.sin(l) / math.sqrt(1 + t * t))
    x, y = eta, xi
    for j, a in enumerate(ALPHA, 1):
        x += a * math.cos(2 * j * xi) * math.sinh(2 * j * eta)
        y += a * math.sin(2 * j * xi) * math.cosh(2 * j * eta)
    return 500000 + K0 * AA * x, K0 * AA * y


def from_utm(e, n, zone):
    xi, eta = n / (K0 * AA), (e - 500000) / (K0 * AA)
    x, y = xi, eta
    for j, b in enumerate(BETA, 1):
        x -= b * math.sin(2 * j * xi) * math.cosh(2 * j * eta)
        y -= b * math.cos(2 * j * xi) * math.sinh(2 * j * eta)
    chi = math.asin(math.sin(x) / math.cosh(y))
    p = chi
    for j, d in enumerate(DELTA, 1):
        p += d * math.sin(2 * j * chi)
    return math.degrees(p), zone * 6 - 183 + math.degrees(math.atan2(math.sinh(y), math.cos(x)))


def zona_de(srs):
    """Zona UTM del srsName del Catastro: EPSG 25828-25831 (ETRS89) o 32628 (Canarias, WGS84)."""
    m = re.search(r'EPSG::?(\d+)', srs or '')
    code = int(m.group(1)) if m else 0
    if 25828 <= code <= 25831: return code - 25800
    if 32628 <= code <= 32631: return code - 32600
    if code == 4326: return 0  # ya en grados
    sys.exit(f'Sistema de coordenadas no previsto: {srs}')


# ---------- la ruta ----------
def leer_gpx(path):
    txt = open(path, encoding='utf-8').read()
    pts = [(float(a), float(b)) for a, b in re.findall(r'<trkpt[^>]*lat="([-0-9.]+)"[^>]*lon="([-0-9.]+)"', txt)]
    if not pts:
        pts = [(float(b), float(a)) for a, b in re.findall(r'<trkpt[^>]*lon="([-0-9.]+)"[^>]*lat="([-0-9.]+)"', txt)]
    if len(pts) < 2: sys.exit('El GPX no tiene track')
    return pts


class Franja:
    """Celdas de 50 m que tocan la franja alrededor del track, en las coordenadas UTM de una zona."""
    CEL = 50.0

    def __init__(self, pts, zone, ancho):
        self.zone, self.cells = zone, set()
        r = int(math.ceil(ancho / self.CEL))
        prev = None
        for la, lo in pts:
            cur = to_utm(la, lo, zone) if zone else (lo, la)
            # puntos cada 25 m como mucho a lo largo del track, para no dejar huecos
            seg = [cur] if prev is None else [(prev[0] + (cur[0] - prev[0]) * k / n, prev[1] + (cur[1] - prev[1]) * k / n)
                                              for n in [max(1, int(math.hypot(cur[0] - prev[0], cur[1] - prev[1]) / 25))] for k in range(1, n + 1)]
            for x, y in seg:
                cx, cy = int(x // self.CEL), int(y // self.CEL)
                for i in range(-r, r + 1):
                    for j in range(-r, r + 1):
                        if (i * i + j * j) * self.CEL * self.CEL <= (ancho + self.CEL) ** 2: self.cells.add((cx + i, cy + j))
            prev = cur

    def dentro(self, x, y):
        return (int(x // self.CEL), int(y // self.CEL)) in self.cells


# ---------- archivos del Catastro ----------
def fuentes(datos):
    """(nombre, abrir) de cada GML: sueltos, dentro de zips o en carpetas."""
    out = []
    for d in datos:
        if os.path.isdir(d):
            for raiz, _, fs in os.walk(d):
                out += fuentes([os.path.join(raiz, f) for f in sorted(fs) if re.search(r'\.(gml|zip)$', f, re.I)])
        elif d.lower().endswith('.zip'):
            z = zipfile.ZipFile(d)
            for n in z.namelist():
                if re.search(r'\.building(part)?\.gml$', n, re.I): out.append((n, lambda z=z, n=n: z.open(n)))
        elif re.search(r'\.building(part)?\.gml$', d, re.I):
            out.append((d, lambda d=d: open(d, 'rb')))
    return out


def trozos(f, etiqueta):
    """Va dando cada <etiqueta ...>...</etiqueta> del GML sin cargar el archivo entero (los hay de cientos de MB)."""
    abre, cierra = ('<' + etiqueta + ' ').encode(), ('</' + etiqueta + '>').encode()
    buf = b''
    for bloque in iter(lambda: f.read(1 << 22), b''):
        buf += bloque
        while True:
            i = buf.find(abre)
            if i < 0: buf = buf[-len(abre):]; break
            j = buf.find(cierra, i)
            if j < 0: buf = buf[i:]; break
            yield buf[i:j].decode('latin-1')
            buf = buf[j + len(cierra):]


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('gpx')
    ap.add_argument('datos', nargs='+')
    ap.add_argument('--franja', type=float, default=300, help='metros a cada lado del track (300)')
    ap.add_argument('--salida')
    a = ap.parse_args()
    pts = leer_gpx(a.gpx)
    salida = a.salida or re.sub(r'\.gpx$', '', a.gpx, flags=re.I) + '.edificios.json'
    franjas, partes, attrs, leidos = {}, [], {}, 0

    for nombre, abrir in fuentes(a.datos):
        es_parte = nombre.lower().endswith('buildingpart.gml')
        print('Leyendo', os.path.basename(nombre))
        with abrir() as f:
            for t in trozos(f, 'bu-ext2d:BuildingPart' if es_parte else 'bu-ext2d:Building'):
                leidos += 1
                bid = re.search(r'gml:id="([^"]+)"', t)
                if not bid: continue
                bid = re.sub(r'_part\d+$', '', bid.group(1)).replace('ES.SDGC.BU.', '')
                if not es_parte:
                    year = re.search(r'<bu-core2d:beginning>(\d{4})', t)
                    use = re.search(r'currentUse>([^<]+)<', t)
                    attrs[bid] = [int(year.group(1)) if year else 0, use.group(1).strip() if use else '']
                    continue
                fl = re.search(r'numberOfFloorsAboveGround>\s*(\d+)\s*<', t)
                fl = int(fl.group(1)) if fl else 0
                if fl < 1: continue  # patios, piscinas y sótanos: sin volumen sobre el suelo
                srs = re.search(r'srsName="([^"]+)"', t)
                zone = zona_de(srs.group(1) if srs else '')
                fr = franjas.get(zone) or franjas.setdefault(zone, Franja(pts, zone, a.franja))
                for patch in re.split(r'<gml:(?:PolygonPatch|Polygon)[ >]', t)[1:]:
                    rings = []
                    for kind, pl in re.findall(r'<gml:(exterior|interior)>[\s\S]*?<gml:posList[^>]*>([^<]+)</gml:posList>', patch):
                        v = [float(x) for x in pl.split()]
                        if len(v) >= 4 and v[0] == v[-2] and v[1] == v[-1]: v = v[:-2]
                        if len(v) < 6: continue
                        rings.insert(0, v) if kind == 'exterior' else rings.append(v)
                    if not rings: continue
                    ext = rings[0]
                    # entra si algún vértice de su contorno cae en la franja
                    if not any(fr.dentro(ext[k], ext[k + 1]) for k in range(0, len(ext), 2)): continue
                    geo = []
                    for r in rings:
                        g = []
                        for k in range(0, len(r), 2):
                            la, lo = from_utm(r[k], r[k + 1], zone) if zone else (r[k + 1], r[k])
                            g += [round(la, 6), round(lo, 6)]
                        geo.append(g)
                    partes.append([bid, fl, geo])

    # el uso y el año van por edificio (varias partes comparten edificio)
    usados = {p[0] for p in partes}
    out = {
        'fuente': 'Dirección General del Catastro (INSPIRE, edificios)',
        'franja': a.franja,
        'formato': 'partes: [edificio, plantas sobre rasante, [anillo exterior, huecos...]]; anillo = [lat, lon, lat, lon...]; edificios: {edificio: [año, uso]}',
        'partes': partes,
        'edificios': {k: v for k, v in attrs.items() if k in usados},
    }
    with open(salida, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print(f'{len(partes)} partes de {len(usados)} edificios (de {leidos} leídas), con uso y año: {len(out["edificios"])}')
    print('Guardado en', salida, f'({os.path.getsize(salida) / 1024:.0f} KB)')


if __name__ == '__main__':
    main()

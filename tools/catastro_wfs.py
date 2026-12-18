"""Edificios del Catastro de una ruta, pedidos al servicio WFS INSPIRE del Catastro (el mismo que usa la app),
y guardados junto a la ruta como <ruta>.catastro.json. La app los usa tal cual y no pregunta al Catastro
para esa ruta.

Uso: py tools/catastro_wfs.py samples/ruta.gpx [--cache CARPETA] [--pausa 0.7]

Pide los mismos trozos de ~500 m que pide la app (tesela 14, 4x4 trozos por tesela), solo los que están a
menos de 650 m de la ruta. Cada trozo se pide entero y, si el servidor tarda (centro de un pueblo), en cuatro
cuartos. Una sola petición a la vez, con pausa entre ellas, y si el Catastro responde 403/429 se espera.
Lo ya descargado se guarda en la carpeta de caché, así que se puede cortar y seguir.
Fuente: Dirección General del Catastro."""
import argparse, json, math, os, re, sys, time, urllib.request

Z, SUB = 14, 4
WFS = ('https://ovc.catastro.meh.es/INSPIRE/wfsBU.aspx?service=WFS&version=2.0.0&request=GetFeature&typeNames={t}'
       '&srsName=EPSG::4326&bbox={a:.6f},{b:.6f},{c:.6f},{d:.6f},urn:ogc:def:crs:EPSG::4326')


def x2lon(x): return x / 2 ** Z * 360 - 180
def y2lat(y): return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / 2 ** Z))))
def lon2x(lo): return (lo + 180) / 360 * 2 ** Z
def lat2y(la): r = math.radians(la); return (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * 2 ** Z


def leer_gpx(path):
    txt = open(path, encoding='utf-8').read()
    pts = [(float(a), float(b)) for a, b in re.findall(r'<trkpt[^>]*lat="([-0-9.]+)"[^>]*lon="([-0-9.]+)"', txt)]
    if not pts:
        pts = [(float(b), float(a)) for a, b in re.findall(r'<trkpt[^>]*lon="([-0-9.]+)"[^>]*lat="([-0-9.]+)"', txt)]
    return pts


def trozos_de_ruta(pts, dmax=650):
    """Trozos (tx, ty, c) cuyo centro está a menos de dmax metros de la ruta, en el orden en que se llega a ellos."""
    la0 = pts[0][0]
    kx, ky = 111320 * math.cos(math.radians(la0)), 110574
    # puntos de la ruta cada ~20 m, en metros, en una rejilla de 100 m para buscar rápido
    dense, prev = [], None
    for la, lo in pts:
        p = (lo * kx, la * ky)
        if prev:
            n = max(1, int(math.hypot(p[0] - prev[0], p[1] - prev[1]) / 20))
            dense += [(prev[0] + (p[0] - prev[0]) * k / n, prev[1] + (p[1] - prev[1]) * k / n) for k in range(1, n + 1)]
        else:
            dense.append(p)
        prev = p
    grid = {}
    for i, (x, y) in enumerate(dense): grid.setdefault((int(x // 100), int(y // 100)), []).append(i)
    def cerca(x, y):
        best = None
        r = int(dmax // 100) + 1
        gx, gy = int(x // 100), int(y // 100)
        for a in range(gx - r, gx + r + 1):
            for b in range(gy - r, gy + r + 1):
                for i in grid.get((a, b), ()):
                    d = math.hypot(dense[i][0] - x, dense[i][1] - y)
                    if d <= dmax and (best is None or i < best): best = i
        return best
    out = {}
    las, los = [p[0] for p in pts], [p[1] for p in pts]
    for tx in range(int(lon2x(min(los) - 0.01)), int(lon2x(max(los) + 0.01)) + 1):
        for ty in range(int(lat2y(max(las) + 0.01)), int(lat2y(min(las) - 0.01)) + 1):
            for cy in range(SUB):
                for cx in range(SUB):
                    lo0, lo1 = x2lon(tx + cx / SUB), x2lon(tx + (cx + 1) / SUB)
                    la0, la1 = y2lat(ty + (cy + 1) / SUB), y2lat(ty + cy / SUB)
                    i = cerca((lo0 + lo1) / 2 * kx, (la0 + la1) / 2 * ky)
                    if i is not None: out[f'{tx}/{ty}/{cy * SUB + cx}'] = (i, (la0, lo0, la1, lo1))
    return sorted(out.items(), key=lambda kv: kv[1][0])


def pedir(url, timeout):
    req = urllib.request.Request(url, headers={'User-Agent': 'TENAX-Indoor/route-tool (+https://blackbirdgamer.github.io/tenax-indoor/)'})
    t0, parts = time.time(), []
    with urllib.request.urlopen(req, timeout=timeout) as r:
        # con límite total: el servidor a veces manda la respuesta gota a gota y no acaba nunca
        while True:
            b = r.read(1 << 16)
            if not b: break
            parts.append(b)
            if time.time() - t0 > timeout: raise TimeoutError(f'más de {timeout} s')
    txt = b''.join(parts).decode('utf-8', 'replace')
    if 'FeatureCollection' not in txt: raise RuntimeError('respuesta sin edificios: ' + txt[:200])
    return txt


def partes(txt, box):
    """[edificio, plantas, [anillo exterior, huecos...]] con anillo = [lat, lon, ...]; cada parte en el trozo de su primer vértice."""
    la0, lo0, la1, lo1 = box
    out = []
    for chunk in txt.split('<bu-ext2d:BuildingPart ')[1:]:
        bid = re.sub(r'_part\d+$', '', (re.match(r'gml:id="([^"]+)"', chunk) or [None, ''])[1]).replace('ES.SDGC.BU.', '')
        fl = re.search(r'numberOfFloorsAboveGround>\s*(\d+)\s*<', chunk)
        fl = int(fl.group(1)) if fl else 0
        if fl < 1: continue
        for patch in re.split(r'<gml:(?:PolygonPatch|Polygon)[ >]', chunk)[1:]:
            rings = []
            for kind, pl in re.findall(r'<gml:(exterior|interior)>[\s\S]*?<gml:posList[^>]*>([^<]+)</gml:posList>', patch):
                v = [float(x) for x in pl.split()]
                if len(v) >= 4 and v[0] == v[-2] and v[1] == v[-1]: v = v[:-2]
                if len(v) < 6: continue
                v = [round(x, 6) for x in v]
                rings.insert(0, v) if kind == 'exterior' else rings.append(v)
            if rings and la0 <= rings[0][0] < la1 and lo0 <= rings[0][1] < lo1: out.append([bid, fl, rings])
    return out


def edificios(txt):
    out = {}
    for chunk in txt.split('<bu-ext2d:Building ')[1:]:
        m = re.match(r'gml:id="([^"]+)"', chunk)
        if not m: continue
        year = re.search(r'<bu-core2d:beginning>(\d{4})', chunk)
        use = re.search(r'currentUse>([^<]+)<', chunk)
        out[m.group(1).replace('ES.SDGC.BU.', '')] = [int(year.group(1)) if year else 0, use.group(1).strip() if use else '']
    return out


class Cliente:
    def __init__(self, pausa):
        self.pausa, self.n, self.t = pausa, 0, 0.0

    def get(self, tipo, box, timeout):
        url = WFS.format(t=tipo, a=box[0], b=box[1], c=box[2], d=box[3])
        for intento in range(4):
            time.sleep(self.pausa)
            t0 = time.time()
            try:
                txt = pedir(url, timeout)
                self.n += 1; self.t += time.time() - t0
                return txt
            except urllib.error.HTTPError as e:
                if e.code in (403, 429, 503):
                    espera = 120 * (intento + 1)
                    print(f'    el Catastro dice {e.code}: espero {espera} s'); time.sleep(espera); continue
                raise
            except Exception as e:
                if intento >= 1: raise
                print('    reintento:', str(e)[:80])
        raise RuntimeError('sin respuesta')


def trozo(cli, box):
    """Partes y edificios de un trozo: entero y, si no responde a tiempo, en cuartos."""
    try:
        return partes(cli.get('BU:BuildingPart', box, 40), box), edificios(cli.get('BU:Building', box, 40))
    except Exception as e:
        print('    en cuartos:', str(e)[:80])
    la0, lo0, la1, lo1 = box
    P, B = [], {}
    for a in range(2):
        for b in range(2):
            q = (la0 + (la1 - la0) * a / 2, lo0 + (lo1 - lo0) * b / 2, la0 + (la1 - la0) * (a + 1) / 2, lo0 + (lo1 - lo0) * (b + 1) / 2)
            P += partes(cli.get('BU:BuildingPart', q, 90), q)
            B.update(edificios(cli.get('BU:Building', q, 90)))
    return P, B


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('gpx')
    ap.add_argument('--cache', default=os.path.join(os.path.expanduser('~'), 'Documents', 'catastro-cache'))
    ap.add_argument('--pausa', type=float, default=0.7)
    ap.add_argument('--hilos', type=int, default=2, help='trozos a la vez (2; más puede hacer que el Catastro diga 403)')
    a = ap.parse_args()
    pts = leer_gpx(a.gpx)
    lista = trozos_de_ruta(pts)
    nombre = re.sub(r'\.gpx$', '', os.path.basename(a.gpx), flags=re.I)
    cache = os.path.join(a.cache, nombre); os.makedirs(cache, exist_ok=True)
    print(f'{len(lista)} trozos de ~500 m a lo largo de {nombre}')
    cli, t0, fallos = Cliente(a.pausa), time.time(), []

    def uno(k, key, box):
        f = os.path.join(cache, key.replace('/', '_') + '.json')
        if os.path.exists(f): return
        try:
            P, B = trozo(cli, box)
        except Exception as e:
            print(f'  {key}: sin datos ({str(e)[:80]})'); fallos.append(key); return
        B = {i: v for i, v in B.items() if any(p[0] == i for p in P)}
        json.dump([P, B], open(f + '.tmp', 'w', encoding='utf-8'), separators=(',', ':')); os.replace(f + '.tmp', f)
        print(f'  [{k}/{len(lista)}] {key}: {len(P)} partes · {cli.n} peticiones, {cli.t / max(1, cli.n):.1f} s de media, {(time.time() - t0) / 60:.0f} min')

    # dos trozos a la vez como mucho (lo mismo que hace la app)
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=a.hilos) as ex:
        list(ex.map(lambda t: uno(t[0], t[1][0], t[1][1][1]), enumerate(lista, 1)))
    # todo junto, junto a la ruta
    out = {'fuente': 'Dirección General del Catastro (INSPIRE, edificios)', 'z': Z, 'sub': SUB,
           'formato': 'trozos: {"tx/ty/c": [partes, edificios]}; parte = [edificio, plantas, [anillo exterior, huecos...]], anillo = [lat, lon, ...]; edificios = {edificio: [año, uso]}',
           'trozos': {}}
    for key, _ in lista:
        f = os.path.join(cache, key.replace('/', '_') + '.json')
        if os.path.exists(f): out['trozos'][key] = json.load(open(f, encoding='utf-8'))
    salida = re.sub(r'\.gpx$', '', a.gpx, flags=re.I) + '.catastro.json'
    json.dump(out, open(salida, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    n = sum(len(v[0]) for v in out['trozos'].values())
    print(f'{len(out["trozos"])}/{len(lista)} trozos, {n} partes · {salida} ({os.path.getsize(salida) / 1e6:.1f} MB)')
    if fallos: print('Sin datos (vuelve a lanzarlo para reintentar):', ' '.join(fallos)); sys.exit(1)


if __name__ == '__main__':
    main()

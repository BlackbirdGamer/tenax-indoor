"""Descarga de OpenStreetMap los detalles exactos (gradas, gasolineras, marquesinas, estatuas,
monumentos, fuentes, campos, árboles sueltos, hileras, setos, muros y vallas) alrededor de una ruta GPX y los guarda junto a ella como .osm.json.
Uso: py tools/osm_details.py samples/ruta.gpx
La app usa ese archivo y así no depende de que Overpass responda al empezar a rodar."""
import json, re, sys, time, urllib.parse, urllib.request

URLS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
        'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']

def main(gpx):
    txt = open(gpx, encoding='utf-8').read()
    pts = [(float(a), float(b)) for a, b in re.findall(r'<trkpt[^>]*lat="([-0-9.]+)"[^>]*lon="([-0-9.]+)"', txt)]
    if not pts:
        pts = [(float(b), float(a)) for a, b in re.findall(r'<trkpt[^>]*lon="([-0-9.]+)"[^>]*lat="([-0-9.]+)"', txt)]
    la0, la1 = min(p[0] for p in pts) - 0.002, max(p[0] for p in pts) + 0.002
    lo0, lo1 = min(p[1] for p in pts) - 0.002, max(p[1] for p in pts) + 0.002
    A = f'({la0:.5f},{lo0:.5f},{la1:.5f},{lo1:.5f})'
    # árboles, hileras, setos, muros y vallas: solo los que pasan a menos de 150 m de la ruta (rejilla de ~100 m)
    import math
    kx = 111320 * math.cos(math.radians(pts[0][0])); ky = 110574
    cells = set()
    for a, b in pts:
        cx, cy = int(b * kx // 100), int(a * ky // 100)
        for i in (-2, -1, 0, 1, 2):
            for j in (-2, -1, 0, 1, 2): cells.add((cx + i, cy + j))
    near = lambda p: any((int(b * kx // 100), int(a * ky // 100)) in cells for a, b in p)
    q = f'''[out:json][timeout:90];(
      way["building"~"^(grandstand|stadium)$"]{A};
      way["leisure"~"^(stadium|track|pitch)$"]{A};
      nwr["amenity"="fuel"]{A};
      way["building"="roof"]{A};
      way["man_made"="canopy"]{A};
      nwr["tourism"="artwork"]{A};
      nwr["historic"~"^(memorial|monument)$"]{A};
      nwr["amenity"="fountain"]{A};
      nwr["historic"~"^(wayside_cross|wayside_shrine)$"]{A};
      node["amenity"="place_of_worship"]["name"]{A};
      node["man_made"~"^(windmill|cross)$"]{A};
      way["natural"="cliff"]{A};
      node["natural"="tree"]{A};
      way["natural"="tree_row"]{A};
      way["barrier"~"^(wall|fence|hedge|retaining_wall)$"]{A};
    );out tags geom qt;'''
    body = urllib.parse.urlencode({'data': q}).encode()
    for attempt in range(12):
        url = URLS[attempt % len(URLS)]
        try:
            req = urllib.request.Request(url, data=body, headers={'User-Agent': 'tenax-indoor-route-tool'})
            j = json.loads(urllib.request.urlopen(req, timeout=120).read())
            break
        except Exception as e:
            print('fallo', url, e)
            time.sleep(min(60, 5 * (attempt + 1)))
    else:
        sys.exit('Overpass no responde; vuelve a intentarlo más tarde')
    out = []
    for e in j['elements']:
        p = [[e['lat'], e['lon']]] if 'lat' in e else [[g['lat'], g['lon']] for g in e.get('geometry', [])] if e.get('geometry') else [[e['center']['lat'], e['center']['lon']]] if 'center' in e else []
        t = e.get('tags') or {}
        if p and (t.get('natural') in ('tree', 'tree_row') or t.get('barrier')) and not near(p):
            continue
        if p:
            keep = {k: v for k, v in (e.get('tags') or {}).items() if k in ('building', 'leisure', 'amenity', 'man_made', 'tourism', 'historic', 'artwork_type', 'memorial', 'name', 'brand', 'wikidata', 'natural', 'barrier')}
            out.append({'t': keep, 'p': [[round(a, 6), round(b, 6)] for a, b in p]})
    dst = re.sub(r'\.gpx$', '.osm.json', gpx)
    json.dump({'source': 'OpenStreetMap (ODbL)', 'bbox': A, 'elements': out}, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(dst, len(out), 'elementos')

if __name__ == '__main__':
    for f in sys.argv[1:]:
        main(f)

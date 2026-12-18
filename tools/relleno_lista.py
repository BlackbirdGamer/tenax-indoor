#!/usr/bin/env python3
"""Lista de zonas de ~500 m de España con edificios en OpenStreetMap, para rellenar poco a poco la caché
compartida del puente de TENAX (/catastro/). Misma rejilla que la app (js/cartoon.js) y worker/catastro.js:
tesela z14 (tx, ty) y trozo c = fila*4 + columna (4x4).

Entrada: GeoJSON por líneas (osmium export -f geojsonseq) por la entrada estándar.
Salida: «tx ty c n» por línea, de más a menos edificios (n), en el archivo indicado (gzip si acaba en .gz)."""
import sys, json, math, gzip
from collections import Counter

Z, SUB = 14, 4
N = 2 ** Z

def in_es(la, lo):
    return (35.9 < la < 43.9 and -9.4 < lo < 4.4) or (27.5 < la < 29.5 and -18.3 < lo < -13.3)

def chunk(la, lo):
    x = (lo + 180) / 360 * N
    y = (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * N
    tx, ty = int(x), int(y)
    return tx, ty, int((y - ty) * SUB) * SUB + int((x - tx) * SUB)

def first_xy(g):
    c = g.get('coordinates')
    while c and isinstance(c[0], list):
        c = c[0]
    return c

def main(out):
    cnt = Counter()
    for i, line in enumerate(sys.stdin):
        line = line.strip().lstrip('\x1e')
        if not line:
            continue
        try:
            p = first_xy(json.loads(line)['geometry'])
        except Exception:
            continue
        if not p:
            continue
        lo, la = p[0], p[1]
        if in_es(la, lo):
            cnt[chunk(la, lo)] += 1
        if i % 2_000_000 == 0:
            print(f'{i} edificios leídos, {len(cnt)} zonas', file=sys.stderr)
    op = gzip.open if out.endswith('.gz') else open
    with op(out, 'wt') as f:
        for (tx, ty, c), n in sorted(cnt.items(), key=lambda kv: -kv[1]):
            f.write(f'{tx} {ty} {c} {n}\n')
    print(f'{len(cnt)} zonas con edificios, {sum(cnt.values())} edificios', file=sys.stderr)

if __name__ == '__main__':
    main(sys.argv[1])

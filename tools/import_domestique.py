"""Convierte la biblioteca libre de Domestique (Apache 2.0, github.com/platypus45/domestique, src/workouts/*.zwo)
en la biblioteca de TENAX Indoor: workouts/lib/<categoria>.json + workouts/lib/index.json.

La categoría y el nombre se calculan con el CONTENIDO de cada entrenamiento (no con el nombre del archivo,
que a veces no cuadra): se mira la intensidad de los bloques de trabajo más duros que suman al menos unos minutos.
Uso: python3 tools/import_domestique.py RUTA/domestique/src/workouts
"""
import json, os, re, statistics, sys, xml.etree.ElementTree as ET

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), '..', 'workouts', 'lib')
os.makedirs(OUT, exist_ok=True)

CATS = [  # id, nombre, descripción
    ('recuperacion', 'Recuperación', 'Rodaje muy suave (por debajo del 55 % del FTP) para soltar piernas.'),
    ('resistencia', 'Resistencia (Z2)', 'Base aeróbica: largo y constante entre el 56 y el 75 % del FTP.'),
    ('tempo', 'Tempo', 'Ritmo sostenido entre el 76 y el 87 % del FTP.'),
    ('sweetspot', 'Sweet spot', 'Entre el 88 y el 94 % del FTP: mucho trabajo útil con fatiga controlada.'),
    ('umbral', 'Umbral', 'Bloques al 95–105 % del FTP para subir el FTP.'),
    ('overunder', 'Over-under', 'Alternar justo por debajo y por encima del umbral.'),
    ('vo2', 'VO2 máx', 'Series de 2 a 8 min al 106–120 % del FTP.'),
    ('anaerobico', 'Anaeróbico', 'Esfuerzos cortos y muy duros (más del 120 % del FTP).'),
    ('sprint', 'Sprints', 'Arrancadas máximas de pocos segundos.'),
    ('piramide', 'Pirámides', 'Escaleras de bloques que suben y bajan.'),
]

def parse(path):
    root = ET.parse(path).getroot()
    wk = root.find('workout')
    blocks = []
    num = lambda el, a, d=0.0: float(el.get(a)) if el.get(a) not in (None, '') else d
    for el in wk:
        tag = el.tag.lower()
        dur = num(el, 'Duration')
        if tag in ('warmup', 'cooldown', 'ramp'):
            blocks.append([dur, num(el, 'PowerLow', .5), num(el, 'PowerHigh', .75)])
        elif tag == 'steadystate':
            p = num(el, 'Power', (num(el, 'PowerLow', .6) + num(el, 'PowerHigh', .6)) / 2)
            blocks.append([dur, p, p])
        elif tag == 'intervalst':
            n = max(1, round(num(el, 'Repeat', 1)))
            on, off = num(el, 'OnPower', num(el, 'PowerOnHigh', 1)), num(el, 'OffPower', num(el, 'PowerOffLow', .5))
            for _ in range(n):
                blocks.append([num(el, 'OnDuration'), on, on]); blocks.append([num(el, 'OffDuration'), off, off])
        elif tag in ('freeride', 'maxeffort'):
            # En esta biblioteca los tramos libres son rodaje suave (su descripción los da al 65 %)
            p = 1.6 if tag == 'maxeffort' else .62
            blocks.append([dur, p, p])
    return [b for b in blocks if b[0] >= 1]

def mmss(s):
    s = int(round(s))
    if s < 60: return f'{s} s'
    if s >= 5400:
        m = round(s / 300) * 5
        return f'{m // 60} h' + (f' {m % 60} min' if m % 60 else '')
    if s % 60 == 0: return f'{s // 60} min'
    return f'{s // 60} min {s % 60:02d} s' if s < 600 else f'{round(s / 60)} min'

def level(p, d=0):
    # sprint: muy corto (20 s o menos) por encima del 150 %, o cualquier cosa por encima del 180 %
    return ('sprint' if (p >= 1.5 and d <= 20) or p >= 1.8 else 'anaerobico' if p > 1.2 else 'vo2' if p >= 1.06 else 'umbral' if p >= .95
            else 'sweetspot' if p >= .88 else 'tempo' if p >= .76 else 'resistencia' if p > .55 else 'recuperacion')

def classify(name, blocks):
    total = sum(b[0] for b in blocks)
    avgp = lambda b: (b[1] + b[2]) / 2
    # bloques «planos»: constantes o rampas suaves (cuentan por su media)
    steady = [[b[0], avgp(b), avgp(b)] for b in blocks if abs(b[1] - b[2]) <= .15]
    work = [b for b in steady if b[1] >= .76]
    # El tipo es el nivel que más carga aporta (tiempo × peso de la intensidad), con un mínimo de tiempo para contar
    WEIGHT = {'sprint': 8, 'anaerobico': 4, 'vo2': 2.2, 'umbral': 1.4, 'sweetspot': 1.15, 'tempo': 1}
    NEED = {'sprint': 60, 'anaerobico': 120, 'vo2': 240, 'umbral': 300, 'sweetspot': 300, 'tempo': 300}
    best, cat = 0, None
    for lv in WEIGHT:
        t = sum(b[0] for b in work if level(b[1], b[0]) == lv)
        if t >= NEED[lv] and t * WEIGHT[lv] > best: best, cat = t * WEIGHT[lv], lv
    if cat is None:
        mean = sum(b[0] * avgp(b) for b in blocks) / max(1, total)
        cat = 'recuperacion' if mean <= .56 and total <= 75 * 60 else 'resistencia'
    main = [b for b in work if level(b[1], b[0]) == cat] if cat not in ('resistencia', 'recuperacion') else []
    # Over-under: bloques pegados por debajo (0,85–0,98) y por encima (1,02–1,25) del umbral, varias veces
    ou = sum(1 for a, b in zip(steady, steady[1:]) if (.85 <= a[1] < .99 and 1.02 <= b[1] <= 1.25) or (.85 <= b[1] < .99 and 1.02 <= a[1] <= 1.25))
    if ou >= 4 and cat in ('umbral', 'vo2', 'sweetspot'): cat = 'overunder'
    # Test de FTP solo si de verdad tiene un esfuerzo largo al umbral (20 min o más al 95 %+)
    # Pirámide: al menos 5 bloques duros seguidos que suben y luego bajan de duración
    hard = [b[0] for b in steady if b[1] >= .88]
    if len(hard) >= 5:
        k = hard.index(max(hard))
        if 1 < k < len(hard) - 2 and all(x < y for x, y in zip(hard[:k], hard[1:k + 1])) and all(x > y for x, y in zip(hard[k:], hard[k + 1:])):
            cat = 'piramide'
    return cat, main, total

def describe(cat, main, blocks, total):
    if cat == 'overunder':
        flat = [[b[0], (b[1] + b[2]) / 2] for b in blocks if abs(b[1] - b[2]) <= .15]
        hi = [b for b in flat if 1.02 <= b[1] <= 1.25]
        lo = [b for b in flat if .85 <= b[1] < .99]
        return f'{round(statistics.median([b[1] for b in lo]) * 100)} / {round(statistics.median([b[1] for b in hi]) * 100)} %'
    if cat == 'piramide':
        hard = [b for b in blocks if b[1] >= .88 and abs(b[1] - b[2]) <= .15]
        secs = all(b[0] < 60 for b in hard)
        seq = '-'.join(str(int(b[0])) if secs else f'{b[0] / 60:g}' for b in hard[:9])
        return f'escalera {seq} {"s" if secs else "min"} al {round(statistics.median([b[1] for b in hard]) * 100)} %'
    if not main:
        # Rodajes (Z1/Z2): se nombran por lo que tienen dentro, no por la media, para que se distingan entre sí
        mean = sum(b[0] * (b[1] + b[2]) / 2 for b in blocks) / total
        flat = [[b[0], (b[1] + b[2]) / 2] for b in blocks if abs(b[1] - b[2]) <= .15]
        extra = [b for b in flat if b[1] >= .76]
        z2 = [b for b in flat if .56 <= b[1] < .76]
        base = round(sum(b[0] * b[1] for b in z2) / sum(b[0] for b in z2) * 100) if z2 else round(mean * 100)
        if not extra:
            ups = sum(1 for a, b in zip(flat, flat[1:]) if b[1] - a[1] >= .05 and b[1] > .6)
            kind = 'continuo' if ups <= 1 else f'con {ups} cambios de ritmo'
            return f'{mmss(total)} {kind} al {base} %'
        n = len(extra)
        d = statistics.median([b[0] for b in extra])
        p = round(statistics.median([b[1] for b in extra]) * 100)
        what = 'aceleraciones' if d <= 60 else 'bloques'
        inner = f'{n} {what} de {mmss(d)} al {p} %' if n > 1 else f'un bloque de {mmss(d)} al {p} %'
        return f'{mmss(total)} al {base} % con {inner}'
    n = len(main)
    d = statistics.median([b[0] for b in main])
    p = round(statistics.median([b[1] for b in main]) * 100)
    return f'{mmss(d)} al {p} %' if n == 1 else f'{n} × {mmss(d)} al {p} %'

def tss(blocks):
    s4 = T = 0
    for d, a, b in blocks:
        n = max(1, round(d / 15))
        for i in range(n):
            p = a + (b - a) * ((i + .5) / n); s4 += p ** 4 * d / n
        T += d
    IF = (s4 / T) ** .25
    return round(IF * IF * T / 3600 * 100)

out = {c[0]: [] for c in CATS}
seen = set()
for f in sorted(os.listdir(SRC)):
    if not f.endswith('.zwo'): continue
    try: blocks = parse(os.path.join(SRC, f))
    except Exception as e: print('salto', f, e); continue
    total = sum(b[0] for b in blocks)
    if total < 15 * 60: continue
    key = tuple((round(d), round(a, 2), round(b, 2)) for d, a, b in blocks)
    if key in seen: continue
    seen.add(key)
    cat, main, total = classify(f, blocks)
    desc = describe(cat, main, blocks, total)
    out[cat].append({
        'i': f[:-4], 'n': desc, 't': round(total), 's': tss(blocks),
        'b': [[round(d), round(a * 100), round(b * 100)] for d, a, b in blocks],
    })

index = []
for cid, name, text in CATS:
    items = sorted(out[cid], key=lambda w: (w['t'], w['s']))
    # nombres repetidos: se distinguen por la duración total en la lista
    with open(os.path.join(OUT, cid + '.json'), 'w') as fh: json.dump(items, fh, separators=(',', ':'), ensure_ascii=False)
    index.append({'id': cid, 'name': name, 'desc': text, 'count': len(items)})
    print(f'{name:20s} {len(items):5d}')
with open(os.path.join(OUT, 'index.json'), 'w') as fh:
    json.dump({'source': 'Domestique Library (Apache 2.0) · github.com/platypus45/domestique', 'categories': index}, fh, ensure_ascii=False, indent=1)

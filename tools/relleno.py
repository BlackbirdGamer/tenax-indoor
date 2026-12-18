#!/usr/bin/env python3
"""Rellena poco a poco la caché compartida de edificios del Catastro (puente de TENAX, R2) pidiendo zona a zona,
igual que lo haría la app: primero partes de edificio (p) y luego edificios (b); si el trozo entero tarda demasiado
(centro de un pueblo), en cuatro cuartos. Lo que ya está en R2 apenas cuesta; lo nuevo lo pide el puente al
Catastro una sola vez. Va despacio a propósito para no molestar al Catastro ni pasar del plan gratis de Cloudflare.

uso: relleno.py lista.txt.gz pos.txt --minutos 50 --max 1200"""
import sys, time, gzip, argparse, threading, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

BRIDGE = 'https://tenax.tenaxweb.workers.dev/catastro'
ORIGIN = 'https://blackbirdgamer.github.io'
lock = threading.Lock()
st = {'req': 0, 'r2': 0, 'nuevo': 0, 'fallo': 0, 'espera': 0}
parar = threading.Event()

def get(path):
    """devuelve (código, origen) del puente"""
    rq = urllib.request.Request(f'{BRIDGE}/{path}', headers={'Origin': ORIGIN, 'User-Agent': 'TENAX-relleno', 'Accept-Encoding': 'gzip'})
    try:
        with urllib.request.urlopen(rq, timeout=75) as r:
            r.read()
            return r.status, r.headers.get('X-Tenax-Cache', '')
    except urllib.error.HTTPError as e:
        return e.code, ''
    except Exception:
        return 0, ''

def pide(path):
    for intento in range(4):
        if parar.is_set():
            return None
        code, src = get(path)
        with lock:
            st['req'] += 1
        if code == 200:
            with lock:
                st['r2' if src == 'r2' else 'nuevo'] += 1
            if src != 'r2':
                time.sleep(1.0)  # al Catastro, con calma
            return True
        if code == 429:  # el Catastro pide esperar
            with lock:
                st['espera'] += 1
                if st['espera'] >= 6:
                    parar.set()
            time.sleep(60 * (intento + 1))
            continue
        if code in (502, 504, 0, 500):
            return False
        return False  # 404 (fuera de España) u otro: se salta
    return False

def zona(tx, ty, c):
    base = f'{tx}/{ty}/{c}'
    if pide(f'p/{base}'):
        pide(f'b/{base}')
        return
    if parar.is_set():
        return
    for q in range(4):  # como la app: el trozo en cuatro cuartos
        if pide(f'p/{base}/{q}'):
            pide(f'b/{base}/{q}')
        else:
            with lock:
                st['fallo'] += 1

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('lista'); ap.add_argument('pos')
    ap.add_argument('--minutos', type=float, default=50); ap.add_argument('--max', type=int, default=1200)
    ap.add_argument('--hilos', type=int, default=2)
    a = ap.parse_args()
    op = gzip.open if a.lista.endswith('.gz') else open
    with op(a.lista, 'rt') as f:
        zonas = [tuple(map(int, l.split()[:3])) for l in f if l.strip()]
    try:
        pos = int(open(a.pos).read().strip() or 0)
    except FileNotFoundError:
        pos = 0
    if pos >= len(zonas):
        print(f'Terminado: las {len(zonas)} zonas ya se pidieron. Se vuelve a empezar (lo guardado apenas cuesta).')
        pos = 0
    fin = time.time() + a.minutos * 60
    hecho = pos
    with ThreadPoolExecutor(a.hilos) as ex:
        futs = []
        i = pos
        while i < len(zonas) and time.time() < fin and st['req'] < a.max and not parar.is_set():
            futs.append(ex.submit(zona, *zonas[i])); i += 1
            # no adelantarse demasiado: como mucho 2 zonas por hilo en cola
            while sum(not f.done() for f in futs) >= a.hilos * 2:
                time.sleep(0.2)
            futs = [f for f in futs if not f.done()]
        for f in futs:
            f.result()
        hecho = i
    open(a.pos, 'w').write(str(hecho))
    pct = 100 * hecho / max(1, len(zonas))
    print(f'Zonas {pos} → {hecho} de {len(zonas)} ({pct:.1f} %). Peticiones {st["req"]}: ya en R2 {st["r2"]}, nuevas {st["nuevo"]}, '
          f'cuartos sin datos {st["fallo"]}, esperas por el Catastro {st["espera"]}' + (' (parado por el Catastro)' if parar.is_set() else ''))

if __name__ == '__main__':
    main()

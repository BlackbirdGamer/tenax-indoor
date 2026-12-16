// Ortofoto oficial para que el suelo junto a la ruta sea fiel a la realidad (regla 2 de Sergio):
// de cada punto se toma solo el TIPO de suelo (cultivo verde, rastrojo, tierra arada, monte, roca, árbol),
// y se pinta con la paleta cartoon. No se pega la foto ni se copia su imagen. De los tejados se toma su color medio.
// España: PNOA, © Instituto Geográfico Nacional (CC BY 4.0), 1,2 m por píxel a este nivel.

const Z = 17;
const lon2x = (lon) => ((lon + 180) / 360) * 2 ** Z;
const lat2y = (lat) => { const r = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** Z; };

export function orthoCovers(lat, lon) {
  return (lat > 35.9 && lat < 43.9 && lon > -9.4 && lon < 4.4) || (lat > 27.5 && lat < 29.5 && lon > -18.3 && lon < -13.3);
}

export class Ortho {
  constructor() { this.tiles = new Map(); this.failed = 0; this.loaded = 0; }

  url(x, y) {
    return 'https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&layer=OI.OrthoimageCoverage' +
      `&style=default&tilematrixset=GoogleMapsCompatible&tilematrix=${Z}&tilerow=${y}&tilecol=${x}&format=image/jpeg`;
  }

  _tile(x, y) {
    const k = x + '/' + y;
    let t = this.tiles.get(k);
    if (t) return t;
    t = { px: null };
    t.p = (async () => {
      for (let a = 1; a <= 2; a++) {
        const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 15000);
        try {
          const res = await fetch(this.url(x, y), { signal: ac.signal });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const bmp = await createImageBitmap(await res.blob());
          const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(256, 256) : Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
          const g = cv.getContext('2d', { willReadFrequently: true });
          g.drawImage(bmp, 0, 0, 256, 256);
          // se guarda solo el tipo de suelo de cada píxel (1 byte: clase 0–6 y +8 si es copa de árbol), no la foto
          const d = g.getImageData(0, 0, 256, 256).data, px = new Uint8Array(65536), rgb = new Uint8Array(65536 * 3);
          for (let k = 0; k < 65536; k++) {
            const c = [d[k * 4], d[k * 4 + 1], d[k * 4 + 2]]; px[k] = soilClass(c) | (isTree(c) ? 8 : 0);
            rgb[k * 3] = c[0]; rgb[k * 3 + 1] = c[1]; rgb[k * 3 + 2] = c[2];
          }
          t.px = px; t.rgb = rgb; // el color solo vive en memoria mientras el trozo existe (tejados); no se guarda
          bmp.close?.();
          this.loaded++;
          return;
        } catch (e) { if (a === 2) { this.failed++; console.warn('Ortofoto no disponible', x, y, e?.message || e); } }
        finally { clearTimeout(tm); }
      }
    })();
    this.tiles.set(k, t);
    return t;
  }

  // Carga lo que cubre el rectángulo (grados); se resuelve cuando todo ha llegado (o ha fallado)
  ensure(lat0, lon0, lat1, lon1, owner) {
    const x0 = Math.floor(lon2x(Math.min(lon0, lon1))), x1 = Math.floor(lon2x(Math.max(lon0, lon1)));
    const y0 = Math.floor(lat2y(Math.max(lat0, lat1))), y1 = Math.floor(lat2y(Math.min(lat0, lat1)));
    const ps = [];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const t = this._tile(x, y); (t.users ||= new Set()).add(owner); ps.push(t.p); }
    return Promise.all(ps);
  }

  _at(lat, lon) {
    const fx = lon2x(lon), fy = lat2y(lat), tx = Math.floor(fx), ty = Math.floor(fy);
    const t = this.tiles.get(tx + '/' + ty);
    return t?.px ? [t.px, Math.floor((fx - tx) * 256), Math.floor((fy - ty) * 256)] : null;
  }

  // Tipo de suelo más repetido en un cuadrado de (2·rad+1) píxeles (sin contar copas de árbol); -1 si no hay foto
  soil(lat, lon, rad = 3) {
    const a = this._at(lat, lon);
    if (!a) return -1;
    const [px, x, y] = a, votes = [0, 0, 0, 0, 0, 0, 0];
    for (let j = Math.max(0, y - rad); j <= Math.min(255, y + rad); j++) for (let i = Math.max(0, x - rad); i <= Math.min(255, x + rad); i++) {
      const v = px[j * 256 + i];
      votes[v & 7] += v & 8 ? 0.4 : 1; // bajo los árboles cuenta menos (su sombra no es el suelo)
    }
    let best = 0;
    for (let k = 1; k < 7; k++) if (votes[k] > votes[best]) best = k;
    return best;
  }

  // Color de la foto en ese punto (para el color real de los tejados); null si no hay foto
  rgb(lat, lon) {
    const fx = lon2x(lon), fy = lat2y(lat), tx = Math.floor(fx), ty = Math.floor(fy);
    const t = this.tiles.get(tx + '/' + ty);
    if (!t?.rgb) return null;
    const k = (Math.floor((fy - ty) * 256) * 256 + Math.floor((fx - tx) * 256)) * 3;
    return [t.rgb[k], t.rgb[k + 1], t.rgb[k + 2]];
  }

  // ¿Copa de árbol en este píxel?
  tree(lat, lon) {
    const a = this._at(lat, lon);
    return !!a && (a[0][a[2] * 256 + a[1]] & 8) > 0;
  }

  // El trozo deja de usar sus teselas: se liberan las que ya no usa nadie
  release(owner) {
    for (const [k, t] of this.tiles) { if (t.users?.delete(owner) && !t.users.size) this.tiles.delete(k); }
  }
}

// Copa de árbol: verde oscuro (más verde que azul; no gris de sombra ni negro de asfalto)
function isTree([r, g, b]) {
  const lum = 0.3 * r + 0.59 * g + 0.11 * b;
  return lum < 92 && lum > 18 && g >= r * 0.92 && g > b + 6;
}

// Tipo de suelo a partir del color medio de la foto (ya sin sombras finas) → índice de la paleta cartoon
//   0 verde (cultivo o pasto)  1 verde amarillento  2 rastrojo o cereal seco  3 tierra arada  4 tierra clara o
//   descampado  5 monte y matorral  6 roca o suelo gris
export function soilClass(c) {
  const [r, g, b] = c, lum = 0.3 * r + 0.59 * g + 0.11 * b;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn) / mx : 0;
  if (sat < 0.1) return 6;
  if (g >= r && g > b) return lum < 95 ? 5 : 0;
  if (g > r * 0.93 && g > b * 1.15) return lum < 100 ? 5 : 1;
  if (lum > 165) return r - b > 45 ? 2 : 4;
  if (r - b > 40) return lum < 120 ? 3 : 2;
  return 4;
}

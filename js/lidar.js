// Alturas reales de los edificios medidas con láser desde avión (LiDAR del PNOA, © Instituto Geográfico Nacional,
// CC BY 4.0). Servicio WCS del IGN: modelo digital de superficies normalizado de la clase edificación (mdsn_e025):
// cada píxel de unos 2,5 m dice cuántos metros sobre el suelo hay de edificio (en metros enteros; 0 = suelo).
// Con eso cada edificio tiene su altura medida y se sabe si su tejado es inclinado (la cumbrera sube) o una azotea.

const URL = 'https://wcs-mds.idee.es/mds?service=WCS&version=2.0.1&request=GetCoverage&CoverageId=mdsn_e025&FORMAT=image/tiff' +
  '&SUBSETTINGCRS=http://www.opengis.net/def/crs/EPSG/0/4326&OUTPUTCRS=http://www.opengis.net/def/crs/EPSG/0/4326';

export function lidarCovers(lat, lon) {
  return (lat > 35.9 && lat < 43.9 && lon > -9.4 && lon < 4.4) || (lat > 27.5 && lat < 29.5 && lon > -18.3 && lon < -13.3);
}

export class Lidar {
  constructor() { this.cache = new Map(); this.failed = 0; this.loaded = 0; }

  // Rejilla de alturas de un rectángulo (grados); se guarda por clave (un trozo de ~500 m pesa unos 80 KB)
  get(key, lat0, lon0, lat1, lon1) {
    let e = this.cache.get(key);
    if (e) return e.p;
    e = { g: null };
    e.p = (async () => {
      const u = `${URL}&SUBSET=Lat(${lat0.toFixed(6)},${lat1.toFixed(6)})&SUBSET=Long(${lon0.toFixed(6)},${lon1.toFixed(6)})`;
      for (let a = 1; a <= 2; a++) {
        const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 20000);
        try {
          const res = await fetch(u, { signal: ac.signal });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          e.g = parseTiff(await res.arrayBuffer());
          if (e.g) this.loaded++;
          return e.g;
        } catch (err) { if (a === 2) { this.failed++; console.warn('LiDAR no disponible', key, err?.message || err); } }
        finally { clearTimeout(tm); }
      }
      return null;
    })();
    this.cache.set(key, e);
    if (this.cache.size > 400) this.cache.delete(this.cache.keys().next().value);
    return e.p;
  }

  grid(key) { return this.cache.get(key)?.g || null; }
}

// Altura en (lat, lon) de una rejilla; NaN fuera de ella
export function lidarAt(g, lat, lon) {
  const i = Math.floor((lon - g.lon0) / g.dlon), j = Math.floor((g.lat0 - lat) / g.dlat);
  if (i < 0 || j < 0 || i >= g.w || j >= g.h) return NaN;
  return g.a[j * g.w + i];
}

// GeoTIFF sin comprimir (lo que da el servicio): enteros de 16 bits o reales de 32, en tiras
function parseTiff(buf) {
  const dv = new DataView(buf), le = dv.getUint16(0) === 0x4949;
  if (dv.getUint16(2, le) !== 42) return null;
  const ifd = dv.getUint32(4, le), n = dv.getUint16(ifd, le), T = {};
  const size = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 11: 4, 12: 8, 16: 8 };
  for (let i = 0; i < n; i++) {
    const o = ifd + 2 + i * 12, tag = dv.getUint16(o, le), type = dv.getUint16(o + 2, le), cnt = dv.getUint32(o + 4, le);
    const vo = size[type] * cnt <= 4 ? o + 8 : dv.getUint32(o + 8, le), v = [];
    for (let j = 0; j < cnt; j++) {
      const p = vo + j * size[type];
      v.push(type === 3 ? dv.getUint16(p, le) : type === 4 ? dv.getUint32(p, le) : type === 12 ? dv.getFloat64(p, le) : type === 11 ? dv.getFloat32(p, le) : dv.getUint8(p));
    }
    T[tag] = v;
  }
  const w = T[256]?.[0], h = T[257]?.[0], bits = T[258]?.[0], comp = T[259]?.[0] ?? 1, fmt = T[339]?.[0] ?? 1;
  if (!w || !h || comp !== 1 || !T[273] || !T[33550] || !T[33922]) return null;
  const a = new Float32Array(w * h);
  let k = 0;
  for (let s = 0; s < T[273].length; s++) {
    let p = T[273][s];
    const end = p + T[279][s];
    for (; p < end && k < a.length; p += bits / 8, k++) {
      a[k] = bits === 16 ? (fmt === 2 ? dv.getInt16(p, le) : dv.getUint16(p, le)) : bits === 32 ? (fmt === 3 ? dv.getFloat32(p, le) : dv.getInt32(p, le)) : dv.getUint8(p);
    }
  }
  for (let i = 0; i < a.length; i++) if (!(a[i] > 0 && a[i] < 400)) a[i] = 0; // sin dato o suelo
  return { w, h, a, dlon: T[33550][0], dlat: T[33550][1], lon0: T[33922][3], lat0: T[33922][4] };
}

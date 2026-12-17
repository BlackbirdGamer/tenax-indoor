// Relieve de 5 m de España: Modelo Digital del Terreno MDT05 del PNOA (© Instituto Geográfico Nacional, CC BY 4.0),
// por el servicio WCS del IGN. Las teselas Terrarium de AWS vienen de un modelo de 30 m: emborronan taludes,
// cunetas, bancales y tajos, y las calles quedaban colgadas o enterradas. Aquí se pide el MDT05 de cada tesela
// (enteros de 16 bits, metros) y se pasa a la misma rejilla de 256×256 píxeles que usa el resto del programa.
// Fuera de España, o si el servicio falla, se sigue con Terrarium.

const URL = 'https://servicios.idee.es/wcs-inspire/mdt?service=WCS&version=2.0.1&request=GetCoverage' +
  '&CoverageId=Elevacion4258_5&FORMAT=image/tiff';

// España peninsular, Baleares, Canarias, Ceuta y Melilla (el IGN no da datos fuera: allí se usa Terrarium)
export function mdtCovers(lat, lon) {
  return (lat > 35.2 && lat < 43.9 && lon > -9.4 && lon < 4.4) || (lat > 27.5 && lat < 29.5 && lon > -18.3 && lon < -13.3);
}

// Alturas de una tesela (z, tx, ty) en la rejilla de 256×256 de Terrarium (centros de píxel). lat(y) y lon(x)
// pasan de coordenadas de tesela a grados. Devuelve null si falla o si falta más del 2 % (mar, fuera de España).
export async function mdtTile(tx, ty, lat, lon) {
  const la0 = lat(ty + 1), la1 = lat(ty), lo0 = lon(tx), lo1 = lon(tx + 1);
  const pad = 0.0003; // un poco de margen para interpolar en los bordes
  const u = `${URL}&SUBSET=Lat(${(la0 - pad).toFixed(6)},${(la1 + pad).toFixed(6)})&SUBSET=Long(${(lo0 - pad).toFixed(6)},${(lo1 + pad).toFixed(6)})`;
  let g = null;
  for (let a = 1; a <= 2 && !g; a++) {
    const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 20000);
    try {
      const res = await fetch(u, { signal: ac.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      g = parseTiff(await res.arrayBuffer());
    } catch (e) { if (a === 2) console.warn('MDT05 no disponible', tx, ty, e?.message || e); }
    finally { clearTimeout(tm); }
  }
  if (!g) return null;
  // Los enteros dejan escalones de 1 m cada pocos píxeles en las laderas suaves: un suavizado de 3×3 (unos 13 m)
  // los quita sin perder la forma de taludes y bancales
  const sm = smooth(g, globalThis.MDT_R ?? 1);
  const h = new Float32Array(256 * 256);
  let miss = 0;
  for (let j = 0; j < 256; j++) {
    const la = lat(ty + (j + 0.5) / 256), py = (g.lat0 - la) / g.dlat - 0.5;
    for (let i = 0; i < 256; i++) {
      const lo = lon(tx + (i + 0.5) / 256), px = (lo - g.lon0) / g.dlon - 0.5;
      const v = bilinear(sm, g.w, g.h, px, py);
      if (isNaN(v)) { miss++; h[j * 256 + i] = NaN; } else h[j * 256 + i] = v;
    }
  }
  if (miss > 256 * 256 * 0.02) return null;
  return h;
}

function bilinear(a, w, h, px, py) {
  const x0 = Math.floor(px), y0 = Math.floor(py);
  if (x0 < 0 || y0 < 0 || x0 + 1 >= w || y0 + 1 >= h) return NaN;
  const tx = px - x0, ty = py - y0;
  const p = a[y0 * w + x0], q = a[y0 * w + x0 + 1], r = a[(y0 + 1) * w + x0], s = a[(y0 + 1) * w + x0 + 1];
  if (isNaN(p) || isNaN(q) || isNaN(r) || isNaN(s)) return NaN;
  return (p * (1 - tx) + q * tx) * (1 - ty) + (r * (1 - tx) + s * tx) * ty;
}

function smooth(g, R) {
  const { w, h, a } = g, out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const v = a[yy * w + xx];
      if (isNaN(v)) continue;
      s += v; n++;
    }
    out[y * w + x] = isNaN(a[y * w + x]) || !n ? NaN : s / n;
  }
  return out;
}

// GeoTIFF sin comprimir del servicio: enteros de 16 bits con signo (o reales de 32), en tiras
function parseTiff(buf) {
  const dv = new DataView(buf);
  if (buf.byteLength < 8) return null;
  const le = dv.getUint16(0) === 0x4949;
  if (dv.getUint16(2, le) !== 42) return null;
  const ifd = dv.getUint32(4, le), n = dv.getUint16(ifd, le), T = {};
  const size = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 11: 4, 12: 8, 16: 8 };
  for (let i = 0; i < n; i++) {
    const o = ifd + 2 + i * 12, tag = dv.getUint16(o, le), type = dv.getUint16(o + 2, le), cnt = dv.getUint32(o + 4, le);
    if (!size[type]) continue;
    const vo = size[type] * cnt <= 4 ? o + 8 : dv.getUint32(o + 8, le), v = [];
    for (let j = 0; j < cnt && j < 64; j++) {
      const p = vo + j * size[type];
      v.push(type === 3 ? dv.getUint16(p, le) : type === 4 ? dv.getUint32(p, le) : type === 12 ? dv.getFloat64(p, le) : type === 11 ? dv.getFloat32(p, le) : dv.getUint8(p));
    }
    T[tag] = v;
  }
  const w = T[256]?.[0], h = T[257]?.[0], bits = T[258]?.[0], comp = T[259]?.[0] ?? 1, fmt = T[339]?.[0] ?? 1;
  if (!w || !h || comp !== 1 || !T[273] || !T[33550] || !T[33922]) return null;
  const nodata = T[42113] ? Number(String.fromCharCode(...T[42113]).replace(/\0/g, '')) : NaN;
  const a = new Float32Array(w * h);
  let k = 0;
  // tiras: hay que leer todas, aunque el recuento de offsets supere los 64 guardados
  const nStrips = Math.ceil(h / (T[278]?.[0] || h));
  const offs = readArr(dv, le, T, 273, nStrips, buf), lens = readArr(dv, le, T, 279, nStrips, buf);
  for (let s = 0; s < offs.length; s++) {
    let p = offs[s];
    const end = p + lens[s];
    for (; p < end && k < a.length; p += bits / 8, k++) {
      a[k] = bits === 16 ? (fmt === 2 ? dv.getInt16(p, le) : dv.getUint16(p, le)) : bits === 32 ? (fmt === 3 ? dv.getFloat32(p, le) : dv.getInt32(p, le)) : dv.getUint8(p);
    }
  }
  for (let i = 0; i < a.length; i++) if (a[i] === nodata || a[i] < -500 || a[i] > 5000) a[i] = NaN;
  return { w, h, a, dlon: T[33550][0], dlat: T[33550][1], lon0: T[33922][3], lat0: T[33922][4] };
}

// Lee entero un campo largo (los offsets y longitudes de las tiras)
function readArr(dv, le, T, tag, cnt, buf) {
  if (T[tag].length >= cnt) return T[tag].slice(0, cnt);
  const ifd = dv.getUint32(4, le), n = dv.getUint16(ifd, le);
  for (let i = 0; i < n; i++) {
    const o = ifd + 2 + i * 12;
    if (dv.getUint16(o, le) !== tag) continue;
    const type = dv.getUint16(o + 2, le), c = dv.getUint32(o + 4, le), sz = type === 3 ? 2 : 4;
    const vo = sz * c <= 4 ? o + 8 : dv.getUint32(o + 8, le), v = [];
    for (let j = 0; j < c; j++) v.push(type === 3 ? dv.getUint16(vo + j * sz, le) : dv.getUint32(vo + j * sz, le));
    return v;
  }
  return T[tag];
}

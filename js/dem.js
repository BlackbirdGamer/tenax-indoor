// Altitud de cualquier punto a partir de las teselas de relieve Terrarium (AWS, abiertas y sin límite de peticiones).
// Sirve para rutas largas, donde pedir miles de puntos a Open-Meteo acaba en «demasiadas peticiones».
const DEM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const ZE = 12; // ≈ 30 m por píxel en España: de sobra para el perfil de una ruta

export async function elevationFromTiles(pts, onProgress) {
  const n = 256 * 2 ** ZE;
  const px = pts.map((p) => {
    const s = Math.sin((p.lat * Math.PI) / 180);
    return [((p.lon + 180) / 360) * n - 0.5, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n - 0.5];
  });
  const need = new Set();
  px.forEach(([x, y], i) => {
    if (Number.isFinite(pts[i].ele)) return;
    for (const dx of [0, 1]) for (const dy of [0, 1]) need.add(Math.floor((x + dx) / 256) + '/' + Math.floor((y + dy) / 256));
  });
  const tiles = new Map(), keys = [...need];
  let done = 0, next = 0;
  const worker = async () => {
    while (next < keys.length) {
      const k = keys[next++];
      tiles.set(k, await loadTile(...k.split('/').map(Number)));
      onProgress?.(++done / keys.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  const at = (gx, gy) => {
    const t = tiles.get(Math.floor(gx / 256) + '/' + Math.floor(gy / 256));
    return t ? t[(gy & 255) * 256 + (gx & 255)] : NaN;
  };
  px.forEach(([x, y], i) => {
    if (Number.isFinite(pts[i].ele)) return;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const v = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
    if (Number.isFinite(v)) pts[i].ele = Math.max(v, -50);
  });
}

async function loadTile(tx, ty) {
  for (let a = 1; a <= 3; a++) {
    try {
      const res = await fetch(DEM_URL.replace('{z}', ZE).replace('{x}', tx).replace('{y}', ty));
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const { data: px, ch } = await decodePng(await res.arrayBuffer());
      const h = new Float32Array(256 * 256);
      for (let i = 0; i < h.length; i++) h[i] = px[i * ch] * 256 + px[i * ch + 1] + px[i * ch + 2] / 256 - 32768;
      return despike(h);
    } catch (e) {
      if (a === 3) { console.warn('Relieve no disponible', tx, ty, e); return null; }
      await new Promise((r) => setTimeout(r, 800 * a));
    }
  }
}

// ---------- PNG del relieve, descodificado sin canvas ----------
async function decodePng(buf) {
  const b = new Uint8Array(buf), dv = new DataView(buf);
  let p = 8, w = 0, hgt = 0, depth = 8, type = 2;
  const parts = [];
  while (p < b.length) {
    const len = dv.getUint32(p), t = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
    if (t === 'IHDR') { w = dv.getUint32(p + 8); hgt = dv.getUint32(p + 12); depth = b[p + 16]; type = b[p + 17]; }
    else if (t === 'IDAT') parts.push(b.subarray(p + 8, p + 8 + len));
    else if (t === 'IEND') break;
    p += 12 + len;
  }
  if (depth !== 8 || (type !== 2 && type !== 6)) throw new Error('PNG de relieve no admitido');
  const ch = type === 6 ? 4 : 3;
  const raw = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const stride = w * ch, out = new Uint8Array(stride * hgt);
  for (let y = 0; y < hgt; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? out[dst + x - ch] : 0, up = y ? out[dst - stride + x] : 0, c = x >= ch && y ? out[dst - stride + x - ch] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const pp = a + up - c, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      out[dst + x] = v & 255;
    }
  }
  return { data: out, ch };
}

// Quita píxeles sueltos que se salen de sus vecinos (errores del modelo de relieve)
function despike(h) {
  const out = new Float32Array(h);
  const nb = new Float32Array(8);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const v = h[y * 256 + x];
    // Comprobación rápida: casi todos los píxeles se parecen a sus vecinos y se saltan
    const l = h[y * 256 + Math.max(0, x - 1)], r = h[y * 256 + Math.min(255, x + 1)], u = h[Math.max(0, y - 1) * 256 + x], d = h[Math.min(255, y + 1) * 256 + x];
    if (Math.abs(v - Math.min(l, r, u, d)) <= 25 || Math.abs(v - Math.max(l, r, u, d)) <= 25) {
      if (v >= Math.min(l, r, u, d) - 25 && v <= Math.max(l, r, u, d) + 25) continue;
    }
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < 256 && yy < 256) nb[n++] = h[yy * 256 + xx];
    }
    const arr = Array.from(nb.subarray(0, n)).sort((a, b) => a - b);
    const med = arr[n >> 1];
    if (Math.abs(h[y * 256 + x] - med) > 25) out[y * 256 + x] = med;
  }
  return out;
}

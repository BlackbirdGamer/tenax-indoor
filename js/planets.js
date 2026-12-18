// Marte y la Luna: relieve real, rutas sugeridas y datos de cada sitio (gravedad, aire, colores).
//
// Relieve (sin clave, con CORS abierto, servido por el USGS Astrogeology en S3 y leído por trozos con Range):
//  - Marte: MOLA (Mars Global Surveyor), 128 píxeles por grado (463 m), GeoTIFF en mosaicos de 512×512 con LZW.
//    Dominio público (CC0). Smith et al. 2001; mosaico «mola128_mola64_merge» del USGS.
//  - Luna: LOLA (Lunar Reconnaissance Orbiter), 256 píxeles por grado (118 m), GeoTIFF sin comprimir, una fila por
//    tira; se leen solo las columnas que hacen falta de cada fila. Dominio público. Valores × 0,5 = metros.
//
// Cómo encaja con el resto del programa: todo (3D, física, mapas) trabaja con latitud y longitud de la Tierra.
// Una ruta de Marte se guarda con sus coordenadas reales de Marte y, al abrirla, se pasa a «coordenadas virtuales»
// multiplicando latitud y longitud por k = radio del planeta / radio de la Tierra. Así las distancias en metros que
// calcula el programa son las de Marte (exactas de norte a sur; de este a oeste, con un error de pocas centésimas
// cerca del ecuador, que es donde están las rutas). El relieve se pide deshaciendo el cambio (÷ k).

const R_EARTH = 6371008.8; // el mismo radio que usa gpx.js

export const PLANETS = {
  mars: {
    id: 'mars', name: 'Marte', R: 3396190, g: 3.721, rho: 0.020, // densidad del aire en superficie (kg/m³)
    k: 3396190 / R_EARTH,
    credit: 'Relieve de Marte: MOLA (NASA/GSFC, MGS) · mosaico USGS Astrogeology',
    sky: { top: '#b98057', bottom: '#d6ad86', fog: '#cf9f77', sun: '#fff1dc', hemiTop: '#ffe2c4', hemiBottom: '#9a5a38', hemi: 1.15, sunI: 1.5 },
    ground: ['#b3643a', '#a8582f', '#c07548', '#bd6c40', '#9c5332', '#c9875a'].map((h) => h),
    dark: '#7d4630', cliff: '#8e5236', rock: ['#6e3b26', '#84492f', '#5c3424', '#95583a'],
    dirt: { verge: '#a95f37', dirt: '#c98c5e', rut: '#a15a36', mid: '#b97a4e', light: '#d8a77c' },
    craters: 0.45, rocks: 0.5,
  },
  moon: {
    id: 'moon', name: 'Luna', R: 1737400, g: 1.62, rho: 0, // sin aire
    k: 1737400 / R_EARTH,
    credit: 'Relieve de la Luna: LOLA (NASA/GSFC, LRO) · mosaico USGS Astrogeology',
    sky: { top: '#000000', bottom: '#06070b', fog: '#0b0c10', sun: '#ffffff', hemiTop: '#9aa0aa', hemiBottom: '#2a2a2c', hemi: 0.55, sunI: 2.3 },
    ground: ['#8b8883', '#7e7b76', '#96938d', '#85827d', '#77746f', '#9e9b95'],
    dark: '#5d5b58', cliff: '#66635f', rock: ['#5a5855', '#6e6b67', '#4b4a48', '#807d78'],
    dirt: { verge: '#8a8782', dirt: '#a8a49d', rut: '#7d7a75', mid: '#9a968f', light: '#b6b2ab' },
    craters: 0.8, rocks: 0.7,
  },
};
export const planetOf = (type) => PLANETS[String(type || '').toLowerCase()] || null;

// Rutas sugeridas: puntos de paso en coordenadas reales del planeta (latitud norte, longitud este en grados).
// El trazado es nuestro (no hay caminos en Marte); el relieve de cada punto es el real del MOLA o del LOLA.
export const PLANET_ROUTES = [
  { id: 'olympus', km: 26.5, gain: 2656, planet: 'mars', name: 'Olympus Mons: la ladera este',
    desc: 'El volcán más alto del sistema solar. Subida larga por su flanco este, con 2,5 km de desnivel.',
    pts: [[18.48, -129.66], [18.52, -129.80], [18.49, -129.95], [18.52, -130.10]] },
  { id: 'marineris', km: 42.0, gain: 390, planet: 'mars', name: 'Valles Marineris: el borde de Coprates Chasma',
    desc: 'Por la meseta, junto al borde norte del gran cañón de Marte, que baja más de 2 km a tu lado.',
    pts: [[-12.02, -62.25], [-12.06, -62.05], [-12.10, -61.85], [-12.13, -61.70], [-12.16, -61.55]] },
  { id: 'gale', km: 16.1, gain: 232, planet: 'mars', name: 'Cráter Gale: hacia el monte Sharp',
    desc: 'Por el fondo del cráter donde aterrizó el Curiosity, hasta las faldas del monte Sharp.',
    pts: [[-4.45, 137.32], [-4.50, 137.36], [-4.55, 137.40], [-4.59, 137.44], [-4.64, 137.47], [-4.665, 137.485]] },
  { id: 'jezero', km: 23.4, gain: 208, planet: 'mars', name: 'Cráter Jezero: el lago del Perseverance',
    desc: 'Vuelta por el fondo del antiguo lago de Jezero, junto al delta que explora el Perseverance.',
    loop: true,
    pts: [[18.44, 77.45], [18.50, 77.40], [18.53, 77.50], [18.47, 77.56]] },
  { id: 'tranquilidad', km: 20.1, gain: 10, planet: 'moon', name: 'Mar de la Tranquilidad: base del Apolo 11',
    desc: 'Llano de lava oscura hasta el sitio donde Armstrong y Aldrin pisaron la Luna en 1969.',
    pts: [[0.45, 22.85], [0.52, 23.05], [0.60, 23.25], [0.65, 23.40], [0.674, 23.473]] },
  { id: 'hadley', km: 15.9, gain: 165, planet: 'moon', name: 'Rima Hadley: el Apolo 15 y los Apeninos',
    desc: 'Ida y vuelta junto al surco de Hadley, al pie de los montes Apeninos, por donde rodó el primer coche lunar.',
    back: true,
    pts: [[25.97, 3.71], [26.05, 3.69], [26.13, 3.66], [26.21, 3.61]] },
  { id: 'tycho', km: 31.3, gain: 1247, planet: 'moon', name: 'Cráter Tycho: el borde norte',
    desc: 'Por el exterior del borde de Tycho, uno de los cráteres más jóvenes y brillantes de la cara visible.',
    pts: [[-41.45, -11.90], [-41.42, -11.55], [-41.41, -11.20], [-41.44, -10.85]] },
];

// ---------- Lectura de GeoTIFF por trozos ----------
const MARS_URL = 'https://asc-pds-services.s3.us-west-2.amazonaws.com/wms_basemaps3/Mars/MOLA/mola128_mola64_merge_90Nto90S_SimpleC_clon0_cog.tif';
const MOON_URL = 'https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic/Lunar_LRO_LOLA_Global_LDEM_118m_Mar2014.tif';

async function range(url, a, b) {
  for (let t = 1; ; t++) {
    try {
      const r = await fetch(url, { headers: { Range: `bytes=${a}-${b}` } });
      if (r.status !== 206 && r.status !== 200) throw new Error('HTTP ' + r.status);
      return new DataView(await r.arrayBuffer());
    } catch (e) {
      if (t >= 3) throw e;
      await new Promise((r) => setTimeout(r, 700 * t));
    }
  }
}

// Cabecera de un TIFF (clásico o BigTIFF): las etiquetas que hacen falta
async function tiffHeader(url, size) {
  const dv = await range(url, 0, size - 1);
  const le = dv.getUint16(0) === 0x4949, u16 = (o) => dv.getUint16(o, le), u32 = (o) => dv.getUint32(o, le);
  const u64 = (o) => Number(dv.getBigUint64(o, le));
  const big = u16(2) === 43;
  const ifd = big ? u64(8) : u32(4), n = big ? u64(ifd) : u16(ifd), es = big ? 20 : 12;
  const tags = {};
  for (let i = 0; i < n; i++) {
    const e = ifd + (big ? 8 : 2) + i * es, tag = u16(e), typ = u16(e + 2), cnt = big ? u64(e + 4) : u32(e + 4), vo = e + (big ? 12 : 8);
    const sz = { 3: 2, 4: 4, 16: 8, 12: 8 }[typ] || 1;
    const inl = sz * cnt <= (big ? 8 : 4), off = inl ? vo : big ? u64(vo) : u32(vo);
    const read = (k) => (typ === 3 ? u16(off + k * 2) : typ === 4 ? u32(off + k * 4) : typ === 16 ? u64(off + k * 8) : typ === 12 ? dv.getFloat64(off + k * 8, le) : 0);
    tags[tag] = { cnt, off, read, inl };
  }
  return { dv, le, tags };
}

// Descompresor LZW de TIFF (códigos de 9 a 12 bits, el más significativo primero)
function lzw(src, outLen) {
  const out = new Uint8Array(outLen);
  let op = 0, bitPos = 0, width = 9;
  const dict = new Array(4096);
  let next = 258, prev = null;
  const total = src.length * 8;
  const read = () => {
    if (bitPos + width > total) return 257;
    let v = 0;
    for (let i = 0; i < width; i++) { const b = bitPos + i; v = (v << 1) | ((src[b >> 3] >> (7 - (b & 7))) & 1); }
    bitPos += width;
    return v;
  };
  for (;;) {
    const code = read();
    if (code === 257) break;
    if (code === 256) { next = 258; width = 9; prev = null; continue; }
    let entry;
    if (code < 256) entry = [code];
    else if (code < next && dict[code]) entry = dict[code];
    else if (prev) entry = prev.concat(prev[0]);
    else break;
    for (let i = 0; i < entry.length && op < outLen; i++) out[op++] = entry[i];
    if (prev) { dict[next++] = prev.concat(entry[0]); }
    prev = entry;
    if (next + 1 >= 1 << width && width < 12) width++;
  }
  return out;
}

// Ventanas ya recortadas para las rutas sugeridas (samples/planet-*.dem.json): el relieve de la ruta y de 6 km
// alrededor, para que la ruta cargue al momento y sin depender del servidor del USGS. Fuera de la ventana se lee
// del mosaico como siempre.
const wins = { mars: [], moon: [] };
const HEAD = {
  mars: { ppd: 128, half: 0 }, // mismos valores que dan las cabeceras de los TIFF
  moon: { ppd: 256, half: 0.5 },
};
function winPx(id, px, py) {
  for (const w of wins[id]) {
    const x = px - w.x0, y = py - w.y0;
    if (x >= 0 && y >= 0 && x < w.w && y < w.h) return w.data[y * w.w + x];
  }
  return undefined;
}
export async function loadPlanetWindow(url) {
  const w = await (await fetch(url)).json();
  let o = wins[w.planet].find((q) => q.x0 === w.x0 && q.y0 === w.y0);
  if (!o) wins[w.planet].push((o = { ...w, data: Float32Array.from(w.data) }));
  return o;
}
// Ventana ya cargada que contiene el punto (coordenadas reales del planeta), o null
export function planetWindowAt(id, lat, lon) {
  const h = HEAD[id], px = (lon + 180) * h.ppd - h.half, py = (90 - lat) * h.ppd - h.half;
  return wins[id]?.find((w) => px >= w.x0 && py >= w.y0 && px < w.x0 + w.w && py < w.y0 + w.h) || null;
}

// Mapa del propio planeta (nunca uno de la Tierra): el relieve real de la ventana, sombreado con el sol del
// noroeste y teñido con los colores del suelo de cada sitio. Devuelve el lienzo y sus límites en grados reales
// [oeste, sur, este, norte]. Sin ventana (ruta importada), un fondo liso del color del suelo.
export function planetMap(pl, w, maxW = 900) {
  const cv = document.createElement('canvas');
  if (!w) { cv.width = cv.height = 4; const g = cv.getContext('2d'); g.fillStyle = pl.ground[0]; g.fillRect(0, 0, 4, 4); return { canvas: cv, bounds: null }; }
  const h = HEAD[pl.id], s = Math.max(1, Math.min(8, Math.floor(maxW / w.w)));
  const W = (w.w - 1) * s, H = (w.h - 1) * s;
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), img = g.createImageData(W, H);
  const at = (x, y) => w.data[Math.min(w.h - 1, y) * w.w + Math.min(w.w - 1, x)];
  const el = (fx, fy) => { const x = Math.floor(fx), y = Math.floor(fy), tx = fx - x, ty = fy - y; return (at(x, y) * (1 - tx) + at(x + 1, y) * tx) * (1 - ty) + (at(x, y + 1) * (1 - tx) + at(x + 1, y + 1) * tx) * ty; };
  let lo = Infinity, hi = -Infinity;
  for (const v of w.data) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const dark = hex(pl.dark), light = hex(pl.ground[pl.ground.length - 1]);
  const mpp = (Math.PI * pl.R) / 180 / h.ppd / s; // metros por píxel del mapa (de norte a sur)
  const midLat = 90 - (w.y0 + w.h / 2 + h.half) / h.ppd, kx = Math.cos((midLat * Math.PI) / 180);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const fx = x / s, fy = y / s, e = el(fx, fy);
    const dzx = (el(Math.min(w.w - 1.001, fx + 1 / s), fy) - el(Math.max(0, fx - 1 / s), fy)) / (2 * mpp * kx);
    const dzy = (el(fx, Math.min(w.h - 1.001, fy + 1 / s)) - el(fx, Math.max(0, fy - 1 / s))) / (2 * mpp);
    // sol del noroeste a 45°: luz = normal · sol
    const nl = Math.hypot(dzx, dzy, 1), shade = Math.max(0.25, Math.min(1.5, (0.5 * dzx + 0.5 * dzy + 0.707) / nl / 0.707));
    const t = hi > lo ? (e - lo) / (hi - lo) : 0.5, i = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) img.data[i + c] = Math.min(255, (dark[c] + (light[c] - dark[c]) * (0.25 + 0.75 * t)) * shade);
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const lonOf = (px) => (px + h.half) / h.ppd - 180, latOf = (py) => 90 - (py + h.half) / h.ppd;
  return { canvas: cv, bounds: [lonOf(w.x0), latOf(w.y0 + w.h - 1), lonOf(w.x0 + w.w - 1), latOf(w.y0)] };
}

// Coordenadas reales del planeta a partir de las virtuales con que trabaja el motor (ver toVirtual)
export const toReal = (pl, lat, lon) => [lat / pl.k, lon / pl.k];
// Recorta la ventana de una ruta (para generar los archivos de samples/; no se usa al rodar)
export async function cutPlanetWindow(pl, pts, marginM = 6000) {
  const { ppd } = HEAD[pl.id], mPerDeg = (Math.PI * pl.R) / 180;
  let la0 = 90, la1 = -90, lo0 = 180, lo1 = -180;
  for (const p of pts) { la0 = Math.min(la0, p.lat); la1 = Math.max(la1, p.lat); lo0 = Math.min(lo0, p.lon); lo1 = Math.max(lo1, p.lon); }
  const dLa = marginM / mPerDeg, dLo = marginM / (mPerDeg * Math.cos(((la0 + la1) / 2) * Math.PI / 180));
  const x0 = Math.floor((lo0 - dLo + 180) * ppd), x1 = Math.ceil((lo1 + dLo + 180) * ppd);
  const y0 = Math.floor((90 - la1 - dLa) * ppd), y1 = Math.ceil((90 - la0 + dLa) * ppd);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, data = new Array(w * h);
  const at = pl.id === 'mars' ? marsPx : moonPx;
  await Promise.all(Array.from({ length: w * h }, async (_, i) => { data[i] = Math.round((await at(x0 + (i % w), y0 + Math.floor(i / w))) * 2) / 2; }));
  return { planet: pl.id, x0, y0, w, h, data };
}

// Marte: mosaicos de 512×512 enteros de 16 bits con LZW
const mars = { head: null, tiles: new Map() };
async function marsHead() {
  if (!mars.head) mars.head = (async () => {
    const { tags } = await tiffHeader(MARS_URL, 40000);
    const W = tags[256].read(0), H = tags[257].read(0), tw = tags[322].read(0), th = tags[323].read(0);
    const n = tags[324].cnt, offs = new Array(n), lens = new Array(n);
    for (let i = 0; i < n; i++) { offs[i] = tags[324].read(i); lens[i] = tags[325].read(i); }
    return { W, H, tw, th, across: Math.ceil(W / tw), offs, lens, ppd: (W - 1) / 360 };
  })();
  return mars.head;
}
async function marsTile(col, row) {
  const k = col + '/' + row;
  if (!mars.tiles.has(k)) mars.tiles.set(k, (async () => {
    const h = await marsHead();
    const i = row * h.across + col, dv = await range(MARS_URL, h.offs[i], h.offs[i] + h.lens[i] - 1);
    const raw = lzw(new Uint8Array(dv.buffer), h.tw * h.th * 2);
    const v = new Int16Array(h.tw * h.th), d = new DataView(raw.buffer);
    for (let p = 0; p < v.length; p++) v[p] = d.getInt16(p * 2, true);
    return v;
  })());
  return mars.tiles.get(k);
}
// Altura de Marte en el píxel (px, py) del mosaico global
async function marsPx(px, py) {
  const w = winPx('mars', px, py);
  if (w !== undefined) return w;
  const h = await marsHead();
  const col = Math.floor(px / h.tw), row = Math.floor(py / h.th), t = await marsTile(col, row);
  const v = t[(py - row * h.th) * h.tw + (px - col * h.tw)];
  return v === -32768 ? NaN : v;
}

// Luna: filas sin comprimir. Se piden bloques de 32 filas × 1024 columnas (una petición pequeña por fila).
const moon = { head: null, blocks: new Map() };
const MB_R = 32, MB_C = 1024;
async function moonHead() {
  if (!moon.head) moon.head = (async () => {
    const { tags } = await tiffHeader(MOON_URL, 4096);
    const W = tags[256].read(0), H = tags[257].read(0);
    const so = tags[273];
    // las tiras son contiguas (una fila cada una): basta con la primera y el paso
    const d = await range(MOON_URL, so.off, so.off + 15);
    const o0 = Number(d.getBigUint64(0, true)), o1 = Number(d.getBigUint64(8, true));
    return { W, H, o0, step: o1 - o0, ppd: W / 360 };
  })();
  return moon.head;
}
async function moonBlock(bc, br) {
  const k = bc + '/' + br;
  if (!moon.blocks.has(k)) moon.blocks.set(k, (async () => {
    const h = await moonHead();
    const v = new Int16Array(MB_R * MB_C);
    await Promise.all(Array.from({ length: MB_R }, async (_, r) => {
      const y = br * MB_R + r;
      if (y >= h.H) return;
      const a = h.o0 + y * h.step + bc * MB_C * 2, dv = await range(MOON_URL, a, a + MB_C * 2 - 1);
      for (let c = 0; c < MB_C && c * 2 + 1 < dv.byteLength; c++) v[r * MB_C + c] = dv.getInt16(c * 2, true);
    }));
    return v;
  })());
  return moon.blocks.get(k);
}
async function moonPx(px, py) {
  const w = winPx('moon', px, py);
  if (w !== undefined) return w;
  const bc = Math.floor(px / MB_C), br = Math.floor(py / MB_R), b = await moonBlock(bc, br);
  return b[(py - br * MB_R) * MB_C + (px - bc * MB_C)] * 0.5;
}

// Altura (m) en coordenadas reales del planeta, interpolada entre los 4 píxeles vecinos
export async function planetElev(pl, lat, lon) {
  const h = HEAD[pl.id];
  const px = (lon + 180) * h.ppd - h.half, py = (90 - lat) * h.ppd - h.half;
  const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
  const at = pl.id === 'mars' ? marsPx : moonPx;
  const [a, b, c, d] = await Promise.all([at(x0, y0), at(x0 + 1, y0), at(x0, y0 + 1), at(x0 + 1, y0 + 1)]);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

// Rejilla de 256×256 alturas para una tesela z (en coordenadas virtuales), como las de Terrarium.
// lat(y) y lon(x) pasan de coordenadas de tesela virtuales a grados virtuales.
export async function planetDemTile(pl, tx, ty, lat, lon) {
  const h = HEAD[pl.id], half = h.half;
  const out = new Float32Array(256 * 256);
  // primero se piden todos los trozos del mosaico que hacen falta, luego se interpola sin esperas
  const P = new Float64Array(256 * 2), Q = new Float64Array(256 * 2);
  for (let i = 0; i < 256; i++) { P[i] = (lon(tx + (i + 0.5) / 256) / pl.k + 180) * h.ppd - half; Q[i] = (90 - lat(ty + (i + 0.5) / 256) / pl.k) * h.ppd - half; }
  const px0 = Math.floor(Math.min(P[0], P[255])), px1 = Math.ceil(Math.max(P[0], P[255])) + 1;
  const py0 = Math.floor(Math.min(Q[0], Q[255])), py1 = Math.ceil(Math.max(Q[0], Q[255])) + 1;
  const W = px1 - px0 + 1, grid = new Float32Array(W * (py1 - py0 + 1));
  const at = pl.id === 'mars' ? marsPx : moonPx;
  const jobs = [];
  for (let y = py0; y <= py1; y++) for (let x = px0; x <= px1; x++) jobs.push(at(x, y).then((v) => { grid[(y - py0) * W + (x - px0)] = v; }));
  await Promise.all(jobs);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const px = P[i] - px0, py = Q[j] - py0, x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
    const g = (x, y) => grid[y * W + x];
    out[j * 256 + i] = (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy;
  }
  return out;
}

// GPX de una ruta sugerida: puntos de paso unidos con curvas suaves, un punto cada 20 m, con la altura real.
// Se guarda en coordenadas reales del planeta y con <type>mars</type> o <type>moon</type>.
export async function planetRouteGpx(r, onProgress) {
  const pl = PLANETS[r.planet];
  const way = r.loop ? [...r.pts, r.pts[0]] : r.back ? [...r.pts, ...r.pts.slice(0, -1).reverse()] : r.pts;
  // Catmull-Rom entre los puntos de paso (para que no sean rectas con esquinas)
  const P = (i) => way[Math.max(0, Math.min(way.length - 1, i))];
  const pts = [];
  const mPerDeg = (Math.PI * pl.R) / 180;
  for (let s = 0; s < way.length - 1; s++) {
    const a = P(s), b = P(s + 1), L = Math.hypot((b[0] - a[0]) * mPerDeg, (b[1] - a[1]) * mPerDeg * Math.cos((a[0] * Math.PI) / 180));
    const n = Math.max(2, Math.ceil(L / 20));
    for (let k = 0; k < n; k++) {
      const t = k / n, p0 = r.loop ? way[(s - 1 + way.length - 1) % (way.length - 1)] : P(s - 1), p3 = r.loop ? way[(s + 2) % (way.length - 1)] : P(s + 2);
      const cr = (i) => 0.5 * (2 * a[i] + (-p0[i] + b[i]) * t + (2 * p0[i] - 5 * a[i] + 4 * b[i] - p3[i]) * t * t + (-p0[i] + 3 * a[i] - 3 * b[i] + p3[i]) * t * t * t);
      pts.push({ lat: cr(0), lon: cr(1) });
    }
  }
  pts.push({ lat: way[way.length - 1][0], lon: way[way.length - 1][1] });
  let done = 0;
  for (let i = 0; i < pts.length; i += 64) {
    await Promise.all(pts.slice(i, i + 64).map(async (p) => { p.ele = await planetElev(pl, p.lat, p.lon); }));
    done = Math.min(pts.length, i + 64);
    onProgress?.(done / pts.length);
  }
  const esc = (s) => s.replace(/[<&>]/g, '');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="TENAX Indoor · ' + esc(pl.credit) + '" xmlns="http://www.topografix.com/GPX/1/1">' +
    `<metadata><name>${esc(r.name)}</name><desc>${esc(r.desc)}</desc></metadata><trk><name>${esc(r.name)}</name><type>${pl.id}</type><trkseg>\n` +
    pts.filter((p) => Number.isFinite(p.ele)).map((p) => `<trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><ele>${p.ele.toFixed(1)}</ele></trkpt>`).join('\n') +
    '\n</trkseg></trk></gpx>\n';
}

// Paso a coordenadas virtuales (ver arriba) de los puntos de una ruta de Marte o de la Luna
export function toVirtual(pl, pts) { for (const p of pts) { p.lat *= pl.k; p.lon *= pl.k; } return pts; }

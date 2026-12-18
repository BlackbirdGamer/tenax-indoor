import { elevationFromTiles } from './dem.js?v=209';
// Carga y procesado de rutas GPX: distancia acumulada, altitud suavizada, pendiente y subidas.

const R = 6371008.8;
const toRad = (d) => (d * Math.PI) / 180;

export function haversine(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function bearing(a, b) {
  const y = Math.sin(toRad(b.lon - a.lon)) * Math.cos(toRad(b.lat));
  const x =
    Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) -
    Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lon - a.lon));
  return Math.atan2(y, x); // radianes, 0 = norte, sentido horario
}

export function parseGpx(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('El archivo no es un GPX válido.');
  let nodes = [...doc.getElementsByTagName('trkpt')];
  if (nodes.length < 2) nodes = [...doc.getElementsByTagName('rtept')];
  if (nodes.length < 2) throw new Error('El GPX no tiene puntos de track.');
  const name =
    doc.querySelector('trk > name')?.textContent?.trim() ||
    doc.querySelector('metadata > name')?.textContent?.trim() ||
    'Ruta';
  const pts = [];
  for (const n of nodes) {
    const lat = parseFloat(n.getAttribute('lat'));
    const lon = parseFloat(n.getAttribute('lon'));
    const eleNode = n.getElementsByTagName('ele')[0];
    const ele = eleNode ? parseFloat(eleNode.textContent) : NaN;
    if (Number.isFinite(lat) && Number.isFinite(lon)) pts.push({ lat, lon, ele });
  }
  const type = doc.querySelector('trk > type')?.textContent?.trim() || '';
  return { name, pts, type };
}

// Pone la altitud a los puntos que no la traen: primero con las teselas de relieve (sin límite de peticiones,
// vale para rutas de cientos de km) y, si alguna falla, esos puntos se piden a Open-Meteo.
export async function fillMissingElevation(pts, onProgress) {
  if (pts.every((p) => Number.isFinite(p.ele))) return;
  try { await elevationFromTiles(pts, (f) => onProgress?.(f * 0.95)); } catch (e) { console.warn('Relieve por teselas', e); }
  const left = pts.filter((p) => !Number.isFinite(p.ele));
  for (let i = 0; i < left.length; i += 100) {
    const chunk = left.slice(i, i + 100);
    const url =
      'https://api.open-meteo.com/v1/elevation?latitude=' +
      chunk.map((p) => p.lat.toFixed(6)).join(',') +
      '&longitude=' +
      chunk.map((p) => p.lon.toFixed(6)).join(',');
    let data;
    for (let attempt = 0; attempt < 6 && !data; attempt++) {
      try { const r = await fetch(url); if (r.ok) { data = await r.json(); break; } } catch {}
      await new Promise((res) => setTimeout(res, 3000 * (attempt + 1)));
    }
    if (!data) throw new Error('No se pudo obtener la altitud de la ruta. Revisa la conexión y vuelve a tocarla.');
    data.elevation.forEach((e, k) => (chunk[k].ele = e));
    onProgress?.(Math.min(1, 0.95 + 0.05 * (i + 100) / left.length));
  }
}

function smooth(arr, radius) {
  const out = new Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    let sum = 0, w = 0;
    for (let k = -radius; k <= radius; k++) {
      const j = Math.min(arr.length - 1, Math.max(0, i + k));
      const wk = radius + 1 - Math.abs(k);
      sum += arr[j] * wk; w += wk;
    }
    out[i] = sum / w;
  }
  return out;
}

const STEP = 10; // metros entre puntos remuestreados

export function buildRoute(name, rawPts) {
  // Quitar duplicados consecutivos
  const pts = rawPts.filter((p, i) => i === 0 || haversine(rawPts[i - 1], p) > 0.5);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversine(pts[i - 1], pts[i]));
  const total = cum[cum.length - 1];
  if (total < 100) throw new Error('La ruta es demasiado corta.');

  // Remuestreo cada STEP metros
  const n = Math.floor(total / STEP) + 1;
  const lat = new Float64Array(n), lon = new Float64Array(n), eleRaw = new Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.min(i * STEP, total);
    while (j < cum.length - 2 && cum[j + 1] < d) j++;
    const seg = cum[j + 1] - cum[j] || 1;
    const t = (d - cum[j]) / seg;
    lat[i] = pts[j].lat + (pts[j + 1].lat - pts[j].lat) * t;
    lon[i] = pts[j].lon + (pts[j + 1].lon - pts[j].lon) * t;
    eleRaw[i] = pts[j].ele + (pts[j + 1].ele - pts[j].ele) * t;
  }
  const ele = Float64Array.from(smooth(eleRaw, 6)); // ~60 m

  // Pendiente centrada y suavizada
  const g = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) g[i] = ((ele[i + 1] - ele[i - 1]) / (2 * STEP)) * 100;
  g[0] = g[1] || 0; g[n - 1] = g[n - 2] || 0;
  const grade = Float64Array.from(smooth(g, 3).map((x) => Math.max(-25, Math.min(25, x))));

  let gain = 0, loss = 0;
  for (let i = 1; i < n; i++) {
    const de = ele[i] - ele[i - 1];
    if (de > 0) gain += de; else loss -= de;
  }

  const route = { name, step: STEP, n, total: (n - 1) * STEP, lat, lon, ele, grade, gain, loss };
  route.climbs = detectClimbs(route);
  route.minEle = Math.min(...ele);
  route.maxEle = Math.max(...ele);
  return route;
}

// Detecta subidas: tramos con pendiente media > 3 % en ventanas de 200 m, al menos 500 m y 30 m de desnivel.
function detectClimbs(r) {
  const win = Math.round(200 / r.step);
  const climbs = [];
  let start = -1;
  const isUp = (i) => {
    const k = Math.min(r.n - 1, i + win);
    return k > i && ((r.ele[k] - r.ele[i]) / ((k - i) * r.step)) * 100 > 3;
  };
  for (let i = 0; i < r.n; i++) {
    const up = i < r.n - 1 && isUp(i);
    if (up && start < 0) start = i;
    if (!up && start >= 0) {
      let end = Math.min(r.n - 1, i + win);
      // Recortar hasta la cota más alta
      let top = start;
      for (let k = start; k <= end; k++) if (r.ele[k] > r.ele[top]) top = k;
      end = top;
      const len = (end - start) * r.step;
      const gainC = r.ele[end] - r.ele[start];
      const last = climbs[climbs.length - 1];
      if (last && (start - last.endIdx) * r.step < 300 && r.ele[start] > r.ele[last.endIdx] - 20) {
        last.endIdx = end;
      } else if (len >= 500 && gainC >= 30) {
        climbs.push({ startIdx: start, endIdx: end });
      }
      start = -1;
    }
  }
  return climbs
    .map((c) => {
      const len = (c.endIdx - c.startIdx) * r.step;
      const gainC = r.ele[c.endIdx] - r.ele[c.startIdx];
      return {
        startIdx: c.startIdx, endIdx: c.endIdx,
        start: c.startIdx * r.step, end: c.endIdx * r.step,
        length: len, gain: gainC, avg: (gainC / len) * 100, top: r.ele[c.endIdx],
      };
    })
    .filter((c) => c.length >= 500 && c.gain >= 30);
}

// Interpolación de la ruta a una distancia d (m)
export function sampleAt(r, d) {
  const x = Math.max(0, Math.min(r.total, d)) / r.step;
  const i = Math.min(r.n - 2, Math.floor(x));
  const t = x - i;
  return {
    lat: r.lat[i] + (r.lat[i + 1] - r.lat[i]) * t,
    lon: r.lon[i] + (r.lon[i + 1] - r.lon[i]) * t,
    ele: r.ele[i] + (r.ele[i + 1] - r.ele[i]) * t,
    grade: r.grade[i] + (r.grade[i + 1] - r.grade[i]) * t,
  };
}

export function gradeColor(g) {
  if (g < -2) return '#4aa3df';
  if (g < 2) return '#4cc26b';
  if (g < 4) return '#b5d334';
  if (g < 6) return '#f2c230';
  if (g < 8) return '#f28c28';
  if (g < 10) return '#e8452c';
  if (g < 13) return '#b3202a';
  return '#6b1238';
}

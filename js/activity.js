// Importar salidas de ciclismo hechas fuera (reloj Garmin, Strava, otras apps): archivos FIT, GPX y TCX,
// sueltos, comprimidos (.gz) o dentro del ZIP de exportación de Garmin o Strava.
// Todo se lee en este dispositivo: los archivos no se envían a ningún sitio.

import { WINDOWS } from './store.js?v=179';

const FIT_EPOCH = 631065600; // 31-12-1989 en segundos Unix

// ---------- FIT ----------
const BASE = { // tamaño y valor «sin dato» por tipo base (5 bits bajos)
  0: [1, 0xff], 1: [1, 0x7f], 2: [1, 0xff], 3: [2, 0x7fff], 4: [2, 0xffff], 5: [4, 0x7fffffff], 6: [4, 0xffffffff],
  7: [1, null], 8: [4, null], 9: [8, null], 10: [1, 0], 11: [2, 0], 12: [4, 0], 13: [1, 0xff],
  14: [8, null], 15: [8, null], 16: [8, null],
};

function readVal(dv, o, type, size, le) {
  const t = type & 0x1f;
  const [bs, invalid] = BASE[t] || [1, null];
  if (size < bs || bs > 4 && t !== 9) return undefined;
  let v;
  switch (t) {
    case 0: case 2: case 10: case 13: v = dv.getUint8(o); break;
    case 1: v = dv.getInt8(o); break;
    case 3: v = dv.getInt16(o, le); break;
    case 4: case 11: v = dv.getUint16(o, le); break;
    case 5: v = dv.getInt32(o, le); break;
    case 6: case 12: v = dv.getUint32(o, le); break;
    case 8: v = dv.getFloat32(o, le); if (!isFinite(v)) return undefined; return v;
    case 9: v = dv.getFloat64(o, le); if (!isFinite(v)) return undefined; return v;
    default: return undefined;
  }
  return v === invalid ? undefined : v;
}

export function parseFit(buf) {
  const dv = new DataView(buf);
  const hs = dv.getUint8(0);
  if (buf.byteLength < 12 || String.fromCharCode(dv.getUint8(8), dv.getUint8(9), dv.getUint8(10), dv.getUint8(11)) !== '.FIT') {
    throw new Error('no es un archivo FIT');
  }
  const end = Math.min(buf.byteLength, hs + dv.getUint32(4, true));
  const defs = {};
  const points = [];
  let session = null, sport, lastTs = 0, o = hs;
  while (o < end) {
    const h = dv.getUint8(o++);
    if (h & 0x80) { // cabecera de hora comprimida: mensaje de datos
      const local = (h >> 5) & 3, off = h & 0x1f;
      let ts = (lastTs & ~0x1f) + off;
      if (off < (lastTs & 0x1f)) ts += 0x20;
      lastTs = ts;
      o = readData(local, o, ts);
      continue;
    }
    const local = h & 0x0f;
    if (h & 0x40) { // definición
      const le = dv.getUint8(o + 1) === 0;
      const num = dv.getUint16(o + 2, le);
      const n = dv.getUint8(o + 4);
      o += 5;
      const fields = [];
      for (let i = 0; i < n; i++, o += 3) fields.push([dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2)]);
      let devBytes = 0;
      if (h & 0x20) {
        const nd = dv.getUint8(o++);
        for (let i = 0; i < nd; i++, o += 3) devBytes += dv.getUint8(o + 1);
      }
      defs[local] = { le, num, fields, devBytes };
    } else {
      o = readData(local, o, null);
    }
  }

  function readData(local, at, cts) {
    const d = defs[local];
    if (!d) throw new Error('FIT dañado');
    const f = {};
    for (const [num, size, type] of d.fields) {
      f[num] = readVal(dv, at, type, size, d.le);
      at += size;
    }
    at += d.devBytes;
    if (f[253] != null) lastTs = f[253];
    const ts = f[253] ?? cts;
    if (d.num === 20 && ts != null) { // record
      const lat = f[0], lon = f[1];
      const alt = f[78] != null ? f[78] / 5 - 500 : f[2] != null ? f[2] / 5 - 500 : undefined;
      points.push({
        t: (ts + FIT_EPOCH) * 1000,
        lat: lat != null ? lat * (180 / 2 ** 31) : undefined,
        lon: lon != null ? lon * (180 / 2 ** 31) : undefined,
        ele: alt, hr: f[3], cad: f[4], p: f[7],
        dist: f[5] != null ? f[5] / 100 : undefined,
      });
    } else if (d.num === 18) { // session
      session = {
        sport: f[5], subSport: f[6],
        start: f[2] != null ? (f[2] + FIT_EPOCH) * 1000 : undefined,
        elapsed: f[7] != null ? f[7] / 1000 : undefined,
        timer: f[8] != null ? f[8] / 1000 : undefined,
        dist: f[9] != null ? f[9] / 100 : undefined,
        ascent: f[22], hrAvg: f[16], hrMax: f[17], avgP: f[20],
      };
    } else if (d.num === 12 && sport == null) { // sport
      sport = f[0];
    }
    return at;
  }

  const sp = session?.sport ?? sport;
  return {
    points, session,
    cycling: sp == null ? null : sp === 2,
    sportName: sp == null ? '' : ({ 0: 'genérico', 1: 'carrera', 2: 'ciclismo', 5: 'natación', 11: 'caminata', 17: 'senderismo' }[sp] || `deporte ${sp}`),
  };
}

// ---------- GPX / TCX ----------
const num = (el) => { const v = parseFloat(el?.textContent); return isFinite(v) ? v : undefined; };
const first = (el, name) => el.getElementsByTagNameNS('*', name)[0];

export function parseGpxActivity(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('GPX dañado');
  const points = [];
  for (const p of doc.getElementsByTagNameNS('*', 'trkpt')) {
    const time = first(p, 'time')?.textContent;
    if (!time) continue;
    points.push({
      t: Date.parse(time), lat: parseFloat(p.getAttribute('lat')), lon: parseFloat(p.getAttribute('lon')),
      ele: num(first(p, 'ele')), hr: num(first(p, 'hr')), cad: num(first(p, 'cad')),
      p: num(first(p, 'power')) ?? num(first(p, 'PowerInWatts')),
    });
  }
  const type = (first(doc, 'type')?.textContent || '').toLowerCase();
  const name = first(doc, 'name')?.textContent?.trim();
  return { points, name, cycling: type ? /cycl|bik|ride|ciclis|1$/.test(type) : null, sportName: type };
}

export function parseTcxActivity(text) {
  const doc = new DOMParser().parseFromString(text.trim(), 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('TCX dañado');
  const points = [];
  for (const p of doc.getElementsByTagNameNS('*', 'Trackpoint')) {
    const time = first(p, 'Time')?.textContent;
    if (!time) continue;
    const hrEl = first(p, 'HeartRateBpm');
    points.push({
      t: Date.parse(time),
      lat: num(first(p, 'LatitudeDegrees')), lon: num(first(p, 'LongitudeDegrees')),
      ele: num(first(p, 'AltitudeMeters')), dist: num(first(p, 'DistanceMeters')),
      hr: hrEl ? num(first(hrEl, 'Value')) : undefined, cad: num(first(p, 'Cadence')), p: num(first(p, 'Watts')),
    });
  }
  const act = first(doc, 'Activity');
  const sport = (act?.getAttribute('Sport') || '').toLowerCase();
  return { points, cycling: sport ? sport === 'biking' : null, sportName: sport, name: first(doc, 'Notes')?.textContent?.trim() };
}

// ---------- Resumen de una salida ----------
function hav(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

export function summarize(act, ftp) {
  const pts = act.points.filter((p) => isFinite(p.t)).sort((a, b) => a.t - b.t);
  if (pts.length < 10) return null;
  const s = act.session || {};
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  // Distancia
  let dist = s.dist;
  if (dist == null) {
    const withDist = pts.filter((p) => p.dist != null);
    if (withDist.length) dist = withDist[withDist.length - 1].dist - withDist[0].dist;
    else {
      dist = 0;
      let prev = null;
      for (const p of pts) {
        if (!isFinite(p.lat) || !isFinite(p.lon)) continue;
        if (prev) dist += hav(prev, p);
        prev = p;
      }
    }
  }
  // Desnivel positivo con un umbral para no sumar el ruido del altímetro
  let ascent = s.ascent;
  if (ascent == null) {
    ascent = 0;
    let ref = null;
    for (const p of pts) {
      if (p.ele == null) continue;
      if (ref == null) ref = p.ele;
      else if (p.ele - ref > 3) { ascent += p.ele - ref; ref = p.ele; }
      else if (p.ele < ref) ref = p.ele;
    }
  }
  // Tiempo en movimiento: huecos de más de 30 s no cuentan
  let moving = 0;
  for (let i = 1; i < pts.length; i++) { const d = (pts[i].t - pts[i - 1].t) / 1000; if (d > 0 && d <= 30) moving += d; }
  const time = s.timer || moving || (t1 - t0) / 1000;
  // Pulso
  const hrs = pts.map((p) => p.hr).filter((v) => v > 30 && v < 230);
  const hrAvg = s.hrAvg || (hrs.length ? hrs.reduce((a, b) => a + b, 0) / hrs.length : 0);
  const hrMax = Math.min(s.hrMax || (hrs.length ? Math.max(...hrs) : 0), 230);
  // Potencia, segundo a segundo (solo si la salida tiene potenciómetro)
  const hasP = pts.filter((p) => p.p > 0).length > pts.length * 0.2;
  let avgP = 0, np = 0, tss = 0;
  const best = {};
  if (hasP) {
    const n = Math.round((t1 - t0) / 1000) + 1;
    const w = new Float32Array(n);
    for (let i = 0; i < pts.length; i++) {
      const a = Math.round((pts[i].t - t0) / 1000);
      const b = i + 1 < pts.length ? Math.round((pts[i + 1].t - t0) / 1000) : a + 1;
      const v = pts[i].p || 0;
      for (let k = a; k < Math.min(b, a + 5, n); k++) w[k] = v; // huecos de más de 5 s = parado
    }
    const cum = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + w[i];
    for (const win of WINDOWS) {
      let m = 0;
      for (let i = win; i <= n; i++) m = Math.max(m, (cum[i] - cum[i - win]) / win);
      if (m > 0) best[win] = Math.round(m);
    }
    const act2 = Array.from(w).filter((v) => v > 0);
    avgP = act2.length ? act2.reduce((a, b) => a + b, 0) / act2.length : 0;
    let s4 = 0, c = 0;
    for (let i = 30; i <= n; i++) { s4 += ((cum[i] - cum[i - 30]) / 30) ** 4; c++; }
    np = c ? (s4 / c) ** 0.25 : avgP;
    if (ftp) tss = (time * np * (np / ftp)) / (ftp * 3600) * 100;
  }
  return {
    date: s.start || t0, route: act.name || 'Salida en exterior', kind: 'outdoor',
    km: dist / 1000, time, ascent, avgP, np, tss, hrAvg, hrMax, best,
    hasPower: hasP, hasHr: hrs.length > 0,
  };
}

// ---------- ZIP (exportaciones de Garmin y Strava) ----------
async function inflate(blob, format) {
  const ds = new DecompressionStream(format);
  return new Response(blob.stream().pipeThrough(ds)).arrayBuffer();
}

async function* zipEntries(file) {
  // Directorio central al final del archivo
  const tailLen = Math.min(file.size, 66000);
  const tail = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
  let e = -1;
  for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('ZIP dañado');
  const count = tail.getUint16(e + 10, true);
  const cdSize = tail.getUint32(e + 12, true);
  const cdOff = tail.getUint32(e + 16, true);
  if (cdOff === 0xffffffff) throw new Error('ZIP demasiado grande (más de 4 GB): descomprímelo y sube las carpetas de actividades');
  const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
  const dec = new TextDecoder();
  let o = 0;
  for (let i = 0; i < count && o < cd.byteLength; i++) {
    const method = cd.getUint16(o + 10, true);
    const csize = cd.getUint32(o + 20, true);
    const nl = cd.getUint16(o + 28, true), xl = cd.getUint16(o + 30, true), cl = cd.getUint16(o + 32, true);
    const lho = cd.getUint32(o + 42, true);
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + o + 46, nl));
    o += 46 + nl + xl + cl;
    if (!/\.(fit|gpx|tcx)(\.gz)?$/i.test(name)) continue;
    yield {
      name,
      read: async () => {
        const lh = new DataView(await file.slice(lho, lho + 30).arrayBuffer());
        const start = lho + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
        const raw = file.slice(start, start + csize);
        if (method === 0) return raw.arrayBuffer();
        if (method === 8) return inflate(raw, 'deflate-raw');
        throw new Error('compresión no admitida');
      },
    };
  }
}

async function parseBuffer(name, buf) {
  if (/\.gz$/i.test(name)) { buf = await inflate(new Blob([buf]), 'gzip'); name = name.replace(/\.gz$/i, ''); }
  if (/\.fit$/i.test(name)) return parseFit(buf);
  const text = new TextDecoder().decode(buf);
  if (/\.tcx$/i.test(name)) return parseTcxActivity(text);
  return parseGpxActivity(text);
}

// Lee los archivos elegidos y devuelve { sessions, skipped, failed }.
// onProgress(hechos, total) para la barra de progreso.
export async function readActivityFiles(files, { ftp, onProgress } = {}) {
  const jobs = [];
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      for await (const en of zipEntries(f)) jobs.push({ name: en.name, read: en.read });
    } else {
      jobs.push({ name: f.name, read: () => f.arrayBuffer() });
    }
  }
  const out = { sessions: [], skipped: 0, failed: 0, total: jobs.length };
  for (let i = 0; i < jobs.length; i++) {
    try {
      const act = await parseBuffer(jobs[i].name, await jobs[i].read());
      if (act.cycling === false) { out.skipped++; continue; }
      if (!act.name) act.name = 'Salida en bici';
      const s = summarize(act, ftp);
      if (s && s.km >= 0.5) { s.source = jobs[i].name.split('/').pop(); out.sessions.push(s); } else out.skipped++;
    } catch (e) {
      console.warn('No se pudo leer', jobs[i].name, e);
      out.failed++;
    }
    onProgress?.(i + 1, jobs.length);
    if (i % 10 === 9) await new Promise((r) => setTimeout(r)); // que la pantalla no se congele
  }
  return out;
}

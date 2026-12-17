// Datos guardados en el navegador: rutas propias (IndexedDB), historial y récords (localStorage).
// Todo queda en este dispositivo y sobrevive a las actualizaciones de la app.

const DB_NAME = 'rodillo3d';
let dbp = null;
function db() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, 2);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('routes')) d.createObjectStore('routes', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('fits')) d.createObjectStore('fits', { keyPath: 'date' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}
async function tx(mode, fn, store = 'routes') {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => res(out?.result ?? out);
    t.onerror = () => rej(t.error);
  });
}

export const myRoutes = {
  async list() {
    const all = await tx('readonly', (s) => s.getAll());
    return (all || []).map(({ text, ...meta }) => meta).sort((a, b) => b.added - a.added);
  },
  async get(id) { return tx('readonly', (s) => s.get(id)); },
  async save(r) {
    const rec = { id: r.id || `r${Date.now().toString(36)}`, added: Date.now(), ...r };
    await tx('readwrite', (s) => s.put(rec));
    window.tenaxAccount?.dirty();
    return rec;
  },
  async remove(id) { await tx('readwrite', (s) => s.delete(id)); window.tenaxAccount?.dirty(); },
};

// Archivos FIT de las últimas sesiones, para descargarlos o subirlos a Strava / Garmin cuando se quiera
const FIT_KEEP = 60;
export const sessionFiles = {
  async save(date, name, bytes) {
    await tx('readwrite', (s) => s.put({ date, name, bytes }), 'fits');
    const keys = await tx('readonly', (s) => s.getAllKeys(), 'fits');
    const old = (keys || []).sort((a, b) => b - a).slice(FIT_KEEP);
    if (old.length) await tx('readwrite', (s) => { for (const k of old) s.delete(k); }, 'fits');
    window.tenaxAccount?.dirty();
  },
  async get(date) { return tx('readonly', (s) => s.get(date), 'fits'); },
  async dates() { return new Set((await tx('readonly', (s) => s.getAllKeys(), 'fits')) || []); },
};

// ---------- historial y récords ----------
const H_KEY = 'rodillo3d.history';
const R_KEY = 'rodillo3d.records';
export const WINDOWS = [5, 60, 300, 1200, 3600];

export function history() { try { return JSON.parse(localStorage.getItem(H_KEY) || '[]'); } catch { return []; } }
export function records() {
  try { return { best: {}, hrMax: 0, ...JSON.parse(localStorage.getItem(R_KEY) || '{}') }; } catch { return { best: {}, hrMax: 0 }; }
}

// Guarda el resumen de una sesión y devuelve los récords nuevos que ha batido
export function saveSession(s) {
  const h = history();
  h.unshift(s);
  localStorage.setItem(H_KEY, JSON.stringify(h.slice(0, 3000)));
  const rec = records();
  const beaten = [];
  for (const w of WINDOWS) {
    const v = Math.round(s.best?.[w] || 0);
    if (v > (rec.best[w] || 0)) { rec.best[w] = v; beaten.push(w); }
  }
  if (s.hrMax > (rec.hrMax || 0)) rec.hrMax = s.hrMax;
  localStorage.setItem(R_KEY, JSON.stringify(rec));
  return beaten;
}

// Añade salidas importadas (FIT/GPX/TCX). Se ignoran las que ya estaban (misma hora de salida).
// Devuelve cuántas se añadieron.
export function importSessions(list) {
  const h = history();
  const seen = new Set(h.map((x) => Math.round(x.date / 120000)));
  let added = 0;
  for (const s of list) {
    const k = Math.round(s.date / 120000);
    if (seen.has(k)) continue;
    seen.add(k);
    h.push(s);
    added++;
  }
  h.sort((a, b) => b.date - a.date);
  localStorage.setItem(H_KEY, JSON.stringify(h.slice(0, 3000)));
  const rec = records();
  for (const s of list) {
    for (const w of WINDOWS) { const v = Math.round(s.best?.[w] || 0); if (v > (rec.best[w] || 0)) rec.best[w] = v; }
    if (s.hrMax > (rec.hrMax || 0)) rec.hrMax = s.hrMax;
  }
  localStorage.setItem(R_KEY, JSON.stringify(rec));
  return added;
}

// FTP estimado: 95 % de la mejor potencia de 20 min, o la de 60 min si es mayor
// FTP con tus salidas recientes (90 días): sigue tu forma actual, sube y baja.
// est = mayor de (95 % del mejor 20 min) o (mejor 60 min) entre las salidas con potencia de ese periodo.
export function ftpInsight(days = 90) {
  const from = Date.now() - days * 864e5;
  const recent = history().filter((x) => x.date >= from && (x.avgP > 0 || x.hasPower));
  let b20 = 0, b60 = 0, d20 = 0;
  for (const x of recent) {
    if ((x.best?.[1200] || 0) > b20) { b20 = x.best[1200]; d20 = x.date; }
    b60 = Math.max(b60, x.best?.[3600] || 0);
  }
  const est = Math.round(Math.max(0.95 * b20, b60));
  const level = !recent.length ? 0 : !b20 ? 1 : recent.length < 6 ? 2 : 3; // sin datos · baja · media · alta
  return { est, n: recent.length, b20: Math.round(b20), b60: Math.round(b60), d20, level, days };
}

export function estimateFtp(best = records().best) {
  return Math.round(Math.max(0.95 * (best[1200] || 0), best[3600] || 0));
}

// Copia de seguridad: ajustes, historial, récords y rutas propias
export async function exportAll() {
  const routes = await tx('readonly', (s) => s.getAll());
  return {
    app: 'rodillo3d', version: 1, date: new Date().toISOString(),
    settings: JSON.parse(localStorage.getItem('rodillo3d.settings') || '{}'),
    history: history(), records: records(), routes,
  };
}
export async function importAll(data) {
  if (data?.app !== 'rodillo3d') throw new Error('El archivo no es una copia de TENAX Indoor');
  if (data.settings) localStorage.setItem('rodillo3d.settings', JSON.stringify(data.settings));
  if (data.history) localStorage.setItem(H_KEY, JSON.stringify(data.history));
  if (data.records) localStorage.setItem(R_KEY, JSON.stringify(data.records));
  for (const r of data.routes || []) await tx('readwrite', (s) => s.put(r));
  window.tenaxAccount?.dirty();
}

// Pide al navegador que no borre estos datos aunque falte espacio
export function persist() { try { navigator.storage?.persist?.(); } catch { /* nada */ } }

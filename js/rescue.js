// Respaldo de la salida en curso. Si el navegador se cuelga, se cierra la pestaña, se acaba la batería o iOS
// mata la página, al volver a abrir la app se ofrece seguir donde se quedó, guardar lo hecho o exportarlo.
//  · Resumen y estado (pequeños) en localStorage: se escribe de forma síncrona, así que sobrevive a «pagehide».
//  · Muestras de cada segundo en IndexedDB, por bloques de 300 s: cada guardado solo escribe el último bloque.
//  · La ruta (GPX) se guarda una vez al empezar, para poder rehacerla aunque no haya internet.
const META = 'tenax.rescue';
const DB = 'tenax-rescue';
const CHUNK = 300;

let dbp = null;
function db() {
  return (dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('sec'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
async function run(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => res(out?.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

let cur = null; // id de la salida que se está respaldando
let written = 0; // muestras ya escritas en bloques completos

export const rescue = {
  // Lo que hay guardado de una salida sin terminar (o null)
  peek() {
    try { return JSON.parse(localStorage.getItem(META) || 'null'); } catch { return null; }
  },

  // Empieza el respaldo de una salida nueva: borra el anterior y guarda la ruta
  async begin(id, routeInfo) {
    cur = id; written = 0;
    try { localStorage.removeItem(META); } catch { /* nada */ }
    try {
      await run('sec', 'readwrite', (s) => s.clear());
      await run('kv', 'readwrite', (s) => s.put({ id, ...routeInfo }, 'route'));
    } catch (e) { console.warn('Respaldo: IndexedDB no disponible', e); }
  },

  // Sigue respaldando una salida recuperada (mismo id, sin borrar nada)
  resume(id, secLen) { cur = id; written = Math.floor(secLen / CHUNK) * CHUNK; },

  // Guarda el estado. sec = muestras de 1 s. sync = true en pagehide (solo lo síncrono es seguro allí)
  save(state, sec, sync = false) {
    if (!cur) return;
    const meta = { ...state, id: cur, savedAt: Date.now(), secLen: sec.length };
    try { localStorage.setItem(META, JSON.stringify(meta)); } catch (e) { console.warn('Respaldo: localStorage lleno', e); }
    const from = Math.floor(written / CHUNK);
    const to = Math.floor(Math.max(0, sec.length - 1) / CHUNK);
    const chunks = [];
    for (let i = from; i <= to && i * CHUNK < sec.length; i++) chunks.push([i, sec.slice(i * CHUNK, (i + 1) * CHUNK)]);
    const full = Math.floor(sec.length / CHUNK) * CHUNK;
    const p = run('sec', 'readwrite', (s) => { for (const [i, c] of chunks) s.put({ id: cur, c }, i); s.put({ id: cur, meta }, 'state'); })
      .then(() => { written = Math.max(written, full); })
      .catch((e) => console.warn('Respaldo: no se pudo escribir', e));
    return sync ? undefined : p;
  },

  // El estado más reciente: el de localStorage o el de IndexedDB (si el navegador se cae de golpe, localStorage
  // puede no haber llegado al disco; IndexedDB confirma cada escritura)
  async latest() {
    const a = this.peek();
    let b = null;
    try { b = (await run('sec', 'readonly', (s) => s.get('state')))?.meta || null; } catch { /* nada */ }
    return !a ? b : !b ? a : (b.savedAt > a.savedAt ? b : a);
  },

  // Todo lo guardado: { meta, route, sec } o null si no hay nada completo
  async load() {
    const meta = await this.latest();
    if (!meta) return null;
    let route = null, sec = [];
    try {
      route = await run('kv', 'readonly', (s) => s.get('route'));
      const rows = await run('sec', 'readonly', (s) => s.getAll());
      const keys = await run('sec', 'readonly', (s) => s.getAllKeys());
      const parts = keys.map((k, i) => [k, rows[i]]).filter(([k, r]) => typeof k === 'number' && r?.id === meta.id).sort((a, b) => a[0] - b[0]);
      for (const [, r] of parts) sec.push(...r.c);
    } catch (e) { console.warn('Respaldo: lectura', e); }
    if (route && route.id !== meta.id) route = null;
    sec = sec.slice(0, meta.secLen);
    return { meta, route, sec };
  },

  async clear() {
    cur = null; written = 0;
    try { localStorage.removeItem(META); } catch { /* nada */ }
    try { await run('sec', 'readwrite', (s) => s.clear()); await run('kv', 'readwrite', (s) => s.delete('route')); } catch { /* nada */ }
  },

  get active() { return !!cur; },
  stop() { cur = null; },
};

// GPX mínimo con altitud a partir de la ruta ya procesada (para rehacerla sin internet)
export function routeGpx(route) {
  const pts = [];
  for (let i = 0; i < route.n; i++) pts.push(`<trkpt lat="${route.lat[i].toFixed(6)}" lon="${route.lon[i].toFixed(6)}"><ele>${route.ele[i].toFixed(1)}</ele></trkpt>`);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="TENAX Indoor"><trk><name>${esc(route.name)}</name>${route.type ? `<type>${esc(route.type)}</type>` : ''}<trkseg>${pts.join('')}</trkseg></trk></gpx>`;
}

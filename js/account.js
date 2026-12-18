// Cuenta TENAX: tus entrenos, rutas, datos personales, ajustes, tienda y logros en todos tus aparatos (PC, iPad, móvil).
// - Se entra con Google o con usuario y contraseña (o con un código pedido desde otro aparato con la sesión abierta).
// - La app sigue guardándolo todo en el navegador y funciona sin conexión; cuando hay conexión, sube y baja los cambios
//   al «cajón» privado del usuario en el puente de TENAX (Cloudflare, ver worker/cuentas.js).
// - Al crear la cuenta se sube lo que ya había en este navegador. Nunca se suben los tokens de Strava ni la clave de dueño.
// - Si dos aparatos cambian lo mismo sin conexión, gana el cambio más reciente; entrenos, rutas y FIT se suman.
import { TENAX_BRIDGE } from './connect.js';

const ACC_KEY = 'tenax.account';   // { token, uid, user, email, name, pic, hasPw }
const SYNC_KEY = 'tenax.sync';     // { uid, since, h: {clave: huella}, t: {clave: hora del cambio}, last }
const SKIP_KEY = 'tenax.account.skip';
const DB_NAME = 'rodillo3d';
// Claves del navegador que viajan con la cuenta (gana el cambio más reciente)
const LS_SYNC = ['settings', 'ext', 'ftpSrc', 'shop', 'achv', 'wkdone', 'wkfav', 'workouts', 'live', 'liveRace', 'goals'];
const LOCAL_ONLY_SETTINGS = ['workerKey', 'workerUrl']; // clave de dueño y puente propio: solo en este aparato
const H_KEY = 'rodillo3d.history', R_KEY = 'rodillo3d.records';

const $ = (id) => document.getElementById(id);
const base = () => {
  try { const s = JSON.parse(localStorage.getItem('rodillo3d.settings') || '{}'); return (s.workerUrl || TENAX_BRIDGE || '').trim().replace(/\/+$/, ''); } catch { return TENAX_BRIDGE; }
};
const readJ = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const rawSet = Storage.prototype.setItem, rawRemove = Storage.prototype.removeItem;
const writeJ = (k, v) => rawSet.call(localStorage, k, JSON.stringify(v));

export const account = {
  get info() { return readJ(ACC_KEY, null); },
  get signedIn() { return !!this.info?.token; },
};
let sync = readJ(SYNC_KEY, { h: {}, t: {}, since: 0 });
const saveSync = () => writeJ(SYNC_KEY, sync);

// Huella corta de un texto (FNV-1a) para saber qué ha cambiado desde la última vez
function fnv(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + ':' + s.length;
}

// ---------- llamadas al puente ----------
async function api(path, body, { auth = true, method } = {}) {
  const acc = account.info;
  const r = await fetch(base() + path, {
    method: method || (body === undefined ? 'GET' : 'POST'),
    headers: { 'Content-Type': 'application/json', ...(auth && acc?.token ? { Authorization: 'Bearer ' + acc.token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let j = {};
  try { j = await r.json(); } catch { /* vacío */ }
  if (r.status === 401 && auth && acc?.token) { signOutLocal(false); render(); toast('Tu sesión se ha cerrado. Vuelve a entrar para seguir sincronizando.'); }
  if (!r.ok) throw Object.assign(new Error(j.error || `Error ${r.status}`), { status: r.status });
  return j;
}

// ---------- IndexedDB (las mismas tiendas que js/store.js) ----------
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 2);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('routes')) d.createObjectStore('routes', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('fits')) d.createObjectStore('fits', { keyPath: 'date' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function idb(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
  });
}
const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// ---------- foto de los datos locales: { clave del servidor: { hash, get() → texto } } ----------
async function snapshot() {
  const out = new Map();
  for (const n of LS_SYNC) {
    let v = localStorage.getItem('rodillo3d.' + n);
    if (v == null) continue;
    if (n === 'settings') { const o = readJ('rodillo3d.settings', {}); for (const k of LOCAL_ONLY_SETTINGS) delete o[k]; v = JSON.stringify(o); }
    out.set('ls.' + n, { hash: fnv(v), get: () => v });
  }
  const rec = localStorage.getItem(R_KEY);
  if (rec) out.set('ls.records', { hash: fnv(rec), get: () => rec });
  for (const s of readJ(H_KEY, [])) {
    if (!s?.date) continue;
    const v = JSON.stringify(s);
    out.set('h.' + Math.round(s.date), { hash: fnv(v), get: () => v });
  }
  try {
    for (const r of (await idb('routes', 'readonly', (s) => s.getAll())) || []) {
      const v = JSON.stringify(r);
      out.set('r.' + String(r.id).replace(/[^\w.:-]/g, '_'), { hash: fnv(v), get: () => v });
    }
    for (const f of (await idb('fits', 'readonly', (s) => s.getAll())) || []) {
      const len = f.bytes?.byteLength || f.bytes?.length || 0;
      out.set('f.' + f.date, { hash: 'fit:' + len + ':' + (f.name || ''), get: () => JSON.stringify({ date: f.date, name: f.name, b64: toB64(new Uint8Array(f.bytes)) }) });
    }
  } catch { /* sin IndexedDB (modo privado) */ }
  return out;
}

// Escribe en este aparato un dato que viene de la cuenta
async function applyItem(k, v) {
  if (k.startsWith('ls.')) {
    const n = k.slice(3), key = n === 'records' ? R_KEY : 'rodillo3d.' + n;
    if (v == null) { rawRemove.call(localStorage, key); return; }
    if (n === 'settings') { // se respetan los ajustes que solo valen en este aparato
      const mine = readJ(key, {}), o = JSON.parse(v);
      for (const f of LOCAL_ONLY_SETTINGS) if (mine[f] != null) o[f] = mine[f];
      rawSet.call(localStorage, key, JSON.stringify(o));
    } else rawSet.call(localStorage, key, v);
  } else if (k.startsWith('h.')) {
    const d = +k.slice(2), h = readJ(H_KEY, []);
    const i = h.findIndex((x) => Math.round(x.date) === d);
    if (v == null) { if (i >= 0) h.splice(i, 1); } else if (i >= 0) h[i] = JSON.parse(v); else h.push(JSON.parse(v));
    h.sort((a, b) => b.date - a.date);
    rawSet.call(localStorage, H_KEY, JSON.stringify(h.slice(0, 3000)));
  } else if (k.startsWith('r.')) {
    if (v == null) { const id = k.slice(2); await idb('routes', 'readwrite', (s) => s.delete(id)); } else await idb('routes', 'readwrite', (s) => s.put(JSON.parse(v)));
  } else if (k.startsWith('f.')) {
    if (v == null) { const d = +k.slice(2); await idb('fits', 'readwrite', (s) => s.delete(d)); } else {
      const o = JSON.parse(v);
      await idb('fits', 'readwrite', (s) => s.put({ date: o.date, name: o.name, bytes: fromB64(o.b64).buffer }));
    }
  }
}
// Récords: siempre el mejor de los dos
function mergeRecords(a, b) {
  const A = JSON.parse(a || '{}'), B = JSON.parse(b || '{}');
  const best = { ...(A.best || {}) };
  for (const [w, v] of Object.entries(B.best || {})) best[w] = Math.max(best[w] || 0, v || 0);
  return JSON.stringify({ ...A, ...B, best, hrMax: Math.max(A.hrMax || 0, B.hrMax || 0) });
}

// ---------- sincronizar: bajar lo nuevo, juntarlo con lo de aquí y subir lo cambiado ----------
let busy = null, changedInMemory = false;
export function syncNow(opts) { if (!busy) busy = doSync(opts).finally(() => { busy = null; }); return busy; }
async function doSync({ quiet = false } = {}) {
  if (!account.signedIn || !navigator.onLine) return { ok: false };
  setState('sync');
  try {
    let local = await snapshot();
    let applied = 0;
    // 1) Bajar
    for (let page = 0; page < 50; page++) {
      const r = await api('/acct/pull', { since: sync.since || 0 });
      for (const it of r.items) {
        const mine = local.get(it.k), prev = sync.h[it.k];
        const localChanged = mine ? mine.hash !== prev : prev !== undefined; // cambiado (o borrado) aquí sin subir
        let v = it.v;
        if (it.big && !it.del) v = (await api('/acct/item?k=' + encodeURIComponent(it.k))).v;
        if (it.del) v = null;
        if (it.k === 'ls.records' && mine && v != null) { // se juntan
          const m = mergeRecords(mine.get(), v);
          await applyItem(it.k, m); sync.h[it.k] = fnv(v); if (m !== v) sync.t[it.k] = Date.now();
          if (m !== mine.get()) applied++;
          continue;
        }
        if (localChanged && (sync.t[it.k] || 0) > it.t) continue; // lo de aquí es más nuevo: se subirá
        // Un borrado que viene de la cuenta nunca se lleva algo hecho aquí y aún sin subir de lo que no se sabe la hora
        // (p. ej. una carrera preparada antes de entrar en la cuenta): se conserva lo de aquí y se sube.
        if (it.del && mine && localChanged && !sync.t[it.k]) { sync.t[it.k] = Date.now(); continue; }
        if (v == null ? !mine : mine && fnv(v) === mine.hash) { sync.h[it.k] = v == null ? undefined : mine.hash; delete sync.t[it.k]; continue; }
        await applyItem(it.k, v);
        applied++;
        if (v == null) delete sync.h[it.k]; else sync.h[it.k] = it.k.startsWith('f.') ? null : fnv(v);
        delete sync.t[it.k];
      }
      sync.since = r.upto;
      saveSync();
      if (!r.more) break;
    }
    if (applied) { local = await snapshot(); changedInMemory = true; }
    // Las FIT bajadas: su huella se calcula sobre lo guardado
    for (const [k, x] of local) if (k.startsWith('f.') && sync.h[k] === null) sync.h[k] = x.hash;
    // 2) Subir lo que ha cambiado aquí (y los borrados)
    const up = [];
    for (const [k, x] of local) if (x.hash !== sync.h[k]) up.push({ k, hash: x.hash, get: x.get, t: sync.t[k] || Date.now() });
    for (const k of Object.keys(sync.h)) if (!local.has(k) && sync.h[k] !== undefined) up.push({ k, del: 1, t: sync.t[k] || sync.last || Date.now() }); // borrado sin hora conocida: no se le da la de ahora, para que no pise algo más nuevo de otro aparato
    let refused = 0;
    for (let i = 0; i < up.length;) { // tandas de ~4 MB
      const batch = []; let size = 0;
      while (i < up.length && (batch.length === 0 || size < 4e6) && batch.length < 500) {
        const u = up[i++]; const v = u.del ? null : u.get(); size += v ? v.length : 0;
        batch.push({ k: u.k, v, t: u.t, del: u.del || 0, hash: u.hash });
      }
      const r = await api('/acct/push', { items: batch.map(({ hash, ...b }) => b) });
      refused += r.refused || 0;
      const done = new Set((r.res || []).filter((x) => x.m).map((x) => x.k));
      for (const b of batch) if (done.has(b.k)) { if (b.del) delete sync.h[b.k]; else sync.h[b.k] = b.hash; delete sync.t[b.k]; }
      saveSync();
    }
    sync.last = Date.now(); sync.uid = account.info?.uid; saveSync();
    setState(refused ? 'full' : 'ok');
    if (changedInMemory && !quiet) offerReload();
    return { ok: true, applied, sent: up.length, refused };
  } catch (e) {
    setState('err', e.message);
    return { ok: false, error: e.message };
  }
}

// Los cambios bajados de otro aparato se ven al recargar (la app lee sus datos al abrir)
function riding() { const h = $('hud'); return h && !h.hidden; }
function offerReload() {
  if (riding()) return; // se aplican al terminar (siguiente apertura)
  toast('Datos actualizados desde tu cuenta.', 'Ver', () => location.reload());
}

// Avisa cuando cambian datos que viajan con la cuenta (cualquier parte de la app escribe con localStorage)
let timer = null;
function dirty(k) {
  if (k) { sync.t[k] = Date.now(); saveSync(); } // la hora del cambio se apunta ya (también sin cuenta, y aunque se recargue antes de sincronizar)
  if (!account.signedIn) return;
  clearTimeout(timer);
  timer = setTimeout(() => { saveSync(); syncNow({ quiet: true }); }, riding() ? 60000 : 5000);
}
const watched = new Map([[H_KEY, null], [R_KEY, 'ls.records'], ...LS_SYNC.map((n) => ['rodillo3d.' + n, 'ls.' + n])]);
Storage.prototype.setItem = function (k, v) {
  rawSet.call(this, k, v);
  if (this === localStorage && watched.has(k)) dirty(watched.get(k));
};
Storage.prototype.removeItem = function (k) {
  rawRemove.call(this, k);
  if (this === localStorage && watched.has(k)) dirty(watched.get(k));
};
window.tenaxAccount = { dirty: () => dirty(null), syncNow, account };

// ---------- entrar / salir ----------
const deviceName = () => {
  const ua = navigator.userAgent;
  return /iPad|Macintosh.*Mobile/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad'
    : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Móvil Android' : 'Tablet Android') : /Windows/.test(ua) ? 'PC Windows' : /Mac/.test(ua) ? 'Mac' : 'Navegador';
};
async function pwKey(user, pass) { // la contraseña nunca sale del navegador tal cual
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('tenax-indoor:' + user.trim().toLowerCase()), iterations: 300000 }, k, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function onSignedIn(r) {
  const prevUid = sync.uid;
  writeJ(ACC_KEY, { token: r.token, uid: r.uid, user: r.user || '', email: r.email || '', name: r.name || '', pic: r.pic || '', hasPw: !!r.hasPw });
  if (prevUid && prevUid !== r.uid) await wipeLocal(); // este aparato tenía datos de otra cuenta: no se mezclan
  if (prevUid !== r.uid) { sync = { h: {}, t: {}, since: 0, uid: r.uid }; saveSync(); } // al entrar en un aparato manda lo que ya hay en la cuenta (tu canal del directo, tus ajustes): lo creado aquí antes de entrar no lo pisa. Lo que la cuenta no tiene se sube, y un borrado antiguo no se lleva lo de aquí (ver doSync)
  if (r.name && !readJ('rodillo3d.settings', {}).name) { // el nombre de Google como nombre en la app, si no había
    const s = readJ('rodillo3d.settings', {}); s.name = r.name.split(' ')[0]; rawSet.call(localStorage, 'rodillo3d.settings', JSON.stringify(s));
  }
  closeModal();
  render();
  showBusy('Sincronizando tus datos…');
  const res = await syncNow({ quiet: true });
  hideBusy();
  if (res.applied || prevUid !== r.uid) location.reload(); // la app vuelve a leer los datos ya juntados
}
async function wipeLocal() {
  for (const n of LS_SYNC) rawRemove.call(localStorage, 'rodillo3d.' + n);
  rawRemove.call(localStorage, H_KEY); rawRemove.call(localStorage, R_KEY);
  try { await idb('routes', 'readwrite', (s) => s.clear()); await idb('fits', 'readwrite', (s) => s.clear()); } catch { /* nada */ }
}
function signOutLocal(wipe) {
  rawRemove.call(localStorage, ACC_KEY);
  if (wipe) { rawRemove.call(localStorage, SYNC_KEY); sync = { h: {}, t: {}, since: 0 }; }
}

// ---------- interfaz ----------
let googleId = localStorage.getItem('tenax.googleId') || '';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function toast(msg, btn, fn) {
  let t = $('acc-toast');
  if (!t) { t = document.createElement('div'); t.id = 'acc-toast'; t.className = 'acc-toast'; document.body.appendChild(t); }
  t.innerHTML = `<span>${esc(msg)}</span>${btn ? `<button type="button">${esc(btn)}</button>` : ''}<button type="button" class="x" aria-label="Cerrar">×</button>`;
  t.hidden = false;
  if (btn) t.querySelector('button').onclick = () => { t.hidden = true; fn(); };
  t.querySelector('.x').onclick = () => { t.hidden = true; };
  clearTimeout(t._h); t._h = setTimeout(() => { t.hidden = true; }, btn ? 15000 : 6000);
}
function showBusy(msg) { const b = $('acc-busy'); if (b) { b.querySelector('b').textContent = msg; b.hidden = false; } }
function hideBusy() { const b = $('acc-busy'); if (b) b.hidden = true; }

let state = 'idle', stateMsg = '';
function setState(s, msg = '') { state = s; stateMsg = msg; renderStatus(); }
function fmtAgo(t) {
  if (!t) return 'nunca';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'ahora mismo' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : new Date(t).toLocaleDateString('es-ES');
}
function renderStatus() {
  const el = $('acc-sync'); if (!el) return;
  el.className = 'acc-sync ' + state;
  el.textContent = state === 'sync' ? 'Sincronizando…'
    : state === 'err' ? (navigator.onLine ? 'No se pudo sincronizar: ' + stateMsg : 'Sin conexión: se sincroniza al volver')
    : state === 'full' ? 'Tu espacio en la nube está lleno: algunos datos no se han subido'
    : 'Sincronizado ' + fmtAgo(sync.last);
  const chip = $('acc-chip');
  if (chip) chip.classList.toggle('warn', state === 'err' || state === 'full');
}

function render() {
  const acc = account.info;
  // Botón de la cabecera
  const chip = $('acc-chip');
  if (chip) {
    const nm = acc ? (acc.name || acc.user || acc.email || 'Tu cuenta') : '';
    chip.innerHTML = acc ? (acc.pic ? `<img src="${esc(acc.pic)}" alt="" referrerpolicy="no-referrer">` : `<i>${esc(nm[0]?.toUpperCase() || 'T')}</i>`) + `<span>${esc(nm.split(' ')[0])}</span>`
      : '<i>+</i><span>Entrar</span>';
    chip.title = acc ? 'Tu cuenta TENAX' : 'Entra o crea tu cuenta para tener tus datos en todos tus aparatos';
  }
  // Tarjeta de Configuración
  const box = $('acc-card-body'); if (!box) return;
  if (!acc) {
    box.innerHTML = `<p class="mut small">Ahora tus datos solo están en este navegador. Con una cuenta gratuita tendrás tus entrenos, rutas, datos personales, tienda y logros en el PC, el iPad y el móvil.</p>
      <button type="button" id="acc-open">Entrar o crear cuenta</button>`;
    $('acc-open').onclick = () => openModal();
    return;
  }
  box.innerHTML = `<div class="acc-who">${acc.pic ? `<img src="${esc(acc.pic)}" alt="" referrerpolicy="no-referrer">` : `<i>${esc((acc.name || acc.user || 'T')[0].toUpperCase())}</i>`}
      <div><b>${esc(acc.name || acc.user)}</b><small>${esc(acc.email || (acc.user ? 'Usuario: ' + acc.user : ''))}</small></div></div>
    <p id="acc-sync" class="acc-sync"></p>
    <p id="acc-space" class="mut small"></p>
    <div class="rbtns">
      <button type="button" id="acc-now">Sincronizar ahora</button>
      <button type="button" id="acc-pair" class="ghost">Entrar en otro aparato con un código</button>
      ${acc.user ? '<button type="button" id="acc-pw" class="ghost">Cambiar contraseña</button>' : ''}
    </div>
    <div id="acc-extra"></div>
    <div class="rbtns acc-out">
      <button type="button" id="acc-logout" class="ghost">Cerrar sesión en este aparato</button>
      <button type="button" id="acc-del" class="ghost danger">Borrar mi cuenta</button>
    </div>
    <p class="mut small">Tus datos viajan cifrados y se guardan en el servidor de TENAX (en Cloudflare) y solo tú puedes verlos. Los tokens de Strava no salen de cada aparato. <a href="privacidad.html" target="_blank" rel="noopener">Privacidad</a></p>`;
  renderStatus();
  api('/acct/me').then((me) => {
    const s = $('acc-space'); if (s) s.textContent = `${me.items} datos guardados · ${(me.bytes / 1048576).toFixed(1)} MB de ${Math.round(me.quota / 1048576)} MB · ${me.devices} ${me.devices === 1 ? 'aparato' : 'aparatos'} con la sesión abierta`;
  }).catch(() => {});
  $('acc-now').onclick = async () => { const r = await syncNow({ quiet: true }); if (r.ok && r.applied) offerReload(); };
  $('acc-pair').onclick = async () => {
    const x = $('acc-extra');
    try {
      const r = await api('/acct/pair', {});
      x.innerHTML = `<div class="acc-code"><small>En el otro aparato abre TENAX, pulsa <b>Entrar</b> › <b>Tengo un código</b> y escribe:</small><b class="acc-code-val">${r.code.slice(0, 4)} ${r.code.slice(4)}</b><small>Vale 10 minutos y una sola vez.</small></div>`;
    } catch (e) { x.innerHTML = `<p class="acc-err">${esc(e.message)}</p>`; }
  };
  if ($('acc-pw')) $('acc-pw').onclick = () => {
    const x = $('acc-extra');
    x.innerHTML = `<form class="acc-form" id="acc-pwf"><label class="fld">Contraseña nueva<input type="password" id="acc-np" minlength="6" autocomplete="new-password" required></label>
      <label class="fld">Repítela<input type="password" id="acc-np2" autocomplete="new-password" required></label><button>Cambiar</button><p class="acc-err" id="acc-pwe"></p></form>`;
    $('acc-pwf').onsubmit = async (ev) => {
      ev.preventDefault();
      const p = $('acc-np').value;
      if (p.length < 6) return ($('acc-pwe').textContent = 'Mínimo 6 caracteres');
      if (p !== $('acc-np2').value) return ($('acc-pwe').textContent = 'Las dos contraseñas no coinciden');
      try { const r = await api('/acct/password', { key: await pwKey(acc.user, p) }); showRecovery(r.recovery, x); } catch (e) { $('acc-pwe').textContent = e.message; }
    };
  };
  $('acc-logout').onclick = () => {
    const x = $('acc-extra');
    x.innerHTML = `<div class="acc-confirm"><p>¿Cerrar la sesión en este aparato? Tus datos siguen en tu cuenta.</p>
      <label class="chk"><input type="checkbox" id="acc-wipe" checked> Borrar también los datos de este aparato (recomendado si no es tuyo)</label>
      <div class="rbtns"><button type="button" id="acc-lo-ok">Cerrar sesión</button><button type="button" class="ghost" id="acc-lo-no">Cancelar</button></div></div>`;
    $('acc-lo-no').onclick = () => { x.innerHTML = ''; };
    $('acc-lo-ok').onclick = async () => {
      const wipe = $('acc-wipe').checked;
      await syncNow({ quiet: true }).catch(() => {});
      await api('/acct/logout', {}).catch(() => {});
      if (wipe) await wipeLocal();
      signOutLocal(wipe);
      location.reload();
    };
  };
  $('acc-del').onclick = () => {
    const x = $('acc-extra');
    x.innerHTML = `<div class="acc-confirm danger"><p><b>Se borrará tu cuenta y todo lo guardado en ella</b> (entrenos, rutas, datos personales, tienda, logros) en todos tus aparatos. No se puede deshacer. Lo que hay en este navegador se queda aquí.</p>
      <label class="fld">Escribe BORRAR para confirmar<input id="acc-del-in" autocomplete="off"></label>
      <div class="rbtns"><button type="button" class="danger" id="acc-del-ok">Borrar mi cuenta</button><button type="button" class="ghost" id="acc-del-no">Cancelar</button></div><p class="acc-err" id="acc-del-e"></p></div>`;
    $('acc-del-no').onclick = () => { x.innerHTML = ''; };
    $('acc-del-ok').onclick = async () => {
      if ($('acc-del-in').value.trim().toUpperCase() !== 'BORRAR') return ($('acc-del-e').textContent = 'Escribe BORRAR para confirmar');
      try { await api('/acct/delete', {}); signOutLocal(true); location.reload(); } catch (e) { $('acc-del-e').textContent = e.message; }
    };
  };
}

function showRecovery(code, where) {
  const host = where || $('acc-body');
  host.innerHTML = `<div class="acc-rec"><h3>Guarda tu código de recuperación</h3>
    <p class="small">Si olvidas la contraseña, es la única forma de volver a entrar (TENAX no tiene tu correo). Guárdalo en un sitio seguro.</p>
    <b class="acc-rec-code">${esc(code)}</b>
    <div class="rbtns"><button type="button" id="acc-rec-copy" class="ghost">Copiar</button><button type="button" id="acc-rec-dl" class="ghost">Descargar</button></div>
    <label class="chk"><input type="checkbox" id="acc-rec-ok"> Lo he guardado</label>
    <button type="button" id="acc-rec-go" disabled>Continuar</button></div>`;
  $('acc-rec-copy').onclick = () => navigator.clipboard?.writeText(code).then(() => { $('acc-rec-copy').textContent = 'Copiado'; });
  $('acc-rec-dl').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`TENAX Indoor · código de recuperación\nUsuario: ${account.info?.user || ''}\nCódigo: ${code}\n`], { type: 'text/plain' }));
    a.download = 'tenax-codigo-recuperacion.txt'; a.click();
  };
  $('acc-rec-ok').onchange = (e) => { $('acc-rec-go').disabled = !e.target.checked; };
  return new Promise((res) => { $('acc-rec-go').onclick = () => { if (where) where.innerHTML = ''; res(); }; });
}

// Ventana de entrar / crear cuenta
function modalHtml() {
  return `<div class="card acc-card" role="dialog" aria-modal="true" aria-labelledby="acc-title">
    <button type="button" class="acc-close" id="acc-x" aria-label="Cerrar">×</button>
    <div id="acc-body"></div></div>`;
}
function openModal(view = 'start') {
  let m = $('acc-modal');
  if (!m) { m = document.createElement('section'); m.id = 'acc-modal'; m.className = 'modal acc-modal'; m.innerHTML = modalHtml(); document.body.appendChild(m); }
  m.hidden = false;
  $('acc-x').onclick = () => { closeModal(); localStorage.setItem(SKIP_KEY, String(Date.now())); };
  show(view);
}
function closeModal() { const m = $('acc-modal'); if (m) m.hidden = true; }

function show(view) {
  const b = $('acc-body');
  const back = '<button type="button" class="acc-back" data-v="start">‹ Volver</button>';
  if (view === 'start') {
    b.innerHTML = `<div class="acc-head"><svg class="logo" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="12" fill="#4b5320"/><circle cx="14" cy="31" r="7" fill="none" stroke="#fff" stroke-width="2.6"/><circle cx="34" cy="31" r="7" fill="none" stroke="#fff" stroke-width="2.6"/><path d="M14 31l6-11h10l4 11M20 20l5 11h9M28 15h5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <h2 id="acc-title">Tu cuenta TENAX</h2><p>Tus entrenos, rutas y datos en el PC, el iPad y el móvil. Gratis.</p></div>
      <div id="acc-google" class="acc-google"></div>
      <p id="acc-gnote" class="mut small acc-center" hidden></p>
      <div class="acc-or"><span>o con usuario y contraseña</span></div>
      <div class="rbtns acc-two"><button type="button" data-v="login">Entrar</button><button type="button" class="ghost" data-v="register">Crear cuenta</button></div>
      <button type="button" class="acc-link" data-v="code">Tengo un código de otro aparato</button>
      <button type="button" class="acc-link mut" id="acc-skip">Seguir sin cuenta (los datos se quedan solo en este aparato)</button>
      <p class="mut small acc-center"><a href="privacidad.html" target="_blank" rel="noopener">Privacidad: qué se guarda y cómo borrarlo</a></p>`;
    $('acc-skip').onclick = () => { closeModal(); localStorage.setItem(SKIP_KEY, String(Date.now())); };
    mountGoogle();
  } else if (view === 'login' || view === 'register') {
    const reg = view === 'register';
    b.innerHTML = `${back}<h2 id="acc-title">${reg ? 'Crear cuenta' : 'Entrar'}</h2>
      <form class="acc-form" id="acc-f">
        <label class="fld">Usuario<input id="acc-u" autocomplete="username" autocapitalize="none" spellcheck="false" required minlength="3" maxlength="30" pattern="[A-Za-z0-9._\\-]{3,30}" placeholder="p. ej. sergio.ch"></label>
        <label class="fld">Contraseña<input id="acc-p" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" required minlength="6"></label>
        ${reg ? '<label class="fld">Repite la contraseña<input id="acc-p2" type="password" autocomplete="new-password" required></label><p class="mut small">De 3 a 30 letras sin acentos, números, punto o guiones. Sin correo: al crearla te daremos un código para recuperarla.</p>' : ''}
        <button id="acc-go">${reg ? 'Crear cuenta' : 'Entrar'}</button>
        <p class="acc-err" id="acc-e" role="alert"></p>
      </form>
      ${reg ? '' : '<button type="button" class="acc-link" data-v="recover">He olvidado la contraseña</button>'}`;
    $('acc-f').onsubmit = async (ev) => {
      ev.preventDefault();
      const u = $('acc-u').value.trim(), p = $('acc-p').value, e = $('acc-e');
      if (!/^[A-Za-z0-9._-]{3,30}$/.test(u)) return (e.textContent = 'El usuario debe tener de 3 a 30 letras sin acentos, números, punto o guiones');
      if (p.length < 6) return (e.textContent = 'La contraseña necesita al menos 6 caracteres');
      if (reg && p !== $('acc-p2').value) return (e.textContent = 'Las dos contraseñas no coinciden');
      e.textContent = ''; $('acc-go').disabled = true; $('acc-go').textContent = 'Un momento…';
      try {
        const r = await api('/acct/' + (reg ? 'register' : 'login'), { user: u, key: await pwKey(u, p), device: deviceName() }, { auth: false });
        if (r.recovery) { writeJ(ACC_KEY, { ...r }); await showRecovery(r.recovery); }
        await onSignedIn(r);
      } catch (err) { e.textContent = err.message; $('acc-go').disabled = false; $('acc-go').textContent = reg ? 'Crear cuenta' : 'Entrar'; }
    };
  } else if (view === 'recover') {
    b.innerHTML = `${back}<h2 id="acc-title">Recuperar la cuenta</h2>
      <p class="small">Necesitas el <b>código de recuperación</b> que guardaste al crear la cuenta. Si tienes la sesión abierta en otro aparato, también puedes cambiar la contraseña desde allí (Configuración › Tu cuenta).</p>
      <form class="acc-form" id="acc-f">
        <label class="fld">Usuario<input id="acc-u" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
        <label class="fld">Código de recuperación<input id="acc-c" autocapitalize="characters" spellcheck="false" required placeholder="XXXX-XXXX-XXXX-XXXX"></label>
        <label class="fld">Contraseña nueva<input id="acc-p" type="password" autocomplete="new-password" required minlength="6"></label>
        <button id="acc-go">Cambiar y entrar</button><p class="acc-err" id="acc-e" role="alert"></p>
      </form>`;
    $('acc-f').onsubmit = async (ev) => {
      ev.preventDefault();
      const u = $('acc-u').value.trim(), p = $('acc-p').value, e = $('acc-e');
      if (p.length < 6) return (e.textContent = 'La contraseña necesita al menos 6 caracteres');
      try {
        const r = await api('/acct/recover', { user: u, code: $('acc-c').value, key: await pwKey(u, p), device: deviceName() }, { auth: false });
        writeJ(ACC_KEY, { ...r }); await showRecovery(r.recovery); await onSignedIn(r);
      } catch (err) { e.textContent = err.message; }
    };
  } else if (view === 'code') {
    b.innerHTML = `${back}<h2 id="acc-title">Entrar con un código</h2>
      <p class="small">En un aparato donde ya tengas la sesión abierta, ve a <b>Configuración › Tu cuenta</b> y pulsa <b>Entrar en otro aparato con un código</b>.</p>
      <form class="acc-form" id="acc-f"><label class="fld">Código de 8 letras<input id="acc-c" autocapitalize="characters" spellcheck="false" autocomplete="one-time-code" required placeholder="ABCD 2345" maxlength="9"></label>
      <button id="acc-go">Entrar</button><p class="acc-err" id="acc-e" role="alert"></p></form>`;
    $('acc-f').onsubmit = async (ev) => {
      ev.preventDefault();
      try { await onSignedIn(await api('/acct/redeem', { code: $('acc-c').value, device: deviceName() }, { auth: false })); } catch (err) { $('acc-e').textContent = err.message; }
    };
  }
  b.querySelectorAll('[data-v]').forEach((x) => { x.onclick = () => show(x.dataset.v); });
}

// Botón oficial «Acceder con Google» (Google Identity Services)
let gisP = null;
async function mountGoogle() {
  const host = $('acc-google'), note = $('acc-gnote');
  try {
    if (!googleId) {
      const c = await api('/acct/config', undefined, { auth: false });
      googleId = c.google || '';
      if (googleId) localStorage.setItem('tenax.googleId', googleId);
    }
  } catch { /* sin conexión */ }
  if (!googleId) { host.hidden = true; return; }
  gisP ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  try { await gisP; } catch { note.hidden = false; note.textContent = 'No se pudo cargar el botón de Google (¿sin conexión o bloqueado por el navegador?). Usa usuario y contraseña o un código.'; return; }
  google.accounts.id.initialize({
    client_id: googleId, ux_mode: 'popup', auto_select: false, use_fedcm_for_button: true,
    callback: async ({ credential }) => {
      note.hidden = false; note.textContent = 'Entrando…';
      try { await onSignedIn(await api('/acct/google', { credential, device: deviceName() }, { auth: false })); } catch (e) { note.textContent = e.message; }
    },
  });
  host.innerHTML = '';
  google.accounts.id.renderButton(host, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', locale: 'es', width: Math.min(320, host.clientWidth || 320) });
}

// ---------- arranque ----------
function boot() {
  // Botón en la cabecera, a la derecha junto a puntos, dispositivos y perfil (barra de js/shell.js)
  const placeChip = (tries = 0) => {
    const right = document.querySelector('#setup .sh-right'), head = document.querySelector('#setup .ahead .wrap');
    if (!right && tries < 30) return setTimeout(() => placeChip(tries + 1), 100);
    let c = $('acc-chip');
    if (!c) {
      c = document.createElement('button'); c.type = 'button'; c.id = 'acc-chip'; c.className = 'acc-chip';
      c.onclick = () => {
        if (!account.signedIn) return openModal();
        document.querySelector('[data-go="config"]')?.click();
        setTimeout(() => $('acc-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
      };
    }
    if (right) right.insertBefore(c, right.firstChild); else head?.appendChild(c);
    render();
  };
  placeChip();
  if (!$('acc-busy')) {
    const b = document.createElement('div'); b.id = 'acc-busy'; b.className = 'acc-busy'; b.hidden = true; b.innerHTML = '<div><span class="spin"></span><b></b></div>';
    document.body.appendChild(b);
  }
  render();
  if (account.signedIn) {
    syncNow({ quiet: true }).then((r) => { if (r.ok && r.applied) { if (!riding() && !sessionStorage.getItem('tenax.reloaded')) { sessionStorage.setItem('tenax.reloaded', '1'); location.reload(); } else offerReload(); } });
  } else {
    // Al abrir se propone entrar o crear la cuenta (si dijo «seguir sin cuenta», se vuelve a ofrecer a los 7 días)
    const skip = +localStorage.getItem(SKIP_KEY) || 0;
    // (espera a que se elija «Ordenador y iPad» o «Móvil» si esa pregunta está abierta)
    const ask = () => { const pick = $('ui-pick'); if (pick && pick.isConnected && !pick.hidden && getComputedStyle(pick).display !== 'none') return setTimeout(ask, 500); if (!riding()) openModal(); };
    if (Date.now() - skip > 7 * 864e5) setTimeout(ask, 600);
  }
  // Al volver a la app desde otro aparato, se traen los cambios; al salir, se suben
  let lastVis = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (!account.signedIn) return;
    if (document.visibilityState === 'hidden') { clearTimeout(timer); saveSync(); syncNow({ quiet: true }); }
    else if (Date.now() - lastVis > 30000) syncNow();
    lastVis = Date.now();
  });
  addEventListener('online', () => account.signedIn && syncNow({ quiet: true }));
  setInterval(() => { if (account.signedIn && !riding() && document.visibilityState === 'visible') syncNow(); }, 5 * 60 * 1000);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

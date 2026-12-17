// Logros y trofeos de TENAX Indoor.
// · Logros: retos con 5 niveles (Bronce, Plata, Oro, Platino y TENAX) que avanzan con tu historial.
// · Trofeos: hazañas sueltas (madrugar, una semana entera, un Everest en 7 días…).
// Todo se calcula con el historial guardado (sesiones de la app y salidas importadas), así que también
// cuentan las salidas de antes. Cada nivel o trofeo da puntos TENAX para la tienda al pulsar «Recoger».
// Estado en localStorage 'rodillo3d.achv': { got: {clave: fecha}, claimed: {clave: fecha} }.
import { history, records } from './store.js?v=184';

const KEY = 'rodillo3d.achv';
const $ = (id) => document.getElementById(id);
const fmt = (n, d = 0) => Number(n || 0).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });

export const TIERS = [
  { id: 1, name: 'Bronce', c1: '#e0a36a', c2: '#8a5326', pts: 25 },
  { id: 2, name: 'Plata', c1: '#e6ebef', c2: '#7d8790', pts: 50 },
  { id: 3, name: 'Oro', c1: '#ffd866', c2: '#b0801a', pts: 100 },
  { id: 4, name: 'Platino', c1: '#c9f1f4', c2: '#3d8d98', pts: 200 },
  { id: 5, name: 'TENAX', c1: '#8f9c48', c2: '#343b14', pts: 400, rim: '#e8c35a' },
];

const ICON = {
  road: '<path d="M6 19a2 2 0 1 0 0-.01M18 5a2 2 0 1 0 0-.01M6 17V9a4 4 0 0 1 8 0v6a4 4 0 0 0 4 4M18 7v2"/>',
  far: '<path d="M4 18h16M6 18l3-9h6l3 9M12 9V5M10 5h4"/>',
  mount: '<path d="M3 19l6-10 4 6 2.5-3.5L21 19z"/>',
  peak: '<path d="M4 19l8-13 8 13zM9.5 11h5M12 6V3l3 1-3 1"/>',
  cal: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h2m4 0h2m-8 3h2"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  flame: '<path d="M12 21c-4 0-6.5-2.7-6.5-6.2 0-3.8 3.3-5.5 3.8-9.3 2.4 1.6 3.6 3.6 3.6 5.6 1-.6 1.6-1.7 1.8-3 1.9 1.6 3.8 4.1 3.8 6.7 0 3.5-2.5 6.2-6.5 6.2z"/>',
  bolt: '<path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12z"/>',
  gauge: '<path d="M4 17a8 8 0 1 1 16 0M12 17l4-6M7 17h1m8 0h1"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/><path d="M8 12h2l1-2 2 4 1-2h2"/>',
  bars: '<path d="M4 20V11m5.3 9V5m5.4 15v-7M20 20V8"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  compass: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  tree: '<path d="M12 3l5 7h-3l4 6H6l4-6H7zM12 16v5"/>',
  bag: '<path d="M4 8h16l-1.5 12h-13zM8 8V6a4 4 0 0 1 8 0v2"/>',
  sun: '<circle cx="12" cy="13" r="4"/><path d="M12 4v2M4.5 7.5 6 9M19.5 7.5 18 9M3 17h18M7 20h10"/>',
  moon: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/><path d="M17 4v3m-1.5-1.5h3"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5z"/>',
  two: '<path d="M8 8a3 3 0 1 1 5 2.2L8 16h6M16 8h3m-1.5 0v8"/>',
  up: '<path d="M4 17l5-5 4 3 7-8M15 7h5v5"/>',
  week: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M7 14h1m2 0h1m2 0h1m2 0h1M7 17h1m2 0h1m2 0h1"/>',
  wknd: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M13 13h4v4h-4z"/>',
  year: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2"/>',
  first: '<path d="M6 21V4M6 4h11l-2.5 4L17 12H6"/>',
  cup: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6"/>',
};

export const CATS = [
  { id: 'dist', name: 'Distancia', icon: 'road' },
  { id: 'mont', name: 'Montaña', icon: 'mount' },
  { id: 'const', name: 'Constancia', icon: 'cal' },
  { id: 'pot', name: 'Potencia', icon: 'bolt' },
  { id: 'entr', name: 'Entrenamientos', icon: 'bars' },
  { id: 'expl', name: 'Explorador', icon: 'compass' },
];

// t: umbrales de cada nivel · v: valor actual (de las estadísticas) · u: unidad · d: decimales
const ACH = [
  { id: 'km_total', cat: 'dist', icon: 'road', name: 'Fondista', what: 'Kilómetros acumulados', t: [100, 500, 1500, 5000, 15000], u: 'km', v: (s) => s.km },
  { id: 'km_one', cat: 'dist', icon: 'far', name: 'Salida larga', what: 'Kilómetros en una sola salida', t: [30, 60, 100, 160, 250], u: 'km', v: (s) => s.kmOne },
  { id: 'up_total', cat: 'mont', icon: 'mount', name: 'Escalador', what: 'Metros de desnivel acumulados', t: [1000, 5000, 20000, 50000, 100000], u: 'm', v: (s) => s.up },
  { id: 'up_one', cat: 'mont', icon: 'peak', name: 'Día de puertos', what: 'Desnivel en una sola salida', t: [500, 1000, 2000, 3000, 4500], u: 'm', v: (s) => s.upOne },
  { id: 'sessions', cat: 'const', icon: 'cal', name: 'Fiel a la bici', what: 'Sesiones y salidas', t: [5, 25, 75, 200, 500], u: '', v: (s) => s.n },
  { id: 'hours', cat: 'const', icon: 'clock', name: 'Horas de sillín', what: 'Horas pedaleando', t: [10, 50, 150, 400, 1000], u: 'h', v: (s) => s.hours },
  { id: 'weeks', cat: 'const', icon: 'flame', name: 'Racha semanal', what: 'Semanas seguidas con al menos una salida', t: [2, 4, 8, 16, 52], u: 'sem.', v: (s) => s.weekRun },
  { id: 'wkg20', cat: 'pot', icon: 'gauge', name: 'Motor', what: 'Mejores W/kg en 20 minutos', t: [2, 2.5, 3, 3.5, 4], u: 'W/kg', d: 1, v: (s) => s.wkg20 },
  { id: 'p5', cat: 'pot', icon: 'bolt', name: 'Esprínter', what: 'Mejor potencia en 5 segundos', t: [400, 600, 800, 1000, 1200], u: 'W', v: (s) => s.p5 },
  { id: 'tss_one', cat: 'pot', icon: 'heart', name: 'Sufridor', what: 'Carga (TSS) en una sola sesión', t: [60, 100, 150, 200, 300], u: 'TSS', v: (s) => s.tssOne },
  { id: 'wk_done', cat: 'entr', icon: 'bars', name: 'Disciplina', what: 'Entrenamientos estructurados completados', t: [1, 10, 30, 75, 150], u: '', v: (s) => s.wkDone },
  { id: 'wk_perfect', cat: 'entr', icon: 'target', name: 'Clavado', what: 'Bloques clavados (±10 % de los vatios)', t: [10, 50, 150, 400, 1000], u: '', v: (s) => s.wkPerfect },
  { id: 'routes', cat: 'expl', icon: 'compass', name: 'Trotamundos', what: 'Rutas distintas pedaleadas en la app', t: [3, 10, 25, 50, 100], u: '', v: (s) => s.routes },
  { id: 'outdoor', cat: 'expl', icon: 'tree', name: 'Aire libre', what: 'Salidas en exterior importadas', t: [1, 10, 50, 150, 400], u: '', v: (s) => s.outdoor },
  { id: 'collector', cat: 'expl', icon: 'bag', name: 'Coleccionista', what: 'Productos comprados en la tienda', t: [1, 3, 6, 12, 25], u: '', v: (s) => s.owned },
];

// Trofeos: hazañas sueltas. pts al recogerlos.
const TROPHIES = [
  { id: 'first', icon: 'first', name: 'Primera pedalada', how: 'Completa tu primera sesión o importa tu primera salida.', pts: 50, ok: (s) => s.n > 0 },
  { id: 'dawn', icon: 'sun', name: 'Madrugador', how: 'Empieza una salida antes de las 7:00.', pts: 100, ok: (s) => s.dawn },
  { id: 'owl', icon: 'moon', name: 'Búho', how: 'Empieza una salida a las 22:00 o más tarde.', pts: 100, ok: (s) => s.owl },
  { id: 'double', icon: 'two', name: 'Doble jornada', how: 'Haz dos salidas el mismo día.', pts: 100, ok: (s) => s.double },
  { id: 'wknd', icon: 'wknd', name: 'Fin de semana redondo', how: 'Sal en bici el sábado y el domingo del mismo fin de semana.', pts: 100, ok: (s) => s.wknd },
  { id: 'record', icon: 'up', name: 'Récord batido', how: 'Supera una de tus mejores potencias (5 s, 1, 5, 20 o 60 min).', pts: 150, ok: (s) => s.record },
  { id: 'three_h', icon: 'clock', name: 'Tres horas', how: 'Pedalea 3 horas o más en una sola salida.', pts: 200, ok: (s) => s.timeOne >= 3 * 3600 },
  { id: 'perfect', icon: 'star', name: 'Entreno perfecto', how: 'Termina un entrenamiento estructurado con todos los bloques clavados.', pts: 250, ok: (s) => s.perfectWk },
  { id: 'week7', icon: 'week', name: 'Semana completa', how: 'Sal en bici 7 días seguidos.', pts: 300, ok: (s) => s.dayRun >= 7 },
  { id: 'iron', icon: 'flame', name: 'Mes de hierro', how: 'Haz 20 salidas en un mismo mes.', pts: 400, ok: (s) => s.monthMax >= 20 },
  { id: 'everest', icon: 'peak', name: 'Everest en una semana', how: 'Sube 8.848 m de desnivel en una misma semana (lunes a domingo).', pts: 500, ok: (s) => s.weekUpMax >= 8848 },
  { id: 'year', icon: 'year', name: 'Todo el año', how: 'Sal en bici en los 12 meses de un mismo año.', pts: 500, ok: (s) => s.fullYear },
  { id: 'world', icon: 'globe', name: 'Vuelta al mundo', how: 'Acumula 40.075 km, la vuelta a la Tierra por el ecuador.', pts: 1000, ok: (s) => s.km >= 40075 },
];

// ---------- estado ----------
function state() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* nada */ }
  return { got: {}, claimed: {}, ...s };
}
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
const rewardOf = (key) => {
  const [a, b] = key.split(':');
  if (a === 't') return TROPHIES.find((t) => t.id === b)?.pts || 0;
  return TIERS[Number(b) - 1]?.pts || 0;
};
// Puntos TENAX conseguidos con logros y trofeos ya recogidos (los suma la tienda)
export function achvPoints() {
  let p = 0;
  for (const k of Object.keys(state().claimed)) p += rewardOf(k);
  return p;
}

// ---------- estadísticas a partir del historial ----------
const DAY = 864e5;
const dayNo = (t) => Math.floor((t - new Date(t).getTimezoneOffset() * 60000) / DAY); // día local
function stats() {
  const h = history().slice().sort((a, b) => a.date - b.date);
  let settings = {};
  try { settings = JSON.parse(localStorage.getItem('rodillo3d.settings') || '{}'); } catch { /* nada */ }
  let owned = 0;
  try { owned = (JSON.parse(localStorage.getItem('rodillo3d.shop') || '{}').owned || []).length; } catch { /* nada */ }
  const s = {
    n: h.length, km: 0, up: 0, hours: 0, kmOne: 0, upOne: 0, timeOne: 0, tssOne: 0, wkDone: 0, wkPerfect: 0,
    outdoor: 0, owned, dawn: false, owl: false, double: false, wknd: false, record: false, perfectWk: false,
  };
  const routes = new Set(), days = new Set(), weeks = new Set(), months = {}, weekUp = {}, perDay = {};
  const best = {};
  for (const x of h) {
    const km = x.km || 0, up = x.ascent || 0;
    s.km += km; s.up += up; s.hours += (x.time || 0) / 3600;
    s.kmOne = Math.max(s.kmOne, km); s.upOne = Math.max(s.upOne, up);
    s.timeOne = Math.max(s.timeOne, x.time || 0); s.tssOne = Math.max(s.tssOne, x.tss || 0);
    if (x.kind === 'outdoor') s.outdoor++;
    else if (x.route) routes.add(String(x.route).split(' · ').pop());
    if (x.wk && x.wkDone) s.wkDone++;
    s.wkPerfect += x.wkPerfect || 0;
    if (x.wkDone && x.wkBlocks && x.wkPerfect === x.wkBlocks) s.perfectWk = true;
    const d = new Date(x.date), hr = d.getHours();
    if (hr >= 4 && hr < 7) s.dawn = true;
    if (hr >= 22 || hr < 3) s.owl = true;
    const dn = dayNo(x.date);
    perDay[dn] = (perDay[dn] || 0) + 1;
    if (perDay[dn] >= 2) s.double = true;
    days.add(dn);
    const wn = Math.floor((dn + 3) / 7); // semanas de lunes a domingo
    weeks.add(wn);
    weekUp[wn] = (weekUp[wn] || 0) + up;
    const mk = `${d.getFullYear()}-${d.getMonth()}`;
    months[mk] = (months[mk] || 0) + 1;
    // ¿supera alguna marca anterior?
    for (const [w, v] of Object.entries(x.best || {})) {
      if (best[w] && v > best[w] * 1.0 + 0.5) s.record = true;
      best[w] = Math.max(best[w] || 0, v || 0);
    }
  }
  const run = (set, step = 1) => {
    let m = 0;
    for (const v of set) if (!set.has(v - step)) { let k = 1; while (set.has(v + k * step)) k++; m = Math.max(m, k); }
    return m;
  };
  s.dayRun = run(days);
  s.weekRun = run(weeks);
  s.routes = routes.size;
  s.monthMax = Math.max(0, ...Object.values(months));
  s.weekUpMax = Math.max(0, ...Object.values(weekUp));
  for (const dn of days) if ((dn + 3) % 7 === 5 && days.has(dn + 1)) s.wknd = true; // sábado y domingo
  const years = {};
  for (const k of Object.keys(months)) { const y = k.split('-')[0]; years[y] = (years[y] || 0) + 1; }
  s.fullYear = Object.values(years).some((c) => c >= 12);
  const rec = records().best || {};
  const kg = Number(settings.riderKg) || 0;
  s.wkg20 = kg ? Math.max(rec[1200] || 0, best[1200] || 0) / kg : 0;
  s.p5 = Math.max(rec[5] || 0, best[5] || 0);
  return s;
}

function evaluate() {
  const s = stats();
  const list = ACH.map((a) => {
    const v = a.v(s) || 0;
    let lvl = 0;
    while (lvl < a.t.length && v >= a.t[lvl]) lvl++;
    return { ...a, val: v, lvl };
  });
  const tro = TROPHIES.map((t) => ({ ...t, done: !!t.ok(s) }));
  return { s, list, tro };
}

// Mira qué se ha desbloqueado desde la última vez. Devuelve los nuevos [{key, name, tier?}].
export function achvCheck() {
  const st = state();
  const { list, tro } = evaluate();
  const now = Date.now();
  const fresh = [];
  for (const a of list) {
    for (let l = 1; l <= a.lvl; l++) {
      const k = `${a.id}:${l}`;
      if (!st.got[k]) { st.got[k] = now; fresh.push({ key: k, name: a.name, tier: TIERS[l - 1].name }); }
    }
  }
  for (const t of tro) if (t.done && !st.got[`t:${t.id}`]) { st.got[`t:${t.id}`] = now; fresh.push({ key: `t:${t.id}`, name: t.name, trophy: true }); }
  if (fresh.length) save(st);
  return fresh;
}

// Resumen para la portada
export function achvOverview() {
  achvCheck();
  const st = state();
  const { list, tro } = evaluate();
  const lv = list.reduce((n, a) => n + a.lvl, 0);
  const lvTot = list.length * TIERS.length;
  const tr = tro.filter((t) => t.done).length;
  const pend = Object.keys(st.got).filter((k) => !st.claimed[k]);
  return { lv, lvTot, tr, trTot: tro.length, pending: pend.length, pendingPts: pend.reduce((p, k) => p + rewardOf(k), 0) };
}

// Texto corto para el resumen de la sesión
export function achvSummaryText(fresh) {
  if (!fresh.length) return '';
  const names = fresh.map((f) => (f.trophy ? `🏆 ${f.name}` : `${f.name} (${f.tier})`));
  const more = names.length > 4 ? ` y ${names.length - 4} más` : '';
  const pts = fresh.reduce((p, f) => p + rewardOf(f.key), 0);
  return `${names.slice(0, 4).join(' · ')}${more}. Recoge +${fmt(pts)} pts en Logros y trofeos`;
}

// ---------- dibujos ----------
const ico = (k) => ICON[k] || ICON.star;
let gid = 0;
export function badgeSvg(icon, tier, locked) {
  const T = TIERS[(tier || 1) - 1];
  const id = `ab${++gid}`;
  const c1 = locked ? '#e4e6dc' : T.c1, c2 = locked ? '#a9ae98' : T.c2;
  const rim = locked ? '#c8ccb9' : T.rim || c1;
  const hex = (r) => { const p = []; for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i * Math.PI) / 3; p.push(`${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)}`); } return p.join(' '); };
  return `<svg class="ach-badge${locked ? ' lk' : ''}" viewBox="0 0 100 100" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
    <polygon points="${hex(47)}" fill="${rim}"/><polygon points="${hex(42)}" fill="url(#${id})"/>
    <polygon points="${hex(33)}" fill="${locked ? '#cfd3c0' : 'rgba(0,0,0,.22)'}"/>
    <path d="M18 34 50 16l32 18" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="3"/>
    <g transform="translate(30 30) scale(1.666)" fill="none" stroke="${locked ? '#8e937c' : '#fff'}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ico(icon)}</g>
  </svg>`;
}
function trophySvg(icon, done) {
  const id = `tr${++gid}`;
  const a = done ? '#ffe08a' : '#e1e4d6', b = done ? '#b57d12' : '#a4a993', base = done ? '#4B5320' : '#b9bf9c';
  return `<svg class="tro-cup${done ? '' : ' lk'}" viewBox="0 0 100 110" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${b}"/><stop offset=".45" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
    <path d="M27 22H12c0 18 9 26 20 27M73 22h15c0 18-9 26-20 27" fill="none" stroke="url(#${id})" stroke-width="6"/>
    <path d="M25 12h50v24c0 19-11 31-25 31S25 55 25 36z" fill="url(#${id})"/>
    <rect x="45" y="66" width="10" height="14" fill="url(#${id})"/>
    <path d="M32 80h36l4 10H28z" fill="url(#${id})"/>
    <rect x="22" y="90" width="56" height="14" rx="3" fill="${base}"/>
    <g transform="translate(38 24) scale(1)" fill="none" stroke="${done ? '#6b4b08' : '#8e937c'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ico(icon)}</g>
  </svg>`;
}
const roman = ['I', 'II', 'III', 'IV', 'V'];
const val = (a, v) => `${fmt(v, a.d || 0)}${a.u ? ` ${a.u}` : ''}`;

// ---------- pantalla ----------
let tab = 'ach', cat = 'all', sort = 'cat', openId = null, opts = {};

export function initAchv(o = {}) {
  opts = o;
  const pg = $('pg-achv');
  if (!pg) return;
  pg.addEventListener('click', (e) => {
    const t = e.target.closest('[data-atab]');
    if (t) { tab = t.dataset.atab; return renderAchv(); }
    const c = e.target.closest('[data-acat]');
    if (c) { cat = c.dataset.acat; return renderAchv(); }
    const cl = e.target.closest('[data-claim]');
    if (cl) return claim(cl.dataset.claim.split(','), cl);
    const card = e.target.closest('[data-ach]');
    if (card) { openId = openId === card.dataset.ach ? null : card.dataset.ach; return renderAchv(); }
  });
  pg.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-ach]')) e.target.click(); });
  const lg = pg.querySelector('.achv-legend');
  if (lg) lg.innerHTML = TIERS.map((T, i) => `<i style="--c:${T.c1};--d:${T.c2}"></i>${roman[i]} ${T.name} (+${T.pts})`).join(' · ') + '.';
  $('achv-sort')?.addEventListener('change', (e) => { sort = e.target.value; renderAchv(); });
}

function claim(keys, btn) {
  const st = state();
  let pts = 0;
  for (const k of keys) if (st.got[k] && !st.claimed[k]) { st.claimed[k] = Date.now(); pts += rewardOf(k); }
  if (!pts) return;
  save(st);
  const r = btn.getBoundingClientRect();
  const pop = document.createElement('div');
  pop.className = 'achv-pop';
  pop.textContent = `+${fmt(pts)} pts`;
  pop.style.left = `${r.left + r.width / 2}px`;
  pop.style.top = `${r.top}px`;
  document.body.appendChild(pop);
  setTimeout(() => pop.remove(), 1300);
  renderAchv();
  opts.onChange?.();
}

export function renderAchv() {
  const pg = $('pg-achv');
  if (!pg) return;
  achvCheck();
  const st = state();
  const { list, tro } = evaluate();
  const lv = list.reduce((n, a) => n + a.lvl, 0);
  const lvTot = list.length * TIERS.length;
  const trDone = tro.filter((t) => t.done).length;
  const pendKeys = Object.keys(st.got).filter((k) => !st.claimed[k]);
  const pendPts = pendKeys.reduce((p, k) => p + rewardOf(k), 0);
  const pct = Math.round(((lv + trDone) / (lvTot + tro.length)) * 100);

  $('achv-ring').style.setProperty('--p', pct);
  $('achv-pct').textContent = `${pct} %`;
  $('achv-count').innerHTML = `<b>${lv}</b> de ${lvTot} niveles · <b>${trDone}</b> de ${tro.length} trofeos`;
  $('achv-earned').textContent = `${fmt(achvPoints())} pts`;
  $('achv-points').textContent = opts.points ? `${fmt(opts.points())} pts` : '';
  const all = $('achv-all');
  all.hidden = !pendKeys.length;
  all.dataset.claim = pendKeys.join(',');
  all.innerHTML = `Recoger todo <b>+${fmt(pendPts)} pts</b>`;
  for (const b of pg.querySelectorAll('[data-atab]')) b.setAttribute('aria-pressed', String(b.dataset.atab === tab));
  const tl = pg.querySelector('[data-atab="ach"] em'), tt = pg.querySelector('[data-atab="tro"] em');
  const pa = pendKeys.filter((k) => !k.startsWith('t:')).length, pt = pendKeys.length - pa;
  tl.textContent = pa || ''; tl.hidden = !pa;
  tt.textContent = pt || ''; tt.hidden = !pt;
  $('achv-ach').hidden = tab !== 'ach';
  $('achv-tro').hidden = tab !== 'tro';

  if (tab === 'ach') {
    const catCount = (id) => list.filter((a) => id === 'all' || a.cat === id).reduce((n, a) => n + a.lvl, 0);
    const catTot = (id) => list.filter((a) => id === 'all' || a.cat === id).length * TIERS.length;
    $('achv-cats').innerHTML = [{ id: 'all', name: 'Todos', icon: 'star' }, ...CATS].map((c) =>
      `<button type="button" data-acat="${c.id}" aria-pressed="${cat === c.id}"><svg viewBox="0 0 24 24" aria-hidden="true">${ico(c.icon)}</svg><span>${c.name}</span><em>${catCount(c.id)}/${catTot(c.id)}</em></button>`).join('');
    let items = list.filter((a) => cat === 'all' || a.cat === cat);
    const frac = (a) => (a.lvl >= a.t.length ? 2 : a.val / a.t[a.lvl]);
    const pendOf = (a) => a.t.map((_, i) => `${a.id}:${i + 1}`).filter((k) => st.got[k] && !st.claimed[k]);
    if (sort === 'prog') items = items.slice().sort((a, b) => (frac(a) >= 2) - (frac(b) >= 2) || frac(b) - frac(a));
    if (sort === 'done') items = items.slice().sort((a, b) => b.lvl - a.lvl);
    items = items.slice().sort((a, b) => (pendOf(b).length > 0) - (pendOf(a).length > 0));
    $('achv-grid').innerHTML = items.map((a) => {
      const max = a.lvl >= a.t.length;
      const next = max ? a.t[a.t.length - 1] : a.t[a.lvl];
      const prev = a.lvl ? a.t[a.lvl - 1] : 0;
      const p = max ? 100 : Math.max(0, Math.min(100, ((a.val - prev) / (next - prev)) * 100));
      const pend = pendOf(a);
      const pPts = pend.reduce((n, k) => n + rewardOf(k), 0);
      const tierName = a.lvl ? `Nivel ${roman[a.lvl - 1]} · ${TIERS[a.lvl - 1].name}` : 'Sin empezar';
      const goal = max ? '¡Completado! Has llegado al nivel máximo.' : `Siguiente: ${val(a, next)} · ${TIERS[a.lvl].name} · +${TIERS[a.lvl].pts} pts`;
      const steps = TIERS.map((T, i) => `<i class="${i < a.lvl ? 'on' : ''}" style="--c:${T.c1};--d:${T.c2}" title="${T.name}"></i>`).join('');
      const detail = openId === a.id ? `<ol class="ach-lv">${a.t.map((th, i) => {
        const k = `${a.id}:${i + 1}`;
        const stt = st.claimed[k] ? `Recogido ${new Date(st.claimed[k]).toLocaleDateString('es-ES')}` : st.got[k] ? 'Por recoger' : 'Pendiente';
        return `<li class="${i < a.lvl ? 'on' : ''}"><span>${roman[i]} · ${TIERS[i].name}</span><b>${val(a, th)}</b><small>+${TIERS[i].pts} pts · ${stt}</small></li>`;
      }).join('')}</ol>` : '';
      return `<div class="ach-card${pend.length ? ' pend' : ''}${max ? ' max' : ''}${openId === a.id ? ' open' : ''}" data-ach="${a.id}" role="button" tabindex="0">
        <div class="ach-top">${badgeSvg(a.icon, Math.max(1, a.lvl), !a.lvl)}
          <div class="ach-tx"><small>${tierName}</small><b>${a.name}</b><span>${a.what}</span></div></div>
        <div class="ach-steps">${steps}</div>
        <div class="ach-bar"><span style="width:${p.toFixed(1)}%"></span></div>
        <p class="ach-val"><b>${val(a, a.val)}</b>${max ? '' : ` / ${val(a, next)}`}</p>
        <p class="ach-goal">${goal}</p>
        ${pend.length ? `<button type="button" class="ach-claim" data-claim="${pend.join(',')}">Recoger +${fmt(pPts)} pts</button>` : ''}
        ${detail}
      </div>`;
    }).join('');
  } else {
    const order = tro.slice().sort((a, b) => (st.got[`t:${b.id}`] && !st.claimed[`t:${b.id}`] ? 1 : 0) - (st.got[`t:${a.id}`] && !st.claimed[`t:${a.id}`] ? 1 : 0) || b.done - a.done);
    $('achv-shelf').innerHTML = order.map((t) => {
      const k = `t:${t.id}`;
      const pend = st.got[k] && !st.claimed[k];
      const when = st.got[k] ? new Date(st.got[k]).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
      return `<div class="tro${t.done ? ' on' : ''}${pend ? ' pend' : ''}">
        ${trophySvg(t.icon, t.done)}
        <b>${t.name}</b>
        <small>${t.how}</small>
        <span class="tro-pts">${t.done ? (pend ? '' : `Conseguido · ${when}`) : `+${fmt(t.pts)} pts`}</span>
        ${pend ? `<button type="button" class="ach-claim" data-claim="${k}">Recoger +${fmt(t.pts)} pts</button>` : ''}
      </div>`;
    }).join('');
  }
}

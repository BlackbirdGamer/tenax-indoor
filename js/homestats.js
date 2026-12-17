// Inicio: anillos de la semana (al estilo de los de Actividad del iPhone, como en TENAX Health)
// y datos destacados con tus salidas de Strava y tus sesiones en la app.
// Solo calcula y dibuja: los botones los conecta app.js.

const DAY = 864e5;
const GOALS_KEY = 'rodillo3d.goals';
export const RINGS = [
  { id: 'km', name: 'Distancia', unit: 'km', color: '#ff6a13', min: 60, step: 10 },
  { id: 'h', name: 'Tiempo', unit: 'h', color: '#b9d936', min: 3, step: 0.5 },
  { id: 'up', name: 'Desnivel', unit: 'm', color: '#f2c230', min: 600, step: 100 },
];

const fmtN = (x, d = 0) => Number(x || 0).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hm = (s) => { const m = Math.round((s || 0) / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };

// Lunes a las 00:00 de la semana de «t»
export function weekStart(t = Date.now()) {
  const d = new Date(t); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}
const monthStart = (t = Date.now(), back = 0) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth() - back, 1).getTime(); };

function sum(list) {
  const t = { n: list.length, km: 0, h: 0, up: 0, tss: 0, days: new Set(), indoor: 0, outdoor: 0 };
  for (const x of list) {
    t.km += x.km || 0; t.h += (x.time || 0) / 3600; t.up += x.ascent || 0; t.tss += x.tss || 0;
    t.days.add(new Date(x.date).toDateString());
    if (isIndoor(x)) t.indoor += (x.time || 0) / 3600; else t.outdoor += (x.time || 0) / 3600;
  }
  return t;
}
// Las sesiones de la app son en rodillo; de Strava o archivos se sabe por «kind»
const isIndoor = (x) => (x.kind ? x.kind === 'indoor' : !x.source);
const between = (h, a, b) => h.filter((x) => x.date >= a && x.date < b);

// Objetivos: automáticos (tu media de las 8 semanas anteriores con actividad, +10 %) o los que pongas tú
export function loadGoals() { try { return JSON.parse(localStorage.getItem(GOALS_KEY) || 'null') || { mode: 'auto' }; } catch { return { mode: 'auto' }; } }
export function saveGoals(g) { localStorage.setItem(GOALS_KEY, JSON.stringify(g)); }
export function autoGoals(h, now = Date.now()) {
  const w0 = weekStart(now), weeks = [];
  for (let i = 1; i <= 8; i++) {
    const a = w0 - i * 7 * DAY, s = sum(between(h, a, a + 7 * DAY));
    if (s.n) weeks.push(s);
  }
  const out = {};
  for (const r of RINGS) {
    const avg = weeks.length ? weeks.reduce((t, s) => t + s[r.id], 0) / weeks.length : 0;
    out[r.id] = Math.max(r.min, Math.ceil((avg * 1.1) / r.step) * r.step);
  }
  return out;
}
export function goals(h) {
  const g = loadGoals(), a = autoGoals(h);
  if (g.mode !== 'manual') return { ...a, mode: 'auto' };
  const out = { mode: 'manual' };
  for (const r of RINGS) out[r.id] = Number(g[r.id]) > 0 ? Number(g[r.id]) : a[r.id];
  return out;
}

// ---------- Dibujo de los anillos ----------
function ringsSvg(vals, size = 200) {
  const c = size / 2, sw = size * 0.105, gap = sw * 1.12;
  let s = `<svg class="rg-svg" viewBox="0 0 ${size} ${size}" aria-hidden="true">`;
  vals.forEach(({ p, color }, i) => {
    const r = c - sw / 2 - 2 - i * gap, L = 2 * Math.PI * r;
    const f = Math.max(0, p);
    s += `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${color}" stroke-opacity=".2" stroke-width="${sw}"/>`;
    const one = Math.min(f, 1);
    if (one > 0.002) {
      s += `<circle class="rg-arc" cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round"` +
        ` stroke-dasharray="${(one * L).toFixed(1)} ${L.toFixed(1)}" style="--len:${(one * L).toFixed(1)}" transform="rotate(-90 ${c} ${c})"/>`;
    }
    if (f > 1) { // más de una vuelta: el sobrante va encima con sombra, como en el iPhone
      const extra = Math.min(f - 1, 0.999) * L;
      s += `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="${sw}" stroke-linecap="round"` +
        ` stroke-dasharray="0.1 ${L}" stroke-dashoffset="${(-extra + 2).toFixed(1)}" transform="rotate(-90 ${c} ${c})" filter="blur(2px)"/>`;
      s += `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round"` +
        ` stroke-dasharray="${extra.toFixed(1)} ${L}" transform="rotate(-90 ${c} ${c})"/>`;
    }
  });
  return s + '</svg>';
}
function miniRing(p, color, label, today) {
  const r = 11, L = 2 * Math.PI * r, f = Math.min(Math.max(p, 0), 1);
  return `<span class="rg-day${today ? ' today' : ''}${p >= 1 ? ' full' : ''}"><svg viewBox="0 0 30 30" aria-hidden="true">` +
    `<circle cx="15" cy="15" r="${r}" fill="none" stroke="${color}" stroke-opacity=".22" stroke-width="5"/>` +
    (f > 0.01 ? `<circle cx="15" cy="15" r="${r}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${(f * L).toFixed(1)} ${L.toFixed(1)}" transform="rotate(-90 15 15)"/>` : '') +
    `</svg><i>${label}</i></span>`;
}

// ---------- Tarjeta de los anillos ----------
// ctx: { h (historial), strava (conectado), syncing }
export function ringsHtml({ h, strava, syncing }) {
  const now = Date.now(), w0 = weekStart(now);
  const wk = sum(between(h, w0, w0 + 7 * DAY));
  const g = goals(h);
  const vals = RINGS.map((r) => ({ ...r, v: wk[r.id], goal: g[r.id], p: g[r.id] ? wk[r.id] / g[r.id] : 0 }));
  const fmtV = (r, v) => r.id === 'h' ? fmtN(v, v < 10 ? 1 : 0) : fmtN(v);
  const legend = vals.map((r) =>
    `<div class="rg-row" style="--c:${r.color}"><span class="rg-name">${r.name}</span>` +
    `<b>${fmtV(r, r.v)}<small>/${fmtV(r, r.goal)} ${r.unit}</small></b>` +
    `<em>${r.p >= 1 ? '¡Cerrado!' : `${Math.round(r.p * 100)} %`}</em></div>`).join('');
  // Días de la semana: anillo de tiempo de cada día frente a un día de entreno (objetivo semanal / 4)
  const perDay = g.h / 4;
  let days = '';
  for (let i = 0; i < 7; i++) {
    const a = w0 + i * DAY, s = sum(between(h, a, a + DAY));
    days += miniRing(s.h / perDay, RINGS[1].color, 'LMXJVSD'[i], a <= now && now < a + DAY);
  }
  const empty = !h.length;
  const done = vals.filter((r) => r.p >= 1).length;
  const head = empty ? 'Tus anillos de la semana'
    : done === 3 ? '¡Semana completa! Los tres anillos cerrados'
      : done ? `${done} de 3 anillos cerrados esta semana` : 'Tus anillos de la semana';
  const src = h.some((x) => x.source === 'strava') ? 'Con tus salidas de Strava y tus sesiones de TENAX' : 'Con tus sesiones de TENAX';
  let cta = '';
  if (empty) {
    cta = `<div class="rg-empty"><b>${strava ? 'Trae tus salidas para llenar los anillos' : 'Conecta Strava y llena tus anillos'}</b>` +
      `<p>${strava ? 'Tu Strava está conectado. Trae tus salidas de los últimos 3 meses.' : 'Tus salidas de los últimos 3 meses y tus sesiones en la app, juntas: distancia, tiempo, desnivel, FTP y mejores potencias.'}</p>` +
      `<div class="rg-btns"><button type="button" class="rg-strava" data-rg="${strava ? 'sync' : 'strava'}"${syncing ? ' disabled' : ''}>${strava ? (syncing ? 'Leyendo…' : 'Traer mis salidas') : 'Conectar con Strava'}</button>` +
      `<button type="button" class="rg-ghost" data-rg="route">Hacer mi primera sesión</button></div></div>`;
  } else if (!strava) {
    cta = `<button type="button" class="rg-hint" data-rg="strava"><span>Conecta Strava para sumar también tus salidas en exterior</span><b>Conectar ›</b></button>`;
  }
  const d0 = new Date(w0), d1 = new Date(w0 + 6 * DAY);
  const rango = `${d0.getDate()}${d0.getMonth() !== d1.getMonth() ? ' ' + d0.toLocaleDateString('es-ES', { month: 'short' }) : ''} – ${d1.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`;
  return `<div class="rg-top"><div><span class="rg-tag">Esta semana · ${rango}</span><h2>${head}</h2></div>` +
    `<button type="button" class="rg-edit" data-rg="goals" title="Cambiar objetivos">Objetivos</button></div>` +
    // anillos y datos a la izquierda; a la derecha el escenario del ciclista con su bici (app.js mete ahí #home-3d)
    `<div class="rg-main"><div class="rg-left"><div class="rg-ring">${ringsSvg(vals)}</div><div class="rg-legend">${legend}` +
    `<p class="rg-extra"><span><b>${wk.days.size}</b> ${wk.days.size === 1 ? 'día activo' : 'días activos'}</span><span><b>${wk.n}</b> ${wk.n === 1 ? 'sesión' : 'sesiones'}</span>${wk.tss ? `<span>Carga <b>${fmtN(wk.tss)}</b> TSS</span>` : ''}</p></div></div>` +
    `<div class="rg-stage"></div></div>` +
    `<div class="rg-week">${days}</div>` + cta +
    `<p class="rg-src">${src} · objetivos ${g.mode === 'manual' ? 'puestos por ti' : 'automáticos (tu media reciente +10 %)'}</p>` +
    goalsForm(g);
}
function goalsForm(g) {
  return `<form class="rg-goals" hidden><b>Objetivos semanales</b>` +
    RINGS.map((r) => `<label style="--c:${r.color}"><span>${r.name} (${r.unit})</span><input type="number" min="0" step="${r.step}" name="${r.id}" value="${g[r.id]}" inputmode="decimal"/></label>`).join('') +
    `<div class="rg-btns"><button type="submit" class="rg-strava">Guardar</button><button type="button" class="rg-ghost" data-rg="auto">Automáticos</button><button type="button" class="rg-ghost" data-rg="close">Cancelar</button></div>` +
    `<small>Automáticos: tu media de las últimas 8 semanas con actividad, un 10 % más, para que vayas subiendo.</small></form>`;
}

// ---------- Datos destacados ----------
// ctx: { h, ftp, kg, est (ftpInsight), auto }
export function statsHtml({ h, ftp, kg, ins, auto }) {
  const now = Date.now();
  const m0 = monthStart(now), m1 = monthStart(now, 1);
  const mes = sum(between(h, m0, now + DAY));
  // Mismo tramo del mes pasado, para comparar justo
  const prevEnd = m1 + (now - m0);
  const prev = sum(between(h, m1, Math.min(prevEnd, m0)));
  const pct = prev.km > 0 ? Math.round(((mes.km - prev.km) / prev.km) * 100) : null;
  const mesName = new Date(now).toLocaleDateString('es-ES', { month: 'long' });
  // Racha de semanas seguidas con actividad
  let streak = 0;
  const w0 = weekStart(now);
  const curActive = between(h, w0, w0 + 7 * DAY).length > 0;
  for (let i = curActive ? 0 : 1; i < 200; i++) {
    const a = w0 - i * 7 * DAY;
    if (between(h, a, a + 7 * DAY).length) streak++; else break;
  }
  // Mejores potencias de los últimos 90 días
  const from = now - 90 * DAY, B = { 5: 0, 60: 0, 300: 0, 1200: 0 };
  for (const x of h) if (x.date >= from) for (const k in B) B[k] = Math.max(B[k], x.best?.[k] || 0);
  const hasB = Object.values(B).some((v) => v > 0);
  // Tendencia de FTP: estimación de las últimas 6 semanas frente a las 6 anteriores
  const est = (a, b) => { let b20 = 0, b60 = 0; for (const x of between(h, a, b)) { b20 = Math.max(b20, x.best?.[1200] || 0); b60 = Math.max(b60, x.best?.[3600] || 0); } return Math.round(Math.max(0.95 * b20, b60)); };
  const fNow = est(now - 42 * DAY, now + DAY), fPrev = est(now - 84 * DAY, now - 42 * DAY);
  const trend = fNow && fPrev ? fNow - fPrev : null;
  const last = h[0];
  const lastSrc = last ? (last.source === 'strava' ? 'Strava' : last.kind ? 'Importada' : 'TENAX') : '';
  const card = (cls, body) => `<div class="hs ${cls}">${body}</div>`;
  const ftpCard = card('hs-ftp',
    `<span class="hs-l">Tu FTP</span><div class="hs-big"><b>${fmtN(ftp)}</b><i>W</i>${kg ? `<em>${fmtN(ftp / kg, 2)} W/kg</em>` : ''}</div>` +
    (trend != null ? `<span class="hs-tr ${trend >= 0 ? 'up' : 'dn'}">${trend >= 0 ? '▲' : '▼'} ${fmtN(Math.abs(trend))} W en las últimas 6 semanas</span>` : '') +
    `<p>${auto ? 'Se calcula con tus salidas en exterior junto con tus entrenamientos en rodillo de los últimos 3 meses' : 'Lo has puesto tú; la app no lo cambia'}${ins?.n ? ` (${ins.n} con potencia)` : ''}. Para una marca más exacta, haz uno de los tests FTP de la app.</p>` +
    `<button type="button" class="hs-btn" data-rg="tests">Hacer un test FTP ›</button>`);
  const monthCard = card('hs-mes',
    `<span class="hs-l">En ${mesName}</span><div class="hs-big"><b>${fmtN(mes.km, mes.km < 10 ? 1 : 0)}</b><i>km</i></div>` +
    `<span class="hs-sub">${fmtN(mes.h, 1)} h · ${fmtN(mes.up)} m · ${mes.n} ${mes.n === 1 ? 'salida' : 'salidas'}</span>` +
    (pct != null ? `<span class="hs-tr ${pct >= 0 ? 'up' : 'dn'}">${pct >= 0 ? '▲' : '▼'} ${Math.abs(pct)} % que a estas alturas del mes pasado</span>` : '') +
    (mes.h > 0 ? `<div class="hs-split" title="Rodillo frente a exterior"><span style="width:${Math.round((mes.indoor / mes.h) * 100)}%"></span></div><span class="hs-sub">Rodillo ${fmtN(mes.indoor, 1)} h · Exterior ${fmtN(mes.outdoor, 1)} h</span>` : ''));
  const bestCard = card('hs-best', `<span class="hs-l">Mejores potencias · 3 meses</span>` +
    (hasB ? `<div class="hs-pw">${[[5, '5 s'], [60, '1 min'], [300, '5 min'], [1200, '20 min']].map(([k, l]) => `<span><b>${B[k] ? fmtN(B[k]) : '–'}</b><small>${l}</small></span>`).join('')}</div>`
      : `<p>Aparecen cuando tengas salidas o sesiones con potencia.</p>`));
  const streakCard = card('hs-racha', `<span class="hs-l">Racha</span><div class="hs-big"><b>${streak}</b><i>${streak === 1 ? 'semana' : 'semanas'}</i></div>` +
    `<span class="hs-sub">${streak ? 'seguidas con al menos una salida' : 'Sal esta semana y empieza una'}</span>`);
  const lastCard = card('hs-last', `<span class="hs-l">Última salida${lastSrc ? ` · <em class="hs-src ${lastSrc === 'Strava' ? 'st' : ''}">${lastSrc}</em>` : ''}</span>` +
    (last ? `<b class="hs-name">${esc(last.route || 'Salida')}</b><span class="hs-sub">${new Date(last.date).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })} · ${fmtN(last.km, 1)} km · ${hm(last.time)}${last.ascent ? ` · ${fmtN(last.ascent)} m` : ''}${last.avgP ? ` · ${fmtN(last.avgP)} W` : ''}</span>`
      : `<p>Todavía no hay ninguna.</p>`));
  return ftpCard + monthCard + bestCard + streakCard + lastCard;
}

// TENAX Live · web para espectadores. Muestra quién entrena ahora y, al elegir a alguien, su directo:
// el ciclista avanzando por su ruta en un mapa 3D (satélite + relieve real) con sus datos del rodillo.
// No hay vídeo: el ciclista emite datos ligeros una vez por segundo y aquí se reconstruye la vista.
// Mapa: MapLibre GL + satélite de Esri + relieve Terrarium (AWS Open Data). Nada de esto necesita claves.
import { TENAX_BRIDGE } from '../js/connect.js?v=119';
import { PlaceNamer } from '../js/places.js?v=126';

const LIVE_VERSION = 'v1.2'; // súbela en cada cambio de esta web: el botón «Actualizar» la compara con la publicada
const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const ownBridge = (() => { try { return JSON.parse(localStorage.getItem('rodillo3d.settings') || '{}').workerUrl || ''; } catch { return ''; } })();
const BRIDGE = (qs.get('b') || ownBridge || TENAX_BRIDGE || '').trim().replace(/\/+$/, '');
const WS = BRIDGE.replace(/^http/, 'ws') + '/live/ws';
const fmt1 = (n) => n.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmtT = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const SRC = { garmin: 'Garmin', traccar: 'Traccar', osmand: 'OsmAnd', gpslogger: 'GPSLogger', locus: 'Locus', gps: 'GPS' };
const srcName = (s) => (s ? SRC[s] || s.charAt(0).toUpperCase() + s.slice(1) : '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const jerseySvg = (k = {}) => `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M13 5l-9 6 4 9 4-2v18h16V18l4 2 4-9-9-6c-1 3-4 5-7 5s-6-2-7-5z" fill="${esc(k.m || '#4b5320')}" stroke="rgba(0,0,0,.35)" stroke-width="1.2"/><path d="M12 22h16v4H12z" fill="${esc(k.a || '#ff6a13')}"/></svg>`;

// ---------- conexión (reintenta sola) ----------
let sock = null, sockWatch = undefined, retry = 0, retryTimer = null;
function open(watch) {
  clearTimeout(retryTimer);
  if (sock) { const s = sock; sock = null; try { s.close(); } catch { /* ya */ } }
  sockWatch = watch;
  if (!BRIDGE) { $('conn').textContent = 'TENAX Live todavía no está en marcha (falta montar el puente).'; showEmpty(true); return; }
  const ws = new WebSocket(WS + '?role=viewer' + (watch ? '&id=' + encodeURIComponent(watch) : ''));
  sock = ws;
  ws.onopen = () => { retry = 0; $('conn').textContent = 'En directo · se actualiza sola'; };
  ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } onMsg(m); };
  ws.onclose = () => {
    if (sock !== ws) return;
    sock = null;
    $('conn').textContent = 'Reconectando…';
    if (watch) setState('off', 'Reconectando…');
    retryTimer = setTimeout(() => open(sockWatch), Math.min(20000, 1500 * 2 ** retry++));
  };
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !sock) open(sockWatch); });

function onMsg(m) {
  if (m.t === 'list') renderList(m.riders || []);
  else if (m.t === 'hello') startWatch(m);
  else if (m.t === 's') liveState(m);
  else if (m.t === 'trail') onTrail(m.pts || []);
  else if (m.t === 'off') offline('Ahora no está entrenando', 'Deja esta página abierta: el directo empezará solo cuando se suba al rodillo.');
  else if (m.t === 'end') offline('El entrenamiento ha terminado', 'Si vuelve a entrenar, el directo aparecerá aquí solo.');
}

// ---------- portada ----------
function showEmpty(on) { $('empty').hidden = !on; }
function renderList(riders) {
  showEmpty(!riders.length);
  $('riders').innerHTML = riders.map((r) => {
    const km = (r.d || 0) / 1000;
    return `<button class="rider" data-id="${esc(r.id)}">
      <span class="av" style="background:${esc(r.color || '#4b5320')}22">${jerseySvg({ m: r.color })}</span>
      <span><h3>${esc(r.name)}</h3><p>${r.mode === 'out' ? (r.src ? `Rodando en la calle · posición de su ${esc(srcName(r.src))}` : 'Rodando en la calle con GPS') : esc(r.route)}</p><p>${fmt1(km)}${r.mode === 'out' ? '' : ' de ' + fmt1((r.total || 0) / 1000)} km · ${fmtT(r.el)} ${r.viewers ? '· 👁 ' + r.viewers : ''}</p>
      <span class="chip ${r.pause ? 'p' : ''}"><i></i>${r.pause ? 'EN PAUSA' : 'EN DIRECTO'}</span> <span class="mode ${r.mode === 'out' ? 'out' : 'in'}">${r.mode === 'out' ? '📍 EXTERIOR' + (r.src ? ' · ' + esc(srcName(r.src)).toUpperCase() : '') : '🏠 TENAX INDOOR'}</span></span>
      ${r.mode === 'out' ? '' : `<span class="pw">${Math.round(r.p || 0)}<small>vatios</small></span>`}</button>`;
  }).join('');
}
$('riders').addEventListener('click', (e) => { const b = e.target.closest('.rider'); if (b) go(b.dataset.id); });

function go(id) {
  const u = new URL(location.href);
  if (id) u.searchParams.set('c', id); else u.searchParams.delete('c');
  history.pushState({ id }, '', u);
  route(id);
}
addEventListener('popstate', () => route(new URLSearchParams(location.search).get('c')));
$('back').onclick = () => go(null);

function route(id) {
  $('lobby').hidden = !!id;
  $('watch').hidden = !id;
  cur = null;
  stopDemo();
  if (id) { ensureMap(); resetWatch(); }
  if (id === 'demo') { open(null); startDemo(); } else open(id || null);
}
$('demo').onclick = () => go('demo');

// ---------- demostración (sin nadie emitiendo): un ciclista simulado en La Legión, Ronda ----------
let demoTimer = null;
function stopDemo() { clearInterval(demoTimer); demoTimer = null; }
async function startDemo() {
  const { parseGpx, buildRoute } = await import('../js/gpx.js?v=119');
  const g = parseGpx(await (await fetch('../samples/la-legion-ronda-2025.gpx')).text());
  const r = buildRoute(g.name || 'La Legión', g.pts);
  const k = Math.max(1, Math.round(Math.max(25, r.total / 2000) / r.step)), pts = [];
  for (let i = 0; i < r.n; i += k) pts.push([r.lat[i], r.lon[i], Math.round(r.ele[i]), i * r.step]);
  if (new URLSearchParams(location.search).get('c') !== 'demo') return;
  startWatch({ name: 'Demostración', kit: { m: '#4b5320', a: '#ff6a13' }, route: { name: r.name, total: r.total, pts } });
  setState('live demo-tag', 'DEMOSTRACIÓN');
  let d = 1500, el = 300, t = 0;
  const step = () => {
    const i = Math.min(r.n - 1, Math.round(d / r.step)), gr = r.grade[i];
    const p = Math.round(210 + gr * 14 + Math.sin(t / 7) * 15), v = Math.max(2.5, 9.5 - gr * 0.75);
    liveState({ d, p, hr: Math.round(128 + p / 9), cad: Math.round(88 - Math.max(0, gr) * 1.2), v, g: Math.round(gr * 10) / 10, el, pause: false });
    setState('live demo-tag', 'DEMOSTRACIÓN');
    d = (d + v) % r.total; el++; t++;
  };
  step(); demoTimer = setInterval(step, 1000);
}

// ---------- directo ----------
let map = null, marker = null, cur = null, cam = 'follow', shown = 0, last = null, lastAt = 0, bearing = 0, raf = 0;
function ensureMap() {
  if (map) return;
  map = new maplibregl.Map({
    container: 'map',
    style: {
      version: 8,
      sources: {
        sat: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19, attribution: 'Imágenes © Esri, Maxar, Earthstar Geographics' },
        dem: { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], tileSize: 256, encoding: 'terrarium', maxzoom: 14, attribution: 'Relieve: Mapzen/AWS Terrain Tiles' },
        route: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
        done: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      },
      layers: [
        { id: 'sat', type: 'raster', source: 'sat' },
        { id: 'route-casing', type: 'line', source: 'route', paint: { 'line-color': '#fff', 'line-width': 7, 'line-opacity': 0.85 }, layout: { 'line-join': 'round', 'line-cap': 'round' } },
        { id: 'route', type: 'line', source: 'route', paint: { 'line-color': '#ff6a13', 'line-width': 4 }, layout: { 'line-join': 'round', 'line-cap': 'round' } },
        { id: 'done', type: 'line', source: 'done', paint: { 'line-color': '#4b5320', 'line-width': 4 }, layout: { 'line-join': 'round', 'line-cap': 'round' } },
      ],
      terrain: { source: 'dem', exaggeration: 1.25 },
      sky: { 'sky-color': '#9cc7ea', 'horizon-color': '#e8eef2', 'sky-horizon-blend': 0.6, 'fog-color': '#dfe6ea', 'horizon-fog-blend': 0.6 },
    },
    center: [-4, 40], zoom: 5, pitch: 0, maxPitch: 80, attributionControl: false,
  });
  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
  map.once('idle', () => document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  map.on('dragstart', () => { if (cam !== 'all') setCam('free'); });
  const el = document.createElement('div');
  el.innerHTML = '<div class="rmark"></div><div class="rlabel"></div>';
  marker = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([0, 0]);
}
function resetWatch() {
  shown = 0; last = null; cur = null;
  $('w-name').textContent = 'Conectando…'; $('w-route').textContent = ''; $('w-jersey').innerHTML = '';
  for (const k of ['p', 'hr', 'v', 'cad', 'g', 'el']) $('t-' + k).textContent = '–';
  $('msg').hidden = true;
  marker?.remove();
  setState('off', 'Conectando…');
}

function setState(kind, text) {
  const s = $('w-state');
  s.className = 'wstate' + (kind === 'live' ? '' : ' ' + kind);
  s.querySelector('span').innerHTML = esc(text);
}

function offline(title, txt) {
  setState('off', 'SIN DIRECTO');
  $('msg').innerHTML = `<b>${esc(title)}</b>${esc(txt)}`;
  $('msg').hidden = false;
  if (!cur) $('w-name').textContent = 'Canal TENAX Live';
  marker?.remove();
}

function startWatch(m) {
  const out = m.mode === 'out';
  const pts = out ? (cur?.id === m.id && cur.out ? cur.pts : []) : m.route?.pts || [];
  cur = { ...m, out, pts, total: out ? 0 : m.route.total };
  document.title = `${m.name} en directo · TENAX Live`;
  $('w-name').textContent = m.name;
  $('w-route').textContent = out ? `Salida en exterior · ${m.src ? 'posición de su ' + srcName(m.src) : 'posición GPS real'}` : m.route.name + ' · ' + fmt1(m.route.total / 1000) + ' km';
  $('w-mode').textContent = out ? '📍 EXTERIOR' + (m.src ? ' · ' + srcName(m.src).toUpperCase() : '') : '🏠 TENAX INDOOR';
  $('w-mode').className = 'wmode ' + (out ? 'out' : 'in');
  $('watch').classList.toggle('out', out);
  $('l-g').textContent = out ? 'Altitud' : 'Pendiente';
  $('u-g').textContent = out ? 'm' : '%';
  $('tot-wrap').hidden = out;
  $('w-jersey').innerHTML = jerseySvg(m.kit);
  $('t-tot').textContent = fmt1(m.route.total / 1000);
  $('msg').hidden = true;
  setState('live', 'EN DIRECTO');
  marker.getElement().querySelector('.rmark').style.background = m.kit?.m || '#4b5320';
  marker.getElement().querySelector('.rmark').innerHTML = jerseySvg({ m: '#ffffff', a: m.kit?.a });
  marker.getElement().querySelector('.rlabel').textContent = m.name;
  if (!out) marker.addTo(map); else marker.remove();
  lastDone = -1; routeSet = false; nameBase = null; nameAt = 0; shownPlace = ''; $('place').hidden = true;
  const b = new maplibregl.LngLatBounds(); for (const p of pts) b.extend([p[1], p[0]]);
  if (pts.length && !out) map.fitBounds(b, { padding: 60, duration: 0 });
  drawProfile();
  if (!raf) raf = requestAnimationFrame(loop);
}

function liveState(s) {
  if (!cur) return;
  const now = performance.now();
  if (cur.out) {
    if (s.lat != null) addTrail([s.lat, s.lon, s.alt, s.d], 5);
    privacy(!!s.hid);
  }
  if (!last || Math.abs(s.d - shown) > 300) shown = s.d; // primera vez o salto grande
  last = s; lastAt = now;
  $('t-p').textContent = cur.out && !s.p ? '–' : Math.round(s.p);
  $('t-hr').textContent = s.hr ? Math.round(s.hr) : '–';
  $('t-v').textContent = fmt1(s.v * 3.6);
  $('t-cad').textContent = s.cad ? Math.round(s.cad) : '–';
  $('t-g').textContent = cur.out ? (s.alt != null ? Math.round(s.alt) : '–') : fmt1(s.g);
  $('t-el').textContent = fmtT(s.el);
  setState(s.pause ? 'pause' : 'live', s.pause ? 'EN PAUSA' : 'EN DIRECTO');
}

// ---------- exterior: el recorrido se va dibujando con las posiciones GPS ----------
function addTrail(q, minStep) {
  const p = cur.pts, lp = p[p.length - 1];
  if (lp && q[3] - lp[3] < minStep) return;
  if (lp && q[3] < lp[3]) return;
  p.push(q);
  routeSet = false; // se redibuja en el siguiente fotograma
}
function onTrail(pts) {
  if (!cur?.out) return;
  const known = cur.pts.length ? cur.pts[0][3] : Infinity;
  const older = pts.filter((q) => q[3] < known);
  cur.pts = older.concat(cur.pts);
  routeSet = false;
  if (cur.pts.length && !last) { shown = cur.pts[cur.pts.length - 1][3]; }
}
function privacy(on) {
  cur.hid = on;
  if (on) { marker.remove(); $('msg').innerHTML = '<b>Zona privada</b>Cerca de su punto de salida no se muestra la posición.'; $('msg').hidden = false; }
  else if ($('msg').textContent.startsWith('Zona privada')) $('msg').hidden = true;
}

// ---------- calle y población por donde va (mismas teselas de OpenStreetMap que la app) ----------
// Rodillo: la ruta entera se conoce. Exterior: se usa el último tramo del recorrido y se renueva cada pocos segundos.
const namer = new PlaceNamer();
let nameBase = null, nameAt = 0, shownPlace = '';
function resample(pts) { // [lat, lon, ele, d] → ruta cada 10 m como la de la app
  const d0 = pts[0][3], total = Math.max(0, pts[pts.length - 1][3] - d0), n = Math.floor(total / 10) + 1;
  const lat = new Float64Array(n), lon = new Float64Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    const d = d0 + i * 10;
    while (j < pts.length - 2 && pts[j + 1][3] < d) j++;
    const a = pts[j], b = pts[Math.min(j + 1, pts.length - 1)], t = b[3] > a[3] ? Math.min(1, (d - a[3]) / (b[3] - a[3])) : 0;
    lat[i] = a[0] + (b[0] - a[0]) * t; lon[i] = a[1] + (b[1] - a[1]) * t;
  }
  return { n, step: 10, lat, lon, total, d0 };
}
function updatePlace(d, hidden, now) {
  const tag = $('place');
  if (!cur?.pts.length || hidden) { tag.hidden = true; return; }
  if (cur.out ? now - nameAt > 8000 : !nameBase) {
    nameAt = now;
    const src = cur.out ? cur.pts.filter((q) => q[3] >= d - 400) : cur.pts;
    if (src.length) { nameBase = resample(src.length ? src : cur.pts.slice(-1)); namer.setRoute(nameBase); }
  }
  if (!nameBase) return;
  const rel = Math.max(0, Math.min(nameBase.total, d - nameBase.d0)), i = Math.round(rel / 10);
  const pr = namer.parts(rel);
  if (!pr || namer.street?.[i] == null) return; // aún cargando: se queda el nombre anterior
  const txt = pr.street + '|' + pr.town;
  if (txt === shownPlace) return;
  shownPlace = txt;
  $('pl-street').textContent = pr.street || pr.town || '';
  $('pl-town').textContent = pr.street ? pr.town : '';
  tag.hidden = !(pr.street || pr.town);
  tag.classList.remove('pop'); void tag.offsetWidth; tag.classList.add('pop');
}

// La línea se pone en cuanto el estilo del mapa está listo (el evento «load» no llega mientras la cámara se mueve)
let routeSet = false;
function setRouteLine() {
  if (!map.getSource('route')) return;
  routeSet = true;
  map.getSource('route').setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: cur.pts.map((p) => [p[1], p[0]]) } });
  lastDone = -1;
}

// Punto de la ruta a una distancia (los puntos llevan [lat, lon, ele, d])
function at(d) {
  const p = cur.pts;
  if (!p.length) return null;
  if (d <= p[0][3]) return { lat: p[0][0], lon: p[0][1], ele: p[0][2], i: 0, hidden: !!cur.route.hide && d < p[0][3] };
  if (d >= p[p.length - 1][3]) { const q = p[p.length - 1]; return { lat: q[0], lon: q[1], ele: q[2], i: p.length - 1, hidden: !!cur.route.hide && d > q[3] }; }
  let lo = 0, hi = p.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (p[mid][3] <= d) lo = mid; else hi = mid; }
  const a = p[lo], b = p[hi], t = (d - a[3]) / (b[3] - a[3] || 1);
  return { lat: a[0] + (b[0] - a[0]) * t, lon: a[1] + (b[1] - a[1]) * t, ele: a[2] == null || b[2] == null ? null : a[2] + (b[2] - a[2]) * t, i: lo };
}
const heading = (a, b) => (Math.atan2((b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 180) / Math.PI;

// El ciclista se centra en la parte del mapa que no tapan la barra de arriba y el panel de datos
function viewPad() {
  const pr = $('watch').querySelector('.panel').getBoundingClientRect(), side = pr.top < 80;
  document.documentElement.style.setProperty('--ph', (side ? 0 : Math.max(0, innerHeight - pr.top)) + 'px');
  return side ? { top: 60, bottom: 0, left: 0, right: pr.width } : { top: 80, bottom: Math.max(0, innerHeight - pr.top), left: 0, right: 0 };
}
let lastDone = -1, lastProf = 0;
function loop(now) {
  raf = requestAnimationFrame(loop);
  if (!cur || $('watch').hidden) return;
  if (!routeSet) setRouteLine();
  if (!last) return;
  const gap = (now - (loop.t || 0)) / 1000, dt = Math.min(0.25, gap); loop.t = now;
  // Entre mensajes se avanza con la velocidad; se corrige suave hacia el dato real
  const target = last.d + (last.pause ? 0 : last.v * Math.min(3, (now - lastAt) / 1000));
  shown += (last.pause ? 0 : last.v * dt);
  shown += (target - shown) * Math.min(1, dt * 1.5);
  if (cur.out && cur.pts.length) shown = Math.min(shown, cur.pts[cur.pts.length - 1][3]); // fuera no se adivina por dónde irá
  const p = at(shown);
  if (!p) return;
  if (cur.out) p.hidden = cur.hid;
  if (cur.out && p.hidden) marker.remove();
  else if (p.hidden) { marker.remove(); $('msg').innerHTML = '<b>Zona privada</b>El inicio y el final de la ruta no se muestran.'; $('msg').hidden = false; }
  else { if (!marker._map) marker.addTo(map); if ($('msg').textContent.startsWith('Zona privada')) $('msg').hidden = true; marker.setLngLat([p.lon, p.lat]); }
  const ahead = at(shown + (cur.out ? 0 : 60)), back = at(Math.max(0, shown - (cur.out ? 40 : 20)));
  if (ahead && back && !p.hidden) {
    let h = heading(back, ahead), dh = ((h - bearing + 540) % 360) - 180;
    bearing = (bearing + dh * (gap > 1 ? 1 : Math.min(1, dt * 1.2)) + 360) % 360; // tras una pausa larga (pestaña oculta), sin arrastre
    const padding = viewPad();
    if (cam === 'follow') map.jumpTo({ center: [p.lon, p.lat], bearing, pitch: 62, zoom: 16.2, padding });
    else if (cam === 'side') map.jumpTo({ center: [p.lon, p.lat], bearing: (bearing + 90) % 360, pitch: 70, zoom: 16.6, padding });
  }
  $('t-d').textContent = fmt1((cur.out ? last.d : Math.min(shown, cur.total)) / 1000);
  $('t-ele').textContent = p.ele == null || Number.isNaN(p.ele) ? '–' : Math.round(p.ele);
  if (!cur.out && p.i !== lastDone && map.getSource('done')) {
    lastDone = p.i;
    map.getSource('done').setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: cur.pts.slice(0, p.i + 1).map((q) => [q[1], q[0]]).concat([[p.lon, p.lat]]) } });
  }
  if (now - lastProf > 500) { lastProf = now; drawProfile(); updatePlace(cur.out ? last.d : shown, !!p.hidden, now); }
}

function setCam(c) {
  cam = c;
  for (const b of document.querySelectorAll('.camsw button')) b.classList.toggle('on', b.dataset.cam === c);
  if (c === 'all' && cur?.pts.length) {
    const b = new maplibregl.LngLatBounds(); for (const p of cur.pts) b.extend([p[1], p[0]]);
    { const v = viewPad(); map.fitBounds(b, { padding: { top: v.top + 30, bottom: v.bottom + 20, left: v.left + 30, right: v.right + 30 }, pitch: 0, bearing: 0, duration: 800 }); }
  }
}
document.querySelector('.camsw').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setCam(b.dataset.cam); });

function drawProfile() {
  const cv = $('profile');
  if (!cur?.pts.length) return;
  const r = devicePixelRatio || 1, w = cv.clientWidth * r, h = cv.clientHeight * r;
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const g = cv.getContext('2d'), p = cur.pts, tot = cur.total || p[p.length - 1][3] || 1;
  let lo = Infinity, hi = -Infinity; for (const q of p) { if (q[2] == null) continue; lo = Math.min(lo, q[2]); hi = Math.max(hi, q[2]); }
  if (lo === Infinity) { cv.getContext('2d').clearRect(0, 0, w, h); return; } // sin altitud (GPS sin altura)
  const span = Math.max(40, hi - lo), X = (d) => (d / tot) * w, Y = (e) => h - 3 * r - ((e - lo) / span) * (h - 8 * r);
  g.clearRect(0, 0, w, h);
  const path = (upTo) => { g.beginPath(); g.moveTo(X(p[0][3]), h); for (const q of p) { if (q[3] > upTo) break; if (q[2] != null) g.lineTo(X(q[3]), Y(q[2])); } };
  path(Infinity); g.lineTo(X(p[p.length - 1][3]), h); g.closePath(); g.fillStyle = 'rgba(255,255,255,.22)'; g.fill();
  const d = cur.out ? tot : Math.min(shown, tot), here = at(d);
  path(d); if (here?.ele != null) g.lineTo(X(d), Y(here.ele)); g.lineTo(X(d), h); g.closePath(); g.fillStyle = 'rgba(255,106,19,.85)'; g.fill();
  if (here?.ele != null) { g.fillStyle = '#fff'; g.beginPath(); g.arc(X(d), Y(here.ele), 4 * r, 0, 7); g.fill(); }
}
addEventListener('resize', () => drawProfile());

window.tenaxLive = { get map() { return map; }, get state() { return { bearing, shown, cam, here: cur && at(shown), ahead: cur && at(shown + 60), back: cur && at(shown - 20) }; } }; // para diagnóstico
// ---------- botón «Actualizar» (como el de TENAX Indoor) ----------
// Mira la versión publicada, vuelve a descargar sin caché la página y sus archivos, y recarga. No toca datos.
const RE_VER = /LIVE_VERSION\s*=\s*['"](v?[\d.]+)['"]/;
const vnum = (v) => String(v || '').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
const newer = (a, b) => { const x = vnum(a), y = vnum(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; } return false; };
async function checkUpdate() {
  try {
    const r = await fetch('directo.js?chk=' + Date.now(), { cache: 'no-store' });
    const last = RE_VER.exec(await r.text())?.[1];
    const up = last && newer(last, LIVE_VERSION);
    $('upd').classList.toggle('new', !!up); $('upd2').classList.toggle('new', !!up);
    $('upd-tx').textContent = up ? 'Nueva versión' : 'Actualizar';
    $('upd-info').textContent = up ? `· ya está la ${last}, pulsa «Nueva versión»` : '· al día';
  } catch { $('upd-info').textContent = ''; }
}
async function refetch(url, seen) {
  const u = new URL(url, location.href);
  if (u.origin !== location.origin || seen.has(u.href)) return;
  seen.add(u.href);
  let r; try { r = await fetch(u.href, { cache: 'reload' }); } catch { return; }
  if (!r.ok || !/\.(m?js|html?)$|\/$/.test(u.pathname)) return;
  const txt = await r.text(), refs = new Set();
  const re = /\.html?$|\/$/.test(u.pathname) ? /(?:src|href)\s*=\s*["']([^"'#]+\.(?:js|css)(?:\?[^"']*)?)["']/g : /(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"']+)["']/g;
  for (const m of txt.matchAll(re)) refs.add(m[1]);
  await Promise.all([...refs].map((p) => refetch(new URL(p, u.href).href, seen)));
}
$('upd').onclick = $('upd2').onclick = async () => {
  $('upd').disabled = $('upd2').disabled = true; $('upd-tx').textContent = 'Actualizando…';
  try {
    if (window.caches) for (const k of await caches.keys()) await caches.delete(k);
    const page = new URL(location.href); page.search = ''; page.hash = '';
    await refetch(page.href, new Set());
  } catch { /* se recarga igualmente */ }
  try { sessionStorage.setItem('tenax.live.upd', LIVE_VERSION); } catch { /* privado */ }
  const u = new URL(location.href); u.searchParams.set('upd', Date.now().toString(36));
  location.replace(u.href);
};
$('live-ver').textContent = LIVE_VERSION;
if (qs.has('upd')) { // vuelta de una actualización: dirección limpia y aviso
  const u = new URL(location.href); u.searchParams.delete('upd'); history.replaceState(history.state, '', u.pathname + u.search);
  let from = ''; try { from = sessionStorage.getItem('tenax.live.upd') || ''; sessionStorage.removeItem('tenax.live.upd'); } catch { /* nada */ }
  const t = document.createElement('div'); t.className = 'upd-toast';
  t.textContent = from && from !== LIVE_VERSION ? `TENAX Live actualizada de ${from} a ${LIVE_VERSION}` : `TENAX Live al día (${LIVE_VERSION})`;
  document.body.appendChild(t); setTimeout(() => t.remove(), 4500);
}
setTimeout(checkUpdate, 1500);
setInterval(checkUpdate, 30 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });

route(qs.get('c'));

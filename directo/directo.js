// TENAX Live · web para espectadores. Muestra quién entrena ahora y, al elegir a alguien, su directo:
// el ciclista avanzando por su ruta en un mapa 3D (satélite + relieve real) con sus datos del rodillo.
// No hay vídeo: el ciclista emite datos ligeros una vez por segundo y aquí se reconstruye la vista.
// Mapa: MapLibre GL + satélite de Esri + relieve Terrarium (AWS Open Data). Nada de esto necesita claves.
import { TENAX_BRIDGE } from '../js/connect.js?v=145';
import { PlaceNamer } from '../js/places.js?v=126';
import { initChat } from './chat.js?v=5';
import { flagImg } from '../js/flags.js?v=204';
import { PLANETS, PLANET_ROUTES, loadPlanetWindow, planetMap } from '../js/planets.js?v=190';

const LIVE_VERSION = 'v2.15'; // súbela en cada cambio de esta web: el botón «Actualizar» la compara con la publicada
const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const ownBridge = (() => { try { return JSON.parse(localStorage.getItem('rodillo3d.settings') || '{}').workerUrl || ''; } catch { return ''; } })();
const BRIDGE = (qs.get('b') || ownBridge || TENAX_BRIDGE || '').trim().replace(/\/+$/, '');
const WS = BRIDGE.replace(/^http/, 'ws') + '/live/ws';
// Carrera = con dorsal u hora de salida; sin ninguno de los dos es un entrenamiento (salida libre siguiendo un track)
const raceTag = (rc) => (rc?.bib || rc?.start ? '🏁 CARRERA' : 'ENTRENAMIENTO');
const fmt1 = (n) => n.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmtT = (s) => { s = Math.max(0, Math.round(+s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const SRC = { garmin: 'Garmin', traccar: 'Traccar', osmand: 'OsmAnd', gpslogger: 'GPSLogger', locus: 'Locus', gps: 'GPS' };
const srcName = (s) => (s ? SRC[s] || s.charAt(0).toUpperCase() + s.slice(1) : '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const jerseySvg = (k) => { k = k || {}; return `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M13 5l-9 6 4 9 4-2v18h16V18l4 2 4-9-9-6c-1 3-4 5-7 5s-6-2-7-5z" fill="${esc(k.m || '#4b5320')}" stroke="rgba(0,0,0,.35)" stroke-width="1.2"/><path d="M12 22h16v4H12z" fill="${esc(k.a || '#ff6a13')}"/></svg>`; }; // sin maillot (reloj/GPS sin app) no debe romper la página

// ---------- conexión (reintenta sola) ----------
let sock = null, sockWatch = undefined, retry = 0, retryTimer = null;
function open(watch) {
  clearTimeout(retryTimer);
  if (sock) { const s = sock; sock = null; try { s.close(); } catch { /* ya */ } }
  sockWatch = watch;
  if (!BRIDGE) { $('conn').textContent = 'TENAX Live todavía no está en marcha (falta montar el puente).'; showEmpty(true); return; }
  const ws = new WebSocket(WS + '?role=viewer' + (watch ? '&id=' + encodeURIComponent(watch) : ''));
  sock = ws;
  ws.onopen = () => { retry = 0; $('conn').textContent = 'En directo · se actualiza sola'; if (watch) cmt.conn(true); };
  ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } onMsg(m); };
  ws.onclose = () => {
    if (sock !== ws) return;
    sock = null;
    $('conn').textContent = 'Reconectando…';
    if (watch) { setState('off', 'Reconectando…'); cmt.conn(false); }
    retryTimer = setTimeout(() => open(sockWatch), Math.min(20000, 1500 * 2 ** retry++));
  };
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !sock) open(sockWatch); });

function onMsg(m) {
  if (m.t === 'list') renderList(m.riders || []);
  else if (m.t === 'hello') startWatch(m);
  else if (m.t === 's') liveState(m);
  else if (m.t === 'trail') onTrail(m.pts || []);
  else if (m.t === 'cheer') { cheerFx(m.name, m.k); chat.cheer(m); cmt.cheer(); }
  else if (m.t === 'chat') chat.msg(m);
  else if (m.t === 'chatlog') chat.log(m);
  else if (m.t === 'chatno') chat.no(m);
  else if (m.t === 'chatmod') chat.mod(m);
  else if (m.t === 'off') { cmt.reset(); offline('Ahora no está entrenando', 'Deja esta página abierta: el directo empezará solo cuando se suba al rodillo.'); }
  else if (m.t === 'end') { cmt.end(); offline('El entrenamiento ha terminado', 'Si vuelve a entrenar, el directo aparecerá aquí solo.'); }
}

// ---------- portada ----------
function showEmpty(on) { $('empty').hidden = !on; }
function renderList(riders) {
  showEmpty(!riders.length);
  $('riders').innerHTML = riders.map((r) => {
    const km = (r.d || 0) / 1000, rc = r.race;
    const what = rc ? `🏁 ${esc(rc.event || r.route)}` : r.mode === 'out' ? (r.src ? `Rodando en la calle · posición de su ${esc(srcName(r.src))}` : 'Rodando en la calle con GPS') : esc(r.route);
    const dist = rc ? `km ${fmt1((r.rd || 0) / 1000)} de ${fmt1((r.total || 0) / 1000)} · quedan ${fmt1(Math.max(0, (r.total || 0) - (r.rd || 0)) / 1000)} km`
      : `${fmt1(km)}${r.mode === 'out' ? '' : ' de ' + fmt1((r.total || 0) / 1000)} km`;
    return `<button class="rider" data-id="${esc(r.id)}">
      <span class="av" style="background:${esc(r.color || '#4b5320')}22">${jerseySvg({ m: r.color })}</span>
      <span><h3>${esc(r.name)}${rc?.bib ? `<span class="bib">${esc(rc.bib)}</span>` : ''}</h3><p>${what}</p><p>${dist} · ${fmtT(r.el)} ${r.viewers ? '· 👁 ' + r.viewers : ''}</p>
      <span class="chip ${r.pause ? 'p' : ''}"><i></i>${r.pause ? 'EN PAUSA' : 'EN DIRECTO'}</span> <span class="mode ${rc ? 'race' : r.mode === 'out' ? 'out' : 'in'}">${rc ? raceTag(rc) + (r.src ? ' · ' + esc(srcName(r.src)).toUpperCase() : '') : r.mode === 'out' ? '📍 EXTERIOR' + (r.src ? ' · ' + esc(srcName(r.src)).toUpperCase() : '') : '🏠 TENAX INDOOR'}</span></span>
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
  if (id === 'demo' || id === 'demo-carrera' || id === 'demo-luna') { open(null); startDemo(id === 'demo-carrera', id === 'demo-luna'); } else open(id || null);
}
$('demo').onclick = () => go('demo');
$('demo-race').onclick = () => go('demo-carrera');

// ---------- chat del directo (chat.js): lo ven todos y queda guardado para el ciclista ----------
const chat = initChat({ $, send: (o) => { if (sock?.readyState !== 1) return false; sock.send(JSON.stringify(o)); return true; }, demo: () => !!demoTimer });

// ---------- comentarista (comenta-ui.js): cuenta el directo con frases; todas sus llamadas van protegidas ----------
// Se carga aparte y después: si su archivo no llegara o fallara, el directo funciona igual, solo que sin comentarista.
const cmtIdle = { start() {}, sample() {}, place() {}, cheer() {}, conn() {}, end() {}, reset() {} };
let cmt = cmtIdle, cmtInfo = null;
import('./comenta-ui.js?v=10').then((m) => { cmt = m.initComenta({ $ }) || cmtIdle; if (cmtInfo && cur) cmt.start(cmtInfo); }).catch((e) => console.warn('Comentarista no disponible', e));

// ---------- ánimos: llegan al directo de todos y, con el campo de datos TENAX, le vibra el reloj ----------
const CHEER_KEY = 'tenax.live.name';
try { $('cheer-name').value = localStorage.getItem(CHEER_KEY) || ''; } catch { /* sin almacenamiento */ }
$('cheer-name').onchange = () => { try { localStorage.setItem(CHEER_KEY, $('cheer-name').value.trim()); } catch { /* nada */ } };
// Mensajes cortos (lista cerrada: solo viaja el número; el reloj tiene la misma lista)
const CHEERS = ['¡Ánimo!', '¡Suerte!', '¡Ya lo tienes!', '¡Qué animal!', '¡Increíble!', '¡Tiempazo!', '¡Vas bien!', '¡Vamos!', '¡A tope!', '¡Disfruta!'];
function cheerFx(name, k) {
  const d = document.createElement('div');
  d.textContent = `💪 ${CHEERS[k] || CHEERS[0]}${name ? ' · ' + name : ''}`;
  $('cheer-fx').append(d);
  setTimeout(() => d.remove(), 4600);
  while ($('cheer-fx').children.length > 3) $('cheer-fx').firstChild.remove();
}
$('cheer-list').innerHTML = CHEERS.map((t, k) => `<button type="button" data-k="${k}">${esc(t)}</button>`).join('');
$('cheer-list').prepend($('cheer-name')); // el nombre va dentro del desplegable: menos cosas encima del mapa
$('cheer-btn').onclick = () => { const l = $('cheer-list'); l.hidden = !l.hidden; $('cheer-btn').setAttribute('aria-expanded', String(!l.hidden)); };
$('cheer-list').onclick = (e) => {
  const k = +e.target.closest('button[data-k]')?.dataset.k;
  if (!Number.isInteger(k)) return;
  const name = $('cheer-name').value.trim().slice(0, 16), b = $('cheer-btn');
  try { localStorage.setItem(CHEER_KEY, name); } catch { /* nada */ }
  if (demoTimer) { cheerFx(name, k); cmt.cheer(); } // en la demostración no hay nadie a quien mandárselo
  else if (sock?.readyState === 1) sock.send(JSON.stringify({ t: 'cheer', name, k }));
  else return;
  $('cheer-list').hidden = true;
  let n = 10; const tx = b.querySelector('.t'); b.disabled = true; b.classList.add('busy'); tx.textContent = ' ' + n;
  const t = setInterval(() => { if (--n <= 0) { clearInterval(t); b.disabled = false; b.classList.remove('busy'); tx.textContent = ' ¡Ánimo!'; } else tx.textContent = ' ' + n; }, 1000);
};

// ---------- demostración (sin nadie emitiendo): un ciclista simulado en La Legión, Ronda ----------
let demoTimer = null;
function stopDemo() { clearInterval(demoTimer); demoTimer = null; }
async function startDemo(race, luna) {
  const { parseGpx, buildRoute } = await import('../js/gpx.js?v=119');
  // ?c=demo-luna: la misma demostración en el Mar de la Tranquilidad (ver «Marte y la Luna» más abajo)
  const g = parseGpx(await (await fetch(luna ? '../samples/planet-tranquilidad.gpx?v=190' : '../samples/la-legion-ronda-2025.gpx')).text());
  const kp = luna ? PLANETS.moon.k : 1;
  for (const p of g.pts) { p.lat *= kp; p.lon *= kp; }
  const r = buildRoute(luna ? 'Luna · ' + g.name : g.name || 'La Legión', g.pts);
  const k = Math.max(1, Math.round(Math.max(25, r.total / 2000) / r.step)), pts = [];
  for (let i = 0; i < r.n; i += k) pts.push([r.lat[i] / kp, r.lon[i] / kp, Math.round(r.ele[i]), i * r.step]);
  if (new URLSearchParams(location.search).get('c') !== (race ? 'demo-carrera' : luna ? 'demo-luna' : 'demo')) return;
  const SIMX = Math.max(1, Math.min(30, Math.round(+qs.get('x') || 1)));
  const sim0 = Date.now() / 1000; let simT = 0; // reloj del comentarista en la demostración (acelerable)
  const sim = { simClock: () => sim0 + simT, simRate: SIMX };
  if (race) startWatch({ mode: 'out', src: 'garmin', name: 'Demostración', kit: { m: '#4b5320', a: '#ff6a13' }, route: { name: r.name, total: r.total, pts }, race: { event: 'Marcha de Ronda (demostración)', bib: '127', start: SIMX > 1 ? 0 : Date.now() - 3300e3 }, ...sim });
  else startWatch({ name: 'Demostración', kit: { m: '#4b5320', a: '#ff6a13' }, route: { name: r.name, total: r.total, pts }, ...sim });
  setState('live demo-tag', 'DEMOSTRACIÓN');
  // La demostración también enseña al comentarista: el ciclista simulado cambia de ritmo y hace alguna parada.
  // La carrera empieza poco antes de Arriate y de la primera subida larga. Con &x=10 en la dirección va 10 veces más rápido.
  let d = race ? 21400 : 1500, el = race ? 3300 : 300, t = 0, halt = 0, nextHalt = el + (race ? 400 : 260);
  const step = () => {
    simT += SIMX;
    const i = Math.min(r.n - 1, Math.round(d / r.step)), gr = r.grade[i];
    if (halt <= 0 && el >= nextHalt) { halt = race ? 130 : 50; nextHalt = el + 1100; }
    if (halt > 0) { // parada: en carrera es lo que se ve cuando deja de llegar la posición
      halt -= SIMX; el += race ? SIMX : 0; t++;
      liveState(race ? { d: d + 180, rd: d, p: 0, hr: 0, cad: 0, v: 0, g: 0, el, pause: true, lat: r.lat[i], lon: r.lon[i], alt: Math.round(r.ele[i]) } : { d, p: 0, hr: 112, cad: 0, v: 0, g: Math.round(gr * 10) / 10, el, pause: true });
      setState('live demo-tag', 'DEMOSTRACIÓN');
      return;
    }
    const mood = 1 + 0.2 * Math.sin(el / 240) + (Math.sin(el / 95) > 0.93 ? 0.25 : 0);
    const p = Math.round((210 + gr * 14 + Math.sin(t / 7) * 15) * mood), v = Math.min(16, Math.max(2.5, 9.5 - gr * 0.75) * mood);
    const g = Math.round(gr * 10) / 10;
    liveState(race ? { d: d + 180, rd: d, p, hr: Math.round(128 + p / 9), cad: Math.round(88 - Math.max(0, gr) * 1.2), v, g: 0, el, pause: false, lat: r.lat[i], lon: r.lon[i], alt: Math.round(r.ele[i]) }
      : { d, p, hr: Math.round(128 + p / 9), cad: Math.round(88 - Math.max(0, gr) * 1.2), v, g, el, pause: false });
    setState('live demo-tag', 'DEMOSTRACIÓN');
    d = (d + v * SIMX) % r.total; el += SIMX; t++;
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
  // en el móvil los créditos del mapa quedan como un ⓘ pequeño (se abren al tocarlo), sin tapar nada
  if (innerWidth <= 600) setTimeout(() => document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'), 1200);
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
  $('race').hidden = true; $('w-bib').hidden = true; $('watch').classList.remove('racing');
  $('cheer').hidden = true; chat.show(false); chat.reset(); cmt.reset(); cmtInfo = null;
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
  $('cheer').hidden = true; chat.show(false);
  $('msg').innerHTML = `<b>${esc(title)}</b>${esc(txt)}`;
  $('msg').hidden = false;
  if (!cur) $('w-name').textContent = 'Canal TENAX Live';
  marker?.remove();
}

function startWatch(m) {
  // Carrera o evento: es exterior, pero con el track entero; se ve como en el rodillo (posición sobre el recorrido)
  const race = m.mode === 'out' && m.race && m.route?.pts?.length > 1 ? m.race : null;
  const out = m.mode === 'out' && !race;
  const pts = out ? (cur?.id === m.id && cur.out ? cur.pts : []) : m.route?.pts || [];
  cur = { ...m, out, race, pts, total: out ? 0 : m.route.total };
  document.title = `${m.name}${race?.bib ? ' (' + race.bib + ')' : ''} en directo · TENAX Live`;
  $('w-name').textContent = m.name;
  $('w-bib').hidden = !race?.bib; $('w-bib').textContent = race?.bib || '';
  $('w-route').textContent = race ? `${race.event || m.route.name} · ${fmt1(m.route.total / 1000)} km`
    : out ? `Salida en exterior · ${m.src ? 'posición de su ' + srcName(m.src) : 'posición GPS real'}` : m.route.name + ' · ' + fmt1(m.route.total / 1000) + ' km';
  const srcTx = m.src ? ' · ' + srcName(m.src).toUpperCase() : '';
  $('w-mode').textContent = race ? raceTag(race) : out ? '📍 EXTERIOR' + srcTx : '🏠 TENAX INDOOR';
  $('w-mode').className = 'wmode ' + (race ? 'race' : out ? 'out' : 'in');
  $('watch').classList.toggle('out', out);
  $('watch').classList.toggle('racing', !!race);
  $('race').hidden = !race;
  if (race) raceSetup();
  setTiles(race ? 'race' : out ? 'out' : 'in');
  $('w-flag').innerHTML = /^[A-Z]{2}$/.test(m.kit?.cc || '') ? flagImg(m.kit.cc) : '';
  $('tot-wrap').hidden = out;
  $('w-jersey').innerHTML = jerseySvg(m.kit);
  $('t-tot').textContent = fmt1(m.route.total / 1000);
  $('msg').hidden = true;
  $('cheer').hidden = false; chat.show(true);
  setState('live', 'EN DIRECTO');
  marker.getElement().querySelector('.rmark').style.background = m.kit?.m || '#4b5320';
  marker.getElement().querySelector('.rmark').innerHTML = jerseySvg({ m: '#ffffff', a: m.kit?.a });
  marker.getElement().querySelector('.rlabel').textContent = m.name;
  if (!out) marker.addTo(map); else marker.remove();
  lastDone = -1; routeSet = false; nameBase = null; nameAt = 0; shownPlace = ''; $('place').hidden = true;
  cur.planet = planetOfRoute(m.route?.name);
  setPlanetMap(cur.planet);
  const b = new maplibregl.LngLatBounds(); for (const p of pts) b.extend([p[1], p[0]]);
  if (pts.length && !out) map.fitBounds(b, { padding: 60, duration: 0 });
  drawProfile();
  cmtInfo = { id: m.id || qs.get('c'), mode: race ? 'race' : out ? 'out' : 'in', name: m.name, routeName: m.route?.name, total: cur.total, pts: out ? [] : pts, race, planet: cur.planet ? (cur.planet.pl.id === 'moon' ? 'moon' : 'mars') : null, clock: m.simClock, rate: m.simRate };
  cmt.start(cmtInfo);
  if (!raf) raf = requestAnimationFrame(loop);
}

function liveState(s) {
  if (!cur) return;
  const now = performance.now();
  if (cur.race) { // la distancia que cuenta es la del recorrido; la pendiente, la del track donde está
    cur.offPos = s.off && s.lat != null ? [s.lat, s.lon] : null;
    s = { ...s, gd: s.d, d: s.rd ?? last?.d ?? 0 };
    s.g = gradeAt(s.d);
  }
  if (cur.out) {
    if (s.lat != null) addTrail([s.lat, s.lon, s.alt, s.d], 5);
    privacy(!!s.hid);
  }
  if (!last || Math.abs(s.d - shown) > 300) shown = s.d; // primera vez o salto grande
  last = s; lastAt = now;
  const street = cur.out || cur.race; // en la calle: posición del móvil (Traccar…) y, en carrera, el track
  $('t-p').textContent = street && !s.p ? '–' : Math.round(s.p);
  $('t-hr').textContent = s.hr ? Math.round(s.hr) : '–';
  $('t-v').textContent = fmt1(s.v * 3.6);
  $('t-cad').textContent = s.cad ? Math.round(s.cad) : '–';
  $('t-g').textContent = fmt1(s.g || 0);
  $('t-el').textContent = fmtT(raceEl(s.el || 0));
  if (street) {
    $('t-alt').textContent = s.alt != null ? Math.round(s.alt).toLocaleString('es-ES') : '–';
    $('t-bat').textContent = s.bat != null ? Math.round(s.bat) : '–';
    tileOn('t-bat', s.bat != null);
    // potencia, pulso y cadencia solo salen si de verdad llegan (un sensor o un reloj conectado)
    tileOn('t-p', s.p > 0); tileOn('t-hr', s.hr > 0); tileOn('t-cad', s.cad > 0);
    if (cur.out) {
      const gd = s.d || 0, el = s.el || 0;
      $('t-avg').textContent = el > 60 && gd > 300 ? fmt1((gd / el) * 3.6) : '–';
      $('t-up').textContent = Math.round(trailClimb()).toLocaleString('es-ES');
    }
    bigTiles();
  }
  miniUpdate();
  setState(s.pause ? 'pause' : 'live', s.pause ? 'EN PAUSA' : 'EN DIRECTO');
  cmt.sample({ d: s.d, v: s.v, g: s.g, el: raceEl(s.el || 0), pause: !!s.pause, p: s.p, hr: s.hr, cad: s.cad, alt: s.alt, bat: s.bat, off: !!(cur.race && s.off), hid: !!s.hid });
}

// ---------- exterior: el recorrido se va dibujando con las posiciones GPS ----------
function addTrail(q, minStep) {
  const p = cur.pts, lp = p[p.length - 1];
  if (lp && q[3] - lp[3] < minStep) return;
  if (lp && q[3] < lp[3]) return;
  p.push(q);
  routeSet = false; // se redibuja en el siguiente fotograma
}
// ---------- qué datos se enseñan según el directo ----------
// Rodillo: potencia, pulso, velocidad, cadencia, pendiente, tiempo. En la calle (móvil con Traccar o GPS): lo que da
// la posición (velocidad, altitud, subido, media, tiempo, batería del móvil) y, en carrera, lo que da el track.
const TILE_SETS = { in: ['t-p', 't-hr', 't-v', 't-cad', 't-g', 't-el'], race: ['t-v', 't-g', 't-el', 't-alt', 't-up'], out: ['t-v', 't-alt', 't-el', 't-up', 't-avg'] };
const tileOf = (id) => $(id).closest('.tile');
function tileOn(id, on) { const t = tileOf(id); if (t.hidden === on) { t.hidden = !on; } }
function bigTiles() { let n = 0; for (const t of document.querySelectorAll('#watch .tiles .tile')) if (!t.hidden) t.classList.toggle('big', n++ < 3); }
function setTiles(kind) {
  for (const t of document.querySelectorAll('#watch .tiles .tile')) t.hidden = !TILE_SETS[kind].includes(t.querySelector('b').id);
  for (const id of ['t-alt', 't-up', 't-avg', 't-bat']) $(id).textContent = '–';
  bigTiles();
  miniUpdate();
}
// Desnivel subido en una salida sin track: con las altitudes del GPS, contando solo subidas de más de 4 m (el GPS baila)
let climbMemo = { n: -1, up: 0 };
function trailClimb() {
  const p = cur?.pts || [];
  if (p.length === climbMemo.n) return climbMemo.up;
  let up = 0, ref = null;
  for (const q of p) { const e = q[2]; if (e == null || Number.isNaN(e)) continue; if (ref == null) ref = e; else if (e - ref >= 4) { up += e - ref; ref = e; } else if (ref - e >= 4) ref = e; }
  climbMemo = { n: p.length, up };
  return up;
}
// ---------- panel de datos plegable: en el móvil manda el mapa 3D; los datos, a un toque ----------
const MINI = { in: [['Potencia', 't-p', 'W'], ['Pulso', 't-hr', 'ppm'], ['Velocidad', 't-v', 'km/h']], race: [['Quedan', 'r-rem', 'km'], ['Llegada', 'r-eta', ''], ['Velocidad', 't-v', 'km/h']], out: [['Velocidad', 't-v', 'km/h'], ['Distancia', 't-d', 'km'], ['Tiempo', 't-el', '']] };
function miniUpdate() {
  const kind = cur?.race ? 'race' : cur?.out ? 'out' : 'in', m = $('mini');
  if (m.dataset.kind !== kind) { m.dataset.kind = kind; m.innerHTML = MINI[kind].map(([l, , u]) => `<div><small>${l}</small><b>–</b>${u ? `<em>${u}</em>` : ''}</div>`).join('') + '<span class="mini-more">Más datos ▴</span>'; }
  const bs = m.querySelectorAll('b');
  MINI[kind].forEach(([, id], i) => { const v = $(id).textContent; if (bs[i].textContent !== v) bs[i].textContent = v; });
}
function setPanel(min, save) {
  $('panel').classList.toggle('min', min);
  $('panel-tg').setAttribute('aria-expanded', String(!min));
  if (save) { try { localStorage.setItem('tenax.live.panel', min ? 'min' : 'full'); } catch { /* nada */ } }
  if (map) { try { viewPad(); } catch { /* aún sin mapa */ } }
}
$('panel-tg').onclick = () => setPanel(true, true);
$('mini').onclick = () => setPanel(false, true);
$('mini').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPanel(false, true); } };
{ let pref = ''; try { pref = localStorage.getItem('tenax.live.panel') || ''; } catch { /* nada */ }
  setPanel(pref ? pref === 'min' : Math.min(innerWidth, innerHeight) < 700, false); }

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
// ---------- Marte y la Luna ----------
// La app manda la ruta en coordenadas reales del planeta y con el planeta delante del nombre («Luna · …»).
// Entonces no se pone el satélite ni el relieve de la Tierra: el relieve sombreado del propio planeta.
function planetOfRoute(name) {
  const mt = /^(Marte|Luna) · (.*)$/.exec(name || '');
  if (!mt) return null;
  const pl = Object.values(PLANETS).find((p) => p.name === mt[1]);
  return pl ? { pl, r: PLANET_ROUTES.find((r) => r.planet === pl.id && r.name === mt[2]) || null } : null;
}
let planetShown = null;
function setPlanetMap(pr) {
  const apply = async () => {
    const key = pr ? pr.pl.id + (pr.r?.id || '') : null;
    if (key === planetShown) return;
    planetShown = key;
    map.setLayoutProperty('sat', 'visibility', pr ? 'none' : 'visible');
    map.setTerrain(pr ? null : { source: 'dem', exaggeration: 1.25 });
    try {
      map.setSky(pr ? (pr.pl.id === 'moon' ? { 'sky-color': '#000000', 'horizon-color': '#111216', 'fog-color': '#111216' } : { 'sky-color': pr.pl.sky.top, 'horizon-color': pr.pl.sky.bottom, 'fog-color': pr.pl.sky.fog })
        : { 'sky-color': '#9cc7ea', 'horizon-color': '#e8eef2', 'sky-horizon-blend': 0.6, 'fog-color': '#dfe6ea', 'horizon-fog-blend': 0.6 });
    } catch { /* versiones sin cielo */ }
    for (const id of ['planet', 'planet-bg', 'planet-credit']) if (map.getLayer(id)) map.removeLayer(id);
    for (const id of ['planet', 'planet-credit']) if (map.getSource(id)) map.removeSource(id);
    if (!pr) return;
    map.addLayer({ id: 'planet-bg', type: 'background', paint: { 'background-color': pr.pl.dark } }, 'route-casing');
    // la atribución del relieve del planeta (una capa vacía que solo lleva el crédito)
    map.addSource('planet-credit', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: pr.pl.credit });
    map.addLayer({ id: 'planet-credit', type: 'line', source: 'planet-credit' });
    if (!pr.r) return; // ruta importada: sin relieve recortado, fondo liso del color del planeta
    try {
      const w = await loadPlanetWindow(`../samples/planet-${pr.r.id}.dem.json?v=190`);
      const { canvas, bounds: [W, S, E, N] } = planetMap(pr.pl, w);
      if (planetShown !== key) return;
      map.addSource('planet', { type: 'image', url: canvas.toDataURL('image/jpeg', 0.88), coordinates: [[W, N], [E, N], [E, S], [W, S]] });
      map.addLayer({ id: 'planet', type: 'raster', source: 'planet' }, 'route-casing');
    } catch (e) { console.warn('Mapa del planeta', e); }
  };
  // el estilo puede no estar listo aún (y el evento «load» ya puede haber pasado): se reintenta hasta que lo esté
  const tryApply = () => (map.isStyleLoaded() ? apply().catch((e) => console.warn('Mapa del planeta', e)) : setTimeout(tryApply, 250));
  tryApply();
}

function updatePlace(d, hidden, now) {
  const tag = $('place');
  if (!cur?.pts.length || hidden || cur.planet) { tag.hidden = true; return; } // en otro planeta no hay calles ni pueblos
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
  cmt.place(pr.town, pr.street);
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
  const ph = side ? 0 : Math.max(0, innerHeight - pr.top);
  if (ph !== viewPad.ph) { viewPad.ph = ph; document.documentElement.style.setProperty('--ph', ph + 'px'); }
  if (side) return { top: 60, bottom: 0, left: 0, right: pr.width };
  // en el móvil el comentarista va encima del panel: el ciclista se centra entre la calle (arriba) y él
  let bot = pr.top, top = 80;
  if (innerWidth <= 600) {
    top = 96;
    const c = $('cmt'); if (c && !c.hidden) { const cr = c.getBoundingClientRect(); if (cr.height && cr.top > innerHeight / 2) bot = Math.min(bot, cr.top); }
  }
  return { top, bottom: Math.max(0, innerHeight - bot), left: 0, right: 0 };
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
  else { if (!marker._map) marker.addTo(map); if ($('msg').textContent.startsWith('Zona privada')) $('msg').hidden = true; marker.setLngLat(cur.offPos ? [cur.offPos[1], cur.offPos[0]] : [p.lon, p.lat]); }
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
  if (now - lastProf > 500) { lastProf = now; drawProfile(); updatePlace(cur.out ? last.d : shown, !!p.hidden, now); if (cur.race) raceUpdate(); miniUpdate(); }
}

// ---------- carrera o evento: cuánto queda, lo que falta por subir, llegada estimada y la próxima subida ----------
// Reglas generales para cualquier track: altitud suavizada (~150 m), subidas = tramos que ganan 40 m o más
// a una media del 3 % o más (se cortan al bajar 20 m desde lo más alto y se recortan los llanos del principio y del final).
function raceSetup() {
  const p = cur.pts, n = p.length, e = new Float64Array(n);
  let prevE = p.find((q) => q[2] != null)?.[2] ?? 0;
  const raw = p.map((q) => (q[2] == null ? prevE : (prevE = q[2])));
  for (let i = 0; i < n; i++) { // media de los puntos a ±75 m
    let s = 0, c = 0;
    for (let j = i; j >= 0 && p[i][3] - p[j][3] <= 75; j--) { s += raw[j]; c++; }
    for (let j = i + 1; j < n && p[j][3] - p[i][3] <= 75; j++) { s += raw[j]; c++; }
    e[i] = s / c;
  }
  const cg = new Float64Array(n); // desnivel positivo acumulado
  for (let i = 1; i < n; i++) cg[i] = cg[i - 1] + Math.max(0, e[i] - e[i - 1]);
  const climbs = [];
  const eAt = (d) => { const i = idxAt(d); return e[i]; };
  const push = (lo, hi) => {
    let a = p[lo][3], b = p[hi][3];
    while (b - a > 600 && eAt(a + 300) - eAt(a) < 6) a += 100; // llano al principio
    while (b - a > 600 && eAt(b) - eAt(b - 300) < 6) b -= 100; // llano al final
    const gain = eAt(b) - eAt(a), len = b - a;
    if (gain >= 40 && len > 0 && gain / len >= 0.03) climbs.push({ s: a, e: b, gain, g: (gain / len) * 100, top: eAt(b) });
  };
  let lo = 0, hi = 0;
  for (let i = 1; i < n; i++) {
    if (e[i] > e[hi]) hi = i;
    if (hi <= lo && e[i] < e[lo]) { lo = i; hi = i; }
    if (hi > lo && e[hi] - e[i] > 20) { push(lo, hi); lo = i; hi = i; }
  }
  if (hi > lo) push(lo, hi);
  cur.rs = { e, cg, climbs };
}
function idxAt(d) {
  const p = cur.pts; let lo = 0, hi = p.length - 1;
  if (d <= p[0][3]) return 0; if (d >= p[hi][3]) return hi;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (p[mid][3] <= d) lo = mid; else hi = mid; }
  return d - p[lo][3] < p[hi][3] - d ? lo : hi;
}
// Pendiente del track en ese punto (sobre 100 m de altitud suavizada)
function gradeAt(d) {
  if (!cur?.rs) return 0;
  const a = Math.max(0, d - 50), b = Math.min(cur.total, d + 50);
  if (b - a < 20) return 0;
  return Math.round(((cur.rs.e[idxAt(b)] - cur.rs.e[idxAt(a)]) / (b - a)) * 1000) / 10;
}
// En carrera, pasada la hora oficial de salida, el tiempo no cuenta lo anterior a esa hora
// (el GPS suele encenderse un rato antes: calentamiento, o incluso la víspera).
function raceEl(el) {
  const st = cur?.race?.start;
  return st && Date.now() > st ? Math.min(el, (Date.now() - st) / 1000) : el;
}
function raceUpdate() {
  if (!cur?.rs || !last) return;
  const tot = cur.total, d = Math.max(0, Math.min(tot, shown)), rem = Math.max(0, tot - d), rs = cur.rs;
  const pct = tot ? (d / tot) * 100 : 0;
  $('r-bar').style.width = pct.toFixed(1) + '%';
  $('r-pct').textContent = `km ${fmt1(d / 1000)} de ${fmt1(tot / 1000)} · ${Math.round(pct)} %`;
  $('r-rem').textContent = fmt1(rem / 1000);
  $('r-up').textContent = Math.max(0, Math.round(rs.cg[rs.cg.length - 1] - rs.cg[idxAt(d)])).toLocaleString('es-ES');
  $('t-up').textContent = Math.round(rs.cg[idxAt(d)]).toLocaleString('es-ES'); // desnivel ya subido (acumulado)
  // Media y llegada: con el tiempo en marcha desde la salida y lo recorrido del track
  // (si el dato no cuadra, p. ej. empezó a emitir a mitad de carrera, se usa el tiempo desde la salida oficial)
  let el = raceEl(last.el || 0), dd = d;
  const st0 = cur.race.start;
  if (!cur._b) cur._b = { d, el }; // primera vez que lo vemos: base por si empezó a emitir a mitad de ruta
  if (el > 0 && d / el > 15) { // más de 54 km/h de media no es real: no salió del km 0 del track
    if (st0 && Date.now() > st0) el = Math.max(el, (Date.now() - st0) / 1000);
    if (d / el > 15) { dd = d - cur._b.d; el = el - cur._b.el; }
  }
  const avg = el > 60 && dd > 300 ? dd / el : 0;
  $('r-avg').textContent = avg ? fmt1(avg * 3.6) : '–';
  const done = rem < 60;
  if (done) { $('r-eta').textContent = '🏁'; $('r-eta2').textContent = 'en meta'; }
  else if (avg > 1.5) {
    const left = rem / avg, at = new Date(Date.now() + left * 1000);
    $('r-eta').textContent = at.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    $('r-eta2').textContent = 'en ' + fmtT(left).replace(/:\d\d$/, '') + (left >= 3600 ? ' h' : ' min');
  } else { $('r-eta').textContent = '–'; $('r-eta2').textContent = ''; }
  // Lo que tiene por delante
  let tx = '';
  const st = cur.race.start;
  if (st && Date.now() < st) tx = `Salida a las <b>${new Date(st).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</b> (en ${fmtT((st - Date.now()) / 1000).replace(/:\d\d$/, '')} ${st - Date.now() >= 3600e3 ? 'h' : 'min'}).`;
  else if (done) tx = '<b>¡Ha llegado a meta!</b>';
  else if (cur.offPos) tx = '<b>Fuera del recorrido</b> ahora mismo: se ve su posición GPS real.';
  else {
    const now = rs.climbs.find((c) => d >= c.s && d < c.e), next = rs.climbs.find((c) => c.s > d);
    if (now) tx = `⛰️ <b>Subiendo</b>: le quedan ${fmt1((now.e - d) / 1000)} km al ${fmt1(now.g)} % de media hasta la cima (${Math.round(now.top)} m).`;
    else if (next) tx = `⛰️ Próxima subida en <b>${fmt1((next.s - d) / 1000)} km</b>: ${fmt1((next.e - next.s) / 1000)} km al ${fmt1(next.g)} % (+${Math.round(next.gain)} m).`;
    else tx = rem > 1000 ? 'Sin más subidas importantes hasta meta.' : '<b>Último kilómetro</b>.';
    const left = rs.climbs.filter((c) => c.e > d).length;
    if (left > 1) tx += ` Le quedan ${left} subidas.`;
  }
  $('r-next').innerHTML = tx;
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

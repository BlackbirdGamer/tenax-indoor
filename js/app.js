// Rodillo 3D: bucle principal, pantalla de inicio y controles.
import { parseGpx, fillMissingElevation, buildRoute, sampleAt } from './gpx.js?v=15';
import { BikePhysics } from './physics.js?v=15';
import { Trainer, HeartRate, bleSupported, bleLog, log, logText, errText } from './ble.js?v=15';
import { SessionStats, fmtTime } from './metrics.js?v=15';
import { Scene3D } from './scene.js?v=15';
import { Hud, toast } from './hud.js?v=15';
import { buildTcx, download } from './tcx.js?v=15';

const APP_VERSION = 'v0.4.0';
const $ = (id) => document.getElementById(id);
const SAMPLES = [
  { file: 'samples/la-legion-ronda-2025.gpx', label: '101 La Legión, Ronda 2025 (101 km)' },
  { file: 'samples/alpe-dhuez.gpx', label: "Alpe d'Huez (15 km)" },
];

// ---------- Ajustes ----------
const DEFAULTS = { riderKg: 75, bikeKg: 9, ftp: 220, difficulty: 100, googleKey: '', ionToken: '', bikeType: 'auto' };
const settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('rodillo3d.settings') || '{}') };
const SETTING_FIELDS = ['riderKg', 'bikeKg', 'ftp', 'difficulty', 'googleKey', 'ionToken', 'bikeType'];
for (const k of SETTING_FIELDS) $('set-' + k).value = settings[k];
function readSettings() {
  for (const k of SETTING_FIELDS) {
    const v = $('set-' + k).value.trim();
    settings[k] = typeof DEFAULTS[k] === 'number' ? Number(v) || DEFAULTS[k] : v;
  }
  localStorage.setItem('rodillo3d.settings', JSON.stringify(settings));
}

// ---------- Estado ----------
let route = null;
const trainer = new Trainer();
const hrm = new HeartRate();
const physics = new BikePhysics();
const stats = new SessionStats();
const hud = new Hud();
const scene = new Scene3D('cesium');
window.rodillo = { scene }; // para depurar desde la consola
let sceneReady = false;
const live = { power: 0, cadence: 0, hr: 0, tPower: 0, tHr: 0 };
let simWatts = 150;
let distance = 0;
let running = false, paused = false, finished = false;
let lastFrame = 0, lastHud = 0, lastGradeSent = 0;
let startTime = null;
let wakeLock = null;

// ---------- Rutas ----------
const sel = $('route-select');
SAMPLES.forEach((s, i) => sel.add(new Option(s.label, String(i))));
sel.add(new Option('Cargar mi GPX…', 'file'));
sel.addEventListener('change', () => {
  if (sel.value === 'file') $('gpx-file').click();
  else loadSample(Number(sel.value));
});
$('gpx-file').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (f) await loadText(await f.text(), f.name.replace(/\.gpx$/i, ''));
});

async function loadSample(i) {
  setRouteStatus('Cargando ruta…');
  const r = await fetch(SAMPLES[i].file);
  await loadText(await r.text(), SAMPLES[i].label);
}

async function loadText(text, fallbackName) {
  try {
    setRouteStatus('Procesando ruta…');
    const { name, pts, type } = parseGpx(text);
    await fillMissingElevation(pts, (p) => setRouteStatus(`Obteniendo altitudes… ${Math.round(p * 100)} %`));
    route = buildRoute(name && name !== 'Ruta' ? name : fallbackName, pts);
    route.type = type;
    const climbs = route.climbs.length;
    setRouteStatus(
      `${route.name}: ${(route.total / 1000).toFixed(1)} km · +${Math.round(route.gain)} m · ${climbs} subida${climbs === 1 ? '' : 's'} · bici de ${bikeKind() === 'montana' ? 'montaña' : 'carretera'}`
    );
    $('btn-start').disabled = false;
  } catch (e) {
    console.error(e);
    setRouteStatus('Error: ' + e.message);
    $('btn-start').disabled = true;
  }
}
function setRouteStatus(t) { $('route-status').textContent = t; }

// ---------- Bluetooth ----------
if (!bleSupported()) {
  $('ble-note').hidden = false;
  $('btn-trainer').disabled = true;
  $('btn-hr').disabled = true;
}

function devStatus() {
  $('st-trainer').textContent = trainer.connected
    ? `${trainer.name} ${trainer.hasControl ? '· pendiente activa' : '· solo lectura'}`
    : 'Sin conectar (modo simulación)';
  $('st-hr').textContent = hrm.connected ? hrm.name : 'Sin conectar';
  $('st-trainer').classList.toggle('ok', trainer.connected);
  $('st-hr').classList.toggle('ok', hrm.connected);
  $('sim-box').hidden = trainer.connected;
  $('dev-trainer').classList.toggle('ok', trainer.connected);
  $('dev-hr').classList.toggle('ok', hrm.connected);
  $('btn-trainer').textContent = trainer.connected ? 'Desconectar rodillo' : 'Conectar rodillo';
  $('btn-hr').textContent = hrm.connected ? 'Desconectar pulso' : 'Conectar pulso / reloj';
  $('dev-trainer').title = trainer.connected ? 'Desconectar rodillo' : 'Conectar rodillo';
  $('dev-hr').title = hrm.connected ? 'Desconectar pulso' : 'Conectar pulso';
}
// Explica el error al usuario (el selector de Bluetooth se abre sin esperas previas para no perder el gesto del clic)
const cancelled = (e) => e?.name === 'NotFoundError' && /cancel/i.test(e?.message || '');
async function bleError(what, e) {
  log(`${what}: ERROR · ${errText(e)}`);
  if (cancelled(e)) return;
  try {
    if (navigator.bluetooth.getAvailability && !(await navigator.bluetooth.getAvailability())) {
      return toast('Este equipo no tiene Bluetooth o está apagado. Actívalo y vuelve a intentarlo.', 8000);
    }
  } catch { /* nada */ }
  if (e?.name === 'NotFoundError') toast(`No se encontró ningún ${what}. ¿Está encendido, cerca y sin conectar a otra app?`, 7000);
  else if (e?.name === 'SecurityError') toast('El navegador ha bloqueado el Bluetooth. Abre la app en Chrome o Edge (o Bluefy en iPad).', 7000);
  else toast(`No se pudo conectar el ${what}: ${errText(e)}. Mira «Registro Bluetooth» abajo.`, 8000);
}
async function connectTrainer(showAll = false) {
  try { await trainer.connect(showAll); toast(`Rodillo conectado: ${trainer.name}`); }
  catch (e) { if (!showAll) $('trainer-all').hidden = false; await bleError('rodillo', e); }
  devStatus();
}
async function connectHr(showAll = false) {
  try { await hrm.connect(showAll); toast(`Pulso conectado: ${hrm.name}`); }
  catch (e) { if (!showAll) $('hr-all').hidden = false; await bleError('pulsómetro', e); }
  devStatus();
}
$('hr-all').onclick = (e) => { e.preventDefault(); connectHr(true); };
$('trainer-all').onclick = (e) => { e.preventDefault(); connectTrainer(true); };
// El mismo botón conecta o desconecta
function toggleTrainer() {
  if (trainer.connected) { trainer.disconnect(); live.power = 0; live.cadence = 0; log('Rodillo: desconectado por el usuario'); toast('Rodillo desconectado'); setTimeout(devStatus, 300); }
  else connectTrainer(false);
}
function toggleHr() {
  if (hrm.connected) { hrm.disconnect(); live.hr = 0; log('Pulso: desconectado por el usuario'); toast('Pulso desconectado'); setTimeout(devStatus, 300); }
  else connectHr(false);
}
$('btn-trainer').onclick = toggleTrainer;
$('btn-hr').onclick = toggleHr;
$('dev-trainer').onclick = toggleTrainer;
$('dev-hr').onclick = toggleHr;

// Registro Bluetooth visible (para diagnosticar en iPad sin consola)
const logBox = $('ble-log');
bleLog.addEventListener('line', (e) => { logBox.textContent += e.detail + '\n'; logBox.scrollTop = logBox.scrollHeight; });
$('btn-copy-log').onclick = async (e) => {
  e.preventDefault();
  const text = logText();
  try { await navigator.clipboard.writeText(text); toast('Registro copiado: pégalo en el chat'); return; } catch { /* probar compartir */ }
  try { if (navigator.share) { await navigator.share({ title: 'Registro Bluetooth', text }); return; } } catch { /* nada */ }
  // Último recurso: seleccionar el texto para copiarlo a mano
  const r = document.createRange(); r.selectNodeContents(logBox);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  toast('Texto seleccionado: mantén pulsado y elige Copiar');
};
log(`Rodillo 3D ${APP_VERSION} · ${navigator.userAgent}`);
log(`Bluetooth web: ${bleSupported() ? 'disponible' : 'NO disponible'}`);
trainer.addEventListener('data', (e) => {
  const d = e.detail;
  if (d.power !== undefined) { live.power = Math.max(0, d.power); live.tPower = performance.now(); }
  if (d.cadence !== undefined) live.cadence = d.cadence;
  if (d.hr && !hrm.connected) { live.hr = d.hr; live.tHr = performance.now(); }
});
trainer.addEventListener('disconnected', () => { if (!trainer.userClosed) toast('Rodillo desconectado, reintentando…'); devStatus(); });
trainer.addEventListener('connected', devStatus);
hrm.addEventListener('data', (e) => { live.hr = e.detail.hr; live.tHr = performance.now(); });
hrm.addEventListener('disconnected', () => { if (!hrm.userClosed) toast('Pulso desconectado, reintentando…'); devStatus(); });
hrm.addEventListener('connected', devStatus);

// ---------- Simulación ----------
const simRange = $('sim-watts');
simRange.addEventListener('input', () => { simWatts = Number(simRange.value); $('sim-val').textContent = simWatts; });
function nudgeSim(dw) {
  simWatts = Math.max(0, Math.min(1000, simWatts + dw));
  simRange.value = simWatts; $('sim-val').textContent = simWatts;
}

// ---------- Inicio ----------
let mode = 'ride'; // 'ride' = pedalear, 'viewer' = visor de terreno
$('btn-start').onclick = () => startSession('ride');
$('btn-viewer').onclick = () => startSession('viewer');

// Bici del ciclista: la de Ajustes, o automática según el tipo/nombre del GPX
function bikeKind() {
  const t = $('set-bikeType')?.value || settings.bikeType;
  if (t === 'carretera' || t === 'montana') return t;
  const txt = `${route?.type || ''} ${route?.name || ''}`;
  return /mountain|mtb|btt|monta|trail|enduro|xc\b|gravel|sender/i.test(txt) ? 'montana' : 'carretera';
}
const PRELOAD_KM = 2; // km del principio de la ruta que se cargan antes de empezar
let rideCam = 'rider';
const CAM_LABEL = { rider: 'Personaje', chase: 'Detrás alto', drone: 'Pájaro' };
function setRideCam(c) { rideCam = c; scene.setCameraMode(c); $('btn-cam').textContent = '🎥 ' + CAM_LABEL[c]; }
$('btn-cam').onclick = () => setRideCam({ rider: 'chase', chase: 'drone', drone: 'rider' }[rideCam]);

async function startSession(m) {
  if (!route) return;
  mode = m;
  readSettings();
  physics.riderKg = settings.riderKg;
  physics.bikeKg = settings.bikeKg;
  $('setup').hidden = true;
  $('hud').hidden = false;
  if (!sceneReady) {
    await scene.init({ googleKey: settings.googleKey, ionToken: settings.ionToken });
    sceneReady = true;
    const sceneMode = scene.mode;
    toast(
      sceneMode === 'google' ? `Terreno 3D fotorrealista de Google (vía ${scene.via})` :
      (scene.googleError ? `3D fotorrealista no disponible: ${scene.googleError}` : '') +
      (sceneMode === 'terrain' ? 'Relieve 3D con satélite (pon tu token de Cesium ion en Ajustes para el 3D fotorrealista)' :
      'Vista de satélite plana (sin relieve)'), 8000
    );
  }
  $('hud').classList.toggle('viewer', mode === 'viewer');
  $('viewer-bar').hidden = mode !== 'viewer';
  viewer.target = 0; viewer.playing = false; updatePlayBtn();
  scene.setRoute(route, bikeKind());
  if (mode === 'viewer') scene.setCameraMode($('vw-cam').value); else setRideCam(rideCam);
  hud.setRoute(route);
  distance = 0; physics.v = 0; stats.reset();
  // Pantalla de precarga: el terreno de la salida y los primeros km se cargan antes de empezar
  $('preload').hidden = false;
  $('pl-bar').style.width = '0%';
  $('pl-pct').textContent = '0 %';
  const pre = scene.preload(route, 0, PRELOAD_KM, (p, txt) => {
    const pct = Math.floor(p * 100);
    $('pl-bar').style.width = pct + '%';
    $('pl-pct').textContent = pct + ' %';
    $('pl-text').textContent = txt;
  });
  $('pl-skip').onclick = () => pre.cancel();
  await pre.done;
  $('preload').hidden = true;
  running = true; paused = false; finished = false;
  startTime = Date.now();
  $('btn-pause').textContent = 'Pausa';
  devStatus();
  requestWakeLock();
  lastFrame = performance.now();
  requestAnimationFrame(frame);
}

async function requestWakeLock() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* opcional */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && running) requestWakeLock();
});

// ---------- Bucle ----------
function frame(now) {
  if (!running) return;
  const dt = Math.min(0.25, (now - lastFrame) / 1000);
  lastFrame = now;
  if (mode === 'viewer') { viewerFrame(now, dt); scene.render(route, distance, !viewer.playing || viewer.speed <= 60); showAhead(now); requestAnimationFrame(frame); return; }

  const usingTrainer = trainer.connected;
  const power = usingTrainer ? (now - live.tPower < 3000 ? live.power : 0) : simWatts;
  const cadence = usingTrainer ? (now - live.tPower < 3000 ? live.cadence : 0) : (simWatts > 0 ? 85 + Math.round(Math.sin(now / 3000) * 3) : 0);
  const hr = now - live.tHr < 5000 ? live.hr : 0;
  const here = sampleAt(route, distance);

  if (!paused && !finished) {
    const v = physics.step(dt, power, here.grade, here.ele);
    const prevEle = here.ele;
    const moving = v > 0.1 || power > 0;
    const newDist = Math.min(route.total, distance + v * dt);
    const after = sampleAt(route, newDist);
    if (moving) {
      stats.add(dt, {
        power, cadence, hr, v, dEle: after.ele - prevEle,
        sample: { lat: after.lat, lon: after.lon, ele: after.ele, distance: newDist, speed: v, hr, cadence },
      });
    }
    distance = newDist;
    if (distance >= route.total) finish(true);

    // Pendiente al rodillo (1 vez por segundo como mucho)
    if (usingTrainer && now - lastGradeSent > 1000) {
      const g = sampleAt(route, distance + 5).grade;
      trainer.setSimulation(g < 0 ? g * 0.5 * (settings.difficulty / 100) : g * (settings.difficulty / 100));
      lastGradeSent = now;
    }
  }

  const pos = sampleAt(route, distance);
  const ahead = sampleAt(route, Math.min(route.total, distance + 40));
  if (!finished) scene.update(pos, ahead.lat === pos.lat && ahead.lon === pos.lon ? sampleAt(route, distance - 40) : ahead,
    { dt: paused ? 0 : dt, speed: physics.v, cadence: paused ? 0 : cadence }, sampleAt(route, Math.min(route.total, distance + 6)));

  if (now - lastHud > 250) {
    hud.update({
      stats, power, cadence, hr, v: physics.v, grade: pos.grade,
      ftp: settings.ftp, riderKg: settings.riderKg, distance,
    });
    lastHud = now;
  }
  scene.render(route, distance);
  showAhead(now);
  requestAnimationFrame(frame);
}

// Indicador: hasta dónde está preparado el terreno 3D por delante
let lastAhead = 0;
function showAhead(now) {
  if (now - lastAhead < 1000) return;
  lastAhead = now;
  const el = $('terrain-ahead');
  if (!el || scene.scoutD == null || scene.mode === 'flat') { if (el) el.hidden = true; return; }
  const ready = Math.min(route.total, scene.scoutD);
  const lead = ready - distance;
  el.hidden = false;
  el.textContent = ready >= route.total ? '3D preparado hasta la meta' : `3D preparado hasta el km ${(ready / 1000).toFixed(1)}`;
  el.className = 'terrain-ahead ' + (lead > 600 || ready >= route.total ? 'ok' : 'busy');
}

// ---------- Visor de terreno (sin pedalear) ----------
const viewer = { target: 0, playing: false, speed: 60, lastStatus: 0 };
function viewerFrame(now, dt) {
  if (viewer.playing) {
    viewer.target = Math.min(route.total, viewer.target + viewer.speed * dt);
    if (viewer.target >= route.total) { viewer.playing = false; updatePlayBtn(); }
  }
  const diff = viewer.target - distance;
  const before = distance;
  if (Math.abs(diff) > 0.05) distance += diff * Math.min(1, dt * (viewer.playing ? 8 : 3));
  else distance = viewer.target;
  const pos = sampleAt(route, distance);
  const ahead = sampleAt(route, Math.min(route.total, distance + 40));
  const vis = dt > 0 ? Math.min(14, Math.abs(distance - before) / dt) : 0; // velocidad para la animación
  scene.update(pos, ahead.lat === pos.lat && ahead.lon === pos.lon ? sampleAt(route, distance - 40) : ahead,
    { dt, speed: vis, cadence: vis > 0.5 ? 60 + vis * 2 : 0 }, sampleAt(route, Math.min(route.total, distance + 6)));
  if (now - lastHud > 200) {
    hud.updateTrack(distance, pos.grade);
    $('vw-km').textContent = `${(distance / 1000).toFixed(2)} / ${(route.total / 1000).toFixed(1)} km`;
    $('vw-ele').textContent = `${Math.round(pos.ele)} m`;
    $('vw-grade').textContent = `${pos.grade.toFixed(1)} %`;
    lastHud = now;
  }
  if (now - viewer.lastStatus > 500) {
    const st = scene.status();
    const el = $('vw-tiles');
    el.textContent = `${st.label}: ${st.loaded ? 'cargado' : 'cargando…'}${st.failed ? ` · ${st.failed} fallos` : ''}`;
    el.className = 'vw-tiles ' + (st.failed ? 'bad' : st.loaded ? 'ok' : 'busy');
    viewer.lastStatus = now;
  }
}
function viewerJump(meters) {
  viewer.target = Math.max(0, Math.min(route.total, viewer.target + meters));
}
function updatePlayBtn() { $('vw-play').textContent = viewer.playing ? '⏸ Pausa' : '▶ Recorrer'; }
$('vw-start').onclick = () => { viewer.target = 0; };
$('vw-back1k').onclick = () => viewerJump(-1000);
$('vw-back').onclick = () => viewerJump(-100);
$('vw-fwd').onclick = () => viewerJump(100);
$('vw-fwd1k').onclick = () => viewerJump(1000);
$('vw-play').onclick = () => { viewer.playing = !viewer.playing; if (viewer.target >= route.total) viewer.target = 0; updatePlayBtn(); };
$('vw-speed').onchange = (e) => { viewer.speed = Number(e.target.value); };
$('vw-cam').onchange = (e) => scene.setCameraMode(e.target.value);
$('vw-exit').onclick = () => { running = false; viewer.playing = false; $('hud').hidden = true; $('setup').hidden = false; };
// Clic en el perfil inferior: saltar a ese punto (en el visor)
$('profile').addEventListener('click', (e) => {
  if (mode !== 'viewer' || !route) return;
  const r = e.currentTarget.getBoundingClientRect();
  viewer.target = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * route.total;
});

// ---------- Controles ----------
$('btn-pause').onclick = togglePause;
function togglePause() {
  if (finished) return;
  paused = !paused;
  $('btn-pause').textContent = paused ? 'Seguir' : 'Pausa';
  toast(paused ? 'En pausa' : 'Seguimos');
}
$('btn-end').onclick = () => finish(false);
$('btn-zoom-in').onclick = () => scene.zoom(-1);
$('btn-zoom-out').onclick = () => scene.zoom(1);
$('btn-tilt-up').onclick = () => scene.tilt(-5);
$('btn-tilt-down').onclick = () => scene.tilt(5);
document.addEventListener('keydown', (e) => {
  if (!running || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (mode === 'viewer') {
    if (e.key === 'ArrowRight') viewerJump(e.shiftKey ? 1000 : 100);
    else if (e.key === 'ArrowLeft') viewerJump(e.shiftKey ? -1000 : -100);
    else if (e.key === ' ') { e.preventDefault(); $('vw-play').click(); }
    else if (e.key === '+' || e.key === '=') scene.zoom(-1);
    else if (e.key === '-') scene.zoom(1);
    return;
  }
  if (e.key === 'ArrowUp') nudgeSim(10);
  else if (e.key === 'ArrowDown') nudgeSim(-10);
  else if (e.key === '+' || e.key === '=') scene.zoom(-1);
  else if (e.key === '-') scene.zoom(1);
  else if (e.key === ' ') { e.preventDefault(); togglePause(); }
});

function finish(completed) {
  if (finished) return;
  finished = true;
  const ftp = settings.ftp;
  const rows = [
    ['Distancia', `${(stats.distance / 1000).toFixed(2)} km`],
    ['Tiempo', fmtTime(stats.elapsed)],
    ['Desnivel', `${Math.round(stats.ascent)} m`],
    ['Velocidad media', `${(stats.avgSpeed * 3.6).toFixed(1)} km/h`],
    ['Potencia media', `${Math.round(stats.avgPower)} W`],
    ['Potencia normalizada', `${Math.round(stats.np)} W`],
    ['Potencia máxima', `${Math.round(stats.powerMax)} W`],
    ['IF / TSS', `${stats.intensity(ftp).toFixed(2)} / ${Math.round(stats.tss(ftp))}`],
    ['Cadencia media', `${Math.round(stats.avgCadence)} rpm`],
    ['FC media / máx.', stats.hrN ? `${Math.round(stats.avgHr)} / ${stats.hrMax} ppm` : '–'],
    ['Calorías', `${Math.round(stats.kcal)} kcal`],
  ];
  $('summary-title').textContent = completed ? '¡Ruta completada!' : 'Sesión terminada';
  $('summary-table').innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
  $('summary').hidden = false;
  scene.flyOverview(route);
}
$('btn-export').onclick = () => {
  if (!stats.sec.length) return toast('No hay datos que exportar todavía');
  const stamp = new Date(startTime).toISOString().slice(0, 16).replace(/[:T]/g, '-');
  download(`rodillo3d-${stamp}.tcx`, buildTcx(stats.sec, { name: route.name, startTime }));
};
$('btn-again').onclick = () => {
  running = false;
  $('summary').hidden = true;
  $('hud').hidden = true;
  $('setup').hidden = false;
  try { wakeLock?.release(); } catch { /* nada */ }
};

$('app-version').textContent = APP_VERSION;
loadSample(0);
devStatus();

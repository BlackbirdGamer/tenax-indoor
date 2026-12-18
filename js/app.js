// Rodillo 3D: bucle principal, pantalla de inicio y controles.
import { parseGpx, fillMissingElevation, buildRoute, sampleAt } from './gpx.js?v=214';
import { BikePhysics } from './physics.js?v=214';
import { Trainer, HeartRate, bleSupported, bleLog, log, logText, errText } from './ble.js?v=214';
import { SessionStats, fmtTime, POWER_ZONES, powerZone } from './metrics.js?v=214';
import { myRoutes, sessionFiles, history, records, saveSession, importSessions, estimateFtp, ftpInsight, exportAll, importAll, persist, WINDOWS } from './store.js?v=214';
import { readActivityFiles, summarize } from './activity.js?v=214';
import { Scene3D } from './scene.js?v=214';
import { Hud, toast } from './hud.js?v=214';
import { download, buildTcx } from './tcx.js?v=214';
import { buildFit } from './fit.js?v=214';
import { Bridge } from './connect.js?v=214';
import { PlaceNamer } from './places.js?v=214';
import { routePlaces } from './hitos.js?v=214';
import { ViewerSim } from './viewsim.js?v=214';
import { LIBRARY, parseWorkoutFile, totalTime, estimateTss, drawWorkout, WorkoutPlayer, libraryIndex, libraryCategory, libraryAll, difficulty, blockStars } from './workouts.js?v=214';
import { initCreator } from './creator.js?v=214';
import { planetOf, toVirtual, PLANET_ROUTES, PLANETS, loadPlanetWindow, planetWindowAt, planetMap, toReal } from './planets.js?v=214';
import { CONTINENTS, countryRoutes, cachedCountry, searchWorld, routeTrack } from './worldroutes.js?v=214';
import { TrainerDiag } from './diag.js?v=214';
const vsim = new ViewerSim();
import { MiniEarth } from './minimap3d.js?v=214';
import { Weather, PRESETS } from './weather.js?v=214';
import { initShop, renderShop, stopShopPreview, releaseShopPreview, points, pointsFor, shopState, setShopState, equipped, homeBikeKind } from './shop.js?v=214';
import { initAchv, renderAchv, achvCheck, achvOverview, achvSummaryText } from './achievements.js?v=214';
import { showHome3D, releaseHome3D } from './home3d.js?v=214';
import { initBoxDrag } from './boxdrag.js?v=214';
import { ringsHtml, statsHtml, saveGoals } from './homestats.js?v=214';
import { LiveCast, liveIdentity, liveLink } from './live.js?v=214';
import { initLiveChat } from './livechat.js?v=214';
import { initAvisos } from './avisos.js?v=214';
import { ITEMS, ITEM } from './shop-data.js?v=214';
import { OutdoorRide } from './outdoor.js?v=214';
import { activeRace, loadRace, initRaceUI } from './race.js?v=214';
import { Race, fmtHMS, country3 } from './compe.js?v=214';
import { initCompeUI } from './compe-ui.js?v=214';
import { flagImg } from './flags.js?v=214';
import { rescue, routeGpx } from './rescue.js?v=214';
import { OnlineLobby, OnlineSession, loadOnline, roomOf, onlineBoard } from './online.js?v=214';
import { initOnlineUI } from './online-ui.js?v=214';
import { loadCfg as compeCfg } from './compe.js?v=214';
const mini = new MiniEarth('minimap3d');
mini.onFail = () => { $('minimap3d').hidden = true; $('minimap').hidden = false; };
// Minimapa aéreo (cartoon con token de ion propio); si no, el minimapa dibujado de siempre
async function setupMini(toon) {
  // En cartoon, el minimapa es siempre la vista realista en pequeño (con o sin claves en este dispositivo)
  const want = toon;
  if (want) { $('minimap3d').hidden = false; await mini.init({ googleKey: settings.googleKey, ionToken: settings.ionToken }); } // visible antes de crearlo (tamaño)
  const on = want && mini.active;
  $('minimap3d').hidden = !on;
  $('minimap').hidden = on;
  if (on) mini.setRoute(route);
}
let lastMini = 0;
function miniTick(now) {
  if ($('minimap3d').hidden || now - lastMini < 250) return;
  lastMini = now;
  mini.update(sampleAt(route, distance), sampleAt(route, Math.min(route.total, distance + 60)));
}
const namer = new PlaceNamer();

// Al subir la versión, añade arriba en novedades.json lo que trae (se enseña antes de actualizar).
const APP_VERSION = 'v0.9.139';
const $ = (id) => document.getElementById(id);
const SAMPLES = [
  { file: 'samples/la-legion-ronda-2025.gpx', catastro: true, label: '101 La Legión, Ronda 2025', meta: '101 km · Serranía de Ronda (Málaga) · montaña' },
];

// ---------- Ajustes y datos personales (se guardan en este navegador) ----------
const DEFAULTS = {
  riderKg: 75, bikeKg: 9, ftp: 220, difficulty: 100, googleKey: '', ionToken: '', mlyToken: '', bikeType: 'auto',
  name: '', heightCm: '', birthYear: '', hrMax: '', hrRest: '', vo2max: '', autoFtp: true, graphics: 'toon',
  workerUrl: '', workerKey: '', descent: 'real', autoStrava: false, weather: 'real', weatherHour: 'real', wxResist: 'on', lighting: 'auto',
  liveOn: false, liveName: '', livePrivate: true, raceType: 'civil', sex: 'hombre', liveCountry: 'ES', liveJersey: '',
};
const settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('rodillo3d.settings') || '{}') };
const SETTING_FIELDS = Object.keys(DEFAULTS);
function fillSettings() {
  for (const k of SETTING_FIELDS) {
    const el = $('set-' + k);
    if (el.type === 'checkbox') el.checked = !!settings[k]; else el.value = settings[k];
  }
}
fillSettings();
function readSettings() {
  for (const k of SETTING_FIELDS) {
    const el = $('set-' + k);
    if (el.type === 'checkbox') { settings[k] = el.checked; continue; }
    const v = el.value.trim();
    settings[k] = typeof DEFAULTS[k] === 'number' ? Number(v) || DEFAULTS[k] : v;
  }
  localStorage.setItem('rodillo3d.settings', JSON.stringify(settings));
}
persist();
let savedTimer = null;
for (const k of SETTING_FIELDS) {
  $('set-' + k).addEventListener('change', () => {
    readSettings();
    renderProfile();
    try { compeUI?.refresh(); } catch { /* nada */ }
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => toast('Guardado', 1200), 150);
  });
}

// ---------- Clave propia de Cesium ion (Configuración) ----------
// Cada usuario pone su token gratuito: la app no trae ninguno, así nadie gasta la cuota de otro.
const ION_ASSET = 2275207; // Google Photorealistic 3D Tiles en Cesium ion
function ionLooksValid(t) { return /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(t || ''); }
function setIonState(state, msg) {
  const b = $('ion-badge');
  const labels = { off: 'Sin clave', set: 'Clave puesta', ok: 'Funciona ✓', bad: 'Revisar' };
  b.className = 'ion-badge ' + state; b.textContent = labels[state];
  $('ion-card').classList.toggle('done', state === 'ok' || state === 'set');
  if (msg) { $('ion-status').textContent = msg; $('ion-status').className = 'ion-status small ' + (state === 'ok' ? 'good' : state === 'bad' ? 'bad' : 'mut'); }
}
function updateIonUi() {
  const has = !!settings.ionToken;
  $('home-ion').hidden = has;
  $('rd-ion').hidden = has || $('set-graphics').value !== 'real';
  const st = localStorage.getItem('rodillo3d.ionOk');
  if (!has) setIonState('off', 'Se guarda solo en este navegador. Hazlo en cada dispositivo (PC, iPad, móvil).');
  else if (!ionLooksValid(settings.ionToken)) setIonState('bad', 'Esto no parece un token de Cesium: debe empezar por eyJ y tener dos puntos. Cópialo entero desde Access Tokens.');
  else if (st === settings.ionToken.slice(-12)) setIonState('ok', 'Tu clave funciona. El modo Realista usará tu cuenta de Cesium ion.');
  else setIonState('set', 'Clave guardada en este navegador. Pulsa «Comprobar» para verificarla.');
}
async function testIon() {
  const t = settings.ionToken;
  if (!t) { setIonState('off', 'Primero pega tu token en la casilla.'); $('set-ionToken').focus(); return; }
  if (!ionLooksValid(t)) { updateIonUi(); return; }
  setIonState('set', 'Comprobando con Cesium ion…');
  try {
    const r = await fetch(`https://api.cesium.com/v1/assets/${ION_ASSET}/endpoint?access_token=${encodeURIComponent(t)}`);
    if (r.ok) { localStorage.setItem('rodillo3d.ionOk', t.slice(-12)); updateIonUi(); if (realScene.ready) toast('Clave correcta. Recarga la página para usarla ya', 5000); return; }
    localStorage.removeItem('rodillo3d.ionOk');
    setIonState('bad', r.status === 401 ? 'Cesium dice que el token no es válido (401). Cópialo de nuevo desde Access Tokens.'
      : r.status === 404 ? 'El token vale, pero falta el paso 2: añade «Google Photorealistic 3D Tiles» a tus assets en Asset Depot.'
      : r.status === 403 ? 'Este token no tiene permiso para ese recurso (403). Usa el Default Token o dale acceso a todos tus assets.'
      : `Cesium respondió con error ${r.status}. Prueba de nuevo en un rato.`);
  } catch (e) {
    setIonState('set', 'No se pudo contactar con Cesium (¿sin conexión?). La clave queda guardada igualmente.');
  }
}
$('ion-test').addEventListener('click', testIon);
$('set-ionToken').addEventListener('change', () => { localStorage.removeItem('rodillo3d.ionOk'); updateIonUi(); if (settings.ionToken) testIon(); });
$('set-graphics').addEventListener('change', updateIonUi);
updateIonUi();

// ---------- Estado ----------
let route = null;
// Tarjeta «Carrera y grupeta» de la ruta elegida
const compeUI = initCompeUI({ $, getRoute: () => route, getMe: () => ({ ftp: settings.ftp, kg: settings.riderKg, bikeKg: settings.bikeKg }) });
const trainer = new Trainer();
const hrm = new HeartRate();
const physics = new BikePhysics();
const stats = new SessionStats();
const hud = new Hud();
const weather = new Weather();
// Dos motores de dibujo: «realista» (Cesium + 3D de Google) y «cartoon» (generado con OpenStreetMap)
const realScene = new Scene3D('cesium');
let toonScene = null;
let scene = realScene;
window.rodillo = { get scene() { return scene; } }; // para depurar desde la consola
const live = { power: 0, cadence: 0, hr: 0, tPower: 0, tHr: 0 };
const diag = new TrainerDiag(trainer, { toast: (t) => toast(t), onConnect: () => toggleTrainer(), version: APP_VERSION });
// Entrenamiento estructurado elegido (modo ERG) y su reproductor durante la sesión
let workout = null, player = null, ergOn = true, workoutDoneShown = false, lastTrainerSend = 0;
let simWatts = 150;
let distance = 0;
let running = false, paused = false, finished = false;
let lastFrame = 0, lastHud = 0;
let startTime = null;
let race = null; // carrera con rivales simulados o grupeta (compe.js)
let online = null; // salida online: los que están en esta misma ruta ahora (online.js)
let onlineUI = null, onlineLobby = null;
let wakeLock = null;
let rideTrainer = false; // la salida va con rodillo (si se cae, la potencia es 0, no la simulada)
let lastBackup = 0;

// ---------- Navegación de la pantalla principal ----------
function go(page) {
  if (page === 'route') { try { onlineUI?.refresh(); } catch { /* sin puente */ } }
  for (const el of document.querySelectorAll('#setup .page')) el.hidden = el.id !== 'pg-' + page;
  if (page === 'home') renderHome();
  if (page === 'profile') renderProfile();
  if (page === 'config') $('cfg-sex').value = settings.sex || 'hombre';
  if (page === 'route') renderRoutes();
  if (page === 'workouts') renderWorkouts();
  if (page === 'diag') diag.show(); else diag.hide();
  if (page === 'shop') renderShop(); else stopShopPreview();
  if (page === 'achv') renderAchv();
  $('setup').scrollTop = 0;
}
for (const b of document.querySelectorAll('#setup [data-go]')) b.addEventListener('click', () => go(b.dataset.go));

const fmtN = (x, d = 0) => Number(x || 0).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
const kpi = (label, value, unit = '', note = '') =>
  `<div class="kpi"><span>${label}</span><b>${value}</b><i>${unit}</i>${note ? `<small>${note}</small>` : ''}</div>`;
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function totals() {
  const h = history();
  return h.reduce((t, x) => ({ n: t.n + 1, km: t.km + (x.km || 0), s: t.s + (x.time || 0), up: t.up + (x.ascent || 0) }), { n: 0, km: 0, s: 0, up: 0 });
}
function renderHome() {
  $('hello-name').textContent = settings.name || 'ciclista';
  const h = history();
  try {
    // el ciclista 3D va dentro de la tarjeta de los anillos: se saca antes de rehacerla y se vuelve a meter
    const box = $('home-3d'), rings = $('home-rings');
    if (rings.contains(box)) rings.after(box);
    rings.innerHTML = ringsHtml({ h, strava: !!bridge.strava, syncing: stravaSyncing });
    rings.querySelector('.rg-stage')?.appendChild(box);
    $('home-kpis').innerHTML = statsHtml({ h, ftp: settings.ftp, kg: settings.riderKg, ins: ftpInsight(), auto: !!settings.autoFtp });
  } catch (e) { console.warn('Inicio', e); }
  $('home-points').textContent = `${fmtN(points())} pts`;
  const ao = achvOverview();
  $('home-achv').textContent = `${ao.lv} de ${ao.lvTot} niveles · ${ao.tr} de ${ao.trTot} trofeos`;
  $('home-achv-bar').style.width = `${Math.round(((ao.lv + ao.tr) / (ao.lvTot + ao.trTot)) * 100)}%`;
  $('home-achv-pend').hidden = !ao.pending;
  $('home-achv-pend').textContent = `${ao.pending} por recoger · +${fmtN(ao.pendingPts)} pts`;
  updateIonUi();
  // la bici de Inicio es la equipada en la tienda (la última que se compró o equipó), no la del tipo de los ajustes
  const bt = homeBikeKind();
  showHome3D($('home-3d'), bt, equipped());
}
// Botones de los anillos y de los datos destacados de Inicio
function homeAction(e) {
  const b = e.target.closest('[data-rg]');
  if (!b) return;
  const a = b.dataset.rg, form = $('home-rings').querySelector('.rg-goals');
  if (a === 'strava') return $('btn-strava').click();
  if (a === 'sync') { syncStrava(); return setTimeout(renderHome, 50); }
  if (a === 'route') return go('route');
  if (a === 'tests') { go('workouts'); return setTimeout(() => openWkCat('tests'), 30); }
  if (a === 'goals') { form.hidden = !form.hidden; if (!form.hidden) form.querySelector('input').focus(); return; }
  if (a === 'close') { form.hidden = true; return; }
  if (a === 'auto') { saveGoals({ mode: 'auto' }); renderHome(); return toast('Objetivos automáticos: tu media reciente +10 %'); }
}
$('home-rings').addEventListener('click', homeAction);
$('home-kpis').addEventListener('click', homeAction);
$('home-rings').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target), g = { mode: 'manual' };
  for (const k of ['km', 'h', 'up']) { const v = Number(String(f.get(k)).replace(',', '.')); if (v > 0) g[k] = v; }
  saveGoals(g); renderHome(); toast('Objetivos guardados');
});
// Datos que llegan de Garmin o Strava (tienen prioridad); si no hay, lo que escribe el usuario o lo calculado con sus sesiones
const EXT_KEY = 'rodillo3d.ext';
function ext() { try { return JSON.parse(localStorage.getItem(EXT_KEY) || '{}'); } catch { return {}; } }
function setExt(patch) { localStorage.setItem(EXT_KEY, JSON.stringify({ ...ext(), ...patch })); }
const fromApp = (x) => `de ${x.src}, ${new Date(x.at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`;
function hrMaxNow() {
  const e = ext().hrMax;
  if (e?.v) return { v: e.v, note: fromApp(e) };
  if (Number(settings.hrMax)) return { v: Number(settings.hrMax), note: 'introducida por ti' };
  const rec = records().hrMax;
  const age = Number(settings.birthYear) ? new Date().getFullYear() - Number(settings.birthYear) : 0;
  const est = age ? Math.round(208 - 0.7 * age) : 0;
  if (rec && rec >= est) return { v: rec, note: 'la más alta registrada' };
  if (est) return { v: est, note: `estimada por edad (${age} años)` };
  return rec ? { v: rec, note: 'la más alta registrada' } : null;
}
function hrRestNow() {
  const e = ext().hrRest;
  if (e?.v) return { v: e.v, note: fromApp(e) };
  if (Number(settings.hrRest)) return { v: Number(settings.hrRest), note: 'introducida por ti' };
  return null;
}
// VO2 máx: Garmin › el tuyo › estimado con tu mejor potencia de 5 min (fórmula ACSM: 10,8 × W/kg + 7)
function vo2Now() {
  const e = ext().vo2;
  if (e?.v) return { v: e.v, note: fromApp(e) + (e.cycling ? ' (bici)' : '') };
  if (Number(settings.vo2max)) return { v: Number(settings.vo2max), note: 'introducido por ti' };
  const p5 = records().best[300];
  if (p5 && settings.riderKg) return { v: Math.round((10.8 * p5 / settings.riderKg + 7) * 10) / 10, note: 'estimado con tu mejor 5 min' };
  return null;
}
function histDetail(x) {
  const parts = [];
  if (x.kind === 'outdoor') parts.push(`+${fmtN(x.ascent)} m`);
  if (x.avgP) parts.push(`${fmtN(x.avgP)} W med`, `NP ${fmtN(x.np)}`);
  if (x.tss) parts.push(`TSS ${fmtN(x.tss)}`);
  if (x.hrAvg) parts.push(`FC ${fmtN(x.hrAvg)} / ${fmtN(x.hrMax)}`);
  return parts.join(' · ');
}
// ---------- Apartado «Tu FTP» ----------
// Modo automático: el FTP sube solo cuando tus salidas de los últimos 90 días muestran más potencia.
// Para bajarlo se propone con un botón (una racha de salidas suaves no debe bajarlo sin preguntar).
function setFtp(v) {
  settings.ftp = Math.round(v);
  localStorage.setItem('rodillo3d.settings', JSON.stringify(settings));
  localStorage.setItem('rodillo3d.ftpSrc', settings.autoFtp ? 'auto' : 'manual');
  fillSettings();
}
function syncAutoFtp() {
  if (!settings.autoFtp) return null;
  const { est } = ftpInsight();
  if (!est || est <= settings.ftp) return null;
  const from = settings.ftp;
  setFtp(est);
  return { from, to: est };
}
function renderFtpCard() {
  const auto = !!settings.autoFtp;
  const ins = ftpInsight();
  $('ftp-val').textContent = fmtN(settings.ftp);
  $('ftp-wkg').textContent = settings.riderKg ? `${fmtN(settings.ftp / settings.riderKg, 2)} W/kg` : '';
  const src = localStorage.getItem('rodillo3d.ftpSrc');
  $('ftp-src').textContent = auto ? (src === 'auto' ? 'Calculado con tus salidas y tus sesiones en rodillo' : 'Se actualizará con tus salidas y tus sesiones en rodillo') : 'Introducido por ti';
  for (const b of document.querySelectorAll('#ftp-card [data-mode]')) b.setAttribute('aria-checked', String((b.dataset.mode === 'auto') === auto));
  $('ftp-manual').hidden = auto;
  $('ftp-auto').hidden = !auto;
  const fecha = (t) => new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  $('ftp-basis').innerHTML = !ins.n
    ? 'Aún no hay salidas con potencia de los últimos 3 meses. Mientras tanto se usa el FTP actual. <b>Importa tus salidas</b> o haz una sesión de al menos 20 minutos.'
    : !ins.b20
      ? `Tienes ${ins.n} ${ins.n === 1 ? 'salida' : 'salidas'} con potencia, pero ninguna con un esfuerzo de 20 minutos seguidos. Con una así la app ya puede calcularlo.`
      : `Estimado: <b>${fmtN(ins.est)} W</b>. Sale de tu mejor potencia de 20 minutos (${fmtN(ins.b20)} W el ${fecha(ins.d20)}) × 95 %${ins.b60 ? `, comparada con tu mejor hora (${fmtN(ins.b60)} W)` : ''}.`;
  const LV = ['Sin datos', 'Precisión baja', 'Precisión media', 'Precisión alta'];
  $('ftp-meter-bar').style.width = `${Math.min(100, ins.level === 0 ? 4 : ins.level === 1 ? 25 : Math.max(45, (Math.min(ins.n, 10) / 10) * 100))}%`;
  $('ftp-meter-txt').textContent = `${LV[ins.level]} · ${ins.n} de 10 salidas con potencia recomendadas (últimos 3 meses)`;
  const lower = auto && ins.level >= 2 && ins.est && ins.est < settings.ftp * 0.97;
  $('ftp-lower').hidden = !lower;
  if (lower) $('ftp-lower').textContent = `Tus salidas recientes apuntan a ${fmtN(ins.est)} W. Usar ese FTP`;
}
for (const b of document.querySelectorAll('#ftp-card [data-mode]')) {
  b.addEventListener('click', () => {
    const auto = b.dataset.mode === 'auto';
    if (auto === !!settings.autoFtp) return;
    settings.autoFtp = auto;
    localStorage.setItem('rodillo3d.settings', JSON.stringify(settings));
    fillSettings();
    if (!auto) localStorage.setItem('rodillo3d.ftpSrc', 'manual');
    const ch = syncAutoFtp();
    renderProfile(); renderHome();
    toast(ch ? `FTP calculado: ${ch.to} W` : auto ? 'La app irá ajustando tu FTP con tus salidas' : 'Ahora tu FTP lo pones tú', 3000);
  });
}
$('ftp-tests').onclick = () => { go('workouts'); setTimeout(() => openWkCat('tests'), 30); };
$('ftp-lower').onclick = () => { const { est } = ftpInsight(); if (est) { setFtp(est); renderProfile(); renderHome(); toast(`FTP: ${est} W`); } };
$('ftp-howto').onclick = (e) => {
  e.preventDefault();
  const d = document.querySelector('#pg-profile .imp details.howto');
  if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
};
$('set-ftp').addEventListener('change', () => localStorage.setItem('rodillo3d.ftpSrc', 'manual'));

function renderProfile() {
  renderFtpCard();
  const ftp = settings.ftp, kg = settings.riderKg;
  const est = estimateFtp();
  const t = totals();
  const hm = hrMaxNow(), hr0 = hrRestNow(), vo2 = vo2Now(), sv = ext().strava;
  const cm = Number(settings.heightCm);
  $('prof-kpis').innerHTML =
    kpi('FTP actual', fmtN(ftp), 'W', sv?.ftp ? `en Strava: ${fmtN(sv.ftp)} W` : '') +
    kpi('FTP estimado', est ? fmtN(est) : '–', est ? 'W' : '', est ? '95 % de tu mejor 20 min' : 'necesita un esfuerzo de 20 min') +
    kpi('W/kg al FTP', fmtN(ftp / kg, 2)) +
    (cm ? kpi('IMC', fmtN(kg / (cm / 100) ** 2, 1)) : '') +
    kpi('FC máxima', hm ? fmtN(hm.v) : '–', hm ? 'ppm' : '', hm?.note || 'pon tu año de nacimiento') +
    kpi('FC en reposo', hr0 ? fmtN(hr0.v) : '–', hr0 ? 'ppm' : '', hr0?.note || 'escríbela arriba o trae Garmin') +
    kpi('VO2 máx', vo2 ? fmtN(vo2.v, 1) : '–', vo2 ? 'ml/kg/min' : '', vo2?.note || 'necesita un esfuerzo de 5 min') +
    kpi('Sesiones', fmtN(t.n)) + kpi('Distancia', fmtN(t.km, t.km < 10 ? 1 : 0), 'km') +
    kpi('Tiempo', fmtN(t.s / 3600, 1), 'h') + kpi('Desnivel', fmtN(t.up), 'm');
  const best = records().best;
  const NAMES = { 5: '5 s', 60: '1 min', 300: '5 min', 1200: '20 min', 3600: '60 min' };
  $('prof-best').innerHTML = WINDOWS.map((w) =>
    kpi(NAMES[w], best[w] ? fmtN(best[w]) : '–', best[w] ? 'W' : '', best[w] ? `${fmtN(best[w] / kg, 2)} W/kg` : '')).join('');
  let lo = 0;
  $('prof-zones').innerHTML = POWER_ZONES.map((z) => {
    const hi = z.max === Infinity ? null : Math.round(z.max * ftp);
    const row = `<div class="zone-row" style="border-left-color:${z.color}"><b>${z.name.split(' ')[0]}</b><span>${z.name.split(' ').slice(1).join(' ')}</span><span>${hi ? `${lo}–${hi - 1} W` : `más de ${lo} W`}</span></div>`;
    lo = hi;
    return row;
  }).join('');
  // Zonas de pulso: con FC en reposo, método Karvonen (reserva de pulso); si no, % de la FC máxima
  const HRZ = [['Z1', 'Recuperación', 0.5, 0.6, '#7f8c8d'], ['Z2', 'Resistencia', 0.6, 0.7, '#3498db'], ['Z3', 'Tempo', 0.7, 0.8, '#27ae60'], ['Z4', 'Umbral', 0.8, 0.9, '#f39c12'], ['Z5', 'Máximo', 0.9, 1, '#e74c3c']];
  if (hm) {
    const r0 = hr0?.v || 0;
    const at = (f) => Math.round(r0 + f * (hm.v - r0));
    $('prof-hrzones').innerHTML = HRZ.map(([z, n, a, b, c]) => `<div class="zone-row" style="border-left-color:${c}"><b>${z}</b><span>${n}</span><span>${at(a)}–${b === 1 ? hm.v : at(b) - 1} ppm</span></div>`).join('');
    $('prof-hrz-note').textContent = r0 ? 'Calculadas con tu FC máxima y en reposo (reserva de pulso).' : 'Calculadas con tu FC máxima. Si pones tu FC en reposo, serán más precisas.';
  } else { $('prof-hrzones').innerHTML = ''; $('prof-hrz-note').textContent = 'Pon tu año de nacimiento o tu FC máxima para verlas.'; }
  const h = history().slice(0, 10);
  $('prof-hist').innerHTML = h.length ? h.map((x) =>
    `<div class="hrow"><span><b>${x.kind === 'outdoor' ? '<em class="xtag">Exterior</em> ' : ''}${esc(x.route)}</b><br><small>${new Date(x.date).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })}</small></span>` +
    `<span>${fmtN(x.km, 1)} km · ${fmtTime(x.time)}<br><small>${histDetail(x)}</small><span class="hfit" data-date="${x.date}"></span></span></div>`).join('')
    : '<p class="mut">Aún no hay sesiones. Cuando termines una, aparecerá aquí.</p>';
  fillHistoryFiles();
}

// ---------- Rutas ----------
let routeTab = 'app';
let lastLoadedText = ''; // GPX de la ruta elegida (para el respaldo de la salida)
let pendingResume = null; // salida recuperada que se va a seguir rodando
let selectedKey = null;
for (const b of document.querySelectorAll('#pg-route [data-tab]')) {
  b.addEventListener('click', () => {
    routeTab = b.dataset.tab;
    for (const o of document.querySelectorAll('#pg-route [data-tab]')) o.setAttribute('aria-pressed', String(o === b));
    $('tab-app').hidden = routeTab !== 'app';
    $('tab-mine').hidden = routeTab !== 'mine';
    $('tab-world').hidden = routeTab !== 'world';
    $('tab-create').hidden = routeTab !== 'create';
    if (routeTab === 'world') renderWorld();
    if (routeTab === 'create') creator.show();
  });
}
// «Crear mi propia ruta»: al guardar, queda en «Mis rutas» y se elige como cualquier GPX importado
const creator = initCreator({
  $, toast,
  save: async (r) => {
    const rec = await myRoutes.save(r);
    await renderRoutes();
    pickRoute('m' + rec.id);
    $('route-detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return rec;
  },
});
const ROUTE_ICO = '<span class="ico"><svg viewBox="0 0 24 24"><path d="M3 18l5-8 4 5 3-4 6 7z"/></svg></span>';
function routeCard(key, title, sub, del) {
  return `<div class="rcard${selectedKey === key ? ' on' : ''}" role="button" tabindex="0" data-key="${key}">${ROUTE_ICO}` +
    `<span><b>${esc(title)}</b><small>${esc(sub)}</small></span>` +
    (del ? `<button class="del" data-del="${key}">Borrar</button>` : '<span></span>') + '</div>';
}
async function renderRoutes() {
  $('tab-app').innerHTML = SAMPLES.map((x, i) => routeCard('s' + i, x.label, x.meta)).join('') +
    '<h4 class="rl-head">Fuera de la Tierra</h4>' +
    PLANET_ROUTES.map((r) => routeCard('p' + r.id, r.name, `${PLANETS[r.planet].name} · ${fmtN(r.km, 1)} km · +${fmtN(r.gain)} m · ${r.desc}`)).join('');
  let mine = [];
  try { mine = await myRoutes.list(); } catch (e) { console.warn(e); }
  $('mine-list').innerHTML = mine.length
    ? mine.map((r) => routeCard('m' + r.id, r.name, `${fmtN(r.km, 1)} km · +${fmtN(r.gain)} m · añadida el ${new Date(r.added).toLocaleDateString('es-ES')}`, true)).join('')
    : '<p class="mut">Todavía no has guardado ningún track. Añade uno arriba.</p>';
}
async function pickRoute(key) {
  selectedKey = key;
  for (const c of document.querySelectorAll('#pg-route .rcard')) c.classList.toggle('on', c.dataset.key === key);
  $('route-detail').hidden = false;
  $('btn-start').disabled = true;
  $('rd-save-wrap').hidden = true;
  if (key[0] === 'w') return pickWorld(key);
  if (key[0] === 'p') {
    // Marte y la Luna: el GPX y el relieve de alrededor ya están recortados en samples/ (ver planets.js)
    const r = PLANET_ROUTES.find((o) => 'p' + o.id === key);
    $('rd-name').textContent = r.name;
    setRouteStatus('Cargando ruta…');
    try { await loadPlanetWindow(`samples/planet-${r.id}.dem.json?v=214`); } catch (e) { console.warn('Relieve recortado no disponible', e); }
    const t = await (await fetch(`samples/planet-${r.id}.gpx?v=214`)).text();
    if (selectedKey === key) { await loadText(t, r.name, r.name); if (route) route.pid = r.id; }
    return;
  }
  if (key[0] === 's') {
    const x = SAMPLES[Number(key.slice(1))];
    $('rd-name').textContent = x.label;
    setRouteStatus('Cargando ruta…');
    const r = await fetch(x.file + '?v=214');
    await loadText(await r.text(), x.label, x.label);
    // Detalles exactos del mapa ya descargados para las rutas de la app (gradas, gasolineras, estatuas…)
    if (route) route.osmUrl = x.file.replace(/\.gpx$/, '.osm.json') + '?v=214';
    // y los edificios del Catastro, si están preparados (tools/catastro_wfs.py); si no, se piden al pulsar Visor o Pedalear
    if (route && x.catastro) route.catUrl = x.file.replace(/\.gpx$/, '.catastro.json') + '?v=214';
  } else {
    const rec = await myRoutes.get(key.slice(1));
    $('rd-name').textContent = rec.name;
    await loadText(rec.text, rec.name, rec.name, rec.wid);
  }
}
for (const list of ['tab-app', 'mine-list']) {
  $(list).addEventListener('click', async (e) => {
    const del = e.target.closest('[data-del]');
    if (del) {
      e.stopPropagation();
      const id = del.dataset.del.slice(1);
      if (!confirm('¿Borrar esta ruta de «Mis rutas»?')) return;
      await myRoutes.remove(id);
      if (selectedKey === del.dataset.del) { selectedKey = null; route = null; $('route-detail').hidden = true; }
      renderRoutes();
      return;
    }
    const card = e.target.closest('.rcard');
    if (card) pickRoute(card.dataset.key);
  });
  $(list).addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.closest('.wk-card')?.click(); });
}


// ---------- Rutas del mundo (OpenStreetMap) ----------
const WR_VER = '1';
const WR_PAGE = 10; // se muestran de 10 en 10
const wr = { cont: 'eu', iso: 'ES', list: [], items: [], shown: WR_PAGE, worldGpx: null };
async function renderWorld() {
  $('wr-conts').innerHTML = CONTINENTS.map((c) => `<button data-cont="${c.id}" aria-pressed="${c.id === wr.cont}">${esc(c.name)}</button>`).join('');
  const cont = CONTINENTS.find((c) => c.id === wr.cont);
  if (!cont.countries.some(([iso]) => iso === wr.iso)) wr.iso = cont.countries[0][0];
  $('wr-countries').innerHTML = cont.countries.map(([iso, name]) => {
    const c = cachedCountry(iso);
    return `<button data-iso="${iso}" aria-pressed="${iso === wr.iso}">${esc(name)}${c ? ` <small>${fmtN(c.length)}</small>` : ''}</button>`;
  }).join('');
  showCountry();
}
// Al elegir país no se descarga nada: si ya está guardado se enseña; si no, se espera a «Buscar»
function showCountry() {
  wrLoading++;
  wr.search = null;
  const c = cachedCountry(wr.iso);
  wr.list = c || []; wr.shown = WR_PAGE;
  $('wr-refresh').hidden = !c;
  if (c) return filterWorld();
  $('wr-list').innerHTML = '';
  $('wr-more').hidden = true;
  const country = CONTINENTS.flatMap((x) => x.countries).find(([iso]) => iso === wr.iso)?.[1] || wr.iso;
  $('wr-status').textContent = `Escribe un pueblo, provincia o nombre de ruta y pulsa «Buscar». Con el buscador vacío, «Buscar» trae todas las rutas de ${country}.`;
}
let wrLoading = 0;
async function loadCountry(refresh = false) {
  const my = ++wrLoading;
  wr.search = null;
  const cached = !refresh && cachedCountry(wr.iso);
  let tick = null;
  if (!cached) {
    $('wr-list').innerHTML = ''; $('wr-more').hidden = true;
    const t0 = Date.now();
    const say = () => { $('wr-status').textContent = `Pidiendo todas las rutas del país a OpenStreetMap… ${Math.round((Date.now() - t0) / 1000)} s. Solo la primera vez tarda (hasta un par de minutos); luego queda guardado en el dispositivo y sale al momento.`; };
    say(); tick = setInterval(() => { if (my === wrLoading) say(); }, 1000);
  }
  let list;
  try { list = cached || await countryRoutes(wr.iso, { refresh }); }
  catch (e) { clearInterval(tick); if (my === wrLoading) $('wr-status').textContent = 'No se pudo cargar la lista (' + (e.message || e) + '). Prueba otra vez en un rato o busca un pueblo o provincia.'; return; }
  clearInterval(tick);
  if (my !== wrLoading) return;
  wr.list = list; wr.shown = WR_PAGE;
  $('wr-refresh').hidden = false;
  const b = document.querySelector(`#wr-countries [data-iso="${wr.iso}"]`);
  if (b && !b.querySelector('small')) b.insertAdjacentHTML('beforeend', ` <small>${fmtN(list.length)}</small>`);
  filterWorld();
}
function filterWorld() {
  const q = $('wr-q').value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const type = $('wr-type').value, net = $('wr-net').value;
  const [lo, hi] = ($('wr-km').value || '0-999999').split('-').map(Number);
  const norm = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  wr.items = wr.list.filter((r) => (!type || (type === 'mtb') === r.mtb) && (!net || r.net === net) &&
    (!$('wr-km').value || (r.km != null && r.km >= lo && r.km <= hi)) &&
    (!q || wr.search || norm(`${r.name} ${r.ref} ${r.from} ${r.to}`).includes(q)));
  const country = CONTINENTS.flatMap((c) => c.countries).find(([iso]) => iso === wr.iso)?.[1] || wr.iso;
  $('wr-status').textContent = wr.search ? `${fmtN(wr.items.length)} ${wr.items.length === 1 ? 'ruta' : 'rutas'}: ${wr.search}${wr.items.length !== wr.list.length ? ` (${fmtN(wr.list.length)} sin filtros)` : ''}.` : `${country}: ${fmtN(wr.items.length)} rutas${wr.items.length !== wr.list.length ? ` de ${fmtN(wr.list.length)}` : ''}. Para una zona, escribe un pueblo, provincia o nombre de ruta y pulsa «Buscar».`;
  $('wr-list').innerHTML = wr.items.slice(0, wr.shown).map((r) => {
    const sub = [r.netName, r.km ? `${fmtN(r.km, r.km < 10 ? 1 : 0)} km` : null, r.from && r.to ? `${r.from} – ${r.to}` : r.ref].filter(Boolean).join(' · ');
    return routeCard('w' + r.id, r.name, sub);
  }).join('') || '<p class="mut">No hay rutas con esos filtros.</p>';
  $('wr-more').hidden = wr.items.length <= wr.shown;
  $('wr-more').textContent = `Ver ${Math.min(WR_PAGE, wr.items.length - wr.shown)} más (quedan ${fmtN(wr.items.length - wr.shown)})`;
}
$('wr-conts').addEventListener('click', (e) => { const b = e.target.closest('[data-cont]'); if (b) { wr.cont = b.dataset.cont; renderWorld(); } });
$('wr-countries').addEventListener('click', (e) => { const b = e.target.closest('[data-iso]'); if (!b) return; wr.iso = b.dataset.iso; for (const x of document.querySelectorAll('#wr-countries [data-iso]')) x.setAttribute('aria-pressed', String(x === b)); showCountry(); });
for (const id of ['wr-type', 'wr-net', 'wr-km']) $(id).onchange = () => { wr.shown = WR_PAGE; filterWorld(); };
$('wr-q').oninput = () => { if (wr.search) { wr.search = null; wr.list = cachedCountry(wr.iso) || []; } wr.shown = WR_PAGE; if (wr.list.length) filterWorld(); };
// «Buscar» o Intro: con texto, rutas por esa zona o con ese nombre; vacío, todas las del país elegido
async function worldSearch() {
  const q = $('wr-q').value.trim();
  if (!q) return loadCountry();
  if (q.length < 2) return;
  const my = ++wrLoading;
  $('wr-status').textContent = 'Buscando rutas por esa zona y por nombre…';
  try {
    const r = await searchWorld(q, wr.iso);
    if (my !== wrLoading) return;
    wr.list = r.list; wr.search = r.place ? `por la zona de ${r.place}, o con «${q}» en el nombre` : `«${q}» en el nombre`; wr.shown = WR_PAGE; filterWorld();
  } catch (err) { $('wr-status').textContent = 'No se pudo buscar: ' + (err.message || err); }
}
$('wr-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); worldSearch(); } });
$('wr-go').onclick = worldSearch;
$('wr-more').onclick = () => { wr.shown += WR_PAGE; filterWorld(); };
$('wr-refresh').onclick = () => loadCountry(true);
$('wr-list').addEventListener('click', (e) => { const c = e.target.closest('.rcard'); if (c) pickRoute(c.dataset.key); });
$('wr-list').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.closest('.rcard')?.click(); });
async function pickWorld(key) {
  const r = wr.list.find((x) => 'w' + x.id === key);
  $('rd-name').textContent = r?.name || 'Ruta';
  setRouteStatus('Descargando el track de OpenStreetMap…');
  try {
    const t = await routeTrack(Number(key.slice(1)));
    wr.worldGpx = t;
    await loadText(t.gpx, t.name, r?.name || t.name);
    if (t.cut) toast(`Ruta muy larga: se usan los primeros ${Math.round(t.km)} km`, 7000);
    if (t.pieces > 1) toast('En el mapa la ruta tiene cortes: se usa el tramo continuo más largo', 7000);
    $('rd-save-wrap').hidden = false;
  } catch (err) {
    setRouteStatus('No se pudo cargar: ' + (err.message || err));
  }
}
$('rd-save').onclick = async (e) => {
  e.preventDefault();
  if (!wr.worldGpx || !route) return;
  const rec = await myRoutes.save({ name: $('rd-name').textContent, text: wr.worldGpx.gpx, km: route.total / 1000, gain: route.gain, ...(selectedKey?.[0] === 'w' ? { wid: selectedKey.slice(1) } : {}) });
  if (selectedKey?.[0] === 'w') route.wid = selectedKey.slice(1);
  $('rd-save-wrap').hidden = true;
  toast('Guardada en «Mis rutas»');
  selectedKey = 'm' + rec.id;
  renderRoutes();
};

// Subir un GPX propio y ponerle nombre
let upload = null;
$('gpx-file').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    $('up-status').textContent = 'Leyendo el track…';
    const text = await f.text();
    const { name, pts } = parseGpx(text);
    await fillMissingElevation(pts, (p) => { $('up-status').textContent = `Obteniendo altitudes… ${Math.round(p * 100)} %`; });
    const r = buildRoute(name, pts);
    upload = { text, km: r.total / 1000, gain: r.gain };
    $('up-name').value = name && name !== 'Ruta' ? name : f.name.replace(/\.gpx$/i, '');
    $('up-status').textContent = `${fmtN(upload.km, 1)} km · +${fmtN(upload.gain)} m. Ponle el nombre que quieras y guárdala.`;
    $('up-save').disabled = false;
    $('up-name').focus();
  } catch (err) {
    upload = null;
    $('up-save').disabled = true;
    $('up-status').textContent = 'No se pudo leer el archivo: ' + err.message;
  }
});
$('up-save').onclick = async () => {
  if (!upload) return;
  const name = $('up-name').value.trim() || 'Mi ruta';
  const rec = await myRoutes.save({ name, ...upload });
  upload = null;
  $('up-save').disabled = true;
  $('up-name').value = '';
  $('up-status').textContent = `«${name}» guardada en tus rutas.`;
  await renderRoutes();
  pickRoute('m' + rec.id);
};

async function loadText(text, fallbackName, forceName, wid) {
  lastLoadedText = text;
  try {
    setRouteStatus('Procesando ruta…');
    const { name, pts, type } = parseGpx(text);
    // Rutas de Marte y de la Luna (<type>mars</type> o moon): se pasan a coordenadas virtuales (ver planets.js)
    const pl = planetOf(type);
    if (pl) toVirtual(pl, pts);
    else await fillMissingElevation(pts, (p) => setRouteStatus(`Obteniendo altitudes… ${Math.round(p * 100)} %`));
    route = buildRoute(forceName || (name && name !== 'Ruta' ? name : fallbackName), pts);
    route.type = type;
    if (wid) route.wid = wid; // ruta del mundo guardada: online, comparte sala con quien la abra desde «Rutas del mundo»
    route.planet = pl?.id; route.world = pl;
    // Fuera de la Tierra no hay clima ni 3D de Google: siempre cartoon y sin elegir el tiempo
    $('route-detail').querySelector('.wx-row').hidden = !!pl;
    $('route-detail').querySelector('.gfx').hidden = !!pl;
    $('rd-planet').hidden = !pl;
    $('set-wxResist').closest('label').style.display = pl ? 'none' : '';
    if (pl) $('rd-planet').textContent = `${pl.name}: gravedad ${String(pl.g).replace('.', ',')} m/s² (${Math.round((pl.g / 9.81) * 100)} % de la Tierra)` +
      `${pl.rho ? ', aire muy fino' : ', sin aire'}. La pendiente que llega al rodillo se ajusta a esa gravedad. ${pl.credit}.`;
    try { compeUI?.refresh(); } catch (e) { console.warn('Ritmos', e); }
    const climbs = route.climbs.length;
    setRouteStatus(
      `${(route.total / 1000).toFixed(1)} km · +${Math.round(route.gain)} m · ${climbs} subida${climbs === 1 ? '' : 's'} · bici de ${bikeKind() === 'montana' ? 'montaña' : 'carretera'}` +
      (pl ? ` · en ${pl.name}` : '')
    );
    $('btn-start').disabled = false;
  } catch (e) {
    console.error(e);
    setRouteStatus('Error: ' + e.message);
    $('btn-start').disabled = true;
  }
  try { onlineUI?.routeBox(); } catch (e) { console.warn('Online', e); }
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
log(`TENAX Indoor ${APP_VERSION} · ${navigator.userAgent}`);
log(`Bluetooth web: ${bleSupported() ? 'disponible' : 'NO disponible'}`);
trainer.addEventListener('data', (e) => {
  const d = e.detail;
  if (d.power !== undefined) { live.power = Math.max(0, d.power); live.tPower = performance.now(); }
  if (d.cadence !== undefined) live.cadence = d.cadence;
  if (d.hr && !hrm.connected) { live.hr = d.hr; live.tHr = performance.now(); }
});
trainer.addEventListener('disconnected', () => { if (!trainer.userClosed) toast('Rodillo desconectado, reintentando… Tu salida está guardada.', 6000); devStatus(); backupRide(); });
trainer.addEventListener('connected', devStatus);
trainer.addEventListener('lost', () => toast('No se pudo reconectar el rodillo. Pulsa 🚲 para conectarlo otra vez.', 8000));
hrm.addEventListener('lost', () => toast('No se pudo reconectar el pulso. Pulsa ❤ para conectarlo otra vez.', 8000));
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


// ---------- Entrenamientos estructurados (ERG) ----------
const WK_KEY = 'rodillo3d.workouts';
const myWorkouts = () => JSON.parse(localStorage.getItem(WK_KEY) || '[]');
const FAV_KEY = 'rodillo3d.wkfav';
const favWorkouts = () => JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
const zoneColor = (w) => powerZone(w, settings.ftp).color;
const LIB_VER = '2';
let wkPick = null, wkCat = null, wkShown = 30, wkItems = [], wkQuery = '';
const DONE_KEY = 'rodillo3d.wkdone';
const doneWorkouts = () => JSON.parse(localStorage.getItem(DONE_KEY) || '{}');
function markWorkoutDone(w) {
  const d = doneWorkouts();
  d[w.id] = { n: (d[w.id]?.n || 0) + 1, last: Date.now(), w: w.lib ? undefined : w };
  localStorage.setItem(DONE_KEY, JSON.stringify(d));
}
// Colores de las categorías: los de su zona de potencia, para leerlas de un vistazo
const WK_COLORS = { recuperacion: '#8d97a3', resistencia: '#3d8bfd', tempo: '#2fbf71', sweetspot: '#93b51c', umbral: '#e2b100', overunder: '#e0862a', vo2: '#f2652a', anaerobico: '#d9362b', sprint: '#9b4dff', piramide: '#23a39a' };
const WK_LIGHT = new Set(['umbral', 'sweetspot']);
const mins = (w) => totalTime(w) / 60;
// Vistas por objetivo: mezclan todas las categorías
const WK_GOALS = [
  { id: 'start', name: 'Para empezar', desc: 'Suaves (dureza 1 o 2) y de 60 min como mucho. Para coger el hábito o volver tras un parón.', color: '#5d6b22', all: true, f: (w) => !w.test && difficulty(w) <= 2 && mins(w) <= 60 },
  { id: 'short', name: 'Poco tiempo', desc: 'Hasta 35 minutos, de todos los tipos.', color: '#46551a', all: true, f: (w) => !w.test && mins(w) <= 35 },
  { id: 'tests', name: 'Tests de FTP', desc: 'Para saber tu FTP y que los vatios del ERG sean los tuyos. Repítelo cada 4 a 6 semanas.', color: '#c4561c', src: () => LIBRARY.filter((w) => w.test) },
  { id: 'long', name: 'Fondo largo', desc: 'Más de 2 horas para la base aeróbica.', color: '#34401a', all: true, f: (w) => !w.test && mins(w) > 120 },
  { id: 'tenax', name: 'Sesiones TENAX', desc: 'Las clásicas de la casa, una de cada tipo.', color: '#6f7d2e', src: () => LIBRARY.filter((w) => !w.test) },
  { id: 'fav', name: '★ Favoritos', desc: 'Los que has marcado con la estrella.', color: '#b8860b', src: () => favWorkouts() },
  { id: 'done', name: '✓ Ya hechos', desc: 'Los que has terminado alguna vez, con cuántas veces.', color: '#4b6b5a', all: true, f: (w) => doneWorkouts()[w.id] },
  { id: 'mine', name: 'Importados', desc: 'Los que has importado desde archivos.', color: '#55606b', src: () => myWorkouts() },
  { id: 'all', name: 'Todos', desc: 'La biblioteca completa.', color: '#2b3312', all: true, f: () => true },
];
let wkAll = null, wkIdx = null;
async function allWorkouts() {
  if (!wkAll) wkAll = [...LIBRARY, ...(await libraryAll(LIB_VER))];
  return [...wkAll, ...myWorkouts()];
}
const norm = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/(\d)\s*[x×]\s*(\d)/g, '$1×$2');
const catName = (w) => wkIdx?.categories.find((c) => c.id === w.cat)?.name || (w.test ? 'Test' : w.custom ? 'Importado' : 'TENAX');
const dots = (n) => '●'.repeat(n) + '○'.repeat(5 - n);
const LVL = ['', 'Muy suave', 'Suave', 'Media', 'Dura', 'Muy dura'];

// Perfil en miniatura con los colores de zona (SVG: ligero aunque haya muchas tarjetas)
function profileSvg(w) {
  const T = totalTime(w) || 1, ftp = settings.ftp;
  let x = 0, out = '';
  for (const b of w.blocks) {
    const f0 = b.free ? 0.55 : b.watts ? b.watts / ftp : b.from, f1 = b.free ? 0.55 : b.watts ? b.watts / ftp : b.to;
    const h0 = Math.min(1.6, f0) / 1.6 * 56, h1 = Math.min(1.6, f1) / 1.6 * 56, w2 = (b.dur / T) * 300;
    const col = b.free ? '#b9bcae' : powerZone(((f0 + f1) / 2) * 100, 100).color;
    out += `<path d="M${x.toFixed(1)} 60V${(60 - h0).toFixed(1)}L${(x + w2).toFixed(1)} ${(60 - h1).toFixed(1)}V60z" fill="${col}"/>`;
    x += w2;
  }
  return `<svg viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true">${out}</svg>`;
}
function wkMeta(w) {
  const tss = w.ramp ? null : w.tss ?? estimateTss(w);
  return `${fmtTime(totalTime(w))}${tss ? ` · TSS ≈ ${tss}` : ''}${w.custom ? ' · importado' : ''}`;
}
function wkCard(w, favs, done, mixed) {
  const d = difficulty(w), n = done[w.id]?.n || 0, tss = w.ramp ? null : w.tss ?? estimateTss(w);
  const tag = mixed && w.cat ? `<span class="wk-tag" style="--c:${WK_COLORS[w.cat]}">${esc(catName(w))}</span>` : '';
  return `<div class="wk-card${wkPick?.id === w.id ? ' on' : ''}" role="button" tabindex="0" data-wk="${esc(w.id)}">` +
    `<div class="wk-ttl">${tag}<b>${esc(w.short || w.name)}</b></div>` +
    `<div class="wk-prof">${profileSvg(w)}</div>` +
    `<div class="wk-foot"><span>⏱ ${fmtTime(totalTime(w))}</span>${tss ? `<span>${tss} TSS</span>` : ''}<span class="wk-lvl" title="Dureza: ${LVL[d]}">${dots(d)}</span>` +
    `<span class="wk-done${n ? ' on' : ''}" title="Veces terminado">✓ ${n}</span>` +
    `<button class="star${favs.has(w.id) ? ' on' : ''}" data-wkfav="${esc(w.id)}" title="Favorito">${favs.has(w.id) ? '★' : '☆'}</button>` +
    (w.custom ? `<button class="del" data-wkdel="${esc(w.id)}" title="Borrar">✕</button>` : '') + '</div></div>';
}
function tile(id, name, n, desc, color, light) {
  return `<button class="wk-tile${light ? ' lt' : ''}" data-cat="${id}" style="--c:${color}"><span class="wk-tn">${esc(name)}</span><span class="wk-tc">${n ?? '…'}</span><span class="wk-td">${esc(desc)}</span></button>`;
}
async function renderWorkoutHome() {
  try { wkIdx ||= await libraryIndex(LIB_VER); } catch (e) { console.warn(e); }
  const counts = {};
  const fill = () => {
    $('wk-goals').innerHTML = WK_GOALS.filter((g) => g.id !== 'mine' || myWorkouts().length)
      .map((g) => tile(g.id, g.name, counts[g.id], g.desc, g.color)).join('');
  };
  for (const g of WK_GOALS) if (g.src) counts[g.id] = g.src().length;
  fill();
  $('wk-types').innerHTML = (wkIdx?.categories || []).map((c) => tile(c.id, c.name, c.count, c.desc, WK_COLORS[c.id], WK_LIGHT.has(c.id))).join('') ||
    '<p class="mut">No se pudo cargar la biblioteca. ¿Hay conexión?</p>';
  try {
    const all = await allWorkouts();
    for (const g of WK_GOALS) if (g.all) counts[g.id] = all.filter(g.f).length;
    if (!wkCat && !wkQuery) fill();
  } catch (e) { console.warn(e); }
}
async function renderWorkouts() {
  $('wk-ftp').textContent = settings.ftp;
  const inView = !!(wkCat || wkQuery);
  $('wk-home').hidden = inView; $('wk-view').hidden = !inView;
  if (!inView) { $('wk-detail').hidden = true; return renderWorkoutHome(); }
  try { wkIdx ||= await libraryIndex(LIB_VER); } catch (e) { console.warn(e); }
  const goal = WK_GOALS.find((g) => g.id === wkCat), cat = wkIdx?.categories.find((c) => c.id === wkCat);
  let items, mixed = true;
  $('wk-list').innerHTML = '<p class="mut">Cargando…</p>';
  try {
    if (wkQuery) {
      const toks = norm(wkQuery).split(/\s+/).filter(Boolean);
      items = (await allWorkouts()).filter((w) => { const t = norm(`${w.name} ${catName(w)} ${Math.round(mins(w))} min`); return toks.every((k) => t.includes(k)); });
      $('wk-vtitle').textContent = `Resultados de «${wkQuery}»`;
      $('wk-cat-desc').textContent = 'En todos los entrenamientos: nombre, tipo y duración.';
    } else if (goal) {
      items = goal.src ? goal.src() : (await allWorkouts()).filter(goal.f);
      $('wk-vtitle').textContent = goal.name; $('wk-cat-desc').textContent = goal.desc;
    } else {
      items = await libraryCategory(wkCat, LIB_VER); mixed = false;
      $('wk-vtitle').textContent = cat?.name || ''; $('wk-cat-desc').textContent = cat?.desc || '';
    }
  } catch (e) { $('wk-list').innerHTML = '<p class="mut">No se pudo cargar. ¿Hay conexión?</p>'; return; }
  const [lo, hi] = ($('wk-dur').value || '0-99999').split('-').map(Number);
  const [l0, l1] = ($('wk-lvl').value || '1-5').split('-').map(Number);
  items = items.filter((w) => { const m = mins(w), d = difficulty(w); return m >= lo && m <= hi && d >= l0 && d <= l1; });
  const done = doneWorkouts(), sort = $('wk-sort').value;
  if (!(goal?.src && wkCat !== 'mine') || sort !== 't') {
    const key = { t: (w) => totalTime(w), s: (w) => w.tss ?? estimateTss(w), d: (w) => difficulty(w) * 1e5 + totalTime(w), h: (w) => -(done[w.id]?.n || 0), n: null }[sort];
    items = [...items].sort(key ? (p, q) => key(p) - key(q) : (p, q) => (p.short || p.name).localeCompare(q.short || q.name, 'es', { numeric: true }));
  }
  wkItems = items;
  const favs = new Set(favWorkouts().map((w) => w.id));
  $('wk-count').textContent = `${items.length} entrenamiento${items.length === 1 ? '' : 's'}`;
  $('wk-list').innerHTML = items.length ? items.slice(0, wkShown).map((w) => wkCard(w, favs, done, mixed)).join('')
    : `<p class="mut">${wkCat === 'fav' ? 'Aún no tienes favoritos: toca ☆ en cualquier entrenamiento.' : wkCat === 'done' ? 'Aún no has terminado ninguno.' : 'Ninguno con esos filtros.'}</p>`;
  $('wk-more').hidden = items.length <= wkShown;
  $('wk-more').textContent = `Ver más (quedan ${items.length - wkShown})`;
}
function openWkCat(id) {
  wkCat = id; wkQuery = ''; $('wk-q').value = ''; wkShown = 30;
  $('wk-dur').value = ''; $('wk-lvl').value = ''; $('wk-sort').value = 't';
  renderWorkouts();
  $('wk-view').scrollIntoView({ block: 'start' });
}
for (const id of ['wk-goals', 'wk-types']) $(id).addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (b) openWkCat(b.dataset.cat); });
$('wk-back').onclick = () => { wkCat = null; wkQuery = ''; $('wk-q').value = ''; renderWorkouts(); };
let wkQT = 0;
$('wk-q').addEventListener('input', () => {
  clearTimeout(wkQT);
  wkQT = setTimeout(() => { wkQuery = $('wk-q').value.trim(); if (wkQuery.length === 1) return; wkShown = 30; if (!wkQuery) wkCat = null; renderWorkouts(); }, 250);
});
$('wk-dur').onchange = () => { wkShown = 30; renderWorkouts(); };
$('wk-lvl').onchange = () => { wkShown = 30; renderWorkouts(); };
$('wk-sort').onchange = () => { wkShown = 30; renderWorkouts(); };
$('wk-more').onclick = () => { wkShown += 30; renderWorkouts(); };
$('wk-close').onclick = () => { $('wk-detail').hidden = true; wkPick = null; for (const c of document.querySelectorAll('#wk-list .wk-card')) c.classList.remove('on'); };
function showWorkout(w) {
  wkPick = w;
  for (const c of document.querySelectorAll('#wk-list .wk-card')) c.classList.toggle('on', c.dataset.wk === w.id);
  $('wk-detail').hidden = false;
  $('wk-name').textContent = w.name;
  const d = difficulty(w), n = doneWorkouts()[w.id]?.n || 0;
  $('wk-meta').textContent = wkMeta(w) + ` · dureza ${LVL[d].toLowerCase()} · con tu FTP de ${settings.ftp} W` + (n ? ` · hecho ${n} ${n === 1 ? 'vez' : 'veces'}` : '');
  $('wk-desc').textContent = w.desc || '';
  requestAnimationFrame(() => drawWorkout($('wk-chart'), w, settings.ftp, zoneColor));
}
$('wk-list').addEventListener('click', (e) => {
  const fav = e.target.closest('[data-wkfav]');
  if (fav) {
    e.stopPropagation();
    const id = fav.dataset.wkfav, list = favWorkouts();
    const on = list.some((w) => w.id === id);
    const w = wkItems.find((x) => x.id === id);
    localStorage.setItem(FAV_KEY, JSON.stringify(on ? list.filter((x) => x.id !== id) : [...list, w]));
    return renderWorkouts();
  }
  const del = e.target.closest('[data-wkdel]');
  if (del) {
    e.stopPropagation();
    if (!confirm('¿Borrar este entrenamiento importado?')) return;
    localStorage.setItem(WK_KEY, JSON.stringify(myWorkouts().filter((w) => w.id !== del.dataset.wkdel)));
    if (wkPick?.id === del.dataset.wkdel) { wkPick = null; $('wk-detail').hidden = true; }
    return renderWorkouts();
  }
  const card = e.target.closest('[data-wk]');
  if (card) showWorkout(wkItems.find((w) => w.id === card.dataset.wk));
});
$('wk-list').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.closest('.rcard')?.click(); });
$('wk-file').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const w = parseWorkoutFile(f.name, await f.text(), settings.ftp);
    localStorage.setItem(WK_KEY, JSON.stringify([...myWorkouts(), w]));
    $('wk-status').textContent = `«${w.name}» importado: ${w.blocks.length} bloques, ${fmtTime(totalTime(w))}.`;
    wkCat = 'mine';
    await renderWorkouts();
    showWorkout(w);
  } catch (err) { $('wk-status').textContent = 'No se pudo leer el archivo: ' + err.message; }
});
$('wk-go').onclick = () => { if (!wkPick) return; workout = wkPick; showRouteWorkout(); go('route'); toast(`Elige la ruta para «${workout.name}»`); };
function showRouteWorkout() {
  $('rd-workout').hidden = !workout;
  if (workout) $('rd-wk-name').textContent = `${workout.name} (${fmtTime(totalTime(workout))})`;
  $('btn-start').textContent = workout ? 'Empezar entrenamiento' : 'Empezar a pedalear';
  compeUI?.setWorkout(!!workout);
}
$('rd-wk-clear').onclick = () => { workout = null; showRouteWorkout(); };
$('go-diag').onclick = (e) => { e.preventDefault(); go('diag'); };

// Panel ERG durante la sesión
function wkHud(power) {
  const box = $('wk-box');
  box.hidden = !player;
  if (!player) return;
  const tgt = player.target;
  const erg = ergOn && !player.free && !player.done;
  $('wk-h-name').textContent = player.w.name;
  $('wk-h-target').textContent = player.done ? '✓' : tgt == null ? 'LIBRE' : tgt;
  $('wk-h-left').textContent = player.done ? 'terminado' : fmtTime(Math.ceil(player.blockLeft)).replace(/^0:0?/, '');
  const cb = player.comp?.[player.index], st = cb ? blockStars(cb.inT, cb.tot) : null;
  $('wk-h-block').textContent = player.done ? '¡Entrenamiento completado! Sigues rodando con la pendiente.' : `${player.block.label}${erg ? (st != null ? ' · ' + '★'.repeat(st) + '☆'.repeat(3 - st) : '') : tgt != null ? ' · ERG quitado: manda la pendiente' : ' · rodando con la pendiente'}`;
  const nx = player.next;
  $('wk-h-next').textContent = nx ? `Luego: ${nx.label} · ${nx.free ? 'libre' : player.nextTarget() + ' W'} · ${fmtTime(nx.dur).replace(/^0:0?/, '')}` : 'Último bloque';
  $('wk-bias').textContent = Math.round(player.bias * 100) + ' %';
  $('wk-erg').textContent = ergOn ? 'ERG ✓' : 'ERG ✗';
  $('wk-erg').classList.toggle('off', !ergOn);
  const diff = tgt ? (power - tgt) / tgt : 0;
  $('wk-h-target').parentElement.className = 'wk-now ' + (!erg || !tgt ? '' : Math.abs(diff) <= 0.05 ? 'ok' : diff < 0 ? 'low' : 'high');
  drawWorkout($('wk-h-chart'), player.w, settings.ftp, zoneColor, player.t);
}
$('wk-minus').onclick = () => { player?.nudge(-0.05); };
$('wk-plus').onclick = () => { player?.nudge(0.05); };
$('wk-skip').onclick = () => { player?.skip(); };
$('wk-erg').onclick = () => { ergOn = !ergOn; toast(ergOn ? 'ERG activado: el rodillo pone los vatios' : 'ERG quitado: el rodillo sigue la pendiente de la ruta'); };

// Estado del rodillo junto a la pendiente: lo que el rodillo ha confirmado que está aplicando
function trainerTile() {
  const el = $('v-tr');
  if (!trainer.connected) { el.hidden = true; return; }
  el.hidden = false;
  const d = trainer.diag, now = performance.now();
  if (!trainer.hasControl) { el.textContent = 'rodillo: solo lectura'; el.className = 'tr-state bad'; return; }
  const late = d.sent && (!d.ackAt || d.sentAt > d.ackAt) && now - d.sentAt > 1500;
  const a = d.acked;
  el.textContent = late ? 'rodillo: sin confirmar' : !a ? 'rodillo: esperando' :
    a.kind === 'erg' ? `rodillo: ERG ${a.watts} W ✓` : `rodillo: ${a.grade.toFixed(1).replace('.', ',')} % ✓`;
  el.className = 'tr-state ' + (late ? 'bad' : 'ok');
}

// ---------- Inicio ----------
let mode = 'ride'; // 'ride' = pedalear, 'viewer' = visor de terreno
$('btn-start').onclick = () => startSession('ride', pendingResume);
$('btn-viewer').onclick = () => startSession('viewer');

// Bici del ciclista: la de Ajustes, o automática según el tipo/nombre del GPX
function bikeKind() {
  const t = $('set-bikeType')?.value || settings.bikeType;
  if (t === 'carretera' || t === 'montana') return t;
  const txt = `${route?.type || ''} ${route?.name || ''}`;
  return /mountain|mtb|btt|monta|trail|enduro|xc\b|gravel|sender/i.test(txt) ? 'montana' : 'carretera';
}
let rideCam = 'rider';
const CAM_LABEL = { rider: 'Personaje', chase: 'Detrás alto', drone: 'Pájaro' };
function setRideCam(c) { rideCam = c; scene.setCameraMode(c); $('btn-cam').textContent = '🎥 ' + CAM_LABEL[c]; }
$('btn-cam').onclick = () => setRideCam({ rider: 'chase', chase: 'drone', drone: 'rider' }[rideCam]);

// ---------- Paneles que se pueden minimizar y volver a ampliar ----------
// Cada recuadro con data-min lleva un botón «–». Minimizado queda solo una pastilla «＋ Nombre» para ver el
// terreno; al tocarla vuelve entero. Se recuerda en este navegador.
const MIN_KEY = 'rodillo3d.minimized';
const minState = JSON.parse(localStorage.getItem(MIN_KEY) || '{}');
const minBoxes = [...document.querySelectorAll('#hud [data-min]')];
function setMin(box, on) {
  box.classList.toggle('is-min', on);
  const b = box.querySelector(':scope > .minbtn');
  b.textContent = on ? '＋ ' + box.dataset.min : '–';
  b.title = on ? 'Ampliar ' + box.dataset.min : 'Minimizar ' + box.dataset.min;
  minState[box.dataset.min] = on;
  localStorage.setItem(MIN_KEY, JSON.stringify(minState));
}
for (const box of minBoxes) {
  const b = document.createElement('button');
  b.className = 'minbtn';
  b.type = 'button';
  b.onclick = (e) => { e.stopPropagation(); setMin(box, !box.classList.contains('is-min')); };
  box.prepend(b);
  setMin(box, !!minState[box.dataset.min]);
}
// y se pueden mover (asa ✥) y agrandar o achicar (esquina ◢) con el dedo; ver js/boxdrag.js
initBoxDrag(minBoxes);
function toggleAllPanels() {
  const visible = minBoxes.filter((b) => b.offsetParent !== null || b.classList.contains('is-min'));
  const anyOpen = visible.some((b) => !b.classList.contains('is-min'));
  for (const b of visible) if (b.dataset.min !== 'Visor') setMin(b, anyOpen);
}
$('btn-panels').onclick = toggleAllPanels;
// Alturas reales del visor y de la barra de botones, para colocar encima el perfil sin taparlo
const ro = new ResizeObserver(() => {
  document.documentElement.style.setProperty('--vwh', $('viewer-bar').offsetHeight + 'px');
  document.documentElement.style.setProperty('--ctlh', document.querySelector('#hud .controls').offsetHeight + 'px');
  document.documentElement.style.setProperty('--toph', document.querySelector('#hud .hudtop').offsetHeight + 'px');
});
ro.observe($('viewer-bar')); ro.observe(document.querySelector('#hud .hudtop')); ro.observe(document.querySelector('#hud .controls'));
$('vw-panels').onclick = toggleAllPanels;
// rueda del ratón sobre los botones del visor: desplaza de lado
// Fila de botones del visor: también se arrastra con el ratón (clic y arrastrar), no solo con el dedo o la rueda.
{
  const vb = document.querySelector('#hud .vw-btns');
  let x0 = 0, s0 = 0, down = false, moved = false;
  vb.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('select, input')) return;
    down = true; moved = false; x0 = e.clientX; s0 = vb.scrollLeft;
  });
  window.addEventListener('pointermove', (e) => {
    if (!down) return;
    const dx = e.clientX - x0;
    if (!moved && Math.abs(dx) < 6) return;
    moved = true; vb.classList.add('dragging'); vb.scrollLeft = s0 - dx; e.preventDefault();
  });
  const end = () => { if (!down) return; down = false; vb.classList.remove('dragging'); };
  window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  // si se ha arrastrado, ese clic no pulsa el botón de debajo
  vb.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  vb.addEventListener('dragstart', (e) => e.preventDefault());
}
document.querySelector('#hud .vw-btns').addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.currentTarget.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });

// ---------- Pantalla táctil: la escena no se mueve al tocarla ----------
// En móvil y tablet solo responden los botones (minimizar, ampliar, menú, salir…). Arrastrar, pellizcar
// o tocar dos veces sobre el terreno no mueve la cámara ni hace zoom en la página.
const TOUCH = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
if (TOUCH) {
  document.documentElement.classList.add('touch');
  $('vw-cam').querySelector('option[value="free"]')?.remove();
  const scrollable = (t) => t.closest?.('.audit-list, #setup, .modal .card, select, .vw-btns, .md-body');
  const block = (e) => { if (!scrollable(e.target)) e.preventDefault(); };
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 || !scrollable(e.target)) e.preventDefault(); }, { passive: false });
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.addEventListener(ev, block, { passive: false });
  let lastTap = 0;
  document.addEventListener('touchend', (e) => {
    const now = Date.now();
    if (now - lastTap < 350 && !e.target.closest('button, select, input, a')) e.preventDefault(); // sin zoom por doble toque
    lastTap = now;
  }, { passive: false });
}

async function startSession(m, resume = null) {
  if (!route) return;
  if (m !== 'ride') resume = null;
  pendingResume = null;
  mode = m;
  readSettings();
  physics.riderKg = settings.riderKg;
  physics.bikeKg = settings.bikeKg;
  physics.setWorld(route.world || null);
  $('setup').hidden = true;
  $('hud').hidden = false;
  // En móvil y tableta se liberan los ciclistas 3D del inicio y de la tienda (cada uno tiene su propio WebGL):
  // el iPhone le quita el lienzo a la vista de la ruta si falta memoria y se queda en gris.
  if (/iPad|iPhone|Android|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent))) { releaseHome3D(); releaseShopPreview(); }
  const toon = settings.graphics === 'toon' || !!route.planet;
  $('cesium').hidden = toon;
  $('toon').hidden = !toon;
  if (toon) {
    if (!toonScene) {
      const { SceneCartoon } = await import('./cartoon.js?v=214');
      toonScene = new SceneCartoon('toon');
    }
    scene = toonScene;
  } else scene = realScene;
  if (!scene.ready) {
    await scene.init({ googleKey: settings.googleKey, ionToken: settings.ionToken });
    scene.ready = true;
    const sceneMode = scene.mode;
    toast(
      sceneMode === 'toon' ? 'Gráficos cartoon generados con OpenStreetMap y el relieve real' :
      sceneMode === 'google' ? `Terreno 3D fotorrealista de Google (vía ${scene.via})` :
      (scene.googleError ? `3D fotorrealista no disponible: ${scene.googleError}` : '') +
      (sceneMode === 'terrain' ? 'Relieve 3D con satélite (pon tu token de Cesium ion en Ajustes para el 3D fotorrealista)' :
      'Vista de satélite plana (sin relieve)'), 8000
    );
  }
  $('hud').classList.toggle('viewer', mode === 'viewer');
  if (mode === 'viewer') { viewer.speed = 15; $('vw-speed').value = '15'; } // cada vez que se abre el visor, en lento
  $('viewer-bar').hidden = mode !== 'viewer';
  viewer.target = 0; viewer.playing = false; updatePlayBtn();
  if (mode === 'viewer') { fillPlaces(); setOrbitSpin(false); }
  scene.orbit = 0; scene.aimDeg = 0;
  scene.mlyToken = settings.mlyToken;
  scene.raceType = settings.raceType; // avituallamientos civiles o militares (gráficos cartoon)
  scene.setRoute(route, bikeKind());
  if (!toon) namer.setRoute(route);
  setupMini(toon && !route.planet); // el minimapa realista es de la Tierra
  // Marte y la Luna: cielo y luz propios (cartoon.js), sin clima de la Tierra
  weather.configure(route.planet ? { mode: 'clear', hour: 'noon' } : { mode: settings.weather, hour: settings.weatherHour }, route.lat[0], route.lon[0], true);
  $('wx-box').hidden = !!route.planet;
  weather.tick(0, route.lat[0], route.lon[0]);
  scene.setLighting?.(settings.lighting);
  scene.applyWeather?.(weather, 0);
  wxHud(true);
  if (mode === 'viewer') vsim.reset(route, { world: route.world, ftp: settings.ftp, riderKg: settings.riderKg, bikeKg: settings.bikeKg });
  // Gráficos realistas: solo la vista de pájaro (es la que se ve pulida con el 3D de Google)
  $('btn-cam').hidden = !toon;
  $('vw-cam').hidden = !toon;
  if (!toon) scene.setCameraMode('drone');
  else if (mode === 'viewer') scene.setCameraMode($('vw-cam').value); else setRideCam(rideCam);
  hud.setRoute(route);
  distance = 0; physics.v = 0; stats.reset();
  // Carrera o grupeta: rivales simulados con sus tiempos, y sus muñecos (solo en cartoon)
  race = null;
  if ((mode === 'ride' && !workout && !resume) || mode === 'viewer') {
    try {
      // en el visor siempre hay ciclistas rondando alrededor (aunque al rodar se vaya solo)
      const cc = mode === 'viewer' ? compeUI?.viewerCfg() : compeUI?.session();
      if (cc) race = new Race(route, cc, { ftp: settings.ftp, kg: settings.riderKg, bikeKg: settings.bikeKg, equip: equipped(), mobile: document.documentElement.classList.contains('m') || matchMedia('(pointer: coarse)').matches, viewer: mode === 'viewer' });
    } catch (e) { console.warn('Carrera', e); race = null; }
  }
  // Online: entra en la sala de esta ruta con quien esté pedaleando en ella (solo al pedalear, nunca en el visor)
  stopOnline();
  if (mode === 'ride' && bridge.configured && loadOnline().on && loadOnline().name.length >= 2) {
    try {
      const w = roomOf(route, selectedKey, selectedKey?.[0] === 's' ? SAMPLES[Number(selectedKey.slice(1))]?.file : null);
      const meet = onlineUI?.takeMeet(w.room) || null;
      if (meet) race = null; // salida en grupo: sin rivales simulados
      const onTeams = [], cap = onlineIsMobile() ? 4 : 8; // equipaciones distintas que se preparan (cada una es una copia del ciclista)
      online = new OnlineSession(bridge,
        { name: loadOnline().name, cc: compeCfg().country || '', kg: settings.riderKg, sex: settings.sex === 'mujer' ? 'mujer' : 'hombre', kit: equipped() },
        { room: w.room, src: w.src, name: w.src ? route.name : '', total: route.total },
        { startAt: meet && onlineLobby.now < meet.at ? meet.at : 0, meet, offset: onlineLobby.offset,
          addTeam: (kit, sex, n) => {
            const pel = scene.peloton;
            if (!pel) return -1; // gráficos realistas: sin muñecos, solo la tabla
            if (onTeams.length >= cap) return onTeams[n % cap];
            const ti = pel.addTeam({ equip: kit, sex });
            onTeams.push(ti);
            return ti;
          } });
      online.onstatus = (st) => { onlineChip(); if (st === 'replaced') toast('El online se ha abierto en otra pestaña o aparato: aquí sigues rodando, pero sin ver a los demás', 9000); };
    } catch (e) { console.warn('Online', e); online = null; }
  }
  scene.setPeloton?.(race ? race.teams : online ? [] : null, !!online);
  $('hud').classList.toggle('race', !!race || !!online);
  $('race-chip').hidden = !race && !online;
  $('v-tr').hidden = true;
  player = mode === 'ride' && workout ? new WorkoutPlayer(workout, settings.ftp) : null;
  ergOn = true; workoutDoneShown = false;
  if (resume) applyResume(resume);
  wkHud(0);
  // Pantalla de precarga: el terreno de la salida y los primeros km se cargan antes de empezar
  $('preload').hidden = false;
  $('pl-bar').style.width = '0%';
  $('pl-pct').textContent = '0 %';
  const pre = scene.preload(route, distance, scene.preloadKm(), (p, txt) => {
    const pct = Math.floor(p * 100);
    $('pl-bar').style.width = pct + '%';
    $('pl-pct').textContent = pct + ' %';
    $('pl-text').textContent = txt;
  });
  $('pl-skip').onclick = () => pre.cancel();
  await pre.done;
  $('preload').hidden = true;
  startAudit();
  running = true; paused = false; finished = false;
  startTime = resume ? resume.meta.startTime : Date.now();
  rideTrainer = trainer.connected; lastBackup = 0;
  if (mode === 'ride') {
    if (resume) { rescue.resume(resume.meta.id, stats.sec.length); toast(`Seguimos desde el km ${fmtN(distance / 1000, 1)}`, 5000); }
    else rescue.begin(startTime, { key: selectedKey, name: route.name, total: route.total, gpx: route.planet ? lastLoadedText : routeGpx(route) });
  }
  if (online) { online.start(); onlineChip(); }
  if (mode === 'ride' && settings.liveOn) liveCast.start({ name: settings.liveName || settings.name, route, equip: equipped(), bikeKind: bikeKind(), priv: settings.livePrivate });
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

// Pendiente que se manda al rodillo: la de la pantalla, con la dificultad de Ajustes (100 % = exacta)
function trainerGrade(g) {
  // en Marte o la Luna, la subida pesa lo que pesa allí (el rodillo simula la gravedad de la Tierra)
  const k = (settings.difficulty / 100) * (route?.world ? route.world.g / 9.80665 : 1);
  return g < 0 && settings.descent === 'half' ? g * 0.5 * k : g * k;
}

// Clima en la física y en el rodillo: viento de cara o a favor (a la altura del ciclista sopla ~65 % de lo que
// marca la estación a 10 m), más rodadura con suelo mojado (+25 %) o nevado (+40 %) y aire más denso con frío.
let wxGrade = 0; // pendiente extra por el clima (%), suavizada
function weatherHeadwind() {
  const a = sampleAt(route, distance), b = sampleAt(route, Math.min(route.total, distance + 30));
  if (a.lat === b.lat && a.lon === b.lon) return 0;
  const hdg = (Math.atan2((b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 180) / Math.PI;
  const rel = ((weather.windDir + 180 - hdg) * Math.PI) / 180; // 0 = sopla hacia donde vas
  return -Math.cos(rel) * weather.cur.wind * 0.65;
}
function updateWeatherPhysics(dt, here) {
  const k = settings.wxResist === 'off' || route.planet ? 0 : settings.wxResist === 'half' ? 0.5 : 1;
  const t = weather.temp;
  physics.env.headwind = weatherHeadwind() * k;
  physics.env.crrMul = 1 + k * (0.25 * weather.wet + 0.4 * weather.cover);
  physics.env.rhoMul = t != null && k ? 288.15 / (273.15 + t) : 1;
  const g = k ? physics.weatherGrade(here.grade, here.ele) : 0;
  wxGrade += (g - wxGrade) * Math.min(1, dt / 2);
}

// ---------- Bucle ----------
function frame(now) {
  if (!running) return;
  const dt = Math.min(0.25, (now - lastFrame) / 1000);
  lastFrame = now;
  if (mode === 'viewer') { viewerFrame(now, dt); weatherFrame(dt); scene.render(route, distance, !viewer.playing || viewer.speed <= 60); showAhead(now); miniTick(now); requestAnimationFrame(frame); return; }

  const usingTrainer = trainer.connected;
  if (usingTrainer) rideTrainer = true;
  // Si el rodillo se cae a mitad de salida no se inventan vatios: se queda a 0 hasta que vuelva a conectar
  const trainerLost = rideTrainer && !usingTrainer;
  // ERG: el entrenamiento manda los vatios; sin rodillo, la simulación sigue al objetivo
  const ergTarget = player && ergOn && !player.done ? player.target : null;
  if (!usingTrainer && ergTarget != null && simWatts !== ergTarget) { simWatts = ergTarget; simRange.value = simWatts; $('sim-val').textContent = simWatts; }
  const power = usingTrainer ? (now - live.tPower < 3000 ? live.power : 0) : trainerLost ? 0 : simWatts;
  const cadence = usingTrainer ? (now - live.tPower < 3000 ? live.cadence : 0) : trainerLost ? 0 : (simWatts > 0 ? 85 + Math.round(Math.sin(now / 3000) * 3) : 0);
  const hr = now - live.tHr < 5000 ? live.hr : 0;
  const here = sampleAt(route, distance);
  if (now - lastBackup > 5000) { lastBackup = now; backupRide(); } // respaldo de la salida cada 5 s

  updateWeatherPhysics(dt, here);
  if (!paused && !finished) {
    // Salida en grupo: hasta la hora, todos esperan en la línea (se puede calentar: los vatios cuentan, la bici no avanza)
    const hold = online ? online.holdLeft() : 0;
    if (hold > 0) physics.v = 0;
    const v = hold > 0 ? 0 : physics.step(dt, power, here.grade, here.ele);
    const prevEle = here.ele;
    const moving = v > 0.1 || power > 0;
    let newDist = Math.min(route.total, distance + v * dt);
    const after = sampleAt(route, newDist);
    if (moving) {
      stats.add(dt, {
        power, cadence, hr, v, dEle: after.ele - prevEle,
        sample: { lat: after.lat, lon: after.lon, ele: after.ele, distance: stats.distance + v * dt, speed: v, hr, cadence },
      });
      if (player) { if (player.free) player.recordFree(power, dt); else if (ergOn) player.record(power, dt); player.tick(dt); } // el entrenamiento avanza mientras pedaleas
    }
    if (player?.done && !workoutDoneShown) { workoutDoneShown = true; toast('¡Entrenamiento completado! Sigues con la pendiente de la ruta', 6000); }
    // Con entrenamiento en marcha, la ruta vuelve a empezar si se acaba antes
    if (newDist >= route.total && player && !player.done) { newDist = 0; toast('Ruta completada: vuelta a empezar mientras termina el entrenamiento', 5000); }
    distance = newDist;
    race?.tick(dt);
    if (distance >= route.total) finish(true);
  }

  // Al rodillo, 4 veces por segundo como mucho: vatios en ERG, o la misma pendiente que se ve en pantalla.
  // El rodillo confirma cada orden; solo se envía si cambia (0,1 % o 1 W) y se repite cada 10 s por seguridad.
  if (usingTrainer && now - lastTrainerSend > 250) {
    lastTrainerSend = now;
    if (paused || finished) trainer.setSimulation(0);
    else if (ergTarget != null) trainer.setTargetPower(ergTarget);
    else trainer.setSimulation(trainerGrade(sampleAt(route, distance).grade) + wxGrade * settings.difficulty / 100);
  }
  const pos = sampleAt(route, distance);
  const ahead = sampleAt(route, Math.min(route.total, distance + 40));
  if (!finished) scene.update(pos, ahead.lat === pos.lat && ahead.lon === pos.lon ? sampleAt(route, distance - 40) : ahead,
    { dt: paused ? 0 : dt, speed: physics.v, cadence: paused ? 0 : cadence, power: paused ? 0 : live.power, ftp: settings.ftp }, sampleAt(route, Math.min(route.total, distance + 6)));
  if (online) online.tick({ d: distance, v: paused ? 0 : physics.v, p: paused ? 0 : power, cad: paused ? 0 : cadence, pause: paused && !finished, fin: finished, sim: !usingTrainer }, dt, now);
  if ((race || online) && !finished && scene.updatePeloton) {
    // los rivales simulados se paran con la pausa; las personas online siguen su marcha
    const bots = race ? race.others(distance, paused ? 0 : physics.v, paused ? 0 : cadence) : [];
    scene.updatePeloton(online ? bots.concat(online.others(distance, bots, 1.3 + (race?.group.length ? 0.55 : 0))) : bots, distance, online ? dt : paused ? 0 : dt);
  }

  if (now - lastHud > 250) {
    hud.update({
      stats, power, cadence, hr, v: physics.v, grade: pos.grade,
      ftp: settings.ftp, riderKg: settings.riderKg, distance,
    });
    trainerTile();
    if (player) wkHud(power);
    if (race || online) raceHud(power);
    if (online) { onlineChip(); onlineHold(); }
    lastHud = now;
  }
  liveCast.tick({ d: distance, p: paused ? 0 : power, hr, cad: paused ? 0 : cadence, v: paused ? 0 : physics.v, g: pos.grade, el: stats.elapsed, pause: paused, wx: settings.weather }, now);
  weatherFrame(dt);
  scene.render(route, distance);
  showAhead(now);
  miniTick(now);
  requestAnimationFrame(frame);
}

// Tabla «Ciclistas» en carrera y aviso pequeño en el móvil (puesto y quién va justo delante)
function raceHud(power, v = physics.v) {
  const listTop = $('rd-list').getBoundingClientRect().top;
  const floor = document.querySelector('#hud .bottom')?.getBoundingClientRect().top || innerHeight;
  const fit = Math.floor((floor - listTop - 34) / 35);
  const side = Math.max(1, Math.min(5, Math.floor((fit - 1) / 2))), wkg = (paused ? 0 : power) / settings.riderKg;
  const real = online ? online.rows(distance, v) : [];
  const b = race ? race.board(distance, v, wkg, side, settings.name || 'Tú', real)
    : onlineBoard(real, distance, wkg, side, online.me.name, online.me.cc, online.uv || !trainer.connected);
  for (const r of b.rows) {
    r.flag = (r.cc ? flagImg(r.cc) : '') + (r.online ? (r.sim ? '<em>sin rodillo</em>' : r.uv ? '<em>sin validar</em>' : '') : '');
    r.name = esc(r.name);
  }
  if (listTop > 0) hud.board(b);
  const gap = (s) => { const a = Math.abs(Math.round(s)), m = Math.floor(a / 60); return `${m}:${String(a % 60).padStart(2, '0')}`; };
  const t = !race && !real.length ? '<span>Online: solo tú por ahora</span>'
    : `<b>${b.pos}º</b><span>de ${b.total}</span>` + (b.ahead ? `<i>▲ ${gap(b.ahead.gap)} ${esc(b.ahead.name.split(' ').slice(-1)[0])}</i>` : '<i>¡En cabeza!</i>');
  if ($('race-chip').innerHTML !== t) $('race-chip').innerHTML = t;
}

// Cuenta atrás de la salida en grupo
function onlineHold() {
  const left = online ? online.holdLeft() : 0;
  $('on-hold').hidden = !(left > 0) || finished;
  if ($('on-hold').hidden) return;
  const s = Math.ceil(left), m = Math.floor(s / 60);
  $('on-hold-t').textContent = `${m}:${String(s % 60).padStart(2, '0')}`;
  const n = online.count;
  $('on-hold-n').textContent = (n ? `${n} más esperando contigo. ` : '') + 'Calienta: arrancáis todos a la vez';
}

// ---------- Clima ----------
let lastWx = 0;
function weatherFrame(dt) {
  const p = sampleAt(route, distance);
  weather.tick(dt, p.lat, p.lon);
  scene.applyWeather?.(weather, dt);
  const now = performance.now();
  if (now - lastWx > 1000) { lastWx = now; wxHud(); }
}
// Recuadro del clima: icono, temperatura y viento respecto a la marcha (de cara, a favor, lateral)
function wxHud(force) {
  if (!route) return;
  const l = weather.label();
  const set = (id, t) => { const el = $(id); if (el.textContent !== t) el.textContent = t; };
  set('wx-icon', l.icon);
  set('wx-temp', l.temp != null ? Math.round(l.temp) + '°' : '');
  const a = sampleAt(route, distance), b = sampleAt(route, Math.min(route.total, distance + 30));
  const hdg = (Math.atan2((b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 180) / Math.PI;
  const rel = ((l.windDir + 180 - hdg) % 360 + 360) % 360; // hacia dónde sopla, respecto a la marcha (0 = a favor)
  $('wx-arrow').style.transform = `rotate(${rel}deg)`;
  const kmh = Math.round(l.wind * 3.6);
  set('wx-wind', String(kmh));
  const side = kmh < 4 ? 'calma' : rel < 45 || rel > 315 ? 'a favor' : rel > 135 && rel < 225 ? 'de cara' : 'lateral';
  set('wx-sub', `${l.text} · viento ${side}`);
  const arrow = $('wx-arrow');
  arrow.className = kmh < 4 ? '' : side === 'de cara' ? 'head' : side === 'a favor' ? 'tail' : 'cross';
  const eff = mode === 'ride' && settings.wxResist !== 'off' && Math.abs(wxGrade) >= 0.05;
  $('wx-eff').hidden = !eff;
  if (eff) {
    const why = [kmh >= 4 && side !== 'lateral' ? `viento ${side}` : '', weather.wet > 0.2 ? 'suelo mojado' : '', weather.cover > 0.2 ? 'nieve' : ''].filter(Boolean).join(', ');
    set('wx-eff', `Rodillo ${wxGrade > 0 ? '+' : '−'}${Math.abs(wxGrade).toFixed(1).replace('.', ',')} %${why ? ' · ' + why : ''}`);
    $('wx-eff').className = 'wx-eff ' + (wxGrade > 0 ? 'up' : 'down');
  }
  $('wx-box').title = `${l.text}. ${l.source}. Toca para cambiar el clima o la hora.`;
  if (force) { $('wx-mode').value = weather.mode; $('wx-hour').value = weather.hour; }
}
$('wx-mode').innerHTML = $('set-weather').innerHTML;
$('wx-hour').innerHTML = $('set-weatherHour').innerHTML;
$('wx-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  $('wx-mode').value = weather.mode; $('wx-hour').value = weather.hour;
  $('wx-menu').hidden = !$('wx-menu').hidden;
});
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#wx-box')) $('wx-menu').hidden = true; });
for (const id of ['wx-mode', 'wx-hour']) {
  $(id).addEventListener('change', () => {
    settings.weather = $('wx-mode').value; settings.weatherHour = $('wx-hour').value;
    localStorage.setItem('rodillo3d.settings', JSON.stringify(settings));
    fillSettings();
    const p = sampleAt(route, distance);
    weather.configure({ mode: settings.weather, hour: settings.weatherHour }, p.lat, p.lon);
    wxHud(true);
    toast(PRESETS[settings.weather] ? `Clima: ${PRESETS[settings.weather].label}` : settings.weather === 'change' ? 'Clima cambiante' : 'Tiempo real en este punto de la ruta', 1800);
  });
}

// Indicador: hasta dónde está preparado el terreno 3D por delante
let lastAhead = 0;
// Cartel de arriba: el evento (nombre de la ruta), la población y la calle, plaza o camino (o la zona)
function showPlace() {
  const tag = $('place-tag');
  const p = scene.placeParts ? scene.placeParts() : namer.parts(distance);
  const ev = route?.name || '';
  tag.hidden = !ev && !p?.town;
  $('route-name').hidden = !tag.hidden; // el nombre del evento ya no va en la esquina
  if (tag.hidden) return;
  const set = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
  set('pt-event', ev); set('pt-town', p?.town || ''); set('pt-street', p?.street || '');

}
function showAhead(now) {
  if (now - lastAhead < 1000) return;
  lastAhead = now;
  showPlace();
  const el = $('terrain-ahead');
  if (!el || scene.scoutD == null || scene.mode === 'flat') { if (el) el.hidden = true; return; }
  const ready = Math.min(route.total, scene.scoutD);
  const lead = ready - distance;
  el.hidden = false;
  // en España, mientras llegan los edificios del Catastro de toda la ruta (ver cartoon.js, _catGet)
  const cat = scene._catFor === route && scene._catStat && !scene._catOff && scene._catStat.done < scene._catStat.want ? ` · edificios ${Math.round(scene._catStat.done / scene._catStat.want * 100)} %` : '';
  el.textContent = (ready >= route.total ? '3D preparado hasta la meta' : `3D preparado hasta el km ${(ready / 1000).toFixed(1)}`) + cat;
  el.className = 'terrain-ahead ' + (lead > 600 || ready >= route.total ? 'ok' : 'busy');
}

// ---------- Visor de terreno (sin pedalear) ----------
const viewer = { target: 0, playing: false, speed: 15, lastStatus: 0 }; // el visor parte siempre de «Lento»
function viewerFrame(now, dt) {
  orbitFrame(dt);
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
    { dt, speed: vis, cadence: vis > 0.5 ? 60 + vis * 2 : 0, power: vsim.power, ftp: settings.ftp }, sampleAt(route, Math.min(route.total, distance + 6)));
  // Carrera o grupeta también en el visor: el reloj es el del ciclista virtual al llegar a este punto
  if (race) {
    race.tickViewer(dt, vis);
    scene.updatePeloton?.(race.others(distance, vis, vis > 0.5 ? 60 + vis * 2 : 0), distance, dt);
  }
  if (now - lastHud > 200) {
    // Datos simulados: así se verá la pantalla al entrenar (un ciclista virtual a un ritmo según tu FTP)
    vsim.advanceTo(distance);
    hud.update({
      stats: vsim.stats, power: vsim.power, cadence: vsim.cadence, hr: vsim.hr, v: vsim.physics.v, grade: pos.grade,
      ftp: settings.ftp, riderKg: settings.riderKg, distance,
    });
    // tantas filas como quepan entre la tabla y el perfil de abajo
    const listTop = $('rd-list').getBoundingClientRect().top;
    const floor = document.querySelector('#hud .bottom')?.getBoundingClientRect().top || innerHeight;
    const fit = Math.floor((floor - listTop - 34) / 35);
    if (race) raceHud(vsim.power, vsim.physics.v);
    else hud.board(vsim.board(Math.max(1, Math.min(5, Math.floor((fit - 1) / 2)))));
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
    if (scene.audit && scene.audit.length !== viewer.auditN) { viewer.auditN = scene.audit.length; renderAudit(); }
  }
}
// ---------- Revisión automática (modo cartoon) ----------
function startAudit() {
  const b = $('vw-audit');
  b.hidden = !(mode === 'viewer' && scene.auditAll);
  if (b.hidden) return;
  b.textContent = 'Revisión: revisando…';
  scene.auditAll((d, n) => { b.textContent = `Revisión: ${Math.round((d / n) * 100)} %`; renderAudit(); })
    .then(() => renderAudit());
  renderAudit();
}
function renderAudit() {
  if (!scene.audit) return;
  const items = scene.audit;
  const doubts = items.filter((a) => a.level === 'doubt').length, fixes = items.filter((a) => a.level === 'fix').length;
  const b = $('vw-audit');
  if (scene.audited) b.textContent = doubts ? `Revisión: ${doubts} dudas` : 'Revisión: sin dudas';
  b.classList.toggle('warn', doubts > 0);
  $('audit-sum').textContent = `${scene.audited ? 'Ruta completa revisada' : 'Revisando la ruta…'} · ${doubts} dudosos · ${fixes} corregidos · ${items.length - doubts - fixes} notas`;
  if ($('audit-panel').hidden) return;
  const ol = $('audit-list');
  ol.innerHTML = '';
  const order = { doubt: 0, fix: 1, info: 2 };
  for (const a of [...items].sort((p, q) => order[p.level] - order[q.level] || p.d - q.d)) {
    const li = document.createElement('li');
    li.className = a.level;
    li.innerHTML = `<span class="dot"></span><b>km ${(a.d / 1000).toFixed(2)}</b><span></span><span class="acts"><button class="ghost">Ver</button><a class="ghost btn" target="_blank" rel="noopener">Mapa</a></span>`;
    li.children[2].textContent = a.text;
    li.querySelector('button').onclick = () => { viewer.playing = false; updatePlayBtn(); viewer.target = a.d; };
    li.querySelector('a').href = `https://www.google.com/maps/@${a.lat.toFixed(6)},${a.lon.toFixed(6)},90m/data=!3m1!1e3`;
    ol.appendChild(li);
  }
}
$('vw-audit').onclick = () => { $('audit-panel').hidden = !$('audit-panel').hidden; renderAudit(); };
$('audit-close').onclick = () => { $('audit-panel').hidden = true; };

function viewerJump(meters) {
  viewer.target = Math.max(0, Math.min(route.total, viewer.target + meters));
}
// Ir a un kilómetro concreto: salto directo (sin recorrer lo de en medio) y el terreno se prepara allí
function viewerGoto(m) {
  viewer.playing = false; updatePlayBtn();
  viewer.target = Math.max(0, Math.min(route.total, m));
  if (Math.abs(viewer.target - distance) > 300) distance = viewer.target;
}
$('vw-goto').onsubmit = (e) => {
  e.preventDefault();
  const km = parseFloat(String($('vw-goto-km').value).replace(',', '.'));
  if (!Number.isFinite(km) || !route) return;
  viewerGoto(km * 1000);
  $('vw-goto-km').blur();
  toast(`Kilómetro ${km.toLocaleString('es-ES')} de ${(route.total / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })}`, 1500);
};
// Lista «Ir a un sitio»: los sitios emblemáticos de la ruta (js/hitos.js) y sus subidas más grandes
function fillPlaces() {
  const sel = $('vw-place');
  const { places, climbs } = routePlaces(route);
  viewer.places = [...places, ...climbs];
  const kmTxt = (m) => (m / 1000).toFixed(1).replace('.', ',');
  const opt = (p) => { const o = document.createElement('option'); o.value = String(Math.round(p.d)); o.textContent = `${p.name} · km ${kmTxt(p.d)}`; return o; };
  sel.textContent = '';
  const first = document.createElement('option'); first.value = ''; first.textContent = '📍 Ir a un sitio…'; sel.append(first);
  const g1 = document.createElement('optgroup'); g1.label = 'Sitios emblemáticos'; g1.append(...places.map(opt)); sel.append(g1);
  if (climbs.length) { const g2 = document.createElement('optgroup'); g2.label = 'Subidas'; g2.append(...climbs.map(opt)); sel.append(g2); }
  sel.value = '';
}
$('vw-place').onchange = (e) => {
  if (e.target.value === '') return;
  const pl = viewer.places?.find((p) => String(Math.round(p.d)) === e.target.value);
  viewerGoto(Number(e.target.value));
  // Sitios con algo que ver (hitos.js, look): la vista queda mirando hacia allí, con el ciclista delante
  setOrbitSpin(false); scene.orbit = 0; scene.aimDeg = 0;
  if (pl?.look && scene.camMode !== 'free') {
    const i = Math.max(1, Math.min(route.n - 2, Math.round(pl.d / route.step)));
    const kx = Math.cos((route.lat[i] * Math.PI) / 180);
    const head = Math.atan2((route.lon[i + 1] - route.lon[i - 1]) * kx, route.lat[i + 1] - route.lat[i - 1]);
    const brg = Math.atan2((pl.look[1] - route.lon[i]) * kx, pl.look[0] - route.lat[i]);
    scene.orbit = brg - head; scene.aimDeg = pl.up || 0;
  }
  e.target.value = ''; e.target.blur();
};

// MODO ROTAR: con el visor parado se gira la vista alrededor del ciclista para ver el paisaje.
//  - arrastrando sobre la imagen (ratón o dedo): de lado gira, arriba y abajo inclina;
//  - con el botón «Rotar»: da la vuelta solo, despacio, hasta que se pulsa otra vez o se arranca el recorrido.
// Al arrancar («Recorrer») la vista vuelve sola detrás del ciclista. No hace nada con la cámara libre, que ya se mueve a mano.
const orbit = { spin: false };
function setOrbitSpin(on) { orbit.spin = on; $('vw-orbit').classList.toggle('on', on); $('vw-orbit').textContent = on ? '⏹ Rotar' : '🔄 Rotar'; }
function canOrbit() { return mode === 'viewer' && running && !viewer.playing && scene.camMode !== 'free'; }
$('vw-orbit').onclick = () => {
  if (scene.camMode === 'free') { toast('Con la cámara libre ya puedes mover la vista a mano.'); return; }
  if (viewer.playing) { viewer.playing = false; updatePlayBtn(); }
  setOrbitSpin(!orbit.spin);
};
function orbitFrame(dt) {
  const TAU = 2 * Math.PI;
  let o = scene.orbit || 0;
  if (viewer.playing || scene.camMode === 'free') {
    if (orbit.spin) setOrbitSpin(false);
    if (scene.aimDeg) { scene.aimDeg *= Math.exp(-dt * 4); if (Math.abs(scene.aimDeg) < 0.1) scene.aimDeg = 0; }
    if (o) { // vuelve detrás del ciclista por el lado corto
      o = ((o + Math.PI) % TAU + TAU) % TAU - Math.PI;
      o *= Math.exp(-dt * 4);
      if (Math.abs(o) < 0.002) o = 0;
    }
  } else if (orbit.spin) o += dt * 0.35; // una vuelta cada 18 s
  scene.orbit = o;
}
for (const id of ['toon', 'cesium']) {
  const el = $(id);
  let down = null;
  el.addEventListener('pointerdown', (e) => {
    if (!canOrbit() || (e.pointerType === 'mouse' && e.button !== 0) || !e.isPrimary) return;
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, ty: 0 };
    el.classList.add('orbiting');
    try { el.setPointerCapture(e.pointerId); } catch {}
  });
  el.addEventListener('pointermove', (e) => {
    if (!down || e.pointerId !== down.id) return;
    if (!canOrbit()) { down = null; el.classList.remove('orbiting'); return; }
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    down.x = e.clientX; down.y = e.clientY;
    if (dx && orbit.spin) setOrbitSpin(false);
    scene.orbit = (scene.orbit || 0) - (dx / Math.max(320, innerWidth)) * Math.PI * 1.6; // arrastrar todo el ancho ≈ 290°
    down.ty += dy;
    while (Math.abs(down.ty) >= 12) { const sg = Math.sign(down.ty); scene.tilt(-sg * 2); down.ty -= sg * 12; }
  });
  const end = (e) => { if (down && e.pointerId === down.id) { down = null; el.classList.remove('orbiting'); } };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}

function updatePlayBtn() { $('vw-play').textContent = viewer.playing ? '⏸ Pausa' : '▶ Recorrer'; }
$('vw-start').onclick = () => { viewer.target = 0; };
for (const b of document.querySelectorAll('#hud [data-vwj]')) b.onclick = () => viewerJump(Number(b.dataset.vwj)); // saltos de ±100, 200, 500 m y 1 km
$('vw-play').onclick = () => { viewer.playing = !viewer.playing; if (viewer.target >= route.total) viewer.target = 0; updatePlayBtn(); };
$('vw-speed').onchange = (e) => { viewer.speed = Number(e.target.value); };
$('vw-cam').onchange = (e) => scene.setCameraMode(e.target.value);
$('vw-exit').onclick = () => { $('audit-panel').hidden = true; running = false; race = null; scene.setPeloton?.(null); $('hud').classList.remove('race'); $('race-chip').hidden = true; viewer.playing = false; $('hud').hidden = true; $('setup').hidden = false; go('route'); };
// Clic en el perfil inferior: saltar a ese punto (en el visor)
$('profile').addEventListener('click', (e) => {
  if (mode !== 'viewer' || !route) return;
  const r = e.currentTarget.getBoundingClientRect();
  viewerGoto(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * route.total);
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
  if (player && ergOn && !player.done && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) player.nudge(e.key === 'ArrowUp' ? 0.05 : -0.05);
  else if (e.key === 'ArrowUp') nudgeSim(10);
  else if (e.key === 'ArrowDown') nudgeSim(-10);
  else if (e.key === '+' || e.key === '=') scene.zoom(-1);
  else if (e.key === '-') scene.zoom(1);
  else if (e.key === ' ') { e.preventDefault(); togglePause(); }
});

function finish(completed) {
  if (finished) return;
  finished = true;
  liveCast.stop();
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
  if (player) {
    const sm = player.summary();
    rows.unshift(['Entrenamiento', `${player.w.name} · ${player.done ? 'completado' : `${Math.round((player.t / player.total) * 100)} % hecho`}`]);
    const tr = player.testResult?.();
    if (tr) rows.splice(1, 0, ['Resultado del test', `FTP ≈ ${tr.ftp} W (media de ${tr.avg} W en el test). Tienes puesto ${ftp} W: cámbialo en Ajustes si quieres usarlo.`]);
    if (mode === 'ride' && (player.done || player.t >= player.total * 0.9) && !player.counted) { player.counted = true; markWorkoutDone(player.w); }
    if (sm.n) rows.splice(1, 0, ['Cumplimiento', `${'★'.repeat(Math.round((sm.stars / sm.max) * 5))}${'☆'.repeat(5 - Math.round((sm.stars / sm.max) * 5))} · ${sm.perfect} de ${sm.n} bloques clavados (±10 %)`]);
  }
  if (mode === 'ride' && stats.elapsed >= 60) {
    if (stats.sec.length) sessionFiles.save(startTime || Date.now(), fitName(startTime || Date.now()), sessionFit()).catch((e) => console.warn('FIT', e));
    const beaten = saveSession({
      date: startTime || Date.now(), route: player ? `${player.w.name} · ${route.name}` : route.name, km: stats.distance / 1000, time: stats.elapsed,
      ascent: stats.ascent, avgP: stats.avgPower, np: stats.np, tss: stats.tss(ftp), kcal: stats.kcal,
      hrAvg: stats.avgHr, hrMax: stats.hrMax, best: { ...stats.best },
      ...(player ? { wk: true, wkDone: !!player.done, wkPerfect: player.summary().perfect, wkBlocks: player.summary().n } : {}),
    });
    const ch = syncAutoFtp();
    if (ch) rows.push(['Nuevo FTP', `${ch.to} W (antes ${ch.from} W)`]);
    rows.push(['Puntos TENAX ganados', `+${fmtN(pointsFor(stats.distance / 1000, stats.ascent))} (tienes ${fmtN(points())})`]);
    if (beaten.length) {
      const N = { 5: '5 s', 60: '1 min', 300: '5 min', 1200: '20 min', 3600: '60 min' };
      rows.push(['Nuevas mejores marcas', beaten.map((w) => `${N[w]}: ${Math.round(stats.best[w])} W`).join(' · ')]);
    }
    const fresh = achvCheck();
    if (fresh.length) rows.push(['Logros y trofeos nuevos', esc(achvSummaryText(fresh))]);
  }
  if (online) {
    // en meta: los demás te ven llegar; a los 2 min se sale de la sala (no se queda «online» con el resumen abierto)
    const met = [...online.met];
    if (met.length) rows.push(['Online', `Has rodado con ${met.length} ciclista${met.length === 1 ? '' : 's'}: ${esc(met.slice(0, 6).join(', '))}${met.length > 6 ? '…' : ''}`]);
    try { online.tick({ d: distance, v: 0, p: 0, cad: 0, fin: completed, pause: !completed, sim: !trainer.connected }, 0); online._send(online.last, performance.now(), true); } catch (e) { console.warn('Online', e); }
    $('on-hold').hidden = true;
    clearTimeout(stopOnline.t); stopOnline.t = setTimeout(stopOnline, completed ? 120000 : 4000); // si se termina antes de la meta, se sale enseguida
    if (!race) scene.setPeloton?.(null);
  }
  let raceRes = null;
  if (race) {
    try { raceRes = race.result(race.t, completed, distance, settings.name || 'Tú'); } catch (e) { console.warn('Clasificación', e); }
    scene.setPeloton?.(null);
  }
  if (raceRes?.race) {
    rows.unshift(raceRes.me ? ['Clasificación', `<b>${raceRes.me.place}º de ${raceRes.rows.length}</b> · ${fmtHMS(raceRes.me.time)} (${raceRes.level === 'auto' ? 'tiempo estimado con tu FTP' : 'objetivo'} ${fmtHMS(raceRes.goal)})`]
      : ['Clasificación', `Retirado en el km ${fmtN(raceRes.ret.km, 1)} (ibas ${raceRes.ret.pos}º de ${raceRes.ret.total})`]);
  }
  $('summary-race').hidden = !raceRes?.race;
  if (raceRes?.race) $('summary-race').innerHTML = raceTable(raceRes);
  $('summary-title').textContent = completed ? (raceRes?.me?.place === 1 ? '¡Has ganado la carrera!' : raceRes?.me ? `¡Carrera terminada! ${raceRes.me.place}º` : '¡Ruta completada!') : 'Sesión terminada';
  $('summary-table').innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
  try { drawPlanetMap(); } catch (e) { console.warn('Mapa del planeta', e); }
  $('strava-up').textContent = bridge.strava ? 'Tu Strava está conectado: se sube con un toque.' : `Se descarga el archivo y se abre Strava: pulsa «Elegir archivo» y elige el ${route.world ? '.tcx' : '.fit'} descargado.`;
  $('btn-strava-manual').hidden = !!bridge.strava;
  $('btn-upload-strava').disabled = false;
  $('summary').hidden = false;
  if (settings.autoStrava && bridge.strava && mode === 'ride' && stats.elapsed >= 60) $('btn-upload-strava').click();
  try { scene.flyOverview(route); } catch (e) { console.warn('Vista final', e); }
  if (mode === 'ride') rescue.clear();
}
// Clasificación final: los 10 primeros y, si quedas más abajo, tu zona
function raceTable(res) {
  const rows = res.rows, me = res.me;
  const show = new Set(rows.slice(0, 10));
  if (me) for (const r of rows.slice(Math.max(0, me.place - 3), me.place + 2)) show.add(r);
  let prev = 0, html = '';
  for (const r of rows) {
    if (!show.has(r)) continue;
    if (r.place - prev > 1) html += '<tr class="gap"><td colspan="3">···</td></tr>';
    prev = r.place;
    const diff = r.place === 1 ? fmtHMS(r.time) : '+' + fmtHMS(r.time - rows[0].time);
    html += `<tr class="${r.me ? 'me' : r.mate ? 'mate' : ''}"><td>${r.place}</td><td>${flagImg(r.country)} ${esc(r.name)}${r.mate ? ' <small>grupeta</small>' : ''}</td><td>${diff}</td></tr>`;
  }
  return `<h3>Clasificación · ${res.rows.length} ciclistas</h3><table class="race-tbl">${html}</table>`;
}
// ---------- Salidas en Marte o la Luna: se guardan y se suben «de allí» ----------
// Coordenadas reales del planeta (no las virtuales del motor), la altitud real de su relieve (MOLA o LOLA),
// título «Luna · Mar de la Tranquilidad» y el planeta en la descripción. Strava y Garmin solo dibujan la Tierra:
// el trazado sale en esas coordenadas sobre su mapa. Con PLANET_UPLOAD_GPS = false se suben sin posición (sin mapa).
const PLANET_UPLOAD_GPS = true;
function sessionSamples(upload) {
  const pl = route?.world;
  if (!pl) return stats.sec;
  const gps = !upload || PLANET_UPLOAD_GPS;
  return stats.sec.map((s) => { const [lat, lon] = toReal(pl, s.lat, s.lon); return { ...s, lat: gps ? lat : undefined, lon: gps ? lon : undefined }; });
}
const planetTitle = () => `${route.world.name} · ${route.name.split(':')[0].trim()}`;
// El FIT no admite altitudes por debajo de −500 m ni por encima de 12.600 m (Gale, Jezero o la Luna quedan por
// debajo): entonces la altitud se cuenta desde el punto más bajo de la salida y se dice en la descripción.
// El TCX (el que se sube a Strava y a Garmin desde una salida en otro planeta) lleva siempre la altitud real.
function fitAltShift(samples) {
  let lo = Infinity, hi = -Infinity;
  for (const s of samples) if (Number.isFinite(s.ele)) { lo = Math.min(lo, s.ele); hi = Math.max(hi, s.ele); }
  return lo < -500 || hi > 12600 ? -lo : 0;
}
function sessionDescription() {
  const pl = route?.world;
  if (!pl) return 'Entrenamiento en rodillo con TENAX Indoor';
  const where = pl.id === 'moon' ? 'en la Luna' : 'en Marte';
  return `Entrenamiento en rodillo con TENAX Indoor ${where}: ${route.name}. Recorrido y relieve reales ${pl.id === 'moon' ? 'de la Luna' : 'de Marte'} ` +
    `(coordenadas del planeta; ${pl.credit}). Gravedad ${String(pl.g).replace('.', ',')} m/s² (${Math.round((pl.g / 9.81) * 100)} % de la Tierra).`;
}
const sessionFit = () => {
  const smp = sessionSamples(false), shift = route?.world ? fitAltShift(smp) : 0;
  return buildFit(smp, { startTime, kcal: stats.kcal, ascent: stats.ascent, altShift: shift });
};
const sessionTcx = (upload) => new TextEncoder().encode(buildTcx(sessionSamples(upload), { name: route.world ? planetTitle() + ' · ' + sessionDescription() : 'TENAX Indoor', startTime }));
const tcxName = (t = startTime) => fitName(t).replace(/\.fit$/, '.tcx');
// Archivo para subir a Strava o Garmin: en otro planeta, TCX (altitud real); en la Tierra, FIT
const uploadFile = () => (route?.world ? { bytes: sessionTcx(true), name: tcxName(), type: 'tcx' } : { bytes: sessionFit(), name: fitName(), type: 'fit' });

// Mapa del resumen en Marte o la Luna: el trazado sobre el relieve sombreado del propio planeta
function drawPlanetMap() {
  const cv = $('summary-map'), pl = route?.world;
  cv.hidden = !pl;
  if (!pl) return;
  const W = 640, H = 320, g = cv.getContext('2d');
  cv.width = W * 2; cv.height = H * 2; g.setTransform(2, 0, 0, 2, 0, 0);
  const R = []; for (let i = 0; i < route.n; i += Math.max(1, Math.round(route.n / 1500))) R.push(toReal(pl, route.lat[i], route.lon[i]));
  const done = sessionSamples(false).filter((s) => Number.isFinite(s.lat)).map((s) => [s.lat, s.lon]);
  const m = planetMap(pl, planetWindowAt(pl.id, R[0][0], R[0][1]));
  // se ve todo el relieve recortado (la ruta y unos 6 km alrededor); sin él, la ruta con un margen
  let la0 = 90, la1 = -90, lo0 = 180, lo1 = -180;
  for (const [la, lo] of R) { la0 = Math.min(la0, la); la1 = Math.max(la1, la); lo0 = Math.min(lo0, lo); lo1 = Math.max(lo1, lo); }
  const fill = m.bounds ? 1 : 0.8;
  if (m.bounds) [lo0, la0, lo1, la1] = m.bounds;
  const kx = Math.cos(((la0 + la1) / 2) * Math.PI / 180);
  const sc = Math.min((W * fill) / Math.max(1e-6, (lo1 - lo0) * kx), (H * fill) / Math.max(1e-6, la1 - la0));
  const cx = (lo0 + lo1) / 2, cy = (la0 + la1) / 2;
  const X = (lo) => W / 2 + (lo - cx) * kx * sc, Y = (la) => H / 2 - (la - cy) * sc;
  g.fillStyle = pl.dark; g.fillRect(0, 0, W, H);
  if (m.bounds) { const [w, s, e, n] = m.bounds; g.drawImage(m.canvas, X(w), Y(n), X(e) - X(w), Y(s) - Y(n)); }
  const line = (P, col, wd) => { g.beginPath(); P.forEach(([la, lo], i) => (i ? g.lineTo(X(lo), Y(la)) : g.moveTo(X(lo), Y(la)))); g.strokeStyle = col; g.lineWidth = wd; g.lineJoin = g.lineCap = 'round'; g.stroke(); };
  line(R, 'rgba(255,255,255,.85)', 6); line(R, '#9a9a9a', 3);
  if (done.length > 1) line(done, '#ff6a13', 3.5);
  const dot = ([la, lo], c) => { g.beginPath(); g.arc(X(lo), Y(la), 6, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); };
  dot(R[0], '#2e9d4a'); dot(R[R.length - 1], '#d23a2a');
  g.font = '600 12px system-ui, sans-serif'; g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, H - 22, W, 22); g.fillStyle = '#fff';
  g.fillText(`${planetTitle()} · ${R[0][0].toFixed(3)}°, ${R[0][1].toFixed(3)}° · relieve ${pl.id === 'moon' ? 'LOLA' : 'MOLA'} (NASA/USGS)`, 8, H - 7);
}
const fitName = (t = startTime) => `tenax-indoor-${new Date(t).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.fit`;
const STRAVA_UPLOAD = 'https://www.strava.com/upload/select';
const GARMIN_IMPORT = 'https://connect.garmin.com/modern/import-data';
// Descarga el FIT y abre la página de subir del servicio (Strava y Garmin no dejan a las apps subirlo sin conexión)
function fitTo(bytes, name, url, msg) {
  download(name, bytes, 'application/octet-stream');
  if (url) window.open(url, '_blank', 'noopener');
  if (msg) toast(msg, 8000);
}
const MSG_STRAVA = 'Archivo descargado. En Strava pulsa «Elegir archivo» y elige el .fit';
const MSG_GARMIN = 'Archivo descargado. Arrástralo a la página de Garmin Connect (o pulsa «Examinar»)';
$('btn-export').onclick = () => {
  if (!stats.sec.length) return toast('No hay datos que exportar todavía');
  fitTo(sessionFit(), fitName(), null, 'Archivo .fit descargado');
};
$('btn-strava-manual').onclick = () => {
  if (!stats.sec.length) return toast('No hay datos que subir todavía');
  const f = uploadFile();
  fitTo(f.bytes, f.name, STRAVA_UPLOAD, MSG_STRAVA.replace('.fit', '.' + f.type));
};
$('btn-garmin-up').onclick = () => {
  if (!stats.sec.length) return toast('No hay datos que subir todavía');
  const f = uploadFile();
  fitTo(f.bytes, f.name, GARMIN_IMPORT, MSG_GARMIN.replace('.fit', '.' + f.type));
};
// Botones de cada sesión guardada en «Últimas sesiones»
async function fillHistoryFiles() {
  let have;
  try { have = await sessionFiles.dates(); } catch { return; }
  for (const el of document.querySelectorAll('#prof-hist .hfit')) {
    if (!have.has(Number(el.dataset.date))) continue;
    el.innerHTML = '<button class="hs" data-to="strava">Strava</button><button class="hg" data-to="garmin">Garmin</button><button class="hf" data-to="file">.fit</button>';
  }
}
$('prof-hist').addEventListener('click', async (e) => {
  const b = e.target.closest('.hfit button');
  if (!b) return;
  const to = b.dataset.to;
  // la página se abre ya, dentro del toque, para que el navegador no la bloquee
  if (to !== 'file') window.open(to === 'strava' ? STRAVA_UPLOAD : GARMIN_IMPORT, '_blank', 'noopener');
  const f = await sessionFiles.get(Number(b.parentElement.dataset.date));
  if (!f) return toast('Ese archivo ya no está guardado');
  fitTo(f.bytes, f.name, null, to === 'strava' ? MSG_STRAVA : to === 'garmin' ? MSG_GARMIN : 'Archivo .fit descargado');
});
$('btn-again').onclick = () => {
  running = false;
  scene.setPeloton?.(null);
  stopOnline();
  race = null; $('hud').classList.remove('race'); $('race-chip').hidden = true;
  player = null; $('wk-box').hidden = true;
  if (trainer.connected) trainer.setSimulation(0);
  $('summary').hidden = true;
  $('hud').hidden = true;
  $('setup').hidden = false;
  go('home');
  try { wakeLock?.release(); } catch { /* nada */ }
};

// Importar salidas de fuera (FIT, GPX, TCX o ZIP de Garmin / Strava)
function applyImport(r, st, extra = '') {
  const added = importSessions(r.sessions);
  const dup = r.sessions.length - added;
  st.textContent = `Añadidas ${added} salidas en bici` +
    (dup ? ` · ${dup} ya estaban` : '') +
    (r.skipped ? ` · ${r.skipped} no eran de bici o eran muy cortas` : '') +
    (r.failed ? ` · ${r.failed} no se pudieron leer` : '') + '.' + extra;
  const ch = syncAutoFtp();
  if (ch) st.textContent += ` Tu FTP sube de ${ch.from} a ${ch.to} W.`;
  const fresh = achvCheck();
  if (fresh.length) st.textContent += ` Has desbloqueado ${fresh.length} ${fresh.length === 1 ? 'logro o trofeo' : 'logros y trofeos'}: recógelos en Logros y trofeos.`;
  renderProfile();
  renderHome();
}
async function importFiles(e, st) {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length) return;
  st.textContent = 'Leyendo archivos…';
  try {
    const r = await readActivityFiles(files, {
      ftp: settings.ftp,
      onProgress: (i, n) => { st.textContent = `Leyendo ${i} de ${n}…`; },
    });
    applyImport(r, st);
  } catch (err) {
    console.warn(err);
    st.textContent = 'No se pudo importar: ' + (err?.message || err);
  }
}
$('act-files').onchange = (e) => importFiles(e, $('act-status'));
$('ftp-files').onchange = (e) => importFiles(e, $('ftp-imp-status'));

// ---------- Garmin Connect y Strava (a través de tu puente en Cloudflare) ----------
const bridge = new Bridge(settings);

// ---------- TENAX Live (directo para espectadores) ----------
const liveCast = new LiveCast(bridge);
// Modo online por ruta: lista de quién hay, interruptor y salidas en grupo (pantalla «Entrenar en ruta»)
onlineLobby = new OnlineLobby(bridge);
try {
  onlineUI = initOnlineUI({
    $, esc, toast, bridge, lobby: onlineLobby, samples: SAMPLES, planets: PLANET_ROUTES,
    getRoute: () => route, getKey: () => selectedKey, pickRoute: (k) => pickRoute(k), defaultName: () => settings.liveName || settings.name || '',
  });
} catch (e) { console.warn('Online', e); }
const onlineIsMobile = () => document.documentElement.classList.contains('m') || matchMedia('(pointer: coarse)').matches;
function onlineChip() {
  const c = $('on-chip');
  c.hidden = !online || online.status === 'off';
  if (c.hidden) return;
  const n = online.count, st = online.status;
  const t = st === 'on' ? `<i></i>ONLINE <span>${n ? `${n} contigo en la ruta` : 'solo tú en la ruta por ahora'}</span>`
    : st === 'replaced' ? '<i></i>ONLINE <span>abierto en otra pestaña o aparato</span>'
      : st === 'full' ? '<i></i>ONLINE <span>sin conexión con el puente; se sigue intentando</span>' : '<i></i>ONLINE <span>conectando…</span>';
  c.className = 'on-chip' + (st === 'on' ? '' : st === 'replaced' || st === 'full' ? ' bad' : ' wait');
  if (c.innerHTML !== t) c.innerHTML = t;
}
function stopOnline() {
  clearTimeout(stopOnline.t);
  online?.stop(); online = null;
  $('on-chip').hidden = true; $('on-hold').hidden = true;
}
addEventListener('pagehide', () => online?.stop());
window.tenaxOnline = { get s() { return online; }, get ui() { return onlineUI; }, get lobby() { return onlineLobby; } }; // para diagnóstico
addEventListener('pagehide', () => liveCast.stop(true));
liveCast.onstatus = (st) => {
  const b = $('live-badge');
  b.hidden = st === 'off' || st === 'nobridge';
  b.classList.toggle('wait', st === 'connecting');
  $('live-viewers').textContent = st === 'connecting' ? 'conectando…' : liveCast.viewers ? `👁 ${liveCast.viewers}` : '';
  if (outdoor?.running) renderOutdoor();
  if (st === 'nobridge') toast('El directo aún no está disponible: falta montar el puente de TENAX', 5000);
};
// Mensajes rápidos de quien te ve (los mismos que llegan al campo TENAX del reloj). Si llegan varios seguidos se agrupan.
const CHEERS = ['¡Ánimo!', '¡Suerte!', '¡Ya lo tienes!', '¡Qué animal!', '¡Increíble!', '¡Tiempazo!', '¡Vas bien!', '¡Vamos!', '¡A tope!', '¡Disfruta!'];
let cheerBox = null;
liveCast.oncheer = (m) => {
  const now = Date.now();
  if (cheerBox && now - cheerBox.t < 5000) { cheerBox.n++; } else cheerBox = { n: 1, k: m.k, name: m.name, t: now };
  cheerBox.t = now;
  const c = cheerBox;
  toast(`💪 ${CHEERS[c.k] || CHEERS[0]}${c.name ? ' · ' + c.name : ''}${c.n > 1 ? ` (+${c.n - 1} más)` : ''}`, 4500);
};
// Bandera y maillot que se ven junto a tu nombre en el directo (gratis: cualquiera de los maillots de la app)
const LIVE_COUNTRIES = { ES: 'España', PT: 'Portugal', FR: 'Francia', IT: 'Italia', DE: 'Alemania', GB: 'Reino Unido', IE: 'Irlanda', NL: 'Países Bajos', BE: 'Bélgica', CH: 'Suiza', AT: 'Austria', DK: 'Dinamarca', NO: 'Noruega', SE: 'Suecia', PL: 'Polonia', CZ: 'Chequia', SI: 'Eslovenia', US: 'Estados Unidos', CA: 'Canadá', MX: 'México', CO: 'Colombia', EC: 'Ecuador', VE: 'Venezuela', AR: 'Argentina', CL: 'Chile', AU: 'Australia', JP: 'Japón' };
$('set-liveCountry').innerHTML = Object.entries(LIVE_COUNTRIES).map(([c, n]) => `<option value="${c}">${n}</option>`).join('') + '<option value="-">Sin bandera</option>';
$('set-liveCountry').value = settings.liveCountry || 'ES';
$('set-liveJersey').innerHTML = '<option value="">El que llevo puesto en la app</option>' + ITEMS.filter((i) => i.slot === 'maillot').sort((a, b) => a.name.localeCompare(b.name, 'es')).map((i) => `<option value="${i.id}">${i.name}</option>`).join('');
$('set-liveJersey').value = ITEM[settings.liveJersey] ? settings.liveJersey : '';
function renderLivePrev() {
  const k = liveCast.kitOf(equipped(), settings.bikeType === 'montana' ? 'montana' : 'carretera');
  const jersey = `<svg viewBox="0 0 40 40" width="30" height="30" aria-hidden="true"><path d="M13 5l-9 6 4 9 4-2v18h16V18l4 2 4-9-9-6c-1 3-4 5-7 5s-6-2-7-5z" fill="${k.m}" stroke="rgba(0,0,0,.35)" stroke-width="1.2"/><path d="M12 22h16v4H12z" fill="${k.a}"/></svg>`;
  $('live-prev').innerHTML = `<span class="mut small">Así te verán:</span> ${jersey} <b></b> ${k.cc ? flagImg(k.cc) : ''}`;
  $('live-prev').querySelector('b').textContent = settings.liveName || settings.name || 'Ciclista TENAX';
}
for (const k of ['liveCountry', 'liveJersey', 'liveName']) $('set-' + k).addEventListener('change', () => { renderLivePrev(); if (k !== 'liveName' && localStorage.getItem('rodillo3d.liveDev') && settings.liveOn) registerDevices(false); });
// Mensaje del chat mientras pedaleas en el rodillo: pasa un momento por pantalla (los stickers, como aviso corto)
liveCast.onchat = (m) => toast(`💬 ${m.name || 'Anónimo'}: ${m.text != null ? m.text : 'te manda un sticker'}`, 5000);
function renderLive() {
  renderLivePrev();
  const url = liveLink(liveIdentity().id);
  $('live-link').href = url; $('live-link').textContent = url.replace(/^https?:\/\//, '');
  $('live-open').href = liveLink();
  $('live-share').classList.toggle('off', !settings.liveOn);
  $('lt-state').textContent = settings.liveOn ? 'Directo autorizado' : 'Desactivado';
  $('lt-state').classList.toggle('on', !!settings.liveOn);
  $('live-state').textContent = !bridge.configured ? 'Aún no disponible: falta montar el puente de TENAX (lo hace el dueño de la app una vez).' :
    settings.liveOn ? 'Activado: el directo empieza solo cuando pulsas «Empezar» y termina al acabar la sesión.' : 'Desactivado: tus entrenamientos no se emiten.';
}
renderLive();
for (const k of ['liveOn', 'livePrivate', 'workerUrl']) $('set-' + k).addEventListener('change', renderLive);
$('live-copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('live-link').href); toast('Enlace copiado. Envíaselo a quien quieras que te vea.', 2500); } catch { toast('No se pudo copiar: mantén pulsado el enlace', 2500); }
};
// ---------- Directo en exterior (GPS del móvil) ----------
const outdoor = new OutdoorRide({
  cast: liveCast,
  hr: () => (performance.now() - live.tHr < 5000 ? live.hr : 0),
  onUpdate: (o) => renderOutdoor(o),
});
function renderOutdoor(o = outdoor) {
  const f1 = (n) => n.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  $('od-d').textContent = f1((o.d || 0) / 1000);
  $('od-v').textContent = f1(o.running ? (o.v || 0) * 3.6 : 0);
  $('od-t').textContent = o.running ? fmtTime(o.elapsed) : '0:00';
  const hr = o.hr();
  $('od-hr').textContent = hr || '–';
  $('od-hrbtn').hidden = !bleSupported();
  $('od-hrbtn').textContent = hrm.connected ? `Pulso: ${hrm.name}` : 'Conectar pulso / reloj (Bluetooth)';
  const b = $('od-badge');
  const ok = o.running && liveCast.ws?.readyState === 1 && o.fix;
  b.className = 'od-badge' + (ok ? ' on' : o.running ? ' wait' : '');
  b.textContent = ok ? 'EN DIRECTO' : o.running ? 'CONECTANDO' : 'LISTO';
  $('od-go').textContent = o.running ? 'Terminar el directo' : 'Empezar el directo';
  $('od-go').classList.toggle('stop', o.running);
  $('od-close').hidden = o.running;
  const rc = o.running ? o.race : activeRace();
  const rcTx = rc ? `🏁 ${rc.event || 'Carrera'}${rc.bib ? ' · dorsal ' + rc.bib : ''}: te verán sobre su recorrido de ${(rc.total / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} km. ` : '';
  $('od-state').textContent = !o.running ? (settings.liveOn ? rcTx : 'Antes, marca «Autorizo emitir mis entrenamientos» en el apartado Live.')
    : o.err || (!o.fix ? 'Buscando señal GPS…' : o.hidden ? 'Zona privada: aún no se muestra tu posición (400 m alrededor de la salida).'
      : rcTx + `Te están viendo ${liveCast.viewers || 0} ${liveCast.viewers === 1 ? 'persona' : 'personas'}.`);
}
$('btn-outdoor').onclick = () => { $('outdoor').hidden = false; renderOutdoor(); };
$('od-close').onclick = () => { $('outdoor').hidden = true; };
$('od-hrbtn').onclick = async () => { if (!hrm.connected) await connectHr(false); renderOutdoor(); };
$('od-go').onclick = () => {
  if (outdoor.running) { outdoor.stop(); toast('Directo terminado', 2500); return; }
  if (!settings.liveOn) { toast('Primero autoriza el directo en el apartado Live', 4000); return renderOutdoor(); }
  if (!bridge.configured) { toast('El directo aún no está disponible: falta montar el puente de TENAX', 5000); return; }
  if (!outdoor.supported) { toast('Este navegador no da la ubicación GPS', 4000); return; }
  outdoor.start({ name: settings.liveName || settings.name, equip: equipped(), bikeKind: settings.bikeType === 'montana' ? 'montana' : 'carretera', priv: settings.livePrivate, race: activeRace() });
};
addEventListener('pagehide', () => outdoor.stop());

// ---------- GPS, relojes y apps de seguimiento ----------
// La app registra el canal en el puente (nombre, maillot, zona privada) y da el enlace al que los dispositivos mandan la posición.
const deviceUrl = () => { const me = liveIdentity(); return `${bridge.base}/live/push/${me.id}/${me.key}`; };
async function registerDevices(show) {
  if (!settings.liveOn) {
    toast('Primero marca «Autorizo emitir mis entrenamientos»', 3500);
    $('trc-pre').innerHTML = '⚠️ Antes, marca arriba <b>«Autorizo emitir mis entrenamientos en directo»</b> y vuelve a pulsar el botón.';
    if (show) $('set-liveOn').closest('label').scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  if (!bridge.configured) { toast('Aún no disponible: falta montar el puente de TENAX', 4000); return; }
  const me = liveIdentity();
  $('gps-state').textContent = 'Activando tu enlace…';
  try {
    const kit = liveCast.kitOf ? liveCast.kitOf(equipped(), settings.bikeType === 'montana' ? 'montana' : 'carretera') : null;
    const reg = await bridge.call('/live/device', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: me.id, key: me.key, name: settings.liveName || settings.name || 'Ciclista TENAX', kit, priv: settings.livePrivate, race: raceForDevices() }) });
    localStorage.setItem('rodillo3d.liveDev', '1');
    $('gps-url').value = deviceUrl();
    $('gps-box').hidden = false;
    if (reg?.code) { localStorage.setItem('rodillo3d.liveGc', reg.code); showGarminCode(); }
    $('gps-state').textContent = '';
    traccarReady(show);
    return { ok: true, race: reg?.race || null };
  } catch (e) { $('gps-state').textContent = 'No se pudo activar: ' + e.message; $('trc-pre').textContent = 'No se pudo preparar: ' + e.message; return { ok: false, error: e.message }; }
}
// Código de 8 letras para el campo TENAX de Garmin (se escribe una vez en Garmin Connect; el puente lo traduce a tu canal)
function showGarminCode() {
  const c = localStorage.getItem('rodillo3d.liveGc') || '';
  $('gar-code').textContent = c ? c.slice(0, 4) + ' ' + c.slice(4) : '········';
  $('gar-copy').hidden = !c; $('gar-make').hidden = !!c;
}
$('gar-make').onclick = () => registerDevices(false);
$('gar-copy').onclick = async () => { const c = localStorage.getItem('rodillo3d.liveGc') || ''; try { await navigator.clipboard.writeText(c); toast('Código copiado', 1800); } catch { toast('Tu código: ' + c, 5000); } };
showGarminCode();
// ---------- Traccar Client: se configura solo con un QR (desde el PC) o con un toque (en el mismo móvil) ----------
// Traccar acepta una dirección http(s) con los ajustes como parámetros (QR, desde su pantalla Ajustes) o el enlace
// org.traccar.client://?url=… (abre la app y pregunta). Tres modos (pedido de Sergio, 18-dic):
//  alta: precisión máxima, un envío cada 20 m o 10 s, latido 60 s y sin pausa al parar (lo que más gasta).
//  media / ahorro: GPS «alto», un envío cada 50 / 150 m, pausa del GPS al parar y latido cada 120 s.
// «e30»/«e100» va como tramo de la dirección (Traccar quita los ?… al leer el QR): el puente espera ×1,5 antes de
// poner «en pausa», porque a poca velocidad 50 o 150 m tardan más de 20 s.
const TRC_MODES = {
  alta: { e: 0, o: 'accuracy=highest&distance=20&interval=10&heartbeat=60&stop_detection=false&buffer=true',
    hand: 'Pon <i>Precisión de la ubicación</i> en <b>Máxima</b> y <i>Distancia (metros)</i> en <b>20</b>: así manda tu posición cada 20 metros (unos 3 segundos en bici).' },
  media: { e: 30, o: 'accuracy=high&distance=50&interval=30&heartbeat=120&stop_detection=true&buffer=true',
    hand: 'Pon <i>Precisión de la ubicación</i> en <b>Alta</b> y <i>Distancia (metros)</i> en <b>50</b>. El enlace de aquí abajo ya lleva tu modo.' },
  ahorro: { e: 100, o: 'accuracy=high&distance=150&interval=60&heartbeat=120&stop_detection=true&buffer=true',
    hand: 'Pon <i>Precisión de la ubicación</i> en <b>Alta</b> y <i>Distancia (metros)</i> en <b>150</b>. El enlace de aquí abajo ya lleva tu modo.' },
};
let trcMode = TRC_MODES[localStorage.getItem('rodillo3d.trcMode')] ? localStorage.getItem('rodillo3d.trcMode') : 'alta';
const isPhone = /iPhone|iPod|Android/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 600);
let trcView = isPhone ? 'phone' : 'pc';
function loadQrLib() {
  if (window.qrcode) return Promise.resolve(window.qrcode);
  return new Promise((ok, ko) => { const sc = document.createElement('script'); sc.src = 'js/vendor/qrcode.js'; sc.onload = () => ok(window.qrcode); sc.onerror = ko; document.head.appendChild(sc); });
}
function trcShow() {
  $('trc-phone').hidden = trcView !== 'phone';
  $('trc-pc').hidden = trcView !== 'pc';
  $('trc-swap').textContent = trcView === 'phone' ? '¿Traccar está en otro móvil? Ver el código QR' : '¿Estás en el mismo móvil que tiene Traccar? Configurar con un toque';
}
const trcMarkMode = () => document.querySelectorAll('.trc-mode').forEach((b) => { const on = b.dataset.m === trcMode; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
trcMarkMode();
async function traccarReady(show) {
  const M = TRC_MODES[trcMode];
  const url = deviceUrl() + (M.e ? '/e' + M.e : '');
  document.querySelectorAll('.trc-mode').forEach((b) => { const on = b.dataset.m === trcMode; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
  $('trc-hand').innerHTML = M.hand;
  if ($('gps-url')) $('gps-url').value = url;
  $('trc-open').href = 'org.traccar.client://?url=' + encodeURIComponent(url) + '&' + M.o;
  $('trc-pre').textContent = 'Hecho. Ahora conecta Traccar:';
  $('gps-make').hidden = true;
  $('trc-link').hidden = false;
  trcShow();
  try {
    const qrcode = await loadQrLib();
    const qr = qrcode(0, 'L'); qr.addData(url + '?' + M.o); qr.make();
    $('trc-qr').innerHTML = qr.createSvgTag({ cellSize: 5, margin: 3, scalable: true });
  } catch { $('trc-qr').textContent = 'No se pudo dibujar el código QR: usa «Hazlo a mano».'; }
  trcWatch();
  if (show) $('live-gps').querySelector('.trc-flow li:nth-child(2)').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
document.querySelectorAll('.trc-mode').forEach((b) => b.onclick = () => { trcMode = b.dataset.m; localStorage.setItem('rodillo3d.trcMode', trcMode); trcMarkMode(); if (!$('trc-link').hidden) traccarReady(false); });
$('trc-swap').onclick = () => { trcView = trcView === 'phone' ? 'pc' : 'phone'; trcShow(); };
// «¿Llega mi posición?»: TENAX mira su propio canal como un espectador más mientras el apartado Live está abierto
let trcWs = null, trcLast = 0, trcTimer = 0;
function trcSet(kind, html) { const el = $('trc-status'); el.hidden = false; el.className = 'trc-status ' + kind; el.innerHTML = html; }
function trcWatch() {
  if (trcWs || !bridge.configured || $('pg-live').hidden || document.hidden) return;
  const me = liveIdentity();
  if (!trcLast) trcSet('wait', '<span class="trc-dot"></span> Esperando tu posición… Activa <b>Seguimiento continuo</b> en Traccar o pulsa <b>Enviar ubicación</b>.');
  let ws; try { ws = new WebSocket(bridge.base.replace(/^http/, 'ws') + '/live/ws?role=viewer&id=' + encodeURIComponent(me.id)); } catch { return; }
  trcWs = ws;
  const src = { traccar: 'Traccar', osmand: 'OsmAnd', gpslogger: 'GPSLogger', garmin: 'tu Garmin', locus: 'Locus' };
  let from = 'tu dispositivo';
  ws.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.t === 'hello' && m.mode === 'out') { from = src[m.src] || 'tu dispositivo'; trcLast = Date.now(); }
    else if (m.t === 's' && trcLast) { if (!m.pause) trcLast = Date.now(); }
    else if (m.t === 'end' || m.t === 'off') { if (trcLast) trcSet('wait', '<span class="trc-dot"></span> El directo ha terminado. Cuando Traccar vuelva a mandar tu posición, saldrá aquí.'); trcLast = 0; return; }
    else return;
    const ago = Math.round((Date.now() - trcLast) / 1000);
    if (m.pause) trcSet('pause', '⏸️ Llegan datos de ' + from + ', pero hace un rato que no se mueve. Si estás parado, es normal.');
    else trcSet('ok', '✅ <b>¡Funciona!</b> Recibiendo tu posición desde ' + from + (ago > 5 ? ' (hace ' + ago + ' s)' : '') + '. Ya estás en directo. <a href="' + liveLink(me.id) + '" target="_blank" rel="noopener">Verlo como tus seguidores ›</a>');
  };
  ws.onclose = () => { if (trcWs === ws) trcWs = null; clearTimeout(trcTimer); trcTimer = setTimeout(trcWatch, 5000); };
}
function trcStop() { clearTimeout(trcTimer); if (trcWs) { const w = trcWs; trcWs = null; w.onclose = null; try { w.close(); } catch { /* ya cerrada */ } } }
// Solo mientras el apartado Live está a la vista (no cuenta como espectador el resto del tiempo)
new MutationObserver(() => { if ($('pg-live').hidden) trcStop(); else if (!$('trc-link').hidden) trcWatch(); }).observe($('pg-live'), { attributes: true, attributeFilter: ['hidden'] });
document.addEventListener('visibilitychange', () => { if (document.hidden) trcStop(); else if (!$('trc-link').hidden) trcWatch(); });
// Carrera o evento (race.js): va también al puente para que los GPS y relojes emitan sobre el recorrido.
// Se manda aunque falten horas para la salida: el puente la aplica solo de 12 h antes a 24 h después.
function raceForDevices() {
  const r = loadRace();
  if (!r?.pts?.length || (r.start && Date.now() > r.start + 24 * 3600e3)) return null;
  return r ? { name: r.name || '', event: r.event || '', bib: r.bib || '', start: r.start || 0, track: r.track, total: r.total, pts: r.pts, wpts: r.wpts || [] } : null;
}
const raceUI = initRaceUI({
  $, toast, defaultName: () => settings.liveName || settings.name || '',
  onChange: () => { if (localStorage.getItem('rodillo3d.liveDev') && settings.liveOn && bridge.configured) registerDevices(false); },
  // «Guardar carrera»: siempre se manda al puente (aunque en este aparato no se haya preparado Traccar) y se confirma
  onSave: async () => {
    if (!settings.liveOn || !bridge.configured) return { off: true };
    const r = await registerDevices(false);
    return r?.ok && r.race === null ? { ok: false, error: 'el servidor no la ha guardado' } : r;
  },
});
// Mensajes del chat de tus directos (livechat.js)
initLiveChat({ $, toast, url: () => { if (!bridge.configured) return ''; const me = liveIdentity(); return `${bridge.base}/live/chat/${me.id}/${me.key}`; } });
// Al entrar en Live se vuelve a leer la carrera guardada (por si cambió desde otro aparato o al sincronizar la cuenta)
const avisosUI = initAvisos({ $, toast, base: () => (bridge.configured ? bridge.base : ''), identity: liveIdentity });
new MutationObserver(() => { if (!$('pg-live').hidden) { raceUI?.refresh(); avisosUI.refresh(); } }).observe($('pg-live'), { attributes: true, attributeFilter: ['hidden'] });
if (new URLSearchParams(location.search).get('go') === 'live') { window.history.replaceState(null, '', location.pathname); setTimeout(() => { const tab = document.querySelector('.m-tabs [data-tab=live]'); if (tab) tab.click(); else go('live'); }, 600); } // se llega así al tocar un aviso del directo
$('gps-make').onclick = () => registerDevices(true);
// Accesos de las tarjetas del apartado Live a sus secciones
$('lm-race').onclick = () => $('live-race').scrollIntoView({ behavior: 'smooth', block: 'start' });
$('lm-gps').onclick = () => $('live-gps').scrollIntoView({ behavior: 'smooth', block: 'start' });
$('gps-copy').onclick = async () => { try { await navigator.clipboard.writeText($('gps-url').value); toast('Enlace copiado', 1800); } catch { $('gps-url').select(); } };
// Si ya lo creó, se mantiene al día (nombre, maillot y zona privada) al cambiar los ajustes del directo
for (const k of ['liveName', 'livePrivate']) $('set-' + k).addEventListener('change', () => { if (localStorage.getItem('rodillo3d.liveDev') && settings.liveOn) registerDevices(false); });
if (localStorage.getItem('rodillo3d.liveDev') && settings.liveOn && bridge.configured) registerDevices(false);

$('live-sharebtn').onclick = () => {
  const url = $('live-link').href;
  if (navigator.share) navigator.share({ title: 'Mi directo en TENAX Live', text: 'Mírame entrenar en directo en el rodillo', url }).catch(() => {});
  else $('live-copy').click();
};
function renderConnections() {
  const ok = bridge.configured;
  $('btn-garmin').hidden = !(ok && bridge.owner);
  const sv = bridge.strava;
  $('strava-state').textContent = sv ? `Conectado${sv.name ? ' · ' + sv.name : ''}` : (ok ? 'Sin conectar' : 'Muy pronto');
  $('strava-card').classList.toggle('on', !!sv);
  $('sc-sync').hidden = !sv;
  $('ftp-strava').hidden = !sv;
  $('btn-strava').textContent = sv ? 'Desconectar Strava' : 'Conectar con Strava';
  $('btn-strava').disabled = !ok && !sv;
  $('btn-upload-strava').hidden = !sv;
}
$('set-workerUrl').addEventListener('change', renderConnections);
$('set-workerKey').addEventListener('change', renderConnections);
$('btn-bridge-test').onclick = async () => {
  readSettings();
  const st = $('bridge-status');
  st.textContent = 'Probando…';
  try {
    const p = await bridge.ping();
    st.textContent = `Puente conectado · Strava: ${p.strava ? 'listo' : 'faltan los datos de la app'}` + (bridge.owner ? ` · Garmin: ${p.garmin ? 'listo' : p.owner ? 'falta la clave' : 'APP_KEY incorrecta'}` : '');
  } catch (e) { st.textContent = 'No responde: ' + e.message; }
  renderConnections();
};
$('btn-strava').onclick = async () => {
  if (bridge.strava) { await bridge.stravaDisconnect(); renderConnections(); return toast('Strava desconectado'); }
  try {
    const p = await bridge.ping();
    if (!p.stravaClientId) return toast('La conexión con Strava aún no está activa');
    bridge.stravaAuthorize(p.stravaClientId);
  } catch (e) { toast('No se pudo conectar: ' + e.message); }
};
// ---------- Leer las salidas de Strava (FTP, mejores potencias, pulso) ----------
const SYNC_KEY = 'rodillo3d.stravaSync';
var stravaSyncing = false; // var: renderHome lo lee antes de llegar aquí
function stravaToSession(r) {
  const st = r.streams;
  if (st?.watts?.data?.length && st?.time?.data?.length) {
    const t = st.time.data, w = st.watts.data, hr = st.heartrate?.data;
    const points = t.map((sec, i) => ({ t: r.date + sec * 1000, p: w[i] || 0, hr: hr?.[i] }));
    const s = summarize({ points, name: r.name, session: { start: r.date, dist: r.km * 1000, ascent: r.ascent, timer: r.time, hrAvg: r.hrAvg, hrMax: r.hrMax } }, settings.ftp);
    if (s) return { ...s, kind: r.indoor ? 'indoor' : 'outdoor', source: 'strava' };
  }
  return {
    date: r.date, route: r.name, kind: r.indoor ? 'indoor' : 'outdoor', km: r.km, time: r.time, ascent: r.ascent,
    avgP: 0, np: 0, tss: 0, hrAvg: r.hrAvg, hrMax: Math.min(r.hrMax || 0, 230), best: {}, hasPower: false, hasHr: r.hrMax > 0, source: 'strava',
  };
}
async function syncStrava({ quiet = false } = {}) {
  if (!bridge.strava || stravaSyncing) return;
  stravaSyncing = true;
  const st = $('strava-sync-st'), st2 = $('ftp-imp-status');
  const say = (t) => { if (!quiet) { st.textContent = t; st2.textContent = t; } };
  $('btn-strava-sync').disabled = true; $('ftp-strava').disabled = true;
  try {
    const known = new Set(history().map((x) => Math.round(x.date / 120000)));
    const { rides, pending } = await bridge.stravaRides({ known, onStatus: say });
    localStorage.setItem(SYNC_KEY, String(Date.now()));
    const sessions = rides.map(stravaToSession).filter(Boolean);
    const added = sessions.length ? importSessions(sessions) : 0;
    const withP = sessions.filter((x) => x.hasPower).length;
    const ch = syncAutoFtp();
    let msg = added
      ? `Traídas ${added} salidas de Strava (${withP} con potencia).`
      : 'Ya tenías todas tus salidas de Strava de los últimos 3 meses.';
    if (ch) msg += ` Tu FTP sube de ${ch.from} a ${ch.to} W.`;
    if (pending) msg += ` Quedan ${pending} por leer: Strava limita las lecturas, se traerán solas más tarde.`;
    say(msg);
    if (quiet && (added || ch)) toast(added ? `Strava: ${added} salidas nuevas${ch ? ` · FTP ${ch.to} W` : ''}` : `FTP ${ch.to} W`, 4000);
    renderProfile(); renderHome();
  } catch (e) {
    console.warn('Strava', e);
    say('No se pudieron leer tus salidas de Strava: ' + e.message);
  } finally {
    stravaSyncing = false;
    $('btn-strava-sync').disabled = false; $('ftp-strava').disabled = false;
  }
}
$('btn-strava-sync').onclick = () => syncStrava();
$('ftp-strava').onclick = () => syncStrava();
// Una vez al día, si Strava está conectado, se traen solas las salidas nuevas (una sola lectura si no hay nada)
setTimeout(() => { if (bridge.strava && Date.now() - Number(localStorage.getItem(SYNC_KEY) || 0) > 20 * 3600e3) syncStrava({ quiet: true }); }, 8000);

bridge.stravaCallback().then(async (ok) => {
  if (ok) {
    toast('Strava conectado. Leyendo tus salidas…', 4000); go('config');
    setTimeout(() => syncStrava(), 400);
    try { const a = await bridge.stravaAthlete(); if (a) setExt({ strava: { ftp: a.ftp || null, weight: a.weight || null, at: Date.now() } }); } catch (e) { console.warn(e); }
  }
  renderConnections();
})
  .catch((e) => { toast(e.message, 6000); renderConnections(); });
$('btn-garmin').onclick = async () => {
  const st = $('act-status');
  const btn = $('btn-garmin');
  btn.disabled = true;
  try {
    st.textContent = 'Buscando tus salidas en Garmin Connect…';
    const known = new Set(history().map((x) => Math.round(x.date / 120000)));
    const rides = await bridge.garminRides({ known, onPage: (n) => { st.textContent = `Revisando ${n} actividades de Garmin…`; } });
    const files = [];
    for (let i = 0; i < rides.length; i++) {
      st.textContent = `Descargando salida ${i + 1} de ${rides.length}…`;
      try { files.push(await bridge.garminFile(rides[i].id)); } catch (e) { console.warn('Garmin', rides[i].id, e); }
      await new Promise((r) => setTimeout(r, 650)); // Garmin admite unas 100 peticiones por minuto
    }
    const r = await readActivityFiles(files, { ftp: settings.ftp, onProgress: (i, n) => { st.textContent = `Leyendo ${i} de ${n}…`; } });
    let extra = '';
    try {
      const at = Date.now();
      const hr = await bridge.garminHrMax();
      if (hr) { setExt({ hrMax: { v: hr, src: 'Garmin', at } }); extra += ` FC máxima de Garmin: ${hr}.`; }
      const vo2 = await bridge.garminVo2();
      if (vo2) { setExt({ vo2: { v: vo2.value, cycling: vo2.cycling, src: 'Garmin', at } }); extra += ` VO2 máx${vo2.cycling ? ' en bici' : ''}: ${vo2.value}.`; }
      const rest = await bridge.garminRestHr();
      if (rest) { setExt({ hrRest: { v: rest, src: 'Garmin', at } }); extra += ` FC en reposo: ${rest}.`; }
      renderProfile();
    } catch (e) { console.warn(e); }
    if (!rides.length) st.textContent = 'No hay salidas nuevas en Garmin.' + extra;
    else applyImport(r, st, extra);
  } catch (e) {
    st.textContent = 'Garmin: ' + e.message;
  } finally { btn.disabled = false; }
};
$('btn-upload-strava').onclick = async () => {
  if (!stats.sec.length) return toast('No hay datos que subir');
  const btn = $('btn-upload-strava');
  btn.disabled = true;
  const st = $('strava-up');
  st.textContent = 'Subiendo a Strava…';
  try {
    const f = uploadFile();
    const id = await bridge.stravaUpload(f.bytes, {
      name: route.world ? planetTitle() : `TENAX Indoor · ${route.name}`,
      description: sessionDescription(),
      dataType: f.type,
      externalId: 'tenax-' + startTime,
      onStatus: (t) => { st.textContent = t; },
    });
    st.innerHTML = `Subida. <a href="https://www.strava.com/activities/${id}" target="_blank" rel="noopener">Ver en Strava</a>`;
  } catch (e) { st.textContent = 'Strava: ' + e.message; btn.disabled = false; }
};
renderConnections();

$('bk-export').onclick = async () => {
  const data = await exportAll();
  data.shop = shopState();
  download(`tenax-indoor-copia-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data), 'application/json');
};
$('bk-import').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    await importAll(data);
    setShopState(data.shop);
    Object.assign(settings, DEFAULTS, JSON.parse(localStorage.getItem('rodillo3d.settings') || '{}'));
    fillSettings();
    toast('Copia restaurada');
  } catch (err) { toast('No se pudo restaurar: ' + err.message); }
});

$('app-version').textContent = APP_VERSION;
initShop();
initAchv({ points, onChange: () => { $('home-points').textContent = `${fmtN(points())} pts`; } });
go('home');

devStatus();
// Sexo del ciclista también en Configuración (el CEO lo pidió «en ajustes»): es el mismo ajuste que el de Datos personales
$('cfg-sex').addEventListener('change', (e) => { const el = $('set-sex'); el.value = e.target.value; el.dispatchEvent(new Event('change', { bubbles: true })); });


// ---------- Respaldo de la salida (js/rescue.js) ----------
// Cada 5 s, al salir de la app, al pasar a segundo plano y si se cae el rodillo, se guarda la salida en curso.
// Al volver a abrir la app con una salida sin terminar sale un aviso: seguir rodando, guardar o descargar lo hecho.
function rideState() {
  const { sec, cum, roll30, last3, secAcc, ...st } = stats;
  return {
    v: 1, startTime, distance, total: route.total, routeName: route.name, routeKey: selectedKey, stats: st,
    workout: player ? player.w : null, ergOn,
    player: player ? { t: player.t, bias: player.bias, comp: player.comp, testP: player.testP, done: player.done, counted: player.counted } : null,
  };
}
function backupRide(sync = false) {
  if (mode !== 'ride' || !running || finished || !route || !rescue.active || stats.elapsed < 15) return;
  try { rescue.save(rideState(), stats.sec, sync); } catch (e) { console.warn('Respaldo', e); }
}
addEventListener('pagehide', () => backupRide(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) backupRide(true); });
addEventListener('beforeunload', () => backupRide(true));

// Pone en marcha los datos guardados (estadísticas, muestras, punto de la ruta y entrenamiento)
function applyResume(r) {
  const m = r.meta;
  Object.assign(stats, m.stats);
  stats.sec = r.sec;
  const pw = r.sec.map((x) => x.power || 0);
  stats.cum = [0];
  for (const p of pw) stats.cum.push(stats.cum[stats.cum.length - 1] + p);
  stats.roll30 = pw.slice(-30); stats.last3 = pw.slice(-3); stats.secAcc = { t: 0, p: 0, n: 0 };
  distance = Math.max(0, Math.min(route.total - 1, m.distance || 0));
  if (player && m.player) Object.assign(player, m.player);
  ergOn = m.ergOn ?? true;
}
// Vuelve a cargar la ruta de la salida: la misma de la lista si se puede, y si no la copia guardada
async function restoreRoute(d) {
  const m = d.meta, key = m.routeKey;
  go('route');
  route = null;
  try { if (key && 'spm'.includes(key[0])) await pickRoute(key); } catch (e) { console.warn('Respaldo: ruta de la lista', e); }
  if (!route || Math.abs(route.total - m.total) > Math.max(50, m.total * 0.01)) {
    if (!d.route?.gpx) throw new Error('no se ha guardado la ruta');
    selectedKey = null;
    $('route-detail').hidden = false;
    $('rd-name').textContent = m.routeName;
    await loadText(d.route.gpx, m.routeName, m.routeName);
  }
  if (!route) throw new Error('no se pudo rehacer la ruta');
  workout = m.workout || null;
  showRouteWorkout();
}
const agoText = (t) => {
  const min = Math.round((Date.now() - t) / 60000);
  return min < 2 ? 'hace un momento' : min < 60 ? `hace ${min} min` : min < 1440 ? `hace ${Math.round(min / 60)} h` : `el ${new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })} a las ${new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;
};
async function checkRescue() {
  const m = await rescue.latest();
  if (!m) return;
  if (!m.stats || m.stats.elapsed < 30 || Date.now() - m.savedAt > 30 * 86400e3) { rescue.clear(); return; }
  const pct = m.total ? Math.min(100, Math.round((m.distance / m.total) * 100)) : 0;
  $('rs-text').innerHTML = `<b>${esc(m.routeName)}</b>${m.workout ? ` · ${esc(m.workout.name)}` : ''}<br>` +
    `${fmtN(m.stats.distance / 1000, 2)} km · ${fmtTime(m.stats.elapsed)} · +${fmtN(m.stats.ascent)} m · ${pct} % de la ruta`;
  $('rs-when').textContent = `Empezaste ${agoText(m.startTime)}. Último guardado ${agoText(m.savedAt)}.`;
  $('rs-bar').style.width = pct + '%';
  $('rs-status').textContent = '';
  $('rescue').hidden = false;
}
async function rescueAction(kind) {
  const btns = [...document.querySelectorAll('#rescue button')];
  for (const b of btns) b.disabled = true;
  $('rs-status').textContent = 'Recuperando la salida…';
  try {
    const d = await rescue.load();
    if (!d) throw new Error('no queda nada guardado');
    await restoreRoute(d);
    if (kind === 'go') {
      pendingResume = d;
      $('btn-start').textContent = `Seguir desde el km ${fmtN((d.meta.distance || 0) / 1000, 1)}`;
      $('rescue').hidden = true;
      $('route-detail').scrollIntoView({ block: 'nearest' });
      toast('Conecta el rodillo (y el pulso) si quieres y pulsa «Seguir desde el km…»', 8000);
      return;
    }
    // Guardar o descargar: se monta la salida tal como estaba, sin abrir el 3D
    mode = 'ride';
    startTime = d.meta.startTime;
    stats.reset();
    player = workout ? new WorkoutPlayer(workout, settings.ftp) : null;
    applyResume(d);
    if (kind === 'fit') {
      if (!stats.sec.length) throw new Error('no hay muestras guardadas para el archivo');
      fitTo(sessionFit(), fitName(), null, 'Archivo .fit descargado');
      $('rs-status').textContent = 'Archivo descargado. La salida sigue pendiente: puedes guardarla o seguir rodando.';
      player = null;
      return;
    }
    $('rescue').hidden = true;
    running = false; finished = false; race = null;
    finish(false);
  } catch (e) {
    console.warn('Respaldo', e);
    $('rs-status').textContent = 'No se pudo recuperar: ' + e.message;
  } finally {
    for (const b of btns) b.disabled = false;
  }
}
$('rs-go').onclick = () => rescueAction('go');
$('rs-save').onclick = () => rescueAction('save');
$('rs-fit').onclick = () => rescueAction('fit');
$('rs-drop').onclick = () => {
  if (!confirm('¿Borrar esta salida sin guardarla? No se puede deshacer.')) return;
  rescue.clear();
  $('rescue').hidden = true;
  toast('Salida descartada');
};
// Si eliges otra ruta, ya no se sigue la salida recuperada
$('pg-route').addEventListener('click', (e) => { if (pendingResume && e.target.closest('.rcard')) { pendingResume = null; showRouteWorkout(); } });
setTimeout(checkRescue, 600);

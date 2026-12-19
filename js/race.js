// TENAX Live · carrera o evento. Antes de la carrera el usuario prepara su directo: nombre con el que le verán,
// dorsal, nombre del evento, día y hora de salida y el track del recorrido (GPX, FIT o TCX).
// Con eso, quien le sigue ve el recorrido entero, el km por el que va, cuánto le queda, la pendiente que tiene
// delante, lo que le falta por subir y su llegada estimada. Vale con el botón de exterior (GPS del móvil) y con
// los GPS y relojes (el puente guarda la carrera junto al enlace del dispositivo).
// Se aplica desde 12 h antes de la salida hasta 24 h después; sin fecha, hasta que se quite.
import { parseGpx, fillMissingElevation, buildRoute } from './gpx.js?v=216';
import { parseFit, parseTcxActivity } from './activity.js?v=216';
import { routePoints } from './live.js?v=216';

const KEY = 'rodillo3d.liveRace';
const BEFORE = 12 * 3600e3, AFTER = 24 * 3600e3;

export function loadRace() {
  try { const r = JSON.parse(localStorage.getItem(KEY) || 'null'); return r && typeof r === 'object' ? r : null; } catch { return null; }
}
function saveRace(r) {
  if (r && (r.event || r.bib || r.pts?.length || r.name)) localStorage.setItem(KEY, JSON.stringify(r));
  else localStorage.removeItem(KEY);
}

// Carrera que vale ahora (con track): la que se manda al directo. null si no hay o ya pasó / aún falta mucho.
export function activeRace(now = Date.now()) {
  const r = loadRace();
  if (!r?.pts?.length) return null;
  if (r.start && (now < r.start - BEFORE || now > r.start + AFTER)) return null;
  return r;
}

// Lee el track (GPX, FIT o TCX) y lo deja como lo usa el directo: [lat, lon, ele, d] cada ~25 m
export async function readTrack(file, onProgress) {
  const isFit = /\.fit$/i.test(file.name);
  let name = '', pts;
  if (isFit) {
    const a = parseFit(await file.arrayBuffer());
    pts = a.points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)).map((p) => ({ lat: p.lat, lon: p.lon, ele: Number.isFinite(p.ele) ? p.ele : NaN }));
    name = a.name || '';
  } else {
    const text = await file.text();
    if (/<TrainingCenterDatabase/i.test(text)) {
      const a = parseTcxActivity(text);
      pts = a.points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)).map((p) => ({ lat: p.lat, lon: p.lon, ele: Number.isFinite(p.ele) ? p.ele : NaN }));
      name = a.name || '';
    } else ({ name, pts } = parseGpx(text));
  }
  if (!pts || pts.length < 2) throw new Error('el archivo no trae un recorrido con posiciones GPS');
  await fillMissingElevation(pts, onProgress);
  const r = buildRoute(name && name !== 'Ruta' ? name : file.name.replace(/\.(gpx|fit|tcx)$/i, ''), pts);
  return { track: r.name.slice(0, 80), total: Math.round(r.total), gain: Math.round(r.gain), pts: routePoints(r) };
}

const fmt1 = (n) => n.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const toLocalInput = (ms) => { if (!ms) return ''; const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };

// Enlaza el apartado «Carrera o evento» del apartado Live.
// onChange(race) se llama al guardar o quitar (la app vuelve a registrar el enlace de los GPS y relojes).
export function initRaceUI({ $, toast = () => {}, defaultName = () => '', onChange = () => {}, onSave = async () => ({ ok: false }) }) {
  if (!$('race-event')) return;
  const fill = () => {
    const r = loadRace() || {};
    $('race-name').value = r.name || '';
    $('race-name').placeholder = defaultName() || 'Como quieres que te vean';
    $('race-event').value = r.event || '';
    $('race-bib').value = r.bib || '';
    $('race-start').value = toLocalInput(r.start);
    render();
  };
  const render = () => {
    const r = loadRace(), act = activeRace();
    $('race-clear').hidden = !r;
    const tr = isTraining(r), what = tr ? 'entrenamiento' : 'carrera';
    $('race-save').textContent = r?.pts?.length ? 'Guardar' : 'Guardar (falta el track)';
    $('race-clear').textContent = tr ? 'Quitar entrenamiento' : 'Quitar carrera';
    $('race-file-tx').textContent = r?.pts?.length ? 'Cambiar el track' : 'Cargar el track (GPX, FIT o TCX)';
    const card = $('race-card');
    if (!r?.pts?.length) {
      card.hidden = true;
      $('race-state').textContent = r ? 'Falta el track: cárgalo para que te vean sobre el recorrido.' : '';
      return;
    }
    card.hidden = false;
    const when = r.start ? new Date(r.start).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
    card.innerHTML = `<div><b>${tr ? '🚴' : '🏁'} ${esc(r.event || (tr ? 'Entrenamiento' : 'Carrera o evento'))}</b><i class="race-bib">${tr ? 'Entrenamiento' : 'Carrera'}</i>${r.bib ? ` <i class="race-bib">Dorsal ${esc(r.bib)}</i>` : ''}</div>` +
      `<span>${esc(r.track)} · ${fmt1(r.total / 1000)} km · +${Math.round(r.gain || 0).toLocaleString('es-ES')} m${when ? ' · salida ' + esc(when) : ''}</span>`;
    $('race-state').textContent = act
      ? 'Lista: al empezar un directo en exterior (botón de arriba o tu GPS o reloj) te verán sobre este recorrido. Con track no hay zona privada.'
      : r.start && Date.now() < r.start ? 'Guardada. Se activará sola 12 horas antes de la salida; hasta entonces tus salidas se emiten como siempre.'
        : 'Esta carrera ya pasó: tus salidas se emiten como siempre. Quítala o pon otra.';
    if (tr && act) $('race-state').textContent += ' Sin hora de salida vale para todas tus salidas hasta que lo quites.';
  };
  const save = (patch) => {
    const r = { ...(loadRace() || {}), ...patch };
    saveRace(r);
    render();
    onChange(activeRace());
  };
  // Botón «Guardar carrera»: recoge lo escrito (aunque no se haya salido de la casilla), lo guarda en este aparato
  // y lo manda al servidor del directo; el aviso dice claramente dónde ha quedado guardada.
  const fields = () => {
    const t = $('race-start').value ? new Date($('race-start').value).getTime() : 0;
    return { name: $('race-name').value.trim().slice(0, 40), event: $('race-event').value.trim().slice(0, 60), bib: $('race-bib').value.trim().slice(0, 8), start: Number.isFinite(t) ? t : 0 };
  };
  $('race-save').onclick = async () => {
    const r = { ...(loadRace() || {}), ...fields() };
    if (!r.pts?.length) { $('race-state').textContent = '⚠️ Falta el track: pulsa «Cargar el track» y vuelve a guardar.'; return; }
    saveRace(r);
    render();
    const base = $('race-state').textContent;
    $('race-state').textContent = 'Guardando…';
    let res; try { res = await onSave(r); } catch (e) { res = { error: e.message }; }
    const tr = isTraining(r), warn = !tr && !r.start ? ' Ojo: no has puesto día y hora de salida.' : '';
    $('race-state').textContent = res?.ok ? (tr ? '✅ Entrenamiento guardado' : '✅ Carrera guardada') + ' en este aparato y en el servidor del directo: ya vale para Traccar y relojes. ' + base + warn
      : res?.off ? '✅ Guardado en este aparato. Para que valga con Traccar, marca arriba «Autorizo emitir mis entrenamientos en directo» y pulsa Guardar otra vez.'
        : '⚠️ Guardado en este aparato, pero no se pudo enviar al servidor del directo' + (res?.error ? ' (' + res.error + ')' : '') + '. Comprueba la conexión y pulsa Guardar otra vez.';
    toast(res?.ok ? (tr ? 'Guardado como entrenamiento' : 'Guardado como carrera') : 'Guardado solo en este aparato', 2500);
  };
  $('race-name').addEventListener('change', (e) => save({ name: e.target.value.trim().slice(0, 40) }));
  $('race-event').addEventListener('change', (e) => save({ event: e.target.value.trim().slice(0, 60) }));
  $('race-bib').addEventListener('change', (e) => save({ bib: e.target.value.trim().slice(0, 8) }));
  $('race-start').addEventListener('change', (e) => { const t = e.target.value ? new Date(e.target.value).getTime() : 0; save({ start: Number.isFinite(t) ? t : 0 }); });
  $('race-file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    $('race-state').textContent = 'Leyendo el track…';
    try {
      const t = await readTrack(f, (p) => { $('race-state').textContent = `Obteniendo altitudes… ${Math.round(p * 100)} %`; });
      const patch = { ...t };
      if (!$('race-event').value.trim()) { patch.event = t.track.slice(0, 60); $('race-event').value = patch.event; }
      save(patch);
      toast(`Track cargado: ${fmt1(t.total / 1000)} km`, 2500);
    } catch (err) { $('race-state').textContent = 'No se pudo leer el track: ' + err.message; }
  });
  $('race-clear').onclick = () => { const tr = isTraining(loadRace()); saveRace(null); fill(); onChange(null); toast(tr ? 'Entrenamiento quitado' : 'Carrera quitada', 1800); };
  fill();
  return { refresh: fill };
}
// Sin dorsal ni hora de salida es un entrenamiento con track; con alguno de los dos, una carrera (pedido del CEO)
export const isTraining = (r) => !r?.bib && !r?.start;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

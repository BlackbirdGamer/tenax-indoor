// «Crear mi propia ruta»: el usuario toca puntos en un mapa y la app traza la ruta por carreteras y caminos reales.
// Motor de rutas: BRouter (brouter.de, gratuito, sin clave y con CORS abierto), con perfiles de carretera, gravel y
// BTT. Si BRouter no responde, se usa el OSRM de bicicleta de FOSSGIS (routing.openstreetmap.de). Cada tramo entre
// dos puntos se pide una sola vez y se guarda, para no repetir peticiones al deshacer o cambiar de modo.
// La altitud NO es la de BRouter: se pone con el mismo relieve que el 3D (MDT05 del IGN en España, Terrarium fuera),
// así el perfil que ves aquí es el mismo que vas a subir en el rodillo.
// El mapa de fondo son las teselas de OpenStreetMap (con su atribución), dibujadas en un lienzo propio: arrastrar
// para mover, rueda o pellizco para el zoom y un toque para poner un punto.
import { haversine, buildRoute } from './gpx.js?v=192';
import { elevationFromTiles } from './dem.js?v=192';
import { mdtCovers, mdtTile } from './mdt.js?v=192';

const TILE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const PROFILES = { road: 'fastbike', gravel: 'gravel', mtb: 'mtb' };
const OSRM = 'https://routing.openstreetmap.de/routed-bike/route/v1/driving/';
const START = { lat: 36.7423, lon: -5.1667, z: 13 }; // Ronda, si no hay ubicación ni ruta
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n, d = 0) => n.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });

// --- proyección web mercator (en píxeles del mundo al zoom z) ---
const W = (z) => 256 * 2 ** z;
const lon2x = (lon, z) => ((lon + 180) / 360) * W(z);
const lat2y = (lat, z) => { const s = Math.sin((lat * Math.PI) / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * W(z); };
const x2lon = (x, z) => (x / W(z)) * 360 - 180;
const y2lat = (y, z) => { const n = Math.PI - (2 * Math.PI * y) / W(z); return (180 / Math.PI) * Math.atan(Math.sinh(n)); };

export function initCreator({ $, save, toast }) {
  const st = {
    pts: [], // puntos tocados {lat, lon}
    seg: new Map(), // tramos ya trazados: clave → [{lat, lon}, …]
    line: [], // ruta completa (sin altitud)
    track: null, // ruta con altitud {pts, km, gain}
    mode: 'oneway', profile: 'road',
    view: { ...START }, busy: 0,
  };
  const cv = $('cr-map'), ctx = cv.getContext('2d');
  const tiles = new Map();
  let raf = 0;
  const draw = () => { if (!raf) raf = requestAnimationFrame(paint); };

  // --- mapa ---
  function size() {
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) {
      cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    }
    return { w: r.width, h: r.height, dpr };
  }
  function tile(z, x, y) {
    const n = 2 ** z; x = ((x % n) + n) % n;
    const k = `${z}/${x}/${y}`;
    let t = tiles.get(k);
    if (!t) {
      t = new Image(); t.crossOrigin = 'anonymous'; t.onload = draw;
      t.src = TILE.replace('{z}', z).replace('{x}', x).replace('{y}', y);
      tiles.set(k, t);
      if (tiles.size > 400) tiles.delete(tiles.keys().next().value);
    }
    return t;
  }
  const toScreen = (p, w, h) => {
    const { lat, lon, z } = st.view;
    return [lon2x(p.lon, z) - lon2x(lon, z) + w / 2, lat2y(p.lat, z) - lat2y(lat, z) + h / 2];
  };
  const toLatLon = (sx, sy, w, h) => {
    const { lat, lon, z } = st.view;
    return { lat: y2lat(lat2y(lat, z) + sy - h / 2, z), lon: x2lon(lon2x(lon, z) + sx - w / 2, z) };
  };
  function paint() {
    raf = 0;
    const { w, h, dpr } = size();
    if (!w) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#e8e4da'; ctx.fillRect(0, 0, w, h);
    const { lat, lon } = st.view, z = st.view.z, zi = Math.min(19, Math.max(2, Math.round(z)));
    const k = 2 ** (z - zi); // escala de las teselas cuando el zoom no es entero
    const cx = lon2x(lon, zi), cy = lat2y(lat, zi);
    const x0 = Math.floor((cx - w / 2 / k) / 256), x1 = Math.floor((cx + w / 2 / k) / 256);
    const y0 = Math.max(0, Math.floor((cy - h / 2 / k) / 256)), y1 = Math.min(2 ** zi - 1, Math.floor((cy + h / 2 / k) / 256));
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const t = tile(zi, x, y), sx = (x * 256 - cx) * k + w / 2, sy = (y * 256 - cy) * k + h / 2;
      if (t.complete && t.naturalWidth) ctx.drawImage(t, sx, sy, 256 * k + 0.5, 256 * k + 0.5);
    }
    // ruta
    if (st.line.length > 1) {
      ctx.lineJoin = ctx.lineCap = 'round';
      for (const [c, lw] of [['#ffffff', 7], ['#e2335a', 4]]) {
        ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath();
        st.line.forEach((p, i) => { const [sx, sy] = toScreen(p, w, h); i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); });
        ctx.stroke();
      }
    }
    // puntos: verde el inicio, rojo el final, blancos los intermedios
    st.pts.forEach((p, i) => {
      const [sx, sy] = toScreen(p, w, h), last = i === st.pts.length - 1 && i > 0;
      ctx.beginPath(); ctx.arc(sx, sy, i === 0 || last ? 8 : 6, 0, Math.PI * 2);
      ctx.fillStyle = i === 0 ? '#22a352' : last ? '#d83a3a' : '#ffffff'; ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = '#1d2a33'; ctx.stroke();
    });
  }
  new ResizeObserver(draw).observe(cv);

  // arrastrar, zoom con rueda o pellizco, y un toque sin mover = punto nuevo
  const ptr = new Map();
  let moved = 0, pinch = null;
  cv.addEventListener('pointerdown', (e) => {
    try { cv.setPointerCapture(e.pointerId); } catch {}
    ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptr.size === 1) moved = 0;
    if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: st.view.z }; moved = 99; }
  });
  cv.addEventListener('pointermove', (e) => {
    const old = ptr.get(e.pointerId);
    if (!old) return;
    const nw = [e.clientX, e.clientY];
    ptr.set(e.pointerId, nw);
    if (ptr.size === 2 && pinch) {
      const [a, b] = [...ptr.values()];
      st.view.z = Math.min(18, Math.max(3, pinch.z + Math.log2(Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d)));
      return draw();
    }
    const dx = nw[0] - old[0], dy = nw[1] - old[1];
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved < 6) return;
    const z = st.view.z;
    st.view.lon = x2lon(lon2x(st.view.lon, z) - dx, z);
    st.view.lat = Math.max(-85, Math.min(85, y2lat(lat2y(st.view.lat, z) - dy, z)));
    draw();
  });
  const up = (e) => {
    if (!ptr.has(e.pointerId)) return;
    ptr.delete(e.pointerId);
    if (ptr.size < 2) pinch = null;
    if (ptr.size === 0 && moved < 6 && e.type === 'pointerup') {
      const r = cv.getBoundingClientRect();
      addPoint(toLatLon(e.clientX - r.left, e.clientY - r.top, r.width, r.height));
    }
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    const at = toLatLon(sx, sy, r.width, r.height);
    st.view.z = Math.min(18, Math.max(3, st.view.z - Math.sign(e.deltaY) * 0.5));
    // el punto bajo el ratón se queda quieto
    const z = st.view.z;
    st.view.lon = x2lon(lon2x(at.lon, z) - sx + r.width / 2, z);
    st.view.lat = y2lat(lat2y(at.lat, z) - sy + r.height / 2, z);
    draw();
  }, { passive: false });
  $('cr-zin').onclick = () => { st.view.z = Math.min(18, Math.round(st.view.z) + 1); draw(); };
  $('cr-zout').onclick = () => { st.view.z = Math.max(3, Math.round(st.view.z) - 1); draw(); };

  // --- buscar un sitio (Nominatim de OpenStreetMap) y «mi ubicación» ---
  async function search() {
    const q = $('cr-q').value.trim();
    if (q.length < 2) return;
    say('Buscando «' + q + '»…');
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=es&q=' + encodeURIComponent(q));
      const [hit] = await r.json();
      if (!hit) return say('No hemos encontrado ese sitio. Prueba con el nombre del pueblo o la ciudad.');
      st.view = { lat: +hit.lat, lon: +hit.lon, z: 14 };
      draw(); say('Toca en el mapa el punto de salida.');
    } catch { say('No se pudo buscar ahora. Mueve el mapa a mano.'); }
  }
  $('cr-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } });
  $('cr-go').onclick = search;
  $('cr-here').onclick = () => {
    if (!navigator.geolocation) return say('Este dispositivo no da la ubicación.');
    navigator.geolocation.getCurrentPosition((p) => { st.view = { lat: p.coords.latitude, lon: p.coords.longitude, z: 14 }; draw(); },
      () => say('No hemos podido saber dónde estás. Busca el pueblo arriba.'), { timeout: 10000 });
  };

  // --- puntos y trazado ---
  function addPoint(p) { st.pts.push(p); retrace(); }
  $('cr-undo').onclick = () => { st.pts.pop(); retrace(); };
  $('cr-clear').onclick = () => { if (st.pts.length && !confirm('¿Borrar todos los puntos?')) return; st.pts = []; retrace(); };
  for (const b of document.querySelectorAll('#cr-mode [data-mode]')) b.onclick = () => {
    st.mode = b.dataset.mode;
    for (const o of document.querySelectorAll('#cr-mode [data-mode]')) o.setAttribute('aria-pressed', String(o === b));
    retrace();
  };
  $('cr-profile').onchange = () => { st.profile = $('cr-profile').value; retrace(); };

  async function legOf(a, b) {
    const key = `${st.profile}|${a.lat.toFixed(6)},${a.lon.toFixed(6)}|${b.lat.toFixed(6)},${b.lon.toFixed(6)}`;
    if (st.seg.has(key)) return st.seg.get(key);
    let pts = null;
    try {
      const u = `https://brouter.de/brouter?lonlats=${a.lon.toFixed(6)},${a.lat.toFixed(6)}|${b.lon.toFixed(6)},${b.lat.toFixed(6)}&profile=${PROFILES[st.profile]}&alternativeidx=0&format=geojson`;
      const r = await fetch(u);
      if (!r.ok) throw new Error('BRouter ' + r.status);
      const g = await r.json();
      pts = g.features[0].geometry.coordinates.map(([lon, lat]) => ({ lat, lon }));
    } catch (e) {
      console.warn('BRouter no responde, se usa OSRM', e);
      const r = await fetch(`${OSRM}${a.lon.toFixed(6)},${a.lat.toFixed(6)};${b.lon.toFixed(6)},${b.lat.toFixed(6)}?overview=full&geometries=geojson`);
      if (!r.ok) throw new Error('No hay motor de rutas disponible ahora mismo');
      const g = await r.json();
      if (!g.routes?.length) throw new Error('No hay camino entre esos dos puntos');
      pts = g.routes[0].geometry.coordinates.map(([lon, lat]) => ({ lat, lon }));
    }
    st.seg.set(key, pts);
    return pts;
  }
  let gen = 0;
  async function retrace() {
    const my = ++gen;
    st.track = null;
    $('cr-undo').disabled = !st.pts.length;
    $('cr-clear').disabled = !st.pts.length;
    showTrack();
    if (st.pts.length < 2) {
      st.line = [];
      draw();
      return say(st.pts.length ? 'Ahora toca el siguiente punto (o el final).' : 'Toca en el mapa el punto de salida. Luego los puntos por los que quieras pasar y el final.');
    }
    const way = st.mode === 'loop' ? [...st.pts, st.pts[0]] : st.pts;
    say('Trazando la ruta por carreteras y caminos…');
    let line = [];
    try {
      const legs = await Promise.all(way.slice(1).map((b, i) => legOf(way[i], b)));
      if (my !== gen) return;
      for (const l of legs) line.push(...(line.length ? l.slice(1) : l));
    } catch (e) {
      if (my !== gen) return;
      return say('No se pudo trazar: ' + (e.message || e) + '. Prueba a mover el último punto (Deshacer) o espera un poco.');
    }
    if (st.mode === 'back') line = line.concat(line.slice(0, -1).reverse());
    st.line = line;
    draw();
    say('Calculando el perfil con el relieve del 3D…');
    clearTimeout(retrace.t);
    retrace.t = setTimeout(() => elevate(my), 500);
  }

  // Altitud con el mismo relieve que el 3D: Terrarium para todos los puntos y, en España, MDT05 encima
  // (si la ruta no pide demasiadas teselas). Antes se densifica a un punto cada 20 m para no perder repechos.
  async function elevate(my) {
    const dense = [];
    st.line.forEach((p, i) => {
      if (i) {
        const a = st.line[i - 1], n = Math.floor(haversine(a, p) / 20);
        for (let k = 1; k <= n; k++) dense.push({ lat: a.lat + ((p.lat - a.lat) * k) / (n + 1), lon: a.lon + ((p.lon - a.lon) * k) / (n + 1) });
      }
      dense.push({ lat: p.lat, lon: p.lon });
    });
    try {
      await elevationFromTiles(dense);
      await mdtRefine(dense);
    } catch (e) { console.warn('Relieve', e); }
    if (my !== gen) return;
    if (dense.some((p) => !Number.isFinite(p.ele))) return say('No se pudo obtener la altitud. Revisa la conexión y toca Deshacer y otra vez el punto.');
    const r = buildRoute('Mi ruta', dense);
    st.track = { pts: dense, km: r.total / 1000, gain: r.gain, route: r };
    showTrack();
    say('Ruta lista. Añade más puntos, cambia el modo o ponle nombre y guárdala.');
  }
  async function mdtRefine(pts) {
    if (!pts.every((p) => mdtCovers(p.lat, p.lon))) return;
    const Z = 14, need = new Map();
    for (const p of pts) { const k = Math.floor(lon2x(p.lon, Z) / 256) + '/' + Math.floor(lat2y(p.lat, Z) / 256); need.set(k, null); }
    if (need.size > 60) return; // rutas muy largas: basta Terrarium para el perfil
    const lat = (ty) => y2lat(ty * 256, Z), lon = (tx) => x2lon(tx * 256, Z);
    const keys = [...need.keys()];
    let next = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (next < keys.length) { const k = keys[next++]; const [tx, ty] = k.split('/').map(Number); need.set(k, await mdtTile(tx, ty, lat, lon)); }
    }));
    for (const p of pts) {
      const gx = lon2x(p.lon, Z) - 0.5, gy = lat2y(p.lat, Z) - 0.5;
      const at = (x, y) => { const t = need.get(Math.floor(x / 256) + '/' + Math.floor(y / 256)); return t ? t[(y & 255) * 256 + (x & 255)] : NaN; };
      const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
      const v = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
      if (Number.isFinite(v)) p.ele = v;
    }
  }

  // --- perfil, cifras y guardar ---
  function showTrack() {
    const t = st.track, ok = !!t;
    $('cr-stats').textContent = ok ? `${fmt(t.km, 1)} km · +${fmt(t.gain)} m de desnivel` : '';
    for (const id of ['cr-save', 'cr-gpx']) $(id).disabled = !ok;
    const pc = $('cr-prof');
    pc.hidden = !ok;
    if (!ok) return;
    const r = pc.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    pc.width = Math.round(r.width * dpr); pc.height = Math.round(r.height * dpr);
    const g = pc.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = r.width, h = r.height, R = t.route;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < R.n; i++) { lo = Math.min(lo, R.ele[i]); hi = Math.max(hi, R.ele[i]); }
    const span = Math.max(20, hi - lo);
    g.clearRect(0, 0, w, h);
    g.beginPath(); g.moveTo(0, h);
    for (let i = 0; i < R.n; i++) g.lineTo((i / Math.max(1, R.n - 1)) * w, h - 14 - ((R.ele[i] - lo) / span) * (h - 24));
    g.lineTo(w, h); g.closePath();
    g.fillStyle = 'rgba(226,51,90,.25)'; g.fill();
    g.strokeStyle = '#e2335a'; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#55606b'; g.font = '12px system-ui, sans-serif';
    g.fillText(`${fmt(hi)} m`, 4, 12); g.fillText(`${fmt(lo)} m`, 4, h - 2);
  }
  function gpxText(name) {
    const n = esc(name);
    return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="TENAX Indoor · ruta trazada con BRouter · © OpenStreetMap contributors (ODbL)" xmlns="http://www.topografix.com/GPX/1/1">' +
      `<metadata><name>${n}</name></metadata><trk><name>${n}</name><type>${st.profile === 'mtb' ? 'mtb' : 'cycling'}</type><trkseg>\n` +
      st.track.pts.map((p) => `<trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><ele>${p.ele.toFixed(1)}</ele></trkpt>`).join('\n') +
      '\n</trkseg></trk></gpx>\n';
  }
  const nameOf = () => $('cr-name').value.trim() || 'Mi ruta';
  $('cr-gpx').onclick = () => {
    if (!st.track) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([gpxText(nameOf())], { type: 'application/gpx+xml' }));
    a.download = nameOf().replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.gpx';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  $('cr-save').onclick = async () => {
    if (!st.track) return;
    const name = nameOf();
    await save({ name, text: gpxText(name), km: st.track.km, gain: st.track.gain });
    toast(`«${name}» guardada en «Mis rutas»`);
  };

  function say(s) { $('cr-status').textContent = s; }
  return {
    show() {
      if (!st.shown) {
        st.shown = true;
        say('Busca un pueblo o mueve el mapa, y toca el punto de salida.');
        if (navigator.permissions?.query) navigator.permissions.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted') $('cr-here').click(); }).catch(() => {});
      }
      draw();
    },
    _st: st, // para las pruebas
  };
}

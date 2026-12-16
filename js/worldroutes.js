// Rutas del mundo: rutas ciclistas reales de OpenStreetMap (© colaboradores de OpenStreetMap, licencia ODbL),
// por continente y país. La lista de cada país y el track de cada ruta se descargan al elegirlos (Overpass),
// así aparecen solas las rutas nuevas que la gente añade al mapa. La altitud la pone la app (fillMissingElevation).

const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const CACHE = 'rodillo3d.world.'; // + país: lista guardada 14 días

export const CONTINENTS = [
  { id: 'eu', name: 'Europa', countries: [
    ['ES', 'España'], ['PT', 'Portugal'], ['FR', 'Francia'], ['IT', 'Italia'], ['AD', 'Andorra'], ['CH', 'Suiza'], ['AT', 'Austria'],
    ['DE', 'Alemania'], ['BE', 'Bélgica'], ['NL', 'Países Bajos'], ['LU', 'Luxemburgo'], ['GB', 'Reino Unido'], ['IE', 'Irlanda'],
    ['DK', 'Dinamarca'], ['NO', 'Noruega'], ['SE', 'Suecia'], ['FI', 'Finlandia'], ['IS', 'Islandia'], ['PL', 'Polonia'],
    ['CZ', 'Chequia'], ['SK', 'Eslovaquia'], ['HU', 'Hungría'], ['SI', 'Eslovenia'], ['HR', 'Croacia'], ['BA', 'Bosnia y Herzegovina'],
    ['ME', 'Montenegro'], ['RS', 'Serbia'], ['AL', 'Albania'], ['MK', 'Macedonia del Norte'], ['GR', 'Grecia'], ['BG', 'Bulgaria'],
    ['RO', 'Rumanía'], ['MD', 'Moldavia'], ['UA', 'Ucrania'], ['LT', 'Lituania'], ['LV', 'Letonia'], ['EE', 'Estonia'],
    ['MT', 'Malta'], ['CY', 'Chipre'], ['MC', 'Mónaco'], ['SM', 'San Marino'], ['LI', 'Liechtenstein'], ['TR', 'Turquía'],
  ] },
  { id: 'na', name: 'América del Norte y Central', countries: [
    ['US', 'Estados Unidos'], ['CA', 'Canadá'], ['MX', 'México'], ['GT', 'Guatemala'], ['CR', 'Costa Rica'], ['PA', 'Panamá'],
    ['CU', 'Cuba'], ['DO', 'República Dominicana'], ['PR', 'Puerto Rico'],
  ] },
  { id: 'sa', name: 'América del Sur', countries: [
    ['CO', 'Colombia'], ['EC', 'Ecuador'], ['PE', 'Perú'], ['BO', 'Bolivia'], ['CL', 'Chile'], ['AR', 'Argentina'], ['UY', 'Uruguay'],
    ['PY', 'Paraguay'], ['BR', 'Brasil'], ['VE', 'Venezuela'],
  ] },
  { id: 'af', name: 'África', countries: [
    ['MA', 'Marruecos'], ['TN', 'Túnez'], ['ZA', 'Sudáfrica'], ['KE', 'Kenia'], ['RW', 'Ruanda'], ['NA', 'Namibia'], ['EG', 'Egipto'],
  ] },
  { id: 'as', name: 'Asia', countries: [
    ['JP', 'Japón'], ['KR', 'Corea del Sur'], ['TW', 'Taiwán'], ['CN', 'China'], ['TH', 'Tailandia'], ['VN', 'Vietnam'], ['MY', 'Malasia'],
    ['SG', 'Singapur'], ['ID', 'Indonesia'], ['PH', 'Filipinas'], ['IN', 'India'], ['NP', 'Nepal'], ['IL', 'Israel'], ['AE', 'Emiratos Árabes'],
    ['GE', 'Georgia'], ['AM', 'Armenia'], ['KZ', 'Kazajistán'],
  ] },
  { id: 'oc', name: 'Oceanía', countries: [['AU', 'Australia'], ['NZ', 'Nueva Zelanda']] },
];

const NETWORK = { icn: 'Internacional', ncn: 'Nacional', rcn: 'Regional', lcn: 'Local', mtb: 'BTT' };
const LEVEL = { icn: 0, ncn: 1, rcn: 2, lcn: 3 };

async function overpass(q) {
  let last;
  for (const url of [...ENDPOINTS, ...ENDPOINTS]) {
    try {
      const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q) });
      if (r.ok) { const t = await r.text(); if (t[0] === '{') { const j = JSON.parse(t); if (!/timed out|out of memory/i.test(j.remark || '')) return j; } }
      last = new Error(`el servidor de mapas está saturado (${r.status})`);
    } catch (e) { last = e; }
    await new Promise((res) => setTimeout(res, 4000));
  }
  throw last || new Error('sin respuesta del servidor de mapas');
}

// Lista de un país: se pide a OpenStreetMap (Overpass) la primera vez y se guarda 14 días en el dispositivo.
// Fila: [id, nombre, red, km, ref, desde, hasta]
const rowToRoute = (x) => {
  const net = x[2] || 'lcn';
  const km = parseFloat(String(x[3] || '').replace(',', '.'));
  return { id: x[0], name: x[1], net, netName: NETWORK[net] || 'Local', km: Number.isFinite(km) && km > 0 ? km : null, ref: x[4] || '', from: x[5] || '', to: x[6] || '', mtb: net === 'mtb' };
};
const sortRoutes = (list) => list.sort((a, b) => (LEVEL[a.net] ?? 4) - (LEVEL[b.net] ?? 4) || a.name.localeCompare(b.name, 'es'));
export function cachedCountry(iso) {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE + iso) || 'null');
    if (c?.rows && Date.now() - c.t < 14 * 864e5) return sortRoutes(c.rows.map(rowToRoute));
  } catch { /* sin caché */ }
  return null;
}
export async function countryRoutes(iso, { refresh = false } = {}) {
  if (!refresh) { const c = cachedCountry(iso); if (c) return c; }
  const j = await overpass(`[out:json][timeout:240];area["ISO3166-1"="${iso}"][admin_level=2]->.a;rel(area.a)["type"="route"]["route"~"^(bicycle|mtb)$"]["name"];out tags;`);
  const rows = j.elements.map((e) => { const t = e.tags; return [e.id, t['name:es'] || t.name, t.route === 'mtb' ? 'mtb' : (t.network || ''), t.distance || '', t.ref || '', t.from || '', t.to || '']; });
  try { localStorage.setItem(CACHE + iso, JSON.stringify({ t: Date.now(), rows })); } catch { /* lleno */ }
  return sortRoutes(rows.map(rowToRoute));
}

// Búsqueda por nombre en todo el mundo (Waymarked Trails, también datos de OpenStreetMap): responde al momento
export async function searchWorld(q) {
  const r = await fetch(`https://cycling.waymarkedtrails.org/api/v1/list/search?query=${encodeURIComponent(q)}&limit=50`);
  if (!r.ok) throw new Error('el buscador respondió ' + r.status);
  const j = await r.json();
  const G = { INT: 'icn', NAT: 'ncn', REG: 'rcn', LOC: 'lcn' };
  return (j.results || []).filter((x) => x.type === 'relation').map((x) => rowToRoute([x.id, x.name, G[x.group] || 'lcn', '', x.ref || '', x.itinerary?.[0] || '', x.itinerary?.[x.itinerary.length - 1] || '']));
}

// Geometría de una relación desde la API oficial de OpenStreetMap (rápida); si falla, desde Overpass.
// Devuelve los tramos en el orden de la relación. Las «súper rutas» (EuroVelo…) se recorren etapa a etapa.
async function relationWays(id, budgetKm, depth = 0) {
  let rel, nodes = new Map(), ways = new Map();
  try {
    const r = await fetch(`https://api.openstreetmap.org/api/0.6/relation/${id}/full.json`);
    if (!r.ok) throw new Error('OSM ' + r.status);
    const j = await r.json();
    for (const e of j.elements) {
      if (e.type === 'node') nodes.set(e.id, { lat: e.lat, lon: e.lon });
      else if (e.type === 'way') ways.set(e.id, e.nodes);
      else if (e.type === 'relation' && e.id === id) rel = e;
    }
  } catch {
    const j = await overpass(`[out:json][timeout:120];rel(${id});out geom;`);
    const e = j.elements.find((x) => x.type === 'relation');
    if (!e) throw new Error('la ruta ya no existe en el mapa');
    rel = { tags: e.tags, members: e.members.map((m) => ({ ...m, geom: m.geometry?.map((g) => ({ lat: g.lat, lon: g.lon })) })) };
  }
  const skip = /alternative|excursion|approach|connection|backward/;
  const out = [];
  let km = 0;
  for (const m of rel.members) {
    if (skip.test(m.role || '')) continue;
    if (m.type === 'way') {
      const g = m.geom || ways.get(m.ref)?.map((n) => nodes.get(n)).filter(Boolean);
      if (g?.length > 1) out.push(g);
    } else if (m.type === 'relation' && depth < 2 && km < budgetKm) {
      const sub = await relationWays(m.ref, budgetKm - km, depth + 1).catch(() => null);
      if (sub) { out.push(...sub.ways); km += sub.km; }
    }
  }
  const len = out.reduce((s, w) => s + w.reduce((t, q, i) => (i ? t + dist(w[i - 1], q) : 0), 0), 0) / 1000;
  return { tags: rel.tags || {}, ways: out, km: depth ? len : len };
}

const R = 6371000, rad = Math.PI / 180;
function dist(a, b) {
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad), y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * R;
}

// Track de una ruta: se encadenan sus tramos en orden, dando la vuelta a los que van al revés.
// Si la relación tiene huecos o variantes, se queda el trozo continuo más largo.
export async function routeTrack(id, { maxKm = 400 } = {}) {
  const { tags, ways } = await relationWays(id, maxKm + 50);
  if (!ways.length) throw new Error('la ruta no tiene tramos dibujados en el mapa');
  const rel = { tags };
  const pieces = [];
  let cur = null, single = false; // single: el trozo actual aún es un solo tramo (se puede girar)
  for (const w of ways) {
    if (!cur) { cur = [...w]; single = true; continue; }
    const end = cur[cur.length - 1], start = cur[0];
    const opts = [[dist(end, w[0]), false, false], [dist(end, w[w.length - 1]), false, true]];
    if (single) opts.push([dist(start, w[0]), true, false], [dist(start, w[w.length - 1]), true, true]);
    const [best, flipCur, flipW] = opts.reduce((p, q) => (q[0] < p[0] ? q : p));
    if (best > 150) { pieces.push(cur); cur = [...w]; single = true; continue; }
    if (flipCur) cur.reverse();
    cur.push(...(flipW ? [...w].reverse() : w).slice(1));
    single = false;
  }
  pieces.push(cur);
  // Tramos guardados en desorden en el mapa: se van uniendo los trozos cuyos extremos se tocan (hasta 500 m)
  for (let merged = true; merged && pieces.length > 1;) {
    merged = false;
    let best = null;
    for (let i = 0; i < pieces.length; i++) {
      for (let k = i + 1; k < pieces.length; k++) {
        const a = pieces[i], b = pieces[k];
        const ends = [[dist(a[a.length - 1], b[0]), 0], [dist(a[a.length - 1], b[b.length - 1]), 1], [dist(a[0], b[0]), 2], [dist(a[0], b[b.length - 1]), 3]];
        for (const [d, how] of ends) if (d <= 500 && (!best || d < best.d)) best = { d, i, k, how };
      }
    }
    if (best) {
      const a = pieces[best.i], b = pieces[best.k];
      const joined = best.how === 0 ? [...a, ...b] : best.how === 1 ? [...a, ...[...b].reverse()] : best.how === 2 ? [...[...a].reverse(), ...b] : [...b, ...a];
      pieces.splice(best.k, 1); pieces[best.i] = joined; merged = true;
    }
  }
  const len = (p) => p.reduce((s, q, i) => (i ? s + dist(p[i - 1], q) : 0), 0);
  let track = pieces.reduce((a, b) => (len(b) > len(a) ? b : a));
  let total = len(track);
  if (total < 1000) throw new Error('la ruta está incompleta en el mapa');
  // Muy larga: solo los primeros maxKm (la app avisa)
  let cut = false;
  if (total > maxKm * 1000) {
    let s = 0, k = 1;
    for (; k < track.length && s < maxKm * 1000; k++) s += dist(track[k - 1], track[k]);
    track = track.slice(0, k); total = s; cut = true;
  }
  // Un punto cada 40 m como mucho (la altitud se pide por lotes de 100 puntos)
  const step = Math.max(40, total / 4000);
  const pts = [track[0]];
  let acc = 0;
  for (let i = 1; i < track.length; i++) {
    acc += dist(track[i - 1], track[i]);
    if (acc >= step || i === track.length - 1) { pts.push(track[i]); acc = 0; }
  }
  const name = rel.tags?.['name:es'] || rel.tags?.name || 'Ruta OSM';
  const gpx = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="TENAX Indoor · © OpenStreetMap contributors (ODbL)" xmlns="http://www.topografix.com/GPX/1/1">' +
    `<metadata><name>${name.replace(/[<&>]/g, '')}</name><link href="https://www.openstreetmap.org/relation/${id}"/></metadata><trk><name>${name.replace(/[<&>]/g, '')}</name><type>${rel.tags?.route === 'mtb' ? 'mtb' : 'cycling'}</type><trkseg>` +
    pts.map((p) => `<trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"/>`).join('') + '</trkseg></trk></gpx>';
  return { gpx, name, km: total / 1000, cut, pieces: pieces.length };
}

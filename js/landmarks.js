// Elementos con nombre (ermitas, estatuas, monumentos…) cuya forma no dice el mapa.
//
// NORMA (vale para todos los recorridos, también los importados):
//  1. Si el mapa dice la forma (estatua, busto, fuente, obelisco…), se dibuja esa forma.
//  2. Si no la dice pero el elemento tiene nombre, se busca qué es:
//     a) en el CATÁLOGO de abajo, hecho mirando fotos reales del sitio (una por elemento, con su fuente);
//     b) en su ficha de Wikidata, si el mapa la enlaza (qué tipo de cosa es: ermita, cruz, torre…);
//     c) por las palabras del nombre («Ermita…», «Cruz…», «Dama…», «Molino…»).
//     Con eso se modela algo parecido y queda anotado en la revisión como «modelado según fotos / nombre».
//  3. Solo si nada de eso dice qué es, no se dibuja y queda como duda.
// Las fotos se miran a mano y se resumen aquí en medidas y colores: nunca se copian imágenes de Google Maps
// ni de sus vistas 3D (sus condiciones lo prohíben), solo fotos publicadas del elemento.

export const CATALOG = [
  {
    match: /ermita de la virgen de la escarihuela/i, kind: 'chapel',
    // Fotos: Diputación de Málaga (malaga.es, patrimonio) y conocetusfuentes.com (M. Limón, 2016)
    opts: { w: 6, l: 9, h: 4.2, wall: '#f4f2ec', trim: '#c98a4e', roof: '#b4553a', door: '#5a3a26', plinth: '#a9a39a', bellGable: true, side: 'shrine' },
  },
  {
    match: /^dama goyesca$/i, kind: 'lady',
    // Fotos: minube.com (Lala). Bronce a tamaño natural de Francisco Parra (2009): traje goyesco de falda larga,
    // mangas abullonadas, pelo rizado recogido, abanico cerrado en la mano. Pedestal de piedra.
    opts: { bronze: '#5b4a36' },
  },
  {
    match: /agradecimiento a los m[eé]dicos|monumento a los sanitarios/i, kind: 'heart',
    // Foto: Diario Sur (21-6-2021). Gran corazón blanco abierto con una cruz azul de farmacia y un
    // electrocardiograma dentro, en el centro de una rotonda, con un cartel blanco delante.
    opts: { color: '#f5f5f5', cross: '#2f8fd8' },
  },
  {
    match: /remodelaci[oó]n de la plaza/i, kind: 'monolith',
    // Placa conmemorativa de la reforma de la plaza: piedra baja con su placa
    opts: { h: 1.1 },
  },
];

// Tipos de Wikidata (P31 «es un/una») → forma que sabemos dibujar
const WIKIDATA_KIND = {
  Q108325: 'chapel', Q1457501: 'chapel', Q16970: 'chapel', Q2977: 'chapel', Q44613: 'chapel', Q160742: 'chapel', // capilla, ermita, iglesia, catedral, monasterio, abadía
  Q17505024: 'chapel', Q1088552: 'chapel', Q56242215: 'chapel',
  Q179700: 'statue', Q860861: 'sculpture', Q241045: 'bust', Q4989906: 'monument', Q5003624: 'monument',
  Q170980: 'monument', Q483453: 'fountain', Q40540: 'cross', Q2309609: 'cross', Q2972371: 'cross',
  Q1497364: 'statue', Q245117: 'statue', Q17489160: 'statue', Q12518: 'tower', Q1440300: 'tower', Q38720: 'windmill', Q721747: 'monolith', Q11666766: 'monolith',
};

// Palabras del nombre → forma
const BY_NAME = [
  [/\b(ermita|capilla|santuario|iglesia|parroquia|bas[ií]lica|chapelle|[ée]glise|chapel|church|kapelle|kirche)\b/i, 'chapel'],
  [/\b(cruz|crucero|calvario|croix|cross|kreuz)\b/i, 'cross'],
  [/\b(dama|virgen|se[ñn]ora|mujer|madre|santa|reina|bailaora|lavandera)\b/i, 'lady'],
  [/\b(busto|bust)\b/i, 'bust'],
  [/\b(estatua|statue|monumento a(l)? (?!los)|homenaje a(l)? (?!los))/i, 'statue'],
  [/\b(toro|caballo|le[oó]n|[áa]guila|bull|horse|lion|eagle|cabra|oso)\b/i, 'animal'],
  [/\b(fuente|font|fontaine|fountain|pil[oó]n|abrevadero|lavadero)\b/i, 'fountain'],
  [/\b(obelisco|obelisk|ob[ée]lisque|columna|column)\b/i, 'monument'],
  [/\b(torre|tower|tour|atalaya)\b/i, 'tower'],
  [/\b(molino|windmill|moulin)\b/i, 'windmill'],
  [/\b(placa|plaque|l[aá]pida|monolito|hito|memoria|recuerdo|remodelaci[oó]n|inauguraci[oó]n)\b/i, 'monolith'],
];

export function fromCatalog(name) {
  if (!name) return null;
  const c = CATALOG.find((e) => e.match.test(name));
  return c ? { kind: c.kind, opts: c.opts, how: 'fotos' } : null;
}

export function fromName(name) {
  if (!name) return null;
  for (const [re, kind] of BY_NAME) if (re.test(name)) return { kind, opts: {}, how: 'nombre' };
  return null;
}

// Consulta la ficha de Wikidata (gratuita, sin clave). Se guarda en este navegador.
export async function fromWikidata(qid) {
  if (!/^Q\d+$/.test(qid || '')) return null;
  const key = 'rodillo3d.wd.' + qid;
  let types = null;
  try { types = JSON.parse(localStorage.getItem(key) || 'null'); } catch {}
  if (!types) {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 6000);
      const j = await (await fetch(`https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`, { signal: ctl.signal })).json();
      clearTimeout(t);
      types = (j.entities?.[qid]?.claims?.P31 || []).map((c) => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
      try { localStorage.setItem(key, JSON.stringify(types)); } catch {}
    } catch { return null; }
  }
  for (const q of types) if (WIKIDATA_KIND[q]) return { kind: WIKIDATA_KIND[q], opts: {}, how: 'Wikidata' };
  return null;
}

// ===== Modelado automático de cualquier elemento con nombre (rutas que suba cualquier usuario) =====
// Sustituye al catálogo hecho a mano: para cada elemento con nombre cerca del recorrido, la app busca sola,
// en este orden, datos abiertos y gratuitos (sin claves) y los guarda en este navegador:
//   1. Las etiquetas del mapa (OSM): altura, material, color.
//   2. Su ficha de Wikidata: la que enlaza el mapa o, si no la enlaza, la que está a menos de 150 m con el
//      mismo nombre. De ella: qué es (tipo y descripción), altura, material y color.
//   3. Su foto en Wikimedia Commons (licencia libre): de la foto solo se saca el color dominante de la
//      pieza (no se copia la imagen ni se dibuja con ella).
// Con eso se ajusta la plantilla de su tipo (estatua, busto, ermita, cruz, torre, fuente…): forma, alto y color.
const MATERIAL = { // Wikidata P186 / OSM material → color
  Q34095: '#6f5d43', bronze: '#6f5d43', Q40861: '#e9e6df', marble: '#e9e6df', Q22731: '#cfc6b4', stone: '#cfc6b4',
  Q41177: '#a8a39b', granite: '#a8a39b', Q23757: '#ddd3bd', limestone: '#ddd3bd', Q677: '#4a4a4a', iron: '#4a4a4a',
  Q11427: '#9aa3ab', steel: '#9aa3ab', Q172587: '#c9ccd0', stainless_steel: '#c9ccd0', Q287: '#8a6a45', wood: '#8a6a45',
  Q22657: '#bdbab3', concrete: '#bdbab3', Q40858: '#b5633f', brick: '#b5633f', Q1490: '#d2b48c', sandstone: '#d2b48c',
  Q753: '#b87333', copper: '#b87333', Q11426: '#d4d6d8', aluminium: '#d4d6d8', Q82580: '#efe9dc', plaster: '#efe9dc',
};
const COLOR = { Q23444: '#f2f2f2', Q23445: '#222222', Q3133: '#c0392b', Q1088: '#2f6fd8', Q3142: '#3a9a4a', Q943: '#e6c229', Q39338: '#e67e22', Q42519: '#8a8f94', Q47071: '#7a5233', Q208045: '#c9a227' };
const FIGURE = new Set(['statue', 'bust', 'lady', 'animal', 'sculpture']);
const cacheGet = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const cacheSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
async function getJson(url, ms = 7000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { signal: ctl.signal }); return r.ok ? await r.json() : null; } catch { return null; } finally { clearTimeout(t); }
}
const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

// Ficha de Wikidata cercana con el mismo nombre (si el mapa no la enlaza)
async function nearbyQid(name, lat, lon) {
  const q = `SELECT ?it ?l WHERE { SERVICE wikibase:around { ?it wdt:P625 ?c. bd:serviceParam wikibase:center "Point(${lon.toFixed(6)} ${lat.toFixed(6)})"^^geo:wktLiteral . bd:serviceParam wikibase:radius "0.15" . } ?it rdfs:label ?l. FILTER(LANG(?l) IN ("es","en","fr","it","de","pt","ca")) } LIMIT 60`;
  const j = await getJson('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), 9000);
  const want = norm(name);
  if (!j) return undefined; // sin respuesta (red): no se da por buscado
  if (!want) return null;
  let best = null;
  for (const b of j.results?.bindings || []) {
    const l = norm(b.l?.value), id = b.it?.value?.split('/').pop();
    if (!l || !id) continue;
    const score = l === want ? 3 : (l.includes(want) || want.includes(l)) && Math.min(l.length, want.length) >= 6 ? 2 : 0;
    if (score && (!best || score > best.score)) best = { id, score };
  }
  return best?.id || null;
}

// Color dominante de la pieza en su foto de Commons (centro de la imagen, sin cielo ni vegetación)
async function photoColor(file) {
  const j = await getJson(`https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent('File:' + file)}&prop=imageinfo&iiprop=url&iiurlwidth=80&format=json&origin=*`);
  const page = j && Object.values(j.query?.pages || {})[0];
  const url = page?.imageinfo?.[0]?.thumburl;
  if (!url) return null;
  const img = new Image(); img.crossOrigin = 'anonymous';
  const ok = await new Promise((res) => { img.onload = () => res(true); img.onerror = () => res(false); img.src = url; setTimeout(() => res(false), 7000); });
  if (!ok) return null;
  const cv = document.createElement('canvas'); cv.width = 40; cv.height = 40;
  const g = cv.getContext('2d'); g.drawImage(img, 0, 0, 40, 40);
  let d; try { d = g.getImageData(10, 8, 20, 26).data; } catch { return null; }
  const px = [];
  for (let k = 0; k < d.length; k += 4) {
    const r = d[k], gg = d[k + 1], b = d[k + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    const sky = b > r + 15 && b > gg && mx > 120, leaf = gg > r + 12 && gg > b + 12;
    if (!sky && !leaf && mx > 25) px.push([r, gg, b, (r + gg + b) / 3]);
  }
  if (px.length < 40) return null;
  px.sort((a, b) => a[3] - b[3]);
  const mid = px.slice(Math.floor(px.length * 0.3), Math.ceil(px.length * 0.7));
  const avg = [0, 1, 2].map((c) => Math.round(mid.reduce((s, p) => s + p[c], 0) / mid.length));
  return '#' + avg.map((v) => v.toString(16).padStart(2, '0')).join('');
}

export async function autoLandmark(t, lat, lon) {
  const name = t.name || '';
  const key = 'rodillo3d.lm2.' + (t.wikidata || norm(name)) + '.' + lat.toFixed(3) + ',' + lon.toFixed(3);
  const hit = cacheGet(key);
  if (hit) return hit;
  const out = { kind: null, opts: {}, src: [] };
  // 1. etiquetas del mapa
  const h = parseFloat(t.height);
  if (h > 0.3 && h < 120) out.opts.h = h;
  const mat = (t.material || '').split(/[;,]/)[0].trim();
  if (MATERIAL[mat]) out.opts.color = MATERIAL[mat];
  if (/^#[0-9a-f]{6}$/i.test(t.colour || '')) out.opts.color = t.colour;
  if (out.opts.h || out.opts.color) out.src.push('mapa');
  // 2. Wikidata
  let qid = /^Q\d+$/.test(t.wikidata || '') ? t.wikidata : null;
  let lookedUp = false;
  if (!qid && name && navigator.onLine !== false) { qid = await nearbyQid(name, lat, lon); lookedUp = qid !== undefined; }
  let image = (t.wikimedia_commons || '').replace(/^File:/, '') || null;
  if (qid) {
    const j = await getJson(`https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`);
    const e = j?.entities?.[qid];
    if (e) {
      const cl = e.claims || {}, ids = (p) => (cl[p] || []).map((c) => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
      // si es varias cosas a la vez, gana la más concreta (una estatua que también es mirador es una estatua)
      const PRI = ['statue', 'bust', 'animal', 'sculpture', 'chapel', 'cross', 'fountain', 'windmill', 'monument', 'monolith', 'tower'];
      const ks = ids('P31').map((q) => WIKIDATA_KIND[q]).filter(Boolean).sort((a, b) => PRI.indexOf(a) - PRI.indexOf(b));
      out.kind = ks[0] || null;
      if (!out.kind) {
        const desc = ['es', 'en', 'fr', 'it', 'de', 'pt'].map((l) => e.descriptions?.[l]?.value || '').join(' ');
        out.kind = fromName(desc)?.kind || null;
      }
      const hv = cl.P2048?.[0]?.mainsnak?.datavalue?.value;
      if (hv && !out.opts.h) { const unit = (hv.unit || '').split('/').pop(); const v = parseFloat(hv.amount) * (unit === 'Q174728' ? 0.01 : unit === 'Q11573' || unit === '1' ? 1 : NaN); if (v > 0.3 && v < 120) out.opts.h = v; }
      const m = ids('P186').find((q) => MATERIAL[q]);
      if (m && !out.opts.color) out.opts.color = MATERIAL[m];
      const c = ids('P462').find((q) => COLOR[q]);
      if (c && !out.opts.color) out.opts.color = COLOR[c];
      image = image || cl.P18?.[0]?.mainsnak?.datavalue?.value || null;
      out.src.push('Wikidata');
    }
  }
  // 3. foto de Commons → color (si ni el mapa ni Wikidata lo dicen)
  if (image && !out.opts.color) {
    const col = await photoColor(image);
    if (col) { out.opts.color = col; out.opts.colorFromPhoto = true; out.src.push('foto de Wikimedia Commons'); }
  }
  if (out.src.length || out.kind || lookedUp) cacheSet(key, out); // un fallo de red no se guarda
  return out;
}

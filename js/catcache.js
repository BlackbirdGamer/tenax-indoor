// Edificios del Catastro: lectura de las respuestas del servicio WFS INSPIRE y copia en este aparato (IndexedDB),
// para que una ruta ya rodada no vuelva a pedir nada al Catastro. Formato de un trozo (el mismo que
// tools/catastro_wfs.py guarda en samples/<ruta>.catastro.json):
//   [partes, edificios]; parte = [edificio, plantas sobre rasante, [anillo exterior, huecos...]],
//   anillo = [lat, lon, lat, lon...]; edificios = { edificio: [año, uso] }
const DB = 'tenax-catastro', ST = 'trozos', MAX_AGE = 180 * 864e5; // el Catastro cambia poco: medio año
let dbp = null;
const db = () => (dbp ||= new Promise((res) => {
  try {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST);
    r.onsuccess = () => res(r.result);
    r.onerror = () => res(null);
  } catch (e) { res(null); }
}));

export async function catGet(key) {
  const d = await db();
  if (!d) return null;
  return new Promise((res) => {
    try {
      const q = d.transaction(ST).objectStore(ST).get(key);
      q.onsuccess = () => { const v = q.result; res(v && Date.now() - v.t < MAX_AGE ? v.d : null); };
      q.onerror = () => res(null);
    } catch (e) { res(null); }
  });
}

export async function catPut(key, data) {
  const d = await db();
  if (!d) return;
  try { d.transaction(ST, 'readwrite').objectStore(ST).put({ t: Date.now(), d: data }, key); } catch (e) { /* sin sitio: se pedirá otra vez */ }
}

const id = (s) => s.replace(/^ES\.SDGC\.BU\./, '');

// partes de edificio de una respuesta (en grados, lat lon); cada una en el trozo de su primer vértice
export function catParts(txt, [la0, lo0, la1, lo1]) {
  const out = [];
  for (const chunk of txt.split('<bu-ext2d:BuildingPart ').slice(1)) {
    const bid = id(((/^gml:id="([^"]+)"/.exec(chunk) || [])[1] || '').replace(/_part\d+$/, ''));
    const fl = Number((/numberOfFloorsAboveGround>\s*(\d+)\s*</.exec(chunk) || [])[1] || 0);
    if (fl < 1) continue; // patios, piscinas y sótanos: sin volumen sobre el suelo
    for (const patch of chunk.split(/<gml:(?:PolygonPatch|Polygon)[ >]/).slice(1)) {
      const rings = [];
      for (const m of patch.matchAll(/<gml:(exterior|interior)>[\s\S]*?<gml:posList[^>]*>([^<]+)<\/gml:posList>/g)) {
        const v = m[2].trim().split(/\s+/).map(Number);
        if (v.length >= 4 && v[0] === v[v.length - 2] && v[1] === v[v.length - 1]) v.length -= 2; // sin repetir el primer punto
        if (v.length < 6) continue;
        if (m[1] === 'exterior') rings.unshift(v); else rings.push(v);
      }
      if (rings.length && rings[0][0] >= la0 && rings[0][0] < la1 && rings[0][1] >= lo0 && rings[0][1] < lo1) out.push([bid, fl, rings]);
    }
  }
  return out;
}

// edificio entero: año de construcción y uso (vivienda, nave agrícola o industrial, oficinas, comercio…)
export function catBuildings(txt) {
  const out = {};
  for (const chunk of txt.split('<bu-ext2d:Building ').slice(1)) {
    const m = /^gml:id="([^"]+)"/.exec(chunk);
    if (!m) continue;
    out[id(m[1])] = [Number((/<bu-core2d:beginning>(\d{4})/.exec(chunk) || [])[1] || 0), ((/currentUse>([^<]+)</.exec(chunk) || [])[1] || '').trim()];
  }
  return out;
}

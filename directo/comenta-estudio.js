// TENAX Live · COMENTARISTA · estudio automático del recorrido (pedido del CEO, 18-dic-2026)
// «Cuando alguien sube un track, los comentaristas estudian la carrera»: vale para cualquier usuario y cualquier
// recorrido, sin que nadie lo prepare a mano. Se leen las mismas teselas del mapa abierto (OpenStreetMap servido por
// OpenFreeMap) que ya usa el cartel de calles, y se apunta SOLO lo que el mapa trae con nombre y tipo junto al
// trazado: cimas, collados, miradores, edificios históricos, templos, monumentos y los ríos que se cruzan.
// Nada de historia ni de suposiciones: nombre, tipo, altitud si el mapa la da, y a qué distancia queda.
// Se pide por tesela (≈ 2 km de lado), así que no se envía el recorrido exacto a ningún servicio.
// Sin DOM: se prueba con Node (tools/comenta-estudio-test.mjs).
import { decodeMvt } from '../js/mvt.js?v=214';
import { passes } from './comenta.js?v=9';

const OFM = 'https://tiles.openfreemap.org/planet';
const Z = 14, N = 2 ** Z, MAX_TILES = 420;
const lon2x = (lon) => ((lon + 180) / 360) * N;
const lat2y = (lat) => ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * N;
const x2lon = (x) => (x / N) * 360 - 180;
const y2lat = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / N))) * 180) / Math.PI;

// Distancia máxima al recorrido (m) para nombrar cada tipo: lo que queda más lejos no se menciona.
export const ALCANCE = { cima: 300, collado: 100, hist: 250, mirador: 60, santuario: 150, templo: 50, monu: 40 };
const MARGEN = 300; // se leen también las teselas vecinas a menos de esta distancia

const nameOf = (p) => {
  const s = String(p['name:es'] || p.name || '').replace(/\s+/g, ' ').trim();
  return s.length >= 3 && s.length <= 60 && /\p{L}{3}/u.test(s) && !/[<>{}#@"“”«»*_|\\/=()\[\]]|https?:|www\./i.test(s) && !/[^\u0000-\u024F\u1E00-\u1EFF\u2010-\u201F]/.test(s) ? s : '';
};
// Qué es cada cosa, solo con la etiqueta del mapa. Lo que no está en esta lista (tiendas, bares, colegios…) no existe.
function kindOf(layer, p, name) {
  if (layer === 'mountain_peak') return p.class === 'peak' || p.class === 'volcano' ? 'cima' : p.class === 'saddle' ? 'collado' : null;
  if (layer !== 'poi') return null;
  if (p.class === 'castle') return 'hist';
  if (p.subclass === 'viewpoint') return 'mirador';
  if (p.class === 'monument') return 'monu';
  if (p.class === 'place_of_worship') return /^(ermita|santuari|monast|monest|catedral|bas[ií]lica|abad[ií]a|colegiata|cartuja)/i.test(name) ? 'santuario' : 'templo';
  return null;
}
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// pts: [[lat, lon, ele, d], …] (el recorrido reducido del directo). opciones:
//   onUpdate(lugares, { done, tiles, total, failed }) tras cada tesela; pos() = metro por donde va (para leer antes lo que viene);
//   fetchImpl (pruebas). Devuelve { stop(), done: Promise }.
// lugares: [{ name, kind: cima|collado|hist|mirador|santuario|templo|monu|rio, d (metro del recorrido), off (m al trazado), ele }]
export function estudiar(pts, { onUpdate = () => {}, pos = () => 0, fetchImpl = (...a) => fetch(...a) } = {}) {
  let stopped = false;
  const ctl = { stop() { stopped = true; }, done: null };
  if (!pts || pts.length < 2) { ctl.done = Promise.resolve([]); return ctl; }

  // teselas del recorrido y sus vecinas cercanas; cada tramo se apunta en las teselas que pisa
  const tiles = new Map(); // "x/y" -> { first: metro del primer punto, segs: [i] }
  const X = pts.map((p) => lon2x(p[1])), Y = pts.map((p) => lat2y(p[0]));
  const mt = MARGEN / (40075016 * Math.cos((pts[0][0] * Math.PI) / 180) / N); // margen en teselas
  const tile = (k, d) => tiles.get(k) || tiles.set(k, { first: d, segs: [] }).get(k);
  for (let i = 0; i < pts.length; i++) {
    for (const dx of [-mt, 0, mt]) for (const dy of [-mt, 0, mt]) tile(Math.floor(X[i] + dx) + '/' + Math.floor(Y[i] + dy), pts[i][3]);
    if (i < pts.length - 1 && pts[i + 1][3] - pts[i][3] <= 600) { // un salto mayor es una zona oculta: ahí no hay trazado
      const a = Math.floor(X[i]) + '/' + Math.floor(Y[i]), b = Math.floor(X[i + 1]) + '/' + Math.floor(Y[i + 1]);
      tile(a, pts[i][3]).segs.push(i); if (b !== a) tile(b, pts[i][3]).segs.push(i);
    }
  }
  const pending = new Map([...tiles].sort((a, b) => a[1].first - b[1].first).slice(0, MAX_TILES));
  const total = pending.size; let loaded = 0, failed = 0;

  const puntos = new Map(); // nombre normalizado -> lugar (el más cercano al trazado)
  const cruces = [];        // { name, kind, d }

  function compile() {
    const out = [...puntos.values()];
    const by = new Map();
    for (const c of cruces) (by.get(norm(c.name)) || by.set(norm(c.name), []).get(norm(c.name))).push(c);
    for (const list of by.values()) {
      list.sort((a, b) => a.d - b.d);
      const uniq = list.filter((c, i) => !i || c.d - list[i - 1].d > 30); // el mismo cruce visto desde dos teselas
      // Un GPS que va pegado a un arroyo «lo cruza» varias veces: si en 400 m hay un número par de cruces, no ha cruzado.
      for (let i = 0; i < uniq.length;) {
        let j = i; while (j + 1 < uniq.length && uniq[j + 1].d - uniq[j].d < 400) j++;
        if ((j - i) % 2 === 0) { out.push({ ...uniq[i], off: 0, ele: null }); break; } // solo el primer cruce de cada río
        i = j + 1;
      }
    }
    return out.sort((a, b) => a.d - b.d);
  }

  async function load(key, info) {
    const [tx, ty] = key.split('/').map(Number);
    let buf = null;
    for (let k = 0; k < 3 && !buf && !stopped; k++) {
      try { const r = await fetchImpl(url.replace('{z}', Z).replace('{x}', tx).replace('{y}', ty)); if (r.ok) buf = await r.arrayBuffer(); else if (r.status === 404 || r.status === 204) return true; } catch { /* se reintenta */ }
      if (!buf) await new Promise((res) => setTimeout(res, 600 * (k + 1)));
    }
    if (!buf || stopped) return false;
    let m; try { m = decodeMvt(buf); } catch { return false; }
    for (const layer of ['mountain_peak', 'poi']) {
      for (const f of m[layer] || []) {
        if (f.type !== 1 || !f.geom?.[0]) continue;
        const name = nameOf(f.props), kind = name && kindOf(layer, f.props, name);
        if (!kind) continue;
        const ext = f.extent || 4096, lat = y2lat(ty + f.geom[0][1] / ext), lon = x2lon(tx + f.geom[0][0] / ext);
        const ps = passes(pts, lat, lon, ALCANCE[kind]);
        if (!ps.length) continue;
        const k = norm(name), old = puntos.get(k), ele = Number(f.props.ele);
        if (!old || ps[0].off < old.off) puntos.set(k, { name, kind, d: Math.round(ps[0].d), off: Math.round(ps[0].off), ele: ele > 0 && ele < 9000 ? Math.round(ele) : null });
      }
    }
    for (const f of m.waterway || []) {
      if (f.type !== 2 || !info.segs.length) continue;
      const name = nameOf(f.props); if (!name) continue;
      // Solo ríos: los que el mapa clasifica como río o los que se llaman río. Arroyos, ramblas y acequias no se nombran
      // (son muchísimos, a menudo van secos, y un GPS pegado a ellos los «cruza» sin cruzarlos).
      const cls = f.props.class; if (cls !== 'river' && !(cls === 'stream' && /^(r[ií]o|riu|rivi[eè]re|river|fiume|ribeira)\s/i.test(name))) continue;
      const ext = f.extent || 4096;
      for (const g of f.geom) {
        for (let q = 0; q + 3 < g.length; q += 2) {
          const cx = tx + g[q] / ext, cy = ty + g[q + 1] / ext, ex = tx + g[q + 2] / ext, ey = ty + g[q + 3] / ext;
          const rx = ex - cx, ry = ey - cy;
          for (const i of info.segs) {
            const ax = X[i], ay = Y[i], sx = X[i + 1] - ax, sy = Y[i + 1] - ay;
            const den = sx * ry - sy * rx; if (!den) continue;
            const u = ((cx - ax) * ry - (cy - ay) * rx) / den, w = ((cx - ax) * sy - (cy - ay) * sx) / den;
            if (u < 0 || u > 1 || w < 0 || w > 1) continue;
            if (Math.abs(den) / (Math.hypot(sx, sy) * Math.hypot(rx, ry)) < 0.4) continue; // casi en paralelo: no es un cruce claro
            cruces.push({ name, kind: 'rio', d: Math.round(pts[i][3] + (pts[i + 1][3] - pts[i][3]) * u) });
          }
        }
      }
    }
    return true;
  }

  let url = null;
  ctl.done = (async () => {
    for (let k = 0; k < 3 && !url && !stopped; k++) {
      try { url = (await (await fetchImpl(OFM)).json()).tiles[0]; } catch { await new Promise((res) => setTimeout(res, 1500 * (k + 1))); }
    }
    if (!url) { onUpdate([], { done: true, tiles: 0, total, failed: total }); return []; }
    const worker = async () => {
      while (!stopped && pending.size) {
        const at = pos() || 0; let best = null, bi = Infinity;
        for (const [k, info] of pending) { const s = info.first >= at - 1500 ? info.first - at : 1e9 + info.first; if (s < bi) { bi = s; best = k; } }
        const info = pending.get(best); pending.delete(best);
        if (await load(best, info)) loaded++; else failed++;
        if (!stopped) onUpdate(compile(), { done: false, tiles: loaded, total, failed });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    const out = compile();
    if (!stopped) onUpdate(out, { done: true, tiles: loaded, total, failed });
    return out;
  })();
  return ctl;
}

// Usos del suelo reales de España: recintos del SIGPAC (© Fondo Español de Garantía Agraria, FEGA; datos abiertos).
// Cada recinto es un trozo de parcela con un único uso declarado (olivar, viñedo, frutales, tierra arable, pastos,
// forestal…) y sus lindes reales. Con eso el campo deja de ser un mosaico inventado de parcelas de 70 m: cada parcela
// tiene su forma, y los olivos, viñas y frutales salen en filas solo donde el SIGPAC dice que los hay.
// Teselas vectoriales públicas (MVT, EPSG:3857) en sigpac-hubcloud.es, a nivel 15 (cuatro por cada tesela de 2 km).
import { decodeMvt } from './mvt.js?v=218';

const URL = 'https://sigpac-hubcloud.es/mvt/recinto@3857@pbf/15/{x}/{y}.pbf';

// Usos que se dibujan (el resto, como zona urbana, viales, edificaciones o agua, ya los pone el mapa)
export const USES = {
  TA: 'arable', TH: 'arable', TI: 'arable', // tierra arable, huerta, invernaderos
  PS: 'pasto', PR: 'pasto', PA: 'dehesa', // pastizal, pasto arbustivo, pasto con arbolado
  MT: 'matorral', FO: 'forestal', IM: 'improductivo',
  OV: 'olivar', OF: 'olivar', OC: 'olivar', // olivar y asociaciones con frutales o cítricos
  VI: 'vina', VF: 'vina', VO: 'vina', // viñedo y asociaciones
  FY: 'frutal', FS: 'frutal', FL: 'frutal', FV: 'frutal', FF: 'frutal', CI: 'frutal', CF: 'frutal', CV: 'frutal',
};

export function sigpacCovers(lat, lon) {
  return (lat > 35.2 && lat < 43.9 && lon > -9.4 && lon < 4.4) || (lat > 27.5 && lat < 29.5 && lon > -18.3 && lon < -13.3);
}

// Recintos de la tesela (tx, ty) de nivel 14. Coordenadas en teselas de nivel 14 (como el resto del mapa).
// Devuelve [{ use, pid, ang, rings: [[fx, fy, …], …] }] o null si el servicio no responde.
export async function sigpacTile(tx, ty) {
  const out = [];
  let ok = 0;
  await Promise.all([[0, 0], [1, 0], [0, 1], [1, 1]].map(async ([a, b]) => {
    const X = tx * 2 + a, Y = ty * 2 + b;
    for (let t = 1; t <= 2; t++) {
      const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 15000);
      try {
        const res = await fetch(URL.replace('{x}', X).replace('{y}', Y), { signal: ac.signal });
        if (res.status === 204 || res.status === 404) { ok++; return; }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const m = decodeMvt(await res.arrayBuffer());
        for (const f of m.recinto || []) {
          const use = USES[f.props.uso_sigpac];
          if (f.type !== 3 || !use) continue;
          const p = f.props, ext = f.extent;
          const pid = `${p.provincia}-${p.municipio}-${p.agregado}-${p.zona}-${p.poligono}-${p.parcela}-${p.recinto}`;
          for (const poly of f.geom) {
            // orientación de las filas: el lado más largo del recinto que no sea el corte de la tesela
            let best = 0, ang = 0;
            const o = poly[0], inb = (v) => v > 1 && v < ext - 1;
            for (let k = 0; k + 3 < o.length; k += 2) {
              const ax = o[k], ay = o[k + 1], bx = o[k + 2], by = o[k + 3];
              if (!(inb(ax) && inb(ay)) && !(inb(bx) && inb(by))) continue;
              const l = Math.hypot(bx - ax, by - ay);
              if (l > best) { best = l; ang = Math.atan2(by - ay, bx - ax); }
            }
            const rings = poly.map((r) => {
              const g = new Float64Array(r.length);
              for (let k = 0; k < r.length; k += 2) { g[k] = (X + r[k] / ext) / 2; g[k + 1] = (Y + r[k + 1] / ext) / 2; }
              return g;
            });
            out.push({ use, code: p.uso_sigpac, pid, ang, rings });
          }
        }
        ok++;
        return;
      } catch (e) {
        if (t === 2) console.warn('SIGPAC no disponible', X, Y, e?.message || e);
      } finally { clearTimeout(tm); }
    }
  }));
  return ok ? out : null;
}

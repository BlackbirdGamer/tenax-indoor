// SITIOS EMBLEMÁTICOS PARA EL VISOR (pedido del CEO, 18-dic-2026)
//
// La lista «Ir a un sitio» del visor lleva directamente a las zonas más famosas de cada carrera. Igual que
// los puntos de emblems.js (Terreno 3D), cada sitio se apunta con su posición REAL, no con un kilómetro: así
// sale en cualquier ruta que pase por allí, también en la que importe otro usuario o en otra edición de la
// carrera con el trazado cambiado.
//
// Antes de preparar una carrera se investigan sus sitios más reconocibles (web de la carrera, crónicas,
// prensa local) y se apuntan aquí. Nada inventado: si no se sabe dónde está un sitio, no se pone.
//
//   r     metros a los que tiene que pasar la ruta para que cuente (por defecto 150)
//   look  [lat, lon] de lo que hay que ver desde allí: al saltar, el visor deja la vista mirando hacia ese punto
//   up    grados que hay que levantar la vista para verlo (si está en alto)
//   pass  si la ruta pasa varias veces: 0 = la primera, -1 = la última; sin poner = la que pasa más cerca
//
// Las rutas sin sitios investigados no se quedan vacías: routePlaces() añade siempre la salida, la meta, el
// punto más alto, los modelos de emblems.js que haya en la ruta y las subidas más grandes.

import { EMBLEMS } from './emblems.js?v=215';

export const HITOS = [
  // --- 101 km de La Legión (Ronda). Fuentes: recorrido oficial publicado en prensa (Málaga Hoy, 2022-2026),
  //     guía «masalladelameta.es» y crónicas de participantes. Posiciones: OpenStreetMap y nuestro GPX 2025.
  { name: 'Plaza de Toros de Ronda', lat: 36.742722, lon: -5.167118, r: 150, pass: 0 },
  { name: 'Arriate', lat: 36.800278, lon: -5.140222, r: 250 },
  { name: 'Alcalá del Valle', lat: 36.902509, lon: -5.170892, r: 300 },
  { name: 'Setenil de las Bodegas (casas bajo la roca)', lat: 36.862877, lon: -5.180408, r: 250 },
  { name: 'Cuartel de La Legión (Montejaque)', lat: 36.761463, lon: -5.188497, r: 250 },
  { name: 'Cuesta de la Ermita (inicio)', lat: 36.7465, lon: -5.22489, r: 120 },
  { name: 'Ermita de la Escarihuela', lat: 36.739473, lon: -5.241227, r: 150 },
  { name: 'Montejaque', lat: 36.734729, lon: -5.250564, r: 250 },
  { name: 'Benaoján', lat: 36.718495, lon: -5.250786, r: 350 },
  { name: 'Cuesta del Cachondeo (inicio)', lat: 36.74195, lon: -5.1711, r: 100, pass: -1 },
  // Dato de Terreno 3D: km 100,30 del GPX 2025, 411 m al oeste del puente. Aquí se hacen la foto con el
  // Puente Nuevo a la espalda (allí van el fotógrafo y el grupo posando).
  { id: 'fotografo-cachondeo', name: 'Cuesta del Cachondeo: la foto con el Puente Nuevo', lat: 36.740724, lon: -5.170457, r: 60, pass: -1,
    look: [36.74085, -5.16585], up: 11 },

  // --- Novelda (Alicante). Posición: OpenStreetMap (way «Castell de la Mola», 38.40843, -0.79284); el santuario está
  //     pegado al castillo. Apuntado por Comentarista (18-dic-2026) para la salida Novelda-Sagraja del CEO.
  { name: 'Castillo de la Mola y santuario de Santa María Magdalena (Novelda)', lat: 38.40862, lon: -0.793, r: 220 },

  // --- Alpe d'Huez (D211 desde Le Bourg-d'Oisans). Fuentes: oficina de turismo (alpedhuez.com, bike-oisans.com).
  //     Posiciones sacadas de nuestro GPX con la cota oficial de cada sitio (curva 21 a 806 m, La Garde a
  //     unos 980 m, curva 7 a 1.390 m, curva 1 a 1.713 m).
  { name: 'Curva 21 (la primera)', lat: 45.071866, lon: 6.039096, r: 60 },
  { name: 'La Garde', lat: 45.067183, lon: 6.043778, r: 80 },
  { name: 'Curva 7, la de los holandeses (Saint-Ferréol)', lat: 45.07785, lon: 6.047807, r: 60 },
  { name: 'Huez (el pueblo)', lat: 45.080541, lon: 6.054838, r: 80 },
  { name: 'Curva 1 (la última)', lat: 45.085939, lon: 6.06386, r: 60 },
];

// Pasos de la ruta a menos de r metros del punto: [{ d (m desde la salida), off (m a los que pasa) }]
function passes(route, lat, lon, r) {
  const kx = 111320 * Math.cos((lat * Math.PI) / 180), ky = 111320, r2 = r * r;
  const out = [];
  let best = -1, bestD = Infinity;
  for (let i = 0; i < route.n; i++) {
    const dx = (route.lon[i] - lon) * kx, dy = (route.lat[i] - lat) * ky, d2 = dx * dx + dy * dy;
    if (d2 < r2) { if (d2 < bestD) { bestD = d2; best = i; } }
    else if (best >= 0) { out.push({ d: best * route.step, off: Math.sqrt(bestD) }); best = -1; bestD = Infinity; }
  }
  if (best >= 0) out.push({ d: best * route.step, off: Math.sqrt(bestD) });
  return out;
}

const km = (m) => (m / 1000).toFixed(1).replace('.', ',');

// Sitios de una ruta para la lista del visor, en el orden en que se pasan.
// Devuelve { places: [{ name, d }], climbs: [{ name, d }] } (d en metros desde la salida).
export function routePlaces(route) {
  const places = [];
  const add = (name, d, id, h) => {
    // Dos apuntes del mismo sitio (uno aquí y otro en emblems.js) no se repiten
    if (places.some((p) => (id && p.id === id) || (Math.abs(p.d - d) < 60 && !p.fixed))) return;
    places.push({ name, d, id, look: h?.look, up: h?.up });
  };
  const pick = (ps, pass) => (pass === -1 ? ps[ps.length - 1] : pass === 0 ? ps[0] : ps.reduce((a, b) => (b.off < a.off ? b : a)));
  const earth = !route.planet; // en Marte y la Luna no hay sitios de la Tierra
  for (const h of earth ? HITOS : []) {
    const ps = passes(route, h.lat, h.lon, h.r || 150);
    if (ps.length) add(h.name, pick(ps, h.pass).d, h.id, h);
  }
  for (const e of earth ? EMBLEMS : []) {
    if (!e.name) continue; // los que no tienen nombre (p. ej. el sitio de un fotógrafo) se apuntan arriba
    const ps = passes(route, e.lat, e.lon, e.r || 150);
    if (ps.length) add(e.name, ps[0].d, e.id);
  }
  // Punto más alto (si no es la salida ni la meta)
  let top = 0;
  for (let i = 1; i < route.n; i++) if (route.ele[i] > route.ele[top]) top = i;
  const topD = top * route.step;
  if (topD > 300 && topD < route.total - 300) add(`Punto más alto (${Math.round(route.ele[top])} m)`, topD);
  places.sort((a, b) => a.d - b.d);
  places.unshift({ name: 'Salida', d: 0, fixed: true });
  places.push({ name: 'Meta', d: route.total, fixed: true });

  // Las subidas más grandes (hasta 8), en el orden del recorrido
  const climbs = [...(route.climbs || [])].sort((a, b) => b.gain - a.gain).slice(0, 8).sort((a, b) => a.start - b.start)
    .map((c) => ({ name: `Subida de ${km(c.length)} km al ${c.avg.toFixed(1).replace('.', ',')} %`, d: c.start }));
  return { places, climbs };
}

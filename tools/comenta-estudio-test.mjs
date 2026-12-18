// Prueba del estudio automático del recorrido con el mapa real (necesita red: tiles.openfreemap.org).
//   node tools/comenta-estudio-test.mjs            La Legión entera + un tramo por Novelda
// Enseña todo lo que se apuntaría y lo que acabarían diciendo los comentaristas.
import { readFileSync } from 'node:fs';
import { estudiar } from '../directo/comenta-estudio.js';
import { Comentarista } from '../directo/comenta.js?v=8';
import { PROHIBIDAS } from '../directo/comenta-frases.js?v=8';
import { HITOS } from '../js/hitos.js';
import { EMBLEMS } from '../js/emblems.js';

function reduce(raw) {
  let d = 0; const pts = [];
  raw.forEach((p, i) => { if (i) { const a = raw[i - 1], kx = 111320 * Math.cos((p[0] * Math.PI) / 180); d += Math.hypot((p[1] - a[1]) * kx, (p[0] - a[0]) * 111320); } pts.push([p[0], p[1], p[2], d]); });
  const every = Math.max(25, d / 2000), out = []; let last = -1e9;
  for (const p of pts) if (p[3] - last >= every) { out.push([p[0], p[1], Math.round(p[2] || 0), Math.round(p[3])]); last = p[3]; }
  return { pts: out, total: Math.round(d) };
}
function gpx(file) {
  const tx = readFileSync(new URL('../samples/' + file, import.meta.url), 'utf8'), raw = [];
  for (const m of tx.matchAll(/<trkpt[^>]*?lat="([-\d.]+)"[^>]*?lon="([-\d.]+)"[^>]*>(?:[\s\S]*?<ele>([-\d.]+)<\/ele>)?/g)) raw.push([+m[1], +m[2], +m[3] || 0]);
  return reduce(raw);
}
// línea recta densificada entre puntos (no tenemos el track real de Novelda: vale para ver qué trae el mapa)
function line(way) {
  const raw = [];
  for (let i = 0; i < way.length - 1; i++) for (let k = 0; k < 60; k++) raw.push([way[i][0] + (way[i + 1][0] - way[i][0]) * k / 60, way[i][1] + (way[i + 1][1] - way[i][1]) * k / 60, 300]);
  raw.push([...way[way.length - 1], 300]);
  return reduce(raw);
}
let fails = 0;
async function caso(title, R, expect = []) {
  console.log('\n' + title + ` (${(R.total / 1000).toFixed(1)} km, ${R.pts.length} puntos)`);
  const t0 = Date.now(); let first = null, st = null;
  const list = await estudiar(R.pts, { onUpdate: (l, s) => { st = s; if (first == null && l.length) first = Date.now() - t0; } }).done;
  console.log(`  ${st.tiles}/${st.total} teselas (${st.failed} fallidas) en ${((Date.now() - t0) / 1000).toFixed(1)} s; primer lugar a los ${(first / 1000).toFixed(1)} s; ${list.length} lugares en el mapa`);
  const c = new Comentarista({ seed: title, hitos: [HITOS, EMBLEMS] });
  c.start({ mode: 'race', name: 'Prueba', routeName: title, total: R.total, pts: R.pts, race: { event: title, start: 0 } }, 0);
  c.setLugares(list, true, 0);
  const sum = c.queue.find((q) => q.key === 'estudio');
  console.log('  resumen: ' + (sum ? sum.text : '(no hay dos lugares por delante)'));
  console.log(`  se nombrarían ${c.lug.length}:`);
  c.prev = { d: 0, g: 0 };
  for (const l of c.lug) {
    c.prev.d = l.d; c.queue = []; c.lugarMapa(l, 0); const q = c.queue[0]; if (!q) { fails++; console.log('   ✗ sin frase: ' + l.kind + ' ' + l.name); continue; }
    console.log(`   km ${(l.d / 1000).toFixed(1).padStart(5)} ${l.kind.padEnd(9)} ${q.text}${q.tail ? '  |  ' + q.tail : ''}`);
    if (PROHIBIDAS.test(q.text + q.tail)) { fails++; console.log('     ✗ palabra prohibida'); }
    if (/\{|\bnull\b|undefined|NaN/.test(q.text + q.tail)) { fails++; console.log('     ✗ hueco sin rellenar'); }
  }
  const drop = list.filter((o) => !c.lug.some((l) => l.name === o.name));
  console.log(`  descartados (${drop.length}): ` + drop.map((o) => `${o.name} [${o.kind} km ${(o.d / 1000).toFixed(1)}]`).join(' · '));
  for (const e of expect) if (!list.some((o) => e.test(o.name))) { fails++; console.log('  ✗ falta ' + e); }
  if (st.failed) console.log('  · aviso: teselas sin leer: ' + st.failed);
}
await caso('La Legión', gpx('la-legion-ronda-2025.gpx'), [/Guadalev/i]);
await caso('Novelda (línea de prueba: centro, Vinalopó, La Mola)', line([[38.3848, -0.7676], [38.4000, -0.7700], [38.4084, -0.7928], [38.4130, -0.7990]]), [/Vinalop/i, /Mola/i]);
await caso('Alpe d\'Huez', gpx('alpe-dhuez.gpx'));
console.log(fails ? `\n${fails} FALLOS` : '\nTODO BIEN');
process.exit(fails ? 1 : 0);

// Prueba del comentarista del directo (node tools/comenta-test.mjs [-v]). Simula carreras enteras con datos
// como los reales y comprueba las normas: sin huecos sin rellenar, sin palabras que asusten, sin género,
// sin repetir seguido, cadencia de comentarios y paradas contadas con calma.
import { readFileSync } from 'node:fs';
import { Comentarista, analyze, speedFor, routeHitos } from '../directo/comenta.js';
import { FRASES, SITIOS, PROHIBIDAS, CON_GENERO, SIN_DATOS, ESTILO_NO, ESTILO_FICHA } from '../directo/comenta-frases.js';
import { HITOS } from '../js/hitos.js';
import { EMBLEMS } from '../js/emblems.js';

const V = process.argv.includes('-v');
let fails = 0;
const fail = (m) => { fails++; console.log('  ✗ ' + m); };
const ok = (m) => console.log('  ✓ ' + m);

// ---- 1. el banco ----
console.log('BANCO DE FRASES');
const TOK = new Set('calle n v g km rem tot hito town alt up left len gain gmed gmax top restc t avg dist nsub p hr cad bat min vam ev ruta desn lugar dato hh lista ele off'.split(' '));
let total = 0;
for (const [k, list] of Object.entries(FRASES)) {
  total += list.length;
  if (new Set(list).size !== list.length) fail(`frases repetidas en ${k}`);
  for (const f of list) {
    for (const m of f.matchAll(/\{(\w+)\}/g)) if (!TOK.has(m[1])) fail(`hueco desconocido {${m[1]}} en ${k}: ${f}`);
    if (PROHIBIDAS.test(f)) fail(`palabra prohibida en ${k}: ${f}`);
    if (CON_GENERO.test(f)) fail(`palabra con género en ${k}: ${f}`);
    if (SIN_DATOS.test(f)) fail(`supone algo que no sabemos en ${k}: ${f}`);
    if (/\b(a|de) \{hito\}/.test(f)) fail(`«a/de {hito}» en ${k}: ${f}`);
    // normas de estilo (directo/COMENTARISTAS-ESTILO.md)
    if (ESTILO_NO.test(f)) fail(`estilo: giro de anuncio o de máquina en ${k}: ${f}`);
    if (ESTILO_FICHA.test(f)) fail(`estilo: empieza como una ficha en ${k}: ${f}`);
    if ((f.match(/¡/g) || []).length > (/^meta|^quedan1$/.test(k) ? 3 : 1)) fail(`estilo: más de una exclamación en ${k}: ${f}`);
    if (f.replace(/^@b /, '').length > 150) fail(`estilo: frase demasiado larga en ${k}: ${f}`);
    if ((f.match(/\{(v|g|km|rem|tot|alt|up|left|len|gain|gmed|gmax|top|restc|t|avg|dist|p|hr|cad|bat|min|vam|desn|hh|ele|off)\}/g) || []).length > 3) fail(`estilo: más de tres cifras en ${k}: ${f}`);
    if (!f.startsWith('@b ') && /pedal|\bbici|\brueda\b|piñon|desarrollo|rodar\b/i.test(f)) fail(`frase de bici sin @b en ${k}: ${f}`);
  }
}
for (const s of Object.values(SITIOS)) for (const tx of [s.a, s.dato]) if (tx && (PROHIBIDAS.test(tx) || CON_GENERO.test(tx))) fail('sitio: ' + tx);
for (const h of [...HITOS, ...EMBLEMS]) if (h.name && !SITIOS[h.name]) console.log(`  · aviso: «${h.name}» no tiene forma hablada en SITIOS (saldrá con la frase genérica)`);
{ const ex = Object.values(FRASES).flat().filter((f) => f.includes('¡')).length; if (ex > total * 0.22) fail(`estilo: demasiadas exclamaciones (${ex} de ${total}; tope 22 %)`); else ok(`exclamaciones: ${ex} de ${total}`); }
ok(`${total} frases en ${Object.keys(FRASES).length} momentos`);

// ---- 2. recorridos ----
function gpx(file) {
  const tx = readFileSync(new URL('../samples/' + file, import.meta.url), 'utf8'), raw = [];
  for (const m of tx.matchAll(/<trkpt[^>]*?lat="([-\d.]+)"[^>]*?lon="([-\d.]+)"[^>]*>(?:[\s\S]*?<ele>([-\d.]+)<\/ele>)?/g)) raw.push([+m[1], +m[2], m[3] == null ? null : +m[3]]);
  let d = 0; const pts = [];
  raw.forEach((p, i) => { if (i) { const a = raw[i - 1], kx = 111320 * Math.cos((p[0] * Math.PI) / 180); d += Math.hypot((p[1] - a[1]) * kx, (p[0] - a[0]) * 111320); } pts.push([p[0], p[1], p[2], d]); });
  const every = Math.max(25, d / 2000), out = []; let last = -1e9;
  for (const p of pts) if (p[3] - last >= every) { out.push([p[0], p[1], p[2] == null ? null : Math.round(p[2]), Math.round(p[3])]); last = p[3]; }
  return { pts: out, total: Math.round(d) };
}
const LEG = gpx('la-legion-ronda-2025.gpx'), ALP = gpx('alpe-dhuez.gpx');
const at = (pts, d) => { let lo = 0, hi = pts.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m][3] <= d) lo = m; else hi = m; } const a = pts[lo], b = pts[hi], t = Math.max(0, Math.min(1, (d - a[3]) / (b[3] - a[3] || 1))); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };

// Simula un directo. o: { route, mode, name, every (s entre datos), power(t, d) W, foot (m/s en llano), stops: [{ d, dur, silent }],
//   joinD, endD, startIn (s hasta la salida oficial), off: [d0, d1], bat0, sensors, towns: [{ d, name }], gapNoCover: [d0, d1] }
function run(title, o) {
  const R = o.route, A = analyze(R.pts), every = o.every || 1;
  const c = new Comentarista({ seed: title, hitos: [HITOS, EMBLEMS] });
  const T0 = 1.8e9, now0 = T0 * 1000; let t = 0, d = o.joinD || 0, el = o.joinD ? o.joinD / 6 : 0;
  const race = o.mode === 'race' ? (o.tour ? { event: 'Novelda-Sagraja', bib: '', start: 0 } : { event: 'Marcha de prueba', bib: '01', start: o.startIn != null ? now0 + o.startIn * 1000 : 0 }) : null;
  c.start({ mode: o.mode, name: o.name ?? 'Sergio Chamorro', routeName: o.mode === 'out' ? 'Salida en exterior' : 'La Legión', total: o.mode === 'out' ? 0 : R.total, pts: o.mode === 'out' ? [] : R.pts, race, planet: o.planet || null }, T0);
  if (o.lugares) { c.setLugares(o.lugares.slice(0, 3), false, T0); c.setLugares(o.lugares, true, T0); } // el estudio llega por partes
  const log = []; const stops = (o.stops || []).map((s) => ({ ...s })); let stop = null, lastSend = -1e9, townI = 0, ended = false;
  const end = o.endD ?? R.total + 30;
  const push = (r) => { if (r) { log.push({ t, d, ...r }); if (V) console.log(`    [${String(Math.floor(t / 60)).padStart(3)}:${String(Math.floor(t % 60)).padStart(2, '0')} km ${(d / 1000).toFixed(1).padStart(5)}] ${r.key.padEnd(9)} ${r.text}`); } };
  for (; t < 40 * 3600 && !ended; t++) {
    const g = A.gradeAt(Math.min(d, R.total));
    const waiting = o.startIn != null && t < o.startIn;
    if (!stop && !waiting) { const s = stops.find((x) => !x.done && d >= x.d); if (s) { s.done = true; stop = { until: t + s.dur, silent: s.silent }; } }
    if (stop && t >= stop.until) stop = null;
    let v = 0;
    if (!stop && !waiting) { v = o.foot ? o.foot * Math.exp(-3.5 * Math.abs(g / 100 + 0.05)) / Math.exp(-0.175) : Math.min(o.vcap || 17, speedFor(o.power ? o.power(t, d) : 170, g)); d += v; el++; }
    else if (o.mode !== 'in') el++;
    const noCover = o.gapNoCover && d > o.gapNoCover[0] && d < o.gapNoCover[1];
    const silent = (stop && (stop.silent ?? o.mode !== 'in')) || noCover;
    if (d >= R.total && o.endD == null) { d = R.total; if (!stop) stop = { until: t + 200, silent: false, fin: true }; }
    if (d >= end || (stop?.fin && t >= stop.until - 1)) { c.end(T0 + t); ended = true; }
    else if (!silent && t - lastSend >= every) {
      lastSend = t;
      const [, , alt] = at(R.pts, Math.min(d, R.total));
      const P = o.power ? o.power(t, d) : 170;
      c.sample({ d: Math.min(d, o.mode === 'out' ? 1e9 : R.total), v, g: o.mode === 'in' ? g : 0, el, pause: o.mode === 'in' ? !!stop : false, alt: Math.round(alt), p: o.sensors ? (stop ? 0 : P) : 0, hr: o.sensors ? 130 + P / 9 : 0, cad: o.sensors ? 85 : 0, off: o.off && d > o.off[0] && d < o.off[1], bat: o.bat0 != null ? Math.max(1, o.bat0 - t / 600) : null }, T0 + t, now0 + t * 1000);
    } else if (silent && t - lastSend === Math.max(20, every * 1.5) && o.mode !== 'in') { // el puente: «en pausa» al dejar de recibir
      c.sample({ d: Math.min(d - (noCover ? (t - lastSend) * v : 0), R.total), v: 0, g: 0, el, pause: true }, T0 + t, now0 + t * 1000);
    }
    while (o.towns && townI < o.towns.length && d >= o.towns[townI].d) { const tw = o.towns[townI++]; c.place(tw.name, tw.street || '', T0 + t); }
    if (o.cheers?.includes(t)) c.cheer(T0 + t);
    push(c.poll(T0 + t, T0 + t, now0 + t * 1000));
  }
  for (let k = 0; k < 30; k++) push(c.poll(T0 + t + k, T0 + t + k, now0 + (t + k) * 1000));
  // comprobaciones
  console.log(`\n${title}: ${log.length} comentarios en ${(t / 3600).toFixed(2)} h`);
  const gaps = log.slice(1).map((x, i) => x.t - log[i].t), mov = gaps.filter((x) => x < 400);
  const med = [...mov].sort((a, b) => a - b)[Math.floor(mov.length / 2)] || 0;
  if (gaps.some((x) => x < 6)) fail('dos comentarios con menos de 6 s'); 
  for (const x of log) { if (/\{|\}|undefined|NaN|null/.test(x.text)) fail('hueco sin rellenar: ' + x.text); if (PROHIBIDAS.test(x.text)) fail('prohibida: ' + x.text); }
  const texts = log.map((x) => x.text), rep = texts.length - new Set(texts).size;
  for (let i = 1; i < texts.length; i++) if (texts[i] === texts[i - 1]) fail('repite seguido: ' + texts[i]);
  ok(`intervalo mediano ${med} s · máx. en marcha ${Math.max(0, ...mov)} s · ${rep} repetidos exactos de ${texts.length}`);
  const by = {}; for (const x of log) by[x.key] = (by[x.key] || 0) + 1;
  console.log('    ' + Object.entries(by).map(([k, n]) => `${k} ${n}`).join(' · '));
  return { log, by, c, A };
}
const has = (r, key, n = 1) => ((r.by[key] || 0) >= n ? ok(`${key} × ${r.by[key]}`) : fail(`falta ${key}`));
const none = (r, re, why) => (r.log.some((x) => re.test(x.text)) ? fail(why + ': ' + r.log.find((x) => re.test(x.text)).text) : ok('no ' + why));

console.log('\nRECORRIDOS'); 
for (const [n, R] of [['La Legión', LEG], ['Alpe d\'Huez', ALP]]) { const A = analyze(R.pts), H = routeHitos(R.pts, [HITOS, EMBLEMS]); console.log(`  ${n}: ${(R.total / 1000).toFixed(1)} km · +${Math.round(A.gainTot)} m · ${A.climbs.length} subidas · ${A.descents.length} bajadas · ${A.ramps.length} rampas · sitios: ${H.map((h) => (h.a || h.plain) + ' km ' + (h.d / 1000).toFixed(1)).join(', ')}`); }

const pw = (t, d) => 165 + 35 * Math.sin(t / 700) + (d > 30000 && d < 36000 ? 70 : 0) - (d > 60000 && d < 68000 ? 60 : 0);
const towns = [{ d: 9500, name: 'Arriate', street: 'Calle Ronda' }, { d: 9900, name: 'Arriate', street: 'Campo abierto' }, { d: 15000, name: 'Cerca de Arriate', street: 'Camino de Parchite' }, { d: 31000, name: 'Alcalá del Valle' }, { d: 41000, name: 'Setenil de las Bodegas' }, { d: 77000, name: 'Montejaque' }, { d: 81000, name: 'Benaoján' }, { d: 97000, name: 'Ronda' }];
// lo que el estudio automático encuentra de verdad en el mapa de La Legión (tools/comenta-estudio-test.mjs) + nombres trampa
const lugares = [{ name: 'Casa del Gigante', kind: 'hist', d: 2600, off: 50, ele: null }, { name: 'Cerro de la Pastora', kind: 'cima', d: 9600, off: 230, ele: 805 }, { name: 'Río Guadalcobacín', kind: 'rio', d: 23500, off: 0, ele: null },
  { name: 'Rio Trejo', kind: 'rio', d: 51800, off: 0, ele: null }, { name: 'Río Guadares', kind: 'rio', d: 78900, off: 0, ele: null }, { name: 'Guadiaro', kind: 'rio', d: 89500, off: 0, ele: null },
  { name: 'Barranco de la Caída', kind: 'rio', d: 60000, off: 0, ele: null }, { name: 'Cruz del Muerto', kind: 'monu', d: 65000, off: 10, ele: null }, { name: 'Mirador de Setenil', kind: 'mirador', d: 52300, off: 20, ele: null }, { name: 'Bar Paco', kind: 'bar', d: 30000, off: 5, ele: null }];
let r = run('Carrera La Legión, Traccar 10 s, con paradas', { lugares, route: LEG, mode: 'race', every: 10, power: pw, vcap: 13, towns, stops: [{ d: 41200, dur: 420 }, { d: 20000, dur: 70 }, { d: 71000, dur: 1500 }], gapNoCover: [50000, 53000], off: [86000, 86900], bat0: 45, cheers: [600, 620, 640, 660] });
for (const k of ['entrada', 'salida', 'subida', 'hito', 'dist', 'meta', 'p1', 'p2', 'reanuda', 'fuera', 'bat', 'pueblo', 'calle', 'color']) has(r, k);
none(r, /Campo abierto|en Cerca de/, 'calle o población sin nombre de verdad');
has(r, 'lugar', 4); has(r, 'estudio');
none(r, /Muerto|Caída|Bar Paco|Mirador de Setenil/, 'nombra un lugar que debía descartar');
none(r, /rodillo|vatios| W\b/, 'habla de rodillo o vatios en la calle');
r = run('Salida con track sin dorsal ni hora (como la del CEO el 19-dic), Traccar 10 s', { tour: true, lugares, route: LEG, mode: 'race', every: 10, power: pw, vcap: 13, towns, stops: [{ d: 20000, dur: 200 }] });
has(r, 'meta');
none(r, /carrera|dorsal|\bmeta\b|clasificaci|pelot|rival/i, 'habla de carrera o de meta en un entrenamiento');
has(r, 'entrada'); has(r, 'salida');
r = run('Carrera La Legión, Traccar ahorro 100 s', { lugares, route: LEG, mode: 'race', every: 100, power: pw, vcap: 13, towns });
for (const k of ['subida', 'hito', 'dist', 'meta']) has(r, k);
r = run('Carrera a pie (marcha), 30 s', { route: LEG, mode: 'race', every: 30, foot: 2.6, endD: 30000, towns });
none(r, /pedal|bici|rueda/i, 'frases de bici a pie');
if (r.c.sport !== 'foot') fail('no detecta que va a pie: ' + r.c.sport); else ok('detecta que va a pie');
r = run('Rodillo Alpe d\'Huez con sensores', { route: ALP, mode: 'in', power: (t) => 200 + 50 * Math.sin(t / 300), sensors: true, stops: [{ d: 6000, dur: 200 }], name: 'María' });
for (const k of ['entrada', 'subida', 'hito', 'meta', 'p1', 'reanuda']) has(r, k);
none(r, /cobertura|GPS|señal\b/, 'habla de cobertura en el rodillo');
r = run('Exterior libre, Traccar 30 s', { route: LEG, mode: 'out', every: 30, power: pw, vcap: 13, endD: 45000, towns, stops: [{ d: 12000, dur: 300 }] });
for (const k of ['entrada', 'dist', 'p1', 'reanuda', 'fin']) has(r, k);
none(r, /meta|quedan \d|recorrido de/i, 'habla de meta sin recorrido');
r = run('Entra a mitad de carrera', { route: LEG, mode: 'race', every: 10, power: pw, joinD: 60000, vcap: 13 });
if (!/km 60/.test(r.log[0].text)) fail('la bienvenida a mitad no sitúa: ' + r.log[0].text); else ok('bienvenida a mitad: ' + r.log[0].text);
if (r.by.salida) fail('anuncia la salida a mitad de carrera');
r = run('Antes de la salida oficial (12 min)', { route: LEG, mode: 'race', every: 10, power: pw, startIn: 720, endD: 8000, vcap: 13 });
has(r, 'prev'); has(r, 'salida');
none(r, /pausa|parad|sin movimiento/i, 'trata la espera de la salida como una parada');
r = run('Nombre raro y recorrido corto', { route: { pts: LEG.pts.filter((p) => p[3] < 6000), total: 5990 }, mode: 'in', name: '', sensors: true });
has(r, 'meta');
r = run('Recorrido sin altitud', { route: { pts: LEG.pts.filter((p) => p[3] < 20000).map((p) => [p[0], p[1], null, p[3]]), total: 19990 }, mode: 'in' });
has(r, 'meta');
r = run('Rodillo en la Luna', { route: { pts: LEG.pts.filter((p) => p[3] < 30000), total: 29990 }, mode: 'in', planet: 'moon', sensors: true });
none(r, /nivel del mar|altitud|Arriate|Ronda/, 'habla de altitud o de pueblos en la Luna');
has(r, 'meta');

console.log(fails ? `\n${fails} FALLOS` : '\nTODO BIEN');
process.exit(fails ? 1 : 0);

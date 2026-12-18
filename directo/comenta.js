// TENAX Live · COMENTARISTA · motor (DEPARTAMENTO de Comentarista, pedido del CEO, 18-dic-2026)
//
// Un comentarista con guion, sin IA: mira los mismos datos que ya recibe quien ve el directo y decide qué
// «momento» está pasando (empieza una subida, corona, entra en un pueblo, se para, quedan 5 km…). Para cada
// momento hay un banco de frases (comenta-frases.js) con huecos que se rellenan con datos reales.
//
// Reglas generales, para cualquier recorrido y cualquier deportista:
//  · El RITMO se juzga contra la propia persona, no en absoluto: se aprende su velocidad media del día en cada
//    tramo de pendiente y, mientras no hay datos de esa pendiente, se estima con la forma de la curva
//    velocidad/pendiente (bici o a pie) escalada a su nivel. De ahí salen 5 escalones (1 muy por debajo … 5 muy
//    por encima). En los primeros minutos no se opina (0).
//  · Nunca se supone lo que no se sabe. «pause» en la calle solo significa «no llegan datos»: puede ser una
//    parada o falta de cobertura. Las paradas se cuentan con calma, escalonadas, y sin motivo inventado.
//  · Habla poco y a tiempo: un comentario cada minuto o dos, y siempre en los momentos importantes.
//
// Sin DOM: recibe datos y devuelve frases. Así se prueba entero en Node (tools/comenta-test.mjs).
import { FRASES, SITIOS, PROHIBIDAS } from './comenta-frases.js?v=9';

const nf1 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
const km1 = (m) => nf1.format(Math.max(0, m) / 1000);
const pct = (g) => { const a = Math.abs(g); return a >= 10 || Math.abs(a - Math.round(a)) < 0.05 ? String(Math.round(a)) : nf1.format(a); };
export function durTx(s) {
  s = Math.max(0, Math.round(s));
  if (s < 90) return s < 55 ? `${Math.max(5, Math.round(s / 5) * 5)} segundos` : 'un minuto';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minutos`;
  const h = Math.floor(m / 60), r = m % 60;
  return (h === 1 ? '1 hora' : `${h} horas`) + (r ? ` y ${r} min` : '');
}
const clockTx = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`; };

// ---------- curva velocidad/pendiente ----------
// Bici: velocidad a potencia constante (160 W, 85 kg con la bici). Solo importa la FORMA; el nivel lo pone cada uno.
export function speedFor(P, g, m = 85) {
  const s = g / 100, cos = 1 / Math.sqrt(1 + s * s), F = m * 9.81 * (s * cos + 0.006 * cos);
  let lo = 0.3, hi = 25;
  for (let i = 0; i < 40; i++) { const v = (lo + hi) / 2; ((F * v + 0.216 * v * v * v) / 0.97 < P ? (lo = v) : (hi = v)); }
  return lo;
}
const GMIN = -15, GMAX = 25;
const VB = [], VF = [];
for (let g = GMIN; g <= GMAX; g += 0.5) {
  VB.push(Math.min(15, speedFor(160, g)));          // en bajada nadie baja «a potencia constante»: tope de 54 km/h
  VF.push(6 * Math.exp(-3.5 * Math.abs(g / 100 + 0.05)) / 3.6); // a pie: función de Tobler
}
const shape = (tab, g) => tab[Math.round((Math.max(GMIN, Math.min(GMAX, g)) - GMIN) * 2)];
const BINS = [-6, -3, -1, 1, 3, 5, 7, 9, 12];
const binOf = (g) => { let b = 0; while (b < BINS.length && g >= BINS[b]) b++; return b; };

// ---------- azar con semilla (dos personas viendo el mismo directo tienden a leer lo mismo) ----------
function rng(seed) { let a = 2166136261; for (const c of String(seed)) { a ^= c.charCodeAt(0); a = Math.imul(a, 16777619); } return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------- análisis del recorrido: [lat, lon, ele, d] ----------
// Mismas reglas que el panel de carrera (directo.js › raceSetup) para que el comentarista y el panel digan lo mismo:
// altitud suavizada ±75 m; subida = gana 40 m o más a una media del 3 % o más. Bajada = lo mismo al revés (60 m).
export function analyze(pts) {
  const n = pts.length;
  if (n < 2) return null;
  const noEle = pts.every((q) => q[2] == null || Number.isNaN(q[2])); // GPS o track sin altura: recorrido «llano», sin datos de altitud
  const e = new Float64Array(n);
  let prevE = noEle ? 0 : pts.find((q) => q[2] != null && !Number.isNaN(q[2]))[2];
  const raw = pts.map((q) => (q[2] == null || Number.isNaN(q[2]) ? prevE : (prevE = q[2])));
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let j = i; j >= 0 && pts[i][3] - pts[j][3] <= 75; j--) { s += raw[j]; c++; }
    for (let j = i + 1; j < n && pts[j][3] - pts[i][3] <= 75; j++) { s += raw[j]; c++; }
    e[i] = s / c;
  }
  const cg = new Float64Array(n);
  for (let i = 1; i < n; i++) cg[i] = cg[i - 1] + Math.max(0, e[i] - e[i - 1]);
  const idxAt = (d) => { let lo = 0, hi = n - 1; if (d <= pts[0][3]) return 0; if (d >= pts[hi][3]) return hi; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (pts[mid][3] <= d) lo = mid; else hi = mid; } return d - pts[lo][3] < pts[hi][3] - d ? lo : hi; };
  const d0 = pts[0][3], d1 = pts[n - 1][3];
  const gradeAt = (d) => { const a = Math.max(d0, d - 50), b = Math.min(d1, d + 50); return b - a < 20 ? 0 : ((e[idxAt(b)] - e[idxAt(a)]) / (b - a)) * 100; };
  const find = (sign, minGain) => {
    const E = (i) => sign * e[i], eAt = (d) => E(idxAt(d)), out = [];
    const push = (lo, hi) => {
      let a = pts[lo][3], b = pts[hi][3];
      while (b - a > 600 && eAt(a + 300) - eAt(a) < 6) a += 100;
      while (b - a > 600 && eAt(b) - eAt(b - 300) < 6) b -= 100;
      const gain = eAt(b) - eAt(a), len = b - a;
      if (gain >= minGain && len > 0 && gain / len >= 0.03) {
        let gmax = 0; for (let d = a + 50; d <= b - 50; d += 50) gmax = Math.max(gmax, sign * gradeAt(d));
        out.push({ s: a, e: b, len, gain, g: (gain / len) * 100, gmax: Math.max(gmax, (gain / len) * 100), top: e[idxAt(b)] });
      }
    };
    let lo = 0, hi = 0;
    for (let i = 1; i < n; i++) {
      if (E(i) > E(hi)) hi = i;
      if (hi <= lo && E(i) < E(lo)) { lo = i; hi = i; }
      if (hi > lo && E(hi) - E(i) > 20) { push(lo, hi); lo = i; hi = i; }
    }
    if (hi > lo) push(lo, hi);
    return out;
  };
  const climbs = find(1, 40), descents = find(-1, 60);
  // rampas: 150 m o más seguidos al 10 % o más
  const ramps = [];
  for (let d = d0 + 50, a = null, mx = 0; d <= d1; d += 25) {
    const g = d < d1 - 50 ? gradeAt(d) : 0;
    if (g >= 10) { if (a == null) { a = d; mx = 0; } mx = Math.max(mx, g); }
    else if (a != null) { if (d - a >= 150) ramps.push({ s: a, e: d, gmax: mx }); a = null; }
  }
  let top = 0; for (let i = 1; i < n; i++) if (e[i] > e[top]) top = i;
  return { e, cg, climbs, descents, ramps, idxAt, gradeAt, topD: pts[top][3], topE: e[top], gainTot: cg[n - 1], d0, d1, noEle };
}

// Pasos del recorrido junto a un punto (distancia a cada tramo, no a cada vértice: los puntos van cada 25-50 m)
export function passes(pts, lat, lon, r) {
  const kx = 111320 * Math.cos((lat * Math.PI) / 180), ky = 111320, out = [];
  let best = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = (pts[i][1] - lon) * kx, ay = (pts[i][0] - lat) * ky, bx = (pts[i + 1][1] - lon) * kx, by = (pts[i + 1][0] - lat) * ky;
    if (pts[i + 1][3] - pts[i][3] > 600) { if (best) { out.push(best); best = null; } continue; } // hueco (zona privada)
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
    const off = Math.hypot(ax + dx * t, ay + dy * t);
    if (off < r) { if (!best || off < best.off) best = { d: pts[i][3] + (pts[i + 1][3] - pts[i][3]) * t, off }; }
    else if (best) { out.push(best); best = null; }
  }
  if (best) out.push(best);
  return out;
}
export function routeHitos(pts, lists) {
  const out = [];
  for (const h of lists.flat()) {
    if (!h?.name || h.lat == null) continue;
    const ps = passes(pts, h.lat, h.lon, h.r || 150);
    if (!ps.length) continue;
    const p = h.pass === -1 ? ps[ps.length - 1] : h.pass === 0 ? ps[0] : ps.reduce((a, b) => (b.off < a.off ? b : a));
    if (out.some((o) => Math.abs(o.d - p.d) < 60)) continue;
    const s = SITIOS[h.name];
    out.push({ d: p.d, name: h.name, a: s?.a || null, dato: s?.dato || null, ini: !!s?.ini, plain: h.name.replace(/\s*\(.*?\)/g, '').trim() });
  }
  return out.sort((a, b) => a.d - b.d);
}

const shortName = (name) => {
  const w = String(name || '').trim().split(/\s+/);
  return w.length === 2 && w[0].length >= 3 && !/^(el|la|los|las|don|doña|team|club|ciclista)$/i.test(w[0]) ? w[0] : w.join(' ') || 'nuestro directo';
};

// Lugares del estudio automático: cuánto pesa cada tipo al elegir, y nombres que no se dicen en antena.
const LUG_PRI = { hist: 6, cima: 5, collado: 5, rio: 4, mirador: 4, santuario: 3, monu: 2, templo: 2, agua: 1 };
const LUG_NO = /muert|difunt|ahorcad|accident|cementeri|matad|calvari|infierno|diablo|demoni/i;

// En un entrenamiento (track sin dorsal ni hora) no hay carrera, ni meta, ni clasificación: esas frases no se usan.
const TOUR_NO = /carrera|dorsal|\bmeta\b|clasificaci|pelot|rival/i;

export class Comentarista {
  // rate: velocidad del reloj (1 = tiempo real). hitos: listas de sitios [{name, lat, lon, r, pass}].
  constructor({ seed = '', hitos = [], rate = 1 } = {}) {
    this.rand = rng(seed || 'tenax'); this.hitoLists = hitos; this.rate = rate;
    this.bags = new Map(); this.on = false; this.queue = []; this.lastEmit = -1e9; this.lastPoll = null; this.lastKey = '';
  }

  // info: { mode: 'in' | 'race' | 'out', name, routeName, total, pts, race: { event, bib, start }, planet: 'moon' | 'mars' | null }
  start(info, t) {
    const m = info.mode;
    this.on = true; this.mode = m; this.info = info; this.n = shortName(info.name);
    // Salida con track sin dorsal ni hora (Directos la muestra como «SALIDA CON TRACK»): no es una carrera, no se dice «carrera».
    this.tour = m === 'race' && !info.race?.bib && !info.race?.start;
    this.known = m !== 'out' && info.pts?.length > 1 && info.total > 0;
    this.R = this.known ? analyze(info.pts) : null;
    this.hitos = this.known && !info.planet ? routeHitos(info.pts, this.hitoLists) : [];
    this.total = this.known ? info.total : 0;
    this.sport = m === 'in' ? 'bike' : null;
    this.seen = new Set(); this.queue = []; this.prev = null; this.t0 = t;
    this.bins = BINS.concat(0).map(() => ({ t: 0, d: 0 })); this.kB = { r: 0, t: 0 }; this.kF = { r: 0, t: 0 };
    this.win = []; this.moveT = 0; this.fast = 0;
    this.lvlState = 3; this.lvlCand = 3; this.lvlCandT = t; this.paceAt = -1e9;
    this.stop = null; this.moved = false; this.finished = false; this.ended = false;
    this.climb = null; this.rampAt = -1e9; this.descFast = -1;
    this.vmax = 0; this.vmaxAt = -1e9; this.pmax = 0; this.pmaxAt = -1e9; this.pSum = 0; this.pT = 0;
    this.offSince = null; this.offSaid = false; this.cheers = []; this.cheerAt = -1e9; this.cheered = false;
    this.town = ''; this.townAt = -1e9; this.lastHito = null; this.lugRaw = []; this.lug = []; this.lugAt = -1e9; this.lugSum = false; this.trail = []; this.upFree = 0; this.freeAt = -1e9;
    this.nextFill = t + 50 + this.rand() * 30; this.lastFill = ''; this.connLost = null; this.datoSaid = new Set();
    this.introAt = null;
  }

  // ---------- frases ----------
  vars(extra) {
    const p = this.prev || {}, d = p.d || 0, R = this.R, el = p.el || 0;
    const avg = el > 120 && d / el > 0.5 && d / el < 15 ? d / el : this.moveT > 300 ? (this.dObs || 0) / this.moveT : 0;
    const left = R ? R.climbs.filter((c) => c.e > d + 100).length : 0;
    return {
      n: this.n, v: nf0.format(Math.max(1, (this.vNow ?? p.v ?? 0) * 3.6)), g: pct(p.g || 0), km: km1(d), rem: km1(this.total - d), tot: km1(this.total),
      alt: this.info.planet ? null : p.alt != null ? nf0.format(p.alt) : R && !R.noEle ? nf0.format(R.e[R.idxAt(d)]) : null, // en la Luna no hay «nivel del mar»
      up: R ? (R.noEle ? null : nf0.format(R.cg[R.idxAt(d)])) : this.upFree >= 20 ? nf0.format(this.upFree) : null,
      left: R && !R.noEle ? nf0.format(Math.max(0, R.gainTot - R.cg[R.idxAt(d)])) : null,
      desn: R && !R.noEle ? nf0.format(R.gainTot) : null, t: el > 0 ? clockTx(el) : null, avg: avg ? nf1.format(avg * 3.6) : null,
      nsub: left === 1 ? 'una subida' : left > 1 ? `${left} subidas` : null,
      ev: this.info.race?.event || this.info.routeName || 'la carrera', ruta: this.info.routeName || 'el recorrido',
      p: p.p > 0 ? nf0.format(p.p) : null, hr: p.hr > 0 ? nf0.format(p.hr) : null, cad: p.cad > 0 ? nf0.format(p.cad) : null,
      bat: p.bat != null ? nf0.format(p.bat) : null, ...extra,
    };
  }

  // Elige una frase del banco sin repetir hasta agotar las demás; null si falta algún dato para rellenarla.
  say(key, extra) {
    const list = FRASES[key];
    if (!list) return null;
    const v = this.vars(extra);
    let bag = this.bags.get(key);
    const ok = (i) => { const f = list[i]; if (f.startsWith('@b ') && this.sport !== 'bike') return false; if (this.tour && TOUR_NO.test(f)) return false; if (this.mode === 'race' && !this.tour && /entrenamiento/i.test(f)) return false; return [...f.matchAll(/\{(\w+)\}/g)].every((m) => v[m[1]] != null && v[m[1]] !== ''); };
    for (let pass = 0; pass < 2; pass++) {
      if (!bag || !bag.length) { bag = list.map((_, i) => i); for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } this.bags.set(key, bag); }
      const k = bag.findIndex(ok);
      if (k >= 0) { const i = bag.splice(k, 1)[0]; return list[i].replace(/^@b /, '').replace(/\{(\w+)\}/g, (_, w) => v[w]); }
      bag = null;
    }
    return null;
  }
  // tail: lo que añade el segundo comentarista (el que analiza) a lo que acaba de contar el narrador
  push(key, pri, text, ttl, tail) {
    if (!text) return;
    this.queue = this.queue.filter((q) => q.key !== key);
    this.queue.push({ key, pri, text, tail: tail || '', ttl: ttl ?? (pri >= 3 ? 150 : pri === 2 ? 50 : 25), at: null });
  }
  once(k) { if (this.seen.has(k)) return false; this.seen.add(k); return true; }

  // ---------- ritmo ----------
  expected(g) {
    const b = this.bins[binOf(g)], tab = this.sport === 'foot' ? VF : VB, k = this.sport === 'foot' ? this.kF : this.kB;
    if (!this.sport) return b.t >= 300 ? b.d / b.t : 0;
    if (this.moveT < 600 || k.t < 300) return 0;
    const e0 = (k.r / k.t) * shape(tab, g), w = b.t < 60 ? 0 : Math.min(1, b.t / 600);
    return w * (b.d / b.t) + (1 - w) * e0;
  }
  ratio() {
    let sv = 0, se = 0, st = 0;
    for (const w of this.win) { const e = this.expected(w.g); if (!e) return 0; sv += w.v * w.dt; se += e * w.dt; st += w.dt; }
    return st >= 20 && se > 0 ? sv / se : 0;
  }
  level() {
    const r = this.ratio(), g = this.prev?.g || 0, v = this.vNow || 0;
    if (!r) return 0;
    let l = r < 0.72 ? 1 : r < 0.9 ? 2 : r <= 1.12 ? 3 : r <= 1.3 ? 4 : 5;
    if (g < -3 && l < 3) l = 3;          // bajar despacio es prudencia, no ir «por debajo»
    if (l > 3 && v < 1.5) l = 3;
    return l;
  }
  learn(v, g, dt) {
    const b = this.bins[binOf(g)]; b.t += dt; b.d += v * dt; this.moveT += dt; this.dObs = (this.dObs || 0) + v * dt;
    if (g > -3) { this.kB.r += (v / shape(VB, g)) * dt; this.kB.t += dt; this.kF.r += (v / shape(VF, g)) * dt; this.kF.t += dt; }
    if (this.mode !== 'in') {
      this.fast = v > 8.9 ? this.fast + dt : 0;
      if (this.fast >= 15) this.sport = 'bike';
      else if (!this.sport || this.sport === 'foot') {
        const f = [2, 3, 4].map((i) => this.bins[i]), ft = f.reduce((a, x) => a + x.t, 0), fd = f.reduce((a, x) => a + x.d, 0);
        if (ft >= 180) this.sport = fd / ft >= 3.75 ? 'bike' : 'foot';
      }
    }
  }

  // ---------- un dato del directo ----------
  // s: { d, v (m/s), g, el, pause, p, hr, cad, alt, bat, off, hid } · t: reloj en segundos · now: hora (ms) para la salida oficial
  sample(s, t, now = Date.now()) {
    if (!this.on || this.ended) return;
    const first = !this.prev, d = +s.d || 0, R = this.R;
    let g = +s.g || 0;
    if (this.mode === 'race' && R) g = R.gradeAt(d);
    if (this.mode === 'out') g = this.freeGrade(d, s.alt);
    const cur = { ...s, d, g, t, v: Math.max(0, +s.v || 0) };
    this.now = now;
    if (first) { this.prev = cur; this.vNow = cur.v; this.enter(cur, t); if (cur.pause || cur.v < 0.4) this.stop = { t, d, stage: 0, quiet: true, pre: d < 600 }; return; }
    const prev = this.prev, dt = t - prev.t, jump = d - prev.d;
    if (dt <= 0) { this.prev = { ...cur, t: prev.t }; return; }
    if (jump < -500) { // vuelve a empezar (circuito, o la demostración da la vuelta)
      const keep = this.bags; this.start(this.info, t); this.bags = keep; this.seen.add('entrada'); this.prev = cur; this.vNow = cur.v; return;
    }
    const big = dt > 150 || jump > 3000;
    const stopped = !!cur.pause || cur.v < 0.4;
    const vSeg = dt >= 5 && !stopped && !prev.pause && jump > 0 ? Math.min(25, jump / dt) : cur.v; // con datos espaciados manda distancia/tiempo
    this.vNow = stopped ? 0 : vSeg;
    this.prev = cur;
    const wasMoved = this.moved; let resumed = false;
    if (cur.v > 1 || jump > 30) this.moved = true;

    // --- parada y reanudación ---
    if (stopped) {
      if (!this.stop) this.stop = { t, d, stage: 0, pre: !wasMoved };
      this.win = [];
    } else if (this.stop) {
      const st = this.stop, dur = t - st.t, adv = d - st.d; this.stop = null;
      this.queue = this.queue.filter((q) => !q.key.startsWith('p'));
      if (!st.pre && (st.stage > 0 || (st.quiet && dur > 30))) {
        resumed = true;
        if (this.mode !== 'in' && adv > 400) this.push('reanuda', 3, this.say('senal'));
        else this.push('reanuda', 3, dur >= 120 ? this.say('reanuda_t', { t: durTx(dur) }) : this.say('reanuda'));
      }
      if (this.climb) this.climb.paused += dur;
      this.nextFill = t + 40 + this.rand() * 30;
    }
    if (big) { this.win = []; this.climb = null; if (!stopped && !resumed) this.push('resync', 2, this.say(this.known ? 'resync' : 'resync_out')); this.nextFill = t + 60; return; }
    if (stopped) return;

    // --- aprender su ritmo y medir el de ahora ---
    const adt = Math.min(dt, 120);
    this.learn(vSeg, g, adt);
    this.win.push({ t, dt: adt, v: vSeg, g });
    while (this.win.length > 2 && t - this.win[0].t > 75) this.win.shift();
    if (cur.p > 0) { this.pSum += cur.p * adt; this.pT += adt; }

    if (this.finished) return;
    const x = (th) => prev.d < th && d >= th;
    const before = now < (this.info.race?.start || 0);
    if (before) return; // calentando antes de la salida oficial: todavía no hay carrera que contar

    // --- salida ---
    if (!before && cur.v > 1 && d < 600 && this.once('salida')) this.push('salida', 3, this.say(this.mode === 'race' && !this.tour ? 'salida_race' : 'salida'));

    if (this.known && R) this.route(prev, cur, x, t);
    else this.free(prev, cur, x, t);

    // --- tiempo ---
    const el = cur.el || 0, pel = prev.el || 0;
    for (const h of [1800, 3600, 7200, 10800, 14400, 18000, 21600, 28800, 36000]) if (pel < h && el >= h && el - pel < 200 && this.once('h' + h)) this.push('hora', 1, this.say('hora', { t: h === 1800 ? 'media hora' : h === 3600 ? 'una hora' : `${h / 3600} horas` }), 60);

    // --- cambios de ritmo (sostenidos) ---
    const l = this.level();
    const bn = binOf(g); if (bn !== this.binNow) { this.binNow = bn; this.binT = t; }
    if (l && g > -3) {
      const band = l >= 4 ? 4 : l <= 2 ? 2 : 3;
      if (band !== this.lvlCand) { this.lvlCand = band; this.lvlCandT = t; }
      else if (band !== this.lvlState && t - this.lvlCandT >= (band === 3 ? 30 : 60)) {
        const was = this.lvlState; this.lvlState = band;
        if (t - this.paceAt > 480 && !this.climbNear(d) && t - this.binT > 90) { // en un cambio de terreno no se opina del ritmo
          if (band === 4 && was <= 3) { this.paceAt = t; this.push('ritmo', 2, this.say('acelera')); }
          else if (band === 2 && was >= 3) { this.paceAt = t; this.push('ritmo', 1, this.say('afloja'), 40); }
        }
      }
    }
    // --- marcas del día ---
    if (this.moveT > 600 && g > -2 && vSeg * 3.6 > 30 && vSeg > this.vmax + 0.9 && t - this.vmaxAt > 600) { this.vmaxAt = t; this.push('marca', 1, this.say('velmax')); }
    if (g > -2 || this.moveT < 600) this.vmax = Math.max(this.vmax, vSeg);
    if (cur.p > 0) {
      if (this.moveT > 600 && cur.p > this.pmax * 1.08 && cur.p > 1.5 * (this.pSum / Math.max(1, this.pT)) && t - this.pmaxAt > 600) { this.pmaxAt = t; this.push('marca', 1, this.say('potmax')); }
      this.pmax = Math.max(this.pmax, cur.p);
    }
    // --- fuera del trazado (carrera), zona privada, batería ---
    if (this.mode === 'race') {
      if (cur.off) { this.offSince ??= t; if (!this.offSaid && t - this.offSince >= 60) { this.offSaid = true; this.push('fuera', 2, this.say('fuera')); } }
      else { if (this.offSaid) this.push('fuera', 2, this.say('dentro')); this.offSince = null; this.offSaid = false; }
    }
    if (cur.hid && this.once('privada')) this.push('privada', 2, this.say('privada'));
    if (cur.bat != null && cur.bat > 0) {
      if (cur.bat <= 5 && this.once('bat5')) this.push('bat', 2, this.say('bat5'));
      else if (cur.bat <= 15 && cur.bat > 5 && this.once('bat15')) this.push('bat', 1, this.say('bat15'), 90);
    }
  }

  climbNear(d) { return !!this.R?.climbs.some((c) => d > c.s - 150 && d < c.s + 400); }

  // ---------- entrada del espectador ----------
  enter(cur, t) {
    this.seen.add('entrada');
    const st = this.info.race?.start || 0, d = cur.d;
    this.introAt = t + 35;
    if (st && this.now < st) { this.push('entrada', 3, this.say('entrada_race') || this.say('entrada_out')); this.push('prev', 2, this.say('prev', { min: Math.max(1, Math.round((st - this.now) / 60000)) }), 90); this.introAt = t + 70; return; }
    if (cur.pause && (d > 600 || (cur.el || 0) > 300)) { this.push('entrada', 3, this.say('entrada_pausa')); this.seen.add('salida'); return; }
    const mid = d > 600 || (!st && (cur.el || 0) > 600 && d > 150);
    if (mid) this.seen.add('salida');
    if (this.known) {
      if (mid) for (const th of this.remMarks()) if (this.total - d <= th * 1000) this.seen.add('q' + th); // lo ya pasado no se anuncia
      if (d > this.total / 2) this.seen.add('mitad');
      this.push('entrada', 3, mid && this.total - d > 60 ? this.say('entrada_mid') : this.say(this.tour ? 'entrada_ruta' : this.mode === 'race' ? 'entrada_race' : 'entrada_in') || this.say('entrada_mid'));
    } else this.push('entrada', 3, mid ? this.say('entrada_mid_out') : this.say('entrada_out'));
  }
  remMarks() { return [50, 30, 20, 10, 5, 3, 1].filter((k) => k * 1000 < this.total * 0.85 || k === 1); }

  // ---------- recorrido conocido (rodillo y carrera) ----------
  route(prev, cur, x, t) {
    const R = this.R, d = cur.d, tot = this.total, rem = tot - d;
    // meta
    if (rem < 120 && this.moved && this.once('meta')) {
      this.finished = true; this.queue = [];
      this.push('meta', 3, this.say('meta'), 600, this.say('meta_resumen'));
      return;
    }
    // presentación del recorrido
    if (this.introAt != null && t >= this.introAt && rem > tot * 0.4) { this.introAt = null; this.push('recorrido', 1, this.say(R.climbs.length ? 'recorrido' : 'recorrido_llano', { alt: this.info.planet || R.noEle ? null : nf0.format(R.topE) }), 120); }
    // subidas
    R.climbs.forEach((c, i) => {
      const kind = c.gain < 80 && c.len < 1500 ? 'rep' : c.g >= 7 ? 'dura' : c.gain >= 250 || c.len >= 5000 ? 'puerto' : 'sub';
      const cv = { len: km1(c.len), gain: nf0.format(c.gain), gmed: pct(c.g), gmax: pct(c.gmax), top: this.info.planet ? null : nf0.format(c.top) };
      if (kind !== 'rep' && c.s - 1000 > (R.climbs[i - 1]?.e ?? -1e9) + 300 && x(c.s - 1000) && this.once('ca' + i)) this.push('subida', 2, this.say('sub_cerca', { ...cv, dist: km1(c.s - d) }), 40);
      if (x(c.s) && this.once('ci' + i)) {
        this.climb = { i, t, paused: 0, sv: 0, se: 0 };
        this.push('subida', 3, this.say(kind === 'rep' ? 'repecho' : kind === 'dura' ? 'sub_ini_dura' : kind === 'puerto' ? 'sub_ini_puerto' : 'sub_ini', cv), 60);
      }
      if (d > c.s && d < c.e) {
        const marks = c.len >= 6000 ? [1 / 3, 2 / 3] : c.len >= 2500 ? [0.5] : [];
        marks.forEach((f, k) => { if (x(c.s + c.len * f) && c.e - d > 1300 && this.once(`cp${i}_${k}`)) this.push('subida', 2, this.say('sub_prog' + this.level(), { restc: km1(c.e - d) })); });
        if (c.len >= 2500 && x(c.e - 1000) && this.once('cu' + i)) this.push('subida', 2, this.say('sub_ultkm', cv));
      }
      if (x(c.e) && this.once('ct' + i)) {
        const cl = this.climb?.i === i ? this.climb : null; this.climb = null;
        let lvl = 0, tail = [];
        if (cl) {
          const dur = t - cl.t - cl.paused;
          if (cl.se > 0 && cl.ok) { const r = cl.sv / cl.se; lvl = r < 0.72 ? 1 : r < 0.9 ? 2 : r <= 1.12 ? 3 : r <= 1.3 ? 4 : 5; }
          if (dur > 60 && kind !== 'rep' && c.len / dur < 15) tail.push(this.say('cima_tiempo', { t: durTx(dur), avg: nf1.format((c.len / dur) * 3.6), vam: nf0.format((c.gain / dur) * 3600) }));
        }
        if (Math.abs(c.e - R.topD) < 300 && this.once('techo')) tail.push(this.say('cima_techo', cv));
        const left = R.climbs.filter((o) => o.e > c.e + 100).length;
        if (kind !== 'rep' || !left) tail.push(left ? (tail.length < 2 ? this.say('cima_quedan') : null) : rem > 1500 ? this.say('cima_ultima') : null);
        this.push('subida', 3, this.say('cima' + (kind === 'rep' ? 0 : lvl), cv), 90, tail.filter(Boolean).slice(0, 2).join(' '));
      }
    });
    if (this.climb) { const e = this.expected(cur.g), w = this.win[this.win.length - 1]; if (e && w) { this.climb.sv += w.v * w.dt; this.climb.se += e * w.dt; this.climb.ok = true; } }
    // rampas
    for (const r of R.ramps) if (x(r.s + 40) && t - this.rampAt > 600) { this.rampAt = t; this.push('rampa', 2, this.say('rampa', { gmax: pct(r.gmax) }), 30); }
    // techo (si no coincide con una cima)
    if (x(R.topD) && d > 500 && rem > 500 && !R.climbs.some((c) => Math.abs(c.e - R.topD) < 300) && this.once('techo')) this.push('techo', 2, this.say('techo', { alt: this.info.planet ? null : nf0.format(R.topE) }));
    // bajadas
    R.descents.forEach((c, i) => {
      if (x(c.s + 80) && this.once('bi' + i) && c.len >= 1200) this.push('bajada', 1, this.say('baja_ini', { len: km1(c.len), gain: nf0.format(c.gain), gmed: pct(c.g) }), 40);
      if (d > c.s && d < c.e && this.vNow * 3.6 >= 50 && this.descFast !== i && this.sport === 'bike') { this.descFast = i; this.push('bajada', 1, this.say('baja_rapida'), 30); }
    });
    // sitios emblemáticos
    for (const h of this.hitos) if (x(h.d - 40) && this.once('hito' + h.d)) this.hito(h, t);
    // lugares que el estudio automático ha encontrado en el mapa (como mucho uno cada 2 min y medio)
    if (!cur.hid) for (const l of this.lug) if (x(l.d - 30) && t - this.lugAt > 150 && (!this.lastHito || t - this.lastHito.t > 60) && this.once('lug:' + l.key)) { this.lugarMapa(l, t); break; }
    // distancia
    for (const th of this.remMarks()) {
      if (x(tot - th * 1000) && this.once('q' + th)) {
        const subs = R.climbs.filter((c) => c.e > d + 100).length;
        const key = th === 1 ? 'quedan1' : th === 3 ? 'quedan3' : th === 5 ? 'quedan5' : subs && this.rand() < 0.5 ? 'quedan_sub' : 'quedan';
        this.push('dist', th <= 5 ? 3 : 2, this.say(key, { rem: String(th) }) || this.say('quedan', { rem: String(th) }), th <= 5 ? 60 : 50);
      }
    }
    if (x(tot / 2) && tot > 8000 && this.once('mitad')) this.push('dist', 2, this.say('mitad'));
    const stepKm = tot >= 40000 ? 10 : tot >= 15000 ? 5 : 0;
    if (stepKm) { const k = Math.floor(d / (stepKm * 1000)); if (k > 0 && Math.floor(prev.d / (stepKm * 1000)) < k && rem > 3500 && Math.abs(d - tot / 2) > 1500 && this.once('km' + k)) this.push('dist', 1, this.say('km', { km: String(k * stepKm) }), 40); }
  }

  hito(h, t) {
    this.lastHito = { h, t };
    const l = this.level(), name = h.a || h.plain;
    let tx;
    if (!h.a) tx = this.say('hito_gen', { hito: name });
    else if (h.ini) tx = this.say('hito_ini', { hito: name });
    else tx = this.say('hito' + (this.prev.g < -3 && l < 3 ? 0 : l), { hito: name });
    let tail = null;
    if (l && this.prev.g >= 5 && !h.ini && h.a) tail = `Y eso que aquí la pendiente es del ${pct(this.prev.g)} %.`;
    else if (h.dato && !this.datoSaid.has(h.name)) { this.datoSaid.add(h.name); tail = h.dato; }
    else if (this.rand() < 0.45 && this.total - this.prev.d > 2500) tail = this.say('hito_rem');
    this.push('hito', 2, tx, 45, tail);
  }

  // ---------- estudio automático del recorrido (directo/comenta-estudio.js) ----------
  // list: [{ name, kind, d, off, ele }] tal cual sale del mapa. Aquí se decide qué se nombra: nada con palabras que
  // puedan alarmar, nada que ya cuente un sitio emblemático apuntado a mano, y no más de un lugar cada 700 m.
  setLugares(list, done, t) {
    if (!this.on || !this.known || this.info.planet || this.ended) return;
    const said = new Set((this.lug || []).filter((l) => this.seen.has('lug:' + l.key)).map((l) => l.key));
    const cand = [];
    for (const o of list || []) {
      if (!o?.name || !LUG_PRI[o.kind] || !(o.d >= 0) || PROHIBIDAS.test(o.name) || LUG_NO.test(o.name)) continue;
      const key = o.name.toLowerCase(), words = key.split(/[^\p{L}]+/u).filter((w) => w.length >= 5);
      if (this.hitos.some((h) => Math.abs(h.d - o.d) < 2500 && words.some((w) => h.name.toLowerCase().includes(w)))) continue;
      if (o.kind !== 'rio' && o.kind !== 'agua' && this.hitos.some((h) => Math.abs(h.d - o.d) < 400)) continue;
      cand.push({ ...o, key, pri: LUG_PRI[o.kind] + (said.has(key) ? 100 : 0) });
    }
    cand.sort((a, b) => b.pri - a.pri || a.off - b.off || a.d - b.d);
    const keep = [];
    for (const c of cand) if (!keep.some((k) => Math.abs(k.d - c.d) < 700 || k.key === c.key)) keep.push(c);
    this.lug = keep.sort((a, b) => a.d - b.d);
    if (done && !this.lugSum && !this.finished) {
      this.lugSum = true;
      const d = this.prev?.d || 0, ahead = this.lug.filter((l) => l.d > d + 300);
      if (ahead.length >= 2) {
        const top = ahead.slice().sort((a, b) => b.pri - a.pri || a.d - b.d).slice(0, 3).sort((a, b) => a.d - b.d).map((l) => l.name);
        this.push('estudio', 1, this.say('estudio', { lista: top.slice(0, -1).join(', ') + ' y ' + top[top.length - 1] }), 400);
      }
    }
  }
  lugarMapa(l, t) {
    if (this.prev.d - l.d > 600) return; // con datos muy espaciados ya queda atrás: mejor callar que decir «aquí»
    this.lugAt = t;
    const off = l.off >= 30 ? String(Math.round(l.off / 10) * 10) : null, ele = l.ele && !this.R.noEle ? nf0.format(l.ele) : null;
    const tail = (l.kind === 'cima' || l.kind === 'collado') && ele ? this.say('lug_ele_t', { ele, off }) || this.say('lug_ele_t', { ele }) : off ? this.say('lug_off_t', { off }) : this.rand() < 0.4 && this.total - this.prev.d > 2500 ? this.say('hito_rem') : null;
    const tx = this.say('lug_' + l.kind, { hito: l.name, km: km1(l.d) });
    this.push('lugar', l.pri % 100 >= 5 ? 2 : 1, tx, 40, tx && /\bKm \d/.test(tx) && /\bKm\b/.test(tail || '') ? null : tail);
  }

  // Población (la da el mapa: js/places.js). No se dice en zona privada ni si acaba de nombrarse el mismo sitio.
  place(town, street, t) {
    try { this.calle(town, street, t); } catch { /* la calle es un extra */ }
    if (/^(Cerca|Afueras) de /i.test(town || '')) town = ''; // «cerca de X» no es estar en X
    if (!this.on || this.ended || town === this.town) return;
    if (!town) { this.town = ''; return; }
    const firstTown = !this.townEver; this.townEver = true;
    this.town = town; const prevAt = this.townAt; this.townAt = t; this.townD = this.prev?.d ?? null;
    if (firstTown && t - this.t0 < 90) return;               // dónde está al entrar no es «entra en»
    if (this.stop || this.prev?.hid || this.finished || !this.prev || t - prevAt < 120) return;
    const low = town.toLowerCase();
    if (this.hitos.some((h) => h.plain.toLowerCase().includes(low) && Math.abs(h.d - this.prev.d) < 2500)) return; // ya lo cuenta el sitio emblemático
    if (!this.once('town:' + low)) return;
    const l = this.level(), g = this.prev.g;
    this.push('pueblo', 2, this.say('pueblo' + (Math.abs(g) >= 5 ? 0 : l), { town }), 40);
  }

  // Calle, camino o carretera por donde va. Solo con nombre de verdad y poniéndole su artículo; como mucho una cada 4 min.
  calle(town, street, t) {
    if (!this.on || this.ended || !street || street === this.street) return;
    this.street = street;
    if (!this.prev || this.stop || this.prev.hid || this.finished || t - this.t0 < 90 || t - (this.calleAt ?? -1e9) < 240) return;
    if (this.now < (this.info.race?.start || 0)) return;
    const w = street.split(' ')[0].toLowerCase();
    const art = /^(calle|avenida|avinguda|plaza|plaça|carretera|travesía|ronda|rambla|cuesta|vía|senda|vereda|cañada|glorieta|alameda|costanilla|bajada|subida|pista|autovía|urbanización|partida)$/.test(w) ? 'la '
      : /^(camino|camí|paseo|passeig|puente|carril|callejón|pasaje|sendero|barranco|carrer|polígono|parque|barrio)$/.test(w) ? 'el '
        : /^[A-Z]{1,3}-?\d{1,4}[a-z]?$/.test(street) ? 'la ' : null;
    if (!art || street.length > 48) return;
    if (!this.once('calle:' + street.toLowerCase())) return;
    const tw = town && !/^(Cerca|Afueras) de /i.test(town) ? town : null;
    this.calleAt = t;
    this.push('calle', 1, tw && this.rand() < 0.6 ? this.say('calle_town', { calle: art + street, town: tw }) : this.say('calle', { calle: art + street }), 30);
  }

  // ---------- exterior sin recorrido: solo se sabe lo que ya ha pasado ----------
  freeGrade(d, alt) {
    const tr = this.trail;
    if (alt != null && !Number.isNaN(+alt) && (!tr.length || d - tr[tr.length - 1][0] >= 20)) tr.push([d, +alt]);
    while (tr.length > 2 && d - tr[0][0] > 1600) tr.shift();
    if (tr.length < 2) return 0;
    let i = tr.length - 1; while (i > 0 && d - tr[i][0] < 250) i--;
    const span = d - tr[i][0];
    return span < 150 ? 0 : Math.max(-15, Math.min(15, ((tr[tr.length - 1][1] - tr[i][1]) / span) * 100));
  }
  free(prev, cur, x, t) {
    const d = cur.d, tr = this.trail;
    // desnivel acumulado (umbral de 4 m: el GPS baila), igual que el panel
    if (cur.alt != null) { if (this.refAlt == null) this.refAlt = cur.alt; else if (cur.alt - this.refAlt >= 4) { const b = this.upFree; this.upFree += cur.alt - this.refAlt; this.refAlt = cur.alt; for (const m of [250, 500, 750, 1000, 1500, 2000, 2500, 3000]) if (b < m && this.upFree >= m && this.once('up' + m)) this.push('desn', 1, this.say('acumulado', { up: nf0.format(m) }), 60); } else if (this.refAlt - cur.alt >= 4) this.refAlt = cur.alt; }
    if (tr.length > 3 && t - this.freeAt > 420) {
      let i = 0; while (i < tr.length - 1 && d - tr[i][0] > 1200) i++;
      const dh = tr[tr.length - 1][1] - tr[i][1], span = d - tr[i][0];
      if (span > 800 && dh >= 45) { this.freeAt = t; this.push('subida', 2, this.say('sube_libre', { gain: nf0.format(dh) })); }
      else if (span > 800 && dh <= -60) { this.freeAt = t; this.push('bajada', 1, this.say('baja_libre', { gain: nf0.format(-dh) })); }
    }
    const k = Math.floor(d / 5000), pk = Math.floor(prev.d / 5000);
    if (k > pk && (k <= 4 || k % 2 === 0) && this.once('kmo' + k)) this.push('dist', 1, this.say('km_out', { km: String(k * 5) }), 45);
  }

  cheer(t) {
    if (!this.on || this.ended) return;
    this.cheers = this.cheers.filter((c) => t - c < 60).concat(t);
    if (!this.cheered) { this.cheered = true; this.push('animo', 1, this.say('animo1'), 20); }
    else if (this.cheers.length >= 3 && t - this.cheerAt > 300) { this.cheerAt = t; this.push('animo', 1, this.say('animos'), 20); }
  }
  // La conexión de quien mira (no la del ciclista)
  conn(ok, t) {
    if (!this.on || this.ended) return;
    if (!ok) this.connLost ??= { t, said: false };
    else { if (this.connLost?.said) this.push('conn', 2, this.say('conn_back')); this.connLost = null; }
  }
  end(t) {
    if (!this.on || this.ended) return;
    this.ended = true; this.queue = [];
    if (this.known && !this.finished && this.prev && this.total - this.prev.d < 500 && this.once('meta')) { this.finished = true; this.push('meta', 3, this.say('meta'), 600, this.say('meta_resumen')); }
    this.push('fin', 3, this.say(this.finished ? 'fin_meta' : this.mode === 'in' ? 'fin_in' : 'fin_out'), 600);
  }

  // ---------- lo que depende solo del reloj (en una parada no llegan datos) ----------
  clock(t, now) {
    const st = this.info.race?.start || 0;
    if (st) {
      const left = (st - now) / 1000;
      for (const m of [30, 10, 5]) if (left <= m * 60 && left > m * 60 - 30 && this.once('cd' + m)) this.push('prev', 2, this.say('cuenta', { min: String(m) }));
      if (left <= 60 && left > 30 && this.once('cd1')) this.push('prev', 3, this.say('cuenta1'));
      if (left <= 0 && left > -20 && (this.prev?.d || 0) < 600 && !this.stop && (this.prev?.v || 0) > 1 && this.once('salida')) this.push('salida', 3, this.say('salida_race'));
    }
    if (this.connLost && !this.connLost.said && t - this.connLost.t > 8) { this.connLost.said = true; this.push('conn', 3, this.say('conn_lost')); }
    const s = this.stop;
    if (!s || this.finished) return;
    const dur = t - s.t, before = st && now < st + 120000 && (this.prev?.d || 0) < 600;
    if (this.known && this.prev && this.total - this.prev.d < 400 && dur > 40 && this.once('meta')) { this.finished = true; this.queue = []; this.push('meta', 3, this.say('meta'), 600, this.say('meta_resumen')); return; }
    if (before) return;                                    // esperando la salida: no es una parada
    if (!this.moved && (this.prev?.d || 0) < 600) { if (dur > 75 && this.once('espera')) this.push('p_espera', 1, this.say('espera'), 60); return; }
    if (s.quiet && s.stage === 0) s.stage = 1;             // ya estaba en pausa al entrar: se dijo en la bienvenida
    const inn = this.mode === 'in', min = String(Math.max(1, Math.round(dur / 60)));
    const marks = [inn ? 25 : 60, 210, 540, 1260, 2460, 3660];
    if (s.stage < marks.length && dur >= marks[s.stage]) {
      const stage = ++s.stage;
      let tx;
      if (stage === 1) {
        if (inn) tx = this.say('p1_in');
        else {
          const lugar = this.lugar(t);
          const cima = this.R?.climbs.some((c) => s.d >= c.e - 80 && s.d < c.e + 350 && c.gain >= 80);
          tx = cima ? this.say('p1_cima') : lugar && !this.prev?.hid ? this.say('p1_sitio', { lugar }) : this.say(this.mode === 'race' && !this.tour ? 'p1_race' : 'p1_out');
        }
      } else if (stage === 2) tx = this.say(inn ? 'p2_in' : 'p2', { min });
      else if (stage === 3) tx = this.say(inn ? 'p3_in' : 'p3', { min });
      else tx = this.say('p4', { min });
      this.queue = this.queue.filter((q) => q.pri >= 3);     // lo que estaba pendiente de decir ya no viene a cuento
      this.push('p' + stage, stage === 1 ? 3 : 2, tx, 120);
    }
  }
  // «en Setenil de las Bodegas» si la parada es junto a un sitio conocido o dentro de una población
  lugar(t) {
    const d = this.stop?.d ?? this.prev?.d ?? 0;
    const h = this.hitos.find((o) => o.a && !o.ini && Math.abs(o.d - d) < 400);
    if (h) return 'en ' + h.a;
    return this.town && t - this.townAt < 3600 && this.townD != null && Math.abs(this.townD - d) < 1500 ? 'en ' + this.town : null;
  }

  // ---------- comentario de relleno, cuando no pasa nada especial ----------
  filler(t) {
    const p = this.prev, R = this.R, d = p.d, g = p.g, l = this.level();
    const opts = [];
    const terr = g >= 2.5 ? 'sub' : g <= -3 ? 'baj' : 'lla';
    const rk = terr === 'baj' ? 'r_baj' + (l === 0 ? 0 : Math.max(3, l)) : `r_${terr}${l}`;
    opts.push(['ritmo', 4, () => this.say(rk)]);
    if (this.known && R) {
      const c = R.climbs.find((o) => d > o.s && d < o.e - 400);
      if (c && c.len >= 1500) opts.push(['subprog', 4, () => this.say('sub_prog' + l, { restc: km1(c.e - d) })]);
      opts.push(['situacion', 2, () => this.say('situacion')]);
      const nx = R.climbs.find((o) => o.s > d + 1200 && o.s < d + 12000);
      if (nx && !c) opts.push(['prox', 3, () => this.say('prox_sub', { dist: km1(nx.s - d), len: km1(nx.len), gmed: pct(nx.g), gain: nf0.format(nx.gain) })]);
      else if (!R.climbs.some((o) => o.e > d) && !c && this.total - d > 4000 && R.climbs.length && this.once('proxnada')) opts.push(['prox', 3, () => this.say('prox_nada')]);
      const nh = this.hitos.find((o) => o.a && o.d > d + 800 && o.d < d + 6000);
      if (nh) opts.push(['proxh', 3, () => this.say('prox_hito', { dist: km1(nh.d - d), hito: nh.a })]);
      if (R.cg[R.idxAt(d)] > 150) opts.push(['desn', 2, () => this.say(this.rand() < 0.5 ? 'desnivel' : 'desnivel_left')]);
      const el = p.el || 0, avg = el > 600 && d / el > 0.5 && d / el < 15 ? d / el : 0;
      if (avg && this.rate === 1 && this.total - d > 5000 && d > this.total * 0.25) opts.push(['eta', 1, () => this.say('eta', { hh: new Date(this.now + ((this.total - d) / avg) * 1000).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) })]);
    } else {
      opts.push(['situacion', 2, () => this.say('situacion_out')]);
      if (this.upFree > 150) opts.push(['desn', 2, () => this.say('desnivel')]);
    }
    if ((p.el || 0) > 900) opts.push(['media', 2, () => this.say('media')]);
    if (p.alt != null || (R && !R.noEle)) opts.push(['altitud', 1, () => this.say('altitud')]);
    if (p.p > 0 && this.pT > 300) { const r = p.p / (this.pSum / this.pT); opts.push(['pot', 3, () => this.say(r > 1.15 ? 'pot_hi' : r < 0.85 ? 'pot_lo' : 'pot_mid')]); }
    if (p.hr > 0) opts.push(['pulso', 1, () => this.say('pulso')]);
    if (p.cad > 0 && this.sport === 'bike') opts.push(['cad', 1, () => this.say(p.cad >= 95 ? 'cad_hi' : p.cad < 70 ? 'cad_lo' : 'cad_mid')]);
    opts.push(['ambiente', 1.5, () => this.say('ambiente')]);
    if (this.info.planet) opts.push(['planeta', 2, () => this.say(this.info.planet === 'moon' ? 'luna' : 'marte')]);
    const fam = (k) => (k === 'subprog' ? 'ritmo' : k === 'proxh' ? 'prox' : k), cool = { ritmo: 150, ambiente: 600, prox: 300 };
    this.fillAt ??= {};
    const pool = opts.filter((o) => fam(o[0]) !== this.lastFill && t - (this.fillAt[fam(o[0])] ?? -1e9) >= (cool[fam(o[0])] || 420));
    let r = this.rand() * pool.reduce((a, o) => a + o[1], 0);
    for (const o of pool) { r -= o[1]; if (r <= 0) { const tx = o[2](); if (tx) { this.lastFill = fam(o[0]); this.fillAt[this.lastFill] = t; return tx; } break; } }
    if (!pool.length && this.lastFill === 'ritmo') return null; // nada nuevo que contar: mejor callar
    this.lastFill = 'ritmo'; this.fillAt.ritmo = t;
    return this.say(rk) || this.say(`r_${terr}0`);
  }

  // ---------- qué se dice ahora ----------
  // t: reloj del directo (s) · rt: reloj real (s), para no hablar demasiado seguido · now: hora (ms)
  // Devuelve { text, key, pri } o null.
  poll(t, rt = t, now = Date.now()) {
    if (!this.on) return null;
    if (this.lastPoll != null && rt - this.lastPoll > 90 && !this.ended) { // la pestaña estuvo oculta: lo pendiente ya es viejo
      this.queue = this.queue.filter((q) => q.pri >= 3 && (q.key === 'meta' || q.key === 'fin'));
      if (this.prev && !this.stop && !this.finished) this.push('resync', 2, this.say(this.known ? 'resync' : 'resync_out'));
      this.nextFill = t + 60;
    }
    this.lastPoll = rt; this.now = now;
    if (!this.ended) this.clock(t, now);
    const k = Math.sqrt(this.rate);
    for (const q of this.queue) q.at ??= rt;
    this.queue = this.queue.filter((q) => rt - q.at <= q.ttl / k);
    const best = this.queue.reduce((a, q) => (!a || q.pri > a.pri ? q : a), null);
    const since = rt - this.lastEmit, gap = this.rate > 1 ? 7 : Math.max(12, Math.min(22, 5 + (this.lastLen || 0) / 9));
    if (best && (since >= gap || (best.pri >= 3 && since >= 6))) return this.emit(best, t, rt);
    if (!best && !this.ended && !this.stop && !this.finished && this.prev && this.moved && t >= this.nextFill && since >= gap && !this.connLost && now >= (this.info.race?.start || 0)) {
      const tx = this.filler(t);
      if (tx) return this.emit({ key: 'color', pri: 0, text: tx }, t, rt);
    }
    return null;
  }
  emit(q, t, rt) {
    this.queue = this.queue.filter((o) => o !== q);
    if (q.text === this.lastText) return null;
    this.lastEmit = rt; this.lastLen = q.text.length + (q.tail || '').length; this.lastText = q.text; this.lastKey = q.key;
    this.nextFill = t + (75 + this.rand() * 55) * (this.rate > 1 ? Math.sqrt(this.rate) : 1);
    // Dos voces: quien NARRA lo que pasa (n) y quien lo COMENTA con datos y contexto (c)
    const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1), who = /^(color|ritmo|marca|recorrido|desn|animo|bat|calle|estudio)$/.test(q.key) ? 'c' : 'n';
    const parts = [{ who, text: cap(q.text) }];
    if (q.tail) parts.push({ who: 'c', text: cap(q.tail) });
    return { text: parts.map((x) => x.text).join(' '), key: q.key, pri: q.pri, parts };
  }
}

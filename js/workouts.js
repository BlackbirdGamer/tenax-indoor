// Entrenamientos estructurados (modo ERG): biblioteca, lectura de archivos .zwo / .erg / .mrc y reproductor.
// Cada bloque: { dur (s), from, to (fracción del FTP; iguales = constante, distintas = rampa), label, free (sin ERG) }

const S = (min, pct, label) => ({ dur: Math.round(min * 60), from: pct / 100, to: pct / 100, label });
const R = (min, a, b, label) => ({ dur: Math.round(min * 60), from: a / 100, to: b / 100, label });
const rep = (n, ...blocks) => Array.from({ length: n }, (_, i) => blocks.map((b) => ({ ...b, label: `${b.label} ${i + 1}/${n}` }))).flat();
const WARM = [R(8, 45, 70, 'Calentamiento'), S(2, 70, 'Calentamiento')];
const COOL = (min = 8) => [R(min, 60, 40, 'Vuelta a la calma')];

export const LIBRARY = [
  { id: 'activacion', name: 'Activación 30 min', desc: 'Rodaje suave con tres aceleraciones cortas. Para el día antes de una prueba.',
    blocks: [R(8, 45, 65, 'Calentamiento'), S(6, 70, 'Resistencia'), ...rep(3, S(0.5, 120, 'Aceleración'), S(1.5, 60, 'Recupera')), S(4, 70, 'Resistencia'), ...COOL(6)] },
  { id: 'z2-60', name: 'Resistencia Z2 · 60 min', desc: 'Base aeróbica estable en zona 2.',
    blocks: [R(10, 45, 65, 'Calentamiento'), S(45, 68, 'Zona 2'), ...COOL(5)] },
  { id: 'tempo-3x12', name: 'Tempo 3 × 12 min', desc: 'Tres bloques en zona 3 con 4 min de recuperación.',
    blocks: [...WARM, ...rep(3, S(12, 85, 'Tempo'), S(4, 55, 'Recupera')), ...COOL()] },
  { id: 'ss-3x10', name: 'Sweet spot 3 × 10 min', desc: 'Al 90 % del FTP: mucho trabajo útil con fatiga controlada.',
    blocks: [...WARM, ...rep(3, S(10, 90, 'Sweet spot'), S(5, 55, 'Recupera')), ...COOL()] },
  { id: 'umbral-2x20', name: 'Umbral 2 × 20 min', desc: 'El clásico para subir el FTP: dos bloques al 95–100 %.',
    blocks: [...WARM, S(3, 105, 'Apertura'), S(5, 55, 'Recupera'), S(20, 97, 'Umbral 1/2'), S(8, 55, 'Recupera'), S(20, 97, 'Umbral 2/2'), ...COOL()] },
  { id: 'vo2-5x3', name: 'VO2 máx 5 × 3 min', desc: 'Series duras al 118 % con recuperación igual de larga.',
    blocks: [...WARM, ...rep(5, S(3, 118, 'VO2'), S(3, 50, 'Recupera')), ...COOL()] },
  { id: 'micro-30-30', name: 'Micro 30/30 · 2 × 8', desc: 'Dos series de 8 × (30 s al 130 % / 30 s al 50 %).',
    blocks: [...WARM, ...rep(8, S(0.5, 130, 'Fuerte'), S(0.5, 50, 'Suave')), S(6, 55, 'Recupera'), ...rep(8, S(0.5, 130, 'Fuerte'), S(0.5, 50, 'Suave')), ...COOL()] },
  { id: 'test-20', name: 'Test FTP de 20 min', test: 'ftp20', desc: 'Calentamiento con un bloque fuerte para vaciar la chispa y luego 20 min al máximo que puedas sostener, sin ERG: tú marcas el ritmo con los cambios. FTP ≈ 95 % de la media de esos 20 min. Elige una ruta llana.',
    blocks: [R(10, 45, 70, 'Calentamiento'), ...rep(3, S(1, 110, 'Activación'), S(1, 55, 'Recupera')), S(3, 60, 'Recupera'), S(5, 110, 'Bloque fuerte'), S(10, 55, 'Recupera'),
      { dur: 1200, from: 0, to: 0, free: true, testPart: true, label: 'TEST · 20 min al máximo sostenido' }, ...COOL(10)] },
  { id: 'test-8', name: 'Test FTP 2 × 8 min', test: 'ftp8', desc: 'Dos esfuerzos de 8 min al máximo, sin ERG, con 10 min suaves entre ellos. Más llevadero que el de 20 min. FTP ≈ 90 % de la media de los dos. Elige una ruta llana.',
    blocks: [R(10, 45, 70, 'Calentamiento'), ...rep(3, S(1, 110, 'Activación'), S(1, 55, 'Recupera')), S(5, 55, 'Recupera'),
      { dur: 480, from: 0, to: 0, free: true, testPart: true, label: 'TEST 1/2 · 8 min al máximo' }, S(10, 55, 'Recupera'),
      { dur: 480, from: 0, to: 0, free: true, testPart: true, label: 'TEST 2/2 · 8 min al máximo' }, ...COOL(10)] },
  { id: 'rampa', test: 'ramp', name: 'Test de rampa (FTP)', desc: 'Sube 20 W cada minuto hasta que no puedas más; pulsa «Terminar» al rendirte. FTP ≈ 75 % del mejor minuto.',
    ramp: true, blocks: [S(5, 50, 'Calentamiento'), ...Array.from({ length: 30 }, (_, i) => ({ dur: 60, from: 0, to: 0, watts: 100 + i * 20, label: `Rampa ${100 + i * 20} W` }))] },
];

// ---- Archivos ----
// .zwo (Zwift, también lo exportan TrainerRoad, intervals.icu, TrainingPeaks…)
export function parseZwo(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('el archivo .zwo no es XML válido');
  const name = doc.querySelector('name')?.textContent?.trim() || 'Entrenamiento';
  const desc = doc.querySelector('description')?.textContent?.trim() || '';
  const wk = doc.querySelector('workout');
  if (!wk) throw new Error('el archivo no tiene <workout>');
  const num = (el, a, d = 0) => { const v = parseFloat(el.getAttribute(a)); return Number.isFinite(v) ? v : d; };
  const blocks = [];
  for (const el of wk.children) {
    const tag = el.tagName.toLowerCase();
    const dur = num(el, 'Duration');
    if (tag === 'warmup' || tag === 'cooldown' || tag === 'ramp') {
      blocks.push({ dur, from: num(el, 'PowerLow', 0.5), to: num(el, 'PowerHigh', 0.75),
        label: tag === 'warmup' ? 'Calentamiento' : tag === 'cooldown' ? 'Vuelta a la calma' : 'Rampa' });
    } else if (tag === 'steadystate') {
      const p = num(el, 'Power', (num(el, 'PowerLow', 0.6) + num(el, 'PowerHigh', 0.6)) / 2);
      blocks.push({ dur, from: p, to: p, label: 'Bloque' });
    } else if (tag === 'intervalst') {
      const n = Math.max(1, Math.round(num(el, 'Repeat', 1)));
      const on = num(el, 'OnPower', num(el, 'PowerOnHigh', 1)), off = num(el, 'OffPower', num(el, 'PowerOffLow', 0.5));
      for (let i = 0; i < n; i++) {
        blocks.push({ dur: num(el, 'OnDuration'), from: on, to: on, label: `Serie ${i + 1}/${n}` });
        blocks.push({ dur: num(el, 'OffDuration'), from: off, to: off, label: `Recupera ${i + 1}/${n}` });
      }
    } else if (tag === 'freeride' || tag === 'maxeffort') {
      blocks.push({ dur, from: 0, to: 0, free: true, label: tag === 'maxeffort' ? 'Esfuerzo máximo (libre)' : 'Libre (pendiente de la ruta)' });
    }
  }
  const ok = blocks.filter((b) => b.dur > 0);
  if (!ok.length) throw new Error('el entrenamiento no tiene bloques');
  return { id: 'f-' + Date.now(), name, desc, blocks: ok, custom: true };
}

// .erg (vatios) y .mrc (% del FTP): [COURSE DATA] minutos y valor por línea; cada par de puntos es un tramo
export function parseErgMrc(text, ftp) {
  const isMrc = /PERCENT/i.test(text) || /\.mrc/i.test(text);
  const name = (text.match(/DESCRIPTION\s*=\s*(.+)/i)?.[1] || text.match(/FILE NAME\s*=\s*(.+)/i)?.[1] || 'Entrenamiento').trim();
  const data = text.split(/\[COURSE DATA\]/i)[1]?.split(/\[END COURSE DATA\]/i)[0];
  if (!data) throw new Error('no hay [COURSE DATA]');
  const pts = data.trim().split(/\r?\n/).map((l) => l.trim().split(/\s+/).map(Number)).filter((p) => p.length >= 2 && p.every(Number.isFinite));
  const blocks = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const dur = (pts[i + 1][0] - pts[i][0]) * 60;
    if (dur <= 0) continue;
    const f = (v) => (isMrc ? v / 100 : v / ftp);
    blocks.push({ dur, from: f(pts[i][1]), to: f(pts[i + 1][1]), label: 'Bloque' });
  }
  if (!blocks.length) throw new Error('el entrenamiento no tiene bloques');
  return { id: 'f-' + Date.now(), name, desc: '', blocks, custom: true };
}

export function parseWorkoutFile(name, text, ftp) {
  if (/\.zwo$/i.test(name) || /<workout_file/i.test(text)) return parseZwo(text);
  return parseErgMrc(text, ftp);
}

// ---- Cálculos ----
export const totalTime = (w) => w.blocks.reduce((s, b) => s + b.dur, 0);
// Vatios objetivo de un bloque en un instante (0..dur)
export function blockWatts(b, t, ftp) {
  if (b.watts) return b.watts;
  return Math.round((b.from + (b.to - b.from) * Math.min(1, Math.max(0, t / Math.max(1, b.dur)))) * ftp);
}
export function estimateTss(w) {
  // TSS ≈ Σ IF² · horas · 100, con NP aproximada por la media cuártica
  let s4 = 0, T = 0;
  for (const b of w.blocks) {
    if (b.free) continue;
    const n = Math.max(1, Math.round(b.dur / 15));
    for (let i = 0; i < n; i++) { const p = b.watts ? b.watts / 250 : b.from + (b.to - b.from) * ((i + 0.5) / n); s4 += p ** 4 * (b.dur / n); }
    T += b.dur;
  }
  if (!T) return 0;
  const IF = (s4 / T) ** 0.25;
  return Math.round(IF * IF * (T / 3600) * 100);
}

// Dibuja el perfil del entrenamiento (barras coloreadas por zona) y, si se da, el punto actual
export function drawWorkout(canvas, w, ftp, zoneColor, at = null) {
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth || 300, H = canvas.clientHeight || 80;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const T = totalTime(w);
  let maxP = 1.3;
  for (const b of w.blocks) maxP = Math.max(maxP, b.watts ? b.watts / ftp : Math.max(b.from, b.to));
  const y = (p) => H - (p / (maxP * 1.05)) * (H - 4);
  let t = 0;
  for (const b of w.blocks) {
    const x0 = (t / T) * W, x1 = ((t + b.dur) / T) * W;
    const p0 = b.free ? 0.55 : b.watts ? b.watts / ftp : b.from, p1 = b.free ? 0.55 : b.watts ? b.watts / ftp : b.to;
    ctx.fillStyle = b.free ? 'rgba(160,160,160,.55)' : zoneColor(((p0 + p1) / 2) * ftp);
    ctx.globalAlpha = at != null && t + b.dur <= at ? 0.45 : 1;
    ctx.beginPath(); ctx.moveTo(x0, H); ctx.lineTo(x0, y(p0)); ctx.lineTo(x1, y(p1)); ctx.lineTo(x1, H); ctx.closePath(); ctx.fill();
    t += b.dur;
  }
  ctx.globalAlpha = 1;
  // línea del FTP
  ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, y(1)); ctx.lineTo(W, y(1)); ctx.stroke(); ctx.setLineDash([]);
  if (at != null) {
    const x = (Math.min(at, T) / T) * W;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
}

// ---- Reproductor ----
// Lleva el tiempo del entrenamiento y dice en cada momento el bloque y los vatios objetivo.
export class WorkoutPlayer {
  constructor(w, ftp) {
    this.w = w; this.ftp = ftp;
    this.t = 0; // segundos transcurridos
    this.bias = 1; // intensidad (botones − / +)
    this.done = false;
    this.starts = [];
    let s = 0;
    for (const b of w.blocks) { this.starts.push(s); s += b.dur; }
    this.total = s;
  }
  get index() {
    let i = 0;
    while (i + 1 < this.starts.length && this.t >= this.starts[i + 1]) i++;
    return i;
  }
  get block() { return this.w.blocks[this.index]; }
  get next() { return this.w.blocks[this.index + 1] || null; }
  get blockLeft() { const i = this.index; return this.starts[i] + this.w.blocks[i].dur - this.t; }
  get free() { return !!this.block?.free; }
  get target() {
    const i = this.index, b = this.w.blocks[i];
    if (!b || b.free) return null;
    return Math.round(blockWatts(b, this.t - this.starts[i], this.ftp) * (b.watts ? 1 : this.bias));
  }
  nextTarget() { const b = this.next; return b && !b.free ? Math.round(blockWatts(b, 0, this.ftp) * (b.watts ? 1 : this.bias)) : null; }
  tick(dt) {
    if (this.done) return;
    this.t += dt;
    if (this.t >= this.total) { this.t = this.total; this.done = true; }
  }
  skip() {
    const i = this.index;
    if (i + 1 < this.starts.length) this.t = this.starts[i + 1]; else { this.t = this.total; this.done = true; }
  }
  nudge(d) { this.bias = Math.max(0.5, Math.min(1.5, Math.round((this.bias + d) * 100) / 100)); }
}

// ---- Biblioteca libre (Domestique Library, Apache 2.0): workouts/lib/<categoría>.json ----
const LIB_BASE = 'workouts/lib/';
let libIndex = null;
const libCache = {};
export async function libraryIndex(ver) {
  if (!libIndex) libIndex = await (await fetch(`${LIB_BASE}index.json?v=${ver}`)).json();
  return libIndex;
}
// Nombre del bloque según su intensidad (y si es la rampa de entrada o de salida)
function blockLabel(b, i, n) {
  const a = b[1], c = b[2];
  if (i === 0 && c > a) return 'Calentamiento';
  if (i === n - 1 && c < a) return 'Vuelta a la calma';
  const p = (a + c) / 200;
  return p >= 1.5 ? 'Sprint' : p > 1.2 ? 'Anaeróbico' : p >= 1.06 ? 'VO2' : p >= 0.95 ? 'Umbral' : p >= 0.88 ? 'Sweet spot' : p >= 0.76 ? 'Tempo' : p > 0.6 ? 'Zona 2' : 'Recupera';
}
export async function libraryCategory(id, ver) {
  if (libCache[id]) return libCache[id];
  const idx = await libraryIndex(ver);
  const cat = idx.categories.find((c) => c.id === id);
  const raw = await (await fetch(`${LIB_BASE}${id}.json?v=${ver}`)).json();
  libCache[id] = raw.map((w) => ({
    id: 'd-' + w.i, name: `${cat.name} · ${w.n}`, short: w.n, cat: id, desc: cat.desc, lib: true, tss: w.s,
    blocks: w.b.map((b, i) => ({ dur: b[0], from: b[1] / 100, to: b[2] / 100, label: blockLabel(b, i, w.b.length) })),
  }));
  return libCache[id];
}

// Toda la biblioteca libre de una vez (para las vistas por objetivo y el buscador)
export async function libraryAll(ver) {
  const idx = await libraryIndex(ver);
  return (await Promise.all(idx.categories.map((c) => libraryCategory(c.id, ver)))).flat();
}

// Intensidad media (IF) y dureza de 1 a 5, para ordenar y para la vista «Para empezar»
export function workoutIF(w) {
  const t = totalTime(w);
  const tss = w.tss ?? estimateTss(w);
  return t && tss ? Math.sqrt((tss * 36) / t) : 0;
}
export function difficulty(w) {
  if (w.test) return 5;
  const IF = workoutIF(w), tph = (w.tss ?? estimateTss(w)) / Math.max(0.25, totalTime(w) / 3600);
  const score = IF * 6 + tph / 25;
  return score < 5.2 ? 1 : score < 6.3 ? 2 : score < 7.4 ? 3 : score < 8.6 ? 4 : 5;
}

// ---- Cumplimiento por bloque (estrellas, como en otras apps) ----
// ★★★ si pasaste el 90 % del bloque a ±10 % del objetivo, ★★ el 75 %, ★ el 50 %
export function blockStars(inT, tot) {
  if (tot < 5) return null;
  const r = inT / tot;
  return r >= 0.9 ? 3 : r >= 0.75 ? 2 : r >= 0.5 ? 1 : 0;
}
WorkoutPlayer.prototype.record = function (power, dt) {
  const tgt = this.target;
  if (tgt == null || this.done) return;
  const i = this.index;
  this.comp ||= {};
  const c = (this.comp[i] ||= { inT: 0, tot: 0 });
  c.tot += dt;
  if (Math.abs(power - tgt) <= tgt * 0.1) c.inT += dt;
};
// Bloques libres de un test: se guarda la potencia media de cada uno
WorkoutPlayer.prototype.recordFree = function (power, dt) {
  const b = this.block;
  if (!b?.testPart || this.done) return;
  this.testP ||= {};
  const c = (this.testP[this.index] ||= { sum: 0, t: 0 });
  c.sum += power * dt; c.t += dt;
};
// Resultado del test: FTP estimado, o null si no se ha hecho la parte del test entera
WorkoutPlayer.prototype.testResult = function () {
  const parts = this.w.blocks.map((b, i) => (b.testPart ? { b, c: this.testP?.[i] } : null)).filter(Boolean);
  if (!parts.length || parts.some((p) => !p.c || p.c.t < p.b.dur * 0.9)) return null;
  const avg = parts.reduce((s, p) => s + p.c.sum, 0) / parts.reduce((s, p) => s + p.c.t, 0);
  return { avg: Math.round(avg), ftp: Math.round(avg * (this.w.test === 'ftp8' ? 0.9 : 0.95)) };
};
WorkoutPlayer.prototype.summary = function () {
  let stars = 0, max = 0, perfect = 0, n = 0;
  for (const c of Object.values(this.comp || {})) {
    const s = blockStars(c.inT, c.tot);
    if (s == null) continue;
    n++; stars += s; max += 3; if (s === 3) perfect++;
  }
  return { stars, max, perfect, n };
};

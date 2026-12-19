// Pantalla «Comprobar el rodillo»: datos en directo, órdenes enviadas con su confirmación y pruebas automáticas.
import { log, logText, prevLogText } from './ble.js?v=217';

const REPORT_KEY = 'rodillo3d.trainerreport';

const $ = (id) => document.getElementById(id);
const f1 = (x) => (x == null || !Number.isFinite(x) ? '–' : x.toLocaleString('es-ES', { maximumFractionDigits: 1 }));
const f0 = (x) => (x == null || !Number.isFinite(x) ? '–' : Math.round(x).toLocaleString('es-ES'));
const tgtText = (t) => (!t ? '–' : t.kind === 'erg' ? `ERG ${t.watts} W` : t.kind === 'res' ? `freno al ${t.pct} % (nivel ${t.level})` : `pendiente ${t.grade.toFixed(1).replace('.', ',')} %`);
const NAME = { sim: 'de pendiente', erg: 'ERG', res: 'del freno' };
const UNIT = { sim: '%', erg: 'W', res: '% de freno' };
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);

export class TrainerDiag {
  constructor(trainer, { toast, onConnect, version }) {
    this.tr = trainer; this.toast = toast; this.version = version;
    this.samples = []; // { t, power, cadence, target }
    this.test = null;
    this.report = [];
    $('dg-connect').onclick = onConnect;
    for (const b of document.querySelectorAll('[data-dg-grade]')) b.onclick = () => this.manual({ kind: 'sim', grade: Number(b.dataset.dgGrade) });
    $('dg-erg').onclick = () => this.manual({ kind: 'erg', watts: Number($('dg-watts').value) || 0 });
    $('dg-test-sim').onclick = () => this.runTest('sim');
    $('dg-test-erg').onclick = () => this.runTest('erg');
    if ($('dg-test-res')) $('dg-test-res').onclick = () => this.runTest('res');
    $('dg-test-stop').onclick = () => this.stopTest('Prueba parada.');
    $('dg-copy').onclick = () => this.copy();
    // Informe de la vez anterior (se guarda solo mientras el rodillo está conectado, cada 10 s y al cerrar la página)
    try { this.prev = JSON.parse(localStorage.getItem(REPORT_KEY) || 'null'); } catch { this.prev = null; }
    const pb = $('dg-copy-prev');
    if (pb) {
      if (this.prev?.text) {
        pb.hidden = false;
        pb.textContent = `Copiar informe de la sesión anterior (${this.prev.when})`;
        pb.onclick = () => this.share(`${this.prev.text}\n\n--- Registro Bluetooth de esa sesión ---\n${prevLogText()}`);
      } else pb.hidden = true;
    }
    this._used = false;
    trainer.addEventListener('connected', () => { this._used = true; });
    setInterval(() => this.save(), 10000);
    addEventListener('pagehide', () => this.save());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.save(); });
    trainer.addEventListener('data', (e) => {
      if (!this.active) return;
      const d = e.detail;
      if (d.power === undefined && d.cadence === undefined) return;
      const t = this.tr.target;
      this.samples.push({ t: performance.now(), power: this.tr.diag.power, cadence: this.tr.diag.cadence, res: this.tr.diag.resistance,
        goal: t ? (t.kind === 'erg' ? t.watts : t.grade) : null, kind: t?.kind });
      const cut = performance.now() - 180000;
      while (this.samples.length && this.samples[0].t < cut) this.samples.shift();
    });
  }

  show() {
    this.active = true;
    clearInterval(this.timer);
    this.timer = setInterval(() => this.render(), 250);
    this.render();
  }
  hide() {
    this.active = false;
    clearInterval(this.timer);
    if (this.test) this.stopTest('Prueba parada al salir.');
  }

  manual(t) {
    if (!this.tr.connected) return this.toast('Conecta primero el rodillo');
    if (!this.tr.hasControl) return this.toast('El rodillo no ha dado el control a la app (mira el registro Bluetooth)');
    this.tr._sentKey = null;
    if (t.kind === 'erg') this.tr.setTargetPower(t.watts); else this.tr.setSimulation(t.grade);
    log(`Prueba manual: ${tgtText(t)}`);
  }

  render() {
    const tr = this.tr, d = tr.diag, now = performance.now();
    const on = tr.connected;
    $('dg-connect').textContent = on ? 'Desconectar rodillo' : 'Conectar rodillo';
    $('dg-state').textContent = !on ? 'Sin conectar' :
      `${tr.name} · ${tr.mode === 'ftms' ? 'FTMS' : 'solo potencia'} · ${tr.hasControl ? 'la app controla la dureza' : 'sin control de la dureza'}`;
    $('dg-state').classList.toggle('ok', on && tr.hasControl);
    const age = d.lastPacketAt ? now - d.lastPacketAt : null;
    const fresh = on && age != null && age < 2500;
    const kpi = (label, value, unit = '', note = '', cls = '') => `<div class="kpi ${cls}"><span>${label}</span><b>${value}</b><i>${unit}</i>${note ? `<small>${note}</small>` : ''}</div>`;
    const feat = tr.features;
    $('dg-live').innerHTML =
      kpi('Potencia del rodillo', fresh ? f0(d.power) : '–', 'W', 'medida por el propio rodillo') +
      kpi('Cadencia', fresh ? f0(d.cadence) : '–', 'rpm') +
      kpi('Velocidad del rodillo', fresh ? f1(d.speed) : '–', 'km/h') +
      kpi('Datos por segundo', on ? f1(tr.dataHz) : '–', 'Hz', age == null ? 'aún no ha llegado nada' : `último hace ${f1(age / 1000)} s`, on && !fresh ? 'bad' : '') +
      kpi('Funciones', feat ? `${feat.sim ? 'Pend.' : ''}${feat.sim && feat.erg ? ' · ' : ''}${feat.erg ? 'ERG' : ''}` || '–' : '?', '', feat ? (tr.powerRange ? `ERG de ${tr.powerRange.min} a ${tr.powerRange.max} W` : 'según el rodillo') : 'el rodillo no las publica') +
      kpi('Cortes', f0(d.disconnects), '', `${f0(d.reconnects)} reconexiones · ${f0(d.controlLost)} pérdidas de control`, d.disconnects ? 'warn' : '');
    const lat = d.ackSamples;
    const pending = d.sent && (!d.acked || d.sentAt > d.ackAt) && now - d.sentAt > 1500;
    $('dg-cmd').innerHTML =
      `<div><span>Última orden</span><b>${tgtText(d.sent)}</b><small>${d.sentAt ? `hace ${f1((now - d.sentAt) / 1000)} s` : ''}</small></div>` +
      `<div class="${pending ? 'bad' : d.acked ? 'ok' : ''}"><span>Confirmada por el rodillo</span><b>${pending ? 'SIN CONFIRMAR' : tgtText(d.acked)}</b><small>${d.ackMs != null ? `tardó ${d.ackMs} ms` : ''}</small></div>` +
      `<div><span>Tiempo de confirmación</span><b>${lat.length ? `${f0(avg(lat))} ms` : '–'}</b><small>${lat.length ? `máx. ${f0(Math.max(...lat))} ms en ${lat.length} órdenes` : ''}</small></div>` +
      `<div class="${d.rejected || d.timeouts ? 'warn' : ''}"><span>Rechazadas / sin respuesta</span><b>${d.rejected} / ${d.timeouts}</b><small>${d.status ? 'rodillo: ' + d.status : ''}</small></div>`;
    if (this.test) this.tickTest(now);
    this.drawChart();
  }

  // ---- Pruebas automáticas ----
  btns(dis) { for (const id of ['dg-test-sim', 'dg-test-erg', 'dg-test-res']) if ($(id)) $(id).disabled = dis; }
  runTest(kind) {
    if (this.test) return; // ya hay una en marcha
    if (!this.tr.connected || !this.tr.hasControl) return this.toast('Conecta el rodillo (con control de la dureza) antes de la prueba');
    const steps = kind === 'sim'
      ? [{ v: 0, s: 30 }, { v: 4, s: 30 }, { v: 8, s: 30 }, { v: 0, s: 20 }]
      : kind === 'res' ? [{ v: 10, s: 25 }, { v: 40, s: 25 }, { v: 70, s: 25 }]
      : [{ v: 120, s: 30 }, { v: 200, s: 30 }, { v: 150, s: 30 }];
    this.test = { kind, steps, i: -1, t0: 0, results: [], begin: performance.now() };
    $('dg-test-stop').hidden = false;
    this.btns(true);
    log(`Prueba ${NAME[kind]}: empieza`);
    this.nextStep(performance.now());
  }
  nextStep(now) {
    const T = this.test;
    if (T.i >= 0) this.closeStep(now);
    T.i++;
    if (T.i >= T.steps.length) return this.finishTest();
    const st = T.steps[T.i];
    T.t0 = now;
    st.sentAt = now; st.ackAt = null;
    this.tr._sentKey = null; // que se envíe aunque ya fuera el objetivo actual
    if (T.kind === 'sim') this.tr.setSimulation(st.v); else if (T.kind === 'res') this.tr.setResistance(st.v); else this.tr.setTargetPower(st.v);
    const onAck = () => { if (!st.ackAt) st.ackAt = performance.now(); };
    this.tr.addEventListener('ack', onAck, { once: true });
  }
  // Media de los últimos 15 s del escalón (el rodillo ya se ha asentado) y tiempo hasta que la potencia responde
  closeStep(now) {
    const T = this.test, st = T.steps[T.i];
    // Solo cuenta mientras se pedalea (cadencia > 30 rpm): parar un momento no estropea la media
    const win = this.samples.filter((x) => x.t > now - 15000 && x.t <= now && x.cadence > 30);
    st.power = avg(win.map((x) => x.power).filter(Number.isFinite));
    st.cadence = avg(win.map((x) => x.cadence).filter(Number.isFinite));
    st.res = avg(win.map((x) => x.res).filter(Number.isFinite));
    st.wpr = st.power != null && st.cadence ? st.power / st.cadence : null; // vatios por rpm: como la fuerza en el pedal
    st.ackMs = st.ackAt ? Math.round(st.ackAt - st.sentAt) : null;
    const prev = T.steps[T.i - 1];
    if (prev?.power != null && st.power != null && Math.abs(st.power - prev.power) > Math.max(15, prev.power * 0.1)) {
      // respuesta: primer momento en que la potencia (media de 2 s) ha recorrido la mitad del salto
      const half = prev.power + (st.power - prev.power) / 2;
      const up = st.power > prev.power;
      const inStep = this.samples.filter((x) => x.t >= st.sentAt && x.t <= now && x.cadence > 30);
      for (const x of inStep) {
        const m = avg(inStep.filter((y) => y.t <= x.t && y.t > x.t - 2000).map((y) => y.power).filter(Number.isFinite));
        if (m != null && (up ? m >= half : m <= half)) { st.respMs = Math.round(x.t - st.sentAt); break; }
      }
    }
  }
  tickTest(now) {
    const T = this.test, st = T.steps[T.i];
    const left = Math.max(0, st.s - (now - T.t0) / 1000);
    const unit = UNIT[T.kind];
    $('dg-test').innerHTML = `<b>Escalón ${T.i + 1} de ${T.steps.length}: ${st.v} ${unit}</b> · quedan ${Math.ceil(left)} s` +
      (T.kind === 'erg' ? ' · pedalea a la cadencia que quieras' : ' · mantén la cadencia (unas 80 rpm) y no cambies de marcha');
    if (left <= 0) this.nextStep(now);
  }
  stopTest(msg) {
    if (!this.test) return;
    this.test = null;
    $('dg-test').textContent = msg;
    $('dg-test-stop').hidden = true;
    this.btns(false);
    this.tr.setSimulation(0);
  }
  finishTest() {
    const T = this.test;
    this.test = null;
    $('dg-test-stop').hidden = true;
    this.btns(false);
    this.tr.setSimulation(0);
    const unit = UNIT[T.kind];
    const hasRes = T.steps.some((s) => s.res != null);
    const rows = T.steps.map((s) =>
      `<tr><td>${s.v} ${unit}</td><td>${f0(s.power)} W</td><td>${f0(s.cadence)} rpm</td><td>${f1(s.wpr)}</td>${hasRes ? `<td>${f1(s.res)}</td>` : ''}<td>${s.ackMs != null ? s.ackMs + ' ms' : 'sin confirmar'}</td><td>${s.respMs != null ? f1(s.respMs / 1000) + ' s' : '–'}</td></tr>`).join('');
    let verdict = '', ok = true;
    const S = T.steps;
    const cads = S.slice(0, 3).map((s) => s.cadence).filter(Number.isFinite);
    const cadVar = cads.length ? Math.max(...cads) - Math.min(...cads) : 0;
    // Nivel de resistencia que dice el propio rodillo: si cambia con las órdenes, el freno se mueve
    const resMoves = hasRes && S[0].res != null && S[2]?.res != null && Math.abs(S[2].res - S[0].res) >= 1;
    if (S.some((s) => s.power == null)) { ok = false; verdict = 'No llegaron datos de potencia suficientes (o pedaleaste por debajo de 30 rpm en algún escalón).'; }
    else if (S.some((s) => s.ackMs == null)) { ok = false; verdict = 'El rodillo no confirmó alguna orden: revisa el registro Bluetooth.'; }
    else if (T.kind === 'sim' || T.kind === 'res') {
      // Con la misma marcha, más dureza = más vatios por cada rpm (la fuerza en el pedal). Así no engaña una cadencia distinta.
      const r1 = S[1].wpr / Math.max(0.1, S[0].wpr), r2 = S[2].wpr / Math.max(0.1, S[1].wpr);
      ok = r1 > 1.12 && r2 > 1.08;
      const what = T.kind === 'sim' ? 'la pendiente' : 'el freno';
      verdict = ok
        ? `El rodillo obedece ${what}: la fuerza en el pedal (vatios por rpm) sube un ${f0((r1 - 1) * 100)} % y luego otro ${f0((r2 - 1) * 100)} %.`
        : `La fuerza en el pedal apenas cambia con ${what} (${f0((r1 - 1) * 100)} % y ${f0((r2 - 1) * 100)} %): el rodillo confirma las órdenes pero no está endureciendo.`;
      if (!ok && hasRes) verdict += resMoves ? ' Su nivel de resistencia sí cambia, así que el freno se mueve pero muy poco.' : ' Además, el nivel de resistencia que dice el propio rodillo no cambia.';
      if (!ok && T.kind === 'sim') verdict += ' Haz la «Prueba del freno» y la «Prueba ERG» para saber si es la pendiente o el freno.';
      if (cadVar > 10) verdict += ` Ojo: tu cadencia varió ${f0(cadVar)} rpm entre escalones; el cálculo lo compensa, pero repítela más constante si no cuadra.`;
    } else {
      const errs = S.map((s) => Math.abs(s.power - s.v) / s.v);
      ok = errs.every((e) => e <= 0.05);
      verdict = ok
        ? `El ERG funciona: el rodillo clava los vatios pedidos (error máximo ${f1(Math.max(...errs) * 100)} %).`
        : `El ERG no llega a los vatios pedidos (error máximo ${f1(Math.max(...errs) * 100)} %). Si el error está solo en el primer escalón, puede ser que aún se estuviera asentando.`;
    }
    $('dg-test').innerHTML = `<p class="${ok ? 'ok' : 'bad'}"><b>${ok ? '✓' : '✗'} ${verdict}</b></p>` +
      `<table class="dg-tab"><tr><th>Pedido</th><th>Potencia</th><th>Cadencia</th><th>W por rpm</th>${hasRes ? '<th>Nivel del rodillo</th>' : ''}<th>Confirmación</th><th>Respuesta del freno</th></tr>${rows}</table>` +
      '<p class="mut small">Potencia y cadencia: media de los últimos 15 s de cada escalón pedaleando. «W por rpm»: fuerza en el pedal; con la misma marcha debe subir al endurecer. «Respuesta del freno»: tiempo hasta que la potencia hizo la mitad del cambio.</p>';
    const plain = T.steps.map((s) => `${s.v} ${unit}: ${f0(s.power)} W, ${f0(s.cadence)} rpm, ${f1(s.wpr)} W/rpm, nivel ${f1(s.res)}, confirmación ${s.ackMs ?? '–'} ms, respuesta ${s.respMs != null ? f1(s.respMs / 1000) + ' s' : '–'}`).join('\n');
    this.report.push(`Prueba ${NAME[T.kind]}: ${ok ? 'BIEN' : 'MAL'} · ${verdict}\n${plain}`);
    log(`Prueba ${T.kind}: ${ok ? 'bien' : 'mal'} · ${verdict}`);
  }

  drawChart() {
    const c = $('dg-chart');
    if (!c || !c.clientWidth) return;
    const dpr = devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight;
    c.width = W * dpr; c.height = H * dpr;
    const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#1d2110'; ctx.fillRect(0, 0, W, H);
    const now = performance.now(), span = 120000;
    const pts = this.samples.filter((x) => x.t > now - span);
    const maxP = Math.max(200, ...pts.map((x) => x.power || 0)) * 1.1;
    const X = (t) => W - ((now - t) / span) * W, Y = (p) => H - (p / maxP) * (H - 10);
    ctx.font = '11px Inter, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.fillText('últimos 2 min · blanco: potencia · naranja: objetivo ERG / pendiente×20', 8, 14);
    const line = (key, color, scale = 1) => {
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
      let on = false;
      for (const x of pts) {
        const v = x[key];
        if (v == null) { on = false; continue; }
        const y = Y(key === 'goal' && x.kind === 'sim' ? v * 20 : v * scale);
        if (on) ctx.lineTo(X(x.t), y); else { ctx.moveTo(X(x.t), y); on = true; }
      }
      ctx.stroke();
    };
    line('goal', '#f28c28');
    line('power', '#fff');
  }

  save() {
    if (!this._used) return; // en esta sesión no se ha conectado el rodillo: se conserva el informe anterior
    try {
      localStorage.setItem(REPORT_KEY, JSON.stringify({
        when: new Date().toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
        text: this.reportText(),
      }));
    } catch { /* sin almacenamiento */ }
  }

  reportText() {
    const tr = this.tr, d = tr.diag;
    const secs = d.firstPacketAt ? (d.lastPacketAt - d.firstPacketAt) / 1000 : 0;
    const pct = (n) => (d.packets ? `${f0((n / d.packets) * 100)} %` : '–');
    return [
      `TENAX Indoor ${this.version} · informe del rodillo · ${new Date().toLocaleString('es-ES')}`,
      `Navegador: ${navigator.userAgent}`,
      `Rodillo: ${tr.connected ? tr.name : `sin conectar ahora (${tr.device?.name || '-'})`} · ${tr.mode || '-'} · control: ${tr.hasControl ? 'sí' : 'no'}`,
      `Funciones: ${tr.features ? JSON.stringify(tr.features) : 'no publicadas'} · rango ERG: ${tr.powerRange ? `${tr.powerRange.min}-${tr.powerRange.max} W` : '-'}`,
      `Datos ahora: ${f1(tr.dataHz)} Hz · potencia ${f0(d.power)} W · cadencia ${f0(d.cadence)} rpm · velocidad ${f1(d.speed)} km/h · nivel de resistencia ${f1(d.resistance)}${tr.resRange ? ` (rango ${tr.resRange.min}–${tr.resRange.max})` : ''}`,
      `Toda la conexión: ${d.packets} paquetes en ${Math.floor(secs / 60)} min ${Math.floor(secs % 60)} s · con potencia ${pct(d.withPower)} (máx ${f0(d.maxPower)} W, media pedaleando ${d.withPower ? f0(d.sumPower / d.withPower) : '–'} W) · con cadencia ${pct(d.withCadence)} (máx ${f0(d.maxCadence)} rpm) · con velocidad ${pct(d.withSpeed)} (máx ${f1(d.maxSpeed)} km/h)`,
      `Huecos sin datos de más de 3 s: ${d.gaps} · hueco máximo ${f1(d.maxGapMs / 1000)} s`,
      `Órdenes: última ${tgtText(d.sent)} · confirmada ${tgtText(d.acked)} · enviadas ${d.sentCount} · confirmadas ${d.ackCount} · confirmación media ${f0(avg(d.ackSamples))} ms en las últimas ${d.ackSamples.length} (máx ${d.ackSamples.length ? f0(Math.max(...d.ackSamples)) : '–'} ms) · rechazadas ${d.rejected} · sin respuesta ${d.timeouts}`,
      `Cortes: ${d.disconnects} · reconexiones ${d.reconnects} · pérdidas de control ${d.controlLost} · último estado: ${d.status || '-'}`,
      ...this.report,
    ].join('\n');
  }

  async copy() {
    return this.share([this.reportText(), '', '--- Registro Bluetooth ---', logText()].join('\n'));
  }

  async share(txt) {
    try { await navigator.clipboard.writeText(txt); this.toast('Informe copiado: pégalo en el chat'); return; } catch { /* compartir */ }
    try { if (navigator.share) { await navigator.share({ title: 'Informe del rodillo', text: txt }); return; } } catch { /* nada */ }
    this.toast('No se pudo copiar; usa «Copiar registro» en Configuración');
  }
}

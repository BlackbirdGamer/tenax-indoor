// Conexión Bluetooth (Web Bluetooth): rodillo FTMS / potenciómetro y pulsómetro o reloj.
// Con registro visible, reintentos y reconexión automática (iPad/Bluefy y Windows fallan a veces al primer intento).

const FTMS = 0x1826;
const INDOOR_BIKE_DATA = 0x2ad2;
const FTMS_CONTROL_POINT = 0x2ad9;
const CYCLING_POWER = 0x1818;
const CP_MEASUREMENT = 0x2a63;
const CSC = 0x1816;
const HEART_RATE = 0x180d;
const HR_MEASUREMENT = 0x2a37;

export const bleSupported = () => typeof navigator !== 'undefined' && !!navigator.bluetooth;

// ---- Registro visible en pantalla ----
export const bleLog = new EventTarget();
const lines = [];
// El registro se guarda en el navegador: si se cierra o recarga la página, el de la vez anterior sigue disponible
const LOG_KEY = 'rodillo3d.blelog';
let prevLog = '';
try { prevLog = localStorage.getItem(LOG_KEY) || ''; } catch { /* sin almacenamiento */ }
let saveTimer = null, bleUsed = false;
function saveLog() {
  saveTimer = null;
  try { localStorage.setItem(LOG_KEY, `${new Date().toLocaleDateString('es-ES')}\n${lines.join('\n')}`); } catch { /* lleno o bloqueado */ }
}
export function log(msg) {
  const t = new Date().toLocaleTimeString('es-ES');
  const line = `${t}  ${msg}`;
  lines.push(line);
  if (lines.length > 400) lines.shift();
  console.log('[BLE]', msg);
  bleLog.dispatchEvent(new CustomEvent('line', { detail: line }));
  // Solo se guarda (y sustituye al anterior) cuando en esta sesión se ha usado el Bluetooth de verdad
  if (/^(Rodillo|Pulso)/.test(msg)) bleUsed = true;
  if (bleUsed && !saveTimer) saveTimer = setTimeout(saveLog, 1500);
}
export const logText = () => lines.join('\n');
// Registro de la vez anterior que se abrió la app (primera línea: fecha)
export const prevLogText = () => prevLog;
// Bluefy (iPad) a veces lanza cadenas u objetos sin name/message
export function errText(e) {
  if (e == null) return 'error desconocido';
  if (typeof e === 'string') return e;
  if (typeof e === 'number' || e instanceof Number) return `código ${Number(e)}`;
  const name = e.name || e.constructor?.name || 'Error';
  let msg = e.message;
  if (!msg) { try { msg = JSON.stringify(e); } catch { msg = String(e); } }
  if (!msg || msg === '{}') msg = String(e);
  return `${name}: ${msg}`;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withTimeout = (p, ms, what) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what}: sin respuesta en ${ms / 1000} s`)), ms))]);

async function connectGatt(device, who) {
  let last;
  for (let i = 1; i <= 4; i++) {
    try {
      log(`${who}: conectando (intento ${i})…`);
      const server = await withTimeout(device.gatt.connect(), 10000, 'conexión');
      log(`${who}: conectado a ${device.name || 'dispositivo'}`);
      return server;
    } catch (e) {
      last = e;
      log(`${who}: fallo al conectar · ${errText(e)}`);
      await sleep(800 * i);
    }
  }
  throw last;
}

async function writeChar(ch, bytes) {
  const data = new Uint8Array(bytes);
  if (ch.writeValueWithResponse) return ch.writeValueWithResponse(data);
  return ch.writeValue(data);
}

// Reconexión automática tras una desconexión no pedida: reintenta durante unos 3 minutos (cada vez con más espera, hasta 15 s)
function autoReconnect(dev, who, setup) {
  dev.userClosed = false;
  if (dev.device._rodilloAuto) return; // ya escuchando (mismo dispositivo elegido otra vez)
  dev.device._rodilloAuto = true;
  dev.device.addEventListener('gattserverdisconnected', async () => {
    if (dev.diag) dev.diag.disconnects++;
    dev.dispatchEvent(new Event('disconnected'));
    if (dev.userClosed || dev._reconnecting) return;
    dev._reconnecting = true;
    log(`${who}: desconectado. Reintentando…`);
    const t0 = Date.now();
    try {
      for (let i = 1; Date.now() - t0 < 180000 && !dev.userClosed; i++) {
        await sleep(Math.min(15000, 1000 * i));
        if (dev.device.gatt.connected) return;
        try {
          log(`${who}: reconectando (intento ${i})…`);
          const server = await withTimeout(dev.device.gatt.connect(), 10000, 'conexión');
          await withTimeout(setup(server), 12000, 'preparación');
          log(`${who}: reconectado`);
          dev.dispatchEvent(new Event('connected'));
          return;
        } catch (e) {
          log(`${who}: reconexión ${i} fallida · ${errText(e)}`);
        }
      }
      if (!dev.userClosed) { log(`${who}: no se pudo reconectar. Pulsa conectar otra vez.`); dev.dispatchEvent(new Event('lost')); }
    } finally { dev._reconnecting = false; }
  });
}

// Códigos de respuesta del punto de control FTMS
const CP_RESULT = { 1: 'aceptada', 2: 'no soportada', 3: 'parámetro no válido', 4: 'fallida', 5: 'sin permiso de control' };
const CP_NAME = { 0x00: 'pedir control', 0x01: 'reiniciar', 0x04: 'nivel de resistencia', 0x05: 'potencia objetivo (ERG)', 0x07: 'iniciar', 0x08: 'parar/pausa', 0x11: 'pendiente (simulación)' };
const FEATURE_CHAR = 0x2acc;
const POWER_RANGE = 0x2ad8;
const MACHINE_STATUS = 0x2ada;
const RES_RANGE = 0x2ad6;
const REPEAT_MS = 2000;
const hex = (v) => [...new Uint8Array(v.buffer, v.byteOffset, v.byteLength)].map((b) => b.toString(16).padStart(2, '0')).join(' ');

// Rodillo FTMS: lee potencia, cadencia y velocidad, y manda la pendiente (simulación) o la potencia objetivo (ERG).
// Cada orden espera la confirmación del rodillo (indicación 0x80) y se mide cuánto tarda.
// Solo hay una orden de «objetivo» pendiente: si llega una nueva antes de enviar la anterior, gana la última (sin colas ni retraso acumulado).
export class Trainer extends EventTarget {
  constructor() {
    super();
    this.device = null;
    this.cp = null;
    this.hasControl = false;
    this.mode = null; // 'ftms' | 'power'
    this.lastCrankRevs = null;
    this.lastCrankTime = null;
    this.features = null; // { sim, erg, resistance, power, cadence, speed }
    this.powerRange = null;
    // Objetivo actual: { kind: 'sim', grade } | { kind: 'erg', watts }
    this.target = null;
    this._pendingTarget = null;
    this._busy = false;
    this._waiter = null;
    this._sentKey = null; // último objetivo confirmado por el rodillo
    this._lastSendAt = 0;
    this.diag = this._freshDiag();
    // Aunque nadie cambie el objetivo (p. ej. en las pruebas), se vuelve a mandar cada 2 s
    setInterval(() => { if (this.target && this.connected && this.hasControl && !this._busy) this._setTarget(this.target); }, 1000);
  }

  _freshDiag() {
    return {
      packets: 0, packetTimes: [], lastPacketAt: 0, power: null, cadence: null, speed: null, resistance: null,
      sent: null, sentAt: 0, sentCount: 0, ackCount: 0, acked: null, ackAt: 0, ackMs: null, ackSamples: [], rejected: 0, timeouts: 0,
      reconnects: 0, disconnects: 0, status: '', statusAt: 0, controlLost: 0,
      // Resumen de toda la conexión: cuántos paquetes traían cada dato con valor > 0 y el máximo visto
      withPower: 0, withCadence: 0, withSpeed: 0, maxPower: 0, maxCadence: 0, maxSpeed: 0, sumPower: 0,
      firstPacketAt: 0, gaps: 0, maxGapMs: 0,
    };
  }

  get connected() { return !!this.device?.gatt?.connected; }
  get name() { return this.device?.name || 'Rodillo'; }
  get canErg() { return this.hasControl && (this.features ? this.features.erg !== false : true); }

  async connect(showAll = false) {
    log(`Rodillo: buscando${showAll ? ' (todos los dispositivos)' : ''}…`);
    // Bluefy (iPad) rechaza algunas combinaciones de filtros con «código 2»: se prueban varias, de la más simple a la más amplia
    const options = showAll
      ? [{ acceptAllDevices: true, optionalServices: [FTMS, CYCLING_POWER] }, { acceptAllDevices: true }]
      : [
          { filters: [{ services: [FTMS] }] },
          { filters: [{ namePrefix: 'Zycle' }], optionalServices: [FTMS, CYCLING_POWER] },
          { filters: [{ services: [CYCLING_POWER] }] },
        ];
    let last;
    this.device = null;
    for (const [i, opt] of options.entries()) {
      try {
        this.device = await navigator.bluetooth.requestDevice(opt);
        break;
      } catch (e) {
        last = e;
        log(`Rodillo: búsqueda ${i + 1} rechazada · ${errText(e)}`);
        if (e?.name === 'NotFoundError' && /cancel/i.test(e?.message || '')) throw e; // cancelado por el usuario
      }
    }
    if (!this.device) throw last;
    log(`Rodillo: elegido «${this.device.name || 'sin nombre'}»`);
    this.diag = this._freshDiag();
    const server = await connectGatt(this.device, 'Rodillo');
    await this._setup(server);
    autoReconnect(this, 'Rodillo', (s) => this._setup(s).then(() => { this.diag.reconnects++; }));
    this.dispatchEvent(new Event('connected'));
  }

  async _setup(server) {
    this.hasControl = false;
    this._sentKey = null;
    this._busy = false;
    this._waiter = null;
    this._cmdChain = Promise.resolve();
    let ftms = null;
    try {
      ftms = await server.getPrimaryService(FTMS);
      log('Rodillo: servicio FTMS encontrado');
    } catch (e) {
      log(`Rodillo: sin FTMS · ${errText(e)}`);
    }

    if (ftms) {
      // Qué sabe hacer el rodillo (no todos lo publican: si falla, se prueba igualmente)
      try {
        const f = await (await ftms.getCharacteristic(FEATURE_CHAR)).readValue();
        const m = f.getUint32(0, true), t = f.getUint32(4, true);
        this.features = {
          cadence: !!(m & 0x02), resistanceRead: !!(m & 0x80), power: !!(m & 0x4000),
          resistance: !!(t & 0x04), erg: !!(t & 0x08), sim: !!(t & 0x2000),
        };
        const yes = (b) => (b ? 'sí' : 'no');
        log(`Rodillo: funciones · pendiente ${yes(this.features.sim)} · ERG ${yes(this.features.erg)} · resistencia ${yes(this.features.resistance)} · potencia ${yes(this.features.power)}`);
      } catch (e) { log(`Rodillo: no publica sus funciones (${errText(e)}); se prueban igualmente`); }
      try {
        const r = await (await ftms.getCharacteristic(POWER_RANGE)).readValue();
        this.powerRange = { min: r.getInt16(0, true), max: r.getInt16(2, true), step: r.getUint16(4, true) };
        log(`Rodillo: rango ERG ${this.powerRange.min}–${this.powerRange.max} W`);
      } catch { /* opcional */ }
      try {
        const r = await (await ftms.getCharacteristic(RES_RANGE)).readValue();
        this.resRange = { min: r.getInt16(0, true) / 10, max: r.getInt16(2, true) / 10, step: r.getUint16(4, true) / 10 };
        log(`Rodillo: nivel de resistencia ${this.resRange.min}–${this.resRange.max} (paso ${this.resRange.step})`);
      } catch { /* opcional */ }
      try {
        const data = await ftms.getCharacteristic(INDOOR_BIKE_DATA);
        if (!data._rodilloListener) {
          data.addEventListener('characteristicvaluechanged', (e) => this._onBikeData(e.target.value));
          data._rodilloListener = true;
        }
        await data.startNotifications();
        log('Rodillo: recibiendo datos (potencia, cadencia)');
        this.mode = 'ftms';
      } catch (e) {
        log(`Rodillo: no se pudieron leer los datos FTMS · ${errText(e)}`);
        ftms = null;
      }
    }
    if (ftms) {
      try {
        const st = await ftms.getCharacteristic(MACHINE_STATUS);
        if (!st._rodilloListener) {
          st.addEventListener('characteristicvaluechanged', (e) => this._onStatus(e.target.value));
          st._rodilloListener = true;
        }
        await st.startNotifications();
      } catch { /* opcional: no todos lo tienen */ }
      try {
        this.cp = await ftms.getCharacteristic(FTMS_CONTROL_POINT);
        if (!this.cp._rodilloListener) {
          this.cp.addEventListener('characteristicvaluechanged', (e) => this._onCpResponse(e.target.value));
          this.cp._rodilloListener = true;
        }
        await this.cp.startNotifications();
        await this._requestControl();
      } catch (e) {
        log(`Rodillo: sin control de resistencia · ${errText(e)}`);
      }
      // Tras conectar o reconectar, se vuelve a aplicar lo último que se pidió (pendiente o ERG)
      if (this.hasControl && this.target) this._kick();
      return;
    }

    // Plan B: solo potencia (Cycling Power)
    const cps = await server.getPrimaryService(CYCLING_POWER);
    const m = await cps.getCharacteristic(CP_MEASUREMENT);
    if (!m._rodilloListener) {
      m.addEventListener('characteristicvaluechanged', (e) => this._onCpMeasurement(e.target.value));
      m._rodilloListener = true;
    }
    await m.startNotifications();
    this.mode = 'power';
    log('Rodillo: recibiendo potencia (sin control de pendiente)');
  }

  async _requestControl() {
    const r1 = await this._command([0x00]);
    if (r1 !== 1) throw new Error(`el rodillo no concede el control (${CP_RESULT[r1] || 'código ' + r1})`);
    const r2 = await this._command([0x07]).catch(() => 0); // iniciar: algunos rodillos no lo necesitan
    if (r2 && r2 !== 1) log(`Rodillo: «iniciar» respondió ${CP_RESULT[r2] || r2} (no es grave)`);
    this.hasControl = true;
    log('Rodillo: control concedido, la app manda la resistencia');
  }

  disconnect() { this.userClosed = true; this.device?.gatt?.disconnect(); }

  // Envía una orden y espera la confirmación del rodillo. Devuelve el código de resultado (1 = aceptada).
  _command(bytes, timeoutMs = 2500) {
    // Una orden detrás de otra: el rodillo solo atiende una a la vez
    const run = () => this._commandNow(bytes, timeoutMs);
    const p = (this._cmdChain || Promise.resolve()).then(run, run);
    this._cmdChain = p.catch(() => {});
    return p;
  }
  async _commandNow(bytes, timeoutMs) {
    if (!this.cp) throw new Error('sin punto de control');
    const op = bytes[0];
    const t0 = performance.now();
    const answer = new Promise((resolve) => { this._waiter = { op, resolve }; });
    await writeChar(this.cp, bytes);
    const res = await Promise.race([answer, sleep(timeoutMs).then(() => 0)]);
    this._waiter = null;
    const ms = Math.round(performance.now() - t0);
    if (res === 0) { this.diag.timeouts++; log(`Rodillo: «${CP_NAME[op] || op}» sin confirmación en ${timeoutMs / 1000} s`); return 0; }
    if (res !== 1) { this.diag.rejected++; log(`Rodillo: «${CP_NAME[op] || op}» rechazada · ${CP_RESULT[res] || 'código ' + res}`); }
    return res === 1 ? (this._lastAckMs = ms, 1) : res;
  }

  _onCpResponse(v) {
    // 0x80, opcode, resultado (1 = éxito)
    if (v.byteLength < 3 || v.getUint8(0) !== 0x80) return;
    const op = v.getUint8(1), res = v.getUint8(2);
    if (this._waiter && this._waiter.op === op) this._waiter.resolve(res);
  }

  _onStatus(v) {
    const code = v.getUint8(0);
    const d = this.diag;
    const txt = {
      0x01: 'reiniciado', 0x02: 'parado o en pausa desde el rodillo', 0x04: 'en marcha', 0x07: 'resistencia cambiada',
      0x08: v.byteLength >= 3 ? `potencia objetivo ${v.getInt16(1, true)} W` : 'potencia objetivo cambiada',
      0x12: v.byteLength >= 5 ? `pendiente ${(v.getInt16(3, true) / 100).toFixed(1)} %` : 'pendiente cambiada',
      0xff: 'control perdido (otra app o el propio rodillo)',
    }[code] || `estado 0x${code.toString(16)}`;
    if (txt !== d.status) log(`Rodillo dice: ${txt} [${hex(v)}]`);
    d.status = txt; d.statusAt = performance.now();
    if (code === 0xff || code === 0x01) {
      d.controlLost++;
      log(`Rodillo: ${txt}. Recuperando el control…`);
      this.hasControl = false;
      this._sentKey = null;
      this._requestControl().then(() => this._kick()).catch((e) => log(`Rodillo: no se pudo recuperar el control · ${errText(e)}`));
    }
  }

  // ---- Objetivos ----
  // Pendiente (modo simulación FTMS, op 0x11). gradePct es exactamente la pendiente que se envía.
  setSimulation(gradePct, { crr = 0.004, cw = 0.51, windMs = 0 } = {}) {
    const grade = Math.round(Math.max(-40, Math.min(40, gradePct)) * 100) / 100;
    this._setTarget({ kind: 'sim', grade, crr, cw, windMs });
  }
  // Potencia objetivo (ERG, op 0x05): el rodillo ajusta la dureza para que salgan esos vatios a cualquier cadencia.
  setTargetPower(watts) {
    let w = Math.round(Math.max(0, watts));
    if (this.powerRange) w = Math.max(this.powerRange.min, Math.min(this.powerRange.max, w));
    this._setTarget({ kind: 'erg', watts: w });
  }

  // Nivel de resistencia (op 0x04): mueve el freno directamente, sin cálculo de pendiente. pct = 0–100 % del rango del rodillo.
  setResistance(pct) {
    const r = this.resRange || { min: 0, max: 100 };
    const level = r.min + (r.max - r.min) * Math.max(0, Math.min(100, pct)) / 100;
    this._setTarget({ kind: 'res', pct, level: Math.round(level * 10) / 10 });
  }

  _key(t) { return t.kind === 'erg' ? `erg:${t.watts}` : t.kind === 'res' ? `res:${t.level}` : `sim:${Math.round(t.grade * 10)}`; } // pendiente al 0,1 %
  _bytes(t) {
    if (t.kind === 'erg') return [0x05, t.watts & 0xff, (t.watts >> 8) & 0xff];
    if (t.kind === 'res') {
      // La norma FTMS lo define como 1 byte con décimas; si no cabe, 2 bytes con signo
      const raw = Math.round(t.level * 10);
      return raw >= 0 && raw <= 255 ? [0x04, raw] : [0x04, raw & 0xff, (raw >> 8) & 0xff];
    }
    const buf = new DataView(new ArrayBuffer(7));
    buf.setUint8(0, 0x11);
    buf.setInt16(1, Math.round(t.windMs * 1000), true);
    buf.setInt16(3, Math.round(t.grade * 100), true);
    buf.setUint8(5, Math.round(t.crr * 10000));
    buf.setUint8(6, Math.round(t.cw * 100));
    return [...new Uint8Array(buf.buffer)];
  }

  _setTarget(t) {
    this.target = t;
    if (!this.connected || !this.hasControl || !this.cp) return;
    // Igual que lo ya confirmado: se repite cada 2 s (como hacen otras apps), por si el rodillo solo obedece mientras le llegan órdenes
    if (this._key(t) === this._sentKey && performance.now() - this._lastSendAt < REPEAT_MS) return;
    this._kick();
  }

  async _kick() {
    this._pendingTarget = this.target;
    if (this._busy) return; // al terminar la orden en curso se manda la última pedida
    this._busy = true;
    try {
      while (this._pendingTarget && this.connected && this.hasControl) {
        const t = this._pendingTarget;
        this._pendingTarget = null;
        const d = this.diag;
        d.sent = t; d.sentAt = performance.now(); d.sentCount++;
        this._lastSendAt = d.sentAt;
        let res;
        try { res = await this._command(this._bytes(t)); }
        catch (e) { log(`Rodillo: error al enviar · ${errText(e)}`); res = -1; }
        if (res === 1) {
          this._sentKey = this._key(t);
          d.acked = t; d.ackAt = performance.now(); d.ackMs = this._lastAckMs; d.ackCount++;
          d.ackSamples.push(this._lastAckMs); if (d.ackSamples.length > 60) d.ackSamples.shift();
          this.dispatchEvent(new CustomEvent('ack', { detail: t }));
        } else if (res === 5) {
          // Sin permiso: pedir el control otra vez y reintentar
          this.hasControl = false;
          try { await this._requestControl(); if (!this._pendingTarget) this._pendingTarget = t; } catch (e) { log(`Rodillo: ${errText(e)}`); }
        } else if (res === 0 || res === -1) {
          this._sentKey = null; // se reintentará en el siguiente envío
          await sleep(300);
        }
      }
    } finally { this._busy = false; }
  }

  _noteData(d) {
    const g = this.diag, now = performance.now();
    if (!g.firstPacketAt) g.firstPacketAt = now;
    if (g.lastPacketAt) { const gap = now - g.lastPacketAt; if (gap > 3000) g.gaps++; if (gap > g.maxGapMs) g.maxGapMs = gap; }
    g.packets++; g.lastPacketAt = now;
    if (d.power > 0) { g.withPower++; g.sumPower += d.power; if (d.power > g.maxPower) g.maxPower = d.power; }
    if (d.cadence > 0) { g.withCadence++; if (d.cadence > g.maxCadence) g.maxCadence = d.cadence; }
    if (d.speed > 0) { g.withSpeed++; if (d.speed > g.maxSpeed) g.maxSpeed = d.speed; }
    g.packetTimes.push(now); while (g.packetTimes.length && now - g.packetTimes[0] > 5000) g.packetTimes.shift();
    if (d.power !== undefined) g.power = d.power;
    if (d.cadence !== undefined) g.cadence = d.cadence;
    if (d.speed !== undefined) g.speed = d.speed;
    if (d.resistance !== undefined) g.resistance = d.resistance;
  }
  // Paquetes de datos por segundo (últimos 5 s)
  get dataHz() { const t = this.diag.packetTimes; return t.length > 1 ? (t.length - 1) / ((t[t.length - 1] - t[0]) / 1000 || 1) : 0; }

  _onBikeData(v) {
    const flags = v.getUint16(0, true);
    // Paquetes en bruto al registro (los 3 primeros y luego uno por minuto) para ver qué manda de verdad el rodillo
    const now = performance.now();
    if ((this._rawCount = (this._rawCount || 0) + 1) <= 3 || now - (this._rawAt || 0) > 60000) {
      this._rawAt = now;
      log(`Rodillo: paquete [${hex(v)}]`);
    }
    let o = 2;
    const d = {};
    if (!(flags & 0x0001)) { d.speed = v.getUint16(o, true) / 100; o += 2; } // km/h
    if (flags & 0x0002) o += 2; // velocidad media
    if (flags & 0x0004) { d.cadence = v.getUint16(o, true) / 2; o += 2; }
    if (flags & 0x0008) o += 2; // cadencia media
    let dist = null;
    if (flags & 0x0010) { dist = v.getUint16(o, true) + (v.getUint8(o + 2) << 16); o += 3; } // distancia total (m)
    if (flags & 0x0020) {
      // Nivel de resistencia: algunos rodillos (Zycle) mandan un valor fijo sin sentido; fuera del rango publicado se descarta
      const r = v.getInt16(o, true); o += 2;
      if (!this.resRange || (r >= this.resRange.min * 10 - 1 && r <= this.resRange.max * 10 + 1)) d.resistance = r;
    }
    if (flags & 0x0040) { d.power = v.getInt16(o, true); o += 2; }
    if (flags & 0x0080) o += 2; // potencia media
    if (flags & 0x0100) o += 5; // energía
    if (flags & 0x0200) { d.hr = v.getUint8(o); o += 1; }
    // Velocidad: la norma es 0,01 km/h, pero el Zycle ZPro la manda en 0,1 km/h. Se comprueba con la distancia que suma el propio rodillo.
    if (d.speed !== undefined) this._rawSpeed = d.speed;
    if (dist != null) {
      const now = performance.now();
      const ref = this._distRef;
      if (!ref || dist < ref.dist) this._distRef = { dist, t: now };
      else if (now - ref.t > 20000) {
        const kmh = ((dist - ref.dist) / ((now - ref.t) / 1000)) * 3.6;
        const rep = this._rawSpeed;
        if (kmh > 3 && rep > 0) {
          const k = kmh / rep;
          const scale = k > 6 && k < 15 ? 10 : k > 0.6 && k < 1.6 ? 1 : this.speedScale || 1;
          if (scale !== (this.speedScale || 1)) log(`Rodillo: la velocidad viene en otra unidad (×${scale}); corregida con la distancia`);
          this.speedScale = scale;
        }
        this._distRef = { dist, t: now };
      }
    }
    if (d.speed !== undefined) { this._rawSpeed = d.speed; if (this.speedScale) d.speed *= this.speedScale; }
    this._noteData(d);
    this.dispatchEvent(new CustomEvent('data', { detail: d }));
  }

  _onCpMeasurement(v) {
    const flags = v.getUint16(0, true);
    const d = { power: v.getInt16(2, true) };
    let o = 4;
    if (flags & 0x01) o += 1;
    if (flags & 0x04) o += 2;
    if (flags & 0x10) o += 6;
    if (flags & 0x20) {
      const revs = v.getUint16(o, true);
      const t = v.getUint16(o + 2, true);
      if (this.lastCrankRevs !== null) {
        const dr = (revs - this.lastCrankRevs + 65536) % 65536;
        const dt = ((t - this.lastCrankTime + 65536) % 65536) / 1024;
        if (dt > 0) d.cadence = (dr / dt) * 60;
      }
      this.lastCrankRevs = revs;
      this.lastCrankTime = t;
    }
    this._noteData(d);
    this.dispatchEvent(new CustomEvent('data', { detail: d }));
  }
}

export class HeartRate extends EventTarget {
  constructor() { super(); this.device = null; }
  get connected() { return !!this.device?.gatt?.connected; }
  get name() { return this.device?.name || 'Pulso'; }

  // showAll: muestra todos los dispositivos Bluetooth cercanos (por si el reloj no anuncia el servicio de pulso)
  async connect(showAll = false) {
    log(`Pulso: buscando${showAll ? ' (todos los dispositivos)' : ''}…`);
    this.device = await navigator.bluetooth.requestDevice(
      showAll
        ? { acceptAllDevices: true, optionalServices: [HEART_RATE] }
        : { filters: [{ services: [HEART_RATE] }] }
    );
    log(`Pulso: elegido «${this.device.name || 'sin nombre'}»`);
    const server = await connectGatt(this.device, 'Pulso');
    await this._setup(server);
    autoReconnect(this, 'Pulso', (s) => this._setup(s));
    this.dispatchEvent(new Event('connected'));
  }

  async _setup(server) {
    const svc = await server.getPrimaryService(HEART_RATE);
    const ch = await svc.getCharacteristic(HR_MEASUREMENT);
    if (!ch._rodilloListener) {
      ch.addEventListener('characteristicvaluechanged', (e) => {
        const v = e.target.value;
        const hr = v.getUint8(0) & 0x01 ? v.getUint16(1, true) : v.getUint8(1);
        this.dispatchEvent(new CustomEvent('data', { detail: { hr } }));
      });
      ch._rodilloListener = true;
    }
    await ch.startNotifications();
    log('Pulso: recibiendo frecuencia cardiaca');
  }

  disconnect() { this.userClosed = true; this.device?.gatt?.disconnect(); }
}

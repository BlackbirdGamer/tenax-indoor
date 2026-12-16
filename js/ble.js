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
export function log(msg) {
  const t = new Date().toLocaleTimeString('es-ES');
  const line = `${t}  ${msg}`;
  lines.push(line);
  if (lines.length > 300) lines.shift();
  console.log('[BLE]', msg);
  bleLog.dispatchEvent(new CustomEvent('line', { detail: line }));
}
export const logText = () => lines.join('\n');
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

// Reconexión automática: hasta 5 intentos tras una desconexión no pedida
function autoReconnect(dev, who, setup) {
  dev.userClosed = false;
  if (dev.device._rodilloAuto) return; // ya escuchando (mismo dispositivo elegido otra vez)
  dev.device._rodilloAuto = true;
  dev.device.addEventListener('gattserverdisconnected', async () => {
    dev.dispatchEvent(new Event('disconnected'));
    if (dev.userClosed) return;
    log(`${who}: desconectado. Reintentando…`);
    for (let i = 1; i <= 5 && !dev.userClosed; i++) {
      await sleep(1500 * i);
      try {
        log(`${who}: reconectando (intento ${i})…`);
        const server = await withTimeout(dev.device.gatt.connect(), 10000, 'conexión');
        await withTimeout(setup(server), 10000, 'preparación');
        log(`${who}: reconectado`);
        dev.dispatchEvent(new Event('connected'));
        return;
      } catch (e) {
        log(`${who}: reconexión ${i} fallida · ${errText(e)}`);
      }
    }
    log(`${who}: no se pudo reconectar. Pulsa conectar otra vez.`);
  });
}

export class Trainer extends EventTarget {
  constructor() {
    super();
    this.device = null;
    this.cp = null;
    this.queue = Promise.resolve();
    this.hasControl = false;
    this.lastGrade = null;
    this.lastCrankRevs = null;
    this.lastCrankTime = null;
  }

  get connected() { return !!this.device?.gatt?.connected; }
  get name() { return this.device?.name || 'Rodillo'; }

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
    const server = await connectGatt(this.device, 'Rodillo');
    await this._setup(server);
    autoReconnect(this, 'Rodillo', (s) => this._setup(s));
    this.dispatchEvent(new Event('connected'));
  }

  async _setup(server) {
    this.hasControl = false;
    this.lastGrade = null;
    this.queue = Promise.resolve();
    let ftms = null;
    try {
      ftms = await server.getPrimaryService(FTMS);
      log('Rodillo: servicio FTMS encontrado');
    } catch (e) {
      log(`Rodillo: sin FTMS · ${errText(e)}`);
    }

    if (ftms) {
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
        this.cp = await ftms.getCharacteristic(FTMS_CONTROL_POINT);
        if (!this.cp._rodilloListener) {
          this.cp.addEventListener('characteristicvaluechanged', (e) => this._onCpResponse(e.target.value));
          this.cp._rodilloListener = true;
        }
        await this.cp.startNotifications();
        await this._write([0x00]); // pedir control
        await this._write([0x07]); // iniciar / reanudar
        this.hasControl = true;
        log('Rodillo: control concedido, la pendiente se enviará al rodillo');
      } catch (e) {
        log(`Rodillo: sin control de resistencia · ${errText(e)}`);
      }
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

  disconnect() { this.userClosed = true; this.device?.gatt?.disconnect(); }

  _write(bytes) {
    this.queue = this.queue
      .catch(() => {})
      .then(() => writeChar(this.cp, bytes))
      .then(() => sleep(80));
    return this.queue;
  }

  _onCpResponse(v) {
    // 0x80, opcode, resultado (1 = éxito)
    if (v.getUint8(0) === 0x80) {
      const op = v.getUint8(1), res = v.getUint8(2);
      if (res !== 1) log(`Rodillo: orden 0x${op.toString(16)} rechazada (código ${res})`);
      else if (op !== 0x11) log(`Rodillo: orden 0x${op.toString(16)} aceptada`);
    }
  }

  // Envía la pendiente (modo simulación FTMS, op 0x11)
  setSimulation(gradePct, { crr = 0.004, cw = 0.51, windMs = 0 } = {}) {
    if (!this.connected || !this.hasControl || !this.cp) return;
    const g = Math.round(Math.max(-40, Math.min(40, gradePct)) * 100);
    if (this.lastGrade !== null && Math.abs(g - this.lastGrade) < 10) return; // cambios < 0,1 %
    this.lastGrade = g;
    const buf = new DataView(new ArrayBuffer(7));
    buf.setUint8(0, 0x11);
    buf.setInt16(1, Math.round(windMs * 1000), true);
    buf.setInt16(3, g, true);
    buf.setUint8(5, Math.round(crr * 10000));
    buf.setUint8(6, Math.round(cw * 100));
    this._write([...new Uint8Array(buf.buffer)]).catch((e) => log(`Rodillo: error al enviar pendiente · ${errText(e)}`));
  }

  _onBikeData(v) {
    const flags = v.getUint16(0, true);
    let o = 2;
    const d = {};
    if (!(flags & 0x0001)) { d.speed = v.getUint16(o, true) / 100; o += 2; } // km/h
    if (flags & 0x0002) o += 2; // velocidad media
    if (flags & 0x0004) { d.cadence = v.getUint16(o, true) / 2; o += 2; }
    if (flags & 0x0008) o += 2; // cadencia media
    if (flags & 0x0010) o += 3; // distancia total
    if (flags & 0x0020) o += 2; // nivel de resistencia
    if (flags & 0x0040) { d.power = v.getInt16(o, true); o += 2; }
    if (flags & 0x0080) o += 2; // potencia media
    if (flags & 0x0100) o += 5; // energía
    if (flags & 0x0200) { d.hr = v.getUint8(o); o += 1; }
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

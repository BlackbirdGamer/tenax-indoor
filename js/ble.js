// Conexión Bluetooth (Web Bluetooth): rodillo FTMS / potenciómetro y pulsómetro o reloj.

const FTMS = 0x1826;
const INDOOR_BIKE_DATA = 0x2ad2;
const FTMS_CONTROL_POINT = 0x2ad9;
const CYCLING_POWER = 0x1818;
const CP_MEASUREMENT = 0x2a63;
const HEART_RATE = 0x180d;
const HR_MEASUREMENT = 0x2a37;

export const bleSupported = () => typeof navigator !== 'undefined' && !!navigator.bluetooth;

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

  async connect() {
    this.device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [FTMS] }, { services: [CYCLING_POWER] }],
      optionalServices: [FTMS, CYCLING_POWER],
    });
    this.device.addEventListener('gattserverdisconnected', () => {
      this.hasControl = false;
      this.dispatchEvent(new Event('disconnected'));
    });
    const server = await this.device.gatt.connect();
    let ftms = null;
    try { ftms = await server.getPrimaryService(FTMS); } catch { /* sin FTMS */ }

    if (ftms) {
      const data = await ftms.getCharacteristic(INDOOR_BIKE_DATA);
      data.addEventListener('characteristicvaluechanged', (e) => this._onBikeData(e.target.value));
      await data.startNotifications();
      try {
        this.cp = await ftms.getCharacteristic(FTMS_CONTROL_POINT);
        this.cp.addEventListener('characteristicvaluechanged', (e) => this._onCpResponse(e.target.value));
        await this.cp.startNotifications();
        await this._write([0x00]); // pedir control
        await this._write([0x07]); // iniciar / reanudar
        this.hasControl = true;
      } catch (err) {
        console.warn('No se pudo tomar el control del rodillo', err);
      }
      this.mode = 'ftms';
    } else {
      const cps = await server.getPrimaryService(CYCLING_POWER);
      const m = await cps.getCharacteristic(CP_MEASUREMENT);
      m.addEventListener('characteristicvaluechanged', (e) => this._onCpMeasurement(e.target.value));
      await m.startNotifications();
      this.mode = 'power';
    }
    this.dispatchEvent(new Event('connected'));
  }

  disconnect() { this.device?.gatt?.disconnect(); }

  _write(bytes) {
    this.queue = this.queue
      .then(() => this.cp.writeValueWithResponse(new Uint8Array(bytes)))
      .then(() => new Promise((r) => setTimeout(r, 60)));
    return this.queue;
  }

  _onCpResponse(v) {
    // 0x80, opcode, resultado (1 = éxito)
    if (v.getUint8(0) === 0x80 && v.getUint8(2) !== 1) {
      console.warn('El rodillo rechazó la orden', v.getUint8(1), 'resultado', v.getUint8(2));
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
    this._write([...new Uint8Array(buf.buffer)]).catch((e) => console.warn(e));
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
    this.device = await navigator.bluetooth.requestDevice(
      showAll
        ? { acceptAllDevices: true, optionalServices: [HEART_RATE] }
        : { filters: [{ services: [HEART_RATE] }] }
    );
    this.device.addEventListener('gattserverdisconnected', () => this.dispatchEvent(new Event('disconnected')));
    const server = await this.device.gatt.connect();
    const svc = await server.getPrimaryService(HEART_RATE);
    const ch = await svc.getCharacteristic(HR_MEASUREMENT);
    ch.addEventListener('characteristicvaluechanged', (e) => {
      const v = e.target.value;
      const hr = v.getUint8(0) & 0x01 ? v.getUint16(1, true) : v.getUint8(1);
      this.dispatchEvent(new CustomEvent('data', { detail: { hr } }));
    });
    await ch.startNotifications();
    this.dispatchEvent(new Event('connected'));
  }

  disconnect() { this.device?.gatt?.disconnect(); }
}

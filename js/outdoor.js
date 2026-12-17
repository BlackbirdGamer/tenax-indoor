// Directo en exterior: el móvil va en el bolsillo o en el manillar y emite su GPS por TENAX Live.
// Usa la ubicación del navegador (watchPosition) y, si hay un pulsómetro o reloj conectado por Bluetooth, el pulso.
// La pantalla debe seguir encendida (Wake Lock): con el móvil bloqueado los navegadores dejan de dar la ubicación.
// Zona privada: a menos de 400 m del punto de salida no se envía la posición (ni al salir ni al volver a casa).
const R = 6371000;
const toRad = (x) => (x * Math.PI) / 180;
function dist(a, b) {
  const dLat = toRad(b.lat - a.lat), dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const bearing = (a, b) => ((Math.atan2(toRad(b.lon - a.lon) * Math.cos(toRad(a.lat)), toRad(b.lat - a.lat)) * 180) / Math.PI + 360) % 360;
const PRIVATE_M = 400;

export class OutdoorRide {
  constructor({ cast, hr = () => 0, onUpdate = () => {} }) {
    this.cast = cast; this.hr = hr; this.onUpdate = onUpdate;
    this.running = false;
  }
  get supported() { return 'geolocation' in navigator; }

  // race: carrera o evento preparado en Configuración (race.js). En carrera no hay zona privada: el recorrido es público.
  start({ name, equip, bikeKind, priv, race }) {
    if (this.running) return;
    this.running = true;
    this.priv = priv && !race;
    this.race = race || null;
    this.t0 = Date.now(); this.d = 0; this.fix = null; this.prev = null; this.home = null; this.v = 0; this.hdg = 0; this.err = '';
    this.cast.start({ outdoor: true, name: race?.name || name, equip, bikeKind, race });
    this.watch = navigator.geolocation.watchPosition((p) => this.onFix(p), (e) => {
      this.err = e.code === 1 ? 'Sin permiso de ubicación: actívalo para esta web en el navegador.' : 'Buscando señal GPS…';
      this.onUpdate(this);
    }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
    this.timer = setInterval(() => this.send(), 1000);
    this.lock();
    this._vis = () => { if (document.visibilityState === 'visible' && this.running) this.lock(); };
    document.addEventListener('visibilitychange', this._vis);
  }

  async lock() { try { this.wake = await navigator.wakeLock?.request('screen'); } catch { /* opcional */ } }

  onFix(p) {
    const c = p.coords, f = { lat: c.latitude, lon: c.longitude, alt: c.altitude ?? null, acc: c.accuracy, t: p.timestamp };
    this.err = '';
    if (f.acc > 60) { this.err = `Señal GPS débil (±${Math.round(f.acc)} m)`; this.onUpdate(this); return; }
    if (!this.home) this.home = f;
    if (this.prev) {
      const step = dist(this.prev, f), dt = Math.max(0.5, (f.t - this.prev.t) / 1000);
      if (step / dt > 30) return; // salto imposible (>108 km/h): se ignora
      if (step >= Math.max(3, f.acc / 3)) {
        this.d += step;
        this.hdg = c.heading != null && !Number.isNaN(c.heading) ? c.heading : bearing(this.prev, f);
        this.prev = f;
      }
      this.v = c.speed != null && !Number.isNaN(c.speed) ? c.speed : step / dt;
    } else this.prev = f;
    if (f.alt == null && this.fix) f.alt = this.fix.alt;
    this.fix = f;
    this.onUpdate(this);
  }

  get hidden() { return !!(this.priv && this.home && this.fix && dist(this.home, this.fix) < PRIVATE_M); }
  get elapsed() { return (Date.now() - this.t0) / 1000; }

  send() {
    const f = this.fix;
    const fresh = f && Date.now() - f.t < 15000;
    const st = { d: this.d, p: 0, hr: this.hr(), cad: 0, v: fresh ? this.v : 0, g: 0, el: this.elapsed, pause: !fresh };
    if (fresh && !this.hidden) Object.assign(st, { lat: f.lat, lon: f.lon, alt: f.alt, hdg: this.hdg });
    this.cast.tick(st);
    this.onUpdate(this);
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    navigator.geolocation.clearWatch(this.watch);
    clearInterval(this.timer);
    document.removeEventListener('visibilitychange', this._vis);
    try { this.wake?.release(); } catch { /* nada */ }
    this.cast.stop();
    this.onUpdate(this);
  }
}

// Clima de la ruta: tiempo real (Open-Meteo, sin clave) en la posición actual, clima cambiante o uno fijo
// elegido a mano, y la hora del día con la posición real del sol. Solo calcula el estado; lo dibujan
// weather-toon.js (cartoon) y weather-real.js (realista).

// Cada clima: nubes, lluvia, nieve, niebla y tormenta (0..1) y viento (m/s)
export const PRESETS = {
  clear:    { label: 'Despejado',      icon: '☀️', night: '🌙', cloud: 0.04, rain: 0,    snow: 0,   fog: 0,    storm: 0, wind: 2 },
  partly:   { label: 'Nubes y claros', icon: '🌤️', night: '☁️', cloud: 0.42, rain: 0,    snow: 0,   fog: 0,    storm: 0, wind: 3 },
  cloudy:   { label: 'Nuboso',         icon: '⛅', night: '☁️', cloud: 0.72, rain: 0,    snow: 0,   fog: 0.05, storm: 0, wind: 4 },
  overcast: { label: 'Cubierto',       icon: '☁️', night: '☁️', cloud: 1,    rain: 0,    snow: 0,   fog: 0.12, storm: 0, wind: 5 },
  fog:      { label: 'Niebla',         icon: '🌫️', night: '🌫️', cloud: 0.9,  rain: 0,    snow: 0,   fog: 1,    storm: 0, wind: 0.6 },
  drizzle:  { label: 'Llovizna',       icon: '🌦️', night: '🌧️', cloud: 0.95, rain: 0.3,  snow: 0,   fog: 0.3,  storm: 0, wind: 4 },
  rain:     { label: 'Lluvia',         icon: '🌧️', night: '🌧️', cloud: 1,    rain: 0.72, snow: 0,   fog: 0.22, storm: 0, wind: 7 },
  storm:    { label: 'Tormenta',       icon: '⛈️', night: '⛈️', cloud: 1,    rain: 1,    snow: 0,   fog: 0.18, storm: 1, wind: 12 },
  snow:     { label: 'Nieve',          icon: '🌨️', night: '🌨️', cloud: 1,    rain: 0,    snow: 0.8, fog: 0.35, storm: 0, wind: 3 },
};
export const HOURS = {
  real: 'Hora real', dawn: 'Amanecer', morning: 'Mañana', noon: 'Mediodía', afternoon: 'Tarde', sunset: 'Atardecer', night: 'Noche',
};

// ---------- Sol ----------
const RAD = Math.PI / 180;
// Elevación y acimut (desde el norte, en sentido horario) del sol, en radianes. Precisión de ~0,1°.
export function sunPosition(ms, lat, lon) {
  const d = (ms - 946728000000) / 86400000; // días desde J2000
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const H = (gmst * 15 + lon) * RAD - ra;
  const la = lat * RAD;
  const elev = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(H));
  return { elev, az: (az + 2 * Math.PI) % (2 * Math.PI) };
}

// Mediodía solar, salida y puesta del sol de hoy en ese lugar (milisegundos UTC)
function sunDay(lat, lon, ms = Date.now()) {
  const day = Math.floor(ms / 86400000) * 86400000;
  const noon = day + (12 - lon / 15) * 3600e3;
  let rise = null, set = null, prev = null;
  for (let t = noon - 12 * 3600e3; t <= noon + 12 * 3600e3; t += 5 * 60e3) {
    const up = sunPosition(t, lat, lon).elev > -0.833 * RAD;
    if (prev !== null && up !== prev) { if (up) rise = t; else set = t; }
    prev = up;
  }
  return { noon, rise: rise ?? noon - 6 * 3600e3, set: set ?? noon + 6 * 3600e3 };
}

// Momento del día elegido a mano, en el lugar de la ruta
export function hourToMs(kind, lat, lon) {
  if (kind === 'real' || !kind) return Date.now();
  const { noon, rise, set } = sunDay(lat, lon);
  const h = 3600e3;
  return {
    dawn: rise + 0.45 * h, morning: (rise + noon) / 2, noon, afternoon: (noon + set) / 2 + 0.3 * h,
    sunset: set - 0.35 * h, night: set + 2.5 * h,
  }[kind] ?? Date.now();
}

// ---------- Tiempo real (Open-Meteo) ----------
// Límite gratuito: 600 peticiones por minuto y 10.000 al día. Aquí se pide como mucho una vez por minuto
// (y normalmente una cada 15 min o al avanzar 8 km), con caché por zona de ~10 km guardada 15 min.
const CACHE_KEY = 'tenax.weather';
const FRESH = 15 * 60e3;
let lastRequest = 0;

function cacheGet(key) {
  try { const c = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}')[key]; return c && Date.now() - c.t < FRESH ? c.d : null; } catch { return null; }
}
function cachePut(key, d) {
  try {
    const all = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
    for (const k in all) if (Date.now() - all[k].t > FRESH) delete all[k];
    all[key] = { t: Date.now(), d };
    localStorage.setItem(CACHE_KEY, JSON.stringify(all));
  } catch { /* sin almacenamiento */ }
}

export async function fetchWeather(lat, lon) {
  const key = lat.toFixed(1) + ',' + lon.toFixed(1);
  const hit = cacheGet(key);
  if (hit) return hit;
  if (Date.now() - lastRequest < 60e3) throw new Error('espera');
  lastRequest = Date.now();
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat.toFixed(3) + '&longitude=' + lon.toFixed(3) +
    '&current=temperature_2m,weather_code,cloud_cover,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility,is_day' +
    '&wind_speed_unit=ms&timezone=auto';
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error('Open-Meteo ' + r.status);
    const j = await r.json();
    const d = { ...j.current, utcOffset: j.utc_offset_seconds };
    cachePut(key, d);
    return d;
  } finally { clearTimeout(timer); }
}

// Códigos WMO de Open-Meteo → parámetros del dibujo
export function fromObservation(o) {
  const c = o.weather_code ?? 0;
  const p = { cloud: (o.cloud_cover ?? 30) / 100, rain: 0, snow: 0, fog: 0, storm: 0, wind: o.wind_speed_10m ?? 2 };
  const pr = o.precipitation ?? 0;
  const inten = (lo) => Math.max(lo, Math.min(1, 0.25 + Math.log10(1 + pr * 3) * 0.6));
  let kind = p.cloud < 0.2 ? 'clear' : p.cloud < 0.55 ? 'partly' : p.cloud < 0.85 ? 'cloudy' : 'overcast';
  if (c === 45 || c === 48) { kind = 'fog'; p.fog = 1; }
  else if (c >= 51 && c <= 57) { kind = 'drizzle'; p.rain = inten(0.25); p.fog = 0.25; }
  else if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) { kind = 'rain'; p.rain = inten(c === 65 || c === 82 ? 0.85 : c === 63 || c === 81 ? 0.6 : 0.4); p.fog = 0.15; }
  else if ((c >= 71 && c <= 77) || c === 85 || c === 86) { kind = 'snow'; p.snow = inten(c === 75 || c === 86 ? 0.9 : 0.5); p.fog = 0.3; }
  else if (c >= 95) { kind = 'storm'; p.rain = inten(0.8); p.storm = 1; p.fog = 0.12; }
  if (kind !== 'clear' && kind !== 'partly' && c >= 51) p.cloud = Math.max(p.cloud, 0.9);
  const vis = o.visibility;
  if (vis != null && vis < 4000) p.fog = Math.max(p.fog, Math.min(1, 1 - (vis - 200) / 3800));
  return { kind, p, temp: o.temperature_2m, windDir: o.wind_direction_10m ?? 0, gust: o.wind_gusts_10m };
}

// ---------- Clima cambiante ----------
const NEXT = {
  clear: ['clear', 'partly', 'partly'],
  partly: ['clear', 'cloudy', 'cloudy', 'partly'],
  cloudy: ['partly', 'overcast', 'drizzle', 'cloudy'],
  overcast: ['cloudy', 'drizzle', 'rain', 'fog', 'snow'],
  fog: ['overcast', 'cloudy', 'partly'],
  drizzle: ['rain', 'overcast', 'cloudy'],
  rain: ['storm', 'drizzle', 'overcast', 'rain'],
  storm: ['rain', 'rain', 'overcast'],
  snow: ['overcast', 'snow', 'cloudy'],
};

const KEYS = ['cloud', 'rain', 'snow', 'fog', 'storm', 'wind'];

export class Weather {
  constructor() {
    this.mode = 'real';     // real | change | uno de PRESETS
    this.hour = 'real';
    this.cur = { ...PRESETS.partly };
    this.target = { ...PRESETS.partly };
    this.kind = 'partly';
    this.windDir = 250;     // de dónde viene el viento (grados)
    this.targetDir = 250;
    this.temp = null;
    this.source = '';
    this.wet = 0;           // suelo mojado (se moja rápido y se seca despacio)
    this.cover = 0;         // nieve acumulada
    this.flash = 0;         // relámpago
    this.t = 0;
    this.listeners = [];
  }

  onChange(f) { this.listeners.push(f); }
  _changed() { for (const f of this.listeners) f(this); }

  // Al empezar la ruta (o al cambiar el clima o la hora desde el HUD)
  configure({ mode, hour }, lat, lon, instant = false) {
    if (mode) this.mode = mode;
    if (hour) this.hour = hour;
    this.lat = lat ?? this.lat; this.lon = lon ?? this.lon;
    this.fixedMs = hourToMs(this.hour, this.lat, this.lon);
    if (this.mode !== 'real') this.temp = null;
    this.fetchAt = null; this.nextChange = 0; this.failedAt = 0;
    if (PRESETS[this.mode]) this._setTarget(this.mode, PRESETS[this.mode], null, 'Elegido por ti');
    else if (this.mode === 'change') this._setTarget(this.kind in NEXT ? this.kind : 'partly', PRESETS[this.kind] || PRESETS.partly, null, 'Cambiante');
    if (instant) this.snap();
    this._changed();
  }

  snap() {
    Object.assign(this.cur, this.target);
    this.windDir = this.targetDir;
    this.wet = this.cur.rain > 0.2 ? 0.9 : 0;
    this.cover = this.cur.snow > 0.2 ? 0.9 : 0;
  }

  _setTarget(kind, p, dir, source) {
    this.kind = kind;
    for (const k of KEYS) this.target[k] = p[k] ?? 0;
    if (dir != null) this.targetDir = dir;
    if (source) this.source = source;
  }

  // Momento que se ve: el real (avanza con el reloj) o el elegido (fijo)
  nowMs() { return this.hour === 'real' ? Date.now() : this.fixedMs; }

  tick(dt, lat, lon) {
    this.t += dt;
    this.lat = lat; this.lon = lon;
    if (this.mode === 'real') this._real(lat, lon);
    else if (this.mode === 'change') this._change();
    // Transición suave hacia el clima nuevo
    const tau = this.mode === 'real' ? 40 : this.mode === 'change' ? 70 : 3;
    const a = 1 - Math.exp(-dt / tau);
    for (const k of KEYS) this.cur[k] += (this.target[k] - this.cur[k]) * a;
    let dd = ((this.targetDir - this.windDir + 540) % 360) - 180;
    this.windDir = (this.windDir + dd * a + 360) % 360;
    // Suelo mojado o nevado
    const wetTo = Math.min(1, this.cur.rain * 1.6), coverTo = Math.min(1, this.cur.snow * 1.4);
    this.wet += (wetTo - this.wet) * (1 - Math.exp(-dt / (wetTo > this.wet ? 25 : 240)));
    this.cover += (coverTo - this.cover) * (1 - Math.exp(-dt / (coverTo > this.cover ? 60 : 400)));
    // Relámpagos
    this.flash = Math.max(0, this.flash - dt * 4);
    if (this.cur.storm > 0.5) {
      if (this._bolt == null) this._bolt = this.t + 4 + Math.random() * 10;
      if (this.t > this._bolt) { this.flash = 1; this._bolt = this.t + 6 + Math.random() * 18; this._second = this.t + 0.18; }
      if (this._second && this.t > this._second) { this.flash = 0.8; this._second = null; }
    }
    this.ms = this.nowMs();
    this.sun = sunPosition(this.ms, lat, lon);
  }

  _real(lat, lon) {
    const now = Date.now();
    const moved = this.fetchAt ? Math.hypot(lat - this.fetchAt.lat, (lon - this.fetchAt.lon) * Math.cos(lat * RAD)) * 111 : Infinity;
    const due = !this.fetchAt || now - this.fetchAt.t > FRESH || moved > 8;
    if (!due || this.loading || now - this.failedAt < 5 * 60e3) return;
    this.loading = true;
    fetchWeather(lat, lon).then((o) => {
      const r = fromObservation(o);
      this._setTarget(r.kind, r.p, r.windDir, 'Tiempo real · Open-Meteo');
      this.temp = r.temp;
      const first = !this.fetchAt;
      this.fetchAt = { t: Date.now(), lat, lon };
      if (first) this.snap();
      this._changed();
    }).catch((e) => {
      if (e?.message === 'espera') return;
      this.failedAt = Date.now();
      if (!this.fetchAt) { this._setTarget('partly', PRESETS.partly, null, 'Sin conexión con el tiempo real'); this._changed(); }
    }).finally(() => { this.loading = false; });
  }

  _change() {
    if (this.t < this.nextChange) return;
    const first = !this.nextChange;
    this.nextChange = this.t + 180 + Math.random() * 240; // 3-7 minutos cada clima
    if (first) return;
    const opts = NEXT[this.kind] || ['partly'];
    const k = opts[Math.floor(Math.random() * opts.length)];
    const p = { ...PRESETS[k], wind: PRESETS[k].wind * (0.7 + Math.random() * 0.6) };
    this._setTarget(k, p, (this.targetDir + (Math.random() - 0.5) * 70 + 360) % 360, 'Cambiante');
    this._changed();
  }

  // Luz del día (0 noche, 1 pleno día) según la altura del sol
  daylight() { const e = (this.sun?.elev ?? 0.8) / RAD; return Math.max(0, Math.min(1, (e + 6) / 16)); }

  label() {
    const pr = PRESETS[this.kind] || PRESETS.partly;
    const night = (this.sun?.elev ?? 1) < -4 * RAD;
    return { icon: night ? pr.night : pr.icon, text: pr.label, temp: this.temp, wind: this.cur.wind, windDir: this.windDir, source: this.source };
  }
}

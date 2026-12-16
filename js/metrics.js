// Estadísticas de la sesión: medias, potencia normalizada, IF, TSS, calorías, zonas.

export const POWER_ZONES = [
  { max: 0.55, name: 'Z1 Recuperación', color: '#9aa3ad' },
  { max: 0.75, name: 'Z2 Resistencia', color: '#3d8bfd' },
  { max: 0.90, name: 'Z3 Tempo', color: '#2fbf71' },
  { max: 1.05, name: 'Z4 Umbral', color: '#f5c518' },
  { max: 1.20, name: 'Z5 VO2max', color: '#f28c28' },
  { max: 1.50, name: 'Z6 Anaeróbico', color: '#e8452c' },
  { max: Infinity, name: 'Z7 Neuromuscular', color: '#9b4dff' },
];

export function powerZone(power, ftp) {
  const r = power / Math.max(1, ftp);
  return POWER_ZONES.find((z) => r < z.max) ?? POWER_ZONES[6];
}

export class SessionStats {
  constructor() { this.reset(); }

  reset() {
    this.elapsed = 0;
    this.distance = 0;
    this.ascent = 0;
    this.workJ = 0;
    this.powerSum = 0; this.powerN = 0;
    this.cadSum = 0; this.cadN = 0;
    this.hrSum = 0; this.hrN = 0; this.hrMax = 0;
    this.speedMax = 0; this.powerMax = 0;
    this.sec = []; // muestras de 1 s
    this.secAcc = { t: 0, p: 0, n: 0 };
    this.roll30 = [];
    this.np4Sum = 0; this.np4N = 0;
    this.last3 = [];
    this.cum = [0]; // potencia acumulada por segundo, para las mejores marcas
    this.best = { 5: 0, 60: 0, 300: 0, 1200: 0, 3600: 0 };
  }

  // dt en s, v en m/s
  add(dt, { power, cadence, hr, v, dEle, sample }) {
    this.elapsed += dt;
    this.distance += v * dt;
    if (dEle > 0) this.ascent += dEle;
    this.workJ += power * dt;
    this.speedMax = Math.max(this.speedMax, v);
    this.powerMax = Math.max(this.powerMax, power);
    if (power > 0 || v > 0) { this.powerSum += power * dt; this.powerN += dt; }
    if (cadence > 0) { this.cadSum += cadence * dt; this.cadN += dt; }
    if (hr > 0) { this.hrSum += hr * dt; this.hrN += dt; this.hrMax = Math.max(this.hrMax, hr); }

    // Agregado por segundo
    const a = this.secAcc;
    a.t += dt; a.p += power * dt; a.n += dt;
    if (a.t >= 1) {
      const p1 = a.p / a.n;
      this.roll30.push(p1);
      if (this.roll30.length > 30) this.roll30.shift();
      if (this.roll30.length === 30) {
        const avg = this.roll30.reduce((s, x) => s + x, 0) / 30;
        this.np4Sum += avg ** 4; this.np4N++;
      }
      this.last3.push(p1);
      if (this.last3.length > 3) this.last3.shift();
      const c = this.cum;
      c.push(c[c.length - 1] + p1);
      const n = c.length - 1;
      for (const w of [5, 60, 300, 1200, 3600]) {
        if (n >= w) this.best[w] = Math.max(this.best[w], (c[n] - c[n - w]) / w);
      }
      this.sec.push({ ...sample, power: Math.round(p1), t: Date.now() });
      a.t = 0; a.p = 0; a.n = 0;
    }
  }

  get avgPower() { return this.powerN ? this.powerSum / this.powerN : 0; }
  get avgCadence() { return this.cadN ? this.cadSum / this.cadN : 0; }
  get avgHr() { return this.hrN ? this.hrSum / this.hrN : 0; }
  get avgSpeed() { return this.elapsed ? this.distance / this.elapsed : 0; }
  get power3s() { return this.last3.length ? this.last3.reduce((s, x) => s + x, 0) / this.last3.length : 0; }
  get np() { return this.np4N ? (this.np4Sum / this.np4N) ** 0.25 : this.avgPower; }
  // kcal ≈ kJ mecánicos (eficiencia ~24 % compensa 4,184 kJ/kcal)
  get kcal() { return this.workJ / 1000; }
  intensity(ftp) { return this.np / Math.max(1, ftp); }
  tss(ftp) { const IF = this.intensity(ftp); return (this.elapsed * this.np * IF) / (Math.max(1, ftp) * 3600) * 100; }
}

export const fmtTime = (s) => {
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
};

// Modelo físico: de vatios a velocidad según pendiente, peso, rodadura y aire.

const G = 9.80665;

export class BikePhysics {
  constructor(opts = {}) {
    this.riderKg = opts.riderKg ?? 75;
    this.bikeKg = opts.bikeKg ?? 9;
    this.crr = opts.crr ?? 0.004;
    this.cda = opts.cda ?? 0.32;
    this.eta = 0.976; // eficiencia de la transmisión
    this.v = 0; // m/s
    // Clima: viento de cara (+) o a favor (−) a la altura del ciclista (m/s), rodadura extra por suelo
    // mojado o nevado (multiplicador) y densidad del aire según la temperatura (multiplicador)
    this.env = { headwind: 0, crrMul: 1, rhoMul: 1 };
    this.setWorld(null);
  }

  // Marte o la Luna (ver planets.js): su gravedad y su aire (casi nada en Marte, nada en la Luna). Sin aire que
  // frene, en las bajadas se frena a 70 km/h como mucho. null = la Tierra.
  setWorld(pl) {
    this.g = pl ? pl.g : G;
    this.rho0 = pl ? pl.rho : null;
    this.vMax = pl ? 70 / 3.6 : Infinity;
  }
  _rho(alt) { return this.rho0 ?? 1.225 * Math.exp(-alt / 8500); }

  // Fuerzas de aire y rodadura a velocidad v, con o sin el clima
  _forces(v, theta, rho, withEnv) {
    const m = this.mass, e = withEnv ? this.env : { headwind: 0, crrMul: 1, rhoMul: 1 };
    const va = v + e.headwind; // velocidad del aire respecto al ciclista
    const fAir = 0.5 * rho * e.rhoMul * this.cda * va * Math.abs(va);
    const fRoll = m * this.g * Math.cos(theta) * this.crr * e.crrMul * (v > 0.05 ? 1 : 0);
    return fAir + fRoll;
  }

  // Pendiente extra (%) que equivale al clima a esta velocidad: lo que se suma a la pendiente que se manda
  // al rodillo para que se note el viento y la lluvia (el rodillo calcula su propio aire en calma).
  weatherGrade(gradePct, altitude = 0) {
    const v = Math.max(this.v, 2.5); // parado también se nota algo al arrancar
    const theta = Math.atan(gradePct / 100);
    const rho = this._rho(altitude);
    const dF = this._forces(v, theta, rho, true) - this._forces(v, theta, rho, false);
    return Math.max(-4, Math.min(6, (dF / (this.mass * this.g)) * 100));
  }

  get mass() { return this.riderKg + this.bikeKg; }

  // dt en segundos, power en W, gradePct en %, altitude en m
  step(dt, power, gradePct, altitude = 0) {
    const m = this.mass;
    const theta = Math.atan(gradePct / 100);
    const rho = this._rho(altitude);
    const v = this.v;
    const fGravity = m * this.g * Math.sin(theta);
    const fRes = this._forces(v, theta, rho, true);
    const fDrive = (power * this.eta) / Math.max(v, 1.0);
    const mEff = m + 1.5; // inercia de ruedas
    let a = (fDrive - fGravity - fRes) / mEff;
    a = Math.max(-6, Math.min(4, a));
    this.v = Math.min(this.vMax, Math.max(0, v + a * dt));
    // Sin pedalear y casi parado en llano o subida: detenerse
    if (power <= 0 && this.v < 0.3 && gradePct >= 0) this.v = 0;
    return this.v;
  }
}

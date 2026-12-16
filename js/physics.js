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
  }

  get mass() { return this.riderKg + this.bikeKg; }

  // dt en segundos, power en W, gradePct en %, altitude en m
  step(dt, power, gradePct, altitude = 0) {
    const m = this.mass;
    const theta = Math.atan(gradePct / 100);
    const rho = 1.225 * Math.exp(-altitude / 8500);
    const v = this.v;
    const fGravity = m * G * Math.sin(theta);
    const fRoll = m * G * Math.cos(theta) * this.crr * (v > 0.05 ? 1 : 0);
    const fAir = 0.5 * rho * this.cda * v * v;
    const fDrive = (power * this.eta) / Math.max(v, 1.0);
    const mEff = m + 1.5; // inercia de ruedas
    let a = (fDrive - fGravity - fRoll - fAir) / mEff;
    a = Math.max(-6, Math.min(4, a));
    this.v = Math.max(0, v + a * dt);
    // Sin pedalear y casi parado en llano o subida: detenerse
    if (power <= 0 && this.v < 0.3 && gradePct >= 0) this.v = 0;
    return this.v;
  }
}

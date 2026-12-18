// Simulación para «Ver el terreno del recorrido»: un ciclista virtual recorre la ruta con un esfuerzo
// razonable según la pendiente (a partir del FTP y el peso del usuario) y rellena los mismos datos que
// al pedalear (potencia, velocidad, tiempo, desnivel, pulso, cadencia, mejores marcas), junto con un
// grupo de ciclistas simulados para la tabla de «Ciclistas cerca». Todo es inventado: solo sirve para
// que el usuario vea cómo será la pantalla mientras entrena.
import { BikePhysics } from './physics.js?v=208';
import { SessionStats } from './metrics.js?v=208';
import { sampleAt } from './gpx.js?v=208';

const NAMES = [
  ['L. Ortega', '🇪🇸'], ['M. García', '🇪🇸'], ['A. Ruiz', '🇪🇸'], ['C. Navarro', '🇪🇸'], ['J. Molina', '🇪🇸'],
  ['P. Serrano', '🇪🇸'], ['R. Delgado', '🇪🇸'], ['I. Castro', '🇪🇸'], ['E. Vidal', '🇪🇸'], ['D. Romero', '🇪🇸'],
  ['S. Herrera', '🇪🇸'], ['N. Prieto', '🇪🇸'], ['T. Medina', '🇪🇸'], ['B. Cano', '🇪🇸'], ['F. Lozano', '🇪🇸'],
  ['H. Jansen', '🇳🇱'], ['K. Becker', '🇩🇪'], ['M. Rossi', '🇮🇹'], ['L. Dubois', '🇫🇷'], ['A. Silva', '🇵🇹'],
  ['O. Lindqvist', '🇸🇪'], ['J. Murphy', '🇮🇪'], ['T. Nowak', '🇵🇱'], ['E. Clarke', '🇬🇧'], ['P. Novák', '🇨🇿'],
  ['G. Moreau', '🇫🇷'], ['V. Costa', '🇵🇹'], ['W. Peeters', '🇧🇪'], ['R. Keller', '🇨🇭'], ['S. Hansen', '🇩🇰'],
  ['D. Fernández', '🇦🇷'], ['C. López', '🇲🇽'], ['J. Ramírez', '🇨🇴'], ['M. Ward', '🇺🇸'], ['K. Sato', '🇯🇵'],
  ['N. Berg', '🇳🇴'], ['A. Fischer', '🇦🇹'], ['F. Ricci', '🇮🇹'], ['Y. Martin', '🇫🇷'], ['B. Torres', '🇪🇸'],
  ['L. Vega', '🇪🇸'], ['G. Pardo', '🇪🇸'], ['M. Soler', '🇪🇸'], ['A. Gil', '🇪🇸'],
];

// número pseudoaleatorio estable (misma simulación cada vez para la misma ruta)
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export class ViewerSim {
  constructor() { this.route = null; }

  reset(route, { ftp, riderKg, bikeKg, world }) {
    this.route = route;
    this.ftp = ftp; this.kg = riderKg;
    this.physics = new BikePhysics({ riderKg, bikeKg });
    this.physics.setWorld(world || null);
    this.stats = new SessionStats();
    this.d = 0; this.t = 0; this.power = 0; this.cadence = 0; this.hr = 92;
    this.hrMax = 190;
    const r = rng(Math.round(route.total) ^ route.n);
    const wkg = ftp / riderKg;
    this.riders = NAMES.map(([name, flag]) => {
      const w = Math.max(1.2, Math.min(4.8, wkg * (0.65 + r() * 0.75)));
      return { name, flag, w, d: (r() - 0.35) * 2400, jitter: r() * 6.28 };
    });
  }

  // Esfuerzo del ciclista virtual según la pendiente de los próximos metros
  _target(g) {
    const f = g > 6 ? 0.92 : g > 3 ? 0.86 : g > 0.8 ? 0.78 : g > -1.5 ? 0.7 : g > -4 ? 0.4 : 0.08;
    return this.ftp * f * (1 + 0.04 * Math.sin(this.t / 9) + 0.025 * Math.sin(this.t / 2.3));
  }

  _step() {
    const route = this.route;
    const here = sampleAt(route, this.d);
    const g = sampleAt(route, Math.min(route.total, this.d + 15)).grade;
    this.power += (this._target(g) - this.power) * 0.35;
    const v = this.physics.step(1, this.power, here.grade, here.ele);
    const nd = Math.min(route.total, this.d + v);
    const after = sampleAt(route, nd);
    this.cadence = this.power < 40 ? 0 : Math.round(Math.max(68, 90 - Math.max(0, g) * 1.6 + 2 * Math.sin(this.t / 5)));
    const rel = this.power / this.ftp;
    const hrT = 95 + (this.hrMax - 95) * Math.min(1, 0.1 + rel * 0.6);
    this.hr += (hrT - this.hr) * (1 - Math.exp(-1 / 25));
    this.stats.add(1, { power: this.power, cadence: this.cadence, hr: this.hr, v, dEle: after.ele - here.ele, sample: {} });
    // El resto del grupo: más rápidos o más lentos según sus W/kg (en subida cuenta casi todo el peso)
    const me = this.ftp / this.kg;
    for (const rd of this.riders) {
      const ratio = rd.w / me, k = g > 2 ? ratio : g < -2 ? 1 : Math.cbrt(ratio);
      rd.d = Math.max(0, Math.min(route.total, rd.d + v * k * (1 + 0.05 * Math.sin(this.t / 40 + rd.jitter))));
    }
    this.d = nd; this.t += 1;
    return v;
  }

  // Lleva la simulación hasta la distancia d (m). Hacia atrás o con saltos grandes, se repite desde el inicio.
  advanceTo(d) {
    if (!this.route) return;
    if (d < this.d - 30) { this.reset(this.route, { ftp: this.ftp, riderKg: this.kg, bikeKg: this.physics.bikeKg }); }
    let n = 0;
    while (this.d < d - 0.5 && n++ < 40000) { if (this._step() <= 0.05 && this.d >= this.route.total) break; }
  }

  // Filas de la tabla: los más cercanos por delante y por detrás, y el usuario en medio
  board(n = 5) {
    const v = Math.max(2, this.stats.avgSpeed || this.physics.v || 5);
    const all = this.riders.map((r) => ({ ...r, me: false })).concat([{ name: 'Tú', flag: '', w: this.power / this.kg, d: this.d, me: true }]);
    all.sort((a, b) => b.d - a.d);
    const pos = all.findIndex((r) => r.me);
    const rows = all.slice(Math.max(0, pos - n), pos + n + 1).map((r) => ({
      name: r.name, flag: r.flag, me: r.me, km: Math.max(0, r.d) / 1000,
      gap: r.me ? 0 : (r.d - this.d) / v,
      wkg: r.me ? this.power / this.kg : r.w * (0.85 + 0.15 * Math.sin(this.t / 13 + r.jitter)),
      place: all.indexOf(r) + 1,
    }));
    return { rows, pos: pos + 1, total: all.length };
  }
}

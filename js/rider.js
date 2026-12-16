// Ciclista 3D: carga el modelo (carretera o montaña) y anima pedaleo, piernas y ruedas.
/* global Cesium */
import { RIDER_PARAMS } from './rider-params.js?v=29';

const NODES = ['wheel_front', 'wheel_rear', 'crank', 'pedal_R', 'pedal_L',
  'thigh_R', 'shin_R', 'foot_R', 'thigh_L', 'shin_L', 'foot_L'];

export class Rider {
  constructor(viewer) {
    this.viewer = viewer;
    this.model = null;
    this.kind = null;
    this.crankAngle = 0;
    this.wheelAngle = 0;
    this.nodes = {};
    this._m3 = new Cesium.Matrix3();
    this._t = new Cesium.Cartesian3();
  }

  async load(kind) {
    if (this.kind === kind && this.model) return;
    if (this.model) { this.viewer.scene.primitives.remove(this.model); this.model = null; }
    this.kind = kind;
    this.p = RIDER_PARAMS[kind];
    let model;
    this.busy = true;
    try {
      for (let attempt = 1; ; attempt++) {
        try {
          model = await Promise.race([
            Cesium.Model.fromGltfAsync({
              url: `models/ciclista_${kind}.glb?v=12`,
              modelMatrix: Cesium.Matrix4.IDENTITY.clone(),
              shadows: Cesium.ShadowMode.DISABLED,
              backFaceCulling: true,
            }),
            new Promise((_, rej) => setTimeout(() => rej(new Error('tiempo agotado')), 20000)),
          ]);
          break;
        } catch (e) {
          if (attempt >= 3) throw e;
          await new Promise((r) => setTimeout(r, 1000 * attempt));
        }
      }
    } finally {
      this.busy = false;
    }
    if (this.kind !== kind || this.model) { model.destroy?.(); return; } // cambió o ya hay otro cargado
    // Menos reflejo del cielo: si no, los colores oscuros (culotte, cuadro) se ven grisáceos
    model.imageBasedLighting.imageBasedLightingFactor = new Cesium.Cartesian2(1.0, 0.1);
    this.viewer.scene.primitives.add(model);
    this.model = model;
    this.nodes = {};
    await new Promise((res) => (model.ready ? res() : model.readyEvent.addEventListener(res)));
    for (const n of NODES) this.nodes[n] = model.getNode(n);
    this.pose();
  }

  set show(v) { if (this.model) this.model.show = v; }

  // Coloca el modelo: posición sobre el suelo, rumbo (rad, 0 = norte, horario) y pendiente (%).
  place(position, heading, gradePct) {
    if (!this.model) return;
    const hpr = new Cesium.HeadingPitchRoll(heading - Math.PI / 2, Math.atan(gradePct / 100), 0);
    Cesium.Transforms.headingPitchRollToFixedFrame(position, hpr, undefined, undefined, this.model.modelMatrix);
  }

  // speed en m/s, cadence en rpm
  animate(dt, speed, cadence) {
    if (!this.model || !this.p) return;
    this.wheelAngle = (this.wheelAngle + (speed / this.p.wheelR) * dt) % (2 * Math.PI);
    this.crankAngle = (this.crankAngle + (cadence / 60) * 2 * Math.PI * dt) % (2 * Math.PI);
    this.pose();
  }

  _set(name, x, y, z, angle) {
    const n = this.nodes[name];
    if (!n) return;
    Cesium.Matrix3.fromRotationX(angle, this._m3);
    this._t.x = x; this._t.y = y; this._t.z = z;
    n.matrix = Cesium.Matrix4.fromRotationTranslation(this._m3, this._t);
  }

  pose() {
    const p = this.p;
    if (!p) return;
    this._set('wheel_rear', 0, p.axleR[1], p.axleR[2], this.wheelAngle);
    this._set('wheel_front', 0, p.axleF[1], p.axleF[2], this.wheelAngle);
    this._set('crank', 0, p.bb[1], p.bb[2], this.crankAngle);
    for (const [side, sx, phase] of [['R', -1, 0], ['L', 1, Math.PI]]) {
      const a = this.crankAngle + phase;
      // pedal: biela derecha apunta hacia abajo con ángulo 0
      const py = p.bb[1] - p.crank * Math.cos(a);
      const pz = p.bb[2] - p.crank * Math.sin(a);
      this._set('pedal_' + side, 0, py, pz, 0);
      // tobillo un poco por encima y por detrás del eje del pedal, con algo de juego de tobillo
      const ank = Math.sin(a) * 0.012;
      const ay = py + p.ankleOff[0];
      const az = pz + p.ankleOff[1] + ank;
      // cinemática inversa en el plano y-z: rodilla hacia delante
      const hy = p.hip[1], hz = p.hip[2];
      let dy = ay - hy, dz = az - hz;
      let d = Math.hypot(dy, dz);
      const maxD = p.thigh + p.shin - 1e-3;
      if (d > maxD) { dy *= maxD / d; dz *= maxD / d; d = maxD; }
      const ux = dy / d, uz = dz / d; // (y, z) unitario hacia el tobillo
      const x = (p.thigh * p.thigh - p.shin * p.shin + d * d) / (2 * d);
      const h = Math.sqrt(Math.max(0, p.thigh * p.thigh - x * x));
      // perpendicular con componente hacia delante (+z)
      let py2 = -uz, pz2 = ux;
      if (pz2 < 0) { py2 = -py2; pz2 = -pz2; }
      const ky = hy + ux * x + py2 * h;
      const kz = hz + uz * x + pz2 * h;
      const lx = sx * p.legX;
      // ángulo para que el eje local -y apunte de un punto a otro: atan2(-dz, -dy)
      this._set('thigh_' + side, lx, hy, hz, Math.atan2(-(kz - hz), -(ky - hy)));
      this._set('shin_' + side, lx, ky, kz, Math.atan2(-(az - kz), -(ay - ky)));
      this._set('foot_' + side, lx, ay, az, -Math.sin(a) * 0.12 - 0.05);
    }
  }

  destroy() {
    if (this.model) this.viewer.scene.primitives.remove(this.model);
    this.model = null;
  }
}

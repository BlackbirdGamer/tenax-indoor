// Ciclista 3D: carga el modelo (carretera o montaña) y anima pedaleo, piernas y ruedas.
/* global Cesium */
import { RIDER_PARAMS, riderSet, coastCrank } from './rider-params.js?v=196';

const NODES = ['wheel_front', 'wheel_rear'];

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
    const set = riderSet(kind);
    if (this.kind === kind && this.model && this.p?.key === set.key) return;
    if (this.model) { this.viewer.scene.primitives.remove(this.model); this.model = null; }
    this.kind = kind;
    this.p = set;
    let model;
    this.busy = true;
    try {
      for (let attempt = 1; ; attempt++) {
        try {
          model = await Promise.race([
            Cesium.Model.fromGltfAsync({
              url: this.p.url,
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
    // Pedaleo: animación de una vuelta de biela; el instante lo marca el ángulo de la biela
    model.activeAnimations.animateWhilePaused = true;
    {
      try {
        model.activeAnimations.addAll({
          loop: Cesium.ModelAnimationLoop.REPEAT,
          animationTime: () => (((this.crankAngle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * 0.9999,
        });
      } catch (e) { console.warn('Sin animación de pedaleo', e); }
    }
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
    this.crankAngle = coastCrank(this.crankAngle, cadence, dt);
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
  }

  destroy() {
    if (this.model) this.viewer.scene.primitives.remove(this.model);
    this.model = null;
  }
}

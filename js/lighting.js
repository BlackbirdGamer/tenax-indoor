// Luces y sombras avanzadas del modo cartoon («tipo rayos, en baja calidad»):
//  - sombras del sol de verdad (edificios, árboles, público y ciclistas las echan sobre la calle), en un cuadro de
//    170 m alrededor del ciclista;
//  - oclusión ambiental (rincones y bajos de las fachadas algo más oscuros);
//  - resplandor al anochecer y de noche (ventanas encendidas, farolas, sol bajo).
// No es trazado de rayos real: son las técnicas clásicas que lo imitan y que un navegador puede mover.
// Calidad: 'auto' (ordenador con tarjeta gráfica: avanzadas; móvil, tablet o equipo justo: básicas, y si bajan de
// 28 imágenes por segundo se desactivan solas), 'basic' o 'high'.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const AUTO_KEY = 'rodillo3d.lightAuto';
const SPAN = 85; // media anchura (m) del cuadro con sombras alrededor del ciclista

export class Lighting {
  constructor(sc) {
    this.sc = sc;
    this.mode = 'auto';
    this.high = false;
    this._t = 0; this._n = 0; this._slow = 0; this._mark = 0;
    this._dir = new THREE.Vector3(-0.45, 0.8, 0.35).normalize();
  }

  // ¿Puede este aparato con las luces avanzadas? (solo para 'auto')
  capable() {
    const sc = this.sc;
    if (sc.mobile || sc.ctxLost) return false;
    try { if (localStorage.getItem(AUTO_KEY) === 'basic') return false; } catch { /* sin almacenamiento */ }
    if ((navigator.hardwareConcurrency || 4) < 4) return false;
    try {
      const gl = sc.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
      if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return false; // sin tarjeta gráfica
    } catch { /* sin dato: se prueba y, si va lento, se quita solo */ }
    return true;
  }

  setMode(mode) {
    this.mode = ['auto', 'basic', 'high'].includes(mode) ? mode : 'auto';
    this._apply(this.mode === 'high' || (this.mode === 'auto' && this.capable()));
  }

  _apply(high) {
    const sc = this.sc, r = sc.renderer, sun = sc.sunLight;
    if (!r || !sun) return;
    this.high = high;
    r.shadowMap.enabled = high;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    sun.castShadow = high;
    if (high) {
      const s = sun.shadow, c = s.camera;
      s.mapSize.set(2048, 2048);
      c.left = c.bottom = -SPAN; c.right = c.top = SPAN; c.near = 20; c.far = 700;
      c.updateProjectionMatrix();
      s.bias = -0.001; s.normalBias = 0;
      if (!sun.target.parent) sc.scene.add(sun.target);
      this._build();
    } else {
      this.composer?.dispose?.(); this.composer = null;
      this._rawShaders(0);
      if (sc._hemiI != null) { sc.hemi.intensity = sc._hemiI; sun.intensity = sc._sunI; }
      sc.scene.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    }
    this._mark = 0; this._t = 0; this._n = 0; this._slow = 0;
    // los programas de los materiales se rehacen con o sin sombras
    sc.scene.traverse((o) => { const m = o.material; if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true; });
  }

  _build() {
    const sc = this.sc, r = sc.renderer;
    const w = window.innerWidth, h = window.innerHeight, pr = Math.min(r.getPixelRatio(), 1.5);
    const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: 4 });
    const comp = new EffectComposer(r, rt);
    comp.setPixelRatio(pr); comp.setSize(w, h);
    comp.addPass(new RenderPass(sc.scene, sc.camera));
    const ao = new GTAOPass(sc.scene, sc.camera, w, h);
    ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 8, screenSpaceRadius: false });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 8 });
    ao.blendIntensity = 0.85;
    comp.addPass(ao); this.ao = ao;
    const bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0, 0.55, 0.82);
    comp.addPass(bloom); this.bloom = bloom;
    comp.addPass(new OutputPass());
    this.composer = comp;
  }

  resize() {
    if (!this.composer) return;
    this.composer.setSize(window.innerWidth, window.innerHeight);
  }

  // quién echa sombra y quién la recibe (los trozos del recorrido se van creando sobre la marcha)
  _markShadows() {
    const sc = this.sc, M = sc.mat;
    const ground = new Set([M.terrain, M.area, M.route, M.walk, M.road, M.line]);
    sc.scene.traverse((o) => {
      if (!o.isMesh) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!m || m.isShaderMaterial || m.isMeshBasicMaterial || m.isSpriteMaterial) return;
      const lit = m.isMeshLambertMaterial || m.isMeshToonMaterial || m.isMeshStandardMaterial || m.isMeshPhongMaterial;
      if (!lit) return;
      o.receiveShadow = !m.transparent;
      o.castShadow = !ground.has(m) && !m.transparent && !o.userData.nightOnly;
    });
    this._rawShaders(1);
  }

  // Cielo, lluvia, nieve y polvo escriben su color tal cual en pantalla. Con las luces avanzadas la imagen pasa
  // por una conversión final de color, así que esos materiales lo compensan (si no, el cielo saldría lavado).
  _rawShaders(v) {
    this.sc.scene.traverse((o) => {
      const m = o.material;
      if (!m || !m.isShaderMaterial || m.isRawShaderMaterial) return;
      if (!m.userData.tnxLin) {
        if (!v || !/void\s+main\s*\(\s*\)/.test(m.fragmentShader)) return;
        m.userData.tnxLin = { value: 0 };
        m.uniforms.tnxLin = m.userData.tnxLin;
        m.fragmentShader = m.fragmentShader.replace(/void\s+main\s*\(\s*\)/, 'uniform float tnxLin;\nvoid tnxMain()')
          + '\nvoid main(){ tnxMain(); if (tnxLin > 0.5) gl_FragColor.rgb = pow(max(gl_FragColor.rgb, vec3(0.0)), vec3(2.2)); }';
        m.needsUpdate = true;
      }
      m.userData.tnxLin.value = v;
    });
  }

  render(dt = 1 / 60) {
    const sc = this.sc, r = sc.renderer;
    if (!this.high || !this.composer) { r.render(sc.scene, sc.camera); return; }
    const sun = sc.sunLight, day = sc._day ?? 1, direct = sc._direct ?? 1;
    // el sol de las sombras sigue al ciclista (o a la cámara en la vista de pájaro)
    const g = sc._overview || !sc.riderGroup ? sc.camera.position : sc.riderGroup.position;
    if (sc._sunDir) this._dir.copy(sc._sunDir).normalize();
    // con el sol a menos de 9° las sombras serían larguísimas y saldrían rayas en el suelo: se quitan
    const lowSun = this._dir.y < 0.16;
    sun.castShadow = direct > 0.05 && !lowSun;
    // margen de profundidad según lo tumbado que esté el sol (un suelo llano visto de refilón necesita más),
    // para que la calzada no se haga sombra a sí misma
    const texel = 2 * SPAN / 2048, tanE = this._dir.y / Math.max(0.05, Math.hypot(this._dir.x, this._dir.z));
    sun.shadow.bias = -Math.min(2.2, 0.12 + 2.5 * texel / tanE) / 680;
    // con sombras de verdad, algo menos de luz ambiente y algo más de sol: la zona en sombra queda a la mitad de
    // la soleada (con el reparto normal apenas se distinguía) y lo que está al sol se ve casi igual que antes
    if (sc._hemiI != null) {
      const k = sun.castShadow ? Math.min(1, direct) : 0;
      sc.hemi.intensity = sc._hemiI * (1 - 0.4 * k);
      sun.intensity = sc._sunI * (1 + 0.7 * k);
    }
    // se mueve a saltos de 4 m para que el borde de las sombras no tiemble al avanzar
    const q = (v) => Math.round(v / 4) * 4;
    sun.target.position.set(q(g.x), g.y, q(g.z));
    sun.position.copy(sun.target.position).addScaledVector(this._dir, 320);
    sun.target.updateMatrixWorld();
    if (--this._mark <= 0) { this._markShadows(); this._mark = 45; }
    // resplandor: nada de día (deslumbraría las paredes blancas), suave al atardecer y más de noche
    this.bloom.strength = Math.max(0, Math.min(0.75, (0.7 - day) * 1.3));
    this.bloom.enabled = this.bloom.strength > 0.02;
    this.composer.render(dt);
    // vigilancia en 'auto': si el aparato no puede, se vuelve a las luces básicas y se recuerda
    if (this.mode === 'auto') {
      const now = performance.now();
      if (this._last) { this._t += now - this._last; this._n++; }
      this._last = now;
      if (this._t > 4000) {
        const fps = this._n * 1000 / this._t;
        this._t = 0; this._n = 0;
        if (document.visibilityState === 'visible' && fps < 28) this._slow++; else this._slow = 0;
        if (this._slow >= 2) {
          console.warn('Luces avanzadas desactivadas: ' + fps.toFixed(0) + ' imágenes por segundo');
          try { localStorage.setItem(AUTO_KEY, 'basic'); } catch { /* sin almacenamiento */ }
          this._apply(false);
        }
      }
    }
  }
}

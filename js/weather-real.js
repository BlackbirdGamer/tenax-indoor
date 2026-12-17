// Clima en los gráficos realistas (Cesium, vista de pájaro). Las teselas 3D de Google traen la luz
// «horneada», así que el clima se pinta encima con un filtro de la tarjeta gráfica: luz de la hora
// (noche azulada, ocaso cálido), cielo cubierto, niebla por distancia y sombras de nubes que se desplazan
// con el viento por el suelo. La lluvia y la nieve van en una capa ligera sobre la vista.
/* global Cesium */

const FS = `
  uniform sampler2D colorTexture;
  uniform sampler2D depthTexture;
  in vec2 v_textureCoordinates;
  uniform vec3 uTint; uniform float uDesat; uniform vec3 uFogCol; uniform float uFog;
  uniform float uCover; uniform float uShadow; uniform vec2 uWind; uniform mat3 uEyeToEnu; uniform vec3 uCamEnu;
  uniform float uFlash; uniform vec3 uSkyCol; uniform float uSky;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a*noise(p); p = p*2.03 + 7.1; a *= 0.5; } return v; }
  void main() {
    vec4 col = texture(colorTexture, v_textureCoordinates);
    float depth = texture(depthTexture, v_textureCoordinates).r;
    if (depth <= 0.0 || depth >= 0.99999) {
      // cielo
      vec3 c = mix(col.rgb, uSkyCol, uSky);
      out_FragColor = vec4(c * uTint + uFlash, col.a);
      return;
    }
    vec4 eye = czm_windowToEyeCoordinates(gl_FragCoord.xy, depth);
    vec3 e = eye.xyz / eye.w;
    float dist = length(e);
    vec3 c = col.rgb;
    // sombras de nubes sobre el suelo, que se mueven con el viento
    if (uShadow > 0.001) {
      vec3 p = uEyeToEnu * e + uCamEnu;
      float n = fbm((p.xy - uWind) / 700.0);
      float sh = smoothstep(1.0 - uCover - 0.1, 1.0 - uCover + 0.2, n);
      c *= 1.0 - uShadow * sh;
    }
    float g = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(c, vec3(g), uDesat) * uTint;
    float f = 1.0 - exp(-dist * uFog);
    c = mix(c, uFogCol, clamp(f, 0.0, 1.0));
    out_FragColor = vec4(c + uFlash, col.a);
  }`;

const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

export class RealWeather {
  constructor(sceneObj) {
    this.s = sceneObj;
    const v = sceneObj.viewer;
    this.u = {
      uTint: new Cesium.Cartesian3(1, 1, 1), uDesat: 0, uFogCol: new Cesium.Cartesian3(0.8, 0.84, 0.88), uFog: 0,
      uCover: 0, uShadow: 0, uWind: new Cesium.Cartesian2(0, 0), uEyeToEnu: new Cesium.Matrix3(), uCamEnu: new Cesium.Cartesian3(),
      uFlash: 0, uSkyCol: new Cesium.Cartesian3(0.6, 0.65, 0.7), uSky: 0,
    };
    const u = this.u;
    const uniforms = {};
    for (const k in u) uniforms[k] = () => u[k];
    this.stage = v.scene.postProcessStages.add(new Cesium.PostProcessStage({ fragmentShader: FS, uniforms }));
    this.wind = [0, 0];
    // Capa de lluvia y nieve
    const cv = document.createElement('canvas');
    cv.className = 'wx-overlay';
    document.getElementById(sceneObj.containerId).appendChild(cv);
    this.cv = cv; this.ctx = cv.getContext('2d');
    this.drops = [];
    this._m = { inv: new Cesium.Matrix3(), enu: new Cesium.Matrix4(), enuInv: new Cesium.Matrix4(), rot: new Cesium.Matrix3(), view: new Cesium.Matrix3() };
  }

  setOrigin(lat, lon) {
    this.origin = Cesium.Transforms.eastNorthUpToFixedFrame(Cesium.Cartesian3.fromDegrees(lon, lat, 0));
    Cesium.Matrix4.inverse(this.origin, this._m.enuInv);
    Cesium.Matrix4.getMatrix3(this._m.enuInv, this._m.rot);
  }

  update(w, dt) {
    const v = this.s.viewer, u = this.u, cur = w.cur;
    if (!v) return;
    if (!this.origin && w.lat != null) this.setOrigin(w.lat, w.lon);
    // Hora: mueve el sol de Cesium (cielo y atmósfera)
    if (w.ms && Math.abs((this._ms || 0) - w.ms) > 30e3) { this._ms = w.ms; v.clock.currentTime = Cesium.JulianDate.fromDate(new Date(w.ms)); }
    const day = w.daylight(), e = (w.sun?.elev ?? 0.8) * 180 / Math.PI;
    const dusk = Math.max(0, 1 - Math.abs(e - 2) / 12) * (1 - cur.cloud * 0.8);
    const heavy = Math.min(1, cur.rain * 1.2 + cur.storm * 0.5 + cur.snow * 0.3);
    // Tinte: noche azul y oscura, ocaso cálido, cubierto más apagado
    let tint = mix3([0.2, 0.25, 0.42], [1, 1, 1], day);
    tint = mix3(tint, [1.08, 0.86, 0.7], dusk * 0.7);
    const dim = 1 - 0.22 * cur.cloud - 0.18 * heavy;
    u.uTint.x = tint[0] * dim; u.uTint.y = tint[1] * dim; u.uTint.z = tint[2] * dim;
    u.uDesat = Math.min(0.7, cur.cloud * 0.3 + heavy * 0.25 + cur.fog * 0.3 + (1 - day) * 0.35);
    const fogC = mix3([0.08, 0.1, 0.16], [0.8, 0.83, 0.86], day).map((x) => x * (1 - 0.3 * heavy));
    u.uFogCol.x = fogC[0]; u.uFogCol.y = fogC[1]; u.uFogCol.z = fogC[2];
    u.uFog = 0.00003 + cur.fog * 0.0011 + cur.rain * 0.00015 + cur.snow * 0.0003;
    u.uSkyCol.x = fogC[0] * 0.95; u.uSkyCol.y = fogC[1] * 0.97; u.uSkyCol.z = fogC[2];
    u.uSky = Math.min(1, cur.cloud * 0.85 + cur.fog * 0.6);
    // Sombras de nubes: solo con sol y cielo a medio cubrir
    u.uCover = cur.cloud;
    u.uShadow = 0.38 * Math.max(0, Math.min(1, e / 10)) * Math.max(0, 1 - Math.abs(cur.cloud - 0.5) * 2.1) * (1 - cur.fog);
    const wdir = (w.windDir + 180) * Math.PI / 180;
    this.wind[0] += Math.sin(wdir) * cur.wind * dt * 1.5; this.wind[1] += Math.cos(wdir) * cur.wind * dt * 1.5;
    u.uWind.x = this.wind[0]; u.uWind.y = this.wind[1];
    u.uFlash = w.flash * 0.35;
    if (this.origin) {
      const cam = v.camera, m = this._m;
      Cesium.Matrix4.getMatrix3(cam.inverseViewMatrix, m.view);
      Cesium.Matrix3.multiply(m.rot, m.view, u.uEyeToEnu);
      Cesium.Matrix4.multiplyByPoint(m.enuInv, cam.positionWC, u.uCamEnu);
    }
    this._precip(w, dt, day);
  }

  // Lluvia y nieve en pantalla (vista de pájaro: caen hacia el suelo, inclinadas con el viento)
  _precip(w, dt, day) {
    const cv = this.cv, ctx = this.ctx, cur = w.cur;
    const amt = Math.max(cur.rain, cur.snow);
    const snow = cur.snow > cur.rain;
    if (amt < 0.02 && !w.flash) { if (this._drawn) { ctx.clearRect(0, 0, cv.width, cv.height); this._drawn = false; } return; }
    const dpr = Math.min(1.5, devicePixelRatio || 1);
    const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    ctx.clearRect(0, 0, W, H);
    this._drawn = true;
    const max = (this.s.mobile ? 260 : 520) * (snow ? 0.8 : 1);
    const n = Math.round(max * Math.min(1, amt * 1.1));
    while (this.drops.length < n) this.drops.push({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7, s: Math.random() });
    if (this.drops.length > n) this.drops.length = n;
    // Viento de lado respecto a la cámara
    const hdg = this.s.viewer.camera.heading;
    const wdir = (w.windDir + 180) * Math.PI / 180;
    const side = Math.sin(wdir - hdg) * cur.wind;
    const t = performance.now() / 1000;
    ctx.lineCap = 'round';
    if (snow) {
      ctx.fillStyle = `rgba(255,255,255,${0.75 * (0.4 + 0.6 * day)})`;
      ctx.beginPath();
      for (const d of this.drops) {
        d.y += dt * (0.05 + 0.07 * d.z); d.x += dt * (side * 0.006 * d.z + Math.sin(t * 1.4 + d.s * 30) * 0.01);
        if (d.y > 1) { d.y -= 1; d.x = Math.random(); }
        d.x = (d.x + 1) % 1;
        const r = (1 + 2.2 * d.z) * dpr;
        ctx.moveTo(d.x * W + r, d.y * H); ctx.arc(d.x * W, d.y * H, r, 0, 6.283);
      }
      ctx.fill();
    } else if (amt >= 0.02) {
      ctx.strokeStyle = `rgba(210,222,235,${(0.28 + 0.22 * cur.rain) * (0.4 + 0.6 * day)})`;
      ctx.lineWidth = 1.1 * dpr;
      ctx.beginPath();
      const vx = side * 0.012;
      for (const d of this.drops) {
        const vy = 1.1 + 0.9 * d.z;
        d.y += dt * vy; d.x += dt * vx * d.z;
        if (d.y > 1) { d.y -= 1; d.x = Math.random(); }
        d.x = (d.x + 1) % 1;
        const L = (0.025 + 0.03 * d.z);
        ctx.moveTo(d.x * W, d.y * H); ctx.lineTo((d.x - vx * L * 2) * W, (d.y - L) * H);
      }
      ctx.stroke();
    }
    if (w.flash > 0.01) { ctx.fillStyle = `rgba(235,240,255,${w.flash * 0.35})`; ctx.fillRect(0, 0, W, H); }
  }
}

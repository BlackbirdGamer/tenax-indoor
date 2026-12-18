// Clima en los gráficos cartoon (Three.js): cielo con nubes que se mueven con el viento, estrellas, sol,
// luz según la hora, niebla, lluvia y nieve animadas en la tarjeta gráfica (sin coste de CPU), relámpagos,
// suelo mojado o nevado y faro de la bici de noche.
import * as THREE from 'three';

const C = (h) => new THREE.Color(h);
const SKY = {
  day: [C('#5fa8e6'), C('#cfe6f5')], dusk: [C('#3c5c9c'), C('#f2b27a')], night: [C('#08122a'), C('#1a2747')],
  grey: [C('#8f99a4'), C('#c2c8ce')], dark: [C('#5d6670'), C('#8d959d')],
};

const NOISE = `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a*noise(p); p = p*2.03 + 7.1; a *= 0.5; } return v; }
`;

function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: SKY.day[0].clone() }, bottom: { value: SKY.day[1].clone() }, sunDir: { value: new THREE.Vector3(0, 1, 0) },
      sunCol: { value: C('#fff4d6') }, sunVis: { value: 1 }, glow: { value: C('#ffb070') }, glowAmt: { value: 0 },
      cover: { value: 0.3 }, cloudLit: { value: C('#ffffff') }, cloudDark: { value: C('#b9c3cc') },
      wind: { value: new THREE.Vector2() }, stars: { value: 0 }, flash: { value: 0 },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform vec3 top, bottom, sunDir, sunCol, glow, cloudLit, cloudDark; uniform float sunVis, glowAmt, cover, stars, flash; uniform vec2 wind;
      varying vec3 vDir;
      ${NOISE}
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(bottom, top, smoothstep(0.0, 0.45, h));
        float sd = max(dot(d, sunDir), 0.0);
        col += glow * glowAmt * pow(sd, 6.0) * (1.0 - smoothstep(0.0, 0.5, h));
        // estrellas (de noche y con cielo despejado)
        if (stars > 0.01 && h > 0.05) {
          vec3 g3 = floor(d * 220.0);
          float s = step(0.9965, hash(g3.xz + g3.y * 17.3));
          col += vec3(s * stars * smoothstep(0.05, 0.3, h));
        }
        // sol
        col += sunCol * sunVis * (smoothstep(0.9993, 0.9997, sd) + 0.35 * pow(sd, 90.0));
        // nubes: capa a cierta altura proyectada sobre el cielo
        if (h > 0.0 && cover > 0.01) {
          vec2 uv = d.xz / (h + 0.12) * 1.6 + wind;
          float n = fbm(uv);
          float c = smoothstep(1.0 - cover - 0.12, 1.0 - cover + 0.28, n + 0.08 * cover);
          float shade = fbm(uv * 1.7 + 3.0);
          vec3 cc = mix(cloudLit, cloudDark, clamp(shade * 1.2 - 0.1 + cover * 0.35, 0.0, 1.0));
          cc += sunCol * sunVis * 0.25 * pow(sd, 4.0);
          col = mix(col, cc, c * smoothstep(0.0, 0.12, h));
        }
        col += vec3(0.85, 0.88, 1.0) * flash * 0.6;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

// Lluvia: rayas que caen inclinadas por el viento; nieve: copos que se mecen. La posición la calcula la
// tarjeta gráfica a partir del tiempo: el procesador no mueve ni una gota.
function precipitation(count, snow) {
  const seed = new Float32Array(count * (snow ? 3 : 6));
  const end = new Float32Array(snow ? 0 : count * 2);
  for (let i = 0; i < count; i++) {
    const s = [Math.random(), Math.random(), Math.random()];
    if (snow) seed.set(s, i * 3);
    else { seed.set(s, i * 6); seed.set(s, i * 6 + 3); end[i * 2 + 1] = 1; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(seed, 3));
  if (!snow) g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
  const box = snow ? new THREE.Vector3(30, 20, 30) : new THREE.Vector3(28, 20, 28);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 }, uBox: { value: box }, uVel: { value: new THREE.Vector3(0, snow ? -1.1 : -10, 0) }, uCol: { value: C(snow ? '#ffffff' : '#c9d6e2') }, uOp: { value: 0 }, uPx: { value: 1 } },
    vertexShader: `
      uniform float uTime, uPx; uniform vec3 uBox, uVel; ${snow ? '' : 'attribute float aEnd;'} varying float vA;
      void main(){
        vec3 s = position;
        vec3 p = s * uBox + uVel * uTime * (0.8 + 0.4 * s.z);
        ${snow ? 'p.x += sin(uTime * 1.3 + s.y * 40.0) * 0.6; p.z += cos(uTime * 1.1 + s.x * 40.0) * 0.6;' : ''}
        vec3 l = mod(p - cameraPosition + uBox * 0.5, uBox) - uBox * 0.5;
        vec3 w = cameraPosition + l;
        ${snow ? '' : 'w -= uVel * 0.055 * aEnd; vA = 1.0 - aEnd * 0.8;'}
        vec4 mv = viewMatrix * vec4(w, 1.0);
        float dist = length(l);
        ${snow ? 'vA = 1.0; gl_PointSize = clamp(uPx * 120.0 / -mv.z, 1.5 * uPx, 12.0 * uPx);' : ''}
        vA *= smoothstep(1.2, 3.0, dist) * (1.0 - smoothstep(uBox.x * 0.32, uBox.x * 0.5, dist));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uCol; uniform float uOp; varying float vA;
      void main(){
        ${snow ? 'vec2 q = gl_PointCoord - 0.5; float r = 1.0 - smoothstep(0.2, 0.5, length(q));' : 'float r = 1.0;'}
        gl_FragColor = vec4(uCol, uOp * vA * r);
      }`,
  });
  const o = snow ? new THREE.Points(g, m) : new THREE.LineSegments(g, m);
  o.frustumCulled = false;
  o.renderOrder = 10;
  o.visible = false;
  o.userData.count = count;
  return o;
}

export class ToonWeather {
  constructor(sc) {
    this.sc = sc;
    const mobile = sc.mobile;
    sc.sky.material.dispose();
    sc.sky.material = skyMaterial();
    this.u = sc.sky.material.uniforms;
    this.rain = precipitation(mobile ? 2600 : 5200, false);
    this.snow = precipitation(mobile ? 1600 : 3200, true);
    this.snow.material.uniforms.uPx.value = sc.renderer.getPixelRatio();
    sc.scene.add(this.rain, this.snow);
    this.baseFog = [sc.scene.fog.near, sc.scene.fog.far];
    // Faro de la bici (solo de noche)
    this.lamp = new THREE.SpotLight(0xfff1d0, 0, 45, 0.5, 0.6, 1);
    this.lamp.position.set(0, 1.1, 0);
    this.lamp.target.position.set(0, 0, 14); // la bici mira hacia +z de su grupo
    sc.riderGroup.add(this.lamp, this.lamp.target);
    this.tmp = { a: new THREE.Color(), b: new THREE.Color(), c: new THREE.Color(), d: new THREE.Color() };
    this.wind = new THREE.Vector2();
  }

  update(w, dt) {
    const sc = this.sc, u = this.u, T = this.tmp;
    const cur = w.cur;
    const elev = w.sun?.elev ?? 0.8, az = w.sun?.az ?? 3.5;
    const day = w.daylight();
    const e = elev * 180 / Math.PI;
    // Dirección del sol en la escena (x = este, y = arriba, z = sur)
    const ce = Math.cos(Math.max(elev, -0.3));
    const sun = new THREE.Vector3(Math.sin(az) * ce, Math.sin(Math.max(elev, -0.3)), -Math.cos(az) * ce);
    u.sunDir.value.copy(sun);
    const dusk = Math.max(0, 1 - Math.abs(e - 2) / 12) * (1 - cur.cloud * 0.8); // tonos de amanecer y atardecer
    const cloud = cur.cloud, heavy = Math.min(1, cur.rain * 1.2 + cur.storm * 0.5 + cur.snow * 0.3);
    // Colores del cielo: noche → día, con el tono del ocaso, y gris según las nubes
    const mixPair = (i) => {
      const c = T.a.copy(SKY.night[i]).lerp(SKY.day[i], day);
      c.lerp(SKY.dusk[i], dusk * (i ? 0.85 : 0.45));
      const g = T.b.copy(SKY.grey[i]).lerp(SKY.dark[i], heavy).multiplyScalar(0.18 + 0.82 * day);
      return c.lerp(g, Math.min(1, cloud * 0.95 + cur.fog * 0.5)).clone();
    };
    const top = mixPair(0), hor = mixPair(1);
    if (cur.fog > 0.05) hor.lerp(T.c.set('#c9cfd4').multiplyScalar(0.15 + 0.85 * day), cur.fog * 0.8);
    u.top.value.copy(top); u.bottom.value.copy(hor);
    u.glow.value.set(e < 4 ? '#ff8a4a' : '#ffc890'); u.glowAmt.value = dusk * 0.9;
    u.sunVis.value = Math.max(0, Math.min(1, (e + 1) / 3)) * Math.max(0, 1 - cloud * 1.15) * (1 - cur.fog);
    u.sunCol.value.set(e < 8 ? '#ffb878' : '#fff4d6');
    u.cover.value = Math.min(1, cloud * 1.02);
    u.cloudLit.value.copy(T.a.set('#ffffff').lerp(T.b.set('#ffc9a0'), dusk * 0.7).multiplyScalar(0.12 + 0.88 * day)).lerp(T.c.set('#9ba3ab').multiplyScalar(0.2 + 0.8 * day), heavy * 0.7);
    u.cloudDark.value.copy(T.a.set('#b9c3cc').lerp(T.b.set('#59616b'), heavy * 0.85 + cloud * 0.15).multiplyScalar(0.12 + 0.88 * day));
    u.stars.value = Math.max(0, 1 - day * 2.5) * (1 - cloud) * (1 - cur.fog);
    // Viento: las nubes avanzan hacia donde sopla
    const wdir = (w.windDir + 180) * Math.PI / 180, ws = cur.wind;
    this.wind.x += Math.sin(wdir) * ws * dt * 0.0016;
    this.wind.y += -Math.cos(wdir) * ws * dt * 0.0016;
    u.wind.value.copy(this.wind);
    u.flash.value = w.flash;
    const bg = sc.scene.background;
    if (bg?.isColor) bg.copy(hor);

    // Niebla (y algo menos de visibilidad con lluvia o nieve)
    const f = sc.scene.fog;
    f.color.copy(hor);
    const vis = 1 - Math.min(1, cur.fog * 0.97 + cur.rain * 0.3 + cur.snow * 0.35);
    f.near = 6 + (this.baseFog[0] - 6) * vis * vis;
    f.far = Math.max(60, this.baseFog[1] * (0.12 + 0.88 * vis));

    // Luces
    const direct = Math.max(0, Math.min(1, e / 12)) * (1 - cloud * 0.8) * (1 - cur.fog * 0.6);
    sc.sunLight.position.copy(sun);
    sc._sunDir = sun; sc._day = day; sc._direct = direct; // para las luces avanzadas (lighting.js)
    sc.sunLight.color.copy(T.a.set('#fff6e6').lerp(T.b.set('#ffad6a'), Math.max(0, 1 - e / 15)));
    sc.sunLight.intensity = 1.7 * direct + w.flash * 1.5;
    const amb = 0.5 + (1.35 - 0.5) * day * (1 - 0.18 * heavy);
    sc.hemi.intensity = amb * (1 + 0.25 * cloud * day) + w.flash * 2.2;
    sc.hemi.color.copy(T.a.set('#f4f9ff').lerp(T.b.set('#6f86c4'), 1 - day));
    sc.hemi.groundColor.copy(T.a.set('#cfc6b0').lerp(T.b.set('#3a3a48'), 1 - day));
    if (sc.shadow) sc.shadow.material.opacity = 0.08 + 0.16 * direct;
    sc._hemiI = sc.hemi.intensity; sc._sunI = sc.sunLight.intensity; // valores base (lighting.js los reparte de otra forma con sombras)
    this.lamp.intensity = day < 0.55 ? (0.55 - day) * 2 * 18 : 0;

    // Lluvia y nieve
    const r = this.rain, s = this.snow;
    const t = (this._t = (this._t || 0) + dt);
    const wx = Math.sin(wdir) * ws, wz = -Math.cos(wdir) * ws;
    r.visible = cur.rain > 0.02;
    if (r.visible) {
      const ru = r.material.uniforms;
      ru.uTime.value = t;
      ru.uVel.value.set(wx * 0.55, -10 - cur.rain * 2, wz * 0.55);
      ru.uOp.value = (0.32 + 0.25 * cur.rain) * (0.35 + 0.65 * day) + w.flash * 0.3;
      r.geometry.setDrawRange(0, Math.round(r.userData.count * Math.min(1, cur.rain * 1.1)) * 2);
    }
    s.visible = cur.snow > 0.02;
    if (s.visible) {
      const su = s.material.uniforms;
      su.uTime.value = t;
      su.uVel.value.set(wx * 0.7, -1.1, wz * 0.7);
      su.uOp.value = 0.9 * (0.35 + 0.65 * day);
      s.geometry.setDrawRange(0, Math.round(s.userData.count * Math.min(1, cur.snow * 1.15)));
    }

    // Suelo mojado (más oscuro) o nevado (blanco)
    const m = sc.mat;
    const wet = 1 - 0.32 * w.wet;
    for (const k of ['road', 'route', 'walk', 'line']) m[k]?.color.setScalar(wet);
    const cv = w.cover * 0.85;
    for (const k of ['terrain', 'area']) {
      if (!m[k]) continue;
      m[k].color.setScalar((1 - 0.25 * w.wet) * (1 - 0.55 * cv));
      m[k].emissive.setScalar(0.5 * cv * (0.3 + 0.7 * day));
    }
    if (m.roofs?.emissive) m.roofs.emissive.setScalar(0.35 * cv * (0.3 + 0.7 * day));
    // ventanas encendidas: empiezan con el ocaso y están todas a pleno de noche cerrada
    const lit = Math.min(1, Math.max(0, (0.6 - day) / 0.45));
    if (m.walls?.userData.uWinLit) m.walls.userData.uWinLit.value = lit;
    // farolas: se encienden un poco después que las ventanas, de golpe como las de verdad
    const lamps = day < 0.35 ? 1 : 0;
    if (m.lampBulb && m.lampBulb.opacity !== lamps) {
      m.lampBulb.opacity = lamps; m.lampPool.opacity = lamps * 0.6;
      sc.scene.traverse((o) => { if (o.userData.nightOnly) o.visible = lamps > 0; });
    }
  }
}

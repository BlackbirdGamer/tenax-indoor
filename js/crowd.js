// Gente con cuerpo de verdad para el público y los avituallamientos (DEPARTAMENTO de Diseño).
// Cuerpos: el mismo cuerpo MPFB del ciclista (hombre y mujer) con su ropa de calle, simplificado en Blender
// (tools/build_crowd.py -> models/publico.bin, 2 niveles de detalle).
// Movimientos: Mesh2Motion (CC0). Capturas reales: animar con 2 brazos, con 1 y tender algo; a mano: aplaudir,
// saludar, esperar de pie, brazos cruzados y andar.
// Rendimiento: todo el movimiento lo hace la tarjeta gráfica. Cada grupo es un InstancedMesh por cuerpo; la animación se
// lee de una textura de huesos compartida (una fila por fotograma), así que el procesador no toca a nadie salvo a
// los que andan y a los que llevan algo en la mano. Lejos se usa el cuerpo de 850 triángulos.
import * as THREE from 'three';

const URL = 'models/publico.bin?v=2';
const SEXES = ['hombre', 'mujer'];
export const CLIP_OF = { cheer: ['cheer2', 'cheer1', 'give'], wave: ['wave'], clap: ['clap'], idle: ['idle', 'idle2', 'arms'], give: ['offer'], walk: ['walk'], photo: ['photo', 'photo', 'photok'] };
const time = { value: 0 }, rain = { value: 0 };
let rainOn = false, rainVer = 0;
// Lluvia (pedido del CEO): la gente saca el paraguas o se pone el poncho. on/off lo decide el clima (cartoon.applyWeather).
export function setCrowdRain(on) { if (on === rainOn) return; rainOn = on; rain.value = on ? 1 : 0; rainVer++; }
const PONCHO = ['#f2d21b', '#e8eef2', '#2f6fd0', '#d93a32', '#4b5320', '#ff6a13', '#1d2a44', '#e85d9a'];
const CELL = 12; // m
let D = null, loading = null;

const phone = () => document.documentElement.classList.contains('m') && Math.min(screen.width, screen.height) < 600;
export const NEAR = () => (phone() ? 18 : 35); // m: más cerca, cuerpo detallado

export function crowdTick(t) { time.value = t; }
export const crowdData = () => D;
export function loadCrowd() {
  return (loading ||= fetch(URL).then((r) => { if (!r.ok) throw new Error('publico.bin ' + r.status); return r.arrayBuffer(); }).then(parse)
    .catch((e) => { console.warn('[crowd]', e); loading = null; return null; }));
}

function parse(buf) {
  const n = new DataView(buf).getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const base = 4 + n, at = (T, off, len) => new T(buf, base + off, len);
  const B = meta.bones.length, W = B * 3;
  const total = SEXES.reduce((s, k) => s + meta.bodies[k].frames, 0);
  const tex = new Uint16Array(W * 4 * total);
  const rowOf = {};
  let row = 0;
  const hand = {}, HB = meta.bones.indexOf('hand_r');
  for (const sex of SEXES) {
    const b = meta.bodies[sex], src = at(Uint16Array, b.bones, b.frames * W * 4);
    tex.set(src, row * W * 4);
    rowOf[sex] = row;
    // mano derecha (para lo que llevan en la mano): 3x4 por fotograma en float
    const h = new Float32Array(b.frames * 12);
    for (let f = 0; f < b.frames; f++) for (let k = 0; k < 12; k++) h[f * 12 + k] = THREE.DataUtils.fromHalfFloat(src[(f * W + HB * 3) * 4 + k]);
    hand[sex] = { m: h, palm: new THREE.Vector3(...b.hand) };
    row += b.frames;
  }
  const boneTex = new THREE.DataTexture(tex, W, total, THREE.RGBAFormat, THREE.HalfFloatType);
  boneTex.minFilter = boneTex.magFilter = THREE.NearestFilter; boneTex.needsUpdate = true;
  const geo = {};
  for (const sex of SEXES) geo[sex] = meta.bodies[sex].lods.map((L) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(at(Float32Array, L.pos, L.n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(at(Int8Array, L.nrm, L.n * 4), 4, true));
    g.setAttribute('cSkin', new THREE.BufferAttribute(at(Uint8Array, L.ski, L.n * 4), 4));
    g.setAttribute('cWeight', new THREE.BufferAttribute(at(Uint8Array, L.skw, L.n * 4), 4, true));
    g.setAttribute('cReg', new THREE.BufferAttribute(at(Uint8Array, L.reg, L.n * 2), 2));
    g.setIndex(new THREE.BufferAttribute(L.idx32 ? at(Uint32Array, L.idx, L.tris * 3) : at(Uint16Array, L.idx, L.tris * 3), 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.4);
    return g;
  });
  D = { meta, boneTex, rowOf, geo, hand, mat: makeMaterial(boneTex) };
  return D;
}

// Material Lambert con la piel (skinning) por instancia y los colores de cada región.
function makeMaterial(boneTex) {
  const m = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  m.onBeforeCompile = (s) => {
    s.uniforms.uBones = { value: boneTex }; s.uniforms.uTime = time; s.uniforms.uRain = rain;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
uniform highp sampler2D uBones; uniform float uTime;
attribute vec4 cSkin; attribute vec4 cWeight; attribute vec2 cReg;
attribute vec4 iAnim; attribute vec4 iColA; attribute vec4 iColB; uniform float uRain;
varying vec3 vCrowd; varying float vCut; varying vec3 vRest; varying float vCamo;
vec3 crowdC(float f) { float r = floor(f / 65536.0), g = floor((f - r * 65536.0) / 256.0), b = f - r * 65536.0 - g * 256.0;
  return pow(vec3(r, g, b) / 255.0, vec3(2.2)); }
mat4 crowdB(float b, int row) { int x = int(b + 0.5) * 3;
  return transpose(mat4(texelFetch(uBones, ivec2(x, row), 0), texelFetch(uBones, ivec2(x + 1, row), 0), texelFetch(uBones, ivec2(x + 2, row), 0), vec4(0.0, 0.0, 0.0, 1.0))); }`)
      .replace('#include <beginnormal_vertex>', `
int cRow = int(iAnim.x + mod(floor(uTime * 24.0 * iAnim.w + iAnim.z), iAnim.y));
mat4 cSK = cWeight.x * crowdB(cSkin.x, cRow) + cWeight.y * crowdB(cSkin.y, cRow) + cWeight.z * crowdB(cSkin.z, cRow) + cWeight.w * crowdB(cSkin.w, cRow);
vec3 objectNormal = normalize(mat3(cSK) * normal);
float cIn = 0.0, cPonchoOff = 0.0;
{ float rg = cReg.x, fl = iColB.w;
  float shortS = mod(fl, 2.0), shorts = mod(floor(fl / 2.0), 2.0), camo = mod(floor(fl / 4.0), 2.0), dsock = mod(floor(fl / 8.0), 2.0);
  float poncho = uRain * mod(floor(fl / 16.0), 2.0), pci = floor(fl / 32.0);
  if (poncho > 0.5) shortS = 0.0;
  float cutOn = rg > 0.5 && rg < 2.5 ? shortS : rg > 2.5 && rg < 4.5 ? shorts : 0.0;
  vCut = cutOn > 0.5 ? cReg.y - 128.0 : -1.0;
  vCamo = camo * step(0.5, rg) * step(rg, 4.5);
  // piel bajo manga o pernera largas (10, 11) y calcetín bajo el pantalón largo (9): hacia dentro, que no asome
  cIn = rg > 9.5 && rg < 10.5 ? 1.0 - shortS : rg > 10.5 || (rg > 8.5 && rg < 9.5) ? 1.0 - shorts : 0.0;
  if (rg > 9.5) rg = 0.0;
  vec3 c = rg < 0.5 ? crowdC(iColA.x) * (cReg.y / 128.0) : rg < 1.5 ? crowdC(iColA.z) : rg < 2.5 ? crowdC(iColA.w)
    : rg < 3.5 ? crowdC(iColB.x) : rg < 4.5 ? crowdC(iColB.y) : rg < 5.5 ? crowdC(iColB.z) : rg < 6.5 ? mix(crowdC(iColB.z), vec3(0.8), 0.6)
    : rg < 7.5 ? crowdC(iColA.y) : rg < 8.5 ? vec3(0.015) : mix(vec3(0.75), vec3(0.02), dsock);
  // poncho con capucha: la prenda de arriba y el pelo del color del poncho, algo más holgado
  if (poncho > 0.5 && (rg > 0.5 && rg < 2.5 || rg > 6.5 && rg < 7.5)) {
    vec3 pcol[8] = vec3[8](vec3(0.89, 0.64, 0.01), vec3(0.8, 0.86, 0.89), vec3(0.03, 0.16, 0.63), vec3(0.69, 0.04, 0.03), vec3(0.07, 0.09, 0.01), vec3(1.0, 0.14, 0.01), vec3(0.01, 0.02, 0.06), vec3(0.79, 0.11, 0.31));
    c = pcol[int(pci)]; vCamo = 0.0; cPonchoOff = rg > 6.5 ? 0.02 : 0.03; }
  vCrowd = c; vRest = position; }`)
      .replace('#include <begin_vertex>', 'vec3 transformed = (cSK * vec4(position - normal * (0.025 * cIn - cPonchoOff), 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vCrowd; varying float vCut; varying vec3 vRest; varying float vCamo;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
if (vCut > 0.0) discard;
vec3 cc = vCrowd;
if (vCamo > 0.5) { vec3 p = vRest; float n = sin(p.x * 23.0 + sin(p.y * 17.0) * 2.0) + sin(p.y * 19.0 + p.z * 29.0) + sin(p.z * 21.0 - p.x * 13.0 + p.y * 7.0);
  cc = n > 1.0 ? vec3(0.012, 0.016, 0.006) : n > 0.0 ? vec3(0.06, 0.075, 0.025) : n > -1.0 ? vec3(0.13, 0.1, 0.045) : vec3(0.035, 0.055, 0.016); }
diffuseColor.rgb *= cc;`);
  };
  m.customProgramCacheKey = () => 'crowd2';
  return m;
}

// Paraguas (en la palma derecha; el palo sube 0,8 m) y cámara de fotógrafo con flash
const _um = {};
function umbrella(color, r) {
  const g = new THREE.Group(), mat = _um[color] ||= new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
  const R = 0.5 + r * 0.15;
  const canopy = new THREE.Mesh(_um['c' + R.toFixed(2)] ||= new THREE.ConeGeometry(R, 0.28, 8, 1, true), mat); canopy.position.y = 0.72;
  const pole = new THREE.Mesh(_um.pole ||= new THREE.CylinderGeometry(0.008, 0.008, 0.82, 5), _um.pm ||= new THREE.MeshLambertMaterial({ color: '#2a2b2e' })); pole.position.y = 0.34;
  g.add(canopy, pole);
  return g;
}
export function photoCamera() {
  const g = new THREE.Group(), k = _um.cam ||= new THREE.MeshLambertMaterial({ color: '#17181b' });
  const body = new THREE.Mesh(_um.cb ||= new THREE.BoxGeometry(0.14, 0.1, 0.08), k); body.position.set(-0.05, 0.02, 0.03);
  const lens = new THREE.Mesh(_um.cl ||= new THREE.CylinderGeometry(0.035, 0.04, 0.14, 10), k); lens.rotation.x = Math.PI / 2; lens.position.set(-0.05, 0.02, -0.07);
  const flash = new THREE.Mesh(_um.fl ||= new THREE.SphereGeometry(0.09, 8, 6), _um.fm ||= new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }));
  flash.position.set(-0.05, 0.12, -0.05); flash.visible = false;
  g.add(body, lens, flash); g.scale.setScalar(1.3);
  return { cam: g, flash };
}
const hex = (c) => { const k = new THREE.Color(c); return Math.round(k.r * 255) * 65536 + Math.round(k.g * 255) * 256 + Math.round(k.b * 255); };
const hash = (a, b = 0) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul((b | 0) + 1013, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const TRIM = ['#f2f2ee', '#1d1d1d', '#d8d2c0', '#ff6a13'], SHOES = ['#f2f2ee', '#1d1d1d', '#8a8f96', '#f2f2ee', '#3b4a6b'];

// Gente de un sitio (un tramo de público, un puesto...). list: { x, y, z, yaw, seed, do: 'cheer'|'wave'|'clap'|'idle'|'give'|'walk',
//   sex?, skin, hair, shirt, pants, soldier?, hold? (Object3D en la mano derecha), walk? (lo mueve quien llame con setPos) }
// La gente aparece cuando publico.bin ya está cargado (normalmente al momento).
export class Crowd {
  constructor(list) {
    this.group = new THREE.Group();
    this.group.userData.crowd = true;
    this.list = list;
    this.meshes = null;
    if (D) this._build(); else loadCrowd().then((d) => { if (d && !this.dead) this._build(); });
  }
  _build() {
    const by = { hombre: [], mujer: [] };
    this.list.forEach((p, i) => {
      const s = (p.seed * 1000) | 0, h = (k) => hash(s, k);
      p.sex ||= h(11) < 0.45 ? 'mujer' : 'hombre';
      by[p.sex].push(p);
      const names = CLIP_OF[p.do] || CLIP_OF.idle, clip = names[Math.floor(h(12) * names.length)];
      const [f0, len] = D.meta.clips[clip];
      p._anim = [D.rowOf[p.sex] + f0, len, Math.floor(h(13) * len), p.do === 'walk' ? 1 : 0.85 + h(14) * 0.3];
      p._clip = clip;
      const sc = p.soldier ? 1 : 0.93 + h(15) * 0.12, wide = 0.94 + h(16) * 0.14;
      p._scale = new THREE.Vector3(sc * wide, sc, sc * (0.96 + (wide - 1) * 0.6));
      // con lluvia: paraguas (de pie, sin moverse del sitio), poncho con capucha o nada
      const r = h(31), still = !p.walk && !p.hold && p.do !== 'photo';
      p._rainRole = p.soldier ? (r < 0.7 ? 2 : 0) : still && r < 0.45 ? 1 : r < 0.85 ? 2 : 0;
      const pc = p.soldier ? 4 : Math.floor(h(32) * PONCHO.length);
      const flags = (p.soldier ? 4 : (h(17) < 0.3 ? 1 : 0) + (h(18) < 0.18 ? 2 : 0)) + (h(19) < 0.5 || p.soldier ? 8 : 0)
        + (p._rainRole === 2 ? 16 + 32 * pc : 0);
      if (p._rainRole === 1) {
        const [u0, ul] = D.meta.clips.umbrella;
        p._animWet = [D.rowOf[p.sex] + u0, ul, Math.floor(h(33) * ul), 0.9 + h(34) * 0.2];
        p._animDry = p._anim;
        p.umb = umbrella(PONCHO[(pc + 3) % PONCHO.length], h(35));
      }
      const shoes = p.soldier ? '#17181b' : SHOES[Math.floor(h(20) * SHOES.length)];
      const trim = p.soldier ? '#4b5320' : h(21) < 0.5 ? new THREE.Color(p.shirt).multiplyScalar(0.8) : TRIM[Math.floor(h(22) * TRIM.length)];
      const ptrim = p.soldier ? '#4b5320' : h(23) < 0.5 ? new THREE.Color(p.pants).multiplyScalar(0.85) : TRIM[Math.floor(h(24) * TRIM.length)];
      p._colA = [hex(p.skin), hex(p.hair || '#2b1e15'), hex(p.shirt || '#4b5320'), hex(trim)];
      p._colB = [hex(p.pants || '#2b2c30'), hex(ptrim), hex(shoes), flags];
    });
    this.meshes = [];
    // por celdas de 12 m: cada trozo elige su nivel de detalle (unas gradas enteras no van todas en detalle)
    const cells = new Map();
    for (const sex of SEXES) for (const p of by[sex]) {
      const key = sex + Math.floor(p.x / CELL) + ',' + Math.floor(p.z / CELL);
      if (!cells.has(key)) cells.set(key, { sex, L: [] });
      cells.get(key).L.push(p);
    }
    for (const { sex, L } of cells.values()) {
      const iAnim = new Float32Array(L.length * 4), iA = new Float32Array(L.length * 4), iB = new Float32Array(L.length * 4);
      L.forEach((p, k) => { iAnim.set(p._anim, k * 4); iA.set(p._colA, k * 4); iB.set(p._colB, k * 4); });
      const lods = D.geo[sex].map((g0) => {
        const g = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(g0.attributes)) g.setAttribute(k, a);
        g.setIndex(g0.index); g.boundingSphere = g0.boundingSphere;
        g.setAttribute('iAnim', new THREE.InstancedBufferAttribute(iAnim, 4));
        g.setAttribute('iColA', new THREE.InstancedBufferAttribute(iA, 4));
        g.setAttribute('iColB', new THREE.InstancedBufferAttribute(iB, 4));
        const im = new THREE.InstancedMesh(g, D.mat, L.length);
        im.userData.crowd = true; im.visible = false;
        L.forEach((p, k) => im.setMatrixAt(k, this._mat(p)));
        im.computeBoundingSphere();
        this.group.add(im);
        return im;
      });
      const cx = L.reduce((a, p) => a + p.x, 0) / L.length, cz = L.reduce((a, p) => a + p.z, 0) / L.length;
      this.meshes.push({ sex, list: L, lods, cx, cz, lod: -1 });
    }
    for (const p of this.list) {
      if (p.hold) this.group.add(p.hold);
      if (p.umb) { p.umb.visible = false; this.group.add(p.umb); }
    }
    this.rainVer = -1;
    this.update(time.value, null);
  }
  _mat(p, M = new THREE.Matrix4()) {
    return M.compose(_p.set(p.x, p.y, p.z), _q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, p.yaw), p._scale);
  }
  // Cada fotograma (o menos): nivel de detalle según la distancia, los que andan y lo que llevan en la mano.
  update(t, cam) {
    if (!this.meshes) return;
    if (this.rainVer !== rainVer) this._rain();
    const near = NEAR();
    for (const m of this.meshes) {
      const c = cam ? this.group.localToWorld(_c.set(m.cx, 0, m.cz)) : null;
      const lod = c ? (Math.hypot(c.x - cam.x, c.z - cam.z) < near ? 0 : 1) : 0;
      if (lod !== m.lod) { m.lod = lod; m.lods.forEach((im, k) => { im.visible = k === lod; }); }
      let moved = false;
      m.list.forEach((p, k) => {
        if (p.move) { p.move(p, t); for (const im of m.lods) im.setMatrixAt(k, this._mat(p, _m)); moved = true; }
        if (p.hold) this._hold(p, t, p.hold);
        if (p.umb && rainOn) this._hold(p, t, p.umb);
        if (p.flash) p.flash.visible = ((t + p.seed * 3.7) % p.flashEvery) < 0.07;
      });
      if (moved) for (const im of m.lods) { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
    }
  }
  // lo que lleva en la mano sigue a la palma derecha (misma cuenta que el shader)
  _hold(p, t, obj) {
    const H = D.hand[p.sex], a = p._anim;
    const f = (a[0] - D.rowOf[p.sex]) + ((Math.floor(t * 24 * a[3] + a[2]) % a[1]) + a[1]) % a[1];
    const e = H.m.subarray(f * 12, f * 12 + 12);
    _m.set(e[0], e[1], e[2], e[3], e[4], e[5], e[6], e[7], e[8], e[9], e[10], e[11], 0, 0, 0, 1);
    _v.copy(H.palm).applyMatrix4(_m).applyMatrix4(this._mat(p, _m2));
    obj.position.copy(_v);
    obj.rotation.y = p.yaw;
  }
  // empieza o deja de llover: los del paraguas cambian de postura y lo sacan (el poncho lo pone el shader)
  _rain() {
    this.rainVer = rainVer;
    for (const m of this.meshes) {
      let ch = false;
      m.list.forEach((p, k) => {
        if (!p.umb) return;
        p._anim = rainOn ? p._animWet : p._animDry; p.umb.visible = rainOn; ch = true;
        for (const im of m.lods) im.geometry.attributes.iAnim.array.set(p._anim, k * 4);
      });
      if (ch) for (const im of m.lods) im.geometry.attributes.iAnim.needsUpdate = true;
    }
  }
  // Libera solo lo propio de este grupo (atributos por persona); la malla de los cuerpos es compartida y se queda.
  dispose() {
    this.dead = true;
    for (const m of this.meshes || []) for (const im of m.lods) {
      const g = im.geometry;
      for (const k of Object.keys(g.attributes)) if (!k.startsWith('i')) g.deleteAttribute(k);
      g.setIndex(null); g.dispose(); im.dispose();
    }
    this.meshes = null;
  }
}
const _p = new THREE.Vector3(), _c = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();

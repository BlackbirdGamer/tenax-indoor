// Vista «cartoon»: el recorrido se genera en el navegador a partir de datos reales y gratuitos:
//  - Calles, carreteras, caminos, puentes, edificios, bosques, parques y agua: OpenStreetMap
//    (teselas vectoriales de OpenFreeMap / OpenMapTiles, sin clave).
//  - Relieve: modelo digital del terreno (teselas Terrarium de Mapzen en AWS, sin clave).
// Solo se construye una franja alrededor de la ruta y unos cientos de metros por delante, con niebla
// al fondo: es ligero y estable también en tablet. Misma interfaz que Scene3D (scene.js).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { fromCatalog, fromName, fromWikidata, autoLandmark } from './landmarks.js?v=215';
import { EMBLEMS } from './emblems.js?v=215';
import { Lighting } from './lighting.js?v=215';
const KIND_ES = { chapel: 'ermita', lady: 'estatua de mujer', heart: 'corazón con cruz', monolith: 'piedra con placa', cross: 'cruz', tower: 'torre', windmill: 'molino', statue: 'estatua', bust: 'busto', animal: 'animal', fountain: 'fuente', monument: 'obelisco', sculpture: 'escultura' };
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RIDER_PARAMS, riderSet, coastCrank } from './rider-params.js?v=215';
const STAND_ROCK = 6 * Math.PI / 180; // vaivén de la bici de pie (el mismo que tools/build_stand_pose.py)
import { applyKit } from './kit.js?v=215';
import { ITEM } from './shop-data.js?v=215';
import { equipped } from './shop.js?v=215';
import { decodeMvt } from './mvt.js?v=215';
import { catGet, catPut, catParts, catBuildings } from './catcache.js?v=215';
import { TENAX_BRIDGE } from './connect.js?v=215';
import { setCrowdRain } from './crowd.js?v=215';
import { Sports, tickCrowd, orientedRect } from './toon-sports.js?v=215';
import { Ortho, orthoCovers } from './ortho.js?v=215';
import { Lidar, lidarCovers, lidarAt } from './lidar.js?v=215';
import { mdtTile, mdtCovers } from './mdt.js?v=215';
import { Facades } from './facades.js?v=215';
import { ToonWeather } from './weather-toon.js?v=215';
import { TenaxBrand } from './tenax-brand.js?v=215';
import { Peloton3D } from './peloton3d.js?v=215';
import { sigpacTile, sigpacCovers } from './sigpac.js?v=215';
import { PLANETS, planetDemTile } from './planets.js?v=215';
// Suelo del campo según la ortofoto (ver soilClass): verde, verde amarillento, rastrojo, arado, descampado, monte, roca
const SOIL = ['#9cc56b', '#b2c274', '#d6c57c', '#c9a77c', '#d9cba6', '#8fae60', '#c6bfae'].map((h) => new THREE.Color(h));

const Z = 14;           // nivel de tesela (≈ 2 km de lado en España)
const SUB = 4;          // trozos por lado de tesela (≈ 500 m)
const N = 64;           // celdas de terreno por trozo (≈ 7,7 m)
const G = SUB * N;      // celdas por tesela (= píxeles del relieve)
const RADIUS = 340;     // anchura de la franja a cada lado de la ruta (m)
const DEM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const OFM = 'https://tiles.openfreemap.org/planet';

// Distancia de (x, z) a una polilínea [x0, z0, x1, z1…] y el punto más cercano
function projPoly(p, x, z) {
  let best = Infinity, bx = p[0], bz = p[1];
  for (let k = 0; k + 3 < p.length; k += 2) {
    const ax = p[k], az = p[k + 1], ex = p[k + 2] - ax, ez = p[k + 3] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    const qx = ax + ex * t, qz = az + ez * t, d = (x - qx) ** 2 + (z - qz) ** 2;
    if (d < best) { best = d; bx = qx; bz = qz; }
  }
  return [Math.sqrt(best), bx, bz];
}
// Como projPoly, pero también da la distancia recorrida sobre la polilínea hasta ese punto: [d, x, z, s]
function projPolyS(p, x, z) {
  let best = Infinity, bx = p[0], bz = p[1], bs = 0, acc = 0;
  for (let k = 0; k + 3 < p.length; k += 2) {
    const ax = p[k], az = p[k + 1], ex = p[k + 2] - ax, ez = p[k + 3] - az, L = Math.hypot(ex, ez);
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (L * L || 1)));
    const qx = ax + ex * t, qz = az + ez * t, d = (x - qx) ** 2 + (z - qz) ** 2;
    if (d < best) { best = d; bx = qx; bz = qz; bs = acc + L * t; }
    acc += L;
  }
  return [Math.sqrt(best), bx, bz, bs];
}
// Punto de la polilínea a la distancia s de su inicio
function polyAt(p, s) {
  let acc = 0;
  for (let k = 0; k + 3 < p.length; k += 2) {
    const ex = p[k + 2] - p[k], ez = p[k + 3] - p[k + 1], L = Math.hypot(ex, ez);
    if (acc + L >= s || k + 4 >= p.length) { const t = L ? Math.max(0, Math.min(1, (s - acc) / L)) : 0; return [p[k] + ex * t, p[k + 1] + ez * t]; }
    acc += L;
  }
  return [p[0], p[1]];
}
const lon2x = (lon) => ((lon + 180) / 360) * 2 ** Z;
const lat2y = (lat) => { const r = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** Z; };
const x2lon = (x) => (x / 2 ** Z) * 360 - 180;
const y2lat = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** Z))) * 180) / Math.PI;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Números pseudoaleatorios fijos por posición (los árboles salen siempre en el mismo sitio)
const hash = (a, b) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ---------- Estilo ----------
const C = (hex) => new THREE.Color(hex);
const layerMat = (n) => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1.5 * n, polygonOffsetUnits: -6 * n });
const CLIFF = C('#b8a58a'), CLIFF_DARK = C('#9c8a72'); // roca de los cortados (arenisca, como en las serranías)
const GROUND = {
  base: C('#a9bf6e'), grass: C('#8fc66a'), wood: C('#5f9c4c'), farmland: C('#d4c88c'), orchard: C('#b8c07a'),
  vineyard: C('#c2b97c'), rock: C('#b9ad9b'), sand: C('#e5d6a6'), wetland: C('#86b89a'), ice: C('#eef4f7'),
  residential: C('#d3ccbc'), commercial: C('#d9cfc2'), industrial: C('#cdc7bc'), retail: C('#d9cfc2'),
  park: C('#82c463'), scrub: C('#9fb46a'), stadium: C('#c9c6b4'), pitch: C('#6fbf5a'), cemetery: C('#a8c08e'), water: C('#5aa9df'), track: C('#c9744f'),
};
const ROADS = {
  motorway: [12, '#6e7279'], trunk: [10, '#74787e'], primary: [8, '#7b7f85'], secondary: [7, '#7b7f85'],
  tertiary: [6, '#81858b'], minor: [5, '#8a8e93'], service: [3.6, '#8f9297'], busway: [5, '#8a8e93'],
  track: [3, '#b89c72'], path: [1.7, '#cdb68e'], raceway: [6, '#7b7f85'],
};
// Campo sin cartografiar: parcelas de cultivo (la 3 es olivar, con olivos en filas)
const FIELDS = ['#9cc56b', '#d6c57c', '#c9a77c', '#c4b98c', '#b2c274', '#a9c46e'].map((h) => new THREE.Color(h));
const FIELD = 70; // tamaño de parcela (m)
// Recintos del SIGPAC sin ortofoto: colores por uso (varios tonos; cada parcela toma uno)
const PARCEL = {
  arable: ['#d6c57c', '#c9a77c', '#c4b98c', '#9cc56b', '#d9c98e'], pasto: ['#b2c274', '#a9c46e', '#bcc27c'],
  dehesa: ['#b5bd78', '#a7bd6c'], matorral: ['#9fb46a', '#a3ad6e'], forestal: ['#8fae60', '#86a65a'],
  improductivo: ['#c6bfae', '#bdb49e'], olivar: ['#cdb88e', '#c9b58a', '#d2bf94'], vina: ['#c2b97c', '#c9ba80'],
  frutal: ['#b8c07a', '#adbd72'],
};
for (const k in PARCEL) PARCEL[k] = PARCEL[k].map((h) => new THREE.Color(h));
const TMP_C = new THREE.Color();
const fieldOf = (x, z) => { const u = x * 0.94 + z * 0.34, w = z * 0.94 - x * 0.34; return Math.floor(hash(Math.floor(u / FIELD), Math.floor(w / (FIELD * 1.4))) * FIELDS.length); };
const WALLS = ['#f7f3ea', '#f4efe4', '#efe6d4', '#f6f1e8', '#e9dcc4', '#f2e4c9', '#e3e6ea', '#f1ece2'];
const ROOF_TILE = ['#c8623f', '#b9583a', '#cf6d48', '#bd5f3d'];
const ROOF_FLAT = ['#b9b4ab', '#c4bfb6', '#aaa59d'];

function gradientMap() {
  const d = new Uint8Array([90, 160, 215, 255]);
  const t = new THREE.DataTexture(d, d.length, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}
function windowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#7d8a99'; g.fillRect(20, 14, 24, 30);
  g.fillStyle = '#a9b6c4'; g.fillRect(20, 14, 24, 6);
  g.fillStyle = '#e6e1d8'; g.fillRect(16, 44, 32, 4);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Fachadas: atlas hecho en Blender (tools/build_facades.py), 4 módulos de planta baja y 4 de plantas altas.
// u = metros a lo largo de la pared / 3,2 (+ semilla del edificio en miles), v = número de planta (v < 0: pared lisa).
// Textura con reintentos: si la primera descarga falla (red del iPad, servidor ocupado), las fachadas salían negras
function loadTex(url) {
  const tex = new THREE.Texture();
  const L = new THREE.ImageLoader();
  const go = (a) => L.load(url, (img) => { tex.image = img; tex.needsUpdate = true; }, undefined, () => { if (a < 6) setTimeout(() => go(a + 1), 1000 * a); });
  go(1);
  return tex;
}

function facadeMaterial(grad) {
  const tex = loadTex('textures/facades.png?v=215');
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const m = new THREE.MeshToonMaterial({ vertexColors: true, map: tex, gradientMap: grad });
  // Ventanas encendidas al anochecer: uWinLit (0 de día, 1 de noche) lo pone el clima (weather-toon.js).
  // Solo se encienden los cristales del atlas (azul pizarra oscuro) y cada ventana decide con su propio azar.
  m.userData.uWinLit = { value: 0 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWinLit = m.userData.uWinLit;
    sh.fragmentShader = 'uniform float uWinLit;\nfloat tnxHash(float a, float b) { uint h = (uint(int(a)) * 374761393u) ^ (uint(int(b)) * 668265263u); h = (h ^ (h >> 13)) * 1274126177u; return min(0.99999, float(h ^ (h >> 16)) / 4294967296.0); }\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      float tnxLit = 0.0;
      #ifdef USE_MAP
        vec2 fu = vMapUv;
        if (fu.y >= 0.0) {
          float seed = floor(fu.x / 1000.0);
          float bay = floor(fu.x), fl = floor(fu.y);
          // azar con enteros (idéntico a hash() en JS): el relieve de las fachadas (facadeRelief) calcula el mismo
          // módulo para poner el toldo, el balcón o el alféizar justo donde están pintados
          float hb = tnxHash(seed, 7.0);
          float hc = tnxHash(bay, seed);
          float col;
          if (fl < 0.5) col = hc < 0.32 ? 0.0 : hc < 0.78 ? 1.0 : hc < 0.9 ? 2.0 : 3.0;   // puerta, reja, tienda, cochera
          else col = hc < 0.7 ? floor(hb * 4.0) : floor(hc * 4.0);                          // mismo modelo en casi todo el edificio
          vec2 f = fract(fu);
          vec2 auv = vec2((col + f.x) / 4.0, ((fl < 0.5 ? 0.0 : 1.0) + f.y) / 2.0);
          vec4 sampledDiffuseColor = textureGrad(map, auv, dFdx(fu) / vec2(4.0, 2.0), dFdy(fu) / vec2(4.0, 2.0));
          diffuseColor *= sampledDiffuseColor;
          if (uWinLit > 0.001) {
            vec3 sc = sampledDiffuseColor.rgb;
            float glass = step(sc.r + 0.03, sc.b) * step(dot(sc, vec3(0.3, 0.5, 0.2)), 0.33) * step(sc.g, sc.b + 0.02);
            float hw = fract(sin(dot(vec3(bay, fl, seed), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
            // al anochecer se van encendiendo: primero un cuarto de las ventanas, de noche cerrada casi la mitad
            tnxLit = glass * step(hw, 0.12 + 0.36 * uWinLit) * uWinLit * (0.75 + 0.5 * fract(hw * 7.13));
          }
        }
      #endif
    `).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += tnxLit * vec3(1.0, 0.74, 0.42);
    `);
  };
  return m;
}

// Tejados: textura de teja árabe hecha en Blender (tools/build_roof_tiles.py), repetida cada 2 m.
// v < -500: azotea lisa (sin teja).
function roofMaterial(grad) {
  const tex = loadTex('textures/roof_tiles.png?v=215');
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  const m = new THREE.MeshToonMaterial({ vertexColors: true, map: tex, gradientMap: grad });
  // Ventanas encendidas al anochecer: uWinLit (0 de día, 1 de noche) lo pone el clima (weather-toon.js).
  // Solo se encienden los cristales del atlas (azul pizarra oscuro) y cada ventana decide con su propio azar.
  m.userData.uWinLit = { value: 0 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWinLit = m.userData.uWinLit;
    sh.fragmentShader = 'uniform float uWinLit;\nfloat tnxHash(float a, float b) { uint h = (uint(int(a)) * 374761393u) ^ (uint(int(b)) * 668265263u); h = (h ^ (h >> 13)) * 1274126177u; return min(0.99999, float(h ^ (h >> 16)) / 4294967296.0); }\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      float tnxLit = 0.0;
      #ifdef USE_MAP
        if (vMapUv.y > -500.0) diffuseColor *= mix(vec4(1.0), texture2D(map, vMapUv), 0.85);
      #endif
    `);
  };
  return m;
}

// Tejado a cuatro aguas sobre el rectángulo orientado R, apoyado a la altura y (alero de 0,3 m)
function hipRoof(R, y, color, ridge) {
  // altura de la cumbrera: la medida (LiDAR) si la hay, sin pasar de una pendiente de 40°
  const ov = 0.3, L = R.L / 2 + ov, W = R.W / 2 + ov, hR = ridge ? Math.max(0.8, Math.min(ridge, W * 0.84)) : Math.min(3, W * 0.5), rl = Math.max(0, L - W);
  const P = (u, v, h) => [R.cx + R.ux * u + R.vx * v, y + h, R.cz + R.uz * u + R.vz * v];
  const pos = [], uv = [];
  const tri = (a, b, c, ua, ub, uc) => { pos.push(...a, ...b, ...c); uv.push(...ua, ...ub, ...uc); };
  const A = P(-L, -W, 0), B = P(L, -W, 0), Cc = P(L, W, 0), D = P(-L, W, 0), E = P(-rl, 0, hR), F = P(rl, 0, hR);
  const s = Math.hypot(W, hR) / 2; // metros por la pendiente / 2
  // faldones largos (teja a lo largo de la pendiente)
  tri(A, B, F, [-L / 2, 0], [L / 2, 0], [rl / 2, s]); tri(A, F, E, [-L / 2, 0], [rl / 2, s], [-rl / 2, s]);
  tri(Cc, D, E, [L / 2, 0], [-L / 2, 0], [-rl / 2, s]); tri(Cc, E, F, [L / 2, 0], [-rl / 2, s], [rl / 2, s]);
  // limas (triángulos de los extremos)
  const s2 = Math.hypot(L - rl, hR) / 2;
  tri(B, Cc, F, [-W / 2, 0], [W / 2, 0], [0, s2]);
  tri(D, A, E, [-W / 2, 0], [W / 2, 0], [0, s2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const cols = new Float32Array(pos.length);
  for (let k = 0; k < cols.length; k += 3) { cols[k] = color.r; cols[k + 1] = color.g; cols[k + 2] = color.b; }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}

// ---------- Constructor de cintas (carreteras, ríos, bordillos) ----------
class Mesher {
  constructor() { this.pos = []; this.col = []; this.idx = []; }
  quad(a, b, c, d, color) { // a-b-c-d en sentido antihorario visto desde arriba
    const i = this.pos.length / 3;
    this.pos.push(...a, ...b, ...c, ...d);
    for (let k = 0; k < 4; k++) this.col.push(color.r, color.g, color.b);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  quadC(a, b, c, d, ca, cb, cc, cd) { // con un color por vértice
    const i = this.pos.length / 3;
    this.pos.push(...a, ...b, ...c, ...d);
    for (const k of [ca, cb, cc, cd]) this.col.push(k.r, k.g, k.b);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  geometry() {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

export class SceneCartoon {
  constructor(containerId) {
    this.containerId = containerId;
    this.mode = 'toon';
    this.via = 'OpenStreetMap';
    this.googleError = '';
    this.mobile = /iPad|iPhone|Android|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
    this.camMode = 'rider';
    this.camRange = 5.6;
    this.camPitch = -9;
    this.failed = 0;
    this.tiles = new Map();   // datos por tesela: relieve + mapa
    this.dems = new Map();    // solo relieve (también de teselas vecinas)
    this.chunks = new Map();  // trozos construidos (mallas)
    this.queue = [];          // trozos por construir
    this.scoutD = null;
  }

  // ---------- Lienzo WebGL ----------
  // En el móvil (sobre todo iPhone) el sistema puede quitarle el WebGL a la página cuando le falta memoria:
  // la vista 3D se queda en gris mientras el resto sigue. Aquí se crea el dibujante con límites de móvil y,
  // si se pierde el lienzo, se espera a que vuelva; si no vuelve en 2 s, se crea uno nuevo (three.js vuelve a
  // subir solo mallas y texturas, porque cada dibujante guarda las suyas).
  _makeRenderer() {
    const phone = this.mobile && Math.min(screen.width, screen.height) < 600;
    const r = new THREE.WebGLRenderer({ antialias: !phone, powerPreference: 'high-performance' });
    // tras una pérdida del lienzo se baja la resolución, para no volver a quedarse sin memoria
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.ctxLost ? 1 : phone ? 1.25 : this.mobile ? 1.5 : 2));
    r.setSize(window.innerWidth, window.innerHeight);
    r.outputColorSpace = THREE.SRGBColorSpace;
    const cv = r.domElement;
    cv.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (r !== this.renderer) return;
      console.warn('Vista 3D: el sistema ha quitado el lienzo WebGL (memoria); recuperándolo');
      this.ctxLost = (this.ctxLost || 0) + 1;
      clearTimeout(this._ctxTimer);
      this._ctxTimer = setTimeout(() => this._rebuildRenderer(r), 2000);
    });
    cv.addEventListener('webglcontextrestored', () => {
      if (r !== this.renderer) return;
      clearTimeout(this._ctxTimer);
      console.warn('Vista 3D: lienzo WebGL recuperado');
    });
    return r;
  }

  _rebuildRenderer(old) {
    if (old !== this.renderer || !old.getContext().isContextLost()) return;
    let r;
    try { r = this._makeRenderer(); } catch (e) {
      console.warn('Vista 3D: no se pudo crear otro lienzo; se reintenta', e);
      this._ctxTimer = setTimeout(() => this._rebuildRenderer(old), 3000);
      return;
    }
    old.domElement.replaceWith(r.domElement);
    try { old.dispose(); } catch (e) { /* ya estaba perdido */ }
    this.renderer = r;
    this.ctxRebuilt = (this.ctxRebuilt || 0) + 1;
    if (this.controls?.disconnect) { this.controls.disconnect(); this.controls.domElement = r.domElement; this.controls.connect(r.domElement); }
    if (this.lighting) { this.lighting.composer = null; this.lighting.setMode(this.lighting.mode); } // con el lienzo rehecho, 'auto' pasa a básicas
    console.warn('Vista 3D: lienzo nuevo creado');
  }

  // ---------- Arranque ----------
  async init() {
    const el = document.getElementById(this.containerId);
    const r = this._makeRenderer();
    el.appendChild(r.domElement);
    this.renderer = r;
    const credit = document.createElement('div');
    credit.className = 'toon-credit';
    credit.innerHTML = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · OpenMapTiles · OpenFreeMap · Relieve: Mapzen/AWS · En España: edificios © Dirección General del Catastro, ortofoto y alturas LiDAR PNOA © <a href="https://www.ign.es" target="_blank" rel="noopener">IGN</a> (CC BY 4.0)';
    el.appendChild(credit);
    this._creditEl = credit; this._creditEarth = credit.innerHTML;
    // fachadas de Mapillary: su atribución se añade en cuanto se usa la primera foto
    this._credit = () => { if (!credit.querySelector('.mly')) credit.insertAdjacentHTML('beforeend', ' · <span class="mly">Fachadas: <a href="https://www.mapillary.com" target="_blank" rel="noopener"><img src="img/mapillary.png" alt="Mapillary" style="height:9px;vertical-align:-1px;opacity:.75"></a> (CC BY-SA)</span>'); };

    const scene = new THREE.Scene();
    this.scene = scene;
    const horizon = new THREE.Color('#cfe6f5');
    scene.fog = new THREE.Fog(horizon, this.mobile ? 220 : 280, this.mobile ? 560 : 720);
    scene.background = horizon;
    // Cielo: degradado en una esfera que sigue a la cámara
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(1500, 24, 12),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: new THREE.Color('#5fa8e6') }, bottom: { value: horizon } },
        vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying float h; void main(){ gl_FragColor = vec4(mix(bottom, top, smoothstep(0.0, 0.45, h)), 1.0); }',
      })
    );
    sky.renderOrder = -1;
    scene.add(sky);
    this.sky = sky;

    this.hemi = new THREE.HemisphereLight(0xf4f9ff, 0xcfc6b0, 1.35);
    scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xfff6e6, 1.7);
    sun.position.set(-0.45, 0.8, 0.35);
    scene.add(sun);
    this.sunLight = sun;

    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.8, 1600);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enabled = false;
    this.controls.maxPolarAngle = Math.PI * 0.49;

    const grad = gradientMap();
    this.mat = {
      terrain: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
      // Capas del suelo, de abajo arriba. Cada una con su desplazamiento de profundidad y su orden de dibujo,
      // para que nunca se crucen (en iPad la precisión de profundidad es menor y unos centímetros no bastan).
      area: layerMat(1), route: layerMat(2), walk: layerMat(3), road: layerMat(4), line: layerMat(5),
      walls: facadeMaterial(grad),
      roofs: roofMaterial(grad),
      solid: new THREE.MeshToonMaterial({ vertexColors: true, side: THREE.DoubleSide, gradientMap: grad }),
      trunk: new THREE.MeshLambertMaterial({ color: '#7a5a3a' }),
      crown: new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: grad }),
    };
    this.treeGeo = {
      trunk: new THREE.CylinderGeometry(0.14, 0.22, 1, 5).translate(0, 0.5, 0),
      crown: new THREE.IcosahedronGeometry(1, 0),
    };
    // Farolas, bancos y árboles modelados en Blender (tools/build_props.py)
    this.props = {};
    try {
      const gl = await new GLTFLoader().loadAsync('models/props.glb?v=215');
      gl.scene.traverse((o) => { if (o.isMesh) this.props[o.name] = o.geometry; });
      if (this.props.crown) this.treeGeo.crown = this.props.crown;
      if (this.props.trunk) this.treeGeo.trunk = this.props.trunk;
    } catch (e) { console.warn('Sin mobiliario 3D', e); }
    // Puntos emblemáticos (js/emblems.js): modelos hechos a mano para los sitios que todo el mundo reconoce
    this.emblemGeo = new Map();
    await Promise.all(EMBLEMS.filter((e) => e.model).map(async (e) => {
      try {
        const g = await new GLTFLoader().loadAsync(e.model + '?v=215');
        const geos = []; g.scene.traverse((o) => { if (o.isMesh) geos.push(o.geometry); });
        if (geos.length) this.emblemGeo.set(e.id, geos.length > 1 ? mergeGeometries(geos) : geos[0]);
      } catch (err) { console.warn('Punto emblemático sin modelo', e.id, err); }
    }));
    this.mat.prop = new THREE.MeshLambertMaterial({ vertexColors: true });

    // Ciclista
    this.riderGroup = new THREE.Group();
    scene.add(this.riderGroup);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(0.45, 1.05, 1);
    shadow.renderOrder = 2;
    this.shadow = shadow;
    scene.add(shadow);
    this.marker = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: 0xff5a00, fog: false }));
    this.marker.visible = false;
    scene.add(this.marker);

    window.addEventListener('resize', () => {
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.lighting?.resize();
    });

    // Dirección de las teselas vectoriales (cambia con cada actualización semanal del mapa)
    try {
      const tj = await (await fetch(OFM)).json();
      this.mvtUrl = tj.tiles[0];
    } catch (e) {
      console.warn('OpenFreeMap no disponible', e);
      this.mvtUrl = null;
    }
    return this.mode;
  }

  status() {
    return { label: 'Gráficos cartoon (OpenStreetMap)', loaded: this.queue.length === 0 && !this.pendingTiles, failed: this.failed };
  }

  setCameraMode(m) {
    this.camMode = m;
    if (m === 'rider') { this.camRange = 5.6; this.camPitch = -9; }
    if (m === 'chase') { this.camRange = 40; this.camPitch = -16; }
    if (m === 'drone') { this.camRange = 260; this.camPitch = -40; }
    if (this.marker) this.marker.visible = m === 'drone' || m === 'free';
    if (this.controls) {
      this.controls.enabled = m === 'free' && !(matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1);
      if (m === 'free') this.controls.target.copy(this.riderGroup.position);
    }
  }
  zoom(delta) {
    const min = this.camMode === 'rider' ? 2.5 : 15;
    this.camRange = Math.max(min, Math.min(this.camMode === 'rider' ? 40 : 500, this.camRange * (delta > 0 ? 1.15 : 0.87)));
  }
  tilt(delta) { this.camPitch = Math.max(-80, Math.min(this.camMode === 'rider' ? 5 : -5, this.camPitch + delta)); }

  // ---------- Ruta ----------
  setRoute(route, bikeKind = 'carretera') {
    this.route = route;
    // Marte y la Luna (ver planets.js): sin datos de la Tierra; relieve del planeta y suelo, rocas y cráteres
    // por procedimiento, que nunca tocan la franja por la que va el ciclista
    this.planet = PLANETS[route.planet] || null;
    if (this._creditEl) this._creditEl.textContent = this.planet ? this.planet.credit + ' · rocas, cráteres y suelo: procedimiento TENAX' : '';
    if (this._creditEl && !this.planet) this._creditEl.innerHTML = this._creditEarth;
    const world = route.planet || 'earth'; // el relieve guardado de otro mundo no vale (las coordenadas se solapan)
    if (this._world && this._world !== world) this.dems.clear();
    this._world = world;
    this._planetLook();
    this.lat0 = route.lat[0];
    this.lon0 = route.lon[0];
    // Regla 2 (ortofoto oficial): en España, PNOA del IGN para el suelo y los árboles junto a la ruta
    const earth = !this.planet;
    this.ortho = earth && !this.noOrtho && orthoCovers(route.lat[0], route.lon[0]) ? new Ortho() : null;
    // y alturas LiDAR de los edificios (forma y altura reales)
    this.lidar = earth && !this.noLidar && lidarCovers(route.lat[0], route.lon[0]) ? new Lidar() : null;
    this.mdt = earth && !this.noMdt && mdtCovers(route.lat[0], route.lon[0]);
    this.sigpac = earth && !this.noSigpac && sigpacCovers(route.lat[0], route.lon[0]);
    // y color real de las fachadas desde las fotos a pie de calle de Mapillary (si el usuario puso su clave)
    this.facades = earth && this.mlyToken ? new Facades(this.mlyToken) : null;
    this.kx = 111320 * Math.cos((this.lat0 * Math.PI) / 180);
    this.ky = 110574;
    this.h0 = route.ele[0];
    // Puntos de la ruta en metros y rejilla para buscar el punto de ruta más cercano
    const n = route.n;
    this.rx = new Float32Array(n);
    this.rz = new Float32Array(n);
    this.grid = new Map();
    for (let i = 0; i < n; i++) {
      const [x, z] = this.xz(route.lat[i], route.lon[i]);
      this.rx[i] = x; this.rz[i] = z;
      const k = this._cell(x, z);
      let a = this.grid.get(k);
      if (!a) this.grid.set(k, (a = []));
      a.push(i);
    }
    this.relev = new Float32Array(n).fill(NaN); // altura real (relieve) de cada punto de la ruta
    this.flag = new Uint8Array(n);             // 1 = puente, 2 = túnel (no se aplana el terreno)
    this.street = new Array(n).fill(undefined); // nombre de la calle o camino de cada punto
    this.surf = new Uint8Array(n); // por dónde va cada punto: 0 sin camino en el mapa, 1 calle o carretera, 2 tierra
    this._onTrack = null; // puntos que van por una pista de atletismo del mapa
    this.snapX = new Float32Array(n); this.snapZ = new Float32Array(n); // desplazamiento hasta el eje de esa calle o camino
    this.rbt = new Uint8Array(n); // 1 = punto desviado para rodear una rotonda (el GPS cortaba por el centro)
    this.places = new Map();                    // pueblos y ciudades vistos en el mapa
    this.routeDem = null;
    this.routeReady = false;
    this.crowds = new Map();
    this.osm = null;      // detalles exactos de OpenStreetMap a lo largo de la ruta (gradas, gasolineras, estatuas…)
    this.osmP = null;
    this.audit = [];      // revisión automática: lo corregido y lo dudoso, con su punto de la ruta
    this.auditKeys = new Set();
    this.idx = null;
    this.heading = this.bikeHeading = this.camHeading = null;
    this.camLift = 0;
    for (const c of this.chunks.values()) this._disposeChunk(c);
    this.chunks.clear();
    this.queue = [];
    this.tiles.clear(); // sus coordenadas dependen del origen de la ruta
    this.pendingTiles = 0;
    this.gen = (this.gen || 0) + 1;
    this.brand?.dispose();
    this.peloton?.dispose(); this.peloton = null;
    this.brand = new TenaxBrand(this); // arcos de salida y meta y carteles TENAX por el recorrido
    this.loadRider(bikeKind);
  }

  xz(lat, lon) { return [(lon - this.lon0) * this.kx, -(lat - this.lat0) * this.ky]; }
  // Puntos emblemáticos de fotos (js/emblems.js, con selfieBack): desde ahí TIENE que verse el sitio famoso.
  // Regla (cualquier carrera): no se dibuja el edificio que quede pegado al punto por el lado del monumento (a menos
  // de 70 m) ni el que caiga en el pasillo de la vista (hasta 220 m). El relieve de la app no tiene el detalle de la
  // ladera real y esas casas, que de verdad quedan por debajo del camino, salían como un muro delante del paisaje.
  _photoViews() {
    return this._pviews ||= EMBLEMS.filter((e) => e.selfieBack).map((e) => {
      const [x, z] = this.xz(e.lat, e.lon), [bx, bz] = this.xz(e.selfieBack[0], e.selfieBack[1]), L = Math.hypot(bx - x, bz - z) || 1;
      return { e, x, z, tx: (bx - x) / L, tz: (bz - z) / L, L };
    });
  }
  _blocksView(ring) {
    for (const v of this._photoViews()) for (let k = 0; k < ring.length; k += 2) {
      const dx = ring[k] - v.x, dz = ring[k + 1] - v.z, d = Math.hypot(dx, dz);
      if (d > v.L + 60) break;
      const along = dx * v.tx + dz * v.tz, across = Math.abs(dx * v.tz - dz * v.tx);
      if ((d < 70 && along > -5) || (along > 0 && along < Math.min(220, v.L - 60) && across < 8 + 0.2 * along)) return true;
      // ni lo que caiga dentro del pasillo que se rebaja en el relieve (quedaría colgado en la pared del tajo)
      if (v.e.viewDrop && along > 15 && along < v.L - 20 && across < 16 + 16 * Math.min(1, along / v.L)) return true;
    }
    return false;
  }
  // Y el relieve tampoco puede taparlo (viewDrop = metros del monumento, por debajo de su calzada, que deben verse):
  // en el pasillo de la vista el suelo no sube por encima de la línea que va de los ojos del que está en el punto
  // de fotos a esa altura del monumento. Con el relieve de 5 m el tajo real ya queda por debajo y la regla no hace
  // nada; con el de 30 m (fuera de España, o si falla el IGN) el tajo sale relleno y el puente quedaba escondido.
  _viewCap(x, z, h) {
    for (const v of this._photoViews()) {
      if (!v.e.viewDrop) continue;
      const dx = x - v.x, dz = z - v.z, along = dx * v.tx + dz * v.tz;
      if (along < 15 || along > v.L + 45) continue;
      const across = Math.abs(dx * v.tz - dz * v.tx), hw = 10 + 16 * Math.min(1, along / v.L);
      if (across > hw + 30) continue;
      if (v.y0 === undefined) {
        const a = this.nearestRoute(v.x, v.z, 60), b = this.nearestRoute(v.x + v.tx * v.L, v.z + v.tz * v.L, 80);
        v.y0 = a && b ? this.route.ele[a.i] : null;
        v.yT = a && b ? this.route.ele[b.i] - v.e.viewDrop : null;
      }
      if (v.y0 === null) continue;
      const yl = v.y0 + 1 + (v.yT - v.y0 - 1) * Math.min(1, along / v.L);
      if (h > yl) h -= (h - yl) * (1 - smooth(hw, hw + 30, across)) * smooth(15, 40, along);
    }
    return h;
  }
  // Camino empedrado alrededor de un punto emblemático (paving: 'cobbles', a menos de paveR metros)
  _cobbled(rd) {
    if (rd._cob !== undefined) return rd._cob;
    rd._cob = false;
    for (const v of this._photoViews()) {
      if (v.e.paving !== 'cobbles') continue;
      for (let k = 0; k < rd.pts.length; k += 2) if (Math.hypot(rd.pts[k] - v.x, rd.pts[k + 1] - v.z) < (v.e.paveR || 100)) { rd._cob = true; break; }
    }
    return rd._cob;
  }
  ll(x, z) { return [this.lat0 - z / this.ky, this.lon0 + x / this.kx]; }
  _cell(x, z) { return Math.floor(x / 40) * 100000 + Math.floor(z / 40); }

  // Punto de ruta más cercano a (x, z) dentro de maxD metros
  nearestRoute(x, z, maxD) {
    const r = Math.ceil(maxD / 40);
    const cx = Math.floor(x / 40), cz = Math.floor(z / 40);
    let best = -1, bd = maxD * maxD;
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      const a = this.grid.get((cx + i) * 100000 + cz + j);
      if (!a) continue;
      for (const k of a) {
        const dx = this.rx[k] - x, dz = this.rz[k] - z, d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = k; }
      }
    }
    if (best < 0) return null;
    // Distancia al segmento (no solo al punto) para un aplanado suave
    let d = Math.sqrt(bd);
    for (const k of [best - 1, best]) {
      if (k < 0 || k + 1 >= this.route.n) continue;
      const ax = this.rx[k], az = this.rz[k], bx = this.rx[k + 1] - ax, bz = this.rz[k + 1] - az;
      const L = bx * bx + bz * bz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / L));
      d = Math.min(d, Math.hypot(x - ax - bx * t, z - az - bz * t));
    }
    return { i: best, d };
  }

  // Regla de las pasadas (cualquier ruta): la ruta puede pasar varias veces por el mismo sitio (salida y llegada por las
  // mismas calles, cruces consigo misma, ida y vuelta). nearestRoute solo da el punto del GPS más cercano, que puede ser
  // de la otra pasada; mirar solo ±80 m alrededor de él dejaba fuera la pasada buena y la calzada tomaba la altura de
  // la otra (en La Legión, 1,6 m de escalón en el cruce de la salida con la llegada). Esto da un punto por pasada.
  _passesNear(x, z, maxD) {
    const r = Math.ceil(maxD / 40), cx = Math.floor(x / 40), cz = Math.floor(z / 40), m2 = maxD * maxD, hits = [];
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      const a = this.grid.get((cx + i) * 100000 + cz + j);
      if (!a) continue;
      for (const k of a) { const d = (this.rx[k] - x) ** 2 + (this.rz[k] - z) ** 2; if (d < m2) hits.push([k, d]); }
    }
    if (hits.length < 2) return hits.map((h) => h[0]);
    hits.sort((a, b) => a[0] - b[0]);
    const out = [];
    let best = hits[0];
    for (let h = 1; h < hits.length; h++) {
      if (hits[h][0] - hits[h - 1][0] > 12) { out.push(best); best = hits[h]; } else if (hits[h][1] < best[1]) best = hits[h];
    }
    out.push(best);
    return out.sort((a, b) => a[1] - b[1]).map((h) => h[0]);
  }

  // ---------- Relieve ----------
  // ---------- Marte y la Luna ----------
  // Cielo, niebla y luces de cada sitio. En la Tierra se deja todo como estaba (el clima lo vuelve a poner).
  _planetLook() {
    this._craters = null;
    const P = this.planet;
    if (P) {
      // colores y dirección del sol (también sin pantalla, en el revisor)
      const col = (h) => new THREE.Color(h);
      this._pDirt = Object.fromEntries(Object.entries(P.dirt).map(([k, v]) => [k, col(v)]));
      this._pGround = P.ground.map(col); this._pCliff = col(P.cliff); this._pDark = col(P.dark); this._pRock = P.rock.map(col);
      this._sunDir = new THREE.Vector3(-0.55, P.id === 'moon' ? 0.45 : 0.7, 0.4).normalize();
    }
    if (!this.scene?.fog || !this.hemi) return;
    if (!this._earthLook) this._earthLook = { near: this.scene.fog.near, far: this.scene.fog.far };
    if (!P) {
      if (this.pSky) { this.pSky.visible = false; this.sky.visible = true; this.pStars.visible = false; this.pEarth.visible = false; }
      this.scene.fog.near = this._earthLook.near; this.scene.fog.far = this._earthLook.far;
      return;
    }
    const S = P.sky;
    if (!this.pSky) {
      this.pSky = new THREE.Mesh(new THREE.SphereGeometry(1500, 24, 12), new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() } },
        vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying float h; void main(){ gl_FragColor = vec4(mix(bottom, top, smoothstep(0.0, 0.5, h)), 1.0); }',
      }));
      this.pSky.renderOrder = -1;
      // estrellas (solo se ven en la Luna, donde no hay aire que las tape de día)
      const sp = new Float32Array(1800 * 3);
      for (let i = 0; i < 1800; i++) {
        const u = hash(i, 7) * 2 - 1, t = hash(i, 13) * Math.PI * 2, r = Math.sqrt(1 - u * u);
        sp[i * 3] = r * Math.cos(t) * 1400; sp[i * 3 + 1] = Math.abs(u) * 1400; sp[i * 3 + 2] = r * Math.sin(t) * 1400;
      }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
      this.pStars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, depthWrite: false }));
      this.pStars.renderOrder = -1;
      // la Tierra, azul y blanca, alta en el cielo lunar
      const eg = new THREE.Group();
      const ball = new THREE.Mesh(new THREE.SphereGeometry(38, 24, 16), new THREE.MeshBasicMaterial({ color: '#3f78c8', fog: false }));
      const clouds = new THREE.Mesh(new THREE.SphereGeometry(38.6, 24, 16), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false, transparent: true, opacity: 0.35 }));
      ball.position.set(-700, 900, -700); clouds.position.copy(ball.position);
      eg.add(ball, clouds); eg.renderOrder = -1;
      this.pEarth = eg;
      this.scene.add(this.pSky, this.pStars, this.pEarth);
    }
    this.pSky.material.uniforms.top.value.set(S.top);
    this.pSky.material.uniforms.bottom.value.set(S.bottom);
    this.sky.visible = false; this.pSky.visible = true;
    this.pStars.visible = this.pEarth.visible = P.id === 'moon';
    this.scene.fog.color.set(S.fog);
    if (this.scene.background?.isColor) this.scene.background.set(S.fog); else this.scene.background = new THREE.Color(S.fog);
    // Marte tiene polvo en el aire (algo de bruma); en la Luna no hay aire: solo se difumina lo muy lejano
    this.scene.fog.near = P.id === 'moon' ? 520 : 260; this.scene.fog.far = P.id === 'moon' ? 1150 : 760;
    this.hemi.color.set(S.hemiTop); this.hemi.groundColor.set(S.hemiBottom); this.hemi.intensity = S.hemi;
    this.sunLight.color.set(S.sun); this.sunLight.intensity = S.sunI; this.sunLight.position.copy(this._sunDir);
  }

  // Cráteres por procedimiento: uno como mucho por cada cuadro de 90 m (más en la Luna), de 6 a 46 m de radio,
  // con su cuenco y su borde levantado. Regla: el cuenco nunca queda bajo la ruta (centro a más de R + 10 m) y, como
  // todo el relieve, a menos de 16 m del camino se funde con la altura real de la ruta (ver vertexElev): el perfil
  // por el que se rueda es siempre el del relieve real.
  _craterAt(x, z) {
    const P = this.planet, CELL = 90;
    if (!this._craters) this._craters = new Map();
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    let off = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const i = ci + a, j = cj + b, k = i * 1e6 + j;
      let c = this._craters.get(k);
      if (c === undefined) {
        c = null;
        if (hash(i * 31 + 7, j * 17 + 3) < P.craters) {
          const r = hash(j * 13 + 1, i * 29 + 5), R = 6 + 40 * r * r;
          const cx = (i + 0.25 + 0.5 * hash(i, j * 7 + 2)) * CELL, cz = (j + 0.25 + 0.5 * hash(j * 3, i + 9)) * CELL;
          if (!this.nearestRoute(cx, cz, R + 10)) c = { cx, cz, R, d: (P.id === 'moon' ? 0.2 : 0.12) * R };
        }
        this._craters.set(k, c);
      }
      if (!c) continue;
      const d = Math.hypot(x - c.cx, z - c.cz) / c.R;
      if (d >= 1.8) continue;
      const rim = c.d * 0.45;
      off += d < 1 ? c.d * (d * d - 1) + rim * d ** 4 : rim * (1 - (d - 1) / 0.8) ** 2;
    }
    return off;
  }

  // Color del suelo: manchas grandes y suaves entre los tonos del sitio, más oscuro en las paredes empinadas
  _planetGround(x, z, gi, gj, cm) {
    const P = this._pGround, S = 160;
    const fx = x / S, fz = z / S, x0 = Math.floor(fx), z0 = Math.floor(fz), tx = fx - x0, tz = fz - z0;
    const sm = (t) => t * t * (3 - 2 * t), v = (i, j) => hash(i * 17 + 3, j * 31 + 11);
    const n = (v(x0, z0) * (1 - sm(tx)) + v(x0 + 1, z0) * sm(tx)) * (1 - sm(tz)) + (v(x0, z0 + 1) * (1 - sm(tx)) + v(x0 + 1, z0 + 1) * sm(tx)) * sm(tz);
    const f = n * (P.length - 1), k = Math.min(P.length - 2, Math.floor(f));
    const c = TMP_C.copy(P[k]).lerp(P[k + 1], f - k);
    const gx = (this.vertexElev(gi + 1, gj) - this.vertexElev(gi - 1, gj)) / (2 * cm), gz = (this.vertexElev(gi, gj + 1) - this.vertexElev(gi, gj - 1)) / (2 * cm);
    const sl = Math.hypot(gx, gz);
    if (sl > 0.45) c.lerp(sl > 0.9 ? this._pDark : this._pCliff, Math.min(1, (sl - 0.45) / 0.45));
    // sombreado del relieve según el sol (sin aire, en la Luna las sombras son mucho más duras): así se ven los
    // cráteres y las lomas, que con la luz difusa del cartoon quedaban planos
    const D = this._sunDir, nl = Math.hypot(gx, 1, gz), lit = (-gx * D.x + D.y - gz * D.z) / nl - D.y;
    c.offsetHSL(0, 0, Math.max(-0.3, Math.min(0.2, lit * (this.planet.id === 'moon' ? 0.9 : 0.55))));
    return c;
  }

  // Piedras y rocas sueltas (piedras pequeñas casi todas, alguna roca grande), nunca a menos de 2,5 m del camino
  _planetRocks(group, X0, Z0, X1, Z1) {
    const P = this.planet, h0 = this.h0, list = [], dens = 0.07 * P.rocks;
    for (let x = Math.ceil(X0 / 4) * 4; x < X1; x += 4) for (let z = Math.ceil(Z0 / 4) * 4; z < Z1; z += 4) {
      const r = hash(Math.round(x * 3) + 11, Math.round(z * 5) + 7);
      if (r > dens) continue;
      const px = x + (hash(z, x) - 0.5) * 3.6, pz = z + (hash(x * 7, z) - 0.5) * 3.6;
      const sz = 0.12 + 1.7 * Math.pow(hash(Math.round(px * 13), Math.round(pz * 17)), 7);
      if (this._nearPath(px, pz, 2.5 + sz) || this.nearestRoute(px, pz, 3 + sz)) continue;
      list.push([px, pz, sz, r / dens]);
    }
    if (!list.length) return;
    this._rockGeo ||= new THREE.DodecahedronGeometry(1, 0);
    this._rockMat ||= new THREE.MeshLambertMaterial({ flatShading: true });
    const im = new THREE.InstancedMesh(this._rockGeo, this._rockMat, list.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    list.forEach(([x, z, s, u], k) => {
      e.set(u * 6.28, hash(k, 3) * 6.28, hash(3, k) * 0.6);
      m4.compose(p.set(x, this.surfaceAt(x, z) - h0 + s * 0.2, z), q.setFromEuler(e), sc.set(s * (0.8 + u * 0.5), s * (0.45 + hash(k, 9) * 0.35), s * (0.7 + hash(9, k) * 0.5)));
      im.setMatrixAt(k, m4);
      im.setColorAt(k, this._pRock[Math.floor(hash(k, 21) * this._pRock.length)]);
    });
    im.computeBoundingSphere();
    group.add(im);
  }

  _demTile(tx, ty) {
    const k = tx + '/' + ty;
    if (!this.dems.has(k)) {
      const p = (async () => {
        if (this.planet) {
          try { return await planetDemTile(this.planet, tx, ty, y2lat, x2lon); }
          catch (e) { this.failed++; console.warn('Relieve del planeta no disponible', tx, ty, e); return null; }
        }
        // En España, el relieve de 5 m del IGN (ver mdt.js); lo que falte (mar, frontera) se completa con Terrarium
        let mdt = null;
        if (this.mdt) {
          mdt = await mdtTile(tx, ty, y2lat, x2lon);
          if (mdt && !mdt.some((v) => isNaN(v))) return mdt;
        }
        for (let a = 1; ; a++) {
          try {
            const res = await fetch(DEM_URL.replace('{z}', Z).replace('{x}', tx).replace('{y}', ty));
            if (!res.ok) throw new Error('HTTP ' + res.status);
            // El PNG se descodifica a mano: leerlo a través de un canvas no es fiable, porque algunos navegadores
            // (protección contra el rastreo) alteran los píxeles leídos y eso crea picos falsos de cientos de metros.
            const { data: px, ch } = await decodePng(await res.arrayBuffer());
            const h = new Float32Array(256 * 256);
            for (let i = 0; i < h.length; i++) h[i] = px[i * ch] * 256 + px[i * ch + 1] + px[i * ch + 2] / 256 - 32768;
            const t = despike(h);
            if (mdt) for (let i = 0; i < t.length; i++) if (!isNaN(mdt[i])) t[i] = mdt[i];
            return t;
          } catch (e) {
            if (a >= 3) { this.failed++; console.warn('Relieve no disponible', tx, ty, e); return mdt ? mdt.map((v) => (isNaN(v) ? 0 : v)) : null; }
            await new Promise((r) => setTimeout(r, 800 * a));
          }
        }
      })();
      const entry = { p, h: undefined };
      p.then((h) => { entry.h = h; });
      this.dems.set(k, entry);
    }
    return this.dems.get(k);
  }

  _demPx(gx, gy) { // píxel global (gx, gy) del relieve
    const tx = Math.floor(gx / 256), ty = Math.floor(gy / 256);
    const e = this.dems.get(tx + '/' + ty);
    if (!e?.h) return NaN;
    return e.h[(gy - ty * 256) * 256 + (gx - tx * 256)];
  }

  // Altura del relieve en coordenadas globales de tesela (fx, fy)
  demAt(fx, fy) {
    const px = fx * 256 - 0.5, py = fy * 256 - 0.5;
    const x0 = Math.floor(px), y0 = Math.floor(py), tx = px - x0, ty = py - y0;
    const a = this._demPx(x0, y0), b = this._demPx(x0 + 1, y0), c = this._demPx(x0, y0 + 1), d = this._demPx(x0 + 1, y0 + 1);
    if (isNaN(a)) return NaN;
    const B = isNaN(b) ? a : b, Cc = isNaN(c) ? a : c, D = isNaN(d) ? (isNaN(b) ? Cc : B) : d;
    return (a * (1 - tx) + B * tx) * (1 - ty) + (Cc * (1 - tx) + D * tx) * ty;
  }

  // Altura de un vértice de la rejilla global (gi, gj) = (fx·G, fy·G): relieve + carretera de la ruta aplanada
  vertexElev(gi, gj, raw = false) {
    const fx = gi / G, fy = gj / G;
    let h = this.demAt(fx, fy);
    const lat = y2lat(fy), lon = x2lon(fx);
    const [x, z] = this.xz(lat, lon);
    if (this.planet && !isNaN(h)) h += this._craterAt(x, z);
    if (!isNaN(h) && !this.planet) h = this._viewCap(x, z, h);
    let q = this._nearestFlat(x, z, 18);
    if (isNaN(h)) h = q && !isNaN(this.relev[q.i]) ? this.relev[q.i] : this.h0;
    // Calle muy por encima del relieve sin puente en el mapa (el modelo de 30 m emborrona tajos y barrancos):
    // se levanta una meseta ancha, no un montículo estrecho
    if (!q && this.over) { const q2 = this.nearestRoute(x, z, 60); if (q2 && this.over[q2.i]) q = q2; }
    // en puentes y túneles el relieve no se toca, salvo si apenas se separa de la ruta (vados, puentecillos):
    // si no, el suelo quedaba por encima del camino y tapaba al ciclista
    if (q && !isNaN(this.relev[q.i]) && (!this.flag[q.i] || this.openCut?.[q.i] || Math.abs(h - this.relev[q.i]) < 4 || (this.flag[q.i] === 1 && h > this.relev[q.i]))) {
      const t = this.over?.[q.i] ? 1 - smooth(16, 60, q.d) : 1 - smooth(5, 16, q.d);
      h += (this._routeElevAt(q.i, x, z) - h) * t;
    }
    // cauce bajo los puentes de piedra (ver spans)
    if (this.spans) for (const sp of this.spans) {
      const dx = sp.bx - sp.ax, dz = sp.bz - sp.az, L2 = dx * dx + dz * dz || 1;
      const t = ((x - sp.ax) * dx + (z - sp.az) * dz) / L2;
      if (t <= 0.02 || t >= 0.98) continue;
      const lat = Math.abs((x - sp.ax) * dz - (z - sp.az) * dx) / Math.sqrt(L2), W = Math.max(14, sp.len * 0.55);
      if (lat > W) continue;
      const deck = sp.ya + (sp.yb - sp.ya) * t;
      const depth = sp.clear * Math.pow(Math.sin(Math.PI * t), 0.7) * (1 - smooth(W * 0.35, W, lat));
      h = Math.min(h, deck - depth);
    }
    // Regla 1 (el ciclista siempre va sobre su calle o camino): ninguna celda del relieve por la que pase la
    // franja de la trayectoria puede quedar por encima de ella. El relieve tiene celdas de 7,7 m y, con un
    // camino de 3 m entre dos vértices altos, sus triángulos tapaban el camino y el ciclista rodaba sobre tierra.
    // Y tampoco por debajo: esas celdas quedan justo a su nivel (si no, en las laderas el camino quedaba colgado
    // 1 m sobre el relieve y había que poner taludes por todas partes). El relieve de alrededor ya sube o baja solo.
    // (a la altura del perfil en el punto de la trayectoria más cercano a ese vértice, no la más baja de la celda)
    const pc = this._pathCells?.(), key = gi * 8388608 + gj;
    if (pc?.has(key)) {
      let py = pc.get(key);
      if (py === null) { py = this._pathY(x, z, 14, true); pc.set(key, py); }
      if (!isNaN(py)) h = py - 0.05 - (raw ? 0 : this._lowerAt(gi, gj, pc));
    }
    return h;
  }

  // Regla de las curvas en cuesta (cualquier ruta): cada vértice de la franja va a la altura del perfil, pero el
  // relieve entre vértices es un plano y la celda mide 7,7 m. En curvas de herradura y caminos en zigzag con mucha
  // pendiente, ese plano quedaba hasta 60 cm por encima del camino en el interior de la curva (tierra tapando al
  // ciclista). Se mira cada punto de la trayectoria (cada 2,5 m, en el centro y hacia los bordes) que cae en un
  // triángulo de este vértice y, si el plano queda por encima, el vértice baja lo que sobra (como mucho 1,5 m).
  _lowerAt(gi, gj, pc) {
    if (!this._lowC || this._lowCP !== pc) { this._lowC = new Map(); this._lowCP = pc; }
    const key = gi * 8388608 + gj;
    let low = this._lowC.get(key);
    if (low !== undefined) return low;
    low = 0;
    const R = new Map(), rawAt = (a, b) => { const k = a * 8388608 + b; let v = R.get(k); if (v === undefined) { v = this.vertexElev(a, b, true); R.set(k, v); } return v; };
    const [x, z] = this.xz(y2lat(gj / G), x2lon(gi / G)), n = this.route.n, seen = new Set();
    for (const qi of this._passesNear(x, z, 23 + (this._snapBig ? 25 : 0))) {
      for (let f4 = Math.max(0, qi - 4) * 4; f4 < Math.min(n - 1, qi + 4) * 4; f4++) {
        if (seen.has(f4)) continue;
        seen.add(f4);
        const k = f4 >> 2, t = (f4 & 3) / 4;
        if (this.flag[k] || this.flag[k + 1] || isNaN(this.relev[k]) || isNaN(this.relev[k + 1])) continue;
        const [px, pz] = this._pathXZ(f4);
        if (Math.abs(px - x) > 14 || Math.abs(pz - z) > 14) continue;
        const [qx, qz] = this._pathXZ(f4 + 1), L = Math.hypot(qx - px, qz - pz) || 1, nx = -(qz - pz) / L, nz = (qx - px) / L;
        const rd = this.surf[k] ? this._mroad?.get(k) : null;
        const hw = Math.min(3, rd ? (rd.cls === 'track' ? 1.6 : rd.cls === 'path' ? 1 : (ROADS[rd.cls]?.[0] ?? 4) / 2) : 1.5);
        const y = this.relev[k] + (this.relev[k + 1] - this.relev[k]) * t - 0.05;
        for (const s of [-1, -0.5, 0, 0.5, 1]) {
          const [lat, lon] = this.ll(px + nx * hw * s, pz + nz * hw * s);
          const gx = lon2x(lon) * G, gy = lat2y(lat) * G, i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j;
          if (gi < i || gi > i + 1 || gj < j || gj > j + 1) continue;
          // mismo reparto en triángulos que la malla: diagonal (i+1, j) – (i, j+1)
          let tri, sY;
          if (u + v <= 1) {
            tri = [[i, j], [i + 1, j], [i, j + 1]];
            if (!tri.some(([a, b]) => a === gi && b === gj)) continue;
            const a = rawAt(i, j), b = rawAt(i + 1, j), c = rawAt(i, j + 1);
            sY = a + (b - a) * u + (c - a) * v;
          } else {
            tri = [[i + 1, j + 1], [i, j + 1], [i + 1, j]];
            if (!tri.some(([a, b]) => a === gi && b === gj)) continue;
            const d = rawAt(i + 1, j + 1), c = rawAt(i, j + 1), b = rawAt(i + 1, j);
            sY = d + (c - d) * (1 - u) + (b - d) * (1 - v);
          }
          if (sY - y > low) low = sY - y;
        }
      }
    }
    low = Math.min(1.5, low);
    this._lowC.set(key, low);
    return low;
  }

  // Altura del relieve en cada vértice tocado por la franja de la trayectoria (perfil de la ruta − 5 cm)
  _pathCells() {
    if (this._pcells && this._pcellsC === this._pathC && this._pathC) return this._pcells;
    const n = this.route.n, m = new Map(); // vértice → altura del perfil más cercano (se calcula al pedirla)
    if (!this.relev || !this.routeReady) return null;
    for (let f4 = 0; f4 < (n - 1) * 4; f4++) {
      const k = f4 >> 2, t = (f4 & 3) / 4;
      if (this.flag[k] || this.flag[k + 1] || isNaN(this.relev[k]) || isNaN(this.relev[k + 1])) continue;
      const [x, z] = this._pathXZ(f4), [x2, z2] = this._pathXZ(f4 + 1);
      const rd = this.surf[k] ? this._mroad?.get(k) : null;
      const hw = Math.min(3, rd ? (rd.cls === 'track' ? 1.6 : rd.cls === 'path' ? 1 : (ROADS[rd.cls]?.[0] ?? 4) / 2) : 1.5);
      const L = Math.hypot(x2 - x, z2 - z) || 1, nx = -(z2 - z) / L, nz = (x2 - x) / L;
      for (const s of [-1, -0.5, 0, 0.5, 1]) {
        const [lat, lon] = this.ll(x + nx * hw * s, z + nz * hw * s);
        const gx = Math.floor(lon2x(lon) * G), gy = Math.floor(lat2y(lat) * G);
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          m.set((gx + a) * 8388608 + (gy + b), null);
        }
      }
    }
    this._pcells = m; this._pcellsC = this._pathC;
    return m;
  }

  // Como nearestRoute, pero midiendo hasta el camino YA AJUSTADO a la calle. Regla del GPS desviado (2.ª parte):
  // donde el GPS se aparta 8–25 m de su calle, el relieve se aplana bajo la calle de verdad, no bajo el GPS.
  // Si no, la calle quedaba a la altura del relieve (10 m más arriba en una garganta) y se veía como una
  // rampa gris enorme junto al ciclista, y el falso rellano quedaba sobre la ladera o el río.
  // Ahora para cualquier ruta (no solo con GPS muy desviado): el relieve se aplana bajo la calle, siguiendo sus curvas.
  _nearestFlat(x, z, maxD) {
    if (!this.snapX) return this.nearestRoute(x, z, maxD);
    const ps = this._passesNear(x, z, maxD + (this._snapBig ? 25 : 10));
    if (!ps.length) return null;
    let best = Infinity, bi = -1;
    for (const qi of ps) {
      let prev = null;
      for (let f4 = Math.max(0, qi - 5) * 4; f4 <= Math.min(this.route.n - 1, qi + 5) * 4; f4++) {
        const P = this._pathXZ(f4);
        if (prev) {
          const ax = prev[0], az = prev[1], bx = P[0] - ax, bz = P[1] - az;
          const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)));
          const d = Math.hypot(x - ax - bx * t, z - az - bz * t);
          if (d < best) { best = d; bi = Math.round((f4 - 1 + t) / 4); }
        }
        prev = P;
      }
    }
    return bi >= 0 && best <= maxD ? { i: Math.min(this.route.n - 1, bi), d: best } : null;
  }

  _routeElevAt(i, x, z) {
    // Interpola entre el punto i y el vecino más próximo para que la calzada no haga escalones
    const n = this.route.n;
    const j = i + 1 < n && (i === 0 || (this.rx[i + 1] - x) ** 2 + (this.rz[i + 1] - z) ** 2 < (this.rx[i - 1] - x) ** 2 + (this.rz[i - 1] - z) ** 2) ? i + 1 : i - 1;
    const a = this.relev[i], b = this.relev[j];
    if (isNaN(b) || j < 0) return a;
    const ax = this.rx[i], az = this.rz[i], bx = this.rx[j] - ax, bz = this.rz[j] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)));
    return a + (b - a) * t;
  }

  // Altura de la superficie (exactamente la de la malla del terreno) en (x, z)
  // Nivel del agua en (x, z): lo más bajo del relieve en 15 m a la redonda. El agua siempre está en horizontal
  // en el fondo de su cauce; pegada al relieve (que es de baja resolución en gargantas y barrancos) salían
  // láminas azules subiendo por las laderas.
  waterAt(x, z) {
    let m = this.surfaceAt(x, z);
    for (const r of [5, 10, 15]) for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; m = Math.min(m, this.surfaceAt(x + Math.cos(a) * r, z + Math.sin(a) * r)); }
    return m;
  }

  surfaceAt(x, z) {
    const [lat, lon] = this.ll(x, z);
    const gx = lon2x(lon) * G, gy = lat2y(lat) * G;
    const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j;
    const a = this.vertexElev(i, j), b = this.vertexElev(i + 1, j), c = this.vertexElev(i, j + 1), d = this.vertexElev(i + 1, j + 1);
    // Mismo reparto en triángulos que la malla: diagonal (i+1, j) – (i, j+1)
    if (u + v <= 1) return a + (b - a) * u + (c - a) * v;
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }

  // Altura del ciclista: perfil del relieve a lo largo de la ruta (o GPX mientras no haya relieve)
  // Desplazamiento (suavizado) del punto de la ruta hasta su calle o camino del mapa: el GPS suele ir
  // 2–5 m a un lado y el ciclista acababa rodando por la hierba junto al camino
  _snap(fi) {
    if (!this.snapX) return [0, 0];
    const n = this.route.n, i0 = Math.round(fi);
    // rotonda rodeada: el desplazamiento exacto de cada punto, interpolado (sin promediar, que lo metería en la isleta)
    const arc = this.rbt?.[Math.floor(fi)] && this.rbtArcs?.find((r) => fi >= r.i0 && fi <= r.i1);
    if (arc) {
      // sobre el arco de la rotonda: posición exacta en la circunferencia de la calzada
      const a = Math.floor(fi), b = Math.min(n - 1, a + 1), t = fi - a;
      const x = this.rx[a] + (this.rx[b] - this.rx[a]) * t, z = this.rz[a] + (this.rz[b] - this.rz[a]) * t;
      const ang = arc.a0 - arc.delta * ((fi - arc.i0) / (arc.i1 - arc.i0));
      const e = Math.min(1, (fi - arc.i0) * 3, (arc.i1 - fi) * 3); // entrada y salida suaves
      const ex = arc.cx + arc.R * Math.cos(ang) - x, ez = arc.cz + arc.R * Math.sin(ang) - z;
      const [bx, bz] = this._snapAvg(fi);
      return [bx + (ex - bx) * e, bz + (ez - bz) * e];
    }
    const a = Math.floor(fi), t = fi - a;
    if (t < 1e-6 || a + 1 >= n) return this._snapAvg(fi);
    return this._snapCurve(a, t);
  }

  // Regla de la trayectoria (vale para cualquier ruta): entre dos puntos del GPS (cada 10 m) el ciclista no va en
  // línea recta, que corta las curvas y las esquinas y lo metía en casas, barandillas y tierra:
  //  · en la misma calle, sigue la curva de la calle (se conserva su distancia al eje);
  //  · al cambiar de calle, gira por el cruce (el punto donde se tocan las dos calles).
  _snapCurve(a, t) {
    const A = this._snapAvg(a), B = this._snapAvg(a + 1);
    const ax = this.rx[a] + A[0], az = this.rz[a] + A[1], bx = this.rx[a + 1] + B[0], bz = this.rz[a + 1] + B[1];
    const mx = ax + (bx - ax) * t, mz = az + (bz - az) * t;
    const out = (x, z) => [x - (this.rx[a] + (this.rx[a + 1] - this.rx[a]) * t), z - (this.rz[a] + (this.rz[a + 1] - this.rz[a]) * t)];
    const on = (k) => this.surf[k] && !(this.flag[k] === 1 && this.spans?.some((p) => k >= p.i0 && k <= p.i1));
    const ra = on(a) ? this._mroad?.get(a) : null, rb = on(a + 1) ? this._mroad?.get(a + 1) : null;
    if (!ra || !rb) return out(mx, mz);
    if (ra !== rb && ra.src === rb.src) { // dos trozos de la misma calle (en el borde de una zona)
      const [, qmx, qmz] = projPoly(ra.pts, mx, mz), [, qax, qaz] = projPoly(ra.pts, ax, az), [, qbx, qbz] = projPoly(ra.pts, bx, bz);
      const cx = qmx - (qax + (qbx - qax) * t), cz = qmz - (qaz + (qbz - qaz) * t);
      return Math.hypot(cx, cz) < 6 ? out(mx + cx, mz + cz) : out(mx, mz);
    }
    if (ra === rb) {
      // Regla de las curvas cerradas (cualquier ruta): el punto intermedio se toma A LO LARGO de la calle, entre
      // donde caen los dos puntos del GPS (por la distancia recorrida sobre ella), no proyectándolo sobre toda la
      // calle: en los caminos en zigzag y las curvas de herradura la otra rama de la misma calle queda a 3-6 m y el
      // ciclista saltaba de una rama a otra (10 m de lado en 2,5 m, con 1 m de escalón).
      const pa = projPolyS(ra.pts, ax, az), pb = projPolyS(ra.pts, bx, bz), ch = Math.hypot(bx - ax, bz - az);
      // y si a lo largo de la calle apenas avanza (los dos puntos caen en su extremo), tampoco: el ciclista se
      // quedaba parado en la punta de la calle y luego saltaba al punto siguiente
      if (Math.abs(pb[3] - pa[3]) > 1.5 * ch + 3 || Math.abs(pb[3] - pa[3]) < 0.5 * ch) return out(mx, mz);
      const [qmx, qmz] = polyAt(ra.pts, pa[3] + (pb[3] - pa[3]) * t);
      const cx = qmx - (pa[1] + (pb[1] - pa[1]) * t), cz = qmz - (pa[2] + (pb[2] - pa[2]) * t);
      return Math.hypot(cx, cz) < 6 ? out(mx + cx, mz + cz) : out(mx, mz);
    }
    this._junc ||= new Map();
    let N = this._junc.get(a);
    if (N === undefined) {
      // el cruce: el punto de la calle B más cercano a la calle A (suelen compartir un nodo)
      let best = 4, nx = 0, nz = 0;
      const pb = rb.pts;
      for (let k = 0; k < pb.length; k += 2) { const [d] = projPoly(ra.pts, pb[k], pb[k + 1]); if (d < best) { best = d; nx = pb[k]; nz = pb[k + 1]; } }
      // Regla del cruce sin vuelta atrás (cualquier ruta): el giro por el cruce solo se usa si el cruce queda entre
      // los dos puntos. Si el cruce del mapa está más allá (esquina lejana, otra calle con el mismo nodo), el ciclista
      // iba hasta él y volvía sobre sus pasos: la trayectoria se pisaba a sí misma con dos alturas distintas
      // (escalón de 1,6 m en la Cuesta de las Imágenes de Ronda). Un giro real en esquina alarga el tramo un 41 %
      // como mucho (90°); se admite hasta un 50 % más 3 m, y nunca un giro de más de 120°.
      const l1 = Math.hypot(nx - ax, nz - az), l2 = Math.hypot(bx - nx, bz - nz), ch = Math.hypot(bx - ax, bz - az);
      const turn = l1 > 0.5 && l2 > 0.5 ? ((nx - ax) * (bx - nx) + (nz - az) * (bz - nz)) / (l1 * l2) : 1;
      N = best < 4 && l1 + l2 < 1.5 * ch + 3 && turn > -0.5 ? [nx, nz] : null;
      this._junc.set(a, N);
    }
    if (!N) return out(mx, mz);
    const l1 = Math.hypot(N[0] - ax, N[1] - az), l2 = Math.hypot(bx - N[0], bz - N[1]), s = t * (l1 + l2);
    if (s <= l1) { const u = l1 ? s / l1 : 1; return out(ax + (N[0] - ax) * u, az + (N[1] - az) * u); }
    const u = l2 ? (s - l1) / l2 : 1;
    return out(N[0] + (bx - N[0]) * u, N[1] + (bz - N[1]) * u);
  }
  _snapAvg(fi) {
    // Se promedian POSICIONES ya ajustadas a la calle (no desplazamientos): con el GPS zigzagueando a ambos lados
    // de una calle estrecha, promediar desplazamientos devolvía al ciclista al GPS, fuera de la calle.
    // Regla de cruces: solo se mezclan puntos de la MISMA calle (al cambiar de calle o cruzar un puente, no se
    // queda entre las dos).
    const n = this.route.n;
    const at = (i) => {
      i = Math.max(0, Math.min(n - 1, i));
      const on = (k) => this.surf[k] && !(this.flag[k] === 1 && this.spans?.some((p) => k >= p.i0 && k <= p.i1));
      const own = on(i) ? this._mroad?.get(i) : null;
      let sx = 0, sz = 0, w = 0;
      for (let k = i - 1; k <= i + 1; k++) {
        if (k < 0 || k >= n || (k !== i && this.rbt?.[k] === 2)) continue;
        const mk = this._mroad?.get(k);
        if (k !== i && (!!on(k) !== !!own || (own && mk && mk.src !== own.src))) continue;
        const wk = k === i ? 2 : 1;
        sx += (this.rx[k] + (on(k) ? this.snapX[k] : 0)) * wk; sz += (this.rz[k] + (on(k) ? this.snapZ[k] : 0)) * wk; w += wk;
      }
      return [sx / w - this.rx[i], sz / w - this.rz[i]];
    };
    const a = Math.floor(fi), t = fi - a;
    if (t < 1e-6) return at(a);
    const A = at(a), B = at(a + 1);
    return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
  }

  // ¿(x, z) está a menos de r metros de por donde pasa de verdad el ciclista (la ruta ya ajustada a su calle)?
  // Regla: nada (farolas, bancos, árboles, monumentos) puede quedar en su trayectoria.
  _nearPath(x, z, r) {
    const n = this.route.n;
    for (const qi of this._passesNear(x, z, r + 12 + (this._snapBig ? 25 : 0))) { // con GPS desviado, la calle puede estar a 25 m
      let prev = null;
      for (let f4 = Math.max(0, qi - 10) * 4; f4 <= Math.min(n - 1, qi + 10) * 4; f4++) {
        const [px, pz] = this._pathXZ(f4);
        if (prev) {
          const bx = px - prev[0], bz = pz - prev[1], L = bx * bx + bz * bz || 1;
          const t = Math.max(0, Math.min(1, ((x - prev[0]) * bx + (z - prev[1]) * bz) / L));
          if (Math.hypot(x - prev[0] - bx * t, z - prev[1] - bz * t) < r) return true;
        }
        prev = [px, pz];
      }
    }
    return false;
  }

  // Regla del perfil (vale para cualquier ruta): donde pasa el ciclista, la calzada, la acera o el camino van a la
  // altura del perfil de la ruta (el del GPX, suave), no a la del relieve de 30 m. Si no, la calle subía y bajaba
  // 40–70 cm cada pocos metros y el ciclista daba saltos. Devuelve esa altura, o NaN si (x, z) no está en su camino.
  // low: regla de las ramas cercanas (caminos en zigzag, herraduras, calles a dos niveles). Si otra rama de la
  // trayectoria pasa a menos de 5 m (más cerca que una celda del relieve), se devuelve la altura de la rama MÁS BAJA:
  // un vértice del relieve no puede estar a la vez a la altura de las dos y, a la de la alta, su triángulo tapaba
  // la rama baja (tierra encima del camino). Así el relieve queda debajo de las dos y cada camino se ve sobre él.
  _pathY(x, z, r, low = false) {
    const n = this.route.n;
    let best = r, bf = -1;
    const legs = low ? [] : null;
    for (const qi of this._passesNear(x, z, r + 12 + (this._snapBig ? 25 : 0))) {
      let prev = null, dPrev = Infinity, fPrev = -1, falling = true;
      for (let f4 = Math.max(0, qi - 8) * 4; f4 <= Math.min(n - 1, qi + 8) * 4; f4++) {
        const P = this._pathXZ(f4);
        if (prev) {
          const bx = P[0] - prev[0], bz = P[1] - prev[1], L = bx * bx + bz * bz || 1;
          const t = Math.max(0, Math.min(1, ((x - prev[0]) * bx + (z - prev[1]) * bz) / L));
          const d = Math.hypot(x - prev[0] - bx * t, z - prev[1] - bz * t), f = (f4 - 1 + t) / 4;
          if (d < best) { best = d; bf = f; }
          if (legs) { // mínimos locales de la distancia a lo largo de la trayectoria: cada uno es una rama
            if (d > dPrev + 0.01 && falling && dPrev < 5) legs.push(fPrev);
            falling = d <= dPrev + 0.01;
          }
          dPrev = d; fPrev = f;
        }
        prev = P;
      }
      if (legs && falling && dPrev < 5) legs.push(fPrev);
    }
    if (bf < 0) return NaN;
    const yAt = (f) => {
      const k = Math.min(n - 2, Math.floor(f)), t = f - k;
      if (this.flag[k] === 2 || this.flag[k + 1] === 2 || isNaN(this.relev[k]) || isNaN(this.relev[k + 1])) return NaN; // túneles: lo de encima no baja
      return this.relev[k] + (this.relev[k + 1] - this.relev[k]) * t;
    };
    let y = yAt(bf);
    if (legs && !isNaN(y)) for (const f of legs) { const yl = yAt(f); if (yl < y) y = yl; }
    return y;
  }

  // Posición absoluta del ciclista en el punto f4/4 de la ruta (cada 2,5 m), guardada
  _pathXZ(f4) {
    const n = this.route.n;
    if (!this._pathC || this._pathC.length !== n * 8) this._pathC = new Float32Array(n * 8).fill(NaN);
    const C = this._pathC;
    if (isNaN(C[f4 * 2])) {
      const f = f4 / 4, k = Math.floor(f), t = f - k, [ox, oz] = this._snap(f);
      C[f4 * 2] = this.rx[k] + (k + 1 < n ? (this.rx[k + 1] - this.rx[k]) * t : 0) + ox;
      C[f4 * 2 + 1] = this.rz[k] + (k + 1 < n ? (this.rz[k + 1] - this.rz[k]) * t : 0) + oz;
    }
    return [C[f4 * 2], C[f4 * 2 + 1]];
  }

  // Altura del suelo visible bajo el ciclista (calzada, acera, camino o tablero del puente):
  // se lanza un rayo hacia abajo en cada punto de la ruta y se guarda; así las ruedas y el pie
  // nunca quedan hundidos en el asfalto ni flotando sobre él.
  _groundAt(i) {
    const n = this.route.n;
    if (!this.groundY || this.groundY.length !== n) this.groundY = new Float32Array(n).fill(NaN);
    if (!isNaN(this.groundY[i])) return this.groundY[i];
    const [ox, oz] = this._snap(i);
    const y0 = this._routeY(i), x = this.rx[i] + ox, z = this.rz[i] + oz;
    const meshes = [];
    for (const c of this.chunks.values()) for (const o of c.ground || []) {
      const b = o.geometry.boundingBox;
      if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z) meshes.push(o);
    }
    if (!meshes.length) return y0; // aún sin construir: no se guarda
    this._gray = this._gray || new THREE.Raycaster();
    this._gray.set(new THREE.Vector3(x, y0 + 2.6, z), new THREE.Vector3(0, -1, 0));
    this._gray.far = 9;
    const hits = this._gray.intersectObjects(meshes, false);
    // la superficie más alta cerca de la ruta; si todo queda por encima (suelo que tapa el camino) la más baja
    // de esas, salvo que sea un paso elevado; sin nada debajo (barranco) se queda la altura de la ruta
    let g = y0;
    const inWin = hits.find((h) => h.point.y <= y0 + 1.2 && h.point.y > y0 - 1.5);
    if (inWin) g = inWin.point.y;
    else { const above = hits.filter((h) => h.point.y > y0 + 1.2 && h.point.y < y0 + 2.6); if (above.length) g = above[above.length - 1].point.y; }
    this.groundY[i] = g;
    return g;
  }

  // Suelo visible justo bajo un punto (x, z) cualquiera (cada rueda), cerca de la altura de la ruta y0
  _groundXZ(x, z, y0, fb) {
    const key = Math.round(x * 4) * 1e6 + Math.round(z * 4);
    this._gcache ||= new Map();
    const hit = this._gcache.get(key);
    if (hit !== undefined) return hit;
    const meshes = [];
    for (const c of this.chunks.values()) for (const o of c.ground || []) {
      const b = o.geometry.boundingBox;
      if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z) meshes.push(o);
    }
    if (!meshes.length) return fb;
    this._gray2 ||= new THREE.Raycaster();
    this._gray2.set(new THREE.Vector3(x, y0 + 2.6, z), new THREE.Vector3(0, -1, 0));
    this._gray2.far = 5;
    const hits = this._gray2.intersectObjects(meshes, false);
    // la superficie visible más alta en una ventana razonable alrededor de la ruta: nunca queda nada tapando la rueda
    const h = hits.find((q) => q.point.y <= y0 + 2.4 && q.point.y > y0 - 2);
    const g = h ? h.point.y : fb;
    if (this._gcache.size > 4000) this._gcache.clear();
    this._gcache.set(key, g);
    return g;
  }

  _riderY(fi) {
    const i = Math.max(0, Math.min(this.route.n - 2, Math.floor(fi))), t = fi - i;
    // mediana de tres puntos: un hueco suelto entre dos tramos de calzada no hace botar al ciclista
    const n = this.route.n, g = (k) => this._groundAt(Math.max(0, Math.min(n - 1, k)));
    const med = (k) => { const p = g(k - 1), q = g(k), r = g(k + 1); return Math.max(Math.min(p, q), Math.min(Math.max(p, q), r)); };
    const a = med(i), b = med(i + 1);
    return a + (b - a) * t;
  }

  _routeY(fi) {
    const n = this.route.n;
    const i = Math.max(0, Math.min(n - 2, Math.floor(fi))), t = fi - i;
    let a = this.relev[i], b = this.relev[i + 1];
    if (isNaN(a) || isNaN(b)) {
      const off = this._lastOff ?? 0;
      a = this.route.ele[i] + off; b = this.route.ele[i + 1] + off;
    } else this._lastOff = a - this.route.ele[i];
    return a + (b - a) * t - this.h0;
  }

  // ---------- Perfil de la ruta ----------
  // La calzada sigue exactamente las pendientes del GPX (las mismas que nota el rodillo) y se coloca a la
  // altura del relieve real con un desfase suavizado de ±500 m, para que encaje con el terreno de alrededor.
  _routeProfile(onProgress) {
    if (this.routeDem) return this.routeDem;
    const gen = this.gen;
    this.routeDem = (async () => {
      const { route } = this;
      const need = new Set();
      for (let i = 0; i < route.n; i++) {
        const fx = lon2x(route.lon[i]), fy = lat2y(route.lat[i]);
        for (const [dx, dy] of [[0, 0], [0.006, 0.006], [-0.006, -0.006], [0.006, -0.006], [-0.006, 0.006]]) need.add(Math.floor(fx + dx) + '/' + Math.floor(fy + dy));
      }
      const list = [...need];
      let done = 0;
      const worker = async () => {
        while (list.length) {
          const [x, y] = list.pop().split('/').map(Number);
          await this._demTile(x, y).p;
          onProgress?.(++done, need.size);
        }
      };
      await Promise.all(Array.from({ length: 8 }, worker));
      if (gen !== this.gen) return;
      const n = route.n, diff = new Float64Array(n + 1), cnt = new Float64Array(n + 1);
      for (let i = 0; i < n; i++) {
        const d = this.demAt(lon2x(route.lon[i]), lat2y(route.lat[i]));
        const ok = !isNaN(d);
        diff[i + 1] = diff[i] + (ok ? d - route.ele[i] : 0);
        cnt[i + 1] = cnt[i] + (ok ? 1 : 0);
      }
      const W = Math.max(5, Math.round(500 / route.step));
      for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - W), b = Math.min(n, i + W + 1);
        const c = cnt[b] - cnt[a];
        this.relev[i] = route.ele[i] + (c ? (diff[b] - diff[a]) / c : 0);
      }
      this.relevBase = Float64Array.from(this.relev);
      this._repeatPasses();
      // Donde el relieve queda más de 6 m por DEBAJO de la carretera (barranco bajo un puente, tajo, terraplén),
      // el terreno no se sube hasta la calzada: así no salen montículos falsos en mitad del barranco.
      this.over = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        const d = this.demAt(lon2x(route.lon[i]), lat2y(route.lat[i]));
        if (!isNaN(d) && d < this.relev[i] - 6) this.over[i] = 1;
      }
      // Puentes de la ruta sobre un tajo o un valle (el relieve queda más de 6 m por debajo): el modelo de 30 m
      // los rellena, así que bajo el vano se excava un cauce y luego se levanta un puente de piedra con arcos
      this._computeSpans();
      // Regla del relieve: donde el terreno del mapa se separa más de 20 m de la carretera durante 60 m o más
      // (puente o túnel sin marcar, gran desmonte o error del modelo), se anota como dudoso. Las diferencias
      // menores son normales en carreteras de montaña (el modelo tiene celdas de 30 m) y el terreno junto a la
      // carretera ya se ajusta solo a su altura.
      let run = 0;
      for (let i = 0; i < n; i++) {
        const d = this.demAt(lon2x(route.lon[i]), lat2y(route.lat[i]));
        const off = isNaN(d) ? 0 : d - this.relev[i];
        if (Math.abs(off) > 20) run++;
        else run = 0;
        if (run === Math.max(3, Math.round(60 / route.step))) this._note(i, 0, 0, 'doubt', `El relieve del mapa está ${Math.round(Math.abs(off))} m ${off > 0 ? 'por encima' : 'por debajo'} de la carretera: posible desmonte, terraplén, puente o túnel`);
      }
      this.routeReady = true;
    })();
    return this.routeDem;
  }

  // Tramos que la ruta repite (salida y llegada por las mismas calles, ida y vuelta, cruces): una calle solo tiene
  // una altura. La segunda pasada toma la altura de la primera, con una transición suave de ±80 m al entrar y salir.
  // Se mide sobre la trayectoria real (el GPS ya llevado a su calle) en cuanto se conoce: con el GPS desviado 10-30 m
  // (calles estrechas bajo la roca, gargantas) las dos pasadas por la misma calle quedaban a más de 8 m en el GPS y
  // cada una con su altura (3 m de diferencia en Setenil: escalones, rampas y calzadas colgadas al cruzarse).
  // «Otra pasada» es la que la ruta dejó atrás alejándose más de 20 m de ese sitio (no solo la de hace 300 m): así
  // también cuentan las idas y vueltas cortas por la misma calle. Y dos calles distintas del mapa a más de 3 m
  // (calles a distinto nivel en los pueblos de ladera) no se igualan.
  _repeatPasses() {
    const base = this.relevBase, n = this.route.n;
    if (!base || base.length !== n) return;
    const sx = this.snapX, sz = this.snapZ, mr = this._mroad;
    const px = (k) => this.rx[k] + (sx?.[k] || 0), pz = (k) => this.rz[k] + (sz?.[k] || 0);
    // back[i]: el último punto anterior desde el que la ruta ya estaba a más de 20 m de i
    const back = new Int32Array(n).fill(-1), gap = Math.round(300 / this.route.step);
    for (let i = 0; i < n; i++) {
      for (let k = i - 1; k >= 0; k--) if ((px(k) - px(i)) ** 2 + (pz(k) - pz(i)) ** 2 > 400) { back[i] = k; break; }
    }
    const rel = Float64Array.from(base), corr = new Float64Array(n), w = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const lim = back[i];
      if (lim < 1) continue;
      const xi = px(i), zi = pz(i), cx = Math.floor(this.rx[i] / 40), cz = Math.floor(this.rz[i] / 40);
      const ri = mr?.get(i);
      // distancia al TRAMO de la pasada anterior (no solo a sus puntos, que van cada 10 m): en un cruce en
      // ángulo recto los puntos de las dos pasadas pueden quedar a más de 8 m aunque las calles se toquen
      let by = NaN, bd = 64;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
        for (const j of this.grid.get((cx + a) * 100000 + cz + b) || []) {
          if (j >= lim) continue; // solo pasadas anteriores
          for (const j2 of [j - 1, j + 1]) {
            if (j2 < 0 || j2 >= n || j2 >= lim) continue;
            const ex = px(j2) - px(j), ez = pz(j2) - pz(j);
            const t = Math.max(0, Math.min(1, ((xi - px(j)) * ex + (zi - pz(j)) * ez) / (ex * ex + ez * ez || 1)));
            const d = (px(j) + ex * t - xi) ** 2 + (pz(j) + ez * t - zi) ** 2;
            if (d >= bd) continue;
            const rj = mr?.get(t < 0.5 ? j : j2);
            if (d > 9 && ri && rj && ri.src !== rj.src) continue; // otra calle del mapa, a otro nivel
            // vuelta corta (menos de 300 m de ruta entre las dos pasadas): solo si van por la misma calle del mapa y
            // casi por el mismo sitio; las dos ramas de una curva de herradura no se tocan (tienen otra altura)
            if (j2 >= i - gap && (d > 6.25 || !ri || !rj || ri.src !== rj.src)) continue;
            // en puentes y túneles solo la otra pasada por el MISMO puente o túnel (no la calle de debajo o de encima)
            if ((this.flag[i] || this.flag[j] || this.flag[j2]) && (this.flag[i] !== this.flag[j] || d > 16 || (ri && rj && ri.src !== rj.src))) continue;
            bd = d; by = rel[j] + (rel[j2] - rel[j]) * t;
          }
        }
      }
      // la pasada anterior ya puede venir corregida (tercera pasada por la misma calle): se usa su altura final
      if (!isNaN(by)) { corr[i] = by - base[i]; w[i] = 1; rel[i] = by; }
    }
    const K = Math.max(2, Math.round(80 / this.route.step));
    // lo ya construido no cambia de altura (si no, la calzada ya hecha y el perfil del ciclista dejarían de coincidir)
    const route = this.route, built = (i) => this.chunks?.get(Math.floor(lon2x(route.lon[i]) * SUB) + ',' + Math.floor(lat2y(route.lat[i]) * SUB))?.built;
    for (let i = 0; i < n; i++) {
      if (built(i)) continue;
      if (w[i]) { this.relev[i] = base[i] + corr[i]; continue; }
      // fuera del tramo repetido: rampa hacia la corrección de los tramos de alrededor. Con tramos corregidos a los
      // dos lados (un puente que la ruta cruza dos veces, con la segunda pasada corregida antes y después) se
      // interpola entre los dos; si no, la rampa tomaba la de un lado hasta la mitad y la del otro después
      // (escalón de 1,6 m en mitad del Puente Nuevo de Ronda)
      let kl = 0, kr = 0;
      for (let k = 1; k <= K && !kl; k++) if (i - k >= 0 && w[i - k]) kl = k;
      for (let k = 1; k <= K && !kr; k++) if (i + k < n && w[i + k]) kr = k;
      let c = 0;
      if (kl && kr) c = (corr[i - kl] * kr + corr[i + kr] * kl) / (kl + kr);
      else if (kl) c = corr[i - kl] * (1 - kl / (K + 1));
      else if (kr) c = corr[i + kr] * (1 - kr / (K + 1));
      this.relev[i] = base[i] + c;
    }
  }

  // ---------- Reglas estrictas: detalles exactos del mapa ----------
  // Los elementos especiales (gradas, marquesinas de gasolinera, estatuas, obeliscos, fuentes) SOLO se dibujan
  // cuando OpenStreetMap los marca expresamente con su etiqueta. Si falta la etiqueta o algo no encaja,
  // se dibuja lo neutro (un edificio normal o nada) y queda anotado en la revisión. Nunca se inventa.
  _osmDetails() {
    if (this.osmP) return this.osmP;
    if (this.planet) return (this.osmP = Promise.resolve());
    const { route } = this;
    const key = 'rodillo3d.osm4.' + (route.name || '') + '.' + Math.round(route.total);
    this.osmP = (async () => {
      let data = null;
      try { data = JSON.parse(localStorage.getItem(key) || 'null'); } catch {}
      if (!data && route.osmUrl) {
        try { const res = await fetch(route.osmUrl); if (res.ok) data = (await res.json()).elements; } catch (e) { console.warn('Detalles guardados no disponibles', e); }
      }
      if (!data) {
        // Rectángulo que contiene la ruta (consulta ligera); luego se descarta lo que esté a más de 150 m
        let la0 = 90, la1 = -90, lo0 = 180, lo1 = -180;
        for (let i = 0; i < route.n; i++) { la0 = Math.min(la0, route.lat[i]); la1 = Math.max(la1, route.lat[i]); lo0 = Math.min(lo0, route.lon[i]); lo1 = Math.max(lo1, route.lon[i]); }
        const A = `(${(la0 - 0.002).toFixed(5)},${(lo0 - 0.002).toFixed(5)},${(la1 + 0.002).toFixed(5)},${(lo1 + 0.002).toFixed(5)})`;
        const q = `[out:json][timeout:60];(
          way["building"~"^(grandstand|stadium)$"]${A};
          way["leisure"~"^(stadium|track|pitch)$"]${A};
          nwr["amenity"="fuel"]${A};
          way["building"="roof"]${A};
          way["man_made"="canopy"]${A};
          nwr["tourism"="artwork"]${A};
          nwr["historic"~"^(memorial|monument)$"]${A};
          nwr["amenity"="fountain"]${A};
          nwr["historic"~"^(wayside_cross|wayside_shrine)$"]${A};
          node["amenity"="place_of_worship"]["name"]${A};
          node["man_made"~"^(windmill|cross)$"]${A};
          way["natural"="cliff"]${A};
          node["natural"="tree"]${A};
          way["natural"="tree_row"]${A};
          way["barrier"~"^(wall|fence|hedge|retaining_wall)$"]${A};
        );out tags geom qt;`;
        const urls = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
        for (const url of [...urls, ...urls]) {
          try {
            const res = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const j = JSON.parse(await res.text()); // algunos servidores devuelven errores en XML: aquí fallan y se prueba otro
            data = j.elements.map((e) => ({ t: e.tags || {}, p: e.lat != null ? [[e.lat, e.lon]] : e.center ? [[e.center.lat, e.center.lon]] : (e.geometry || []).map((g) => [g.lat, g.lon]) }))
              .filter((e) => e.p.length);
            try { localStorage.setItem(key, JSON.stringify(data)); } catch {}
            break;
          } catch (e) { console.warn('Detalles de OpenStreetMap no disponibles en', url, e); }
        }
      }
      const o = { ok: !!data, stands: [], fields: [], fuels: [], roofs: [], art: [], cliffs: [], trees: [], lines: [] };
      // Datos abiertos de los elementos con nombre: se piden a la vez (de 4 en 4) para no retrasar la carga
      const pre = new Map(), cand = (data || []).filter((e) => (e.t.name || e.t.wikidata) && (e.t.tourism === 'artwork' || e.t.historic || e.t.amenity === 'place_of_worship' || e.t.amenity === 'fountain' || e.t.man_made));
      {
        const near = cand.filter((e) => { const [x, z] = this.xz(e.p[0][0], e.p[0][1]); return this.nearestRoute(x, z, 150); });
        let next = 0;
        const run = async () => { while (next < near.length) { const e = near[next++]; const la = e.p.reduce((a, q) => a + q[0], 0) / e.p.length, lo = e.p.reduce((a, q) => a + q[1], 0) / e.p.length; pre.set(e, await autoLandmark(e.t, la, lo)); } };
        // como mucho 20 s: lo que no llegue se dibuja con la plantilla de su tipo (y la próxima vez ya estará guardado)
        await Promise.race([Promise.all([run(), run(), run(), run()]), new Promise((r) => setTimeout(r, 20000))]);
      }
      for (const e of data || []) {
        const xz = e.p.map(([la, lo]) => this.xz(la, lo));
        // tajos y paredes de roca (la parte alta queda a la izquierda de la línea): solo los que pasan junto a la ruta
        if (e.t.natural === 'cliff') { if (xz.length >= 2 && xz.some((q) => this.nearestRoute(q[0], q[1], 40))) o.cliffs.push(xz); continue; }
        // árboles sueltos, hileras de árboles, setos, muros y vallas que el mapa marca junto a la ruta
        if (e.t.natural === 'tree') { if (this.nearestRoute(xz[0][0], xz[0][1], 150)) o.trees.push(xz[0]); continue; }
        if (e.t.natural === 'tree_row' || e.t.barrier) {
          if (xz.length >= 2 && xz.some((q) => this.nearestRoute(q[0], q[1], 150))) o.lines.push({ kind: e.t.natural === 'tree_row' ? 'row' : e.t.barrier, pts: xz });
          continue;
        }
        { let cx = 0, cz = 0; for (const p of xz) { cx += p[0] / xz.length; cz += p[1] / xz.length; } if (!this.nearestRoute(cx, cz, 150)) continue; }
        const ring = new Float32Array(xz.flat());
        const c = xz.reduce((a, p) => [a[0] + p[0] / xz.length, a[1] + p[1] / xz.length], [0, 0]);
        const t = e.t;
        if (/^(grandstand|stadium)$/.test(t.building || '') && xz.length >= 4) o.stands.push({ ring, cx: c[0], cz: c[1], name: t.name || '' });
        else if (/^(stadium|track|pitch)$/.test(t.leisure || '') && xz.length >= 4) o.fields.push({ ring, cx: c[0], cz: c[1], cls: t.leisure });
        else if (t.amenity === 'fuel') o.fuels.push({ x: c[0], z: c[1], name: t.name || t.brand || '', ring: xz.length >= 4 ? ring : null });
        else if ((t.building === 'roof' || t.man_made === 'canopy') && xz.length >= 4) o.roofs.push({ ring, cx: c[0], cz: c[1] });
        else if (t.amenity === 'fountain') o.art.push({ kind: 'fountain', x: c[0], z: c[1], name: t.name || '' });
        else {
          const at = t.artwork_type || '', mem = t.memorial || '';
          const nm = (t.name || '').toLowerCase();
          const kind = /toro|bull|caballo|horse|león|leon|lion|águila|aguila/.test(nm) && /statue|sculpture/.test(at + mem) ? 'animal'
            : /bust/.test(at + mem) ? 'bust'
            : at === 'sculpture' && !/monumento a |homenaje|estatua/.test(nm) ? 'sculpture'
            : /statue|sculpture/.test(at) || /statue/.test(mem) ? 'statue'
            : mem === 'obelisk' || t.historic === 'monument' || at === 'obelisk' ? 'monument' : null;
          const plain = /plaque|graffiti|mural|street_art|blue_plaque/i.test(at + mem) || t.tourism === 'information';
          // Norma de elementos con nombre: mapa → catálogo de fotos → Wikidata → palabras del nombre (ver landmarks.js)
          // Catálogo a mano (si lo hay) → mapa → datos abiertos automáticos (Wikidata y su foto) → nombre
          const cat = fromCatalog(t.name);
          let auto = null;
          if (!cat && !plain) auto = pre.get(e) || null;
          let found = cat || (kind ? { kind, opts: {}, how: 'mapa' } : null) || (auto?.kind ? { kind: auto.kind, opts: {}, how: 'Wikidata' } : null) ||
            (!plain && (t.name || t.wikidata) ? (await fromWikidata(t.wikidata)) || fromName(t.name) || fromName(t.historic === 'wayside_cross' ? 'cruz' : t.historic === 'wayside_shrine' ? 'ermita' : t.man_made || '') : null);
          if (found && auto && Object.keys(auto.opts).length) found = { ...found, opts: { ...auto.opts, ...found.opts } };
          if (found && !plain) {
            o.art.push({ kind: found.kind, opts: found.opts, x: c[0], z: c[1], name: t.name || '', ring: xz.length >= 4 ? ring : null });
            const extra = auto?.src?.length ? ` · ajustado con ${auto.src.join(', ')}${auto.opts.h ? ` (alto ${auto.opts.h} m)` : ''}` : '';
            if (found.how !== 'mapa' || extra) this._note(-1, c[0], c[1], 'info', `«${t.name || 'Sin nombre'}»: ${found.how === 'mapa' ? 'forma según el mapa' : 'el mapa no dice su forma; modelado según ' + (found.how === 'fotos' ? 'fotos del sitio' : found.how === 'Wikidata' ? 'su ficha de Wikidata' : 'su nombre')} (${KIND_ES[found.kind] || found.kind})${extra}`);
          } else if ((t.tourism === 'artwork' || t.historic || t.amenity === 'place_of_worship') && !plain && !/stone/.test(at + mem)) {
            // Con nombre pero sin forma conocida ni pistas: no se inventa, se marca para comprobarla
            this._note(-1, c[0], c[1], t.name ? 'doubt' : 'info', (t.name ? `«${t.name}»` : 'Obra o recuerdo') + ': ni el mapa, ni las fotos del catálogo, ni Wikidata, ni el nombre dicen qué forma tiene; no se dibuja');
          }
        }
      }
      if (!o.ok) this._note(0, this.rx[0], this.rz[0], 'doubt', 'No se pudieron leer los detalles de OpenStreetMap: no se dibuja ninguna grada, marquesina ni estatua');
      this.osm = o;
      return o;
    })();
    return this.osmP;
  }

  // Abrigo de roca sobre la calle en el punto i (o null). Condiciones, todas a la vez:
  //  · calle de pueblo asfaltada o empedrada (no carreteras ni caminos de campo),
  //  · un tajo de OpenStreetMap (natural=cliff) a menos de 5 m del borde de la calzada,
  //  · y la calle va al pie del tajo, no por arriba junto al borde.
  // Las carreteras (desmontes) y los muros (barrier=*, no natural=cliff) no cumplen: ahí no se pone techo.
  // El tajo se cartografía a mano y va y viene 4–10 m: los huecos cortos (≤ 50 m) de la misma calle se rellenan
  _shelter(i) {
    if (!this.osm?.cliffs?.length || i <= 0 || i >= this.route.n - 1) return null;
    this._shel2 ||= new Map();
    if (this._shel2.has(i)) return this._shel2.get(i);
    let out = this._shelterRaw(i);
    if (!out) {
      let a = null, b = null;
      for (let d = 1; d <= 5 && !a; d++) a = this._shelterRaw(i - d);
      for (let d = 1; d <= 5 && !b; d++) b = this._shelterRaw(i + d);
      if (a && b && a.nx * b.nx + a.nz * b.nz > 0.3) { const L = Math.hypot(a.nx + b.nx, a.nz + b.nz); out = { nx: (a.nx + b.nx) / L, nz: (a.nz + b.nz) / L, dc: (a.dc + b.dc) / 2, hw: a.hw, top: Math.max(a.top, b.top) }; }
    }
    this._shel2.set(i, out);
    if (out && !this._shel2.get(i - 1)) this._note(i, 0, 0, 'fix', 'Calle al pie de un tajo: abrigo de roca por encima, con 4,6 m libres para pasar');
    return out;
  }

  _shelterRaw(i) {
    const cl = this.osm?.cliffs;
    if (!cl?.length || i <= 0 || i >= this.route.n - 1) return null;
    this._shel ||= new Map();
    if (this._shel.has(i)) return this._shel.get(i);
    let out = null;
    const rd = this._mroad?.get(i);
    if (this.surf[i] === 1 && rd && (rd.cls === 'minor' || rd.cls === 'service') && !['footway', 'cycleway', 'steps', 'path'].includes(rd.sub) && !this.flag[i]) {
      const hw = (ROADS[rd.cls]?.[0] ?? 4) / 2;
      const x = this.rx[i] + this.snapX[i], z = this.rz[i] + this.snapZ[i];
      let best = null;
      for (const L of cl) for (let k = 0; k + 1 < L.length; k++) {
        const [ax, az] = L[k], ex = L[k + 1][0] - ax, ez = L[k + 1][1] - az, l2 = ex * ex + ez * ez || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2));
        const d = Math.hypot(x - ax - ex * t, z - az - ez * t);
        if (d <= hw + 5 && (!best || d < best.d)) best = { d, ex, ez, l: Math.sqrt(l2), qx: ax + ex * t, qz: az + ez * t };
      }
      if (best) {
        // Lado alto del tajo: en OpenStreetMap queda a la izquierda de la línea. El relieve de 30 m no ve un tajo
        // de 20 m en una garganta estrecha, así que solo se le hace caso si contradice el mapa con claridad (≥ 5 m).
        const raw = (px, pz) => { const [la, lo] = this.ll(px, pz); return this.demAt(lon2x(lo), lat2y(la)); };
        let nx = best.ez / best.l, nz = -best.ex / best.l;
        const up = (sg) => Math.max(raw(x + sg * nx * 12, z + sg * nz * 12), raw(x + sg * nx * 18, z + sg * nz * 18), raw(x + sg * nx * 25, z + sg * nz * 25));
        let hi = up(1);
        const lo2 = up(-1);
        if (lo2 > hi + 5) { nx = -nx; nz = -nz; hi = lo2; } // (sin relieve cargado, NaN: manda el mapa)
        // la calle tiene que ir al pie (no por arriba, al borde del tajo)
        const side = (x - best.qx) * nx + (z - best.qz) * nz;
        if (side <= 1) out = { nx, nz, dc: best.d, hw, top: isNaN(hi) ? this.relev[i] + 14 : Math.max(hi, this.relev[i] + 14) };
      }
    }
    this._shel.set(i, out);
    return out;
  }

  // ¿Pasa la ruta por dentro de este polígono?
  // Regla 1 (el ciclista siempre por calle o camino): se mira la trayectoria real del ciclista cada 2,5 m (no solo los
  // puntos del GPS cada 10 m, que pueden saltarse una grada estrecha) contra el polígono del mapa y contra el rectángulo
  // que de verdad se dibuja, con 1,2 m de margen para el ciclista y su bici.
  _routeHits(ring, R, margin = 1.2) {
    const q = this.nearestRoute(R.cx, R.cz, Math.max(R.L, R.W) / 2 + margin + 20);
    if (!q) return false;
    const n = this.route.n, i0 = Math.max(0, q.i - 60), i1 = Math.min(n - 1, q.i + 60);
    const inRect = (x, z) => {
      const dx = x - R.cx, dz = z - R.cz;
      return Math.abs(dx * R.ux + dz * R.uz) < R.L / 2 + margin && Math.abs(dx * R.vx + dz * R.vz) < R.W / 2 + margin;
    };
    for (let f4 = i0 * 4; f4 <= i1 * 4 && f4 < (n - 1) * 4; f4++) {
      const k = f4 >> 2, t = (f4 & 3) / 4;
      const [x, z] = this.routeReady ? this._pathXZ(f4) : [this.rx[k] + (this.rx[k + 1] - this.rx[k]) * t, this.rz[k] + (this.rz[k + 1] - this.rz[k]) * t];
      if (inPoly([ring], x, z) || inRect(x, z)) return true;
    }
    return false;
  }

  // Ajusta un rectángulo del mapa al volumen que mide el LiDAR (alturas sobre el suelo): busca el desplazamiento que
  // mejor encaja (hasta 12 m), luego el largo y el ancho reales y la altura (percentil 90). null si no hay datos claros.
  _fitLidar(R, g) {
    if (!g) return null;
    const S = 1.5, M = 14, at = (u, v) => {
      const [la, lo] = this.ll(R.cx + R.ux * u + R.vx * v, R.cz + R.uz * u + R.vz * v);
      return lidarAt(g, la, lo);
    };
    const nu = Math.ceil((R.L / 2 + M) / S), nv = Math.ceil((R.W / 2 + M) / S), W = 2 * nu + 1, Hn = 2 * nv + 1;
    const hgt = new Float32Array(W * Hn);
    let unk = 0;
    for (let j = 0; j < Hn; j++) for (let i = 0; i < W; i++) { const h = at((i - nu) * S, (j - nv) * S); if (!(h >= 0)) unk++; hgt[j * W + i] = h >= 0 ? h : NaN; }
    if (unk > 0.3 * W * Hn) return null;
    const on = (i, j) => hgt[j * W + i] >= 2.5;
    const hu = Math.round(R.L / 2 / S), hv = Math.round(R.W / 2 / S), rng = Math.round(12 / S);
    let best = -Infinity, bi = 0, bj = 0;
    for (let dj = -rng; dj <= rng; dj++) for (let di = -rng; di <= rng; di++) {
      let sc = 0;
      for (let j = nv + dj - hv; j <= nv + dj + hv; j++) for (let i = nu + di - hu; i <= nu + di + hu; i++) sc += on(i, j) ? 1 : -1;
      sc -= 0.01 * (di * di + dj * dj); // a igualdad, el menor desplazamiento
      if (sc > best) { best = sc; bi = di; bj = dj; }
    }
    // Largo y ancho: filas y columnas (con 4 m de holgura) donde más de la mitad de las celdas tienen volumen
    const ext = (along) => {
      const [n0, nC, h0, h1, o0, o1] = along ? [W, nu + bi, hu, hv, nv + bj, 0] : [Hn, nv + bj, hv, hu, nu + bi, 0];
      const pad = Math.round(4 / S), keep = [];
      for (let a = nC - h0 - pad; a <= nC + h0 + pad; a++) {
        if (a < 0 || a >= n0) continue;
        let k = 0, t = 0;
        for (let b = o0 - h1; b <= o0 + h1; b++) { const v = along ? on(a, b) : on(b, a); t++; if (v) k++; }
        if (k > t / 2) keep.push(a);
      }
      return keep.length ? [keep[0], keep[keep.length - 1]] : null;
    };
    const eu = ext(true), ev = ext(false);
    if (!eu || !ev) return null;
    const u0 = (eu[0] - nu - 0.5) * S, u1 = (eu[1] - nu + 0.5) * S, v0 = (ev[0] - nv - 0.5) * S, v1 = (ev[1] - nv + 0.5) * S;
    const L = u1 - u0, Wd = v1 - v0;
    if (L < 5 || Wd < 3 || L > R.L * 1.5 + 8 || Wd > R.W * 1.5 + 8) return null;
    const hs = [];
    for (let j = ev[0]; j <= ev[1]; j++) for (let i = eu[0]; i <= eu[1]; i++) if (on(i, j)) hs.push(hgt[j * W + i]);
    if (hs.length < 0.4 * (eu[1] - eu[0] + 1) * (ev[1] - ev[0] + 1)) return null;
    hs.sort((a, b) => a - b);
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    return { R: { cx: R.cx + R.ux * um + R.vx * vm, cz: R.cz + R.uz * um + R.vz * vm, L, W: Wd }, h: hs[Math.floor(0.9 * (hs.length - 1))] };
  }

  // Tramos a lo largo de un rectángulo (eje largo, u de −L/2 a L/2) por los que no pasa la trayectoria del ciclista,
  // dejando 'gap' metros libres a cada lado de por donde pasa
  _freeSpans(R, gap) {
    const q = this.nearestRoute(R.cx, R.cz, Math.max(R.L, R.W) / 2 + 25);
    if (!q) return [[-R.L / 2, R.L / 2]];
    const n = this.route.n, used = [];
    for (let f4 = Math.max(0, q.i - 60) * 4; f4 < Math.min(n - 1, q.i + 60) * 4; f4++) {
      const k = f4 >> 2, t = (f4 & 3) / 4;
      const [x, z] = this.routeReady ? this._pathXZ(f4) : [this.rx[k] + (this.rx[k + 1] - this.rx[k]) * t, this.rz[k] + (this.rz[k + 1] - this.rz[k]) * t];
      const dx = x - R.cx, dz = z - R.cz, u = dx * R.ux + dz * R.uz, v = dx * R.vx + dz * R.vz;
      if (Math.abs(v) < R.W / 2 + 1.5 && Math.abs(u) < R.L / 2 + gap) used.push(u);
    }
    if (!used.length) return [[-R.L / 2, R.L / 2]];
    used.sort((a, b) => a - b);
    const out = [];
    let cur = -R.L / 2;
    for (const u of used) { if (u - gap > cur) out.push([cur, Math.min(R.L / 2, u - gap)]); cur = Math.max(cur, u + gap); }
    if (cur < R.L / 2) out.push([cur, R.L / 2]);
    return out.filter(([a, b]) => b > a);
  }

  // Anota algo en la revisión automática (se agrupan los avisos iguales a menos de 80 m)
  _note(i, x, z, level, text) {
    if (i < 0) { const q = this.nearestRoute(x, z, 400); if (!q) return; i = q.i; }
    const key = text.replace(/[0-9]+/g, '#') + '|' + Math.round(i * this.route.step / 80);
    if (this.auditKeys.has(key)) return;
    this.auditKeys.add(key);
    this.audit.push({ d: i * this.route.step, level, text, lat: this.route.lat[i], lon: this.route.lon[i] });
    this.audit.sort((a, b) => a.d - b.d);
  }

  // Revisión completa: lee el mapa de toda la ruta (sin construir el 3D) y aplica las reglas en cada tramo
  auditAll(onProgress) {
    if (this._auditAllP) return this._auditAllP;
    const { route } = this;
    const list = [];
    const seen = new Set();
    for (let i = 0; i < route.n; i++) {
      const k = Math.floor(lon2x(route.lon[i])) + '/' + Math.floor(lat2y(route.lat[i]));
      if (!seen.has(k)) { seen.add(k); list.push(k); }
    }
    let done = 0;
    const gen = this.gen;
    this._auditAllP = (async () => {
      const worker = async () => {
        while (list.length && gen === this.gen) {
          const k = list.shift(), [x, y] = k.split('/').map(Number);
          const t = this.tiles.get(k);
          if (t) await t.p;
          else {
            // Solo el mapa (sin relieve ni 3D): se aplican las reglas y se descarta
            await this._routeProfile(); await this._osmDetails();
            let mvt = {};
            try {
              const res = await fetch(this.mvtUrl.replace('{z}', Z).replace('{x}', x).replace('{y}', y));
              if (res.ok && res.status !== 204) mvt = decodeMvt(await res.arrayBuffer());
            } catch (e) { this._note(-1, ...this.xz(y2lat(y + 0.5), x2lon(x + 0.5)), 'doubt', 'No se pudo leer el mapa de una zona de la ruta'); }
            if (gen !== this.gen) return;
            this._profile(x, y, this._prepTile(x, y, mvt));
          }
          onProgress?.(++done, seen.size);
        }
      };
      await Promise.all([worker(), worker()]);
      this.audited = gen === this.gen;
    })();
    return this._auditAllP;
  }

  // Calle (o lugar) y pueblo por donde va el ciclista
  placeLabel() { const p = this.placeParts(); return p ? [p.street, p.town].filter(Boolean).join(' · ') : ''; }
  placeParts() {
    if (this.idx == null || !this.route) return null;
    const i = Math.round(this.idx);
    const street = this.street[i] || '';
    const x = this.rx[i], z = this.rz[i];
    let town = null, td = Infinity, near = null, nd = Infinity;
    for (const p of this.places.values()) {
      const d = Math.hypot(p.x - x, p.z - z);
      const big = p.cls === 'city' || p.cls === 'town';
      const reach = p.cls === 'city' ? 4000 : p.cls === 'town' ? 2500 : p.cls === 'village' ? 1200 : 600;
      if (['city', 'town', 'village', 'hamlet', 'isolated_dwelling'].includes(p.cls)) {
        if (d < reach && (d / reach) < td) { td = d / reach; town = p; }
        const w = d / (big ? 3 : 1);
        if (w < nd) { nd = w; near = p; }
      }
    }
    const where = town ? town.name : near ? `Cerca de ${near.name}` : '';
    return { town: where, street: street || (where ? 'Campo abierto' : '') };
  }

  // ---------- Datos por tesela ----------
  _tile(tx, ty) {
    const k = tx + '/' + ty;
    let t = this.tiles.get(k);
    if (t) return t;
    t = { tx, ty, ready: false, data: null };
    this.tiles.set(k, t);
    this.pendingTiles = (this.pendingTiles || 0) + 1;
    const gen = this.gen;
    t.p = (async () => {
      // Relieve de esta tesela y de las vecinas (para que los bordes encajen)
      const dems = [];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) dems.push(this._demTile(tx + i, ty + j).p);
      // En España, edificios del Catastro: llegan después (tarda) y cambian las casas de los trozos que aún no se ven
      if (!this.planet) this._catastro(tx, ty, (c, parts) => {
        const apply = () => {
          if (gen !== this.gen || !t.data || !parts.length) return;
          this._useCatastro(t.data, new Map([[c, parts]]));
          const k = (tx * SUB + (c % SUB)) + ',' + (ty * SUB + Math.floor(c / SUB)), ch = this.chunks.get(k);
          if (ch?.built) { this._disposeChunk(ch); this.chunks.delete(k); } // se vuelve a construir con ellos
        };
        if (t.ready) apply(); else t.p.then(apply);
      });
      const sigP = this.sigpac ? sigpacTile(tx, ty).catch(() => null) : null;
      let mvt = null;
      if (this.mvtUrl && !this.planet) {
        for (let a = 1; a <= 3 && !mvt; a++) {
          try {
            const res = await fetch(this.mvtUrl.replace('{z}', Z).replace('{x}', tx).replace('{y}', ty));
            if (res.status === 204 || res.status === 404) { mvt = {}; break; }
            if (!res.ok) throw new Error('HTTP ' + res.status);
            mvt = decodeMvt(await res.arrayBuffer());
          } catch (e) {
            if (a >= 3) { this.failed++; console.warn('Mapa no disponible', tx, ty, e); mvt = {}; }
            else await new Promise((r) => setTimeout(r, 800 * a));
          }
        }
      }
      await Promise.all(dems);
      await this._routeProfile();
      await this._osmDetails();
      if (gen !== this.gen) return; // la ruta cambió mientras tanto
      const sig = sigP ? await sigP : null;
      if (gen !== this.gen) return;
      t.data = this._prepTile(tx, ty, mvt || {}, sig);
      this._profile(tx, ty, t.data);
      t.ready = true;
      this.pendingTiles--;
    })();
    return t;
  }

  // ---------- Catastro (España) ----------
  // Norma de fuentes oficiales: donde hay un registro público mejor que el mapa colaborativo, se usa ese. En España,
  // el Catastro (servicio INSPIRE de edificios, abierto) da la planta exacta de cada edificio, su número de plantas
  // sobre rasante, su uso y su año; con eso las casas tienen su forma y su altura reales (3 m por planta).
  // Se pide por trozos de ~500 m (los de cada tesela a menos de 650 m de la ruta) y en este orden:
  //   1. el archivo de la ruta ya preparado (samples/<ruta>.catastro.json, tools/catastro_wfs.py), si lo hay;
  //   2. lo guardado en este aparato de otra vez (IndexedDB, ver catcache.js);
  //   3. el servicio del Catastro: desde que se pulsa Visor o Pedalear se piden TODOS los trozos de la ruta en
  //      segundo plano, primero lo que el ciclista tiene delante, dos a la vez como mucho y, si el Catastro dice
  //      que vamos muy deprisa (403/429), se espera; si sigue sin dejar, se deja de preguntar.
  // Lo que no llega se queda como hasta ahora (edificios del mapa, OpenStreetMap).
  _catInES(la0, lo0, la1, lo1) {
    return (la1 > 35.9 && la0 < 43.9 && lo1 > -9.4 && lo0 < 4.4) || (la1 > 27.5 && la0 < 29.5 && lo1 > -18.3 && lo0 < -13.3);
  }

  // trozos de la tesela que tocan la ruta: [clave, c, caja [lat0, lon0, lat1, lon1], distancia a lo largo de la ruta]
  _catChunks(tx, ty) {
    const out = [];
    for (let cy = 0; cy < SUB; cy++) for (let cx = 0; cx < SUB; cx++) {
      const lo0 = x2lon(tx + cx / SUB), lo1 = x2lon(tx + (cx + 1) / SUB), la0 = y2lat(ty + (cy + 1) / SUB), la1 = y2lat(ty + cy / SUB);
      const [mx, mz] = this.xz((la0 + la1) / 2, (lo0 + lo1) / 2);
      const q = this.nearestRoute(mx, mz, 650);
      if (q) out.push([tx + '/' + ty + '/' + (cy * SUB + cx), cy * SUB + cx, [la0, lo0, la1, lo1], q.i * this.route.step]);
    }
    return out;
  }

  _catastro(tx, ty, onChunk) {
    if (this.noCatastro || !this._catInES(y2lat(ty + 1), x2lon(tx), y2lat(ty), x2lon(tx + 1))) return;
    this._catPrefetch();
    const gen = this.gen;
    for (const [key, c, box, d] of this._catChunks(tx, ty)) {
      this._catGet(key, box, d).then((r) => {
        if (!r || gen !== this.gen || !r[0].length) return;
        onChunk(c, this._catParts(r));
      });
    }
  }

  // desde Visor o Pedalear, toda la ruta en segundo plano (lo que ya está guardado no se vuelve a pedir)
  _catPrefetch() {
    if (this._catPre === this.route) return;
    this._catPre = this.route;
    const r = this.route, seen = new Set();
    for (let i = 0; i < r.n; i += Math.max(1, Math.round(150 / r.step))) {
      const fx = lon2x(r.lon[i]), fy = lat2y(r.lat[i]);
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
        const gx = Math.floor(fx * SUB) + a, gy = Math.floor(fy * SUB) + b, tx = Math.floor(gx / SUB), ty = Math.floor(gy / SUB);
        const k = tx + '/' + ty;
        if (seen.has(k)) continue;
        seen.add(k);
        if (this._catInES(y2lat(ty + 1), x2lon(tx), y2lat(ty), x2lon(tx + 1))) for (const [key, , box, d] of this._catChunks(tx, ty)) this._catGet(key, box, d);
      }
    }
  }

  // [partes, edificios] de un trozo: del archivo de la ruta, de este aparato o del Catastro (null si no se pudo)
  _catGet(key, box, d) {
    const route = this.route;
    if (this._catFor !== route) this._catReset(route);
    let p = this._catP.get(key);
    if (p) return p;
    this._catStat.want++;
    p = (async () => {
      if (this._catBaked) {
        const b = await this._catBaked;
        if (b?.trozos?.[key]) return b.trozos[key];
      }
      if (this.catOnlyBaked) return null; // el revisor: solo lo preparado, para que todas las pasadas sean iguales
      const saved = await catGet(key);
      if (saved) return saved;
      if (this._catOff) return null;
      const r = await new Promise((resolve) => { this._catQ.push({ key, box, d, resolve }); this._catPump(); });
      if (r) catPut(key, r);
      return r;
    })().finally(() => { if (this._catFor === route) { this._catStat.done++; this._catProgress(); } });
    this._catP.set(key, p);
    return p;
  }

  _catReset(route) {
    this._catFor = route; this._catP = new Map(); this._catQ = []; this._catOff = false;
    this._catStat = { want: 0, done: 0, net: 0, t0: performance.now() };
    this._catBaked = route.catUrl ? fetch(route.catUrl).then((res) => (res.ok ? res.json() : null)).catch(() => null) : null;
  }

  _catProgress() {
    const s = this._catStat;
    if (s.done === s.want && !s.logged) { s.logged = true; console.info(`Catastro: ${s.want} trozos listos (${s.net} pedidos al Catastro) en ${((performance.now() - s.t0) / 1000).toFixed(0)} s`); }
  }

  _catPump() {
    this._catActive ||= 0;
    const run = async () => {
      while (this._catQ.length) {
        if (this._catOff) { for (const j of this._catQ.splice(0)) j.resolve(null); break; }
        const wait = (this._catPause || 0) - Date.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        // primero lo que el ciclista tiene delante (no el orden de llegada)
        const cur = this._curD || 0;
        let bi = 0, bv = Infinity;
        this._catQ.forEach((s, k) => { const dd = s.d - cur, v = dd >= -300 ? Math.abs(dd) : 1e6 - dd; if (v < bv) { bv = v; bi = k; } });
        const j = this._catQ.splice(bi, 1)[0];
        j.resolve(await this._catFetch(j.box, j.key));
      }
    };
    while (this._catActive < 2) { this._catActive++; run().finally(() => this._catActive--); }
  }

  // Farolas de noche: bombilla encendida y charco de luz en el suelo. Un solo dibujo por trozo para cada cosa
  // (instancias) y sin luces reales, que en el móvil cuestan mucho. El clima pone su brillo (lampsLit).
  _lampGlow(group, lamps, h0) {
    if (!lamps.length || !this.props.lamp) return;
    if (!this._lampHead) { // la cabeza de la farola: los vértices más altos del modelo
      const ps = this.props.lamp.attributes.position;
      let top = -Infinity; for (let k = 0; k < ps.count; k++) top = Math.max(top, ps.getY(k));
      let x = 0, z = 0, n = 0, lo = Infinity;
      for (let k = 0; k < ps.count; k++) if (ps.getY(k) > top - 0.35) { x += ps.getX(k); z += ps.getZ(k); n++; lo = Math.min(lo, ps.getY(k)); }
      this._lampHead = { x: x / n, z: z / n, y: lo - 0.12 };
      this._bulbGeo = new THREE.SphereGeometry(0.22, 8, 6);
      const cv = document.createElement('canvas'); cv.width = cv.height = 64;
      const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,214,150,0.9)'); gr.addColorStop(0.45, 'rgba(255,196,120,0.35)'); gr.addColorStop(1, 'rgba(255,190,110,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      this._poolGeo = new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2);
      this.mat.lampBulb = new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0, depthWrite: false });
      this.mat.lampPool = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, opacity: 0, depthWrite: false,
        blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    }
    const H = this._lampHead, m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    const bulb = new THREE.InstancedMesh(this._bulbGeo, this.mat.lampBulb, lamps.length);
    const pool = new THREE.InstancedMesh(this._poolGeo, this.mat.lampPool, lamps.length);
    lamps.forEach(([x, z], k) => {
      const y = this.surfaceAt(x, z) - h0 + 0.15;
      bulb.setMatrixAt(k, m.compose(p.set(x + H.x, y + H.y, z + H.z), q, one));
      pool.setMatrixAt(k, m.compose(p.set(x + H.x, this.surfaceAt(x + H.x, z + H.z) - h0 + 0.06, z + H.z), q, one));
    });
    bulb.computeBoundingSphere(); pool.computeBoundingSphere();
    bulb.visible = pool.visible = (this.mat.lampBulb.opacity > 0.01);
    bulb.userData.nightOnly = pool.userData.nightOnly = true;
    pool.renderOrder = 2;
    group.add(bulb, pool);
  }

  // un trozo entero; si el servidor tarda (el centro de un pueblo), en cuatro cuartos
  // primero el puente de TENAX (caché compartida en Cloudflare: cada zona se pide al Catastro una sola vez para
  // todos los usuarios, ver worker/catastro.js); si el puente no está o falla, directamente al Catastro
  async _catFetch(box, key) {
    const one = async (kind, bb, ms, zp) => {
      const direct = 'https://ovc.catastro.meh.es/INSPIRE/wfsBU.aspx?service=WFS&version=2.0.0&request=GetFeature&typeNames=' + (kind === 'b' ? 'BU:Building' : 'BU:BuildingPart') +
        '&srsName=EPSG::4326&bbox=' + bb.map((v) => v.toFixed(6)).join(',') + ',urn:ogc:def:crs:EPSG::4326';
      let skipBridge = false;
      for (let a = 1; a <= 3; a++) {
        const bridge = !skipBridge && !this._catBridgeOff && !!TENAX_BRIDGE;
        const u = bridge ? `${TENAX_BRIDGE}/catastro/${kind}/${zp}` : direct;
        const ac = new AbortController(), tm = setTimeout(() => ac.abort(), bridge ? ms + 5000 : ms);
        try {
          const res = await fetch(u, { signal: ac.signal });
          if (bridge ? res.status === 429 : res.status === 403 || res.status === 429 || res.status === 503) {
            // vamos demasiado deprisa: se espera; a la tercera seguida, se deja de preguntar en esta salida
            this._catDenied = (this._catDenied || 0) + 1;
            if (this._catDenied >= 3) { this._catOff = true; console.warn('El Catastro no deja más consultas ahora: se siguen los edificios del mapa'); return null; }
            this._catPause = Date.now() + 30000 * this._catDenied;
            await new Promise((r) => setTimeout(r, 30000 * this._catDenied));
            continue;
          }
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const txt = await res.text();
          if (!/FeatureCollection/.test(txt)) throw new Error('respuesta sin edificios');
          this._catDenied = 0; this._catStat.net++;
          if (bridge) this._catBridgeFail = 0;
          return kind === 'b' ? catBuildings(txt) : catParts(txt, bb);
        } catch (e) {
          if (bridge) { // el puente falló: esta vez al Catastro directamente; a la tercera seguida, ya siempre
            skipBridge = true; a--;
            if ((this._catBridgeFail = (this._catBridgeFail || 0) + 1) >= 3 && !this._catBridgeOff) { this._catBridgeOff = true; console.warn('Puente de edificios no disponible: se pregunta al Catastro directamente', e); }
            continue;
          }
          if (a >= 2 || this._catOff) return null;
        }
        finally { clearTimeout(tm); }
      }
      return null;
    };
    const P = await one('p', box, 30000, key);
    if (P) { const B = await one('b', box, 30000, key); return [P, B || {}]; }
    if (this._catOff) return null;
    const [la0, lo0, la1, lo1] = box, parts = [], attrs = {};
    for (const [qi, [a, b]] of [[0, 0], [0, 1], [1, 0], [1, 1]].entries()) {
      const q = [la0 + (la1 - la0) * a / 2, lo0 + (lo1 - lo0) * b / 2, la0 + (la1 - la0) * (a + 1) / 2, lo0 + (lo1 - lo0) * (b + 1) / 2];
      const p = await one('p', q, 60000, key + '/' + qi);
      if (!p) return null; // un cuarto sin datos: mejor el trozo entero como estaba que medio pueblo
      parts.push(...p);
      Object.assign(attrs, (await one('b', q, 60000, key + '/' + qi)) || {});
    }
    return [parts, attrs];
  }

  // de [partes, edificios] (grados) a lo que usa la escena (metros), con el uso y el año de cada edificio
  _catParts([P, B]) {
    const out = [];
    for (const [bid, fl, rings] of P) {
      const rr = rings.map((v) => {
        const r = new Float32Array(v.length);
        for (let k = 0; k + 1 < v.length; k += 2) { const [x, z] = this.xz(v[k], v[k + 1]); r[k] = x; r[k + 1] = z; }
        return r;
      });
      const p = { rings: rr, h: fl * 3 + 0.4, min: 0, floors: fl, src: 'catastro', bid };
      const a = B?.[bid];
      if (a) { p.year = a[0]; p.use = a[1]; }
      out.push(p);
    }
    return out;
  }

  _useCatastro(data, cat) {
    if (!cat) return;
    let n = 0;
    for (const [c, parts] of cat) {
      if (!parts.length) continue; // el Catastro no tiene nada ahí: se deja lo del mapa
      this._markOnRoute(parts);
      data.per[c].buildings = parts; n += parts.length;
    }
    if (n && !this._catNote) { this._catNote = true; this._note(0, this.rx[0], this.rz[0], 'info', 'Edificios del Catastro (planta exacta y número de plantas)'); }
  }

  // Pasa los rasgos del mapa a metros y los ordena por trozo
  _prepTile(tx, ty, mvt, sig = null) {
    const conv = (ring, ext) => {
      const out = new Float32Array(ring.length);
      for (let k = 0; k < ring.length; k += 2) {
        const fx = tx + ring[k] / ext, fy = ty + ring[k + 1] / ext;
        const [x, z] = this.xz(y2lat(fy), x2lon(fx));
        out[k] = x; out[k + 1] = z;
      }
      return out;
    };
    const chunkOf = (px, py, ext) => {
      const cx = Math.floor((px / ext) * SUB), cy = Math.floor((py / ext) * SUB);
      return cx < 0 || cy < 0 || cx >= SUB || cy >= SUB ? -1 : cy * SUB + cx;
    };
    const per = Array.from({ length: SUB * SUB }, () => ({ roads: [], buildings: [], water: [] }));
    const areas = []; // polígonos de uso del suelo (colores del terreno y árboles)
    const bridges = [], tunnels = [];
    for (const f of mvt.transportation || []) {
      const cls = f.props.class;
      if (f.type !== 2 || !ROADS[cls] && cls !== 'rail') continue;
      const tun = f.props.brunnel === 'tunnel', bri = f.props.brunnel === 'bridge';
      for (const line of f.geom) {
        const pts = conv(line, f.extent);
        if (tun) { tunnels.push(pts); continue; }
        if (bri) bridges.push(pts);
        // Cada tramo se asigna al trozo donde cae su punto medio
        for (let k = 0; k + 3 < line.length; k += 2) {
          const c = chunkOf((line[k] + line[k + 2]) / 2, (line[k + 1] + line[k + 3]) / 2, f.extent);
          if (c < 0) continue;
          const arr = per[c].roads;
          const last = arr[arr.length - 1];
          if (last && last.src === f && last.end === k) { last.pts.push(pts[k + 2], pts[k + 3]); last.end = k + 2; }
          else arr.push({ src: f, cls, sub: f.props.subclass, surface: f.props.surface, bridge: bri, pts: [pts[k], pts[k + 1], pts[k + 2], pts[k + 3]], end: k + 2 });
        }
      }
    }
    for (const f of mvt.waterway || []) {
      if (f.type !== 2 || f.props.brunnel === 'tunnel') continue;
      const w = f.props.class === 'river' ? 8 : f.props.class === 'canal' ? 5 : 2.5;
      for (const line of f.geom) {
        const pts = conv(line, f.extent);
        for (let k = 0; k + 3 < line.length; k += 2) {
          const c = chunkOf((line[k] + line[k + 2]) / 2, (line[k + 1] + line[k + 3]) / 2, f.extent);
          if (c >= 0) per[c].water.push({ w, pts: [pts[k], pts[k + 1], pts[k + 2], pts[k + 3]] });
        }
      }
    }
    for (const f of mvt.building || []) {
      if (f.type !== 3 || f.props.hide_3d) continue;
      for (const poly of f.geom) {
        const c = chunkOf(poly[0][0], poly[0][1], f.extent);
        if (c < 0) continue;
        per[c].buildings.push({
          rings: poly.map((r) => conv(r, f.extent)),
          h: Number(f.props.render_height) || 6, min: Number(f.props.render_min_height) || 0,
        });
      }
    }
    const addAreas = (layer, kind) => {
      for (const f of mvt[layer] || []) {
        if (f.type !== 3) continue;
        let cls = f.props.class;
        if (layer === 'landcover' && ['orchard', 'vineyard', 'scrub'].includes(f.props.subclass)) cls = f.props.subclass;
        if (layer === 'park') cls = 'park';
        if (layer === 'water') cls = 'water';
        if (!GROUND[cls] && cls !== 'forest' && cls !== 'stadium') continue;
        if (cls === 'forest') cls = 'wood';
        for (const poly of f.geom) {
          const rings = poly.map((r) => conv(r, f.extent));
          let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
          const o = rings[0];
          for (let k = 0; k < o.length; k += 2) { x0 = Math.min(x0, o[k]); x1 = Math.max(x1, o[k]); z0 = Math.min(z0, o[k + 1]); z1 = Math.max(z1, o[k + 1]); }
          const crisp = ['track', 'pitch', 'water'].includes(cls) && x1 - x0 <= 400 && z1 - z0 <= 400;
          areas.push({ cls, kind, rings, x0, x1, z0, z1, crisp });
        }
      }
    };
    // Recintos del SIGPAC (España): parcelas reales con su uso. Van debajo de todo lo del mapa: no pintan un color
    // fijo, dicen qué cultivo hay y dónde están las lindes (ver la pintura del campo y los árboles)
    for (const r of sig || []) {
      const rings = r.rings.map((g) => {
        const out = new Float32Array(g.length);
        for (let k = 0; k < g.length; k += 2) { const [x, z] = this.xz(y2lat(g[k + 1]), x2lon(g[k])); out[k] = x; out[k + 1] = z; }
        return out;
      });
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      const o = rings[0];
      for (let k = 0; k < o.length; k += 2) { x0 = Math.min(x0, o[k]); x1 = Math.max(x1, o[k]); z0 = Math.min(z0, o[k + 1]); z1 = Math.max(z1, o[k + 1]); }
      areas.push({ cls: 'parcel', use: r.use, pid: r.pid, tint: hash(r.pid.length * 7.31, [...r.pid].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 100003), ang: r.ang, kind: -1, rings, x0, x1, z0, z1, crisp: false });
    }
    // Orden: lo que va después pinta encima
    addAreas('landuse', 0); addAreas('landcover', 1); addAreas('park', 2); addAreas('water', 3);
    // Prioridad: zonas urbanas genéricas debajo; pistas, parques y agua encima
    const PRI = { parcel: -1, residential: 0, commercial: 0, retail: 0, industrial: 0, farmland: 1, orchard: 1, vineyard: 1, grass: 2, rock: 2, sand: 2, wetland: 2, ice: 2, wood: 3, cemetery: 3, park: 4, pitch: 5, track: 6, water: 7 };
    areas.sort((a, b) => (PRI[a.cls] ?? 1) - (PRI[b.cls] ?? 1));
    // Nombres: calles y caminos, pueblos, y lugares conocidos (estadios, parques…)
    const named = [];
    for (const f of mvt.transportation_name || []) {
      const name = f.props['name:es'] || f.props.name || f.props.ref;
      if (f.type !== 2 || !name) continue;
      for (const line of f.geom) named.push({ name, pts: conv(line, f.extent) });
    }
    for (const f of mvt.place || []) {
      const name = f.props['name:es'] || f.props.name;
      if (f.type !== 1 || !name || !['city', 'town', 'village', 'hamlet', 'suburb', 'quarter', 'neighbourhood', 'isolated_dwelling'].includes(f.props.class)) continue;
      const [x, z] = conv(f.geom[0], f.extent);
      if (!this.places.has(name + f.props.class)) this.places.set(name + f.props.class, { name, cls: f.props.class, x, z });
    }
    const pois = [];
    // Lugares que se dibujan con su forma: gasolineras, estatuas, monumentos y fuentes
    for (const f of mvt.poi || []) {
      if (f.type !== 1) continue;
      const sc = f.props.subclass, cl = f.props.class;
      const kind = cl === 'fuel' || sc === 'fuel' ? 'fuel'
        : ['artwork', 'statue', 'sculpture'].includes(sc) ? 'statue'
        : ['memorial', 'monument'].includes(sc) ? 'monument'
        : sc === 'fountain' ? 'fountain' : null;
      if (!kind) continue;
      const ext = f.extent, [px, py] = f.geom[0];
      const c = chunkOf(px, py, ext);
      if (c < 0) continue;
      const [x, z] = conv(f.geom[0], ext);
      per[c].spots = per[c].spots || [];
      per[c].spots.push({ kind, x, z, name: f.props.name || '' });
    }
    for (const f of mvt.poi || []) {
      const name = f.props['name:es'] || f.props.name;
      if (f.type !== 1 || !name || !['stadium', 'sports_centre', 'park', 'castle', 'monument', 'attraction', 'viewpoint', 'bridge', 'track'].includes(f.props.subclass)) continue;
      const [x, z] = conv(f.geom[0], f.extent);
      pois.push({ name, x, z });
    }
    return { per, areas, bridges, tunnels, named, pois };
  }

  _computeSpans() {
    const { route } = this, n = route.n;
    if (!this.over) return;
    // Túneles cortos (pasos inferiores de menos de 80 m): se abre una trinchera para que el ciclista se vea
    this.openCut = this.openCut || new Uint8Array(n);
    this.openCut.fill(0);
    for (let i = 0; i < n; ) {
      if (this.flag[i] !== 2) { i++; continue; }
      let j = i; while (j + 1 < n && this.flag[j + 1] === 2) j++;
      if ((j - i + 1) * route.step <= 80) this.openCut.fill(1, i, j + 1);
      i = j + 1;
    }
    this.spans = [];
    for (let i = 0; i < n; ) {
      if (this.flag[i] !== 1) { i++; continue; }
      let j = i; while (j + 1 < n && this.flag[j + 1] === 1) j++;
      let deep = 0; for (let k = i; k <= j; k++) deep += this.over[k];
      const len = (j - i + 1) * route.step;
      if (deep >= Math.max(2, (j - i + 1) * 0.4) && len >= 20 && len < 400 && !isNaN(this.relev[i]) && !isNaN(this.relev[j])) {
        const a = Math.max(0, i - 1), b = Math.min(n - 1, j + 1);
        this.spans.push({ i0: a, i1: b, ax: this.rx[a], az: this.rz[a], bx: this.rx[b], bz: this.rz[b], ya: this.relev[a], yb: this.relev[b],
          len: Math.hypot(this.rx[b] - this.rx[a], this.rz[b] - this.rz[a]), clear: Math.min(90, 0.75 * len + 10) });
      }
      i = j + 1;
    }
  }

  // Perfil de altura de la ruta dentro de esta tesela, con puentes y túneles en línea recta
  _profile(tx, ty, data) {
    this._pathC = null; this._junc = null; // la trayectoria cambia con cada zona que se ajusta a sus calles
    const { route } = this;
    const mark = (lines, v) => {
      for (const pts of lines) for (let k = 0; k + 3 < pts.length; k += 2) {
        const ax = pts[k], az = pts[k + 1], bx = pts[k + 2] - ax, bz = pts[k + 3] - az;
        const L = Math.hypot(bx, bz);
        for (let s = 0; s <= L; s += 5) {
          // todos los pasos de la ruta por este puente o túnel (la ruta puede cruzarlo dos veces)
          const px = ax + (bx * s) / L, pz = az + (bz * s) / L, cx = Math.floor(px / 40), cz = Math.floor(pz / 40);
          for (let gi = -1; gi <= 1; gi++) for (let gj = -1; gj <= 1; gj++) {
            const a = this.grid.get((cx + gi) * 100000 + cz + gj);
            if (a) for (const k of a) {
              if ((this.rx[k] - px) ** 2 + (this.rz[k] - pz) ** 2 >= 49) continue;
              // solo si la ruta va a lo largo del puente o túnel; si lo cruza de través, pasa por debajo o por encima
              const k0 = Math.max(0, k - 1), k1 = Math.min(this.route.n - 1, k + 1);
              const rdx = this.rx[k1] - this.rx[k0], rdz = this.rz[k1] - this.rz[k0];
              const cos = Math.abs(rdx * bx + rdz * bz) / ((Math.hypot(rdx, rdz) || 1) * L);
              if (cos > 0.75) this.flag[k] = v;
            }
          }
        }
      }
    };
    mark(data.bridges, 1);
    mark(data.tunnels, 2);
    this._computeSpans();
    // Nombre de la calle o camino por el que pasa cada punto de la ruta
    const sites = data.areas.filter((a) => a.cls === 'stadium' || a.cls === 'park');
    for (let i = 0; i < route.n; i++) {
      const fx = lon2x(route.lon[i]), fy = lat2y(route.lat[i]);
      if (Math.floor(fx) !== tx || Math.floor(fy) !== ty) continue;
      const x = this.rx[i], z = this.rz[i];
      let best = 15 * 15, name = '';
      for (const nl of data.named) {
        const p = nl.pts;
        for (let k = 0; k + 3 < p.length; k += 2) {
          const ax = p[k], az = p[k + 1], bx = p[k + 2] - ax, bz = p[k + 3] - az;
          if (Math.min(ax, ax + bx) - 15 > x || Math.max(ax, ax + bx) + 15 < x || Math.min(az, az + bz) - 15 > z || Math.max(az, az + bz) + 15 < z) continue;
          const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)));
          const d = (x - ax - bx * t) ** 2 + (z - az - bz * t) ** 2;
          if (d < best) { best = d; name = nl.name; }
        }
      }
      if (!name) {
        const site = sites.find((a) => x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1 && inPoly(a.rings, x, z));
        if (site) {
          let bd = 300 * 300;
          for (const p of data.pois) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; name = p.name; } }
        }
      }
      this.street[i] = name;
      // Firme: la calle, camino o carretera del mapa más cercana (a menos de 7 m)
      let bs = 7 * 7, bScore = Infinity, surf = 0, sx = 0, sz = 0, mroad = null;
      // Regla de las calles que se cruzan (cualquier ruta): una calle o camino que corta la ruta de través no es
      // por donde va el ciclista. Si el GPS se aparta más de 2 m, solo vale un tramo que lleve su misma dirección
      // (menos de 50°); si no, dos puntos seguidos caían en el cruce, el ciclista se quedaba parado 10 m en el mismo
      // sitio mientras el perfil seguía subiendo y aparecía un escalón (1,4 m en el Camino de los Molinos de Ronda).
      // En una curva cerrada (más de 60° entre la llegada y la salida) la cuerda no da la dirección: vale la de
      // cualquiera de los dos lados.
      const i0 = Math.max(0, i - 1), i1 = Math.min(route.n - 1, i + 1);
      const dirs = [[this.rx[i1] - this.rx[i0], this.rz[i1] - this.rz[i0]]];
      {
        const ux = x - this.rx[i0], uz = z - this.rz[i0], vx = this.rx[i1] - x, vz = this.rz[i1] - z;
        const lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz);
        if (lu > 1 && lv > 1 && ux * vx + uz * vz < 0.5 * lu * lv) dirs.push([ux, uz], [vx, vz]);
      }
      const across = (bx, bz) => {
        const lb = Math.hypot(bx, bz);
        return !dirs.some(([dx, dz]) => { const l = Math.hypot(dx, dz); return l < 3 || Math.abs(dx * bx + dz * bz) >= 0.64 * l * lb; });
      };
      for (const per of data.per) for (const rd of per.roads) {
        if (rd.cls === 'rail') continue;
        const p = rd.pts;
        for (let k = 0; k + 3 < p.length; k += 2) {
          const ax = p[k], az = p[k + 1], bx = p[k + 2] - ax, bz = p[k + 3] - az;
          if (Math.min(ax, ax + bx) - 7 > x || Math.max(ax, ax + bx) + 7 < x || Math.min(az, az + bz) - 7 > z || Math.max(az, az + bz) + 7 < z) continue;
          const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)));
          const d = (x - ax - bx * t) ** 2 + (z - az - bz * t) ** 2;
          if (d < 49 && d > 4 && across(bx, bz)) continue;
          // Regla de la calzada (cualquier ruta): no gana la línea del mapa más cercana sin más. El GPS suele ir 2-5 m
          // a un lado y, en los pueblos con las aceras dibujadas aparte o en carreteras con un camino de tierra al lado,
          // la línea más cercana era la acera o el camino: el ciclista iba por la acera y bajo sus ruedas salía una
          // franja blanca o de tierra sobre el asfalto. Se mide la distancia al BORDE de cada vía (estar dentro de una
          // calzada ancha cuenta como 0) y aceras, plazas y escaleras cuentan 3 m más lejos, y caminos, sendas y
          // carriles bici 2 m más. Un camino de verdad (el GPS encima y la carretera a 5 m o más) sigue ganando.
          const rhw = rd.sub === 'cycleway' ? 1.1 : rd.sub === 'footway' ? 1 : rd.sub === 'pedestrian' ? 4.5 : (ROADS[rd.cls]?.[0] ?? 4) / 2;
          const pen = ['footway', 'pedestrian', 'steps'].includes(rd.sub) ? 3 : rd.cls === 'track' || rd.cls === 'path' || rd.sub === 'cycleway' ? 2 : 0;
          const score = Math.max(0, Math.sqrt(d) - rhw * 0.8) + pen;
          if (d < 49 && score < bScore) {
            bScore = score;
            bs = d; surf = (rd.cls === 'track' || rd.cls === 'path') && rd.surface !== 'paved' && !['cycleway', 'footway', 'pedestrian', 'steps'].includes(rd.sub) ? 2 : 1;
            // caminos y calles estrechas: al centro; calzadas anchas: se respeta el lado del GPS, pero dentro del asfalto
            const px = ax + bx * t, pz = az + bz * t, dd = Math.sqrt(d) || 1;
            const hw = rd.sub === 'cycleway' ? 1.1 : rd.sub === 'footway' ? 1 : rd.sub === 'pedestrian' ? 4.5 : (ROADS[rd.cls]?.[0] ?? 4) / 2;
            const keep = hw >= 3 ? Math.min(dd, hw * 0.55) : 0;
            sx = px + ((x - px) / dd) * keep - x; sz = pz + ((z - pz) / dd) * keep - z;
            mroad = rd;
          }
        }
      }
      this.surf[i] = surf;
      this.snapX[i] = sx; this.snapZ[i] = sz;
      (this._mroad ||= new Map()).set(i, mroad);
    }
    // Regla de GPS desviado (gargantas, calles estrechas entre casas o bajo la roca, arboledas): el GPS se
    // aparta 8-25 m de la calle y quedaba sobre casas, el río o el monte. Si los puntos de antes o de después
    // van por una calle y este no tiene ninguna a menos de 7 m, se lleva a esa misma calle (hasta 25 m).
    {
      const mr = this._mroad;
      const proj = (rd, x, z) => {
        let best = Infinity, bx = 0, bz = 0;
        const p = rd.pts;
        for (let k = 0; k + 3 < p.length; k += 2) {
          const ax = p[k], az = p[k + 1], ex = p[k + 2] - ax, ez = p[k + 3] - az;
          const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
          const qx = ax + ex * t, qz = az + ez * t, d = (x - qx) ** 2 + (z - qz) ** 2;
          if (d < best) { best = d; bx = qx; bz = qz; }
        }
        return [Math.sqrt(best), bx, bz];
      };
      // Una pista de atletismo del mapa también es firme por el que se rueda (salidas y llegadas en estadios):
      // el GPS que va por ella no se lleva a la calle de al lado
      const tracks = (data.areas || []).filter((a) => a.cls === 'track');
      const onTrack = (x, z) => tracks.some((a) => x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1 && inPoly(a.rings, x, z));
      const moved = new Set();
      for (let i = 0; i < route.n; i++) {
        if (this.surf[i] || !mr.has(i)) continue;
        if (onTrack(this.rx[i], this.rz[i])) { this.surf[i] = 1; (this._onTrack ||= new Set()).add(i); continue; }
        let cand = [];
        for (let d = 1; d <= 8; d++) for (const k of [i - d, i + d]) { const r = mr.get(k); if (r && !cand.includes(r)) cand.push(r); }
        let best = null;
        for (const rd of cand) { const [d, qx, qz] = proj(rd, this.rx[i], this.rz[i]); if (d <= 25 && (!best || d < best[0])) best = [d, qx, qz, rd]; }
        if (!best) continue;
        const rd = best[3];
        this.surf[i] = (rd.cls === 'track' || rd.cls === 'path') && rd.surface !== 'paved' && !['cycleway', 'footway', 'pedestrian', 'steps'].includes(rd.sub) ? 2 : 1;
        this.snapX[i] = best[1] - this.rx[i]; this.snapZ[i] = best[2] - this.rz[i];
        mr.set(i, rd);
        moved.add(i);
        if (best[0] > 10) this._snapBig = true;
        if (best[0] > 10) this._note(i, 0, 0, 'fix', 'GPS desviado de la calle (garganta o calle estrecha): el ciclista va por la calle');
      }
      // Regla de no quedarse parado (cualquier ruta): si al llevar puntos a una calle dos seguidos acaban casi en el
      // mismo sitio (menos de un 30 % de lo que los separa el GPS), la calle se acaba o se aparta de la ruta y
      // los puntos se amontonan en su extremo: el ciclista se quedaba quieto 10 m mientras el perfil seguía y
      // aparecía un escalón. El punto llevado más lejos vuelve a su sitio del GPS.
      const P = (k) => [this.rx[k] + this.snapX[k], this.rz[k] + this.snapZ[k]];
      for (let pass = 0, changed = true; changed && pass < 4; pass++) {
        changed = false;
        for (const i of [...moved].sort((a, b) => a - b)) {
          for (const k of [i - 1, i + 1]) {
            if (k < 0 || k >= route.n || !moved.has(i)) continue;
            const raw = Math.hypot(this.rx[k] - this.rx[i], this.rz[k] - this.rz[i]);
            if (raw < 5) continue;
            const [ax, az] = P(i), [bx, bz] = P(k);
            if (Math.hypot(bx - ax, bz - az) >= 0.3 * raw) continue;
            const j = moved.has(k) && Math.hypot(this.snapX[k], this.snapZ[k]) > Math.hypot(this.snapX[i], this.snapZ[i]) ? k : i;
            this.surf[j] = 0; this.snapX[j] = this.snapZ[j] = 0; mr.set(j, null); moved.delete(j); changed = true;
          }
        }
      }
    }
    // Regla de rotondas: el GPS suele cortar por el centro de la isleta. Si un tramo corto sin calle (≤ 90 m)
    // cruza el interior de un anillo de calzada, el ciclista rodea la rotonda por la calzada, en sentido
    // antihorario (se circula por la derecha), en vez de atravesar la isleta.
    {
      const ring = [];
      for (const per of data.per) for (const rd of per.roads) {
        if (rd.cls === 'rail' || rd.cls === 'path' || rd.cls === 'track' || rd.sub) continue;
        const d = densify(rd.pts, 3);
        for (let k = 0; k < d.length; k += 2) ring.push(d[k], d[k + 1]);
      }
      const inTile = (i) => Math.floor(lon2x(route.lon[i])) === tx && Math.floor(lat2y(route.lat[i])) === ty;
      const sf = this.surf;
      for (let i = 1; i < route.n - 1; i++) {
        if (sf[i] !== 0 || sf[i - 1] === 0 || !inTile(i)) continue;
        let j = i; while (j + 1 < route.n && sf[j + 1] === 0 && j - i < 9) j++;
        if (j + 1 >= route.n || sf[j + 1] === 0) { i = j; continue; }
        // centro y radio del anillo de calzada alrededor del tramo
        let cx = 0, cz = 0;
        for (let k = i; k <= j; k++) { cx += this.rx[k]; cz += this.rz[k]; }
        cx /= j - i + 1; cz /= j - i + 1;
        let R = 0, ok = false;
        for (let it = 0; it < 4; it++) {
          const ds = [];
          for (let k = 0; k < ring.length; k += 2) { const d = Math.hypot(ring[k] - cx, ring[k + 1] - cz); if (d > 4 && d < 45) ds.push([d, k]); }
          if (ds.length < 8) break;
          const sorted = ds.map((v) => v[0]).sort((a, b) => a - b);
          R = sorted[Math.floor(sorted.length * 0.3)];
          const on = ds.filter(([d]) => Math.abs(d - R) < 3.5);
          if (on.length < 8) break;
          let mx = 0, mz = 0; for (const [, k] of on) { mx += ring[k]; mz += ring[k + 1]; }
          mx /= on.length; mz /= on.length;
          const bins = new Set(on.map(([, k]) => Math.floor(((Math.atan2(ring[k + 1] - cz, ring[k] - cx) + Math.PI) / (2 * Math.PI)) * 12) % 12));
          const err = Math.sqrt(on.reduce((s2, [d]) => s2 + (d - R) ** 2, 0) / on.length);
          // una isleta de verdad: anillo completo y regular, y ninguna calzada dentro
          const inner = ds.filter(([d]) => d < R * 0.65).length + ring.filter((v, k) => k % 2 === 0 && Math.hypot(v - cx, ring[k + 1] - cz) <= 4).length;
          ok = bins.size >= 11 && R >= 7 && R <= 35 && err < 1.6 && inner === 0;
          if (Math.hypot(mx - cx, mz - cz) < 0.5) break;
          cx = mx; cz = mz;
        }
        const mid = (i + j) >> 1;
        if (ok) {
          if (Math.hypot(this.rx[mid] - cx, this.rz[mid] - cz) > R - 3) ok = false; // el GPS no pasa por la isleta
        }
        if (ok) {
          const ang = (k) => Math.atan2(this.rz[k] + this.snapZ[k] - cz, this.rx[k] + this.snapX[k] - cx);
          const a0 = ang(i - 1), a1 = ang(j + 1);
          // antihorario visto desde arriba: en (x, z) con z hacia el sur, el ángulo decrece
          let delta = a0 - a1; while (delta <= 0.15) delta += 2 * Math.PI; while (delta > 2 * Math.PI) delta -= 2 * Math.PI;
          const steps = j - i + 2;
          for (let k = i; k <= j; k++) {
            const a = a0 - (delta * (k - i + 1)) / steps;
            this.snapX[k] = cx + R * Math.cos(a) - this.rx[k];
            this.snapZ[k] = cz + R * Math.sin(a) - this.rz[k];
            sf[k] = sf[i - 1]; this.rbt[k] = 2;
          }
          this.rbt[i - 1] = this.rbt[j + 1] = 1;
          if (!(this.rbtArcs ||= []).some((r) => r.i0 === i - 1)) this.rbtArcs.push({ i0: i - 1, i1: j + 1, cx, cz, R, a0, delta });
          this._note(mid, 0, 0, 'fix', `Rotonda: el GPS cortaba por la isleta; el ciclista la rodea por la calzada`);
        }
        i = j;
      }
    }
    // Tramos sueltos de firme (menos de 50 m) entre dos tramos iguales: son cruces, no un cambio de firme
    // (si no, aparecía un trozo de tierra encima del asfalto o al revés)
    {
      const sf = this.surf, minRun = Math.max(2, Math.round(50 / route.step));
      for (let pass = 0; pass < 2; pass++) {
        let a0 = 0;
        for (let i = 1; i <= route.n; i++) {
          if (i < route.n && sf[i] === sf[a0]) continue;
          if (i - a0 < minRun && a0 > 0 && i < route.n && sf[a0 - 1] === sf[i]) sf.fill(sf[i], a0, i);
          a0 = i;
        }
      }
    }
    // Regla: ningún edificio puede tapar la ruta. Si el mapa pone uno encima del recorrido (calle cubierta,
    // soportal, error del mapa o del GPS), no se levanta y se anota.
    for (const per of data.per) this._markOnRoute(per.buildings);
    // ya se sabe por qué calle va cada punto de esta zona: las pasadas repetidas se miden sobre la trayectoria real
    this._repeatPasses();
    // Puentes y túneles: el perfil viene del GPX; aquí solo se marcan para no aplanar el terreno debajo
  }

  _markOnRoute(list) {
    const route = this.route;
    for (const b of list) {
      const o = b.rings[0];
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let k = 0; k < o.length; k += 2) { x0 = Math.min(x0, o[k]); x1 = Math.max(x1, o[k]); z0 = Math.min(z0, o[k + 1]); z1 = Math.max(z1, o[k + 1]); }
      const q = this.nearestRoute((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2 + 2 + (this._snapBig ? 25 : 0));
      if (!q) continue;
      // por donde pasa el ciclista (ya en su calle y siguiendo sus curvas, cada 2,5 m), no el GPS crudo: si no, el
      // GPS desviado borraba casas; y con 40 cm de margen (medio ciclista), para que no roce las fachadas
      for (let f4 = Math.max(0, q.i - 40) * 4; f4 < Math.min(route.n - 1, q.i + 40) * 4; f4++) {
        const [x, z] = this._pathXZ(f4);
        if (x < x0 - 1 || x > x1 + 1 || z < z0 - 1 || z > z1 + 1) continue;
        if (inPoly(b.rings, x, z) || projPoly(o.length > 2 ? [...o, o[0], o[1]] : o, x, z)[0] < 0.4) { b.onRoute = true; this._note(Math.floor(f4 / 4), 0, 0, 'fix', 'Edificio del mapa encima del recorrido: no se levanta'); break; }
      }
    }
  }

  // ---------- Trozos ----------
  // Trozos (gcx, gcy) a menos de RADIUS de la ruta entre las distancias d0 y d1
  _needed(d0, d1, set = new Set()) {
    const { route } = this;
    d0 = Math.max(0, d0); d1 = Math.min(route.total, d1);
    const cs = (2 * Math.PI * 6378137 * Math.cos((this.lat0 * Math.PI) / 180)) / 2 ** Z / SUB; // lado de un trozo (m)
    const r = Math.ceil(RADIUS / cs);
    for (let d = d0; d <= d1; d += 30) {
      const i = Math.min(route.n - 1, Math.round(d / route.step));
      const fx = lon2x(route.lon[i]) * SUB, fy = lat2y(route.lat[i]) * SUB;
      const cx = Math.floor(fx), cy = Math.floor(fy);
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
        // distancia del punto al rectángulo del trozo
        const dx = Math.max(cx + a - fx, 0, fx - (cx + a + 1)) * cs, dy = Math.max(cy + b - fy, 0, fy - (cy + b + 1)) * cs;
        if (dx * dx + dy * dy <= RADIUS * RADIUS) set.add((cx + a) + ',' + (cy + b));
      }
    }
    return set;
  }

  _ensure(set) {
    for (const k of set) {
      if (this.chunks.has(k)) continue;
      const [gcx, gcy] = k.split(',').map(Number);
      const ch = { key: k, gcx, gcy, built: false, group: null };
      this.chunks.set(k, ch);
      this._tile(Math.floor(gcx / SUB), Math.floor(gcy / SUB));
      if (this.ortho) this._orthoFor(ch);
      this.queue.push(k);
    }
  }

  // Ortofoto de la franja de 150 m a cada lado de la ruta que cae en este trozo (no de todo el trozo: así se
  // descargan unos 17 MB por cada 100 km). El trozo espera a la foto como mucho 8 s; si no llega, se hace sin ella.
  _orthoFor(ch) {
    const R = this.route, x0 = ch.gcx / SUB, x1 = (ch.gcx + 1) / SUB, y0 = ch.gcy / SUB, y1 = (ch.gcy + 1) / SUB;
    const ps = [], dlat = 150 / 110574, dlon = 150 / (111320 * Math.cos((this.lat0 * Math.PI) / 180));
    for (let i = 0; i < R.n; i += 2) {
      const fx = lon2x(R.lon[i]), fy = lat2y(R.lat[i]);
      if (fx < x0 - 0.08 || fx > x1 + 0.08 || fy < y0 - 0.08 || fy > y1 + 0.08) continue;
      ps.push(this.ortho.ensure(R.lat[i] - dlat, R.lon[i] - dlon, R.lat[i] + dlat, R.lon[i] + dlon, ch.key));
    }
    if (!ps.length) return;
    ch.orthoT0 = performance.now();
    ch.orthoP = Promise.all(ps).then(() => { ch.orthoOK = true; });
  }

  // Edificios fieles a la realidad: antes de construir un trozo con edificios se piden la ortofoto que los cubre
  // (color real de cada tejado) y las alturas LiDAR del trozo (altura medida y forma del tejado). Espera 10 s como mucho.
  _detailFor(c, data) {
    c.detT0 = performance.now();
    const sub = data.per[(c.gcy % SUB) * SUB + (c.gcx % SUB)];
    if (!sub?.buildings.length || (!this.ortho && !this.lidar && !this.facades)) return;
    const la0 = y2lat((c.gcy + 1) / SUB), la1 = y2lat(c.gcy / SUB), lo0 = x2lon(c.gcx / SUB), lo1 = x2lon((c.gcx + 1) / SUB);
    const ps = [];
    if (this.lidar) ps.push(this.lidar.get(c.key, la0 - 0.0002, lo0 - 0.0002, la1 + 0.0002, lo1 + 0.0002));
    if (this.ortho) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const b of sub.buildings) { const r = b.rings[0]; for (let k = 0; k < r.length; k += 2) { x0 = Math.min(x0, r[k]); x1 = Math.max(x1, r[k]); z0 = Math.min(z0, r[k + 1]); z1 = Math.max(z1, r[k + 1]); } }
      const [a0, b0] = this.ll(x0, z1), [a1, b1] = this.ll(x1, z0);
      ps.push(this.ortho.ensure(a0, b0, a1, b1, c.key));
    }
    if (this.facades) ps.push(this._facadesFor(c, sub, la0, lo0, la1, lo1));
    c.detP = Promise.all(ps).then(() => { c.detOK = true; });
  }

  // Color de fachada de los edificios a menos de 40 m de la ruta: de la foto de Mapillary que mejor ve cada pared
  // que da a la calle (la más cercana y de frente). Se guarda en el edificio (b.facade) para cuando se reconstruya.
  async _facadesFor(c, sub, la0, lo0, la1, lo1) {
    const list = await this.facades.images(c.key, la0, lo0, la1, lo1);
    if (!list.length) return;
    const xzOf = (la, lo) => this.xz(la, lo), jobs = [];
    for (const b of sub.buildings) {
      if (b.facade !== undefined || b.min > 0) continue;
      const o = b.rings[0];
      if (!this.nearestRoute(o[0], o[1], 60)) continue;
      // sentido del anillo: el área con signo dice hacia qué lado queda el exterior
      let A2 = 0;
      for (let k = 0; k < o.length; k += 2) { const k2 = (k + 2) % o.length; A2 += o[k] * o[k2 + 1] - o[k2] * o[k + 1]; }
      const sgn = A2 > 0 ? 1 : -1;
      b.facade = null;
      jobs.push((async () => {
        const cols = [];
        for (let k = 0; k < o.length; k += 2) {
          const k2 = (k + 2) % o.length, A = [o[k], o[k + 1]], B = [o[k2], o[k2 + 1]];
          const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
          if (L < 4) continue;
          const n = [sgn * (B[1] - A[1]) / L, -sgn * (B[0] - A[0]) / L]; // normal hacia fuera
          const col = await this.facades.color(list, A, B, n, xzOf);
          if (col) cols.push(col);
          if (cols.length >= 2) break;
        }
        if (cols.length) {
          const m = (i) => cols.map((q) => q[i]).sort((p, q) => p - q)[cols.length >> 1];
          b.facade = [m(0), m(1), m(2)];
        }
      })());
    }
    await Promise.all(jobs);
    if (this.facades.used && !this._mlyNote) { this._mlyNote = true; this._credit?.(); }
  }

  // Cómo es de verdad cada edificio (reglas para cualquier ruta):
  //  · altura: la medida por el LiDAR si es creíble para su número de plantas; si no, 3 m por planta del Catastro
  //  · tejado inclinado si el LiDAR ve subir la cumbrera (≥1 m sobre los aleros) o, sin LiDAR, si la foto es de teja
  //  · color del tejado: el de la ortofoto (mediana del interior, sin sombras), aclarado para el estilo cartoon
  //  · fachada: por el uso y el año del Catastro (naves sin ventanas, casco antiguo encalado, bloques modernos)
  _bldLook(b, c) {
    const out = {};
    const o = b.rings[0];
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < o.length; k += 2) { x0 = Math.min(x0, o[k]); x1 = Math.max(x1, o[k]); z0 = Math.min(z0, o[k + 1]); z1 = Math.max(z1, o[k + 1]); }
    const g = this.lidar?.grid(c.key);
    if (g && !b.min) {
      const v = [];
      for (let x = x0 + 1.25; x < x1; x += 2.5) for (let z = z0 + 1.25; z < z1; z += 2.5) {
        if (!inPoly(b.rings, x, z)) continue;
        const [la, lo] = this.ll(x, z), h = lidarAt(g, la, lo);
        if (h > 0) v.push(h);
      }
      if (v.length >= 2) {
        v.sort((p, q) => p - q);
        const lowH = v[Math.floor(v.length * 0.25)], topH = v[Math.min(v.length - 1, Math.floor(v.length * 0.9))];
        const fl = b.floors;
        const ok = (h) => !fl || (h >= fl * 2.2 && h <= fl * 4.5 + 1.5);
        if (topH - lowH >= 1 && ok(lowH + 0.5)) { out.h = lowH + 0.5; out.ridge = topH - lowH; out.pitched = true; }
        else if (ok(v[Math.floor(v.length / 2)] + 0.4)) { out.h = v[Math.floor(v.length / 2)] + 0.4; out.pitched = false; }
        out.lidar = true;
      }
    }
    if (this.ortho) {
      const rs = [], gs = [], bs = [];
      const st = Math.max(0.8, Math.min(2, Math.sqrt((x1 - x0) * (z1 - z0)) / 12));
      for (let x = x0 + st / 2; x < x1; x += st) for (let z = z0 + st / 2; z < z1; z += st) {
        // solo el interior (a 1 m del borde): en el borde se mezclan calle, alero y sombra
        if (!inPoly(b.rings, x, z) || !inPoly(b.rings, x + 1, z) || !inPoly(b.rings, x - 1, z) || !inPoly(b.rings, x, z + 1) || !inPoly(b.rings, x, z - 1)) continue;
        const [la, lo] = this.ll(x, z), p = this.ortho.rgb(la, lo);
        if (!p || 0.3 * p[0] + 0.59 * p[1] + 0.11 * p[2] < 45) continue; // sombra
        rs.push(p[0]); gs.push(p[1]); bs.push(p[2]);
      }
      if (rs.length >= 3) {
        const med = (a) => { a.sort((p, q) => p - q); return a[a.length >> 1]; };
        const r = med(rs), gg = med(gs), bb = med(bs);
        const col = new THREE.Color().setRGB(r / 255, gg / 255, bb / 255, THREE.SRGBColorSpace), hsl = {};
        col.getHSL(hsl);
        // teja: tono rojo, anaranjado o pardo con algo de color (la teja vieja sale parda en la foto); gris o blanco = azotea o chapa
        out.tile = (hsl.h < 45 / 360 || hsl.h > 340 / 360) && hsl.s >= 0.12 && r > bb * 1.1;
        col.setHSL(hsl.h, Math.min(1, hsl.s * 1.15), Math.min(0.9, hsl.l * 1.12 + 0.06)); // la foto sale apagada
        out.roof = col;
      }
    }
    if (out.pitched === undefined && out.tile !== undefined) out.pitched = out.tile;
    // fachada según el uso y el año del Catastro
    const use = b.use || '', yr = b.year || 0, r = hash(Math.round(o[0]), Math.round(o[1]));
    if (b.facade) {
      // color medido en la foto de la calle, algo aclarado (la foto sale con sombra y más apagada que el cartoon)
      const col = new THREE.Color().setRGB(b.facade[0] / 255, b.facade[1] / 255, b.facade[2] / 255, THREE.SRGBColorSpace), hsl = {};
      col.getHSL(hsl);
      col.setHSL(hsl.h, Math.min(1, hsl.s * 1.1), Math.min(0.95, hsl.l * 1.15 + 0.08));
      out.wall = col; out.plain = /^2_|^3_/.test(use);
    } else if (/^2_|^3_/.test(use)) { out.wall = C(['#d8d3c6', '#cfc8b6', '#dcd6c8', '#c9c3b5'][Math.floor(r * 4)]); out.plain = true; }
    else if (/^1_/.test(use) && yr >= 1960 && (b.floors || 0) >= 4) out.wall = C(['#efe4cf', '#e8d6b6', '#f1e9da', '#e2cda9'][Math.floor(r * 4)]);
    else if (yr && yr < 1960) out.wall = C(['#f9f6ef', '#f6f2e8', '#fbf8f1'][Math.floor(r * 3)]); // encalado
    return out;
  }

  // Construye trozos pendientes cuyos datos ya han llegado, sin pasar de unos milisegundos por fotograma
  _buildSome(budgetMs) {
    const t0 = performance.now();
    // Primero los más cercanos al ciclista
    if (this.queue.length > 1 && this._focus) {
      const [fx, fy] = this._focus;
      this.queue.sort((a, b) => {
        const [ax, ay] = a.split(',').map(Number), [bx, by] = b.split(',').map(Number);
        return (ax + 0.5 - fx) ** 2 + (ay + 0.5 - fy) ** 2 - ((bx + 0.5 - fx) ** 2 + (by + 0.5 - fy) ** 2);
      });
    }
    for (let q = 0; q < this.queue.length && performance.now() - t0 < budgetMs;) {
      const k = this.queue[q];
      const c = this.chunks.get(k);
      if (!c) { this.queue.splice(q, 1); continue; }
      const t = this.tiles.get(Math.floor(c.gcx / SUB) + '/' + Math.floor(c.gcy / SUB));
      if (!t?.ready) { q++; continue; }
      if (c.orthoP && !c.orthoOK && performance.now() - c.orthoT0 < 8000) { q++; continue; }
      if (!c.detT0) this._detailFor(c, t.data);
      if (c.detP && !c.detOK && performance.now() - c.detT0 < 10000) { q++; continue; }
      try { this._buildChunk(c, t.data); } catch (e) {
        console.warn('Error al construir el trozo', k, e); this.failed++;
        const [x, z] = this.xz(y2lat((c.gcy + 0.5) / SUB), x2lon((c.gcx + 0.5) / SUB));
        this._note(-1, x, z, 'doubt', 'Una zona no se pudo construir: ' + (e.message || e));
      }
      c.built = true;
      this.queue.splice(q, 1);
    }
  }

  // Baja los vértices del terreno que asoman por encima de los pasillos (cuadriláteros La, Ra, Lb, Rb)
  // Baja por debajo de la calzada de la ruta todo lo que quede encima de ella (solo dentro de su anchura)
  _flattenUnder(g, rc) {
    if (!rc || !rc.length) return;
    const P = g.attributes.position.array;
    let moved = 0;
    for (let k = 0; k < rc.length; k += 4) {
      const La = rc[k], Ra = rc[k + 1], Lb = rc[k + 2], Rb = rc[k + 3];
      const ax = (La[0] + Ra[0]) / 2, az = (La[2] + Ra[2]) / 2, bx = (Lb[0] + Rb[0]) / 2, bz = (Lb[2] + Rb[2]) / 2;
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, Ld = Math.sqrt(L2);
      const hw = Math.hypot(La[0] - Ra[0], La[2] - Ra[2]) / 2 || 0.5, mg = hw + 0.25;
      const x0 = Math.min(La[0], Ra[0], Lb[0], Rb[0]) - 1, x1 = Math.max(La[0], Ra[0], Lb[0], Rb[0]) + 1;
      const z0 = Math.min(La[2], Ra[2], Lb[2], Rb[2]) - 1, z1 = Math.max(La[2], Ra[2], Lb[2], Rb[2]) + 1;
      if (!g.boundingBox) g.computeBoundingBox();
      const bb = g.boundingBox; if (x1 < bb.min.x || x0 > bb.max.x || z1 < bb.min.z || z0 > bb.max.z) continue;
      for (let v = 0; v < P.length; v += 3) {
        const x = P[v], z = P[v + 2];
        if (x < x0 || x > x1 || z < z0 || z > z1) continue;
        const t = ((x - ax) * dx + (z - az) * dz) / L2;
        if (t < -0.02 || t > 1.02) continue;
        const sd = ((x - ax) * -dz + (z - az) * dx) / Ld;
        if (Math.abs(sd) > mg) continue;
        const u = Math.max(0, Math.min(1, (sd / hw + 1) / 2)), tt = Math.max(0, Math.min(1, t));
        const ya = Ra[1] + (La[1] - Ra[1]) * u, yb = Rb[1] + (Lb[1] - Rb[1]) * u, top = ya + (yb - ya) * tt;
        if (P[v + 1] > top + 0.01 && P[v + 1] - top < 2.5) { P[v + 1] = top - 0.06; moved++; }
      }
    }
    if (moved) { g.attributes.position.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere(); }
  }

  _lowerTerrain(tg, corr) {
    if (!corr || !corr.length) return;
    const P = tg.attributes.position.array, cell = 12;
    let buck = tg.userData.buck;
    if (!buck) {
      buck = new Map();
      for (let v = 0; v < P.length / 3; v++) {
        const key = Math.floor(P[v * 3] / cell) + ',' + Math.floor(P[v * 3 + 2] / cell);
        (buck.get(key) || buck.set(key, []).get(key)).push(v);
      }
      tg.userData.buck = buck;
    }
    let moved = 0;
    // cada tramo es un cuadrilátero (La, Ra, Lb, Rb): se baja el terreno bajo su superficie, interpolando
    // a lo largo y a lo ancho (con 1 m de margen a cada lado, a la altura del borde)
    for (let k = 0; k < corr.length; k += 4) {
      const La = corr[k], Ra = corr[k + 1], Lb = corr[k + 2], Rb = corr[k + 3];
      const ax = (La[0] + Ra[0]) / 2, az = (La[2] + Ra[2]) / 2, bx = (Lb[0] + Rb[0]) / 2, bz = (Lb[2] + Rb[2]) / 2;
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, Ld = Math.sqrt(L2);
      const hw = Math.hypot(La[0] - Ra[0], La[2] - Ra[2]) / 2 || 0.5, mg = hw + 8;
      for (let cx = Math.floor((Math.min(ax, bx) - mg) / cell); cx <= Math.floor((Math.max(ax, bx) + mg) / cell); cx++)
        for (let cz = Math.floor((Math.min(az, bz) - mg) / cell); cz <= Math.floor((Math.max(az, bz) + mg) / cell); cz++) {
          const list = buck.get(cx + ',' + cz); if (!list) continue;
          for (const v of list) {
            const x = P[v * 3], z = P[v * 3 + 2];
            const t = ((x - ax) * dx + (z - az) * dz) / L2;
            if (t < -0.02 || t > 1.02) continue;
            const sd = ((x - ax) * -dz + (z - az) * dx) / Ld; // + hacia L
            if (Math.abs(sd) > mg) continue;
            const u = Math.max(0, Math.min(1, (sd / hw + 1) / 2)), tt = Math.max(0, Math.min(1, t));
            const ya = Ra[1] + (La[1] - Ra[1]) * u, yb = Rb[1] + (Lb[1] - Rb[1]) * u;
            // fuera de la calzada, talud: el terreno puede subir, pero no tanto que sus triángulos tapen el borde
            const out = Math.max(0, Math.abs(sd) - hw - 0.5);
            const top = ya + (yb - ya) * tt - 0.15 + out * 0.6;
            if (P[v * 3 + 1] > top && P[v * 3 + 1] - top < 3 + out * 0.5) { P[v * 3 + 1] = top; moved++; }
          }
        }
    }
    if (moved) { tg.attributes.position.needsUpdate = true; tg.computeVertexNormals(); tg.computeBoundingBox(); tg.computeBoundingSphere(); }
  }

  _disposeChunk(c) {
    this.ortho?.release(c.key);
    if (this.groundY) this.groundY.fill(NaN);
    this.crowds?.get(c.key)?.dispose?.(); // público de las gradas (crowd.js): suelta solo lo suyo
    this.crowds?.delete(c.key);
    if (!c.group) return;
    this.scene.remove(c.group);
    const shared = new Set([this.treeGeo.trunk, this.treeGeo.crown, this._rockGeo, this._bulbGeo, this._poolGeo, ...(this.emblemGeo?.values() || []), ...Object.values(this.props || {})]);
    c.group.traverse((o) => { if (o.userData.crowd) return; if (o.geometry && !shared.has(o.geometry)) o.geometry.dispose(); o.dispose?.(); });
    c.group = null;
  }

  _buildChunk(c, data) {
    const tx = Math.floor(c.gcx / SUB), ty = Math.floor(c.gcy / SUB);
    const sub = data.per[(c.gcy - ty * SUB) * SUB + (c.gcx - tx * SUB)];
    c.sub = sub; // edificios de este trozo (para colocar los avituallamientos sin chocar con ellos)
    const group = new THREE.Group();
    const h0 = this.h0;

    // --- Terreno ---
    const gi0 = c.gcx * N, gj0 = c.gcy * N;
    const nv = (N + 1) * (N + 1);
    const pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3);
    const [cX0, cZ0] = this.xz(y2lat(gj0 / G), x2lon(gi0 / G));
    const [cX1, cZ1] = this.xz(y2lat((gj0 + N) / G), x2lon((gi0 + N) / G));
    const areas = data.areas.filter((a) => a.x1 >= cX0 && a.x0 <= cX1 && a.z1 >= cZ0 && a.z0 <= cZ1);
    c.fields = areas.filter((a) => a.cls === 'track' || a.cls === 'pitch' || a.cls === 'stadium'); // el público no se pone en pistas ni campos
    const tmp = new THREE.Color();
    const cm0 = Math.abs(cX1 - cX0) / N || 8; // metros entre vértices
    const rural = new Uint8Array(nv); // 1 = campo sin cartografiar (parcelas)
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const gi = gi0 + i, gj = gj0 + j, v = j * (N + 1) + i;
      const [x, z] = this.xz(y2lat(gj / G), x2lon(gi / G));
      pos[v * 3] = x; pos[v * 3 + 1] = this.vertexElev(gi, gj) - h0; pos[v * 3 + 2] = z;
      // Regla de cauces: bajo el agua (ríos, arroyos, embalses) el terreno baja hasta el nivel del agua, que es
      // lo más bajo de su entorno. Así el agua se ve en el fondo del cauce, ni subiendo por la ladera ni enterrada.
      {
        let wet = false;
        for (const wv of sub.water) {
          const p = wv.pts, ex = p[2] - p[0], ez = p[3] - p[1];
          const t = Math.max(0, Math.min(1, ((x - p[0]) * ex + (z - p[1]) * ez) / (ex * ex + ez * ez || 1)));
          if (Math.hypot(x - p[0] - ex * t, z - p[1] - ez * t) < wv.w / 2 + 1.5) { wet = true; break; }
        }
        if (!wet) for (const a of areas) if (a.cls === 'water' && x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1 && inPoly(a.rings, x, z)) { wet = true; break; }
        // salvo bajo la franja del ciclista: un camino junto a un arroyo o que lo vadea sigue a su altura (antes el
        // vértice bajaba al fondo del cauce y el camino quedaba colgado 2-3 m sobre un hoyo)
        if (wet && !this._pathCells()?.has(gi * 8388608 + gj)) pos[v * 3 + 1] = Math.min(pos[v * 3 + 1], this.waterAt(x, z) - h0 - 0.3);
      }
      let cl = GROUND.base, par = null;
      for (const a of areas) {
        if (a.crisp || x < a.x0 || x > a.x1 || z < a.z0 || z > a.z1) continue;
        if (a.cls === 'parcel' && par) continue; // los recintos no se solapan: con uno basta
        if (!inPoly(a.rings, x, z)) continue;
        if (a.cls === 'parcel') { par = a; continue; }
        // agua solo en el fondo del cauce: en la ladera de una garganta, roca (no láminas azules subiendo)
        if (a.cls === 'water' && pos[v * 3 + 1] + h0 > this.waterAt(x, z) + 2.5) { cl = GROUND.rock; continue; }
        cl = GROUND[a.cls] || cl;
      }
      if (cl === GROUND.base && sub.buildings.length < 12) {
        // campo sin cartografiar: el tipo de suelo que se ve en la ortofoto (media de ~8 m); sin foto, parcelas
        const so = this.ortho ? this.ortho.soil(y2lat(gj / G), x2lon(gi / G), 3) : -1;
        if (so >= 0) { cl = SOIL[so]; rural[v] = 2; } else if (par) { cl = PARCEL[par.use][Math.floor(par.tint * PARCEL[par.use].length)]; rural[v] = 3; } else { cl = FIELDS[fieldOf(x, z)]; rural[v] = 1; }
        // Lindes del SIGPAC: cada parcela con su tono (±5 %), para que se vean sus límites reales aunque el suelo
        // de la foto sea parecido a un lado y otro
        if (par) cl = TMP_C.copy(cl).multiplyScalar(0.95 + par.tint * 0.1);
      }
      // Regla de cortados: donde el relieve es muy empinado (> 40°: tajos, gargantas, peñas) se ve roca, nunca
      // hierba, cultivo ni suelo de pueblo pegado a la pared
      {
        const cm = Math.abs(cX1 - cX0) / N || 10;
        const gx = (this.vertexElev(gi + 1, gj) - this.vertexElev(gi - 1, gj)) / (2 * cm), gz = (this.vertexElev(gi, gj + 1) - this.vertexElev(gi, gj - 1)) / (2 * cm);
        const sl = Math.hypot(gx, gz);
        if (sl > 0.84) { cl = sl > 1.2 ? CLIFF_DARK : CLIFF; rural[v] = 0; }
      }
      if (this.planet) { cl = this._planetGround(x, z, gi, gj, cm0); rural[v] = 0; }
      const n = (hash(gi, gj) - 0.5) * 0.06; // pequeña variación de tono
      tmp.copy(cl).offsetHSL(0, 0, n);
      col[v * 3] = tmp.r; col[v * 3 + 1] = tmp.g; col[v * 3 + 2] = tmp.b;
    }
    const index = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + 1, cc = a + N + 1, d = cc + 1;
      index.push(a, cc, b, b, cc, d); // diagonal b–cc, igual que surfaceAt
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    tg.setIndex(index);
    tg.computeVertexNormals();
    group.add(new THREE.Mesh(tg, this.mat.terrain));

    // --- Carreteras, aceras, líneas y ríos ---
    const roads = new Mesher(), lines = new Mesher(), solid = new Mesher(), area = new Mesher(), walk = new Mesher(), rte = new Mesher();
    const sports = new Sports(this, { roads, lines, solid });
    const urban = sub.buildings.length >= 12;
    // Pasillos de calzada/acera/camino: después se baja el terreno que asome por encima de ellos
    const corr = []; this._corr = corr;
    const rcorr = []; // tramos de calzada por los que pasa el ciclista: nada (acera, tierra, otra calle) asoma encima
    const ribbon = (m, pts, w, dy, color, fixedY, clearPath = false) => {
      const dense = densify(pts, 4);
      const L = [], R = [], rows = [], S = Math.max(1, Math.ceil(w / 4)), fixed = [];
      for (let k = 0; k < dense.length; k += 2) {
        const p = k > 0 ? k - 2 : k, q = k + 2 < dense.length ? k + 2 : k;
        let dx = dense[q] - dense[p], dz = dense[q + 1] - dense[p + 1];
        const len = Math.hypot(dx, dz) || 1;
        dx /= len; dz /= len;
        const nx = -dz * w / 2, nz = dx * w / 2;
        const lx = dense[k] + nx, lz = dense[k + 1] + nz, rx = dense[k] - nx, rz = dense[k + 1] - nz;
        let fy = fixedY ? fixedY(k / 2, dense.length / 2 - 1, dense[k], dense[k + 1]) : null;
        if (fy == null && m !== area) { const py = this._pathY(dense[k], dense[k + 1], w / 2 + 0.5); if (!isNaN(py)) fy = py; }
        fixed.push(fy != null);
        // Peralte máximo: los bordes no se alejan de la altura del eje más de un 12 % de la media anchura
        // (si no, junto a un barranco o un muro la calzada se dobla en grandes láminas inclinadas)
        const yc = fy ?? this.surfaceAt(dense[k], dense[k + 1]), lim = 0.3 + 0.12 * w / 2;
        const ey = (x, z) => fy ?? Math.max(yc - lim, Math.min(yc + lim, this.surfaceAt(x, z)));
        // de derecha a izquierda, un punto cada ~4 m a lo ancho
        const row = [];
        for (let j = 0; j <= S; j++) { const f = j / S, x = rx + (lx - rx) * f, z = rz + (lz - rz) * f; row.push([x, ey(x, z) - h0 + dy, z]); }
        rows.push(row);
      }
      // La calzada no copia cada bache del relieve: se suaviza a lo largo (±8 m). Si no, sube y baja ~1 m
      // cada pocos metros en las laderas y los triángulos del terreno asoman por encima
      if (rows.length > 2) {
        const ys = rows.map((r) => r.map((p) => p[1]));
        for (let k = 0; k < rows.length; k++) {
          if (fixed[k]) continue;
          for (let j = 0; j <= S; j++) {
            let sv = 0, sw = 0;
            for (let d = -2; d <= 2; d++) { const kk = k + d; if (kk < 0 || kk >= rows.length) continue; const wk = 3 - Math.abs(d); sv += ys[kk][j] * wk; sw += wk; }
            rows[k][j][1] = sv / sw;
          }
        }
      }
      // Regla de pendiente máxima: ninguna calle sube más de un 25 % desde donde toca la ruta. En gargantas y
      // tajos el relieve de 30 m pone la calle 10 m más arriba a pocos pasos del ciclista y se veía como una
      // rampa gris casi vertical; ahora sube con una pendiente posible y el terreno se rebaja debajo.
      if (m === roads && rows.length > 1 && !fixedY) {
        const n = rows.length, cy = rows.map((r) => r.reduce((a, p) => a + p[1], 0) / r.length);
        const anc = rows.map((r) => { const c = r[S >> 1]; return this._nearPath(c[0], c[2], w / 2 + 1); });
        if (anc.some(Boolean)) {
          const g = 0.25, ds = (k) => Math.hypot(rows[k][0][0] - rows[k - 1][0][0], rows[k][0][2] - rows[k - 1][0][2]);
          const up = new Array(n).fill(Infinity), lo = new Array(n).fill(-Infinity);
          for (let k = 0; k < n; k++) {
            if (anc[k]) { up[k] = lo[k] = cy[k]; continue; }
            if (k > 0) { up[k] = Math.min(up[k], up[k - 1] + g * ds(k)); lo[k] = Math.max(lo[k], lo[k - 1] - g * ds(k)); }
          }
          for (let k = n - 2; k >= 0; k--) { if (anc[k]) continue; up[k] = Math.min(up[k], up[k + 1] + g * ds(k + 1)); lo[k] = Math.max(lo[k], lo[k + 1] - g * ds(k + 1)); }
          for (let k = 0; k < n; k++) {
            const d = Math.max(lo[k], Math.min(up[k], cy[k])) - cy[k];
            if (d) for (const p of rows[k]) p[1] += d;
          }
        }
      }
      // Regla de cruces (cualquier ruta): donde una calle lateral se mete en la calzada de la ruta, va exactamente a
      // la altura de la ruta (no por encima: el ciclista daba un saltito), y en los 12 m siguientes se acerca poco a
      // poco a su propia altura. Con el relieve de 5 m las calles laterales siguen taludes y cunetas que el de 30 m
      // no veía, y en el cruce quedaban medio metro por encima o por debajo de la ruta.
      if (m === roads && !fixedY && rows.length > 1) {
        const n = rows.length, tgt = rows.map((r) => r.map((p) => { const py = this._pathY(p[0], p[2], 2.6); return isNaN(py) ? NaN : py - h0 + dy; })); // como la calle por la que va la ruta
        const dist = rows.map((r, k) => r.map((p, j) => (isNaN(tgt[k][j]) ? Infinity : 0)));
        const ds = (k) => Math.hypot(rows[k][0][0] - rows[k - 1][0][0], rows[k][0][2] - rows[k - 1][0][2]);
        const ref = rows.map((r, k) => r.map((p, j) => tgt[k][j]));
        for (let j = 0; j <= S; j++) {
          for (let k = 1; k < n; k++) if (dist[k - 1][j] + ds(k) < dist[k][j]) { dist[k][j] = dist[k - 1][j] + ds(k); ref[k][j] = ref[k - 1][j]; }
          for (let k = n - 2; k >= 0; k--) if (dist[k + 1][j] + ds(k + 1) < dist[k][j]) { dist[k][j] = dist[k + 1][j] + ds(k + 1); ref[k][j] = ref[k + 1][j]; }
          for (let k = 0; k < n; k++) {
            const d = dist[k][j];
            if (!(d < 12)) continue;
            const f = d === 0 ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * d) / 12); // 1 en el cruce, 0 a 12 m
            rows[k][j][1] = ref[k][j] * f + rows[k][j][1] * (1 - f);
          }
        }
      }
      for (const r of rows) { R.push(r[0]); L.push(r[S]); }
      // Regla del terraplén (cualquier ruta): donde el borde de una calzada o camino queda más de 50 cm por encima
      // del relieve (calle a media ladera, curvas de herradura, terraplenes que el relieve de 30 m no ve), baja un
      // talud de tierra desde el borde hasta el suelo. Así nunca se ve una calzada colgada en el aire.
      if (!fixedY && (m === roads || m === rte) && rows.length > 1) {
        const foot = (side, k, sgn) => {
          const E = side[k], o = L[k], r = R[k], wx = (o[0] - r[0]) * sgn, wz = (o[2] - r[2]) * sgn, wl = Math.hypot(wx, wz) || 1;
          const nx = wx / wl, nz = wz / wl, g = this.surfaceAt(E[0] + nx, E[2] + nz) - h0, drop = E[1] - g;
          if (!(drop > 0.5)) return null;
          const out = Math.min(10, drop + 0.5), fx = E[0] + nx * out, fz = E[2] + nz * out;
          return [fx, Math.min(E[1] - 0.3, this.surfaceAt(fx, fz) - h0 - 0.1), fz];
        };
        const TALUD = C('#bdb48c'); // tierra con hierba seca: que no parezca parte del camino
        for (const [side, sgn] of [[L, 1], [R, -1]]) {
          let pf = foot(side, 0, sgn);
          for (let k = 0; k + 1 < side.length; k++) {
            const nf = foot(side, k + 1, sgn);
            if (pf || nf) {
              const a = side[k], b = side[k + 1], fa = pf || [a[0], a[1] - 0.3, a[2]], fb = nf || [b[0], b[1] - 0.3, b[2]];
              // el talud de otra calle nunca se mete en la trayectoria del ciclista
              if (this._nearPath((fa[0] + fb[0]) / 2, (fa[2] + fb[2]) / 2, 1.2) || this._nearPath((fa[0] + a[0]) / 2, (fa[2] + a[2]) / 2, 0.9)) { pf = nf; continue; }
              if (sgn > 0) solid.quad(a, b, fb, fa, TALUD); else solid.quad(b, a, fa, fb, TALUD);
            }
            pf = nf;
          }
        }
      }
      for (let k = 0; k + 1 < L.length; k++) {
        for (let j = 0; j < S; j++) {
          const q = [rows[k][j], rows[k + 1][j], rows[k + 1][j + 1], rows[k][j + 1]];
          // Regla de las aceras (cualquier ruta): la acera que se dibuja a los lados de una calle nunca queda por encima
          // de donde va el ciclista. Sus losas son de ~4 m y la franja de la ruta no podía bajarlas (no tienen vértices
          // encima de ella), así que al cruzar la calle el ciclista subía 25 cm a la acera. Las losas que toca la
          // trayectoria bajan enteras justo por debajo de la franja de su calle (sin hueco: si no, quedaba colgada).
          if (clearPath && (this._nearPath((q[0][0] + q[2][0]) / 2, (q[0][2] + q[2][2]) / 2, 1.6) || q.some((p) => this._nearPath(p[0], p[2], 1.6)))) {
            const py = this._pathY((q[0][0] + q[2][0]) / 2, (q[0][2] + q[2][2]) / 2, 4);
            // como mucho 40 cm: más sería otra pasada de la ruta (una curva de herradura) y dejaría la acera hundida
            if (!isNaN(py)) for (const p of q) p[1] = Math.max(p[1] - 0.4, Math.min(p[1], py - h0 + 0.02));
          }
          m.quad(q[0], q[1], q[2], q[3], color);
        }
        if (m !== area) corr.push(L[k], R[k], L[k + 1], R[k + 1]);
        if (m === roads) {
          const mx = (L[k][0] + R[k][0] + L[k + 1][0] + R[k + 1][0]) / 4, mz = (L[k][2] + R[k][2] + L[k + 1][2] + R[k + 1][2]) / 4;
          if (this._nearPath(mx, mz, Math.max(1.5, w / 2 - 0.5))) rcorr.push(L[k], R[k], L[k + 1], R[k + 1]);
        }
      }
      return { L, R };
    };
    for (const rd of sub.roads) {
      const [w0, hex] = rd.cls === 'rail' ? [3, '#9c9488'] : ROADS[rd.cls];
      let w = w0, color = C(hex);
      if ((rd.cls === 'track' || rd.cls === 'path') && rd.surface === 'paved') color = C('#8f9297');
      if (rd.sub === 'cycleway') { w = 2.2; color = C('#b0756a'); }
      if (rd.sub === 'footway' || rd.sub === 'pedestrian') { w = rd.sub === 'pedestrian' ? 9 : 2; color = C(rd.sub === 'pedestrian' ? '#c7b49a' : '#cfc3ad'); }
      const isWalk = rd.sub === 'footway' || rd.sub === 'pedestrian';
      if (rd.bridge) {
        // ¿Es el puente de la ruta sobre un tajo? Entonces, puente de piedra con arcos (como los puentes históricos)
        const mi = (rd.pts.length >> 2) * 2, qm = this.nearestRoute(rd.pts[mi], rd.pts[mi + 1], w + 4);
        const sp = qm && this.spans?.find((p) => qm.i >= p.i0 && qm.i <= p.i1);
        if (sp) continue; // ese puente se dibuja siguiendo la propia ruta (más abajo)
        // Tablero recto entre los extremos del puente, con barandillas y pilares
        // si la ruta cruza este puente, el tablero va a la altura de la ruta (el relieve de 30 m no ve bien los tajos)
        const endQ = (x, z) => { const q = this._nearestFlat(x, z, 12); return q && !isNaN(this.relev[q.i]) ? q : null; };
        const ea = endQ(rd.pts[0], rd.pts[1]), eb = endQ(rd.pts[rd.pts.length - 2], rd.pts[rd.pts.length - 1]);
        let ya = ea ? this.relev[ea.i] : this.surfaceAt(rd.pts[0], rd.pts[1]), yb = eb ? this.relev[eb.i] : this.surfaceAt(rd.pts[rd.pts.length - 2], rd.pts[rd.pts.length - 1]);
        // Regla de puentes: el tablero nunca pasa del 10 % de pendiente. El extremo que toca la ruta manda; si no
        // toca ninguno, manda el más bajo (en gargantas el relieve de 30 m sube las orillas y el puente salía como
        // una rampa inclinada sobre el río).
        {
          let blen = 0; for (let k = 0; k + 3 < rd.pts.length; k += 2) blen += Math.hypot(rd.pts[k + 2] - rd.pts[k], rd.pts[k + 3] - rd.pts[k + 1]);
          const lim = 0.1 * blen;
          // si la ruta entra y sale por el puente, manda su perfil (con el relieve de 5 m hay puentecillos en
          // bajadas de más del 10 % y el tablero salía plano)
          if (Math.abs(yb - ya) > lim && !(ea && eb)) {
            if (ea && !eb) yb = ya + Math.sign(yb - ya) * lim;
            else if (eb && !ea) ya = yb + Math.sign(ya - yb) * lim;
            else if (ya > yb) ya = yb + lim; else yb = ya + lim;
          }
        }
        const fixedY = (k, n, x, z) => {
          // por donde pasa la ruta, el tablero sigue exactamente su altura (sin escalones al entrar y salir).
          // Regla del tablero (cualquier ruta): la altura del perfil EN ESE PUNTO (interpolada sobre la trayectoria,
          // como la calzada), no la del punto del GPS más cercano, que va a saltos de 10 m (1 m de escalón en las
          // bajadas); y el firme del tablero queda a la altura del de la calzada que llega (no 35 cm más arriba)
          const py = x != null ? this._pathY(x, z, w / 2 + 1.5) : NaN;
          return !isNaN(py) ? py + 0.06 - 0.35 : ya + ((yb - ya) * k) / Math.max(1, n);
        };
        const { L, R } = ribbon(roads, rd.pts, w, 0.35, color, fixedY);
        ribbon(solid, rd.pts, w + 1.2, 0.05, C('#c9c3b8'), fixedY);
        for (const side of [L, R]) {
          for (let k = 0; k + 1 < side.length; k++) {
            const a = side[k], b = side[k + 1];
            // Regla de barandillas: abiertas por donde entra o sale la ruta (si no, el ciclista las atravesaba)
            if (this._nearPath(a[0], a[2], 0.8) || this._nearPath(b[0], b[2], 0.8) || this._nearPath((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, 0.8)) continue;
            solid.quad(a, b, [b[0], b[1] + 1.0, b[2]], [a[0], a[1] + 1.0, a[2]], C('#e9e5dd'));
            solid.quad(b, a, [a[0], a[1] + 1.0, a[2]], [b[0], b[1] + 1.0, b[2]], C('#e9e5dd'));
          }
        }
        // junto a un puente emblemático (js/emblems.js) no se ponen pilares genéricos: el modelo ya es el puente
        const nearEmblem = EMBLEMS.some((e) => e.kind === 'bridge' && this.emblemGeo?.has(e.id) && (() => { const [ex, ez] = this.xz(e.lat, e.lon); return Math.hypot(ex - rd.pts[mi], ez - rd.pts[mi + 1]) < e.r; })());
        for (let k = 0; k < L.length && !nearEmblem; k += 6) {
          const cx = (L[k][0] + R[k][0]) / 2, cz = (L[k][2] + R[k][2]) / 2, top = (L[k][1] + R[k][1]) / 2;
          const ground = this.surfaceAt(cx, cz) - h0;
          if (top - ground > 3) box(solid, cx, cz, ground, top, 0.8, C('#cfc9bf'));
        }
        continue;
      }
      const unpaved = (rd.cls === 'track' || rd.cls === 'path') && rd.surface !== 'paved' && !['cycleway', 'footway', 'pedestrian', 'steps'].includes(rd.sub);
      if (unpaved) { dirtRibbon(this, rte, rd.pts, rd.cls === 'track' ? 3.2 : 1.8, 0.1, rd.cls === 'track'); continue; } // por debajo del asfalto en los cruces
      if (this._cobbled(rd)) { cobbles(this, walk, rd.pts, Math.min(w, 4.5)); continue; } // camino empedrado: sin acera, bordillo ni rayas
      if (urban && ['minor', 'tertiary', 'secondary', 'primary', 'service'].includes(rd.cls) && !rd.sub) {
        ribbon(walk, rd.pts, w + 3.4, 0.16, C('#e4e0d8'), undefined, true); // acera, más clara que el suelo
      }
      if (isWalk) { pavers(this, walk, lines, rd.pts, w, color); continue; }
      const edges = ribbon(roads, rd.pts, w, 0.22, color);
      if (urban && ['minor', 'tertiary', 'secondary', 'primary'].includes(rd.cls) && !rd.sub && !rd.tunnel) kerbs(this, solid, edges, rd, sub.roads);
      roadMarks(this, rd, w, urban, sub.roads, lines, area);
    }
    for (const wv of sub.water) ribbon(area, wv.pts, wv.w, 0.12, GROUND.water, (k, n, x, z) => this.waterAt(x, z));
    // Puentes de piedra de la ruta: el tablero va exactamente por donde pasa la ruta
    for (const [si, sp] of (this.spans || []).entries()) {
      const mx = (sp.ax + sp.bx) / 2, mz = (sp.az + sp.bz) / 2;
      if (mx < cX0 || mx >= cX1 || mz < cZ0 || mz >= cZ1) continue;
      if (this.spans.slice(0, si).some((o) => Math.hypot((o.ax + o.bx) / 2 - mx, (o.az + o.bz) / 2 - mz) < 25)) continue; // segunda pasada
      const pts = [];
      for (let i = Math.max(0, sp.i0 - 1); i <= Math.min(this.route.n - 1, sp.i1 + 1); i++) pts.push(this.rx[i], this.rz[i]);
      // el tablero sigue el perfil interpolado de la ruta en ese punto (como la calzada), no la altura del punto del
      // GPS más cercano, que va a saltos de 10 m: en bajadas fuertes el tablero salía a escalones y plano a trozos
      const fixedY = (k, n, x, z) => {
        const py = this._pathY(x, z, 8);
        if (!isNaN(py)) return py;
        const q = this.nearestRoute(x, z, 8);
        return q && !isNaN(this.relev[q.i]) ? this.relev[q.i] : sp.ya + (sp.yb - sp.ya) * (k / Math.max(1, n));
      };
      // si la ruta vuelve a cruzarlo (ida y vuelta), el tablero se ensancha para que las dos pasadas vayan por encima
      let off = 0;
      for (const o of this.spans.slice(si + 1)) {
        if (Math.hypot((o.ax + o.bx) / 2 - mx, (o.az + o.bz) / 2 - mz) >= 25) continue;
        for (let i = o.i0; i <= o.i1; i++) {
          let best = Infinity; for (let k = 0; k + 3 < pts.length; k += 2) {
            const ax = pts[k], az = pts[k + 1], bx = pts[k + 2] - ax, bz = pts[k + 3] - az, L2 = bx * bx + bz * bz || 1;
            const t = Math.max(0, Math.min(1, ((this.rx[i] - ax) * bx + (this.rz[i] - az) * bz) / L2));
            best = Math.min(best, Math.hypot(this.rx[i] - ax - bx * t, this.rz[i] - az - bz * t));
          }
          off = Math.max(off, Math.min(8, best));
        }
      }
      const bw = 9 + 2 * off;
      const { L, R } = ribbon(roads, pts, bw, 0.35, C('#8a8e93'), fixedY);
      ribbon(solid, pts, bw + 1.2, 0.05, C('#c9c3b8'), fixedY);
      for (const side of [L, R]) for (let k = 0; k + 1 < side.length; k++) {
        const a = side[k], b = side[k + 1];
        solid.quad(a, b, [b[0], b[1] + 1.0, b[2]], [a[0], a[1] + 1.0, a[2]], C('#cbb895'));
        solid.quad(b, a, [a[0], a[1] + 1.0, a[2]], [b[0], b[1] + 1.0, b[2]], C('#cbb895'));
      }
      // ¿Es un puente emblemático (js/emblems.js)? Entonces su modelo hecho a mano en vez del genérico
      const em = EMBLEMS.find((e) => e.kind === 'bridge' && this.emblemGeo?.has(e.id) && (() => { const [ex, ez] = this.xz(e.lat, e.lon); return Math.hypot(ex - mx, ez - mz) < e.r; })());
      if (em) {
        const mi = L.length >> 1, yTop = (L[mi][1] + R[mi][1]) / 2 - 0.36;
        const dx = sp.bx - sp.ax, dz = sp.bz - sp.az, len = Math.hypot(dx, dz) || 1;
        const mesh = new THREE.Mesh(this.emblemGeo.get(em.id), this.mat.emblem ||= new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, color: new THREE.Color(1.45, 1.42, 1.38) }));
        mesh.position.set((L[mi][0] + R[mi][0]) / 2, yTop, (L[mi][2] + R[mi][2]) / 2);
        mesh.rotation.y = -Math.atan2(dz, dx); // X del modelo a lo largo de la ruta
        mesh.scale.x = Math.max(0.85, Math.min(1.3, len / em.len));
        mesh.userData.emblem = em.id;
        group.add(mesh);
        this._note(sp.i0, 0, 0, 'info', `Punto emblemático: ${em.name} (modelo propio)`);
      } else stoneBridge(this, solid, L, R, sp);
    }
    // Pistas, campos y agua: polígonos nítidos encima del terreno (solo los pequeños y llanos)
    for (const a of areas) {
      if (!a.crisp) continue;
      const cx = (a.x0 + a.x1) / 2, cz = (a.z0 + a.z1) / 2;
      if (cx < cX0 || cx >= cX1 || cz < cZ0 || cz >= cZ1) continue; // cada polígono, en un solo trozo
      const toV2 = (r) => { const v = []; for (let k = 0; k + 2 < r.length; k += 2) v.push(new THREE.Vector2(r[k], r[k + 1])); return v; };
      const outer = toV2(a.rings[0]), holes = a.rings.slice(1).map(toV2);
      let tris;
      try { tris = THREE.ShapeUtils.triangulateShape(outer, holes); } catch { continue; }
      const all = outer.concat(...holes);
      const col = a.cls === 'track' ? C('#c4623f') : a.cls === 'pitch' ? C('#5fb54f') : GROUND.water;
      // Triángulos subdivididos (lado ≤ 4 m) para que la superficie siga el terreno
      const isWater = a.cls === 'water';
      const drape = (a, b, c, depth) => {
        const d1 = Math.hypot(a[0] - b[0], a[1] - b[1]), d2 = Math.hypot(b[0] - c[0], b[1] - c[1]), d3 = Math.hypot(c[0] - a[0], c[1] - a[1]);
        const mx = Math.max(d1, d2, d3);
        if (mx > 4 && depth < 12) {
          if (mx === d1) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; drape(a, m, c, depth + 1); drape(m, b, c, depth + 1); }
          else if (mx === d2) { const m = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]; drape(a, b, m, depth + 1); drape(a, m, c, depth + 1); }
          else { const m = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2]; drape(a, b, m, depth + 1); drape(m, b, c, depth + 1); }
          return;
        }
        const P = (p) => [p[0], (isWater ? this.waterAt(p[0], p[1]) : this.surfaceAt(p[0], p[1])) - h0 + 0.18, p[1]];
        const A = P(a), B = P(b), Cc = P(c);
        area.quad(A, B, Cc, Cc, col);
      };
      for (const [i0, i1, i2] of tris) drape([all[i0].x, all[i0].y], [all[i1].x, all[i1].y], [all[i2].x, all[i2].y], 0);
      if (a.cls === 'track') {
        const inner = areas.find((p) => p.cls === 'pitch' && inPoly(a.rings, (p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2));
        sports.track(a, inner && orientedRect(inner.rings[0]));
      }
      if (a.cls === 'pitch') sports.pitch(a);
    }
    // Elementos especiales: SOLO los que OpenStreetMap marca expresamente (ver _osmDetails)
    const special = new Set();
    const inChunk = (x, z) => x >= cX0 && x < cX1 && z >= cZ0 && z < cZ1;
    const covers = (ring, b) => { const R = orientedRect(b.rings[0]); return inPoly([ring], R.cx, R.cz); };
    const osm = this.osm || { stands: [], fields: [], fuels: [], roofs: [], art: [] };
    for (const st of osm.stands) {
      if (!inChunk(st.cx, st.cz)) continue;
      const R = orientedRect(st.ring);
      // Mira hacia el campo o la pista más cercana del mapa; sin campo a menos de 120 m no hay grada (edificio normal)
      let F = null, fd = 120;
      for (const f of osm.fields.concat(areas.filter((p) => p.cls === 'track' || p.cls === 'pitch').map((p) => ({ ring: p.rings[0], cls: p.cls })))) {
        if (f.cls === 'stadium') continue;
        const FR = orientedRect(f.ring), d = Math.hypot(FR.cx - R.cx, FR.cz - R.cz);
        if (d < fd) { fd = d; F = FR; }
      }
      if (!F) { this._note(-1, R.cx, R.cz, 'doubt', 'Grada en el mapa sin campo al lado: se deja como edificio'); continue; }
      const own = sub.buildings.filter((b) => covers(st.ring, b));
      let h = own.reduce((m, b) => Math.max(m, b.h), 6), hitRing = st.ring;
      // Medidas reales: el contorno del mapa puede estar desplazado (se calcó sobre fotos inclinadas). Con el LiDAR del
      // IGN se busca dónde está de verdad el volumen, su largo, su ancho y su altura, y se dibuja con esas medidas.
      const fit = this._fitLidar(R, this.lidar?.grid(c.key));
      if (fit) {
        const moved = Math.hypot(fit.R.cx - R.cx, fit.R.cz - R.cz);
        Object.assign(R, fit.R);
        h = fit.h;
        hitRing = [];
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) hitRing.push(R.cx + (R.ux * a * R.L + R.vx * b * R.W) / 2, R.cz + (R.uz * a * R.L + R.vz * b * R.W) / 2);
        this._note(-1, R.cx, R.cz, moved > 2 ? 'fix' : 'info', `Grada medida con LiDAR: ${R.L.toFixed(0)} × ${R.W.toFixed(0)} m y ${h.toFixed(0)} m de alto` + (moved > 2 ? `; el mapa la tenía desplazada ${moved.toFixed(0)} m` : ''));
      }
      // Si el recorrido cruza la grada, se deja un pasillo de su anchura más 3 m a cada lado (como la puerta o el
      // vomitorio real por donde sale la carrera) y se dibujan los tramos que quedan a cada lado
      const parts = this._routeHits(hitRing, R) ? this._freeSpans(R, 3) : [[-R.L / 2, R.L / 2]];
      // Si el recorrido solo roza un extremo (margen de medida del LiDAR) se recorta ese extremo; si la cruzase por el
      // medio, se abre un paso y queda en la revisión como duda, porque eso solo pasa si hay una puerta real
      const cut = parts.length !== 1 || parts[0][1] - parts[0][0] < R.L - 0.01;
      const mid = parts.length !== 1 || (parts[0][0] > -R.L / 2 + 4 && parts[0][1] < R.L / 2 - 4);
      if (cut) this._note(-1, R.cx, R.cz, mid ? 'doubt' : 'fix', !parts.length ? 'Grada del mapa encima del recorrido: no se levanta' : mid ? 'Grada cruzada por el recorrido por el medio: se abre un paso (revisar)' : 'El recorrido pasa rozando el extremo de la grada: se recorta ese extremo');
      for (const [a, b] of parts) {
        if (b - a < 4) continue;
        const m = (a + b) / 2;
        sports.grandstand({ ...R, cx: R.cx + R.ux * m, cz: R.cz + R.uz * m, L: b - a }, F, h, []);
      }
      for (const b of own) special.add(b);
      this._note(-1, R.cx, R.cz, 'info', 'Grada dibujada según el mapa' + (st.name ? ': ' + st.name : ''));
    }
    for (const fu of osm.fuels) {
      if (!inChunk(fu.x, fu.z)) continue;
      // Marquesina: solo la que el mapa dibuja (building=roof o canopy) dentro o junto a la gasolinera
      const roof = osm.roofs.filter((r) => Math.hypot(r.cx - fu.x, r.cz - fu.z) < 40 && (!fu.ring || inPoly([fu.ring], r.cx, r.cz) || Math.hypot(r.cx - fu.x, r.cz - fu.z) < 25))
        .sort((p, q) => Math.hypot(p.cx - fu.x, p.cz - fu.z) - Math.hypot(q.cx - fu.x, q.cz - fu.z))[0];
      if (!roof) { this._note(-1, fu.x, fu.z, 'info', 'Gasolinera' + (fu.name ? ' ' + fu.name : '') + ' sin marquesina dibujada en el mapa: no se inventa'); continue; }
      const R = orientedRect(roof.ring);
      if (this._routeHits(roof.ring, R)) { this._note(-1, R.cx, R.cz, 'fix', 'Marquesina encima del recorrido: no se dibuja'); continue; }
      for (const b of sub.buildings) if (covers(roof.ring, b)) special.add(b);
      sports.fuelStation(R, fu.x, fu.z);
    }
    for (const ar of osm.art) {
      if (!inChunk(ar.x, ar.z)) continue;
      if (this._nearPath(ar.x, ar.z, 3)) { this._note(-1, ar.x, ar.z, 'fix', 'Monumento del mapa encima del recorrido: no se dibuja'); continue; }
      const opts = { ...(ar.opts || {}) };
      if (ar.kind === 'chapel') {
        // La ermita sustituye al edificio genérico del mapa que hay en ese punto y toma su planta y orientación
        const b = sub.buildings.find((q) => inPoly(q.rings, ar.x, ar.z)) ||
          sub.buildings.map((q) => [q, orientedRect(q.rings[0])]).filter(([, R]) => Math.hypot(R.cx - ar.x, R.cz - ar.z) < 14).sort((p, q) => Math.hypot(p[1].cx - ar.x, p[1].cz - ar.z) - Math.hypot(q[1].cx - ar.x, q[1].cz - ar.z))[0]?.[0];
        if (b) {
          const R = orientedRect(b.rings[0]);
          if (R.L > 24 || R.W > 14) { this._note(-1, ar.x, ar.z, 'info', `«${ar.name}» está dentro de un edificio grande: se deja ese edificio`); continue; }
          special.add(b); opts.rect = R;
        }
      }
      sports.monument(ar.kind, ar.x, ar.z, opts);
    }
    // La propia ruta, solo donde el mapa no tiene ya el camino o la calle por la que pasa:
    // tierra en el campo y asfalto en la ciudad. Si va por una calle o camino del mapa, se ve ese.
    let rp = [], kind = 0;
    const flush = () => {
      if (rp.length >= 4) { if (kind === 2) dirtRibbon(this, rte, rp, 3, 0.1, true); else ribbon(rte, rp, 4, 0.1, C('#8a8e93')); }
      rp = [];
    };
    for (let i = 0; i < this.route.n; i++) {
      const gx = lon2x(this.route.lon[i]) * SUB, gy = lat2y(this.route.lat[i]) * SUB;
      const s0 = this.surf[i] ?? 0;
      // s0 = 1 o 2: va por una calle o un camino del mapa, que ya se dibuja (no se pone otra capa encima)
      let want = Math.floor(gx) === c.gcx && Math.floor(gy) === c.gcy && s0 === 0 ? (!urban ? 2 : 3) : 0;
      // sobre una pista de atletismo o un campo se rueda por ellos, sin otra capa encima
      if (want && areas.some((a) => a.crisp && (a.cls === 'track' || a.cls === 'pitch') && this.rx[i] >= a.x0 && this.rx[i] <= a.x1 && this.rz[i] >= a.z0 && this.rz[i] <= a.z1 && inPoly(a.rings, this.rx[i], this.rz[i]))) want = 0;
      if (want !== kind || !want) {
        if (rp.length) { rp.push(this.rx[i], this.rz[i]); flush(); }
        kind = want;
        if (want && i > 0) rp.push(this.rx[i - 1], this.rz[i - 1]);
      }
      if (want) rp.push(this.rx[i], this.rz[i]);
    }
    flush();
    // Regla 1 (el ciclista siempre va sobre su calle o camino): bajo su trayectoria exacta hay siempre una franja de
    // 2,6 m del mismo firme que su calle, justo por debajo de la calle del mapa. No se ve donde la calle del mapa
    // ya está, y tapa los huecos: cruces, curvas cerradas, finales de un tramo del mapa y cambios de calle.
    {
      let pts = [], key = null;
      // y nada que se cruce (otra calle, acera, tierra) queda por encima del nivel de su calzada en esa franja
      const out = () => {
        if (pts.length >= 4) {
          const { L, R } = ribbon(rte, pts, 2.6, 0.06, C(key));
          const up = (p) => [p[0], p[1] + 0.16, p[2]];
          for (let k = 0; k + 1 < L.length; k++) rcorr.push(up(L[k]), up(R[k]), up(L[k + 1]), up(R[k + 1]));
        }
        pts = [];
      };
      for (let i = 0; i < this.route.n - 1; i++) {
        const gx = lon2x(this.route.lon[i]) * SUB, gy = lat2y(this.route.lat[i]) * SUB;
        const mine = Math.floor(gx) === c.gcx && Math.floor(gy) === c.gcy && this.surf[i] && !this.flag[i] && !this.flag[i + 1];
        const rd = mine ? this._mroad?.get(i) : null;
        const k = !mine ? null : this._onTrack?.has(i) && !rd ? '#c4623f' : this.surf[i] === 2 ? '#c9a878' : rd?.sub === 'cycleway' ? '#b0756a' : rd?.sub === 'footway' ? '#cfc3ad' : rd?.sub === 'pedestrian' ? '#c7b49a' : (ROADS[rd?.cls]?.[1] ?? '#8a8e93');
        if (k !== key) { out(); key = k; if (k) { const [x, z] = this._pathXZ(i * 4); pts.push(x, z); } } // sin hueco al cambiar de firme
        if (!k) continue;
        for (let q = 1; q <= 4; q++) { const [x, z] = this._pathXZ(i * 4 + q); pts.push(x, z); }
      }
      out();
    }

    // El terreno nunca asoma por encima de una calzada, acera o camino: los vértices que quedan dentro
    // de un pasillo y por encima de él se bajan (antes salían triángulos de tierra o hierba sobre el asfalto).
    // Los pasillos de los trozos vecinos también cuentan (una calle puede cruzar el borde).
    this._corr = null;
    c.corr = corr; c.terrain = tg;
    const near = [...this.chunks.values()].filter((o) => o !== c && o.terrain && Math.abs(o.gcx - c.gcx) <= 1 && Math.abs(o.gcy - c.gcy) <= 1);
    this._lowerTerrain(tg, corr);
    for (const o of near) { this._lowerTerrain(tg, o.corr); this._lowerTerrain(o.terrain, corr); if (o.areaGeo) this._lowerTerrain(o.areaGeo, corr); }

    // Regla de abrigos de roca (Setenil, Alcalá del Júcar, Castellfollit…): calle de pueblo pegada al pie de un
    // tajo cartografiado. La roca sale por encima de la calle como un techo, siempre con 4,6 m libres o más
    // sobre la calzada, para que el ciclista (y la cámara) pasen por debajo. Ver _shelter.
    {
      const rock = new Mesher(), st = [];
      const runOf = (i) => { let a = i, b = i; while (a > 0 && this._shelter(a - 1)) a--; while (b + 1 < this.route.n && this._shelter(b + 1)) b++; return [a, b]; };
      for (let i = 1; i + 1 < this.route.n; i++) {
        const x = this.rx[i] + this.snapX[i], z = this.rz[i] + this.snapZ[i];
        if (x < cX0 - 12 || x > cX1 + 12 || z < cZ0 - 12 || z > cZ1 + 12) continue;
        const s = this._shelter(i);
        if (s) { const [a, b] = runOf(i); if (b - a >= 2) st.push([i, s]); } // tramos de 30 m o más
      }
      const hsh = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
      const section = (i, s) => {
        const [a, b] = runOf(i), step = this.route.step;
        const f = Math.min(1, Math.min(i - a + 0.5, b - i + 0.5) * step / 15); // a los extremos la roca se recoge contra la pared
        const x = this.rx[i] + this.snapX[i], z = this.rz[i] + this.snapZ[i], y = this.relev[i] - h0;
        const wall = Math.min(Math.max(s.dc, s.hw + 0.6), s.hw + 2.5), lip = wall + (-(s.hw - 0.8) - wall) * f;
        const ceil = 4.6 + hsh(i, 1) * 0.6, top = Math.max(s.top - this.relev[i], ceil + 6);
        const P = [[wall + 0.3, -0.6], [wall - 0.2 * f, ceil * 0.5], [wall - 0.7 * f, ceil], [lip + 0.4, ceil + 0.5 * f], [lip, ceil + 1.3 * f],
          [lip + 0.9, ceil + 2.6 * f + 0.4], [wall + 1.5, ceil + 4 + hsh(i, 2)], [wall + 7, top]];
        return P.map(([o, h], k) => { const j = k > 0 && k < 7 ? (hsh(i, k + 3) - 0.5) * 0.5 : 0; return [x + s.nx * (o + j), y + h, z + s.nz * (o + j)]; });
      };
      const tone = [C('#a8957a'), C('#b8a58a'), C('#7f6f5c'), C('#8e7d68'), C('#a8957a'), C('#c2b094'), C('#b8a58a')];
      const secs = new Map();
      const sec = (i) => { if (!secs.has(i)) secs.set(i, section(i, this._shelter(i))); return secs.get(i); };
      for (const [i] of st) {
        if (!this._shelter(i + 1) || !st.some((q) => q[0] === i + 1) && inChunk(this.rx[i + 1] + this.snapX[i + 1], this.rz[i + 1] + this.snapZ[i + 1])) continue;
        const mx = (this.rx[i] + this.snapX[i] + this.rx[i + 1] + this.snapX[i + 1]) / 2, mz = (this.rz[i] + this.snapZ[i] + this.rz[i + 1] + this.snapZ[i + 1]) / 2;
        if (!inChunk(mx, mz)) continue;
        const A = sec(i), B = sec(i + 1);
        for (let k = 0; k + 1 < A.length; k++) rock.quad(A[k], B[k], B[k + 1], A[k + 1], tone[k]);
      }
      // tapas en los extremos del abrigo
      for (const [i] of st) {
        const [a, b] = runOf(i);
        if ((i !== a && i !== b) || !inChunk(this.rx[i] + this.snapX[i], this.rz[i] + this.snapZ[i])) continue;
        const S = sec(i);
        for (let k = 1; k + 1 < S.length; k++) rock.quad(S[0], S[k], S[k + 1], S[k + 1], tone[1]);
      }
      const g = rock.geometry();
      if (g) { c.rock = new THREE.Mesh(g, this.mat.solid); group.add(c.rock); }
    }

    // Muros, vallas y setos del mapa (OpenStreetMap: barrier=wall/retaining_wall/fence/hedge), con su trazado real.
    // Nunca en la trayectoria: el tramo que pasa a menos de 2,5 m de por donde va el ciclista no se dibuja (portillos,
    // cancelas y pasos abiertos).
    {
      const BAR = { wall: [1.3, 0.3, C('#dcd2bf')], retaining_wall: [0.9, 0.4, C('#c9bfa8')], hedge: [1.4, 0.8, C('#5f8a45')], fence: [1.1, 0, C('#8a7a62')] };
      for (const ln of this.osm?.lines || []) {
        const spec = BAR[ln.kind];
        if (!spec) continue;
        const [hgt, th, colr] = spec;
        const d = densify(ln.pts.flat(), 2);
        for (let k = 0; k + 3 < d.length; k += 2) {
          const ax = d[k], az = d[k + 1], bx = d[k + 2], bz = d[k + 3], mx = (ax + bx) / 2, mz = (az + bz) / 2;
          if (mx < cX0 || mx >= cX1 || mz < cZ0 || mz >= cZ1) continue;
          if (this._nearPath(mx, mz, 2.5) || this._nearPath(ax, az, 2.5) || this._nearPath(bx, bz, 2.5)) continue;
          const ya = this.surfaceAt(ax, az) - h0 - 0.1, yb = this.surfaceAt(bx, bz) - h0 - 0.1;
          if (isNaN(ya) || isNaN(yb)) continue;
          if (ln.kind === 'fence') { // postes cada 2 m y un larguero arriba
            box(solid, ax, az, ya, ya + hgt, 0.05, colr);
            const A = [ax, ya + hgt - 0.12, az], B = [bx, yb + hgt - 0.12, bz], B2 = [bx, yb + hgt, bz], A2 = [ax, ya + hgt, az];
            solid.quad(A, B, B2, A2, colr); solid.quad(B, A, A2, B2, colr);
            continue;
          }
          const L = Math.hypot(bx - ax, bz - az) || 1, nx = (-(bz - az) / L) * th / 2, nz = ((bx - ax) / L) * th / 2;
          const a1 = [ax + nx, ya, az + nz], b1 = [bx + nx, yb, bz + nz], a2 = [ax - nx, ya, az - nz], b2 = [bx - nx, yb, bz - nz];
          const up = (p, y) => [p[0], p[1] + y, p[2]];
          solid.quad(a1, b1, up(b1, hgt + 0.1), up(a1, hgt + 0.1), colr);
          solid.quad(b2, a2, up(a2, hgt + 0.1), up(b2, hgt + 0.1), colr);
          solid.quad(up(a1, hgt + 0.1), up(b1, hgt + 0.1), up(b2, hgt + 0.1), up(a2, hgt + 0.1), colr);
        }
      }
    }

    // Regla: la calzada por la que va el ciclista manda. Aceras, pasos, tramos de tierra y otras calles que se
    // cruzan quedan por debajo de ella (antes asomaban franjas de arena o de acera sobre el asfalto y tapaban las ruedas)
    c.rcorr = rcorr; c.flat = [];
    for (const [m, mat, order] of [[area, this.mat.area, 1], [rte, this.mat.route, 2], [walk, this.mat.walk, 3], [roads, this.mat.road, 4], [lines, this.mat.line, 5], [solid, this.mat.solid, 0]]) {
      const g = m.geometry();
      if (!g) continue;
      if (m === walk || m === rte || m === roads || m === area) {
        c.flat.push(g);
        this._flattenUnder(g, rcorr);
        for (const o of near) this._flattenUnder(g, o.rcorr);
        for (const o of near) for (const og of o.flat || []) this._flattenUnder(og, rcorr);
      }
      // agua, pistas y campos tampoco tapan una calzada o camino que pase por encima (vados, orillas)
      if (m === area) { this._lowerTerrain(g, corr); for (const o of near) this._lowerTerrain(g, o.corr); c.areaGeo = g; }
      const mesh = new THREE.Mesh(g, mat);
      mesh.renderOrder = order;
      group.add(mesh);
    }
    for (const m of sports.meshes) group.add(m);
    const crowd = sports.crowd(group);
    if (crowd) this.crowds.set(c.key, crowd);

    // --- Edificios ---
    const wallGeos = [], roofGeos = [], relief = new Mesher();
    for (const b of sub.buildings) {
      if (special.has(b) || b.onRoute) continue;
      const o = b.rings[0];
      if (this._blocksView(o)) { this._note(-1, o[0], o[1], 'fix', 'Edificio que tapaba la vista desde un punto emblemático de fotos: no se dibuja'); continue; }
      let lo = Infinity, hi = -Infinity, cx = 0, cz = 0, n = 0;
      for (let k = 0; k < o.length; k += 2) {
        const y = this.surfaceAt(o[k], o[k + 1]);
        lo = Math.min(lo, y); hi = Math.max(hi, y); cx += o[k]; cz += o[k + 1]; n++;
      }
      cx /= n; cz /= n;
      const shape = new THREE.Shape();
      for (let k = 0; k < o.length; k += 2) (k ? shape.lineTo(o[k], -o[k + 1]) : shape.moveTo(o[k], -o[k + 1]));
      for (const hole of b.rings.slice(1)) {
        const p = new THREE.Path();
        for (let k = 0; k < hole.length; k += 2) (k ? p.lineTo(hole[k], -hole[k + 1]) : p.moveTo(hole[k], -hole[k + 1]));
        shape.holes.push(p);
      }
      // En un desnivel fuerte (borde de un tajo) el edificio no baja más de 6 m por debajo de su punto alto:
      // si no, sale una torre enorme desde el fondo del barranco
      const lo2 = Math.max(lo, hi - 6);
      const base = (b.min > 0 ? lo2 + b.min : lo2 - 0.3) - h0;
      const look = this._bldLook(b, c);
      const height = Math.max(2.5, (look.h ?? b.h) - b.min + (b.min > 0 ? 0 : hi - lo2 + 0.3));
      let geo;
      try { geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false }); } catch { continue; }
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, base, 0);
      const r = hash(Math.round(cx), Math.round(cz));
      const area = Math.abs(THREE.ShapeUtils.area(shape.getPoints()));
      const wall = look.wall || C(WALLS[Math.floor(r * WALLS.length)]);
      const tiled = look.tile ?? look.pitched ?? area < 350;
      const roof = look.roof || C(tiled ? ROOF_TILE[Math.floor(r * 7) % ROOF_TILE.length] : ROOF_FLAT[Math.floor(r * 5) % ROOF_FLAT.length]);
      const RR = orientedRect(o);
      const pitched = look.pitched ?? tiled;
      const hip = pitched && !b.min && b.rings.length === 1 && area / (RR.L * RR.W) > 0.85 && RR.W >= 4 && RR.W <= 16;
      if (hip) roofGeos.push(hipRoof(RR, base + height, roof, look.ridge));
      // ExtrudeGeometry: grupo 0 = tapas (tejado y suelo), grupo 1 = paredes
      for (const gr of geo.groups) {
        const part = sliceGeometry(geo, gr.start, gr.count);
        const cc = gr.materialIndex === 0 ? roof : wall;
        const cols = new Float32Array(part.attributes.position.count * 3);
        for (let k = 0; k < cols.length; k += 3) { cols[k] = cc.r; cols[k + 1] = cc.g; cols[k + 2] = cc.b; }
        part.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        if (gr.materialIndex === 0) {
          // teja orientada como el edificio; azoteas grandes, lisas
          const uv = part.attributes.uv, ps = part.attributes.position;
          for (let k = 0; k < uv.count; k++) {
            const dx = ps.getX(k) - RR.cx, dz = ps.getZ(k) - RR.cz;
            if (tiled) uv.setXY(k, (dx * RR.ux + dz * RR.uz) / 2, (dx * RR.vx + dz * RR.vz) / 2);
            else uv.setXY(k, 0, -1000);
          }
          roofGeos.push(part);
        }
        else {
          // Ventanas: una cada 3 m en horizontal y en vertical (sin ventanas en casetas bajas)
          // u: metros a lo largo de la pared en módulos de 3,2 m (+ semilla del edificio); v: plantas enteras
          const uv = part.attributes.uv, ps = part.attributes.position;
          const floors = Math.max(1, Math.round(height / 3.0));
          const seed = 1000 * (1 + Math.floor(hash(Math.round(cz), Math.round(cx)) * 40));
          // Las plantas se cuentan desde el suelo que hay junto a cada esquina de la pared (más la acera), no desde
          // el punto más bajo del edificio: en cuesta, puertas, cocheras y ventanas nunca quedan bajo el suelo
          const top = base + height, gcache = new Map();
          const groundOf = (k) => {
            const x = ps.getX(k), z = ps.getZ(k), key = Math.round(x * 10) * 1e6 + Math.round(z * 10);
            let g = gcache.get(key);
            if (g === undefined) {
              // lo más alto alrededor de la esquina (a 1,5 m hacia fuera): terreno, acera o calle pegada a la fachada
              g = -Infinity;
              for (const [ox, oz] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) g = Math.max(g, this.surfaceAt(x + ox, z + oz));
              g = g - h0 + 0.25;
              gcache.set(key, g);
            }
            return g;
          };
          // Regla de las fachadas en cuesta fuerte (cualquier ruta): si entre las dos esquinas de un paño de pared el
          // suelo cambia más de un 8 % (borde de un tajo, calle muy empinada), las plantas se cuentan para todo el paño
          // desde la esquina alta. Así las ventanas quedan horizontales y debajo se ve un zócalo liso; antes cada
          // esquina contaba desde su suelo y las filas de ventanas salían torcidas en diagonal.
          const gq = new Float32Array(uv.count);
          for (let k = 0; k < uv.count; k += 6) {
            const n6 = Math.min(6, uv.count - k);
            let lo = Infinity, hi = -Infinity, len = 0;
            for (let j = 0; j < n6; j++) { const g = groundOf(k + j); gq[k + j] = g; lo = Math.min(lo, g); hi = Math.max(hi, g); len = Math.max(len, Math.hypot(ps.getX(k + j) - ps.getX(k), ps.getZ(k + j) - ps.getZ(k))); }
            if (hi - lo > 0.3 + 0.08 * len) for (let j = 0; j < n6; j++) gq[k + j] = hi;
          }
          for (let k = 0; k < uv.count; k++) {
            const g = gq[k];
            const fl = Math.max(1, Math.round((top - g) / 3.0));
            const v = look.plain || height < 4 || top - g < 2.6 ? -1 : ((ps.getY(k) - g) / (top - g)) * fl;
            uv.setXY(k, uv.getX(k) / 3.2 + seed, Math.min(fl - 1e-3, v));
          }
          if (this.relief !== false && !this.mobile) facadeRelief(this, relief, part, wall);
          wallGeos.push(part);
        }
      }
      geo.dispose();
    }
    { const g = relief.geometry(); if (g) { const rm = new THREE.Mesh(g, this.mat.solid); rm.userData.relief = true; group.add(rm); } }
    if (wallGeos.length) { c.walls = new THREE.Mesh(mergeGeometries(wallGeos), this.mat.walls); group.add(c.walls); }
    if (roofGeos.length) group.add(new THREE.Mesh(mergeGeometries(roofGeos), this.mat.roofs));
    for (const g of [...wallGeos, ...roofGeos]) g.dispose();

    // --- Árboles: en bosques, parques y huertos de este trozo ---
    const trees = [];
    const X0 = cX0, Z0 = cZ0, X1 = cX1, Z1 = cZ1;
    for (const a of areas) {
      const spacing = a.cls === 'wood' ? 8 : a.cls === 'park' ? 13 : a.cls === 'orchard' ? 7.5 : a.cls === 'wetland' ? 16 : a.cls === 'scrub' ? 9 : a.cls === 'grass' ? 30 : 0;
      if (!spacing) continue;
      const x0 = Math.max(a.x0, X0), x1 = Math.min(a.x1, X1), z0 = Math.max(a.z0, Z0), z1 = Math.min(a.z1, Z1);
      if (x0 >= x1 || z0 >= z1) continue;
      for (let x = Math.ceil(x0 / spacing) * spacing; x < x1; x += spacing) {
        for (let z = Math.ceil(z0 / spacing) * spacing; z < z1; z += spacing) {
          const r1 = hash(x * 7, z * 13), r2 = hash(z * 11, x * 3);
          const jit = a.cls === 'orchard' ? 0.8 : spacing * 0.45;
          const px = x + (r1 - 0.5) * jit, pz = z + (r2 - 0.5) * jit;
          if (!inPoly(a.rings, px, pz)) continue;
          const q = this.nearestRoute(px, pz, 7);
          if (q || this._nearPath(px, pz, 4)) continue;
          const kind = a.cls === 'orchard' ? 1 : a.cls === 'scrub' || (a.cls === 'wood' && r2 < 0.2) ? 2 : 0;
          trees.push([px, pz, a.cls === 'orchard' ? 0.55 + r1 * 0.2 : 0.85 + r1 * 0.5, r2, kind]);
          if (trees.length > 2600) break;
        }
      }
    }
    // Campo: olivos en filas en los olivares y árboles sueltos en el resto, lejos de calles y caminos
    const busy = new Set();
    const mark = (x, z) => busy.add(Math.floor(x / 6) * 100000 + Math.floor(z / 6));
    for (const rd of sub.roads) { const d = densify(rd.pts, 3); for (let k = 0; k < d.length; k += 2) for (const ox of [-6, 0, 6]) for (const oz of [-6, 0, 6]) mark(d[k] + ox, d[k + 1] + oz); }
    for (const wv of sub.water) { const d = densify(wv.pts, 3); for (let k = 0; k < d.length; k += 2) mark(d[k], d[k + 1]); }
    const free = (x, z) => !busy.has(Math.floor(x / 6) * 100000 + Math.floor(z / 6));
    const ruralAt = (x, z) => {
      const i = Math.round(((x - X0) / (X1 - X0)) * N), j = Math.round(((z - Z0) / (Z1 - Z0)) * N);
      return i >= 0 && j >= 0 && i <= N && j <= N && rural[j * (N + 1) + i] === 1;
    };
    for (let x = Math.ceil(X0 / 8) * 8; x < X1; x += 8) for (let z = Math.ceil(Z0 / 8) * 8; z < Z1; z += 8) {
      if (trees.length > 3400 || !ruralAt(x, z) || !free(x, z)) continue;
      const f = fieldOf(x, z), r = hash(x * 5, z * 9);
      const olive = f === 3;
      if (!olive && r > 0.13) continue; // árboles y matorrales sueltos
      if (this.nearestRoute(x, z, 7) || this._nearPath(x, z, 4)) continue;
      const kind = olive ? 1 : r < 0.06 ? 0 : 2;
      trees.push([x + (olive ? 0 : (r - 0.5) * 6), z + (olive ? 0 : (hash(z, x * 3) - 0.5) * 6), olive ? 0.5 + r * 0.15 : 0.8 + r * 6, hash(z, x), kind]);
    }
    // Cultivos leñosos del SIGPAC: olivos, frutales y viñas en filas, solo en los recintos con ese uso declarado, con
    // las filas paralelas al lado más largo de la parcela (como se plantan). Nunca en la trayectoria ni en caminos.
    const CROP = { olivar: [7, 7, 1], frutal: [5.5, 5.5, 0], vina: [3.2, 2.2, 2] };
    let vines = 0;
    for (const a of areas) {
      const cs = a.cls === 'parcel' && CROP[a.use];
      if (!cs) continue;
      const x0 = Math.max(a.x0, X0), x1 = Math.min(a.x1, X1), z0 = Math.max(a.z0, Z0), z1 = Math.min(a.z1, Z1);
      if (x0 >= x1 || z0 >= z1) continue;
      const [su, sw, kind] = cs, co = Math.cos(a.ang), si = Math.sin(a.ang);
      let u0 = Infinity, u1 = -Infinity, w0 = Infinity, w1 = -Infinity;
      for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) {
        const u = cx * co + cz * si, w = -cx * si + cz * co;
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); w0 = Math.min(w0, w); w1 = Math.max(w1, w);
      }
      for (let w = Math.ceil(w0 / sw) * sw; w < w1; w += sw) for (let u = Math.ceil(u0 / su) * su; u < u1; u += su) {
        if (kind === 2 ? vines > 2500 : trees.length > 3400) break;
        const x = u * co - w * si, z = u * si + w * co;
        if (x < x0 || x >= x1 || z < z0 || z >= z1 || !inPoly(a.rings, x, z) || !free(x, z)) continue;
        // solo a la vista de la ruta (como los árboles de la ortofoto): más lejos no se distinguen y cuestan
        if (!this.nearestRoute(x, z, 150) || this.nearestRoute(x, z, 7) || this._nearPath(x, z, 4)) continue;
        const r = hash(x * 5, z * 9);
        if (r < 0.03) continue; // alguna marra
        trees.push([x, z, kind === 1 ? 0.5 + r * 0.15 : kind === 2 ? 0.45 + r * 0.1 : 0.5 + r * 0.2, hash(z, x), kind]);
        if (kind === 2) vines++;
      }
    }
    // Árboles sueltos e hileras de árboles del mapa (natural=tree / tree_row), donde están; nunca en la trayectoria
    {
      // tampoco encima de una calzada del mapa: el árbol mapeado suele estar en la acera, pero el GPS de quien lo
      // mapeó o el ancho de la calle lo pueden dejar sobre el asfalto
      const onRoad = (x, z) => sub.roads.some((rd) => {
        if (rd.sub === 'footway' || rd.sub === 'pedestrian' || rd.cls === 'path') return false;
        const hw = (rd.cls === 'rail' ? 3 : ROADS[rd.cls]?.[0] ?? 4) / 2 + 1, p = rd.pts;
        for (let k = 0; k + 3 < p.length; k += 2) {
          const ex = p[k + 2] - p[k], ez = p[k + 3] - p[k + 1];
          const t = Math.max(0, Math.min(1, ((x - p[k]) * ex + (z - p[k + 1]) * ez) / (ex * ex + ez * ez || 1)));
          if (Math.hypot(p[k] + ex * t - x, p[k + 1] + ez * t - z) < hw) return true;
        }
        return false;
      });
      const put = (x, z) => {
        if (x < X0 || x >= X1 || z < Z0 || z >= Z1 || trees.length > 3700 || this._nearPath(x, z, 3.5) || onRoad(x, z)) return;
        const r = hash(x * 3, z * 7);
        trees.push([x, z, 0.8 + r * 0.5, hash(z, x), 0]);
        mark(x, z);
      };
      for (const [x, z] of this.osm?.trees || []) put(x, z);
      for (const ln of this.osm?.lines || []) {
        if (ln.kind !== 'row') continue;
        const d = densify(ln.pts.flat(), 7);
        for (let k = 0; k < d.length; k += 2) put(d[k], d[k + 1]);
      }
    }
    // Lindes: árboles y matorrales a los lados de caminos y pistas de campo
    for (const rd of sub.roads) {
      if (rd.cls !== 'track' && rd.cls !== 'path' && rd.cls !== 'minor') continue;
      const d = densify(rd.pts, 9);
      for (let k = 2; k < d.length && trees.length < 3600; k += 2) {
        const dx = d[k] - d[k - 2], dz = d[k + 1] - d[k - 1], L = Math.hypot(dx, dz) || 1;
        for (const side of [-1, 1]) {
          const r = hash(Math.round(d[k] * 3) + side, Math.round(d[k + 1] * 3));
          if (r > 0.42) continue;
          const off = 4.5 + r * 4;
          const x = d[k] - (dz / L) * off * side, z = d[k + 1] + (dx / L) * off * side;
          if (!ruralAt(x, z) || this.nearestRoute(x, z, 6) || this._nearPath(x, z, 4)) continue;
          trees.push([x, z, 0.7 + r, hash(z, x), r < 0.18 ? 0 : 2]);
        }
      }
    }
    // Regla 2: árboles donde la ortofoto muestra copas (olivos en sus filas, encinas sueltas, arboledas de ribera),
    // en el campo junto a la ruta que el mapa no marca como bosque o parque. Celdas de 4 m: árbol si al menos 4 de
    // 9 muestras (cada 1,3 m) son copa verde oscura.
    if (this.ortho) {
      const treed = (x, z) => areas.some((a) => (a.cls === 'wood' || a.cls === 'park' || a.cls === 'orchard' || a.cls === 'scrub' || (a.cls === 'parcel' && CROP[a.use])) && x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1 && inPoly(a.rings, x, z));
      const orthoRural = (x, z) => {
        const i = Math.round(((x - X0) / (X1 - X0)) * N), j = Math.round(((z - Z0) / (Z1 - Z0)) * N);
        return i >= 0 && j >= 0 && i <= N && j <= N && rural[j * (N + 1) + i] === 2;
      };
      for (let x = Math.ceil(X0 / 4) * 4; x < X1; x += 4) for (let z = Math.ceil(Z0 / 4) * 4; z < Z1; z += 4) {
        if (trees.length > 3800) break;
        if (!orthoRural(x, z) || !free(x, z) || !this.nearestRoute(x, z, 150)) continue;
        let cnt = 0, sx = 0, sz = 0;
        for (const a of [-1.3, 0, 1.3]) for (const b of [-1.3, 0, 1.3]) {
          const [la, lo] = this.ll(x + a, z + b);
          if (this.ortho.tree(la, lo)) { cnt++; sx += a; sz += b; }
        }
        if (cnt < 4) continue;
        const px = x + sx / cnt, pz = z + sz / cnt;
        if (this.nearestRoute(px, pz, 6) || this._nearPath(px, pz, 4) || treed(px, pz)) continue;
        trees.push([px, pz, cnt >= 8 ? 1 + hash(px, pz) * 0.5 : 0.55 + cnt * 0.04, hash(pz, px), cnt >= 8 ? 0 : 1]);
      }
    }
    if (trees.length) {
      const trunk = new THREE.InstancedMesh(this.treeGeo.trunk, this.mat.trunk, trees.length);
      const crown = new THREE.InstancedMesh(this.treeGeo.crown, this.mat.crown, trees.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
      const greens = ['#4f8f3e', '#5d9e45', '#6aa84f', '#477f38', '#76a85a'].map(C);
      const olives = ['#7f9466', '#8a9c6c', '#76895f'].map(C);
      const bushes = ['#6f8f45', '#7d9a4e', '#5f7f3d'].map(C);
      trees.forEach(([x, z, sc, r, kind], k) => {
        const olive = kind === 1, bush = kind === 2;
        const y = this.surfaceAt(x, z) - h0;
        m.compose(p.set(x, y, z), q.identity(), bush ? s.set(0.3, 0.3, 0.3) : s.set(sc, (olive ? 1.6 : 2.6) * sc, sc));
        trunk.setMatrixAt(k, m);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r * 6.28);
        if (bush) m.compose(p.set(x, y + 0.5 * sc, z), q, s.set(1.4 * sc, 0.9 * sc, 1.4 * sc));
        else if (olive) m.compose(p.set(x, y + 2.4 * sc, z), q, s.set(3.0 * sc, 2.0 * sc, 3.0 * sc));
        else m.compose(p.set(x, y + 3.6 * sc, z), q, s.set(2.3 * sc, 2.6 * sc, 2.3 * sc));
        crown.setMatrixAt(k, m);
        const pal = bush ? bushes : olive ? olives : greens;
        crown.setColorAt(k, pal[Math.floor(r * pal.length)]);
      });
      trunk.computeBoundingSphere(); crown.computeBoundingSphere();
      group.add(trunk, crown);
    }

    // --- Farolas y bancos (solo en ciudad) ---
    if (urban && this.props.lamp) {
      const lamps = [], benches = [];
      const bb = sub.buildings.map((q) => { const r0 = q.rings[0]; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let k = 0; k < r0.length; k += 2) { x0 = Math.min(x0, r0[k]); x1 = Math.max(x1, r0[k]); z0 = Math.min(z0, r0[k + 1]); z1 = Math.max(z1, r0[k + 1]); } return [x0, x1, z0, z1, q]; });
      // Regla: ninguna farola ni banco sobre una calzada (de esta calle o de otra que se cruce, rotondas incluidas)
      const segs = [];
      for (const rd of sub.roads) {
        if (rd.cls === 'rail' || rd.sub === 'footway' || rd.sub === 'steps') continue;
        const hw = (rd.sub === 'pedestrian' ? 4.5 : rd.sub === 'cycleway' ? 1.1 : (ROADS[rd.cls]?.[0] ?? 4) / 2) + 0.4;
        for (let k = 0; k + 3 < rd.pts.length; k += 2) segs.push(rd.pts[k], rd.pts[k + 1], rd.pts[k + 2], rd.pts[k + 3], hw);
      }
      const onAnyRoad = (x, z) => {
        for (let k = 0; k < segs.length; k += 5) {
          const ax = segs[k], az = segs[k + 1], bx = segs[k + 2] - ax, bz = segs[k + 3] - az, hw = segs[k + 4];
          if (Math.min(ax, ax + bx) - hw > x || Math.max(ax, ax + bx) + hw < x || Math.min(az, az + bz) - hw > z || Math.max(az, az + bz) + hw < z) continue;
          const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)));
          if (Math.hypot(x - ax - bx * t, z - az - bz * t) < hw) return true;
        }
        return false;
      };
      const inBuilding = (x, z) => bb.some(([x0, x1, z0, z1, q]) => x > x0 - 0.5 && x < x1 + 0.5 && z > z0 - 0.5 && z < z1 + 0.5 && inPoly(q.rings, x, z));
      for (const rd of sub.roads) {
        const street = ['minor', 'tertiary', 'secondary', 'primary'].includes(rd.cls) && !rd.sub && !rd.bridge;
        const ped = rd.sub === 'pedestrian';
        if (!street && !ped) continue;
        if (this._cobbled(rd)) continue; // en el camino empedrado no hay farolas
        const w = ped ? 9 : ROADS[rd.cls][0];
        const d = densify(rd.pts, ped ? 15 : 12);
        for (let k = 2, n = 0; k < d.length; k += 2, n++) {
          if (n % 2) continue;
          const dx = d[k] - d[k - 2], dz = d[k + 1] - d[k - 1], L = Math.hypot(dx, dz) || 1;
          const side = (n / 2) % 2 ? 1 : -1, off = ped ? w / 2 - 0.6 : w / 2 + 1.2;
          const x = d[k] - (dz / L) * off * side, z = d[k + 1] + (dx / L) * off * side;
          if (!inChunk(x, z) || inBuilding(x, z) || this._nearPath(x, z, 2.5) || onAnyRoad(x, z)) continue;
          if (ped && n % 4 === 2) benches.push([x, z, Math.atan2(dx, dz) + (side > 0 ? Math.PI / 2 : -Math.PI / 2)]);
          else lamps.push([x, z]);
        }
      }
      const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), p4 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
      const inst = (geo, list) => {
        if (!list.length || !geo) return;
        const im = new THREE.InstancedMesh(geo, this.mat.prop, list.length);
        list.forEach(([x, z, a], k) => { m4.compose(p4.set(x, this.surfaceAt(x, z) - h0 + 0.15, z), q4.setFromAxisAngle(up, a || 0), one); im.setMatrixAt(k, m4); });
        im.computeBoundingSphere(); group.add(im);
      };
      inst(this.props.lamp, lamps.slice(0, 400));
      inst(this.props.bench, benches.slice(0, 200));
      this._lampGlow(group, lamps.slice(0, 400), h0);
    }

    if (this.planet) this._planetRocks(group, cX0, cZ0, cX1, cZ1);
    this.scene.add(group);
    c.group = group;
    // superficies sobre las que se rueda (para colocar al ciclista sobre lo que se ve)
    const gm = new Set([this.mat.terrain, this.mat.area, this.mat.route, this.mat.walk, this.mat.road, this.mat.solid]);
    c.ground = group.children.filter((o) => o.isMesh && gm.has(o.material));
    for (const o of c.ground) o.geometry.computeBoundingBox();
    if (this.groundY) this.groundY.fill(NaN);
    this._gcache?.clear();
  }

  // ---------- Ciclista ----------
  async loadRider(kind) {
    const set = riderSet(kind);
    if (this.riderKind === kind && this.rider && this.p?.key === set.key) return;
    this.riderKind = kind;
    this.p = set;
    try {
      let gltf;
      for (let attempt = 1; ; attempt++) { // reintentos: en redes móviles la primera descarga a veces falla
        try { gltf = await new GLTFLoader().loadAsync(this.p.url); break; }
        catch (e) { if (attempt >= 3) throw e; await new Promise((r) => setTimeout(r, 1000 * attempt)); }
      }
      if (this.riderKind !== kind) return;
      if (this.rider) this.riderGroup.remove(this.rider);
      this.rider = gltf.scene;
      this.nodes = {};
      this.rider.traverse((o) => {
        if (o.name) this.nodes[o.name] = o;
        if (o.isMesh) {
          o.frustumCulled = false; // malla con esqueleto: su caja no sigue a la pose
          if (o.material) o.material.envMapIntensity = 0.35;
        }
      });
      // Animación de una vuelta de biela: el instante se elige según el ángulo de la biela
      this.mixer = null; this.sitAct = this.standAct = this.ttAct = null; this.standW = 0;
      if (gltf.animations.length) { // una pista por objeto (esqueleto, bielas, pedales): todas a la vez
        this.mixer = new THREE.AnimationMixer(this.rider);
        let t0 = Infinity, t1 = 0;
        for (const clip of gltf.animations) {
          const act = this.mixer.clipAction(clip); act.play();
          if (clip.tracks.some((t) => t.name.startsWith('pelvis.'))) this.sitAct = act;
          for (const tr of clip.tracks) { t0 = Math.min(t0, tr.times[0]); t1 = Math.max(t1, tr.times[tr.times.length - 1]); }
        }
        this.clipT0 = Number.isFinite(t0) ? t0 : 0;
        this.clipLen = Math.max(1e-3, t1 - this.clipT0);
        // pedaleo de pie (subidas duras y arreones): solo esqueleto, se mezcla con el de sentado
        if (this.p.standUrl) {
          new GLTFLoader().loadAsync(this.p.standUrl).then((st) => {
            if (this.riderKind !== kind || !this.mixer || !st.animations[0]) return;
            this.standAct = this.mixer.clipAction(st.animations[0]);
            this.standAct.play(); this.standAct.setEffectiveWeight(0);
            this._pose();
          }).catch((e) => console.warn('Sin pedaleo de pie', e));
        }
      }
      // bici de contrarreloj (acoples): postura acoplada en vez del pedaleo sentado normal
      if (this.p.ttUrl && this.mixer && kind === 'carretera' && ITEM[equipped().bici_carretera]?.colors?.tt === true) {
        new GLTFLoader().loadAsync(this.p.ttUrl).then((tt) => {
          if (this.riderKind !== kind || !this.mixer || !tt.animations[0]) return;
          this.ttAct = this.mixer.clipAction(tt.animations[0]);
          this.ttAct.play();
          this._pose();
        }).catch((e) => console.warn('Sin postura de contrarreloj', e));
      }
      await applyKit(this.rider, equipped(), kind).catch((e) => console.warn('Equipación de la tienda', e));
      if (this.riderKind !== kind) return;
      this.riderGroup.add(this.rider);
      this.crank = this.wheel = 0;
      this._pose();
    } catch (e) {
      console.warn('No se pudo cargar el ciclista', e);
      this.riderKind = null;
    }
  }

  _pose() {
    if (!this.p || !this.rider) return;
    for (const w of ['wheel_rear', 'wheel_front']) { const n = this.nodes[w]; if (n) n.rotation.x = this.wheel; }
    if (this.mixer) {
      const f = ((this.crank % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (2 * Math.PI);
      const sw = this.standAct ? this.standW : 0;
      this.standAct?.setEffectiveWeight(sw);
      this.sitAct?.setEffectiveWeight(this.ttAct ? 0 : 1 - sw);
      this.ttAct?.setEffectiveWeight(1 - sw);
      this.mixer.setTime(this.clipT0 + f * this.clipLen * 0.9999);
    }
  }

  // Rivales y grupeta (compe.js): equipos con su equipación, y cada fotograma dónde va cada uno
  setPeloton(teams, force) {
    this.peloton?.dispose();
    this.peloton = teams && (teams.length || force) ? new Peloton3D(this, teams, this.riderKind || 'carretera', this.mobile) : null; // force: online, los equipos van llegando
  }
  updatePeloton(list, userD, dt) {
    try { this.peloton?.update(list, userD, dt); } catch (e) { console.warn('Rivales', e); }
  }

  get riderObj() { return { model: this.rider }; } // para la precarga (misma forma que Scene3D)

  // Índice (con decimales) del punto de ruta más cercano a pos
  _index(pos) {
    const [x, z] = this.xz(pos.lat, pos.lon);
    const n = this.route.n;
    let best = this.idx ?? 0, bd = Infinity;
    const scan = (a, b) => {
      for (let i = Math.max(0, a); i < Math.min(n, b); i++) {
        const d = (this.rx[i] - x) ** 2 + (this.rz[i] - z) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
    };
    if (this.idx != null) scan(Math.floor(this.idx) - 40, Math.floor(this.idx) + 40);
    if (bd > 400) scan(0, n); // saltos (visor ±1 km) o primera vez
    let fi = best;
    if (best + 1 < n) {
      const bx = this.rx[best + 1] - this.rx[best], bz = this.rz[best + 1] - this.rz[best];
      const t = ((x - this.rx[best]) * bx + (z - this.rz[best]) * bz) / (bx * bx + bz * bz || 1);
      if (t > 0) fi = best + Math.min(1, t);
      else if (best > 0) {
        const cx = this.rx[best - 1] - this.rx[best], cz = this.rz[best - 1] - this.rz[best];
        const u = ((x - this.rx[best]) * cx + (z - this.rz[best]) * cz) / (cx * cx + cz * cz || 1);
        fi = best - Math.max(0, Math.min(1, u));
      }
    }
    this.idx = fi;
    return { fi, x, z };
  }

  update(pos, ahead, anim, near) {
    if (!this.renderer || !this.route) return;
    const dt = anim?.dt ?? 1 / 30;
    const k = (tau) => 1 - Math.exp(-Math.max(dt, 1 / 120) / tau);
    const { fi, x: x0, z: z0 } = this._index(pos);
    const [ox, oz] = this._snap(fi);
    const x = x0 + ox, z = z0 + oz;
    // altura bajo las dos ruedas (delante y detrás): se toma la más alta, para que ninguna se hunda
    const fb = this._riderY(fi), y0 = this._routeY(fi), bh = this.bikeHeading ?? 0;
    const hx = Math.sin(bh) * 0.55, hz = -Math.cos(bh) * 0.55;
    const yr = Math.max(this._groundXZ(x + hx, z + hz, y0, fb), this._groundXZ(x - hx, z - hz, y0, fb));
    // sube enseguida (nunca hundido) y baja suave
    this._ry = this._ry == null || Math.abs(yr - this._ry) > 3 ? yr : this._ry + (yr - this._ry) * k(yr > this._ry ? 0.03 : 0.12);
    const y = this._ry;
    const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
    const hdg = (p) => Math.atan2((p.lon - pos.lon) * Math.cos((pos.lat * Math.PI) / 180), p.lat - pos.lat);
    const target = hdg(ahead);
    if (this.heading == null) this.heading = target;
    this.heading += wrap(target - this.heading) * k(0.7);
    const n = near && (near.lat !== pos.lat || near.lon !== pos.lon) ? near : ahead;
    const bt = hdg(n);
    if (this.bikeHeading == null) this.bikeHeading = bt;
    this.bikeHeading += wrap(bt - this.bikeHeading) * k(0.25);

    // Ciclista
    // Inclinación en las curvas, como en la realidad: tan(ángulo) = v·ω / g (ω = giro de la bici por segundo)
    const v = anim?.speed ?? 0;
    const w = this._prevBH == null ? 0 : wrap(this.bikeHeading - this._prevBH) / Math.max(dt, 1 / 120);
    this._prevBH = this.bikeHeading;
    const leanT = v > 1.5 && Math.abs(w) < 2 ? Math.max(-0.42, Math.min(0.42, Math.atan((v * w) / 9.81))) : 0;
    this._lean = (this._lean || 0) + (leanT - (this._lean || 0)) * k(0.35);
    const g = this.riderGroup;
    g.position.set(x, y + 0.02, z);
    // De pie: en rampas duras a ratos (más tiempo cuanto más dura) y en los arreones; la bici se mece con cada pedalada
    if (anim) {
      const gr = pos.grade || 0, cad = anim.cadence || 0, ftp = anim.ftp || 250;
      this._standClock = ((this._standClock || 0) + dt) % 50;
      const share = gr >= 12 ? 0.5 : gr >= 8 ? 0.3 : 0;        // parte de cada 50 s que va de pie
      let want = share > 0 && this._standClock < 50 * share;
      if ((anim.power || 0) > 1.6 * ftp && v > 3) want = true;  // arrancada o esprint
      if (cad < 35 || cad > 115 || v < 1) want = false;
      this.standW += ((want ? 1 : 0) - this.standW) * k(0.45);
    }
    const rock = this.standAct ? -STAND_ROCK * Math.sin(this.crank) * this.standW : 0;
    g.rotation.set(-Math.atan((pos.grade || 0) / 100), Math.PI - this.bikeHeading, this._lean + rock, 'YXZ');
    this.shadow.position.set(x, y + 0.05, z);
    this.shadow.rotation.z = -this.bikeHeading;
    if (anim && this.p) {
      this.wheel = (this.wheel + (anim.speed / this.p.wheelR) * dt) % (2 * Math.PI);
      this.crank = coastCrank(this.crank, anim.cadence, dt);
      this._pose();
    }
    this._dust(dt, x, y, z, v, fi);
    this.marker.position.set(x, y + 4, z);
    this.marker.scale.setScalar(Math.max(1.5, this.camRange / 60));
    this._focus = [lon2x(pos.lon) * SUB, lat2y(pos.lat) * SUB];
    this._dist = fi * this.route.step;

    // Cámara
    const cam = this.camera;
    if (this.camMode === 'free') { this.controls.target.set(x, y + 1.2, z); this.controls.update(); return; }
    if (this.camHeading == null) this.camHeading = this.bikeHeading;
    this.camHeading += wrap(this.bikeHeading - this.camHeading) * k(0.5);
    const h = (this.camMode === 'rider' ? this.camHeading : this.heading) + (this.orbit || 0); // orbit: modo rotar del visor
    const p = (-this.camPitch * Math.PI) / 180;
    const fx = Math.sin(h), fz = -Math.cos(h);
    const R = this.camRange;
    const tgt = new THREE.Vector3(x, y + 1.2, z);
    let cx = x - fx * R * Math.cos(p), cz = z - fz * R * Math.cos(p), cy = tgt.y + R * Math.sin(p);
    // Que la cámara no se meta bajo el terreno: se sube lo justo (rápido) y baja despacio
    const ground = this.surfaceAt(cx, cz) - this.h0;
    const need = isNaN(ground) ? 0 : Math.max(0, ground + 1.3 - cy);
    this.camLift += (need - this.camLift) * k(need > this.camLift ? 0.12 : 1.0);
    cy += this.camLift;
    // Que la cámara no se meta dentro de un edificio en calles estrechas: se acerca al ciclista
    if (this.camMode !== 'drone' || R < 40) {
      this._ray = this._ray || new THREE.Raycaster();
      this._dir = this._dir || new THREE.Vector3();
      const dir = this._dir.set(cx - tgt.x, cy - tgt.y, cz - tgt.z), full = dir.length();
      dir.divideScalar(full || 1);
      this._ray.set(tgt, dir); this._ray.far = full + 0.6;
      this._camTick = (this._camTick || 0) + 1;
      if (this._camTick % 3 === 1 || this._camWant == null) { // cada 3 fotogramas basta (ahorra batería en el iPad)
        const walls = [];
        for (const c of this.chunks.values()) { if (c.walls) walls.push(c.walls); if (c.rock) walls.push(c.rock); }
        const hit = walls.length ? this._ray.intersectObjects(walls, false)[0] : null;
        this._camWant = hit ? Math.max(1.2, hit.distance - 0.6) / full : 1;
      }
      const want = this._camWant;
      this.camPull = this.camPull == null ? want : this.camPull + (want - this.camPull) * k(want < this.camPull ? 0.05 : 0.6);
      cx = tgt.x + (cx - tgt.x) * this.camPull; cy = tgt.y + (cy - tgt.y) * this.camPull; cz = tgt.z + (cz - tgt.z) * this.camPull;
    }
    cam.position.set(cx, cy, cz);
    if (this.aimDeg) tgt.y += Math.hypot(cx - tgt.x, cz - tgt.z) * Math.tan((this.aimDeg * Math.PI) / 180); // visor: levantar la vista (sitios con algo en alto)
    cam.lookAt(tgt);
    this.sky.position.copy(cam.position);
    if (this.pSky) for (const o of [this.pSky, this.pStars, this.pEarth]) o?.position.copy(cam.position);
  }

  // ---------- Dibujado y carga ----------
  scoutAhead() { return this.mobile ? (this.ctxLost ? 700 : 1000) : 1500; }
  preloadKm() { return this.mobile ? 0.8 : 1.2; }

  _manage(distance) {
    const need = this._needed(distance - 250, distance + this.scoutAhead());
    this._ensure(need);
    // Se liberan los trozos que ya quedan lejos (detrás o fuera de la franja)
    const keep = this._needed(distance - 500, distance + this.scoutAhead() + 300);
    for (const [key, c] of this.chunks) {
      if (!keep.has(key)) { this._disposeChunk(c); this.chunks.delete(key); }
    }
    // Y los datos de las teselas que ya no hacen falta (para que la memoria no crezca en salidas largas)
    const used = new Set([...keep].map((k) => { const [x, y] = k.split(',').map(Number); return Math.floor(x / SUB) + '/' + Math.floor(y / SUB); }));
    for (const [k, t] of this.tiles) if (t.ready && !used.has(k)) this.tiles.delete(k);
    for (const [k, e] of this.routeReady ? this.dems : []) {
      if (e.h === undefined) continue;
      const [x, y] = k.split('/').map(Number);
      let near = false;
      for (let i = -1; i <= 1 && !near; i++) for (let j = -1; j <= 1 && !near; j++) near = used.has(x + i + '/' + (y + j));
      if (!near) this.dems.delete(k);
    }
    // Hasta dónde está todo construido
    let ready = distance;
    for (let d = Math.max(0, distance); d <= Math.min(this.route.total, distance + this.scoutAhead()); d += 60) {
      const s = this._needed(d, d);
      let ok = true;
      for (const key of s) if (!this.chunks.get(key)?.built) { ok = false; break; }
      if (!ok) break;
      ready = d;
    }
    this.scoutD = ready >= this.route.total - 60 ? this.route.total : ready;
    try { this.brand?.manage(distance); } catch (e) { console.warn('Carteles TENAX', e); }
  }

  render(route, distance) {
    if (!this.renderer) return;
    this.frameNo = (this.frameNo || 0) + 1;
    if (route && this.frameNo % 20 === 1) this._manage(distance);
    this._buildSome(this.mobile ? 6 : 10);
    if (distance != null) this._curD = distance;
    if (this.crowds.size) {
      const t = performance.now() / 1000, cp = this.camera.position;
      for (const cr of this.crowds.values()) tickCrowd(cr, t, cp);
    }
    this.brand?.tick(performance.now() / 1000);
    if (this._overview) { this.sky.position.copy(this.camera.position); if (this.pSky) for (const o of [this.pSky, this.pStars, this.pEarth]) o?.position.copy(this.camera.position); }
    if (this.lighting) this.lighting.render(); else this.renderer.render(this.scene, this.camera);
  }

  // Luces y sombras: 'auto', 'basic' o 'high' (js/lighting.js)
  setLighting(mode) {
    if (!this.renderer) return;
    try { (this.lighting ||= new Lighting(this)).setMode(mode); }
    catch (e) { console.warn('Luces avanzadas no disponibles', e); this.lighting = null; }
  }

  resetScout(d) { this.scoutD = d; }

  // Clima (weather.js): cielo, luz, niebla, lluvia y nieve
  applyWeather(w, dt) {
    if (!this.renderer || !this.riderGroup || this.planet) return;
    if (!this.wx) this.wx = new ToonWeather(this);
    this.wx.update(w, dt);
    this._wetGround = (w.wet || 0) + (w.cover || 0);
    // con lluvia el público saca paraguas o ponchos (crowd.js); con margen para que no cambie a cada gota
    const r = w?.cur?.rain || 0;
    if (r > 0.2) setCrowdRain(true); else if (r < 0.08) setCrowdRain(false);
  }

  // Polvo que levantan las ruedas en caminos de tierra (y en Marte y la Luna). 96 motas como mucho, en un solo
  // dibujo: casi nada para el móvil. Con el suelo mojado o nevado no hay polvo.
  _dust(dt, x, y, z, v, fi) {
    const N = 96;
    if (!this._dustPts) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
      geo.setAttribute('aLife', new THREE.BufferAttribute(new Float32Array(N), 1));
      this._dustV = new Float32Array(N * 3); this._dustAge = new Float32Array(N).fill(9); this._dustMax = new Float32Array(N).fill(1);
      this._dustMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { uColor: { value: new THREE.Color('#dcc8a0') }, uPx: { value: this.renderer.getPixelRatio() }, uSz: { value: 1 }, uDrop: { value: 0 } },
        vertexShader: `attribute float aLife; varying float vL; uniform float uPx; uniform float uSz;
          void main(){ vL = aLife; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
            gl_PointSize = (aLife >= 1.0 ? 0.0 : uSz * uPx * (0.7 + 2.6 * aLife) * 260.0 / max(1.0, -mv.z)); }`,
        fragmentShader: `uniform vec3 uColor; uniform float uDrop; varying float vL;
          void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d, d) * 4.0; if (r > 1.0) discard;
            float a = mix((1.0 - r) * (1.0 - vL) * (1.0 - vL) * 0.5, (1.0 - smoothstep(0.55, 1.0, r)) * (1.0 - vL) * 0.85, uDrop);
            gl_FragColor = vec4(uColor, a); }`,
      });
      this._dustPts = new THREE.Points(geo, this._dustMat);
      this._dustPts.frustumCulled = false;
      this.scene.add(this._dustPts);
      this._dustAcc = 0; this._dustI = 0;
    }
    const pl = this.planet, wet = !pl && (this._wetGround || 0) > 0.3;
    // con el suelo mojado, en vez de polvo la rueda trasera echa agua hacia atrás (en cualquier firme)
    this._dustMat.uniforms.uSz.value = wet ? 0.16 : 1; this._dustMat.uniforms.uDrop.value = wet ? 1 : 0;
    this._dustMat.uniforms.uColor.value.set(wet ? '#d9e9f4' : pl ? (pl.id === 'moon' ? '#a9a59c' : '#d29a6c') : '#dcc8a0');
    const dirt = pl || (this.surf?.[fi] === 2);
    const rate = v <= 2.5 ? 0 : wet ? Math.min(90, v * 7) : dirt && (this._wetGround || 0) < 0.15 ? Math.min(48, v * 3.0) * (pl?.id === 'moon' ? 0.6 : 1) : 0;
    const pos = this._dustPts.geometry.attributes.position, life = this._dustPts.geometry.attributes.aLife;
    const bh = this.bikeHeading ?? 0, fx = Math.sin(bh), fz = -Math.cos(bh);
    const g = pl?.id === 'moon' ? 0.3 : pl ? 0.7 : 1.4; // en la Luna el polvo sube y tarda en caer
    const gw = wet ? 9.8 : 0; // el agua cae a plomo (las gotas no flotan como el polvo)
    this._dustAcc += rate * dt;
    while (this._dustAcc >= 1) {
      this._dustAcc--;
      const i = this._dustI = (this._dustI + 1) % N, r1 = Math.random() - 0.5, r2 = Math.random();
      pos.setXYZ(i, x - fx * 0.75 + r1 * 0.3, y + 0.08, z - fz * 0.75 + r1 * 0.3);
      // sale hacia atrás y un poco hacia arriba, más deprisa cuanto más rápido se va
      const sp = wet ? 0.9 + 0.25 * v : 0.25 + 0.12 * v;
      // el agua sale en abanico desde lo alto de la rueda («cola de gallo») y cae enseguida
      if (wet) pos.setXYZ(i, x - fx * 0.9 + r1 * 0.12, y + 0.45 + 0.2 * r2, z - fz * 0.9 + r1 * 0.12);
      this._dustV[i * 3] = -fx * sp * (0.3 + 0.4 * r2) + r1 * (wet ? 0.5 : 0.8);
      this._dustV[i * 3 + 1] = wet ? 1.4 + 1.6 * Math.random() : 0.7 + 1.1 * Math.random();
      this._dustV[i * 3 + 2] = -fz * sp * (0.3 + 0.4 * r2) - r1 * (wet ? 0.5 : 0.8);
      this._dustAge[i] = 0; this._dustMax[i] = wet ? 0.45 + 0.35 * Math.random() : 1.2 + 1.3 * Math.random();
    }
    let any = false;
    for (let i = 0; i < N; i++) {
      const a = this._dustAge[i];
      if (a >= this._dustMax[i]) { if (life.getX(i) < 1) { life.setX(i, 1); any = true; } continue; }
      this._dustAge[i] = a + dt;
      const k = i * 3, drag = Math.exp(-1.6 * dt);
      this._dustV[k] *= drag; this._dustV[k + 2] *= drag; this._dustV[k + 1] = this._dustV[k + 1] * drag - (gw || g * 0.25) * dt;
      pos.setXYZ(i, pos.getX(i) + this._dustV[k] * dt, Math.max(y + 0.05, pos.getY(i) + this._dustV[k + 1] * dt), pos.getZ(i) + this._dustV[k + 2] * dt);
      life.setX(i, Math.min(0.999, (a + dt) / this._dustMax[i])); any = true;
    }
    if (any) { pos.needsUpdate = true; life.needsUpdate = true; }
  }

  preload(route, startDist, km, onProgress) {
    let cancelled = false;
    const done = new Promise((resolve) => {
      let profile = 0;
      this._routeProfile((d, n) => { profile = d / n; });
      const need = this._needed(startDist - 250, startDist + km * 1000);
      this._ensure(need);
      this._focus = [lon2x(route.lon[0]) * SUB, lat2y(route.lat[0]) * SUB];
      const total = need.size;
      const t0 = performance.now();
      const pos = { lat: route.lat[0], lon: route.lon[0], ele: route.ele[0], grade: route.grade[0] };
      const ahead = { lat: route.lat[Math.min(route.n - 1, 4)], lon: route.lon[Math.min(route.n - 1, 4)] };
      const step = () => {
        if (cancelled) return resolve(false);
        this._buildSome(40);
        let built = 0;
        for (const k of need) if (this.chunks.get(k)?.built) built++;
        const tilesOk = [...this.tiles.values()].filter((t) => t.ready).length;
        const frac = 0.4 * profile + 0.6 * (built + tilesOk * 0.5) / (total + this.tiles.size * 0.5);
        onProgress(Math.min(0.99, frac), profile < 1 ? `Leyendo el relieve de toda la ruta: ${Math.round(profile * 100)} %` : built < total ? `Construyendo el recorrido: ${built} de ${total} zonas` : 'Colocando al ciclista…');
        this.update(pos, ahead, { dt: 1 / 30, speed: 0, cadence: 0 }, ahead);
        this.renderer.render(this.scene, this.camera);
        if ((built >= total && this.rider) || performance.now() - t0 > 90000) {
          onProgress(1, 'Listo');
          this.heading = this.bikeHeading = this.camHeading = null;
          this.scoutD = startDist + km * 1000;
          return resolve(true);
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    return { done, cancel: () => { cancelled = true; } };
  }

  flyOverview(route) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < route.n; i += 5) { x0 = Math.min(x0, this.rx[i]); x1 = Math.max(x1, this.rx[i]); z0 = Math.min(z0, this.rz[i]); z1 = Math.max(z1, this.rz[i]); }
    // Vista alta sobre el ciclista (la ruta completa no está construida: solo la franja cercana)
    const p = this.riderGroup.position;
    this.camera.position.set(p.x + 180, p.y + 260, p.z + 180);
    this.camera.lookAt(p);
    this._overview = true;
  }
}

const AX = new THREE.Vector3(1, 0, 0);

function inPoly(rings, x, z) {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i], zi = r[i + 1], xj = r[j], zj = r[j + 1];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
  }
  return inside;
}

function densify(pts, maxSeg) {
  const out = [pts[0], pts[1]];
  for (let k = 2; k < pts.length; k += 2) {
    const ax = pts[k - 2], az = pts[k - 1], bx = pts[k], bz = pts[k + 1];
    const L = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(L / maxSeg));
    for (let s = 1; s <= n; s++) out.push(ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n);
  }
  return out;
}

// Marcas y bordes de la carretera según su tipo (regla general, sin datos nuevos):
//  - autovías y nacionales (motorway, trunk): línea continua en los dos bordes y discontinua entre carriles
//  - carreteras (primary, secondary, tertiary): línea de borde continua y eje discontinuo
//  - calles y caminos asfaltados (minor, service): sin líneas
// En el campo, además, el borde del asfalto gastado (tono irregular en los últimos 40 cm) y una cuneta de hierba más
// oscura junto a la calzada en carreteras y caminos asfaltados. Solo color: no cambia ninguna altura.
// Las líneas de borde se cortan donde llega otra calle (las bocas de los cruces quedan abiertas).
const MARK = { white: C('#f4f1e8'), worn: [C('#8d8a84'), C('#9a968d'), C('#85827c')], ditch: C('#869552') };
function roadMarks(sc, rd, w, urban, roads, lines, area) {
  const cls = rd.cls, hw = w / 2;
  const big = cls === 'motorway' || cls === 'trunk', road = ['primary', 'secondary', 'tertiary'].includes(cls);
  if (!big && !road && cls !== 'minor' && cls !== 'service') return;
  // tramos de las calles del trozo en una rejilla de 10 m (se hace una vez por trozo y sirve para todas sus calles)
  if (!roads._grid) {
    const g = roads._grid = new Map();
    for (const r2 of roads) {
      if (r2.sub || r2.cls === 'path' || r2.cls === 'rail') continue;
      const h2 = (ROADS[r2.cls]?.[0] ?? 4) / 2 + 0.3, p = r2.pts;
      for (let k = 0; k + 3 < p.length; k += 2) {
        const x0 = Math.floor((Math.min(p[k], p[k + 2]) - h2) / 10), x1 = Math.floor((Math.max(p[k], p[k + 2]) + h2) / 10);
        const z0 = Math.floor((Math.min(p[k + 1], p[k + 3]) - h2) / 10), z1 = Math.floor((Math.max(p[k + 1], p[k + 3]) + h2) / 10);
        for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
          const key = i * 100000 + j;
          let a = g.get(key); if (!a) g.set(key, a = []);
          a.push([p[k], p[k + 1], p[k + 2], p[k + 3], h2, r2]);
        }
      }
    }
  }
  const other = (x, z) => {
    for (const [ax, az, bx, bz, h2, r2] of roads._grid.get(Math.floor(x / 10) * 100000 + Math.floor(z / 10)) || []) {
      if (r2 === rd || r2.src === rd.src) continue;
      const ex = bx - ax, ez = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
      if (Math.hypot(ax + ex * t - x, az + ez * t - z) < h2) return true;
    }
    return false;
  };
  const d = densify(rd.pts, 3); // un punto cada 3 m (como la calzada, que va cada 4)
  const n = d.length / 2, nx = new Float32Array(n), nz = new Float32Array(n), acc = new Float32Array(n);
  for (let k = 0; k < n; k++) { // normal en cada punto (media de los dos tramos): los trozos seguidos comparten borde
    const p = Math.max(0, k - 1), q = Math.min(n - 1, k + 1), dx = d[q * 2] - d[p * 2], dz = d[q * 2 + 1] - d[p * 2 + 1], L = Math.hypot(dx, dz) || 1;
    nx[k] = -dz / L; nz[k] = dx / L;
    if (k) acc[k] = acc[k - 1] + Math.hypot(d[k * 2] - d[k * 2 - 2], d[k * 2 + 1] - d[k * 2 - 1]);
  }
  // franja paralela al eje a «off» metros (positivo a la izquierda), de ancho «wd», con trozos de «on» cada «per» m.
  // Las franjas estrechas toman una sola altura en cada punto (la del centro de la franja)
  const stripe = (m, off, wd, dy, color, on, per, cut) => {
    const o0 = off - wd / 2, o1 = off + wd / 2, thin = wd < 0.5;
    const Y = new Float32Array(n * 2).fill(NaN);
    const yAt = (k, side) => {
      const c = k * 2 + (thin ? 0 : side);
      if (isNaN(Y[c])) { const o = thin ? off : side ? o1 : o0; Y[c] = sc.surfaceAt(d[k * 2] + nx[k] * o, d[k * 2 + 1] + nz[k] * o) - sc.h0 + dy; }
      return Y[c];
    };
    for (let k = 1; k < n; k++) {
      if (per && acc[k - 1] % per >= on) continue;
      const a = k - 1, ax = d[a * 2], az = d[a * 2 + 1], bx = d[k * 2], bz = d[k * 2 + 1];
      const mx = (ax + bx) / 2 + (nx[a] + nx[k]) / 2 * off, mz = (az + bz) / 2 + (nz[a] + nz[k]) / 2 * off;
      if (cut && other(mx, mz)) continue;
      if (m === area) {
        if (sc._nearPath(mx, mz, 2.5)) continue; // la cuneta nunca bajo el ciclista
        // ni en un terraplén: si el terreno cae más de 60 cm justo después, no hay cuneta (quedaría una franja de
        // hierba colgada sobre el talud y taparía el desnivel)
        const ux = (nx[a] + nx[k]) / 2, uz = (nz[a] + nz[k]) / 2, sg = Math.sign(off), cx = (ax + bx) / 2, cz = (az + bz) / 2;
        const at = (o) => sc.surfaceAt(cx + ux * o, cz + uz * o);
        const edge = at(sg * (hw + 0.05));
        if (!(at(off) > edge - 0.3 && at(off + sg * (wd / 2 + 1.5)) > edge - 0.6)) continue;
      }
      const col = typeof color === 'function' ? color(acc[a]) : color;
      m.quad([ax + nx[a] * o0, yAt(a, 0), az + nz[a] * o0], [bx + nx[k] * o0, yAt(k, 0), bz + nz[k] * o0],
        [bx + nx[k] * o1, yAt(k, 1), bz + nz[k] * o1], [ax + nx[a] * o1, yAt(a, 1), az + nz[a] * o1], col);
    }
  };
  if (big) {
    for (const sd of [-1, 1]) stripe(lines, sd * (hw - 0.45), 0.15, 0.28, MARK.white, 0, 0, true);
    stripe(lines, 0, 0.15, 0.28, MARK.white, 3, 12, false);
  } else if (road) {
    for (const sd of [-1, 1]) stripe(lines, sd * (hw - 0.35), 0.12, 0.28, MARK.white, 0, 0, true);
    stripe(lines, 0, 0.12, 0.28, MARK.white, 3, 9, false);
  }
  if (urban) return;
  // borde gastado: tono irregular a trozos de 1,5 m
  const worn = (a) => MARK.worn[Math.floor(hash(Math.round(a / 1.5), cls.length * 13 + Math.round(rd.pts[0])) * 3)];
  for (const sd of [-1, 1]) stripe(lines, sd * (hw - 0.12), 0.24, 0.265, worn, 0, 0, true);
  // cuneta: franja de hierba más oscura junto al asfalto (no en autovías, que tienen arcén y bionda)
  if (!big) for (const sd of [-1, 1]) {
    stripe(area, sd * (hw + 0.8), 1.2, 0.1, MARK.ditch, 0, 0, true);
  }
}

// Camino de tierra: arcén de hierba seca, tierra, rodadas más oscuras y (en pistas) hierba en el centro
const DIRT = { verge: C('#aab46c'), dirt: C('#c9a878'), rut: C('#a88660'), mid: C('#b7ad72'), light: C('#d6bb8c') };
function dirtRibbon(sc, m, pts, w, dy, track) {
  const prof = track
    ? [[-1.35, 'verge', -0.08], [-1, 'dirt', 0], [-0.55, 'rut', 0], [-0.25, 'dirt', 0], [0, 'mid', 0.02], [0.25, 'dirt', 0], [0.55, 'rut', 0], [1, 'dirt', 0], [1.35, 'verge', -0.08]]
    : [[-1.3, 'verge', -0.06], [-0.9, 'dirt', 0], [0, 'light', 0], [0.9, 'dirt', 0], [1.3, 'verge', -0.06]];
  const dense = densify(pts, 2.5);
  const tmp = new THREE.Color();
  let prev = null;
  for (let k = 0; k < dense.length; k += 2) {
    const p = k > 0 ? k - 2 : k, q = k + 2 < dense.length ? k + 2 : k;
    let dx = dense[q] - dense[p], dz = dense[q + 1] - dense[p + 1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const py = sc._pathY(dense[k], dense[k + 1], w / 2 + 0.5); // regla del perfil: por donde pasa el ciclista
    const row = prof.map(([t, c, o]) => {
      const x = dense[k] - dz * (t * w) / 2, z = dense[k + 1] + dx * (t * w) / 2;
      const col = tmp.copy((sc.planet ? sc._pDirt : DIRT)[c]).offsetHSL(0, 0, (hash(Math.round(x * 4), Math.round(z * 4)) - 0.5) * 0.07).clone();
      return { v: [x, (isNaN(py) ? sc.surfaceAt(x, z) : py) - sc.h0 + dy + o, z], col };
    });
    if (prev) {
      for (let j = 0; j + 1 < row.length; j++) m.quadC(prev[j].v, row[j].v, row[j + 1].v, prev[j + 1].v, prev[j].col, row[j].col, row[j + 1].col, prev[j + 1].col);
      sc._corr?.push(prev[row.length - 2].v, prev[1].v, row[row.length - 2].v, row[1].v);
    }
    prev = row;
  }
}

// Calle peatonal o acera: losas con juntas y bordillo, para que se distinga del asfalto y del suelo
function pavers(sc, m, lines, pts, w, color) {
  const dense = densify(pts, 2);
  const tmp = new THREE.Color(), kerb = new THREE.Color('#efebe3');
  const prof = [-0.5, -0.46, -0.25, 0, 0.25, 0.46, 0.5];
  let prev = null, along = 0;
  for (let k = 0; k < dense.length; k += 2) {
    const p = k > 0 ? k - 2 : k, q = k + 2 < dense.length ? k + 2 : k;
    let dx = dense[q] - dense[p], dz = dense[q + 1] - dense[p + 1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    if (k > 0) along += Math.hypot(dense[k] - dense[k - 2], dense[k + 1] - dense[k - 1]);
    const py = sc._pathY(dense[k], dense[k + 1], w / 2 + 0.5);
    const yc = isNaN(py) ? sc.surfaceAt(dense[k], dense[k + 1]) : py;
    const row = prof.map((t, j) => {
      const x = dense[k] - dz * t * w, z = dense[k + 1] + dx * t * w;
      const lim = 0.3 + 0.12 * Math.abs(t) * w;
      const edge = j === 0 || j === prof.length - 1 || j === 1 || j === prof.length - 2;
      const col = edge && (j === 0 || j === prof.length - 1) ? kerb : tmp.copy(color).offsetHSL(0, 0, ((Math.floor(along / 2) + j) % 2 ? 0.025 : -0.025)).clone();
      return { v: [x, (isNaN(py) ? Math.max(yc - lim, Math.min(yc + lim, sc.surfaceAt(x, z))) : yc) - sc.h0 + 0.2, z], col };
    });
    if (prev) {
      for (let j = 0; j + 1 < row.length; j++) m.quadC(prev[j].v, row[j].v, row[j + 1].v, prev[j + 1].v, row[j].col, row[j].col, row[j].col, row[j].col);
      sc._corr?.push(prev[6].v, prev[0].v, row[6].v, row[0].v);
    }
    prev = row;
  }
}

// Camino empedrado (cantos de piedra): piedras de tonos distintos, borde de tierra y sin bordillo
const COBBLE = ['#9c9484', '#8d8677', '#aaa291', '#7f796c', '#b3ab99', '#958c7a'].map((c) => new THREE.Color(c));
function cobbles(sc, m, pts, w) {
  const dense = densify(pts, 0.8), edge = new THREE.Color('#8f8468');
  const N = 10;
  let prev = null;
  for (let k = 0; k < dense.length; k += 2) {
    const p = k > 0 ? k - 2 : k, q = k + 2 < dense.length ? k + 2 : k;
    let dx = dense[q] - dense[p], dz = dense[q + 1] - dense[p + 1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const py = sc._pathY(dense[k], dense[k + 1], w / 2 + 0.5);
    const yc = isNaN(py) ? sc.surfaceAt(dense[k], dense[k + 1]) : py;
    const row = [];
    for (let j = 0; j <= N; j++) {
      const t = j / N - 0.5, x = dense[k] - dz * t * w, z = dense[k + 1] + dx * t * w, lim = 0.3 + 0.12 * Math.abs(t) * w;
      const col = j === 0 || j === N - 1 ? edge : COBBLE[Math.floor(hash(Math.round(dense[k] * 7) + j * 31, Math.round(dense[k + 1] * 7) - j * 17) * COBBLE.length)];
      row.push({ v: [x, (isNaN(py) ? Math.max(yc - lim, Math.min(yc + lim, sc.surfaceAt(x, z))) : yc) - sc.h0 + 0.2, z], col });
    }
    if (prev) {
      for (let j = 0; j < N; j++) m.quadC(prev[j].v, row[j].v, row[j + 1].v, prev[j + 1].v, row[j].col, row[j].col, row[j].col, row[j].col);
      sc._corr?.push(prev[N].v, prev[0].v, row[N].v, row[0].v);
    }
    prev = row;
  }
}

// Bordillo: un escalón de 12 cm a cada lado de las calles de pueblo, para que se note el desnivel entre la calzada
// y la acera. Regla (cualquier ruta): nunca donde pasa el ciclista (a menos de 1,6 m de su trayectoria) ni dentro
// de otra calle, camino o paso que se cruce.
function kerbs(sc, m, edges, rd, roads) {
  const col = new THREE.Color('#d8d3c9'), top = new THREE.Color('#ebe7df');
  const others = [];
  for (const o of roads) {
    if (o === rd || o.cls === 'rail') continue;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < o.pts.length; k += 2) { x0 = Math.min(x0, o.pts[k]); x1 = Math.max(x1, o.pts[k]); z0 = Math.min(z0, o.pts[k + 1]); z1 = Math.max(z1, o.pts[k + 1]); }
    const hw = (o.sub === 'pedestrian' ? 9 : o.sub ? 2.2 : (ROADS[o.cls]?.[0] || 4)) / 2 + 0.6;
    others.push({ o, hw, x0: x0 - hw, x1: x1 + hw, z0: z0 - hw, z1: z1 + hw });
  }
  const blocked = (x, z) => {
    if (sc._nearPath(x, z, 1.6)) return true;
    for (const q of others) {
      if (x < q.x0 || x > q.x1 || z < q.z0 || z > q.z1) continue;
      const p = q.o.pts;
      for (let k = 0; k + 3 < p.length; k += 2) {
        const bx = p[k + 2] - p[k], bz = p[k + 3] - p[k + 1], L = bx * bx + bz * bz || 1;
        const t = Math.max(0, Math.min(1, ((x - p[k]) * bx + (z - p[k + 1]) * bz) / L));
        if (Math.hypot(x - p[k] - bx * t, z - p[k + 1] - bz * t) < q.hw) return true;
      }
    }
    return false;
  };
  const H = 0.12, W = 0.28;
  for (const [E, O] of [[edges.L, edges.R], [edges.R, edges.L]]) {
    const pts = E.map((p, k) => {
      const dx = p[0] - O[k][0], dz = p[2] - O[k][2], d = Math.hypot(dx, dz) || 1;
      const out = [p[0] + (dx / d) * W, p[1], p[2] + (dz / d) * W];
      return { a: p, b: out, no: blocked(p[0], p[2]) || blocked(out[0], out[2]) };
    });
    for (let k = 0; k + 1 < pts.length; k++) {
      const p = pts[k], q = pts[k + 1];
      if (p.no || q.no) continue;
      const up = (v) => [v[0], v[1] + H, v[2]];
      m.quad(p.a, q.a, up(q.a), up(p.a), col);          // cara que mira a la calzada
      m.quad(up(p.a), up(q.a), up(q.b), up(p.b), top);  // tapa
      m.quad(q.b, p.b, up(p.b), up(q.b), col);          // cara que mira a la acera
    }
  }
}

// Relieve de las fachadas: lo que el atlas trae pintado (toldo de la tienda, balcón, contraventanas, alféizares,
// marco de la puerta, dintel de la cochera) sale de verdad de la pared unos centímetros, y arriba va una cornisa.
// Vale para cualquier edificio de cualquier ruta: se lee de la propia pared (posición y uv ya calculados) y se usa
// el mismo azar que el sombreado para saber qué módulo hay en cada hueco. Solo cerca de la ruta (28 m), nunca en
// paredes pegadas a la trayectoria (menos de 1,6 m) y no en móvil ni tablet (son muchos triángulos).
const RELIEF = (() => {
  const px = (x0, x1, y0, y1, d, hex, kind) => ({ x0: x0 / 256, x1: x1 / 256, y0: 1 - y1 / 240, y1: 1 - y0 / 240, d, c: new THREE.Color(hex), kind });
  return {
    up: [
      [px(75, 182, 176, 184, 0.12, '#e6dfd0'), px(43, 82, 65, 176, 0.06, '#3f7a57'), px(174, 213, 65, 176, 0.06, '#3f7a57')],
      [px(72, 186, 228, 240, 0.5, '#e6dfd0'), px(72, 186, 150, 154, 0.5, '#2b2b30', 'rail'), px(44, 84, 52, 228, 0.06, '#7a4f38'), px(172, 214, 52, 228, 0.06, '#7a4f38')],
      [px(74, 182, 180, 187, 0.14, '#2b2b30'), px(78, 180, 58, 62, 0.12, '#2b2b30')],
      [px(80, 178, 172, 181, 0.12, '#e6dfd0')],
    ],
    ground: [
      [px(66, 85, 35, 200, 0.08, '#d9c79a'), px(171, 190, 35, 200, 0.08, '#d9c79a'), px(66, 190, 35, 56, 0.1, '#d9c79a')],
      [px(78, 180, 164, 170, 0.14, '#2b2b30'), px(78, 180, 48, 52, 0.12, '#2b2b30')],
      [px(20, 236, 24, 60, 0.95, '#2f6b4a', 'awning')],
      [px(25, 232, 44, 57, 0.14, '#f1eee8')],
    ],
  };
})();
function facadeRelief(sc, m, part, wall) {
  const ps = part.attributes.position, uv = part.attributes.uv;
  const cornice = new THREE.Color().copy(wall).lerp(new THREE.Color('#ffffff'), 0.25);
  const band = new THREE.Color().copy(wall).multiplyScalar(0.9);
  for (let i = 0; i + 5 < ps.count; i += 6) {
    // cada trozo de pared son dos triángulos: (0,1,2) y (3,4,5)
    const P = [], T = [];
    for (let k = 0; k < 6; k++) { P.push([ps.getX(i + k), ps.getY(i + k), ps.getZ(i + k)]); T.push([uv.getX(i + k), uv.getY(i + k)]); }
    let u0 = Infinity, u1 = -Infinity, v1 = -Infinity, y1 = -Infinity, mx = 0, mz = 0;
    for (let k = 0; k < 6; k++) { u0 = Math.min(u0, T[k][0]); u1 = Math.max(u1, T[k][0]); v1 = Math.max(v1, T[k][1]); y1 = Math.max(y1, P[k][1]); mx += P[k][0] / 6; mz += P[k][2] / 6; }
    if (u1 - u0 < 0.3) continue;
    if (!sc._nearPath(mx, mz, 28) || sc._nearPath(mx, mz, 1.6)) continue;
    // normal hacia fuera (la de la cara) y dirección a lo largo de la pared
    const e1 = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], e2 = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1], nz = e1[0] * e2[1] - e1[1] * e2[0];
    const nl = Math.hypot(nx, nz); if (nl < 1e-6) continue;
    nx /= nl; nz /= nl;
    // punto de la pared con unas uv dadas (se busca en los dos triángulos)
    const at = (U, V) => {
      for (const o of [0, 3]) {
        const [a, b, c] = [T[o], T[o + 1], T[o + 2]];
        const det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
        if (Math.abs(det) < 1e-9) continue;
        const s = ((U - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (V - a[1])) / det, t = ((b[0] - a[0]) * (V - a[1]) - (U - a[0]) * (b[1] - a[1])) / det;
        if (s < -0.01 || t < -0.01 || s + t > 1.01) continue;
        const A = P[o], B = P[o + 1], Cc = P[o + 2];
        return [A[0] + (B[0] - A[0]) * s + (Cc[0] - A[0]) * t, A[1] + (B[1] - A[1]) * s + (Cc[1] - A[1]) * t, A[2] + (B[2] - A[2]) * s + (Cc[2] - A[2]) * t];
      }
      return null;
    };
    const out = (p, d, dy = 0) => [p[0] + nx * d, p[1] + dy, p[2] + nz * d];
    // caja pegada a la pared entre dos esquinas de abajo (a, b) y dos de arriba (c sobre b, d sobre a), que sale d metros
    const slab = (a, b, c, d, dep, col, dropFront = 0) => {
      const A = out(a, dep, -dropFront), B = out(b, dep, -dropFront), Cc = out(c, dep, -dropFront), D = out(d, dep, -dropFront);
      m.quad(A, B, Cc, D, col); m.quad(d, c, Cc, D, col); m.quad(a, b, B, A, col); m.quad(a, A, D, d, col); m.quad(b, B, Cc, c, col);
    };
    // cornisa arriba, a todo lo largo
    if (v1 > 0) {
      const xs = [P[0], P[1], P[2], P[3], P[4], P[5]].filter((p) => p[1] > y1 - 0.01);
      let a = xs[0], b = xs[0], best = 0;
      for (const p of xs) for (const q of xs) { const d = Math.hypot(p[0] - q[0], p[2] - q[2]); if (d > best) { best = d; a = p; b = q; } }
      if (best > 0.5) slab([a[0], a[1] - 0.22, a[2]], [b[0], b[1] - 0.22, b[2]], b, a, 0.2, cornice);
    }
    if (v1 <= 0) continue; // pared lisa (caseta, muro bajo)
    const floors = Math.round(v1 + 0.01);
    for (let n = Math.ceil(u0 - 0.02); n + 1 <= u1 + 0.02; n++) {
      const seed = Math.floor(n / 1000);
      const hb = hash(seed, 7), hc = hash(n, seed);
      for (let f = 0; f < floors; f++) {
        const col = f === 0 ? (hc < 0.32 ? 0 : hc < 0.78 ? 1 : hc < 0.9 ? 2 : 3) : (hc < 0.7 ? Math.floor(hb * 4) : Math.floor(hc * 4));
        for (const e of (f === 0 ? RELIEF.ground : RELIEF.up)[col]) {
          const a = at(n + e.x0, f + e.y0), b = at(n + e.x1, f + e.y0), c = at(n + e.x1, f + Math.min(0.999, e.y1)), d = at(n + e.x0, f + Math.min(0.999, e.y1));
          if (!a || !b || !c || !d) continue;
          // el orden a→b sigue la u; si la pared se recorre al revés, se cambia para que las caras miren hacia fuera
          const flip = ((b[0] - a[0]) * nz - (b[2] - a[2]) * nx) < 0;
          const [A, B, Cc, D] = flip ? [b, a, d, c] : [a, b, c, d];
          if (e.kind === 'awning') {
            // toldo: lona inclinada que sale casi un metro de la pared, con faldón blanco y sus dos costados
            const B1 = out(A, e.d), B2 = out(B, e.d), F1 = out(A, e.d, -0.18), F2 = out(B, e.d, -0.18);
            m.quad(D, Cc, B2, B1, e.c); m.quad(B1, B2, F2, F1, new THREE.Color('#f1eee8'));
            m.quad(D, B1, B1, A, e.c); m.quad(Cc, B2, B2, B, e.c);
          } else if (e.kind === 'rail') {
            // barandilla del balcón: pasamanos y barrotes al frente y a los costados
            slab(A, B, Cc, D, e.d, e.c);
            const base = f + RELIEF.up[1][0].y1;
            for (let j = 0; j <= 6; j++) {
              const U = n + e.x0 + (e.x1 - e.x0) * j / 6, p0 = at(U, base), p1 = at(U, f + e.y0);
              if (!p0 || !p1) continue;
              const w = 0.02, tx = -nz * w, tz = nx * w;
              const q0 = out(p0, e.d - 0.02), q1 = out(p1, e.d - 0.02);
              m.quad([q0[0] - tx, q0[1], q0[2] - tz], [q0[0] + tx, q0[1], q0[2] + tz], [q1[0] + tx, q1[1], q1[2] + tz], [q1[0] - tx, q1[1], q1[2] - tz], e.c);
              if (j === 0 || j === 6) m.quad(p0, q0, q1, p1, e.c);
            }
          } else slab(A, B, Cc, D, e.d, e.c);
        }
      }
    }
    // imposta entre plantas (la línea pintada del atlas), que sobresale 5 cm
    for (let f = 1; f < floors; f++) {
      const a = at(u0 + 0.001, f), b = at(u1 - 0.001, f), c = at(u1 - 0.001, f + 0.03), d = at(u0 + 0.001, f + 0.03);
      if (!a || !b || !c || !d) continue;
      slab(a, b, c, d, 0.05, band);
    }
  }
}

// Puente de piedra con un gran arco central y arcos menores a los lados. L y R: bordes del tablero.
function stoneBridge(sc, m, L, R, sp) {
  const n = L.length; if (n < 3) return;
  const stone = new THREE.Color('#bfa985'), dark = new THREE.Color('#8f7b5c'), tmp = new THREE.Color();
  const sAt = [0]; for (let k = 1; k < n; k++) sAt.push(sAt[k - 1] + Math.hypot(L[k][0] - L[k - 1][0], L[k][2] - L[k - 1][2]));
  const S = sAt[n - 1];
  const top = (k) => (L[k][1] + R[k][1]) / 2 - 0.1;
  // arcos: uno central (55 % del vano) y, si cabe, dos más pequeños a cada lado
  const arches = [{ c: S / 2, hw: S * 0.275, rise: 1 }];
  const side = (S * 0.45 - 4) / 2;
  if (side > 6) for (const sgn of [-1, 1]) { const hw = Math.min(7, side / 2 - 1); arches.push({ c: S / 2 + sgn * (S * 0.275 + 2 + hw), hw, rise: 0.8 }); }
  const archY = (s, yTop, ground) => {
    let y = -Infinity;
    for (const a of arches) {
      const u = (s - a.c) / a.hw; if (Math.abs(u) >= 1) continue;
      const crown = yTop - 4, spring = Math.max(ground, crown - Math.max(a.hw * 1.6, (yTop - ground) * 0.75 * a.rise));
      y = Math.max(y, spring + (crown - spring) * Math.sqrt(1 - u * u));
    }
    return y;
  };
  const off = (P, Q, f) => [P[0] + (P[0] - Q[0]) * f, P[1], P[2] + (P[2] - Q[2]) * f];
  const bottoms = [];
  for (let k = 0; k < n; k++) {
    const yt = top(k);
    const gL = sc.surfaceAt(L[k][0], L[k][2]) - sc.h0, gR = sc.surfaceAt(R[k][0], R[k][2]) - sc.h0, g = Math.min(gL, gR) - 1;
    const ay = archY(sAt[k], yt, g);
    bottoms.push(Math.max(g, ay));
  }
  for (let k = 0; k + 1 < n; k++) {
    const shade = (hash(k, 7) - 0.5) * 0.06;
    const col = tmp.copy(stone).offsetHSL(0, 0, shade).clone();
    // muros laterales (un poco más anchos que el tablero) desde el arco o el suelo hasta el tablero
    for (const [A, Bv] of [[L, R], [R, L]]) {
      const a0 = off(A[k], Bv[k], 0.06), a1 = off(A[k + 1], Bv[k + 1], 0.06);
      const p0 = [a0[0], bottoms[k], a0[2]], p1 = [a1[0], bottoms[k + 1], a1[2]], q0 = [a0[0], top(k), a0[2]], q1 = [a1[0], top(k + 1), a1[2]];
      m.quad(p1, p0, q0, q1, col); m.quad(p0, p1, q1, q0, col); // por las dos caras
    }
    // intradós: superficie bajo el arco o base del muro
    const l0 = off(L[k], R[k], 0.06), l1 = off(L[k + 1], R[k + 1], 0.06), r0 = off(R[k], L[k], 0.06), r1 = off(R[k + 1], L[k + 1], 0.06);
    const u = (P, y) => [P[0], y, P[2]];
    m.quad(u(l0, bottoms[k]), u(r0, bottoms[k]), u(r1, bottoms[k + 1]), u(l1, bottoms[k + 1]), dark);
    m.quad(u(l1, bottoms[k + 1]), u(r1, bottoms[k + 1]), u(r0, bottoms[k]), u(l0, bottoms[k]), dark);
  }
  // remates en los extremos
  for (const k of [0, n - 1]) {
    const l = off(L[k], R[k], 0.06), r = off(R[k], L[k], 0.06);
    m.quad([l[0], bottoms[k], l[2]], [r[0], bottoms[k], r[2]], [r[0], top(k), r[2]], [l[0], top(k), l[2]], stone);
    m.quad([r[0], bottoms[k], r[2]], [l[0], bottoms[k], l[2]], [l[0], top(k), l[2]], [r[0], top(k), r[2]], stone);
  }
}

function box(m, cx, cz, y0, y1, s, color) {
  const a = [cx - s, y0, cz - s], b = [cx + s, y0, cz - s], c = [cx + s, y0, cz + s], d = [cx - s, y0, cz + s];
  const A = [cx - s, y1, cz - s], B = [cx + s, y1, cz - s], Cc = [cx + s, y1, cz + s], D = [cx - s, y1, cz + s];
  m.quad(a, b, B, A, color); m.quad(b, c, Cc, B, color); m.quad(c, d, D, Cc, color); m.quad(d, a, A, D, color);
}

// Copia de un rango de vértices de una geometría no indexada
function sliceGeometry(geo, start, count) {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const a = geo.attributes[name];
    if (!a) continue;
    g.setAttribute(name, new THREE.BufferAttribute(a.array.slice(start * a.itemSize, (start + count) * a.itemSize), a.itemSize));
  }
  return g;
}

// ---------- PNG del relieve, descodificado sin canvas ----------
async function decodePng(buf) {
  const b = new Uint8Array(buf), dv = new DataView(buf);
  let p = 8, w = 0, hgt = 0, depth = 8, type = 2;
  const parts = [];
  while (p < b.length) {
    const len = dv.getUint32(p), t = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
    if (t === 'IHDR') { w = dv.getUint32(p + 8); hgt = dv.getUint32(p + 12); depth = b[p + 16]; type = b[p + 17]; }
    else if (t === 'IDAT') parts.push(b.subarray(p + 8, p + 8 + len));
    else if (t === 'IEND') break;
    p += 12 + len;
  }
  if (depth !== 8 || (type !== 2 && type !== 6)) throw new Error('PNG de relieve no admitido');
  const ch = type === 6 ? 4 : 3;
  const raw = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const stride = w * ch, out = new Uint8Array(stride * hgt);
  for (let y = 0; y < hgt; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? out[dst + x - ch] : 0, up = y ? out[dst - stride + x] : 0, c = x >= ch && y ? out[dst - stride + x - ch] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const pp = a + up - c, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      out[dst + x] = v & 255;
    }
  }
  return { data: out, ch };
}

// Quita píxeles sueltos que se salen de sus vecinos (errores del modelo de relieve)
function despike(h) {
  const out = new Float32Array(h);
  const nb = new Float32Array(8);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const v = h[y * 256 + x];
    // Comprobación rápida: casi todos los píxeles se parecen a sus vecinos y se saltan
    const l = h[y * 256 + Math.max(0, x - 1)], r = h[y * 256 + Math.min(255, x + 1)], u = h[Math.max(0, y - 1) * 256 + x], d = h[Math.min(255, y + 1) * 256 + x];
    if (Math.abs(v - Math.min(l, r, u, d)) <= 25 || Math.abs(v - Math.max(l, r, u, d)) <= 25) {
      if (v >= Math.min(l, r, u, d) - 25 && v <= Math.max(l, r, u, d) + 25) continue;
    }
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < 256 && yy < 256) nb[n++] = h[yy * 256 + xx];
    }
    const arr = Array.from(nb.subarray(0, n)).sort((a, b) => a - b);
    const med = arr[n >> 1];
    if (Math.abs(h[y * 256 + x] - med) > 25) out[y * 256 + x] = med;
  }
  return out;
}


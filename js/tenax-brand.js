// Publicidad de TENAX en las rutas del modo cartoon: arco hinchable en la salida y en la meta (con la línea pintada en
// el suelo) y, de vez en cuando por el recorrido, carteles y banderas TENAX junto a la carretera. Vale para cualquier
// ruta: todo se coloca fuera de la calzada (con su anchura real del mapa), no se mete en edificios ni en otra pasada
// de la propia ruta, y se apoya en el suelo que haya en cada pata. Se crea al acercarse y se quita al dejarlo atrás.
import * as THREE from 'three';
import { makeFeed, tickPeople } from './feed.js?v=217';
import { RoadFans } from './fans.js?v=217';
import { crowdTick } from './crowd.js?v=217';
import { BRANDS } from './shop-brands.js?v=217';

const OLIVE = '#4b5320', OLIVE_D = '#353b16', ORANGE = '#ff6a13', WHITE = '#f6f6f2', INK = '#17181b';
const WORD = BRANDS.find((b) => b.id === 'tenax')?.word;
const SHIELD = [
  ['M50 4 90 22v34c0 22-17 35-40 42C27 91 10 78 10 56V22Z', OLIVE],
  ['M28 30h44v11H56v38H44V41H28Z', WHITE],
  ['M14 62 86 50v9L18 72Z', ORANGE],
];
const FONT = (px, w = 800) => `${w} ${px}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;

// ---------------------------------------------------------------- dibujo (canvas)
function word(g, cx, cy, h, color) { // logotipo TENAX centrado en (cx, cy) con alto h
  if (!WORD) { g.fillStyle = color; g.font = FONT(h * 1.25); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('TENAX', cx, cy); return h * 3.9; }
  const k = h / WORD.h, w = WORD.w * k;
  g.save(); g.translate(cx - w / 2, cy - h / 2); g.scale(k, k); g.fillStyle = color; g.fill(new Path2D(WORD.d)); g.restore();
  return w;
}
function shield(g, cx, cy, h, ring) { // escudo de TENAX (100×100) centrado
  const k = h / 100;
  g.save(); g.translate(cx - 50 * k, cy - 50 * k); g.scale(k, k);
  if (ring) { g.lineWidth = 10; g.strokeStyle = ring; g.stroke(new Path2D(SHIELD[0][0])); }
  for (const [d, c] of SHIELD) { g.fillStyle = c; g.fill(new Path2D(d)); }
  g.restore();
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
// lona del arco: TENAX grande, debajo SALIDA / META en una franja naranja
function archBanner(label) {
  return canvasTex(2048, 512, (g, W, H) => {
    g.fillStyle = OLIVE; g.fillRect(0, 0, W, H);
    g.fillStyle = OLIVE_D; g.fillRect(0, 0, W, 18); g.fillRect(0, H - 18, W, 18);
    g.fillStyle = ORANGE; g.fillRect(0, H * 0.64, W, H * 0.3);
    shield(g, W * 0.12, H * 0.36, H * 0.5, WHITE);
    shield(g, W * 0.88, H * 0.36, H * 0.5, WHITE);
    word(g, W / 2, H * 0.34, H * 0.4, WHITE);
    g.fillStyle = WHITE; g.font = FONT(H * 0.24); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(label, W / 2, H * 0.795);
  });
}
// tela del tubo hinchable: verde con costuras y TENAX a lo largo de cada pata (por delante y por detrás)
function tubeSkin(L, legL) {
  return canvasTex(4096, 256, (g, W, H) => {
    g.fillStyle = OLIVE; g.fillRect(0, 0, W, H);
    // franjas naranjas a lo largo del tubo (por los lados)
    g.fillStyle = ORANGE; g.fillRect(0, H * 0.0, W, H * 0.06); g.fillRect(0, H * 0.47, W, H * 0.06); g.fillRect(0, H * 0.94, W, H * 0.06);
    const k = W / L; // píxeles por metro de tubo
    for (const v of [0.25, 0.75]) { // delante y detrás
      for (const u0 of [legL * 0.5, L - legL * 0.5]) {
        g.save(); g.translate(u0 * k, v * H);
        word(g, 0, 0, H * 0.28, WHITE);
        g.restore();
      }
    }
  });
}
function boardTex(front) {
  return canvasTex(1536, 576, (g, W, H) => {
    g.fillStyle = WHITE; g.fillRect(0, 0, W, H);
    g.fillStyle = OLIVE; g.fillRect(0, 0, W, H * 0.72);
    g.fillStyle = ORANGE; g.fillRect(0, H * 0.72, W, H * 0.06);
    shield(g, H * 0.42, H * 0.36, H * 0.56, WHITE);
    const x0 = H * 0.8;
    word(g, x0 + (W - x0 - 60) / 2, H * 0.3, H * 0.28, WHITE);
    g.fillStyle = WHITE; g.font = FONT(H * 0.13, 700); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('I N D O O R', x0 + (W - x0 - 60) / 2, H * 0.56);
    g.fillStyle = INK; g.font = FONT(H * 0.13, 700);
    g.fillText(front, W / 2, H * 0.885);
  });
}
function flagTex() {
  return canvasTex(256, 1024, (g, W, H) => {
    g.fillStyle = OLIVE; g.fillRect(0, 0, W, H);
    g.fillStyle = ORANGE; g.fillRect(0, 0, W * 0.12, H);
    g.fillStyle = WHITE; g.fillRect(W * 0.12, 0, W * 0.03, H);
    shield(g, W * 0.56, H * 0.17, W * 0.62, WHITE);
    g.save(); g.translate(W * 0.58, H * 0.6); g.rotate(-Math.PI / 2);
    word(g, 0, 0, W * 0.4, WHITE);
    g.restore();
  });
}

// ---------------------------------------------------------------- piezas 3D
const cache = {};
const mat = (k, make) => cache[k] || (cache[k] = make());

// Tubo hinchable a lo largo de pts (en el plano XY), con «cámaras» (se estrecha en cada costura)
function puffyTube(pts, r0, map) {
  const segs = [0];
  for (let i = 1; i < pts.length; i++) segs.push(segs[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const L = segs[segs.length - 1], R = 20, pos = [], uv = [], idx = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const t = new THREE.Vector3().subVectors(b, a).normalize();
    const n = new THREE.Vector3(t.y, -t.x, 0); // en el plano del arco, hacia fuera
    const ch = 1.35; // largo de cada cámara (m)
    const r = r0 * (0.9 + 0.1 * Math.sqrt(Math.abs(Math.sin((Math.PI * segs[i]) / ch))));
    for (let j = 0; j <= R; j++) {
      const th = (j / R) * Math.PI * 2;
      pos.push(pts[i].x + n.x * Math.cos(th) * r, pts[i].y + n.y * Math.cos(th) * r, Math.sin(th) * r);
      uv.push(segs[i] / L, j / R);
    }
  }
  for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < R; j++) {
    const a = i * (R + 1) + j, b = a + 1, c = a + R + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return { mesh: new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: 0.55 })), L };
}

// Arco hinchable. S = media luz (m, del centro a cada pata), yl / yr = suelo bajo cada pata respecto al centro.
// Mira hacia -z (la cara que ve quien llega) y +z.
export function makeArch(label, S, yl = 0, yr = 0) {
  const H = 6.2, R = 1.6, r0 = 0.72, g = new THREE.Group();
  const pts = [];
  const legL = H - R - Math.min(yl, yr);
  const add = (x, y) => pts.push(new THREE.Vector3(x, y, 0));
  for (let y = yl - 0.4; y < H - R; y += 0.12) add(-S, y);
  for (let k = 0; k <= 14; k++) { const a = Math.PI - (k / 14) * (Math.PI / 2); add(-S + R + Math.cos(a) * R, H - R + Math.sin(a) * R); }
  for (let x = -S + R + 0.12; x < S - R; x += 0.12) add(x, H);
  for (let k = 0; k <= 14; k++) { const a = Math.PI / 2 - (k / 14) * (Math.PI / 2); add(S - R + Math.cos(a) * R, H - R + Math.sin(a) * R); }
  for (let y = H - R - 0.12; y >= yr - 0.4; y -= 0.12) add(S, y);
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += pts[i].distanceTo(pts[i - 1]);
  const tube = puffyTube(pts, r0, tubeSkin(L, legL));
  g.add(tube.mesh);
  // lona colgada bajo el tubo de arriba, con la misma imagen por las dos caras
  const bw = Math.min(2 * S - 2.2, 11), bh = Math.min(1.6, bw * 0.25);
  const tex = mat('arch_' + label, () => archBanner(label));
  const bm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 });
  const side = new THREE.MeshStandardMaterial({ color: OLIVE_D, roughness: 0.8 });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.16), [side, side, side, side, bm, bm]);
  banner.position.set(0, H - r0 - bh / 2 + 0.12, 0);
  g.add(banner);
  // lastres negros al pie de cada pata
  const ballast = mat('ballast', () => new THREE.MeshStandardMaterial({ color: 0x1d1e21, roughness: 0.9 }));
  for (const [x, y] of [[-S, yl], [S, yr]]) {
    for (const z of [-0.85, 0.85]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.32, 0.55), ballast);
      b.position.set(x, y + 0.16, z); g.add(b);
    }
  }
  return g;
}

// Línea en el suelo (meta: a cuadros; salida: blanca) siguiendo el suelo: ys = alturas a lo ancho (de -S a S)
export function makeLine(finish, S, ys, depth = 0.9) {
  const tex = mat(finish ? 'chk' : 'startline', () => canvasTex(512, 64, (g, W, H) => {
    if (finish) {
      const n = 32, q = W / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? INK : WHITE; g.fillRect(i * q, j * (H / 4), q, H / 4); }
    } else { g.fillStyle = WHITE; g.fillRect(0, 0, W, H); }
  }));
  tex.wrapS = THREE.RepeatWrapping;
  const N = ys.length - 1, pos = [], uv = [], idx = [];
  const rep = Math.max(1, Math.round((2 * S) / 3));
  for (let i = 0; i <= N; i++) {
    const x = -S + (2 * S * i) / N;
    pos.push(x, ys[i] + 0.05, -depth / 2, x, ys[i] + 0.05, depth / 2);
    uv.push((i / N) * rep, 0, (i / N) * rep, 1);
    if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.renderOrder = 2;
  return m;
}

// Valla publicitaria de dos patas. Cara delantera hacia -z.
export function makeBoard(text) {
  const g = new THREE.Group();
  const tex = mat('board_' + text, () => boardTex(text));
  const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
  const edge = mat('board_edge', () => new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.7 }));
  const p = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.28, 0.08), [edge, edge, edge, edge, face, face]);
  p.position.y = 1.55; g.add(p);
  for (const x of [-1.35, 1.35]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.4, 0.1), edge);
    leg.position.set(x, 0.7, 0.06); g.add(leg);
  }
  g.scale.setScalar(1.35); // bien visible desde la carretera (4,6 × 1,7 m)
  return g;
}

// Bandera de vela (tipo «feather»), unos 3,3 m. La tela mira hacia ±z.
export function makeFlag() {
  const g = new THREE.Group();
  const pole = mat('pole', () => new THREE.MeshStandardMaterial({ color: 0xb9bcc2, roughness: 0.4, metalness: 0.5 }));
  const sh = new THREE.Shape();
  sh.moveTo(0, 0.35); sh.lineTo(0, 3.25);
  sh.bezierCurveTo(0.35, 3.3, 0.75, 3.1, 0.82, 2.6);
  sh.lineTo(0.78, 0.55); sh.quadraticCurveTo(0.6, 0.38, 0.0, 0.35);
  const geo = new THREE.ShapeGeometry(sh, 16);
  const P = geo.attributes.position, U = geo.attributes.uv;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i);
    U.setXY(i, x / 0.82, (y - 0.35) / 2.95);
    P.setZ(i, Math.sin((x / 0.82) * Math.PI) * 0.08); // la tela hace algo de bolsa
  }
  geo.computeVertexNormals();
  const cloth = mat('flag', () => new THREE.MeshStandardMaterial({ map: flagTex(), roughness: 0.75, side: THREE.DoubleSide }));
  g.add(new THREE.Mesh(geo, cloth));
  const pts = [[0, 0, 0], [0, 3.0, 0], [0.12, 3.28, 0], [0.5, 3.24, 0], [0.82, 2.6, 0]].map((p) => new THREE.Vector3(...p));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.018, 6), pole));
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.08, 16), mat('ballast', () => new THREE.MeshStandardMaterial({ color: 0x1d1e21, roughness: 0.9 })));
  base.position.y = 0.04; g.add(base);
  return g;
}

// ---------------------------------------------------------------- colocación en la ruta
const ROAD_W = { motorway: 12, trunk: 10, primary: 8, secondary: 7, tertiary: 6, minor: 5, service: 3.6, busway: 5, track: 3, path: 1.7, raceway: 6 };

export class TenaxBrand {
  constructor(sc) {
    this.sc = sc;
    this.items = [];
    this.live = new Map();
    this.people = new Map();
    const { route } = sc, T = route.total;
    if (!T || T < 300) return;
    this.items.push({ d: Math.min(18, T * 0.1), kind: 'start' });
    this.items.push({ d: Math.max(T - 12, T * 0.9), kind: 'finish' });
    // carteles cada 2,5-4 km (siempre los mismos en la misma ruta), alternando vallas y banderas
    let d = 1300, k = 0;
    const rnd = (n) => { const s = Math.sin(n * 12.9898 + T * 0.0013) * 43758.5453; return s - Math.floor(s); };
    while (d < T - 900) {
      this.items.push({ d, kind: k % 2 ? 'flags' : 'board', text: ['ENTRENA EN RUTAS REALES', 'TU RODILLO, EL MUNDO', 'TENAX · CADA KILÓMETRO CUENTA'][k % 3], side: rnd(k) < 0.5 ? 1 : -1 });
      d += 2500 + rnd(k + 7) * 1500; k++;
    }
    if (T > 3000) this.items.push({ d: T - 1000, kind: 'board', text: 'ÚLTIMO KILÓMETRO', side: 1 });
    // banderas junto a la salida y antes de la meta
    this.items.push({ d: Math.min(45, T * 0.15), kind: 'flags', side: 1 });
    this.items.push({ d: Math.min(45, T * 0.15), kind: 'flags', side: -1 });
    if (T > 600) this.items.push({ d: T - 70, kind: 'flags', side: 1 }, { d: T - 70, kind: 'flags', side: -1 });
    // Avituallamientos (solo decorado). Distancias típicas en bici: marchas cicloturistas, uno cada 30-50 km;
    // carreras militares como los 101 km de La Legión, cada 10-15 km para los ciclistas (11 puestos en 101 km).
    const mil = sc.raceType === 'militar', step = mil ? 12000 : 30000;
    const feeds = [];
    for (let f = step; f < T - (mil ? 3000 : 5000); f += step) feeds.push(f);
    if (!feeds.length && T >= (mil ? 8000 : 20000)) feeds.push(T / 2);
    if (sc.planet) feeds.length = 0; // en Marte y en la Luna no hay avituallamientos ni público (sin aire)
    feeds.forEach((f, k) => {
      // que no coincida con un cartel
      for (const it of this.items) if (Math.abs(it.d - f) < 250) f += 400;
      this.items.push({ d: f, kind: 'feed', mil, variant: k, side: k % 2 ? -1 : 1 });
    });
    this.people = new Map();
    this.fans = sc.planet ? null : new RoadFans(sc, this); // público por la carretera (normas en fans.js)
  }

  // movimiento de los voluntarios y soldados (cada fotograma, solo los puestos cercanos)
  tick(t) {
    crowdTick(t);
    const cp = this.sc.camera?.position;
    for (const c of this.people.values()) tickPeople(c, t, cp);
    this.fans?.tick(t);
  }

  dispose() {
    this.fans?.dispose();
    for (const o of this.live.values()) this._drop(o);
    this.live.clear();
  }
  _drop(o) {
    if (!o) return;
    this.sc.scene.remove(o);
    o.userData.people?.dispose?.(); // gente del puesto (crowd.js): sus cuerpos son compartidos, solo suelta lo suyo
    o.traverse((m) => { if (m.geometry && !m.userData.crowd) m.geometry.dispose(); });
  }

  // cada ~20 fotogramas desde SceneCartoon._manage
  manage(distance) {
    const ahead = this.sc.scoutAhead() + 200;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      const dd = it.placedAt ?? it.d;
      const want = dd > distance - 400 && it.d < distance + ahead;
      if (!want) { if (this.live.has(i)) { this._drop(this.live.get(i)); this.live.delete(i); this.people.delete(i); } continue; }
      if (this.live.has(i) || it.skip) continue;
      if (it.kind === 'feed') { const now = performance.now(); if (now < (it.next || 0)) continue; it.next = now + 3000; } // buscar sitio cuesta: cada 3 s
      const o = this._place(it); // null = el suelo aún no está construido (se reintenta)
      if (o) { this.sc.scene.add(o); this.live.set(i, o); if (o.userData.people) this.people.set(i, o.userData.people); }
    }
    this.fans?.manage(distance); // después de los puestos: así ya se sabe dónde quedó cada uno
  }

  // anchura útil de la calzada en el punto i (media anchura, m) y hacia dónde va la ruta
  _frame(fi) {
    const sc = this.sc, n = sc.route.n, i = Math.max(1, Math.min(n - 2, Math.round(fi)));
    const f4 = Math.round(fi * 4);
    const [x, z] = sc._pathXZ(Math.max(0, Math.min((n - 1) * 4, f4)));
    const [ax, az] = sc._pathXZ(Math.max(0, Math.min((n - 1) * 4, f4 - 8)));
    const [bx, bz] = sc._pathXZ(Math.max(0, Math.min((n - 1) * 4, f4 + 8)));
    let dx = bx - ax, dz = bz - az; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const rd = sc._mroad?.get(i);
    const hw = rd ? (rd.sub === 'cycleway' ? 1.1 : rd.sub === 'footway' ? 1 : rd.sub === 'pedestrian' ? 4.5 : (ROAD_W[rd.cls] ?? 4) / 2) : 3;
    const keep = hw >= 3 ? hw * 0.55 : 0;
    return { i, x, z, dx, dz, px: -dz, pz: dx, hw, half: hw + keep, y0: sc._routeY(fi), fb: sc._riderY(fi) };
  }
  _ground(F, x, z) { return this.sc._groundXZ(x, z, F.y0, NaN); }
  // ¿hay una pared o roca entre el centro de la calle y (x, z)? Devuelve la distancia al choque o Infinity
  _wallDist(F, sx) {
    const sc = this.sc, walls = [];
    for (const c of sc.chunks.values()) { if (c.walls) walls.push(c.walls); if (c.rock) walls.push(c.rock); }
    if (!walls.length) return Infinity;
    this._ray ||= new THREE.Raycaster();
    const o = new THREE.Vector3(F.x, F.fb + 1.2, F.z), dir = new THREE.Vector3(F.px * sx, 0, F.pz * sx);
    this._ray.set(o, dir); this._ray.far = 30;
    const h = this._ray.intersectObjects(walls, false)[0];
    return h ? h.distance : Infinity;
  }
  // ¿pasa por aquí otra parte de la ruta (ida y vuelta, cruces)?
  _otherPass(F, x, z, r) {
    return this.sc._passesNear(x, z, r).some((k) => Math.abs(k - F.i) > Math.max(30, 60 / this.sc.route.step));
  }

  _place(it) {
    const sc = this.sc, fi = it.d / sc.route.step, F = this._frame(fi);
    const yaw = Math.atan2(F.dx, F.dz); // eje z local = sentido de la marcha
    if (it.kind === 'start' || it.kind === 'finish') {
      let S = Math.max(4.2, F.half + 1.6);
      // calles estrechas: las patas no se meten en las fachadas
      const wl = this._wallDist(F, -1), wr = this._wallDist(F, 1);
      S = Math.max(F.half + 0.9, Math.min(S, wl - 0.9, wr - 0.9));
      const N = 16, ys = [];
      for (let k = 0; k <= N; k++) {
        const s = -S + (2 * S * k) / N, gy = this._ground(F, F.x + F.px * s, F.z + F.pz * s);
        ys.push(gy);
      }
      if (Number.isNaN(ys[N / 2])) return null; // el suelo aún no está construido: se reintenta luego
      for (let k = N / 2 - 1; k >= 0; k--) if (Number.isNaN(ys[k])) ys[k] = ys[k + 1];
      for (let k = N / 2 + 1; k <= N; k++) if (Number.isNaN(ys[k])) ys[k] = ys[k - 1];
      const base = ys[N / 2];
      const g = new THREE.Group();
      // la pata izquierda (x local -S) va al lado -p
      g.add(makeArch(it.kind === 'start' ? 'SALIDA' : 'META', S, ys[0] - base, ys[N] - base));
      g.add(makeLine(it.kind === 'finish', S, ys.map((y) => y - base), 0.9));
      g.position.set(F.x, base, F.z);
      g.rotation.y = yaw;
      // las patas en el lado correcto: x local = (cos yaw, -sin yaw) en el mundo; el lado -p debe ser x local negativo
      const lx = Math.cos(yaw), lz = -Math.sin(yaw);
      if (lx * F.px + lz * F.pz < 0) g.rotation.y += Math.PI;
      return g;
    }
    if (it.kind === 'feed') return this._placeFeed(it);
    // carteles y banderas: al lado de la calzada; si un lado está ocupado, se prueba el otro
    for (const sx of [it.side || 1, -(it.side || 1)]) {
      const off = F.half + (it.kind === 'board' ? 2.6 : 1.6);
      const wd = this._wallDist(F, sx);
      if (wd < off + 2) continue;
      const x = F.x + F.px * off * sx, z = F.z + F.pz * off * sx;
      if (this._otherPass(F, x, z, off * 0.8)) continue;
      const g = new THREE.Group();
      if (it.kind === 'board') {
        const y = this._ground(F, x, z);
        if (Number.isNaN(y)) return null;
        const b = makeBoard(it.text || 'ENTRENA EN RUTAS REALES');
        b.position.set(x, y, z);
        // mira a quien llega, girada 25° hacia la carretera
        b.rotation.y = yaw + Math.PI + sx * 0.44;
        g.add(b);
      } else {
        for (let k = 0; k < 3; k++) {
          const along = (k - 1) * 3.2, fx = x + F.dx * along, fz = z + F.dz * along;
          const y = this._ground(F, fx, fz);
          if (Number.isNaN(y)) return null;
          const f = makeFlag();
          f.position.set(fx, y, fz);
          f.rotation.y = yaw + Math.PI - sx * 0.5;
          g.add(f);
        }
      }
      return g;
    }
    it.skip = true; // no cabe en ningún lado: se omite
    return null;
  }

  // ---------------- Avituallamientos: normas para que nunca choquen con nada
  // 1. Huella del puesto: 19 m a lo largo (cartel incluido) y 9,5 m hacia fuera (4,5 m en la versión reducida), con
  //    1 m de margen. Dentro no puede haber nada construido: casas, tejados, gradas, monumentos, rocas, muros…
  //    (se comprueba con una rejilla de rayos verticales cada 1,5 m y con rayos desde la calzada).
  // 2. Ni otra pasada de la propia ruta (ida y vuelta, cruces) a menos de 4 m de la huella.
  // 3. Ni puentes ni túneles en ±30 m, y el suelo de la huella casi llano (desnivel ≤ 1,5 m).
  // 4. Lejos de los arcos, vallas y banderas (≥ 60 m).
  // 5. Si el sitio no vale, se prueba el otro lado y luego se desplaza por la ruta (hasta ±800 m, primero hacia
  //    delante); si no cabe el grande se busca sitio para el reducido; si no hay ningún sitio, ese puesto no se pone.
  // Los árboles que queden dentro de la huella se quitan (se despeja el terreno), no cuentan como choque.
  _obstacles() {
    const sc = this.sc, out = [];
    for (const c of sc.chunks.values()) {
      if (!c.group) continue;
      const ground = new Set(c.ground || []);
      const skip = new Set([c.walls, sc.mat?.roofs].filter(Boolean)); // las casas se miran con sus planos (más exacto y rápido)
      for (const o of c.group.children) if ((o.isMesh || o.isInstancedMesh) && !ground.has(o) && !skip.has(o) && !skip.has(o.material)) out.push(o);
    }
    return out;
  }
  // ¿algún edificio del mapa pisa el rectángulo (a, a+e, a+f) con 1 m de margen?
  _buildingIn(ax, az, ex, ez, fx, fz) {
    const le = Math.hypot(ex, ez), lf = Math.hypot(fx, fz);
    const xs = [ax, ax + ex, ax + fx, ax + ex + fx], zs = [az, az + ez, az + fz, az + ez + fz];
    const X0 = Math.min(...xs) - 1, X1 = Math.max(...xs) + 1, Z0 = Math.min(...zs) - 1, Z1 = Math.max(...zs) + 1;
    const inRect = (x, z) => { const px = x - ax, pz = z - az, s = (px * ex + pz * ez) / le, t = (px * fx + pz * fz) / lf; return s > -1 && s < le + 1 && t > -1 && t < lf + 1; };
    const inPoly = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { if ((r[i + 1] > z) !== (r[j + 1] > z) && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; } return c; };
    for (const c of this.sc.chunks.values()) for (const b of c.sub?.buildings || []) {
      const r = b.rings?.[0];
      if (!r) continue;
      if (!b._bb) { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let k = 0; k < r.length; k += 2) { x0 = Math.min(x0, r[k]); x1 = Math.max(x1, r[k]); z0 = Math.min(z0, r[k + 1]); z1 = Math.max(z1, r[k + 1]); } b._bb = [x0, x1, z0, z1]; }
      const [x0, x1, z0, z1] = b._bb;
      if (x1 < X0 || x0 > X1 || z1 < Z0 || z0 > Z1) continue;
      for (let k = 0; k < r.length; k += 2) if (inRect(r[k], r[k + 1])) return true; // una esquina de la casa dentro
      for (let s = -1; s <= le + 1; s += 1) for (let t = -1; t <= lf + 1; t += 1) { // o la huella dentro de la casa
        const x = ax + (ex / le) * s + (fx / lf) * t, z = az + (ez / le) * s + (fz / lf) * t;
        if (inPoly(r, x, z)) return true;
      }
    }
    return false;
  }
  _isTree(o) { const t = this.sc.treeGeo; return o.isInstancedMesh && (o.geometry === t?.trunk || o.geometry === t?.crown); }
  // ¿está libre la huella? Devuelve { ok, pending } (pending = suelo aún sin construir)
  _footFree(F, sx, len0, len1, depth, base, obst) {
    const sc = this.sc, off = F.half + 0.6;
    const ux = F.dx * sx, uz = F.dz * sx, vx = F.px * sx, vz = F.pz * sx;
    const x0 = F.x + vx * off, z0 = F.z + vz * off;
    const W = (lx, lz) => [x0 + ux * lx + vx * lz, z0 + uz * lx + vz * lz];
    this._vray ||= new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0), o = new THREE.Vector3();
    const solid = obst.filter((m) => !this._isTree(m));
    { // casas del mapa (planta exacta)
      const [ax, az] = W(len0, 0), [bx, bz] = W(len1, 0), [cx, cz] = W(len0, depth);
      if (this._buildingIn(ax, az, bx - ax, bz - az, cx - ax, cz - az)) return { ok: false };
    }
    let lo = Infinity, hi = -Infinity;
    for (let lx = len0 - 1; lx <= len1 + 1; lx += 2) {
      for (let lz = 0.3; lz <= depth + 1; lz += 2) {
        const [x, z] = W(lx, lz);
        const g = this._ground(F, x, z);
        if (Number.isNaN(g)) return { ok: false, pending: true };
        lo = Math.min(lo, g); hi = Math.max(hi, g);
        if (!solid.length) continue;
        o.set(x, base + 25, z); this._vray.set(o, down); this._vray.far = 50;
        const h = this._vray.intersectObjects(solid, false)[0];
        if (h && h.point.y > g + 0.25) return { ok: false };
      }
    }
    if (hi - lo > 1.5) return { ok: false }; // demasiado inclinado
    // rayos horizontales desde la calzada (pillan paredes finas que la rejilla podría saltarse)
    for (const lx of [len0, (len0 + len1) / 2, len1]) {
      const [x, z] = W(lx, 0);
      const F2 = { ...F, x: x - vx * off, z: z - vz * off };
      if (this._wallDist(F2, sx) < off + depth + 1) return { ok: false };
    }
    // otra pasada de la ruta cerca de la huella
    for (const lx of [len0, 0, len1]) for (const lz of [0, depth]) {
      const [x, z] = W(lx, lz);
      if (this._otherPass(F, x, z, 4 + 1.5)) return { ok: false };
    }
    return { ok: true, W, ux, uz, vx, vz, x0, z0 };
  }
  _placeFeed(it) {
    const sc = this.sc, n = sc.route.n, T = sc.route.total;
    const others = this.items.filter((o) => o !== it && o.kind !== 'feed').map((o) => o.d);
    const obst = this._obstacles();
    let pending = false;
    const shifts = [0];
    for (let k = 60; k <= 800; k += 60) shifts.push(k, -k);
    for (const compact of [false, true]) {
      const depth = compact ? 4.5 : 9.5;
      for (const sh of shifts) {
        const d = it.d + sh;
        if (d < 300 || d > T - 300 || others.some((o) => Math.abs(o - d) < 60)) continue;
        const fi = d / sc.route.step, i = Math.round(fi);
        let bridge = false;
        const r = Math.ceil(30 / sc.route.step);
        for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r) && !bridge; k++) bridge = !!sc.flag?.[k];
        if (bridge) continue;
        const F = this._frame(fi);
        for (const sx of [it.side, -it.side]) {
          const base0 = this._ground(F, F.x + F.px * sx * (F.half + 2), F.z + F.pz * sx * (F.half + 2));
          if (Number.isNaN(base0)) { pending = true; continue; }
          const f = this._footFree(F, sx, -9.5, 8.5, depth, base0, obst);
          if (f.pending) { pending = true; continue; }
          if (!f.ok) continue;
          const [bx, bz] = f.W(0, 1.5);
          const base = this._ground(F, bx, bz);
          const gy = (lx, lz) => { const [x, z] = f.W(lx, lz); const y = this._ground(F, x, z); return Number.isNaN(y) ? 0 : y - base; };
          const { group, people } = makeFeed(it.mil, it.variant, gy, compact);
          group.position.set(f.x0, base, f.z0);
          group.rotation.y = Math.atan2(-f.uz, f.ux);
          group.userData.people = people;
          this._clearTrees(obst, f.W, -9.5, 8.5, depth);
          it.placedAt = d;
          return group;
        }
      }
      if (pending) return null; // el suelo de algún candidato aún no está: se vuelve a intentar luego
    }
    it.skip = true; // no hay sitio libre en 1,6 km: este puesto no se pone
    return null;
  }
  // quita los árboles que caen dentro de la huella del puesto
  _clearTrees(obst, W, len0, len1, depth) {
    const [ax, az] = W(len0 - 1, -0.5), [bx, bz] = W(len1 + 1, -0.5), [cx, cz] = W(len0 - 1, depth + 1);
    const ex = bx - ax, ez = bz - az, fx = cx - ax, fz = cz - az, le = ex * ex + ez * ez, lf = fx * fx + fz * fz;
    const M = new THREE.Matrix4(), P = new THREE.Vector3(), Z = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const m of obst) {
      if (!this._isTree(m)) continue;
      let changed = false;
      for (let k = 0; k < m.count; k++) {
        m.getMatrixAt(k, M); P.setFromMatrixPosition(M);
        const px = P.x - ax, pz = P.z - az, s = (px * ex + pz * ez) / le, t = (px * fx + pz * fz) / lf;
        if (s >= 0 && s <= 1 && t >= 0 && t <= 1) { m.setMatrixAt(k, Z); changed = true; }
      }
      if (changed) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere?.(); }
    }
  }
}

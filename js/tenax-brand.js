// Publicidad de TENAX en las rutas del modo cartoon: arco hinchable en la salida y en la meta (con la línea pintada en
// el suelo) y, de vez en cuando por el recorrido, carteles y banderas TENAX junto a la carretera. Vale para cualquier
// ruta: todo se coloca fuera de la calzada (con su anchura real del mapa), no se mete en edificios ni en otra pasada
// de la propia ruta, y se apoya en el suelo que haya en cada pata. Se crea al acercarse y se quita al dejarlo atrás.
import * as THREE from 'three';
import { BRANDS } from './shop-brands.js?v=145';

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
  }

  dispose() {
    for (const o of this.live.values()) this._drop(o);
    this.live.clear();
  }
  _drop(o) {
    if (!o) return;
    this.sc.scene.remove(o);
    o.traverse((m) => { if (m.geometry) m.geometry.dispose(); });
  }

  // cada ~20 fotogramas desde SceneCartoon._manage
  manage(distance) {
    const ahead = this.sc.scoutAhead() + 200;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      const want = it.d > distance - 400 && it.d < distance + ahead;
      if (!want) { if (this.live.has(i)) { this._drop(this.live.get(i)); this.live.delete(i); } continue; }
      if (this.live.has(i) || it.skip) continue;
      const o = this._place(it); // null = el suelo aún no está construido (se reintenta)
      if (o) { this.sc.scene.add(o); this.live.set(i, o); }
    }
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
    return { i, x, z, dx, dz, px: -dz, pz: dx, half: hw + keep, y0: sc._routeY(fi), fb: sc._riderY(fi) };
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
}

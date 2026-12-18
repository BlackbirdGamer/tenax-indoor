// Público junto a la carretera (modo cartoon). Normas, iguales para cualquier ruta:
//  1. Ambiente según dónde se está, medido en cada tramo de 50 m: casas del mapa a menos de 70 m y cercanía a
//     una población (ciudad, pueblo, aldea).
//     - Centro de un pueblo (muchas casas): calles enteras llenas de gente (uno de cada tres tramos de 200 m),
//       y en el resto grupos grandes (8-20) y pequeños (2-5).
//     - Calles con pocas casas o el borde del pueblo: grupos pequeños y alguno grande.
//     - Afueras: algún grupo pequeño suelto.
//     - Campo: casi nadie; cada 2 km más o menos una o dos personas paradas animando o andando por el arcén.
//     - Salida y meta: gente a los dos lados (últimos 250 m y primeros 120 m).
//     - En carreras militares, algunos grupos son soldados de uniforme.
//  2. Nadie pisa nunca la calzada ni el camino del ciclista: cada persona queda a más de media calzada + 0,55 m
//     (en la acera, arrimada a la fachada si la calle es estrecha) de CUALQUIER tramo de la ruta (también de las curvas cerradas y de otras pasadas), ni en puentes o túneles.
//     Los que andan van paralelos a la carretera, a distancia fija: nunca la cruzan.
//  3. Nadie dentro de una casa (planta del mapa con 0,4 m de margen) ni en una pista o campo de deporte, ni en un talud o pared (desnivel con la
//     calzada de más de 2,5 m hacia arriba o 1,5 m hacia abajo), ni encima de un puesto de avituallamiento, arco o
//     cartel (esos ya llevan su gente).
// Las personas son InstancedMesh (unas pocas llamadas de dibujo por tramo); solo se animan las que están cerca.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { camo } from './feed.js?v=187';

const BLOCK = 50;
const SHIRTS = ['#d93a32', '#ffffff', '#2f6fd0', '#f2c230', '#2fa35a', '#ff6a13', '#1d1d1d', '#9b4fd1', '#4b5320', '#e85d9a', '#7fc3e8'];
const PANTS = ['#2b2c30', '#3b4a6b', '#6b5a43', '#1d2a44', '#d8d2c0', '#4a4a4a'];
const SKIN = ['#e0b48f', '#c99671', '#a8714d', '#f0c7a4', '#7a4f33'];
const HAIR = ['#2b1e15', '#6b4a2b', '#c9a15a', '#1a1a1a', '#8a8a8a', '#a3542a'];
const hash = (a, b = 0) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul((b | 0) + 1013, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ---------------------------------------------------------------- geometría compartida (persona mirando a -z)
let G = null;
function geos() {
  if (G) return G;
  const leg = (x) => { const g = new THREE.CapsuleGeometry(0.075, 0.62, 3, 8); g.translate(x, 0.46, 0); return g; };
  const shoe = (x) => { const g = new THREE.BoxGeometry(0.13, 0.1, 0.26); g.translate(x, 0.05, -0.04); return g; };
  const torso = new THREE.CapsuleGeometry(0.18, 0.4, 3, 10); torso.scale(1, 1, 0.7); torso.translate(0, 1.12, 0);
  const head = new THREE.SphereGeometry(0.115, 12, 9); head.scale(1, 1.12, 1); head.translate(0, 1.63, 0);
  const neck = new THREE.CylinderGeometry(0.06, 0.06, 0.1, 8); neck.translate(0, 1.47, 0);
  const nose = new THREE.ConeGeometry(0.02, 0.05, 5); nose.rotateX(-Math.PI / 2); nose.translate(0, 1.61, -0.115);
  const hair = new THREE.SphereGeometry(0.12, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.55); hair.rotateX(0.25); hair.translate(0, 1.65, 0.01);
  const eyes = mergeGeometries([0, 1].map((k) => { const g = new THREE.SphereGeometry(0.016, 5, 4); g.translate(k ? 0.04 : -0.04, 1.65, -0.1); return g; }));
  const arm = new THREE.CapsuleGeometry(0.055, 0.5, 3, 8); arm.translate(0, -0.3, 0);
  const hand = new THREE.SphereGeometry(0.05, 7, 5); hand.translate(0, -0.6, 0);
  const strip = (g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k); return g; };
  G = {
    legs: mergeGeometries([leg(-0.1), leg(0.1), shoe(-0.1), shoe(0.1)].map(strip)),
    torso: strip(torso),
    head: mergeGeometries([head, neck, nose].map(strip)),
    hair: strip(hair), eyes: strip(eyes),
    arm: mergeGeometries([arm, hand].map(strip)),
  };
  return G;
}
const MAT = {};
const mat = (k) => MAT[k] ||= (k === 'camo' ? camo(1) : new THREE.MeshLambertMaterial({ color: k === 'eyes' ? '#1d1a18' : '#ffffff' }));

// Un lote de personas: legs, torso, cabeza, pelo/gorra, ojos y brazos (2 por persona)
function makeBatch(list, soldier) {
  const g = geos(), n = list.length, col = new THREE.Color();
  const im = (geo, m, cnt) => { const o = new THREE.InstancedMesh(geo, m, cnt); o.frustumCulled = false; o.matrixAutoUpdate = false; return o; };
  const body = soldier ? mat('camo') : mat('white');
  const parts = { legs: im(g.legs, body, n), torso: im(g.torso, body, n), head: im(g.head, mat('white'), n), hair: im(g.hair, soldier ? mat('camo') : mat('white'), n), eyes: im(g.eyes, mat('eyes'), n), arms: im(g.arm, soldier ? mat('camo') : mat('white'), n * 2) };
  list.forEach((p, k) => {
    if (!soldier) {
      parts.legs.setColorAt(k, col.set(p.pants)); parts.torso.setColorAt(k, col.set(p.shirt)); parts.hair.setColorAt(k, col.set(p.hair));
      parts.arms.setColorAt(2 * k, col.set(p.skin)); parts.arms.setColorAt(2 * k + 1, col.set(p.skin));
    }
    parts.head.setColorAt(k, col.set(p.skin));
  });
  const group = new THREE.Group();
  for (const o of Object.values(parts)) group.add(o);
  const b = { group, parts, list };
  tickBatch(b, 0);
  return b;
}
const M = new THREE.Matrix4(), A = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3();
function tickBatch(b, t) {
  const { parts, list } = b;
  for (let k = 0; k < list.length; k++) {
    const p = list[k], s = p.seed;
    let x = p.x, z = p.z, y = p.y, yaw = p.yaw, ar = 0, al = 0, xr = 0, xl = 0;
    if (p.walk) { // anda por el arcén, siempre paralelo a la carretera
      const w = p.walk, ph = Math.sin(t * w.rate + s), u = ph * w.half;
      x = w.x + w.ux * u; z = w.z + w.uz * u;
      const i = Math.max(0, Math.min(w.ys.length - 1, Math.round((u + w.half) / 2)));
      y = w.ys[i];
      const dir = Math.cos(t * w.rate + s) >= 0 ? 1 : -1; // hacia dónde va
      yaw = Math.atan2(-w.ux * dir, -w.uz * dir);
      const sw = Math.sin(t * 5 + s) * 0.45; xr = sw; xl = -sw;
      y += Math.abs(Math.sin(t * 5 + s)) * 0.03;
    } else if (p.act === 0) { // brazos arriba y saltos
      const w = 0.3 * Math.sin(t * 8 + s); ar = -2.55 - w; al = 2.55 - w;
      y += 0.22 * Math.max(0, Math.sin(t * 6 + s));
    } else if (p.act === 1) { // saluda con un brazo
      ar = -2.5 - 0.45 * Math.sin(t * 7 + s); al = 0.12;
    } else if (p.act === 2) { // aplaude
      xr = xl = 1.15; const c = 0.22 + 0.18 * Math.sin(t * 14 + s); ar = c; al = -c;
    } else { // de pie mirando, se balancea un poco
      al = 0.12; ar = -0.12; xr = xl = 0.05 * Math.sin(t * 1.3 + s);
      yaw += 0.15 * Math.sin(t * 0.4 + s);
    }
    Q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
    M.compose(P.set(x, y, z), Q, S);
    for (const n of ['legs', 'torso', 'head', 'hair', 'eyes']) parts[n].setMatrixAt(k, M);
    for (let a = 0; a < 2; a++) {
      const sx = a ? 1 : -1;
      E.set(a ? xl : xr, 0, a ? al : ar, 'ZXY'); Q.setFromEuler(E);
      A.compose(P.set(sx * 0.23, 1.36, 0), Q, S);
      parts.arms.setMatrixAt(2 * k + a, A.premultiply(M));
    }
  }
  for (const o of Object.values(parts)) o.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------- reparto por la ruta
export class RoadFans {
  constructor(sc, brand) {
    this.sc = sc; this.brand = brand;
    this.T = sc.route?.total || 0;
    this.mil = sc.raceType === 'militar';
    this.live = new Map(); // bloque -> { group, batches, x, z }
    this.next = 0;
  }
  dispose() { for (const b of this.live.values()) this._drop(b); this.live.clear(); }
  _drop(b) { if (b?.group) this.sc.scene.remove(b.group); }

  manage(distance) {
    if (!this.T) return;
    const ahead = Math.min(700, this.sc.scoutAhead() + 100), lo = Math.floor((distance - 200) / BLOCK), hi = Math.floor((distance + ahead) / BLOCK);
    for (const [k, b] of this.live) if (k < lo || k > hi + 2) { this._drop(b); this.live.delete(k); }
    let made = 0;
    for (let k = Math.max(0, lo); k <= hi && made < 3; k++) {
      if (this.live.has(k) || k * BLOCK > this.T) continue;
      const b = this._block(k);
      if (b === null) continue; // suelo aún sin construir: luego
      made++;
      this.live.set(k, b);
      if (b.group) this.sc.scene.add(b.group);
    }
  }
  tick(t) {
    const cp = this.sc.camera?.position;
    if (!cp) return;
    for (const b of this.live.values()) if (b.batches && Math.hypot(b.x - cp.x, b.z - cp.z) < 220) for (const bt of b.batches) tickBatch(bt, t);
  }

  // ---- ambiente del tramo: 0 campo, 1 afueras, 2 calle con casas, 3 centro
  _level(F) {
    let n = 0;
    for (const c of this.sc.chunks.values()) for (const b of c.sub?.buildings || []) {
      const bb = b._bb || this._bb(b);
      if (!bb) continue;
      const cx = (bb[0] + bb[1]) / 2, cz = (bb[2] + bb[3]) / 2;
      if ((cx - F.x) ** 2 + (cz - F.z) ** 2 < 4900) n++;
    }
    let near = false;
    for (const p of this.sc.places?.values() || []) {
      const reach = p.cls === 'city' ? 1500 : p.cls === 'town' ? 700 : p.cls === 'village' ? 350 : p.cls === 'suburb' || p.cls === 'quarter' || p.cls === 'neighbourhood' ? 400 : 150;
      if (Math.hypot(p.x - F.x, p.z - F.z) < reach) { near = true; break; }
    }
    return n >= 14 ? 3 : n >= 5 ? 2 : n >= 1 || near ? 1 : 0;
  }
  _bb(b) {
    const r = b.rings?.[0];
    if (!r) return null;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < r.length; k += 2) { x0 = Math.min(x0, r[k]); x1 = Math.max(x1, r[k]); z0 = Math.min(z0, r[k + 1]); z1 = Math.max(z1, r[k + 1]); }
    return (b._bb = [x0, x1, z0, z1]);
  }

  // Qué grupos hay en el tramo k: lista de { s0, s1 (m dentro del tramo), side, rows, gap, soldier }
  _plan(k, level) {
    const d0 = k * BLOCK, T = this.T, r = (n) => hash(k, n), out = [];
    const grp = (side, size, soldier = false) => { // grupo de 'size' personas, 0,9-1,4 m entre ellas
      const gap = 0.9 + r(20 + side) * 0.5, len = Math.min(BLOCK - 4, (size / (size > 8 ? 2 : 1)) * gap);
      const s0 = 2 + r(30 + side) * (BLOCK - 4 - len);
      out.push({ s0, s1: s0 + len, side, rows: size > 8 ? 2 : 1, gap, soldier });
    };
    const sold = (n) => this.mil && r(n) < 0.2;
    if (d0 + BLOCK > T - 250 || d0 < 120) { // salida y meta: gente a los dos lados
      for (const side of [1, -1]) out.push({ s0: 0, s1: BLOCK, side, rows: d0 + BLOCK > T - 120 ? 2 : 1, gap: 1.1, soldier: false });
      return out;
    }
    if (level === 3) {
      if (hash(Math.floor(k / 4), 7) < 0.33) { // calle entera
        for (const side of [1, -1]) out.push({ s0: 0, s1: BLOCK, side, rows: r(3 + side) < 0.5 ? 2 : 1, gap: 0.85 + r(5 + side) * 0.5, soldier: false });
        return out;
      }
      const side = r(1) < 0.5 ? 1 : -1;
      if (r(2) < 0.6) grp(side, 8 + Math.floor(r(4) * 13), sold(9));
      if (r(6) < 0.5) grp(-side, 2 + Math.floor(r(8) * 4), sold(10));
    } else if (level === 2) {
      const side = r(1) < 0.5 ? 1 : -1;
      if (r(2) < 0.45) grp(side, 2 + Math.floor(r(4) * 4), sold(9));
      if (r(6) < 0.15) grp(-side, 8 + Math.floor(r(8) * 8), sold(10));
    } else if (level === 1) {
      if (r(2) < 0.15) grp(r(1) < 0.5 ? 1 : -1, 2 + Math.floor(r(4) * 3), sold(9));
    } else if (r(2) < 0.025) { // campo: una o dos personas, paradas o andando
      const n = r(3) < 0.6 ? 1 : 2, side = r(1) < 0.5 ? 1 : -1, s0 = 5 + r(4) * 35;
      out.push({ s0, s1: s0 + (n - 1) * 1.1, side, rows: 1, gap: 1.1, soldier: false, walk: r(5) < 0.5, field: true });
    }
    return out;
  }

  // Tramo k: personas colocadas según las normas. null = reintentar luego (suelo sin construir)
  _block(k) {
    const sc = this.sc, br = this.brand, step = sc.route.step, n = sc.route.n, d0 = k * BLOCK;
    const Fm = br._frame(Math.min(n - 1, (d0 + BLOCK / 2) / step));
    if (Number.isNaN(br._ground(Fm, Fm.x, Fm.z))) return null;
    const level = this._level(Fm), plan = this._plan(k, level);
    const out = { x: Fm.x, z: Fm.z, group: null, batches: null };
    if (!plan.length) return out;
    // zonas reservadas: puestos, arcos y carteles
    const busy = br.items.map((it) => [it.placedAt ?? it.d, it.kind === 'feed' ? 25 : 8]);
    // casas cerca del tramo (para no mirar todas en cada persona)
    const houses = [];
    for (const c of sc.chunks.values()) for (const b of c.sub?.buildings || []) {
      const bb = b._bb || this._bb(b);
      if (bb && bb[1] > Fm.x - 90 && bb[0] < Fm.x + 90 && bb[3] > Fm.z - 90 && bb[2] < Fm.z + 90) houses.push(b);
    }
    const fields = [];
    for (const c of sc.chunks.values()) for (const a of c.fields || []) if (a.x1 > Fm.x - 90 && a.x0 < Fm.x + 90 && a.z1 > Fm.z - 90 && a.z0 < Fm.z + 90 && !fields.includes(a)) fields.push(a);
    const inHouse = (x, z) => {
      for (const a of fields) if (x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1 && inPoly(a.rings[0], x, z)) return true; // pista o campo de deporte
      for (const b of houses) {
        const [x0, x1, z0, z1] = b._bb;
        if (x < x0 - 0.4 || x > x1 + 0.4 || z < z0 - 0.4 || z > z1 + 0.4) continue;
        for (const [ox, oz] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]]) if (inPoly(b.rings[0], x + ox, z + oz)) return true;
      }
      return false;
    };
    const civ = [], sol = [];
    let pending = false;
    for (const g of plan) {
      for (let row = 0; row < g.rows; row++) {
        for (let s = g.s0 + (row ? g.gap / 2 : 0); s <= g.s1 + 1e-6; s += g.gap) {
          const d = d0 + s, fi = d / step, i = Math.round(fi);
          if (d < 0 || d > this.T || sc.flag?.[i] || busy.some(([bd, r]) => Math.abs(bd - d) < r)) continue;
          const F = br._frame(fi), seed = k * 977 + s * 13 + row * 5 + g.side;
          const j = (hash(seed | 0, 1) - 0.5) * 0.35;
          // en calles estrechas se arriman a la fachada, pero siempre en la acera (fuera de la calzada)
          let x, z, y, ok = false;
          for (let off = F.half + 1.0 + row * 0.75 + Math.abs(j) + (g.field ? 1.5 : 0); off >= F.hw + 0.6 + row * 0.75; off -= 0.4) {
            x = F.x + F.px * g.side * off + F.dx * j; z = F.z + F.pz * g.side * off + F.dz * j;
            if (inHouse(x, z)) continue;
            y = br._ground(F, x, z);
            if (Number.isNaN(y)) { pending = true; break; }
            if (y - F.fb > 2.5 || F.fb - y > 1.5) break; // talud, pared de roca o desnivel
            ok = this._clearOfRoute(x, z); break;
          }
          if (!ok) continue;
          const h = (m) => hash(seed | 0, m);
          const p = {
            x, z, y, seed: (seed % 97) * 0.37, act: Math.floor(h(2) * 4),
            yaw: Math.atan2(F.px * g.side, F.pz * g.side) + (h(3) - 0.5) * 0.6, // mira hacia la carretera
            shirt: SHIRTS[Math.floor(h(4) * SHIRTS.length)], pants: PANTS[Math.floor(h(5) * PANTS.length)],
            skin: SKIN[Math.floor(h(6) * SKIN.length)], hair: HAIR[Math.floor(h(7) * HAIR.length)],
          };
          if (h(8) < 0.15) p.hair = p.shirt; // gorra del color de la camiseta
          if (g.walk) { // anda por el arcén: tramo de hasta 24 m, comprobado entero
            const half = 12, ys = [];
            let ok = true;
            for (let u = -half; u <= half && ok; u += 2) {
              const wx = x + F.dx * u, wz = z + F.dz * u, wy = br._ground(F, wx, wz);
              if (Number.isNaN(wy) || Math.abs(wy - y) > 1.2 || !this._clearOfRoute(wx, wz) || inHouse(wx, wz)) ok = false; else ys.push(wy);
            }
            if (ok) p.walk = { x, z, ux: F.dx, uz: F.dz, half, ys, rate: 1.2 / half };
          }
          (g.soldier ? sol : civ).push(p);
        }
      }
    }
    if (pending && !civ.length && !sol.length) return null;
    const batches = [];
    if (civ.length) batches.push(makeBatch(civ, false));
    if (sol.length) batches.push(makeBatch(sol, true));
    if (!batches.length) return out;
    const group = new THREE.Group();
    for (const b of batches) group.add(b.group);
    return Object.assign(out, { group, batches });
  }

  // ¿está fuera de la calzada de cualquier tramo de la ruta, con 0,55 m de margen?
  _clearOfRoute(x, z) {
    const sc = this.sc, br = this.brand, n4 = (sc.route.n - 1) * 4;
    for (const k of sc._passesNear(x, z, 16)) {
      const hw = br._frame(k).hw + 0.55;
      let [ax, az] = sc._pathXZ(Math.max(0, (k - 2) * 4));
      for (let f = Math.max(0, (k - 2) * 4) + 1; f <= Math.min(n4, (k + 2) * 4); f++) {
        const [bx, bz] = sc._pathXZ(f), ex = bx - ax, ez = bz - az, L = ex * ex + ez * ez || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / L));
        if (Math.hypot(x - ax - ex * t, z - az - ez * t) < hw) return false;
        ax = bx; az = bz;
      }
    }
    return true;
  }
}

function inPoly(r, x, z) {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > z) !== (r[j + 1] > z) && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  return c;
}

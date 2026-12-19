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
// Las personas tienen el cuerpo del ciclista (MPFB) y movimientos de Mesh2Motion (CC0): ver crowd.js. Un InstancedMesh por
// cuerpo y tramo; la animación la hace la tarjeta gráfica. En el móvil hay la mitad de gente (se salta uno de cada dos).
import * as THREE from 'three';
import { Crowd, loadCrowd, photoCamera } from './crowd.js?v=216';
import { EMBLEMS } from './emblems.js?v=216';

const BLOCK = 50;
const SHIRTS = ['#d93a32', '#ffffff', '#2f6fd0', '#f2c230', '#2fa35a', '#ff6a13', '#1d1d1d', '#9b4fd1', '#4b5320', '#e85d9a', '#7fc3e8'];
const PANTS = ['#2b2c30', '#3b4a6b', '#6b5a43', '#1d2a44', '#d8d2c0', '#4a4a4a'];
const SKIN = ['#e0b48f', '#c99671', '#a8714d', '#f0c7a4', '#7a4f33'];
const HAIR = ['#2b1e15', '#6b4a2b', '#c9a15a', '#1a1a1a', '#8a8a8a', '#a3542a'];
const hash = (a, b = 0) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul((b | 0) + 1013, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ---------------------------------------------------------------- personas (cuerpos y movimientos en crowd.js)
const ACT = ['cheer', 'wave', 'clap', 'idle'];
const WALK_V = 1.1; // m/s
function makeBatch(list, soldier) {
  for (const p of list) {
    p.soldier = soldier;
    p.do = p.photo ? 'photo' : p.walk ? 'walk' : ACT[p.act] || 'idle';
    if (p.walk) p.move = walkMove;
    if (p.photo) { const c = photoCamera(p.star); p.hold = c.cam; p.flash = c.flash; p.flashEvery = 2.5 + (p.seed % 1) * 3; }
  }
  return new Crowd(list);
}
// anda por el arcén a paso constante, de un extremo al otro, siempre paralelo a la carretera
function walkMove(p, t) {
  const w = p.walk, per = (4 * w.half) / WALK_V, ph = (((t + p.seed * 7) / per) % 1 + 1) % 1;
  const go = ph < 0.5, u = go ? -w.half + 4 * w.half * ph : w.half - 4 * w.half * (ph - 0.5);
  p.x = w.x + w.ux * u; p.z = w.z + w.uz * u;
  const i = Math.max(0, Math.min(w.ys.length - 1, Math.round((u + w.half) / 2)));
  p.y = w.ys[i];
  const dir = go ? 1 : -1;
  p.yaw = Math.atan2(-w.ux * dir, -w.uz * dir);
}

// Puesto del fotógrafo emblemático: toldo pequeño de tela (2 × 2 m) y, debajo, una silla plegable de pesca vacía.
// Sin nombre, marca ni rasgos de nadie: solo los objetos, que quien conoce la carrera reconoce.
let _stall = null;
function photoStall() {
  if (!_stall) {
    const L = (c) => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide });
    const pole = L('#c9cdd2'), cloth = L('#5c6b3a'), seat = L('#2f5d8a'), leg = L('#2a2b2e');
    const g = new THREE.Group(), box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
    for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(0.04, 2.0, 0.04, pole, px, 1.0, pz);
    const top = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.45, 4, 1, true), cloth); top.rotation.y = Math.PI / 4; top.position.y = 2.22; g.add(top);
    for (const [w, d, x, z] of [[2.1, 0.03, 0, -1.03], [2.1, 0.03, 0, 1.03], [0.03, 2.1, -1.03, 0], [0.03, 2.1, 1.03, 0]]) box(w, 0.18, d, cloth, x, 1.93, z); // faldón
    // silla de pesca: asiento y respaldo de tela, patas en tijera
    box(0.46, 0.03, 0.4, seat, 0.35, 0.42, 0.3);
    const back = box(0.46, 0.4, 0.03, seat, 0.35, 0.68, 0.5); back.rotation.x = 0.15;
    for (const sx of [-0.21, 0.21]) for (const r of [0.5, -0.5]) { const o = box(0.025, 0.52, 0.025, leg, 0.35 + sx, 0.21, 0.3); o.rotation.x = r; }
    for (const sx of [-0.21, 0.21]) box(0.025, 0.5, 0.025, leg, 0.35 + sx, 0.62, 0.5);
    box(0.3, 0.22, 0.2, leg, -0.45, 0.11, 0.35); // bolsa de las cámaras
    _stall = g;
  }
  return _stall.clone();
}

// ---------------------------------------------------------------- reparto por la ruta
export class RoadFans {
  constructor(sc, brand) {
    this.sc = sc; this.brand = brand;
    this.T = sc.route?.total || 0;
    this.mil = sc.raceType === 'militar';
    this.live = new Map(); // bloque -> { group, batches, x, z }
    this.next = 0;
    this.thin = document.documentElement.classList.contains('m'); // móvil: la mitad de gente
    loadCrowd();
  }
  dispose() { for (const b of this.live.values()) this._drop(b); this.live.clear(); }
  _drop(b) { if (b?.group) this.sc.scene.remove(b.group); for (const c of b?.batches || []) c.dispose(); }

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
    for (const b of this.live.values()) if (b.batches && Math.hypot(b.x - cp.x, b.z - cp.z) < 260) for (const bt of b.batches) bt.update(t, cp);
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
    // Fotógrafos (pedido del CEO: en todas las carreras hay): uno cada 3 km más o menos, uno a la salida de cada puente
    // de más de 25 m (el que fotografía a los ciclistas cruzándolo, como en el Puente Nuevo de Ronda) y dos en la meta.
    for (const x of this._photoSpots()) if (x >= d0 && x < d0 + BLOCK) out.push({ s0: x - d0, s1: x - d0, side: r(40 + Math.round(x)) < 0.5 ? 1 : -1, rows: 1, gap: 1, photo: true, star: this.stars?.get(x) });
    if (r(41) < BLOCK / 3000 && d0 > 300 && d0 < T - 300) out.push({ s0: 5 + r(42) * 40, s1: 0, side: r(43) < 0.5 ? 1 : -1, rows: 1, gap: 1, photo: true });
    if (d0 <= T - 20 && d0 + BLOCK > T - 20) for (const side of [1, -1]) out.push({ s0: T - 20 - d0, s1: T - 20 - d0, side, rows: 1, gap: 1, photo: true, far: 1.5 });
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

  // salidas de los puentes de la ruta (m), donde se pone un fotógrafo
  _photoSpots() {
    if (this.spots) return this.spots;
    const sc = this.sc, f = sc.flag, step = sc.route.step, out = [];
    if (!f) return [];
    for (let i = 0; i < f.length;) {
      if (f[i] !== 1) { i++; continue; }
      let j = i; while (j + 1 < f.length && f[j + 1] === 1) j++;
      if ((j - i + 1) * step > 25) out.push((j + 1) * step + 12);
      i = j + 1;
    }
    // fotógrafos emblemáticos (js/emblems.js): donde la ruta pasa junto al punto apuntado; solo una vez por punto
    for (const e of EMBLEMS) {
      if (e.kind !== 'photo') continue;
      const [ex, ez] = sc.xz(e.lat, e.lon), q = sc.nearestRoute(ex, ez, e.r || 30);
      if (q) { out.push(q.i * step); (this.stars ||= new Map()).set(q.i * step, e); }
    }
    return (this.spots = out);
  }

  // Sitios donde la gente se para a hacerse fotos (EMBLEMS con selfieBack) y sus grupos de esta sesión
  _selfieSpots() {
    if (this.selfies) return this.selfies;
    const sc = this.sc, step = sc.route.step, out = [];
    const S = (this.sess ??= Math.floor(Math.random() * 1e6)); // distinto cada vez que se abre la ruta
    for (const [n, e] of EMBLEMS.entries()) {
      if (!e.selfieBack) continue;
      const [ex, ez] = sc.xz(e.lat, e.lon), q = sc.nearestRoute(ex, ez, e.r || 30);
      if (!q) continue;
      const [bx, bz] = sc.xz(e.selfieBack[0], e.selfieBack[1]);
      const total = 6 + Math.floor(hash(S, n) * 5), clusters = []; // de 6 a 10 personas
      let left = total, off = -26 + hash(S, n + 5) * 6;
      for (let c = 0; left > 0 && c < 9; c++) {
        const r = hash(S + c * 31, n + 9);
        const size = Math.min(left, r < 0.35 ? 1 : r < 0.75 ? 2 : 3);
        if (Math.abs(off) < 4) off = 4.5; // hueco para el fotógrafo de la carrera, que está en el punto exacto
        clusters.push({ off, n: size, selfie: size === 1 && hash(S + c, n + 11) < 0.6, seed: S + c * 101 + n });
        left -= size;
        off += size * 1.0 + 3.5 + hash(S + c, n + 13) * 5;
      }
      out.push({ d: q.i * step, bx, bz, clusters });
    }
    return (this.selfies = out);
  }

  // Tramo k: personas colocadas según las normas. null = reintentar luego (suelo sin construir)
  _block(k) {
    const sc = this.sc, br = this.brand, step = sc.route.step, n = sc.route.n, d0 = k * BLOCK;
    const Fm = br._frame(Math.min(n - 1, (d0 + BLOCK / 2) / step));
    if (Number.isNaN(br._ground(Fm, Fm.x, Fm.z))) return null;
    const level = this._level(Fm), plan = this._plan(k, level);
    const out = { x: Fm.x, z: Fm.z, group: null, batches: null };
    const selfieHere = this._selfieSpots().some((sp) => sp.clusters.some((cl) => sp.d + cl.off >= d0 && sp.d + cl.off < d0 + BLOCK));
    if (!plan.length && !selfieHere) return out;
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
    const extras = [];
    for (const g of plan) {
      for (let row = 0; row < g.rows; row++) {
        for (let s = g.s0 + (row ? g.gap / 2 : 0); s <= Math.max(g.s0, g.s1) + 1e-6; s += g.gap) {
          const d = d0 + s, fi = d / step, i = Math.round(fi);
          if (this.thin && !g.field && !g.photo && hash(k * 131 + Math.round(s * 10), row + 3) < 0.5) continue;
          if (d < 0 || d > this.T || sc.flag?.[i] || busy.some(([bd, r]) => Math.abs(bd - d) < r)) continue;
          const F = br._frame(fi);
          // fotógrafo emblemático: en el lado donde la gente se hace la foto (el contrario al fondo), que es donde se pone
          if (g.star?.selfieBack) { const [bx, bz] = sc.xz(g.star.selfieBack[0], g.star.selfieBack[1]); g.side = (F.px * (bx - F.x) + F.pz * (bz - F.z)) > 0 ? -1 : 1; }
          const seed = k * 977 + s * 13 + row * 5 + g.side;
          const j = (hash(seed | 0, 1) - 0.5) * 0.35;
          // en calles estrechas se arriman a la fachada, pero siempre en la acera (fuera de la calzada)
          let x, z, y, ok = false;
          for (let off = g.photo ? F.hw + 0.75 + (g.far || 0) : F.half + 1.0 + row * 0.75 + Math.abs(j) + (g.field ? 1.5 : 0); off >= F.hw + 0.6 + row * 0.75; off -= 0.4) {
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
          if (g.photo) { // mira hacia los ciclistas que llegan, no de frente a la carretera
            p.photo = true;
            const fx = -F.px * g.side * 0.55 - F.dx, fz = -F.pz * g.side * 0.55 - F.dz;
            p.yaw = Math.atan2(-fx, -fz);
            p.shirt = h(9) < 0.5 ? '#ff6a13' : '#f2c230'; p.pants = '#1d1d1d'; // peto de prensa, bien visible, delante del público
            if (g.star) { // el fotógrafo famoso de la carrera (CEO): de pie, cámara profesional enorme y su puesto para pasar el día
              p.star = true; p.clip = 'photo';
              const sx = x + F.px * g.side * 2.0 + F.dx * 1.7, sz = z + F.pz * g.side * 2.0 + F.dz * 1.7, sy = br._ground(F, sx, sz);
              if (!Number.isNaN(sy) && Math.abs(sy - y) < 1 && !inHouse(sx, sz) && this._clearOfRoute(sx - F.px * g.side * 1.3, sz - F.pz * g.side * 1.3)) {
                const st = photoStall(); st.position.set(sx, sy, sz); st.rotation.y = Math.atan2(F.dx, F.dz); extras.push(st);
              }
            }
          }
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
    // Gente que se para a hacerse la foto con un sitio emblemático a la espalda (js/emblems.js, selfieBack). Es
    // procedural: cuántos son, cómo se agrupan y qué hacen cambia cada vez que se abre la ruta. Van todos en el
    // lado de la carretera contrario al fondo: el que posa, a un metro de la calzada y de espaldas al fondo; el que
    // hace la foto, 2,5 m más afuera, de cara a él. Si no hay sitio llano para el que hace la foto, es un selfi.
    for (const sp of this._selfieSpots()) {
      for (const cl of sp.clusters) {
        const d = sp.d + cl.off;
        if (d < d0 || d >= d0 + BLOCK || d < 0 || d > this.T) continue;
        const fi = d / step, i = Math.round(fi);
        if (sc.flag?.[i] || busy.some(([bd, r]) => Math.abs(bd - d) < r)) continue;
        const F = br._frame(fi);
        const side = (F.px * (sp.bx - F.x) + F.pz * (sp.bz - F.z)) > 0 ? -1 : 1; // lado contrario al fondo
        const spot = (off, along) => {
          const x = F.x + F.px * side * off + F.dx * along, z = F.z + F.pz * side * off + F.dz * along;
          if (inHouse(x, z)) return null;
          const y = br._ground(F, x, z);
          if (Number.isNaN(y)) { pending = true; return null; }
          if (y - F.fb > 2.5 || F.fb - y > 1.5 || !this._clearOfRoute(x, z)) return null;
          return { x, z, y };
        };
        const look = (p, tx, tz) => Math.atan2(-(tx - p.x), -(tz - p.z)); // mismo convenio que los fotógrafos
        const person = (q, m) => ({
          x: q.x, z: q.z, y: q.y, seed: ((cl.seed + m * 17) % 97) * 0.37, act: Math.floor(hash(cl.seed, 20 + m) * 4),
          shirt: SHIRTS[Math.floor(hash(cl.seed, 30 + m) * SHIRTS.length)], pants: '#1d1d1d',
          skin: SKIN[Math.floor(hash(cl.seed, 40 + m) * SKIN.length)], hair: HAIR[Math.floor(hash(cl.seed, 50 + m) * HAIR.length)],
          cyclist: hash(cl.seed, 80 + m) < 0.7 ? 'mtb' : 'road', // ciclista parado, con casco, maillot y su bici al lado (crowd.js)
        });
        const posers = [];
        for (let m = 0; m < cl.n; m++) {
          const q = spot(F.hw + 1.0 + (m % 2) * 0.15, (m - (cl.n - 1) / 2) * 1.0); // a 1 m: cabe la bici parada de cada uno
          if (!q) continue;
          const p = person(q, m);
          p.yaw = look(p, 2 * p.x - sp.bx, 2 * p.z - sp.bz) + (hash(cl.seed, 60 + m) - 0.5) * 0.25; // de espaldas al fondo
          p.act = [1, 3, 0, 3][Math.floor(hash(cl.seed, 70 + m) * 4)]; // saluda, quieto, celebra
          posers.push(p);
        }
        if (!posers.length) continue;
        const cx = posers.reduce((a, p) => a + p.x, 0) / posers.length, cz = posers.reduce((a, p) => a + p.z, 0) / posers.length;
        const q = cl.selfie ? null : spot(F.hw + 3.6, 0);
        if (q) { const ph = person(q, 9); ph.photo = true; ph.bike = false; ph.yaw = look(ph, cx, cz); civ.push(ph); } // su bici la sujeta el que posa
        else { posers[0].photo = true; } // selfi: sostiene él la cámara
        civ.push(...posers);
      }
    }
    if (pending && !civ.length && !sol.length) return null;
    const batches = [];
    if (civ.length) batches.push(makeBatch(civ, false));
    if (sol.length) batches.push(makeBatch(sol, true));
    if (!batches.length) return out;
    const group = new THREE.Group();
    for (const b of batches) group.add(b.group);
    for (const m of extras) group.add(m);
    group.userData.crowd = true;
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

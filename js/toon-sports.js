// Instalaciones deportivas del modo cartoon: pista de atletismo con calles, campo de fútbol con
// líneas y porterías, y gradas con público animando cuando el campo está dentro de un estadio.
import * as THREE from 'three';

const WHITE = new THREE.Color('#f6f4ee');

// Rectángulo orientado (eje largo u, eje corto v) que envuelve un anillo plano [x, z, x, z, …]
export function orientedRect(r) {
  const n = Math.floor(r.length / 2) - 1 || 1;
  let cx = 0, cz = 0;
  for (let k = 0; k < n * 2; k += 2) { cx += r[k]; cz += r[k + 1]; }
  cx /= n; cz /= n;
  let sxx = 0, szz = 0, sxz = 0;
  for (let k = 0; k < n * 2; k += 2) { const dx = r[k] - cx, dz = r[k + 1] - cz; sxx += dx * dx; szz += dz * dz; sxz += dx * dz; }
  const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  let ux = Math.cos(ang), uz = Math.sin(ang);
  const vx = -uz, vz = ux;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let k = 0; k < n * 2; k += 2) {
    const dx = r[k] - cx, dz = r[k + 1] - cz, u = dx * ux + dz * uz, v = dx * vx + dz * vz;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  // Centro del rectángulo (no del polígono)
  const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2;
  cx += ux * mu + vx * mv; cz += uz * mu + vz * mv;
  let L = u1 - u0, W = v1 - v0;
  if (W > L) { [L, W] = [W, L]; ux = vx; uz = vz; } // u siempre a lo largo
  return { cx, cz, ux, uz, vx: -uz, vz: ux, L, W };
}

export class Sports {
  constructor(sc, m) {
    this.sc = sc;     // escena (surfaceAt, h0, nearestRoute)
    this.m = m;       // { roads, lines, solid } Meshers
    this.people = []; // [x, y, z, yaw, color, cheer]
    this.meshes = []; // piezas sueltas (estatuas, fuentes)
  }
  y(x, z, dy) { return this.sc.surfaceAt(x, z) - this.sc.h0 + dy; }
  at(R, u, v, dy) { const x = R.cx + R.ux * u + R.vx * v, z = R.cz + R.uz * u + R.vz * v; return [x, this.y(x, z, dy), z]; }

  // Línea fina por puntos [x, z, …]
  polyline(pts, w, dy, color = WHITE, closed = false) {
    const P0 = closed ? [...pts, pts[0], pts[1]] : pts;
    const P = [P0[0], P0[1]];
    for (let k = 2; k < P0.length; k += 2) { // tramos de ≤ 3 m para seguir el terreno
      const ax = P0[k - 2], az = P0[k - 1], n = Math.max(1, Math.ceil(Math.hypot(P0[k] - ax, P0[k + 1] - az) / 3));
      for (let j = 1; j <= n; j++) P.push(ax + ((P0[k] - ax) * j) / n, az + ((P0[k + 1] - az) * j) / n);
    }
    for (let k = 0; k + 3 < P.length; k += 2) {
      const ax = P[k], az = P[k + 1], bx = P[k + 2], bz = P[k + 3];
      const L = Math.hypot(bx - ax, bz - az) || 1, nx = (-(bz - az) / L) * w / 2, nz = ((bx - ax) / L) * w / 2;
      const ya = this.y(ax, az, dy), yb = this.y(bx, bz, dy);
      this.m.lines.quad([ax - nx, ya, az - nz], [bx - nx, yb, bz - nz], [bx + nx, yb, bz + nz], [ax + nx, ya, az + nz], color);
    }
  }
  rectLine(R, u0, u1, v0, v1, dy = 0.26) {
    const p = (u, v) => [R.cx + R.ux * u + R.vx * v, R.cz + R.uz * u + R.vz * v];
    this.polyline([...p(u0, v0), ...p(u1, v0), ...p(u1, v1), ...p(u0, v1)], 0.12, dy, WHITE, true);
  }

  // Anillo desplazado hacia dentro d metros (bisectrices)
  static inset(ring, d) {
    const n = Math.floor(ring.length / 2) - 1;
    let a = 0;
    for (let k = 0; k < n * 2; k += 2) a += ring[k] * ring[k + 3] - ring[k + 2] * ring[k + 1];
    const s = a > 0 ? 1 : -1; // orientación del anillo
    const out = [];
    for (let i = 0; i < n; i++) {
      const p = (i - 1 + n) % n, q = (i + 1) % n;
      const e1x = ring[i * 2] - ring[p * 2], e1z = ring[i * 2 + 1] - ring[p * 2 + 1];
      const e2x = ring[q * 2] - ring[i * 2], e2z = ring[q * 2 + 1] - ring[i * 2 + 1];
      const l1 = Math.hypot(e1x, e1z) || 1, l2 = Math.hypot(e2x, e2z) || 1;
      let nx = (-e1z / l1 - e2z / l2) * s, nz = (e1x / l1 + e2x / l2) * s;
      const ln = Math.hypot(nx, nz) || 1;
      nx /= ln; nz /= ln;
      const cos = Math.max(0.5, (nx * -e1z / l1 + nz * e1x / l1) * s); // limita el inglete en esquinas
      out.push(ring[i * 2] + (nx * d) / cos, ring[i * 2 + 1] + (nz * d) / cos);
    }
    return out;
  }

  // Pista de atletismo: calles de 1,22 m
  track(a, inside) {
    const R = orientedRect(a.rings[0]);
    let lanes = 8;
    if (a.rings.length > 1) { const H = orientedRect(a.rings[1]); lanes = Math.floor((R.W - H.W) / 2 / 1.22); }
    else if (inside) lanes = Math.floor((R.W - inside.W) / 2 / 1.22) - 1;
    lanes = Math.max(4, Math.min(8, lanes));
    // ¿Qué lado es «hacia dentro»? Se prueba con el signo
    const test = Sports.inset(a.rings[0], 3);
    const sign = inPolyFlat(a.rings[0], test[0], test[1]) ? 1 : -1;
    for (let k = 0; k <= lanes; k++) this.polyline(Sports.inset(a.rings[0], sign * (0.6 + k * 1.22)), 0.07, 0.26, WHITE, true);
    return R;
  }

  // Campo de fútbol (o de otro deporte) con bandas de césped, líneas y porterías
  pitch(a) {
    const R = orientedRect(a.rings[0]);
    const { L, W } = R;
    if (L < 15 || W < 8) return R;
    const s = Math.max(0.45, Math.min(1, L / 105));
    const soccer = L >= 40 && L / W > 1.25 && L / W < 2.1;
    // Bandas de césped cortado
    const bands = soccer ? 12 : 0;
    const dark = new THREE.Color('#58ad49'), light = new THREE.Color('#6cc25a');
    for (let b = 0; b < bands; b++) {
      const u0 = -L / 2 + (L * b) / bands, u1 = u0 + L / bands;
      const p = (u, v) => this.at(R, u, v, 0.21);
      const nv = Math.max(1, Math.ceil(W / 4));
      for (let j = 0; j < nv; j++) {
        const va = -W / 2 + (W * j) / nv, vb = va + W / nv;
        this.m.roads.quad(p(u0, va), p(u1, va), p(u1, vb), p(u0, vb), b % 2 ? light : dark);
      }
    }
    const m = 1; // margen hasta la línea de banda
    const hl = L / 2 - m, hw = W / 2 - m;
    this.rectLine(R, -hl, hl, -hw, hw);
    if (!soccer) return R;
    this.rectLine(R, -0.06, 0.06, -hw, hw);
    const circ = [];
    for (let k = 0; k < 40; k++) { const t = (k / 40) * Math.PI * 2; const [x, , z] = [R.cx + R.ux * Math.cos(t) * 9.15 * s + R.vx * Math.sin(t) * 9.15 * s, 0, R.cz + R.uz * Math.cos(t) * 9.15 * s + R.vz * Math.sin(t) * 9.15 * s]; circ.push(x, z); }
    this.polyline(circ, 0.12, 0.26, WHITE, true);
    for (const e of [-1, 1]) {
      const g = e * hl;
      const pw = Math.min(40.3 * s, W - 4) / 2, gw = Math.min(18.3 * s, W - 8) / 2;
      this.rectLine(R, Math.min(g, g - e * 16.5 * s), Math.max(g, g - e * 16.5 * s), -pw, pw);
      this.rectLine(R, Math.min(g, g - e * 5.5 * s), Math.max(g, g - e * 5.5 * s), -gw, gw);
      // Portería: dos postes y larguero
      const half = (7.32 * s) / 2, h = 2.44 * Math.max(0.8, s);
      for (const v of [-half, half]) this.post(R, g, v, h);
      const [ax, ay, az] = this.at(R, g, -half, 0), [bx, by, bz] = this.at(R, g, half, 0);
      const top = Math.max(ay, by) + h;
      this.m.solid.quad([ax, top - 0.12, az], [bx, top - 0.12, bz], [bx, top, bz], [ax, top, az], WHITE);
      this.m.solid.quad([bx, top - 0.12, bz], [ax, top - 0.12, az], [ax, top, az], [bx, top, bz], WHITE);
    }
    return R;
  }

  post(R, u, v, h) {
    const [x, y, z] = this.at(R, u, v, 0);
    const s = 0.07;
    const c = [[x - s, z - s], [x + s, z - s], [x + s, z + s], [x - s, z + s]];
    for (let k = 0; k < 4; k++) {
      const [ax, az] = c[k], [bx, bz] = c[(k + 1) % 4];
      this.m.solid.quad([ax, y, az], [bx, y, bz], [bx, y + h, bz], [ax, y + h, az], WHITE);
    }
  }

  // Caja orientada con el rectángulo R entre (u0..u1, v0..v1), de y0 a y1
  obox(R, u0, u1, v0, v1, y0, y1, color, top = color) {
    const p = (u, v, y) => [R.cx + R.ux * u + R.vx * v, y, R.cz + R.uz * u + R.vz * v];
    const A = [p(u0, v0, y0), p(u1, v0, y0), p(u1, v1, y0), p(u0, v1, y0)];
    const B = A.map(([x, , z]) => [x, y1, z]);
    for (let k = 0; k < 4; k++) {
      const j = (k + 1) % 4;
      this.m.solid.quad(A[k], A[j], B[j], B[k], color);
      this.m.solid.quad(A[j], A[k], B[k], B[j], color);
    }
    this.m.solid.quad(B[0], B[1], B[2], B[3], top);
    this.m.solid.quad(B[3], B[2], B[1], B[0], top);
  }

  // Grada real: el edificio alargado junto al campo se dibuja como grada escalonada que mira al campo,
  // con muro trasero, cubierta y público. R = rectángulo del edificio, F = rectángulo del campo.
  grandstand(R, F, height, others) {
    const side = Math.sign((F.cx - R.cx) * R.vx + (F.cz - R.cz) * R.vz) || 1; // hacia el campo
    const depth = 0.85, rows = Math.max(3, Math.min(16, Math.floor((R.W - 1) / depth)));
    const step = Math.min(0.8, Math.max(0.3, (height - 4.1) / rows)); // la cubierta queda a la altura real (base + height)
    const seatA = new THREE.Color('#c8372f'), seatB = new THREE.Color('#e8e4da'), concrete = new THREE.Color('#bdb8ae');
    let base = Infinity;
    for (const u of [-R.L / 2, 0, R.L / 2]) for (const v of [-R.W / 2, R.W / 2]) base = Math.min(base, this.at(R, u, v, 0)[1]);
    const front = side * R.W / 2;
    this.obox(R, -R.L / 2, R.L / 2, Math.min(front, front - side * 0.3), Math.max(front, front - side * 0.3), base - 0.5, base + 1.1, concrete); // murete
    for (let r = 0; r < rows; r++) {
      const a = front - side * (0.3 + r * depth), b = a - side * depth;
      const top = base + 0.9 + (r + 1) * step;
      this.obox(R, -R.L / 2 + 0.3, R.L / 2 - 0.3, Math.min(a, b), Math.max(a, b), base - 0.5, top, concrete, r % 2 ? seatA : seatB);
      for (let u = -R.L / 2 + 0.8; u < R.L / 2 - 0.5; u += 0.75) {
        const rnd = hash2(Math.round(u * 10) + Math.round(R.cx), r * 31 + Math.round(R.cz));
        if (rnd > 0.6) continue;
        const v = (a + b) / 2;
        const x = R.cx + R.ux * u + R.vx * v, z = R.cz + R.uz * u + R.vz * v;
        this.people.push([x, top, z, Math.atan2(R.vx * side, R.vz * side), Math.floor(rnd * 997), rnd < 0.3]);
      }
    }
    const back = front - side * (0.3 + rows * depth), topAll = base + 0.9 + rows * step;
    const b2 = back - side * 0.4;
    this.obox(R, -R.L / 2, R.L / 2, Math.min(back, b2), Math.max(back, b2), base - 0.5, topAll + 2.8, concrete); // muro trasero
    for (const e of [-1, 1]) this.obox(R, e * R.L / 2 - 0.2, e * R.L / 2 + 0.2, Math.min(front, b2), Math.max(front, b2), base - 0.5, topAll + 0.8, concrete); // laterales
    const roofY = topAll + 3.2;
    this.obox(R, -R.L / 2 - 0.5, R.L / 2 + 0.5, Math.min(front + side * 1.5, b2), Math.max(front + side * 1.5, b2), roofY, roofY + 0.3, new THREE.Color('#e9e7e1'), new THREE.Color('#9fb3c8'));
    for (let u = -R.L / 2; u <= R.L / 2 + 0.1; u += R.L / Math.max(2, Math.round(R.L / 15))) this.obox(R, u - 0.15, u + 0.15, Math.min(b2, b2 + side * 0.3), Math.max(b2, b2 + side * 0.3), base, roofY, new THREE.Color('#d8d5ce'));
  }

  // Gasolinera: marquesina blanca con franja de color sobre pilares, islas y surtidores
  fuelStation(R, x, z) {
    const sc = this.sc;
    const C0 = R || { cx: x, cz: z, ux: 1, uz: 0, vx: 0, vz: 1, L: 18, W: 11 };
    if (!R) { // orientada como la calle más cercana a la ruta si la hay
      const q = sc.nearestRoute(x, z, 80);
      if (q && q.i + 1 < sc.route.n) { const dx = sc.rx[q.i + 1] - sc.rx[q.i], dz = sc.rz[q.i + 1] - sc.rz[q.i], l = Math.hypot(dx, dz) || 1; C0.ux = dx / l; C0.uz = dz / l; C0.vx = -C0.uz; C0.vz = C0.ux; }
    }
    const L = Math.max(10, C0.L), W = Math.max(7, C0.W);
    let base = Infinity;
    for (const u of [-L / 2, L / 2]) for (const v of [-W / 2, W / 2]) base = Math.min(base, this.at(C0, u, v, 0)[1]);
    const white = new THREE.Color('#f4f4f2'), band = new THREE.Color('#d8322a'), grey = new THREE.Color('#c9c9c9'), pump = new THREE.Color('#2f7d3a');
    const y0 = base + 5.2;
    this.obox(C0, -L / 2, L / 2, -W / 2, W / 2, y0, y0 + 0.9, band, white);
    this.obox(C0, -L / 2 + 0.1, L / 2 - 0.1, -W / 2 + 0.1, W / 2 - 0.1, y0 - 0.05, y0 + 0.1, white);
    const islands = Math.max(1, Math.min(3, Math.round(L / 7)));
    for (let k = 0; k < islands; k++) {
      const u = -L / 2 + (L * (k + 0.5)) / islands;
      this.obox(C0, u - 0.25, u + 0.25, -0.25, 0.25, base, y0, grey); // pilar
      this.obox(C0, u - 1.8, u + 1.8, -0.7, 0.7, base - 0.3, base + 0.2, grey); // isla
      for (const e of [-1, 1]) this.obox(C0, u + e * 1.1 - 0.35, u + e * 1.1 + 0.35, -0.3, 0.3, base + 0.2, base + 1.9, pump, white); // surtidores
    }
  }

  // Estatua, monumento u obelisco, o fuente, sobre su pedestal en el punto del mapa
  monument(kind, x, z, opts = {}) {
    const sc = this.sc;
    if (sc.nearestRoute(x, z, 3)) return; // nunca encima del recorrido
    const y = sc.surfaceAt(x, z) - sc.h0;
    const figure = /^(statue|bust|lady|animal|sculpture)$/.test(kind);
    // color sacado de una foto: en figuras solo si es oscuro (bronce, hierro); uno claro suele ser el fondo o el pedestal
    if (figure && opts.colorFromPhoto && opts.color) { const c = new THREE.Color(opts.color); if ((c.r + c.g + c.b) / 3 > 0.5) opts = { ...opts, color: undefined }; }
    // color con datos (material o foto): en figuras, el del bronce o metal; en el resto, el de la piedra
    const stone = new THREE.Color(!figure && opts.color && kind !== 'chapel' ? opts.color : '#d9d2c3'), R = { cx: x, cz: z, ux: 1, uz: 0, vx: 0, vz: 1 };
    if (kind === 'chapel') return this.chapel(x, z, opts.color && !opts.colorFromPhoto && !opts.wall ? { ...opts, wall: opts.color } : opts);
    // alto real (mapa o Wikidata): la pieza se escala sobre su pedestal
    const DEF_H = { statue: 5.8, bust: 3.5, lady: 4.3, animal: 4.3, sculpture: 5.2, monument: 9.2, windmill: 10.4, fountain: 3.0 };
    const n0 = this.meshes.length;
    const done = () => {
      if (!opts.h || !DEF_H[kind]) return;
      const base = figure || kind === 'monument' ? 2.2 : 0;
      const s = Math.max(0.5, Math.min(4, (opts.h - base) / (DEF_H[kind] - base)));
      for (let k = n0; k < this.meshes.length; k++) {
        const m = this.meshes[k];
        m.position.set(x + (m.position.x - x) * s, y + base + (m.position.y - y - base) * s, z + (m.position.z - z) * s);
        m.scale.multiplyScalar(s);
      }
    };
    if (kind === 'heart') return this.heart(x, z, y, opts);
    if (kind === 'monolith') { this.obox(R, -0.7, 0.7, -0.35, 0.35, y - 0.3, y + (opts.h || 1.1), stone); this.obox(R, -0.5, 0.5, 0.35, 0.38, y + 0.3, y + (opts.h || 1.1) - 0.2, new THREE.Color('#5d6a5a')); return; }
    if (kind === 'cross') {
      this.obox(R, -1.2, 1.2, -1.2, 1.2, y - 0.3, y + 0.35, stone); this.obox(R, -0.8, 0.8, -0.8, 0.8, y + 0.35, y + 0.7, stone);
      this.obox(R, -0.18, 0.18, -0.18, 0.18, y + 0.7, y + 4.2, stone); this.obox(R, -1.0, 1.0, -0.16, 0.16, y + 3.0, y + 3.35, stone);
      return;
    }
    if (kind === 'tower') {
      const c = new THREE.Color('#d8c9a8');
      this.obox(R, -2.5, 2.5, -2.5, 2.5, y - 0.5, y + 14, c);
      for (const [u, v] of [[-2.5, -2.5], [0, -2.5], [2.5 - 0.9, -2.5], [-2.5, 2.5 - 0.6], [0, 2.5 - 0.6], [2.5 - 0.9, 2.5 - 0.6]]) this.obox(R, u, u + 0.9, v, v + 0.6, y + 14, y + 15, c);
      return;
    }
    if (kind === 'windmill') {
      const white = new THREE.MeshLambertMaterial({ color: '#f3f1ea' });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 8, 16), white); body.position.set(x, y + 4, z);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(3.0, 2.4, 16), new THREE.MeshLambertMaterial({ color: '#6b4b33' })); cap.position.set(x, y + 9.2, z);
      this.meshes.push(body, cap);
      for (let k = 0; k < 4; k++) {
        const sail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6, 0.1), new THREE.MeshLambertMaterial({ color: '#7a5a3a' }));
        sail.geometry.translate(0, 3, 0); sail.position.set(x, y + 8.6, z + 3.1); sail.rotation.z = k * Math.PI / 2 + 0.4; this.meshes.push(sail);
      }
      return done();
    }
    if (kind === 'fountain') {
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.7, 20), new THREE.MeshLambertMaterial({ color: stone }));
      basin.position.set(x, y + 0.35, z);
      const water = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 0.1, 20), new THREE.MeshLambertMaterial({ color: '#5aa9df' }));
      water.position.set(x, y + 0.66, z);
      const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.35, 2.4, 8), new THREE.MeshLambertMaterial({ color: '#cfe9fb', transparent: true, opacity: 0.85 }));
      jet.position.set(x, y + 1.8, z);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 0.4, 0.4, 14), new THREE.MeshLambertMaterial({ color: stone }));
      bowl.position.set(x, y + 1.6, z);
      this.meshes.push(basin, water, jet, bowl);
      return done();
    }
    this.obox(R, -1.3, 1.3, -1.3, 1.3, y - 0.3, y + 0.5, stone);
    this.obox(R, -0.9, 0.9, -0.9, 0.9, y + 0.5, y + 2.2, stone);
    if (kind === 'monument') {
      const ob = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.7, 7, 4), new THREE.MeshLambertMaterial({ color: stone }));
      ob.position.set(x, y + 2.2 + 3.5, z); ob.rotation.y = Math.PI / 4;
      this.meshes.push(ob);
      return done();
    }
    const metal = (c) => new THREE.MeshLambertMaterial({ color: c });
    const put = (geo, mat, px, py, pz, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x + px, y + 2.2 + py, z + pz); m.rotation.set(rx, ry, rz); this.meshes.push(m); };
    if (kind === 'animal') { // toro (u otro animal) de bronce oscuro, a cuatro patas
      const b = metal(opts.color || '#3b332b');
      put(new THREE.CapsuleGeometry(0.55, 1.4, 4, 10), b, 0, 1.35, 0, 0, 0, Math.PI / 2);
      put(new THREE.SphereGeometry(0.42, 10, 8), b, 1.15, 1.6, 0);
      for (const sz of [-1, 1]) put(new THREE.ConeGeometry(0.07, 0.5, 6), metal('#d9cfb8'), 1.2, 2.0, sz * 0.3, sz * 0.6, 0, 0.3);
      for (const [lx, lz] of [[0.6, 0.3], [0.6, -0.3], [-0.6, 0.3], [-0.6, -0.3]]) put(new THREE.CylinderGeometry(0.11, 0.09, 1.0, 6), b, lx, 0.5, lz);
      return done();
    }
    if (kind === 'bust') { // busto sobre columna
      const b = metal(opts.color || '#6f5d43');
      put(new THREE.CylinderGeometry(0.5, 0.6, 0.6, 10), b, 0, 0.3, 0);
      put(new THREE.SphereGeometry(0.38, 12, 10), b, 0, 0.95, 0);
      return done();
    }
    if (kind === 'sculpture') { // escultura abstracta: volúmenes de metal
      const b = metal(opts.color || '#9aa3ab');
      put(new THREE.BoxGeometry(0.5, 2.6, 0.5), b, -0.3, 1.3, 0, 0, 0.4, 0.12);
      put(new THREE.BoxGeometry(0.4, 1.8, 0.4), b, 0.35, 0.9, 0.1, 0, -0.3, -0.18);
      put(new THREE.TorusGeometry(0.55, 0.12, 6, 14), b, 0, 2.5, 0, 0, 0.8, 0);
      return done();
    }
    if (kind === 'lady') { // dama de bronce con traje de época: falda larga acampanada, mangas abullonadas, pelo recogido
      const b = metal(opts.bronze || opts.color || '#5b4a36');
      put(new THREE.CylinderGeometry(0.28, 0.62, 1.15, 16), b, 0, 0.58, 0);              // falda
      put(new THREE.CylinderGeometry(0.2, 0.27, 0.55, 12), b, 0, 1.42, 0);               // cuerpo
      for (const sz of [-1, 1]) {
        put(new THREE.SphereGeometry(0.15, 10, 8), b, 0, 1.62, sz * 0.27);               // mangas abullonadas
        put(new THREE.CapsuleGeometry(0.055, 0.42, 2, 6), b, 0.08, 1.33, sz * 0.27, 0, 0, sz * 0.25);
      }
      put(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6), b, 0.2, 1.25, -0.22, 0.4, 0, 0.3); // abanico cerrado
      put(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 8), b, 0, 1.76, 0);               // cuello
      put(new THREE.SphereGeometry(0.13, 12, 10), b, 0, 1.92, 0);                        // cabeza
      put(new THREE.SphereGeometry(0.1, 10, 8), b, -0.1, 2.0, 0);                        // moño
      for (const sz of [-1, 1]) put(new THREE.SphereGeometry(0.06, 8, 6), b, -0.02, 1.86, sz * 0.12); // rizos
      return done();
    }
    // Estatua de bronce: figura humana sencilla con un brazo en alto
    const bronze = new THREE.MeshLambertMaterial({ color: opts.color || '#6f5d43' });
    const add = (geo, px, py, pz, rz = 0) => { const m = new THREE.Mesh(geo, bronze); m.position.set(x + px, y + 2.2 + py, z + pz); m.rotation.z = rz; this.meshes.push(m); };
    add(new THREE.CylinderGeometry(0.22, 0.28, 1.6, 8), 0, 0.8, 0);
    add(new THREE.CapsuleGeometry(0.38, 0.9, 3, 8), 0, 2.15, 0);
    add(new THREE.SphereGeometry(0.3, 10, 8), 0, 3.15, 0);
    add(new THREE.CapsuleGeometry(0.11, 0.9, 2, 6), 0.55, 3.0, 0, -0.5);
    add(new THREE.CapsuleGeometry(0.11, 0.8, 2, 6), -0.45, 1.95, 0, 0.25);
    done();
  }

  // Ermita andaluza de una nave: muros encalados, zócalo de piedra, tejado de teja a dos aguas, portada con
  // arco de ladrillo y puerta de madera, y espadaña de ladrillo con cruz sobre la fachada. La puerta mira al camino.
  chapel(x, z, o) {
    const sc = this.sc;
    let R = o.rect ? { ...o.rect } : null;
    const W = Math.max(4, Math.min(12, R?.W || o.w || 6)), L = Math.max(6, Math.min(22, R?.L || o.l || 9));
    if (!R) {
      R = { cx: x, cz: z, ux: 1, uz: 0, vx: 0, vz: 1 };
      const nr = sc.nearestRoute(x, z, 400);
      if (nr) { const dx = sc.rx[nr.i] - x, dz = sc.rz[nr.i] - z, d = Math.hypot(dx, dz) || 1; R.ux = dx / d; R.uz = dz / d; R.vx = -R.uz; R.vz = R.ux; }
    } else {
      // Fachada en el lado corto más cercano al recorrido
      const nr = sc.nearestRoute(R.cx, R.cz, 400);
      if (nr && (sc.rx[nr.i] - R.cx) * R.ux + (sc.rz[nr.i] - R.cz) * R.uz < 0) { R.ux = -R.ux; R.uz = -R.uz; R.vx = -R.vx; R.vz = -R.vz; }
    }
    const col = (c) => new THREE.Color(c);
    const wall = col(o.wall || '#f4f2ec'), trim = col(o.trim || '#c98a4e'), roofC = col(o.roof || '#b4553a'), door = col(o.door || '#5a3a26'), plinth = col(o.plinth || '#a9a39a');
    let y0 = Infinity;
    for (const [u, v] of [[-L / 2, -W / 2], [L / 2, -W / 2], [L / 2, W / 2], [-L / 2, W / 2]]) y0 = Math.min(y0, sc.surfaceAt(R.cx + R.ux * u + R.vx * v, R.cz + R.uz * u + R.vz * v) - sc.h0);
    const H = o.h || 4.2, ridge = H + W * 0.32, f = L / 2;   // u = f es la fachada
    const P = (u, v, yy) => [R.cx + R.ux * u + R.vx * v, yy, R.cz + R.uz * u + R.vz * v];
    const q = (a, b, c, d, cl) => { this.m.solid.quad(a, b, c, d, cl); this.m.solid.quad(d, c, b, a, cl); };
    this.obox(R, -f, f, -W / 2, W / 2, y0 - 1, y0 + H, wall, wall);                 // nave encalada
    this.obox(R, -f - 0.05, f + 0.05, -W / 2 - 0.05, W / 2 + 0.05, y0 - 1, y0 + 0.8, plinth); // zócalo de piedra
    // Hastiales (triángulos) y faldones del tejado, con un poco de alero
    for (const u of [-f, f]) q(P(u, -W / 2, y0 + H), P(u, W / 2, y0 + H), P(u, 0, y0 + ridge), P(u, 0, y0 + ridge), wall);
    const e = 0.35;
    q(P(-f - e, -W / 2 - e, y0 + H - 0.1), P(f + e, -W / 2 - e, y0 + H - 0.1), P(f + e, 0, y0 + ridge + 0.05), P(-f - e, 0, y0 + ridge + 0.05), roofC);
    q(P(f + e, W / 2 + e, y0 + H - 0.1), P(-f - e, W / 2 + e, y0 + H - 0.1), P(-f - e, 0, y0 + ridge + 0.05), P(f + e, 0, y0 + ridge + 0.05), roofC);
    // Cornisa de ladrillo en el hastial de la fachada
    q(P(f + 0.08, -W / 2 - 0.1, y0 + H - 0.1), P(f + 0.08, 0, y0 + ridge), P(f + 0.08, 0, y0 + ridge + 0.3), P(f + 0.08, -W / 2 - 0.1, y0 + H + 0.2), trim);
    q(P(f + 0.08, 0, y0 + ridge), P(f + 0.08, W / 2 + 0.1, y0 + H - 0.1), P(f + 0.08, W / 2 + 0.1, y0 + H + 0.2), P(f + 0.08, 0, y0 + ridge + 0.3), trim);
    // Portada: recercado de ladrillo, arco y puerta de madera
    const dw = Math.min(1.9, W * 0.32), dh = Math.min(3.0, H * 0.72);
    this.obox(R, f, f + 0.12, -dw / 2 - 0.45, dw / 2 + 0.45, y0, y0 + dh + 0.6, trim);
    this.obox(R, f + 0.12, f + 0.16, -dw / 2, dw / 2, y0, y0 + dh - dw / 2, door);
    for (let k = 0; k < 8; k++) { // arco de medio punto con la puerta dentro
      const a0 = Math.PI * k / 8, a1 = Math.PI * (k + 1) / 8, cy = y0 + dh - dw / 2;
      q(P(f + 0.165, -Math.cos(a0) * dw / 2, cy), P(f + 0.165, -Math.cos(a1) * dw / 2, cy), P(f + 0.165, -Math.cos(a1) * dw / 2, cy + Math.sin(a1) * dw / 2), P(f + 0.165, -Math.cos(a0) * dw / 2, cy + Math.sin(a0) * dw / 2), door);
    }
    // Espadaña de ladrillo con hueco y cruz, sobre el vértice de la fachada
    if (o.bellGable !== false) {
      const top = y0 + ridge + 1.6;
      this.obox(R, f - 0.6, f + 0.05, -0.75, 0.75, y0 + ridge - 0.6, top, trim);
      this.obox(R, f + 0.05, f + 0.08, -0.38, 0.38, y0 + ridge + 0.1, top - 0.45, col('#ffffff'));
      this.obox(R, f + 0.08, f + 0.1, -0.05, 0.05, y0 + ridge + 0.2, top - 0.55, col('#2b2b2b'));
      this.obox(R, f + 0.08, f + 0.1, -0.22, 0.22, top - 0.95, top - 0.86, col('#2b2b2b'));
      q(P(f - 0.6, -0.85, top), P(f + 0.08, -0.85, top), P(f + 0.08, 0, top + 0.45), P(f - 0.6, 0, top + 0.45), trim);
      q(P(f + 0.08, 0.85, top), P(f - 0.6, 0.85, top), P(f - 0.6, 0, top + 0.45), P(f + 0.08, 0, top + 0.45), trim);
    }
    // Hornacina pequeña al lado (como la de la Escarihuela)
    if (o.side === 'shrine') {
      const Rs = { ...R, cx: R.cx + R.ux * (f - 1.5) + R.vx * (W / 2 + 2.2), cz: R.cz + R.uz * (f - 1.5) + R.vz * (W / 2 + 2.2) };
      this.obox(Rs, -0.8, 0.8, -0.8, 0.8, y0 - 0.5, y0 + 1.8, wall, roofC);
      this.obox(Rs, 0.8, 0.85, -0.4, 0.4, y0 + 0.4, y0 + 1.4, door);
    }
  }

  // Corazón blanco abierto con una cruz azul dentro, sobre un parterre (monumento a los sanitarios)
  heart(x, z, y, o) {
    const mat = new THREE.MeshLambertMaterial({ color: o.color || '#f5f5f5' });
    const shape = new THREE.Shape();
    shape.moveTo(0, -2.2);
    shape.bezierCurveTo(-1.2, -1.2, -2.6, -0.2, -2.4, 1.2);
    shape.bezierCurveTo(-2.2, 2.4, -0.6, 2.6, 0, 1.4);
    shape.bezierCurveTo(0.6, 2.6, 2.2, 2.4, 2.4, 1.2);
    shape.bezierCurveTo(2.6, -0.2, 1.2, -1.2, 0, -2.2);
    const hole = new THREE.Path();
    hole.moveTo(0, -1.7);
    hole.bezierCurveTo(-1.0, -0.9, -2.0, -0.1, -1.9, 1.1);
    hole.bezierCurveTo(-1.75, 1.95, -0.6, 2.05, 0, 1.0);
    hole.bezierCurveTo(0.6, 2.05, 1.75, 1.95, 1.9, 1.1);
    hole.bezierCurveTo(2.0, -0.1, 1.0, -0.9, 0, -1.7);
    shape.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.35, bevelEnabled: false, curveSegments: 10 });
    const nr = this.sc.nearestRoute(x, z, 400);
    const yaw = nr ? Math.atan2(this.sc.rx[nr.i] - x, this.sc.rz[nr.i] - z) : 0;
    const h = new THREE.Mesh(geo, mat); h.position.set(x, y + 2.6, z); h.rotation.y = yaw; h.scale.setScalar(1.1);
    const crossM = new THREE.MeshLambertMaterial({ color: o.cross || '#2f8fd8' });
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 2.0, 0.3), crossM), c2 = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.7, 0.3), crossM);
    for (const c of [c1, c2]) { c.position.set(x, y + 3.6, z); c.rotation.y = yaw; }
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 0.5, 16), new THREE.MeshLambertMaterial({ color: '#cfc8b8' })); base.position.set(x, y + 0.25, z);
    this.meshes.push(h, c1, c2, base);
  }

  // Público: cuerpos y cabezas en dos InstancedMesh; los que animan saltan (ver tick)
  crowd(group) {
    if (!this.people.length) return null;
    const n = this.people.length;
    const body = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.2, 0.45, 2, 6), new THREE.MeshLambertMaterial(), n);
    const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 6, 5), new THREE.MeshLambertMaterial({ color: '#e0b48f' }), n);
    const shirts = ['#d93a32', '#ffffff', '#2f6fd0', '#f2c230', '#2fa35a', '#e86a1f', '#1d1d1d', '#9b4fd1'].map((c) => new THREE.Color(c));
    this.people.forEach((p, k) => body.setColorAt(k, shirts[p[4] % shirts.length]));
    body.frustumCulled = head.frustumCulled = false;
    const c = { body, head, people: this.people };
    tickCrowd(c, 0);
    group.add(body, head);
    return c;
  }
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export function tickCrowd(c, t) {
  const { body, head, people } = c;
  for (let k = 0; k < people.length; k++) {
    const [x, y, z, yaw, seed, cheer] = people[k];
    const j = cheer ? Math.max(0, Math.sin(t * 7 + seed)) * 0.3 : 0;
    Q.setFromAxisAngle(UP, yaw);
    M.compose(P.set(x, y + 0.42 + j, z), Q, S);
    body.setMatrixAt(k, M);
    M.compose(P.set(x, y + 0.92 + j, z), Q, S);
    head.setMatrixAt(k, M);
  }
  body.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = true;
}

function hash2(a, b) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

function inPolyFlat(r, x, z) {
  let inside = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i], zi = r[i + 1], xj = r[j], zj = r[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

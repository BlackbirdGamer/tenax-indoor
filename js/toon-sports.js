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

  // Gradas escalonadas a lo largo de los dos lados largos, con público
  stands(R, margin, buildings) {
    const sc = this.sc;
    const len = R.L * 0.62, rows = 7, depth = 0.85, step = 0.5;
    const seatA = new THREE.Color('#c8372f'), seatB = new THREE.Color('#e8e4da'), concrete = new THREE.Color('#bdb8ae');
    for (const side of [-1, 1]) {
      const vIn = side * (R.W / 2 + margin), vOut = vIn + side * rows * depth;
      // No tapar la ruta ni encimar edificios reales
      let blocked = false;
      for (let u = -len / 2; u <= len / 2 && !blocked; u += 4) {
        for (const v of [vIn, (vIn + vOut) / 2, vOut]) {
          const [x, , z] = this.at(R, u, v, 0);
          if (sc.nearestRoute(x, z, 4)) { blocked = true; break; }
          for (const b of buildings) if (Math.abs(b[0] - x) < 6 && Math.abs(b[1] - z) < 6) { blocked = true; break; }
        }
      }
      if (blocked) continue;
      let base = Infinity;
      for (let u = -len / 2; u <= len / 2; u += 5) for (const v of [vIn, vOut]) base = Math.min(base, this.at(R, u, v, 0)[1]);
      for (let r = 0; r < rows; r++) {
        const a = vIn + side * r * depth, b = a + side * depth;
        const top = base + 0.6 + (r + 1) * step;
        this.obox(R, -len / 2, len / 2, Math.min(a, b), Math.max(a, b), base - 0.5, top, concrete, r % 2 ? seatA : seatB);
        // Público
        for (let u = -len / 2 + 0.5; u < len / 2; u += 0.75) {
          const rnd = hash2(Math.round(u * 10), r * 31 + side * 7);
          if (rnd > 0.62) continue;
          const v = (a + b) / 2;
          const x = R.cx + R.ux * u + R.vx * v, z = R.cz + R.uz * u + R.vz * v;
          const yaw = Math.atan2(-R.vx * side, -R.vz * side); // mirando al campo
          this.people.push([x, top, z, yaw, Math.floor(rnd * 997), rnd < 0.3]);
        }
      }
      // Muro trasero y, en un lado, cubierta sobre pilares
      const back = vOut + side * 0.3, topAll = base + 0.6 + rows * step;
      this.obox(R, -len / 2, len / 2, Math.min(vOut, back), Math.max(vOut, back), base - 0.5, topAll + 1.6, concrete);
      if (side === 1) {
        const roofY = topAll + 4.5;
        this.obox(R, -len / 2 - 1, len / 2 + 1, Math.min(vIn - 1, back), Math.max(vIn - 1, back), roofY, roofY + 0.35, new THREE.Color('#e9e7e1'), new THREE.Color('#9fb3c8'));
        for (let u = -len / 2; u <= len / 2 + 0.1; u += len / 5) this.obox(R, u - 0.2, u + 0.2, back - 0.2, back + 0.2, base, roofY, new THREE.Color('#d8d5ce'));
      }
    }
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

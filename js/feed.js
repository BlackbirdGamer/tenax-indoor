// Puestos de avituallamiento junto a la carretera (modo cartoon). Son solo decorado: carpas, mesas con fruta,
// barritas y bidones, voluntarios que ofrecen comida al paso, y en las carreras militares tiendas de campaña,
// camiones y todoterrenos, remolques aljibe, bidones militares y soldados.
// Marco local de cada puesto: x a lo largo de la carretera (sentido de la marcha), z hacia fuera de la calzada
// (z = 0 en el borde), y arriba. gy(x, z) da la altura del suelo en ese punto (respecto al origen).
import * as THREE from 'three';

const OLIVE = '#4b5320', ORANGE = '#ff6a13', WHITE = '#f6f6f2', INK = '#17181b';
const ARMY = '#5a6240', ARMY_D = '#3f4530', SKIN = ['#e0b48f', '#c99671', '#a8714d', '#f0c7a4'];
const FONT = (px, w = 800) => `${w} ${px}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;

// ---------------------------------------------------------------- materiales y texturas (compartidos)
const cache = new Map();
const once = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
const lam = (c) => once('l' + c, () => new THREE.MeshLambertMaterial({ color: c }));
const std = (c, r = 0.7, m = 0) => once('s' + c + r + m, () => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }));
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
// Camuflaje boscoso genérico (manchas de cuatro tonos)
const camoTex = () => once('camo', () => canvasTex(256, 256, (g, W, H) => {
  g.fillStyle = '#6b7048'; g.fillRect(0, 0, W, H);
  let s = 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (const c of ['#8a7a52', '#3e4630', '#2b2a22', '#7d8758']) {
    g.fillStyle = c;
    for (let i = 0; i < 26; i++) {
      const x = rnd() * W, y = rnd() * H, r = 8 + rnd() * 18;
      g.beginPath();
      for (let a = 0; a < 7; a++) { const t = (a / 7) * Math.PI * 2, rr = r * (0.6 + rnd() * 0.7); g.lineTo(x + Math.cos(t) * rr * 1.5, y + Math.sin(t) * rr); }
      g.closePath(); g.fill();
      // repetir en los bordes para que el dibujo case al repetirse
      g.save(); g.translate(x > W / 2 ? -W : W, 0); g.fill(); g.restore();
    }
  }
}, true));
export const camo = (rep = 1) => once('camoM' + rep, () => { const t = camoTex().clone(); t.repeat.set(rep, rep); t.needsUpdate = true; return new THREE.MeshLambertMaterial({ map: t }); });
function textTex(lines, bg, fg, w = 1024, h = 256, stencil = false) {
  return canvasTex(w, h, (g, W, H) => {
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    const n = lines.length;
    lines.forEach((t, i) => {
      let px = H / (n + 0.5);
      const f = (p) => (stencil ? `900 ${p}px "Courier New", monospace` : FONT(p));
      g.font = f(px);
      const w = g.measureText(t).width;
      if (w > W * 0.92) { px *= (W * 0.92) / w; g.font = f(px); }
      g.fillText(t, W / 2, (H * (i + 0.5 + 0.15)) / (n + 0.3));
    });
  });
}
const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
const cyl = (r, h, m, seg = 14, r2 = r) => new THREE.Mesh(new THREE.CylinderGeometry(r, r2, h, seg), m);
const at = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; return o; };

// ---------------------------------------------------------------- comida y bebida
function bottle(color = WHITE, band = ORANGE) { // bidón de ciclista (exagerado un poco para que se vea)
  const g = new THREE.Group();
  g.add(at(cyl(0.045, 0.2, std(color, 0.5)), 0, 0.1, 0));
  g.add(at(cyl(0.046, 0.05, std(band, 0.5)), 0, 0.12, 0));
  g.add(at(cyl(0.03, 0.04, std(INK, 0.6), 10, 0.045), 0, 0.22, 0));
  return g;
}
function banana() {
  const pts = [];
  for (let k = 0; k <= 6; k++) { const a = -0.7 + (k / 6) * 1.4; pts.push(new THREE.Vector3(Math.sin(a) * 0.12, (1 - Math.cos(a)) * 0.12, 0)); }
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.022, 6), lam('#f2d23c'));
}
function bunch() { const g = new THREE.Group(); for (let k = 0; k < 4; k++) { const b = banana(); b.position.set(0, 0.02, (k - 1.5) * 0.04); b.rotation.x = (k - 1.5) * 0.15; g.add(b); } return g; }
function orange() { return new THREE.Mesh(once('orG', () => new THREE.SphereGeometry(0.05, 10, 8)), lam('#f08a1c')); }
function crate(fill = 'orange') { // caja de fruta
  const g = new THREE.Group();
  g.add(at(box(0.55, 0.22, 0.38, lam('#b5895a')), 0, 0.11, 0));
  if (fill === 'orange') for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) g.add(at(orange(), -0.2 + i * 0.1, 0.25, -0.1 + j * 0.1));
  else for (let i = 0; i < 3; i++) g.add(at(bunch(), -0.16 + i * 0.16, 0.2, 0));
  return g;
}
function bars() { // bandeja de barritas
  const g = new THREE.Group();
  g.add(at(box(0.42, 0.04, 0.3, lam('#2b2c30')), 0, 0.02, 0));
  const cols = [ORANGE, OLIVE, '#f6f6f2', '#d8432a'];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) g.add(at(box(0.08, 0.03, 0.2, lam(cols[(i + j) % 4])), -0.15 + i * 0.1, 0.055 + (j % 2) * 0.03, 0, 0.1 * j));
  return g;
}
function waterPack() { // pack de 6 botellas de agua
  const g = new THREE.Group();
  g.add(at(box(0.26, 0.3, 0.18, once('pack', () => new THREE.MeshStandardMaterial({ color: '#9fd0f0', roughness: 0.15, transparent: true, opacity: 0.75 }))), 0, 0.15, 0));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) g.add(at(cyl(0.022, 0.03, lam('#2f7fd0'), 8), -0.085 + i * 0.085, 0.315, -0.045 + j * 0.09));
  return g;
}
function pallet(rows = 2, cols = 3, layers = 3) { // palé con packs de agua
  const g = new THREE.Group();
  g.add(at(box(cols * 0.28 + 0.1, 0.14, rows * 0.2 + 0.4, lam('#c9a46e')), 0, 0.07, 0));
  for (let l = 0; l < layers; l++) for (let i = 0; i < cols; i++) for (let j = 0; j < rows + 1; j++) g.add(at(waterPack(), -((cols - 1) * 0.28) / 2 + i * 0.28, 0.14 + l * 0.31, -(rows * 0.2) / 2 + j * 0.2));
  return g;
}
function cooler(color = ORANGE) { // nevera / termo de bebida isotónica
  const g = new THREE.Group();
  g.add(at(cyl(0.2, 0.45, std(color, 0.4)), 0, 0.23, 0));
  g.add(at(cyl(0.21, 0.06, std(WHITE, 0.4)), 0, 0.48, 0));
  g.add(at(box(0.05, 0.04, 0.06, lam(INK)), 0, 0.08, 0.22));
  return g;
}
function bin() { const g = new THREE.Group(); g.add(at(cyl(0.28, 0.85, lam('#2c6e3a'), 12, 0.25), 0, 0.43, 0)); g.add(at(cyl(0.3, 0.06, lam('#244f2c'), 12), 0, 0.88, 0)); return g; }

// mesa plegable con mantel y la comida encima (largo L, a lo largo de x)
function table(L = 1.8, cloth = WHITE, items = 'mix', military = false) {
  const g = new THREE.Group();
  g.add(at(box(L, 0.05, 0.75, military ? lam('#6e6a50') : lam(cloth)), 0, 0.74, 0));
  if (!military) g.add(at(box(L + 0.02, 0.28, 0.77, lam(cloth)), 0, 0.6, 0)); // faldón
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(box(0.04, 0.72, 0.04, lam('#9a9ca0')), sx * (L / 2 - 0.08), 0.36, sz * 0.3));
  const top = 0.765;
  const n = Math.floor(L / 0.45);
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + 0.25 + i * ((L - 0.5) / Math.max(1, n - 1));
    const kind = items === 'mix' ? ['bottles', 'oranges', 'bananas', 'bars'][i % 4] : items;
    if (kind === 'bottles') for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) g.add(at(bottle(military ? '#7d8758' : WHITE, military ? '#3e4630' : ORANGE), x - 0.1 + a * 0.1, top, -0.18 + b * 0.12));
    else if (kind === 'oranges') { for (let a = 0; a < 4; a++) for (let b = 0; b < 2; b++) g.add(at(orange(), x - 0.15 + a * 0.1, top + 0.05, -0.2 + b * 0.1)); g.add(at(orange(), x, top + 0.13, -0.15)); }
    else if (kind === 'bananas') { g.add(at(bunch(), x - 0.08, top, -0.15)); g.add(at(bunch(), x + 0.1, top, -0.12)); }
    else if (kind === 'bars') g.add(at(bars(), x, top, -0.12));
    else if (kind === 'cups') for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) g.add(at(cyl(0.035, 0.1, lam(military ? '#d9d4c0' : WHITE), 8, 0.028), x - 0.15 + a * 0.1, top + 0.05, -0.25 + b * 0.09));
  }
  return g;
}

// ---------------------------------------------------------------- personas
// Persona sencilla (1,75 m) mirando hacia -z (la carretera). offer: lo que tiende con el brazo derecho.
function person({ shirt = OLIVE, pants = '#2b2c30', skin = SKIN[0], hair = '#2b1e15', hat = null, offer = null, soldier = false, vest = false, seed = 0, cheer = false } = {}) {
  const g = new THREE.Group();
  const cam = soldier ? camo(1) : null;
  const legM = cam || lam(pants), shirtM = cam || lam(shirt);
  for (const sx of [-1, 1]) {
    g.add(at(new THREE.Mesh(once('leg', () => new THREE.CapsuleGeometry(0.075, 0.62, 3, 8)), legM), sx * 0.1, 0.46, 0));
    g.add(at(box(0.13, 0.1, 0.26, lam(soldier ? '#1c1c1e' : '#e9e9e4')), sx * 0.1, 0.05, -0.04)); // botas o zapatillas
  }
  const torso = new THREE.Mesh(once('torso', () => new THREE.CapsuleGeometry(0.18, 0.4, 3, 10)), shirtM);
  torso.scale.z = 0.7; g.add(at(torso, 0, 1.12, 0));
  if (vest) { const v = new THREE.Mesh(once('torso', () => new THREE.CapsuleGeometry(0.18, 0.4, 3, 10)), lam('#d7f23a')); v.scale.set(1.04, 0.72, 0.75); g.add(at(v, 0, 1.17, 0)); }
  g.add(at(cyl(0.06, 0.1, lam(skin), 8), 0, 1.47, 0)); // cuello
  const head = new THREE.Mesh(once('head', () => new THREE.SphereGeometry(0.115, 14, 10)), lam(skin));
  head.scale.y = 1.12; g.add(at(head, 0, 1.63, 0));
  for (const sx of [-1, 1]) g.add(at(new THREE.Mesh(once('eye', () => new THREE.SphereGeometry(0.016, 6, 5)), lam('#1d1a18')), sx * 0.04, 1.65, -0.1)); // ojos
  g.add(at(new THREE.Mesh(once('nose', () => new THREE.ConeGeometry(0.02, 0.05, 6)), lam(skin)), 0, 1.61, -0.115).rotateX(-Math.PI / 2));
  if (hat === 'cap') { // gorra
    g.add(at(new THREE.Mesh(once('capG', () => new THREE.SphereGeometry(0.12, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)), lam(shirt)), 0, 1.66, 0));
    g.add(at(box(0.16, 0.015, 0.12, lam(shirt)), 0, 1.67, -0.12));
  } else if (hat === 'patrol') { // gorra militar de campaña
    g.add(at(cyl(0.12, 0.09, cam || lam(ARMY), 14, 0.125), 0, 1.72, 0));
    g.add(at(box(0.17, 0.015, 0.09, cam || lam(ARMY)), 0, 1.68, -0.12));
  } else if (hat === 'helmet') {
    g.add(at(new THREE.Mesh(once('helG', () => new THREE.SphereGeometry(0.14, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)), cam || lam(ARMY)), 0, 1.65, 0));
  } else { // pelo
    const h = new THREE.Mesh(once('hairG', () => new THREE.SphereGeometry(0.12, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)), lam(hair));
    h.rotation.x = 0.25; g.add(at(h, 0, 1.65, 0.01));
  }
  // brazos: el derecho (x -) tendido hacia la carretera con algo en la mano, el izquierdo abajo
  const arm = (sx) => {
    const p = new THREE.Group(); p.position.set(sx * 0.23, 1.36, 0);
    p.add(at(new THREE.Mesh(once('arm', () => new THREE.CapsuleGeometry(0.055, 0.5, 3, 8)), shirtM), 0, -0.3, 0));
    p.add(at(new THREE.Mesh(once('hand', () => new THREE.SphereGeometry(0.05, 8, 6)), lam(skin)), 0, -0.6, 0));
    g.add(p); return p;
  };
  const right = arm(-1), left = arm(1);
  left.rotation.z = 0.12;
  if (offer) {
    const it = offer === 'bottle' ? bottle(soldier ? '#7d8758' : WHITE, soldier ? '#3e4630' : ORANGE) : offer === 'banana' ? banana() : offer === 'orange' ? orange() : at(box(0.12, 0.03, 0.05, lam(ORANGE)), 0, 0, 0);
    if (offer === 'bottle') it.rotation.x = Math.PI / 2;
    it.position.set(0, -0.66, 0); right.add(it);
  }
  g.userData.arm = right; g.userData.arm2 = left; g.userData.offer = !!offer; g.userData.cheer = cheer; g.userData.seed = seed;
  return g; // mira hacia -z (la carretera)
}
// Movimiento: los que ofrecen algo levantan el brazo hacia la carretera; los demás se balancean un poco
export function tickPeople(list, t) {
  for (const p of list) {
    const s = p.userData.seed || 0, a = p.userData.arm;
    if (p.userData.y0 === undefined) p.userData.y0 = p.position.y;
    if (p.userData.cheer) { // animan: brazos arriba y saltitos
      const w = 0.3 * Math.sin(t * 8 + s);
      a.rotation.set(0, 0, -2.55 - w); p.userData.arm2.rotation.set(0, 0, 2.55 - w);
      p.position.y = p.userData.y0 + 0.22 * Math.max(0, Math.sin(t * 6 + s));
      continue;
    }
    if (p.userData.offer) a.rotation.x = 1.25 + 0.18 * Math.sin(t * 2.2 + s);
    else a.rotation.x = 0.05 * Math.sin(t * 1.3 + s);
    p.rotation.z = 0.02 * Math.sin(t * 0.9 + s * 2);
  }
}

// ---------------------------------------------------------------- estructuras civiles
// Carpa plegable (w a lo largo de la carretera, d hacia fuera) con faldón impreso
function gazebo(w, d, color, label) {
  const g = new THREE.Group(), H = 2.35;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(box(0.05, H, 0.05, lam('#b9bcc2')), sx * w / 2, H / 2, sz * d / 2 + d / 2));
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.SQRT1_2, 0.7, 4, 1, true), new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
  roof.rotation.y = Math.PI / 4; roof.scale.set(w, 1, d); g.add(at(roof, 0, H + 0.35, d / 2));
  const tex = once('val' + label + color, () => textTex([label], color, color === WHITE ? OLIVE : WHITE, 1024, 96));
  const val = new THREE.MeshLambertMaterial({ map: tex });
  const side = lam(color);
  // faldones: el de la carretera (-z) y el de atrás con el texto
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(w, 0.26, 0.02), [side, side, side, side, val, val]), 0, H - 0.08, 0));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(w, 0.26, 0.02), [side, side, side, side, val, val]), 0, H - 0.08, d));
  for (const sx of [-1, 1]) g.add(at(box(0.02, 0.26, d, side), sx * w / 2, H - 0.08, d / 2));
  return g;
}
function parasol(color) {
  const g = new THREE.Group();
  g.add(at(cyl(0.025, 2.2, lam('#d9d9d4'), 8), 0, 1.1, 0));
  g.add(at(new THREE.Mesh(new THREE.ConeGeometry(1.3, 0.45, 8, 1, true), new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide })), 0, 2.25, 0));
  return g;
}
function feedSign(military) { // cartel AVITUALLAMIENTO en el suelo, de cara a quien llega
  const g = new THREE.Group();
  const tex = once('sign' + military, () => military ? textTex(['AVITUALLAMIENTO'], '#3e4630', '#e9e4cf', 1024, 200, true) : textTex(['AVITUALLAMIENTO', 'TENAX'], ORANGE, WHITE, 1024, 300));
  const face = new THREE.MeshLambertMaterial({ map: tex });
  const edge = lam(military ? '#2b2c22' : INK);
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(1.9, military ? 0.4 : 0.6, 0.05), [edge, edge, edge, edge, face, face]), 0, 1.25, 0));
  for (const sx of [-0.8, 0.8]) g.add(at(box(0.06, 1.3, 0.06, military ? lam('#7a5c3a') : edge), sx, 0.65, 0.03));
  return g;
}

// ---------------------------------------------------------------- estructuras militares
function tent(w, d) { // tienda de campaña militar a dos aguas, abierta por el lado de la carretera
  const g = new THREE.Group(), Hw = 1.7, Hr = 2.9, m = camo(2);
  const mat = once('tentM', () => { const t = camoTex().clone(); t.repeat.set(3, 2); t.needsUpdate = true; return new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide }); });
  const slope = Math.hypot(d / 2, Hr - Hw);
  for (const s of [-1, 1]) { // dos faldones del tejado (la cumbrera va a lo largo de la carretera)
    const r = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.3, slope + 0.15), mat);
    r.rotation.x = -Math.PI / 2 + s * Math.atan2(Hr - Hw, d / 2) * -1;
    r.rotation.x = s > 0 ? -(Math.PI / 2 - Math.atan2(Hr - Hw, d / 2)) : Math.PI / 2 - Math.atan2(Hr - Hw, d / 2);
    g.add(at(r, 0, (Hw + Hr) / 2, d / 2 + (s * d) / 4));
  }
  // pared de atrás y hastiales
  g.add(at(new THREE.Mesh(new THREE.PlaneGeometry(w, Hw), mat), 0, Hw / 2, d));
  const tri = new THREE.Shape(); tri.moveTo(-d / 2, 0); tri.lineTo(d / 2, 0); tri.lineTo(d / 2, Hw); tri.lineTo(0, Hr); tri.lineTo(-d / 2, Hw); tri.closePath();
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.ShapeGeometry(tri), mat); e.rotation.y = Math.PI / 2; g.add(at(e, sx * w / 2, 0, d / 2)); }
  // faldón delantero enrollado arriba
  const roll = cyl(0.09, w, m, 10); roll.rotation.z = Math.PI / 2; g.add(at(roll, 0, Hw + 0.05, 0));
  for (const sx of [-1, 0, 1]) g.add(at(cyl(0.035, Hw, lam('#4a4d3c'), 6), sx * w / 2, Hw / 2, 0)); // mástiles
  return g;
}
function camoNet(w, d) { // red de camuflaje sobre postes
  const g = new THREE.Group();
  const tex = once('net', () => canvasTex(256, 256, (c, W, H) => {
    c.clearRect(0, 0, W, H);
    let s = 11; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 260; i++) { c.fillStyle = ['#5d6a3a', '#7a7048', '#3c4429', '#8f8a5c'][i % 4]; c.beginPath(); c.ellipse(rnd() * W, rnd() * H, 6 + rnd() * 9, 3 + rnd() * 5, rnd() * 3, 0, Math.PI * 2); c.fill(); }
  }, true));
  tex.repeat.set(w / 2.5, d / 2.5);
  const geo = new THREE.PlaneGeometry(w, d, 12, 8);
  const P = geo.attributes.position;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i) / (w / 2), y = P.getY(i) / (d / 2); P.setZ(i, -0.35 * (1 - x * x) * (1 - y * y) + 0.05 * Math.sin(i)); }
  geo.computeVertexNormals();
  const net = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.4, side: THREE.DoubleSide }));
  net.rotation.x = -Math.PI / 2; g.add(at(net, 0, 2.6, d / 2));
  for (const sx of [-1, 1]) for (const sz of [0, 1]) g.add(at(cyl(0.04, 2.6, lam('#4a4d3c'), 6), sx * (w / 2 - 0.2), 1.3, sz * d));
  return g;
}
function wheel(r, wdt) { const g = new THREE.Group(); const t = cyl(r, wdt, lam('#1b1b1d'), 16); t.rotation.x = Math.PI / 2; g.add(t); const h = cyl(r * 0.5, wdt + 0.02, lam(ARMY_D), 10); h.rotation.x = Math.PI / 2; g.add(h); return g; }
function plate(num) { return new THREE.MeshLambertMaterial({ map: once('pl' + num, () => textTex([num], '#f2f2ee', INK, 256, 64, true)) }); }
// Camión militar de carga 6×6 (genérico), a lo largo de x, morro hacia +x
function truck(num = '41207') {
  const g = new THREE.Group(), paint = lam(ARMY), L = 7.4, W = 2.4;
  for (const x of [2.6, -0.9, -2.3]) for (const sz of [-1, 1]) g.add(at(wheel(0.55, 0.38), x, 0.55, sz * (W / 2 - 0.15)));
  g.add(at(box(L - 0.4, 0.35, W - 0.6, lam('#2c2e26')), 0, 0.9, 0)); // chasis
  g.add(at(box(1.3, 1.0, W - 0.1, paint), 2.95, 1.45, 0)); // morro
  g.add(at(box(1.5, 1.45, W, paint), 1.6, 1.95, 0)); // cabina
  g.add(at(box(0.05, 0.6, W - 0.3, std('#2c3a44', 0.15, 0.3)), 2.36, 2.25, 0)); // parabrisas
  for (const sz of [-1, 1]) g.add(at(box(0.8, 0.5, 0.04, std('#2c3a44', 0.15, 0.3)), 1.55, 2.25, sz * (W / 2 + 0.005)));
  g.add(at(box(0.15, 0.3, W + 0.1, lam('#2c2e26')), 3.65, 0.9, 0)); // paragolpes
  for (const sz of [-1, 1]) g.add(at(box(0.05, 0.12, 0.25, lam('#f4e9b0')), 3.62, 1.25, sz * 0.8)); // faros
  // caja con lona de camuflaje
  g.add(at(box(4.4, 0.5, W, paint), -1.3, 1.35, 0));
  const lona = new THREE.Mesh(new THREE.CylinderGeometry(W / 2, W / 2, 4.4, 16, 1, false, -Math.PI / 2, Math.PI), camo(2));
  lona.rotation.z = Math.PI / 2; lona.scale.set(1, 1, 1); g.add(at(lona, -1.3, 1.6, 0));
  g.add(at(box(4.4, 0.9, W, camo(2)), -1.3, 2.05, 0));
  const pm = plate(num);
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.14, 0.5), [pm, pm, pm, pm, pm, pm]), 3.73, 0.95, 0));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.14, 0.5), [pm, pm, pm, pm, pm, pm]), -3.52, 1.2, 0));
  return g;
}
// Todoterreno ligero militar (genérico)
function jeep(num = '20518') {
  const g = new THREE.Group(), paint = lam(ARMY), W = 1.8;
  for (const x of [1.35, -1.25]) for (const sz of [-1, 1]) g.add(at(wheel(0.4, 0.3), x, 0.4, sz * 0.78));
  g.add(at(box(4.0, 0.7, W, paint), 0, 0.85, 0));
  g.add(at(box(1.0, 0.25, W - 0.1, paint), 1.5, 1.28, 0));
  g.add(at(box(2.2, 0.85, W - 0.05, camo(1)), -0.7, 1.62, 0)); // capota de lona
  g.add(at(box(0.05, 0.55, W - 0.25, std('#2c3a44', 0.15, 0.3)), 0.45, 1.6, 0));
  g.add(at(wheel(0.36, 0.25), -2.12, 1.05, 0, Math.PI / 2)); // rueda de repuesto atrás
  const pm = plate(num);
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 0.42), [pm, pm, pm, pm, pm, pm]), 2.01, 0.75, 0));
  return g;
}
// Remolque aljibe (depósito de agua potable)
function waterTrailer() {
  const g = new THREE.Group();
  for (const sz of [-1, 1]) g.add(at(wheel(0.42, 0.3), 0, 0.42, sz * 0.95));
  g.add(at(box(3.4, 0.18, 1.6, lam('#2c2e26')), 0, 0.72, 0));
  const tex = once('agua', () => canvasTex(1024, 256, (c, W, H) => {
    c.fillStyle = ARMY; c.fillRect(0, 0, W, H);
    c.fillStyle = '#e9e4cf'; c.font = '900 70px "Courier New", monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('AGUA POTABLE', W * 0.25, H * 0.5); c.fillText('AGUA POTABLE', W * 0.75, H * 0.5);
  }));
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 3.1, 20), new THREE.MeshLambertMaterial({ map: tex }));
  tank.rotation.z = Math.PI / 2; tank.rotation.x = Math.PI / 2; g.add(at(tank, 0, 1.55, 0));
  for (const sx of [-1, 1]) { const cap = new THREE.Mesh(new THREE.SphereGeometry(0.75, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), lam(ARMY)); cap.rotation.z = -sx * Math.PI / 2; cap.scale.y = 0.25; g.add(at(cap, sx * 1.55, 1.55, 0)); }
  g.add(at(cyl(0.12, 0.12, lam(ARMY_D), 10), 0, 2.32, 0)); // boca de carga
  for (const x of [-1, 0, 1]) g.add(at(cyl(0.025, 0.2, std('#9a9ca0', 0.3, 0.7), 6), x * 0.6, 0.85, -0.7)); // grifos
  g.add(at(box(1.4, 0.08, 0.08, lam('#2c2e26')), 2.3, 0.6, 0)); // lanza
  return g;
}
function jerrycans(cols = 4, rows = 2, layers = 2) { // bidones militares de agua
  const g = new THREE.Group(), m = lam('#55603a');
  for (let l = 0; l < layers; l++) for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const c = new THREE.Group();
    c.add(at(box(0.17, 0.46, 0.34, m), 0, 0.23, 0));
    c.add(at(box(0.18, 0.06, 0.06, lam('#3a4128')), 0, 0.49, 0.1)); // asa
    c.add(at(box(0.18, 0.3, 0.02, lam('#48512f')), 0, 0.22, 0.165));
    g.add(at(c, -(cols - 1) * 0.1 + i * 0.2, l * 0.5, -(rows - 1) * 0.19 + j * 0.38));
  }
  return g;
}
function ammoCrates(n = 3) { // cajas de víveres (madera pintada)
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const c = box(0.8, 0.4, 0.5, lam(i % 2 ? '#5c5a3c' : '#6b6646'));
    g.add(at(c, (i % 2) * 0.82, Math.floor(i / 2) * 0.41 + 0.2, 0, (i % 3) * 0.05));
  }
  return g;
}

// ---------------------------------------------------------------- puestos completos
// Devuelve { group, people[] }. variant: número cualquiera (se elige el diseño con él). gy(x, z): suelo.
export function makeFeed(military, variant, gy = () => 0, compact = false) {
  const g = new THREE.Group(), people = [];
  const put = (o, x, z, ry = 0) => { o.position.set(x, gy(x, z), z); o.rotation.y = ry; g.add(o); return o; };
  const pp = (opts, x, z) => { const p = person({ ...opts, seed: x * 3.1 + z }); put(p, x, z, 0); people.push(p); return p; };
  const sk = (k) => SKIN[k % SKIN.length];
  const v = Math.abs(variant | 0) % 3;
  if (!military) {
    const shirts = [OLIVE, ORANGE, WHITE, '#2f6fb3'];
    const vol = (k, x, z, offer) => pp({ shirt: shirts[k % 4], pants: k % 2 ? '#2b2c30' : '#3b4a6b', skin: sk(k), hair: ['#2b1e15', '#6b4a2b', '#c9a15a', '#1a1a1a'][k % 4], hat: k % 3 === 0 ? 'cap' : null, vest: k % 4 === 1, offer }, x, z);
    if (v === 0 || compact) { // una carpa TENAX con dos mesas
      put(gazebo(6, 3, OLIVE, 'TENAX · AVITUALLAMIENTO'), 0, 0.4);
      put(table(2.4, WHITE, 'mix'), -1.4, 1.2); put(table(2.4, WHITE, 'mix'), 1.4, 1.2);
      put(cooler(ORANGE), 2.7, 2.6); put(crate('orange'), -2.5, 2.6); put(crate('banana'), -1.8, 2.7);
      vol(0, -2.2, 0.35, 'bottle'); vol(1, 0, 0.3, 'banana'); vol(2, 2.0, 0.4, 'bottle');
      vol(3, -0.8, 2.3, null);
      if (!compact) { put(pallet(), 4.2, 2.2); put(bin(), -4.0, 1.0); }
    } else if (v === 1) { // dos carpas (verde y naranja), palés de agua y mucha fruta
      put(gazebo(4.5, 3, OLIVE, 'TENAX'), -2.6, 0.4); put(gazebo(4.5, 3, ORANGE, 'AVITUALLAMIENTO'), 2.4, 0.4);
      put(table(1.8, WHITE, 'bottles'), -3.4, 1.2); put(table(1.8, WHITE, 'cups'), -1.6, 1.2);
      put(table(1.8, '#fbe3cf', 'oranges'), 1.5, 1.2); put(table(1.8, '#fbe3cf', 'bananas'), 3.3, 1.2);
      put(pallet(), -2.8, 2.9); put(pallet(2, 2, 2), 5.6, 1.8);
      put(crate('orange'), 1.0, 2.8); put(crate('orange'), 1.6, 2.8); put(crate('banana'), 3.4, 2.9);
      put(cooler(OLIVE), -0.4, 2.8); put(cooler(ORANGE), 0.1, 2.8); put(bin(), 6.0, 0.6); put(bin(), -5.6, 0.8);
      vol(0, -3.6, 0.3, 'bottle'); vol(1, -1.4, 0.35, 'bottle'); vol(2, 1.2, 0.3, 'orange'); vol(3, 3.4, 0.35, 'banana'); vol(4, 0.0, 2.2, null);
    } else { // mesas largas con sombrillas, neveras y bidones
      for (let k = -1; k <= 1; k++) { put(table(2.2, k ? WHITE : '#fbe3cf', k === -1 ? 'bottles' : k === 0 ? 'bars' : 'mix'), k * 3, 1.0); put(parasol(k ? WHITE : ORANGE), k * 3, 1.5); }
      put(cooler(ORANGE), -4.9, 1.5); put(cooler(OLIVE), -4.9, 2.1); put(cooler(ORANGE), 4.8, 1.7);
      put(crate('banana'), 0.5, 2.5); put(crate('orange'), -0.3, 2.5); put(pallet(2, 2, 3), -3, 3.2);
      vol(0, -3.2, 0.25, 'bottle'); vol(1, -0.5, 0.3, 'bar'); vol(2, 2.4, 0.3, 'banana'); vol(3, 3.6, 0.3, 'bottle');
    }
    // gente animando a los lados del puesto
    const fan = (k, x, z) => pp({ shirt: ['#d93a32', '#2f6fd0', '#f2c230', WHITE, ORANGE][k % 5], pants: ['#3b4a6b', '#2b2c30', '#6b5a43'][k % 3], skin: sk(k + 2), hair: ['#6b4a2b', '#1a1a1a', '#c9a15a'][k % 3], hat: k % 4 === 2 ? 'cap' : null, cheer: true }, x, z);
    fan(0, -6.1, 0.25); fan(1, 7.3, 0.3); fan(2, 8.0, 1.0); if (!compact) fan(3, -6.6, 1.3);
    put(feedSign(false), -7.5, 0.6, 0);
  } else {
    const sol = (k, x, z, offer, hat = k % 3 === 1 ? 'helmet' : 'patrol') => pp({ soldier: true, skin: sk(k + 1), hat, offer }, x, z);
    if (v === 0 || compact) { // tienda de campaña, camión detrás y aljibe
      put(tent(5.5, 4), 0, 0.6);
      put(table(2.4, null, 'mix', true), -1.3, 1.3); put(table(2.4, null, 'bottles', true), 1.3, 1.3);
      put(jerrycans(4, 2, 2), 3.6, 1.6);
      sol(0, -2.0, 0.4, 'bottle'); sol(1, 0.2, 0.35, 'orange'); sol(2, 2.3, 0.4, 'bottle');
      if (!compact) { put(truck('41207'), 0.5, 7.2); put(waterTrailer(), -5.2, 5.6, 0.1); sol(3, -4.8, 1.6, null); put(ammoCrates(3), -2.4, 3.3); }
    } else if (v === 1) { // dos tiendas bajo red de camuflaje, todoterreno y bidones
      put(camoNet(11, 5), 0, 0.3);
      put(tent(4.2, 3.5), -2.6, 1.0); put(tent(4.2, 3.5), 2.6, 1.0);
      put(table(2.2, null, 'bottles', true), -2.6, 1.6); put(table(2.2, null, 'oranges', true), 2.6, 1.6);
      put(jerrycans(5, 2, 3), -6.2, 1.6); put(jerrycans(3, 2, 2), 6.0, 1.4);
      put(jeep('20518'), 1.0, 7.0, 0.15); put(ammoCrates(4), -0.6, 3.0);
      sol(0, -3.4, 0.4, 'bottle'); sol(1, -1.8, 0.4, 'bottle'); sol(2, 1.9, 0.35, 'orange'); sol(4, 3.4, 0.4, 'banana'); sol(5, 0.2, 2.0, null, 'patrol');
    } else { // camión con la lona abierta sirviendo desde la caja, mesas delante y aljibe
      put(truck('38854'), -0.5, 3.4);
      put(table(2.4, null, 'mix', true), -2.2, 1.1); put(table(2.4, null, 'bottles', true), 0.4, 1.1); put(table(1.8, null, 'cups', true), 2.6, 1.1);
      put(waterTrailer(), 6.2, 2.4, 0.05); put(jerrycans(4, 2, 2), 4.0, 1.0); put(jeep('21730'), -7.2, 4.6, -0.2);
      sol(0, -2.8, 0.35, 'bottle'); sol(1, -0.6, 0.3, 'orange'); sol(2, 1.4, 0.35, 'bottle'); sol(3, 3.3, 0.4, 'banana'); sol(4, 6.2, 1.2, null, 'patrol');
    }
    // soldados animando a los lados
    sol(6, -6.4, 0.25, null, 'patrol').userData.cheer = true; sol(7, 7.3, 0.3, null, 'patrol').userData.cheer = true;
    sol(8, 8.0, 1.0, null, 'helmet').userData.cheer = true; if (!compact) sol(9, -7.0, 1.3, null, 'patrol').userData.cheer = true;
    put(feedSign(true), -8.5, 0.6, 0);
  }
  g.traverse((o) => { o.frustumCulled = true; });
  return { group: g, people };
}

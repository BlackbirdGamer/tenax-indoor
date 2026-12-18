// Aplica lo equipado en la tienda al ciclista 3D (three.js): colores de la equipación pintada en la textura de la
// piel (con la máscara models/kit_mask.png, que dice qué prenda es cada píxel) y de los materiales de casco, gafas,
// zapatillas y bici. Solo cambia colores: la forma es la del modelo de Blender.
// Los rótulos TENAX que venían en 3D (espalda y bici) se ocultan: el nombre de la marca equipada se pinta en la
// espalda del maillot (máscara models/kit_back.png: posición en la espalda de cada píxel) y en calcomanías planas
// pegadas al tubo diagonal y a las llantas.
import * as THREE from 'three';
import { ITEM, DEFAULT_COLORS } from './shop-data.js?v=203';
import { buildGear, paintGear } from './gear.js?v=203';
import { BRANDS } from './shop-brands.js?v=203';

const BRAND = Object.fromEntries(BRANDS.map((b) => [b.id, b]));
// rótulos TENAX en 3D del modelo, y casco y gafas de Blender (se cambian por los de gear.js, hechos a la medida de la cabeza)
const HIDE = new Set(['kit_jersey_white', 'bike_white', 'kit_helmet', 'kit_helmet_vent', 'kit_lens', 'kit_glassframe']);


// Regiones de la máscara (canal rojo / 16) → [hueco, clave de color]
const REGIONS = [null, ['maillot', 'm'], ['maillot', 's'], ['maillot', 'w'], ['maillot', 'a'], ['maillot', 't'],
  ['culote', 'b'], ['culote', 'h'], ['guantes', 'g'], ['guantes', 'ga'], ['calcetines', 'k'], ['calcetines', 'kb'],
  ['zapatillas', 'up'], ['calcetines', 'k']]; // 12: pie dentro de la zapatilla, 13: tobillo (calcetín); 14: piel (ver paintSkin)

// Materiales del modelo → [hueco, clave de color]
const MATS = {
  kit_shoes: ['zapatillas', 'up'], kit_sole: ['zapatillas', 'sole'],
  bike_frame: ['bici', 'frame'], bike_olive: ['bici', 'c1'], bike_orange: ['bici', 'c2'],
  bike_tape: ['bici', 'tape'], bike_saddle: ['bici', 'saddle'], bike_rim: ['bici', 'rim'],
  // ropa de montaña (MakeHuman CC0, en ciclista2_montana*.glb): camiseta holgada del color del maillot, pantalón ancho del culote
  mtb_jersey: ['maillot', 'm'], mtb_shorts: ['culote', 'b'],
};

const imgData = {};
function loadImgData(url) {
  if (!imgData[url]) {
    imgData[url] = new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => {
        const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
        const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
        res(g.getImageData(0, 0, c.width, c.height));
      };
      im.onerror = () => { delete imgData[url]; rej(new Error('Sin máscara ' + url)); };
      im.src = url;
    });
  }
  return imgData[url];
}
const loadMask = () => loadImgData('models/kit_mask.png?v=203');
const loadBack = () => loadImgData('models/kit_back.png?v=203');
const loadLimb = () => loadImgData('models/kit_limb.png?v=203');
const loadPos = () => loadImgData('models/kit_pos.png?v=203');

// Dibujos del maillot (sobre el color principal): p = { type, c, ... }. x = lado (+ izquierda), h = altura de pie (m).
// Devuelve la mezcla 0..1 del color del dibujo, con borde suavizado (E m) para que no salga dentado.
const E = 0.004;
const edge = (d) => Math.max(0, Math.min(1, 0.5 - d / E)); // d < 0 dentro, > 0 fuera
// raya de anchura w cada 2w a lo largo de v (1 dentro de la raya, 0 fuera, con el borde suavizado)
const stripe = (v, w) => { const f = ((v / w) % 2 + 2) % 2; return edge(f >= 1 ? -Math.min(f - 1, 2 - f) * w : Math.min(1 - f, f) * w); };
// sock = true: calcetín (la pierna va de 0,1 a 0,4 m de altura)
function patternMix(p, x, h, front, sock) {
  switch (p.type) {
    case 'bandas': return stripe(h - 1.0, p.w || 0.06); // rayas horizontales
    case 'degradado': return sock ? Math.max(0, Math.min(1, (0.36 - h) / 0.22)) : Math.max(0, Math.min(1, (1.5 - h) / 0.45));
    case 'diagonal': { // banda del hombro derecho a la cadera izquierda (y al revés detrás)
      const xx = front ? x : -x;
      return edge(Math.abs(h - (1.25 - xx * 1.35)) * 0.6 - (p.w || 0.045) * 0.6);
    }
    case 'lunares': {
      const g = p.g || 0.045, r = p.r || 0.012;
      const row = Math.round(h / g), ox = row % 2 ? g / 2 : 0;
      const dx = x - (Math.round((x - ox) / g) * g + ox), dy = h - row * g;
      return edge(Math.hypot(dx, dy) - r);
    }
    case 'pecho': return edge((p.h || 1.36) - h); // banda ancha arriba (pecho, hombros y espalda)
    case 'cintura': return edge(h - (p.h || 1.2)); // banda ancha abajo
    case 'verticales': return stripe(x + 0.5, p.w || 0.03);
    case 'chevron': return stripe(h + Math.abs(sock ? Math.abs(x) - 0.11 : x) * 0.9, p.w || 0.04); // uves
    case 'cuadros': { const w = p.w || 0.045; return Math.abs(stripe(x + 0.5, w) - stripe(h, w)); }
    case 'bicolor': return edge(-x); // mitad izquierda del ciclista de otro color
    default: return 0;
  }
}

const EYE_PUPIL = 0.16, EYE_IRIS = 0.36;
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

// Colores elegidos para cada hueco: { maillot: {m:'#..',...}, ... } a partir de { hueco: idProducto }
export function lookColors(equip, bikeKind) {
  const out = {};
  for (const [slot, id] of Object.entries(equip || {})) {
    const it = ITEM[id];
    if (it?.colors) out[slot] = it.colors;
  }
  // Inicio «de calle»: manos sin guantes (se pintan del color de la piel)
  if (equip?.__bareHands) { out.guantes = { g: '#d89a7a', ga: '#d89a7a' }; out.bareHands = true; }
  // de calle: el calcetín se pinta del color del pantalón de chándal; si la pierna asoma por el puño del tobillo, no se nota
  if (equip?.__bareHands) {
    const pants = ITEM[equip?.calle_abajo]?.colors?.c1 || DEFAULT_COLORS.calle_abajo?.c1 || '#5b5e63';
    out.calcetines = { k: pants, kb: pants };
    out.zapatillas = { ...(out.zapatillas || DEFAULT_COLORS.zapatillas), up: pants }; // el pie dentro de la zapatilla de calle, también del color del pantalón
  }
  // De calle: el maillot, el culote y los calcetines de la piel se pintan del color de la ropa de calle. Si al moverse
  // asoma un poco el cuerpo por la tela (omóplatos, tobillos), no se nota.
  const st = equip?.__street;
  if (st) {
    out.maillot = { m: st.top, s: st.top, w: st.top, a: st.top, t: st.top };
    out.culote = { b: st.bot, h: st.bot };
    out.calcetines = { k: st.bot, kb: st.bot };
    out.street = true;
  }
  const bk = bikeKind === 'montana' ? 'bici_montana' : 'bici_carretera';
  out.bici = out[bk] || null;
  // Ropa adecuada a cada disciplina (norma del CEO, 18-dic): en contrarreloj, mono de una pieza (culote del color del
  // maillot, sin corte en la cintura) y casco de crono; en montaña, casco de montaña con visera; en carretera, nunca el de
  // crono ni el de montaña (pasan a su versión de carretera). Los colores y la talla del casco comprado se respetan.
  out.disc = st ? 'calle' : bikeKind === 'montana' ? 'mtb' : out.bici?.tt ? 'tt' : 'ruta';
  if (!st) {
    const cas = { ...(out.casco || DEFAULT_COLORS.casco) };
    if (out.disc === 'tt') cas.shape = 'aero';
    else if (out.disc === 'mtb') cas.shape = 'mtb';
    else if (cas.shape === 'aero') cas.shape = 'aerocarretera';
    else if (cas.shape === 'mtb') cas.shape = 'carretera';
    out.casco = cas;
  }
  // montaña: el maillot y el culote pintados en la piel van del color de la camiseta y del pantalón, por si asoman
  if (out.disc === 'mtb') {
    const mj = { ...DEFAULT_COLORS.maillot, ...(out.maillot || {}) }, cu = { ...DEFAULT_COLORS.culote, ...(out.culote || {}) };
    out.maillot = { ...mj, s: mj.m, w: mj.m, a: mj.m, t: mj.m };
    out.culote = { b: cu.b, h: cu.b };
  }
  if (out.disc === 'tt') {
    const mj = { ...DEFAULT_COLORS.maillot, ...(out.maillot || {}) };
    out.culote = { b: mj.m, h: mj.s };
    out.skinsuit = true;
  }
  // marcas y color de los rótulos
  const jer = ITEM[equip?.maillot], bike = ITEM[equip?.[bk]];
  out.jerseyBrand = jer?.brand || 'tenax';
  out.jerseyLogo = jer?.colors?.logo || (jer?.colors ? contrast(jer.colors.m) : '#f1f0ea');
  if (st) out.jerseyLogo = st.top;
  out.bikeBrand = bike?.brand || 'tenax';
  out.bikeLogo = bike?.colors?.logo || (bike?.colors ? contrast(bike.colors.frame) : '#f0f0ee');
  const bd = ITEM[equip?.bidon];
  out.bidonBrand = bd?.brand || 'tenax';
  const wh = ITEM[equip?.ruedas];
  if (wh?.colors) { out.wheelBrand = wh.brand; out.wheelLogo = wh.colors.logo || contrast(wh.colors.rim); }
  return out;
}
const lum = (h) => { const [r, g, b] = hexRgb(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
export const contrast = (h) => (h && lum(h) > 0.55 ? '#16181c' : '#f4f4f0');

// Dibuja el logotipo (trazos) de una marca centrado en (cx, cy), cabiendo en w x h
function drawWord(g, brand, cx, cy, w, h, color) {
  const wd = BRAND[brand]?.word || BRAND.tenax.word;
  const k = Math.min(w / wd.w, h / wd.h);
  g.save();
  g.translate(cx - (wd.w * k) / 2, cy - (wd.h * k) / 2);
  g.scale(k, k);
  g.fillStyle = color;
  g.fill(new Path2D(wd.d));
  g.restore();
}

// Pinta el ciclista (gltf.scene) con lo equipado. equip = { hueco: idProducto }
export async function applyKit(root, equip, bikeKind) {
  if (!root) return;
  const look = lookColors(equip, bikeKind);
  let skin = null;
  const logos = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m) continue;
      if (m.name === 'rider_skin' && m.map) skin = m;
      if (HIDE.has(m.name)) { m.visible = false; if (m.name === 'bike_white') logos.push(o); continue; }
      const k = MATS[m.name];
      if (!k || !m.color) continue;
      if (!m.userData.c0) m.userData.c0 = m.color.clone();
      if (m.name.startsWith('mtb_') && m.map) { m.map = null; m.needsUpdate = true; }
      const hex = look[k[0]]?.[k[1]];
      if (hex) m.color.set(hex); else m.color.copy(m.userData.c0);
    }
  });
  root.traverse((o) => { if (o.isMesh && o.material?.name === 'kit_shoes') trimShoe(o); });
  try {
    const hel = ITEM[equip?.casco], cas = look.casco || DEFAULT_COLORS.casco, gaf = look.gafas || DEFAULT_COLORS.gafas;
    const brand = hel?.brand || 'tenax';
    paintGear(buildGear(root), { shell: cas.shell, vent: cas.vent, word: contrast(cas.shell), brand, lens: gaf.lens, frame: gaf.frame, shape: cas.shape || '', size: cas.size || 1 },
      (g, cx, cy, w, h, color) => drawWord(g, brand, cx, cy, w, h, color));
  } catch (e) { console.warn('Casco y gafas', e); }
  try { deepRims(root, look); } catch (e) { console.warn('Ruedas', e); }
  try { bikeDecals(root, logos, look); } catch (e) { console.warn('Rótulos de la bici', e); }
  try { frameTubes(root, look); } catch (e) { console.warn('Cuadro de la bici', e); }
  try { await paintBottle(root, look); } catch (e) { console.warn('Bidón', e); }
  try { ttCockpit(root, look); } catch (e) { console.warn('Acoples', e); }
  if (skin) await paintSkin(skin, look).catch((e) => console.warn('No se pudo pintar la equipación', e));
}

// La zapatilla del modelo (MakeHuman) sube como una caña hasta media pantorrilla y tapaba el calcetín: se recorta a la
// altura del tobillo para que se vea el calcetín pintado en la pierna (y el color de la zapatilla no lo pise).
const SHOE_TOP = 0.118; // m sobre la suela
function trimShoe(mesh) {
  const g = mesh.geometry;
  if (g.userData.trimmed || !g.index) return;
  const pos = g.attributes.position, idx = g.index.array;
  let y0 = Infinity;
  for (let i = 0; i < pos.count; i++) y0 = Math.min(y0, pos.getY(i));
  const keep = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (Math.max(pos.getY(a), pos.getY(b), pos.getY(c)) - y0 <= SHOE_TOP) keep.push(a, b, c);
  }
  g.setIndex(keep);
  // un poco más ancha (3 %) para que el pie no asome a través de la zapatilla
  for (const sx of [-1, 1]) {
    let cx = 0, cz = 0, n = 0;
    for (let i = 0; i < pos.count; i++) if (Math.sign(pos.getX(i)) === sx) { cx += pos.getX(i); cz += pos.getZ(i); n++; }
    if (!n) continue;
    cx /= n; cz /= n;
    for (let i = 0; i < pos.count; i++) {
      if (Math.sign(pos.getX(i)) !== sx) continue;
      pos.setX(i, cx + (pos.getX(i) - cx) * 1.03); pos.setZ(i, cz + (pos.getZ(i) - cz) * 1.03);
      pos.setY(i, y0 + (pos.getY(i) - y0) * 1.03);
    }
  }
  pos.needsUpdate = true;
  g.userData.trimmed = true;
}

// ---------- cuadro: tubos más anchos y con más canto según el nivel de la bici (alu fino → carbono enorme) ----------
// Cada tubo del cuadro es una pieza suelta de la malla: se halla su eje y se ensancha alrededor de él, más en alto
// (canto, como un tubo aero) que de lado. Las franjas de color y las calcomanías siguen al tubo más cercano.
const TUBE_MAT = { alu: [0.42, 0.35], acero: [0.32, 0.55], carbono: [0.16, 0.05] };
function tubeParts(mesh) {
  const g = mesh.geometry, pos = g.attributes.position, n = pos.count;
  const par = Array.from({ length: n }, (_, i) => i);
  const fd = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const un = (a, b) => { par[fd(a)] = fd(b); };
  const idx = g.index ? g.index.array : null;
  if (idx) for (let t = 0; t < idx.length; t += 3) { un(idx[t], idx[t + 1]); un(idx[t], idx[t + 2]); }
  const seen = new Map();
  for (let i = 0; i < n; i++) {
    const k = `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
    if (seen.has(k)) un(i, seen.get(k)); else seen.set(k, i);
  }
  const groups = new Map();
  for (let i = 0; i < n; i++) { const r = fd(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); }
  const parts = [], of = new Int32Array(n);
  for (const vs of groups.values()) {
    const c = new THREE.Vector3();
    for (const i of vs) c.add(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
    c.divideScalar(vs.length);
    // eje: componente principal (iteración de potencia sobre la covarianza)
    const C = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (const i of vs) {
      const d = [pos.getX(i) - c.x, pos.getY(i) - c.y, pos.getZ(i) - c.z];
      for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) C[r * 3 + q] += d[r] * d[q];
    }
    let a = new THREE.Vector3(0.3, 0.8, 0.5);
    for (let it = 0; it < 30; it++) a = new THREE.Vector3(C[0] * a.x + C[1] * a.y + C[2] * a.z, C[3] * a.x + C[4] * a.y + C[5] * a.z, C[6] * a.x + C[7] * a.y + C[8] * a.z).normalize();
    let lo = Infinity, hi = -Infinity;
    for (const i of vs) { const t = (pos.getX(i) - c.x) * a.x + (pos.getY(i) - c.y) * a.y + (pos.getZ(i) - c.z) * a.z; lo = Math.min(lo, t); hi = Math.max(hi, t); }
    const es = new THREE.Vector3(1, 0, 0).addScaledVector(a, -a.x);
    if (es.lengthSq() < 0.05) es.set(0, 1, 0).addScaledVector(a, -a.y); // pieza de lado a lado (caja del pedalier)
    es.normalize();
    const ep = new THREE.Vector3().crossVectors(a, es).normalize();
    let rad = 0;
    for (const i of vs) rad = Math.max(rad, Math.abs((pos.getX(i) - c.x) * es.x + (pos.getY(i) - c.y) * es.y + (pos.getZ(i) - c.z) * es.z));
    const p = { c, a, es, ep, lo, hi, rad: rad || 0.01, side: Math.abs(c.x) > 0.01, cross: Math.abs(a.x) > 0.7 };
    for (const i of vs) of[i] = parts.length;
    parts.push(p);
  }
  return { parts, of };
}
function tubeFactors(p, W, D) {
  if (p.cross) return [1 + (W - 1) * 0.6, 1 + (W - 1) * 0.6]; // caja del pedalier: algo más gorda
  if (p.side) return [1 + (W - 1) * 0.35, 1 + (D - 1) * 0.3]; // vainas y horquilla: menos
  return [W, D];
}
function moveOnTube(p, W, D, x, y, z, out) {
  const [w, d] = tubeFactors(p, W, D);
  const dx = x - p.c.x, dy = y - p.c.y, dz = z - p.c.z;
  const t = dx * p.a.x + dy * p.a.y + dz * p.a.z, s = dx * p.es.x + dy * p.es.y + dz * p.es.z, q = dx * p.ep.x + dy * p.ep.y + dz * p.ep.z;
  return out.copy(p.c).addScaledVector(p.a, t).addScaledVector(p.es, s * w).addScaledVector(p.ep, q * d);
}
function nearestTube(parts, x, y, z) {
  let best = null, bd = Infinity;
  for (const p of parts) {
    if (p.side || p.cross) continue;
    const dx = x - p.c.x, dy = y - p.c.y, dz = z - p.c.z;
    const t = Math.max(p.lo, Math.min(p.hi, dx * p.a.x + dy * p.a.y + dz * p.a.z));
    const d = Math.sqrt((dx - p.a.x * t) ** 2 + (dy - p.a.y * t) ** 2 + (dz - p.a.z * t) ** 2) / p.rad; // en radios del tubo
    if (d < bd) { bd = d; best = p; }
  }
  return best && { p: best, score: bd };
}
// Ruedas en el espacio del cuadro: centro (y, z), radio exterior de la cubierta y medio ancho
function wheelsIn(root, fr) {
  root.updateMatrixWorld(true);
  const out = [];
  root.traverse((o) => {
    if (!o.isMesh || o.material?.name !== 'bike_tire') return;
    const g = o.geometry; g.computeBoundingBox();
    const b = g.boundingBox, c = new THREE.Vector3(), q = new THREE.Vector3();
    b.getCenter(c);
    const pos = g.attributes.position;
    let R = 0, hx = 0;
    for (let i = 0; i < pos.count; i++) { q.fromBufferAttribute(pos, i); R = Math.max(R, Math.hypot(q.y - c.y, q.z - c.z)); hx = Math.max(hx, Math.abs(q.x - c.x)); }
    const w = fr.worldToLocal(o.localToWorld(c.clone()));
    const sc = o.getWorldScale(new THREE.Vector3()).y / fr.getWorldScale(new THREE.Vector3()).y;
    out.push({ y: w.y, z: w.z, R: R * sc, hx: hx * sc });
  });
  return out;
}
// Ningún tubo puede tocar la cubierta: lo que caiga dentro del círculo de la rueda (más 1,2 cm de holgura) se aparta;
// así los cuadros gordos hacen el recorte curvo junto a la rueda trasera, como los de verdad. Horquilla y vainas
// van a los lados de la rueda: solo se impide que se metan hacia dentro.
const WHEEL_GAP = 0.012;
function clearWheels(wheels, v, side) {
  for (const w of wheels) {
    const dy = v.y - w.y, dz = v.z - w.z, d = Math.hypot(dy, dz), lim = w.R + WHEEL_GAP;
    if (d >= lim) continue;
    if (side) { const m = w.hx + 0.004; if (Math.abs(v.x) < m) v.x = Math.sign(v.x || 1) * m; continue; }
    if (d < 1e-6) continue;
    v.y = w.y + (dy / d) * lim; v.z = w.z + (dz / d) * lim;
  }
}
// Bidón: va pegado al tubo diagonal, así que se aparta lo que crece el tubo; colores y escudo + nombre de su marca
function frameBottle(fr, st, W, D) {
  const bo = st.bottle;
  if (!bo) return;
  const p = bo.tube;
  const v = new THREE.Vector3();
  moveOnTube(p, W, D, bo.contact.x, bo.contact.y, bo.contact.z, v);
  clearWheels(st.wheels, v, false);
  bo.mesh.position.copy(bo.pos0).add(v.sub(bo.contact));
}
// Contrarreloj: sillín 6,5 cm adelante y 1 cm más alto; la tija se inclina (más arriba, más se adelanta)
const TT_SEAT = { dz: 0.065, dy: 0.01, y0: 0.8, y1: 0.94 };
function seatShift(v, y0) {
  const k = Math.max(0, Math.min(1, (y0 - TT_SEAT.y0) / (TT_SEAT.y1 - TT_SEAT.y0)));
  v.z += TT_SEAT.dz * k; v.y += TT_SEAT.dy * k;
}
// Puesto de mando de contrarreloj (medidas del DEPARTAMENTO de Diseño, espacio de la bici: x derecha, y arriba, z delante):
// manillar de cabra, reposabrazos bajo los codos (y 0,91: en el render el antebrazo queda 3 cm más alto que la medida; z 0,37; x ±0,118) y acoples hasta las manos (z 0,33 → 0,66, x ±0,055)
function ttCockpit(root, look) {
  let fr = null, tape = null, saddle = null, light = null;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const n = o.material?.name;
    if (n === 'bike_frame' && !fr) fr = o; else if (n === 'bike_tape' && !tape) tape = o;
    else if (n === 'bike_saddle' && !saddle) saddle = o; else if (n === 'bike_light' && !light) light = o;
  });
  if (!fr) return;
  const tt = !!look.bici?.tt;
  let ck = fr.parent.getObjectByName('tt_cockpit');
  if (tt && !ck) ck = buildCockpit(fr.parent, look);
  if (ck) ck.visible = tt;
  if (ck && tt) { ck.userData.bar.color.set(look.bici?.tape || '#17181b'); ck.userData.pad.color.set(look.bici?.saddle || '#1d1e21'); }
  if (tape) tape.visible = !tt; // fuera el manillar de carretera
  for (const [m, k] of [[saddle, 1], [light, 0.45]]) {
    if (!m) continue;
    if (!m.userData.p0) m.userData.p0 = m.position.clone();
    m.position.copy(m.userData.p0);
    if (tt) { m.position.z += TT_SEAT.dz * k; m.position.y += TT_SEAT.dy * k; }
  }
}
function buildCockpit(parent, look) {
  const g = new THREE.Group(); g.name = 'tt_cockpit';
  const bar = new THREE.MeshStandardMaterial({ color: '#17181b', roughness: 0.35, metalness: 0.1 });
  const pad = new THREE.MeshStandardMaterial({ color: '#1d1e21', roughness: 0.85 });
  const tube = (pts, r, mat) => {
    const c = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const m = new THREE.Mesh(new THREE.TubeGeometry(c, 24, r, 10, false), mat); m.castShadow = true; g.add(m); return m;
  };
  // potencia y manillar de cabra (cuernos hacia delante y un poco abajo)
  tube([[0, 0.805, 0.47], [0, 0.825, 0.51], [0, 0.83, 0.53]], 0.016, bar);
  for (const sx of [1, -1]) {
    tube([[0, 0.83, 0.53], [sx * 0.09, 0.83, 0.535], [sx * 0.18, 0.828, 0.56], [sx * 0.2, 0.82, 0.62], [sx * 0.2, 0.8, 0.66]], 0.012, bar);
    // pata del reposabrazos: del manillar hacia atrás y arriba
    tube([[sx * 0.11, 0.83, 0.53], [sx * 0.115, 0.87, 0.45], [sx * 0.118, 0.9, 0.38]], 0.009, bar);
    // reposabrazos
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.016, 0.1), pad);
    p.position.set(sx * 0.118, 0.91, 0.37); g.add(p);
    const cup = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.006, 0.104), bar);
    cup.position.set(sx * 0.118, 0.901, 0.37); g.add(cup);
    // acople: sale bajo el reposabrazos, recto hacia delante y con la punta curvada hacia arriba
    tube([[sx * 0.1, 0.9, 0.34], [sx * 0.07, 0.925, 0.42], [sx * 0.056, 0.935, 0.52], [sx * 0.055, 0.94, 0.62], [sx * 0.055, 0.96, 0.665], [sx * 0.055, 0.98, 0.672]], 0.0105, bar);
  }
  g.userData = { bar, pad };
  parent.add(g);
  return g;
}
function frameTubes(root, look) {
  let fr = null;
  root.traverse((o) => { if (!fr && o.isMesh && o.material?.name === 'bike_frame') fr = o; });
  if (!fr) return;
  const tubo = look.bici?.tubo || { w: 0.85, d: 0.85, mat: 'alu' }; // TENAX de serie: aluminio fino
  const W = tubo.w || 1, D = tubo.d || 1, tt = !!look.bici?.tt, key = `${W},${D},${tt}`;
  const m = fr.material;
  const [ro, me] = TUBE_MAT[tubo.mat] || TUBE_MAT.alu;
  m.roughness = ro; m.metalness = me; m.needsUpdate = true;
  let st = fr.userData.tubes;
  if (!st) {
    const meshes = [fr];
    fr.parent.traverse((o) => { if (o.isMesh && o !== fr && o.parent === fr.parent && /^bike_(olive|orange)$/.test(o.material?.name)) meshes.push(o); });
    for (const o of meshes) { if (!o.geometry.userData.tubeOwn) { o.geometry = o.geometry.clone(); o.geometry.userData.tubeOwn = true; } o.userData.p0 = o.geometry.attributes.position.array.slice(); }
    st = fr.userData.tubes = { meshes, ...tubeParts(fr), key: '', wheels: wheelsIn(root, fr) };
    // franjas de color: cada pieza entera va con el tubo del cuadro más cercano a su centro (si no, se rasgan)
    // (una pieza que no abraza ningún tubo, como el remate entre la pipa y el diagonal, crece sobre su propio centro)
    for (const o of meshes.slice(1)) {
      const t = tubeParts(o);
      o.userData.tubeOf = t.parts.map((q) => { const n = nearestTube(st.parts, q.c.x, q.c.y, q.c.z); return n && n.score <= 1.6 ? n.p : { own: q.c }; });
      o.userData.partOf = t.of;
    }
    let bm = null;
    fr.parent.traverse((o) => { if (!bm && o.isMesh && o.material?.name === 'bike_bottle') bm = o; });
    if (bm && bm.parent === fr.parent) {
      const bp = tubeParts(bm), pos = bm.geometry.attributes.position;
      let all = bp.parts[0];
      for (const q of bp.parts) if (q.hi - q.lo > all.hi - all.lo) all = q;
      const tube = nearestTube(st.parts, all.c.x, all.c.y, all.c.z)?.p;
      if (tube) {
        let best = null, bd = Infinity;
        const q = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
          q.fromBufferAttribute(pos, i);
          const d = q.clone().sub(tube.c), t = d.dot(tube.a), r = d.addScaledVector(tube.a, -t).length();
          if (r < bd) { bd = r; best = q.clone(); }
        }
        st.bottle = { mesh: bm, tube, contact: best, pos0: bm.position.clone() };
      }
    }
  }
  if (st.key === key) return;
  st.key = key;
  const v = new THREE.Vector3();
  for (const o of st.meshes) {
    const pos = o.geometry.attributes.position, p0 = o.userData.p0;
    for (let i = 0; i < pos.count; i++) {
      const x = p0[i * 3], y = p0[i * 3 + 1], z = p0[i * 3 + 2];
      const p = o === fr ? st.parts[st.of[i]] : o.userData.tubeOf[o.userData.partOf[i]];
      if (!p) continue;
      if (p.own) { const k = 1; /* remates sueltos: no crecen (en los cuadros gordos quedan dentro del tubo) */ v.set(p.own.x + (x - p.own.x) * k, p.own.y + (y - p.own.y) * k, p.own.z + (z - p.own.z) * k); }
      else moveOnTube(p, W, D, x, y, z, v);
      clearWheels(st.wheels, v, !!p.side);
      if (tt && o === fr && !p.side && p.c.y > 0.76 && p.c.z < -0.1) seatShift(v, y); // tija inclinada hacia delante
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    o.geometry.computeVertexNormals();
    o.geometry.computeBoundingSphere();
  }
  frameBottle(fr, st, W, D);
  // calcomanías del cuadro: siguen al tubo y crecen con el canto
  for (const o of fr.parent.children) {
    if (o.name !== 'brand_decal') continue;
    if (!o.userData.b0) o.userData.b0 = { p: o.position.clone(), s: o.scale.clone() };
    const b = o.userData.b0, p = nearestTube(st.parts, 0, b.p.y, b.p.z)?.p;
    if (!p) continue;
    moveOnTube(p, W, D, b.p.x, b.p.y, b.p.z, v);
    o.position.copy(v).setX(Math.sign(b.p.x) * (Math.abs(b.p.x) - 0.0008) * tubeFactors(p, W, D)[0] + Math.sign(b.p.x) * 0.0008);
    const k = Math.min(1 + (D - 1) * 0.55, 1.9);
    o.scale.copy(b.s).multiplyScalar(k);
  }
}

// ---------- bidón: cuerpo y tapón del color de la marca, con su escudo y su nombre a cada lado ----------
async function paintBottle(root, look) {
  let bm = null;
  root.traverse((o) => { if (!bm && o.isMesh && o.material?.name === 'bike_bottle') bm = o; });
  if (!bm) return;
  const c = look.bidon || DEFAULT_COLORS.bidon, brand = look.bidonBrand || 'tenax';
  let b = bm.userData.bidon;
  if (!b) {
    const g = bm.geometry = bm.geometry.clone();
    const pos = g.attributes.position;
    // eje del bidón y tapón (el extremo estrecho)
    const P = tubeParts(bm).parts.reduce((a, q) => (q.hi - q.lo > a.hi - a.lo ? q : a));
    const ts = [];
    let lo = Infinity, hi = -Infinity, R = 0;
    const q = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) { q.fromBufferAttribute(pos, i).sub(P.c); const t = q.dot(P.a); ts.push(t); lo = Math.min(lo, t); hi = Math.max(hi, t); R = Math.max(R, q.addScaledVector(P.a, -t).length()); }
    // el tapón está en el extremo donde el radio es menor
    let rLo = 0, rHi = 0;
    for (let i = 0; i < pos.count; i++) {
      q.fromBufferAttribute(pos, i).sub(P.c); const t = ts[i], r = q.addScaledVector(P.a, -t).length();
      if (t < lo + 0.02) rLo = Math.max(rLo, r); if (t > hi - 0.02) rHi = Math.max(rHi, r);
    }
    const up = rLo < rHi ? P.a.clone().negate() : P.a.clone(); // hacia el tapón
    const capFrom = rLo < rHi ? (t) => t < lo + (hi - lo) * 0.24 : (t) => t > hi - (hi - lo) * 0.24;
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
    const m = bm.material = bm.material.clone();
    m.vertexColors = true; m.color.set('#ffffff'); m.roughness = 0.45; m.metalness = 0;
    // calcomanías curvas a los dos lados (CylinderGeometry: eje Y = hacia el tapón, X = lado de la bici)
    const cv = document.createElement('canvas'); cv.width = 192; cv.height = 512;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const dm = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.2, depthWrite: false, roughness: 0.45,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const L = (hi - lo) * 0.62, mid = (lo + hi) / 2 + (rLo < rHi ? 1 : -1) * (hi - lo) * 0.06;
    const X = new THREE.Vector3(1, 0, 0), Y = up, Z = new THREE.Vector3().crossVectors(X, Y);
    const basis = new THREE.Matrix4().makeBasis(X, Y, Z);
    for (const sx of [1, -1]) {
      const span = 1.6, th0 = (sx > 0 ? Math.PI / 2 : -Math.PI / 2) - span / 2;
      const dg = new THREE.CylinderGeometry(R + 0.0009, R + 0.0009, L, 16, 1, true, th0, span);
      if (sx > 0) { const uv = dg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); } // si no, se lee al revés
      const d = new THREE.Mesh(dg, dm);
      d.quaternion.setFromRotationMatrix(basis);
      d.position.copy(P.c).addScaledVector(P.a, mid);
      d.name = 'bottle_decal'; d.frustumCulled = false;
      bm.add(d);
    }
    b = bm.userData.bidon = { ts, capFrom, cv, tex, key: '' };
  }
  const key = [c.b, c.c, c.logo, brand].join();
  if (b.key === key) return;
  b.key = key;
  const col = bm.geometry.attributes.color, body = new THREE.Color(c.b), cap = new THREE.Color(c.c);
  for (let i = 0; i < col.count; i++) { const k = b.capFrom(b.ts[i]) ? cap : body; col.setXYZ(i, k.r, k.g, k.b); }
  col.needsUpdate = true;
  const g = b.cv.getContext('2d');
  g.clearRect(0, 0, 192, 512);
  // escudo arriba (derecho) y el nombre a lo largo del bidón, de abajo arriba
  try { g.drawImage(await symbolImg(brand), 36, 14, 120, 120); } catch { /* sin escudo */ }
  g.save(); g.translate(96, 330); g.rotate(-Math.PI / 2);
  drawWord(g, brand, 0, 0, 340, 120, c.logo || contrast(c.b));
  g.restore();
  b.tex.needsUpdate = true;
}

// ---------- rótulos de la bici: calcomanías planas donde estaban las letras 3D ----------
function decalMat() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.25, depthWrite: false, roughness: 0.5,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  return { c, tex, mat };
}
function bikeDecals(root, logos, look) {
  let d = root.userData.decals;
  if (!d) {
    // cuadro con la marca de la bici; ruedas con la marca de las ruedas (si son las de serie, la de la bici)
    d = root.userData.decals = { frame: decalMat(), wheel: decalMat(), key: '' };
    for (const o of logos) addDecals(o, d.frame.mat, d.wheel.mat);
  }
  const wb = look.wheelBrand || look.bikeBrand, wl = look.wheelBrand ? look.wheelLogo : look.bikeLogo;
  const key = [look.bikeBrand, look.bikeLogo, wb, wl].join();
  if (d.key === key) return;
  d.key = key;
  for (const [t, b, col] of [[d.frame, look.bikeBrand, look.bikeLogo], [d.wheel, wb, wl]]) {
    const g = t.c.getContext('2d');
    g.clearRect(0, 0, 512, 128);
    drawWord(g, b, 256, 64, 500, 112, col);
    t.tex.needsUpdate = true;
  }
}

// ---------- ruedas: llanta de carbono con el perfil elegido (y rueda lenticular detrás si es de disco) ----------
function deepRims(root, look) {
  const w = look.ruedas || DEFAULT_COLORS.ruedas;
  const wheels = new Map();
  root.traverse((o) => { if (o.isMesh && o.material?.name === 'bike_rim' && o.parent) wheels.set(o.parent, o); });
  for (const [node, rimMesh] of wheels) {
    let rd = node.userData.deepRim;
    if (!rd) {
      const pos = rimMesh.geometry.attributes.position;
      let r = 0;
      for (let i = 0; i < pos.count; i++) r = Math.max(r, Math.hypot(pos.getY(i), pos.getZ(i)));
      const mat = new THREE.MeshPhysicalMaterial({ color: 0x17181b, roughness: 0.32, metalness: 0.1, clearcoat: 0.7, clearcoatRoughness: 0.2, side: THREE.DoubleSide });
      rd = node.userData.deepRim = { r: r - 0.002, mat, mesh: null, disc: null, depth: -1, isRear: /rear/i.test(node.name) };
    }
    rd.mat.color.set(w.rim);
    rimMesh.material.color.set(w.rim);
    if (rd.depth !== w.depth) {
      if (rd.mesh) { node.remove(rd.mesh); rd.mesh.geometry.dispose(); }
      const R = rd.r, D = w.depth, W0 = 0.0112;
      // sección de la llanta (radio, ancho): ancha en el borde del neumático y redondeada hacia los radios
      const prof = [[R, -W0], [R - D * 0.55, -W0 * 0.97], [R - D * 0.9, -W0 * 0.7], [R - D, -W0 * 0.3], [R - D, W0 * 0.3], [R - D * 0.9, W0 * 0.7], [R - D * 0.55, W0 * 0.97], [R, W0]];
      const g = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 96);
      rd.mesh = new THREE.Mesh(g, rd.mat);
      rd.mesh.rotation.z = Math.PI / 2; // el eje del torno (y) pasa a ser el de la rueda (x)
      rd.mesh.name = 'deep_rim'; rd.mesh.frustumCulled = false;
      node.add(rd.mesh);
      rd.depth = w.depth;
    }
    const wantDisc = !!w.disc && rd.isRear;
    if (wantDisc && !rd.disc) {
      const R = rd.r - 0.004;
      const prof = [[0.012, -0.021], [R * 0.5, -0.017], [R, -0.0105], [R, 0.0105], [R * 0.5, 0.017], [0.012, 0.021]];
      rd.disc = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 96), rd.mat);
      rd.disc.rotation.z = Math.PI / 2; rd.disc.name = 'disc_wheel'; rd.disc.frustumCulled = false;
      node.add(rd.disc);
    }
    if (rd.disc) rd.disc.visible = wantDisc;
    node.traverse((o) => { if (o.isMesh && o.material?.name === 'bike_metal' && o !== rd.mesh) o.visible = !wantDisc; }); // radios
  }
}

function addDecals(mesh, mat, wheelMat = mat) {
  const pos = mesh.geometry.attributes.position, idx = mesh.geometry.index;
  const used = new Set(idx ? idx.array : Array.from({ length: pos.count }, (_, i) => i));
  const pts = [...used].map((i) => [pos.getX(i), pos.getY(i), pos.getZ(i)]);
  const ys = pts.map((p) => p[1]);
  const wheel = Math.max(...ys) - Math.min(...ys) > 0.3; // en las ruedas hay un rótulo arriba y otro abajo
  const groups = {};
  for (const p of pts) { const k = (p[0] > 0 ? 'L' : 'R') + (wheel ? (p[1] > 0 ? 'u' : 'd') : ''); (groups[k] ||= []).push(p); }
  for (const g of Object.values(groups)) {
    if (g.length < 6) continue;
    const sx = Math.sign(g[0][0]);
    // eje largo del rótulo en el plano y-z (componente principal)
    const my = g.reduce((a, p) => a + p[1], 0) / g.length, mz = g.reduce((a, p) => a + p[2], 0) / g.length;
    let syy = 0, szz = 0, syz = 0;
    for (const p of g) { const a = p[1] - my, b = p[2] - mz; syy += a * a; szz += b * b; syz += a * b; }
    const th = 0.5 * Math.atan2(2 * syz, syy - szz);
    let dy = Math.cos(th), dz = Math.sin(th);
    if (Math.sign(dz || dy) !== -sx) { dy = -dy; dz = -dz; } // se lee de izquierda a derecha desde ese lado
    const read = new THREE.Vector3(0, dy, dz), normal = new THREE.Vector3(sx, 0, 0);
    const up = new THREE.Vector3().crossVectors(normal, read);
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity, xm = 0;
    for (const p of g) {
      const a = (p[1] - my) * dy + (p[2] - mz) * dz, b = (p[1] - my) * up.y + (p[2] - mz) * up.z;
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); xm = Math.max(xm, Math.abs(p[0]));
    }
    const L = (a1 - a0) * 1.7;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(L, L / 4), wheel ? wheelMat : mat);
    const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2;
    plane.position.set(sx * (xm + 0.0008), my + ca * dy + cb * up.y, mz + ca * dz + cb * up.z);
    plane.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(read, up, normal));
    plane.name = 'brand_decal';
    plane.frustumCulled = false;
    mesh.parent.add(plane);
  }
}

// ---------- textura de la piel: colores de las prendas y nombre de la marca en la espalda ----------
const BX0 = -0.13, BX1 = 0.13, BH0 = 1.24, BH1 = 1.42; // zona de la espalda que cubre kit_back.png (m, de pie; azul 255)
const CX0 = -0.02, CX1 = 0.18, CH0 = 1.30, CH1 = 1.50; // zona del pecho izquierdo (azul 128)
const symImgs = {};
function symbolImg(brand) {
  const b = BRAND[brand] || BRAND.tenax;
  if (!symImgs[b.id]) {
    symImgs[b.id] = new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => { delete symImgs[b.id]; rej(new Error('símbolo')); };
      const svg = b.svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" ');
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }
  return symImgs[b.id];
}
// ---------- dibujos de las prendas conmemorativas: textos, banderas y escudos ----------
// Cada prenda trae ev = { front, back, sleeve, thigh }: listas de trazos en metros, como se ven de frente a esa cara.
//   front/back: u = lado (-0,2..0,2 m, + a la derecha de quien mira), v = metros hacia abajo desde h 1,66
//   sleeve/thigh: u = metros alrededor del brazo o muslo (0 = cara de fuera), v = metros desde el hombro o la cadera
// Trazos: { t: 'text', s, u, v, size, color, rot, w (ancho máx.) } · { t: 'flag', u0, v0, u1, v1, dir: 'h'|'v' }
//         { t: 'rect', u0, v0, u1, v1, color } · { t: 'emblem', u, v, size, color }
// kit_limb.png (tools/shop/limbs.py): R = s (0,51 m), G = ángulo alrededor del eje (0 = fuera, crece hacia delante),
// B = 1 manga izq, 2 manga dcha, 3 muslo izq, 4 muslo dcha
const ART = { PPM: 1400, TOP: 1.66, TW: 0.42, TH: 1.06, SR: 0.05, SL: 0.26, LR: 0.085, LL: 0.34 };
const SPAIN = ['#c60b1e', '#ffc400', '#c60b1e'];
function drawEmblem(g, size, color) {
  // emblema propio, sencillo: alabarda en vertical y arcabuz y ballesta cruzados (no es el emblema oficial)
  const k = size / 100;
  g.save(); g.scale(k, k); g.strokeStyle = color; g.fillStyle = color; g.lineCap = 'round'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(0, -48); g.lineTo(0, 48); g.stroke(); // alabarda
  g.beginPath(); g.moveTo(0, -36); g.quadraticCurveTo(18, -40, 20, -26); g.quadraticCurveTo(10, -24, 0, -20); g.fill();
  g.beginPath(); g.moveTo(0, -56); g.lineTo(5, -46); g.lineTo(-5, -46); g.closePath(); g.fill();
  g.save(); g.rotate(-0.62); // arcabuz
  g.beginPath(); g.moveTo(0, -46); g.lineTo(0, 30); g.stroke();
  g.beginPath(); g.moveTo(-4, 26); g.lineTo(4, 26); g.lineTo(9, 46); g.lineTo(-6, 44); g.closePath(); g.fill();
  g.restore();
  g.save(); g.rotate(0.62); // ballesta
  g.beginPath(); g.moveTo(0, -46); g.lineTo(0, 40); g.stroke();
  g.lineWidth = 4; g.beginPath(); g.moveTo(-22, -30); g.quadraticCurveTo(0, -46, 22, -30); g.stroke();
  g.lineWidth = 1.5; g.beginPath(); g.moveTo(-22, -30); g.lineTo(0, -22); g.lineTo(22, -30); g.stroke();
  g.restore();
  g.restore();
}
function artCanvas(list, w, h, u0) {
  const P = ART.PPM, c = document.createElement('canvas');
  c.width = Math.round(w * P); c.height = Math.round(h * P);
  const g = c.getContext('2d', { willReadFrequently: true });
  const X = (u) => (u - u0) * P, Y = (v) => v * P;
  for (const o of list || []) {
    if (o.t === 'rect') { g.fillStyle = o.color; g.fillRect(X(o.u0), Y(o.v0), (o.u1 - o.u0) * P, (o.v1 - o.v0) * P); }
    else if (o.t === 'flag') {
      const hz = o.dir !== 'v', n = [1, 2, 1];
      let at = 0;
      SPAIN.forEach((col, k) => {
        g.fillStyle = col;
        const f0 = at / 4, f1 = (at + n[k]) / 4; at += n[k];
        if (hz) g.fillRect(X(o.u0), Y(o.v0 + (o.v1 - o.v0) * f0), (o.u1 - o.u0) * P, (o.v1 - o.v0) * (f1 - f0) * P + 1);
        else g.fillRect(X(o.u0 + (o.u1 - o.u0) * f0), Y(o.v0), (o.u1 - o.u0) * (f1 - f0) * P + 1, (o.v1 - o.v0) * P);
      });
    } else if (o.t === 'text') {
      g.save(); g.translate(X(o.u), Y(o.v)); g.rotate(((o.rot || 0) * Math.PI) / 180);
      g.font = `${o.weight || 800} ${o.size * P}px "Barlow Condensed", Impact, "Arial Narrow", sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = o.color;
      const mw = (o.w || 9) * P, tw = g.measureText(o.s).width;
      if (tw > mw) g.scale(mw / tw, 1);
      g.fillText(o.s, 0, 0);
      g.restore();
    } else if (o.t === 'emblem') { g.save(); g.translate(X(o.u), Y(o.v)); drawEmblem(g, o.size * P, o.color); g.restore(); }
  }
  return { d: g.getImageData(0, 0, c.width, c.height).data, W: c.width, H: c.height, u0 };
}
function paintArt(px, mk, ps, lb, evM, evC) {
  const P = ART.PPM;
  const make = (ev) => ev && {
    front: ev.front && artCanvas(ev.front, ART.TW, ART.TH, -ART.TW / 2),
    back: ev.back && artCanvas(ev.back, ART.TW, ART.TH, -ART.TW / 2),
    sleeve: ev.sleeve && artCanvas(ev.sleeve, 2 * Math.PI * ART.SR, ART.SL, -Math.PI * ART.SR),
    thigh: ev.thigh && artCanvas(ev.thigh, 2 * Math.PI * ART.LR, ART.LL, -Math.PI * ART.LR),
  };
  const A = { m: make(evM), c: make(evC) };
  for (let i = 0; i < px.length; i += 4) {
    const r = (mk[i] + 8) >> 4;
    const jer = r >= 1 && r <= 5, cul = r === 6 || r === 7;
    if (!(jer && A.m) && !(cul && A.c)) continue;
    const L = jer ? A.m : A.c, code = lb[i + 2];
    const h = (((ps[i] & 127) << 8) | ps[i + 1]) / 32767 * 2, x = ((ps[i + 2] - 1) / 254) * 0.64 - 0.32, front = ps[i] > 127;
    let cv = null, u = 0, v = 0;
    const limb = jer ? code === 1 || code === 2 : (code === 3 || code === 4) && !(!front && h > 0.84);
    if (limb) {
      cv = jer ? L.sleeve : L.thigh;
      const R = jer ? ART.SR : ART.LR, th = (lb[i + 1] / 255) * 2 * Math.PI, a = th > Math.PI ? th - 2 * Math.PI : th;
      u = (code === 1 || code === 3 ? -a : a) * R; v = (lb[i] / 255) * 0.51;
    } else {
      cv = front ? L.front : L.back;
      u = front ? x : -x; v = ART.TOP - h;
    }
    if (!cv) continue;
    const tx = Math.round((u - cv.u0) * P), ty = Math.round(v * P);
    if (tx < 0 || ty < 0 || tx >= cv.W || ty >= cv.H) continue;
    const j = (ty * cv.W + tx) * 4, al = cv.d[j + 3] / 255;
    if (!al) continue;
    const sh = Math.min(1.1, mk[i + 1] / 127.5);
    for (let k = 0; k < 3; k++) px[i + k] = px[i + k] * (1 - al) + Math.min(255, cv.d[j + k] * sh) * al;
  }
}
async function paintSkin(mat, look) {
  if (!mat.userData.map0) mat.userData.map0 = mat.map;
  const map0 = mat.userData.map0;
  const pat = look.maillot?.p || null, spat = look.calcetines?.p || null;
  const evM = look.maillot?.ev || null, evC = look.culote?.ev || null;
  const key = JSON.stringify([REGIONS.map((r) => r && look[r[0]]?.[r[1]]), look.jerseyBrand, look.jerseyLogo, pat, spat, evM, evC, !!look.bareHands, !!look.street]);
  if (mat.userData.key === key) return;
  const art = evM || evC;
  const [mask, back, pos, limb] = await Promise.all([loadMask(), loadBack(), pat || spat || art ? loadPos() : null, art ? loadLimb() : null]);
  if (art) await document.fonts?.load?.('800 40px "Barlow Condensed"').catch(() => {});
  const img = map0.image;
  const W = mask.width, H = mask.height;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H);
  const px = d.data, mk = mask.data, bk = back.data;
  // sin producto elegido se pinta con los colores de serie: así la equipación TENAX también lleva el escote y los bordes limpios
  const cols = REGIONS.map((r) => { const h = r && (look[r[0]]?.[r[1]] || DEFAULT_COLORS[r[0]]?.[r[1]]); return h ? hexRgb(h) : null; });
  cols[12] ||= hexRgb('#e9e9e4'); cols[13] ||= hexRgb('#f5f5f3'); // colores de serie
  cols[14] = hexRgb('#d89a7a'); // 14: piel del cuello por encima del escote (el pintado original iba a escalones)
  // en las manos la máscara marca algunos bordes como maillot (puntas del pulgar en blanco): son guante
  const hy0 = Math.floor(H * 0.76), hx0 = Math.floor(W * 0.34), hx1 = Math.floor(W * 0.78);
  for (let i = 0; i < px.length; i += 4) {
    let r = (mk[i] + 8) >> 4;
    if ((r === 2 || r === 3) && i >= hy0 * W * 4) { const x = (i >> 2) % W; if (x >= hx0 && x < hx1) r = 8; }
    const col = cols[r];
    if (!col) continue;
    const s = mk[i + 1] / 127.5; // sombreado (pliegues y volumen) guardado en el canal verde
    px[i] = Math.min(255, col[0] * s); px[i + 1] = Math.min(255, col[1] * s); px[i + 2] = Math.min(255, col[2] * s);
  }
  // ojos: en la textura los globos oculares venían rojizos (dos discos a la izquierda). Se pintan blanco, iris y pupila.
  for (const [u0, u1] of [[0.012, 0.077], [0.086, 0.151]]) {
    const cx = ((u0 + u1) / 2) * W, cy = (1 - 0.59) * H, rx = ((u1 - u0) / 2) * W, ry = 0.043 * H;
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        const r = Math.hypot((x - cx) / rx, (y - cy) / ry);
        if (r > 1) continue;
        const c = r < EYE_PUPIL ? [18, 14, 12] : r < EYE_IRIS ? [92, 62, 38] : [236, 232, 226];
        const i = (y * W + x) * 4;
        px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
      }
    }
  }
  // dibujos: el del maillot sobre el tronco (cuerpo, costados, canesú y franja; no en las mangas) y el de los calcetines.
  // kit_pos.png (tools/shop/mask.py): h de 0 a 2 m en 15 bits (R, G), bit alto de R = delante, x en B (-0,32..0,32 m)
  if ((pat || spat) && pos) {
    const pc = pat && hexRgb(pat.c), sc = spat && hexRgb(spat.c), ps = pos.data;
    for (let i = 0; i < px.length; i += 4) {
      const r = (mk[i] + 8) >> 4;
      const sock = r === 10 || r === 13;
      if (sock ? !spat : (!pat || r < 1 || r > 4)) continue;
      if (ps[i + 2] <= 1 || ps[i + 2] >= 255) continue; // fuera del tronco (mangas): sin dibujo
      const h = (((ps[i] & 127) << 8) | ps[i + 1]) / 32767 * 2, x = ((ps[i + 2] - 1) / 254) * 0.64 - 0.32;
      const front = ps[i] > 127;
      const P = sock ? spat : pat;
      // detrás, el nombre de la marca va sobre el color de base (si no, rayas o lunares lo harían ilegible)
      if (!sock && !front && !['degradado', 'pecho', 'diagonal', 'cintura', 'bicolor'].includes(P.type) && Math.abs(x) < 0.11 && h > 1.282 && h < 1.342) continue;
      const a = patternMix(P, x, h, front, sock);
      if (!a) continue;
      const s = mk[i + 1] / 127.5, c = sock ? sc : pc;
      for (let k = 0; k < 3; k++) px[i + k] = px[i + k] * (1 - a) + Math.min(255, c[k] * s) * a;
    }
  }
  if (art && pos && limb) paintArt(px, mk, pos.data, limb.data, evM, evC);
  // nombre de la marca en la espalda: se dibuja en un plano (x, altura) y cada píxel de la espalda lo toma de ahí
  const TW = 520, TH = 360;
  const tc = document.createElement('canvas'); tc.width = TW; tc.height = TH;
  const tg = tc.getContext('2d', { willReadFrequently: true });
  const hy = (h) => (1 - (h - BH0) / (BH1 - BH0)) * TH;
  drawWord(tg, look.jerseyBrand, TW / 2, hy(1.312), TW * (0.17 / (BX1 - BX0)), hy(1.296) - hy(1.328), '#fff');
  const ta = tg.getImageData(0, 0, TW, TH).data;
  // símbolo de la marca en el pecho, lado del corazón (izquierda del ciclista, +x), pequeño
  const CW = 400;
  const cc = document.createElement('canvas'); cc.width = CW; cc.height = CW;
  const cg = cc.getContext('2d', { willReadFrequently: true });
  const cx = ((0.072 - CX0) / (CX1 - CX0)) * CW, cy = (1 - (1.47 - CH0) / (CH1 - CH0)) * CW, cs = (0.05 / (CX1 - CX0)) * CW;
  let ca = null;
  try {
    cg.drawImage(await symbolImg(look.jerseyBrand), cx - cs / 2, cy - cs / 2, cs, cs);
    ca = cg.getImageData(0, 0, CW, CW).data;
  } catch { // navegador que no deja leer un SVG dibujado: el nombre de la marca en pequeño
    const c2 = document.createElement('canvas'); c2.width = CW; c2.height = CW;
    const g2 = c2.getContext('2d', { willReadFrequently: true });
    drawWord(g2, look.jerseyBrand, cx, cy, cs * 1.6, cs * 0.5, look.jerseyLogo);
    ca = g2.getImageData(0, 0, CW, CW).data;
  }
  const lc = hexRgb(look.jerseyLogo);
  for (let i = 0; i < px.length; i += 4) {
    if (bk[i + 2] > 64 && bk[i + 2] < 192) { // pecho
      const r = (mk[i] + 8) >> 4;
      if (r < 1 || r > 5) continue;
      const tx = Math.min(CW - 1, Math.round((bk[i] / 255) * (CW - 1))); // visto de frente: +x a la derecha
      const ty = Math.min(CW - 1, Math.round((1 - bk[i + 1] / 255) * (CW - 1)));
      const j = (ty * CW + tx) * 4, a = ca[j + 3] / 255;
      if (!a) continue;
      const s = Math.min(1.1, mk[i + 1] / 127.5);
      for (let k = 0; k < 3; k++) px[i + k] = px[i + k] * (1 - a) + Math.min(255, ca[j + k] * s) * a;
      continue;
    }
    if (bk[i + 2] < 192 || evM?.back) continue; // con dibujo propio en la espalda, sin el nombre de la marca
    const r = (mk[i] + 8) >> 4;
    if (r < 1 || r > 5) continue; // solo sobre el maillot
    const tx = Math.min(TW - 1, Math.round((1 - bk[i] / 255) * (TW - 1))); // visto desde atrás: +x (izquierda) a la izquierda
    const ty = Math.min(TH - 1, Math.round((1 - bk[i + 1] / 255) * (TH - 1)));
    const a = ta[(ty * TW + tx) * 4 + 3] / 255;
    if (!a) continue;
    const s = Math.min(1.1, mk[i + 1] / 127.5);
    for (let k = 0; k < 3; k++) px[i + k] = px[i + k] * (1 - a) + Math.min(255, lc[k] * s) * a;
  }
  g.putImageData(d, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = map0.flipY; tex.colorSpace = map0.colorSpace; tex.wrapS = map0.wrapS; tex.wrapT = map0.wrapT;
  tex.anisotropy = map0.anisotropy;
  if (mat.map !== map0) mat.map.dispose?.();
  mat.map = tex; mat.needsUpdate = true; mat.userData.key = key;
  // De calle: el cuerpo que queda bajo la ropa (maillot, culote, calcetines, pie) no se dibuja. Así, al moverse, nunca
  // asoma por la tela de la sudadera, la chaqueta o el pantalón.
  mat.alphaMap?.dispose?.(); mat.alphaMap = null; mat.alphaTest = 0;
  if (look.street) {
    const a = document.createElement('canvas'); a.width = W; a.height = H;
    const ag = a.getContext('2d'); const ad = ag.createImageData(W, H); const ap = ad.data;
    for (let i = 0; i < ap.length; i += 4) {
      const r = (mk[i] + 8) >> 4;
      const hidden = (r >= 1 && r <= 7) || (r >= 10 && r <= 13);
      ap[i] = ap[i + 1] = ap[i + 2] = hidden ? 0 : 255; ap[i + 3] = 255;
    }
    ag.putImageData(ad, 0, 0);
    const at = new THREE.CanvasTexture(a);
    at.flipY = map0.flipY; at.wrapS = map0.wrapS; at.wrapT = map0.wrapT;
    mat.alphaMap = at; mat.alphaTest = 0.5;
  }
}

// Aplica lo equipado en la tienda al ciclista 3D (three.js): colores de la equipación pintada en la textura de la
// piel (con la máscara models/kit_mask.png, que dice qué prenda es cada píxel) y de los materiales de casco, gafas,
// zapatillas y bici. Solo cambia colores: la forma es la del modelo de Blender.
// Los rótulos TENAX que venían en 3D (espalda y bici) se ocultan: el nombre de la marca equipada se pinta en la
// espalda del maillot (máscara models/kit_back.png: posición en la espalda de cada píxel) y en calcomanías planas
// pegadas al tubo diagonal y a las llantas.
import * as THREE from 'three';
import { ITEM } from './shop-data.js?v=112';
import { BRANDS } from './shop-brands.js?v=112';

const BRAND = Object.fromEntries(BRANDS.map((b) => [b.id, b]));
const HIDE = new Set(['kit_jersey_white', 'bike_white']); // rótulos TENAX en 3D del modelo


// Regiones de la máscara (canal rojo / 16) → [hueco, clave de color]
const REGIONS = [null, ['maillot', 'm'], ['maillot', 's'], ['maillot', 'w'], ['maillot', 'a'], ['maillot', 't'],
  ['culote', 'b'], ['culote', 'h'], ['guantes', 'g'], ['guantes', 'ga'], ['calcetines', 'k'], ['calcetines', 'kb']];

// Materiales del modelo → [hueco, clave de color]
const MATS = {
  kit_helmet: ['casco', 'shell'], kit_helmet_vent: ['casco', 'vent'],
  kit_lens: ['gafas', 'lens'], kit_glassframe: ['gafas', 'frame'],
  kit_shoes: ['zapatillas', 'up'], kit_sole: ['zapatillas', 'sole'],
  bike_frame: ['bici', 'frame'], bike_olive: ['bici', 'c1'], bike_orange: ['bici', 'c2'],
  bike_tape: ['bici', 'tape'], bike_saddle: ['bici', 'saddle'],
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
const loadMask = () => loadImgData('models/kit_mask.png?v=3');
const loadBack = () => loadImgData('models/kit_back.png?v=1');

const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

// Colores elegidos para cada hueco: { maillot: {m:'#..',...}, ... } a partir de { hueco: idProducto }
export function lookColors(equip, bikeKind) {
  const out = {};
  for (const [slot, id] of Object.entries(equip || {})) {
    const it = ITEM[id];
    if (it?.colors) out[slot] = it.colors;
  }
  const bk = bikeKind === 'montana' ? 'bici_montana' : 'bici_carretera';
  out.bici = out[bk] || null;
  // marcas y color de los rótulos
  const jer = ITEM[equip?.maillot], bike = ITEM[equip?.[bk]];
  out.jerseyBrand = jer?.brand || 'tenax';
  out.jerseyLogo = jer?.colors?.logo || (jer?.colors ? contrast(jer.colors.m) : '#f1f0ea');
  out.bikeBrand = bike?.brand || 'tenax';
  out.bikeLogo = bike?.colors?.logo || (bike?.colors ? contrast(bike.colors.frame) : '#f0f0ee');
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
      const hex = look[k[0]]?.[k[1]];
      if (hex) m.color.set(hex); else m.color.copy(m.userData.c0);
    }
  });
  try { bikeDecals(root, logos, look); } catch (e) { console.warn('Rótulos de la bici', e); }
  if (skin) await paintSkin(skin, look).catch((e) => console.warn('No se pudo pintar la equipación', e));
}

// ---------- rótulos de la bici: calcomanías planas donde estaban las letras 3D ----------
function bikeDecals(root, logos, look) {
  let d = root.userData.decals;
  if (!d) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.25, depthWrite: false, roughness: 0.5,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    d = root.userData.decals = { c, tex, mat, key: '' };
    for (const o of logos) addDecals(o, mat);
  }
  const key = look.bikeBrand + look.bikeLogo;
  if (d.key === key) return;
  d.key = key;
  const g = d.c.getContext('2d');
  g.clearRect(0, 0, 512, 128);
  drawWord(g, look.bikeBrand, 256, 64, 500, 112, look.bikeLogo);
  d.tex.needsUpdate = true;
}

function addDecals(mesh, mat) {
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
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(L, L / 4), mat);
    const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2;
    plane.position.set(sx * (xm + 0.0008), my + ca * dy + cb * up.y, mz + ca * dz + cb * up.z);
    plane.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(read, up, normal));
    plane.name = 'brand_decal';
    plane.frustumCulled = false;
    mesh.parent.add(plane);
  }
}

// ---------- textura de la piel: colores de las prendas y nombre de la marca en la espalda ----------
const BX0 = -0.13, BX1 = 0.13, BH0 = 1.24, BH1 = 1.42; // zona de la espalda que cubre kit_back.png (m, de pie)
async function paintSkin(mat, look) {
  if (!mat.userData.map0) mat.userData.map0 = mat.map;
  const map0 = mat.userData.map0;
  const key = JSON.stringify([REGIONS.map((r) => r && look[r[0]]?.[r[1]]), look.jerseyBrand, look.jerseyLogo]);
  if (mat.userData.key === key) return;
  const [mask, back] = await Promise.all([loadMask(), loadBack()]);
  const img = map0.image;
  const W = mask.width, H = mask.height;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H);
  const px = d.data, mk = mask.data, bk = back.data;
  const cols = REGIONS.map((r) => (r && look[r[0]]?.[r[1]] ? hexRgb(look[r[0]][r[1]]) : null));
  for (let i = 0; i < px.length; i += 4) {
    const col = cols[(mk[i] + 8) >> 4];
    if (!col) continue;
    const s = mk[i + 1] / 127.5; // sombreado (pliegues y volumen) guardado en el canal verde
    px[i] = Math.min(255, col[0] * s); px[i + 1] = Math.min(255, col[1] * s); px[i + 2] = Math.min(255, col[2] * s);
  }
  // nombre de la marca en la espalda: se dibuja en un plano (x, altura) y cada píxel de la espalda lo toma de ahí
  const TW = 520, TH = 360;
  const tc = document.createElement('canvas'); tc.width = TW; tc.height = TH;
  const tg = tc.getContext('2d', { willReadFrequently: true });
  const hy = (h) => (1 - (h - BH0) / (BH1 - BH0)) * TH;
  drawWord(tg, look.jerseyBrand, TW / 2, hy(1.312), TW * (0.17 / (BX1 - BX0)), hy(1.296) - hy(1.328), '#fff');
  const ta = tg.getImageData(0, 0, TW, TH).data;
  const lc = hexRgb(look.jerseyLogo);
  for (let i = 0; i < px.length; i += 4) {
    if (bk[i + 2] < 128) continue;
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
}

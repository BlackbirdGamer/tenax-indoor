// Aplica lo equipado en la tienda al ciclista 3D (three.js): colores de la equipación pintada en la textura de la
// piel (con la máscara models/kit_mask.png, que dice qué prenda es cada píxel) y de los materiales de casco, gafas,
// zapatillas y bici. Solo cambia colores: la forma es la del modelo de Blender.
import * as THREE from 'three';
import { ITEM } from './shop-data.js?v=110';


// Regiones de la máscara (canal rojo / 16) → [hueco, clave de color]
const REGIONS = [null, ['maillot', 'm'], ['maillot', 's'], ['maillot', 'w'], ['maillot', 'a'], ['maillot', 't'],
  ['culote', 'b'], ['culote', 'h'], ['guantes', 'g'], ['guantes', 'ga'], ['calcetines', 'k'], ['calcetines', 'kb']];

// Materiales del modelo → [hueco, clave de color]
const MATS = {
  kit_helmet: ['casco', 'shell'], kit_helmet_vent: ['casco', 'vent'],
  kit_lens: ['gafas', 'lens'], kit_glassframe: ['gafas', 'frame'],
  kit_shoes: ['zapatillas', 'up'], kit_sole: ['zapatillas', 'sole'],
  kit_jersey_white: ['maillot', 'w'], // letras de la espalda
  bike_frame: ['bici', 'frame'], bike_olive: ['bici', 'c1'], bike_orange: ['bici', 'c2'], bike_white: ['bici', 'wh'],
  bike_tape: ['bici', 'tape'], bike_saddle: ['bici', 'saddle'],
};

let maskP = null;
function loadMask() {
  if (!maskP) {
    maskP = new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => {
        const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
        const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
        res(g.getImageData(0, 0, c.width, c.height));
      };
      im.onerror = () => { maskP = null; rej(new Error('Sin máscara de equipación')); };
      im.src = 'models/kit_mask.png?v=1';
    });
  }
  return maskP;
}

const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

// Colores elegidos para cada hueco: { maillot: {m:'#..',...}, ... } a partir de { hueco: idProducto }
export function lookColors(equip, bikeKind) {
  const out = {};
  for (const [slot, id] of Object.entries(equip || {})) {
    const it = ITEM[id];
    if (it?.colors) out[slot] = it.colors;
  }
  out.bici = out[bikeKind === 'montana' ? 'bici_montana' : 'bici_carretera'] || null;
  return out;
}

// Pinta el ciclista (gltf.scene) con lo equipado. equip = { hueco: idProducto }
export async function applyKit(root, equip, bikeKind) {
  if (!root) return;
  const look = lookColors(equip, bikeKind);
  let skin = null;
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m) continue;
      if (m.name === 'rider_skin' && m.map) skin = m;
      const k = MATS[m.name];
      if (!k || !m.color) continue;
      if (!m.userData.c0) m.userData.c0 = m.color.clone();
      const hex = look[k[0]]?.[k[1]];
      if (hex) m.color.set(hex); else m.color.copy(m.userData.c0);
    }
  });
  if (skin) await paintSkin(skin, look).catch((e) => console.warn('No se pudo pintar la equipación', e));
}

async function paintSkin(mat, look) {
  if (!mat.userData.map0) mat.userData.map0 = mat.map;
  const map0 = mat.userData.map0;
  const anyKit = REGIONS.some((r) => r && look[r[0]]);
  if (!anyKit) {
    if (mat.map !== map0) { mat.map.dispose?.(); mat.map = map0; mat.needsUpdate = true; }
    return;
  }
  const mask = await loadMask();
  const img = map0.image;
  const W = mask.width, H = mask.height;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H);
  const px = d.data, mk = mask.data;
  const cols = REGIONS.map((r) => (r && look[r[0]]?.[r[1]] ? hexRgb(look[r[0]][r[1]]) : null));
  for (let i = 0; i < px.length; i += 4) {
    const col = cols[(mk[i] + 8) >> 4];
    if (!col) continue;
    const s = mk[i + 1] / 127.5; // sombreado (pliegues y volumen) guardado en el canal verde
    px[i] = Math.min(255, col[0] * s); px[i + 1] = Math.min(255, col[1] * s); px[i + 2] = Math.min(255, col[2] * s);
  }
  g.putImageData(d, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = map0.flipY; tex.colorSpace = map0.colorSpace; tex.wrapS = map0.wrapS; tex.wrapT = map0.wrapT;
  tex.anisotropy = map0.anisotropy;
  if (mat.map !== map0) mat.map.dispose?.();
  mat.map = tex; mat.needsUpdate = true;
}

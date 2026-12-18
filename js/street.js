// Ropa de calle (sudadera o chaqueta y pantalón de chándal) puesta sobre un ciclista ya cargado.
// Mismo montaje que home3d.js (DEPARTAMENTO de Diseño): mallas de models/calle_<tipo>.glb enganchadas a los huesos del ciclista.
// Lo usa la vista 3D de la tienda para enseñar la ropa de calle puesta.
import * as THREE from 'three';
import { ITEM } from './shop-data.js?v=213';
import { riderSet } from './rider-params.js?v=213';

export const STREET_V = 9;
const GLASSES_KEY = 'rodillo3d.homeGlasses';
const files = {};

// Cada material del GLB dice a qué prenda pertenece y qué color lleva (c1 tela, c2 franjas/cordones).
//   sudadera: street_top, street_rib (canalé), street_cord (cordones)
//   chaqueta: street_jacket, street_jrib, street_zip (cremallera), street_jstripe y street_jstripe2 (2 franjas de la manga)
//   pantalón: street_pants, street_prib, street_stripe y street_stripe2 (2 franjas de la pierna)
//   zapatillas: street_shoes, street_sole (ITEM[calle_pies].colors c1 y c2)
// colors.franjas (0, 1 o 2; por defecto 2) quita franjas en chaqueta y pantalón.
const GROUP = (n) => (/^street_(top|rib|cord)$/.test(n) ? 'hoodie' : /^street_(jacket|jrib|zip|jstripe2?)$/.test(n) ? 'jacket'
  : /^street_(shoes|sole)$/.test(n) ? 'shoes' : 'pants');

export async function streetOn(m, kind, loader) {
  if (m.userData.street) return m.userData.street;
  const rs = riderSet(kind), url = rs.sex === 'mujer' ? rs.streetUrl : `models/calle_${kind}.glb?v=${STREET_V}`;
  files[url] ||= loader.loadAsync(url);
  const gl = await files[url];
  let body = null;
  m.traverse((o) => { if (!body && o.isSkinnedMesh && [].concat(o.material).some((mm) => mm.name === 'rider_skin')) body = o; });
  if (!body) return null;
  const out = { hoodie: [], jacket: [], pants: [], shoes: [], cleats: [] }, list = [];
  gl.scene.traverse((o) => { if (o.isSkinnedMesh) list.push(o); });
  for (const sm of list) {
    const bones = sm.skeleton.bones.map((b) => m.getObjectByName(b.name));
    if (bones.some((b) => !b)) continue;
    const mesh = sm.clone();
    mesh.frustumCulled = false;
    mesh.material = sm.material.clone();
    body.parent.add(mesh);
    mesh.position.copy(body.position); mesh.quaternion.copy(body.quaternion); mesh.scale.copy(body.scale);
    mesh.bind(new THREE.Skeleton(bones, sm.skeleton.boneInverses), body.bindMatrix);
    out[GROUP(mesh.material.name)].push(mesh);
  }
  // zapatillas de ciclismo del modelo: se esconden cuando van las de calle
  m.traverse((o) => { if (o.isMesh && [].concat(o.material).some((mm) => /^kit_(shoes|sole)$/.test(mm.name))) out.cleats.push(o); });
  // camiseta y pantalón de montaña: se quitan al ir de calle (si no, asomarían por la sudadera)
  out.mtb = [];
  m.traverse((o) => { if (o.isMesh && [].concat(o.material).some((mm) => /^mtb_/.test(mm?.name || ''))) out.mtb.push(o); });
  return (m.userData.street = out);
}

// Colores de calle con los de serie, y el «look» para applyKit cuando va de calle (manos sin guantes, cuerpo del color de la ropa)
export function streetColors(look) {
  const top = ITEM[look?.calle_arriba]?.colors || {}, bot = ITEM[look?.calle_abajo]?.colors || {};
  const jacket = top.tipo === 'chaqueta';
  return { top: top.c1 || (jacket ? '#1b2a4a' : '#cfc9b8'), bot: bot.c1 || '#5b5e63' };
}
export const streetLook = (look) => ({ ...look, __bareHands: true, __street: streetColors(look) });

const dark = (hex, k = 0.86) => { const c = new THREE.Color(hex); return c.multiplyScalar(k); };

// on: vestido de calle (sin casco; gafas según el botón de Inicio). Sin on, todo como en ruta.
export function dressStreet(m, look, on) {
  const st = m.userData.street;
  const top = ITEM[look?.calle_arriba]?.colors || {}, bot = ITEM[look?.calle_abajo]?.colors || {};
  const feet = ITEM[look?.calle_pies]?.colors || {};
  const jacket = top.tipo === 'chaqueta';
  if (st) {
    for (const x of st.hoodie) x.visible = on && !jacket;
    for (const x of st.jacket) x.visible = on && jacket;
    for (const x of st.pants) x.visible = on;
    for (const x of st.shoes) x.visible = on;
    for (const x of st.cleats) x.visible = !on || !st.shoes.length;
    for (const x of st.mtb || []) x.visible = !on;
    const nTop = top.franjas ?? 2, nBot = bot.franjas ?? 2;
    const paint = (list, c1, c2, n) => {
      for (const x of list) {
        const name = x.material.name, col = x.material.color;
        if (/rib$/.test(name)) col.copy(dark(c1));
        else if (/zip$/.test(name)) col.set('#b9bdc2');
        else if (/stripe2$/.test(name)) { col.set(c2); x.visible = x.visible && n >= 2; }
        else if (/stripe$/.test(name)) { col.set(c2); x.visible = x.visible && n >= 1; }
        else if (/cord$/.test(name)) col.set(c2);
        else col.set(c1);
      }
    };
    paint(st.hoodie, top.c1 || '#cfc9b8', top.c2 || '#f2f2ee', 2);
    paint(st.jacket, top.c1 || '#1b2a4a', top.c2 || '#f2f2ee', nTop);
    paint(st.pants, bot.c1 || '#5b5e63', bot.c2 || '#f2f2ee', nBot);
    for (const x of st.shoes) x.material.color.set(/sole$/.test(x.material.name) ? (feet.c2 || '#e4e4e0') : (feet.c1 || '#f6f6f4'));
  }
  for (const c of m.userData.gear?.grp?.children || []) {
    if (c.userData.part === 'casco') c.visible = !on;
    if (c.userData.part === 'gafas') c.visible = !on || localStorage.getItem(GLASSES_KEY) === '1' || !!top.gafasCalle;
  }
}

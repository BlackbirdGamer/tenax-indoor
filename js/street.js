// Ropa de calle (sudadera o chaqueta y pantalón de chándal) puesta sobre un ciclista ya cargado.
// Mismo montaje que home3d.js (DEPARTAMENTO de Diseño): mallas de models/calle_<tipo>.glb enganchadas a los huesos del ciclista.
// Lo usa la vista 3D de la tienda para enseñar la ropa de calle puesta.
import * as THREE from 'three';
import { ITEM } from './shop-data.js?v=174';

export const STREET_V = 2;
const GLASSES_KEY = 'rodillo3d.homeGlasses';
const files = {};

export async function streetOn(m, kind, loader) {
  if (m.userData.street) return m.userData.street;
  files[kind] ||= loader.loadAsync(`models/calle_${kind}.glb?v=${STREET_V}`);
  const gl = await files[kind];
  let body = null;
  m.traverse((o) => { if (!body && o.isSkinnedMesh && [].concat(o.material).some((mm) => mm.name === 'rider_skin')) body = o; });
  if (!body) return null;
  const out = { hoodie: [], jacket: [], pants: [] }, list = [];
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
    const n = mesh.material.name;
    (n === 'street_top' || n === 'street_rib' ? out.hoodie : n === 'street_jacket' || n === 'street_zip' ? out.jacket : out.pants).push(mesh);
  }
  return (m.userData.street = out);
}

// on: vestido de calle (sin casco; gafas según el botón de Inicio). Sin on, todo como en ruta.
export function dressStreet(m, look, on) {
  const st = m.userData.street;
  const top = ITEM[look?.calle_arriba]?.colors || {}, bot = ITEM[look?.calle_abajo]?.colors || {};
  const jacket = top.tipo === 'chaqueta';
  if (st) {
    for (const x of st.hoodie) x.visible = on && !jacket;
    for (const x of st.jacket) x.visible = on && jacket;
    for (const x of st.pants) x.visible = on;
    const paint = (list, main, other, d1, d2) => { for (const x of list) x.material.color.set(/rib|zip|stripe/.test(x.material.name) ? (other || d2) : (main || d1)); };
    paint(st.hoodie, top.c1, top.c2, '#cfc9b8', '#4b5320');
    paint(st.jacket, top.c1, top.c2, '#1d2126', '#ff6a13');
    paint(st.pants, bot.c1, bot.c2, '#2a2c30', '#f2f2ee');
  }
  for (const c of m.userData.gear?.grp?.children || []) {
    if (c.userData.part === 'casco') c.visible = !on;
    if (c.userData.part === 'gafas') c.visible = !on || localStorage.getItem(GLASSES_KEY) === '1' || !!top.gafasCalle;
  }
}

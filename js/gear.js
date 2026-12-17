// Casco y gafas del ciclista hechos a medida de su cabeza (three.js), en lugar de los del modelo de Blender:
// casco con carcasa, rejillas reales (huecos con el acolchado negro debajo), franja de color, nombre de la marca en
// los lados y correas; gafas de pantalla envolvente con muesca para la nariz, puente y patillas.
// Van colgados del hueso de la cabeza, así siguen la postura de pedaleo.
import * as THREE from 'three';

// Medidas de la cabeza del modelo en reposo (m, ejes glTF: y arriba, z delante); se corrigen con la altura real
const HEAD_TOP = 1.8641536;
const HC = { x: 0, y: 1.772, z: -0.108 }; // centro del casco
const HR = { x: 0.111, y: 0.108, z: 0.142 }; // semiejes de la carcasa (alargada, de carretera)
const THETA = Math.PI * 0.67; // la carcasa baja algo por debajo del ecuador (nuca y sienes)
const TILT = -0.40; // rad: la parte delantera sube (frente despejada), la trasera baja hacia la nuca
const EYE = { y: 1.737, z: -0.09, r: 0.112, h: 0.043, arc: 2.6 }; // pantalla de las gafas

function headBone(root) {
  let skinned = null;
  root.traverse((o) => { if (o.isSkinnedMesh && o.material?.name === 'rider_skin' && o.skeleton?.getBoneByName('head')) skinned = o; });
  if (!skinned) return null;
  const sk = skinned.skeleton;
  const bone = sk.getBoneByName('head');
  const inv = sk.boneInverses[sk.bones.indexOf(bone)];
  // altura real de la cabeza en este modelo (el de montaña está unos cm más alto)
  const pos = skinned.geometry.attributes.position;
  let top = -Infinity;
  for (let i = 0; i < pos.count; i++) top = Math.max(top, pos.getY(i));
  return { bone, m: new THREE.Matrix4().multiplyMatrices(inv, skinned.bindMatrix), dy: top - HEAD_TOP };
}

function ellipsoid(scale, mat) {
  const g = new THREE.SphereGeometry(1, 64, 32, 0, Math.PI * 2, 0, THETA);
  const m = new THREE.Mesh(g, mat);
  m.scale.set(HR.x * scale, HR.y * scale, HR.z * scale);
  return m;
}

// Textura de la carcasa: color, franja, borde, nombre de la marca y huecos de las rejillas (alfa 0)
function drawShell(c, col, drawWord) {
  const W = c.width, H = c.height, g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  g.fillStyle = col.shell; g.fillRect(0, 0, W, H);
  // franja de color que baja de la frente hacia la nuca por los dos lados
  g.fillStyle = col.vent;
  for (const s of [1, -1]) {
    g.beginPath();
    g.moveTo((0.25 + s * 0.11) * W, H * 0.30);
    g.bezierCurveTo((0.25 + s * 0.2) * W, H * 0.62, (0.75 - s * 0.2) * W, H * 0.66, (0.75 - s * 0.06) * W, H * 0.92);
    g.lineTo((0.75 - s * 0.1) * W, H * 0.92);
    g.bezierCurveTo((0.75 - s * 0.24) * W, H * 0.74, (0.25 + s * 0.24) * W, H * 0.74, (0.25 + s * 0.15) * W, H * 0.30);
    g.closePath(); g.fill();
  }
  // borde inferior (canto de la carcasa)
  g.fillStyle = '#1b1c1f'; g.fillRect(0, H * 0.955, W, H * 0.045);
  // nombre de la marca en los dos lados (u = 0,5 es el lado izquierdo; u = 0 / 1, el derecho)
  if (drawWord) {
    for (const u of [0.5, 0, 1]) {
      g.save(); g.translate(u * W, H * 0.8); g.scale(1, 1.9);
      drawWord(g, 0, 0, W * 0.11, H * 0.045, col.word);
      g.restore();
    }
  }
  // rejillas: ranuras largas de delante hacia atrás (huecos que dejan ver el acolchado negro)
  g.globalCompositeOperation = 'destination-out';
  const slot = (u0, v0, u1, v1, w) => { // ranura de (u0,v0) a (u1,v1), extremos redondeados
    g.lineCap = 'round'; g.lineWidth = w * W;
    g.beginPath(); g.moveTo(u0 * W, v0 * H); g.lineTo(u1 * W, v1 * H); g.stroke();
  };
  if (col.shape === 'aero') { // casco de contrarreloj: carcasa lisa con tres tomas delante
    for (const d of [-1, 0, 1]) slot(0.25 + d * 0.05, 0.5, 0.25 + d * 0.06, 0.36, 0.016);
    g.globalCompositeOperation = 'source-over';
    return;
  }
  for (const d of [-2, -1, 0, 1, 2]) { // delante: abanico hacia la coronilla
    const u = 0.25 + d * 0.045;
    slot(u + d * 0.012, 0.52 - Math.abs(d) * 0.04, 0.25 + d * 0.03, 0.12 + Math.abs(d) * 0.03, 0.022);
  }
  for (const d of [-1.5, -0.5, 0.5, 1.5]) { // detrás: salidas de aire
    slot(0.75 + d * 0.035, 0.18 + Math.abs(d) * 0.05, 0.75 + d * 0.055, 0.62, 0.02);
  }
  for (const s of [1, -1]) slot(0.25 + s * 0.17, 0.36, 0.25 + s * 0.2, 0.5, 0.018); // laterales delanteras
  g.globalCompositeOperation = 'source-over';
}

// Silueta de la pantalla de las gafas: bordes redondeados y muesca de la nariz abajo en el centro
function drawLens(c) {
  const W = c.width, H = c.height, g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(W * 0.02, H * 0.45);
  g.quadraticCurveTo(W * 0.02, H * 0.06, W * 0.12, H * 0.04);
  g.lineTo(W * 0.88, H * 0.04);
  g.quadraticCurveTo(W * 0.98, H * 0.06, W * 0.98, H * 0.45);
  g.quadraticCurveTo(W * 0.97, H * 0.95, W * 0.82, H * 0.97);
  g.lineTo(W * 0.6, H * 0.97);
  g.quadraticCurveTo(W * 0.53, H * 0.96, W * 0.52, H * 0.62); // muesca de la nariz
  g.quadraticCurveTo(W * 0.5, H * 0.5, W * 0.48, H * 0.62);
  g.quadraticCurveTo(W * 0.47, H * 0.96, W * 0.4, H * 0.97);
  g.lineTo(W * 0.18, H * 0.97);
  g.quadraticCurveTo(W * 0.03, H * 0.95, W * 0.02, H * 0.45);
  g.fill();
}

const tube = (pts, r, mat) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 24, r, 8), mat);

export function buildGear(root) {
  if (root.userData.gear) return root.userData.gear;
  const hb = headBone(root);
  if (!hb) return null;
  const grp = new THREE.Group();
  grp.name = 'gear';
  grp.matrixAutoUpdate = false;
  grp.matrix.copy(hb.m).multiply(new THREE.Matrix4().makeTranslation(0, hb.dy, 0));
  hb.bone.add(grp);

  // ---- casco
  const helmet = new THREE.Group();
  helmet.position.set(HC.x, HC.y, HC.z);
  helmet.rotation.x = TILT;
  const sc = document.createElement('canvas'); sc.width = 1024; sc.height = 512;
  const stex = new THREE.CanvasTexture(sc); stex.colorSpace = THREE.SRGBColorSpace; stex.anisotropy = 4;
  const shellMat = new THREE.MeshStandardMaterial({ map: stex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.32, metalness: 0.05 });
  helmet.add(ellipsoid(1, shellMat));
  const liner = ellipsoid(0.93, new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.9, side: THREE.DoubleSide }));
  helmet.add(liner);
  // cola de contrarreloj (solo cascos aero): alarga la carcasa hacia la espalda
  const tailMat = new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.05 });
  // gota: la mitad delantera queda dentro de la carcasa; la trasera se alarga y se afina hacia la espalda
  const tg = new THREE.SphereGeometry(1, 48, 24);
  const tp = tg.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const z = tp.getZ(i);
    if (z >= 0) continue;
    const t = -z; // 0..1 hacia atrás
    const k = 1 - 0.72 * t * t;
    tp.setXYZ(i, tp.getX(i) * k, tp.getY(i) * (1 - 0.6 * t * t) + 0.12 * t * t, z * 1.65);
  }
  tg.computeVertexNormals();
  const tail = new THREE.Mesh(tg, tailMat);
  tail.scale.set(HR.x * 0.95, HR.y * 0.93, HR.z * 0.93);
  tail.position.set(0, -0.004, -0.018);
  tail.visible = false;
  helmet.add(tail);
  grp.add(helmet);
  // correas: delante y detrás de la oreja, se juntan bajo ella y van a la barbilla
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.8 });
  for (const s of [-1, 1]) {
    grp.add(tube([[s * 0.094, 1.752, -0.062], [s * 0.087, 1.705, -0.07], [s * 0.078, 1.672, -0.08]], 0.0028, strapMat));
    grp.add(tube([[s * 0.09, 1.742, -0.178], [s * 0.086, 1.70, -0.12], [s * 0.078, 1.672, -0.08]], 0.0028, strapMat));
    grp.add(tube([[s * 0.078, 1.672, -0.08], [s * 0.062, 1.638, -0.05], [s * 0.03, 1.618, -0.03], [0, 1.614, -0.028]], 0.003, strapMat));
  }

  // ---- gafas
  const lc = document.createElement('canvas'); lc.width = 512; lc.height = 128;
  drawLens(lc);
  const ltex = new THREE.CanvasTexture(lc);
  const mc = document.createElement('canvas'); mc.width = 4; mc.height = 128;
  const mtex = new THREE.CanvasTexture(mc); mtex.colorSpace = THREE.SRGBColorSpace;
  const lensMat = new THREE.MeshPhysicalMaterial({ map: mtex, alphaMap: ltex, alphaTest: 0.5, transparent: false, side: THREE.DoubleSide,
    metalness: 0.75, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.2 });
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(EYE.r, EYE.r, EYE.h, 48, 1, true, -EYE.arc / 2, EYE.arc), lensMat);
  lens.position.set(0, EYE.y, EYE.z);
  lens.scale.set(0.93, 1, 1);
  grp.add(lens);
  const frameMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.1 });
  const arc = [];
  for (let k = 0; k <= 16; k++) {
    const t = -EYE.arc / 2 + (EYE.arc * k) / 16;
    arc.push([Math.sin(t) * (EYE.r + 0.002) * 0.93, EYE.y + EYE.h * 0.46, EYE.z + Math.cos(t) * (EYE.r + 0.002)]);
  }
  grp.add(tube(arc, 0.0032, frameMat)); // puente superior
  const ex = Math.sin(EYE.arc / 2) * EYE.r * 0.93, ez = EYE.z + Math.cos(EYE.arc / 2) * EYE.r;
  for (const s of [-1, 1]) { // patillas hasta encima de las orejas
    grp.add(tube([[s * ex, EYE.y + 0.012, ez], [s * 0.096, EYE.y + 0.004, ez - 0.04], [s * 0.093, EYE.y - 0.006, -0.15], [s * 0.086, EYE.y - 0.02, -0.18]], 0.0024, frameMat));
  }
  grp.traverse((o) => { o.frustumCulled = false; });
  return (root.userData.gear = { sc, stex, mc, mtex, lensMat, frameMat, tail, tailMat, key: '' });
}

// colores: { shell, vent, word, lens, frame, shape ('aero' = contrarreloj) }; drawWord(g, cx, cy, w, h, color) dibuja la marca del casco
export function paintGear(gear, col, drawWord) {
  const key = JSON.stringify(col);
  if (!gear || gear.key === key) return;
  gear.key = key;
  drawShell(gear.sc, col, drawWord);
  gear.stex.needsUpdate = true;
  gear.tail.visible = col.shape === 'aero';
  gear.tailMat.color.set(col.shell);
  // lente espejo: el color elegido, más claro arriba y más oscuro abajo
  const g = gear.mc.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.18, col.lens); gr.addColorStop(1, '#3a3a3a');
  g.fillStyle = col.lens; g.fillRect(0, 0, 4, 128);
  g.globalAlpha = 0.35; g.fillStyle = gr; g.fillRect(0, 0, 4, 128); g.globalAlpha = 1;
  gear.mtex.needsUpdate = true;
  gear.frameMat.color.set(col.frame);
}

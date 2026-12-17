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
const TILT = -0.47; // rad: la parte delantera sube (frente despejada), la trasera baja hacia la nuca
// Gafas (medidas de la cara en reposo: cejas a 1,755-1,765 m, ojos ~1,737, puente de la nariz z ≈ 0, punta z 0,02,
// sienes a ±0,068 m en z -0,05, orejas en x ±0,09, z -0,12). La pantalla rodea la cara a 1,5-2 cm de la piel,
// como unas gafas envolventes de verdad, en vez de un cilindro grande que sobresalía como una visera.
const EYE = {
  y: 1.734, // centro vertical de la pantalla (altura de los ojos)
  zc: -0.058, a: 0.083, b: 0.078, // óvalo de la pantalla visto desde arriba: centro z, semieje lateral y frontal
  t: 1.36, // ángulo hasta el borde exterior (rad): llega a las sienes
  h: 0.05, // alto en el centro
  hSide: 0.034, // alto en el borde exterior
  tiltBack: 0.007, // la parte de abajo algo más pegada a las mejillas (inclinación natural)
};
// punto de la pantalla: t ángulo (0 = centro), v -0.5..0.5 de abajo arriba
function lensPt(t, v) {
  const k = Math.abs(t) / EYE.t;
  const h = EYE.h + (EYE.hSide - EYE.h) * k * k;
  const yc = EYE.y + 0.004 * k * k; // los bordes exteriores suben un poco, hacia las sienes
  const bulge = 1 - 0.18 * v * v; // ligera curva vertical
  return [Math.sin(t) * EYE.a * (0.98 + 0.02 * bulge), yc + v * h, EYE.zc + Math.cos(t) * EYE.b * bulge + EYE.tiltBack * v];
}
function lensGeometry() {
  const NU = 48, NV = 8, pos = [], uv = [], idx = [];
  for (let j = 0; j <= NV; j++) {
    for (let i = 0; i <= NU; i++) {
      const u = i / NU, v = j / NV;
      pos.push(...lensPt(-EYE.t + 2 * EYE.t * u, v - 0.5));
      uv.push(u, v);
    }
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const a = j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1;
    idx.push(a, b, d, a, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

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
  const lens = new THREE.Mesh(lensGeometry(), lensMat);
  grp.add(lens);
  const frameMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.1 });
  // montura superior: sigue el borde de arriba de la pantalla, algo más gruesa en el centro
  const top = [];
  for (let k = 0; k <= 20; k++) {
    const t = -EYE.t + (2 * EYE.t * k) / 20, p = lensPt(t, 0.5);
    top.push([p[0] * 1.01, p[1] + 0.0015, p[2] + 0.001]);
  }
  grp.add(tube(top, 0.0034, frameMat));
  // patillas: salen del borde de la montura, van rectas por encima de las orejas (bajo las correas) y bajan detrás
  for (const s of [-1, 1]) {
    const e = lensPt(s * EYE.t, 0.4);
    grp.add(tube([[e[0], e[1], e[2]], [s * 0.086, EYE.y + 0.012, -0.075], [s * 0.093, EYE.y + 0.01, -0.118], [s * 0.088, EYE.y - 0.004, -0.148], [s * 0.078, EYE.y - 0.022, -0.162]], 0.0026, frameMat));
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

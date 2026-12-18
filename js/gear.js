// Casco, gafas y pelo del ciclista hechos a medida de su cabeza (three.js), en lugar de los del modelo de Blender.
// Referencia: la hoja de la cabeza del ciclista de Sergio (casco de carretera compacto con rejillas grandes,
// gafas envolventes de espejo con montura, barboquejo con cierres y ajuste trasero con rueda).
// Casco: carcasa ajustada a la cabeza, borde que sube por encima de las orejas y baja en la nuca, rejillas reales
// (huecos con el interior negro), canto inferior y nombre de la marca en los lados.
// Gafas: pantalla envolvente pegada a la cara (a la altura de los ojos, apoyada en la nariz), montura arriba y en los
// lados, almohadillas de la nariz y patillas por encima de las orejas.
// Pelo corto: se saca de la propia piel de la cabeza (por encima de la línea del pelo) y asoma bajo el casco.
// Todo va colgado del hueso de la cabeza, así sigue la postura de pedaleo y la del menú.
import * as THREE from 'three';

// Medidas de la cabeza del modelo en reposo (m, ejes glTF: y arriba, z delante); se corrigen con la altura real.
// Coronilla 1,864; cejas 1,755-1,765; ojos ~1,737; puente de la nariz z ≈ 0, punta z 0,02 a 1,71; frente z ≈ 0 a 1,79;
// sienes ±0,068 en z -0,05; orejas x ±0,09, y 1,704-1,758, z -0,125..-0,099; nuca z -0,206.
const HEAD_TOP = 1.8641536;
const HEAD_HW = 0.085; // medio ancho de la cabeza 10 cm por debajo de HEAD_TOP (ver headBone)

// ---- casco
const HC = { x: 0, y: 1.775, z: -0.108 }; // centro de la carcasa
const HR = { x: 0.106, y: 0.103, z: 0.134 }; // semiejes: 1,5 cm por fuera de la cabeza a los lados y arriba
// altura del borde de la carcasa: por encima de las cejas delante, por encima de las orejas a los lados, nuca detrás
const RIM = { front: 1.787, side: 1.768, back: 1.702 };
const LINER = 0.94; // interior negro (se ve por las rejillas)
// Forma del casco elegido en la tienda (colores.shape y colores.size): proporciones de la carcasa, cola y borde trasero
const SHAPES = {
  carretera: { x: 1, y: 1, z: 1, back: 0.07, rb: 0 },
  aero: { x: 1, y: 1, z: 1, back: 0.07, rb: 0 },
  aerocarretera: { x: 0.99, y: 0.95, z: 1.03, back: 0.17, rb: 0 }, // carretera rápida: lisa, algo más baja y con cola corta
  ligero: { x: 0.99, y: 0.98, z: 1, back: 0.05, rb: 0.004 }, // escalador: muchas rejillas, perfil bajo
  urbano: { x: 1.04, y: 1.05, z: 0.97, back: 0, rb: -0.012 }, // ciudad: redondo y que baja más por detrás
  mtb: { x: 1.02, y: 1.02, z: 1.01, back: 0.1, rb: -0.02 }, // montaña: cubre más la nuca y lleva visera
};
let G = { ...SHAPES.carretera, s: 1 };

// ---- gafas
const EYE = {
  y: 1.737, // centro vertical de la pantalla (altura de los ojos)
  zc: -0.06, a: 0.088, b: 0.082, // óvalo de la pantalla visto desde arriba: centro z, semieje lateral y frontal
  t: 1.38, // ángulo hasta el borde exterior (rad): llega a las sienes
  h: 0.056, // alto en el centro
  hSide: 0.046, // alto en el borde exterior
  tiltBack: 0.007, // la parte de abajo algo más pegada a las mejillas (inclinación natural)
};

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
  // tamaño de la cabeza: ancho de la piel 10 cm por debajo de lo más alto (la mujer la tiene algo más pequeña);
  // casco, correas y gafas se escalan con él desde la coronilla
  let hw = 0;
  const g = skinned.geometry, I = g.index, groups = g.groups.length ? g.groups : [{ start: 0, count: I ? I.count : pos.count, materialIndex: 0 }];
  for (const gr of groups) {
    const mat = Array.isArray(skinned.material) ? skinned.material[gr.materialIndex] : skinned.material;
    if (mat?.name !== 'rider_skin') continue;
    for (let t = gr.start; t < gr.start + gr.count; t++) {
      const i = I ? I.getX(t) : t;
      if (Math.abs(pos.getY(i) - (top - 0.1)) < 0.006) hw = Math.max(hw, Math.abs(pos.getX(i)));
    }
  }
  const s = hw ? THREE.MathUtils.clamp(hw / HEAD_HW, 0.85, 1.1) : 1;
  return { bone, skinned, m: new THREE.Matrix4().multiplyMatrices(inv, skinned.bindMatrix), dy: top - HEAD_TOP, s };
}

// ---------------------------------------------------------------- casco
// f = sen(phi): 1 delante, -1 detrás. Altura del borde para cada dirección.
function rimY(f) {
  return RIM.side + (f > 0 ? f * f * (RIM.front - RIM.side) : f * f * (RIM.back + G.rb - RIM.side));
}
// punto de la carcasa: u 0..1 alrededor (0,25 delante, 0,75 detrás, 0,5 lado izquierdo), t 0 (arriba) .. 1 (borde)
function shellPt(u, t, s, aero) {
  const phi = u * Math.PI * 2, f = Math.sin(phi);
  const cosMax = THREE.MathUtils.clamp((rimY(f) - HC.y) / HR.y, -0.98, 0.98);
  const th = t * Math.acos(cosMax);
  const back = f < 0 ? f * f : 0;
  const lz = HR.z * G.z * (1 + G.back * back); // la parte trasera algo más alargada (cola corta, como los cascos de carretera)
  const k = s * G.s;
  return [
    -Math.cos(phi) * Math.sin(th) * HR.x * G.x * k,
    HC.y + Math.cos(th) * HR.y * G.y * k - (aero ? 0 : 0.004 * back * Math.sin(th)),
    HC.z + f * Math.sin(th) * lz * k,
  ];
}
function shellGeometry(s, aero) {
  const NU = 128, NT = 40, pos = [], uv = [], idx = [];
  for (let j = 0; j <= NT; j++) {
    for (let i = 0; i <= NU; i++) {
      const u = i / NU, t = j / NT;
      pos.push(...shellPt(u, t, s, aero));
      uv.push(u, 1 - t);
    }
  }
  for (let j = 0; j < NT; j++) for (let i = 0; i < NU; i++) {
    const a = j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// canto inferior: une la carcasa con el interior (grosor del casco)
function rimGeometry() {
  const N = 128, pos = [], idx = [];
  for (let i = 0; i <= N; i++) {
    pos.push(...shellPt(i / N, 1, 1), ...shellPt(i / N, 1, LINER));
    if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// Textura de la carcasa: color, nombre de la marca y huecos de las rejillas (alfa 0) con un filo del color «vent»
function drawShell(c, col, drawWord) {
  const W = c.width, H = c.height, g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  g.fillStyle = col.shell; g.fillRect(0, 0, W, H);
  // canto inferior un poco más oscuro
  g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, H * 0.975, W, H * 0.025);
  // nombre de la marca en los dos lados, algo hacia delante
  if (drawWord) {
    for (const u of [0.555, 0.945]) {
      g.save(); g.translate(u * W, H * 0.7); g.scale(1, 1.7);
      drawWord(g, 0, 0, W * 0.1, H * 0.05, col.word);
      g.restore();
    }
  }
  const slots = [];
  const slot = (u0, v0, u1, v1, w) => slots.push([u0, v0, u1, v1, w]);
  if (col.shape === 'aero') { // casco de contrarreloj: carcasa lisa con tres tomas delante
    for (const d of [-1, 0, 1]) slot(0.25 + d * 0.05, 0.72, 0.25 + d * 0.06, 0.5, 0.016);
  } else if (col.shape === 'aerocarretera') { // carretera rápida: pocas tomas, delante y detrás
    for (const d of [-1, 0, 1]) slot(0.25 + d * 0.06, 0.84, 0.25 + d * 0.07, 0.6, 0.024);
    for (const d of [-0.5, 0.5]) slot(0.75 + d * 0.08, 0.8, 0.75 + d * 0.09, 0.55, 0.026);
  } else if (col.shape === 'urbano') { // ciudad: rejillas pequeñas y redondeadas
    for (const d of [-1, 0, 1]) slot(0.25 + d * 0.06, 0.62, 0.25 + d * 0.06, 0.56, 0.03);
    for (const d of [-1.5, -0.5, 0.5, 1.5]) slot(0.25 + d * 0.09, 0.3, 0.25 + d * 0.09, 0.24, 0.026);
    for (const d of [-0.5, 0.5]) slot(0.75 + d * 0.07, 0.62, 0.75 + d * 0.07, 0.56, 0.03);
  } else if (col.shape === 'ligero') { // escalador: muchas rejillas finas
    for (const d of [-3, -2, -1, 0, 1, 2, 3]) slot(0.25 + d * 0.04, 0.88 - Math.abs(d) * 0.03, 0.25 + d * 0.06, 0.4, 0.022);
    for (const d of [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5]) slot(0.25 + d * 0.045, 0.32, 0.25 + d * 0.15, 0.1, 0.02);
    for (const s of [1, -1]) { slot(0.25 + s * 0.17, 0.8, 0.25 + s * 0.21, 0.5, 0.022); slot(0.25 + s * 0.27, 0.8, 0.25 + s * 0.3, 0.5, 0.02); }
    for (const d of [-3, -2, -1, 0, 1, 2, 3]) slot(0.75 + d * 0.035, 0.88 - Math.abs(d) * 0.06, 0.75 + d * 0.05, 0.4, 0.022);
  } else {
    // delante: cinco tomas grandes sobre la frente que se abren hacia la coronilla
    for (const d of [-2, -1, 0, 1, 2]) slot(0.25 + d * 0.052, 0.86 - Math.abs(d) * 0.03, 0.25 + d * 0.075, 0.46, 0.032);
    // arriba: cuatro canales largos hacia atrás
    for (const d of [-1.5, -0.5, 0.5, 1.5]) slot(0.25 + d * 0.06, 0.36, 0.25 + d * 0.2, 0.12, 0.026);
    // laterales
    for (const s of [1, -1]) slot(0.25 + s * 0.17, 0.78, 0.25 + s * 0.21, 0.5, 0.028);
    // detrás: salidas de aire grandes
    for (const d of [-2, -1, 0, 1, 2]) slot(0.75 + d * 0.045, 0.86 - Math.abs(d) * 0.08, 0.75 + d * 0.06, 0.42, 0.03);
  }
  const stroke = (w, color) => {
    g.lineCap = 'round';
    for (const [u0, v0, u1, v1, sw] of slots) {
      g.strokeStyle = color; g.lineWidth = (sw + w) * W;
      g.beginPath(); g.moveTo(u0 * W, v0 * H); g.lineTo(u1 * W, v1 * H); g.stroke();
    }
  };
  stroke(0.012, col.vent); // filo de color alrededor de cada rejilla
  g.globalCompositeOperation = 'destination-out';
  stroke(0, '#000'); // los huecos
  g.globalCompositeOperation = 'source-over';
}

// ---------------------------------------------------------------- gafas
// punto de la pantalla: t ángulo (0 = centro), v -0.5..0.5 de abajo arriba
function lensPt(t, v) {
  const k = Math.abs(t) / EYE.t;
  const h = EYE.h + (EYE.hSide - EYE.h) * k * k;
  const yc = EYE.y + 0.004 * k * k; // los bordes exteriores suben un poco, hacia las sienes
  const bulge = 1 - 0.18 * v * v; // ligera curva vertical
  return [Math.sin(t) * EYE.a * (0.98 + 0.02 * bulge), yc + v * h, EYE.zc + Math.cos(t) * EYE.b * bulge + EYE.tiltBack * v];
}
function lensGeometry() {
  const NU = 64, NV = 10, pos = [], uv = [], idx = [];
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
// Silueta de la pantalla: arriba recta, lados que bajan y se recogen hacia la nariz, muesca ancha para la nariz
function drawLens(c) {
  const W = c.width, H = c.height, g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(W * 0.01, H * 0.5);
  g.quadraticCurveTo(W * 0.005, H * 0.04, W * 0.07, H * 0.03);
  g.lineTo(W * 0.93, H * 0.03);
  g.quadraticCurveTo(W * 0.995, H * 0.04, W * 0.99, H * 0.5);
  g.quadraticCurveTo(W * 0.975, H * 0.97, W * 0.78, H * 0.975);
  g.lineTo(W * 0.62, H * 0.975);
  g.quadraticCurveTo(W * 0.56, H * 0.97, W * 0.545, H * 0.6); // muesca de la nariz
  g.quadraticCurveTo(W * 0.5, H * 0.46, W * 0.455, H * 0.6);
  g.quadraticCurveTo(W * 0.44, H * 0.97, W * 0.38, H * 0.975);
  g.lineTo(W * 0.22, H * 0.975);
  g.quadraticCurveTo(W * 0.025, H * 0.97, W * 0.01, H * 0.5);
  g.fill();
}

const V = (p) => new THREE.Vector3(...p);
const tube = (pts, r, mat, seg = 24) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(V)), seg, r, 8), mat);
// pieza pequeña (cierre, regulador) orientada a lo largo de dir
function block(p, dir, size, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
  m.position.set(...p);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), V(dir).normalize());
  return m;
}

// ---------------------------------------------------------------- pelo
const smooth = (e0, e1, x) => { const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
// Altura de la línea del pelo (coordenadas del modelo en reposo) en cada punto de la cabeza
function hairline(x, z) {
  let y;
  if (z > -0.05) y = 1.806 - smooth(0.04, 0.068, Math.abs(x)) * 0.056; // frente; en las esquinas baja por la sien
  else if (z > -0.088) y = 1.75 - ((z + 0.05) / -0.038) * 0.03; // patillas (bajan hasta 1,72)
  else if (z > -0.13) y = 1.72;
  else y = 1.72 - Math.min(1, (-0.13 - z) / 0.04) * 0.062; // detrás de la oreja baja hasta la nuca
  // la oreja queda fuera: por encima de ella sí hay pelo
  const ear = smooth(0.068, 0.076, Math.abs(x)) * smooth(0.084, 0.092, -z) * (1 - smooth(0.128, 0.136, -z));
  return y + ear * 0.05;
}
function hairMesh(skinned, dy, s = 1, long = false) {
  const g = skinned.geometry, P = g.attributes.position, N = g.attributes.normal, I = g.index;
  if (!N) return null;
  const map = new Map(), pos = [], col = [], idx = [];
  // en coordenadas de la cabeza del hombre (se deshace la escala desde la coronilla)
  const amt = (i) => {
    const x = P.getX(i) / s, y = HEAD_TOP + (P.getY(i) - dy - HEAD_TOP) / s, z = HC.z + (P.getZ(i) - HC.z) / s;
    if (y < 1.64) return 0;
    let h = hairline(x, z);
    if (long && z < -0.13) h -= Math.min(1, (-0.13 - z) / 0.05) * 0.03; // melena: el pelo baja más en la nuca
    return smooth(-0.006, 0.006, y - h);
  };
  const take = (i) => {
    let k = map.get(i);
    if (k !== undefined) return k;
    k = pos.length / 3; map.set(i, k);
    const o = 0.0022; // un poco por fuera de la piel
    pos.push(P.getX(i) + N.getX(i) * o, P.getY(i) - dy + N.getY(i) * o, P.getZ(i) + N.getZ(i) * o);
    col.push(1, 1, 1, amt(i));
    return k;
  };
  // solo los triángulos de la piel (grupo del material rider_skin)
  const groups = g.groups.length ? g.groups : [{ start: 0, count: I ? I.count : P.count, materialIndex: 0 }];
  for (const gr of groups) {
    const mat = Array.isArray(skinned.material) ? skinned.material[gr.materialIndex] : skinned.material;
    if (mat?.name !== 'rider_skin') continue;
    for (let t = gr.start; t < gr.start + gr.count; t += 3) {
      const a = I ? I.getX(t) : t, b = I ? I.getX(t + 1) : t + 1, c = I ? I.getX(t + 2) : t + 2;
      if (amt(a) > 0 || amt(b) > 0 || amt(c) > 0) idx.push(take(a), take(b), take(c));
    }
  }
  if (!idx.length) return null;
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  hg.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  hg.setIndex(idx); hg.computeVertexNormals();
  const m = new THREE.Mesh(hg, new THREE.MeshStandardMaterial({ color: 0x2b1e15, roughness: 0.95, vertexColors: true, transparent: true, depthWrite: false }));
  m.renderOrder = 1;
  return m;
}

// Coleta (pelo largo recogido) que sale por debajo del casco, por detrás
function ponytail(mat) {
  const m = mat || new THREE.MeshStandardMaterial({ color: 0x2b1e15, roughness: 0.95 });
  const pts = [[0, 1.725, -0.205], [0, 1.705, -0.228], [0, 1.67, -0.24], [0, 1.625, -0.236], [0, 1.585, -0.222]].map(V);
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.TubeGeometry(curve, 24, 1, 12);
  const P = g.attributes.position, n = 25;
  // grosor: ancha bajo la goma y fina en la punta
  for (let i = 0; i < P.count; i++) {
    const k = Math.floor(i / 13) / (n - 1), c = curve.getPointAt(Math.min(1, k));
    const r = k < 0.08 ? 0.014 : 0.024 * Math.sin(Math.PI * Math.min(1, (k - 0.04) / 0.98)) + 0.004;
    P.setXYZ(i, c.x + (P.getX(i) - c.x) * r, c.y + (P.getY(i) - c.y) * r, c.z + (P.getZ(i) - c.z) * r * 0.8);
  }
  g.computeVertexNormals();
  const tail = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: m.color, roughness: 0.95 }));
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.0125, 0.004, 8, 20), new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.7 }));
  band.position.copy(curve.getPointAt(0.1)); band.lookAt(curve.getPointAt(0.16));
  const grp = new THREE.Group(); grp.add(tail, band);
  return grp;
}

export function buildGear(root) {
  if (root.userData.gear) return root.userData.gear;
  const hb = headBone(root);
  if (!hb) return null;
  const grp = new THREE.Group();
  grp.name = 'gear';
  grp.matrixAutoUpdate = false;
  // escala de la cabeza alrededor de la coronilla (todo lo de abajo está medido en la cabeza del hombre)
  const piv = new THREE.Vector3(0, HEAD_TOP, HC.z);
  const fit = new THREE.Matrix4().makeTranslation(piv.x, piv.y, piv.z).multiply(new THREE.Matrix4().makeScale(hb.s, hb.s, hb.s))
    .multiply(new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z));
  grp.matrix.copy(hb.m).multiply(new THREE.Matrix4().makeTranslation(0, hb.dy, 0)).multiply(fit);
  hb.bone.add(grp);
  const unfit = fit.clone().invert();

  // ---- pelo (asoma bajo el casco: nuca, sienes, patillas). Sale de la piel real: se deshace la escala.
  // Cabeza pequeña (mujer): pelo largo recogido en coleta.
  const long = hb.s < 0.975;
  try {
    const hair = hairMesh(hb.skinned, hb.dy, hb.s, long);
    if (hair) { hair.geometry.applyMatrix4(unfit); hair.userData.part = 'pelo'; grp.add(hair); }
    if (long) { const pt = ponytail(hair?.material); pt.userData.part = 'pelo'; grp.add(pt); }
  } catch (e) { console.warn('Pelo', e); }

  // ---- casco (se construye con la forma de serie; paintGear la cambia si el casco elegido tiene otra)
  G = { ...SHAPES.carretera, s: 1 };
  const helmet = new THREE.Group();
  const sc = document.createElement('canvas'); sc.width = 1024; sc.height = 512;
  const stex = new THREE.CanvasTexture(sc); stex.colorSpace = THREE.SRGBColorSpace; stex.anisotropy = 4;
  const shellMat = new THREE.MeshStandardMaterial({ map: stex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.38, metalness: 0.02 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.85, side: THREE.DoubleSide });
  const shellM = new THREE.Mesh(shellGeometry(1), shellMat), linerM = new THREE.Mesh(shellGeometry(LINER), darkMat); // carcasa e interior
  const rimM = new THREE.Mesh(rimGeometry(), new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.8, side: THREE.DoubleSide }));
  helmet.add(shellM, linerM, rimM);
  // visera (cascos de montaña)
  const visorMat = new THREE.MeshStandardMaterial({ roughness: 0.4, side: THREE.DoubleSide });
  const visor = new THREE.Mesh(new THREE.BufferGeometry(), visorMat);
  visor.visible = false;
  helmet.add(visor);
  // cola de contrarreloj (solo cascos aero): alarga la carcasa hacia la espalda
  const tailMat = new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.05 });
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
  tail.scale.set(HR.x * 0.95, HR.y * 0.9, HR.z * 0.93);
  tail.position.set(HC.x, HC.y - 0.006, HC.z - 0.018);
  tail.rotation.x = -0.32;
  tail.visible = false;
  helmet.add(tail);
  grp.add(helmet);

  // ajuste trasero: banda bajo la nuca con su rueda
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.8 });
  const cradle = [];
  for (let k = -8; k <= 8; k++) {
    const a = (k / 8) * 1.25; // de oreja a oreja por detrás
    cradle.push([Math.sin(a) * 0.092, 1.712 + 0.022 * Math.pow(Math.abs(k / 8), 2), -0.118 - Math.cos(a) * 0.094]);
  }
  grp.add(tube(cradle, 0.004, strapMat, 40));
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.014, 0.009, 24), strapMat);
  dial.rotation.x = Math.PI / 2; dial.position.set(0, 1.712, -0.215);
  grp.add(dial);
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.004, 16), new THREE.MeshStandardMaterial({ color: 0x3a3c41, roughness: 0.5 }));
  knob.rotation.x = Math.PI / 2; knob.position.set(0, 1.712, -0.221);
  grp.add(knob);

  // correas: delante y detrás de la oreja, se juntan bajo ella (regulador) y van al cierre bajo la barbilla
  for (const s of [-1, 1]) {
    const J = [s * 0.08, 1.676, -0.088];
    // anclajes en el borde del casco, por dentro (delante y detrás de la oreja)
    const fa = shellPt(s > 0 ? 0.43 : 0.07, 1, 0.96), ra = shellPt(s > 0 ? 0.6 : 0.9, 1, 0.96);
    grp.add(tube([fa, [s * 0.091, 1.725, -0.07], J], 0.0032, strapMat));
    grp.add(tube([ra, [s * 0.088, 1.705, -0.125], J], 0.0032, strapMat));
    grp.add(tube([J, [s * 0.066, 1.642, -0.06], [s * 0.034, 1.62, -0.036], [s * 0.012, 1.616, -0.03]], 0.0034, strapMat));
    grp.add(block([s * 0.081, 1.68, -0.088], [0, 1, 0.15], [0.006, 0.016, 0.012], strapMat)); // regulador
  }
  grp.add(block([0, 1.615, -0.031], [1, 0, 0], [0.008, 0.026, 0.012], strapMat)); // cierre

  // ---- gafas
  const lc = document.createElement('canvas'); lc.width = 512; lc.height = 128;
  drawLens(lc);
  const ltex = new THREE.CanvasTexture(lc);
  const mc = document.createElement('canvas'); mc.width = 4; mc.height = 128;
  const mtex = new THREE.CanvasTexture(mc); mtex.colorSpace = THREE.SRGBColorSpace;
  const lensMat = new THREE.MeshPhysicalMaterial({ map: mtex, emissiveMap: mtex, emissive: 0xffffff, emissiveIntensity: 0.28,
    alphaMap: ltex, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.35, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04 });
  grp.add(new THREE.Mesh(lensGeometry(), lensMat));
  const frameMat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.1 });
  // montura: barra de arriba siguiendo la pantalla y los dos lados exteriores
  const top = [];
  for (let k = 0; k <= 24; k++) {
    const t = -EYE.t * 0.985 + (1.97 * EYE.t * k) / 24, p = lensPt(t, 0.47);
    top.push([p[0] * 1.004, p[1], p[2] + 0.0012]);
  }
  grp.add(tube(top, 0.0032, frameMat, 48));
  for (const s of [-1, 1]) {
    const side = [];
    for (let k = 0; k <= 6; k++) { const p = lensPt(s * EYE.t * 0.985, 0.47 - k * 0.11); side.push([p[0] * 1.004, p[1], p[2]]); }
    grp.add(tube(side, 0.0028, frameMat, 12));
    // patillas: rectas hacia atrás por encima de la oreja (bajo las correas) y bajan detrás de ella
    const e = lensPt(s * EYE.t * 0.985, 0.38);
    grp.add(tube([[e[0], e[1], e[2]], [s * 0.089, EYE.y + 0.016, -0.075], [s * 0.094, EYE.y + 0.019, -0.112], [s * 0.091, EYE.y + 0.012, -0.142], [s * 0.08, EYE.y - 0.012, -0.165]], 0.003, frameMat));
  }
  grp.traverse((o) => { o.frustumCulled = false; });
  // qué es cada pieza (Inicio «de calle»: sin casco y con gafas opcionales, ver home3d.js)
  for (const c of grp.children) if (!c.userData.part) c.userData.part = c.material === lensMat || c.material === frameMat ? 'gafas' : 'casco';
  return (root.userData.gear = { grp, sc, stex, mc, mtex, lensMat, frameMat, tail, tailMat, shellM, linerM, rimM, visor, visorMat, shapeKey: 'carretera|1', key: '' });
}

// Cambia la forma y la talla de la carcasa (rehace sus mallas; las correas y las gafas no cambian)
function visorGeometry() {
  const pos = [], idx = [], N = 24;
  for (let i = 0; i <= N; i++) {
    const u = 0.13 + (0.24 * i) / N, p = shellPt(u, 1, 1);
    const dx = p[0] - HC.x, dz = p[2] - HC.z, l = Math.hypot(dx, dz) || 1, k = 1 - Math.pow(Math.abs(i / N - 0.5) * 2, 3) * 0.7;
    pos.push(...p, p[0] + (dx / l) * 0.05 * k, p[1] - 0.016 * k, p[2] + (dz / l) * 0.05 * k);
    if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function setShape(gear, shape, size) {
  const key = shape + '|' + size;
  if (gear.shapeKey === key) return;
  gear.shapeKey = key;
  G = { ...(SHAPES[shape] || SHAPES.carretera), s: size };
  for (const [m, geo] of [[gear.shellM, () => shellGeometry(1)], [gear.linerM, () => shellGeometry(LINER)], [gear.rimM, rimGeometry]]) {
    m.geometry.dispose(); m.geometry = geo();
  }
  gear.visor.geometry.dispose();
  gear.visor.geometry = shape === 'mtb' ? visorGeometry() : new THREE.BufferGeometry();
  gear.visor.visible = shape === 'mtb';
  gear.tail.scale.set(HR.x * 0.95 * size, HR.y * 0.9 * size, HR.z * 0.93 * size);
}

// colores: { shell, vent, word, lens, frame, shape (carretera, aero, aerocarretera, ligero, urbano, mtb), size (talla) }; drawWord(g, cx, cy, w, h, color) dibuja la marca del casco
export function paintGear(gear, col, drawWord) {
  const key = JSON.stringify(col);
  if (!gear || gear.key === key) return;
  gear.key = key;
  setShape(gear, col.shape || 'carretera', col.size || 1);
  drawShell(gear.sc, col, drawWord);
  gear.stex.needsUpdate = true;
  gear.visorMat.color.set(col.vent);
  gear.tail.visible = col.shape === 'aero';
  gear.tailMat.color.set(col.shell);
  // lente espejo iridiscente: más oscura arriba y más clara (amarillenta si es de color cálido) abajo
  const base = new THREE.Color(col.lens), hsl = {};
  base.getHSL(hsl);
  const warm = hsl.s > 0.3 && (hsl.h < 0.14 || hsl.h > 0.9);
  const topC = base.clone().lerp(new THREE.Color(warm ? '#6e0612' : '#000000'), 0.5);
  const botC = base.clone().lerp(new THREE.Color(warm ? '#ffd23c' : '#ffffff'), warm ? 0.6 : 0.3);
  const g = gear.mc.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, '#' + topC.getHexString()); gr.addColorStop(0.45, col.lens); gr.addColorStop(1, '#' + botC.getHexString());
  g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
  gear.mtex.needsUpdate = true;
  gear.frameMat.color.set(col.frame);
}

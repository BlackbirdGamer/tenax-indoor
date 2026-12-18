// Revisor del terreno cartoon (herramienta de desarrollo, no forma parte de la app).
// Genera el terreno de una ruta entera con el mismo código que la app (cartoon.js) y lo recorre cada 2,5 m,
// por donde va el ciclista, midiendo 8 tipos de error. Abrir revisor.html?ruta=legion (o alpe, o una URL de GPX).
// Parámetros: d0, d1 (km), paso (m de ventana, 600 por defecto).
import * as THREE from 'three';
import { parseGpx, fillMissingElevation, buildRoute } from './js/gpx.js?v=119';
import { SceneCartoon } from './js/cartoon.js?v=119';
import { planetOf, toVirtual, loadPlanetWindow } from './js/planets.js?v=203'; // misma versión que importa cartoon.js

const Q = new URLSearchParams(location.search);
const out = document.getElementById('out');
const log = (t) => { out.textContent = t; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ROUTES = { legion: 'samples/la-legion-ronda-2025.gpx', alpe: 'samples/alpe-dhuez.gpx' };
const HW = { motorway: 6, trunk: 5, primary: 4, secondary: 3.5, tertiary: 3, minor: 2.5, service: 1.8, busway: 2.5, track: 1.5, path: 0.85, raceway: 3 };
export const TYPES = {
  rampa: 'Rampa (la altura del ciclista cambia de pendiente respecto al GPX)',
  escalon: 'Escalón (salto de altura en 2,5 m)',
  tapa: 'Suelo tapando la calzada o el camino',
  fuera: 'Ciclista fuera de su calzada o camino',
  agua: 'Ciclista sobre agua',
  obstaculo: 'Obstáculo en la trayectoria',
  colgada: 'Calzada colgada (el suelo cae junto al borde)',
  pared: 'Paredón de tierra pegado a la calzada',
  firme: 'Franja de acera o tierra bajo el ciclista con una calzada asfaltada a menos de 3 m',
};

async function main() {
  const key = Q.get('ruta') || 'legion';
  const file = ROUTES[key] || key;
  log('Cargando ruta ' + file);
  const { name, pts, type } = parseGpx(await (await fetch(file)).text());
  // Marte y la Luna (ruta=marte-gale, luna-tranquilidad… o el GPX): coordenadas virtuales y relieve recortado
  const pl = planetOf(type);
  if (pl) { toVirtual(pl, pts); await loadPlanetWindow(file.replace(/\.gpx$/, '.dem.json')).catch(() => {}); }
  else await fillMissingElevation(pts);
  const route = buildRoute(name, pts);
  route.planet = pl?.id; route.world = pl;
  if (ROUTES[key]) route.osmUrl = file.replace(/\.gpx$/, Q.get('osm') ? '.osm-' + Q.get('osm') + '.json' : '.osm.json') + '?v=119';
  const s = new SceneCartoon('toon');
  if (Q.get('sinfoto')) s.noOrtho = true;
  // catastro=archivo: solo los edificios del Catastro ya preparados de la ruta (samples/<ruta>.catastro.json), sin preguntar a nadie
  if (Q.get('catastro') === 'archivo') { route.catUrl = file.replace(/\.gpx$/, '.catastro.json') + '?v=203'; s.catOnlyBaked = true; }
  if (Q.get('sincatastro')) s.noCatastro = true; // sin edificios del Catastro (si el servicio no responde, todas las pasadas igual)
  if (Q.get('mdt') === '0') s.noMdt = true; // para comparar con el relieve de 30 m
  if (Q.get('mdtr')) globalThis.MDT_R = +Q.get('mdtr');
  if (Q.get('sigpac') === '0') s.noSigpac = true; // para comparar sin los recintos del SIGPAC
  await initSinGL(s);
  s.mlyToken = Q.get('mly') || '';
  s.setRoute(route, 'carretera');
  if (s.catOnlyBaked) { s._catReset(route); await s._catBaked; }
  await s._routeProfile();
  await s._osmDetails();
  const W = window; W.scene = s; W.route = route;

  const step = route.step, n = route.n;
  const D0 = (Number(Q.get('d0')) || 0) * 1000, D1 = Math.min(route.total, (Number(Q.get('d1')) || 1e9) * 1000);
  const WIN = Number(Q.get('paso')) || 600;
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const samples = []; // por cada punto f4: { f4, y, y0, err: {tipo: valor} }
  const found = [], dbg = [];
  const t0 = performance.now();
  const groundMats = new Set([s.mat.terrain, s.mat.area, s.mat.route, s.mat.walk, s.mat.road, s.mat.solid]);
  const kindOf = (o) => (o.material === s.mat.terrain ? 'terreno' : o.material === s.mat.area ? 'area' : o.material === s.mat.solid ? 'solido' : o.material === s.mat.road ? 'calle' : o.material === s.mat.route ? 'ruta' : o.material === s.mat.walk ? 'acera' : 'otro');
  const meshesAt = (x, z, pred) => {
    const list = [];
    for (const c of s.chunks.values()) {
      if (!c.group) continue;
      for (const o of c.group.children) {
        if (!(o.isMesh || o.isInstancedMesh) || !pred(o)) continue;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        const b = o.isInstancedMesh ? null : o.geometry.boundingBox;
        if (b && (x < b.min.x - 0.5 || x > b.max.x + 0.5 || z < b.min.z - 0.5 || z > b.max.z + 0.5)) continue;
        list.push(o);
      }
    }
    return list;
  };
  const hitsDown = (x, z, ytop, far, pred) => {
    ray.set(new THREE.Vector3(x, ytop, z), down); ray.far = far;
    return ray.intersectObjects(meshesAt(x, z, pred), false);
  };
  const isWater = (h) => {
    const col = h.object.geometry.attributes.color; if (!col || !h.face) return false;
    const r = col.getX(h.face.a), g = col.getY(h.face.a), b = col.getZ(h.face.a);
    return Math.abs(r - 0.102) < 0.06 && b > 0.65 && g > 0.3 && g < 0.6; // #5aa9df en lineal
  };

  for (let d = D0; d < D1; d += WIN) {
    s._manage(d);
    const need = s._needed(d - 20, Math.min(D1, d + WIN) + 20);
    const tw = performance.now();
    for (;;) {
      s._focus = null;
      // en la app, _manage vuelve a pedir cada 20 fotogramas los trozos que se descartan al llegar los edificios del
      // Catastro; aquí hay que pedirlos otra vez o se espera 3 min y se revisa sin suelo («colgada 12»)
      s._ensure(need);
      s._buildSome(300);
      let ok = true;
      for (const k of need) if (!s.chunks.get(k)?.built) { ok = false; break; }
      if (ok || performance.now() - tw > 180000) break;
      await sleep(30);
    }
    // Recorrido cada 2,5 m
    const f0 = Math.round(d / step * 4), f1 = Math.min((n - 1) * 4 - 1, Math.round(Math.min(D1, d + WIN) / step * 4));
    for (let f4 = f0; f4 < f1; f4++) {
      const fi = f4 / 4, i = Math.floor(fi);
      const [x, z] = s._pathXZ(f4), [x2, z2] = s._pathXZ(f4 + 1);
      const L = Math.hypot(x2 - x, z2 - z) || 1, hx = (x2 - x) / L, hz = (z2 - z) / L, nx = -hz, nz = hx;
      const fb = s._riderY(fi), y0 = s._routeY(fi);
      const y = Math.max(s._groundXZ(x + hx * 0.55, z + hz * 0.55, y0, fb), s._groundXZ(x - hx * 0.55, z - hz * 0.55, y0, fb));
      const rd = s.surf[i] ? s._mroad?.get(i) : null;
      // firme: el ciclista va por una acera, plaza, camino o senda del mapa teniendo una calzada a menos de 3 m
      const firmeErr = (() => {
        if ((f4 & 3) || !rd || !(['footway', 'pedestrian', 'steps', 'cycleway'].includes(rd.sub) || rd.cls === 'track' || rd.cls === 'path')) return false;
        for (const t of s.tiles.values()) for (const per of t.data?.per || []) for (const r2 of per.roads) {
          if (r2.sub || ['track', 'path', 'rail'].includes(r2.cls)) continue;
          const p = r2.pts;
          for (let k = 0; k + 3 < p.length; k += 2) {
            const ax = p[k], az = p[k + 1], bx = p[k + 2] - ax, bz = p[k + 3] - az;
            if (Math.min(ax, ax + bx) - 8 > x || Math.max(ax, ax + bx) + 8 < x || Math.min(az, az + bz) - 8 > z || Math.max(az, az + bz) + 8 < z) continue;
            const tt = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)));
            const hwr = (HW[r2.cls] ?? 2.5);
            if (Math.hypot(x - ax - bx * tt, z - az - bz * tt) < hwr + 3) return true;
          }
        }
        return false;
      })();
      const hw = rd ? Math.min(3, HW[rd.cls] ?? 2.5) : 1.2;
      const bridge = s.flag[i] || s.flag[i + 1];
      const e = {};
      if (firmeErr) e.firme = 1;
      // superficie bajo el ciclista
      const hs = hitsDown(x, z, y + 2.4, 6, (o) => groundMats.has(o.material));
      const top = hs.find((h) => h.point.y <= y + 0.05) || hs[0];
      if (top) {
        const kt = kindOf(top.object);
        // suelo tapando: hay terreno/zona justo encima de una calzada o camino que queda debajo
        const roadBelow = hs.find((h) => ['calle', 'ruta', 'acera'].includes(kindOf(h.object)) && h.point.y < top.point.y - 0.04);
        if (['terreno', 'area'].includes(kt) && roadBelow && top.point.y - roadBelow.point.y < 1.5) e.tapa = top.point.y - roadBelow.point.y;
        if (s.surf[i] && !bridge && kt === 'terreno' && !roadBelow) e.fuera = 1;
        if (isWater(top)) e.agua = 1;
      }
      // obstáculo: cualquier cosa que no sea suelo dentro del hueco del ciclista (centro y ±35 cm)
      for (const off of [0, -0.35, 0.35]) {
        const px = x + nx * off, pz = z + nz * off;
        const oh = hitsDown(px, pz, y + 1.9, 1.75, (o) => !groundMats.has(o.material) || o.material === s.mat.solid || o.material === s.mat.terrain);
        const h = oh.find((q) => q.point.y > y + 0.25 && !(q.object.material === s.mat.terrain && q.point.y < y + 0.6));
        if (h) { e.obstaculo = Math.max(e.obstaculo || 0, h.point.y - y); e.obsKind = h.object.material === s.mat.terrain ? 'terreno' : h.object.isInstancedMesh ? 'árbol/mobiliario' : h.object.material === s.mat.walls ? 'edificio' : h.object.material === s.mat.roofs ? 'tejado' : h.object.material === s.mat.solid ? 'sólido' : h.object.material === s.mat.line ? 'líneas' : (h.object.name || h.object.material?.name || h.object.material?.type || 'otro'); }
      }
      // a los lados: colgada (el suelo cae > 1,2 m en el borde) y paredón (terreno > 2,5 m a 1,5 m del borde)
      if (!bridge) {
        for (const sd of [-1, 1]) {
          const ex = x + nx * sd * (hw + 0.6), ez = z + nz * sd * (hw + 0.6);
          const eh = hitsDown(ex, ez, y + 6, 12, (o) => groundMats.has(o.material));
          const below = eh.find((h) => h.point.y <= y + 0.3);
          if (!eh.length || (below && y - below.point.y > 1.2 && !eh.some((h) => h.point.y > below.point.y + 0.2 && h.point.y <= y + 0.3))) e.colgada = Math.max(e.colgada || 0, below ? y - below.point.y : 12);
          const wx = x + nx * sd * (hw + 1.5), wz = z + nz * sd * (hw + 1.5);
          const wh = hitsDown(wx, wz, y + 12, 12, (o) => o.material === s.mat.terrain);
          if (wh.length && wh[0].point.y > y + 2.5) e.pared = Math.max(e.pared || 0, wh[0].point.y - y);
        }
      }
      if (Q.get('debug')) dbg.push(`${(f4 * step / 4000).toFixed(4)} y=${y.toFixed(2)} y0=${y0.toFixed(2)} fb=${fb.toFixed(2)} surf=${s.surf[i]} fl=${s.flag[i]} ${rd ? rd.cls + '/' + (rd.sub || '') : '-'} | ${hs.map((h) => kindOf(h.object) + ':' + h.point.y.toFixed(2)).join(' ')} | ${Object.keys(e).join(',')} | pas ${s._passesNear?.(x, z, 25).map((k) => k + ':' + (s.relev[k] - s.h0).toFixed(2)).join(' ')} pY=${(s._pathY(x, z, 2) - s.h0).toFixed(2)} snap=${Math.hypot(...s._snap(fi)).toFixed(1)} xz=${x.toFixed(1)},${z.toFixed(1)}`);
      samples.push({ f4, y, y0 });
      const k = samples.length - 1;
      // rampas y escalones respecto al perfil del GPX
      if (k >= 1 && samples[k - 1].f4 === f4 - 1) {
        const dy = y - samples[k - 1].y, dr = y0 - samples[k - 1].y0;
        if (Math.abs(dy - dr) > 0.25) e.escalon = Math.abs(dy - dr);
      }
      if (k >= 4 && samples[k - 4].f4 === f4 - 4) {
        const g = (y - samples[k - 4].y) / 10, gr = (y0 - samples[k - 4].y0) / 10;
        if (Math.abs(g - gr) > 0.08) e.rampa = Math.abs(g - gr) * 100;
      }
      for (const t of Object.keys(TYPES)) if (e[t] != null) found.push({ t, f4, v: e[t], k: t === 'obstaculo' ? e.obsKind : '', st: s.street[i] || '' });
    }
    const pct = Math.round(((Math.min(D1, d + WIN) - D0) / (D1 - D0)) * 100);
    if (Q.get('out')) fetch('/__out?' + Q.get('out') + '.prog', { method: 'POST', body: `${pct} % km ${(Math.min(D1, d + WIN) / 1000).toFixed(1)} · ${Math.round((performance.now() - t0) / 1000)} s` }).catch(() => {});
    log(report(found, route, `Revisando… ${pct} % (km ${(Math.min(D1, d + WIN) / 1000).toFixed(1)}) · ${Math.round((performance.now() - t0) / 1000)} s`));
  }
  const OUT = Q.get('out'); // con un servidor de pruebas que admite POST (/__out?nombre), el informe se guarda en un archivo
  const save = async (txt) => { if (OUT) await fetch('/__out?' + OUT, { method: 'POST', body: txt }).catch(() => {}); };
  if (dbg.length) { log(dbg.join('\n')); await save(dbg.join('\n')); document.title = 'FIN revisor'; return; }
  log(report(found, route, `FIN · ${Math.round((performance.now() - t0) / 1000)} s`));
  W.found = found;
  await save(out.textContent);
  document.title = 'FIN revisor';
}

// Igual que SceneCartoon.init pero sin WebGL (el navegador de pruebas no lo tiene): solo lo que usa la generación
async function initSinGL(s) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  s.scene = new THREE.Scene();
  s.camera = new THREE.PerspectiveCamera(60, 1.6, 0.8, 1600);
  const lam = () => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  s.mat = { terrain: lam(), area: lam(), route: lam(), walk: lam(), road: lam(), line: lam(), walls: lam(), roofs: lam(), solid: lam(),
    trunk: new THREE.MeshLambertMaterial(), crown: new THREE.MeshLambertMaterial(), prop: lam() };
  s.treeGeo = { trunk: new THREE.CylinderGeometry(0.14, 0.22, 1, 5).translate(0, 0.5, 0), crown: new THREE.IcosahedronGeometry(1, 0) };
  s.props = {};
  try {
    const gl = await new GLTFLoader().loadAsync('models/props.glb?v=1');
    gl.scene.traverse((o) => { if (o.isMesh) s.props[o.name] = o.geometry; });
    if (s.props.crown) s.treeGeo.crown = s.props.crown;
    if (s.props.trunk) s.treeGeo.trunk = s.props.trunk;
  } catch (e) { console.warn('Sin mobiliario 3D', e); }
  s.riderGroup = new THREE.Group(); s.scene.add(s.riderGroup);
  s.shadow = new THREE.Object3D(); s.marker = new THREE.Object3D();
  s._credit = () => {};
  const tj = await (await fetch('https://tiles.openfreemap.org/planet')).json();
  s.mvtUrl = tj.tiles[0];
}

// Puntos: muestras seguidas del mismo tipo (a menos de 10 m) cuentan como un punto
function report(found, route, head) {
  const byT = {};
  for (const f of found) (byT[f.t] ||= []).push(f);
  const pts = [];
  for (const [t, list] of Object.entries(byT)) {
    list.sort((a, b) => a.f4 - b.f4);
    let cur = null;
    for (const f of list) {
      if (cur && f.f4 - cur.f1 <= 4) { cur.f1 = f.f4; cur.v = Math.max(cur.v, f.v); cur.n++; }
      else { cur = { t, f0: f.f4, f1: f.f4, v: f.v, n: 1, k: f.k, st: f.st }; pts.push(cur); }
    }
  }
  pts.sort((a, b) => a.f0 - b.f0);
  const lines = [head, `Ruta: ${route.name} · ${(route.total / 1000).toFixed(1)} km`, `TOTAL puntos: ${pts.length}`];
  for (const t of Object.keys(TYPES)) lines.push(`  ${t}: ${pts.filter((p) => p.t === t).length}`);
  lines.push('');
  for (const p of pts) lines.push(`${(p.f0 * route.step / 4000).toFixed(2)} ${p.t} ${p.v.toFixed(2)} ${p.n * 2.5}m ${p.k || ''} ${p.st}`.trim());
  return lines.join('\n');
}

main().catch((e) => {
  log('ERROR ' + (e.stack || e)); console.error(e);
  if (Q.get('out')) fetch('/__out?' + Q.get('out'), { method: 'POST', body: 'ERROR ' + (e.stack || e) });
});

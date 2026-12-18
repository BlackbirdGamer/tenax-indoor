// Rivales y grupeta en 3D (gráficos cartoon). Cada equipo es una copia del ciclista con la equipación de su marca
// (kit.js); cada corredor es un clon ligero de la copia de su equipo (comparte mallas y texturas). Solo se dibujan los
// más cercanos al usuario (16 en PC, 8 en móvil): el resto sigue en la carrera y en la tabla, pero sin muñeco.
// Cartel discreto con la bandera y el nombre: aparece poco a poco al acercarte a un rival y se apaga al dejarlo atrás
// (como mucho tres a la vez, semitransparentes, para que con mucha gente no se llene la pantalla).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { RIDER_PARAMS, riderSet, coastCrank } from './rider-params.js?v=212';
import { applyKit } from './kit.js?v=212';
import { drawFlag } from './flags.js?v=212';

const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export class Peloton3D {
  constructor(scene, teams, kind, mobile) {
    this.s = scene;            // SceneCartoon
    this.teams = [...teams];   // [{ equip, sex? }] (los ciclistas online añaden los suyos sobre la marcha: addTeam)
    this.kind = kind;
    this.p = RIDER_PARAMS[kind] || RIDER_PARAMS.carretera;
    this.bufs = new Map();     // archivo del modelo → su contenido (hombre y mujer)
    this.tplAnims = [];
    this.cap = mobile ? 8 : 16;
    this.range = mobile ? 160 : 240;
    this.tpl = new Array(teams.length).fill(null);
    this.free = teams.map(() => []);
    this.inst = new Map();     // key → instancia en uso
    this.group = new THREE.Group();
    this.group.name = 'peloton';
    scene.scene.add(this.group);
    this.shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.2, depthWrite: false });
    this.shadowGeo = new THREE.CircleGeometry(1, 16);
    this.dead = false;
    // Las copias de cada equipo se preparan de una en una (la grupeta, que va pegada al usuario, la primera)
    const order = this.teams.map((_, i) => i).sort((a, b) => (this.teams[b].mine ? 1 : 0) - (this.teams[a].mine ? 1 : 0));
    this.chain = Promise.resolve();
    for (const ti of order) this._queue(ti);
  }

  // Un equipo más con la partida empezada (un ciclista online que llega). Devuelve su número.
  addTeam(team) {
    const ti = this.teams.push(team) - 1;
    this.tpl.push(null); this.free.push([]);
    this._queue(ti);
    return ti;
  }
  _queue(ti) { this.chain = this.chain.then(() => this._loadTeam(ti)).catch((e) => console.warn('Rivales: equipo', ti, e)); }
  _buffer(url) {
    if (!this.bufs.has(url)) this.bufs.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error('modelo ' + r.status); return r.arrayBuffer(); }));
    return this.bufs.get(url);
  }
  async _loadTeam(ti) {
    if (this.dead) return;
    const team = this.teams[ti];
    const url = team.sex ? riderSet(this.kind, team.sex).url : `models/${this.p.model}?v=${this.p.v}`;
    const buf = await this._buffer(url);
    if (this.dead) return;
    const gltf = await new GLTFLoader().parseAsync(buf.slice(0), '');
    const root = gltf.scene;
    root.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; if (o.material) o.material.envMapIntensity = 0.35; } });
    await applyKit(root, team.equip, this.kind);
    if (this.dead) return;
    this.tplAnims[ti] = gltf.animations;
    this.tpl[ti] = root;
    await new Promise((r) => setTimeout(r, 30)); // deja respirar a la escena entre equipo y equipo
  }

  _make(ti) {
    const tpl = this.tpl[ti];
    if (!tpl) return null;
    const pooled = this.free[ti].pop();
    if (pooled) return pooled;
    // kit.js guarda en userData cosas con referencias circulares (el clon las copiaría con JSON): fuera mientras se clona
    const ud = [];
    tpl.traverse((o) => { ud.push([o, o.userData]); o.userData = {}; });
    let model;
    try { model = skClone(tpl); } finally { for (const [o, u] of ud) o.userData = u; }
    const g = new THREE.Group();
    g.add(model);
    const sh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    sh.rotation.x = -Math.PI / 2; sh.scale.set(0.45, 1.05, 1); sh.position.y = 0.03; sh.renderOrder = 2;
    g.add(sh);
    const nodes = {};
    model.traverse((o) => { if (o.name) nodes[o.name] = o; });
    let mixer = null, t0 = 0, len = 1;
    const anims = this.tplAnims[ti];
    if (anims?.length) {
      mixer = new THREE.AnimationMixer(model);
      let a = Infinity, b = 0;
      for (const clip of anims) {
        mixer.clipAction(clip).play();
        for (const tr of clip.tracks) { a = Math.min(a, tr.times[0]); b = Math.max(b, tr.times[tr.times.length - 1]); }
      }
      t0 = Number.isFinite(a) ? a : 0; len = Math.max(1e-3, b - t0);
    }
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 48;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: 0 }));
    label.scale.set(1.15, 0.215, 1); label.position.y = 2.15; label.renderOrder = 5; label.visible = false;
    g.add(label);
    this.group.add(g);
    return { g, model, nodes, mixer, t0, len, team: ti, crank: Math.random() * 6.28, wheel: 0, label, cv, tex, who: '', alpha: 0 };
  }

  _paintLabel(it, o) {
    const who = o.name + '|' + o.country + (o.online ? '|on' : '');
    if (it.who === who) return;
    it.who = who;
    const c = it.cv.getContext('2d');
    c.clearRect(0, 0, 256, 48);
    c.font = '600 21px system-ui, sans-serif';
    // los ciclistas online (personas de verdad) llevan un punto verde delante de la bandera
    const dot = o.online ? 16 : 0, max = 190 - dot;
    const tw = Math.min(max, c.measureText(o.name).width), w = tw + 30 + 26 + dot, x0 = (256 - w) / 2;
    c.fillStyle = 'rgba(18,22,26,.55)';
    c.beginPath(); c.roundRect(x0, 8, w, 32, 16); c.fill();
    if (dot) { c.fillStyle = '#7ddc6a'; c.beginPath(); c.arc(x0 + 15, 24, 5, 0, 6.3); c.fill(); }
    if (o.country) drawFlag(c, o.country, x0 + 11 + dot, 16, 24, 16);
    c.fillStyle = 'rgba(255,255,255,.95)';
    c.fillText(o.name, x0 + (o.country ? 43 : 14) + dot, 31, max);
    it.tex.needsUpdate = true;
  }

  _release(key) {
    const it = this.inst.get(key);
    if (!it) return;
    it.g.visible = false; it.label.visible = false; it.alpha = 0;
    this.free[it.team].push(it);
    this.inst.delete(key);
  }

  // Posición en el mundo a la distancia d (m) de la ruta, desplazada lat metros a la derecha
  _place(d, lat) {
    const s = this.s, r = s.route, n = r.n;
    const pt = (fi) => { const a = Math.max(0, Math.min(n - 1.001, fi)), i = Math.floor(a), t = a - i, [ox, oz] = s._snap(a);
      return [s.rx[i] + (s.rx[i + 1] - s.rx[i]) * t + ox, s.rz[i] + (s.rz[i + 1] - s.rz[i]) * t + oz]; };
    const fi = Math.max(0, Math.min(r.total, d)) / r.step;
    const a = pt(fi), b = fi + 0.6 < n - 1 ? pt(fi + 0.6) : pt(fi - 0.6);
    let dx = b[0] - a[0], dz = b[1] - a[1];
    if (fi + 0.6 >= n - 1) { dx = -dx; dz = -dz; }
    const h = Math.atan2(dx, -dz);
    let x = a[0], z = a[1];
    if (d < 0) { x -= Math.sin(h) * -d; z += Math.cos(h) * -d; } // detrás de la línea de salida
    x += Math.cos(h) * lat; z += Math.sin(h) * lat;
    const y = s._riderY(fi);
    const gi = Math.min(n - 1, Math.round(fi));
    return { x, y, z, h, grade: r.grade[gi] || 0 };
  }

  update(list, userD, dt) {
    const s = this.s;
    if (this.dead || !s.route || !s.rx) return;
    const want = list.filter((o) => o.mate || (Math.abs(o.d - userD) < this.range && !(o.fin && userD < s.route.total - 400)))
      .sort((a, b) => (b.mate ? 1 : 0) - (a.mate ? 1 : 0) || Math.abs(a.d - userD) - Math.abs(b.d - userD))
      .slice(0, this.cap);
    const keep = new Set(want.map((o) => o.key));
    for (const key of [...this.inst.keys()]) if (!keep.has(key)) this._release(key);
    const k = (tau) => 1 - Math.exp(-Math.max(dt, 1 / 120) / tau);
    // carteles: aparecen de 45 a 25 m por delante y se apagan al pasarlos (de 6 m delante a 2 m detrás); solo los tres más visibles
    const lab = new Map();
    want.filter((o) => !o.mate).map((o) => {
      const rel = o.d - userD;
      const a = rel > 25 ? (45 - rel) / 20 : rel < 6 ? (rel + 2) / 8 : 1;
      return [o.key, Math.max(0, Math.min(1, a)), Math.abs(rel)];
    }).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1] || a[2] - b[2]).slice(0, 3).forEach(([key, a]) => lab.set(key, a));
    for (const o of want) {
      let it = this.inst.get(o.key);
      if (!it) {
        it = this._make(o.team);
        if (!it) continue;
        it.y = it.h = null;
        this.inst.set(o.key, it);
      }
      const p = this._place(o.d, o.lat);
      if (it.h == null || Math.abs(p.y - it.y) > 3) { it.h = p.h; it.y = p.y; }
      it.h += wrap(p.h - it.h) * k(0.25);
      it.y += (p.y - it.y) * k(p.y > it.y ? 0.03 : 0.12);
      const g = it.g;
      g.visible = true;
      g.position.set(p.x, it.y + 0.02, p.z);
      g.rotation.set(-Math.atan(p.grade / 100), Math.PI - it.h, 0, 'YXZ');
      // ruedas y pedaleo
      const wr = this.p?.wheelR || 0.34;
      it.wheel = (it.wheel + ((o.v || 0) / wr) * dt) % (2 * Math.PI);
      for (const w of ['wheel_rear', 'wheel_front']) { const nd = it.nodes[w]; if (nd) nd.rotation.x = it.wheel; }
      it.crank = coastCrank(it.crank, (o.v || 0) > 0.5 ? o.cad : 0, dt);
      if (it.mixer) {
        const f = ((it.crank % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (2 * Math.PI);
        it.mixer.setTime(it.t0 + f * it.len * 0.9999);
      }
      const aim = (lab.get(o.key) || 0) * 0.85;
      it.alpha += (aim - it.alpha) * k(0.35);
      it.label.visible = it.alpha > 0.02;
      if (it.label.visible) { this._paintLabel(it, o); it.label.material.opacity = it.alpha; }
    }
  }

  dispose() {
    this.dead = true;
    this.s.scene.remove(this.group);
    for (const it of [...this.inst.values(), ...this.free.flat()]) { it.tex.dispose(); it.label.material.dispose(); }
    this.inst.clear();
    this.shadowGeo.dispose(); this.shadowMat.dispose();
  }
}

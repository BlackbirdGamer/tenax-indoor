// Modo online por ruta. Quien lo activa y sale a pedalear entra en la «sala» de esa ruta (la sala es la propia ruta:
// no hay servidores que crear ni que buscar) y ve a los demás que están en ella en ese momento, con su nombre, su
// bandera y su equipación. Va por el puente de TENAX (el mismo de TENAX Live). Desactivado por defecto.
//
// Qué se manda: apodo, país, sexo del muñeco, peso (para los W/kg), la equipación y, cada 2 s, por qué metro de la
// ruta vas, velocidad, vatios y cadencia. Nunca el trazado: de una ruta tuya solo sale un código que no se puede
// deshacer (la ven quienes tienen ese mismo track), ni su nombre.
//
// Movimiento: los datos llegan cada 2 s y a veces a trompicones. Cada ciclista se mueve solo con su última
// velocidad y la diferencia con lo que dice el puente se corrige poco a poco, sin saltos ni marcha atrás.
import { liveIdentity } from './live.js?v=218';
import { ITEM, ITEMS } from './shop-data.js?v=218';
import { country3, gridSlot } from './compe.js?v=218';

const CFG_KEY = 'rodillo3d.online', KEYS_KEY = 'rodillo3d.onlineKeys', MEETS_KEY = 'rodillo3d.onlineMeets';
const SEND_MS = 2000, SEND_PAUSED_MS = 5000;
const FL_PAUSE = 1, FL_UNVER = 2, FL_FIN = 4, FL_SIM = 8;
const RETRY = [1, 2, 4, 8, 15, 30];

export function loadOnline() {
  try { return { on: false, name: '', ...JSON.parse(localStorage.getItem(CFG_KEY) || '{}') }; } catch { return { on: false, name: '' }; }
}
export function saveOnline(c) { try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch { /* sin sitio */ } }

// ---------- La sala de cada ruta ----------
function fnv(str, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h;
}
const hashKey = (s) => (fnv(s, 2166136261).toString(36).padStart(7, '0') + fnv(s, 3339675911).toString(36).padStart(7, '0')).slice(0, 12);
// Rutas de la app, de fuera de la Tierra y del mundo (OpenStreetMap): la sala sale de su nombre fijo
export const fixedRoom = (id) => hashKey('tenax:' + id);
// Un track propio: la sala sale del recorrido (16 puntos repartidos, a unos 100 m, y los km). El mismo GPX da la misma sala.
export function traceRoom(route) {
  const parts = [Math.round(route.total / 100)];
  for (let k = 0; k <= 16; k++) {
    const i = Math.min(route.n - 1, Math.round((k / 16) * (route.n - 1)));
    parts.push(route.lat[i].toFixed(3), route.lon[i].toFixed(3));
  }
  return hashKey('trk:' + parts.join(','));
}
// Sala de la ruta elegida. key: la de la tarjeta ('s0', 'pmars1', 'w123', 'mabc'); file: el archivo si es de la app
export function roomOf(route, key, file) {
  if (!route) return null;
  if (key?.[0] === 's' && file) return { room: fixedRoom('s:' + file.replace(/^.*\//, '')), src: 'app' };
  if (key?.[0] === 'p') return { room: fixedRoom('p:' + key.slice(1)), src: 'app' };
  const wid = key?.[0] === 'w' ? key.slice(1) : route.wid;
  if (wid && /^\d{1,15}$/.test(String(wid))) return { room: fixedRoom('w:' + wid), src: 'w' + wid };
  return { room: traceRoom(route), src: '' };
}
// Para poner «N online» en «Mis rutas» sin abrir cada track: se recuerda la sala de las que ya se han abierto
export function rememberRoom(cardKey, room) {
  if (!cardKey || cardKey[0] !== 'm') return;
  try {
    const m = JSON.parse(localStorage.getItem(KEYS_KEY) || '{}');
    if (m[cardKey] === room) return;
    m[cardKey] = room;
    const ks = Object.keys(m);
    for (const k of ks.slice(0, Math.max(0, ks.length - 300))) delete m[k];
    localStorage.setItem(KEYS_KEY, JSON.stringify(m));
  } catch { /* sin sitio */ }
}
export function knownRooms() { try { return JSON.parse(localStorage.getItem(KEYS_KEY) || '{}'); } catch { return {}; } }

// ---------- Lista de quién hay online y salidas en grupo ----------
export class OnlineLobby {
  constructor(bridge) { this.bridge = bridge; this.data = { rooms: [], meets: [], total: 0 }; this.offset = 0; this.at = 0; this.error = null; this.busy = null; this.over = new Map(); }
  get now() { return Date.now() + this.offset; } // hora del puente (los relojes de cada aparato no van iguales)
  count(room) { return this.data.rooms.find((r) => r.key === room)?.n || 0; }
  async refresh(force) {
    if (!this.bridge.configured) return this.data;
    if (!force && Date.now() - this.at < 9000) return this.data;
    if (this.busy) return this.busy;
    this.busy = (async () => {
      try {
        const t0 = Date.now();
        const j = await this.bridge.call('/online/rooms');
        if (Array.isArray(j.rooms)) { this.data = { rooms: j.rooms, meets: Array.isArray(j.meets) ? j.meets : [], total: j.total || 0 }; this.error = null; this._overlay(); }
        if (j.now) this.offset = j.now - (t0 + Date.now()) / 2;
        this.at = Date.now();
      } catch (e) { this.error = e.message || String(e); }
      this.busy = null;
      return this.data;
    })();
    return this.busy;
  }
  // El puente responde la lista de memoria durante 15 s: lo que este aparato acaba de crear, cambiar o borrar se
  // mantiene encima de esa lista 25 s, para que se vea al momento y no «desaparezca» con una respuesta antigua.
  _touch(meet, gone) { this.over.set(meet.id, { meet, gone: !!gone, until: Date.now() + 25000 }); this._overlay(); }
  _overlay() {
    for (const [id, o] of this.over) {
      if (Date.now() > o.until) { this.over.delete(id); continue; }
      const rest = this.data.meets.filter((m) => m.id !== id);
      this.data.meets = o.gone ? rest : [...rest, o.meet].sort((a, b) => a.at - b.at);
    }
  }
  joined() { try { return JSON.parse(localStorage.getItem(MEETS_KEY) || '{}'); } catch { return {}; } }
  _mark(id, v) { const m = this.joined(); if (v) m[id] = v; else delete m[id]; for (const k of Object.keys(m)) if (m[k].at < Date.now() - 3 * 3600e3) delete m[k]; localStorage.setItem(MEETS_KEY, JSON.stringify(m)); }
  async _post(path, body) {
    const me = liveIdentity();
    const j = await this.bridge.call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: me.id, key: me.key, ...body }) });
    this.at = 0;
    return j;
  }
  async createMeet({ room, src, name, total, at, by }) {
    const j = await this._post('/online/meet', { room, src, name, total, at, by });
    this._mark(j.meet.id, { at: j.meet.at, own: true });
    this._touch(j.meet);
    return j.meet;
  }
  async joinMeet(meet, leave) { const j = await this._post('/online/meet/join', { meet: meet.id, leave: !!leave }); this._mark(meet.id, leave ? null : { at: meet.at, own: this.joined()[meet.id]?.own }); this._touch(j.meet); return j.meet; }
  async deleteMeet(meet) { await this._post('/online/meet/del', { meet: meet.id }); this._mark(meet.id, null); this._touch(meet, true); }
}

// Equipación de otro ciclista: solo piezas que existen en la tienda y en su hueco; lo que falte, lo de serie.
// Las bicis de contrarreloj se cambian por la de carretera de serie (esa postura es solo del propio usuario).
export function safeKit(kit) {
  const out = {};
  for (const it of ITEMS) if (it.price === 0 && !out[it.slot]) out[it.slot] = it.id;
  for (const [slot, id] of Object.entries(kit || {})) {
    const it = ITEM[id];
    if (it && it.slot === slot && !it.colors?.tt) out[slot] = id;
  }
  return out;
}

// ---------- La salida online ----------
export class OnlineSession {
  // me: { name, cc, kg, sex, kit }; where: { room, src, name, total }; addTeam(kit, sex) → nº de equipo en el pelotón 3D (o -1)
  constructor(bridge, me, where, { addTeam, startAt = 0, meet = null, offset = 0 } = {}) {
    this.bridge = bridge; this.me = me; this.where = where; this.addTeam = addTeam || (() => -1);
    this.startAt = startAt; this.meet = meet; this.offset = offset;
    this.peers = new Map();   // sid → ciclista
    this.status = 'off';      // off · connecting · on · retry · full · replaced
    this.onstatus = () => {};
    this.met = new Set();     // con quién se ha rodado (para el resumen)
    this.uv = 0; this.ws = null; this.sid = null; this.sh = null; this.tries = 0; this.timer = null;
    this.lastSend = 0; this.last = null; this.lastTick = 0; this.alive = false;
    this.teamOf = new Map();
  }
  get now() { return Date.now() + this.offset; }
  get count() { let n = 0; for (const p of this.peers.values()) if (p.seen) n++; return n; }
  // Segundos que faltan para la salida en grupo (0 si no hay o ya ha salido)
  holdLeft() { return this.startAt ? Math.max(0, (this.startAt - this.now) / 1000) : 0; }

  start() {
    if (!this.bridge.configured) { this._set('off'); return false; }
    this.alive = true; this.tries = 0;
    this._open();
    // Con la pestaña en segundo plano la app no dibuja y no manda datos: este reloj mantiene la presencia (en pausa)
    this.beat = setInterval(() => { if (this.alive && this.last && performance.now() - this.lastTick > 4000) this._send({ ...this.last, v: 0, p: 0, cad: 0, pause: true }, performance.now(), true); }, 5000);
    return true;
  }
  stop() {
    this.alive = false;
    clearInterval(this.beat); clearTimeout(this.timer);
    try { this.ws?.close(1000, 'Fin'); } catch { /* ya cerrado */ }
    this.ws = null; this.peers.clear(); this._set('off');
  }
  _set(s) { if (this.status !== s) { this.status = s; try { this.onstatus(s); } catch { /* interfaz */ } } }
  _open() {
    if (!this.alive) return;
    const me = liveIdentity();
    this._set(this.tries ? 'retry' : 'connecting');
    let ws;
    try { ws = new WebSocket(this.bridge.base.replace(/^http/, 'ws') + `/online/ws?id=${me.id}&key=${me.key}`); } catch { return this._again(); }
    this.ws = ws;
    let opened = false;
    ws.onopen = () => {
      opened = true;
      ws.send(JSON.stringify({ t: 'join', room: this.where.room, sh: this.sh ?? undefined, name: this.me.name, cc: this.me.cc, kg: this.me.kg, sex: this.me.sex, kit: this.me.kit,
        route: { name: this.where.name, src: this.where.src, total: Math.round(this.where.total) } }));
    };
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } try { this._msg(m); } catch (err) { console.warn('Online', err); } };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (!this.alive) return;
      if (e.code === 4000) { this.alive = false; this.peers.clear(); return this._set('replaced'); } // abierto en otra pestaña o aparato
      if (!opened && this.tries >= 2 && this.status !== 'on') this._set('full');
      this._again();
    };
    ws.onerror = () => { /* llega también onclose */ };
  }
  _again() {
    if (!this.alive) return;
    const s = RETRY[Math.min(RETRY.length - 1, this.tries++)];
    if (this.status !== 'full') this._set('retry');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this._open(), s * 1000 * (0.8 + Math.random() * 0.4));
  }
  _peer(m, old) {
    const k = this.where.total && m.tot && Math.abs(m.tot - this.where.total) > this.where.total * 0.003 ? this.where.total / m.tot : 1;
    const name = String(m.name || 'Ciclista').slice(0, 24), cc = /^[A-Z]{2}$/.test(m.cc || '') ? m.cc : '';
    const kit = safeKit(m.kit), sex = m.sex === 'mujer' ? 'mujer' : 'hombre';
    // Equipos del pelotón 3D: uno por equipación distinta (hasta el tope que admita el aparato; después se comparten)
    const sig = sex + JSON.stringify(kit);
    let team = this.teamOf.get(sig);
    if (team == null) { team = this.addTeam(kit, sex, this.teamOf.size); this.teamOf.set(sig, team); }
    const h = fnv(m.sid, 2166136261);
    return { d: 0, v: 0, p: 0, cad: 0, fl: 0, err: 0, seen: 0, ...(old || {}), sid: m.sid, name, cc, kg: +m.kg || 75, k, team, uv0: m.uv ? 1 : 0,
      lane: ((h % 1000) / 1000 - 0.5) * 2.6, ph: (h >>> 10) % 628 / 100 };
  }
  _msg(m) {
    if (m.t === 'welcome') {
      this.sid = m.sid; this.sh = m.sh; this.uv = m.uv ? 1 : 0; this.tries = 0;
      if (m.now) this.offset = m.now - Date.now();
      const old = this.peers; this.peers = new Map();
      for (const p of m.peers || []) this.peers.set(p.sid, this._peer(p, old.get(p.sid)));
      this.lastSend = 0;
      this._set('on');
    } else if (m.t === 'peer') this.peers.set(m.sid, this._peer(m, this.peers.get(m.sid)));
    else if (m.t === 'gone') this.peers.delete(m.sid);
    else if (m.t === 'snap') {
      this.uv = m.uv ? 1 : 0;
      const t = performance.now();
      // La lista es la respuesta a nuestro último dato: la mitad de lo que tarda la ida y vuelta es lo que ha tardado en llegar
      if (this.pingAt) { const rtt = t - this.pingAt; this.pingAt = 0; if (rtt > 0 && rtt < 3000) this.down = this.down == null ? rtt / 2 : this.down + (rtt / 2 - this.down) * 0.3; }
      for (const r of m.r || []) {
        const p = this.peers.get(r[0]);
        if (!p) continue;
        const fl = r[5] | 0, age = (Math.max(0, +r[6] || 0) + (this.down || 0)) / 1000;
        // Dónde irá ya: el dato tiene `age` segundos. Solo se adelanta 3,5 s «a ciegas»: si su conexión se ha quedado
        // colgada, se le va frenando (es mejor quedarse corto y luego alcanzar que pasarse y no poder volver atrás).
        const v0 = fl & FL_PAUSE ? 0 : (+r[2] || 0) * p.k;
        // Si entre dos datos suyos iba acelerando o frenando, se cuenta con que sigue haciéndolo un par de segundos
        // (así no se le pinta pasándose de largo cuando frena, ni quedándose cuando arranca).
        const T = t / 1000 - age, dT = T - (p.dataT || 0);
        if (dT > 0.3) { p.a = p.dataT && dT < 5 && !(fl & (FL_PAUSE | FL_FIN)) ? Math.max(-4, Math.min(3, (v0 - p.dataV) / dT)) : 0; p.dataT = T; p.dataV = v0; }
        const ta = Math.min(age, 2.5), a = p.a || 0;
        const v1 = Math.max(0, v0 + a * ta);
        const v = age > 3.5 ? v1 * Math.max(0, 1 - (age - 3.5) / 3) : v1;
        const d = (+r[1] || 0) * p.k + (fl & (FL_PAUSE | FL_FIN) ? 0 : Math.max(0, v0 * Math.min(age, 3.5) + 0.5 * a * ta * ta));
        p.aLeft = Math.max(0, 2.5 - ta);
        if (!p.seen || Math.abs(d - p.d) > 150 || fl & FL_FIN) { p.d = d; p.err = 0; } // primera vez o salto enorme: se coloca
        else p.err = d - p.d;
        p.v = v; p.p = +r[3] || 0; p.cad = +r[4] || 0; p.fl = fl; p.seen = t;
        this.met.add(p.name);
      }
    }
  }
  _send(st, now, force) {
    if (this.ws?.readyState !== 1 || !this.sid) return;
    // Cada 2 s (5 s en pausa). Antes si cambia algo que los demás notarían: parar, reanudar, llegar a meta o un frenazo
    // o acelerón de más de 9 km/h. Nunca más de un dato por segundo (el puente descarta los que llegan más juntos).
    const sent = this.sent || {};
    const changed = !!st.pause !== !!sent.pause || !!st.fin !== !!sent.fin || Math.abs((st.v || 0) - (sent.v || 0)) > 2.5;
    if (!force && now - this.lastSend < (changed ? 1000 : st.pause ? SEND_PAUSED_MS : SEND_MS)) return;
    // Velocidad que se manda: la que de verdad lleva sobre la ruta (metros avanzados entre dos envíos). En un aparato
    // lento la imagen va a trompicones y avanza menos de lo que marca el velocímetro: así los demás no lo adelantan de más.
    let v = st.v || 0;
    const dts = (now - this.lastSend) / 1000, dd = st.d - (sent.d ?? st.d), mean = (v + (sent.v ?? v)) / 2;
    if (!st.pause && this.lastSend && dts > 0.7 && dts < 6 && dd >= 0 && mean > 0.5) { const k = dd / dts / mean; if (k < 0.9) v *= Math.max(0.3, k); }
    this.lastSend = now; this.pingAt = now; this.sent = { pause: st.pause, fin: st.fin, v: st.v || 0, d: st.d };
    this.ws.send(JSON.stringify({ t: 's', c: Math.round(this.now), d: Math.round(st.d * 10) / 10, v: Math.round(v * 100) / 100, p: Math.round(st.p), cad: Math.round(st.cad),
      ...(st.pause ? { pause: 1 } : {}), ...(st.fin ? { fin: 1 } : {}), ...(st.sim ? { sim: 1 } : {}) }));
  }
  // Cada fotograma: st = { d, v, p, cad, pause, fin, sim }; dt en segundos
  tick(st, dt, now = performance.now()) {
    if (this.lastTick) dt = Math.min(1, Math.max(0, (now - this.lastTick) / 1000)); // los demás avanzan con el reloj de verdad, aunque la imagen vaya lenta
    this.last = st; this.lastTick = now;
    this._send(st, now, false);
    const total = this.where.total;
    for (const p of this.peers.values()) {
      if (!p.seen) continue;
      const quiet = (now - p.seen) / 1000;
      if (p.aLeft > 0 && p.a) { const k = Math.min(dt, p.aLeft); p.v = Math.max(0, p.v + p.a * k); p.aLeft -= k; }
      const v = quiet > 6 ? p.v * Math.max(0, 1 - (quiet - 6) / 4) : p.v; // sin noticias: afloja hasta pararse, no sigue «a ciegas»
      // Velocidad a la que se le pinta: la suya más lo que haga falta para recuperar la diferencia en ~2 s, sin marcha
      // atrás (si va adelantado, afloja) y sin acelerones (como mucho 5 m/s más que su velocidad; algo más si se ha quedado muy atrás tras un corte). Cambia poco a poco.
      const want = Math.max(0, Math.min(v + 5 + Math.max(0, p.err - 20) / 3, v + p.err / 2));
      // y con aceleraciones de bici: como mucho +4 m/s² al acelerar y −7 m/s² al frenar
      p.vs = (p.vs || 0) + Math.max(-7 * dt, Math.min(4 * dt, (want - (p.vs || 0)) * (1 - Math.exp(-dt / 0.5))));
      const step = p.vs * dt;
      p.err -= step - v * dt;
      p.d = Math.max(0, Math.min(total, p.d + step));
    }
  }
  flagsOf(p) { return { uv: !!(p.fl & FL_UNVER) || !!p.uv0, sim: !!(p.fl & FL_SIM), pause: !!(p.fl & FL_PAUSE), fin: !!(p.fl & FL_FIN) }; }
  visible(now = performance.now()) { const out = []; for (const p of this.peers.values()) if (p.seen && now - p.seen < 35000) out.push(p); return out; }
  // Para el pelotón 3D. taken: lo que ya hay en la carretera (rivales simulados y grupeta), para no pisarlos
  others(userD, taken = [], wide = 1.3) {
    const out = [];
    for (const p of this.visible()) {
      if (p.team < 0) continue;
      const f = this.flagsOf(p);
      out.push({ key: 'o' + p.sid, team: p.team, name: p.name, country: p.cc, c3: country3(p.cc), d: p.d, lat: p.lane + 0.3 * Math.sin(p.d / 140 + p.ph), v: p.vs || 0,
        cad: (p.vs || 0) > 0.5 ? p.cad : 0, fin: f.fin, online: true });
    }
    // En la salida (esperando la hora o recién arrancados) se colocan en parrilla alrededor de la línea, no unos sobre otros
    // (misma parrilla que los simulados: siempre detrás de la línea, con hueco entre ellos y hacia atrás)
    const first = taken.filter((o) => !o.mate).length; // si hay carrera simulada, se ponen detrás de sus filas
    out.filter((o) => o.d < 60).sort((a, b) => (a.key < b.key ? -1 : 1)).forEach((o, i) => {
      const g = gridSlot(i + first, wide > 1.5), k = 1 - o.d / 60;
      o.lat += (g[1] - o.lat) * k; o.d += g[0] * k;
    });
    const near = out.filter((o) => Math.abs(o.d - userD) < 300).sort((a, b) => a.d - b.d);
    const all = taken.filter((o) => Math.abs(o.d - userD) < 300);
    for (const o of near) {
      for (const q of all) if (Math.abs(o.d - q.d) < 2.2 && Math.abs(o.lat - q.lat) < 0.75) o.lat = Math.max(-2, Math.min(2, q.lat + (o.lat >= q.lat ? 0.8 : -0.8)));
      const rel = o.d - userD;
      if (rel < 7 && rel > -12 && Math.abs(o.lat) < wide) o.lat = Math.sign(o.lat || 1) * (wide + 0.05); // ni encima del usuario ni tapando la cámara
      all.push(o);
    }
    return out;
  }
  // Filas para la tabla «Ciclistas»
  rows(userD, userV) {
    const v = Math.max(2, userV || 5);
    return this.visible().map((p) => { const f = this.flagsOf(p); return { name: p.name, country: p.cc, d: p.d, gap: (p.d - userD) / v, wkg: f.pause ? 0 : p.p / p.kg, online: true, uv: f.uv, sim: f.sim, fin: f.fin }; });
  }
}

// Tabla «Ciclistas» solo con la gente online (sin carrera simulada). Los «sin validar» y «sin rodillo» salen, pero no cuentan para el puesto.
export function onlineBoard(rows, userD, wkg, n, meName, meCountry, meOut) {
  const all = [{ name: meName, country: meCountry, d: userD, me: true, gap: 0, wkg, out: !!meOut }, ...rows.map((r) => ({ ...r, out: r.uv || r.sim }))];
  all.sort((a, b) => (b.d - a.d) || (a.me ? -1 : b.me ? 1 : 0));
  let k = 0;
  for (const r of all) r.place = r.out ? 0 : ++k;
  const pos = all.findIndex((r) => r.me);
  const out = all.slice(Math.max(0, pos - n), pos + n + 1).map((r) => ({ name: r.name, flag: country3(r.country), cc: r.country, me: !!r.me, km: Math.max(0, r.d) / 1000, gap: r.me ? 0 : r.gap, wkg: r.wkg,
    place: r.place || '·', online: !r.me, uv: r.uv, sim: r.sim }));
  const ahead = all.slice(0, pos).reverse().find((r) => !r.out) || null;
  return { rows: out, pos: all[pos].place || k + 1, total: k + (all[pos].out ? 1 : 0), ahead: ahead && { name: ahead.name, gap: ahead.gap, flag: country3(ahead.country) } };
}

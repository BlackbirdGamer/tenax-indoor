// TENAX Live: emite el entrenamiento en directo para que otros lo vean en la web «directo/».
// No se emite vídeo: solo datos ligeros (distancia en la ruta, vatios, pulso, cadencia, velocidad, pendiente)
// una vez por segundo, más la ruta y los colores del maillot al empezar. La web espectadora reconstruye la vista.
// Va por el puente de TENAX (Cloudflare Worker + Durable Object, worker/). Desactivado por defecto: el usuario lo autoriza.
import { ITEM, DEFAULT_COLORS } from './shop-data.js?v=214';

const ID_KEY = 'rodillo3d.live';
const PRIVATE_M = 400; // con «zona privada», los primeros y últimos 400 m no se ven en el mapa

// Identidad del canal de este dispositivo: id público (va en el enlace) y clave privada (solo para emitir)
export function liveIdentity() {
  let v = null;
  try { v = JSON.parse(localStorage.getItem(ID_KEY) || 'null'); } catch { /* nuevo */ }
  if (!v?.id || !v?.key) {
    const rnd = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
    v = { id: rnd(10), key: rnd(24) };
    localStorage.setItem(ID_KEY, JSON.stringify(v));
  }
  return v;
}

// Enlace de la web del directo (misma web que la app, carpeta directo/)
export function liveLink(id) {
  const base = new URL('directo/', location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, ''));
  if (id) base.searchParams.set('c', id);
  return base.href;
}

// Ruta reducida para el espectador: [lat, lon, ele, d] cada ~25 m (máx. ~2.000 puntos, unos 60 KB)
export function routePoints(route, hide) {
  const every = Math.max(25, route.total / 2000);
  const k = Math.max(1, Math.round(every / route.step));
  const pts = [];
  for (let i = 0; i < route.n; i += k) {
    const d = i * route.step;
    if (hide && (d < hide[0] || d > hide[1])) continue;
    pts.push([Math.round(route.lat[i] * 1e5) / 1e5, Math.round(route.lon[i] * 1e5) / 1e5, Math.round(route.ele[i]), Math.round(d)]);
  }
  return pts;
}

export class LiveCast {
  constructor(bridge) {
    this.bridge = bridge;
    this.ws = null; this.on = false; this.hello = null; this.lastSend = 0; this.retry = 0; this.timer = null;
    this.viewers = 0;
    this.onstatus = () => {};
    this.onchat = () => {};  // mensaje del chat del directo ({name, text | st})
    this.oncheer = () => {}; // mensaje rápido de un espectador ({k, name})
  }

  get active() { return this.on; }

  // Empieza a emitir. Rodillo: { name, route, equip, bikeKind, priv }. Exterior: { outdoor: true, name, equip, bikeKind }
  // Exterior en una carrera o evento: además { race: { event, bib, start, track, total, pts } } (ver race.js): el espectador ve el recorrido entero
  start({ name, route, equip, bikeKind, priv, outdoor, race }) {
    this.stop(true);
    if (!this.bridge.configured) { this.onstatus('nobridge'); return false; }
    const kit = this.kitOf(equip, bikeKind);
    const hide = !outdoor && priv && route.total > PRIVATE_M * 3 ? [PRIVATE_M, route.total - PRIVATE_M] : null;
    this.hello = {
      t: 'hello', mode: outdoor ? 'out' : 'in', name: (name || 'Ciclista TENAX').slice(0, 40), start: Date.now(),
      kit,
      route: outdoor ? (race?.pts?.length ? { name: race.track || race.event || 'Recorrido', total: Math.round(race.total), pts: race.pts } : { name: 'Salida en exterior', total: 0, pts: [] })
        : route.world // Marte o la Luna: coordenadas reales del planeta y el planeta en el nombre (el espectador pone su mapa)
          ? { name: `${route.world.name} · ${route.name}`.slice(0, 80), total: Math.round(route.total), pts: routePoints(route, hide).map(([la, lo, e, d]) => [Math.round((la / route.world.k) * 1e5) / 1e5, Math.round((lo / route.world.k) * 1e5) / 1e5, e, d]), hide }
          : { name: route.name, total: Math.round(route.total), pts: routePoints(route, hide), hide },
    };
    if (outdoor && race) this.hello.race = { event: race.event || '', bib: race.bib || '', start: race.start || 0, wpts: race.wpts || [] };
    this.on = true; this.retry = 0;
    this.connect();
    return true;
  }

  // Colores del maillot, culote, casco y bici para que el espectador pinte al ciclista
  kitOf(equip, bikeKind) {
    const col = (slot) => ({ ...DEFAULT_COLORS[slot], ...(ITEM[equip?.[slot]]?.colors || {}) });
    // Para el directo se puede elegir otro maillot (gratis, cualquiera de la app) y la bandera del país
    let st = {}; try { st = JSON.parse(localStorage.getItem('rodillo3d.settings') || '{}'); } catch { /* nada */ }
    const pick = ITEM[st.liveJersey]?.slot === 'maillot' ? { ...DEFAULT_COLORS.maillot, ...(ITEM[st.liveJersey].colors || {}) } : null;
    const mai = pick || col('maillot'), bike = col(bikeKind === 'montana' ? 'bici_montana' : 'bici_carretera');
    const cc = st.liveCountry === '-' ? '' : /^[A-Z]{2}$/.test(st.liveCountry || '') ? st.liveCountry : 'ES';
    return { m: mai.m, s: mai.s, a: mai.a, b: col('culote').b, h: col('casco').shell, bike: bike.frame, cc };
  }

  connect() {
    if (!this.on) return;
    const me = liveIdentity();
    const url = this.bridge.base.replace(/^http/, 'ws') + `/live/ws?role=rider&id=${me.id}&key=${me.key}`;
    let ws;
    try { ws = new WebSocket(url); } catch { this.later(); return; }
    this.ws = ws;
    this.onstatus('connecting');
    ws.onopen = () => { this.retry = 0; ws.send(JSON.stringify(this.hello)); this.onstatus('live'); };
    ws.onmessage = (e) => {
      try { const m = JSON.parse(e.data); if (m.t === 'viewers') { this.viewers = m.n; this.onstatus('live'); } else if (m.t === 'cheer') this.oncheer(m); else if (m.t === 'chat') this.onchat(m); } catch { /* ignorar */ }
    };
    ws.onclose = (e) => { if (this.ws === ws) { this.ws = null; if (e.code === 4000) return; this.onstatus('connecting'); this.later(); } };
    ws.onerror = () => { /* onclose reintenta */ };
  }

  later() {
    if (!this.on) return;
    clearTimeout(this.timer);
    const wait = Math.min(30000, 2000 * 2 ** this.retry++);
    this.timer = setTimeout(() => this.connect(), wait);
  }

  // Estado actual (se llama en cada fotograma; se envía como mucho una vez por segundo)
  tick(st, now = performance.now()) {
    if (!this.on || !this.ws || this.ws.readyState !== 1 || now - this.lastSend < 900) return;
    this.lastSend = now;
    this.ws.send(JSON.stringify({
      t: 's', d: Math.round(st.d * 10) / 10, p: Math.round(st.p || 0), hr: Math.round(st.hr || 0), cad: Math.round(st.cad || 0),
      v: Math.round((st.v || 0) * 100) / 100, g: Math.round((st.g || 0) * 10) / 10, el: Math.round(st.el || 0), pause: !!st.pause, wx: st.wx,
      ...(st.lat != null ? { lat: Math.round(st.lat * 1e6) / 1e6, lon: Math.round(st.lon * 1e6) / 1e6, alt: st.alt == null ? null : Math.round(st.alt), hdg: Math.round(st.hdg || 0) } : {}),
    }));
  }

  stop(quiet) {
    const was = this.on;
    this.on = false;
    clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    if (ws) { try { if (ws.readyState === 1) ws.send('{"t":"bye"}'); ws.close(1000, 'Fin'); } catch { /* ya cerrado */ } }
    this.viewers = 0;
    if (was && !quiet) this.onstatus('off');
  }
}

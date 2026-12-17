// TENAX Indoor · puente de la app con Strava (y, opcional, con tu Garmin personal). Cloudflare Worker, plan gratuito.
// Es UN solo puente para todos los usuarios de TENAX: lo monta el dueño de la app una vez y cada usuario
// solo pulsa «Conectar con Strava» e inicia sesión con su cuenta. Los tokens de cada usuario se quedan en su navegador.
//  - Strava: cambiar el código de acceso por el token necesita el «client secret», que no puede ir en la web.
//  - Garmin (opcional, solo para el dueño): su API personal no deja llamarla desde una web y la clave es privada.
// Secretos del Worker en Cloudflare (nunca en el código ni en GitHub):
//   STRAVA_CLIENT_ID      número de la app TENAX en Strava (strava.com/settings/api)
//   STRAVA_CLIENT_SECRET  secreto de esa app
//   ALLOWED_ORIGIN        https://blackbirdgamer.github.io   (opcional; es el valor por defecto)
//   GARMIN_API_KEY        opcional: tu clave personal de Garmin Connect (solo lee TU cuenta)
//   APP_KEY               opcional: contraseña para usar las rutas de Garmin personal desde tu TENAX
// TENAX Live (directos para espectadores): Durable Object LIVE (clase LiveLobby, ver wrangler.toml). No necesita secretos.
//   Solo viajan datos ligeros (distancia, vatios, pulso, cadencia, velocidad y la ruta), nunca vídeo:
//   la web «directo/» reconstruye la vista con ellos. Todo cabe en el plan gratuito de Cloudflare.

const GARMIN = 'https://personal.connectapi.garmin.com';
const STRAVA = 'https://www.strava.com';
let garminToken = null; // { token, exp } en memoria del Worker (dura 24 h)

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allowed = [env.ALLOWED_ORIGIN || 'https://blackbirdgamer.github.io', 'http://127.0.0.1:8642', 'http://localhost:8642'];
    const cors = {
      'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0],
      'Access-Control-Allow-Headers': 'Content-Type, X-Tenax-Key, X-Strava-Token',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const reply = (body, status = 200, type = 'application/json') =>
      new Response(typeof body === 'string' || body instanceof ArrayBuffer ? body : JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': type } });

    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, '');
    // Las rutas públicas (Strava) solo se atienden desde la propia app; las de Garmin personal, además, con APP_KEY
    if (!allowed.includes(origin)) return reply({ error: 'Origen no permitido' }, 403);
    const owner = !!env.APP_KEY && req.headers.get('X-Tenax-Key') === env.APP_KEY;
    if (path.startsWith('/garmin/') && !owner) return reply({ error: 'Clave de la app incorrecta' }, 401);

    // ---------- TENAX Live: todo pasa por una única «sala» (un Durable Object) ----------
    if (path === '/live/ws') {
      if (!env.LIVE) return reply({ error: 'El directo no está activado en el puente' }, 501);
      if ((req.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') return reply({ error: 'Se espera WebSocket' }, 426);
      return env.LIVE.get(env.LIVE.idFromName('lobby')).fetch(req);
    }

    try {
      if (path === '/ping') return reply({ ok: true, owner, live: !!env.LIVE, garmin: owner && !!env.GARMIN_API_KEY, strava: !!(env.STRAVA_CLIENT_ID && env.STRAVA_CLIENT_SECRET), stravaClientId: env.STRAVA_CLIENT_ID || null });

      // ---------- Garmin (solo lectura) ----------
      if (path.startsWith('/garmin/')) {
        if (!env.GARMIN_API_KEY) return reply({ error: 'Falta GARMIN_API_KEY en el Worker' }, 400);
        const get = async (p, accept = '*/*') => {
          let r = await fetch(GARMIN + p, { headers: { Authorization: 'Bearer ' + (await garminAccess(env)), Accept: accept } });
          if (r.status === 401) { // token caducado antes de tiempo: se pide otro y se repite
            garminToken = null;
            r = await fetch(GARMIN + p, { headers: { Authorization: 'Bearer ' + (await garminAccess(env)), Accept: accept } });
          }
          return r;
        };
        if (path === '/garmin/activities') {
          const q = new URLSearchParams({ start: url.searchParams.get('start') || '0', limit: String(Math.min(100, Number(url.searchParams.get('limit')) || 50)), sortOrder: 'desc', excludeChildren: 'true' });
          if (url.searchParams.get('startDate')) q.set('startDate', url.searchParams.get('startDate'));
          const r = await get('/activitylist-service/activities/search/activities?' + q);
          return reply(r.status === 204 ? '[]' : await r.text(), r.ok ? 200 : r.status);
        }
        const m = path.match(/^\/garmin\/file\/(\d+)$/);
        if (m) {
          const r = await get('/download-service/files/activity/' + m[1], 'application/zip, application/x-zip-compressed, application/octet-stream');
          return reply(await r.arrayBuffer(), r.ok ? 200 : r.status, 'application/zip');
        }
        if (path === '/garmin/daily') {
          const d = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('date') || '') ? url.searchParams.get('date') : new Date().toISOString().slice(0, 10);
          const r = await get('/usersummary-service/usersummary/daily?calendarDate=' + d);
          return reply(r.status === 204 ? '{}' : await r.text(), r.ok ? 200 : r.status);
        }
        if (path === '/garmin/hrzones') {
          const r = await get('/biometric-service/heartRateZones/v2');
          return reply(await r.text(), r.ok ? 200 : r.status);
        }
        return reply({ error: 'Ruta desconocida' }, 404);
      }

      // ---------- Strava ----------
      if (path === '/strava/token' && req.method === 'POST') {
        if (!env.STRAVA_CLIENT_ID || !env.STRAVA_CLIENT_SECRET) return reply({ error: 'Faltan los datos de Strava en el Worker' }, 400);
        const body = await req.json();
        const form = new URLSearchParams({ client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET });
        if (body.code) { form.set('code', body.code); form.set('grant_type', 'authorization_code'); }
        else if (body.refresh_token) { form.set('refresh_token', body.refresh_token); form.set('grant_type', 'refresh_token'); }
        else return reply({ error: 'Falta code o refresh_token' }, 400);
        const r = await fetch(STRAVA + '/oauth/token', { method: 'POST', body: form });
        const j = await r.json();
        // Solo lo necesario: tokens, caducidad y nombre del deportista
        return reply({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at, athlete: j.athlete ? { firstname: j.athlete.firstname } : undefined, error: r.ok ? undefined : (j.message || 'Strava rechazó la conexión') }, r.ok ? 200 : r.status);
      }
      if (path === '/strava/revoke' && req.method === 'POST') { // al desconectar, Strava retira el permiso
        const tok = req.headers.get('X-Strava-Token');
        if (!tok) return reply({ error: 'Falta el token de Strava' }, 401);
        const r = await fetch(STRAVA + '/oauth/deauthorize', { method: 'POST', headers: { Authorization: 'Bearer ' + tok } });
        return reply({ ok: r.ok }, r.ok ? 200 : r.status);
      }
      const s = path.match(/^\/strava\/api\/(uploads(?:\/\d+)?|athlete|athlete\/activities)$/);
      if (s) {
        const tok = req.headers.get('X-Strava-Token');
        if (!tok) return reply({ error: 'Falta el token de Strava' }, 401);
        const r = await fetch(STRAVA + '/api/v3/' + s[1] + url.search, {
          method: req.method,
          headers: { Authorization: 'Bearer ' + tok, ...(req.method === 'POST' ? { 'Content-Type': req.headers.get('Content-Type') } : {}) },
          body: req.method === 'POST' ? await req.arrayBuffer() : undefined,
        });
        return reply(await r.text(), r.status);
      }
      return reply({ error: 'Ruta desconocida' }, 404);
    } catch (e) {
      return reply({ error: String(e.message || e) }, 502);
    }
  },
};

async function garminAccess(env) {
  if (garminToken && garminToken.exp > Date.now() + 3600 * 1000) return garminToken.token;
  const r = await fetch(GARMIN + '/personalapitoken-service/personal-api/personal-api-key/token', {
    method: 'POST',
    headers: { Authorization: 'ApiKey ' + env.GARMIN_API_KEY },
  });
  const text = (await r.text()).trim();
  if (!r.ok) throw new Error('Garmin rechazó la clave (' + r.status + '). ¿Ha caducado?');
  let token = text;
  try { const j = JSON.parse(text); token = j.access_token || j.accessToken || j.token || text; } catch { /* JWT en texto */ }
  token = token.replace(/^"|"$/g, '');
  let exp = Date.now() + 20 * 3600 * 1000;
  try { // el token es un JWT: su caducidad real va dentro
    const p = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (p.exp) exp = p.exp * 1000;
  } catch { /* se queda la estimación */ }
  garminToken = { token, exp };
  return garminToken.token;
}

// ======================= TENAX Live =======================
// Una sola sala para todos: los ciclistas que emiten (role=rider) y los espectadores (role=viewer).
// Usa la API de WebSockets con hibernación: si nadie emite, la sala se duerme y no gasta.
// Mensajes del ciclista:  {t:'hello', mode:'in'|'out', name, kit, route:{name,total,pts:[[lat,lon,ele,d],...]}, start}
//                         {t:'s', d, p, hr, cad, v, g, el, pause}   (cada segundo)   ·   {t:'bye'}
//   En exterior (mode 'out', GPS del móvil) no hay ruta previa: cada 's' trae además lat, lon, alt y hdg
//   (sin lat/lon dentro de la zona privada) y la sala guarda el recorrido para quien entre tarde ({t:'trail', pts}).
// Mensajes al espectador: {t:'list', riders:[...]} (en la portada) · {t:'hello',...} {t:'s',...} {t:'end'} {t:'off'}
// Al ciclista:            {t:'viewers', n}
const MAX_RIDERS = 60, MAX_VIEWERS = 400, MAX_HELLO = 250000;

export class LiveLobby {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.last = new Map();   // id -> último estado (en memoria; si la sala se durmió, se rehace con el siguiente)
    this.listAt = 0;
    this.trail = new Map();  // id -> recorrido en exterior [[lat,lon,alt,d],...]
  }

  async fetch(req) {
    const url = new URL(req.url);
    const role = url.searchParams.get('role');
    const id = (url.searchParams.get('id') || '').slice(0, 40);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    if (role === 'rider') {
      const key = url.searchParams.get('key') || '';
      if (!/^[\w-]{8,40}$/.test(id) || key.length < 16) return new Response('Datos de emisión no válidos', { status: 400 });
      const old = this.ctx.getWebSockets('r:' + id);
      for (const ws of old) {
        if (ws.deserializeAttachment()?.key !== key) return new Response('Ese canal ya está emitiendo', { status: 409 });
        try { ws.close(4000, 'Sustituido por una conexión nueva'); } catch { /* ya cerrado */ }
      }
      if (!old.length && this.ctx.getWebSockets('rider').length >= MAX_RIDERS) return new Response('Hay demasiados directos ahora mismo', { status: 503 });
      this.ctx.acceptWebSocket(server, ['rider', 'r:' + id]);
      server.serializeAttachment({ role: 'rider', id, key, hello: false });
    } else {
      if (this.ctx.getWebSockets('viewer').length >= MAX_VIEWERS) return new Response('Demasiados espectadores', { status: 503 });
      const watch = /^[\w-]{8,40}$/.test(id) ? id : null;
      this.ctx.acceptWebSocket(server, ['viewer', watch ? 'w:' + id : 'lobby']);
      server.serializeAttachment({ role: 'viewer', watch });
      if (watch) {
        const info = this.online(watch) ? await this.ctx.storage.get('h:' + watch) : null;
        if (info) {
          this.send(server, { t: 'hello', id: watch, ...info });
          if (this.last.has(watch)) this.send(server, { t: 's', id: watch, ...this.last.get(watch) });
          if (this.trail.get(watch)?.length) this.send(server, { t: 'trail', id: watch, pts: this.trail.get(watch) });
        } else this.send(server, { t: 'off', id: watch });
        this.tellViewers(watch);
      } else this.send(server, await this.list());
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  online(id) { return this.ctx.getWebSockets('r:' + id).some((ws) => ws.deserializeAttachment()?.hello); }
  send(ws, msg) { try { ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); } catch { /* cerrado */ } }
  broadcast(tag, msg) { const s = JSON.stringify(msg); for (const ws of this.ctx.getWebSockets(tag)) this.send(ws, s); }

  async list() {
    const riders = [];
    for (const ws of this.ctx.getWebSockets('rider')) {
      const a = ws.deserializeAttachment();
      if (!a?.hello) continue;
      const l = this.last.get(a.id) || {};
      riders.push({ id: a.id, mode: a.mode || 'in', name: a.name, route: a.routeName, total: a.total, color: a.color, start: a.start, d: l.d || 0, el: l.el || 0, p: l.p || 0, pause: !!l.pause, viewers: this.ctx.getWebSockets('w:' + a.id).length });
    }
    riders.sort((x, y) => x.start - y.start);
    return { t: 'list', riders };
  }
  async pushList(force) {
    const now = Date.now();
    if (!force && now - this.listAt < 5000) return;
    this.listAt = now;
    if (this.ctx.getWebSockets('lobby').length) this.broadcast('lobby', await this.list());
  }
  tellViewers(id) {
    const n = this.ctx.getWebSockets('w:' + id).length;
    for (const ws of this.ctx.getWebSockets('r:' + id)) this.send(ws, { t: 'viewers', n });
  }

  async webSocketMessage(ws, raw) {
    const a = ws.deserializeAttachment();
    if (a?.role !== 'rider' || typeof raw !== 'string' || raw.length > MAX_HELLO) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 's') {
      if (!a.hello) return;
      const st = { d: +m.d || 0, p: +m.p || 0, hr: +m.hr || 0, cad: +m.cad || 0, v: +m.v || 0, g: +m.g || 0, el: +m.el || 0, pause: !!m.pause, wx: typeof m.wx === 'string' ? m.wx.slice(0, 40) : undefined };
      if (a.mode === 'out') {
        const lat = +m.lat, lon = +m.lon;
        if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon)) {
          Object.assign(st, { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6, alt: m.alt == null || !Number.isFinite(+m.alt) ? null : Math.round(+m.alt), hdg: Math.round(+m.hdg || 0) });
          const tr = this.trail.get(a.id), lp = tr?.[tr.length - 1];
          if (tr && (!lp || st.d - lp[3] >= 15)) { tr.push([st.lat, st.lon, st.alt, Math.round(st.d)]); if (tr.length > 8000) tr.splice(0, tr.length - 8000); }
        } else st.hid = true; // zona privada: sin posición
      }
      this.last.set(a.id, st);
      this.broadcast('w:' + a.id, { t: 's', id: a.id, ...st });
      await this.pushList(false);
    } else if (m.t === 'hello') {
      const r = m.route || {};
      const pts = Array.isArray(r.pts) ? r.pts.slice(0, 4000).map((q) => (Array.isArray(q) ? q.slice(0, 4).map((x) => Math.round(+x * 1e5) / 1e5) : [0, 0, 0, 0])) : [];
      const info = {
        mode: m.mode === 'out' ? 'out' : 'in',
        name: String(m.name || 'Ciclista').slice(0, 40),
        kit: m.kit && typeof m.kit === 'object' && JSON.stringify(m.kit).length < 3000 ? m.kit : null,
        route: { name: String(r.name || 'Ruta').slice(0, 80), total: +r.total || 0, pts, hide: Array.isArray(r.hide) ? r.hide.slice(0, 2).map(Number) : null },
        start: +m.start || Date.now(),
      };
      await this.ctx.storage.put('h:' + a.id, info);
      // Salida nueva: recorrido vacío. Si es la misma salida que vuelve tras un corte de cobertura, se conserva.
      if (this.trail.get(a.id)?.start !== info.start) { const tr = []; tr.start = info.start; this.trail.set(a.id, tr); }
      ws.serializeAttachment({ ...a, hello: true, mode: info.mode, name: info.name, routeName: info.route.name, total: info.route.total, color: String(m.kit?.m || '').slice(0, 9), start: info.start });
      if (info.mode !== 'out') this.last.delete(a.id);
      this.broadcast('w:' + a.id, { t: 'hello', id: a.id, ...info });
      if (this.trail.get(a.id)?.length) this.broadcast('w:' + a.id, { t: 'trail', id: a.id, pts: this.trail.get(a.id) });
      this.tellViewers(a.id);
      await this.pushList(true);
    } else if (m.t === 'bye') {
      ws.serializeAttachment({ ...a, hello: false });
      this.trail.delete(a.id);
      await this.gone(a.id);
    }
  }

  async gone(id) {
    if (this.online(id)) return;
    this.last.delete(id);
    await this.ctx.storage.delete('h:' + id);
    this.broadcast('w:' + id, { t: 'end', id });
    await this.pushList(true);
  }

  async webSocketClose(ws) {
    const a = ws.deserializeAttachment();
    try { ws.close(1000, 'Fin'); } catch { /* ya cerrado */ }
    if (a?.role === 'rider') await this.gone(a.id);
    else if (a?.watch) this.tellViewers(a.watch);
  }
  async webSocketError(ws) { await this.webSocketClose(ws); }
}

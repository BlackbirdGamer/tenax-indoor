// TENAX Indoor · puente con Garmin Connect y Strava (Cloudflare Worker, plan gratuito).
// Sirve para dos cosas que un navegador no puede hacer solo:
//  - Garmin: su API personal no deja llamarla desde una web (CORS) y la clave no debe estar en la página.
//  - Strava: el cambio del código de acceso por el token necesita el «client secret», que no puede ir en la web.
// Las claves se guardan como «secrets» del Worker en Cloudflare, nunca en el código ni en GitHub:
//   GARMIN_API_KEY        clave personal de Garmin Connect (connect.garmin.com › Ajustes › Personal API Token)
//   STRAVA_CLIENT_ID      número de tu app de Strava (strava.com/settings/api)
//   STRAVA_CLIENT_SECRET  secreto de tu app de Strava
//   APP_KEY               una contraseña que inventas tú; la pones también en TENAX › Configuración
//   ALLOWED_ORIGIN        https://blackbirdgamer.github.io   (opcional; es el valor por defecto)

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

    if (!env.APP_KEY || req.headers.get('X-Tenax-Key') !== env.APP_KEY) return reply({ error: 'Clave de la app incorrecta' }, 401);
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, '');

    try {
      if (path === '/ping') return reply({ ok: true, garmin: !!env.GARMIN_API_KEY, strava: !!(env.STRAVA_CLIENT_ID && env.STRAVA_CLIENT_SECRET), stravaClientId: env.STRAVA_CLIENT_ID || null });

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

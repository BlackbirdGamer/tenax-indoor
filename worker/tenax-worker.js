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

    try {
      if (path === '/ping') return reply({ ok: true, owner, garmin: owner && !!env.GARMIN_API_KEY, strava: !!(env.STRAVA_CLIENT_ID && env.STRAVA_CLIENT_SECRET), stravaClientId: env.STRAVA_CLIENT_ID || null });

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

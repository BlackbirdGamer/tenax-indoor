// Conexión con Strava (y Garmin personal, opcional) a través del puente de TENAX (Cloudflare Worker, carpeta worker/).
// El usuario no configura nada: pulsa «Conectar con Strava» e inicia sesión. Sus tokens se guardan solo en este navegador.
// El secreto de la app de Strava vive en el Worker. «Puente propio» (avanzado) permite usar otro Worker y tu clave de Garmin.

// Dirección del puente oficial de TENAX (no es secreta). Vacía hasta que esté montado.
export const TENAX_BRIDGE = 'https://tenax.tenaxweb.workers.dev';

const STRAVA_KEY = 'rodillo3d.strava';

export class Bridge {
  constructor(settings) { this.settings = settings; }
  get base() { return (this.settings.workerUrl || TENAX_BRIDGE || '').trim().replace(/\/+$/, ''); }
  get configured() { return !!this.base; }
  get owner() { return !!(this.settings.workerKey || '').trim(); }

  async call(path, { method = 'GET', body, headers = {}, raw = false } = {}) {
    if (!this.configured) throw new Error('La conexión con Strava aún no está disponible');
    const key = (this.settings.workerKey || '').trim();
    const r = await fetch(this.base + path, { method, body, headers: { ...(key ? { 'X-Tenax-Key': key } : {}), ...headers } });
    if (raw) { if (!r.ok) throw new Error(await errorText(r)); return r; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || j.message || 'Error ' + r.status);
    return j;
  }

  ping() { return this.call('/ping'); }

  // ---------- Garmin ----------
  // Salidas en bici de Garmin que no estén ya en el historial (las más recientes primero)
  async garminRides({ known, max = 300, onPage } = {}) {
    const out = [];
    for (let start = 0; start < 2000 && out.length < max; start += 100) {
      const page = await this.call(`/garmin/activities?start=${start}&limit=100`);
      if (!Array.isArray(page) || !page.length) break;
      for (const a of page) {
        const type = a.activityType?.typeKey || '';
        if (!/cycling|biking|bmx|gravel|mountain|e_bike|velo/i.test(type)) continue;
        const t = Date.parse(String(a.startTimeGMT || '').replace(' ', 'T') + 'Z');
        if (known?.has(Math.round(t / 120000))) continue;
        out.push({ id: a.activityId, name: a.activityName, t, km: (a.distance || 0) / 1000 });
      }
      onPage?.(start + page.length);
      if (page.length < 100) break;
    }
    return out.slice(0, max);
  }

  async garminFile(id) {
    const r = await this.call('/garmin/file/' + id, { raw: true });
    return new File([await r.blob()], `garmin-${id}.zip`, { type: 'application/zip' });
  }

  async garminHrMax() {
    const z = await this.call('/garmin/hrzones');
    const arr = Array.isArray(z) ? z : [z];
    const pick = arr.find((x) => /cycl/i.test(x?.sport || '')) || arr.find((x) => x?.sport === 'DEFAULT') || arr[0];
    return pick?.maxHeartRateUsed || null;
  }

  // La API personal no da la serie de VO2 máx; se toma de la actividad más reciente que lo traiga (mejor si es en bici)
  async garminVo2() {
    const list = await this.call('/garmin/activities?start=0&limit=50');
    if (!Array.isArray(list)) return null;
    const bike = list.find((a) => a.vO2MaxValue && /cycl|bik/i.test(a.activityType?.typeKey || ''));
    const any = bike || list.find((a) => a.vO2MaxValue);
    return any ? { value: Math.round(any.vO2MaxValue * 10) / 10, cycling: !!bike } : null;
  }

  // FC en reposo: la más baja de los últimos 7 días del resumen diario de Garmin
  async garminRestHr() {
    const vals = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10);
      try { const j = await this.call('/garmin/daily?date=' + d); if (j?.restingHeartRate) vals.push(j.restingHeartRate); } catch { /* día sin datos */ }
    }
    return vals.length ? Math.min(...vals) : null;
  }

  // ---------- Strava ----------
  get strava() { try { return JSON.parse(localStorage.getItem(STRAVA_KEY) || 'null'); } catch { return null; } }
  set strava(v) { if (v) localStorage.setItem(STRAVA_KEY, JSON.stringify(v)); else localStorage.removeItem(STRAVA_KEY); }

  stravaAuthorize(clientId) {
    const redirect = location.origin + location.pathname;
    const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'code', approval_prompt: 'auto', scope: 'read,profile:read_all,activity:read_all,activity:write', state: 'tenax-strava' });
    location.href = 'https://www.strava.com/oauth/authorize?' + q;
  }

  // Vuelta de Strava con ?code=…; devuelve true si se ha conectado
  async stravaCallback() {
    const p = new URLSearchParams(location.search);
    if (p.get('state') !== 'tenax-strava') return null;
    history.replaceState(null, '', location.pathname);
    if (p.get('error')) throw new Error('Has cancelado la conexión con Strava');
    if (!/activity:write/.test(p.get('scope') || '')) throw new Error('Hay que marcar el permiso de subir actividades');
    const j = await this.call('/strava/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: p.get('code') }) });
    this.strava = { access: j.access_token, refresh: j.refresh_token, exp: j.expires_at, name: j.athlete?.firstname || '' };
    return true;
  }

  // Desconectar: Strava retira el permiso y se borran los tokens de este dispositivo
  async stravaDisconnect() {
    try { const tok = await this.stravaAccess(); await this.call('/strava/revoke', { method: 'POST', headers: { 'X-Strava-Token': tok } }); } catch (e) { console.warn(e); }
    this.strava = null;
  }

  async stravaAccess() {
    const s = this.strava;
    if (!s) throw new Error('Strava no está conectado');
    if (s.exp * 1000 > Date.now() + 120000) return s.access;
    const j = await this.call('/strava/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh }) });
    this.strava = { ...s, access: j.access_token, refresh: j.refresh_token || s.refresh, exp: j.expires_at };
    return j.access_token;
  }

  // Salidas en bici de Strava de los últimos «days» días que no estén ya en el historial.
  // Para las que tienen potenciómetro trae también la potencia y el pulso segundo a segundo (streams),
  // como mucho «maxStreams» por vez y con pausas: Strava deja unas 100 lecturas cada 15 minutos para toda la app.
  async stravaRides({ days = 90, known, onStatus, maxStreams = 60 } = {}) {
    const tok = await this.stravaAccess();
    const H = { headers: { 'X-Strava-Token': tok } };
    const after = Math.floor((Date.now() - days * 864e5) / 1000);
    const list = [];
    for (let page = 1; page <= 10; page++) {
      onStatus?.('Buscando tus salidas en Strava…');
      const acts = await this.call(`/strava/api/athlete/activities?after=${after}&per_page=100&page=${page}`, H);
      if (!Array.isArray(acts) || !acts.length) break;
      list.push(...acts);
      if (acts.length < 100) break;
    }
    const rides = list
      .filter((a) => /Ride$/.test(a.sport_type || a.type || '') && !/^E/.test(a.sport_type || ''))
      .map((a) => ({ ...a, date: Date.parse(a.start_date) }))
      .filter((a) => !known?.has(Math.round(a.date / 120000)))
      .sort((a, b) => b.date - a.date);
    const out = [];
    let streams = 0, pending = 0;
    for (const a of rides) {
      const r = {
        id: a.id, name: a.name, date: a.date, km: (a.distance || 0) / 1000, time: a.moving_time || a.elapsed_time || 0,
        ascent: a.total_elevation_gain || 0, hrAvg: a.average_heartrate || 0, hrMax: a.max_heartrate || 0,
        indoor: !!a.trainer || /Virtual/.test(a.sport_type || ''), power: !!a.device_watts,
      };
      if (r.power && r.time >= 300) {
        if (streams >= maxStreams) { pending++; continue; } // se quedan para la próxima vez
        onStatus?.(`Leyendo la potencia de tus salidas (${streams + 1} de ${Math.min(maxStreams, rides.filter((x) => x.device_watts).length)})…`);
        try {
          r.streams = await this.call(`/strava/api/activities/${a.id}/streams?keys=time,watts,heartrate&key_by_type=true`, H);
          streams++;
        } catch (e) {
          if (/rate|429|limit/i.test(e.message)) { pending += 1; break; } // Strava pide esperar: se sigue otro día
          console.warn('Strava streams', a.id, e);
        }
        await new Promise((res) => setTimeout(res, 600));
      }
      out.push(r);
    }
    return { rides: out, pending, total: rides.length };
  }

  // FTP y peso que el deportista tiene en su perfil de Strava
  async stravaAthlete() {
    const tok = await this.stravaAccess();
    return this.call('/strava/api/athlete', { headers: { 'X-Strava-Token': tok } });
  }

  // Sube la sesión (FIT) y espera a que Strava la procese. Devuelve el id de la actividad.
  // dataType: 'fit' o 'tcx' (las salidas en Marte o la Luna van en TCX, que admite su altitud real)
  async stravaUpload(fit, { name, description, externalId, onStatus, dataType = 'fit' } = {}) {
    const tok = await this.stravaAccess();
    const fd = new FormData();
    fd.append('file', new Blob([fit], { type: 'application/octet-stream' }), 'tenax-indoor.' + dataType);
    fd.append('data_type', dataType);
    fd.append('name', name || 'TENAX Indoor');
    if (description) fd.append('description', description);
    fd.append('trainer', '1');
    fd.append('sport_type', 'VirtualRide');
    if (externalId) fd.append('external_id', externalId);
    let up = await this.call('/strava/api/uploads', { method: 'POST', body: fd, headers: { 'X-Strava-Token': tok } });
    for (let i = 0; i < 20 && !up.activity_id && !up.error; i++) {
      onStatus?.('Strava está procesando la actividad…');
      await new Promise((r) => setTimeout(r, 2000));
      up = await this.call('/strava/api/uploads/' + up.id, { headers: { 'X-Strava-Token': tok } });
    }
    if (up.error) throw new Error(/duplicate/i.test(up.error) ? 'Esta sesión ya estaba en Strava' : up.error);
    if (!up.activity_id) throw new Error('Strava sigue procesándola; aparecerá en unos minutos');
    return up.activity_id;
  }
}

async function errorText(r) {
  try { const j = await r.json(); return j.error || j.message || 'Error ' + r.status; } catch { return 'Error ' + r.status; }
}

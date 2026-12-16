// Color real de las fachadas a partir de las fotos a pie de calle de Mapillary (CC BY-SA; © Mapillary y sus autores).
// De cada foto solo se toma el color medio del trozo de fachada que mira la cámara; la foto no se guarda ni se muestra.
// Hace falta la clave de aplicación (Client Token) de Mapillary del usuario; vive solo en su navegador.

const API = 'https://graph.mapillary.com/images';
const FOV = 60; // grados de ángulo horizontal que se suponen para una foto normal (no panorámica)

export class Facades {
  constructor(token) { this.token = token; this.lists = new Map(); this.px = new Map(); this.failed = 0; this.used = 0; }

  // Fotos (no panorámicas) de un rectángulo en grados; se guarda por clave de trozo
  images(key, lat0, lon0, lat1, lon1) {
    let e = this.lists.get(key);
    if (e) return e;
    e = (async () => {
      const u = `${API}?fields=id,computed_geometry,geometry,compass_angle,computed_compass_angle,thumb_256_url,is_pano,captured_at&limit=2000` +
        `&bbox=${lon0.toFixed(6)},${lat0.toFixed(6)},${lon1.toFixed(6)},${lat1.toFixed(6)}`;
      try {
        const res = await fetch(u, { headers: { Authorization: 'OAuth ' + this.token } });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const j = await res.json();
        return (j.data || []).filter((d) => !d.is_pano && d.thumb_256_url).map((d) => {
          const g = (d.computed_geometry || d.geometry).coordinates;
          const a = d.computed_compass_angle || d.compass_angle;
          return { id: d.id, lon: g[0], lat: g[1], ang: a, url: d.thumb_256_url, t: d.captured_at || 0 };
        }).filter((d) => Number.isFinite(d.ang));
      } catch (err) { this.failed++; console.warn('Mapillary no disponible', err?.message || err); return []; }
    })();
    this.lists.set(key, e);
    if (this.lists.size > 300) this.lists.delete(this.lists.keys().next().value);
    return e;
  }

  // Píxeles de la miniatura (256 px de ancho), en memoria solo mientras haga falta
  pixels(img) {
    let p = this.px.get(img.id);
    if (p) return p;
    p = (async () => {
      try {
        const res = await fetch(img.url);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const bmp = await createImageBitmap(await res.blob());
        const w = bmp.width, h = bmp.height;
        const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
        const g = cv.getContext('2d', { willReadFrequently: true });
        g.drawImage(bmp, 0, 0);
        bmp.close?.();
        return { w, h, d: g.getImageData(0, 0, w, h).data };
      } catch { return null; }
    })();
    this.px.set(img.id, p);
    if (this.px.size > 600) this.px.delete(this.px.keys().next().value);
    return p;
  }

  // Color de la fachada que va de A a B (metros de la escena; n = normal hacia la calle) visto desde alguna foto.
  // xzOf(lat, lon) pasa a metros. Devuelve [r, g, b] (0–255) o null.
  async color(list, A, B, n, xzOf) {
    const mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2, len = Math.hypot(B[0] - A[0], B[1] - A[1]);
    let best = null, bd = Infinity;
    for (const im of list) {
      const [cx, cz] = xzOf(im.lat, im.lon);
      const dx = mx - cx, dz = mz - cz, d = Math.hypot(dx, dz);
      if (d < 3 || d > 30) continue;
      if (-(dx * n[0] + dz * n[1]) < 2) continue; // la cámara tiene que estar delante de la fachada
      // rumbo de la cámara a la fachada (0 = norte, 90 = este; en la escena z crece hacia el sur)
      const brg = (Math.atan2(dx, -dz) * 180) / Math.PI;
      const off = ((brg - im.ang + 540) % 360) - 180;
      if (Math.abs(off) > FOV / 2 - 6) continue;
      // la fachada no debe verse muy de canto
      const cosv = Math.abs(dx * n[0] + dz * n[1]) / d;
      if (cosv < 0.35 || len < 3) continue;
      const score = d * (1 + Math.abs(off) / 30) / cosv;
      if (score < bd) { bd = score; best = { im, off, d }; }
    }
    if (!best) return null;
    const P = await this.pixels(best.im);
    if (!P) return null;
    const u = 0.5 + Math.tan((best.off * Math.PI) / 180) / (2 * Math.tan(((FOV / 2) * Math.PI) / 180));
    // franja de la fachada: algo por encima del horizonte (planta baja alta y primera planta), sin el suelo ni el cielo
    const halfW = Math.max(0.02, Math.min(0.1, Math.atan(len / 4 / best.d) / ((FOV * Math.PI) / 180)));
    const rs = [], gs = [], bs = [];
    for (let v = 0.3; v <= 0.48; v += 0.02) for (let du = -halfW; du <= halfW; du += halfW / 4) {
      const x = Math.round((u + du) * (P.w - 1)), y = Math.round(v * (P.h - 1));
      if (x < 0 || x >= P.w) continue;
      const k = (y * P.w + x) * 4, r = P.d[k], g = P.d[k + 1], b = P.d[k + 2];
      const lum = 0.3 * r + 0.59 * g + 0.11 * b;
      if (lum < 40) continue; // sombra, ventana o puerta
      if (b > r + 18 && b > g) continue; // cielo
      if (g > r + 12 && g > b + 8) continue; // árbol o seto
      rs.push(r); gs.push(g); bs.push(b);
    }
    if (rs.length < 6) return null;
    const med = (a) => { a.sort((p, q) => p - q); return a[a.length >> 1]; };
    this.used++;
    return [med(rs), med(gs), med(bs)];
  }
}

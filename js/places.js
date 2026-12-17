// Nombres del lugar por donde va el ciclista (población, y calle, plaza o camino, o la zona) para los
// gráficos realistas. Usa las mismas teselas de OpenStreetMap (OpenFreeMap) que el modo cartoon: se piden
// por tesela (≈ 2 km de lado), así que no se envía la posición exacta de la ruta a ningún servicio.
import { decodeMvt } from './mvt.js?v=161';

const OFM = 'https://tiles.openfreemap.org/planet';
const Z = 14;
const N = 2 ** Z;
const TOWN = ['city', 'town', 'village'];
const ZONE = ['suburb', 'quarter', 'neighbourhood', 'hamlet', 'isolated_dwelling', 'locality'];
const REACH = { city: 4000, town: 2500, village: 1200 };

const lon2x = (lon) => ((lon + 180) / 360) * N;
const lat2y = (lat) => ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * N;
const x2lon = (x) => (x / N) * 360 - 180;
const y2lat = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / N))) * 180) / Math.PI;

export class PlaceNamer {
  constructor() { this.url = null; this.gen = 0; }

  setRoute(route) {
    this.gen++;
    this.route = route;
    const n = route.n;
    this.lat0 = route.lat[0]; this.lon0 = route.lon[0];
    this.kx = 111320 * Math.cos((this.lat0 * Math.PI) / 180); this.kz = 110540;
    this.street = new Array(n).fill(null);
    this.places = new Map();   // pueblos y barrios (puntos)
    this.parks = [];           // parques y espacios con nombre (caja que los contiene)
    this.tileOf = new Array(n);
    this.pending = new Map();  // tesela -> índices de la ruta que caen en ella
    for (let i = 0; i < n; i++) {
      const k = Math.floor(lon2x(route.lon[i])) + '/' + Math.floor(lat2y(route.lat[i]));
      this.tileOf[i] = k;
      (this.pending.get(k) || this.pending.set(k, []).get(k)).push(i);
    }
    this.idx = 0;
    const gen = this.gen;
    (async () => {
      if (!this.url) {
        try { this.url = (await (await fetch(OFM)).json()).tiles[0]; } catch (e) { console.warn('Nombres de lugares no disponibles', e); return; }
      }
      const worker = async () => {
        while (gen === this.gen && this.pending.size) {
          // primero la tesela más próxima por delante del ciclista
          let best = null, bi = Infinity;
          for (const [k, list] of this.pending) {
            const d = list[0] >= this.idx - 30 ? list[0] - this.idx : 1e6 + list[0];
            if (d < bi) { bi = d; best = k; }
          }
          const list = this.pending.get(best);
          this.pending.delete(best);
          await this._load(best, list, gen);
        }
      };
      await Promise.all([worker(), worker()]);
    })();
  }

  _xz(lat, lon) { return [(lon - this.lon0) * this.kx, (lat - this.lat0) * this.kz]; }

  async _load(key, list, gen) {
    const [tx, ty] = key.split('/').map(Number);
    let mvt = null;
    for (let a = 1; a <= 3 && !mvt; a++) {
      try {
        const res = await fetch(this.url.replace('{z}', Z).replace('{x}', tx).replace('{y}', ty));
        if (res.status === 204 || res.status === 404) { mvt = {}; break; }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        mvt = decodeMvt(await res.arrayBuffer());
      } catch (e) { if (a < 3) await new Promise((r) => setTimeout(r, 800 * a)); else mvt = {}; }
    }
    if (gen !== this.gen) return;
    // geometrías planas [x, y, x, y, …] en coordenadas de tesela
    const conv = (g, ext, k = 0) => this._xz(y2lat(ty + g[k + 1] / ext), x2lon(tx + g[k] / ext));
    const pairs = (g, ext) => { const out = []; for (let k = 0; k + 1 < g.length; k += 2) out.push(conv(g, ext, k)); return out; };
    for (const f of mvt.place || []) {
      const name = f.props['name:es'] || f.props.name, cls = f.props.class;
      if (f.type !== 1 || !name || (!TOWN.includes(cls) && !ZONE.includes(cls))) continue;
      const [x, z] = conv(f.geom[0], f.extent);
      if (!this.places.has(name + cls)) this.places.set(name + cls, { name, cls, x, z });
    }
    for (const f of mvt.park || []) {
      const name = f.props['name:es'] || f.props.name;
      if (f.type !== 3 || !name) continue;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const ring of f.geom) for (const [x, z] of pairs(ring, f.extent)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      this.parks.push({ name, x0, x1, z0, z1 });
    }
    // Calle, plaza o camino con nombre más cercano a cada punto de la ruta (a menos de 20 m)
    const lines = [];
    for (const f of mvt.transportation_name || []) {
      const name = f.props['name:es'] || f.props.name || f.props.ref;
      if (f.type !== 2 || !name) continue;
      for (const line of f.geom) lines.push({ name, pts: pairs(line, f.extent) });
    }
    for (const i of list) {
      const [x, z] = this._xz(this.route.lat[i], this.route.lon[i]);
      let best = 20 * 20, name = null;
      for (const l of lines) {
        const p = l.pts;
        for (let k = 0; k + 1 < p.length; k++) {
          const [ax, az] = p[k], bx = p[k + 1][0] - ax, bz = p[k + 1][1] - az;
          if (Math.min(ax, ax + bx) - 20 > x || Math.max(ax, ax + bx) + 20 < x || Math.min(az, az + bz) - 20 > z || Math.max(az, az + bz) + 20 < z) continue;
          const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)));
          const d = (x - ax - bx * t) ** 2 + (z - az - bz * t) ** 2;
          if (d < best) { best = d; name = l.name; }
        }
      }
      this.street[i] = name || '';
    }
  }

  // { town, street } en la distancia d (m). town siempre que se conozca algún pueblo cercano.
  parts(distance) {
    const r = this.route;
    if (!r || !this.street) return null;
    const i = Math.max(0, Math.min(r.n - 1, Math.round(distance / r.step)));
    this.idx = i;
    const [x, z] = this._xz(r.lat[i], r.lon[i]);
    let town = null, td = Infinity, near = null, nd = Infinity, zone = null, zd = 900;
    for (const p of this.places.values()) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (TOWN.includes(p.cls)) {
        const reach = REACH[p.cls];
        if (d < reach && d / reach < td) { td = d / reach; town = p; }
        const w = d / (p.cls === 'village' ? 1 : 3);
        if (w < nd) { nd = w; near = p; }
      } else if (d < zd) { zd = d; zone = p; }
    }
    // La calle no cambia por un solo punto (cruces): manda la mayoría de los 5 puntos de alrededor
    const cnt = new Map();
    for (let k = i - 2; k <= i + 2; k++) { const s = this.street[Math.max(0, Math.min(r.n - 1, k))]; if (s != null) cnt.set(s, (cnt.get(s) || 0) + (k === i ? 1.5 : 1)); }
    let street = null, sc = 0;
    for (const [s, c] of cnt) if (c > sc) { sc = c; street = s; }
    if (!street) {
      const park = this.parks.find((a) => x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1);
      street = park ? park.name : zone ? zone.name : this.street[i] == null ? '' : town ? `Afueras de ${town.name}` : 'Campo abierto';
    }
    const t = town ? town.name : near ? `Cerca de ${near.name}` : '';
    return { town: t, street };
  }
}

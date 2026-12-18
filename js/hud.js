// HUD: valores en pantalla, minimapa, perfil de los próximos 2 km y perfil completo.
import { gradeColor } from './gpx.js?v=214';
import { powerZone, fmtTime } from './metrics.js?v=214';

const $ = (id) => document.getElementById(id);
const fmt = (x, d = 0) => (Number.isFinite(x) ? x.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');

function setupCanvas(c) {
  const dpr = window.devicePixelRatio || 1;
  const w = c.clientWidth, h = c.clientHeight;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  }
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

export class Hud {
  constructor() {
    this.route = null;
    this.fullCache = null;
    this.mapCache = null;
  }

  setRoute(route) {
    this.route = route;
    this.fullCache = null;
    this.mapCache = null;
    $('route-name').textContent = route.name;
  }

  update(st) {
    const { stats, power, cadence, hr, v, grade, ftp, riderKg, distance } = st;
    const zone = powerZone(power, ftp);
    const [zn, ...zrest] = zone.name.split(' ');
    $('v-power').textContent = fmt(power);
    $('v-wkg').textContent = fmt(power / riderKg, 1) + ' W/kg';
    $('v-zone').textContent = zn;
    $('v-zone-name').textContent = zrest.join(' ');
    $('zone-box').style.background = zone.color;
    const bar = $('v-pbar');
    bar.style.width = `${Math.min(100, (power / (ftp * 1.5)) * 100)}%`;
    bar.style.background = zone.color;

    $('v-speed').textContent = fmt(v * 3.6, 1);
    $('v-dist').textContent = fmt(distance / 1000, 1);
    $('v-ascent').textContent = fmt(stats.ascent);
    $('v-time').textContent = fmtTime(stats.elapsed);
    $('v-progress').style.width = `${Math.min(100, (distance / this.route.total) * 100)}%`;
    $('v-p3').textContent = fmt(stats.power3s);
    $('v-hr').textContent = hr > 0 ? fmt(hr) : '–';
    $('v-cad').textContent = cadence > 0 ? fmt(cadence) : '–';
    $('v-avgp').textContent = fmt(stats.avgPower);
    $('v-kcal').textContent = fmt(stats.kcal);

    for (const w of [5, 60, 300, 1200, 3600]) {
      $('v-b' + w).textContent = stats.best[w] > 0 ? fmt(stats.best[w]) : '–';
    }
    $('v-wkgavg').textContent = fmt(stats.avgPower / riderKg, 2);
    $('v-np').textContent = fmt(stats.np);
    $('v-if').textContent = fmt(stats.intensity(ftp), 2);
    $('v-tss').textContent = fmt(stats.tss(ftp));
    $('v-avgs').textContent = fmt(stats.avgSpeed * 3.6, 1);
    $('v-left').textContent = fmt(Math.max(0, (this.route.total - distance) / 1000), 1);
    this.updateTrack(distance, grade);
  }

  // Perfil, minimapa, pendiente y subidas (lo comparten el modo pedalear y el visor)
  updateTrack(distance, grade) {
    $('v-grade').textContent = fmt(grade, 1);
    $('grade-tile').style.borderColor = gradeColor(grade);
    this._climbInfo(distance);
    this._drawLookahead(distance);
    this._drawFull(distance);
    this._drawMap(distance);
  }

  _climbInfo(d) {
    const r = this.route;
    const el = $('climb-info');
    const cur = r.climbs.find((c) => d >= c.start && d < c.end);
    if (cur) {
      const left = cur.end - d;
      const i = Math.round(d / r.step);
      const avgLeft = ((cur.top - r.ele[Math.min(r.n - 1, i)]) / Math.max(1, left)) * 100;
      el.innerHTML = `<b>Subiendo</b> · quedan ${fmt(left / 1000, 1)} km al ${fmt(avgLeft, 1)} % · cima a ${fmt(cur.top)} m`;
      return;
    }
    const next = r.climbs.find((c) => c.start > d);
    el.innerHTML = next
      ? `<b>Próxima subida</b> en ${fmt((next.start - d) / 1000, 1)} km · ${fmt(next.length / 1000, 1)} km al ${fmt(next.avg, 1)} % · cima a ${fmt(next.top)} m`
      : `<b>Sin más subidas</b> · ${fmt(r.gain)} m de desnivel en la ruta`;
  }

  _drawLookahead(d) {
    const r = this.route;
    const { ctx, w, h } = setupCanvas($('lookahead'));
    ctx.clearRect(0, 0, w, h);
    const span = 2000, seg = 100;
    const i0 = Math.floor(d / r.step), i1 = Math.min(r.n - 1, Math.floor((d + span) / r.step));
    if (i1 <= i0) return;
    let lo = Infinity, hi = -Infinity;
    for (let i = i0; i <= i1; i++) { lo = Math.min(lo, r.ele[i]); hi = Math.max(hi, r.ele[i]); }
    const range = Math.max(30, hi - lo);
    const pad = 16;
    const y = (e) => h - pad - ((e - lo) / range) * (h - pad - 8);
    const x = (dd) => ((dd - d) / span) * w;
    for (let s = 0; s < span; s += seg) {
      const a = Math.floor((d + s) / r.step), b = Math.min(r.n - 1, Math.floor((d + s + seg) / r.step));
      if (b <= a) break;
      const g = ((r.ele[b] - r.ele[a]) / ((b - a) * r.step)) * 100;
      ctx.fillStyle = gradeColor(g);
      ctx.beginPath();
      ctx.moveTo(x(a * r.step), h);
      for (let i = a; i <= b; i++) ctx.lineTo(x(i * r.step), y(r.ele[i]));
      ctx.lineTo(x(b * r.step), h);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.font = '10px system-ui';
    ctx.fillText('0', 2, h - 3);
    ctx.fillText('1 km', w / 2 - 10, h - 3);
    ctx.fillText('2 km', w - 26, h - 3);
  }

  _drawFull(d) {
    const r = this.route;
    const c = $('profile');
    const { ctx, w, h } = setupCanvas(c);
    if (!w || !h) return; // oculto o minimizado
    if (!this.fullCache || this.fullCache.w !== w) {
      const off = document.createElement('canvas');
      off.width = c.width; off.height = c.height;
      const o = off.getContext('2d');
      o.setTransform(c.width / w, 0, 0, c.height / h, 0, 0);
      const range = Math.max(50, r.maxEle - r.minEle);
      const y = (e) => h - 4 - ((e - r.minEle) / range) * (h - 14);
      const cols = Math.min(w, 600);
      for (let k = 0; k < cols; k++) {
        const a = Math.floor((k / cols) * (r.n - 1)), b = Math.floor(((k + 1) / cols) * (r.n - 1));
        const g = b > a ? ((r.ele[b] - r.ele[a]) / ((b - a) * r.step)) * 100 : 0;
        o.fillStyle = gradeColor(g);
        o.beginPath();
        o.moveTo((k / cols) * w, h);
        o.lineTo((k / cols) * w, y(r.ele[a]));
        o.lineTo(((k + 1) / cols) * w + 0.5, y(r.ele[b]));
        o.lineTo(((k + 1) / cols) * w + 0.5, h);
        o.fill();
      }
      // Etiquetar solo las subidas más importantes, sin que se pisen
      const big = [...r.climbs].sort((a, b) => b.gain - a.gain).slice(0, 6);
      const placed = [];
      o.fillStyle = 'rgba(255,255,255,.9)';
      o.font = '10px system-ui';
      for (const cl of big) {
        const xx = Math.max(2, Math.min(w - 52, (cl.end / r.total) * w - 18));
        if (placed.some((p) => Math.abs(p - xx) < 56)) continue;
        placed.push(xx);
        o.fillText(`▲ ${Math.round(cl.top)} m`, xx, 10);
      }
      this.fullCache = { off, w };
    }
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(this.fullCache.off, 0, 0, w, h);
    const px = (d / r.total) * w;
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.fillRect(0, 0, px, h);
    ctx.fillStyle = '#fff';
    ctx.fillRect(px - 1, 0, 2, h);
  }

  _drawMap(d) {
    const r = this.route;
    const c = $('minimap');
    const { ctx, w, h } = setupCanvas(c);
    if (!w || !h) return; // oculto o minimizado
    if (!this.mapCache || this.mapCache.w !== w) {
      let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
      for (let i = 0; i < r.n; i++) {
        minLat = Math.min(minLat, r.lat[i]); maxLat = Math.max(maxLat, r.lat[i]);
        minLon = Math.min(minLon, r.lon[i]); maxLon = Math.max(maxLon, r.lon[i]);
      }
      const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
      const sx = (maxLon - minLon) * k, sy = maxLat - minLat;
      const s = Math.min((w - 16) / (sx || 1e-6), (h - 16) / (sy || 1e-6));
      const ox = (w - sx * s) / 2, oy = (h - sy * s) / 2;
      const proj = (lat, lon) => [ox + (lon - minLon) * k * s, h - oy - (lat - minLat) * s];
      const off = document.createElement('canvas');
      off.width = c.width; off.height = c.height;
      const o = off.getContext('2d');
      o.setTransform(c.width / w, 0, 0, c.height / h, 0, 0);
      o.strokeStyle = '#ff7a1a'; o.lineWidth = 2.5; o.lineJoin = 'round';
      o.beginPath();
      for (let i = 0; i < r.n; i += 2) {
        const [x, y] = proj(r.lat[i], r.lon[i]);
        i ? o.lineTo(x, y) : o.moveTo(x, y);
      }
      o.stroke();
      this.mapCache = { off, w, proj };
    }
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(this.mapCache.off, 0, 0, w, h);
    const i = Math.min(r.n - 1, Math.round(d / r.step));
    const [x, y] = this.mapCache.proj(r.lat[i], r.lon[i]);
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff5a00';
    ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
  }
}

// Tabla de ciclistas cerca (visor: simulada)
Hud.prototype.board = function (b) {
  if (!b) return;
  const gap = (s) => {
    const a = Math.abs(Math.round(s)), m = Math.floor(a / 60), ss = String(a % 60).padStart(2, '0');
    return (s > 0 ? '▲ ' : '▼ ') + (m ? `${m}:${ss}` : `0:${ss}`);
  };
  $('rd-pos').textContent = `${b.pos}º de ${b.total}`;
  $('rd-list').innerHTML = b.rows.map((r) => `<li class="${r.me ? 'me' : r.gap > 0 ? 'ahead' : 'behind'}${r.mate ? ' mate' : ''}${r.online ? ' online' : ''}">
    <span class="rd-place">${r.place}</span>
    <span class="rd-who"><b>${r.name}</b>${r.flag ? `<i>${r.flag}</i>` : ''}</span>
    <span class="rd-gap">${r.me ? '' : gap(r.gap)}</span>
    <span class="rd-wkg">${fmt(r.wkg, 1)}<small> W/kg</small></span>
    <span class="rd-km">${fmt(r.km, 1)}<small> km</small></span></li>`).join('');
  const shown = b.rows.length;
  $('rd-more').textContent = b.total > shown ? `+${b.total - shown} más en la ruta` : '';
};

let toastTimer = null;
export function toast(msg, ms = 3500) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

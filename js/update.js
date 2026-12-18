// Botón «Actualizar a la última versión» (Configuración, en PC/iPad y en móvil).
// Sirve cuando la app está instalada en la pantalla de inicio o el navegador guarda una copia vieja:
// mira qué versión está publicada, borra cachés y service workers si los hubiera, vuelve a descargar
// sin caché la página y todos sus archivos, y recarga. No toca los datos del usuario
// (localStorage, IndexedDB): rutas, sesiones, ajustes y tienda se quedan igual.
// Script clásico independiente para no chocar con app.js.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const RE_VER = /APP_VERSION\s*=\s*['"](v?[\d.]+)['"]/;

  const num = (v) => String(v || '').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  function cmp(a, b) {
    const x = num(a), y = num(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      const d = (x[i] || 0) - (y[i] || 0);
      if (d) return d;
    }
    return 0;
  }

  // Versión que se está ejecutando ahora (la pone app.js en la portada).
  function running() {
    const t = ($('app-version') && $('app-version').textContent || '').trim();
    return /v?\d+\.\d+/.test(t) ? t : '';
  }

  // Versión publicada: se lee de js/app.js descargado sin caché.
  async function latest() {
    const r = await fetch('js/app.js?chk=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const m = RE_VER.exec(await r.text());
    if (!m) throw new Error('sin versión');
    return m[1];
  }

  // Novedades de cada versión (novedades.json, la más nueva arriba). Si falla, sin novedades.
  async function changelog() {
    try {
      const r = await fetch('novedades.json?chk=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return [];
      const j = await r.json();
      return Array.isArray(j.versiones) ? j.versiones : [];
    } catch (e) { return []; }
  }
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function newsHtml(list) {
    return list.map((v) => `<div class="upd-v"><b>${esc(v.version)}</b><ul>${(v.novedades || []).map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div>`).join('');
  }

  // Descarga de nuevo, saltándose la caché, un archivo y los módulos que importa.
  const ORIGIN = location.origin;
  async function refetch(url, seen) {
    const u = new URL(url, location.href);
    if (u.origin !== ORIGIN || seen.has(u.href)) return;
    seen.add(u.href);
    let r;
    try { r = await fetch(u.href, { cache: 'reload' }); } catch (e) { return; }
    if (!r.ok) return;
    const isHtml = /\.html?$|\/$/.test(u.pathname);
    const isJs = /\.m?js$/.test(u.pathname);
    if (!isHtml && !isJs) return;
    const txt = await r.text();
    const refs = new Set();
    if (isHtml) {
      for (const m of txt.matchAll(/(?:src|href)\s*=\s*["']([^"'#]+\.(?:js|css)(?:\?[^"']*)?)["']/g)) refs.add(m[1]);
    } else {
      for (const m of txt.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"']+)["']/g)) refs.add(m[1]);
    }
    await Promise.all([...refs].map((p) => refetch(new URL(p, u.href).href, seen)));
  }

  async function update(btn, status) {
    btn.disabled = true;
    status.textContent = 'Actualizando…';
    try {
      // 1) Service worker y cachés de la app. No son datos del usuario. El service worker (sw.js, solo avisos de
      //    TENAX Live) se actualiza pero NO se quita: quitarlo anularía los avisos que el usuario activó.
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
      }
      if (window.caches) {
        const keys = await caches.keys().catch(() => []);
        await Promise.all(keys.map((k) => caches.delete(k).catch(() => {})));
      }
      // 2) Página y todos sus archivos, descargados de nuevo sin caché.
      const page = new URL(location.href);
      page.search = ''; page.hash = '';
      await refetch(page.href, new Set());
    } catch (e) { /* recargamos igualmente */ }
    // 3) Recarga con una dirección nueva para que nadie sirva la copia vieja.
    try { sessionStorage.setItem('tenax.upd.from', running()); } catch (e) { /* modo privado */ }
    const u = new URL(location.href);
    u.searchParams.set('upd', Date.now().toString(36));
    location.replace(u.href);
  }

  let box, info, badge, btn, status, checking = null;
  async function check() {
    if (checking) return checking;
    checking = (async () => {
      const cur = running();
      info.innerHTML = `Tienes la <b>${cur || '—'}</b>. Buscando la última publicada…`;
      try {
        const [last, log] = await Promise.all([latest(), changelog()]);
        const newer = cur && cmp(last, cur) > 0;
        badge.textContent = newer ? 'Nueva versión' : 'Al día';
        badge.className = 'upd-badge ' + (newer ? 'new' : 'ok');
        info.innerHTML = newer
          ? `Tienes la <b>${cur}</b> y ya está publicada la <b>${last}</b>. Pulsa el botón para pasarte a ella.`
          : `Tienes la <b>${cur || last}</b>, que es la última publicada. Si algo se ve raro, puedes forzar la actualización igualmente.`;
        btn.classList.toggle('primary', !!newer);
        // Novedades: las de todas las versiones que te faltan, o las de la tuya si estás al día.
        const pending = newer ? log.filter((v) => cmp(v.version, cur) > 0 && cmp(v.version, last) <= 0) : [];
        const shown = newer ? pending : log.filter((v) => cmp(v.version, cur || last) === 0);
        const news = $('upd-news');
        if (news) {
          news.hidden = !shown.length;
          news.innerHTML = shown.length
            ? `<p class="upd-nt">${newer ? 'Qué trae la actualización' : 'Novedades de tu versión'}</p>${newsHtml(shown)}`
            : '';
        }
        // Cartel naranja en Inicio mientras haya una versión nueva sin instalar.
        const home = $('upd-home');
        if (home) {
          home.hidden = !newer;
          if (newer) {
            $('upd-home-tx').textContent = `Tienes la ${cur} y ya está la ${last}. Toca para ver las novedades y actualizar.`;
            const items = pending.flatMap((v) => v.novedades || []);
            const ul = $('upd-home-news');
            if (ul) {
              const max = 3;
              ul.innerHTML = items.slice(0, max).map((n) => `<li>${esc(n)}</li>`).join('')
                + (items.length > max ? `<li class="more">y ${items.length - max} más…</li>` : '');
              ul.hidden = !items.length;
            }
          }
        }
      } catch (e) {
        badge.textContent = 'Sin conexión';
        badge.className = 'upd-badge off';
        info.innerHTML = `Tienes la <b>${cur || '—'}</b>. No se ha podido comprobar la última versión (¿sin internet?).`;
      }
    })().finally(() => { setTimeout(() => { checking = null; }, 30000); });
    return checking;
  }

  function init() {
    box = $('upd-card');
    if (!box) return;
    info = $('upd-info'); badge = $('upd-badge'); btn = $('upd-btn'); status = $('upd-status');
    btn.addEventListener('click', () => update(btn, status));
    const home = $('upd-home');
    if (home) home.addEventListener('click', () => setTimeout(() => box.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80));
    // Volver a mirar cada 30 min y al volver a la app (instalada, se queda abierta días).
    setInterval(check, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    // Comprobar al abrir la app (cuando app.js ya ha puesto la versión) y cada vez que se abre Configuración.
    setTimeout(check, 2500);
    const pg = $('pg-config');
    if (pg && 'MutationObserver' in window) {
      new MutationObserver(() => { if (!pg.hidden) check(); }).observe(pg, { attributes: true, attributeFilter: ['hidden'] });
    }

    // Vuelta de una actualización: quitar ?upd= de la dirección y avisar.
    const u = new URL(location.href);
    if (u.searchParams.has('upd')) {
      u.searchParams.delete('upd');
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
      let from = '';
      try { from = sessionStorage.getItem('tenax.upd.from') || ''; sessionStorage.removeItem('tenax.upd.from'); } catch (e) { /* nada */ }
      setTimeout(() => {
        const now = running();
        const msg = now
          ? (from && from !== now ? `TENAX Indoor actualizada de ${from} a ${now}.` : `TENAX Indoor actualizada: tienes la ${now}, la última.`)
          : 'TENAX Indoor actualizada.';
        status.textContent = msg;
        const t = document.createElement('div');
        t.className = 'upd-toast';
        t.setAttribute('role', 'status');
        t.textContent = msg;
        document.body.appendChild(t);
        setTimeout(() => t.classList.add('out'), 4500);
        setTimeout(() => t.remove(), 5000);
      }, 1500);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

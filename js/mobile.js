// Versión móvil de TENAX Indoor.
// Al abrir la app se elige «Ordenador y iPad» o «Móvil». En móvil la clase html.m cambia el aspecto (css/mobile.css):
// pestañas abajo para moverse por la app y, al entrenar, un HUD a pantalla completa con los datos en los bordes
// y el centro libre, en vertical y en horizontal. Los datos secundarios van en un panel «Datos» que se abre y cierra.
// Script clásico (no módulo) cargado en <head>: pone la clase antes de pintar para que no se vea la versión de PC.
(function () {
  'use strict';
  const KEY = 'tenax.ui';          // 'm' (móvil) o 'pc'
  const ASK = 'tenax.ui.ask';      // '0' = no volver a preguntar al abrir
  const root = document.documentElement;
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* modo privado */ } },
  };

  // ¿Qué recomienda esta pantalla? Móvil si el lado corto de la pantalla es de teléfono.
  const shortSide = Math.min(screen.width || innerWidth, screen.height || innerHeight);
  const suggested = shortSide < 600 ? 'm' : 'pc';

  // ?ui=movil / ?ui=pc en la dirección fuerza un modo (y lo recuerda).
  const q = /[?&]ui=(movil|m|pc)\b/.exec(location.search);
  if (q) { store.set(KEY, q[1] === 'pc' ? 'pc' : 'm'); store.set(ASK, '0'); }
  let mode = store.get(KEY) || suggested;
  root.classList.toggle('m', mode === 'm');
  const mustAsk = !q && store.get(ASK) !== '0';

  const ICONS = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    workouts: '<path d="M3 20V10m6 10V4m6 16v-8m6 8V7"/>',
    route: '<path d="M6 19a2 2 0 1 0 0-.01M18 5a2 2 0 1 0 0-.01M6 17V9a4 4 0 0 1 8 0v6a4 4 0 0 0 4 4M18 7v2"/>',
    shop: '<path d="M4 8h16l-1.5 12h-13zM8 8V6a4 4 0 0 1 8 0v2"/>',
    profile: '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0"/>',
    live: '<circle cx="12" cy="12" r="2.5"/><path d="M8 16a6 6 0 0 1 0-8M16 8a6 6 0 0 1 0 8M5 19a10 10 0 0 1 0-14M19 5a10 10 0 0 1 0 14"/>',
    config: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M4.9 4.9l2.1 2.1m10 10 2.1 2.1M2 12h3m14 0h3M4.9 19.1 7 17m10-10 2.1-2.1"/>',
    pc: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
    phone: '<rect x="7" y="2" width="10" height="20" rx="2.5"/><path d="M11 18h2"/>',
    data: '<path d="M4 19V9m5 10V5m5 14v-7m5 7V8"/>',
  };
  const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

  // ---------- Elección al abrir la app ----------
  function showPicker() {
    const box = el('div', 'ui-pick');
    box.id = 'ui-pick';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Elige la versión de la app');
    const rec = (m) => (m === suggested ? '<em>Recomendada para esta pantalla</em>' : '');
    box.innerHTML = `
      <div class="up-in">
        <div class="up-brand"><svg class="up-logo" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="12" fill="#5b6527"/><circle cx="14" cy="31" r="7" fill="none" stroke="#fff" stroke-width="2.6"/><circle cx="34" cy="31" r="7" fill="none" stroke="#fff" stroke-width="2.6"/><path d="M14 31l6-11h10l4 11M20 20l5 11h9M28 15h5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <h1 class="app-name">TENAX <span>Indoor</span></h1></div>
        <p class="up-q">¿Dónde vas a usar la app?</p>
        <div class="up-opts">
          <button type="button" data-ui="pc" class="${mode === 'pc' ? 'sel' : ''}">${svg('pc')}<b>Ordenador y iPad</b><small>Pantalla grande con todos los paneles a la vista.</small>${rec('pc')}</button>
          <button type="button" data-ui="m" class="${mode === 'm' ? 'sel' : ''}">${svg('phone')}<b>Móvil</b><small>Menú con pestañas abajo y pantalla de entrenamiento pensada para el teléfono, en vertical o en horizontal.</small>${rec('m')}</button>
        </div>
        <label class="up-keep"><input type="checkbox" id="ui-keep" /> <span>Recordar en este dispositivo y no volver a preguntar</span></label>
        <p class="up-note">Puedes cambiarla cuando quieras en Configuración.</p>
      </div>`;
    document.body.appendChild(box);
    for (const b of box.querySelectorAll('[data-ui]')) {
      b.addEventListener('click', () => {
        store.set(ASK, $('ui-keep').checked ? '0' : '1');
        setMode(b.dataset.ui);
        box.classList.add('out');
        setTimeout(() => box.remove(), 260);
      });
    }
  }

  function setMode(m) {
    store.set(KEY, m);
    if (m === mode) return;
    // Volver a PC con el HUD ya reorganizado: más limpio recargar.
    if (mode === 'm' && hudReady) { location.reload(); return; }
    mode = m;
    root.classList.toggle('m', m === 'm');
    syncTabs();
    refreshSwitch();
  }

  // ---------- Pestañas abajo (navegación móvil) ----------
  const TABS = [['home', 'Inicio'], ['workouts', 'Entrenos'], ['route', 'Rutas'], ['live', 'Live'], ['shop', 'Tienda'], ['profile', 'Perfil'], ['config', 'Ajustes']];
  let tabbar = null;
  function goPage(page) {
    // Usa los propios botones de la app (que ya saben cargar cada pantalla).
    const t = document.querySelector(`#setup .page [data-go="${page}"], #setup .tiles [data-go="${page}"], #setup .hero[data-go="${page}"]`);
    if (t) t.click();
  }
  function buildTabs() {
    tabbar = el('nav', 'm-tabs');
    tabbar.setAttribute('aria-label', 'Secciones');
    for (const [id, label] of TABS) {
      const b = el('button', '', `${svg(id)}<span>${label}</span>`);
      b.type = 'button';
      b.dataset.tab = id;
      b.addEventListener('click', () => { if (currentPage() === id) $('setup').scrollTo({ top: 0, behavior: 'smooth' }); else goPage(id); });
      tabbar.appendChild(b);
    }
    $('setup').appendChild(tabbar);
    const mo = new MutationObserver(syncTabs);
    for (const p of document.querySelectorAll('#setup .page')) mo.observe(p, { attributes: true, attributeFilter: ['hidden'] });
    syncTabs();
  }
  function currentPage() {
    const p = document.querySelector('#setup .page:not([hidden])');
    return p ? p.id.replace('pg-', '') : 'home';
  }
  function syncTabs() {
    if (!tabbar) return;
    let cur = currentPage();
    if (cur === 'diag') cur = 'config';
    for (const b of tabbar.children) b.setAttribute('aria-current', b.dataset.tab === cur ? 'page' : 'false');
    document.body.dataset.page = currentPage();
  }

  // ---------- Interruptor en Configuración y en Inicio ----------
  let sw = null, homeSw = null;
  function buildSwitch() {
    const cfg = $('pg-config');
    if (cfg) {
      sw = el('div', 'block ui-switch');
      sw.innerHTML = `<h3>Versión de la app</h3>
        <p class="mut small">Elige cómo se ve la app en este dispositivo. En móvil hay pestañas abajo y la pantalla de entrenamiento se adapta al teléfono en vertical y en horizontal.</p>
        <div class="seg"><button type="button" data-ui="pc">Ordenador y iPad</button><button type="button" data-ui="m">Móvil</button></div>
        <label class="chk wide"><input type="checkbox" id="ui-ask" /> <span>Preguntar cada vez que abra la app</span></label>`;
      const title = cfg.querySelector('.ptitle');
      title.after(sw);
      for (const b of sw.querySelectorAll('[data-ui]')) b.addEventListener('click', () => setMode(b.dataset.ui));
      const ask = sw.querySelector('#ui-ask');
      ask.checked = store.get(ASK) !== '0';
      ask.addEventListener('change', () => store.set(ASK, ask.checked ? '1' : '0'));
    }
    const home = $('pg-home');
    if (home) {
      homeSw = el('p', 'small ui-home');
      home.appendChild(homeSw);
      homeSw.addEventListener('click', (e) => { if (e.target.closest('a')) { e.preventDefault(); setMode(mode === 'm' ? 'pc' : 'm'); } });
    }
    refreshSwitch();
  }
  function refreshSwitch() {
    if (sw) for (const b of sw.querySelectorAll('[data-ui]')) b.setAttribute('aria-pressed', b.dataset.ui === mode ? 'true' : 'false');
    if (homeSw) homeSw.innerHTML = mode === 'm'
      ? 'Estás en la versión para <b>móvil</b> · <a href="#">Cambiar a ordenador y iPad</a>'
      : 'Estás en la versión para <b>ordenador y iPad</b> · <a href="#">Cambiar a móvil</a>';
  }

  // ---------- HUD móvil ----------
  // La primera vez que se abre el HUD en móvil: los paneles secundarios (estadísticas, clima, lo que viene,
  // ciclistas, dispositivos y cámara) pasan a un panel «Datos» que se abre con un botón. Los ids no cambian.
  let hudReady = false, drawer = null;
  function setupHud() {
    if (hudReady || mode !== 'm') return;
    const hud = $('hud');
    if (!hud) return;
    hudReady = true;
    drawer = el('aside', 'm-drawer box');
    drawer.id = 'm-drawer';
    drawer.hidden = true;
    drawer.innerHTML = '<div class="md-head"><b>Datos de la sesión</b><button type="button" class="md-close" aria-label="Cerrar">✕</button></div><div class="md-body"></div>';
    const body = drawer.querySelector('.md-body');
    const look = $('lookahead') && $('lookahead').closest('.box');
    const cam = el('div', 'box md-cam', '<div class="label">Cámara</div><div class="md-cam-row"></div>');
    for (const id of ['btn-zoom-in', 'btn-zoom-out', 'btn-tilt-up', 'btn-tilt-down']) if ($(id)) cam.lastChild.appendChild($(id));
    const parts = [look, $('wx-box'), document.querySelector('#hud .box.stats'), $('riders-box'), document.querySelector('#hud .box.devices'), cam];
    for (const p of parts) if (p) body.appendChild(p);
    hud.appendChild(drawer);
    const scrim = el('div', 'm-scrim');
    scrim.hidden = true;
    hud.appendChild(scrim);

    const open = (on) => {
      drawer.hidden = !on; scrim.hidden = !on;
      hud.classList.toggle('m-open', on);
      for (const b of hud.querySelectorAll('.m-more')) b.setAttribute('aria-expanded', on ? 'true' : 'false');
    };
    drawer.querySelector('.md-close').onclick = () => open(false);
    scrim.onclick = () => open(false);
    const mkBtn = () => { const b = el('button', 'm-more', `${svg('data')}<span>Datos</span>`); b.type = 'button'; b.onclick = () => open(drawer.hidden); return b; };
    const ctl = document.querySelector('#hud .controls');
    if (ctl) ctl.insertBefore(mkBtn(), $('btn-pause'));
    const vb = document.querySelector('#hud .vw-btns');
    if (vb) vb.insertBefore(mkBtn(), $('vw-exit'));

    // Minimapa arriba a la derecha (más grande) y la pendiente como pastilla de color bajo el lugar, a la izquierda.
    const mapBox = $('minimap') && $('minimap').closest('.box');
    const right = document.querySelector('#hud .panel.right'), left = document.querySelector('#hud .panel.left');
    if (mapBox && right) right.prepend(mapBox);
    const gt = $('grade-tile');
    if (gt && left) {
      const pt = $('place-tag');
      if (pt && pt.parentNode === left) pt.after(gt); else left.prepend(gt);
      const paint = () => { if (gt.style.borderColor) gt.style.setProperty('--gc', gt.style.borderColor); };
      new MutationObserver(paint).observe(gt, { attributes: true, attributeFilter: ['style'] });
      paint();
    }

    // La franja de datos y el perfil siempre a la vista en móvil (si venían minimizados del PC).
    for (const b of hud.querySelectorAll('.hudtop.is-min > .minbtn, .bottom.is-min > .minbtn, #grade-tile.is-min > .minbtn')) b.click();

    // Ancho real de la barra de botones, para que en horizontal el perfil quede a su izquierda.
    const ro = new ResizeObserver(() => {
      if (ctl) root.style.setProperty('--ctlw', ctl.offsetWidth + 'px');
      const vbar = $('viewer-bar');
      if (vbar) root.style.setProperty('--vwh', vbar.offsetHeight + 'px');
    });
    if (ctl) ro.observe(ctl);
    if ($('viewer-bar')) ro.observe($('viewer-bar'));
  }

  function init() {
    buildTabs();
    buildSwitch();
    const hud = $('hud');
    if (hud) {
      new MutationObserver(() => { if (!hud.hidden) setupHud(); }).observe(hud, { attributes: true, attributeFilter: ['hidden'] });
      if (!hud.hidden) setupHud();
    }
    if (mustAsk) showPicker();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

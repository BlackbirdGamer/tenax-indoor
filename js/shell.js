// Barra superior común y paso de una pantalla a otra (ordenador, iPad y móvil).
// - Barra fija arriba: en Inicio, la marca; en las demás pantallas, «atrás» y el título de la pantalla.
//   A la derecha, siempre: puntos, estado del rodillo y del pulso, tu perfil y Configuración.
// - Al cambiar de pantalla, la nueva entra deslizándose desde la derecha (al ir hacia dentro) o desde la
//   izquierda (al volver), y las ventanas emergentes aparecen con el fondo difuminado.
// - Antes de empezar a pedalear sin rodillo conectado, se pregunta si conectarlo o seguir en simulación.
// No cambia la lógica de la app: navega pulsando los propios botones de cada pantalla.
(function () {
  const $ = (id) => document.getElementById(id);
  const ORDER = ['home', 'workouts', 'route', 'shop', 'profile', 'config', 'diag'];
  const DEPTH = { home: 0, diag: 2 };
  const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ico = {
    back: '<path d="M15 5l-7 7 7 7"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    bike: '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-7h5l3 7M10 9l3.5 7H18M13 6h3"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
  };
  const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ico[k]}</svg>`;

  let bar, title, cur = 'home';

  function current() {
    const p = document.querySelector('#setup .page:not([hidden])');
    return p ? p.id.replace('pg-', '') : 'home';
  }
  // Navega usando los botones que ya tiene la app (saben preparar cada pantalla)
  function go(page) {
    if (page === current()) return;
    const sel = page === 'home'
      ? '#setup .page:not([hidden]) .back[data-go="home"], #setup .page:not([hidden]) [data-go="home"]'
      : `#pg-home [data-go="${page}"], #setup .page:not([hidden]) [data-go="${page}"], #setup .page [data-go="${page}"]`;
    const b = document.querySelector(sel);
    if (b) b.click();
  }
  function back() {
    const c = current();
    go(c === 'diag' ? 'config' : 'home');
  }

  function build() {
    const head = document.querySelector('#setup .ahead .wrap');
    if (!head || bar) return;
    bar = document.createElement('div');
    bar.className = 'sh-bar';
    bar.innerHTML = `
      <button type="button" class="sh-back" aria-label="Volver">${svg('back')}</button>
      <h2 class="sh-title"></h2>
      <div class="sh-right">
        <button type="button" class="sh-chip sh-pts" data-sh="shop" title="Tus puntos: gástalos en la Tienda">${svg('star')}<b id="sh-pts">0</b></button>
        <button type="button" class="sh-chip sh-dev" title="Rodillo y pulso" aria-label="Dispositivos">
          <span class="sh-d" id="sh-dt">${svg('bike')}</span><span class="sh-d" id="sh-dh">${svg('heart')}</span></button>
        <button type="button" class="sh-me" data-sh="profile" title="Datos personales" aria-label="Datos personales"><span id="sh-ini">C</span></button>
        <button type="button" class="sh-ic" data-sh="config" title="Configuración" aria-label="Configuración">${svg('gear')}</button>
      </div>`;
    head.appendChild(bar);
    title = bar.querySelector('.sh-title');
    bar.querySelector('.sh-back').onclick = back;
    for (const b of bar.querySelectorAll('[data-sh]')) b.onclick = () => go(b.dataset.sh);
    bar.querySelector('.sh-dev').onclick = () => {
      if (current() !== 'home') go('home');
      setTimeout(() => {
        const blk = $('btn-trainer')?.closest('.block');
        if (!blk) return;
        blk.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'center' });
        blk.classList.remove('sh-flash'); void blk.offsetWidth; blk.classList.add('sh-flash');
      }, 260);
    };
    document.documentElement.classList.add('sh');
  }

  // Lo que muestra la barra: título, puntos, nombre y dispositivos
  function sync() {
    const c = current();
    const pg = $('pg-' + c);
    const t = pg?.querySelector('.ptitle')?.textContent?.trim() || '';
    title.textContent = c === 'home' ? '' : t;
    document.body.dataset.shPage = c;
    $('setup').classList.toggle('sh-sub', c !== 'home');
  }
  function syncInfo() {
    const pts = ($('home-points')?.textContent || '').replace(/[^\d.]/g, '') || '0';
    $('sh-pts').textContent = pts;
    const name = ($('hello-name')?.textContent || 'ciclista').trim();
    $('sh-ini').textContent = (name[0] || 'C').toUpperCase();
    $('sh-dt').classList.toggle('on', !!$('st-trainer')?.classList.contains('ok'));
    $('sh-dh').classList.toggle('on', !!$('st-hr')?.classList.contains('ok'));
  }

  // Animación de entrada de la pantalla nueva
  function animate(from, to) {
    const pg = $('pg-' + to);
    if (!pg || reduce()) return;
    const dFrom = DEPTH[from] ?? 1, dTo = DEPTH[to] ?? 1;
    const fwd = dTo !== dFrom ? dTo > dFrom : ORDER.indexOf(to) >= ORDER.indexOf(from);
    pg.classList.remove('sh-in-f', 'sh-in-b');
    void pg.offsetWidth;
    pg.classList.add(fwd ? 'sh-in-f' : 'sh-in-b');
    pg.addEventListener('animationend', () => pg.classList.remove('sh-in-f', 'sh-in-b'), { once: true });
  }

  function watch() {
    const mo = new MutationObserver(() => {
      const c = current();
      if (c !== cur) { animate(cur, c); cur = c; }
      sync();
    });
    for (const p of document.querySelectorAll('#setup .page')) mo.observe(p, { attributes: true, attributeFilter: ['hidden'] });
    const mi = new MutationObserver(syncInfo);
    for (const id of ['home-points', 'hello-name', 'st-trainer', 'st-hr']) {
      const el = $(id);
      if (el) mi.observe(el, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    }
    cur = current();
    sync(); syncInfo();
  }

  // Antes de pedalear: si no hay rodillo, se pregunta (conectar o seguir en simulación)
  let askOk = false;
  function preRide() {
    const start = $('btn-start');
    if (!start) return;
    start.addEventListener('click', (e) => {
      if (askOk) { askOk = false; return; }
      if ($('st-trainer')?.classList.contains('ok')) return;
      e.stopImmediatePropagation(); e.preventDefault();
      const m = document.createElement('section');
      m.className = 'modal sh-ask';
      m.innerHTML = `<div class="sh-card" role="dialog" aria-modal="true" aria-labelledby="sh-ask-t">
          <span class="sh-q">${svg('bike')}</span>
          <h3 id="sh-ask-t">No hay rodillo conectado</h3>
          <p>Sin rodillo la sesión va en <b>modo simulación</b>: eliges la potencia con un deslizador en pantalla y la pendiente no se nota en las piernas.</p>
          <div class="sh-acts"><button type="button" class="sh-sec" data-a="sim">Seguir sin rodillo</button><button type="button" class="sh-pri" data-a="con">Conectar rodillo</button></div>
        </div>`;
      document.body.appendChild(m);
      const close = () => { m.classList.add('sh-out'); setTimeout(() => m.remove(), reduce() ? 0 : 160); };
      m.addEventListener('click', (ev) => {
        const a = ev.target.closest('[data-a]')?.dataset.a;
        if (ev.target === m) close();
        if (a === 'sim') { close(); askOk = true; start.click(); }
        if (a === 'con') { close(); $('btn-trainer')?.click(); }
      });
      m.querySelector('.sh-pri').focus();
    }, true);
  }

  function init() {
    if (!$('setup')) return;
    build(); watch(); preRide();
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('setup').hidden && current() !== 'home' && !document.querySelector('.modal:not([hidden])')) back();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

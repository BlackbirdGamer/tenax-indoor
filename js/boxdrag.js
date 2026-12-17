// Recuadros del HUD que se mueven y cambian de tamaño con el dedo (o el ratón).
// - Asa ✥ arriba a la izquierda de cada recuadro: arrastrarla lo lleva a cualquier sitio de la pantalla.
// - Esquina ◢ abajo a la derecha: arrastrarla lo hace más grande o más pequeño (de 0,5× a 2×).
// - Dos toques seguidos en el asa: vuelve a su sitio y tamaño de siempre.
// Se recuerda en este navegador, aparte para PC, móvil en vertical y móvil en horizontal (en fracciones de la
// pantalla, así vale aunque cambie el tamaño de la ventana).
const KEY = 'rodillo3d.boxlayout';

export function initBoxDrag(boxes) {
  let all = {};
  try { all = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { all = {}; }
  const mode = () => (document.documentElement.classList.contains('m') ? 'm' : 'pc') + (innerWidth > innerHeight ? 'H' : 'V');
  const save = () => localStorage.setItem(KEY, JSON.stringify(all));
  const st = (box) => (all[mode()] ||= {})[box.dataset.min];

  function apply(box) {
    const s = st(box);
    const css = box.style;
    if (!s) { for (const k of ['position', 'left', 'top', 'right', 'bottom', 'width', 'transform', 'transformOrigin', 'margin', 'zIndex']) css[k] = ''; box.classList.remove('moved'); return; }
    box.classList.add('moved');
    css.position = 'fixed'; css.right = css.bottom = 'auto'; css.margin = '0'; css.zIndex = '8';
    css.width = s.w ? Math.min(s.w, innerWidth - 8) + 'px' : '';
    css.transformOrigin = '0 0'; css.transform = `scale(${s.s || 1})`;
    const r = box.getBoundingClientRect();
    // que no se salga de la pantalla (al menos 40 px a la vista)
    const x = Math.max(40 - r.width, Math.min(innerWidth - 40, s.x * innerWidth));
    const y = Math.max(0, Math.min(innerHeight - 40, s.y * innerHeight));
    css.left = x + 'px'; css.top = y + 'px';
  }
  // pasa el recuadro a «suelto» (fixed) en el mismo sitio en que está ahora
  function detach(box) {
    const s = st(box);
    if (s) return s;
    const r = box.getBoundingClientRect();
    const n = { x: r.left / innerWidth, y: r.top / innerHeight, w: Math.round(r.width), s: 1 };
    all[mode()][box.dataset.min] = n;
    apply(box);
    return n;
  }

  function drag(handle, box, onMove) {
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const s0 = { ...detach(box) }, x0 = e.clientX, y0 = e.clientY, r0 = box.getBoundingClientRect();
      handle.setPointerCapture(e.pointerId);
      box.classList.add('dragging');
      const move = (ev) => { onMove(st(box), s0, ev.clientX - x0, ev.clientY - y0, r0); apply(box); };
      const up = () => {
        handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up);
        box.classList.remove('dragging'); save();
      };
      handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
    });
  }

  for (const box of boxes) {
    const grip = document.createElement('button');
    grip.type = 'button'; grip.className = 'boxgrip'; grip.textContent = '✥';
    grip.title = 'Arrastra para mover ' + box.dataset.min + ' (dos toques: a su sitio)';
    const size = document.createElement('button');
    size.type = 'button'; size.className = 'boxsize'; size.title = 'Arrastra para cambiar el tamaño';
    box.append(grip, size);
    drag(grip, box, (s, s0, dx, dy) => { s.x = s0.x + dx / innerWidth; s.y = s0.y + dy / innerHeight; });
    drag(size, box, (s, s0, dx, dy, r0) => { s.s = Math.max(0.5, Math.min(2, s0.s * (1 + (dx + dy) / (r0.width + r0.height)))); });
    let last = 0;
    grip.addEventListener('pointerup', () => {
      const now = Date.now();
      if (now - last < 350) { delete all[mode()][box.dataset.min]; save(); apply(box); }
      last = now;
    });
    grip.addEventListener('click', (e) => e.stopPropagation());
    size.addEventListener('click', (e) => e.stopPropagation());
    apply(box);
  }
  const reapply = () => { for (const b of boxes) apply(b); };
  addEventListener('resize', reapply);
  addEventListener('orientationchange', () => setTimeout(reapply, 300));
  return { reapply, reset() { all[mode()] = {}; save(); reapply(); } };
}

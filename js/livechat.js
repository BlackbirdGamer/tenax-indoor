// TENAX › Live · «Mensajes de tus directos»: lo que te escribieron en el chat mientras rodabas (texto, stickers y
// ánimos), por salida y con su hora. Solo tú puedes leerlos todos, borrar o apagar el chat (con la clave de tu canal).
import { stickerUrl, CHEERS } from '../directo/chat.js?v=1';

const hms = (ts) => new Date(ts).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const day = (ts) => new Date(ts).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }) + ', ' + new Date(ts).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// url(): dirección /live/chat/<canal>/<clave> del puente, o '' si no hay puente
export function initLiveChat({ $, url, toast = () => {}, confirmFn = (t) => window.confirm(t) }) {
  const box = $('lc-list');
  if (!box) return { refresh() {} };
  let busy = false;
  const call = async (body) => {
    const u = url();
    if (!u) throw new Error('el directo no está disponible');
    const r = await fetch(u, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'error ' + r.status);
    return j;
  };
  const draw = (j) => {
    $('lc-on').checked = !j.off;
    box.textContent = '';
    const n = j.sessions.reduce((a, s) => a + s.items.length, 0);
    $('lc-state').textContent = n ? `${n} mensaje${n === 1 ? '' : 's'} en ${j.sessions.length} salida${j.sessions.length === 1 ? '' : 's'}.` : 'Todavía no tienes mensajes. Cuando alguien te escriba en tu directo, aparecerán aquí.';
    for (const s of j.sessions) {
      const sec = el('section', 'lc-ses');
      const h = el('header');
      h.append(el('b', '', 'Salida del ' + day(s.start)), el('span', '', `${s.items.length} mensaje${s.items.length === 1 ? '' : 's'}`));
      const del = el('button', 'lc-del', 'Borrar esta salida'); del.type = 'button';
      del.onclick = () => { if (confirmFn('¿Borrar todos los mensajes de esta salida? No se puede deshacer.')) run({ clear: s.start }); };
      h.append(del);
      // Dos chats: lo que te escribieron a ti y la charla entre espectadores (esa no te avisa en el reloj)
      const ul = el('ul'), ul2 = el('ul');
      for (const m of s.items) {
        const li = el('li');
        li.append(el('time', '', hms(m.ts)), el('b', '', m.name || 'Anónimo'));
        const st = m.st ? stickerUrl(m.st, 'directo/stickers/') : '';
        if (st) { const im = new Image(); im.src = st; im.alt = 'sticker'; im.loading = 'lazy'; li.append(im); }
        else li.append(el('span', '', m.text != null ? m.text : '💪 ' + (CHEERS[m.k] || CHEERS[0])));
        const x = el('button', 'lc-x', '✕'); x.type = 'button'; x.title = 'Borrar este mensaje'; x.setAttribute('aria-label', 'Borrar este mensaje');
        x.onclick = () => run({ del: m.i });
        li.append(x);
        (m.g ? ul2 : ul).append(li);
      }
      sec.append(h);
      if (ul.children.length) sec.append(el('p', 'lc-room', '💌 Para ti · ' + ul.children.length), ul);
      if (ul2.children.length) {
        const d = el('details', 'lc-g'); d.append(el('summary', '', '👥 Charla entre espectadores · ' + ul2.children.length), ul2);
        if (!ul.children.length) d.open = true;
        sec.append(d);
      }
      box.append(sec);
    }
  };
  const run = async (body) => {
    if (busy) return;
    busy = true;
    if (!body) $('lc-state').textContent = 'Cargando tus mensajes…';
    try { draw(await call(body)); } catch (e) { $('lc-state').textContent = 'No se pudieron cargar los mensajes: ' + e.message; }
    busy = false;
  };
  $('lc-load').onclick = () => run();
  $('lc-on').onchange = (e) => { run({ off: !e.target.checked }).then(() => toast(e.target.checked ? 'Chat de tu directo encendido' : 'Chat de tu directo apagado', 2200)); };
  $('lc-clear').onclick = () => { if (confirmFn('¿Limpiar los dos chats de tu canal? Se borran todos los mensajes, los tuyos y los de los espectadores, de todas tus salidas. No se puede deshacer.')) run({ all: true }).then(() => toast('Chats limpios', 2200)); };
  return { refresh: () => run() };
}

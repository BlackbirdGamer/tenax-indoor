// TENAX Live · chat del directo. Cualquier espectador pone el nombre que quiera (sin registro) y escribe o manda un
// sticker; lo ven al instante todos los que están en el directo y queda guardado para el ciclista (puente: chat.js).
// Stickers: lista cerrada (nada de buscadores). Dibujos de Noto Emoji (Google, Apache 2.0) y los «tx-» de TENAX.
export const STICKERS = 'tx-vamos tx-a-tope tx-dale-gas tx-maquina tx-ya-es-tuyo tx-animo fuerza aplauso manos-arriba bien te-quiero puno puno-alto gracias trato corazon-manos sonrisa risa carcajada enamorado alucinado gafas fiesta sorpresa grito calor frio lloro sudor cabeza-explota dormido babas loco pensando saludo ojitos diablillo corazon corazon-verde corazon-naranja fuego estrella estrella-brillo rayo explosion cien brillos ciclista ciclista-monte bici meta copa oro medalla cohete diana crono corona confeti megafono tortuga conejo caracol unicornio leon toro cabra perezoso montana lluvia sol viento ventolera arcoiris platano cerveza cafe pizza refresco chocolate'.split(' ');
const OK_ST = new Set(STICKERS);
export const stickerUrl = (id, base = 'stickers/') => (OK_ST.has(id) ? `${base}${id}.svg` : '');
export const CHEERS = ['¡Ánimo!', '¡Suerte!', '¡Ya lo tienes!', '¡Qué animal!', '¡Increíble!', '¡Tiempazo!', '¡Vas bien!', '¡Vamos!', '¡A tope!', '¡Disfruta!'];
const NAME_KEY = 'tenax.live.name';
const hms = (ts) => { // los mensajes de otros días llevan también la fecha (se quedan en el canal hasta que el dueño los limpia)
  const d = new Date(ts), t = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? t : d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) + ' · ' + t;
};

// send(obj): manda al puente y devuelve false si no hay conexión. demo(): true en la demostración (no hay servidor).
export function initChat({ $, send, demo = () => false }) {
  const list = $('chat-list'), panel = $('chat'), btn = $('chat-btn'), badge = $('chat-n');
  let unread = 0, off = false, coolT = null;
  // Dos chats: 'r' = para el ciclista (le puede saltar en el móvil y el reloj) · 'v' = charla entre espectadores (no le avisa)
  let room = 'r';
  const un = { r: 0, v: 0 };
  const TXT = {
    r: { sub: (w) => `<b>🔔 Chat para ${w}.</b> Lo que escribas aquí <b>le llega a él</b>: puede saltarle en el reloj mientras rueda y lo leerá todo al terminar. Úsalo para animarle.`, empty: 'Todavía no hay mensajes. ¡Sé el primero en animar!', ph: 'Escríbele un mensaje…',
      tip: '💌 <b>Déjale un mensaje de ánimo.</b> Al terminar su carrera o entrenamiento los leerá todos.' },
    v: { sub: (w) => `<b>🔕 Chat silenciado para ${w}.</b> Aquí habláis <b>entre los que veis el directo</b>, todo lo que queráis: a él no le salta ningún aviso.`, empty: 'Nadie ha escrito aún. Comenta el directo con los demás.', ph: 'Escribe a los demás…',
      tip: '' },
  };
  const count = (r) => list.querySelectorAll(r === 'v' ? 'li.g' : 'li:not(.g)').length;
  const dots = () => { for (const r of ['r', 'v']) { const d = $('chat-tab-' + r).querySelector('i'); d.hidden = !un[r] || r === room; d.textContent = un[r] > 99 ? '99+' : un[r]; } };
  const setRoom = (r) => {
    room = r; panel.dataset.room = r; un[r] = 0;
    for (const x of ['r', 'v']) { $('chat-tab-' + x).classList.toggle('on', x === r); $('chat-tab-' + x).setAttribute('aria-selected', String(x === r)); }
    const who = ($('w-name')?.textContent || '').trim();
    $('chat-who').textContent = who || 'el ciclista';
    const esc = (t) => t.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
    $('chat-sub').innerHTML = TXT[r].sub(esc(who || 'el ciclista')); $('chat-sub').className = 'chat-sub ' + r; $('chat-tip').innerHTML = TXT[r].tip; $('chat-tip').hidden = !TXT[r].tip; $('chat-text').placeholder = TXT[r].ph;
    $('chat-anon').hidden = true; $('chat-name').classList.remove('warn');
    dots(); empty(); list.scrollTop = list.scrollHeight;
  };
  const seen = new Set();
  const getName = () => $('chat-name').value.replace(/\s+/g, ' ').trim().slice(0, 16);
  try { $('chat-name').value = localStorage.getItem(NAME_KEY) || ''; } catch { /* sin almacenamiento */ }
  $('cheer-name')?.addEventListener('change', () => { $('chat-name').value = $('cheer-name').value.trim().slice(0, 16); });
  $('chat-name').addEventListener('change', () => { try { localStorage.setItem(NAME_KEY, getName()); } catch { /* nada */ } if ($('cheer-name')) $('cheer-name').value = getName(); });

  const body = (m) => {
    const el = document.createElement('span');
    const url = m.st ? stickerUrl(m.st) : '';
    if (url) { const im = new Image(); im.src = url; im.alt = 'sticker'; im.className = 'chat-st'; im.loading = 'lazy'; el.append(im); }
    else el.textContent = m.text != null ? m.text : m.k != null ? '💪 ' + (CHEERS[m.k] || CHEERS[0]) : '';
    return el;
  };
  const row = (m) => {
    const li = document.createElement('li');
    if (m.i != null) li.dataset.i = m.i;
    if (m.g) li.className = 'g';
    const h = document.createElement('div'); h.className = 'chat-h';
    const b = document.createElement('b'); b.textContent = m.name || 'Anónimo';
    const t = document.createElement('time'); t.textContent = hms(m.ts || Date.now());
    h.append(b, t); li.append(h, body(m));
    return li;
  };
  const empty = () => { $('chat-empty').textContent = TXT[room].empty; $('chat-empty').hidden = count(room) > 0 || off; };
  const add = (m, quiet) => {
    if (m.i != null) { if (seen.has(m.i)) return; seen.add(m.i); }
    const stick = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    list.append(row(m));
    while (list.children.length > 200) list.firstChild.remove();
    if (stick || quiet) list.scrollTop = list.scrollHeight;
    empty();
    if (quiet) return;
    if (panel.hidden) { unread++; badge.textContent = unread > 99 ? '99+' : unread; badge.hidden = false; bubble(m); }
    if (panel.hidden || (m.g ? 'v' : 'r') !== room) { un[m.g ? 'v' : 'r']++; dots(); }
  };
  // Con el chat cerrado, cada mensaje pasa un momento por encima del mapa (lo ven todos)
  const bubble = (m) => {
    const fx = $('cheer-fx'), d = document.createElement('div');
    const b = document.createElement('b'); b.textContent = (m.name || 'Anónimo') + ': ';
    d.append(b, body(m));
    fx.append(d);
    setTimeout(() => d.remove(), 4600);
    while (fx.children.length > 3) fx.firstChild.remove();
  };
  const setOff = (v) => {
    off = !!v;
    $('chat-off').hidden = !off; $('chat-form').hidden = off; $('chat-tray').hidden = true;
    empty();
  };
  const cool = (s) => { // espera entre mensajes (el puente admite uno cada 3 s)
    const b = $('chat-send'); let n = s; b.disabled = true; $('chat-stk').disabled = true;
    clearInterval(coolT);
    coolT = setInterval(() => { if (--n <= 0) { clearInterval(coolT); b.disabled = false; $('chat-stk').disabled = false; } }, 1000);
  };
  const note = (t) => { const n = $('chat-note'); n.textContent = t; n.hidden = !t; if (t) setTimeout(() => { if (n.textContent === t) n.hidden = true; }, 4000); };
  // Sin nombre: primero un aviso en rojo; si vuelve a pulsar enviar, sale como anónimo (solo se avisa una vez)
  let anonOk = false;
  const anon = (on) => { $('chat-anon').hidden = !on; $('chat-name').classList.toggle('warn', on); };
  $('chat-name').addEventListener('input', () => { if (getName()) anon(false); });
  const post = (what) => {
    if ($('chat-send').disabled) return false;
    const name = getName();
    if (!name && !anonOk && room === 'r') { anonOk = true; anon(true); $('chat-tray').hidden = true; return false; }
    if (room === 'v') what = { ...what, to: 'v' };
    anon(false);
    try { localStorage.setItem(NAME_KEY, name); } catch { /* nada */ }
    if (demo()) add({ name: name || 'Tú', ts: Date.now(), ...what, ...(what.to ? { g: 1 } : {}) });
    else if (!send({ t: 'chat', name, ...what })) { note('Sin conexión: espera un momento y prueba otra vez.'); return false; }
    cool(3);
    return true;
  };
  $('chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('chat-text').value.replace(/\s+/g, ' ').trim().slice(0, 140);
    if (text && post({ text })) $('chat-text').value = '';
  });
  // Bandeja de stickers: se dibuja la primera vez que se abre (las imágenes no se bajan hasta entonces)
  $('chat-stk').onclick = () => {
    const tray = $('chat-tray');
    if (!tray.children.length) for (const id of STICKERS) { const b = document.createElement('button'); b.type = 'button'; b.dataset.st = id; const im = new Image(); im.src = stickerUrl(id); im.alt = id.replace(/^tx-/, '').replace(/-/g, ' '); im.loading = 'lazy'; b.append(im); tray.append(b); }
    tray.hidden = !tray.hidden;
  };
  $('chat-tray').onclick = (e) => { const id = e.target.closest('button[data-st]')?.dataset.st; if (id && post({ st: id })) $('chat-tray').hidden = true; };
  const openPanel = (on) => {
    panel.hidden = !on; btn.setAttribute('aria-expanded', String(on));
    if (on) { unread = 0; badge.hidden = true; setRoom(room); }
  };
  btn.onclick = () => openPanel(panel.hidden);
  $('chat-x').onclick = () => openPanel(false);
  $('chat-tab-r').onclick = () => setRoom('r');
  $('chat-tab-v').onclick = () => setRoom('v');
  setRoom('r');

  return {
    // mensajes del puente
    log(m) { list.textContent = ''; seen.clear(); setOff(m.off); for (const it of m.items || []) add(it, true); empty(); },
    msg(m) { add(m); },
    cheer(m) { add({ i: m.i, ts: m.ts || Date.now(), name: m.name, k: m.k }, panel.hidden ? true : false); }, // la burbuja del ánimo ya la pone el directo
    no(m) { note(m.why === 'fast' ? 'Vas muy rápido: espera unos segundos.' : m.why === 'off' ? 'El chat de este directo está apagado.' : m.why === 'full' ? 'El chat de esta salida está lleno.' : 'Ese mensaje no se puede enviar (sin enlaces, por favor).'); if (m.why === 'off') setOff(true); },
    mod(m) {
      if (m.del != null) list.querySelector(`li[data-i="${+m.del}"]`)?.remove();
      if (m.clear != null || m.all) { list.textContent = ''; seen.clear(); }
      if (typeof m.off === 'boolean') setOff(m.off);
      empty();
    },
    show(on) { if (!on) openPanel(false); },
    reset() { list.textContent = ''; seen.clear(); unread = 0; un.r = un.v = 0; badge.hidden = true; setOff(false); setRoom('r'); },
  };
}

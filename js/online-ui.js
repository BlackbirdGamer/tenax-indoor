// Online en la pantalla «Entrenar en ruta»: el interruptor con el apodo, «Ahora online» (rutas con gente),
// «N online» en cada tarjeta de ruta y las salidas en grupo (quedar a una hora en una ruta).
import { loadOnline, saveOnline, roomOf, rememberRoom, knownRooms, fixedRoom } from './online.js?v=215';
import { loadCfg, countryName } from './compe.js?v=215';
import { flagImg } from './flags.js?v=215';

const OPEN_BEFORE = 15 * 60e3, OPEN_AFTER = 60 * 60e3; // se puede «Entrar» desde 15 min antes hasta 1 h después de la hora

export function initOnlineUI({ $, esc, toast, bridge, lobby, samples, planets, getRoute, getKey, pickRoute, defaultName }) {
  const cfg = loadOnline();
  let pending = null;   // salida en grupo a la que se va a entrar con «Empezar a pedalear»
  let warned = new Set();
  const fileOf = (key) => (key?.[0] === 's' ? samples[Number(key.slice(1))]?.file : null);
  const where = () => roomOf(getRoute(), getKey(), fileOf(getKey()));

  // sala → tarjeta de ruta que este aparato puede abrir
  function cardOf(r) {
    for (let i = 0; i < samples.length; i++) if (fixedRoom('s:' + samples[i].file.replace(/^.*\//, '')) === r.key) return { key: 's' + i, name: samples[i].label };
    for (const p of planets) if (fixedRoom('p:' + p.id) === r.key) return { key: 'p' + p.id, name: p.name };
    const kn = knownRooms();
    for (const k of Object.keys(kn)) if (kn[k] === r.key) { const el = document.querySelector(`#mine-list .rcard[data-key="${CSS.escape(k)}"] b`); if (el) return { key: k, name: el.textContent }; }
    if (/^w\d{1,15}$/.test(r.src || '') && fixedRoom('w:' + r.src.slice(1)) === r.key) return { key: r.src, name: r.name || 'Ruta del mundo' };
    return null;
  }
  const roomOfCard = (key) => {
    if (key[0] === 's') { const f = fileOf(key); return f ? fixedRoom('s:' + f.replace(/^.*\//, '')) : null; }
    if (key[0] === 'p') return fixedRoom('p:' + key.slice(1));
    if (key[0] === 'w') return fixedRoom('w:' + key.slice(1));
    return knownRooms()[key] || null;
  };
  const when = (at) => {
    const d = new Date(at), now = new Date(lobby.now), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(d) - day(now)) / 86400e3);
    const hm = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    return (diff === 0 ? 'Hoy' : diff === 1 ? 'Mañana' : d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })) + ', ' + hm;
  };
  const left = (ms) => { const m = Math.max(0, Math.round(ms / 60e3)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };

  function meetHtml(m, card) {
    const mine = lobby.joined()[m.id], now = lobby.now, open = now > m.at - OPEN_BEFORE && now < m.at + OPEN_AFTER;
    const state = now >= m.at ? `<b class="on-live">En marcha desde hace ${left(now - m.at)}</b>` : open ? `<b class="on-live">Sale en ${left(m.at - now)}</b>` : `<b>${esc(when(m.at))}</b>`;
    return `<div class="on-meet" data-meet="${esc(m.id)}"><span>${state}<small>${esc(card.name)} · ${m.n} apuntado${m.n === 1 ? '' : 's'} · la creó ${esc(m.by)}</small></span>` +
      `<span class="on-acts">${open ? '<button class="go" data-ma="enter">Entrar</button>' : ''}` +
      (mine?.own ? '<button class="ghost" data-ma="del">Borrar</button>' : mine ? '<button class="ghost" data-ma="leave">Apuntado ✓</button>' : open ? '' : '<button class="ghost" data-ma="join">Apuntarme</button>') + '</span></div>';
  }

  function render() {
    const d = lobby.data, ok = bridge.configured;
    $('on-card').hidden = !ok;
    if (!ok) return;
    $('on-toggle').checked = !!cfg.on;
    $('on-name-f').hidden = !cfg.on;
    $('on-what').hidden = !!cfg.on; // ya activado, la explicación sobra (en el móvil deja sitio a las rutas)
    if (document.activeElement !== $('on-name')) $('on-name').value = cfg.name || '';
    const cc = loadCfg().country;
    $('on-who').innerHTML = cfg.on ? `Te verán como ${cc ? flagImg(cc) + ' ' : ''}<b>${esc(cfg.name || '…')}</b>${cc ? ` (${esc(countryName(cc))}; el país se cambia abajo, en «Carrera y grupeta»)` : ''}.` : '';
    $('on-total').textContent = lobby.error ? 'sin conexión con el puente' : d.total ? `${d.total} ciclista${d.total === 1 ? '' : 's'} ahora` : 'nadie ahora mismo';
    $('on-total').classList.toggle('some', !!d.total && !lobby.error);
    const rooms = d.rooms.map((r) => ({ r, card: cardOf(r) })).filter((x) => x.card);
    $('on-now').innerHTML = rooms.length
      ? rooms.map(({ r, card }) => `<button type="button" class="on-room" data-key="${esc(card.key)}"><i></i><b>${r.n}</b> ${esc(card.name)}</button>`).join('')
      : `<p class="small mut">${d.total ? 'Hay gente online, pero en rutas que no tienes (sus propios tracks).' : 'Ahora no hay nadie pedaleando online.'} Programa una salida en grupo en la ruta que elijas y queda con más gente a una hora.</p>`;
    const meets = d.meets.map((m) => ({ m, card: cardOf({ key: m.room, src: m.src, name: m.name }) })).filter((x) => x.card && lobby.now < x.m.at + OPEN_AFTER);
    $('on-meets').innerHTML = meets.length ? '<h4 class="rl-head">Próximas salidas en grupo</h4>' + meets.map(({ m, card }) => meetHtml(m, card)).join('') : '';
    // aviso (una vez) de una salida a la que te apuntaste y que está a punto de empezar
    const mine = lobby.joined();
    for (const { m, card } of meets) {
      if (mine[m.id] && !warned.has(m.id) && lobby.now > m.at - OPEN_BEFORE && lobby.now < m.at) { warned.add(m.id); toast(`Tu salida en grupo en «${card.name}» empieza en ${left(m.at - lobby.now)}`, 9000); }
    }
    badges();
    routeBox();
  }

  // «N online» en las tarjetas de ruta
  function badges() {
    const n = new Map(lobby.data.rooms.map((r) => [r.key, r.n]));
    for (const c of document.querySelectorAll('#pg-route .rcard')) {
      const k = n.get(roomOfCard(c.dataset.key)) || 0;
      let b = c.querySelector('.on-badge');
      if (!k) { b?.remove(); continue; }
      if (!b) { b = document.createElement('span'); b.className = 'on-badge'; c.querySelector('span:not(.ico)')?.querySelector('b')?.append(b); }
      if (b.textContent !== `${k} online`) b.textContent = `${k} online`;
    }
  }
  // En la ruta elegida: cuántos hay y programar una salida
  function routeBox() {
    const route = getRoute(), box = $('on-route');
    box.hidden = !bridge.configured || !route || $('route-detail').hidden || $('btn-start').disabled;
    if (box.hidden) return;
    const w = where();
    rememberRoom(getKey(), w.room);
    const n = lobby.count(w.room);
    if (pending && pending.room !== w.room) pending = null;
    $('on-route-n').innerHTML = pending
      ? `<i class="dot"></i><b>Salida en grupo${lobby.now < pending.at ? ` · sale en ${left(pending.at - lobby.now)}` : ' en marcha'}</b>. Pulsa «Empezar a pedalear»: ${lobby.now < pending.at ? 'esperaréis juntos en la salida y arrancáis todos a la vez.' : 'entras con los que ya están rodando.'}`
      : n ? `<i class="dot"></i><b>${n} online</b> ahora en esta ruta${cfg.on ? ': al empezar los verás.' : '. Activa «Rodar online» arriba para verlos.'}`
        : `<i class="dot off"></i>Nadie online ahora en esta ruta${cfg.on ? '. Si alguien entra mientras pedaleas, lo verás aparecer.' : '.'}`;
    $('on-meet-new').hidden = !!pending;
    const here = lobby.data.meets.filter((m) => m.room === w.room && lobby.now < m.at + OPEN_AFTER);
    $('on-route-meets').innerHTML = here.map((m) => meetHtml(m, { name: route.name })).join('');
  }

  async function refresh(force) { await lobby.refresh(force); render(); }

  // ---------- Controles ----------
  function setOn(on) {
    if (on) {
      const name = ($('on-name').value || cfg.name || defaultName() || '').trim().slice(0, 24);
      cfg.name = name;
      if (name.length < 2) { cfg.on = true; saveOnline({ ...cfg, on: false }); render(); $('on-name').focus(); toast('Escribe el apodo con el que te verán los demás'); return; }
    }
    cfg.on = on; saveOnline(cfg); render();
  }
  $('on-toggle').addEventListener('change', (e) => setOn(e.target.checked));
  $('on-name').addEventListener('input', (e) => { cfg.name = e.target.value.replace(/[<>]/g, '').trim().slice(0, 24); saveOnline({ ...cfg, on: cfg.on && cfg.name.length >= 2 }); });
  $('on-name').addEventListener('change', render);
  $('on-now').addEventListener('click', (e) => { const b = e.target.closest('.on-room'); if (!b) return; pickRoute(b.dataset.key); $('route-detail').scrollIntoView({ behavior: 'smooth', block: 'start' }); });

  async function meetAction(e) {
    const b = e.target.closest('[data-ma]');
    if (!b) return;
    const m = lobby.data.meets.find((x) => x.id === b.closest('[data-meet]').dataset.meet);
    if (!m) return;
    b.disabled = true;
    try {
      if (b.dataset.ma === 'join') { await lobby.joinMeet(m); toast(`Apuntado. ${when(m.at)}: abre la app unos minutos antes y pulsa «Entrar».`, 8000); }
      else if (b.dataset.ma === 'leave') await lobby.joinMeet(m, true);
      else if (b.dataset.ma === 'del') { if (confirm('¿Borrar esta salida en grupo? Los apuntados dejarán de verla.')) await lobby.deleteMeet(m); }
      else if (b.dataset.ma === 'enter') {
        const card = cardOf({ key: m.room, src: m.src, name: m.name });
        if (!card) return toast('No tienes esa ruta en este aparato');
        if (!lobby.joined()[m.id]) { try { await lobby.joinMeet(m); } catch { /* se entra igual */ } }
        if (!cfg.on) setOn(true);
        if (!cfg.on || cfg.name.length < 2) return;
        pending = m;
        await pickRoute(card.key);
        routeBox();
        $('route-detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    } catch (err) { toast(err.message || String(err), 7000); }
    render();
  }
  $('on-meets').addEventListener('click', meetAction);
  $('on-route-meets').addEventListener('click', meetAction);

  const pad = (x) => String(x).padStart(2, '0');
  const local = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  $('on-meet-new').onclick = () => {
    const f = $('on-meet-form');
    f.hidden = !f.hidden;
    if (f.hidden) return;
    const t = Date.now();
    $('on-meet-at').min = local(t + 6 * 60e3); $('on-meet-at').max = local(t + 14 * 86400e3 - 60e3);
    $('on-meet-at').value = local(Math.ceil((t + 30 * 60e3) / 1800e3) * 1800e3); // la próxima media hora en punto que deje al menos 30 min
  };
  $('on-meet-ok').onclick = async () => {
    const route = getRoute(), at = new Date($('on-meet-at').value).getTime();
    if (!route || !Number.isFinite(at)) return toast('Elige el día y la hora');
    if (!cfg.name || cfg.name.length < 2) { if (!cfg.on) setOn(true); if (cfg.name.length < 2) return; }
    const w = where();
    $('on-meet-ok').disabled = true;
    try {
      // la hora elegida es la de este aparato: se pasa a la del puente por si su reloj va distinto
      const m = await lobby.createMeet({ room: w.room, src: w.src, name: w.src ? route.name : '', total: route.total, at: at + lobby.offset, by: cfg.name });
      $('on-meet-form').hidden = true;
      toast(`Salida creada: ${when(m.at)}. ${w.src ? 'La ve cualquiera en «Entrenar en ruta».' : 'Solo la verá quien tenga este mismo track: pásaselo a tu gente.'}`, 9000);
    } catch (err) { toast(err.message || String(err), 8000); }
    $('on-meet-ok').disabled = false;
    render();
  };

  // Las listas de rutas se vuelven a pintar a menudo: las etiquetas «N online» se reponen solas
  const mo = new MutationObserver(() => { clearTimeout(mo.t); mo.t = setTimeout(badges, 60); });
  for (const id of ['tab-app', 'mine-list', 'wr-list']) mo.observe($(id), { childList: true });
  // Con la pantalla de rutas a la vista se consulta cada 30 s (el puente responde de memoria: no gasta)
  setInterval(() => { if (!$('pg-route').hidden && !$('setup').hidden && document.visibilityState === 'visible') refresh(); }, 30000);
  render();

  return {
    cfg, refresh, render, routeBox,
    // Al empezar a pedalear: la salida en grupo elegida para esta ruta (y se olvida)
    takeMeet(room) { const m = pending && pending.room === room && lobby.now < pending.at + OPEN_AFTER ? pending : null; pending = null; return m; },
  };
}

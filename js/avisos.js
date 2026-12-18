// TENAX › Live · «Mensajes en tu móvil y en tu reloj»: avisos (Web Push) con cada mensaje del chat de tu directo.
// El móvil los enseña aunque la app esté cerrada y el reloj que repite las notificaciones del móvil los muestra al
// momento. En iPhone solo funciona con TENAX añadida a la pantalla de inicio (iOS 16.4 o posterior). Puente: avisos.js.
const LS = 'tenax.push'; // { ch, key }: canal y clave del servidor con los que se activaron en este aparato
const read = () => { try { return JSON.parse(localStorage.getItem(LS) || 'null'); } catch { return null; } };
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// base(): dirección del puente ('' si no hay) · identity(): { id, key } del canal
export function initAvisos({ $, base, identity, toast = () => {} }) {
  if (!$('live-push')) return { refresh() {} };
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  let reg = null, key = '', busy = false;
  const url = () => { const me = identity(); return `${base()}/live/notify/${me.id}/${me.key}`; };
  const post = async (body) => {
    const r = await fetch(url(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok && !j.sent) throw new Error(j.error || 'error ' + r.status);
    return j;
  };
  const say = (t, bad) => { const s = $('lp-state'); s.textContent = t; s.classList.toggle('lp-bad', !!bad); };
  const show = (on) => { $('lp-on').hidden = on; $('lp-test').hidden = !on; $('lp-off').hidden = !on; };
  const sameKey = (sub) => { try { return b64u(sub.options.applicationServerKey) === key; } catch { return true; } };
  const save = async (sub) => { await post({ sub: sub.toJSON() }); localStorage.setItem(LS, JSON.stringify({ ch: identity().id, key })); };

  // Deja listo lo que hace falta ANTES de que pulses (el permiso solo se puede pedir justo al pulsar)
  async function prepare() {
    if (!reg) { await navigator.serviceWorker.register('sw.js'); reg = await navigator.serviceWorker.ready; }
    if (!key) { const j = await (await fetch(`${base()}/live/notify/key`, { cache: 'no-store' })).json(); key = j.key || ''; }
    if (!key) throw new Error('el servidor del directo no responde');
  }
  async function refresh() {
    $('lp-ios').hidden = true; $('lp-acc').hidden = true;
    if (!base()) { show(false); $('lp-on').hidden = true; return say('El directo no está disponible ahora mismo.'); }
    if (!supported) {
      show(false); $('lp-on').hidden = true;
      if (ios && !standalone) { $('lp-ios').hidden = false; return say('En iPhone y iPad los avisos solo funcionan con TENAX instalada en la pantalla de inicio. Sigue estos pasos:'); }
      return say(ios ? 'Tu iPhone necesita iOS 16.4 o posterior para recibir avisos de una app web.' : 'Este navegador no admite avisos. Prueba con Chrome, Edge o Firefox.', true);
    }
    if (ios && !localStorage.getItem('tenax.account')) $('lp-acc').hidden = false;
    try {
      await prepare();
      let sub = await reg.pushManager.getSubscription();
      const had = read();
      if (Notification.permission === 'denied') { show(false); return say('Tienes bloqueadas las notificaciones de TENAX. Actívalas en los ajustes del móvil (Notificaciones › TENAX) y vuelve aquí.', true); }
      if (had && Notification.permission === 'granted') { // activados: se repara solo si se perdió la suscripción, cambió la clave o cambió tu canal
        if (sub && !sameKey(sub)) { await sub.unsubscribe().catch(() => {}); sub = null; }
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(key) });
        if (had.ch !== identity().id || had.key !== key || !(await (await fetch(url(), { cache: 'no-store' })).json()).n) await save(sub);
        show(true);
        return say('✅ Avisos activados en este aparato. Cada mensaje o sticker de tu directo te llegará como notificación.');
      }
      show(false);
      say('Los avisos están desactivados en este aparato.');
    } catch (e) { show(false); say('No se pudieron preparar los avisos: ' + e.message, true); }
  }
  async function test(quiet) {
    try {
      const j = await post({ test: 1 });
      if (j.ok) say('✅ Aviso de prueba enviado. Debe saltar en el móvil en unos segundos (y en el reloj, si repite las notificaciones). Si no lo ves, mira los pasos de abajo.');
      else say('El servicio de notificaciones no aceptó el aviso (' + (j.sent || []).map((x) => [x.status || x.error, x.why].filter(Boolean).join(' ')).join(', ') + '). Desactiva y vuelve a activar los avisos.', true);
    } catch (e) { if (!quiet) say('No se pudo enviar la prueba: ' + e.message, true); }
  }
  $('lp-on').onclick = async () => {
    if (busy) return; busy = true;
    try {
      if (!reg || !key) { say('Preparando… pulsa otra vez en un segundo.'); await prepare(); busy = false; return; }
      let sub = await reg.pushManager.getSubscription();
      if (sub && !sameKey(sub)) { await sub.unsubscribe().catch(() => {}); sub = null; }
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(key) }); // aquí el móvil pregunta si permites las notificaciones
      await save(sub);
      show(true);
      toast('Avisos activados', 2200);
      await test();
    } catch (e) {
      say(Notification.permission === 'denied' ? 'No has permitido las notificaciones. Actívalas en los ajustes del móvil (Notificaciones › TENAX) y vuelve a pulsar.' : 'No se pudieron activar los avisos: ' + e.message, true);
    }
    busy = false;
  };
  $('lp-test').onclick = () => test();
  $('lp-off').onclick = async () => {
    try {
      const sub = reg && await reg.pushManager.getSubscription();
      if (sub) { await post({ unsub: sub.endpoint }).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
      localStorage.removeItem(LS);
      show(false); say('Avisos desactivados en este aparato.');
    } catch (e) { say('No se pudieron desactivar: ' + e.message, true); }
  };
  if (read() && supported) refresh(); // al abrir la app: si estaban activados, se comprueba que siguen vivos
  return { refresh };
}

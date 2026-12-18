// TENAX Indoor · service worker SOLO para los avisos (Web Push) de TENAX Live: enseña en el móvil cada mensaje del
// chat de tu directo aunque la app esté cerrada. No guarda nada en caché ni toca las descargas de la app (a
// propósito no hay «fetch»), así que no cambia cómo carga ni cómo se actualiza.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let n = null;
  try { n = e.data.json().notification; } catch { /* aviso sin texto legible: se enseña uno genérico (siempre hay que enseñar algo) */ }
  const title = (n && n.title) || 'TENAX Live';
  const body = (n && n.body) || 'Tienes un mensaje nuevo en tu directo.';
  e.waitUntil(self.registration.showNotification(title, { body, icon: 'img/icon-192.png', lang: 'es', data: { url: (n && n.navigate) || './?go=live' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './?go=live', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url.startsWith(self.registration.scope) && !c.url.includes('/directo/') && 'focus' in c) return c.focus();
    return self.clients.openWindow(url);
  }));
});

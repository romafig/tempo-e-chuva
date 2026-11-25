// Service worker do Tempo e Chuva: mostra as notificações de aviso de chuva e abre a página do lugar ao tocar.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: 'Aviso de chuva', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Aviso de chuva do INMET', {
    body: d.body || '', tag: d.tag, renotify: !!d.tag, icon: '/icone.svg', badge: '/icone.svg',
    data: { url: d.url || '/' }, requireInteraction: /Grande Perigo/.test(d.body || '')
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    for (const w of ws) if (w.url === url && 'focus' in w) return w.focus();
    return self.clients.openWindow(url);
  }));
});

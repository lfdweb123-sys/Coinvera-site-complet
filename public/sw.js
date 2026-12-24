// Service worker minimal de Coinvera : il rend le site installable (PWA) et ne met RIEN en cache.
// Aucune donnée de compte, de paiement ou de session n'est conservée par ce fichier ; toutes les requêtes passent par le réseau.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
// Notifications push (Firebase Cloud Messaging).
self.addEventListener('push', e => {
  let m = {}; try { m = e.data ? e.data.json() : {}; } catch {}
  const d = m.data || m;
  e.waitUntil(self.registration.showNotification(d.title || 'Coinvera', { body: d.body || '', icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: d.tag || undefined, data: { url: d.url || '/dashboard' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  let url = '/dashboard'; try { const x = new URL((e.notification.data && e.notification.data.url) || url, self.location.origin); if (x.origin === self.location.origin) url = x.href; } catch {}
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async l => {
    for (const c of l) { if ('focus' in c) { try { await c.navigate(url); return c.focus(); } catch {} } }
    return self.clients.openWindow(url);
  }));
});

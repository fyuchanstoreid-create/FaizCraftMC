self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('push', event => {
    let d = {};
    try { d = event.data.json().data || {}; } catch (e) {}
    event.waitUntil(self.registration.showNotification(d.title || 'FaizCraftMC', {
        body: d.body || 'Ada pembaruan di marketplace.',
        icon: d.image || '/favicon.png',
        badge: '/favicon.png',
        data: { url: d.url || '/' }
    }));
});

self.addEventListener('notificationclick', event => {
    event.notification.close();
    event.waitUntil(self.clients.openWindow(event.notification.data.url));
});

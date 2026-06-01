self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(clients.claim()));

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data.json(); } catch(e) {}

  const title = data.title || 'Входящий звонок';
  const options = {
    body: data.body || 'Входящий звонок',
    requireInteraction: true,
    vibrate: [400, 150, 400, 150, 400,  700,  400, 150, 400, 150, 400,  700,  400, 150, 400],
    tag: 'incoming-call',
    renotify: true,
    silent: false,
    data: data.data || {},
    actions: [
      { action: 'answer', title: '📲 Посмотреть' }
    ]
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();

  const callData = event.notification.data || {};
  const { from, room, video } = callData;
  const origin = self.location.origin;

  if (event.action === 'decline') {
    const tasks = [];
    if (room) {
      tasks.push(fetch(`/api/decline-call?room=${encodeURIComponent(room)}&source=sw-decline`).catch(() => {}));
    }
    tasks.push(
      clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
        for (const c of list) {
          if (c.url.startsWith(origin)) {
            c.postMessage({ type: 'call_declined_by_user', room });
          }
        }
      })
    );
    event.waitUntil(Promise.all(tasks));
    return;
  }

  // 'answer' или тап по телу уведомления
  const callUrl = (from && room)
    ? `${origin}/?from=${encodeURIComponent(from)}&room=${encodeURIComponent(room)}&video=${encodeURIComponent(video || '0')}`
    : `${origin}/`;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
      for (const client of clientList) {
        if (client.url.startsWith(origin)) {
          // Уже есть открытое окно — отправляем данные звонка и пробуем вывести на передний план
          if (from && room) {
            client.postMessage({ type: 'incoming_call', from, room, video });
          }
          return client.focus();
        }
      }
      // Нет открытых окон — открываем PWA
      return clients.openWindow(callUrl);
    })
  );
});

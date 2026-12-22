/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { precacheAndRoute } from 'workbox-precaching';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null } | string>;
};

self.skipWaiting();
clientsClaim();

// Precache static app shell assets for offline PWA resilience
precacheAndRoute(self.__WB_MANIFEST || []);

interface PushPayload {
  title?: string;
  body?: string;
  tag?: string;
  url?: string;
  appointmentId?: string;
}

// Receive background Web Push events even when the app / browser is completely closed
self.addEventListener('push', (event: PushEvent) => {
  let payload: PushPayload = {};
  try {
    payload = event.data ? (event.data.json() as PushPayload) : {};
  } catch {
    payload = {
      title: 'MülkPro',
      body: event.data?.text() || '',
    };
  }

  const title = payload.title || 'MülkPro';
  const options: NotificationOptions & { vibrate?: number[] } = {
    body: payload.body || '',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag || 'mulkpro-reminder',
    requireInteraction: true,
    vibrate: [200, 100, 200],
    data: {
      url: payload.url || '/?tab=calendar',
      appointmentId: payload.appointmentId,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// Focus existing app window or open directly to Calendar when user taps a notification
self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close();
  const data = (event.notification.data || {}) as { url?: string };
  const targetUrl =
    typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/?tab=calendar';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.postMessage({ type: 'OPEN_CALENDAR' });
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});

import { type PrecacheEntry, Serwist, type SerwistGlobalConfig } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

// The app shell and its assets come from the precache, so the app opens offline. Data lives in
// IndexedDB, so API calls are never cached here. `next dev` injects no precache list.
const precacheEntries = self.__SW_MANIFEST;
const serwist = new Serwist({
  precacheEntries,
  precacheOptions: precacheEntries && { navigateFallback: "/", navigateFallbackDenylist: [/^\/api\//] },
  skipWaiting: true,
  clientsClaim: true,
});

serwist.addEventListeners();

// Reminders: the server sends a title, a body and the ticket's URL. Train number, time and station only.
self.addEventListener("push", (event) => {
  const { title, body, url } = event.data?.json() ?? {};
  if (!title) return;
  event.waitUntil(self.registration.showNotification(title, { body, icon: "/icon-192.png", tag: url, data: { url } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url: string = event.notification.data?.url ?? "/";
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (!open) return void (await self.clients.openWindow(url));
      await open.focus();
      await open.navigate(url);
    })(),
  );
});

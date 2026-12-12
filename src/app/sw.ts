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

// Service worker mínimo: permite instalar la app. No guarda datos en caché (los registros siempre van en línea).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});

// Service worker: guarda una copia de la app (la página, el logo y la librería de Supabase) para que
// abra aunque no haya señal. Siempre intenta primero la versión de internet, así las actualizaciones
// llegan solas; si no hay respuesta en 4 segundos, usa la copia guardada.
// Los datos (ventas, producción, etc.) NO pasan por aquí: van directo a Supabase, y lo que no se
// pudo enviar lo guarda la propia app en su cola.
const CACHE = "mdp-app-v1";
const APP = ["./", "index.html", "logo-192.png", "icon.svg", "manifest.webmanifest",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(APP.map(u => c.add(new Request(u, { mode: u.startsWith("http") ? "no-cors" : "same-origin" })).catch(() => {})))));
  self.skipWaiting();
});
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  const propio = url.origin === self.location.origin;
  if (!propio && url.href !== APP[APP.length - 1]) return;     // Supabase y todo lo demás: directo a internet
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const red = fetch(req).then(r => { if (r.ok || r.type === "opaque") c.put(req.mode === "navigate" ? "index.html" : req, r.clone()); return r; });
    const copia = () => c.match(req.mode === "navigate" ? "index.html" : req, { ignoreSearch: true });
    const plazo = new Promise(ok => setTimeout(ok, 4000));
    const primera = await Promise.race([red.catch(() => null), plazo]);
    if (primera) return primera;
    return (await copia()) || red;            // sin copia guardada, espera a internet
  })());
});

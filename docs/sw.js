/* Guarda la app completa para usarla sin conexión. Los datos del personaje no pasan por acá. */
const CACHE = 'cronista-37eda7359f24';
const ARCHIVOS = ["./","./app.css","./app.js","./icono-192.png","./icono-512.png","./icono.svg","./index.html","./letras/Cardo-OFL.txt","./letras/FiraSans-OFL.txt","./letras/cardo-400.woff2","./letras/cardo-400i.woff2","./letras/cardo-700.woff2","./letras/fira-400.woff2","./letras/fira-500.woff2","./manifest.webmanifest"];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS))));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('cronista-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', (e) => { if (e.data === 'activar') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r ?? (e.request.mode === 'navigate' ? caches.match('./index.html') : fetch(e.request))).then((r) => r ?? fetch(e.request)));
});

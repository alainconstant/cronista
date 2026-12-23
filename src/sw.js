/* Guarda la app completa para usarla sin conexión. Los datos del personaje no pasan por acá. */
const CACHE = 'cronista-__HUELLA__';
const ARCHIVOS = __ARCHIVOS__;
/*
 * Cada archivo se baja de nuevo, sin usar lo que el navegador o el servidor tengan guardado, y se compara
 * con su huella. Si alguno no coincide, la instalación falla entera, sigue la versión anterior y se reintenta
 * al volver a abrir. Así nunca queda una versión mezclada.
 */
async function traer([ruta, huella]) {
  const r = await fetch(`${ruta}?v=${huella.slice(0, 12)}`, { cache: 'reload' });
  if (!r.ok) throw new Error(`${ruta}: ${r.status}`);
  const cuerpo = await r.arrayBuffer();
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', cuerpo))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (h !== huella) throw new Error(`${ruta} todavía no es la versión nueva`);
  return [ruta, new Response(cuerpo, { headers: { 'content-type': r.headers.get('content-type') ?? 'application/octet-stream' } })];
}
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const todo = await Promise.all(Object.entries(ARCHIVOS).map(traer));
  const c = await caches.open(CACHE);
  await Promise.all(todo.map(([ruta, r]) => c.put(ruta, r)));
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('cronista-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', (e) => { if (e.data === 'activar') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r ?? (e.request.mode === 'navigate' ? caches.match('./index.html') : fetch(e.request))).then((r) => r ?? fetch(e.request)));
});

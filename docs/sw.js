/* Guarda la app completa para usarla sin conexión. Los datos del personaje no pasan por acá. */
const CACHE = 'cronista-c9e4f84a975b';
const ARCHIVOS = {"./":"e55de71ca8ff65f87f1aaf37190202a2b3bb507f909af365eae6da48d6a535d1","./app.css":"6aa12bd3c2fd4d2ae63a513e073e141502875a8e3543b0ab87077015b1193dda","./app.js":"7387f1059d54dcb73e2ee243ffdcfa50b2e35b5b69404ac04ffbd8e75f932361","./icono-192.png":"4e307995b4e3d4f1820688204616753b992878e2656ebb4482ca84348d0dabe8","./icono-512.png":"bdd481245dadbe38deb31724e28333cf30bc5013af6f452a87e4abe69b93da4b","./icono.svg":"d682e05f1447dfcd4a07ef531dc059f7cbf8ad73f6143b3e1f19d0474debaf54","./index.html":"e55de71ca8ff65f87f1aaf37190202a2b3bb507f909af365eae6da48d6a535d1","./letras/Cardo-OFL.txt":"8e28b778b6e1a7ff9ca72f4dee2d53120aa2856dc1bfd0be44307e365b0e45bb","./letras/FiraSans-OFL.txt":"8f24842e9174beda18a556c2ae7d54f5dc444340c19a3a9ef77e23bca366adbd","./letras/cardo-400.woff2":"ec4c5db5bbf0ce5e67e1997db45ffd06a316b0fa1b6e32b44cc3659683901c61","./letras/cardo-400i.woff2":"fdf1aa24c26de6a5eeb6091be49a73ea0c715b90ef651ed4133326686bd0bb88","./letras/cardo-700.woff2":"b28bda52cbe2f9ade53c828e5a39ae4c8d9d77ca675b335960695d3c7cb59d9c","./letras/fira-400.woff2":"674c912b7ee22f73703153216affe81721f86766b44b965c474395b495b5e62e","./letras/fira-500.woff2":"1ddfc7f88895eff34ab45d2c959c73fb6ebef38402d7f11afca845a62201c6cb","./manifest.webmanifest":"fb979a2b1c088ccf1ade329ea6409f1eeed741a51a0755deefd827d388d09ef6"};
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

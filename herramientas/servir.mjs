// Sirve sitio/ en http://localhost:4173 para probar la app instalable en esta computadora.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const raiz = path.resolve('sitio');
const tipos = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
http.createServer((q, r) => {
  const f = path.join(raiz, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  const a = f.endsWith(path.sep) ? path.join(f, 'index.html') : f;
  if (!a.startsWith(raiz) || !fs.existsSync(a) || fs.statSync(a).isDirectory()) return r.writeHead(404).end('No existe');
  r.writeHead(200, { 'content-type': tipos[a.split('.').pop()] ?? 'application/octet-stream', 'cache-control': 'no-cache' }).end(fs.readFileSync(a));
}).listen(4173, '127.0.0.1', () => console.log('http://localhost:4173'));

// Genera sitio/ (la app para publicar) y suelta/Cronista.html (un solo archivo para abrir con doble clic).
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const comun = { entryPoints: ['src/main.tsx'], bundle: true, minify: true, format: 'esm', target: 'es2022', jsx: 'automatic', legalComments: 'none', write: false };
const def = (suelto) => ({ __VERSION__: JSON.stringify(version), __SUELTO__: String(suelto), 'process.env.NODE_ENV': '"production"' });
const js = async (suelto) => (await build({ ...comun, define: def(suelto) })).outputFiles[0].text;

fs.rmSync('sitio', { recursive: true, force: true });
fs.cpSync('publico', 'sitio', { recursive: true });
fs.mkdirSync('suelta', { recursive: true });
const css = fs.readFileSync('src/ui/estilo.css', 'utf8');
fs.writeFileSync('sitio/app.js', await js(false));
fs.writeFileSync('sitio/app.css', css);
fs.writeFileSync('sitio/.nojekyll', '');

const listar = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listar(path.join(d, e.name)) : [path.join(d, e.name)]));
const archivos = listar('sitio').filter((f) => !f.endsWith('.nojekyll')).map((f) => f.split(path.sep).slice(1).join('/')).sort();
const h = createHash('sha256');
archivos.forEach((f) => h.update(f).update(fs.readFileSync(path.join('sitio', f))));
fs.writeFileSync('sitio/sw.js', fs.readFileSync('src/sw.js', 'utf8').replace('__HUELLA__', h.digest('hex').slice(0, 12)).replace('__ARCHIVOS__', JSON.stringify(Object.fromEntries([['./', 'index.html'], ...archivos.map((f) => [`./${f}`, f])].map(([k, f]) => [k, createHash('sha256').update(fs.readFileSync(path.join('sitio', f))).digest('hex')])))));

const cssSuelto = css.replace(/url\(\.\/(letras\/[^)]+)\)/g, (_, f) => `url(data:font/woff2;base64,${fs.readFileSync(path.join('publico', f)).toString('base64')})`);
const codigo = (await js(true)).replace(/<\/script/gi, '<\\/script');
const huella = createHash('sha256').update(codigo).digest('base64');
const suelto = fs.readFileSync('publico/index.html', 'utf8')
  .replace(/<meta http-equiv[^>]+>/, () => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${huella}'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src https://*.supabase.co; base-uri 'none'; form-action 'none'">`)
  .replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]+>\n/g, '')
  .replace(/<link rel="stylesheet"[^>]+>/, () => `<style>${cssSuelto}</style>`)
  .replace(/<script type="module" src[^>]+><\/script>/, () => `<script type="module">${codigo}</script>`);
fs.writeFileSync('suelta/Cronista.html', suelto);
console.log(`Listo: sitio/ (${archivos.length} archivos) y suelta/Cronista.html (${Math.round(suelto.length / 1024)} KB)`);

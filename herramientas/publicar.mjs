// Copia sitio/ a docs/, la carpeta que muestra GitHub Pages.
import fs from 'node:fs';
fs.rmSync('docs', { recursive: true, force: true });
fs.cpSync('sitio', 'docs', { recursive: true });
console.log('Listo: docs/ actualizada. Falta confirmar y subir los cambios.');

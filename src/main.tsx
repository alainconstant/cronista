import { createRoot } from 'react-dom/client';
import { App } from './ui/App.tsx';
import { mesa } from './ui/mesa.ts';

declare const __SUELTO__: boolean;

void mesa.iniciar();
createRoot(document.getElementById('raiz')!).render(<App />);

if (!__SUELTO__ && 'serviceWorker' in navigator) {
  const habia = !!navigator.serviceWorker.controller;
  void navigator.serviceWorker.register('./sw.js').then((r: ServiceWorkerRegistration | undefined) => {
    if (!r) return;
    const mirar = (w: ServiceWorker | null) => w && habia && dispatchEvent(new CustomEvent('version-nueva', { detail: w }));
    mirar(r.waiting);
    r.addEventListener('updatefound', () => { const w = r.installing!; w.addEventListener('statechange', () => { if (w.state === 'installed') mirar(w); }); });
  }).catch(() => { /* sin instalación: la app funciona igual mientras haya Internet */ });
  if (habia) navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
}

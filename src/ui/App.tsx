import { useEffect, useState } from 'react';
import { texto } from '../nucleo/registro.ts';
import { Codice, Cronica, Inventario } from './Codice.tsx';
import { leerEnlace } from '../datos/supabase.ts';
import { Hoja, Icono } from './comunes.tsx';
import { Conexion, HojaConexion, HojaEnlace, TraerDeLaNube } from './Conexion.tsx';
import { Dados } from './Dados.tsx';
import { Datos, HojaConflictos, leerArchivos, useImportador } from './Datos.tsx';
import { Ficha } from './Ficha.tsx';
import { Juego, personaje } from './Juego.tsx';
import { mesa, useMesa, VERSION_APP } from './mesa.ts';

const VISTAS = [['juego', 'Juego'], ['dados', 'Dados'], ['inventario', 'Inventario'], ['codice', 'Códice'], ['ficha', 'Ficha'], ['cronica', 'Crónica'], ['datos', 'Datos']] as const;
type Vista = (typeof VISTAS)[number][0];
const deRuta = (): [Vista, string | null] => { const [v, id] = decodeURIComponent(location.hash.slice(1)).split('/'); return [VISTAS.some((x) => x[0] === v) ? (v as Vista) : 'juego', id || null]; };

function Bienvenida() {
  const imp = useImportador();
  const { nube } = useMesa();
  const [n, setN] = useState('');
  return (
    <main className="bienvenida">
      <svg viewBox="-100 -100 200 200" aria-hidden="true"><path className="astro" d="M0-96L14-34 68-68 34-14 96 0 34 14 68 68 14 34 0 96-14 34-68 68-34 14-96 0-34-14-68-68-14-34z" /></svg>
      <h1>Cronista</h1>
      <p>{nube.correo ? 'Elegí el personaje que querés abrir en este equipo.' : 'Abrí el archivo de tu personaje para empezar. Todo queda guardado en este equipo.'}</p>
      {nube.correo && <TraerDeLaNube />}
      <label className={`boton${nube.correo ? '' : ' principal'}`}>Abrir archivo del personaje<input type="file" multiple accept=".json,.txt,.md,.html" onChange={(e) => { const t = e.target; void leerArchivos(t.files).then((a) => { imp.abrir(a); t.value = ''; }); }} /></label>
      {!nube.correo && <TraerDeLaNube />}
      <details><summary>Empezar con un personaje vacío</summary><span className="junto"><input aria-label="Nombre del personaje" value={n} onChange={(e) => setN(e.target.value)} placeholder="Nombre" /><button disabled={!n.trim()} onClick={() => void mesa.crearCronica(n.trim())}>Crear</button></span></details>
      {imp.vista()}
    </main>
  );
}

interface Instalable extends Event { prompt(): Promise<void> }
export function App() {
  const f = useMesa();
  const [[vista, id], setRuta] = useState(deRuta);
  const [mas, setMas] = useState(false);
  const [hoja, setHoja] = useState<'conflictos' | 'conexion' | null>(null);
  const [instalable, setInstalable] = useState<Instalable | null>(null);
  const [version, setVersion] = useState<ServiceWorker | null>(null);
  const ir = (v: Vista, x?: string | null) => { location.hash = x ? `${v}/${encodeURIComponent(x)}` : v; setMas(false); };
  useEffect(() => {
    const enlace = () => {
      const m = /^#conectar\/(.+)$/.exec(location.hash);
      if (!m) return;
      history.replaceState(null, '', location.pathname);
      const x = leerEnlace(m[1]!);
      if (x) mesa.proponerProyecto(x); else mesa.avisar('Ese enlace está incompleto. Copialo de nuevo desde el otro equipo.', { mal: true });
    };
    if (f.lista) enlace();
    try {
      const antes = localStorage.getItem('version');
      if (f.lista && antes !== VERSION_APP) { localStorage.setItem('version', VERSION_APP); if (antes) mesa.avisar(`Cronista se actualizó a la versión ${VERSION_APP}`); }
    } catch { /* sin almacenamiento: no hay aviso y nada más */ }
    const r = () => { enlace(); setRuta(deRuta()); scrollTo(0, 0); };
    const i = (e: Event) => { e.preventDefault(); setInstalable(e as Instalable); };
    const w = (e: Event) => setVersion((e as CustomEvent<ServiceWorker>).detail);
    const k = (e: KeyboardEvent) => {
      const escribe = (e.target as HTMLElement).closest?.('input, textarea, select');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); location.hash = 'codice'; setTimeout(() => document.getElementById('buscador')?.focus(), 60); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !escribe) { e.preventDefault(); if (e.shiftKey) mesa.rehacer(); else mesa.deshacer(); }
    };
    addEventListener('hashchange', r); addEventListener('beforeinstallprompt', i); addEventListener('version-nueva', w); addEventListener('keydown', k);
    return () => { removeEventListener('hashchange', r); removeEventListener('beforeinstallprompt', i); removeEventListener('version-nueva', w); removeEventListener('keydown', k); };
  }, [f.lista]);
  const aviso = f.aviso;
  useEffect(() => { if (!aviso) return; const t = setTimeout(mesa.callar, aviso.mal ? 9000 : 5000); return () => clearTimeout(t); }, [aviso]);

  const avisos = aviso && <div key={aviso.n} className={`aviso${aviso.mal ? ' mal' : ''}`} role={aviso.mal ? 'alert' : 'status'}><span>{aviso.texto}</span>{aviso.deshacer && <button onClick={mesa.deshacer}>Deshacer</button>}<button className="quieto" aria-label="Cerrar aviso" onClick={mesa.callar}><Icono de="cerrar" /></button></div>;
  if (!f.lista) return <p className="cargando">Abriendo…</p>;
  if (f.error) return <main className="bienvenida"><h1>No se puede guardar</h1><p>{f.error}</p><p>Probá fuera del modo incógnito o liberá espacio en el equipo.</p></main>;
  const porEnlace = f.nube.dudoso && <HojaEnlace proyecto={f.nube.dudoso} cerrar={() => mesa.olvidarEnlace()} />;
  if (!f.cronica) return <><Bienvenida />{porEnlace}{avisos}</>;
  const p = personaje(f.estado);
  const verFicha = (x: string) => ir('codice', x);
  const secundarias = VISTAS.slice(4);
  return (
    <div className="app">
      <header className="cabecera">
        <h1>{texto(p?.campos.alias) || texto(p?.campos.nombre) || f.cronica.nombre}{p?.campos.dia != null && <small>Día {texto(p.campos.dia)}</small>}</h1>
        <div className="herramientas">
          <button className="quieto" onClick={mesa.deshacer} disabled={!mesa.hayDeshacer()} aria-label="Deshacer" title="Deshacer (Ctrl+Z)"><Icono de="deshacer" /></button>
          <button className="quieto" onClick={mesa.rehacer} disabled={!mesa.hayRehacer()} aria-label="Rehacer" title="Rehacer (Ctrl+Mayús+Z)"><Icono de="rehacer" /></button>
          <Conexion abrir={setHoja} />
        </div>
      </header>
      <nav className="navegacion" aria-label="Secciones">
        {VISTAS.map(([k, n], i) => <button key={k} className={i > 3 ? 'solo-ancho' : ''} aria-current={vista === k ? 'page' : undefined} onClick={() => ir(k)}><Icono de={k} /><span>{n}</span></button>)}
        <button className="solo-angosto" aria-current={secundarias.some((x) => x[0] === vista) ? 'page' : undefined} onClick={() => setMas(true)}><Icono de="mas" /><span>Más</span></button>
      </nav>
      <main className={`vista v-${vista}`}>
        {version && <div className="franja"><span>Hay una versión nueva de la app. Tus datos no cambian.</span><button onClick={() => version.postMessage('activar')}>Actualizar</button></div>}
        {vista === 'juego' && <Juego />}{vista === 'dados' && <Dados />}{vista === 'inventario' && <Inventario verFicha={verFicha} />}
        {vista === 'codice' && <Codice abierta={id} abrir={(x) => ir('codice', x)} />}{vista === 'ficha' && <Ficha verFicha={verFicha} />}
        {vista === 'cronica' && <Cronica verFicha={verFicha} />}{vista === 'datos' && <Datos abrirConexion={() => setHoja('conexion')} instalar={instalable ? () => void instalable.prompt().then(() => setInstalable(null)) : null} />}
      </main>
      {mas && <Hoja titulo="Más" cerrar={() => setMas(false)}><div className="menu">{secundarias.map(([k, n]) => <button key={k} onClick={() => ir(k)}><Icono de={k} />{n}</button>)}</div></Hoja>}
      {hoja === 'conflictos' && <HojaConflictos cerrar={() => setHoja(null)} />}
      {hoja === 'conexion' && <HojaConexion cerrar={() => setHoja(null)} irADatos={() => { setHoja(null); ir('datos'); }} />}
      {porEnlace}{avisos}
    </div>
  );
}

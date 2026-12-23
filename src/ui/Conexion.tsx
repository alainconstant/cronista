import { useEffect, useState } from 'react';
import type { Cronica } from '../datos/almacen.ts';
import { leerProyecto, type Proyecto } from '../datos/supabase.ts';
import type { EstadoSync } from '../nucleo/sincronizar.ts';
import { Campo, copiar, fechaCorta, Hoja } from './comunes.tsx';
import { mesa, useMesa } from './mesa.ts';

/** Estado real, siempre a la vista. */
export function Conexion({ abrir }: { abrir: (que: 'conflictos' | 'conexion') => void }) {
  const { estado, sinCopia, enLinea, nube } = useMesa();
  const n = estado.conflictos.length;
  const e = mesa.sync();
  const cuantos = (x: number, que: string) => `${x > 999 ? '999+' : x} ${que}`;
  const vista: Record<EstadoSync, [string, string]> = {
    conflicto: ['mal', `${n} ${n === 1 ? 'conflicto' : 'conflictos'}`],
    'sin configurar': sinCopia ? ['espera', cuantos(sinCopia, 'sin copiar')] : ['bien', 'Guardado'],
    'sin sesión': ['mal', 'Entrar'], 'sin conexión': ['espera', nube.pendientes ? cuantos(nube.pendientes, 'por subir') : 'Sin conexión'],
    sincronizando: ['gira', 'Sincronizando'], pendiente: ['espera', cuantos(nube.pendientes, 'por subir')], sincronizado: ['bien', 'Sincronizado'], error: ['mal', 'Revisar'],
  };
  const [clase, t] = vista[e];
  return <button className={`conexion ${clase}`} onClick={() => abrir(n ? 'conflictos' : 'conexion')}><i aria-hidden="true" /><span>{t}</span>{!enLinea && t !== 'Sin conexión' && <small>Sin conexión</small>}</button>;
}

/** Entrar a la cuenta propia. La contraseña va directo al proyecto y no se guarda. */
export function Entrar({ fijo, listo }: { fijo: Proyecto | null; listo: () => void }) {
  const { nube } = useMesa();
  const base = fijo ?? nube.proyecto;
  const [otro, setOtro] = useState(!base);
  const [url, setUrl] = useState(''), [clave, setClave] = useState(''), [correo, setCorreo] = useState(''), [pass, setPass] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [espera, setEspera] = useState(false);
  const enviar = async () => {
    const r = otro ? leerProyecto(url, clave) : { ok: base! };
    if ('error' in r) return setError(r.error);
    setError(null); setEspera(true);
    const m = await mesa.conectar(r.ok, correo, pass);
    setEspera(false); setPass('');
    if (m) setError(m); else listo();
  };
  return (
    <form className="entrar" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
      {!otro && base ? <p>Proyecto: <b>{new URL(base.url).host}</b>. {fijo ? 'Seguí solo si es el tuyo. ' : ''}<button type="button" className="enlace" onClick={() => setOtro(true)}>Usar otro</button></p> : <>
        <Campo rotulo="Dirección del proyecto"><input required inputMode="url" autoCapitalize="off" autoCorrect="off" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://….supabase.co" /></Campo>
        <Campo rotulo="Clave pública" ayuda="Empieza con sb_publishable_. La secreta no va acá."><input required autoCapitalize="off" autoCorrect="off" autoComplete="off" value={clave} onChange={(e) => setClave(e.target.value)} placeholder="sb_publishable_…" /></Campo></>}
      <Campo rotulo="Correo"><input required type="email" autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} /></Campo>
      <Campo rotulo="Contraseña"><input required type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} /></Campo>
      {error && <p className="nota" role="alert">{error}</p>}
      <div className="botones"><button className="principal" type="submit" disabled={espera}>{espera ? 'Entrando…' : 'Entrar y sincronizar'}</button></div>
    </form>
  );
}

export function HojaConexion({ cerrar, irADatos }: { cerrar: () => void; irADatos: () => void }) {
  const { enLinea, sinCopia, ultimaCopia, nube } = useMesa();
  const e = mesa.sync();
  const enlace = mesa.enlaceParaOtroEquipo();
  return (
    <Hoja titulo="Guardado y sincronización" cerrar={cerrar}>
      <ul className="movimientos">
        <li><span>En este equipo</span><output>Guardado</output></li>
        <li><span>Internet</span><output>{enLinea ? 'Con conexión' : 'Sin conexión'}</output></li>
        <li><span>Sincronización</span><output>{e[0]!.toUpperCase() + e.slice(1)}</output></li>
        {nube.correo && <><li><span>Cambios por subir</span><output>{nube.pendientes}</output></li><li><span>Última sincronización</span><output>{nube.ultima ? fechaCorta(nube.ultima) : 'Todavía no'}</output></li><li><span>Cuenta</span><output>{nube.correo}</output></li></>}
        <li><span>Última copia de seguridad</span><output>{ultimaCopia ? fechaCorta(ultimaCopia) : 'Nunca'}</output></li>
      </ul>
      {nube.mensaje && <p className="nota">{nube.mensaje}</p>}
      {nube.correo ? <>
        <div className="botones"><button className="principal" disabled={nube.trabajando || !enLinea} onClick={() => void mesa.sincronizarYa()}>Sincronizar ahora</button>
          {enlace && <button onClick={() => void copiar(enlace, 'El enlace quedó')}>Copiar enlace para otro equipo</button>}
          <button className="quieto" onClick={() => void mesa.desconectar()}>Cerrar sesión</button></div>
        {enlace && <small className="ayuda">El enlace lleva la dirección y la clave pública del proyecto, no tu contraseña.</small>}
      </> : <><h3>{nube.proyecto ? 'Volvé a entrar' : 'Conectar con Supabase'}</h3><Entrar fijo={null} listo={() => {}} /></>}
      <p>{sinCopia ? `Tenés ${sinCopia} cambios sin copia de seguridad. ` : ''}<button className="enlace" onClick={irADatos}>Ir a copias</button></p>
    </Hoja>
  );
}

/** Enlace recibido desde otro equipo: se muestra a qué proyecto apunta antes de pedir la contraseña. */
export function HojaEnlace({ proyecto, cerrar }: { proyecto: Proyecto; cerrar: () => void }) {
  return <Hoja titulo="Conectar este equipo" cerrar={cerrar}><p>Entrá con el correo y la contraseña que creaste en Supabase.</p><Entrar fijo={proyecto} listo={cerrar} /></Hoja>;
}

/** Equipo nuevo, sin archivo: trae el personaje desde la cuenta. */
export function TraerDeLaNube() {
  const { nube } = useMesa();
  const [lista, setLista] = useState<Cronica[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cual, setCual] = useState('');
  useEffect(() => { if (nube.correo) mesa.cronicasRemotas().then(setLista, (e: Error) => setError(e.message)); else setLista(null); }, [nube.correo]);
  if (!nube.correo) return <details><summary>Ya lo tengo en otro equipo</summary><Entrar fijo={null} listo={() => {}} /></details>;
  return (
    <div className="remotas">
      {error && <p className="nota">{error}</p>}
      {!lista && !error && <p>Buscando tus personajes…</p>}
      {lista?.length === 0 && <p>Entraste, pero todavía no hay personajes en tu cuenta. Abrí el archivo, o conectá primero el equipo donde ya lo tenés.</p>}
      {lista?.map((c) => <button key={c.id} className="principal" disabled={!!cual} onClick={() => { setCual(c.id); void mesa.traerCronica(c); }}>{cual === c.id ? `Trayendo ${c.nombre}…` : `Abrir ${c.nombre}`}</button>)}
    </div>
  );
}

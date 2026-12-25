import { useMemo, useState } from 'react';
import { describir, rotulo, verValor } from '../nucleo/exportar.ts';
import { sinTildes } from '../nucleo/paquete.ts';
import { activas, cabezasDe, campo, deTipo, nombreDe, num, op, texto, type Entidad, type Estado } from '../nucleo/registro.ts';
import { sintonias } from '../nucleo/reglas.ts';
import type { Campos, Op, Valor } from '../nucleo/tipos.ts';
import { esBloque, ESQUEMA } from '../nucleo/esquema.ts';
import { modalidades } from '../nucleo/ejecucion.ts';
import { Campo, fechaCorta, Hoja, Icono } from './comunes.tsx';
import { EditorTecnica } from './EditorTecnica.tsx';
import { HojaResolver, HojaTecnica } from './Tecnica.tsx';
import { mesa, useMesa } from './mesa.ts';

const OCULTOS = new Set(['partes', 'nombre', 'tipo', 'archivado', 'favorito', 'orden']);
const LARGO = new Set(['texto']);

const indices = new WeakMap<Estado, { e: Entidad; nombre: string; todo: string }[]>();
function indice(s: Estado) {
  let i = indices.get(s);
  if (!i) {
    i = activas(s).map((e) => ({ e, nombre: sinTildes(`${texto(e.campos.nombre)} ${verValor(e.campos.alias ?? '')}`), todo: sinTildes(Object.entries(e.campos).map(([k, v]) => (OCULTOS.has(k) && k !== 'tipo' ? '' : `${k.replace(/_/g, ' ')} ${verValor(v)}`)).join(' ')) }));
    indices.set(s, i);
  }
  return i;
}
/** Busca sin tildes ni mayúsculas. Primero lo que coincide en el nombre. */
export function buscar(s: Estado, q: string): Entidad[] {
  const p = sinTildes(q).split(/\s+/).filter(Boolean);
  if (!p.length) return [];
  return indice(s).flatMap(({ e, nombre, todo }) => {
    if (!p.every((x) => nombre.includes(x) || todo.includes(x))) return [];
    const n = p.every((x) => nombre.includes(x)) ? (nombre.startsWith(p[0]!) ? 0 : 1) : 2;
    return [{ e, n }];
  }).sort((a, b) => a.n - b.n || Number(['evidencia', 'fuente'].includes(texto(a.e.campos.tipo))) - Number(['evidencia', 'fuente'].includes(texto(b.e.campos.tipo)))).map((x) => x.e);
}

type Clase = 'texto' | 'número' | 'sí o no' | 'lista' | 'desconocido' | 'estructura';
const claseDe = (v: Valor | undefined): Clase => (v == null ? 'desconocido' : typeof v === 'boolean' ? 'sí o no' : typeof v === 'number' ? 'número' : Array.isArray(v) && v.every((x) => typeof x !== 'object') ? 'lista' : typeof v === 'object' ? 'estructura' : 'texto');

export function EditorValor({ inicial, guardar, cancelar }: { inicial: Valor | undefined; guardar: (v: Valor) => void; cancelar: () => void }) {
  const [clase, setClase] = useState<Clase>(inicial === undefined ? 'texto' : claseDe(inicial));
  const [t, setT] = useState(inicial == null ? '' : claseDe(inicial) === 'lista' ? (inicial as Valor[]).join('\n') : typeof inicial === 'object' ? JSON.stringify(inicial, null, 2) : String(inicial));
  let v: Valor | undefined;
  let error = '';
  if (clase === 'desconocido') v = null;
  else if (clase === 'sí o no') v = t === 'true' || t === 'sí';
  else if (clase === 'número') { const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t); if (t.trim() && Number.isFinite(n)) v = n; else error = 'Escribí un número. Si no lo sabés, elegí "desconocido".'; }
  else if (clase === 'lista') v = t.split('\n').map((x) => x.trim()).filter(Boolean);
  else if (clase === 'estructura') { try { v = JSON.parse(t) as Valor; } catch { error = 'La estructura no es JSON válido.'; } }
  else v = t;
  return (
    <div className="editor">
      <select aria-label="Clase de dato" value={clase} onChange={(e) => setClase(e.target.value as Clase)}>{(['texto', 'número', 'sí o no', 'lista', 'desconocido', 'estructura'] as Clase[]).map((x) => <option key={x}>{x}</option>)}</select>
      {clase === 'sí o no' ? <label className="tilde"><input type="checkbox" checked={v === true} onChange={(e) => setT(String(e.target.checked))} />Sí</label>
        : clase === 'desconocido' ? <p>Queda como desconocido. No se toma como cero.</p>
        : clase === 'número' ? <input autoFocus inputMode="decimal" value={t} onChange={(e) => setT(e.target.value)} />
        : <textarea autoFocus rows={clase === 'texto' ? 3 : 5} value={t} onChange={(e) => setT(e.target.value)} placeholder={clase === 'lista' ? 'Un elemento por línea' : ''} />}
      {error && t && <p className="nota">{error}</p>}
      <div className="botones"><button className="principal" disabled={v === undefined} onClick={() => guardar(v!)}>Guardar</button><button onClick={cancelar}>Cancelar</button></div>
    </div>
  );
}

/** Referencias a otras fichas se muestran por nombre y se pueden abrir. */
function VerValor({ v, abrir }: { v: Valor | undefined; abrir: (id: string) => void }) {
  const { estado: s } = useMesa();
  if (v == null) return <span className="desconocido">Desconocido</span>;
  if (typeof v === 'string' && s.entidades.has(v)) return <button className="enlace" onClick={() => abrir(v)}>{nombreDe(s, v)}</button>;
  if (typeof v === 'string' && /^https:\/\//.test(v)) return <a href={v} target="_blank" rel="noreferrer">{v}</a>;
  if (Array.isArray(v)) return v.length ? <ul className="lista">{v.map((x, i) => <li key={i}><VerValor v={x} abrir={abrir} /></li>)}</ul> : <span>Ninguno</span>;
  if (typeof v === 'object') return <dl className="mini">{Object.entries(v).filter(([k]) => k !== 'id').map(([k, x]) => <div key={k}><dt>{k === 'u' ? 'Unidades' : rotulo(k)}</dt><dd><VerValor v={x} abrir={abrir} /></dd></div>)}</dl>;
  return <span>{typeof v === 'number' ? v.toLocaleString('es-AR', { maximumFractionDigits: 9 }) : verValor(v)}</span>;
}

function HistorialCampo({ id, c, cerrar }: { id: string; c: string; cerrar: () => void }) {
  const { estado: s } = useMesa();
  const vs = s.eventos.flatMap((e) => (e.op.t === 'fijar' && e.op.id === id && e.op.campo === c ? [{ e, v: e.op.valor }] : e.op.t === 'crear' && e.op.id === id && (c in e.op.campos || c === 'nombre') ? [{ e, v: c === 'nombre' ? e.op.nombre : e.op.campos[c]! }] : [])).reverse();
  const actual = cabezasDe(s, id, c);
  return (
    <Hoja titulo={`${rotulo(c)}: versiones`} cerrar={cerrar}>
      <ul className="versiones">{vs.map(({ e, v }) => (
        <li key={e.id}><div><b>{verValor(v)}</b><small>{fechaCorta(e.fecha)}{e.fuente ? `, ${e.fuente}` : ''}{s.anulados.has(e.id) ? ', deshecho' : ''}</small></div>
          {actual.includes(e.id) ? <em>Vigente</em> : <button onClick={() => { void mesa.hacer(`${nombreDe(s, id)}, ${rotulo(c)}: valor recuperado`, (x) => [op.fijar(x, id, c, v)]); cerrar(); }}>Recuperar</button>}</li>))}</ul>
    </Hoja>
  );
}

export function FichaEntidad({ id, abrir, cerrar }: { id: string; abrir: (id: string) => void; cerrar: () => void }) {
  const { estado: s } = useMesa();
  const e = s.entidades.get(id);
  const [edita, setEdita] = useState<string | null>(null);
  const [historia, setHistoria] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState('');
  const [borrar, setBorrar] = useState(false);
  const [usa, setUsa] = useState<string | null>(null);
  const citada = useMemo(() => activas(s).filter((x) => x.id !== id && Object.values(x.campos).some((v) => v === id || (Array.isArray(v) && v.includes(id)))), [s, id]);
  if (!e || !e.campos.tipo) return <p className="vacio">Esta ficha ya no existe. Podés recuperarla desde la Crónica.</p>;
  const nombre = texto(e.campos.nombre);
  const guardar = (k: string, v: Valor) => { void mesa.hacer(`${nombre}: ${rotulo(k)}`, (x) => [op.fijar(x, id, k, v)]); setEdita(null); setNuevo(''); };
  const claves = Object.keys(e.campos).filter((k) => !OCULTOS.has(k));
  const primero = ['estado', 'perspectiva', 'detalle', 'texto', 'limite'];
  claves.sort((a, b) => (primero.indexOf(a) + 1 || 99) - (primero.indexOf(b) + 1 || 99));
  const evolucionar = () => {
    const nid = `${id.replace(/_v[a-z0-9]+$/, '')}_v${Date.now().toString(36)}`;
    void mesa.hacer(`Nueva versión de ${nombre}`, () => {
      const { nombre: _n, tipo, favorito: _f, archivado: _a, ...resto } = e.campos;
      return [op.crear(nid, texto(tipo), `${nombre} (nueva versión)`, { ...resto, version_anterior: id, relacion_con_anterior: 'complementa', estado: 'en investigación' })];
    }).then((ok) => ok && abrir(nid));
  };
  return (
    <article className="entidad">
      <header>
        <button className="quieto volver" onClick={cerrar} aria-label="Volver a la lista"><Icono de="atras" /></button>
        <div>{edita === 'nombre' ? <EditorValor inicial={nombre} guardar={(v) => guardar('nombre', texto(v) || nombre)} cancelar={() => setEdita(null)} /> : <h2><button onClick={() => setEdita('nombre')} title="Cambiar nombre">{nombre}</button></h2>}
          <p>{edita === 'tipo' ? <EditorValor inicial={e.campos.tipo} guardar={(v) => guardar('tipo', texto(v) || 'nota')} cancelar={() => setEdita(null)} /> : <button className="enlace" onClick={() => setEdita('tipo')}>{texto(e.campos.tipo)}</button>}</p></div>
        <button className="quieto" aria-pressed={e.campos.favorito === true} aria-label="Favorito" onClick={() => void mesa.hacer(e.campos.favorito === true ? `${nombre} deja de ser favorito` : `${nombre} es favorito`, (x) => [op.fijar(x, id, 'favorito', e.campos.favorito !== true)])}><Icono de="estrella" lleno={e.campos.favorito === true} /></button>
      </header>
      <dl className="campos">{claves.map((k) => (
        <div key={k} className={LARGO.has(k) ? 'largo' : ''}><dt>{esBloque(k, e.campos[k]) ? ESQUEMA[k]!.titulo : rotulo(k)}</dt>
          <dd>{edita === k ? esBloque(k, e.campos[k]) ? <EditorTecnica campo={k} inicial={e.campos[k]} guardar={(v) => guardar(k, v)} cancelar={() => setEdita(null)} /> : <EditorValor inicial={e.campos[k]} guardar={(v) => guardar(k, v)} cancelar={() => setEdita(null)} /> : <>
            <VerValor v={e.campos[k]} abrir={abrir} />
            <span className="acciones"><button className="quieto" onClick={() => setEdita(k)}>Editar</button><button className="quieto" onClick={() => setHistoria(k)}>Versiones</button></span></>}</dd></div>))}
      </dl>
      {edita?.startsWith('+') && edita.length > 1 && <div className="nuevo-campo"><h3>{ESQUEMA[edita.slice(1)]!.titulo}</h3><EditorTecnica campo={edita.slice(1)} inicial={undefined} guardar={(v) => guardar(edita.slice(1), v)} cancelar={() => setEdita(null)} /></div>}
      {!['personaje', 'recurso', 'objeto', 'atributo', 'habilidad', 'evidencia', 'fuente', 'ejecución', 'prueba', 'proyecto', 'migración', 'opción'].includes(texto(e.campos.tipo)) && <div className="botones">
        {Array.isArray(e.campos.ejecucion) && e.campos.ejecucion.length > 0 && !e.campos.proyectos && !e.campos.uso_en_pruebas && <button className="principal" onClick={() => setUsa('')}>Preparar</button>}
        <select aria-label="Agregar a la técnica" value="" onChange={(x) => setEdita(`+${x.target.value}`)}><option value="">{Array.isArray(e.campos.ejecucion) ? 'Completar la técnica' : 'Convertir en técnica ejecutable'}</option>{Object.entries(ESQUEMA).filter(([k]) => e.campos[k] === undefined).map(([k, b]) => <option key={k} value={k}>{b.titulo}</option>)}</select></div>}
      {usa === '' && <HojaTecnica id={id} modalidad={modalidades(e)[0]!.id} cerrar={() => setUsa(null)} resolver={setUsa} />}{usa && <HojaResolver id={usa} cerrar={() => setUsa(null)} />}
      {edita === '+' ? <div className="nuevo-campo"><Campo rotulo="Nombre del dato"><input value={nuevo} onChange={(x) => setNuevo(x.target.value)} placeholder="Por ejemplo, coste inicial u" /></Campo>
        {nuevo.trim() && <EditorValor inicial={undefined} guardar={(v) => guardar(nuevo.trim().toLowerCase().replace(/\s+/g, '_'), v)} cancelar={() => setEdita(null)} />}</div>
        : <div className="botones"><button onClick={() => setEdita('+')}><Icono de="suma" />Agregar dato</button><button onClick={evolucionar}>Crear versión nueva</button><button className="quieto" onClick={() => setBorrar(true)}>Archivar</button></div>}
      {citada.length > 0 && <><h3>La mencionan</h3><div className="fichas">{citada.slice(0, 20).map((x) => <button key={x.id} onClick={() => abrir(x.id)}>{texto(x.campos.nombre)}</button>)}</div></>}
      {historia && <HistorialCampo id={id} c={historia} cerrar={() => setHistoria(null)} />}
      {borrar && <Hoja titulo={`Archivar ${nombre}`} cerrar={() => setBorrar(false)}><p>Deja de aparecer en listas y búsquedas. No se borra: la recuperás con Deshacer o desde la Crónica.</p><div className="botones"><button className="peligro" onClick={() => { void mesa.hacer(`${nombre} archivado`, (x) => [op.fijar(x, id, 'archivado', true)]); setBorrar(false); cerrar(); }}>Archivar</button><button onClick={() => setBorrar(false)}>Cancelar</button></div></Hoja>}
    </article>
  );
}

const PLANTILLAS: Record<string, Campos> = {
  capacidad: { perspectiva: '', estado: 'hipótesis', detalle: '', coste_inicial_u: null, mantenimiento_u_s: null, limite: '' },
  objeto: { situacion: 'guardado', categoria: '', sintonia: false, cantidad: 1, detalle: '' },
  recurso: { grupo: 'otros', maximo: null, descanso: [], detalle: '' },
  efecto: { objetivo: 'ca', valor: null, activo: false, condicion: '' },
  opción: { economia: 'acción', detalle: '' },
  investigación: { modificador: null, umbrales: [], resuelto: false, estado: 'hipótesis', objetivo: '' },
  adjudicación: { texto: '', alcance: '', regla_anterior: '', regla_nueva: '', estado: 'confirmada' },
  conjuro: { circulo: 1, origen: '', estado: 'conocido', tiempo: 'acción', concentracion: false },
};
export function NuevaFicha({ tipo: t0, cerrar, listo }: { tipo?: string; cerrar: () => void; listo: (id: string) => void }) {
  const { estado: s } = useMesa();
  const [tipo, setTipo] = useState(t0 ?? 'capacidad');
  const [nombre, setNombre] = useState('');
  const tipos = [...new Set([...Object.keys(PLANTILLAS), 'naturaleza', 'núcleo', 'persona', 'nota', ...activas(s).map((e) => texto(e.campos.tipo))])].sort();
  const crear = () => {
    const id = `${sinTildes(tipo).replace(/[^a-z0-9]+/g, '_')}.${sinTildes(nombre).replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString(36)}`;
    // sin plantilla propia, toma los datos que ya usan las fichas de ese tipo
    const par = deTipo(s, tipo)[0];
    const campos = PLANTILLAS[tipo] ?? (par ? Object.fromEntries(Object.keys(par.campos).filter((k) => !OCULTOS.has(k) && !['fuente', 'tabla', 'grupo'].includes(k)).map((k) => [k, null])) : { detalle: '' });
    void mesa.hacer(`Nueva ficha: ${nombre.trim()}`, () => {
      const ops: Op[] = [op.crear(id, tipo.trim(), nombre.trim(), campos)];
      if (tipo === 'recurso') ops.push({ t: 'lectura', recurso: id, valor: null, sobre: [], cuenta: [] });
      return ops;
    }).then((ok) => ok && listo(id));
  };
  return (
    <Hoja titulo="Nueva ficha" cerrar={cerrar}>
      <Campo rotulo="Nombre"><input autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} /></Campo>
      <Campo rotulo="Tipo" ayuda="Podés escribir uno que no exista: se crea solo."><input list="tipos" value={tipo} onChange={(e) => setTipo(e.target.value)} /></Campo>
      <datalist id="tipos">{tipos.map((t) => <option key={t} value={t} />)}</datalist>
      <div className="botones"><button className="principal" disabled={!nombre.trim() || !tipo.trim()} onClick={crear}>Crear</button></div>
    </Hoja>
  );
}

const FRENTE = ['capacidad', 'técnica', 'conjuro', 'investigación', 'pendiente', 'adjudicación', 'núcleo', 'arquitectura', 'persona', 'regla'];
export function Codice({ abierta, abrir }: { abierta: string | null; abrir: (id: string | null) => void }) {
  const { estado: s } = useMesa();
  const [q, setQ] = useState('');
  const [tipo, setTipo] = useState('');
  const [nueva, setNueva] = useState(false);
  const [todos, setTodos] = useState(false);
  const cuenta = useMemo(() => { const m = new Map<string, number>(); activas(s).forEach((e) => m.set(texto(e.campos.tipo), (m.get(texto(e.campos.tipo)) ?? 0) + 1)); return m; }, [s]);
  const tipos = [...cuenta.keys()].sort((a, b) => (FRENTE.indexOf(a) + 1 || 99) - (FRENTE.indexOf(b) + 1 || 99) || a.localeCompare(b));
  const base = q ? buscar(s, q) : tipo === '★' ? activas(s).filter((e) => e.campos.favorito === true) : tipo ? deTipo(s, tipo).sort((a, b) => texto(a.campos.nombre).localeCompare(texto(b.campos.nombre), 'es', { numeric: true })) : [...activas(s).filter((e) => e.campos.favorito === true), ...deTipo(s, 'investigación', 'pendiente').filter((e) => e.campos.resuelto !== true && e.campos.favorito !== true)];
  const lista = q && tipo && tipo !== '★' ? base.filter((e) => e.campos.tipo === tipo) : base;
  return (
    <div className={`codice${abierta ? ' con-ficha' : ''}`}>
      <section className="indice">
        <header><h2>Códice</h2><button onClick={() => setNueva(true)}><Icono de="suma" />Nueva ficha</button></header>
        <label className="buscador"><Icono de="buscar" /><input id="buscador" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar en todo" aria-label="Buscar en todo" /></label>
        <div className="fichas tipos">
          <button aria-pressed={tipo === '★'} onClick={() => setTipo(tipo === '★' ? '' : '★')}>Favoritos</button>
          {tipos.filter((t) => todos || t === tipo || FRENTE.includes(t)).map((t) => <button key={t} aria-pressed={tipo === t} onClick={() => setTipo(tipo === t ? '' : t)}>{t} <small>{cuenta.get(t)}</small></button>)}
          <button onClick={() => setTodos(!todos)}>{todos ? 'Menos tipos' : 'Más tipos'}</button>
        </div>
        {!q && !tipo && lista.length > 0 && <h3>Favoritos y pendientes</h3>}
        <ul className="entradas">
          {lista.slice(0, 150).map((e) => <li key={e.id}><button aria-current={abierta === e.id} onClick={() => abrir(e.id)}><span><b>{texto(e.campos.nombre)}</b><small>{[q || !tipo || tipo === '★' ? texto(e.campos.tipo) : '', texto(e.campos.perspectiva), texto(e.campos.estado) || texto(e.campos.grado)].filter(Boolean).join(', ')}</small></span></button></li>)}
          {(q || tipo) && !lista.length && <li className="vacio">{tipo === '★' ? 'Marcá una ficha con la estrella para tenerla a mano.' : 'No hay coincidencias. Probá con menos letras.'}</li>}
          {!q && !tipo && !lista.length && <li className="vacio">Buscá un nombre o elegí un tipo.</li>}
        </ul>
      </section>
      <section className="lectura">{abierta ? <FichaEntidad key={abierta} id={abierta} abrir={abrir} cerrar={() => abrir(null)} /> : <p className="vacio">Elegí una ficha para leerla o editarla.</p>}</section>
      {nueva && <NuevaFicha cerrar={() => setNueva(false)} listo={(id) => { setNueva(false); abrir(id); }} />}
    </div>
  );
}

const SITUACIONES = ['equipado', 'guardado', 'en casa', 'sin recontar'];
export function Inventario({ verFicha }: { verFicha: (id: string) => void }) {
  const { estado: s } = useMesa();
  const [nueva, setNueva] = useState(false);
  const [q, setQ] = useState('');
  const todos = deTipo(s, 'objeto').filter((o) => !q || sinTildes(`${verValor(o.campos.nombre)} ${verValor(o.campos.detalle)}`).includes(sinTildes(q)));
  const lugares = [...new Set([...SITUACIONES, ...todos.map((o) => texto(o.campos.situacion) || 'sin ubicar')])];
  const n = sintonias(s), max = num(campo(s, 'documento.reglas_estructuradas', 'sintonias_max'), 3);
  const cambiar = (o: Entidad, k: string, v: Valor, m: string) => void mesa.hacer(m, (e) => [op.fijar(e, o.id, k, v)]);
  return (
    <div className="inventario">
      <header><h2>Inventario</h2><button onClick={() => setNueva(true)}><Icono de="suma" />Nuevo objeto</button></header>
      <div className="barra"><label className="buscador"><Icono de="buscar" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar un objeto" aria-label="Buscar un objeto" /></label>
        <p className={n > max ? 'alerta' : ''}>Sintonías: <strong>{n} de {max}</strong></p></div>
      {lugares.map((l) => { const os = todos.filter((o) => (texto(o.campos.situacion) || 'sin ubicar') === l); return os.length > 0 && (
        <section key={l}><h3>{l[0]!.toUpperCase() + l.slice(1)}</h3><ul>{os.map((o) => { const cant = o.campos.cantidad; const nombre = texto(o.campos.nombre); return (
          <li key={o.id}>
            <div className="que"><button className="nombre" onClick={() => verFicha(o.id)}>{nombre}</button><small>{texto(o.campos.detalle)}</small>
              {(o.campos.sintonia === true || o.campos.vinculo) && <em>{o.campos.sintonia === true ? 'Sintonizado' : 'Vínculo propio, no ocupa sintonía'}</em>}</div>
            <div className="mandos">
              {typeof cant === 'number' ? <span className="contador"><button aria-label={`Uno menos de ${nombre}`} disabled={cant < 1} onClick={() => cambiar(o, 'cantidad', cant - 1, `${nombre}: ${cant - 1}`)}>−</button><output>{cant}</output><button aria-label={`Uno más de ${nombre}`} onClick={() => cambiar(o, 'cantidad', cant + 1, `${nombre}: ${cant + 1}`)}>+</button></span>
                : <button onClick={() => cambiar(o, 'cantidad', 1, `${nombre}: recontado, 1`)}>Contar</button>}
              <select aria-label={`Dónde está ${nombre}`} value={texto(o.campos.situacion)} onChange={(e) => cambiar(o, 'situacion', e.target.value, `${nombre}: ${e.target.value}`)}>{lugares.map((x) => <option key={x}>{x}</option>)}</select>
              <label className="tilde"><input type="checkbox" checked={o.campos.sintonia === true} disabled={o.campos.sintonia !== true && n >= max} onChange={(e) => cambiar(o, 'sintonia', e.target.checked, `${nombre}: ${e.target.checked ? 'sintonizado' : 'sin sintonía'}`)} />Sintonía</label>
            </div>
          </li>); })}</ul></section>); })}
      {!todos.length && <p className="vacio">{q ? 'Ningún objeto coincide.' : 'Todavía no hay objetos. Creá el primero.'}</p>}
      <p className="ayuda">Equipar un objeto no cambia tus números: sus bonos se encienden aparte, en Efectos.</p>
      {nueva && <NuevaFicha tipo="objeto" cerrar={() => setNueva(false)} listo={(id) => { setNueva(false); verFicha(id); }} />}
    </div>
  );
}

export function Cronica({ verFicha }: { verFicha: (id: string) => void }) {
  const { estado: s } = useMesa();
  const [hasta, setHasta] = useState(60);
  const [volver, setVolver] = useState<{ hlc: string; texto: string } | null>(null);
  const [nota, setNota] = useState(false);
  const grupos = useMemo(() => { const m = new Map<string, typeof s.eventos>(); s.eventos.forEach((e) => { if (!m.has(e.lote)) m.set(e.lote, []); m.get(e.lote)!.push(e); }); return [...m.values()].reverse(); }, [s]);
  return (
    <div className="cronica">
      <header><h2>Crónica</h2><button onClick={() => setNota(true)}><Icono de="suma" />Anotar adjudicación</button></header>
      <p className="ayuda">Todo lo que cambió, del más reciente al más antiguo. Nada se borra.</p>
      <ol>{grupos.slice(0, hasta).map((g) => { const e = g[0]!; const fuera = g.every((x) => s.anulados.has(x.id)); const id = e.op.t === 'fijar' || e.op.t === 'crear' ? e.op.id : null; return (
        <li key={e.lote} className={fuera ? 'anulado' : ''}>
          <time dateTime={e.fecha}>{fechaCorta(e.fecha)}</time>
          <div><b>{g.length > 12 ? `${e.fuente ? 'Importación' : e.motivo}: ${g.length} cambios` : e.motivo ?? describir(s, e)}</b>
            {g.length <= 12 && e.op.t !== 'anular' && <small>{g.map((x) => describir(s, { ...x, motivo: undefined })).join('. ')}</small>}
            {e.op.t !== 'anular' && <span className="acciones">
              {fuera ? <em>Deshecho</em> : <button className="quieto" onClick={() => void mesa.hacer(`Anular: ${e.motivo ?? 'cambio'}`, () => [{ t: 'anular', eventos: g.map((x) => x.id) }])}>Anular solo esto</button>}
              <button className="quieto" onClick={() => setVolver({ hlc: g.at(-1)!.hlc, texto: e.motivo ?? 'este punto' })}>Volver a este momento</button>
              {id && s.entidades.has(id) && g.length <= 12 && <button className="quieto" onClick={() => verFicha(id)}>Ver ficha</button>}</span>}
          </div></li>); })}</ol>
      {grupos.length > hasta && <button onClick={() => setHasta(hasta + 100)}>Ver más antiguos</button>}
      {volver && <Hoja titulo="Volver a este momento" cerrar={() => setVolver(null)}><p>El personaje queda como estaba después de: <b>{volver.texto}</b>. Lo posterior se marca como deshecho y sigue en la crónica, así que podés arrepentirte con Deshacer.</p>
        <div className="botones"><button className="principal" onClick={() => { void mesa.volverA(volver.hlc); setVolver(null); }}>Volver</button><button onClick={() => setVolver(null)}>Cancelar</button></div></Hoja>}
      {nota && <NuevaFicha tipo="adjudicación" cerrar={() => setNota(false)} listo={(id) => { setNota(false); verFicha(id); }} />}
    </div>
  );
}

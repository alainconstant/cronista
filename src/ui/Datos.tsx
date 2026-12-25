import { useMemo, useState } from 'react';
import { leerCopia, type Copia } from '../nucleo/copia.ts';
import { estimarTokens, paraElDM, pedidoAlDM, rotulo, SECCIONES, verValor, type Seccion } from '../nucleo/exportar.ts';
import { preparar, type Archivo, type Plan, type Renglon } from '../nucleo/paquete.ts';
import { nombreDe, op, type Conflicto } from '../nucleo/registro.ts';
import { Dec } from '../nucleo/decimal.ts';
import type { Op, Valor } from '../nucleo/tipos.ts';
import { esquemaJSON } from '../nucleo/esquema.ts';
import { guia } from '../nucleo/guia.ts';
import { Campo, copiar, descargar, fechaCorta, Hoja, Icono } from './comunes.tsx';
import { mesa, useMesa, VERSION_APP } from './mesa.ts';

export const leerArchivos = (fs: FileList | null): Promise<Archivo[]> => Promise.all([...(fs ?? [])].map(async (f) => ({ nombre: f.name, tipo: f.type || 'text/plain', texto: await f.text() })));

function Fila({ r, cambiar, fija }: { r: Renglon; cambiar: (r: Renglon) => void; fija?: boolean }) {
  const [edita, setEdita] = useState(false);
  const c = r.cambio;
  const editable = !fija && c.op !== 'crear' && r.situacion !== 'no se puede' && (c.op !== 'fijar' || typeof c.valor !== 'object');
  const crudo = c.op === 'fijar' ? c.valor : c.op === 'lectura' ? c.valor : c.op === 'mover' ? c.delta : '';
  const [t, setT] = useState(String(crudo ?? ''));
  const aplicar = () => {
    const n = Dec.leer(t);
    if (c.op === 'fijar') { const v: Valor = typeof c.valor === 'number' && n ? n.num() : t; cambiar({ ...r, elegido: true, cambio: { ...c, valor: v }, despues: `${verValor(v)} (editado)` }); }
    else if (n && c.op === 'lectura') cambiar({ ...r, elegido: true, cambio: { ...c, valor: n.toString() }, despues: `${n.ver()} (editado)` });
    else if (n && c.op === 'mover') cambiar({ ...r, elegido: true, cambio: { ...c, delta: n.toString() }, despues: `${n.ver()} (editado)` });
    setEdita(false);
  };
  return (
    <li className={r.elegido ? '' : 'fuera'}>
      <label><input type="checkbox" checked={r.elegido} disabled={fija || r.situacion === 'no se puede'} onChange={(e) => cambiar({ ...r, elegido: e.target.checked })} />
        <span><b>{r.titulo}</b>{r.motivo && <small>{r.motivo}</small>}<small className="cambio">{r.antes !== undefined && <><del>{r.antes.slice(0, 160)}</del> </>}<ins>{r.despues?.slice(0, 220)}</ins></small></span></label>
      <div><em>{r.situacion}</em>{editable && !edita && <button className="quieto" onClick={() => setEdita(true)}>Editar</button>}</div>
      {edita && <span className="junto"><input aria-label="Valor nuevo" value={t} onChange={(e) => setT(e.target.value)} /><button onClick={aplicar}>Usar</button></span>}
    </li>
  );
}

/** Nada entra sin pasar por acá. */
export function VistaPrevia({ plan: p0, cerrar }: { plan: Plan; cerrar: (hecho: boolean) => void }) {
  const [plan, setPlan] = useState(p0);
  const [verIguales, setVerIguales] = useState(false);
  const todos = plan.pasos.flatMap((p) => p.renglones);
  const n = todos.filter((r) => r.elegido).length;
  const poner = (i: number, f: (r: Renglon) => Renglon) => setPlan({ ...plan, pasos: plan.pasos.map((p, j) => (i < 0 || j === i ? { ...p, renglones: p.renglones.map(f) } : p)) });
  const seElige = (r: Renglon) => r.situacion === 'nuevo' || r.situacion === 'cambia';
  return (
    <Hoja titulo="Cambios detectados" cerrar={() => cerrar(false)} ancha>
      {plan.avisos.map((a) => <p key={a} className="nota">{a}</p>)}
      {plan.documentos.length > 0 && <p>{plan.documentos.length === 1 ? 'Se guarda 1 documento original' : `Se guardan ${plan.documentos.length} documentos originales`}, sin modificar.</p>}
      {todos.length > 0 && <div className="botones"><button onClick={() => setPlan({ ...plan, pasos: plan.pasos.map((p) => (p.confirmar || p.aplicada ? p : { ...p, renglones: p.renglones.map((r) => ({ ...r, elegido: seElige(r) })) })) })}>Marcar todos</button><button onClick={() => poner(-1, (r) => ({ ...r, elegido: false }))}>Desmarcar todos</button></div>}
      {plan.pasos.map((p, i) => {
        const vis = p.renglones.filter((r) => verIguales || r.situacion !== 'igual');
        const suman = p.renglones.filter((r) => r.elegido).length;
        return (
          <details key={i} open={p.renglones.length <= 40}>
            <summary><b>{p.titulo}</b> <small>{suman} de {p.renglones.length} cambios{p.fuente ? `. ${p.fuente}` : ''}</small></summary>
            {p.aplicada && <p className="nota">Este paso ya se aplicó a este personaje. No se repite.</p>}
            {p.confirmar && <p className="nota">{p.confirmar}</p>}
            {(p.conjunto || p.confirmar) && !p.aplicada && <label className="tilde"><input type="checkbox" checked={suman > 0} onChange={(e) => poner(i, (r) => ({ ...r, elegido: e.target.checked && seElige(r) }))} />Aplicar este paso{p.conjunto ? ' completo' : ''}</label>}
            <ul className="previa">{vis.map((r) => <Fila key={r.clave} fija={p.conjunto || p.aplicada} r={r} cambiar={(x) => poner(i, (y) => (y.clave === r.clave ? x : y))} />)}</ul>
          </details>);
      })}
      {todos.some((r) => r.situacion === 'igual') && <label className="tilde"><input type="checkbox" checked={verIguales} onChange={(e) => setVerIguales(e.target.checked)} />Mostrar también lo que ya estaba igual</label>}
      <div className="botones pie"><button className="principal" disabled={!n && !plan.documentos.length} onClick={() => void mesa.incorporar(plan).then((ok) => ok && cerrar(true))}>{n ? `Incorporar ${n} cambios` : 'Guardar documentos'}</button><button onClick={() => cerrar(false)}>Cancelar</button></div>
    </Hoja>
  );
}

function RestaurarCopia({ copia: c, cerrar }: { copia: Copia; cerrar: () => void }) {
  const { cronicas, cronica, estado } = useMesa();
  const existe = cronicas.some((x) => x.id === c.cronica.id);
  const enCopia = new Set(c.eventos.map((e) => e.id));
  const solo = cronica?.id === c.cronica.id ? estado.eventos.filter((e) => !enCopia.has(e.id)).length : null;
  const faltan = cronica?.id === c.cronica.id ? c.eventos.filter((e) => !estado.porId.has(e.id)).length : c.eventos.length;
  return (
    <Hoja titulo={`Copia de ${c.cronica.nombre}`} cerrar={cerrar}>
      <p>Creada el {fechaCorta(c.creada)}. Tiene {c.eventos.length} cambios y {c.documentos.length} documentos. Está completa y sin daños.</p>
      {existe && solo !== null && <p>Trae {faltan} cambios que acá no están. Acá hay {solo} que la copia no tiene.</p>}
      <div className="botones apilados">
        <button className="principal" onClick={() => { void mesa.traerCopia(c, 'unir'); cerrar(); }}>{existe ? 'Unir' : 'Abrir en este equipo'}</button>
        {existe && <small>Suma los cambios de los dos lados sin repetir ninguno. Es lo que querés para pasar de la compu al celular.</small>}
        {existe && <><button onClick={() => { void mesa.traerCopia(c, 'restaurar'); cerrar(); }}>Restaurar</button><small>Deja al personaje como estaba en la copia. Lo posterior queda en la crónica, marcado como deshecho.</small></>}
      </div>
    </Hoja>
  );
}

export function useImportador() {
  const { estado } = useMesa();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [copia, setCopia] = useState<Copia | null>(null);
  const abrir = (archivos: Archivo[]) => {
    if (!archivos.length) return;
    if (archivos.length === 1) {
      try {
        const v: unknown = JSON.parse(archivos[0]!.texto);
        if ((v as { formato?: string })?.formato === 'cronista/copia') {
          const r = leerCopia(v);
          if ('ok' in r) setCopia(r.ok); else mesa.avisar(r.error, { mal: true });
          return;
        }
      } catch { /* no era JSON: sigue como texto */ }
    }
    const p = preparar(estado, archivos);
    if (!p.pasos.length && !p.documentos.length) mesa.avisar(p.avisos[0] ?? 'No hay nada para incorporar', { mal: true }); else setPlan(p);
  };
  const vista = (hecho?: () => void) => <>{plan && <VistaPrevia plan={plan} cerrar={(ok) => { setPlan(null); if (ok) hecho?.(); }} />}{copia && <RestaurarCopia copia={copia} cerrar={() => { setCopia(null); hecho?.(); }} />}</>;
  return { abrir, vista };
}

export function HojaConflictos({ cerrar }: { cerrar: () => void }) {
  const { estado: s } = useMesa();
  const quien = (ev: string) => { const e = s.porId.get(ev); return e ? `${fechaCorta(e.fecha)}, equipo ${e.disp.slice(0, 4)}` : ''; };
  const elegir = (c: Conflicto, v: Valor) => void mesa.hacer('Conflicto resuelto', (x): Op[] => {
    if (c.clase === 'campo') return [op.fijar(x, c.id, c.campo, v)];
    if (c.clase === 'lectura') return [op.lectura(x, c.recurso, v === null ? null : Dec.de(v as string).mas(x.saldos.get(c.recurso)!.movido))];
    return [{ t: 'decidir', mover: c.mover, contar: v === true }];
  });
  return (
    <Hoja titulo="Cambios que chocan" cerrar={cerrar}>
      {!s.conflictos.length && <p>No queda ningún conflicto.</p>}
      {s.conflictos.map((c) => (
        <section key={c.clave} className="conflicto">
          {c.clase === 'movimiento' ? <>
            <h3>{nombreDe(s, c.recurso)}: {Dec.de(c.delta).ver()}</h3>
            <p>{s.porId.get(c.mover)?.motivo}. Se anotó en otro equipo mientras acá se cargaba una lectura nueva. ¿Esa lectura ya lo incluía?</p>
            <div className="botones"><button onClick={() => elegir(c, false)}>Sí, ya estaba incluido</button><button onClick={() => elegir(c, true)}>No, contarlo aparte</button></div>
          </> : <>
            <h3>{c.clase === 'campo' ? `${nombreDe(s, c.id)}, ${rotulo(c.campo).toLowerCase()}` : `Lectura de ${nombreDe(s, c.recurso)}`}</h3>
            <p>Se cambió en dos equipos sin conexión entre sí. ¿Con cuál te quedás?</p>
            <ul className="versiones">{c.versiones.map((v) => <li key={v.evento}><div><b>{verValor(v.valor)}</b><small>{quien(v.evento)}</small></div><button onClick={() => elegir(c, v.valor)}>Elegir</button></li>)}</ul>
          </>}
        </section>))}
    </Hoja>
  );
}

/** Busca una versión nueva y la aplica. Dice siempre cómo terminó. */
async function actualizar() {
  const r = await navigator.serviceWorker?.getRegistration();
  if (!r) return mesa.avisar('Esta copia no se actualiza sola: descargá la nueva o usá la app instalada.', { mal: true });
  try { await r.update(); } catch { return mesa.avisar('No pude consultar. Revisá la conexión y probá de nuevo.', { mal: true }); }
  const w = r.installing ?? r.waiting;
  if (!w) return mesa.avisar(`Ya tenés la última versión, ${VERSION_APP}`);
  mesa.avisar('Bajando la versión nueva');
  const ver = () => {
    if (w.state === 'installed') w.postMessage('activar');
    if (w.state === 'redundant') mesa.avisar('La versión nueva todavía se está publicando. Probá en unos minutos.', { mal: true });
  };
  w.addEventListener('statechange', ver);
  ver();
}

const INICIAL: Seccion[] = ['estado', 'recursos', 'defensas', 'investigacion'];
export function Datos({ instalar, abrirConexion }: { instalar: (() => void) | null; abrirConexion: () => void }) {
  const { estado: s, cronica, cronicas, documentos, sinCopia, ultimaCopia, nube } = useMesa();
  const imp = useImportador();
  const [pegado, setPegado] = useState('');
  const [secciones, setSecciones] = useState<Seccion[]>(INICIAL);
  const [nombre, setNombre] = useState('');
  const bloque = useMemo(() => paraElDM(s, secciones), [s, secciones]);
  const guardar = () => {
    const f = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '');
    descargar(`${cronica!.nombre.replace(/[^\p{L}\d]+/gu, '_')}_copia_${f}.json`, JSON.stringify(mesa.copia()));
    void mesa.anotarCopia();
  };
  return (
    <div className="datos">
      <section><h2>Traer cambios de la partida</h2>
        <p>Pegá lo que escribió el DM o abrí un archivo. Antes de incorporar nada vas a ver cada cambio.</p>
        <Campo rotulo="Texto del DM"><textarea rows={5} value={pegado} onChange={(e) => setPegado(e.target.value)} placeholder="Pegá la respuesta completa: la app busca el bloque de cambios" /></Campo>
        <div className="botones">
          <button className="principal" disabled={!pegado.trim()} onClick={() => imp.abrir([{ nombre: `Texto del DM ${fechaCorta(new Date().toISOString())}`, tipo: 'text/plain', texto: pegado }])}>Revisar cambios</button>
          <label className="boton">Abrir archivos<input type="file" multiple accept=".json,.txt,.md,.html" onChange={(e) => { const t = e.target; void leerArchivos(t.files).then((a) => { imp.abrir(a); t.value = ''; }); }} /></label>
        </div>
        <details><summary>Cómo hacer que el DM escriba esos bloques</summary><p>Pasale estas instrucciones una vez por conversación. Desde ahí, cada cierre trae un bloque que la app entiende.</p><button onClick={() => void copiar(pedidoAlDM(s), 'Las instrucciones quedaron')}>Copiar instrucciones para el DM</button></details>
      </section>
      <section><h2>Contarle al DM cómo estoy</h2>
        <div className="fichas">{(Object.keys(SECCIONES) as Seccion[]).map((k) => <button key={k} aria-pressed={secciones.includes(k)} onClick={() => setSecciones(secciones.includes(k) ? secciones.filter((x) => x !== k) : [...secciones, k])}>{SECCIONES[k]}</button>)}</div>
        <textarea className="bloque-dm" readOnly rows={9} value={bloque} aria-label="Texto para el DM" />
        <div className="botones"><button className="principal" onClick={() => void copiar(bloque, 'El texto quedó')}>Copiar para el DM</button><small>{bloque.length.toLocaleString('es-AR')} caracteres, unos {estimarTokens(bloque).toLocaleString('es-AR')} tokens</small></div>
      </section>
      <section><h2>Catálogo de técnicas</h2>
        <p>Quien prepare tus técnicas necesita la guía: explica cada dato, trae un ejemplo y lista los ids de tus fichas. El archivo que te devuelva se abre arriba, en Abrir archivos.</p>
        <div className="botones"><button onClick={() => descargar('Cronista_guia_de_tecnicas.md', guia(s), 'text/markdown')}>Descargar la guía</button><button onClick={() => descargar('Cronista_esquema.json', JSON.stringify(esquemaJSON(), null, 2))}>Descargar el esquema</button></div>
      </section>
      <section><h2>Copias de seguridad</h2>
        <p>{ultimaCopia ? `Última copia: ${fechaCorta(ultimaCopia)}. ` : 'Todavía no hiciste ninguna copia. '}{sinCopia ? `Hay ${sinCopia} ${sinCopia === 1 ? 'cambio' : 'cambios'} sin copiar.` : 'Está al día.'}</p>
        <p>Un solo archivo con el personaje, los documentos originales y el historial completo.</p>
        <div className="botones"><button className="principal" onClick={guardar}>Guardar una copia</button><label className="boton">Abrir una copia<input type="file" accept=".json" onChange={(e) => { const t = e.target; void leerArchivos(t.files).then((a) => { imp.abrir(a); t.value = ''; }); }} /></label></div>
      </section>
      <section><h2>Sincronización</h2>
        <p>{nube.correo ? `Conectado como ${nube.correo}. Los cambios se suben solos y se bajan al abrir la app o cada medio minuto.` : 'Sin conectar: los cambios viven solo en este equipo.'}</p>
        <div className="botones"><button onClick={abrirConexion}>{nube.correo ? 'Ver estado' : 'Conectar'}</button></div>
        {!nube.correo && <p className="ayuda">Mientras tanto podés guardar una copia acá y abrirla en el otro equipo con "Unir": se combinan los dos lados sin duplicar.</p>}
      </section>
      <section><h2>Documentos originales</h2>
        <ul className="movimientos">{documentos.map((d) => <li key={d.huella}><span>{d.nombre}<small>{Math.max(1, Math.round(d.texto.length / 1024))} KB, huella {d.huella.slice(0, 10)}</small></span><button onClick={() => descargar(d.nombre, d.texto, d.tipo)}>Descargar</button></li>)}{!documentos.length && <li><span>Ninguno.</span></li>}</ul>
      </section>
      <section><h2>Personajes y campañas</h2>
        <ul className="movimientos">{cronicas.map((c) => <li key={c.id}><span>{c.nombre}</span>{c.id === cronica?.id ? <em>Abierta</em> : <button onClick={() => void mesa.elegirCronica(c)}>Abrir</button>}</li>)}</ul>
        <Campo rotulo="Crear otra"><span className="junto"><input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre" /><button disabled={!nombre.trim()} onClick={() => { void mesa.crearCronica(nombre.trim()); setNombre(''); }}>Crear</button></span></Campo>
      </section>
      <section><h2>Esta app</h2><p>Versión {VERSION_APP}. {s.eventos.length} cambios guardados.</p><div className="botones"><button onClick={() => void actualizar()}>Buscar actualización</button>{instalar && <button onClick={instalar}><Icono de="datos" />Instalar en este equipo</button>}</div></section>
      {imp.vista()}
    </div>
  );
}

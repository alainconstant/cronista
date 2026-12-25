import { useMemo, useState } from 'react';
import { escribirFormula, leerFormula, tirar } from '../nucleo/dados.ts';
import { Dec } from '../nucleo/decimal.ts';
import { aplican, biblioteca, cambiarEstado, esTecnica, inicial, inversa, limites, lista, modalidades, objetivosDe, resolverCompuesta, textos, type Certeza, type Parte, type ResComponente, type Resultado, type Seleccion } from '../nucleo/ejecucion.ts';
import { aplicarAvance, avanzar, balances, disponible, nombreReserva, reservaDe, reservas as gastables, saldoDe as saldo, sostenidas, tasaDe } from '../nucleo/tiempo.ts';
import { rotulo, verValor } from '../nucleo/exportar.ts';
import { activas, campo, deTipo, nombreDe, op, texto, type Entidad, type Estado } from '../nucleo/registro.ts';
import { conSigno } from '../nucleo/reglas.ts';
import type { Op, Valor } from '../nucleo/tipos.ts';
import { Campo, copiar, Hoja } from './comunes.tsx';
import { ECONOMIA, impedimento, marcar } from './Juego.tsx';
import { mesa, useMesa } from './mesa.ts';

export const Sello = ({ de }: { de: Certeza | 'experimental' }) => <em className={`sello ${de}`}>{de}</em>;
const mayus = (t: string) => t && t[0]!.toUpperCase() + t.slice(1);
const n1 = (x: number) => x.toLocaleString('es-AR', { maximumFractionDigits: 2 });
const porMin = (x: Record<string, Valor>) => { const t = tasaDe(x); return t ? `${t.ver()} u/min` : 'consumo sin confirmar'; };

function Componente({ c, sel, poner }: { c: ResComponente; sel: Seleccion; poner: (s: Seleccion) => void }) {
  return (
    <li>
      <div><b>{c.nombre}</b><small>{[mayus(c.naturaleza ?? 'naturaleza sin definir'), c.condicion || (c.requiere.length ? 'Depende de otros impactos' : '')].filter(Boolean).join('. ')}</small></div>
      <output>{c.dados ?? '¿?'}{c.formula && <small>{c.minimo} a {c.maximo}, promedio {n1(c.medio!)}</small>}</output>
      <Sello de={c.certeza} />
      {!c.formula && <p className="nota">Pendiente: {c.motivo}.{c.base ? ` A la potencia documentada son ${c.base}.` : ''}</p>}
      {(!c.formula || sel.supuestos[c.id] !== undefined) && <label className="campo suponer"><span>Simular con otros dados</span><input value={sel.supuestos[c.id] ?? ''} placeholder="Por ejemplo, 50d10+40" onChange={(e) => poner({ ...sel, supuestos: { ...sel.supuestos, [c.id]: e.target.value } })} /></label>}
    </li>
  );
}

/** Conserva lo que se está escribiendo ("12,") aunque todavía no sea un número. */
function Numero({ valor, poner, rotulo: r, vacio }: { valor: number | null; poner: (v: number | null) => void; rotulo: string; vacio: string }) {
  const [t, setT] = useState<string | null>(null);
  const leer = (x: string) => { const v = Dec.leer(x)?.num(); return v === undefined || v < 0 ? null : v; };
  const mostrado = t !== null && leer(t) === valor ? t : valor === null ? (t !== null && !leer(t) ? t : '') : String(valor).replace('.', ',');
  return <input inputMode="decimal" aria-label={r} value={mostrado} placeholder={vacio} onChange={(x) => { setT(x.target.value); poner(leer(x.target.value)); }} onBlur={() => setT(null)} />;
}

function Potencia({ e, r, sel, poner }: { e: Entidad; r: Resultado; sel: Seleccion; poner: (s: Seleccion) => void }) {
  const l = limites(e);
  const cfgs = lista(e.campos.configuraciones);
  const ref = e.campos.referencia && typeof e.campos.referencia === 'object' && !Array.isArray(e.campos.referencia) ? e.campos.referencia : {};
  const refU = typeof ref.unidades === 'number' ? ref.unidades : null;
  const [enU, setEnU] = useState(false);
  const { estado: s } = useMesa();
  if (!l && !cfgs.length) return null;
  const fijar = (p: number | null) => poner({ ...sel, potencia: p, configuracion: null });
  const tope = l ? l.teorica ?? (l.unidad === '%' ? 100 : Math.max(l.validada ?? 0, l.base ?? 0, ...gastables(s).map((x) => Math.floor(saldo(s, x.id)?.num() ?? 0)))) : 0;
  const piso = l?.minima ?? 0;
  const factor = l?.unidad === '%' && refU !== null && enU ? refU / 100 : 1;
  return (
    <fieldset className="potencia"><legend>Potencia</legend>
      {cfgs.length > 0 && <div className="fichas">{cfgs.map((c) => <button key={texto(c.id)} type="button" aria-pressed={r.configuracion === c} onClick={() => (r.configuracion === c && l?.unidad !== '%' ? poner({ ...sel, configuracion: null, potencia: l?.base ?? null }) : poner({ ...sel, configuracion: texto(c.id), potencia: typeof c.potencia === 'number' ? c.potencia : null, supuestos: {} }))}>{texto(c.nombre)}{c.version ? <small> {texto(c.version)}</small> : null}</button>)}</div>}
      {l && <>
        <input type="range" aria-label="Potencia" min={piso} max={tope} step={tope > 500 ? 1 : 0.5} value={sel.potencia ?? piso} onChange={(x) => fijar(Number(x.target.value))} />
        <div className="junto"><Numero rotulo="Potencia exacta" valor={sel.potencia === null ? null : Math.round(sel.potencia * factor * 100) / 100} poner={(v) => fijar(v === null ? null : v / factor)} vacio="Sin elegir" />
          {l.unidad === '%' && refU !== null ? <select aria-label="Unidad" value={enU ? 'u' : '%'} onChange={(x) => setEnU(x.target.value === 'u')}><option>%</option><option>u</option></select> : <span className="unidad">{l.unidad}</span>}</div>
        <div className="fichas">
          {l.minima !== null && <button type="button" onClick={() => fijar(l.minima)}>Mínima</button>}{l.base !== null && <button type="button" onClick={() => fijar(l.base)}>Base</button>}
          {l.validada !== null && <button type="button" onClick={() => fijar(l.validada)}>Máxima validada</button>}
          <button type="button" onClick={() => fijar(Math.min(tope, (l.validada ?? l.base ?? piso) + (l.unidad === '%' ? 5 : 50)))}>Experimental</button></div>
        {l.unidad === '%' && <small className="ayuda">{ref.nombre ? `El 100 % es ${texto(ref.nombre)}${refU !== null ? `: ${n1(refU)} u` : ', sin unidades conocidas'}.` : 'No está definido sobre qué se mide el porcentaje, así que no se convierte a unidades.'}</small>}
      </>}
    </fieldset>
  );
}

function Inverso({ e, sel, poner }: { e: Entidad; sel: Seleccion; poner: (s: Seleccion) => void }) {
  const { estado: s } = useMesa();
  const ops = objetivosDe(e).filter((x) => x !== 'coste');
  const [que, setQue] = useState(ops[0] ?? '');
  const [meta, setMeta] = useState('');
  const m = Dec.leer(meta)?.num();
  const r = useMemo(() => (m === undefined || !que ? null : inversa(s, e, sel, que, m)), [s, e, sel, que, m]);
  if (!ops.length) return null;
  return (
    <details><summary>Buscar por resultado</summary>
      <div className="rejilla"><Campo rotulo="Quiero al menos"><input inputMode="decimal" value={meta} onChange={(x) => setMeta(x.target.value)} /></Campo>
        <Campo rotulo="De"><select value={que} onChange={(x) => setQue(x.target.value)}>{ops.map((o) => <option key={o} value={o}>{o === 'dados' ? 'Dados de daño' : rotulo(o)}</option>)}</select></Campo></div>
      {r?.motivo && <p className="nota">{r.motivo}</p>}
      <ul className="movimientos">{r?.opciones.map((o, i) => <li key={i}><span>{o.nombre}{o.potencia !== null ? `, ${n1(o.potencia)} ${limites(e)?.unidad ?? ''}` : ''}<small>{n1(o.valor)} {que === 'dados' ? 'dados' : rotulo(que).toLowerCase()}. {o.coste ? `${o.coste.ver()} u` : 'Coste sin confirmar'}</small></span><Sello de={o.certeza} /><button type="button" onClick={() => poner(o.seleccion)}>Usar</button></li>)}</ul>
    </details>
  );
}

function EditorParte({ r, sel, poner, quitar }: { r: Resultado; sel: Seleccion; poner: (s: Seleccion) => void; quitar?: () => void }) {
  const e = r.entidad, ms = modalidades(e), { estado: s } = useMesa(), propias = textos(e.campos.naturalezas), cs = lista(e.campos.costes).map((c) => c.concepto);
  const conf = lista(e.campos.costes);
  // si la ficha no dice cuál, se escribe la que se usó
  const elige = !r.configuracion?.naturaleza && (propias.length > 1 || lista(e.campos.componentes).some((c) => typeof c.naturaleza !== 'string'));
  const conocidas = propias.length ? propias : [...new Set(activas(s).flatMap((x) => [...textos(x.campos.naturalezas), ...lista(x.campos.componentes).map((c) => texto(c.naturaleza)), ...(x.campos.tipo === 'naturaleza' ? [texto(x.campos.nombre)] : [])]))].filter(Boolean);
  const contador = (k: 'objetivos' | 'manifestaciones', n: string) => <div className="contador"><span>{n}</span><button type="button" disabled={sel[k] <= 1} onClick={() => poner({ ...sel, [k]: sel[k] - 1 })} aria-label={`Menos ${n.toLowerCase()}`}>−</button><output>{sel[k]}</output><button type="button" onClick={() => poner({ ...sel, [k]: sel[k] + 1 })} aria-label={`Más ${n.toLowerCase()}`}>+</button></div>;
  const desc = r.descuentos.filter((d) => conf.length || r.costes.length);
  return (
    <section className="parte">
      {quitar && <header><h3>{texto(e.campos.nombre)}</h3><button type="button" className="quieto" onClick={quitar}>Quitar</button></header>}
      <p>{texto(e.campos.detalle)}</p>
      {e.campos.limite && <p className="ayuda">Límite: {texto(e.campos.limite)}</p>}
      {ms.length > 1 && <Campo rotulo="Modalidad"><select value={sel.modalidad} onChange={(x) => poner({ ...sel, modalidad: x.target.value })}>{ms.map((m) => <option key={m.id} value={m.id}>{m.nombre || m.momento}</option>)}</select></Campo>}
      {r.modalidad?.datos.condicion && <p className="ayuda">{texto(r.modalidad.datos.condicion)}</p>}
      {elige && <Campo rotulo="Naturaleza"><input list={`nat_${e.id}`} value={sel.naturaleza ?? ''} placeholder="Sin definir" onChange={(x) => poner({ ...sel, naturaleza: x.target.value || null })} /><datalist id={`nat_${e.id}`}>{conocidas.map((x) => <option key={x} value={x} />)}</datalist></Campo>}
      <Potencia e={e} r={r} sel={sel} poner={poner} />
      {cs.includes('por objetivo') && contador('objetivos', 'Objetivos')}{cs.includes('por manifestación') && contador('manifestaciones', 'Manifestaciones')}
      {r.componentes.length > 0 && <ul className="componentes">{r.componentes.map((c) => <Componente key={c.id} c={c} sel={sel} poner={poner} />)}</ul>}
      {(r.propiedades.length > 0 || r.ataque !== undefined || r.salvacion) && <dl className="datos-tecnica">
        {r.ataque !== undefined && <div><dt>Ataque</dt><dd>{r.ataque === null ? 'Sin confirmar' : `1d20 ${conSigno(r.ataque)}`}</dd></div>}
        {(r.salvacion || r.cd !== undefined) && <div><dt>Salvación</dt><dd>{r.salvacion} {r.cd == null ? 'CD sin confirmar' : `CD ${r.cd}`}</dd></div>}
        {r.propiedades.map((p) => <div key={p.nombre}><dt>{rotulo(p.nombre)}</dt><dd>{typeof p.valor === 'number' ? n1(p.valor) : verValor(p.valor)} {p.certeza !== 'confirmado' && <Sello de={p.certeza} />}</dd></div>)}</dl>}
      <ul className="costes">
        {r.costes.map((c) => <li key={c.id}><span>{c.concepto}{c.nota && <small>{c.nota}</small>}{c.descuentos.map((d) => <small key={d.nombre}>{d.nombre}: −{d.quita.ver()} u</small>)}</span><output>{c.efectivo ? `${c.efectivo.ver()} u` : '¿?'}</output><Sello de={c.certeza} /></li>)}
        {!r.costes.length && <li><span>No cuesta energía</span></li>}
      </ul>
      {(r.faltaCoste.length > 0 || sel.aporte !== null) && <Campo rotulo="Energía que aportás (u)" ayuda="Si no la cargás, se registra con el coste pendiente y no se descuenta nada."><Numero rotulo="Energía que aportás" valor={sel.aporte} poner={(aporte) => poner({ ...sel, aporte })} vacio="Sin confirmar" /></Campo>}
      {desc.length > 0 && <details><summary>Descuentos ({desc.filter((d) => sel.descuentos.includes(d.clave)).length} de {desc.filter((d) => d.situacion === 'disponible').length})</summary>
        <ul className="partes">{desc.map((d) => <li key={d.clave}><label><input type="checkbox" disabled={d.situacion !== 'disponible'} checked={sel.descuentos.includes(d.clave)} onChange={(x) => poner({ ...sel, descuentos: x.target.checked ? [...sel.descuentos, d.clave] : sel.descuentos.filter((y) => y !== d.clave) })} /><span><b>{d.nombre}</b><small>{d.de}. {mayus(d.clase)}. {d.condicion}</small>{d.situacion !== 'disponible' && <small>{d.situacion === 'ya incluido' ? 'El coste ya lo trae: no se aplica otra vez.' : d.situacion === 'no corresponde' ? `Afecta solo a ${textos(d.datos.conceptos).join(' y ')}, y esta técnica no tiene ese coste separado.` : d.situacion === 'informativo' ? 'No baja el coste al ejecutar.' : 'Falta su magnitud.'}</small>}{d.situacion === 'disponible' && d.datos.duda === true && <small>No consta si el coste ya lo incluye: el total queda estimado.</small>}</span><output>{d.magnitud}</output></label></li>)}</ul></details>}
      <Inverso e={e} sel={sel} poner={poner} />
    </section>
  );
}

const comoValor = (x: unknown) => JSON.parse(JSON.stringify(x)) as Valor;
const leerPartes = (v: Valor | undefined): Parte[] => (Array.isArray(v) ? (v as unknown as Parte[]).filter((p) => p && typeof p === 'object' && typeof p.id === 'string') : []);

/** Se puede abrir y tocar todo sin gastar nada. Solo Ejecutar consume. */
export function HojaTecnica({ id, modalidad, cerrar, resolver }: { id: string; modalidad: string; cerrar: () => void; resolver: (id: string) => void }) {
  const { estado: s } = useMesa();
  const e = s.entidades.get(id)!;
  const compuesta = leerPartes(e.campos.partes).filter((p) => s.entidades.has(p.id));
  const [partes, setPartes] = useState<Parte[]>(() => (compuesta.length ? compuesta : [{ id, seleccion: inicial(e, modalidad) }]));
  const reservas = gastables(s);
  const propia = reservas.length === 1 ? reservas[0] : reservas.find((r) => texto(r.campos.perspectiva) === texto(e.campos.perspectiva));
  const [reserva, setReserva] = useState(() => { const d = reservaDe(s, texto(e.campos.paga) || texto(e.campos.reserva)); return reservas.some((r) => r.id === d) ? d : propia?.id ?? ''; });
  const [suma, setSuma] = useState('');
  const est = partes.some((p) => p.id === id) ? lista(e.campos.estados) : [];
  const previo = texto(e.campos.estado_activo);
  const [queda, setQueda] = useState(previo && previo !== 'inactiva' ? previo : est.length ? texto(est[0]!.id) : '');
  const [nombre, setNombre] = useState<string | null>(null);
  const c = resolverCompuesta(s, partes);
  const varias = partes.length > 1;
  const mod = modalidades(e).find((m) => m.id === modalidad);
  const no = mod ? impedimento(s, e, mod) : null;
  // '' = todavía no eligió; 'no' = decidió no cobrar
  const paga = reserva === 'no' ? '' : reserva;
  const disp = paga ? disponible(s, paga) : null;
  const cobra = !!paga && !!c.total && c.total.cmp(Dec.cero) > 0;
  const resta = disp && c.total ? disp.menos(c.total) : null;
  const sinElegir = !reserva && !!c.total && c.total.cmp(Dec.cero) > 0;
  const falta = cobra && (!resta || resta.cmp(Dec.cero) < 0);
  const sinRecurso = c.usa.find((u) => (saldo(s, u.recurso)?.num() ?? 0) < (u.cantidad ?? 1));
  const experimental = c.experimental.length > 0;
  const pend = c.partes.some((r) => r.certeza === 'pendiente');
  const poner = (i: number, sel: Seleccion) => setPartes(partes.map((p, j) => (j === i ? { ...p, seleccion: sel } : p)));
  const guardadas = deTipo(s, 'combinación').filter((g) => leerPartes(g.campos.partes)[0]?.id === partes[0]!.id && g.id !== id);
  const nombres = varias ? c.partes.map((r) => texto(r.entidad.campos.nombre)).join(' + ') : texto(e.campos.nombre);
  const resumen = c.partes.map((r) => `${texto(r.entidad.campos.nombre)}${r.seleccion.potencia !== null ? ` a ${n1(r.seleccion.potencia)} ${limites(r.entidad)?.unidad ?? ''}` : ''}${r.configuracion ? ` (${texto(r.configuracion.nombre)})` : ''}: ${r.componentes.map((x) => `${x.nombre} ${x.dados ?? 'sin adjudicar'}`).join(', ') || 'sin dados'}; coste ${r.total ? `${r.total.ver()} u` : 'sin confirmar'}`).join('\n');
  const candidatas = [...new Map(biblioteca(s).filter((b) => esTecnica(b.entidad) && !b.entidad.campos.partes && !partes.some((p) => p.id === b.entidad.id)).map((b) => [b.entidad.id, b.entidad])).values()].sort((a, b) => texto(a.campos.nombre).localeCompare(texto(b.campos.nombre), 'es'));
  const ejecutar = async () => {
    const rid = `ejecucion.${Date.now().toString(36)}`;
    const ok = await mesa.hacer(`${nombres}${cobra ? `, ${c.total!.ver()} u de ${nombreDe(s, paga)}` : ''}`, (x) => {
      const ops: Op[] = [...new Set(c.momentos)].filter((m) => ECONOMIA[m]).flatMap((m) => marcar(x, m));
      if (cobra) ops.push(op.mover(x, paga, c.total!.neg()));
      c.usa.forEach((u) => ops.push(op.mover(x, u.recurso, Dec.de(-(u.cantidad ?? 1)))));
      c.partes.forEach((r) => { const a = texto(r.modalidad?.datos.activa); if (a && x.entidades.has(a) && !(est.length && r.entidad.id === id)) ops.push(op.fijar(x, a, 'activo', true)); });
      if (est.length) ops.push(...cambiarEstado(x, e, queda));
      if (est.length && paga && texto(e.campos.paga) !== paga) ops.push(op.fijar(x, id, 'paga', paga));
      ops.push(op.crear(rid, 'ejecución', nombres, {
        partes: comoValor(partes), reserva: paga || null, coste_u: c.total ? c.total.num() : null, cobrado: cobra, ...(c.total ? {} : { liquidacion: 'pendiente' }), experimental: experimental || pend, resuelta: !c.partes.some((r) => r.componentes.length), detalle: resumen,
        dia: campo(x, deTipo(x, 'personaje')[0]?.id ?? '', 'dia') ?? null, ronda: campo(x, 'combate', 'ronda') ?? null,
      }));
      return ops;
    });
    if (ok && c.partes.some((r) => r.componentes.length)) resolver(rid); else if (ok) cerrar();
  };
  const guardar = () => {
    const p0 = c.partes[0]!;
    void mesa.hacer(`Configuración guardada: ${nombre}`, () => [op.crear(`combinacion.${Date.now().toString(36)}`, 'combinación', nombre!.trim(), {
      partes: comoValor(partes), reserva: paga || null, favorito: true, estado: experimental || pend ? 'experimental' : 'adjudicada', detalle: resumen,
      ...(varias ? { ejecucion: [{ id: 'unica', momento: p0.modalidad?.momento ?? 'acción' }], perspectiva: texto(e.campos.perspectiva), naturalezas: comoValor([...new Set(c.partes.flatMap((r) => textos(r.entidad.campos.naturalezas)))]) } : {}),
    })]);
    setNombre(null);
  };
  return (
    <Hoja titulo={nombres} cerrar={cerrar} ancha>
      {no && <p className="nota">{no}. Podés configurarla igual.</p>}
      {guardadas.length > 0 && <div className="fichas">{guardadas.map((g) => <button key={g.id} onClick={() => setPartes(leerPartes(g.campos.partes))}>{texto(g.campos.nombre)}</button>)}</div>}
      {partes.map((p, i) => { const r = c.partes[i]; return r && <EditorParte key={p.id} r={r} sel={p.seleccion} poner={(x) => poner(i, x)} quitar={varias ? () => setPartes(partes.filter((_, j) => j !== i)) : undefined} />; })}
      {est.length > 0 && <Campo rotulo="Después queda"><select value={queda} onChange={(x) => setQueda(x.target.value)}><option value="inactiva">Inactiva</option>{est.map((x) => <option key={texto(x.id)} value={texto(x.id)}>{texto(x.nombre)}: {porMin(x)}</option>)}</select></Campo>}
      {candidatas.length > 0 && <Campo rotulo="Combinar con"><span className="junto"><select value={suma} onChange={(x) => setSuma(x.target.value)}><option value="">Elegí otra técnica</option>{candidatas.map((x) => <option key={x.id} value={x.id}>{texto(x.campos.nombre)}{x.campos.perspectiva ? ` (${texto(x.campos.perspectiva)})` : ''}</option>)}</select><button disabled={!suma} onClick={() => { setPartes([...partes, { id: suma, seleccion: inicial(s.entidades.get(suma)!) }]); setSuma(''); }}>Sumar</button></span></Campo>}
      {c.impide.map((x) => <p key={x} className="nota">{x}.</p>)}
      {experimental && <div className="nota"><Sello de="experimental" /> {c.experimental.join('. ')}.</div>}
      <div className="cierre">
        <Campo rotulo="Paga"><select value={reserva} onChange={(x) => setReserva(x.target.value)}><option value="">Elegí qué reserva paga</option><option value="no">No cobrar ahora</option>{reservas.map((r) => <option key={r.id} value={r.id}>{texto(r.campos.nombre)}: {disponible(s, r.id)?.ver() ?? 'desconocido'} u</option>)}</select></Campo>
        <dl><div><dt>Coste total</dt><dd>{c.total ? `${c.total.ver()} u` : 'Pendiente'}</dd></div><div><dt>Te queda</dt><dd>{resta ? `${resta.ver()} u` : '—'}</dd></div></dl>
        {c.usa.length > 0 && <p>Usa {c.usa.map((u) => `${u.cantidad ?? 1} de ${nombreDe(s, u.recurso)}`).join(' y ')}.</p>}
        {varias && <p className="ayuda">Economía: {c.momentos.join(', ')}.</p>}
        {!c.total && <p className="nota">No hay precio confirmado. Si seguís, queda en Por liquidar y no se descuenta nada hasta que cargues el importe.</p>}
        {falta && <p className="nota">La energía disponible no alcanza.</p>}{sinRecurso && <p className="nota">No te queda {nombreDe(s, sinRecurso.recurso)}.</p>}
        <div className="botones"><button className="principal" disabled={falta || sinElegir || !!sinRecurso || c.impide.length > 0} onClick={() => void ejecutar()}>{c.total ? 'Ejecutar' : 'Registrar sin cobrar'}</button><button onClick={cerrar}>Cancelar</button>
          <button onClick={() => setNombre(nombre === null ? nombres : null)}>Guardar configuración</button>
          {(experimental || pend) && <button onClick={() => void copiar(`Pido adjudicación para esta ejecución:\n${resumen}\n${c.experimental.length ? `Es experimental porque: ${c.experimental.join('; ')}.\n` : ''}Necesito: dados o efecto de cada componente, coste en unidades, CD o ataque si corresponde y qué pasa con lo que no esté cubierto.`, 'El pedido para el DM quedó')}>Pedir adjudicación</button>}</div>
        {nombre !== null && <Campo rotulo="Nombre"><span className="junto"><input autoFocus value={nombre} onChange={(x) => setNombre(x.target.value)} /><button disabled={!nombre.trim()} onClick={guardar}>Guardar</button></span></Campo>}
      </div>
    </Hoja>
  );
}

const ESPERAS = (s: Estado) => [...new Set(deTipo(s, 'recurso').map((r) => r.campos.recarga_resta_s).filter((x): x is number => typeof x === 'number'))];

/** Qué pasó en la mesa: impactos, convergencias y daño por naturaleza. */
export function HojaResolver({ id, cerrar }: { id: string; cerrar: () => void }) {
  const { estado: s, dadosDigitales } = useMesa();
  const e = s.entidades.get(id);
  const [imp, setImp] = useState<Record<string, boolean>>({}), [conf, setConf] = useState<Record<string, boolean>>({});
  const [val, setVal] = useState<Record<string, string>>({}), [dm, setDm] = useState<Record<string, string>>({});
  const [nota, setNota] = useState(texto(e?.campos.resolucion_dm));
  if (!e) return null;
  const rs = resolverCompuesta(s, leerPartes(e.campos.partes)).partes;
  const de = (r: Resultado, o: Record<string, boolean>) => Object.fromEntries(r.componentes.map((c) => [c.id, o[`${r.entidad.id}/${c.id}`] === true]));
  const filas = rs.flatMap((r) => { const on = new Set(aplican(r, de(r, imp), de(r, conf)).map((c) => c.id)); return r.componentes.map((c) => ({ r, c, k: `${r.entidad.id}/${c.id}`, on: on.has(c.id), puede: c.requiere.every((q) => on.has(q)) })); });
  const total = new Map<string, number>();
  filas.filter((f) => f.on).forEach((f) => { const v = Dec.leer(val[f.k] ?? ''); if (v) { const n = `${f.c.funcion === 'daño' ? '' : `${f.c.funcion}, `}${f.c.naturaleza ?? 'sin definir'}`; total.set(n, (total.get(n) ?? 0) + v.num()); } });
  const guardar = () => {
    void mesa.hacer(`Resultado de ${texto(e.campos.nombre)}: ${[...total].map(([k, v]) => `${v} ${k}`).join(', ') || 'sin daño'}`, (x) => {
      const ops: Op[] = [op.fijar(x, id, 'resuelta', true), op.fijar(x, id, 'resolucion_dm', nota.trim() || null), op.fijar(x, id, 'resultado', comoValor(filas.map((f) => ({ componente: f.c.nombre, naturaleza: f.c.naturaleza, dados: dm[f.k] || f.c.dados, aplicado: f.on, valor: f.on ? Dec.leer(val[f.k] ?? '')?.num() ?? null : 0 }))))];
      // lo que adjudicó el DM pasa a la tabla de la técnica
      for (const r of rs) {
        const nuevos = Object.fromEntries(r.componentes.filter((c) => leerFormula(dm[`${r.entidad.id}/${c.id}`] ?? '')).map((c) => [c.id, escribirFormula(leerFormula(dm[`${r.entidad.id}/${c.id}`]!)!)]));
        if (!Object.keys(nuevos).length) continue;
        const l = limites(r.entidad), p = r.seleccion.potencia;
        ops.push(op.fijar(x, r.entidad.id, 'configuraciones', [...lista(r.entidad.campos.configuraciones), { id: `adj_${Date.now().toString(36)}`, nombre: p !== null ? `${n1(p)} ${l?.unidad ?? ''}`.trim() : 'Adjudicada', potencia: p, ...(r.total ? { coste_u: r.total.num() } : {}), componentes: nuevos, estado: 'confirmado', fuente: `Adjudicación del ${new Date().toLocaleDateString('es-AR')}` }]));
        if (l && p !== null && (l.validada === null || p > l.validada)) ops.push(op.fijar(x, r.entidad.id, 'limites', { ...(r.entidad.campos.limites as Record<string, Valor>), maxima_validada: p }));
      }
      return ops;
    });
    cerrar();
  };
  return (
    <Hoja titulo={`Resolver ${texto(e.campos.nombre)}`} cerrar={cerrar} ancha>
      <p className="ayuda">{e.campos.cobrado === true ? `Ya se descontaron ${n1(e.campos.coste_u as number)} u.` : 'No se descontó energía.'} Marcá lo que pasó y cargá los resultados.</p>
      <ul className="resolver">{filas.map(({ c, k, on, puede }) => (
        <li key={k} className={on ? '' : 'fuera'}>
          <div><b>{c.nombre}</b><small>{[c.dados ?? dm[k] ?? 'Dados sin adjudicar', mayus(c.naturaleza ?? 'naturaleza sin definir'), c.condicion].filter(Boolean).join('. ')}</small></div>
          {c.impacto && <label className="tilde"><input type="checkbox" checked={imp[k] === true} onChange={(x) => setImp({ ...imp, [k]: x.target.checked })} />Impactó</label>}
          {c.confirmar && <label className="tilde"><input type="checkbox" disabled={!puede} checked={puede && conf[k] === true} onChange={(x) => setConf({ ...conf, [k]: x.target.checked })} />{c.confirmar}</label>}
          {!c.formula && <label className="campo"><span>Dados que adjudicó el DM</span><input value={dm[k] ?? ''} placeholder="Todavía no" onChange={(x) => setDm({ ...dm, [k]: x.target.value })} /></label>}
          {on && <span className="junto"><input inputMode="numeric" aria-label={`Resultado de ${c.nombre}`} placeholder="Total" value={val[k] ?? ''} onChange={(x) => setVal({ ...val, [k]: x.target.value })} />{dadosDigitales && (c.formula ?? leerFormula(dm[k] ?? '')) && <button onClick={() => setVal({ ...val, [k]: String(tirar((c.formula ?? leerFormula(dm[k] ?? ''))!).total) })}>Tirar</button>}</span>}
        </li>))}</ul>
      <dl className="datos-tecnica">{[...total].map(([k, v]) => <div key={k}><dt>{mayus(k)}</dt><dd><strong>{n1(v)}</strong></dd></div>)}</dl>
      {total.size > 1 && <p className="ayuda">Van separados porque una resistencia puede afectar a uno solo.</p>}
      {Object.values(dm).some((x) => leerFormula(x)) && <p className="nota">Los dados adjudicados se guardan en la técnica como configuración confirmada para esa potencia.</p>}
      <Campo rotulo="Resolución del DM"><textarea rows={2} value={nota} onChange={(x) => setNota(x.target.value)} /></Campo>
      <div className="botones"><button className="principal" onClick={guardar}>Guardar resultado</button><button onClick={cerrar}>Resolver después</button></div>
    </Hoja>
  );
}
export function PorResolver({ abrir }: { abrir: (h: string) => void }) {
  const { estado: s } = useMesa();
  const l = deTipo(s, 'ejecución').filter((e) => e.campos.resuelta === false);
  if (!l.length) return null;
  return <section className="por-resolver"><header><h2>Por resolver</h2></header><ul className="movimientos">{l.map((e) => <li key={e.id}><span>{texto(e.campos.nombre)}<small>{e.campos.coste_u === null ? 'Coste pendiente' : `${n1(e.campos.coste_u as number)} u`}</small></span><button onClick={() => abrir(`resolver:${e.id}`)}>Resolver</button></li>)}</ul></section>;
}

export function Sostenidas({ abrir }: { abrir: (h: string) => void }) {
  const { estado: s } = useMesa();
  const ss = sostenidas(s), bs = balances(s);
  const est = ss.filter((x) => x.clase === 'estado'), pro = ss.filter((x) => x.clase === 'proyectos');
  const quien = bs.filter((b) => b.genera || ss.some((x) => x.reserva === b.reserva.id));
  if (!quien.length && !ss.length) return null;
  return (
    <section className="sostenidas">
      <header><h2>Energía en curso</h2><button onClick={() => abrir('tiempo')}>Avanzar tiempo</button></header>
      <ul className="movimientos">{quien.map((b) => <li key={b.reserva.id}><span>{texto(b.reserva.campos.nombre)}<small>Genera {b.genera?.ver() ?? '¿?'}, consume {b.consume.ver()} u/min{b.desconocidos ? `, más ${b.desconocidos} sin confirmar` : ''}</small></span><output>{b.neto ? `${b.neto.cmp(Dec.cero) >= 0 ? '+' : ''}${b.neto.ver()} u/min` : '¿?'}{b.autonomia && <small>alcanza {n1(Math.floor(b.autonomia.num()))} min</small>}</output></li>)}</ul>
      {ss.length > 0 && <ul className="activas">{pro.map((x) => <li key={x.clave}><button className="enlace" onClick={() => abrir(`proyectos:${x.entidad.id}`)}>{texto(x.entidad.campos.nombre)}</button><span>{x.detalle}</span><small>{x.porMinuto ? `${x.porMinuto.ver()} u/min en total` : 'Tarifa sin confirmar: no se cobra'}</small></li>)}{est.map((x) => <li key={x.entidad.id}>{modalidades(x.entidad).length ? <button className="enlace" onClick={() => abrir(`tecnica:${x.entidad.id}:${modalidades(x.entidad)[0]!.id}`)}>{texto(x.entidad.campos.nombre)}</button> : <b>{texto(x.entidad.campos.nombre)}</b>}
        <select aria-label={`Estado de ${texto(x.entidad.campos.nombre)}`} value={texto(x.entidad.campos.estado_activo)} onChange={(v) => void mesa.hacer(`${texto(x.entidad.campos.nombre)}: ${v.target.selectedOptions[0]!.textContent}`, (y) => cambiarEstado(y, x.entidad, v.target.value))}><option value="inactiva">Inactiva</option>{lista(x.entidad.campos.estados).map((o) => <option key={texto(o.id)} value={texto(o.id)}>{texto(o.nombre)}</option>)}</select>
        <small>{x.porMinuto ? `${x.porMinuto.ver()} u/min` : 'Consumo sin confirmar'}{x.reserva ? ` de ${nombreDe(s, x.reserva)}` : ', sin reserva asignada'}{x.entidad.campos.estado_por_confirmar === true && <>. Es el último estado conocido. <button className="enlace" onClick={() => void mesa.hacer(`${texto(x.entidad.campos.nombre)}: sigue en ${x.detalle.toLowerCase()}`, (y) => cambiarEstado(y, x.entidad, texto(x.entidad.campos.estado_activo)))}>Sigue igual</button></>}</small></li>)}</ul>}
    </section>
  );
}
export function HojaTiempo({ cerrar }: { cerrar: () => void }) {
  const { estado: s } = useMesa();
  const [t, setT] = useState('60'), [u, setU] = useState('1');
  const [fuera, setFuera] = useState<string[]>([]);
  const n = Dec.leer(t);
  const seg = n && n.cmp(Dec.cero) > 0 ? n.por(Dec.de(u)) : null;
  const a = seg ? avanzar(s, seg, fuera) : null, ls = a?.lineas ?? [];
  const rapido = (x: string, un: string) => { setT(x); setU(un); };
  return (
    <Hoja titulo="Avanzar tiempo" cerrar={cerrar}>
      <p className="ayuda">El tiempo de campaña solo corre cuando lo avanzás vos.</p>
      <div className="fichas"><button onClick={() => rapido('6', '1')}>1 ronda</button>{ESPERAS(s).map((x) => <button key={x} onClick={() => rapido(String(x), '1')}>{x} s de recarga</button>)}<button onClick={() => rapido('1', '60')}>1 minuto</button><button onClick={() => rapido('10', '60')}>10 minutos</button><button onClick={() => rapido('1', '3600')}>1 hora</button></div>
      <Campo rotulo="Cuánto"><span className="junto"><input inputMode="decimal" className="cifra" value={t} onChange={(x) => setT(x.target.value)} /><select aria-label="Unidad de tiempo" value={u} onChange={(x) => setU(x.target.value)}><option value="1">segundos</option><option value="60">minutos</option><option value="3600">horas</option><option value="86400">jornadas</option></select></span></Campo>
      <ul className="partes">{ls.map((l) => <li key={l.clave}><label><input type="checkbox" disabled={!l.delta} checked={!!l.delta && !fuera.includes(l.clave)} onChange={(x) => setFuera(x.target.checked ? fuera.filter((y) => y !== l.clave) : [...fuera, l.clave])} /><span><b>{l.concepto}</b><small>{nombreReserva(s, l.reserva)}{l.delta ? '' : l.reserva ? '. Consumo sin confirmar: no se cobra' : '. No se cobra'}</small></span><output>{l.delta ? `${l.delta.cmp(Dec.cero) >= 0 ? '+' : ''}${l.delta.ver()}` : '¿?'}</output></label></li>)}</ul>
      {a?.reservas.map((r) => <p key={r.id}><b>{nombreDe(s, r.id)}</b>: {r.antes.ver()} a {r.despues.ver()} u{r.excedente.cmp(Dec.cero) > 0 && <small className="ayuda"> Llega al máximo: {r.excedente.ver()} u no se acumulan.</small>}</p>)}
      {a?.recargas.map((r) => <p key={r.id}><b>{nombreDe(s, r.id)}</b>: {r.vuelve ? 'recupera su carga' : `le faltan ${r.resta} s`}</p>)}
      {a?.frena && <p className="nota">{a.frena.cmp(Dec.cero) > 0 ? `A los ${a.frena.ver()} s se llega a la energía protegida.` : 'Ya no queda energía disponible.'} Frená algún gasto o consultá al DM antes de seguir. {a.frena.cmp(Dec.de(1)) >= 0 && <button className="enlace" onClick={() => rapido(String(Math.floor(a.frena!.num())), '1')}>Avanzar solo hasta ahí</button>}</p>}
      <div className="botones"><button className="principal" disabled={!a || !!a.frena} onClick={() => {
        void mesa.hacer(`Pasan ${t} ${{ 1: 'segundos', 60: 'minutos', 3600: 'horas', 86400: 'jornadas' }[Number(u)]}`, (x) => aplicarAvance(x, avanzar(x, seg!, fuera), fuera));
        cerrar();
      }}>Avanzar</button></div>
    </Hoja>
  );
}

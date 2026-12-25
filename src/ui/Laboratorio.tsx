import { useState } from 'react';
import { tirarDado, type Modo } from '../nucleo/dados.ts';
import { Dec } from '../nucleo/decimal.ts';
import { cambiarProyecto, cargaProyectos, gestores, impideActivar, nuevoProyecto, proyectosDe, type SituacionProyecto } from '../nucleo/proyectos.ts';
import { anunciar, calcularPrueba, facultad, impideImpulso, impulsoEn, pruebas, resolverPrueba, type Anuncio, type Tirada } from '../nucleo/pruebas.ts';
import { activas, deTipo, nombreDe, op, texto, type Entidad, type Estado } from '../nucleo/registro.ts';
import { conSigno } from '../nucleo/reglas.ts';
import { impideRecargar, iniciarRecarga, liquidar, recargaDe, reservaDe, reservas, saldoDe, disponible, porLiquidar } from '../nucleo/tiempo.ts';
import { Campo, Hoja } from './comunes.tsx';
import { mesa, useMesa } from './mesa.ts';

const entero = (t: string) => (/^\s*[-−+]?\d+\s*$/.test(t) ? Number(t.replace('−', '-')) : null);
export const esPrototipo = (e: Entidad) => !Array.isArray(e.campos.ejecucion) && (texto(e.campos.categoria).toLowerCase() === 'laboratorio');

export function Laboratorio({ abrir }: { abrir: (h: string) => void }) {
  const { estado: s } = useMesa();
  const f = facultad(s), gs = gestores(s), ps = pruebas(s), abiertas = ps.filter((p) => p.campos.situacion === 'anunciada');
  const proto = activas(s).filter(esPrototipo).sort((a, b) => texto(a.campos.nombre).localeCompare(texto(b.campos.nombre), 'es'));
  return (
    <div className="laboratorio">
      <div className="bloque"><header><h3>Pruebas de investigación</h3><button onClick={() => abrir('prueba')}>Nueva prueba</button></header>
        <ul className="movimientos">{abiertas.map((p) => <li key={p.id}><span>{texto(p.campos.nombre)}<small>CD {texto(p.campos.cd)}, {conSigno(p.campos.modificador as number)}{p.campos.perspectiva ? `, ${texto(p.campos.perspectiva)}` : ''}</small></span><button onClick={() => abrir(`prueba:${p.id}`)}>Tirar</button></li>)}
          {ps.filter((p) => p.campos.situacion === 'resuelta').slice(-5).reverse().map((p) => <li key={p.id}><span>{texto(p.campos.nombre)}<small>{texto(p.campos.resultado_dm) || 'Sin adjudicación del DM'}</small></span><button className="quieto" onClick={() => abrir(`prueba:${p.id}`)}>{texto(p.campos.total)}/{texto(p.campos.cd)}</button></li>)}
          {!ps.length && <li className="vacio">Anunciá la CD y el modificador antes de tirar. Quedan fijos.</li>}</ul>
        {f && <p className="ayuda">Impulsos disponibles: {saldoDe(s, f.recurso)?.ver(0) ?? '¿?'}. Uno por descubrimiento.</p>}</div>
      {gs.map((g) => { const c = cargaProyectos(s, g); return (
        <div key={g.id} className="bloque"><header><h3>{texto(g.campos.nombre)}</h3><button onClick={() => abrir(`proyectos:${g.id}`)}>Abrir gestor</button></header>
          <p className="ayuda">{c.activos} de {c.plazas} plazas. {c.porMinuto ? `Gastan ${c.porMinuto.ver()} u/min en total` : 'Gasto sin confirmar'}{c.suspendidos ? `. ${c.suspendidos} en pausa, tarifa ${c.suspendidoPorMinuto ? `${c.suspendidoPorMinuto.ver()} u/min` : 'sin confirmar'}` : ''}.</p>
          <ul className="movimientos">{proyectosDe(s, g.id).filter((p) => p.campos.situacion !== 'archivado').map((p) => <li key={p.id}><span>{texto(p.campos.nombre)}{p.campos.revision === true && <small>Espera revisión del DM</small>}</span><em>{texto(p.campos.situacion)}</em></li>)}</ul></div>); })}
      {proto.length > 0 && <details><summary>Prototipos ({proto.length})</summary><p className="ayuda">Experimentales o simulados. No se ejecutan ni dan bonificaciones.</p>
        <ul className="movimientos">{proto.map((p) => <li key={p.id}><span>{texto(p.campos.nombre)}<small>{texto(p.campos.limite) || texto(p.campos.detalle)}</small></span><a className="enlace" href={`#codice/${encodeURIComponent(p.id)}`}>Ficha</a></li>)}</ul></details>}
    </div>
  );
}

export function HojaProyectos({ id, cerrar }: { id: string; cerrar: () => void }) {
  const { estado: s } = useMesa();
  const [n, setN] = useState(''), [ed, setEd] = useState<string | null>(null);
  const g = s.entidades.get(id)!, c = cargaProyectos(s, g), no = impideActivar(s, id);
  const pasar = (p: Entidad, a: SituacionProyecto) => void mesa.hacer(`${texto(p.campos.nombre)}: ${a}`, (x) => cambiarProyecto(x, p.id, a));
  const con = (k: number) => cargaProyectos(s, g, k).porMinuto?.ver() ?? '¿?';
  return (
    <Hoja titulo={texto(g.campos.nombre)} cerrar={cerrar} ancha>
      <p>{c.activos} de {c.plazas} plazas ocupadas. Todos juntos gastan <b>{c.porMinuto ? `${c.porMinuto.ver()} u/min` : 'una cantidad sin confirmar'}</b>.</p>
      <p className="ayuda">Con {Array.from({ length: c.plazas }, (_, i) => `${i + 1}: ${con(i + 1)}`).join('; con ')}. Abrir el gestor no gasta. Se cobra al avanzar el tiempo.</p>
      <ul className="proyectos">{proyectosDe(s, id).map((p) => (
        <li key={p.id} className={p.campos.situacion === 'archivado' ? 'fuera' : ''}>
          <div><b>{texto(p.campos.nombre)}</b><select aria-label={`Situación de ${texto(p.campos.nombre)}`} value={texto(p.campos.situacion)} onChange={(x) => pasar(p, x.target.value as SituacionProyecto)}><option value="activo" disabled={!!no && p.campos.situacion !== 'activo'}>Activo</option><option value="suspendido">En pausa</option><option value="archivado">Archivado</option></select></div>
          {[['progreso', 'Progreso'], ['errores', 'Errores'], ['preguntas', 'Preguntas']].map(([k, t]) => p.campos[k!] ? <small key={k}>{t}: {texto(p.campos[k!])}</small> : null)}
          {ed === p.id ? <Notas p={p} cerrar={() => setEd(null)} /> : <div className="botones"><button onClick={() => setEd(p.id)}>Anotar</button><button aria-pressed={p.campos.revision === true} onClick={() => void mesa.hacer(`${texto(p.campos.nombre)}: ${p.campos.revision === true ? 'revisión resuelta' : 'pide revisión'}`, (x) => [op.fijar(x, p.id, 'revision', p.campos.revision !== true)])}>{p.campos.revision === true ? 'Revisión resuelta' : 'Pedir revisión'}</button></div>}
        </li>))}</ul>
      <Campo rotulo="Asignar un proyecto" ayuda={no ?? 'La integración la decide el DM: un proyecto no da bonificaciones por terminar.'}><span className="junto"><input value={n} disabled={!!no} onChange={(x) => setN(x.target.value)} /><button disabled={!!no || !n.trim()} onClick={() => { void mesa.hacer(`Proyecto nuevo: ${n.trim()}`, (x) => nuevoProyecto(x, id, `proyecto.${Date.now().toString(36)}`, n.trim())); setN(''); }}>Asignar</button></span></Campo>
    </Hoja>
  );
}
function Notas({ p, cerrar }: { p: Entidad; cerrar: () => void }) {
  const [v, setV] = useState({ progreso: texto(p.campos.progreso), errores: texto(p.campos.errores), preguntas: texto(p.campos.preguntas) });
  return <div className="editor">{(['progreso', 'errores', 'preguntas'] as const).map((k) => <Campo key={k} rotulo={k[0]!.toUpperCase() + k.slice(1)}><textarea rows={2} value={v[k]} onChange={(x) => setV({ ...v, [k]: x.target.value })} /></Campo>)}
    <div className="botones"><button className="principal" onClick={() => { void mesa.hacer(`Notas de ${texto(p.campos.nombre)}`, (x) => (['progreso', 'errores', 'preguntas'] as const).filter((k) => v[k] !== texto(p.campos[k])).map((k) => op.fijar(x, p.id, k, v[k].trim() || null))); cerrar(); }}>Guardar</button><button onClick={cerrar}>Cancelar</button></div></div>;
}

export function HojaAnuncio({ cerrar, seguir }: { cerrar: () => void; seguir: (id: string) => void }) {
  const { estado: s } = useMesa();
  const [a, setA] = useState<Anuncio>({ nombre: '', descubrimiento: '', perspectiva: '', cd: 0, modificador: 0, modo: 'ventaja', antecedente: 'ninguno' });
  const [cd, setCd] = useState(''), [mod, setMod] = useState('');
  const f = facultad(s), ya = impulsoEn(s, a.descubrimiento), no = ya === 'antecedente' ? null : impideImpulso(s, a.descubrimiento);
  const nCd = entero(cd), nMod = entero(mod), listo = nCd !== null && nMod !== null && !!a.descubrimiento.trim() && !(a.antecedente === 'conservado' && no);
  const previos = [...new Set([...pruebas(s).map((p) => texto(p.campos.descubrimiento)), ...gestores(s).flatMap((g) => proyectosDe(s, g.id).map((p) => texto(p.campos.nombre)))])];
  return (
    <Hoja titulo="Anunciar una prueba" cerrar={cerrar}>
      <p className="ayuda">Todo esto queda fijo antes de los dados. Cancelar no gasta nada.</p>
      <Campo rotulo="Descubrimiento" ayuda="Usá siempre el mismo nombre: así se controla que no se repita un impulso."><input list="descubrimientos" value={a.descubrimiento} onChange={(x) => setA({ ...a, descubrimiento: x.target.value })} /></Campo><datalist id="descubrimientos">{previos.map((x) => <option key={x} value={x} />)}</datalist>
      <Campo rotulo="Prueba (opcional)"><input value={a.nombre} onChange={(x) => setA({ ...a, nombre: x.target.value })} placeholder="Integración" /></Campo>
      <div className="rejilla"><Campo rotulo="CD"><input inputMode="numeric" className="cifra" value={cd} onChange={(x) => setCd(x.target.value)} /></Campo><Campo rotulo="Modificador"><input className="cifra" value={mod} onChange={(x) => setMod(x.target.value)} /></Campo></div>
      <Campo rotulo="Perspectiva"><input value={a.perspectiva} onChange={(x) => setA({ ...a, perspectiva: x.target.value })} /></Campo>
      <div className="solapas" role="tablist">{(['normal', 'ventaja', 'desventaja'] as Modo[]).map((m) => <button key={m} role="tab" aria-selected={a.modo === m} onClick={() => setA({ ...a, modo: m })}>{m[0]!.toUpperCase() + m.slice(1)}</button>)}</div>
      {f && <Campo rotulo="Antecedente" ayuda={ya === 'antecedente' ? 'Ya está conservado para este descubrimiento: consultarlo no gasta.' : a.antecedente === 'conservado' ? no ?? `Gasta 1 impulso y reemplaza al +${f.ordinario}. No se suman.` : 'Si el modificador ya lo incluye, dejalo en ninguno.'}><select value={a.antecedente} onChange={(x) => setA({ ...a, antecedente: x.target.value as Anuncio['antecedente'] })}><option value="ninguno">Ninguno, o ya incluido</option><option value="ordinario">Ordinario, +{f.ordinario}</option><option value="conservado" disabled={!!no}>Conservado, +{f.antecedente}</option></select></Campo>}
      <div className="botones"><button className="principal" disabled={!listo} onClick={() => { const id = `prueba.${Date.now().toString(36)}`; void mesa.hacer(`Prueba anunciada: ${a.descubrimiento}, CD ${nCd}`, (x) => anunciar(x, id, { ...a, cd: nCd!, modificador: nMod! })).then((ok) => ok && seguir(id)); }}>Anunciar</button><button onClick={cerrar}>Cancelar</button></div>
    </Hoja>
  );
}

export function HojaPrueba({ id, cerrar }: { id: string; cerrar: () => void }) {
  const { estado: s, dadosDigitales } = useMesa();
  const [a, setA] = useState(''), [b, setB] = useState(''), [g, setG] = useState(''), [fo, setFo] = useState(''), [fv, setFv] = useState(''), [im, setIm] = useState(false), [iv, setIv] = useState(''), [dm, setDm] = useState('');
  const p = s.entidades.get(id);
  if (!p) return null;
  const f = facultad(s), doble = p.campos.modo !== 'normal', no = impideImpulso(s, texto(p.campos.descubrimiento));
  const fs = deTipo(s, 'fortuna'), sinCarga = (x: Entidad) => !!x.campos.gasta && (saldoDe(s, texto(x.campos.gasta))?.num() ?? 0) < 1;
  const na = entero(a), nb = entero(b), ng = g ? entero(g) : null, nf = entero(fv), ni = entero(iv);
  const listo = na !== null && (!doble || nb !== null) && (!g || ng !== null) && (!fo || nf !== null) && (!im || ni !== null);
  const t: Tirada | null = listo ? { d20: [na, doble ? nb : null], guia: ng, fortuna: fo ? { id: fo, valor: nf! } : null, impulso: im ? ni! : null } : null;
  const d = t ? calcularPrueba(p, t) : null;
  const dado = (n: number, set: (v: string) => void) => dadosDigitales && <button type="button" className="tirar" aria-label={`Tirar d${n}`} onClick={() => set(String(tirarDado(n)))}>d{n}</button>;
  const cabeza = <p>CD <b>{texto(p.campos.cd)}</b>, {conSigno(p.campos.modificador as number)}{p.campos.antecedente_suma ? `, antecedente ${conSigno(p.campos.antecedente_suma as number)}` : ''}{p.campos.perspectiva ? `. ${texto(p.campos.perspectiva)}` : ''}.</p>;
  if (p.campos.situacion === 'resuelta') return (
    <Hoja titulo={texto(p.campos.nombre)} cerrar={cerrar}>{cabeza}
      <p className="gran-total">{texto(p.campos.total)} <small>{p.campos.exito === true ? 'alcanza la CD' : 'no alcanza la CD'}</small></p>
      <p className="ayuda">d20: {(p.campos.d20 as number[]).join(' y ')}, cuenta {texto(p.campos.d20_elegido)}{p.campos.guia ? `. Guía ${texto(p.campos.guia)}` : ''}{p.campos.fortuna ? `. ${texto((p.campos.fortuna as Record<string, string>).nombre)} ${texto((p.campos.fortuna as Record<string, number>).valor)}` : ''}{p.campos.impulso === 'dado' ? `. Impulso ${texto(p.campos.impulso_valor)}` : ''}.</p>
      <Campo rotulo="Qué resolvió el DM"><textarea rows={3} value={dm || texto(p.campos.resultado_dm)} onChange={(x) => setDm(x.target.value)} /></Campo>
      <div className="botones"><button className="principal" disabled={!dm.trim()} onClick={() => { void mesa.hacer(`Adjudicación de ${texto(p.campos.nombre)}`, (x) => [op.fijar(x, id, 'resultado_dm', dm.trim())]); cerrar(); }}>Guardar adjudicación</button></div></Hoja>);
  return (
    <Hoja titulo={texto(p.campos.nombre)} cerrar={cerrar}>{cabeza}
      <div className="rejilla"><Campo rotulo={doble ? 'Primer d20' : 'd20'}><span className="junto"><input inputMode="numeric" className="cifra" value={a} onChange={(x) => setA(x.target.value)} />{dado(20, setA)}</span></Campo>
        {doble && <Campo rotulo="Segundo d20"><span className="junto"><input inputMode="numeric" className="cifra" value={b} onChange={(x) => setB(x.target.value)} />{dado(20, setB)}</span></Campo>}
        <Campo rotulo="Guía, si corresponde"><span className="junto"><input inputMode="numeric" className="cifra" placeholder="1d4" value={g} onChange={(x) => setG(x.target.value)} />{dado(4, setG)}</span></Campo></div>
      <Campo rotulo="Fortuna" ayuda="Una sola por prueba."><select value={fo} onChange={(x) => { setFo(x.target.value); setFv(''); }}><option value="">Ninguna</option>{fs.map((x) => <option key={x.id} value={x.id} disabled={sinCarga(x)}>{texto(x.campos.nombre)} ({texto(x.campos.dado)}){sinCarga(x) ? ', gastada' : ''}</option>)}</select></Campo>
      {fo && <Campo rotulo={`Resultado del ${texto(s.entidades.get(fo)!.campos.dado)}`}><span className="junto"><input inputMode="numeric" className="cifra" value={fv} onChange={(x) => setFv(x.target.value)} />{dado(Number(/d(\d+)/.exec(texto(s.entidades.get(fo)!.campos.dado))?.[1] ?? 6), setFv)}</span></Campo>}
      {f && <><label className="tilde"><input type="checkbox" checked={im} disabled={!!no} onChange={(x) => setIm(x.target.checked)} />{texto(f.entidad.campos.nombre)}: sumar 1d{f.dado}</label><small className="ayuda">{no ?? 'Requiere una interpretación genuina de otro participante. Gasta 1 impulso.'}</small></>}
      {im && f && <Campo rotulo={`Resultado del d${f.dado}`}><span className="junto"><input inputMode="numeric" className="cifra" value={iv} onChange={(x) => setIv(x.target.value)} />{dado(f.dado, setIv)}</span></Campo>}
      <div className="resultado" aria-live="polite"><strong>{d?.total ?? '—'}</strong><span>{d ? `${d.exito ? 'Alcanza' : 'No alcanza'} la CD. ${d.elegido} ${d.partes.map(([k, v]) => `${conSigno(v)} ${k.toLowerCase()}`).join(' ')}` : 'Cargá los dados'}</span>
        <button className="principal" disabled={!t} onClick={() => void mesa.hacer(`${texto(p.campos.nombre)}: ${d!.total} contra ${texto(p.campos.cd)}`, (x) => resolverPrueba(x, id, t!))}>Registrar resultado</button></div>
    </Hoja>
  );
}

/** Botón de recarga de un recurso que se paga y tarda. */
export function Recarga({ id }: { id: string }) {
  const { estado: s } = useMesa();
  const r = recargaDe(s, id);
  if (!r) return null;
  const no = impideRecargar(s, id);
  if (r.resta !== null) return <p className="nota">Recarga en curso: faltan {r.resta} s de campaña. Vuelve sola cuando avances el tiempo.</p>;
  return <p><button disabled={!!no} onClick={() => void mesa.hacer(`Recarga de ${nombreDe(s, id)}: ${r.coste.ver()} u`, (x) => iniciarRecarga(x, id))}>Empezar recarga: {r.coste.ver(0)} u, {r.segundos} s</button> {no && <small className="ayuda">{no}.</small>}</p>;
}

export function PorLiquidar({ abrir }: { abrir: (h: string) => void }) {
  const { estado: s } = useMesa();
  const l = porLiquidar(s);
  if (!l.length) return null;
  return <section className="por-resolver"><header><h2>Por liquidar</h2></header><ul className="movimientos">{l.map((e) => <li key={e.id}><span>{texto(e.campos.nombre)}<small>Ocurrió sin precio confirmado</small></span><button onClick={() => abrir(`liquidar:${e.id}`)}>Liquidar</button></li>)}</ul></section>;
}
export function HojaLiquidar({ id, cerrar }: { id: string; cerrar: () => void }) {
  const { estado: s } = useMesa();
  const e = s.entidades.get(id)!;
  const rs = reservas(s), [r, setR] = useState(e.campos.reserva ? reservaDe(s, texto(e.campos.reserva)) : rs.length === 1 ? rs[0]!.id : ''), [t, setT] = useState('');
  const n = Dec.leer(t), d = r ? disponible(s, r) : null, ok = !!n && n.cmp(Dec.cero) >= 0 && !!d && d.cmp(n) >= 0;
  const cerrarCon = (m: string, f: (x: Estado) => ReturnType<typeof liquidar>) => { void mesa.hacer(m, f); cerrar(); };
  return (
    <Hoja titulo={`Liquidar ${texto(e.campos.nombre)}`} cerrar={cerrar}>
      {e.campos.detalle && <p>{texto(e.campos.detalle)}</p>}
      <Campo rotulo="Importe que confirmó el DM (u)"><input inputMode="decimal" className="cifra" value={t} onChange={(x) => setT(x.target.value)} /></Campo>
      {rs.length > 1 && <Campo rotulo="Paga"><select value={r} onChange={(x) => setR(x.target.value)}><option value="">Elegí una reserva</option>{rs.map((x) => <option key={x.id} value={x.id}>{texto(x.campos.nombre)}</option>)}</select></Campo>}
      {n && d && !ok && <p className="nota">La energía disponible no alcanza.</p>}
      <div className="botones"><button className="principal" disabled={!ok} onClick={() => cerrarCon(`${texto(e.campos.nombre)}: ${n!.ver()} u`, (x) => liquidar(x, id, { importe: n!, reserva: r }))}>Cobrar</button><button onClick={() => cerrarCon(`${texto(e.campos.nombre)}: incluida en una lectura`, (x) => liquidar(x, id, { incluida: true }))}>Ya estaba en una lectura</button></div>
      <small className="ayuda">Se cierra de una de las dos formas, nunca de ambas.</small>
    </Hoja>
  );
}

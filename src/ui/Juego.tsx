import { useState } from 'react';
import { Dec } from '../nucleo/decimal.ts';
import { leerFormula, rango, tirar } from '../nucleo/dados.ts';
import { campo, deTipo, nombreDe, num, op, texto, type Entidad, type Estado } from '../nucleo/registro.ts';
import { cdConcentracion, conSigno, desglose, maximoDe } from '../nucleo/reglas.ts';
import type { Op, Valor } from '../nucleo/tipos.ts';
import { biblioteca, esTecnica, inicial, resolverTecnica, type Modalidad } from '../nucleo/ejecucion.ts';
import { disponible, lecturaConciliada, maximaDe, porLiquidar, protegidaDe } from '../nucleo/tiempo.ts';
import { HojaAnuncio, HojaLiquidar, HojaProyectos, HojaPrueba, Laboratorio, PorLiquidar, Recarga } from './Laboratorio.tsx';
import { MOMENTOS } from '../nucleo/esquema.ts';
import { Filtros, hayFiltro, pasa, SIN_FILTRO, type Filtro } from './Filtros.tsx';
import { Campo, Hoja, HojaDesglose, Icono } from './comunes.tsx';
import { HojaResolver, HojaTecnica, HojaTiempo, PorResolver, Sostenidas } from './Tecnica.tsx';
import { mesa, useMesa } from './mesa.ts';

type Costo = { recurso: string; cantidad: number | null; ensayo?: boolean };
const costosDe = (o: Entidad) => (Array.isArray(o.campos.costos) ? (o.campos.costos as unknown as Costo[]) : []);
export const energias = (s: Estado) => deTipo(s, 'recurso').filter((r) => r.campos.grupo === 'energía');
export const personaje = (s: Estado) => deTipo(s, 'personaje')[0];
const saldoDe = (s: Estado, r: string) => s.saldos.get(r)?.valor ?? null;
export const PV = 'recursos.pv', TEMP = 'recursos.pv_temporales';

/** Una vida al centro y las presencias a los lados: lo que se comparte y lo que no. */
function Constelacion({ abrir }: { abrir: (h: string) => void }) {
  const { estado: s } = useMesa();
  const pv = saldoDe(s, PV), max = maximoDe(s, PV), temp = saldoDe(s, TEMP);
  // además de la energía, un recurso con rumbo propio puede acompañar a la vida
  const libres = [...energias(s).filter((e) => e.campos.protegida !== true), ...deTipo(s, 'recurso').filter((e) => e.campos.grupo !== 'energía' && e.campos.rumbo)];
  const oeste = libres.filter((e) => e.campos.rumbo === 'oeste'), este = libres.filter((e) => e.campos.rumbo === 'este');
  const resto = libres.filter((e) => !oeste.includes(e) && !este.includes(e));
  resto.forEach((e, i) => (i % 2 ? este : oeste).push(e));
  const prot = energias(s).filter((e) => e.campos.protegida === true);
  const lado = (es: Entidad[], clase: string) => (
    <div className={`presencias ${clase}`}>
      {es.map((e) => (
        <button key={e.id} className="presencia" onClick={() => abrir(e.id)}>
          <span className="nombre">{texto(e.campos.nombre)}</span>
          <strong>{saldoDe(s, e.id)?.ver() ?? '¿?'}</strong>
          <small>{[maximaDe(s, e.id) ? `de ${maximaDe(s, e.id)!.ver()}` : '', e.campos.provisional === true ? 'provisional' : e.campos.abierta ? 'cuenta abierta' : maximaDe(s, e.id) ? '' : 'unidades'].filter(Boolean).join(', ')}</small>
        </button>
      ))}
    </div>
  );
  const parte = pv && max ? Math.max(0, Math.min(1, pv.num() / max)) : 0;
  return (
    <section className="constelacion" aria-label="Vida y energía">
      <svg viewBox="0 0 400 150" preserveAspectRatio="none" aria-hidden="true"><path d="M0 75H400" /></svg>
      {lado(oeste, 'oeste')}
      <button className="vida" onClick={() => abrir('vida')} aria-label={`Puntos de vida: ${pv?.ver() ?? 'desconocido'} de ${max ?? 'desconocido'}`}>
        <svg viewBox="-100 -100 200 200" aria-hidden="true">
          <path className="astro" d="M0-96L14-34 68-68 34-14 96 0 34 14 68 68 14 34 0 96-14 34-68 68-34 14-96 0-34-14-68-68-14-34z" />
          <circle r="57" className="aro" /><circle r="57" className="aro lleno" pathLength="1" strokeDasharray={`${parte} 1`} transform="rotate(-90)" />
        </svg>
        <span><strong>{pv?.ver(0) ?? '¿?'}</strong><small>de {max ?? '¿?'} PV</small>{temp && temp.cmp(Dec.cero) > 0 && <em>+{temp.ver(0)} temp.</em>}</span>
      </button>
      {lado(este, 'este')}
      {libres.filter((e) => protegidaDe(s, e.id).cmp(Dec.cero) > 0).map((e) => <p key={e.id} className="protegida"><button onClick={() => abrir(e.id)}>{disponible(s, e.id)?.ver() ?? '¿?'} u disponibles. {protegidaDe(s, e.id).ver(0)} protegidas, incluidas en el total</button></p>)}
      {prot.map((e) => <p key={e.id} className="protegida"><button onClick={() => abrir(e.id)}>{texto(e.campos.nombre)}: {saldoDe(s, e.id)?.ver(0) ?? '¿?'} u</button></p>)}
    </section>
  );
}

function HojaVida({ cerrar }: { cerrar: () => void }) {
  const { estado: s } = useMesa();
  const [t, setT] = useState('');
  const n = Dec.leer(t);
  const ok = !!n && n.cmp(Dec.cero) > 0;
  const pv = saldoDe(s, PV), max = maximoDe(s, PV);
  const temp = saldoDe(s, TEMP) ?? Dec.cero;
  const salva = deTipo(s, 'opción').find((o) => o.campos.salvavidas === true && costosDe(o).every((c) => (saldoDe(s, c.recurso)?.num() ?? 0) >= (c.cantidad ?? 0)));
  const caeria = ok && pv && temp.mas(pv).menos(n).cmp(Dec.cero) <= 0;
  const concentra = texto(personaje(s)?.campos.concentracion_actual);
  const danar = (conSalva: boolean) => {
    void mesa.hacer(`Daño: ${n!.ver(0)}${conSalva ? `, ${texto(salva!.campos.nombre)}` : ''}`, (e) => {
      const tp = saldoDe(e, TEMP) ?? Dec.cero, vida = saldoDe(e, PV)!;
      const absorbe = tp.cmp(n!) < 0 ? tp : n!;
      const ops: Op[] = absorbe.cmp(Dec.cero) > 0 ? [op.mover(e, TEMP, absorbe.neg())] : [];
      const piso = conSalva ? Dec.de(1) : Dec.cero;
      const resta = n!.menos(absorbe);
      const queda = vida.menos(resta).cmp(piso) < 0 ? piso : vida.menos(resta);
      ops.push(op.mover(e, PV, queda.menos(vida)));
      if (conSalva) costosDe(salva!).forEach((c) => ops.push(op.mover(e, c.recurso, Dec.de(-(c.cantidad ?? 0)))));
      return ops;
    }).then((g) => { if (g && concentra) mesa.avisar(`Concentración en ${concentra}: salvación de CON, CD ${cdConcentracion(n!.num())}, con ventaja si aplica Lanzador de Guerra`, { deshacer: true }); });
    cerrar();
  };
  return (
    <Hoja titulo="Puntos de vida" cerrar={cerrar}>
      <p className="gran-total">{pv?.ver(0) ?? '¿?'} <small>de {max ?? '¿?'}{temp.cmp(Dec.cero) > 0 ? `, más ${temp.ver(0)} temporales` : ''}</small></p>
      <Campo rotulo="Cantidad"><input autoFocus inputMode="decimal" value={t} onChange={(e) => setT(e.target.value)} placeholder="0" className="cifra" /></Campo>
      {caeria && salva && <p className="nota">Ese daño te deja en 0. {texto(salva.campos.nombre)} está disponible: te deja en 1 PV y te da una acción inmediata.</p>}
      <div className="botones">
        <button className="peligro" disabled={!ok || !pv} onClick={() => danar(false)}>Recibir daño</button>
        <button className="cura" disabled={!ok || !pv} onClick={() => {
          void mesa.hacer(`Curación: ${n!.ver(0)}`, (e) => {
            const v = saldoDe(e, PV)!, falta = max === null ? n! : Dec.de(max).menos(v);
            return [op.mover(e, PV, falta.cmp(n!) < 0 ? falta : n!)];
          });
          cerrar();
        }}>Curar</button>
        {caeria && salva && <button className="principal" onClick={() => danar(true)}>Usar {texto(salva.campos.nombre)}</button>}
        <button disabled={!n} onClick={() => { void mesa.hacer(`PV temporales: ${n!.ver(0)}`, (e) => [op.lectura(e, TEMP, n!)]); cerrar(); }}>Fijar temporales</button>
        <button disabled={!n} onClick={() => { void mesa.hacer(`PV corregidos a ${n!.ver(0)}`, (e) => [op.lectura(e, PV, n!)]); cerrar(); }}>Corregir PV a este valor</button>
      </div>
    </Hoja>
  );
}

export function HojaRecurso({ id, cerrar }: { id: string; cerrar: () => void }) {
  const { estado: s } = useMesa();
  const r = s.entidades.get(id)!;
  const sal = s.saldos.get(id);
  const [t, setT] = useState('');
  const [m, setM] = useState('');
  const n = Dec.leer(t);
  const [cierra, setCierra] = useState(false);
  const ok = !!n && n.cmp(Dec.cero) > 0;
  const toca = ok && protegidaDe(s, id).cmp(Dec.cero) > 0 && (disponible(s, id)?.cmp(n) ?? 0) < 0;
  const u = r.campos.unidad ? ` ${texto(r.campos.unidad)}` : '';
  const max = maximoDe(s, id);
  const nombre = texto(r.campos.nombre);
  const mover = (signo: 1 | -1) => {
    void mesa.hacer(`${m || (signo < 0 ? 'Gasto' : 'Recuperación')}: ${nombre} ${signo < 0 ? '−' : '+'}${n!.ver()}${u}`, (e) => [op.mover(e, id, signo < 0 ? n!.neg() : n!)]);
    cerrar();
  };
  const recientes = (sal?.movimientos ?? []).slice(-6).reverse().map((x) => s.porId.get(x)!);
  return (
    <Hoja titulo={nombre} cerrar={cerrar}>
      <p className="gran-total">{sal?.valor?.ver() ?? 'Desconocido'}<small>{u}{max !== null ? ` de ${Dec.de(max).ver()}` : ''}</small></p>
      {protegidaDe(s, id).cmp(Dec.cero) > 0 && <p>Disponible: <b>{disponible(s, id)?.ver() ?? '¿?'} u</b>. Las {protegidaDe(s, id).ver(0)} protegidas están incluidas en el total y no se gastan.</p>}
      {r.campos.protegida === true && <p className="nota">Reserva protegida. No sirve para combate: cambiala solo si el DM lo adjudica.</p>}
      {r.campos.abierta && <p className="nota">{r.campos.provisional === true ? 'Saldo provisional' : 'Cuenta abierta'}. {texto(r.campos.abierta)}. <button className="enlace" onClick={() => void mesa.hacer(`Cuenta de ${nombre} cerrada`, (e) => [op.fijar(e, id, 'abierta', null), ...(e.entidades.get(id)!.campos.provisional === true ? [op.fijar(e, id, 'provisional', false)] : [])])}>Ya está cerrada</button></p>}
      {r.campos.detalle && <p>{texto(r.campos.detalle)}</p>}
      {r.campos.recuperacion && <p>Recuperación: {texto(r.campos.recuperacion)}</p>}
      <Recarga id={id} />
      <Campo rotulo="Cantidad"><input autoFocus inputMode="decimal" className="cifra" placeholder="0" value={t} onChange={(e) => setT(e.target.value)} /></Campo>
      <Campo rotulo="Motivo (opcional)"><input value={m} onChange={(e) => setM(e.target.value)} /></Campo>
      <div className="botones">
        <button className="peligro" disabled={!ok || toca} onClick={() => mover(-1)}>Gastar</button>
        <button className="cura" disabled={!ok} onClick={() => mover(1)}>Recuperar</button>
        <button disabled={!n} onClick={() => { void mesa.hacer(`Lectura de ${nombre}: ${n!.ver()}${u}${m ? `, ${m}` : ''}`, (e) => lecturaConciliada(e, id, n!, cierra)); cerrar(); }}>Anotar lectura nueva</button>
      </div>
      {(r.campos.provisional === true || r.campos.abierta) && <label className="tilde"><input type="checkbox" checked={cierra} onChange={(e) => setCierra(e.target.checked)} />La lectura es definitiva: deja de ser provisional{porLiquidar(s).length ? ` y ya incluye ${porLiquidar(s).length} cuentas por liquidar` : ''}</label>}
      {toca && <p className="nota">Como gasto no entra: usaría energía protegida.</p>}
      <small className="ayuda">Una lectura reemplaza el saldo con lo que midió el DM. Los gastos anteriores no se vuelven a contar.</small>
      {sal?.lectura && (
        <><h3>De dónde sale</h3>
          <ul className="movimientos">
            {recientes.map((e) => <li key={e.id}><span>{e.motivo}</span><output>{e.op.t === 'mover' && (e.op.delta.startsWith('-') ? '' : '+') + Dec.de(e.op.delta).ver()}</output></li>)}
            {sal.movimientos.length > 6 && <li><span>{sal.movimientos.length - 6} movimientos anteriores</span></li>}
            <li><span>{sal.lectura.motivo ?? 'Lectura'}{sal.lectura.fuente ? ` (${sal.lectura.fuente})` : ''}</span><output>{sal.lectura.valor?.ver() ?? 'desconocido'}</output></li>
          </ul></>
      )}
    </Hoja>
  );
}

export function registrarTirada(nombre: string, resultado: number, campos: Record<string, Valor>): Op {
  const id = `tirada.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  return op.crear(id, 'tirada', nombre, { resultado, resultado_dm: null, orden: 1000 + Date.now() / 1e10, ...campos });
}

/** Tira o carga una fórmula de daño, curación o reducción. */
function Danio({ formula, nombre }: { formula: string; nombre: string }) {
  const { dadosDigitales } = useMesa();
  const [f, setF] = useState(formula);
  const [r, setR] = useState<ReturnType<typeof tirar> | null>(null);
  const [mano, setMano] = useState('');
  const x = leerFormula(f);
  const m = Dec.leer(mano)?.num();
  const guardar = (total: number, detalle: string) => void mesa.hacer(`${nombre}: ${total}`, () => [registrarTirada(nombre, total, { clase: 'daño', formula: f, detalle })]);
  return (
    <div className="danio">
      <Campo rotulo="Dados" ayuda={x ? `Entre ${rango(x)[0]} y ${rango(x)[1]}` : 'Escribí algo como 2d8+5'}><input value={f} onChange={(e) => { setF(e.target.value); setR(null); }} /></Campo>
      {dadosDigitales && <button disabled={!x} onClick={() => setR(tirar(x!))}>Tirar en la app</button>}
      {r && <p className="resultado-danio"><strong>{r.total}</strong> <small>{r.dados.map((d) => d.valor).join(' + ')}{x!.fijo ? ` ${conSigno(x!.fijo)}` : ''}</small> <button onClick={() => guardar(r.total, r.dados.map((d) => d.valor).join(', '))}>Registrar</button></p>}
      <Campo rotulo="O cargá tu total"><span className="junto"><input inputMode="numeric" value={mano} onChange={(e) => setMano(e.target.value)} /><button disabled={m === undefined} onClick={() => { guardar(m!, 'dados físicos'); setMano(''); }}>Registrar</button></span></Campo>
    </div>
  );
}

export const ECONOMIA: Record<string, string> = { acción: 'accion', adicional: 'adicional', reacción: 'reaccion', movimiento: 'movimiento' };
export const marcar = (s: Estado, economia: string): Op[] => (ECONOMIA[economia] && s.entidades.has('combate') ? [op.fijar(s, 'combate', ECONOMIA[economia]!, true)] : []);

function HojaOpcion({ id, cerrar }: { id: string; cerrar: () => void }) {
  const { estado: s } = useMesa();
  const o = s.entidades.get(id)!;
  const c = o.campos;
  const nombre = texto(c.nombre), eco = texto(c.economia);
  const costos = costosDe(o);
  const reservas = energias(s).filter((e) => e.campos.protegida !== true);
  const [pago, setPago] = useState('');
  const [libre, setLibre] = useState('');
  const [espacio, setEspacio] = useState('');
  const [conjuro, setConjuro] = useState('');
  const [elegidos, setElegidos] = useState<Record<string, number>>({});
  const espacios = deTipo(s, 'recurso').filter((r) => r.campos.grupo === 'espacios');
  const lista = deTipo(s, 'conjuro').filter((x) => x.campos.tiempo === c.conjuros && x.campos.estado !== 'invocación').sort((a, b) => num(a.campos.circulo) - num(b.campos.circulo));
  const hechizo = conjuro ? s.entidades.get(conjuro) : lista.length === 1 ? lista[0] : undefined;
  const circulo = num(hechizo?.campos.circulo);
  const sirven = espacios.filter((r) => num(r.campos.circulo) >= Math.max(1, c.castigo ? 1 : circulo));
  const efecto = c.activa ? s.entidades.get(texto(c.activa)) : undefined;
  const encendido = efecto?.campos.activo === true;
  const nLibre = Dec.leer(libre);
  const faltaLibre = costos.some((x) => x.cantidad === null) && !(nLibre && nLibre.cmp(Dec.cero) > 0);
  const necesitaEspacio = !!c.castigo || (!!c.conjuros && !!hechizo && circulo > 0);
  const tarifa = Array.isArray(campo(s, 'magia_y_especializacion.restitucion_de_espacios', 'tarifa_propia_u')) ? (campo(s, 'magia_y_especializacion.restitucion_de_espacios', 'tarifa_propia_u') as number[]) : [];
  const costoRest = espacios.reduce((t, r) => t + (elegidos[r.id] ?? 0) * (tarifa[num(r.campos.circulo) - 1] ?? 0), 0);
  const corto = costos.some((x) => x.recurso !== 'energía' && (saldoDe(s, x.recurso)?.num() ?? 0) < (x.cantidad ?? nLibre?.num() ?? 0));
  const usar = () => {
    const extra = c.conjuros && hechizo ? `: ${texto(hechizo.campos.nombre)}${espacio ? ` con ${nombreDe(s, espacio)}` : ''}` : c.castigo && espacio ? ` con ${nombreDe(s, espacio)}` : '';
    void mesa.hacer(c.restitucion ? `Restituir espacios por ${costoRest} u` : `${nombre}${extra}`, (e) => {
      const ops: Op[] = marcar(e, eco);
      for (const x of costos) {
        if (x.recurso === 'energía') { if (pago) ops.push(op.mover(e, pago, Dec.de(x.cantidad!).neg())); }
        else ops.push(op.mover(e, x.recurso, (x.cantidad === null ? nLibre! : Dec.de(x.cantidad)).neg()));
      }
      if (necesitaEspacio) ops.push(op.mover(e, espacio, Dec.de(-1)));
      if (c.restitucion) {
        for (const [r, n] of Object.entries(elegidos)) if (n) ops.push(op.mover(e, r, Dec.de(n)));
        ops.push(op.mover(e, pago, Dec.de(-costoRest)));
      }
      if (efecto) {
        ops.push(op.fijar(e, efecto.id, 'activo', !(c.alterna && encendido)));
        if (!c.alterna) ops.push(op.fijar(e, efecto.id, 'hasta_ronda', num(campo(e, 'combate', 'ronda')) + 10));
      }
      if (hechizo?.campos.concentracion === true && c.conjuros) ops.push(op.fijar(e, personaje(e)!.id, 'concentracion_actual', texto(hechizo.campos.nombre)));
      return ops;
    });
    cerrar();
  };
  const conc = texto(personaje(s)?.campos.concentracion_actual);
  const sinDatos = c.restitucion && (!costoRest || !pago);
  const pagador = pago ? disponible(s, pago) : null;
  const noAlcanza = pagador !== null && pagador.num() < (c.restitucion ? costoRest : costos.reduce((t, x) => t + (x.recurso === 'energía' ? x.cantidad ?? 0 : 0), 0));
  const d8 = Math.min(5, num(campo(s, espacio, 'circulo')) + 1);
  return (
    <Hoja titulo={nombre} cerrar={cerrar}>
      <p>{texto(c.detalle)}</p>
      {c.conjuros && lista.length > 1 && (
        <Campo rotulo="Conjuro"><select value={conjuro} onChange={(e) => { setConjuro(e.target.value); setEspacio(''); }}>
          <option value="">Elegí un conjuro</option>
          {lista.map((x) => <option key={x.id} value={x.id}>{texto(x.campos.nombre)} ({num(x.campos.circulo) ? `círculo ${num(x.campos.circulo)}` : 'truco'}{x.campos.estado === 'preparación histórica' ? ', sin confirmar' : ''})</option>)}
        </select></Campo>
      )}
      {hechizo?.campos.estado === 'preparación histórica' && <p className="nota">Figura como preparación histórica. Confirmá que hoy lo tenés preparado.</p>}
      {necesitaEspacio && (
        <fieldset className="elegir"><legend>Espacio</legend>
          {sirven.map((r) => { const v = saldoDe(s, r.id)?.num() ?? 0; return <label key={r.id}><input type="radio" name="esp" disabled={v < 1} checked={espacio === r.id} onChange={() => setEspacio(r.id)} /><span>{texto(r.campos.nombre)}<small>{v} de {maximoDe(s, r.id)}</small></span></label>; })}
        </fieldset>
      )}
      {c.castigo && espacio && <Danio key={espacio} nombre={nombre} formula={`${d8}d8`} />}
      {hechizo?.campos.concentracion === true && conc && <p className="nota">Vas a cortar la concentración en {conc}.</p>}
      {c.restitucion && (
        <fieldset className="elegir"><legend>Espacios a recuperar</legend>
          {espacios.map((r) => { const falta = (maximoDe(s, r.id) ?? 0) - (saldoDe(s, r.id)?.num() ?? 0); const n = elegidos[r.id] ?? 0; return (
            <div key={r.id} className="contador"><span>{texto(r.campos.nombre)}<small>{falta > 0 ? `faltan ${falta}, ${tarifa[num(r.campos.circulo) - 1] ?? '¿?'} u cada uno` : 'completo'}</small></span>
              <button disabled={!n} onClick={() => setElegidos({ ...elegidos, [r.id]: n - 1 })} aria-label={`Uno menos de ${texto(r.campos.nombre)}`}>−</button><output>{n}</output>
              <button disabled={n >= falta} onClick={() => setElegidos({ ...elegidos, [r.id]: n + 1 })} aria-label={`Uno más de ${texto(r.campos.nombre)}`}>+</button></div>); })}
          <p><strong>Total: {costoRest} u</strong></p>
        </fieldset>
      )}
      {(c.restitucion || costos.some((x) => x.recurso === 'energía')) && (
        <Campo rotulo={c.restitucion ? 'Paga' : `Costo: ${costos.find((x) => x.recurso === 'energía')?.cantidad?.toLocaleString('es-AR')} u medidas en un ensayo`} ayuda={c.restitucion ? undefined : 'No es una tarifa confirmada. Elegí una reserva solo si querés cobrarlo.'}>
          <select value={pago} onChange={(e) => setPago(e.target.value)}><option value="">{c.restitucion ? 'Elegí una reserva' : 'No cobrar ahora'}</option>{reservas.map((r) => <option key={r.id} value={r.id}>{texto(r.campos.nombre)}: {disponible(s, r.id)?.ver() ?? 'desconocido'} u</option>)}</select>
        </Campo>
      )}
      {costos.filter((x) => x.recurso !== 'energía').map((x) => <p key={x.recurso}>Usa {x.cantidad ?? 'la cantidad que elijas'} de {nombreDe(s, x.recurso)}: quedan {saldoDe(s, x.recurso)?.ver(0) ?? '¿?'}.</p>)}
      {costos.some((x) => x.cantidad === null) && <Campo rotulo="Puntos a gastar"><input inputMode="numeric" value={libre} onChange={(e) => setLibre(e.target.value)} /></Campo>}
      {typeof c.ataque === 'number' && <p>Ataque: <strong>1d20 {conSigno(c.ataque)}</strong></p>}
      {c.danio && <Danio nombre={nombre} formula={texto(c.danio)} />}
      <div className="botones">
        <button className="principal" disabled={corto || faltaLibre || (necesitaEspacio && !espacio) || (!!c.conjuros && !hechizo) || !!sinDatos || !!noAlcanza} onClick={usar}>
          {c.restitucion ? 'Restituir' : c.alterna && encendido ? 'Apagar' : c.alterna ? 'Encender' : 'Usar'}
        </button>
      </div>
      {corto && <p className="nota">No te queda recurso para usarla.</p>}
      {noAlcanza && <p className="nota">Esa reserva no alcanza.</p>}
    </Hoja>
  );
}

/** Por qué no se puede usar ahora, o null si se puede. */
export function impedimento(s: Estado, o: Entidad, m: Modalidad): string | null {
  const eco = ECONOMIA[m.momento];
  if (eco && campo(s, 'combate', eco) === true) return `Ya usaste tu ${m.momento === 'adicional' ? 'acción adicional' : m.momento}`;
  const pide = [...costosDe(o), ...(Array.isArray(m.datos.usa) ? (m.datos.usa as unknown as Costo[]) : [])];
  for (const c of pide) if (c.recurso !== 'energía' && (saldoDe(s, c.recurso)?.num() ?? 0) < (c.cantidad ?? 1)) return `Sin usos de ${nombreDe(s, c.recurso)}`;
  if (o.campos.requiere && campo(s, texto(o.campos.requiere), 'activo') !== true) return `Requiere ${nombreDe(s, texto(o.campos.requiere))}`;
  return null;
}
const pieDe = (s: Estado, o: Entidad, m: Modalidad): string => {
  if (!esTecnica(o)) return [o.campos.ataque ? conSigno(num(o.campos.ataque)) : '', texto(o.campos.danio), ...costosDe(o).map((c) => (c.recurso === 'energía' ? `${c.cantidad!.toLocaleString('es-AR')} u` : `${nombreDe(s, c.recurso) === texto(o.campos.nombre) ? 'quedan' : nombreDe(s, c.recurso)} ${saldoDe(s, c.recurso)?.ver(0) ?? '¿?'}`))].filter(Boolean).join(', ');
  const r = resolverTecnica(s, o, inicial(o, m.id));
  const d = r.componentes.filter((c) => c.dados);
  return [typeof r.ataque === 'number' ? conSigno(r.ataque) : '', d.length > 1 ? `${d.length} componentes` : d[0]?.dados ?? '', Array.isArray(o.campos.partes) ? 'combinación' : r.costes.length ? (r.total ? `${r.total.ver()} u` : 'coste pendiente') : ''].filter(Boolean).join(', ');
};

const FUERA = new Set(['fuera de combate', 'preparación']);

function Turno({ abrir }: { abrir: (h: string) => void }) {
  const { estado: s, dadosDigitales } = useMesa();
  const [ambito, setAmbito] = useState<'combate' | 'exploracion' | 'laboratorio'>('combate');
  const [g, setG] = useState('acción');
  const [filtro, setFiltro] = useState<Filtro>(SIN_FILTRO);
  const [regen, setRegen] = useState('');
  const ronda = num(campo(s, 'combate', 'ronda'));
  const formula = texto(personaje(s)?.campos.regeneracion_turno);
  const pv = saldoDe(s, PV), max = maximoDe(s, PV);
  const herido = pv && max !== null && pv.num() < max;
  const vencidos = deTipo(s, 'efecto').filter((e) => e.campos.activo === true && num(e.campos.hasta_ronda, Infinity) <= ronda);
  const sumarVida = (n: number) => { void mesa.hacer(`Regeneración: ${n}`, (e) => { const v = saldoDe(e, PV)!; return [op.mover(e, PV, Dec.de(Math.min(n, max! - v.num()))), op.fijar(e, 'combate', 'regenero_en', ronda)]; }); setRegen(''); };
  const turno = (sig: number, motivo: string) => mesa.hacer(motivo, (e) => [
    ...(e.entidades.has('combate') ? [] : [op.crear('combate', 'combate', 'Combate')]),
    op.fijar(e, 'combate', 'ronda', sig), op.fijar(e, 'combate', 'regenero_en', null), ...['accion', 'adicional', 'reaccion', 'movimiento'].map((k) => op.fijar(e, 'combate', k, false)),
  ]);
  const todas = biblioteca(s).filter(({ entidad, modalidad }) => !entidad.campos.proyectos && !entidad.campos.uso_en_pruebas && FUERA.has(modalidad.momento) === (ambito === 'exploracion') && pasa(s, entidad, filtro) && (!filtro.disponibles || !impedimento(s, entidad, modalidad)));
  const conItems = new Map<string, number>();
  todas.forEach(({ modalidad: m }) => conItems.set(m.momento, (conItems.get(m.momento) ?? 0) + 1));
  const fijos = ambito === 'combate' ? ['acción', 'adicional', 'reacción', 'al impactar', 'libre'] : ['fuera de combate'];
  const momentos = [...fijos, ...[...MOMENTOS, ...conItems.keys()].filter((m, i, l) => !fijos.includes(m) && conItems.has(m) && l.indexOf(m) === i)];
  const sel = momentos.includes(g) ? g : momentos[0]!;
  const ops = todas.filter(({ modalidad: m }) => m.momento === sel).sort((a, b) => Number(b.entidad.campos.favorito === true) - Number(a.entidad.campos.favorito === true) || num(a.entidad.campos.orden, 500) - num(b.entidad.campos.orden, 500) || texto(a.entidad.campos.nombre).localeCompare(texto(b.entidad.campos.nombre), 'es'));
  return (
    <section className="turno" aria-labelledby="t-turno">
      <header>
        <h2 id="t-turno">{ronda ? `Ronda ${ronda}` : 'Tu turno'}</h2>
        {ronda > 0 && <button className="quieto" onClick={() => void turno(0, 'Fin del combate')}>Terminar</button>}
        <button onClick={() => void turno(ronda + 1, ronda ? `Empieza la ronda ${ronda + 1}` : 'Empieza el combate')}>{ronda ? 'Siguiente turno' : 'Empezar combate'}</button>
      </header>
      <div className="economia" role="group" aria-label="Lo que te queda este turno">
        {[['accion', 'Acción'], ['adicional', 'Adicional'], ['reaccion', 'Reacción'], ['movimiento', 'Movimiento']].map(([k, n]) => {
          const usada = campo(s, 'combate', k!) === true;
          return <button key={k} aria-pressed={usada} onClick={() => void mesa.hacer(`${n}: ${usada ? 'disponible' : 'usada'}`, (e) => [op.fijar(e, 'combate', k!, !usada)], { callado: true })}><i />{n}</button>;
        })}
      </div>
      {ronda > 0 && herido && formula && campo(s, 'combate', 'regenero_en') !== ronda && (
        <div className="franja"><span>Regeneración al empezar tu turno: {formula}</span>
          <span className="junto"><input inputMode="numeric" aria-label="Resultado de la regeneración" placeholder="Total" value={regen} onChange={(e) => setRegen(e.target.value)} />
            <button disabled={!Dec.leer(regen)} onClick={() => sumarVida(Dec.leer(regen)!.num())}>Curar</button>
            {dadosDigitales && <button onClick={() => sumarVida(tirar(leerFormula(formula)!).total)}>Tirar</button>}</span></div>
      )}
      {vencidos.map((e) => <div key={e.id} className="franja"><span>{texto(e.campos.nombre)} cumplió su minuto.</span><button onClick={() => void mesa.hacer(`${texto(e.campos.nombre)}: terminó`, (x) => [op.fijar(x, e.id, 'activo', false)])}>Apagar</button></div>)}
      <div className="ambitos" role="group" aria-label="Qué estás haciendo">{([['combate', 'Combate'], ['exploracion', 'Exploración'], ['laboratorio', 'Laboratorio']] as const).map(([k, n]) => <button key={k} aria-pressed={ambito === k} onClick={() => setAmbito(k)}>{n}</button>)}</div>
      {ambito === 'laboratorio' ? <Laboratorio abrir={abrir} /> : <>
      <Filtros valor={filtro} poner={setFiltro} />
      <div className="solapas" role="tablist">{momentos.map((k) => <button key={k} role="tab" aria-selected={sel === k} onClick={() => setG(k)}>{k[0]!.toUpperCase() + k.slice(1)}{conItems.get(k) ? <small> {conItems.get(k)}</small> : null}</button>)}</div>
      <ul className="opciones">
        {ops.map(({ entidad: o, modalidad: m }) => {
          const no = impedimento(s, o, m);
          const efecto = texto(o.campos.activa ?? m.datos.activa);
          const on = (efecto && campo(s, efecto, 'activo') === true) || (!!o.campos.estado_activo && o.campos.estado_activo !== 'inactiva');
          const pie = pieDe(s, o, m);
          return <li key={`${o.id}/${m.id}`}><button className={no ? 'no' : ''} onClick={() => abrir(esTecnica(o) ? `tecnica:${o.id}:${m.id}` : o.id)}><span><b>{texto(o.campos.nombre)}{m.nombre && `: ${m.nombre}`}</b>{on && <em>Encendido</em>}<small>{no ?? ([texto(o.campos.perspectiva), texto(m.datos.condicion) || texto(o.campos.detalle)].filter(Boolean).join('. '))}</small></span>{pie && <output>{pie}</output>}</button></li>;
        })}
        {!ops.length && <li className="vacio">{hayFiltro(filtro) ? 'Ninguna acción pasa los filtros en este momento.' : 'Todavía no hay acciones acá. En el Códice, agregale una modalidad de ejecución a cualquier ficha y aparece sola.'}</li>}
      </ul></>}
    </section>
  );
}

function Recursos({ abrir }: { abrir: (h: string) => void }) {
  const { estado: s } = useMesa();
  const de = (g: string) => deTipo(s, 'recurso').filter((r) => (g === 'otros' ? !['vida', 'energía', 'espacios', 'clase'].includes(texto(r.campos.grupo)) : r.campos.grupo === g));
  const linea = (r: Entidad) => {
    const v = saldoDe(s, r.id), max = maximoDe(s, r.id), n = v?.num() ?? 0, nombre = texto(r.campos.nombre);
    return (
      <li key={r.id}>
        <button className="rotulo" onClick={() => abrir(r.id)}>{nombre}</button>
        {v && max !== null && max <= 8 ? (
          <span className="gemas">{Array.from({ length: Math.max(max, n) }, (_, i) => (
            <button key={i} className={i < n ? 'llena' : ''} aria-label={i < n ? `Gastar 1 de ${nombre}` : `Recuperar 1 de ${nombre}`}
              onClick={() => void mesa.hacer(`${nombre} ${i < n ? '−1' : '+1'}`, (e) => [op.mover(e, r.id, Dec.de(i < n ? -1 : 1))])} />))}</span>
        ) : <button className="valor" onClick={() => abrir(r.id)}>{v?.ver() ?? '¿?'}{max !== null && <small> de {max}</small>}</button>}
      </li>
    );
  };
  const bloque = (g: string, t: string) => de(g).length > 0 && <div className="bloque"><h3>{t}</h3><ul>{de(g).map(linea)}</ul></div>;
  return (
    <section className="recursos" aria-labelledby="t-rec">
      <header><h2 id="t-rec">Recursos</h2><button onClick={() => abrir('descanso')}>Descansar</button></header>
      {bloque('espacios', 'Espacios de conjuro')}{bloque('clase', 'De clase')}{bloque('otros', 'Otros')}
    </section>
  );
}

function HojaDescanso({ cerrar }: { cerrar: () => void }) {
  const { estado: s } = useMesa();
  const [t, setT] = useState<'corto' | 'largo'>('corto');
  const van = deTipo(s, 'recurso').filter((r) => Array.isArray(r.campos.descanso) && r.campos.descanso.includes(t) && maximoDe(s, r.id) !== null && saldoDe(s, r.id)?.num() !== maximoDe(s, r.id));
  return (
    <Hoja titulo="Descansar" cerrar={cerrar}>
      <div className="solapas" role="tablist">{(['corto', 'largo'] as const).map((x) => <button key={x} role="tab" aria-selected={t === x} onClick={() => setT(x)}>Descanso {x}</button>)}</div>
      {van.length ? <ul className="movimientos">{van.map((r) => <li key={r.id}><span>{texto(r.campos.nombre)}</span><output>{saldoDe(s, r.id)?.ver(0) ?? '¿?'} a {maximoDe(s, r.id)}</output></li>)}</ul> : <p>No hay nada para recuperar con este descanso.</p>}
      <p className="nota">La energía no cambia: su recuperación la adjudica el DM. Los dados de golpe tampoco, porque su saldo no está confirmado.</p>
      <div className="botones"><button className="principal" disabled={!van.length} onClick={() => {
        void mesa.hacer(`Descanso ${t}`, (e) => van.map((r) => { const v = saldoDe(e, r.id), m = Dec.de(maximoDe(e, r.id)!); return v ? op.mover(e, r.id, m.menos(v)) : op.lectura(e, r.id, m); }));
        cerrar();
      }}>Aplicar descanso {t}</button></div>
    </Hoja>
  );
}

function HojaEstado({ cerrar }: { cerrar: () => void }) {
  const { estado: s } = useMesa();
  const p = personaje(s)!;
  const [c, setC] = useState(texto(p.campos.concentracion_actual));
  const lista = Array.isArray(p.campos.condiciones) ? p.campos.condiciones.map(texto) : [];
  const [n, setN] = useState('');
  const fijar = (k: string, v: Valor, m: string) => void mesa.hacer(m, (e) => [op.fijar(e, p.id, k, v)]);
  return (
    <Hoja titulo="Concentración y condiciones" cerrar={cerrar}>
      <Campo rotulo="Concentrado en"><span className="junto"><input value={c} onChange={(e) => setC(e.target.value)} placeholder="Nada" /><button onClick={() => fijar('concentracion_actual', c || null, c ? `Concentración: ${c}` : 'Sin concentración')}>Guardar</button></span></Campo>
      {p.campos.concentracion_actual && <button onClick={() => { setC(''); fijar('concentracion_actual', null, 'Concentración cortada'); }}>Cortar concentración</button>}
      <h3>Condiciones</h3>
      <div className="fichas">{lista.map((x) => <button key={x} onClick={() => fijar('condiciones', lista.filter((y) => y !== x), `Termina: ${x}`)}>{x} <Icono de="cerrar" /></button>)}{!lista.length && <p>Ninguna.</p>}</div>
      <Campo rotulo="Agregar"><span className="junto"><input list="cond" value={n} onChange={(e) => setN(e.target.value)} /><button disabled={!n.trim() || lista.includes(n.trim())} onClick={() => { fijar('condiciones', [...lista, n.trim()], `Condición: ${n.trim()}`); setN(''); }}>Agregar</button></span></Campo>
      <datalist id="cond">{['Agarrado', 'Asustado', 'Aturdido', 'Cegado', 'Derribado', 'Ensordecido', 'Envenenado', 'Hechizado', 'Incapacitado', 'Inconsciente', 'Invisible', 'Paralizado', 'Petrificado', 'Restringido', 'Agotamiento'].map((x) => <option key={x} value={x} />)}</datalist>
    </Hoja>
  );
}

function Defensas() {
  const { estado: s } = useMesa();
  const ef = deTipo(s, 'efecto');
  if (!ef.length) return null;
  return (
    <section className="defensas" aria-labelledby="t-def">
      <header><h2 id="t-def">Efectos</h2></header>
      <ul>{ef.map((e) => { const on = e.campos.activo === true; return (
        <li key={e.id}><label><input type="checkbox" role="switch" checked={on} onChange={() => void mesa.hacer(`${texto(e.campos.nombre)}: ${on ? 'apagado' : 'encendido'}`, (x) => [op.fijar(x, e.id, 'activo', !on)])} />
          <span><b>{texto(e.campos.nombre)}</b><small>{texto(e.campos.condicion)}</small></span>
          {typeof e.campos.valor === 'number' && <output>{conSigno(e.campos.valor)}<small>{e.campos.objetivo === 'ca' ? 'CA' : e.campos.objetivo === 'ts.*' ? 'salv.' : ''}</small></output>}</label></li>); })}</ul>
    </section>
  );
}

export function Juego() {
  const { estado: s } = useMesa();
  const [h, setH] = useState<string | null>(null);
  const p = personaje(s);
  const ca = desglose(s, 'ca').total, ini = desglose(s, 'iniciativa').total;
  const conc = texto(p?.campos.concentracion_actual);
  const cond = Array.isArray(p?.campos.condiciones) ? p!.campos.condiciones.length : 0;
  const cerrar = () => setH(null);
  return (
    <div className="juego">
      <div className="col-a">
        <Constelacion abrir={setH} />
        <div className="cifras">
          <button onClick={() => setH('ca')}><strong>{ca ?? '¿?'}</strong><span>CA</span></button>
          <button onClick={() => setH('iniciativa')}><strong>{ini === null ? '¿?' : conSigno(ini)}</strong><span>Iniciativa</span></button>
          <button className="ancho" onClick={() => setH('estado')}><strong className={conc ? '' : 'tenue'}>{conc || 'Sin concentración'}</strong><span>{cond ? `${cond} ${cond === 1 ? 'condición' : 'condiciones'}` : 'Sin condiciones'}</span></button>
        </div>
      </div>
      <Turno abrir={setH} />
      <div className="col-c"><PorResolver abrir={setH} /><PorLiquidar abrir={setH} /><Sostenidas abrir={setH} /><Recursos abrir={setH} /><Defensas /></div>
      {h?.startsWith('tecnica:') ? <HojaTecnica key={h} id={h.split(':')[1]!} modalidad={h.split(':')[2]!} cerrar={cerrar} resolver={(x) => setH(`resolver:${x}`)} /> : h?.startsWith('resolver:') ? <HojaResolver key={h} id={h.slice(9)} cerrar={cerrar} /> : h === 'prueba' ? <HojaAnuncio cerrar={cerrar} seguir={(x) => setH(`prueba:${x}`)} /> : h?.startsWith('prueba:') ? <HojaPrueba key={h} id={h.slice(7)} cerrar={cerrar} /> : h?.startsWith('proyectos:') ? <HojaProyectos id={h.slice(10)} cerrar={cerrar} /> : h?.startsWith('liquidar:') ? <HojaLiquidar id={h.slice(9)} cerrar={cerrar} /> : h === 'tiempo' ? <HojaTiempo cerrar={cerrar} /> : h === 'vida' ? <HojaVida cerrar={cerrar} /> : h === 'descanso' ? <HojaDescanso cerrar={cerrar} /> : h === 'estado' ? <HojaEstado cerrar={cerrar} />
        : h === 'ca' || h === 'iniciativa' ? <HojaDesglose objetivo={h} cerrar={cerrar} />
        : h && campo(s, h, 'tipo') === 'opción' ? <HojaOpcion id={h} cerrar={cerrar} /> : h ? <HojaRecurso id={h} cerrar={cerrar} /> : null}
    </div>
  );
}

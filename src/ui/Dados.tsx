import { useState } from 'react';
import { Dec } from '../nucleo/decimal.ts';
import { elegirD20, leerFormula, leerUmbrales, tirarDado, umbrales, type Modo } from '../nucleo/dados.ts';
import { campo, deTipo, nombreDe, num, op, texto, type Entidad } from '../nucleo/registro.ts';
import { reservaDe } from '../nucleo/tiempo.ts';
import { conSigno, desglose } from '../nucleo/reglas.ts';
import type { Op, Valor } from '../nucleo/tipos.ts';
import { Campo, Hoja } from './comunes.tsx';
import { registrarTirada } from './Juego.tsx';
import { mesa, useMesa } from './mesa.ts';

const ent = (t: string) => (/^\s*[-−+]?\d+\s*$/.test(t) ? Number(t.replace('−', '-')) : null);

function Resolver({ t, cerrar }: { t: Entidad; cerrar: () => void }) {
  const [v, setV] = useState(texto(t.campos.resultado_dm));
  return (
    <Hoja titulo={texto(t.campos.nombre)} cerrar={cerrar}>
      <p className="gran-total">{texto(t.campos.resultado ?? t.campos.total_calculado)}</p>
      <Campo rotulo="Qué resolvió el DM"><textarea rows={3} value={v} onChange={(e) => setV(e.target.value)} /></Campo>
      <div className="botones"><button className="principal" onClick={() => { void mesa.hacer(`Adjudicación de ${texto(t.campos.nombre)}`, (s) => [op.fijar(s, t.id, 'resultado_dm', v.trim() || null)]); cerrar(); }}>Guardar adjudicación</button></div>
    </Hoja>
  );
}

export function Dados() {
  const { estado: s, dadosDigitales } = useMesa();
  const [que, setQue] = useState('libre');
  const [nombre, setNombre] = useState('');
  const [modo, setModo] = useState<Modo>('normal');
  const [a, setA] = useState(''), [b, setB] = useState(''), [mod, setMod] = useState('0'), [extra, setExtra] = useState('');
  const [guia, setGuia] = useState(''), [fort, setFort] = useState(''), [fval, setFval] = useState(''), [cobrar, setCobrar] = useState(false);
  const [cds, setCds] = useState('');
  const [abierta, setAbierta] = useState<string | null>(null);
  const inv = deTipo(s, 'investigación').filter((i) => i.campos.resuelto !== true);
  const ataques = deTipo(s, 'opción').filter((o) => typeof o.campos.ataque === 'number');
  const fortunas = deTipo(s, 'fortuna');

  const elegir = (v: string) => {
    setQue(v);
    const [clase, id = ''] = v.split(/:(.*)/s) as [string, string?];
    setCds('');
    if (clase === 'libre') { setNombre(''); setMod('0'); return; }
    if (clase === 'inv') {
      const i = s.entidades.get(id)!;
      setNombre(texto(i.campos.nombre)); setMod(texto(i.campos.modificador) || '0');
      setModo((['ventaja', 'desventaja'].includes(texto(i.campos.modo)) ? i.campos.modo : 'normal') as Modo);
      setCds(Array.isArray(i.campos.umbrales) ? (i.campos.umbrales as { cd: number; texto: string }[]).map((u) => `${u.cd} ${u.texto}`).join('\n') : '');
      return;
    }
    if (clase === 'atk') { setNombre(nombreDe(s, id)); setMod(String(num(campo(s, id, 'ataque')))); return; }
    const d = desglose(s, id);
    setNombre(d.titulo); setMod(d.total === null ? '' : String(d.total));
  };
  const f = fort ? s.entidades.get(fort) : undefined;
  const caras = f ? leerFormula(texto(f.campos.dado))?.dados[0]?.caras ?? null : null;
  const nA = ent(a), nB = modo === 'normal' ? null : ent(b), nM = ent(mod), nG = guia ? ent(guia) : 0, nF = fort && fval ? ent(fval) : 0, nX = extra ? ent(extra) : 0;
  const fuera = [nA !== null && (nA < 1 || nA > 20), nB !== null && (nB < 1 || nB > 20)].some(Boolean) ? 'El d20 va de 1 a 20.' : nG && (nG < 1 || nG > 4) ? 'Guía es 1d4: va de 1 a 4.' : nF && caras && (nF < 1 || nF > caras) ? `${texto(f!.campos.nombre)} es ${texto(f!.campos.dado)}: va de 1 a ${caras}.` : null;
  const listo = nA !== null && (modo === 'normal' || nB !== null) && nM !== null && nG !== null && nF !== null && nX !== null && !fuera;
  const elegido = listo ? elegirD20(nA, nB, modo) : null;
  const total = listo ? elegido! + nM! + nG! + nF! + nX! : null;
  const lista = leerUmbrales(cds);
  const u = total !== null && lista.length ? umbrales(total, lista) : null;
  const pagos: { recurso: string; cantidad: number }[] = f ? (f.campos.gasta ? [{ recurso: texto(f.campos.gasta), cantidad: 1 }] : f.campos.recurso_pago && num(f.campos.coste_u) ? [{ recurso: reservaDe(s, texto(f.campos.recurso_pago)), cantidad: num(f.campos.coste_u) }] : []) : [];
  const sinCarga = !!f?.campos.gasta && (s.saldos.get(texto(f.campos.gasta))?.valor?.num() ?? 0) < 1;

  const registrar = () => {
    void mesa.hacer(`${nombre || 'Tirada'}: ${total}`, (e) => {
      const c: Record<string, Valor> = { d20: modo === 'normal' ? [nA!] : [nA!, nB!], modo, modificador: nM!, dia: campo(e, deTipo(e, 'personaje')[0]?.id ?? '', 'dia') ?? null };
      if (nX) c.circunstancial = nX;
      if (nG) c.guia = nG;
      if (f && nF) c.fortuna = { nombre: texto(f.campos.nombre), dado: caras, valor: nF, cobrada: cobrar };
      if (lista.length) { c.umbrales = lista; c.umbrales_alcanzados = u!.alcanzados.map((x) => x.cd); c.siguiente_umbral = u!.pendientes[0]?.cd ?? null; }
      const ops: Op[] = [registrarTirada(nombre || 'Tirada', total!, c)];
      if (cobrar) pagos.forEach((p) => ops.push(op.mover(e, p.recurso, Dec.de(-p.cantidad))));
      if (que.startsWith('inv:')) ops.push(op.fijar(e, que.slice(4), 'estado', `tirada: ${total}, a la espera del DM`), op.fijar(e, que.slice(4), 'resuelto', true));
      return ops;
    });
    setA(''); setB(''); setGuia(''); setFval(''); setFort(''); setExtra(''); setCobrar(false);
    if (que.startsWith('inv:')) elegir('libre');
  };
  const dado = (n: number, set: (v: string) => void, rot: string) => dadosDigitales && <button type="button" className="tirar" onClick={() => set(String(tirarDado(n)))} aria-label={`Tirar ${rot}`}>d{n}</button>;
  const historial = deTipo(s, 'tirada').sort((x, y) => num(y.campos.orden) - num(x.campos.orden)).slice(0, 30);
  return (
    <div className="dos-columnas dados">
      <section>
        <header><h2>Tirar</h2><label className="interruptor"><input type="checkbox" role="switch" checked={dadosDigitales} onChange={(e) => void mesa.ponerDados(e.target.checked)} />Dados en la app</label></header>
        <Campo rotulo="Qué tirás"><select value={que} onChange={(e) => elegir(e.target.value)}>
          <option value="libre">Tirada libre</option>
          {inv.length > 0 && <optgroup label="Investigaciones pendientes">{inv.map((i) => <option key={i.id} value={`inv:${i.id}`}>{texto(i.campos.nombre)}</option>)}</optgroup>}
          <optgroup label="Habilidades">{deTipo(s, 'habilidad').map((h) => <option key={h.id} value={`d:hab.${h.id}`}>{texto(h.campos.nombre)}</option>)}</optgroup>
          <optgroup label="Salvaciones">{deTipo(s, 'atributo').map((h) => <option key={h.id} value={`d:ts.${texto(h.campos.nombre)}`}>{texto(h.campos.nombre)}</option>)}</optgroup>
          <optgroup label="Combate"><option value="d:iniciativa">Iniciativa</option>{ataques.map((o) => <option key={o.id} value={`atk:${o.id}`}>{texto(o.campos.nombre)}</option>)}</optgroup>
        </select></Campo>
        <Campo rotulo="Nombre"><input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Tirada" /></Campo>
        <div className="solapas" role="tablist">{(['normal', 'ventaja', 'desventaja'] as Modo[]).map((m) => <button key={m} role="tab" aria-selected={modo === m} onClick={() => setModo(m)}>{m[0]!.toUpperCase() + m.slice(1)}</button>)}</div>
        <div className="rejilla">
          <Campo rotulo={modo === 'normal' ? 'd20' : 'Primer d20'}><span className="junto"><input inputMode="numeric" className="cifra" value={a} onChange={(e) => setA(e.target.value)} />{dado(20, setA, 'el d20')}</span></Campo>
          {modo !== 'normal' && <Campo rotulo="Segundo d20"><span className="junto"><input inputMode="numeric" className="cifra" value={b} onChange={(e) => setB(e.target.value)} />{dado(20, setB, 'el segundo d20')}</span></Campo>}
          <Campo rotulo="Modificador" ayuda={mod === '' ? 'Competencia sin verificar: cargalo vos' : undefined}><input inputMode="text" className="cifra" value={mod} onChange={(e) => setMod(e.target.value)} /></Campo>
          <Campo rotulo="Circunstancial"><input inputMode="text" className="cifra" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="0" /></Campo>
          <Campo rotulo="Guía"><span className="junto"><input inputMode="numeric" className="cifra" value={guia} onChange={(e) => setGuia(e.target.value)} placeholder="1d4" />{dado(4, setGuia, 'Guía')}</span></Campo>
        </div>
        {fortunas.length > 0 && <>
          <Campo rotulo="Fortuna" ayuda="Una sola por tirada."><select value={fort} onChange={(e) => { setFort(e.target.value); setFval(''); setCobrar(false); }}><option value="">Ninguna</option>{fortunas.map((x) => <option key={x.id} value={x.id}>{texto(x.campos.nombre)}, {texto(x.campos.rama)} ({texto(x.campos.dado)})</option>)}</select></Campo>
          {f && <><Campo rotulo={`Resultado del ${texto(f.campos.dado)}`}><span className="junto"><input inputMode="numeric" className="cifra" value={fval} onChange={(e) => setFval(e.target.value)} />{caras && dado(caras, setFval, 'la fortuna')}</span></Campo>
            {sinCarga && <p className="nota">{nombreDe(s, texto(f.campos.gasta))} figura gastada. Recuperala antes, o registrala igual si el DM lo aceptó.</p>}
            {pagos.length > 0 && <label className="tilde"><input type="checkbox" checked={cobrar} onChange={(e) => setCobrar(e.target.checked)} />{f.campos.gasta ? 'Marcar como gastada' : `Cobrar ahora su recuperación: ${pagos[0]!.cantidad} u de ${nombreDe(s, pagos[0]!.recurso)}`}</label>}</>}
        </>}
        <Campo rotulo="Umbrales" ayuda="Uno por línea: la CD y qué se logra. Se alcanza con un total igual o mayor."><textarea rows={lista.length > 3 ? 8 : 2} value={cds} onChange={(e) => setCds(e.target.value)} placeholder="180 manifestación básica" /></Campo>
        <div className="resultado" aria-live="polite">
          <strong>{total ?? '—'}</strong>
          <span>{fuera ?? (total === null ? 'Cargá los dados' : [`${elegido}`, conSigno(nM!), nX ? conSigno(nX) : '', nG ? `+${nG} Guía` : '', nF ? `+${nF} ${texto(f!.campos.nombre)}` : ''].filter(Boolean).join(' '))}</span>
          {u && <p>{u.alcanzados.length} de {lista.length} umbrales{u.pendientes[0] ? `. El siguiente es ${u.pendientes[0].cd}: faltan ${u.pendientes[0].cd - total!}` : ''}</p>}
          <button className="principal" disabled={!listo} onClick={registrar}>Registrar tirada</button>
        </div>
        {u && <ol className="umbrales">{[...lista].sort((x, y) => x.cd - y.cd).map((x) => <li key={x.cd} className={total! >= x.cd ? 'si' : ''}><b>{x.cd}</b> {x.texto}</li>)}</ol>}
      </section>
      <section>
        <header><h2>Registro</h2></header>
        <ul className="historial">
          {historial.map((t) => <li key={t.id}><button onClick={() => setAbierta(t.id)}>
            <strong>{texto(t.campos.resultado ?? t.campos.total_calculado)}</strong>
            <span><b>{texto(t.campos.nombre)}</b><small>{texto(t.campos.resultado_dm) || (t.campos.clase === 'daño' ? texto(t.campos.formula) : 'Sin adjudicación del DM')}</small></span></button></li>)}
          {!historial.length && <li className="vacio">Las tiradas que registres quedan acá, con todos sus dados.</li>}
        </ul>
      </section>
      {abierta && <Resolver t={s.entidades.get(abierta)!} cerrar={() => setAbierta(null)} />}
    </div>
  );
}

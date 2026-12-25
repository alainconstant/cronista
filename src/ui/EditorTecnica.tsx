import { useState } from 'react';
import { leerFormula } from '../nucleo/dados.ts';
import { Dec } from '../nucleo/decimal.ts';
import { ESQUEMA, validarCampo, type Dato } from '../nucleo/esquema.ts';
import { deTipo, texto, type Estado } from '../nucleo/registro.ts';
import { rotulo } from '../nucleo/exportar.ts';
import type { Valor } from '../nucleo/tipos.ts';
import { Campo } from './comunes.tsx';
import { useMesa } from './mesa.ts';

type Obj = Record<string, Valor>;
/** Un borrador guarda textos tal como se escriben; recién al guardar se convierten y validan. */
const aTexto = (d: Dato, v: Valor | undefined): string =>
  v === undefined ? '' : v === null ? '?' : d.clase === 'lista' ? (v as Valor[]).join(', ') : d.clase === 'mapa' ? Object.entries(v as Obj).map(([k, x]) => `${k}: ${x === null ? '?' : typeof x === 'object' ? JSON.stringify(x) : String(x)}`).join('\n')
    : d.clase === 'costos' ? (v as Obj[]).map((x) => `${String(x.recurso)}: ${x.cantidad === null ? '?' : String(x.cantidad)}`).join('\n') : typeof v === 'number' ? String(v).replace('.', ',') : String(v);
const suelto = (t: string, dados: boolean): Valor => { if (t === '?') return null; const n = Dec.leer(t); return n && !(dados && leerFormula(t)?.dados.length) ? n.num() : t; };
const renglones = (t: string) => t.split('\n').map((x) => x.trim()).filter(Boolean).map((x) => { const i = x.lastIndexOf(':'); return i < 0 ? [x, '?'] as const : [x.slice(0, i).trim(), x.slice(i + 1).trim()] as const; });
function deTexto(d: Dato, t: string): Valor | undefined {
  const x = t.trim();
  if (!x) return undefined;
  if (x === '?') return null;
  switch (d.clase) {
    case 'numero': return Dec.leer(x)?.num() ?? x;
    case 'si_no': return x === 'true';
    case 'dados': return x.replace(/\s/g, '');
    case 'lista': return x.split(',').map((y) => y.trim()).filter(Boolean).map((y) => { const n = Dec.leer(y); return n ? n.num() : y; });
    case 'mapa': return Object.fromEntries(renglones(x).map(([k, v]) => [k, suelto(v, d.valores === 'dados')]));
    case 'costos': return renglones(x).map(([k, v]) => ({ recurso: k, cantidad: v === '?' ? null : Dec.leer(v)?.num() ?? v }));
    default: return x;
  }
}
function Entrada({ k, d, t, poner, s }: { k: string; d: Dato; t: string; poner: (t: string) => void; s: Estado }) {
  const ayuda = d.ayuda.replace(/null/g, '?');
  const nombre = k === 'u' ? 'Unidades' : rotulo(k);
  if (d.clase === 'opcion') return <Campo rotulo={nombre} ayuda={ayuda}><select value={t} onChange={(e) => poner(e.target.value)}><option value="">Sin definir</option>{d.opciones!.map((o) => <option key={o}>{o}</option>)}</select></Campo>;
  if (d.clase === 'si_no') return <Campo rotulo={nombre} ayuda={ayuda}><select value={t} onChange={(e) => poner(e.target.value)}><option value="">Sin definir</option><option value="true">Sí</option><option value="false">No</option></select></Campo>;
  if (d.clase === 'mapa' || d.clase === 'costos') return (
    <Campo rotulo={nombre} ayuda={`Uno por línea, "nombre: valor". ${d.clase === 'costos' ? '' : ayuda}`}><textarea rows={2} value={t} onChange={(e) => poner(e.target.value)} />
      {d.clase === 'costos' && <select value="" aria-label="Agregar un recurso" onChange={(e) => poner(`${t ? `${t}\n` : ''}${e.target.value}: 1`)}><option value="">Agregar un recurso</option>{deTipo(s, 'recurso').filter((r) => r.campos.grupo !== 'energía').map((r) => <option key={r.id} value={r.id}>{texto(r.campos.nombre)}</option>)}</select>}</Campo>);
  return <Campo rotulo={nombre} ayuda={d.clase === 'lista' ? `Separados por comas. ${ayuda}` : ayuda}><input list={d.opciones ? `op_${k}` : undefined} value={t} onChange={(e) => poner(e.target.value)} />{d.opciones && <datalist id={`op_${k}`}>{d.opciones.map((o) => <option key={o} value={o} />)}</datalist>}</Campo>;
}
type Borrador = Record<string, string>;
const PRIMEROS = new Set(['nombre', 'momento', 'dados', 'naturaleza', 'concepto', 'u', 'potencia', 'coste_u', 'componentes', 'propiedad', 'modelo', 'cada', 'suma', 'coste_u_s', 'coste_u_min', 'plazas', 'coste_total_u_min', 'suspendido_u_min', 'clase', 'porcentaje', 'conceptos', 'aplica_a', 'estado', 'unidad', 'base', 'maxima_validada', 'unidades', 'umbrales', 'pasos', 'referencia', 'expresion']);

export function EditorTecnica({ campo, inicial, guardar, cancelar }: { campo: string; inicial: Valor | undefined; guardar: (v: Valor) => void; cancelar: () => void }) {
  const { estado: s } = useMesa();
  const b = ESQUEMA[campo]!;
  const abrir = (o: Obj): Borrador => Object.fromEntries(Object.entries(b.datos ?? {}).map(([k, d]) => [k, aTexto(d, o[k])]));
  const [filas, setFilas] = useState<Borrador[]>(() => (b.forma === 'lista' ? (Array.isArray(inicial) ? (inicial as Obj[]).map(abrir) : [abrir({})]) : b.forma === 'objeto' ? [abrir((inicial ?? {}) as Obj)] : []));
  const [t, setT] = useState(() => (b.forma === 'textos' ? (Array.isArray(inicial) ? (inicial as string[]).join('\n') : '') : b.forma === 'mapa' ? aTexto({ clase: 'mapa', ayuda: '' }, inicial ?? undefined) : ''));
  const [error, setError] = useState<string[]>([]);
  const armar = (f: Borrador, i: number): Obj => {
    const o: Obj = {};
    for (const [k, d] of Object.entries(b.datos!)) { const v = deTexto(d, f[k] ?? ''); if (v !== undefined) o[k] = v; }
    // el id lo pone la app para que nadie tenga que pensarlo
    if (b.datos!.id && !o.id) o.id = `${(f.nombre || f.concepto || f.propiedad || f.momento || campo).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}${filas.some((x, j) => j < i && (x.nombre || x.concepto || x.propiedad || x.momento) === (f.nombre || f.concepto || f.propiedad || f.momento)) ? `_${i + 1}` : ''}`;
    return o;
  };
  const intentar = () => {
    const v: Valor = b.forma === 'lista' ? filas.map(armar) : b.forma === 'objeto' ? armar(filas[0]!, 0) : b.forma === 'textos' ? t.split('\n').map((x) => x.trim()).filter(Boolean) : ((deTexto({ clase: 'mapa', ayuda: '' }, t) as Valor) ?? {});
    const e = validarCampo(campo, v);
    if (e.length) setError(e); else guardar(v);
  };
  const poner = (i: number, k: string, v: string) => setFilas(filas.map((f, j) => (j === i ? { ...f, [k]: v } : f)));
  const datos = Object.entries(b.datos ?? {}).filter(([k]) => k !== 'id');
  return (
    <div className="editor tecnica">
      <p className="ayuda">{b.ayuda} Lo que no sepas, dejalo vacío o poné "?".</p>
      {b.datos ? filas.map((f, i) => (
        <fieldset key={i}>{b.forma === 'lista' && <legend>{f.nombre || f.concepto || f.propiedad || f.momento || `Nuevo`}</legend>}
          <div className="rejilla">{datos.filter(([k]) => PRIMEROS.has(k)).map(([k, d]) => <Entrada key={k} k={k} d={d} t={f[k] ?? ''} s={s} poner={(v) => poner(i, k, v)} />)}</div>
          {datos.some(([k]) => !PRIMEROS.has(k)) && <details><summary>Más datos</summary><div className="rejilla">{datos.filter(([k]) => !PRIMEROS.has(k)).map(([k, d]) => <Entrada key={k} k={k} d={d} t={f[k] ?? ''} s={s} poner={(v) => poner(i, k, v)} />)}</div></details>}
          {b.forma === 'lista' && <button type="button" className="quieto" onClick={() => setFilas(filas.filter((_, j) => j !== i))}>Quitar</button>}
        </fieldset>)) : <textarea autoFocus rows={4} value={t} onChange={(e) => setT(e.target.value)} placeholder={b.forma === 'mapa' ? 'alcance_m: 36' : b.opciones?.slice(0, 3).join('\n') ?? 'Uno por línea'} />}
      {b.forma === 'lista' && <button type="button" onClick={() => setFilas([...filas, abrir({})])}>Agregar otro</button>}
      {error.map((e) => <p key={e} className="nota">{e}</p>)}
      <div className="botones"><button className="principal" onClick={intentar}>Guardar</button><button onClick={cancelar}>Cancelar</button></div>
    </div>
  );
}

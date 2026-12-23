import { Dec } from './decimal.ts';
import { canonico } from './huella.ts';
import type { Campos, Evento, Op, Valor } from './tipos.ts';

export interface Version { evento: string; valor: Valor }
export interface Entidad { id: string; campos: Campos }
export interface Saldo {
  /** null = desconocido. Nunca se trata como cero. */
  valor: Dec | null;
  lectura: { evento: string; valor: Dec | null; fecha: string; motivo?: string; fuente?: string } | null;
  /** suma de movimientos posteriores a la lectura */
  movido: Dec;
  movimientos: string[];
}
export type Conflicto =
  | { clase: 'campo'; clave: string; id: string; campo: string; versiones: Version[] }
  | { clase: 'lectura'; clave: string; recurso: string; versiones: Version[] }
  | { clase: 'movimiento'; clave: string; recurso: string; mover: string; delta: string; lectura: string };

export interface Estado {
  eventos: Evento[];
  porId: Map<string, Evento>;
  anulados: Set<string>;
  entidades: Map<string, Entidad>;
  saldos: Map<string, Saldo>;
  /** versiones vigentes de cada campo (más de una = conflicto o valor repetido) */
  cabezas: Map<string, string[]>;
  conflictos: Conflicto[];
}

export const orden = (a: Evento, b: Evento) => (a.hlc < b.hlc ? -1 : a.hlc > b.hlc ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Une dos registros sin repetir. Si el mismo hecho llegó por dos caminos, todos eligen la misma copia. */
export function unir(...listas: Evento[][]): Evento[] {
  const m = new Map<string, Evento>();
  for (const l of listas) for (const e of l) {
    const x = m.get(e.id);
    if (!x || orden(e, x) < 0) m.set(e.id, e);
  }
  return [...m.values()].sort(orden);
}

export function calcularAnulados(eventos: Evento[]): Set<string> {
  const anulados = new Set<string>();
  // de atrás para adelante: un "anular" anulado no surte efecto (así funciona rehacer)
  for (let i = eventos.length - 1; i >= 0; i--) {
    const e = eventos[i]!;
    if (e.op.t === 'anular' && !anulados.has(e.id)) e.op.eventos.forEach((x) => anulados.add(x));
  }
  return anulados;
}

export function calcular(entrada: Evento[], hasta?: string): Estado {
  const eventos = (hasta ? entrada.filter((e) => e.hlc <= hasta) : [...entrada]).sort(orden);
  const porId = new Map(eventos.map((e) => [e.id, e]));
  const anulados = calcularAnulados(eventos);
  const entidades = new Map<string, Entidad>();
  const cabezas = new Map<string, string[]>();
  const valores = new Map<string, Map<string, Valor>>();
  const lecturas = new Map<string, string[]>();
  const movimientos = new Map<string, Evento[]>();
  const decisiones = new Map<string, boolean>();

  // un evento anulado deja su lugar a lo que él había reemplazado
  const padres = (op: Op) => (op.t === 'fijar' || op.t === 'lectura' ? op.sobre : []);
  const expandir = (ids: string[], vistos = new Set<string>()): Set<string> => {
    for (const id of ids) {
      if (vistos.has(id)) continue;
      vistos.add(id);
      const e = porId.get(id);
      if (e && anulados.has(id)) expandir(padres(e.op), vistos);
    }
    return vistos;
  };
  // Qué quedó reemplazado se decide por las referencias, no por el orden de los relojes:
  // así todos los equipos llegan a lo mismo aunque los cambios lleguen mezclados.
  const superados = new Map<string, Set<string>>();
  const superar = (k: string, sobre: string[]) => {
    if (!superados.has(k)) superados.set(k, new Set());
    const m = superados.get(k)!;
    expandir(sobre).forEach((x) => m.add(x));
  };
  const poner = (id: string, campo: string, valor: Valor, evento: string, sobre: string[]) => {
    const k = `${id}|${campo}`;
    if (sobre.length) superar(k, sobre);
    if (!cabezas.has(k)) cabezas.set(k, []);
    cabezas.get(k)!.push(evento);
    if (!valores.has(k)) valores.set(k, new Map());
    valores.get(k)!.set(evento, valor);
    if (!entidades.has(id)) entidades.set(id, { id, campos: {} });
    entidades.get(id)!.campos[campo] = valor;
  };

  for (const e of eventos) {
    if (anulados.has(e.id)) continue;
    const op = e.op;
    if (op.t === 'crear') {
      poner(op.id, 'tipo', op.tipo, e.id, []);
      poner(op.id, 'nombre', op.nombre, e.id, []);
      for (const [c, v] of Object.entries(op.campos)) poner(op.id, c, v, e.id, []);
    } else if (op.t === 'fijar') poner(op.id, op.campo, op.valor, e.id, op.sobre);
    else if (op.t === 'lectura') {
      superar(`lectura|${op.recurso}`, op.sobre);
      lecturas.set(op.recurso, [...(lecturas.get(op.recurso) ?? []), e.id]);
    } else if (op.t === 'mover') {
      if (!movimientos.has(op.recurso)) movimientos.set(op.recurso, []);
      movimientos.get(op.recurso)!.push(e);
    } else if (op.t === 'decidir') decisiones.set(op.mover, op.contar);
  }

  for (const [k, hs] of cabezas) {
    const m = superados.get(k);
    const vivas = m ? hs.filter((h) => !m.has(h)) : hs;
    cabezas.set(k, vivas);
    const i = k.indexOf('|');
    entidades.get(k.slice(0, i))!.campos[k.slice(i + 1)] = valores.get(k)!.get(vivas[vivas.length - 1]!)!;
  }
  for (const [r, hs] of lecturas) lecturas.set(r, hs.filter((h) => !superados.get(`lectura|${r}`)?.has(h)));

  const conflictos: Conflicto[] = [];
  for (const [k, hs] of cabezas) {
    if (hs.length < 2) continue;
    const vs = hs.map((h) => ({ evento: h, valor: valores.get(k)!.get(h)! }));
    if (new Set(vs.map((v) => canonico(v.valor))).size < 2) continue;
    const i = k.indexOf('|');
    conflictos.push({ clase: 'campo', clave: k, id: k.slice(0, i), campo: k.slice(i + 1), versiones: vs });
  }

  const saldos = new Map<string, Saldo>();
  for (const recurso of new Set([...lecturas.keys(), ...movimientos.keys()])) {
    const hs = lecturas.get(recurso) ?? [];
    const vigente = hs.length ? porId.get(hs[hs.length - 1]!)! : null;
    if (hs.length > 1) {
      const vs = hs.map((h) => ({ evento: h, valor: (porId.get(h)!.op as Extract<Op, { t: 'lectura' }>).valor as Valor }));
      if (new Set(vs.map((v) => canonico(v.valor))).size > 1) conflictos.push({ clase: 'lectura', clave: `lectura|${recurso}`, recurso, versiones: vs });
    }
    // todo lo que la lectura vigente (o las que reemplazó) ya tenía contado
    const contado = new Set<string>();
    const antepasadas = new Set<string>();
    const pila = vigente ? [vigente.id] : [];
    while (pila.length) {
      const id = pila.pop()!;
      if (antepasadas.has(id)) continue;
      antepasadas.add(id);
      const e = porId.get(id);
      if (e?.op.t !== 'lectura') continue;
      if (!anulados.has(id)) e.op.cuenta.forEach((c) => contado.add(c));
      pila.push(...e.op.sobre);
    }
    let movido = Dec.cero;
    const aplicados: string[] = [];
    for (const m of movimientos.get(recurso) ?? []) {
      const op = m.op as Extract<Op, { t: 'mover' }>;
      if (contado.has(m.id)) continue;
      const base = expandir(op.base);
      const alDia = !vigente || base.has(vigente.id);
      if (!alDia) {
        const d = decisiones.get(m.id);
        if (d === false) continue;
        if (d === undefined) conflictos.push({ clase: 'movimiento', clave: `mover|${m.id}`, recurso, mover: m.id, delta: op.delta, lectura: vigente!.id });
      }
      movido = movido.mas(Dec.de(op.delta));
      aplicados.push(m.id);
    }
    const lop = vigente?.op as Extract<Op, { t: 'lectura' }> | undefined;
    const medido = lop?.valor == null ? null : Dec.de(lop.valor);
    saldos.set(recurso, {
      valor: medido === null ? null : medido.mas(movido),
      lectura: vigente ? { evento: vigente.id, valor: medido, fecha: vigente.fecha, motivo: vigente.motivo, fuente: vigente.fuente } : null,
      movido, movimientos: aplicados,
    });
  }
  return { eventos, porId, anulados, entidades, saldos, cabezas, conflictos };
}

export const estadoVacio = (): Estado => calcular([]);

// ── Consultas ────────────────────────────────────────────────────────────────
export const campo = (s: Estado, id: string, c: string): Valor | undefined => s.entidades.get(id)?.campos[c];
export const texto = (v: Valor | undefined): string => (typeof v === 'string' ? v : v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
export const nombreDe = (s: Estado, id: string) => texto(campo(s, id, 'nombre')) || id;
export const activas = (s: Estado): Entidad[] => [...s.entidades.values()].filter((e) => e.campos.tipo !== undefined && e.campos.archivado !== true);
export const deTipo = (s: Estado, ...tipos: string[]) =>
  activas(s).filter((e) => tipos.includes(e.campos.tipo as string)).sort((a, b) => num(a.campos.orden, 999) - num(b.campos.orden, 999));
export const num = (v: Valor | undefined, d = 0): number => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)) ? Number(v) : d);
export const cabezasDe = (s: Estado, id: string, c: string) => s.cabezas.get(`${id}|${c}`) ?? [];

/** Construye la operación con las versiones que hoy están a la vista. */
export const op = {
  crear: (id: string, tipo: string, nombre: string, campos: Campos = {}): Op => ({ t: 'crear', id, tipo, nombre, campos }),
  fijar: (s: Estado, id: string, c: string, valor: Valor): Op => ({ t: 'fijar', id, campo: c, valor, sobre: cabezasDe(s, id, c) }),
  mover: (s: Estado, recurso: string, delta: Dec): Op => ({ t: 'mover', recurso, delta: delta.toString(), base: cabezasLectura(s, recurso) }),
  lectura: (s: Estado, recurso: string, valor: Dec | null): Op => ({
    t: 'lectura', recurso, valor: valor?.toString() ?? null, sobre: cabezasLectura(s, recurso), cuenta: s.saldos.get(recurso)?.movimientos ?? [],
  }),
};
function cabezasLectura(s: Estado, recurso: string): string[] {
  const c = s.conflictos.find((x) => x.clase === 'lectura' && x.recurso === recurso);
  if (c && c.clase === 'lectura') return c.versiones.map((v) => v.evento);
  const l = s.saldos.get(recurso)?.lectura;
  return l ? [l.evento] : [];
}

// ── Deshacer y rehacer ───────────────────────────────────────────────────────
interface Lote { lote: string; eventos: Evento[] }
function lotes(eventos: Evento[], disp?: string): Lote[] {
  const m = new Map<string, Lote>();
  for (const e of eventos) {
    if (disp && e.disp !== disp) continue;
    if (!m.has(e.lote)) m.set(e.lote, { lote: e.lote, eventos: [] });
    m.get(e.lote)!.eventos.push(e);
  }
  return [...m.values()];
}
/** Lo que hay que anular para deshacer el último gesto hecho en este dispositivo. */
export function paraDeshacer(s: Estado, disp: string): Lote | null {
  return lotes(s.eventos.filter((e) => e.op.t !== 'anular' && !s.anulados.has(e.id)), disp).pop() ?? null;
}
export function paraRehacer(s: Estado, disp: string): Lote | null {
  const propios = lotes(s.eventos, disp).filter((l) => {
    const a = l.eventos[0]!;
    if (a.op.t !== 'anular') return true;
    return !s.anulados.has(a.id) && !a.op.eventos.some((x) => s.porId.get(x)?.op.t === 'anular');
  });
  const ult = propios.filter((l) => l.eventos[0]!.op.t === 'anular' || !s.anulados.has(l.eventos[0]!.id)).pop();
  return ult && ult.eventos[0]!.op.t === 'anular' && ult.eventos[0]!.motivo === 'Deshacer' ? ult : null;
}
/** Volver a un momento anterior sin borrar nada: anula lo posterior. */
export function posterioresA(s: Estado, hlc: string): string[] {
  return s.eventos.filter((e) => e.hlc > hlc && !s.anulados.has(e.id) && e.op.t !== 'anular').map((e) => e.id);
}
/** Eventos cuyo efecto hay que invertir para que el estado vuelva a ser el de `copia`. */
export function diferenciaCon(s: Estado, copia: Evento[]): { anular: string[] } {
  const ids = new Set(copia.map((e) => e.id));
  // anular también los "anular" nuevos devuelve lo que se había deshecho después de la copia
  return { anular: s.eventos.filter((e) => !ids.has(e.id) && !s.anulados.has(e.id)).map((e) => e.id) };
}

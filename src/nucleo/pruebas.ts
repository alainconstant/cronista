import { elegirD20, type Modo } from './dados.ts';
import { Dec } from './decimal.ts';
import { activas, campo, deTipo, num, op, texto, type Entidad, type Estado } from './registro.ts';
import type { Campos, Op, Valor } from './tipos.ts';

/**
 * Prueba de investigación: primero se anuncia (CD, modificador, perspectiva) y después se tira.
 * Un impulso se gasta una sola vez por descubrimiento, desde cualquier perspectiva.
 */
export type Impulso = 'dado' | 'antecedente';
export interface Facultad { entidad: Entidad; dado: number; antecedente: number; ordinario: number; recurso: string }
export function facultad(s: Estado): Facultad | null {
  for (const e of activas(s)) {
    const f = e.campos.uso_en_pruebas;
    if (f && typeof f === 'object' && !Array.isArray(f)) return { entidad: e, dado: num(f.dado_caras, 8), antecedente: num(f.antecedente, 4), ordinario: num(f.ordinario, 2), recurso: texto(f.recurso) };
  }
  return null;
}
const igual = (a: string, b: string) => { const l = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim(); return !!l(a) && l(a) === l(b); };
export const pruebas = (s: Estado) => deTipo(s, 'prueba');
export function impulsoEn(s: Estado, descubrimiento: string): Impulso | null {
  const p = pruebas(s).find((x) => x.campos.impulso && igual(texto(x.campos.descubrimiento), descubrimiento));
  if (p) return p.campos.impulso as Impulso;
  const f = facultad(s), previos = f ? campo(s, f.recurso, 'usos_registrados') : null;
  return Array.isArray(previos) && previos.some((x) => igual(texto(x), descubrimiento)) ? 'dado' : null;
}
export function impideImpulso(s: Estado, descubrimiento: string): string | null {
  const f = facultad(s);
  if (!f) return 'Ninguna ficha otorga impulsos';
  if (!descubrimiento.trim()) return 'Falta el nombre del descubrimiento';
  if (impulsoEn(s, descubrimiento)) return 'Ya se usó un impulso en este descubrimiento';
  return (s.saldos.get(f.recurso)?.valor?.num() ?? 0) < 1 ? 'No quedan impulsos' : null;
}
export interface Anuncio { nombre: string; descubrimiento: string; perspectiva: string; cd: number; modificador: number; modo: Modo; antecedente: 'ninguno' | 'ordinario' | 'conservado'; }
/** Lo anunciado queda fijo antes de los dados. */
export function anunciar(s: Estado, id: string, a: Anuncio): Op[] {
  const f = facultad(s);
  let suma = a.antecedente === 'ordinario' ? f?.ordinario ?? 2 : 0;
  const ops: Op[] = [], extra: Campos = {};
  if (a.antecedente === 'conservado') {
    if (!f) throw new Error('ninguna ficha permite conservar antecedentes');
    suma = f.antecedente;
    // si ya se conservó para este descubrimiento, consultarlo de nuevo no gasta
    if (impulsoEn(s, a.descubrimiento) !== 'antecedente') {
      const no = impideImpulso(s, a.descubrimiento);
      if (no) throw new Error(no.toLowerCase());
      extra.impulso = 'antecedente';
      ops.push(op.mover(s, f.recurso, Dec.de(-1)));
    }
  }
  return [op.crear(id, 'prueba', a.nombre.trim() || a.descubrimiento, { ...a, antecedente_suma: suma, situacion: 'anunciada', ...extra }), ...ops];
}
export interface Tirada { d20: [number, number | null]; guia: number | null; fortuna: { id: string; valor: number } | null; impulso: number | null }
export interface Desenlace { elegido: number; total: number; exito: boolean; partes: [string, number][] }
export function calcularPrueba(p: Entidad, t: Tirada): Desenlace {
  const modo = p.campos.modo as Modo, elegido = elegirD20(t.d20[0], t.d20[1], modo);
  const partes: [string, number][] = [['Modificador', num(p.campos.modificador)], ['Antecedente', num(p.campos.antecedente_suma)], ['Guía', t.guia ?? 0], ['Fortuna', t.fortuna?.valor ?? 0], ['Impulso', t.impulso ?? 0]];
  const total = elegido + partes.reduce((n, [, v]) => n + v, 0);
  return { elegido, total, exito: total >= num(p.campos.cd), partes: partes.filter(([, v]) => v) };
}
export function resolverPrueba(s: Estado, id: string, t: Tirada): Op[] {
  const p = s.entidades.get(id)!;
  if (p.campos.situacion !== 'anunciada') throw new Error('esa prueba ya está resuelta');
  const entre = (n: number, max: number, q: string) => { if (!Number.isInteger(n) || n < 1 || n > max) throw new Error(`${q} va de 1 a ${max}`); };
  entre(t.d20[0], 20, 'el d20');
  if (p.campos.modo !== 'normal') entre(t.d20[1] ?? 0, 20, 'el segundo d20');
  if (t.guia !== null) entre(t.guia, 4, 'Guía');
  const ops: Op[] = [], extra: Campos = {};
  if (t.fortuna) {
    const f = s.entidades.get(t.fortuna.id)!, caras = Number(/d(\d+)/.exec(texto(f.campos.dado))?.[1] ?? 0);
    entre(t.fortuna.valor, caras, texto(f.campos.nombre));
    const r = texto(f.campos.gasta);
    if (r) { if ((s.saldos.get(r)?.valor?.num() ?? 0) < 1) throw new Error(`${texto(f.campos.nombre)} está gastada`); ops.push(op.mover(s, r, Dec.de(-1))); }
    extra.fortuna = { id: t.fortuna.id, nombre: texto(f.campos.nombre), dado: texto(f.campos.dado), valor: t.fortuna.valor };
  }
  if (t.impulso !== null) {
    const f = facultad(s), no = impideImpulso(s, texto(p.campos.descubrimiento));
    if (no || !f) throw new Error((no ?? 'ninguna ficha otorga impulsos').toLowerCase());
    entre(t.impulso, f.dado, 'el dado del impulso');
    ops.push(op.mover(s, f.recurso, Dec.de(-1)));
    extra.impulso = 'dado'; extra.impulso_valor = t.impulso;
  }
  const d = calcularPrueba(p, t);
  const todo: Campos = { situacion: 'resuelta', d20: (t.d20[1] === null ? [t.d20[0]] : [...t.d20]) as Valor, d20_elegido: d.elegido, guia: t.guia, total: d.total, exito: d.exito, resultado_dm: null, ...extra };
  return [...Object.entries(todo).map(([k, v]) => op.fijar(s, id, k, v)), ...ops];
}

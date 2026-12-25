import { Dec, porTiempo } from './decimal.ts';
import { lista } from './ejecucion.ts';
import { gestores, cargaProyectos } from './proyectos.ts';
import { activas, campo, deTipo, nombreDe, num, op, texto, type Entidad, type Estado } from './registro.ts';
import type { Op, Valor } from './tipos.ts';

// ── Reservas ─────────────────────────────────────────────────────────────────
/** Si una reserva fue reemplazada por otra, todo lo que apuntaba a ella usa la nueva. */
export function reservaDe(s: Estado, id: string): string {
  let x = id;
  for (let i = 0; i < 5; i++) {
    const n = texto(campo(s, x, 'sustituida_por'));
    if (!n || campo(s, n, 'tipo') === undefined || campo(s, n, 'archivado') === true) break;
    x = n;
  }
  return x;
}
export const saldoDe = (s: Estado, id: string): Dec | null => s.saldos.get(id)?.valor ?? null;
const cifra = (v: Valor | undefined): Dec | null => (typeof v === 'number' ? Dec.de(String(v)) : null);
/** La parte del saldo que no se gasta. Está incluida en el total, no se suma aparte. */
export const protegidaDe = (s: Estado, id: string): Dec => cifra(campo(s, id, 'protegida_u')) ?? Dec.cero;
export const maximaDe = (s: Estado, id: string): Dec | null => cifra(campo(s, id, 'maximo'));
export function disponible(s: Estado, id: string): Dec | null {
  const v = saldoDe(s, id);
  return v ? v.menos(protegidaDe(s, id)) : null;
}
/** Reservas de las que se puede pagar. */
export const reservas = (s: Estado): Entidad[] => deTipo(s, 'recurso').filter((r) => r.campos.grupo === 'energía' && r.campos.protegida !== true);

// ── Cuentas sin precio ───────────────────────────────────────────────────────
/** Ejecuciones que ocurrieron y todavía no tienen importe confirmado. */
export const porLiquidar = (s: Estado): Entidad[] => deTipo(s, 'ejecución').filter((e) => e.campos.liquidacion === 'pendiente');
/** Se cierran por cobro o por una lectura que ya las incluye, nunca por las dos vías. */
export function liquidar(s: Estado, id: string, modo: { importe: Dec; reserva: string } | { incluida: true } | { nota: string }): Op[] {
  if (campo(s, id, 'liquidacion') !== 'pendiente') throw new Error('esa cuenta ya está cerrada');
  if ('importe' in modo) {
    const d = disponible(s, modo.reserva);
    if (!d || d.cmp(modo.importe) < 0) throw new Error('la energía disponible no alcanza');
    return [op.fijar(s, id, 'liquidacion', 'cobrada'), op.fijar(s, id, 'coste_u', modo.importe.num()), op.fijar(s, id, 'cobrado', true), op.fijar(s, id, 'reserva', modo.reserva), ...(modo.importe.cmp(Dec.cero) ? [op.mover(s, modo.reserva, modo.importe.neg())] : [])];
  }
  return [op.fijar(s, id, 'liquidacion', 'incluida' in modo ? 'incluida en una lectura' : modo.nota)];
}
/** Lectura del DM. Si es la definitiva, cierra las cuentas que ya trae adentro. */
export function lecturaConciliada(s: Estado, id: string, valor: Dec, definitiva: boolean): Op[] {
  return [op.lectura(s, id, valor), ...(definitiva ? [
    ...(campo(s, id, 'provisional') === true ? [op.fijar(s, id, 'provisional', false)] : []), ...(campo(s, id, 'abierta') ? [op.fijar(s, id, 'abierta', null)] : []),
    ...porLiquidar(s).filter((e) => !e.campos.reserva || reservaDe(s, texto(e.campos.reserva)) === id).flatMap((e) => liquidar(s, e.id, { incluida: true })),
  ] : [])];
}

// ── Lo que consume ───────────────────────────────────────────────────────────
export interface Sostenida { clave: string; entidad: Entidad; clase: 'estado' | 'proyectos'; detalle: string; reserva: string; porMinuto: Dec | null }
export const tasaDe = (e: Record<string, Valor>): Dec | null => cifra(e.coste_u_min) ?? cifra(e.coste_u_s)?.por(Dec.de(60)) ?? null;
export function sostenidas(s: Estado): Sostenida[] {
  const paga = (e: Entidad) => { const r = texto(e.campos.paga); return r ? reservaDe(s, r) : ''; };
  const porEstado = activas(s).flatMap((e): Sostenida[] => {
    const a = lista(e.campos.estados).find((x) => texto(x.id) === e.campos.estado_activo);
    return a ? [{ clave: e.id, entidad: e, clase: 'estado', detalle: texto(a.nombre), reserva: paga(e), porMinuto: tasaDe(a) }] : [];
  });
  const porProyectos = gestores(s).flatMap((e): Sostenida[] => {
    const c = cargaProyectos(s, e);
    return [
      ...(c.activos ? [{ clave: `${e.id}#activos`, entidad: e, clase: 'proyectos' as const, detalle: `${c.activos} ${c.activos === 1 ? 'proyecto activo' : 'proyectos activos'}`, reserva: paga(e), porMinuto: c.porMinuto }] : []),
      ...(c.suspendidos ? [{ clave: `${e.id}#suspendidos`, entidad: e, clase: 'proyectos' as const, detalle: `${c.suspendidos} en pausa`, reserva: paga(e), porMinuto: c.suspendidoPorMinuto }] : []),
    ];
  });
  return [...porEstado, ...porProyectos];
}
export interface Balance { reserva: Entidad; saldo: Dec | null; genera: Dec | null; consume: Dec; desconocidos: number; neto: Dec | null; autonomia: Dec | null }
/** Tasas por minuto de cada reserva con lo que está encendido ahora. */
export function balances(s: Estado): Balance[] {
  const ss = sostenidas(s);
  return reservas(s).map((r) => {
    const genera = cifra(r.campos.generacion_u_min), mias = ss.filter((x) => x.reserva === r.id);
    const consume = mias.reduce((t, x) => (x.porMinuto ? t.mas(x.porMinuto) : t), Dec.cero);
    const neto = genera ? genera.menos(consume) : null, libre = disponible(s, r.id);
    return { reserva: r, saldo: saldoDe(s, r.id), genera, consume, desconocidos: mias.filter((x) => !x.porMinuto).length, neto, autonomia: neto && libre && neto.cmp(Dec.cero) < 0 ? libre.entre(neto.neg()) : null };
  });
}

// ── Recargas ─────────────────────────────────────────────────────────────────
export interface Recarga { coste: Dec; segundos: number; resta: number | null; reserva: string }
export function recargaDe(s: Estado, id: string): Recarga | null {
  const r = campo(s, id, 'recarga');
  if (!r || typeof r !== 'object' || Array.isArray(r) || typeof r.coste_u !== 'number' || typeof r.segundos !== 'number') return null;
  const resta = campo(s, id, 'recarga_resta_s'), paga = texto(campo(s, id, 'paga'));
  return { coste: Dec.de(String(r.coste_u)), segundos: r.segundos, resta: typeof resta === 'number' ? resta : null, reserva: paga ? reservaDe(s, paga) : '' };
}
export function impideRecargar(s: Estado, id: string): string | null {
  const r = recargaDe(s, id);
  if (!r) return 'No tiene una recarga definida';
  if (r.resta !== null) return 'La recarga ya está en curso';
  if ((saldoDe(s, id)?.num() ?? 0) >= num(campo(s, id, 'maximo'), 1)) return 'Ya está completa';
  const d = r.reserva ? disponible(s, r.reserva) : null;
  if (!d) return 'No hay una reserva con saldo conocido para pagarla';
  return d.cmp(r.coste) < 0 ? 'La energía disponible no alcanza' : null;
}
/** Se paga al empezar. La carga vuelve cuando el tiempo de campaña la completa. */
export function iniciarRecarga(s: Estado, id: string): Op[] {
  const no = impideRecargar(s, id);
  if (no) throw new Error(no.toLowerCase());
  const r = recargaDe(s, id)!;
  return [op.mover(s, r.reserva, r.coste.neg()), op.fijar(s, id, 'recarga_resta_s', r.segundos)];
}

// ── Avance del tiempo ────────────────────────────────────────────────────────
export interface LineaTiempo { clave: string; reserva: string; concepto: string; delta: Dec | null }
export interface CierreReserva { id: string; antes: Dec; despues: Dec; excedente: Dec; /** segundos hasta tocar lo protegido, si pasa antes */ alcanza: Dec | null }
export interface Avance { segundos: Dec; lineas: LineaTiempo[]; reservas: CierreReserva[]; recargas: { id: string; resta: number; vuelve: boolean }[]; frena: Dec | null }
/** Calcula un tramo con el estado de este momento. No modifica nada. */
export function avanzar(s: Estado, segundos: Dec, fuera: string[] = []): Avance {
  const lineas: LineaTiempo[] = balances(s).filter((b) => b.genera && b.genera.cmp(Dec.cero) > 0).map((b) => ({ clave: `g:${b.reserva.id}`, reserva: b.reserva.id, concepto: 'Generación', delta: porTiempo(b.genera!, 'min', segundos) }));
  for (const x of sostenidas(s)) lineas.push({ clave: `m:${x.clave}`, reserva: x.reserva, concepto: `${texto(x.entidad.campos.nombre)}: ${x.detalle.toLowerCase()}`, delta: x.porMinuto && x.reserva ? porTiempo(x.porMinuto, 'min', segundos).neg() : null });
  const cierres: CierreReserva[] = [];
  let frena: Dec | null = null;
  for (const r of reservas(s)) {
    const mias = lineas.filter((l) => l.reserva === r.id && l.delta && !fuera.includes(l.clave));
    const antes = saldoDe(s, r.id);
    if (!mias.length || !antes) continue;
    const neto = mias.reduce((t, l) => t.mas(l.delta!), Dec.cero), max = maximaDe(s, r.id), piso = protegidaDe(s, r.id);
    let despues = antes.mas(neto), excedente = Dec.cero, alcanza: Dec | null = null;
    if (max && neto.cmp(Dec.cero) > 0 && despues.cmp(max) > 0) { const tope = antes.cmp(max) > 0 ? antes : max; excedente = despues.menos(tope); despues = tope; }
    if (neto.cmp(Dec.cero) < 0 && despues.cmp(piso) < 0) {
      const libre = antes.menos(piso);
      alcanza = libre.cmp(Dec.cero) <= 0 ? Dec.cero : libre.por(segundos).entre(neto.neg());
      if (!frena || alcanza.cmp(frena) < 0) frena = alcanza;
    }
    cierres.push({ id: r.id, antes, despues, excedente, alcanza });
  }
  const recargas = deTipo(s, 'recurso').flatMap((r) => { const c = recargaDe(s, r.id); if (!c || c.resta === null) return []; const resta = Math.max(0, Math.round((c.resta - segundos.num()) * 1e6) / 1e6); return [{ id: r.id, resta, vuelve: resta === 0 }]; });
  return { segundos, lineas, reservas: cierres, recargas, frena };
}
export function aplicarAvance(s: Estado, a: Avance, fuera: string[] = []): Op[] {
  if (a.frena) throw new Error('ese tiempo gastaría energía protegida');
  const ops: Op[] = a.lineas.filter((l) => l.delta && l.reserva && !fuera.includes(l.clave) && a.reservas.some((r) => r.id === l.reserva)).map((l) => op.mover(s, l.reserva, l.delta!));
  a.reservas.forEach((r) => { if (r.excedente.cmp(Dec.cero) > 0) ops.push(op.mover(s, r.id, r.excedente.neg())); });
  a.recargas.forEach((r) => {
    ops.push(op.fijar(s, r.id, 'recarga_resta_s', r.vuelve ? null : r.resta));
    if (r.vuelve && (saldoDe(s, r.id)?.num() ?? 0) < num(campo(s, r.id, 'maximo'), 1)) ops.push(op.mover(s, r.id, Dec.de(1)));
  });
  if (s.entidades.has('combate')) ops.push(op.fijar(s, 'combate', 'tiempo_s', num(campo(s, 'combate', 'tiempo_s')) + a.segundos.num()));
  return ops;
}
export const nombreReserva = (s: Estado, id: string) => (id ? nombreDe(s, id) : 'Sin reserva asignada');

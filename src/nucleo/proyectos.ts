import { Dec } from './decimal.ts';
import { activas, campo, deTipo, op, texto, type Entidad, type Estado } from './registro.ts';
import type { Op, Valor } from './tipos.ts';

/** Investigaciones que avanzan en paralelo y comparten un gasto según cuántas haya. */
export const SITUACIONES = ['activo', 'suspendido', 'archivado'] as const;
export type SituacionProyecto = (typeof SITUACIONES)[number];
const conf = (e: Entidad): Record<string, Valor> | null => { const p = e.campos.proyectos; return p && typeof p === 'object' && !Array.isArray(p) ? p : null; };
export const gestores = (s: Estado): Entidad[] => activas(s).filter((e) => conf(e));
export const proyectosDe = (s: Estado, gestor: string): Entidad[] => deTipo(s, 'proyecto').filter((p) => p.campos.gestor === gestor);

export interface Carga { activos: number; suspendidos: number; plazas: number; porMinuto: Dec | null; suspendidoPorMinuto: Dec | null }
/** `coste_total_u_min[n]` es el gasto de los n proyectos juntos, no de cada uno. */
export function cargaProyectos(s: Estado, g: Entidad, activos?: number): Carga {
  const c = conf(g)!, ps = proyectosDe(s, g.id);
  const n = activos ?? ps.filter((p) => p.campos.situacion === 'activo').length, q = ps.filter((p) => p.campos.situacion === 'suspendido').length;
  const tabla = Array.isArray(c.coste_total_u_min) ? c.coste_total_u_min : [], v = tabla[n];
  return { activos: n, suspendidos: q, plazas: typeof c.plazas === 'number' ? c.plazas : 0, porMinuto: typeof v === 'number' ? Dec.de(String(v)) : null, suspendidoPorMinuto: typeof c.suspendido_u_min === 'number' ? Dec.de(String(c.suspendido_u_min)).por(Dec.de(q)) : null };
}
export function impideActivar(s: Estado, gestor: string): string | null {
  const c = cargaProyectos(s, s.entidades.get(gestor)!);
  return c.activos >= c.plazas ? `Las ${c.plazas} plazas están ocupadas. Suspendé o archivá un proyecto primero.` : null;
}
/** Cambia la situación. El progreso, los errores y las preguntas quedan intactos. */
export function cambiarProyecto(s: Estado, id: string, a: SituacionProyecto): Op[] {
  if (campo(s, id, 'situacion') === a) return [];
  if (a === 'activo') { const no = impideActivar(s, texto(campo(s, id, 'gestor'))); if (no) throw new Error(no); }
  return [op.fijar(s, id, 'situacion', a)];
}
export function nuevoProyecto(s: Estado, gestor: string, id: string, nombre: string): Op[] {
  const no = impideActivar(s, gestor);
  if (no) throw new Error(no);
  return [op.crear(id, 'proyecto', nombre, { gestor, situacion: 'activo', progreso: null, errores: null, preguntas: null, revision: false })];
}

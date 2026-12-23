import { orden } from './registro.ts';
import type { Documento, Evento } from './tipos.ts';

/**
 * Contrato que debe cumplir cualquier servicio (Supabase, Cloudflare, uno propio).
 * El servicio solo guarda eventos: no entiende reglas ni decide conflictos.
 */
export interface Remoto {
  /** Debe ignorar ids que ya tiene: reintentar nunca duplica. */
  subir(cr: string, eventos: Evento[], documentos: Documento[]): Promise<void>;
  /** Eventos posteriores al cursor, en el orden en que los recibió el servicio. */
  bajar(cr: string, cursor: string | null): Promise<{ eventos: Evento[]; documentos: Documento[]; cursor: string | null }>;
}
/** Lo que necesita del almacenamiento local. */
export interface Local {
  pendientes(): Promise<{ eventos: Evento[]; documentos: Documento[] }>;
  marcarSubidos(eventos: Evento[], documentos: Documento[]): Promise<void>;
  /** Guarda lo que llega y lo da por enviado. Si ya existía, vale la copia del servicio: es la única que ven todos. */
  recibir(eventos: Evento[], documentos: Documento[]): Promise<void>;
  cursor(): Promise<string | null>;
  guardarCursor(c: string | null): Promise<void>;
}
export type EstadoSync = 'sin configurar' | 'sin sesión' | 'sincronizado' | 'sincronizando' | 'sin conexión' | 'pendiente' | 'conflicto' | 'error';

/** Baja, une y sube. Si se corta a mitad de camino, la próxima vez retoma sin repetir. */
export async function sincronizar(cr: string, local: Local, remoto: Remoto): Promise<{ bajados: number; subidos: number }> {
  let bajados = 0;
  for (;;) {
    const previo = await local.cursor();
    const r = await remoto.bajar(cr, previo);
    if (r.eventos.length || r.documentos.length) await local.recibir(r.eventos, r.documentos);
    bajados += r.eventos.length;
    if (r.cursor === previo) break;
    await local.guardarCursor(r.cursor); // recién después de haber guardado los datos
  }
  const p = await local.pendientes();
  if (p.eventos.length || p.documentos.length) {
    await remoto.subir(cr, [...p.eventos].sort(orden), p.documentos);
    await local.marcarSubidos(p.eventos, p.documentos);
  }
  return { bajados, subidos: p.eventos.length };
}

/** Suma eventos a un registro. `pisa`: si ya estaba, gana la copia nueva. */
export function combinar(base: Evento[], nuevos: Evento[], pisa: (id: string) => boolean): Evento[] {
  const m = new Map(base.map((e) => [e.id, e]));
  for (const e of nuevos) if (!m.has(e.id) || pisa(e.id)) m.set(e.id, e);
  return [...m.values()].sort(orden);
}

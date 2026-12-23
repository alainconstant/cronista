import { huella, sha256 } from './huella.ts';
import { unir } from './registro.ts';
import type { Documento, Evento } from './tipos.ts';

export const ESQUEMA = 1;
export interface Copia {
  formato: 'cronista/copia'; esquema: number; creada: string; app: string;
  cronica: { id: string; nombre: string };
  eventos: Evento[]; documentos: Documento[]; huella: string;
}
export function hacerCopia(cronica: { id: string; nombre: string }, eventos: Evento[], documentos: Documento[], app: string): Copia {
  return { formato: 'cronista/copia', esquema: ESQUEMA, creada: new Date().toISOString(), app, cronica, eventos, documentos, huella: huella({ eventos, documentos }) };
}
/** Migraciones de esquema: cada una lleva de la versión n a la n+1. */
const MIGRAR: Record<number, (c: Copia) => Copia> = {};

/** Comprueba una copia antes de usarla. No la acepta si está dañada o incompleta. */
export function leerCopia(v: unknown): { ok: Copia } | { error: string } {
  let c = v as Copia;
  if (c?.formato !== 'cronista/copia' || !Array.isArray(c.eventos) || !Array.isArray(c.documentos) || !c.cronica?.id) return { error: 'No es una copia de seguridad completa.' };
  if (c.esquema > ESQUEMA) return { error: 'La copia viene de una versión más nueva de la app. Actualizá la app y probá de nuevo.' };
  if (huella({ eventos: c.eventos, documentos: c.documentos }) !== c.huella) return { error: 'La copia está dañada: su contenido no coincide con la huella guardada.' };
  if (c.documentos.some((d) => sha256(d.texto) !== d.huella)) return { error: 'La copia está dañada: un documento original fue alterado.' };
  while (c.esquema < ESQUEMA) c = MIGRAR[c.esquema]!(c);
  return { ok: { ...c, eventos: unir(c.eventos) } };
}

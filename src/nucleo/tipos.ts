export type Valor = string | number | boolean | null | Valor[] | { [k: string]: Valor };
export type Campos = Record<string, Valor>;

/**
 * Lo único que se guarda son operaciones. El estado se calcula a partir de ellas.
 * `sobre` anota qué versión estaba a la vista al editar: así se distingue
 * "cambié lo que vi" de "los dos dispositivos cambiaron lo mismo sin saberlo".
 */
export type Op =
  | { t: 'crear'; id: string; tipo: string; nombre: string; campos: Campos }
  | { t: 'fijar'; id: string; campo: string; valor: Valor; sobre: string[] }
  /** Medición directa: reemplaza el saldo. `cuenta` lista los movimientos que ya incluye. */
  | { t: 'lectura'; recurso: string; valor: string | null; sobre: string[]; cuenta: string[] }
  /** Gasto o recuperación. `base` es la lectura vigente al anotarlo. */
  | { t: 'mover'; recurso: string; delta: string; base: string[] }
  | { t: 'anular'; eventos: string[] }
  /** Decide si un movimiento hecho a la par de una lectura ya estaba incluido en ella. */
  | { t: 'decidir'; mover: string; contar: boolean };

export interface Evento {
  id: string;
  /** crónica (personaje/campaña) a la que pertenece */
  cr: string;
  disp: string;
  seq: number;
  /** reloj lógico híbrido: ordena igual en todos los dispositivos */
  hlc: string;
  fecha: string;
  /** agrupa lo que se hizo en un solo gesto; se deshace junto */
  lote: string;
  motivo?: string;
  fuente?: string;
  op: Op;
}

export interface Documento {
  huella: string;
  cr: string;
  nombre: string;
  tipo: string;
  texto: string;
  guardado: string;
}

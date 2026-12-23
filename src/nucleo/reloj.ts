import type { Evento, Op } from './tipos.ts';

export const nuevoId = (): string => {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
};

/** Genera eventos con orden total estable, aunque el reloj del equipo atrase. */
export class Reloj {
  private ms = 0;
  private n = 0;
  seq: number;
  readonly disp: string;
  private ahora: () => number;
  constructor(disp: string, seq = 0, ahora: () => number = Date.now) {
    this.disp = disp;
    this.seq = seq;
    this.ahora = ahora;
  }
  ver(hlc: string) {
    const [a, b] = hlc.split('-');
    const ms = parseInt(a!, 36), n = parseInt(b!, 36);
    if (ms > this.ms || (ms === this.ms && n > this.n)) { this.ms = ms; this.n = n; }
  }
  private marca(): string {
    const t = this.ahora();
    if (t > this.ms) { this.ms = t; this.n = 0; } else this.n++;
    return `${this.ms.toString(36).padStart(9, '0')}-${this.n.toString(36).padStart(4, '0')}-${this.disp}`;
  }
  evento(cr: string, op: Op, extra: { lote: string; motivo?: string; fuente?: string; id?: string }): Evento {
    const e: Evento = {
      id: extra.id ?? nuevoId(), cr, disp: this.disp, seq: ++this.seq, hlc: this.marca(),
      fecha: new Date(this.ahora()).toISOString(), lote: extra.lote, op,
    };
    if (extra.motivo) e.motivo = extra.motivo;
    if (extra.fuente) e.fuente = extra.fuente;
    return e;
  }
}

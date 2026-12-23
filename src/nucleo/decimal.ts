/** Decimales exactos de 9 cifras sobre BigInt. Evita los errores acumulados de coma flotante. */
const CIFRAS = 9;
const ESCALA = 10n ** BigInt(CIFRAS);

const dividir = (a: bigint, b: bigint): bigint => {
  // redondeo al más cercano, mitades alejándose de cero
  const negativo = a < 0n !== b < 0n;
  const x = a < 0n ? -a : a;
  const y = b < 0n ? -b : b;
  const r = (x * 2n + y) / (y * 2n);
  return negativo ? -r : r;
};

export class Dec {
  readonly n: bigint;
  private constructor(n: bigint) {
    this.n = n;
  }
  static de(v: string | number | Dec): Dec {
    if (v instanceof Dec) return v;
    const s = String(v).trim().replace('−', '-');
    const m = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(s);
    if (!m) throw new Error(`Número no válido: ${v}`);
    const frac = (m[3] ?? '').slice(0, CIFRAS).padEnd(CIFRAS, '0');
    const n = BigInt(m[2]!) * ESCALA + BigInt(frac);
    return new Dec(m[1] === '-' ? -n : n);
  }
  /** Acepta lo que escribe una persona: 3.774,11 · 3774.11 · -350 */
  static leer(texto: string): Dec | null {
    let s = texto.trim().replace('−', '-').replace(/\s|u$/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^[+-]?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    try {
      return Dec.de(s);
    } catch {
      return null;
    }
  }
  static cero = new Dec(0n);
  mas(o: Dec) { return new Dec(this.n + o.n); }
  menos(o: Dec) { return new Dec(this.n - o.n); }
  por(o: Dec) { return new Dec(dividir(this.n * o.n, ESCALA)); }
  entre(o: Dec) { return new Dec(dividir(this.n * ESCALA, o.n)); }
  neg() { return new Dec(-this.n); }
  cmp(o: Dec): number { return this.n < o.n ? -1 : this.n > o.n ? 1 : 0; }
  num(): number { return Number(this.n) / Number(ESCALA); }
  toString(): string {
    const x = this.n < 0n ? -this.n : this.n;
    const f = (x % ESCALA).toString().padStart(CIFRAS, '0').replace(/0+$/, '');
    return `${this.n < 0n ? '-' : ''}${x / ESCALA}${f ? '.' + f : ''}`;
  }
  toJSON() { return this.toString(); }
  /** Formato local: 3.774,11 */
  ver(decimales = 2): string {
    const paso = 10n ** BigInt(CIFRAS - decimales);
    const r = dividir(this.n, paso);
    const x = r < 0n ? -r : r;
    const base = 10n ** BigInt(decimales);
    const entero = (x / base).toString().replace(/\B(?=(\d{3})+$)/g, '.');
    const f = decimales ? (x % base).toString().padStart(decimales, '0').replace(/0+$/, '') : '';
    return `${r < 0n ? '−' : ''}${entero}${f ? ',' + (decimales === 2 ? f.padEnd(2, '0') : f) : ''}`;
  }
}

/** Lo que consume o genera una tasa durante un lapso. */
export function porTiempo(tasa: Dec, unidad: 's' | 'min', segundos: Dec): Dec {
  const t = tasa.por(segundos);
  return unidad === 's' ? t : t.entre(Dec.de(60));
}

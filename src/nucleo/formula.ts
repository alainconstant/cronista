/** Intérprete de expresiones aritméticas. Solo conoce números, estas funciones y las variables autorizadas. */
export const VARIABLES = ['potencia', 'energia', 'extra', 'base', 'objetivos', 'manifestaciones', 'nivel', 'competencia', 'FUE', 'DES', 'CON', 'INT', 'SAB', 'CAR'] as const;
const FUNCIONES: Record<string, [number, number, (...a: number[]) => number]> = {
  min: [1, 9, Math.min], max: [1, 9, Math.max], piso: [1, 1, Math.floor], techo: [1, 1, Math.ceil], redondeo: [1, 1, Math.round], raiz: [1, 1, Math.sqrt], abs: [1, 1, Math.abs], si: [3, 3, (c, a, b) => (c ? a : b)],
};
/** Lanza un error con motivo legible si la expresión no es válida o falta un dato. */
export function evaluar(expresion: string, variables: Record<string, number | null>): number {
  if (expresion.length > 400) throw new Error('la fórmula es demasiado larga');
  const fichas = expresion.match(/\d+(?:\.\d+)?|[\p{L}_]+|>=|<=|==|[-+*/(),<>]|\S/gu) ?? [];
  let i = 0, hondo = 0;
  const ver = () => fichas[i];
  const pedir = (t: string) => { if (fichas[i++] !== t) throw new Error(`falta "${t}"`); };
  const comparar = (): number => {
    const a = suma();
    const o = ver();
    if (o && ['>', '<', '>=', '<=', '=='].includes(o)) { i++; const b = suma(); return Number(o === '>' ? a > b : o === '<' ? a < b : o === '>=' ? a >= b : o === '<=' ? a <= b : a === b); }
    return a;
  };
  const suma = (): number => { let a = producto(); while (ver() === '+' || ver() === '-') a = fichas[i++] === '+' ? a + producto() : a - producto(); return a; };
  const producto = (): number => { let a = signo(); while (ver() === '*' || ver() === '/') { if (fichas[i++] === '*') a *= signo(); else { const b = signo(); if (!b) throw new Error('hay una división por cero'); a /= b; } } return a; };
  const signo = (): number => { if (ver() === '-') { i++; return -signo(); } return atomo(); };
  const atomo = (): number => {
    const t = fichas[i++];
    if (t === undefined) throw new Error('la fórmula está incompleta');
    if (++hondo > 200) throw new Error('la fórmula es demasiado compleja');
    if (/^\d/.test(t)) return Number(t);
    if (t === '(') { const v = comparar(); pedir(')'); return v; }
    const f = Object.hasOwn(FUNCIONES, t) ? FUNCIONES[t] : undefined;
    if (f) {
      pedir('(');
      const a = [comparar()];
      while (ver() === ',') { i++; a.push(comparar()); }
      pedir(')');
      if (a.length < f[0] || a.length > f[1]) throw new Error(`${t} lleva ${f[0]} valores`);
      return f[2](...a);
    }
    if (!(VARIABLES as readonly string[]).includes(t)) throw new Error(`no conozco "${t}"`);
    const v = variables[t];
    if (v === null || v === undefined) throw new Error(`falta conocer ${t}`);
    return v;
  };
  const r = comparar();
  if (i < fichas.length) throw new Error(`sobra "${fichas[i]}"`);
  if (!Number.isFinite(r)) throw new Error('el resultado no es un número');
  return Math.round(r * 1e9) / 1e9;
}
/** null si está bien escrita; si no, el motivo. */
export function comprobar(expresion: string): string | null {
  try { evaluar(expresion, Object.fromEntries(VARIABLES.map((v) => [v, 7]))); return null; } catch (e) { return `fórmula no válida: ${(e as Error).message}`; }
}

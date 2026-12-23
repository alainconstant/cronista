export interface Termino { n: number; caras: number }
export interface Formula { dados: Termino[]; fijo: number }

/** Lee "2d8+1d6+5". Solo suma y resta dados y números: nunca ejecuta código. */
export function leerFormula(t: string): Formula | null {
  const s = t.replace(/\s/g, '').replace(/−/g, '-').toLowerCase();
  if (!/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/.test(s)) return null;
  const f: Formula = { dados: [], fijo: 0 };
  for (const m of s.matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))/g)) {
    const signo = m[1] === '-' ? -1 : 1;
    if (m[3]) {
      const n = m[2] ? Number(m[2]) : 1, caras = Number(m[3]);
      if (n < 1 || n > 200 || caras < 2 || caras > 1000) return null;
      f.dados.push({ n: signo * n, caras });
    } else f.fijo += signo * Number(m[4]);
  }
  return f;
}
export function rango(f: Formula): [number, number] {
  let a = f.fijo, b = f.fijo;
  for (const d of f.dados) {
    if (d.n > 0) { a += d.n; b += d.n * d.caras; } else { a += d.n * d.caras; b += d.n; }
  }
  return [a, b];
}
/** Azar uniforme del sistema, sin sesgo de módulo. */
export function tirarDado(caras: number): number {
  const tope = Math.floor(2 ** 32 / caras) * caras;
  const b = new Uint32Array(1);
  do crypto.getRandomValues(b); while (b[0]! >= tope);
  return (b[0]! % caras) + 1;
}
export function tirar(f: Formula, dado = tirarDado): { total: number; dados: { caras: number; valor: number; resta: boolean }[] } {
  const dados = f.dados.flatMap((d) => Array.from({ length: Math.abs(d.n) }, () => ({ caras: d.caras, valor: dado(d.caras), resta: d.n < 0 })));
  return { total: f.fijo + dados.reduce((s, d) => s + (d.resta ? -d.valor : d.valor), 0), dados };
}

export type Modo = 'normal' | 'ventaja' | 'desventaja';
export function elegirD20(a: number, b: number | null, modo: Modo): number {
  if (modo === 'normal' || b === null) return a;
  return modo === 'ventaja' ? Math.max(a, b) : Math.min(a, b);
}
/** Un umbral se alcanza con resultado >= CD. Un 20 natural no agrega nada. */
export function umbrales(total: number, cds: { cd: number; texto: string }[]) {
  const o = [...cds].sort((a, b) => a.cd - b.cd);
  return { alcanzados: o.filter((u) => total >= u.cd), pendientes: o.filter((u) => total < u.cd) };
}
/** Acepta "234 reconocimiento; 238 firma" o una CD por línea. */
export function leerUmbrales(t: string): { cd: number; texto: string }[] {
  return t.split(/[\n;]+/).flatMap((l) => {
    const m = /^\s*(?:CD\s*)?(\d+)\s*[:.\-–]?\s*(.*)$/i.exec(l);
    return m ? [{ cd: Number(m[1]), texto: m[2]!.trim() }] : [];
  });
}

/** Junta dados iguales: 30d10+40 y 10d10 dan 40d10+40. */
export function sumarFormulas(a: Formula, b: Formula, veces = 1): Formula {
  const m = new Map<number, number>();
  for (const d of a.dados) m.set(d.caras, (m.get(d.caras) ?? 0) + d.n);
  for (const d of b.dados) m.set(d.caras, (m.get(d.caras) ?? 0) + d.n * veces);
  return { dados: [...m].filter(([, n]) => n).map(([caras, n]) => ({ n, caras })), fijo: a.fijo + b.fijo * veces };
}
export const escribirFormula = (f: Formula): string => {
  const t = f.dados.map((d, i) => `${d.n < 0 ? '-' : i ? '+' : ''}${Math.abs(d.n)}d${d.caras}`).join('') + (f.fijo || !f.dados.length ? `${f.fijo < 0 ? '' : f.dados.length ? '+' : ''}${f.fijo}` : '');
  return t || '0';
};
export const promedio = (f: Formula) => f.fijo + f.dados.reduce((t, d) => t + (d.n * (d.caras + 1)) / 2, 0);

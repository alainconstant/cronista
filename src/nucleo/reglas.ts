import { campo, deTipo, num, texto, type Estado } from './registro.ts';
import type { Valor } from './tipos.ts';

/** Un aporte identificable a un número. `valor: null` = existe pero no se conoce. */
export interface Parte {
  id: string; nombre: string; valor: number | null; activo: boolean;
  nota?: string; fuente?: string; efecto: boolean;
}
export interface Desglose { objetivo: string; titulo: string; total: number | null; partes: Parte[] }

export const modificador = (v: number) => Math.floor((v - 10) / 2);
export const conSigno = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);

const GRADOS: Record<string, number> = { ninguna: 0, media: 0.5, competencia: 1, pericia: 2 };
const valorNum = (v: Valor | undefined): number | null => (v === null || v === undefined || v === '' ? null : num(v));

function efectosDe(s: Estado, objetivo: string): Parte[] {
  const familia = objetivo.replace(/\..*$/, '.*');
  const lista = deTipo(s, 'efecto').filter((e) => e.campos.objetivo === objetivo || e.campos.objetivo === familia);
  const partes = lista.map((e): Parte & { grupo: string } => ({
    id: e.id, nombre: texto(e.campos.nombre), valor: valorNum(e.campos.valor), activo: e.campos.activo === true,
    nota: texto(e.campos.condicion) || undefined, fuente: texto(e.campos.fuente) || undefined, efecto: true, grupo: texto(e.campos.excluyente),
  }));
  // de un grupo excluyente cuenta solo el mayor
  for (const g of new Set(partes.map((p) => p.grupo).filter(Boolean))) {
    const on = partes.filter((p) => p.grupo === g && p.activo).sort((a, b) => (b.valor ?? 0) - (a.valor ?? 0));
    on.slice(1).forEach((p) => { p.activo = false; p.nota = `No se acumula con ${on[0]!.nombre}`; });
  }
  return partes;
}
export const sumar = (partes: Parte[]): number | null => {
  const on = partes.filter((p) => p.activo);
  return on.some((p) => p.valor === null) ? null : on.reduce((t, p) => t + p.valor!, 0);
};
const armar = (objetivo: string, titulo: string, partes: Parte[]): Desglose => ({ objetivo, titulo, total: sumar(partes), partes });

const personaje = (s: Estado) => deTipo(s, 'personaje')[0];
const atributo = (s: Estado, sigla: string) => deTipo(s, 'atributo').find((a) => texto(a.campos.nombre).toUpperCase() === sigla.toUpperCase());

function parteAtributo(s: Estado, sigla: string): Parte {
  const a = atributo(s, sigla);
  const v = valorNum(a?.campos.valor);
  return { id: a?.id ?? sigla, nombre: `Modificador de ${sigla.toUpperCase()}`, valor: v === null ? null : modificador(v), activo: true, nota: v === null ? undefined : `${sigla.toUpperCase()} ${v}`, efecto: false };
}
const parteComp = (s: Estado, factor: number, nombre: string): Parte => {
  const c = valorNum(personaje(s)?.campos.competencia);
  return { id: 'competencia', nombre, valor: c === null ? null : Math.floor(c * factor), activo: true, efecto: false };
};

/** Todos los números derivados salen de acá, siempre con su desglose. */
export function desglose(s: Estado, objetivo: string): Desglose {
  const [clase, resto = ''] = objetivo.split(/\.(.*)/s) as [string, string?];
  const p = personaje(s);
  if (clase === 'ca') {
    return armar(objetivo, 'Clase de armadura', [
      { id: 'ca_base', nombre: texto(p?.campos.ca_base_nota) || 'Equipo de referencia', valor: valorNum(p?.campos.ca_base_con_equipo), activo: true, efecto: false },
      ...efectosDe(s, 'ca'),
    ]);
  }
  if (clase === 'ts') {
    const a = atributo(s, resto);
    return armar(objetivo, `Salvación de ${resto.toUpperCase()}`, [
      parteAtributo(s, resto), ...(a?.campos.competente_ts === true ? [parteComp(s, 1, 'Competencia')] : []), ...efectosDe(s, objetivo),
    ]);
  }
  if (clase === 'hab') {
    const h = s.entidades.get(resto);
    const grado = texto(h?.campos.grado);
    const f = GRADOS[grado];
    return armar(objetivo, texto(h?.campos.nombre), [
      parteAtributo(s, texto(h?.campos.atributo) || 'FUE'),
      ...(f === undefined
        ? [{ id: 'competencia', nombre: 'Competencia sin verificar', valor: null, activo: true, nota: 'La ficha no dice si es competente', efecto: false }]
        : f ? [parteComp(s, f, grado === 'pericia' ? 'Pericia (doble competencia)' : 'Competencia')] : []),
      ...efectosDe(s, objetivo),
    ]);
  }
  if (objetivo === 'iniciativa') return armar(objetivo, 'Iniciativa', [parteAtributo(s, 'DES'), ...efectosDe(s, objetivo)]);
  if (objetivo === 'conjuro.ataque' || objetivo === 'conjuro.cd') {
    const cd = objetivo === 'conjuro.cd';
    return armar(objetivo, cd ? 'CD de conjuros' : 'Ataque de conjuro', [
      ...(cd ? [{ id: 'ocho', nombre: 'Base', valor: 8, activo: true, efecto: false }] : []),
      parteComp(s, 1, 'Competencia'), parteAtributo(s, texto(p?.campos.atributo_conjuros) || 'CAR'), ...efectosDe(s, objetivo),
    ]);
  }
  if (objetivo === 'pasiva') {
    const perc = deTipo(s, 'habilidad').find((h) => texto(h.campos.nombre) === 'Percepción');
    const d = perc ? desglose(s, `hab.${perc.id}`) : null;
    return armar(objetivo, 'Percepción pasiva', [
      { id: 'diez', nombre: 'Base', valor: 10, activo: true, efecto: false },
      { id: 'perc', nombre: 'Percepción', valor: d?.total ?? null, activo: true, efecto: false }, ...efectosDe(s, objetivo),
    ]);
  }
  return armar(objetivo, objetivo, efectosDe(s, objetivo));
}

/** CD de concentración tras recibir daño (regla 2014). */
export const cdConcentracion = (dano: number) => Math.max(10, Math.floor(dano / 2));

/** Sintonías ordinarias ocupadas. Los vínculos propios no cuentan. */
export const sintonias = (s: Estado) => deTipo(s, 'objeto').filter((o) => o.campos.sintonia === true).length;
export const maximoDe = (s: Estado, recurso: string): number | null => valorNum(campo(s, recurso, 'maximo'));

import { escribirFormula, leerFormula, promedio, rango, sumarFormulas, type Formula } from './dados.ts';
import { Dec, porTiempo } from './decimal.ts';
import { evaluar } from './formula.ts';
import { activas, deTipo, num, op, texto, type Entidad, type Estado } from './registro.ts';
import { modificador } from './reglas.ts';
import type { Op, Valor } from './tipos.ts';

/** Qué tan firme es un resultado. Un conjunto vale lo que su parte más floja. */
export type Certeza = 'confirmado' | 'calculado' | 'estimado' | 'pendiente';
const PESO: Certeza[] = ['confirmado', 'calculado', 'estimado', 'pendiente'];
export const peor = (...c: Certeza[]): Certeza => PESO[Math.max(0, ...c.map((x) => PESO.indexOf(x)))]!;
const certeza = (v: Valor | undefined): Certeza => (v === 'confirmado' || v === 'pendiente' ? v : 'estimado');

type Obj = Record<string, Valor>;
export const lista = (v: Valor | undefined): Obj[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) as Obj[]) : []);
const obj = (v: Valor | undefined): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
export const textos = (v: Valor | undefined): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const nulo = (v: Valor | undefined): number | null => (typeof v === 'number' ? v : null);

export interface Modalidad { id: string; momento: string; nombre: string; datos: Obj }
/** Toda ficha del Códice que diga cómo se ejecuta es una acción. No hay otra lista. */
export function modalidades(e: Entidad): Modalidad[] {
  const m = lista(e.campos.ejecucion).map((x) => ({ id: texto(x.id), momento: texto(x.momento), nombre: texto(x.nombre), datos: x }));
  if (m.length) return m;
  return e.campos.tipo === 'opción' && e.campos.economia ? [{ id: 'unica', momento: texto(e.campos.economia), nombre: '', datos: {} }] : [];
}
export const esTecnica = (e: Entidad) => Array.isArray(e.campos.ejecucion);
export const biblioteca = (s: Estado) => activas(s).flatMap((e) => modalidades(e).map((modalidad) => ({ entidad: e, modalidad })));

export interface Limites { unidad: '%' | 'u'; minima: number | null; base: number | null; validada: number | null; teorica: number | null }
export function limites(e: Entidad): Limites | null {
  if (!e.campos.limites) return null;
  const l = obj(e.campos.limites);
  return { unidad: l.unidad === '%' ? '%' : 'u', minima: nulo(l.minima), base: nulo(l.base), validada: nulo(l.maxima_validada), teorica: nulo(l.maxima_teorica) };
}

export interface Seleccion {
  modalidad: string;
  /** en la unidad de limites; null = tal como está documentada */
  potencia: number | null;
  configuracion: string | null;
  /** energía declarada a mano cuando no hay coste conocido */
  aporte: number | null;
  naturaleza: string | null;
  objetivos: number;
  manifestaciones: number;
  descuentos: string[];
  /** dados supuestos para lo que falta adjudicar */
  supuestos: Record<string, string>;
}
export function inicial(e: Entidad, modalidad?: string): Seleccion {
  const l = limites(e);
  const cs = lista(e.campos.configuraciones);
  // sin dados base no hay nada para mostrar: arranca en la primera configuración documentada
  const c = l?.base == null && !lista(e.campos.escalas).length && lista(e.campos.componentes).some((x) => typeof x.dados !== 'string') ? cs[0] : undefined;
  const n = textos(e.campos.naturalezas);
  return {
    modalidad: modalidad ?? modalidades(e)[0]?.id ?? '', potencia: c ? nulo(c.potencia) : l?.base ?? null, configuracion: c ? texto(c.id) : null,
    aporte: null, naturaleza: n.length === 1 ? n[0]! : null, objetivos: 1, manifestaciones: 1, descuentos: [], supuestos: {},
  };
}

export interface ResComponente {
  id: string; nombre: string; naturaleza: string | null; funcion: string; formula: Formula | null; dados: string | null; certeza: Certeza; motivo?: string;
  minimo: number | null; medio: number | null; maximo: number | null; impacto: boolean; requiere: string[]; confirmar: string; condicion: string; base: string | null;
}
export interface LineaCoste { id: string; concepto: string; bruto: Dec | null; efectivo: Dec | null; certeza: Certeza; nota: string; descuentos: { nombre: string; quita: Dec }[] }
export interface Descuento { clave: string; de: string; nombre: string; clase: string; magnitud: string; condicion: string; reduce: boolean; situacion: 'disponible' | 'ya incluido' | 'sin datos' | 'informativo' | 'no corresponde'; datos: Obj }
export interface Resultado {
  entidad: Entidad; modalidad: Modalidad | null; seleccion: Seleccion; configuracion: Obj | null; energia: number | null;
  componentes: ResComponente[]; propiedades: { nombre: string; valor: Valor; certeza: Certeza }[]; ataque: number | null | undefined; salvacion: string; cd: number | null | undefined;
  costes: LineaCoste[]; bruto: Dec | null; total: Dec | null; faltaCoste: string[]; descuentos: Descuento[];
  usa: { recurso: string; cantidad: number | null }[]; certeza: Certeza; experimental: string[];
}

function variables(s: Estado, sel: Seleccion, energia: number | null, base: number | null): Record<string, number | null> {
  const p = deTipo(s, 'personaje')[0];
  const at = Object.fromEntries(deTipo(s, 'atributo').map((a) => [texto(a.campos.nombre).toUpperCase(), typeof a.campos.valor === 'number' ? modificador(a.campos.valor) : null]));
  return {
    potencia: sel.potencia ?? base, energia, base, extra: sel.potencia === null ? 0 : base === null ? null : Math.max(0, sel.potencia - base), objetivos: sel.objetivos, manifestaciones: sel.manifestaciones,
    nivel: nulo(p?.campos.nivel), competencia: nulo(p?.campos.competencia), ...at,
  };
}
const red = (n: number) => Math.round(n * 1e9) / 1e9;

interface Escalado { valor: number | null; formula: Formula | null; certeza: Certeza; motivo?: string }
/** Aplica una regla de escalamiento. Si le falta un dato, queda pendiente: no completa por su cuenta. */
function escalar(r: Obj, inicio: Formula | null, sel: Seleccion, vars: Record<string, number | null>, base: number | null): Escalado {
  const c: Certeza = r.estado === 'confirmado' ? 'calculado' : r.estado === 'pendiente' ? 'pendiente' : 'estimado';
  const falta = (motivo: string): Escalado => ({ valor: null, formula: null, certeza: 'pendiente', motivo });
  const x = vars.potencia ?? null;
  const sale = (f: Formula): Escalado => ({ valor: f.dados.length ? null : f.fijo, formula: f, certeza: c });
  if (r.modelo === 'fórmula') {
    try {
      const v = evaluar(texto(r.expresion), vars);
      const caras = /^d(\d+)$/i.exec(texto(r.dado))?.[1];
      return sale(caras ? { dados: [{ n: Math.floor(v), caras: Number(caras) }], fijo: num(r.fijo) } : { dados: [], fijo: v });
    } catch (e) { return falta((e as Error).message); }
  }
  if (x === null) return falta('falta elegir la potencia');
  if (r.modelo === 'porcentual') return sale({ dados: [], fijo: red((num(r.referencia) * x) / 100) });
  if (r.modelo === 'umbrales') {
    const us = Object.entries(obj(r.umbrales)).map(([k, v]) => [Number(k), v] as const).filter(([k]) => k <= x).sort((a, b) => a[0] - b[0]);
    const u = us.at(-1);
    if (!u) return inicio ? { ...sale(inicio), certeza: c } : falta('todavía no alcanza el primer umbral');
    const f = leerFormula(String(u[1]));
    return f ? sale(f) : falta('el umbral no tiene dados válidos');
  }
  const desde = nulo(r.desde) ?? base;
  if (desde === null) return falta('falta la potencia base');
  if (!inicio) return falta('falta el valor base');
  const paso = leerFormula(texto(r.suma));
  if (!paso) return falta('falta cuánto suma cada paso');
  let n: number;
  if (r.modelo === 'lineal') {
    n = red((x - desde) / num(r.cada, 1));
    if (r.continuo !== true || paso.dados.length) n = Math.floor(n + 1e-9);
  } else {
    let resto = x - desde;
    n = 0;
    const pasos = (Array.isArray(r.pasos) ? r.pasos : []).map((v) => num(v));
    while (n < pasos.length && resto + 1e-9 >= pasos[n]!) resto -= pasos[n++]!;
    if (n === pasos.length && resto > 1e-9) return falta('esa inversión supera los pasos conocidos');
  }
  if (n < 0) return falta('está por debajo de la potencia base');
  const f = sumarFormulas(inicio, paso, n);
  return sale({ ...f, fijo: red(f.fijo) });
}

function descuentosPara(s: Estado, e: Entidad, costes: Obj[]): Descuento[] {
  const alcances = new Set(['*', e.id, texto(e.campos.nombre), ...textos(e.campos.naturalezas), ...textos(e.campos.etiquetas)]);
  const incluidos = new Set(costes.flatMap((c) => textos(c.descuentos_incluidos)));
  const duda = costes.some((c) => c.descuentos_incluidos === null || c.descuentos_incluidos === undefined);
  return activas(s).flatMap((o) => lista(o.campos.descuentos).filter((d) => textos(d.aplica_a).some((a) => alcances.has(a))).map((d): Descuento => {
    const clave = `${o.id}#${texto(d.id)}`;
    const reduce = d.clase === 'reducción de coste' || d.clase === 'reutilización';
    const m = nulo(d.porcentaje), u = nulo(d.unidades);
    return {
      clave, de: texto(o.campos.nombre), nombre: texto(d.nombre), clase: texto(d.clase), magnitud: m !== null ? `${m.toLocaleString('es-AR')} %` : u !== null ? `${u.toLocaleString('es-AR')} u` : 'sin magnitud', condicion: texto(d.condicion), reduce,
      situacion: !reduce ? 'informativo' : textos(d.conceptos).length && !costes.some((x) => textos(d.conceptos).includes(texto(x.concepto))) ? 'no corresponde' : incluidos.has(clave) || incluidos.has(o.id) ? 'ya incluido' : m === null && u === null ? 'sin datos' : 'disponible', datos: { ...d, duda },
    };
  }));
}

/** Calcula todo lo que pasaría al ejecutar. No modifica nada. */
export function resolverTecnica(s: Estado, e: Entidad, sel: Seleccion): Resultado {
  const c = e.campos;
  const m = modalidades(e).find((x) => x.id === sel.modalidad) ?? modalidades(e)[0] ?? null;
  const l = limites(e);
  const cfgs = lista(c.configuraciones);
  const cfg = cfgs.find((x) => texto(x.id) === sel.configuracion) ?? (sel.potencia !== null ? cfgs.find((x) => x.potencia === sel.potencia) : undefined) ?? null;
  const base = l?.base ?? null;
  const ref = nulo(obj(c.referencia).unidades);
  // se está pidiendo algo distinto de lo documentado
  const variada = !cfg && sel.potencia !== null && sel.potencia !== base;
  const energia = l?.unidad === 'u' ? sel.potencia : sel.potencia !== null && ref !== null ? red((ref * sel.potencia) / 100) : cfg && nulo(cfg.coste_u) !== null ? nulo(cfg.coste_u) : sel.aporte;
  const vars = variables(s, sel, energia, base);
  const reglas = lista(c.escalas);
  const regla = (p: string) => reglas.find((r) => r.propiedad === p);

  const usados = textos(m?.datos.componentes);
  const deCfg = obj(cfg?.componentes);
  const componentes = lista(c.componentes).filter((x) => !usados.length || usados.includes(texto(x.id))).map((x): ResComponente => {
    const cid = texto(x.id);
    const b = typeof x.dados === 'string' ? leerFormula(x.dados) : null;
    const r = regla(`componente:${cid}`);
    let f: Formula | null, ct: Certeza, motivo: string | undefined;
    if (deCfg[cid] !== undefined) { f = leerFormula(String(deCfg[cid])); ct = certeza(cfg!.estado); }
    else if (r && !cfg) { const q = escalar(r, b, sel, vars, base); f = q.formula; ct = q.certeza; motivo = q.motivo; }
    else if (variada) { f = null; ct = 'pendiente'; motivo = 'no hay una regla para esta potencia'; }
    else { f = b; ct = b ? certeza(x.estado) : 'pendiente'; if (!b) motivo = 'la ficha no trae los dados'; }
    const sup = sel.supuestos[cid] ? leerFormula(sel.supuestos[cid]!) : null;
    if (!f && sup) { f = sup; ct = 'estimado'; motivo = 'valor supuesto por vos'; }
    const [mi, ma] = f ? rango(f) : [null, null];
    return {
      id: cid, nombre: texto(x.nombre), naturaleza: typeof x.naturaleza === 'string' ? x.naturaleza : texto(cfg?.naturaleza) || sel.naturaleza, funcion: texto(x.funcion) || 'daño', formula: f, dados: f ? escribirFormula(f) : null, certeza: ct, motivo,
      minimo: mi, medio: f ? promedio(f) : null, maximo: ma, impacto: x.impacto === true, requiere: textos(x.requiere), confirmar: texto(x.confirmar), condicion: texto(x.condicion), base: b ? escribirFormula(b) : null,
    };
  });

  const deCfgP = obj(cfg?.propiedades);
  const props = new Map<string, { valor: Valor; certeza: Certeza }>();
  for (const [k, v] of Object.entries(obj(c.propiedades))) props.set(k, { valor: v, certeza: v === null ? 'pendiente' : variada ? 'estimado' : 'confirmado' });
  for (const r of reglas) {
    const p = texto(r.propiedad);
    if (p.startsWith('componente:') || p === 'coste' || p === 'cd' || cfg) continue;
    const v0 = obj(c.propiedades)[p];
    const q = escalar(r, typeof v0 === 'number' ? { dados: [], fijo: v0 } : null, sel, vars, base);
    props.set(p, { valor: q.valor, certeza: q.certeza });
  }
  for (const [k, v] of Object.entries(deCfgP)) props.set(k, { valor: v, certeza: certeza(cfg!.estado) });

  // ── costes ──
  const todos = lista(c.costes).filter((x) => x.concepto !== 'desarrollo');
  const cobra = textos(m?.datos.costes);
  const mios = Array.isArray(m?.datos.costes) ? todos.filter((x) => cobra.includes(texto(x.id))) : todos;
  const lineas: (LineaCoste & { datos: Obj })[] = [];
  const poner = (id: string, concepto: string, u: number | null, ct: Certeza, nota: string, datos: Obj) => {
    const b = u === null ? null : Dec.de(red(u).toString());
    lineas.push({ id, concepto, bruto: b, efectivo: b, certeza: u === null ? 'pendiente' : ct, nota, descuentos: [], datos });
  };
  const regCoste = regla('coste');
  const reemplaza = ['activación', 'base', 'ejecución'];
  const conocidoCfg = cfg && cfg.coste_u !== undefined;
  let principal = false;
  if (conocidoCfg) { principal = true; poner('configuracion', `Configuración ${texto(cfg!.nombre)}`, nulo(cfg!.coste_u) ?? sel.aporte, nulo(cfg!.coste_u) === null ? 'estimado' : certeza(cfg!.estado), nulo(cfg!.coste_u) === null ? 'El ensayo no registró cuánto costó' : '', { concepto: 'ejecución', descuentos_incluidos: null }); }
  else if (regCoste) { principal = true; const b0 = mios.filter((x) => reemplaza.includes(texto(x.concepto))).reduce<number | null>((t, x) => (t === null || nulo(x.u) === null ? null : t + num(x.u)), 0); const q = escalar(regCoste, b0 === null ? null : { dados: [], fijo: b0 }, sel, vars, base); poner('escala', 'Coste según potencia', q.valor, q.certeza, q.motivo ?? '', { concepto: 'ejecución', descuentos_incluidos: null }); }
  else if (l && sel.potencia !== null && energia !== null && (l.unidad === 'u' || ref !== null)) { principal = true; poner('aporte', 'Energía invertida', energia, l.unidad === 'u' ? 'confirmado' : 'calculado', '', { concepto: 'ejecución', descuentos_incluidos: [] }); }
  for (const x of mios) {
    const con = texto(x.concepto);
    if (principal && reemplaza.includes(con)) continue;
    const u = nulo(x.u);
    const por = con === 'por objetivo' ? sel.objetivos : con === 'por manifestación' ? sel.manifestaciones : 1;
    poner(texto(x.id), con[0]!.toUpperCase() + con.slice(1), u === null ? null : u * por, certeza(x.estado), [por > 1 ? `${u} u × ${por}` : '', texto(x.nota)].filter(Boolean).join('. '), x);
  }
  if (c.costes === undefined && !principal) poner('sin_datos', 'Energía aportada', sel.aporte, 'estimado', 'La ficha no trae el coste', { concepto: 'ejecución', descuentos_incluidos: null });
  else if (sel.aporte !== null && !principal && lineas.some((x) => x.bruto === null)) { const f = lineas.find((x) => x.bruto === null)!; f.bruto = f.efectivo = Dec.de(sel.aporte.toString()); f.certeza = 'estimado'; f.nota = 'Cifra cargada por vos'; }

  // ── descuentos, de menor a mayor orden; de un grupo excluyente, solo el mayor ──
  const descuentos = descuentosPara(s, e, lineas.map((x) => x.datos));
  let elegidos = descuentos.filter((d) => sel.descuentos.includes(d.clave) && d.situacion === 'disponible');
  for (const g of new Set(elegidos.map((d) => texto(d.datos.excluyente)).filter(Boolean))) {
    const [, ...resto] = elegidos.filter((d) => d.datos.excluyente === g).sort((a, b) => num(b.datos.porcentaje) - num(a.datos.porcentaje));
    elegidos = elegidos.filter((d) => !resto.includes(d));
  }
  elegidos.sort((a, b) => num(a.datos.orden, 99) - num(b.datos.orden, 99));
  for (const d of elegidos) for (const x of lineas) {
    const cs = textos(d.datos.conceptos);
    if (!x.efectivo || (cs.length && !cs.includes(texto(x.datos.concepto)))) continue;
    const pct = nulo(d.datos.porcentaje);
    let quita = pct !== null ? x.efectivo.por(Dec.de(pct.toString())).entre(Dec.de(100)) : Dec.de(num(d.datos.unidades).toString());
    if (quita.cmp(x.efectivo) > 0) quita = x.efectivo;
    x.efectivo = x.efectivo.menos(quita);
    x.descuentos.push({ nombre: d.nombre, quita });
    // si no consta que la cifra ya lo traiga, el resultado no puede darse por firme
    x.certeza = peor(x.certeza, Array.isArray(x.datos.descuentos_incluidos) && d.datos.estado === 'confirmado' ? 'calculado' : 'estimado');
  }
  const sumar = (k: 'bruto' | 'efectivo') => (lineas.some((x) => x[k] === null) ? null : lineas.reduce((t, x) => t.mas(x[k]!), Dec.cero));

  const experimental: string[] = [];
  if (l && sel.potencia !== null && l.validada !== null && sel.potencia > l.validada) experimental.push(`Supera la máxima demostrada (${l.validada.toLocaleString('es-AR')} ${l.unidad})`);
  if (l && sel.potencia !== null && l.teorica !== null && sel.potencia > l.teorica) experimental.push(`Supera el límite técnico (${l.teorica.toLocaleString('es-AR')} ${l.unidad})`);
  if (l && sel.potencia !== null && l.minima !== null && sel.potencia < l.minima) experimental.push(`Está por debajo de la potencia mínima (${l.minima.toLocaleString('es-AR')} ${l.unidad})`);
  if (m?.momento === 'acción experimental') experimental.push('Falta adjudicar qué tipo de acción usa');
  const cdR = regla('cd');
  const cd = cfg && cfg.cd !== undefined ? nulo(cfg.cd) : cdR && !cfg ? escalar(cdR, typeof m?.datos.cd === 'number' ? { dados: [], fijo: m.datos.cd } : null, sel, vars, base).valor : m?.datos.cd === undefined ? undefined : nulo(m.datos.cd);
  return {
    entidad: e, modalidad: m, seleccion: sel, configuracion: cfg, energia, componentes, propiedades: [...props].map(([nombre, v]) => ({ nombre, ...v })), ataque: m?.datos.ataque === undefined ? undefined : nulo(m.datos.ataque), salvacion: texto(m?.datos.salvacion), cd,
    costes: lineas.map(({ datos: _, ...x }) => x), bruto: sumar('bruto'), total: sumar('efectivo'), faltaCoste: lineas.filter((x) => x.efectivo === null).map((x) => x.concepto), descuentos,
    usa: lista(m?.datos.usa).map((x) => ({ recurso: texto(x.recurso), cantidad: nulo(x.cantidad) })), certeza: peor('confirmado', ...componentes.map((x) => x.certeza), ...lineas.map((x) => x.certeza)), experimental,
  };
}

// ── Composición ──────────────────────────────────────────────────────────────
export interface Parte { id: string; seleccion: Seleccion }
export interface Compuesta { partes: Resultado[]; total: Dec | null; usa: { recurso: string; cantidad: number | null }[]; momentos: string[]; experimental: string[]; impide: string[] }
export function resolverCompuesta(s: Estado, partes: Parte[]): Compuesta {
  const rs = partes.filter((p) => s.entidades.has(p.id)).map((p) => resolverTecnica(s, s.entidades.get(p.id)!, p.seleccion));
  const experimental = rs.flatMap((r) => r.experimental.map((x) => (rs.length > 1 ? `${texto(r.entidad.campos.nombre)}: ${x}` : x)));
  const impide: string[] = [];
  rs.forEach((a, i) => rs.slice(i + 1).forEach((b) => {
    const par = `${texto(a.entidad.campos.nombre)} y ${texto(b.entidad.campos.nombre)}`;
    const dice = (x: Resultado, y: Resultado, k: string) => textos(x.entidad.campos[k]).some((v) => v === y.entidad.id || v === y.entidad.campos.nombre);
    if (dice(a, b, 'incompatible_con') || dice(b, a, 'incompatible_con')) impide.push(`${par} no se pueden combinar`);
    else if (!dice(a, b, 'compatible_con') && !dice(b, a, 'compatible_con')) experimental.push(`${par}: combinación sin adjudicar`);
  }));
  const usa = new Map<string, number | null>();
  rs.forEach((r) => r.usa.forEach((u) => usa.set(u.recurso, usa.get(u.recurso) === null || u.cantidad === null ? null : (usa.get(u.recurso) ?? 0) + u.cantidad)));
  return { partes: rs, total: rs.some((r) => !r.total) ? null : rs.reduce((t, r) => t.mas(r.total!), Dec.cero), usa: [...usa].map(([recurso, cantidad]) => ({ recurso, cantidad })), momentos: [...new Set(rs.map((r) => r.modalidad?.momento ?? '').filter(Boolean))], experimental, impide };
}
/** Qué componentes se aplican según lo que pasó en la mesa. */
export function aplican(r: Resultado, impactos: Record<string, boolean>, confirmados: Record<string, boolean>): ResComponente[] {
  const ok = (c: ResComponente): boolean => (!c.impacto || impactos[c.id] === true) && c.requiere.every((q) => { const o = r.componentes.find((x) => x.id === q); return !!o && ok(o); }) && (!c.confirmar || confirmados[c.id] === true);
  return r.componentes.filter(ok);
}

// ── Cálculo inverso ──────────────────────────────────────────────────────────
export interface Inversa { opciones: { nombre: string; potencia: number | null; valor: number; coste: Dec | null; certeza: Certeza; seleccion: Seleccion }[]; motivo: string | null }
export const objetivosDe = (e: Entidad): string[] => [...new Set([
  ...(lista(e.campos.componentes).length ? ['dados', 'daño promedio'] : []), 'coste', ...Object.keys(obj(e.campos.propiedades)), ...lista(e.campos.configuraciones).flatMap((c) => Object.keys(obj(c.propiedades))),
  ...lista(e.campos.escalas).map((r) => texto(r.propiedad)).filter((p) => !p.startsWith('componente:')),
])];
const medir = (r: Resultado, que: string): { valor: number; certeza: Certeza } | null => {
  if (que === 'coste') return r.total ? { valor: r.total.num(), certeza: peor('confirmado', ...r.costes.map((c) => c.certeza)) } : null;
  if (que === 'cd') return typeof r.cd === 'number' ? { valor: r.cd, certeza: r.certeza } : null;
  if (que === 'dados' || que === 'daño promedio') {
    if (!r.componentes.length || r.componentes.some((c) => !c.formula)) return null;
    return { valor: r.componentes.reduce((t, c) => t + (que === 'dados' ? c.formula!.dados.reduce((n, d) => n + d.n, 0) : c.medio!), 0), certeza: peor(...r.componentes.map((c) => c.certeza)) };
  }
  const p = r.propiedades.find((x) => x.nombre === que);
  return typeof p?.valor === 'number' ? { valor: p.valor, certeza: p.certeza } : null;
};
/** Busca la menor inversión que llega al resultado pedido, usando solo tablas y reglas cargadas. */
export function inversa(s: Estado, e: Entidad, sel: Seleccion, que: string, meta: number): Inversa {
  const opciones: Inversa['opciones'] = [];
  const probar = (nombre: string, x: Seleccion) => {
    const r = resolverTecnica(s, e, x), v = medir(r, que);
    if (!v || v.certeza === 'pendiente' || v.valor + 1e-9 < meta) return false;
    opciones.push({ nombre, potencia: x.potencia, valor: v.valor, coste: r.total, certeza: v.certeza, seleccion: x });
    return true;
  };
  const limpio = { ...sel, supuestos: {} };
  for (const c of lista(e.campos.configuraciones)) probar(texto(c.nombre), { ...limpio, configuracion: texto(c.id), potencia: nulo(c.potencia) });
  const l = limites(e), rs = lista(e.campos.escalas);
  if (l && rs.length) {
    const a = l.minima ?? l.base ?? 0;
    const tope = l.teorica ?? l.validada ?? (l.unidad === '%' ? 100 : Math.max(0, ...deTipo(s, 'recurso').filter((r) => r.campos.grupo === 'energía' && r.campos.protegida !== true).map((r) => s.saldos.get(r.id)?.valor?.num() ?? 0)));
    const puntos = new Set<number>([a, tope]);
    for (const r of rs) {
      const d = nulo(r.desde) ?? l.base ?? 0;
      if (r.modelo === 'lineal' && r.continuo !== true) for (let k = 0, x = d; k < 3000 && x <= tope; k++, x = red(d + k * num(r.cada, 1))) puntos.add(x);
      else if (r.modelo === 'umbrales') Object.keys(obj(r.umbrales)).forEach((k) => puntos.add(Number(k)));
      else if (r.modelo === 'progresivo') { let x = d; (Array.isArray(r.pasos) ? r.pasos : []).forEach((p) => { x = red(x + num(p)); puntos.add(x); }); }
      else if (r.modelo === 'porcentual' && r.propiedad === que && num(r.referencia)) puntos.add(red(Math.ceil((meta / num(r.referencia)) * 1e6) / 1e4));
      else if (r.modelo === 'lineal' && r.propiedad === que) { const v0 = nulo(obj(e.campos.propiedades)[que]), q = leerFormula(texto(r.suma))?.fijo ?? 0; if (v0 !== null && q > 0) puntos.add(red(d + Math.max(0, Math.ceil(((meta - v0) / q) * num(r.cada, 1) * 1e4) / 1e4))); }
      else for (let k = 0; k <= 1000; k++) puntos.add(red(Math.round((a + ((tope - a) * k) / 1000) * 100) / 100));
    }
    for (const x of [...puntos].filter((p) => p >= a && p <= tope).sort((p, q) => p - q)) if (probar('Según la regla', { ...limpio, configuracion: null, potencia: x })) break;
  }
  if (opciones.length) return { opciones: opciones.sort((x, y) => (x.coste && y.coste ? x.coste.cmp(y.coste) : 0)), motivo: null };
  return { opciones, motivo: rs.length ? 'Ninguna configuración ni regla cargada llega a ese resultado dentro de los límites.' : 'No hay una regla confirmada para calcularlo. Hace falta investigación o adjudicación.' };
}

/** Cambia el estado de algo sostenido y, con él, el efecto que enciende. */
export function cambiarEstado(s: Estado, e: Entidad, nuevo: string): Op[] {
  const efectos = [...new Set(modalidades(e).map((m) => texto(m.datos.activa)).filter((x) => x && s.entidades.has(x)))];
  return [...(e.campos.estado_activo === nuevo ? [] : [op.fijar(s, e.id, 'estado_activo', nuevo)]), ...efectos.filter((x) => (s.entidades.get(x)!.campos.activo === true) !== (nuevo !== 'inactiva')).map((x) => op.fijar(s, x, 'activo', nuevo !== 'inactiva'))];
}

// ── Técnicas sostenidas y tiempo ─────────────────────────────────────────────
export interface Sostenida { entidad: Entidad; estado: Obj; reserva: string; coste: Dec | null }
export function sostenidas(s: Estado): Sostenida[] {
  return activas(s).flatMap((e) => {
    const a = lista(e.campos.estados).find((x) => texto(x.id) === e.campos.estado_activo);
    if (!a) return [];
    const u = nulo(a.coste_u_s);
    return [{ entidad: e, estado: a, reserva: texto(e.campos.paga), coste: u === null ? null : Dec.de(u.toString()) }];
  });
}
export interface Balance { reserva: Entidad; saldo: Dec | null; genera: Dec | null; consume: Dec; desconocidos: number; neto: Dec | null; autonomia: Dec | null }
/** Tasas por minuto de cada reserva con lo que está encendido ahora. */
export function balances(s: Estado): Balance[] {
  const ss = sostenidas(s);
  return deTipo(s, 'recurso').filter((r) => r.campos.grupo === 'energía' && r.campos.protegida !== true).map((r) => {
    const g = nulo(r.campos.generacion_u_min), mias = ss.filter((x) => x.reserva === r.id);
    const genera = g === null ? null : Dec.de(g.toString());
    const consume = mias.reduce((t, x) => (x.coste ? t.mas(x.coste.por(Dec.de(60))) : t), Dec.cero);
    const neto = genera ? genera.menos(consume) : null;
    const saldo = s.saldos.get(r.id)?.valor ?? null;
    return { reserva: r, saldo, genera, consume, desconocidos: mias.filter((x) => !x.coste).length, neto, autonomia: neto && saldo && neto.cmp(Dec.cero) < 0 ? saldo.entre(neto.neg()) : null };
  });
}
export interface LineaTiempo { clave: string; reserva: string; concepto: string; delta: Dec | null }
/** Qué pasaría al avanzar el tiempo. Lo desconocido se muestra y no se cobra. */
export function planTiempo(s: Estado, segundos: Dec): LineaTiempo[] {
  const l: LineaTiempo[] = balances(s).filter((b) => b.genera && b.genera.cmp(Dec.cero) > 0).map((b) => ({ clave: `g:${b.reserva.id}`, reserva: b.reserva.id, concepto: 'Generación', delta: porTiempo(b.genera!, 'min', segundos) }));
  for (const x of sostenidas(s)) l.push({ clave: `m:${x.entidad.id}`, reserva: x.reserva, concepto: `${texto(x.entidad.campos.nombre)}, ${texto(x.estado.nombre).toLowerCase()}`, delta: x.coste && x.reserva ? porTiempo(x.coste, 's', segundos).neg() : null });
  return l;
}

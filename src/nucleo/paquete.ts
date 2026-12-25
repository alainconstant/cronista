import { Dec } from './decimal.ts';
import { canonico, huella, sha256 } from './huella.ts';
import { esBloque, validarCampo, validarTecnica } from './esquema.ts';
import { convertirFicha, esFichaDocumental } from './importarD49.ts';
import { activas, calcular, campo, nombreDe, op as hacer, texto, type Estado } from './registro.ts';

import { nuevoId, Reloj } from './reloj.ts';
import type { Campos, Documento, Evento, Op, Valor } from './tipos.ts';

export type Cambio =
  | { op: 'crear'; id: string; tipo: string; nombre: string; campos?: Campos; motivo?: string; fuente?: string }
  | { op: 'fijar'; id: string; campo: string; valor: Valor; /** valor que se espera encontrar; si hay otro, no se pisa */ antes?: Valor; motivo?: string; fuente?: string }
  | { op: 'lectura'; recurso: string; valor: string | number | null; motivo?: string; fuente?: string }
  | { op: 'mover'; recurso: string; delta: string | number; motivo?: string; fuente?: string; ref?: string };
export interface Paquete { formato: 'cronista/cambios'; version: 1; id?: string; titulo: string; fuente?: string; cambios: Cambio[];
  /** identifica una migración: se aplica una sola vez por personaje */ clave?: string;
  /** motivo por el que no se marca sola */ confirmar?: string;
  /** entra completa o no entra */ conjunto?: boolean;
  /** ante una ficha que ya existe y difiere, queda la local */ si_difiere?: 'conservar';
}
export interface Inicio {
  formato: 'cronista/inicio'; version: 1; nombre: string;
  documentos: { nombre: string; tipo: string; texto: string }[];
  pasos: ({ documento: string } | { paquete: Paquete })[];
}

export type Situacion = 'nuevo' | 'cambia' | 'igual' | 'ya incorporado' | 'posible duplicado' | 'difiere' | 'no se puede';
export interface Renglon {
  clave: string; situacion: Situacion; titulo: string; antes?: string; despues?: string; motivo?: string;
  elegido: boolean; id: string; cambio: Cambio;
}
export interface Paso { titulo: string; fuente?: string; renglones: Renglon[]; confirmar?: string; conjunto?: boolean; aplicada?: boolean }
export interface Plan { nombre: string; documentos: Omit<Documento, 'cr' | 'guardado'>[]; pasos: Paso[]; avisos: string[] }

const limpiar = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
export const sinTildes = limpiar;

/** Encuentra una entidad por id, nombre o alias. Si el nombre es ambiguo, no adivina. */
export function resolver(s: Estado, ref: string): string | null {
  if (s.entidades.has(ref)) return ref;
  const b = limpiar(ref);
  const c = activas(s).filter((e) => limpiar(texto(e.campos.nombre)) === b || (Array.isArray(e.campos.alias) && e.campos.alias.some((a) => limpiar(texto(a)) === b)));
  return c.length === 1 ? c[0]!.id : null;
}

/** Revisa que un texto pegado tenga la forma esperada. Los datos nunca se ejecutan. */
export function validarPaquete(v: unknown): { ok: Paquete } | { error: string } {
  const o = v as Paquete;
  if (!o || typeof o !== 'object' || o.formato !== 'cronista/cambios') return { error: 'No es un bloque de cambios: falta "formato": "cronista/cambios".' };
  if (!Array.isArray(o.cambios)) return { error: 'Falta la lista "cambios".' };
  for (const [i, c] of o.cambios.entries()) {
    const n = `Cambio ${i + 1}`;
    if (!c || typeof c !== 'object') return { error: `${n}: no es un objeto.` };
    if (c.op === 'crear') { if (!c.id || !c.tipo || !c.nombre) return { error: `${n}: "crear" necesita id, tipo y nombre.` }; }
    else if (c.op === 'fijar') { if (!c.id || !c.campo || c.valor === undefined) return { error: `${n}: "fijar" necesita id, campo y valor.` }; }
    else if (c.op === 'lectura') { if (!c.recurso || c.valor === undefined) return { error: `${n}: "lectura" necesita recurso y valor.` }; }
    else if (c.op === 'mover') { if (!c.recurso || c.delta === undefined) return { error: `${n}: "mover" necesita recurso y delta.` }; }
    else return { error: `${n}: no conozco la operación "${(c as { op: string }).op}".` };
    const cifra = c.op === 'lectura' ? c.valor : c.op === 'mover' ? c.delta : null;
    if (cifra !== null) try { Dec.de(cifra); } catch { return { error: `${n}: "${cifra}" no es un número. Usá punto decimal, sin separador de miles.` }; }
  }
  return { ok: o };
}

const ver = (v: Valor | undefined): string => (v === undefined ? '—' : v === null ? 'desconocido' : typeof v === 'object' ? JSON.stringify(v) : v === true ? 'sí' : v === false ? 'no' : String(v));

/** Compara un paquete con el estado actual, sin tocar nada. */
export function planificar(s: Estado, p: Paquete): Renglon[] {
  const veces = new Map<string, number>();
  const creadas = new Set(p.cambios.flatMap((c) => (c.op === 'crear' ? [c.id] : [])));
  const salida: Renglon[] = [];
  const agregar = (cambio: Cambio, r: Partial<Renglon> & { situacion: Situacion; titulo: string }) => {
    const { motivo, fuente, antes: _, ...resto } = cambio as Cambio & { ref?: string; antes?: Valor };
    // un movimiento con referencia se reconoce por ella; si no, por su contenido y su orden de aparición
    const base = cambio.op === 'mover' ? (cambio.ref ? { op: 'mover', recurso: cambio.recurso, ref: cambio.ref } : { ...resto, motivo }) : resto;
    const h = huella(base);
    const n = (veces.get(h) ?? 0) + 1;
    veces.set(h, n);
    const id = `i:${n > 1 ? huella([h, n]) : h}`;
    let { situacion } = r;
    // lo que se deshizo se puede volver a traer; lo vigente no se repite
    if (s.porId.has(id) && !(p.clave && s.anulados.has(id)) && situacion !== 'igual') situacion = 'ya incorporado';
    salida.push({ clave: `${salida.length}`, id, cambio, motivo: motivo ?? undefined, ...r, situacion, elegido: situacion === 'nuevo' || situacion === 'cambia' });
  };
  for (const c0 of p.cambios) {
    if (c0.op === 'crear') {
      if (!s.entidades.has(c0.id)) {
        const mal = validarTecnica(c0.campos ?? {});
        const tocayo = ['capacidad', 'técnica'].includes(c0.tipo) ? activas(s).find((e) => ['capacidad', 'técnica'].includes(texto(e.campos.tipo)) && limpiar(texto(e.campos.nombre)) === limpiar(c0.nombre)) : undefined;
        agregar(c0, mal.length ? { situacion: 'no se puede', titulo: c0.nombre, motivo: `${mal.slice(0, 4).join('. ')}${mal.length > 4 ? `. Y ${mal.length - 4} problemas más` : ''}` }
          : tocayo ? { situacion: 'posible duplicado', titulo: c0.nombre, motivo: `Ya hay una ficha con ese nombre. Para completarla, usá el id ${tocayo.id}` }
          : { situacion: 'nuevo', titulo: `${c0.nombre}`, despues: [c0.tipo, ...(Array.isArray(c0.campos?.ejecucion) ? [(c0.campos.ejecucion as { momento?: string }[]).map((m) => m.momento).join(', ')] : [])].join(': ') });
        continue;
      }
      // ya existe: se propone solo lo que difiere, campo por campo
      const campos: Campos = { nombre: c0.nombre, tipo: c0.tipo, ...(c0.campos ?? {}) };
      const distintos = Object.entries(campos).filter(([k, v]) => canonico(campo(s, c0.id, k)) !== canonico(v) || campo(s, c0.id, k) === undefined);
      if (!distintos.length) agregar(c0, { situacion: 'igual', titulo: c0.nombre });
      for (const [k, v] of distintos) { const mal = campo(s, c0.id, 'ejecucion') || c0.campos?.ejecucion || esBloque(k, v) ? validarCampo(k, v) : []; if (mal.length) { agregar({ op: 'fijar', id: c0.id, campo: k, valor: v }, { situacion: 'no se puede', titulo: `${nombreDe(s, c0.id)} · ${k}`, motivo: mal.slice(0, 4).join('. ') }); continue; } agregar({ op: 'fijar', id: c0.id, campo: k, valor: v, motivo: c0.motivo, fuente: c0.fuente }, { situacion: p.si_difiere === 'conservar' && campo(s, c0.id, k) !== undefined ? 'difiere' : 'cambia', ...(p.si_difiere === 'conservar' && campo(s, c0.id, k) !== undefined ? { motivo: 'Tu versión es distinta y se conserva, salvo que la marques' } : {}), titulo: `${nombreDe(s, c0.id)} · ${k.replace(/_/g, ' ')}`, antes: ver(campo(s, c0.id, k)), despues: ver(v) }); }
      continue;
    }
    if (c0.op === 'fijar') {
      const id = creadas.has(c0.id) ? c0.id : resolver(s, c0.id);
      if (!id) { agregar(c0, { situacion: 'no se puede', titulo: `${c0.id} · ${c0.campo}`, motivo: 'No encuentro esa ficha, o hay más de una con ese nombre' }); continue; }
      const c = { ...c0, id };
      const antes = campo(s, id, c.campo);
      const mal = campo(s, id, 'ejecucion') || esBloque(c.campo, c.valor) ? validarCampo(c.campo, c.valor) : [];
      if (mal.length) { agregar(c, { situacion: 'no se puede', titulo: `${nombreDe(s, id)} · ${c.campo}`, motivo: mal.slice(0, 4).join('. ') }); continue; }
      const igual = antes !== undefined && canonico(antes) === canonico(c.valor);
      const otro = !igual && c0.antes !== undefined && canonico(antes ?? null) !== canonico(c0.antes);
      agregar(c, { situacion: igual ? 'igual' : otro ? 'difiere' : 'cambia', ...(otro ? { motivo: `Se esperaba ${ver(c0.antes)}. Se conserva lo tuyo, salvo que la marques` } : {}), titulo: `${nombreDe(s, id)} · ${c.campo.replace(/_/g, ' ')}`, antes: ver(antes), despues: ver(c.valor) });
      continue;
    }
    const rec = creadas.has(c0.recurso) ? c0.recurso : resolver(s, c0.recurso);
    const cambio = rec ? { ...c0, recurso: rec } : c0;
    const nuevoRec = p.cambios.find((x) => x.op === 'crear' && x.id === c0.recurso) as Extract<Cambio, { op: 'crear' }> | undefined;
    const nom = rec && s.entidades.has(rec) ? nombreDe(s, rec) : nuevoRec?.nombre ?? c0.recurso;
    if (!rec) { agregar(cambio, { situacion: 'no se puede', titulo: nom, motivo: 'No encuentro ese recurso' }); continue; }
    const saldo = s.saldos.get(rec);
    const antes = saldo ? saldo.valor?.ver() ?? 'desconocido' : '—';
    if (c0.op === 'lectura') {
      const v = c0.valor === null ? null : Dec.de(c0.valor);
      const igual = !!saldo && (v === null ? saldo.valor === null : saldo.valor !== null && saldo.valor.cmp(v) === 0);
      agregar(cambio, { situacion: igual ? 'igual' : saldo ? 'cambia' : 'nuevo', titulo: `${nom}: lectura`, antes, despues: v?.ver() ?? 'desconocido' });
    } else {
      const d = Dec.de(c0.delta);
      // el mismo gasto ya anotado a mano: se avisa y queda sin marcar
      const parecido = saldo?.movimientos.some((m) => {
        const e = s.porId.get(m)!;
        return e.op.t === 'mover' && Dec.de(e.op.delta).cmp(d) === 0 && !m.startsWith('i:');
      });
      agregar(cambio, { situacion: parecido ? 'posible duplicado' : 'nuevo', titulo: nom, despues: `${d.cmp(Dec.cero) >= 0 ? '+' : ''}${d.ver()}` });
    }
  }
  return salida;
}

/** Convierte los renglones elegidos en eventos. */
export function incorporar(s: Estado, renglones: Renglon[], reloj: Reloj, cr: string, extra: { lote: string; fuente?: string }): Evento[] {
  let actual = s;
  const nuevos: Evento[] = [];
  const primero = (r: Renglon) => (r.cambio.op === 'crear' ? 0 : r.cambio.op === 'fijar' ? 1 : r.cambio.op === 'lectura' ? 2 : 3);
  const elegidos = renglones.filter((r) => r.elegido && r.situacion !== 'no se puede').sort((a, b) => primero(a) - primero(b));
  let etapa = 0;
  let etapaEventos: Evento[] = [];
  const cerrar = () => { if (etapaEventos.length) { actual = calcular([...actual.eventos, ...etapaEventos]); etapaEventos = []; } };
  const vistos = new Set<string>();
  for (const r of elegidos) {
    const clave = r.cambio.op === 'fijar' ? `${r.cambio.id}|${r.cambio.campo}` : r.cambio.op === 'lectura' ? r.cambio.recurso : '';
    if (primero(r) !== etapa || (clave && vistos.has(clave))) { cerrar(); etapa = primero(r); vistos.clear(); }
    if (clave) vistos.add(clave);
    const c = r.cambio;
    const o: Op = c.op === 'crear' ? hacer.crear(c.id, c.tipo, c.nombre, c.campos ?? {})
      : c.op === 'fijar' ? hacer.fijar(actual, c.id, c.campo, c.valor)
      : c.op === 'lectura' ? hacer.lectura(actual, c.recurso, c.valor === null ? null : Dec.de(c.valor))
      : hacer.mover(actual, c.recurso, Dec.de(c.delta));
    // forzar un repetido o rehacer algo anulado necesita un id nuevo
    const id = actual.porId.has(r.id) ? nuevoId() : r.id;
    const e = reloj.evento(cr, o, { lote: extra.lote, id, motivo: c.motivo, fuente: c.fuente ?? extra.fuente });
    etapaEventos.push(e);
    nuevos.push(e);
  }
  return nuevos;
}

export type Leido =
  | { clase: 'inicio'; inicio: Inicio }
  | { clase: 'cambios'; paquete: Paquete; original?: string }
  | { clase: 'copia'; copia: unknown }
  | { clase: 'texto' }
  | { clase: 'error'; error: string };

export function leerTexto(t: string): Leido {
  // el DM suele envolver el bloque en ```json … ``` con texto alrededor
  const bloque = /```(?:json)?\s*(\{[\s\S]*?\})\s*```/.exec(t)?.[1];
  const candidato = bloque ?? t.trim();
  if (!candidato.startsWith('{')) return { clase: 'texto' };
  let v: unknown;
  try { v = JSON.parse(candidato); } catch (e) { return { clase: 'error', error: `El JSON está cortado o mal escrito: ${(e as Error).message}` }; }
  const f = (v as { formato?: string }).formato;
  if (f === 'cronista/copia') return { clase: 'copia', copia: v };
  if (f === 'cronista/inicio') {
    const i = v as Inicio;
    return Array.isArray(i.documentos) && Array.isArray(i.pasos) ? { clase: 'inicio', inicio: i } : { clase: 'error', error: 'El archivo de inicio está incompleto.' };
  }
  if (esFichaDocumental(v)) return { clase: 'cambios', paquete: convertirFicha(v), original: candidato };
  const r = validarPaquete(v);
  return 'ok' in r ? { clase: 'cambios', paquete: r.ok } : { clase: 'error', error: r.error };
}

export interface Archivo { nombre: string; tipo: string; texto: string }

/** Prepara la vista previa de uno o varios archivos. Los originales se guardan siempre completos. */
export function preparar(s: Estado, archivos: Archivo[]): Plan {
  const plan: Plan = { nombre: '', documentos: [], pasos: [], avisos: [] };
  const paquetes: Paquete[] = [];
  const guardar = (a: Archivo) => {
    const h = sha256(a.texto);
    if (plan.documentos.some((d) => d.huella === h)) plan.avisos.push(`"${a.nombre}" es idéntico a otro archivo; se guarda una sola vez.`);
    else plan.documentos.push({ huella: h, nombre: a.nombre, tipo: a.tipo, texto: a.texto });
  };
  for (const a of archivos) {
    const l = leerTexto(a.texto);
    if (l.clase === 'error') { plan.avisos.push(`"${a.nombre}": ${l.error}`); continue; }
    if (l.clase === 'copia') { plan.avisos.push(`"${a.nombre}" es una copia de seguridad: abrila desde Datos, en Restaurar.`); continue; }
    if (l.clase === 'inicio') {
      plan.nombre = l.inicio.nombre;
      l.inicio.documentos.forEach(guardar);
      for (const paso of l.inicio.pasos) {
        if ('paquete' in paso) {
          const r = validarPaquete(paso.paquete);
          if ('ok' in r) paquetes.push(r.ok); else plan.avisos.push(r.error);
        } else {
          const d = l.inicio.documentos.find((x) => x.nombre === paso.documento);
          const ld = d && leerTexto(d.texto);
          if (ld?.clase === 'cambios') paquetes.push(ld.paquete); else plan.avisos.push(`No pude leer "${paso.documento}".`);
        }
      }
      continue;
    }
    guardar(a);
    if (l.clase === 'cambios') { paquetes.push(l.paquete); plan.nombre ||= l.paquete.titulo; }
    else plan.avisos.push(`"${a.nombre}" se guarda como documento: no trae un bloque de cambios.`);
  }
  // cada paso se compara con el resultado del anterior
  let sim = s;
  const reloj = relojDeEnsayo(s);
  for (const p of paquetes) {
    let renglones = planificar(sim, p);
    const aplicada = !!p.clave && campo(sim, `migracion.${p.clave}`, 'tipo') !== undefined;
    if (aplicada) renglones = renglones.map((r) => ({ ...r, elegido: false, situacion: r.situacion === 'igual' ? 'igual' : 'ya incorporado' }));
    else if (p.clave) { const marca = planificar(sim, { ...p, cambios: [{ op: 'crear', id: `migracion.${p.clave}`, tipo: 'migración', nombre: p.titulo }] })[0]!; renglones.push({ ...marca, clave: 'marca', titulo: 'Registro de esta actualización', despues: 'evita aplicarla dos veces' }); }
    if (p.confirmar) renglones = renglones.map((r) => ({ ...r, elegido: false }));
    plan.pasos.push({ titulo: p.titulo, fuente: p.fuente, renglones, ...(p.confirmar && !aplicada ? { confirmar: p.confirmar } : {}), ...(p.conjunto ? { conjunto: true } : {}), ...(aplicada ? { aplicada: true } : {}) });
    sim = calcular([...sim.eventos, ...incorporar(sim, renglones, reloj, '', { lote: 'ensayo' })]);
  }
  return plan;
}

function relojDeEnsayo(s: Estado) {
  const r = new Reloj('ensayo');
  const u = s.eventos.at(-1);
  if (u) r.ver(u.hlc);
  return r;
}

export function aplicarPlan(s: Estado, plan: Plan, reloj: Reloj, cr: string, lote = nuevoId()): Evento[] {
  let actual = s;
  const todos: Evento[] = [];
  for (const p of plan.pasos) {
    const ev = incorporar(actual, p.renglones, reloj, cr, { lote, fuente: p.fuente ?? p.titulo });
    todos.push(...ev);
    actual = calcular([...actual.eventos, ...ev]);
  }
  return todos;
}

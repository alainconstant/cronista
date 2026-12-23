import type { Cambio, Paquete } from './paquete.ts';
import type { Campos, Valor } from './tipos.ts';

/** Traduce la ficha documental (JSON con "tablas" y "personaje_id") a entidades. No descarta ningún campo. */
const TIPO_TABLA: Record<string, string> = {
  atributos: 'atributo', habilidades: 'habilidad', recursos: 'recurso', ca: 'escenario de CA', magia: 'conjuro', nucleos: 'núcleo',
  saldos: 'lectura histórica', ramas: 'técnica', fortuna: 'fortuna', ensayos: 'ensayo', tiradas: 'tirada',
};
const TIPO_GRUPO: Record<string, string> = {
  'Equipo y custodia': 'ficha de equipo', 'Historia y pertenencias': 'historia', 'Campo de Espadas': 'registro del duelo', 'Continuación de partida': 'registro del duelo',
};
type Obj = Record<string, Valor>;
const esObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

export const esFichaDocumental = (v: unknown): v is Obj => esObj(v) && esObj(v.tablas) && typeof v.personaje_id === 'string';

export function convertirFicha(j: Obj): Paquete {
  const cambios: Cambio[] = [];
  const crear = (id: string, tipo: string, nombre: string, campos: Campos) => cambios.push({ op: 'crear', id, tipo, nombre, campos });

  const propios: Campos = {};
  const bloques: Campos = {};
  for (const [k, v] of Object.entries(j)) {
    if (k === 'nombre') continue;
    if (['tablas', 'fichas', 'arquitecturas', 'programa_al_corte_01', 'evidencia_historica', 'fuentes', 'criterios', 'pendientes'].includes(k)) continue;
    if (esObj(v) && !['pv', 'clases'].includes(k)) bloques[k] = v; else propios[k] = v;
  }
  crear(`personaje.${j.personaje_id}`, 'personaje', String(j.nombre ?? j.personaje_id), { ...propios, tipo_archivo: 'ficha documental' });
  for (const [k, v] of Object.entries(bloques)) crear(`documento.${k}`, 'dato general', k.replace(/_/g, ' '), v as Campos);

  for (const [tabla, t] of Object.entries(j.tablas as Record<string, Obj>)) {
    for (const f of t.filas as Obj[]) {
      const claves = Object.keys(f).filter((c) => c !== 'id');
      const titulo = claves[0]!;
      const campos: Campos = { fuente: t.fuente ?? '', tabla: t.titulo ?? tabla };
      for (const c of claves.slice(1)) campos[c] = f[c]!;
      if (tabla === 'recursos') {
        cambios.push({ op: 'lectura', recurso: String(f.id), valor: f.disponible == null ? null : String(f.disponible), motivo: `Saldo de la ficha (${f.corte})` });
        delete campos.disponible;
        campos.saldo_en_ficha = f.disponible ?? null;
      }
      crear(String(f.id), TIPO_TABLA[tabla] ?? tabla, String(f[titulo]), campos);
    }
  }
  for (const f of (j.fichas ?? []) as Obj[]) {
    const { id, nombre, ...r } = f;
    crear(String(id), TIPO_GRUPO[String(f.grupo)] ?? 'capacidad', String(nombre), r);
  }
  for (const a of (j.arquitecturas ?? []) as Obj[]) crear(`arquitectura.${a.id}`, 'arquitectura', String(a.nombre), { detalle: a.funcion ?? '' });
  for (const [k, v] of Object.entries((j.programa_al_corte_01 ?? {}) as Obj)) crear(`programa.${k.toLowerCase().replace(/[^\p{L}\d]+/gu, '_')}`, 'línea de investigación', k, { temas: v });
  for (const e of (j.evidencia_historica ?? []) as Obj[]) crear(`evidencia.${e.seccion}`, 'evidencia', String(e.titulo), { seccion: e.seccion!, texto: e.texto! });
  for (const [k, v] of Object.entries((j.fuentes ?? {}) as Record<string, Obj>)) crear(`fuente.${k}`, 'fuente', String(v.titulo), { clave: k, ...(v.url ? { url: v.url } : {}), ...(v.modificado ? { modificado: v.modificado } : {}) });
  ((j.criterios ?? []) as string[]).forEach((t, i) => crear(`criterio.${i + 1}`, 'criterio', `Criterio ${i + 1}`, { texto: t }));
  ((j.pendientes ?? []) as string[]).forEach((t, i) => crear(`pendiente.ficha_${i + 1}`, 'pendiente', `Dato por cerrar ${i + 1}`, { texto: t, resuelto: false }));

  // primero las entidades y después los saldos
  cambios.sort((a, b) => Number(a.op === 'lectura') - Number(b.op === 'lectura'));
  return { formato: 'cronista/cambios', version: 1, id: `ficha-${j.personaje_id}-d${j.dia}`, titulo: `Ficha de ${j.alias ?? j.nombre}, día ${j.dia}`, fuente: `Ficha documental ${j.fecha_revision ?? ''}`.trim(), cambios };
}

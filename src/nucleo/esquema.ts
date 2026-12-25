import { leerFormula } from './dados.ts';
import { comprobar } from './formula.ts';
import type { Campos, Valor } from './tipos.ts';

/**
 * Descripción única de una técnica. De acá salen el editor, la validación al importar
 * y el esquema que se le pasa a quien prepara el catálogo.
 */
export type ClaseDato = 'texto' | 'numero' | 'opcion' | 'sugerencia' | 'lista' | 'dados' | 'si_no' | 'mapa' | 'formula' | 'costos';
export interface Dato { clase: ClaseDato; ayuda: string; opciones?: readonly string[]; requerido?: boolean; nulo?: boolean; valores?: 'dados' | 'libre' }
export interface Bloque { titulo: string; forma: 'lista' | 'objeto' | 'textos' | 'mapa'; ayuda: string; datos?: Record<string, Dato>; opciones?: readonly string[] }

export const CERTEZAS = ['confirmado', 'estimado', 'pendiente'] as const;
export const MOMENTOS = ['acción', 'adicional', 'reacción', 'movimiento', 'al impactar', 'al recibir daño', 'al comenzar el turno', 'al finalizar el turno', 'libre', 'automática', 'sostenida', 'modificación', 'sustituye un ataque', 'preparación', 'acción experimental', 'fuera de turno', 'fuera de combate'] as const;
export const FUNCIONES = ['ofensiva', 'defensiva', 'movilidad', 'recuperación', 'control', 'percepción', 'espacial', 'equipamiento', 'dominio'] as const;
export const CONCEPTOS = ['activación', 'base', 'configuración', 'ejecución', 'modificación', 'por objetivo', 'por manifestación', 'desarrollo'] as const;
export const MODELOS = ['lineal', 'umbrales', 'porcentual', 'progresivo', 'fórmula'] as const;
export const CLASES_DESCUENTO = ['reducción de coste', 'reutilización', 'recuperación posterior', 'incremento de potencia', 'eficiencia'] as const;

const id: Dato = { clase: 'texto', requerido: true, ayuda: 'Identificador corto en minúsculas, único dentro de la lista. No cambia aunque cambie el nombre.' };
const estado: Dato = { clase: 'opcion', opciones: CERTEZAS, ayuda: 'confirmado: lo adjudicó el DM. estimado: razonable pero sin adjudicar. pendiente: falta resolver.' };
const nota: Dato = { clase: 'texto', ayuda: 'Condiciones o aclaraciones.' };
const nombre: Dato = { clase: 'texto', requerido: true, ayuda: 'Nombre visible.' };

export const ESQUEMA: Record<string, Bloque> = {
  ejecucion: {
    titulo: 'Modalidades de ejecución', forma: 'lista', ayuda: 'Cada forma de usar la técnica. Con al menos una, aparece sola en Juego.',
    datos: {
      id, momento: { clase: 'sugerencia', opciones: MOMENTOS, requerido: true, ayuda: 'Cuándo se usa. Se puede escribir uno nuevo.' },
      nombre: { clase: 'texto', ayuda: 'Solo si la modalidad se llama distinto que la técnica.' },
      condicion: { clase: 'texto', ayuda: 'Requisito para poder usarla.' },
      ataque: { clase: 'numero', nulo: true, ayuda: 'Bonificador de ataque. null si no se conoce; omitir si no ataca.' },
      salvacion: { clase: 'texto', ayuda: 'Atributo de la salvación, por ejemplo DES.' },
      cd: { clase: 'numero', nulo: true, ayuda: 'CD de la salvación. null si no se conoce.' },
      usa: { clase: 'costos', ayuda: 'Recursos que no son energía: [{"recurso": "recursos.canalizar_divinidad", "cantidad": 1}].' },
      costes: { clase: 'lista', ayuda: 'Ids de los costes que cobra esta modalidad. Si se omite, cobra todos menos los de desarrollo.' },
      componentes: { clase: 'lista', ayuda: 'Ids de los componentes que usa. Si se omite, usa todos.' },
      activa: { clase: 'texto', ayuda: 'Id de un efecto que se enciende al usarla, por ejemplo efecto.escudo.' },
    },
  },
  componentes: {
    titulo: 'Componentes de daño o efecto', forma: 'lista', ayuda: 'Uno por cada parte independiente. No se suman naturalezas distintas.',
    datos: {
      id, nombre, dados: { clase: 'dados', nulo: true, ayuda: 'Dados y fijo a la potencia base, por ejemplo 10d8 o 30d10+40. null si no se conoce.' },
      naturaleza: { clase: 'texto', nulo: true, ayuda: 'Tipo de daño o de efecto. null si no se conoce: toma la naturaleza que se elija al ejecutar.' },
      funcion: { clase: 'opcion', opciones: ['daño', 'curación', 'protección', 'reducción de daño', 'otro'], ayuda: 'Por defecto, daño.' },
      impacto: { clase: 'si_no', ayuda: 'true si tiene su propia tirada de impacto.' },
      requiere: { clase: 'lista', ayuda: 'Ids de componentes que tienen que haber impactado antes.' },
      confirmar: { clase: 'texto', ayuda: 'Pregunta que se hace al resolver, por ejemplo "¿Convergieron?".' },
      condicion: { clase: 'texto', ayuda: 'Daño condicional: cuándo se aplica.' }, estado,
    },
  },
  costes: {
    titulo: 'Costes de energía', forma: 'lista', ayuda: 'Lista vacía: no cuesta energía. Sin este campo: coste desconocido.',
    datos: {
      id, concepto: { clase: 'opcion', opciones: CONCEPTOS, requerido: true, ayuda: 'desarrollo es lo que costó investigarla: se guarda y nunca se cobra al usarla.' },
      u: { clase: 'numero', nulo: true, requerido: true, ayuda: 'Unidades. null si no se conoce; nunca 0 por falta de dato.' },
      descuentos_incluidos: { clase: 'lista', nulo: true, ayuda: 'Descuentos que la cifra ya trae aplicados. [] si no trae ninguno, null si no se sabe.' },
      nota, estado,
    },
  },
  configuraciones: {
    titulo: 'Configuraciones adjudicadas', forma: 'lista', ayuda: 'Tabla de resultados concretos aprobados por el DM. No permite deducir los valores intermedios.',
    datos: {
      id, nombre, version: { clase: 'texto', ayuda: 'Versión de la técnica a la que corresponde, por ejemplo II.' },
      potencia: { clase: 'numero', nulo: true, ayuda: 'Valor en la unidad de limites.unidad.' },
      coste_u: { clase: 'numero', nulo: true, ayuda: 'Coste total de ejecutarla así. Reemplaza a los costes de activación, base y ejecución. null si no se midió.' },
      componentes: { clase: 'mapa', valores: 'dados', ayuda: 'Dados de cada componente en esta configuración: {"principal": "30d10+40"}.' },
      propiedades: { clase: 'mapa', valores: 'libre', ayuda: 'Otras propiedades: {"radio_m": 90}.' },
      naturaleza: { clase: 'texto', ayuda: 'Naturaleza que toman los componentes que no tienen una propia.' },
      cd: { clase: 'numero', nulo: true, ayuda: 'CD en esta configuración.' }, fuente: { clase: 'texto', ayuda: 'Dónde consta.' }, estado,
    },
  },
  escalas: {
    titulo: 'Reglas de escalamiento', forma: 'lista', ayuda: 'Solo reglas que el DM haya dado. Cada propiedad puede usar un modelo distinto.',
    datos: {
      id, propiedad: { clase: 'texto', requerido: true, ayuda: '"componente:ID" para dados, "coste", "cd", o una propiedad como "radio_m".' },
      modelo: { clase: 'opcion', opciones: MODELOS, requerido: true, ayuda: 'Cómo se calcula. La tabla de adjudicaciones va en configuraciones.' },
      desde: { clase: 'numero', ayuda: 'Punto de partida, en la unidad de limites. Por defecto, la potencia base.' },
      cada: { clase: 'numero', ayuda: 'lineal: cuánta inversión hace falta para un paso.' },
      suma: { clase: 'texto', ayuda: 'lineal y progresivo: lo que agrega cada paso, "1d10" o "5".' },
      continuo: { clase: 'si_no', ayuda: 'lineal: true si también valen los pasos incompletos. Solo para números, no para dados.' },
      umbrales: { clase: 'mapa', valores: 'dados', ayuda: 'umbrales: valor total desde cada inversión, {"50": "12d8", "100": "15d8"}.' },
      referencia: { clase: 'numero', ayuda: 'porcentual: valor al 100 %.' },
      pasos: { clase: 'lista', ayuda: 'progresivo: inversión que pide cada paso, en orden, [10, 15, 25].' },
      expresion: { clase: 'formula', ayuda: 'fórmula: con potencia, energia, extra, base, objetivos, manifestaciones, nivel, competencia, FUE, DES, CON, INT, SAB, CAR. Funciones: min, max, piso, techo, redondeo, raiz, abs, si.' },
      dado: { clase: 'texto', ayuda: 'fórmula: si el resultado es una cantidad de dados, cuál, por ejemplo d10.' },
      fijo: { clase: 'numero', ayuda: 'fórmula con dado: modificador fijo que se suma.' }, nota, estado,
    },
  },
  limites: {
    titulo: 'Límites de potencia', forma: 'objeto', ayuda: 'Todos en la misma unidad.',
    datos: {
      unidad: { clase: 'opcion', opciones: ['%', 'u'], requerido: true, ayuda: '% de la referencia, o unidades invertidas.' },
      minima: { clase: 'numero', nulo: true, ayuda: 'Potencia mínima.' }, base: { clase: 'numero', nulo: true, ayuda: 'Potencia a la que valen los dados base.' },
      maxima_validada: { clase: 'numero', nulo: true, ayuda: 'La mayor que se demostró.' }, maxima_teorica: { clase: 'numero', nulo: true, ayuda: 'Límite técnico, si existe.' },
    },
  },
  referencia: {
    titulo: 'Referencia del porcentaje', forma: 'objeto', ayuda: 'Sobre qué se calcula el %. No se asume que sea la reserva total.',
    datos: { nombre: { clase: 'texto', nulo: true, ayuda: 'Qué representa el 100 %.' }, unidades: { clase: 'numero', nulo: true, ayuda: 'Cuántas u son el 100 %. null si no se conoce.' } },
  },
  estados: {
    titulo: 'Estados de mantenimiento', forma: 'lista', ayuda: 'Para lo que queda activo. El consumo se cobra al avanzar el tiempo.',
    datos: { id, nombre: { clase: 'sugerencia', requerido: true, opciones: ['Preparada', 'Latente', 'Mantenimiento mínimo', 'Actividad ordinaria', 'Actividad intensa', 'Potencia máxima', 'Recuperación'], ayuda: 'Inactiva ya existe siempre.' }, coste_u_s: { clase: 'numero', nulo: true, ayuda: 'Unidades por segundo. null si no se conoce.' }, coste_u_min: { clase: 'numero', nulo: true, ayuda: 'O unidades por minuto. Poné una de las dos, la que figure en la fuente.' }, nota, estado },
  },
  proyectos: {
    titulo: 'Proyectos en paralelo', forma: 'objeto', ayuda: 'Para una capacidad que sostiene varias investigaciones a la vez. Cada proyecto es una ficha de tipo "proyecto" con gestor (id de esta capacidad) y situacion: activo, suspendido o archivado.',
    datos: {
      plazas: { clase: 'numero', requerido: true, ayuda: 'Cuántos pueden estar activos.' },
      coste_total_u_min: { clase: 'lista', requerido: true, ayuda: 'Gasto de todos juntos por minuto según cuántos haya activos, empezando por ninguno: [0, 0.5, 1.1].' },
      suspendido_u_min: { clase: 'numero', nulo: true, ayuda: 'Lo que consume cada uno en pausa. null si no se conoce.' },
    },
  },
  descuentos: {
    titulo: 'Descuentos que otorga', forma: 'lista', ayuda: 'Van en quien da el beneficio, no en quien lo recibe. Se aplican solo si los elegís.',
    datos: {
      id, nombre, clase: { clase: 'opcion', opciones: CLASES_DESCUENTO, requerido: true, ayuda: 'Solo reducción de coste y reutilización bajan el coste. Las demás se informan.' },
      porcentaje: { clase: 'numero', nulo: true, ayuda: 'Magnitud en %.' }, unidades: { clase: 'numero', nulo: true, ayuda: 'O una cantidad fija de u.' },
      conceptos: { clase: 'lista', opciones: CONCEPTOS, ayuda: 'Qué parte del coste afecta. Si se omite, todas.' },
      aplica_a: { clase: 'lista', ayuda: 'Ids, naturalezas o etiquetas alcanzadas. ["*"] para cualquiera.' },
      condicion: { clase: 'texto', ayuda: 'Cuándo corresponde.' }, orden: { clase: 'numero', ayuda: 'Orden de aplicación, de menor a mayor.' },
      excluyente: { clase: 'texto', ayuda: 'Los que comparten este nombre no se acumulan entre sí.' }, estado,
    },
  },
  propiedades: { titulo: 'Propiedades', forma: 'mapa', ayuda: 'Valores a la potencia base: alcance_m, radio_m, duracion_s, velocidad_m, objetivos, curacion. null si no se conoce.' },
  naturalezas: { titulo: 'Naturalezas energéticas', forma: 'textos', ayuda: 'Si hay más de una, se elige al ejecutar.' },
  funciones: { titulo: 'Funciones', forma: 'textos', opciones: FUNCIONES, ayuda: 'Para los filtros.' },
  etiquetas: { titulo: 'Etiquetas', forma: 'textos', ayuda: 'Categorías propias y búsqueda.' },
  arquitecturas: { titulo: 'Arquitecturas participantes', forma: 'textos', ayuda: 'Ids o nombres.' },
  compatible_con: { titulo: 'Combinaciones aprobadas', forma: 'textos', ayuda: 'Ids con los que el DM ya aprobó combinarla. Las demás quedan como experimentales.' },
  incompatible_con: { titulo: 'Incompatible con', forma: 'textos', ayuda: 'Ids con los que no se puede combinar.' },
};

const numero = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
function revisarDato(d: Dato, v: Valor | undefined, donde: string, e: string[]) {
  if (v === undefined) { if (d.requerido) e.push(`${donde}: falta`); return; }
  if (v === null) { if (!d.nulo) e.push(`${donde}: no puede ser null${d.requerido ? '' : '; si no corresponde, omitilo'}`); return; }
  const es = (ok: boolean, que: string) => { if (!ok) e.push(`${donde}: ${que}`); };
  switch (d.clase) {
    case 'numero': es(numero(v), `tiene que ser un número, no ${JSON.stringify(v)}`); break;
    case 'si_no': es(typeof v === 'boolean', 'tiene que ser true o false'); break;
    case 'opcion': es(d.opciones!.includes(v as string), `"${String(v)}" no es una opción. Usá: ${d.opciones!.join(', ')}`); break;
    case 'dados': es(typeof v === 'string' && !!leerFormula(v), `"${String(v)}" no son dados válidos, como 10d8+5`); break;
    case 'lista': es(Array.isArray(v), 'tiene que ser una lista'); if (Array.isArray(v) && d.opciones) v.forEach((x) => es(d.opciones!.includes(x as string), `"${String(x)}" no es una opción. Usá: ${d.opciones!.join(', ')}`)); break;
    case 'mapa':
      es(typeof v === 'object' && !Array.isArray(v), 'tiene que ser un objeto');
      if (typeof v === 'object' && !Array.isArray(v) && d.valores === 'dados') for (const [k, x] of Object.entries(v)) es(numero(x) || (typeof x === 'string' && !!leerFormula(x)), `"${k}" no tiene dados válidos`);
      break;
    case 'costos': es(Array.isArray(v) && v.every((x) => !!x && typeof x === 'object' && !Array.isArray(x) && typeof x.recurso === 'string' && (numero(x.cantidad) || x.cantidad === null)), 'cada elemento necesita recurso y cantidad'); break;
    case 'formula': { const m = typeof v === 'string' ? comprobar(v) : 'tiene que ser un texto'; es(!m, m ?? ''); break; }
    default: es(typeof v === 'string', 'tiene que ser un texto');
  }
}
/** Fuera de una técnica, nombres como "componentes" pueden ser una simple lista de textos. */
export const esBloque = (campo: string, v: Valor | undefined): boolean => !!ESQUEMA[campo] && !(ESQUEMA[campo]!.forma === 'lista' && Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string'));
/** Revisa un campo de técnica. Devuelve los problemas con su ubicación exacta. */
export function validarCampo(campo: string, v: Valor | undefined): string[] {
  const b = ESQUEMA[campo];
  if (!b || v === undefined || v === null) return [];
  const e: string[] = [];
  const objeto = (o: Valor, donde: string) => {
    if (!o || typeof o !== 'object' || Array.isArray(o)) { e.push(`${donde}: tiene que ser un objeto`); return; }
    for (const [k, d] of Object.entries(b.datos!)) revisarDato(d, o[k], `${donde}.${k}`, e);
    for (const k of Object.keys(o)) if (!b.datos![k]) e.push(`${donde}.${k}: no existe en el esquema`);
  };
  if (b.forma === 'textos') { if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) e.push(`${campo}: tiene que ser una lista de textos`); }
  else if (b.forma === 'mapa') { if (typeof v !== 'object' || Array.isArray(v)) e.push(`${campo}: tiene que ser un objeto`); }
  else if (b.forma === 'objeto') objeto(v, campo);
  else if (!Array.isArray(v)) e.push(`${campo}: tiene que ser una lista`);
  else {
    const ids = new Set<string>();
    v.forEach((o, i) => {
      objeto(o, `${campo}[${i}]`);
      const x = o && typeof o === 'object' && !Array.isArray(o) ? o.id : null;
      if (typeof x === 'string') { if (ids.has(x)) e.push(`${campo}[${i}].id: "${x}" está repetido`); ids.add(x); }
    });
  }
  if (campo === 'estados' && Array.isArray(v) && !e.length) v.forEach((o, i) => { const x = o as Record<string, Valor>; if ((x.coste_u_s === undefined) === (x.coste_u_min === undefined)) e.push(`estados[${i}]: poné coste_u_s o coste_u_min, una de las dos`); });
  if (campo === 'escalas' && Array.isArray(v) && !e.length) v.forEach((o, i) => {
    const x = o as Record<string, Valor>;
    const falta = { lineal: ['cada', 'suma'], umbrales: ['umbrales'], porcentual: ['referencia'], progresivo: ['pasos', 'suma'], fórmula: ['expresion'] }[x.modelo as string]!.filter((k) => x[k] === undefined);
    if (falta.length) e.push(`escalas[${i}]: el modelo ${String(x.modelo)} necesita ${falta.join(' y ')}`);
    if (typeof x.cada === 'number' && x.cada <= 0) e.push(`escalas[${i}].cada: tiene que ser mayor que cero`);
    if (typeof x.suma === 'string' && !leerFormula(x.suma)) e.push(`escalas[${i}].suma: "${x.suma}" no es válido; usá "1d10" o "5"`);
  });
  return e;
}
/** Referencias internas: ids de componentes y costes que no existen. */
export function validarTecnica(c: Campos): string[] {
  const e = Object.keys(ESQUEMA).flatMap((k) => (c.ejecucion || esBloque(k, c[k]) ? validarCampo(k, c[k]) : []));
  if (e.length) return e;
  const ids = (k: string) => new Set((Array.isArray(c[k]) ? c[k] : []).map((x) => (x as Record<string, Valor>).id as string));
  const comp = ids('componentes'), cost = ids('costes');
  const L = (k: string) => (Array.isArray(c[k]) ? c[k] : []) as Record<string, Valor>[];
  const hay = (l: Valor | undefined, en: Set<string>, donde: string) => (Array.isArray(l) ? l : []).forEach((x) => { if (!en.has(x as string)) e.push(`${donde}: "${String(x)}" no existe`); });
  L('ejecucion').forEach((m, i) => { if (c.componentes) hay(m.componentes, comp, `ejecucion[${i}].componentes`); if (c.costes) hay(m.costes, cost, `ejecucion[${i}].costes`); });
  L('componentes').forEach((m, i) => hay(m.requiere, comp, `componentes[${i}].requiere`));
  L('configuraciones').forEach((m, i) => hay(Object.keys((m.componentes ?? {}) as object), comp, `configuraciones[${i}].componentes`));
  L('escalas').forEach((m, i) => { const p = String(m.propiedad); if (p.startsWith('componente:')) hay([p.slice(11)], comp, `escalas[${i}].propiedad`); });
  return e;
}

/** JSON Schema estándar, para que cualquier herramienta pueda validar el catálogo. */
export function esquemaJSON() {
  const dato = (d: Dato): object => {
    const nulo = (o: Record<string, unknown>) => (d.nulo ? { anyOf: [o, { type: 'null' }] } : o);
    const base: Record<ClaseDato, Record<string, unknown>> = {
      texto: { type: 'string' }, sugerencia: { type: 'string', examples: d.opciones }, formula: { type: 'string' }, numero: { type: 'number' }, si_no: { type: 'boolean' },
      opcion: { enum: d.opciones }, dados: { type: 'string', pattern: '^[+-]?(\\d*d\\d+|\\d+)([+-](\\d*d\\d+|\\d+))*$' }, lista: { type: 'array', ...(d.opciones ? { items: { enum: d.opciones } } : {}) }, mapa: { type: 'object' },
      costos: { type: 'array', items: { type: 'object', required: ['recurso', 'cantidad'], additionalProperties: false, properties: { recurso: { type: 'string' }, cantidad: { type: ['number', 'null'] } } } },
    };
    return { description: d.ayuda, ...nulo(base[d.clase]) };
  };
  const objeto = (b: Bloque) => ({ type: 'object', additionalProperties: false, required: Object.entries(b.datos!).filter(([, d]) => d.requerido).map(([k]) => k), properties: Object.fromEntries(Object.entries(b.datos!).map(([k, d]) => [k, dato(d)])) });
  const bloque = (b: Bloque): object => ({ title: b.titulo, description: b.ayuda, ...(b.forma === 'lista' ? { type: 'array', items: objeto(b) } : b.forma === 'objeto' ? objeto(b) : b.forma === 'textos' ? { type: 'array', items: { type: 'string', ...(b.opciones ? { examples: b.opciones } : {}) } } : { type: 'object' }) });
  const txt = (description: string, extra = {}) => ({ type: 'string', description, ...extra });
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'Cronista: catálogo de técnicas, versión 1', type: 'object', required: ['formato', 'version', 'titulo', 'cambios'],
    properties: {
      formato: { const: 'cronista/cambios' }, version: { const: 1 }, titulo: txt('Nombre de la entrega'), fuente: txt('Documento o STAMP de origen'),
      cambios: { type: 'array', items: { oneOf: [{ $ref: '#/$defs/tecnica' }, { $ref: '#/$defs/fijar' }, { $ref: '#/$defs/lectura' }, { $ref: '#/$defs/mover' }] } },
    },
    $defs: {
      tecnica: {
        type: 'object', required: ['op', 'id', 'tipo', 'nombre', 'campos'], properties: {
          op: { const: 'crear' }, id: txt('Permanente, en minúsculas y sin tildes: capacidad.nombre_version. Si ya existe, se proponen solo las diferencias.', { pattern: '^[a-z0-9_]+(\\.[a-z0-9_]+)+$' }),
          tipo: txt('Normalmente "capacidad" o "técnica".'), nombre: txt('Nombre visible, con sus tildes.'), fuente: txt('Dónde consta.'),
          campos: {
            type: 'object', properties: {
              detalle: txt('Qué hace, en una o dos oraciones.'), limite: txt('Lo que no hace o falta demostrar.'), estado: txt('Desarrollo: hipótesis, experimental, reproducible, adquirida, integrada, superada, histórica.'),
              perspectiva: txt('Quién la ejecuta, si el personaje tiene más de una manifestación.'), categoria: txt('Categoría.'), subcategoria: txt('Subcategoría.'), version: txt('I, II, III…'), version_anterior: txt('Id de la versión previa.'),
              relacion_con_anterior: { enum: ['reemplaza', 'complementa', 'especializa'] }, alias: { type: 'array', items: { type: 'string' } },
              ...Object.fromEntries(Object.entries(ESQUEMA).map(([k, b]) => [k, bloque(b)])),
            },
          },
        },
      },
      fijar: { type: 'object', required: ['op', 'id', 'campo', 'valor'], properties: { op: { const: 'fijar' }, id: txt('Id existente'), campo: txt('Nombre del campo'), valor: {} } },
      lectura: { type: 'object', required: ['op', 'recurso', 'valor'], properties: { op: { const: 'lectura' }, recurso: { type: 'string' }, valor: { type: ['number', 'string', 'null'] } } },
      mover: { type: 'object', required: ['op', 'recurso', 'delta'], properties: { op: { const: 'mover' }, recurso: { type: 'string' }, delta: { type: ['number', 'string'] }, ref: txt('Referencia única') } },
    },
  };
}

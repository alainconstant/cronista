import { Dec } from './decimal.ts';
import { activas, deTipo, nombreDe, num, texto, type Estado } from './registro.ts';
import { cargaProyectos, gestores, proyectosDe } from './proyectos.ts';
import { disponible, porLiquidar, protegidaDe, recargaDe, sostenidas } from './tiempo.ts';
import { conSigno, desglose, maximoDe } from './reglas.ts';
import type { Evento, Valor } from './tipos.ts';

export const SECCIONES = {
  estado: 'Estado actual', recursos: 'Recursos', numeros: 'Atributos y salvaciones', habilidades: 'Habilidades', defensas: 'Defensas y efectos',
  capacidades: 'Capacidades', conjuros: 'Conjuros', inventario: 'Inventario', investigacion: 'Investigaciones y pendientes', tiradas: 'Últimas tiradas', cambios: 'Últimos cambios',
} as const;
export type Seccion = keyof typeof SECCIONES;

const TILDES: Record<string, string> = Object.fromEntries('patrón regeneración ubicación límite reintegración situación sintonía categoría círculo concentración condición duración relación versión integración rematerialización recuperación máximo competición fórmula sección técnica generación mantenimiento economía daño corrección autonomía estabilización título guía investigación habilidad'.split(' ').map((p) => [p.normalize('NFD').replace(/\p{M}/gu, ''), p]));
/** Nombre legible de un dato: "coste_inicial_u" se lee "Coste inicial (u)". */
export const rotulo = (k: string) => {
  const t = k.replace(/_/g, ' ').replace(/ u min$/, ' (u/min)').replace(/ u s$/, ' (u/s)').replace(/ u$/, ' (u)').replace(/ m$/, ' (m)').split(' ').map((p) => TILDES[p] ?? p).join(' ');
  return t ? t[0]!.toUpperCase() + t.slice(1) : k;
};
export const verValor = (v: Valor | undefined): string =>
  v === null || v === undefined ? 'desconocido' : v === true ? 'sí' : v === false ? 'no' : Array.isArray(v) ? v.map(verValor).join(', ') : typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${k.replace(/_/g, ' ')}: ${verValor(x)}`).join('; ') : String(v);

const total = (s: Estado, o: string) => { const t = desglose(s, o).total; return t === null ? 'sin confirmar' : conSigno(t); };

/** Texto listo para pegar en la conversación con el DM. */
export function paraElDM(s: Estado, partes: Seccion[]): string {
  const p = deTipo(s, 'personaje')[0];
  const o: string[] = [];
  const t = (x: string) => o.push('', `## ${x}`);
  o.push(`# ${texto(p?.campos.alias) || texto(p?.campos.nombre) || 'Personaje'}, día ${verValor(p?.campos.dia)}`);
  for (const x of partes) {
    if (x === 'estado') {
      t(SECCIONES.estado);
      for (const k of ['nivel', 'clases', 'ubicacion', 'escena', 'concentracion_actual', 'condiciones']) if (p?.campos[k] !== undefined) o.push(`- ${rotulo(k)}: ${verValor(p.campos[k])}`);
      const c = desglose(s, 'ca');
      o.push(`- CA: ${c.total ?? 'sin confirmar'} (${c.partes.filter((q) => q.activo).map((q) => `${q.nombre} ${q.valor ?? '?'}`).join(' + ')})`);
    } else if (x === 'recursos') {
      t(SECCIONES.recursos);
      for (const r of deTipo(s, 'recurso')) {
        const v = s.saldos.get(r.id)?.valor, m = maximoDe(s, r.id);
        o.push(`- ${texto(r.campos.nombre)}: ${v ? v.ver() : 'desconocido'}${m === null ? '' : ` / ${m}`}${r.campos.unidad ? ` ${texto(r.campos.unidad)}` : ''}${protegidaDe(s, r.id).cmp(Dec.cero) > 0 ? `, ${disponible(s, r.id)?.ver() ?? '?'} disponibles y ${protegidaDe(s, r.id).ver()} protegidas incluidas` : ''}${r.campos.provisional === true ? ', PROVISIONAL' : ''}${recargaDe(s, r.id)?.resta ? `, recarga en curso: faltan ${recargaDe(s, r.id)!.resta} s` : ''}`);
      }
      for (const x of sostenidas(s)) o.push(`- En curso: ${texto(x.entidad.campos.nombre)}, ${x.detalle.toLowerCase()}, ${x.porMinuto ? `${x.porMinuto.ver()} u/min` : 'tarifa sin confirmar'}`);
      for (const e of porLiquidar(s)) o.push(`- Sin liquidar: ${texto(e.campos.nombre)}`);
    } else if (x === 'numeros') {
      t(SECCIONES.numeros);
      for (const a of deTipo(s, 'atributo')) o.push(`- ${texto(a.campos.nombre)} ${verValor(a.campos.valor)}, salvación ${total(s, `ts.${texto(a.campos.nombre)}`)}`);
      o.push(`- Iniciativa ${total(s, 'iniciativa')}, ataque de conjuro ${total(s, 'conjuro.ataque')}, CD ${desglose(s, 'conjuro.cd').total ?? 'sin confirmar'}`);
    } else if (x === 'habilidades') {
      t(SECCIONES.habilidades);
      for (const h of deTipo(s, 'habilidad')) o.push(`- ${texto(h.campos.nombre)}: ${total(s, `hab.${h.id}`)}`);
    } else if (x === 'defensas') {
      t(SECCIONES.defensas);
      const on = deTipo(s, 'efecto').filter((e) => e.campos.activo === true);
      o.push(...(on.length ? on.map((e) => `- ${texto(e.campos.nombre)} (${texto(e.campos.objetivo)} ${verValor(e.campos.valor)})`) : ['- Ninguno activo']));
    } else if (x === 'capacidades') {
      t(SECCIONES.capacidades);
      const lista = activas(s).filter((e) => ['capacidad', 'técnica'].includes(texto(e.campos.tipo))).sort((a, b) => nombreDe(s, a.id).localeCompare(nombreDe(s, b.id)));
      for (const e of lista) o.push(`- ${texto(e.campos.nombre)}${e.campos.perspectiva ? ` [${texto(e.campos.perspectiva)}]` : ''}${e.campos.estado ? `, ${texto(e.campos.estado)}` : ''}`);
    } else if (x === 'conjuros') {
      t(SECCIONES.conjuros);
      for (const e of deTipo(s, 'conjuro')) o.push(`- ${texto(e.campos.nombre)} (${texto(e.campos.origen)}, ${e.campos.circulo == null ? 'invocación' : num(e.campos.circulo) ? `círculo ${verValor(e.campos.circulo)}` : 'truco'}, ${texto(e.campos.estado)})`);
    } else if (x === 'inventario') {
      t(SECCIONES.inventario);
      for (const e of deTipo(s, 'objeto')) o.push(`- ${texto(e.campos.nombre)}${e.campos.cantidad === undefined ? '' : ` × ${verValor(e.campos.cantidad)}`}: ${texto(e.campos.situacion) || 'sin ubicar'}${e.campos.sintonia === true ? ', sintonizado' : ''}`);
    } else if (x === 'investigacion') {
      t(SECCIONES.investigacion);
      for (const g of gestores(s)) { o.push(`- ${texto(g.campos.nombre)}: ${cargaProyectos(s, g).activos} activos`); for (const q of proyectosDe(s, g.id)) o.push(`  - ${texto(q.campos.nombre)}, ${texto(q.campos.situacion)}${q.campos.revision === true ? ', pide revisión' : ''}${q.campos.progreso ? `: ${texto(q.campos.progreso)}` : ''}`); }
      for (const e of deTipo(s, 'investigación', 'pendiente').filter((q) => q.campos.resuelto !== true)) o.push(`- ${texto(e.campos.nombre)}${e.campos.texto ? `: ${texto(e.campos.texto)}` : ''}${e.campos.modificador != null ? `, modificador ${conSigno(num(e.campos.modificador))}` : ''}`);
    } else if (x === 'tiradas') {
      t(SECCIONES.tiradas);
      for (const e of [...deTipo(s, 'tirada'), ...deTipo(s, 'prueba').filter((q) => q.campos.situacion === 'resuelta')].slice(-6)) o.push(`- ${texto(e.campos.nombre)}: ${e.campos.cd !== undefined ? `${verValor(e.campos.total)} contra CD ${verValor(e.campos.cd)}` : ''}${e.campos.cd !== undefined ? '' : verValor(e.campos.resultado ?? e.campos.total_calculado)}${e.campos.resultado_dm ? ` (${texto(e.campos.resultado_dm)})` : ''}`);
    } else {
      t(SECCIONES.cambios);
      for (const e of s.eventos.filter((q) => !s.anulados.has(q.id) && !q.id.startsWith('i:') && q.op.t !== 'anular').slice(-15)) o.push(`- ${describir(s, e)}`);
    }
  }
  return o.join('\n').trim();
}
export function describir(s: Estado, e: Evento): string {
  const x = e.op;
  const m = e.motivo ? ` (${e.motivo})` : '';
  if (x.t === 'crear') return `Nueva ficha: ${x.nombre}${m}`;
  if (x.t === 'fijar') return `${nombreDe(s, x.id)}, ${rotulo(x.campo).toLowerCase()}: ${verValor(x.valor)}${m}`;
  if (x.t === 'lectura') return `${nombreDe(s, x.recurso)} queda en ${x.valor === null ? 'desconocido' : Dec.de(x.valor).ver()}${m}`;
  if (x.t === 'mover') return `${nombreDe(s, x.recurso)} ${x.delta.startsWith('-') ? '' : '+'}${Dec.de(x.delta).ver()}${m}`;
  if (x.t === 'decidir') return `Movimiento ${x.contar ? 'contado aparte' : 'ya incluido en la lectura'}`;
  return `${e.motivo ?? 'Anulado'}: ${x.eventos.length} ${x.eventos.length === 1 ? 'cambio' : 'cambios'}`;
}

/** Estimación gruesa para español: unos 3,6 caracteres por token. */
export const estimarTokens = (t: string) => Math.ceil(t.length / 3.6);

/** Instrucciones para que el DM devuelva los cambios en un bloque que la app entiende. */
export function pedidoAlDM(s: Estado): string {
  const rec = deTipo(s, 'recurso').map((r) => `${r.id} (${texto(r.campos.nombre)})`).join(', ');
  const [r1, r2] = [...deTipo(s, 'recurso').filter((r) => r.campos.grupo === 'energía'), ...deTipo(s, 'recurso')].map((r) => r.id);
  const cap = activas(s).find((e) => e.campos.tipo === 'capacidad')?.id ?? 'capacidad.ejemplo';
  return `Al cerrar cada escena, agregá un bloque \`\`\`json con los cambios de mi personaje para que mi app los incorpore. Usá exactamente este formato:

\`\`\`json
{
  "formato": "cronista/cambios",
  "version": 1,
  "titulo": "Nombre de la escena",
  "fuente": "Escena 12",
  "cambios": [
    {"op": "mover", "recurso": "${r1 ?? 'recursos.energia'}", "delta": -120, "ref": "escena12-gasto-1", "motivo": "Por qué se gastó"},
    {"op": "lectura", "recurso": "${r2 ?? 'recursos.energia'}", "valor": 1234.5, "motivo": "Medición al cierre"},
    {"op": "fijar", "id": "${cap}", "campo": "estado", "valor": "reproducible"},
    {"op": "crear", "id": "capacidad.nombre_en_minusculas", "tipo": "capacidad", "nombre": "Nombre", "campos": {"estado": "experimental", "detalle": "Qué hace y qué límites tiene", "coste_inicial_u": null}}
  ]
}
\`\`\`

Reglas:
- "mover" es un gasto o una recuperación. "lectura" es un saldo medido que reemplaza al anterior. No uses las dos para lo mismo.
- Cada "mover" lleva un "ref" único; si repetís el bloque, repetí el mismo "ref".
- Lo que no se sabe va como null, nunca como 0. Los números van con punto decimal y sin separador de miles.
- Incluí solo lo adjudicado. No agregues hipótesis como capacidades.

Recursos disponibles: ${rec}.`;
}

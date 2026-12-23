import { ESQUEMA, type Dato } from './esquema.ts';
import { activas, deTipo, texto, type Estado } from './registro.ts';

/** Técnica inventada, solo para mostrar la forma. */
export const EJEMPLO = {
  formato: 'cronista/cambios', version: 1, titulo: 'Catálogo de técnicas, entrega 1', fuente: 'Documento de ejemplo',
  cambios: [{
    op: 'crear', id: 'capacidad.lanza_de_marea_ii', tipo: 'capacidad', nombre: 'Lanza de Marea II', fuente: 'Documento de ejemplo, sección 4',
    campos: {
      detalle: 'Dos lanzas de agua a presión. Si las dos aciertan, estallan juntas.', limite: 'Sin ensayos por encima de 80 u.', estado: 'adquirida', perspectiva: 'Común', categoria: 'Proyección', version: 'II', version_anterior: 'capacidad.lanza_de_marea_i', relacion_con_anterior: 'reemplaza',
      naturalezas: ['agua'], funciones: ['ofensiva'], etiquetas: ['proyectil'], propiedades: { alcance_m: 36, radio_m: null },
      ejecucion: [
        { id: 'normal', momento: 'acción', ataque: 11, usa: [] },
        { id: 'veloz', momento: 'adicional', nombre: 'Una sola lanza', ataque: 11, componentes: ['primera'], condicion: 'Después de moverte 6 m' },
      ],
      componentes: [
        { id: 'primera', nombre: 'Primera lanza', dados: '4d8', naturaleza: 'frío', impacto: true, estado: 'confirmado' },
        { id: 'segunda', nombre: 'Segunda lanza', dados: '4d8', naturaleza: 'frío', impacto: true, estado: 'confirmado' },
        { id: 'estallido', nombre: 'Estallido', dados: '4d8', naturaleza: 'contundente', requiere: ['primera', 'segunda'], confirmar: '¿Estallaron juntas?', estado: 'confirmado' },
      ],
      limites: { unidad: 'u', minima: 20, base: 30, maxima_validada: 80, maxima_teorica: null },
      costes: [{ id: 'config', concepto: 'configuración', u: 4, descuentos_incluidos: [], estado: 'confirmado' }, { id: 'investigacion', concepto: 'desarrollo', u: 150, estado: 'confirmado' }],
      escalas: [
        { id: 'dados_primera', propiedad: 'componente:primera', modelo: 'lineal', cada: 10, suma: '1d8', estado: 'confirmado' },
        { id: 'alcance', propiedad: 'alcance_m', modelo: 'umbrales', umbrales: { 30: 36, 60: 60 }, estado: 'estimado', nota: 'Falta que el DM lo confirme' },
      ],
      configuraciones: [{ id: 'ensayo_80', nombre: 'Ensayo a 80 u', potencia: 80, coste_u: 80, componentes: { primera: '9d8', segunda: '4d8', estallido: '6d8' }, cd: 17, estado: 'confirmado', fuente: 'Ensayo del día 12' }],
    },
  }, {
    op: 'crear', id: 'capacidad.jardin_de_niebla_i', tipo: 'capacidad', nombre: 'Jardín de Niebla I', campos: {
      detalle: 'Dominio de niebla que oculta a los aliados.', estado: 'adquirida', funciones: ['dominio', 'defensiva'], propiedades: { radio_m: 20 },
      ejecucion: [{ id: 'abrir', momento: 'acción' }], costes: [{ id: 'abrir', concepto: 'activación', u: 60, descuentos_incluidos: null, estado: 'confirmado' }],
      estados: [{ id: 'minimo', nombre: 'Mantenimiento mínimo', coste_u_s: 0.2, estado: 'confirmado' }, { id: 'intensa', nombre: 'Actividad intensa', coste_u_s: null, estado: 'pendiente' }],
      descuentos: [{ id: 'reuso', nombre: 'Reutilizar el diseño', clase: 'reducción de coste', porcentaje: 20, conceptos: ['configuración'], aplica_a: ['agua'], condicion: 'Con el dominio abierto y una expresión ya preparada', orden: 1, estado: 'confirmado' }],
    },
  }],
};
const CLASE: Record<Dato['clase'], string> = { texto: 'texto', numero: 'número', opcion: 'opción', sugerencia: 'texto', lista: 'lista', dados: 'dados', si_no: 'true o false', mapa: 'objeto', formula: 'fórmula', costos: 'lista de {recurso, cantidad}' };

/** Guía completa para quien prepara el catálogo. Con un estado, agrega los ids que ya existen. */
export function guia(s?: Estado): string {
  const o: string[] = [`# Cronista: cómo escribir una técnica (esquema 1)

Este documento es para quien prepara el catálogo. El resultado es un archivo JSON que la app revisa antes de incorporar.

## Reglas

1. Lo que no se sabe va como \`null\`. Nunca 0, nunca un valor "razonable".
2. No deducir reglas de escalamiento a partir de ensayos. Los ensayos van en \`configuraciones\`; \`escalas\` es solo para reglas que el DM dio.
3. El porcentaje de potencia no es un porcentaje de la reserva. Si no está definido sobre qué se mide, \`referencia.unidades\` es \`null\`.
4. Lo que costó investigar una técnica es \`concepto: "desarrollo"\` y no se cobra al usarla. Lo que cuesta encenderla o establecerla es \`"activación"\`.
5. El mantenimiento va en \`estados\`, en unidades por segundo. No va en \`costes\`.
6. Un descuento se escribe en quien lo da. Si no consta que una cifra ya lo traiga, \`descuentos_incluidos\` es \`null\`.
7. Cada parte del daño con su propia tirada, naturaleza o condición es un componente aparte.
8. Una versión nueva es una ficha nueva, con \`version_anterior\`. No se pisa la anterior.
9. Los ids no cambian nunca. Si la ficha ya existe, usar su id: la app propone solo las diferencias.
10. Un campo de lista se reemplaza entero. Para sumar un componente hay que mandar la lista completa.
11. Una ficha sin \`ejecucion\` queda como conocimiento y no aparece en combate. Con \`ejecucion\`, aparece sola.
12. Entregar en tandas de hasta 40 técnicas por archivo, para poder revisarlas.

## Forma del archivo

Cada elemento de \`cambios\` es una operación: \`crear\` para una ficha completa, \`fijar\` para cambiar un solo dato de una que existe: \`{"op": "fijar", "id": "capacidad.x", "campo": "limite", "valor": "…"}\`.

Ejemplo con dos técnicas inventadas:

\`\`\`json
${JSON.stringify(EJEMPLO, null, 2)}
\`\`\`

## Datos generales, dentro de \`campos\`

| Campo | Qué es |
|---|---|
| detalle | Qué hace, en una o dos oraciones |
| limite | Lo que no hace o falta demostrar |
| estado | hipótesis, experimental, reproducible, adquirida, integrada, superada o histórica |
| perspectiva | Quién la ejecuta, si el personaje tiene más de una manifestación. Escribirla siempre igual |
| categoria, subcategoria | Textos libres |
| version, version_anterior, relacion_con_anterior | Número, id de la previa, y reemplaza, complementa o especializa |
| alias | Lista de otros nombres |

Se pueden agregar campos propios: quedan en la ficha aunque el motor no los use.`, '', '## Datos que usa el motor', ''];
  for (const [k, b] of Object.entries(ESQUEMA)) {
    o.push(`### ${k}`, '', `${b.titulo}. ${b.ayuda} Forma: ${{ lista: 'lista de objetos', objeto: 'un objeto', textos: 'lista de textos', mapa: 'objeto de nombre y valor' }[b.forma]}.${b.opciones ? ` Valores habituales: ${b.opciones.join(', ')}.` : ''}`, '');
    if (b.datos) o.push('| Dato | Clase | Qué es |', '|---|---|---|', ...Object.entries(b.datos).map(([n, d]) => `| ${n}${d.requerido ? ' (obligatorio)' : ''} | ${CLASE[d.clase]}${d.nulo ? ' o null' : ''} | ${d.ayuda.replace(/\|/g, '/')}${d.opciones ? ` Valores: ${d.opciones.join(', ')}.` : ''} |`), '');
  }
  o.push(`## Modelos de escalamiento

| Modelo | Datos | Resultado |
|---|---|---|
| lineal | desde, cada, suma, continuo | Suma un paso por cada tanto de inversión |
| umbrales | umbrales | Toma el valor del último umbral alcanzado |
| porcentual | referencia | Referencia × potencia ÷ 100 |
| progresivo | desde, pasos, suma | Cada paso pide una inversión distinta. No sigue más allá de los pasos dados |
| fórmula | expresion, dado, fijo | Calcula la expresión |
| tabla | va en configuraciones | Resultado exacto; no se completa entre filas |
| experimental | no se escribe | Sin regla, la app deja el resultado pendiente de adjudicación |
| compuesto | varias escalas | Una regla por propiedad, cada una con su modelo |

Una regla con \`estado: "confirmado"\` da resultados "calculados". Con cualquier otro estado, la app los muestra como estimados.`);
  if (s) {
    const f = (t: string, l: { id: string; campos: Record<string, unknown> }[]) => { if (l.length) o.push('', `### ${t}`, '', ...l.map((e) => `- \`${e.id}\`: ${String(e.campos.nombre)}${e.campos.perspectiva ? ` (${String(e.campos.perspectiva)})` : ''}`).sort()); };
    o.push('', '## Fichas que ya existen', '', 'Usar estos ids para completarlas.');
    f('Técnicas y capacidades', activas(s).filter((e) => ['capacidad', 'técnica'].includes(texto(e.campos.tipo))));
    f('Equipo que puede dar descuentos', deTipo(s, 'ficha de equipo'));
    f('Recursos, para usa', deTipo(s, 'recurso'));
    f('Efectos, para activa', deTipo(s, 'efecto'));
  }
  return `${o.join('\n')}\n`;
}

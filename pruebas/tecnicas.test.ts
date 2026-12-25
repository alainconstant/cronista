import assert from 'node:assert/strict';
import test from 'node:test';
import { Dec } from '../src/nucleo/decimal.ts';
import { aplican, biblioteca, cambiarEstado, inicial, inversa, resolverCompuesta, resolverTecnica } from '../src/nucleo/ejecucion.ts';
import { ESQUEMA, esquemaJSON, validarTecnica } from '../src/nucleo/esquema.ts';
import { comprobar, evaluar } from '../src/nucleo/formula.ts';
import { avanzar, balances } from '../src/nucleo/tiempo.ts';
import { EJEMPLO, guia } from '../src/nucleo/guia.ts';
import { aplicarPlan, preparar } from '../src/nucleo/paquete.ts';
import { calcular, op, type Estado } from '../src/nucleo/registro.ts';
import { Reloj } from '../src/nucleo/reloj.ts';
import type { Campos, Op, Valor } from '../src/nucleo/tipos.ts';

const reloj = new Reloj('pc');
const con = (s: Estado, ...ops: Op[]) => calcular([...s.eventos, ...ops.map((o) => reloj.evento('c', o, { lote: 'x' }))]);
const base = (() => {
  let s = con(calcular([]), op.crear('pj', 'personaje', 'Prueba', { nivel: 11, competencia: 4 }), op.crear('at.car', 'atributo', 'CAR', { valor: 22 }), op.crear('r', 'recurso', 'Reserva', { grupo: 'energía', generacion_u_min: 20 }));
  s = con(s, op.lectura(s, 'r', Dec.de(1000)));
  return s;
})();
const tec = (campos: Campos, s = base, id = 't') => { const n = con(s, op.crear(id, 'capacidad', id, { ejecucion: [{ id: 'u', momento: 'acción' }], ...campos })); assert.deepEqual(validarTecnica(n.entidades.get(id)!.campos), []); return n; };
const r = (s: Estado, o = {}, id = 't') => { const e = s.entidades.get(id)!; return resolverTecnica(s, e, { ...inicial(e), ...o }); };
const comp = (extra = {}) => [{ id: 'a', nombre: 'Golpe', dados: '10d8', naturaleza: 'fuego', estado: 'confirmado', ...extra }];
const lim = { unidad: 'u', minima: 10, base: 30, maxima_validada: 80, maxima_teorica: 200 };

test('fórmulas: solo números, funciones y variables autorizadas', () => {
  assert.equal(evaluar('10 + piso(extra / 10) * 2', { extra: 35 }), 16);
  assert.equal(evaluar('si(potencia >= 50, max(1, 4), -2)', { potencia: 50 }), 4);
  assert.equal(evaluar('-2 * (3 - 5) / 4', {}), 1);
  for (const m of ['constructor', 'globalThis.x', 'alert(1)', '1;2', '2 +', '1/0', 'energia[0]', '__proto__', 'raiz(-1)', '`x`', 'toString()']) assert.ok(comprobar(m), m);
  assert.throws(() => evaluar('energia * 2', { energia: null }), /falta conocer energia/);
});
test('sin regla, una potencia distinta queda pendiente y no se inventa nada', () => {
  const s = tec({ componentes: comp(), limites: lim });
  assert.equal(r(s).componentes[0]!.dados, '10d8');
  const x = r(s, { potencia: 60 });
  assert.equal(x.componentes[0]!.dados, null);
  assert.equal(x.certeza, 'pendiente');
  const y = r(s, { potencia: 60, supuestos: { a: '16d8' } });
  assert.deepEqual([y.componentes[0]!.dados, y.certeza], ['16d8', 'estimado']);
});
test('modelo lineal: pasos completos, y certeza según quién dio la regla', () => {
  const regla = (estado: string) => tec({ componentes: comp(), limites: lim, escalas: [{ id: 'e', propiedad: 'componente:a', modelo: 'lineal', cada: 10, suma: '2d8', estado }] });
  const x = r(regla('confirmado'), { potencia: 59 }).componentes[0]!;
  assert.deepEqual([x.dados, x.certeza, x.minimo, x.medio, x.maximo], ['14d8', 'calculado', 14, 63, 112]);
  assert.equal(r(regla('estimado'), { potencia: 59 }).componentes[0]!.certeza, 'estimado');
  assert.equal(r(regla('confirmado'), { potencia: 15 }).componentes[0]!.dados, null);
});
test('umbrales, porcentual, progresivo y fórmula, combinados en una técnica', () => {
  const s = tec({ componentes: comp(), limites: lim, propiedades: { alcance_m: 9, radio_m: 3, velocidad_m: 10 }, escalas: [
    { id: '1', propiedad: 'componente:a', modelo: 'umbrales', umbrales: { 50: '12d8', 100: '15d8+5' }, estado: 'confirmado' },
    { id: '2', propiedad: 'alcance_m', modelo: 'progresivo', pasos: [10, 20, 40], suma: '9', estado: 'confirmado' },
    { id: '3', propiedad: 'radio_m', modelo: 'porcentual', referencia: 30, estado: 'confirmado' },
    { id: '4', propiedad: 'velocidad_m', modelo: 'fórmula', expresion: 'nivel + CAR + extra', estado: 'estimado' }] });
  const v = (p: number) => { const x = r(s, { potencia: p }); return [x.componentes[0]!.dados, ...x.propiedades.map((q) => q.valor)]; };
  assert.deepEqual(v(30), ['10d8', 9, 9, 17]);
  assert.deepEqual(v(60), ['12d8', 27, 18, 47]);
  assert.deepEqual(v(100), ['15d8+5', 36, 30, 87]);
  assert.equal(v(150)[1], null, 'más allá de los pasos conocidos no sigue solo');
});
test('un porcentaje no se convierte en unidades si no hay referencia', () => {
  const c = { componentes: comp({ dados: null }), limites: { unidad: '%', maxima_validada: 25 }, configuraciones: [{ id: 'c18', nombre: '18 %', potencia: 18, componentes: { a: '3d10' }, estado: 'confirmado' }, { id: 'c25', nombre: '25 %', potencia: 25, componentes: { a: '4d10' }, estado: 'confirmado' }] };
  const s = tec(c);
  assert.deepEqual([r(s).componentes[0]!.dados, r(s).total], ['3d10', null]);
  assert.equal(r(s, { potencia: 25, configuracion: null }).componentes[0]!.dados, '4d10');
  assert.equal(r(s, { potencia: 20, configuracion: null }).componentes[0]!.dados, null);
  assert.equal(r(s, { potencia: 100, configuracion: null }).experimental.length, 1);
  assert.equal(r(tec({ ...c, referencia: { unidades: 400 } }), { potencia: 25, configuracion: null }).total!.toString(), '100');
});
test('descuentos: por componente, en orden, sin acumular excluyentes ni contar dos veces', () => {
  const da = (id: string, o: Campos) => op.crear(id, 'arquitectura', id, { descuentos: [{ id: 'd', nombre: id, clase: 'reducción de coste', aplica_a: ['*'], estado: 'confirmado', ...o }] });
  const costes = (inc: string[] | null): Valor[] => [{ id: 'c', concepto: 'configuración', u: 40, descuentos_incluidos: inc, estado: 'confirmado' }, { id: 'e', concepto: 'ejecución', u: 60, descuentos_incluidos: inc, estado: 'confirmado' }, { id: 'i', concepto: 'desarrollo', u: 500, estado: 'confirmado' }];
  const s0 = con(base, da('dominio', { porcentaje: 25, conceptos: ['configuración'], orden: 1 }), da('x15', { porcentaje: 15, orden: 2, excluyente: 'g' }), da('x10', { porcentaje: 10, orden: 2, excluyente: 'g' }), da('vuelta', { clase: 'recuperación posterior', porcentaje: 95 }));
  const s = tec({ costes: costes([]) }, s0);
  const t = (...d: string[]) => r(s, { descuentos: d.map((x) => `${x}#d`) });
  assert.equal(t().total!.toString(), '100', 'el desarrollo no se cobra');
  assert.equal(t('dominio').total!.toString(), '90');
  assert.equal(t('dominio', 'x15').total!.toString(), '76.5');
  assert.equal(t('x15', 'x10').total!.toString(), '85');
  assert.equal(t('vuelta').total!.toString(), '100');
  assert.equal(t('dominio').certeza, 'calculado');
  const ya = tec({ costes: costes(['x15']) }, s0);
  assert.equal(r(ya, { descuentos: ['x15#d'] }).total!.toString(), '100');
  assert.equal(r(tec({ costes: costes(null) }, s0), { descuentos: ['x15#d'] }).certeza, 'estimado');
  const sin = tec({ costes: [costes([])[1]!] }, s0);
  assert.equal(r(sin).descuentos.find((d) => d.clave === 'dominio#d')!.situacion, 'no corresponde');
});
test('coste desconocido, coste cero y energía aportada son cosas distintas', () => {
  assert.equal(r(tec({})).total, null);
  assert.equal(r(tec({ costes: [] })).total!.toString(), '0');
  const d = r(tec({}), { aporte: 45 });
  assert.deepEqual([d.total!.toString(), d.certeza], ['45', 'estimado']);
});
test('proyecciones independientes y convergencia', () => {
  const s = tec({ componentes: [{ id: 'p1', nombre: '1', dados: '10d8', impacto: true }, { id: 'p2', nombre: '2', dados: '10d8', impacto: true }, { id: 'v', nombre: 'v', dados: '10d8', requiere: ['p1', 'p2'], confirmar: '¿Convergen?' }] });
  const a = (i: Record<string, boolean>, c: Record<string, boolean>) => aplican(r(s), i, c).map((x) => x.id).join();
  assert.equal(a({}, { v: true }), '');
  assert.equal(a({ p1: true }, { v: true }), 'p1');
  assert.equal(a({ p1: true, p2: true }, {}), 'p1,p2');
  assert.equal(a({ p1: true, p2: true }, { v: true }), 'p1,p2,v');
});
test('cálculo inverso: usa reglas y tablas, y si no alcanzan lo dice', () => {
  const s = tec({ componentes: comp(), limites: lim, escalas: [{ id: 'e', propiedad: 'componente:a', modelo: 'lineal', cada: 10, suma: '2d8', estado: 'confirmado' }] });
  const i = (x: Estado, m: number) => inversa(x, x.entidades.get('t')!, inicial(x.entidades.get('t')!), 'dados', m);
  assert.deepEqual([i(s, 15).opciones[0]!.potencia, i(s, 15).opciones[0]!.certeza], [60, 'calculado']);
  assert.equal(i(s, 500).opciones.length, 0);
  assert.match(i(tec({ componentes: comp(), limites: lim }), 15).motivo!, /investigación o adjudicación/);
});
test('combinar no mezcla naturalezas y marca lo que falta adjudicar', () => {
  const s1 = tec({ componentes: comp(), costes: [{ id: 'c', concepto: 'base', u: 10 }], compatible_con: ['b'] });
  const s2 = tec({ componentes: comp({ naturaleza: 'frío' }), costes: [{ id: 'c', concepto: 'base', u: 5 }] }, s1, 'b');
  const s = tec({ componentes: comp(), incompatible_con: ['t'], costes: [] }, s2, 'z');
  const c = (...ids: string[]) => resolverCompuesta(s, ids.map((id) => ({ id, seleccion: inicial(s.entidades.get(id)!) })));
  assert.deepEqual([c('t', 'b').total!.toString(), c('t', 'b').experimental.length, c('t', 'b').partes.flatMap((x) => x.componentes.map((y) => y.naturaleza))], ['15', 0, ['fuego', 'frío']]);
  assert.equal(c('b', 'z').experimental.length, 1);
  assert.equal(c('t', 'z').impide.length, 1);
});
test('sostenidas: balance, autonomía y tiempo; lo desconocido se muestra y no se cobra', () => {
  let s = con(base, op.crear('ef', 'efecto', 'Efecto', { activo: false }));
  s = tec({ ejecucion: [{ id: 'u', momento: 'sostenida', activa: 'ef' }], estados: [{ id: 'm', nombre: 'Mínimo', coste_u_s: 0.8 }, { id: 'n', nombre: 'Intensa', coste_u_s: null }], paga: 'r' }, s);
  assert.equal(balances(s)[0]!.neto!.toString(), '20');
  s = con(s, ...cambiarEstado(s, s.entidades.get('t')!, 'm'));
  assert.equal(s.entidades.get('ef')!.campos.activo, true);
  const b = balances(s)[0]!;
  assert.deepEqual([b.consume.toString(), b.neto!.toString(), Math.round(b.autonomia!.num())], ['48', '-28', 36]);
  assert.deepEqual(avanzar(s, Dec.de(60)).lineas.map((l) => l.delta!.toString()), ['20', '-48']);
  s = con(s, ...cambiarEstado(s, s.entidades.get('t')!, 'n'));
  assert.equal(avanzar(s, Dec.de(60)).lineas[1]!.delta, null);
  s = con(s, ...cambiarEstado(s, s.entidades.get('t')!, 'inactiva'));
  assert.equal(s.entidades.get('ef')!.campos.activo, false);
});
test('el catálogo alimenta la biblioteca y rechaza lo mal escrito con el motivo', () => {
  const imp = (o: unknown, s = base) => preparar(s, [{ nombre: 'c.json', tipo: 'application/json', texto: JSON.stringify(o) }]);
  const plan = imp(EJEMPLO);
  assert.deepEqual(plan.pasos[0]!.renglones.map((x) => x.situacion), ['nuevo', 'nuevo']);
  const s = calcular([...base.eventos, ...aplicarPlan(base, plan, reloj, 'c')]);
  assert.deepEqual(biblioteca(s).map((b) => b.modalidad.momento).sort(), ['acción', 'acción', 'adicional']);
  assert.equal(r(s, { potencia: 50 }, 'capacidad.lanza_de_marea_ii').componentes[0]!.dados, '6d8');
  assert.ok(imp(EJEMPLO, s).pasos.flatMap((p) => p.renglones).every((x) => x.situacion !== 'nuevo'));
  const mal = structuredClone(EJEMPLO) as { cambios: { campos: Record<string, unknown> }[] };
  mal.cambios[0]!.campos.componentes = [{ id: 'a', nombre: 'x', dados: 'muchos' }];
  mal.cambios[1]!.campos.costes = [{ id: 'a', concepto: 'base' }];
  const rs = imp(mal).pasos[0]!.renglones;
  assert.deepEqual(rs.map((x) => x.situacion), ['no se puede', 'no se puede']);
  assert.match(rs[0]!.motivo!, /componentes\[0\]\.dados/);
  assert.match(rs[1]!.motivo!, /costes\[0\]\.u: falta/);
});
test('una ficha común puede tener "componentes" como lista de textos', () => {
  const x = { formato: 'cronista/cambios', version: 1, titulo: 'x', cambios: [{ op: 'crear', id: 'n.hielo', tipo: 'núcleo', nombre: 'Hielo', campos: { componentes: ['Agua', 'Aire'] } }, { op: 'crear', id: 'c.mal', tipo: 'capacidad', nombre: 'Mal', campos: { ejecucion: [{ id: 'a', momento: 'acción' }], componentes: ['10d8'] } }] };
  assert.deepEqual(preparar(base, [{ nombre: 'c.json', tipo: 'application/json', texto: JSON.stringify(x) }]).pasos[0]!.renglones.map((y) => y.situacion), ['nuevo', 'no se puede']);
});
test('la guía y el esquema cubren todos los datos', () => {
  const g = guia(base), j = JSON.stringify(esquemaJSON());
  for (const [k, b] of Object.entries(ESQUEMA)) { assert.ok(g.includes(`### ${k}\n`), k); assert.ok(j.includes(`"${k}"`), k); for (const d of Object.keys(b.datos ?? {})) assert.ok(g.includes(`| ${d}`), d); }
  assert.ok(g.includes('`r`: Reserva'));
});

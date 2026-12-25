import assert from 'node:assert/strict';
import test from 'node:test';
import { Dec } from '../src/nucleo/decimal.ts';
import { aplicarPlan, preparar } from '../src/nucleo/paquete.ts';
import { cambiarProyecto, cargaProyectos, nuevoProyecto } from '../src/nucleo/proyectos.ts';
import { anunciar, resolverPrueba } from '../src/nucleo/pruebas.ts';
import { calcular, op, type Estado } from '../src/nucleo/registro.ts';
import { Reloj } from '../src/nucleo/reloj.ts';
import { aplicarAvance, avanzar, balances, disponible, iniciarRecarga, reservaDe } from '../src/nucleo/tiempo.ts';
import type { Op } from '../src/nucleo/tipos.ts';

const reloj = new Reloj('pc');
const con = (s: Estado, ...ops: Op[]) => calcular([...s.eventos, ...ops.map((o) => reloj.evento('c', o, { lote: 'x' }))]);
const saldo = (s: Estado, r: string) => s.saldos.get(r)?.valor?.toString();
const base = (() => {
  let s = con(calcular([]), op.crear('r', 'recurso', 'Reserva', { grupo: 'energía', maximo: 1000, protegida_u: 100, generacion_u_min: 60 }), op.crear('viejo', 'recurso', 'Vieja', { grupo: 'energía', archivado: true, sustituida_por: 'r' }),
    op.crear('carga', 'recurso', 'Carga', { maximo: 1, recarga: { coste_u: 50, segundos: 18 }, paga: 'viejo' }), op.crear('imp', 'recurso', 'Impulsos', { maximo: 3 }), op.crear('fac', 'capacidad', 'Facultad', { uso_en_pruebas: { recurso: 'imp', dado_caras: 8, antecedente: 4, ordinario: 2 } }),
    op.crear('g', 'capacidad', 'Gestor', { paga: 'r', proyectos: { plazas: 2, coste_total_u_min: [0, 0.5, 1.1], suspendido_u_min: null } }));
  s = con(s, op.lectura(s, 'r', Dec.de(500)), op.lectura(s, 'carga', Dec.de(0)), op.lectura(s, 'imp', Dec.de(3)));
  s = con(s, ...nuevoProyecto(s, 'g', 'p1', 'Uno'));
  return con(s, ...nuevoProyecto(s, 'g', 'p2', 'Dos'));
})();
test('reserva: parte protegida, tope y reemplazo de una reserva vieja', () => {
  assert.equal(disponible(base, 'r')!.toString(), '400');
  assert.equal(reservaDe(base, 'viejo'), 'r');
  assert.equal(balances(base)[0]!.neto!.toString(), '58.9');
  const s = con(base, ...aplicarAvance(base, avanzar(base, Dec.de(3600))));
  assert.equal(saldo(s, 'r'), '1000', 'no se acumula por encima del máximo');
  const seca = con(base, op.fijar(base, 'r', 'generacion_u_min', 0), op.lectura(base, 'r', Dec.de(101)));
  assert.throws(() => aplicarAvance(seca, avanzar(seca, Dec.de(3600))), /protegida/);
});
test('proyectos: gasto conjunto, plazas y pausa sin tarifa', () => {
  assert.throws(() => nuevoProyecto(base, 'g', 'p3', 'Tres'), /plazas/);
  const s = con(base, ...cambiarProyecto(base, 'p1', 'suspendido'));
  const c = cargaProyectos(s, s.entidades.get('g')!);
  assert.deepEqual([c.porMinuto!.toString(), c.suspendidoPorMinuto], ['0.5', null]);
});
test('recarga: se paga una vez y vuelve justo al cumplirse el tiempo', () => {
  let s = con(base, ...iniciarRecarga(base, 'carga'));
  assert.equal(saldo(s, 'r'), '450');
  assert.throws(() => iniciarRecarga(s, 'carga'), /en curso/);
  s = con(s, ...aplicarAvance(s, avanzar(s, Dec.de(17))));
  assert.equal(saldo(s, 'carga'), '0');
  s = con(s, ...aplicarAvance(s, avanzar(s, Dec.de(1))));
  assert.equal(saldo(s, 'carga'), '1');
});
test('pruebas: lo anunciado queda fijo y hay un impulso por descubrimiento', () => {
  const a = { nombre: '', descubrimiento: 'Marea', perspectiva: '', cd: 30, modificador: 10, modo: 'ventaja' as const, antecedente: 'ninguno' as const };
  let s = con(base, ...anunciar(base, 'a', a)); s = con(s, ...anunciar(s, 'b', a));
  const t = { d20: [4, 15] as [number, number], guia: null, fortuna: null, impulso: 5 };
  s = con(s, ...resolverPrueba(s, 'a', t));
  assert.deepEqual([s.entidades.get('a')!.campos.total, s.entidades.get('a')!.campos.exito, saldo(s, 'imp')], [30, true, '2']);
  assert.throws(() => resolverPrueba(s, 'b', t), /ya se usó un impulso/);
});
test('una actualización con clave se aplica una vez, se deshace entera y respeta lo local', () => {
  const p = { formato: 'cronista/cambios', version: 1, titulo: 'x', clave: 'k1', si_difiere: 'conservar', cambios: [{ op: 'fijar', id: 'r', campo: 'maximo', valor: 2000, antes: 1000 }, { op: 'fijar', id: 'r', campo: 'generacion_u_min', valor: 70, antes: 55 }, { op: 'crear', id: 'n', tipo: 'capacidad', nombre: 'N' }] };
  const prep = (s: Estado) => preparar(s, [{ nombre: 'a', tipo: '', texto: JSON.stringify(p) }]);
  const uno = prep(base);
  assert.deepEqual(uno.pasos[0]!.renglones.map((r) => r.situacion), ['cambia', 'difiere', 'nuevo', 'nuevo']);
  const ev = aplicarPlan(base, uno, reloj, 'c'), s = calcular([...base.eventos, ...ev]);
  assert.deepEqual([s.entidades.get('r')!.campos.maximo, s.entidades.get('r')!.campos.generacion_u_min], [2000, 60]);
  assert.equal(aplicarPlan(s, prep(s), reloj, 'c').length, 0);
  const atras = con(s, { t: 'anular', eventos: ev.map((e) => e.id) });
  assert.equal(atras.entidades.get('r')!.campos.maximo, 1000);
  assert.equal(aplicarPlan(atras, prep(atras), reloj, 'c').length, 3);
});

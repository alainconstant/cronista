import assert from 'node:assert/strict';
import test from 'node:test';
import { elegirD20, leerFormula, leerUmbrales, rango, tirar, umbrales } from '../src/nucleo/dados.ts';
import { Dec, porTiempo } from '../src/nucleo/decimal.ts';
import { sha256 } from '../src/nucleo/huella.ts';
import { aplicarPlan, leerTexto, preparar } from '../src/nucleo/paquete.ts';
import { calcular, campo, op, orden, paraDeshacer, paraRehacer, posterioresA, unir, type Estado } from '../src/nucleo/registro.ts';
import { Reloj } from '../src/nucleo/reloj.ts';
import { combinar, sincronizar, type Local, type Remoto } from '../src/nucleo/sincronizar.ts';
import type { Evento, Op } from '../src/nucleo/tipos.ts';

class Equipo {
  eventos: Evento[] = []; subidos = new Set<string>(); cur: string | null = null; reloj: Reloj;
  constructor(id: string, desfase = 0) { let t = 1.8e12; this.reloj = new Reloj(id, 0, () => (t += 1000) + desfase); }
  get s(): Estado { return calcular(this.eventos); }
  hacer(lote: string, ...f: ((s: Estado) => Op)[]) { for (const g of f) this.eventos.push(this.reloj.evento('c', g(this.s), { lote })); }
  saldo(r: string) { return this.s.saldos.get(r)?.valor?.toString() ?? null; }
  local(): Local {
    return {
      pendientes: async () => ({ eventos: this.eventos.filter((e) => !this.subidos.has(e.id)), documentos: [] }),
      marcarSubidos: async (ev) => ev.forEach((e) => this.subidos.add(e.id)),
      recibir: async (ev) => { ev.forEach((e) => { this.subidos.add(e.id); this.reloj.ver(e.hlc); }); this.eventos = combinar(this.eventos, ev, () => true); },
      cursor: async () => this.cur, guardarCursor: async (c) => { this.cur = c; },
    };
  }
}
class Nube implements Remoto {
  filas: Evento[] = []; cortarDespues = false; caida = false;
  async subir(_: string, ev: Evento[]) {
    if (this.caida) throw new Error('sin conexión');
    for (const e of ev) if (!this.filas.some((f) => f.id === e.id)) this.filas.push(e);
    if (this.cortarDespues) { this.cortarDespues = false; throw new Error('se cortó antes de la confirmación'); }
  }
  async bajar(_: string, c: string | null) {
    if (this.caida) throw new Error('sin conexión');
    const d = Number(c ?? 0), eventos = this.filas.slice(d, d + 2);
    return { eventos, documentos: [], cursor: String(d + eventos.length) };
  }
}
const par = async () => {
  const pc = new Equipo('pc'), cel = new Equipo('cel', 5000), nube = new Nube();
  pc.hacer('inicio', () => op.crear('pj', 'personaje', 'Prueba', { lugar: 'casa' }), () => op.crear('e', 'recurso', 'Energía'), (s) => op.lectura(s, 'e', Dec.de(1000)));
  const sync = async () => { for (const x of [pc, cel, pc, cel]) await sincronizar('c', x.local(), nube); };
  await sync();
  return { pc, cel, nube, sync };
};
const iguales = (a: Equipo, b: Equipo) => assert.deepEqual(JSON.parse(JSON.stringify([...a.s.entidades])), JSON.parse(JSON.stringify([...b.s.entidades])));

test('sha256 coincide con el valor de referencia', () => {
  assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256('ñ'.repeat(100)).length, 64);
});
test('decimales: exactos, y leídos como se escriben en español', () => {
  let x = Dec.cero; for (let i = 0; i < 1000; i++) x = x.mas(Dec.de('0.1'));
  assert.equal(x.toString(), '100');
  assert.equal(Dec.leer('3.774,11')!.toString(), '3774.11');
  assert.equal(Dec.leer('3774.11')!.toString(), '3774.11');
  assert.equal(Dec.leer('2.500')!.toString(), '2500');
  assert.equal(Dec.leer('hola'), null);
  assert.equal(Dec.de('-3774.11').ver(), '−3.774,11');
  assert.equal(porTiempo(Dec.de('14.47'), 'min', Dec.de(660)).toString(), '159.17');
});
test('dados', () => {
  assert.deepEqual(rango(leerFormula('2d8+1d6-2')!), [1, 20]);
  assert.equal(leerFormula('alert(1)'), null);
  for (let i = 0; i < 300; i++) { const t = tirar(leerFormula('3d10+8')!).total; assert.ok(t >= 11 && t <= 38); }
  assert.equal(elegirD20(1, 20, 'ventaja'), 20); assert.equal(elegirD20(1, 20, 'desventaja'), 1);
  const u = umbrales(238, leerUmbrales('234 firma; 238 identidad\nCD 242: desplazamiento'));
  assert.equal(u.alcanzados.length, 2); assert.equal(u.pendientes[0]!.cd, 242);
});
test('desconocido no es cero', () => {
  const p = new Equipo('pc');
  p.hacer('a', () => op.crear('r', 'recurso', 'R'), (s) => op.lectura(s, 'r', null), (s) => op.mover(s, 'r', Dec.de(-5)));
  assert.equal(p.s.saldos.get('r')!.valor, null);
  assert.equal(p.s.saldos.get('r')!.movido.toString(), '-5');
});
test('una lectura reemplaza el saldo y no vuelve a sumar lo anterior', () => {
  const p = new Equipo('pc');
  p.hacer('a', (s) => op.lectura(s, 'r', Dec.de(100)), (s) => op.mover(s, 'r', Dec.de(-30)), (s) => op.lectura(s, 'r', Dec.de(75)), (s) => op.mover(s, 'r', Dec.de(-5)));
  assert.equal(p.saldo('r'), '70'); assert.equal(p.s.conflictos.length, 0);
});
test('deshacer y rehacer, varias veces', () => {
  const p = new Equipo('pc');
  p.hacer('0', () => op.crear('x', 'nota', 'X', { v: 0 }));
  for (const n of [1, 2, 3]) p.hacer(String(n), (s) => op.fijar(s, 'x', 'v', n));
  const anular = (l: { eventos: Evento[] } | null, motivo: string) => { assert.ok(l); p.eventos.push(p.reloj.evento('c', { t: 'anular', eventos: l.eventos.map((e) => e.id) }, { lote: `${motivo}${p.eventos.length}`, motivo })); };
  const v = () => campo(p.s, 'x', 'v');
  anular(paraDeshacer(p.s, 'pc'), 'Deshacer'); assert.equal(v(), 2);
  anular(paraDeshacer(p.s, 'pc'), 'Deshacer'); assert.equal(v(), 1);
  anular(paraRehacer(p.s, 'pc'), 'Rehacer'); assert.equal(v(), 2);
  anular(paraRehacer(p.s, 'pc'), 'Rehacer'); assert.equal(v(), 3);
  assert.equal(paraRehacer(p.s, 'pc'), null);
  anular(paraDeshacer(p.s, 'pc'), 'Deshacer'); assert.equal(v(), 2);
  p.hacer('4', (s) => op.fijar(s, 'x', 'v', 9)); assert.equal(v(), 9);
  assert.equal(paraRehacer(p.s, 'pc'), null); assert.equal(p.s.conflictos.length, 0);
});
test('volver a un momento anterior conserva lo posterior en el historial', () => {
  const p = new Equipo('pc');
  p.hacer('0', () => op.crear('x', 'nota', 'X', { v: 0 })); const m = p.eventos.at(-1)!.hlc;
  p.hacer('1', (s) => op.fijar(s, 'x', 'v', 1), (s) => op.fijar(s, 'x', 'v', 2));
  assert.equal(campo(calcular(p.eventos, m), 'x', 'v'), 0);
  p.hacer('v', (s) => ({ t: 'anular', eventos: posterioresA(s, m) }));
  assert.equal(campo(p.s, 'x', 'v'), 0); assert.equal(p.eventos.length, 4);
});
test('sincronizar: gastos hechos sin conexión en los dos equipos se suman una vez', async () => {
  const { pc, cel, nube, sync } = await par();
  nube.caida = true;
  pc.hacer('a', (s) => op.mover(s, 'e', Dec.de(-350))); cel.hacer('b', (s) => op.mover(s, 'e', Dec.de(-20)));
  await assert.rejects(sync()); assert.equal(pc.saldo('e'), '650');
  nube.caida = false; await sync(); await sync();
  assert.equal(pc.saldo('e'), '630'); assert.equal(cel.saldo('e'), '630'); assert.equal(pc.s.conflictos.length, 0); iguales(pc, cel);
});
test('sincronizar: si se corta después de subir, reintentar no duplica', async () => {
  const { pc, cel, nube, sync } = await par();
  pc.hacer('a', (s) => op.mover(s, 'e', Dec.de(-100))); nube.cortarDespues = true;
  await assert.rejects(sincronizar('c', pc.local(), nube)); await sync();
  assert.equal(cel.saldo('e'), '900'); assert.equal(new Set(nube.filas.map((f) => f.id)).size, nube.filas.length);
});
test('sincronizar: campos distintos se combinan; el mismo campo avisa y conserva ambos valores', async () => {
  const { pc, cel, sync } = await par();
  pc.hacer('a', (s) => op.fijar(s, 'pj', 'lugar', 'bosque'), (s) => op.fijar(s, 'pj', 'nota', 'pc'));
  cel.hacer('b', (s) => op.fijar(s, 'pj', 'lugar', 'mar'), (s) => op.fijar(s, 'pj', 'otra', 'cel'));
  await sync();
  assert.equal(campo(pc.s, 'pj', 'nota'), 'pc'); assert.equal(campo(pc.s, 'pj', 'otra'), 'cel');
  assert.equal(pc.s.conflictos.length, 1); iguales(pc, cel);
  const c = pc.s.conflictos[0]!; assert.equal(c.clase, 'campo');
  if (c.clase === 'campo') assert.deepEqual(c.versiones.map((v) => v.valor).sort(), ['bosque', 'mar']);
  pc.hacer('r', (s) => op.fijar(s, 'pj', 'lugar', 'bosque')); await sync();
  assert.equal(cel.s.conflictos.length, 0); assert.equal(campo(cel.s, 'pj', 'lugar'), 'bosque');
});
test('sincronizar: el mismo cambio en los dos lados no es conflicto', async () => {
  const { pc, cel, sync } = await par();
  pc.hacer('a', (s) => op.fijar(s, 'pj', 'lugar', 'mar')); cel.hacer('b', (s) => op.fijar(s, 'pj', 'lugar', 'mar')); await sync();
  assert.equal(pc.s.conflictos.length, 0);
});
test('sincronizar: una lectura en un equipo y un gasto en el otro pide decidir', async () => {
  const { pc, cel, sync } = await par();
  cel.hacer('b', (s) => op.mover(s, 'e', Dec.de(-50))); pc.hacer('a', (s) => op.lectura(s, 'e', Dec.de(800))); await sync();
  const c = pc.s.conflictos[0]!; assert.equal(c.clase, 'movimiento'); assert.equal(pc.saldo('e'), '750');
  if (c.clase === 'movimiento') pc.hacer('d', () => ({ t: 'decidir', mover: c.mover, contar: false }));
  await sync(); assert.equal(cel.saldo('e'), '800'); assert.equal(cel.s.conflictos.length, 0);
});
test('sincronizar: importar el mismo archivo en los dos equipos no duplica', async () => {
  const { pc, cel, sync } = await par();
  const bloque = 'El DM dice:\n```json\n{"formato":"cronista/cambios","version":1,"titulo":"S","cambios":[{"op":"mover","recurso":"Energia","delta":-120},{"op":"mover","recurso":"e","delta":-120},{"op":"crear","id":"t","tipo":"capacidad","nombre":"T","campos":{"coste":null}}]}\n```\nfin';
  for (const x of [pc, cel]) x.eventos.push(...aplicarPlan(x.s, preparar(x.s, [{ nombre: 'dm', tipo: 'text/plain', texto: bloque }]), x.reloj, 'c'));
  assert.equal(pc.saldo('e'), '760'); await sync();
  assert.equal(pc.saldo('e'), '760'); assert.equal(cel.saldo('e'), '760'); assert.equal(pc.s.conflictos.length, 0);
  assert.equal(campo(pc.s, 't', 'coste'), null); iguales(pc, cel);
  assert.ok(preparar(pc.s, [{ nombre: 'dm', tipo: 'text/plain', texto: bloque }]).pasos[0]!.renglones.every((r) => !r.elegido));
});
test('un gasto ya anotado a mano se marca como posible duplicado', async () => {
  const { pc } = await par(); pc.hacer('m', (s) => op.mover(s, 'e', Dec.de(-120)));
  const r = preparar(pc.s, [{ nombre: 'dm', tipo: 'text/plain', texto: '{"formato":"cronista/cambios","version":1,"titulo":"S","cambios":[{"op":"mover","recurso":"e","delta":-120,"ref":"z"}]}' }]).pasos[0]!.renglones[0]!;
  assert.equal(r.situacion, 'posible duplicado'); assert.equal(r.elegido, false);
});
test('bloques mal escritos se rechazan con un motivo claro', () => {
  assert.equal(leerTexto('Narración sin datos').clase, 'texto');
  assert.equal(leerTexto('{"formato":"cronista/cambios","cambios":[{"op":"borrar"}]}').clase, 'error');
  assert.equal(leerTexto('{"formato":"cronista/cambios","cambios":[{"op":"mover","recurso":"e","delta":"1.200,5"}]}').clase, 'error');
});
test('el orden es el mismo aunque los eventos lleguen mezclados', async () => {
  const { pc, cel } = await par();
  const t = [...pc.eventos, ...cel.eventos]; assert.deepEqual(unir(t).map((e) => e.id), unir([...t].reverse()).map((e) => e.id));
  assert.ok(unir(t).every((e, i, a) => !i || orden(a[i - 1]!, e) < 0));
});
test('sincronizar: importar el archivo por separado y editar antes de la primera conexión', async () => {
  // el celular importa y edita a las 10; la compu importa a las 11 y sube primero
  const cel = new Equipo('cel'), pc = new Equipo('pc', 3_600_000), nube = new Nube();
  const texto = '{"formato":"cronista/cambios","version":1,"titulo":"S","cambios":[{"op":"crear","id":"pj","tipo":"personaje","nombre":"P","campos":{"lugar":"casa"}},{"op":"lectura","recurso":"pj","valor":100}]}';
  for (const x of [cel, pc]) x.eventos.push(...aplicarPlan(x.s, preparar(x.s, [{ nombre: 'a', tipo: '', texto }]), x.reloj, 'c'));
  cel.hacer('e', (s) => op.fijar(s, 'pj', 'lugar', 'mar'), (s) => op.mover(s, 'pj', Dec.de(-10)));
  for (const x of [pc, cel, pc]) await sincronizar('c', x.local(), nube);
  for (const x of [pc, cel]) { assert.equal(campo(x.s, 'pj', 'lugar'), 'mar'); assert.equal(x.saldo('pj'), '90'); assert.equal(x.s.conflictos.length, 0); }
  iguales(pc, cel);
  assert.deepEqual(pc.eventos.map((e) => [e.id, e.hlc]), cel.eventos.map((e) => [e.id, e.hlc]));
});
test('el servicio nunca acepta la clave secreta', async () => {
  const { leerProyecto, enlaceDe, leerEnlace } = await import('../src/datos/supabase.ts');
  const u = 'https://abcdefghijklmnopqrst.supabase.co/rest/v1/';
  assert.ok('error' in leerProyecto(u, 'sb_secret_abcdefghijklmnop'));
  assert.ok('error' in leerProyecto(u, `eyJhbGciOiJIUzI1NiJ9.${btoa('{"role":"service_role"}')}.x`));
  assert.ok('error' in leerProyecto('https://abcdefghijklmnopqrst.supabase.co.malo.com'.replace('.co.', '.com.'), 'sb_publishable_abcdefghijkl'));
  const r = leerProyecto(u, ' sb_publishable_abcdefghijkl '); assert.ok('ok' in r);
  assert.equal(r.ok.url, 'https://abcdefghijklmnopqrst.supabase.co'); assert.deepEqual(leerEnlace(enlaceDe(r.ok)), r.ok);
});

import { useSyncExternalStore } from 'react';
import { almacen, type Cronica } from '../datos/almacen.ts';
import { hacerCopia, type Copia } from '../nucleo/copia.ts';
import { aplicarPlan, type Plan } from '../nucleo/paquete.ts';
import { calcular, diferenciaCon, paraDeshacer, paraRehacer, posterioresA, unir, type Estado } from '../nucleo/registro.ts';
import { nuevoId, Reloj } from '../nucleo/reloj.ts';
import { enlaceDe, NubeSupabase, SinConexion, SinSesion, type GuardaSesion, type Proyecto, type Sesion } from '../datos/supabase.ts';
import { combinar, sincronizar, type EstadoSync, type Local } from '../nucleo/sincronizar.ts';
import type { Documento, Evento, Op } from '../nucleo/tipos.ts';

declare const __VERSION__: string;
export const VERSION_APP = __VERSION__;

export interface Aviso { n: number; texto: string; mal?: boolean; deshacer?: boolean }
export interface Nube {
  proyecto: Proyecto | null; correo: string | null; trabajando: boolean; pendientes: number; ultima: string | null;
  falla: 'conexión' | 'otra' | null; mensaje: string | null; dudoso: Proyecto | null;
}
export interface Foto {
  nube: Nube;
  lista: boolean; error: string | null; cronicas: Cronica[]; cronica: Cronica | null; estado: Estado; documentos: Documento[];
  aviso: Aviso | null; enLinea: boolean; sinCopia: number; ultimaCopia: string | null; dadosDigitales: boolean;
}

/** Único punto que lee y escribe. La pantalla cambia después de guardar, nunca antes. */
class Mesa {
  foto: Foto = {
    lista: false, error: null, cronicas: [], cronica: null, estado: calcular([]), documentos: [], aviso: null,
    nube: { proyecto: null, correo: null, trabajando: false, pendientes: 0, ultima: null, falla: null, mensaje: null, dudoso: null },
    enLinea: navigator.onLine, sinCopia: 0, ultimaCopia: null, dadosDigitales: false,
  };
  private oyentes = new Set<() => void>();
  private reloj = new Reloj('sin-id');
  private cola: Promise<unknown> = Promise.resolve();
  private canal = 'BroadcastChannel' in globalThis ? new BroadcastChannel('cronista') : null;
  private copiados = 0;
  private enviados = new Set<string>();
  private remoto: NubeSupabase | null = null;
  private reintento = 0;
  private alarma: ReturnType<typeof setTimeout> | undefined;
  private sesion: GuardaSesion = {
    leer: async () => (await almacen.ajuste<Sesion>('sesion')) ?? null,
    guardar: async (s) => { if (s) await almacen.ajustar('sesion', s); else { await almacen.quitarAjuste('sesion'); this.nubear({ correo: null }); } },
  };

  suscribir = (f: () => void) => { this.oyentes.add(f); return () => this.oyentes.delete(f); };
  leer = () => this.foto;
  private poner(p: Partial<Foto>) { this.foto = { ...this.foto, ...p }; this.oyentes.forEach((f) => f()); }

  private nubear(p: Partial<Nube>) { this.poner({ nube: { ...this.foto.nube, ...p } }); }

  async iniciar() {
    try {
      let disp = await almacen.ajuste<string>('dispositivo');
      if (!disp) { disp = nuevoId().slice(0, 8); await almacen.ajustar('dispositivo', disp); }
      this.reloj = new Reloj(disp);
      const cronicas = await almacen.cronicas();
      const ultima = await almacen.ajuste<string>('cronica');
      this.poner({ cronicas, dadosDigitales: (await almacen.ajuste<boolean>('dadosDigitales')) ?? false });
      const proyecto = await almacen.ajuste<Proyecto>('proyecto');
      if (proyecto) { this.remoto = new NubeSupabase(proyecto, this.sesion); this.nubear({ proyecto, correo: (await this.sesion.leer())?.correo ?? null }); }
      const c = cronicas.find((x) => x.id === ultima) ?? cronicas[0];
      if (c) await this.abrir(c); else this.poner({ lista: true });
    } catch (e) {
      this.poner({ lista: true, error: `El navegador no deja guardar datos en este equipo: ${(e as Error).message}` });
    }
    addEventListener('online', () => { this.poner({ enLinea: true }); this.reintento = 0; this.programar(300); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.programar(100); else if (this.foto.nube.pendientes) void this.sincronizarYa(); });
    this.programar(200);
    addEventListener('offline', () => this.poner({ enLinea: false }));
    this.canal?.addEventListener('message', (e) => { if (e.data === this.foto.cronica?.id) void this.recargar(); });
  }
  private async abrir(c: Cronica) {
    const [ev, documentos, copia] = await Promise.all([almacen.eventos(c.id), almacen.documentos(c.id), almacen.ajuste<{ fecha: string; eventos: number }>(`copia:${c.id}`)]);
    const estado = calcular(ev);
    this.enviados = await almacen.enviados(c.id);
    if (estado.eventos.length) this.reloj.ver(estado.eventos.at(-1)!.hlc);
    this.reloj.seq = Math.max(0, ...ev.filter((e) => e.disp === this.reloj.disp).map((e) => e.seq));
    await almacen.ajustar('cronica', c.id);
    this.copiados = copia?.eventos ?? 0;
    this.poner({ lista: true, cronica: c, estado, documentos, ultimaCopia: copia?.fecha ?? null, sinCopia: Math.max(0, ev.length - this.copiados) });
    this.nubear({ pendientes: this.contarPendientes(), ultima: (await almacen.ajuste<string>(`sincronizada:${c.id}`)) ?? null });
  }
  private contarPendientes = () => this.foto.estado.eventos.reduce((n, e) => n + (this.enviados.has(e.id) ? 0 : 1), 0) + this.foto.documentos.filter((d) => !this.enviados.has(`doc:${d.huella}`)).length;
  private recargar = () => this.enCola(async () => { if (this.foto.cronica) await this.abrir(this.foto.cronica); });
  private enCola<T>(f: () => Promise<T>): Promise<T> {
    const r = this.cola.then(f, f);
    this.cola = r.catch(() => {});
    return r;
  }
  avisar(texto: string, x: { mal?: boolean; deshacer?: boolean } = {}) { this.poner({ aviso: { n: Date.now() + Math.random(), texto, ...x } }); }
  callar = () => this.poner({ aviso: null });

  private async sumar(eventos: Evento[], documentos: Documento[] = [], delServicio = false) {
    // lo que ya está en el servicio no se reemplaza con otra copia del mismo hecho
    const pisa = (id: string) => delServicio || !this.enviados.has(id);
    const nuevos = eventos.filter((e) => !this.foto.estado.porId.has(e.id) || pisa(e.id));
    if (delServicio) {
      await almacen.recibir(nuevos, documentos);
      nuevos.forEach((e) => { this.enviados.add(e.id); this.reloj.ver(e.hlc); });
      documentos.forEach((d) => this.enviados.add(`doc:${d.huella}`));
    } else await almacen.guardar(nuevos, documentos);
    const estado = calcular(combinar(this.foto.estado.eventos, nuevos, pisa));
    const docs = [...this.foto.documentos];
    documentos.forEach((d) => { if (!docs.some((x) => x.huella === d.huella)) docs.push(d); });
    this.poner({ estado, documentos: docs, sinCopia: Math.max(0, estado.eventos.length - this.copiados) });
    this.nubear({ pendientes: this.contarPendientes() });
    this.canal?.postMessage(this.foto.cronica?.id);
    if (!delServicio) this.programar(1200);
  }
  /** Un gesto = un lote. Devuelve false si no se pudo guardar. */
  hacer(motivo: string, f: (s: Estado) => Op[], x: { callado?: boolean; fuente?: string } = {}): Promise<boolean> {
    return this.enCola(async () => {
      try {
        const ops = f(this.foto.estado);
        if (!ops.length) return true;
        const lote = nuevoId();
        await this.sumar(ops.map((o) => this.reloj.evento(this.foto.cronica!.id, o, { lote, motivo, fuente: x.fuente })));
        if (!x.callado) this.avisar(motivo, { deshacer: true });
        return true;
      } catch (e) {
        this.avisar(`No se guardó: ${(e as Error).message}`, { mal: true });
        return false;
      }
    });
  }
  deshacer = () => {
    const l = paraDeshacer(this.foto.estado, this.reloj.disp);
    if (!l) return this.avisar('No hay nada para deshacer');
    void this.hacer('Deshacer', () => [{ t: 'anular', eventos: l.eventos.map((e) => e.id) }], { callado: true })
      .then((ok) => ok && this.avisar(`Deshecho: ${l.eventos[0]!.motivo ?? 'último cambio'}`));
  };
  rehacer = () => {
    const l = paraRehacer(this.foto.estado, this.reloj.disp);
    if (!l) return this.avisar('No hay nada para rehacer');
    void this.hacer('Rehacer', () => [{ t: 'anular', eventos: l.eventos.map((e) => e.id) }], { callado: true }).then((ok) => ok && this.avisar('Rehecho'));
  };
  hayDeshacer = () => !!paraDeshacer(this.foto.estado, this.reloj.disp);
  hayRehacer = () => !!paraRehacer(this.foto.estado, this.reloj.disp);
  volverA = (hlc: string) => this.hacer('Volver a un momento anterior', (s) => {
    const ids = posterioresA(s, hlc);
    return ids.length ? [{ t: 'anular', eventos: ids }] : [];
  });

  async crearCronica(nombre: string, id = nuevoId()) {
    const c: Cronica = { id, nombre, creada: new Date().toISOString() };
    await almacen.guardarCronica(c);
    this.poner({ cronicas: [...this.foto.cronicas.filter((x) => x.id !== id), c] });
    await this.abrir(c);
    void navigator.storage?.persist?.();
    return c;
  }
  elegirCronica = (c: Cronica) => this.enCola(() => this.abrir(c)).then(() => this.programar(100));

  incorporar(plan: Plan): Promise<boolean> {
    return this.enCola(async () => {
      try {
        // el id sale del contenido: el mismo archivo abierto en dos equipos da la misma crónica
        if (!this.foto.cronica) await this.crearCronica(plan.nombre || 'Mi personaje', plan.documentos[0]?.huella.slice(0, 24));
        const cr = this.foto.cronica!.id;
        const ev = aplicarPlan(this.foto.estado, plan, this.reloj, cr).map((e) => ({ ...e, motivo: e.motivo ?? 'Importación' }));
        const ahora = new Date().toISOString();
        await this.sumar(ev, plan.documentos.map((d) => ({ ...d, cr, guardado: ahora })));
        this.avisar(ev.length ? `Se incorporaron ${ev.length} cambios` : 'Los documentos quedaron guardados', { deshacer: ev.length > 0 });
        return true;
      } catch (e) {
        this.avisar(`No se importó nada: ${(e as Error).message}`, { mal: true });
        return false;
      }
    });
  }
  copia(): Copia { return hacerCopia(this.foto.cronica!, this.foto.estado.eventos, this.foto.documentos, VERSION_APP); }
  async anotarCopia() {
    const fecha = new Date().toISOString();
    this.copiados = this.foto.estado.eventos.length;
    await almacen.ajustar(`copia:${this.foto.cronica!.id}`, { fecha, eventos: this.copiados });
    this.poner({ ultimaCopia: fecha, sinCopia: 0 });
  }
  /** `unir`: suma lo que falta de ambos lados. `restaurar`: además deja el estado como estaba en la copia. */
  traerCopia(c: Copia, modo: 'unir' | 'restaurar'): Promise<boolean> {
    return this.enCola(async () => {
      try {
        const local = this.foto.cronicas.find((x) => x.id === c.cronica.id);
        if (!local) await this.crearCronica(c.cronica.nombre, c.cronica.id);
        else if (this.foto.cronica?.id !== local.id) await this.abrir(local);
        const antes = this.foto.estado.eventos.length;
        c.eventos.forEach((e) => this.reloj.ver(e.hlc));
        await this.sumar(unir(this.foto.estado.eventos, c.eventos), c.documentos);
        const sumados = this.foto.estado.eventos.length - antes;
        if (modo === 'restaurar') {
          const { anular } = diferenciaCon(this.foto.estado, c.eventos);
          if (anular.length) await this.sumar([this.reloj.evento(c.cronica.id, { t: 'anular', eventos: anular }, { lote: nuevoId(), motivo: 'Restaurar copia' })]);
        }
        this.avisar(modo === 'unir' ? `Se sumaron ${sumados} cambios de la copia` : 'El personaje quedó como estaba en la copia');
        return true;
      } catch (e) {
        this.avisar(`No se pudo usar la copia: ${(e as Error).message}`, { mal: true });
        return false;
      }
    });
  }
  async ponerDados(v: boolean) { await almacen.ajustar('dadosDigitales', v); this.poner({ dadosDigitales: v }); }

  // ── Sincronización ─────────────────────────────────────────────────────────
  sync(): EstadoSync {
    const n = this.foto.nube;
    if (this.foto.estado.conflictos.length) return 'conflicto';
    if (!n.proyecto) return 'sin configurar';
    if (!n.correo) return 'sin sesión';
    if (!this.foto.enLinea || n.falla === 'conexión') return 'sin conexión';
    if (n.trabajando) return 'sincronizando';
    if (n.falla) return 'error';
    return n.pendientes ? 'pendiente' : 'sincronizado';
  }
  private programar(ms: number) {
    if (!this.foto.nube.proyecto || !this.foto.nube.correo) return;
    clearTimeout(this.alarma);
    this.alarma = setTimeout(() => void this.sincronizarYa(), ms);
  }
  private local(cr: string): Local {
    return {
      pendientes: async () => (this.foto.cronica?.id === cr
        ? { eventos: this.foto.estado.eventos.filter((e) => !this.enviados.has(e.id)), documentos: this.foto.documentos.filter((d) => !this.enviados.has(`doc:${d.huella}`)) }
        : { eventos: [], documentos: [] }),
      marcarSubidos: async (ev, docs) => {
        const claves = [...ev.map((e) => e.id), ...docs.map((d) => `doc:${d.huella}`)];
        await almacen.marcarEnviados(cr, claves);
        if (this.foto.cronica?.id === cr) { claves.forEach((c) => this.enviados.add(c)); this.nubear({ pendientes: this.contarPendientes() }); }
      },
      recibir: (ev, docs) => this.enCola(async () => { if (this.foto.cronica?.id === cr) await this.sumar(ev, docs, true); else throw new Error('Se cambió de personaje'); }),
      cursor: async () => (await almacen.ajuste<string>(`cursor:${cr}`)) ?? null,
      guardarCursor: (c) => almacen.ajustar(`cursor:${cr}`, c).then(() => {}),
    };
  }
  /** Una sola a la vez, también entre pestañas. */
  async sincronizarYa(): Promise<void> {
    const c = this.foto.cronica, remoto = this.remoto;
    if (!c || !remoto || !this.foto.nube.correo || this.foto.nube.trabajando) return;
    clearTimeout(this.alarma);
    this.nubear({ trabajando: true });
    const conocidos = new Set(this.foto.estado.eventos.map((e) => e.id));
    const primera = !this.foto.nube.ultima;
    let espera = 30_000;
    try {
      const tarea = async () => { await remoto.anunciar(c); return sincronizar(c.id, this.local(c.id), remoto); };
      await (navigator.locks ? navigator.locks.request('cronista-sincronizar', tarea) : tarea());
      const ultima = new Date().toISOString();
      await almacen.ajustar(`sincronizada:${c.id}`, ultima);
      this.reintento = 0;
      if (this.foto.cronica?.id === c.id) {
        this.nubear({ ultima, falla: null, mensaje: null });
        const llegaron = this.foto.estado.eventos.filter((e) => !conocidos.has(e.id) && !e.hlc.endsWith(this.reloj.disp)).length;
        if (llegaron && !primera) this.avisar(llegaron === 1 ? 'Llegó 1 cambio de tu otro equipo' : `Llegaron ${llegaron} cambios de tu otro equipo`);
      }
      if (this.foto.nube.pendientes) espera = 800;
    } catch (e) {
      const m = (e as Error).message;
      if (e instanceof SinSesion) this.nubear({ falla: 'otra', mensaje: m });
      else this.nubear({ falla: e instanceof SinConexion ? 'conexión' : 'otra', mensaje: m });
      espera = Math.min(300_000, 5_000 * 2 ** this.reintento++);
    }
    this.nubear({ trabajando: false });
    if (document.visibilityState === 'visible' || this.foto.nube.pendientes) this.programar(espera);
  }
  /** Guarda el proyecto y entra. La contraseña no se guarda en ningún lado. */
  async conectar(p: Proyecto, correo: string, contrasena: string): Promise<string | null> {
    try {
      const remoto = new NubeSupabase(p, this.sesion);
      const s = await remoto.entrar(correo.trim(), contrasena);
      const cuenta = `${p.url}|${s.usuario}`;
      if ((await almacen.ajuste<string>('cuenta')) !== cuenta) {
        await almacen.olvidarEnviados();
        this.enviados.clear();
        await almacen.ajustar('cuenta', cuenta);
      }
      await almacen.ajustar('proyecto', p);
      this.remoto = remoto;
      this.reintento = 0;
      this.nubear({ proyecto: p, correo: s.correo, falla: null, mensaje: null, dudoso: null, pendientes: this.contarPendientes() });
      void navigator.storage?.persist?.();
      await this.sincronizarYa();
      return null;
    } catch (e) { return (e as Error).message; }
  }
  proponerProyecto(p: Proyecto) { if (this.foto.nube.proyecto?.url !== p.url || !this.foto.nube.correo) this.nubear({ dudoso: p }); }
  olvidarEnlace() { this.nubear({ dudoso: null }); }
  async desconectar() { clearTimeout(this.alarma); await this.remoto?.salir(); this.nubear({ correo: null, falla: null, mensaje: null }); this.avisar('Sesión cerrada. Tus datos siguen en este equipo.'); }
  enlaceParaOtroEquipo() { const p = this.foto.nube.proyecto; return p && location.protocol.startsWith('http') ? `${location.origin}${location.pathname}#conectar/${enlaceDe(p)}` : null; }
  cronicasRemotas = () => this.remoto!.cronicas();
  async traerCronica(c: Cronica) { await this.enCola(async () => { await almacen.guardarCronica(c); this.poner({ cronicas: [...this.foto.cronicas.filter((x) => x.id !== c.id), c] }); await this.abrir(c); }); await this.sincronizarYa(); }
}
export const mesa = new Mesa();
export const useMesa = () => useSyncExternalStore(mesa.suscribir, mesa.leer);

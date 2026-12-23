import type { Remoto } from '../nucleo/sincronizar.ts';
import type { Documento, Evento } from '../nucleo/tipos.ts';

export interface Proyecto { url: string; clave: string }
export interface Sesion { acceso: string; renovar: string; vence: number; usuario: string; correo: string }
export interface GuardaSesion { leer(): Promise<Sesion | null>; guardar(s: Sesion | null): Promise<void> }

/** Se cayó la red o el servicio: los cambios esperan y se reintenta. */
export class SinConexion extends Error {}
/** La sesión ya no sirve: hay que volver a entrar. */
export class SinSesion extends Error {}

const b64 = (t: string) => { try { return JSON.parse(atob(t.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as { role?: string }; } catch { return null; } };

/** Revisa lo que se pegó antes de guardarlo. Rechaza claves administrativas. */
export function leerProyecto(url: string, clave: string): { ok: Proyecto } | { error: string } {
  const m = /^https:\/\/([a-z0-9]{15,40})\.supabase\.co\b/i.exec(url.trim());
  if (!m) return { error: 'La dirección tiene que ser como https://abcdefgh.supabase.co' };
  const c = clave.trim();
  if (/^sb_secret_/.test(c) || b64(c)?.role === 'service_role') return { error: 'Esa es la clave secreta, que da acceso a todo. No la uses acá. Copiá la que empieza con sb_publishable_.' };
  if (!/^sb_publishable_\S{10,}$/.test(c) && b64(c)?.role !== 'anon') return { error: 'La clave tiene que empezar con sb_publishable_' };
  return { ok: { url: `https://${m[1]!.toLowerCase()}.supabase.co`, clave: c } };
}
export const enlaceDe = (p: Proyecto) => btoa(JSON.stringify([p.url, p.clave])).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function leerEnlace(t: string): Proyecto | null {
  try { const [u, c] = JSON.parse(atob(t.replace(/-/g, '+').replace(/_/g, '/'))) as [string, string]; const r = leerProyecto(u, c); return 'ok' in r ? r.ok : null; } catch { return null; }
}

interface Fila<T> { n: number; datos: T }
const POR_PAGINA = 500, POR_LOTE = 200;

/** Habla con Supabase por su API pública. La clave pública no da acceso a nada sin sesión. */
export class NubeSupabase implements Remoto {
  private p: Proyecto;
  private guarda: GuardaSesion;
  constructor(p: Proyecto, guarda: GuardaSesion) { this.p = p; this.guarda = guarda; }

  private async red(ruta: string, init: RequestInit, acceso?: string): Promise<Response> {
    let r: Response;
    try {
      r = await fetch(this.p.url + ruta, {
        ...init, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(25_000),
        headers: { apikey: this.p.clave, ...(acceso ? { Authorization: `Bearer ${acceso}` } : {}), ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
      });
    } catch { throw new SinConexion('No se pudo llegar al servicio'); }
    if (r.status >= 500 || r.status === 429) throw new SinConexion(`El servicio respondió ${r.status}`);
    return r;
  }
  private async pedirSesion(tipo: 'password' | 'refresh_token', cuerpo: object): Promise<Sesion> {
    const r = await this.red(`/auth/v1/token?grant_type=${tipo}`, { method: 'POST', body: JSON.stringify(cuerpo) });
    const j = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; user?: { id: string; email?: string }; error_code?: string; msg?: string };
    if (!r.ok || !j.access_token || !j.refresh_token || !j.user) {
      if (tipo === 'refresh_token') throw new SinSesion('La sesión venció. Volvé a entrar.');
      throw new SinSesion(j.error_code === 'invalid_credentials' ? 'El correo o la contraseña no coinciden.' : j.error_code === 'email_not_confirmed' ? 'Ese usuario no está confirmado. En Supabase, creá el usuario con "Auto Confirm User".' : j.msg ?? 'No se pudo entrar. Revisá la clave del proyecto.');
    }
    return { acceso: j.access_token, renovar: j.refresh_token, vence: Date.now() + (j.expires_in ?? 3600) * 1000, usuario: j.user.id, correo: j.user.email ?? '' };
  }
  async entrar(correo: string, contrasena: string): Promise<Sesion> {
    const s = await this.pedirSesion('password', { email: correo, password: contrasena });
    await this.guarda.guardar(s);
    return s;
  }
  async salir() {
    const s = await this.guarda.leer();
    await this.guarda.guardar(null);
    if (s) await this.red('/auth/v1/logout?scope=local', { method: 'POST' }, s.acceso).catch(() => {});
  }
  private async renovar(s: Sesion): Promise<Sesion> {
    try {
      const n = await this.pedirSesion('refresh_token', { refresh_token: s.renovar });
      await this.guarda.guardar(n);
      return n;
    } catch (e) {
      if (e instanceof SinSesion) await this.guarda.guardar(null);
      throw e;
    }
  }
  private async datos(ruta: string, init: RequestInit = {}): Promise<Response> {
    let s = await this.guarda.leer();
    if (!s) throw new SinSesion('Entrá con tu cuenta para sincronizar.');
    if (s.vence - Date.now() < 60_000) s = await this.renovar(s);
    let r = await this.red(`/rest/v1/${ruta}`, init, s.acceso);
    if (r.status === 401) { s = await this.renovar(s); r = await this.red(`/rest/v1/${ruta}`, init, s.acceso); }
    if (!r.ok) {
      const j = (await r.json().catch(() => ({}))) as { code?: string; message?: string };
      throw new Error(['42P01', 'PGRST205', '42501'].includes(j.code ?? '') ? 'Faltan las tablas de Cronista en Supabase. Corré el archivo supabase.sql en SQL Editor.' : `El servicio rechazó el pedido (${r.status}): ${j.message ?? 'sin detalle'}`);
    }
    return r;
  }
  private agregar(tabla: string, clave: string, filas: object[]) {
    return this.datos(`${tabla}?on_conflict=${clave}`, { method: 'POST', body: JSON.stringify(filas), headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' } });
  }
  async cronicas(): Promise<{ id: string; nombre: string; creada: string }[]> {
    return (await this.datos('cronicas?select=id,nombre,creada&order=creada.asc')).json();
  }
  async anunciar(c: { id: string; nombre: string; creada: string }) { await this.agregar('cronicas', 'duenio,id', [{ id: c.id, nombre: c.nombre, creada: c.creada }]); }

  async subir(cr: string, eventos: Evento[], documentos: Documento[]) {
    for (let i = 0; i < eventos.length; i += POR_LOTE) await this.agregar('eventos', 'duenio,cr,id', eventos.slice(i, i + POR_LOTE).map((e) => ({ cr, id: e.id, datos: e })));
    for (const d of documentos) await this.agregar('documentos', 'duenio,cr,huella', [{ cr, huella: d.huella, datos: d }]);
  }
  async bajar(cr: string, cursor: string | null) {
    const [ne, nd] = cursor ? (JSON.parse(cursor) as [number, number]) : [0, 0];
    const q = `cr=eq.${encodeURIComponent(cr)}`;
    const ev = (await (await this.datos(`eventos?select=n,datos&${q}&n=gt.${ne}&order=n.asc&limit=${POR_PAGINA}`)).json()) as Fila<Evento>[];
    const dc = (await (await this.datos(`documentos?select=n,datos&${q}&n=gt.${nd}&order=n.asc&limit=10`)).json()) as Fila<Documento>[];
    const sig = JSON.stringify([ev.at(-1)?.n ?? ne, dc.at(-1)?.n ?? nd]);
    return { eventos: ev.map((f) => f.datos), documentos: dc.map((f) => f.datos), cursor: ev.length || dc.length ? sig : cursor };
  }
}

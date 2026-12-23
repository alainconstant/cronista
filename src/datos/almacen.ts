import type { Documento, Evento } from '../nucleo/tipos.ts';

export interface Cronica { id: string; nombre: string; creada: string }
const NOMBRE = 'cronista';
const VERSION = 2;

/** Cada versión del esquema agrega lo suyo. Nunca se borra un almacén con datos. */
function migrar(db: IDBDatabase, desde: number) {
  if (desde < 1) {
    db.createObjectStore('eventos', { keyPath: 'id' }).createIndex('cr', 'cr');
    db.createObjectStore('documentos', { keyPath: ['cr', 'huella'] }).createIndex('cr', 'cr');
    db.createObjectStore('cronicas', { keyPath: 'id' });
    db.createObjectStore('ajustes');
  }
  // qué ya está en el servicio de sincronización, por crónica
  if (desde < 2) db.createObjectStore('enviados', { keyPath: ['cr', 'clave'] }).createIndex('cr', 'cr');
}
let abierta: Promise<IDBDatabase> | null = null;
function abrir(): Promise<IDBDatabase> {
  return (abierta ??= new Promise((ok, mal) => {
    const r = indexedDB.open(NOMBRE, VERSION);
    r.onupgradeneeded = (e) => migrar(r.result, e.oldVersion);
    r.onsuccess = () => {
      r.result.onversionchange = () => { r.result.close(); abierta = null; };
      ok(r.result);
    };
    r.onerror = () => { abierta = null; mal(r.error); };
    r.onblocked = () => mal(new Error('Hay otra pestaña con una versión anterior. Cerrala y recargá.'));
  }));
}
/** Se resuelve recién cuando el navegador confirma la escritura en disco. */
async function transaccion<T>(almacenes: string[], modo: IDBTransactionMode, f: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
  const db = await abrir();
  return new Promise((ok, mal) => {
    const t = db.transaction(almacenes, modo, { durability: 'strict' });
    const r = f(t);
    t.oncomplete = () => ok(r ? r.result : (undefined as T));
    t.onerror = () => mal(t.error);
    t.onabort = () => mal(t.error ?? new Error('El navegador canceló la escritura'));
  });
}
export const almacen = {
  cronicas: () => transaccion<Cronica[]>(['cronicas'], 'readonly', (t) => t.objectStore('cronicas').getAll()),
  guardarCronica: (c: Cronica) => transaccion(['cronicas'], 'readwrite', (t) => void t.objectStore('cronicas').put(c)),
  eventos: (cr: string) => transaccion<Evento[]>(['eventos'], 'readonly', (t) => t.objectStore('eventos').index('cr').getAll(cr)),
  documentos: (cr: string) => transaccion<Documento[]>(['documentos'], 'readonly', (t) => t.objectStore('documentos').index('cr').getAll(cr)),
  /** Todo o nada: si falla un renglón, no queda nada a medias. */
  guardar: (eventos: Evento[], documentos: Documento[] = []) =>
    transaccion(['eventos', 'documentos'], 'readwrite', (t) => {
      eventos.forEach((e) => t.objectStore('eventos').put(e));
      documentos.forEach((d) => t.objectStore('documentos').put(d));
    }),
  /** Guarda lo que llegó del servicio y lo marca como enviado, en una sola escritura. */
  recibir: (eventos: Evento[], documentos: Documento[]) =>
    transaccion(['eventos', 'documentos', 'enviados'], 'readwrite', (t) => {
      eventos.forEach((e) => { t.objectStore('eventos').put(e); t.objectStore('enviados').put({ cr: e.cr, clave: e.id }); });
      documentos.forEach((d) => { t.objectStore('documentos').put(d); t.objectStore('enviados').put({ cr: d.cr, clave: `doc:${d.huella}` }); });
    }),
  enviados: (cr: string) => transaccion<{ clave: string }[]>(['enviados'], 'readonly', (t) => t.objectStore('enviados').index('cr').getAll(cr)).then((l) => new Set(l.map((x) => x.clave))),
  marcarEnviados: (cr: string, claves: string[]) => transaccion(['enviados'], 'readwrite', (t) => void claves.forEach((clave) => t.objectStore('enviados').put({ cr, clave }))),
  /** Al cambiar de cuenta o de proyecto se vuelve a comparar todo desde cero. */
  olvidarEnviados: async () => {
    await transaccion(['enviados', 'ajustes'], 'readwrite', (t) => {
      t.objectStore('enviados').clear();
      t.objectStore('ajustes').delete(IDBKeyRange.bound('cursor:', 'cursor:\uffff'));
    });
  },
  quitarAjuste: (k: string) => transaccion(['ajustes'], 'readwrite', (t) => void t.objectStore('ajustes').delete(k)),
  ajuste: <T>(k: string) => transaccion<T | undefined>(['ajustes'], 'readonly', (t) => t.objectStore('ajustes').get(k)),
  ajustar: (k: string, v: unknown) => transaccion(['ajustes'], 'readwrite', (t) => void t.objectStore('ajustes').put(v, k)),
};

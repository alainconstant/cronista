import { useEffect, useRef, useState, type ReactNode } from 'react';
import { conSigno, desglose, sumar, type Parte } from '../nucleo/reglas.ts';
import { op } from '../nucleo/registro.ts';
import { mesa, useMesa } from './mesa.ts';

const TRAZOS: Record<string, string> = {
  juego: 'M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z',
  dados: 'M12 2.5l8.5 5v9L12 21.5l-8.5-5v-9zM12 2.5L6.8 14.5h10.4zM3.5 7.5l3.3 7M20.5 7.5l-3.3 7M12 21.5l-5.2-7M12 21.5l5.2-7',
  inventario: 'M5 9h14l1 11H4zM8.5 9V7a3.5 3.5 0 017 0v2',
  codice: 'M12 6c-2-1.6-5-2-8-1.6v14c3-.4 6 0 8 1.6 2-1.6 5-2 8-1.6v-14C17 4 14 4.400 12 6zM12 6v14',
  ficha: 'M12 3a4 4 0 110 8 4 4 0 010-8zM4 21c.6-4.500 3.600-7 8-7s7.400 2.500 8 7',
  cronica: 'M12 3a9 9 0 11-8.200 5.300M3 4v5h5M12 7.500V12l3 2',
  datos: 'M4 6c0-1.700 3.600-3 8-3s8 1.300 8 3-3.600 3-8 3-8-1.300-8-3zM4 6v12c0 1.700 3.600 3 8 3s8-1.300 8-3V6M4 12c0 1.700 3.600 3 8 3s8-1.300 8-3',
  mas: 'M5 7h14M5 12h14M5 17h14', buscar: 'M10.500 4a6.500 6.500 0 110 13 6.500 6.500 0 010-13zM15.500 15.500L20 20',
  deshacer: 'M8 5L4 9l4 4M4 9h10a6 6 0 010 12h-3', rehacer: 'M16 5l4 4-4 4M20 9H10a6 6 0 000 12h3', cerrar: 'M6 6l12 12M18 6L6 18',
  estrella: 'M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900-4.300-4.100 5.900-.8z', suma: 'M12 5v14M5 12h14', atras: 'M14 5l-7 7 7 7',
};
export const Icono = ({ de, lleno }: { de: string; lleno?: boolean }) => (
  <svg className="icono" viewBox="0 0 24 24" aria-hidden="true" fill={lleno ? 'currentColor' : 'none'}><path d={TRAZOS[de]} /></svg>
);

/** Panel que sube desde abajo en el celular y se centra en la compu. */
export function Hoja({ titulo, cerrar, children, ancha }: { titulo: string; cerrar: () => void; children: ReactNode; ancha?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} className={`hoja${ancha ? ' ancha' : ''}`} aria-label={titulo} onCancel={(e) => { e.preventDefault(); cerrar(); }}
      onMouseDown={(e) => { if (e.target === ref.current) cerrar(); }}>
      <div className="hoja-cuerpo">
        <header><h2>{titulo}</h2><button className="quieto" onClick={cerrar} aria-label="Cerrar"><Icono de="cerrar" /></button></header>
        {children}
      </div>
    </dialog>
  );
}
export const Campo = ({ rotulo, children, ayuda }: { rotulo: string; children: ReactNode; ayuda?: string }) => (
  <label className="campo"><span>{rotulo}</span>{children}{ayuda && <small>{ayuda}</small>}</label>
);

/** De dónde sale un número. Los interruptores prueban sin guardar. */
export function HojaDesglose({ objetivo, cerrar }: { objetivo: string; cerrar: () => void }) {
  const { estado } = useMesa();
  const d = desglose(estado, objetivo);
  const [prueba, setPrueba] = useState<Record<string, boolean>>({});
  const partes: Parte[] = d.partes.map((p) => ({ ...p, activo: prueba[p.id] ?? p.activo }));
  const total = sumar(partes);
  const cambios = d.partes.filter((p) => p.efecto && prueba[p.id] !== undefined && prueba[p.id] !== p.activo);
  const probando = d.partes.some((p) => prueba[p.id] !== undefined && prueba[p.id] !== p.activo);
  const plano = ['ca', 'pasiva', 'conjuro.cd', 'infinito'].includes(objetivo);
  return (
    <Hoja titulo={d.titulo} cerrar={cerrar}>
      <p className="gran-total">{total === null ? 'Sin confirmar' : plano ? total : conSigno(total)}{probando && <small> estás probando; no se guardó</small>}</p>
      <ul className="partes">
        {partes.map((p) => (
          <li key={p.id} className={p.activo ? '' : 'apagada'}>
            <label>
              <input type="checkbox" checked={p.activo} onChange={() => setPrueba({ ...prueba, [p.id]: !p.activo })} />
              <span><b>{p.nombre}</b>{p.nota && <small>{p.nota}</small>}{p.fuente && <small className="fuente">{p.fuente}</small>}</span>
              <output>{p.valor === null ? '¿?' : p.efecto || !plano ? conSigno(p.valor) : p.valor}</output>
            </label>
          </li>
        ))}
      </ul>
      {total === null && <p className="nota">Falta un dato. El total no se inventa: completalo en el Códice cuando lo sepas.</p>}
      {cambios.length > 0 && (
        <button className="principal" onClick={() => {
          void mesa.hacer(cambios.map((c) => `${c.nombre}: ${prueba[c.id] ? 'encendido' : 'apagado'}`).join(', '), (s) => cambios.map((c) => op.fijar(s, c.id, 'activo', prueba[c.id]!)));
          setPrueba({}); cerrar();
        }}>Guardar estos efectos</button>
      )}
    </Hoja>
  );
}
export function descargar(nombre: string, texto: string, tipo = 'application/json') {
  const url = URL.createObjectURL(new Blob([texto], { type: tipo }));
  const a = document.createElement('a');
  a.href = url; a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export async function copiar(texto: string, que: string) {
  try { await navigator.clipboard.writeText(texto); mesa.avisar(`${que} en el portapapeles`); }
  catch { mesa.avisar('El navegador no dejó copiar. Seleccioná el texto a mano.', { mal: true }); }
}
export const fechaCorta = (iso: string) => new Date(iso).toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

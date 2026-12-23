import { useMemo } from 'react';
import { biblioteca, limites, lista, textos } from '../nucleo/ejecucion.ts';
import { sinTildes } from '../nucleo/paquete.ts';
import { texto, type Entidad, type Estado } from '../nucleo/registro.ts';
import { useMesa } from './mesa.ts';

export interface Filtro { texto: string; naturaleza: string; danio: string; funcion: string; perspectiva: string; coste: string; alcance: string; disponibles: boolean; favoritos: boolean }
export const SIN_FILTRO: Filtro = { texto: '', naturaleza: '', danio: '', funcion: '', perspectiva: '', coste: '', alcance: '', disponibles: false, favoritos: false };
export const hayFiltro = (f: Filtro) => JSON.stringify(f) !== JSON.stringify(SIN_FILTRO);
const costeDe = (e: Entidad): number | null => {
  const cs = lista(e.campos.costes).filter((c) => c.concepto !== 'desarrollo');
  if (Array.isArray(e.campos.costes)) return cs.some((c) => typeof c.u !== 'number') ? null : cs.reduce((t, c) => t + (c.u as number), 0);
  const l = limites(e);
  return l?.unidad === 'u' ? l.minima ?? l.base : null;
};
const danios = (e: Entidad) => lista(e.campos.componentes).flatMap((c) => (typeof c.naturaleza === 'string' ? [c.naturaleza] : []));
const alcanceDe = (e: Entidad) => { const p = e.campos.propiedades; const v = p && typeof p === 'object' && !Array.isArray(p) ? p.alcance_m ?? p.radio_m : undefined; return typeof v === 'number' ? v : null; };

export function pasa(_: Estado, e: Entidad, f: Filtro): boolean {
  if (f.favoritos && e.campos.favorito !== true) return false;
  if (f.naturaleza && !textos(e.campos.naturalezas).includes(f.naturaleza)) return false;
  if (f.danio && !danios(e).includes(f.danio)) return false;
  if (f.funcion && !textos(e.campos.funciones).includes(f.funcion)) return false;
  if (f.perspectiva && texto(e.campos.perspectiva) !== f.perspectiva) return false;
  if (f.coste) { const c = costeDe(e); if (c === null || c > Number(f.coste)) return false; }
  if (f.alcance) { const a = alcanceDe(e); if (a === null || a < Number(f.alcance)) return false; }
  if (f.texto) { const t = sinTildes(`${texto(e.campos.nombre)} ${texto(e.campos.detalle)} ${textos(e.campos.etiquetas).join(' ')} ${textos(e.campos.alias).join(' ')}`); if (!sinTildes(f.texto).split(/\s+/).every((x) => t.includes(x))) return false; }
  return true;
}
export function Filtros({ valor: f, poner }: { valor: Filtro; poner: (f: Filtro) => void }) {
  const { estado: s } = useMesa();
  const op = useMemo(() => {
    const es = [...new Set(biblioteca(s).map((b) => b.entidad))];
    const u = (g: (e: Entidad) => string[]) => [...new Set(es.flatMap(g))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'));
    return { naturaleza: u((e) => textos(e.campos.naturalezas)), danio: u(danios), funcion: u((e) => textos(e.campos.funciones)), perspectiva: u((e) => [texto(e.campos.perspectiva)]) };
  }, [s]);
  const sel = (k: 'naturaleza' | 'danio' | 'funcion' | 'perspectiva', n: string) => op[k].length > 0 && (
    <label className="campo"><span>{n}</span><select value={f[k]} onChange={(e) => poner({ ...f, [k]: e.target.value })}><option value="">Todas</option>{op[k].map((x) => <option key={x}>{x}</option>)}</select></label>);
  const n = Object.entries(f).filter(([k, v]) => v !== SIN_FILTRO[k as keyof Filtro]).length;
  return (
    <details className="filtros">
      <summary>Filtrar acciones{n ? ` (${n})` : ''}</summary>
      <label className="campo"><span>Nombre o descripción</span><input type="search" value={f.texto} onChange={(e) => poner({ ...f, texto: e.target.value })} /></label>
      <div className="rejilla">
        {sel('naturaleza', 'Naturaleza energética')}{sel('danio', 'Tipo de daño')}{sel('funcion', 'Función')}{sel('perspectiva', 'Manifestación')}
        <label className="campo"><span>Coste hasta (u)</span><input inputMode="numeric" value={f.coste} onChange={(e) => poner({ ...f, coste: e.target.value.replace(/\D/g, '') })} /></label>
        <label className="campo"><span>Alcance desde (m)</span><input inputMode="numeric" value={f.alcance} onChange={(e) => poner({ ...f, alcance: e.target.value.replace(/\D/g, '') })} /></label>
      </div>
      <div className="botones"><label className="tilde"><input type="checkbox" checked={f.disponibles} onChange={(e) => poner({ ...f, disponibles: e.target.checked })} />Solo las que puedo usar ahora</label>
        <label className="tilde"><input type="checkbox" checked={f.favoritos} onChange={(e) => poner({ ...f, favoritos: e.target.checked })} />Favoritas</label>
        {n > 0 && <button onClick={() => poner(SIN_FILTRO)}>Quitar filtros</button>}</div>
    </details>
  );
}

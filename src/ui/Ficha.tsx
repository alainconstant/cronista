import { useState } from 'react';
import { deTipo, op, texto } from '../nucleo/registro.ts';
import { conSigno, desglose, modificador } from '../nucleo/reglas.ts';
import { HojaDesglose } from './comunes.tsx';
import { personaje } from './Juego.tsx';
import { mesa, useMesa } from './mesa.ts';

export function Ficha({ verFicha }: { verFicha: (id: string) => void }) {
  const { estado: s } = useMesa();
  const [h, setH] = useState<string | null>(null);
  const p = personaje(s);
  const c = p?.campos ?? {};
  const clases = c.clases && typeof c.clases === 'object' && !Array.isArray(c.clases) ? Object.entries(c.clases) : [];
  const juramento = Object.values(s.entidades.get('documento.juramento')?.campos ?? {});
  const frases = (Array.isArray(c.juramento) ? c.juramento : juramento).filter((x) => typeof x === 'string' && x.length > 20) as string[];
  const tot = (o: string, signo = true) => { const t = desglose(s, o).total; return t === null ? '¿?' : signo ? conSigno(t) : String(t); };
  return (
    <div className="ficha">
      <header className="identidad">
        <h2>{texto(c.alias) || texto(c.nombre)}</h2>
        <p>{c.alias ? `${texto(c.nombre)}. ` : ''}Nivel {texto(c.nivel)}: {clases.map(([k, v]) => `${k === 'paladin' ? 'paladín' : k} ${v}`).join(' y ')}.</p>
        <p>{[c.juramento_nombre && `Juramento de la ${texto(c.juramento_nombre)}`, c.patron && `patrón ${texto(c.patron)}`, c.pacto && `Pacto del ${texto(c.pacto)}`].filter(Boolean).join(', ')}.</p>
        <p>Día {texto(c.dia)}. {texto(c.ubicacion)}{c.escena ? `, ${texto(c.escena)}` : ''}.</p>
        {p && <button onClick={() => verFicha(p.id)}>Editar datos generales</button>}
      </header>
      <section><h3>Atributos y salvaciones</h3>
        <table className="atributos"><thead><tr><th scope="col">Atributo</th><th scope="col">Valor</th><th scope="col">Mod.</th><th scope="col">Salvación</th></tr></thead>
          <tbody>{deTipo(s, 'atributo').map((a) => { const n = texto(a.campos.nombre), v = Number(a.campos.valor); return (
            <tr key={a.id}><th scope="row"><button className="enlace" onClick={() => verFicha(a.id)}>{n}</button></th><td>{texto(a.campos.valor)}</td><td>{conSigno(modificador(v))}</td><td><button className="numero" onClick={() => setH(`ts.${n}`)}>{tot(`ts.${n}`)}</button></td></tr>); })}</tbody></table>
        <p className="ayuda">Tocá un número para ver de dónde sale.</p>
      </section>
      <section><h3>Habilidades</h3>
        <ul className="habilidades">{deTipo(s, 'habilidad').map((x) => (
          <li key={x.id}><span>{texto(x.campos.nombre)} <small>{texto(x.campos.atributo)}</small></span>
            <select aria-label={`Grado en ${texto(x.campos.nombre)}`} value={texto(x.campos.grado)} onChange={(e) => void mesa.hacer(`${texto(x.campos.nombre)}: ${e.target.value}`, (y) => [op.fijar(y, x.id, 'grado', e.target.value)])}>{['sin verificar', 'ninguna', 'competencia', 'pericia'].map((g) => <option key={g}>{g}</option>)}</select>
            <button className="numero" onClick={() => setH(`hab.${x.id}`)}>{tot(`hab.${x.id}`)}</button></li>))}</ul>
      </section>
      <section><h3>Combate y magia</h3>
        <ul className="habilidades simples">{([['ca', 'Clase de armadura', false], ['iniciativa', 'Iniciativa', true], ['pasiva', 'Percepción pasiva', false], ['conjuro.ataque', 'Ataque de conjuro', true], ['conjuro.cd', 'CD de conjuros', false]] as const).map(([o, n, g]) => <li key={o}><span>{n}</span><button className="numero" onClick={() => setH(o)}>{tot(o, g)}</button></li>)}</ul>
      </section>
      {frases.length > 0 && <section className="juramento"><h3>Juramento</h3>{frases.map((f) => <p key={f}>{f}</p>)}</section>}
      {h && <HojaDesglose objetivo={h} cerrar={() => setH(null)} />}
    </div>
  );
}

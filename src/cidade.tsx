import { useEffect, useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { acharCidades, cidadesUsadas, completar, lerCidades, type Cidades } from './dominio/cidades'
import { Campo, useApp } from './ui'

let guardadas: Cidades | null = null
const baixar = () => import('./dados/cidades').then(m => guardadas ??= lerCidades(m.default))

/** Campo de cidade: sugere enquanto a pessoa digita. Aceita também o que não está na lista. */
export function Cidade({ id, r, obr, v, muda, dica, i }: { id: string; r: string; obr?: boolean; v: string; muda(x: string): void; dica?: ReactNode; i?: ReactNode }) {
  const { d } = useApp(), lid = useId(), [ab, setAb] = useState(false), [sel, setSel] = useState(0), [c, setC] = useState(guardadas), [mexeu, setMexeu] = useState(false)
  const usadas = useMemo(() => cidadesUsadas(d.viagens), [d.viagens]), ops = useMemo(() => ab ? acharCidades(v, c, usadas) : [], [ab, v, c, usadas])
  useEffect(() => { if (ab && !c) baixar().then(setC, () => {}) }, [ab, c]) // sem sinal na primeira vez: ficam as cidades da frota
  const pega = (x: string) => { muda(x); setAb(false); setMexeu(false) }, aberta = ops.length > 0 && !(ops.length === 1 && ops[0] === v)
  const tecla = (e: KeyboardEvent) => {
    if (!aberta) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setSel((sel + (e.key === 'ArrowDown' ? 1 : -1) + ops.length) % ops.length) }
    else if (e.key === 'Enter') { e.preventDefault(); pega(ops[sel]) }
    else if (e.key === 'Tab') { if (mexeu && v.trim().length > 2) pega(ops[sel]) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setAb(false) }
  }
  return <Campo r={r} obr={obr} dica={dica} i={i}><div className="cid"><input id={id} value={v} placeholder="Digite a cidade" autoComplete="off" role="combobox" aria-label={r} aria-expanded={aberta} aria-controls={lid} aria-autocomplete="list" aria-activedescendant={aberta ? `${lid}-${sel}` : undefined}
    onFocus={() => { if (!v.trim()) setAb(true); if (!c) baixar().then(setC, () => {}) }} onChange={e => { muda(e.target.value); setSel(0); setAb(true); setMexeu(true) }} onKeyDown={tecla}
    onBlur={() => { setAb(false); if (mexeu) { const x = completar(v, c, usadas); if (x && x !== v) muda(x); setMexeu(false) } }} />
    {aberta && <div role="listbox" id={lid} aria-label={r} onPointerDown={e => e.preventDefault()} onMouseDown={e => e.preventDefault()}>{ops.map((x, k) => <div role="option" key={x} id={`${lid}-${k}`} aria-selected={k === sel} onPointerEnter={() => setSel(k)} onClick={e => { e.preventDefault(); pega(x) }}><b>{x.slice(0, -4)}</b><span>{x.slice(-2)}</span></div>)}</div>}</div></Campo>
}

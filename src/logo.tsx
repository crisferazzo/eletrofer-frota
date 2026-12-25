import { useRef, useState, type PointerEvent } from 'react'
import { BARRAS, LETRAS, TELHADO } from './logo-partes'

/** Logo viva: as barras se erguem, o telhado abre a partir da cumeeira e o nome sobe letra a letra. */
export function LogoAnimada({ indo, soSimbolo }: { indo?: boolean; soSimbolo?: boolean }) {
  return <svg className={'marca-a' + (indo ? ' indo' : '')} viewBox={soSimbolo ? '343 249 282 252' : '38 249 892 393'} role="img" aria-label="Eletrofer">
    {BARRAS.map((d, i) => <g key={i} className="gb" style={{ animationDelay: i * 90 + 'ms' }}><path className="b" d={d} fill="#fff" style={{ animationDelay: i * -230 + 'ms' }} /></g>)}
    <g className="gt"><path className="t" d={TELHADO} fill="#f15a29" /></g>
    {!soSimbolo && <g transform="translate(30 515)">{LETRAS.map((d, i) => <path key={i} className="l" fillRule="evenodd" d={d} fill="#fff" style={{ animationDelay: 780 + i * 45 + 'ms' }} />)}</g>}
  </svg>
}

/** Versão do login: as barras crescem perto do dedo ou do mouse, e um toque refaz a animação. */
export function LogoInterativa({ indo }: { indo: boolean }) {
  const [vez, setVez] = useState(0), r = useRef<HTMLButtonElement>(null)
  const mexe = (e: PointerEvent) => {
    const bs = r.current!.querySelectorAll<SVGPathElement>('.b')
    bs.forEach(b => { const c = b.getBoundingClientRect(), d = Math.abs(e.clientX - (c.left + c.width / 2)); b.style.setProperty('--h', String(1 + .16 * Math.max(0, 1 - d / 70))) })
    r.current!.querySelector<SVGGElement>('.gt')!.style.setProperty('--ty', '-14px')
  }
  const solta = () => { r.current!.querySelectorAll<SVGPathElement>('.b').forEach(b => b.style.setProperty('--h', '1')); r.current!.querySelector<SVGGElement>('.gt')!.style.setProperty('--ty', '0px') }
  return <button ref={r} type="button" className="palco" aria-label="Eletrofer: repetir animação" onPointerMove={mexe} onPointerLeave={solta} onPointerUp={e => { if (e.pointerType !== 'mouse') setTimeout(solta, 250) }} onClick={() => { navigator.vibrate?.(8); setVez(vez + 1) }}><LogoAnimada key={vez} indo={indo} /></button>
}
export const Espera = () => <div className="espera" role="status" aria-label="Carregando"><div><LogoAnimada indo soSimbolo /></div></div>

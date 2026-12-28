import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { apontado, leque } from './dominio/leque'
import { Icone } from './ui'

export interface Opcao { icone: Parameters<typeof Icone>[0]['n']; nome: string; tom: 'verde' | 'laranja' | 'vermelho'; faz?: () => void }
interface Aberto { x: number; y: number; titulo: string; itens: Opcao[]; pos: [number, number][]; preso: boolean }

/**
 * Segurar o dedo abre ações em volta do ponto tocado; deslizar até uma e soltar escolhe. Soltar sem deslizar deixa aberto, para tocar.
 * No computador, botão direito ou a tecla de menu. Opção sem `faz` aparece apagada.
 */
export function useSegurar<T>(opcoes: (x: T) => { titulo: string; itens: Opcao[] }) {
  const [m, setM] = useState<Aberto | null>(null), [sel, setSel] = useState(-1), caixa = useRef<HTMLDivElement>(null)
  const g = useRef({ t: 0, x: 0, y: 0, engole: false, m: null as Aberto | null, sel: -1, linha: null as HTMLElement | null })
  const poe = (a: Aberto | null, s = -1) => { g.current.m = a; g.current.sel = s; setM(a); setSel(s) }
  const fecha = (foco = false) => { clearTimeout(g.current.t); g.current.t = 0; poe(null); if (foco) g.current.linha?.focus() }
  const abre = (x: T, px: number, py: number, preso: boolean) => { const { titulo, itens } = opcoes(x); poe({ x: px, y: py, titulo, itens, preso, pos: leque(px, py, itens.length, innerWidth, innerHeight) }) }
  // Precisa existir antes do toque: sem isto, deslizar o dedo rolaria a página
  useEffect(() => { const f = (e: TouchEvent) => { if (g.current.m && e.cancelable) e.preventDefault() }; document.addEventListener('touchmove', f, { passive: false }); return () => { document.removeEventListener('touchmove', f); clearTimeout(g.current.t) } }, [])
  const solto = !!m && !m.preso
  useEffect(() => {
    if (!solto) return
    caixa.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true })
    const f = () => fecha(); addEventListener('resize', f); addEventListener('scroll', f, { passive: true }); return () => { removeEventListener('resize', f); removeEventListener('scroll', f) }
  }, [solto]) // eslint-disable-line
  const usa = (o?: Opcao) => { if (!o?.faz) return; fecha(); o.faz() }

  const liga = (x: T) => ({
    'data-segura': '',
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button || !e.isPrimary || (e.target as Element).closest('a')) return
      const c = g.current, el = e.currentTarget, id = e.pointerId; Object.assign(c, { x: e.clientX, y: e.clientY, linha: el, engole: false }); clearTimeout(c.t)
      c.t = window.setTimeout(() => { c.t = 0; c.engole = true; try { el.setPointerCapture(id) } catch { /* o dedo já saiu */ } getSelection()?.removeAllRanges(); navigator.vibrate?.(14); abre(x, c.x, c.y, true) }, 360)
    },
    onPointerMove: (e: PointerEvent) => {
      const c = g.current
      if (c.t && Math.hypot(e.clientX - c.x, e.clientY - c.y) > 10) { clearTimeout(c.t); c.t = 0 }
      if (!c.m?.preso) return
      const n = apontado([e.clientX, e.clientY], [c.x, c.y], c.m.pos), s = c.m.itens[n]?.faz ? n : -1
      if (s !== c.sel) { c.sel = s; setSel(s); if (s >= 0) navigator.vibrate?.(6) }
    },
    onPointerUp: (e: PointerEvent) => {
      const c = g.current; clearTimeout(c.t); c.t = 0
      if (!c.m?.preso) return
      setTimeout(() => { c.engole = false }, 350)
      if (c.sel >= 0) usa(c.m.itens[c.sel]); else if (Math.hypot(e.clientX - c.x, e.clientY - c.y) < 34) poe({ ...c.m, preso: false }); else fecha()
    },
    onPointerCancel: () => { if (g.current.m?.preso || g.current.t) fecha() },
    onClickCapture: (e: MouseEvent) => { if (g.current.engole) { g.current.engole = false; e.preventDefault(); e.stopPropagation() } },
    onContextMenu: (e: MouseEvent<HTMLElement>) => {
      e.preventDefault(); const c = g.current; if (c.m || c.t) return // toque longo do Android: o leque já cuida
      c.linha = e.currentTarget; const r = e.currentTarget.getBoundingClientRect(), tecla = !e.clientX && !e.clientY
      abre(x, tecla ? r.left + Math.min(r.width / 2, 200) : e.clientX, tecla ? r.top + r.height / 2 : e.clientY, false)
    },
  })
  // Na página toda: depois do toque, o foco pode voltar para a linha
  const teclas = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); return fecha(true) }
    const d = /Right|Down/.test(e.key) ? 1 : /Left|Up/.test(e.key) ? -1 : 0; if (!d) return
    e.preventDefault(); const bs = [...caixa.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')], i = bs.indexOf(document.activeElement as HTMLElement); bs[(i + d + bs.length) % bs.length]?.focus()
  }
  useEffect(() => { if (!solto) return; document.addEventListener('keydown', teclas, true); return () => document.removeEventListener('keydown', teclas, true) }, [solto]) // eslint-disable-line
  const topo = m ? Math.min(m.y - 34, ...m.pos.map(p => p[1] - 34)) : 0
  const menu = m && createPortal(<div className={'leque' + (m.preso ? ' preso' : '')} ref={caixa} role="menu" aria-label={m.titulo} onClick={e => { if (e.target === e.currentTarget) fecha(true) }} onContextMenu={e => { e.preventDefault(); fecha() }}>
    <i style={{ left: m.x, top: m.y }} /><b style={{ left: `clamp(120px,${m.x}px,calc(100vw - 120px))`, top: Math.max(14, topo - 44) }}>{m.titulo}</b>
    {m.itens.map((o, k) => <button type="button" role="menuitem" key={o.nome} disabled={!o.faz} className={`${o.tom}${k === sel ? ' sim' : ''}`} style={{ left: m.pos[k][0], top: m.pos[k][1], '--dx': `${m.x - m.pos[k][0]}px`, '--dy': `${m.y - m.pos[k][1]}px` } as object} onClick={() => usa(o)}><span><Icone n={o.icone} /></span>{o.nome}</button>)}</div>, document.body)
  return { liga, menu }
}

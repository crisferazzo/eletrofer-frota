import { useEffect, useLayoutEffect, useRef } from 'react'

/** ok: foi feito. atencao: foi feito, mas falta algo. erro: não foi feito. */
export type Tom = 'ok' | 'atencao' | 'erro'
export interface Recado { m: string; tom: Tom }
const SINAL: Record<Tom, string> = { ok: 'M5 12.500l4.500 4.500L19 7.500', atencao: 'M12 5.500v8M12 18.200v.1', erro: 'M7 7l10 10M17 7L7 17' }
// Problema fica mais tempo na tela, para dar tempo de ler
const DURA: Record<Tom, number> = { ok: 4000, atencao: 6000, erro: 7000 }
const TOQUE: Record<Tom, number | number[]> = { ok: 12, atencao: [18, 70, 18], erro: [45, 50, 45] }

/** A mensagem que flutua embaixo, sem cobrir o cabeçalho. Cor, sinal e movimento dizem o tom: o certo salta e brilha, a atenção balança, o erro treme. */
export function Flutuante({ m, tom, fechar }: Recado & { fechar(): void }) {
  const r = useRef<HTMLDivElement>(null), sai = useRef(fechar); sai.current = fechar
  // popover: aparece por cima até de uma janela aberta
  useLayoutEffect(() => { const e = r.current!; e.showPopover?.() }, [])
  // Com o teclado do celular aberto, o pé da tela fica atrás dele: a mensagem sobe a mesma altura
  useLayoutEffect(() => {
    const v = window.visualViewport; if (!v) return
    const mede = () => r.current?.style.setProperty('--teclado', Math.max(0, window.innerHeight - v.height - v.offsetTop) + 'px')
    mede(); v.addEventListener('resize', mede); v.addEventListener('scroll', mede)
    return () => { v.removeEventListener('resize', mede); v.removeEventListener('scroll', mede) }
  }, [])
  useEffect(() => { navigator.vibrate?.(TOQUE[tom]); const t = setTimeout(() => sai.current(), DURA[tom]); return () => clearTimeout(t) }, [tom])
  return <div ref={r} popover="manual" className={'flutuante ' + tom} role={tom === 'erro' ? 'alert' : 'status'} style={{ '--dura': DURA[tom] + 'ms' } as React.CSSProperties} onClick={fechar}>
    <i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={SINAL[tom]} pathLength={32} /></svg></i><span>{m}</span>
  </div>
}

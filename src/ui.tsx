import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { GRUPOS, type Resultado, type Veredito } from './dominio/custos'
import type { Dados, Sessao } from './dominio/tipos'
import type { Api } from './dados/api'
import { calmo, nascer } from './movimento'

export interface Contexto { d: Dados; s: Sessao; api: Api; fazer(f: () => Promise<void>, aviso?: string): Promise<void>; sair(): void; verGuia(): void; modo?: Modo }
/** Modo de demonstração do app. No protótipo, que já é todo fictício, não existe. */
export interface Modo { ligado: boolean; muda(liga: boolean): void }
export const Ctx = createContext<Contexto>(null!)
export const useApp = () => useContext(Ctx)

const f0 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }), f2 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const rs = (n: number) => f0.format(Math.round(n) || 0), rs2 = (n: number) => f2.format(n || 0)
export const nu = (n: number, c = 0) => n.toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c })
export const pct = (n: number) => nu(Math.round(n * 100) || 0) + '%' // || 0 evita "-0%"
export const dt = (s: string) => new Date(s + 'T12:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '')
export const dtAno = (s: string) => new Date(s + 'T12:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
export const tempo = (m: number) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`
/** Aceita 1.234,56 · 1234.56 · 1.234 (milhar) */
export function ler(t: string): number {
  const x = t.trim().replace(/[R$\s]/g, '')
  if (!x) return NaN
  return Number(x.includes(',') ? x.replaceAll('.', '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(x) ? x.replaceAll('.', '') : x)
}
export const escreve = (n: number | null | undefined) => n == null ? '' : String(n).replace('.', ',')

const I: Record<string, string> = {
  painel: 'M4 20V11M10 20V4M16 20v-7M21 20H3', simular: 'M5 3h14v18H5zM8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01', ajustes: 'M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4', sair: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9', x: 'M6 6l12 12M18 6L6 18', camera: 'M3 8h4l2-3h6l2 3h4v11H3zM12 10a3.500 3.500 0 100 7 3.500 3.500 0 000-7z', mais: 'M12 5v14M5 12h14',
  info: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v5.500M12 7.500h.01', dinheiro: 'M3 6h18v12H3zM12 9.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5zM6.500 9.500v.01M17.500 14.500v.01', repetir: 'M4 11a7 7 0 0112-4.500L19 9M19 4v5h-5M20 13a7 7 0 01-12 4.500L5 15M5 20v-5h5', baixar: 'M12 4v11M7 11l5 5 5-5M5 20h14', enviar: 'M4 12l16-8-6 16-3-7zM11 13l9-9', copiar: 'M9 9h11v11H9zM5 15H4V4h11v1', lupa: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l4.500 4.500', pessoas: 'M9 11a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM2.500 20a6.500 6.500 0 0113 0M16 4.500a3.500 3.500 0 010 6.500M18 14.500a6.500 6.500 0 013.500 5.500', data: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', livro: 'M4 5h6a2 2 0 012 2v13a2 2 0 00-2-2H4zM20 5h-6a2 2 0 00-2 2v13a2 2 0 012-2h6z', acerto: 'M6 3h9l4 4v14H6zM15 3v4h4M9 14l2 2 4-4',
  tela: 'M3 4h18v12H3zM8 20h8M12 16v4M10 7.500l4.500 2.500-4.500 2.500z', cracha: 'M5 4h14v17H5zM12 8.500a2.300 2.300 0 100 4.600 2.300 2.300 0 000-4.600zM8.500 17.500a3.500 3.500 0 017 0M10 2.500h4', recolhe: 'M4 5h16v14H4zM9 5v14M16 9l-3 3 3 3', abre: 'M4 5h16v14H4zM9 5v14M13 9l3 3-3 3', cai: 'M12 5v14M6 13l6 6 6-6',
  sino: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4', parado: 'M9 5v14M15 5v14', ok: 'M4 12l5 5L20 6', limite: 'M4 12h16', ruim: 'M12 4v16M5 13l7 7 7-7', sobe: 'M12 20V4M5 11l7-7 7 7',
  combustivel: 'M4 21V5a2 2 0 012-2h6a2 2 0 012 2v16M2 21h14M7 7h4v4H7zM14 11h2a2 2 0 012 2v4a2 2 0 004 0V9l-4-4',
  pedagio: 'M4 21V9h6v12M2 21h20M3 9l4-4 4 4M10 13h11M14 13l2-3M18 13l2-3', mecanica: 'M14.5 6.5a4 4 0 005 5L21 13l-8 8-3-3 5-5M14.5 6.5L17 4a5 5 0 00-7 6l-7 7 3 3 4-4',
  pneus: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 8a4 4 0 100 8 4 4 0 000-8zM12 3v5M12 16v5M3 12h5M16 12h5', outros: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  ampliar: 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5', alvo: 'M12 5a7 7 0 100 14 7 7 0 000-14zM12 10a2 2 0 100 4 2 2 0 000-4zM12 2v3M12 19v3M2 12h3M19 12h3', alerta: 'M12 4l9.500 16h-19zM12 10v4.500M12 17.300h.01', relogio: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3.500 2',
  viagem: 'M2 6h12v11H2zM14 10h4l4 4v3h-8M6 20a2 2 0 100-4 2 2 0 000 4zM18 20a2 2 0 100-4 2 2 0 000 4z', rota: 'M6 21a3 3 0 100-6 3 3 0 000 6zM18 9a3 3 0 100-6 3 3 0 000 6zM9 18h7a4 4 0 000-8H8a3 3 0 010-6h7', lista: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
}
export const Icone = ({ n }: { n: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={I[n]} /></svg>

const V: Record<Veredito, [string, string]> = { compensou: ['Compensou', 'ok'], limite: ['No limite', 'limite'], prejuizo: ['Prejuízo', 'ruim'] }
export const Selo = ({ v, previsto }: { v: Veredito | null; previsto?: boolean }) => v
  ? <span className={'selo ' + v}><Icone n={V[v][1]} />{previsto && v === 'compensou' ? 'Compensa' : V[v][0]}</span> : <span className="selo neutro">Sem valor de frete</span>

export const Legenda = ({ frete = true }: { frete?: boolean }) => <div className="legenda">
  {GRUPOS.map(([k, n]) => <span key={k}><i className="cor" style={{ background: `var(--${k})` }} />{n}</span>)}{frete && <span><i className="risco" />Frete recebido</span>}</div>

/** Os custos preenchem a barra; o traço marca o frete. Se a cor passa do traço, deu prejuízo. */
export function BarraCusto({ grupos, frete, max, fmt = rs, toque }: { grupos: Resultado['grupos']; frete: number | null; max?: number; fmt?: (n: number) => string; toque?: boolean }) {
  const [on, setOn] = useState<{ k: string; t: string; x: number } | null>(null)
  const total = Object.values(grupos).reduce((a, b) => a + b, 0), m = (max ?? Math.max(total, frete ?? 0) * 1.03) || 1
  let x = 0
  return <div className="barra" role="img" aria-label={`Custo ${fmt(total)}${frete != null ? `, frete ${fmt(frete)}` : ''}`} onMouseLeave={() => setOn(null)}>
    {on && <span className="dica" style={{ left: `clamp(90px, ${on.x}%, calc(100% - 90px))` }}>{on.t}</span>}
    <div className={'trilho' + (on ? ' foco' : '')}>{GRUPOS.map(([k, n]) => {
      const w = grupos[k] / m * 100, c = x + w / 2; x += w
      return w > 0 && <i key={k} className={on?.k === k ? 'on' : ''} style={{ width: w + '%', background: `var(--${k})` }} onMouseEnter={() => setOn({ k, t: `${n}: ${fmt(grupos[k])}`, x: c })} onClick={toque ? () => setOn({ k, t: `${n}: ${fmt(grupos[k])}`, x: c }) : undefined} />
    })}</div>
    {frete != null && <b className="marco" style={{ left: Math.min(100, frete / m * 100) + '%' }} />}
  </div>
}

/** Número que corre até o valor novo. Na abertura da tela já aparece pronto. */
export function Valor({ n, f = rs }: { n: number; f?: (n: number) => string }) {
  const [v, setV] = useState(n), de = useRef(v)
  useEffect(() => {
    if (calmo()) { de.current = n; setV(n); return }
    const a = de.current, t0 = performance.now(); let id = 0
    const passo = (t: number) => { const k = Math.min(1, Math.max(0, (t - t0) / 260)), x = a + (n - a) * (1 - (1 - k) ** 3); de.current = x; setV(x); if (k < 1) id = requestAnimationFrame(passo) }
    id = requestAnimationFrame(passo)
    const fim = setTimeout(() => { de.current = n; setV(n) }, 400) // garante o valor certo se a aba dormir
    return () => { cancelAnimationFrame(id); clearTimeout(fim) }
  }, [n])
  return <span aria-label={f(n)}>{f(v)}</span>
}
export function Seg<T extends string | number>({ itens, v, muda, rotulo }: { itens: [T, string][]; v: T; muda(x: T): void; rotulo: string }) {
  // Cada opção ocupa o tamanho do seu texto. Se não couber (tela estreita ou letra grande), aperta o espaço e depois a letra.
  const r = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const e = r.current!, mede = () => {
      for (const [f, p] of [[14, 14], [14, 11], [14, 8], [14, 6], [13.5, 6], [13, 6], [12.5, 5], [12, 5], [11.5, 4], [11, 4], [10, 3]]) { e.style.setProperty('--f', f + 'px'); e.style.setProperty('--p', p + 'px'); const u = e.lastElementChild as HTMLElement; if (u.offsetLeft + u.offsetWidth <= e.clientWidth - 4) break }
      const b = e.querySelector<HTMLElement>('[aria-pressed=true]') ?? e.querySelector('button'); if (b) { e.style.setProperty('--x', b.offsetLeft + 'px'); e.style.setProperty('--w', b.offsetWidth + 'px') }
    }
    mede(); const o = new ResizeObserver(mede); o.observe(e); void document.fonts?.ready.then(() => { if (r.current) mede() }); const t = requestAnimationFrame(() => { e.dataset.ok = '' })
    return () => { o.disconnect(); cancelAnimationFrame(t) }
  }, [v, itens.length])
  return <div className="seg" role="group" aria-label={rotulo} ref={r}>{itens.map(([k, n]) => <button type="button" key={k} aria-pressed={v === k} onClick={() => muda(k)}>{n}</button>)}</div>
}
/** Navegação do celular: barra inferior. No computador, o administrador usa a Lateral (web.tsx). */
export function Nav({ itens }: { itens: [string, string, string, string?][] }) {
  const { pathname } = useLocation(), i = itens.findIndex(([p, , , tb]) => p === pathname || tb?.split(' ').includes(pathname))
  useEffect(() => { scrollTo(0, 0) }, [pathname])
  // A tela nova entra pelo lado da aba tocada, como no iOS
  const lado = (k: number) => { if (k === i) return; document.documentElement.dataset.vai = k > i ? 'dir' : 'esq'; navigator.vibrate?.(6) }
  return <nav className="nav" style={{ '--n': itens.length, '--i': i } as CSSProperties}>{i >= 0 && <i><b key={i} /></i>}{itens.map(([p, n, ic], k) => <Link key={p} to={p} className={k === i ? 'on' : ''} aria-current={k === i ? 'page' : undefined} onClick={() => lado(k)}><Icone n={ic} />{n}</Link>)}</nav>
}

/** Folha que sobe no celular (arraste para baixo para fechar) e gaveta à direita no computador. */
export function Janela({ titulo, fechar, children, enviar, acao = 'Salvar', classe }: { classe?: string; titulo: string; fechar(): void; children: ReactNode; enviar?: () => Promise<void>; acao?: string }) {
  const r = useRef<HTMLDialogElement>(null), [erro, setErro] = useState(''), [indo, setIndo] = useState(false), y0 = useRef<{ y: number; em: number } | null>(null), mov = useRef<ReturnType<typeof nascer>>(null)
  useEffect(() => { document.documentElement.style.setProperty('--rol', scrollY + innerHeight / 2 + 'px'); r.current!.showModal(); mov.current = nascer(r.current!); document.documentElement.style.overflow = 'hidden'; return () => { mov.current?.desfazer(); if (!document.querySelector('dialog[open]')) document.documentElement.style.overflow = '' } }, [])
  const indoEmbora = useRef(false), some = () => { if (indoEmbora.current) return; indoEmbora.current = true; setTimeout(fechar, mov.current?.fechar() ?? 0) }
  const vai = async (e: FormEvent) => { e.preventDefault(); if (indo) return; setErro(''); setIndo(true); try { await enviar?.(); some() } catch (x) { setErro((x as Error).message); setIndo(false); navigator.vibrate?.([30, 40, 30]) } }
  const puxa = (e: PointerEvent) => { if (y0.current != null) r.current!.style.transform = `translateY(${Math.max(0, e.clientY - y0.current.y)}px)` }
  const solta = (e: PointerEvent) => { if (y0.current == null) return; const d = e.clientY - y0.current.y, v = d / Math.max(1, e.timeStamp - y0.current.em); y0.current = null; if (d > 110 || (d > 24 && v > .55)) some(); // passou do ponto ou foi um gesto rápido
    else { r.current!.style.transition = 'transform .2s var(--mola)'; r.current!.style.transform = ''; setTimeout(() => { if (r.current) r.current.style.transition = '' }, 210) } }
  return <dialog ref={r} className={classe} onCancel={e => { e.preventDefault(); some() }} onClick={e => { if (e.target === r.current && !enviar) some() }} aria-label={titulo}><form onSubmit={vai} noValidate>
    <div className="alca" onPointerDown={e => { if (e.pointerType === 'mouse' || (e.target as Element).closest('button')) return; y0.current = { y: e.clientY, em: e.timeStamp }; e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={puxa} onPointerUp={solta} onPointerCancel={solta}><h2>{titulo}</h2><button type="button" className="bt" aria-label="Fechar" onClick={some}><Icone n="x" /></button></div>
    {children}{enviar ? <div className="pe pilha" style={{ gap: 10 }}>{erro && <p className="erro" role="alert">{erro}</p>}<button className="bt forte g">{indo && <span className="gira" />}{indo ? 'Salvando' : acao}</button></div> : <div />}</form></dialog>
}
/** i: ícone de explicação. Fica fora do label, para o toque no nome continuar levando ao campo. */
export const Campo = ({ r, dica, i, children }: { r: string; dica?: ReactNode; i?: ReactNode; children: ReactNode }) => {
  const c = <label className="campo"><span>{r}</span>{children}{dica && <small>{dica}</small>}</label>
  return i ? <div className="com-i">{c}{i}</div> : c
}

/** Formulário simples de textos: valores como string, validação ao salvar. */
export function useForm<T extends Record<string, string>>(ini: T) {
  const [v, setV] = useState(ini)
  const liga = (k: keyof T & string) => ({ id: 'f-' + k, value: v[k], onChange: (e: { target: { value: string } }) => setV(a => ({ ...a, [k]: e.target.value })) })
  const num = (k: keyof T & string, nome: string, min = 0, max = 1e9) => { const n = ler(v[k]); if (!(n >= min && n <= max)) throw new Error(`Confira o campo "${nome}".`); return n }
  const opc = (k: keyof T & string, nome: string) => v[k].trim() ? num(k, nome, 0.01) : null
  const txt = (k: keyof T & string, nome: string) => { const t = v[k].trim(); if (!t) throw new Error(`Preencha o campo "${nome}".`); return t }
  return { v, setV, liga, num, opc, txt }
}
export const Num = (p: { id: string; value: string; onChange: (e: any) => void; rs?: boolean; auto?: boolean }) => {
  const i = <input id={p.id} value={p.value} onChange={p.onChange} inputMode="decimal" autoComplete="off" autoFocus={p.auto} />
  return p.rs ? <div className="com"><span>R$</span>{i}</div> : i
}

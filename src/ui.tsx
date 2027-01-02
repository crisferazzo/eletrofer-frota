import { createPortal } from 'react-dom'
import { Children, createContext, isValidElement, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { GRUPOS, type Resultado, type Veredito } from './dominio/custos'
import type { Dados, Sessao } from './dominio/tipos'
import type { Api } from './dados/api'
import { Icone } from './icones'
import { IconeMenu } from './icones3d'
import { calmo, nascer } from './movimento'
import { Falta, Faltas, junta } from './faltas'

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

export { Icone } from './icones'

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
      const b = e.querySelector<HTMLElement>('[aria-pressed=true]') ; if (!b) e.style.setProperty('--w', '0px'); else { e.style.setProperty('--x', b.offsetLeft + 'px'); e.style.setProperty('--w', b.offsetWidth + 'px') }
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
  return <nav className="nav" style={{ '--n': itens.length, '--i': i } as CSSProperties}>{i >= 0 && <i><b key={i} /></i>}{itens.map(([p, n, ic], k) => <Link key={p} to={p} className={k === i ? 'on' : ''} aria-current={k === i ? 'page' : undefined} onClick={() => lado(k)}><IconeMenu n={ic} />{n}</Link>)}</nav>
}

/** Antes de gravar um número estranho, a janela mostra o aviso e espera a pessoa confirmar. */
export type Confira = (avisos: string[]) => void
class Duvida extends Error { constructor(readonly avisos: string[]) { super(avisos.join(' ')) } }

/** Para o que se preenche por toque (escolher da lista), que não dispara o onChange do formulário. */
export const Alterado = createContext<(campo?: string) => void>(() => {})
export { Falta, junta }

const Errado = createContext<Falta[]>([])
/** Recado para o que não está dentro de um Campo (busca, assinatura, foto). */
export const ErroDe = ({ campo }: { campo: string }) => { const f = useContext(Errado).find(x => x.campo === campo); return f ? <small className="erro-campo" data-de={campo} role="alert">{f.curto}</small> : null }

const Passo = createContext<number | null>(null)
/** Parte de um formulário longo. Fica montada mesmo escondida, para o erro achar o campo. Sem etapas na janela, aparece sempre. */
export function Etapa({ n, children }: { n: number; children: ReactNode }) {
  const atual = useContext(Passo)
  return <div className="pilha etapa" data-etapa={n} hidden={atual != null && atual !== n}>{children}</div>
}

/** Folha que sobe no celular (arraste para baixo para fechar) e gaveta à direita no computador. */
export function Janela({ titulo, fechar, children, enviar, acao = 'Salvar', classe, rascunho, alterado, etapas, antes, guarda }: { /** Nomes das etapas, no celular. */ etapas?: string[]; /** Salvar antes da última etapa: como botão principal (edição) ou como atalho. */ antes?: 'principal' | 'atalho'; /** Há o que perder ao fechar, mesmo sem botão de salvar. */ guarda?: boolean; classe?: string; /** Conteúdo que não veio de um campo, como a assinatura: muda quando ele muda. */ alterado?: string; /** O que foi digitado já fica guardado: fechar não pergunta. */ rascunho?: boolean; titulo: string; fechar(): void; children: ReactNode; enviar?: (confira: Confira) => Promise<void>; acao?: string }) {
  // aceitos: avisos que a pessoa já viu. Qualquer mudança no formulário zera, e o app pergunta de novo.
  const aceitos = useRef(new Set<string>()), [duvidas, setDuvidas] = useState<string[]>([]), desde = useRef(0)
  const confira: Confira = avisos => { const novos = avisos.filter(a => !aceitos.current.has(a)); if (novos.length) throw new Duvida(novos) }
  // sujo: a pessoa digitou algo. perguntando: tentou fechar assim, e o app pede para confirmar o descarte.
  const sujo = useRef(false), [perguntando, setPerguntando] = useState(false)
  // Todos os campos com problema. tentativa: só um novo envio leva o foco de volta ao primeiro, para não atrapalhar quem está corrigindo
  const [faltas, setFaltas] = useState<Falta[]>([]), [tentativa, setTentativa] = useState(0), noEnvio = useRef(new Map<string, string>())
  const doCampo = (id: string) => r.current!.querySelector<HTMLElement>('#' + id), recadoDe = (id: string) => r.current!.querySelector(`.erro-campo[data-de="${id}"]`)
  const tira = (sai: (f: Falta) => boolean) => setFaltas(l => l.some(sai) ? l.filter(f => !sai(f)) : l)
  const marca = (campo?: string) => { sujo.current = true; setPerguntando(false); if (campo) tira(f => f.campo === campo); if (aceitos.current.size) { aceitos.current.clear(); setDuvidas([]) } }
  const mudou = (e: FormEvent) => {
    if (!e.currentTarget.contains(e.target as Node)) return // veio de uma janela aberta por cima desta
    const alvo = e.target as Element
    tira(f => !!doCampo(f.campo)?.contains(alvo))
    marca()
  }
  const r = useRef<HTMLDialogElement>(null), [erro, setErro] = useState(''), [indo, setIndo] = useState(false), y0 = useRef<{ y: number; em: number } | null>(null), mov = useRef<ReturnType<typeof nascer>>(null)
  const [passo, setPasso] = useState(0), naUltima = !etapas || passo >= etapas.length - 1, avanca = !naUltima && antes !== 'principal', protege = !!enviar || !!guarda
  const vaiPara = (n: number) => { setPasso(n); desde.current = Date.now(); setErro(''); r.current!.scrollTop = 0 } // desde: um toque duplo em Continuar não salva
  const tecla = (e: KeyboardEvent<HTMLFormElement>) => { if (e.key !== 'Enter' || e.defaultPrevented || !avanca || !(e.target instanceof HTMLInputElement) || !e.currentTarget.contains(e.target)) return; e.preventDefault(); vaiPara(passo + 1) }
  // .adm: no computador do escritório, a janela é uma gaveta à direita
  const [onde] = useState(() => document.querySelector('.adm') ?? document.body)
  useEffect(() => { document.documentElement.style.setProperty('--rol', scrollY + innerHeight / 2 + 'px'); r.current!.showModal(); r.current!.focus({ preventScroll: true }); mov.current = nascer(r.current!); document.documentElement.style.overflow = 'hidden'; return () => { mov.current?.desfazer(); if (!document.querySelector('dialog[open]')) document.documentElement.style.overflow = '' } }, [])
  const indoEmbora = useRef(false), some = () => { if (indoEmbora.current) return; indoEmbora.current = true; setTimeout(fechar, mov.current?.fechar() ?? 0) }
  // Os 700 ms evitam que um toque duplo confirme o aviso sem a pessoa ler
  const tentaFechar = () => { if ((sujo.current || alterado) && protege && !rascunho) { setPerguntando(true); return false } some(); return true }
  const volta = () => { const j = r.current!; j.style.transition = 'transform .2s var(--mola)'; j.style.transform = ''; setTimeout(() => { if (r.current) r.current.style.transition = '' }, 210) }
  const vai = async (e: FormEvent) => { e.preventDefault(); e.stopPropagation(); if (indo || Date.now() - desde.current < 700) return; setErro(''); setFaltas([]); setIndo(true); try { await enviar?.(confira); some() } catch (x) { if (x instanceof Duvida) { x.avisos.forEach(a => aceitos.current.add(a)); setDuvidas(d => [...d, ...x.avisos]); desde.current = Date.now() } else if (x instanceof Falta || x instanceof Faltas) aponta(x instanceof Falta ? [x] : x.lista); else setErro((x as Error).message); setIndo(false); navigator.vibrate?.([30, 40, 30]) } }
  // Na ordem em que aparecem na tela, cada um sabendo em que etapa está. Abre a etapa do primeiro.
  function aponta(lista: Falta[]) {
    const ordem = lista.map(f => { const n = f.etapa ?? Number(doCampo(f.campo)?.closest('[data-etapa]')?.getAttribute('data-etapa') ?? NaN); return new Falta(f.campo, f.curto, f.message, n >= 0 ? n : undefined) })
      .sort((a, b) => { const x = doCampo(a.campo), y = doCampo(b.campo); return x && y ? (x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1) : x ? -1 : y ? 1 : 0 })
    if (etapas && ordem[0].etapa != null) setPasso(ordem[0].etapa)
    noEnvio.current = new Map(ordem.map(f => [f.campo, (doCampo(f.campo) as HTMLInputElement | null)?.value ?? '']))
    setFaltas(ordem); setTentativa(t => t + 1)
  }
  // O recado sai quando o campo muda de valor, mesmo preenchido pelo app (cidade sugerida, volta copiada da ida, rota), e quando o campo some da tela
  useEffect(() => { tira(f => { const c = doCampo(f.campo); return !c || (c.matches('input, select, textarea') && (c as HTMLInputElement).value !== noEnvio.current.get(f.campo)) }) })
  useEffect(() => {
    const campos = faltas.flatMap(f => doCampo(f.campo) ?? [])
    campos.forEach(c => c.setAttribute('aria-invalid', 'true'))
    return () => campos.forEach(c => c.removeAttribute('aria-invalid'))
  }, [faltas])
  // Leva a pessoa até o primeiro campo com problema. Quem não sabe mostrar o recado vai para o rodapé.
  useEffect(() => {
    if (!tentativa) return
    const semLugar = faltas.filter(f => !doCampo(f.campo) || !recadoDe(f.campo)), primeiro = faltas.find(f => !semLugar.includes(f))
    if (semLugar.length) { tira(f => semLugar.includes(f)); setErro(semLugar.map(f => f.message).join(' ')) }
    if (!primeiro) return
    doCampo(primeiro.campo)!.focus({ preventScroll: true }); recadoDe(primeiro.campo)!.scrollIntoView({ block: 'center' })
  }, [tentativa])
  // Conteúdo que não é campo (assinatura) mudou: sai o recado dele
  useEffect(() => { tira(f => !doCampo(f.campo)?.matches('input, select, textarea')) }, [alterado])
  const emEtapas = [...new Set(faltas.flatMap(f => etapas && f.etapa != null ? [etapas[f.etapa]] : []))]
  const puxa = (e: PointerEvent) => { if (y0.current != null) r.current!.style.transform = `translateY(${Math.max(0, e.clientY - y0.current.y)}px)` }
  const solta = (e: PointerEvent) => { if (y0.current == null) return; const d = e.clientY - y0.current.y, v = d / Math.max(1, e.timeStamp - y0.current.em); y0.current = null; if (!(d > 110 || (d > 24 && v > .55)) || !tentaFechar()) volta() } // fecha se passou do ponto ou foi um gesto rápido
  // Fora da tela que a abriu: um formulário dentro de outro recarregaria a página ao salvar
  return createPortal(<dialog ref={r} tabIndex={-1} className={classe} onCancel={e => { e.preventDefault(); e.stopPropagation(); tentaFechar() }} onClose={e => { if (e.target === e.currentTarget) some() /* o navegador pode fechar à força no segundo "voltar" */ }} onClick={e => { if (e.target === r.current && !protege) some() }} aria-label={titulo}><form onSubmit={vai} onChange={mudou} onKeyDown={tecla} noValidate>
    <div className="alca" onPointerDown={e => { if (e.pointerType === 'mouse' || (e.target as Element).closest('button')) return; y0.current = { y: e.clientY, em: e.timeStamp }; e.currentTarget.setPointerCapture(e.pointerId) }} onPointerMove={puxa} onPointerUp={solta} onPointerCancel={solta}><h2>{titulo}</h2><button type="button" className="bt" aria-label="Fechar" onClick={tentaFechar}><Icone n="x" /></button></div>
    {etapas && <Seg<number> rotulo="Etapas" v={passo} muda={vaiPara} itens={etapas.map((t, i) => [i, `${i + 1}. ${t}`])} />}
    <Alterado.Provider value={marca}><Errado.Provider value={faltas}><Passo.Provider value={etapas ? passo : null}>{children}</Passo.Provider></Errado.Provider></Alterado.Provider>{enviar || etapas || perguntando ? <div className="pe pilha" style={{ gap: 10 }}>{erro && <p className="erro" role="alert">{erro}</p>}{faltas.length > 1 && <p className="erro" role="alert">{faltas.length} campos para corrigir{emEtapas.length ? `, em ${emEtapas.length > 1 ? emEtapas.slice(0, -1).join(', ') + ' e ' : ''}${emEtapas.at(-1)}` : ''}.</p>}{duvidas.length > 0 && <div className="nota" role="alert"><b>Confira antes de salvar</b>{duvidas.map(a => <p key={a}>{a}</p>)}</div>}{perguntando ? <div className="nota pilha" role="alert" style={{ gap: 10 }}><b>Descartar o que você preencheu?</b><div className="linha"><button type="button" className="bt forte" style={{ flex: 1 }} onClick={() => setPerguntando(false)}>Continuar</button><button type="button" className="bt" style={{ color: 'var(--ruim)' }} onClick={some}>Descartar</button></div></div>
      : <>{(avanca || enviar || passo > 0) && <div className="linha passos">{passo > 0 && antes !== 'principal' && <button key="voltar" type="button" className="bt" onClick={() => vaiPara(passo - 1)}>Voltar</button>}
        {avanca ? <button key="continuar" type="button" className="bt forte" onClick={() => vaiPara(passo + 1)}>Continuar</button> : enviar && <button key="salvar" className="bt forte g">{indo && <span className="gira" />}{indo ? 'Salvando' : duvidas.length ? 'Está certo, salvar' : acao}</button>}</div>}
        {avanca && antes === 'atalho' && enviar && <button key="atalho" className="bt txt">{indo && <span className="gira" />}{duvidas.length ? 'Está certo, salvar' : 'Salvar sem preencher o resto'}</button>}</>}</div> : <div />}</form></dialog>, onde)
}
/** Bloco fechado que só monta o conteúdo ao abrir: um mapa montado escondido pode nascer em branco. */
export function Recolhido({ titulo, aberto = false, children }: { titulo: string; aberto?: boolean; children: ReactNode }) {
  const [ab, setAb] = useState(aberto)
  return <details className="recolhe" open={ab} onToggle={e => setAb(e.currentTarget.open)}><summary>{titulo}</summary>{ab && children}</details>
}
/** Identificadores dos campos, mesmo embrulhados (a cidade, com a lista de sugestões, por exemplo). */
const idsDe = (n: ReactNode): string[] => Children.toArray(n).flatMap(x => { if (!isValidElement(x)) return []; const p = x.props as { id?: string; children?: ReactNode }; return [...(p.id ? [p.id] : []), ...idsDe(p.children)] })
/** i: ícone de explicação. Fica fora do label, para o toque no nome continuar levando ao campo. */
/** Marca de campo obrigatório. Quem não tem a marca pode ficar em branco. */
export const Obr = () => <b className="obr"> *</b>
export const Campo = ({ r, obr, dica, i, children }: { r: string; obr?: boolean; dica?: ReactNode; i?: ReactNode; children: ReactNode }) => {
  const ids = idsDe(children), e = useContext(Errado).find(f => ids.includes(f.campo))
  const c = <label className="campo"><span>{r}{obr && <Obr />}</span>{children}{e && <small className="erro-campo" data-de={e.campo} role="alert">{e.curto}</small>}{dica && <small>{dica}</small>}</label>
  return i ? <div className="com-i">{c}{i}</div> : c
}

/** Formulário simples de textos: valores como string, validação ao salvar. */
export function useForm<T extends Record<string, string>>(ini: T) {
  const [v, setV] = useState(ini)
  const liga = (k: keyof T & string) => ({ id: 'f-' + k, value: v[k], onChange: (e: { target: { value: string } }) => setV(a => ({ ...a, [k]: e.target.value })) })
  const num = (k: keyof T & string, nome: string, min = 0, max = 1e9) => {
    const n = ler(v[k]), br = (x: number) => x.toLocaleString('pt-BR')
    if (!(n >= min && n <= max)) throw new Falta('f-' + k, !v[k].trim() ? 'Preencha este campo.' : isNaN(n) ? 'Digite só números.' : n > max ? `Pode ser no máximo ${br(max)}.` : min > 0 && min < 1 ? 'Precisa ser maior que zero.' : `Precisa ser pelo menos ${br(min)}.`, `Confira o campo "${nome}".`)
    return n
  }
  const opc = (k: keyof T & string, nome: string) => v[k].trim() ? num(k, nome, 0.01) : null
  const txt = (k: keyof T & string, nome: string) => { const t = v[k].trim(); if (!t) throw new Falta('f-' + k, 'Preencha este campo.', `Preencha o campo "${nome}".`); return t }
  return { v, setV, liga, num, opc, txt }
}
export const Num = (p: { id: string; value: string; onChange: (e: any) => void; rs?: boolean; auto?: boolean; placeholder?: string }) => {
  const i = <input id={p.id} value={p.value} onChange={p.onChange} placeholder={p.placeholder} inputMode="decimal" autoComplete="off" autoFocus={p.auto} />
  return p.rs ? <div className="com"><span>R$</span>{i}</div> : i
}

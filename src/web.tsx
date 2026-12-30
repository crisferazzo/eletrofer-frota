import { useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { hoje } from './dados/api'
import { aPagar } from './dominio/custos'
import { situacaoDeposito } from './dominio/deposito'
import { contas } from './dominio/dinheiro'
import { IconeMenu } from './icones3d'
import { Icone, useApp } from './ui'

/* Peças que só existem no computador (960 px ou mais). O celular nunca monta nada deste arquivo. */
const mq = matchMedia('(min-width:960px)')
const ouve = (f: () => void) => { mq.addEventListener('change', f); return () => mq.removeEventListener('change', f) }
export const useLargo = () => useSyncExternalStore(ouve, () => mq.matches)

const MENU: [string, [string, string, string][]][] = [
  ['', [['/', 'Painel', 'painel'], ['/simular', 'Simular', 'simular']]],
  ['Serviços', [['/viagens', 'Fretes', 'rota'], ['/obras', 'Obras', 'obra']]],
  ['Dinheiro', [['/dinheiro', 'A receber', 'dinheiro'], ['/pagar', 'A pagar', 'outros'], ['/gastos', 'Gastos', 'servico'], ['/multas', 'Multas', 'triagem'], ['/acertos', 'Acertos', 'acerto'], ['/previsao', 'Previsão', 'data'], ['/clientes', 'Clientes', 'clientes']]],
  ['Frota', [['/frota', 'Caminhões', 'viagem'], ['/maquinas', 'Máquinas', 'maquina'], ['/motoristas', 'Equipe', 'volante'], ['/depositos', 'Depósitos', 'deposito'], ['/oleo', 'Troca de óleo', 'oleo'], ['/oficinas', 'Oficinas', 'mecanica'], ['/postos', 'Postos', 'combustivel']]],
]
const MENU_ATENDE: typeof MENU = [['', [['/', 'Captar fretes', 'alvo'], ['/acompanhar', 'Acompanhar', 'painel'], ['/clientes', 'Clientes', 'clientes']]], MENU[1], MENU[3]]
// Sem escolha guardada, janela estreita começa com o menu recolhido
const CH = 'frota:menu-curto', lembra = () => { let x: string | null = null; try { x = localStorage.getItem(CH) } catch { /* sem armazenamento */ } return x ? x === '1' : innerWidth < 1180 }

/** Menu lateral com todas as telas. Recolhido, mostra só os ícones. */
export function Lateral() {
  const { d, s } = useApp(), adm = s.papel === 'admin', { pathname } = useLocation(), [curta, setCurta] = useState(lembra)
  useLayoutEffect(() => { scrollTo(0, 0); document.querySelector('.lateral nav [aria-current]')?.scrollIntoView({ block: 'nearest' }) }, [pathname]) // cada tela começa do topo, com o item dela à vista no menu; com chaves, porque scrollTo devolve uma promessa
  const n = useMemo<Record<string, number>>(() => { if (!adm) return {} as Record<string, number>; const h = hoje(); return { '/depositos': d.depositos.filter(x => x.ativo && situacaoDeposito(d, x).baixo).length, '/dinheiro': contas(d, h).filter(x => x.situacao === 'atrasado').length, '/pagar': aPagar(d).filter(l => l.vencimento! < h).length } }, [d, adm])
  const troca = () => { try { localStorage.setItem(CH, curta ? '0' : '1') } catch { /* vale só até fechar */ } setCurta(!curta) }
  const item = ([p, nome, ic]: [string, string, string]) => <Link key={p} to={p} title={curta ? nome : undefined} aria-label={n[p] ? `${nome}, ${n[p]} ${p === '/depositos' ? 'para comprar' : 'em atraso'}` : nome} aria-current={p === pathname ? 'page' : undefined}><IconeMenu n={ic} /><span>{nome}</span>{n[p] > 0 && <b title={`${n[p]} ${p === '/depositos' ? 'para comprar' : 'em atraso'}`}>{n[p]}</b>}</Link>
  return <aside className={'lateral' + (curta ? ' curta' : '')}><img className="marca" src={curta ? './simbolo-claro.svg' : './logo-clara.svg'} alt="Eletrofer" />
    <nav aria-label="Menu">{(adm ? MENU : MENU_ATENDE).map(([g, l]) => <div key={g}>{g && <p>{g}</p>}{l.map(item)}</div>)}</nav>
    <div>{adm && item(['/auditoria', 'Auditoria', 'escudo'])}{adm && item(['/ajustes', 'Ajustes', 'ajustes'])}<button type="button" onClick={troca} aria-expanded={!curta} title={curta ? 'Abrir menu' : undefined}><IconeMenu n={curta ? 'abre' : 'recolhe'} /><span>Recolher menu</span></button></div></aside>
}

export interface Indicador { n: ReactNode; v: ReactNode; s?: ReactNode; ruim?: boolean; bom?: boolean; ir?: () => void }
export const Indicadores = ({ i }: { i: Indicador[] }) => <section className="kpis">{i.map((x, k) => {
  const c = <><span>{x.n}</span><b className="num" style={{ color: x.ruim ? 'var(--ruim)' : x.bom ? 'var(--bom)' : undefined }}>{x.v}</b>{x.s && <small>{x.s}</small>}</>
  return x.ir ? <button type="button" key={k} onClick={x.ir}>{c}</button> : <div key={k}>{c}</div> })}</section>

/** t: título. v: o que aparece. o: valor para ordenar. dir: número, alinhado à direita. c: classe da coluna. */
export interface Coluna<T> { t: string; v: (x: T) => ReactNode; o?: (x: T) => string | number | null | undefined; dir?: boolean; c?: string }
export function Tabela<T>({ nome, cols, xs, id, abrir, linha, pe, notas, vazio, por = 25 }: { nome: string; cols: Coluna<T>[]; xs: T[]; id: (x: T) => string; abrir?: (x: T) => void; linha?: (x: T) => object; pe?: ReactNode[]; notas?: ReactNode; vazio: ReactNode; por?: number }) {
  const [ord, setOrd] = useState<[number, number] | null>(null), [pag, setPag] = useState(0)
  const l = useMemo(() => {
    const f = ord && cols[ord[0]]?.o; if (!f) return xs
    // Sem valor vai sempre para o fim, nas duas direções
    return [...xs].sort((a, b) => { const x = f(a), y = f(b); return x == null || y == null ? +(x == null) - +(y == null) : (typeof x === 'string' ? x.localeCompare(String(y), 'pt-BR') : x - Number(y)) * ord[1] })
  }, [xs, ord]) // eslint-disable-line
  const ult = Math.max(0, Math.ceil(l.length / por) - 1), p = Math.min(pag, ult), cl = (c: Coluna<T>) => [c.dir && 'dir', c.c].filter(Boolean).join(' ') || undefined
  const clica = (k: number) => { setPag(0); setOrd(!ord || ord[0] !== k ? [k, cols[k].dir ? -1 : 1] : [k, -ord[1]]) }
  if (!xs.length) return <p className="vazio">{vazio}</p>
  return <><div className="rola"><table className="tabela" aria-label={nome}><thead><tr>{cols.map((c, k) => <th key={c.t} scope="col" className={cl(c)} aria-sort={ord?.[0] === k ? ord[1] > 0 ? 'ascending' : 'descending' : undefined}>{c.o ? <button type="button" onClick={() => clica(k)}>{c.t}<Icone n={ord?.[0] === k && ord[1] < 0 ? 'cai' : 'sobe'} /></button> : c.t}</th>)}</tr></thead>
    <tbody>{l.slice(p * por, (p + 1) * por).map(x => <tr key={id(x)} {...linha?.(x)} {...(abrir && { tabIndex: 0, className: 'abre', onClick: () => { if (!getSelection()?.toString()) abrir(x) }, onKeyDown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) abrir(x) } })}>{cols.map(c => <td key={c.t} className={cl(c)}>{c.v(x)}</td>)}</tr>)}</tbody>
    {pe && <tfoot><tr>{cols.map((c, k) => <td key={c.t} className={cl(c)}>{pe[k]}</td>)}</tr></tfoot>}</table></div>
    {(notas || ult > 0) && <div className="paginas"><div>{notas}</div>{ult > 0 && <><span>{p * por + 1} a {Math.min(l.length, (p + 1) * por)} de {l.length}</span><button type="button" className="bt" disabled={!p} onClick={() => setPag(p - 1)}>Anterior</button><button type="button" className="bt" disabled={p === ult} onClick={() => setPag(p + 1)}>Próxima</button></>}</div>}</>
}

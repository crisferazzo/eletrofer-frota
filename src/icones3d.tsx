import { useEffect, useId, useSyncExternalStore } from 'react'
import colorido from './icones3d/colorido.webp'
import grafiteC from './icones3d/grafite-claro.webp'
import grafiteE from './icones3d/grafite-escuro.webp'
import laranja from './icones3d/laranja.webp'
import materiais from './icones3d/materiais.webp'
import neutroC from './icones3d/neutro-claro.webp'
import neutroE from './icones3d/neutro-escuro.webp'
import { Icone } from './icones'

/* Estilo dos ícones dos menus e dos botões de gasto, à escolha de cada pessoa. O padrão é o traço.
   Cada estilo 3D é uma imagem com os desenhos de ORDEM lado a lado, para fundo claro e para fundo escuro. */
export type Estilo = 'traco' | 'colorido' | 'materiais' | 'laranja' | 'grafite' | 'neutro'
const FOLHA: Record<Exclude<Estilo, 'traco'>, [claro: string, escuro: string]> = { colorido: [colorido, colorido], materiais: [materiais, materiais], laranja: [laranja, laranja], grafite: [grafiteC, grafiteE], neutro: [neutroC, neutroE] }
export const ESTILOS: [Estilo, string, linhaClara: number, linhaEscura: number][] = [['traco', 'Traço', 0, 0], ['colorido', 'Colorido', 0, 0], ['materiais', 'Materiais', 1, 1], ['laranja', 'Laranja', 2, 2], ['grafite', 'Grafite', 3, 4], ['neutro', 'Neutro', 5, 6]]
export const ORDEM = ['painel', 'rota', 'simular', 'dinheiro', 'outros', 'acerto', 'data', 'clientes', 'viagem', 'volante', 'mecanica', 'combustivel', 'ajustes', 'recolhe', 'pedagio', 'pneus', 'abre', 'servico', 'obra', 'maquina', 'deposito', 'oleo', 'escudo', 'alvo', 'arla', 'alimentacao', 'estacionamento', 'descarga', 'triagem', 'limpeza', 'menu']
const AMOSTRAS = ['viagem', 'dinheiro', 'mecanica', 'combustivel']

export const valido = (x: unknown): Estilo => ESTILOS.some(e => e[0] === x) ? x as Estilo : 'traco'
let atual: Estilo = 'traco', falhou = false
const ouvintes = new Set<() => void>(), avisa = () => ouvintes.forEach(f => f())
const chave = (email: string) => 'frota:icones:' + email.toLowerCase()
const usar = (e: Estilo) => {
  atual = e; falhou = false
  if (e !== 'traco') {
    const raiz = document.documentElement.style, fs = FOLHA[e].map(u => new URL(u, document.baseURI).href);
    ['--i3-claro', '--i3-escuro'].forEach((v, i) => raiz.setProperty(v, `url("${fs[i]}")`))
    // Sem sinal e sem a imagem guardada: volta para o traço em vez de deixar o menu sem ícone
    for (const f of new Set(fs)) { const i = new Image(); i.onerror = () => { if (atual === e && !falhou) { falhou = true; avisa() } }; i.src = f }
  }
  avisa()
}
/** Lê a escolha guardada neste aparelho para quem entrou. */
export const lerEstilo = (email: string) => { let x: string | null = null; try { x = localStorage.getItem(chave(email)) } catch { /* sem armazenamento */ } usar(valido(x)) }
const escolher = (email: string, e: Estilo) => { try { localStorage.setItem(chave(email), e) } catch { /* vale até fechar o app */ } usar(e) }
const ouve = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f) } }
const useEstilo = () => useSyncExternalStore(ouve, () => atual), useVisivel = () => useSyncExternalStore(ouve, () => falhou ? 'traco' : atual)

/** Ícone de menu e de botão de gasto: segue o estilo escolhido. Os demais ícones do app são sempre em traço. */
export function IconeMenu({ n }: { n: string }) {
  const e = useVisivel(), i = ORDEM.indexOf(n === 'lista' ? 'outros' : n)
  return e === 'traco' || i < 0 ? <Icone n={n} /> : <i className="i3" aria-hidden style={{ backgroundSize: ORDEM.length * 100 + '% 100%', backgroundPositionX: i / (ORDEM.length - 1) * 100 + '%' }} />
}
export function EscolheIcones({ email }: { email: string }) {
  const e = useEstilo(), v = useVisivel(), nome = useId()
  useEffect(() => { if (falhou) usar(atual) }, []) // abriu a escolha: tenta de novo
  return <><div className="estilos" role="radiogroup" aria-label="Estilo dos ícones">{ESTILOS.map(([k, t, c, d]) => <label key={k}><input type="radio" name={nome} checked={e === k} onChange={() => escolher(email, k)} />
    <span aria-hidden>{AMOSTRAS.map((a, x) => k === 'traco' ? <Icone key={a} n={a} /> : <i key={a} style={{ '--x': x / 3 * 100 + '%', '--yc': c / 6 * 100 + '%', '--ye': d / 6 * 100 + '%' } as React.CSSProperties} />)}</span><b>{t}</b></label>)}</div>
    {e !== v && <p className="erro" role="alert">Sem sinal para baixar esses ícones. Eles aparecem quando a internet voltar e você abrir o app de novo.</p>}</>
}

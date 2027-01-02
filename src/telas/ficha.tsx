import { useState } from 'react'
import { hoje } from '../dados/api'
import { Info } from '../ajuda'
import { arredonda, fretesDe } from '../dominio/custos'
import type { FormaPagamento, Frete, Pagador, Viagem } from '../dominio/tipos'
import { Campo, Icone, Num, Seg, dt, escreve, ler, nu, rs2, useApp, useForm } from '../ui'
import { Cidade } from '../cidade'
import { escreveTrecho, partesDoTrecho, trechos } from '../dominio/cidades'
import { Acertar, Formas, nomeForma } from './acerto'
import { Escolha, ordena, type Item } from './oficina'

export const peso = (t: number) => t.toLocaleString('pt-BR', { maximumFractionDigits: 3 }) + ' t'

/* Edição: cada frete é uma linha de textos, validada só ao salvar. */
export interface LinhaFrete { id: string; trecho: string; peso: string; valorT: string; valor: string; vale: string; forma: string; recebido: Pagador; visivel: boolean; cliente: Item | null; vence: string; comissao?: string }
export const linhaFrete = (f?: Frete, valor = '', cliente: Item | null = null, vale = ''): LinhaFrete => ({ id: f?.id ?? crypto.randomUUID(), trecho: f?.trecho ?? '', peso: escreve(f?.peso_t), valorT: escreve(f?.valor_t), valor: escreve(f?.valor) || valor, vale: f?.vale_pedagio ? escreve(f.vale_pedagio) : vale, cliente, vence: f?.vencimento ?? '', forma: f?.forma_pagamento ?? '', recebido: f?.recebido_por ?? 'empresa', visivel: f?.visivel_motorista ?? false, comissao: f?.comissao_pct != null ? escreve(f.comissao_pct) : '' })
/** Peso e R$/t preenchidos mandam no total. */
const total = (x: LinhaFrete) => { const p = ler(x.peso), t = ler(x.valorT); return p > 0 && t > 0 ? arredonda(p * t) : null }
/** Com um frete só, o trecho é o da viagem e não precisa ser repetido. Texto livre, de antes, fica como está. */
const textoTrecho = (t: string, auto: [string, string], varios: boolean) => t.trim() && !partesDoTrecho(t) ? t.trim() : varios || t.trim() ? escreveTrecho(auto) : ''
const vazia = (x: LinhaFrete) => ![x.trecho.replace('→', ''), x.peso, x.valorT, x.valor, x.vale].some(t => t.trim())

export function lerFretes(xs: LinhaFrete[], viagem_id: string, origem: string, destino: string): Frete[] {
  const usados = xs.filter(x => !vazia(x)), ts = trechos(usados.map(x => x.trecho), origem, destino)
  return usados.map((x, ordem, todos) => {
    const qual = todos.length > 1 ? ` do frete ${ordem + 1}` : ' do frete'
    const num = (t: string, nome: string, min: number, max: number) => { const n = ler(t); if (!(n >= min && n <= max)) throw new Error(`Confira ${nome}${qual}.`); return n }
    const peso_t = x.peso.trim() ? num(x.peso, 'o peso', .001, 99) : null, valor_t = x.valorT.trim() ? num(x.valorT, 'o valor por tonelada', .01, 1e6) : null
    if (valor_t && !peso_t) throw new Error(`Informe o peso${qual} para usar o valor por tonelada.`)
    return { id: x.id, viagem_id, trecho: textoTrecho(x.trecho, ts[ordem], todos.length > 1) || null, peso_t, valor_t, valor: total(x) ?? num(x.valor, 'o valor', 0, 1e8), vale_pedagio: x.vale.trim() ? num(x.vale, 'o vale-pedágio', 0, 1e6) : 0, forma_pagamento: (x.forma || null) as FormaPagamento | null, recebido_por: x.recebido, visivel_motorista: x.visivel, ordem, cliente_id: x.cliente?.id ?? null, vencimento: x.vence || null, comissao_pct: x.comissao?.trim() ? num(x.comissao, 'a comissão', 0, 50) : null }
  })
}

export function EditorFretes({ xs, muda, origem, destino, motorista }: { xs: LinhaFrete[]; motorista: string; origem: string; destino: string; muda(f: (a: LinhaFrete[]) => LinhaFrete[]): void }) {
  const { d, s } = useApp(), [aberto, setAberto] = useState(xs.length === 1 ? xs[0].id : ''), soma = xs.reduce((s, x) => s + (total(x) ?? (ler(x.valor) || 0)), 0), ts = trechos(xs.map(x => x.trecho), origem, destino), padrao = d.motoristaCustos.find(c => c.motorista_id === motorista)?.comissao_pct ?? 0
  const inclui = () => { const n = linhaFrete(); muda(a => [...a, n]); setAberto(n.id) }
  return <section className="fretes"><div className="linha entre"><h3>Fretes da viagem</h3>{xs.length > 1 && <b className="num">{rs2(soma)}</b>}</div>
    {xs.map((x, i) => {
      const liga = (k: Exclude<keyof LinhaFrete, 'cliente'>) => ({ id: `fr-${k}-${i}`, value: k === 'valor' && total(x) != null ? escreve(total(x)) : String(x[k] ?? ''), onChange: (e: { target: { value: string } }) => muda(a => a.map(y => y.id === x.id ? { ...y, [k]: e.target.value } : y)) })
      const por = (o: Partial<LinhaFrete>) => muda(a => a.map(y => y.id === x.id ? { ...y, ...o } : y)), on = aberto === x.id, livre = !!x.trecho.trim() && !partesDoTrecho(x.trecho), lado = x.trecho ? partesDoTrecho(x.trecho) ?? ['', ''] : ts[i], nomeia = textoTrecho(x.trecho, ts[i], true)
      return <div className="frete" key={x.id}>
        {xs.length > 1 && <button type="button" className="fila via" aria-expanded={on} onClick={() => setAberto(on ? '' : x.id)}><div><h3>{nomeia || `Frete ${i + 1}`}</h3></div><b className="num">{rs2(total(x) ?? (ler(x.valor) || 0))}</b></button>}
        <div className={'dobra' + (on || xs.length === 1 ? ' aberta' : '')}><div className="pilha">
          <Escolha r="Cliente" dica="Buscar ou incluir" itens={ordena(d.clientes)} todos={d.clientes} v={x.cliente} muda={cliente => por({ cliente })} incluir="s" />
          {livre ? <Campo r="Trecho deste frete"><input {...liga('trecho')} /></Campo> : (xs.length > 1 || x.trecho) && <><div className="duas"><Cidade id={`fr-de-${i}`} r="Carrega em" v={lado[0]} muda={a => por({ trecho: `${a} → ${lado[1]}` })} /><Cidade id={`fr-para-${i}`} r="Entrega em" v={lado[1]} muda={b => por({ trecho: `${lado[0]} → ${b}` })} /></div>
            <p className="suave p">Preenchido pelo caminho da viagem. Mude só se este frete for para outra cidade.</p></>}
          <div className="duas"><Campo obr={!!x.valorT.trim()} r="Peso (toneladas)"><Num {...liga('peso')} /></Campo><Campo r="Valor por tonelada"><Num {...liga('valorT')} rs /></Campo>
            <Campo obr r="Valor do frete" dica={total(x) != null ? 'Peso × valor por tonelada.' : 'Ou preencha peso e valor por tonelada.'}><Num {...liga('valor')} rs /></Campo>
            <Campo r="Vale-pedágio" i={<Info k="vale_pedagio" />}><Num {...liga('vale')} rs /></Campo></div>
          <div className="duas"><Campo r="Forma de pagamento"><select {...liga('forma')}><Formas /></select></Campo>{x.recebido === 'empresa' && <Campo r="Vencimento" dica={(n => n != null ? `Vazio: ${n ? `${n} dias depois da chegada` : 'na chegada'}.` : 'Vazio: no dia da chegada.')(d.clientes.find(c => c.id === x.cliente?.id)?.prazo_dias)}><input type="date" {...liga('vence')} /></Campo>}</div>
          <div className="pilha" style={{ gap: 6 }}><span className="rot">Quem recebe do contratante</span><Seg<Pagador> rotulo="Quem recebe do contratante" v={x.recebido} muda={recebido => por({ recebido })} itens={[['empresa', 'Empresa'], ['motorista', 'Motorista']]} /></div>
          {s.papel === 'admin' && <Campo r="Comissão do motorista (%)" i={<Info k="comissao" />} dica={(p => `${x.comissao?.trim() ? '' : `Vazio: ${nu(padrao, padrao % 1 ? 1 : 0)}%, do cadastro. `}${p >= 0 && (total(x) ?? ler(x.valor)) > 0 ? `Dá ${rs2((total(x) ?? ler(x.valor)) * p / 100)}. ` : ''}Ele não vê.`)(x.comissao?.trim() ? ler(x.comissao) : padrao)}><Num {...liga('comissao')} /></Campo>}
          {s.papel === 'admin' && <label className="check"><span>Motorista vê o valor<small className="suave">Desligado, ele vê só o trecho e o peso.</small></span><input type="checkbox" checked={x.visivel} onChange={e => por({ visivel: e.target.checked })} /></label>}
          {xs.length > 1 && <div><button type="button" className="bt" onClick={() => muda(a => a.filter(y => y.id !== x.id))}>Remover este frete</button></div>}
        </div></div></div>
    })}
    <div><button type="button" className="bt" onClick={inclui}><Icone n="mais" />Incluir outro frete</button><p className="suave p" style={{ marginTop: 8 }}>Use quando a viagem leva carga de mais de um cliente ou volta carregada.</p></div></section>
}

/* Consulta: fretes, adiantamentos e acerto dentro do detalhe da viagem. */
export function Ficha({ v }: { v: Viagem }) {
  const { d, api, fazer } = useApp(), fs = fretesDe(d, v.id), ads = d.adiantamentos.filter(a => a.viagem_id === v.id).sort((a, b) => a.data.localeCompare(b.data)), [erro, setErro] = useState(''), [novo, setNovo] = useState(false), [certeza, setCerteza] = useState(''), [indo, setIndo] = useState(false)
  const f = useForm({ valor: '', data: hoje(), forma: '' })
  const vai = async (g: () => Promise<void>) => { if (indo) return; setErro(''); setIndo(true); try { await g() } catch (e) { setErro((e as Error).message) } finally { setIndo(false) } }
  const inclui = () => vai(async () => {
    await fazer(() => api.salvarAdiantamento({ id: crypto.randomUUID(), viagem_id: v.id, data: f.txt('data', 'Data'), valor: f.num('valor', 'Valor do adiantamento', .01), forma_pagamento: (f.v.forma || null) as FormaPagamento | null }), 'Adiantamento incluído')
    f.setV({ valor: '', data: hoje(), forma: '' }); setNovo(false)
  })
  return <>
    {fs.length > 0 && <section><h3>{fs.length > 1 ? `${fs.length} fretes` : 'Frete'}</h3>{fs.map((x, i) => <div className="frete ver" key={x.id}>
      <div className="linha entre" style={{ flexWrap: 'nowrap', alignItems: 'start' }}><div><p>{x.trecho ?? (fs.length > 1 ? `Frete ${i + 1}` : v.carga ?? v.destino)}</p><p className="suave p">{[d.clientes.find(c => c.id === x.cliente_id)?.nome, x.peso_t && `${peso(x.peso_t)}${x.valor_t ? ` × ${rs2(x.valor_t)}` : ''}`, nomeForma(x.forma_pagamento), x.vale_pedagio > 0 && `vale-pedágio ${rs2(x.vale_pedagio)}`, x.comissao_pct != null && `comissão de ${nu(x.comissao_pct, x.comissao_pct % 1 ? 2 : 0)}%`, x.recebido_por === 'motorista' ? 'motorista recebeu' : x.recebido_em ? (x.recebido ?? 0) >= x.valor - .01 ? `recebido em ${dt(x.recebido_em)}` : `recebido ${rs2(x.recebido ?? 0)}` : x.vencimento && `vence em ${dt(x.vencimento)}`].filter(Boolean).join(', ')}</p></div><b className="num">{rs2(x.valor)}</b></div>
      <label className="check p">Motorista vê o valor<input type="checkbox" checked={x.visivel_motorista} disabled={indo} onChange={e => { const ve = e.target.checked; void vai(() => fazer(() => api.mostrarFrete(x.id, ve), ve ? 'Valor liberado ao motorista' : 'Valor oculto do motorista')) }} /></label></div>)}</section>}
    {v.status !== 'cancelada' && <section><div className="linha entre"><h3>Adiantamentos ao motorista</h3>{!novo && <button type="button" className="bt txt" onClick={() => setNovo(true)}>Incluir</button>}</div>
      {ads.map(x => <div className="fila via" key={x.id}><div>{dt(x.data)}<span className="suave p">{x.forma_pagamento && `, ${nomeForma(x.forma_pagamento)}`}</span> <button type="button" className="bt txt" disabled={indo} onClick={() => certeza === x.id ? vai(() => fazer(() => api.excluirAdiantamento(x.id), 'Adiantamento apagado')) : setCerteza(x.id)}>{certeza === x.id ? 'Confirmar' : 'Apagar'}</button></div><span className="num">{rs2(x.valor)}</span></div>)}
      {!ads.length && !novo && <p className="suave p">Nenhum.</p>}
      {novo && <div className="pilha" style={{ marginTop: 10 }} onKeyDown={e => { if (e.key === 'Enter' && (e.target as Element).tagName === 'INPUT') { e.preventDefault(); void inclui() } }}><div className="duas"><Campo obr r="Valor"><Num {...f.liga('valor')} rs auto /></Campo><Campo obr r="Data"><input type="date" {...f.liga('data')} /></Campo></div><Campo r="Forma de pagamento"><select {...f.liga('forma')}><Formas /></select></Campo><div className="linha"><button type="button" className="bt forte" disabled={indo} onClick={inclui}>Incluir adiantamento</button><button type="button" className="bt txt" onClick={() => setNovo(false)}>Cancelar</button></div></div>}</section>}
    {erro && <p className="erro" role="alert">{erro}</p>}
    {(v.status === 'em_andamento' || v.status === 'concluida') && <Acertar v={v} />}
  </>
}

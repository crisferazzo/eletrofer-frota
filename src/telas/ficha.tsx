import { useState } from 'react'
import { hoje } from '../dados/api'
import { acertar, arredonda, fretesDe } from '../dominio/custos'
import { FORMAS, type FormaPagamento, type Frete, type Pagador, type Viagem } from '../dominio/tipos'
import { Campo, Icone, Num, Seg, dt, escreve, ler, nu, rs2, useApp, useForm } from '../ui'

export const nomeForma = (f: FormaPagamento | null) => FORMAS.find(x => x[0] === f)?.[1]
export const peso = (t: number) => t.toLocaleString('pt-BR', { maximumFractionDigits: 3 }) + ' t'
const Formas = () => <><option value="">Não definida</option>{FORMAS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</>

/* Edição: cada frete é uma linha de textos, validada só ao salvar. */
export interface LinhaFrete { id: string; trecho: string; peso: string; valorT: string; valor: string; vale: string; forma: string; recebido: Pagador; visivel: boolean }
export const linhaFrete = (f?: Frete, valor = ''): LinhaFrete => ({ id: f?.id ?? crypto.randomUUID(), trecho: f?.trecho ?? '', peso: escreve(f?.peso_t), valorT: escreve(f?.valor_t), valor: escreve(f?.valor) || valor, vale: f?.vale_pedagio ? escreve(f.vale_pedagio) : '', forma: f?.forma_pagamento ?? '', recebido: f?.recebido_por ?? 'empresa', visivel: f?.visivel_motorista ?? false })
/** Peso e R$/t preenchidos mandam no total. */
const total = (x: LinhaFrete) => { const p = ler(x.peso), t = ler(x.valorT); return p > 0 && t > 0 ? arredonda(p * t) : null }
const vazia = (x: LinhaFrete) => ![x.trecho, x.peso, x.valorT, x.valor, x.vale].some(t => t.trim())

export function lerFretes(xs: LinhaFrete[], viagem_id: string): Frete[] {
  return xs.filter(x => !vazia(x)).map((x, ordem, todos) => {
    const qual = todos.length > 1 ? ` do frete ${ordem + 1}` : ' do frete'
    const num = (t: string, nome: string, min: number, max: number) => { const n = ler(t); if (!(n >= min && n <= max)) throw new Error(`Confira ${nome}${qual}.`); return n }
    const peso_t = x.peso.trim() ? num(x.peso, 'o peso', .001, 99) : null, valor_t = x.valorT.trim() ? num(x.valorT, 'o valor por tonelada', .01, 1e6) : null
    if (valor_t && !peso_t) throw new Error(`Informe o peso${qual} para usar o valor por tonelada.`)
    return { id: x.id, viagem_id, trecho: x.trecho.trim() || null, peso_t, valor_t, valor: total(x) ?? num(x.valor, 'o valor', 0, 1e8), vale_pedagio: x.vale.trim() ? num(x.vale, 'o vale-pedágio', 0, 1e6) : 0, forma_pagamento: (x.forma || null) as FormaPagamento | null, recebido_por: x.recebido, visivel_motorista: x.visivel, ordem }
  })
}

export function EditorFretes({ xs, muda }: { xs: LinhaFrete[]; muda(f: (a: LinhaFrete[]) => LinhaFrete[]): void }) {
  const [aberto, setAberto] = useState(xs.length === 1 ? xs[0].id : ''), soma = xs.reduce((s, x) => s + (total(x) ?? (ler(x.valor) || 0)), 0)
  const inclui = () => { const n = linhaFrete(); muda(a => [...a, n]); setAberto(n.id) }
  return <section className="fretes"><div className="linha entre"><h3>Fretes da viagem</h3>{xs.length > 1 && <b className="num">{rs2(soma)}</b>}</div>
    {xs.map((x, i) => {
      const liga = (k: keyof LinhaFrete) => ({ id: `fr-${k}-${i}`, value: k === 'valor' && total(x) != null ? escreve(total(x)) : String(x[k]), onChange: (e: { target: { value: string } }) => muda(a => a.map(y => y.id === x.id ? { ...y, [k]: e.target.value } : y)) })
      const por = (o: Partial<LinhaFrete>) => muda(a => a.map(y => y.id === x.id ? { ...y, ...o } : y)), on = aberto === x.id
      return <div className="frete" key={x.id}>
        {xs.length > 1 && <button type="button" className="fila via" aria-expanded={on} onClick={() => setAberto(on ? '' : x.id)}><div><h3>{x.trecho || `Frete ${i + 1}`}</h3></div><b className="num">{rs2(total(x) ?? (ler(x.valor) || 0))}</b></button>}
        <div className={'dobra' + (on || xs.length === 1 ? ' aberta' : '')}><div className="pilha">
          <Campo r="Trecho ou carga (opcional)"><input {...liga('trecho')} placeholder="Curitiba → São Paulo" /></Campo>
          <div className="duas"><Campo r="Peso (toneladas)"><Num {...liga('peso')} /></Campo><Campo r="Valor por tonelada"><Num {...liga('valorT')} rs /></Campo>
            <Campo r="Valor do frete" dica={total(x) != null ? 'Peso × valor por tonelada.' : 'Ou preencha peso e valor por tonelada.'}><Num {...liga('valor')} rs /></Campo>
            <Campo r="Vale-pedágio" dica="Não entra na comissão. Abate o pedágio."><Num {...liga('vale')} rs /></Campo></div>
          <Campo r="Forma de pagamento"><select {...liga('forma')}><Formas /></select></Campo>
          <div className="pilha" style={{ gap: 6 }}><span className="rot">Quem recebe do contratante</span><Seg<Pagador> rotulo="Quem recebe do contratante" v={x.recebido} muda={recebido => por({ recebido })} itens={[['empresa', 'Empresa'], ['motorista', 'Motorista']]} /></div>
          <label className="check"><span>Motorista vê o valor<small className="suave">Desligado, ele vê só o trecho e o peso.</small></span><input type="checkbox" checked={x.visivel} onChange={e => por({ visivel: e.target.checked })} /></label>
          {xs.length > 1 && <div><button type="button" className="bt" onClick={() => muda(a => a.filter(y => y.id !== x.id))}>Remover este frete</button></div>}
        </div></div></div>
    })}
    <div><button type="button" className="bt" onClick={inclui}><Icone n="mais" />Incluir outro frete</button></div></section>
}

/* Consulta: fretes, adiantamentos e acerto dentro do detalhe da viagem. */
export function Ficha({ v }: { v: Viagem }) {
  const { d, api, fazer } = useApp(), fs = fretesDe(d, v.id), ads = d.adiantamentos.filter(a => a.viagem_id === v.id).sort((a, b) => a.data.localeCompare(b.data)), [erro, setErro] = useState(''), [novo, setNovo] = useState(false), [certeza, setCerteza] = useState(''), [indo, setIndo] = useState(false)
  const f = useForm({ valor: '', data: hoje(), forma: '' }), a = acertar(v, d)
  const vai = async (g: () => Promise<void>) => { if (indo) return; setErro(''); setIndo(true); try { await g() } catch (e) { setErro((e as Error).message) } finally { setIndo(false) } }
  const inclui = () => vai(async () => {
    await fazer(() => api.salvarAdiantamento({ id: crypto.randomUUID(), viagem_id: v.id, data: f.txt('data', 'Data'), valor: f.num('valor', 'Valor do adiantamento', .01), forma_pagamento: (f.v.forma || null) as FormaPagamento | null }), 'Adiantamento incluído')
    f.setV({ valor: '', data: hoje(), forma: '' }); setNovo(false)
  })
  const L = ({ n, v: x }: { n: string; v: number }) => Math.abs(x) >= .005 ? <tr><td>{n}</td><td className="dir num">{x < 0 ? '−' : ''}{rs2(Math.abs(x))}</td></tr> : null
  return <>
    {fs.length > 0 && <section><h3>{fs.length > 1 ? `${fs.length} fretes` : 'Frete'}</h3>{fs.map((x, i) => <div className="frete ver" key={x.id}>
      <div className="linha entre" style={{ flexWrap: 'nowrap', alignItems: 'start' }}><div><p>{x.trecho ?? (fs.length > 1 ? `Frete ${i + 1}` : v.carga ?? v.destino)}</p><p className="suave p">{[x.peso_t && `${peso(x.peso_t)}${x.valor_t ? ` × ${rs2(x.valor_t)}` : ''}`, nomeForma(x.forma_pagamento), x.vale_pedagio > 0 && `vale-pedágio ${rs2(x.vale_pedagio)}`, x.recebido_por === 'motorista' && 'motorista recebeu'].filter(Boolean).join(', ')}</p></div><b className="num">{rs2(x.valor)}</b></div>
      <label className="check p">Motorista vê o valor<input type="checkbox" checked={x.visivel_motorista} disabled={indo} onChange={e => { const ve = e.target.checked; void vai(() => fazer(() => api.mostrarFrete(x.id, ve), ve ? 'Valor liberado ao motorista' : 'Valor oculto do motorista')) }} /></label></div>)}</section>}
    {v.status !== 'cancelada' && <section><div className="linha entre"><h3>Adiantamentos ao motorista</h3>{!novo && <button type="button" className="bt txt" onClick={() => setNovo(true)}>Incluir</button>}</div>
      {ads.map(x => <div className="fila via" key={x.id}><div>{dt(x.data)}<span className="suave p">{x.forma_pagamento && `, ${nomeForma(x.forma_pagamento)}`}</span> <button type="button" className="bt txt" disabled={indo} onClick={() => certeza === x.id ? vai(() => fazer(() => api.excluirAdiantamento(x.id), 'Adiantamento apagado')) : setCerteza(x.id)}>{certeza === x.id ? 'Confirmar' : 'Apagar'}</button></div><span className="num">{rs2(x.valor)}</span></div>)}
      {!ads.length && !novo && <p className="suave p">Nenhum.</p>}
      {novo && <div className="pilha" style={{ marginTop: 10 }} onKeyDown={e => { if (e.key === 'Enter' && (e.target as Element).tagName === 'INPUT') { e.preventDefault(); void inclui() } }}><div className="duas"><Campo r="Valor"><Num {...f.liga('valor')} rs auto /></Campo><Campo r="Data"><input type="date" {...f.liga('data')} /></Campo></div><Campo r="Forma de pagamento"><select {...f.liga('forma')}><Formas /></select></Campo><div className="linha"><button type="button" className="bt forte" disabled={indo} onClick={inclui}>Incluir adiantamento</button><button type="button" className="bt txt" onClick={() => setNovo(false)}>Cancelar</button></div></div>}</section>}
    {erro && <p className="erro" role="alert">{erro}</p>}
    {(v.status === 'em_andamento' || v.status === 'concluida') && <section><h3>Acerto do motorista{v.status === 'em_andamento' && ', até agora'}</h3><table><tbody>
      <L n={`Comissão, ${nu(a.comissaoPct, a.comissaoPct % 1 ? 1 : 0)}% de ${rs2(a.frete)}`} v={a.comissao} /><L n="Diárias" v={a.diarias} /><L n="Gastos que ele pagou" v={a.gastos} /><L n="Adiantamentos" v={-a.adiantado} /><L n="Fretes que ele recebeu" v={-a.recebido} />
      <tr className="total"><td>{a.saldo > 0 ? 'Pagar ao motorista' : a.saldo < 0 ? 'Motorista devolve' : 'Nada a acertar'}</td><td className="dir num">{rs2(Math.abs(a.saldo))}</td></tr></tbody></table>
      <p className="suave p" style={{ marginTop: 8 }}>Comissão sobre o frete bruto, sem o vale-pedágio.</p></section>}
  </>
}

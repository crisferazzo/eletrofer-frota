import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { T } from '../ajuda'
import { hoje } from '../dados/api'
import { janela, maisDias } from '../dominio/analise'
import { arredonda } from '../dominio/custos'
import { contas } from '../dominio/dinheiro'
import { nomeMaquina } from '../dominio/maquinas'
import { CUSTOS_OBRA, medicoesDe, obrasNoPeriodo, proposta, recebida, resultadoObra, valorItem } from '../dominio/medicao'
import { horas, itensDe, nomeMotivo, trabalhadas } from '../dominio/obras'
import type { Dados, FormaPagamento, ItemMedicao, Medicao, Obra } from '../dominio/tipos'
import { entregar, pdf, zap, type Linha } from '../pdf'
import { Campo, Icone, Janela, junta, Num, dt, dtAno, ler, nu, pct, rs, rs2, useApp, useForm } from '../ui'
import { Formas, nomeForma } from './acerto'
import { formataDoc } from '../dominio/ficha'
import { reais } from '../extenso'
import { Recebe } from './dinheiro'
import { cabecalho } from './ficha-obra'

const maqDoItem = (d: Dados, item: string) => { const i = d.obraItens.find(x => x.id === item); return d.maquinas.find(m => m.id === i?.maquina_id) }
const nomeDoItem = (d: Dados, item: string) => { const m = maqDoItem(d, item); return m ? `${nomeMaquina(m.tipo)} ${m.modelo}` : 'Máquina' }

/** O documento que vai para o cliente. Só o que ele precisa conferir: nada de custo nem de gasto. */
export function pdfMedicao(d: Dados, o: Obra, m: Medicao) {
  const cliente = d.clientes.find(c => c.id === o.cliente_id)?.nome ?? '', cobraEspera = new Set(itensDe(d, o.id).filter(i => i.valores?.cobra_espera).map(i => i.id))
  const dias = d.obraHoras.filter(h => h.medicao_id === m.id).sort((a, b) => a.data.localeCompare(b.data) || a.inicial - b.inicial)
  const l: Linha[] = [{ t: 'titulo', e: `Medição ${m.numero}` }, ...cabecalho(d), { t: 'sub', e: `Feita em ${dtAno(new Date(m.criado_em).toLocaleDateString('sv-SE'))}` }, { t: 'espaco', n: 12 }, ...(cliente ? [{ t: 'texto', e: 'Cliente', d: cliente } as Linha] : []), { t: 'texto', e: 'Obra', d: o.nome }, { t: 'texto', e: 'Local', d: o.local }]
  if (dias.length) l.push({ t: 'texto', e: 'Período', d: `${dtAno(dias[0].data)} a ${dtAno(dias.at(-1)!.data)}` })
  const assinadas = dias.filter(h => d.obraAssinaturas.some(a => a.dia_id === h.id)).length; if (assinadas) l.push({ t: 'texto', e: 'Fichas assinadas', d: assinadas === dias.length ? 'Todos os dias' : `${assinadas} de ${dias.length} dias` })
  for (const i of m.itens) {
    const meus = dias.filter(h => h.obra_maquina_id === i.obra_maquina_id), q = maqDoItem(d, i.obra_maquina_id)
    l.push({ t: 'espaco', n: 8 }, { t: 'risco' }, { t: 'espaco', n: 4 }, { t: 'texto', e: nomeDoItem(d, i.obra_maquina_id) + (q?.identificacao ? `, ${q.identificacao}` : '') })
    for (const h of meus) l.push({ t: 'sub', e: `${dtAno(h.data)}   horímetro ${nu(h.inicial, 1)} a ${nu(h.final!, 1)}${h.parada_horas > 0 ? `   ${horas(h.parada_horas)} parada, ${nomeMotivo(h.parada_motivo).toLowerCase()}${h.parada_motivo === 'espera' && cobraEspera.has(i.obra_maquina_id) ? ' (cobrada)' : ''}` : ''}`, d: horas(trabalhadas(h)) })
    if (meus.length) l.push({ t: 'espaco', n: 6 })
    if (i.horas - i.complemento > .04) l.push({ t: 'texto', e: `${horas(i.horas - i.complemento)} x ${rs2(i.valor_hora)}`, d: rs2(arredonda(arredonda(i.horas * i.valor_hora) - arredonda(i.complemento * i.valor_hora))) })
    if (i.complemento > 0) l.push({ t: 'texto', e: `Complemento do mínimo combinado, ${horas(i.complemento)} x ${rs2(i.valor_hora)}`, d: rs2(arredonda(i.complemento * i.valor_hora)) })
    if (i.transporte > 0) l.push({ t: 'texto', e: 'Transporte da máquina', d: rs2(i.transporte) })
  }
  l.push({ t: 'espaco', n: 8 }, { t: 'risco' }, { t: 'espaco', n: 6 })
  if (m.desconto > 0) l.push({ t: 'texto', e: 'Desconto', d: '- ' + rs2(m.desconto) })
  l.push({ t: 'total', e: 'Total a pagar', d: rs2(m.valor) }, { t: 'espaco', n: 6 }, { t: 'texto', e: 'Vencimento', d: dtAno(m.vencimento) })
  if (m.forma_pagamento) l.push({ t: 'texto', e: 'Forma de pagamento', d: nomeForma(m.forma_pagamento)! })
  if (m.obs) l.push({ t: 'espaco', n: 6 }, { t: 'sub', e: m.obs })
  l.push({ t: 'espaco', n: 18 }, { t: 'assina', e: cliente ? `De acordo, ${cliente}` : 'De acordo' })
  return pdf('ELETROFER', l)
}

/** Para imprimir e assinar à caneta: título de crédito não sai assinado na tela. */
function pdfPromissoria(d: Dados, o: Obra, m: Medicao) {
  const c = d.clientes.find(x => x.id === o.cliente_id), emp = d.parametros.empresa!, v = arredonda(m.valor - m.recebido), longa = (s: string) => new Date(s + 'T12:00').toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })
  const doc = formataDoc(emp.documento), l: Linha[] = [{ t: 'titulo', e: 'Nota promissória' }, { t: 'sub', e: `Nº ${o.numero}-${m.numero}, referente à medição ${m.numero} da obra ${o.nome}` }, { t: 'espaco', n: 14 }, { t: 'texto', e: 'Vencimento', d: longa(m.vencimento) }, { t: 'total', e: 'Valor', d: rs2(v) }, { t: 'espaco', n: 14 },
    { t: 'texto', e: `Em ${longa(m.vencimento)}, pagarei por esta única via de nota promissória a ${emp.nome}, ${doc.length > 14 ? 'CNPJ' : 'CPF'} ${doc}, ou à sua ordem, a quantia de ${reais(v)}, em moeda corrente deste país.` }, { t: 'espaco', n: 10 },
    { t: 'texto', e: 'Pagável em ______________________________________________' }, { t: 'texto', e: 'Por qualquer demora, pagarei juros de _______ % ao mês.' }, { t: 'texto', e: 'Local e data da emissão: ______________________, ____/____/______' }, { t: 'espaco', n: 16 }, { t: 'risco' }, { t: 'espaco', n: 6 },
    { t: 'texto', e: 'Emitente', d: c?.nome ?? '______________________________' }, { t: 'texto', e: 'CPF ou CNPJ', d: c?.documento ? formataDoc(c.documento) : '______________________________' }, { t: 'texto', e: 'Endereço', d: c?.endereco || '______________________________' }, { t: 'espaco', n: 30 }, { t: 'assina', e: 'Assinatura do emitente' }]
  return pdf('ELETROFER', l)
}

function Conta({ d, itens, desconto, total }: { d: Dados; itens: ItemMedicao[]; desconto: number; total: number }) {
  return <table><tbody>{itens.map(i => <tr key={i.obra_maquina_id}><td>{maqDoItem(d, i.obra_maquina_id)?.modelo}<br /><span className="suave p">{[i.horas > 0 && `${horas(i.horas)} a ${rs2(i.valor_hora)}`, i.complemento > 0 && `${horas(i.complemento)} são do mínimo`, i.transporte > 0 && `transporte ${rs(i.transporte)}`].filter(Boolean).join(', ')}</span></td><td className="dir num">{rs2(valorItem(i))}</td></tr>)}
    {desconto > 0 && <tr><td>Desconto</td><td className="dir num">−{rs2(desconto)}</td></tr>}<tr className="total"><td>Total</td><td className="dir num" style={{ fontSize: 19 }}>{rs2(total)}</td></tr></tbody></table>
}

export function FormMedicao({ o, fechar }: { o: Obra; fechar(): void }) {
  const { d, api, fazer } = useApp(), h = hoje(), cliente = d.clientes.find(c => c.id === o.cliente_id), ids = new Set(itensDe(d, o.id).map(i => i.id)), aberto = d.obraHoras.some(x => ids.has(x.obra_maquina_id) && x.final == null)
  const f = useForm({ ate: h, desconto: '', vence: maisDias(h, cliente?.prazo_dias ?? 0), forma: '', obs: '' }), [minimo, setMinimo] = useState(o.status === 'concluida')
  const p = proposta(d, o.id, f.v.ate || h, minimo), falta = minimo ? p.complemento : proposta(d, o.id, f.v.ate || h, true).complemento, desc = Math.max(0, ler(f.v.desconto) || 0), total = arredonda(p.valor - desc), numero = medicoesDe(d, o.id).length + 1
  return <Janela titulo={`Medição ${numero}`} fechar={fechar} acao="Fechar medição" enviar={async () => {
    if (!p.itens.length) throw new Error('Não há nada para medir até esta data.')
    const c = junta({
      desconto: () => f.v.desconto.trim() ? arredonda(f.num('desconto', 'Desconto', 0)) : 0, ate: () => f.txt('ate', 'Dias até'), vence: () => f.txt('vence', 'Vencimento'),
    }), desconto = c.desconto, valor = arredonda(p.valor - desconto)
    if (valor <= 0) throw new Error('A medição precisa ter valor a cobrar. Confira o valor da hora e o desconto.')
    await fazer(() => api.fecharMedicao({ id: crypto.randomUUID(), obra_id: o.id, numero, ate: c.ate, itens: p.itens, desconto, valor, vencimento: c.vence, forma_pagamento: (f.v.forma || null) as FormaPagamento | null, obs: f.v.obs.trim().slice(0, 400) || null, recebido: 0, recebido_em: null, criado_em: new Date().toISOString() }, p.dias), 'Medição fechada. Agora envie o PDF ao cliente')
  }}>
    <p className="suave">{o.nome}{cliente && `, ${cliente.nome}`}</p>
    <Campo obr r="Cobrar os dias até" dica={p.dias.length ? `${p.dias.length} ${p.dias.length === 1 ? 'dia entra' : 'dias entram'} nesta medição.` : 'Nenhum dia novo até esta data.'}><input type="date" max={h} {...f.liga('ate')} /></Campo>
    {aberto && <p className="nota">Há um dia aberto agora. Ele fica para a próxima medição.</p>}
    {falta > 0 && <label className="check">Cobrar {horas(falta)} que faltam do mínimo<input type="checkbox" checked={minimo} onChange={e => setMinimo(e.target.checked)} /></label>}
    {p.itens.length > 0 && <Conta d={d} itens={p.itens} desconto={desc} total={total} />}
    <div className="duas"><Campo obr r="Vencimento"><input type="date" {...f.liga('vence')} /></Campo><Campo r="Forma de pagamento"><select {...f.liga('forma')}><Formas /></select></Campo><Campo r="Desconto (opcional)"><Num {...f.liga('desconto')} rs /></Campo></div>
    <Campo r="Observação para o cliente (opcional)"><input {...f.liga('obs')} maxLength={400} /></Campo>
  </Janela>
}

const Selo = ({ m }: { m: Medicao }) => recebida(m) ? <span className="selo compensou"><Icone n="ok" />Recebida</span> : m.vencimento < hoje() ? <span className="selo prejuizo">Atrasada</span> : <span className="selo neutro">{m.recebido > 0 ? 'Parte recebida' : 'A receber'}</span>
/** Dentro da obra: o que já foi cobrado e o que falta. Só o administrador. */
export function Medicoes({ o }: { o: Obra }) {
  const { d, api, fazer } = useApp(), ms = medicoesDe(d, o.id), falta = proposta(d, o.id, '9999-12-31', true).valor, [desfaz, setDesfaz] = useState<Medicao | null>(null), [nova, setNova] = useState(false), [rec, setRec] = useState<string | null>(null), [certeza, setCerteza] = useState(false), [erro, setErro] = useState('')
  const conta = rec ? contas(d, hoje()).find(c => c.id === rec) : null, cliente = d.clientes.find(c => c.id === o.cliente_id), ultima = ms.at(-1)
  const texto = (m: Medicao) => `Olá${cliente ? `, ${cliente.nome}` : ''}! Segue a medição ${m.numero} da obra ${o.nome}: ${horas(m.itens.reduce((s, i) => s + i.horas, 0))}, total de ${rs2(m.valor)}, com vencimento em ${dtAno(m.vencimento)}. O PDF com os dias e o horímetro vai em seguida.`
  const vai = (g: () => Promise<void>, aviso: string) => { setErro(''); fazer(g, aviso).then(() => setCerteza(false), e => setErro((e as Error).message)) }
  if (o.status === 'planejada' || o.status === 'cancelada') return null
  return <section className="pilha medicoes" style={{ gap: 12 }}><div className="linha entre"><T h={3} k="medicao" t="Medições" />{falta >= .01 && <span className="suave p">Falta medir <b className="num">{rs(falta)}</b></span>}</div>
    {ms.map(m => <div className="estrada" key={m.id}><div className="fila via"><div><h3>Medição {m.numero}</h3><p className="suave p">Dias até {dt(m.ate)}. {recebida(m) ? `Recebida em ${dt(m.recebido_em!)}` : `Vence em ${dt(m.vencimento)}`}{!recebida(m) && m.recebido > 0 && `, entraram ${rs(m.recebido)}`}</p></div><div className="dir"><b className="num" style={{ fontSize: 18 }}>{rs2(m.valor)}</b><p style={{ marginTop: 4 }}><Selo m={m} /></p></div></div>
      <div className="acoes-l livre"><button type="button" className="bt" onClick={() => void entregar(pdfMedicao(d, o, m), `medicao-${m.numero}-obra-${o.numero}.pdf`)}><Icone n="baixar" />PDF</button><a className="bt" href={zap(texto(m), cliente?.telefone)} target="_blank" rel="noreferrer"><Icone n="enviar" />WhatsApp</a>
        {!recebida(m) && <button type="button" className="bt" onClick={() => { const x = d.parametros.empresa; if (!x?.nome || !x.documento) return setErro('Para a promissória, preencha antes o nome e o CNPJ da empresa em Ajustes.'); setErro(''); void entregar(pdfPromissoria(d, o, m), `promissoria-${o.numero}-${m.numero}.pdf`) }}><Icone n="baixar" />Promissória</button>}
        {recebida(m) ? <button type="button" className="bt" onClick={() => setDesfaz(m)}>Desfazer recebimento</button> : <button type="button" className="bt" onClick={() => setRec(m.id)}>Receber</button>}
        {m === ultima && m.recebido === 0 && <button type="button" className="bt" onClick={() => certeza ? vai(() => api.reabrirMedicao(m.id), 'Medição reaberta. Os dias podem ser corrigidos') : setCerteza(true)}>{certeza ? 'Confirmar: reabrir' : 'Reabrir'}</button>}</div></div>)}
    {desfaz && <Janela titulo="Desfazer recebimento" acao="Voltar para a receber" fechar={() => setDesfaz(null)} enviar={() => fazer(() => api.receberMedicao(desfaz.id, 0, null), 'Voltou para a receber')}><p><b>Medição {desfaz.numero}</b>, {rs2(desfaz.recebido)} recebidos</p><p>Tudo o que foi marcado como recebido é zerado, inclusive parcelas, e a data do recebimento se perde.</p></Janela>}
    {!ms.length && <p className="suave p">Nenhuma medição ainda. Ela junta os dias trabalhados e vira um PDF para o cliente.</p>}
    {erro && <p className="erro" role="alert">{erro}</p>}
    {falta >= .01 && <div><button type="button" className="bt forte" onClick={() => setNova(true)}>Fazer medição</button></div>}
    {nova && <FormMedicao o={o} fechar={() => setNova(false)} />}{conta && <Recebe x={conta} fechar={() => setRec(null)} />}</section>
}

const e = (xs: string[]) => new Intl.ListFormat('pt-BR').format(xs)
export function Resultado({ o }: { o: Obra }) {
  const { d } = useApp(), r = resultadoObra(d, o)
  if (!r.receita && !r.total) return null
  return <section className="pilha" style={{ gap: 12 }}><T h={3} k="resultado_obra" t={`Resultado${o.status === 'em_andamento' ? ' até agora' : ''}`} />
    <table><tbody><tr><td>{o.status === 'concluida' ? 'Cobrado do cliente' : 'A cobrar até agora'}</td><td className="dir num">{rs2(r.receita)}</td></tr>{CUSTOS_OBRA.filter(([k]) => r.custos[k] > 0).map(([k, n]) => <tr key={k}><td>{n}{k === 'diesel' && r.dieselEstimado && <span className="suave p">, estimado</span>}</td><td className="dir num">−{rs2(r.custos[k])}</td></tr>)}
      <tr className="total"><td>{r.lucro < 0 ? 'Prejuízo' : 'Lucro'}{r.receita > 0 && <span className="suave p">, margem {pct(r.margem)}</span>}</td><td className="dir num" style={{ fontSize: 19, color: r.lucro < 0 ? 'var(--ruim)' : undefined }}>{rs2(r.lucro)}</td></tr></tbody></table>
    {(r.semReserva.length > 0 || r.semSalario.length > 0) && <p className="nota">O lucro pode estar maior do que é. {[r.semReserva.length > 0 && `Falta a reserva por hora de ${e(r.semReserva)}, no cadastro da máquina`, r.semSalario.length > 0 && `Falta o salário de ${e(r.semSalario)}, em Equipe`].filter(Boolean).join('. ')}.</p>}</section>
}

/** No Painel: os dois serviços lado a lado. Some enquanto a empresa não tiver obras. */
export function PainelObras({ dias, fretes }: { dias: number; fretes: number }) {
  const { d } = useApp(), ir = useNavigate(), x = obrasNoPeriodo(d, janela(hoje(), dias)), total = x.lucro + fretes, cor = (n: number) => ({ color: n < 0 ? 'var(--ruim)' : undefined })
  if (!x.fim.length && !x.rodando.length) return null
  const fila = ({ o, r }: (typeof x.fim)[number]) => <button type="button" className="fila via" key={o.id} onClick={() => ir('/obras?o=' + o.id)}><div><h3>{o.nome}</h3><p className="suave p">{o.status === 'concluida' ? `Terminou ${dt(o.encerrada_em!)}` : 'Em obra, até agora'}, margem {pct(r.margem)}</p></div><b className="num dir" style={{ fontSize: 18, ...cor(r.lucro) }}>{rs(r.lucro)}</b></button>
  return <section className="papel pilha apoio"><div className="linha entre"><T k="painel_obras" t="Fretes e obras" /></div>
    <table><tbody><tr><td>Lucro dos fretes</td><td className="dir num" style={cor(fretes)}>{rs(fretes)}</td></tr><tr><td>Lucro das obras que terminaram</td><td className="dir num" style={cor(x.lucro)}>{rs(x.lucro)}</td></tr><tr className="total"><td>Empresa</td><td className="dir num" style={{ fontSize: 19, ...cor(total) }}>{rs(total)}</td></tr></tbody></table>
    <div>{x.rodando.map(fila)}{x.fim.slice(0, 5).map(fila)}</div></section>
}

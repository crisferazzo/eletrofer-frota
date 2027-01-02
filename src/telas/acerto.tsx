import { useState } from 'react'
import { Info, T } from '../ajuda'
import { hoje } from '../dados/api'
import { acertar, analisarViagem } from '../dominio/custos'
import { FORMAS, type AcertoFechado, type FormaPagamento, type Viagem } from '../dominio/tipos'
import { entregar, pdf, type Linha } from '../pdf'
import { Campo, Icone, Janela, dt, nu, rs2, useApp, useForm } from '../ui'

export const nomeForma = (f: FormaPagamento | null) => FORMAS.find(x => x[0] === f)?.[1]
export const Formas = ({ vazio = 'Não definida' }: { vazio?: string }) => <><option value="">{vazio}</option>{FORMAS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</>
const dia = (s: string) => new Date(s).toLocaleDateString('sv-SE')
const inteira = (s: string) => new Date(s.length > 10 ? s : s + 'T12:00').toLocaleDateString('pt-BR')
type Conta = Pick<AcertoFechado, 'comissao' | 'diarias' | 'gastos' | 'adiantado' | 'recebido' | 'saldo'>

const linhas = (a: Conta): [string, number][] => [['Diárias', a.diarias], ['Gastos que ele pagou', a.gastos], ['Adiantamentos', -a.adiantado], ['Fretes que ele recebeu', -a.recebido]]
const fecho = (s: number, eu: boolean) => s > 0 ? eu ? 'Você recebe' : 'Pagar ao motorista' : s < 0 ? eu ? 'Você devolve' : 'Motorista devolve' : 'Nada a acertar'
/** Do motorista: só o valor final. A comissão é combinada frete a frete e não aparece para ele, nem as parcelas de onde ela sairia por diferença. */
export const ValorAcerto = ({ saldo }: { saldo: number }) => <div className="valor-acerto"><p className="suave">{fecho(saldo, true)}</p><b className="num">{rs2(Math.abs(saldo))}</b></div>
function TabelaAcerto({ a, comissao }: { a: Conta; comissao: string }) {
  return <table><tbody>{[[comissao, a.comissao] as [string, number], ...linhas(a)].filter(l => Math.abs(l[1]) >= .005).map(([n, v]) => <tr key={n}><td>{n}</td><td className="dir num">{v < 0 ? '−' : ''}{rs2(Math.abs(v))}</td></tr>)}
    <tr className="total"><td>{fecho(a.saldo, false)}</td><td className="dir num" style={{ fontSize: 19 }}>{rs2(Math.abs(a.saldo))}</td></tr></tbody></table>
}
export const SeloAcerto = ({ a }: { a: AcertoFechado }) => a.concorda === false ? <span className="selo prejuizo">Não concordou</span> : a.pago_em ? <span className="selo compensou"><Icone n="ok" />{a.saldo < 0 ? 'Quitado' : 'Pago'}</span> : a.concorda ? <span className="selo compensou">Confirmado</span> : <span className="selo limite">Falta confirmar</span>

/** Recibo de uma página, só com o valor final: o motorista recebe uma cópia. */
function useRecibo() {
  const { d } = useApp()
  return (a: AcertoFechado, v: Viagem) => {
    const m = d.motoristas.find(x => x.id === a.motorista_id)?.nome ?? '', placa = d.caminhoes.find(c => c.id === v.caminhao_id)?.placa ?? '', valor = rs2(Math.abs(a.saldo))
    const l: Linha[] = [{ t: 'titulo', e: `Acerto da viagem ${v.numero}` }, { t: 'sub', e: `Fechado em ${inteira(a.fechado_em)}` }, { t: 'espaco', n: 12 },
      { t: 'texto', e: 'Motorista', d: m }, { t: 'texto', e: 'Caminhão', d: placa }, { t: 'texto', e: 'Trajeto', d: `${v.origem} a ${v.destino}` }, { t: 'texto', e: 'Período', d: `${inteira(v.data_saida)} a ${inteira(v.data_chegada ?? v.data_saida)}` },
      { t: 'espaco', n: 8 }, { t: 'risco' }, { t: 'espaco', n: 8 }, { t: 'total', e: a.saldo < 0 ? 'Motorista devolve' : a.saldo > 0 ? 'Motorista recebe' : 'Nada a acertar', d: valor }, { t: 'espaco', n: 14 },
      { t: 'texto', e: a.pago_em ? `${a.saldo < 0 ? 'Quitado' : 'Pago'} em ${inteira(a.pago_em)}${a.forma_pagamento ? `, ${nomeForma(a.forma_pagamento)!.toLowerCase()}` : ''}.` : 'Pagamento ainda não registrado.' },
      ...(a.concorda && a.respondido_em ? [{ t: 'texto', e: `Conferido e confirmado por ${m} no aplicativo, em ${new Date(a.respondido_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.` } as Linha] : [{ t: 'espaco', n: 20 }, { t: 'assina', e: m }] as Linha[])]
    return entregar(pdf('ELETROFER', l), `acerto-viagem-${v.numero}.pdf`)
  }
}
const Recibo = ({ a, v }: { a: AcertoFechado; v: Viagem }) => { const r = useRecibo(); return <button type="button" className="bt" onClick={() => void r(a, v)}><Icone n="baixar" />Recibo PDF</button> }

/** Do administrador: a conta, o fechamento e o pagamento. Aparece na viagem e em Dinheiro, Acertos. */
export function Acertar({ v }: { v: Viagem }) {
  const { d, api, fazer } = useApp(), a = acertar(v, d), x = d.acertos.find(y => y.viagem_id === v.id), f = useForm({ em: hoje(), forma: '' })
  const [erro, setErro] = useState(''), [indo, setIndo] = useState(false), [certeza, setCerteza] = useState(false), [paga, setPaga] = useState(false), [confirma, setConfirma] = useState<'fechar' | 'desfazer' | null>(null)
  const vai = async (g: () => Promise<void>, m: string) => { if (indo) return; setErro(''); setIndo(true); try { await fazer(g, m); setPaga(false); setCerteza(false) } catch (e) { setErro((e as Error).message) } finally { setIndo(false) } }
  const { comissaoPct, ...conta } = a, dias = analisarViagem(v, d).dias, muda = x && Math.abs(x.saldo - a.saldo) >= .01
  return <section className="pilha" style={{ gap: 12 }}><div className="linha entre"><T h={3} k="acerto" t={`Acerto do motorista${v.status === 'em_andamento' ? ', até agora' : ''}`} />{x && <SeloAcerto a={x} />}</div>
    <TabelaAcerto a={x ?? a} comissao={x?.frete != null && !muda ? `Comissão, ${nu(x.comissao_pct!, x.comissao_pct! % 1 ? 2 : 0)}% de ${rs2(x.frete)}` : x ? 'Comissão' : `Comissão, ${nu(comissaoPct, comissaoPct % 1 ? 2 : 0)}% de ${rs2(a.frete)}`} />
    {x?.concorda === false && <p className="nota forte"><b>O motorista não concordou.</b>{x.motivo && ` "${x.motivo}"`} Reabra, corrija e feche de novo.</p>}
    {x && muda && <p className="nota">Algo mudou depois do fechamento. Hoje a conta daria <b>{rs2(Math.abs(a.saldo))}</b> ({fecho(a.saldo, false).toLowerCase()}). Reabra se quiser usar o valor novo.</p>}
    {x && <p className="suave p">Fechado em {dt(dia(x.fechado_em))}.{x.concorda && ` Confirmado por ele em ${dt(dia(x.respondido_em!))}.`}{x.pago_em && ` ${x.saldo < 0 ? 'Quitado' : 'Pago'} em ${dt(x.pago_em)}${x.forma_pagamento ? `, ${nomeForma(x.forma_pagamento)!.toLowerCase()}` : ''}.`}</p>}
    {erro && <p className="erro" role="alert">{erro}</p>}
    {!x && v.status === 'concluida' && dias > v.dias_previstos && a.diarias > 0 && <p className="nota">São <b>{dias} diárias</b>, e a viagem estava prevista para {v.dias_previstos} {v.dias_previstos === 1 ? 'dia' : 'dias'}. As datas vêm do motorista: confira de {dt(v.data_saida)} a {dt(v.data_chegada!)} antes de fechar.</p>}
    {!x && v.status === 'concluida' && <div className="linha" style={{ gap: 4 }}><button type="button" className="bt forte" onClick={() => setConfirma('fechar')}>Fechar acerto</button><Info k="acerto_fechar" /></div>}
    {!x && v.status === 'em_andamento' && <p className="suave p">Dá para fechar quando a viagem terminar.</p>}
    {x && paga && <div className="pilha"><div className="duas"><Campo r="Data"><input type="date" {...f.liga('em')} /></Campo><Campo r="Forma"><select {...f.liga('forma')}><Formas /></select></Campo></div><div className="linha"><button type="button" className="bt forte" disabled={indo} onClick={() => vai(() => api.pagarAcerto(v.id, f.v.em || hoje(), (f.v.forma || null) as FormaPagamento | null), 'Pagamento registrado')}>Registrar</button><button type="button" className="bt txt" onClick={() => setPaga(false)}>Cancelar</button></div></div>}
    {x && !paga && <div className="acoes-l">{x.pago_em ? <button type="button" className="bt" disabled={indo} onClick={() => setConfirma('desfazer')}>Desfazer pagamento</button> : Math.abs(x.saldo) >= .01 && <button type="button" className="bt forte" onClick={() => setPaga(true)}>{x.saldo < 0 ? 'Ele devolveu' : 'Marcar pago'}</button>}<Recibo a={x} v={v} />
      {!x.pago_em && <button type="button" className="bt" disabled={indo} onClick={() => certeza ? vai(() => api.reabrirAcerto(v.id), 'Acerto reaberto') : setCerteza(true)}>{certeza ? 'Confirmar: reabrir' : 'Reabrir'}</button>}</div>}
    {confirma === 'fechar' && <Janela titulo="Fechar acerto" acao="Fechar e enviar ao motorista" fechar={() => setConfirma(null)} enviar={() => fazer(() => api.fecharAcerto({ viagem_id: v.id, motorista_id: v.motorista_id, ...conta, comissao_pct: comissaoPct, fechado_em: new Date().toISOString(), pago_em: null, forma_pagamento: null, respondido_em: null, concorda: null, motivo: null }), 'Acerto fechado e enviado ao motorista')}>
      <p><b>{d.motoristas.find(m => m.id === v.motorista_id)?.nome}</b>, viagem {v.numero} para {v.destino}</p><p>{fecho(a.saldo, false)}: <b className="num">{rs2(Math.abs(a.saldo))}</b></p><p className="suave p">O motorista é avisado e passa a ver este valor. Enquanto não for pago, dá para reabrir.</p></Janela>}
    {confirma === 'desfazer' && x && <Janela titulo="Desfazer pagamento" acao="Desfazer pagamento" fechar={() => setConfirma(null)} enviar={() => fazer(() => api.pagarAcerto(v.id, null, null), 'Pagamento desfeito')}>
      <p><b>{d.motoristas.find(m => m.id === v.motorista_id)?.nome}</b>, {rs2(Math.abs(x.saldo))}</p><p>O acerto volta a ficar sem pagamento, e a data e a forma registradas se perdem.</p></Janela>}
  </section>
}

/** Do motorista: confere, confirma ou diz o que está errado. */
export function MeuAcerto({ a, fechar }: { a: AcertoFechado; fechar(): void }) {
  const { d, api, fazer } = useApp(), v = d.viagens.find(x => x.id === a.viagem_id), [nao, setNao] = useState(false), [motivo, setMotivo] = useState(''), [indo, setIndo] = useState(false), [erro, setErro] = useState('')
  if (!v) return null
  const responde = async (ok: boolean) => { setErro(''); setIndo(true); try { if (!ok && !motivo.trim()) throw new Error('Escreva o que está errado, para o administrador corrigir.'); await fazer(() => api.responderAcerto(a.viagem_id, ok, motivo.trim()), ok ? 'Acerto confirmado' : 'Resposta enviada'); fechar() } catch (e) { setErro((e as Error).message); setIndo(false) } }
  return <Janela titulo={`Acerto: ${v.destino}`} fechar={fechar}><div className="linha entre"><p className="suave">Viagem {v.numero}, {dt(v.data_saida)}{v.data_chegada && ` a ${dt(v.data_chegada)}`}</p><SeloAcerto a={a} /></div>
    <ValorAcerto saldo={a.saldo} /><div className="linha" style={{ gap: 2 }}><p className="suave p">O que entra neste valor</p><Info k="meu_acerto" /></div>
    {a.pago_em && <p>{a.saldo < 0 ? 'Quitado' : 'Pago'} em {dt(a.pago_em)}{a.forma_pagamento && `, ${nomeForma(a.forma_pagamento)!.toLowerCase()}`}.</p>}
    {a.concorda === false && <p className="nota">Você não concordou{a.motivo && <>: "{a.motivo}"</>}. O administrador foi avisado.</p>}
    {erro && <p className="erro" role="alert">{erro}</p>}
    {!a.concorda && (nao ? <div className="pilha"><Campo obr r="O que está errado?"><textarea value={motivo} maxLength={500} autoFocus onChange={e => setMotivo(e.target.value)} placeholder="Ex.: faltou o pedágio de R$ 142" /></Campo><div className="acoes-l"><button type="button" className="bt forte" disabled={indo} onClick={() => responde(false)}>Enviar</button><button type="button" className="bt" onClick={() => setNao(false)}>Voltar</button></div></div>
      : <div className="acoes-l"><button type="button" className="bt forte" disabled={indo} onClick={() => responde(true)}>{indo && <span className="gira" />}Confirmar</button>{a.concorda == null && <button type="button" className="bt" onClick={() => setNao(true)}>Não concordo</button>}</div>)}
    <Recibo a={a} v={v} /></Janela>
}

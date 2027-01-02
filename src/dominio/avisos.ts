import { aPagar, analisarViagem, fretesDe, situacao, ultimoTanque } from './custos'
import { aReceber, estranhos, revisao, vencimentos } from './dinheiro'
import { fechado } from './feriados'
import { dieselDaViagem, precoVale } from './diesel'
import { retornos } from './oficina'
import { diaDe, leituras, nomeDeposito, situacaoDeposito, FOLGA_BOMBA } from './deposito'
import { nomeFormaGasto, nomeTipo } from './gastos'
import { prazosDaMulta } from './multas'
import { mapaOleo } from './oleo'
import { nomeMaquina } from './maquinas'
import { decodifica, onde } from './rota'
import { deQuem, pagarHoje, porForma, SEM_VEICULO } from './pagar'
import { FORMAS, type AcertoFechado, type Dados, type Lancamento, type Papel, type Viagem } from './tipos'

/** Regras e textos de todas as notificações. O servidor e a demonstração usam este mesmo arquivo. */
export type TipoEvento = 'viagem_nova' | 'viagem_alterada' | 'viagem_cancelada' | 'viagem_iniciada' | 'viagem_concluida' | 'gasto' | 'adiantamento' | 'frete_liberado' | 'caminhao' | 'acerto' | 'acerto_pago' | 'acerto_resposta' | 'ligado' | 'deposito_saida' | 'deposito_entrada' | 'acesso_novo'
export interface Evento { id: number; tipo: TipoEvento; ref: string | null; motorista_id: string | null; autor: string | null }
/**
 * para: 'admins', 'atendimento', 'autor' (quem provocou o evento) ou o id do motorista. chave: o mesmo aviso nunca é criado duas vezes.
 * mesmoAutor: chega também a quem provocou. urgente: chega também de madrugada. horas: depois disso perde o sentido e não é mais entregue.
 */
export interface NovoAviso { para: string; chave: string; grupo: string; titulo: string; corpo: string; link: string; urgente: boolean; horas: number; mesmoAutor?: boolean }

export const GRUPOS_AVISO: Record<Papel, [string, string, string][]> = {
  admin: [['viagens', 'Viagens', 'Saída, chegada, atraso e frete não informado'], ['dinheiro', 'Dinheiro', 'O que pagar no dia, prazos de multa, frete não recebido, prejuízo e acertos'], ['oficina', 'Gastos e oficina', 'Conserto, pneus, óleo, revisão e gasto fora do normal'], ['diesel', 'Depósitos de diesel', 'Estoque baixo, compra a fazer e diferença na bomba'], ['documentos', 'Documentos', 'Licenciamento, seguro, IPVA, tacógrafo, CNH e exame'], ['resumo', 'Resumo da semana', 'Toda segunda-feira, às 8h']],
  atendimento: [['captacao', 'Captação de fretes', 'Caminhão voltando vazio ou parado sem carga'], ['viagens', 'Viagens', 'Saída, chegada e atraso'], ['lembretes', 'Lançamentos', 'Motorista há dias sem lançar gastos'], ['documentos', 'Documentos e óleo', 'Vencimentos dos caminhões e motoristas e trocas de óleo']],
  motorista: [['viagens', 'Viagens', 'Nova, alterada, cancelada e lembrete de saída'], ['dinheiro', 'Dinheiro', 'Acerto, adiantamento e frete liberado'], ['diesel', 'Diesel', 'Onde abastecer mais barato antes de o tanque baixar'], ['lembretes', 'Lembretes', 'Lançar gastos, concluir a viagem e encerrar o dia'], ['documentos', 'Documentos', 'Sua CNH e seu exame a vencer']],
}

const DIA = 864e5
const somaDias = (s: string, n: number) => new Date(Date.parse(s) + n * DIA).toISOString().slice(0, 10)
const faltam = (hoje: string, data: string) => Math.round((Date.parse(data) - Date.parse(hoje)) / DIA)
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const dm = (s: string) => `${Number(s.slice(8, 10))} de ${MES[Number(s.slice(5, 7)) - 1]}`
const quando = (n: number) => n <= 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`
const rs = (n: number) => 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const cidade = (s: string) => s.split(',')[0].trim()
const lt = (n: number) => `${Math.round(n).toLocaleString('pt-BR')} litros`
const n1 = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

const ajuda = (d: Dados) => ({
  placa: (id: string) => d.caminhoes.find(c => c.id === id)?.placa ?? 'caminhão',
  nome: (id: string | null) => d.motoristas.find(m => m.id === id)?.nome ?? 'Motorista',
  rota: (v: Viagem) => `${cidade(v.origem)} → ${cidade(v.destino)}`,
})
const aviso = (para: string, grupo: string, chave: string, titulo: string, corpo: string, link: string, o: { urgente?: boolean; horas?: number; mesmoAutor?: boolean } = {}): NovoAviso => ({ para, grupo, chave, titulo, corpo, link, urgente: o.urgente ?? false, horas: o.horas ?? 72, ...(o.mesmoAutor && { mesmoAutor: true }) })

/** O mesmo aviso para quem administra e para quem atende. */
const escritorio = (...a: Parameters<typeof aviso> extends [string, ...infer R] ? R : never) => [aviso('admins', ...a), aviso('atendimento', ...a)]

export { ultimoTanque }

/** Avisos na hora em que algo acontece. */
export function deEvento(e: Evento, d: Dados, hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })): NovoAviso[] {
  const { placa, nome, rota } = ajuda(d), v = d.viagens.find(x => x.id === e.ref), m = e.motorista_id
  switch (e.tipo) {
    case 'ligado': return [aviso('autor', '', `ligado:${e.id}`, 'Notificações ligadas', 'As notificações da frota vão chegar aqui, mesmo com o app fechado.', '/', { urgente: true, horas: 1 })]
    case 'viagem_nova': return v && m ? [aviso(m, 'viagens', `nova:${v.id}:${e.id}`, 'Nova viagem', `${rota(v)}, saída ${dm(v.data_saida)}, ${placa(v.caminhao_id)}.`, '/', { urgente: true })] : []
    case 'viagem_alterada': return v ? [aviso(v.motorista_id, 'viagens', `alterada:${e.id}`, 'Viagem alterada', `Agora: ${rota(v)}, saída ${dm(v.data_saida)}, ${placa(v.caminhao_id)}.`, '/', { urgente: true })] : []
    case 'viagem_cancelada': return v && m ? [aviso(m, 'viagens', `cancelada:${e.id}`, v.status === 'cancelada' ? 'Viagem cancelada' : 'Viagem passou para outro motorista', `${rota(v)}, ${dm(v.data_saida)}, saiu da sua agenda.`, '/', { urgente: true })] : []
    case 'viagem_iniciada': return v ? [...(v.km_vazio > 0 ? [aviso('atendimento', 'captacao', `retorno:${v.id}:0`, `${placa(v.caminhao_id)} vai voltar vazio de ${cidade(v.destino)}`, `São ${v.km_vazio.toLocaleString('pt-BR')} km sem carga, com volta prevista até ${dm(somaDias(v.data_saida, v.dias_previstos - 1))}. Procure um frete de retorno.`, '/captar', { horas: 24 })] : []), ...escritorio('viagens', `inicio:${v.id}`, `${placa(v.caminhao_id)} saiu para ${cidade(v.destino)}`, `${nome(v.motorista_id)} iniciou a viagem ${v.numero}.`, `/viagens?v=${v.id}`), ...doDiesel(v, d, hoje)] : []
    case 'viagem_concluida': {
      if (!v) return []
      const r = analisarViagem(v, d).veredito, ls = d.lancamentos.filter(l => l.viagem_id === v.id), falta = [!ls.some(l => l.tipo === 'combustivel') && 'abastecimento', v.pedagio_previsto > 0 && !ls.some(l => l.tipo === 'pedagio') && 'pedágio'].filter(Boolean)
      return [aviso(v.motorista_id, 'lembretes', `confira:${v.id}`, falta.length ? `Faltou lançar ${falta.join(' e ')}?` : 'Lançou todos os gastos?', `Viagem para ${cidade(v.destino)}, ${ls.length} ${ls.length === 1 ? 'gasto lançado' : 'gastos lançados'}. Inclua o que faltar antes do acerto: pedágio, alimentação, descarga, estacionamento.`, '/', { urgente: true, horas: 24, mesmoAutor: true }),
        aviso('admins', r === 'prejuizo' ? 'dinheiro' : 'viagens', `fim:${v.id}`, `Viagem ${v.numero}: ${r === 'prejuizo' ? 'o frete não pagou os custos' : r === 'limite' ? 'ficou no limite' : r ? 'compensou' : 'falta informar o frete'}`, `${nome(v.motorista_id)}, ${rota(v)}. Toque para ver a conta.`, `/viagens?v=${v.id}`),
        aviso('atendimento', 'viagens', `fim:${v.id}`, `${placa(v.caminhao_id)} voltou de ${cidade(v.destino)}`, `${nome(v.motorista_id)} concluiu a viagem ${v.numero}.`, `/viagens?v=${v.id}`)]
    }
    case 'adiantamento': {
      const a = d.adiantamentos.find(x => x.id === e.ref), va = a && d.viagens.find(x => x.id === a.viagem_id), f = FORMAS.find(x => x[0] === a?.forma_pagamento)?.[1]
      return a && va ? [aviso(va.motorista_id, 'dinheiro', `adiant:${a.id}`, 'Adiantamento registrado', `${rs(a.valor)}${f ? ` em ${f.toLowerCase()}` : ''}, viagem para ${cidade(va.destino)}.`, '/', { urgente: true })] : []
    }
    case 'frete_liberado': {
      const f = d.fretes.find(x => x.id === e.ref), vf = f && d.viagens.find(x => x.id === f.viagem_id)
      return f?.visivel_motorista && vf ? [aviso(vf.motorista_id, 'dinheiro', `frete:${f.id}`, 'Valor do frete liberado', `${f.trecho ?? rota(vf)}. Toque para ver.`, '/')] : []
    }
    case 'caminhao': {
      const a = d.atribuicoes.find(x => x.id === e.ref && !x.fim), c = a && d.caminhoes.find(x => x.id === a.caminhao_id)
      return a && c ? [aviso(a.motorista_id, 'viagens', `cam:${a.id}`, `Você agora dirige o ${c.placa}`, `${c.modelo}. Lance os gastos dele pelo app.`, '/', { urgente: true })] : []
    }
    case 'acerto': case 'acerto_pago': case 'acerto_resposta': {
      const a = d.acertos.find(x => x.viagem_id === e.ref)
      return a && v ? doAcerto(e, a, v, nome(a.motorista_id)) : []
    }
    case 'acesso_novo': return m ? [aviso('admins', 'viagens', `acesso:${e.id}`, `${nome(m)} agora entra no app`, 'O acesso foi liberado pelo escritório. Confira o e-mail no cadastro.', '/motoristas')] : []
    case 'deposito_saida': case 'deposito_entrada': return doTanque(e, d, hoje)
    case 'gasto': {
      const l = d.lancamentos.find(x => x.id === e.ref)
      const vl = l && d.viagens.find(x => x.id === l.viagem_id && x.status === 'em_andamento')
      return l ? [...doGasto(l, d, hoje), ...(vl && l.km != null ? doDiesel(vl, d, hoje) : [])] : []
    }
  }
  return []
}

function doAcerto(e: Evento, a: AcertoFechado, v: Viagem, nome: string): NovoAviso[] {
  const conta = a.saldo > 0 ? `Você recebe ${rs(a.saldo)}` : a.saldo < 0 ? `Você devolve ${rs(-a.saldo)}` : 'Nada a pagar nem a receber'
  if (e.tipo === 'acerto') return [aviso(a.motorista_id, 'dinheiro', `acerto:${v.id}:${e.id}`, `Acerto da viagem para ${cidade(v.destino)}`, `${conta}. Confira e confirme no app.`, '/gastos?acerto=' + v.id, { urgente: true })]
  if (e.tipo === 'acerto_pago') return [aviso(a.motorista_id, 'dinheiro', `acertopago:${v.id}:${e.id}`, a.saldo > 0 ? 'Acerto pago' : 'Acerto quitado', `${rs(Math.abs(a.saldo))}, viagem para ${cidade(v.destino)}.`, '/gastos?acerto=' + v.id, { urgente: true })]
  return a.concorda == null ? [] : [aviso('admins', 'dinheiro', `acertoresp:${v.id}:${e.id}`, a.concorda ? `${nome} confirmou o acerto` : `${nome} não concordou com o acerto`, `Viagem ${v.numero}, ${cidade(v.destino)}.${a.motivo ? ` "${a.motivo}"` : ''}`, `/acertos?v=${v.id}`)]
}
const l2 = (n: number) => rs(n) + ' por litro'
/** Avisa enquanto ainda dá para escolher o posto. Um aviso por abastecimento: só volta depois do próximo, ou se chegar à reserva. */
function doDiesel(v: Viagem, d: Dados, hoje: string): NovoAviso[] {
  const p = dieselDaViagem(d, v, hoje)
  if (typeof p === 'string' || p.nivel === 'ok') return []
  const ult = d.lancamentos.filter(l => l.caminhao_id === v.caminhao_id && l.tipo === 'combustivel').sort((a, b) => (b.km ?? 0) - (a.km ?? 0))[0]?.id ?? '0', critico = p.nivel === 'critico', m = p.melhor, km = Math.round(m?.km ?? 0)
  const titulo = critico ? 'Diesel perto da reserva' : m?.preco ? `Abasteça no ${m.nome}, ${km ? `daqui a ${km} km` : 'logo à frente'}` : 'O diesel não dá para a viagem toda'
  const corpo = m?.preco ? `${l2(m.preco)}, o mais barato até onde o diesel chega. Coloque perto de ${p.por} litros.` : critico ? m ? `Abasteça no próximo posto: ${m.nome}, daqui a ${km} km.` : 'Abasteça no próximo posto.' : `Ainda leva uns ${Math.floor(p.alcance / 10) * 10} km com folga. Abasteça antes disso.${p.lista.length ? ' Veja os postos no mapa do app.' : ''}`
  return [aviso(v.motorista_id, 'diesel', `diesel:${v.id}:${ult}:${critico ? 1 : 0}`, titulo, corpo, '/', { urgente: true, horas: 10, mesmoAutor: true })]
}
/** Pagou caro com posto mais barato na mesma rota. Só quando a diferença pesa. */
function pagouCaro(l: Lancamento, d: Dados, hoje: string, placa: string): NovoAviso[] {
  const r = d.rotas.find(x => x.viagem_id === l.viagem_id), preco = l.litros ? l.valor / l.litros : 0
  if (l.tipo !== 'combustivel' || l.deposito_id || !r || !preco) return []
  const ps = decodifica(r.linha), b = d.postos.filter(p => p.ativo && p.id !== l.posto_id && p.lat != null && precoVale(p, hoje) != null && onde(ps, [+p.lat, +p.lon!]).foraKm <= 3).sort((x, y) => x.preco! - y.preco!)[0]
  const dif = b ? preco - b.preco! : 0
  return dif >= .15 && dif * l.litros! >= 60 ? [aviso('admins', 'oficina', `caro:${l.id}`, `${placa} abasteceu a ${rs(preco)}`, `No ${b.nome}, na mesma rota, a frota pagou ${rs(b.preco!)}. Diferença de ${rs(dif * l.litros!)} neste abastecimento.`, '/postos')] : []
}
function doGasto(l: Lancamento, d: Dados, hoje: string): NovoAviso[] {
  const { placa, nome } = ajuda(d), r: NovoAviso[] = [], p = l.caminhao_id ? placa(l.caminhao_id) : SEM_VEICULO, por = l.motorista_id ? `por ${nome(l.motorista_id)}` : 'pelo escritório', link = l.viagem_id ? `/viagens?v=${l.viagem_id}` : l.caminhao_id ? '/' : `/pagar?g=${l.id}`
  const servico = d.servicos.find(s => s.id === l.servico_id)?.nome, quem = d.prestadores.find(x => x.id === l.prestador_id)?.nome
  const volta = l.servico_id ? retornos(d).find(x => x.para.id === l.id) : undefined
  if (volta) r.push(aviso('admins', 'oficina', `gasto:${l.id}`, `${p}: ${servico}, de novo após ${volta.dias} dia${volta.dias === 1 ? '' : 's'}`, `O conserto anterior foi feito por ${d.prestadores.find(x => x.id === volta.de.prestador_id)?.nome ?? 'outra oficina'}. Novo gasto de ${rs(l.valor)}.`, '/oficinas'))
  // Diesel e pedágio são rotina de toda viagem: avisar cada um seria ruído
  else if (l.tipo === 'mecanica' || l.tipo === 'pneus' || l.tipo === 'outros' || l.valor >= 500 && l.tipo !== 'combustivel' && l.tipo !== 'pedagio') r.push(aviso('admins', 'oficina', `gasto:${l.id}`, `${p}: ${servico ?? nomeTipo(l.tipo)}, ${rs(l.valor)}`, `Lançado ${por}${quem ? `, feito por ${quem}` : ''}${l.descricao ? `. ${l.descricao}` : ''}.`, link))
  const kml = ultimoTanque(l, d), normal = d.caminhoes.find(c => c.id === l.caminhao_id)?.consumo_kml
  if (kml && normal && kml < normal * .8) r.push(aviso('admins', 'oficina', `consumo:${l.id}`, `${p} gastou mais diesel que o normal`, `Fez ${n1(kml)} km/l no último tanque. O esperado é ${n1(normal)}.`, link))
  const esquisito = estranhos(l, d)
  if (esquisito.length) r.push(aviso('admins', 'oficina', `estranho:${l.id}`, `${p}: confira este gasto de ${rs(l.valor)}`, `${nomeTipo(l.tipo)}, lançado ${por}. ${esquisito.join('. ')}.`, `/pagar?g=${l.id}`))
  r.push(...pagouCaro(l, d, hoje, p))
  // Só quando é este gasto que vira a conta, para não repetir a cada lançamento
  const v = d.viagens.find(x => x.id === l.viagem_id)
  if (v && analisarViagem(v, d).veredito === 'prejuizo' && analisarViagem(v, { ...d, lancamentos: d.lancamentos.filter(x => x.id !== l.id) }).veredito !== 'prejuizo')
    r.push(aviso('admins', 'dinheiro', `prejuizo:${v.id}`, `Viagem ${v.numero} entrou no prejuízo`, `${p} para ${cidade(v.destino)}: os custos passaram do frete.`, link))
  return r
}

const veiculo = (d: Dados, m: { caminhao_id: string | null; maquina_id: string | null }) => { const q = d.maquinas.find(x => x.id === m.maquina_id); return d.caminhoes.find(c => c.id === m.caminhao_id)?.placa ?? (q ? `${nomeMaquina(q.tipo)} ${q.identificacao ?? q.modelo}` : 'Veículo') }
/** Depósito: estoque no mínimo, bomba que não bate, mais litros que o tanque leva e entrada sem valor. */
function doTanque(e: Evento, d: Dados, hoje: string): NovoAviso[] {
  const m = d.movimentos.find(x => x.id === e.ref), x = d.depositos.find(y => y.id === m?.deposito_id), r: NovoAviso[] = []
  if (!m || !x) return r
  const s = situacaoDeposito(d, x, Date.parse(hoje) + DIA), quem = m.motorista_id ? `por ${ajuda(d).nome(m.motorista_id)}` : 'pelo escritório'
  if (m.tipo === 'entrada') return d.compras.some(c => c.movimento_id === m.id) ? [] : [aviso('admins', 'diesel', `entrada:${m.id}`, `Chegaram ${lt(m.litros)} no ${nomeDeposito(x)}`, 'Informe o valor da compra, para o custo do litro ficar certo.', `/depositos?m=${m.id}`, { mesmoAutor: true })]
  const l = leituras(d, x).find(y => y.m.id === m.id)
  if (l && Math.abs(l.falta) > FOLGA_BOMBA) r.push(aviso('admins', 'diesel', `bomba:${m.id}`, l.falta > 0 ? `${n1(l.falta)} litros sem registro no ${x.nome}` : `A bomba do ${x.nome} não confere`, `${veiculo(d, m)}, ${quem}: a bomba deveria marcar ${n1(l.esperado)} e foi anotado ${n1(Number(m.bomba))}. Confira se faltou lançar algum abastecimento.`, `/depositos?m=${m.id}`, { urgente: true }))
  const cap = d.caminhoes.find(c => c.id === m.caminhao_id)?.tanque_litros
  if (cap && m.litros > cap * 1.03) r.push(aviso('admins', 'diesel', `excesso:${m.id}`, `${veiculo(d, m)}: ${lt(m.litros)} no ${x.nome}`, `O tanque leva ${lt(cap)}. Lançado ${quem}.`, `/depositos?m=${m.id}`))
  if (s.baixo) { const ult = d.movimentos.filter(y => y.deposito_id === x.id && y.tipo === 'entrada').sort((a, b) => b.em.localeCompare(a.em))[0]?.id ?? '0'; r.push(aviso('admins', 'diesel', `tanque:${x.id}:${ult}`, `Compre diesel para o ${nomeDeposito(x)}`, textoTanque(s, x.minimo_litros), '/depositos', { urgente: true })) }
  const k = d.lancamentos.find(y => y.id === 'dep:' + m.id)
  if (k) r.push(...doGasto(k, d, hoje))
  return r
}
const textoTanque = (s: ReturnType<typeof situacaoDeposito>, minimo: number) => `Restam ${lt(Math.max(0, s.saldo ?? 0))}${s.baixo ? `, e o mínimo é ${lt(minimo)}` : s.dias != null ? `. No ritmo atual, chega ao mínimo ${quando(s.dias)}` : ''}.${s.mediaDia ? ` Saem ${lt(s.mediaDia)} por dia.` : ''}${s.cabe ? ` Cabem mais ${lt(s.cabe)}.` : ''}`

/** Às 18h: quem está na estrada e não lançou nada hoje, e o operador com o dia aberto. */
export function daTarde(d: Dados, hoje: string): NovoAviso[] {
  const r: NovoAviso[] = [], { placa } = ajuda(d), o = { horas: 5 }
  for (const v of d.viagens) if (v.status === 'em_andamento' && v.data_saida <= hoje && !d.lancamentos.some(l => l.viagem_id === v.id && (l.data === hoje || (l.criado_em && diaDe(l.criado_em) === hoje))))
    r.push(aviso(v.motorista_id, 'lembretes', `tarde:${v.id}:${hoje}`, 'Gastou algo hoje? Lance agora', `Viagem para ${cidade(v.destino)}, ${placa(v.caminhao_id)}: diesel, pedágio, alimentação, estacionamento, descarga. Leva um minuto.`, '/', o))
  for (const h of d.obraHoras) if (h.final == null && h.data <= hoje) {
    const i = d.obraItens.find(x => x.id === h.obra_maquina_id), ob = d.obras.find(x => x.id === i?.obra_id)
    if (ob) r.push(aviso(h.motorista_id, 'lembretes', `dia:${h.id}:${hoje}`, 'Encerre o dia da máquina', `Obra ${ob.nome}: digite o horímetro e lance os gastos de hoje.`, '/obra', o))
  }
  return r
}

/**
 * Na hora que o administrador escolheu: o que pagar hoje, por forma de pagamento. Antes de fim de semana e feriado, já inclui o que vence neles.
 * Só com conta atrasada, avisa em dia útil. Sem nada a pagar, não incomoda.
 */
export function doPagamento(d: Dados, hoje: string): NovoAviso[] {
  const r = pagarHoje(d, hoje), n = r.itens.length, util = !fechado(hoje, d.feriados ?? [])
  if (!r.deHoje.length && !r.nasFolgas.length && !(util && r.atrasadas.length)) return []
  const contas = (k: number) => k === 1 ? '1 conta' : `${k} contas`, soma = (xs: typeof r.itens) => rs(xs.reduce((s, x) => s + x.valor, 0))
  const formas = porForma(r.itens).map(x => `${x.forma === 'cheque' ? x.n === 1 ? 'Cheque a compensar' : 'Cheques a compensar' : x.nome}: ${rs(x.total)}${x.n > 1 ? ` (${x.n})` : ''}`)
  const dias = [...new Set(r.nasFolgas.map(x => x.data))].map(x => `${dm(x)}, ${r.folgas.find(f => f.data === x)!.motivo}`)
  const corpo = [formas.slice(0, 5).join('\n') + (formas.length > 5 ? `\ne mais ${formas.length - 5}` : ''), dias.length && `Inclui ${soma(r.nasFolgas)} que vence em ${dias.slice(0, 3).join('; ')}${dias.length > 3 ? ' e nos dias seguintes' : ''}.`, r.atrasadas.length && `${contas(r.atrasadas.length)} em atraso: ${soma(r.atrasadas)}.`].filter(Boolean).join('\n')
  return [aviso('admins', 'dinheiro', `pagar:${hoje}`, `Pagar hoje: ${rs(r.total)} em ${contas(n)}`, corpo, '/pagar?hoje=1', { horas: 12 })]
}

/** Avisos do dia, às 8h. As etapas (30, 7, 3 dias, hoje) entram na chave: um dia sem rodar não perde nem repete nenhuma. */
export function doDia(d: Dados, hoje: string): NovoAviso[] {
  const { placa, nome, rota } = ajuda(d), r: NovoAviso[] = [], hora = { horas: 20 }
  // Cada item por sua conta: um dado estranho perde só o próprio aviso, nunca os da frota toda
  const cada = <T,>(xs: () => T[], f: (x: T) => void) => { try { for (const x of xs()) try { f(x) } catch (e) { console.error('aviso do dia', String(e)) } } catch (e) { console.error('avisos do dia', String(e)) } }
  const etapa = (n: number, ...xs: number[]) => xs.find(x => n <= x)

  cada(() => aPagar(d), l => {
    const n = faltam(hoje, l.vencimento!), e = n < 0 ? -1 : n === 0 ? null : etapa(n, 3) // no dia, quem avisa é o relatório do que pagar
    if (n >= -30 && e != null) r.push(aviso('admins', 'dinheiro', `conta:${l.id}:${l.vencimento}:${e}`, n < 0 ? `Conta venceu em ${dm(l.vencimento!)}` : `Conta vence ${quando(n)}`, `${rs(l.valor)}, ${l.descricao || nomeTipo(l.tipo)}${l.deposito_id ? '' : `, ${deQuem(d, l)}`}${l.forma ? `, ${nomeFormaGasto(l.forma)!.toLowerCase()}` : ''}. ${n < 0 ? 'Se já pagou, marque como paga.' : ''}`.trim(), '/pagar', hora))
  })
  // Multa: 10 e 3 dias antes, no último dia e logo depois que o prazo acaba
  cada(() => (d.multas ?? []).flatMap(m => prazosDaMulta(m).map(p => ({ m, p }))), ({ m, p }) => {
    const n = faltam(hoje, p.ate), e = n < 0 ? -1 : etapa(n, 0, 3, 10), ind = p.k === 'indicar'
    if (p.feito || n < -5 || e == null) return
    r.push(aviso('admins', 'dinheiro', `multa:${m.id}:${p.k}:${p.ate}:${e}`, `${placa(m.caminhao_id)}: ${n < 0 ? `o prazo ${ind ? 'para indicar o motorista' : 'da defesa'} da multa acabou` : `${ind ? 'indique o motorista' : 'defesa'} da multa ${n === 0 ? 'até hoje' : `até ${dm(p.ate)}`}`}`,
      `${m.descricao}, em ${dm(m.data)}. ${n < 0 ? 'Se já fez, marque no app.' : ind ? `Sem a indicação, se o caminhão está no CNPJ da empresa, vem outra multa com o dobro do valor${m.valor ? `: ${rs(m.valor * 2)}` : ''}.` : 'Depois dessa data, a defesa não é mais aceita.'}`, `/multas?m=${m.id}`, hora))
  })
  // Frete combinado e não recebido: no dia seguinte e depois de 7, 15 e 30 dias
  cada(() => aReceber(d, hoje).filter(x => x.situacao === 'atrasado'), x => {
    const n = -faltam(hoje, x.vence), e = [30, 15, 7, 1].find(y => n >= y)
    if (n <= 90 && e) r.push(aviso('admins', 'dinheiro', `receber:${x.f.id}:${x.vence}:${e}`, `Frete não recebido: ${rs(x.aberto)}`, `${x.cliente?.nome ?? `Viagem ${x.v.numero}, ${cidade(x.v.destino)}`}. Venceu em ${dm(x.vence)}${n > 1 ? `, há ${n} dias` : ''}.`, '/dinheiro', hora))
  })
  cada(() => d.caminhoes.filter(c => c.ativo), c => {
    const x = revisao(d, c)
    if (x && x.faltam <= 1000) r.push(aviso('admins', 'oficina', `revisao:${c.id}:${x.proxima}:${x.faltam <= 0 ? 0 : 1000}`, x.faltam <= 0 ? `${c.placa} passou da revisão` : `${c.placa}: revisão em ${x.faltam.toLocaleString('pt-BR')} km`, `Prevista para ${x.proxima.toLocaleString('pt-BR')} km.`, '/frota'))
  })
  cada(() => mapaOleo(d), ({ v, l }) => { for (const x of l) if (x.situacao === 'perto' || x.situacao === 'passou') {
    const un = v.c ? 'km' : 'horas', passou = x.situacao === 'passou', nomeV = v.c ? v.c.placa : `${nomeMaquina(v.m!.tipo)} ${v.m!.identificacao ?? v.m!.modelo}`, a = [`oleo:${(v.c ?? v.m!).id}:${x.oleo}:${x.proxima}:${passou ? 0 : 1}`, passou ? `${nomeV} passou da troca: ${x.nome.toLowerCase()}` : `${nomeV}: ${x.nome.toLowerCase()} em ${x.faltam!.toLocaleString('pt-BR')} ${un}`, `Troca prevista com ${x.proxima!.toLocaleString('pt-BR')} ${un}. A última foi com ${x.ultima!.toLocaleString('pt-BR')}.`, '/oleo'] as const
    r.push(aviso('admins', 'oficina', ...a), aviso('atendimento', 'documentos', ...a))
  } })
  // Depósito baixo repete todo dia até o diesel chegar
  cada(() => d.depositos.filter(x => x.ativo), x => { const s = situacaoDeposito(d, x, Date.parse(hoje) + DIA / 2); if (s.comprar) r.push(aviso('admins', 'diesel', `tanque:${x.id}:${hoje}`, s.baixo ? `Compre diesel para o ${nomeDeposito(x)}` : `${nomeDeposito(x)}: programe a compra de diesel`, textoTanque(s, x.minimo_litros), '/depositos', hora)) })
  // Captação: caminhão perto de voltar vazio e caminhão parado
  cada(() => d.caminhoes.filter(c => c.ativo), c => {
    const vs = d.viagens.filter(v => v.caminhao_id === c.id && v.status !== 'cancelada'), prox = vs.some(v => v.status === 'planejada'), roda = vs.find(v => v.status === 'em_andamento')
    if (roda && roda.km_vazio > 0 && !prox) { const volta = somaDias(roda.data_saida, roda.dias_previstos - 1), n = faltam(hoje, volta); if (n === 1 || (n === 0 && roda.dias_previstos > 1)) r.push(aviso('atendimento', 'captacao', `retorno:${roda.id}:${volta}`, `${c.placa} volta ${quando(n)}, sem próxima carga`, `Está em ${cidade(roda.destino)}, com ${nome(roda.motorista_id)}. Procure um frete.`, '/captar', hora)) }
    if (roda || prox) return
    const ult = vs.map(v => v.data_chegada ?? '').sort().at(-1), n = ult ? -faltam(hoje, ult) : 0
    if (n >= 2 && n <= 60) r.push(aviso('atendimento', 'captacao', `parado:${c.id}:${ult}:${Math.floor((n - 2) / 3)}`, `${c.placa} está parado há ${n} dias`, 'Sem viagem programada. Procure um frete para ele.', '/captar', hora))
  })
  cada(() => d.financiamentos, f => {
    const s = situacao(f, somaDias(hoje, -1)), n = s.proximo ? faltam(hoje, s.proximo) : 99, e = n > 0 ? etapa(n, 3) : null
    if (e != null) r.push(aviso('admins', 'dinheiro', `parcela:${f.caminhao_id}:${s.proximo}:${e}`, `Parcela do ${placa(f.caminhao_id)} vence ${quando(n)}`, `Parcela ${s.pagas + 1} de ${s.total}.`, '/frota', hora))
  })
  cada(() => vencimentos(d), x => {
    const n = faltam(hoje, x.data), e = n < 0 ? -1 : etapa(n, 7, 30), t = n < 0 ? 'venceu' : `vence ${quando(n)}`
    if (e == null) return
    r.push(aviso('admins', 'documentos', `${x.k}:${x.data}:${e}`, x.motorista ? `${x.nome} de ${x.de} ${t}` : `${x.nome} do ${x.de} ${t}`, `Validade: ${dm(x.data)} de ${x.data.slice(0, 4)}.`, x.motorista ? '/motoristas' : '/frota'))
    r.push(aviso('atendimento', 'documentos', `${x.k}:${x.data}:${e}`, `${x.nome} ${x.motorista ? 'de' : 'do'} ${x.de} ${t}`, `Validade: ${dm(x.data)} de ${x.data.slice(0, 4)}.`, x.motorista ? '/motoristas' : '/frota'))
    if (x.motorista) r.push(aviso(x.motorista, 'documentos', `${x.k}:${x.data}:${e}`, `${x.nome === 'CNH' ? 'Sua CNH' : 'Seu exame toxicológico'} ${t}`, 'Renove e avise o administrador para atualizar o cadastro.', '/'))
  })
  cada(() => d.viagens, v => {
    if (v.status === 'planejada') {
      const n = faltam(hoje, v.data_saida)
      if (n === 0 || n === 1) r.push(aviso(v.motorista_id, 'viagens', `saida:${v.id}:${v.data_saida}:${n}`, `Viagem ${quando(n)}: ${cidade(v.destino)}`, `${placa(v.caminhao_id)}, saindo de ${cidade(v.origem)}. Ao sair, registre o km do painel.`, '/', hora), ...(d.viagens.some(x => x.caminhao_id === v.caminhao_id && x.status === 'em_andamento') ? [] : doDiesel(v, d, hoje)))
      if (n < 0) {
        r.push(aviso(v.motorista_id, 'lembretes', `naosaiu:${v.id}:${v.data_saida}`, `Já saiu para ${cidade(v.destino)}?`, 'Inicie a viagem no app com o km do painel.', '/', hora))
        r.push(...escritorio('viagens', `naosaiu:${v.id}:${v.data_saida}`, `Viagem ${v.numero} ainda não saiu`, `${rota(v)}, prevista para ${dm(v.data_saida)}, com ${nome(v.motorista_id)}.`, `/viagens?v=${v.id}`))
      }
    } else if (v.status === 'em_andamento') {
      const passou = -faltam(hoje, somaDias(v.data_saida, v.dias_previstos - 1))
      if (passou > 0) {
        r.push(aviso(v.motorista_id, 'lembretes', `prazo:${v.id}`, `Já voltou de ${cidade(v.destino)}?`, 'Conclua a viagem com o km do painel.', '/', hora))
        r.push(...escritorio('viagens', `prazo:${v.id}`, `Viagem ${v.numero} passou do prazo`, `${placa(v.caminhao_id)} para ${cidade(v.destino)}, com ${nome(v.motorista_id)}. Deveria ter voltado em ${dm(somaDias(v.data_saida, v.dias_previstos - 1))}.`, `/viagens?v=${v.id}`))
      } else {
        const ult = d.lancamentos.filter(l => l.viagem_id === v.id).reduce((a, l) => l.data > a ? l.data : a, v.data_saida), n = -faltam(hoje, ult)
        if (n >= 2) r.push(aviso(v.motorista_id, 'lembretes', `lancar:${v.id}:${ult}:${Math.floor(n / 2)}`, 'Algum gasto para lançar?', `Nada lançado há ${n} dias na viagem para ${cidade(v.destino)}.`, '/', hora))
        if (n >= 3) r.push(aviso('atendimento', 'lembretes', `semgasto:${v.id}:${ult}:${Math.floor(n / 3)}`, `${nome(v.motorista_id)} não lança gastos há ${n} dias`, `${placa(v.caminhao_id)}, viagem para ${cidade(v.destino)}. Fale com quem está dirigindo.`, `/viagens?v=${v.id}`, hora))
      }
    } else if (v.status === 'concluida' && v.data_chegada && v.data_chegada < hoje && faltam(hoje, v.data_chegada) >= -30 && !fretesDe(d, v.id).length)
      r.push(aviso('admins', 'viagens', `semfrete:${v.id}`, `Falta o frete da viagem ${v.numero}`, `${rota(v)}, concluída em ${dm(v.data_chegada)}. Sem ele, não dá para saber se compensou.`, `/viagens?v=${v.id}`))
  })
  if (new Date(hoje).getUTCDay() === 1) cada(() => [0], () => {
    const vs = d.viagens.filter(v => v.status === 'concluida' && v.data_chegada && v.data_chegada < hoje && v.data_chegada >= somaDias(hoje, -7)).map(v => analisarViagem(v, d).veredito)
    const q = (x: string | null) => vs.filter(y => y === x).length
    const partes = [[q('compensou'), 'compensou', 'compensaram'], [q('limite'), 'ficou no limite', 'ficaram no limite'], [q('prejuizo'), 'deu prejuízo', 'deram prejuízo'], [q(null), 'está sem frete', 'estão sem frete']] as const
    if (vs.length) r.push(aviso('admins', 'resumo', `semana:${hoje}`, `Semana passada: ${vs.length} ${vs.length === 1 ? 'viagem concluída' : 'viagens concluídas'}`, partes.filter(p => p[0]).map(p => `${p[0]} ${p[0] === 1 ? p[1] : p[2]}`).join(', ') + '.', '/'))
  })
  return r
}

/** Vários avisos de uma vez viram uma notificação só no celular. */
export const juntar = (xs: { titulo: string; corpo: string; link: string; acao?: string | null }[]): { titulo: string; corpo: string; link: string; acao?: string | null } => xs.length === 1 ? xs[0]
  : { titulo: `${xs.length} notificações da frota`, corpo: xs.slice(0, 5).map(x => x.titulo).join('\n') + (xs.length > 5 ? `\ne mais ${xs.length - 5}` : ''), link: '/?avisos=1' }

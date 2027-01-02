import { analisarViagem, arredonda } from './custos'
import { todosGastos } from './pagar'
import type { Dados, Lancamento, Multa } from './tipos'

export const TIPOS_MULTA = [['transito', 'Trânsito'], ['nic', 'Por não indicar o motorista'], ['transporte', 'ANTT (transporte)']] as const
/** Quanto se paga: pelo SNE, abrindo mão da defesa; até o vencimento; ou o valor cheio (CTB, art. 284). A ANTT tem regra própria. */
export const DESCONTOS = [['sne', '40% de desconto (SNE)', .6], ['prazo', '20% de desconto', .8], ['cheio', 'Sem desconto', 1]] as const
export const comDesconto = (valor: number, k: string) => arredonda(valor * (DESCONTOS.find(x => x[0] === k)?.[2] ?? 1))

const dia = (s: string, n: number) => new Date(Date.parse(s) + n * 864e5).toISOString().slice(0, 10)
/** A lei dá 30 dias para indicar e, no mínimo, 30 para a defesa. É só a sugestão: vale a data impressa na notificação. */
export const prazoSugerido = (expedida: string) => dia(expedida, 30)
/** Expedida mais de 30 dias depois da infração: a autuação pode ser arquivada (CTB, art. 281). Só a de trânsito. */
export const expedidaTarde = (m: Pick<Multa, 'tipo' | 'data' | 'expedida_em'>) => m.tipo === 'transito' && !!m.expedida_em && m.expedida_em > dia(m.data, 30)

export interface PrazoMulta { k: 'indicar' | 'defesa'; nome: string; ate: string; feito: Multa['defesa'] }
/** Prazos que ainda valem: depois da cobrança ou do cancelamento, nenhum. Na multa por não indicar e na da ANTT não há motorista a indicar. */
export function prazosDaMulta(m: Multa): PrazoMulta[] {
  if (m.cancelada_em || m.lancamento_id) return []
  return [...(m.tipo === 'transito' && m.indicar_ate ? [{ k: 'indicar' as const, nome: 'Indicar o motorista', ate: m.indicar_ate, feito: m.indicacao }] : []), ...(m.defesa_ate ? [{ k: 'defesa' as const, nome: 'Apresentar defesa', ate: m.defesa_ate, feito: m.defesa }] : [])].sort((a, b) => a.ate.localeCompare(b.ate))
}
export const proximoPrazo = (m: Multa, hoje: string) => prazosDaMulta(m).find(p => !p.feito && p.ate >= hoje)

/** Quem dirigia o caminhão no dia: pela viagem ou, sem viagem, por quem cuida dele. Com duas viagens no mesmo dia, a pessoa escolhe. */
export function quemDirigia(d: Pick<Dados, 'viagens' | 'atribuicoes'>, caminhao: string, data: string) {
  if (!caminhao || !data) return { viagens: [], viagem: null, motorista: null }
  const viagens = d.viagens.filter(v => v.caminhao_id === caminhao && (v.status === 'em_andamento' || v.status === 'concluida') && v.data_saida <= data && (v.data_chegada ? v.data_chegada >= data : v.status === 'em_andamento')).sort((a, b) => b.data_saida.localeCompare(a.data_saida))
  if (viagens.length) return { viagens, viagem: viagens.length === 1 ? viagens[0].id : null, motorista: viagens.every(v => v.motorista_id === viagens[0].motorista_id) ? viagens[0].motorista_id : null }
  const donos = d.atribuicoes.filter(a => a.caminhao_id === caminhao && a.inicio.slice(0, 10) <= data && (!a.fim || a.fim.slice(0, 10) >= data))
  return { viagens, viagem: null, motorista: donos.length === 1 ? donos[0].motorista_id : null }
}

export type SituacaoMulta = 'prazo' | 'cobranca' | 'pagar' | 'paga' | 'cancelada'
/** Uma linha da tela. Sem m: multa lançada só como gasto. Sem l: a cobrança ainda não chegou. valor: o que se paga ou, antes da cobrança, o valor cheio. */
export interface LinhaMulta { id: string; m?: Multa; l?: Lancamento; data: string; descricao: string; caminhao_id: string | null; maquina_id?: string | null; motorista_id: string | null; valor: number | null; situacao: SituacaoMulta }
export function linhasDeMulta(d: Dados, hoje: string): LinhaMulta[] {
  const contas = new Map(todosGastos(d).filter(l => l.tipo === 'multa').map(l => [l.id, l]))
  const ms = d.multas.map((m): LinhaMulta => {
    // A conta pode ter mudado de tipo na correção: vale a ligação, não o tipo. Fora dos dados carregados, só conta antiga e já paga.
    const l = m.lancamento_id ? d.lancamentos.find(x => x.id === m.lancamento_id) : undefined; if (l) contas.delete(l.id)
    return { id: m.id, m, l, data: m.data, descricao: m.descricao, caminhao_id: m.caminhao_id, motorista_id: m.motorista_id, valor: l ? Number(l.valor) : m.valor == null ? null : Number(m.valor), situacao: m.cancelada_em ? 'cancelada' : m.lancamento_id ? l?.vencimento && !l.pago_em ? 'pagar' : 'paga' : proximoPrazo(m, hoje) ? 'prazo' : 'cobranca' }
  })
  const soltas = [...contas.values()].map((l): LinhaMulta => ({ id: 'conta:' + l.id, l, data: l.data, descricao: l.descricao || 'Multa', caminhao_id: l.caminhao_id, maquina_id: l.maquina_id, motorista_id: l.motorista_id, valor: Number(l.valor), situacao: l.vencimento && !l.pago_em ? 'pagar' : 'paga' }))
  return [...ms, ...soltas].sort((a, b) => b.data.localeCompare(a.data))
}

export interface PesoMultas { n: number; total: number; /** Lucro das viagens do período se não houvesse multa. */ semMultas: number; /** Parte desse lucro que as multas levam. Nulo quando não havia lucro. */ parte: number | null }
/** Quanto as multas tiraram do lucro das viagens concluídas desde a data. Sem caminhão, da frota toda. */
export function pesoDasMultas(d: Dados, linhas: LinhaMulta[], desde: string, caminhao?: string): PesoMultas {
  const xs = linhas.filter(x => x.situacao !== 'cancelada' && x.data >= desde && x.caminhao_id && (!caminhao || x.caminhao_id === caminhao)), total = arredonda(xs.reduce((s, x) => s + (x.valor ?? 0), 0))
  const vs = d.viagens.filter(v => v.status === 'concluida' && v.data_saida >= desde && (!caminhao || v.caminhao_id === caminhao)).map(v => ({ v, a: analisarViagem(v, d) })).filter(x => x.a.frete != null)
  const jaContadas = d.lancamentos.filter(l => l.tipo === 'multa' && l.viagem_id && vs.some(x => x.v.id === l.viagem_id)).reduce((s, l) => s + Number(l.valor), 0)
  const semMultas = arredonda(vs.reduce((s, x) => s + x.a.lucro, 0) + jaContadas)
  return { n: xs.length, total, semMultas, parte: semMultas > 0 ? total / semMultas : null }
}
/** Total por pessoa, da maior para a menor. Nulo: ninguém identificado. */
export function multasPorMotorista(linhas: LinhaMulta[], desde: string) {
  const r = new Map<string | null, { motorista: string | null; n: number; total: number }>()
  for (const x of linhas) if (x.situacao !== 'cancelada' && x.data >= desde) { const y = r.get(x.motorista_id) ?? { motorista: x.motorista_id, n: 0, total: 0 }; y.n++; y.total = arredonda(y.total + (x.valor ?? 0)); r.set(x.motorista_id, y) }
  return [...r.values()].sort((a, b) => +!a.motorista - +!b.motorista || b.total - a.total)
}

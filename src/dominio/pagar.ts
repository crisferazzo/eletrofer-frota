import { maisDias } from './analise'
import { aPagar, arredonda, situacao, somaMeses } from './custos'
import { compraComoGasto, comprasAPagar } from './deposito'
import { folgas, type Folga } from './feriados'
import { nomeTipo } from './gastos'
import { nomeMaquina } from './maquinas'
import { FORMAS_GASTO, type Dados, type FormaGasto, type GastoObra, type Lancamento } from './tipos'

/** A máquina do gasto: direto nela ou pela obra. */
export const maquinaDo = (d: Pick<Dados, 'obraItens' | 'maquinas'>, g: Pick<GastoObra, 'maquina_id' | 'obra_maquina_id'>) => d.maquinas.find(m => m.id === (g.maquina_id ?? d.obraItens.find(i => i.id === g.obra_maquina_id)?.maquina_id))
/** Gasto de máquina no formato dos outros, para as telas de gasto e de contas. */
export const comoGasto = (d: Dados, g: GastoObra): Lancamento => ({ id: 'obra:' + g.id, caminhao_id: '', maquina_id: maquinaDo(d, g)?.id ?? null, motorista_id: g.motorista_id, viagem_id: null, tipo: g.tipo, data: g.data, valor: Number(g.valor), litros: g.litros, km: null, tanque_cheio: false, descricao: g.descricao, comprovante: g.comprovante, pago_por: g.pago_por, vencimento: g.vencimento ?? null, pago_em: g.pago_em, forma: g.forma, dados_pagamento: g.dados_pagamento, criado_em: g.criado_em, oleos: g.oleos, pendente: g.pendente, ...(g.deposito_id && { deposito_id: g.deposito_id }) })
export const maquinasAPagar = (d: Dados, pagas = false) => d.obraGastos.filter(g => g.vencimento && g.pago_por === 'empresa' && !!g.pago_em === pagas).map(g => comoGasto(d, g))
export const SEM_VEICULO = 'Sem caminhão ou máquina'
/** O escritório lançou sem saber de quem é: fica fora do custo de cada caminhão e máquina até alguém ligar. */
export const semVeiculo = (l: Pick<Lancamento, 'caminhao_id'>) => l.caminhao_id === null
/** Placa, máquina ou depósito: de quem é a conta. */
export function deQuem(d: Dados, l: Pick<Lancamento, 'caminhao_id' | 'maquina_id' | 'deposito_id'>): string {
  if (l.caminhao_id === null) return SEM_VEICULO
  const m = d.maquinas.find(x => x.id === l.maquina_id)
  return d.caminhoes.find(c => c.id === l.caminhao_id)?.placa ?? (m ? `${nomeMaquina(m.tipo)} ${m.identificacao ?? m.modelo}` : l.deposito_id ? 'Depósito' : 'Máquina')
}
/** A conta pelo id, paga ou não: 'compra:…' é diesel do depósito, 'obra:…' é gasto de máquina. */
export const contaDe = (d: Dados, id: string): Lancamento | undefined => id.startsWith('compra:') ? d.compras.filter(c => 'compra:' + c.movimento_id === id).flatMap(c => compraComoGasto(d, c))[0]
  : id.startsWith('obra:') ? d.obraGastos.filter(g => 'obra:' + g.id === id).map(g => comoGasto(d, g))[0] : d.lancamentos.find(l => l.id === id)
/** Tudo o que foi lançado como gasto, do mais novo ao mais antigo. O diesel tirado do depósito fica de fora: o gasto foi a compra dele. */
export const todosGastos = (d: Dados): Lancamento[] => [...d.lancamentos.filter(l => !l.deposito_id), ...d.obraGastos.filter(g => !g.deposito_id && Number(g.valor) > 0).map(g => comoGasto(d, g)), ...d.compras.flatMap(c => compraComoGasto(d, c))].sort((a, b) => b.data.localeCompare(a.data))
export const contasPagas = (d: Dados, desde: string) => [...d.lancamentos.filter(l => l.pago_em), ...maquinasAPagar(d, true), ...comprasAPagar(d, true)].filter(l => l.pago_em! >= desde).sort((a, b) => b.pago_em!.localeCompare(a.pago_em!))

/** Uma linha do relatório "a pagar". l: a conta, quando dá para marcar como paga. Parcela de financiamento o app dá como paga no vencimento. */
export interface APagar { id: string; data: string; valor: number; nome: string; sub: string; forma: FormaGasto | 'parcela' | null; dados: string | null; l?: Lancamento; /** Sem caminhão nem máquina. */ solto?: boolean }
/** Tudo que vence de uma data a outra. Sem "de", entram também as contas atrasadas. */
export function vencendo(d: Dados, hoje: string, de: string | null, ate: string): APagar[] {
  const cs = aPagar(d).filter(l => (!de || l.vencimento! >= de) && l.vencimento! <= ate).map((l): APagar => ({ id: l.id, data: l.vencimento!, valor: Number(l.valor), nome: l.descricao || nomeTipo(l.tipo), sub: l.id.startsWith('compra:') ? 'Compra de diesel' : `${nomeTipo(l.tipo)}, ${semVeiculo(l) ? SEM_VEICULO.toLowerCase() : deQuem(d, l)}`, forma: l.forma ?? null, dados: l.dados_pagamento ?? null, l, solto: semVeiculo(l) }))
  const inicio = !de || de < hoje ? hoje : de, ps = d.financiamentos.flatMap((f): APagar[] => {
    const s = situacao(f, maisDias(inicio, -1)), r: APagar[] = []
    for (let i = 0; i < s.restantes && s.proximo && somaMeses(s.proximo, i) <= ate; i++) r.push({ id: `parcela:${f.caminhao_id}:${s.pagas + i}`, data: somaMeses(s.proximo, i), valor: arredonda(s.parcela), nome: `Parcela ${s.pagas + i + 1} de ${s.total}`, sub: `Financiamento, ${deQuem(d, f)}`, forma: 'parcela', dados: null })
    return r
  })
  return [...cs, ...ps].sort((a, b) => a.data.localeCompare(b.data) || b.valor - a.valor)
}
export const nomeFormaPagar = (f: APagar['forma']) => f === 'parcela' ? 'Financiamento' : FORMAS_GASTO.find(x => x[0] === f)?.[1] ?? 'Sem forma'
export const total = (xs: { valor: number }[]) => arredonda(xs.reduce((s, x) => s + x.valor, 0))
/** Total de cada forma, da maior para a menor. O que está sem forma vai no fim: falta completar. */
export function porForma(xs: APagar[]) {
  const m = new Map<APagar['forma'], APagar[]>()
  for (const x of xs) m.set(x.forma, [...(m.get(x.forma) ?? []), x])
  return [...m].map(([forma, itens]) => ({ forma, nome: nomeFormaPagar(forma), itens, n: itens.length, total: total(itens) })).sort((a, b) => +!a.forma - +!b.forma || b.total - a.total)
}
/**
 * O que precisa ser resolvido hoje: as contas de hoje, as atrasadas e as que vencem nos dias sem expediente que vêm a seguir.
 * Na sexta-feira entram as de sábado e domingo; na véspera de um feriado, as do feriado.
 */
export interface Relatorio { ate: string; folgas: Folga[]; itens: APagar[]; atrasadas: APagar[]; deHoje: APagar[]; nasFolgas: APagar[]; total: number }
export function pagarHoje(d: Dados, hoje: string): Relatorio {
  const fs = folgas(hoje, d.feriados ?? []), ate = fs.at(-1)?.data ?? hoje, itens = vencendo(d, hoje, null, ate)
  return { ate, folgas: fs, itens, atrasadas: itens.filter(x => x.data < hoje), deHoje: itens.filter(x => x.data === hoje), nasFolgas: itens.filter(x => x.data > hoje), total: total(itens) }
}

/** Planilha para o banco ou o contador: ponto e vírgula e vírgula decimal, como o Excel daqui abre. */
export function planilha(xs: APagar[]): string {
  // Texto que começa como fórmula ganha um apóstrofo: a descrição vem de quem digitou
  const c = (s: string) => `"${(/^[=+\-@\t]/.test(s) ? "'" : '') + s.replaceAll('"', '""').replace(/[\r\n]+/g, ' ')}"`, dia = (s: string) => s.split('-').reverse().join('/')
  return '\ufeff' + [['Vencimento', 'Forma', 'Conta', 'De quem é', 'Dados do pagamento', 'Valor'].join(';'), ...xs.map(x => [dia(x.data), c(nomeFormaPagar(x.forma)), c(x.nome), c(x.sub), c(x.dados ?? ''), x.valor.toFixed(2).replace('.', ',')].join(';')), ['', '', '', '', 'Total', total(xs).toFixed(2).replace('.', ',')].join(';')].join('\r\n') + '\r\n'
}

import { arredonda, mensalDe, type Veredito } from './custos'
import type { CustoObra } from './medicao'
import type { Maquina, MotoristaCustos, Parametros } from './tipos'

/** Uma obra que ainda não existe, com a mesma conta do resultado das obras de verdade. */
export interface EntradaObra { maquina: Maquina; operador: MotoristaCustos; reserva: number; parametros: Parametros; horas: number; dias: number; valorHora: number; minimo: number; transporte: number; custoTransporte: number; outros: number; dieselCliente: boolean }
export interface SimulacaoObra { cobradas: number; receita: number; custos: Record<CustoObra | 'transporte', number>; total: number; lucro: number; margem: number; horaMinima: number; horaAlvo: number; veredito: Veredito | null; faltaConsumo: boolean; faltaReserva: boolean }
export function simularObra(e: EntradaObra): SimulacaoObra {
  const p = e.parametros, cobradas = Math.max(e.horas, e.minimo), receita = arredonda(cobradas * e.valorHora + e.transporte), alvo = p.margem_alvo_pct / 100
  const custos = {
    diesel: e.dieselCliente ? 0 : arredonda(e.horas * Number(e.maquina.consumo_lh ?? 0) * p.preco_diesel),
    operador: arredonda(e.dias * (mensalDe(e.operador) * 12 / p.dias_operacao_ano + e.operador.diaria) + e.horas * Number(e.operador.valor_hora ?? 0)),
    desgaste: arredonda(e.horas * e.reserva), transporte: e.custoTransporte, outros: e.outros }
  const total = arredonda(Object.values(custos).reduce((s, x) => s + x, 0)), lucro = arredonda(receita - total), margem = receita ? lucro / receita : 0
  // O transporte cobrado já paga uma parte: a hora só precisa cobrir o resto
  const hora = (alvoReceita: number) => cobradas ? Math.max(0, arredonda((alvoReceita - e.transporte) / cobradas)) : 0
  return { cobradas, receita, custos, total, lucro, margem, horaMinima: hora(total), horaAlvo: hora(total / (1 - alvo)), veredito: !e.valorHora || !cobradas ? null : lucro < 0 ? 'prejuizo' : margem < alvo ? 'limite' : 'compensou', faltaConsumo: !e.dieselCliente && !e.maquina.consumo_lh, faltaReserva: !e.reserva }
}

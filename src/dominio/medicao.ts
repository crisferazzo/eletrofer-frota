import { arredonda, mensalDe, semCustoMotorista } from './custos'
import { DESPESAS } from './gastos'
import { contaItem, itensDe, trabalhadas } from './obras'
import type { Dados, ItemMedicao, Medicao, Obra } from './tipos'

/* Medição é a cobrança da obra: junta os dias trabalhados que ainda não foram cobrados. */
const soma = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0), uma = (n: number) => Math.round(n * 10) / 10
export const medicoesDe = (d: Pick<Dados, 'medicoes'>, obra: string) => d.medicoes.filter(m => m.obra_id === obra).sort((a, b) => a.numero - b.numero)
export const valorItem = (i: ItemMedicao) => arredonda(arredonda(i.horas * i.valor_hora) + i.transporte)

export interface Proposta { itens: ItemMedicao[]; dias: string[]; valor: number; complemento: number }
/**
 * O que falta cobrar até uma data. Vai pelo acumulado: horas feitas (ou o mínimo, se `minimo`) menos o que já foi medido.
 * Assim o mínimo cobrado antes é abatido das horas que vierem depois, e o transporte entra uma vez só.
 */
export function proposta(d: Dados, obra: string, ate: string, minimo: boolean): Proposta {
  const feitas = medicoesDe(d, obra).flatMap(m => m.itens), dias: string[] = []; let complemento = 0
  const itens = itensDe(d, obra).flatMap(i => {
    const hs = d.obraHoras.filter(h => h.obra_maquina_id === i.id && h.final != null && (h.medicao_id || h.data <= ate)), novos = hs.filter(h => !h.medicao_id), ja = feitas.filter(x => x.obra_maquina_id === i.id)
    dias.push(...novos.map(h => h.id))
    const c = contaItem(i, hs), antes = uma(soma(ja, x => x.horas)), reais = uma(c.cobradas - c.faltam), alvo = minimo ? c.cobradas : reais, horas = Math.max(0, uma(alvo - antes)), extra = Math.max(0, uma(alvo - Math.max(reais, antes)))
    complemento = uma(complemento + extra)
    const transporte = Math.max(0, arredonda(Number(i.valores?.transporte ?? 0) - soma(ja, x => x.transporte)))
    return horas || transporte ? [{ obra_maquina_id: i.id, horas, complemento: extra, valor_hora: Number(i.valores?.valor_hora ?? 0), transporte }] : []
  })
  return { itens, dias, valor: arredonda(soma(itens, valorItem)), complemento }
}
/** Já medido mais o que falta medir, com o mínimo combinado: ele é devido de qualquer forma. */
export function faturamento(d: Dados, o: Obra) {
  const medido = arredonda(soma(medicoesDe(d, o.id), m => m.valor)), falta = o.status === 'cancelada' ? 0 : proposta(d, o.id, '9999-12-31', true).valor
  return { medido, falta, total: arredonda(medido + falta) }
}

export const CUSTOS_OBRA = [['diesel', 'Diesel'], ['operador', 'Operador'], ['desgaste', 'Manutenção e desgaste'], ['outros', 'Outros gastos']] as const
export type CustoObra = (typeof CUSTOS_OBRA)[number][0]
export interface ResultadoObra { receita: number; custos: Record<CustoObra, number>; total: number; lucro: number; margem: number; dieselEstimado: boolean; semReserva: string[]; semSalario: string[] }
/**
 * Quanto a obra deixou.
 * - Diesel: o que foi lançado; litros do tanque próprio valem o preço do diesel. Sem nada lançado, estima pelo consumo da máquina.
 * - Operador: dia de salário com encargos e diária, dividido entre as obras do mesmo dia, mais o valor por hora dele.
 * - Desgaste: a reserva por hora da máquina. Sem reserva no cadastro, entram as notas de oficina. Nunca as duas coisas.
 */
export function resultadoObra(d: Dados, o: Obra): ResultadoObra {
  const itens = itensDe(d, o.id), ids = new Set(itens.map(i => i.id)), obraDo = new Map(d.obraItens.map(i => [i.id, i.obra_id])), hs = d.obraHoras.filter(h => ids.has(h.obra_maquina_id) && h.final != null)
  const custos: Record<CustoObra, number> = { diesel: 0, operador: 0, desgaste: 0, outros: 0 }, semReserva = new Set<string>(), semSalario = new Set<string>(); let dieselEstimado = false
  for (const i of itens) {
    const m = d.maquinas.find(x => x.id === i.maquina_id), h = soma(hs.filter(x => x.obra_maquina_id === i.id), trabalhadas), gs = d.obraGastos.filter(g => g.obra_maquina_id === i.id), de = (...t: string[]) => soma(gs.filter(g => t.includes(g.tipo)), g => Number(g.valor))
    const tanque = gs.filter(g => g.tipo === 'combustivel')
    if (tanque.length) custos.diesel += soma(tanque, g => Number(g.valor) || Number(g.litros ?? 0) * d.parametros.preco_diesel)
    else if (h && !i.valores?.diesel_cliente && m?.consumo_lh) { custos.diesel += h * m.consumo_lh * d.parametros.preco_diesel; dieselEstimado = true }
    const reserva = Number(d.maquinaCustos.find(x => x.maquina_id === i.maquina_id)?.reserva_hora ?? 0)
    custos.desgaste += reserva ? reserva * h : de('mecanica', 'pneus'); custos.outros += de(...DESPESAS)
    if (!reserva && h && m) semReserva.add(m.modelo)
  }
  for (const quem of new Set(hs.map(h => h.motorista_id))) {
    const c = d.motoristaCustos.find(x => x.motorista_id === quem) ?? semCustoMotorista(), meus = hs.filter(h => h.motorista_id === quem), dia = mensalDe(c) * 12 / d.parametros.dias_operacao_ano + c.diaria
    for (const data of new Set(meus.map(h => h.data))) custos.operador += dia / new Set(d.obraHoras.filter(h => h.motorista_id === quem && h.data === data).map(h => obraDo.get(h.obra_maquina_id))).size
    custos.operador += soma(meus, trabalhadas) * Number(c.valor_hora ?? 0)
    if (!c.salario_mensal && !c.valor_hora) semSalario.add(d.motoristas.find(m => m.id === quem)?.nome ?? '')
  }
  for (const [k] of CUSTOS_OBRA) custos[k] = arredonda(custos[k])
  const receita = faturamento(d, o).total, total = arredonda(soma(Object.values(custos), x => x)), lucro = arredonda(receita - total)
  return { receita, custos, total, lucro, margem: receita ? lucro / receita : 0, dieselEstimado, semReserva: [...semReserva], semSalario: [...semSalario] }
}
/** Obras que terminaram no período, como as viagens no Painel, e as que ainda estão rodando. */
export function obrasNoPeriodo(d: Dados, j: { de: string; ate: string }) {
  const conta = (os: Obra[]) => os.map(o => ({ o, r: resultadoObra(d, o) })), fim = conta(d.obras.filter(o => o.status === 'concluida' && o.encerrada_em && o.encerrada_em >= j.de && o.encerrada_em <= j.ate))
  return { fim: fim.sort((a, b) => a.r.lucro - b.r.lucro), rodando: conta(d.obras.filter(o => o.status === 'em_andamento')), receita: soma(fim, x => x.r.receita), custo: soma(fim, x => x.r.total), lucro: soma(fim, x => x.r.lucro) }
}
export const recebida = (m: Medicao) => Number(m.recebido) >= Number(m.valor) - .01

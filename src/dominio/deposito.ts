import type { CompraDiesel, Dados, Deposito, GastoObra, Lancamento, MovimentoDeposito } from './tipos'

/* Diesel próprio. O saldo é conta, não medição: o que havia no tanque, mais o que entrou, menos o que saiu. */
export const PRODUTO = { s10: 'S10', s500: 'S500' } as const
export const nomeDeposito = (x?: Pick<Deposito, 'nome' | 'produto'>) => x ? `${x.nome} (${PRODUTO[x.produto]})` : 'Depósito'
/** Diferença que ainda é arredondamento da bomba. */
export const FOLGA_BOMBA = 2
const DIA = 864e5, uma = (n: number) => Math.round(n * 10) / 10, cent = (n: number) => Math.round(n * 100) / 100
export const diaDe = (em: string) => new Date(em).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
type D = Pick<Dados, 'movimentos'>

/** Os movimentos que contam para o saldo, do mais antigo ao mais novo. */
export const movimentosDe = (d: D, x: Deposito) => d.movimentos.filter(m => m.deposito_id === x.id && (!x.saldo_em || Date.parse(m.em) > Date.parse(x.saldo_em))).sort((a, b) => Date.parse(a.em) - Date.parse(b.em) || Number(a.bomba ?? 0) - Number(b.bomba ?? 0))
const sinal = (m: MovimentoDeposito) => m.tipo === 'saida' ? -Number(m.litros) : Number(m.litros)
/** Nulo enquanto ninguém informou quanto havia no tanque. */
export const saldoDe = (d: D, x: Deposito) => x.saldo_inicial == null ? null : uma(movimentosDe(d, x).reduce((s, m) => s + sinal(m), Number(x.saldo_inicial)))

/** falta: litros que passaram pela bomba sem registro. Negativo: a leitura ficou atrás do que foi registrado. */
export interface Leitura { m: MovimentoDeposito; antes: number; esperado: number; falta: number }
/** Confere cada saída: o número da bomba precisa subir exatamente os litros anotados. A comparação é com a leitura anterior. */
export function leituras(d: D, x: Deposito): Leitura[] {
  let antes = x.bomba_inicial == null ? null : Number(x.bomba_inicial); const r: Leitura[] = []
  for (const m of movimentosDe(d, x)) {
    if (m.tipo !== 'saida' || m.bomba == null) continue
    const lido = Number(m.bomba)
    if (antes != null) { const esperado = uma(antes + Number(m.litros)); r.push({ m, antes, esperado, falta: uma(lido - esperado) }) }
    antes = lido
  }
  return r
}
export const divergencias = (d: D, x: Deposito) => leituras(d, x).filter(l => Math.abs(l.falta) > FOLGA_BOMBA)

export interface SituacaoDeposito { saldo: number | null; mediaDia: number; dias: number | null; baixo: boolean; comprar: boolean; cabe: number | null; semRegistro: number }
/** baixo: chegou ao mínimo. comprar: chegou ou chega em até 5 dias, no ritmo dos últimos 30. */
export function situacaoDeposito(d: D, x: Deposito, agora = Date.now()): SituacaoDeposito {
  const saldo = saldoDe(d, x), ms = movimentosDe(d, x), saidas = ms.filter(m => m.tipo === 'saida' && Date.parse(m.em) > agora - 30 * DIA)
  // Com pouco histórico, a média divide pelos dias que existem, nunca por menos de uma semana
  const desde = Math.max(agora - 30 * DIA, Math.min(...[x.saldo_em, ms[0]?.em].filter(y => !!y).map(y => Date.parse(y!)), agora)), mediaDia = saidas.reduce((s, m) => s + Number(m.litros), 0) / Math.max(7, (agora - desde) / DIA)
  const minimo = Number(x.minimo_litros), dias = saldo == null || !mediaDia ? null : Math.max(0, Math.floor((saldo - minimo) / mediaDia)), baixo = saldo != null && saldo <= minimo
  return { saldo, mediaDia, dias, baixo, comprar: baixo || (dias != null && dias <= 5), cabe: x.capacidade && saldo != null ? Math.max(0, uma(Number(x.capacidade) - Math.max(0, saldo))) : null, semRegistro: uma(leituras(d, x).reduce((s, l) => s + (l.falta > FOLGA_BOMBA ? l.falta : 0), 0)) }
}

/** Quanto custa o litro que está no tanque depois de cada entrada: média do que havia com o que chegou. Entrada ainda sem valor não muda a média. */
export function custoLitro(d: Pick<Dados, 'movimentos' | 'compras' | 'parametros'>, x: Deposito): (em: string) => number {
  const compra = new Map(d.compras.map(c => [c.movimento_id, Number(c.valor)])), pontos: [number, number][] = []
  let litros = Number(x.saldo_inicial ?? 0), custo: number | null = null
  for (const m of movimentosDe(d, x)) {
    const v = m.tipo === 'entrada' ? compra.get(m.id) : undefined, n = Number(m.litros)
    if (v) { const base = Math.max(0, litros); custo = custo == null ? v / n : (base * custo + v) / (base + n); pontos.push([Date.parse(m.em), custo]) }
    litros += sinal(m)
  }
  const padrao = pontos[0]?.[1] ?? Number(d.parametros.preco_diesel)
  return em => pontos.findLast(p => p[0] <= Date.parse(em))?.[1] ?? padrao
}

/**
 * Põe os abastecimentos do depósito junto dos outros gastos, para a média de consumo, o tanque e o custo da viagem e da obra ficarem certos.
 * São só para conta e leitura: na tabela de gastos eles não existem. semValor: quem abastece não vê preço.
 */
export function comDeposito<T extends Dados>(d: T, semValor = false): T {
  if (!d.movimentos.length) return d
  const preco = new Map(d.depositos.map(x => [x.id, semValor ? () => 0 : custoLitro(d, x)])), nome = new Map(d.depositos.map(x => [x.id, nomeDeposito(x)])), ls: Lancamento[] = [], gs: GastoObra[] = []
  for (const m of d.movimentos) {
    if (m.tipo !== 'saida') continue
    const base = { id: 'dep:' + m.id, motorista_id: m.motorista_id, tipo: 'combustivel' as const, data: diaDe(m.em), valor: cent(Number(m.litros) * (preco.get(m.deposito_id)?.(m.em) ?? 0)), litros: Number(m.litros), descricao: nome.get(m.deposito_id) ?? 'Depósito da empresa', comprovante: m.foto, pago_por: 'empresa' as const, criado_em: m.criado_em ?? m.em, deposito_id: m.deposito_id, pendente: m.pendente }
    if (m.caminhao_id) ls.push({ ...base, caminhao_id: m.caminhao_id, viagem_id: m.viagem_id ?? null, km: m.km, tanque_cheio: m.tanque_cheio, vencimento: null, conferido: true })
    else if (m.obra_maquina_id) gs.push({ ...base, obra_maquina_id: m.obra_maquina_id, horimetro: m.horimetro })
  }
  const novo = (a: { data: string }, b: { data: string }) => b.data.localeCompare(a.data)
  return { ...d, lancamentos: [...d.lancamentos, ...ls].sort(novo), obraGastos: [...d.obraGastos, ...gs].sort(novo) }
}

/** Uma compra de diesel no formato dos outros gastos. */
export const compraComoGasto = (d: Pick<Dados, 'movimentos' | 'depositos'>, c: CompraDiesel): Lancamento[] => {
  const m = d.movimentos.find(x => x.id === c.movimento_id), x = d.depositos.find(y => y.id === m?.deposito_id)
  return !m ? [] : [{ id: 'compra:' + c.movimento_id, caminhao_id: '', motorista_id: null, viagem_id: null, tipo: 'combustivel', data: diaDe(m.em), valor: Number(c.valor), litros: Number(m.litros), km: null, tanque_cheio: false, descricao: `Diesel do ${nomeDeposito(x)}${m.fornecedor ? `, ${m.fornecedor}` : ''}`, comprovante: null, pago_por: 'empresa', vencimento: c.vencimento, pago_em: c.pago_em, forma: c.forma, dados_pagamento: c.dados_pagamento, deposito_id: m.deposito_id }]
}
/** Compra de diesel a prazo, no formato das outras contas. O custo dela já aparece em cada abastecimento: aqui é só o que falta pagar. */
export const comprasAPagar = (d: Pick<Dados, 'compras' | 'movimentos' | 'depositos'>, pagas = false): Lancamento[] => d.compras.filter(c => c.vencimento && !!c.pago_em === pagas).flatMap(c => compraComoGasto(d, c))

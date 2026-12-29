import { comprasAPagar } from './deposito'
import { maquinasAPagar } from './pagar'
import { DESPESAS } from './gastos'
import type { Caminhao, CaminhaoCustos, Dados, Financiamento, Frete, Lancamento, MotoristaCustos, OpcaoRota, Parametros, Viagem } from './tipos'

/** Grupos de custo, na ordem fixa em que aparecem em todas as telas. */
export const GRUPOS = [
  ['combustivel', 'Combustível'], ['pedagio', 'Pedágio e despesas'], ['motorista', 'Motorista'],
  ['manutencao', 'Pneus e mecânica'], ['fixos', 'IPVA, seguro e fixos'], ['financiamento', 'Financiamento'],
] as const
export type Grupo = (typeof GRUPOS)[number][0]
export type Veredito = 'compensou' | 'limite' | 'prejuizo'

export interface EntradaCusto {
  km: number; kmVazio: number; dias: number; pedagioDespesas: number; frete: number | null
  consumo: number; precoDiesel: number; caminhao: CaminhaoCustos; motorista: MotoristaCustos; parametros: Parametros
  /** Parcela mensal do financiamento vigente na data da viagem; 0 se não houver. */
  parcelaMes: number
}
export interface Resultado {
  grupos: Record<Grupo, number>; km: number; total: number; custoKm: number
  frete: number | null; lucro: number; margem: number; veredito: Veredito | null
  freteMinimo: number; freteAlvo: number
}

export const semCustoCaminhao = (id = ''): CaminhaoCustos => ({ caminhao_id: id, ipva_anual: 0, seguro_anual: 0, outros_anual: 0, pneus_valor_jogo: 0, pneus_vida_km: 100000, manutencao_km: 0 })
export const semCustoMotorista = (id = ''): MotoristaCustos => ({ motorista_id: id, salario_mensal: 0, encargos_pct: 0, comissao_pct: 0, diaria: 0, regime: 'clt' })
/** Quanto o motorista custa por mês, sem diárias nem comissão. */
export const mensalDe = (m: MotoristaCustos) => m.salario_mensal * (1 + (m.regime === 'pj' ? 0 : m.encargos_pct) / 100)

export const provisaoKm = (c: CaminhaoCustos) => c.pneus_valor_jogo / c.pneus_vida_km + c.manutencao_km

/**
 * Custo completo de um frete.
 * - Combustível: km / consumo x preço. Não usa os abastecimentos da viagem: o tanque não começa nem termina com ela.
 * - Pneus e mecânica: provisão por km. A nota da oficina não entra aqui (contaria duas vezes); ela aparece em previsto x realizado.
 * - Fixos, salário e financiamento: valor anual dividido pelos dias de operação do ano.
 */
export function calcular(e: EntradaCusto): Resultado {
  const km = e.km + e.kmVazio
  const p = e.parametros
  const c = e.caminhao, m = e.motorista
  const comissao = m.comissao_pct / 100
  const grupos: Record<Grupo, number> = {
    combustivel: (km / e.consumo) * e.precoDiesel,
    pedagio: e.pedagioDespesas,
    motorista: ((mensalDe(m) * 12) / p.dias_operacao_ano + m.diaria) * e.dias,
    manutencao: km * provisaoKm(c),
    fixos: ((c.ipva_anual + c.seguro_anual + c.outros_anual) / p.dias_operacao_ano) * e.dias,
    financiamento: ((e.parcelaMes * 12) / p.dias_operacao_ano) * e.dias,
  }
  const base = Object.values(grupos).reduce((a, b) => a + b, 0)
  grupos.motorista += (e.frete ?? 0) * comissao
  const total = base + (e.frete ?? 0) * comissao
  const alvo = p.margem_alvo_pct / 100
  const lucro = (e.frete ?? 0) - total
  const margem = e.frete ? lucro / e.frete : 0
  const veredito = e.frete == null ? null : lucro < 0 ? 'prejuizo' : margem < alvo ? 'limite' : 'compensou'
  return {
    grupos, km, total, custoKm: km ? total / km : 0, frete: e.frete, lucro, margem, veredito,
    freteMinimo: base / (1 - comissao), freteAlvo: base / Math.max(0.01, 1 - comissao - alvo),
  }
}

const mesDe = (s: string) => { const [a, m] = s.split('-').map(Number); return a * 12 + m - 1 }
/** Soma meses mantendo o dia; 31 vira o último dia dos meses curtos. */
export function somaMeses(s: string, n: number): string {
  const alvo = mesDe(s) + n, a = Math.floor(alvo / 12), m = alvo % 12
  const dia = Math.min(Number(s.slice(8)), new Date(Date.UTC(a, m + 1, 0)).getUTCDate())
  return `${a}-${String(m + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}
export const valorParcela = (f: Financiamento) => f.valor_total / (f.parcelas_pagas + f.parcelas_restantes)

/** Posição do financiamento em uma data, contando cada parcela como paga no vencimento. */
export function situacao(f: Financiamento, em: string) {
  let n = Math.max(0, mesDe(em) - mesDe(f.proximo_vencimento))
  if (somaMeses(f.proximo_vencimento, n) <= em) n++
  n = Math.min(n, f.parcelas_restantes)
  const pagas = f.parcelas_pagas + n, restantes = f.parcelas_restantes - n, parcela = valorParcela(f)
  return { parcela, pagas, restantes, total: pagas + restantes, saldo: restantes * parcela, proximo: restantes ? somaMeses(f.proximo_vencimento, n) : null }
}
/** Parcela que pesa sobre uma viagem: vale do mês da primeira ao mês da última parcela. */
export function parcelaNoMes(f: Financiamento | undefined, data: string): number {
  if (!f) return 0
  const k = mesDe(data) - mesDe(f.proximo_vencimento)
  return k >= -f.parcelas_pagas && k < f.parcelas_restantes ? valorParcela(f) : 0
}

/** Consumo real entre o primeiro e o último tanque cheio; null se não houver dois registros confiáveis. */
export function consumoReal(ls: Lancamento[]): number | null {
  const a = ls.filter(l => l.tipo === 'combustivel' && l.km != null && l.litros).sort((x, y) => x.km! - y.km!)
  const i = a.findIndex(l => l.tanque_cheio)
  const f = a.findLastIndex(l => l.tanque_cheio)
  if (i < 0 || f <= i) return null
  const litros = a.slice(i + 1, f + 1).reduce((s, l) => s + l.litros!, 0)
  const r = (a[f].km! - a[i].km!) / litros
  return r >= 0.8 && r <= 15 ? r : null // fora disso é erro de digitação
}

/** Preço médio pago nos últimos 5 abastecimentos do caminhão até a data. */
export function precoDiesel(ls: Lancamento[], padrao: number, ate = '9999'): number {
  const a = ls.filter(l => l.tipo === 'combustivel' && l.litros && l.valor > 0 && l.data <= ate).sort((x, y) => y.data.localeCompare(x.data)).slice(0, 5)
  const lit = a.reduce((s, l) => s + l.litros!, 0)
  return lit ? a.reduce((s, l) => s + l.valor, 0) / lit : padrao
}

export const diasEntre = (a: string, b: string) => Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1)
export const consumoDe = (c: Caminhao, ls: Lancamento[]) => consumoReal(ls) ?? c.consumo_kml

export interface AnaliseViagem extends Resultado { viagem: Viagem; pedagioEstimado: boolean; dias: number }

const some = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0)
export const fretesDe = (d: Dados, viagem: string) => d.fretes.filter(f => f.viagem_id === viagem)
export const arredonda = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

/** Cada frete pode ter a sua comissão; sem ela, vale a do cadastro. pct: a média, pelo peso de cada frete. */
export function comissaoDe(fs: Pick<Frete, 'valor' | 'comissao_pct'>[], padrao: number) {
  const frete = some(fs, f => f.valor), valor = some(fs, f => f.valor * (f.comissao_pct ?? padrao)) / 100
  return { valor, pct: frete ? valor / frete * 100 : padrao }
}
export function analisarViagem(v: Viagem, d: Dados): AnaliseViagem {
  const doCam = d.lancamentos.filter(l => l.caminhao_id === v.caminhao_id)
  const cam = d.caminhoes.find(c => c.id === v.caminhao_id)!
  const daViagem = doCam.filter(l => l.viagem_id === v.id)
  const soma = (t: string) => daViagem.filter(l => l.tipo === t).reduce((s, l) => s + l.valor, 0)
  const pedagioReal = soma('pedagio')
  const fretes = fretesDe(d, v.id), fim = v.status === 'concluida', cm = d.motoristaCustos.find(m => m.motorista_id === v.motorista_id) ?? semCustoMotorista()
  const dias = fim && v.data_chegada ? diasEntre(v.data_saida, v.data_chegada) : v.dias_previstos
  // Em andamento ainda falta pedágio; concluída sem nenhum lançado usa o previsto e avisa.
  const pedagioEstimado = fim ? pedagioReal === 0 && v.pedagio_previsto > 0 : pedagioReal < v.pedagio_previsto
  const pedagio = pedagioEstimado ? v.pedagio_previsto : pedagioReal
  const rodado = fim && v.km_final != null && v.km_inicial != null ? v.km_final - v.km_inicial : null
  return {
    viagem: v, pedagioEstimado, dias,
    ...calcular({
      // o hodômetro cobre o que rodou de fato; o vazio previsto só soma quando ainda não há leitura
      km: rodado ?? v.km_previsto, kmVazio: rodado == null ? v.km_vazio : 0,
      dias,
      // o vale-pedágio é pago pelo contratante, à parte do frete: abate só o pedágio
      pedagioDespesas: Math.max(0, pedagio - some(fretes, f => f.vale_pedagio)) + some(DESPESAS, soma),
      frete: fretes.length ? some(fretes, f => f.valor) : null,
      consumo: consumoDe(cam, doCam), precoDiesel: precoDiesel(doCam, d.parametros.preco_diesel, v.data_chegada ?? undefined),
      caminhao: d.caminhaoCustos.find(c => c.caminhao_id === cam.id) ?? semCustoCaminhao(),
      motorista: { ...cm, comissao_pct: comissaoDe(fretes, cm.comissao_pct).pct },
      parametros: d.parametros,
      parcelaMes: parcelaNoMes(d.financiamentos.find(f => f.caminhao_id === cam.id), v.data_saida),
    }),
  }
}

export interface Acerto { frete: number; comissaoPct: number; comissao: number; diarias: number; gastos: number; adiantado: number; recebido: number; saldo: number }
/**
 * Acerto do motorista em uma viagem. Comissão de cada frete sobre o valor bruto (soma dos fretes, sem vale-pedágio e sem descontar gastos).
 * saldo positivo: a empresa paga ao motorista. Negativo: ele devolve.
 */
export function acertar(v: Viagem, d: Dados): Acerto {
  const m = d.motoristaCustos.find(x => x.motorista_id === v.motorista_id) ?? semCustoMotorista(), fs: Frete[] = fretesDe(d, v.id)
  const frete = arredonda(some(fs, f => f.valor)), k = comissaoDe(fs, m.comissao_pct), comissao = arredonda(k.valor), diarias = m.diaria * analisarViagem(v, d).dias
  const gastos = some(d.lancamentos.filter(l => l.viagem_id === v.id && l.pago_por === 'motorista'), l => l.valor)
  const adiantado = some(d.adiantamentos.filter(a => a.viagem_id === v.id), a => a.valor), recebido = some(fs.filter(f => f.recebido_por === 'motorista'), f => f.valor)
  return { frete, comissaoPct: Math.round(k.pct * 100) / 100, comissao, diarias, gastos, adiantado, recebido, saldo: arredonda(comissao + diarias + gastos - adiantado - recebido) }
}

/** Contas a prazo em aberto, da que venceu há mais tempo para a mais distante: gastos dos caminhões e das máquinas e diesel comprado para os depósitos. */
export const aPagar = (d: Dados) => [...d.lancamentos.filter(l => l.vencimento && l.pago_por === 'empresa' && !l.pago_em), ...maquinasAPagar(d), ...comprasAPagar(d)].sort((a, b) => a.vencimento!.localeCompare(b.vencimento!))

/** Km por litro do último tanque: entre este abastecimento completo e o completo anterior. */
export function ultimoTanque(l: Lancamento, d: Pick<Dados, 'lancamentos'>): number | null {
  if (l.tipo !== 'combustivel' || !l.tanque_cheio || l.km == null) return null
  const ls = d.lancamentos.filter(x => x.caminhao_id === l.caminhao_id && x.tipo === 'combustivel' && x.km != null && x.km <= l.km!)
  const antes = ls.filter(x => x.tanque_cheio && x.km! < l.km!).sort((a, b) => b.km! - a.km!)[0]
  return antes ? consumoReal(ls.filter(x => x.km! >= antes.km!)) : null
}

/** Ordena rotas pelo que custam (diesel + pedágio), não pelo tempo. Pedágio desconhecido vai para o fim. */
export function compararRotas(rs: OpcaoRota[], consumo: number, diesel: number) {
  return rs.map(r => {
    const combustivel = (r.km / consumo) * diesel
    const incerto = r.temPedagio && r.pedagio == null
    return { ...r, combustivel, incerto, custo: combustivel + (r.pedagio ?? 0) }
  }).sort((a, b) => +a.incerto - +b.incerto || a.custo - b.custo)
}

import { aPagar, analisarViagem, arredonda, fretesDe, situacao, somaMeses, ultimoTanque, precoDiesel, type AnaliseViagem } from './custos'
import { medicoesDe, faturamento } from './medicao'
import { maisDias, noPeriodo, type Janela } from './analise'
import { semAcento } from './oficina'
import { deQuem } from './pagar'
import { DOCUMENTOS, type Cliente, type Dados, type FormaPagamento, type Frete, type Lancamento, type Medicao, type Obra, type Viagem } from './tipos'
import { nomeFormaGasto } from './gastos'

const soma = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0)
export const diasAte = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / 864e5)
export const cidade = (s: string) => s.split(',')[0].trim()

/** Viagens já concluídas em que um gasto desta data ainda pode entrar: deste motorista e caminhão, sem acerto fechado.
    Sem isto, o que é lançado depois de concluir fica fora do acerto sem ninguém perceber. */
export function viagensParaGasto(d: Pick<Dados, 'viagens' | 'acertos'>, motorista: string | null | undefined, caminhao: string, data: string): Viagem[] {
  return d.viagens.filter(v => v.status === 'concluida' && v.motorista_id === motorista && v.caminhao_id === caminhao && !d.acertos.some(a => a.viagem_id === v.id)
    && data >= v.data_saida && data <= maisDias(v.data_chegada ?? v.data_saida, 3)).sort((a, b) => (b.data_chegada ?? b.data_saida).localeCompare(a.data_chegada ?? a.data_saida))
}

/* A receber ----------------------------------------------------------------------------------------------------------- */
export interface AReceber { f: Frete; v: Viagem; cliente: Cliente | null; aberto: number; vence: string; situacao: 'atrasado' | 'avencer' | 'rodando' }
const fim = (v: Viagem) => v.data_chegada ?? maisDias(v.data_saida, v.dias_previstos - 1)
/** Data combinada ou, sem ela, a chegada mais o prazo do cliente. */
export const venceFrete = (f: Frete, v: Viagem, c: Cliente | null) => f.vencimento ?? maisDias(fim(v), c?.prazo_dias ?? 0)
/** O que a empresa ainda tem para receber. Frete que o motorista recebe em mãos entra no acerto dele, não aqui. */
export function aReceber(d: Dados, hoje: string): AReceber[] {
  const vs = new Map(d.viagens.map(v => [v.id, v])), cs = new Map(d.clientes.map(c => [c.id, c]))
  return d.fretes.flatMap(f => {
    const v = vs.get(f.viagem_id), aberto = arredonda(f.valor - (f.recebido ?? 0))
    if (!v || v.status === 'cancelada' || f.recebido_por !== 'empresa' || aberto < .01) return []
    const cliente = cs.get(f.cliente_id ?? '') ?? null, vence = venceFrete(f, v, cliente), acabou = v.status === 'concluida' || !!f.vencimento
    return [{ f, v, cliente, aberto, vence, situacao: acabou ? vence < hoje ? 'atrasado' as const : 'avencer' as const : 'rodando' as const }]
  }).sort((a, b) => a.vence.localeCompare(b.vence))
}

/** Tudo que entra: fretes, medições de obra e o que já foi trabalhado e falta medir. */
export interface Conta { id: string; tipo: 'frete' | 'medicao' | 'medir'; cliente: Cliente | null; nome: string; ref: string; forma: FormaPagamento | null; valor: number; recebido: number; aberto: number; vence: string; situacao: AReceber['situacao']; r?: AReceber; m?: Medicao; o?: Obra }
export function contas(d: Dados, hoje: string): Conta[] {
  const cl = (id: string | null) => d.clientes.find(c => c.id === id) ?? null
  const fretes = aReceber(d, hoje).map((r): Conta => ({ id: r.f.id, tipo: 'frete', cliente: r.cliente, nome: cidade(r.v.destino), ref: `Viagem ${r.v.numero}`, forma: r.f.forma_pagamento, valor: r.f.valor, recebido: r.f.recebido ?? 0, aberto: r.aberto, vence: r.vence, situacao: r.situacao, r }))
  const obras = d.obras.flatMap((o): Conta[] => {
    const cliente = cl(o.cliente_id), base = { cliente, nome: o.nome, o }
    const ms = medicoesDe(d, o.id).flatMap((m): Conta[] => { const aberto = arredonda(m.valor - m.recebido); return aberto < .01 ? [] : [{ ...base, id: m.id, tipo: 'medicao', ref: `Obra ${o.numero}, medição ${m.numero}`, forma: m.forma_pagamento, valor: m.valor, recebido: m.recebido, aberto, vence: m.vencimento, situacao: m.vencimento < hoje ? 'atrasado' : 'avencer', m }] })
    const falta = o.status === 'em_andamento' || o.status === 'concluida' ? faturamento(d, o).falta : 0, fim = o.status === 'em_andamento' && o.fim_previsto && o.fim_previsto > hoje ? o.fim_previsto : hoje
    return falta < .01 ? ms : [...ms, { ...base, id: 'medir' + o.id, tipo: 'medir', ref: `Obra ${o.numero}, falta medir`, forma: null, valor: falta, recebido: 0, aberto: falta, vence: maisDias(fim, cliente?.prazo_dias ?? 0), situacao: 'rodando' }]
  })
  return [...fretes, ...obras].sort((a, b) => a.vence.localeCompare(b.vence))
}

/** Resultado por cliente. Viagem com vários fretes: o custo é dividido na proporção do valor de cada um. */
export function porCliente(d: Dados, j: Janela, hoje: string, as: AnaliseViagem[] = noPeriodo(d, j)) {
  const m = new Map<string, { id: string; nome: string; n: number; frete: number; lucro: number }>()
  for (const a of as) for (const f of fretesDe(d, a.viagem.id)) {
    const id = f.cliente_id ?? '', parte = a.frete ? f.valor / a.frete : 1 / fretesDe(d, a.viagem.id).length
    const x = m.get(id) ?? { id, nome: d.clientes.find(c => c.id === id)?.nome ?? 'Sem cliente', n: 0, frete: 0, lucro: 0 }
    x.n++; x.frete += f.valor; x.lucro += a.lucro * parte; m.set(id, x)
  }
  const rec = aReceber(d, hoje)
  return [...m.values()].map(x => ({ ...x, margem: x.frete ? x.lucro / x.frete : 0, aberto: soma(rec.filter(r => (r.f.cliente_id ?? '') === x.id && r.situacao !== 'rodando'), r => r.aberto) })).sort((a, b) => b.lucro - a.lucro)
}
/** Quantos dias depois do combinado este cliente costuma pagar. Nulo sem histórico. */
export function atrasoMedio(d: Dados, cliente: string): { dias: number; n: number } | null {
  const xs = d.fretes.filter(f => f.cliente_id === cliente && f.recebido_em && (f.recebido ?? 0) >= f.valor - .01).flatMap(f => { const v = d.viagens.find(x => x.id === f.viagem_id); return v ? [diasAte(venceFrete(f, v, d.clientes.find(c => c.id === cliente) ?? null), f.recebido_em!)] : [] })
  xs.push(...d.medicoes.filter(m => m.recebido_em && m.recebido >= m.valor - .01 && d.obras.some(o => o.id === m.obra_id && o.cliente_id === cliente)).map(m => diasAte(m.vencimento, m.recebido_em!)))
  return xs.length ? { dias: Math.max(0, Math.round(soma(xs, x => x) / xs.length)), n: xs.length } : null
}

/* Previsão de caixa ------------------------------------------------------------------------------------------------------ */
export type TipoMov = 'receber' | 'pagar' | 'parcela' | 'salario' | 'documento' | 'acerto' | 'viagem'
/** estimado: valor calculado pelo app, não combinado com ninguém. */
export interface Movimento { id: string; data: string; valor: number; nome: string; sub: string; tipo: TipoMov; estimado: boolean; link: string }
/**
 * O que entra e sai nos próximos dias. Frete atrasado fica de fora da soma: não dá para contar com ele.
 * Conta atrasada entra hoje: precisa ser paga.
 */
export function previsao(d: Dados, hoje: string, dias = 30) {
  const ate = maisDias(hoje, dias), r: Movimento[] = [], placa = (id: string) => d.caminhoes.find(c => c.id === id)?.placa ?? '', nome = (id: string) => d.motoristas.find(m => m.id === id)?.nome ?? 'Motorista'
  const bota = (m: Movimento) => { if (m.data <= ate && Math.abs(m.valor) >= .01) r.push({ ...m, data: m.data < hoje ? hoje : m.data }) }
  const rec = contas(d, hoje), atrasados = rec.filter(x => x.situacao === 'atrasado')
  for (const x of rec) if (x.situacao !== 'atrasado') bota({ id: 'f' + x.id, data: x.vence, valor: x.aberto, nome: x.cliente?.nome ?? (x.tipo === 'frete' ? `Frete ${x.nome}` : x.nome), sub: x.ref, tipo: 'receber', estimado: x.situacao === 'rodando', link: x.tipo === 'medir' ? `/obras?o=${x.o!.id}` : '/dinheiro' })
  for (const l of aPagar(d)) bota({ id: 'l' + l.id, data: l.vencimento!, valor: -l.valor, nome: l.descricao || 'Conta a pagar', sub: [deQuem(d, l), nomeFormaGasto(l.forma)?.toLowerCase()].filter(Boolean).join(', '), tipo: 'pagar', estimado: false, link: '/pagar' })
  for (const f of d.financiamentos) {
    const s = situacao(f, maisDias(hoje, -1))
    for (let i = 0; i < s.restantes && s.proximo && somaMeses(s.proximo, i) <= ate; i++) bota({ id: `p${f.caminhao_id}${i}`, data: somaMeses(s.proximo, i), valor: -s.parcela, nome: 'Parcela do caminhão', sub: placa(f.caminhao_id), tipo: 'parcela', estimado: false, link: '/frota' })
  }
  const salarios = soma(d.motoristaCustos.filter(c => d.motoristas.some(m => m.id === c.motorista_id && m.ativo)), c => c.salario_mensal)
  for (let i = 0, x = hoje.slice(0, 8) + '05'; i < 3; i++, x = somaMeses(x, 1)) if (x >= hoje) bota({ id: 's' + x, data: x, valor: -salarios, nome: d.motoristaCustos.some(c => c.regime === 'pj' && c.salario_mensal > 0) ? 'Salários e contratos PJ' : 'Salários', sub: 'Dia 5, sem encargos', tipo: 'salario', estimado: true, link: '/motoristas' })
  for (const x of d.documentos) {
    const k = d.caminhaoCustos.find(c => c.caminhao_id === x.caminhao_id), v = x.tipo === 'seguro' ? k?.seguro_anual : x.tipo === 'ipva' ? k?.ipva_anual : 0
    // A conta de verdade já foi lançada: a estimativa sai, para não contar duas vezes
    const lancada = d.lancamentos.some(l => l.tipo === x.tipo && l.caminhao_id === x.caminhao_id && (l.vencimento ?? l.data) >= maisDias(x.validade, -90))
    if (v && !lancada && x.validade >= hoje) bota({ id: 'd' + x.caminhao_id + x.tipo, data: x.validade, valor: -v, nome: DOCUMENTOS.find(t => t[0] === x.tipo)![1], sub: `${placa(x.caminhao_id)}, valor do ano`, tipo: 'documento', estimado: true, link: '/frota' })
  }
  for (const a of d.acertos) if (!a.pago_em) bota({ id: 'a' + a.viagem_id, data: hoje, valor: -a.saldo, nome: a.saldo > 0 ? 'Acerto a pagar' : 'Acerto a receber', sub: nome(a.motorista_id), tipo: 'acerto', estimado: false, link: '/acertos' })
  for (const v of d.viagens) if (v.status === 'planejada' || v.status === 'em_andamento') {
    const g = analisarViagem(v, d).grupos, ja = soma(d.lancamentos.filter(l => l.viagem_id === v.id && !l.vencimento), l => l.valor)
    bota({ id: 'v' + v.id, data: v.data_saida, valor: -Math.max(0, arredonda(g.combustivel + g.pedagio - ja)), nome: `Diesel e pedágio, ${cidade(v.destino)}`, sub: placa(v.caminhao_id), tipo: 'viagem', estimado: true, link: `/viagens?v=${v.id}` })
  }
  r.sort((a, b) => a.data.localeCompare(b.data) || b.valor - a.valor)
  const inicial = d.parametros.saldo_caixa ?? 0
  let saldo = inicial, menor = { data: hoje, saldo: inicial }
  // No mesmo dia, o que vale é o saldo depois de tudo que entrou e saiu
  for (const dia of [...new Set(r.map(m => m.data))]) { saldo += soma(r.filter(m => m.data === dia), m => m.valor); if (saldo < menor.saldo - .005) menor = { data: dia, saldo } }
  return { itens: r, entra: soma(r.filter(m => m.valor > 0), m => m.valor), sai: -soma(r.filter(m => m.valor < 0), m => m.valor), inicial, final: saldo, menor, atrasados: soma(atrasados, x => x.aberto), ate }
}

/* Preço por rota ---------------------------------------------------------------------------------------------------------- */
export interface PrecoRota { destino: string; n: number; minimo: number; sugerido: number; cobrado: number; ultima: Viagem }
/** Médias das viagens concluídas nos últimos meses, com o custo que cada uma teve de verdade. */
export function precosPorRota(d: Dados, hoje: string, dias = 180): PrecoRota[] {
  const m = new Map<string, AnaliseViagem[]>()
  for (const a of noPeriodo(d, { de: maisDias(hoje, -dias), ate: hoje })) { const k = chaveRota(a.viagem.origem, a.viagem.destino); m.set(k, [...(m.get(k) ?? []), a]) }
  return [...m.values()].map(as => {
    const media = (f: (a: AnaliseViagem) => number) => soma(as, f) / as.length, ultima = [...as].sort((a, b) => b.viagem.data_saida.localeCompare(a.viagem.data_saida))[0].viagem
    return { destino: ultima.destino, n: as.length, minimo: media(a => a.freteMinimo), sugerido: media(a => a.freteAlvo), cobrado: media(a => a.frete!), ultima }
  }).sort((a, b) => (b.sugerido - b.cobrado) * b.n - (a.sugerido - a.cobrado) * a.n)
}
export { semAcento }
export const chaveRota = (o: string, de: string) => semAcento(cidade(o)) + '>' + semAcento(cidade(de))

/* Gasto fora do padrão ----------------------------------------------------------------------------------------------------- */
const nu = (n: number, c = 0) => n.toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c })
/** O que parece erro de digitação ou nota repetida. Vazio se está normal ou se o administrador já conferiu. */
export function estranhos(l: Lancamento, d: Dados): string[] {
  if (l.conferido) return []
  const r: string[] = [], c = d.caminhoes.find(x => x.id === l.caminhao_id)
  // Pedágio de ida e volta costuma ter o mesmo valor no mesmo dia: não é repetido. Parcelas da mesma compra vencem em dias diferentes
  const igual = l.tipo !== 'pedagio' && d.lancamentos.find(x => x.id !== l.id && x.caminhao_id === l.caminhao_id && x.tipo === l.tipo && Math.abs(x.valor - l.valor) < .005 && x.litros === l.litros && !(x.vencimento && l.vencimento && x.vencimento !== l.vencimento) && Math.abs(diasAte(x.data, l.data)) <= 3)
  if (igual) r.push('Parece repetido: há outro igual, com o mesmo valor e quase a mesma data')
  if (l.tipo === 'combustivel' && l.litros && c) {
    if (c.tanque_litros && l.litros > c.tanque_litros * 1.03) r.push(`${nu(l.litros)} litros, e o tanque leva ${nu(c.tanque_litros)}`)
    const normal = precoDiesel(d.lancamentos.filter(x => x.id !== l.id && x.caminhao_id === l.caminhao_id), d.parametros.preco_diesel), p = l.valor / l.litros
    if (p < normal * .7 || p > normal * 1.35) r.push(`R$ ${nu(p, 2)} por litro. O normal é R$ ${nu(normal, 2)}`)
    const kml = ultimoTanque(l, d)
    if (kml && kml > c.consumo_kml * 1.5) r.push(`Fez ${nu(kml, 1)} km/l, muito acima do normal. Pode faltar um abastecimento`)
  }
  return r
}
/** Um aviso por par de repetidos, só dos últimos dias. */
export function aConferir(d: Dados, desde: string) {
  const visto = new Set<string>()
  return d.lancamentos.filter(l => l.data >= desde).sort((a, b) => b.data.localeCompare(a.data)).flatMap(l => {
    const m = estranhos(l, d), k = [l.caminhao_id, l.tipo, l.valor, l.litros].join()
    if (!m.length || (m.length === 1 && m[0].startsWith('Parece') && visto.has(k))) return []
    visto.add(k); return [{ l, m }]
  })
}

/* Vencimentos --------------------------------------------------------------------------------------------------------------- */
/** Próxima revisão: a última registrada no cadastro ou lançada pelo motorista, mais o intervalo. */
export function revisao(d: Pick<Dados, 'oficina' | 'servicos'>, c: Dados['caminhoes'][number]) {
  if (!c.revisao_cada_km) return null
  const conta = new Set(d.servicos.filter(s => s.conta_revisao).map(s => s.id))
  const ultima = Math.max(c.revisao_ultima_km ?? -1, ...d.oficina.filter(o => o.caminhao_id === c.id && o.km != null && conta.has(o.servico_id)).map(o => o.km!))
  return ultima < 0 ? null : { ultima, proxima: ultima + c.revisao_cada_km, faltam: ultima + c.revisao_cada_km - c.km_atual }
}
/** Tudo que vence por data: documentos do caminhão, CNH e exame toxicológico. O mais próximo primeiro. */
export function vencimentos(d: Dados) {
  return [
    ...d.documentos.filter(x => d.caminhoes.some(c => c.id === x.caminhao_id && c.ativo)).map(x => ({ k: `${x.tipo}:${x.caminhao_id}`, nome: DOCUMENTOS.find(t => t[0] === x.tipo)![1], de: d.caminhoes.find(c => c.id === x.caminhao_id)!.placa, data: x.validade, motorista: null as string | null })),
    ...d.motoristas.filter(m => m.ativo).flatMap(m => [
      ...(m.cnh_validade ? [{ k: 'cnh:' + m.id, nome: 'CNH', de: m.nome, data: m.cnh_validade, motorista: m.id }] : []),
      ...(m.toxicologico_validade ? [{ k: 'tox:' + m.id, nome: 'Exame toxicológico', de: m.nome, data: m.toxicologico_validade, motorista: m.id }] : [])]),
  ].sort((a, b) => a.data.localeCompare(b.data))
}

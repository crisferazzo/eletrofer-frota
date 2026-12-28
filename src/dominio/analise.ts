import { GRUPOS, analisarViagem, consumoReal, diasEntre, parcelaNoMes, semCustoCaminhao, mensalDe, semCustoMotorista, type AnaliseViagem, type Grupo } from './custos'
import type { Dados, Viagem } from './tipos'
import { caminhoesDe, habitual } from './dupla'

/** Análises para decisão. Tudo parte do custo por viagem de custos.ts; aqui só se agrupa e compara. */
export interface Janela { de: string; ate: string }
export const maisDias = (s: string, n: number) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
export const diasDa = (j: Janela) => diasEntre(j.de, j.ate)
export const janela = (hoje: string, dias: number): Janela => ({ de: maisDias(hoje, 1 - dias), ate: hoje })
export const anterior = (j: Janela): Janela => ({ de: maisDias(j.de, -diasDa(j)), ate: maisDias(j.de, -1) })
const chegou = (v: Viagem) => v.data_chegada ?? v.data_saida

/** Viagens concluídas com valor de frete, pela data de chegada. */
export const noPeriodo = (d: Dados, j: Janela) => d.viagens.filter(v => v.status === 'concluida' && chegou(v) >= j.de && chegou(v) <= j.ate).map(v => analisarViagem(v, d)).filter(a => a.frete != null)

const soma = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0)
export function resumo(as: AnaliseViagem[]) {
  const g = Object.fromEntries(GRUPOS.map(([k]) => [k, soma(as, a => a.grupos[k])])) as Record<Grupo, number>
  const frete = soma(as, a => a.frete ?? 0), total = soma(as, a => a.total), km = soma(as, a => a.km), lucro = frete - total
  return { n: as.length, g, frete, total, km, lucro, margem: frete ? lucro / frete : 0, prejuizos: as.filter(a => a.lucro < 0).length }
}
export type Resumo = ReturnType<typeof resumo>
export function agrupar(as: AnaliseViagem[], chave: (a: AnaliseViagem) => string) {
  const m = new Map<string, AnaliseViagem[]>()
  for (const a of as) { const k = chave(a); m.set(k, [...(m.get(k) ?? []), a]) }
  return [...m].map(([k, x]) => ({ k, as: x, ...resumo(x) }))
}

/** Explica a variação do lucro. As partes somam exatamente a diferença: km rodados, frete por km e cada custo por km. */
export function porque(antes: Resumo, agora: Resumo) {
  if (!antes.km || !agora.km) return []
  const custo = (r: Resumo, k: Grupo) => r.g[k] / r.km
  return [
    { k: 'km', nome: 'Km rodados', v: (agora.km - antes.km) * antes.lucro / antes.km },
    { k: 'frete', nome: 'Frete por km', v: agora.km * (agora.frete / agora.km - antes.frete / antes.km) },
    ...GRUPOS.map(([k, nome]) => ({ k: k as string, nome: nome as string, v: agora.km * (custo(antes, k) - custo(agora, k)) })),
  ]
}

/** Quanto faltou cobrar para cada frete chegar à margem alvo. */
export const faltou = (as: AnaliseViagem[]) => soma(as, a => Math.max(0, a.freteAlvo - a.frete!))
export function rotas(as: AnaliseViagem[]) {
  return agrupar(as, a => a.viagem.destino).map(r => ({ ...r, falta: faltou(r.as), freteKm: r.frete / r.km, minimoKm: soma(r.as, a => a.freteMinimo) / r.km, alvoKm: soma(r.as, a => a.freteAlvo) / r.km }))
}

/** Dias em que o caminhão deveria rodar e ficou parado, com o custo que continua correndo (salário, fixos e parcela). */
export function parados(d: Dados, j: Janela) {
  const p = d.parametros, esperado = diasDa(j) * p.dias_operacao_ano / 365
  return d.caminhoes.filter(c => c.ativo).map(c => {
    const dias = new Set<string>()
    for (const v of d.viagens) {
      if (v.caminhao_id !== c.id || (v.status !== 'concluida' && v.status !== 'em_andamento')) continue
      const fim = v.data_chegada ?? j.ate
      for (let x = v.data_saida > j.de ? v.data_saida : j.de; x <= fim && x <= j.ate; x = maisDias(x, 1)) dias.add(x)
    }
    const k = d.caminhaoCustos.find(x => x.caminhao_id === c.id) ?? semCustoCaminhao()
    const quem = habitual(d, c.id), m = d.motoristaCustos.find(x => x.motorista_id === quem) ?? semCustoMotorista()
    const divide = Math.max(1, caminhoesDe(d, quem).length) // quem cuida de dois caminhões não custa dois salários
    const porDia = (k.ipva_anual + k.seguro_anual + k.outros_anual + (mensalDe(m) / divide + parcelaNoMes(d.financiamentos.find(f => f.caminhao_id === c.id), j.ate)) * 12) / p.dias_operacao_ano
    const parado = Math.max(0, esperado - dias.size)
    return { c, rodou: dias.size, esperado, parado, porDia, custo: parado * porDia, uso: Math.min(1, dias.size / esperado) }
  })
}

/** Diesel e desgaste dos km sem carga, pela proporção prevista em cada viagem. */
export const custoVazio = (as: AnaliseViagem[]) => soma(as, a => (a.grupos.combustivel + a.grupos.manutencao) * parteVazia(a.viagem))
export const parteVazia = (v: Viagem) => v.km_vazio / (v.km_previsto + v.km_vazio)

/** Diesel gasto além do que a média cadastrada do caminhão previa. Negativo é economia. */
export function dieselExtra(d: Dados, as: AnaliseViagem[]) {
  return agrupar(as, a => a.viagem.caminhao_id).flatMap(r => {
    const c = d.caminhoes.find(x => x.id === r.k)!, real = consumoReal(d.lancamentos.filter(l => l.caminhao_id === c.id))
    return real ? [{ c, real, esperado: c.consumo_kml, extra: r.g.combustivel * (1 - real / c.consumo_kml) }] : []
  })
}

/** Notas de oficina e pneus contra a reserva por km. Um período curto oscila: a comparação serve para a tendência. */
export function oficina(d: Dados, as: AnaliseViagem[], j: Janela) {
  return d.caminhoes.map(c => ({ c, reserva: soma(as.filter(a => a.viagem.caminhao_id === c.id), a => a.grupos.manutencao), gasto: soma(d.lancamentos.filter(l => l.caminhao_id === c.id && (l.tipo === 'mecanica' || l.tipo === 'pneus') && l.data >= j.de && l.data <= j.ate), l => l.valor) })).filter(x => x.reserva || x.gasto)
}

/** Efeito de uma alta do diesel sem reajuste do frete. */
export function altaDiesel(as: AnaliseViagem[], alta: number) {
  const perda = soma(as, a => a.grupos.combustivel * alta)
  return { perda, viram: as.filter(a => a.lucro >= 0 && a.lucro < a.grupos.combustivel * alta).length, reajuste: perda / (soma(as, a => a.frete!) || 1) }
}

/** Resultado por semana, da mais antiga para a mais recente. */
export function semanas(d: Dados, hoje: string, n: number) {
  return Array.from({ length: n }, (_, i) => { const ate = maisDias(hoje, -7 * (n - 1 - i)), j = { de: maisDias(ate, -6), ate }; return { ...j, ...resumo(noPeriodo(d, j)) } })
}

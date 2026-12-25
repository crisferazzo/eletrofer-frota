import type { Dados, FeitoOficina } from './tipos'

type D = Pick<Dados, 'oficina' | 'servicos' | 'prestadores'>
const dias = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)
/** O problema voltou: "de" é o serviço que não durou e "para" é o que precisou ser refeito. */
export interface Retorno { de: FeitoOficina; para: FeitoOficina; dias: number; km: number | null }

/**
 * Mesmo serviço, mesmo caminhão, dentro do prazo do serviço: conta como retorno para quem fez o ANTERIOR.
 * No mesmo dia não conta: costuma ser a mesma visita em duas notas (peça e mão de obra).
 */
export function retornos(d: D): Retorno[] {
  const prazo = new Map(d.servicos.map(s => [s.id, s.retorno_dias])), ultimo = new Map<string, FeitoOficina>(), r: Retorno[] = []
  for (const f of [...d.oficina].sort((a, b) => a.data.localeCompare(b.data))) {
    const k = f.caminhao_id + f.servico_id, a = ultimo.get(k), p = prazo.get(f.servico_id), n = a ? dias(a.data, f.data) : 0
    if (a && p && n > 0 && n <= p) r.push({ de: a, para: f, dias: n, km: a.km != null && f.km != null && f.km > a.km ? f.km - a.km : null })
    ultimo.set(k, f)
  }
  return r
}

/** Histórico de cada mecânico em um serviço, na frota toda. Melhor primeiro; quem mais teve retorno vai para o fim. */
export function porServico(d: D, servico: string) {
  const rs = retornos(d).filter(r => r.de.servico_id === servico)
  return d.prestadores.map(p => ({ p, fez: d.oficina.filter(f => f.servico_id === servico && f.prestador_id === p.id).length, voltou: rs.filter(r => r.de.prestador_id === p.id).length }))
    .sort((a, b) => a.voltou - b.voltou || b.fez - a.fez || a.p.nome.localeCompare(b.p.nome))
}

/** Última vez que este caminhão fez este serviço. "voltou" diz se precisar de novo agora já conta como retorno. */
export function ultimaVez(d: D, caminhao: string, servico: string, em: string) {
  const f = d.oficina.filter(x => x.caminhao_id === caminhao && x.servico_id === servico && x.data < em).sort((a, b) => b.data.localeCompare(a.data))[0]
  if (!f) return null
  const n = dias(f.data, em), p = d.servicos.find(s => s.id === servico)?.retorno_dias
  return { feito: f, dias: n, voltou: !!p && n <= p }
}

/** Quem escolher agora: se este caminhão precisa do serviço de novo dentro do prazo, o último conserto já conta como retorno. */
export function avaliar(d: D, caminhao: string, servico: string, em: string) {
  return porServico({ ...d, oficina: [...d.oficina, { id: '', caminhao_id: caminhao, prestador_id: '', servico_id: servico, data: em, km: null }] }, servico)
}

export const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
export const haQuanto = (n: number) => n < 60 ? `${n} dia${n === 1 ? '' : 's'}` : n < 730 ? `${Math.round(n / 30.4)} meses` : `${Math.round(n / 365)} anos`

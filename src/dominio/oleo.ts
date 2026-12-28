import { semAcento } from './oficina'
import type { Caminhao, Dados, Maquina, Oleo } from './tipos'

export const OLEOS: [Oleo, string][] = [['motor', 'Óleo de motor'], ['caixa', 'Óleo de caixa'], ['diferencial', 'Óleo de diferencial']]
export const nomesOleo = (xs?: Oleo[] | null) => OLEOS.filter(([k]) => xs?.includes(k)).map(([, n], i) => i ? n.replace('Óleo de ', '') : n).join(', ')
/** O serviço é troca de óleo? Vale para o nome da lista e para o que a pessoa digitou. "Vazamento de óleo" não é troca. */
export const ehTrocaDeOleo = (servico?: string | null) => { const s = semAcento(servico ?? ''); return /\boleos?\b/.test(s) && !/vazamento|bomba de oleo|radiador/.test(s) }

/** Quando avisar que está perto: km no caminhão, horas na máquina. */
export const PERTO_OLEO = { caminhao: 1000, maquina: 25 }
export type SituacaoOleo = 'sem_registro' | 'sem_intervalo' | 'em_dia' | 'perto' | 'passou'
export interface LinhaOleo { oleo: Oleo; nome: string; ultima: number | null; em: string | null; cada: number | null; rodou: number | null; faltam: number | null; proxima: number | null; situacao: SituacaoOleo }
export type VeiculoOleo = { c: Caminhao; m?: undefined } | { m: Maquina; c?: undefined }

/** Os três óleos de um veículo: a última troca (a do cadastro ou a lançada, o que for mais novo) e quanto falta para a próxima. */
export function oleosDe(d: Pick<Dados, 'trocas'>, x: VeiculoOleo): LinhaOleo[] {
  const v = x.c ?? x.m!, agora = Number(x.c ? x.c.km_atual : x.m!.horimetro), perto = x.c ? PERTO_OLEO.caminhao : PERTO_OLEO.maquina
  const meus = d.trocas.filter(t => x.c ? t.caminhao_id === v.id : t.maquina_id === v.id)
  return OLEOS.map(([oleo, nome]) => {
    const p = v.oleo?.[oleo], cada = p?.cada ? Number(p.cada) : null
    const u = [...(p?.ultima != null || p?.em ? [{ data: p.em ?? '', marca: p.ultima ?? null }] : []), ...meus.filter(t => t.oleos.includes(oleo))].sort((a, b) => a.data.localeCompare(b.data) || Number(a.marca ?? 0) - Number(b.marca ?? 0)).at(-1)
    const ultima = u?.marca != null ? Number(u.marca) : null, proxima = cada && ultima != null ? ultima + cada : null, faltam = proxima == null ? null : Math.round((proxima - agora) * 10) / 10
    return { oleo, nome, ultima, em: u?.data || null, cada, rodou: ultima == null ? null : Math.max(0, Math.round((agora - ultima) * 10) / 10), faltam, proxima, situacao: !u ? 'sem_registro' : faltam == null ? 'sem_intervalo' : faltam <= 0 ? 'passou' : faltam <= perto ? 'perto' : 'em_dia' }
  })
}
/** A frota inteira. Quem está mais atrasado vem primeiro. */
export function mapaOleo(d: Dados) {
  const xs = [...d.caminhoes.filter(c => c.ativo).map((c): VeiculoOleo => ({ c })), ...d.maquinas.filter(m => m.ativo && !m.rascunho).map((m): VeiculoOleo => ({ m }))].map(v => ({ v, l: oleosDe(d, v) }))
  const peso = (l: LinhaOleo[]) => Math.min(...l.map(x => ({ passou: 0, perto: 1, sem_registro: 2, sem_intervalo: 3, em_dia: 4 })[x.situacao]))
  return xs.sort((a, b) => peso(a.l) - peso(b.l))
}

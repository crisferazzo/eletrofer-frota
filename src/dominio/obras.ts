import type { Dados, HorasMaquina, Obra, ObraItem } from './tipos'

/* Hora-máquina. O horímetro conta o motor ligado; parada é o tempo em que a máquina ficou à disposição sem trabalhar. */
export const MOTIVOS = [['chuva', 'Chuva'], ['quebra', 'Quebra da máquina'], ['espera', 'Espera do cliente'], ['outro', 'Outro motivo']] as const
export type Motivo = (typeof MOTIVOS)[number][0]
export const nomeMotivo = (m?: string | null) => MOTIVOS.find(x => x[0] === m)?.[1] ?? ''

const uma = (n: number) => Math.round(n * 10) / 10, cent = (n: number) => Math.round(n * 100) / 100
/** Uma casa, como o horímetro mostra. */
export const horas = (n: number) => uma(n).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' h'
export const trabalhadas = (h: HorasMaquina) => h.final == null ? 0 : uma(h.final - h.inicial)

export const itensDe = (d: Pick<Dados, 'obraItens'>, obra: string) => d.obraItens.filter(i => i.obra_id === obra)
export const aberta = (o: Obra) => o.status === 'planejada' || o.status === 'em_andamento'
export const diaAberto = (d: Pick<Dados, 'obraHoras'>, item: string) => d.obraHoras.find(h => h.obra_maquina_id === item && h.final == null)

/** faltam: horas até o mínimo combinado, cobradas mesmo sem trabalhar. */
export interface ContaItem { trabalhadas: number; espera: number; paradas: number; cobradas: number; faltam: number; horas: number; valor: number }
export function contaItem(i: ObraItem, hs: HorasMaquina[]): ContaItem {
  const meus = hs.filter(h => h.obra_maquina_id === i.id && h.final != null), t = uma(meus.reduce((s, h) => s + trabalhadas(h), 0)), v = i.valores
  const espera = uma(meus.reduce((s, h) => s + (h.parada_motivo === 'espera' ? Number(h.parada_horas) : 0), 0)), paradas = uma(meus.reduce((s, h) => s + Number(h.parada_horas), 0))
  const feitas = uma(t + (v?.cobra_espera ? espera : 0)), cobradas = Math.max(feitas, Number(v?.minimo_horas ?? 0)), porHora = cent(cobradas * Number(v?.valor_hora ?? 0))
  return { trabalhadas: t, espera, paradas, cobradas, faltam: uma(cobradas - feitas), horas: porHora, valor: cent(porHora + Number(v?.transporte ?? 0)) }
}
export interface ContaObra { trabalhadas: number; paradas: number; valor: number; gastos: number; itens: { i: ObraItem; c: ContaItem }[] }
export function contaObra(d: Dados, obra: string): ContaObra {
  const itens = itensDe(d, obra).map(i => ({ i, c: contaItem(i, d.obraHoras) })), ids = new Set(itens.map(x => x.i.id)), s = (f: (c: ContaItem) => number) => cent(itens.reduce((a, x) => a + f(x.c), 0))
  return { itens, trabalhadas: s(c => c.trabalhadas), paradas: s(c => c.paradas), valor: s(c => c.valor), gastos: cent(d.obraGastos.filter(g => ids.has(g.obra_maquina_id ?? '')).reduce((a, g) => a + Number(g.valor), 0)) }
}

/** Outra obra aberta com a mesma máquina ou o mesmo operador. Não impede: a máquina pode mudar de obra no meio do dia. */
export function ocupados(d: Pick<Dados, 'obras' | 'obraItens'>, x: { obra: string; maquina: string; operador: string }) {
  const abertas = new Map(d.obras.filter(o => o.id !== x.obra && aberta(o)).map(o => [o.id, o]))
  const acha = (f: (i: ObraItem) => boolean) => { const i = d.obraItens.find(y => abertas.has(y.obra_id) && f(y)); return i && abertas.get(i.obra_id) }
  return { maquina: acha(i => i.maquina_id === x.maquina), operador: acha(i => i.motorista_id === x.operador) }
}
/** A máquina que a pessoa opera agora ou, sem obra em andamento, a última. */
export function maquinaDe(d: Pick<Dados, 'obras' | 'obraItens' | 'maquinas'>, pessoa: string) {
  const xs = d.obraItens.flatMap(i => { const o = i.motorista_id === pessoa && d.obras.find(x => x.id === i.obra_id); return o ? [{ i, o }] : [] })
  xs.sort((a, b) => +(b.o.status === 'em_andamento') - +(a.o.status === 'em_andamento') || b.o.inicio.localeCompare(a.o.inicio))
  return d.maquinas.find(m => m.id === xs[0]?.i.maquina_id)
}
/** Registros que ainda estão só neste aparelho. */
export const naFila = (d: Pick<Dados, 'lancamentos' | 'obraHoras' | 'obraGastos' | 'movimentos'>) => [...d.lancamentos.filter(l => !l.deposito_id), ...d.obraHoras, ...d.obraGastos.filter(g => !g.deposito_id), ...d.movimentos].filter(x => x.pendente).length
/** O que a pessoa faz na empresa. Cadastro antigo, sem a informação, é de motorista. */
export const funcao = (m?: { dirige?: boolean; opera?: boolean } | null) => m?.opera ? m.dirige === false ? 'Operador' : 'Motorista e operador' : 'Motorista'

/** Dias encerrados desta obra sem assinatura do cliente, ou com horas corrigidas depois dela. */
export const semAssinatura = (d: Dados, obra_id: string) => { const ids = new Set(d.obraItens.filter(i => i.obra_id === obra_id).map(i => i.id)); return d.obraHoras.filter(h => ids.has(h.obra_maquina_id) && h.final != null && !d.obraAssinaturas.some(a => a.dia_id === h.id && Number(a.inicial) === Number(h.inicial) && Number(a.final) === Number(h.final))) }
/** A mesma regra do banco: só conclui com a assinatura e a selfie do cliente em todos os dias. */
export function impedeConcluir(d: Dados, obra_id: string): string | null {
  const n = semAssinatura(d, obra_id).length
  if (!d.obraItens.some(i => i.obra_id === obra_id && d.obraHoras.some(h => h.obra_maquina_id === i.id))) return 'Esta obra ainda não tem horas registradas.'
  return n ? `Para concluir, falta a assinatura com selfie do cliente em ${n} ${n === 1 ? 'dia' : 'dias'}.` : null
}

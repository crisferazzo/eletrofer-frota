import type { Dados, Motorista, Viagem } from './tipos'

const dias = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / 864e5)
const soma = (s: string, n: number) => new Date(Date.parse(s) + n * 864e5).toISOString().slice(0, 10)

/** volta: dia previsto. atraso: dias depois dele. */
export const voltaDe = (v: Viagem) => soma(v.data_saida, v.dias_previstos - 1)
export interface Agenda { rodando: { v: Viagem; volta: string; atraso: number }[]; aSair: { v: Viagem; faltam: number }[]; livres: Motorista[] }
/** Quem está na estrada, quem vai sair e quem não tem viagem. O mais urgente vem primeiro. */
export function agenda(d: Dados, hoje: string): Agenda {
  const rodando = d.viagens.filter(v => v.status === 'em_andamento').map(v => { const volta = voltaDe(v); return { v, volta, atraso: Math.max(0, dias(volta, hoje)) } }).sort((a, b) => a.volta.localeCompare(b.volta))
  const aSair = d.viagens.filter(v => v.status === 'planejada').map(v => ({ v, faltam: dias(hoje, v.data_saida) })).sort((a, b) => a.faltam - b.faltam)
  const ocupados = new Set([...rodando, ...aSair].map(x => x.v.motorista_id))
  return { rodando, aSair, livres: d.motoristas.filter(m => m.ativo && m.dirige !== false && !ocupados.has(m.id)) }
}

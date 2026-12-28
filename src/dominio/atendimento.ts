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

/** Onde há caminhão sem carga: quem volta vazio, quem está parado. O mais urgente primeiro. */
export interface Oportunidade { tipo: 'volta' | 'parado'; caminhao_id: string; motorista_id: string | null; de: string; para: string; quando: string | null; dias: number; v?: Viagem }
export function oportunidades(d: Pick<Dados, 'viagens' | 'caminhoes' | 'atribuicoes'>, hoje: string): Oportunidade[] {
  return d.caminhoes.filter(c => c.ativo).flatMap((c): Oportunidade[] => {
    const vs = d.viagens.filter(v => v.caminhao_id === c.id && v.status !== 'cancelada')
    if (vs.some(v => v.status === 'planejada')) return []
    const roda = vs.find(v => v.status === 'em_andamento'), dono = d.atribuicoes.find(a => a.caminhao_id === c.id && !a.fim)?.motorista_id ?? null
    if (roda) return roda.km_vazio > 0 ? [{ tipo: 'volta', caminhao_id: c.id, motorista_id: roda.motorista_id, de: roda.destino, para: roda.origem, quando: voltaDe(roda), dias: dias(hoje, voltaDe(roda)), v: roda }] : []
    const ult = vs.filter(v => v.data_chegada).sort((a, b) => b.data_chegada!.localeCompare(a.data_chegada!))[0]
    return [{ tipo: 'parado', caminhao_id: c.id, motorista_id: dono, de: ult?.origem ?? '', para: '', quando: ult?.data_chegada ?? null, dias: ult ? Math.max(0, dias(ult.data_chegada!, hoje)) : 0, v: ult }]
  }).sort((a, b) => (a.tipo === 'parado' ? 0 : 1) - (b.tipo === 'parado' ? 0 : 1) || (a.tipo === 'parado' ? b.dias - a.dias : a.dias - b.dias))
}
/** Cliente que já deu frete e está há mais de 30 dias sem dar outro. */
export function clientesSumidos(d: Pick<Dados, 'clientes' | 'fretes' | 'viagens'>, hoje: string) {
  const vs = new Map(d.viagens.filter(v => v.status !== 'cancelada').map(v => [v.id, v])), m = new Map<string, { n: number; ult: Viagem }>()
  for (const f of d.fretes) { const v = vs.get(f.viagem_id); if (!f.cliente_id || !v) continue; const x = m.get(f.cliente_id); m.set(f.cliente_id, { n: (x?.n ?? 0) + 1, ult: !x || v.data_saida > x.ult.data_saida ? v : x.ult }) }
  return d.clientes.filter(c => c.ativo && m.has(c.id)).map(c => ({ c, ...m.get(c.id)!, dias: dias(m.get(c.id)!.ult.data_saida, hoje) })).filter(x => x.dias > 30).sort((a, b) => b.n - a.n || a.dias - b.dias)
}
/** O que a empresa já cobrou no mesmo caminho, do mais novo para o mais antigo. */
export function fretesDaRota(d: Pick<Dados, 'fretes' | 'viagens' | 'clientes'>, igual: (v: Viagem) => boolean) {
  return d.viagens.filter(v => v.status !== 'cancelada' && igual(v)).sort((a, b) => b.data_saida.localeCompare(a.data_saida)).flatMap(v => { const fs = d.fretes.filter(f => f.viagem_id === v.id); return fs.length ? [{ v, valor: fs.reduce((s, f) => s + Number(f.valor), 0), cliente: d.clientes.find(c => c.id === fs[0].cliente_id)?.nome ?? null }] : [] })
}
/** Dias desde o último gasto lançado (ou a saída). Nulo quando ninguém informou. */
export function semLancar(d: Pick<Dados, 'gastosDe'>, v: Viagem, hoje: string): number | null {
  const g = d.gastosDe.find(x => x.viagem_id === v.id)
  return g ? Math.max(0, dias(g.ultimo && g.ultimo > v.data_saida ? g.ultimo : v.data_saida, hoje)) : null
}

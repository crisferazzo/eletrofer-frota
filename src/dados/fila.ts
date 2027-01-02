import { nomeTipo } from '../dominio/gastos'
import type { Recusado, Assinatura, Dados, GastoObra, HorasMaquina, Lancamento, MovimentoDeposito, Oficina, PostoNovo } from '../dominio/tipos'

export type Acao =
  | { tipo: 'lancar'; id: string; user: string; l: Lancamento; foto: Blob | null; oficina?: Oficina; posto?: PostoNovo }
  | { tipo: 'iniciar' | 'concluir'; id: string; user: string; viagem: string; km: number; data: string }
  | { tipo: 'comecar'; id: string; user: string; h: HorasMaquina; foto: Blob | null }
  | { tipo: 'encerrar'; id: string; user: string; h: HorasMaquina; foto: Blob | null }
  | { tipo: 'gasto_obra'; id: string; user: string; g: GastoObra; foto: Blob | null }
  | { tipo: 'abastecer'; id: string; user: string; m: MovimentoDeposito; foto: Blob | null }
  | { tipo: 'assinar'; id: string; user: string; as: Assinatura[]; foto: Blob }
export type Item = Acao & { criado: number; erro?: string }

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open('eletrofer-frota', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('fila', { keyPath: 'id' })
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error)
  })
}
async function op<T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir()
  return new Promise((ok, no) => {
    const t = db.transaction('fila', modo), r = f(t.objectStore('fila'))
    t.oncomplete = () => { db.close(); ok(r.result) }; t.onerror = () => { db.close(); no(t.error) }
  })
}
export const guardar = (a: Item) => op('readwrite', s => s.put(a))
export const remover = (id: string) => op('readwrite', s => s.delete(id))
export const listar = async (user: string) => (await op<Item[]>('readonly', s => s.getAll())).filter(i => i.user === user).sort((a, b) => a.criado - b.criado)

const nu = (n: number, c = 0) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c })
const dia = (s: string) => s.split('-').reverse().join('/')
/** O que foi digitado, para a pessoa poder lançar de novo se precisar. */
function resumo(i: Item): Recusado {
  const [titulo, ...d] = i.tipo === 'lancar' ? [`${nomeTipo(i.l.tipo)}, R$ ${nu(i.l.valor, 2)}`, i.l.litros && `${nu(i.l.litros, 1)} litros`, i.l.km && `km ${nu(i.l.km)}`, i.l.descricao, dia(i.l.data)]
    : i.tipo === 'gasto_obra' ? [`${nomeTipo(i.g.tipo)} da obra, R$ ${nu(i.g.valor, 2)}`, i.g.litros && `${nu(i.g.litros, 1)} litros`, i.g.horimetro && `horímetro ${nu(i.g.horimetro, 1)}`, i.g.descricao, dia(i.g.data)]
    : i.tipo === 'iniciar' || i.tipo === 'concluir' ? [i.tipo === 'iniciar' ? 'Início de viagem' : 'Conclusão de viagem', `km ${nu(i.km)}`, dia(i.data)]
    : i.tipo === 'comecar' || i.tipo === 'encerrar' ? [i.tipo === 'comecar' ? 'Começo do dia' : 'Fim do dia', `horímetro ${nu((i.tipo === 'comecar' ? i.h.inicial : i.h.final)!, 1)}`, dia(i.h.data)]
    : i.tipo === 'abastecer' ? ['Abastecimento no depósito', `${nu(i.m.litros, 1)} litros`, i.m.km && `km ${nu(i.m.km)}`, i.m.bomba != null && `bomba ${nu(i.m.bomba, 1)}`]
    : ['Assinatura do cliente', 'as' in i && (i.as.length === 1 ? '1 dia' : `${i.as.length} dias`)]
  return { id: i.id, titulo: titulo as string, detalhe: d.filter(Boolean).join(', '), erro: i.erro!, criado: i.criado }
}

/** Aplica o que ainda não subiu sobre os dados do servidor, para o motorista ver o que acabou de fazer. */
export function aplicar(d: Dados, fila: Item[]): Dados {
  const r = { ...d, viagens: d.viagens.map(v => ({ ...v })), lancamentos: [...d.lancamentos], prestadores: [...d.prestadores], servicos: [...d.servicos], oficina: [...d.oficina], postos: [...d.postos], movimentos: [...d.movimentos], obras: d.obras.map(o => ({ ...o })), obraHoras: [...d.obraHoras], obraGastos: [...d.obraGastos], obraAssinaturas: [...d.obraAssinaturas], recusados: fila.filter(i => i.erro).map(resumo) }
  for (const i of fila) {
    if (i.erro) continue
    if (i.tipo === 'lancar') { if (!r.lancamentos.some(l => l.id === i.l.id)) { r.lancamentos.unshift({ ...i.l, pendente: true }); if (i.oficina) anotar(r, i.l, i.oficina); if (i.posto) anotarPosto(r, i.l, i.posto) } }
    else if (i.tipo === 'comecar') { if (!r.obraHoras.some(h => h.id === i.h.id)) anotarDia(r, { ...i.h, pendente: true }) }
    else if (i.tipo === 'encerrar') { const h = r.obraHoras.find(x => x.id === i.h.id); if (!h || h.final == null) anotarDia(r, { ...i.h, pendente: true }) }
    else if (i.tipo === 'abastecer') { if (!r.movimentos.some(m => m.id === i.m.id)) r.movimentos.unshift({ ...i.m, pendente: true }) }
    else if (i.tipo === 'assinar') r.obraAssinaturas = [...r.obraAssinaturas.filter(x => !i.as.some(a => a.dia_id === x.dia_id)), ...i.as]
    else if (i.tipo === 'gasto_obra') { if (!r.obraGastos.some(g => g.id === i.g.id)) r.obraGastos.unshift({ ...i.g, pendente: true }) }
    else {
      const v = r.viagens.find(x => x.id === i.viagem)
      if (v && i.tipo === 'iniciar' && v.status === 'planejada') Object.assign(v, { status: 'em_andamento', km_inicial: i.km, data_saida: i.data })
      if (v && i.tipo === 'concluir' && v.status === 'em_andamento') Object.assign(v, { status: 'concluida', km_final: i.km, data_chegada: i.data })
    }
  }
  return r
}

/** Guarda o dia, põe a obra em andamento e avança o horímetro da máquina. */
export function anotarDia(d: Dados, h: HorasMaquina) {
  const k = d.obraHoras.findIndex(x => x.id === h.id), i = d.obraItens.find(x => x.id === h.obra_maquina_id), o = d.obras.find(x => x.id === i?.obra_id), lido = Number(h.final ?? h.inicial)
  if (k < 0) d.obraHoras.unshift(h); else d.obraHoras[k] = h
  if (o?.status === 'planejada') o.status = 'em_andamento'
  d.maquinas = d.maquinas.map(m => m.id === i?.maquina_id && lido > m.horimetro ? { ...m, horimetro: lido } : m)
}
/** O preço que acabou de ser pago já vale para a próxima decisão. */
export function anotarPosto(d: Dados, l: Lancamento, p: PostoNovo) {
  const i = d.postos.findIndex(x => x.id === p.id), a = d.postos[i], x = { ...(a ?? { ...p, ativo: true, preco: null, em: null, n: 0 }) }
  if (x.lat == null) { x.lat = p.lat; x.lon = p.lon }
  if (l.litros && (!x.em || l.data >= x.em)) { x.preco = l.valor / l.litros; x.em = l.data }
  x.n++; if (a) d.postos[i] = x; else d.postos.push(x)
}
/** Inclui o serviço no histórico e, se forem novos, o mecânico e o tipo de serviço nas listas. */
export function anotar(d: Dados, l: Lancamento, o: Oficina) {
  if (!d.prestadores.some(p => p.id === o.prestador.id)) d.prestadores.push({ ...o.prestador, ativo: true })
  if (!d.servicos.some(s => s.id === o.servico.id)) d.servicos.push({ ...o.servico, retorno_dias: 365, ativo: true })
  if (!d.oficina.some(x => x.id === l.id)) d.oficina.push({ id: l.id, caminhao_id: l.caminhao_id!, prestador_id: o.prestador.id, servico_id: o.servico.id, data: l.data, km: l.km })
}

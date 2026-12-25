import type { Dados, Lancamento, Oficina } from '../dominio/tipos'

export type Acao =
  | { tipo: 'lancar'; id: string; user: string; l: Lancamento; foto: Blob | null; oficina?: Oficina }
  | { tipo: 'iniciar' | 'concluir'; id: string; user: string; viagem: string; km: number; data: string }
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

/** Aplica o que ainda não subiu sobre os dados do servidor, para o motorista ver o que acabou de fazer. */
export function aplicar(d: Dados, fila: Item[]): Dados {
  const r = { ...d, viagens: d.viagens.map(v => ({ ...v })), lancamentos: [...d.lancamentos], prestadores: [...d.prestadores], servicos: [...d.servicos], oficina: [...d.oficina] }
  for (const i of fila) {
    if (i.erro) continue
    if (i.tipo === 'lancar') { if (!r.lancamentos.some(l => l.id === i.l.id)) { r.lancamentos.unshift({ ...i.l, pendente: true }); if (i.oficina) anotar(r, i.l, i.oficina) } }
    else {
      const v = r.viagens.find(x => x.id === i.viagem)
      if (v && i.tipo === 'iniciar' && v.status === 'planejada') Object.assign(v, { status: 'em_andamento', km_inicial: i.km, data_saida: i.data })
      if (v && i.tipo === 'concluir' && v.status === 'em_andamento') Object.assign(v, { status: 'concluida', km_final: i.km, data_chegada: i.data })
    }
  }
  return r
}

/** Inclui o serviço no histórico e, se forem novos, o mecânico e o tipo de serviço nas listas. */
export function anotar(d: Dados, l: Lancamento, o: Oficina) {
  if (!d.prestadores.some(p => p.id === o.prestador.id)) d.prestadores.push({ ...o.prestador, ativo: true })
  if (!d.servicos.some(s => s.id === o.servico.id)) d.servicos.push({ ...o.servico, retorno_dias: 365, ativo: true })
  if (!d.oficina.some(x => x.id === l.id)) d.oficina.push({ id: l.id, caminhao_id: l.caminhao_id, prestador_id: o.prestador.id, servico_id: o.servico.id, data: l.data, km: l.km })
}

import type { Viagem } from './tipos'

/** Para começar a lista. As cargas que a empresa já levou vêm antes. */
export const CARGAS = ['Máquinas e equipamentos', 'Betoneiras', 'Andaimes', 'Geradores', 'Compressores', 'Ferragens', 'Ferro e aço', 'Material de construção', 'Madeira', 'Areia e brita', 'Grãos', 'Adubo e ração', 'Carga paletizada', 'Carga geral']
const k = (s: string) => s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** As mais usadas primeiro; no empate, a mais recente. Escritas diferentes da mesma carga contam juntas. */
export function listaCargas(vs: Pick<Viagem, 'carga' | 'data_saida' | 'status'>[], max = 8): { usadas: string[]; outras: string[] } {
  const m = new Map<string, { nome: string; n: number; em: string }>()
  for (const v of vs) { if (!v.carga?.trim() || v.status === 'cancelada') continue; const c = k(v.carga), a = m.get(c); m.set(c, { nome: a && a.em > v.data_saida ? a.nome : v.carga.trim(), n: (a?.n ?? 0) + 1, em: a && a.em > v.data_saida ? a.em : v.data_saida }) }
  const usadas = [...m.values()].sort((a, b) => b.n - a.n || b.em.localeCompare(a.em)).slice(0, max).map(x => x.nome)
  return { usadas, outras: CARGAS.filter(x => !usadas.some(u => k(u) === k(x))) }
}

/* Cidades do Brasil para os campos de saída e destino. A lista completa fica em dados/cidades.ts e só é baixada quando alguém toca no campo. */

const plano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
/** Escrita como o app usa: "Curitiba, PR". */
export const cidadeCerta = (s: string) => /^.+, [A-Z]{2}$/.test(s.trim())

export interface Cidades { nomes: string[]; chaves: string[] }
/** "São PauloSP;..." em ordem de população, a maior primeiro. */
export function lerCidades(t: string): Cidades { const nomes = t.split(';').map(x => `${x.slice(0, -2)}, ${x.slice(-2)}`); return { nomes, chaves: nomes.map(plano) } }

/** Opções para o que foi digitado: nome igual, começo do nome, começo de outra palavra. Em cada grupo, primeiro as que a frota já usa e depois as maiores. */
export function acharCidades(q: string, c: Cidades | null, usadas: string[], n = 6): string[] {
  const k = plano(q); if (!k) return usadas.slice(0, n)
  const nota = (x: string) => x === k || x.slice(0, -3) === k ? 0 : x.startsWith(k) ? 1 : x.includes(' ' + k) ? 2 : 3
  const grupos: string[][] = [[], [], []], ja = new Set<string>(), entra = (nome: string, chave: string) => { const g = nota(chave); if (g < 3 && !ja.has(nome)) { ja.add(nome); grupos[g].push(nome) } }
  for (const u of usadas) entra(u, plano(u))
  if (c && k.length > 1) for (let i = 0; i < c.nomes.length; i++) entra(c.nomes[i], c.chaves[i])
  return grupos.flat().slice(0, n)
}
/** Nome inteiro digitado sem a sigla ou sem acento vira a forma certa, se não houver dúvida de qual cidade é. */
export function completar(q: string, c: Cidades | null, usadas: string[]): string | null {
  const k = plano(q); if (!k) return null
  const bate = (nome: string) => { const x = plano(nome); return x === k || x.slice(0, -3) === k }
  const u = usadas.filter(bate); if (u.length === 1) return u[0]
  const l = c ? c.nomes.filter((_, i) => c.chaves[i] === k || c.chaves[i].slice(0, -3) === k) : []
  return l.length === 1 ? l[0] : null
}
/** Cidades das viagens da frota, da mais usada para a menos usada. */
export function cidadesUsadas(vs: { origem: string; destino: string }[]): string[] {
  const n = new Map<string, number>(); for (const v of vs) for (const x of [v.origem.trim(), v.destino.trim()]) if (cidadeCerta(x)) n.set(x, (n.get(x) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1]).map(x => x[0])
}

/* Trecho de cada frete -------------------------------------------------------------------------------------------------- */
const nome = (s: string) => s.split(',')[0].trim()
/** "Curitiba → São Paulo" em [de, para]. Texto livre, de antes, devolve null. */
export const partesDoTrecho = (t: string): [string, string] | null => { const p = t.split('→'); return p.length === 2 ? [p[0].trim(), p[1].trim()] : null }
/** De onde a onde vai cada frete. O primeiro faz o caminho da viagem; os seguintes saem de onde o anterior parou e voltam para a saída. O que foi escrito à mão manda. */
export function trechos(xs: string[], origem: string, destino: string): [string, string][] {
  let onde = origem
  return xs.map((t, i) => { const p = partesDoTrecho(t), de = p?.[0] || onde, para = p?.[1] || (i === 0 || plano(nome(de)) === plano(nome(origem)) ? destino : origem); onde = para; return [de, para] })
}
export const escreveTrecho = ([a, b]: [string, string]) => a.trim() && b.trim() ? `${nome(a)} → ${nome(b)}` : ''

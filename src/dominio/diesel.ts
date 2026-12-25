import { consumoDe } from './custos'
import { decodifica, distKm, onde, type Ponto } from './rota'
import type { Caminhao, Dados, Posto, RotaViagem, Viagem } from './tipos'

/** Onde abastecer: quanto diesel resta, até onde ele leva e qual posto do caminho sai mais barato. Usado pelo app e pelo servidor. */

/** Preço com mais de 45 dias já não serve para decidir. */
export const PRECO_VALE = 45
/** Reserva que a conta nunca gasta: o consumo muda com carga, serra e vento. */
const RESERVA = .12
const DIA = 864e5

export interface Tanque { litros: number; capacidade: number; consumo: number; km: number; base: 'cheio' | 'medidor' }
/** Diesel no tanque agora: parte do último "completei" (ou do que o motorista informou), desconta o que rodou e soma o que entrou. */
export function tanque(d: Pick<Dados, 'lancamentos'>, c: Caminhao, kmAgora = c.km_atual): Tanque | null {
  const cap = c.tanque_litros
  if (!cap) return null
  const ls = d.lancamentos.filter(l => l.caminhao_id === c.id && l.tipo === 'combustivel' && l.km != null && l.litros).sort((a, b) => a.km! - b.km! || +a.tanque_cheio - +b.tanque_cheio)
  const consumo = consumoDe(c, ls), cheio = ls.filter(l => l.tanque_cheio).at(-1), med = c.medidor_km != null && c.medidor_litros != null && c.medidor_km >= (cheio?.km ?? 0) ? { km: c.medidor_km, litros: c.medidor_litros, em: c.medidor_em ?? '' } : null
  if (!cheio && !med) return null
  let km = med ? med.km : cheio!.km!, litros = med ? +med.litros : cap
  // Com o mesmo km, vale a ordem em que foi anotado: o medidor já inclui o que entrou antes dele
  for (const l of ls) if (l.km! > km || (l.km === km && !l.tanque_cheio && (!med || (l.criado_em ?? '') > med.em))) { litros = Math.max(0, litros - (l.km! - km) / consumo); litros = Math.min(cap, litros + l.litros!); km = l.km! }
  return { litros: Math.max(0, litros - Math.max(0, kmAgora - km) / consumo), capacidade: cap, consumo, km: Math.max(km, kmAgora), base: med ? 'medidor' : 'cheio' }
}

/* Postos no caminho ----------------------------------------------------------------------------------------------------- */
/** km: quanto falta até ele. preco nulo: ninguém da frota abasteceu lá há pouco tempo. */
export interface Parada { id: string | null; nome: string; km: number; desvio: number; preco: number | null; em: string | null; ponto: Ponto; volta: boolean }
export const precoVale = (p: Posto, hoje: string) => p.preco != null && p.em && (Date.parse(hoje) - Date.parse(p.em)) / DIA <= PRECO_VALE ? +p.preco : null
const cache = new WeakMap<object, { ps: Ponto[]; total: number }>()
const desenho = (r: RotaViagem) => { let x = cache.get(r); if (!x) { const ps = decodifica(r.linha); cache.set(r, x = { ps, total: ps.length > 1 ? onde(ps, ps[0]).faltaKm : 0 }) } return x }

/** Postos à frente, da posição atual até o fim: o resto da ida e, se o caminhão volta pela mesma estrada, a volta. */
export function paradas(r: RotaViagem, postos: Posto[], hoje: string, feitoKm: number, voltando: boolean, temVolta: boolean): { lista: Parada[]; faltaKm: number } {
  const { ps, total } = desenho(r), lista: Parada[] = []
  if (ps.length < 2) return { lista, faltaKm: 0 }
  const add = (id: string | null, nome: string, ponto: Ponto, preco: number | null, em: string | null, raio: number) => {
    const o = onde(ps, ponto); if (o.foraKm > raio) return
    const no = total - o.faltaKm, x = { id, nome, ponto, preco, em, desvio: o.foraKm }
    if (voltando) { if (no < feitoKm - .3) lista.push({ ...x, km: feitoKm - no, volta: true }); return }
    if (no > feitoKm + .3) lista.push({ ...x, km: no - feitoKm, volta: false })
    if (temVolta) lista.push({ ...x, km: total - feitoKm + total - no, volta: true })
  }
  const meus = postos.filter(p => p.ativo && p.lat != null && p.lon != null)
  for (const p of meus) { const v = precoVale(p, hoje); add(p.id, p.nome, [+p.lat!, +p.lon!], v, v == null ? null : p.em, 3) }
  for (const [nome, la, lo] of r.postos ?? []) if (!meus.some(p => distKm([+p.lat!, +p.lon!], [la, lo]) < .35)) add(null, nome, [la, lo], null, null, 1)
  return { lista: lista.sort((a, b) => a.km - b.km), faltaKm: voltando ? feitoKm : total - feitoKm + (temVolta ? total : 0) }
}

/* Decisão --------------------------------------------------------------------------------------------------------------- */
export type Nivel = 'ok' | 'planeje' | 'agora' | 'critico'
/** por: litros a colocar no melhor posto. depois: posto ainda mais barato adiante, que muda o quanto vale colocar agora. */
export interface Plano { nivel: Nivel; tanque: Tanque; autonomia: number; alcance: number; faltaKm: number; melhor: Parada | null; por: number; encher: boolean; depois: Parada | null; economia: number; proximo: Parada | null; ultimo: Parada | null; lista: Parada[] }
const PERTO = 40

export function planejar(t: Tanque, lista: Parada[], faltaKm: number, media: number): Plano {
  const autonomia = t.litros * t.consumo, folga = t.capacidade * RESERVA, alcance = Math.max(0, (t.litros - folga) * t.consumo)
  const base: Plano = { nivel: 'ok', tanque: t, autonomia, alcance, faltaKm, melhor: null, por: 0, encher: false, depois: null, economia: 0, proximo: lista[0] ?? null, ultimo: null, lista }
  if (alcance >= faltaKm) return base
  const da = lista.filter(p => p.km <= alcance), pago = da.filter(p => p.preco != null)
  base.ultimo = da.at(-1) ?? null
  // Nenhum posto antes da reserva: vale o mais próximo
  if (!da.length) return { ...base, nivel: alcance < PERTO ? 'critico' : 'planeje', melhor: lista[0] ?? null }
  if (!pago.length) return { ...base, nivel: base.ultimo!.km <= PERTO ? 'agora' : 'planeje' }
  const menor = Math.min(...pago.map(p => p.preco!)), melhor = pago.find(p => p.preco! <= menor + .02)!
  const chega = t.litros - melhor.km / t.consumo, cheio = t.capacidade * .97 - chega
  const depois = lista.filter(p => p.preco != null && p.preco < melhor.preco! - .04 && p.km > alcance && p.km - melhor.km <= (t.capacidade - folga) * t.consumo).sort((a, b) => a.km - b.km)[0] ?? null
  // Parar por menos de 15% do tanque não compensa o tempo
  const por = Math.max(Math.min(cheio, t.capacidade * .15), Math.ceil(Math.min(cheio, depois ? (depois.km - melhor.km) / t.consumo + folga - chega : cheio) / 10) * 10)
  // Só há economia certa sobre os litros que ele precisaria comprar de qualquer jeito
  const preciso = Math.min(por, Math.max(0, faltaKm / t.consumo - (t.litros - folga)))
  return { ...base, nivel: melhor.km <= PERTO ? 'agora' : 'planeje', melhor, por: Math.round(por / 10) * 10, encher: !depois, depois, economia: Math.max(0, (media - melhor.preco!) * preciso) }
}

/** Ida ou volta, pela posição: 3 km no sentido contrário bastam para virar. */
export interface Sentido { ref: number; volta: boolean }
export function sentido(s: Sentido | null, feitoKm: number, volta: boolean): Sentido {
  if (!s) return { ref: feitoKm, volta }
  if (s.volta ? feitoKm > s.ref + 3 : feitoKm < s.ref - 3) return { ref: feitoKm, volta: !s.volta }
  return { ref: s.volta ? Math.min(s.ref, feitoKm) : Math.max(s.ref, feitoKm), volta: s.volta }
}

/** Preço médio que a frota vem pagando, para comparar. */
export function precoMedio(postos: Posto[], hoje: string, padrao: number) { const v = postos.map(p => precoVale(p, hoje)).filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : padrao }

export type Falta = 'rota' | 'tanque' | 'medida'
/** gps: distância já feita na rota pela posição do celular. Sem ela, usa o último km informado. */
export function dieselDaViagem(d: Pick<Dados, 'lancamentos' | 'caminhoes' | 'postos' | 'rotas' | 'parametros'>, v: Viagem, hoje: string, gps?: { feitoKm: number; voltando: boolean }): Plano | Falta {
  const c = d.caminhoes.find(x => x.id === v.caminhao_id), r = d.rotas.find(x => x.viagem_id === v.id)
  if (!c?.tanque_litros) return 'tanque'
  const ini = v.km_inicial ?? c.km_atual, total = r ? desenho(r).total : v.km_previsto, temVolta = v.km_vazio >= v.km_previsto * .6
  const rodou = Math.max(0, Math.max(...d.lancamentos.filter(l => l.viagem_id === v.id && l.km).map(l => l.km!), c.km_atual, ini) - ini)
  const voltando = gps ? gps.voltando : v.status === 'em_andamento' && temVolta && rodou > total * 1.03
  const feitoKm = gps ? gps.feitoKm : Math.max(0, Math.min(total, voltando ? total * 2 - rodou : rodou))
  const t = tanque(d, c, Math.max(ini + (gps ? (voltando ? total * 2 - feitoKm : feitoKm) : 0), ini + rodou))
  if (!t) return 'medida'
  if (!r) return 'rota'
  const { lista, faltaKm } = paradas(r, d.postos, hoje, feitoKm, voltando, temVolta && !voltando)
  return planejar(t, lista, faltaKm, precoMedio(d.postos, hoje, +d.parametros.preco_diesel))
}

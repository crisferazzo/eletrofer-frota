import type { Caminhao } from './tipos'

export const CABINES = { leve: 'Leve, tipo Delivery ou Accelo', media: 'Média, tipo Constellation ou Atego', alta: 'Alta, tipo FH ou Actros', bicuda: 'Com capô na frente' } as const
export const CARROCERIAS = { carga_seca: 'Carga seca', prancha: 'Prancha', guindaste: 'Guindaste (munck)', bau: 'Baú', sider: 'Sider', graneleiro: 'Graneleiro', basculante: 'Basculante', tanque: 'Tanque', cavalo: 'Só o cavalo' } as const
export type Cabine = keyof typeof CABINES
export type Carroceria = keyof typeof CARROCERIAS
export const CORES: [string, string][] = [['#f4f5f6', 'Branco'], ['#b9bdc2', 'Prata'], ['#5d6268', 'Cinza'], ['#17181a', 'Preto'], ['#c3161c', 'Vermelho'], ['#6d1420', 'Vinho'], ['#e8590c', 'Laranja'], ['#f2b705', 'Amarelo'], ['#1f7a3d', 'Verde'], ['#1c5fc4', 'Azul'], ['#14284f', 'Azul-escuro'], ['#d8c7a3', 'Bege']]
export const nomeCor = (cor?: string | null) => CORES.find(c => c[0] === (cor ?? CORES[0][0]))?.[1] ?? 'Outra cor'

export interface Visual { cabine: Cabine; carroceria: Carroceria; cor: string; eixos: number; grade: number }

const limpo = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Tipo de cabine pelo nome do modelo. Quando o nome não ajuda, decide pelos eixos. */
export function cabineDe(modelo: string, eixos: number): Cabine {
  const m = limpo(modelo)
  if (/\b(l|ls|lk|lb)?[- ]?(1113|1313|1513|1518|1620|1618|1622|2318|2324|1634|1938)\b|\bnl ?\d|\b(t|113|112|124|142) ?h?w?\b.*bicud|bicud|\b(f|vm)?-?(11000|12000|13000|14000)\b|\bt ?1?1[2-4]\b|argosy|cascadia|\bkw\b|peterbilt/.test(m)) return 'bicuda'
  if (/delivery|accelo|\bvuc\b|daily|\bhr\b|sprinter|\bcargo ?(8|11)\d\d\b|\b(8|9|10|11)[.-]?1[0-9]0\b|\b(710|712|715|815|816|915|1016|1016)\b|jac|bongo|iveco ?(35|45|55|70)|\bf-?(350|4000)\b/.test(m)) return 'leve'
  if (/\bfh\b|\bfh ?\d|\bfm ?x?\b|\bfm ?\d|actros|axor|\b[rsgp] ?-?\d{3}\b|\bxf\b|\bxg\b|s-?way|hi-?way|stralis|meteor|\btgx\b|\btgs\b|highline|streamline/.test(m)) return 'alta'
  if (/constellation|worker|atego|tector|cargo|\bvm\b|\bvm ?\d|\bcf\b|\blf\b|\b\d{2}[.-]?\d{3}\b/.test(m)) return 'media'
  return eixos >= 5 ? 'alta' : 'media'
}
/** Desenho da grade dianteira, um para cada família de caminhão. */
export function gradeDe(modelo: string) {
  const m = limpo(modelo)
  return /volvo|\bfh|\bfm|\bvm\b|\bnl/.test(m) ? 1 : /scania|\b[rsgp] ?-?\d{3}\b|\b(112|113|124)\b/.test(m) ? 2 : /mercedes|\bmb\b|actros|axor|atego|accelo|\b(1113|1313|1620|1938|710)\b/.test(m) ? 3 : /iveco|stralis|tector|daily|way/.test(m) ? 4 : /\bdaf\b|\bxf\b|\bcf\b/.test(m) ? 5 : 0
}
export const visualDe = (c: Pick<Caminhao, 'modelo' | 'eixos' | 'cor' | 'carroceria' | 'cabine'>): Visual => ({ cabine: c.cabine ?? cabineDe(c.modelo, c.eixos), carroceria: c.carroceria ?? 'carga_seca', cor: c.cor ?? CORES[0][0], eixos: Math.min(9, Math.max(2, c.eixos || 2)), grade: gradeDe(c.modelo) })
export const chaveDe = (v: Visual) => [v.cabine, v.carroceria, v.cor.slice(1), v.eixos, v.grade].join('-')

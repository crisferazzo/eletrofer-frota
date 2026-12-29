/* Número implausível. O que é estranho volta como aviso, para a pessoa conferir antes de gravar; o que é
   impossível vira erro. Os mesmos tetos valem no banco (migração 22), para quem chama a API sem as telas. */

export const TETO = { precoMin: 2, precoMax: 20, valor: 100000, kmSalto: 30000, kmRecuo: 3000, horimetroSalto: 2000 }

const nu = (n: number, c = 0) => n.toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c })
const reais = (n: number) => 'R$ ' + nu(n, 2)

/** Para o escritório, que corrige o que os outros não podem: o impossível também vira só aviso. */
export function branda(f: () => string[]): string[] {
  try { return f() } catch (e) { return [(e as Error).message] }
}

const ALTO: Record<string, number> = { combustivel: 10000, pedagio: 2000, alimentacao: 500, estacionamento: 500, limpeza: 1000 }
export function valorGasto(valor: number, tipo: string): string[] {
  if (valor > TETO.valor) throw new Error(`Valor alto demais: ${reais(valor)}. Confira os centavos.`)
  return valor > (ALTO[tipo] ?? 5000) ? [`Valor de ${reais(valor)}: é alto para este tipo de gasto.`] : []
}

export function diesel(valor: number, litros: number, normal?: number, tanque?: number | null): string[] {
  const p = valor / litros, r: string[] = []
  if (p < TETO.precoMin || p > TETO.precoMax) throw new Error(`Dá ${reais(p)} por litro. Confira o valor pago e os litros.`)
  if (normal && (p < normal * .7 || p > normal * 1.35)) r.push(`Dá ${reais(p)} por litro. O normal é ${reais(normal)}.`)
  return [...r, ...cabe(litros, tanque)]
}
export const cabe = (litros: number, tanque?: number | null) => tanque && litros > tanque * 1.03 ? [`${nu(litros)} litros, e o tanque leva ${nu(tanque)}.`] : []

/** Km digitado num gasto ou abastecimento, contra o último registro do caminhão (0: ainda não há). */
export function kmPainel(km: number, ultimo: number, aviso = 3000): string[] {
  if (!ultimo) return []
  if (km < ultimo - TETO.kmRecuo) throw new Error(`O km parece baixo. O último registro do caminhão foi ${nu(ultimo)}. Se ele estiver errado, fale com o escritório.`)
  if (km > ultimo + TETO.kmSalto) throw new Error(`O km parece alto demais. O último registro do caminhão foi ${nu(ultimo)}.`)
  return km > ultimo + aviso || km < ultimo - aviso ? [`O último km do caminhão foi ${nu(ultimo)} e você digitou ${nu(km)}.`] : []
}

/** Km ao concluir a viagem, contra o que ela deveria rodar (ida e volta). */
export function kmRodado(km: number, inicial: number, previsto: number): string[] {
  const r = km - inicial
  if (r > TETO.kmSalto) throw new Error(`Confira o km do painel. A viagem começou com ${nu(inicial)}.`)
  if (previsto > 0) return r > previsto * 1.5 + 200 || r < previsto * .5 ? [`A viagem rodou ${nu(r)} km, e a previsão era de ${nu(previsto)} km.`] : []
  return r > 5000 ? [`A viagem rodou ${nu(r)} km.`] : []
}

/** Leitura do horímetro contra a última conhecida (0: ainda não há). */
export function horimetro(n: number, ultimo: number, aviso = 50): string[] {
  if (!ultimo) return []
  if (n > ultimo + TETO.horimetroSalto) throw new Error(`O horímetro parece errado. O último registro foi ${nu(ultimo, 1)}. Confira a vírgula.`)
  return n > ultimo + aviso ? [`O último horímetro foi ${nu(ultimo, 1)} e você digitou ${nu(n, 1)}.`] : []
}

export const jornada = (horas: number) => horas > 14 ? [`São ${nu(horas, 1)} horas trabalhadas em um dia.`] : []

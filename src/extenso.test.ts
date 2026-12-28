import { expect, it } from 'vitest'
import { reais } from './extenso'
it('escreve o valor por extenso', () => {
  const t: [number, string][] = [[1, 'um real'], [.5, 'cinquenta centavos'], [100, 'cem reais'], [121.01, 'cento e vinte e um reais e um centavo'], [1000, 'mil reais'], [1005, 'mil e cinco reais'], [1200, 'mil e duzentos reais'], [1234.56, 'mil duzentos e trinta e quatro reais e cinquenta e seis centavos'], [38400, 'trinta e oito mil e quatrocentos reais'], [1000000, 'um milhão de reais'], [2350010, 'dois milhões, trezentos e cinquenta mil e dez reais']]
  for (const [v, x] of t) expect(reais(v)).toBe(x)
})

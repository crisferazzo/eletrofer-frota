import { expect, it } from 'vitest'
import { branda, diesel, horimetro, jornada, kmPainel, kmRodado, valorGasto } from './plausivel'

it('horímetro sem a vírgula é recusado; um salto grande pede confirmação', () => {
  expect(() => horimetro(62405, 6240.2)).toThrow('vírgula')
  expect(horimetro(6340, 6240.2)).toHaveLength(1)
  expect(horimetro(6245, 6240.2)).toEqual([])
  expect(horimetro(5000, 0)).toEqual([]) // máquina sem leitura anterior
  expect(jornada(9)).toEqual([])
  expect(jornada(18)).toHaveLength(1)
})
it('R$ 5.000 por 3 litros é recusado; preço fora do normal pede confirmação', () => {
  expect(() => diesel(5000, 3, 6.1)).toThrow('por litro')
  expect(diesel(1000, 100, 6.1)).toHaveLength(1)
  expect(diesel(610, 100, 6.1, 600)).toEqual([])
  expect(diesel(4270, 700, 6.1, 600)).toHaveLength(1) // não cabe no tanque
  expect(() => valorGasto(5000000, 'pedagio')).toThrow()
  expect(valorGasto(900, 'alimentacao')).toHaveLength(1)
  expect(valorGasto(90, 'alimentacao')).toEqual([])
  expect(branda(() => valorGasto(200000, 'mecanica'))).toHaveLength(1)
})
it('km do painel e km rodado na viagem', () => {
  expect(() => kmPainel(3242000, 323335)).toThrow('alto')
  expect(() => kmPainel(32424, 323335)).toThrow('baixo')
  expect(kmPainel(328000, 323335)).toHaveLength(1)
  expect(kmPainel(324000, 323335)).toEqual([])
  expect(kmPainel(100, 0)).toEqual([])
  expect(() => kmRodado(3242000, 323335, 1200)).toThrow()
  expect(kmRodado(333335, 323335, 1200)).toHaveLength(1)
  expect(kmRodado(323400, 323335, 1200)).toHaveLength(1) // rodou pouco demais
  expect(kmRodado(324600, 323335, 1200)).toEqual([])
})

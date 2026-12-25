import { expect, it } from 'vitest'
import { encaixe, mola } from './movimento'

const folha = { x: 0, y: 200, w: 390, h: 644 }
it('a janela cabe exatamente no botão de onde saiu', () => {
  const o = { x: 230, y: 700, w: 140, h: 48 }, e = encaixe(o, folha)
  expect(folha.x + e.dx).toBeCloseTo(230); expect(folha.y + e.dy).toBe(700)
  expect(folha.w * e.s).toBeCloseTo(140); expect((folha.h - e.corte) * e.s).toBeCloseTo(48)
})
it('linha mais larga que a gaveta: não amplia, só recorta a faixa da linha', () => {
  const e = encaixe({ x: 260, y: 300, w: 1140, h: 52 }, { x: 840, y: 0, w: 600, h: 900 })
  expect(e).toEqual({ dx: -40, dy: 300, s: 1, corte: 848 }) // termina alinhada ao fim da linha
})
it('item mais alto que a janela não gera recorte negativo', () => expect(encaixe({ x: 0, y: 0, w: 390, h: 800 }, folha).corte).toBe(0))
it('a mola começa em 0, termina em 1 e quase não passa do ponto', () => {
  for (const z of [.88, 1]) { const m = mola(z); expect(m[0]).toBe(0); expect(m.at(-1)).toBe(1); expect(Math.max(...m)).toBeLessThan(1.01); expect(m[39]).toBeGreaterThan(.99) }
})

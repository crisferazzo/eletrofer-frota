import { expect, it } from 'vitest'
import { docValido, enquadra, formataDoc, limpaDoc, type Ponto } from './ficha'
it('confere e escreve CPF e CNPJ', () => {
  expect(['52998224725', '11222333000181', '12ABC34501DE35'].map(docValido)).toEqual([true, true, true]); expect(['52998224724', '11111111111', '11222333000180', '123', ''].map(docValido)).toEqual([false, false, false, false, false])
  expect(formataDoc('52998224725')).toBe('529.982.247-25'); expect(formataDoc(limpaDoc('11.222.333/0001-81'))).toBe('11.222.333/0001-81')
})
it('enquadra a assinatura sem deformar, dentro da caixa e do limite do banco', () => {
  const nums = (t: string) => [...t.matchAll(/(\d+) (\d+)/g)].map(m => [+m[1], +m[2]]), ok = (t: string) => { expect(t).toMatch(/^M[ML0-9 ]+$/); for (const [x, y] of nums(t)) { expect(x).toBeLessThanOrEqual(600); expect(y).toBeLessThanOrEqual(220) } }
  // quadrado de 100 x 100, em qualquer lugar da tela, continua quadrado
  const q = enquadra([[[250, 600], [350, 600], [350, 700], [250, 700]]]), n = nums(q); ok(q); expect(n[1][0] - n[0][0]).toBe(196); expect(n[2][1] - n[1][1]).toBe(196)
  expect(enquadra([])).toBe(''); ok(enquadra([[[5, 5]]]))
  const longa = enquadra(Array.from({ length: 40 }, (_, j) => Array.from({ length: 400 }, (_, i): Ponto => [i, 300 + 100 * Math.sin(i + j)]))); ok(longa); expect(longa.length).toBeLessThanOrEqual(15900); expect(longa.length).toBeGreaterThan(2000)
})

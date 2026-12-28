import { expect, it } from 'vitest'
import { docValido, formataDoc, limpaDoc } from './ficha'
it('confere e escreve CPF e CNPJ', () => {
  expect(['52998224725', '11222333000181', '12ABC34501DE35'].map(docValido)).toEqual([true, true, true]); expect(['52998224724', '11111111111', '11222333000180', '123', ''].map(docValido)).toEqual([false, false, false, false, false])
  expect(formataDoc('52998224725')).toBe('529.982.247-25'); expect(formataDoc(limpaDoc('11.222.333/0001-81'))).toBe('11.222.333/0001-81')
})

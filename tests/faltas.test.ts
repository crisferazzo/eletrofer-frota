import { describe, expect, it } from 'vitest'
import { Falta, Faltas, junta } from '../src/faltas'

const falta = (campo: string) => () => { throw new Falta(campo, 'Preencha este campo.', `Preencha o campo "${campo}".`) }

describe('junta', () => {
  it('devolve os valores quando tudo passa', () => {
    expect(junta({ nome: () => 'Caminhão', eixos: () => 3 })).toEqual({ nome: 'Caminhão', eixos: 3 })
  })
  it('reclama de todos os campos de uma vez, na ordem das regras', () => {
    let erro: unknown
    try { junta({ modelo: falta('f-modelo'), ano: () => 2020, km: falta('f-km') }) } catch (e) { erro = e }
    expect(erro).toBeInstanceOf(Faltas)
    expect((erro as Faltas).lista.map(f => f.campo)).toEqual(['f-modelo', 'f-km'])
    expect((erro as Faltas).message).toBe('Preencha o campo "f-modelo". Preencha o campo "f-km".')
  })
  it('não segue para o que vem depois quando há falta', () => {
    let salvou = false
    expect(() => { junta({ nome: falta('f-nome') }); salvou = true }).toThrow(Faltas)
    expect(salvou).toBe(false)
  })
  it('erro que não é de campo passa direto', () => {
    expect(() => junta({ a: falta('f-a'), b: () => { throw new Error('Sem sinal') } })).toThrow('Sem sinal')
  })
})

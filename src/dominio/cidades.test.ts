import { describe, expect, it } from 'vitest'
import lista from '../dados/cidades'
import { acharCidades, cidadesUsadas, completar, escreveTrecho, lerCidades, trechos } from './cidades'

const c = lerCidades(lista)
describe('cidades', () => {
  it('tem todos os municípios, no formato do app', () => { expect(c.nomes.length).toBeGreaterThanOrEqual(5570); expect(c.nomes[0]).toBe('São Paulo, SP'); expect(c.nomes.every(x => /^.{2,}, [A-Z]{2}$/.test(x))).toBe(true); expect(new Set(c.nomes).size).toBe(c.nomes.length) })
  it('acha sem acento, pela metade e com a sigla', () => {
    expect(acharCidades('sao pau', c, [])[0]).toBe('São Paulo, SP'); expect(acharCidades('floria', c, [])[0]).toBe('Florianópolis, SC')
    expect(acharCidades('porto alegre/rs', c, [])[0]).toBe('Porto Alegre, RS'); expect(acharCidades('santos', c, [])[0]).toBe('Santos, SP'); expect(acharCidades('camboriu', c, [])).toContain('Balneário Camboriú, SC') })
  it('mostra primeiro as da frota', () => { expect(acharCidades('ca', c, ['Cascavel, PR'])[0]).toBe('Cascavel, PR'); expect(acharCidades('', c, ['Cascavel, PR'])).toEqual(['Cascavel, PR']); expect(acharCidades('zzzz', c, [])).toEqual([]) })
  it('completa só quando não há dúvida', () => { expect(completar('curitiba', c, [])).toBe('Curitiba, PR'); expect(completar('bom jesus', c, [])).toBeNull(); expect(completar('bom jesus', c, ['Bom Jesus, RS'])).toBe('Bom Jesus, RS'); expect(completar('Fazenda do João', c, [])).toBeNull() })
  it('ordena as cidades usadas', () => expect(cidadesUsadas([{ origem: 'Curitiba, PR', destino: 'Santos, SP' }, { origem: 'Curitiba, PR', destino: 'galpão' }])).toEqual(['Curitiba, PR', 'Santos, SP']))
})
describe('trecho de cada frete', () => {
  const t = (xs: string[]) => trechos(xs, 'Curitiba, PR', 'São Paulo, SP').map(escreveTrecho)
  it('um frete faz o caminho da viagem', () => expect(t([''])).toEqual(['Curitiba → São Paulo']))
  it('o segundo é a volta', () => expect(t(['', ''])).toEqual(['Curitiba → São Paulo', 'São Paulo → Curitiba']))
  it('segue de onde o anterior parou', () => expect(t(['', 'São Paulo → Registro, SP', ''])).toEqual(['Curitiba → São Paulo', 'São Paulo → Registro', 'Registro → Curitiba']))
  it('metade em branco usa o automático', () => expect(t(['', ' → Registro'])).toEqual(['Curitiba → São Paulo', 'São Paulo → Registro']))
  it('sem cidades não inventa', () => expect(trechos([''], '', '').map(escreveTrecho)).toEqual(['']))
})

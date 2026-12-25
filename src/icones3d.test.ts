import { expect, test } from 'vitest'
import { I } from './icones'
import { ESTILOS, ORDEM, valido } from './icones3d'

test('todo ícone 3D tem o desenho em traço para quando a imagem não carregar', () => expect(ORDEM.filter(n => !I[n])).toEqual([]))
test('o padrão é o traço, também para escolha desconhecida', () => { expect(ESTILOS[0][0]).toBe('traco'); expect(valido(null)).toBe('traco'); expect(valido('outro')).toBe('traco'); expect(valido('grafite')).toBe('grafite') })

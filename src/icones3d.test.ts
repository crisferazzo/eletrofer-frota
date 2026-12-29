import { expect, test } from 'vitest'
import { TIPOS } from './dominio/gastos'
import { I } from './icones'
import { ESTILOS, ORDEM, valido } from './icones3d'

test('todo ícone 3D tem o desenho em traço para quando a imagem não carregar', () => expect(ORDEM.filter(n => !I[n])).toEqual([]))
test('o padrão é o traço, também para escolha desconhecida', () => { expect(ESTILOS[0][0]).toBe('traco'); expect(valido(null)).toBe('traco'); expect(valido('outro')).toBe('traco'); expect(valido('grafite')).toBe('grafite') })

// Item novo de menu ou de gasto sem desenho em 3D aparece em traço no meio dos outros: o teste acusa antes
const FONTES = Object.values(import.meta.glob<string>('./**/*.tsx', { query: '?raw', import: 'default', eager: true })).join('\n')
const usados = [...FONTES.matchAll(/\['\/[^']*', '[^']*', '(\w+)'/g), ...FONTES.matchAll(/<IconeMenu n="(\w+)"/g)].map(m => m[1])
test('todo ícone de menu e de gasto tem o desenho em 3D', () => {
  expect(usados.length).toBeGreaterThan(30)
  expect([...new Set([...usados, ...TIPOS.map(t => t[0])])].filter(n => n !== 'lista' && !ORDEM.includes(n))).toEqual([])
})

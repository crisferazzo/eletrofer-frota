import { expect, it } from 'vitest'
import { base, cam } from '../../tests/dados'
import { ehTrocaDeOleo, mapaOleo, nomesOleo, oleosDe } from './oleo'

it('reconhece a troca de óleo pelo nome do serviço', () => {
  for (const s of ['Troca de óleo e filtros', 'oleo do motor', 'Óleo de caixa', 'Trocar óleos']) expect(ehTrocaDeOleo(s), s).toBe(true)
  for (const s of ['Vazamento de óleo', 'Bomba de óleo', 'Freios', '', null]) expect(ehTrocaDeOleo(s), String(s)).toBe(false)
  expect(nomesOleo(['caixa', 'motor'])).toBe('Óleo de motor, caixa')
})
it('conta de cada óleo a partir da troca mais nova, do cadastro ou lançada', () => {
  const c = cam({ km_atual: 100000, oleo: { motor: { cada: 20000, ultima: 70000, em: '2026-06-01' }, caixa: { cada: 60000, ultima: 40500, em: '2026-01-01' } } }), t = { id: 't', caminhao_id: 'c1', oleos: ['motor' as const], data: '2026-10-01', marca: 90000 }
  const l = oleosDe({ trocas: [] }, { c }); expect(l.map(x => [x.oleo, x.situacao, x.faltam])).toEqual([['motor', 'passou', -10000], ['caixa', 'perto', 500], ['diferencial', 'sem_registro', null]])
  expect(oleosDe({ trocas: [t] }, { c })[0]).toMatchObject({ situacao: 'em_dia', faltam: 10000, ultima: 90000, em: '2026-10-01' })
  const d = base({ caminhoes: [cam({ id: 'c2', oleo: { motor: { cada: 50000, ultima: 99000 } } }), c] }); expect(mapaOleo(d).map(x => x.v.c!.id)).toEqual(['c1', 'c2'])
})

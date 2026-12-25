import { expect, it } from 'vitest'
import { avaliar, haQuanto, porServico, retornos, semAcento, ultimaVez } from './oficina'
import type { FeitoOficina } from './tipos'

const f = (id: string, c: string, p: string, s: string, data: string, km: number | null = null): FeitoOficina => ({ id, caminhao_id: c, prestador_id: p, servico_id: s, data, km })
const d = (oficina: FeitoOficina[]) => ({ oficina, prestadores: ['X', 'Y', 'Z'].map(id => ({ id, nome: id, ativo: true })), servicos: [{ id: 'carb', nome: 'Carburador', retorno_dias: 365, ativo: true }, { id: 'oleo', nome: 'Óleo', retorno_dias: null, ativo: true }] })

it('o retorno pesa para quem fez o serviço anterior, não para quem refez', () => {
  const x = d([f('2', 'c1', 'Y', 'carb', '2026-06-01', 9000), f('1', 'c1', 'X', 'carb', '2026-03-01', 1000)])
  expect(retornos(x)).toMatchObject([{ de: { prestador_id: 'X' }, para: { prestador_id: 'Y' }, dias: 92, km: 8000 }])
  expect(porServico(x, 'carb').map(p => [p.p.id, p.fez, p.voltou])).toEqual([['Y', 1, 0], ['Z', 0, 0], ['X', 1, 1]])
})
it('não conta outro caminhão, outro serviço, rotina, mesmo dia nem fora do prazo', () => {
  expect(retornos(d([f('1', 'c1', 'X', 'carb', '2026-03-01'), f('2', 'c2', 'X', 'carb', '2026-04-01'), f('3', 'c1', 'X', 'oleo', '2026-03-05'), f('4', 'c1', 'X', 'oleo', '2026-04-05')]))).toEqual([])
  expect(retornos(d([f('1', 'c1', 'X', 'carb', '2026-03-01'), f('2', 'c1', 'X', 'carb', '2026-03-01')]))).toEqual([])
  expect(retornos(d([f('1', 'c1', 'X', 'carb', '2025-01-01'), f('2', 'c1', 'X', 'carb', '2026-01-02')]))).toEqual([])
})
it('avisa antes de refazer e informa a última vez mesmo fora do prazo', () => {
  const x = d([f('1', 'c1', 'X', 'carb', '2026-03-01')])
  expect(ultimaVez(x, 'c1', 'carb', '2026-04-10')).toMatchObject({ dias: 40, voltou: true }); expect(ultimaVez(x, 'c1', 'carb', '2027-06-01')).toMatchObject({ voltou: false })
  expect(ultimaVez(x, 'c2', 'carb', '2026-04-10')).toBeNull(); expect(ultimaVez(x, 'c1', 'carb', '2026-03-01')).toBeNull()
})
it('precisar de novo já pesa contra o último, só naquele serviço e naquele caminhão', () => {
  const x = d([f('1', 'c1', 'X', 'carb', '2026-03-01'), f('2', 'c2', 'Y', 'carb', '2026-03-01')]), v = (c: string, em: string) => avaliar(x, c, 'carb', em).map(p => [p.p.id, p.fez, p.voltou])
  expect(v('c1', '2026-04-10')).toEqual([['Y', 1, 0], ['Z', 0, 0], ['X', 1, 1]]); expect(v('c3', '2026-04-10').every(p => p[2] === 0)).toBe(true); expect(v('c1', '2027-06-01').every(p => p[2] === 0)).toBe(true)
  expect(avaliar(x, 'c1', 'oleo', '2026-04-10').every(p => !p.voltou)).toBe(true)
})
it('textos', () => { expect(semAcento('  Mecânica  do TIÃO ')).toBe('mecanica do tiao'); expect([1, 40, 96, 800].map(haQuanto)).toEqual(['1 dia', '40 dias', '3 meses', '2 anos']) })

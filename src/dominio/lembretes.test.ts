import { expect, it } from 'vitest'
import { base, cam, fre, lan, via } from '../../tests/dados'
import { oportunidades, semLancar } from './atendimento'
import { daTarde, deEvento, doDia } from './avisos'
import { acertar, comissaoDe } from './custos'

const H = '2026-12-28', roda = via({ status: 'em_andamento', data_saida: '2026-12-26', data_chegada: null, dias_previstos: 5 })
it('à tarde, lembra quem está na estrada e ainda não lançou nada hoje', () => {
  const x = daTarde(base({ viagens: [roda] }), H); expect(x.map(a => [a.para, a.titulo])).toEqual([['m1', 'Gastou algo hoje? Lance agora']])
  expect(daTarde(base({ viagens: [roda], lancamentos: [lan({ viagem_id: 'v1', data: H })] }), H)).toEqual([]); expect(daTarde(base(), H)).toEqual([])
})
it('ao concluir, o motorista confere o que faltou lançar', () => {
  const d = (o = {}) => base({ viagens: [via({ pedagio_previsto: 100 })], ...o }), t = (x: ReturnType<typeof base>) => deEvento({ id: 1, tipo: 'viagem_concluida', ref: 'v1', motorista_id: 'm1', autor: null }, x).find(a => a.para === 'm1')!.titulo
  expect(t(d())).toBe('Faltou lançar abastecimento e pedágio?'); expect(t(d({ lancamentos: [lan({ viagem_id: 'v1', tipo: 'combustivel' }), lan({ id: 'l2', viagem_id: 'v1', tipo: 'pedagio' })] }))).toBe('Lançou todos os gastos?')
})
it('a captação sabe quem volta vazio, quem está parado e quem sumiu dos lançamentos', () => {
  const d = base({ caminhoes: [cam(), cam({ id: 'c2', placa: 'DEF1A11' }), cam({ id: 'c3', placa: 'GHI1A11' })], viagens: [roda, via({ id: 'v2', caminhao_id: 'c2', data_chegada: '2026-12-20' }), via({ id: 'v3', caminhao_id: 'c3', status: 'planejada', data_chegada: null })] })
  expect(oportunidades(d, H).map(o => [o.tipo, o.caminhao_id, o.de])).toEqual([['parado', 'c2', 'Curitiba, PR'], ['volta', 'c1', 'Santos, SP']])
  expect(doDia(d, H).filter(a => a.grupo === 'captacao').map(a => a.titulo)).toEqual(['DEF1A11 está parado há 8 dias'])
  expect(semLancar({ gastosDe: [{ viagem_id: 'v1', n: 1, ultimo: '2026-12-27' }] }, roda, H)).toBe(1); expect(semLancar({ gastosDe: [{ viagem_id: 'v1', n: 0, ultimo: null }] }, roda, H)).toBe(2); expect(semLancar({ gastosDe: [] }, roda, H)).toBeNull()
})
it('cada frete pode ter a sua comissão; sem ela, vale a do cadastro', () => {
  expect(comissaoDe([fre({ valor: 1000, comissao_pct: 5 }), fre({ valor: 3000 })], 2)).toMatchObject({ valor: 110 })
  const a = acertar(via(), base({ fretes: [fre({ valor: 5000, comissao_pct: 0 })], motoristaCustos: [{ motorista_id: 'm1', salario_mensal: 0, encargos_pct: 0, comissao_pct: 10, diaria: 0 }] })); expect(a.comissao).toBe(0)
})

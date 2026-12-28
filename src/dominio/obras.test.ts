import { expect, it } from 'vitest'
import { demoDados } from './base-teste'
import { contaItem, contaObra, funcao, horas, ocupados } from './obras'
import type { HorasMaquina, Obra, ObraItem } from './tipos'

const item = (v: Partial<NonNullable<ObraItem['valores']>> = {}, x: Partial<ObraItem> = {}): ObraItem => ({ id: 'i', obra_id: 'o', maquina_id: 'q', motorista_id: 'm1', valores: { valor_hora: 200, minimo_horas: 0, transporte: 0, diesel_cliente: false, cobra_espera: false, ...v }, ...x })
const dia = (inicial: number, final: number | null, parada_horas = 0, parada_motivo: string | null = null): HorasMaquina => ({ id: String(inicial), obra_maquina_id: 'i', motorista_id: 'm1', data: '2026-12-01', inicial, final, parada_horas, parada_motivo, obs: null, foto_inicial: null, foto_final: null })
const obra = (id: string, status: Obra['status'] = 'em_andamento'): Obra => ({ id, numero: 1, cliente_id: null, nome: id, local: 'l', status, inicio: '2026-12-01', fim_previsto: null, obs: null })

it('soma as horas sem erro de décimos e ignora o dia aberto', () => {
  expect(contaItem(item(), [dia(100.1, 108.4), dia(108.4, 116.1), dia(116.1, null)])).toMatchObject({ trabalhadas: 16, cobradas: 16, valor: 3200 })
})
it('cobra o mínimo quando trabalhou menos, e o transporte uma vez', () => {
  expect(contaItem(item({ minimo_horas: 40, transporte: 500 }), [dia(0, 24), dia(24, 32)])).toMatchObject({ trabalhadas: 32, cobradas: 40, faltam: 8, horas: 8000, valor: 8500 })
  expect(contaItem(item({ minimo_horas: 10 }), [dia(0, 12)])).toMatchObject({ cobradas: 12, faltam: 0 })
})
it('a espera do cliente só é cobrada se combinado; chuva e quebra nunca', () => {
  const hs = [dia(0, 6, 2, 'espera'), dia(6, 10, 3, 'chuva')]
  expect(contaItem(item(), hs)).toMatchObject({ cobradas: 10, paradas: 5, espera: 2 }); expect(contaItem(item({ cobra_espera: true }), hs).cobradas).toBe(12)
})
it('a obra soma as máquinas e os gastos; sem valores (operador), nada em dinheiro', () => {
  const d = demoDados(); d.obraItens = [item(), item({ valor_hora: 100 }, { id: 'j' })]; d.obraHoras = [dia(0, 8), { ...dia(0, 5), id: 'z', obra_maquina_id: 'j' }]; d.obraGastos = [{ id: 'g', obra_maquina_id: 'j', valor: 90 } as never, { id: 'x', obra_maquina_id: 'outra', valor: 50 } as never]
  expect(contaObra(d, 'o')).toMatchObject({ trabalhadas: 13, valor: 2100, gastos: 90 }); expect(contaItem(item({}, { valores: undefined }), d.obraHoras).valor).toBe(0)
})
it('avisa máquina ou operador em outra obra aberta', () => {
  const d = demoDados(); d.obras = [obra('o'), obra('velha', 'concluida')]; d.obraItens = [item(), item({}, { id: 'k', obra_id: 'velha', maquina_id: 'r', motorista_id: 'm2' })]
  expect(ocupados(d, { obra: 'nova', maquina: 'q', operador: 'm2' })).toMatchObject({ maquina: { id: 'o' }, operador: undefined }); expect(ocupados(d, { obra: 'o', maquina: 'q', operador: 'm1' })).toEqual({ maquina: undefined, operador: undefined })
})
it('função e horas escritas', () => { expect([funcao({}), funcao({ dirige: false, opera: true }), funcao({ dirige: true, opera: true })]).toEqual(['Motorista', 'Operador', 'Motorista e operador']); expect(horas(8.25)).toBe('8,3 h') })

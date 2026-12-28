import { expect, it } from 'vitest'
import { base, cam, lan, via } from '../../tests/dados'
import { aPagar } from './custos'
import { doDia } from './avisos'
import { comDeposito, comprasAPagar, custoLitro, divergencias, saldoDe, situacaoDeposito } from './deposito'
import type { Deposito, MovimentoDeposito } from './tipos'

const D: Deposito = { id: 'd4', nome: 'Depósito 4', produto: 's10', capacidade: 10000, minimo_litros: 1000, saldo_inicial: 2000, bomba_inicial: 5000, saldo_em: '2026-12-01T09:00:00Z', ativo: true }
const mv = (id: string, dia: string, o: Partial<MovimentoDeposito> = {}): MovimentoDeposito => ({ id, deposito_id: 'd4', tipo: 'saida', em: `2026-12-${dia}T12:00:00Z`, litros: 100, caminhao_id: 'c1', maquina_id: null, motorista_id: 'm1', viagem_id: null, km: 1000, horimetro: null, tanque_cheio: true, bomba: null, foto: null, ...o })
const com = (movimentos: MovimentoDeposito[], o = {}) => base({ depositos: [D], movimentos, ...o }), T = Date.parse('2026-12-28T15:00:00Z')

it('saldo é o que havia, mais o que entrou, menos o que saiu, só depois da medição', () => {
  expect(saldoDe(com([mv('0', '01', { em: '2026-12-01T08:00:00Z' }), mv('a', '02'), mv('b', '03', { tipo: 'entrada', litros: 3000 }), mv('c', '04', { tipo: 'ajuste', litros: -50 })]), D)).toBe(4850)
  expect(saldoDe(com([mv('a', '02')]), { ...D, saldo_inicial: null, saldo_em: null })).toBeNull()
})
it('a bomba denuncia litros sem registro, aceita o arredondamento e não repete a acusação', () => {
  const d = com([mv('a', '02', { bomba: 5100 }), mv('b', '03', { bomba: 5201.5 }), mv('c', '04', { bomba: 5381.5 }), mv('e', '05', { bomba: 5481.5 })])
  expect(divergencias(d, D).map(x => [x.m.id, x.falta])).toEqual([['c', 80]]); expect(situacaoDeposito(d, D, T).semRegistro).toBe(80)
  expect(divergencias(com([mv('a', '02', { bomba: 5050 })]), D)[0].falta).toBe(-50)
})
it('avisa para comprar no mínimo ou a cinco dias dele, com quanto cabe', () => {
  const s = (litros: number) => situacaoDeposito(com([mv('a', '20', { litros })]), D, T)
  expect(s(1000)).toMatchObject({ saldo: 1000, baixo: true, comprar: true, cabe: 9000 }); expect(s(100)).toMatchObject({ baixo: false, comprar: false })
  const perto = situacaoDeposito(com([mv('a', '10', { litros: 900 })]), D, T); expect(perto).toMatchObject({ baixo: false, comprar: true }); expect(perto.dias).toBeLessThanOrEqual(5)
  const xs = doDia(com([mv('a', '20', { litros: 1000 })]), '2026-12-28').filter(a => a.grupo === 'diesel' && a.chave.startsWith('tanque')); expect(xs.map(a => a.para)).toEqual(['admins']); expect(xs[0].titulo).toContain('Compre diesel')
})
it('o litro custa a média do que está no tanque, e o abastecimento entra no custo da viagem', () => {
  const d = com([mv('a', '02', { tipo: 'entrada', litros: 2000 }), mv('b', '05', { viagem_id: 'v1' }), mv('c', '10', { tipo: 'entrada', litros: 1900 }), mv('e', '12')], { compras: [{ movimento_id: 'a', valor: 10000, vencimento: null, pago_em: null }, { movimento_id: 'c', valor: 13300, vencimento: '2026-12-30', pago_em: null }] })
  const c = custoLitro(d, D); expect(c('2026-12-05T12:00:00Z')).toBe(5); expect(c('2026-12-12T12:00:00Z')).toBeCloseTo((3900 * 5 + 13300) / 5800, 4)
  const x = comDeposito(d).lancamentos; expect(x.find(l => l.viagem_id === 'v1')).toMatchObject({ id: 'dep:b', tipo: 'combustivel', valor: 500, litros: 100, deposito_id: 'd4' }); expect(comDeposito(d, true).lancamentos.every(l => l.valor === 0)).toBe(true)
  expect(comprasAPagar(d).map(l => [l.id, l.valor])).toEqual([['compra:c', 13300]]); expect(aPagar({ ...d, lancamentos: [lan({ vencimento: '2026-12-29' })] }).length).toBe(2); expect(comprasAPagar(d, true)).toEqual([])
})
it('quem não tem depósito não muda nada', () => { const d = base({ caminhoes: [cam()], viagens: [via()] }); expect(comDeposito(d)).toBe(d) })

import { expect, it } from 'vitest'
import { base, cam, cli, fre, lan, via } from '../../tests/dados'
import { maisDias } from './analise'
import { aConferir, aReceber, atrasoMedio, estranhos, porCliente, precosPorRota, previsao, revisao, vencimentos, viagensParaGasto } from './dinheiro'
import { CARGAS_ANTT, pisoAntt } from './piso'
import type { Lancamento } from './tipos'

const H = '2026-12-26'
it('a receber: vence pela data combinada ou pela chegada mais o prazo do cliente', () => {
  expect(aReceber(base(), H)[0]).toMatchObject({ aberto: 5000, vence: '2026-12-22', situacao: 'atrasado' })
  expect(aReceber(base({ fretes: [fre({ vencimento: '2026-12-30' })] }), H)[0]).toMatchObject({ vence: '2026-12-30', situacao: 'avencer' })
  expect(aReceber(base({ fretes: [fre({ recebido: 3500 })] }), H)[0].aberto).toBe(1500)
  for (const f of [fre({ recebido: 5000 }), fre({ recebido_por: 'motorista' })]) expect(aReceber(base({ fretes: [f] }), H)).toEqual([])
  expect(aReceber(base({ viagens: [via({ status: 'cancelada' })] }), H)).toEqual([])
  // Viagem que nem terminou não está atrasada, mesmo com a previsão no passado
  expect(aReceber(base({ viagens: [via({ status: 'em_andamento', data_chegada: null })], clientes: [cli({ prazo_dias: 0 })] }), H)[0].situacao).toBe('rodando')
})
it('resultado por cliente divide o custo da viagem na proporção dos fretes', () => {
  const d = base({ clientes: [cli(), cli({ id: 'k2', nome: 'Outro' })], fretes: [fre({ valor: 3000 }), fre({ id: 'f2', valor: 1000, cliente_id: 'k2' })] }), j = { de: '2026-12-01', ate: H }, r = porCliente(d, j, H)
  expect(r.map(x => x.id)).toEqual(['k1', 'k2']); expect(r[0].lucro / r[1].lucro).toBeCloseTo(3)
  expect(r[0].lucro + r[1].lucro).toBeCloseTo(4000 - 800 / 2.5 * 6)
  expect(porCliente(base({ fretes: [fre({ cliente_id: null })] }), j, H)[0].nome).toBe('Sem cliente')
})
it('atraso médio conta só frete quitado', () => {
  const pago = fre({ recebido: 5000, recebido_em: '2026-12-26' })
  expect(atrasoMedio(base({ fretes: [pago] }), 'k1')).toEqual({ dias: 4, n: 1 }); expect(atrasoMedio(base({ fretes: [fre({ recebido: 100, recebido_em: H })] }), 'k1')).toBeNull()
})
it('previsão: soma o combinado, marca o estimado e não conta com frete atrasado', () => {
  const d = base({ viagens: [via(), via({ id: 'v2', data_chegada: '2026-12-16' })], fretes: [fre({ valor: 700 }), fre({ id: 'f2', viagem_id: 'v2', valor: 5000 })],
    lancamentos: [lan({ valor: 300, vencimento: '2026-12-20' }), lan({ id: 'l2', valor: 900, vencimento: '2027-01-02' }), lan({ id: 'l3', valor: 50, vencimento: '2027-01-02', pago_em: H }), lan({ id: 'l4', valor: 77, vencimento: '2027-03-02' })],
    financiamentos: [{ caminhao_id: 'c1', valor_total: 60000, parcelas_pagas: 10, parcelas_restantes: 50, proximo_vencimento: '2026-11-28' }], motoristaCustos: [{ motorista_id: 'm1', salario_mensal: 3000, encargos_pct: 60, comissao_pct: 0, diaria: 0 }] })
  d.parametros.saldo_caixa = 1000
  const p = previsao(d, H)
  expect(p.itens.map(i => [i.data, i.valor])).toEqual([[H, -300], ['2026-12-28', -1000], ['2027-01-02', -900], ['2027-01-05', 5000], ['2027-01-05', -3000]])
  expect(p).toMatchObject({ entra: 5000, sai: 5200, final: 800, atrasados: 700, menor: { data: '2027-01-02', saldo: -1200 } }); expect(p.itens.filter(i => i.estimado)).toHaveLength(1)
})
it('previsão: viagem planejada pesa pelo diesel e pedágio que ainda faltam; acerto fechado entra hoje', () => {
  const v = via({ status: 'planejada', data_saida: '2026-12-28', data_chegada: null, km_inicial: null, km_final: null, pedagio_previsto: 200 }), ac = { viagem_id: 'v0', motorista_id: 'm1', comissao: 0, diarias: 0, gastos: 80, adiantado: 0, recebido: 0, saldo: 80, fechado_em: H, pago_em: null, forma_pagamento: null, respondido_em: null, concorda: null, motivo: null }
  const p = previsao(base({ viagens: [v], fretes: [], acertos: [ac], lancamentos: [lan({ viagem_id: 'v1', tipo: 'combustivel', litros: 80, valor: 480 })] }), H)
  expect(p.itens.map(i => [i.tipo, i.data, i.valor])).toEqual([['acerto', H, -80], ['viagem', '2026-12-28', -(800 / 2.5 * 6 + 200 - 480)]])
})
it('preço por rota: média do que as viagens custaram e do que foi cobrado', () => {
  const d = base({ viagens: [via(), via({ id: 'v2', destino: 'santos, SP', data_saida: '2026-12-10', data_chegada: '2026-12-11' }), via({ id: 'v3', destino: 'Lages, SC' }), via({ id: 'v4', data_saida: '2026-01-01', data_chegada: '2026-01-02' })], fretes: [fre({ valor: 1000 }), fre({ id: 'f2', viagem_id: 'v2', valor: 2000 }), fre({ id: 'f3', viagem_id: 'v3', valor: 90000 }), fre({ id: 'f4', viagem_id: 'v4', valor: 9 })] })
  const r = precosPorRota(d, H); expect(r[0]).toMatchObject({ destino: 'santos, SP', n: 2, cobrado: 1500, minimo: 1920 }); expect(r[0].sugerido).toBeCloseTo(1920 / .85); expect(r).toHaveLength(2)
})
it('gasto fora do padrão: tanque, preço, repetido e abastecimento que falta', () => {
  const ab = (o: Partial<Lancamento>) => lan({ tipo: 'combustivel', valor: 600, litros: 100, ...o })
  const com = (ls: Lancamento[], t = 400) => base({ caminhoes: [cam({ tanque_litros: t })], lancamentos: ls }), ver = (ls: Lancamento[]) => estranhos(ls[0], com(ls))
  expect(ver([ab({})])).toEqual([]); expect(ver([ab({ litros: 520, valor: 3120 })])[0]).toBe('520 litros, e o tanque leva 400')
  expect(ver([ab({ valor: 60 })])[0]).toMatch('R$ 0,60 por litro'); expect(ver([ab({}), ab({ id: 'l2', data: maisDias(H, -2) })])[0]).toMatch('repetido')
  expect(ver([ab({}), ab({ id: 'l2', data: maisDias(H, -9) })])).toEqual([]); expect(ver([ab({ tipo: 'pedagio', litros: null }), ab({ id: 'l2', tipo: 'pedagio', litros: null })])).toEqual([])
  expect(ver([ab({ km: 2000, tanque_cheio: true }), ab({ id: 'l2', data: '2026-12-01', km: 1500, tanque_cheio: true })])[0]).toMatch('Pode faltar um abastecimento')
  expect(ver([ab({ valor: 60, conferido: true })])).toEqual([])
  expect(aConferir(com([ab({}), ab({ id: 'l2' }), ab({ id: 'l3', litros: 900, valor: 5400 })]), '2026-12-01').map(x => x.l.id)).toEqual(['l1', 'l3']) // o par repetido aparece uma vez
})
it('revisão conta do cadastro ou do último serviço que vale como revisão', () => {
  const s = [{ id: 's1', nome: 'Revisão', retorno_dias: null, ativo: true, conta_revisao: true }], c = cam({ revisao_cada_km: 40000, revisao_ultima_km: 50000 }), o = (servico_id: string, km: number | null) => ({ id: 'o', caminhao_id: 'c1', prestador_id: 'p', servico_id, data: H, km })
  expect(revisao({ servicos: s, oficina: [] }, c)).toEqual({ ultima: 50000, proxima: 90000, faltam: -10000 })
  expect(revisao({ servicos: s, oficina: [o('s1', 90500), o('s1', null), o('s9', 99000)] }, c)!.faltam).toBe(30500)
  expect(revisao({ servicos: s, oficina: [] }, cam({ revisao_cada_km: 40000 }))).toBeNull(); expect(revisao({ servicos: s, oficina: [] }, cam())).toBeNull()
})
it('vencimentos juntam caminhão ativo e motorista ativo', () => {
  const m = { id: 'm1', nome: 'Ana Lima', telefone: null, cnh_categoria: 'E', cnh_validade: '2027-02-01', toxicologico_validade: '2027-01-01', ativo: true }
  const d = base({ motoristas: [m, { ...m, id: 'm2', ativo: false }], caminhoes: [cam(), cam({ id: 'c2', ativo: false })], documentos: [{ caminhao_id: 'c1', tipo: 'seguro', validade: '2027-01-15' }, { caminhao_id: 'c2', tipo: 'seguro', validade: H }] })
  expect(vencimentos(d).map(x => `${x.nome} ${x.de}`)).toEqual(['Exame toxicológico Ana Lima', 'Seguro ABC1D23', 'CNH Ana Lima'])
})
it('piso da ANTT: distância x CCD + CC, com a regra de eixos da resolução', () => {
  expect(pisoAntt(410, 5, 'geral')!.valor).toBe(3457.2) // 410 x 6,8284 + 657,56
  expect(pisoAntt(100, 2, 'geral')).toMatchObject({ valor: 859.22, eixos: 2 }); expect(pisoAntt(100, 8, 'geral')!.eixos).toBe(7); expect(pisoAntt(100, 11, 'geral')!.eixos).toBe(9)
  expect(pisoAntt(100, 2, 'conteiner')!.eixos).toBe(3); expect(pisoAntt(100, 7, 'pressurizada')!.eixos).toBe(6); expect(pisoAntt(0, 5, 'geral')).toBeNull()
  for (const [, a, b] of Object.values(CARGAS_ANTT)) { expect(a).toHaveLength(7); expect(b).toHaveLength(7); expect(a.map(x => x == null)).toEqual(b.map(x => x == null)) }
})
it('gasto depois de concluir ainda acha a viagem, se o acerto não foi fechado', () => {
  const v = { id: 'x', status: 'concluida', motorista_id: 'm', caminhao_id: 'c', data_saida: '2026-12-01', data_chegada: '2026-12-05' }
  const d = { viagens: [v], acertos: [] } as any
  for (const dia of ['2026-12-05', '2026-12-08']) expect(viagensParaGasto(d, 'm', 'c', dia)).toHaveLength(1)
  for (const dia of ['2026-11-30', '2026-12-09']) expect(viagensParaGasto(d, 'm', 'c', dia)).toHaveLength(0)
  expect(viagensParaGasto(d, 'outro', 'c', '2026-12-05')).toHaveLength(0)
  expect(viagensParaGasto({ ...d, acertos: [{ viagem_id: 'x' }] }, 'm', 'c', '2026-12-05')).toHaveLength(0)
})

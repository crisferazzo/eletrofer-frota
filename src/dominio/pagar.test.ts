import { expect, it } from 'vitest'
import { base, cam, lan, via } from '../../tests/dados'
import { sinalDe } from './acoes'
import { doPagamento } from './avisos'
import { analisarViagem, aPagar } from './custos'
import { estranhos, previsao } from './dinheiro'
import { fechado, folgas, nacionais, pascoa } from './feriados'
import { contaDe, contasPagas, deQuem, pagarHoje, planilha, porForma, vencendo } from './pagar'
import type { Dados, GastoObra } from './tipos'

const maq = { id: 'q1', tipo: 'retroescavadeira', modelo: 'JCB 3CX', identificacao: 'R-01', ano: null, horimetro: 100, consumo_lh: null, ativo: true } as unknown as Dados['maquinas'][number]
const obra = (o: Partial<GastoObra> = {}): GastoObra => ({ id: 'g1', obra_maquina_id: null, maquina_id: 'q1', motorista_id: null, tipo: 'seguro', data: '2026-12-01', valor: 500, litros: null, horimetro: null, descricao: 'Seguro da retro', comprovante: null, pago_por: 'empresa', vencimento: '2027-01-02', forma: 'boleto', ...o })
const QUI = '2026-12-31' // quinta; sexta é feriado e depois vem o fim de semana

it('Páscoa e feriados que dependem dela', () => {
  expect([2024, 2025, 2026, 2027, 2038].map(pascoa)).toEqual(['2024-03-31', '2025-04-20', '2026-04-05', '2027-03-28', '2038-04-25'])
  const n = Object.fromEntries(nacionais(2027).map(x => [x.data, x.nome]))
  expect(n).toMatchObject({ '2027-02-08': 'Carnaval', '2027-02-09': 'Carnaval', '2027-03-26': 'Sexta-feira Santa', '2027-05-27': 'Corpus Christi', '2027-11-20': 'Consciência Negra' }); expect(nacionais(2027)).toHaveLength(13)
})
it('dia sem expediente: fim de semana, nacional, municipal todo ano ou só naquele', () => {
  const fs = [{ id: 'a', data: '2026-09-08', nome: 'Padroeira de Curitiba', anual: true }, { id: 'b', data: '2026-12-24', nome: 'Recesso', anual: false }]
  expect(fechado('2027-09-08', fs)).toBe('Padroeira de Curitiba'); expect(fechado('2027-09-08', [])).toBeNull(); expect(fechado('2026-12-24', fs)).toBe('Recesso'); expect(fechado('2027-12-24', fs)).toBeNull()
  expect([fechado('2027-01-02', []), fechado('2027-01-03', []), fechado('2027-01-04', []), fechado('2026-12-25', [])]).toEqual(['sábado', 'domingo', null, 'Natal'])
  expect(folgas(QUI, []).map(x => x.data)).toEqual(['2027-01-01', '2027-01-02', '2027-01-03']); expect(folgas('2027-01-04', [])).toEqual([])
  // Terça de feriado municipal em 8/9/2026, véspera na segunda-feira que já é nacional (7/9): a sexta leva os quatro dias
  expect(folgas('2026-09-04', fs).map(x => x.data)).toEqual(['2026-09-05', '2026-09-06', '2026-09-07', '2026-09-08'])
})
it('véspera de feriado emendado: entram hoje, as atrasadas, o feriado e o fim de semana, e nada além', () => {
  const l = (id: string, vencimento: string, o = {}) => lan({ id, vencimento, ...o })
  const d = base({ maquinas: [maq], obraGastos: [obra()], lancamentos: [l('atrasada', '2026-12-28'), l('hoje', QUI, { forma: 'cheque' }), l('feriado', '2027-01-01', { forma: 'boleto', valor: 300 }), l('domingo', '2027-01-03', { forma: 'pix' }), l('segunda', '2027-01-04'), l('paga', QUI, { pago_em: QUI }), l('avista', QUI, { vencimento: null })] })
  const r = pagarHoje(d, QUI)
  expect(r.itens.map(x => x.id)).toEqual(['atrasada', 'hoje', 'feriado', 'obra:g1', 'domingo']); expect(r).toMatchObject({ ate: '2027-01-03', total: 1100 }); expect(r.nasFolgas).toHaveLength(3)
  expect(porForma(r.itens).map(x => [x.nome, x.total, x.n])).toEqual([['Boleto', 800, 2], ['Cheque', 100, 1], ['PIX', 100, 1], ['Sem forma', 100, 1]])
  const [a] = doPagamento(d, QUI)
  expect(a).toMatchObject({ para: 'admins', grupo: 'dinheiro', chave: 'pagar:' + QUI, titulo: 'Pagar hoje: R$ 1.100,00 em 5 contas', link: '/pagar?hoje=1' })
  expect(a.corpo).toBe('Boleto: R$ 800,00 (2)\nCheque a compensar: R$ 100,00\nPIX: R$ 100,00\nSem forma: R$ 100,00\nInclui R$ 900,00 que vence em 1 de jan, Confraternização Universal; 2 de jan, sábado; 3 de jan, domingo.\n1 conta em atraso: R$ 100,00.')
  expect(sinalDe(a, d, 'admin', QUI).acao).toEqual({ rotulo: 'Ver o que pagar', link: '/pagar?hoje=1' }); expect(sinalDe({ chave: 'conta:obra:g1:2027-01-02:3', titulo: '' }, d, 'admin', QUI).acao!.link).toBe('/pagar?p=obra:g1')
})
it('sem nada a pagar não avisa; só atrasada avisa em dia útil', () => {
  const d = (v: string) => base({ lancamentos: [lan({ vencimento: v })] })
  expect(doPagamento(base(), QUI)).toEqual([]); expect(doPagamento(d('2027-01-05'), QUI)).toEqual([]); expect(doPagamento(d('2026-12-20'), '2027-01-02')).toEqual([]); expect(doPagamento(d('2026-12-20'), '2027-01-04')).toHaveLength(1); expect(doPagamento(d('2027-01-03'), '2027-01-02')).toHaveLength(1)
})
it('o texto cabe no limite do servidor, mesmo com todas as formas e feriado longo', () => {
  const fs = ['boleto', 'cheque', 'pix', 'transferencia', 'dinheiro', 'cartao', 'tag', null] as const
  const [a] = doPagamento(base({ lancamentos: [...fs.flatMap((forma, i) => [0, 1].map(j => lan({ id: `x${i}${j}`, forma, valor: 1234567.89, vencimento: ['2026-12-20', QUI, '2027-01-01', '2027-01-02', '2027-01-03'][(i + j) % 5] })))] }), QUI)
  expect(a.corpo.length).toBeLessThanOrEqual(400); expect(a.titulo.length).toBeLessThanOrEqual(120)
})
it('parcela do financiamento entra no relatório, uma por mês do período', () => {
  const d = base({ financiamentos: [{ caminhao_id: 'c1', valor_total: 60000, parcelas_pagas: 10, parcelas_restantes: 50, proximo_vencimento: '2026-11-30' }] })
  expect(vencendo(d, '2026-12-30', '2026-12-30', '2027-02-28').map(x => [x.data, x.nome, x.valor, x.forma])).toEqual([['2026-12-30', 'Parcela 12 de 60', 1000, 'parcela'], ['2027-01-30', 'Parcela 13 de 60', 1000, 'parcela'], ['2027-02-28', 'Parcela 14 de 60', 1000, 'parcela']])
  expect(doPagamento(d, '2026-12-30')[0].corpo).toBe('Financiamento: R$ 1.000,00')
})
it('gasto de máquina aparece nas contas, com o nome dela, e some quando é pago', () => {
  const d = base({ maquinas: [maq], obraGastos: [obra()] })
  expect(aPagar(d)[0]).toMatchObject({ id: 'obra:g1', maquina_id: 'q1', forma: 'boleto' }); expect(vencendo(d, QUI, null, '2027-01-31')[0].sub).toBe('Seguro, Retroescavadeira R-01'); expect(contaDe(d, 'obra:g1')!.valor).toBe(500)
  d.obraGastos[0].pago_em = QUI; expect(aPagar(d)).toEqual([]); expect(contasPagas(d, '2026-12-01').map(x => x.id)).toEqual(['obra:g1'])
})
it('seguro lançado substitui a estimativa e não pesa duas vezes na viagem', () => {
  const custo = { caminhao_id: 'c1', ipva_anual: 0, seguro_anual: 12000, outros_anual: 0, pneus_valor_jogo: 0, pneus_vida_km: 1000, manutencao_km: 0 }
  const d = base({ caminhaoCustos: [custo], motoristaCustos: [{ motorista_id: 'm1', salario_mensal: 0, encargos_pct: 0, comissao_pct: 0, diaria: 0, regime: 'clt' }], documentos: [{ caminhao_id: 'c1', tipo: 'seguro', validade: '2027-01-10' }] })
  const antes = analisarViagem(d.viagens[0], d).total, doc = (x: Dados) => previsao(x, QUI).itens.filter(m => m.tipo === 'documento').length
  expect(doc(d)).toBe(1); const com = { ...d, lancamentos: [lan({ tipo: 'seguro', valor: 12000, vencimento: '2027-01-10', viagem_id: 'v1' })] }
  expect(doc(com)).toBe(0); expect(analisarViagem(com.viagens[0], com).total).toBeCloseTo(antes)
  expect(analisarViagem(d.viagens[0], { ...d, lancamentos: [lan({ tipo: 'multa', valor: 200, viagem_id: 'v1' })] }).total).toBeCloseTo(antes + 200)
})
it('parcelas da mesma compra não parecem gasto repetido', () => {
  const a = lan({ id: 'a', vencimento: '2027-01-10' }), b = lan({ id: 'b', vencimento: '2027-02-10' })
  expect(estranhos(a, base({ lancamentos: [a, b] }))).toEqual([]); expect(estranhos(a, base({ lancamentos: [a, { ...b, vencimento: '2027-01-10' }] }))).toHaveLength(1)
})
it('planilha: vírgula decimal, aspas e nada que o Excel execute', () => {
  const t = planilha(vencendo(base({ lancamentos: [lan({ vencimento: QUI, forma: 'pix', descricao: '=SOMA(1;2) "x"', dados_pagamento: '+5541999990000', valor: 1234.5 })] }), QUI, null, QUI)).split('\r\n')
  expect(t[1]).toBe(`31/12/2026;"PIX";"'=SOMA(1;2) ""x""";"Outro gasto, ABC1D23";"'+5541999990000";1234,50`); expect(t[2]).toBe(';;;;Total;1234,50')
})
it('gasto sem caminhão nem máquina entra no que pagar e não muda o custo de nenhuma viagem', () => {
  const v = via({ data_saida: '2026-12-01', data_chegada: '2026-12-03' }), d = base({ caminhoes: [cam()], viagens: [v], lancamentos: [lan({ tipo: 'mecanica', data: '2026-12-02' })] })
  const solto = lan({ id: 'solto', caminhao_id: null, motorista_id: null, viagem_id: null, tipo: 'mecanica', valor: 900, data: '2026-12-02', vencimento: QUI }), com = { ...d, lancamentos: [...d.lancamentos, solto] }
  expect(analisarViagem(v, com)).toEqual(analisarViagem(v, d))
  const [x] = vencendo(com, QUI, null, QUI)
  expect(x).toMatchObject({ id: 'solto', valor: 900, solto: true, sub: 'Mecânica, sem caminhão ou máquina' }); expect(deQuem(com, solto)).toBe('Sem caminhão ou máquina')
})

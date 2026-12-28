import { impedeConcluir } from './obras'
import { expect, it } from 'vitest'
import { demoDados } from './base-teste'
import { contas, previsao } from './dinheiro'
import { faturamento, obrasNoPeriodo, proposta, resultadoObra } from './medicao'
import type { Dados, HorasMaquina, Medicao } from './tipos'

const dia = (id: string, data: string, inicial: number, final: number | null, x: Partial<HorasMaquina> = {}): HorasMaquina => ({ id, obra_maquina_id: 'i', motorista_id: 'm1', data, inicial, final, parada_horas: 0, parada_motivo: null, obs: null, foto_inicial: null, foto_final: null, ...x })
const base = (v = {}): Dados => { const d = demoDados(); return { ...d, medicoes: [], obras: [{ id: 'o', numero: 7, cliente_id: null, nome: 'Obra', local: 'l', status: 'em_andamento', inicio: '2026-12-01', fim_previsto: null, obs: null }], maquinas: [{ id: 'q', tipo: 'escavadeira', modelo: 'X', identificacao: null, ano: null, horimetro: 0, consumo_lh: 10, ativo: true }], maquinaCustos: [{ maquina_id: 'q', reserva_hora: 20 }],
  obraItens: [{ id: 'i', obra_id: 'o', maquina_id: 'q', motorista_id: 'm1', valores: { valor_hora: 200, minimo_horas: 40, transporte: 500, diesel_cliente: false, cobra_espera: false, ...v } }], obraHoras: [dia('a', '2026-12-01', 0, 8), dia('b', '2026-12-02', 8, 18), dia('c', '2026-12-03', 18, null)], obraGastos: [], motoristaCustos: [{ motorista_id: 'm1', salario_mensal: 2200, encargos_pct: 0, comissao_pct: 0, diaria: 50, regime: 'clt', valor_hora: 5 }], parametros: { ...d.parametros, dias_operacao_ano: 264, preco_diesel: 6 } } }
const mede = (d: Dados, ate: string, minimo: boolean, numero = 1): Dados => { const p = proposta(d, 'o', ate, minimo), m: Medicao = { id: 'm' + numero, obra_id: 'o', numero, ate, itens: p.itens, desconto: 0, valor: p.valor, vencimento: '2026-12-10', forma_pagamento: null, obs: null, recebido: 0, recebido_em: null, criado_em: '' }; return { ...d, medicoes: [...d.medicoes, m], obraHoras: d.obraHoras.map(h => p.dias.includes(h.id) ? { ...h, medicao_id: m.id } : h) } }

it('mede até a data, cobra o transporte uma vez e deixa o dia aberto de fora', () => {
  const d = base(); expect(proposta(d, 'o', '2026-12-01', false)).toMatchObject({ dias: ['a'], valor: 2100, complemento: 0 })
  const d1 = mede(d, '2026-12-01', false); expect(proposta(d1, 'o', '2026-12-31', false)).toMatchObject({ dias: ['b'], valor: 2000 }); expect(faturamento(d1, d1.obras[0])).toEqual({ medido: 2100, falta: 6400, total: 8500 })
})
it('o mínimo cobrado antes é abatido das horas que vierem depois', () => {
  const d = mede(base(), '2026-12-31', true); expect(d.medicoes[0]).toMatchObject({ valor: 8500, itens: [{ horas: 40, complemento: 22 }] })
  d.obraHoras[2] = dia('c', '2026-12-03', 18, 38); expect(proposta(d, 'o', '2026-12-31', true)).toMatchObject({ valor: 0, itens: [], dias: ['c'] })
  d.obraHoras.push(dia('e', '2026-12-04', 38, 45)); expect(proposta(d, 'o', '2026-12-31', true)).toMatchObject({ valor: 1000, complemento: 0 })
})
it('resultado: diesel estimado, operador por dia, reserva no lugar das notas de oficina', () => {
  const d = base({ minimo_horas: 0 }), r = resultadoObra(d, d.obras[0])
  expect(r).toMatchObject({ receita: 4100, custos: { diesel: 1080, operador: 390, desgaste: 360, outros: 0 }, lucro: 2270, dieselEstimado: true, semReserva: [], semSalario: [] })
  const g = (tipo: string, valor: number, litros: number | null = null) => ({ id: tipo + valor, obra_maquina_id: 'i', motorista_id: 'm1', tipo, data: '2026-12-01', valor, litros, horimetro: null, descricao: null, comprovante: null, pago_por: 'empresa' }) as Dados['obraGastos'][number]
  d.obraGastos = [g('combustivel', 300, 50), g('combustivel', 0, 20), g('mecanica', 900), g('outros', 70)]
  expect(resultadoObra(d, d.obras[0])).toMatchObject({ custos: { diesel: 420, desgaste: 360, outros: 70 }, dieselEstimado: false }); d.maquinaCustos = []; expect(resultadoObra(d, d.obras[0])).toMatchObject({ custos: { desgaste: 900 }, semReserva: ['X'] })
})
it('dois serviços no mesmo dia dividem o dia do operador', () => {
  const d = base({ minimo_horas: 0 }); d.obras.push({ ...d.obras[0], id: 'o2' }); d.obraItens.push({ ...d.obraItens[0], id: 'j', obra_id: 'o2' }); d.obraHoras.push(dia('z', '2026-12-01', 50, 52, { obra_maquina_id: 'j' }))
  expect(resultadoObra(d, d.obras[0]).custos.operador).toBe(315); expect(resultadoObra(d, d.obras[1]).custos.operador).toBe(85)
})
it('a receber junta medição e o que falta medir, e a previsão usa os dois', () => {
  const d = { ...mede(base({ minimo_horas: 0 }), '2026-12-01', false), viagens: [], fretes: [] }, xs = contas(d, '2026-12-15')
  expect(xs.map(x => [x.tipo, x.aberto, x.situacao])).toEqual([['medicao', 2100, 'atrasado'], ['medir', 2000, 'rodando']]); expect(previsao(d, '2026-12-15').itens.filter(m => m.tipo === 'receber').map(m => [m.valor, m.estimado, m.link])).toEqual([[2000, true, '/obras?o=o']])
  d.medicoes[0].recebido = 600; expect(contas(d, '2026-12-05').find(x => x.tipo === 'medicao')).toMatchObject({ aberto: 1500, situacao: 'avencer' })
})
it('no período entram só as obras que terminaram nele', () => {
  const d = base(); d.obras[0] = { ...d.obras[0], status: 'concluida', encerrada_em: '2026-12-20' }; expect(obrasNoPeriodo(d, { de: '2026-12-01', ate: '2026-12-31' })).toMatchObject({ receita: 8500, rodando: [] }); expect(obrasNoPeriodo(d, { de: '2027-01-01', ate: '2027-01-31' }).fim).toEqual([])
})
it('conclui só com assinatura em dia de todos os dias', () => {
  const d = base(); d.obraHoras.pop(); const a = (h: HorasMaquina, final = h.final!) => ({ dia_id: h.id, nome: 'X', documento: null, traco: '', inicial: h.inicial, final, selfie: '', termo: 1, assinado_em: '' })
  expect(impedeConcluir(d, 'o')).toContain('2 dias'); d.obraAssinaturas = [a(d.obraHoras[0]), a(d.obraHoras[1], 17)]; expect(impedeConcluir(d, 'o')).toContain('1 dia.'); d.obraAssinaturas[1] = a(d.obraHoras[1]); expect(impedeConcluir(d, 'o')).toBeNull(); d.obraHoras = []; expect(impedeConcluir(d, 'o')).toContain('horas registradas')
})

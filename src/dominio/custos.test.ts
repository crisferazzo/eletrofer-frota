import { describe, expect, it } from 'vitest'
import { aPagar, acertar, analisarViagem, parcelaNoMes, situacao, somaMeses, calcular, compararRotas, consumoReal, diasEntre, precoDiesel } from './custos'
import type { Dados, Lancamento, Viagem } from './tipos'

const parametros = { dias_operacao_ano: 240, preco_diesel: 6, margem_alvo_pct: 15 }
const caminhao = { caminhao_id: 'c', ipva_anual: 4800, seguro_anual: 19200, outros_anual: 0, pneus_valor_jogo: 20000, pneus_vida_km: 100000, manutencao_km: 0.3 }
const motorista = { motorista_id: 'm', salario_mensal: 3000, encargos_pct: 60, comissao_pct: 10, diaria: 60 }
const base = { km: 800, kmVazio: 200, dias: 2, pedagioDespesas: 300, frete: 6000, consumo: 2.5, precoDiesel: 6, caminhao, motorista, parametros, parcelaMes: 0 }
const l = (o: Partial<Lancamento>): Lancamento => ({ id: Math.random() + '', caminhao_id: 'c', motorista_id: 'm', viagem_id: null, tipo: 'combustivel', data: '2026-01-01', valor: 600, litros: 100, km: null, tanque_cheio: true, descricao: null, comprovante: null, pago_por: 'empresa', vencimento: null, ...o })

describe('custo do frete', () => {
  it('soma todos os grupos (conta feita à mão)', () => {
    const r = calcular(base)
    expect(r.grupos.combustivel).toBeCloseTo(2400)       // 1000 km / 2,5 x 6
    expect(r.grupos.manutencao).toBeCloseTo(500)         // 1000 x (0,20 + 0,30)
    expect(r.grupos.fixos).toBeCloseTo(200)              // 24000/240 x 2
    expect(r.grupos.motorista).toBeCloseTo(480 + 120 + 600) // 57600/240 x2 + diárias + 10%
    expect(r.total).toBeCloseTo(4600); expect(r.lucro).toBeCloseTo(1400); expect(r.veredito).toBe('compensou')
  })
  it('frete mínimo zera o lucro e frete alvo entrega a margem', () => {
    const r = calcular(base)
    expect(calcular({ ...base, frete: r.freteMinimo }).lucro).toBeCloseTo(0)
    expect(calcular({ ...base, frete: r.freteAlvo }).margem).toBeCloseTo(0.15)
  })
  it('classifica limite, prejuízo e sem frete', () => {
    expect(calcular({ ...base, frete: 4700 }).veredito).toBe('limite')
    expect(calcular({ ...base, frete: 3000 }).veredito).toBe('prejuizo')
    expect(calcular({ ...base, frete: null }).veredito).toBeNull()
  })
})
describe('financiamento', () => {
  const f = { caminhao_id: 'c', valor_total: 480000, parcelas_pagas: 20, parcelas_restantes: 40, proximo_vencimento: '2026-01-31' }
  it('entra no custo por dia de operação e no frete mínimo', () => {
    const r = calcular({ ...base, parcelaMes: 8000 })
    expect(r.grupos.financiamento).toBeCloseTo(800) // 8000 x 12 / 240 x 2 dias
    expect(r.total).toBeCloseTo(5400)
    expect(calcular({ ...base, parcelaMes: 8000, frete: r.freteMinimo }).lucro).toBeCloseTo(0)
  })
  it('avança as parcelas no vencimento, com mês curto e virada de ano', () => {
    expect(situacao(f, '2026-01-30')).toMatchObject({ parcela: 8000, pagas: 20, restantes: 40, saldo: 320000, proximo: '2026-01-31' })
    expect(situacao(f, '2026-02-27')).toMatchObject({ pagas: 21, proximo: '2026-02-28' })
    expect(situacao(f, '2026-02-28')).toMatchObject({ pagas: 22, proximo: '2026-03-31' })
    expect(situacao(f, '2035-01-01')).toMatchObject({ pagas: 60, restantes: 0, saldo: 0, proximo: null })
    expect(somaMeses('2026-11-15', 3)).toBe('2027-02-15')
  })
  it('só pesa entre a primeira e a última parcela', () => {
    expect(['2024-04-30', '2024-05-01', '2029-04-01', '2029-05-01'].map(x => parcelaNoMes(f, x))).toEqual([0, 8000, 8000, 0])
    expect(parcelaNoMes(undefined, '2026-01-01')).toBe(0)
  })
})
describe('consumo e preço', () => {
  it('mede de tanque cheio a tanque cheio, incluindo parciais', () =>
    expect(consumoReal([l({ km: 1000 }), l({ km: 1300, litros: 50, tanque_cheio: false }), l({ km: 1500, litros: 150 })])).toBeCloseTo(2.5))
  it('recusa leitura única ou absurda', () => {
    expect(consumoReal([l({ km: 1000 })])).toBeNull()
    expect(consumoReal([l({ km: 1000 }), l({ km: 99000 })])).toBeNull()
  })
  it('preço médio ponderado, com padrão de reserva', () => {
    expect(precoDiesel([l({}), l({ valor: 2100, litros: 300 })], 6)).toBeCloseTo(6.75)
    expect(precoDiesel([], 6)).toBe(6)
  })
  it('conta dias inclusive', () => expect(diasEntre('2026-01-30', '2026-02-01')).toBe(3))
})
describe('viagem', () => {
  const v: Viagem = { id: 'v', numero: 1, caminhao_id: 'c', motorista_id: 'm', origem: 'a', destino: 'b', carga: null, status: 'concluida', data_saida: '2026-01-01', data_chegada: '2026-01-02', dias_previstos: 1, km_previsto: 800, km_vazio: 200, pedagio_previsto: 300, km_inicial: 0, km_final: 1000 }
  const d = (ls: Lancamento[], fretes: object[] = [{ viagem_id: 'v', valor: 6000, vale_pedagio: 0 }], adiantamentos: object[] = []) => ({ caminhoes: [{ id: 'c', consumo_kml: 2.5 }], caminhaoCustos: [caminhao], motoristaCustos: [motorista], fretes, adiantamentos, lancamentos: ls, parametros, financiamentos: [], obraGastos: [], maquinas: [], obraItens: [], compras: [], movimentos: [], depositos: [] }) as unknown as Dados
  it('hodômetro não soma o vazio de novo e pedágio não lançado usa o previsto', () => {
    const r = analisarViagem(v, d([])); expect(r.km).toBe(1000); expect(r.pedagioEstimado).toBe(true); expect(r.total).toBeCloseTo(4600)
  })
  it('nota da oficina não conta em dobro na margem', () => {
    const r = analisarViagem(v, d([l({ viagem_id: 'v', tipo: 'mecanica', valor: 9999, litros: null }), l({ viagem_id: 'v', tipo: 'pedagio', valor: 350, litros: null })]))
    expect(r.total).toBeCloseTo(4650)
  })
  it('soma os fretes da viagem, e o vale-pedágio abate só o pedágio', () => {
    const fs = [{ viagem_id: 'v', valor: 4000, vale_pedagio: 100 }, { viagem_id: 'v', valor: 2000, vale_pedagio: 0 }, { viagem_id: 'outra', valor: 9999, vale_pedagio: 0 }]
    const r = analisarViagem(v, d([], fs)); expect(r.frete).toBe(6000); expect(r.total).toBeCloseTo(4500)
    const outros = l({ viagem_id: 'v', tipo: 'outros', valor: 80, litros: null })
    expect(analisarViagem(v, d([outros], [{ viagem_id: 'v', valor: 6000, vale_pedagio: 5000 }])).grupos.pedagio).toBe(80)
    expect(analisarViagem(v, d([], [])).frete).toBeNull()
  })
  it('acerto: comissão sobre o frete bruto, gastos dele, adiantamento e frete recebido (conta à mão)', () => {
    const fs = [{ viagem_id: 'v', valor: 7455.62, vale_pedagio: 300, recebido_por: 'empresa' }, { viagem_id: 'v', valor: 1000, vale_pedagio: 0, recebido_por: 'motorista' }]
    const ls = [l({ viagem_id: 'v', valor: 250, pago_por: 'motorista' }), l({ viagem_id: 'v', valor: 900 }), l({ valor: 70, pago_por: 'motorista' })]
    const a = acertar(v, d(ls, fs, [{ viagem_id: 'v', valor: 500 }, { viagem_id: 'x', valor: 9 }]))
    // 10% de 8455,62 = 845,56 + 2 diárias de 60 + 250 - 500 - 1000
    expect(a).toMatchObject({ frete: 8455.62, comissao: 845.56, diarias: 120, gastos: 250, adiantado: 500, recebido: 1000, saldo: -284.44 })
  })
  it('contas a pagar: a prazo, da empresa e ainda não pagas, da mais antiga', () => {
    const c = (id: string, vencimento: string | null, o = {}) => l({ id, vencimento, pago_por: 'empresa', ...o })
    expect(aPagar(d([c('a', '2026-02-10'), c('b', null), c('c', '2026-01-31'), c('d', '2026-02-01', { pago_em: '2026-02-01' })])).map(x => x.id)).toEqual(['c', 'a'])
  })
})
it('rotas: ordena por custo e põe pedágio desconhecido no fim', () => {
  const r = (nome: string, km: number, pedagio: number | null) => ({ nome, km, minutos: 1, pedagio, temPedagio: pedagio !== 0, vias: '', kmPedagio: 0, kmTerra: 0, linha: '' })
  expect(compararRotas([r('rapida', 400, 500), r('incerta', 100, null), r('livre', 500, 0)], 2.5, 6).map(x => x.nome)).toEqual(['livre', 'rapida', 'incerta'])
})

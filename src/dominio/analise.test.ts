import { describe, expect, it } from 'vitest'
import { altaDiesel, anterior, dieselExtra, faltou, janela, maisDias, noPeriodo, oficina, parados, porque, resumo } from './analise'
import type { Dados, Viagem } from './tipos'

const v = (id: string, saida: string, chegada: string, km: number, x: Partial<Viagem> = {}): Viagem => ({ id, numero: 1, caminhao_id: 'c', motorista_id: 'm', origem: 'A', destino: 'B', carga: null, status: 'concluida', data_saida: saida, data_chegada: chegada, dias_previstos: 1, km_previsto: km / 2, km_vazio: km / 2, pedagio_previsto: 0, km_inicial: 1000, km_final: 1000 + km, ...x })
const dados = (): Dados => ({
  notas: [], feriados: [], multas: [],
  depositos: [], movimentos: [], compras: [], trocas: [], gastosDe: [],
  maquinas: [], maquinaValores: [], obras: [], obraItens: [], obraHoras: [], obraGastos: [], maquinaCustos: [], medicoes: [], obraAssinaturas: [], rascunhos: [], propostas: [],
  motoristas: [], acessos: [], prestadores: [], servicos: [], oficina: [], avisos: [], avisosOff: [], chavePush: null, guiaVisto: true, rotas: [], postos: [], clientes: [], documentos: [], acertos: [], motoristaCustos: [{ motorista_id: 'm', salario_mensal: 2640, encargos_pct: 0, comissao_pct: 0, diaria: 0 }],
  caminhoes: [{ id: 'c', placa: 'AAA1A11', modelo: 'X', ano: 2020, eixos: 5, km_atual: 0, consumo_kml: 2, altura_m: null, largura_m: null, comprimento_m: null, peso_kg: null, ativo: true }],
  caminhaoCustos: [{ caminhao_id: 'c', ipva_anual: 2640, seguro_anual: 0, outros_anual: 0, pneus_valor_jogo: 0, pneus_vida_km: 100000, manutencao_km: 1 }], financiamentos: [],
  atribuicoes: [{ id: 'a', caminhao_id: 'c', motorista_id: 'm', inicio: '2026-01-01', fim: null }], lancamentos: [], parametros: { dias_operacao_ano: 264, preco_diesel: 6, margem_alvo_pct: 20 },
  viagens: [v('1', '2026-10-05', '2026-10-06', 1000), v('2', '2026-11-10', '2026-11-12', 2000)], fretes: [{ id: 'f1', viagem_id: '1', valor: 5000, trecho: null, peso_t: null, valor_t: null, vale_pedagio: 0, forma_pagamento: null, recebido_por: 'empresa', visivel_motorista: false, ordem: 0 }, { id: 'f2', viagem_id: '2', valor: 7000, trecho: null, peso_t: null, valor_t: null, vale_pedagio: 0, forma_pagamento: null, recebido_por: 'empresa', visivel_motorista: false, ordem: 0 }], cargas: [], adiantamentos: [],
})
const j = janela('2026-11-30', 30)

describe('análises', () => {
  it('compara janelas do mesmo tamanho, sem sobrepor dias', () => {
    expect(j).toEqual({ de: '2026-11-01', ate: '2026-11-30' }); expect(anterior(j)).toEqual({ de: '2026-10-02', ate: '2026-10-31' }); expect(maisDias('2026-02-28', 1)).toBe('2026-03-01')
  })
  it('as causas somam exatamente a variação do lucro', () => {
    const d = dados(), a = resumo(noPeriodo(d, anterior(j))), b = resumo(noPeriodo(d, j))
    // 5000 - (1000/2*6 + 1000 + 2 dias x (120 + 10)); 7000 - (6000 + 2000 + 3 x 130)
    expect(a.lucro).toBeCloseTo(740); expect(b.lucro).toBeCloseTo(-1390)
    expect(porque(a, b).reduce((s, x) => s + x.v, 0)).toBeCloseTo(b.lucro - a.lucro)
    expect(porque(resumo([]), b)).toEqual([])
  })
  it('mede quanto faltou para a margem alvo', () => expect(faltou(noPeriodo(dados(), j))).toBeCloseTo(8390 / .8 - 7000))
  it('conta dias parados sem repetir dia e sem passar da janela', () => {
    const d = dados(); d.viagens.push(v('3', '2026-11-12', '2026-11-13', 100), v('4', '2026-11-29', '', 100, { status: 'em_andamento', data_chegada: null }), v('5', '2026-11-20', '2026-11-22', 10, { status: 'cancelada' }))
    const [p] = parados(d, j)
    expect(p.rodou).toBe(6); expect(p.porDia).toBeCloseTo(130); expect(p.custo).toBeCloseTo((30 * 264 / 365 - 6) * 130)
  })
  it('calcula diesel extra pelo consumo real', () => {
    const d = dados(), l = { caminhao_id: 'c', motorista_id: 'm', viagem_id: null, tipo: 'combustivel' as const, tanque_cheio: true, descricao: null, comprovante: null, pago_por: 'empresa' as const, vencimento: null }
    d.lancamentos.push({ ...l, id: '1', data: '2026-11-01', valor: 600, litros: 100, km: 1000 }, { ...l, id: '2', data: '2026-11-12', valor: 7500, litros: 1250, km: 3000 })
    const [x] = dieselExtra(d, noPeriodo(d, j)) // 1,6 km/l em vez de 2: 1250 litros em vez de 1000
    expect(x.real).toBeCloseTo(1.6); expect(x.extra).toBeCloseTo(1500)
  })
  it('compara oficina com a reserva e simula alta do diesel', () => {
    const d = dados(); d.lancamentos.push({ id: '9', caminhao_id: 'c', motorista_id: null, viagem_id: null, tipo: 'mecanica', data: '2026-11-15', valor: 2600, litros: null, km: null, tanque_cheio: false, descricao: null, comprovante: null, pago_por: 'empresa', vencimento: null })
    expect(oficina(d, noPeriodo(d, j), j)[0]).toMatchObject({ reserva: 2000, gasto: 2600 })
    expect(altaDiesel(noPeriodo(d, anterior(j)), .3)).toMatchObject({ viram: 1 }); expect(altaDiesel(noPeriodo(d, anterior(j)), .1)).toMatchObject({ viram: 0 })
  })
})

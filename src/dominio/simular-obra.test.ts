import { expect, it } from 'vitest'
import { semCustoMotorista } from './custos'
import { simularObra, type EntradaObra } from './simular-obra'

const e = (o: Partial<EntradaObra> = {}): EntradaObra => ({ maquina: { id: 'q', tipo: 'retroescavadeira', modelo: 'X', identificacao: null, ano: null, horimetro: 0, consumo_lh: 10, ativo: true }, operador: { ...semCustoMotorista(), regime: 'pj', salario_mensal: 2200, encargos_pct: 0, diaria: 50, valor_hora: 10 }, reserva: 30, parametros: { dias_operacao_ano: 264, preco_diesel: 6, margem_alvo_pct: 20 }, horas: 40, dias: 5, valorHora: 200, minimo: 0, transporte: 500, custoTransporte: 300, outros: 100, dieselCliente: false, ...o })
it('soma os custos e diz a hora mínima e a da margem', () => {
  const r = simularObra(e()); expect(r.custos).toEqual({ diesel: 2400, operador: 1150, desgaste: 1200, transporte: 300, outros: 100 }); expect(r).toMatchObject({ receita: 8500, total: 5150, lucro: 3350, veredito: 'compensou', horaMinima: 116.25 })
  expect(simularObra(e({ valorHora: r.horaMinima })).lucro).toBe(0); expect(simularObra(e({ valorHora: r.horaAlvo })).margem).toBeCloseTo(.2, 3)
})
it('cobra o mínimo combinado, tira o diesel do cliente e avisa o que falta', () => {
  expect(simularObra(e({ horas: 10, minimo: 40 })).cobradas).toBe(40); expect(simularObra(e({ dieselCliente: true })).custos.diesel).toBe(0); expect(simularObra(e({ valorHora: 100 })).veredito).toBe('prejuizo'); expect(simularObra(e({ valorHora: 0 })).veredito).toBeNull(); expect(simularObra(e({ reserva: 0 })).faltaReserva).toBe(true)
})

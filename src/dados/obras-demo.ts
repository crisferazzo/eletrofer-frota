import { proposta } from '../dominio/medicao'
import type { Dados, Obra } from '../dominio/tipos'

/** Exemplos de hora-máquina: dois operadores, um motorista que também opera, cinco máquinas e quatro obras. */
export function comObras(d: Dados, dia: (n: number) => string) {
  ;[['Adilson Moreira', 'm6', 38], ['Tiago Ramos', 'm7', 32]].forEach(([nome, id, vh], i) => {
    d.motoristas.push({ id: id as string, nome: nome as string, telefone: `(41) 5550-01${16 + i}`, cnh_categoria: null, cnh_validade: null, toxicologico_validade: null, ativo: true, dirige: false, opera: true, treinamento_validade: dia(200 + i * 90) })
    d.motoristaCustos.push({ motorista_id: id as string, salario_mensal: 3400, encargos_pct: 68, comissao_pct: 0, diaria: 60, regime: 'clt', valor_hora: vh as number })
    d.acessos.push({ email: `operador${i ? 2 : ''}@exemplo.com`, papel: 'motorista', motorista_id: id as string, ativo: true })
  })
  Object.assign(d.motoristas.find(m => m.id === 'm3')!, { opera: true })
  const maq: [string, string, string, number, number, number, number][] = [['retroescavadeira', 'Case 580N', 'MQ-01', 2019, 4812.5, 9, 190], ['escavadeira', 'Caterpillar 320', 'MQ-02', 2020, 6240.2, 18, 340], ['trator_esteira', 'Komatsu D51', 'MQ-03', 2016, 9105.8, 22, 360], ['minicarregadeira', 'Bobcat S530', 'MQ-04', 2022, 1430.4, 6, 150], ['rolo_liso', 'Dynapac CA250', 'MQ-05', 2017, 3388, 12, 210]]
  maq.forEach(([tipo, modelo, identificacao, ano, horimetro, consumo_lh, valor_hora], i) => { d.maquinas.push({ id: 'q' + i, tipo, modelo, identificacao, ano, horimetro, consumo_lh, ativo: true }); d.maquinaValores.push({ maquina_id: 'q' + i, valor_hora }); d.maquinaCustos.push({ maquina_id: 'q' + i, reserva_hora: [35, 60, 65, 25, 0][i] }) })
  d.maquinas.push({ id: 'q5', tipo: 'caminhao_munck', modelo: 'Cesto e perfuração', identificacao: null, ano: null, horimetro: 0, consumo_lh: null, ativo: true, rascunho: true })
  const obra = (n: number, nome: string, local: string, cliente: string, status: Obra['status'], ini: number, fim: number, obs: string | null = null) => d.obras.push({ id: 'o' + n, numero: n, nome, local, cliente_id: cliente, status, inicio: dia(ini), fim_previsto: dia(fim), encerrada_em: status === 'concluida' ? dia(fim) : null, obs })
  obra(1, 'Limpeza de terreno', 'Araucária, PR', 'cl1', 'concluida', -40, -33)
  obra(2, 'Terraplanagem do galpão', 'São José dos Pinhais, PR', 'cl0', 'em_andamento', -9, 6, 'Entrada pelo portão dos fundos. Procurar o encarregado Paulo.')
  obra(3, 'Abertura de valas', 'Campo Largo, PR', 'cl3', 'em_andamento', -4, 3)
  obra(4, 'Base do estacionamento', 'Pinhais, PR', 'cl2', 'planejada', 5, 12)
  const item = (id: string, o: number, q: number, m: string, minimo_horas: number, transporte: number, x: { diesel_cliente?: boolean; cobra_espera?: boolean } = {}) => d.obraItens.push({ id, obra_id: 'o' + o, maquina_id: 'q' + q, motorista_id: m, valores: { valor_hora: maq[q][6], minimo_horas, transporte, diesel_cliente: false, cobra_espera: false, ...x } })
  item('i1', 1, 3, 'm6', 30, 450); item('i2', 2, 1, 'm6', 60, 1800, { cobra_espera: true }); item('i3', 2, 2, 'm7', 40, 1800); item('i4', 3, 0, 'm3', 20, 600, { diesel_cliente: true }); item('i5', 4, 4, 'm7', 24, 900); item('i6', 4, 3, 'm6', 16, 450)
  let k = 0
  /** De trás para a frente: o último dia termina no horímetro atual da máquina. */
  const dias = (i: string, q: number, m: string, l: [number, number, number?, string?][], volta = 0) => { let fim = maq[q][4] - volta; for (const [quando, h, parada = 0, motivo = null] of [...l].reverse()) { const inicial = Math.round((fim - h) * 10) / 10; d.obraHoras.push({ id: 'h' + k++, obra_maquina_id: i, motorista_id: m, data: dia(quando), inicial, final: fim, parada_horas: parada, parada_motivo: motivo, obs: null, foto_inicial: null, foto_final: null }); fim = inicial } }
  dias('i1', 3, 'm6', [[-40, 7.5], [-39, 8], [-38, 6.2, 2, 'chuva'], [-36, 8.4], [-33, 5.1]], 40)
  dias('i2', 1, 'm6', [[-9, 7.8], [-8, 8.6], [-7, 6.4, 2.5, 'espera'], [-6, 8.9], [-3, 9.1], [-2, 4.3, 4, 'chuva'], [-1, 8.2]])
  dias('i3', 2, 'm7', [[-9, 8.1], [-8, 7.7], [-6, 5.2, 3, 'quebra'], [-3, 8.8], [-1, 8]])
  dias('i4', 0, 'm3', [[-4, 6.5], [-3, 7.2], [-1, 5.8]])
  d.obraHoras.push({ id: 'h' + k, obra_maquina_id: 'i3', motorista_id: 'm7', data: dia(0), inicial: maq[2][4], final: null, parada_horas: 0, parada_motivo: null, obs: null, foto_inicial: null, foto_final: null })
  const gasto = (n: number, i: string, m: string, tipo: 'combustivel' | 'mecanica' | 'outros', quando: number, valor: number, litros: number | null, descricao: string, pago_por: 'motorista' | 'empresa' = 'empresa') => d.obraGastos.push({ id: 'og' + n, obra_maquina_id: i, motorista_id: m, tipo, data: dia(quando), valor, litros, horimetro: null, descricao, comprovante: null, pago_por, criado_em: new Date(Date.now() + quando * 864e5).toISOString() })
  gasto(1, 'i2', 'm6', 'combustivel', -8, 1836, 300, 'Comboio na obra'); gasto(2, 'i2', 'm6', 'combustivel', -3, 1530, 250, 'Comboio na obra'); gasto(3, 'i3', 'm7', 'mecanica', -6, 920, null, 'Mangueira hidráulica'); gasto(4, 'i3', 'm7', 'combustivel', -5, 0, 280, 'Tanque da empresa'); gasto(5, 'i2', 'm6', 'outros', -1, 68, null, 'Graxa', 'motorista'); gasto(6, 'i1', 'm6', 'combustivel', -38, 612, 100, 'Posto da base')
  const rabisco = 'M70 150L84 96L104 60L120 74L112 124L96 168L118 140L146 112L160 128L156 150L176 132L198 114L206 136L222 146L246 116L262 108L268 138L290 146L320 104L338 66L344 92L336 146L366 128L396 118L410 140L440 142L486 116L530 104'
  d.obraHoras.filter(h => h.final != null && h.id !== 'h10' && h.id !== 'h14').forEach(h => d.obraAssinaturas.push({ dia_id: h.id, ...(c => ({ nome: c.nome, documento: c.documento ?? null }))(d.clientes.find(c => c.id === d.obras.find(o => o.id === d.obraItens.find(i => i.id === h.obra_maquina_id)!.obra_id)!.cliente_id)!), traco: rabisco, inicial: h.inicial, final: h.final!, selfie: '', termo: 1, assinado_em: h.data + 'T20:30:00Z' }))
  d.parametros.empresa = { nome: 'Empresa Exemplo Ltda.', documento: '11222333000181', telefone: '(41) 5550-0100', endereco: 'Rua das Máquinas, 100, Curitiba, PR' }
  const mede = (id: string, o: string, ate: number, vence: number, pago: number | null) => { const p = proposta(d, o, dia(ate), pago != null); d.medicoes.push({ id, obra_id: o, numero: 1, ate: dia(ate), itens: p.itens, desconto: 0, valor: p.valor, vencimento: dia(vence), forma_pagamento: 'pix', obs: null, recebido: pago != null ? p.valor : 0, recebido_em: pago != null ? dia(pago) : null, criado_em: new Date(Date.now() + ate * 864e5).toISOString() }); d.obraHoras = d.obraHoras.map(h => p.dias.includes(h.id) ? { ...h, medicao_id: id } : h) }
  mede('me1', 'o1', -33, -5, -4); mede('me2', 'o2', -6, 9, null)
}

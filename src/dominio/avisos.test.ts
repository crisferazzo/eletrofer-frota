import { expect, it } from 'vitest'
import { deEvento, doDia, juntar, ultimoTanque, type Evento, type TipoEvento } from './avisos'
import type { Dados, Lancamento, Viagem } from './tipos'
import { vazio } from '../dados/api'

const H = '2026-12-28' // segunda-feira
const v = (o: Partial<Viagem> = {}): Viagem => ({ id: 'v1', numero: 7, caminhao_id: 'c1', motorista_id: 'm1', origem: 'Curitiba, PR', destino: 'Santos, SP', carga: null, status: 'planejada', data_saida: H, data_chegada: null, dias_previstos: 2, km_previsto: 400, km_vazio: 400, pedagio_previsto: 0, km_inicial: null, km_final: null, ...o })
const l = (o: Partial<Lancamento> = {}): Lancamento => ({ id: 'l1', caminhao_id: 'c1', motorista_id: 'm1', viagem_id: null, tipo: 'outros', data: H, valor: 100, litros: null, km: null, tanque_cheio: false, descricao: null, comprovante: null, pago_por: 'motorista', vencimento: null, ...o })
const base = (o: Partial<Dados> = {}): Dados => ({ ...vazio(), motoristas: [{ id: 'm1', nome: 'Ana Lima', telefone: null, cnh_categoria: 'E', cnh_validade: null, ativo: true }], caminhoes: [{ id: 'c1', placa: 'ABC1D23', modelo: 'X', ano: null, eixos: 3, km_atual: 1000, consumo_kml: 2.5, altura_m: null, largura_m: null, comprimento_m: null, peso_kg: null, ativo: true }], ...o })
const ev = (tipo: TipoEvento, ref: string | null, d: Dados) => deEvento({ id: 1, tipo, ref, motorista_id: 'm1', autor: null } as Evento, d)
const titulos = (xs: { para: string; titulo: string }[], para: string) => xs.filter(x => x.para === para).map(x => x.titulo)
const frete = (valor: number) => ({ id: 'f1', viagem_id: 'v1', trecho: null, peso_t: null, valor_t: null, valor, vale_pedagio: 0, forma_pagamento: null, recebido_por: 'empresa' as const, visivel_motorista: false, ordem: 0 })
const fim = { status: 'concluida' as const, data_saida: '2026-12-22', data_chegada: '2026-12-23', km_inicial: 1000, km_final: 1800 }

it('viagem concluída diz se o frete pagou os custos, sem mostrar valores', () => {
  const t = (fs: Dados['fretes']) => ev('viagem_concluida', 'v1', base({ viagens: [v(fim)], fretes: fs }))[0]
  expect(t([frete(9000)]).titulo).toBe('Viagem 7: compensou'); expect(t([frete(500)])).toMatchObject({ titulo: 'Viagem 7: o frete não pagou os custos', grupo: 'dinheiro', para: 'admins' })
  expect(t([]).titulo).toBe('Viagem 7: falta informar o frete'); expect(JSON.stringify(t([frete(9000)]))).not.toMatch(/R\$/)
})
it('só avisa do prejuízo no gasto que virou a conta', () => {
  const at = v({ status: 'em_andamento', km_inicial: 1000 }), com = (ls: Lancamento[]) => base({ viagens: [at], fretes: [frete(2500)], lancamentos: ls })
  expect(ev('gasto', 'l1', com([l({ viagem_id: 'v1', valor: 100 })])).map(x => x.titulo)).toEqual(['ABC1D23: Outro gasto, R$ 100,00'])
  expect(titulos(ev('gasto', 'l1', com([l({ viagem_id: 'v1', valor: 900 })])), 'admins')).toContain('Viagem 7 entrou no prejuízo')
  expect(titulos(ev('gasto', 'l2', com([l({ viagem_id: 'v1', valor: 900 }), l({ id: 'l2', viagem_id: 'v1', valor: 50 })])), 'admins')).not.toContain('Viagem 7 entrou no prejuízo')
})
it('diesel e pedágio não avisam; tanque muito abaixo do normal avisa', () => {
  const a = l({ id: 'a', tipo: 'combustivel', litros: 100, km: 1000, tanque_cheio: true }), parcial = l({ id: 'p', tipo: 'combustivel', litros: 100, km: 1300 })
  const bom = l({ tipo: 'combustivel', litros: 100, km: 1500, tanque_cheio: true }), ruim = { ...bom, litros: 200 }
  expect(ev('gasto', 'l1', base({ lancamentos: [l({ tipo: 'pedagio' })] }))).toEqual([])
  expect(ultimoTanque(bom, base({ lancamentos: [a, parcial, bom] }))).toBe(2.5); expect(ev('gasto', 'l1', base({ lancamentos: [a, parcial, bom] }))).toEqual([])
  expect(ev('gasto', 'l1', base({ lancamentos: [a, parcial, ruim] }))[0]).toMatchObject({ titulo: 'ABC1D23 gastou mais diesel que o normal', corpo: 'Fez 1,7 km/l no último tanque. O esperado é 2,5.' })
  expect(ultimoTanque(bom, base({ lancamentos: [bom] }))).toBeNull()
})
it('conserto que voltou dentro do prazo vira um aviso só, com quem fez o anterior', () => {
  const o = (id: string, data: string, p: string) => ({ id, caminhao_id: 'c1', prestador_id: p, servico_id: 's1', data, km: null })
  const d = base({ servicos: [{ id: 's1', nome: 'Freios', retorno_dias: 120, ativo: true }], prestadores: [{ id: 'p1', nome: 'Oficina A', ativo: true }, { id: 'p2', nome: 'Oficina B', ativo: true }], lancamentos: [l({ tipo: 'mecanica', servico_id: 's1', prestador_id: 'p2' })], oficina: [o('l0', '2026-12-08', 'p1'), o('l1', H, 'p2')] })
  expect(ev('gasto', 'l1', d)).toEqual([expect.objectContaining({ titulo: 'ABC1D23: Freios, de novo após 20 dias', corpo: 'O conserto anterior foi feito por Oficina A. Novo gasto de R$ 100,00.' })])
})
it('contas, parcelas e CNH avisam em etapas; dia sem rodar não perde a etapa', () => {
  const conta = (x: string) => doDia(base({ lancamentos: [l({ pago_por: 'empresa', vencimento: x })] }), H)
  expect(conta('2026-12-31')[0].titulo).toBe('Conta vence em 3 dias'); expect(conta('2026-12-30')[0]).toMatchObject({ titulo: 'Conta vence em 2 dias', chave: 'conta:l1:2026-12-30:3' })
  expect(conta(H)[0].titulo).toBe('Conta vence hoje'); expect(conta('2027-01-01')).toEqual([]); expect(conta('2026-12-27')).toEqual([])
  const parc = (p: string, restam = 40) => doDia(base({ financiamentos: [{ caminhao_id: 'c1', valor_total: 6000, parcelas_pagas: 20, parcelas_restantes: restam, proximo_vencimento: p }] }), H)
  expect(parc(H)[0]).toMatchObject({ titulo: 'Parcela do ABC1D23 vence hoje', corpo: 'Parcela 21 de 60.' })
  expect(parc('2026-10-30')[0]).toMatchObject({ titulo: 'Parcela do ABC1D23 vence em 2 dias', corpo: 'Parcela 23 de 60.' }); expect(parc('2026-10-28', 2)).toEqual([])
  const cnh = (x: string) => doDia(base({ motoristas: [{ ...base().motoristas[0], cnh_validade: x }] }), H)
  expect(titulos(cnh('2027-01-20'), 'm1')).toEqual(['Sua CNH vence em 23 dias']); expect(cnh('2027-01-20')[0].chave).toMatch(/:30$/); expect(cnh('2027-01-02')[0].chave).toMatch(/:7$/)
  expect(titulos(cnh('2026-12-20'), 'admins')).toEqual(['CNH de Ana Lima venceu']); expect(cnh('2027-03-01')).toEqual([])
})
it('acompanha a viagem: véspera, dia, não saiu, passou do prazo, sem gastos e sem frete', () => {
  const dia = (o: Partial<Viagem>, mais: Partial<Dados> = {}) => doDia(base({ viagens: [v(o)], ...mais }), H)
  expect(titulos(dia({ data_saida: '2026-12-29' }), 'm1')).toEqual(['Viagem amanhã: Santos']); expect(titulos(dia({}), 'm1')).toEqual(['Viagem hoje: Santos']); expect(dia({ data_saida: '2026-12-30' })).toEqual([])
  expect(dia({ data_saida: '2026-12-27' }).map(x => x.titulo)).toEqual(['Já saiu para Santos?', 'Viagem 7 ainda não saiu'])
  expect(dia({ status: 'em_andamento', data_saida: '2026-12-27' })).toEqual([]) // volta prevista para hoje: ainda está no prazo
  expect(dia({ status: 'em_andamento', data_saida: '2026-12-26' }).map(x => x.titulo)).toEqual(['Já voltou de Santos?', 'Viagem 7 passou do prazo'])
  const longa = { status: 'em_andamento' as const, data_saida: '2026-12-24', dias_previstos: 9 }
  expect(titulos(dia(longa), 'm1')).toEqual(['Algum gasto para lançar?']); expect(dia(longa, { lancamentos: [l({ viagem_id: 'v1', data: '2026-12-27' })] })).toEqual([])
  expect(titulos(dia({ ...fim, status: 'cancelada' }), 'admins')).toEqual([])
  expect(titulos(dia(fim), 'admins')).toEqual(['Falta o frete da viagem 7', 'Semana passada: 1 viagem concluída'])
})
it('resumo só na segunda, contando cada resultado', () => {
  const d = base({ viagens: [v(fim), v({ ...fim, id: 'v2' }), v({ ...fim, id: 'v3', data_chegada: '2026-12-28' })], fretes: [frete(9000), { ...frete(500), id: 'f2', viagem_id: 'v2' }, { ...frete(500), id: 'f3', viagem_id: 'v3' }] })
  expect(doDia(d, H).find(x => x.grupo === 'resumo')).toMatchObject({ titulo: 'Semana passada: 2 viagens concluídas', corpo: '1 compensou, 1 deu prejuízo.' })
  expect(doDia(d, '2026-12-29').some(x => x.grupo === 'resumo')).toBe(false)
})
it('vários avisos viram uma notificação só', () => {
  const a = (n: number) => ({ titulo: `T${n}`, corpo: 'c', link: '/x' })
  expect(juntar([a(1)])).toEqual(a(1)); expect(juntar([1, 2, 3, 4, 5, 6, 7].map(a))).toEqual({ titulo: '7 avisos da frota', corpo: 'T1\nT2\nT3\nT4\nT5\ne mais 2', link: '/?avisos=1' })
})

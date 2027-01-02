import { expect, it } from 'vitest'
import { base, cam, cli, fre, lan, via } from '../../tests/dados'
import { EXEMPLOS, entender, periodoDe, responder } from './perguntas'

const H = '2026-12-26' // sábado
const d = base({
  clientes: [cli(), cli({ id: 'k2', nome: 'Construtora Horizonte', prazo_dias: 0 })], caminhoes: [cam(), cam({ id: 'c2', placa: 'XYZ9A88' })],
  motoristas: ['Ana Lima', 'Beto Reis'].map((nome, i) => ({ id: 'm' + (i + 1), nome, telefone: null, cnh_categoria: null, cnh_validade: null, ativo: true })),
  viagens: [via({ data_saida: '2026-03-05', data_chegada: '2026-03-06' }), via({ id: 'v2', data_saida: '2026-03-10', data_chegada: '2026-03-11', caminhao_id: 'c2', motorista_id: 'm2', destino: 'Lages, SC' }), via({ id: 'v3', data_saida: '2026-12-10', data_chegada: '2026-12-11' })],
  fretes: [fre({ valor: 6000, recebido: 6000, recebido_em: '2026-03-30' }), fre({ id: 'f2', viagem_id: 'v2', valor: 9000, cliente_id: 'k2' }), fre({ id: 'f3', viagem_id: 'v3', valor: 1000 })],
  lancamentos: [lan({ tipo: 'combustivel', litros: 100, valor: 600, data: '2026-11-10' }), lan({ id: 'l2', tipo: 'pedagio', valor: 90, data: '2026-11-11', caminhao_id: 'c2', motorista_id: 'm2' }), lan({ id: 'l3', tipo: 'combustivel', litros: 200, valor: 1200, data: '2026-11-12', caminhao_id: 'c2', motorista_id: 'm2' })],
})
const p = (q: string) => entender(q, d, H)!, r = (q: string) => responder(p(q), d, H)

it('entende os períodos do jeito que se fala', () => {
  const x = (q: string) => { const { de, ate } = periodoDe(q, H); return [de, ate] }
  expect(x('em marco')).toEqual(['2026-03-01', '2026-03-31']); expect(x('fevereiro de 2025')).toEqual(['2025-02-01', '2025-02-28']); expect(periodoDe('em marco', '2026-02-10').de).toBe('2025-03-01')
  expect(x('mes passado')).toEqual(['2026-11-01', '2026-11-30']); expect(periodoDe('mes passado', '2026-01-05').de).toBe('2025-12-01'); expect(x('neste mes')).toEqual(['2026-12-01', H])
  expect(x('ultimos 7 dias')).toEqual(['2026-12-20', H]); expect(x('semana passada')).toEqual(['2026-12-14', '2026-12-20']); expect(x('esta semana')).toEqual(['2026-12-21', H]); expect(x('em 2025')).toEqual(['2025-01-01', '2025-12-31'])
})
it('a pergunta do exemplo: qual cliente deu mais lucro em março?', () => {
  expect(p('Qual cliente deu mais lucro em março?')).toMatchObject({ metrica: 'lucro', grupo: 'cliente', menor: false, periodo: { de: '2026-03-01' } })
  const a = r('Qual cliente deu mais lucro em março?'); expect(a.linhas.map(l => l.nome)).toEqual(['Construtora Horizonte', 'Metalúrgica Sul']); expect(a.frase).toBe('Construtora Horizonte: R$ 7.080 em março de 2026.')
  expect(r('qual cliente deu menos lucro em marco').linhas[0].nome).toBe('Metalúrgica Sul')
})
it.each([
  ['quanto gastei de diesel no mês passado?', { metrica: 'gasto', tipo: 'combustivel', grupo: null, periodo: { de: '2026-11-01' } }],
  ['quanto custou o pedágio este ano', { metrica: 'gasto', tipo: 'pedagio' }],
  ['Qual caminhão gasta mais diesel?', { metrica: 'gasto', grupo: 'caminhao', tipo: 'combustivel', menor: false }],
  ['qual caminhão tem a pior média de consumo?', { metrica: 'consumo', grupo: 'caminhao', menor: true }],
  ['qual caminhão é mais econômico', { metrica: 'consumo', menor: false }],
  ['quem está me devendo?', { metrica: 'receber', grupo: 'cliente' }],
  ['quanto tenho para receber', { metrica: 'receber' }],
  ['qual cliente demora mais para pagar?', { metrica: 'atraso', grupo: 'cliente', menor: false }],
  ['o que tenho que pagar', { metrica: 'pagar' }],
  ['Qual rota deu prejuízo?', { metrica: 'lucro', grupo: 'rota', menor: true }],
  ['quantas viagens o Beto fez em março', { metrica: 'viagens', grupo: null, filtros: [{ k: 'motorista', id: 'm2' }] }],
  ['quantos km rodou o XYZ 9A88 em março', { metrica: 'km', grupo: null, filtros: [{ k: 'caminhao', id: 'c2' }] }],
  ['quanto lucrei com a Metalúrgica Sul em março?', { metrica: 'lucro', grupo: null, filtros: [{ k: 'cliente', id: 'k1' }] }],
  ['qual motorista mais viajou', { metrica: 'viagens', grupo: 'motorista' }],
  ['qual oficina cobrou mais?', { metrica: 'gasto', tipo: 'mecanica', grupo: 'oficina' }],
  ['lucro por mês em 2026', { metrica: 'lucro', grupo: 'mes', periodo: { de: '2026-01-01' } }],
  ['quanto faturei em março', { metrica: 'frete', grupo: null }],
  ['qual caminhão ficou mais parado', { metrica: 'parado', grupo: 'caminhao' }],
])('entende: %s', (q, esperado) => { expect(p(q)).toMatchObject(esperado) })
it('responde com os números certos', () => {
  expect(r('quanto gastei de diesel em novembro').frase).toBe('R$ 1.800 em novembro de 2026.'); expect(r('qual caminhão gastou mais diesel em novembro').linhas[0]).toMatchObject({ nome: 'XYZ9A88', valor: 'R$ 1.200' })
  expect(r('quanto faturei em março').frase).toBe('R$ 15.000 em março de 2026, em 2 viagens.'); expect(r('quantas viagens o Beto fez em março').frase).toBe('1 viagem em março de 2026.')
  expect(r('quanto lucrei em dezembro').frase).toBe('Prejuízo de R$ 920 em dezembro de 2026, em 1 viagem.')
  expect(r('quem está me devendo').frase).toBe('R$ 10.000 a receber, sendo R$ 9.000 em atraso.')
  expect(r('quanto lucrei em janeiro').frase).toBe('Nenhuma viagem concluída com frete em janeiro de 2026.'); expect(r('lucro com destino Lages em março').frase).toBe('Lucro de R$ 7.080 em março de 2026, em 1 viagem.')
  expect(r('qual cliente demora mais para pagar').frase).toMatch('Metalúrgica Sul atrasa mais: em média 4 dias')
})
it('o que não entende devolve nulo, e todo exemplo sugerido tem resposta', () => {
  for (const q of ['', 'oi', 'qual a previsão do tempo', 'bom dia']) expect(entender(q, d, H)).toBeNull()
  for (const q of EXEMPLOS) expect(r(q).frase.length, q).toBeGreaterThan(10)
})
it('gasto sem caminhão nem máquina não disputa com os caminhões, e o valor aparece na nota', () => {
  const x = { ...d, lancamentos: [...d.lancamentos, lan({ id: 'solto', caminhao_id: null, motorista_id: null, viagem_id: null, tipo: 'pneus', valor: 5, data: '2026-11-12' })] }
  const a = responder(entender('qual caminhão gastou menos no mês passado?', x, H)!, x, H)
  expect(a.linhas.map(l => l.nome)).not.toContain('Sem caminhão ou máquina'); expect(a.nota).toMatch('ficaram fora da comparação')
})

import { expect, it } from 'vitest'
import { base, via } from '../../tests/dados'
import { agenda } from './atendimento'
import { GRUPOS_AVISO, deEvento, doDia } from './avisos'

const H = '2026-12-28', m = (id: string, ativo = true) => ({ id, nome: id, telefone: null, cnh_categoria: null, cnh_validade: null, ativo })
it('separa quem roda, quem vai sair e quem está livre, do mais urgente para o menos', () => {
  const d = base({ motoristas: ['m1', 'm2', 'm3'].map(x => m(x)).concat(m('m4', false)), viagens: [via({ id: 'a', status: 'em_andamento', data_saida: '2026-12-28', dias_previstos: 1 }), via({ id: 'b', status: 'em_andamento', data_saida: '2026-12-24', dias_previstos: 3 }), via({ id: 'c', motorista_id: 'm2', status: 'planejada', data_saida: '2026-12-30' }), via({ id: 'e', motorista_id: 'm2', status: 'planejada', data_saida: '2026-12-27' }), via({ id: 'f', motorista_id: 'm3' })] }), a = agenda(d, H)
  expect(a.rodando.map(x => [x.v.id, x.volta, x.atraso])).toEqual([['b', '2026-12-26', 2], ['a', '2026-12-28', 0]]); expect(a.aSair.map(x => [x.v.id, x.faltam])).toEqual([['e', -1], ['c', 2]]); expect(a.livres.map(x => x.id)).toEqual(['m3'])
})
it('o atendimento recebe saída, chegada e atraso, sem nada de dinheiro', () => {
  const v = via({ status: 'em_andamento', data_saida: '2026-12-20' }), d = base({ viagens: [v], motoristas: [{ ...m('m1'), cnh_validade: '2026-12-30' }] }), ev = (tipo: 'viagem_iniciada' | 'viagem_concluida') => deEvento({ id: 1, tipo, ref: 'v1', motorista_id: 'm1', autor: null }, { ...d, viagens: [{ ...v, status: tipo === 'viagem_concluida' ? 'concluida' : v.status }] }, H)
  const xs = [...ev('viagem_iniciada'), ...ev('viagem_concluida'), ...doDia(d, H)].filter(a => a.para === 'atendimento')
  expect(xs.map(a => a.chave.split(':')[0]).sort()).toEqual(['cnh', 'fim', 'inicio', 'prazo', 'retorno']); for (const a of xs) { expect(a.titulo + a.corpo).not.toMatch(/R\$|custo|prejuízo|compensou|limite|conta/i); expect(GRUPOS_AVISO.atendimento.map(g => g[0])).toContain(a.grupo) }
})

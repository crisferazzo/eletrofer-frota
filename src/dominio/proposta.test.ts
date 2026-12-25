import { expect, it } from 'vitest'
import { pedagioDaIda, textoProposta } from './proposta'

const p = { cliente: 'Metalúrgica Sul', origem: 'Curitiba, PR', destino: 'Santos, SP', carga: 'Chapas', saida: '2026-12-28', dias: 2, frete: 6500, vale: 135, pedagioIncluso: false, forma: 'Pix', prazo: 28, validade: 7, obs: '', de: 'Eletrofer' }
it('proposta traz o combinado e termina com a validade', () => {
  expect(textoProposta(p, '2026-12-26')).toBe('Olá, Metalúrgica Sul! Segue nossa proposta de frete:\n\nTrajeto: Curitiba, PR a Santos, SP\nCarga: Chapas\nSaída: 28/12/2026\nFrete: R$ 6.500,00\nVale-pedágio: R$ 135,00, pago à parte pelo contratante\nPagamento: pix, 28 dias após a entrega\n\nProposta válida até 02/01/2027.\nEletrofer')
})
it('sem cliente, forma e prazo, as linhas somem', () => {
  const t = textoProposta({ ...p, cliente: '', carga: '', vale: 0, pedagioIncluso: true, forma: '', prazo: null }, '2026-12-26')
  expect(t).toMatch(/^Olá! Segue/); expect(t).toMatch('Pedágio incluso'); expect(t).not.toMatch(/Carga|Pagamento|false|null/)
  expect(textoProposta({ ...p, saida: '' }, '2026-12-26')).toMatch('Carga: Chapas\nFrete:'); expect(textoProposta({ ...p, obs: 'Descarga por conta do cliente.' }, '2026-12-26')).toMatch('entrega\nDescarga por conta do cliente.\n\nProposta')
  expect(textoProposta({ ...p, forma: '', prazo: 0 }, '2026-12-26')).toMatch('Pagamento: na entrega')
})
it('pedágio da ida é proporcional aos km', () => { expect(pedagioDaIda(270, 410, 410)).toBe(135); expect(pedagioDaIda(270, 410, 0)).toBe(270); expect(pedagioDaIda(270, 0, 0)).toBe(0) })

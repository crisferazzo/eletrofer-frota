import { expect, it } from 'vitest'
import { base } from '../../tests/dados'
import { conferir, doQue, mudancas, valorCampo } from './auditoria'
import type { Registro } from './tipos'

const r = (o: Partial<Registro>): Registro => ({ id: 1, em: '2026-12-28T12:00:00Z', quem: null, nome: null, papel: null, origem: 'app', tabela: 'viagens', operacao: 'alterou', chave: 'v1', antes: null, depois: null, n: 1, ...o })
it('lê o registro em português', () => {
  const d = base(); expect(doQue(r({}), d)).toBe('1, Santos, SP'); expect(valorCampo('motorista_id', 'm1', d)).toBe('Ana Lima'); expect(valorCampo('ativo', false, d)).toBe('não'); expect(valorCampo('data', '2026-12-28', d)).toBe('28/12/2026')
  expect(valorCampo('valor', 650, d)).toMatch(/^R\$\s650,00$/); expect(valorCampo('km', 1650, d)).toBe('1.650'); expect(valorCampo('tipo', 'mecanica', d)).toBe('mecânica')
  expect(mudancas(r({ antes: { valor: 1, id: 'x' }, depois: { valor: 2, id: 'x' } }))).toEqual([{ k: 'valor', antes: 1, depois: 2 }])
})
it('confere em partes e acusa quebra, selo reescrito e tabela sem vigia', async () => {
  const api = (o = {}, selo: string | null = 'x') => ({ demo: false, conferirAuditoria: async (de: number) => ({ ate: Math.min(de + 5, 8), selo: 'fim', total: 8, quebra: null, soltos: 0, desligadas: [] as string[], ...o }), seloAuditoria: async () => selo ? { n: 3, selo } : null })
  const partes: number[] = []; expect(await conferir(api(), p => partes.push(p), { n: 3, selo: 'x' })).toMatchObject({ ok: true, total: 8 }); expect(partes).toEqual([5 / 8, 1])
  expect((await conferir(api({ quebra: 4 }), undefined, null)).problemas[0]).toContain('nº 4'); expect((await conferir(api({}, 'outro'), undefined, { n: 3, selo: 'x' })).ok).toBe(false)
  expect((await conferir(api({}, null), undefined, { n: 3, selo: 'x' })).problemas[0]).toContain('reescrito ou encurtado'); expect((await conferir(api({ desligadas: ['viagens'] }), undefined, null)).problemas[0]).toContain('Viagem')
})

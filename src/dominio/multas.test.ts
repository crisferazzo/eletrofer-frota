import { expect, it } from 'vitest'
import { base, cam, lan, via } from '../../tests/dados'
import { sinalDe } from './acoes'
import { doDia } from './avisos'
import { alvoDaNota, notasDe } from './nota'
import { comDesconto, expedidaTarde, linhasDeMulta, multasPorMotorista, pesoDasMultas, prazoSugerido, prazosDaMulta, proximoPrazo, quemDirigia } from './multas'
import type { Dados, Multa, NotaFiscal } from './tipos'

const H = '2026-12-28'
const mu = (o: Partial<Multa> = {}): Multa => ({ id: 'mu1', caminhao_id: 'c1', motorista_id: 'm1', viagem_id: null, tipo: 'transito', auto: null, orgao: null, descricao: 'Velocidade', data: '2026-12-01', hora: null, local: null, valor: 200, expedida_em: null, indicar_ate: null, defesa_ate: null, indicacao: null, defesa: null, cancelada_em: null, lancamento_id: null, obs: null, ...o })
const avisos = (d: Dados, h = H) => doDia(d, h).filter(a => a.chave.startsWith('multa:'))

it('prazos: só valem antes da cobrança, e só multa de trânsito tem motorista a indicar', () => {
  const p = { indicar_ate: '2027-01-10', defesa_ate: '2027-01-05' }
  expect(prazosDaMulta(mu(p)).map(x => x.k)).toEqual(['defesa', 'indicar']); expect(prazosDaMulta(mu({ ...p, tipo: 'nic' })).map(x => x.k)).toEqual(['defesa']); expect(prazosDaMulta(mu({ ...p, tipo: 'transporte' })).map(x => x.k)).toEqual(['defesa'])
  expect(prazosDaMulta(mu({ ...p, lancamento_id: 'l1' }))).toEqual([]); expect(prazosDaMulta(mu({ ...p, cancelada_em: H }))).toEqual([])
  expect(proximoPrazo(mu({ ...p, defesa: 'dispensada' }), H)?.k).toBe('indicar'); expect(proximoPrazo(mu(p), '2027-01-11')).toBeUndefined(); expect(prazoSugerido('2026-12-15')).toBe('2027-01-14')
})
it('notificação expedida depois de 30 dias chama atenção', () => {
  expect(expedidaTarde(mu({ expedida_em: '2026-12-31' }))).toBe(false); expect(expedidaTarde(mu({ expedida_em: '2027-01-01' }))).toBe(true); expect(expedidaTarde(mu({ tipo: 'nic', expedida_em: '2027-06-01' }))).toBe(false)
})
it('descontos em centavos certos', () => { expect([comDesconto(130.16, 'sne'), comDesconto(130.16, 'prazo'), comDesconto(293.47, 'sne'), comDesconto(195.23, 'cheio')]).toEqual([78.1, 104.13, 176.08, 195.23]) })
it('quem dirigia sai da viagem do dia ou de quem cuida do caminhão', () => {
  const dono = { id: 'a', caminhao_id: 'c1', motorista_id: 'm9', inicio: '2026-01-01', fim: null }, d = base({ viagens: [via()], atribuicoes: [dono] })
  expect(quemDirigia(d, 'c1', '2026-12-02')).toMatchObject({ viagem: 'v1', motorista: 'm1' }); expect(quemDirigia(d, 'c1', '2026-12-05')).toMatchObject({ viagem: null, motorista: 'm9' }); expect(quemDirigia(d, 'c1', '2025-12-05').motorista).toBeNull()
  const duas = base({ viagens: [via(), via({ id: 'v2', motorista_id: 'm2', data_saida: '2026-12-02', data_chegada: '2026-12-03' })] })
  expect(quemDirigia(duas, 'c1', '2026-12-02')).toMatchObject({ viagem: null, motorista: null }); expect(quemDirigia(duas, 'c1', '2026-12-02').viagens).toHaveLength(2)
  expect(quemDirigia(base({ viagens: [via({ status: 'planejada' })] }), 'c1', '2026-12-01').motorista).toBeNull(); expect(quemDirigia(base({ viagens: [via({ status: 'em_andamento', data_chegada: null })] }), 'c1', '2026-12-20').viagem).toBe('v1')
})
it('a lista junta multas registradas e as lançadas só como gasto, sem repetir', () => {
  const d = base({ multas: [mu({ lancamento_id: 'l1' }), mu({ id: 'mu2', defesa_ate: '2027-01-05' }), mu({ id: 'mu3', defesa_ate: '2026-12-20' }), mu({ id: 'mu4', cancelada_em: H }), mu({ id: 'mu5', lancamento_id: 'antiga' })], lancamentos: [lan({ tipo: 'multa', valor: 160, vencimento: '2027-01-10' }), lan({ id: 'l2', tipo: 'multa', valor: 90 })] })
  expect(Object.fromEntries(linhasDeMulta(d, H).map(x => [x.id, [x.situacao, x.valor]]))).toEqual({ mu1: ['pagar', 160], mu2: ['prazo', 200], mu3: ['cobranca', 200], mu4: ['cancelada', 200], mu5: ['paga', 200], 'conta:l2': ['paga', 90] })
  expect(multasPorMotorista(linhasDeMulta(d, H), '2026-01-01')).toEqual([{ motorista: 'm1', n: 5, total: 850 }])
})
it('o peso no lucro não conta duas vezes a multa que já está na viagem', () => {
  const sem = base({ caminhoes: [cam(), cam({ id: 'c2' })] }), lucro = pesoDasMultas(sem, [], '2026-01-01').semMultas; expect(lucro).toBeGreaterThan(0)
  const l = lan({ tipo: 'multa', valor: 200, viagem_id: 'v1' }), d = { ...sem, lancamentos: [l], multas: [mu({ viagem_id: 'v1', lancamento_id: 'l1' })] }, p = pesoDasMultas(d, linhasDeMulta(d, H), '2026-01-01')
  expect(p.semMultas).toBeCloseTo(lucro, 1); expect(p).toMatchObject({ n: 1, total: 200 }); expect(p.parte).toBeCloseTo(200 / lucro, 4)
  expect(pesoDasMultas(d, linhasDeMulta(d, H), '2026-01-01', 'c2')).toEqual({ n: 0, total: 0, semMultas: 0, parte: null })
})
it('avisa com 10 e 3 dias, no último dia e quando passou; e para quando resolve', () => {
  const d = (o: Partial<Multa>) => base({ multas: [mu(o)] }), em = (ate: string, o: Partial<Multa> = {}) => avisos(d({ indicar_ate: ate, ...o })).map(a => a.chave)
  expect(em('2027-01-08')).toEqual([]); expect(em('2027-01-07')).toEqual(['multa:mu1:indicar:2027-01-07:10']); expect(em('2026-12-31')).toEqual(['multa:mu1:indicar:2026-12-31:3']); expect(em(H)).toEqual([`multa:mu1:indicar:${H}:0`]); expect(em('2026-12-27')).toEqual(['multa:mu1:indicar:2026-12-27:-1']); expect(em('2026-12-20')).toEqual([])
  expect(em(H, { indicacao: 'feita' })).toEqual([]); expect(em(H, { lancamento_id: 'x' })).toEqual([])
  const [a] = avisos(d({ indicar_ate: H })); expect(a).toMatchObject({ para: 'admins', titulo: 'ABC1D23: indique o motorista da multa até hoje', link: '/multas?m=mu1' }); expect(a.corpo).toContain('R$ 400,00')
  expect(avisos({ ...d({}), multas: undefined as never })).toEqual([]) // servidor publicado antes da migração
})
it('o botão do aviso leva à multa e mostra quando já foi resolvido', () => {
  const a = { chave: `multa:mu1:indicar:${H}:0`, titulo: '' }, s = (o: Partial<Multa>) => sinalDe(a, base({ multas: [mu(o)] }), 'admin', H)
  expect(s({}).acao).toEqual({ rotulo: 'Indicar motorista', link: '/multas?m=mu1' }); expect(s({ indicacao: 'feita' }).feito).toBe('Motorista indicado'); expect(s({ lancamento_id: 'l' }).feito).toBe('Cobrança registrada'); expect(sinalDe(a, base(), 'admin', H).acao).toBeUndefined()
})
it('os arquivos da multa não se misturam com os dos gastos', () => {
  const n = (o: Partial<NotaFiscal>) => ({ id: 'n', lancamento_id: null, obra_gasto_id: null, movimento_id: null, arquivo: '', nome: '', tipo: 'pdf', numero: null, chave: null, valor: null, ...o }) as NotaFiscal
  const ns = [n({ id: 'a', multa_id: 'mu1' }), n({ id: 'b', lancamento_id: 'l1' })]; expect(alvoDaNota('multa:mu1')).toMatchObject({ multa_id: 'mu1', lancamento_id: null })
  expect(notasDe(ns, 'multa:mu1').map(x => x.id)).toEqual(['a']); expect(notasDe(ns, 'l1').map(x => x.id)).toEqual(['b'])
})

import { expect, it } from 'vitest'
import { demoDados } from './base-teste'
import { sinalDe } from './acoes'
import { listaCargas } from './cargas'
import { caminhoesDe, choques, habitual, meusCaminhoes } from './dupla'
import { apontado, leque } from './leque'

it('um motorista pode ficar com dois caminhões, e cada caminhão tem um só habitual', () => {
  const d = demoDados(); d.atribuicoes = [{ id: 'a', caminhao_id: 'c1', motorista_id: 'm1', inicio: '2026-01-01', fim: null }, { id: 'b', caminhao_id: 'c2', motorista_id: 'm1', inicio: '2026-01-01', fim: null }] as typeof d.atribuicoes
  expect(caminhoesDe(d, 'm1').map(c => c.id).sort()).toEqual(['c1', 'c2']); expect(habitual(d, 'c2')).toBe('m1'); expect(caminhoesDe(d, 'm2')).toEqual([])
})
it('quem viaja com caminhão de outro também vê esse caminhão, e com viagem em andamento só aparece o dela', () => {
  const d = demoDados(); d.atribuicoes = [{ id: 'a', caminhao_id: 'c1', motorista_id: 'm1', inicio: '2026-01-01', fim: null }] as typeof d.atribuicoes
  d.viagens = [{ id: 'v', caminhao_id: 'c2', motorista_id: 'm1', status: 'em_andamento', data_saida: '2026-12-27', dias_previstos: 3 }] as typeof d.viagens
  expect(meusCaminhoes(d, 'm1').map(c => c.id)).toEqual(['c2']); d.viagens[0].status = 'planejada'; expect(meusCaminhoes(d, 'm1').map(c => c.id)).toEqual(['c2', 'c1'])
})
it('avisa quando o motorista ou o caminhão já tem viagem nas mesmas datas, e não quando é a própria viagem', () => {
  const d = demoDados(); d.viagens = [{ id: 'v', numero: 7, caminhao_id: 'c1', motorista_id: 'm1', origem: 'A, PR', destino: 'B, SC', status: 'planejada', data_saida: '2027-01-10', dias_previstos: 3 }] as typeof d.viagens
  const x = (o: object) => choques(d, { id: undefined, caminhao: 'c2', motorista: 'm1', saida: '2027-01-12', dias: 2, ...o } as Parameters<typeof choques>[1], '2027-01-01').length
  expect(x({})).toBe(1); expect(x({ caminhao: 'c1', motorista: 'm2' })).toBe(1); expect(x({ saida: '2027-01-13' })).toBe(0); expect(x({ id: 'v' })).toBe(0); expect(x({ motorista: 'm2' })).toBe(0)
})
it('cargas: as mais usadas vêm primeiro e não se repetem nas outras', () => {
  const v = (carga: string) => ({ carga }) as Parameters<typeof listaCargas>[0][number], { usadas, outras } = listaCargas([v('Soja'), v('Ferragens'), v('Ferragens'), v('')])
  expect(usadas[0]).toBe('Ferragens'); expect(outras).not.toContain('Ferragens'); expect(new Set(outras).size).toBe(outras.length)
})
it('leque: cabe na tela em qualquer ponto, sem botões sobrepostos nem embaixo do dedo', () => {
  for (const [w, h] of [[360, 640], [390, 844], [1360, 900]]) for (let x = 20; x < w; x += 30) for (let y = 80; y < h - 40; y += 40) {
    const p = leque(x, y, 3, w, h)
    for (const [a, b] of p) { expect(a).toBeGreaterThanOrEqual(46); expect(a).toBeLessThanOrEqual(w - 46); expect(b).toBeGreaterThanOrEqual(52); expect(b).toBeLessThanOrEqual(h - 62); expect(Math.hypot(a - x, b - y), `${w} ${x},${y}`).toBeGreaterThan(50) }
    for (let i = 0; i < 3; i++) for (let j = 0; j < i; j++) expect(Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]), `${w} ${x},${y}`).toBeGreaterThan(64)
    p.forEach((q, i) => expect(apontado(q, [x, y], p)).toBe(i)); expect(apontado([x, y], [x, y], p)).toBe(-1)
  }
})
it('notificações: o botão leva à pendência e some quando ela foi resolvida', () => {
  const d = demoDados(), h = '2026-12-28', s = (chave: string, papel: 'admin' | 'motorista' | 'atendimento' = 'admin', titulo = '') => sinalDe({ chave, titulo }, d, papel, h)
  d.lancamentos = [{ id: 'l1', tipo: 'mecanica', valor: 10, data: h, vencimento: h, pago_em: null }] as typeof d.lancamentos
  expect(s('conta:l1:2026-12-28:0').acao).toEqual({ rotulo: 'Marcar como paga', link: '/pagar?p=l1' }); d.lancamentos[0].pago_em = h; expect(s('conta:l1:2026-12-28:0')).toMatchObject({ feito: 'Conta paga' })
  d.motoristas = [{ id: 'm1', nome: 'Ana', telefone: '41 99999-0000', cnh_validade: '2027-01-02', ativo: true }] as typeof d.motoristas
  expect(s('cnh:m1:2027-01-02:7').acao!.link).toBe('/motoristas?m=m1'); expect(s('cnh:m1:2027-01-02:7', 'atendimento').acao!.falar).toBe('m1'); expect(s('cnh:m1:2027-01-02:7', 'motorista').acao).toBeUndefined()
  d.motoristas[0].cnh_validade = '2032-01-02'; expect(s('cnh:m1:2027-01-02:7').feito).toBe('Validade atualizada')
  d.viagens = [{ id: 'v1', motorista_id: 'm1', caminhao_id: 'c1', status: 'planejada', data_saida: h, dias_previstos: 2 }] as typeof d.viagens
  expect(s('saida:v1:2026-12-28:0', 'motorista').acao).toEqual({ rotulo: 'Iniciar viagem', link: '/?km=v1' }); d.viagens[0].status = 'em_andamento'; expect(s('prazo:v1', 'motorista').acao!.rotulo).toBe('Concluir viagem')
  expect(s('naoexiste:x')).toEqual({ icone: 'sino', tom: 'neutro' }); expect(sinalDe({ titulo: 'antiga' }, d, 'admin', h).icone).toBe('sino')
})

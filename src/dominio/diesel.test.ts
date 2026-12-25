import { describe, expect, it } from 'vitest'
import { base, cam, lan, via } from '../../tests/dados'
import { deEvento, doDia } from './avisos'
import { dieselDaViagem, paradas, planejar, sentido, tanque, type Parada, type Plano } from './diesel'
import { codifica, type Ponto } from './rota'
import type { Dados, Posto, RotaViagem } from './tipos'

const H = '2026-12-26', c = cam({ tanque_litros: 500, km_atual: 10000 })
const enche = (o = {}) => lan({ id: 'cheio', tipo: 'combustivel', litros: 300, valor: 1800, km: 10000, tanque_cheio: true, ...o })
// Reta de 400 km para o sul: 1 grau = 111,195 km
const no = (km: number, lon = -49): Ponto => [-25 - km / 111.195, lon]
const rota: RotaViagem = { viagem_id: 'v1', nome: 'Principal', km: 400, minutos: 400, tem_pedagio: true, linha: codifica([0, 100, 200, 300, 400].map(k => no(k))) }
const posto = (id: string, km: number, preco: number | null, o: Partial<Posto> = {}): Posto => ({ id, nome: 'Posto ' + id, lat: no(km)[0], lon: -49, ativo: true, preco, em: preco == null ? null : '2026-12-20', n: 1, ...o })
const p = (nome: string, km: number, preco: number | null): Parada => ({ id: nome, nome, km, desvio: 0, preco, em: null, ponto: no(km), volta: false })

describe('quanto diesel resta', () => {
  it('desconta o rodado desde o tanque cheio e soma o que entrou depois', () => {
    expect(tanque({ lancamentos: [enche()] }, c, 10250)).toMatchObject({ litros: 400, base: 'cheio' })
    expect(tanque({ lancamentos: [enche(), lan({ id: 'p', tipo: 'combustivel', litros: 50, km: 10500 })] }, c, 10750)!.litros).toBeCloseTo(500 - 200 + 50 - 100)
  })
  it('nunca passa do tamanho do tanque nem fica negativo', () => {
    expect(tanque({ lancamentos: [enche(), lan({ id: 'p', tipo: 'combustivel', litros: 400, km: 10100 })] }, c, 10100)!.litros).toBe(500)
    expect(tanque({ lancamentos: [enche()] }, c, 99999)!.litros).toBe(0)
  })
  it('a leitura do marcador vale até o próximo tanque cheio', () => {
    const m = { ...c, medidor_km: 10400, medidor_litros: 200, medidor_em: '2026-12-25T10:00:00Z' }
    expect(tanque({ lancamentos: [enche()] }, m, 10500)).toMatchObject({ litros: 160, base: 'medidor' })
    expect(tanque({ lancamentos: [enche(), lan({ id: 'p', tipo: 'combustivel', litros: 100, km: 10400, criado_em: '2026-12-25T11:00:00Z' })] }, m, 10400)!.litros).toBe(300)
    expect(tanque({ lancamentos: [enche(), lan({ id: 'p', tipo: 'combustivel', litros: 100, km: 10400, criado_em: '2026-12-25T09:00:00Z' })] }, m, 10400)!.litros).toBe(200)
    expect(tanque({ lancamentos: [enche({ km: 10450 })] }, m, 10450)!.base).toBe('cheio')
  })
  it('sem tamanho do tanque ou sem ponto de partida, não inventa', () => {
    expect(tanque({ lancamentos: [enche()] }, cam())).toBeNull(); expect(tanque({ lancamentos: [enche({ tanque_cheio: false })] }, c)).toBeNull()
  })
})

describe('qual posto', () => {
  const t = (litros: number) => ({ litros, capacidade: 500, consumo: 2.5, km: 0, base: 'cheio' as const }) // reserva: 60 litros
  it('não manda abastecer quando o diesel dá com folga', () => expect(planejar(t(400), [p('a', 50, 5)], 800, 6).nivel).toBe('ok'))
  it('escolhe o mais barato que o diesel alcança, não o mais próximo nem o que fica longe demais', () => {
    const r = planejar(t(200), [p('caro', 20, 6.5), p('bom', 200, 5.8), p('medio', 300, 6), p('longe', 900, 5.79)], 1200, 6.1)
    expect(r.alcance).toBe(350); expect(r.melhor!.nome).toBe('bom'); expect(r.nivel).toBe('planeje'); expect(r.encher).toBe(true); expect(r.economia).toBeGreaterThan(0)
  })
  it('se adiante for mais barato, coloca só o bastante para chegar lá', () => {
    const r = planejar(t(200), [p('bom', 200, 5.8), p('melhor', 700, 5.4)], 1500, 6.1)
    expect(r.depois!.nome).toBe('melhor'); expect(r.encher).toBe(false)
    // chega ao posto com 120 litros; precisa de 200 para os 500 km e mais 60 de reserva
    expect(r.por).toBe(140)
  })
  it('perto do posto certo, avisa agora; na reserva, aponta o mais próximo', () => {
    expect(planejar(t(200), [p('bom', 30, 5.8)], 900, 6).nivel).toBe('agora')
    const r = planejar(t(62), [p('x', 25, null), p('y', 90, 5)], 900, 6); expect(r.nivel).toBe('critico'); expect(r.melhor!.nome).toBe('x')
  })
  it('sem nenhum preço no trecho, diz até onde dá para ir', () => { const r = planejar(t(200), [p('x', 100, null), p('y', 340, null), p('z', 500, null)], 900, 6); expect(r.melhor).toBeNull(); expect(r.ultimo!.nome).toBe('y') })
})

describe('postos do caminho', () => {
  it('conta a ida e a volta, e ignora o que está fora da rota ou desligado', () => {
    const ps = [posto('a', 100, 6), posto('b', 300, 5.8), posto('fora', 200, 5, { lon: -48.9 }), posto('off', 50, 5, { ativo: false })]
    const r = paradas(rota, ps, H, 200, false, true); expect(r.lista.map(x => [x.nome, Math.round(x.km), x.volta])).toEqual([['Posto b', 100, false], ['Posto b', 300, true], ['Posto a', 500, true]]); expect(r.faltaKm).toBeCloseTo(600, 0)
    expect(paradas(rota, ps, H, 200, true, false).lista.map(x => [x.nome, Math.round(x.km)])).toEqual([['Posto a', 100]])
  })
  it('preço velho não decide; posto do mapa aparece sem preço e não repete o da frota', () => {
    const r = paradas({ ...rota, postos: [['Do mapa', ...no(150)], ['Repetido', ...no(100.1)]] }, [posto('a', 100, 5, { em: '2026-10-01' })], H, 0, false, false)
    expect(r.lista.map(x => [x.nome, x.preco])).toEqual([['Posto a', null], ['Do mapa', null]])
  })
  it('percebe a volta pela posição, sem se confundir com o tremor do GPS', () => {
    let s = sentido(null, 10, false); for (const k of [200, 398, 396.5, 397]) s = sentido(s, k, false); expect(s.volta).toBe(false)
    s = sentido(s, 390, false); expect(s.volta).toBe(true); s = sentido(s, 100, false); expect(s.volta).toBe(true); s = sentido(s, 104, false); expect(s.volta).toBe(false)
  })
})

describe('avisos de diesel', () => {
  const v = via({ status: 'em_andamento', km_inicial: 10000, km_final: null, data_chegada: null, data_saida: H, km_previsto: 400, km_vazio: 400, dias_previstos: 3 })
  const d = (o: Partial<Dados> = {}) => base({ caminhoes: [{ ...c, medidor_km: 10000, medidor_litros: 200, medidor_em: H }], viagens: [v], rotas: [rota], postos: [posto('caro', 50, 6.4), posto('bom', 250, 5.8)], lancamentos: [], ...o })
  const ini = (x: Dados) => deEvento({ id: 1, tipo: 'viagem_iniciada', ref: 'v1', motorista_id: 'm1', autor: 'u1' }, x, H).filter(a => a.grupo === 'diesel')
  it('ao sair, diz ao próprio motorista onde abastecer, com preço e distância', () => {
    const [a] = ini(d()); expect(a).toMatchObject({ para: 'm1', mesmoAutor: true, urgente: true, titulo: 'Abasteça no Posto bom, daqui a 250 km' }); expect(a.corpo).toMatch(/R\$ 5,80 por litro/)
  })
  it('fica quieto quando o diesel dá, quando falta a rota ou o tamanho do tanque', () => {
    expect(ini(d({ caminhoes: [{ ...c, medidor_km: 10000, medidor_litros: 500, medidor_em: H }] }))).toEqual([]); expect(ini(d({ rotas: [] }))).toEqual([]); expect(ini(d({ caminhoes: [cam()] }))).toEqual([])
  })
  it('um aviso por tanque: o mesmo abastecimento não gera outro', () => {
    const l = lan({ id: 'x', tipo: 'combustivel', viagem_id: 'v1', litros: 20, valor: 120, km: 10000, criado_em: '2026-12-27T00:00:00Z' }), e = (id: number) => deEvento({ id, tipo: 'gasto', ref: 'x', motorista_id: 'm1', autor: 'u1' }, d({ lancamentos: [l] }), H).filter(a => a.grupo === 'diesel')
    expect(e(1)[0].chave).toBe(e(2)[0].chave); expect(e(1)[0].chave).not.toBe(ini(d())[0].chave)
  })
  it('de manhã, avisa quem sai hoje ou amanhã, menos se o caminhão ainda está em outra viagem', () => {
    const pl = { ...v, status: 'planejada' as const, km_inicial: null }, g = (x: Dados) => doDia(x, H).filter(a => a.grupo === 'diesel')
    expect(g(d({ viagens: [pl] }))).toHaveLength(1); expect(g(d({ viagens: [pl, { ...v, id: 'v2' }] }))).toHaveLength(0)
  })
  it('pagou caro com posto mais barato na rota: só os administradores, e só se pesar', () => {
    const l = (valor: number) => lan({ id: 'g', tipo: 'combustivel', viagem_id: 'v1', litros: 200, valor, km: 10050, posto_id: 'caro' }), g = (valor: number) => deEvento({ id: 1, tipo: 'gasto', ref: 'g', motorista_id: 'm1', autor: 'u1' }, d({ lancamentos: [l(valor)] }), H).filter(a => a.chave.startsWith('caro'))
    expect(g(1300)[0]).toMatchObject({ para: 'admins' }); expect(g(1300)[0].corpo).toMatch(/R\$ 140,00/); expect(g(1180)).toEqual([])
  })
  it('na volta, conta os km que faltam até a base', () => { const r = dieselDaViagem(d({ caminhoes: [{ ...c, km_atual: 10600, medidor_km: 10600, medidor_litros: 90, medidor_em: H }] }), v, H) as Plano; expect(Math.round(r.faltaKm)).toBe(200); expect(r.lista.map(x => x.nome)).toEqual(['Posto caro']) })
})

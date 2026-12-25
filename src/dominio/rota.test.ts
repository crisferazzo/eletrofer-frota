import { expect, it } from 'vitest'
import { codifica, comPedagio, decodifica, distKm, enxuga, linkGoogle, linkWaze, onde, pedagioPorEixo, pontosGuia, quadro, restante, simplifica, type Ponto } from './rota'
import { base, cam, lan, via } from '../../tests/dados'

const reta: Ponto[] = Array.from({ length: 101 }, (_, i) => [-25 + i * .02, -49 + i * .02])
it('linha: o exemplo oficial do formato e ida e volta sem perda', () => {
  const ps: Ponto[] = [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]; expect(codifica(ps)).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@'); expect(decodifica(codifica(ps))).toEqual(ps)
})
it('distância e posição na rota', () => {
  expect(distKm([-25.43, -49.27], [-23.55, -46.63])).toBeCloseTo(339, -1)
  const o = onde(reta, [-24, -48]); expect(o.feito).toBeCloseTo(.5, 2); expect(o.foraKm).toBeLessThan(.1); expect(onde(reta, [-24, -47]).foraKm).toBeGreaterThan(50)
  expect(restante(reta, [-24, -48])[0][0]).toBeCloseTo(-24, 3)
})
it('enxuga sem mudar a forma', () => { expect(simplifica(reta, .05).length).toBeLessThan(6); const z = Array.from({ length: 9000 }, (_, i): Ponto => [-25 + i * .001, -49 + Math.sin(i / 9) * .02]); expect(enxuga(z, 800).length).toBeLessThanOrEqual(800) })
it('atalhos dos mapas levam o destino e, no Google, até 3 pontos do caminho', () => {
  expect(linkWaze(reta)).toContain('ll=-23.00000%2C-47.00000'); expect(pontosGuia(reta)).toHaveLength(3); expect(linkGoogle(reta)).toMatch(/destination=.*waypoints=/)
})
it('miniatura: a rota inteira cabe na caixa e os pedaços do mapa a cobrem', () => {
  const q = quadro(reta, 330, 190); for (const [x, y] of q.pontos) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(330); expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(190) }
  expect(Math.min(...q.pecas.map(p => p.x))).toBeLessThanOrEqual(0); expect(Math.max(...q.pecas.map(p => p.x + 256))).toBeGreaterThanOrEqual(330); expect(q.pecas.length).toBeLessThan(10)
})
it('pedágio: usa o que a frota pagou, só a ida e por eixo; sem histórico, não inventa', () => {
  const d = base({ caminhoes: [cam({ eixos: 5 })], viagens: [via()], lancamentos: [lan({ tipo: 'pedagio', viagem_id: 'v1', valor: 300 })] })
  expect(pedagioPorEixo(d, 'curitiba', 'SANTOS, SP')).toEqual({ valor: 30, pago: true }); expect(pedagioPorEixo(d, 'Curitiba', 'Recife')).toBeNull()
  const r = (kmPedagio: number) => ({ nome: 'x', vias: '', km: 100, minutos: 1, temPedagio: kmPedagio > 0, kmPedagio, kmTerra: 0, pedagio: null, linha: '' })
  expect(comPedagio([r(100), r(50), r(0)], 30, 5).map(x => x.pedagio)).toEqual([150, 75, 0]); expect(comPedagio([r(100), r(0)], null, 5).map(x => x.pedagio)).toEqual([null, 0])
})

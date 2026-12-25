import { beforeEach, expect, it, vi } from 'vitest'
import { calcularRotas, localizar, postosDoMapa, verTransito } from '../servidor/rotas'
import { codifica, type Ponto } from '../src/dominio/rota'

const cam = { altura_m: 4.2, largura_m: 2.6, comprimento_m: 18, peso_kg: 41500 }, R = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s })
const lugar = (name: string, state: string, lat: number, lon: number, o = {}) => ({ properties: { name, state, type: 'city', ...o }, geometry: { coordinates: [lon, lat] } })
const linha: Ponto[] = [[-25.43, -49.27], [-24.5, -48], [-23.55, -46.63]]
let pedidos: { url: string; corpo: any; chave: string }[] = [], rota: (c: any) => Response
const buscar = (async (u: any, o: any = {}) => {
  const url = String(u), corpo = o.body ? JSON.parse(o.body) : null; pedidos.push({ url, corpo, chave: o.headers?.Authorization })
  if (url.includes('/photon/')) { const q = new URL(url).searchParams.get('q')!; return R({ features: /curitiba/i.test(q) ? [lugar('Curitiba', 'Paraná', -25.6, -49.4, { osm_value: 'municipality' }), lugar('Curitiba', 'Paraná', -25.43, -49.27)] : /registro/i.test(q) ? [lugar('Registro', 'Minas Gerais', -20, -44), lugar('Registro', 'São Paulo', -24.49, -47.84)] : /paulo/i.test(q) ? [lugar('São Paulo', 'São Paulo', -23.55, -46.63)] : [] }) }
  return rota(corpo)
}) as typeof fetch
const resp = (km: number, h: number, pedagio = 0, terra = 0) => R({ routes: [{ summary: { distance: km * 1000, duration: h * 3600 }, geometry: codifica(linha), segments: [{ steps: [{ name: 'Régis Bittencourt, BR-116', distance: km * 900 }] }], extras: { tollways: { summary: [{ value: 1, distance: pedagio * 1000 }] }, surface: { summary: [{ value: 2, distance: terra * 1000 }] } } }] })
beforeEach(() => { pedidos = []; vi.spyOn(console, 'error').mockImplementation(() => {}) })

it('acha a cidade certa no estado certo e prefere o centro urbano', async () => {
  expect(await localizar('Registro, SP', 'k', buscar)).toEqual({ nome: 'Registro, SP', ponto: [-24.49, -47.84] }); expect((await localizar('curitiba/pr', 'k', buscar)).ponto).toEqual([-25.43, -49.27])
  await expect(localizar('Xyzópolis, PR', 'k', buscar)).rejects.toThrow('Não encontrei')
})
it('pede rota de caminhão com as medidas e junta as que são iguais', async () => {
  rota = c => c.preference === 'shortest' ? resp(396, 9, 0, 14) : c.options.avoid_features.includes('tollways') ? resp(630, 11) : resp(402, 7, 300)
  const r = await calcularRotas('Curitiba, PR', 'São Paulo, SP', cam, 'k', buscar)
  expect(r.rotas.map(x => [x.nome, x.km, x.temPedagio, x.vias])).toEqual([['Principal', 402, true, 'BR-116'], ['Sem pedágio', 630, false, 'BR-116']]); expect(r.semMedidas).toBe(false) // a mais curta tinha 14 km de terra
  const p = pedidos.find(x => x.url.includes('driving-hgv'))!; expect(p.corpo.options).toMatchObject({ vehicle_type: 'hgv', profile_params: { restrictions: { height: 4.2, weight: 41.5 } } }); expect(p.chave).toBe('k'); expect(pedidos.every(x => !x.url.includes('key='))).toBe(true)
})
it('explica o erro em português, sem mostrar a chave', async () => {
  rota = () => R({}, 403); await expect(calcularRotas('Curitiba, PR', 'São Paulo, SP', cam, 'segredo', buscar)).rejects.toThrow('chave da openrouteservice não foi aceita')
  rota = () => R({}, 429); await expect(calcularRotas('Curitiba, PR', 'São Paulo, SP', cam, 'segredo', buscar)).rejects.toThrow('limite'); rota = () => R({}, 404); await expect(calcularRotas('Curitiba, PR', 'São Paulo, SP', cam, 'segredo', buscar)).rejects.toThrow('medidas')
})
it('postos: divide rota longa, junta os vizinhos e não derruba nada se o serviço falhar', async () => {
  const f = (name: string | null, lat: number, lon: number) => ({ properties: { osm_tags: name ? { name } : {} }, geometry: { coordinates: [lon, lat] } })
  rota = () => R({ features: [f(null, -24.5, -48.001), f('Posto Ribeira', -24.5, -48), f('Posto Alfa', -24, -47)] }); const longa = codifica(Array.from({ length: 60 }, (_, i): Ponto => [-25 + i * .15, -49 + (i % 2) * .05]))
  expect(await postosDoMapa(longa, 'k', buscar)).toEqual([['Posto Ribeira', -24.5, -48], ['Posto Alfa', -24, -47]])
  expect(pedidos.length).toBeGreaterThan(1); expect(pedidos[0].corpo).toMatchObject({ request: 'pois', filters: { category_ids: [596] } }); rota = () => R({}, 500); expect(await postosDoMapa(longa, 'k', buscar)).toEqual([])
})
it('trânsito: traduz as causas e ordena pela distância', async () => {
  rota = () => R({ routes: [{ summary: { trafficDelayInSeconds: 1300 }, legs: [{ points: linha.map(([latitude, longitude]) => ({ latitude, longitude })) }], sections: [{ sectionType: 'TRAFFIC', startPointIndex: 1, simpleCategory: 'JAM', delayInSeconds: 960, tec: { causes: [{ mainCauseCode: 2 }] } }, { sectionType: 'TRAFFIC', startPointIndex: 0, simpleCategory: 'JAM', delayInSeconds: 60 }] }] })
  const r = await verTransito(codifica(linha), null, cam, 'k', buscar); expect(r.atraso).toBe(22); expect(r.alertas).toMatchObject([{ tipo: 'acidente', titulo: 'Acidente', atraso: 16 }]); expect(pedidos[0].corpo.encodedPolylinePrecision).toBe(5)
})

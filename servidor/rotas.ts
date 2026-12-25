import { decodifica, codifica, distKm, enxuga, restante, simplifica, type Alerta, type Ponto, type Transito } from '../src/dominio/rota'
import type { Caminhao, ConsultaRota, OpcaoRota, PostoMapa } from '../src/dominio/tipos'

/** Erro com texto pronto para a tela. */
export class Aviso extends Error { status: number; constructor(m: string, status = 400) { super(m); this.status = status } }
type Medidas = Pick<Caminhao, 'altura_m' | 'largura_m' | 'comprimento_m' | 'peso_kg'>
type Buscar = typeof fetch
const HEIGIT = 'https://api.heigit.org'

/* Cidade ou endereço em ponto no mapa ------------------------------------------------------------------------------------ */
const UF: Record<string, string> = { AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins' }
const plano = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const siglaDe = (estado: unknown) => Object.entries(UF).find(([, n]) => plano(n) === plano(estado))?.[0]

async function photon(q: string, soCidade: boolean, chave: string, buscar: Buscar) {
  const u = `${HEIGIT}/photon/v1/api?` + new URLSearchParams({ q, limit: '6', countrycode: 'BR', ...(soCidade ? { layer: 'city' } : {}) })
  const r = await buscar(u, { headers: { Authorization: chave }, signal: AbortSignal.timeout(12000) }).catch(() => null)
  if (!r?.ok) { console.error('photon', r?.status); throw recusa(r?.status) }
  return ((await r.json()).features ?? []) as { properties: Record<string, string>; geometry: { coordinates: [number, number] } }[]
}
const recusa = (s?: number) => s === 401 || s === 403 ? new Aviso('A chave da openrouteservice não foi aceita. Avise o administrador.', 502) : s === 429 ? new Aviso('O limite de consultas de rota foi atingido. Tente de novo mais tarde.', 429) : new Aviso('O serviço de rotas não respondeu. Tente de novo em instantes.', 502)

/** "Registro, SP" procura só cidades daquele estado; o resto procura também ruas e bairros. */
export async function localizar(texto: string, chave: string, buscar: Buscar = fetch): Promise<{ nome: string; ponto: Ponto }> {
  const m = /^(.+?)[\s,/-]+([a-z]{2})$/i.exec(texto.trim()), estado = m && UF[m[2].toUpperCase()], pedaco = estado ? m![1].trim() : texto.trim(), q = estado ? `${pedaco}, ${estado}` : pedaco
  // Sem rua nem número, é cidade. "São Paulo" solto devolveria lojas e jornais.
  const cidade = !/[,\d]/.test(pedaco)
  const certos = (fs: Awaited<ReturnType<typeof photon>>) => fs.filter(f => !estado || plano(f.properties.state) === plano(estado))
  let fs: Awaited<ReturnType<typeof photon>> = []
  if (cidade) fs = certos(await photon(q, true, chave, buscar)).filter(f => plano(f.properties.name) === plano(pedaco))
  if (!fs.length) fs = certos(await photon(q, false, chave, buscar))
  if (!fs.length) throw new Aviso(`Não encontrei "${texto.trim()}". Escreva a cidade e o estado, como "Londrina, PR".`, 404)
  // O centro do município pode cair no meio do mato; se houver, vale o centro da cidade
  const f = (cidade && fs.find(x => x.properties.osm_value !== 'municipality')) || fs[0], p = f.properties, [lon, lat] = f.geometry.coordinates
  const lugar = p.type === 'city' || !p.city ? p.name : [p.name ?? p.street, p.city].filter(Boolean).join(', ')
  return { nome: [lugar, siglaDe(p.state) ?? p.state].filter(Boolean).join(', '), ponto: [lat, lon] }
}

/* Rotas para o caminhão, na openrouteservice ------------------------------------------------------------------------------ */
const TERRA = new Set([2, 8, 10, 11, 12, 15, 17]) // tipos de piso sem asfalto
/** As rodovias em que a rota mais anda. */
function vias(r: any) {
  const km = new Map<string, number>()
  for (const s of r.segments ?? []) for (const x of s.steps ?? []) for (const [, a, n] of String(x.name ?? '').matchAll(/\b([A-Z]{2,3})[- ]?(\d{3})\b/g)) km.set(`${a}-${n}`, (km.get(`${a}-${n}`) ?? 0) + x.distance)
  return [...km].filter(([, m]) => m > r.summary.distance * .08).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n).join(', ')
}
const soma = (e: any, vale: (v: number) => boolean) => ((e?.summary ?? []) as { value: number; distance: number }[]).filter(x => vale(x.value)).reduce((s, x) => s + x.distance, 0) / 1000

export async function calcularRotas(origem: string, destino: string, c: Medidas, chave: string, buscar: Buscar = fetch): Promise<ConsultaRota> {
  const [a, b] = await Promise.all([localizar(origem, chave, buscar), localizar(destino, chave, buscar)])
  if (distKm(a.ponto, b.ponto) < .5) throw new Aviso('A saída e o destino são o mesmo lugar.')
  const restricoes = { ...(c.altura_m && { height: +c.altura_m }), ...(c.largura_m && { width: +c.largura_m }), ...(c.comprimento_m && { length: +c.comprimento_m }), ...(c.peso_kg && { weight: c.peso_kg / 1000 }) }
  const status: number[] = []
  const pedir = async (nome: string, preference: string, evitar: string[]) => {
    const r = await buscar(`${HEIGIT}/openrouteservice/v2/directions/driving-hgv/json`, {
      method: 'POST', signal: AbortSignal.timeout(20000), headers: { Authorization: chave, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        coordinates: [a, b].map(x => [x.ponto[1], x.ponto[0]]), radiuses: [5000, 5000], preference, language: 'pt', units: 'm', extra_info: ['tollways', 'surface'],
        options: { vehicle_type: 'hgv', avoid_features: ['ferries', ...evitar], ...(Object.keys(restricoes).length && { profile_params: { restrictions: restricoes } }) },
      }),
    }).catch(() => null)
    if (!r?.ok) { status.push(r?.status ?? 0); console.error('directions', nome, r?.status, (await r?.text().catch(() => ''))?.slice(0, 300)); return null }
    const x = (await r.json()).routes?.[0]
    if (!x?.geometry) { status.push(404); return null }
    const kmPedagio = Math.round(soma(x.extras?.tollways, v => v > 0) * 10) / 10
    return { nome, vias: vias(x), km: Math.max(1, Math.round(x.summary.distance / 1000)), minutos: Math.max(1, Math.round(x.summary.duration / 60)), temPedagio: kmPedagio > 0, kmPedagio, kmTerra: Math.round(soma(x.extras?.surface, v => TERRA.has(v))), pedagio: null, linha: codifica(enxuga(decodifica(x.geometry))) } satisfies OpcaoRota
  }
  const [principal, livre, curta] = await Promise.all([pedir('Principal', 'recommended', []), pedir('Sem pedágio', 'recommended', ['tollways']), pedir('Mais curta', 'shortest', [])])
  const igual = (x: OpcaoRota, y: OpcaoRota) => Math.abs(x.km - y.km) <= Math.max(2, y.km * .01) && Math.abs(x.minutos - y.minutos) <= Math.max(3, y.minutos * .02)
  const rotas: OpcaoRota[] = principal ? [principal] : []
  if (livre && !livre.temPedagio && !rotas.some(x => igual(livre, x))) rotas.push(livre)
  // A mais curta só interessa se não troca estrada boa por terra ou por um dia a mais de viagem
  if (curta && !rotas.some(x => igual(curta, x)) && curta.kmTerra <= 2 && (!rotas[0] || curta.minutos <= rotas[0].minutos * 1.25)) rotas.push(curta)
  if (!rotas.length) {
    const ruim = status.find(s => s === 401 || s === 403 || s === 429)
    throw ruim || !status.some(s => s === 404 || s === 400) ? recusa(ruim) : new Aviso('Não achei caminho para este caminhão entre esses lugares. Confira as medidas dele no cadastro.', 404)
  }
  return { de: a.nome, para: b.nome, rotas, semMedidas: !(c.altura_m && c.largura_m && c.comprimento_m && c.peso_kg) }
}

/* Postos que o mapa conhece ao longo da rota ------------------------------------------------------------------------------ */
export async function postosDoMapa(linha: string, chave: string, buscar: Buscar = fetch): Promise<PostoMapa[]> {
  // O serviço aceita linhas de até 500 km por vez
  const ps = simplifica(decodifica(linha), .06), partes: Ponto[][] = [[]]; let km = 0
  ps.forEach((p, i) => { const passo = i ? distKm(ps[i - 1], p) : 0; if (km + passo > 440) { partes.push([ps[i - 1]]); km = 0 } km += passo; partes.at(-1)!.push(p) })
  const rs = await Promise.all(partes.filter(x => x.length > 1).slice(0, 10).map(async x => {
    const r = await buscar(`${HEIGIT}/openpoiservice/v0/pois`, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { Authorization: chave, 'Content-Type': 'application/json' }, body: JSON.stringify({ request: 'pois', geometry: { geojson: { type: 'LineString', coordinates: x.map(([la, lo]) => [lo, la]) }, buffer: 300 }, filters: { category_ids: [596] }, limit: 400 }) }).catch(() => null) // 596: posto de combustível
    if (!r?.ok) { console.error('pois', r?.status, (await r?.text().catch(() => ''))?.slice(0, 300)); return [] }
    return ((await r.json()).features ?? []) as any[]
  }))
  const achados = rs.flat().map((f): PostoMapa => { const t = f.properties?.osm_tags ?? {}, [lo, la] = f.geometry.coordinates; return [String(t.name ?? t.brand ?? t.operator ?? 'Posto').slice(0, 60), Math.round(la * 1e5) / 1e5, Math.round(lo * 1e5) / 1e5] })
  // Um por trecho de 1,5 km, de preferência com nome: serve para saber onde há posto, não para listar todos
  const r: PostoMapa[] = []
  for (const p of achados.sort((a, b) => +(a[0] === 'Posto') - +(b[0] === 'Posto'))) if (!r.some(x => distKm([x[1], x[2]], [p[1], p[2]]) < 1.5)) r.push(p)
  return r.slice(0, 300)
}

/* Trânsito no caminho, na TomTom ------------------------------------------------------------------------------------------ */
// Causas do padrão TPEG2-TEC, o que a TomTom usa
const CAUSA: Record<number, [Alerta['tipo'], string]> = { 2: ['acidente', 'Acidente'], 3: ['obra', 'Obra na pista'], 4: ['obra', 'Pista estreita'], 5: ['bloqueio', 'Pista bloqueada'], 6: ['risco', 'Pista escorregadia'], 8: ['risco', 'Fogo na pista'], 9: ['risco', 'Trecho perigoso'], 10: ['risco', 'Objeto na pista'], 11: ['risco', 'Animal na pista'], 12: ['risco', 'Pessoas na pista'], 13: ['risco', 'Veículo quebrado'], 17: ['risco', 'Tempo ruim'], 18: ['risco', 'Pouca visibilidade'], 19: ['risco', 'Chuva forte'] }
const TIPO: Record<string, [Alerta['tipo'], string]> = { ROAD_CLOSURE: ['bloqueio', 'Pista bloqueada'], ROAD_WORK: ['obra', 'Obra na pista'], JAM: ['lento', 'Trânsito lento'] }

/** Consulta de momento. Os termos da TomTom não deixam guardar a resposta: ela só passa por aqui até a tela. */
export async function verTransito(linha: string, pos: Ponto | null, c: Medidas, chave: string, buscar: Buscar = fetch): Promise<Transito> {
  let ps = decodifica(linha)
  if (pos) ps = restante(ps, pos)
  if (ps.length < 2 || ps.some(([la, lo]) => !(Math.abs(la) <= 90 && Math.abs(lo) <= 180))) throw new Aviso('Rota inválida.')
  ps = enxuga(ps, 1000)
  const [a, b] = [ps[0], ps.at(-1)!].map(p => p.map(n => n.toFixed(5)).join(','))
  const q = new URLSearchParams({ key: chave, traffic: 'true', travelMode: 'truck', vehicleCommercial: 'true', sectionType: 'traffic', reconstructionMode: 'track', ...(c.altura_m && { vehicleHeight: String(c.altura_m) }), ...(c.largura_m && { vehicleWidth: String(c.largura_m) }), ...(c.comprimento_m && { vehicleLength: String(c.comprimento_m) }), ...(c.peso_kg && { vehicleWeight: String(Math.round(c.peso_kg)) }) })
  const r = await buscar(`https://api.tomtom.com/routing/1/calculateRoute/${a}:${b}/json?${q}`, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ encodedPolyline: codifica(ps), encodedPolylinePrecision: 5 }) }).catch(() => null)
  if (!r?.ok) { console.error('tomtom', r?.status, (await r?.text().catch(() => ''))?.slice(0, 300)); throw new Aviso(r?.status === 429 || r?.status === 403 ? 'O limite de alertas do mês acabou ou a chave não foi aceita.' : 'Não consegui ver os alertas agora.', 502) }
  const rota = (await r.json()).routes?.[0], pontos: Ponto[] = (rota?.legs ?? []).flatMap((l: any) => (l.points ?? []).map((p: any): Ponto => [p.latitude, p.longitude])), ac = [0]
  for (let i = 1; i < pontos.length; i++) ac.push(ac[i - 1] + distKm(pontos[i - 1], pontos[i]))
  const alertas = ((rota?.sections ?? []) as any[]).filter(s => s.sectionType === 'TRAFFIC' && pontos[s.startPointIndex]).map((s): Alerta => {
    const causas = (s.tec?.causes ?? []).map((x: any) => CAUSA[x.mainCauseCode]).filter(Boolean) as [Alerta['tipo'], string][]
    const [tipo, titulo] = causas.find(x => x[0] === 'acidente') ?? (s.simpleCategory === 'ROAD_CLOSURE' ? TIPO.ROAD_CLOSURE : undefined) ?? causas[0] ?? TIPO[s.simpleCategory] ?? ['risco', 'Atenção no trecho']
    return { tipo, titulo, km: Math.round(ac[s.startPointIndex]), atraso: Math.round((s.delayInSeconds ?? 0) / 60), ponto: pontos[s.startPointIndex] }
  }).filter(x => x.tipo !== 'lento' || x.atraso >= 3).sort((x, y) => x.km - y.km).slice(0, 30)
  return { atraso: Math.round((rota?.summary?.trafficDelayInSeconds ?? 0) / 60), alertas }
}

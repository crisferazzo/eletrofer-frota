import type { Dados, OpcaoRota } from './tipos'

/** Contas de mapa sem biblioteca: servem ao app, à miniatura e à função do servidor. */
export type Ponto = [lat: number, lon: number]

/* Desenho da rota ------------------------------------------------------------------------------------------------------ */
/** Polilinha codificada com 5 casas, o formato que a openrouteservice e a TomTom usam. */
export function codifica(ps: Ponto[]): string {
  let a = 0, b = 0, s = ''
  const um = (n: number) => { let v = n < 0 ? ~(n << 1) : n << 1; while (v >= 32) { s += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5 } s += String.fromCharCode(v + 63) }
  for (const [la, lo] of ps) { const x = Math.round(la * 1e5), y = Math.round(lo * 1e5); um(x - a); um(y - b); a = x; b = y }
  return s
}
export function decodifica(s: string): Ponto[] {
  const r: Ponto[] = []; let i = 0, a = 0, b = 0
  const um = () => { let v = 0, d = 0, c: number; do { c = s.charCodeAt(i++) - 63; v |= (c & 31) << d; d += 5 } while (c >= 32 && i < s.length); return v & 1 ? ~(v >> 1) : v >> 1 }
  while (i < s.length) { a += um(); b += um(); r.push([a / 1e5, b / 1e5]) }
  return r
}

const RAD = Math.PI / 180
export function distKm(a: Ponto, b: Ponto) {
  const x = Math.sin((b[0] - a[0]) * RAD / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin((b[1] - a[1]) * RAD / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(x)))
}
/** Ponto mais próximo em um pedaço da rota, em plano: entre dois pontos vizinhos a curva da Terra não pesa. */
function noTrecho(p: Ponto, a: Ponto, b: Ponto) {
  const k = Math.cos(p[0] * RAD), bx = (b[1] - a[1]) * k, by = b[0] - a[0], px = (p[1] - a[1]) * k, py = p[0] - a[0], q = bx * bx + by * by
  const t = q ? Math.max(0, Math.min(1, (px * bx + py * by) / q)) : 0
  return { t, km: Math.hypot(px - t * bx, py - t * by) * 111.195 }
}
/** Menos pontos, mesma forma (Douglas-Peucker). */
export function simplifica(ps: Ponto[], tolKm: number): Ponto[] {
  if (ps.length < 3) return ps
  const fica = new Uint8Array(ps.length), pilha: [number, number][] = [[0, ps.length - 1]]
  fica[0] = fica[ps.length - 1] = 1
  while (pilha.length) {
    const [i, f] = pilha.pop()!; let pior = tolKm, m = -1
    for (let k = i + 1; k < f; k++) { const { km } = noTrecho(ps[k], ps[i], ps[f]); if (km > pior) { pior = km; m = k } }
    if (m > 0) { fica[m] = 1; pilha.push([i, m], [m, f]) }
  }
  return ps.filter((_, i) => fica[i])
}
/** Cabe no aparelho e no banco: afrouxa a tolerância até ficar com no máximo este tanto de pontos. */
export function enxuga(ps: Ponto[], max = 1500): Ponto[] {
  for (let t = .01; ; t *= 1.7) { const r = simplifica(ps, t); if (r.length <= max) return r }
}

/* Onde estou ----------------------------------------------------------------------------------------------------------- */
export interface NaRota { indice: number; foraKm: number; faltaKm: number; feito: number }
/** Onde este ponto cai na rota, quanto falta e a que distância dela ele está. */
export function onde(ps: Ponto[], p: Ponto): NaRota {
  let indice = 0, fora = Infinity, t = 0, falta = 0, total = 0
  for (let i = 0; i < ps.length - 1; i++) { const x = noTrecho(p, ps[i], ps[i + 1]); if (x.km < fora) { fora = x.km; indice = i; t = x.t } }
  for (let i = 0; i < ps.length - 1; i++) { const km = distKm(ps[i], ps[i + 1]); total += km; if (i > indice) falta += km; else if (i === indice) falta += km * (1 - t) }
  return { indice, foraKm: fora, faltaKm: falta, feito: total ? 1 - falta / total : 0 }
}
/** O pedaço que falta, começando na posição atual sobre a rota. */
export function restante(ps: Ponto[], p: Ponto): Ponto[] {
  const { indice: i } = onde(ps, p), { t } = noTrecho(p, ps[i], ps[i + 1]), a = ps[i], b = ps[i + 1]
  return [[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], ...ps.slice(i + 1)]
}
/** Pontos espalhados por igual pelo caminho, para segurar o Google Maps na rota escolhida. */
export function pontosGuia(ps: Ponto[], n = 3): Ponto[] {
  const ac = [0]; for (let i = 1; i < ps.length; i++) ac.push(ac[i - 1] + distKm(ps[i - 1], ps[i]))
  const total = ac.at(-1)!
  if (total < 20) return []
  return Array.from({ length: n }, (_, k) => {
    const alvo = total * (k + 1) / (n + 1), i = Math.max(1, ac.findIndex(x => x >= alvo)), t = (alvo - ac[i - 1]) / (ac[i] - ac[i - 1] || 1), a = ps[i - 1], b = ps[i]
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  })
}
const ll = (p: Ponto) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`
/** O Waze só aceita o destino. O Google aceita até 3 pontos de passagem no celular. Nenhum dos dois conhece o caminhão. */
export const linkWaze = (ps: Ponto[]) => `https://waze.com/ul?ll=${encodeURIComponent(ll(ps.at(-1)!))}&navigate=yes`
export function linkGoogle(ps: Ponto[]) {
  const g = pontosGuia(ps)
  return `https://www.google.com/maps/dir/?api=1&travelmode=driving&dir_action=navigate&destination=${encodeURIComponent(ll(ps.at(-1)!))}${g.length ? '&waypoints=' + encodeURIComponent(g.map(ll).join('|')) : ''}`
}

/* Miniatura ------------------------------------------------------------------------------------------------------------ */
const mundo = ([la, lo]: Ponto, z: number): [number, number] => { const s = Math.sin(la * RAD), n = 256 * 2 ** z; return [(lo + 180) / 360 * n, (.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n] }
export interface Quadro { z: number; pecas: { k: string; x: number; y: number; url: string }[]; pontos: [number, number][] }
/** Enquadra a rota em uma caixa: quais pedaços de mapa buscar e onde a linha passa, em pixels. */
export function quadro(ps: Ponto[], w: number, h: number, borda = 26): Quadro {
  let z = 14
  const cx = (z: number) => { const m = ps.map(p => mundo(p, z)), xs = m.map(p => p[0]), ys = m.map(p => p[1]), a = xs.reduce((r, x) => Math.min(r, x), Infinity), b = xs.reduce((r, x) => Math.max(r, x), -Infinity), c = ys.reduce((r, x) => Math.min(r, x), Infinity), d = ys.reduce((r, x) => Math.max(r, x), -Infinity); return { m, a, b, c, d } }
  let q = cx(z)
  while (z > 3 && (q.b - q.a > w - borda * 2 || q.d - q.c > h - borda * 2)) q = cx(--z)
  const x0 = (q.a + q.b - w) / 2, y0 = (q.c + q.d - h) / 2, n = 2 ** z, pecas: Quadro['pecas'] = []
  for (let x = Math.floor(x0 / 256); x * 256 < x0 + w; x++) for (let y = Math.max(0, Math.floor(y0 / 256)); y * 256 < y0 + h && y < n; y++) pecas.push({ k: `${z}/${x}/${y}`, x: x * 256 - x0, y: y * 256 - y0, url: `https://tile.openstreetmap.org/${z}/${((x % n) + n) % n}/${y}.png` })
  return { z, pecas, pontos: q.m.map(([x, y]) => [Math.round((x - x0) * 10) / 10, Math.round((y - y0) * 10) / 10]) }
}

/* Pedágio -------------------------------------------------------------------------------------------------------------- */
const plano = (s: string) => s.split(',')[0].trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Quanto já se pagou de pedágio, só na ida, nas últimas viagens entre estas cidades, por eixo. null = nunca foi lançado nem previsto. */
export function pedagioPorEixo(d: Pick<Dados, 'viagens' | 'lancamentos' | 'caminhoes'>, origem: string, destino: string): { valor: number; pago: boolean } | null {
  const eixos = (id: string) => d.caminhoes.find(c => c.id === id)?.eixos || 0
  const vs = d.viagens.filter(v => v.status !== 'cancelada' && plano(v.origem) === plano(origem) && plano(v.destino) === plano(destino) && eixos(v.caminhao_id)).sort((a, b) => b.data_saida.localeCompare(a.data_saida))
  const ida = (total: number, v: typeof vs[number]) => total * v.km_previsto / (v.km_previsto + v.km_vazio) / eixos(v.caminhao_id)
  const pagos = vs.filter(v => v.status === 'concluida').map(v => ida(d.lancamentos.filter(l => l.viagem_id === v.id && l.tipo === 'pedagio').reduce((s, l) => s + l.valor, 0), v)).filter(x => x > 0).slice(0, 5)
  if (pagos.length) return { valor: pagos.reduce((a, b) => a + b, 0) / pagos.length, pago: true }
  const prev = vs.find(v => v.pedagio_previsto > 0)
  return prev ? { valor: ida(prev.pedagio_previsto, prev), pago: false } : null
}
/** Põe o pedágio conhecido nas opções. O histórico vale para a rota principal; nas outras, vai na proporção dos km pedagiados. */
export function comPedagio(rs: OpcaoRota[], porEixo: number | null, eixos: number): OpcaoRota[] {
  const base = Math.max(0, ...rs.map(r => r.kmPedagio))
  return rs.map(r => r.pedagio != null ? r : !r.temPedagio ? { ...r, pedagio: 0 } : { ...r, pedagio: porEixo == null || !base ? null : Math.round(porEixo * eixos * r.kmPedagio / base) })
}

/* Alertas de trânsito --------------------------------------------------------------------------------------------------- */
export interface Alerta { tipo: 'acidente' | 'bloqueio' | 'obra' | 'lento' | 'risco'; titulo: string; km: number; atraso: number; ponto: Ponto }
export interface Transito { atraso: number; alertas: Alerta[] }

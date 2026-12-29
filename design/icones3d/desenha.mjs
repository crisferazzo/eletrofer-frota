// Desenha em 3D os ícones novos sem o Blender: um traçador de luz pequeno, com as cores, as luzes, a câmera e os materiais de icones3d.py.
// Uso, na raiz do projeto: node design/icones3d/desenha.mjs [ícones] [estilos] [amostras] [pasta de saída]. Depois, node design/icones3d/monta.cjs
import { Worker, isMainThread, parentPort } from 'node:worker_threads'
import { mkdirSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const { hypot, min, max, abs, sqrt, cos, sin, PI, floor, random, atan2 } = Math, grau = PI / 180
const lin = h => [1, 3, 5].map(i => { const x = parseInt(h.slice(i, i + 2), 16) / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4 })

/* Cores: as mesmas tabelas de icones3d.py */
const CORES = { laranja: ['#ffa23a', '#ff6a2b', '#f0386b'], amarelo: ['#ffd94a', '#ffbd2e', '#ff8f3d'], azul: ['#35b6ff', '#1f86f0', '#4a52e0'], roxo: ['#a98bff', '#7d5cf0', '#5a35c8'], branco: ['#fbf9ff', '#ebe6f8', '#c9bbec'], cinza: ['#d9d6e6', '#b9b3cc', '#9187b0'], escuro: ['#55496e', '#3a2f54', '#2a1c48'], verde: ['#6fe07a', '#2fbf62', '#119a72'], vidro: ['#9be8ff', '#4cc4ff', '#2f8df5'], aco: ['#eceaf4', '#c4c0d6', '#9a92b8'], traco: ['#a79fc4', '#8f86b3', '#7a6fa6'] }
CORES.glifo = CORES.faixa = CORES.branco
const TONS = {
  laranja: { O: ['#f7763c', '#e4551b', '#c43e10'], T: ['#ffd9c4', '#ffc3a4', '#f5a57e'], W: ['#ffffff', '#faf6f3', '#e6dcd5'], X: ['#a3370f', '#842a0a', '#662007'] },
  claro: { O: ['#f7763c', '#e4551b', '#c43e10'], K: ['#5b5b64', '#43434b', '#303037'], S: ['#f4f4f6', '#e0e0e5', '#c3c3cb'], G: ['#a9a9b3', '#8f8f9a', '#767681'] },
  escuro: { O: ['#ff8a50', '#f56a2c', '#dd4f16'], K: ['#f3f3f5', '#dadade', '#b4b4bd'], S: ['#77777f', '#5e5e67', '#4a4a52'], G: ['#a5a5ae', '#8b8b95', '#73737d'] } }
TONS['mono-claro'] = { ...TONS.claro, O: ['#8f8f99', '#75757f', '#5f5f69'] }; TONS['mono-escuro'] = { ...TONS.escuro, O: ['#a5a5ae', '#8b8b95', '#73737d'] }
const BASE = { l: { laranja: 'O', amarelo: 'O', azul: 'O', roxo: 'O', branco: 'W', cinza: 'T', escuro: 'X', verde: 'O', vidro: 'W', aco: 'T', traco: 'T', glifo: 'W', faixa: 'W' }, n: { laranja: 'O', amarelo: 'O', azul: 'K', roxo: 'K', branco: 'S', cinza: 'G', escuro: 'K', verde: 'O', vidro: 'S', aco: 'S', traco: 'G', glifo: 'S', faixa: 'S' } }
const REAL = { aco: ['#c9cbd0', 1, .3, 0, 'escova', 1, .1], latao: ['#d2ab66', 1, .3, 0, 'escova', 1, .08], ferro: ['#a3a8af', 1, .42, 0, 'escova', 1, .12], borracha: ['#54565c', 0, .72, 0, 'grao', 9, .12], papel: ['#f3ead9', 0, .85, 0, 'fibra', 5, .12], madeira: ['#b98a5b', 0, .5, .15, 'madeira', 1, .12], petroleo: ['#3f6f86', 0, .34, .7], terracota: ['#bd6246', 0, .36, .6], creme: ['#efe6d8', 0, .36, .6], mostarda: ['#d3a24a', 0, .36, .6], salvia: ['#7c9674', 0, .36, .6], vidro: ['#7fa6b8', .1, .15, 1], tinta: ['#3b4550', 0, .5, .1] }

/* Formas planas na grade de 24: funções de distância, negativas por dentro */
const ret = (x, y, w, h, r) => (a, b) => { const p = abs(a - x - w / 2) - w / 2 + r, q = abs(b - y - h / 2) - h / 2 + r; return min(max(p, q), 0) + hypot(max(p, 0), max(q, 0)) - r }
const circ = (x, y, r) => (a, b) => hypot(a - x, b - y) - r
const seg = (a, b, [x, y], [u, v]) => { const p = u - x, q = v - y, t = max(0, min(1, ((a - x) * p + (b - y) * q) / (p * p + q * q || 1))); return hypot(a - x - p * t, b - y - q * t) }
const linha = ps => (a, b) => { let d = 1e9; for (let i = 1; i < ps.length; i++) d = min(d, seg(a, b, ps[i - 1], ps[i])); return d }
const poli = (ps, r = 0) => { // encolhe r e devolve r: cantos redondos
  const n = ps.length, s = Math.sign(ps.reduce((t, p, i) => { const q = ps[(i + 1) % n]; return t + p[0] * q[1] - q[0] * p[1] }, 0))
  const N = ps.map((p, i) => { const q = ps[(i + 1) % n], l = hypot(q[0] - p[0], q[1] - p[1]); return [-(q[1] - p[1]) / l * s, (q[0] - p[0]) / l * s] })
  const v = ps.map((p, i) => { const a = N[(i + n - 1) % n], b = N[i], k = r / max(.2, 1 + a[0] * b[0] + a[1] * b[1]); return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k] })
  return (a, b) => { let d = 1e9, dentro = false; for (let i = 0, j = n - 1; i < n; j = i++) { const p = v[i], q = v[j]; d = min(d, seg(a, b, p, q)); if ((p[1] > b) !== (q[1] > b) && a < (q[0] - p[0]) * (b - p[1]) / (q[1] - p[1]) + p[0]) dentro = !dentro } return (dentro ? -d : d) - r } }
const junta = (k, ...f) => (a, b) => f.map(g => g(a, b)).reduce((x, y) => { const h = max(k - abs(x - y), 0) / (k || 1); return min(x, y) - h * h * k / 4 })
const corta = (...f) => (a, b) => max(...f.map(g => g(a, b))), fura = (f, g) => (a, b) => max(f(a, b), -g(a, b))
const gira = (f, x, y, g) => { const c = cos(g * grau), s = sin(g * grau); return (a, b) => f(x + (a - x) * c + (b - y) * s, y - (a - x) * s + (b - y) * c) }
const arco = (x, y, r, a, b, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const t = (a + (b - a) * i / n) * grau; return [x + r * cos(t), y + r * sin(t)] })
const gota = (x, y, r, alto) => { const t = Math.acos(r / alto) / grau; return poli([[x, y - alto], ...arco(x, y, r, -90 + t, 270 - t, 48)], .5) }
const curva = (p, c, d, q, n = 14) => Array.from({ length: n }, (_, i) => { const t = i / n, u = 1 - t; return [0, 1].map(k => u * u * u * p[k] + 3 * u * u * t * c[k] + 3 * u * t * t * d[k] + t * t * t * q[k]) })

/* Peças em 3D. A forma plana vira uma tabela, para a conta por raio custar sempre o mesmo. */
const PASSO = .06, INI = -4, LADO = 534
let pecas = []
function tabela(f) { const t = new Float32Array(LADO * LADO); let a = 99, b = 99, c = -99, d = -99; for (let j = 0; j < LADO; j++) for (let i = 0; i < LADO; i++) { const x = INI + i * PASSO, y = INI + j * PASSO, v = t[j * LADO + i] = f(x, y); if (v <= 0) { a = min(a, x); c = max(c, x); b = min(b, y); d = max(d, y) } } return { t, cx: [a, b, c, d] } }
const poe = (tipo, cor, g, r, h, z, lo, hi) => pecas.push({ tipo, cor, t: g?.t, r, h, z, lo, hi })
const chapa = (f, cor, esp = 2, bis = .6, z = 0) => { const g = tabela(f), [a, b, c, d] = g.cx, h = max(0, esp / 2 - bis); poe(0, cor, g, bis, h, z, [a - 12, 12 - d, z - h - bis], [c - 12, 12 - b, z + h + bis]) }
const tubo = (ls, r, cor, z = 0) => { const f = ls.map(linha), g = tabela((a, b) => min(...f.map(q => q(a, b))) - r), [a, b, c, d] = g.cx; poe(1, cor, g, r, 0, z, [a - 12, 12 - d, z - r], [c - 12, 12 - b, z + r]) }
const bola = (x, y, r, cor, z = 0, ez = 1) => { pecas.push({ tipo: 2, cor, r, h: ez, z, x: x - 12, y: 12 - y, lo: [x - 12 - r, 12 - y - r, z - r * ez], hi: [x - 12 + r, 12 - y + r, z + r * ez] }) }
/** Peça torneada: o perfil, desenhado em volta de x = 12, gira em torno do eixo vertical. */
const torno = (f, cor) => { const g = tabela(f), [, b, c, d] = g.cx, r = c - 12; poe(3, cor, g, 0, 0, 0, [-r, 12 - d, -r], [r, 12 - b, r]) }
const roda = (x, y, r, z) => { chapa(circ(x, y, r), 'escuro', 2.4, .7, z); chapa(circ(x, y, r * .5), 'aco', 2.9, .3, z) }

const le = (t, x, y) => { let u = (x - INI) / PASSO, v = (y - INI) / PASSO; u = max(0, min(LADO - 1.001, u)); v = max(0, min(LADO - 1.001, v)); const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * LADO + i; return (t[k] * (1 - a) + t[k + 1] * a) * (1 - b) + (t[k + LADO] * (1 - a) + t[k + LADO + 1] * a) * b }
function dist(p, x, y, z) {
  if (p.tipo === 0) { const d = le(p.t, x + 12, 12 - y) + p.r, w = abs(z - p.z) - p.h; return min(max(d, w), 0) + sqrt(max(d, 0) ** 2 + max(w, 0) ** 2) - p.r }
  if (p.tipo === 1) { const d = max(0, le(p.t, x + 12, 12 - y) + p.r), w = z - p.z; return sqrt(d * d + w * w) - p.r }
  if (p.tipo === 2) { const a = x - p.x, b = y - p.y, c = (z - p.z) / p.h; return (sqrt(a * a + b * b + c * c) - p.r) * min(1, p.h) }
  return le(p.t, 12 + sqrt(x * x + z * z), 12 - y)
}

/* Os desenhos */
const GIRO = { ajustes: -16, combustivel: -20, painel: -16, maquina: -24, obra: -14, deposito: -14, oleo: -14, limpeza: -10, alimentacao: -12, descarga: -18 }
const seta = (x, y, a, r, cor, z) => tubo([[[x, y], [x, a]], [[x - 4, a - 4], [x, a], [x + 4, a - 4]]], r, cor, z)
const D = {
  // Três que já existiam, para conferir a luz e as cores com os originais
  painel() { for (const [x, y, c] of [[2.6, 2.6, 'laranja'], [12.7, 2.6, 'azul'], [2.6, 12.7, 'roxo'], [12.7, 12.7, 'amarelo']]) chapa(ret(x, y, 8.7, 8.7, 2.3), c, 4, 1.3) },
  ajustes() { const ps = []; for (let i = 0; i < 8; i++) for (const [a, r] of [[-16.5, 7.6], [-10, 10.6], [10, 10.6], [16.5, 7.6]]) { const t = (i * 45 + a - 90) * grau; ps.push([12 + r * cos(t), 12 + r * sin(t)]) } chapa(fura(poli(ps, .5), circ(12, 12, 3.7)), 'cinza', 4, .75); chapa(fura(circ(12, 12, 6), circ(12, 12, 3.4)), 'azul', 2.6, .8, 1.5) },

  obra() { // cone
    chapa(ret(2.2, 18.8, 19.6, 3.2, 1.2), 'escuro', 15, 1)
    const cone = poli([[10, 1.8], [14, 1.8], [18.6, 19.4], [5.4, 19.4]], .9), faixa = (a, b) => corta((x, y) => cone(x, y) - .22, ret(0, a, 24, b, .25))
    torno(cone, 'laranja'); torno(faixa(6.2, 3.1), 'branco'); torno(faixa(12.6, 3.3), 'branco')
  },
  maquina() { // escavadeira
    chapa(ret(1, 16, 15, 6, 3), 'escuro', 8.4, 1); for (const x of [4.1, 8.5, 12.9]) chapa(circ(x, 19, 1.35), 'aco', 9, .3)
    chapa(ret(1.4, 10, 13.6, 6, 1.7), 'amarelo', 7.4, 1.1); chapa(poli([[4.2, 3], [10.4, 3], [12.6, 7.4], [12.6, 12], [4.2, 12]], 1.2), 'amarelo', 6.4, 1)
    chapa(poli([[6.1, 5], [9.6, 5], [10.9, 7.8], [10.9, 10.2], [6.1, 10.2]], .6), 'vidro', 7, .3)
    tubo([[[13.4, 12.2], [16.4, 3.8]], [[16.4, 3.8], [20.6, 10.4]]], 1.3, 'laranja', 1)
    chapa(poli([[17.6, 10], [22.9, 9.4], [23, 14.6], [20.4, 16.4], [17, 14.6]], 1), 'cinza', 5, .8, 1)
  },
  deposito() { // tambor com a gota
    torno(corta(ret(4.4, 2.6, 15.2, 19, 1.4)), 'azul'); for (const y of [2.3, 7.4, 15.4, 20.3]) torno(ret(3.9, y, 16.2, 1.5, .7), 'cinza')
    torno(ret(5.6, 2, 12.8, 1.6, .5), 'escuro'); chapa(gota(12, 13.1, 3.2, 6.2), 'laranja', 3.4, 1.1, 7.7)
  },
  oleo() { // almotolia pingando
    tubo([[[5, 10], [2.4, 10], [1.9, 11.6], [2.5, 16.4], [5, 17.6]]], 1.05, 'escuro'); tubo([[[14.6, 12], [20.6, 6]]], 1.3, 'cinza')
    chapa(poli([[4, 7.4], [16, 7.4], [17.6, 21.6], [4, 21.6]], 2.1), 'laranja', 6.8, 1.4); chapa(ret(6.4, 3.2, 6.8, 5, 1.1), 'escuro', 5, .9); tubo([[[7.2, 14.6], [13.4, 14.6]]], .9, 'faixa', 3.4)
    chapa(gota(20.5, 16.6, 2.7, 6), 'amarelo', 3.6, 1.3, .8)
  },
  escudo() {
    const e = (k, y) => { const X = x => 12 + (x - 12) * k, Y = v => y + (v - 12) * k; return poli([[12, 1.4], [21, 4.6], [21, 11.2], ...curva([21, 11.2], [21, 16.8], [17.4, 20.8], [12, 22.8]).slice(1), [12, 22.8], ...curva([12, 22.8], [6.6, 20.8], [3, 16.8], [3, 11.2]).slice(1), [3, 11.2], [3, 4.6]].map(([a, b]) => [X(a), Y(b)]), 1.1) }
    chapa(e(1.03, 12), 'azul', 3.6, 1.2); chapa(e(.76, 11.8), 'branco', 1.8, .6, 1.5); tubo([[[8.3, 11.9], [11, 14.6], [15.9, 8.9]]], 1.15, 'verde', 2.8)
  },
  alvo() {
    tubo([[[12, 1.6], [12, 5]], [[12, 19], [12, 22.4]], [[1.6, 12], [5, 12]], [[19, 12], [22.4, 12]]], 1.15, 'escuro', .4)
    chapa(circ(12, 12, 8.7), 'laranja', 3.4, 1.1); chapa(circ(12, 12, 5.9), 'branco', 1.8, .6, 1.4); chapa(circ(12, 12, 2.9), 'laranja', 2.2, .9, 2.2)
  },
  arla() { chapa(gota(12, 14.6, 7.7, 13.2), 'azul', 5.4, 2.4); tubo([arco(12, 14.6, 4.7, 165, 95)], .85, 'faixa', 2.4) },
  alimentacao() { // garfo e faca
    const dente = x => ret(x, 1.8, 1.9, 7.6, .95); chapa(junta(.5, dente(2.4), dente(5.65), dente(8.9), fura(ret(2.4, 4, 8.4, 8.8, 3.6), (a, b) => b - 7.4), ret(5.3, 11, 2.6, 5, .4)), 'aco', 2.6, .75)
    chapa(poli([[15, 14.6], [15, 7.4], ...curva([15, 7.4], [15, 4], [16.8, 1.9], [19.8, 1.6]).slice(1), [19.8, 1.6], [19.8, 14.6]], .7), 'aco', 2.4, .7)
    chapa(ret(4.7, 13, 3.8, 9.4, 1.8), 'laranja', 3.8, 1.5); chapa(ret(15.7, 13, 3.8, 9.4, 1.8), 'laranja', 3.8, 1.5)
  },
  estacionamento() { chapa(ret(1.8, 1.8, 20.4, 20.4, 4.8), 'azul', 3.8, 1.2); tubo([[[9.2, 17.6], [9.2, 6.6], [12.4, 6.6], ...arco(12.4, 10, 3.4, -90, 90), [9.2, 13.4]]], 1.35, 'glifo', 2) },
  descarga() { // seta entrando na caixa
    chapa(ret(2.2, 9.4, 19.6, 12.8, 2.4), 'azul', 8.6, 1.2); tubo([[[6, 19], [9, 19]]], .7, 'faixa', 4.3); seta(12, 2.6, 14.4, 1.6, 'laranja', 5.6)
  },
  triagem() { // prancheta
    chapa(ret(2.8, 2.8, 18.4, 19.8, 3.6), 'laranja', 3.2, 1.1); chapa(ret(4.9, 5, 14.2, 15.4, 1.8), 'branco', 1.6, .5, 1.4); chapa(ret(7.4, 1.2, 9.2, 4.8, 1.6), 'escuro', 3, .9, 1.9)
    tubo([[[8.2, 13], [10.9, 15.7], [15.8, 10]]], 1.15, 'verde', 2.7)
  },
  limpeza() { // vassoura
    const g = f => gira(f, 12, 12, 24)
    chapa(g(ret(10.5, 1.2, 3, 10, 1.4)), 'azul', 3, 1.3); chapa(g(poli([[8.4, 11.6], [15.6, 11.6], [19.4, 22.8], [4.6, 22.8]], 1)), 'amarelo', 5, 1.3); chapa(g(ret(6.6, 8.8, 10.8, 4.4, 1.7)), 'laranja', 5.8, 1.4)
    for (const [a, b] of [[10, 8], [12, 12], [14, 16]]) chapa(g(poli([[a - .42, 15.2], [a + .42, 15.2], [b + .42, 20.6], [b - .42, 20.6]], .36)), 'laranja', 1, .25, 2.3)
    const e = []; for (let i = 0; i < 8; i++) { const r = i % 2 ? 1.4 : 3.7, t = i * 45 * grau; e.push([5.2 + r * sin(t), 6 - r * cos(t)]) } chapa(poli(e, .3), 'verde', 2.4, .7)
  },
  menu() { for (const [y, c] of [[4.8, 'laranja'], [12, 'azul'], [19.2, 'roxo']]) chapa(ret(2, y - 2.3, 20, 4.6, 2.2), c, 4.4, 1.7) },
}
// Trocas de papel por ícone: l nos tons de laranja, n nos grafites e neutros
const PAPEL = {
  l: { painel: { azul: 'T', roxo: 'T' }, ajustes: { cinza: 'O', azul: 'W' }, maquina: { vidro: 'W', laranja: 'X', cinza: 'X' }, deposito: { laranja: 'W', escuro: 'X' }, oleo: { cinza: 'X' }, limpeza: { azul: 'X', amarelo: 'T', laranja: 'O' }, descarga: { azul: 'T', faixa: 'O' }, menu: { azul: 'T' } },
  n: { painel: { amarelo: 'K' }, ajustes: { cinza: 'K', azul: 'O' }, maquina: { amarelo: 'K', escuro: 'G' }, oleo: { laranja: 'K', escuro: 'G' }, deposito: { escuro: 'G' }, alimentacao: { aco: 'K' }, estacionamento: { glifo: 'O' }, triagem: { laranja: 'K', escuro: 'G' }, limpeza: { azul: 'G', amarelo: 'K' }, arla: { faixa: 'O' } } }
const USA = { painel: { laranja: 'terracota', azul: 'petroleo', roxo: 'salvia', amarelo: 'mostarda' }, ajustes: { cinza: 'aco', azul: 'latao' },
  obra: { escuro: 'borracha', laranja: 'terracota', branco: 'creme' }, maquina: { escuro: 'borracha', aco: 'aco', amarelo: 'mostarda', vidro: 'vidro', laranja: 'mostarda', cinza: 'ferro' }, deposito: { azul: 'petroleo', cinza: 'aco', escuro: 'ferro', laranja: 'mostarda' }, oleo: { escuro: 'borracha', cinza: 'aco', laranja: 'terracota', faixa: 'creme', amarelo: 'mostarda' },
  escudo: { azul: 'petroleo', branco: 'creme', verde: 'salvia' }, alvo: { escuro: 'tinta', laranja: 'terracota', branco: 'creme' }, arla: { azul: 'petroleo', faixa: 'creme' }, alimentacao: { aco: 'aco', laranja: 'madeira' }, estacionamento: { azul: 'petroleo', glifo: 'creme' }, descarga: { azul: 'madeira', faixa: 'tinta', laranja: 'terracota' },
  triagem: { laranja: 'madeira', branco: 'papel', escuro: 'aco', verde: 'salvia' }, limpeza: { azul: 'madeira', amarelo: 'mostarda', laranja: 'terracota', verde: 'salvia' }, menu: { laranja: 'terracota', azul: 'petroleo', roxo: 'mostarda' } }

/* Ruído das texturas dos materiais */
const sorte = (i, j, k) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647 - 7919); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296 }
const ruido1 = (x, y, z) => { const i = floor(x), j = floor(y), k = floor(z), s = t => t * t * (3 - 2 * t), a = s(x - i), b = s(y - j), c = s(z - k); let r = 0; for (let n = 0; n < 8; n++) { const p = n & 1, q = n >> 1 & 1, o = n >> 2; r += (p ? a : 1 - a) * (q ? b : 1 - b) * (o ? c : 1 - c) * sorte(i + p, j + q, k + o) } return r }
const ruido = (x, y, z) => { let r = 0, a = .5, t = 0; for (let i = 0; i < 4; i++) { r += a * ruido1(x, y, z); t += a; a *= .5; x *= 2; y *= 2; z *= 2 } return r / t }
const altura = (m, x, y, z) => { const [a, b, c] = m.esc; let d = 0; if (m.tx === 'madeira') d = 1.2 * ruido1(x * a + 9, y * b, z * c); return ruido(x * a + d, y * b + d, z * c) }

function material(nome, tema, p) {
  if (tema === 'real') { const [c, metal, rug, verniz, tx, es, fo] = REAL[USA[nome][p.cor]]; return { c: lin(c), metal, rug, verniz: verniz * .5, vr: .12, tx, fo, esc: { escova: [.35, 9, 3], madeira: [2.4, .35, 1] }[tx] ?? [es, es, es], k: { escova: .72, madeira: .5, fibra: .93, grao: .68 }[tx] } }
  const f = tema === 'laranja' ? 'l' : 'n', g = tema === 'colorido' ? CORES[p.cor] : TONS[tema][PAPEL[f][nome]?.[p.cor] ?? BASE[f][p.cor]]
  return { g: g.map(lin), borda: lin(tema === 'colorido' ? '#e6c8ff' : '#ffffff'), metal: 0, rug: p.cor === 'vidro' || p.cor === 'aco' ? .28 : .42, verniz: tema === 'colorido' ? .18 : .08, vr: .3 }
}
const esc = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], uni = a => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }, vet = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const base = n => { const t = uni(abs(n[0]) > .8 ? vet([0, 1, 0], n) : vet([1, 0, 0], n)); return [t, vet(n, t)] }
const LUZ = 1 / PI // potência do Blender para radiância

function desenha(nome, tema, T, amostras) {
  pecas = []; D[nome](); const cena = pecas, M = cena.map(p => material(nome, tema, p)), colorido = tema === 'colorido'
  const ax = (colorido ? 12 : 8) * grau, ay = (GIRO[nome] ?? -16) * (colorido ? 1 : .6) * grau, cx = cos(ax), sx = sin(ax), cy = cos(ay), sy = sin(ay)
  const vai = ([x, y, z]) => { const v = y * cx - z * sx, w = y * sx + z * cx; return [x * cy + w * sy, v, -x * sy + w * cy] }, volta = ([x, y, z]) => { const u = x * cy - z * sy, w = x * sy + z * cy; return [u, y * cx + w * sx, -y * sx + w * cx] }
  const mi = [99, 99], ma = [-99, -99]; for (const p of cena) for (let n = 0; n < 8; n++) { const q = vai([n & 1 ? p.lo[0] : p.hi[0], n & 2 ? p.lo[1] : p.hi[1], n & 4 ? p.lo[2] : p.hi[2]]); for (const i of [0, 1]) { mi[i] = min(mi[i], q[i]); ma[i] = max(ma[i], q[i]) } }
  const lado = max(ma[0] - mi[0], ma[1] - mi[1]) * 1.13, C = [(mi[0] + ma[0]) / 2, (mi[1] + ma[1]) / 2, lado * 110 / 36 + 2], olho = volta(C)
  const luzes = (colorido ? [[[-22, 26, 34], 22, 12500, '#fff6e8'], [[30, 4, 22], 26, 5200, '#e2d4ff'], [[4, -30, 16], 24, 3600, '#ffc4e6'], [[0, 22, -20], 20, 1500, '#ffffff']] : [[[-22, 26, 34], 24, 12500, '#ffffff'], [[30, 4, 22], 26, 4200, '#ffffff'], [[4, -30, 16], 24, 2200, '#ffffff']])
    .map(([p, t, w, c]) => { const n = uni(p.map(v => -v)), [a, b] = base(n); return { p: volta(p), n: volta(n), a: volta(a), b: volta(b), t, L: lin(c).map(v => v * w * LUZ), area: t * t } })
  const CEU = lin(colorido ? '#f1ecff' : '#ffffff').map(v => v * .55), R = ['#938b83', '#dedcd9', '#fffaf2'].map(lin), cima = volta([0, 1, 0])
  const ceu = d => { if (tema !== 'real') return CEU; const t = esc(d, cima) * .5 + .5, k = max(0, min(1, t < .5 ? (t - .3) / .2 : (t - .5) / .22)), a = t < .5 ? R[0] : R[1], b = t < .5 ? R[1] : R[2]; return a.map((v, i) => (v + (b[i] - v) * k) * .75) }
  const lista = new Array(cena.length), entra = new Float64Array(cena.length), sai = new Float64Array(cena.length)
  function raio(o, d, sombra) {
    let n = 0, t = 1e9, fim = 0
    for (let k = 0; k < cena.length; k++) { const p = cena[k]; let a = 1e-3, b = 1e9; for (let i = 0; i < 3; i++) { const v = 1 / (d[i] || 1e-12), u = (p.lo[i] - .02 - o[i]) * v, w = (p.hi[i] + .02 - o[i]) * v; a = max(a, min(u, w)); b = min(b, max(u, w)) } if (a < b) { lista[n] = k; entra[n] = a; sai[n++] = b; t = min(t, a); fim = max(fim, b) } }
    for (let s = 0; s < 160 && t < fim; s++) {
      const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t; let m = 1e9, q = -1
      for (let i = 0; i < n; i++) { if (t > sai[i]) continue; const e = t < entra[i] ? entra[i] - t + .01 : dist(cena[lista[i]], x, y, z); if (e < m) { m = e; q = lista[i] } }
      if (m < .003) return sombra ? true : { t, k: q }
      t += m > 1e8 ? 1e9 : m * .95
    }
    return null
  }
  const normal = (p, x, y, z) => { const e = .05, a = dist(p, x + e, y - e, z - e), b = dist(p, x - e, y - e, z + e), c = dist(p, x - e, y + e, z - e), d = dist(p, x + e, y + e, z + e); return uni([a - b - c + d, -a - b + c + d, -a + b - c + d]) }
  function pele(k, P, n, v) { // cor e normal no ponto
    const m = M[k], p = cena[k]
    if (m.g) { const t = (P[1] - p.lo[1]) / (p.hi[1] - p.lo[1]), [a, c, d] = m.g, f = (1 - sqrt(abs(esc(n, v)))) * .5, b = t < .5 ? max(0, (t - .02) / .48) : min(1, (t - .5) / .45); return [t < .5 ? 0 : 1].flatMap(q => [0, 1, 2].map(i => { const u = q ? c[i] + (a[i] - c[i]) * b : d[i] + (c[i] - d[i]) * b, w = m.borda[i]; return u * (1 - f) + f * ((1 - u) * w * u + u * (1 - (1 - w) * (1 - u))) })) }
    if (!m.tx) return m.c
    const h = altura(m, ...P), e = .03, g = [0, 1, 2].map(i => { const q = [...P]; q[i] += e; return (altura(m, ...q) - h) / e }), s = esc(g, n), f = m.fo * .25; for (let i = 0; i < 3; i++) n[i] -= f * (g[i] - s * n[i]); const l = hypot(...n); for (let i = 0; i < 3; i++) n[i] /= l
    const q = max(0, min(1, (h - .35) / .3)), z = m.k + (1.08 - m.k) * q; return m.c.map(c => min(1, c * z))
  }
  const ggx = (nl, nv, nh, a) => { const a2 = a * a, d = nh * nh * (a2 - 1) + 1, D_ = a2 / (PI * d * d), G = .5 / (nl * sqrt(nv * nv * (1 - a2) + a2) + nv * sqrt(nl * nl * (1 - a2) + a2)); return D_ * G }
  const fr = (f0, c) => f0 + (1 - f0) * (1 - c) ** 5
  function luzEm(o, d) {
    let soma = [0, 0, 0], peso = [1, 1, 1], bateu = false
    for (let salto = 0; salto < 4; salto++) {
      const h = raio(o, d); if (!h) { if (!salto) return null; const c = ceu(d); for (let i = 0; i < 3; i++) soma[i] += min(4, peso[i] * c[i]); break }
      bateu = true
      const P = [o[0] + d[0] * h.t, o[1] + d[1] * h.t, o[2] + d[2] * h.t], v = [-d[0], -d[1], -d[2]], m = M[h.k], n = normal(cena[h.k], ...P), geo = [...n], cor = pele(h.k, P, n, v), O = P.map((x, i) => x + geo[i] * .02), nv = max(.02, esc(n, v)), al = max(.02, m.rug * m.rug), av = m.vr * m.vr
      for (const l of luzes) {
        const a = (random() - .5) * l.t, b = (random() - .5) * l.t, q = [0, 1, 2].map(i => l.p[i] + l.a[i] * a + l.b[i] * b - O[i]), r2 = esc(q, q), L = q.map(x => x / sqrt(r2)), nl = esc(n, L), cl = -esc(l.n, L); if (nl <= 0 || cl <= 0 || esc(geo, L) <= 0) continue
        const H = uni([L[0] + v[0], L[1] + v[1], L[2] + v[2]]), nh = max(0, esc(n, H)), vh = max(0, esc(v, H)); if (raio(O, L, true)) continue
        const s = ggx(nl, nv, nh, al), cv = m.verniz * fr(.04, vh), z = m.verniz ? cv * ggx(nl, nv, nh, av) : 0, g = nl * cl / r2
        for (let i = 0; i < 3; i++) { const f0 = .04 + (cor[i] - .04) * m.metal, F = fr(f0, vh); soma[i] += min(6, peso[i] * l.L[i] * g * (((1 - m.metal) * (1 - fr(.04, nv)) * cor[i] / PI + F * s) * (1 - cv) + z)) }
      }
      // Próximo salto: reflexo ou difuso
      const Fv = m.verniz * fr(.04, nv), Fs = m.metal ? .9 : fr(.04, nv), u = random(), [t1, t2] = base(n), f = 2 * PI * random(), k = random(); let nd
      if (u < Fv + (1 - Fv) * Fs) { const rv = u < Fv, a = rv ? av : al, ct = sqrt((1 - k) / (1 + (a * a - 1) * k)), st = sqrt(1 - ct * ct), H = [0, 1, 2].map(i => t1[i] * st * cos(f) + t2[i] * st * sin(f) + n[i] * ct), vh = esc(v, H); nd = H.map((x, i) => 2 * vh * x - v[i]); if (vh <= 0 || esc(nd, geo) <= 0) break; if (!rv && m.metal) for (let i = 0; i < 3; i++) peso[i] *= (.04 + (cor[i] - .04) * m.metal) / Fs }
      else { if (m.metal > .5) break; const r = sqrt(k), z = sqrt(1 - k); nd = [0, 1, 2].map(i => t1[i] * r * cos(f) + t2[i] * r * sin(f) + n[i] * z); if (esc(nd, geo) <= 0) break; for (let i = 0; i < 3; i++) peso[i] *= cor[i] }
      o = O; d = uni(nd)
    }
    return bateu ? soma : null
  }
  const px = Buffer.alloc(T * T * 4), g = sqrt(amostras) | 0, srgb = v => 255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055)
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    let a = 0; const c = [0, 0, 0]
    for (let s = 0; s < g * g; s++) { if (s === g && !a && ![[0, 0], [1, 0], [0, 1], [1, 1]].some(([i, j]) => raio(olho, volta(uni([((x + i) / T - .5) * 36 / 110, (.5 - (y + j) / T) * 36 / 110, -1]))))) break
      const u = (x + (s % g + random()) / g) / T - .5, v = .5 - (y + (floor(s / g) + random()) / g) / T, r = luzEm(olho, volta(uni([u * 36 / 110, v * 36 / 110, -1]))); if (r) { a++; for (let i = 0; i < 3; i++) c[i] += min(1.5, r[i]) } }
    const k = (y * T + x) * 4; if (a) { for (let i = 0; i < 3; i++) px[k + i] = min(255, srgb(min(1, c[i] / a)) + .5); px[k + 3] = 255 * a / (g * g) + .5 }
  }
  return px
}

const T = 240, NOVOS = Object.keys(D).filter(n => n !== 'painel' && n !== 'ajustes'), TEMAS = ['colorido', 'real', 'laranja', 'claro', 'escuro', 'mono-claro', 'mono-escuro']
if (isMainThread) {
  const [ic, te, am = '144', saida = 'design/icones3d'] = process.argv.slice(2), fila = (te ? te.split(',') : TEMAS).flatMap(t => (ic ? ic.split(',') : NOVOS).map(n => [n, t])), ini = Date.now()
  await Promise.all(Array.from({ length: min(fila.length, max(1, availableParallelism() - 2)) }, () => new Promise((ok, erro) => {
    const w = new Worker(fileURLToPath(import.meta.url)), manda = () => { const x = fila.shift(); if (x) w.postMessage([...x, +am]); else { w.terminate(); ok() } }
    w.on('error', erro); w.on('message', async ([n, t, px]) => { mkdirSync(`${saida}/${t}`, { recursive: true }); await sharp(Buffer.from(px), { raw: { width: T, height: T, channels: 4 } }).png().toFile(`${saida}/${t}/${n}.png`); manda() }); manda()
  })))
  console.log('pronto em', Math.round((Date.now() - ini) / 1000), 's')
} else parentPort.on('message', ([n, t, am]) => parentPort.postMessage([n, t, desenha(n, t, T, am)]))

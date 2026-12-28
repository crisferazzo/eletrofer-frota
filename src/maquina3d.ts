// Desenho 3D das máquinas, com as mesmas peças, materiais, luz e ângulo dos caminhões (caminhao3d.ts).
// Eixos: x aponta para a frente, y para cima, z para o lado de quem olha. Em metros, com as proporções ajustadas para caber num ícone.
import type { Material } from 'three'
import type { Obra } from './caminhao3d'

type P = [number, number]
const lados = (f: (s: number) => void) => { f(1); f(-1) }

function oficina(o: Obra) {
  const m = o.m
  /** Barra reta entre dois pontos vistos de lado. */
  const barra = (a: P, b: P, e: number, w: number, mat: Material, z = 0, r = .05) => { const q = o.chapa(a, b, w, e, mat, 0, r); q.position.z = z; return q }
  const haste = (a: P, b: P, r: number, mat: Material, z = 0) => { const q = o.tubo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z, r, Math.hypot(b[0] - a[0], b[1] - a[1]), mat, 'y', 20); q.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2; return q }
  /** Pistão hidráulico: camisa preta e haste cromada. */
  const pistao = (a: P, b: P, r = .08, z = 0) => { const c: P = [a[0] + (b[0] - a[0]) * .58, a[1] + (b[1] - a[1]) * .58]; haste(a, c, r, m.preto, z); haste(c, b, r * .55, m.cromo, z); for (const [x, y] of [a, b]) o.tubo(x, y, z, r * 1.15, r * 2.6, m.chassi) }
  const pino = (x: number, y: number, r: number, w: number, z = 0) => { o.tubo(x, y, z, r, w, m.chassi); o.tubo(x, y, z, r * .55, w + .05, m.aco) }
  /** Pneu alto com garras e aro da cor da máquina. */
  const pneu = (x: number, r: number, z: number, l: number, garras = 16, aro: Material = m.pintura) => {
    const f = z < 0 ? -1 : 1; o.tubo(x, r, z, r * .95, l, m.pneu, 'z', 44); o.tubo(x, r, z, r * .86, l + .05, m.pneu, 'z', 44)
    for (let i = 0; i < garras; i++) for (const s of [1, -1]) { const a = (i + (s > 0 ? 0 : .5)) / garras * Math.PI * 2, q = o.caixa(x + Math.cos(a) * r * .955, r + Math.sin(a) * r * .955, z + s * l * .24, r * .09, r * .15, l * .46, m.pneu, .015); q.rotation.z = a; q.rotateX(s * .35) }
    const k = z + f * (l / 2 + .02); o.tubo(x, r, k, r * .56, .06, aro, 'z', 36); o.tubo(x, r, k + f * .02, r * .44, .05, m.chassi, 'z', 32); o.tubo(x, r, k + f * .04, r * .3, .06, aro, 'z', 28); o.tubo(x, r, k + f * .07, r * .13, .08, m.aco, 'z', 20)
  }
  const par = (x: number, r: number, w: number, l: number, garras = 16) => { lados(s => pneu(x, r, s * (w / 2 - l / 2), l, garras)); o.tubo(x, r, 0, r * .16, w - l, m.chassi) }
  /** Par de esteiras com sapatas, rodas e roletes. */
  const esteira = (x0: number, x1: number, h: number, w: number, l: number) => {
    const r = h / 2, reto = x0 - x1 - h, volta = reto * 2 + Math.PI * h, n = Math.round(volta / .17), a0 = x0 - r, b0 = x1 + r
    lados(s => {
      const z = s * (w / 2 - l / 2), f = s * (w / 2)
      o.perfil([[x1 + .05, .05], [x1 + .05, h - .05, r], [x0 - .05, h - .05, r], [x0 - .05, .05, r]], l * .86, m.preto, .02, z)
      for (let i = 0; i < n; i++) {
        let d = i / n * volta, x: number, y: number, g: number
        if (d < reto) { x = b0 + d; y = h; g = 0 } else if ((d -= reto) < Math.PI * r) { const a = Math.PI / 2 - d / r; x = a0 + Math.cos(a) * r; y = r + Math.sin(a) * r; g = a - Math.PI / 2 } else if ((d -= Math.PI * r) < reto) { x = a0 - d; y = 0; g = 0 } else { const a = -Math.PI / 2 - (d - reto) / r; x = b0 + Math.cos(a) * r; y = r + Math.sin(a) * r; g = a - Math.PI / 2 }
        o.caixa(x, y + (y < .01 ? .03 : 0), z, .135, .07, l, m.chassi, .015).rotation.z = g
      }
      o.caixa((x0 + x1) / 2, r, f - s * .02, reto + r * .3, h * .3, .1, m.pintura, .04)
      for (const x of [a0, b0]) { o.tubo(x, r, f - s * .01, r * .66, .08, m.pintura, 'z', 32); o.tubo(x, r, f + s * .03, r * .4, .06, m.chassi, 'z', 28); o.tubo(x, r, f + s * .055, r * .2, .06, m.aco, 'z', 20) }
      const k = Math.max(3, Math.round(reto / .42)); for (let i = 0; i < k; i++) o.tubo(b0 + reto * (i + .5) / k, h * .2, f - s * .02, h * .13, .1, m.aco, 'z', 20)
    })
    o.caixa((x0 + x1) / 2, h * .62, 0, reto * .8, h * .4, w - l, m.chassi, .05)
  }
  /** Cabine: vidro escuro, colunas pretas e teto da cor da máquina. xf é o topo da frente, para inclinar o vidro. */
  const cabine = (x0: number, x1: number, y0: number, y1: number, w: number, z = 0, inclina = .12, aberta = false) => {
    const t: [number, number, number?][] = [[x1, y0], [x1 + .05, y1, .08], [x0 - inclina, y1, .08], [x0, y0 + (y1 - y0) * .36, .05], [x0, y0]]
    if (!aberta) o.perfil(t, w - .06, m.vidro, .05, z)
    const base = y0 + (y1 - y0) * .32; if (!aberta) o.perfil([[x1 - .02, y0], [x1 - .02, base, .02], [x0 + .02, base, .02], [x0 + .02, y0]], w, m.pintura, .05, z)
    lados(s => { const q = z + s * (w / 2 - .035); barra([x0 - .01, aberta ? y0 : base], [x0 - inclina, y1], .08, .09, m.preto, q); barra([x1 + .02, aberta ? y0 : base], [x1 + .06, y1], .08, .09, m.preto, q); if (!aberta && x0 - x1 > 1.05) barra([(x0 + x1) / 2 - .1, base], [(x0 + x1) / 2 - .12, y1], .06, .07, m.preto, q) })
    if (!aberta) o.caixa((x0 + x1) / 2 - .25, base - .12, z + w / 2 + .01, .2, .05, .04, m.preto, .015)
    if (aberta) { o.caixa(x1 + .42, y0 + .1, z, .5, .2, w * .42, m.preto, .07); barra([x1 + .22, y0 + .15], [x1 + .12, y0 + .75], .14, w * .42, m.preto, z, .06); haste([x0 - .35, y0], [x0 - .5, y0 + .52], .04, m.preto, z); o.tubo(x0 - .52, y0 + .55, z, .19, .04, m.preto, 'y') }
    o.caixa((x0 - inclina + x1) / 2 + .02, y1 + .05, z, x0 - x1 - inclina + .22, .13, w + .1, m.pintura, .06)
    lados(s => o.caixa(x0 - inclina + .1, y1 - .02, z + s * w * .32, .08, .11, .2, m.farol, .03))
  }
  /** Grade de ventilação do motor, na lateral. */
  const venta = (x: number, y: number, l: number, a: number, w: number, n = 5) => lados(s => { o.caixa(x, y, s * w / 2, l, a, .03, m.preto, .01); for (let i = 0; i < n; i++) o.caixa(x, y - a / 2 + a * (i + .5) / n, s * (w / 2 + .015), l * .92, a / n * .4, .02, m.cinza, .005) })
  const escape = (x: number, y: number, z: number, a = .6) => { o.tubo(x, y + a / 2, z, .06, a, m.preto, 'y'); o.tubo(x, y + a, z, .045, .16, m.cromo, 'y') }
  const farois = (x: number, y: number, z: number) => lados(s => { o.caixa(x, y, s * z, .08, .16, .24, m.preto, .03); o.caixa(x + .03, y, s * z, .06, .11, .18, m.farol, .025) })
  const giro = (x: number, y: number, z: number) => { o.tubo(x, y, z, .07, .12, m.seta, 'y') }
  /** Caçamba de braço (x, y é o pino), com dentes. */
  const cacamba = (x: number, y: number, k: number, w: number) => {
    o.perfil([[x - .08 * k, y + .05 * k], [x + .3 * k, y - .02 * k, .1 * k], [x + .42 * k, y - .5 * k, .25 * k], [x + .1 * k, y - .95 * k, .35 * k], [x - .55 * k, y - .85 * k, .08 * k], [x - .5 * k, y - .72 * k, .03], [x - .02 * k, y - .7 * k, .2 * k], [x - .12 * k, y - .25 * k, .1 * k]], w, m.preto, .03)
    lados(s => o.perfil([[x - .06 * k, y], [x + .3 * k, y - .05 * k, .1 * k], [x + .4 * k, y - .5 * k, .25 * k], [x + .1 * k, y - .92 * k, .35 * k], [x - .5 * k, y - .84 * k, .05]], .05, m.preto, .015, s * (w / 2 - .03)))
    for (let i = 0; i < 4; i++) barra([x - .48 * k, y - .8 * k], [x - .72 * k, y - .74 * k], .08 * k, .1 * k, m.aco, (i - 1.5) * w * .27, .02)
  }
  /** Braço de escavadeira a partir do pino (x, y); k é a escala. */
  const braco = (x: number, y: number, k: number, ponta: 'cacamba' | 'martelo', w = .36) => {
    const p = (a: number, b: number): P => [x + a * k, y + b * k], j = p(3.15, 1.35), g = p(3.05, -.72)
    o.perfil([[...p(-.12, -.12), .1], [...p(.75, 1.72), .5], [...p(1.45, 2.2), .4], [...p(3.2, 1.58), .15], [...p(3.2, 1.2), .1], [...p(1.55, 1.68), .4], [...p(1.12, 1.4), .4], [...p(.18, -.12), .1]], w * k, m.pintura, .05)
    o.perfil([[...p(2.92, 1.98), .1], [...p(3.28, 1.95), .12], [...p(3.42, 1.2), .2], [...p(3.18, -.86), .08], [...p(2.92, -.8), .08], [...p(2.92, 1.1), .1]], w * k * .8, m.pintura, .05)
    lados(s => pistao(p(.62, -.08), p(1.22, 1.58), .085 * k, s * w * k * .78)); pistao(p(1.5, 2.2), p(3.02, 1.98), .085 * k); pistao(p(3.42, 1.3), p(3.36, -.3), .07 * k)
    pino(...p(0, 0), .13 * k, w * k + .16); pino(...j, .13 * k, w * k + .14); pino(...g, .1 * k, w * k + .1)
    if (ponta === 'cacamba') cacamba(...g, k * 1.02, .95 * k)
    else { o.caixa(g[0], g[1] - .14 * k, 0, .46 * k, .3 * k, .44 * k, m.chassi, .05); o.caixa(g[0], g[1] - .62 * k, 0, .4 * k, .78 * k, .4 * k, m.preto, .06); o.tubo(g[0], g[1] - 1.22 * k, 0, .1 * k, .6 * k, m.aco, 'y') }
  }
  /** Concha larga de carregadeira: x, y é o canto de trás, no chão. */
  const concha = (x: number, y: number, k: number, w: number) => {
    o.perfil([[x, y + .12 * k, .15 * k], [x + .02 * k, y + .95 * k, .1 * k], [x + .28 * k, y + 1.12 * k, .04], [x + .32 * k, y + 1.04 * k, .03], [x + .14 * k, y + .82 * k, .1 * k], [x + .14 * k, y + .22 * k, .15 * k], [x + 1.08 * k, y + .09 * k, .02], [x + 1.12 * k, y, .02], [x + .16 * k, y, .15 * k]], w, m.pintura, .025)
    lados(s => o.perfil([[x + .03, y + .1 * k, .1 * k], [x + .05 * k, y + .94 * k, .06], [x + .28 * k, y + 1.08 * k, .04], [x + .95 * k, y + .16 * k, .06], [x + 1 * k, y + .03 * k], [x + .16 * k, y + .02 * k, .1 * k]], .06, m.pintura, .015, s * (w / 2 - .03)))
    o.caixa(x + 1.08 * k, y + .03 * k, 0, .24 * k, .06 * k, w + .02, m.aco, .015)
  }
  /** Lâmina curva: x é a face de trás, y0 a base. */
  const lamina = (x: number, y0: number, a: number, w: number, mat: Material = m.pintura) => { const g = .16; o.perfil([[x + .14, y0], [x, y0 + a * .3, a * .3], [x, y0 + a * .7, a * .3], [x + .2, y0 + a, .02], [x + .2 + g * .7, y0 + a - .02, .02], [x + g, y0 + a * .68, a * .3], [x + g, y0 + a * .32, a * .3], [x + .16 + g, y0, .02]], w, mat, .02); o.caixa(x + .25, y0 + .05, 0, .06, .14, w + .02, m.aco, .015) }
  /** Rosca sem-fim de perfuração. */
  const rosca = (x: number, y0: number, y1: number, r: number) => { o.tubo(x, (y0 + y1) / 2, 0, r * .4, y1 - y0, m.aco, 'y'); const n = Math.round((y1 - y0) / .24); for (let i = 0; i < n; i++) { const d = o.tubo(x, y0 + .1 + (y1 - y0 - .1) * i / n, 0, r, .045, m.chassi, 'y'); d.rotation.z = .22 } }
  /** Correia transportadora inclinada. */
  const correia = (a: P, b: P, w: number) => { barra(a, b, .2, w, m.pintura, 0, .04); const s = barra([a[0], a[1] + .13], [b[0], b[1] + .13], .06, w - .14, m.preto, 0, .02); for (const [x, y] of [a, b]) o.tubo(x, y + .04, 0, .15, w - .06, m.chassi); return s }
  const faixas = (x: number, y: number, l: number, w: number) => lados(s => o.caixa(x, y, s * (w / 2 + .012), l, .1, .02, m.preto, .008))
  return { m, barra, haste, pistao, pino, pneu, par, esteira, cabine, venta, escape, farois, giro, cacamba, braco, concha, lamina, rosca, correia, faixas }
}
type Of = ReturnType<typeof oficina>

function escavadeira(o: Obra, f: Of, base: 'esteira' | 'pneus', ponta: 'cacamba' | 'martelo') {
  const m = o.m; let y = 1.12
  if (base === 'esteira') f.esteira(2, -2, .92, 2.9, .58)
  else { y = 1.42; f.par(1.35, .56, 2.6, .5); f.par(-1.35, .56, 2.6, .5); o.caixa(0, .82, 0, 3.7, .42, 1.25, m.chassi, .08); f.lamina(2.1, .3, .62, 2.4); lados(s => f.barra([1.4, .75], [2.15, .6], .14, .14, m.chassi, s * .6)) }
  o.tubo(0, y - .1, 0, .82, .3, m.chassi, 'y', 40)
  o.caixa(-.55, y + .12, 0, 3.3, .22, 2.6, m.chassi, .06)
  o.perfil([[-2.35, y + .15, .2], [-2.35, y + 1.02, .3], [-1.5, y + 1.16, .1], [-1.5, y + .15]], 2.66, m.pintura, .14)
  o.perfil([[-1.52, y + .2], [-1.52, y + 1.08, .06], [-.45, y + 1.08, .1], [-.42, y + .2]], 2.5, m.pintura, .07); f.venta(-1, y + .62, .7, .46, 2.52); f.faixas(-1.95, y + .5, .5, 2.66)
  o.perfil([[-.4, y + .2], [-.4, y + .82, .06], [.95, y + .62, .2], [1.0, y + .2]], .92, m.pintura, .06, -.78); f.escape(-1.1, y + 1.05, -.7, .34)
  f.cabine(1.05, -.32, y + .2, y + 1.98, 1.02, .76); f.giro(-.05, y + 2.16, .76)
  f.braco(.62, y + .42, .98, ponta)
}
function mini(o: Obra, f: Of) {
  const m = o.m; f.esteira(1.05, -1.05, .56, 1.75, .36); o.tubo(0, .68, 0, .5, .22, m.chassi, 'y', 36); o.caixa(-.15, .84, 0, 1.75, .16, 1.55, m.chassi, .06)
  o.perfil([[-1.1, .9, .2], [-1.05, 1.5, .3], [-.35, 1.58, .1], [-.35, .9]], 1.58, m.pintura, .14); f.venta(-.68, 1.22, .36, .3, 1.6, 4)
  f.cabine(.55, -.34, .9, 2.32, .92, .28, .08); o.caixa(.66, .98, -.38, .3, .3, .5, m.pintura, .08); f.braco(.78, 1.05, .56, 'cacamba', .38)
  f.lamina(1.45, .06, .42, 1.8); lados(s => f.barra([.7, .42], [1.5, .3], .1, .12, m.pintura, s * .4))
}
function retro(o: Obra, f: Of) {
  const m = o.m; f.par(1.25, .52, 2.05, .42, 14); f.par(-1.05, .82, 2.2, .52, 16); o.caixa(.1, .82, 0, 3, .36, .85, m.chassi, .06)
  o.perfil([[.05, .85], [.05, 1.82, .1], [1.75, 1.6, .2], [1.86, .92, .1]], .98, m.pintura, .1); f.venta(1.05, 1.3, .8, .36, 1); f.escape(.95, 1.62, -.28, .5); o.caixa(1.87, 1.25, 0, .05, .5, .74, m.preto, .03)
  lados(s => o.perfil([[-1.9, 1.32], [-1.85, 1.82, .25], [-.35, 1.82, .3], [-.12, 1.32]], .5, m.pintura, .05, s * .82))
  f.cabine(.12, -1.35, 1.3, 2.92, 1.5, 0, .14); f.giro(-.9, 3.1, .4)
  lados(s => { f.barra([.3, 1.55], [2.05, .95], .22, .13, m.pintura, s * .64); f.barra([2, 1], [2.42, .42], .2, .13, m.pintura, s * .64); f.pistao([.55, .95], [1.6, 1.08], .06, s * .64) }); f.concha(2.42, .06, .92, 2.3)
  // Braço de trás, com as patolas
  o.caixa(-1.98, 1.02, 0, .24, .6, 1.25, m.chassi, .05); lados(s => { f.barra([-2.02, 1.1], [-2.1, .16], .15, .16, m.pintura, s * .86); o.caixa(-2.1, .06, s * .9, .42, .09, .36, m.chassi, .03) })
  f.barra([-2.1, 1], [-2.72, 2.78], .27, .26, m.pintura); f.barra([-2.62, 2.92], [-3.62, 1.35], .23, .22, m.pintura); f.pistao([-2.28, 1.05], [-2.92, 2.35], .06, .2); f.pistao([-2.5, 2.5], [-3.15, 2.35], .055); f.pino(-2.68, 2.76, .1, .4); f.pino(-3.62, 1.35, .08, .34)
  o.perfil([[-3.72, 1.42], [-3.5, 1.35, .05], [-3.28, .95, .1], [-3.4, .62, .2], [-3.92, .62, .3], [-4.02, .92, .05], [-3.72, .9, .1]], .62, m.preto, .03)
}
function tratorEsteira(o: Obra, f: Of) {
  const m = o.m; f.esteira(1.65, -1.65, 1.02, 2.5, .56); o.perfil([[-.05, .85], [-.05, 1.95, .1], [1.72, 1.78, .15], [1.82, .8, .1]], 1.12, m.pintura, .1); f.venta(.95, 1.42, .95, .5, 1.14); o.caixa(1.84, 1.32, 0, .06, .8, .86, m.preto, .03); f.escape(.85, 1.85, .25, .6); f.farois(1.72, 1.72, .38)
  o.perfil([[-1.75, .95], [-1.75, 1.75, .15], [0, 1.6, .05], [0, .95]], 1.9, m.pintura, .1); f.cabine(.02, -1.25, 1.6, 3.02, 1.42, 0, .14); f.giro(-.8, 3.2, .4)
  lados(s => { f.barra([-.4, .55], [2.25, .42], .24, .16, m.pintura, s * 1.36); f.pistao([1.3, 1.35], [2.25, .95], .07, s * .5) }); f.lamina(2.22, .05, 1.28, 3.25)
  o.caixa(-1.95, .95, 0, .4, .5, 1.1, m.chassi, .06); f.barra([-2, 1], [-2.72, .95], .2, 1.5, m.pintura); f.pistao([-1.9, 1.5], [-2.6, 1.12], .07); for (const z of [-.55, 0, .55]) { f.barra([-2.7, 1.22], [-2.7, .42], .17, .12, m.chassi, z); f.barra([-2.7, .5], [-2.5, .14], .12, .1, m.aco, z) }
}
function miniCarregadeira(o: Obra, f: Of) {
  const m = o.m; f.par(.62, .43, 1.75, .36, 12); f.par(-.55, .43, 1.75, .36, 12); o.perfil([[-1.2, .35, .1], [-1.2, 1.32, .15], [-.55, 1.42, .05], [.95, .72, .1], [1.0, .32, .1]], 1.02, m.pintura, .08); o.caixa(-1.22, .95, 0, .05, .45, .74, m.preto, .03); f.venta(-.85, 1.02, .36, .32, 1.04, 4)
  f.cabine(.66, -.62, .78, 2.05, .96, 0, .06); lados(s => { o.perfil([[-1.32, 1.05], [-1.32, 1.72, .12], [-1.05, 1.76, .1], [1.02, .92, .3], [1.4, .42, .05], [1.22, .34, .05], [.9, .74, .25], [-1.02, 1.5, .1], [-1.02, 1.05]], .15, m.pintura, .03, s * .66); f.pistao([-.92, .88], [-.35, 1.32], .05, s * .66) }); f.concha(1.32, .05, .78, 1.9)
}
function carregadeira(o: Obra, f: Of) {
  const m = o.m; f.par(1.35, .78, 2.6, .62); f.par(-1.35, .78, 2.6, .62); o.caixa(0, .85, 0, 3.4, .4, .95, m.chassi, .08); o.tubo(.1, 1, 0, .2, .9, m.chassi, 'y')
  o.perfil([[-2.55, .85, .15], [-2.55, 1.85, .25], [-.75, 2.1, .1], [-.75, .95]], 1.5, m.pintura, .12); f.venta(-1.6, 1.62, .9, .5, 1.52); o.caixa(-2.57, 1.4, 0, .05, .6, 1, m.preto, .03); f.escape(-1.3, 2.05, -.35, .45); lados(s => o.perfil([[-2.2, 1.55], [-2.05, 1.76, .1], [-.7, 1.76, .1], [-.55, 1.55]], .55, m.pintura, .04, s * 1))
  f.cabine(.35, -.95, 1.35, 3.12, 1.42, 0, .14); f.giro(-.6, 3.3, .4); o.perfil([[.62, .85], [.62, 1.75, .1], [1.2, 1.85, .2], [1.85, 1.1, .2], [1.85, .8]], .72, m.pintura, .06); lados(s => o.perfil([[.5, 1.6], [.65, 1.78, .1], [1.9, 1.78, .3], [2.15, 1.45, .1], [1.95, 1.45], [1.75, 1.64, .2], [.75, 1.64, .1]], .5, m.pintura, .03, s * 1.02))
  lados(s => { o.perfil([[1, 1.95, .1], [1.25, 1.95, .1], [2.35, 1.12, .3], [2.95, .52, .05], [2.72, .36, .05], [2.1, .82, .3], [.98, 1.7, .1]], .2, m.pintura, .03, s * .5); f.pistao([1.3, .95], [2.05, 1.08], .07, s * .5) }); f.barra([1.75, 1.95], [2.3, 1.6], .2, .16, m.pintura); f.pistao([1, 1.85], [2.05, 1.72], .075); f.barra([2.3, 1.62], [2.9, .95], .13, .14, m.pintura); f.concha(2.88, .06, 1.18, 2.75)
}
function patrol(o: Obra, f: Of) {
  const m = o.m; f.par(2.85, .6, 2.2, .4, 14); f.par(-1.35, .6, 2.3, .42, 14); f.par(-2.6, .6, 2.3, .42, 14); lados(s => o.caixa(-1.98, .62, s * .62, 1.7, .26, .16, m.chassi, .05))
  o.perfil([[-3.25, .75, .1], [-3.25, 1.72, .2], [-1.15, 1.9, .08], [-1.15, .85]], 1.2, m.pintura, .1); f.venta(-2.25, 1.38, 1.1, .46, 1.22); o.caixa(-3.27, 1.25, 0, .05, .6, .8, m.preto, .03); f.escape(-1.9, 1.85, 0, .5)
  f.cabine(-.05, -1.2, 1.25, 2.95, 1.45, 0, .1); f.giro(-.8, 3.13, .4); o.perfil([[-.3, 1.1, .05], [-.3, 1.55, .05], [1.35, 2.05, .4], [2.75, 1.72, .3], [3.15, 1.05, .1], [2.8, .85, .1], [2.45, 1.4, .3], [1.3, 1.68, .4]], .36, m.pintura, .06)
  f.barra([.25, .92], [2.6, .98], .16, .22, m.pintura); lados(s => f.pistao([1, 1.95], [1, .95], .06, s * .42)); o.tubo(.95, .82, 0, .62, .14, m.chassi, 'y', 36); const q = o.g.children.length; f.lamina(.95, .1, .68, 3.3); for (const x of o.g.children.slice(q)) { const c = Math.cos(.3), s = Math.sin(.3), dx = x.position.x + (x.position.x ? -1.05 : 0), dz = x.position.z; x.position.set((x.position.x ? 1.05 : 0) + (x.position.x ? dx * c + dz * s : 1.05 - 1.05 * c), x.position.y, x.position.x ? -dx * s + dz * c : 1.05 * s); x.rotation.y = .3 }
  o.caixa(3.25, .95, 0, .2, .42, .8, m.chassi, .06); f.farois(3.08, 1.42, .3)
}
function rolo(o: Obra, f: Of, pe: boolean) {
  const m = o.m, r = .8, x = 1.55; o.tubo(x, r, 0, r, 2.1, m.aco, 'z', 64); lados(s => { o.tubo(x, r, s * 1.02, r * .86, .1, m.chassi, 'z', 48); o.tubo(x, r, s * 1.08, r * .3, .1, m.pintura, 'z', 28) })
  if (pe) for (let i = 0; i < 16; i++) for (let k = 0; k < 7; k++) { const a = (i + (k % 2) / 2) / 16 * Math.PI * 2; o.caixa(x + Math.cos(a) * (r + .05), r + Math.sin(a) * (r + .05), (k - 3) * .29, .16, .15, .15, m.aco, .03).rotation.z = a }
  lados(s => o.caixa(x - .05, r, s * 1.2, 2.05, .3, .16, m.pintura, .06)); for (const k of [x + 1.02, x - 1.05]) o.caixa(k, r, 0, .18, .32, 2.5, m.pintura, .06); o.caixa(.25, .82, 0, .5, .36, .6, m.chassi, .08)
  f.par(-1.35, .75, 2.1, .55); o.perfil([[-2.55, .75, .15], [-2.5, 1.55, .25], [-.95, 1.82, .1], [-.95, .8]], 1.05, m.pintura, .1); f.venta(-1.75, 1.42, .75, .36, 1.07); o.caixa(-.35, 1, 0, 1.3, .5, 1.3, m.pintura, .1); f.escape(-1.4, 1.75, -.3, .4); f.cabine(.28, -.92, 1.2, 2.85, 1.42, 0, .1); f.giro(-.6, 3.03, .4)
}
function roloPneus(o: Obra, f: Of) {
  const m = o.m; for (const [x, n] of [[1.45, 4], [-1.45, 5]] as const) for (let i = 0; i < n; i++) { const z = (i - (n - 1) / 2) * .46; o.tubo(x, .5, z, .5, .38, m.pneu, 'z', 40); o.tubo(x, .5, z, .45, .41, m.pneu, 'z', 40); if (i === n - 1) { o.tubo(x, .5, z + .2, .27, .05, m.pintura, 'z', 28); o.tubo(x, .5, z + .23, .1, .05, m.aco, 'z') } }
  o.perfil([[-2.25, .72, .15], [-2.25, 1.62, .25], [-.75, 1.72, .08], [.7, 1.42, .1], [2.1, 1.32, .25], [2.2, .72, .15], [.85, .62, .1], [.7, .4, .1], [-.7, .4, .1], [-.85, .62, .1]], 1.95, m.pintura, .1); f.venta(-1.55, 1.3, .8, .36, 1.97); f.faixas(0, .85, 1.1, 1.95); f.farois(2.14, 1.08, .65); f.cabine(.58, -.68, 1.5, 2.92, 1.35, 0, .1, true); f.giro(-.35, 3.1, .3)
}
function scraper(o: Obra, f: Of) {
  const m = o.m; f.par(2.55, .82, 2.5, .6); f.par(-2.75, .82, 2.5, .6); o.perfil([[2.0, .85], [2.0, 1.75, .1], [3.45, 1.62, .25], [3.6, .8, .12]], 1.3, m.pintura, .1); f.venta(2.9, 1.3, .8, .4, 1.32); o.caixa(3.6, 1.18, 0, .05, .55, .9, m.preto, .03); f.farois(3.52, 1.6, .42); f.cabine(2.15, 1.15, 1.35, 2.85, 1.25, .35, .1); f.giro(1.5, 3.03, .35)
  o.caixa(1.7, 1.05, 0, 1.1, .5, 1, m.chassi, .08); o.perfil([[1.3, 1.4, .1], [.9, 2.02, .3], [-.3, 1.92, .2], [-.3, 1.62, .1], [.75, 1.66, .2], [.98, 1.2, .1]], .5, m.pintura, .05)
  lados(s => { o.perfil([[-3.2, .95, .1], [-3.2, 1.7, .1], [-.2, 2.0, .15], [.45, 1.35, .25], [.4, .35, .1], [-1.9, .32, .1], [-2.1, .95, .3]], .12, m.pintura, .03, s * 1.18); for (let i = 0; i < 4; i++) o.caixa(-1.75 + i * .55, 1.15, s * 1.26, .1, 1.15, .08, m.pintura, .03) }); f.barra([-1.9, .42], [.35, .4], .12, 2.3, m.chassi); f.barra([-1.95, .45], [-2.1, 1.65], .12, 2.3, m.pintura); o.caixa(-3.15, 1.2, 0, .3, .5, 2, m.pintura, .06); o.caixa(.42, .32, 0, .2, .1, 2.35, m.aco, .02); o.caixa(-.85, 1.42, 0, 2, .3, 2.2, m.escura, .12)
}
function valetadeira(o: Obra, f: Of) {
  const m = o.m; f.esteira(1.15, -1.75, .78, 2, .42); o.perfil([[-1.95, .75, .1], [-1.95, 1.72, .2], [-.55, 1.78, .1], [.2, 1.25, .1], [1.1, 1.2, .15], [1.15, .75]], 1.35, m.pintura, .1); f.venta(-1.3, 1.32, .75, .42, 1.37); f.cabine(.2, -.72, 1.4, 2.72, 1.12, 0, .1, true); f.escape(-1.55, 1.7, -.3, .4)
  const a: P = [1.05, 1.18], b: P = [3.55, .52]; f.barra(a, b, .42, .26, m.pintura); f.pistao([.9, 1.62], [2.1, 1.12], .06); for (const [x, y] of [a, b]) o.tubo(x, y, 0, .34, .3, m.chassi, 'z', 32)
  const dx = b[0] - a[0], dy = b[1] - a[1], c = Math.hypot(dx, dy), n = 13; for (const s of [1, -1]) for (let i = 0; i <= n; i++) { const t = i / n, x = a[0] + dx * t - dy / c * s * .34, y = a[1] + dy * t + dx / c * s * .34, q = o.caixa(x, y, 0, .15, .08, .34, m.chassi, .02); q.rotation.z = Math.atan2(dy, dx); if (i % 2 === 0) { const d = o.caixa(x - dy / c * s * .09, y + dx / c * s * .09, i % 4 ? .1 : -.1, .1, .16, .1, m.aco, .02); d.rotation.z = Math.atan2(dy, dx) + s * .3 } } for (let i = 1; i < 6; i++) { const g = Math.atan2(dy, dx) + Math.PI / 2 - Math.PI * i / 6; o.caixa(b[0] + Math.cos(g) * .4, b[1] + Math.sin(g) * .4, 0, .18, .12, .34, m.aco, .02).rotation.z = g }
}
function agricola(o: Obra, f: Of) {
  const m = o.m; f.par(1.5, .56, 2, .38, 14); f.par(-.85, .98, 2.35, .56, 18); o.caixa(.35, .85, 0, 2.6, .36, .6, m.chassi, .08); o.perfil([[.05, 1.0], [.05, 1.92, .1], [1.75, 1.75, .3], [2.02, 1.35, .15], [2.0, .92, .1]], .86, m.pintura, .1); f.venta(1.15, 1.35, .85, .42, .88); o.caixa(2.02, 1.18, 0, .06, .4, .6, m.preto, .03); f.farois(1.96, 1.55, .26); f.escape(.62, 1.55, .5, .95)
  lados(s => { o.perfil([[-1.85, 1.3, .1], [-1.62, 1.95, .3], [-.85, 2.14, .3], [-.02, 1.92, .3], [.12, 1.35, .1], [-.02, 1.35], [-.2, 1.8, .3], [-.85, 2.02, .3], [-1.52, 1.82, .3], [-1.72, 1.3]], .5, m.pintura, .03, s * .92); o.perfil([[1.02, .95], [1.15, 1.2, .1], [1.85, 1.2, .1], [2.02, .95], [1.95, .95], [1.82, 1.13, .1], [1.18, 1.13, .1], [1.1, .95]], .36, m.preto, .02, s * .81) }); f.cabine(.08, -1.35, 1.35, 3.05, 1.3, 0, .16); f.giro(-.9, 3.23, .4); lados(s => f.barra([-1.4, .95], [-2.15, .6], .1, .1, m.chassi, s * .4)); o.caixa(-1.75, .7, 0, .3, .12, .3, m.chassi, .03); f.lamina(2.35, .5, .001 + .3, .9, m.chassi)
}
function garfos(o: Obra, f: Of, x: number, y: number, a: number, w: number, c = 1.1) { const m = o.m; for (const k of [y + .12, y + a - .06]) o.caixa(x, k, 0, .1, .13, w, m.chassi, .02); lados(s => { o.caixa(x + .08, y + a * .45, s * w * .28, .09, a * .9, .15, m.preto, .02); f.barra([x + .08, y + .03], [x + c, y], .07, .15, m.preto, s * w * .28, .02) }) }
function manipulador(o: Obra, f: Of) {
  const m = o.m; f.par(1.4, .62, 2.3, .46, 14); f.par(-1.35, .62, 2.3, .46, 14); o.perfil([[-2.1, .6, .15], [-2.1, 1.22, .15], [2.0, 1.12, .2], [2.0, .6, .15]], 1.3, m.pintura, .08); o.perfil([[-.95, .75], [-.95, 1.62, .15], [.72, 1.42, .2], [.75, .75]], .62, m.pintura, .06, -.72); f.cabine(.72, -.6, .82, 2.52, .86, .62, .12); f.giro(-.2, 2.7, .62); f.farois(2.02, .92, .45)
  o.perfil([[-2.2, 1.15, .1], [-2.2, 1.95, .2], [-1.75, 2.05, .1], [-1.55, 1.15]], .75, m.pintura, .06); f.barra([-1.95, 1.75], [1.6, 2.25], .44, .4, m.pintura, -.12); f.barra([1.4, 2.22], [2.75, 2.41], .32, .3, m.aco, -.12); f.barra([2.65, 2.42], [3.05, 1.35], .28, .3, m.pintura, -.12); f.pistao([-.9, 1.2], [.35, 1.95], .08, -.12); garfos(o, f, 3.12, .95, .75, 1.35, 1.25)
}
function empilhadeira(o: Obra, f: Of) {
  const m = o.m; f.par(.72, .38, 1.35, .3, 12); f.par(-.75, .34, 1.25, .28, 12); o.perfil([[-1.25, .35, .2], [-1.25, 1.05, .35], [-.1, 1.12, .1], [.05, .62, .1], [1.0, .6, .1], [1.0, .3, .1]], 1.18, m.pintura, .1); f.venta(-.75, .85, .4, .2, 1.2, 3); f.cabine(.72, -.82, 1.02, 2.38, 1.02, 0, .28, true)
  lados(s => { o.caixa(1.15, 1.42, s * .36, .16, 2.6, .12, m.chassi, .03); o.caixa(1.2, 1.38, s * .24, .1, 2.45, .08, m.preto, .02); o.tubo(1.08, 1.3, s * .16, .05, 2.1, m.cromo, 'y') }); for (const y of [.25, 1.5, 2.68]) o.caixa(1.14, y, 0, .14, .12, .84, m.chassi, .03); garfos(o, f, 1.32, .1, .72, 1.05, 1.15); o.caixa(-.98, .72, .3, .5, .02, .4, m.preto, .01)
}
function guindaste(o: Obra, f: Of) {
  const m = o.m; for (const x of [2.35, 1.1, -1.1, -2.35]) f.par(x, .56, 2.4, .44, 14); o.caixa(0, 1.0, 0, 6.4, .4, 2.2, m.chassi, .08); lados(s => o.caixa(-.1, 1.24, s * .92, 5.6, .1, .55, m.pintura, .03)); o.perfil([[2.1, .75], [2.1, 2.05, .12], [3.25, 2.05, .2], [3.55, 1.45, .12], [3.6, .6, .15], [3.0, .6]], 2.3, m.pintura, .1); f.barra([3.28, 1.98], [3.56, 1.48], .05, 2.0, m.vidro, 0, .02); lados(s => o.perfil([[2.35, 1.42], [2.35, 1.9, .06], [3.12, 1.9, .06], [3.38, 1.42]], .04, m.vidro, .01, s * 1.15)); f.farois(3.6, .92, .85); o.caixa(3.62, .92, 0, .04, .2, .9, m.preto, .02)
  lados(s => { for (const x of [1.72, -3.05]) { o.caixa(x, .82, s * 1.12, .3, .26, .3, m.pintura, .04); o.tubo(x, .45, s * 1.18, .07, .6, m.cromo, 'y'); o.tubo(x, .08, s * 1.18, .24, .08, m.chassi, 'y') } }); o.tubo(-1, 1.32, 0, .85, .3, m.chassi, 'y', 40); o.caixa(-1.35, 1.72, 0, 2.6, .55, 1.6, m.pintura, .1); o.perfil([[-3.1, 1.45, .15], [-3.1, 2.25, .2], [-2.35, 2.25, .1], [-2.35, 1.45]], 2.05, m.pintura, .1); f.cabine(.42, -.62, 1.5, 2.7, .78, .85, .1)
  const a: P = [-2.35, 2.35], b: P = [1.75, 3.75], c: P = [3.95, 4.5]; f.barra(a, b, .52, .48, m.pintura); f.barra([1.5, 3.67], c, .38, .36, m.amarelo); f.barra([2.95, 4.16], [4.3, 4.62], .28, .28, m.amarelo); f.pistao([-.7, 1.85], [.55, 3.1], .13); o.tubo(4.32, 4.55, 0, .18, .34, m.chassi); f.haste([4.42, 4.5], [4.42, 3.2], .025, m.preto, .06); f.haste([4.42, 4.5], [4.42, 3.2], .025, m.preto, -.06); o.caixa(4.42, 3.08, 0, .26, .34, .24, m.pintura, .06); o.tubo(4.42, 2.78, 0, .05, .3, m.chassi, 'y'); f.barra([4.42, 2.66], [4.6, 2.55], .09, .09, m.chassi); f.barra([4.6, 2.55], [4.62, 2.74], .08, .08, m.chassi)
}
function plataforma(o: Obra, f: Of) {
  const m = o.m; f.par(.95, .42, 1.95, .34, 12); f.par(-.95, .42, 1.95, .34, 12); o.caixa(0, .62, 0, 2.5, .34, 1.2, m.chassi, .08); o.tubo(0, .86, 0, .5, .2, m.chassi, 'y', 36); o.perfil([[-1.55, .92, .15], [-1.55, 1.62, .2], [.65, 1.55, .15], [.7, .92, .1]], 1.35, m.pintura, .1); f.venta(-.5, 1.25, .8, .32, 1.37, 4)
  f.barra([-1.05, 1.55], [.95, 2.95], .32, .3, m.pintura); f.barra([.85, 2.88], [2.0, 3.68], .24, .22, m.aco); f.pistao([-.1, 1.55], [.55, 2.6], .08); f.pino(-1.05, 1.55, .15, .5); f.barra([1.95, 3.7], [2.4, 3.35], .18, .2, m.pintura)
  const x = 2.95, y = 3.2; o.caixa(x, y, 0, 1.05, .1, 1.7, m.chassi, .03); for (const h of [.5, 1.02]) { lados(s => { o.caixa(x, y + h, s * .82, 1.05, .06, .06, m.pintura, .02); o.caixa(x + s * .5, y + h, 0, .06, .06, 1.66, m.pintura, .02) }) } lados(s => { for (const k of [-.5, 0, .5]) o.caixa(x + k, y + .52, s * .82, .06, 1.02, .06, m.pintura, .02) }); o.caixa(x - .4, y + .9, 0, .2, .28, .5, m.preto, .05)
}
function torre(o: Obra, f: Of, estaca: boolean) {
  const m = o.m; f.esteira(1.55, -1.75, .85, 2.5, .5); o.tubo(-.1, .95, 0, .7, .24, m.chassi, 'y', 36); o.caixa(-.45, 1.12, 0, 3, .2, 2.2, m.chassi, .06); o.perfil([[-2.05, 1.15, .2], [-2.05, 2.1, .3], [-.5, 2.15, .1], [-.5, 1.15]], 2.2, m.pintura, .12); f.venta(-1.25, 1.65, .8, .46, 2.22); f.cabine(.72, -.42, 1.2, 2.82, .95, .62, .1); f.giro(-.1, 3, .62); o.caixa(.35, 1.45, -.55, 1.1, .5, .9, m.pintura, .08); f.escape(-1.1, 2.1, -.5, .35)
  const x = 1.95, t = 5.1; o.caixa(x, (t + .35) / 2, 0, .34, t - .35, .46, m.pintura, .05); lados(s => o.caixa(x + .2, (t + .35) / 2, s * .16, .08, t - .5, .08, m.chassi, .02)); for (let i = 0; i < 9; i++) o.caixa(x, .75 + i * .5, 0, .36, .05, .48, m.preto, .01); f.barra([.9, 1.35], [x, 1.3], .22, .5, m.chassi); f.pistao([.75, 1.75], [x - .1, 3.3], .09, -.2); f.barra([.6, 1.5], [x - .1, 2.2], .14, .3, m.pintura, -.2); o.tubo(x + .1, t + .08, 0, .22, .3, m.chassi)
  if (estaca) { o.caixa(x + .48, 3.62, 0, .5, 1.3, .5, m.preto, .07); o.caixa(x + .48, 2.9, 0, .56, .2, .56, m.aco, .04); o.caixa(x + .48, 1.45, 0, .32, 2.8, .32, m.branco, .03) } else { o.caixa(x + .42, 4.1, 0, .46, .62, .5, m.preto, .07); f.rosca(x + .42, .05, 3.8, .24) }
}
function fresadora(o: Obra, f: Of) {
  const m = o.m; for (const x of [1.75, -1.75]) { f.esteira(x + .62, x - .62, .62, 2.3, .36); lados(s => o.tubo(x, .85, s * .95, .14, .6, m.cromo, 'y')) } o.perfil([[-2.65, .95, .15], [-2.65, 2.05, .25], [-.75, 2.1, .1], [-.6, 1.75, .1], [2.3, 1.75, .25], [2.55, .95, .15]], 2.05, m.pintura, .1); f.venta(-1.7, 1.55, 1.1, .56, 2.07, 6); f.faixas(1, 1.2, 1.8, 2.05); o.perfil([[-.7, .2, .1], [-.7, 1, .1], [.7, 1, .1], [.7, .2, .1]], 2.2, m.pintura, .06); o.tubo(0, .3, 0, .34, 2.1, m.chassi, 'z', 32)
  f.cabine(.95, -.45, 1.8, 3.12, 1.75, 0, .05, true); f.correia([2.1, 1.35], [4.7, 2.75], .82); f.pistao([2.45, 1.7], [3.2, 2.05], .06, .3)
}
function vibro(o: Obra, f: Of) {
  const m = o.m; f.esteira(1.2, -1.2, .72, 2, .4); o.perfil([[-1.35, .72, .1], [-1.35, 1.52, .15], [.75, 1.62, .15], [.95, .72, .1]], 1.7, m.pintura, .1); f.venta(.05, 1.18, .85, .42, 1.72); f.cabine(-.05, -1.2, 1.5, 2.85, 1.7, 0, .02, true)
  lados(s => { o.perfil([[.95, .5, .1], [.95, 1.45, .08], [2.55, 1.15, .1], [2.6, .45, .1]], .09, m.pintura, .02, s * 1.18) }); f.barra([1, .95], [2.55, .42], .1, 2.3, m.chassi); o.caixa(1.55, 1.02, 0, 1.1, .3, 2.1, m.preto, .14); o.tubo(2.72, .3, 0, .15, 1.9, m.aco)
  lados(s => f.barra([.2, .72], [-2.1, .55], .16, .12, m.pintura, s * 1.14)); o.caixa(-2.1, .42, 0, .85, .5, 3.0, m.pintura, .08); o.caixa(-2.1, .12, 0, .9, .14, 3.02, m.aco, .03); o.tubo(-1.52, .35, 0, .2, 2.6, m.aco); lados(s => o.caixa(-2.1, .45, s * 1.54, .95, .6, .07, m.chassi, .03))
}
function recicladora(o: Obra, f: Of) {
  const m = o.m; f.par(2.05, .8, 2.45, .58); f.par(-2.05, .8, 2.45, .58); o.perfil([[-3.1, 1.0, .15], [-3.1, 2.05, .3], [-.65, 2.15, .1], [-.65, 1.0]], 1.75, m.pintura, .12); f.venta(-1.9, 1.72, 1.2, .46, 1.77); f.escape(-1.3, 2.1, -.4, .4); o.perfil([[.8, 1.0], [.8, 1.95, .1], [2.9, 1.8, .3], [3.05, 1.0, .15]], 1.6, m.pintura, .12); f.farois(2.98, 1.5, .5); o.perfil([[-.95, .25, .1], [-.85, 1.2, .3], [.85, 1.2, .3], [.95, .25, .1]], 2.35, m.pintura, .08); f.faixas(0, .55, 1.5, 2.35); o.tubo(0, .36, 0, .38, 2.2, m.chassi, 'z', 32); f.cabine(.85, -.6, 1.4, 3.1, 1.6, 0, .12); f.giro(-.2, 3.28, .4)
}
function britador(o: Obra, f: Of) {
  const m = o.m; f.esteira(1.55, -1.75, .85, 2.3, .46); o.caixa(-.1, 1.08, 0, 4.4, .3, 1.5, m.chassi, .05); o.perfil([[-.5, 1.15, .1], [-.6, 2.25, .1], [.75, 2.35, .15], [.95, 1.15, .1]], 1.6, m.pintura, .1); lados(s => { o.tubo(.15, 1.75, s * .92, .52, .16, m.chassi, 'z', 40); o.tubo(.15, 1.75, s * 1.0, .2, .1, m.aco, 'z', 24) }); o.caixa(1.35, 1.6, 0, .85, .75, 1.45, m.pintura, .08); f.venta(1.35, 1.6, .6, .46, 1.47); f.escape(1.45, 1.95, -.4, .4)
  lados(s => o.perfil([[-2.95, 2.75, .05], [-.45, 2.75, .05], [-.75, 1.75, .05], [-2.35, 1.75, .05]], .09, m.pintura, .02, s * .95)); f.barra([-2.4, 1.72], [-3.0, 2.78], .1, 1.95, m.pintura); f.barra([-2.4, 1.72], [-.5, 1.72], .14, 1.8, m.chassi); f.barra([-2.0, 1.2], [-2.0, 1.72], .16, 1.4, m.chassi); o.caixa(-1.65, 2.48, 0, 2.2, .3, 1.75, m.cinza, .14); f.correia([.6, .55], [4.1, 2.25], .72); f.haste([1.9, 1.95], [2.9, 1.7], .04, m.chassi, .3)
}
function caixote(o: Obra, f: Of, gerador: boolean) {
  const m = o.m; lados(s => { f.pneu(-.25, .36, s * .86, .24, 12); o.perfil([[-.75, .5], [-.62, .82, .12], [.12, .82, .12], [.25, .5], [.17, .5], [.06, .74, .1], [-.56, .74, .1], [-.67, .5]], .3, m.preto, .02, s * .87) }); o.caixa(0, .5, 0, 2.9, .16, 1.35, m.chassi, .04); lados(s => { const q = f.barra([1.4, .48], [2.35, .45], .1, .1, m.chassi, s * .3); q.rotation.y = s * .28 }); o.tubo(2.42, .45, 0, .13, .08, m.aco, 'y'); o.tubo(1.95, .28, 0, .05, .5, m.cromo, 'y'); o.tubo(1.95, .1, 0, .1, .1, m.pneu)
  const a = gerador ? 1.95 : 1.75; o.perfil([[-1.45, .58, .06], [-1.45, a, gerador ? .1 : .4], [1.4, a, gerador ? .1 : .4], [1.45, .58, .06]], 1.45, m.pintura, .1); f.venta(-.85, 1.32, .75, .62, 1.47, 7); f.faixas(0, .72, 2.6, 1.45); f.escape(-.85, a - .05, -.25, .28); lados(s => { o.caixa(.45, 1.28, s * .735, .02, .95, .02, m.preto, .005); o.caixa(.32, 1.2, s * .74, .06, .18, .05, m.preto, .015) }); f.barra([-.35, a + .1], [.45, a + .1], .07, .1, m.chassi)
  if (gerador) { o.caixa(.98, 1.4, .74, .62, .62, .05, m.preto, .03); o.caixa(.98, 1.53, .77, .4, .2, .03, m.farol, .02); for (const k of [-.16, 0, .16]) o.tubo(.98 + k, 1.23, .775, .05, .04, k ? m.aco : m.lanterna) } else { o.caixa(1.47, 1.1, 0, .05, .6, .9, m.preto, .03); for (const z of [-.25, 0, .25]) o.tubo(1.52, .78, z, .06, .14, m.aco, 'x') }
}
function colheita(o: Obra, f: Of, forragem: boolean) {
  const m = o.m; f.par(1.0, .95, 2.75, .66, 18); f.par(-2.25, .6, 2.2, .42, 14); o.perfil([[-3.1, 1.0, .25], [-3.15, 2.25, .35], [-2.4, forragem ? 2.35 : 2.85, .15], [.1, forragem ? 2.25 : 2.95, .1], [.75, 1.75, .1], [.9, 1.0, .1]], 1.9, m.pintura, .14); f.venta(-1.9, 1.75, 1.1, .6, 1.92, 6); f.faixas(-.6, 1.25, 2.6, 1.9); f.cabine(1.75, .5, 1.65, 3.2, 1.55, 0, -.06); f.giro(.9, 3.38, .4); f.farois(1.8, 1.5, .55)
  f.barra([1.4, 1.3], [2.75, .62], .5, .95, m.chassi); const w = 3.9; o.perfil([[2.6, .12, .05], [2.6, 1.15, .1], [2.75, 1.15, .05], [2.8, .3, .1], [3.75, .2, .02], [3.8, .12, .02]], w, m.pintura, .03); lados(s => o.perfil([[2.6, .12, .05], [2.6, 1.12, .1], [3.2, .95, .3], [4.2, .16, .05], [4.15, .1, .02]], .1, m.pintura, .03, s * w / 2)); o.tubo(3.05, .48, 0, .2, w - .2, m.aco)
  if (forragem) { for (let i = 0; i < 5; i++) { o.tubo(3.6, .3, (i - 2) * .74, .32, .1, m.lanterna, 'y', 28); f.barra([3.5, .4], [4.35, .16], .12, .16, m.pintura, (i - 2) * .74 + .37) } o.tubo(-.6, 2.5, 0, .26, .6, m.chassi, 'y'); o.perfil([[-.8, 2.7, .05], [-.95, 3.7, .5], [-.2, 4.15, .5], [1.4, 3.95, .3], [2.0, 3.45, .05], [1.8, 3.35, .05], [1.25, 3.65, .3], [-.1, 3.8, .5], [-.5, 3.5, .4], [-.42, 2.7, .05]], .34, m.pintura, .04) }
  else { const c: P = [3.55, 1.05]; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + .3, p: P = [c[0] + Math.cos(a) * .52, c[1] + Math.sin(a) * .52]; o.tubo(...p, 0, .04, w - .3, m.lanterna); for (let k = 0; k < 9; k++) o.caixa(p[0], p[1] - .1, (k - 4) * .42, .03, .2, .03, m.aco, .008); lados(s => f.barra(c, p, .05, .05, m.chassi, s * (w / 2 - .2))) } o.tubo(...c, 0, .07, w - .2, m.chassi); lados(s => f.barra([2.65, 1.12], c, .1, .08, m.pintura, s * (w / 2 - .08))); o.perfil([[-2.4, 2.8, .05], [-2.55, 3.2, .1], [.15, 3.2, .1], [.05, 2.85, .05]], 1.8, m.preto, .04); f.barra([-.1, 2.85], [-2.9, 2.75], .26, .26, m.pintura, 1.08) }
}
function outra(o: Obra, f: Of) {
  const m = o.m; f.esteira(1.65, -1.65, .8, 2.2, .46); o.caixa(0, .98, 0, 3.4, .24, 1.7, m.chassi, .05); o.perfil([[.45, 1.05], [.45, 1.75, .1], [1.75, 1.65, .25], [1.85, 1.05, .1]], .85, m.pintura, .08, -.52); f.venta(1.15, 1.4, .6, .32, 1.86, 4); f.cabine(1.7, .55, 1.08, 2.62, .95, .42, .12); f.giro(.95, 2.8, .42)
  o.perfil([[-2.05, 1.35, .15], [-2.35, 2.05, .05], [.3, 2.15, .08], [.3, 1.55, .1], [-.05, 1.15, .1], [-1.75, 1.15, .1]], 1.95, m.pintura, .06); o.caixa(-1, 2.1, 0, 2.3, .06, 1.7, m.preto, .02); for (let i = 0; i < 4; i++) lados(s => o.caixa(-1.65 + i * .55, 1.6, s * 1, .1, .8, .08, m.pintura, .03)); f.pistao([-.2, 1.05], [-.9, 1.4], .08)
}

/** Monta a máquina pelo tipo. Os caminhões da lista de máquinas usam o próprio desenho de caminhão. */
export function montarMaquina(o: Obra, tipo: string) {
  const f = oficina(o)
  const T: Record<string, () => void> = {
    retroescavadeira: () => retro(o, f), escavadeira: () => escavadeira(o, f, 'esteira', 'cacamba'), miniescavadeira: () => mini(o, f), escavadeira_pneus: () => escavadeira(o, f, 'pneus', 'cacamba'), rompedor: () => escavadeira(o, f, 'esteira', 'martelo'),
    trator_esteira: () => tratorEsteira(o, f), minicarregadeira: () => miniCarregadeira(o, f), pa_carregadeira: () => carregadeira(o, f), motoniveladora: () => patrol(o, f), rolo_liso: () => rolo(o, f, false), rolo_pe_carneiro: () => rolo(o, f, true), rolo_pneus: () => roloPneus(o, f),
    scraper: () => scraper(o, f), valetadeira: () => valetadeira(o, f), trator_agricola: () => agricola(o, f), manipulador: () => manipulador(o, f), empilhadeira: () => empilhadeira(o, f), guindaste: () => guindaste(o, f), plataforma: () => plataforma(o, f),
    perfuratriz: () => torre(o, f, false), bate_estaca: () => torre(o, f, true), fresadora: () => fresadora(o, f), vibroacabadora: () => vibro(o, f), recicladora: () => recicladora(o, f), usina_britagem: () => britador(o, f), compressor: () => caixote(o, f, false), gerador: () => caixote(o, f, true),
    forrageira: () => colheita(o, f, true), colheitadeira: () => colheita(o, f, false),
  };
  (T[tipo] ?? (() => outra(o, f)))(); return o.g
}

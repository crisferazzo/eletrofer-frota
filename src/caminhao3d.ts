// Desenho 3D do caminhão, montado por medidas. Carregado só quando aparece um desenho que o aparelho ainda não tem.
import { AmbientLight, CanvasTexture, CapsuleGeometry, Color, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, Shape, Vector2, Vector3, WebGLRenderer, type BufferGeometry, type Material } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Carroceria, Visual } from './dominio/veiculo'
import { montarMaquina } from './maquina3d'

// Eixos do desenho: x aponta para a frente (a frente do caminhão é x = 0), y para cima, z para a direita dele. Em metros,
// com a carroceria encurtada para caber num ícone.
const liso = (cor: string, rough = .6, metal = 0) => new MeshStandardMaterial({ color: cor, roughness: rough, metalness: metal })
function materiais(cor: string) {
  const claro = new Color(cor).getHSL({ h: 0, s: 0, l: 0 }).l
  return {
    pintura: new MeshPhysicalMaterial({ color: cor, roughness: .34, metalness: claro > .2 && claro < .8 ? .12 : 0, clearcoat: 1, clearcoatRoughness: .08 }),
    vidro: new MeshPhysicalMaterial({ color: '#0c1116', roughness: .06, metalness: .1, clearcoat: 1, clearcoatRoughness: .02 }),
    preto: liso('#1b1c1e', .62), chassi: liso('#26282b', .7), pneu: liso('#141415', .88), aro: liso('#d5d8dc', .28, .85), cromo: liso('#e9ebee', .16, .95), aco: liso('#c3c8ce', .3, .8),
    farol: new MeshStandardMaterial({ color: '#ffffff', emissive: '#dfeaff', emissiveIntensity: .55, roughness: .15 }), seta: liso('#ff8a1f', .3), lanterna: liso('#c4161c', .35),
    branco: liso('#f2f3f4', .42), lona: liso('#dfe3e7', .72), madeira: liso('#a9764a', .8), escura: liso('#7d5231', .85), amarelo: liso('#f0b010', .42), cinza: liso('#8b9197', .5, .3), azulPlaca: liso('#16469d', .5),
  }
}
type Mat = ReturnType<typeof materiais>

export class Obra {
  g = new Group()
  constructor(public m: Mat) {}
  poe(geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0) { const o = new Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; this.g.add(o); return o }
  /** Caixa de cantos arredondados, pelo centro. */
  caixa(cx: number, cy: number, cz: number, l: number, a: number, w: number, mat: Material, r = .04) { return this.poe(new RoundedBoxGeometry(l, a, w, 3, Math.min(r, l / 2.02, a / 2.02, w / 2.02)), mat, cx, cy, cz) }
  /** Perfil visto de lado, com os cantos arredondados, puxado na largura. */
  perfil(ps: [number, number, number?][], w: number, mat: Material, b = .07, z = 0) {
    const s = new Shape(), n = ps.length, q = ps.map(([x, y]) => new Vector2(x, y))
    ps.forEach(([, , r = .08], i) => {
      const p = q[i], a = q[(i + n - 1) % n].clone().sub(p), c = q[(i + 1) % n].clone().sub(p), ra = Math.min(r, a.length() / 2.05, c.length() / 2.05)
      const e = p.clone().add(a.setLength(ra)), f = p.clone().add(c.setLength(ra)); i ? s.lineTo(e.x, e.y) : s.moveTo(e.x, e.y); s.quadraticCurveTo(p.x, p.y, f.x, f.y)
    }); s.closePath()
    const geo = new ExtrudeGeometry(s, { depth: w - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 4, curveSegments: 8 }); geo.translate(0, 0, -(w - 2 * b) / 2)
    return this.poe(toCreasedNormals(geo, .6), mat, 0, 0, z)
  }
  /** Chapa deitada sobre a linha que vai de a até b, vista de lado. */
  chapa(a: [number, number], b: [number, number], w: number, e: number, mat: Material, fora = 0, r = .05) {
    const dx = b[0] - a[0], dy = b[1] - a[1], c = Math.hypot(dx, dy), o = this.caixa((a[0] + b[0]) / 2 + dy / c * -fora, (a[1] + b[1]) / 2 + dx / c * fora, 0, c, e, w, mat, r); o.rotation.z = Math.atan2(dy, dx); return o
  }
  tubo(x: number, y: number, z: number, r: number, c: number, mat: Material, eixo: 'x' | 'y' | 'z' = 'z', seg = 28) { const o = this.poe(new CylinderGeometry(r, r, c, seg), mat, x, y, z); if (eixo === 'z') o.rotation.x = Math.PI / 2; if (eixo === 'x') o.rotation.z = Math.PI / 2; return o }
  roda(x: number, r: number, w: number, dupla: boolean) {
    for (const s of [1, -1]) {
      const l = dupla ? .54 : .32, z = s * (w / 2 - l / 2), f = s * (w / 2)
      this.tubo(x, r, z, r, l, this.m.pneu, 'z', 40); this.tubo(x, r, z + s * .012, r * .9, l, this.m.pneu, 'z', 40)
      this.tubo(x, r, f - s * .02, r * .62, .1, this.m.aro, 'z', 36); this.tubo(x, r, f + s * .025, r * .47, .03, dupla ? this.m.chassi : this.m.aro, 'z', 32); this.tubo(x, r, f + s * (dupla ? .03 : .06), r * .22, .08, this.m.aro, 'z', 24)
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; this.tubo(x + Math.cos(a) * r * .5, r + Math.sin(a) * r * .5, f + s * .034, r * .055, .03, this.m.chassi, 'z', 10) }
    }
  }
  paralama(x: number, r: number, w: number, mat: Material) {
    const s = new Shape(); s.absarc(0, 0, r * 1.24, .12, Math.PI - .12, false); s.absarc(0, 0, r * 1.13, Math.PI - .12, .12, true)
    for (const l of [1, -1]) { const geo = new ExtrudeGeometry(s, { depth: .5, bevelEnabled: false, curveSegments: 20 }); this.poe(toCreasedNormals(geo, .6), mat, x, r, l > 0 ? w / 2 - .47 : -w / 2 - .03) }
  }
  /** Faixa refletiva vermelha e branca, obrigatória na lateral. */
  faixa(x0: number, x1: number, y: number, w: number) { const n = Math.max(3, Math.round((x0 - x1) / .62)), p = (x0 - x1) / n; for (let i = 0; i < n; i++) for (const s of [1, -1]) { this.caixa(x0 - p * (i + .32), y, s * (w / 2 + .006), p * .3, .07, .014, this.m.lanterna, .004); this.caixa(x0 - p * (i + .62), y, s * (w / 2 + .006), p * .3, .07, .014, this.m.branco, .004) } }
}

interface Cab { l: number; w: number; roda: number; r: number; piso: number }
function grade(o: Obra, tipo: number, x: number, y0: number, y1: number, w: number) {
  const a = y1 - y0, y = (y0 + y1) / 2, m = o.m; o.caixa(x, y, 0, .07, a, w, m.preto, .035)
  const barras = (n: number, mat: Material, e: number, lw = w * .92) => { for (let i = 0; i < n; i++) o.caixa(x + .035, y0 + a * (i + .5) / n, 0, .03, e, lw, mat, .012) }
  if (tipo === 1) { barras(7, m.chassi, .03); for (const q of [y0 + .03, y1 - .03]) o.caixa(x + .04, q, 0, .03, .045, w * .97, m.cromo, .012) }
  else if (tipo === 2) barras(4, m.cromo, .035)
  else if (tipo === 3) barras(3, m.cinza, .075)
  else if (tipo === 4) { barras(5, m.chassi, .04); o.caixa(x + .04, y1 - .05, 0, .03, .05, w * .96, m.cromo, .012) }
  else if (tipo === 5) { barras(7, m.chassi, .03); for (const s of [1, -1]) o.caixa(x + .04, y, s * w * .47, .03, a * .9, .04, m.cromo, .012) }
  else { barras(3, m.pintura, .05); o.caixa(x + .045, y1 - .1, 0, .03, .04, w * .6, m.cromo, .012) }
}
function retrovisor(o: Obra, x: number, y: number, w: number, a = .55) { for (const s of [1, -1]) { o.caixa(x, y, s * (w / 2 + .2), .14, a, .22, o.m.preto, .06); o.caixa(x - .02, y + a * .34, s * (w / 2 + .07), .05, .05, .22, o.m.preto, .02); o.caixa(x - .02, y - a * .3, s * (w / 2 + .07), .05, .05, .22, o.m.preto, .02) } }
const placa = (o: Obra, x: number, y: number) => { o.caixa(x, y, 0, .02, .15, .44, o.m.branco, .01); o.caixa(x + .004, y + .055, 0, .02, .035, .43, o.m.azulPlaca, .005) }

function cabine(o: Obra, v: Visual): Cab {
  const m = o.m
  if (v.cabine === 'bicuda') {
    const w = 2.3, r = .5
    o.perfil([[-3.05, .95], [-3.05, 2.72, .2], [-1.95, 2.8, .3], [-1.5, 1.85, .1], [-1.45, .95]], w, m.pintura, .1)
    o.perfil([[-1.75, .8], [-1.75, 1.88, .12], [-.35, 1.72, .22], [-.06, 1.5, .16], [0, .8]], 1.62, m.pintura, .14)
    o.chapa([-1.87, 2.62], [-1.5, 1.9], w - .3, .05, m.vidro, .015); for (const s of [1, -1]) { o.perfil([[-2.75, 1.85], [-2.75, 2.52, .1], [-2.02, 2.52, .06], [-1.72, 1.85]], .04, m.vidro, .01, s * (w / 2 + .005)); o.caixa(-2.6, 1.68, s * (w / 2 + .02), .2, .05, .03, m.preto, .015); o.caixa(-2.05, .72, s * (w / 2 - .25), .95, .3, .5, m.aco, .1); o.caixa(.0, 1.02, s * .92, .16, .26, .36, m.farol, .08) }
    for (const s of [1, -1]) o.perfil([[-1.75, .72], [-1.6, 1.16, .25], [-.5, 1.18, .3], [-.05, .85, .1], [-.05, .68], [-.36, .68, .02], [-.5, 1.02, .2], [-1.4, 1.02, .2], [-1.52, .72]], .5, m.pintura, .05, s * .91)
    grade(o, v.grade, 0, .82, 1.46, 1.2); o.caixa(.06, .58, 0, .2, .28, w, m.cromo, .06); placa(o, .17, .58); o.caixa(-1.83, 2.73, 0, .3, .05, w - .2, m.preto, .02); retrovisor(o, -1.75, 2.1, w); o.tubo(-3.12, 2.1, .95, .07, 2.4, m.cromo, 'y')
    o.roda(-.95, r, w + .02, false); return { l: 3.05, w, roda: -.95, r, piso: 1.15 }
  }
  const alta = v.cabine === 'alta', leve = v.cabine === 'leve', w = leve ? 2.05 : 2.45, r = leve ? .4 : .5, l = alta ? 2.2 : leve ? 1.65 : 1.8
  const b = leve ? .72 : .98, pv = leve ? 1.42 : alta ? 2.0 : 1.86, tv = leve ? 2.16 : alta ? 2.98 : 2.72, t = leve ? 2.34 : alta ? 3.62 : 2.95, vx = leve ? -.4 : -.3
  o.perfil(alta ? [[-l, b], [-l, t, .22], [-.95, t + .1, .3], [-.42, t - .24, .3], [vx, tv, .1], [-.03, pv, .12], [0, b]] : [[-l, b], [-l, t, .16], [vx - .1, t, .22], [vx + .02, tv, .08], [-.03, pv, .12], [0, b]], w, m.pintura, .11)
  // Frente: vidro, quebra-sol, grade, faróis e para-choque
  o.chapa([vx + .01, tv - .02], [-.025, pv + .05], w - .22, .05, m.vidro, .012); o.chapa([vx - .02, tv + .07], [vx + .14, tv - .03], w - .3, .05, m.preto, .06)
  if (alta) for (const s of [-1, 0, 1]) o.caixa(-.48, t - .16, s * .62, .06, .05, .16, m.seta, .02)
  for (const s of [1, -1]) { o.tubo(.03 + (vx + .05) * .12, pv + .1, s * .1 - .1, .012, .7, m.preto, 'z') }
  grade(o, v.grade, .01, b + .06, pv - .1, w * (alta ? .74 : .68))
  const bp = leve ? .5 : .6
  o.perfil([[-.62, bp - .22], [-.62, b + .03, .04], [.04, b + .03, .1], [.1, bp - .1, .12], [.02, bp - .24, .06]], w + .02, m.pintura, .07); o.caixa(.09, bp - .06, 0, .06, .24, w * .62, m.preto, .03); placa(o, .13, bp - .06)
  for (const s of [1, -1]) {
    o.caixa(.05, (b + bp) / 2 + .1, s * (w / 2 - .3), .12, .24, .46, m.preto, .06); o.caixa(.085, (b + bp) / 2 + .1, s * (w / 2 - .33), .09, .15, .3, m.farol, .05); o.caixa(.075, (b + bp) / 2 + .1, s * (w / 2 - .11), .08, .15, .07, m.seta, .03); o.tubo(.1, bp - .06, s * (w / 2 - .26), .06, .05, m.farol, 'x', 20)
    // Lateral: vidro da porta, vãos, maçaneta e degraus
    const z = s * (w / 2 + .004), f = -.36, tr = leve ? -1.28 : -1.32
    o.perfil([[tr, pv - .02], [tr, tv - .02, .1], [vx - .16, tv - .02, .06], [f + .16, pv - .02], [f - .2, pv - .12, .05]], .04, m.vidro, .012, z)
    o.caixa(tr - .1, (b + tv) / 2 + .02, z, .014, tv - b, .012, m.preto, .004); o.caixa(tr + .12, pv - .22, z + s * .012, .2, .05, .03, m.preto, .015)
    if (alta) { o.perfil([[-l + .16, pv + .12], [-l + .16, tv - .08, .06], [tr - .26, tv - .08, .06], [tr - .26, pv + .12]], .03, m.vidro, .008, z); o.perfil([[-l - .42, b + .1], [-l - .42, t - .5, .3], [-l + .04, t - .1, .1], [-l + .04, b + .1]], .05, m.pintura, .015, s * (w / 2 - .06)) }
    o.caixa(-.55, b - .1, s * (w / 2 - .1), .34, .07, .22, m.preto, .02)
  }
  const roda = leve ? -1.05 : -1.28; o.paralama(roda, r, w + .02, m.preto); o.roda(roda, r, w, false); retrovisor(o, -.2, (pv + tv) / 2 - .02, w, leve ? .4 : .62)
  return { l, w, roda, r, piso: leve ? .92 : 1.18 }
}

/** Carroceria de x0 (frente) até x1 (traseira), sobre o piso y. */
function carga(o: Obra, tipo: Carroceria, x0: number, x1: number, y: number, w: number, teto: number) {
  const m = o.m, l = x0 - x1, cx = (x0 + x1) / 2, lados = (f: (s: number) => void) => { f(1); f(-1) }
  if (tipo === 'tanque') {
    const r = .98, c = o.poe(new CapsuleGeometry(r, Math.max(.4, l - r * 1.1), 14, 40), m.aco, cx, y + .95, 0); c.rotation.z = Math.PI / 2; c.scale.set(.92, 1, w / 2 / r)
    for (let i = 1; i < 4; i++) { const a = o.tubo(x0 - l * i / 4, y + .95, 0, r * 1.012, .05, m.cinza, 'x', 48); a.scale.set(.92, 1, w / 2 / r) }
    o.caixa(cx, y + 1.9, 0, l * .6, .06, .5, m.chassi, .02); for (const k of [.32, .68]) o.tubo(x0 - l * k, y + 1.93, 0, .2, .16, m.aco, 'y'); lados(s => o.caixa(cx, y + .02, s * (w / 2 - .2), l * .92, .16, .2, m.chassi, .03)); o.faixa(x0 - .2, x1 + .2, y + .02, w - .2); return
  }
  if (tipo === 'bau' || tipo === 'sider') {
    const a = teto - y; o.caixa(cx, y + a / 2, 0, l, a, w, tipo === 'bau' ? m.branco : m.lona, .05); o.caixa(cx, y + .05, 0, l + .03, .16, w + .03, m.cinza, .03); o.caixa(cx, teto - .05, 0, l + .03, .12, w + .03, m.cinza, .03)
    for (const x of [x0 - .03, x1 + .03]) lados(s => o.caixa(x, y + a / 2, s * (w / 2 - .03), .1, a, .1, m.cinza, .03))
    if (tipo === 'bau') { const n = Math.round(l / .5); for (let i = 1; i < n; i++) lados(s => o.caixa(x0 - l * i / n, y + a / 2, s * w / 2, .035, a - .3, .025, m.lona, .008)) }
    else { const n = Math.round(l / .42); for (let i = 1; i < n; i++) lados(s => { o.caixa(x0 - l * i / n, y + a / 2, s * (w / 2 + .008), .045, a - .2, .02, m.cinza, .008); o.caixa(x0 - l * i / n, y + .2, s * (w / 2 + .02), .08, .13, .03, m.chassi, .01) }) }
    o.faixa(x0 - .1, x1 + .1, y + .05, w + .04); return
  }
  if (tipo === 'basculante') {
    const a = 1.25; o.perfil([[x1 - .1, y + .1], [x1 - .22, y + a, .04], [x0, y + a, .04], [x0 - .06, y + .1, .1]], w, m.pintura, .04); o.caixa(cx - .04, y + a - .005, 0, l - .1, .05, w - .2, m.preto, .01); lados(s => o.caixa(cx - .1, y + a - .03, s * (w / 2 - .02), l + .2, .12, .14, m.pintura, .03))
    const n = Math.round(l / .62); for (let i = 0; i <= n; i++) lados(s => o.caixa(x0 - .12 - (l - .16) * i / n, y + a / 2 + .04, s * (w / 2 + .03), .1, a - .14, .1, m.pintura, .03)); o.chapa([x0 - .05, y + a], [x0 + .45, y + a + .16], w, .07, m.pintura); o.faixa(x0 - .1, x1 + .1, y + .06, w + .02); return
  }
  // Abertas: assoalho, travessas e o que vem por cima
  o.caixa(cx, y, 0, l, .14, w, tipo === 'prancha' ? m.lanterna : m.chassi, .03); o.caixa(cx, y + .08, 0, l - .06, .04, w - .1, m.madeira, .01); o.faixa(x0 - .1, x1 + .1, y, w); const n = Math.round(l / .3); for (let i = 1; i < n; i++) o.caixa(x0 - l * i / n, y + .101, 0, .018, .01, w - .12, m.escura, .003)
  if (tipo === 'prancha') { lados(s => { const q = o.caixa(x1 - .1, y + .55, s * .62, .12, 1.25, .62, m.amarelo, .03); q.rotation.z = .16; for (let i = 0; i < 4; i++) { const t = o.caixa(x1 - .02 - i * .045 + .02, y + .2 + i * .27, s * .62, .06, .05, .56, m.chassi, .01); t.rotation.z = .16 } }); o.caixa(x0 - .06, y + .3, 0, .1, .55, w - .1, m.lanterna, .03); return }
  const a = tipo === 'graneleiro' ? 1.55 : .62; o.caixa(x0 - .05, y + (a + .35) / 2, 0, .09, a + .35, w - .04, tipo === 'graneleiro' ? m.madeira : m.pintura, .03)
  const partes = Math.max(2, Math.round(l / 1.5)), tabuas = tipo === 'graneleiro' ? 6 : 3
  lados(s => { for (let i = 0; i <= partes; i++) o.caixa(x0 - .06 - (l - .12) * i / partes, y + a / 2 + .06, s * (w / 2 - .03), .08, a, .09, m.chassi, .02); for (let t = 0; t < tabuas; t++) o.caixa(cx, y + .12 + a * (t + .5) / tabuas, s * (w / 2 - .035), l - .14, a / tabuas - .035, .05, m.madeira, .012) })
  for (let t = 0; t < tabuas; t++) o.caixa(x1 + .04, y + .12 + a * (t + .5) / tabuas, 0, .05, a / tabuas - .035, w - .12, m.madeira, .012)
  if (tipo === 'graneleiro') o.caixa(cx, y + a + .1, 0, l - .06, .14, w - .06, m.lona, .06)
  if (tipo === 'guindaste') {
    const x = x0 - .42; o.caixa(x, y + .2, 0, .7, .35, w - .1, m.amarelo, .05); o.tubo(x, y + 1, 0, .2, 1.6, m.amarelo, 'y'); o.caixa(x, y + 1.85, 0, .42, .36, .42, m.amarelo, .06)
    const b = o.caixa(x - 1.15, y + 2.02, 0, 2.7, .28, .3, m.amarelo, .05); b.rotation.z = -.06; const c = o.caixa(x - 1.2, y + 1.68, 0, 2.1, .2, .22, m.preto, .04); c.rotation.z = -.02; o.tubo(x - .5, y + 1.6, 0, .07, 1, m.cromo, 'x'); o.caixa(x - 2.45, y + 1.72, 0, .12, .42, .12, m.preto, .03); lados(s => { o.caixa(x, .72, s * (w / 2 - .06), .16, .85, .16, m.amarelo, .03); o.caixa(x, .3, s * (w / 2 - .06), .34, .07, .3, m.chassi, .02) })
  }
}

export function montar(v: Visual) {
  const o = new Obra(materiais(v.cor)), m = o.m, c = cabine(o, v), x0 = -c.l - .22, w = c.w + (v.cabine === 'leve' ? .12 : .06), alta = v.cabine === 'alta', teto = v.cabine === 'leve' ? 2.75 : alta ? 3.72 : 3.45
  const chassi = (a: number, b: number, y: number) => { for (const s of [1, -1]) o.caixa((a + b) / 2, y, s * .42, a - b, .24, .12, m.chassi, .02) }
  const eixo = (x: number, r: number) => { o.roda(x, r, w - .06, true); o.tubo(x, r, 0, .09, w - .5, m.chassi) }
  const lameira = (x: number, r: number) => { for (const s of [1, -1]) o.caixa(x, r * .85, s * (w / 2 - .3), .03, r * 1.1, .5, m.preto, .01) }
  const tanque = (x: number) => { for (const s of [1, -1]) { const t = o.caixa(x, .72, s * (w / 2 - .3), .85, .52, .52, m.aco, .16); t.name = 'tanque'; for (const k of [-.25, .25]) o.caixa(x + k, .72, s * (w / 2 - .3), .05, .55, .55, m.chassi, .16) } }
  const rigido = v.carroceria !== 'cavalo' && (v.eixos <= 3 || (v.eixos === 4 && !alta))
  if (rigido) {
    const n = v.eixos - 1, l = v.cabine === 'leve' ? 3.5 : [0, 3.9, 4.6, 5.5][n], fim = x0 - l, r = c.r, y = c.piso; chassi(-.6, fim + .1, y - .22)
    const tras = fim + (n > 1 ? .95 : 1.25); eixo(tras, r); if (n > 1) eixo(tras + r * 2.3, r); if (n > 2) { o.roda(c.roda - 1.22, r, c.w, false) } lameira(tras - r * 1.35, r); if (n < 3) tanque(x0 - .55)
    o.caixa(fim + .12, .55, 0, .1, .14, w - .2, m.chassi, .03); for (const s of [1, -1]) o.caixa(fim + .06, .72, s * (w / 2 - .25), .08, .14, .36, m.lanterna, .03)
    carga(o, v.carroceria, x0, fim, y, w, teto)
  } else {
    const e = v.carroceria === 'cavalo' ? Math.min(3, v.eixos) : v.eixos, dois = e <= 2 || e === 4 || e === 5, y = 1.32, r = c.r, d = x0 - 1.15; chassi(-.6, d - (dois ? .7 : 1.85), .92); eixo(d, r); if (!dois) eixo(d - r * 2.3, r); o.paralama(d, r, w - .04, m.preto); if (!dois) o.paralama(d - r * 2.3, r, w - .04, m.preto); tanque(x0 - .12)
    o.caixa(d - (dois ? 0 : .55), 1.12, 0, .95, .12, .95, m.preto, .05); lameira(d - (dois ? r * 1.4 : r * 3.7), r)
    if (v.carroceria === 'cavalo') { for (const s of [1, -1]) o.caixa(d - (dois ? .72 : 1.87), .85, s * .85, .07, .14, .36, m.lanterna, .03); return o.g }
    const grupos = e <= 5 ? [e - 2] : e === 6 ? [3] : e === 7 ? [2, 2] : e === 8 ? [2, 3] : [2, 2, 2], T = [0, 6.6, 4.9, 4.1][grupos.length]; let x = x0 - .3
    grupos.forEach((n, i) => {
      const f = x - T, baixa = v.carroceria === 'prancha', rr = baixa ? .4 : .5, yp = baixa ? .98 : y, alto = baixa ? x - 2.25 : x; chassi(x - .3, f + .2, yp - .2)
      if (baixa) { o.caixa((x + alto) / 2, y + .02, 0, x - alto, .16, w, m.lanterna, .03); o.caixa((x + alto) / 2, y + .11, 0, x - alto - .1, .04, w - .1, m.madeira, .01); o.chapa([alto + .05, y - .02], [alto - .3, yp], w - .1, .14, m.lanterna) }
      carga(o, v.carroceria, baixa ? alto - .15 : x, f, yp, w, teto); for (let k = 0; k < n; k++) eixo(f + (baixa ? .85 : 1) + k * rr * 2.3, rr); lameira(f + .35, rr)
      if (!i) for (const s of [1, -1]) if (!baixa) { o.caixa(x - 2.75 - (dois ? 0 : .35), .62, s * .75, .12, 1.05, .12, m.cinza, .02); o.caixa(x - 2.75 - (dois ? 0 : .35), .12, s * .75, .28, .06, .28, m.cinza, .02) }
      for (const s of [1, -1]) o.caixa(f + .05, .68, s * (w / 2 - .25), .08, .14, .36, m.lanterna, .03); o.caixa(f + .1, .5, 0, .1, .14, w - .2, m.chassi, .03); x = f - .28
    })
  }
  return o.g
}

/** Amarelo das máquinas, com a mesma pintura dos caminhões. */
const AMARELO = '#f2b705', CAMINHOES: Record<string, Visual> = {
  caminhao_munck: { cabine: 'media', carroceria: 'guindaste', cor: AMARELO, eixos: 3, grade: 0 }, caminhao_prancha: { cabine: 'media', carroceria: 'prancha', cor: AMARELO, eixos: 3, grade: 0 },
  caminhao_cacamba: { cabine: 'media', carroceria: 'basculante', cor: AMARELO, eixos: 3, grade: 0 }, caminhao_tanque: { cabine: 'media', carroceria: 'tanque', cor: AMARELO, eixos: 3, grade: 0 },
}
/** Um caminhão, pelo visual, ou uma máquina, pelo tipo. */
export type Modelo = Visual | string
const erguer = (v: Modelo) => typeof v !== 'string' ? montar(v) : CAMINHOES[v] ? montar(CAMINHOES[v]) : montarMaquina(new Obra(materiais(AMARELO)), v)

const solta = (g: Group) => g.traverse(o => { const x = o as Mesh; x.geometry?.dispose(); (x.material as Material | undefined)?.dispose?.() })

/** Estúdio: uma cena com luz e sombra que recebe qualquer caminhão. */
export function estudio(tela: HTMLCanvasElement, larg: number, alt: number) {
  const r = new WebGLRenderer({ canvas: tela, alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(larg, alt, false); r.toneMapping = NeutralToneMapping; r.toneMappingExposure = 1.02; r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap
  const cena = new Scene(), pm = new PMREMGenerator(r), sala = new RoomEnvironment(), env = pm.fromScene(sala, .035); cena.environment = env.texture; cena.environmentIntensity = .62; sala.dispose(); pm.dispose()
  const cam = new PerspectiveCamera(19, larg / alt, .1, 200), sol = new DirectionalLight('#fff6ea', 2.5), contra = new DirectionalLight('#dce8ff', 1.1); cena.add(new AmbientLight('#ffffff', .35), sol, sol.target, contra, contra.target); sol.castShadow = true; sol.shadow.mapSize.set(2048, 2048); sol.shadow.radius = 4; sol.shadow.normalBias = .03; sol.shadow.bias = -.0005
  // Sombra macia no chão
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const cx = cv.getContext('2d')!; cx.filter = 'blur(11px)'; cx.fillStyle = '#000'; cx.beginPath(); cx.roundRect(26, 26, 204, 76, 18); cx.fill()
  if (!('filter' in cx) || cx.filter === 'none') { cx.clearRect(0, 0, 256, 128); const g = cx.createRadialGradient(128, 128, 10, 128, 128, 120); g.addColorStop(0, '#000'); g.addColorStop(.7, '#0009'); g.addColorStop(1, '#0000'); cx.setTransform(1, 0, 0, .5, 0, 0); cx.fillStyle = g; cx.fillRect(0, 0, 256, 256) }
  const tx = new CanvasTexture(cv), chao = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: tx, transparent: true, opacity: .42, depthWrite: false })); chao.rotation.x = -Math.PI / 2; cena.add(chao)
  let g: Group | null = null, comp = 1, pts: Vector3[] = []
  const usar = (v: Modelo) => {
    if (g) { cena.remove(g); solta(g) } g = erguer(v); g.updateMatrixWorld(true); pts = []; let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity, larg = 0
    g.traverse(o => { const x = o as Mesh; if (!x.isMesh) return; x.geometry.computeBoundingBox(); const { min, max } = x.geometry.boundingBox!; for (let i = 0; i < 8; i++) { const p = new Vector3(i & 1 ? min.x : max.x, i & 2 ? min.y : max.y, i & 4 ? min.z : max.z).applyMatrix4(x.matrixWorld); pts.push(p); a = Math.min(a, p.x); b = Math.max(b, p.x); if (min.y + x.position.y < .9 && p.y < .9) { c = Math.min(c, p.x); d = Math.max(d, p.x); larg = Math.max(larg, Math.abs(p.z)) } } })
    comp = b - a; const meio = (a + b) / 2; g.position.x = -meio; pts.forEach(p => { p.x -= meio }); 
    // A sombra acompanha o que encosta no chão: o braço erguido de uma máquina não conta
    const maq = typeof v === 'string', base = maq ? d - c : comp, cx = maq ? (c + d) / 2 - meio : 0, lz = maq ? larg + .37 : 1.62; chao.position.x = cx; chao.scale.set(base * 1.2, lz * 2.32, 1); for (const s of [1, -1]) for (const t of [1, -1]) pts.push(new Vector3(cx + s * base * .56, 0, t * lz)); chao.position.y = .004; cena.add(g)
    const s = sol.shadow.camera, k = comp / 2 + 1.5; s.left = s.bottom = -k; s.right = s.top = k; s.near = 1; s.far = 60; s.updateProjectionMatrix()
  }
  /** Azimute em graus: 90 é de lado, 0 é de frente. */
  const ver = (az = comp > 9 ? 43 : comp > 7.4 ? 48 : 52, el = 15, folga = .93) => {
    const a = az * Math.PI / 180, e = el * Math.PI / 180, dir = new Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), alvo = new Vector3(0, 1.5, 0); let d = 26
    sol.position.copy(new Vector3(Math.cos(a + .75), 1.25, Math.sin(a + .75)).multiplyScalar(18)); contra.position.set(Math.cos(a - 1.5) * 12, 6, Math.sin(a - 1.5) * 12)
    for (let i = 0; i < 5; i++) {
      cam.position.copy(alvo).addScaledVector(dir, d); cam.lookAt(alvo); cam.updateMatrixWorld(true); let x0 = 9, x1 = -9, y0 = 9, y1 = -9
      for (const p of pts) { const q = p.clone().project(cam); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y) }
      const h = Math.tan(cam.fov * Math.PI / 360) * d; alvo.addScaledVector(new Vector3().setFromMatrixColumn(cam.matrixWorld, 0), (x0 + x1) / 2 * h * cam.aspect).addScaledVector(new Vector3().setFromMatrixColumn(cam.matrixWorld, 1), (y0 + y1) / 2 * h); d *= Math.max((x1 - x0) / 2, (y1 - y0) / 2) / folga
    }
    cam.position.copy(alvo).addScaledVector(dir, d); cam.lookAt(alvo); r.render(cena, cam)
  }
  return { usar, ver, get comp() { return comp }, fim() { if (g) solta(g); tx.dispose(); env.dispose(); r.dispose(); r.forceContextLoss() } }
}

export const LARG = 600, ALT = 400
let casa: ReturnType<typeof estudio> | null = null, tela: HTMLCanvasElement, descansa = 0
/** Foto do caminhão com fundo transparente. O estúdio fecha sozinho depois de um tempo parado, para devolver memória. */
export async function foto(v: Modelo): Promise<Blob> {
  if (!casa) { tela = document.createElement('canvas'); casa = estudio(tela, LARG, ALT) }
  clearTimeout(descansa); descansa = window.setTimeout(() => { casa?.fim(); casa = null }, 8000)
  casa.usar(v); casa.ver(); return new Promise((ok, nao) => tela.toBlob(b => b ? ok(b) : nao(new Error('desenho')), 'image/webp', .92))
}

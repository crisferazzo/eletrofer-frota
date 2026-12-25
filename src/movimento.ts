// Tudo aqui dura menos de 1/3 de segundo: a animação explica de onde a janela veio, sem fazer ninguém esperar.
/** Movimento das janelas: cada uma nasce do item tocado, cresce até o lugar dela e, ao fechar, volta para ele. */
export const calmo = () => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches

/** Mola amortecida em forma de curva CSS. z = 1 chega sem passar do ponto; menor que 1 passa um pouco e assenta. */
export function mola(z: number, n = 40) {
  const w = 7.6 / z, wd = w * Math.sqrt(Math.max(0, 1 - z * z))
  const x = (t: number) => z >= 1 ? 1 - (1 + 9 * t) * Math.exp(-9 * t) : 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + z * w / wd * Math.sin(wd * t))
  return Array.from({ length: n + 1 }, (_, i) => i === n ? 1 : +x(i / n).toFixed(4))
}
const curva = (z: number) => { const c = `linear(${mola(z).join()})`; return typeof CSS !== 'undefined' && CSS.supports('transition-timing-function', c) ? c : 'cubic-bezier(.32,.72,0,1)' }

export interface Caixa { x: number; y: number; w: number; h: number }
/** Posição, escala e recorte com que a janela ocupa o lugar do item. A escala é igual nos dois eixos, para o texto não deformar. */
export function encaixe(o: Caixa, j: Caixa) {
  const s = Math.min(1, o.w / j.w), folga = o.x + o.w - j.w * s
  return { dx: Math.min(Math.max(j.x, o.x), Math.max(o.x, folga)) - j.x, dy: o.y - j.y, s, corte: Math.max(0, j.h - o.h / s) }
}

let ultimo: { el: HTMLElement; em: number } | null = null
/** Guarda de onde partiu o toque. Vale para dedo, mouse e teclado, que também gera o clique. */
export function escutaToques() {
  addEventListener('click', e => {
    const el = (e.target as Element | null)?.closest?.<HTMLElement>('button,a,tr,[role=button]'); if (!el) return
    ultimo = { el, em: performance.now() }
    const r = el.getBoundingClientRect(), raiz = document.documentElement.style // o balão de ajuda nasce do (i)
    raiz.setProperty('--ox', r.x + r.width / 2 + 'px'); raiz.setProperty('--oy', r.y + r.height / 2 + 'px')
  }, true)
}

function lugar(el: HTMLElement): Caixa | null {
  if (!el.isConnected) return null
  let { x, y, width: w, height: h } = el.getBoundingClientRect()
  const m = el.closest<HTMLElement>('main.miolo')
  if (m) { // com a janela aberta, a tela de trás recua um pouco: desconta para mirar no lugar final
    const r = m.getBoundingClientRect(), k = r.width / m.offsetWidth
    if (k < .999) { const cx = r.x + r.width / 2, cy = m.offsetTop - scrollY + (parseFloat(getComputedStyle(m).transformOrigin.split(' ')[1]) || 0); x = cx + (x - cx) / k; y = cy + (y - cy) / k; w /= k; h /= k }
  }
  const y1 = Math.max(0, y), y2 = Math.min(innerHeight, y + h)
  return w > 8 && y2 - y1 > 8 && x < innerWidth && x + w > 0 ? { x, y: y1, w, h: y2 - y1 } : null
}
const inteiro = 'inset(-90px -90px -90px -90px round 40px)'

/** Liga o movimento a um dialog já aberto. Devolve como fechar (o tempo que leva, em ms) e como desfazer. */
export function nascer(j: HTMLDialogElement) {
  const el = ultimo && performance.now() - ultimo.em < 700 && !j.contains(ultimo.el) ? ultimo.el : null
  let vivas: Animation[] = [], some = false
  const mede = (): Caixa => { const r = j.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
  const pousado = (o: Caixa, c: Caixa) => {
    const e = encaixe(o, c), r = Math.min(parseFloat(getComputedStyle(el!).borderTopLeftRadius) || 12, o.h / 2) / e.s
    return { transform: `translate(${e.dx}px,${e.dy}px) scale(${e.s})`, clipPath: `inset(0px 0px ${e.corte}px 0px round ${r}px)` }
  }
  const anima = (alvo: Element | null, q: Keyframe[], o: KeyframeAnimationOptions) => { if (alvo) vivas.push(alvo.animate(q, { fill: 'both', ...o })) }
  const limpa = () => { vivas.forEach(a => a.cancel()); vivas = []; j.style.transformOrigin = j.style.backdropFilter = '' }
  const mostra = () => { if (el && some) { el.style.opacity = ''; some = false } }
  const dentro = () => j.querySelector(':scope>form')

  const o = el && !calmo() ? lugar(el) : null
  if (o) {
    j.style.animation = 'none'
    const c = mede(), ini = pousado(o, c), dur = 300
    j.style.transformOrigin = '0 0'; j.style.backdropFilter = 'none'
    // A altura chega um pouco depois da posição: a janela se move e estica
    anima(j, [{ transform: ini.transform }, { transform: 'none' }], { duration: dur, easing: curva(.88) })
    anima(j, [{ clipPath: ini.clipPath }, { clipPath: inteiro }], { duration: dur + 30, easing: curva(1) })
    anima(j, [{ opacity: 0 }, { opacity: 1 }], { duration: 45, easing: 'ease-out' })
    anima(dentro(), [{ opacity: 0 }, { opacity: 1 }], { duration: 130, easing: 'ease-out' })
    const el_ = el!; if (o.w <= c.w) { some = true; setTimeout(() => { if (some) el_.style.opacity = '0' }, 40) } // some só depois de coberto
    const minhas = vivas; setTimeout(() => { if (vivas === minhas) limpa() }, dur + 45)
  }
  return {
    fechar(): number {
      if (calmo()) { mostra(); return 0 }
      const cs = getComputedStyle(j), t = cs.transform, clip = cs.clipPath, puxada = !!j.style.transform
      limpa(); j.style.transform = j.style.transition = ''
      const c = mede(), alvo = o && lugar(el!)
      j.classList.add('sai')
      if (alvo) {
        const fim = pousado(alvo, c), dur = 220
        j.style.transformOrigin = '0 0'; j.style.backdropFilter = 'none'
        anima(j, [{ transform: t, clipPath: clip === 'none' ? inteiro : clip }, fim], { duration: dur, easing: curva(1) })
        anima(dentro(), [{ opacity: 1 }, { opacity: 0 }], { duration: 100, easing: 'ease-in' })
        anima(j, [{ opacity: 1 }, { opacity: 0 }], { duration: 70, delay: dur - 95 })
        setTimeout(mostra, dur - 110); return dur - 20
      }
      mostra()
      if (puxada) { j.style.animation = 'none'; anima(j, [{ transform: t }, { transform: 'translateY(100%)' }], { duration: 170, easing: 'cubic-bezier(.3,.3,.4,1)' }); return 160 }
      j.style.animation = ''; return 150
    },
    desfazer() { limpa(); mostra() },
  }
}

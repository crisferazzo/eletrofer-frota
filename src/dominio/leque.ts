/** Onde ficam os botões que se abrem em volta do dedo: em arco, para o lado em que há tela, sem ficar embaixo da mão. Da esquerda para a direita. */
export function leque(x: number, y: number, n: number, w: number, h: number): [number, number][] {
  const lado = Math.max(-1, Math.min(1, (x / w - .5) * 2)), baixo = y < 210, meio = baixo ? 90 + lado * 52 : -90 - lado * 52
  const arco = (m: number, passo: number, R = 112) => Array.from({ length: n }, (_, i): [number, number] => { const a = (m + (i - (n - 1) / 2) * passo) * Math.PI / 180; return [x + R * Math.cos(a), y + R * Math.sin(a)] })
  const cabe = (p: [number, number][]) => p.every(([a, b]) => a >= 46 && a <= w - 46 && b >= 52 && b <= h - 62)
  // Perto dos cantos, gira o arco até caber; se nem assim, afasta do dedo e junta um pouco os botões
  for (const [passo, R] of [[49, 112], [44, 112], [40, 124], [34, 140], [28, 170]]) for (let g = 0; g <= 180; g += 4) for (const s of [1, -1]) { const p = arco(meio + g * s, passo, R); if (cabe(p)) return p.sort((a, b) => a[0] - b[0]) }
  return arco(meio, 49).map(([a, b]): [number, number] => [Math.max(46, Math.min(w - 46, a)), Math.max(52, Math.min(h - 62, b))])
}
/** Botão para onde o dedo aponta. -1: nenhum, soltar aqui cancela. */
export function apontado(dedo: [number, number], origem: [number, number], pos: [number, number][]): number {
  if (Math.hypot(dedo[0] - origem[0], dedo[1] - origem[1]) < 34) return -1
  const ds = pos.map(p => Math.hypot(p[0] - dedo[0], p[1] - dedo[1])), m = Math.min(...ds)
  return m < 66 ? ds.indexOf(m) : -1
}

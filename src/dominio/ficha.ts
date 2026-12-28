/** Texto que o cliente assina, por versão. Mudou o texto? Crie outra versão: as assinaturas antigas continuam com o delas. */
export const TERMO: Record<number, string> = {
  1: 'Declaro, pelo presente instrumento, que me responsabilizo pelos serviços de maquinário que foram prestados em conformidade com a minha solicitação, bem como expresso minha total responsabilidade civil e criminal por danos causados ao meio ambiente e a terceiros.',
}
export const limpaDoc = (t: string) => t.toUpperCase().replace(/[^0-9A-Z]/g, '')
const dv = (t: string, pesos: number[]) => { const r = pesos.reduce((s, p, i) => s + (t.charCodeAt(i) - 48) * p, 0) % 11; return r < 2 ? 0 : 11 - r }
/** CPF ou CNPJ, inclusive o CNPJ com letras. */
export function docValido(t: string) {
  if (/^(.)\1+$/.test(t)) return false
  if (/^\d{11}$/.test(t)) return dv(t, [10, 9, 8, 7, 6, 5, 4, 3, 2]) === +t[9] && dv(t, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]) === +t[10]
  const p = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  return /^[0-9A-Z]{12}\d{2}$/.test(t) && dv(t, p.slice(1)) === +t[12] && dv(t, p) === +t[13]
}
export const formataDoc = (t: string) => t.length === 11 ? t.replace(/(.{3})(.{3})(.{3})(..)/, '$1.$2.$3-$4') : t.replace(/(..)(.{3})(.{3})(.{4})(..)/, '$1.$2.$3/$4-$5')

export type Ponto = [number, number]
export const tamanho = (rs: Ponto[][]) => rs.reduce((s, l) => s + l.slice(1).reduce((q, p, i) => q + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0), 0)
/** Recorta o que foi desenhado na tela e ajusta à caixa de 600 x 220 onde a assinatura é guardada, sem deformar. */
export function enquadra(rs: Ponto[][], max = 15900): string {
  const ps = rs.flat(), xs = ps.map(p => p[0]), ys = ps.map(p => p[1]); if (!ps.length) return ''
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, k = Math.min(576 / Math.max(w, 1), 196 / Math.max(h, 1), 4), dx = (600 - w * k) / 2, dy = (220 - h * k) / 2
  // Assinatura muito longa: guarda menos pontos por risco até caber
  for (let passo = 2; ; passo *= 1.5) {
    const t = rs.filter(l => l.length).map(l => {
      const q: Ponto[] = []
      l.forEach((p, i) => { const a: Ponto = [Math.round((p[0] - x0) * k + dx), Math.round((p[1] - y0) * k + dy)], u = q.at(-1); if (!u || Math.hypot(a[0] - u[0], a[1] - u[1]) >= (i === l.length - 1 ? 1 : passo)) q.push(a) })
      if (q.length === 1) q.push([q[0][0] + 1, q[0][1]])
      return 'M' + q.map(a => a.join(' ')).join('L')
    }).join('')
    if (t.length <= max || passo > 60) return t.slice(0, max).replace(/[ML]?\d*( \d*)?$/, m => t.length > max ? '' : m)
  }
}

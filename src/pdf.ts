/** PDF em A4 só com texto e linhas, sem biblioteca. Usa a Helvetica que todo leitor já tem. */
const LARG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584]
const NEG = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584]
const base = (c: string) => /\s/.test(c) ? ' ' : c.normalize('NFD')[0]
export const largura = (t: string, tam: number, negrito = false) => [...t].reduce((s, c) => s + ((negrito ? NEG : LARG)[base(c).charCodeAt(0) - 32] ?? 556), 0) * tam / 1000
const TROCA: Record<string, number> = { '–': 0x96, '—': 0x97, '“': 0x93, '”': 0x94, '‘': 0x91, '’': 0x92, '•': 0x95, '…': 0x85, '€': 0x80, '−': 0x2d, '→': 0x3e, '\u00a0': 0x20, '\u202f': 0x20 }
const byte = (c: string) => TROCA[c] ?? (c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 0x3f)
const texto = (t: string) => [...t].map(c => { const b = byte(c); return b === 0x28 || b === 0x29 || b === 0x5c ? '\\' + String.fromCharCode(b) : String.fromCharCode(b) }).join('')

export type Linha = { t: 'titulo' | 'sub' | 'texto' | 'total'; e: string; d?: string } | { t: 'risco' } | { t: 'espaco'; n: number } | { t: 'assina'; e: string } | { t: 'traco'; d: string }
const M = 56, W = 595, H = 842
export function pdf(cabeca: string, linhas: Linha[]): Uint8Array {
  let c: string[] = [], y = 0; const folhas: string[][] = []
  const poe = (t: string, x: number, tam: number, negrito = false, cor = '0.07') => c.push(`BT /${negrito ? 'B' : 'F'} ${tam} Tf ${cor} g ${x.toFixed(2)} ${y.toFixed(2)} Td (${texto(t)}) Tj ET`)
  const quebra = (t: string, tam: number, max: number, neg = false) => { const r: string[] = []; let l = ''; for (const p of t.split(' ')) { const n = l ? l + ' ' + p : p; if (largura(n, tam, neg) > max && l) { r.push(l); l = p } else l = n } return [...r, l] }
  const folha = () => { folhas.push(c = []); c.push(`0 g 0 ${H - 44} ${W} 44 re f 0.945 0.353 0.161 rg 0 ${H - 48} ${W} 4 re f`, `BT /B 14 Tf 1 g ${M} ${H - 28} Td (${texto(cabeca)}) Tj ET`); y = H - 90 }
  folha()
  for (const l of linhas) {
    if (y < (l.t === 'assina' ? 110 : l.t === 'traco' ? 190 : 70)) folha()
    // Desenho feito na tela, em uma caixa de 600 x 220. No PDF o eixo vertical é invertido
    if (l.t === 'traco') { const k = .33; y -= 72; c.push(`0.07 G 1 w 1 J 1 j ${[...l.d.matchAll(/([ML])(\d+) (\d+)/g)].map(([, o, a, b]) => `${(M + +a * k).toFixed(1)} ${(y + 72 - +b * k).toFixed(1)} ${o === 'M' ? 'm' : 'l'}`).join(' ')} S 0 J 0 j`); y += 34; continue }
    if (l.t === 'espaco') { y -= l.n; continue }
    if (l.t === 'risco') { c.push(`0.85 G 0.7 w ${M} ${y + 4} m ${W - M} ${y + 4} l S`); y -= 14; continue }
    if (l.t === 'assina') { y -= 34; c.push(`0.3 G 0.7 w ${M} ${y + 14} m ${M + 240} ${y + 14} l S`); poe(l.e, M, 10, false, '0.35'); y -= 16; continue }
    const tam = { titulo: 20, sub: 10.5, texto: 12, total: 15 }[l.t], neg = l.t === 'titulo' || l.t === 'total', dir = l.d ? largura(l.d, tam, neg || l.t === 'texto') : 0
    for (const [i, p] of quebra(l.e, tam, W - 2 * M - (dir ? dir + 20 : 0), neg).entries()) { if (i === 0 && l.d) poe(l.d, W - M - dir, tam, neg || l.t === 'texto'); poe(p, M, tam, neg, l.t === 'sub' ? '0.4' : '0.07'); y -= tam * 1.5 }
    if (l.t === 'texto') y -= 4
  }
  // Objetos 1 a 4: catálogo, lista de páginas e as duas fontes. Depois, um par por página: a página e o texto dela
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Kids[${folhas.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}]/Count ${folhas.length}>>`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>',
    ...folhas.flatMap((f, i) => { const s = f.join('\n'); return [`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</Font<</F 3 0 R/B 4 0 R>>>>/Contents ${6 + i * 2} 0 R>>`, `<</Length ${s.length}>>\nstream\n${s}\nendstream`] })]
  let s = '%PDF-1.4\n'; const pos = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p }), x = s.length
  s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`
  return Uint8Array.from(s, ch => ch.charCodeAt(0)) // todo caractere já cabe em um byte
}

const cancelou = (e: unknown) => (e as Error)?.name === 'AbortError'
/** No celular abre o menu de compartilhar; no computador, baixa. */
export async function entregar(bytes: Uint8Array, nome: string, type = 'application/pdf') {
  const f = new File([bytes as BlobPart], nome, { type })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) { try { return await navigator.share({ files: [f] }) } catch (e) { if (cancelou(e)) return } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = nome; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
export async function copiar(t: string) {
  try { await navigator.clipboard.writeText(t) } catch {
    const a = document.createElement('textarea'); a.value = t; (document.querySelector('dialog[open]') ?? document.body).append(a); a.select(); const ok = document.execCommand('copy'); a.remove()
    if (!ok) throw new Error('Não foi possível copiar. Selecione o texto e copie.')
  }
}
/** Conversa no WhatsApp com o texto pronto. Quem envia é a pessoa. */
export const zap = (t: string, fone?: string | null) => { const n = (fone ?? '').replace(/\D/g, ''); return `https://wa.me/${n.length >= 10 ? (n.length <= 11 ? '55' : '') + n : ''}?text=${encodeURIComponent(t)}` }

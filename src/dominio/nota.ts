import type { NotaFiscal } from './tipos'

/** O que dá para saber do arquivo XML de uma nota: NF-e, NFC-e, CT-e e as de serviço (nacional e das prefeituras). */
export interface LidaDoXml { numero: string | null; chave: string | null; valor: number | null; emitente: string | null }
const campo = (x: string, ...nomes: string[]) => { for (const n of nomes) { const m = x.match(new RegExp(`<(?:\\w+:)?${n}(?:\\s[^>]*)?>\\s*([^<]+?)\\s*</`)); if (m) return m[1] } return null }
const claro = (s: string | null) => s && s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
/** Nulo quando o arquivo não parece nota fiscal. */
export function lerXml(x: string): LidaDoXml | null {
  const chave = x.match(/Id="(?:NFe|CTe)(\d{44})"/)?.[1] ?? campo(x, 'chNFe', 'chCTe')?.match(/^\d{44}$/)?.[0] ?? null
  const numero = campo(x, 'nNF', 'nCT', 'nNFSe', 'NumeroNfse', 'NumeroNFe', 'Numero'), v = Number(campo(x, 'vNF', 'vTPrest', 'vLiq', 'ValorLiquidoNfse', 'ValorServicos', 'vServ'))
  const valor = v > 0 ? Math.round(v * 100) / 100 : null
  if (!chave && !(numero && valor)) return null
  const emit = x.match(/<(?:\w+:)?(emit|prest|PrestadorServico|Prestador)(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?\1>/)?.[2]
  return { chave, numero: numero?.slice(0, 60) ?? null, valor, emitente: claro(emit ? campo(emit, 'xNome', 'RazaoSocial') : null) }
}
export const NOTA_MAX = 10 * 1048576
/** Pelo nome e pelo tipo que o aparelho informa. Nulo: não é foto, PDF nem XML. */
export const tipoArquivo = (nome: string, mime: string): NotaFiscal['tipo'] | null => /\.pdf$/i.test(nome) || mime === 'application/pdf' ? 'pdf' : /\.xml$/i.test(nome) || /^(application|text)\/xml$/.test(mime) ? 'xml' : /^image\//.test(mime) || /\.(jpe?g|png|webp|heic)$/i.test(nome) ? 'imagem' : null
export const MIME: Record<NotaFiscal['tipo'], [string, string]> = { imagem: ['jpg', 'image/jpeg'], pdf: ['pdf', 'application/pdf'], xml: ['xml', 'application/xml'] }

/** De qual gasto é a nota, pelo id usado nas telas: 'obra:…' é de máquina, 'compra:…' é diesel do depósito. 'multa:…' é a notificação de uma multa. */
export function alvoDaNota(id: string): Pick<NotaFiscal, 'lancamento_id' | 'obra_gasto_id' | 'movimento_id' | 'multa_id'> {
  const n = { lancamento_id: null, obra_gasto_id: null, movimento_id: null, multa_id: null }
  return id.startsWith('multa:') ? { ...n, multa_id: id.slice(6) } : id.startsWith('obra:') ? { ...n, obra_gasto_id: id.slice(5) } : id.startsWith('compra:') ? { ...n, movimento_id: id.slice(7) } : { ...n, lancamento_id: id }
}
export const notasDe = (notas: NotaFiscal[], id: string) => { const a = alvoDaNota(id); return notas.filter(n => n.lancamento_id === a.lancamento_id && n.obra_gasto_id === a.obra_gasto_id && n.movimento_id === a.movimento_id && (n.multa_id ?? null) === a.multa_id) }
/** O valor da nota não bate com o do gasto. Uma parcela é menor que a nota inteira: aí não é erro. */
export const difere = (n: Pick<LidaDoXml, 'valor'>, valor: number, parcela = false) => n.valor != null && valor > 0 && Math.abs(n.valor - valor) >= .01 && !(parcela && n.valor > valor)

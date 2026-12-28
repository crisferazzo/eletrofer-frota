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

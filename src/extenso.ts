/* Valor em reais por extenso, como pede a nota promissória. */
const UN = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove']
const DEZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'], CEM = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos']
const ate999 = (n: number): string => n === 100 ? 'cem' : [CEM[Math.floor(n / 100)], n % 100 < 20 ? UN[n % 100] : [DEZ[Math.floor(n % 100 / 10)], UN[n % 10]].filter(Boolean).join(' e ')].filter(Boolean).join(' e ')
/** Até 999.999.999. */
export function numero(n: number): string {
  if (!n) return 'zero'
  const mi = Math.floor(n / 1e6), mil = Math.floor(n / 1000) % 1000, r = n % 1000
  const p = [mi && `${ate999(mi)} ${mi === 1 ? 'milhão' : 'milhões'}`, mil && (mil === 1 ? 'mil' : `${ate999(mil)} mil`), r && ate999(r)].filter(Boolean) as string[]
  // "e" antes da última parte quando ela é redonda ou menor que cem: mil e duzentos, mil e cinco
  const ult = r || mil, liga = p.length > 1 && (ult < 100 || ult % 100 === 0) ? ' e ' : p.length > 2 ? ', ' : ' '
  return p.length === 3 ? `${p[0]}, ${p[1]}${liga === ', ' ? ' ' : liga}${p[2]}` : p.join(liga)
}
export function reais(v: number): string {
  const c = Math.round(v * 100), r = Math.floor(c / 100), ct = c % 100
  const a = r && `${numero(r)} ${r >= 1e6 && r % 1e6 === 0 ? 'de ' : ''}${r === 1 ? 'real' : 'reais'}`, b = ct && `${numero(ct)} ${ct === 1 ? 'centavo' : 'centavos'}`
  return [a, b].filter(Boolean).join(' e ') || 'zero reais'
}

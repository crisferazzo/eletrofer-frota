/**
 * Piso mínimo de frete da ANTT. Tabela A (caminhão com o próprio implemento, carga lotação) da Resolução 5.867/2020,
 * coeficientes da Portaria SUROC 22, de 28/09/2026, lidos no ANTTlegis. Conta: distância x CCD + CC.
 * Pedágio, lucro e tributos ficam fora do piso (art. 3º, § 1º); o pedágio é somado à parte (§ 3º).
 * A ANTT muda a tabela quando o diesel varia mais de 5%: atualizar aqui e em PISO_DESDE.
 */
export const PISO_ATO = 'Portaria SUROC 22/2026', PISO_DESDE = '2026-09-30'
export const PISO_LINK = 'https://anttlegis.antt.gov.br/action/ActionDatalegis.php?acao=abrirTextoAto&tipo=POR&numeroAto=00000022&seqAto=000&valorAno=2026&orgao=SUROC%2FANTT%2FMT&cod_modulo=623&cod_menu=9230'
const EIXOS = [2, 3, 4, 5, 6, 7, 9], N = null
export const CARGAS_ANTT = {
  geral: ['Carga geral', [4.0738, 5.2177, 5.9180, 6.8284, 7.5347, 8.2727, 9.4114], [451.84, 541.86, 588.86, 657.56, 671.93, 831.66, 903.32]],
  neogranel: ['Neogranel (chapas, tubos, bobinas, máquinas)', [3.6743, 5.2162, 5.9453, 6.8284, 7.5347, 8.2727, 9.4114], [451.84, 541.44, 596.35, 657.56, 671.93, 831.66, 903.32]],
  granel_solido: ['Granel sólido', [4.1056, 5.2555, 5.9476, 6.8548, 7.5641, 8.2316, 9.4318], [460.59, 552.24, 597.00, 664.83, 680.01, 820.34, 908.91]],
  granel_liquido: ['Granel líquido', [4.1796, 5.3511, 6.1019, 7.0226, 7.7372, 8.3700, 9.5909], [471.98, 569.57, 621.52, 693.08, 709.72, 840.50, 934.76]],
  frigorificada: ['Frigorificada ou aquecida', [4.8234, 6.1659, 7.0345, 8.0623, 8.8911, 9.8134, 11.1479], [520.07, 623.27, 686.63, 757.98, 772.35, 982.76, 1067.06]],
  conteiner: ['Contêiner', [N, 5.2282, 5.8755, 6.7910, 7.4986, 8.2292, 9.3486], [N, 544.75, 577.15, 647.29, 662.01, 819.69, 886.05]],
  pressurizada: ['Granel pressurizada', [N, N, N, 7.1929, 7.9452, N, 9.9531], [N, N, N, 757.81, 784.82, N, 1052.26]],
  perigosa_geral: ['Perigosa, carga geral', [4.4482, 5.6021, 6.3392, 7.2495, 7.9558, 8.7121, 9.8588], [549.81, 642.55, 694.66, 763.36, 777.73, 942.48, 1016.33]],
  perigosa_solido: ['Perigosa, granel sólido', [4.8756, 6.0354, 6.7644, 7.6715, 8.3808, 9.0666, 10.2747], [608.79, 703.16, 753.03, 820.86, 836.04, 981.39, 1072.15]],
  perigosa_liquido: ['Perigosa, granel líquido', [4.9621, 6.1436, 6.8986, 7.8193, 8.5339, 9.1849, 10.4138], [632.58, 732.90, 789.96, 861.51, 878.16, 1013.95, 1110.41]],
  perigosa_fria: ['Perigosa, frigorificada', [5.4315, 6.7869, 7.6718, 8.6996, 9.5284, 10.4745, 11.8192], [630.88, 737.63, 807.63, 878.98, 893.35, 1110.28, 1197.43]],
  perigosa_conteiner: ['Perigosa, contêiner', [N, 5.6126, 6.2966, 7.2121, 7.9198, 8.6686, 9.7960], [N, 645.45, 682.95, 753.10, 767.81, 930.51, 999.06]],
} as const satisfies Record<string, readonly [string, readonly (number | null)[], readonly (number | null)[]]>
export type CargaAntt = keyof typeof CARGAS_ANTT

/** Sem coluna para o número de eixos: vale a imediatamente inferior ou, se não houver, a superior (art. 5º, § 5º). Nulo se faltam dados. */
export function pisoAntt(km: number, eixos: number, carga: CargaAntt): { valor: number; ccd: number; cc: number; eixos: number } | null {
  if (!(km > 0) || !(eixos >= 1)) return null
  const [, ccd, cc] = CARGAS_ANTT[carga], tem = EIXOS.map((e, i) => ({ e, i })).filter(x => ccd[x.i] != null)
  const x = tem.filter(y => y.e <= eixos).at(-1) ?? tem[0]
  return { valor: Math.round((km * ccd[x.i]! + cc[x.i]!) * 100) / 100, ccd: ccd[x.i]!, cc: cc[x.i]!, eixos: x.e }
}

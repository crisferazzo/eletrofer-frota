import { maisDias } from './analise'

export interface Proposta { cliente: string; origem: string; destino: string; carga: string; saida: string; dias: number; frete: number; vale: number; pedagioIncluso: boolean; forma: string; prazo: number | null; validade: number; obs: string; de: string }
const f = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }), rs = (n: number) => f.format(n).replace(/\s/g, ' ')
const BR = '\n' // linha em branco
const br = (s: string) => s.split('-').reverse().join('/')

/** Texto para mandar ao cliente. Só leva o que ele pode ver: nunca custo, margem ou frete mínimo. */
export function textoProposta(p: Proposta, hoje: string): string {
  const l = [
    `Olá${p.cliente ? `, ${p.cliente}` : ''}! Segue nossa proposta de frete:`, BR,
    `Trajeto: ${p.origem} a ${p.destino}`, p.carga.trim() && `Carga: ${p.carga}`, p.saida && `Saída: ${br(p.saida)}`,
    `Frete: ${rs(p.frete)}`,
    p.vale > 0 ? `Vale-pedágio: ${rs(p.vale)}, pago à parte pelo contratante` : p.pedagioIncluso && 'Pedágio incluso no valor',
    (p.forma || p.prazo != null) && `Pagamento: ${[p.forma.toLowerCase(), p.prazo == null ? '' : p.prazo ? `${p.prazo} dias após a entrega` : 'na entrega'].filter(Boolean).join(', ')}`,
    p.obs.trim(), BR, `Proposta válida até ${br(maisDias(hoje, p.validade))}.`, p.de]
  return l.filter(Boolean).map(x => x === BR ? '' : x).join('\n')
}
/** Parte do pedágio que é da ida, na proporção dos km. É a que o contratante cobre com o vale-pedágio. */
export const pedagioDaIda = (total: number, km: number, vazio: number) => km + vazio > 0 ? Math.round(total * km / (km + vazio) * 100) / 100 : 0

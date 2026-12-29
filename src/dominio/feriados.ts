import { maisDias } from './analise'
import type { Feriado } from './tipos'

/** Domingo de Páscoa (Meeus). Carnaval, Sexta-feira Santa e Corpus Christi são contados a partir dele. */
export function pascoa(ano: number): string {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114
  return `${ano}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String(n % 31 + 1).padStart(2, '0')}`
}
const FIXOS: [string, string][] = [['01-01', 'Confraternização Universal'], ['04-21', 'Tiradentes'], ['05-01', 'Dia do Trabalho'], ['09-07', 'Independência'], ['10-12', 'Nossa Senhora Aparecida'], ['11-02', 'Finados'], ['11-15', 'Proclamação da República'], ['11-20', 'Consciência Negra'], ['12-25', 'Natal']]
/** Feriados nacionais e os dias em que os bancos não abrem no país todo (Carnaval e Corpus Christi). */
export function nacionais(ano: number): { data: string; nome: string }[] {
  const p = pascoa(ano), m = (n: number, nome: string) => ({ data: maisDias(p, n), nome })
  return [...FIXOS.map(([d, nome]) => ({ data: `${ano}-${d}`, nome })), m(-48, 'Carnaval'), m(-47, 'Carnaval'), m(-2, 'Sexta-feira Santa'), m(60, 'Corpus Christi')].sort((a, b) => a.data.localeCompare(b.data))
}
/** Por que o dia não é útil: o nome do feriado, "sábado" ou "domingo". Nulo em dia útil. */
export function fechado(data: string, fs: Feriado[]): string | null {
  const f = fs.find(x => x.data === data || (x.anual && x.data.slice(5) === data.slice(5))) ?? nacionais(Number(data.slice(0, 4))).find(x => x.data === data)
  return f?.nome ?? ({ 0: 'domingo', 6: 'sábado' } as Record<number, string>)[new Date(data + 'T12:00:00Z').getUTCDay()] ?? null
}
export interface Folga { data: string; motivo: string }
/** Os dias não úteis logo depois desta data, até a véspera do próximo dia útil. */
export function folgas(hoje: string, fs: Feriado[]): Folga[] {
  const r: Folga[] = []
  for (let x = maisDias(hoje, 1), m = fechado(x, fs); m && r.length < 30; x = maisDias(x, 1), m = fechado(x, fs)) r.push({ data: x, motivo: m })
  return r
}

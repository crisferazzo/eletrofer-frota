import { voltaDe } from './atendimento'
import { pedagioPorEixo } from './rota'
import type { Caminhao, Dados, OpcaoRota, Viagem } from './tipos'

/* Motorista e caminhão. O cadastro diz só quem costuma dirigir: em cada viagem a pessoa escolhe o par. */
export const habitual = (d: Pick<Dados, 'atribuicoes'>, caminhao?: string) => d.atribuicoes.find(a => a.caminhao_id === caminhao && !a.fim)?.motorista_id
export const caminhoesDe = (d: Pick<Dados, 'atribuicoes' | 'caminhoes'>, motorista?: string | null): Caminhao[] => !motorista ? [] : d.caminhoes.filter(c => c.ativo && habitual(d, c.id) === motorista)
/** Do motorista que está no app: o da viagem em andamento ou, sem ela, os das próximas viagens e os que ele costuma dirigir. O primeiro é o mais provável. */
export function meusCaminhoes(d: Dados, motorista: string | null): Caminhao[] {
  const acha = (id: string) => d.caminhoes.find(c => c.id === id), minhas = d.viagens.filter(v => v.motorista_id === motorista), atual = minhas.find(v => v.status === 'em_andamento')
  if (atual) return [acha(atual.caminhao_id)].filter(c => !!c)
  const prox = minhas.filter(v => v.status === 'planejada').sort((a, b) => a.data_saida.localeCompare(b.data_saida)).map(v => acha(v.caminhao_id))
  return [...new Set([...prox, ...caminhoesDe(d, motorista)])].filter(c => !!c)
}

export interface Choque { quem: 'motorista' | 'caminhao'; v: Viagem; volta: string }
/** Outras viagens abertas do mesmo motorista ou caminhão nos mesmos dias. */
export function choques(d: Pick<Dados, 'viagens'>, x: { id?: string; caminhao: string; motorista: string; saida: string; dias: number }, hoje: string): Choque[] {
  if (!x.saida || !(x.dias >= 1)) return []
  const fim = voltaDe({ data_saida: x.saida, dias_previstos: Math.round(x.dias) } as Viagem)
  return d.viagens.filter(v => v.id !== x.id && (v.status === 'planejada' || v.status === 'em_andamento') && (v.motorista_id === x.motorista || v.caminhao_id === x.caminhao)).map(v => {
    const p = voltaDe(v), volta = v.status === 'em_andamento' && p < hoje ? hoje : p // atrasada: ainda está na rua
    return { quem: v.motorista_id === x.motorista ? 'motorista' as const : 'caminhao' as const, v, volta }
  }).filter(c => c.v.data_saida <= fim && c.volta >= x.saida)
}

/** Pedágio previsto de ida e volta. Ninguém digita: vem da rota calculada, da própria viagem ou do que a frota já pagou no caminho. 0 = ainda não se sabe. */
export function pedagioDaViagem(d: Dados, x: { cam: Caminhao; origem: string; destino: string; km: number; vazio: number; rota?: OpcaoRota | null; v?: Viagem }): number {
  const pernas = x.vazio >= x.km * .6 ? 2 : 1, igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
  if (x.rota?.pedagio != null) return Math.round(x.rota.pedagio * pernas)
  if (x.v && x.v.caminhao_id === x.cam.id && igual(x.v.origem, x.origem) && igual(x.v.destino, x.destino)) return x.v.pedagio_previsto
  return Math.round((pedagioPorEixo(d, x.origem, x.destino)?.valor ?? 0) * x.cam.eixos * pernas)
}

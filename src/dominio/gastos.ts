import type { TipoLancamento } from './tipos'

/** Todo gasto que se lança, na ordem em que aparece. Os seis últimos antes de "outros" são despesas da viagem, como o pedágio. */
export const TIPOS: [TipoLancamento, string][] = [['combustivel', 'Abastecimento'], ['pedagio', 'Pedágio'], ['mecanica', 'Mecânica'], ['pneus', 'Pneus'], ['arla', 'ARLA 32'], ['alimentacao', 'Alimentação'], ['estacionamento', 'Estacionamento'], ['descarga', 'Descarga'], ['triagem', 'Triagem'], ['limpeza', 'Limpeza'], ['outros', 'Outro gasto']]
export const nomeTipo = (t: string) => TIPOS.find(x => x[0] === t)?.[1] ?? 'Gasto'
/** Entram na conta da viagem pelo valor lançado, no grupo "Pedágio e despesas". */
export const DESPESAS: TipoLancamento[] = ['arla', 'alimentacao', 'estacionamento', 'descarga', 'triagem', 'limpeza', 'outros']

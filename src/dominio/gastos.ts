import { FORMAS_GASTO, type FormaGasto, type TipoLancamento } from './tipos'

/** Todo gasto que se lança, na ordem em que aparece. Os seis últimos antes de "outros" são despesas da viagem, como o pedágio. */
export const TIPOS: [TipoLancamento, string][] = [['combustivel', 'Abastecimento'], ['pedagio', 'Pedágio'], ['mecanica', 'Mecânica'], ['pneus', 'Pneus'], ['arla', 'ARLA 32'], ['alimentacao', 'Alimentação'], ['estacionamento', 'Estacionamento'], ['descarga', 'Descarga'], ['triagem', 'Triagem'], ['limpeza', 'Limpeza'], ['outros', 'Outro gasto']]
/** Só o escritório lança. Seguro e IPVA já pesam nas viagens pelo valor anual do cadastro: não entram de novo no custo. */
export const TIPOS_ESCRITORIO: [TipoLancamento, string][] = [['seguro', 'Seguro'], ['ipva', 'IPVA e licenciamento'], ['multa', 'Multa']]
export const TODOS_TIPOS = [...TIPOS.slice(0, -1), ...TIPOS_ESCRITORIO, ...TIPOS.slice(-1)]
export const nomeTipo = (t: string) => TODOS_TIPOS.find(x => x[0] === t)?.[1] ?? 'Gasto'
/** Entram na conta da viagem pelo valor lançado, no grupo "Pedágio e despesas". */
export const DESPESAS: TipoLancamento[] = ['arla', 'alimentacao', 'estacionamento', 'descarga', 'triagem', 'limpeza', 'multa', 'outros']
export const nomeFormaGasto = (f?: FormaGasto | null) => FORMAS_GASTO.find(x => x[0] === f)?.[1]

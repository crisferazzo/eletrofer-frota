import type { Acesso, Adiantamento, Caminhao, CaminhaoCustos, Dados, Financiamento, Frete, Lancamento, Motorista, MotoristaCustos, Oficina, OpcaoRota, PainelId, Papel, Parametros, Prestador, Servico, Sessao, Viagem } from '../dominio/tipos'
import type { EstadoPush } from './aparelho'

export interface Api {
  demo: boolean
  sessao(): Promise<Sessao | 'sem_acesso' | null>
  aoMudarSessao(f: () => void): () => void
  entrarGoogle(): Promise<void>
  enviarCodigo(email: string): Promise<void>
  validarCodigo(email: string, codigo: string): Promise<void>
  entrarDemo?(papel: Papel): Promise<void>
  sair(): Promise<void>
  carregar(s: Sessao): Promise<Dados>
  salvarMotorista(m: Motorista, c: MotoristaCustos, email: string): Promise<void>
  salvarCaminhao(c: Caminhao, k: CaminhaoCustos, f: Financiamento | null): Promise<void>
  atribuir(caminhao: string, motorista: string | null): Promise<void>
  /** A lista substitui os fretes da viagem. */
  salvarViagem(v: Viagem, fretes: Frete[]): Promise<void>
  mostrarFrete(id: string, visivel: boolean): Promise<void>
  salvarAdiantamento(a: Adiantamento): Promise<void>
  excluirAdiantamento(id: string): Promise<void>
  salvarParametros(p: Parametros): Promise<void>
  salvarAcesso(a: Acesso): Promise<void>
  salvarPaineis(email: string, p: PainelId[]): Promise<void>
  salvarPrestador(p: Prestador): Promise<void>
  salvarServico(s: Servico): Promise<void>
  /** Estas quatro funcionam sem sinal: entram na fila do aparelho e seguem quando a internet volta. */
  lancar(l: Lancamento, foto: Blob | null, oficina?: Oficina): Promise<void>
  iniciarViagem(id: string, km: number): Promise<void>
  concluirViagem(id: string, km: number): Promise<void>
  sincronizar(): Promise<number>
  excluirLancamento(id: string): Promise<void>
  estadoAvisos(): Promise<EstadoPush>
  /** Chamar só por um toque: pede a permissão do aparelho. */
  ligarAvisos(chave: string | null): Promise<void>
  desligarAvisos(): Promise<void>
  /** A cada abertura: o endereço do aparelho muda de tempos em tempos. */
  renovarAvisos(chave: string): Promise<void>
  lerAvisos(): Promise<void>
  silenciarAvisos(grupos: string[]): Promise<void>
  linkComprovante(caminho: string): Promise<string | null>
  rotas(origem: string, destino: string, c: Caminhao): Promise<OpcaoRota[]>
}
export const DEMO = import.meta.env.VITE_DEMO === '1'
export const hoje = () => new Date().toLocaleDateString('sv-SE') // AAAA-MM-DD no fuso do aparelho
export const vazio = (): Dados => ({ motoristas: [], motoristaCustos: [], caminhoes: [], caminhaoCustos: [], financiamentos: [], atribuicoes: [], viagens: [], fretes: [], cargas: [], adiantamentos: [], lancamentos: [], acessos: [], prestadores: [], servicos: [], oficina: [], avisos: [], avisosOff: [], chavePush: null, parametros: { dias_operacao_ano: 264, preco_diesel: 6, margem_alvo_pct: 15 } })

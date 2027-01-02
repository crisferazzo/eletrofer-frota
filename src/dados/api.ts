import type { Multa, Feriado, NotaFiscal, PlanoOleo, CompraDiesel, Conferencia, Deposito, FiltroAuditoria, MovimentoDeposito, Registro, Acesso, AcertoFechado, Assinatura, Adiantamento, Cliente, Documento, Empresa, FormaPagamento, Caminhao, CaminhaoCustos, Dados, Financiamento, Frete, GastoObra, HorasMaquina, Lancamento, Maquina, Medicao, Motorista, Obra, ObraItem, MotoristaCustos, Oficina, ConsultaRota, PainelId, Papel, Pessoa, Parametros, Posto, PostoNovo, Prestador, PropostaSalva, Rascunho, RotaViagem, Servico, Sessao, Viagem } from '../dominio/tipos'
import type { Ponto, Transito } from '../dominio/rota'
import type { EstadoPush } from './aparelho'

export interface Api {
  demo: boolean
  sessao(): Promise<Sessao | 'sem_acesso' | null>
  aoMudarSessao(f: () => void): () => void
  entrarGoogle(): Promise<void>
  enviarCodigo(email: string): Promise<void>
  validarCodigo(email: string, codigo: string): Promise<void>
  entrarDemo?(papel: Papel | 'operador'): Promise<void>
  sair(): Promise<void>
  carregar(s: Sessao): Promise<Dados>
  /** entra: se o motorista pode usar o app. Sem c, quem salva não vê custos. */
  salvarMotorista(m: Motorista, c: MotoristaCustos | null, email: string, entra: boolean): Promise<void>
  /** Nome e foto de quem trabalha no escritório. Vazio se não der para saber agora. */
  equipe(): Promise<Pessoa[]>
  /** reservaHora nula: quem salva não vê custos. */
  salvarMaquina(m: Maquina, valorHora: number, reservaHora: number | null): Promise<void>
  /** A lista substitui as máquinas da obra. */
  salvarObra(o: Obra, itens: ObraItem[]): Promise<void>
  /** O escritório inclui, corrige ou apaga um dia por aqui. */
  salvarDia(h: HorasMaquina): Promise<void>
  excluirDia(id: string): Promise<void>
  /** Estas três funcionam sem sinal, como os gastos da viagem. */
  comecarDia(h: HorasMaquina, foto: Blob | null): Promise<void>
  encerrarDia(h: HorasMaquina, foto: Blob | null): Promise<void>
  /** Uma assinatura para todos os dias conferidos. Funciona sem sinal, como o dia. */
  assinarDias(as: Assinatura[], selfie: Blob): Promise<void>
  /** Preenche o que falta no cadastro. O que já existe não muda. */
  completarCliente(id: string, documento: string, telefone: string | null): Promise<void>
  lancarObra(g: GastoObra, foto: Blob | null): Promise<void>
  excluirGastoObra(id: string): Promise<void>
  /** Só o administrador: lança e corrige gasto de máquina, com ou sem obra, à vista ou a prazo. */
  salvarGastoObra(g: GastoObra): Promise<void>
  /** Nota fiscal de um gasto: foto, PDF ou XML. Só o administrador. */
  anexarNota(n: NotaFiscal, arquivo: Blob): Promise<void>
  excluirNota(n: NotaFiscal): Promise<void>
  linkNota(n: NotaFiscal): Promise<string | null>
  salvarMulta(m: Multa): Promise<void>
  /** Só sem conta ligada. Apaga também os arquivos. */
  excluirMulta(id: string): Promise<void>
  /** A cobrança chegou: cria a conta, já ligada à multa. l: id novo, valor, vencimento (nulo: já foi paga) e forma. */
  cobrarMulta(multa: string, l: Pick<Lancamento, 'id' | 'valor' | 'vencimento' | 'forma' | 'dados_pagamento'>): Promise<void>
  salvarFeriado(f: Feriado): Promise<void>
  excluirFeriado(id: string): Promise<void>
  /** Sem k, quem salva não vê custos: ficam como estão. */
  salvarCaminhao(c: Caminhao, k: CaminhaoCustos | null, f: Financiamento | null, docs: Documento[]): Promise<void>
  atribuir(caminhao: string, motorista: string | null): Promise<void>
  /** A lista substitui os fretes da viagem. O que já foi recebido não muda por aqui. */
  salvarViagem(v: Viagem, fretes: Frete[], rota?: RotaViagem): Promise<void>
  mostrarFrete(id: string, visivel: boolean): Promise<void>
  /** De quanto em quanto troca cada óleo e a última troca anterior ao app. */
  salvarOleo(tipo: 'caminhao' | 'maquina', id: string, oleo: PlanoOleo): Promise<void>
  salvarDeposito(x: Deposito): Promise<void>
  /** Funciona sem sinal. A que viagem ou obra pertence quem diz é o servidor. */
  abastecerDeposito(m: MovimentoDeposito, foto: Blob | null): Promise<void>
  receberDiesel(m: MovimentoDeposito, compra: CompraDiesel | null): Promise<void>
  /** Só o administrador: ajuste de saldo, correção e exclusão. */
  salvarMovimento(m: MovimentoDeposito): Promise<void>
  excluirMovimento(id: string): Promise<void>
  salvarCompra(c: CompraDiesel): Promise<void>
  /** Do mais novo para o mais antigo, 60 por vez. */
  auditoria(f: FiltroAuditoria): Promise<Registro[]>
  conferirAuditoria(de: number): Promise<Conferencia>
  /** O selo em uma posição ou, sem ela, o último. */
  seloAuditoria(n?: number): Promise<{ n: number; selo: string } | null>
  salvarAdiantamento(a: Adiantamento): Promise<void>
  excluirAdiantamento(id: string): Promise<void>
  salvarCliente(c: Cliente): Promise<void>
  /** Total que já entrou deste frete, e quando. Zero desfaz. */
  /** Cobra os dias indicados e trava cada um deles. */
  fecharMedicao(m: Medicao, dias: string[]): Promise<void>
  /** Só a última da obra, e sem recebimento. */
  reabrirMedicao(id: string): Promise<void>
  receberMedicao(id: string, recebido: number, em: string | null): Promise<void>
  salvarProposta(p: Omit<PropostaSalva, 'viagem_id' | 'criada_em'>): Promise<void>
  excluirProposta(id: string): Promise<void>
  /** Marca a proposta como fechada. */
  propostaViagem(id: string, viagem_id: string): Promise<void>
  salvarRascunho(r: Rascunho): Promise<void>
  excluirRascunho(id: string): Promise<void>
  receberFrete(id: string, recebido: number, em: string | null): Promise<void>
  /** em nulo volta a ficar em aberto. id como em pagar.ts: 'compra:…', 'obra:…' ou o do lançamento. */
  pagarConta(id: string, em: string | null): Promise<void>
  conferirGasto(id: string): Promise<void>
  corrigirLancamento(l: Lancamento): Promise<void>
  /** Liga a uma máquina um gasto lançado sem caminhão nem máquina. */
  ligarMaquina(id: string, maquina: string): Promise<void>
  fecharAcerto(a: AcertoFechado): Promise<void>
  reabrirAcerto(viagem: string): Promise<void>
  pagarAcerto(viagem: string, em: string | null, forma: FormaPagamento | null): Promise<void>
  responderAcerto(viagem: string, concorda: boolean, motivo?: string): Promise<void>
  salvarSaldo(valor: number | null): Promise<void>
  marcarGuia(): Promise<void>
  salvarEmpresa(e: Empresa): Promise<void>
  salvarParametros(p: Parametros): Promise<void>
  salvarAcesso(a: Acesso): Promise<void>
  salvarPaineis(email: string, p: PainelId[]): Promise<void>
  salvarPrestador(p: Prestador): Promise<void>
  salvarServico(s: Servico): Promise<void>
  /** Estas quatro funcionam sem sinal: entram na fila do aparelho e seguem quando a internet volta. */
  lancar(l: Lancamento, foto: Blob | null, junto?: { oficina?: Oficina; posto?: PostoNovo }): Promise<void>
  iniciarViagem(id: string, km: number): Promise<void>
  concluirViagem(id: string, km: number): Promise<void>
  sincronizar(): Promise<number>
  /** Os recusados pelo servidor: tentar de novo (todos, sem id) ou apagar do aparelho. */
  reenviar(id?: string): Promise<void>
  descartar(id: string): Promise<void>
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
  rotas(origem: string, destino: string, c: Caminhao): Promise<ConsultaRota>
  salvarPosto(p: Posto): Promise<void>
  /** O que o motorista leu no marcador. */
  informarTanque(caminhao: string, km: number, litros: number): Promise<void>
  escolherRota(r: RotaViagem): Promise<void>
  /** null: os alertas não foram ligados neste app. A resposta não pode ser guardada. */
  transito(linha: string, pos: Ponto | null, caminhao: string): Promise<Transito | null>
}
/** Aviso para a tela: um registro da fila acabou de ser recusado. */
export const RECUSOU = 'frota:recusou'
export const DEMO = import.meta.env.VITE_DEMO === '1'
export const hoje = () => new Date().toLocaleDateString('sv-SE') // AAAA-MM-DD no fuso do aparelho
export const vazio = (): Dados => ({ notas: [], feriados: [], multas: [], depositos: [], movimentos: [], compras: [], trocas: [], gastosDe: [], maquinas: [], maquinaValores: [], obras: [], obraItens: [], obraHoras: [], obraGastos: [], maquinaCustos: [], medicoes: [], obraAssinaturas: [], rascunhos: [], propostas: [], motoristas: [], motoristaCustos: [], caminhoes: [], caminhaoCustos: [], financiamentos: [], atribuicoes: [], viagens: [], fretes: [], cargas: [], adiantamentos: [], lancamentos: [], acessos: [], prestadores: [], servicos: [], oficina: [], clientes: [], rotas: [], postos: [], documentos: [], acertos: [], avisos: [], avisosOff: [], chavePush: null, guiaVisto: true, parametros: { dias_operacao_ano: 264, preco_diesel: 6, margem_alvo_pct: 15, alerta_pagar: '07:30' } })

import type { Cabine, Carroceria } from './veiculo'
export type Papel = 'admin' | 'atendimento' | 'motorista'
export const PAPEIS: Record<Papel, string> = { admin: 'Administrador', atendimento: 'Atendimento', motorista: 'Motorista' }
export type StatusViagem = 'planejada' | 'em_andamento' | 'concluida' | 'cancelada'
export type TipoLancamento = 'combustivel' | 'pedagio' | 'mecanica' | 'pneus' | 'arla' | 'alimentacao' | 'estacionamento' | 'descarga' | 'triagem' | 'limpeza' | 'seguro' | 'ipva' | 'multa' | 'outros'
/** Qual óleo foi trocado. */
export type Oleo = 'motor' | 'caixa' | 'diferencial'
/** De quanto em quanto troca (km no caminhão, horas na máquina) e a última troca anterior ao app. */
export type PlanoOleo = Partial<Record<Oleo, { cada?: number | null; ultima?: number | null; em?: string | null }>>
/** Uma troca registrada, sem valor. marca: km ou horímetro. */
export interface TrocaOleo { id: string; caminhao_id?: string | null; maquina_id?: string | null; oleos: Oleo[]; data: string; marca: number | null }
/** Tanque próprio da empresa. saldo_inicial e bomba_inicial: o que foi medido em saldo_em; só conta o que veio depois. */
export interface Deposito { id: string; nome: string; produto: 's10' | 's500'; capacidade: number | null; minimo_litros: number; saldo_inicial: number | null; bomba_inicial: number | null; saldo_em: string | null; ativo: boolean }
/** bomba: o número embaixo da bomba depois de abastecer. Não volta a zero. */
export interface MovimentoDeposito { id: string; deposito_id: string; tipo: 'entrada' | 'saida' | 'ajuste'; em: string; litros: number; caminhao_id: string | null; maquina_id: string | null; obra_maquina_id?: string | null; motorista_id: string | null; viagem_id?: string | null; km: number | null; horimetro: number | null; tanque_cheio: boolean; bomba: number | null; foto: string | null; fornecedor?: string | null; nota?: string | null; obs?: string | null; criado_por?: string | null; criado_em?: string; pendente?: boolean }
export interface CompraDiesel extends Pagamento { movimento_id: string; valor: number; vencimento: string | null; pago_em: string | null }
/** Como um gasto é pago. Diferente da forma de receber frete: aqui há boleto, cartão e tag, e não há carta-frete. */
export const FORMAS_GASTO = [['boleto', 'Boleto'], ['pix', 'PIX'], ['cheque', 'Cheque'], ['transferencia', 'Transferência'], ['dinheiro', 'Dinheiro'], ['cartao', 'Cartão'], ['tag', 'Tag de pedágio']] as const
export type FormaGasto = (typeof FORMAS_GASTO)[number][0]
/** forma nula: lançado antes de o app perguntar. dados_pagamento: linha do boleto, número do cheque ou chave PIX. */
export interface Pagamento { forma?: FormaGasto | null; dados_pagamento?: string | null }
/** Arquivo da nota fiscal de um gasto, de um gasto de máquina ou de uma compra de diesel. numero, chave e valor vêm do XML. */
export interface NotaFiscal { id: string; lancamento_id: string | null; obra_gasto_id: string | null; movimento_id: string | null; multa_id?: string | null; arquivo: string; nome: string; tipo: 'imagem' | 'pdf' | 'xml'; numero: string | null; chave: string | null; valor: number | null; criado_em?: string }
/** Da notificação à cobrança. valor: sem desconto. indicacao e defesa: feita, ou o administrador decidiu não fazer. lancamento_id: a conta, quando a cobrança chega. */
export interface Multa { id: string; caminhao_id: string; motorista_id: string | null; viagem_id: string | null; tipo: 'transito' | 'nic' | 'transporte'; auto: string | null; orgao: string | null; descricao: string; data: string; hora: string | null; local: string | null; valor: number | null; expedida_em: string | null; indicar_ate: string | null; defesa_ate: string | null; indicacao: 'feita' | 'dispensada' | null; defesa: 'feita' | 'dispensada' | null; cancelada_em: string | null; lancamento_id: string | null; obs: string | null; criado_em?: string }
/** Feriado da cidade, do estado ou outro dia sem expediente. Os nacionais o app calcula (ver feriados.ts). */
export interface Feriado { id: string; data: string; nome: string; anual: boolean }
/** O que o atendimento sabe dos gastos: quantos e quando foi o último. */
export interface GastosDaViagem { viagem_id: string; n: number; ultimo: string | null }
/** Uma linha do registro de auditoria. */
export interface Registro { id: number; em: string; quem: string | null; nome: string | null; papel: string | null; origem: string; tabela: string; operacao: 'incluiu' | 'alterou' | 'apagou' | 'entrou'; chave: string | null; antes: Record<string, unknown> | null; depois: Record<string, unknown> | null; n: number | null }
export interface FiltroAuditoria { antes?: number; quem?: string; tabela?: string; de?: string; ate?: string }
export interface Conferencia { ate: number; selo: string; total: number; quebra: number | null; soltos: number; desligadas: string[] }

export interface Motorista { id: string; nome: string; telefone: string | null; cnh_categoria: string | null; cnh_validade: string | null; toxicologico_validade?: string | null; ativo: boolean
  /** Dirige caminhão, opera máquina ou os dois. Sem valor, só dirige. */
  dirige?: boolean; opera?: boolean; treinamento_validade?: string | null }
export interface MotoristaCustos { motorista_id: string; salario_mensal: number; encargos_pct: number; comissao_pct: number; diaria: number; regime?: Regime; valor_hora?: number }
/** PJ emite nota e não tem encargos. Sem valor, é CLT. */
export type Regime = 'clt' | 'pj'
/** Quem trabalha no escritório, com o nome e a foto da conta Google. */
export interface Pessoa { email: string; nome: string | null; foto: string | null; entrou: boolean }
export interface Caminhao {
  id: string; placa: string; modelo: string; ano: number | null; eixos: number; km_atual: number; consumo_kml: number
  altura_m: number | null; largura_m: number | null; comprimento_m: number | null; peso_kg: number | null; ativo: boolean
  /** Só para o desenho. Sem cabine escolhida, ela sai do nome do modelo. */
  cor?: string | null; carroceria?: Carroceria | null; cabine?: Cabine | null
  /** O que o motorista leu no marcador: litros naquele km. */
  medidor_km?: number | null; medidor_litros?: number | null; medidor_em?: string | null
  oleo?: PlanoOleo
  tanque_litros?: number | null; revisao_cada_km?: number | null; revisao_ultima_km?: number | null
}
export interface CaminhaoCustos { caminhao_id: string; ipva_anual: number; seguro_anual: number; outros_anual: number; pneus_valor_jogo: number; pneus_vida_km: number; manutencao_km: number }
/** parcelas_pagas e parcelas_restantes valem até proximo_vencimento; depois avançam sozinhas, uma por mês. */
export interface Financiamento { caminhao_id: string; valor_total: number; parcelas_pagas: number; parcelas_restantes: number; proximo_vencimento: string }
export interface Atribuicao { id: string; caminhao_id: string; motorista_id: string; inicio: string; fim: string | null }
export interface Viagem {
  id: string; numero: number; caminhao_id: string; motorista_id: string; origem: string; destino: string; carga: string | null
  status: StatusViagem; data_saida: string; data_chegada: string | null; dias_previstos: number
  km_previsto: number; km_vazio: number; pedagio_previsto: number; km_inicial: number | null; km_final: number | null
}
export interface Lancamento extends Pagamento {
  id: string; /** Nulo: o escritório lançou sem saber de qual caminhão ou máquina é. */ caminhao_id: string | null; motorista_id: string | null; viagem_id: string | null; tipo: TipoLancamento; data: string
  valor: number; litros: number | null; km: number | null; tanque_cheio: boolean; descricao: string | null; comprovante: string | null
  prestador_id?: string | null; servico_id?: string | null; posto_id?: string | null
  /** Quem tirou do bolso. vencimento: compra a prazo, só quando a empresa paga. */
  pago_por: Pagador; vencimento: string | null
  /** pago_em: conta a prazo já paga. conferido: o administrador já olhou o que parecia estranho. */
  pago_em?: string | null; conferido?: boolean; criado_em?: string
  oleos?: Oleo[] | null
  /** Abastecimento no tanque da empresa, montado a partir do movimento (ver deposito.ts). Não existe na tabela de gastos. */
  deposito_id?: string
  /** Gasto de máquina, no formato das outras contas (ver pagar.ts). */
  maquina_id?: string | null
  pendente?: boolean
}
export interface Prestador { id: string; nome: string; ativo: boolean }
/** retorno_dias: se o serviço volta antes disso, conta como retorno. null = rotina, não avalia. */
export interface Servico { id: string; nome: string; retorno_dias: number | null; ativo: boolean; conta_revisao?: boolean }
/** Serviço feito, sem valor: o motorista recebe o da frota inteira para o alerta. */
export interface FeitoOficina { id: string; caminhao_id: string; prestador_id: string; servico_id: string; data: string; km: number | null }
/** Nome vai junto do id: quem foi incluído sem sinal ainda não existe no servidor. */
export interface Oficina { prestador: { id: string; nome: string }; servico: { id: string; nome: string } }
export interface Parametros { dias_operacao_ano: number; preco_diesel: number; margem_alvo_pct: number; saldo_caixa?: number | null; saldo_em?: string | null; empresa?: Empresa | null; /** Hora do alerta do que pagar, HH:MM. */ alerta_pagar?: string }
/** Aparece nos documentos para o cliente. documento: CNPJ ou CPF, só os caracteres. */
export interface Empresa { nome: string; documento: string; telefone: string; endereco: string }
/** prazo_dias conta a partir da chegada. */
export interface Cliente { id: string; nome: string; telefone: string | null; prazo_dias: number | null; ativo: boolean; documento?: string | null; endereco?: string | null }
export const DOCUMENTOS = [['licenciamento', 'Licenciamento'], ['seguro', 'Seguro'], ['ipva', 'IPVA'], ['tacografo', 'Tacógrafo']] as const
export type TipoDocumento = (typeof DOCUMENTOS)[number][0]
export interface Documento { caminhao_id: string; tipo: TipoDocumento; validade: string }
/** Acerto fechado: os valores do dia do fechamento. Ao motorista só chega o saldo: com as parcelas, a comissão sairia por diferença. */
export interface AcertoFechado {
  viagem_id: string; motorista_id: string; frete?: number; comissao_pct?: number; comissao: number; diarias: number; gastos: number; adiantado: number; recebido: number; saldo: number
  fechado_em: string; pago_em: string | null; forma_pagamento: FormaPagamento | null; respondido_em: string | null; concorda: boolean | null; motivo: string | null
}
export interface Acesso { email: string; papel: Papel; motorista_id: string | null; ativo: boolean; paineis?: PainelId[] }
export const PAINEIS = [['saldo', 'Saldo', 'Quanto cada caminhão deu ou tirou'], ['decisoes', 'Decisões', 'O que fazer, em ordem de dinheiro'], ['mapa', 'Mapa', 'Margem por rota e caminhão'], ['cem', 'R$ 100', 'Para onde vai cada R$ 100 de frete'], ['ritmo', 'Ritmo', 'Frete e custo por semana, e cada viagem']] as const
export type PainelId = (typeof PAINEIS)[number][0]
export const PAINEIS_PADRAO: PainelId[] = ['saldo', 'decisoes']
export const FORMAS = [['cheque', 'Cheque'], ['pix', 'Pix'], ['dinheiro', 'Dinheiro'], ['carta_frete', 'Carta-frete']] as const
export type FormaPagamento = (typeof FORMAS)[number][0]
export type Pagador = 'motorista' | 'empresa'
/** valor é o frete bruto, sem o vale-pedágio. Com peso e valor_t, é a multiplicação dos dois. */
export interface Frete {
  id: string; viagem_id: string; trecho: string | null; peso_t: number | null; valor_t: number | null; valor: number; vale_pedagio: number
  forma_pagamento: FormaPagamento | null; recebido_por: Pagador; visivel_motorista: boolean; ordem: number
  /** recebido: quanto já entrou na conta da empresa. Pode vir em partes. */
  cliente_id?: string | null; vencimento?: string | null; recebido?: number; recebido_em?: string | null
  /** Comissão combinada neste frete. Nula: vale a do cadastro do motorista. Só o administrador recebe. */
  comissao_pct?: number | null
}
/** O frete como o motorista recebe: tudo que é dinheiro vem nulo até o administrador liberar. */
export type Carga = Pick<Frete, 'id' | 'viagem_id' | 'trecho' | 'peso_t' | 'valor_t' | 'forma_pagamento'> & { valor: number | null; vale_pedagio: number | null }
export interface Adiantamento { id: string; viagem_id: string; data: string; valor: number; forma_pagamento: FormaPagamento | null }

/** Notificação guardada na lista do app. link é uma rota: /viagens?v=... */
/** chave: tipo e referência (ver avisos.ts). Dela saem o ícone e o botão. */
export interface Aviso { id: string; chave?: string; titulo: string; corpo: string; link: string; criado_em: string; lido_em: string | null }

/** Máquina pesada. horimetro: horas de motor ligado. consumo_lh: litros por hora. */
export interface Maquina { id: string; tipo: string; modelo: string; identificacao: string | null; ano: number | null; horimetro: number; consumo_lh: number | null; ativo: boolean; oleo?: PlanoOleo; /** Só o nome, à espera dos detalhes. */ rascunho?: boolean }
/** Frete ou obra que alguém começou a preencher. dados é o que estava nos campos. */
export interface Rascunho { id: string; tipo: 'frete' | 'obra'; dados: any; atualizado_em: string }
export interface MaquinaValores { maquina_id: string; valor_hora: number }
/** Quanto reservar por hora para manutenção e desgaste. Só o administrador recebe. */
export interface MaquinaCustos { maquina_id: string; reserva_hora: number }
/** O cliente assina o dia na tela. traco: caminho SVG em uma caixa de 600 x 220. */
export interface Assinatura { dia_id: string; nome: string; documento: string | null; traco: string; inicial: number; final: number; /** Caminho da foto de quem assinou. */ selfie: string; termo: number; assinado_em: string }
/** complemento: a parte de horas que veio do mínimo combinado. */
export interface ItemMedicao { obra_maquina_id: string; horas: number; complemento: number; valor_hora: number; transporte: number }
export interface Medicao { id: string; obra_id: string; numero: number; ate: string; itens: ItemMedicao[]; desconto: number; valor: number; vencimento: string; forma_pagamento: FormaPagamento | null; obs: string | null; recebido: number; recebido_em: string | null; criado_em: string }
export interface Obra { id: string; numero: number; cliente_id: string | null; nome: string; local: string; status: StatusViagem; inicio: string; fim_previsto: string | null; encerrada_em?: string | null; obs: string | null }
/** Uma máquina com o seu operador em uma obra. valores não chega ao operador. */
export interface ObraItem { id: string; obra_id: string; maquina_id: string; motorista_id: string; valores?: ObraValores }
export interface ObraValores { valor_hora: number; minimo_horas: number; transporte: number; diesel_cliente: boolean; cobra_espera: boolean }
/** Um dia de trabalho. final nulo: o dia ainda está aberto. */
export interface HorasMaquina { id: string; obra_maquina_id: string; motorista_id: string; data: string; inicial: number; final: number | null; parada_horas: number; parada_motivo: string | null; obs: string | null; foto_inicial: string | null; foto_final: string | null; /** Já cobrado: não muda mais. */ medicao_id?: string | null; pendente?: boolean }
/** Com obra, obra_maquina_id. Sem obra (seguro, conserto no pátio), maquina_id. */
export interface GastoObra extends Pagamento { id: string; obra_maquina_id: string | null; maquina_id?: string | null; vencimento?: string | null; pago_em?: string | null; motorista_id: string | null; tipo: Exclude<TipoLancamento, 'pedagio'>; data: string; valor: number; litros: number | null; horimetro: number | null; descricao: string | null; comprovante: string | null; pago_por: Pagador; criado_em?: string; oleos?: Oleo[] | null; deposito_id?: string; pendente?: boolean }

/** Lançamento feito sem sinal que o servidor recusou. Fica no aparelho até a pessoa decidir. */
export interface Recusado { id: string; titulo: string; detalhe: string; erro: string; criado: number }
/** Proposta de frete enviada. Sem custo, lucro ou margem: o atendimento lê. */
export interface PropostaSalva {
  id: string; cliente_id: string | null; caminhao_id: string | null; origem: string; destino: string; frete: number; valida_ate: string; viagem_id: string | null; criada_em: string
  dados: { carga: string; saida: string; prazo: number | null; forma: string; vale: number; dias: number; km: number; vazio: number; pedagio: number; piso_falta: number }
}
export interface Dados {
  notas: NotaFiscal[]; feriados: Feriado[]; multas: Multa[]
  propostas: PropostaSalva[]
  /** Só no aparelho de quem lançou. */
  recusados?: Recusado[]
  depositos: Deposito[]; movimentos: MovimentoDeposito[]; compras: CompraDiesel[]; trocas: TrocaOleo[]; gastosDe: GastosDaViagem[]
  maquinas: Maquina[]; maquinaValores: MaquinaValores[]; obras: Obra[]; obraItens: ObraItem[]; obraHoras: HorasMaquina[]; obraGastos: GastoObra[]; maquinaCustos: MaquinaCustos[]; medicoes: Medicao[]; obraAssinaturas: Assinatura[]; rascunhos: Rascunho[]
  motoristas: Motorista[]; motoristaCustos: MotoristaCustos[]; caminhoes: Caminhao[]; caminhaoCustos: CaminhaoCustos[]; financiamentos: Financiamento[]
  atribuicoes: Atribuicao[]; viagens: Viagem[]; fretes: Frete[]; cargas: Carga[]; adiantamentos: Adiantamento[]; lancamentos: Lancamento[]; acessos: Acesso[]; prestadores: Prestador[]; servicos: Servico[]; oficina: FeitoOficina[]; parametros: Parametros
  clientes: Cliente[]; documentos: Documento[]; acertos: AcertoFechado[]
  /** Só das viagens abertas. */
  rotas: RotaViagem[]
  postos: Posto[]
  avisos: Aviso[]; avisosOff: string[]; chavePush: string | null
  /** Falso só no primeiro acesso da pessoa. */
  guiaVisto: boolean
}
export interface Sessao { papel: Papel; motorista_id: string | null; email: string; userId: string; nome?: string; foto?: string }
/** vias: rodovias principais. pedagio nulo = há praças, mas ninguém lançou o valor ainda. linha: desenho codificado. */
export interface OpcaoRota {
  nome: string; vias: string; km: number; minutos: number; temPedagio: boolean; kmPedagio: number; kmTerra: number; pedagio: number | null; linha: string
}
/** de e para: como o serviço entendeu o que foi digitado. */
export interface ConsultaRota { de: string; para: string; rotas: OpcaoRota[]; semMedidas: boolean }
/** A rota que ficou valendo para a viagem. */
export interface RotaViagem { viagem_id: string; nome: string; km: number; minutos: number; tem_pedagio: boolean; linha: string; postos?: PostoMapa[] }
/** Posto que existe no mapa, sem preço: nome, latitude, longitude. */
export type PostoMapa = [nome: string, lat: number, lon: number]
/** Posto onde a frota já abasteceu. preco: por litro, o último lançado; em: quando; n: quantas vezes. */
export interface Posto { id: string; nome: string; lat: number | null; lon: number | null; ativo: boolean; preco: number | null; em: string | null; n: number }
export type PostoNovo = Pick<Posto, 'id' | 'nome' | 'lat' | 'lon'>

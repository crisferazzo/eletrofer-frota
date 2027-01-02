import { useId } from 'react'
import { Icone } from './ui'

/** Explicações do ícone (i). Frase curta, exemplo com número redondo, sem termo técnico sem tradução. */
export const AJUDA = {
  frete_minimo: ['Frete mínimo', 'É o valor que só paga os custos da viagem: diesel, pedágio, motorista, pneus, oficina, seguro e parcela. Abaixo dele, a viagem dá prejuízo. É a conta do seu caminhão, não o piso da ANTT.'],
  margem: ['Margem', 'De cada R$ 100 de frete, é quanto sobra depois de pagar tudo. Margem de 15% quer dizer que sobram R$ 15.'],
  frete_alvo: ['Frete com margem', 'É o valor a cobrar para pagar a viagem e ainda sobrar a margem que você escolheu nos Ajustes.'],
  custo: ['Como o custo é calculado', 'Entram os gastos do dia, como diesel e pedágio, e também a parte de cada viagem nas contas que não aparecem na hora: salário, pneus, oficina, IPVA, seguro e parcela. Por isso o custo é maior que a soma das notas.'],
  selos: ['Verde, amarelo e vermelho', 'Compensou: pagou tudo e deixou a margem desejada. No limite: pagou os custos, mas sobrou pouco. Prejuízo: o frete não cobriu os custos.'],
  reserva: ['Reserva de mecânica e pneus', 'Cada km gasta um pouco dos pneus e das peças. O app separa um valor por km para isso. Com R$ 0,40 por km, uma viagem de 1.000 km reserva R$ 400 para a oficina.'],
  resultado: ['Resultado', 'Soma dos fretes das viagens concluídas no período, menos todos os custos delas. O selo ao lado compara com o período anterior do mesmo tamanho.'],
  saldo: ['Por caminhão', 'Mostra quanto cada caminhão deu ou tirou no período. Barra para a direita é lucro. Vermelha, para a esquerda, é prejuízo. Toque para ver o motivo.'],
  decisoes: ['O que fazer', 'O app compara as viagens e mostra onde dá para ganhar mais ou gastar menos. O valor à direita é o tamanho de cada oportunidade.'],
  mapa: ['Mapa de margem', 'Cada linha é um destino e cada coluna um caminhão. O número é quanto sobrou de cada R$ 100 de frete. Azul sobra, vermelho falta.'],
  cem: ['De cada R$ 100', 'Imagine o frete como uma nota de R$ 100. Cada degrau tira um custo, e a última linha é o que sobra para a empresa.'],
  ritmo: ['Cada viagem contra o mínimo', 'Cada bolinha é uma viagem. À esquerda da linha "mínimo", o frete não pagou os custos. À direita da linha "meta", deixou a margem desejada.'],
  faltou: ['Faltou cobrar', 'Quanto a mais os fretes precisavam ter custado para todos chegarem à margem desejada.'],
  parado: ['Parado custou', 'Salário, IPVA, seguro e parcela continuam correndo com o caminhão parado. Este é o valor dos dias em que ele deveria ter rodado e não rodou.'],
  pedagio_previsto: ['Pedágio previsto', 'Você não precisa informar. O app estima pela rota ou pelo que a frota já pagou nesse caminho, conforme os eixos do caminhão, para calcular o custo antes da viagem. Quando o motorista lança os pedágios, a conta passa a usar o valor de verdade.'],
  km_ida: ['Ida com carga', 'São os km que o caminhão roda carregado, da cidade de saída até a entrega. De Curitiba a São Paulo, por exemplo, são uns 400 km. Se ele voltar com outra carga, some aqui também os km da volta.'],
  km_volta: ['Volta sem carga', 'São os km que ele roda vazio, quase sempre para voltar à base. Gastam diesel, pneu e oficina e nenhum cliente paga por eles. Por isso entram no custo da viagem. O app repete os km da ida. Se ele voltar carregado, ponha 0.'],
  vazio: ['Volta vazia', 'Diesel, pneus e oficina dos km rodados sem carga. Uma carga de retorno ajuda a pagar essa parte.'],
  acerto: ['Acerto do motorista', 'Soma a comissão combinada em cada frete, as diárias e o que ele pagou do bolso. Desconta o adiantamento e os fretes que ele recebeu. Se sobra, a empresa paga a ele. Se falta, ele devolve.'],
  acerto_fechar: ['Fechar o acerto', 'Guarda os valores de hoje e envia ao motorista para confirmar. Ele vê só o valor final: nem a comissão, nem o percentual, nem as parcelas da conta. Se algo mudar depois, o app avisa.'],
  vale_pedagio: ['Vale-pedágio', 'É o pedágio pago pelo contratante, à parte do frete. Ele abate o custo do pedágio e não entra na comissão do motorista.'],
  prazo: ['Prazo do cliente', 'Quantos dias depois da chegada ele costuma pagar. O app usa para saber quando o frete vence, se você não marcar outra data.'],
  receber: ['A receber', 'Fretes e medições de obra que a empresa ainda não recebeu. O vencimento do frete é a data que você marcou ou, sem ela, a chegada mais o prazo do cliente. Obra com dias ainda não cobrados aparece como falta medir. Frete que o motorista recebe em mãos entra no acerto dele.'],
  previsao: ['Previsão de 30 dias', 'Começa no saldo que você informar, soma os fretes e as medições que vão vencer e desconta contas, parcelas, salários e as próximas viagens. Frete atrasado não entra, porque não dá para contar com ele.'],
  estimado: ['Valor estimado', 'O app calculou, ninguém combinou. É o caso do diesel das próximas viagens, dos salários e do seguro.'],
  piso_antt: ['Piso da ANTT', 'É o menor frete que a lei permite para carga de terceiros que ocupa o caminhão inteiro. Depende da distância, dos eixos e do tipo de carga. O pedágio é somado à parte. Não vale para carga da própria empresa nem para carga fracionada.'],
  preco_rota: ['Preço por rota', 'Usa o que as suas viagens para cada destino custaram de verdade nos últimos 6 meses e diz quanto cobrar para sobrar a margem desejada.'],
  consumo: ['Média de consumo', 'Quantos km o caminhão faz com 1 litro. O app mede entre dois abastecimentos com o tanque cheio. Até lá, usa a média que você cadastrou.'],
  tanque: ['Completei o tanque', 'Com o tanque cheio nas duas pontas, dá para saber quantos litros o trecho gastou. Marque só quando encher até o fim.'],
  quem_pagou: ['Quem pagou', 'Se você tirou do bolso ou usou o adiantamento, marque "Eu paguei": o valor entra no seu acerto. Se foi cartão, tag ou conta da empresa, marque "A empresa".'],
  encargos: ['Encargos', 'O que a empresa paga além do salário: INSS, FGTS, férias e 13º. Costuma ficar entre 60% e 80% do salário.'],
  regime: ['CLT ou PJ', 'CLT é o empregado registrado: a empresa paga o salário e mais os encargos. PJ presta serviço pela empresa dele e emite nota: a empresa paga só o valor combinado, sem encargos.'],
  comissao: ['Comissão sobre o frete', 'É calculada sobre o valor bruto do frete, antes de descontar diesel, pedágio e outros custos. O vale-pedágio não entra, porque não é frete. O percentual do cadastro é o padrão, e cada frete pode ter o seu. O motorista nunca vê.'],
  meu_acerto: ['O seu acerto', 'O valor já junta o que você tem a receber pela viagem, as diárias e os gastos que você pagou, e desconta o adiantamento e o que você recebeu do cliente. Se achar que falta algo, toque em Não concordo e escreva.'],
  deposito: ['Depósitos de diesel', 'O saldo é uma conta: o que havia no tanque, mais o que chegou, menos o que foi abastecido. De tempos em tempos, meça o tanque e use Acertar saldo. Cada diferença fica registrada com o motivo.'],
  bomba: ['Número embaixo da bomba', 'É o contador que soma todos os litros que já passaram pela bomba e não pode ser zerado. A cada abastecimento ele precisa subir exatamente os litros anotados. Se subir mais, saiu diesel sem registro, e o app avisa os administradores.'],
  oleo: ['Troca de óleo', 'Cada veículo tem óleo de motor, de caixa e de diferencial, com prazos diferentes. Diga de quanto em quanto troca, em km no caminhão ou em horas na máquina. Quando alguém lança a troca, a contagem recomeça sozinha.'],
  auditoria: ['Auditoria', 'Cada registro leva um selo calculado com o conteúdo dele e com o selo do anterior, como uma corrente. Mudar ou apagar qualquer um quebra a corrente, e a conferência mostra onde. Este aparelho também guarda o último selo que viu, para perceber se alguém com a senha do banco refizer tudo.'],
  dias_operacao: ['Dias de operação', 'IPVA, seguro e salário são do ano todo. O app divide esses valores pelos dias em que o caminhão roda, para saber quanto pesa em cada viagem.'],
  revisao: ['Revisão por km', 'O app avisa 1.000 km antes. Quando o motorista lança um serviço que vale como revisão, a contagem recomeça sozinha.'],
  retorno: ['Retorno', 'O mesmo caminhão precisou do mesmo serviço de novo antes do prazo. É sinal de que o conserto anterior não resolveu.'],
  pagar: ['A pagar', 'Contas dos caminhões, das máquinas e do diesel e as parcelas dos financiamentos. Em Hoje entram também as atrasadas e, na véspera de fim de semana ou feriado, as que vencem nesses dias. Toque em uma forma de pagamento para ver só os boletos, os cheques ou os PIX e baixe a lista em PDF ou planilha. A faixa laranja marca a conta sem caminhão nem máquina.'],
  gastos: ['Gastos', 'Tudo o que foi lançado pelos motoristas, pelos operadores e pelo escritório. Toque em um gasto para corrigir, completar a forma de pagamento ou anexar a nota fiscal. O diesel tirado do depósito não aparece aqui: o gasto é a compra dele. O que está sem caminhão nem máquina fica em um quadro à parte, fora do custo de cada um: abra para ligar.'],
  multas: ['Multas', 'Registre assim que chegar a notificação de autuação, que vem antes da cobrança. O app avisa os prazos de indicar o motorista e de se defender. Quando chegar o boleto, abra a multa e toque em Chegou a cobrança: a conta entra em A pagar e no custo da viagem.'],
  multa_indicar: ['Indicar o motorista', 'É dizer ao órgão quem dirigia, para os pontos irem para ele. Se o caminhão está no CNPJ da empresa e ninguém é indicado no prazo, a empresa recebe outra multa, com o dobro do valor, além da primeira. A indicação é feita no site do órgão ou pelo formulário da notificação. O app só avisa e guarda o que você fez.'],
  multa_peso: ['Peso no lucro', 'De cada R$ 100 que as viagens deixariam sem as multas, quanto elas levaram. Conta as viagens concluídas e com frete informado e as multas do mesmo período, inclusive as que ainda não foram pagas.'],
  alerta_pagar: ['Alerta do que pagar', 'Nesta hora, todos os dias, os administradores recebem o total a pagar por forma de pagamento. Antes de fim de semana e de feriado, o alerta já traz o que vence nesses dias, para ninguém pagar com multa. Se não houver nada a pagar, ele não chega.'],
  conferir: ['Gasto para conferir', 'O valor parece fora do normal ou repetido. Pode estar certo. Olhe o comprovante e corrija ou marque como certo.'],
  rotas: ['Custo de cada rota', 'Soma o diesel que o seu caminhão gasta nesses km com o pedágio. O pedágio vem do que a frota já pagou para lá. Se ninguém pagou ainda, o app diz que falta o valor.'],
  mapa_rota: ['Mapa da viagem', 'A rota considera a altura e o peso do caminhão, mas o mapa é feito por voluntários e pode faltar alguma placa. O Waze e o Google Maps podem mudar o caminho. Com o app fechado, o celular não informa a posição.'],
  diesel: ['Como o app sabe do diesel', 'Parte do último tanque cheio ou do que foi informado no marcador, desconta os km rodados pela média do caminhão e guarda uma reserva de 12%. É uma estimativa: o marcador do painel sempre vale mais.'],
  postos: ['De onde vem o preço', 'É o último preço por litro que a frota pagou em cada posto. Depois de 45 dias, o preço continua na lista, mas não entra nas sugestões.'],
  horimetro: ['Horímetro', 'É o marcador de horas do painel da máquina, como o km do caminhão. Ele conta o tempo de motor ligado. A diferença entre o fim e o começo do dia é o que foi trabalhado.'],
  minimo_horas: ['Mínimo de horas', 'É o total de horas da obra que o cliente paga mesmo que a máquina trabalhe menos. Com mínimo de 40 horas, se ela trabalhar 32, são cobradas 40. Sem mínimo combinado, ponha 0.'],
  parada: ['Horas paradas', 'Tempo em que a máquina ficou na obra sem trabalhar. A espera causada pelo cliente só entra na cobrança se a obra estiver marcada assim. Chuva e quebra ficam registradas, mas não são cobradas.'],
  medicao: ['Medição', 'É a cobrança da obra. Junta os dias que ainda não foram cobrados, com o horímetro de cada um, e vira um PDF para o cliente conferir e assinar. Pode ser feita uma vez no fim ou várias durante a obra. Os dias medidos ficam travados; para corrigir, reabra a medição. A nota promissória sai pronta para o cliente assinar à caneta, com o valor em aberto. Juros e local do pagamento ficam em branco para você completar.'],
  resultado_obra: ['Resultado da obra', 'O que o cliente paga menos o diesel, o operador (salário com encargos, diária e valor por hora), a reserva de manutenção da máquina e os outros gastos. Se a máquina não tem reserva no cadastro, entram as notas de oficina.'],
  reserva_hora: ['Reserva por hora', 'Quanto guardar por hora trabalhada para revisões, pneus ou esteira, consertos e desgaste. Uma forma simples: some o que a máquina gastou de oficina em um ano e divida pelas horas que ela trabalhou.'],
  painel_obras: ['Fretes e obras', 'Junta os dois serviços. O resto do Painel fala só dos fretes. As obras em andamento aparecem na lista, mas só entram na soma quando terminam.'],
  cobrar_obra: ['A cobrar até agora', 'Horas trabalhadas, ou o mínimo combinado, vezes o valor da hora, mais o transporte da máquina. Ainda não desconta os gastos.'],
  limite_dados: ['De onde vem a resposta', 'As contas são feitas neste aparelho, com os dados do app. Nada é enviado para fora e não tem custo.'],
} as const
export type Ajuda = keyof typeof AJUDA

/** Ícone (i) ao lado do que é difícil. Abre por cima de tudo, inclusive das janelas. */
export function Info({ k }: { k: Ajuda }) {
  const id = useId(), [t, x] = AJUDA[k]
  return <><button type="button" className="info" popoverTarget={id} aria-label={`O que é: ${t}`}><Icone n="info" /></button>
    <span id={id} popover="auto" className="explica" role="note"><b>{t}</b><span>{x}</span><button type="button" className="bt" popoverTarget={id} popoverTargetAction="hide">Entendi</button></span></>
}
/** Título com explicação. */
export const T = ({ t, k, h = 2 }: { t: string; k: Ajuda; h?: 2 | 3 }) => <div className="ti">{h === 2 ? <h2>{t}</h2> : <h3>{t}</h3>}<Info k={k} /></div>

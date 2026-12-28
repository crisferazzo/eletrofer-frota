import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ValorAcerto } from './telas/acerto'
import { TIPOS } from './telas/gasto'
import type { Papel } from './dominio/tipos'
import { Icone, Selo, rs } from './ui'

interface Passo { t: string; x: string; l: [string, ReactNode][]; arte: ReactNode }
const Itens = ({ i }: { i: [string, string, boolean?][] }) => <div className="g-lista">{i.map(([ic, t, on]) => <span key={t} className={on ? 'on' : ''}><Icone n={ic} />{t}</span>)}</div>
const Painel = ({ k = '184.320' }: { k?: string }) => <div className="g-km"><small>km do painel</small><b className="num">{k.split('').map((c, i) => <i key={i}>{c}</i>)}</b></div>
const Conta = ({ l }: { l: [string, number][] }) => <div className="g-conta">{l.map(([n, v]) => <p key={n}><span>{n}</span><b className="num">{v < 0 ? '−' : ''}{rs(Math.abs(v))}</b></p>)}</div>
const I = ({ n }: { n: string }) => <span className="g-i"><Icone n={n} /></span>

const ADMIN: Passo[] = [
  { t: 'Cada frete pagou os custos?', x: 'É essa a pergunta que o app responde. Ele junta tudo que a viagem gastou, compara com o frete e mostra quanto sobrou ou faltou.', arte: <Conta l={[['Frete', 6500], ['Custos da viagem', -5480], ['Sobrou', 1020]]} />,
    l: [['Custo de verdade', 'Além do diesel e do pedágio, entram salário, pneus, oficina, IPVA, seguro e parcela.'], ['Sem conta de cabeça', 'Você informa os valores uma vez. O app divide a parte de cada viagem.']] },
  { t: 'Comece pelos cadastros', x: 'São dois, na aba Frota. Sem eles, a conta sai incompleta.', arte: <Itens i={[['viagem', 'Caminhão', true], ['volante', 'Motorista', true], ['mecanica', 'Oficinas']]} />,
    l: [['Caminhão', 'Escolha a cor e a carroceria: o desenho dele aparece em todas as telas. Depois, placa, média de consumo, IPVA, seguro, pneus e parcela. Se não souber um valor, use uma estimativa e corrija depois.'], ['Motorista', 'Salário, comissão e o e-mail que ele vai usar para entrar. Ele não vê esses valores.'], ['Vencimentos', 'Seguro, licenciamento, CNH e exame. O app avisa antes de vencer.']] },
  { t: 'Crie a viagem', x: 'Em Serviços, toque em Novo e escolha Frete. Informe destino, km, cliente e valor do frete.', arte: <Itens i={[['mais', 'Nova viagem', true], ['repetir', 'Repetir viagem']]} />,
    l: [['Calcular rota', 'Compara os caminhos para o seu caminhão, somando diesel e pedágio. O motorista recebe a rota no mapa.'], ['Mais de um frete', 'A mesma viagem pode levar cargas de clientes diferentes.'], ['Repetir', 'Rota de sempre? Abra uma viagem antiga e toque em Repetir viagem. Vem tudo preenchido.'], ['O motorista vê o frete?', 'Só se você liberar, em cada frete. O padrão é oculto.']] },
  { t: 'O motorista faz a parte dele', x: 'Ele entra com o e-mail cadastrado e usa uma tela própria, simples.', arte: <Itens i={[['viagem', 'Inicia com o km', true], ['combustivel', 'Lança os gastos', true], ['ok', 'Conclui na volta', true]]} />,
    l: [['Funciona sem sinal', 'O que ele lançar fica guardado no celular e sobe quando a internet voltar.'], ['Você fica sabendo', 'Saída, chegada e gastos de oficina viram notificações.']] },
  { t: 'Diesel próprio e troca de óleo', x: 'Em Frota, veja quanto há em cada depósito e quando trocar o óleo de cada veículo.', arte: <Itens i={[['deposito', 'Depósitos', true], ['oleo', 'Troca de óleo', true]]} />,
    l: [['Saldo', 'O app avisa quando é hora de comprar e quando passa diesel na bomba sem registro.'], ['Óleo', 'Diga de quanto em quanto troca. A contagem recomeça a cada troca lançada.'], ['Auditoria', 'Toque na sua foto para ver quem fez o quê e quando. Ninguém altera esse registro.']] },
  { t: 'Verde, amarelo e vermelho', x: 'Quando a viagem termina, o app dá o resultado em uma palavra.', arte: <div className="g-selos"><Selo v="compensou" /><Selo v="limite" /><Selo v="prejuizo" /></div>,
    l: [['Compensou', 'Pagou tudo e deixou a margem que você deseja.'], ['No limite', 'Pagou os custos, mas sobrou pouco.'], ['Prejuízo', 'O frete não cobriu os custos. O Painel mostra o motivo.']] },
  { t: 'Dinheiro que entra e que sai', x: 'A aba Dinheiro mostra quem deve, o que vence e o que você tem a acertar.', arte: <Itens i={[['dinheiro', 'Receber', true], ['outros', 'Pagar'], ['acerto', 'Acertos'], ['data', 'Previsão']]} />,
    l: [['Receber', 'Marque quando o cliente pagar. Se atrasar, o app avisa e já deixa a mensagem de cobrança pronta.'], ['Acertos', 'A conta do motorista sai pronta, com recibo. Ele confirma pelo celular.'], ['Previsão', 'Mostra se vai faltar dinheiro nos próximos 30 dias.']] },
  { t: 'Simule antes de aceitar', x: 'Vão oferecer um frete? Em Simular, veja na hora se compensa.', arte: <Conta l={[['Frete mínimo', 5480], ['Com a sua margem', 6450]]} />,
    l: [['Frete mínimo', 'Só paga os custos. Abaixo dele, é prejuízo.'], ['Piso da ANTT', 'O app avisa se o valor ficar abaixo do que a lei permite para carga de terceiros.'], ['Proposta', 'O texto para o cliente sai pronto. É só enviar pelo WhatsApp.']] },
  { t: 'Pergunte com suas palavras', x: 'No Painel, toque em Pergunte e escreva como se falasse com alguém.', arte: <div className="g-fala"><p>Qual cliente deu mais lucro em março?</p><p>Quanto gastei de diesel no mês passado?</p></div>,
    l: [['O que fazer', 'O Painel também lista onde dá para ganhar mais, do maior valor para o menor.'], ['Postos', 'Em Frota, veja quem vende diesel mais barato, pelos preços que a sua frota pagou.'], ['Do seu jeito', 'Em Ajustes, você escolhe quais painéis quer ver.']] },
  { t: 'Ficou em dúvida?', x: 'A ajuda está sempre por perto.', arte: <Itens i={[['info', 'Explicação', true], ['sino', 'Notificações'], ['livro', 'Como usar o app']]} />,
    l: [['Ícone (i)', <>Toque em <I n="info" /> ao lado de uma palavra difícil para ver o que ela quer dizer.</>], ['Sino', 'Reúne as notificações, com um botão para resolver o que está pendente. Ali você liga as notificações deste aparelho.'], ['Sua foto', 'Abre os Ajustes, este guia e a opção de sair.'], ['Quer treinar?', 'Toque na sua foto e ligue o Modo de demonstração. Os dados viram exemplos e você pode mexer à vontade.']] },
]
const MOTORISTA: Passo[] = [
  { t: 'Bem-vindo', x: 'Aqui você registra a viagem e os gastos. Leva menos de um minuto por vez e evita guardar papel.', arte: <Itens i={[['viagem', 'Iniciar', true], ['combustivel', 'Lançar', true], ['ok', 'Concluir', true]]} />,
    l: [['São três coisas', 'Iniciar a viagem, lançar os gastos e concluir quando voltar.'], ['Vale para você', 'O que você pagou do bolso entra na conta do seu acerto.']] },
  { t: 'Antes de sair, inicie a viagem', x: 'Na tela Viagem, toque em Iniciar e digite o km que está no painel do caminhão.', arte: <Painel />,
    l: [['Só os números', 'Digite o km total, sem o número vermelho do final, se o seu painel tiver.'], ['Não apareceu a viagem?', 'Quem cadastra é o administrador. Fale com ele.']] },
  { t: 'Gastou? Lance na hora', x: 'Toque no tipo do gasto, digite o valor e tire uma foto do comprovante.', arte: <div className="g-lista">{TIPOS.map(([k, n], i) => <span key={k} className={i ? '' : 'on'}><Icone n={k} />{n}</span>)}</div>,
    l: [['Abastecimento', 'Pede também os litros e o km do painel. É assim que o app calcula a média.'], ['Posto', 'Diga em qual abasteceu. O preço ajuda a frota toda a achar o mais barato.'], ['Depósito da empresa', 'Abasteceu no tanque da Eletrofer? Informe os litros, o km e o número embaixo da bomba. Não precisa de valor.'], ['Mecânica', 'Escolha o serviço e a oficina. Na troca de óleo, marque se foi de motor, de caixa ou de diferencial.']] },
  { t: 'Encheu o tanque até o fim?', x: 'Deixe ligada a opção "Completei o tanque". Se colocou só uma parte, desligue.', arte: <div className="g-tanque"><i /><b>Tanque cheio</b></div>,
    l: [['Por que importa', 'De um tanque cheio até o outro, dá para saber quantos km o caminhão fez por litro.']] },
  { t: 'Quem pagou?', x: 'Em todo gasto, diga se o dinheiro saiu de você ou da empresa.', arte: <Itens i={[['dinheiro', 'Eu paguei', true], ['outros', 'A empresa']]} />,
    l: [['Eu paguei', 'Seu dinheiro ou o adiantamento que você recebeu. Entra no seu acerto.'], ['A empresa', 'Cartão da empresa, tag de pedágio ou conta no posto.']] },
  { t: 'Sem sinal? Pode lançar', x: 'O app funciona na estrada sem internet. Tudo fica guardado no celular.', arte: <div className="g-selos"><span className="selo limite">Aguardando sinal</span><span className="selo compensou"><Icone n="ok" />Enviado</span></div>,
    l: [['Sobe sozinho', 'Quando o sinal voltar, abra o app. Ele envia o que ficou guardado.'], ['Errou o valor?', 'Em Gastos, toque no lançamento para ver a foto, corrigir ou apagar. Vale por 24 horas.']] },
  { t: 'Conclua quando voltar', x: 'De volta à base, toque em Concluir viagem e digite o km do painel.', arte: <Painel k="185.140" />,
    l: [['Espere a volta', 'O trecho sem carga também gasta diesel. Por isso, conclua só ao chegar.']] },
  { t: 'Confira o seu acerto', x: 'O administrador fecha a conta e você recebe um aviso para conferir.', arte: <ValorAcerto saldo={1472} />,
    l: [['O que aparece', 'O valor final que você vai receber, já com os gastos que pagou e o adiantamento.'], ['Está certo?', 'Toque em Confirmar. O recibo em PDF fica com você.'], ['Faltou algo?', 'Toque em Não concordo e escreva o que está errado.']] },
  { t: 'Onde abastecer mais barato', x: 'O app calcula quanto diesel você ainda tem e indica o melhor posto do caminho, antes de o tanque baixar demais.', arte: <Itens i={[['combustivel', 'Daqui a 169 km', true], ['rota', 'Ver no mapa']]} />,
    l: [['O mapa', 'Mostra a rota do seu caminhão e o preço de cada posto. Para ver onde você está, deixe a tela ligada.'], ['A conta não bate?', 'Toque em Corrigir o diesel e marque o que o painel mostra.'], ['Siga as placas', 'O mapa pode não conhecer toda ponte baixa ou proibição.']] },
  { t: 'Mais ajuda na estrada', x: 'O app também ajuda a economizar e a não esquecer nada.', arte: <Itens i={[['rota', 'Rota mais barata', true], ['mecanica', 'Compare mecânicos'], ['sino', 'Notificações']]} />,
    l: [['Rota', 'Compara diesel e pedágio de cada caminho.'], ['Ícone (i)', <>Toque em <I n="info" /> para ver uma explicação simples.</>], ['Sua foto', 'Abre este guia de novo e o Modo de demonstração, para treinar com dados de exemplo.']] },
]

const OPERADOR: Passo[] = [
  { t: 'Bem-vindo', x: 'Aqui você registra as horas da máquina e os gastos da obra. Leva menos de um minuto por dia.', arte: <Itens i={[['obra', 'Sua obra', true], ['relogio', 'Horímetro', true], ['lista', 'Registros']]} />,
    l: [['O que aparece', 'As obras e as máquinas em que você está escalado, com o endereço.'], ['Não apareceu nenhuma?', 'Fale com o escritório. São eles que colocam você na obra.']] },
  { t: 'Chegou? Comece o dia', x: 'Toque em Começar o dia e digite o número do horímetro. Uma foto dele evita dúvida depois.', arte: <div className="g-km"><small>horímetro</small><b className="num">{'4.812,5'.split('').map((c, i) => <i key={i}>{c}</i>)}</b></div>,
    l: [['Antes de ligar', 'Anote antes do primeiro trabalho, para nenhuma hora ficar de fora.']] },
  { t: 'Terminou? Encerre o dia', x: 'Digite o horímetro de novo. O app faz a conta das horas.', arte: <Itens i={[['ok', '8,5 horas trabalhadas', true]]} />,
    l: [['Ficou parado?', 'Diga quantas horas e o motivo: chuva, quebra ou espera do cliente.'], ['O cliente está perto?', 'Ele assina na tela com o dedo e tira uma selfie. Se não der na hora, colha depois em Registros: uma assinatura vale para todos os dias que faltam.'], ['Esqueceu de encerrar?', 'Encerre no dia seguinte, antes de começar outro.']] },
  { t: 'Abasteceu ou gastou?', x: 'Toque no tipo do gasto, digite o valor e tire uma foto do comprovante.', arte: <Itens i={[['combustivel', 'Diesel', true], ['mecanica', 'Mecânica'], ['outros', 'Outro gasto']]} />,
    l: [['Depósito da empresa', 'Informe os litros e o número embaixo da bomba. Não precisa de valor.'], ['Troca de óleo', 'Em Mecânica, marque que foi troca e qual óleo.'], ['Quem pagou', 'Marque se o dinheiro saiu de você ou da empresa.']] },
  { t: 'Sem sinal? Pode registrar', x: 'O app funciona na obra sem internet. Tudo fica guardado no celular.', arte: <div className="g-selos"><span className="selo limite">Aguardando sinal</span><span className="selo compensou"><Icone n="ok" />Enviado</span></div>,
    l: [['Sobe sozinho', 'Quando o sinal voltar, abra o app. Ele envia o que ficou guardado.'], ['Sua foto', 'Abre este guia de novo e o Modo de demonstração, para treinar com dados de exemplo.']] },
]

const ATENDIMENTO: Passo[] = [
  { t: 'Bem-vindo', x: 'Aqui você busca fretes, programa as viagens e acompanha os motoristas, da saída até a volta.', arte: <Itens i={[['alvo', 'Captar', true], ['painel', 'Acompanhar', true], ['viagem', 'Frota', true]]} />,
    l: [['O que você vê', 'Fretes, obras, clientes, frota, equipe, depósitos e trocas de óleo.'], ['O que não aparece', 'Custos, lucro, comissão, pagamentos e acertos ficam com o administrador.']] },
  { t: 'Ache carga para quem está sem', x: 'A tela Captar mostra quem volta vazio, quem está parado e quais clientes sumiram.', arte: <Itens i={[['alvo', 'Caminhões sem carga', true], ['clientes', 'Clientes para procurar'], ['enviar', 'Proposta']]} />,
    l: [['Cotar frete', 'Calcule a rota, confira o piso da ANTT e veja quanto já foi cobrado nesse caminho.'], ['Proposta', 'O texto sai pronto para o WhatsApp do cliente.'], ['Fechou?', 'Toque em Criar viagem. Vem tudo preenchido.']] },
  { t: 'Cadastre a viagem', x: 'Em Serviços, toque em Novo, em Frete, e escolha caminhão, motorista e cidades. O app calcula os km.', arte: <Itens i={[['mais', 'Nova viagem', true], ['repetir', 'Repetir viagem']]} />,
    l: [['Frete', 'Informe o cliente e o valor, ou o peso e o valor por tonelada. Cliente novo? Digite o nome e inclua.'], ['Rota de sempre?', 'Abra uma viagem antiga e toque em Repetir viagem. Vem tudo preenchido.'], ['O motorista fica sabendo', 'Ele recebe um aviso assim que você salva.']] },
  { t: 'Acompanhe quem está na estrada', x: 'A tela Acompanhar mostra quem está rodando, quem vai sair e quem está livre.', arte: <div className="g-selos"><span className="selo compensou"><Icone n="ok" />No prazo</span><span className="selo prejuizo"><Icone n="relogio" />Atrasada</span></div>,
    l: [['Falar com o motorista', 'Os botões Ligar e WhatsApp usam o telefone do cadastro.'], ['Gastos', 'Se alguém passar dias sem lançar, o app mostra e já deixa o lembrete pronto.'], ['Saída e chegada', 'Quem registra é o motorista, com o km do painel.']] },
  { t: 'Precisa mudar algo?', x: 'Abra a viagem e toque em Editar.', arte: <Itens i={[['data', 'Planejada', true], ['viagem', 'Rodando'], ['ok', 'Concluída']]} />,
    l: [['Antes da saída', 'Dá para mudar tudo e também cancelar.'], ['Depois da saída', 'Também dá para corrigir. O km do painel é sempre do motorista.'], ['Depois da volta', 'Dá para corrigir até o administrador fechar o acerto.']] },
  { t: 'Ficou em dúvida?', x: 'A ajuda está sempre por perto.', arte: <Itens i={[['info', 'Explicação', true], ['sino', 'Notificações'], ['livro', 'Como usar o app']]} />,
    l: [['Sino', 'Mostra saídas, chegadas e atrasos. Ali você liga as notificações deste aparelho.'], ['Sua foto', 'Abre este guia, a escolha dos ícones e a opção de sair.'], ['Quer treinar?', 'Toque na sua foto e ligue o Modo de demonstração. Os dados viram exemplos.']] },
]

/** Passo a passo do primeiro acesso, em tela cheia. Arraste para o lado ou use os botões. */
export function Guia({ papel, nome, fechar }: { papel: Papel | 'operador'; nome: string; fechar(): void }) {
  const ps = { admin: ADMIN, atendimento: ATENDIMENTO, motorista: MOTORISTA, operador: OPERADOR }[papel], r = useRef<HTMLDialogElement>(null), faixa = useRef<HTMLDivElement>(null), [on, setOn] = useState(0), fim = on === ps.length - 1
  useEffect(() => { r.current?.showModal(); r.current?.querySelector<HTMLElement>('footer .forte')?.focus(); document.documentElement.style.overflow = 'hidden'; return () => { if (!document.querySelector('dialog[open]')) document.documentElement.style.overflow = '' } }, [])
  // alvo: página pedida por botão. Enquanto a faixa desliza até ela, a posição no meio do caminho não conta.
  const alvo = useRef<number | null>(null), rolou = useRef(0)
  const vai = (i: number) => { const f = faixa.current!; alvo.current = i; setOn(i); f.scrollTo({ left: i * f.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); espera(700) }
  const espera = (ms: number) => { clearTimeout(rolou.current); rolou.current = window.setTimeout(() => { if (faixa.current) parou(faixa.current) }, ms) }
  const parou = (f: HTMLElement) => { const i = Math.round(f.scrollLeft / f.clientWidth); if (alvo.current == null) return setOn(i); if (i !== alvo.current) f.scrollTo({ left: alvo.current * f.clientWidth, behavior: 'instant' }); alvo.current = null }
  return <dialog ref={r} className="guia" aria-label="Como usar o app" onCancel={e => { e.preventDefault(); fechar() }} onKeyDown={e => { if (e.key === 'ArrowRight' && !fim) vai(on + 1); if (e.key === 'ArrowLeft' && on) vai(on - 1) }}>
    <header><div className="g-tracos" role="img" aria-label={`Passo ${on + 1} de ${ps.length}`}>{ps.map((_, i) => <i key={i} className={i <= on ? 'on' : ''} />)}</div><button type="button" className="bt txt" onClick={fechar}>{fim ? 'Fechar' : 'Pular'}</button></header>
    <div className="g-faixa" ref={faixa} onScroll={() => espera(120)} onPointerDown={() => { alvo.current = null }}>
      {ps.map((p, i) => <section key={p.t} inert={i !== on} className={i === on ? 'on' : ''}><div className="g-arte" aria-hidden>{p.arte}</div><h2>{i === 0 && papel !== 'admin' && nome ? `Bem-vindo, ${nome.split(' ')[0]}` : p.t}</h2><p className="g-x">{p.x}</p><dl>{p.l.map(([t, x]) => <div key={t}><dt>{t}</dt><dd>{x}</dd></div>)}</dl></section>)}</div>
    <footer>{on > 0 && <button type="button" className="bt g" onClick={() => vai(on - 1)}>Voltar</button>}<button type="button" className="bt forte g" onClick={() => fim ? fechar() : vai(on + 1)}>{fim ? 'Começar a usar' : 'Continuar'}</button></footer></dialog>
}

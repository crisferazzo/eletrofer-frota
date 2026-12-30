import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ValorAcerto } from './telas/acerto'
import { TIPOS } from './telas/gasto'
import type { Papel } from './dominio/tipos'
import { Icone, rs } from './ui'

interface Passo { t: string; x: string; l: [string, ReactNode][]; arte: ReactNode }
const Itens = ({ i }: { i: [string, string, boolean?][] }) => <div className="g-lista">{i.map(([ic, t, on]) => <span key={t} className={on ? 'on' : ''}><Icone n={ic} />{t}</span>)}</div>
const Painel = ({ k = '184.320' }: { k?: string }) => <div className="g-km"><small>km do painel</small><b className="num">{k.split('').map((c, i) => <i key={i}>{c}</i>)}</b></div>
const Conta = ({ l }: { l: [string, number][] }) => <div className="g-conta">{l.map(([n, v]) => <p key={n}><span>{n}</span><b className="num">{v < 0 ? '−' : ''}{rs(Math.abs(v))}</b></p>)}</div>
const I = ({ n }: { n: string }) => <span className="g-i"><Icone n={n} /></span>

const ADMIN: Passo[] = [
  { t: 'Cada frete pagou os custos?', x: 'O app junta tudo que a viagem gastou, compara com o frete e mostra quanto sobrou ou faltou.', arte: <Conta l={[['Frete', 6500], ['Custos da viagem', -5480], ['Sobrou', 1020]]} />,
    l: [['Custo de verdade', 'Além do diesel e do pedágio, entram salário, pneus, oficina, IPVA, seguro e parcela.'], ['O resultado em uma palavra', 'Compensou, No limite ou Prejuízo.'], ['Antes de aceitar', 'Em Simular, veja o frete mínimo e mande a proposta pelo WhatsApp.']] },
  { t: 'Três passos para começar', x: 'Sem os cadastros, a conta sai incompleta.', arte: <Itens i={[['viagem', 'Cadastre', true], ['mais', 'Crie a viagem', true], ['combustivel', 'O motorista lança', true]]} />,
    l: [['Caminhão e motorista', 'Placa, média, custos, salário e o e-mail de entrada. Sem um valor exato, use uma estimativa e corrija depois.'], ['Viagem', 'Em Serviços, toque em Novo e escolha Frete. O motorista só vê o valor se você liberar.'], ['Na estrada', 'O motorista inicia, lança os gastos e conclui pelo celular, mesmo sem sinal.']] },
  { t: 'Pague tudo no dia certo', x: 'Todo dia, às 7h30, chega o total a pagar por forma de pagamento. A hora muda em Ajustes.', arte: <Conta l={[['Boleto', 2041], ['Cheque', 2600], ['PIX', 780]]} />,
    l: [['Fim de semana e feriado', 'Na véspera, o alerta já inclui o que vence nesses dias. Os feriados da cidade você cadastra em Ajustes.'], ['Lançar gasto', 'Seguro, IPVA, multa, oficina: em Gastos, escolha o caminhão ou a máquina, a forma de pagamento e o vencimento.'], ['Multa', 'Chegou a notificação? Registre em Multas. O app avisa os prazos antes de virar outra multa.'], ['Nota fiscal', 'Abra qualquer gasto, mesmo o do motorista, e anexe foto, PDF ou XML.']] },
  { t: 'Ficou em dúvida?', x: 'A ajuda está sempre por perto.', arte: <Itens i={[['info', 'Explicação', true], ['sino', 'Notificações'], ['livro', 'Como usar o app']]} />,
    l: [['Ícone (i)', <>Toque em <I n="info" /> ao lado de uma palavra difícil para ver o que ela quer dizer.</>], ['Sino', 'Reúne o que está pendente. Ali você liga as notificações deste aparelho.'], ['Quer treinar?', 'Toque na sua foto e ligue o Modo de demonstração. Ali também estão este guia e os Ajustes.']] },
]
const MOTORISTA: Passo[] = [
  { t: 'Bem-vindo', x: 'Antes de sair, toque em Iniciar e digite o km do painel. Na volta, toque em Concluir.', arte: <Painel />,
    l: [['Só os números', 'Digite o km total, sem o número vermelho do final, se o seu painel tiver.'], ['Conclua só ao chegar', 'A volta sem carga também gasta diesel.'], ['Não apareceu a viagem?', 'Quem cadastra é o administrador. Fale com ele.']] },
  { t: 'Gastou? Lance na hora', x: 'Toque no tipo do gasto, digite o valor e tire uma foto do comprovante.', arte: <div className="g-lista">{TIPOS.map(([k, n], i) => <span key={k} className={i ? '' : 'on'}><Icone n={k} />{n}</span>)}</div>,
    l: [['Abasteceu', 'Informe litros e km. Encheu até o fim? Deixe "Completei o tanque" ligado. No depósito da empresa, informe também o número da bomba.'], ['Como foi pago?', 'Marque se saiu de você ou da empresa e a forma: PIX, dinheiro, cartão. O que você pagou entra no acerto.'], ['Sem sinal?', 'Fica guardado no celular e sobe quando o sinal voltar.']] },
  { t: 'Confira o seu acerto', x: 'O administrador fecha a conta e você recebe um aviso para conferir.', arte: <ValorAcerto saldo={1472} />,
    l: [['Está certo?', 'Toque em Confirmar. Se faltar algo, toque em Não concordo e escreva o quê.'], ['Errou um gasto?', 'Em Gastos, toque nele para corrigir ou apagar. Vale por 24 horas.'], ['Mais ajuda', <>Toque em <I n="info" /> para uma explicação. Na sua foto ficam este guia e o Modo de demonstração.</>]] },
]

const OPERADOR: Passo[] = [
  { t: 'Bem-vindo', x: 'Chegou? Toque em Começar o dia e digite o horímetro. Na saída, encerre o dia.', arte: <div className="g-km"><small>horímetro</small><b className="num">{'4.812,5'.split('').map((c, i) => <i key={i}>{c}</i>)}</b></div>,
    l: [['Ficou parado?', 'Diga quantas horas e o motivo.'], ['Assinatura do cliente', 'Ele assina na tela e tira uma selfie. Se não der na hora, colha depois em Registros.'], ['Não apareceu a obra?', 'É o escritório que coloca você nela. Fale com eles.']] },
  { t: 'Abasteceu ou gastou?', x: 'Toque no tipo do gasto, digite o valor e tire uma foto do comprovante.', arte: <Itens i={[['combustivel', 'Diesel', true], ['mecanica', 'Mecânica'], ['outros', 'Outro gasto']]} />,
    l: [['Depósito da empresa', 'Informe os litros e o número embaixo da bomba. Não precisa de valor.'], ['Troca de óleo', 'Em Mecânica, marque que foi troca e qual óleo.'], ['Como foi pago', 'Marque se o dinheiro saiu de você ou da empresa e a forma: PIX, dinheiro, cartão.']] },
  { t: 'Sem sinal? Pode registrar', x: 'O app funciona na obra sem internet. Tudo fica guardado no celular.', arte: <div className="g-selos"><span className="selo limite">Aguardando sinal</span><span className="selo compensou"><Icone n="ok" />Enviado</span></div>,
    l: [['Sobe sozinho', 'Quando o sinal voltar, abra o app. Ele envia o que ficou guardado.'], ['Sua foto', 'Abre este guia de novo e o Modo de demonstração, para treinar com dados de exemplo.']] },
]

const ATENDIMENTO: Passo[] = [
  { t: 'Bem-vindo', x: 'Aqui você busca fretes, programa as viagens e acompanha os motoristas.', arte: <Itens i={[['alvo', 'Captar', true], ['painel', 'Acompanhar', true], ['menu', 'Mais', true]]} />,
    l: [['O que você vê', 'Fretes, obras, clientes, frota, equipe, depósitos e trocas de óleo.'], ['O que não aparece', 'Custos, lucro, comissão, pagamentos e acertos ficam com o administrador.']] },
  { t: 'Do pedido à viagem', x: 'Em Captar, cote o frete e mande a proposta pelo WhatsApp.', arte: <Itens i={[['alvo', 'Cotar frete', true], ['enviar', 'Proposta', true], ['viagem', 'Virar viagem']]} />,
    l: [['Proposta', 'Fica em Propostas em aberto até virar viagem. Fechou? Toque nela e em Virar viagem.'], ['Viagem sem proposta', 'Em Serviços, toque em Novo e escolha Frete. Cliente novo? Digite o nome e inclua.'], ['O motorista fica sabendo', 'Ele recebe um aviso assim que você salva.']] },
  { t: 'Acompanhe quem está na estrada', x: 'A tela Acompanhar mostra quem está rodando, quem vai sair e quem está livre.', arte: <div className="g-selos"><span className="selo compensou"><Icone n="ok" />No prazo</span><span className="selo prejuizo"><Icone n="relogio" />Atrasada</span></div>,
    l: [['Falar com o motorista', 'Os botões Ligar e WhatsApp usam o telefone do cadastro.'], ['Mudar a viagem', 'Abra e toque em Editar. O km do painel é sempre do motorista.'], ['Ficou em dúvida?', <>Toque em <I n="info" />, ou na sua foto para rever este guia.</>]] },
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

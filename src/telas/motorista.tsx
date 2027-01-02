import { Fragment, useEffect, useMemo, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Info, T } from '../ajuda'
import { precoDiesel } from '../dominio/custos'
import { precoVale } from '../dominio/diesel'
import { diesel, kmPainel, kmRodado, valorGasto } from '../dominio/plausivel'
import { cidade, viagensParaGasto } from '../dominio/dinheiro'
import { semAcento } from '../dominio/oficina'
import { decodifica, onde } from '../dominio/rota'
import type { Lancamento, Oleo, Pagador, TipoLancamento, Viagem } from '../dominio/tipos'
import { hoje } from '../dados/api'
import { RotaCartao } from '../mapa'
import { IconeMenu } from '../icones3d'
import { Alterado, Campo, Falta, Icone, Janela, junta, Nav, Num, Recolhido, Seg, dt, escreve, ler, nu, rs, rs2, useApp, useForm } from '../ui'
import { Cidade } from '../cidade'
import { reduzir } from '../foto'
import { MinhasObras, Registros } from './operador'
import { Veiculo } from '../veiculo'
import { CaixaAvisos, ConviteAvisos } from '../avisos'
import { meusCaminhoes } from '../dominio/dupla'
import { Cabecalho } from '../cabecalho'
import { NaoEnviados } from '../nao-enviados'
import { MeuAcerto, SeloAcerto, nomeForma } from './acerto'
import { CartaoDiesel, aqui, maisBarato, postoAqui } from './diesel'
import { peso } from './ficha'
import { ehTrocaDeOleo, nomesOleo } from '../dominio/oleo'
import { AbastecerDeposito } from './deposito'
import { EscolheOleos } from './oleo'
import { Gasto, TIPOS, nomeTipo } from './gasto'
import { CampoForma, exigeForma } from './notas'
import { Aviso, Consulta, Escolha, ordena, type Item } from './oficina'
import { Comparar, paraViagem } from './rotas'

function useMeu() {
  const { d, s } = useApp()
  const atual = d.viagens.find(v => v.status === 'em_andamento')
  const cams = meusCaminhoes(d, s.motorista_id)
  return { atual, cam: cams[0], cams, eu: d.motoristas.find(m => m.id === s.motorista_id), proximas: d.viagens.filter(v => v.status === 'planejada').sort((a, b) => a.data_saida.localeCompare(b.data_saida)) }
}
const Trajeto = ({ v }: { v: Viagem }) => <div className="trajeto"><i><b /></i><span>{v.origem}</span><span>{v.destino}</span></div>

function Lancar({ tipo, fechar }: { tipo: TipoLancamento; fechar(): void }) {
  const { api, s, d, fazer } = useApp(), { atual, cams } = useMeu(), [qual, setQual] = useState(cams[0]?.id), cam = cams.find(c => c.id === qual) ?? cams[0], mec = tipo === 'mecanica'
  const [servico, setServico] = useState<Item | null>(null), [quem, setQuem] = useState<Item | null>(null), oleo = mec && ehTrocaDeOleo(servico?.nome), [oleos, setOleos] = useState<Oleo[]>([])
  const f = useForm({ valor: '', litros: '', km: '', descricao: '', data: hoje(), vence: '', forma: '' }), [quemPagou, setQuemPagou] = useState<Pagador>('motorista')
  const [cheio, setCheio] = useState(true), [foto, setFoto] = useState<File | null>(null)
  const [posto, setPosto] = useState<Item | null>(null), [lugar, setLugar] = useState<[number, number] | null>(null), [gps, setGps] = useState<{ indo?: boolean; m?: string }>({})
  const previa = useMemo(() => foto ? URL.createObjectURL(foto) : '', [foto])
  const comb = tipo === 'combustivel', rev = !!d.servicos.find(x => x.id === servico?.id)?.conta_revisao, preco = ler(f.v.valor) / ler(f.v.litros)
  // Primeiro os postos do caminho desta viagem, do mais usado ao menos usado
  const postos = useMemo(() => { if (!comb) return []; const r = d.rotas.find(x => x.viagem_id === atual?.id), ps = r && decodifica(r.linha), no = (p: typeof d.postos[number]) => !!ps && p.lat != null && onde(ps, [+p.lat, +p.lon!]).foraKm < 3; return d.postos.filter(p => p.ativo).map(p => ({ p, no: no(p) })).sort((a, b) => +b.no - +a.no || b.p.n - a.p.n).map(x => x.p) }, [d, atual?.id, comb])
  const acha = async () => { setGps({ indo: true }); try { const p = await aqui(), x = postoAqui(d, p); setLugar(x?.lat != null ? [x.lat, x.lon!] : p); if (x) setPosto(x); setGps({ m: x ? '' : 'Não conheço o posto deste lugar. Escreva o nome uma vez e o app não pergunta mais.' }) } catch (e) { setGps({ m: (e as Error).message }) } }
  // Na viagem em andamento o vínculo é automático. Fora dela, a pessoa escolhe entre as recém-concluídas.
  const [escolhida, setEscolhida] = useState<string | null>(null), daAtual = !!atual && f.v.data >= atual.data_saida
  const feitas = daAtual ? [] : viagensParaGasto(d, s.motorista_id, cam!.id, f.v.data), viagem = daAtual ? atual!.id : escolhida === '' ? null : (feitas.find(v => v.id === escolhida) ?? feitas[0])?.id ?? null
  const outro = comb && preco > 3 && preco < 12 ? maisBarato(d, atual?.id ?? null, posto?.id, preco) : null
  return <Janela titulo={nomeTipo(tipo)} fechar={fechar} acao="Lançar gasto" enviar={async confira => {
    const id = crypto.randomUUID(), { valor, km, litros, forma } = junta({
      valor: () => f.num('valor', 'Valor pago', .01),
      km: () => comb || rev || oleo || f.v.km.trim() ? Math.round(f.num('km', 'Km do painel', 1)) : null,
      litros: () => comb ? f.num('litros', 'Litros', .1, 2000) : null,
      servico: () => { if (mec && !servico) throw new Falta('f-servico', 'Escolha o serviço feito.') },
      oleos: () => { if (oleo && !oleos.length) throw new Falta('f-oleos', 'Marque qual óleo foi trocado.') },
      quem: () => { if (mec && servico && !quem) throw new Falta('f-quem', 'Informe o mecânico ou a oficina.') },
      data: () => { if (f.v.data > hoje()) throw new Falta('f-data', 'A data não pode ser no futuro.') },
      vence: () => { if (quemPagou === 'empresa' && f.v.vence && f.v.vence < f.v.data) throw new Falta('f-vence', 'O vencimento não pode ser antes da compra.') }, forma: () => exigeForma(f.v.forma),
    })
    const avisos = [...valorGasto(valor, tipo),
      ...(comb ? diesel(valor, litros!, precoDiesel(d.lancamentos.filter(x => x.caminhao_id === cam!.id), d.parametros.preco_diesel), cam!.tanque_litros) : []),
      ...(km != null ? kmPainel(km, cam!.km_atual) : [])]
    confira(avisos)
    const l: Lancamento = { id, forma, pago_por: quemPagou, vencimento: quemPagou === 'empresa' && f.v.vence || null, caminhao_id: cam!.id, motorista_id: s.motorista_id, viagem_id: viagem, tipo, data: f.v.data, valor, litros, km, tanque_cheio: comb && cheio, descricao: (comb ? posto?.nome : f.v.descricao.trim()) || null, comprovante: foto ? `${s.motorista_id}/${id}.jpg` : null, ...(mec ? { servico_id: servico!.id, prestador_id: quem!.id, oleos: oleo ? oleos : null } : {}) }
    const b = foto ? await reduzir(foto) : null
    const cad = d.postos.find(p => p.id === posto?.id)
    await fazer(() => api.lancar(l, b, mec ? { oficina: { servico: servico!, prestador: quem! } } : posto ? { posto: { id: posto.id, nome: posto.nome, lat: cad?.lat ?? lugar?.[0] ?? null, lon: cad?.lon ?? lugar?.[1] ?? null } } : undefined), 'Gasto lançado')
  }}>
    {cams.length > 1 && <Campo obr r="Caminhão"><select value={cam!.id} onChange={e => setQual(e.target.value)}>{cams.map(c => <option key={c.id} value={c.id}>{c.placa} {c.modelo}</option>)}</select></Campo>}
    {mec && <><Escolha id="f-servico" obr r="Serviço feito" dica="Buscar ou incluir" itens={ordena(d.servicos).sort((a, b) => +ehTrocaDeOleo(b.nome) - +ehTrocaDeOleo(a.nome))} todos={d.servicos} v={servico} muda={setServico} incluir="s" />
      {oleo && <EscolheOleos v={oleos} muda={setOleos} />}
      {servico && <><Escolha id="f-quem" obr r="Mecânico ou oficina" dica="Buscar ou incluir" itens={ordena(d.prestadores)} todos={d.prestadores} v={quem} muda={setQuem} incluir="s" /><Aviso cam={cam!.id} servico={servico} em={f.v.data} mecanico={quem} /></>}</>}
    {feitas.length > 0 && <Campo obr r="De qual viagem é este gasto?"><select value={viagem ?? ''} onChange={e => setEscolhida(e.target.value)}>{feitas.map(v => <option key={v.id} value={v.id}>{v.destino}, chegou {dt(v.data_chegada ?? v.data_saida)}</option>)}<option value="">Nenhuma viagem</option></select></Campo>}
    {!daAtual && !viagem && quemPagou === 'motorista' && <p className="nota">Este gasto não está ligado a uma viagem, então não entra em nenhum acerto. Para receber de volta, avise o escritório.</p>}
    <Campo obr r="Valor pago"><Num {...f.liga('valor')} rs auto={!mec} /></Campo>
    {comb && <Campo obr r="Litros" dica={preco > 0 && isFinite(preco) ? <>{rs2(preco)} por litro{(preco < 3 || preco > 12) && <b> — confira os valores</b>}</> : null}><Num {...f.liga('litros')} /></Campo>}
    <Campo obr={comb || rev || oleo} r={comb || rev || oleo ? 'Km do painel' : 'Km do painel (opcional)'} dica={`${rev ? 'Serve para avisar a próxima revisão. ' : oleo ? 'Serve para avisar a próxima troca. ' : ''}Último registro: ${nu(cam!.km_atual)} km`}><Num {...f.liga('km')} /></Campo>
    {comb && <div className="linha" style={{ gap: 6, flexWrap: 'nowrap' }}><label className="check" style={{ flex: 1 }}>Completei o tanque<input type="checkbox" checked={cheio} onChange={e => setCheio(e.target.checked)} /></label><Info k="tanque" /></div>}
    {comb && <div className="pilha" style={{ gap: 8 }}>{!posto && <button type="button" className="bt" disabled={gps.indo} onClick={() => void acha()}>{gps.indo ? <span className="gira" /> : <Icone n="alvo" />}Usar o posto onde estou</button>}<Escolha r="Posto" dica="Buscar ou incluir" itens={postos} todos={d.postos} v={posto} muda={x => { setPosto(x); if (!x) setGps({}) }} incluir="s" sub={x => { const v = precoVale(d.postos.find(p => p.id === x.id)!, hoje()); return v != null && <small className="suave">{rs2(v)}</small> }} />
      {gps.m && <p className="suave p" role="status">{gps.m}</p>}
      {outro && <p className="nota">No {outro.nome}, neste mesmo caminho, a frota pagou {rs2(outro.preco!)} por litro. Fica para a próxima.</p>}</div>}
    <div className={comb ? '' : 'duas'}><Campo obr r="Data"><input type="date" max={hoje()} {...f.liga('data')} /></Campo>{!comb && <Campo r="Descrição (opcional)"><input {...f.liga('descricao')} /></Campo>}</div>
    <div className="com-i pilha" style={{ gap: 6 }}><Info k="quem_pagou" /><span className="rot">Quem pagou</span><Seg<Pagador> rotulo="Quem pagou" v={quemPagou} muda={setQuemPagou} itens={[['motorista', 'Eu paguei'], ['empresa', 'A empresa']]} /><small className="suave">{quemPagou === 'motorista' ? 'Com seu dinheiro ou com o adiantamento.' : tipo === 'pedagio' ? 'Inclui tag e vale-pedágio.' : 'Conta da empresa ou compra a prazo.'}</small></div>
    {quemPagou === 'empresa' && tipo !== 'pedagio' && <Campo r="Vencimento, se for a prazo"><input type="date" {...f.liga('vence')} /></Campo>}
    <CampoForma forma={f.liga('forma')} />
    <label className="foto">{previa ? <img src={previa} alt="" /> : <Icone n="camera" />}<span>{foto ? 'Comprovante anexado. Trocar foto' : 'Fotografar comprovante (opcional)'}</span><input id="foto" type="file" accept="image/*" onChange={e => setFoto(e.target.files?.[0] ?? null)} /></label>
  </Janela>
}

/** Cargas da viagem. O valor só chega do servidor quando o administrador libera aquele frete. */
function Cargas({ v }: { v: Viagem }) {
  const { d } = useApp(), cs = d.cargas.filter(c => c.viagem_id === v.id && (c.trecho || c.peso_t || c.valor != null))
  return cs.length ? <div className="cargas">{cs.map((c, i) => <div key={c.id}><span>{c.trecho ?? (cs.length > 1 ? `Carga ${i + 1}` : v.carga ?? 'Frete')}<small className="suave">{[c.peso_t && peso(c.peso_t), nomeForma(c.forma_pagamento), !!c.vale_pedagio && `vale-pedágio ${rs2(c.vale_pedagio)}`].filter(Boolean).join(', ')}</small></span>{c.valor != null && <b className="num">{rs2(c.valor)}</b>}</div>)}</div> : null
}

function KmJanela({ v, fechar }: { v: Viagem; fechar(): void }) {
  const { api, fazer, d } = useApp(), cam = d.caminhoes.find(c => c.id === v.caminhao_id), fim = v.status === 'em_andamento'
  const f = useForm({ km: '' }), rodou = ler(f.v.km) - (v.km_inicial ?? 0)
  return <Janela titulo={fim ? 'Concluir viagem' : 'Iniciar viagem'} fechar={fechar} acao={fim ? 'Concluir viagem' : 'Iniciar viagem'} enviar={async confira => {
    const km = Math.round(f.num('km', 'Km do painel', fim ? v.km_inicial! + 1 : 1))
    confira(fim ? kmRodado(km, v.km_inicial!, v.km_previsto + v.km_vazio) : kmPainel(km, cam?.km_atual ?? 0, 1000))
    await fazer(() => fim ? api.concluirViagem(v.id, km) : api.iniciarViagem(v.id, km), fim ? 'Viagem concluída' : 'Boa viagem!')
  }}>
    <Trajeto v={v} /><Campo obr r="Km do painel agora" dica={fim ? `Saiu com ${nu(v.km_inicial!)} km${rodou > 0 ? `. Rodou ${nu(rodou)} km` : ''}` : null}><Num {...f.liga('km')} auto /></Campo>
    {!fim && !!cam?.km_atual && <Alterado.Consumer>{alterou => <button type="button" className="bt" onClick={() => { alterou('f-km'); f.setV({ km: escreve(cam.km_atual) }) }}>É este mesmo: {nu(cam.km_atual)}</button>}</Alterado.Consumer>}
    {fim && <p className="suave p">Conclua ao voltar para a base, para contar o trecho vazio.</p>}
  </Janela>
}

function Inicio({ abastecer, folha }: { abastecer(): void; folha(): void }) {
  const { atual, cam, eu, proximas } = useMeu(), { d } = useApp(), ir = useNavigate()
  const [km, setKm] = useState<Viagem | null>(null), conf = d.acertos.filter(a => a.concorda == null), [ac, setAc] = useState<string | null>(null), aberto = d.acertos.find(a => a.viagem_id === ac)
  const rota = d.rotas.find(x => x.viagem_id === atual?.id), meus = d.lancamentos.filter(l => l.viagem_id === atual?.id), gasto = atual ? meus.reduce((a, l) => a + l.valor, 0) : 0
  const pago = atual ? meus.filter(l => l.pago_por === 'motorista').reduce((a, l) => a + l.valor, 0) : 0, adiantado = d.adiantamentos.filter(a => a.viagem_id === atual?.id).reduce((a, x) => a + x.valor, 0)
  const prox = atual ? undefined : proximas[0], depois = atual ? proximas : proximas.slice(1)
  // Vindo do botão de uma notificação: /?km=viagem inicia ou conclui; /?gasto=1 abre os tipos de gasto
  const [ps, setPs] = useSearchParams(), pedida = ps.get('km'), gastar = ps.has('gasto')
  useEffect(() => { if (!pedida && !gastar) return; const v = d.viagens.find(x => x.id === pedida); if (v && (v.status === 'em_andamento' || v.status === 'planejada' && !atual)) setKm(v); setPs({}, { replace: true }); if (gastar) folha() }, [pedida, gastar]) // eslint-disable-line
  return <>
    <div className="linha entre ola"><h1>Olá, {eu?.nome.split(' ')[0]}</h1>{cam && <Veiculo c={cam} classe="medio" />}</div>
    {!cam && <p className="nota">Você ainda não tem caminhão nem viagem programada. Fale com o administrador.</p>}
    {atual && <section className="atual"><Trajeto v={atual} /><p className="suave">{atual.carga ?? 'Carga não informada'}, {nu(atual.km_previsto + atual.km_vazio)} km ida e volta. Gastos lançados: {rs(gasto)}</p>
      <div className="linha">{cam && <button className="bt" style={{ flex: 1 }} onClick={abastecer}><Icone n="combustivel" />Abastecer</button>}<button className="bt" style={{ flex: 1 }} onClick={() => setKm(atual)}>Concluir viagem</button></div>
      <Recolhido titulo="Mapa, cargas e dinheiro"><div className="pilha">{rota && <RotaCartao rota={rota} viagem={atual.id} titulo={`${cidade(atual.origem)} a ${cidade(atual.destino)}`} caminhao={atual.caminhao_id} h={140} />}<Cargas v={atual} />{(adiantado > 0 || pago > 0) && <div className="duas"><div><p className="suave p">Adiantado a você</p><b className="num">{rs2(adiantado)}</b></div><div><p className="suave p">Você já pagou</p><b className="num">{rs2(pago)}</b></div></div>}<button className="bt" onClick={() => ir('/rota')}>{rota ? 'Ver rota' : 'Escolher rota'}</button></div></Recolhido></section>}
    {prox && <section className="atual"><p className="suave p">Próxima viagem, sai {dt(prox.data_saida)}</p><Trajeto v={prox} /><p className="suave">{prox.carga ?? 'Carga não informada'}, {nu(prox.km_previsto)} km</p><Cargas v={prox} /><button className="bt forte g" onClick={() => setKm(prox)}>Iniciar viagem</button></section>}
    {conf.map(a => <button className="papel fila cam convida" key={a.viagem_id} onClick={() => setAc(a.viagem_id)}><Icone n="acerto" /><div><h3>Confira seu acerto</h3><p className="suave p">{d.viagens.find(v => v.id === a.viagem_id)?.destino}, {a.saldo < 0 ? 'você devolve' : 'você recebe'} {rs2(Math.abs(a.saldo))}</p></div></button>)}
    <ConviteAvisos />
    {atual && <CartaoDiesel v={atual} recolhe />}
    {(depois.length > 0 || !atual && !prox) && <section className="papel entra apoio"><h2 style={{ marginBottom: 10 }}>{prox ? 'Depois' : 'Próximas viagens'}</h2>{depois.length ? depois.map(v => <div className="fila via" key={v.id}><div><h3>{v.destino}</h3><p className="suave p">Sai {dt(v.data_saida)}, {nu(v.km_previsto)} km{v.carga && `, ${v.carga}`}</p><Cargas v={v} /></div>{!atual && <button className="bt" onClick={() => setKm(v)}>Iniciar</button>}</div>) : <p className="suave">Nenhuma viagem programada.</p>}</section>}
    {km && <KmJanela v={km} fechar={() => setKm(null)} />}{aberto && <MeuAcerto a={aberto} fechar={() => setAc(null)} />}
  </>
}

function Rota() {
  const { api, d, fazer } = useApp(), { atual, cam, proximas } = useMeu(), v = atual ?? proximas[0], r = d.rotas.find(x => x.viagem_id === v?.id)
  const f = useForm({ origem: v?.origem ?? '', destino: v?.destino ?? '' }), [q, setQ] = useState<{ o: string; d: string; n: number } | null>(null), [erro, setErro] = useState(''), [outra, setOutra] = useState(false)
  const igual = (a: string, b: string) => semAcento(cidade(a)) === semAcento(cidade(b)), daViagem = !!v && !!q && igual(q.o, v.origem) && igual(q.d, v.destino)
  const buscar = () => { try { const o = f.txt('origem', 'Cidade de saída'), de = f.txt('destino', 'Cidade de destino'); setErro(''); setQ({ o, d: de, n: (q?.n ?? 0) + 1 }) } catch (e) { setErro((e as Error).message) } }
  if (!cam) return <p className="nota">Você precisa de um caminhão ou de uma viagem programada para comparar rotas.</p>
  return <>
    <h1>Rota</h1>
    {v && r && <section className="papel pilha"><div><h2>{v.destino}</h2><p className="suave p">{v === atual ? 'Viagem de agora' : `Sai ${dt(v.data_saida)}`}</p></div><RotaCartao rota={r} viagem={v.id} titulo={`${cidade(v.origem)} a ${cidade(v.destino)}`} caminhao={v.caminhao_id} h={220} /></section>}
    {v && r && <CartaoDiesel v={v} />}
    {r && !outra ? <button className="bt" onClick={() => setOutra(true)}>Comparar outro caminho</button> : <form className="papel pilha" onSubmit={e => { e.preventDefault(); buscar() }}><div><h2>Qual caminho sai mais barato?</h2><p className="suave p" style={{ marginTop: 4 }}>A conta usa a altura, o peso e o consumo do seu caminhão.</p></div><Cidade obr id="f-origem" r="Cidade de saída" v={f.v.origem} muda={x => f.setV(a => ({ ...a, origem: x }))} /><Cidade obr id="f-destino" r="Cidade de destino" v={f.v.destino} muda={x => f.setV(a => ({ ...a, destino: x }))} />{erro && <p className="erro" role="alert">{erro}</p>}<button className="bt forte g">Comparar rotas</button></form>}
    {q && <section className="papel"><Comparar key={q.n} cam={cam} origem={q.o} destino={q.d} acao="Usar nesta viagem" escolher={daViagem ? async o => { await fazer(() => api.escolherRota(paraViagem(o, v!.id)), 'Rota escolhida'); setQ(null); setOutra(false); scrollTo({ top: 0, behavior: 'smooth' }) } : undefined} /></section>}
  </>
}

function Gastos() {
  const { d, s } = useApp(), [ab, setAb] = useState<Lancamento | null>(null), [ps, setPs] = useSearchParams(), [ac, setAc] = useState<string | null>(null), pedido = ps.get('acerto'), [tudo, setTudo] = useState(false)
  // Aberto pelo aviso: /gastos?acerto=viagem
  useEffect(() => { if (!pedido) return; if (d.acertos.some(a => a.viagem_id === pedido)) setAc(pedido); setPs({}, { replace: true }) }, [pedido]) // eslint-disable-line
  const ls = [...d.lancamentos].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 60), as = [...d.acertos].sort((a, b) => b.fechado_em.localeCompare(a.fechado_em)).slice(0, 12), a = d.acertos.find(x => x.viagem_id === ac)
  const eu = d.motoristas.find(m => m.id === s.motorista_id), dirige = eu?.dirige !== false
  if (!dirige) return <><h1>Registros</h1><Registros /></>
  // Um bloco por viagem, com o total de tudo que foi lançado nela
  const porViagem = [...ls.reduce((m, l) => m.set(l.viagem_id ?? '', [...(m.get(l.viagem_id ?? '') ?? []), l]), new Map<string, Lancamento[]>())]
  const rotulo = (id: string) => { const v = d.viagens.find(x => x.id === id); return v ? `${cidade(v.destino)}, ${dt(v.data_saida)}` : 'Fora de viagem' }
  const total = (id: string) => d.lancamentos.filter(l => (l.viagem_id ?? '') === id).reduce((s, l) => s + l.valor, 0)
  return <><h1>Gastos e acertos</h1>
    {as.length > 0 && <section className="papel apoio"><T k="meu_acerto" t="Meus acertos" />{as.slice(0, tudo ? undefined : 3).map(x => <button className="fila via" key={x.viagem_id} onClick={() => setAc(x.viagem_id)}><div><h3>{d.viagens.find(v => v.id === x.viagem_id)?.destino ?? 'Viagem'}</h3><p className="suave p">{x.saldo < 0 ? 'Você devolve' : 'Você recebe'}</p></div><div className="dir"><b className="num" style={{ fontSize: 19 }}>{rs2(Math.abs(x.saldo))}</b><div style={{ marginTop: 4 }}><SeloAcerto a={x} /></div></div></button>)}{!tudo && as.length > 3 && <button className="bt" style={{ marginTop: 10 }} onClick={() => setTudo(true)}>Ver mais {as.length - 3}</button>}</section>}
    <section className="papel entra"><h2>Lançamentos</h2><p className="suave p" style={{ margin: '2px 0 6px' }}>Toque para ver a foto, corrigir ou apagar. Vale por 24 horas. Nada pode ficar de fora: é o que mostra se o frete pagou a viagem.</p>{ls.length ? porViagem.map(([vid, xs]) => <Fragment key={vid}><h3 className="grupo-t"><span>{rotulo(vid)}</span><span className="suave num">{rs2(total(vid))}</span></h3>{xs.map(l => <button className="fila via" key={l.id} onClick={() => setAb(l)}><div><h3>{l.deposito_id ? 'Depósito da empresa' : d.servicos.find(x => x.id === l.servico_id)?.nome ?? nomeTipo(l.tipo)}</h3><p className="suave p">{[dt(l.data), nomesOleo(l.oleos), d.prestadores.find(x => x.id === l.prestador_id)?.nome, l.litros && `${nu(l.litros)} litros`, l.descricao, !l.deposito_id && l.pago_por === 'empresa' && 'pago pela empresa', l.comprovante && 'com foto'].filter(Boolean).join(', ')}</p></div><div className="dir"><b className="num" style={{ fontSize: 19 }}>{l.deposito_id ? `${nu(l.litros!)} L` : rs2(l.valor)}</b>{l.pendente && <><br /><span className="selo limite">Aguardando sinal</span></>}</div></button>)}</Fragment>) : <p className="suave">Nenhum gasto lançado ainda.</p>}</section>
    {eu?.opera && <Registros />}
    {ab && <Gasto l={ab} fechar={() => setAb(null)} />}{a && <MeuAcerto a={a} fechar={() => setAc(null)} />}</>
}

export function AppMotorista() {
  const { pathname } = useLocation(), { d, s } = useApp(), eu = d.motoristas.find(m => m.id === s.motorista_id), dirige = eu?.dirige !== false, opera = !!eu?.opera
  // O operador vê só as obras. Quem faz as duas coisas ganha uma aba a mais.
  const abas: [string, string, string][] = !dirige ? [['/', 'Obra', 'obra'], ['/gastos', 'Registros', 'lista']] : [['/', 'Viagem', 'viagem'], ...(opera ? [['/obra', 'Obra', 'obra'] as [string, string, string]] : []), ['/rota', 'Rota', 'rota'], ['/gastos', 'Gastos', 'lista']]
  // "Lançar gasto" fica fixo sobre a barra: é o que o motorista mais faz, e não pode depender de rolar a tela
  const { cam, cams } = useMeu(), temDep = d.depositos.some(x => x.ativo), fixo = dirige && !!cam && (pathname === '/' || pathname === '/gastos')
  const [folha, setFolha] = useState<'' | 'tudo' | 'diesel'>(''), [tipo, setTipo] = useState<TipoLancamento | null>(null), [dep, setDep] = useState(false), [ver, setVer] = useState(false)
  const lancar = (t: TipoLancamento) => { setFolha(''); setTipo(t) }, abre = () => setFolha('tudo'), abastecer = () => temDep ? setFolha('diesel') : lancar('combustivel')
  return <div className={'mot' + (fixo ? ' com-fixo' : '')}><Cabecalho />
    <main className="miolo" key={pathname}><NaoEnviados /><Routes><Route path="/" element={dirige ? <Inicio abastecer={abastecer} folha={abre} /> : <MinhasObras />} />{dirige && opera && <Route path="/obra" element={<MinhasObras />} />}{dirige && <Route path="/rota" element={<Rota />} />}<Route path="/gastos" element={<Gastos />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes></main>
    {fixo && <div className="fixo"><button className="bt forte g" onClick={abre}><Icone n="mais" />Lançar gasto</button></div>}
    {folha && cam && <Janela titulo={folha === 'diesel' ? 'Abastecer' : 'Lançar gasto'} fechar={() => setFolha('')}><div className="gastos">{TIPOS.slice(0, 1).map(([t]) => <button type="button" key={t} onClick={() => lancar(t)}><IconeMenu n={t} />{temDep ? 'Abastecer em posto' : 'Abastecimento'}</button>)}{temDep && <button type="button" onClick={() => { setFolha(''); setDep(true) }}><IconeMenu n="deposito" />Abastecer no depósito</button>}{folha === 'tudo' && TIPOS.slice(1).map(([t, n]) => <button type="button" key={t} onClick={() => lancar(t)}><IconeMenu n={t} />{n}</button>)}</div>{folha === 'tudo' && <button type="button" className="bt" onClick={() => { setFolha(''); setVer(true) }}><Icone n="mecanica" />Vai consertar? Compare mecânicos</button>}</Janela>}
    {ver && cam && <Janela titulo="Antes do conserto" fechar={() => setVer(false)}><Consulta cam={cam.id} /></Janela>}{tipo && cam && <Lancar tipo={tipo} fechar={() => setTipo(null)} />}{dep && <AbastecerDeposito cams={cams} maqs={[]} fechar={() => setDep(false)} />}
    <Nav itens={abas} /><CaixaAvisos /></div>
}

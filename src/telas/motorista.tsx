import { useEffect, useMemo, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Info, T } from '../ajuda'
import { compararRotas, consumoDe } from '../dominio/custos'
import type { Lancamento, OpcaoRota, Pagador, TipoLancamento, Viagem } from '../dominio/tipos'
import { hoje } from '../dados/api'
import { Campo, Icone, Janela, Nav, Num, Placa, Seg, dt, escreve, ler, nu, rs, rs2, tempo, useApp, useForm } from '../ui'
import { CaixaAvisos, ConviteAvisos } from '../avisos'
import { Cabecalho } from '../cabecalho'
import { MeuAcerto, SeloAcerto, nomeForma } from './acerto'
import { peso } from './ficha'
import { Gasto, TIPOS, nomeTipo } from './gasto'
import { Aviso, Consulta, Escolha, ordena, type Item } from './oficina'

function useMeu() {
  const { d, s } = useApp()
  const atual = d.viagens.find(v => v.status === 'em_andamento')
  const idCam = atual?.caminhao_id ?? d.atribuicoes.find(a => a.motorista_id === s.motorista_id && !a.fim)?.caminhao_id
  return { atual, cam: d.caminhoes.find(c => c.id === idCam), eu: d.motoristas.find(m => m.id === s.motorista_id), proximas: d.viagens.filter(v => v.status === 'planejada').sort((a, b) => a.data_saida.localeCompare(b.data_saida)) }
}
const Trajeto = ({ v }: { v: Viagem }) => <div className="trajeto"><i><b /></i><span>{v.origem}</span><span>{v.destino}</span></div>

/** Reduz a foto para caber em internet ruim. */
async function reduzir(f: File): Promise<Blob> {
  const b = await createImageBitmap(f), k = Math.min(1, 1400 / Math.max(b.width, b.height)), c = document.createElement('canvas')
  c.width = b.width * k; c.height = b.height * k; c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height)
  return new Promise((ok, no) => c.toBlob(x => x ? ok(x) : no(new Error('Não foi possível ler a foto.')), 'image/jpeg', .75))
}

function Lancar({ tipo, fechar }: { tipo: TipoLancamento; fechar(): void }) {
  const { api, s, d, fazer } = useApp(), { atual, cam } = useMeu(), mec = tipo === 'mecanica'
  const [servico, setServico] = useState<Item | null>(null), [quem, setQuem] = useState<Item | null>(null)
  const f = useForm({ valor: '', litros: '', km: '', descricao: '', data: hoje(), vence: '' }), [quemPagou, setQuemPagou] = useState<Pagador>('motorista')
  const [cheio, setCheio] = useState(true), [foto, setFoto] = useState<File | null>(null)
  const previa = useMemo(() => foto ? URL.createObjectURL(foto) : '', [foto])
  const comb = tipo === 'combustivel', rev = !!d.servicos.find(x => x.id === servico?.id)?.conta_revisao, preco = ler(f.v.valor) / ler(f.v.litros)
  return <Janela titulo={nomeTipo(tipo)} fechar={fechar} acao="Lançar gasto" enviar={async () => {
    const id = crypto.randomUUID(), valor = f.num('valor', 'Valor pago', .01)
    const km = comb || rev || f.v.km.trim() ? Math.round(f.num('km', 'Km do painel', 1)) : null
    if (km != null && km < cam!.km_atual - 3000) throw new Error(`O km parece baixo. O último registro do caminhão foi ${nu(cam!.km_atual)}.`)
    if (mec && !servico) throw new Error('Escolha o serviço feito.')
    if (mec && !quem) throw new Error('Informe o mecânico ou a oficina.')
    if (f.v.data > hoje()) throw new Error('A data não pode ser no futuro.')
    if (quemPagou === 'empresa' && f.v.vence && f.v.vence < f.v.data) throw new Error('O vencimento não pode ser antes da compra.')
    const l: Lancamento = { id, pago_por: quemPagou, vencimento: quemPagou === 'empresa' && f.v.vence || null, caminhao_id: cam!.id, motorista_id: s.motorista_id, viagem_id: atual && f.v.data >= atual.data_saida ? atual.id : null, tipo, data: f.v.data, valor, litros: comb ? f.num('litros', 'Litros', .1, 2000) : null, km, tanque_cheio: comb && cheio, descricao: f.v.descricao.trim() || null, comprovante: foto ? `${s.motorista_id}/${id}.jpg` : null, ...(mec ? { servico_id: servico!.id, prestador_id: quem!.id } : {}) }
    const b = foto ? await reduzir(foto) : null
    await fazer(() => api.lancar(l, b, mec ? { servico: servico!, prestador: quem! } : undefined), 'Gasto lançado')
  }}>
    {mec && <><Escolha r="Serviço feito" dica="Buscar ou incluir" itens={ordena(d.servicos)} todos={d.servicos} v={servico} muda={setServico} incluir="s" />
      {servico && <><Escolha r="Mecânico ou oficina" dica="Buscar ou incluir" itens={ordena(d.prestadores)} todos={d.prestadores} v={quem} muda={setQuem} incluir="s" /><Aviso cam={cam!.id} servico={servico} em={f.v.data} mecanico={quem} /></>}</>}
    <Campo r="Valor pago"><Num {...f.liga('valor')} rs auto={!mec} /></Campo>
    {comb && <Campo r="Litros" dica={preco > 0 && isFinite(preco) ? <>{rs2(preco)} por litro{(preco < 3 || preco > 12) && <b> — confira os valores</b>}</> : null}><Num {...f.liga('litros')} /></Campo>}
    <Campo r={comb || rev ? 'Km do painel' : 'Km do painel (opcional)'} dica={`${rev ? 'Serve para avisar a próxima revisão. ' : ''}Último registro: ${nu(cam!.km_atual)} km`}><Num {...f.liga('km')} /></Campo>
    {comb && <div className="linha" style={{ gap: 6, flexWrap: 'nowrap' }}><label className="check" style={{ flex: 1 }}>Completei o tanque<input type="checkbox" checked={cheio} onChange={e => setCheio(e.target.checked)} /></label><Info k="tanque" /></div>}
    <div className="duas"><Campo r="Data"><input type="date" max={hoje()} {...f.liga('data')} /></Campo><Campo r={comb ? 'Posto (opcional)' : 'Descrição (opcional)'}><input {...f.liga('descricao')} /></Campo></div>
    <div className="com-i pilha" style={{ gap: 6 }}><Info k="quem_pagou" /><span className="rot">Quem pagou</span><Seg<Pagador> rotulo="Quem pagou" v={quemPagou} muda={setQuemPagou} itens={[['motorista', 'Eu paguei'], ['empresa', 'A empresa']]} /><small className="suave">{quemPagou === 'motorista' ? 'Com seu dinheiro ou com o adiantamento.' : tipo === 'pedagio' ? 'Inclui tag e vale-pedágio.' : 'Conta da empresa ou compra a prazo.'}</small></div>
    {quemPagou === 'empresa' && tipo !== 'pedagio' && <Campo r="Vencimento, se for a prazo"><input type="date" {...f.liga('vence')} /></Campo>}
    <label className="foto">{previa ? <img src={previa} alt="" /> : <Icone n="camera" />}<span>{foto ? 'Comprovante anexado. Trocar foto' : 'Fotografar comprovante (opcional)'}</span><input id="foto" type="file" accept="image/*" onChange={e => setFoto(e.target.files?.[0] ?? null)} /></label>
  </Janela>
}

/** Cargas da viagem. O valor só chega do servidor quando o administrador libera aquele frete. */
function Cargas({ v }: { v: Viagem }) {
  const { d } = useApp(), cs = d.cargas.filter(c => c.viagem_id === v.id && (c.trecho || c.peso_t || c.valor != null))
  return cs.length ? <div className="cargas">{cs.map((c, i) => <div key={c.id}><span>{c.trecho ?? (cs.length > 1 ? `Carga ${i + 1}` : v.carga ?? 'Frete')}<small className="suave">{[c.peso_t && peso(c.peso_t), nomeForma(c.forma_pagamento), !!c.vale_pedagio && `vale-pedágio ${rs2(c.vale_pedagio)}`].filter(Boolean).join(', ')}</small></span>{c.valor != null && <b className="num">{rs2(c.valor)}</b>}</div>)}</div> : null
}

function KmJanela({ v, fechar }: { v: Viagem; fechar(): void }) {
  const { api, fazer } = useApp(), { cam } = useMeu(), fim = v.status === 'em_andamento'
  const f = useForm({ km: fim ? '' : escreve(cam?.km_atual) }), rodou = ler(f.v.km) - (v.km_inicial ?? 0)
  return <Janela titulo={fim ? 'Concluir viagem' : 'Iniciar viagem'} fechar={fechar} acao={fim ? 'Concluir viagem' : 'Iniciar viagem'} enviar={async () => {
    const km = Math.round(f.num('km', 'Km do painel', fim ? v.km_inicial! + 1 : 1))
    await fazer(() => fim ? api.concluirViagem(v.id, km) : api.iniciarViagem(v.id, km), fim ? 'Viagem concluída' : 'Boa viagem!')
  }}>
    <Trajeto v={v} /><Campo r="Km do painel agora" dica={fim ? `Saiu com ${nu(v.km_inicial!)} km${rodou > 0 ? `. Rodou ${nu(rodou)} km` : ''}` : null}><Num {...f.liga('km')} auto /></Campo>
    {fim && <p className="suave p">Conclua ao voltar para a base, para contar o trecho vazio.</p>}
  </Janela>
}

function Inicio() {
  const { atual, cam, eu, proximas } = useMeu(), { d } = useApp(), ir = useNavigate()
  const [tipo, setTipo] = useState<TipoLancamento | null>(null), [km, setKm] = useState<Viagem | null>(null), [ver, setVer] = useState(false), conf = d.acertos.filter(a => a.concorda == null), [ac, setAc] = useState<string | null>(null), aberto = d.acertos.find(a => a.viagem_id === ac)
  const meus = d.lancamentos.filter(l => l.viagem_id === atual?.id), gasto = atual ? meus.reduce((a, l) => a + l.valor, 0) : 0
  const pago = atual ? meus.filter(l => l.pago_por === 'motorista').reduce((a, l) => a + l.valor, 0) : 0, adiantado = d.adiantamentos.filter(a => a.viagem_id === atual?.id).reduce((a, x) => a + x.valor, 0)
  return <>
    <div className="linha entre"><h1>Olá, {eu?.nome.split(' ')[0]}</h1>{cam && <Placa p={cam.placa} />}</div>
    {conf.map(a => <button className="papel fila cam convida" key={a.viagem_id} onClick={() => setAc(a.viagem_id)}><Icone n="acerto" /><div><h3>Confira seu acerto</h3><p className="suave p">{d.viagens.find(v => v.id === a.viagem_id)?.destino}, {a.saldo < 0 ? 'você devolve' : 'você recebe'} {rs2(Math.abs(a.saldo))}</p></div></button>)}
    {!cam && <p className="nota">Nenhum caminhão está atribuído a você. Fale com o administrador da frota.</p>}
    {atual && <section className="atual"><Trajeto v={atual} /><p className="suave">{atual.carga ?? 'Carga não informada'}, {nu(atual.km_previsto + atual.km_vazio)} km ida e volta. Gastos lançados: {rs(gasto)}</p><Cargas v={atual} />{(adiantado > 0 || pago > 0) && <div className="duas"><div><p className="suave p">Adiantado a você</p><b className="num">{rs2(adiantado)}</b></div><div><p className="suave p">Você já pagou</p><b className="num">{rs2(pago)}</b></div></div>}<div className="linha"><button className="bt forte" style={{ flex: 1 }} onClick={() => setKm(atual)}>Concluir viagem</button><button className="bt" onClick={() => ir('/rota')}>Ver rota</button></div></section>}
    {cam && <section className="pilha"><h2>Lançar gasto</h2><div className="gastos">{TIPOS.map(([t, n]) => <button key={t} onClick={() => setTipo(t)}><Icone n={t} />{n}</button>)}</div><button className="bt" onClick={() => setVer(true)}><Icone n="mecanica" />Vai consertar? Compare mecânicos</button></section>}
    <section className="papel entra"><h2 style={{ marginBottom: 10 }}>Próximas viagens</h2>{proximas.length ? proximas.map(v => <div className="fila via" key={v.id}><div><h3>{v.destino}</h3><p className="suave p">Sai {dt(v.data_saida)}, {nu(v.km_previsto)} km{v.carga && `, ${v.carga}`}</p><Cargas v={v} /></div>{!atual && <button className="bt forte" onClick={() => setKm(v)}>Iniciar</button>}</div>) : <p className="suave">Nenhuma viagem programada.</p>}</section>
    {ver && cam && <Janela titulo="Antes do conserto" fechar={() => setVer(false)}><Consulta cam={cam.id} /></Janela>}{tipo && <Lancar tipo={tipo} fechar={() => setTipo(null)} />}{km && <KmJanela v={km} fechar={() => setKm(null)} />}{aberto && <MeuAcerto a={aberto} fechar={() => setAc(null)} />}
  </>
}

function Rota() {
  const { api, d } = useApp(), { atual, cam, proximas } = useMeu(), v = atual ?? proximas[0]
  const f = useForm({ origem: v?.origem ?? '', destino: v?.destino ?? '' })
  const [r, setR] = useState<OpcaoRota[] | null>(null), [erro, setErro] = useState(''), [indo, setIndo] = useState(false), [feito, setFeito] = useState({ o: '', d: '' })
  const consumo = cam ? consumoDe(cam, d.lancamentos.filter(l => l.caminhao_id === cam.id)) : 3
  const ord = useMemo(() => r && compararRotas(r, consumo, d.parametros.preco_diesel), [r, consumo, d])
  const certas = ord?.filter(x => !x.incerto) ?? [], max = Math.max(...(ord ?? []).map(x => x.custo), 1), eco = certas.length > 1 ? certas.at(-1)!.custo - certas[0].custo : 0
  const buscar = async () => { setErro(''); setIndo(true); try { const o = f.txt('origem', 'Saída'), de = f.txt('destino', 'Destino'); setR(await api.rotas(o, de, cam!)); setFeito({ o, d: de }) } catch (e) { setErro((e as Error).message); setR(null) } finally { setIndo(false) } }
  if (!cam) return <p className="nota">Você precisa de um caminhão atribuído para comparar rotas.</p>
  return <>
    <h1>Rota mais barata</h1>
    <form className="papel pilha" onSubmit={e => { e.preventDefault(); void buscar() }}><Campo r="Saída"><input {...f.liga('origem')} /></Campo><Campo r="Destino"><input {...f.liga('destino')} /></Campo><button className="bt forte g" disabled={indo}>{indo ? <><span className="gira" />Calculando</> : 'Comparar rotas'}</button></form>
    {erro && <p className="erro" role="alert">{erro}</p>}
    {ord && <>
      <p>{eco > 1 ? <>A melhor opção economiza até <b>{rs(eco)}</b> por trecho.</> : 'As opções têm custo parecido.'} Conta feita com {nu(consumo, 2)} km/l e diesel a {rs2(d.parametros.preco_diesel)}.</p>
      <div className="legenda"><span><i className="cor" style={{ background: 'var(--combustivel)' }} />Diesel</span><span><i className="cor" style={{ background: 'var(--pedagio)' }} />Pedágio</span></div>
      {ord.map((x, i) => <section key={i} className={'papel pilha rota' + (i === 0 && !x.incerto ? ' melhor' : '')} style={{ gap: 10 }}>
        <div className="linha entre"><div>{i === 0 && !x.incerto && <b style={{ color: 'var(--link)' }}>Menor custo</b>}<h3>{x.nome}</h3></div><b className="num" style={{ fontSize: 26 }}>{x.incerto ? 'a partir de ' : ''}{rs(x.custo)}</b></div>
        <div className="mini"><i style={{ width: x.combustivel / max * 100 + '%', background: 'var(--combustivel)' }} />{!!x.pedagio && <i style={{ width: x.pedagio / max * 100 + '%', background: 'var(--pedagio)' }} />}</div>
        <p className="suave">{nu(x.km)} km, {tempo(x.minutos)}. Diesel {rs(x.combustivel)}, {x.incerto ? 'pedágio com valor não informado' : x.pedagio ? `pedágio ${rs(x.pedagio)}` : 'sem pedágio'}</p>
        {!x.caminhao && <p className="p" style={{ color: 'var(--aviso)' }}>Rota calculada para carro: confirme altura, peso e restrição de caminhões.</p>}
        <a className="bt" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${encodeURIComponent(feito.o)}&destination=${encodeURIComponent(feito.d)}${x.temPedagio ? '' : '&avoid=tolls'}`}>Abrir no Google Maps</a></section>)}
      <p className="suave p">{api.demo ? 'Rotas simuladas nesta demonstração. No app publicado, os dados vêm do Google Maps.' : 'Dados: Google Maps.'} O pedágio é estimado: tarifa de carro vezes {cam.eixos} eixos. O Google Maps pode sugerir outro caminho ao abrir; confira se é o escolhido.</p></>}
  </>
}

function Gastos() {
  const { d } = useApp(), [ab, setAb] = useState<Lancamento | null>(null), [ps, setPs] = useSearchParams(), [ac, setAc] = useState<string | null>(null), pedido = ps.get('acerto'), [tudo, setTudo] = useState(false)
  // Aberto pelo aviso: /gastos?acerto=viagem
  useEffect(() => { if (!pedido) return; if (d.acertos.some(a => a.viagem_id === pedido)) setAc(pedido); setPs({}, { replace: true }) }, [pedido]) // eslint-disable-line
  const ls = [...d.lancamentos].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 60), as = [...d.acertos].sort((a, b) => b.fechado_em.localeCompare(a.fechado_em)).slice(0, 12), a = d.acertos.find(x => x.viagem_id === ac)
  return <><h1>Gastos e acertos</h1>
    {as.length > 0 && <section className="papel"><T k="acerto" t="Meus acertos" />{as.slice(0, tudo ? undefined : 3).map(x => <button className="fila via" key={x.viagem_id} onClick={() => setAc(x.viagem_id)}><div><h3>{d.viagens.find(v => v.id === x.viagem_id)?.destino ?? 'Viagem'}</h3><p className="suave p">{x.saldo < 0 ? 'Você devolve' : 'Você recebe'}</p></div><div className="dir"><b className="num" style={{ fontSize: 19 }}>{rs2(Math.abs(x.saldo))}</b><div style={{ marginTop: 4 }}><SeloAcerto a={x} /></div></div></button>)}{!tudo && as.length > 3 && <button className="bt" style={{ marginTop: 10 }} onClick={() => setTudo(true)}>Ver mais {as.length - 3}</button>}</section>}
    <section className="papel entra"><h2>Lançamentos</h2><p className="suave p" style={{ margin: '2px 0 6px' }}>Toque para ver a foto, corrigir ou apagar. Vale por 24 horas.</p>{ls.length ? ls.map(l => <button className="fila via" key={l.id} onClick={() => setAb(l)}><div><h3>{d.servicos.find(x => x.id === l.servico_id)?.nome ?? nomeTipo(l.tipo)}</h3><p className="suave p">{[dt(l.data), d.prestadores.find(x => x.id === l.prestador_id)?.nome, l.litros && `${nu(l.litros)} litros`, l.descricao, l.pago_por === 'empresa' && 'pago pela empresa', l.comprovante && 'com foto'].filter(Boolean).join(', ')}</p></div><div className="dir"><b className="num" style={{ fontSize: 19 }}>{rs2(l.valor)}</b>{l.pendente && <><br /><span className="selo limite">Aguardando sinal</span></>}</div></button>) : <p className="suave">Nenhum gasto lançado ainda.</p>}</section>
    {ab && <Gasto l={ab} fechar={() => setAb(null)} />}{a && <MeuAcerto a={a} fechar={() => setAc(null)} />}</>
}

export function AppMotorista() {
  const { pathname } = useLocation()
  return <div className="mot"><Cabecalho />
    <main className="miolo" key={pathname}>{pathname === '/' && <ConviteAvisos />}<Routes><Route path="/" element={<Inicio />} /><Route path="/rota" element={<Rota />} /><Route path="/gastos" element={<Gastos />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes></main>
    <Nav itens={[['/', 'Viagem', 'viagem'], ['/rota', 'Rota', 'rota'], ['/gastos', 'Gastos', 'lista']]} /><CaixaAvisos /></div>
}

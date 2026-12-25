import { useMemo, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { GRUPOS, analisarViagem, parcelaNoMes, situacao, calcular, consumoDe, consumoReal, precoDiesel, provisaoKm, semCustoCaminhao, semCustoMotorista, type AnaliseViagem, type Grupo, type Resultado } from '../dominio/custos'
import { FORMAS, type FormaPagamento } from '../dominio/tipos'
import type { Caminhao, Dados, Financiamento, Motorista, Viagem } from '../dominio/tipos'
import { hoje } from '../dados/api'
import { BarraCusto, Campo, Icone, Janela, Legenda, Nav, Num, Placa, Seg, Selo, Valor, dt, escreve, ler, nu, pct, rs, rs2, useApp, useForm } from '../ui'
import { nomeTipo } from './motorista'

const nomeDe = (d: Dados, id: string) => d.motoristas.find(m => m.id === id)?.nome ?? 'Sem motorista'
const camDe = (d: Dados, id: string) => d.caminhoes.find(c => c.id === id)!
const atrasDe = (dias: number) => { const x = new Date(); x.setDate(x.getDate() - dias); return x.toLocaleDateString('sv-SE') }
const somar = (as: AnaliseViagem[]) => {
  const g = Object.fromEntries(GRUPOS.map(([k]) => [k, as.reduce((s, a) => s + a.grupos[k], 0)])) as Record<Grupo, number>
  return { g, frete: as.reduce((s, a) => s + (a.frete ?? 0), 0), total: as.reduce((s, a) => s + a.total, 0), km: as.reduce((s, a) => s + a.km, 0) }
}
const Periodo = ({ v, muda }: { v: number; muda(n: number): void }) => <Seg rotulo="Período" v={v} muda={muda} itens={[[30, '30 dias'], [60, '60 dias'], [90, '90 dias']]} />

function Painel() {
  const { d } = useApp(), ir = useNavigate(), [dias, setDias] = useState(60), [ab, setAb] = useState<Viagem | null>(null), [todos, setTodos] = useState(false)
  const as = useMemo(() => d.viagens.filter(v => v.status === 'concluida' && (v.data_chegada ?? v.data_saida) >= atrasDe(dias)).map(v => analisarViagem(v, d)).filter(a => a.frete != null), [d, dias])
  const t = somar(as), ruins = as.filter(a => a.veredito === 'prejuizo').sort((a, b) => a.lucro - b.lucro)
  const frota = d.caminhoes.map(c => { const x = somar(as.filter(a => a.viagem.caminhao_id === c.id)); return { c, ...x, res: x.frete - x.total } }).filter(x => x.km).sort((a, b) => a.res / a.km - b.res / b.km)
  const max = Math.max(...frota.map(x => Math.max(x.total, x.frete) / x.km), .01) * 1.03
  const alertas = [
    ...d.motoristas.filter(m => m.ativo && m.cnh_validade && m.cnh_validade < atrasDe(-30)).map(m => ({ k: m.id, t: `CNH de ${m.nome} ${m.cnh_validade! < hoje() ? 'venceu' : 'vence'} em ${dt(m.cnh_validade!)}`, p: '/motoristas' })),
    ...d.caminhoes.flatMap(c => { const r = consumoReal(d.lancamentos.filter(l => l.caminhao_id === c.id)); return r && r < c.consumo_kml * .92 ? [{ k: c.id, t: `${c.placa} está fazendo ${nu(r, 2)} km/l. O esperado é ${nu(c.consumo_kml, 2)}`, p: '/frota' }] : [] }),
    ...d.financiamentos.flatMap(f => { const s = situacao(f, hoje()), c = camDe(d, f.caminhao_id); return s.proximo && s.proximo <= atrasDe(-5) ? [{ k: 'f' + c.id, t: `Parcela de ${rs(s.parcela)} do ${c.placa} vence em ${dt(s.proximo)}`, p: '/frota' }] : [] })]
  return <>
    <div className="linha entre"><h1>{!as.length ? 'Nenhum frete concluído no período' : ruins.length ? `${ruins.length} de ${as.length} fretes deram prejuízo` : `Os ${as.length} fretes se pagaram`}</h1><Periodo v={dias} muda={setDias} /></div>
    {!as.length ? <section className="papel pilha"><p>Os resultados aparecem quando houver viagens concluídas com valor de frete.</p><div><button className="bt forte" onClick={() => ir('/viagens')}>Ir para viagens</button></div></section> : <>
      <section className="heroi"><div><p className="suave">{t.frete < t.total ? 'Prejuízo no período' : 'Sobrou no período'}</p><p className="num grande" style={{ color: t.frete < t.total ? '#ff9088' : undefined }}><Valor n={Math.abs(t.frete - t.total)} /></p></div>
        <div className="pilha" style={{ gap: 8 }}><div className="prop"><i style={{ width: Math.min(100, t.total / t.frete * 100) + '%' }} /></div><p className="suave p">Os custos levaram {pct(t.total / t.frete)} dos fretes</p></div>
        <div className="tres"><div><p className="suave p">Fretes</p><p className="num"><Valor n={t.frete} /></p></div><div><p className="suave p">Custos</p><p className="num"><Valor n={t.total} /></p></div><div><p className="suave p">Custo por km</p><p className="num"><Valor n={t.total / t.km} f={rs2} /></p></div></div></section>
      <div className="grade"><section className="papel entra"><div className="pilha" style={{ gap: 10, marginBottom: 14 }}><h2>Custo e frete por km rodado</h2><Legenda /></div>
        {frota.map(x => <button className="fila cam" key={x.c.id} onClick={() => ir('/frota')}><Placa p={x.c.placa} /><div className="meio"><p className="p suave">{x.c.modelo}, custo {rs2(x.total / x.km)}</p><BarraCusto grupos={Object.fromEntries(GRUPOS.map(([k]) => [k, x.g[k] / x.km])) as Record<Grupo, number>} frete={x.frete / x.km} max={max} fmt={rs2} /></div><div className="dir"><b className="num" style={{ fontSize: 19, color: x.res < 0 ? 'var(--ruim)' : undefined }}>{rs(x.res)}</b><p className="p suave">margem {pct(x.res / x.frete)}</p></div></button>)}</section>
        <div className="pilha" style={{ gap: 24 }}><section className="papel"><h2 style={{ marginBottom: 12 }}>Fretes no prejuízo</h2>{ruins.length ? ruins.slice(0, todos ? undefined : 6).map(a => <button className="fila via" key={a.viagem.id} onClick={() => setAb(a.viagem)}><div><h3>{a.viagem.destino}</h3><p className="suave p">{camDe(d, a.viagem.caminhao_id).placa}, {dt(a.viagem.data_saida)}</p></div><div className="dir"><b className="num" style={{ color: 'var(--ruim)', fontSize: 19 }}>{rs(a.lucro)}</b><p className="p suave">mínimo era {rs(a.freteMinimo)}</p></div></button>) : <p className="suave">Nenhum no período.</p>}{ruins.length > 6 && <button className="bt" onClick={() => setTodos(!todos)}>{todos ? 'Mostrar menos' : `Ver os outros ${ruins.length - 6}`}</button>}</section>
          {alertas.length > 0 && <section className="papel"><h2 style={{ marginBottom: 12 }}>Precisa de atenção</h2>{alertas.map(a => <button className="fila" key={a.k} onClick={() => ir(a.p)}>{a.t}</button>)}</section>}</div></div></>}
    {ab && <Detalhe v={ab} fechar={() => setAb(null)} />}
  </>
}

const TabelaCusto = ({ r }: { r: Resultado }) => <table><tbody>{GRUPOS.map(([k, n]) => <tr key={k}><td><span className="linha" style={{ gap: 9, flexWrap: 'nowrap' }}><i className="cor" style={{ background: `var(--${k})` }} />{n}</span></td><td className="dir suave">{r.total ? pct(r.grupos[k] / r.total) : ''}</td><td className="dir num">{rs(r.grupos[k])}</td></tr>)}<tr className="total"><td>Custo total</td><td className="dir suave">{rs2(r.custoKm)}/km</td><td className="dir num">{rs(r.total)}</td></tr></tbody></table>

function Detalhe({ v, fechar, editar }: { v: Viagem; fechar(): void; editar?: () => void }) {
  const { d, api } = useApp(), a = analisarViagem(v, d), c = camDe(d, v.caminhao_id), ls = d.lancamentos.filter(l => l.viagem_id === v.id)
  const [foto, setFoto] = useState(''), ff = d.fretes.find(x => x.viagem_id === v.id)?.forma_pagamento, forma = FORMAS.find(x => x[0] === ff)?.[1]
  return <Janela titulo={`Viagem ${v.numero}: ${v.destino}`} fechar={fechar}>
    <div className="linha"><Placa p={c.placa} /><div style={{ flex: '1 1 160px' }}><p>{nomeDe(d, v.motorista_id)}</p><p className="suave p">{v.origem}, {dt(v.data_saida)}{v.data_chegada ? ` a ${dt(v.data_chegada)}` : ''}, {nu(a.km)} km no total</p></div><Selo v={a.veredito} previsto={v.status !== 'concluida'} /></div>
    <BarraCusto grupos={a.grupos} frete={a.frete} toque /><Legenda />
    {a.frete != null && <div className="linha entre"><div><p className="suave p">Frete{forma ? `, ${forma}` : ''}</p><b className="num" style={{ fontSize: 24 }}>{rs(a.frete)}</b></div><div><p className="suave p">{a.lucro < 0 ? 'Prejuízo' : 'Lucro'}</p><b className="num" style={{ fontSize: 24, color: a.lucro < 0 ? 'var(--ruim)' : 'var(--bom)' }}>{rs(Math.abs(a.lucro))}</b></div><div><p className="suave p">Frete mínimo</p><b className="num" style={{ fontSize: 24 }}>{rs(a.freteMinimo)}</b></div><div><p className="suave p">Para {nu(d.parametros.margem_alvo_pct)}% de margem</p><b className="num" style={{ fontSize: 24 }}>{rs(a.freteAlvo)}</b></div></div>}
    <TabelaCusto r={a} />
    {a.pedagioEstimado && <p className="nota">{v.status === 'concluida' ? 'O motorista não lançou pedágio. A conta usa o valor previsto.' : 'Pedágio ainda pelo valor previsto.'}</p>}
    <p className="suave p">Combustível calculado pelos km rodados e pela média do caminhão. Pneus e mecânica entram como reserva por km, não pela nota da oficina.</p>
    {ls.length > 0 && <div><h3 style={{ marginBottom: 8 }}>Lançados pelo motorista</h3>{ls.map(l => <div className="fila via" key={l.id}><div>{nomeTipo(l.tipo)} <span className="suave p">{dt(l.data)}{l.litros ? `, ${nu(l.litros)} litros` : ''}</span> {l.comprovante && <button type="button" className="bt txt" onClick={async () => setFoto(await api.linkComprovante(l.comprovante!) ?? 'x')}>Ver comprovante</button>}</div><span className="num">{rs2(l.valor)}</span></div>)}{foto && (foto === 'x' ? <p className="nota">Comprovante indisponível.</p> : <img src={foto} alt="Comprovante" style={{ maxWidth: '100%' }} />)}</div>}
    {editar && <button type="button" className="bt" onClick={editar}>Editar viagem</button>}
  </Janela>
}

function FormViagem({ v, base, fechar }: { v?: Viagem; base?: Partial<Record<string, string>>; fechar(): void }) {
  const { d, api, fazer } = useApp(), at = d.atribuicoes.find(a => !a.fim)
  const f = useForm({ caminhao: v?.caminhao_id ?? at?.caminhao_id ?? d.caminhoes[0]?.id ?? '', motorista: v?.motorista_id ?? at?.motorista_id ?? d.motoristas[0]?.id ?? '', origem: v?.origem ?? 'Curitiba, PR', destino: v?.destino ?? '', carga: v?.carga ?? '', data: v?.data_saida ?? hoje(), dias: escreve(v?.dias_previstos ?? 1), km: escreve(v?.km_previsto), vazio: escreve(v?.km_vazio ?? 0), pedagio: escreve(v?.pedagio_previsto ?? 0), frete: escreve(d.fretes.find(x => x.viagem_id === v?.id)?.valor), status: v?.status ?? 'planejada', forma: d.fretes.find(x => x.viagem_id === v?.id)?.forma_pagamento ?? '', ...base } as Record<string, string>)
  const troca = (id: string) => f.setV(x => ({ ...x, caminhao: id, motorista: d.atribuicoes.find(a => a.caminhao_id === id && !a.fim)?.motorista_id ?? x.motorista }))
  return <Janela titulo={v ? `Editar viagem ${v.numero}` : 'Nova viagem'} fechar={fechar} enviar={async () => {
    if (!f.v.caminhao || !f.v.motorista) throw new Error('Cadastre um caminhão e um motorista antes.')
    const x: Viagem = { ...(v ?? { id: crypto.randomUUID(), numero: 0, data_chegada: null, km_inicial: null, km_final: null }), caminhao_id: f.v.caminhao, motorista_id: f.v.motorista, origem: f.txt('origem', 'Saída'), destino: f.txt('destino', 'Destino'), carga: f.v.carga.trim() || null, status: f.v.status as Viagem['status'], data_saida: f.txt('data', 'Data de saída'), dias_previstos: Math.round(f.num('dias', 'Dias', 1, 90)), km_previsto: Math.round(f.num('km', 'Km carregado', 1, 20000)), km_vazio: Math.round(f.num('vazio', 'Km vazio', 0, 20000)), pedagio_previsto: f.num('pedagio', 'Pedágio previsto') }
    if (f.v.forma && !f.v.frete.trim()) throw new Error('Informe o valor do frete para registrar a forma de pagamento.')
    await fazer(() => api.salvarViagem(x, f.v.frete.trim() ? { valor: f.num('frete', 'Valor do frete'), forma: (f.v.forma || null) as FormaPagamento | null } : null), 'Viagem salva')
  }}>
    <div className="duas"><Campo r="Caminhão"><select id="f-cam" value={f.v.caminhao} onChange={e => troca(e.target.value)}>{d.caminhoes.filter(c => c.ativo || c.id === v?.caminhao_id).map(c => <option key={c.id} value={c.id}>{c.placa} {c.modelo}</option>)}</select></Campo>
      <Campo r="Motorista"><select {...f.liga('motorista')}>{d.motoristas.filter(m => m.ativo || m.id === v?.motorista_id).map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}</select></Campo>
      <Campo r="Saída"><input {...f.liga('origem')} /></Campo><Campo r="Destino"><input {...f.liga('destino')} placeholder="Cidade, UF" /></Campo>
      <Campo r="Km carregado"><Num {...f.liga('km')} /></Campo><Campo r="Km vazio (retorno)"><Num {...f.liga('vazio')} /></Campo>
      <Campo r="Pedágio previsto"><Num {...f.liga('pedagio')} rs /></Campo><Campo r="Valor do frete"><Num {...f.liga('frete')} rs /></Campo>
      <Campo r="Forma de pagamento do frete"><select {...f.liga('forma')}><option value="">Não definida</option>{FORMAS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
      <Campo r="Data de saída"><input type="date" {...f.liga('data')} /></Campo><Campo r="Dias de viagem"><Num {...f.liga('dias')} /></Campo>
      <Campo r="Carga"><input {...f.liga('carga')} /></Campo>{v && <Campo r="Situação" dica="Iniciar e concluir é feito pelo motorista, com o km do painel."><select {...f.liga('status')}><option value={v.status}>{SIT[v.status]}</option>{v.status !== 'cancelada' && <option value="cancelada">Cancelada</option>}</select></Campo>}</div>
  </Janela>
}
const SIT = { planejada: 'Planejada', em_andamento: 'Em andamento', concluida: 'Concluída', cancelada: 'Cancelada' }

function Viagens() {
  const { d } = useApp(), [st, setSt] = useState('todas'), [q, setQ] = useState(''), [ab, setAb] = useState<Viagem | null>(null), [ed, setEd] = useState<Viagem | 'nova' | null>(null), [n, setN] = useState(40)
  const vs = useMemo(() => d.viagens.filter(v => (st === 'todas' ? v.status !== 'cancelada' : v.status === st) && `${v.destino} ${v.origem} ${camDe(d, v.caminhao_id)?.placa} ${nomeDe(d, v.motorista_id)} ${v.numero}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.data_saida.localeCompare(a.data_saida)), [d, st, q])
  return <><div className="linha entre"><h1>Viagens</h1><button className="bt forte" onClick={() => setEd('nova')}><Icone n="mais" />Nova</button></div>
    <div className="linha"><div style={{ flex: '1 1 330px' }}><Seg<string> rotulo="Situação" v={st} muda={setSt} itens={[['todas', 'Todas'], ['planejada', 'Planejadas'], ['em_andamento', 'Rodando'], ['concluida', 'Concluídas']]} /></div><input id="busca" type="search" aria-label="Buscar viagem" placeholder="Buscar destino, placa ou motorista" value={q} onChange={e => setQ(e.target.value)} style={{ flex: '1 1 240px', width: 'auto' }} /></div>
    <section className="papel entra" key={st}><Legenda />{vs.slice(0, n).map((v, i) => { const a = analisarViagem(v, d); return <button className="fila cam" key={v.id} style={i ? {} : { marginTop: 14 }} onClick={() => setAb(v)}><Placa p={camDe(d, v.caminhao_id).placa} /><div className="meio"><h3>{v.destino}</h3><p className="suave p" style={{ marginBottom: 4 }}>{dt(v.data_saida)}, {nomeDe(d, v.motorista_id)}{v.status !== 'concluida' ? `. ${SIT[v.status]}` : ''}</p><BarraCusto grupos={a.grupos} frete={a.frete} /></div><div className="dir"><Selo v={a.veredito} previsto={v.status !== 'concluida'} />{a.frete != null && <p className="num" style={{ fontSize: 19, fontWeight: 700, marginTop: 5 }}>{rs(a.lucro)}</p>}</div></button> })}{!vs.length && <p className="suave" style={{ marginTop: 14 }}>Nenhuma viagem encontrada.</p>}{vs.length > n && <button className="bt" onClick={() => setN(n + 40)}>Mostrar mais</button>}</section>
    {ab && <Detalhe v={ab} fechar={() => setAb(null)} editar={() => { setEd(ab); setAb(null) }} />}{ed && <FormViagem v={ed === 'nova' ? undefined : ed} fechar={() => setEd(null)} />}</>
}

function Simulador() {
  const { d } = useApp(), [criar, setCriar] = useState(false)
  const f = useForm({ caminhao: d.caminhoes.find(c => c.ativo)?.id ?? '', destino: 'São Paulo, SP', km: '410', vazio: '410', dias: '3', pedagio: '270', frete: '6500' })
  const c = d.caminhoes.find(x => x.id === f.v.caminhao)
  if (!c) return <><h1>Simular frete</h1><p>Cadastre um caminhão para simular.</p></>
  const ls = d.lancamentos.filter(l => l.caminhao_id === c.id), mot = d.atribuicoes.find(a => a.caminhao_id === c.id && !a.fim)?.motorista_id, z = (k: keyof typeof f.v) => Math.max(0, ler(f.v[k]) || 0)
  const consumo = consumoDe(c, ls), diesel = precoDiesel(ls, d.parametros.preco_diesel), frete = z('frete')
  const r = calcular({ km: z('km'), kmVazio: z('vazio'), dias: Math.max(1, z('dias')), pedagioDespesas: z('pedagio'), frete: frete || null, consumo, precoDiesel: diesel, caminhao: d.caminhaoCustos.find(k => k.caminhao_id === c.id) ?? semCustoCaminhao(), motorista: d.motoristaCustos.find(m => m.motorista_id === mot) ?? semCustoMotorista(), parametros: d.parametros, parcelaMes: parcelaNoMes(d.financiamentos.find(x => x.caminhao_id === c.id), hoje()) })
  return <><h1>Simular frete</h1><div className="grade">
    <section className="papel pilha"><div className="linha entre"><div><p className="suave">{r.veredito === 'prejuizo' ? 'Prejuízo de' : 'Sobra'}</p><p className="num" style={{ fontSize: 48, fontWeight: 700, color: r.lucro < 0 ? 'var(--ruim)' : undefined }}>{r.frete ? <Valor n={Math.abs(r.lucro)} /> : '–'}</p></div><Selo v={r.veredito} previsto /></div><BarraCusto grupos={r.grupos} frete={r.frete} toque />
      <div className="linha entre"><div><p className="suave p">Frete mínimo, sem lucro</p><b className="num" style={{ fontSize: 26 }}>{rs(r.freteMinimo)}</b></div><div><p className="suave p">Para margem de {nu(d.parametros.margem_alvo_pct)}%</p><b className="num" style={{ fontSize: 26 }}>{rs(r.freteAlvo)}</b></div></div><TabelaCusto r={r} /><p className="suave p">{nu(consumo, 2)} km/l, diesel a {rs2(diesel)}, motorista {mot ? nomeDe(d, mot) : 'não atribuído (custo zero)'}.</p></section>
    <section className="papel pilha"><Campo r="Caminhão"><select {...f.liga('caminhao')}>{d.caminhoes.filter(x => x.ativo).map(x => <option key={x.id} value={x.id}>{x.placa} {x.modelo}</option>)}</select></Campo><Campo r="Destino"><input {...f.liga('destino')} /></Campo><div className="duas"><Campo r="Km carregado"><Num {...f.liga('km')} /></Campo><Campo r="Km vazio (retorno)"><Num {...f.liga('vazio')} /></Campo><Campo r="Pedágio total"><Num {...f.liga('pedagio')} rs /></Campo><Campo r="Dias de viagem"><Num {...f.liga('dias')} /></Campo></div><Campo r="Frete oferecido"><Num {...f.liga('frete')} rs /></Campo><button className="bt forte g" onClick={() => setCriar(true)}>Criar viagem com estes dados</button></section></div>
    {criar && <FormViagem base={{ caminhao: c.id, ...(mot ? { motorista: mot } : {}), destino: f.v.destino, km: f.v.km, vazio: f.v.vazio, dias: f.v.dias, pedagio: f.v.pedagio, frete: f.v.frete }} fechar={() => setCriar(false)} />}</>
}

function FormCaminhao({ c, fechar }: { c?: Caminhao; fechar(): void }) {
  const { d, api, fazer } = useApp(), k = d.caminhaoCustos.find(x => x.caminhao_id === c?.id) ?? semCustoCaminhao(), at = d.atribuicoes.find(a => a.caminhao_id === c?.id && !a.fim)?.motorista_id ?? ''
  const fi = d.financiamentos.find(x => x.caminhao_id === c?.id), si = fi && situacao(fi, hoje())
  const f = useForm({ placa: c?.placa ?? '', modelo: c?.modelo ?? '', ano: escreve(c?.ano), eixos: escreve(c?.eixos ?? 3), km: escreve(c?.km_atual ?? 0), consumo: escreve(c?.consumo_kml), altura: escreve(c?.altura_m), largura: escreve(c?.largura_m), comprimento: escreve(c?.comprimento_m), peso: escreve(c?.peso_kg), ipva: escreve(k.ipva_anual), seguro: escreve(k.seguro_anual), outros: escreve(k.outros_anual), pneus: escreve(k.pneus_valor_jogo), vida: escreve(k.pneus_vida_km), manut: escreve(k.manutencao_km), motorista: at, finTotal: escreve(fi?.valor_total), finPagas: escreve(si?.pagas ?? 0), finFaltam: escreve(si?.restantes), finVence: si?.proximo ?? fi?.proximo_vencimento ?? hoje() })
  const [financiado, setFinanciado] = useState(!!fi), nPar = (ler(f.v.finPagas) || 0) + (ler(f.v.finFaltam) || 0), parc = ler(f.v.finTotal) / nPar
  const [ativo, setAtivo] = useState(c?.ativo ?? true)
  return <Janela titulo={c ? `Editar ${c.placa}` : 'Novo caminhão'} fechar={fechar} enviar={async () => {
    const id = c?.id ?? crypto.randomUUID(), placa = f.v.placa.toUpperCase().replace(/[^A-Z0-9]/g, ''), int = (x: number | null) => x == null ? null : Math.round(x)
    if (!/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(placa)) throw new Error('Placa inválida. Use ABC1D23 ou ABC1234.')
    const n: Caminhao = { id, placa, modelo: f.txt('modelo', 'Modelo'), ano: f.v.ano.trim() ? f.num('ano', 'Ano', 1960, 2100) : null, eixos: Math.round(f.num('eixos', 'Eixos', 2, 11)), km_atual: Math.round(f.num('km', 'Km atual')), consumo_kml: f.num('consumo', 'Média esperada', .5, 20), altura_m: f.opc('altura', 'Altura'), largura_m: f.opc('largura', 'Largura'), comprimento_m: f.opc('comprimento', 'Comprimento'), peso_kg: int(f.opc('peso', 'Peso')), ativo }
    const q = { caminhao_id: id, ipva_anual: f.num('ipva', 'IPVA'), seguro_anual: f.num('seguro', 'Seguro'), outros_anual: f.num('outros', 'Outros fixos'), pneus_valor_jogo: f.num('pneus', 'Jogo de pneus'), pneus_vida_km: Math.round(f.num('vida', 'Duração dos pneus', 1000)), manutencao_km: f.num('manut', 'Reserva de mecânica', 0, 50) }
    const nf: Financiamento | null = financiado ? { caminhao_id: id, valor_total: f.num('finTotal', 'Valor total do financiamento', 1), parcelas_pagas: Math.round(f.num('finPagas', 'Parcelas já pagas', 0, 240)), parcelas_restantes: Math.round(f.num('finFaltam', 'Parcelas que faltam', 0, 240)), proximo_vencimento: f.txt('finVence', 'Próximo vencimento') } : null
    if (nf && !(nf.parcelas_pagas + nf.parcelas_restantes >= 1 && nf.parcelas_pagas + nf.parcelas_restantes <= 240)) throw new Error('Confira o número de parcelas do financiamento.')
    await fazer(async () => { await api.salvarCaminhao(n, q, nf); if (f.v.motorista !== at) await api.atribuir(id, f.v.motorista || null) }, 'Caminhão salvo')
  }}>
    <div className="duas"><Campo r="Placa"><input {...f.liga('placa')} autoCapitalize="characters" /></Campo><Campo r="Modelo"><input {...f.liga('modelo')} /></Campo><Campo r="Motorista" dica="Trocar encerra o vínculo anterior e mantém o histórico."><select {...f.liga('motorista')}><option value="">Sem motorista</option>{d.motoristas.filter(m => m.ativo).map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}</select></Campo><Campo r="Média esperada (km/l)" dica="Usada até haver dois tanques cheios lançados."><Num {...f.liga('consumo')} /></Campo><Campo r="Ano"><Num {...f.liga('ano')} /></Campo><Campo r="Eixos"><Num {...f.liga('eixos')} /></Campo><Campo r="Km atual"><Num {...f.liga('km')} /></Campo></div>
    <h3>Custos</h3><div className="duas"><Campo r="IPVA por ano"><Num {...f.liga('ipva')} rs /></Campo><Campo r="Seguro por ano"><Num {...f.liga('seguro')} rs /></Campo><Campo r="Outros fixos por ano" dica="Licenciamento, rastreador. Não inclua a parcela do financiamento."><Num {...f.liga('outros')} rs /></Campo><Campo r="Reserva de mecânica por km"><Num {...f.liga('manut')} rs /></Campo><Campo r="Valor do jogo de pneus"><Num {...f.liga('pneus')} rs /></Campo><Campo r="Duração dos pneus (km)"><Num {...f.liga('vida')} /></Campo></div>
    <label className="check"><h3>Comprado com financiamento</h3><input id="financiado" type="checkbox" checked={financiado} onChange={e => setFinanciado(e.target.checked)} /></label>
    <div className={'dobra' + (financiado ? ' aberta' : '')} style={{ marginTop: financiado ? 0 : -18 }}><div className="pilha"><Campo r="Valor total do financiamento" dica="Some todas as parcelas do contrato, com juros."><Num {...f.liga('finTotal')} rs /></Campo><div className="duas"><Campo r="Parcelas já pagas"><Num {...f.liga('finPagas')} /></Campo><Campo r="Parcelas que faltam"><Num {...f.liga('finFaltam')} /></Campo></div><Campo r="Próximo vencimento"><input type="date" {...f.liga('finVence')} /></Campo>
      {parc > 0 && isFinite(parc) && <div className="pilha" style={{ gap: 8 }}><p><b>Parcela de {rs2(parc)}</b> por mês. Falta pagar {rs(parc * (ler(f.v.finFaltam) || 0))}.</p><div className="prop fin"><i style={{ width: (ler(f.v.finPagas) || 0) / nPar * 100 + '%' }} /></div><p className="suave p">Confira com o boleto. A cada vencimento o app conta mais uma parcela como paga.</p></div>}</div></div>
    <h3>Medidas para a rota</h3><div className="duas"><Campo r="Altura (m)"><Num {...f.liga('altura')} /></Campo><Campo r="Largura (m)"><Num {...f.liga('largura')} /></Campo><Campo r="Comprimento (m)"><Num {...f.liga('comprimento')} /></Campo><Campo r="Peso carregado (kg)"><Num {...f.liga('peso')} /></Campo></div>
    <label className="check">Caminhão em operação<input type="checkbox" checked={ativo} onChange={e => setAtivo(e.target.checked)} /></label>
  </Janela>
}

const AbasFrota = () => { const ir = useNavigate(), { pathname } = useLocation(); return <div style={{ maxWidth: 420 }}><Seg rotulo="Frota" v={pathname} muda={ir} itens={[['/frota', 'Caminhões'], ['/motoristas', 'Motoristas']]} /></div> }

function Caminhoes() {
  const { d } = useApp(), [ed, setEd] = useState<Caminhao | 'novo' | null>(null), de = atrasDe(90)
  return <><AbasFrota /><div className="linha entre"><h1>Caminhões</h1><button className="bt forte" onClick={() => setEd('novo')}><Icone n="mais" />Novo</button></div>
    <div className="frota entra">{d.caminhoes.map(c => {
      const ls = d.lancamentos.filter(l => l.caminhao_id === c.id), k = d.caminhaoCustos.find(x => x.caminhao_id === c.id) ?? semCustoCaminhao(), r = consumoReal(ls), at = d.atribuicoes.find(a => a.caminhao_id === c.id && !a.fim), fi = d.financiamentos.find(x => x.caminhao_id === c.id), s = fi && situacao(fi, hoje())
      const km = d.viagens.filter(v => v.caminhao_id === c.id && v.status === 'concluida' && (v.data_chegada ?? v.data_saida) >= de).reduce((x, v) => x + (v.km_final ?? 0) - (v.km_inicial ?? 0), 0), prev = km * provisaoKm(k), real = ls.filter(l => (l.tipo === 'mecanica' || l.tipo === 'pneus') && l.data >= de).reduce((x, l) => x + l.valor, 0)
      return <button className="toque" key={c.id} onClick={() => setEd(c)}>
        <span className="linha" style={{ flexWrap: 'nowrap' }}><Placa p={c.placa} /><span><h3>{c.modelo}</h3><span className="suave p">{at ? nomeDe(d, at.motorista_id) : 'Sem motorista'}{!c.ativo && ', fora de operação'}</span></span></span>
        <span className="trio"><span><span className="suave p">Km atual</span><br /><b className="num">{nu(c.km_atual)}</b></span><span><span className="suave p">Média km/l</span><br /><b className="num" style={{ color: r && r < c.consumo_kml * .92 ? 'var(--ruim)' : undefined }}>{nu(r ?? c.consumo_kml, 2)}</b></span><span><span className="suave p">Reserva mecânica</span><br /><b className="num" style={{ color: real > prev ? 'var(--ruim)' : undefined }}>{real > prev ? 'faltou ' : 'sobra '}{rs(Math.abs(prev - real))}</b></span></span>
        {s ? <span className="pilha" style={{ gap: 7 }}><span className="linha entre" style={{ flexWrap: 'nowrap' }}><b>{s.restantes ? `Parcela ${rs(s.parcela)}` : 'Financiamento quitado'}</b><span className="suave p">{s.pagas} de {s.total} pagas</span></span><span className="prop fin"><i style={{ width: s.pagas / s.total * 100 + '%' }} /></span>{s.proximo && <span className="suave p">Faltam {s.restantes}, {rs(s.saldo)}. Próxima em {dt(s.proximo)}</span>}</span> : <span className="suave p">Sem financiamento</span>}
      </button> })}</div>
    {!d.caminhoes.length && <p className="papel suave">Nenhum caminhão cadastrado. Comece por aqui.</p>}
    <p className="suave p">Reserva mecânica: valor guardado por km menos as notas de oficina e pneus dos últimos 90 dias. Se faltar por vários meses, aumente a reserva por km do caminhão.</p>
    {ed && <FormCaminhao c={ed === 'novo' ? undefined : ed} fechar={() => setEd(null)} />}</>
}

function FormMotorista({ m, fechar }: { m?: Motorista; fechar(): void }) {
  const { d, api, fazer } = useApp(), k = d.motoristaCustos.find(x => x.motorista_id === m?.id) ?? semCustoMotorista()
  const f = useForm({ nome: m?.nome ?? '', email: d.acessos.find(a => a.motorista_id === m?.id)?.email ?? '', telefone: m?.telefone ?? '', cat: m?.cnh_categoria ?? '', val: m?.cnh_validade ?? '', salario: escreve(k.salario_mensal), encargos: escreve(k.encargos_pct), comissao: escreve(k.comissao_pct), diaria: escreve(k.diaria) }), [ativo, setAtivo] = useState(m?.ativo ?? true)
  return <Janela titulo={m ? 'Editar motorista' : 'Novo motorista'} fechar={fechar} enviar={async () => {
    const id = m?.id ?? crypto.randomUUID(), email = f.v.email.trim().toLowerCase()
    if (email && !/^\S+@\S+\.\S+$/.test(email)) throw new Error('E-mail inválido.')
    if (d.acessos.some(a => a.email === email && a.motorista_id !== id)) throw new Error('Esse e-mail já está em uso por outro cadastro.')
    await fazer(() => api.salvarMotorista({ id, nome: f.txt('nome', 'Nome'), telefone: f.v.telefone.trim() || null, cnh_categoria: f.v.cat || null, cnh_validade: f.v.val || null, ativo }, { motorista_id: id, salario_mensal: f.num('salario', 'Salário'), encargos_pct: f.num('encargos', 'Encargos', 0, 200), comissao_pct: f.num('comissao', 'Comissão', 0, 50), diaria: f.num('diaria', 'Diária') }, email), 'Motorista salvo')
  }}><div className="duas"><Campo r="Nome"><input {...f.liga('nome')} /></Campo><Campo r="Telefone"><input type="tel" {...f.liga('telefone')} /></Campo></div><Campo r="E-mail de acesso" dica="O motorista entra com este e-mail, pelo Google ou por código. Sem e-mail, ele não acessa o app."><input type="email" {...f.liga('email')} /></Campo>
    <div className="duas"><Campo r="Categoria da CNH"><select {...f.liga('cat')}><option value="">Não informada</option>{['B', 'C', 'D', 'E'].map(x => <option key={x}>{x}</option>)}</select></Campo><Campo r="Validade da CNH"><input type="date" {...f.liga('val')} /></Campo></div><h3>Custo do motorista</h3><div className="duas"><Campo r="Salário mensal"><Num {...f.liga('salario')} rs /></Campo><Campo r="Encargos (%)" dica="INSS, FGTS, férias e 13º"><Num {...f.liga('encargos')} /></Campo><Campo r="Diária de viagem"><Num {...f.liga('diaria')} rs /></Campo><Campo r="Comissão sobre o frete (%)"><Num {...f.liga('comissao')} /></Campo></div><p className="suave p">O motorista não vê estes valores.</p>
    <label className="check">Motorista ativo, com acesso ao app<input type="checkbox" checked={ativo} onChange={e => setAtivo(e.target.checked)} /></label></Janela>
}

function Motoristas() {
  const { d } = useApp(), [ed, setEd] = useState<Motorista | 'novo' | null>(null)
  return <><AbasFrota /><div className="linha entre"><h1>Motoristas</h1><button className="bt forte" onClick={() => setEd('novo')}><Icone n="mais" />Novo</button></div><section className="papel entra">{d.motoristas.map(m => { const at = d.atribuicoes.find(a => a.motorista_id === m.id && !a.fim), venc = m.cnh_validade && m.cnh_validade < hoje(), perto = m.cnh_validade && m.cnh_validade < atrasDe(-30)
    return <button className="fila cam" key={m.id} onClick={() => setEd(m)}>{at ? <Placa p={camDe(d, at.caminhao_id).placa} /> : <span className="suave p">Sem caminhão</span>}<div className="meio"><h3>{m.nome}{!m.ativo && ' (inativo)'}</h3><p className="suave p" style={{ overflowWrap: 'anywhere' }}>{m.telefone} {d.acessos.find(a => a.motorista_id === m.id)?.email ?? 'sem acesso ao app'}</p></div><div className="dir p">CNH {m.cnh_categoria ?? '–'}<br />{perto ? <b style={{ color: venc ? 'var(--ruim)' : 'var(--aviso)' }}>{venc ? 'Vencida' : 'Vence'} {dt(m.cnh_validade!)}</b> : m.cnh_validade && <span className="suave">até {new Date(m.cnh_validade + 'T12:00').toLocaleDateString('pt-BR', { month: '2-digit', year: 'numeric' })}</span>}</div></button> })}{!d.motoristas.length && <p className="suave">Nenhum motorista cadastrado.</p>}</section>{ed && <FormMotorista m={ed === 'novo' ? undefined : ed} fechar={() => setEd(null)} />}</>
}

function Ajustes() {
  const { d, s, api, fazer } = useApp(), p = d.parametros, f = useForm({ dias: escreve(p.dias_operacao_ano), diesel: escreve(p.preco_diesel), margem: escreve(p.margem_alvo_pct) }), n = useForm({ email: '' }), [erro, setErro] = useState('')
  const vai = (g: () => Promise<void>) => { setErro(''); g().catch(e => setErro(e.message)) }
  return <><h1>Ajustes</h1>{erro && <p className="erro" role="alert">{erro}</p>}<div className="duas" style={{ gap: 24, alignItems: 'start' }}><form className="papel pilha" onSubmit={e => { e.preventDefault(); vai(async () => fazer(() => Promise.resolve().then(() => api.salvarParametros({ dias_operacao_ano: Math.round(f.num('dias', 'Dias de operação', 1, 366)), preco_diesel: f.num('diesel', 'Preço do diesel', 1, 30), margem_alvo_pct: f.num('margem', 'Margem desejada', 0, 45) })), 'Ajustes salvos')) }}><h2>Regras do cálculo</h2><Campo r="Margem desejada (%)" dica="Abaixo disso o frete aparece como No limite."><Num {...f.liga('margem')} /></Campo><Campo r="Dias de operação por ano" dica="Divide IPVA, seguro e salário. 22 dias por mês dão 264."><Num {...f.liga('dias')} /></Campo><Campo r="Preço padrão do diesel por litro" dica="Usado nas rotas e em caminhões sem abastecimento lançado."><Num {...f.liga('diesel')} rs /></Campo><button className="bt forte g">Salvar</button></form>
    <section className="papel pilha"><h2>Administradores</h2>{d.acessos.filter(a => a.papel === 'admin').map(a => <div className="linha entre" key={a.email}><span style={{ overflowWrap: 'anywhere' }}>{a.email}{!a.ativo && ' (sem acesso)'}</span>{a.email !== s.email.toLowerCase() && <button className="bt" onClick={() => vai(() => fazer(() => api.salvarAcesso({ ...a, ativo: !a.ativo }), 'Acesso atualizado'))}>{a.ativo ? 'Remover acesso' : 'Devolver acesso'}</button>}</div>)}
      <form className="pilha" onSubmit={e => { e.preventDefault(); vai(async () => { const email = n.v.email.trim().toLowerCase(); if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('E-mail inválido.'); if (d.acessos.some(a => a.email === email)) throw new Error('Esse e-mail já tem cadastro.'); await fazer(() => api.salvarAcesso({ email, papel: 'admin', motorista_id: null, ativo: true }), 'Administrador incluído'); n.setV({ email: '' }) }) }}><Campo r="Incluir administrador" dica="Ele verá salários, fretes e margens."><input type="email" {...n.liga('email')} /></Campo><button className="bt">Incluir</button></form></section></div></>
}

export function Admin() {
  const { s, sair } = useApp(), { pathname } = useLocation()
  return <div className="adm"><header className="cab"><img src="./logo-clara.svg" alt="Eletrofer" /><button onClick={sair} aria-label="Sair"><Icone n="sair" /></button></header>
    <Nav itens={[['/', 'Painel', 'painel'], ['/viagens', 'Viagens', 'rota'], ['/simular', 'Simular', 'simular'], ['/frota', 'Frota', 'viagem', '/motoristas'], ['/ajustes', 'Ajustes', 'ajustes']]}><div className="quem">{s.email}<button onClick={sair}>Sair</button></div></Nav>
    <main className="miolo" key={pathname}><Routes><Route path="/" element={<Painel />} /><Route path="/viagens" element={<Viagens />} /><Route path="/simular" element={<Simulador />} /><Route path="/frota" element={<Caminhoes />} /><Route path="/motoristas" element={<Motoristas />} /><Route path="/ajustes" element={<Ajustes />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes></main></div>
}

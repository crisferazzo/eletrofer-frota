import './painel.css'
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Info, T } from '../ajuda'
import { hoje } from '../dados/api'
import { divergencias, nomeDeposito, situacaoDeposito } from '../dominio/deposito'
import { mapaOleo } from '../dominio/oleo'
import { GRUPOS, aPagar, consumoReal, fretesDe, situacao, type AnaliseViagem, type Grupo } from '../dominio/custos'
import { agrupar, altaDiesel, anterior, custoVazio, dieselExtra, faltou, janela, maisDias, noPeriodo, oficina, parados, parteVazia, porque, resumo, rotas, semanas, type Resumo } from '../dominio/analise'
import { deQuem } from '../dominio/pagar'
import { aConferir, contas, revisao, vencimentos } from '../dominio/dinheiro'
import { haQuanto, retornos } from '../dominio/oficina'
import { PAINEIS, PAINEIS_PADRAO, type Dados, type PainelId } from '../dominio/tipos'
import { Icone, Janela, Seg, Valor, dt, nu, pct, rs, rs2, useApp } from '../ui'
import { Veiculo } from '../veiculo'
import { Indicadores, useLargo } from '../web'
import { nomeTipo } from './gasto'
import { PainelObras } from './medicao'
import { Perguntar } from './perguntar'

const CURTO: Record<Grupo, string> = { combustivel: 'Diesel', pedagio: 'Pedágio', motorista: 'Motorista', manutencao: 'Pneus e oficina', fixos: 'IPVA e seguro', financiamento: 'Parcela' }
const cidade = (s: string) => s.split(',')[0]
const sinal = (n: number) => (Math.round(n) > 0 ? '+' : '') + rs(n)
const cor = (n: number) => Math.round(n) < 0 ? 'var(--ruim)' : undefined

function montar(d: Dados, dias: number) {
  const j = janela(hoje(), dias), as = noPeriodo(d, j), t = resumo(as), a0 = resumo(noPeriodo(d, anterior(j)))
  const nome = (id: string) => d.motoristas.find(m => m.id === id)?.nome ?? ''
  const cams = agrupar(as, a => a.viagem.caminhao_id).map(x => ({ ...x, c: d.caminhoes.find(c => c.id === x.k)!, quem: nome(x.as[0].viagem.motorista_id) })).sort((a, b) => a.lucro - b.lucro)
  const rs_ = rotas(as).sort((a, b) => a.margem - b.margem), par = parados(d, j).sort((a, b) => b.custo - a.custo), dx = dieselExtra(d, as).sort((a, b) => b.extra - a.extra), of = oficina(d, as, j)
  const alta = altaDiesel(as, .1), falta = faltou(as), vazio = custoVazio(as), custoParado = par.reduce((s, x) => s + x.custo, 0), extra = dx.reduce((s, x) => s + Math.max(0, x.extra), 0)
  return { d, j, dias, as, t, a0, cams, rotas: rs_, par, dx, of, alta, falta, vazio, custoParado, extra, alvo: d.parametros.margem_alvo_pct / 100, porque: porque(a0, t) }
}
type M = ReturnType<typeof montar>
type Tema = 'perdas' | 'frete' | 'parado' | 'vazio' | 'diesel' | 'alta' | 'oficina' | 'porque'
type Abre = (x: { tema: Tema } | { cam: string } | { rota: string } | { via: AnaliseViagem }) => void

/** Linha com barra: o nome fica na própria linha, então não há legenda. */
const L = ({ n, sub, v, p, c, r, ir }: { n: ReactNode; sub?: ReactNode; v: ReactNode; p?: number; c?: string; r?: boolean; ir?: () => void }) => {
  const x = <><div className="lz"><span>{n}</span><b className="num" style={{ color: r ? 'var(--ruim)' : undefined }}>{v}</b></div>{p != null && <div className="lb"><i style={{ width: Math.max(1, Math.min(100, p * 100)) + '%', background: c ?? 'var(--tinta)' }} /></div>}{sub && <p className="p suave">{sub}</p>}</>
  return ir ? <button className="lx toque" onClick={ir}>{x}</button> : <div className="lx">{x}</div>
}
const Custos = ({ r }: { r: Pick<Resumo, 'g' | 'total'> }) => <div>{GRUPOS.filter(([k]) => r.g[k] > 0).map(([k]) => <L key={k} n={CURTO[k]} v={rs(r.g[k])} p={r.g[k] / Math.max(...Object.values(r.g))} c={`var(--${k})`} />)}</div>
const Fatos = ({ i }: { i: [string, ReactNode, boolean?][] }) => <div className="fatos">{i.map(([n, v, r]) => <div key={n}><p className="p suave">{n}</p><b className="num" style={{ color: r ? 'var(--ruim)' : undefined }}>{v}</b></div>)}</div>

function Folha({ m, x, abre, fechar }: { m: M; x: Parameters<Abre>[0]; abre: Abre; fechar(): void }) {
  if ('via' in x) { const a = x.via; return <Janela titulo={`${cidade(a.viagem.destino)}, ${dt(a.viagem.data_saida)}`} fechar={fechar}><Fatos i={[['Frete', rs(a.frete!)], ['Resultado', rs(a.lucro), a.lucro < 0], ['Mínimo', rs(a.freteMinimo)], [`Para ${pct(m.alvo)}`, rs(a.freteAlvo)]]} /><Custos r={{ g: a.grupos, total: a.total }} /></Janela> }
  if ('cam' in x) {
    const c = m.cams.find(y => y.k === x.cam)!, p = m.par.find(y => y.c.id === x.cam), q = m.dx.find(y => y.c.id === x.cam), f = m.d.financiamentos.find(y => y.caminhao_id === x.cam), s = f && situacao(f, hoje())
    return <Janela titulo={`${c.c.placa} · ${c.c.modelo}`} fechar={fechar}><Fatos i={[['Resultado', rs(c.lucro), c.lucro < 0], ['Margem', pct(c.margem), c.margem < 0], ['Custo por km', rs2(c.total / c.km)], ['Frete por km', rs2(c.frete / c.km)], ...(p ? [['Dias rodados', `${p.rodou} de ${nu(p.esperado)}`], ['Parado custou', rs(p.custo)]] as [string, string][] : []), ...(q ? [['Média', `${nu(q.real, 2)} km/l`, q.real < q.esperado * .95], ['Esperado', `${nu(q.esperado, 2)} km/l`]] as [string, string, boolean?][] : []), ...(s?.proximo ? [['Sobra antes da parcela', rs(c.lucro + c.g.financiamento), c.lucro + c.g.financiamento < c.g.financiamento], ['Falta quitar', rs(s.saldo)]] as [string, string, boolean?][] : [])]} /><h3>Para onde foi o frete</h3><Custos r={c} /></Janela>
  }
  if ('rota' in x) {
    const r = m.rotas.find(y => y.k === x.rota)!
    return <Janela titulo={r.k} fechar={fechar}><Fatos i={[['Viagens', r.n], ['Resultado', rs(r.lucro), r.lucro < 0], ['Frete por km', rs2(r.freteKm), r.freteKm < r.minimoKm], ['Mínimo por km', rs2(r.minimoKm)], [`Para ${pct(m.alvo)}`, rs2(r.alvoKm)], ['Faltou cobrar', rs(r.falta)]]} /><h3>Viagens</h3><div>{[...r.as].sort((a, b) => a.lucro - b.lucro).map(a => <L key={a.viagem.id} n={<>{m.d.caminhoes.find(c => c.id === a.viagem.caminhao_id)!.placa} <span className="suave p">{dt(a.viagem.data_saida)}</span></>} v={rs(a.lucro)} r={a.lucro < 0} ir={() => abre({ via: a })} />)}</div></Janela>
  }
  const telas: Record<Tema, () => [string, ReactNode, string]> = {
    frete: () => ['Frete abaixo da meta', <div>{[...m.rotas].filter(r => r.falta > 0).sort((a, b) => b.falta - a.falta).map((r, _, z) => <L key={r.k} n={cidade(r.k)} v={rs(r.falta)} p={r.falta / z[0].falta} c="var(--laranja)" sub={`${rs2(r.freteKm)}/km. Meta ${rs2(r.alvoKm)}`} ir={() => abre({ rota: r.k })} />)}</div>, `Quanto faltou cobrar para cada viagem chegar a ${pct(m.alvo)} de margem.`],
    parado: () => ['Caminhão parado', <div>{m.par.filter(p => p.custo > 0).map((p, _, z) => <L key={p.c.id} n={p.c.placa} v={rs(p.custo)} p={p.custo / z[0].custo} c="var(--laranja)" sub={`Rodou ${p.rodou} de ${nu(p.esperado)} dias. ${rs(p.porDia)} por dia parado`} />)}</div>, `Salário, IPVA, seguro e parcela dos dias sem viagem. A meta usa os ${m.d.parametros.dias_operacao_ano} dias de operação por ano dos Ajustes. Este valor não está no resultado das viagens.`],
    vazio: () => ['Volta vazia', <div>{m.rotas.map(r => ({ r, v: custoVazio(r.as) })).sort((a, b) => b.v - a.v).map(({ r, v }, _, z) => <L key={r.k} n={cidade(r.k)} v={rs(v)} p={v / (z[0].v || 1)} c="var(--laranja)" sub={`${nu(r.as.reduce((s, a) => s + a.km * parteVazia(a.viagem), 0))} km sem carga`} />)}</div>, 'Diesel, pneus e oficina dos km sem carga. É o que uma carga de retorno ajudaria a pagar.'],
    diesel: () => ['Consumo de diesel', <div>{m.dx.map(q => <L key={q.c.id} n={q.c.placa} v={sinal(q.extra)} r={q.extra > 0 && q.real < q.esperado * .95} p={Math.min(1, q.real / q.esperado)} c={q.real < q.esperado * .95 ? 'var(--ruim)' : 'var(--suave)'} sub={`${nu(q.real, 2)} km/l. Esperado ${nu(q.esperado, 2)}`} />)}</div>, 'Diesel gasto a mais (+) ou a menos (-) que a média cadastrada do caminhão.'],
    alta: () => ['Se o diesel subir 10%', <Fatos i={[['Resultado cai', rs(m.alta.perda), true], ['Passaria a', rs(m.t.lucro - m.alta.perda), m.t.lucro < m.alta.perda], ['Fretes que virariam prejuízo', m.alta.viram], ['Reajuste para compensar', nu(m.alta.reajuste * 100, 1) + '%']]} />, 'Mantendo as mesmas viagens e os mesmos fretes.'],
    oficina: () => ['Oficina contra a reserva', <div>{[...m.of].sort((a, b) => (b.gasto - b.reserva) - (a.gasto - a.reserva)).map(o => <L key={o.c.id} n={o.c.placa} v={rs(o.gasto)} r={o.gasto > o.reserva} p={o.gasto / Math.max(o.gasto, o.reserva)} c={o.gasto > o.reserva ? 'var(--ruim)' : 'var(--manutencao)'} sub={o.gasto > o.reserva ? `Passou ${rs(o.gasto - o.reserva)} da reserva` : `Reserva ${rs(o.reserva)}`} />)}</div>, 'Notas de oficina e pneus contra o que os fretes reservaram por km. Num período curto a diferença oscila.'],
    perdas: () => ['Fretes no prejuízo', <div>{m.as.filter(a => a.lucro < 0).sort((a, b) => a.lucro - b.lucro).map(a => <L key={a.viagem.id} n={cidade(a.viagem.destino)} v={rs(a.lucro)} r sub={`${m.d.caminhoes.find(c => c.id === a.viagem.caminhao_id)!.placa}, ${dt(a.viagem.data_saida)}. Frete ${rs(a.frete!)}, mínimo ${rs(a.freteMinimo)}`} ir={() => abre({ via: a })} />)}</div>, 'Mínimo é o frete que só paga os custos da viagem.'],
    porque: () => ['Por que mudou', <div>{[...m.porque].sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).map((q, _, z) => <L key={q.k} n={CURTO[q.k as Grupo] ?? q.nome} v={sinal(q.v)} r={q.v < 0} p={Math.abs(q.v) / (Math.abs(z[0].v) || 1)} c={q.v < 0 ? 'var(--ruim)' : 'var(--ganho)'} />)}</div>, `De ${rs(m.a0.lucro)} para ${rs(m.t.lucro)} em relação aos ${m.dias} dias anteriores. As partes somam a diferença.`],
  }
  const [titulo, corpo, nota] = telas[x.tema]()
  return <Janela titulo={titulo} fechar={fechar}>{corpo}<p className="p suave">{nota}</p></Janela>
}

const Blocos = ({ m, abre }: { m: M; abre: Abre }) => {
  const g = m.of.reduce((s, o) => s + o.gasto - o.reserva, 0)
  const b: [Tema, string, string, string][] = [['frete', 'viagem', 'Faltou cobrar', rs(m.falta)], ['parado', 'parado', 'Parado custou', rs(m.custoParado)], ['vazio', 'rota', 'Volta vazia', rs(m.vazio)], ['diesel', 'combustivel', 'Diesel a mais', rs(m.extra)], ['alta', 'barras', 'Diesel +10%', rs(-m.alta.perda)], ['oficina', 'mecanica', g > 0 ? 'Oficina passou' : 'Oficina, folga', rs(Math.abs(g))]]
  return <section className="blocos">{b.map(([k, i, n, v]) => <button key={k} className="toque" onClick={() => abre({ tema: k })}><Icone n={i} /><span>{n}</span><b className="num">{v}</b></button>)}</section>
}
const Topo = ({ m, abre }: { m: M; abre: Abre }) => { const v = m.t.lucro - m.a0.lucro
  return <div className="topo"><p className="num grande" style={{ color: cor(m.t.lucro) }}><Valor n={m.t.lucro} /></p>{m.a0.n > 0 && <button className={'selo toque ' + (v < 0 ? 'prejuizo' : 'compensou')} onClick={() => abre({ tema: 'porque' })}>{rs(Math.abs(v))} a {v < 0 ? 'menos' : 'mais'} que antes<Icone n={v < 0 ? 'ruim' : 'sobe'} /></button>}<button className={'selo toque ' + (m.t.prejuizos ? 'neutro' : 'compensou')} disabled={!m.t.prejuizos} onClick={() => abre({ tema: 'perdas' })}>{m.t.prejuizos ? `${m.t.prejuizos} de ${m.t.n} fretes não se pagaram` : `Os ${m.t.n} fretes se pagaram`}</button></div> }

/* 1. Saldo: quem deu e quem tirou, a partir do zero */
function Saldo({ m, abre }: { m: M; abre: Abre }) {
  const mx = Math.max(...m.cams.map(c => Math.abs(c.lucro)), 1), neg = Math.min(0, ...m.cams.map(c => c.lucro)) / mx, z = -neg / (1 - neg) * 100
  return <section className="papel saldo apoio"><T k="saldo" t="Por caminhão" />{m.cams.map(c => { const w = Math.abs(c.lucro) / mx * (100 / (1 - neg)); return <button key={c.k} className="toque" onClick={() => abre({ cam: c.k })}><Veiculo c={c.c} /><div className="eixo"><i style={{ left: (c.lucro < 0 ? z - w : z) + '%', width: Math.max(w, .8) + '%', background: c.lucro < 0 ? 'var(--ruim)' : 'var(--tinta)' }} /><u style={{ left: z + '%' }} /></div><b className="num" style={{ color: cor(c.lucro) }}>{rs(c.lucro)}</b></button> })}</section>
}

/* 2. Decisões: o que fazer, em ordem de dinheiro */
function Decisoes({ m, abre }: { m: M; abre: Abre }) {
  const r = [...m.rotas].filter(x => x.margem < m.alvo && x.falta > 0).sort((a, b) => b.falta - a.falta).slice(0, 3), q = m.dx[0], p = m.par[0], o = [...m.of].sort((a, b) => (b.gasto - b.reserva) - (a.gasto - a.reserva))[0]
  const vz = m.rotas.map(x => ({ x, v: custoVazio(x.as) })).sort((a, b) => b.v - a.v)[0]
  const fin = m.cams.filter(c => c.g.financiamento > 0 && c.lucro < 0)[0]
  const l: { v: number; i: string; t: string; s: string; a: number; ir: () => void }[] = [
    ...r.map(x => ({ v: x.falta, i: 'viagem', t: `Cobrar mais em ${cidade(x.k)}`, s: `${rs2(x.freteKm)} → ${rs2(x.alvoKm)}/km`, a: x.freteKm / x.alvoKm, ir: () => abre({ rota: x.k }) })),
    ...(q && q.real < q.esperado * .95 ? [{ v: q.extra, i: 'combustivel', t: `Revisar o motor do ${q.c.placa}`, s: `${nu(q.real, 2)} de ${nu(q.esperado, 2)} km/l`, a: q.real / q.esperado, ir: () => abre({ tema: 'diesel' as const }) }] : []),
    ...(p?.parado >= 1 ? [{ v: p.custo, i: 'parado', t: `Achar carga para o ${p.c.placa}`, s: `Rodou ${p.rodou} de ${nu(p.esperado)} dias`, a: p.uso, ir: () => abre({ tema: 'parado' as const }) }] : []),
    ...(vz ? [{ v: vz.v, i: 'rota', t: `Buscar retorno de ${cidade(vz.x.k)}`, s: 'Volta sem carga', a: 1 - vz.x.as.reduce((s, a) => s + parteVazia(a.viagem), 0) / vz.x.n, ir: () => abre({ tema: 'vazio' as const }) }] : []),
    ...(o && o.gasto > o.reserva ? [{ v: o.gasto - o.reserva, i: 'mecanica', t: `Rever a oficina do ${o.c.placa}`, s: `${rs(o.gasto)}, reserva ${rs(o.reserva)}`, a: o.reserva / o.gasto, ir: () => abre({ tema: 'oficina' as const }) }] : []),
    ...(fin ? [{ v: -fin.lucro, i: 'barras', t: `${fin.c.placa} não paga a parcela`, s: `Sobram ${rs(fin.lucro + fin.g.financiamento)} de ${rs(fin.g.financiamento)}`, a: Math.max(0, 1 + fin.lucro / fin.g.financiamento), ir: () => abre({ cam: fin.k }) }] : []),
  ].sort((a, b) => b.v - a.v)
  return <section className="dec"><T k="decisoes" t="O que fazer" />{!l.length && <p className="papel suave">Nada pendente no período.</p>}{l.map((x, i) => <button key={x.t} className="toque" style={{ animationDelay: i * 12 + 'ms' }} onClick={x.ir}><span className="anel" style={{ '--a': x.a } as CSSProperties}><Icone n={x.i} /></span><div><h3>{x.t}</h3><p className="p suave">{x.s}</p></div><b className="num">{rs(x.v)}</b></button>)}{l.length > 1 && <p className="p suave">Os valores se sobrepõem. Não some um com o outro.</p>}</section>
}

/* 3. Mapa: rota x caminhão, a cor é a margem */
function Mapa({ m, abre }: { m: M; abre: Abre }) {
  const cs = [...m.cams].sort((a, b) => a.c.placa.localeCompare(b.c.placa)), tom = (x: number) => { const k = Math.min(1, Math.abs(x) / .3); return `color-mix(in oklab, var(${x < 0 ? '--ruim-m' : '--bom-m'}) ${Math.round(18 + k * 82)}%, var(--meio))` }
  const cel = (x: Resumo | undefined, ir: () => void, k: string, forte?: boolean) => x?.n ? <button key={k} className={'cel toque' + (forte ? ' tot' : '')} style={forte ? { color: cor(Math.round(x.margem * 100)) } : { background: tom(x.margem), color: Math.abs(x.margem) > .17 ? '#fff' : undefined }} aria-label={`Margem ${pct(x.margem)}`} onClick={ir}>{nu(Math.round(x.margem * 100) || 0)}</button> : <span key={k} className="cel" />
  return <section className="papel apoio"><T k="mapa" t="Margem, em %" /><div className="mapa" style={{ '--c': cs.length } as CSSProperties}><span />{cs.map(c => <button key={c.k} className="pl toque" onClick={() => abre({ cam: c.k })}>{c.c.placa}</button>)}<span className="pl">Total</span>
    {m.rotas.map(r => [<button key={r.k} className="ro toque" onClick={() => abre({ rota: r.k })}>{cidade(r.k)}</button>, ...cs.map(c => { const as = r.as.filter(a => a.viagem.caminhao_id === c.k), x = resumo(as); return cel(x, () => abre(as.length === 1 ? { via: as[0] } : { rota: r.k }), r.k + c.k) }), cel(r, () => abre({ rota: r.k }), r.k + 't', true)])}
    <span className="ro">Total</span>{cs.map(c => cel(c, () => abre({ cam: c.k }), c.k + 't', true))}{cel(m.t, () => abre({ tema: 'porque' }), 'tt', true)}</div></section>
}

/* 4. Cada R$ 100: a conta desce do frete até o que sobra */
function Cem({ m, abre }: { m: M; abre: Abre }) {
  const [q, setQ] = useState(''), r: Resumo = m.cams.find(c => c.k === q) ?? m.t, esc = Math.max(100, r.total / (r.frete || 1) * 100)
  let resta = 100
  return <section className="papel cem apoio"><T k="cem" t="De cada R$ 100 de frete" /><div className="fichas"><button aria-pressed={!q} onClick={() => setQ('')}>Frota</button>{m.cams.map(c => <button key={c.k} aria-pressed={q === c.k} onClick={() => setQ(c.k)}>{c.c.placa}</button>)}</div>
    {GRUPOS.map(([k]) => { const v = r.g[k] / (r.frete || 1) * 100, a = resta; resta -= v; const base = esc - 100; return <div className="deg" key={k}><span>{CURTO[k]}</span><div><i style={{ left: (base + a - v) / esc * 100 + '%', width: v / esc * 100 + '%', background: `var(--${k})` }} /></div><b className="num">{nu(v, 0)}</b></div> })}
    <div className="deg fim"><span>{r.lucro < 0 ? 'Faltou' : 'Sobrou'}</span><div><i style={{ left: (r.lucro < 0 ? 0 : esc - 100) / esc * 100 + '%', width: Math.max(.6, Math.abs(r.margem * 100) / esc * 100) + '%', background: r.lucro < 0 ? 'var(--ruim)' : 'var(--tinta)' }} /></div><b className="num" style={{ color: cor(r.margem * 100) }}>{nu(Math.abs(Math.round(r.margem * 100)))}</b></div>
    {q && <button className="bt" onClick={() => abre({ cam: q })}>Abrir o caminhão</button>}</section>
}

/* 5. Ritmo: frete e custo por km, semana a semana, e cada viagem contra o mínimo */
function Ritmo({ m, abre }: { m: M; abre: Abre }) {
  const s = useMemo(() => semanas(m.d, hoje(), 8).filter(x => x.km), [m.d]), [on, setI] = useState(s.length - 1), i = Math.max(0, Math.min(on, s.length - 1))
  const W = 340, H = 170, f = s.map(x => x.frete / x.km), c = s.map(x => x.total / x.km), lo = Math.min(...f, ...c) * .92, hi = Math.max(...f, ...c) * 1.04
  const X = (k: number) => 8 + k * (W - 16) / (s.length - 1), Y = (v: number) => H - (v - lo) / (hi - lo) * H, li = (v: number[]) => v.map((y, k) => `${k ? 'L' : 'M'}${X(k)} ${Y(y)}`).join('')
  const raz = m.as.map(a => ({ a, r: a.frete! / a.freteMinimo })).sort((x, y) => x.r - y.r), P = (r: number) => (Math.min(1.6, Math.max(.7, r)) - .7) / .9 * 100
  // empilha os pontos próximos para nenhum esconder o outro
  const pos: number[] = []; const pt = raz.map(({ r }) => { const x = P(r); let n = 0; while (pos[n] != null && x - pos[n] < 5.2) n++; pos[n] = x; return n }), alt = Math.max(...pt) + 1
  return <div className="pilha">{s.length > 1 && <section className="papel apoio"><h2>Por km, semana a semana</h2><div className="par"><div><p className="p suave"><i className="tr" style={{ background: 'var(--tinta)' }} />Frete</p><b className="num">{rs2(f[i])}</b></div><div><p className="p suave"><i className="tr" style={{ background: 'var(--laranja)' }} />Custo</p><b className="num">{rs2(c[i])}</b></div><div><p className="p suave">{dt(s[i].de)} a {dt(s[i].ate)}</p><b className="num" style={{ color: cor(s[i].lucro) }}>{rs(s[i].lucro)}</b></div></div>
    <svg className="ritmo" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Frete e custo por km nas últimas semanas"><path d={li(f) + [...c].map((_, k) => `L${X(s.length - 1 - k)} ${Y(c[s.length - 1 - k])}`).join('') + 'Z'} fill="var(--linha)" opacity=".6" /><line x1={X(i)} x2={X(i)} y1="0" y2={H} stroke="var(--borda)" strokeDasharray="3 4" /><path d={li(c)} className="tl" stroke="var(--laranja)" /><path d={li(f)} className="tl" stroke="var(--tinta)" />{[[f, 'var(--tinta)'], [c, 'var(--laranja)']].map(([v, k]) => <circle key={k as string} cx={X(i)} cy={Y((v as number[])[i])} r="5" fill={k as string} stroke="var(--papel)" strokeWidth="2" />)}{s.map((x, k) => <rect key={x.de} x={X(k) - W / s.length / 2} width={W / s.length} y="0" height={H} fill="transparent" onMouseEnter={() => setI(k)} onClick={() => setI(k)} />)}</svg></section>}
    <section className="papel apoio"><T k="ritmo" t={m.t.prejuizos ? `${m.t.prejuizos} de ${m.t.n} viagens não se pagaram` : `As ${m.t.n} viagens se pagaram`} /><div className="pontos" style={{ height: alt * 20 + 30 }}><u style={{ left: P(1) + '%' }} /><u className="meta" style={{ left: P(1 / (1 - m.alvo)) + '%' }} />{raz.map(({ a, r }, k) => <button key={a.viagem.id} aria-label={`${a.viagem.destino} ${rs(a.lucro)}`} style={{ left: P(r) + '%', bottom: 28 + pt[k] * 20, background: r < 1 ? 'var(--ruim)' : 'var(--tinta)' }} onClick={() => abre({ via: a })} />)}<small style={{ left: P(1) + '%' }}>mínimo</small><small style={{ left: P(1 / (1 - m.alvo)) + '%' }}>meta</small></div></section></div>
}

const TELA: Record<PainelId, (p: { m: M; abre: Abre }) => ReactNode> = { saldo: Saldo, decisoes: Decisoes, mapa: Mapa, cem: Cem, ritmo: Ritmo }

function alertas(d: Dados) {
  const h = hoje(), placa = (id: string) => d.caminhoes.find(c => c.id === id)?.placa ?? '', nome = (l: { id: string; nome: string }[], id: string) => l.find(x => x.id === id)?.nome ?? ''
  return [
    ...d.depositos.filter(x => x.ativo).flatMap(x => { const q = situacaoDeposito(d, x), dv = divergencias(d, x).filter(l => Date.parse(l.m.em) > Date.now() - 30 * 864e5); return [
      ...(q.comprar ? [{ k: 'dp' + x.id, i: 'deposito', t: q.baixo ? `Compre diesel para o ${nomeDeposito(x)}` : `Programe a compra do ${nomeDeposito(x)}`, s: `Restam ${nu(q.saldo!)} litros${q.dias != null && !q.baixo ? `, mínimo em ${q.dias} ${q.dias === 1 ? 'dia' : 'dias'}` : ''}`, p: '/depositos' }] : []),
      ...(dv.length ? [{ k: 'db' + x.id, i: 'deposito', t: `A bomba do ${x.nome} não confere`, s: (n => n > 0 ? `${nu(n, 1)} litros sem registro` : 'Leitura menor que a esperada')(dv.reduce((a, l) => a + Math.max(0, l.falta), 0)), p: `/depositos?m=${dv.at(-1)!.m.id}` }] : [])] }),
    ...(xs => xs.length ? [{ k: 'q', i: 'dinheiro', t: xs.length === 1 ? `${xs[0].cliente?.nome ?? xs[0].nome} não pagou ${rs(xs[0].aberto)}` : `${xs.length} contas atrasadas, ${rs(xs.reduce((a, x) => a + x.aberto, 0))}`, s: xs.length === 1 ? `${xs[0].ref}, venceu em ${dt(xs[0].vence)}` : [...new Set(xs.map(x => x.cliente?.nome ?? 'sem cliente'))].slice(0, 3).join(', '), p: '/dinheiro' }] : [])(contas(d, h).filter(x => x.situacao === 'atrasado')),
    ...contas(d, h).filter(x => x.tipo === 'medir' && x.o!.status === 'concluida').map(x => ({ k: x.id, i: 'obra', t: `Falta medir ${x.nome}`, s: `A obra terminou e ${rs(x.aberto)} ainda não foi cobrado`, p: `/obras?o=${x.o!.id}` })),
    ...d.acertos.filter(a => a.concorda === false && !a.pago_em).map(a => ({ k: 'a' + a.viagem_id, i: 'acerto', t: `${nome(d.motoristas, a.motorista_id)} não concordou com o acerto`, s: a.motivo ?? '', p: `/acertos?v=${a.viagem_id}` })),
    ...(xs => xs.length ? [{ k: 'g', i: xs[0].l.tipo, t: xs.length === 1 ? `Confira um gasto de ${rs(xs[0].l.valor)}` : `${xs.length} gastos para conferir`, s: `${xs[0].l.caminhao_id ? placa(xs[0].l.caminhao_id) : 'Sem caminhão ou máquina'}, ${nomeTipo(xs[0].l.tipo).toLowerCase()}: ${xs[0].m[0].toLowerCase()}`, p: xs.length === 1 ? `/pagar?g=${xs[0].l.id}` : '/pagar' }] : [])(aConferir(d, maisDias(h, -30))),
    ...retornos(d).filter(r => r.para.data >= maisDias(h, -60)).reverse().map(r => ({ k: 'r' + r.para.id, i: 'mecanica', t: `${nome(d.servicos, r.de.servico_id)} do ${placa(r.de.caminhao_id)} voltou em ${haQuanto(r.dias)}`, s: `Feito antes por ${nome(d.prestadores, r.de.prestador_id)}`, p: '/oficinas' })),
    ...vencimentos(d).filter(x => x.data <= maisDias(h, 30)).map(x => ({ k: x.k, i: 'data', t: `${x.nome} de ${x.de}`, s: `${x.data < h ? 'Venceu' : 'Vence'} em ${dt(x.data)}`, p: x.motorista ? '/motoristas' : '/frota' })),
    ...d.caminhoes.filter(c => c.ativo).flatMap(c => { const x = revisao(d, c); return x && x.faltam <= 1000 ? [{ k: 'w' + c.id, i: 'mecanica', t: x.faltam <= 0 ? `${c.placa} passou da revisão` : `Revisão do ${c.placa} em ${nu(x.faltam)} km`, s: `Prevista para ${nu(x.proxima)} km`, p: '/frota' }] : [] }),
    ...d.caminhoes.filter(c => c.ativo).flatMap(c => { const r = consumoReal(d.lancamentos.filter(l => l.caminhao_id === c.id)); return r && r < c.consumo_kml * .92 ? [{ k: c.id, i: 'combustivel', t: `${c.placa} gasta mais diesel`, s: `${nu(r, 2)} km/l. Esperado ${nu(c.consumo_kml, 2)}`, p: '/frota' }] : [] }),
    ...d.financiamentos.flatMap(f => { const s = situacao(f, h); return s.proximo && s.proximo <= maisDias(h, 5) ? [{ k: 'f' + f.caminhao_id, i: 'barras', t: `Parcela do ${placa(f.caminhao_id)}`, s: `${rs(s.parcela)} em ${dt(s.proximo)}`, p: '/frota' }] : [] }),
    ...aPagar(d).filter(l => l.vencimento! <= maisDias(h, 5)).map(l => ({ k: 'v' + l.id, i: l.tipo, t: `Conta de ${rs2(l.valor)} ${l.vencimento! < h ? 'venceu' : 'vence'} em ${dt(l.vencimento!)}`, s: [deQuem(d, l), l.descricao].filter(Boolean).join(', '), p: '/pagar' })),
    ...mapaOleo(d).flatMap(({ v, l }) => l.filter(x => x.situacao === 'passou' || x.situacao === 'perto').map(x => ({ k: 'o' + (v.c ?? v.m)!.id + x.oleo, i: 'oleo', t: `${x.nome} ${v.c ? `do ${v.c.placa}` : `da ${v.m!.modelo}`}`, s: x.situacao === 'passou' ? `Passou ${nu(-x.faltam!)} ${v.c ? 'km' : 'horas'} da troca` : `Trocar em ${nu(x.faltam!)} ${v.c ? 'km' : 'horas'}`, p: '/oleo' }))),
  ]
}

/** Até a primeira viagem concluída com frete, o painel vira uma lista do que falta fazer. */
export function passos(d: Dados) {
  const pronta = d.viagens.some(v => v.status === 'concluida' && fretesDe(d, v.id).length > 0)
  const l: [string, string, string, boolean][] = [
    ['Cadastre um caminhão', 'Placa, modelo e média de consumo.', '/frota', d.caminhoes.length > 0],
    ['Preencha os custos dele', 'IPVA, seguro, pneus e reserva de oficina. Sem isso, o lucro parece maior do que é.', '/frota', d.caminhaoCustos.some(c => c.ipva_anual + c.seguro_anual + c.pneus_valor_jogo + c.manutencao_km > 0)],
    ['Cadastre o motorista', 'Com o e-mail dele, para ele entrar no app.', '/motoristas', d.motoristas.length > 0],
    ['Diga quem costuma dirigir', 'No cadastro do caminhão. Em cada viagem dá para trocar.', '/frota', d.atribuicoes.some(a => !a.fim)],
    ['Crie a primeira viagem', 'Destino, km, cliente e valor do frete.', '/viagens', d.viagens.some(v => v.status !== 'cancelada' && fretesDe(d, v.id).length > 0)],
    ['Peça ao motorista para iniciar e concluir', 'Ele informa o km do painel e lança os gastos pelo celular.', '/viagens', pronta],
  ]
  return { pronta, l }
}
function Primeiros({ d }: { d: Dados }) {
  const ir = useNavigate(), { l } = passos(d), vez = l.findIndex(x => !x[3]), feitos = l.filter(x => x[3]).length
  return <section className="papel pilha"><div className="linha entre"><h2>Primeiros passos</h2><span className="suave num">{feitos} de {l.length}</span></div><div className="prop"><i style={{ width: feitos / l.length * 100 + '%' }} /></div>
    <div className="passos">{l.map(([t, x, p, ok], i) => <button key={t} className={'passo' + (ok ? ' feito' : i === vez ? ' vez' : '')} onClick={() => ir(p)}><i>{ok ? <Icone n="ok" /> : i + 1}</i><div><h3>{t}</h3>{!ok && <p className="suave p">{x}</p>}</div></button>)}</div></section>
}

export function Painel() {
  const { d, s } = useApp(), ir = useNavigate(), [dias, setDias] = useState(30), [x, setX] = useState<Parameters<Abre>[0] | null>(null), [pergunta, setPergunta] = useState(false), [tudo, setTudo] = useState(false), largo = useLargo(), pronta = useMemo(() => passos(d).pronta, [d])
  const m = useMemo(() => montar(d, dias), [d, dias]), al = useMemo(() => alertas(d), [d])
  const meus = d.acessos.find(a => a.email === s.email.toLowerCase())?.paineis ?? PAINEIS_PADRAO
  const paineis = PAINEIS.filter(([k]) => meus.includes(k)).map(([k]) => { const Tela = TELA[k]; return <Tela key={k} m={m} abre={setX} /> }), escolher = pronta && <button className="bt" onClick={() => ir('/ajustes')}><Icone n="ajustes" />Escolher painéis</button>
  const poucos = largo ? 5 : 3, corta = !tudo && al.length > poucos + 1
  const atencao = al.length > 0 && <section className="papel"><h2>Precisa de atenção</h2>{al.slice(0, corta ? poucos : undefined).map(a => <button className="fila aten" key={a.k} onClick={() => ir(a.p)}><Icone n={a.i} /><div><h3>{a.t}</h3><p className="p suave">{a.s}</p></div></button>)}{corta && <button className="bt" style={{ marginTop: 10 }} onClick={() => setTudo(true)}>Ver mais {al.length - poucos}</button>}</section>
  const periodo = pronta && <Seg<number> rotulo="Período" v={dias} muda={setDias} itens={[[30, '30 dias'], [60, '60 dias'], [90, '90 dias']]} />, folha = x && <Folha key={JSON.stringify('via' in x ? x.via.viagem.id : x)} m={m} x={x} abre={setX} fechar={() => setX(null)} />
  const vazio = <section className="papel pilha"><p>Nenhuma viagem com frete foi concluída neste período.</p><div><button className="bt forte" onClick={() => ir('/viagens')}>Ir para viagens</button></div></section>
  const obras = pronta && <PainelObras key="obras" dias={dias} fretes={m.t.lucro} />
  if (largo) {
    const { t, a0 } = m, muda = (v: number) => a0.n > 0 && <><span className={v < 0 ? 'cai' : 'sobe'}>{rs(Math.abs(v))} a {v < 0 ? 'menos' : 'mais'}</span> que antes</>
    return <><div className="linha entre"><div className="ti"><h1>{pronta ? 'Resultado' : 'Vamos começar'}</h1>{pronta && <Info k="resultado" />}</div><div className="linha">{periodo}{escolher}</div></div>
      {!pronta ? <Primeiros d={d} /> : !m.as.length ? vazio : <><Indicadores i={[{ n: d.obras.length ? 'Lucro dos fretes' : 'Lucro', v: <Valor n={t.lucro} />, ruim: t.lucro < 0, s: muda(t.lucro - a0.lucro), ir: a0.n > 0 ? () => setX({ tema: 'porque' }) : undefined }, { n: 'Frete total', v: rs(t.frete), s: muda(t.frete - a0.frete) }, { n: 'Custo total', v: rs(t.total), s: `${rs2(t.total / t.km)} por km` }, { n: 'Margem', v: pct(t.margem), ruim: t.margem < 0, s: `Meta de ${pct(m.alvo)}` }, { n: 'Fretes que não se pagaram', v: `${t.prejuizos} de ${t.n}`, ruim: t.prejuizos > 0, s: t.prejuizos ? 'Ver quais foram' : 'Todos se pagaram', ir: t.prejuizos ? () => setX({ tema: 'perdas' }) : undefined }]} /><Blocos m={m} abre={setX} /></>}
      <div className="painel-web">{pronta && m.as.length > 0 && <div className="paineis" key={dias}><div className="cartoes">{paineis}</div></div>}<div className="pilha">{obras}{atencao}</div></div>{folha}</>
  }
  return <>
    <div className="linha entre"><div className="ti"><h1>{pronta ? 'Resultado' : 'Vamos começar'}</h1>{pronta && <Info k="resultado" />}</div>{periodo}</div>
    {pronta && <button className="busca-ia" onClick={() => setPergunta(true)}><Icone n="lupa" />Pergunte: quem está me devendo?</button>}
    {!pronta ? <Primeiros d={d} /> : !m.as.length ? vazio : <Topo m={m} abre={setX} />}
    {atencao}
    {pronta && m.as.length > 0 && <><div className="paineis" key={dias}>{paineis}</div><Blocos m={m} abre={setX} /></>}
    {obras}
    {escolher}{pergunta && <Perguntar fechar={() => setPergunta(false)} />}
    {folha}</>
}

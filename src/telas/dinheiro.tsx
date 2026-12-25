import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Info, T } from '../ajuda'
import { hoje } from '../dados/api'
import { janela, maisDias } from '../dominio/analise'
import { aPagar, acertar, arredonda, somaMeses } from '../dominio/custos'
import { aConferir, aReceber, atrasoMedio, cidade, diasAte, porCliente, previsao, venceFrete, type AReceber, type Movimento } from '../dominio/dinheiro'
import { semAcento } from '../dominio/oficina'
import type { Cliente, FormaPagamento, Lancamento, TipoLancamento, Viagem } from '../dominio/tipos'
import { zap } from '../pdf'
import { Campo, Icone, Janela, Num, Seg, Valor, dt, escreve, nu, pct, rs, rs2, useApp, useForm } from '../ui'
import { Acertar, SeloAcerto, nomeForma } from './acerto'
import { Gasto, TIPOS, nomeTipo } from './gasto'

const ABAS: [string, string][] = [['/dinheiro', 'Receber'], ['/pagar', 'Pagar'], ['/acertos', 'Acertos'], ['/previsao', 'Previsão']]
const Abas = () => { const ir = useNavigate(), { pathname } = useLocation(); return <div style={{ maxWidth: 520 }}><Seg rotulo="Dinheiro" v={pathname} muda={ir} itens={ABAS} /></div> }
const Grupo = ({ t, v, children }: { t: ReactNode; v?: string; children: ReactNode }) => <><div className="grupo-t"><h3>{t}</h3>{v && <span className="num suave">{v}</span>}</div>{children}</>
const quando = (h: string, data: string) => { const n = diasAte(h, data); return n < -1 ? `há ${-n} dias` : n === -1 ? 'ontem' : n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias` }
const soma = (xs: { aberto: number }[]) => xs.reduce((s, x) => s + x.aberto, 0)

/* Receber --------------------------------------------------------------------------------------------------------------- */
function Recebe({ x, fechar }: { x: AReceber; fechar(): void }) {
  const { d, api, fazer } = useApp(), f = useForm({ valor: escreve(x.aberto), em: hoje() }), ja = x.f.recebido ?? 0, h = hoje(), atrasa = x.cliente && atrasoMedio(d, x.cliente.id)
  const texto = `Olá${x.cliente ? `, ${x.cliente.nome}` : ''}! Tudo bem? Passando para lembrar do frete de ${rs2(x.aberto)}, ${x.v.origem} a ${x.v.destino}, de ${dt(x.v.data_saida)}${x.situacao === 'atrasado' ? `, que venceu em ${dt(x.vence)}` : `, com vencimento em ${dt(x.vence)}`}. Pode me confirmar a previsão de pagamento? Obrigado!`
  return <Janela titulo={x.cliente?.nome ?? `Frete para ${cidade(x.v.destino)}`} fechar={fechar} acao="Registrar recebimento" enviar={async () => {
    const v = f.num('valor', 'Valor recebido', .01, x.aberto + .005); await fazer(() => api.receberFrete(x.f.id, arredonda(ja + v), f.txt('em', 'Data')), v < x.aberto - .005 ? 'Parte recebida. O resto continua em aberto' : 'Frete recebido')
  }}>
    <table><tbody><tr><td>Viagem {x.v.numero}, {cidade(x.v.destino)}</td><td className="dir num">{rs2(x.f.valor)}</td></tr>{ja > 0 && <tr><td>Já recebido</td><td className="dir num">−{rs2(ja)}</td></tr>}<tr className="total"><td>Falta receber</td><td className="dir num">{rs2(x.aberto)}</td></tr></tbody></table>
    <p className={x.situacao === 'atrasado' ? 'nota forte' : 'suave'}>{x.situacao === 'atrasado' ? 'Venceu' : 'Vence'} em {dt(x.vence)}, {quando(h, x.vence)}{x.f.forma_pagamento && `. ${nomeForma(x.f.forma_pagamento)}`}.{atrasa && atrasa.dias > 0 && ` Este cliente costuma atrasar ${atrasa.dias} ${atrasa.dias === 1 ? 'dia' : 'dias'}.`}</p>
    <div className="duas"><Campo r="Quanto entrou" dica="Se veio só uma parte, mude o valor."><Num {...f.liga('valor')} rs /></Campo><Campo r="Data"><input type="date" max={h} {...f.liga('em')} /></Campo></div>
    <a className="bt" href={zap(texto, x.cliente?.telefone)} target="_blank" rel="noreferrer"><Icone n="enviar" />{x.situacao === 'atrasado' ? 'Cobrar pelo WhatsApp' : 'Lembrar pelo WhatsApp'}</a>
  </Janela>
}
export function Receber() {
  const { d, api, fazer } = useApp(), ir = useNavigate(), h = hoje(), [ab, setAb] = useState<AReceber | null>(null), [fo, setFo] = useState<FormaPagamento | ''>(''), [erro, setErro] = useState('')
  const todos = useMemo(() => aReceber(d, h), [d, h]), formas = [...new Set(todos.map(x => x.f.forma_pagamento).filter(Boolean))] as FormaPagamento[], xs = todos.filter(x => !fo || x.f.forma_pagamento === fo)
  const g = (s: AReceber['situacao']) => xs.filter(x => x.situacao === s), at = g('atrasado'), av = g('avencer'), ro = g('rodando')
  const feitos = d.fretes.filter(f => f.recebido_em && f.recebido_em >= maisDias(h, -30)).sort((a, b) => b.recebido_em!.localeCompare(a.recebido_em!)).slice(0, 30)
  const Lista = ({ l }: { l: AReceber[] }) => <>{l.map(x => <button className="fila via" key={x.f.id} onClick={() => setAb(x)}><div><h3>{x.cliente?.nome ?? cidade(x.v.destino)}</h3><p className="suave p">{x.cliente ? `${cidade(x.v.destino)}, viagem ${x.v.numero}` : `Viagem ${x.v.numero}, sem cliente`}{x.f.forma_pagamento && `, ${nomeForma(x.f.forma_pagamento)!.toLowerCase()}`}</p></div><div className="dir"><b className="num" style={{ fontSize: 18 }}>{rs(x.aberto)}</b><p className="p" style={{ color: x.situacao === 'atrasado' ? 'var(--ruim)' : 'var(--suave)' }}>{x.situacao === 'atrasado' ? quando(h, x.vence) : dt(x.vence)}</p></div></button>)}</>
  return <><Abas /><div className="linha entre"><div className="ti"><h1>A receber</h1><Info k="receber" /></div><button className="bt" onClick={() => ir('/clientes')}><Icone n="pessoas" />Clientes</button></div>
    <section className="topo"><p className="num grande"><Valor n={soma(at) + soma(av)} /></p>{at.length > 0 && <span className="selo prejuizo">{rs(soma(at))} em atraso</span>}</section>
    {formas.length > 1 && <div className="fichas" style={{ marginBottom: 0 }}><button aria-pressed={!fo} onClick={() => setFo('')}>Todos</button>{formas.map(k => <button key={k} aria-pressed={fo === k} onClick={() => setFo(k)}>{nomeForma(k)}</button>)}</div>}
    <section className="papel">{at.length > 0 && <Grupo t="Atrasados" v={rs(soma(at))}><Lista l={at} /></Grupo>}{av.length > 0 && <Grupo t="A vencer" v={rs(soma(av))}><Lista l={av} /></Grupo>}{ro.length > 0 && <Grupo t="De viagens que não terminaram" v={rs(soma(ro))}><Lista l={ro} /></Grupo>}{!xs.length && <p className="suave">Nada a receber. Os fretes das viagens aparecem aqui até você marcar como recebidos.</p>}</section>
    {feitos.length > 0 && <section className="papel"><details className="semana"><summary><h3>Recebidos nos últimos 30 dias</h3><b className="num">{feitos.length}</b></summary>{feitos.map(f => { const v = d.viagens.find(x => x.id === f.viagem_id); return <div className="fila via" key={f.id}><div><h3 style={{ fontSize: 16 }}>{d.clientes.find(c => c.id === f.cliente_id)?.nome ?? (v ? cidade(v.destino) : '')}</h3><p className="suave p">{dt(f.recebido_em!)} <button className="bt txt" style={{ minHeight: 32, padding: '0 6px' }} onClick={() => fazer(() => api.receberFrete(f.id, 0, null), 'Voltou para a receber').catch(e => setErro(e.message))}>Desfazer</button></p></div><span className="num">{rs(f.recebido ?? 0)}</span></div> })}{erro && <p className="erro">{erro}</p>}</details></section>}
    {ab && <Recebe x={ab} fechar={() => setAb(null)} />}</>
}

/* Pagar ------------------------------------------------------------------------------------------------------------------ */
function Conta({ l, fechar, abre }: { l: Lancamento; fechar(): void; abre(l: Lancamento): void }) {
  const { d, api, fazer } = useApp(), f = useForm({ em: hoje() })
  return <Janela titulo={l.descricao || nomeTipo(l.tipo)} fechar={fechar} acao="Marcar como paga" enviar={() => fazer(() => api.pagarConta(l.id, f.txt('em', 'Data')), 'Conta paga')}>
    <p className="num" style={{ fontSize: 34 }}>{rs2(l.valor)}</p><p className="suave">{nomeTipo(l.tipo)}, {d.caminhoes.find(c => c.id === l.caminhao_id)?.placa}. Compra em {dt(l.data)}, {l.vencimento! < hoje() ? 'venceu' : 'vence'} em {dt(l.vencimento!)}.</p>
    <Campo r="Paga em"><input type="date" max={hoje()} {...f.liga('em')} /></Campo><button type="button" className="bt" onClick={() => abre(l)}>Ver comprovante ou corrigir</button></Janela>
}
function NovaConta({ fechar }: { fechar(): void }) {
  const { d, api, fazer } = useApp(), f = useForm({ caminhao: d.caminhoes.find(c => c.ativo)?.id ?? '', tipo: 'mecanica', valor: '', descricao: '', data: hoje(), vence: '', vezes: '1' })
  return <Janela titulo="Nova conta" fechar={fechar} enviar={async () => {
    if (!f.v.caminhao) throw new Error('Cadastre um caminhão antes.')
    const n = Math.round(f.num('vezes', 'Parcelas', 1, 24)), total = f.num('valor', 'Valor total', .01), v1 = f.txt('vence', 'Primeiro vencimento'), desc = f.txt('descricao', 'Para quem ou o quê')
    if (v1 < f.v.data) throw new Error('O vencimento não pode ser antes da compra.')
    const parte = Math.floor(total / n * 100) / 100
    await fazer(async () => { for (let i = 0; i < n; i++) await api.lancar({ id: crypto.randomUUID(), caminhao_id: f.v.caminhao, motorista_id: null, viagem_id: null, tipo: f.v.tipo as TipoLancamento, data: f.v.data, valor: i ? parte : arredonda(total - parte * (n - 1)), litros: null, km: null, tanque_cheio: false, descricao: n > 1 ? `${desc} (${i + 1} de ${n})` : desc, comprovante: null, pago_por: 'empresa', vencimento: somaMeses(v1, i) }, null) }, n > 1 ? `${n} parcelas incluídas` : 'Conta incluída')
  }}><Campo r="Para quem ou o quê"><input {...f.liga('descricao')} placeholder="Ex.: Pneus Sul, 4 pneus" maxLength={80} /></Campo><div className="duas"><Campo r="Caminhão"><select {...f.liga('caminhao')}>{d.caminhoes.filter(c => c.ativo).map(c => <option key={c.id} value={c.id}>{c.placa} {c.modelo}</option>)}</select></Campo><Campo r="Tipo"><select {...f.liga('tipo')}>{TIPOS.filter(t => t[0] !== 'combustivel').map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
    <Campo r="Valor total"><Num {...f.liga('valor')} rs /></Campo><Campo r="Em quantas parcelas"><Num {...f.liga('vezes')} /></Campo><Campo r="Data da compra"><input type="date" max={hoje()} {...f.liga('data')} /></Campo><Campo r="Primeiro vencimento"><input type="date" {...f.liga('vence')} /></Campo></div></Janela>
}
export function Pagar() {
  const { d, api, fazer } = useApp(), h = hoje(), [ps, setPs] = useSearchParams(), pedido = ps.get('g'), [ab, setAb] = useState<Lancamento | null>(null), [ed, setEd] = useState<Lancamento | null>(null), [nova, setNova] = useState(false), [erro, setErro] = useState('')
  useEffect(() => { if (!pedido) return; const l = d.lancamentos.find(x => x.id === pedido); if (l) setEd(l); setPs({}, { replace: true }) }, [pedido]) // eslint-disable-line
  const xs = useMemo(() => aPagar(d), [d]), conf = useMemo(() => aConferir(d, maisDias(h, -60)), [d, h]), at = xs.filter(l => l.vencimento! < h), av = xs.filter(l => l.vencimento! >= h), t = (l: Lancamento[]) => l.reduce((s, x) => s + x.valor, 0)
  const pagas = d.lancamentos.filter(l => l.pago_em && l.pago_em >= maisDias(h, -30)).sort((a, b) => b.pago_em!.localeCompare(a.pago_em!)), placa = (id: string) => d.caminhoes.find(c => c.id === id)?.placa
  const Lista = ({ l }: { l: Lancamento[] }) => <>{l.map(x => <button className="fila via" key={x.id} onClick={() => setAb(x)}><div><h3>{x.descricao || nomeTipo(x.tipo)}</h3><p className="suave p">{nomeTipo(x.tipo)}, {placa(x.caminhao_id)}</p></div><div className="dir"><b className="num" style={{ fontSize: 18 }}>{rs(x.valor)}</b><p className="p" style={{ color: x.vencimento! < h ? 'var(--ruim)' : 'var(--suave)' }}>{x.vencimento! < h ? quando(h, x.vencimento!) : dt(x.vencimento!)}</p></div></button>)}</>
  return <><Abas /><div className="linha entre"><h1>A pagar</h1><button className="bt forte" onClick={() => setNova(true)}><Icone n="mais" />Nova conta</button></div>
    <section className="topo"><p className="num grande"><Valor n={t(xs)} /></p>{at.length > 0 && <span className="selo prejuizo">{rs(t(at))} em atraso</span>}</section>
    {conf.length > 0 && <section className="papel"><T t="Gastos para conferir" k="conferir" />{conf.slice(0, 8).map(({ l, m }) => <button className="fila via" key={l.id} onClick={() => setEd(l)}><div><h3>{placa(l.caminhao_id)}, {nomeTipo(l.tipo).toLowerCase()}</h3><p className="p" style={{ color: 'var(--aviso)' }}>{m[0]}</p></div><b className="num">{rs(l.valor)}</b></button>)}</section>}
    <section className="papel">{at.length > 0 && <Grupo t="Atrasadas" v={rs(t(at))}><Lista l={at} /></Grupo>}{av.length > 0 && <Grupo t="A vencer" v={rs(t(av))}><Lista l={av} /></Grupo>}{!xs.length && <p className="suave">Nenhuma conta a prazo em aberto.</p>}<p className="suave p" style={{ marginTop: 14 }}>Parcelas dos caminhões e salários estão em Previsão.</p></section>
    {pagas.length > 0 && <section className="papel"><details className="semana"><summary><h3>Pagas nos últimos 30 dias</h3><b className="num">{pagas.length}</b></summary>{pagas.map(l => <div className="fila via" key={l.id}><div><h3 style={{ fontSize: 16 }}>{l.descricao || nomeTipo(l.tipo)}</h3><p className="suave p">{dt(l.pago_em!)} <button className="bt txt" style={{ minHeight: 32, padding: '0 6px' }} onClick={() => fazer(() => api.pagarConta(l.id, null), 'Voltou para a pagar').catch(e => setErro(e.message))}>Desfazer</button></p></div><span className="num">{rs(l.valor)}</span></div>)}{erro && <p className="erro">{erro}</p>}</details></section>}
    {ab && <Conta l={ab} fechar={() => setAb(null)} abre={l => { setAb(null); setEd(l) }} />}{ed && <Gasto l={ed} fechar={() => setEd(null)} />}{nova && <NovaConta fechar={() => setNova(false)} />}</>
}

/* Acertos ---------------------------------------------------------------------------------------------------------------- */
export function Acertos() {
  const { d } = useApp(), [ps, setPs] = useSearchParams(), pedida = ps.get('v'), [ab, setAb] = useState<Viagem | null>(null)
  useEffect(() => { if (!pedida) return; const v = d.viagens.find(x => x.id === pedida); if (v) setAb(v); setPs({}, { replace: true }) }, [pedida]) // eslint-disable-line
  const vs = useMemo(() => d.viagens.filter(v => v.status === 'concluida').sort((a, b) => (b.data_chegada ?? '').localeCompare(a.data_chegada ?? '')).map(v => { const x = d.acertos.find(a => a.viagem_id === v.id); return { v, x, saldo: x?.saldo ?? acertar(v, d).saldo } }), [d])
  const abertos = vs.filter(y => !y.x && y.v.data_chegada! >= maisDias(hoje(), -120)), pend = vs.filter(y => y.x && (!y.x.pago_em && Math.abs(y.saldo) >= .01 || !y.x.concorda)), prontos = vs.filter(y => y.x && !pend.includes(y)).slice(0, 30), deve = [...abertos, ...pend.filter(y => !y.x!.pago_em)].reduce((s, y) => s + y.saldo, 0)
  const Lista = ({ l }: { l: typeof vs }) => <>{l.map(({ v, x, saldo }) => <button className="fila via" key={v.id} onClick={() => setAb(v)}><div><h3>{d.motoristas.find(m => m.id === v.motorista_id)?.nome}</h3><p className="suave p">{cidade(v.destino)}, {dt(v.data_chegada ?? v.data_saida)}</p></div><div className="dir"><b className="num" style={{ fontSize: 18, color: saldo < 0 ? 'var(--ruim)' : undefined }}>{rs(saldo)}</b>{x && <div style={{ marginTop: 4 }}><SeloAcerto a={x} /></div>}</div></button>)}</>
  return <><Abas /><div className="ti"><h1>Acertos</h1><Info k="acerto" /></div>
    <section className="topo"><p className="num grande"><Valor n={Math.abs(deve)} /></p><span className="selo neutro">{deve < 0 ? 'motoristas devolvem' : 'a pagar aos motoristas'}</span></section>
    <section className="papel">{pend.length > 0 && <Grupo t="Fechados, falta concluir"><Lista l={pend} /></Grupo>}{abertos.length > 0 && <Grupo t="Para fechar"><Lista l={abertos} /></Grupo>}{!pend.length && !abertos.length && <p className="suave">Nenhum acerto pendente. Quando uma viagem termina, ela aparece aqui.</p>}</section>
    {prontos.length > 0 && <section className="papel"><details className="semana"><summary><h3>Concluídos</h3><b className="num">{prontos.length}</b></summary><Lista l={prontos} /></details></section>}
    {ab && <Janela titulo={`${d.motoristas.find(m => m.id === ab.motorista_id)?.nome}, viagem ${ab.numero}`} fechar={() => setAb(null)}><p className="suave">{ab.origem} a {ab.destino}, {dt(ab.data_saida)} a {dt(ab.data_chegada ?? ab.data_saida)}</p><Acertar v={ab} /></Janela>}</>
}

/* Previsão ---------------------------------------------------------------------------------------------------------------- */
const ICONE: Record<Movimento['tipo'], string> = { receber: 'dinheiro', pagar: 'outros', parcela: 'viagem', salario: 'pessoas', documento: 'data', acerto: 'acerto', viagem: 'combustivel' }
export function Previsao() {
  const { d, api, fazer } = useApp(), ir = useNavigate(), h = hoje(), p = useMemo(() => previsao(d, h), [d, h]), par = d.parametros, tem = par.saldo_caixa != null, [ed, setEd] = useState(false), f = useForm({ saldo: escreve(par.saldo_caixa) })
  const semanas = useMemo(() => { let s = p.inicial; return Array.from({ length: 5 }, (_, i) => ({ de: maisDias(h, i * 7), ate: i === 4 ? p.ate : maisDias(h, i * 7 + 6) })).map(x => { const it = p.itens.filter(m => m.data >= x.de && m.data <= x.ate), v = (k: number) => it.filter(m => m.valor * k > 0).reduce((a, m) => a + m.valor, 0); s += v(1) + v(-1); return { ...x, it, entra: v(1), sai: -v(-1), saldo: s } }) }, [p, h])
  const falta = p.menor.saldo < -.5
  return <><Abas /><div className="ti"><h1>Próximos 30 dias</h1><Info k="previsao" /></div>
    <section className="papel pilha"><div><p className="suave">{!tem ? 'Entra menos sai' : falta ? `Falta dinheiro em ${dt(p.menor.data)}` : 'Menor saldo no período'}</p><p className="num" style={{ fontSize: 'clamp(40px,12vw,60px)', letterSpacing: '-.045em', lineHeight: 1.05, color: (tem ? p.menor.saldo : p.final) < -.5 ? 'var(--ruim)' : undefined }}><Valor n={tem ? p.menor.saldo : p.final} /></p></div>
      <div className="fatos"><div><p className="p suave">Entra</p><b className="num" style={{ color: 'var(--ganho)' }}>{rs(p.entra)}</b></div><div><p className="p suave">Sai</p><b className="num">{rs(p.sai)}</b></div>{tem && <><div><p className="p suave">Saldo de partida</p><b className="num">{rs(p.inicial)}</b></div><div><p className="p suave">Saldo em {dt(p.ate)}</p><b className="num" style={{ color: p.final < 0 ? 'var(--ruim)' : undefined }}>{rs(p.final)}</b></div></>}</div>
      {tem && <p className="suave p">Saldo informado em {dt(par.saldo_em!)}.</p>}<button className="bt" onClick={() => setEd(true)}>{tem ? 'Atualizar saldo' : 'Informar o saldo em conta'}</button></section>
    {p.atrasados > 0 && <p className="nota">{rs(p.atrasados)} de fretes atrasados ficaram de fora. <button className="bt txt" style={{ minHeight: 30, padding: 0 }} onClick={() => ir('/dinheiro')}>Ver quem deve</button></p>}
    <section className="papel"><h2 style={{ marginBottom: 6 }}>Semana a semana</h2>{semanas.map((s, i) => <details className="semana" key={s.de} open={i === 0 && s.it.length > 0 && s.it.length < 7}><summary><h3>{i === 0 ? 'Esta semana' : `${dt(s.de)} a ${dt(s.ate)}`}</h3><b className="num" style={{ color: (tem ? s.saldo : s.entra - s.sai) < -.5 ? 'var(--ruim)' : undefined }}>{rs(tem ? s.saldo : s.entra - s.sai)}</b><p className="suave p">Entra {rs(s.entra)}, sai {rs(s.sai)}</p></summary>
      {s.it.map(m => <button className="fila aten" style={{ gridTemplateColumns: '28px minmax(0,1fr) auto' }} key={m.id} onClick={() => ir(m.link)}><Icone n={ICONE[m.tipo]} /><div><h3 style={{ fontSize: 16 }}>{m.nome}</h3><p className="suave p">{[dt(m.data), m.sub, m.estimado && 'estimado'].filter(Boolean).join(', ')}</p></div><span className="num" style={{ color: m.valor > 0 ? 'var(--ganho)' : undefined }}>{m.valor > 0 ? '+' : ''}{rs(m.valor)}</span></button>)}{!s.it.length && <p className="suave p" style={{ paddingBottom: 12 }}>Nada previsto.</p>}</details>)}
      <div className="linha" style={{ gap: 0, marginTop: 8 }}><p className="suave p">O que é "estimado"</p><Info k="estimado" /></div></section>
    {ed && <Janela titulo="Saldo em conta" fechar={() => setEd(false)} enviar={() => fazer(() => api.salvarSaldo(f.v.saldo.trim() ? f.num('saldo', 'Saldo', -1e9) : null), 'Saldo atualizado')}><Campo r="Quanto há hoje nas contas da empresa" dica="Some todas. Atualize quando quiser uma previsão mais certeira. Deixe vazio para não usar."><Num {...f.liga('saldo')} rs auto /></Campo></Janela>}</>
}

/* Clientes ---------------------------------------------------------------------------------------------------------------- */
function FormCliente({ c, fechar }: { c?: Cliente; fechar(): void }) {
  const { d, api, fazer } = useApp(), f = useForm({ nome: c?.nome ?? '', telefone: c?.telefone ?? '', prazo: escreve(c?.prazo_dias) }), [ativo, setAtivo] = useState(c?.ativo ?? true), h = hoje(), at = c && atrasoMedio(d, c.id)
  const fs = c ? d.fretes.filter(x => x.cliente_id === c.id).flatMap(x => { const v = d.viagens.find(y => y.id === x.viagem_id); return v ? [{ x, v }] : [] }).sort((a, b) => b.v.data_saida.localeCompare(a.v.data_saida)) : []
  return <Janela titulo={c ? c.nome : 'Novo cliente'} fechar={fechar} enviar={async () => {
    const nome = f.txt('nome', 'Nome').replace(/\s+/g, ' '); if (nome.length < 2) throw new Error('Confira o campo "Nome".')
    if (d.clientes.some(x => x.id !== c?.id && semAcento(x.nome) === semAcento(nome))) throw new Error('Já existe um cadastro com esse nome.')
    await fazer(() => api.salvarCliente({ id: c?.id ?? crypto.randomUUID(), nome, telefone: f.v.telefone.trim() || null, prazo_dias: f.v.prazo.trim() ? Math.round(f.num('prazo', 'Prazo', 0, 365)) : null, ativo }), 'Cliente salvo')
  }}><Campo r="Nome"><input {...f.liga('nome')} maxLength={80} /></Campo><div className="duas"><Campo r="WhatsApp"><input type="tel" {...f.liga('telefone')} maxLength={40} /></Campo><Campo r="Prazo (dias)" i={<Info k="prazo" />}><Num {...f.liga('prazo')} /></Campo></div>
    {c && <><label className="check">Aparece na lista<input type="checkbox" checked={ativo} onChange={e => setAtivo(e.target.checked)} /></label>{at && <p className={at.dias > 3 ? 'nota' : 'nota bem'}>{at.dias ? `Costuma pagar ${at.dias} ${at.dias === 1 ? 'dia' : 'dias'} depois do combinado.` : 'Costuma pagar em dia.'}</p>}
      <div><h3>Fretes</h3>{fs.slice(0, 30).map(({ x, v }) => <div className="fila via" key={x.id}><div>{cidade(v.destino)}<p className="suave p">{dt(v.data_saida)}, {x.recebido_por === 'motorista' ? 'motorista recebeu' : (x.recebido ?? 0) >= x.valor - .01 ? `recebido em ${dt(x.recebido_em!)}` : v.status === 'cancelada' ? 'viagem cancelada' : `vence em ${dt(venceFrete(x, v, c))}`}</p></div><span className="num" style={{ color: x.recebido_por === 'empresa' && v.status === 'concluida' && (x.recebido ?? 0) < x.valor - .01 && venceFrete(x, v, c) < h ? 'var(--ruim)' : undefined }}>{rs(x.valor)}</span></div>)}{!fs.length && <p className="suave">Nenhum frete ainda. Escolha este cliente ao criar a viagem.</p>}</div></>}</Janela>
}
export function Clientes() {
  const { d } = useApp(), ir = useNavigate(), [dias, setDias] = useState(90), [ed, setEd] = useState<Cliente | 'novo' | null>(null), h = hoje(), r = useMemo(() => porCliente(d, janela(h, dias), h), [d, h, dias]), sem = r.find(x => !x.id), mx = Math.max(...r.map(x => Math.abs(x.lucro)), 1)
  const l = d.clientes.map(c => ({ c, r: r.find(x => x.id === c.id) })).sort((a, b) => +b.c.ativo - +a.c.ativo || (b.r?.lucro ?? -1e12) - (a.r?.lucro ?? -1e12) || a.c.nome.localeCompare(b.c.nome))
  return <><div><button className="bt txt" style={{ padding: 0 }} onClick={() => ir('/dinheiro')}>Voltar para Dinheiro</button></div><div className="linha entre"><h1>Clientes</h1><button className="bt forte" onClick={() => setEd('novo')}><Icone n="mais" />Novo</button></div>
    <div style={{ maxWidth: 420 }}><Seg<number> rotulo="Período" v={dias} muda={setDias} itens={[[30, '30 dias'], [90, '90 dias'], [365, '1 ano']]} /></div>
    <section className="papel entra" key={dias}>{l.map(({ c, r }) => <button className="fila via" key={c.id} onClick={() => setEd(c)}><div><h3>{c.nome}{!c.ativo && ' (fora da lista)'}</h3><p className="suave p">{r ? `${r.n} ${r.n === 1 ? 'frete' : 'fretes'}, margem ${pct(r.margem)}` : 'Nenhum frete no período'}{r && r.aberto > 0 && `, deve ${rs(r.aberto)}`}</p></div>{r && <b className="num" style={{ fontSize: 18, color: r.lucro < 0 ? 'var(--ruim)' : undefined }}>{rs(r.lucro)}</b>}{r && <div className="lb" style={{ gridColumn: '1/-1' }}><i style={{ width: Math.max(1, Math.abs(r.lucro) / mx * 100) + '%', background: r.lucro < 0 ? 'var(--ruim)' : 'var(--tinta)' }} /></div>}</button>)}{!l.length && <p className="suave">Nenhum cliente ainda. Você também pode incluir ao criar uma viagem.</p>}</section>
    <p className="suave p">O valor é o lucro dos fretes concluídos no período, já descontados os custos.{sem && ` ${nu(sem.n)} ${sem.n === 1 ? 'frete está' : 'fretes estão'} sem cliente.`}</p>
    {ed && <FormCliente c={ed === 'novo' ? undefined : ed} fechar={() => setEd(null)} />}</>
}

import { Rascunhos, useRascunho } from '../rascunho'
import type { Rascunho } from '../dominio/tipos'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Info, T } from '../ajuda'
import { hoje } from '../dados/api'
import { GRUPOS, analisarViagem, fretesDe, type Resultado } from '../dominio/custos'
import type { Dados, Lancamento, OpcaoRota, Viagem } from '../dominio/tipos'
import { RotaCartao } from '../mapa'
import { BarraCusto, Campo, ErroDe, Icone, Janela, junta, Etapa, Falta, Legenda, Num, Recolhido, Seg, Selo, dt, escreve, ler, nu, pct, rs, rs2, useApp, useForm } from '../ui'
import { Veiculo } from '../veiculo'
import { Tabela, useLargo } from '../web'
import { Cidade } from '../cidade'
import { cidadeCerta } from '../dominio/cidades'
import { chaveRota } from '../dominio/dinheiro'
import { choques, habitual, pedagioDaViagem } from '../dominio/dupla'
import { pedagioPorEixo } from '../dominio/rota'
import { TipoCarga } from './carga'
import { CartaoDiesel } from './diesel'
import { EditorFretes, Ficha, lerFretes, linhaFrete, type LinhaFrete } from './ficha'
import { Propostas } from './propostas'
import { Gasto, nomeTipo } from './gasto'
import { AbasServicos, NovoServico } from './obras'
import type { Item } from './oficina'
import { JanelaRota, paraViagem, porCusto } from './rotas'

export const nomeDe = (d: Dados, id: string) => d.motoristas.find(m => m.id === id)?.nome ?? 'Sem motorista'
export const camDe = (d: Dados, id: string) => d.caminhoes.find(c => c.id === id)!

export const TabelaCusto = ({ r }: { r: Resultado }) => <table><tbody>{GRUPOS.map(([k, n]) => <tr key={k}><td><span className="linha" style={{ gap: 9, flexWrap: 'nowrap' }}><i className="cor" style={{ background: `var(--${k})` }} />{n}</span></td><td className="dir suave">{r.total ? pct(r.grupos[k] / r.total) : ''}</td><td className="dir num">{rs(r.grupos[k])}</td></tr>)}<tr className="total"><td>Custo total</td><td className="dir suave">{rs2(r.custoKm)}/km</td><td className="dir num">{rs(r.total)}</td></tr></tbody></table>

function Detalhe({ v, fechar, editar, repetir }: { v: Viagem; fechar(): void; editar(): void; repetir(): void }) {
  const { d } = useApp(), largo = useLargo(), a = analisarViagem(v, d), c = camDe(d, v.caminhao_id), ls = d.lancamentos.filter(l => l.viagem_id === v.id)
  const [gasto, setGasto] = useState<Lancamento | null>(null), rota = d.rotas.find(r => r.viagem_id === v.id)
  return <><Janela titulo={`Viagem ${v.numero}: ${v.destino}`} fechar={fechar}>
    <div className="linha"><Veiculo c={c} /><div style={{ flex: '1 1 160px' }}><p>{nomeDe(d, v.motorista_id)}</p><p className="suave p">{v.origem}, {dt(v.data_saida)}{v.data_chegada ? ` a ${dt(v.data_chegada)}` : ''}, {nu(a.km)} km no total</p></div><Selo v={a.veredito} previsto={v.status !== 'concluida'} /></div>
    {/* O que decide vem primeiro; o mapa fica recolhido no celular */}
    {a.frete != null && <div className="linha entre"><div><p className="suave p">Frete</p><b className="num" style={{ fontSize: 24 }}>{rs(a.frete)}</b></div><div><p className="suave p">{a.lucro < 0 ? 'Prejuízo' : 'Lucro'}</p><b className="num" style={{ fontSize: 24, color: a.lucro < 0 ? 'var(--ruim)' : 'var(--bom)' }}>{rs(Math.abs(a.lucro))}</b></div><div><p className="suave p">Frete mínimo <Info k="frete_minimo" /></p><b className="num" style={{ fontSize: 24 }}>{rs(a.freteMinimo)}</b></div><div><p className="suave p">Para {nu(d.parametros.margem_alvo_pct)}% de margem</p><b className="num" style={{ fontSize: 24 }}>{rs(a.freteAlvo)}</b></div></div>}
    <BarraCusto grupos={a.grupos} frete={a.frete} toque /><Legenda />
    <div className="acoes-l"><button type="button" className="bt" onClick={repetir}><Icone n="repetir" />Repetir viagem</button><button type="button" className="bt" onClick={editar}>Editar</button></div>
    {rota && v.status === 'em_andamento' && <CartaoDiesel v={v} />}{rota && <Recolhido titulo="Mapa da rota" aberto={largo}><RotaCartao rota={rota} viagem={v.id} titulo={`${v.origem.split(',')[0]} a ${v.destino.split(',')[0]}`} caminhao={v.caminhao_id} h={170} /></Recolhido>}
    <Ficha v={v} />
    <T h={3} k="custo" t="Custo da viagem" /><TabelaCusto r={a} />
    {a.pedagioEstimado && <p className="nota">{v.status === 'concluida' ? 'O motorista não lançou pedágio. A conta usa o valor previsto.' : 'Pedágio ainda pelo valor previsto.'}</p>}
    {ls.length > 0 && <div><h3 style={{ marginBottom: 8 }}>Gastos lançados</h3>{ls.map(l => <button type="button" className="fila via" key={l.id} onClick={() => setGasto(l)}><div>{l.deposito_id ? l.descricao : d.servicos.find(x => x.id === l.servico_id)?.nome ?? nomeTipo(l.tipo)}<p className="suave p">{[dt(l.data), d.prestadores.find(x => x.id === l.prestador_id)?.nome, l.litros && `${nu(l.litros)} litros`, l.pago_por === 'motorista' ? 'pago por ele' : !l.deposito_id && 'pago pela empresa', l.vencimento && (l.pago_em ? `pago em ${dt(l.pago_em)}` : `vence ${dt(l.vencimento)}`), l.comprovante && 'com foto'].filter(Boolean).join(', ')}</p></div><span className="num">{rs2(l.valor)}</span></button>)}</div>}
  </Janela>{gasto && <Gasto l={gasto} fechar={() => setGasto(null)} />}</>
}

export function FormViagem({ v, base: base0, de, cliente, rota: rota0, r, fechar }: { v?: Viagem; r?: Rascunho; base?: Partial<Record<string, string>>; de?: Viagem; cliente?: Item | null; rota?: RotaFeita | null; fechar(): void }) {
  const base: Partial<Record<string, string>> | undefined = r?.dados.f ?? base0
  const { d, api, fazer } = useApp(), m = v ?? de, at = d.atribuicoes.find(a => !a.fim && (!m || a.caminhao_id === m.caminhao_id))
  const f = useForm({ caminhao: m?.caminhao_id ?? at?.caminhao_id ?? d.caminhoes[0]?.id ?? '', motorista: v?.motorista_id ?? at?.motorista_id ?? de?.motorista_id ?? d.motoristas[0]?.id ?? '', origem: m?.origem ?? d.viagens.at(-1)?.origem ?? '', destino: m?.destino ?? '', carga: m?.carga ?? '', data: v?.data_saida ?? hoje(), dias: escreve(m?.dias_previstos ?? 1), km: escreve(m?.km_previsto), vazio: escreve(m?.km_vazio), status: v?.status ?? 'planejada', ...base } as Record<string, string>)
  const [fretes, setFretes] = useState<LinhaFrete[]>(() => { if (r) return r.dados.fretes; const quem = (id?: string | null) => d.clientes.find(c => c.id === id) ?? null, x = m ? fretesDe(d, m.id).map(y => linhaFrete(v ? y : { ...y, id: crypto.randomUUID(), vencimento: null }, '', quem(y.cliente_id))) : []; return x.length ? x : [{ ...linhaFrete(undefined, base?.frete, cliente, base?.vale), comissao: base?.comissao ?? '' }] })
  const rasc = useRascunho('frete', !v, r, { f: f.v, fretes })
  const [mapa, setMapa] = useState(false), [rota, setRota] = useState<RotaFeita | null>(rota0 ?? null), chave = `${f.v.caminhao}|${f.v.origem.trim()}|${f.v.destino.trim()}`, cam = d.caminhoes.find(c => c.id === f.v.caminhao), pronta = !!cam && !!f.v.origem.trim() && !!f.v.destino.trim(), chave0 = useRef(chave)
  // Qualquer motorista dirige qualquer caminhão. O caminhão sugere quem costuma dirigir, até a pessoa escolher outro.
  const escolheu = useRef(!!m || !!base?.motorista)
  // Viagem nova: com as duas cidades, o app preenche km e dias. O que a pessoa já mudou fica como está.
  const nova = !v && !de && !base?.km, auto = useRef<Record<string, string>>({ km: '', vazio: '', dias: '1' }), [conta, setConta] = useState<{ indo?: boolean; t?: string }>({})
  const trajeto = nova && cam && cidadeCerta(f.v.origem) && cidadeCerta(f.v.destino) && chaveRota(f.v.origem, f.v.destino).split('>').every((x, _, a) => x && a[0] !== a[1]) ? chave : ''
  useEffect(() => {
    setConta({}); if (!trajeto || !cam) return
    let vivo = true; const o = f.v.origem.trim(), dst = f.v.destino.trim()
    const poe = (c: Record<string, string>) => { const a = auto.current; auto.current = { ...a, ...c }; f.setV(x => ({ ...x, ...Object.fromEntries(Object.entries(c).filter(([k]) => x[k] === a[k])) })) }
    const t = setTimeout(async () => {
      const u = d.viagens.filter(x => x.status !== 'cancelada' && chaveRota(x.origem, x.destino) === chaveRota(o, dst)).sort((a, b) => b.data_saida.localeCompare(a.data_saida))[0]
      if (u) { poe({ km: escreve(u.km_previsto), vazio: escreve(u.km_vazio), dias: escreve(u.dias_previstos) }); return setConta({ t: `Km e dias iguais aos da viagem ${u.numero}, que fez este caminho. Mude se precisar.` }) }
      setConta({ indo: true })
      try {
        const r = await api.rotas(o, dst, cam); if (!vivo) return
        const m = porCusto(d, cam, r.rotas, pedagioPorEixo(d, o, dst)?.valor ?? null)[0]
        poe({ km: String(m.km), vazio: String(m.km), dias: String(Math.max(1, Math.ceil(m.minutos * 2 / 60 / 9))) }); setRota({ chave: trajeto, o: m })
        setConta({ t: `Calculado pela rota mais barata, contando a volta vazia. Confira os dias.` })
      } catch (e) { if (vivo) setConta({ t: api.demo ? (e as Error).message + ' Aqui, preencha os km.' : 'Não consegui calcular a distância agora. Preencha os km, ou tente de novo em Calcular rota no mapa.' }) }
    }, 450)
    return () => { vivo = false; clearTimeout(t) }
  }, [trajeto]) // eslint-disable-line
  const troca = (id: string) => f.setV(x => ({ ...x, caminhao: id, motorista: escolheu.current ? x.motorista : habitual(d, id) ?? x.motorista }))
  // Pedágio ninguém digita: o app prevê e depois vale o que o motorista lançar
  const n = (k: string) => Math.max(0, ler(f.v[k]) || 0), feita = rota?.chave === chave ? rota.o : null, pedagio = !cam ? 0 : base?.pedagio && chave === chave0.current ? Math.max(0, ler(base.pedagio) || 0) : pedagioDaViagem(d, { cam, origem: f.v.origem, destino: f.v.destino, km: n('km'), vazio: n('vazio'), rota: feita, v })
  const largo = useLargo(), bate = choques(d, { id: v?.id, caminhao: f.v.caminhao, motorista: f.v.motorista, saida: f.v.data, dias: n('dias') }, hoje())
  return <><Janela titulo={v ? `Editar viagem ${v.numero}` : de ? `Repetir viagem ${de.numero}` : 'Nova viagem'} acao={v ? 'Salvar' : 'Criar viagem'} fechar={fechar} rascunho={!v} etapas={largo ? undefined : ['Trajeto', 'Carga e valor']} antes={v ? 'principal' : undefined} enviar={async confira => {
    if (!f.v.caminhao || !f.v.motorista) throw new Error('Cadastre um caminhão e um motorista antes.')
    const id = v?.id ?? crypto.randomUUID(), c = junta({
      origem: () => f.txt('origem', 'Cidade de saída'), destino: () => f.txt('destino', 'Cidade de destino'), data: () => f.txt('data', 'Data de saída'),
      dias: () => Math.round(f.num('dias', 'Dias', 1, 90)), km: () => Math.round(f.num('km', 'Ida com carga', 1, 20000)), vazio: () => Math.round(f.num('vazio', 'Volta sem carga', 0, 20000)),
      // o frete fica na segunda etapa
      fretes: () => { try { return lerFretes(fretes, id, f.v.origem.trim(), f.v.destino.trim()) } catch (e) { throw new Falta('f-fretes', (e as Error).message, undefined, 1) } },
    })
    const x: Viagem = { ...(v ?? { numero: 0, data_chegada: null, km_inicial: null, km_final: null }), id, caminhao_id: f.v.caminhao, motorista_id: f.v.motorista, origem: c.origem, destino: c.destino, carga: f.v.carga.trim() || null, status: f.v.status as Viagem['status'], data_saida: c.data, dias_previstos: c.dias, km_previsto: c.km, km_vazio: c.vazio, pedagio_previsto: pedagio }
    const fs = c.fretes
    if (x.status === 'cancelada' && v && v.status !== 'cancelada') confira([`A viagem ${v.numero}, para ${x.destino}, será cancelada e sai das listas do escritório e do motorista.`])
    const novos = [...new Map(fretes.flatMap(l => l.cliente && fs.some(y => y.id === l.id) && !d.clientes.some(c => c.id === l.cliente!.id) ? [[l.cliente.id, l.cliente] as const] : [])).values()]
    await fazer(async () => { for (const c of novos) await api.salvarCliente({ id: c.id, nome: c.nome, telefone: null, prazo_dias: null, ativo: true }); await api.salvarViagem(x, fs, rota?.chave === chave ? paraViagem(rota.o, x.id) : undefined); if (f.v.proposta) await api.propostaViagem(f.v.proposta, x.id).catch(() => { /* a viagem já está criada */ }); await rasc.concluir() }, v ? 'Viagem salva' : 'Viagem criada')
  }}>
    <Etapa n={0}>{de && <p className="suave">Trajeto, km, cliente e frete vieram da viagem {de.numero}. Confira a data e salve.</p>}
    <div className="duas"><Campo obr r="Caminhão"><select id="f-cam" value={f.v.caminhao} onChange={e => troca(e.target.value)}>{d.caminhoes.filter(c => c.ativo || c.id === v?.caminhao_id).map(c => <option key={c.id} value={c.id}>{c.placa} {c.modelo}</option>)}</select></Campo>
      <Campo obr r="Motorista"><select {...f.liga('motorista')} onChange={e => { escolheu.current = true; f.liga('motorista').onChange(e) }}>{d.motoristas.filter(m => (m.ativo && m.dirige !== false) || m.id === v?.motorista_id).map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}</select></Campo>
      <Cidade obr id="f-origem" r="Cidade de saída" v={f.v.origem} muda={x => f.setV(a => ({ ...a, origem: x }))} /><Cidade obr id="f-destino" r="Cidade de destino" v={f.v.destino} muda={x => f.setV(a => ({ ...a, destino: x }))} />
      {(conta.indo || conta.t) && <p className="suave p cheio" role="status">{conta.indo ? <><span className="gira" /> Calculando os km deste caminho</> : conta.t}</p>}
      <BotaoRota cheia ok={rota?.chave === chave} ativo={pronta} abrir={() => setMapa(true)} />
      <CamposKm f={f} />
      <Campo obr r="Dias, com a volta"><Num {...f.liga('dias')} /></Campo>
      <Campo obr r="Data de saída"><input type="date" {...f.liga('data')} /></Campo>{bate.map(b => <p className="nota cheio" key={b.v.id}>{b.quem === 'motorista' ? nomeDe(d, b.v.motorista_id) : `O caminhão ${camDe(d, b.v.caminhao_id)?.placa}`} já tem a viagem {b.v.numero}, para {b.v.destino}, de {dt(b.v.data_saida)} a {dt(b.volta)}. Confira antes de salvar.</p>)}</div></Etapa>
    <Etapa n={1}><div className="duas"><TipoCarga v={f.v.carga} muda={x => f.setV(a => ({ ...a, carga: x }))} />{v && <Campo r="Situação" dica="Iniciar e concluir é feito pelo motorista, com o km do painel."><select {...f.liga('status')}><option value={v.status}>{SIT[v.status]}</option>{v.status !== 'cancelada' && <option value="cancelada">Cancelada</option>}</select></Campo>}</div>
    {n('km') > 0 && (pedagio > 0 || feita?.temPedagio) && <div className="linha" style={{ gap: 2, flexWrap: 'nowrap' }}><p className="suave p">{pedagio > 0 ? <>Pedágio previsto pelo app: <b className="num">{rs(pedagio)}</b></> : 'Este caminho tem pedágio. O valor entra quando o motorista lançar.'}</p><Info k="pedagio_previsto" /></div>}
    <div id="f-fretes" tabIndex={-1} className="pilha"><ErroDe campo="f-fretes" /><EditorFretes motorista={f.v.motorista} xs={fretes} muda={setFretes} origem={f.v.origem} destino={f.v.destino} /></div></Etapa>{rasc.aviso}
  </Janela>{mapa && cam && <JanelaRota cam={cam} origem={f.v.origem} destino={f.v.destino} usar={o => { setRota({ chave, o }); f.setV(x => ({ ...x, ...camposDaRota(o, x) })) }} fechar={() => setMapa(false)} />}</>
}
/** Km da ida e da volta. A volta acompanha a ida até a pessoa mudar. */
export const CamposKm = ({ f }: { f: { v: Record<string, string>; setV(g: (x: any) => any): void; liga(k: any): { id: string; value: string; onChange: (e: any) => void } } }) => <>
  <Campo obr r="Ida com carga (km)" i={<Info k="km_ida" />} dica="Da saída até a entrega."><Num {...f.liga('km')} onChange={e => { const km = e.target.value; f.setV(x => ({ ...x, km, vazio: x.vazio === x.km ? km : x.vazio })) }} /></Campo>
  <Campo obr r="Volta sem carga (km)" i={<Info k="km_volta" />} dica="Se voltar carregado, ponha 0."><Num {...f.liga('vazio')} /></Campo></>
/** Rota calculada e para qual caminhão e trajeto ela vale. */
export interface RotaFeita { chave: string; o: OpcaoRota }
/** Km de ida; a volta vazia acompanha quando era igual. Pedágio de ida, e de volta se o caminhão volta. */
export function camposDaRota(o: OpcaoRota, x: Record<string, string>) {
  const vazio = x.vazio === x.km ? String(o.km) : x.vazio, volta = (Number(vazio.replace(',', '.')) || 0) >= o.km * .6
  return { km: String(o.km), vazio, ...(o.pedagio != null && { pedagio: escreve(o.pedagio * (volta ? 2 : 1)) }) }
}
export const BotaoRota = ({ ok, ativo, abrir, cheia }: { ok: boolean; ativo: boolean; abrir(): void; cheia?: boolean }) => <div className={cheia ? 'cheio' : undefined}><button type="button" className="bt g" style={{ minHeight: 50 }} disabled={!ativo} onClick={abrir}><Icone n={ok ? 'ok' : 'rota'} />{ok ? 'Rota calculada. Ver de novo' : 'Calcular rota no mapa'}</button></div>
const nomeMes = (m: string) => { const s = new Date(m + '-15T12:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1) }
/** Antes da primeira viagem de cada mês: quantas são e quanto somam os fretes. */
export function TituloMes({ xs, i, soma = true }: { xs: Viagem[]; i: number; soma?: boolean }) {
  const { d } = useApp(), m = xs[i].data_saida.slice(0, 7)
  if (i && xs[i - 1].data_saida.startsWith(m)) return null
  const doMes = xs.filter(x => x.data_saida.startsWith(m)), total = doMes.flatMap(x => fretesDe(d, x.id)).reduce((s, f) => s + Number(f.valor), 0)
  return <h2 className="grupo-t"><span>{nomeMes(m)}</span><span className="suave">{doMes.length} {doMes.length === 1 ? 'viagem' : 'viagens'}{soma && total > 0 && `, ${rs(total)}`}</span></h2>
}
export const SIT = { planejada: 'Planejada', em_andamento: 'Rodando', concluida: 'Concluída', cancelada: 'Cancelada' }

export function Viagens() {
  const { d } = useApp(), [st, setSt] = useState('todas'), [q, setQ] = useState(''), [ab, setAb] = useState<Viagem | null>(null), [ed, setEd] = useState<{ v?: Viagem; de?: Viagem; r?: Rascunho } | null>(null), [n, setN] = useState(40), largo = useLargo(), [cam, setCam] = useState(''), [mot, setMot] = useState('')
  const [ps, setPs] = useSearchParams(), pedida = ps.get('v'), novo = ps.has('novo')
  useEffect(() => { if (novo) { setEd({}); setPs({}, { replace: true }) } }, [novo]) // eslint-disable-line
  // Aberta por uma notificação: /viagens?v=id
  useEffect(() => { if (!pedida) return; const v = d.viagens.find(x => x.id === pedida); if (v && ps.has('editar')) setEd({ v }); else if (v) setAb(v); setPs({}, { replace: true }) }, [pedida]) // eslint-disable-line
  const vs = useMemo(() => d.viagens.filter(v => (st === 'todas' ? v.status !== 'cancelada' : v.status === st) && (!largo || (!cam || v.caminhao_id === cam) && (!mot || v.motorista_id === mot)) && `${v.destino} ${v.origem} ${camDe(d, v.caminhao_id)?.placa} ${nomeDe(d, v.motorista_id)} ${v.numero}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.data_saida.localeCompare(a.data_saida)), [d, st, q, largo, cam, mot])
  const xs = useMemo(() => largo ? vs.map(v => ({ v, a: analisarViagem(v, d) })) : [], [vs, d, largo]), com = xs.filter(x => x.a.frete != null), soma = (f: (a: Resultado) => number) => com.reduce((s, x) => s + f(x.a), 0)
  const seg = <Seg<string> rotulo="Situação" v={st} muda={setSt} itens={[['todas', 'Todas'], ['planejada', 'Planejadas'], ['em_andamento', 'Rodando'], ['concluida', 'Concluídas']]} />, busca = <input id="busca" type="search" aria-label="Buscar viagem" placeholder="Buscar destino, placa ou motorista" value={q} onChange={e => setQ(e.target.value)} style={{ flex: '1 1 240px', width: 'auto' }} />
  // a chave mantém o formulário aberto quando a janela muda de tamanho
  const janelas = <Fragment key="janelas">{ab && <Detalhe v={ab} fechar={() => setAb(null)} editar={() => { setEd({ v: ab }); setAb(null) }} repetir={() => { setEd({ de: ab }); setAb(null) }} />}{ed && <FormViagem {...ed} fechar={() => setEd(null)} />}</Fragment>
  if (largo) return <><div className="linha entre"><h1>Fretes</h1><NovoServico /></div><Rascunhos tipo="frete" abrir={r => setEd({ r })} /><Propostas />
    <section className="quadro"><div className="filtros">{seg}<select aria-label="Caminhão" value={cam} onChange={e => setCam(e.target.value)}><option value="">Todos os caminhões</option>{d.caminhoes.map(c => <option key={c.id} value={c.id}>{c.placa} {c.modelo}</option>)}</select><select aria-label="Motorista" value={mot} onChange={e => setMot(e.target.value)}><option value="">Todos os motoristas</option>{d.motoristas.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}</select>{busca}</div>
      <Tabela key={`${st}${cam}${mot}${q}`} nome="Viagens" xs={xs} id={x => x.v.id} abrir={x => setAb(x.v)} vazio="Nenhuma viagem encontrada." notas={<span className="so-largo"><Legenda /></span>} pe={['', `${xs.length} ${xs.length === 1 ? 'viagem' : 'viagens'}`, '', '', '', '', '', rs(soma(a => a.frete!)), <span style={{ color: soma(a => a.lucro) < 0 ? 'var(--ruim)' : undefined }}>{rs(soma(a => a.lucro))}</span>, '']} cols={[
        { t: 'Nº', o: x => x.v.numero, v: x => <span className="suave">{x.v.numero}</span> }, { t: 'Caminhão', o: x => camDe(d, x.v.caminhao_id).placa, v: x => <Veiculo c={camDe(d, x.v.caminhao_id)} /> }, { t: 'Destino', o: x => x.v.destino, v: x => <><b>{x.v.destino}</b><small>de {x.v.origem}</small></> },
        { t: 'Motorista', c: 'so-medio', o: x => nomeDe(d, x.v.motorista_id), v: x => <span className="nq">{nomeDe(d, x.v.motorista_id)}</span> }, { t: 'Saída', o: x => x.v.data_saida, v: x => <span className="nq">{dt(x.v.data_saida)}</span> }, { t: 'Situação', o: x => x.v.status, v: x => <span className={'sit ' + x.v.status}>{SIT[x.v.status]}</span> },
        { t: 'Custos e frete', c: 'so-largo', v: x => <BarraCusto grupos={x.a.grupos} frete={x.a.frete} /> }, { t: 'Frete', dir: true, o: x => x.a.frete, v: x => x.a.frete == null ? '–' : rs(x.a.frete) },
        { t: 'Lucro', dir: true, o: x => x.a.frete == null ? null : x.a.lucro, v: x => x.a.frete == null ? '–' : <b style={{ color: x.a.lucro < 0 ? 'var(--ruim)' : undefined }}>{rs(x.a.lucro)}<small>{pct(x.a.lucro / x.a.frete)}</small></b> }, { t: 'Avaliação', o: x => x.a.frete ? x.a.lucro / x.a.frete : null, v: x => <Selo v={x.a.veredito} previsto={x.v.status !== 'concluida'} /> }]} /></section>{janelas}</>
  return <><AbasServicos /><div className="linha entre"><h1>Fretes</h1><NovoServico /></div><Rascunhos tipo="frete" abrir={r => setEd({ r })} /><Propostas />
    <div className="linha"><div style={{ flex: '1 1 330px' }}>{seg}</div>{busca}</div>
    <section className="papel entra" key={st}><Legenda />{vs.slice(0, n).map((v, i) => { const a = analisarViagem(v, d); return <Fragment key={v.id}><TituloMes xs={vs} i={i} soma={st !== 'cancelada'} /><button className="fila cam" onClick={() => setAb(v)}><Veiculo c={camDe(d, v.caminhao_id)} /><div className="meio"><h3>{v.destino}</h3><p className="suave p" style={{ marginBottom: 4 }}>{dt(v.data_saida)}, {nomeDe(d, v.motorista_id)}{v.status !== 'concluida' ? `. ${SIT[v.status]}` : ''}</p><BarraCusto grupos={a.grupos} frete={a.frete} /></div><div className="dir"><Selo v={a.veredito} previsto={v.status !== 'concluida'} />{a.frete != null && <p className="num" style={{ fontSize: 19, fontWeight: 700, marginTop: 5, color: a.lucro < 0 ? 'var(--ruim)' : undefined }}>{rs(Math.abs(a.lucro))}<small className="suave" style={{ display: 'block', fontSize: 12, fontWeight: 400 }}>{a.lucro < 0 ? 'prejuízo' : 'lucro'}</small></p>}</div></button></Fragment> })}{!vs.length && <p className="suave" style={{ marginTop: 14 }}>Nenhuma viagem encontrada.</p>}{vs.length > n && <button className="bt" onClick={() => setN(n + 40)}>Mostrar mais</button>}</section>
    {janelas}</>
}


import { Rascunhos } from '../rascunho'
import type { Rascunho } from '../dominio/tipos'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom'
import { CaixaAvisos, ConviteAvisos } from '../avisos'
import { Cabecalho, TopoWeb } from '../cabecalho'
import { NaoEnviados } from '../nao-enviados'
import { hoje } from '../dados/api'
import { agenda, semLancar, voltaDe } from '../dominio/atendimento'
import { fretesDe } from '../dominio/custos'
import { caminhoesDe } from '../dominio/dupla'
import type { Motorista, Viagem } from '../dominio/tipos'
import { RotaCartao } from '../mapa'
import { zap } from '../pdf'
import { Icone, Janela, Nav, Seg, dt, nu, rs, rs2, useApp } from '../ui'
import { Veiculo } from '../veiculo'
import { Lateral, Tabela, useLargo } from '../web'
import { nomeForma } from './acerto'
import { peso } from './ficha'
import { Caminhoes, Motoristas } from './admin'
import { Captar, ClientesAtende } from './captar'
import { Mais, ROTAS_MAIS, VoltaMais } from './mais'
import { Depositos } from './deposito'
import { Postos } from './diesel'
import { Maquinas } from './maquinas'
import { Oficinas } from './oficina'
import { OleoFrota } from './oleo'
import { Propostas } from './propostas'
import { AbasServicos, EmObra, NovoServico, Obras } from './obras'
import { FormViagem, SIT, TituloMes, camDe, nomeDe } from './viagens'

/* Perfil Atendimento: busca fretes, programa viagens e obras, acompanha os motoristas e cuida da frota. Custo, lucro, pagamento e acerto não chegam a estas telas nem ao aparelho. */
const Contato = ({ m, texto = '' }: { m?: Motorista; texto?: string }) => m?.telefone ? <div className="acoes-l"><a className="bt" href={`tel:${m.telefone.replace(/[^\d+]/g, '')}`} aria-label={`Ligar para ${m.nome}`}><Icone n="fone" />Ligar</a><a className="bt" href={zap(texto, m.telefone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${m.nome}`}><Icone n="enviar" />WhatsApp</a></div> : <p className="suave p">{m ? 'Sem telefone no cadastro.' : ''}</p>
const quando = (n: number) => n < -1 ? `Devia ter saído há ${-n} dias` : n === -1 ? 'Devia ter saído ontem' : n === 0 ? 'Sai hoje' : n === 1 ? 'Sai amanhã' : `Sai em ${n} dias`
const Prazo = ({ atraso }: { atraso: number }) => atraso ? <span className="selo prejuizo"><Icone n="relogio" />Atrasada {atraso} {atraso === 1 ? 'dia' : 'dias'}</span> : <span className="selo compensou"><Icone n="ok" />No prazo</span>
type Edicao = { v?: Viagem; de?: Viagem; base?: Record<string, string>; r?: Rascunho }

function Detalhe({ v, fechar, editar, repetir }: { v: Viagem; fechar(): void; editar(): void; repetir(): void }) {
  const { d } = useApp(), m = d.motoristas.find(x => x.id === v.motorista_id), rota = d.rotas.find(r => r.viagem_id === v.id), g = d.gastosDe.find(x => x.viagem_id === v.id), fs = fretesDe(d, v.id), aberta = v.status === 'planejada' || v.status === 'em_andamento'
  return <Janela titulo={`Viagem ${v.numero}: ${v.destino}`} fechar={fechar}>
    <div className="linha"><Veiculo c={camDe(d, v.caminhao_id)} /><div style={{ flex: '1 1 160px' }}><p>{m?.nome}</p><p className="suave p">De {v.origem}{v.carga && `. ${v.carga}`}</p></div><span className={'sit ' + v.status}>{SIT[v.status]}</span></div>
    <div className="acoes-l"><button type="button" className="bt" onClick={repetir}><Icone n="repetir" />Repetir viagem</button>{v.status !== 'cancelada' && <button type="button" className="bt" onClick={editar}>Editar</button>}</div>
    <table><tbody><tr><td>Saída</td><td className="dir">{dt(v.data_saida)}</td></tr><tr><td>{v.data_chegada ? 'Chegada' : 'Volta prevista'}</td><td className="dir">{dt(v.data_chegada ?? voltaDe(v))}</td></tr><tr><td>Ida com carga</td><td className="dir num">{nu(v.km_previsto)} km</td></tr>{v.km_vazio > 0 && <tr><td>Volta sem carga</td><td className="dir num">{nu(v.km_vazio)} km</td></tr>}{g && v.status !== 'planejada' && <tr><td>Gastos lançados</td><td className="dir">{g.n ? <>{g.n}{g.ultimo && `, último em ${dt(g.ultimo)}`}</> : 'Nenhum'}</td></tr>}</tbody></table>
    <section><h3>{fs.length > 1 ? `${fs.length} fretes` : 'Frete'}</h3>{fs.map((x, i) => <div className="frete ver" key={x.id} style={{ paddingBottom: 14 }}><div className="linha entre" style={{ flexWrap: 'nowrap', alignItems: 'start' }}><div><p>{d.clientes.find(c => c.id === x.cliente_id)?.nome ?? x.trecho ?? `Frete ${i + 1}`}</p><p className="suave p">{[x.cliente_id && x.trecho, x.peso_t && `${peso(x.peso_t)}${x.valor_t ? ` × ${rs2(x.valor_t)}` : ''}`, nomeForma(x.forma_pagamento), x.vale_pedagio > 0 && `vale-pedágio ${rs2(x.vale_pedagio)}`, x.recebido_por === 'motorista' && 'motorista recebe', x.vencimento && `vence em ${dt(x.vencimento)}`].filter(Boolean).join(', ')}</p></div><b className="num">{rs2(x.valor)}</b></div></div>)}{!fs.length && <p className="suave p">Nenhum frete informado.{aberta && ' Toque em Editar para incluir.'}</p>}</section>
    {rota && <RotaCartao rota={rota} viagem={v.id} titulo={`${v.origem.split(',')[0]} a ${v.destino.split(',')[0]}`} caminhao={v.caminhao_id} h={170} />}
    {aberta && <section className="pilha" style={{ gap: 10 }}><h3>Falar com {m?.nome.split(' ')[0]}</h3><Contato m={m} /></section>}
    {v.status === 'concluida' && <p className="suave p">Dá para corrigir até o administrador fechar o acerto do motorista.</p>}</Janela>
}

/** Detalhe e formulário, iguais nas duas telas. */
function useJanelas() {
  const { d } = useApp(), [ab, setAb] = useState<string | null>(null), [ed, setEd] = useState<Edicao | null>(null), v = d.viagens.find(x => x.id === ab)
  return { abrir: (x: Viagem) => setAb(x.id), editar: (v: Viagem) => setEd({ v }), nova: (base?: Record<string, string>) => setEd({ base }), retoma: (r: Rascunho) => setEd({ r }), janelas: <Fragment key="janelas">{v && <Detalhe v={v} fechar={() => setAb(null)} editar={() => { setEd({ v }); setAb(null) }} repetir={() => { setEd({ de: v }); setAb(null) }} />}{ed && <FormViagem {...ed} fechar={() => setEd(null)} />}</Fragment> }
}

function Acompanhar() {
  const { d } = useApp(), { rodando, aSair, livres } = useMemo(() => agenda(d, hoje()), [d]), { abrir, nova, janelas } = useJanelas(), mot = (id: string) => d.motoristas.find(m => m.id === id)
  const camDo = (m: Motorista) => caminhoesDe(d, m.id)[0]
  return <><div className="linha entre"><h1>Acompanhar</h1><NovoServico /></div>
    {(!d.caminhoes.length || !d.motoristas.length) && <p className="nota">Para programar viagens, cadastre antes um caminhão e um motorista em Mais.</p>}
    <div className="colunas atende"><section className="papel entra"><h2>Na estrada</h2>{rodando.map(({ v, volta, atraso }) => <div className="estrada" key={v.id}><button type="button" className="fila cam" onClick={() => abrir(v)}><Veiculo c={camDe(d, v.caminhao_id)} /><div className="meio"><h3>{v.destino}</h3><p className="suave p">{nomeDe(d, v.motorista_id)}. Saiu {dt(v.data_saida)}, volta {dt(volta)}</p></div><Prazo atraso={atraso} /></button>{(n => n != null && n >= 2 && <p className="p" style={{ color: 'var(--aviso)', marginBottom: 8 }}>Há {n} dias sem lançar gastos. Lembre o motorista.</p>)(semLancar(d, v, hoje()))}<Contato m={mot(v.motorista_id)} texto={(semLancar(d, v, hoje()) ?? 0) >= 2 ? `Olá, ${mot(v.motorista_id)?.nome.split(' ')[0]}! Não esqueça de lançar os gastos da viagem para ${v.destino.split(',')[0]} no app: diesel, pedágio, alimentação e o que mais tiver.` : ''} /></div>)}{!rodando.length && <p className="suave">Ninguém na estrada agora.</p>}</section>
      <div className="pilha"><EmObra /><section className="papel entra apoio"><h2>Para sair</h2>{aSair.map(({ v, faltam }) => <button type="button" className="fila cam" key={v.id} onClick={() => abrir(v)}><Veiculo c={camDe(d, v.caminhao_id)} /><div className="meio"><h3>{v.destino}</h3><p className="suave p">{nomeDe(d, v.motorista_id)}, {dt(v.data_saida)}</p></div><b className="p dir" style={{ color: faltam < 0 ? 'var(--ruim)' : undefined }}>{quando(faltam)}</b></button>)}{!aSair.length && <p className="suave">Nenhuma viagem programada.</p>}</section>
        {livres.length > 0 && <section className="papel entra apoio"><h2>Livres</h2><p className="suave p">Sem viagem. Toque para programar uma.</p>{livres.map(m => { const c = camDo(m); return <button type="button" className="fila cam" key={m.id} disabled={!d.caminhoes.length} onClick={() => nova({ motorista: m.id, ...(c && { caminhao: c.id }) })}>{c ? <Veiculo c={c} /> : <span className="suave p">Sem caminhão fixo</span>}<div className="meio"><h3>{m.nome}</h3></div><Icone n="mais" /></button> })}</section>}</div></div>{janelas}</>
}

function Viagens() {
  const { d } = useApp(), largo = useLargo(), { abrir, editar, nova, retoma, janelas } = useJanelas(), [st, setSt] = useState('todas'), [q, setQ] = useState(''), [n, setN] = useState(40), [ps, setPs] = useSearchParams(), pedida = ps.get('v'), novo = ps.has('novo')
  useEffect(() => { if (novo) { nova(); setPs({}, { replace: true }) } }, [novo]) // eslint-disable-line
  useEffect(() => { if (!pedida) return; const v = d.viagens.find(x => x.id === pedida); if (v && ps.has('editar') && v.status !== 'cancelada') editar(v); else if (v) abrir(v); setPs({}, { replace: true }) }, [pedida]) // eslint-disable-line
  const cliente = (v: Viagem) => [...new Set(fretesDe(d, v.id).map(f => d.clientes.find(c => c.id === f.cliente_id)?.nome).filter(Boolean))].join(', '), frete = (v: Viagem) => { const fs = fretesDe(d, v.id); return fs.length ? fs.reduce((s, f) => s + Number(f.valor), 0) : null }
  const xs = useMemo(() => d.viagens.filter(v => (st === 'todas' ? v.status !== 'cancelada' : v.status === st) && `${v.destino} ${v.origem} ${camDe(d, v.caminhao_id)?.placa} ${nomeDe(d, v.motorista_id)} ${v.numero} ${cliente(v)}`.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => b.data_saida.localeCompare(a.data_saida)), [d, st, q]) // eslint-disable-line
  const seg = <Seg<string> rotulo="Situação" v={st} muda={setSt} itens={[['todas', 'Todas'], ['planejada', 'Planejadas'], ['em_andamento', 'Rodando'], ['concluida', 'Concluídas']]} />, busca = <input id="busca" type="search" aria-label="Buscar viagem" placeholder="Buscar destino, cliente, placa ou motorista" value={q} onChange={e => setQ(e.target.value)} style={{ flex: '1 1 240px', width: 'auto' }} />
  const topo = <><AbasServicos /><div className="linha entre"><h1>Fretes</h1><NovoServico /></div><Rascunhos tipo="frete" abrir={retoma} /><Propostas /></>
  if (largo) return <>{topo}<section className="quadro"><div className="filtros">{seg}{busca}</div><Tabela key={st + q} nome="Viagens" xs={xs} id={v => v.id} abrir={abrir} vazio="Nenhuma viagem encontrada." cols={[
    { t: 'Nº', o: v => v.numero, v: v => <span className="suave">{v.numero}</span> }, { t: 'Caminhão', o: v => camDe(d, v.caminhao_id).placa, v: v => <Veiculo c={camDe(d, v.caminhao_id)} /> }, { t: 'Destino', o: v => v.destino, v: v => <><b>{v.destino}</b><small>de {v.origem}</small></> },
    { t: 'Motorista', o: v => nomeDe(d, v.motorista_id), v: v => <span className="nq">{nomeDe(d, v.motorista_id)}</span> }, { t: 'Cliente', o: cliente, v: v => cliente(v) || '–' }, { t: 'Saída', o: v => v.data_saida, v: v => <span className="nq">{dt(v.data_saida)}</span> },
    { t: 'Situação', o: v => v.status, v: v => <span className={'sit ' + v.status}>{SIT[v.status]}</span> }, { t: 'Frete', dir: true, o: frete, v: v => { const f = frete(v); return f == null ? '–' : rs(f) } }]} /></section>{janelas}</>
  return <>{topo}<div className="linha"><div style={{ flex: '1 1 330px' }}>{seg}</div>{busca}</div>
    <section className="papel entra" key={st}>{xs.slice(0, n).map((v, i) => { const f = frete(v); return <Fragment key={v.id}><TituloMes xs={xs} i={i} soma={st !== 'cancelada'} /><button type="button" className="fila cam" onClick={() => abrir(v)}><Veiculo c={camDe(d, v.caminhao_id)} /><div className="meio"><h3>{v.destino}</h3><p className="suave p">{dt(v.data_saida)}, {nomeDe(d, v.motorista_id)}</p></div><div className="dir"><span className={'sit p ' + v.status}>{SIT[v.status]}</span><p className="num" style={{ marginTop: 5 }}>{f == null ? <span className="suave p">Sem frete</span> : rs(f)}</p></div></button></Fragment> })}{!xs.length && <p className="suave">Nenhuma viagem encontrada.</p>}{xs.length > n && <button className="bt" onClick={() => setN(n + 40)}>Mostrar mais</button>}</section>{janelas}</>
}

export function AppAtendimento() {
  const { pathname } = useLocation(), largo = useLargo()
  return <div className="adm">{largo ? <Lateral /> : <Cabecalho />}{largo ? <TopoWeb /> : <Nav itens={[['/', 'Captar', 'alvo', '/captar'], ['/acompanhar', 'Acompanhar', 'painel'], ['/viagens', 'Serviços', 'servico', '/obras'], ['/clientes', 'Clientes', 'clientes'], ['/mais', 'Mais', 'menu', ROTAS_MAIS]]} />}
    <main className="miolo" key={pathname}><NaoEnviados />{pathname === '/' && <ConviteAvisos />}<Routes><Route path="/" element={<Captar />} /><Route path="/captar" element={<Captar />} /><Route path="/acompanhar" element={<Acompanhar />} /><Route path="/clientes" element={<ClientesAtende />} /><Route path="/mais" element={<Mais />} /><Route path="/frota" element={<Caminhoes />} /><Route path="/maquinas" element={<Maquinas abas={<VoltaMais />} />} /><Route path="/depositos" element={<Depositos abas={<VoltaMais />} />} /><Route path="/oleo" element={<OleoFrota abas={<VoltaMais />} />} /><Route path="/oficinas" element={<Oficinas abas={<VoltaMais />} />} /><Route path="/postos" element={<Postos abas={<VoltaMais />} />} /><Route path="/viagens" element={<Viagens />} /><Route path="/obras" element={<Obras />} /><Route path="/motoristas" element={<Motoristas />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes></main><CaixaAvisos /></div>
}

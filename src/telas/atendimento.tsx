import { Rascunhos } from '../rascunho'
import type { Rascunho } from '../dominio/tipos'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom'
import { CaixaAvisos, ConviteAvisos } from '../avisos'
import { Cabecalho, TopoWeb } from '../cabecalho'
import { hoje } from '../dados/api'
import { agenda, voltaDe } from '../dominio/atendimento'
import { fretesDe } from '../dominio/custos'
import { maquinaDe } from '../dominio/obras'
import { Maq } from '../maquina'
import { caminhoesDe } from '../dominio/dupla'
import type { Motorista, Viagem } from '../dominio/tipos'
import { RotaCartao } from '../mapa'
import { zap } from '../pdf'
import { Icone, Janela, Nav, Seg, dt, dtAno, nu, rs, rs2, useApp } from '../ui'
import { Veiculo } from '../veiculo'
import { Lateral, Tabela, useLargo } from '../web'
import { nomeForma } from './acerto'
import { peso } from './ficha'
import { AbasServicos, EmObra, NovoServico, Obras } from './obras'
import { FormViagem, SIT, camDe, nomeDe } from './viagens'

/* Perfil Atendimento: cadastra viagens e fretes e acompanha os motoristas. Custo, lucro, pagamento e acerto não chegam a estas telas nem ao aparelho. */
const Contato = ({ m }: { m?: Motorista }) => m?.telefone ? <div className="acoes-l"><a className="bt" href={`tel:${m.telefone.replace(/[^\d+]/g, '')}`} aria-label={`Ligar para ${m.nome}`}><Icone n="fone" />Ligar</a><a className="bt" href={zap('', m.telefone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${m.nome}`}><Icone n="enviar" />WhatsApp</a></div> : <p className="suave p">{m ? 'Sem telefone no cadastro.' : ''}</p>
const quando = (n: number) => n < -1 ? `Devia ter saído há ${-n} dias` : n === -1 ? 'Devia ter saído ontem' : n === 0 ? 'Sai hoje' : n === 1 ? 'Sai amanhã' : `Sai em ${n} dias`
const Prazo = ({ atraso }: { atraso: number }) => atraso ? <span className="selo prejuizo"><Icone n="relogio" />Atrasada {atraso} {atraso === 1 ? 'dia' : 'dias'}</span> : <span className="selo compensou"><Icone n="ok" />No prazo</span>
type Edicao = { v?: Viagem; de?: Viagem; base?: Record<string, string>; r?: Rascunho }

function Detalhe({ v, fechar, editar, repetir }: { v: Viagem; fechar(): void; editar(): void; repetir(): void }) {
  const { d } = useApp(), m = d.motoristas.find(x => x.id === v.motorista_id), rota = d.rotas.find(r => r.viagem_id === v.id), fs = fretesDe(d, v.id), aberta = v.status === 'planejada' || v.status === 'em_andamento'
  return <Janela titulo={`Viagem ${v.numero}: ${v.destino}`} fechar={fechar}>
    <div className="linha"><Veiculo c={camDe(d, v.caminhao_id)} /><div style={{ flex: '1 1 160px' }}><p>{m?.nome}</p><p className="suave p">De {v.origem}{v.carga && `. ${v.carga}`}</p></div><span className={'sit ' + v.status}>{SIT[v.status]}</span></div>
    <div className="acoes-l"><button type="button" className="bt" onClick={repetir}><Icone n="repetir" />Repetir viagem</button>{aberta && <button type="button" className="bt" onClick={editar}>Editar</button>}</div>
    <table><tbody><tr><td>Saída</td><td className="dir">{dt(v.data_saida)}</td></tr><tr><td>{v.data_chegada ? 'Chegada' : 'Volta prevista'}</td><td className="dir">{dt(v.data_chegada ?? voltaDe(v))}</td></tr><tr><td>Ida com carga</td><td className="dir num">{nu(v.km_previsto)} km</td></tr>{v.km_vazio > 0 && <tr><td>Volta sem carga</td><td className="dir num">{nu(v.km_vazio)} km</td></tr>}</tbody></table>
    <section><h3>{fs.length > 1 ? `${fs.length} fretes` : 'Frete'}</h3>{fs.map((x, i) => <div className="frete ver" key={x.id} style={{ paddingBottom: 14 }}><div className="linha entre" style={{ flexWrap: 'nowrap', alignItems: 'start' }}><div><p>{d.clientes.find(c => c.id === x.cliente_id)?.nome ?? x.trecho ?? `Frete ${i + 1}`}</p><p className="suave p">{[x.cliente_id && x.trecho, x.peso_t && `${peso(x.peso_t)}${x.valor_t ? ` × ${rs2(x.valor_t)}` : ''}`, nomeForma(x.forma_pagamento), x.vale_pedagio > 0 && `vale-pedágio ${rs2(x.vale_pedagio)}`, x.recebido_por === 'motorista' && 'motorista recebe', x.vencimento && `vence em ${dt(x.vencimento)}`].filter(Boolean).join(', ')}</p></div><b className="num">{rs2(x.valor)}</b></div></div>)}{!fs.length && <p className="suave p">Nenhum frete informado.{aberta && ' Toque em Editar para incluir.'}</p>}</section>
    {rota && <RotaCartao rota={rota} viagem={v.id} titulo={`${v.origem.split(',')[0]} a ${v.destino.split(',')[0]}`} caminhao={v.caminhao_id} h={170} />}
    {aberta && <section className="pilha" style={{ gap: 10 }}><h3>Falar com {m?.nome.split(' ')[0]}</h3><Contato m={m} /></section>}
    {v.status === 'concluida' && <p className="nota">Viagem concluída. Para corrigir algo, fale com o administrador.</p>}</Janela>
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
    {(!d.caminhoes.length || !d.motoristas.length) && <p className="nota">Para cadastrar viagens, o administrador precisa incluir antes um caminhão e um motorista.</p>}
    <div className="colunas atende"><section className="papel entra"><h2>Na estrada</h2>{rodando.map(({ v, volta, atraso }) => <div className="estrada" key={v.id}><button type="button" className="fila cam" onClick={() => abrir(v)}><Veiculo c={camDe(d, v.caminhao_id)} /><div className="meio"><h3>{v.destino}</h3><p className="suave p">{nomeDe(d, v.motorista_id)}. Saiu {dt(v.data_saida)}, volta {dt(volta)}</p></div><Prazo atraso={atraso} /></button><Contato m={mot(v.motorista_id)} /></div>)}{!rodando.length && <p className="suave">Ninguém na estrada agora.</p>}</section>
      <div className="pilha"><EmObra /><section className="papel entra"><h2>Para sair</h2>{aSair.map(({ v, faltam }) => <button type="button" className="fila cam" key={v.id} onClick={() => abrir(v)}><Veiculo c={camDe(d, v.caminhao_id)} /><div className="meio"><h3>{v.destino}</h3><p className="suave p">{nomeDe(d, v.motorista_id)}, {dt(v.data_saida)}</p></div><b className="p dir" style={{ color: faltam < 0 ? 'var(--ruim)' : undefined }}>{quando(faltam)}</b></button>)}{!aSair.length && <p className="suave">Nenhuma viagem programada.</p>}</section>
        {livres.length > 0 && <section className="papel entra"><h2>Livres</h2><p className="suave p">Sem viagem. Toque para programar uma.</p>{livres.map(m => { const c = camDo(m); return <button type="button" className="fila cam" key={m.id} disabled={!d.caminhoes.length} onClick={() => nova({ motorista: m.id, ...(c && { caminhao: c.id }) })}>{c ? <Veiculo c={c} /> : <span className="suave p">Sem caminhão fixo</span>}<div className="meio"><h3>{m.nome}</h3></div><Icone n="mais" /></button> })}</section>}</div></div>{janelas}</>
}

function Viagens() {
  const { d } = useApp(), largo = useLargo(), { abrir, editar, nova, retoma, janelas } = useJanelas(), [st, setSt] = useState('todas'), [q, setQ] = useState(''), [n, setN] = useState(40), [ps, setPs] = useSearchParams(), pedida = ps.get('v'), novo = ps.has('novo')
  useEffect(() => { if (novo) { nova(); setPs({}, { replace: true }) } }, [novo]) // eslint-disable-line
  useEffect(() => { if (!pedida) return; const v = d.viagens.find(x => x.id === pedida); if (v && ps.has('editar') && (v.status === 'planejada' || v.status === 'em_andamento')) editar(v); else if (v) abrir(v); setPs({}, { replace: true }) }, [pedida]) // eslint-disable-line
  const cliente = (v: Viagem) => [...new Set(fretesDe(d, v.id).map(f => d.clientes.find(c => c.id === f.cliente_id)?.nome).filter(Boolean))].join(', '), frete = (v: Viagem) => { const fs = fretesDe(d, v.id); return fs.length ? fs.reduce((s, f) => s + Number(f.valor), 0) : null }
  const xs = useMemo(() => d.viagens.filter(v => (st === 'todas' ? v.status !== 'cancelada' : v.status === st) && `${v.destino} ${v.origem} ${camDe(d, v.caminhao_id)?.placa} ${nomeDe(d, v.motorista_id)} ${v.numero} ${cliente(v)}`.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => b.data_saida.localeCompare(a.data_saida)), [d, st, q]) // eslint-disable-line
  const seg = <Seg<string> rotulo="Situação" v={st} muda={setSt} itens={[['todas', 'Todas'], ['planejada', 'Planejadas'], ['em_andamento', 'Rodando'], ['concluida', 'Concluídas']]} />, busca = <input id="busca" type="search" aria-label="Buscar viagem" placeholder="Buscar destino, cliente, placa ou motorista" value={q} onChange={e => setQ(e.target.value)} style={{ flex: '1 1 240px', width: 'auto' }} />
  const topo = <><AbasServicos /><div className="linha entre"><h1>Fretes</h1><NovoServico /></div><Rascunhos tipo="frete" abrir={retoma} /></>
  if (largo) return <>{topo}<section className="quadro"><div className="filtros">{seg}{busca}</div><Tabela key={st + q} nome="Viagens" xs={xs} id={v => v.id} abrir={abrir} vazio="Nenhuma viagem encontrada." cols={[
    { t: 'Nº', o: v => v.numero, v: v => <span className="suave">{v.numero}</span> }, { t: 'Caminhão', o: v => camDe(d, v.caminhao_id).placa, v: v => <Veiculo c={camDe(d, v.caminhao_id)} /> }, { t: 'Destino', o: v => v.destino, v: v => <><b>{v.destino}</b><small>de {v.origem}</small></> },
    { t: 'Motorista', o: v => nomeDe(d, v.motorista_id), v: v => <span className="nq">{nomeDe(d, v.motorista_id)}</span> }, { t: 'Cliente', o: cliente, v: v => cliente(v) || '–' }, { t: 'Saída', o: v => v.data_saida, v: v => <span className="nq">{dt(v.data_saida)}</span> },
    { t: 'Situação', o: v => v.status, v: v => <span className={'sit ' + v.status}>{SIT[v.status]}</span> }, { t: 'Frete', dir: true, o: frete, v: v => { const f = frete(v); return f == null ? '–' : rs(f) } }]} /></section>{janelas}</>
  return <>{topo}<div className="linha"><div style={{ flex: '1 1 330px' }}>{seg}</div>{busca}</div>
    <section className="papel entra" key={st}>{xs.slice(0, n).map(v => { const f = frete(v); return <button type="button" className="fila cam" key={v.id} onClick={() => abrir(v)}><Veiculo c={camDe(d, v.caminhao_id)} /><div className="meio"><h3>{v.destino}</h3><p className="suave p">{dt(v.data_saida)}, {nomeDe(d, v.motorista_id)}</p></div><div className="dir"><span className={'sit p ' + v.status}>{SIT[v.status]}</span><p className="num" style={{ marginTop: 5 }}>{f == null ? <span className="suave p">Sem frete</span> : rs(f)}</p></div></button> })}{!xs.length && <p className="suave">Nenhuma viagem encontrada.</p>}{xs.length > n && <button className="bt" onClick={() => setN(n + 40)}>Mostrar mais</button>}</section>{janelas}</>
}

function Motoristas() {
  const { d } = useApp(), largo = useLargo(), h = hoje(), so = (m: Motorista) => m.dirige === false, naObra = (m: Motorista) => d.obras.find(o => o.status === 'em_andamento' && d.obraItens.some(i => i.obra_id === o.id && i.motorista_id === m.id))?.nome, ms = d.motoristas.filter(m => m.ativo).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  const cam = (m: Motorista) => d.caminhoes.find(c => c.id === d.viagens.find(v => v.motorista_id === m.id && v.status === 'em_andamento')?.caminhao_id) ?? caminhoesDe(d, m.id)[0]
  const faz = (m: Motorista) => { const ob = naObra(m); if (ob) return `Na obra ${ob}`; const v = d.viagens.find(x => x.motorista_id === m.id && x.status === 'em_andamento') ?? d.viagens.filter(x => x.motorista_id === m.id && x.status === 'planejada').sort((a, b) => a.data_saida.localeCompare(b.data_saida))[0]; return !v ? 'Livre' : v.status === 'em_andamento' ? `Rodando para ${v.destino}` : `Sai ${dt(v.data_saida)} para ${v.destino}` }
  const cnh = (m: Motorista) => so(m) ? <span className="suave">Operador</span> : !m.cnh_validade ? <span className="suave">CNH sem data</span> : <span style={{ color: m.cnh_validade < h ? 'var(--ruim)' : undefined }}>CNH {m.cnh_categoria ?? ''} {m.cnh_validade < h ? 'vencida em' : 'até'} {dtAno(m.cnh_validade)}</span>
  if (largo) return <><h1>Equipe</h1><section className="quadro"><Tabela nome="Motoristas" xs={ms} id={m => m.id} vazio="Nenhum motorista cadastrado." cols={[{ t: 'Motorista', o: m => m.nome, v: m => <b>{m.nome}</b> }, { t: 'Caminhão', o: m => cam(m)?.placa, v: m => { const c = cam(m); return c ? <Veiculo c={c} /> : so(m) && maquinaDe(d, m.id) ? <Maq m={maquinaDe(d, m.id)} /> : <span className="suave">{so(m) ? 'Operador' : 'Sem caminhão fixo'}</span> } }, { t: 'Agora', o: faz, v: faz }, { t: 'CNH', o: m => m.cnh_validade, v: cnh }, { t: 'Telefone', v: m => <span className="nq">{m.telefone ?? '–'}</span> }, { t: 'Contato', v: m => m.telefone && <Contato m={m} /> }]} /></section></>
  return <><h1>Equipe</h1><section className="papel entra">{ms.map(m => { const c = cam(m); return <div className="estrada" key={m.id}><div className="fila cam">{c ? <Veiculo c={c} /> : so(m) && maquinaDe(d, m.id) ? <Maq m={maquinaDe(d, m.id)} /> : <span className="suave p">{so(m) ? 'Opera máquinas' : 'Sem caminhão fixo'}</span>}<div className="meio"><h3>{m.nome}</h3><p className="suave p">{faz(m)}</p><p className="p">{cnh(m)}</p></div></div><Contato m={m} /></div> })}{!ms.length && <p className="suave">Nenhum motorista cadastrado.</p>}</section></>
}

export function AppAtendimento() {
  const { pathname } = useLocation(), largo = useLargo()
  return <div className="adm">{largo ? <Lateral /> : <Cabecalho />}{largo ? <TopoWeb /> : <Nav itens={[['/', 'Acompanhar', 'painel'], ['/viagens', 'Serviços', 'servico', '/obras'], ['/motoristas', 'Equipe', 'volante']]} />}
    <main className="miolo" key={pathname}>{pathname === '/' && <ConviteAvisos />}<Routes><Route path="/" element={<Acompanhar />} /><Route path="/viagens" element={<Viagens />} /><Route path="/obras" element={<Obras />} /><Route path="/motoristas" element={<Motoristas />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes></main><CaixaAvisos /></div>
}

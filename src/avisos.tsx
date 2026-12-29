import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { EstadoPush } from './dados/aparelho'
import { hoje } from './dados/api'
import { sinalDe } from './dominio/acoes'
import { GRUPOS_AVISO } from './dominio/avisos'
import { instalado, modoDe } from './instalar'
import { zap } from './pdf'
import { Icone, Janela, Seg, dt, useApp } from './ui'

const haPouco = (s: string) => {
  const m = Math.floor((Date.now() - Date.parse(s)) / 6e4)
  return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.floor(m / 60)} h` : dt(new Date(s).toLocaleDateString('sv-SE'))
}
const ONDE = () => modoDe(navigator.userAgent, navigator.maxTouchPoints) || instalado() ? 'neste celular' : 'neste computador'

function useAparelho() {
  const { api, d } = useApp(), [e, setE] = useState<EstadoPush | null>(null), [erro, setErro] = useState(''), [indo, setIndo] = useState(false)
  useEffect(() => { void api.estadoAvisos().then(setE, () => setE('sem')) }, [api])
  const muda = async (liga: boolean) => {
    setErro(''); setIndo(true)
    try { await (liga ? api.ligarAvisos(d.chavePush) : api.desligarAvisos()); navigator.vibrate?.(12) } catch (x) { setErro((x as Error).message) }
    setE(await api.estadoAvisos().catch(() => 'sem' as const)); setIndo(false)
  }
  return { e, erro, indo, muda }
}

/** Sino do cabeçalho. A lista abre pelo endereço (?avisos=1), o mesmo que a notificação usa. */
export function Sino() {
  const { d } = useApp(), novos = d.avisos.filter(a => !a.lido_em).length, ir = useNavigate(), { pathname } = useLocation()
  return <button type="button" className="sino" onClick={() => ir(pathname + '?avisos=1')} aria-label={novos ? `Notificações, ${novos} não lida${novos > 1 ? 's' : ''}` : 'Notificações'}><Icone n="sino" />{novos > 0 && <b key={novos}>{novos > 9 ? '9+' : novos}</b>}</button>
}

export function CaixaAvisos() {
  const { d, modo } = useApp(), { search } = useLocation(), novos = d.avisos.filter(a => !a.lido_em).length
  useEffect(() => { if (modo?.ligado) return; const n = navigator as { setAppBadge?(n: number): Promise<void>; clearAppBadge?(): Promise<void> }; void (novos ? n.setAppBadge?.(novos) : n.clearAppBadge?.())?.catch(() => {}) }, [novos])
  return new URLSearchParams(search).has('avisos') ? <Lista /> : null
}

function Lista() {
  const { d, s, api, fazer, modo } = useApp(), ir = useNavigate(), { pathname } = useLocation(), ap = useAparelho()
  const [novos] = useState(() => new Set(d.avisos.filter(a => !a.lido_em).map(a => a.id))), [off, setOff] = useState(d.avisosOff), [erro, setErro] = useState(''), fila = useRef(Promise.resolve()), [so, setSo] = useState('')
  const xs = useMemo(() => d.avisos.map(a => ({ a, s: sinalDe(a, d, s.papel, hoje()) })), [d, s.papel]), pend = xs.filter(x => x.s.acao).length
  useEffect(() => { if (novos.size) void fazer(() => api.lerAvisos()).catch(() => { /* sem sinal: marca na próxima vez */ }) }, []) // eslint-disable-line
  const troca = (g: string) => {
    const n = off.includes(g) ? off.filter(x => x !== g) : [...off, g]
    setOff(n); setErro('')
    fila.current = fila.current.then(() => fazer(() => api.silenciarAvisos(n))).catch(e => { setErro((e as Error).message); setOff(d.avisosOff) })
  }
  return <Janela titulo="Notificações" fechar={() => ir(pathname, { replace: true })}>
    {modo?.ligado ? <p className="nota">Estas notificações são exemplos. Para receber as de verdade, desligue o modo de demonstração.</p> : ap.e === 'ligado' ? <div className="linha entre"><p className="suave" style={{ flex: '1 1 160px' }}>Notificações ligadas {ONDE()}.</p><button type="button" className="bt" disabled={ap.indo} onClick={() => ap.muda(false)}>Desligar</button></div>
      : ap.e === 'desligado' ? <div className="linha entre"><p style={{ flex: '1 1 180px' }}>Receba as notificações {ONDE()}, mesmo com o app fechado.</p><button type="button" className="bt forte" disabled={ap.indo} onClick={() => ap.muda(true)}>{ap.indo && <span className="gira" />}Ligar</button></div>
      : ap.e === 'instalar' ? <p className="nota">No iPhone, as notificações só chegam com o app instalado. No Safari, toque em Compartilhar e em "Adicionar à Tela de Início". Depois abra pelo ícone e ligue aqui.</p>
      : ap.e === 'bloqueado' ? <p className="nota">As notificações estão bloqueadas {ONDE()}. Libere este app nas configurações de notificação e volte aqui.</p>
      : ap.e === 'sem' ? <p className="nota">Este navegador não recebe notificações com o app fechado. Elas continuam nesta lista.</p> : null}
    {ap.erro && <p className="erro" role="alert">{ap.erro}</p>}
    {pend > 0 && pend < xs.length && <Seg<string> rotulo="Mostrar" v={so} muda={setSo} itens={[['', 'Todas'], ['fazer', `Para resolver (${pend})`]]} />}
    <div className="recados">{xs.length ? xs.filter(x => !so || !pend || x.s.acao).map(({ a, s: { icone, tom, acao, feito } }) => <div className={'recado' + (novos.has(a.id) ? ' novo' : '')} key={a.id}><i className={'tile ' + tom}><Icone n={icone} /></i>
      <button type="button" className="txt" onClick={() => ir(a.link, { replace: true })}><h3>{a.titulo}</h3><p className="suave p">{a.corpo}</p></button><span className="suave p">{haPouco(a.criado_em)}</span>
      {acao ? <div className="faz">{acao.falar ? <a className="bt" href={zap('', d.motoristas.find(m => m.id === acao.falar)?.telefone)} target="_blank" rel="noreferrer"><Icone n="enviar" />{acao.rotulo}</a> : <button type="button" className="bt" onClick={() => ir(acao.link, { replace: true })}>{acao.rotulo}</button>}</div> : feito && <p className="faz p"><Icone n="ok" />{feito}</p>}</div>) : <p className="suave">Nenhuma notificação ainda. {{ admin: 'Saídas, chegadas, contas a vencer e gastos de oficina aparecem aqui.', atendimento: 'Caminhões sem carga, saídas, chegadas e atrasos aparecem aqui.', motorista: 'Novas viagens, mudanças e lembretes de lançar os gastos aparecem aqui.' }[s.papel]}</p>}</div>
    <section><h3>O que toca o celular</h3><p className="suave p" style={{ margin: '2px 0 6px' }}>Vale só para você. O que estiver desligado continua nesta lista.</p>{GRUPOS_AVISO[s.papel].map(([k, n, t]) => <label className="check opc" key={k}><span><b>{n}</b><small className="suave">{t}</small></span><input type="checkbox" checked={!off.includes(k)} onChange={() => troca(k)} /></label>)}{erro && <p className="erro" role="alert">{erro}</p>}</section>
  </Janela>
}

const CH = 'frota:convite-avisos', MES = 30 * 864e5
const adiado = () => { try { return Date.now() - Number(localStorage.getItem(CH) ?? 0) < MES } catch { return false } }
/** Convida a ligar as notificações. No navegador do celular quem aparece é o convite de instalar, nunca os dois. */
export function ConviteAvisos({ curto }: { curto?: boolean }) {
  const { s, api, modo } = useApp(), ap = useAparelho(), [fora, setFora] = useState(adiado)
  if (fora || modo?.ligado || ap.e !== 'desligado' || (!api.demo && !instalado() && modoDe(navigator.userAgent, navigator.maxTouchPoints))) return ap.erro ? <p className="erro" role="alert">{ap.erro}</p> : null
  const depois = () => { try { localStorage.setItem(CH, String(Date.now())) } catch { /* pergunta de novo */ } setFora(true) }
  // Na tela do motorista, uma linha só: o que ele veio fazer não pode ficar abaixo do convite
  if (curto) return <section className="papel convite curto"><Icone n="sino" /><h3>Avisos de viagem</h3><button className="bt forte" disabled={ap.indo} onClick={() => ap.muda(true)}>{ap.indo && <span className="gira" />}Ativar</button><button className="bt" aria-label="Agora não" onClick={depois}><Icone n="x" /></button>{ap.erro && <p className="erro" role="alert">{ap.erro}</p>}</section>
  return <section className="papel convite"><Icone n="sino" /><div><h3>Receba notificações {ONDE()}</h3><p className="suave p">{{ admin: 'Saída e chegada das viagens, contas a vencer, diesel acabando e gastos de oficina.', atendimento: 'Caminhão voltando vazio ou parado, saída, chegada e atraso.', motorista: 'Nova viagem, mudanças e lembretes de lançar os gastos.' }[s.papel]} Mesmo com o app fechado.</p></div>
    {ap.erro && <p className="erro" role="alert">{ap.erro}</p>}
    <div className="acoes"><button className="bt forte" disabled={ap.indo} onClick={() => ap.muda(true)}>{ap.indo && <span className="gira" />}Ligar notificações</button><button className="bt" onClick={depois}>Agora não</button></div></section>
}

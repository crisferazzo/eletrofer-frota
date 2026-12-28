import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { EstadoPush } from './dados/aparelho'
import { GRUPOS_AVISO } from './dominio/avisos'
import { instalado, modoDe } from './instalar'
import { Icone, Janela, dt, useApp } from './ui'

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
  return <button type="button" className="sino" onClick={() => ir(pathname + '?avisos=1')} aria-label={novos ? `Avisos, ${novos} não lido${novos > 1 ? 's' : ''}` : 'Avisos'}><Icone n="sino" />{novos > 0 && <b key={novos}>{novos > 9 ? '9+' : novos}</b>}</button>
}

export function CaixaAvisos() {
  const { d, modo } = useApp(), { search } = useLocation(), novos = d.avisos.filter(a => !a.lido_em).length
  useEffect(() => { if (modo?.ligado) return; const n = navigator as { setAppBadge?(n: number): Promise<void>; clearAppBadge?(): Promise<void> }; void (novos ? n.setAppBadge?.(novos) : n.clearAppBadge?.())?.catch(() => {}) }, [novos])
  return new URLSearchParams(search).has('avisos') ? <Lista /> : null
}

function Lista() {
  const { d, s, api, fazer, modo } = useApp(), ir = useNavigate(), { pathname } = useLocation(), ap = useAparelho()
  const [novos] = useState(() => new Set(d.avisos.filter(a => !a.lido_em).map(a => a.id))), [off, setOff] = useState(d.avisosOff), [erro, setErro] = useState(''), fila = useRef(Promise.resolve())
  useEffect(() => { if (novos.size) void fazer(() => api.lerAvisos()).catch(() => { /* sem sinal: marca na próxima vez */ }) }, []) // eslint-disable-line
  const troca = (g: string) => {
    const n = off.includes(g) ? off.filter(x => x !== g) : [...off, g]
    setOff(n); setErro('')
    fila.current = fila.current.then(() => fazer(() => api.silenciarAvisos(n))).catch(e => { setErro((e as Error).message); setOff(d.avisosOff) })
  }
  return <Janela titulo="Avisos" fechar={() => ir(pathname, { replace: true })}>
    {modo?.ligado ? <p className="nota">Estes avisos são exemplos. Para ligar as notificações de verdade, desligue o modo de demonstração.</p> : ap.e === 'ligado' ? <div className="linha entre"><p className="suave" style={{ flex: '1 1 160px' }}>Notificações ligadas {ONDE()}.</p><button type="button" className="bt" disabled={ap.indo} onClick={() => ap.muda(false)}>Desligar</button></div>
      : ap.e === 'desligado' ? <div className="linha entre"><p style={{ flex: '1 1 180px' }}>Receba os avisos {ONDE()}, mesmo com o app fechado.</p><button type="button" className="bt forte" disabled={ap.indo} onClick={() => ap.muda(true)}>{ap.indo && <span className="gira" />}Ligar</button></div>
      : ap.e === 'instalar' ? <p className="nota">No iPhone, as notificações só chegam com o app instalado. No Safari, toque em Compartilhar e em "Adicionar à Tela de Início". Depois abra pelo ícone e ligue aqui.</p>
      : ap.e === 'bloqueado' ? <p className="nota">As notificações estão bloqueadas {ONDE()}. Libere este app nas configurações de notificação e volte aqui.</p>
      : ap.e === 'sem' ? <p className="nota">Este navegador não recebe notificações. Os avisos continuam nesta lista.</p> : null}
    {ap.erro && <p className="erro" role="alert">{ap.erro}</p>}
    <div>{d.avisos.length ? d.avisos.map(a => <button type="button" className={'fila recado' + (novos.has(a.id) ? ' novo' : '')} key={a.id} onClick={() => ir(a.link, { replace: true })}><h3>{a.titulo}</h3><span className="suave p">{haPouco(a.criado_em)}</span><p className="suave p">{a.corpo}</p></button>) : <p className="suave">Nenhum aviso ainda. {{ admin: 'Saídas, chegadas, contas a vencer e gastos de oficina aparecem aqui.', atendimento: 'Saídas, chegadas e atrasos das viagens aparecem aqui.', motorista: 'Novas viagens, mudanças e adiantamentos aparecem aqui.' }[s.papel]}</p>}</div>
    <section><h3>O que toca o celular</h3><p className="suave p" style={{ margin: '2px 0 6px' }}>Vale só para você. O que estiver desligado continua nesta lista.</p>{GRUPOS_AVISO[s.papel].map(([k, n, t]) => <label className="check opc" key={k}><span><b>{n}</b><small className="suave">{t}</small></span><input type="checkbox" checked={!off.includes(k)} onChange={() => troca(k)} /></label>)}{erro && <p className="erro" role="alert">{erro}</p>}</section>
  </Janela>
}

const CH = 'frota:convite-avisos', MES = 30 * 864e5
const adiado = () => { try { return Date.now() - Number(localStorage.getItem(CH) ?? 0) < MES } catch { return false } }
/** Convida a ligar as notificações. No navegador do celular quem aparece é o convite de instalar, nunca os dois. */
export function ConviteAvisos() {
  const { s, api, modo } = useApp(), ap = useAparelho(), [fora, setFora] = useState(adiado)
  if (fora || modo?.ligado || ap.e !== 'desligado' || (!api.demo && !instalado() && modoDe(navigator.userAgent, navigator.maxTouchPoints))) return ap.erro ? <p className="erro" role="alert">{ap.erro}</p> : null
  return <section className="papel convite"><Icone n="sino" /><div><h3>Receba avisos {ONDE()}</h3><p className="suave p">{{ admin: 'Saída e chegada das viagens, contas a vencer e gastos de oficina.', atendimento: 'Saída, chegada e atraso das viagens.', motorista: 'Nova viagem, mudanças, adiantamentos e lembretes.' }[s.papel]} Mesmo com o app fechado.</p></div>
    {ap.erro && <p className="erro" role="alert">{ap.erro}</p>}
    <div className="acoes"><button className="bt forte" disabled={ap.indo} onClick={() => ap.muda(true)}>{ap.indo && <span className="gira" />}Ligar avisos</button><button className="bt" onClick={() => { try { localStorage.setItem(CH, String(Date.now())) } catch { /* pergunta de novo */ } setFora(true) }}>Agora não</button></div></section>
}

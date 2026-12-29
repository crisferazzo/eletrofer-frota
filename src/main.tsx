import './estilo.css'
import { Component, useCallback, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, MemoryRouter } from 'react-router-dom'
import { DEMO, RECUSOU, type Api } from './dados/api'
import { vigia } from './dominio/auditoria'
import { naFila } from './dominio/obras'
import { PAPEIS, type Dados, type Papel, type Sessao } from './dominio/tipos'
import { Admin } from './telas/admin'
import { Login } from './telas/login'
import { AppAtendimento } from './telas/atendimento'
import { AppMotorista } from './telas/motorista'
import { Flutuante, type Recado, type Tom } from './flutuante'
import { Guia } from './guia'
import { lerEstilo } from './icones3d'
import { Instalar } from './instalar'
import { Espera } from './logo'
import { escutaToques } from './movimento'
import { Ctx, Janela, type Modo } from './ui'
import './web.css'

/** Um dado inesperado mostra este recado, em vez de deixar a tela em branco. */
class Protege extends Component<{ children: ReactNode }, { caiu: boolean }> {
  state = { caiu: false }
  static getDerivedStateFromError() { return { caiu: true } }
  render() {
    return this.state.caiu ? <div className="miolo"><div className="papel pilha"><h2>Algo deu errado nesta tela</h2><p>Nada do que você lançou foi perdido. Abra o app de novo. Se continuar, avise o administrador.</p><button className="bt forte" onClick={() => { location.hash = ''; location.reload() }}>Abrir de novo</button></div></div> : this.props.children
  }
}

function App({ api, modo, recado, sairDaqui }: { api: Api; modo?: Modo; recado?: Recado | null; sairDaqui?: () => void }) {
  const [s, setS] = useState<Sessao | 'sem_acesso' | null | undefined>(undefined)
  const [d, setD] = useState<Dados | null>(null), [erro, setErro] = useState(''), [aviso, setAviso] = useState<Recado & { n: number } | null>(null), [guia, setGuia] = useState(false), [explica, setExplica] = useState(!!modo?.ligado)
  // n: cada mensagem nasce de novo, mesmo com o texto igual ao da anterior
  const avisar = useCallback((m: string, tom: Tom = 'ok') => setAviso(a => ({ m, tom, n: (a?.n ?? 0) + 1 })), [])
  const entrar = useCallback(async () => {
    setErro('')
    try { const x = await api.sessao(); setD(x && x !== 'sem_acesso' ? await api.carregar(x) : null); setS(x); setGuia(false) } catch (e) { setErro((e as Error).message) }
  }, [api])
  useEffect(() => { void entrar(); return api.aoMudarSessao(entrar) }, [api, entrar])
  useEffect(() => {
    if (!s || s === 'sem_acesso') return
    const sobe = async () => { try { const n = await api.sincronizar(); if (n) avisar(n === 1 ? '1 registro enviado' : `${n} registros enviados`); setD(await api.carregar(s)) } catch { /* tenta de novo depois */ } }
    if (!api.demo) void sobe()
    const recusou = () => { avisar('Um registro foi recusado. Veja em Não enviados.', 'atencao'); void sobe() }
    if (!api.demo) addEventListener(RECUSOU, recusou)
    const volta = () => { if (document.visibilityState === 'visible' && !api.demo) void sobe() }
    const cada = api.demo ? 0 : window.setInterval(() => { if (navigator.onLine) void api.sincronizar().then(n => { if (n) void sobe() }).catch(() => {}) }, 60000)
    // Notificação que chegou com o app aberto (atualiza a lista) ou foi tocada (abre a tela dela)
    const recado = (e: MessageEvent) => { if (e.data?.ir) location.hash = '#' + e.data.ir; if (e.data?.aviso || e.data?.ir) void sobe() }
    navigator.serviceWorker?.addEventListener('message', recado)
    addEventListener('online', sobe); document.addEventListener('visibilitychange', volta)
    return () => { clearInterval(cada); removeEventListener(RECUSOU, recusou); navigator.serviceWorker?.removeEventListener('message', recado); removeEventListener('online', sobe); document.removeEventListener('visibilitychange', volta) }
  }, [s, api, avisar])
  // Registro de auditoria: o administrador é avisado se algo gravado antes mudou por fora do app
  const [mexeram, setMexeram] = useState(false), admin = !!s && s !== 'sem_acesso' && s.papel === 'admin'
  useEffect(() => { if (admin && !api.demo) void vigia(api).then(ok => setMexeram(!ok), () => { /* sem sinal: confere na próxima abertura */ }) }, [admin, api])
  const chave = d?.chavePush, aberto = !!d
  useEffect(() => { if (aberto && recado) avisar(recado.m, recado.tom) }, [aberto, recado, avisar])
  useEffect(() => { if (chave && !api.demo) void api.renovarAvisos(chave).catch(() => { /* tenta na próxima abertura */ }) }, [chave, api])

  const email = s && s !== 'sem_acesso' ? s.email : ''
  useLayoutEffect(() => { if (email) lerEstilo(email) }, [email])
  if (erro) return <div className="miolo"><div className="papel pilha"><h2>Não deu para abrir</h2><p className="erro">{erro}</p><button className="bt forte" onClick={entrar}>Tentar de novo</button></div></div>
  if (s === undefined) return <Espera />
  if (!s || s === 'sem_acesso' || !d) return <Login api={api} semAcesso={s === 'sem_acesso'} />
  const fazer = async (f: () => Promise<void>, m?: string) => {
    try { await f(); setD(await api.carregar(s)) } catch (e) { avisar((e as Error).message || 'Não deu certo. Tente de novo.', 'erro'); throw e }
    if (!m) navigator.vibrate?.(12)
    else if (navigator.onLine || api.demo) avisar(modo?.ligado ? `${m} na demonstração` : m)
    else avisar('Guardado no celular. Será enviado quando houver sinal.', 'atencao')
  }
  const primeira = !d.guiaVisto
  const fechaGuia = () => { setGuia(false); if (primeira) { setD({ ...d, guiaVisto: true }); void api.marcarGuia().catch(() => { /* sem sinal: o guia volta na próxima abertura */ }) } }
  const R = DEMO ? MemoryRouter : HashRouter
  return <Ctx.Provider value={{ d, s, api, fazer, sair: sairDaqui ?? (() => void api.sair()), verGuia: () => setGuia(true), modo }}>
    {api.demo && !modo && <div className="demo"><span>Dados fictícios</span><VerComo papel={s.userId === 'operador' ? 'operador' : s.papel} api={api} /></div>}
    {modo?.ligado && <div className="demo fixa" role="status"><span><b>Modo de demonstração. </b>Dados fictícios</span>{sairDaqui && <VerComo papel={s.userId === 'operador' ? 'operador' : s.papel} api={api} so />}<button onClick={() => modo.muda(false)}>Desligar</button></div>}
    {mexeram && <div className="demo fixa alarme" role="alert"><span><b>A auditoria não confere. </b>Registros antigos mudaram por fora do app. Abra Auditoria e toque em Conferir integridade.</span></div>}
    <R key={s.userId}>{s.papel === 'admin' ? <Admin /> : s.papel === 'atendimento' ? <AppAtendimento /> : <AppMotorista />}</R>
    {(guia || primeira) && <Guia papel={s.papel === 'motorista' && d.motoristas.find(m => m.id === s.motorista_id)?.dirige === false ? 'operador' : s.papel} nome={d.motoristas.find(m => m.id === s.motorista_id)?.nome ?? s.nome ?? ''} fechar={fechaGuia} />}
    {explica && modo?.ligado && <Janela titulo="Modo de demonstração ligado" classe="busca" fechar={() => setExplica(false)} enviar={async () => {}} acao="Entendi">
      <p>A partir de agora, <b>todos os dados na tela são fictícios</b>. Eles servem só para mostrar como o app funciona.</p>
      <p>Toque em tudo, crie viagens e lance gastos. Nada do que você fizer aqui muda os dados reais.</p>
      <p className="nota"><b>Para voltar aos dados reais:</b> toque na sua foto, no alto da tela, e desligue o Modo de demonstração.</p></Janela>}
    {aviso && <Flutuante key={aviso.n} m={aviso.m} tom={aviso.tom} fechar={() => setAviso(null)} />}
  </Ctx.Provider>
}

/** Troca de perfil nos dados fictícios. so: no app real, apenas o administrador pode ver o que os outros veem. */
const VerComo = ({ papel, api, so }: { papel: Papel | 'operador'; api: Api; so?: boolean }) => { const [adm] = useState(papel === 'admin'); return so && !adm ? null : <label className="ver-como">Ver como <select value={papel} onChange={e => { if (so) location.hash = '#/'; void api.entrarDemo!(e.target.value as Papel | 'operador') }}>{Object.entries({ ...PAPEIS, operador: 'Operador' }).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label> }

const CH = 'frota:demonstracao'
const lembrar = (v: boolean) => { try { if (v) localStorage.setItem(CH, '1'); else localStorage.removeItem(CH) } catch { /* vale até fechar o app */ } }
const lembrada = () => { try { return localStorage.getItem(CH) === '1' } catch { return false } }
/** App real com o modo de demonstração. Ligado, a tela inteira passa a usar os dados fictícios de dados/demo.ts, que não falam com o servidor. */
function Raiz({ real }: { real: Api }) {
  const [demo, setDemo] = useState<Api | null>(null), [pronto, setPronto] = useState(!lembrada()), [recado, setRecado] = useState<Recado | null>(null)
  const liga = useCallback(async (papel: Papel, novos: boolean) => { const m = await import('./dados/demo'); await m.comecar(papel, novos); lembrar(true); setRecado(null); setDemo(m.api) }, [])
  const desliga = useCallback((m: string, tom: Tom = 'ok') => { lembrar(false); location.hash = '#/'; setRecado(m ? { m, tom } : null); setDemo(null) }, [])
  // Continua ligado ao reabrir o app, até a pessoa desligar. Quem abre por uma notificação quer o dado real.
  useEffect(() => {
    if (pronto) return
    if (location.hash.includes('?')) { lembrar(false); setRecado({ m: 'Modo de demonstração desligado', tom: 'ok' }); setPronto(true); return }
    void real.sessao().then(s => s && s !== 'sem_acesso' ? liga(s.papel, false) : lembrar(false)).catch(() => lembrar(false)).finally(() => setPronto(true))
  }, []) // eslint-disable-line
  useEffect(() => {
    if (!demo) return
    const abre = (e: MessageEvent) => { if (e.data?.ir) { desliga('Modo de demonstração desligado'); location.hash = '#' + e.data.ir } }
    const envia = () => { if (navigator.onLine) void real.sincronizar().catch(() => {}) }, cada = window.setInterval(envia, 60000) // gastos reais que esperavam sinal continuam seguindo
    envia(); addEventListener('online', envia); navigator.serviceWorker?.addEventListener('message', abre)
    return () => { clearInterval(cada); removeEventListener('online', envia); navigator.serviceWorker?.removeEventListener('message', abre) }
  }, [demo, real, desliga])
  const sairDaqui = async () => {
    try {
      const s = await real.sessao(), d = s && s !== 'sem_acesso' ? await real.carregar(s) : null
      if (d && naFila(d)) return desliga('Há registros reais para enviar. Espere ter sinal antes de sair', 'atencao')
      await real.sair(); desliga('')
    } catch { desliga('Não deu para sair agora. Tente de novo', 'erro') }
  }
  if (!pronto) return <Espera />
  if (demo) return <App key="demo" api={demo} modo={{ ligado: true, muda: v => { if (!v) desliga('Dados reais de volta') } }} sairDaqui={() => void sairDaqui()} />
  return <App key="real" api={real} recado={recado} modo={{ ligado: false, muda: v => { if (v) { location.hash = '#/'; void real.sessao().then(s => s && s !== 'sem_acesso' ? liga(s.papel, true) : undefined).catch(e => { console.error('demonstração', e); setRecado({ m: 'Não deu para abrir a demonstração. Recarregue a página e tente de novo', tom: 'erro' }) }) } } }} />
}

escutaToques()
// O brilho do vidro nasce onde o dedo toca
addEventListener('pointerdown', e => {
  const b = (e.target as Element).closest?.<HTMLElement>('.bt,.nav a,.gastos button'); if (!b) return
  const r = b.getBoundingClientRect(); b.style.setProperty('--px', e.clientX - r.left + 'px'); b.style.setProperty('--py', e.clientY - r.top + 'px')
}, { passive: true })

const raiz = createRoot(document.getElementById('app')!)
if (import.meta.env.VITE_DEMO === '1') void import('./dados/demo').then(m => raiz.render(<Protege><App api={m.api} /></Protege>))
// Dentro da página de outro site, alguém poderia induzir toques em botões invisíveis: o app real não abre assim
else if (window.top !== window.self) raiz.render(<div className="miolo"><div className="papel pilha"><h2>Abra o app direto</h2><p>Por segurança, o Eletrofer Frota não funciona dentro de outra página.</p></div></div>)
else void import('./dados/supabase').then(m => raiz.render(m.configurado ? <Protege><Raiz real={m.api} /><Instalar /></Protege>
  : <div className="miolo"><div className="papel pilha"><h2>Falta configurar o Supabase</h2><p>Defina VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY antes de publicar. O passo a passo está no README.</p></div></div>))

import './estilo.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, MemoryRouter } from 'react-router-dom'
import { DEMO, type Api } from './dados/api'
import type { Dados, Sessao } from './dominio/tipos'
import { Admin } from './telas/admin'
import { Login } from './telas/login'
import { AppMotorista } from './telas/motorista'
import { Guia } from './guia'
import { Instalar } from './instalar'
import { Espera } from './logo'
import { Ctx, Icone } from './ui'
import './web.css'

function App({ api }: { api: Api }) {
  const [s, setS] = useState<Sessao | 'sem_acesso' | null | undefined>(undefined)
  const [d, setD] = useState<Dados | null>(null), [erro, setErro] = useState(''), [aviso, setAviso] = useState(''), [guia, setGuia] = useState(false)
  const t = useRef(0)
  const avisar = useCallback((m: string) => { setAviso(m); clearTimeout(t.current); t.current = window.setTimeout(() => setAviso(''), 4000) }, [])
  const entrar = useCallback(async () => {
    setErro('')
    try { const x = await api.sessao(); setD(x && x !== 'sem_acesso' ? await api.carregar(x) : null); setS(x); setGuia(false) } catch (e) { setErro((e as Error).message) }
  }, [api])
  useEffect(() => { void entrar(); return api.aoMudarSessao(entrar) }, [api, entrar])
  useEffect(() => {
    if (!s || s === 'sem_acesso') return
    const sobe = async () => { try { const n = await api.sincronizar(); if (n) avisar(n === 1 ? '1 registro enviado' : `${n} registros enviados`); setD(await api.carregar(s)) } catch { /* tenta de novo depois */ } }
    if (!api.demo) void sobe()
    const volta = () => { if (document.visibilityState === 'visible' && !api.demo) void sobe() }
    const cada = api.demo ? 0 : window.setInterval(() => { if (navigator.onLine) void api.sincronizar().then(n => { if (n) void sobe() }).catch(() => {}) }, 60000)
    // Notificação que chegou com o app aberto (atualiza a lista) ou foi tocada (abre a tela dela)
    const recado = (e: MessageEvent) => { if (e.data?.ir) location.hash = '#' + e.data.ir; if (e.data?.aviso || e.data?.ir) void sobe() }
    navigator.serviceWorker?.addEventListener('message', recado)
    addEventListener('online', sobe); document.addEventListener('visibilitychange', volta)
    return () => { clearInterval(cada); navigator.serviceWorker?.removeEventListener('message', recado); removeEventListener('online', sobe); document.removeEventListener('visibilitychange', volta) }
  }, [s, api, avisar])
  const chave = d?.chavePush
  useEffect(() => { if (chave && !api.demo) void api.renovarAvisos(chave).catch(() => { /* tenta na próxima abertura */ }) }, [chave, api])

  if (erro) return <div className="miolo"><div className="papel pilha"><h2>Não deu para abrir</h2><p className="erro">{erro}</p><button className="bt forte" onClick={entrar}>Tentar de novo</button></div></div>
  if (s === undefined) return <Espera />
  if (!s || s === 'sem_acesso' || !d) return <Login api={api} semAcesso={s === 'sem_acesso'} />
  const fazer = async (f: () => Promise<void>, m?: string) => { await f(); navigator.vibrate?.(12); setD(await api.carregar(s)); if (m) avisar(navigator.onLine || api.demo ? m : 'Guardado no celular. Será enviado quando houver sinal.') }
  const primeira = !d.guiaVisto
  const fechaGuia = () => { setGuia(false); if (primeira) { setD({ ...d, guiaVisto: true }); void api.marcarGuia().catch(() => { /* sem sinal: o guia volta na próxima abertura */ }) } }
  const outro = s.papel === 'admin' ? 'motorista' : 'admin'
  const R = DEMO ? MemoryRouter : HashRouter
  return <Ctx.Provider value={{ d, s, api, fazer, sair: () => void api.sair(), verGuia: () => setGuia(true) }}>
    {api.demo && <div className="demo"><span>Protótipo, dados fictícios</span><button onClick={() => api.entrarDemo!(outro)}>Ver como {outro === 'admin' ? 'administrador' : 'motorista'}</button></div>}
    <R key={s.papel}>{s.papel === 'admin' ? <Admin /> : <AppMotorista />}</R>
    {(guia || primeira) && <Guia papel={s.papel} nome={d.motoristas.find(m => m.id === s.motorista_id)?.nome ?? s.nome ?? ''} fechar={fechaGuia} />}
    {aviso && <div className="aviso-fixo" role="status"><Icone n="ok" />{aviso}</div>}
  </Ctx.Provider>
}

// O brilho do vidro nasce onde o dedo toca
addEventListener('pointerdown', e => {
  const b = (e.target as Element).closest?.<HTMLElement>('.bt,.nav a,.gastos button'); if (!b) return
  const r = b.getBoundingClientRect(); b.style.setProperty('--px', e.clientX - r.left + 'px'); b.style.setProperty('--py', e.clientY - r.top + 'px')
}, { passive: true })

const raiz = createRoot(document.getElementById('app')!)
if (import.meta.env.VITE_DEMO === '1') void import('./dados/demo').then(m => raiz.render(<App api={m.api} />))
else void import('./dados/supabase').then(m => raiz.render(m.configurado ? <><App api={m.api} /><Instalar /></>
  : <div className="miolo"><div className="papel pilha"><h2>Falta configurar o Supabase</h2><p>Defina VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY antes de publicar. O passo a passo está no README.</p></div></div>))

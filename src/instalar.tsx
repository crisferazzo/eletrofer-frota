import { useEffect, useState } from 'react'
import { Icone } from './ui'

interface Convite extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
export type Modo = 'ios' | 'ios-outro' | 'android' | 'android-outro'

/** Em qual celular estamos, ou null se for computador. "outro" é navegador embutido (WhatsApp, Instagram), que não instala apps. */
export function modoDe(ua: string, toques: number): Modo | null {
  const embutido = /FBAN|FBAV|Instagram|WhatsApp|Line\/|; wv\)/.test(ua)
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && toques > 1)) return embutido || !/Safari\//.test(ua) ? 'ios-outro' : 'ios' // iPad se apresenta como Mac
  return /Android/.test(ua) ? embutido ? 'android-outro' : 'android' : null
}

const CH = 'frota:instalar', SEMANA = 7 * 864e5
const adiado = () => { try { return Date.now() - Number(localStorage.getItem(CH) ?? 0) < SEMANA } catch { return false } }
export const instalado = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

// O Chrome dispara o convite cedo, às vezes antes de a tela existir: guarda para usar no toque.
let convite: Convite | null = null
const ouvintes = new Set<() => void>()
if (typeof window !== 'undefined') addEventListener('beforeinstallprompt', e => { e.preventDefault(); convite = e as Convite; ouvintes.forEach(f => f()) })

const PASSOS: Record<Modo, string[]> = {
  ios: ['Toque em Compartilhar. Se não aparecer, abra o menu ••• do navegador.', 'Escolha "Adicionar à Tela de Início".', 'Toque em "Adicionar" e abra pelo ícone.'],
  'ios-outro': ['Abra este endereço no Safari.', 'Toque em Compartilhar e em "Adicionar à Tela de Início".'],
  android: ['Abra o menu ⋮ do navegador.', 'Toque em "Instalar app" ou "Adicionar à tela inicial".', 'Abra pelo ícone.'],
  'android-outro': ['Abra este endereço no Chrome.', 'No menu ⋮, toque em "Instalar app".'],
}

/** Convida quem abriu pelo navegador do celular a instalar o app. Some no app instalado; "Agora não" vale por 7 dias. */
export function Instalar() {
  const [modo] = useState(() => modoDe(navigator.userAgent, navigator.maxTouchPoints)), [aberto, setAberto] = useState(false), [botao, setBotao] = useState(!!convite)
  useEffect(() => {
    if (!modo || instalado() || adiado()) return
    const f = () => setBotao(!!convite), some = () => setAberto(false), t = setTimeout(() => setAberto(true), 2500) // depois da abertura, e com tempo de o convite chegar
    ouvintes.add(f); addEventListener('appinstalled', some)
    return () => { clearTimeout(t); ouvintes.delete(f); removeEventListener('appinstalled', some) }
  }, [modo])
  if (!modo || !aberto) return null
  const fechar = () => { try { localStorage.setItem(CH, String(Date.now())) } catch { /* pergunta de novo na próxima vez */ } setAberto(false) }
  const instalar = async () => { const c = convite; convite = null; setBotao(false); if (!c) return; await c.prompt(); if ((await c.userChoice).outcome === 'accepted') setAberto(false); else fechar() }
  return <aside className="instalar" role="dialog" aria-label="Instalar o app">
    <img src="./icon-192.png" alt="" width="48" height="48" /><div><h2>Instale o app no celular</h2><p>{botao ? 'Abre direto pelo ícone, em tela cheia.' : 'Assim ele abre direto pelo ícone:'}</p></div>
    <button className="fecha" onClick={fechar} aria-label="Fechar"><Icone n="x" /></button>
    {botao ? <div className="acoes"><button className="bt forte" onClick={instalar}>Instalar</button><button className="bt" onClick={fechar}>Agora não</button></div>
      : <ol>{PASSOS[modo].map(p => <li key={p}>{p}</li>)}</ol>}
  </aside>
}

import { instalado, modoDe } from '../instalar'

/** instalar: iPhone fora do app instalado. sem: navegador que não recebe notificações. */
export type EstadoPush = 'ligado' | 'desligado' | 'bloqueado' | 'instalar' | 'sem'
export interface Assinatura { endpoint: string; p256dh: string; auth: string }

const LIGADO = 'frota:avisos'
const registro = () => Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, no) => setTimeout(() => no(new Error('O app ainda está terminando de instalar. Feche, abra de novo e tente outra vez.')), 10000))])
const marca = (v: boolean) => { try { if (v) localStorage.setItem(LIGADO, '1'); else localStorage.removeItem(LIGADO) } catch { /* sem armazenamento */ } }
export const querAvisos = () => { try { return localStorage.getItem(LIGADO) === '1' && Notification.permission === 'granted' } catch { return false } }

export async function estadoPush(): Promise<EstadoPush> {
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) return modoDe(navigator.userAgent, navigator.maxTouchPoints)?.startsWith('ios') && !instalado() ? 'instalar' : 'sem'
  if (Notification.permission === 'denied') return 'bloqueado'
  if (!querAvisos()) return 'desligado'
  const r = await navigator.serviceWorker.getRegistration()
  return await r?.pushManager.getSubscription() ? 'ligado' : 'desligado'
}

/** Só pode ser chamada por um toque: o navegador exige para mostrar o pedido de permissão. */
export async function pedirPermissao() {
  if (await Notification.requestPermission() !== 'granted') throw new Error(Notification.permission === 'denied' ? 'O celular bloqueou as notificações deste app. Libere nas configurações e tente de novo.' : 'Permissão não concedida. Toque em Ligar e escolha Permitir.')
}
export async function assinar(chave: string): Promise<Assinatura> {
  const p = (await registro()).pushManager, bytes = Uint8Array.from(atob(chave.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
  let s = await p.getSubscription()
  const k = s?.options.applicationServerKey
  if (s && k && String(new Uint8Array(k)) !== String(bytes)) { await s.unsubscribe(); s = null } // o servidor trocou de chave
  s ??= await p.subscribe({ userVisibleOnly: true, applicationServerKey: bytes })
  const j = s.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
  marca(true)
  return { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }
}
/** Desliga neste aparelho e devolve o endereço, para o servidor esquecer também. */
export async function soltar(): Promise<string | null> {
  marca(false)
  const s = await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription()
  await s?.unsubscribe()
  return s?.endpoint ?? null
}

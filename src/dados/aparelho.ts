import { instalado, modoDe } from '../instalar'

/** instalar: iPhone fora do app instalado. sem: navegador que não recebe notificações. */
export type EstadoPush = 'ligado' | 'desligado' | 'bloqueado' | 'instalar' | 'sem'
export interface Assinatura { endpoint: string; p256dh: string; auth: string }

const LIGADO = 'frota:avisos'

/** Uma tentativa de deixar o app pronto para abrir sem sinal. Se um arquivo não chega, o navegador desiste de tudo e não avisa a página. */
async function tentar() {
  const r = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }), w = r.installing
  if (r.active || !w) return !!r.active
  return new Promise<boolean>(ok => { const ve = () => { if (w.state === 'activated') ok(true); else if (w.state === 'redundant') ok(false) }; w.addEventListener('statechange', ve); ve() })
}
/** Repete até instalar: com internet ruim, a primeira tentativa costuma falhar no meio. */
export async function prepararSemSinal(esperas = [3, 10, 30, 60, 120]) {
  if (!('serviceWorker' in navigator)) return
  for (const s of [...esperas, 0]) {
    if (await tentar().catch(() => false)) return
    if (s) await new Promise<void>(ok => { const t = setTimeout(vai, s * 1000); function vai() { clearTimeout(t); removeEventListener('online', vai); ok() } addEventListener('online', vai) })
  }
}
/**
 * Versão nova sem reinstalar. O app instalado passa dias aberto em segundo plano, e o navegador só procura
 * atualização quando a página carrega. Aqui ele procura ao voltar para a tela, quando o sinal volta e de tempos
 * em tempos, e recarrega quando a versão nova assume, sem derrubar o que está sendo preenchido.
 */
export function acompanharVersao(recarregar = () => location.reload()) {
  if (!('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker, tocados = new Set<HTMLInputElement>()
  let tinha = !!sw.controller, nova = false, procurou = 0, espera = 0
  // Janela aberta, código de acesso por digitar ou campo preenchido ainda na tela
  const ocupado = () => !!document.querySelector('dialog[open], input[autocomplete="one-time-code"]') || [...tocados].some(e => e.isConnected && e.value !== '')
  const aplica = () => { if (!nova || ocupado()) return; nova = false; clearInterval(espera); recarregar() }
  const procura = () => {
    if (document.visibilityState !== 'visible' || Date.now() - procurou < 60000) return
    procurou = Date.now()
    void sw.getRegistration().then(r => r?.update()).catch(() => { /* sem sinal: procura na próxima */ })
  }
  sw.addEventListener('controllerchange', () => {
    if (!tinha) { tinha = true; return } // primeira instalação: a página já é a versão atual
    nova = true; clearInterval(espera); espera = window.setInterval(aplica, 3000); aplica()
  })
  document.addEventListener('input', e => { const x = e.target as HTMLInputElement; if (x.type !== 'search') tocados.add(x) }, true)
  document.addEventListener('visibilitychange', () => { procura(); aplica() })
  addEventListener('online', procura)
  window.setInterval(procura, 15 * 60000)
}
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

/** Web Push sem biblioteca: criptografia da RFC 8291 e identificação VAPID da RFC 8292, só com o WebCrypto do ambiente. */
export interface Chaves { publica: string; privada: string }
export interface Aparelho { endpoint: string; p256dh: string; auth: string }
type Bytes = Uint8Array<ArrayBuffer>

export const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
export const de64 = (s: string): Bytes => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
const txt = (s: string) => new TextEncoder().encode(s) as Bytes
const junta = (...xs: Uint8Array[]): Bytes => { const r = new Uint8Array(xs.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of xs) { r.set(x, i); i += x.length } return r }
const jwk = (publica: string, d?: string): JsonWebKey => { const p = de64(publica); return { kty: 'EC', crv: 'P-256', x: b64(p.slice(1, 33)), y: b64(p.slice(33)), d, ext: true } }

export async function gerarChaves(): Promise<Chaves> {
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  return { publica: b64(await crypto.subtle.exportKey('raw', k.publicKey)), privada: (await crypto.subtle.exportKey('jwk', k.privateKey)).d! }
}

async function hkdf(sal: Bytes, chave: Bytes, info: Bytes, n: number): Promise<Bytes> {
  const k = await crypto.subtle.importKey('raw', chave, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sal, info }, k, n * 8))
}

/** fixo: só para conferir com o exemplo da RFC. */
export async function cifrar(texto: string, ap: Pick<Aparelho, 'p256dh' | 'auth'>, fixo?: Chaves & { sal: string }): Promise<Bytes> {
  const meu = fixo ?? await gerarChaves(), sal = fixo ? de64(fixo.sal) : crypto.getRandomValues(new Uint8Array(16)), dele = de64(ap.p256dh), eu = de64(meu.publica)
  const ec = { name: 'ECDH', namedCurve: 'P-256' }
  const segredo = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', dele, ec, false, []) }, await crypto.subtle.importKey('jwk', jwk(meu.publica, meu.privada), ec, false, ['deriveBits']), 256))
  const base = await hkdf(de64(ap.auth), segredo, junta(txt('WebPush: info\0'), dele, eu), 32)
  const [chave, iv] = await Promise.all([hkdf(sal, base, txt('Content-Encoding: aes128gcm\0'), 16), hkdf(sal, base, txt('Content-Encoding: nonce\0'), 12)])
  const corpo = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await crypto.subtle.importKey('raw', chave, 'AES-GCM', false, ['encrypt']), junta(txt(texto), new Uint8Array([2])))
  return junta(sal, new Uint8Array([0, 0, 16, 0, eu.length]), eu, new Uint8Array(corpo))
}

export async function vapid(endpoint: string, k: Chaves, site: string, agora = Date.now()): Promise<string> {
  const p = (o: object) => b64(txt(JSON.stringify(o))), t = `${p({ typ: 'JWT', alg: 'ES256' })}.${p({ aud: new URL(endpoint).origin, exp: Math.floor(agora / 1000) + 12 * 3600, sub: site })}`
  const chave = await crypto.subtle.importKey('jwk', jwk(k.publica, k.privada), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  return `vapid t=${t}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, chave, txt(t)))}, k=${k.publica}`
}

/** 'ok' | 'morto' (celular desligou as notificações ou desinstalou) | 'depois' (serviço fora) | 'recusado' */
export async function enviar(ap: Aparelho, dados: object, k: Chaves, site: string, o: { horas: number; urgente: boolean }, buscar: typeof fetch = fetch) {
  try {
    const r = await buscar(ap.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000), body: await cifrar(JSON.stringify(dados), ap),
      headers: { Authorization: await vapid(ap.endpoint, k, site), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(o.horas * 3600), Urgency: o.urgente ? 'high' : 'normal' } })
    if (r.ok) return 'ok'
    if (r.status === 404 || r.status === 410) return 'morto'
    console.error('push', new URL(ap.endpoint).host, r.status, (await r.text()).slice(0, 200))
    return r.status === 429 || r.status >= 500 ? 'depois' : 'recusado'
  } catch (e) { console.error('push', String(e)); return 'depois' }
}

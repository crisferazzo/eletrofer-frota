import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { chaveDe, visualDe } from './dominio/veiculo'
import type { Caminhao } from './dominio/tipos'
import type { Modelo } from './caminhao3d'
import { Icone } from './ui'

/* Foto 3D do caminhão ou da máquina. Cada desenho é feito uma vez por aparelho e guardado; mudar o desenho pede trocar o número do cofre. */
const COFRE = 'caminhoes-1', prontas = new Map<string, string>(), indo = new Map<string, Promise<string | null>>()
const ler = (b: Blob) => new Promise<string>((ok, nao) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = nao; r.readAsDataURL(b) })
let fila: Promise<unknown> = Promise.resolve()
const chave = (v: Modelo) => typeof v === 'string' ? 'maquina-' + v : chaveDe(v)
function buscar(v: Modelo) {
  const k = chave(v); let p = indo.get(k)
  if (!p) indo.set(k, p = (async () => {
    const url = `./desenho/${k}`, cofre = await (async () => caches.open(COFRE))().catch(() => null); let b = await cofre?.match(url).then(r => r?.blob()).catch(() => undefined)
    // Um desenho por vez, para a tela não travar
    if (!b) { const t = fila.then(async () => { const m = await import('./caminhao3d'); await new Promise(r => setTimeout(r)); return m.foto(v) }); fila = t.catch(() => {}); b = await t; void cofre?.put(url, new Response(b)).catch(() => {}) }
    const s = await ler(b); prontas.set(k, s); return s
  })().catch(() => { indo.delete(k); return null })) // sem 3D no aparelho, fica o ícone
  return p
}

type C = Pick<Caminhao, 'placa' | 'modelo' | 'eixos' | 'cor' | 'carroceria' | 'cabine'>
export const Foto = ({ c, classe }: { c: C; classe?: string }) => <Retrato v={visualDe(c)} classe={classe} />
export function Retrato({ v, classe = '' }: { v: Modelo; classe?: string }) {
  const k = chave(v), [f, setF] = useState<[string, string | null]>([k, prontas.get(k) ?? null]), src = f[0] === k ? f[1] : prontas.get(k) ?? null, [novo] = useState(!prontas.has(k))
  useEffect(() => { let vivo = true; if (!prontas.has(k)) void buscar(v).then(s => { if (vivo) setF([k, s]) }); return () => { vivo = false } }, [k])
  return <span className={'foto3d ' + classe}>{src ? <img src={src} alt="" width={600} height={400} className={novo ? 'chega' : ''} draggable={false} /> : <Icone n={typeof v === 'string' ? 'obra' : 'viagem'} />}</span>
}
/** O caminhão numa lista: a foto e, menor, a placa. */
export const Veiculo = ({ c, classe }: { c: C; classe?: string }) => <span className={'veiculo ' + (classe ?? '')}><Foto c={c} /><b className="chapa">{c.placa}</b></span>

/** Desenho grande do cadastro: muda na hora e gira com o dedo. */
export const Gira = ({ c }: { c: C }) => <Palco v={visualDe(c)} nome={`Desenho do caminhão ${c.modelo}`} />
export function Palco({ v, nome }: { v: Modelo; nome: string }) {
  const tela = useRef<HTMLCanvasElement>(null), casa = useRef<ReturnType<typeof import('./caminhao3d').estudio> | null>(null), ang = useRef(0), pega = useRef<{ x: number; a: number; v: number } | null>(null), anda = useRef(0), [pronto, setPronto] = useState<boolean | null>(false), k = chave(v)
  const base = () => { const n = casa.current?.comp ?? 8; return n > 9 ? 43 : n > 7.4 ? 48 : 52 }, pinta = () => casa.current?.ver(base() + ang.current, 14, .92)
  useEffect(() => { let vivo = true
    void import('./caminhao3d').then(m => { if (!vivo || !tela.current) return; const w = Math.min(960, Math.round(tela.current.clientWidth * Math.min(2, devicePixelRatio || 1))) || 640; casa.current = m.estudio(tela.current, w, Math.round(w * .56)); casa.current.usar(v); setPronto(true)
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return pinta()
      const t0 = performance.now(), roda = (t: number) => { const q = Math.min(1, Math.max(0, (t - t0) / 900)); ang.current = -38 * (1 - q) ** 3; pinta(); if (q < 1 && vivo) anda.current = requestAnimationFrame(roda) }; roda(t0) }).catch(() => vivo && setPronto(null))
    return () => { vivo = false; cancelAnimationFrame(anda.current); casa.current?.fim(); casa.current = null } }, [])
  useEffect(() => { if (casa.current) { casa.current.usar(v); pinta() } }, [k])
  const move = (e: PointerEvent) => { const p = pega.current; if (!p) return; const a = p.a + (e.clientX - p.x) * .5; p.v = a - ang.current; ang.current = a; cancelAnimationFrame(anda.current); anda.current = requestAnimationFrame(pinta) }
  const solta = () => { const p = pega.current; if (!p) return; pega.current = null; let u = p.v; const vai = () => { u *= .93; ang.current += u; pinta(); if (Math.abs(u) > .08) anda.current = requestAnimationFrame(vai) }; if (Math.abs(u) > .3) vai() }
  if (pronto === null) return null
  return <div className="palco3d"><canvas ref={tela} role="img" aria-label={nome} className={pronto ? 'chega' : ''} onPointerDown={e => { cancelAnimationFrame(anda.current); e.currentTarget.setPointerCapture(e.pointerId); pega.current = { x: e.clientX, a: ang.current, v: 0 } }} onPointerMove={move} onPointerUp={solta} onPointerCancel={solta} /><span className="suave p">Arraste para girar</span></div>
}

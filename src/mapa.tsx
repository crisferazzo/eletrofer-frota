import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { decodifica, quadro } from './dominio/rota'
import { Icone, nu, tempo } from './ui'

const Grande = lazy(() => import('./mapa-grande').catch(() => ({ default: ({ fechar }: { fechar(): void }) => <SemMapa fechar={fechar} /> })))
/** Só acontece se a versão do app mudou no meio do uso e não há sinal para baixar a peça nova. */
function SemMapa({ fechar }: { fechar(): void }) { useEffect(() => { alert('Não consegui abrir o mapa. Feche o app e abra de novo.'); fechar() }, []); return null } // eslint-disable-line

export interface RotaMapa { nome: string; km: number; minutos: number; linha: string }
/** viagem: mostra também os postos e onde abastecer. */
export interface VerMapa { titulo: string; rota: RotaMapa; caminhao: string; viagem?: string; fechar(): void }
// Fora do cartão que o abriu, para não herdar as cores dele
export const MapaGrande = (p: VerMapa) => createPortal(<Suspense fallback={null}><Grande {...p} /></Suspense>, document.body)

/** Recorte do mapa com a rota inteira. Sem sinal, a linha aparece mesmo sem o fundo. */
export function Miniatura({ linha, h = 150, abrir, nome }: { linha: string; h?: number; abrir?: () => void; nome: string }) {
  const r = useRef<HTMLDivElement>(null), [w, setW] = useState(0)
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width))); o.observe(r.current!); return () => o.disconnect() }, [])
  const q = useMemo(() => { const ps = decodifica(linha); return w && ps.length > 1 ? quadro(ps, w, h) : null }, [linha, w, h])
  const d = q?.pontos.map(p => p.join(' ')).join('L'), a = q?.pontos[0], b = q?.pontos.at(-1)
  return <div className="recorte" ref={r} style={{ height: h }}>
    <button type="button" disabled={!abrir} onClick={abrir} aria-label={`Abrir o mapa: ${nome}`}>
      <span className="pecas">{q?.pecas.map(p => <img key={p.k} src={p.url} alt="" width={256} height={256} crossOrigin="anonymous" draggable={false} style={{ left: p.x, top: p.y }} onLoad={e => e.currentTarget.classList.add('ok')} onError={e => { e.currentTarget.hidden = true }} />)}</span>
      {q && <svg width={w} height={h} aria-hidden key={linha}><path className="contorno" d={'M' + d} /><path className="linha-rota" pathLength={1} d={'M' + d} /><circle cx={a![0]} cy={a![1]} r={6} /><circle className="fim" cx={b![0]} cy={b![1]} r={7} /></svg>}
      {abrir && <span className="amplia"><Icone n="ampliar" /></span>}
    </button><a className="credito" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
  </div>
}

/** Miniatura com o resumo, que abre o mapa grande. */
export function RotaCartao({ rota, titulo, caminhao, viagem, h }: { rota: RotaMapa; titulo: string; caminhao: string; viagem?: string; h?: number }) {
  const [ab, setAb] = useState(false)
  return <><div className="pilha" style={{ gap: 8 }}><Miniatura linha={rota.linha} h={h} nome={titulo} abrir={() => setAb(true)} /><p className="suave p">{rota.nome}. {nu(rota.km)} km, {tempo(rota.minutos)} sem trânsito</p></div>{ab && <MapaGrande titulo={titulo} rota={rota} caminhao={caminhao} viagem={viagem} fechar={() => setAb(false)} />}</>
}

import { nascer } from './movimento'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Info } from './ajuda'
import { hoje } from './dados/api'
import { dieselDaViagem, sentido, type Sentido } from './dominio/diesel'
import { decodifica, linkGoogle, linkWaze, onde, restante, type Alerta, type Ponto, type Transito } from './dominio/rota'
import type { VerMapa } from './mapa'
import { recado } from './telas/diesel'
import { Icone, nu, tempo, useApp } from './ui'

const ICONE: Record<Alerta['tipo'], string> = { acidente: 'alerta', bloqueio: 'x', obra: 'mecanica', lento: 'relogio', risco: 'alerta' }
const falta = (km: number) => km < 10 ? nu(km, 1) : nu(Math.round(km))

/** Mapa da viagem em tela cheia: onde estou, quanto falta e o que há no caminho. */
export default function MapaGrande({ titulo, rota, caminhao, viagem, fechar }: VerMapa) {
  const { api, s, d } = useApp(), jan = useRef<HTMLDialogElement>(null), caixa = useRef<HTMLDivElement>(null), mapa = useRef<L.Map>(null), eu = useRef<L.CircleMarker>(null), camada = useRef<L.LayerGroup>(null), bombas = useRef<L.LayerGroup>(null), preso = useRef(true)
  const ps = useMemo(() => decodifica(rota.linha), [rota.linha])
  const [pos, setPos] = useState<Ponto | null>(null), [segue, setSegue] = useState(false), [solto, setSolto] = useState(false), [erro, setErro] = useState('')
  const [tr, setTr] = useState<Transito | null>(null), [estado, setEstado] = useState<'vendo' | 'desligado' | 'ok' | 'falhou'>('vendo'), [lista, setLista] = useState(false)
  const n = useMemo(() => pos && onde(ps, pos), [ps, pos]), longe = !!n && n.foraKm > 1
  // Diesel e postos, da posição atual para a frente. O app percebe sozinho quando o caminhão pega a volta.
  const v = d.viagens.find(x => x.id === viagem), total = useMemo(() => onde(ps, ps[0]).faltaKm, [ps]), sen = useRef<Sentido | null>(null)
  if (n && !longe) sen.current = sentido(sen.current, n.feito * total, v?.status === 'em_andamento' && Math.max(0, (d.caminhoes.find(c => c.id === v.caminhao_id)?.km_atual ?? 0) - (v.km_inicial ?? 0)) > total * 1.03)
  const volta = !!sen.current?.volta, falta_ = n && !longe ? volta ? n.feito * total : n.faltaKm : null, feito = n && !longe ? Math.round(n.feito * total) : null
  const plano = useMemo(() => { const p = v && dieselDaViagem(d, v, hoje(), feito == null ? undefined : { feitoKm: feito, voltando: volta }); return p && typeof p !== 'string' ? p : null }, [d, v, feito, volta]), dica = plano && recado(plano)

  const mov = useRef<ReturnType<typeof nascer>>(null), some = () => setTimeout(fechar, mov.current?.fechar() ?? 0)
  useEffect(() => {
    jan.current!.showModal(); jan.current!.focus({ preventScroll: true }); const mv = mov.current = nascer(jan.current!); document.documentElement.style.overflow = 'hidden'
    const m = mapa.current = L.map(caixa.current!, { zoomControl: false, attributionControl: true }), cor = getComputedStyle(document.documentElement).getPropertyValue('--laranja')
    m.attributionControl.setPrefix(false).addAttribution('© <a href="https://openrouteservice.org" target="_blank" rel="noreferrer">openrouteservice</a> por HeiGIT, dados © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>')
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, crossOrigin: true }).addTo(m)
    L.polyline(ps, { color: '#fff', weight: 9, opacity: .9 }).addTo(m); L.polyline(ps, { color: cor, weight: 5 }).addTo(m)
    L.circleMarker(ps[0], { radius: 7, color: cor, weight: 4, fillColor: '#fff', fillOpacity: 1 }).addTo(m); L.circleMarker(ps.at(-1)!, { radius: 8, color: '#fff', weight: 3, fillColor: cor, fillOpacity: 1 }).addTo(m)
    bombas.current = L.layerGroup().addTo(m); camada.current = L.layerGroup().addTo(m)
    m.fitBounds(L.latLngBounds(ps), { padding: [30, 30], animate: false })
    m.on('dragstart', () => { preso.current = false; setSolto(true) })
    const o = new ResizeObserver(() => m.invalidateSize({ animate: false })); o.observe(caixa.current!)
    return () => { mv.desfazer(); o.disconnect(); m.remove(); mapa.current = null; if (!document.querySelector('dialog[open]')) document.documentElement.style.overflow = '' }
  }, [ps])

  // Alertas: ao abrir e a cada 15 minutos enquanto o mapa acompanha a viagem. A resposta fica só nesta tela.
  const ultima = useRef<Ponto | null>(null); ultima.current = longe ? null : pos
  const ver = useRef(async () => {}); ver.current = async () => {
    try { const x = await api.transito(rota.linha, ultima.current, caminhao); setTr(x); setEstado(x ? 'ok' : 'desligado') } catch { setEstado('falhou') }
  }
  useEffect(() => { void ver.current() }, [])
  useEffect(() => { if (!segue || estado === 'desligado') return; const t = setInterval(() => { if (!document.hidden) void ver.current() }, 15 * 6e4); return () => clearInterval(t) }, [segue, estado === 'desligado']) // eslint-disable-line
  useEffect(() => {
    const g = camada.current; if (!g) return; g.clearLayers()
    for (const a of tr?.alertas ?? []) L.marker(a.ponto, { icon: L.divIcon({ className: 'pino ' + a.tipo, iconSize: [44, 44], html: '<b></b>' }), title: a.titulo, alt: a.titulo }).bindTooltip(a.titulo + (a.atraso ? `, ${a.atraso} min` : '')).addTo(g)
  }, [tr])

  const lista_ = plano?.lista, alvo = plano?.melhor
  useEffect(() => {
    const g = bombas.current; if (!g) return; g.clearLayers()
    const vistos = new Set<string>()
    for (const p of lista_ ?? []) {
      const k = p.ponto.join(); if (vistos.has(k)) continue; vistos.add(k)
      const nome = document.createElement('span'); nome.textContent = p.nome + (p.preco ? `, R$ ${nu(p.preco, 2)}` : ', sem preço lançado')
      L.marker(p.ponto, { icon: L.divIcon({ className: 'bomba' + (p.preco ? '' : ' sem') + (alvo && alvo.ponto.join() === k ? ' melhor' : ''), iconSize: p.preco ? [54, 44] : [14, 14], html: p.preco ? `<b>${nu(p.preco, 2)}</b>` : '<b></b>' }), title: nome.textContent, alt: nome.textContent, zIndexOffset: p.preco ? 500 : 0 }).bindTooltip(nome).addTo(g)
    }
  }, [lista_, alvo])
  // Perto da hora de abastecer: vibra e notifica uma vez por posto, só enquanto o mapa acompanha a viagem
  const avisado = useRef('')
  useEffect(() => {
    if (!segue || !pos || !plano || !dica || (plano.nivel !== 'agora' && plano.nivel !== 'critico')) return
    const k = plano.nivel + (plano.melhor?.nome ?? ''); if (avisado.current === k) return; avisado.current = k
    navigator.vibrate?.([80, 60, 80])
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') void navigator.serviceWorker?.getRegistration().then(r => r?.showNotification(dica.titulo, { body: dica.texto, tag: 'diesel', icon: 'icon-192.png', data: { link: '/' } })).catch(() => {})
  }, [segue, pos, plano, dica])

  // Posição e tela acesa. O celular só informa a posição com o app aberto.
  useEffect(() => {
    if (!segue) { eu.current?.remove(); eu.current = null; setPos(null); return }
    if (!navigator.geolocation) { setErro('Este aparelho não informa a posição.'); setSegue(false); return }
    let luz: WakeLockSentinel | null = null, vivo = true
    const acende = () => { if (!document.hidden) void navigator.wakeLock?.request('screen').then(x => { if (vivo) luz = x; else void x.release() }).catch(() => {}) }
    acende(); document.addEventListener('visibilitychange', acende)
    const id = navigator.geolocation.watchPosition(p => { setErro(''); setPos([p.coords.latitude, p.coords.longitude]) }, e => {
      if (e.code === 1) { setErro('A localização está bloqueada. Libere nas permissões do app e toque de novo.'); setSegue(false) } else setErro('Procurando o sinal do GPS.')
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 })
    return () => { vivo = false; navigator.geolocation.clearWatch(id); document.removeEventListener('visibilitychange', acende); void luz?.release() }
  }, [segue])
  useEffect(() => {
    const m = mapa.current; if (!pos || !m) return
    if (!eu.current) { eu.current = L.circleMarker(pos, { radius: 9, color: '#fff', weight: 3, fillColor: '#1a73e8', fillOpacity: 1, className: 'eu' }).addTo(m); m.setView(pos, 13) }
    else { eu.current.setLatLng(pos); if (preso.current) m.panTo(pos) }
  }, [pos])

  const centra = () => { preso.current = true; setSolto(false); if (pos) mapa.current?.setView(pos, Math.max(13, mapa.current.getZoom())) }
  const rumo = volta ? [...ps].reverse() : ps, resto = pos && !longe ? restante(rumo, pos) : rumo, pior = tr?.alertas.find(a => a.tipo === 'acidente' || a.tipo === 'bloqueio') ?? tr?.alertas[0]
  return <dialog ref={jan} tabIndex={-1} className="mapao" aria-label={titulo} onCancel={e => { e.preventDefault(); some() }}>
    <header><div><h2>{titulo}</h2><p className="suave p">{rota.nome}</p></div><button type="button" className="bt" aria-label="Fechar o mapa" onClick={some}><Icone n="x" /></button></header>
    <div className="area"><div ref={caixa} className="tela-mapa" />{segue && solto && pos && <button type="button" className="bt forte volta" onClick={centra}>Voltar para mim</button>}</div>
    <footer>
      <div className="linha entre"><div><p className="suave p">{falta_ != null ? volta ? 'Faltam, na volta' : 'Faltam' : 'Percurso'}</p><b className="num">{falta_ != null ? falta(falta_) : nu(rota.km)} km</b></div><div><p className="suave p">Tempo sem trânsito</p><b className="num">{tempo(Math.round(rota.minutos * (falta_ != null ? falta_ / total : 1)))}</b></div>{!!tr && <div><p className="suave p">Trânsito</p><b className="num" style={{ color: tr.atraso >= 10 ? 'var(--ruim)' : undefined }}>{tr.atraso ? `+${tr.atraso} min` : 'Livre'}</b></div>}</div>
      {longe && <p className="nota" role="status">Você está a {falta(n!.foraKm)} km desta rota.</p>}{erro && <p className="nota" role="status">{erro}</p>}
      {dica && <button type="button" className={'aviso-rota diesel ' + plano!.nivel} disabled={!alvo} onClick={() => { if (!alvo) return; preso.current = false; setSolto(true); mapa.current?.setView(alvo.ponto, 13) }}><Icone n="combustivel" /><span><b>{dica.titulo}</b><small>{dica.texto}{plano!.melhor?.preco && plano!.nivel !== 'critico' ? ` R$ ${nu(plano!.melhor.preco, 2)} por litro, coloque perto de ${nu(plano!.por)} litros.` : ''}</small></span></button>}
      {estado === 'ok' && (pior ? <><button type="button" className={'aviso-rota ' + pior.tipo} aria-expanded={lista} onClick={() => setLista(!lista)}><Icone n={ICONE[pior.tipo]} /><span><b>{pior.titulo}</b> {pior.km ? `a ${nu(pior.km)} km` : 'aqui perto'}{pior.atraso > 0 && `, +${pior.atraso} min`}</span>{tr!.alertas.length > 1 && <small>{lista ? 'Fechar' : `Ver ${tr!.alertas.length}`}</small>}</button>
        {lista && <div className="lista-alertas">{tr!.alertas.map((a, i) => <button type="button" key={i} onClick={() => { preso.current = false; setSolto(true); mapa.current?.setView(a.ponto, 13) }}><Icone n={ICONE[a.tipo]} /><span>{a.titulo}</span><span className="suave">{a.km ? `${nu(a.km)} km` : 'perto'}{a.atraso > 0 && `, +${a.atraso} min`}</span></button>)}</div>}</> : <p className="suave p">Nenhum acidente ou bloqueio informado no caminho.</p>)}
      {estado === 'falhou' && <p className="suave p">Sem alertas de trânsito agora. <button type="button" className="bt txt na-linha" onClick={() => { setEstado('vendo'); void ver.current() }}>Tentar de novo</button></p>}
      {s.papel === 'motorista' && <button type="button" className={'bt g' + (segue ? '' : ' forte')} onClick={() => { preso.current = true; setSolto(false); setErro(''); setSegue(!segue) }}><Icone n="alvo" />{segue ? 'Parar de acompanhar' : 'Mostrar onde estou'}</button>}
      {!segue && <><div className="duas-fixas"><a className="bt" href={linkWaze(rumo)} target="_blank" rel="noreferrer">Abrir no Waze</a><a className="bt" href={linkGoogle(resto)} target="_blank" rel="noreferrer">Google Maps</a></div>
      <div className="linha" style={{ gap: 0, flexWrap: 'nowrap' }}><p className="suave p">Waze e Google Maps não sabem a altura nem o peso do caminhão. Siga as placas.</p><Info k="mapa_rota" /></div></>}
      {!!tr && <p className="suave p">{api.demo ? 'Alertas de trânsito simulados' : 'Trânsito: © TomTom'}</p>}
    </footer></dialog>
}

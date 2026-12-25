import { useEffect, useMemo, useState } from 'react'
import { Info } from '../ajuda'
import { compararRotas, consumoDe } from '../dominio/custos'
import { comPedagio, pedagioPorEixo } from '../dominio/rota'
import type { Caminhao, ConsultaRota, Dados, OpcaoRota, RotaViagem } from '../dominio/tipos'
import { MapaGrande, Miniatura } from '../mapa'
import { Janela, nu, rs, rs2, tempo, useApp } from '../ui'

export const nomeRota = (o: OpcaoRota) => (o.vias ? `${o.nome}, ${o.vias}` : o.nome).slice(0, 80)
export const paraViagem = (o: OpcaoRota, viagem_id: string): RotaViagem => ({ viagem_id, nome: nomeRota(o), km: o.km, minutos: o.minutos, tem_pedagio: o.temPedagio, linha: o.linha })

/** Rotas da mais barata para a mais cara, com diesel e pedágio deste caminhão. */
export const porCusto = (d: Dados, cam: Caminhao, rotas: OpcaoRota[], porEixo: number | null) => compararRotas(comPedagio(rotas, porEixo, cam.eixos), consumoDe(cam, d.lancamentos.filter(l => l.caminhao_id === cam.id)), d.parametros.preco_diesel)

/** Busca as rotas do caminhão e mostra a mais barata primeiro. */
export function Comparar({ cam, origem, destino, acao, escolher }: { cam: Caminhao; origem: string; destino: string; acao?: string; escolher?: (o: OpcaoRota) => Promise<void> | void }) {
  const { api, d } = useApp(), [r, setR] = useState<ConsultaRota | null>(null), [erro, setErro] = useState(''), [i, setI] = useState(0), [ab, setAb] = useState(false), [indo, setIndo] = useState(false), [n, setN] = useState(0)
  useEffect(() => { let vivo = true; setErro(''); setR(null); setI(0); api.rotas(origem, destino, cam).then(x => { if (vivo) setR(x) }, e => { if (vivo) setErro((e as Error).message) }); return () => { vivo = false } }, [origem, destino, cam.id, n]) // eslint-disable-line
  const consumo = consumoDe(cam, d.lancamentos.filter(l => l.caminhao_id === cam.id)), hist = useMemo(() => pedagioPorEixo(d, origem, destino), [d, origem, destino])
  const ord = useMemo(() => r && porCusto(d, cam, r.rotas, hist?.valor ?? null), [r, hist, cam, d])
  if (erro) return <div className="pilha"><p className="erro" role="alert">{erro}</p><button type="button" className="bt" onClick={() => setN(n + 1)}>Tentar de novo</button></div>
  if (!r || !ord) return <div className="pilha" role="status"><div className="recorte esqueleto" style={{ height: 190 }} /><p className="suave"><span className="gira" /> Calculando o caminho para o caminhão</p></div>
  const certas = ord.filter(x => !x.incerto), eco = certas.length > 1 ? certas.at(-1)!.custo - certas[0].custo : 0, max = Math.max(...ord.map(x => x.custo), 1), sel = ord[i], tit = `${r.de} a ${r.para}`
  return <div className="pilha entra">
    <Miniatura linha={sel.linha} h={190} nome={tit} abrir={() => setAb(true)} />
    <p className="p"><b>{tit}</b>, só a ida. {eco > 1 && certas.length === ord.length && <>A melhor opção economiza até <b>{rs(eco)}</b>.</>}</p>
    <div className="legenda"><span><i className="cor" style={{ background: 'var(--combustivel)' }} />Diesel</span><span><i className="cor" style={{ background: 'var(--pedagio)' }} />Pedágio</span><Info k="rotas" /></div>
    {ord.map((x, k) => <button type="button" key={x.nome} aria-pressed={k === i} className="opcao" onClick={() => setI(k)}>
      <span className="linha entre" style={{ flexWrap: 'nowrap', alignItems: 'start' }}><span>{k === 0 && !x.incerto && ord.length > 1 && <b style={{ color: 'var(--link)' }}>Menor custo</b>}<b className="tit">{x.nome}</b>{x.vias && <span className="suave p">{x.vias}</span>}</span><b className="num" style={{ fontSize: 24 }}>{rs(x.custo)}{x.incerto && <small className="suave">+ pedágio</small>}</b></span>
      <span className="mini"><i style={{ width: x.combustivel / max * 100 + '%', background: 'var(--combustivel)' }} />{!!x.pedagio && <i style={{ width: x.pedagio / max * 100 + '%', background: 'var(--pedagio)' }} />}</span>
      <span className="suave p">{nu(x.km)} km, {tempo(x.minutos)}. Diesel {rs(x.combustivel)}, {x.incerto ? 'pedágio ainda sem valor' : x.pedagio ? `pedágio perto de ${rs(x.pedagio)}` : 'sem pedágio'}</span>
      {x.kmTerra > 0 && <span className="p" style={{ color: 'var(--aviso)' }}>Cerca de {nu(x.kmTerra)} km sem asfalto</span>}</button>)}
    {escolher && <button type="button" className="bt forte g" disabled={indo} onClick={async () => { setIndo(true); try { await escolher(sel) } catch (e) { setErro((e as Error).message) } finally { setIndo(false) } }}>{indo && <span className="gira" />}{acao}</button>}
    {r.semMedidas && <p className="nota">Faltam medidas deste caminhão no cadastro. Sem elas, a rota pode passar por ponte baixa ou via proibida.</p>}
    <p className="suave p">{nu(consumo, 2)} km/l, diesel a {rs2(d.parametros.preco_diesel)}. {hist?.pago ? 'Pedágio pela média das suas viagens para lá.' : hist ? 'Pedágio pelo valor previsto na viagem.' : ''} {api.demo ? 'Preços e tempos simulados.' : 'Rota: © openrouteservice por HeiGIT.'} O mapa é colaborativo e pode não ter todas as restrições: siga as placas.</p>
    {ab && <MapaGrande titulo={tit} rota={{ ...sel, nome: nomeRota(sel) }} caminhao={cam.id} fechar={() => setAb(false)} />}</div>
}

/** Para preencher o km de uma viagem ou de uma simulação. */
export const JanelaRota = ({ cam, origem, destino, usar, fechar }: { cam: Caminhao; origem: string; destino: string; usar(o: OpcaoRota): void; fechar(): void }) =>
  <Janela titulo="Rota do caminhão" fechar={fechar}><Comparar cam={cam} origem={origem} destino={destino} acao="Usar esta rota" escolher={o => { usar(o); fechar() }} /></Janela>

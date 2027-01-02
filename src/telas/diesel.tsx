import { useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { Info } from '../ajuda'
import { hoje } from '../dados/api'
import { dieselDaViagem, precoVale, type Parada, type Plano } from '../dominio/diesel'
import { cidade } from '../dominio/dinheiro'
import { decodifica, distKm, onde, type Ponto } from '../dominio/rota'
import type { Caminhao, Dados, Posto, Viagem } from '../dominio/tipos'
import { MapaGrande } from '../mapa'
import { Alterado, Campo, Icone, Janela, junta, Num, dt, dtAno, escreve, nu, rs, rs2, useApp, useForm } from '../ui'
import { Tabela, useLargo } from '../web'
import type { Item } from './oficina'

const dez = (n: number) => nu(Math.floor(n / 10) * 10)
export const longe = (p: Parada) => p.km < 1 ? 'logo à frente' : `a ${nu(p.km, p.km < 10 ? 1 : 0)} km${p.volta ? ', na volta' : ''}`

/** O recado principal, igual no cartão e no mapa. */
export function recado(p: Plano): { titulo: string; texto: string } {
  const m = p.melhor
  if (p.nivel === 'ok') return { titulo: 'O diesel dá para a viagem toda', texto: `Dá para uns ${dez(p.autonomia)} km e faltam ${nu(Math.round(p.faltaKm))} km.` }
  if (p.nivel === 'critico') return { titulo: 'Diesel perto da reserva', texto: m ? `Abasteça no próximo posto: ${m.nome}, ${longe(m)}${m.preco ? `, ${rs2(m.preco)} por litro` : ''}.` : 'Abasteça no próximo posto que encontrar.' }
  if (!m?.preco) return { titulo: `Abasteça nos próximos ${dez(p.alcance)} km`, texto: p.ultimo ? `Nenhum posto do caminho tem preço lançado há pouco tempo. O último antes da reserva fica ${longe(p.ultimo)}.` : 'Ainda não conheço os postos deste trecho.' }
  return { titulo: `Abasteça no ${m.nome}`, texto: `Fica ${longe(m)}. É o mais barato até onde o diesel chega com folga.` }
}

export function JanelaTanque({ cam, fechar }: { cam: Caminhao; fechar(): void }) {
  const { api, fazer } = useApp(), f = useForm({ km: escreve(cam.km_atual), litros: '' }), cap = cam.tanque_litros!
  return <Janela titulo="Quanto diesel tem agora?" fechar={fechar} enviar={async () => {
    const { km, l } = junta({ km: () => Math.round(f.num('km', 'Km do painel', 1)), l: () => f.num('litros', 'Litros', 0, cap) })
    await fazer(() => api.informarTanque(cam.id, km, l), 'Diesel atualizado')
  }}><p className="suave">Olhe o marcador do painel e toque no que mais se parece.</p>
    <div className="niveis">{([['Reserva', .1], ['1/4', .25], ['1/2', .5], ['3/4', .75], ['Cheio', 1]] as const).map(([n, k]) => { const l = String(Math.round(cap * k)); return <Alterado.Consumer key={n}>{alterou => <button type="button" aria-pressed={f.v.litros === l} onClick={() => { alterou('f-litros'); f.setV(v => ({ ...v, litros: l })) }}><i><b style={{ height: k * 100 + '%' }} /></i>{n}</button>}</Alterado.Consumer> })}</div>
    <div className="duas"><Campo obr r="Litros" dica={`Cabem ${nu(cap)} no tanque.`}><Num {...f.liga('litros')} /></Campo><Campo obr r="Km do painel"><Num {...f.liga('km')} /></Campo></div></Janela>
}

/** Quanto diesel resta, até onde ele leva e onde abastecer. */
export function CartaoDiesel({ v, recolhe }: { v: Viagem; /** Quando o diesel dá para a viagem, mostra só o título. */ recolhe?: boolean }) {
  const { d, s } = useApp(), ir = useNavigate(), [ab, setAb] = useState<'tanque' | 'mapa' | 'lista' | null>(null), c = d.caminhoes.find(x => x.id === v.caminhao_id), r = d.rotas.find(x => x.viagem_id === v.id), p = useMemo(() => dieselDaViagem(d, v, hoje()), [d, v]), adm = s.papel === 'admin'
  const caixa = (t: string, x: ReactNode, b?: ReactNode) => <section className="papel pilha diesel" style={{ gap: 12 }}><div className="ti"><h2>{t}</h2><Info k="diesel" /></div><p className="suave">{x}</p>{b}{ab === 'tanque' && c && <JanelaTanque cam={c} fechar={() => setAb(null)} />}</section>
  if (p === 'tanque') return caixa('Onde abastecer', adm ? 'Informe quantos litros cabem no tanque, no cadastro deste caminhão. Sem isso, não dá para calcular até onde o diesel leva.' : 'Falta informar quantos litros cabem no tanque deste caminhão. Peça ao administrador para completar o cadastro.')
  if (p === 'medida') return caixa('Quanto diesel tem agora?', adm ? 'Ainda não há abastecimento com tanque cheio lançado. O motorista informa o marcador na tela dele.' : 'Diga uma vez e o app passa a calcular sozinho, a cada abastecimento lançado.', adm ? null : <button type="button" className="bt forte" onClick={() => setAb('tanque')}><Icone n="combustivel" />Informar o diesel</button>)
  if (p === 'rota') return caixa('Onde abastecer', adm ? 'Escolha a rota da viagem em Editar para ver os postos do caminho.' : 'Escolha a rota da viagem. Com ela, o app mostra o posto mais barato do caminho.', adm ? null : <button type="button" className="bt forte" onClick={() => ir('/rota')}><Icone n="rota" />Escolher a rota</button>)
  const m = p.melhor, x = recado(p), t = p.tanque, pagos = p.lista.filter((y, i) => y.preco != null && p.lista.findIndex(z => z.id === y.id) === i)
  const corpo = <>
    {m?.preco && p.nivel !== 'critico' ? <><div className="linha entre"><div><p className="suave p">{m.volta ? 'Na volta, a' : 'Daqui a'}</p><b className="num grande">{nu(Math.round(m.km))} km</b></div><div className="dir"><p className="suave p">Preço em {dt(m.em!)}</p><b className="num grande">{rs2(m.preco)}</b></div></div>
      <p>{p.encher ? `Encha o tanque: cabem perto de ${nu(p.por)} litros.` : <>Coloque só uns {nu(p.por)} litros. {p.depois!.nome}, {longe(p.depois!)}, está a {rs2(p.depois!.preco!)}.</>}{p.economia >= 10 && <> Economia de cerca de <b>{rs(p.economia)}</b> contra a média da frota.</>}</p></> : <p>{x.texto}</p>}
    <div><div className="tanque" role="img" aria-label={`${nu(Math.round(t.litros))} de ${nu(t.capacidade)} litros`}><i style={{ width: Math.max(2, t.litros / t.capacidade * 100) + '%' }} /><u style={{ left: '12%' }} /></div>
      <p className="suave p" style={{ marginTop: 6 }}>Perto de {nu(Math.round(t.litros / 10) * 10)} litros, dá para uns {dez(p.autonomia)} km</p></div>
    <div className="acoes-l">{r && <button type="button" className={'bt' + (p.nivel === 'ok' || recolhe ? '' : ' forte')} onClick={() => setAb('mapa')}><Icone n="rota" />Ver no mapa</button>}{pagos.length > 1 && <button type="button" className="bt" onClick={() => setAb('lista')}>Comparar {pagos.length} postos</button>}{!adm && <button type="button" className="bt txt" onClick={() => setAb('tanque')}>Corrigir o diesel</button>}</div>
    {ab === 'tanque' && c && <JanelaTanque cam={c} fechar={() => setAb(null)} />}
    {ab === 'lista' && createPortal(<Janela titulo="Postos do caminho" fechar={() => setAb(null)}><p className="suave p">Último preço por litro que a frota pagou em cada um, na ordem em que aparecem.</p><div>{pagos.map((y, i) => <div className="fila via" key={i}><div><h3>{y.nome}</h3><p className="p suave">{longe(y)}. Preço em {dt(y.em!)}{y.km > p.alcance && '. Longe demais para o diesel de agora'}</p></div><b className="num" style={{ fontSize: 20, color: y === m ? 'var(--bom)' : undefined }}>{rs2(y.preco!)}</b></div>)}</div></Janela>, document.body)}
    {ab === 'mapa' && r && <MapaGrande titulo={`${cidade(v.origem)} a ${cidade(v.destino)}`} rota={r} caminhao={v.caminhao_id} viagem={v.id} fechar={() => setAb(null)} />}</>
  if (recolhe && p.nivel === 'ok') return <details className="papel recolhe diesel ok"><summary>{x.titulo}</summary><div className="pilha" style={{ gap: 14 }}>{corpo}</div></details>
  return <section className={'papel pilha diesel ' + p.nivel} style={{ gap: 14 }}><div className="ti"><h2>{x.titulo}</h2><Info k="diesel" /></div>{corpo}</section>
}

/** Posto já conhecido neste lugar: primeiro os da frota, depois os do mapa da rota. */
export function postoAqui(d: Pick<Dados, 'postos' | 'rotas'>, p: Ponto): (Item & { lat: number | null; lon: number | null }) | null {
  const meu = d.postos.filter(x => x.ativo && x.lat != null).map(x => ({ x, km: distKm([+x.lat!, +x.lon!], p) })).sort((a, b) => a.km - b.km)[0]
  if (meu && meu.km < .3) return { id: meu.x.id, nome: meu.x.nome, lat: +meu.x.lat!, lon: +meu.x.lon! }
  const map = d.rotas.flatMap(r => r.postos ?? []).filter(x => x[0] !== 'Posto').map(x => ({ x, km: distKm([x[1], x[2]], p) })).sort((a, b) => a.km - b.km)[0]
  return map && map.km < .3 ? { id: crypto.randomUUID(), nome: map.x[0], lat: map.x[1], lon: map.x[2] } : null
}
export const aqui = () => new Promise<Ponto>((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => ok([p.coords.latitude, p.coords.longitude]), e => no(new Error(e.code === 1 ? 'A localização está bloqueada para este app. Digite o nome do posto.' : 'Não encontrei o sinal do GPS. Digite o nome do posto.')), { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }) : no(new Error('Este aparelho não informa a posição. Digite o nome do posto.')))

/** Administrador: o preço que cada posto vem cobrando. */
export function Postos({ abas }: { abas: ReactNode }) {
  const { d } = useApp(), h = hoje(), [ed, setEd] = useState<Posto | null>(null), [ordem, setOrdem] = useState(false), largo = useLargo()
  const ps = d.postos.map(p => ({ p, v: precoVale(p, h) })).sort((a, b) => ordem ? b.p.n - a.p.n || a.p.nome.localeCompare(b.p.nome) : +(a.v == null) - +(b.v == null) || (a.v ?? 0) - (b.v ?? 0) || a.p.nome.localeCompare(b.p.nome)), com = ps.filter(x => x.v != null).map(x => x.v!), menor = Math.min(...com), dif = com.length > 1 ? Math.max(...com) - menor : 0
  return <>{abas}<div className="linha entre"><h1>Postos</h1></div>
    {dif > .005 && <p>Do mais barato ao mais caro, a diferença é de <b>{rs2(dif)}</b> por litro. Em 500 litros, são <b>{rs(dif * 500)}</b>.</p>}
    {largo ? <section className="quadro"><Tabela nome="Postos" xs={ps} id={x => x.p.id} abrir={x => setEd(x.p)} vazio="Os postos entram aqui quando o motorista lança um abastecimento e diz onde foi." cols={[
      { t: 'Posto', o: x => x.p.nome, v: x => <><b>{x.p.nome}</b>{!x.p.ativo && <small>Fora da lista</small>}</> }, { t: 'Abastecimentos', dir: true, o: x => x.p.n, v: x => x.p.n }, { t: 'Último', o: x => x.p.em, v: x => <span className="nq">{x.p.em ? dtAno(x.p.em) : '–'}</span> }, { t: 'No mapa', o: x => x.p.lat == null ? 1 : 0, v: x => x.p.lat == null ? <span className="sit">Sem lugar</span> : <span className="sit ok">Sim</span> },
      { t: 'Preço por litro', dir: true, o: x => x.p.preco, v: x => <b style={{ color: x.v != null && x.v === menor && com.length > 1 ? 'var(--bom)' : x.v == null ? 'var(--suave)' : undefined }}>{x.p.preco != null ? rs2(x.p.preco) : '–'}</b> }]} /></section> : <section className="papel"><div className="linha entre" style={{ marginBottom: 6 }}><div className="ti"><h2>Preço por litro</h2><Info k="postos" /></div>{ps.length > 1 && <button className="bt txt" onClick={() => setOrdem(!ordem)}>{ordem ? 'Mais baratos' : 'Mais usados'}</button>}</div>
      <div className="entra" key={String(ordem)}>{ps.map(({ p, v }) => <button className="fila via" key={p.id} onClick={() => setEd(p)}><div><h3>{p.nome}{!p.ativo && ' (fora da lista)'}</h3><p className="suave p">{p.n === 0 ? 'Nenhum abastecimento' : p.n === 1 ? '1 abastecimento' : `${p.n} abastecimentos`}{p.em && `, último em ${dt(p.em)}`}{p.lat == null && '. Sem lugar no mapa'}</p></div><b className="num" style={{ fontSize: 21, color: v != null && v === menor && com.length > 1 ? 'var(--bom)' : v == null ? 'var(--suave)' : undefined }}>{p.preco != null ? rs2(p.preco) : '–'}</b></button>)}</div>
      {!ps.length && <p className="suave">Os postos entram aqui quando o motorista lança um abastecimento e diz onde foi.</p>}</section>}
    {ed && <FormPosto p={ed} fechar={() => setEd(null)} />}</>
}
function FormPosto({ p, fechar }: { p: Posto; fechar(): void }) {
  const { d, api, fazer } = useApp(), f = useForm({ nome: p.nome }), [ativo, setAtivo] = useState(p.ativo), ls = d.lancamentos.filter(l => l.posto_id === p.id && l.litros).sort((a, b) => b.data.localeCompare(a.data)).slice(0, 20)
  return <Janela titulo={p.nome} fechar={fechar} enviar={async () => { const nome = f.txt('nome', 'Nome').replace(/\s+/g, ' '); if (nome.length < 2 || nome.length > 80) throw new Error('Confira o campo "Nome".'); await fazer(() => api.salvarPosto({ ...p, nome, ativo }), 'Posto salvo') }}>
    <Campo obr r="Nome do posto"><input {...f.liga('nome')} /></Campo><label className="check"><span>Aparece nas sugestões<small className="suave">Desligue se o diesel for ruim ou o posto fechou.</small></span><input type="checkbox" checked={ativo} onChange={e => setAtivo(e.target.checked)} /></label>
    {p.lat != null ? <a className="bt" href={`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`} target="_blank" rel="noreferrer"><Icone n="alvo" />Ver onde fica</a> : <p className="nota">Este posto ainda não tem lugar no mapa e por isso não entra nas sugestões. O lugar é salvo quando o motorista toca em "Usar o posto onde estou".</p>}
    <div><h3>Abastecimentos</h3>{ls.map(l => <div className="fila via" key={l.id}><div>{dt(l.data)}, {d.caminhoes.find(c => c.id === l.caminhao_id)?.placa}<p className="suave p">{nu(l.litros!)} litros</p></div><b className="num">{rs2(l.valor / l.litros!)}</b></div>)}{!ls.length && <p className="suave">Nenhum ainda.</p>}</div></Janela>
}
/** Quanto o posto escolhido custa a mais que o melhor do caminho. */
export function maisBarato(d: Dados, viagem: string | null, posto: string | undefined, preco: number): Posto | null {
  const r = d.rotas.find(x => x.viagem_id === viagem); if (!r || !(preco > 0)) return null
  const ps = decodifica(r.linha), h = hoje()
  return d.postos.filter(p => p.ativo && p.id !== posto && p.lat != null && (precoVale(p, h) ?? 99) < preco - .15 && onde(ps, [+p.lat, +p.lon!]).foraKm < 3).sort((a, b) => a.preco! - b.preco!)[0] ?? null
}

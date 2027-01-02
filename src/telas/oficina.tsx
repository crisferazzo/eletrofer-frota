import { useContext, useState, type ReactNode } from 'react'
import { Info } from '../ajuda'
import { hoje } from '../dados/api'
import { avaliar, haQuanto, retornos, semAcento, ultimaVez } from '../dominio/oficina'
import type { Prestador, Servico } from '../dominio/tipos'
import { Obr, Alterado, Campo, ErroDe, Icone, Janela, junta, Falta, Num, Seg, dt, escreve, nu, rs, useApp, useForm } from '../ui'

export interface Item { id: string; nome: string }
const vezes = (n: number) => n === 1 ? '1 vez' : `${n} vezes`
const conta = (x: { fez: number; voltou: number }) => !x.fez ? 'Ainda não fez este serviço' : `Fez ${vezes(x.fez)}. ${x.voltou ? `Voltou ${vezes(x.voltou)}` : 'Nenhum retorno'}`

/** Escolher entre os cadastrados ou incluir um novo, digitando. */
export function Escolha({ r, obr, dica, itens, todos, v, muda, sub, incluir, id }: { id?: string; r: string; obr?: boolean; dica: string; itens: Item[]; todos: Item[]; v: Item | null; muda(x: Item | null): void; sub?: (x: Item) => ReactNode; incluir?: string }) {
  const [q, setQ] = useState(''), [mais, setMais] = useState(false), k = semAcento(q), alterou = useContext(Alterado)
  const achou = itens.filter(i => semAcento(i.nome).includes(k)), igual = todos.find(i => semAcento(i.nome) === k), novo = incluir && k.length >= 2 && !achou.some(i => i === igual)
  const pega = (x: Item) => { alterou(id); muda(x); setQ(''); setMais(false) }, inclui = () => pega(igual ?? { id: crypto.randomUUID(), nome: q.replace(/\s+/g, ' ').trim().slice(0, 80) })
  if (v) return <div className="campo"><span>{r}{obr && <Obr />}</span><button type="button" className="escolhido" onClick={() => muda(null)}><Icone n="ok" /><b>{v.nome}</b><span>Trocar</span></button></div>
  return <div className="campo"><span>{r}{obr && <Obr />}</span><input id={id} aria-label={r} placeholder={dica} value={q} autoComplete="off" maxLength={80} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key !== 'Enter') return; e.preventDefault(); if (k && achou.length === 1) pega(achou[0]); else if (novo) inclui() }} />{id && <ErroDe campo={id} />}
    <div className="opcoes">{achou.slice(0, mais || k ? undefined : 5).map(i => <button type="button" key={i.id} onClick={() => pega(i)}>{i.nome}{sub?.(i)}</button>)}
      {!k && !mais && achou.length > 5 && <button type="button" className="ver" onClick={() => setMais(true)}>Ver todos ({achou.length})</button>}
      {novo && <button type="button" className="ver" onClick={inclui}><Icone n="mais" />Incluir “{q.trim()}”</button>}
      {!achou.length && !novo && <p className="p suave">{todos.length ? 'Nada encontrado.' : 'Digite o nome para incluir.'}</p>}</div></div>
}

/** Última vez no caminhão e, com o mecânico escolhido, o alerta se o serviço dele já voltou. */
export function Aviso({ cam, servico, em, mecanico }: { cam: string; servico: Item; em: string; mecanico?: Item | null }) {
  const { d } = useApp(), u = ultimaVez(d, cam, servico.id, em), lista = avaliar(d, cam, servico.id, em), m = mecanico && lista.find(x => x.p.id === mecanico.id)
  const quem = u && d.prestadores.find(p => p.id === u.feito.prestador_id)?.nome, bom = lista.find(x => x.p.ativo && x.fez > 0 && !x.voltou && x.p.id !== mecanico?.id)
  return <>
    {u && !(m?.voltou && u.voltou && mecanico!.id === u.feito.prestador_id) && <p className={u.voltou ? 'nota' : 'suave p'}>{u.voltou ? <><b>Este serviço voltou.</b> {quem} fez há {haQuanto(u.dias)} neste caminhão.</> : <>Última vez neste caminhão: {quem}, há {haQuanto(u.dias)}.</>}</p>}
    {m && m.voltou > 0 && <div className="nota forte" role="alert"><b>{m.p.nome} pode não ser boa escolha para {servico.nome.toLowerCase()}.</b><p>{u?.voltou && mecanico!.id === u.feito.prestador_id ? `Fez neste caminhão há ${haQuanto(u.dias)} e o problema voltou.` : conta(m) + '.'}{bom && ` ${bom.p.nome} fez ${vezes(bom.fez)}, sem retorno.`}</p></div>}
  </>
}

/** Antes do conserto: quem já fez este serviço na frota e o que voltou. */
export function Consulta({ cam }: { cam: string }) {
  const { d } = useApp(), [s, setS] = useState<Item | null>(null)
  const l = s ? avaliar(d, cam, s.id, hoje()).filter(x => x.fez > 0 && x.p.ativo) : []
  return <div className="pilha"><Escolha r="Serviço" dica="Ex.: carburador, freios" itens={ordena(d.servicos)} todos={d.servicos} v={s} muda={setS} />
    {s && <><Aviso cam={cam} servico={s} em={hoje()} />{l.length ? <div>{l.map(x => <div className="fila via" key={x.p.id}><div><h3>{x.p.nome}</h3><p className="p suave">Fez {vezes(x.fez)}</p>{x.voltou > 0 && <p className="p alerta">Pode não ser boa escolha</p>}</div>{x.voltou > 0 ? <span className="selo prejuizo">Voltou {vezes(x.voltou)}</span> : <span className="selo compensou"><Icone n="ok" />Sem retorno</span>}</div>)}</div> : <p className="suave">Ninguém fez este serviço na frota ainda.</p>}</>}</div>
}
export const ordena = <T extends { nome: string; ativo: boolean }>(l: T[]) => l.filter(x => x.ativo).sort((a, b) => a.nome.localeCompare(b.nome))

function FormPrestador({ p, fechar }: { p?: Prestador; fechar(): void }) {
  const { d, api, fazer } = useApp(), f = useForm({ nome: p?.nome ?? '' }), [ativo, setAtivo] = useState(p?.ativo ?? true), rs_ = retornos(d)
  const feitos = d.oficina.filter(x => x.prestador_id === p?.id).sort((a, b) => b.data.localeCompare(a.data))
  return <Janela titulo={p ? p.nome : 'Novo mecânico'} fechar={fechar} enviar={async () => {
    const nome = f.txt('nome', 'Nome').replace(/\s+/g, ' ')
    if (nome.length < 2 || nome.length > 80) throw new Error('Confira o campo "Nome".')
    if (d.prestadores.some(x => x.id !== p?.id && semAcento(x.nome) === semAcento(nome))) throw new Error('Já existe um cadastro com esse nome.')
    await fazer(() => api.salvarPrestador({ id: p?.id ?? crypto.randomUUID(), nome, ativo }), 'Mecânico salvo')
  }}><Campo obr r="Nome da oficina ou do mecânico"><input {...f.liga('nome')} /></Campo>
    {p && <><label className="check">Aparece na lista do motorista<input type="checkbox" checked={ativo} onChange={e => setAtivo(e.target.checked)} /></label>
      <div><h3>Serviços feitos</h3>{feitos.slice(0, 40).map(x => { const r = rs_.find(y => y.de.id === x.id), v = d.lancamentos.find(l => l.id === x.id)?.valor; return <div className="fila via" key={x.id}><div><h3>{d.servicos.find(s => s.id === x.servico_id)?.nome}</h3><p className="p suave">{d.caminhoes.find(c => c.id === x.caminhao_id)?.placa}, {dt(x.data)}{v != null && `, ${rs(v)}`}</p></div>{r && <span className="selo prejuizo">Voltou em {haQuanto(r.dias)}</span>}</div> })}{!feitos.length && <p className="suave">Nenhum ainda.</p>}</div></>}</Janela>
}
function FormServico({ s, fechar }: { s?: Servico; fechar(): void }) {
  const { d, api, fazer } = useApp(), f = useForm({ nome: s?.nome ?? '', prazo: escreve(s ? s.retorno_dias : 365) }), [ativo, setAtivo] = useState(s?.ativo ?? true), [rev, setRev] = useState(s?.conta_revisao ?? false)
  return <Janela titulo={s ? s.nome : 'Novo serviço'} fechar={fechar} enviar={async () => {
    const v = junta({
      nome: () => {
        const nome = f.txt('nome', 'Nome').replace(/\s+/g, ' '); if (nome.length < 2 || nome.length > 80) throw new Falta('f-nome', 'Confira o campo "Nome".')
        if (d.servicos.some(x => x.id !== s?.id && semAcento(x.nome) === semAcento(nome))) throw new Falta('f-nome', 'Já existe um cadastro com esse nome.')
        return nome
      },
      prazo: () => f.v.prazo.trim() ? Math.round(f.num('prazo', 'Prazo', 1, 1825)) : null,
    })
    await fazer(() => api.salvarServico({ id: s?.id ?? crypto.randomUUID(), nome: v.nome, retorno_dias: v.prazo, ativo, conta_revisao: rev }), 'Serviço salvo')
  }}><Campo obr r="Nome"><input {...f.liga('nome')} /></Campo><Campo r="Conta como retorno em até (dias)" i={<Info k="retorno" />} dica="Se o mesmo caminhão precisar de novo antes disso, o alerta aparece. Deixe vazio para serviços de rotina."><Num {...f.liga('prazo')} /></Campo>
    <label className="check"><span>Vale como revisão<small className="suave">Recomeça a contagem de km da revisão do caminhão.</small></span><input type="checkbox" checked={rev} onChange={e => setRev(e.target.checked)} /></label>
    <label className="check">Aparece na lista do motorista<input type="checkbox" checked={ativo} onChange={e => setAtivo(e.target.checked)} /></label></Janela>
}

export function Oficinas({ abas }: { abas: ReactNode }) {
  const { d } = useApp(), [aba, setAba] = useState<'mec' | 'serv'>('mec'), [p, setP] = useState<Prestador | 'novo' | null>(null), [s, setS] = useState<Servico | 'novo' | null>(null), [cam, setCam] = useState(d.caminhoes.find(c => c.ativo)?.id ?? '')
  const rs_ = retornos(d), n = (id: string) => ({ fez: d.oficina.filter(x => x.prestador_id === id).length, voltou: rs_.filter(x => x.de.prestador_id === id).length })
  return <>{abas}<div className="linha entre"><h1>Oficinas</h1><button className="bt forte" onClick={() => aba === 'mec' ? setP('novo') : setS('novo')}><Icone n="mais" />Novo</button></div>
    <div className="grade"><section className="papel pilha"><Seg<'mec' | 'serv'> rotulo="Cadastro" v={aba} muda={setAba} itens={[['mec', 'Mecânicos'], ['serv', 'Serviços']]} />
      <div key={aba} className="entra">{aba === 'mec' ? d.prestadores.map(x => ({ x, ...n(x.id) })).sort((a, b) => b.voltou - a.voltou || b.fez - a.fez || a.x.nome.localeCompare(b.x.nome)).map(({ x, fez, voltou }) => <button className="fila via" key={x.id} onClick={() => setP(x)}><div><h3>{x.nome}{!x.ativo && ' (fora da lista)'}</h3><p className="p suave">{fez === 1 ? '1 serviço' : `${fez} serviços`}</p></div>{voltou > 0 && <span className="selo prejuizo">{voltou === 1 ? '1 retorno' : `${voltou} retornos`}</span>}</button>)
        : [...d.servicos].sort((a, b) => a.nome.localeCompare(b.nome)).map(x => <button className="fila via" key={x.id} onClick={() => setS(x)}><h3>{x.nome}{!x.ativo && ' (fora da lista)'}</h3><span className="suave p">{x.retorno_dias ? `${nu(x.retorno_dias)} dias` : 'Rotina'}</span></button>)}
        {aba === 'mec' && !d.prestadores.length && <p className="suave">Nenhum mecânico ainda. Eles entram aqui quando o motorista lança uma manutenção.</p>}</div></section>
      {cam && <section className="papel pilha"><h2>Antes do conserto</h2><Campo r="Caminhão"><select id="of-cam" value={cam} onChange={e => setCam(e.target.value)}>{d.caminhoes.filter(c => c.ativo).map(c => <option key={c.id} value={c.id}>{c.placa} {c.modelo}</option>)}</select></Campo><Consulta key={cam} cam={cam} /></section>}</div>
    {p && <FormPrestador p={p === 'novo' ? undefined : p} fechar={() => setP(null)} />}{s && <FormServico s={s === 'novo' ? undefined : s} fechar={() => setS(null)} />}</>
}

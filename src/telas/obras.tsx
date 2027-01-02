import { Fragment, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Info } from '../ajuda'
import { hoje } from '../dados/api'
import { MOTIVOS, aberta, contaObra, diaAberto, horas, itensDe, nomeMotivo, ocupados, trabalhadas, impedeConcluir, semAssinatura } from '../dominio/obras'
import { nomeTipo } from '../dominio/gastos'
import { proposta } from '../dominio/medicao'
import { nomeMaquina } from '../dominio/maquinas'
import { nomesOleo } from '../dominio/oleo'
import { GastoMaquina } from './lancar'
import type { Dados, GastoObra, HorasMaquina, Obra, ObraItem, Rascunho } from '../dominio/tipos'
import { Maq, rotuloMaq } from '../maquina'
import { zap } from '../pdf'
import { branda, horimetro, jornada } from '../dominio/plausivel'
import { Campo, Icone, Janela, junta, Falta, Num, Seg, dt, dtAno, escreve, ler, nu, rs, rs2, useApp, useForm } from '../ui'
import { Rascunhos, useRascunho } from '../rascunho'
import { Tabela, useLargo } from '../web'
import { docValido, formataDoc, limpaDoc } from '../dominio/ficha'
import { Assinar, Ficha } from './ficha-obra'
import { Medicoes, Resultado } from './medicao'
import { Escolha, ordena, type Item } from './oficina'
import { nomeDe } from './viagens'

export const SITO: Record<Obra['status'], string> = { planejada: 'Planejada', em_andamento: 'Em obra', concluida: 'Concluída', cancelada: 'Cancelada' }
export const nomeGasto = (t: GastoObra['tipo']) => t === 'combustivel' ? 'Diesel' : t === 'pneus' ? 'Pneus e esteira' : nomeTipo(t)
const maqDe = (d: Dados, id: string) => d.maquinas.find(m => m.id === id), clienteDe = (d: Dados, o: Obra) => d.clientes.find(c => c.id === o.cliente_id)?.nome

/** Fretes e obras são os dois serviços da empresa. No celular, as abas; no computador, o menu lateral. */
export function AbasServicos() { const ir = useNavigate(), { pathname } = useLocation(), largo = useLargo(); return largo ? null : <Seg rotulo="Serviços" v={pathname} muda={ir} itens={[['/viagens', 'Fretes'], ['/obras', 'Obras']]} /> }
/** Um botão só para os dois serviços. */
export function NovoServico() {
  const ir = useNavigate(), [ab, setAb] = useState(false), op = (icone: string, t: string, x: string, para: string) => <button type="button" className="papel fila cam convida" onClick={() => { setAb(false); ir(para) }}><Icone n={icone} /><div><h3>{t}</h3><p className="suave p">{x}</p></div></button>
  return <><button className="bt forte" onClick={() => setAb(true)}><Icone n="mais" />Novo</button>{ab && <Janela titulo="Novo serviço" classe="busca" fechar={() => setAb(false)}>{op('viagem', 'Frete', 'Caminhão leva uma carga, com km e valor do frete.', '/viagens?novo=1')}{op('maquina', 'Hora-máquina', 'Máquina trabalha em uma obra e cobra por hora.', '/obras?novo=1')}</Janela>}</>
}

interface Linha { id: string; maquina: string; operador: string; valor: string; minimo: string; transporte: string; diesel: boolean; espera: boolean }
export function FormObra({ o, r, base, fechar }: { o?: Obra; r?: Rascunho; base?: Partial<Linha>; fechar(): void }) {
  const { d, api, fazer } = useApp(), cl = d.clientes.find(c => c.id === o?.cliente_id), [cliente, setCliente] = useState<Item | null>(cl ? { id: cl.id, nome: cl.nome } : r?.dados.cliente ?? null)
  const f = useForm({ nome: o?.nome ?? '', local: o?.local ?? '', inicio: o?.inicio ?? hoje(), fim: o?.fim_previsto ?? '', obs: o?.obs ?? '', status: o?.status ?? 'planejada', doc: '', fone: '', ...r?.dados.f as object }), cad = d.clientes.find(c => c.id === cliente?.id)
  const padrao = (id: string) => { const v = Number(d.maquinaValores.find(x => x.maquina_id === id)?.valor_hora ?? 0); return v ? escreve(v) : '' }
  const operadores = d.motoristas.filter(m => m.opera), livre = (usadas: string[]) => d.maquinas.find(m => m.ativo && !m.rascunho && !usadas.includes(m.id) && !ocupados(d, { obra: o?.id ?? '', maquina: m.id, operador: '' }).maquina) ?? d.maquinas.find(m => m.ativo && !m.rascunho && !usadas.includes(m.id))
  const nova = (usadas: string[]): Linha => { const m = livre(usadas)?.id ?? ''; return { id: crypto.randomUUID(), maquina: m, operador: operadores.filter(x => x.ativo).length === 1 ? operadores.find(x => x.ativo)!.id : '', valor: padrao(m), minimo: '', transporte: '', diesel: false, espera: false } }
  const [xs, setXs] = useState<Linha[]>(() => o ? itensDe(d, o.id).map(i => ({ id: i.id, maquina: i.maquina_id, operador: i.motorista_id, valor: escreve(i.valores?.valor_hora), minimo: escreve(i.valores?.minimo_horas || null), transporte: escreve(i.valores?.transporte || null), diesel: !!i.valores?.diesel_cliente, espera: !!i.valores?.cobra_espera })) : r?.dados.xs ?? [{ ...nova([]), ...base }]), rasc = useRascunho('obra', !o, r, { f: f.v, cliente, xs })
  const por = (id: string, x: Partial<Linha>) => setXs(a => a.map(l => l.id === id ? { ...l, ...x } : l)), usada = (id: string) => d.obraHoras.some(h => h.obra_maquina_id === id) || d.obraGastos.some(g => g.obra_maquina_id === id)
  const num = (t: string, nome: string, max: number, id: string) => { if (!t.trim()) return 0; const n = ler(t); if (!(n >= 0 && n <= max)) throw new Falta(id, `Confira o campo "${nome}".`); return n }
  const prontas = d.maquinas.filter(m => !m.rascunho).length
  if (!prontas || !operadores.length) return <Janela titulo="Nova obra" fechar={fechar}><p>Para criar uma obra, é preciso ter {[!prontas && 'uma máquina', !operadores.length && 'um operador'].filter(Boolean).join(' e ')} no cadastro.{!prontas && d.maquinas.length > 0 && ' As máquinas que estão como rascunho precisam ser completadas antes.'}</p><p className="suave p">Máquinas ficam em Frota. Para o operador, abra Equipe e marque o que a pessoa faz.</p></Janela>
  return <Janela titulo={o ? `Editar obra ${o.numero}` : 'Nova obra'} acao={o ? 'Salvar' : 'Criar obra'} fechar={fechar} rascunho={!o} enviar={async confira => {
    const doc = cad?.documento ?? limpaDoc(f.v.doc), fone = f.v.fone.trim().slice(0, 40) || null
    // as linhas de máquina: o mesmo leitor confere aqui e monta os itens depois
    const valores = (l: Linha) => ({ valor_hora: () => num(l.valor, 'Valor da hora', 99999, 'v' + l.id), minimo_horas: () => num(l.minimo, 'Mínimo de horas', 9999, 'm' + l.id), transporte: () => num(l.transporte, 'Transporte da máquina', 999999, 't' + l.id) })
    const v = junta({
      cliente: () => { if (!cliente) throw new Falta('f-cliente', 'Informe o cliente que pediu o serviço.') },
      doc: () => {
        if (!cliente) return
        if (!doc) throw new Falta('f-doc', 'Informe o CPF ou CNPJ do cliente.')
        if (!cad?.documento && !docValido(doc)) throw new Falta('f-doc', 'Confira o CPF ou CNPJ do cliente.')
      },
      nome: () => f.txt('nome', 'Nome da obra'), local: () => f.txt('local', 'Local'), inicio: () => f.txt('inicio', 'Início'),
      fim: () => { if (f.v.fim && f.v.inicio && f.v.fim < f.v.inicio) throw new Falta('f-fim', 'O término não pode ser antes do início.') },
      situacao: () => { const trava = o && f.v.status === 'concluida' && o.status !== 'concluida' && impedeConcluir(d, o.id); if (trava) throw new Falta('f-status', trava) },
      maquinas: () => { if (!xs.length) throw new Falta('f-maquinas', 'Inclua pelo menos uma máquina.') },
      ...Object.fromEntries(xs.flatMap((l, k): [string, () => unknown][] => [
        ['q' + l.id, () => {
          if (!l.maquina) throw new Falta('q' + l.id, 'Escolha a máquina.')
          if (xs.findIndex(x => x.maquina === l.maquina) < k) throw new Falta('q' + l.id, 'A mesma máquina aparece duas vezes nesta obra.')
        }],
        ['o' + l.id, () => { if (!l.operador) throw new Falta('o' + l.id, 'Escolha o operador.') }],
        ...Object.entries(valores(l)).map(([campo, ler]): [string, () => unknown] => [campo + l.id, ler]),
      ])),
    })
    if (!cliente) return // a falta acima já parou; isto só avisa o TypeScript
    const n: Obra = { id: o?.id ?? crypto.randomUUID(), numero: o?.numero ?? 0, cliente_id: cliente.id ?? null, nome: v.nome.slice(0, 120), local: v.local.slice(0, 160), status: f.v.status as Obra['status'], inicio: v.inicio, fim_previsto: f.v.fim || null, encerrada_em: o?.encerrada_em ?? null, obs: f.v.obs.trim().slice(0, 600) || null }
    const itens: ObraItem[] = xs.map(l => { const x = valores(l); return { id: l.id, obra_id: n.id, maquina_id: l.maquina, motorista_id: l.operador, valores: { valor_hora: x.valor_hora(), minimo_horas: x.minimo_horas(), transporte: x.transporte(), diesel_cliente: l.diesel, cobra_espera: l.espera } } })
    if (n.status === 'cancelada' && o && o.status !== 'cancelada') confira([`A obra ${o.numero}, ${n.nome}, será cancelada e sai das listas do escritório e do operador.`])
    await fazer(async () => { if (!cad) await api.salvarCliente({ id: cliente.id, nome: cliente.nome, telefone: fone, prazo_dias: null, ativo: true, documento: doc }); else if (!cad.documento) await api.completarCliente(cad.id, doc, fone); await api.salvarObra(n, itens); await rasc.concluir() }, o ? 'Obra salva' : 'Obra criada')
  }}>
    <Escolha id="f-cliente" obr r="Cliente" dica="Buscar ou incluir" itens={ordena(d.clientes)} todos={d.clientes} v={cliente} muda={x => { setCliente(x); f.setV(v => ({ ...v, doc: '', fone: '' })) }} incluir="s" />
    {cad?.documento ? <p className="suave p">{cad.documento.length === 11 ? 'CPF' : 'CNPJ'} {formataDoc(cad.documento)}{cad.telefone && `, ${cad.telefone}`}</p> : cliente && <div className="duas"><Campo obr r="CPF ou CNPJ do cliente"><input {...f.liga('doc')} maxLength={20} autoComplete="off" /></Campo>{!cad?.telefone && <Campo r="Telefone (opcional)"><input type="tel" {...f.liga('fone')} maxLength={40} autoComplete="off" /></Campo>}</div>}
    <div className="duas"><Campo obr r="Nome da obra"><input {...f.liga('nome')} maxLength={120} placeholder="Ex.: Terraplanagem do galpão" /></Campo><Campo obr r="Local" dica="O operador abre este endereço no mapa."><input {...f.liga('local')} maxLength={160} /></Campo><Campo obr r="Início"><input type="date" {...f.liga('inicio')} /></Campo><Campo r="Término (opcional)"><input type="date" {...f.liga('fim')} /></Campo></div>
    <h3>Máquinas</h3>
    <div className="fretes">{xs.map((l, k) => { const oc = ocupados(d, { obra: o?.id ?? '', maquina: l.maquina, operador: l.operador }), m = maqDe(d, l.maquina)
      return <div className="frete pilha" key={l.id}><div className="linha entre" style={{ flexWrap: 'nowrap' }}>{m ? <Maq m={m} /> : <b>Máquina {k + 1}</b>}{xs.length > 1 && !usada(l.id) && <button type="button" className="bt txt" onClick={() => setXs(xs.filter(x => x.id !== l.id))}>Tirar</button>}</div>
        <div className="duas"><Campo obr r="Máquina" dica={usada(l.id) ? 'Já tem registros nesta obra.' : null}><select id={'q' + l.id} value={l.maquina} disabled={usada(l.id)} onChange={e => por(l.id, { maquina: e.target.value, ...((!l.valor || l.valor === padrao(l.maquina)) && { valor: padrao(e.target.value) }) })}><option value="">Escolha</option>{d.maquinas.filter(x => (x.ativo && !x.rascunho) || x.id === l.maquina).map(x => <option key={x.id} value={x.id}>{rotuloMaq(x)}</option>)}</select></Campo>
          <Campo obr r="Operador"><select id={'o' + l.id} value={l.operador} disabled={!!diaAberto(d, l.id)} onChange={e => por(l.id, { operador: e.target.value })}><option value="">Escolha</option>{operadores.filter(x => x.ativo || x.id === l.operador).map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></Campo>
          <Campo r="Valor da hora"><Num id={'v' + l.id} value={l.valor} onChange={e => por(l.id, { valor: e.target.value })} rs /></Campo><Campo r="Mínimo de horas" i={<Info k="minimo_horas" />}><Num id={'m' + l.id} value={l.minimo} onChange={e => por(l.id, { minimo: e.target.value })} /></Campo>
          <Campo r="Transporte da máquina" dica="Cobrado do cliente, uma vez."><Num id={'t' + l.id} value={l.transporte} onChange={e => por(l.id, { transporte: e.target.value })} rs /></Campo></div>
        <div><label className="check">O cliente fornece o diesel<input type="checkbox" checked={l.diesel} onChange={e => por(l.id, { diesel: e.target.checked })} /></label><label className="check">Cobrar espera causada pelo cliente<input type="checkbox" checked={l.espera} onChange={e => por(l.id, { espera: e.target.checked })} /></label></div>
        {(oc.maquina || oc.operador) && <p className="nota">{[oc.maquina && `Esta máquina já está em "${oc.maquina.nome}"`, oc.operador && `${nomeDe(d, l.operador).split(' ')[0]} já está em "${oc.operador.nome}"`].filter(Boolean).join('. ')}. Confira antes de salvar.</p>}</div> })}</div>
    {d.maquinas.filter(m => m.ativo && !m.rascunho).length > xs.length && <button type="button" className="bt" onClick={() => setXs([...xs, nova(xs.map(x => x.maquina))])}><Icone n="mais" />Incluir outra máquina</button>}
    {o && <Campo r="Situação" dica="A obra entra em andamento quando o operador começa o primeiro dia."><select {...f.liga('status')}>{(['planejada', 'em_andamento', 'concluida', 'cancelada'] as const).map(k => <option key={k} value={k}>{SITO[k]}</option>)}</select></Campo>}
    {o && f.v.status === 'concluida' && o.status !== 'concluida' && impedeConcluir(d, o.id) && <p className="nota">{impedeConcluir(d, o.id)}</p>}
    <Campo r="Observações para o operador (opcional)"><textarea {...f.liga('obs')} rows={2} maxLength={600} style={{ minHeight: 82 }} /></Campo>{rasc.aviso}
  </Janela>
}

/** Incluir ou corrigir um dia. Só o escritório. */
function FormDia({ h, itens, fechar }: { h?: HorasMaquina; itens: ObraItem[]; fechar(): void }) {
  const { d, api, fazer } = useApp(), [certeza, setCerteza] = useState(false), [erro, setErro] = useState('')
  const f = useForm({ item: h?.obra_maquina_id ?? itens[0].id, data: h?.data ?? hoje(), inicial: escreve(h?.inicial ?? maqDe(d, itens[0].maquina_id)?.horimetro), final: escreve(h?.final), parada: escreve(h?.parada_horas || null), motivo: h?.parada_motivo ?? 'chuva', obs: h?.obs ?? '' })
  return <Janela titulo={h ? 'Corrigir dia' : 'Incluir dia'} fechar={fechar} enviar={async confira => {
    const i = itens.find(x => x.id === f.v.item)!, { ini, fim, parada } = junta({
      ini: () => Math.round(f.num('inicial', 'Horímetro no começo', 0, 999999) * 10) / 10,
      fim: () => f.v.final.trim() || !h ? Math.round(f.num('final', 'Horímetro no fim', 0, 999999) * 10) / 10 : null,
      data: () => { if (!f.v.data || f.v.data > hoje()) throw new Falta('f-data', 'Confira a data.') },
      parada: () => f.v.parada.trim() ? f.num('parada', 'Horas paradas', 0, 24) : 0,
    })
    if (fim != null && (fim < ini || fim - ini > 24)) throw new Falta('f-final', fim < ini ? 'O horímetro do fim não pode ser menor que o do começo.' : 'São mais de 24 horas em um dia. Confira o horímetro.')
    confira([...(ini !== Number(h?.inicial) ? branda(() => horimetro(ini, Number(maqDe(d, i.maquina_id)?.horimetro ?? 0))) : []), ...(fim != null ? jornada(Math.round((fim - ini) * 10) / 10) : [])])
    await fazer(() => api.salvarDia({ foto_inicial: null, foto_final: null, ...h, id: h?.id ?? crypto.randomUUID(), obra_maquina_id: i.id, motorista_id: h?.motorista_id ?? i.motorista_id, data: f.v.data, inicial: ini, final: fim, parada_horas: parada, parada_motivo: parada ? f.v.motivo : null, obs: f.v.obs.trim() || null }), h ? 'Dia corrigido' : 'Dia incluído')
  }}>
    {!h && itens.length > 1 && <Campo obr r="Máquina"><select {...f.liga('item')} onChange={e => { const i = itens.find(x => x.id === e.target.value)!; f.setV(v => ({ ...v, item: i.id, inicial: escreve(maqDe(d, i.maquina_id)?.horimetro) })) }}>{itens.map(i => <option key={i.id} value={i.id}>{rotuloMaq(maqDe(d, i.maquina_id))}</option>)}</select></Campo>}
    <div className="duas"><Campo obr r="Data"><input type="date" max={hoje()} {...f.liga('data')} /></Campo><Campo obr r="Horímetro no começo"><Num {...f.liga('inicial')} /></Campo><Campo obr={!h} r="Horímetro no fim" dica={h && h.final == null ? 'Vazio: o dia continua aberto.' : null}><Num {...f.liga('final')} /></Campo><Campo r="Horas paradas" i={<Info k="parada" />}><Num {...f.liga('parada')} placeholder="Opcional" /></Campo>{ler(f.v.parada) > 0 && <Campo obr r="Motivo"><select {...f.liga('motivo')}>{MOTIVOS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>}</div>
    <Campo r="Observação (opcional)"><input {...f.liga('obs')} maxLength={400} /></Campo>
    {erro && <p className="erro" role="alert">{erro}</p>}
    {h && <div><button type="button" className="bt txt" style={{ color: 'var(--ruim)' }} onClick={() => { if (!certeza) return setCerteza(true); fazer(() => api.excluirDia(h.id), 'Dia apagado').then(fechar, e => setErro(e.message)) }}>{certeza ? 'Confirmar: apagar de vez' : 'Apagar este dia'}</button></div>}
  </Janela>
}
/** Foto guardada no servidor: abre em outra aba. */
export function VerFoto({ c, t }: { c: string | null; t: string }) {
  const { api } = useApp(), [u, setU] = useState<string | null | undefined>(undefined)
  useEffect(() => { if (c) void api.linkComprovante(c).then(setU, () => setU(null)) }, [c, api])
  return c && u ? <a href={u} target="_blank" rel="noreferrer" className="miniatura"><img src={u} alt={t} /><small>{t}</small></a> : null
}
const Fato = ({ n, v, i, forte }: { n: string; v: string; i?: 'cobrar_obra' | 'parada'; forte?: boolean }) => <div><span className="linha" style={{ gap: 2, flexWrap: 'nowrap' }}><span className="suave p">{n}</span>{i && <Info k={i} />}</span><b className="num" style={{ fontSize: forte ? 26 : 20 }}>{v}</b></div>

function Detalhe({ o, fechar, editar }: { o: Obra; fechar(): void; editar(): void }) {
  const { d, s } = useApp(), adm = s.papel === 'admin', c = contaObra(d, o.id), itens = c.itens.map(x => x.i), ids = new Set(itens.map(i => i.id)), [dia, setDia] = useState<HorasMaquina | 'novo' | null>(null), [gasto, setGasto] = useState<GastoObra | null>(null), [n, setN] = useState(10), [assina, setAssina] = useState<HorasMaquina | null>(null), falta = o.status === 'em_andamento' ? semAssinatura(d, o.id).length : 0
  const aMedir = adm && (o.status === 'em_andamento' || o.status === 'concluida') ? proposta(d, o.id, '9999-12-31', true).valor : 0
  const hs = d.obraHoras.filter(h => ids.has(h.obra_maquina_id)).sort((a, b) => b.data.localeCompare(a.data) || b.inicial - a.inicial), gs = d.obraGastos.filter(g => ids.has(g.obra_maquina_id ?? '')).sort((a, b) => b.data.localeCompare(a.data)), item = (id: string) => itens.find(i => i.id === id)!
  return <><Janela titulo={o.nome} fechar={fechar}>
    <div className="linha entre"><p className="suave">{[clienteDe(d, o), o.local].filter(Boolean).join(', ')}</p><span className={'sit ' + o.status}>{SITO[o.status]}</span></div>
    <p className="suave p">Obra {o.numero}. {o.status === 'planejada' ? 'Começa' : 'Começou'} {dtAno(o.inicio)}{o.encerrada_em ? `, terminou ${dtAno(o.encerrada_em)}` : o.fim_previsto ? `, término previsto ${dtAno(o.fim_previsto)}` : ''}.</p>
    {<div className="acoes-l"><button type="button" className="bt" onClick={editar}>Editar</button>{o.status !== 'cancelada' && <button type="button" className="bt" onClick={() => setDia('novo')}><Icone n="mais" />Incluir dia</button>}</div>}
    {aMedir >= .01 && <button type="button" className="bt forte" onClick={e => e.currentTarget.closest('dialog')?.querySelector('.medicoes')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}><Icone n="dinheiro" />Falta medir {rs(aMedir)}</button>}
    <div className="fatos"><Fato forte n={o.status === 'concluida' ? 'Total a cobrar' : c.trabalhadas ? 'A cobrar até agora' : 'Valor mínimo'} i="cobrar_obra" v={rs(c.valor)} /><Fato n="Trabalhadas" v={horas(c.trabalhadas)} /><Fato n="Paradas" i="parada" v={horas(c.paradas)} />{adm && <Fato n="Gastos lançados" v={rs(c.gastos)} />}</div>
    <section><h3>Máquinas</h3>{c.itens.map(({ i, c: k }) => { const m = maqDe(d, i.maquina_id), p = d.motoristas.find(x => x.id === i.motorista_id), v = i.valores, ab = diaAberto(d, i.id)
      return <div className="estrada" key={i.id}><div className="fila cam"><Maq m={m} /><div className="meio"><h3>{nomeMaquina(m?.tipo)}</h3><p className="suave p">{p?.nome}</p><p className="suave p">{[v && `${rs2(v.valor_hora)} por hora`, !!v?.minimo_horas && `mínimo de ${horas(v.minimo_horas)}`, !!v?.transporte && `transporte ${rs(v.transporte)}`, v?.diesel_cliente && 'diesel do cliente', v?.cobra_espera && 'espera cobrada'].filter(Boolean).join(', ')}</p></div><div className="dir"><b className="num">{horas(k.trabalhadas)}</b>{ab ? <p className="p" style={{ color: 'var(--bom)' }}>Trabalhando</p> : k.faltam > 0 && k.trabalhadas > 0 && <p className="suave p">Faltam {horas(k.faltam)} do mínimo</p>}</div></div>
        {aberta(o) && p?.telefone && <div className="acoes-l"><a className="bt" href={`tel:${p.telefone.replace(/[^\d+]/g, '')}`} aria-label={`Ligar para ${p.nome}`}><Icone n="fone" />Ligar</a><a className="bt" href={zap('', p.telefone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${p.nome}`}><Icone n="enviar" />WhatsApp</a></div>}</div> })}</section>
    {falta > 0 && <p className="nota">Falta a assinatura com selfie do cliente em {falta} {falta === 1 ? 'dia' : 'dias'}. Sem ela, a obra não pode ser concluída.</p>}
    <section><h3>Dias registrados</h3>{hs.slice(0, n).map(h => { const x = <><div><h3>{dt(h.data)}{itens.length > 1 && <span className="suave p">, {maqDe(d, item(h.obra_maquina_id).maquina_id)?.modelo}</span>}</h3><p className="suave p">{nu(h.inicial, 1)} a {h.final == null ? 'agora' : nu(h.final, 1)}. {nomeDe(d, h.motorista_id)}</p>{(h.parada_horas > 0 || h.obs) && <p className="suave p">{[h.parada_horas > 0 && `${horas(h.parada_horas)} parada, ${nomeMotivo(h.parada_motivo).toLowerCase()}`, h.obs].filter(Boolean).join('. ')}</p>}</div><b className="num dir">{h.final == null ? 'Aberto' : horas(trabalhadas(h))}{adm && h.medicao_id && <small className="suave" style={{ display: 'block', fontWeight: 400 }}>medição {d.medicoes.find(m => m.id === h.medicao_id)?.numero}</small>}</b></>
      return <div key={h.id} className="dia">{!h.medicao_id ? <button type="button" className="fila via" onClick={() => setDia(h)}>{x}</button> : <div className="fila via">{x}</div>}{(h.foto_inicial || h.foto_final) && <div className="linha" style={{ gap: 10, paddingBottom: 12 }}><VerFoto c={h.foto_inicial} t="Começo" /><VerFoto c={h.foto_final} t="Fim" /></div>}<Ficha h={h} colher={() => setAssina(h)} /></div> })}{!hs.length && <p className="suave p">Nenhum dia registrado ainda. O operador começa pelo celular dele.</p>}{hs.length > n && <button type="button" className="bt" onClick={() => setN(n + 20)}>Mostrar mais</button>}</section>
    {adm && gs.length > 0 && <section><h3>Gastos</h3>{gs.map(g => <div className="fila via" key={g.id}><div><h3>{g.oleos?.length ? nomesOleo(g.oleos) : nomeGasto(g.tipo)}</h3><p className="suave p">{[dt(g.data), g.litros && `${nu(g.litros)} litros`, g.descricao, g.motorista_id && nomeDe(d, g.motorista_id), g.pago_por === 'motorista' && 'operador pagou'].filter(Boolean).join(', ')}</p><VerFoto c={g.comprovante} t="Comprovante" />{!g.deposito_id && <button type="button" className="bt txt na-linha" onClick={() => setGasto(g)}>Corrigir ou anexar nota</button>}</div><b className="num dir">{g.valor ? rs2(g.valor) : 'Tanque próprio'}</b></div>)}</section>}
    {adm && <><Medicoes o={o} /><Resultado o={o} /></>}
    {o.obs && <p className="suave p">Para o operador: {o.obs}</p>}
  </Janela>{dia && <FormDia h={dia === 'novo' ? undefined : dia} itens={itens} fechar={() => setDia(null)} />}{assina && <Assinar h={assina} fechar={() => setAssina(null)} />}{gasto && <GastoMaquina g={gasto} fechar={() => setGasto(null)} />}</>
}

export function Obras() {
  const { d } = useApp(), largo = useLargo(), [st, setSt] = useState('todas'), [q, setQ] = useState(''), [ab, setAb] = useState<string | null>(null), [ed, setEd] = useState<Obra | 'nova' | null>(null), [rasc, setRasc] = useState<Rascunho>(), [ps, setPs] = useSearchParams(), novo = ps.has('novo'), pedida = ps.get('o'), o = d.obras.find(x => x.id === ab)
  useEffect(() => { if (!novo && !pedida) return; if (novo) setEd('nova'); if (pedida) setAb(pedida); setPs({}, { replace: true }) }, [novo, pedida]) // eslint-disable-line
  const xs = useMemo(() => d.obras.filter(x => (st === 'todas' ? x.status !== 'cancelada' : x.status === st) && `${x.nome} ${x.local} ${x.numero} ${clienteDe(d, x)} ${itensDe(d, x.id).map(i => `${rotuloMaq(maqDe(d, i.maquina_id))} ${nomeDe(d, i.motorista_id)}`)}`.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => +aberta(b) - +aberta(a) || b.inicio.localeCompare(a.inicio)).map(x => ({ o: x, c: contaObra(d, x.id) })), [d, st, q])
  const seg = <Seg<string> rotulo="Situação" v={st} muda={setSt} itens={[['todas', 'Todas'], ['planejada', 'Planejadas'], ['em_andamento', 'Em obra'], ['concluida', 'Concluídas']]} />, busca = <input id="busca" type="search" aria-label="Buscar obra" placeholder="Buscar obra, cliente, máquina ou operador" value={q} onChange={e => setQ(e.target.value)} style={{ flex: '1 1 240px', width: 'auto' }} />
  const janelas = <Fragment key="janelas">{o && <Detalhe o={o} fechar={() => setAb(null)} editar={() => { setEd(o); setAb(null) }} />}{ed && <FormObra o={ed === 'nova' ? undefined : ed} r={rasc} fechar={() => { setEd(null); setRasc(undefined) }} />}</Fragment>
  const lista = <Rascunhos tipo="obra" abrir={r => { setRasc(r); setEd('nova') }} />
  const ops = (i: ObraItem[]) => [...new Set(i.map(x => nomeDe(d, x.motorista_id)))].join(', ')
  if (largo) return <><div className="linha entre"><h1>Obras</h1><NovoServico /></div>{lista}<section className="quadro"><div className="filtros">{seg}{busca}</div><Tabela key={st + q} nome="Obras" xs={xs} id={x => x.o.id} abrir={x => setAb(x.o.id)} vazio="Nenhuma obra encontrada." cols={[
    { t: 'Nº', o: x => x.o.numero, v: x => <span className="suave">{x.o.numero}</span> }, { t: 'Máquinas', v: x => <span className="linha" style={{ gap: 6, flexWrap: 'nowrap' }}>{x.c.itens.slice(0, 1).map(y => <Maq key={y.i.id} m={maqDe(d, y.i.maquina_id)} />)}{x.c.itens.length > 1 && <span className="suave nq">e mais {x.c.itens.length - 1}</span>}</span> }, { t: 'Obra', o: x => x.o.nome, v: x => <><b>{x.o.nome}</b><small>{[clienteDe(d, x.o), x.o.local].filter(Boolean).join(', ')}</small></> },
    { t: 'Operador', c: 'so-medio', o: x => ops(x.c.itens.map(y => y.i)), v: x => ops(x.c.itens.map(y => y.i)) }, { t: 'Início', o: x => x.o.inicio, v: x => <span className="nq">{dt(x.o.inicio)}</span> }, { t: 'Situação', o: x => x.o.status, v: x => <span className={'sit ' + x.o.status}>{SITO[x.o.status]}</span> },
    { t: 'Horas', dir: true, o: x => x.c.trabalhadas, v: x => <span className="nq">{horas(x.c.trabalhadas)}</span> }, { t: 'A cobrar', dir: true, o: x => x.c.valor, v: x => rs(x.c.valor) }]} /></section>{janelas}</>
  return <><AbasServicos /><div className="linha entre"><h1>Obras</h1><NovoServico /></div>{lista}<div className="linha"><div style={{ flex: '1 1 330px' }}>{seg}</div>{busca}</div>
    <section className="papel entra" key={st}>{xs.map(({ o: x, c }) => <button type="button" className="fila cam" key={x.id} onClick={() => setAb(x.id)}><Maq m={maqDe(d, c.itens[0]?.i.maquina_id)} /><div className="meio"><h3>{x.nome}</h3><p className="suave p">{clienteDe(d, x) ?? x.local}{c.itens.length > 1 && `, ${c.itens.length} máquinas`}</p><p className="suave p">{x.status === 'planejada' ? `Começa ${dt(x.inicio)}` : horas(c.trabalhadas)}</p></div><div className="dir"><span className={'sit p ' + x.status}>{SITO[x.status]}</span><p className="num" style={{ marginTop: 5, fontWeight: 700 }}>{c.valor > 0 && x.status === 'planejada' && <small className="suave">mínimo </small>}{rs(c.valor)}</p></div></button>)}{!xs.length && <p className="suave">{d.obras.length ? 'Nenhuma obra encontrada.' : 'Nenhuma obra ainda. Toque em Novo e escolha Hora-máquina.'}</p>}</section>{janelas}</>
}

/** Na tela Acompanhar do atendimento: máquinas que estão em obra. */
export function EmObra() {
  const { d } = useApp(), ir = useNavigate(), os = d.obras.filter(o => o.status === 'em_andamento')
  return os.length ? <section className="papel entra apoio"><h2>Em obra</h2>{os.flatMap(o => itensDe(d, o.id).map(i => <button type="button" className="fila cam" key={i.id} onClick={() => ir('/obras?o=' + o.id)}><Maq m={maqDe(d, i.maquina_id)} /><div className="meio"><h3>{o.nome}</h3><p className="suave p">{nomeDe(d, i.motorista_id)}</p></div><span className="p dir" style={{ color: diaAberto(d, i.id) ? 'var(--bom)' : 'var(--suave)' }}>{diaAberto(d, i.id) ? 'Trabalhando' : 'Parada agora'}</span></button>))}</section> : null
}

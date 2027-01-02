import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Info } from '../ajuda'
import { hoje } from '../dados/api'
import { maisDias } from '../dominio/analise'
import { TIPOS_MULTA, comDesconto, expedidaTarde, linhasDeMulta, multasPorMotorista, pesoDasMultas, prazoSugerido, prazosDaMulta, proximoPrazo, quemDirigia, type LinhaMulta, type SituacaoMulta } from '../dominio/multas'
import { nomeFormaGasto } from '../dominio/gastos'
import { semAcento } from '../dominio/oficina'
import { deQuem } from '../dominio/pagar'
import type { Multa } from '../dominio/tipos'
import { Campo, Falta, Icone, Janela, Num, Recolhido, Seg, dt, dtAno, escreve, junta, pct, rs, rs2, useApp, useForm } from '../ui'
import { Indicadores, Tabela, useLargo } from '../web'
import { AbreGasto } from './lancar'
import { VoltaMais } from './mais'
import { CampoForma, EscolheNotas, Notas, enviaNota, exigeForma, type Pronta } from './notas'

const DOC = 'Notificação e boleto'
const dias = (h: string, x: string) => Math.round((Date.parse(x) - Date.parse(h)) / 864e5)
const falta = (n: number) => n < 0 ? 'prazo encerrado' : n === 0 ? 'último dia' : n === 1 ? 'falta 1 dia' : `faltam ${n} dias`

/** Registrar ou corrigir. O motorista vem da viagem que o caminhão fazia no dia, enquanto a pessoa não escolher outro. */
function FormMulta({ m, fechar }: { m?: Multa; fechar(): void }) {
  const { d, api, fazer } = useApp(), [ns, setNs] = useState<Pronta[]>([]), [mexeu, setMexeu] = useState(!!m)
  const f = useForm({ caminhao: m?.caminhao_id ?? '', data: m?.data ?? '', hora: m?.hora?.slice(0, 5) ?? '', tipo: (m?.tipo ?? 'transito') as string, descricao: m?.descricao ?? '', valor: escreve(m?.valor), auto: m?.auto ?? '', orgao: m?.orgao ?? '', local: m?.local ?? '', motorista: m?.motorista_id ?? '', viagem: m?.viagem_id ?? '', expedida: m?.expedida_em ?? '', indicar: m?.indicar_ate ?? '', defesa: m?.defesa_ate ?? '', obs: m?.obs ?? '' })
  const q = quemDirigia(d, f.v.caminhao, f.v.data), transito = f.v.tipo === 'transito', viagens = f.v.viagem && !q.viagens.some(v => v.id === f.v.viagem) ? [...q.viagens, ...d.viagens.filter(v => v.id === f.v.viagem)] : q.viagens
  const muda = (o: { caminhao?: string; data?: string }) => f.setV(a => { const n = { ...a, ...o }; if (mexeu) return n; const y = quemDirigia(d, n.caminhao, n.data); return { ...n, motorista: y.motorista ?? '', viagem: y.viagem ?? '' } })
  return <Janela titulo={m ? 'Corrigir multa' : 'Registrar multa'} acao={m ? 'Salvar correção' : 'Registrar multa'} fechar={fechar} alterado={ns.map(n => n.id).join() || undefined} enviar={async () => {
    const x = junta({
      caminhao: () => { if (!f.v.caminhao) throw new Falta('f-caminhao', 'Escolha o caminhão.') },
      data: () => { if (!f.v.data || f.v.data > hoje()) throw new Falta('f-data', 'Informe o dia da infração. Ele não pode ser no futuro.') },
      desc: () => f.txt('descricao', 'Infração'), valor: () => f.v.valor.trim() ? f.num('valor', 'Valor', .01, 999999) : null,
      expedida: () => { if (f.v.expedida && (f.v.expedida < f.v.data || f.v.expedida > hoje())) throw new Falta('f-expedida', 'A expedição fica entre a infração e hoje.') },
      indicar: () => { if (transito && f.v.indicar && f.v.indicar < f.v.data) throw new Falta('f-indicar', 'O prazo não pode ser antes da infração.') },
      defesa: () => { if (f.v.defesa && f.v.defesa < f.v.data) throw new Falta('f-defesa', 'O prazo não pode ser antes da infração.') },
    })
    if (ns.length && !navigator.onLine) throw new Error('Para anexar a notificação, é preciso ter internet.')
    const t = (s: string) => s.trim() || null, id = m?.id ?? crypto.randomUUID(); let falhou = false
    await fazer(async () => {
      await api.salvarMulta({ ...(m ?? { indicacao: null, defesa: null, cancelada_em: null, lancamento_id: null }), id, caminhao_id: f.v.caminhao, motorista_id: f.v.motorista || null, viagem_id: f.v.viagem || null, tipo: f.v.tipo as Multa['tipo'], auto: t(f.v.auto)?.toUpperCase() ?? null, orgao: t(f.v.orgao), descricao: x.desc, data: f.v.data, hora: f.v.hora || null, local: t(f.v.local), valor: x.valor, expedida_em: f.v.expedida || null, indicar_ate: transito && f.v.indicar || null, defesa_ate: f.v.defesa || null, obs: t(f.v.obs) })
      try { for (const p of ns) await enviaNota(api, 'multa:' + id, p) } catch { falhou = true }
    }, m ? 'Multa corrigida' : 'Multa registrada')
    if (falhou) await fazer(() => Promise.reject(new Error('A multa foi registrada, mas o arquivo não subiu. Abra a multa e anexe de novo.'))).catch(() => {})
  }}>
    {!m && <EscolheNotas doc="Foto ou PDF da notificação" v={ns} muda={setNs} />}
    <div className="duas"><Campo obr r="Caminhão"><select {...f.liga('caminhao')} onChange={e => muda({ caminhao: e.target.value })}><option value="">Escolha</option>{d.caminhoes.filter(c => c.ativo || c.id === m?.caminhao_id).map(c => <option key={c.id} value={c.id}>{c.placa} {c.modelo}</option>)}</select></Campo>
      <Campo obr r="Tipo de multa"><select {...f.liga('tipo')}>{TIPOS_MULTA.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
      <Campo obr r="Dia da infração"><input type="date" max={hoje()} {...f.liga('data')} onChange={e => muda({ data: e.target.value })} /></Campo><Campo r="Hora (opcional)"><input type="time" {...f.liga('hora')} /></Campo></div>
    {viagens.length > 0 && <Campo r="Viagem" dica={q.viagens.length > 1 && !f.v.viagem ? 'O caminhão estava em mais de uma viagem nesse dia. Escolha qual.' : 'Ligada a uma viagem, a multa entra no custo dela quando a cobrança chegar.'}><select {...f.liga('viagem')} onChange={e => { const k = e.target.value; setMexeu(true); f.setV(a => ({ ...a, viagem: k, motorista: viagens.find(v => v.id === k)?.motorista_id ?? a.motorista })) }}><option value="">Nenhuma</option>{viagens.map(v => <option key={v.id} value={v.id}>{v.numero}: {v.destino}, saiu {dt(v.data_saida)}</option>)}</select></Campo>}
    <Campo r="Quem dirigia" dica={!mexeu && f.v.motorista ? q.viagens.length ? 'Preenchido pela viagem desse dia. Confira.' : 'Sem viagem nesse dia: é o motorista do caminhão. Confira.' : null}><select {...f.liga('motorista')} onChange={e => { const k = e.target.value; setMexeu(true); f.setV(a => ({ ...a, motorista: k })) }}><option value="">Não sei</option>{d.motoristas.filter(x => x.ativo || x.id === f.v.motorista).map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></Campo>
    <Campo obr r="Infração"><input {...f.liga('descricao')} placeholder="Ex.: Velocidade até 20% acima da máxima" maxLength={160} /></Campo>
    <Campo r="Valor sem desconto (opcional)"><Num {...f.liga('valor')} rs /></Campo>
    <h3>Prazos</h3><p className="suave p">Copie da notificação. Se ela não mostrar, o app sugere 30 dias depois da expedição.</p>
    <Campo r="Notificação expedida em"><input type="date" max={hoje()} {...f.liga('expedida')} onChange={e => { const k = e.target.value; f.setV(a => ({ ...a, expedida: k, indicar: a.indicar || (k && prazoSugerido(k)), defesa: a.defesa || (k && prazoSugerido(k)) })) }} /></Campo>
    {f.v.data && expedidaTarde({ tipo: f.v.tipo as Multa['tipo'], data: f.v.data, expedida_em: f.v.expedida || null }) && <Tarde />}
    <div className="duas">{transito && <Campo r="Indicar o motorista até" i={<Info k="multa_indicar" />}><input type="date" {...f.liga('indicar')} /></Campo>}<Campo r="Apresentar defesa até"><input type="date" {...f.liga('defesa')} /></Campo></div>
    <Recolhido titulo="Mais detalhes" aberto={!!m}><div className="pilha"><div className="duas"><Campo r="Número do auto"><input {...f.liga('auto')} maxLength={40} autoComplete="off" /></Campo><Campo r="Órgão"><input {...f.liga('orgao')} placeholder="Ex.: PRF, DER, prefeitura" maxLength={80} /></Campo></div><Campo r="Local"><input {...f.liga('local')} maxLength={160} /></Campo><Campo r="Observação"><input {...f.liga('obs')} maxLength={500} /></Campo></div></Recolhido>
  </Janela>
}
const Tarde = () => <p className="nota">A notificação foi expedida mais de 30 dias depois da infração. Isso pode anular a multa: vale perguntar a um despachante antes de pagar.</p>

/** A cobrança chegou: vira conta a pagar, já com o desconto escolhido. */
function Cobranca({ m, fechar }: { m: Multa; fechar(): void }) {
  const { api, fazer } = useApp(), cheio = m.valor == null ? null : Number(m.valor), escolhe = cheio != null && m.tipo !== 'transporte', [desc, setDesc] = useState(escolhe ? 'prazo' : ''), [prazo, setPrazo] = useState(true)
  const f = useForm({ valor: cheio == null ? '' : escreve(escolhe ? comDesconto(cheio, 'prazo') : cheio), vence: '', forma: 'boleto', dados: '' })
  return <Janela titulo="Chegou a cobrança" acao={prazo ? 'Lançar em A pagar' : 'Lançar como paga'} fechar={fechar} enviar={async () => {
    const x = junta({ valor: () => f.num('valor', 'Valor a pagar', .01, 999999), vence: () => { if (!prazo) return null; const v = f.txt('vence', 'Vencimento'); if (v < m.data) throw new Falta('f-vence', 'O vencimento não pode ser antes da infração.'); return v }, forma: () => exigeForma(f.v.forma) })
    await fazer(() => api.cobrarMulta(m.id, { id: crypto.randomUUID(), valor: x.valor, vencimento: x.vence, forma: x.forma, dados_pagamento: f.v.dados.trim() || null }), prazo ? 'Conta lançada em A pagar' : 'Multa paga')
  }}>
    <p className="suave">{m.descricao}{cheio != null && `. Valor sem desconto: ${rs2(cheio)}`}.</p>
    {escolhe && <><div className="pilha" style={{ gap: 6 }}><span className="rot">Desconto</span><Seg<string> rotulo="Desconto" v={desc} muda={k => { setDesc(k); f.setV(a => ({ ...a, valor: escreve(comDesconto(cheio!, k)) })) }} itens={[['sne', '40%'], ['prazo', '20%'], ['cheio', 'Nenhum']]} /></div>
      <p className="suave p">{{ sne: 'Para quem aderiu ao SNE antes da notificação e não vai se defender nem recorrer.', prazo: 'Para quem paga até o vencimento.', cheio: 'Depois do vencimento.' }[desc]}</p></>}
    <Campo obr r="Valor a pagar" dica="Confira com o boleto."><Num {...f.liga('valor')} rs /></Campo>
    <Seg<string> rotulo="Pagamento" v={prazo ? 'prazo' : 'pago'} muda={k => setPrazo(k === 'prazo')} itens={[['prazo', 'A pagar'], ['pago', 'Já foi pago']]} />
    {prazo && <Campo obr r="Vencimento"><input type="date" {...f.liga('vence')} /></Campo>}
    <CampoForma forma={f.liga('forma')} dados={prazo ? f.liga('dados') : undefined} />
  </Janela>
}

/** Tudo de uma multa: prazos a resolver, documentos e a cobrança. */
function Ficha({ x, m, fechar, vai }: { x: LinhaMulta; m: Multa; fechar(): void; vai(k: 'editar' | 'cobrar' | 'conta'): void }) {
  const { d, api, fazer } = useApp(), h = hoje(), [erro, setErro] = useState(''), [certeza, setCerteza] = useState(''), ps = prazosDaMulta(m), v = d.viagens.find(y => y.id === m.viagem_id), mot = d.motoristas.find(y => y.id === m.motorista_id)?.nome
  const salva = (o: Partial<Multa>, aviso: string) => { setErro(''); setCerteza(''); return fazer(() => api.salvarMulta({ ...m, ...o }), aviso).catch(e => setErro((e as Error).message)) }
  const L = ({ n, t }: { n: string; t?: string | null | false }) => t ? <tr><td>{n}</td><td className="dir">{t}</td></tr> : null
  return <Janela titulo={m.descricao} fechar={fechar}>
    <div className="linha entre"><p className="num" style={{ fontSize: 34 }}>{x.valor == null ? 'Valor não informado' : rs2(x.valor)}</p><span className={'sit ' + COR[x.situacao]}>{NOME[x.situacao]}</span></div>
    {ps.map(p => { const n = dias(h, p.ate), ind = p.k === 'indicar', campo = ind ? 'indicacao' : 'defesa'; return <section className={p.feito ? 'papel apoio' : 'nota'} key={p.k} style={p.feito ? { padding: 14 } : undefined}>
      <div className="linha" style={{ gap: 0, flexWrap: 'nowrap' }}><b>{p.nome}</b>{ind && <Info k="multa_indicar" />}</div>
      {p.feito ? <p className="suave p">{p.feito === 'feita' ? ind ? 'Motorista indicado.' : 'Defesa enviada.' : 'Você decidiu não fazer.'} <button type="button" className="bt txt na-linha" onClick={() => void salva({ [campo]: null }, 'Prazo reaberto')}>Desfazer</button></p>
        : <><p>Até {dtAno(p.ate)}, {falta(n)}.{ind && !mot && ' Falta dizer quem dirigia.'}</p><div className="linha" style={{ marginTop: 10 }}><button type="button" className="bt" onClick={() => ind && !mot ? vai('editar') : void salva({ [campo]: 'feita' }, ind ? 'Motorista indicado' : 'Defesa enviada')}><Icone n={ind && !mot ? 'volante' : 'ok'} />{ind ? mot ? 'Já indiquei' : 'Escolher motorista' : 'Já enviei'}</button><button type="button" className="bt txt" onClick={() => void salva({ [campo]: 'dispensada' }, 'Anotado')}>{ind ? 'Não vou indicar' : 'Não vou me defender'}</button></div></>}
    </section> })}
    {!x.l && !m.cancelada_em && !m.lancamento_id && expedidaTarde(m) && <Tarde />}
    {m.cancelada_em ? <p className="suave">Cancelada em {dtAno(m.cancelada_em)}. Não entra nos totais. <button type="button" className="bt txt na-linha" onClick={() => void salva({ cancelada_em: null }, 'Multa reaberta')}>Desfazer</button></p>
      : x.l ? <div className="linha entre"><p>{x.situacao === 'pagar' ? `Vence em ${dtAno(x.l.vencimento!)}` : `Paga${x.l.pago_em ? ` em ${dtAno(x.l.pago_em)}` : ''}`}{x.l.forma && `, ${nomeFormaGasto(x.l.forma)!.toLowerCase()}`}.</p><button type="button" className="bt" onClick={() => vai('conta')}>Abrir a conta</button></div>
      : !m.lancamento_id && <button type="button" className="bt forte" onClick={() => vai('cobrar')}><Icone n="conta" />Chegou a cobrança</button>}
    <table><tbody><L n="Caminhão" t={deQuem(d, m)} /><L n="Quem dirigia" t={mot ?? 'Não informado'} /><L n="Dia" t={`${dtAno(m.data)}${m.hora ? `, ${m.hora.slice(0, 5)}` : ''}`} /><L n="Viagem" t={v && `${v.numero}: ${v.destino}`} /><L n="Local" t={m.local} /><L n="Tipo" t={TIPOS_MULTA.find(t => t[0] === m.tipo)![1]} /><L n="Órgão" t={m.orgao} /><L n="Número do auto" t={m.auto} /><L n="Valor sem desconto" t={!!x.l && m.valor != null && rs2(Number(m.valor))} /><L n="Notificação expedida em" t={m.expedida_em && dtAno(m.expedida_em)} /><L n="Observação" t={m.obs} /></tbody></table>
    <Notas doc={DOC} gasto={'multa:' + m.id} valor={0} />
    {erro && <p className="erro" role="alert">{erro}</p>}
    <div className="linha"><button type="button" className="bt" onClick={() => vai('editar')}>Corrigir</button>{!m.lancamento_id && !m.cancelada_em && <button type="button" className="bt txt" onClick={() => certeza === 'cancelar' ? void salva({ cancelada_em: h }, 'Multa cancelada') : setCerteza('cancelar')}>{certeza === 'cancelar' ? 'Confirmar: foi cancelada' : 'O órgão cancelou'}</button>}
      {!m.lancamento_id && <button type="button" className="bt txt" style={{ color: 'var(--ruim)' }} onClick={() => { if (certeza !== 'apagar') return setCerteza('apagar'); setErro(''); fazer(() => api.excluirMulta(m.id), 'Multa apagada').then(fechar, e => setErro(e.message)) }}>{certeza === 'apagar' ? 'Confirmar: apagar de vez' : 'Apagar'}</button>}</div>
    {m.lancamento_id && <p className="suave p">Para apagar ou cancelar a multa, apague antes a conta.</p>}
  </Janela>
}

const NOME: Record<SituacaoMulta, string> = { prazo: 'Com prazo aberto', cobranca: 'Esperando a cobrança', pagar: 'A pagar', paga: 'Paga', cancelada: 'Cancelada' }
const COR: Record<SituacaoMulta, string> = { prazo: 'perto', cobranca: '', pagar: 'avencer', paga: '', cancelada: '' }
/** No celular a situação não tem a bolinha: a cor vai no texto. */
const TINTA: Record<string, string> = { atrasado: 'var(--ruim)', perto: 'var(--aviso)' }
export function Multas() {
  const { d } = useApp(), h = hoje(), largo = useLargo(), [ps, setPs] = useSearchParams(), pedida = ps.get('m'), nova = ps.get('nova')
  const [ab, setAb] = useState<{ id: string; k: 'ficha' | 'editar' | 'cobrar' | 'conta' } | null>(null), [registra, setRegistra] = useState(false), [per, setPer] = useState(365), [sit, setSit] = useState(''), [veic, setVeic] = useState(''), [mot, setMot] = useState(''), [q, setQ] = useState('')
  useEffect(() => { if (!pedida && !nova) return; if (pedida) setAb({ id: pedida, k: 'ficha' }); else setRegistra(true); setPs({}, { replace: true }) }, [pedida, nova]) // eslint-disable-line
  const todas = useMemo(() => linhasDeMulta(d, h), [d, h]), desde = per ? maisDias(h, -per) : '0000-01-01', nome = (id: string | null) => d.motoristas.find(m => m.id === id)?.nome
  const peso = useMemo(() => pesoDasMultas(d, todas, desde), [d, todas, desde]), porCam = useMemo(() => d.caminhoes.map(c => ({ c, p: pesoDasMultas(d, todas, desde, c.id) })).filter(x => x.p.n).sort((a, b) => b.p.total - a.p.total), [d, todas, desde]), porMot = useMemo(() => multasPorMotorista(todas, desde), [todas, desde])
  // O que ainda pede alguma coisa aparece sempre, por mais antigo que seja
  const aberta = (x: LinhaMulta) => x.situacao !== 'paga' && x.situacao !== 'cancelada'
  const xs = todas.filter(x => (x.data >= desde || aberta(x)) && (!sit || (sit === 'abertas' ? aberta(x) : x.situacao === sit)) && (!veic || x.caminhao_id === veic) && (!mot || (mot === 'sem' ? !x.motorista_id : x.motorista_id === mot)) && semAcento([x.descricao, deQuem(d, x), nome(x.motorista_id), x.m?.auto, x.m?.orgao, x.m?.local].filter(Boolean).join(' ')).includes(semAcento(q)))
  const prazos = todas.flatMap(x => x.m && x.situacao === 'prazo' ? [proximoPrazo(x.m, h)!] : []).sort((a, b) => a.ate.localeCompare(b.ate)), pagar = todas.filter(x => x.situacao === 'pagar'), somaPagar = pagar.reduce((s, x) => s + (x.valor ?? 0), 0)
  const sobre = (x: LinhaMulta) => { const p = x.m && x.situacao === 'prazo' && proximoPrazo(x.m, h); return p ? `${p.nome} até ${dt(p.ate)}` : x.situacao === 'pagar' ? `${x.l!.vencimento! < h ? 'Venceu' : 'Vence'} em ${dt(x.l!.vencimento!)}` : NOME[x.situacao] }
  const cor = (x: LinhaMulta) => { const p = x.m && x.situacao === 'prazo' && proximoPrazo(x.m, h); return p ? dias(h, p.ate) <= 3 ? 'atrasado' : 'perto' : x.situacao === 'pagar' && x.l!.vencimento! < h ? 'atrasado' : COR[x.situacao] }
  const abrir = (x: LinhaMulta) => setAb(x.m ? { id: x.id, k: 'ficha' } : { id: x.id, k: 'conta' }), sel = ab && todas.find(x => x.id === ab.id), quantas = (n: number) => n === 1 ? '1 multa' : `${n} multas`, nomePer = per ? 'nos últimos 12 meses' : 'desde o início'
  const vazio = todas.length ? 'Nada com esse filtro.' : 'Nenhuma multa registrada. Quando chegar uma notificação, toque em Registrar multa.'
  const filtros = <div className={largo ? 'filtros' : 'filtros-cel'}><select aria-label="Período" value={per} onChange={e => setPer(Number(e.target.value))}><option value={365}>12 meses</option><option value={0}>Tudo</option></select>
    <select aria-label="Situação" value={sit} onChange={e => setSit(e.target.value)}><option value="">Todas as situações</option><option value="abertas">Em aberto</option>{(Object.keys(NOME) as SituacaoMulta[]).map(k => <option key={k} value={k}>{NOME[k]}</option>)}</select>
    <select aria-label="Caminhão" value={veic} onChange={e => setVeic(e.target.value)}><option value="">Todos os caminhões</option>{d.caminhoes.map(c => <option key={c.id} value={c.id}>{c.placa}</option>)}</select>
    <select aria-label="Motorista" value={mot} onChange={e => setMot(e.target.value)}><option value="">Todos os motoristas</option>{d.motoristas.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}<option value="sem">Sem motorista</option></select>
    <input type="search" aria-label="Buscar multa" placeholder="Buscar infração, placa, pessoa ou auto" value={q} onChange={e => setQ(e.target.value)} /></div>
  const totais = porCam.length > 0 && <div className="colunas">
    <section className="papel"><div className="linha" style={{ gap: 0 }}><h2>Por caminhão</h2><Info k="multa_peso" /></div><p className="suave p">Multas {nomePer}.</p>{porCam.map(({ c, p }) => <button className="fila via" key={c.id} onClick={() => setVeic(veic === c.id ? '' : c.id)} aria-pressed={veic === c.id}><div><h3>{c.placa}</h3><p className="suave p">{quantas(p.n)}{p.parte != null ? `, ${pct(p.parte)} do lucro` : p.semMultas < 0 ? ', sem lucro no período' : ''}</p></div><b className="num">{rs(p.total)}</b></button>)}</section>
    <section className="papel"><h2>Por motorista</h2><p className="suave p">Multas {nomePer}.</p>{porMot.map(p => <button className="fila via" key={p.motorista ?? 'sem'} onClick={() => setMot(mot === (p.motorista ?? 'sem') ? '' : p.motorista ?? 'sem')} aria-pressed={mot === (p.motorista ?? 'sem')}><div><h3>{nome(p.motorista) ?? 'Sem motorista'}</h3><p className="suave p">{quantas(p.n)}</p></div><b className="num">{rs(p.total)}</b></button>)}</section></div>
  return <><VoltaMais /><div className="linha entre"><div className="ti"><h1>Multas</h1><Info k="multas" /></div><button className="bt forte" onClick={() => setRegistra(true)}><Icone n="mais" />Registrar multa</button></div>
    {largo ? <><Indicadores i={[{ n: per ? 'Multas em 12 meses' : 'Todas as multas', v: rs(peso.total), s: quantas(peso.n) }, { n: 'Peso no lucro das viagens', v: peso.parte == null ? '–' : pct(peso.parte), s: peso.parte == null ? 'Sem lucro no período' : 'Do que sobraria sem multas', ruim: (peso.parte ?? 0) >= .05 }, { n: 'Com prazo aberto', v: prazos.length, s: prazos[0] ? `Próximo: ${dt(prazos[0].ate)}` : 'Nada a resolver', ruim: !!prazos[0] && dias(h, prazos[0].ate) <= 3 }, { n: 'A pagar', v: rs(somaPagar), s: quantas(pagar.length) }]} />
      <section className="quadro">{filtros}<Tabela key={[per, sit, veic, mot, q].join()} nome="Multas" xs={xs} id={x => x.id} abrir={abrir} vazio={vazio} cols={[
        { t: 'Dia', o: x => x.data, v: x => <span className="nq">{dtAno(x.data)}</span> }, { t: 'Infração', o: x => x.descricao, v: x => <><b>{x.descricao}</b>{x.m ? [x.m.orgao, x.m.local].filter(Boolean).length > 0 && <small>{[x.m.orgao, x.m.local].filter(Boolean).join(', ')}</small> : <small>Lançada só como gasto</small>}</> }, { t: 'Caminhão', o: x => deQuem(d, x), v: x => <span className="nq">{deQuem(d, x)}</span> }, { t: 'Quem dirigia', o: x => nome(x.motorista_id), v: x => nome(x.motorista_id) ?? '–' },
        { t: 'Situação', o: x => sobre(x), v: x => <span className={'sit ' + cor(x)}>{sobre(x)}</span> }, { t: 'Valor', dir: true, o: x => x.valor, v: x => <b>{x.valor == null ? '–' : rs2(x.valor)}</b> }]} /></section>{totais}</>
      : <><section className="topo"><p className="num grande">{rs(peso.total)}</p><p className="suave">{quantas(peso.n)} {nomePer}{peso.parte != null && peso.n > 0 && `, ${pct(peso.parte)} do lucro das viagens`}</p></section>{filtros}
        <section className="papel">{xs.map(x => <button className="fila via" key={x.id} onClick={() => abrir(x)}><div><h3>{x.descricao}</h3><p className="suave p">{[deQuem(d, x), dt(x.data), nome(x.motorista_id)].filter(Boolean).join(', ')}</p><p className="p" style={{ color: TINTA[cor(x)] }}>{sobre(x)}</p></div><b className="num dir" style={{ fontSize: 18 }}>{x.valor == null ? '–' : rs(x.valor)}</b></button>)}{!xs.length && <p className="suave">{vazio}</p>}</section>{totais}</>}
    {registra && <FormMulta fechar={() => setRegistra(false)} />}
    {ab && sel && (ab.k === 'conta' && sel.l ? <AbreGasto id={sel.l.id} fechar={() => setAb(sel.m ? { id: sel.id, k: 'ficha' } : null)} /> : sel.m && (ab.k === 'editar' ? <FormMulta m={sel.m} fechar={() => setAb({ id: sel.id, k: 'ficha' })} /> : ab.k === 'cobrar' ? <Cobranca m={sel.m} fechar={() => setAb({ id: sel.id, k: 'ficha' })} /> : <Ficha x={sel} m={sel.m} fechar={() => setAb(null)} vai={k => setAb({ id: sel.id, k })} />))}</>
}

import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Info } from '../ajuda'
import { hoje } from '../dados/api'
import { maisDias } from '../dominio/analise'
import { arredonda, somaMeses } from '../dominio/custos'
import { TODOS_TIPOS, nomeFormaGasto, nomeTipo } from '../dominio/gastos'
import { nomeMaquina } from '../dominio/maquinas'
import { notasDe } from '../dominio/nota'
import { semAcento } from '../dominio/oficina'
import { SEM_VEICULO, contaDe, deQuem, semVeiculo, todosGastos } from '../dominio/pagar'
import { branda, diesel, kmPainel, valorGasto } from '../dominio/plausivel'
import { FORMAS_GASTO, type Dados, type GastoObra, type Lancamento, type Maquina, type Oleo, type Pagador, type TipoLancamento } from '../dominio/tipos'
import { Campo, Falta, Icone, Janela, Num, Seg, dt, dtAno, escreve, junta, rs, rs2, useApp, useForm } from '../ui'
import { Indicadores, Tabela, useLargo } from '../web'
import { Movimento } from './deposito'
import { Gasto } from './gasto'
import { VoltaMais } from './mais'
import { CampoForma, EscolheNotas, Notas, enviaNota, exigeForma, type Pronta } from './notas'
import { EscolheOleos } from './oleo'

const rotulo = (m: Maquina) => `${nomeMaquina(m.tipo)} ${m.identificacao ?? m.modelo}`
const tiposDe = (maquina: boolean) => maquina ? TODOS_TIPOS.filter(t => t[0] !== 'pedagio') : TODOS_TIPOS
const obrasDa = (d: Dados, maquina: string) => d.obraItens.filter(i => i.maquina_id === maquina).flatMap(i => { const o = d.obras.find(x => x.id === i.obra_id); return o && o.status !== 'cancelada' ? [{ i, o }] : [] }).sort((a, b) => b.o.inicio.localeCompare(a.o.inicio))

/** O escritório lança qualquer gasto de um caminhão ou de uma máquina: já pago ou a pagar, em uma ou mais parcelas. */
export function NovoGasto({ fechar, veiculo = '', aPrazo = false }: { fechar(): void; /** 'c:id' ou 'm:id'. */ veiculo?: string; aPrazo?: boolean }) {
  const { d, api, fazer } = useApp(), f = useForm({ veiculo, tipo: '', valor: '', litros: '', km: '', descricao: '', data: hoje(), vence: '', vezes: '1', forma: '', dados: '', viagem: '', obra: '' }), [prazo, setPrazo] = useState(aPrazo), [cheio, setCheio] = useState(true), [quem, setQuem] = useState<Pagador>('empresa'), [ns, setNs] = useState<Pronta[]>([])
  const [qual, id] = [f.v.veiculo[0], f.v.veiculo.slice(2)], maq = qual === 'm', cam = d.caminhoes.find(c => c.id === id), comb = f.v.tipo === 'combustivel', varias = prazo && Number(f.v.vezes) > 1
  const viagens = useMemo(() => cam ? d.viagens.filter(v => v.caminhao_id === cam.id && v.status !== 'cancelada' && v.status !== 'planejada').sort((a, b) => b.data_saida.localeCompare(a.data_saida)).slice(0, 12) : [], [d, cam]), v = viagens.find(x => x.id === f.v.viagem), obras = maq ? obrasDa(d, id) : [], motorista = !!v && quem === 'motorista'
  return <Janela titulo="Lançar gasto" acao="Lançar gasto" fechar={fechar} alterado={ns.map(n => n.id).join() || undefined} enviar={async confira => {
    const x = junta({
      tipo: () => { if (!tiposDe(maq).some(t => t[0] === f.v.tipo)) throw new Falta('f-tipo', 'Escolha o tipo de gasto.'); return f.v.tipo as TipoLancamento },
      total: () => f.num('valor', 'Valor', .01), litros: () => comb ? f.num('litros', 'Litros', .1, 9999) : null,
      km: () => f.v.veiculo && f.v.km.trim() ? maq ? Math.round(f.num('km', 'Horímetro', 0, 999999) * 10) / 10 : Math.round(f.num('km', 'Km do painel', 1)) : null,
      desc: () => f.txt('descricao', 'Para quem ou o quê'),
      data: () => { if (!f.v.data || f.v.data > hoje()) throw new Falta('f-data', 'A data não pode ser no futuro.') },
      forma: () => exigeForma(f.v.forma), n: () => prazo && !motorista ? Math.round(f.num('vezes', 'Parcelas', 1, 24)) : 1,
      viagem: () => { if (motorista && d.acertos.some(a => a.viagem_id === v!.id)) throw new Falta('f-viagem', 'O acerto desta viagem já foi fechado.') },
      vence: () => { if (!prazo || motorista) return null; const q = f.txt('vence', 'Primeiro vencimento'); if (q < f.v.data) throw new Falta('f-vence', 'O vencimento não pode ser antes da compra.'); return q },
    }), { total, n } = x
    if (ns.length && !navigator.onLine) throw new Error('Para anexar a nota, é preciso ter internet.')
    const lida = ns.find(p => p.lida?.valor != null)?.lida
    confira(branda(() => [...(['seguro', 'ipva'].includes(x.tipo) ? [] : valorGasto(total, x.tipo)), ...(comb ? diesel(total, x.litros!, d.parametros.preco_diesel, cam?.tanque_litros) : []), ...(cam && x.km != null ? kmPainel(x.km, cam.km_atual) : []), ...(lida && Math.abs(lida.valor! - total) >= .01 ? [`A nota é de ${rs2(lida.valor!)} e o gasto, de ${rs2(total)}.`] : [])]))
    const parte = Math.floor(total / n * 100) / 100, dados = n === 1 || f.v.forma === 'pix' || f.v.forma === 'transferencia' ? f.v.dados.trim() || null : null, ids = Array.from({ length: n }, () => crypto.randomUUID()); let falhou = false
    await fazer(async () => {
      for (const [i, novo] of ids.entries()) {
        const valor = i ? parte : arredonda(total - parte * (n - 1)), comum = { id: novo, data: f.v.data, valor, litros: i ? null : x.litros, descricao: (n > 1 ? `${x.desc} (${i + 1} de ${n})` : x.desc).slice(0, 200), comprovante: null, pago_por: motorista ? 'motorista' as const : 'empresa' as const, vencimento: x.vence && somaMeses(x.vence, i), forma: x.forma, dados_pagamento: dados }
        // Diesel em parcelas: os litros são da primeira; as outras entram como "outros", para não contar litros duas vezes
        const tipo = comb && i ? 'outros' : x.tipo
        if (maq) await api.salvarGastoObra({ ...comum, tipo: tipo as GastoObra['tipo'], motorista_id: null, horimetro: i ? null : x.km, ...(f.v.obra ? { obra_maquina_id: f.v.obra, maquina_id: null } : { obra_maquina_id: null, maquina_id: id }) })
        else await api.lancar({ ...comum, tipo, caminhao_id: id || null, motorista_id: v?.motorista_id ?? null, viagem_id: v?.id ?? null, km: i ? null : x.km, tanque_cheio: qual === 'c' && comb && !i && cheio }, null)
      }
      // O gasto já está salvo: se a nota não subir, a pessoa anexa depois, sem lançar de novo
      try { for (const p of ns) await enviaNota(api, (maq ? 'obra:' : '') + ids[0], p) } catch { falhou = true }
    }, n > 1 ? `${n} parcelas lançadas` : prazo ? 'Conta lançada' : 'Gasto lançado')
    if (falhou) await fazer(() => Promise.reject(new Error('O gasto foi lançado, mas a nota não subiu. Abra o gasto e anexe de novo.'))).catch(() => {})
  }}>
    <EscolheNotas v={ns} muda={setNs} leu={l => f.setV(a => ({ ...a, valor: a.valor || escreve(l.valor), descricao: a.descricao || (l.emitente ?? '').slice(0, 80) }))} />
    <div className="duas"><Campo r="Caminhão ou máquina"><select {...f.liga('veiculo')} onChange={e => { const w = e.target.value; f.setV(a => ({ ...a, veiculo: w, viagem: '', obra: '', tipo: w[0] === 'm' && a.tipo === 'pedagio' ? '' : a.tipo })) }}><option value="">Escolha</option><optgroup label="Caminhões">{d.caminhoes.filter(c => c.ativo).map(c => <option key={c.id} value={'c:' + c.id}>{c.placa} {c.modelo}</option>)}</optgroup>{d.maquinas.some(m => m.ativo) && <optgroup label="Máquinas">{d.maquinas.filter(m => m.ativo).map(m => <option key={m.id} value={'m:' + m.id}>{rotulo(m)}</option>)}</optgroup>}</select></Campo>
      <Campo obr r="Tipo de gasto"><select {...f.liga('tipo')}><option value="">Escolha</option>{tiposDe(maq).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo></div>
    {(f.v.tipo === 'seguro' || f.v.tipo === 'ipva') && <p className="suave p">Entra nas contas e na previsão. No custo por viagem, continua valendo o valor anual do cadastro do veículo.</p>}
    {f.v.tipo === 'multa' && !maq && <p className="nota">Aqui entra só a conta. Para acompanhar os prazos e o motorista, registre em <Link to="/multas?nova=1">Multas</Link>.</p>}
    <Campo obr r="Para quem ou o quê"><input {...f.liga('descricao')} placeholder="Ex.: Pneus Sul, 4 pneus" maxLength={80} /></Campo>
    <div className="duas"><Campo obr r={varias ? 'Valor total' : 'Valor'}><Num {...f.liga('valor')} rs /></Campo><Campo obr r="Data da compra"><input type="date" max={hoje()} {...f.liga('data')} /></Campo>{comb && <Campo obr r="Litros"><Num {...f.liga('litros')} /></Campo>}{f.v.veiculo && <Campo r={maq ? 'Horímetro (opcional)' : 'Km do painel (opcional)'}><Num {...f.liga('km')} /></Campo>}</div>
    {comb && qual === 'c' && <label className="check">Completou o tanque<input type="checkbox" checked={cheio} onChange={e => setCheio(e.target.checked)} /></label>}
    {viagens.length > 0 && <Campo r="Viagem (opcional)" dica="Ligado a uma viagem, o gasto entra no custo dela."><select {...f.liga('viagem')}><option value="">Nenhuma</option>{viagens.map(y => <option key={y.id} value={y.id}>{y.numero}: {y.destino}, saiu {dt(y.data_saida)}</option>)}</select></Campo>}
    {obras.length > 0 && <Campo r="Obra (opcional)"><select {...f.liga('obra')}><option value="">Nenhuma</option>{obras.map(({ i, o }) => <option key={i.id} value={i.id}>{o.nome}</option>)}</select></Campo>}
    {v && <div className="pilha" style={{ gap: 6 }}><span className="rot">Quem pagou</span><Seg<Pagador> rotulo="Quem pagou" v={quem} muda={setQuem} itens={[['empresa', 'A empresa'], ['motorista', 'O motorista']]} />{motorista && <small className="suave">Volta para o motorista no acerto da viagem.</small>}</div>}
    {!motorista && <div className="pilha" style={{ gap: 6 }}><span className="rot">Pagamento</span><Seg<string> rotulo="Pagamento" v={prazo ? 'prazo' : 'pago'} muda={k => setPrazo(k === 'prazo')} itens={[['pago', 'Já foi pago'], ['prazo', 'A pagar']]} /></div>}
    {prazo && !motorista && <div className="duas"><Campo obr r="Em quantas parcelas"><Num {...f.liga('vezes')} /></Campo><Campo obr r={varias ? 'Primeiro vencimento' : 'Vencimento'} dica={varias ? 'As outras vencem no mesmo dia dos meses seguintes.' : null}><input type="date" {...f.liga('vence')} /></Campo></div>}
    <CampoForma forma={f.liga('forma')} dados={(prazo || f.v.forma === 'cheque') && !motorista && !(varias && (f.v.forma === 'boleto' || f.v.forma === 'cheque')) ? f.liga('dados') : undefined} />
    {varias && (f.v.forma === 'boleto' || f.v.forma === 'cheque') && <p className="suave p">Para guardar o número de cada {f.v.forma}, abra a parcela depois de lançar.</p>}
    {varias && ns.length > 0 && <p className="suave p">A nota fica anexada à primeira parcela.</p>}
  </Janela>
}

/** Gasto de máquina, com ou sem obra: o administrador vê e corrige tudo. */
export function GastoMaquina({ g, fechar }: { g: GastoObra; fechar(): void }) {
  const { d, api, fazer } = useApp(), l = contaDe(d, 'obra:' + g.id), f = useForm({ tipo: g.tipo, valor: escreve(g.valor), litros: escreve(g.litros), hori: escreve(g.horimetro), descricao: g.descricao ?? '', data: g.data, vence: g.vencimento ?? '', forma: g.forma ?? '', dados: g.dados_pagamento ?? '' }), [quem, setQuem] = useState<Pagador>(g.pago_por), [oleos, setOleos] = useState<Oleo[]>(g.oleos ?? []), [foto, setFoto] = useState<string | null>(null), [certeza, setCerteza] = useState(false), [erro, setErro] = useState('')
  const comb = f.v.tipo === 'combustivel', obra = d.obras.find(o => o.id === d.obraItens.find(i => i.id === g.obra_maquina_id)?.obra_id), operador = d.motoristas.find(m => m.id === g.motorista_id)
  useEffect(() => { if (g.comprovante) void api.linkComprovante(g.comprovante).then(setFoto, () => {}) }, [g.comprovante, api])
  return <Janela titulo={nomeTipo(g.tipo)} fechar={fechar} acao="Salvar correção" enviar={async confira => {
    const x = junta({
      valor: () => comb && !f.v.valor.trim() ? 0 : f.num('valor', 'Valor', comb ? 0 : .01), litros: () => comb ? f.num('litros', 'Litros', .1, 9999) : null, hori: () => f.v.hori.trim() ? f.num('hori', 'Horímetro', 0, 999999) : null,
      oleos: () => { if (g.oleos?.length && f.v.tipo === 'mecanica' && !oleos.length) throw new Falta('f-oleos', 'Marque qual óleo foi trocado.') },
      data: () => { if (!f.v.data || f.v.data > hoje()) throw new Falta('f-data', 'Confira a data.') },
      vence: () => { if (quem === 'empresa' && f.v.vence && f.v.vence < f.v.data) throw new Falta('f-vence', 'O vencimento não pode ser antes da compra.'); return quem === 'empresa' && f.v.vence || null }, forma: () => exigeForma(f.v.forma),
    })
    if (x.valor !== Number(g.valor) && x.valor) confira(branda(() => valorGasto(x.valor, f.v.tipo)))
    await fazer(() => api.salvarGastoObra({ ...g, tipo: f.v.tipo as GastoObra['tipo'], valor: x.valor, litros: x.litros, horimetro: x.hori, descricao: f.v.descricao.trim() || null, data: f.v.data, pago_por: quem, vencimento: x.vence, pago_em: x.vence ? g.pago_em ?? null : null, forma: x.forma, dados_pagamento: f.v.dados.trim() || null, oleos: f.v.tipo === 'mecanica' && oleos.length ? oleos : null }), 'Gasto corrigido')
  }}>
    <p className="suave">{[l && deQuem(d, l), obra?.nome, operador?.nome, dt(g.data)].filter(Boolean).join(', ')}</p>
    {foto && <a href={foto} target="_blank" rel="noreferrer"><img src={foto} alt="Comprovante" style={{ width: '100%', maxHeight: 320, objectFit: 'contain', borderRadius: 12, background: 'var(--chao)' }} /></a>}
    <Notas gasto={'obra:' + g.id} valor={Number(g.valor)} parcela={!!g.vencimento} />
    <div className="duas"><Campo obr r="Tipo de gasto"><select {...f.liga('tipo')}>{tiposDe(true).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo><Campo obr={!comb} r={comb ? 'Valor (vazio se o diesel é do cliente)' : 'Valor'}><Num {...f.liga('valor')} rs /></Campo>{comb && <Campo obr r="Litros"><Num {...f.liga('litros')} /></Campo>}<Campo r="Horímetro (opcional)"><Num {...f.liga('hori')} /></Campo><Campo obr r="Data"><input type="date" max={hoje()} {...f.liga('data')} /></Campo></div>
    {!!g.oleos?.length && f.v.tipo === 'mecanica' && <EscolheOleos v={oleos} muda={setOleos} />}
    <Campo r="Descrição (opcional)"><input {...f.liga('descricao')} maxLength={200} /></Campo>
    {g.motorista_id && <Seg<Pagador> rotulo="Quem pagou" v={quem} muda={setQuem} itens={[['motorista', 'Operador pagou'], ['empresa', 'A empresa']]} />}
    {quem === 'empresa' && <Campo r="Vencimento, se for a prazo"><input type="date" {...f.liga('vence')} /></Campo>}
    <CampoForma forma={f.liga('forma')} dados={f.liga('dados')} />
    {erro && <p className="erro" role="alert">{erro}</p>}
    <div><button type="button" className="bt txt" style={{ color: 'var(--ruim)' }} onClick={() => { if (!certeza) return setCerteza(true); setErro(''); fazer(() => api.excluirGastoObra(g.id), 'Gasto apagado').then(fechar, e => setErro(e.message)) }}>{certeza ? 'Confirmar: apagar de vez' : 'Apagar este gasto'}</button></div>
  </Janela>
}

/** Abre qualquer gasto pelo id das telas: do caminhão, de máquina ou compra de diesel. */
export function AbreGasto({ id, fechar }: { id: string; fechar(): void }) {
  const { d } = useApp(), g = id.startsWith('obra:') && d.obraGastos.find(x => 'obra:' + x.id === id), m = id.startsWith('compra:') && d.movimentos.find(x => 'compra:' + x.id === id), l = d.lancamentos.find(x => x.id === id)
  return g ? <GastoMaquina g={g} fechar={fechar} /> : m ? <Movimento m={m} fechar={fechar} /> : l ? <Gasto l={l} fechar={fechar} /> : null
}

/** Tudo o que já foi lançado, por qualquer pessoa: achar, corrigir, completar e anexar a nota. */
export function Custos() {
  const { d } = useApp(), h = hoje(), largo = useLargo(), [ps, setPs] = useSearchParams(), pedido = ps.get('g'), [ab, setAb] = useState<string | null>(null), [novo, setNovo] = useState(false), [q, setQ] = useState(''), [veic, setVeic] = useState(''), [tipo, setTipo] = useState(''), [forma, setForma] = useState(''), [dias, setDias] = useState(90), [falta, setFalta] = useState(''), [quantos, setQuantos] = useState(40)
  useEffect(() => { if (!pedido) return; setAb(pedido); setPs({}, { replace: true }) }, [pedido]) // eslint-disable-line
  const todos = useMemo(() => todosGastos(d), [d]), comNota = useMemo(() => new Set(d.notas.map(n => n.obra_gasto_id ? 'obra:' + n.obra_gasto_id : n.movimento_id ? 'compra:' + n.movimento_id : n.lancamento_id!)), [d.notas]), nome = (id: string | null) => d.motoristas.find(m => m.id === id)?.nome
  const xs = todos.filter(l => (!dias || l.data >= maisDias(h, -dias)) && (!veic || (veic === 'sem' ? semVeiculo(l) : (veic[0] === 'c' ? l.caminhao_id : l.maquina_id) === veic.slice(2))) && (!tipo || l.tipo === tipo) && (!forma || (forma === 'sem' ? !l.forma : l.forma === forma)) && (!falta || (falta === 'com') === comNota.has(l.id)) && semAcento([l.descricao, deQuem(d, l), nomeTipo(l.tipo), nome(l.motorista_id), l.valor.toFixed(2).replace('.', ','), ...notasDe(d.notas, l.id).map(n => n.numero)].filter(Boolean).join(' ')).includes(semAcento(q)))
  const total = (ls: Lancamento[]) => ls.reduce((s, l) => s + Number(l.valor), 0), soltos = xs.filter(semVeiculo), ligados = xs.filter(l => !semVeiculo(l))
  const soma = total(xs), semForma = xs.filter(l => !l.forma).length, semNota = xs.filter(l => !comNota.has(l.id)).length, muda = (f: () => void) => { setQuantos(40); f() }
  const pagamento = (l: Lancamento) => l.forma ? nomeFormaGasto(l.forma)! : 'Falta a forma', sit = (l: Lancamento) => l.pago_por === 'motorista' ? 'Motorista pagou' : !l.vencimento || l.pago_em ? 'Pago' : l.vencimento < h ? `Venceu em ${dt(l.vencimento)}` : `Vence em ${dt(l.vencimento)}`
  const filtros = <div className={largo ? 'filtros' : 'filtros-cel'}><select aria-label="Período" value={dias} onChange={e => muda(() => setDias(Number(e.target.value)))}><option value={30}>30 dias</option><option value={90}>90 dias</option><option value={365}>12 meses</option><option value={0}>Tudo</option></select>
    <select aria-label="Veículo" value={veic} onChange={e => muda(() => setVeic(e.target.value))}><option value="">Todos os veículos</option><option value="sem">{SEM_VEICULO}</option>{d.caminhoes.map(c => <option key={c.id} value={'c:' + c.id}>{c.placa}</option>)}{d.maquinas.map(m => <option key={m.id} value={'m:' + m.id}>{rotulo(m)}</option>)}</select>
    <select aria-label="Tipo" value={tipo} onChange={e => muda(() => setTipo(e.target.value))}><option value="">Todos os tipos</option>{TODOS_TIPOS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
    <select aria-label="Forma de pagamento" value={forma} onChange={e => muda(() => setForma(e.target.value))}><option value="">Todas as formas</option>{FORMAS_GASTO.map(([k, n]) => <option key={k} value={k}>{n}</option>)}<option value="sem">Falta a forma</option></select>
    <select aria-label="Nota fiscal" value={falta} onChange={e => muda(() => setFalta(e.target.value))}><option value="">Com e sem nota</option><option value="sem">Sem nota</option><option value="com">Com nota</option></select>
    <input type="search" aria-label="Buscar gasto" placeholder="Buscar descrição, placa, pessoa ou nota" value={q} onChange={e => muda(() => setQ(e.target.value))} /></div>
  const vazio = soltos.length ? 'Os gastos deste filtro estão no quadro sem caminhão ou máquina.' : todos.length ? 'Nada com esse filtro.' : 'Nenhum gasto lançado ainda.'
  const Linha = ({ l, titulo }: { l: Lancamento; titulo: string }) => <button className="fila via" onClick={() => setAb(l.id)}><div><h3>{titulo}</h3><p className="suave p">{[dt(l.data), l.descricao, l.forma && pagamento(l).toLowerCase(), comNota.has(l.id) && 'com nota'].filter(Boolean).join(', ')}</p>{!l.forma && <p className="p" style={{ color: 'var(--aviso)' }}>Falta a forma de pagamento</p>}</div><b className="num dir" style={{ fontSize: 18 }}>{rs(l.valor)}</b></button>
  const quadroSoltos = soltos.length > 0 && <section className="papel soltos"><div className="grupo-t"><h3>{SEM_VEICULO}</h3><span className="num suave">{rs(total(soltos))}</span></div><p className="suave p">{soltos.length === 1 ? '1 gasto fica' : `${soltos.length} gastos ficam`} fora do custo de cada caminhão e máquina. Abra para ligar.</p>{soltos.map(l => <Linha key={l.id} l={l} titulo={nomeTipo(l.tipo)} />)}</section>
  return <><VoltaMais /><div className="linha entre"><div className="ti"><h1>Gastos</h1><Info k="gastos" /></div><button className="bt forte" onClick={() => setNovo(true)}><Icone n="mais" />Lançar gasto</button></div>
    {largo ? <><Indicadores i={[{ n: 'Total', v: rs(soma), s: xs.length === 1 ? '1 gasto' : `${xs.length} gastos` }, { n: 'Sem nota fiscal', v: semNota }, { n: 'Sem forma de pagamento', v: semForma, s: semForma ? 'Abra para completar' : 'Tudo certo', ruim: semForma > 0 }]} />{quadroSoltos}
      <section className="quadro">{filtros}<Tabela key={[q, veic, tipo, forma, dias, falta].join()} nome="Gastos lançados" xs={ligados} id={l => l.id} abrir={l => setAb(l.id)} vazio={vazio} cols={[
        { t: 'Data', o: l => l.data, v: l => <span className="nq">{dtAno(l.data)}</span> }, { t: 'Gasto', o: l => nomeTipo(l.tipo), v: l => <><b>{nomeTipo(l.tipo)}</b>{l.descricao && <small>{l.descricao}</small>}</> }, { t: 'Veículo', o: l => deQuem(d, l), v: l => <span className="nq">{deQuem(d, l)}</span> }, { t: 'Quem lançou', o: l => nome(l.motorista_id), v: l => nome(l.motorista_id) ?? 'Escritório' },
        { t: 'Forma', o: l => pagamento(l), v: l => l.forma ? pagamento(l) : <span className="sit perto">Falta a forma</span> }, { t: 'Situação', o: l => sit(l), v: l => <span className={'sit ' + (l.vencimento && !l.pago_em ? l.vencimento < h ? 'atrasado' : 'avencer' : '')}>{sit(l)}</span> }, { t: 'Nota', o: l => +comNota.has(l.id), v: l => comNota.has(l.id) ? 'Anexada' : '–' }, { t: 'Valor', dir: true, o: l => l.valor, v: l => <b>{rs2(l.valor)}</b> }]} /></section></>
      : <>{filtros}{quadroSoltos}<section className="papel"><div className="grupo-t"><h3>{ligados.length === 1 ? '1 gasto' : `${ligados.length} gastos`}</h3><span className="num suave">{rs(total(ligados))}</span></div>{ligados.slice(0, quantos).map(l => <Linha key={l.id} l={l} titulo={`${nomeTipo(l.tipo)}, ${deQuem(d, l)}`} />)}{!ligados.length && <p className="suave">{vazio}</p>}{ligados.length > quantos && <button className="bt" style={{ marginTop: 12 }} onClick={() => setQuantos(quantos + 40)}>Mostrar mais</button>}</section></>}
    {ab && <AbreGasto id={ab} fechar={() => setAb(null)} />}{novo && <NovoGasto fechar={() => setNovo(false)} />}</>
}

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Info, T } from '../ajuda'
import { FOLGA_BOMBA, PRODUTO, custoLitro, divergencias, leituras, nomeDeposito, situacaoDeposito, type SituacaoDeposito } from '../dominio/deposito'
import type { Caminhao, CompraDiesel, Deposito, Maquina, MovimentoDeposito } from '../dominio/tipos'
import { reduzir } from '../foto'
import { rotuloMaq } from '../maquina'
import { branda, cabe, horimetro, kmPainel } from '../dominio/plausivel'
import { Campo, Icone, Janela, junta, Falta, Num, Seg, escreve, ler, nu, rs, rs2, useApp, useForm } from '../ui'
import { Tabela, useLargo } from '../web'
import { CampoForma, EscolheNotas, Notas, enviaNota, exigeForma, type Pronta } from './notas'
import { nomeDe } from './viagens'

const agora = () => { const x = new Date(); return new Date(x.getTime() - x.getTimezoneOffset() * 6e4).toISOString().slice(0, 16) }
const local = (em: string) => { const x = new Date(em); return new Date(x.getTime() - x.getTimezoneOffset() * 6e4).toISOString().slice(0, 16) }
const quando = (em: string) => new Date(em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const uma = (n: number) => Math.round(n * 10) / 10
const vazio = (deposito_id: string, tipo: MovimentoDeposito['tipo']): MovimentoDeposito => ({ id: crypto.randomUUID(), deposito_id, tipo, em: '', litros: 0, caminhao_id: null, maquina_id: null, motorista_id: null, km: null, horimetro: null, tanque_cheio: false, bomba: null, foto: null })

/** Abastecer no tanque da empresa. Quem abastece não vê saldo nem a leitura anterior: o número vem da bomba, não da memória. */
export function AbastecerDeposito({ cams, maqs, fechar, deposito }: { cams: Caminhao[]; maqs: Maquina[]; fechar(): void; deposito?: string }) {
  const { d, s, api, fazer } = useApp(), mot = s.papel === 'motorista', ds = d.depositos.filter(x => x.ativo), [dep, setDep] = useState(deposito ?? (ds.length === 1 ? ds[0].id : '')), [vei, setVei] = useState(cams[0] ? 'c' + cams[0].id : maqs[0] ? 'q' + maqs[0].id : ''), [cheio, setCheio] = useState(true), [foto, setFoto] = useState<File | null>(null)
  const f = useForm({ litros: '', bomba: '', km: '', hori: '', em: agora(), quem: '' }), c = cams.find(x => 'c' + x.id === vei), m = maqs.find(x => 'q' + x.id === vei), previa = useMemo(() => foto ? URL.createObjectURL(foto) : '', [foto])
  if (!ds.length || !vei) return <Janela titulo="Depósito da empresa" fechar={fechar}><p>{ds.length ? 'Nenhum veículo está com você agora. Fale com o escritório.' : 'Nenhum depósito ativo. Fale com o escritório.'}</p></Janela>
  return <Janela titulo="Depósito da empresa" acao="Registrar abastecimento" fechar={fechar} enviar={async confira => {
    if (!dep) throw new Error('Escolha o depósito.')
    const em = new Date(f.v.em), { litros, bomba, km, hori } = junta({
      em: () => { if (isNaN(+em) || +em > Date.now() + 6e5) throw new Falta('f-em', 'Confira a data e a hora.') },
      litros: () => f.num('litros', 'Litros', .1, 3000), bomba: () => uma(f.num('bomba', 'Número embaixo da bomba', 0, 99999999)),
      km: () => c ? Math.round(f.num('km', 'Km do painel', 1)) : null, hori: () => f.v.hori.trim() ? uma(f.num('hori', 'Horímetro', 0, 999999)) : null,
    })
    const conta = () => [...(c ? [...kmPainel(km!, c.km_atual), ...cabe(litros, c.tanque_litros)] : []), ...(hori != null && m ? horimetro(hori, Number(m.horimetro), 500) : [])]
    confira(mot ? conta() : branda(conta))
    // Viagem e obra só para aparecer no aparelho até subir: quem decide é o servidor
    const base = { ...vazio(dep, 'saida'), viagem_id: c ? d.viagens.find(v => v.caminhao_id === c.id && v.status === 'em_andamento')?.id ?? null : null, obra_maquina_id: m ? d.obraItens.find(i => i.maquina_id === m.id && d.obras.some(o => o.id === i.obra_id && o.status === 'em_andamento'))?.id ?? null : null }, b = foto ? await reduzir(foto) : null
    await fazer(() => api.abastecerDeposito({ ...base, em: em.toISOString(), litros, bomba, km, horimetro: hori, caminhao_id: c?.id ?? null, maquina_id: m?.id ?? null, motorista_id: mot ? s.motorista_id : f.v.quem || null, tanque_cheio: !!c && cheio, foto: foto ? `${s.motorista_id ?? 'escritorio'}/${base.id}.jpg` : null }, b), 'Abastecimento registrado')
  }}>
    <div className="pilha" style={{ gap: 6 }}><span className="rot">Qual depósito</span><Seg<string> rotulo="Qual depósito" v={dep} muda={setDep} itens={ds.map(x => [x.id, nomeDeposito(x)])} /></div>
    {cams.length + maqs.length > 1 ? <Campo obr r="Veículo"><select value={vei} onChange={e => setVei(e.target.value)}>{cams.map(x => <option key={x.id} value={'c' + x.id}>{x.placa} {x.modelo}</option>)}{maqs.map(x => <option key={x.id} value={'q' + x.id}>{rotuloMaq(x)}</option>)}</select></Campo> : <p><b>{c ? `${c.placa} ${c.modelo}` : rotuloMaq(m)}</b></p>}
    <div className="duas"><Campo obr r="Litros"><Num {...f.liga('litros')} /></Campo><Campo obr r="Número embaixo da bomba" i={<Info k="bomba" />} dica="Leia depois de abastecer. Ele nunca volta a zero."><Num {...f.liga('bomba')} /></Campo></div>
    <div className="duas">{c && <Campo obr r="Km do painel" dica={`Último registro: ${nu(c.km_atual)} km`}><Num {...f.liga('km')} /></Campo>}<Campo r={c ? 'Horímetro (se funciona)' : 'Horímetro (opcional)'}><Num {...f.liga('hori')} /></Campo></div>
    <Campo obr r="Data e hora"><input type="datetime-local" max={agora()} {...f.liga('em')} /></Campo>
    {c && <label className="check">Completei o tanque<input type="checkbox" checked={cheio} onChange={e => setCheio(e.target.checked)} /></label>}
    {!mot && <Campo r="Quem abasteceu (opcional)"><select {...f.liga('quem')}><option value="">Não informado</option>{d.motoristas.filter(x => x.ativo).map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></Campo>}
    {mot && <label className="foto">{previa ? <img src={previa} alt="" /> : <Icone n="camera" />}<span>{foto ? 'Foto anexada. Trocar foto' : 'Fotografar o número da bomba (opcional)'}</span><input type="file" accept="image/*" onChange={e => setFoto(e.target.files?.[0] ?? null)} /></label>}
    <p className="suave p">Não precisa informar valor: o diesel é da empresa.</p>
  </Janela>
}

/** Diesel comprado que chegou ao tanque. O valor é só do administrador. */
function Entrada({ x, fechar }: { x: Deposito; fechar(): void }) {
  const { d, s, api, fazer } = useApp(), adm = s.papel === 'admin', f = useForm({ litros: '', em: agora(), fornecedor: '', nota: '', valor: '', vence: '', forma: '', dados: '' }), [ns, setNs] = useState<Pronta[]>([]), sit = situacaoDeposito(d, x), n = ler(f.v.litros), pr = ler(f.v.valor) / n
  return <Janela titulo={`Chegou diesel: ${nomeDeposito(x)}`} acao="Registrar entrada" fechar={fechar} enviar={async () => {
    const em = new Date(f.v.em)
    const v = junta({
      em: () => { if (isNaN(+em) || +em > Date.now() + 6e5) throw new Falta('f-em', 'Confira a data e a hora.') },
      litros: () => f.num('litros', 'Litros', 1, 100000), valor: () => adm && (f.v.valor.trim() || ns.length) ? f.num('valor', 'Valor da compra', .01) : null, forma: () => adm && f.v.valor.trim() ? exigeForma(f.v.forma) : null,
    })
    if (ns.length && !navigator.onLine) throw new Error('Para anexar a nota, é preciso ter internet.')
    const m: MovimentoDeposito = { ...vazio(x.id, 'entrada'), em: em.toISOString(), litros: v.litros, fornecedor: f.v.fornecedor.trim() || null, nota: f.v.nota.trim() || null }
    const compra: CompraDiesel | null = v.valor != null ? { movimento_id: m.id, valor: v.valor, vencimento: f.v.vence || null, pago_em: null, forma: v.forma, dados_pagamento: f.v.dados.trim() || null } : null; let falhou = false
    await fazer(async () => { await api.receberDiesel(m, compra); try { for (const p of ns) await enviaNota(api, 'compra:' + m.id, p) } catch { falhou = true } }, 'Entrada registrada')
    if (falhou) await fazer(() => Promise.reject(new Error('A entrada foi registrada, mas a nota não subiu. Abra o registro e anexe de novo.'))).catch(() => {})
  }}>
    <div className="duas"><Campo obr r="Litros recebidos" dica={sit.cabe != null && n > sit.cabe + 1 ? <b>Pela conta, só cabem {nu(sit.cabe)} litros. Confira.</b> : sit.cabe != null ? `Cabem ${nu(sit.cabe)} litros.` : null}><Num {...f.liga('litros')} auto /></Campo><Campo obr r="Data e hora"><input type="datetime-local" max={agora()} {...f.liga('em')} /></Campo><Campo r="Fornecedor (opcional)"><input {...f.liga('fornecedor')} maxLength={80} /></Campo><Campo r="Número da nota (opcional)"><input {...f.liga('nota')} maxLength={60} /></Campo></div>
    {adm && <EscolheNotas v={ns} muda={setNs} leu={l => f.setV(a => ({ ...a, valor: a.valor || escreve(l.valor), nota: a.nota || (l.numero ?? ''), fornecedor: a.fornecedor || (l.emitente ?? '').slice(0, 80) }))} />}
    {adm ? <><div className="duas"><Campo obr={ns.length > 0} r="Valor da compra" dica={pr > 0 && isFinite(pr) ? `${rs2(pr)} por litro` : 'Sem ele, o custo do litro usa a última compra.'}><Num {...f.liga('valor')} rs /></Campo><Campo r="Vencimento, se for a prazo"><input type="date" {...f.liga('vence')} /></Campo></div>{f.v.valor.trim() && <CampoForma forma={f.liga('forma')} dados={f.liga('dados')} />}</> : <p className="suave p">O valor da compra é informado pelo administrador, que recebe um aviso.</p>}
  </Janela>
}

/** Cadastro, estoque mínimo e ponto de partida da conta. Só o administrador. */
function Configurar({ x, fechar }: { x?: Deposito; fechar(): void }) {
  const { api, fazer } = useApp(), f = useForm({ nome: x?.nome ?? '', cap: escreve(x?.capacidade), min: escreve(x?.minimo_litros ?? 1000), saldo: escreve(x?.saldo_inicial), bomba: escreve(x?.bomba_inicial), em: x?.saldo_em ? local(x.saldo_em) : agora() }), [produto, setProduto] = useState<Deposito['produto']>(x?.produto ?? 's10'), [ativo, setAtivo] = useState(x?.ativo ?? true)
  return <Janela titulo={x ? `Configurar ${x.nome}` : 'Novo depósito'} fechar={fechar} enviar={async () => {
    const em = new Date(f.v.em), medido = !!f.v.saldo.trim(), v = junta({
      nome: () => f.txt('nome', 'Nome'), cap: () => f.opc('cap', 'Capacidade'), min: () => f.num('min', 'Avisar quando chegar a', 0, 999999),
      saldo: () => medido ? f.num('saldo', 'Litros no tanque', 0, 999999) : null, bomba: () => medido && f.v.bomba.trim() ? f.num('bomba', 'Número da bomba', 0, 99999999) : null,
      em: () => { if (medido && (isNaN(+em) || +em > Date.now() + 6e5)) throw new Falta('f-em', 'Confira a data da medição.') },
    })
    await fazer(() => api.salvarDeposito({ id: x?.id ?? crypto.randomUUID(), nome: v.nome.slice(0, 60), produto, capacidade: v.cap, minimo_litros: v.min, saldo_inicial: v.saldo, bomba_inicial: v.bomba, saldo_em: v.saldo != null ? em.toISOString() : null, ativo }), 'Depósito salvo')
  }}>
    <div className="duas"><Campo obr r="Nome"><input {...f.liga('nome')} maxLength={60} /></Campo><Campo r="Quantos litros cabem"><Num {...f.liga('cap')} /></Campo></div>
    <div className="pilha" style={{ gap: 6 }}><span className="rot">Diesel</span><Seg<Deposito['produto']> rotulo="Diesel" v={produto} muda={setProduto} itens={[['s10', 'S10'], ['s500', 'S500']]} /></div>
    <Campo obr r="Avisar para comprar quando chegar a (litros)" dica="O app também avisa quando faltarem 5 dias ou menos para chegar a esse mínimo."><Num {...f.liga('min')} /></Campo>
    <h3>Ponto de partida</h3><p className="suave p">Meça o tanque e leia o número da bomba no mesmo momento. O saldo conta a partir daí.</p>
    <div className="duas"><Campo obr r="Litros no tanque"><Num {...f.liga('saldo')} /></Campo><Campo r="Número embaixo da bomba" i={<Info k="bomba" />}><Num {...f.liga('bomba')} /></Campo></div><Campo obr r="Quando foi medido"><input type="datetime-local" max={agora()} {...f.liga('em')} /></Campo>
    <label className="check">Em uso<input type="checkbox" checked={ativo} onChange={e => setAtivo(e.target.checked)} /></label>
  </Janela>
}

/** Mediu o tanque e deu diferente da conta: registra a diferença, com o motivo. */
function Ajuste({ x, fechar }: { x: Deposito; fechar(): void }) {
  const { d, api, fazer } = useApp(), saldo = situacaoDeposito(d, x).saldo ?? 0, f = useForm({ medido: '', obs: '' }), dif = uma(ler(f.v.medido) - saldo)
  return <Janela titulo={`Acertar saldo: ${x.nome}`} acao="Registrar diferença" fechar={fechar} enviar={async () => {
    const { n, obs } = junta({
      n: () => { const n = uma(f.num('medido', 'Litros medidos', 0, 999999) - saldo); if (!n) throw new Falta('f-medido', 'A medição é igual ao saldo. Não há o que acertar.'); return n },
      obs: () => { const o = f.txt('obs', 'Motivo').slice(0, 400); if (o.length < 3) throw new Falta('f-obs', 'Escreva o motivo.'); return o },
    })
    await fazer(() => api.salvarMovimento({ ...vazio(x.id, 'ajuste'), em: new Date().toISOString(), litros: n, obs }), 'Saldo acertado')
  }}><p>Pela conta do app, há <b className="num">{nu(saldo)} litros</b>.</p><Campo obr r="Litros medidos agora" dica={f.v.medido.trim() && dif ? `${dif > 0 ? 'Sobram' : 'Faltam'} ${nu(Math.abs(dif), 1)} litros.` : null}><Num {...f.liga('medido')} auto /></Campo><Campo obr r="Motivo"><input {...f.liga('obs')} maxLength={400} placeholder="Ex.: medição com régua no fim do mês" /></Campo></Janela>
}

const veiculo = (d: ReturnType<typeof useApp>['d'], m: MovimentoDeposito) => m.caminhao_id ? d.caminhoes.find(c => c.id === m.caminhao_id)?.placa ?? 'Caminhão' : m.maquina_id ? rotuloMaq(d.maquinas.find(q => q.id === m.maquina_id)) : ''
const titulo = (d: ReturnType<typeof useApp>['d'], m: MovimentoDeposito) => m.tipo === 'saida' ? veiculo(d, m) : m.tipo === 'entrada' ? `Chegou diesel${m.fornecedor ? `, ${m.fornecedor}` : ''}` : 'Acerto de saldo'

export function Movimento({ m, fechar }: { m: MovimentoDeposito; fechar(): void }) {
  const { d, s, api, fazer } = useApp(), adm = s.papel === 'admin', x = d.depositos.find(y => y.id === m.deposito_id)!, compra = d.compras.find(c => c.movimento_id === m.id), l = leituras(d, x).find(y => y.m.id === m.id), [foto, setFoto] = useState<string | null>(null), [certeza, setCerteza] = useState(false), [erro, setErro] = useState('')
  const f = useForm({ litros: escreve(m.litros), bomba: escreve(m.bomba), km: escreve(m.km), hori: escreve(m.horimetro), em: local(m.em), obs: m.obs ?? '', valor: escreve(compra?.valor), vence: compra?.vencimento ?? '', forma: compra?.forma ?? '', dados: compra?.dados_pagamento ?? '' }), linha = (a: string, b: ReactNode) => b ? <tr key={a}><td>{a}</td><td className="dir">{b}</td></tr> : null
  useEffect(() => { if (m.foto) void api.linkComprovante(m.foto).then(setFoto, () => {}) }, [m.foto, api])
  return <Janela titulo={titulo(d, m)} acao="Salvar correção" fechar={fechar} enviar={adm ? async () => {
    const em = new Date(f.v.em)
    const v = junta({
      litros: () => m.tipo === 'ajuste' ? m.litros : f.num('litros', 'Litros', .1, 100000), bomba: () => m.tipo === 'saida' ? f.num('bomba', 'Número da bomba', 0, 99999999) : m.bomba,
      km: () => m.caminhao_id ? Math.round(f.num('km', 'Km', 1)) : m.km, hori: () => f.v.hori.trim() ? f.num('hori', 'Horímetro', 0, 999999) : null,
      obs: () => m.tipo === 'ajuste' ? f.txt('obs', 'Motivo') : f.v.obs.trim() || null, valor: () => m.tipo === 'entrada' && f.v.valor.trim() ? f.num('valor', 'Valor da compra', .01) : null, forma: () => m.tipo === 'entrada' && f.v.valor.trim() ? exigeForma(f.v.forma) : null,
      em: () => { if (isNaN(+em) || +em > Date.now() + 6e5) throw new Falta('f-em', 'Confira a data e a hora.') },
    }), valor = v.valor
    const n: MovimentoDeposito = { ...m, em: f.v.em === local(m.em) ? m.em : em.toISOString(), litros: v.litros, bomba: v.bomba, km: v.km, horimetro: v.hori, obs: v.obs }
    await fazer(async () => { await api.salvarMovimento(n); if (valor) await api.salvarCompra({ movimento_id: m.id, valor, vencimento: f.v.vence || null, pago_em: f.v.vence ? compra?.pago_em ?? null : null, forma: v.forma, dados_pagamento: f.v.dados.trim() || null }) }, 'Correção salva')
  } : undefined}>
    <p className="suave">{nomeDeposito(x)}, {quando(m.em)}{m.motorista_id && `, ${nomeDe(d, m.motorista_id)}`}</p>
    {l && Math.abs(l.falta) > FOLGA_BOMBA && <div className="nota forte"><b>{l.falta > 0 ? `${nu(l.falta, 1)} litros sem registro` : 'O número da bomba não confere'}</b><p>A leitura anterior foi {nu(l.antes, 1)}. Com {nu(m.litros, 1)} litros, deveria marcar {nu(l.esperado, 1)}, e foi anotado {nu(Number(m.bomba), 1)}. {l.falta > 0 ? 'Alguém abasteceu e não lançou, ou o número foi digitado errado.' : 'Um dos números foi digitado errado.'}</p></div>}
    {foto && <a href={foto} target="_blank" rel="noreferrer"><img src={foto} alt="Número da bomba" style={{ width: '100%', maxHeight: 320, objectFit: 'contain', borderRadius: 12 }} /></a>}
    {m.tipo === 'entrada' && <Notas gasto={'compra:' + m.id} valor={Number(compra?.valor ?? 0)} />}
    {adm ? <><div className="duas">{m.tipo !== 'ajuste' && <Campo obr r="Litros"><Num {...f.liga('litros')} /></Campo>}{m.tipo === 'saida' && <Campo obr r="Número embaixo da bomba"><Num {...f.liga('bomba')} /></Campo>}{m.caminhao_id && <Campo obr r="Km do painel"><Num {...f.liga('km')} /></Campo>}{m.tipo === 'saida' && <Campo r="Horímetro (opcional)"><Num {...f.liga('hori')} /></Campo>}{m.tipo === 'entrada' && <><Campo r="Valor da compra"><Num {...f.liga('valor')} rs /></Campo><Campo r="Vencimento, se for a prazo"><input type="date" {...f.liga('vence')} /></Campo></>}</div>{m.tipo === 'entrada' && !!f.v.valor.trim() && <CampoForma forma={f.liga('forma')} dados={f.liga('dados')} />}
      <Campo obr r="Data e hora"><input type="datetime-local" {...f.liga('em')} /></Campo>{m.tipo === 'ajuste' && <p><b className="num">{m.litros > 0 ? '+' : '−'}{nu(Math.abs(m.litros), 1)} litros</b></p>}<Campo obr={m.tipo === 'ajuste'} r={m.tipo === 'ajuste' ? 'Motivo' : 'Observação (opcional)'}><input {...f.liga('obs')} maxLength={400} /></Campo>
      {erro && <p className="erro" role="alert">{erro}</p>}<div><button type="button" className="bt txt" style={{ color: 'var(--ruim)' }} onClick={() => { if (!certeza) return setCerteza(true); fazer(() => api.excluirMovimento(m.id), 'Registro apagado').then(fechar, e => setErro(e.message)) }}>{certeza ? 'Confirmar: apagar de vez' : 'Apagar este registro'}</button><p className="suave p">Correções e exclusões ficam na auditoria.</p></div></>
      : <><table><tbody>{linha('Litros', `${m.tipo === 'ajuste' && m.litros > 0 ? '+' : ''}${nu(m.litros, 1)}`)}{linha('Número da bomba', m.bomba != null && nu(m.bomba, 1))}{linha('Km do painel', m.km != null && nu(m.km))}{linha('Horímetro', m.horimetro != null && nu(m.horimetro, 1))}{linha('Nota', m.nota)}{linha('Observação', m.obs)}</tbody></table><p className="suave p">Para corrigir, fale com o administrador.</p></>}
  </Janela>
}

const recado = (s: SituacaoDeposito, x: Deposito) => s.saldo == null ? 'Falta medir o tanque para começar a conta.' : s.baixo ? 'Compre agora: chegou ao mínimo.' : s.comprar ? `Programe a compra: chega ao mínimo em ${s.dias === 0 ? 'menos de 1 dia' : `${s.dias} ${s.dias === 1 ? 'dia' : 'dias'}`}.` : s.dias != null ? `Dá para uns ${nu(s.dias)} dias até o mínimo de ${nu(x.minimo_litros)} litros.` : `Mínimo de ${nu(x.minimo_litros)} litros.`

export function Depositos({ abas }: { abas: ReactNode }) {
  const { d, s } = useApp(), adm = s.papel === 'admin', largo = useLargo(), [qual, setQual] = useState(''), [ab, setAb] = useState<string | null>(null), [tela, setTela] = useState<{ t: 'entrada' | 'saida' | 'config' | 'ajuste'; x?: Deposito } | null>(null), [n, setN] = useState(30), [ps, setPs] = useSearchParams(), pedido = ps.get('m')
  useEffect(() => { if (!pedido) return; setAb(pedido); setPs({}, { replace: true }) }, [pedido]) // eslint-disable-line
  const ds = d.depositos.map(x => ({ x, s: situacaoDeposito(d, x), div: divergencias(d, x), custo: custoLitro(d, x)(new Date().toISOString()) })).sort((a, b) => +b.x.ativo - +a.x.ativo || a.x.nome.localeCompare(b.x.nome)), falta = new Map(ds.flatMap(y => y.div.map(l => [l.m.id, l.falta] as const)))
  const ms = d.movimentos.filter(m => !qual || m.deposito_id === qual).sort((a, b) => b.em.localeCompare(a.em)), m = d.movimentos.find(y => y.id === ab), dep = (id: string) => d.depositos.find(y => y.id === id), semValor = (y: MovimentoDeposito) => adm && y.tipo === 'entrada' && !d.compras.some(c => c.movimento_id === y.id)
  const litros = (y: MovimentoDeposito) => <b className="num" style={{ color: y.tipo === 'entrada' ? 'var(--bom)' : undefined }}>{y.tipo === 'saida' ? '−' : y.litros > 0 ? '+' : '−'}{nu(Math.abs(y.litros), y.litros % 1 ? 1 : 0)} L</b>
  const alerta = (y: MovimentoDeposito) => { const q = falta.get(y.id); return q ? <span className="selo prejuizo">{q > 0 ? `${nu(q, 1)} L sem registro` : 'Bomba não confere'}</span> : semValor(y) ? <span className="selo limite">Falta o valor</span> : null }
  return <>{abas}<div className="linha entre"><T h={2} k="deposito" t="Depósitos de diesel" />{adm && <button className="bt" onClick={() => setTela({ t: 'config' })}><Icone n="mais" />Novo depósito</button>}</div>
    <div className="frota tanques">{ds.map(({ x, s: q, div, custo }) => <section className="papel pilha" key={x.id}><div className="linha entre" style={{ flexWrap: 'nowrap' }}><div><h3>{x.nome}</h3><p className="suave p">Diesel {PRODUTO[x.produto]}{!x.ativo && ', fora de uso'}</p></div>{q.comprar && <span className={'selo ' + (q.baixo ? 'prejuizo' : 'limite')}>{q.baixo ? 'Comprar' : 'Programar compra'}</span>}</div>
      <div><b className="num" style={{ fontSize: 34, color: q.baixo ? 'var(--ruim)' : undefined }}>{q.saldo == null ? '–' : nu(q.saldo)}</b> <span className="suave">litros{x.capacidade ? ` de ${nu(x.capacidade)}` : ''}</span></div>
      {x.capacidade && q.saldo != null && <div className="prop" role="img" aria-label={`${Math.round(q.saldo / x.capacidade * 100)}% do tanque`}><i style={{ width: Math.max(0, Math.min(100, q.saldo / x.capacidade * 100)) + '%' }} /></div>}
      <p className="p">{recado(q, x)}{q.comprar && q.cabe ? ` Cabem ${nu(q.cabe)} litros.` : ''}</p>
      <p className="suave p">{q.mediaDia > 0 && `Saem ${nu(q.mediaDia)} litros por dia. `}{adm && q.saldo != null && `Custo de ${rs2(custo)} por litro, ${rs(Math.max(0, q.saldo) * custo)} em estoque.`}</p>
      {div.length > 0 && <button type="button" className="nota forte" style={{ border: 0, textAlign: 'left', cursor: 'pointer' }} onClick={() => setAb(div.at(-1)!.m.id)}><b>{q.semRegistro > 0 ? `${nu(q.semRegistro, 1)} litros passaram na bomba sem registro` : 'O número da bomba não confere'}</b><p>{div.length === 1 ? '1 abastecimento para conferir.' : `${div.length} abastecimentos para conferir.`} Toque para ver.</p></button>}
      <div className="acoes-l">{x.ativo && <><button className="bt" onClick={() => setTela({ t: 'entrada', x })}>Chegou diesel</button><button className="bt" onClick={() => setTela({ t: 'saida', x })}>Abastecer</button></>}{adm && <>{q.saldo != null && <button className="bt" onClick={() => setTela({ t: 'ajuste', x })}>Acertar saldo</button>}<button className="bt" onClick={() => setTela({ t: 'config', x })}>Configurar</button></>}</div></section>)}</div>
    {!ds.length && <p className="papel suave">Nenhum depósito cadastrado.</p>}
    <section className={largo ? 'quadro' : 'papel entra'}><div className={largo ? 'filtros' : 'pilha'}><h2>Entradas e saídas</h2>{ds.length > 1 && <Seg<string> rotulo="Depósito" v={qual} muda={setQual} itens={[['', 'Todos'], ...ds.map(y => [y.x.id, y.x.nome] as [string, string])]} />}</div>
      {largo ? <Tabela key={qual} nome="Entradas e saídas" xs={ms} id={y => y.id} abrir={y => setAb(y.id)} vazio="Nada registrado ainda." cols={[{ t: 'Quando', o: y => y.em, v: y => <span className="nq">{quando(y.em)}</span> }, { t: 'Depósito', o: y => dep(y.deposito_id)?.nome, v: y => dep(y.deposito_id)?.nome }, { t: 'Veículo', o: y => titulo(d, y), v: y => <b>{titulo(d, y)}</b> }, { t: 'Quem', o: y => y.motorista_id && nomeDe(d, y.motorista_id), v: y => y.motorista_id ? nomeDe(d, y.motorista_id) : <span className="suave">Escritório</span> }, { t: 'Km', dir: true, o: y => y.km, v: y => y.km != null ? nu(y.km) : '–' }, { t: 'Horímetro', dir: true, o: y => y.horimetro, v: y => y.horimetro != null ? nu(y.horimetro, 1) : '–' }, { t: 'Bomba', dir: true, o: y => y.bomba, v: y => y.bomba != null ? nu(y.bomba, 1) : '–' }, { t: 'Litros', dir: true, o: y => y.litros, v: litros }, { t: '', v: alerta }]} />
        : <>{ms.slice(0, n).map(y => <button type="button" className="fila via" key={y.id} onClick={() => setAb(y.id)}><div><h3>{titulo(d, y)}</h3><p className="suave p">{[quando(y.em), dep(y.deposito_id)?.nome, y.motorista_id && nomeDe(d, y.motorista_id), y.bomba != null && `bomba ${nu(y.bomba, 1)}`].filter(Boolean).join(', ')}</p>{alerta(y)}</div>{litros(y)}</button>)}{!ms.length && <p className="suave">Nada registrado ainda.</p>}{ms.length > n && <button className="bt" onClick={() => setN(n + 30)}>Mostrar mais</button>}</>}</section>
    {m && <Movimento key={m.id} m={m} fechar={() => setAb(null)} />}{tela?.t === 'entrada' && <Entrada x={tela.x!} fechar={() => setTela(null)} />}{tela?.t === 'config' && <Configurar x={tela.x} fechar={() => setTela(null)} />}{tela?.t === 'ajuste' && <Ajuste x={tela.x!} fechar={() => setTela(null)} />}
    {tela?.t === 'saida' && <AbastecerDeposito deposito={tela.x!.id} cams={d.caminhoes.filter(c => c.ativo)} maqs={d.maquinas.filter(q => q.ativo && !q.rascunho)} fechar={() => setTela(null)} />}</>
}

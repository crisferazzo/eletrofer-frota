import { useMemo, useState } from 'react'
import { Info } from '../ajuda'
import { hoje } from '../dados/api'
import { calcular, consumoDe, parcelaNoMes, precoDiesel, semCustoCaminhao, semCustoMotorista, fretesDe } from '../dominio/custos'
import { chaveRota, cidade, diasAte, precosPorRota, type PrecoRota } from '../dominio/dinheiro'
import { CARGAS_ANTT, PISO_ATO, PISO_DESDE, PISO_LINK, pisoAntt, type CargaAntt } from '../dominio/piso'
import { pedagioDaIda, textoProposta } from '../dominio/proposta'
import type { Dados, FormaPagamento } from '../dominio/tipos'
import { copiar, zap } from '../pdf'
import { BarraCusto, Campo, Icone, Janela, Num, Seg, Selo, Valor, dt, escreve, ler, nu, rs, rs2, useApp, useForm } from '../ui'
import { Cidade } from '../cidade'
import { Foto } from '../veiculo'
import { Tabela, useLargo } from '../web'
import { Formas, nomeForma } from './acerto'
import { TipoCarga } from './carga'
import { maisDias } from '../dominio/analise'
import { Escolha, ordena, type Item } from './oficina'
import { JanelaRota } from './rotas'
import { SimularObra } from './simular-obra'
import { BotaoRota, CamposKm, FormViagem, TabelaCusto, camposDaRota, nomeDe, type RotaFeita } from './viagens'

type Paga = 'incluso' | 'cliente'
/** Os números da última viagem do caminhão, para começar de algo real. */
function daUltima(d: Dados, caminhao: string) {
  const v = d.viagens.filter(x => x.caminhao_id === caminhao && x.status !== 'cancelada').sort((a, b) => b.data_saida.localeCompare(a.data_saida))[0], fs = v ? fretesDe(d, v.id) : []
  return { v, campos: { caminhao, origem: v?.origem ?? '', destino: v?.destino ?? '', carga: v?.carga ?? '', km: escreve(v?.km_previsto), vazio: escreve(v?.km_vazio), dias: escreve(v?.dias_previstos ?? 1), pedagio: escreve(v?.pedagio_previsto), frete: fs.length ? escreve(fs.reduce((s, f) => s + f.valor, 0)) : '', antt: 'geral' }, cliente: d.clientes.find(c => c.id === fs[0]?.cliente_id) ?? null }
}

/** Frete ou hora-máquina: os dois serviços da empresa. */
export function Simulador() {
  const [t, setT] = useState<'frete' | 'obra'>('frete')
  return <><div style={{ maxWidth: 360 }}><Seg<'frete' | 'obra'> rotulo="O que simular" v={t} muda={setT} itens={[['frete', 'Frete'], ['obra', 'Hora-máquina']]} /></div>{t === 'frete' ? <SimularFrete /> : <><h1>Simular hora-máquina</h1><SimularObra /></>}</>
}
function SimularFrete() {
  const { d } = useApp(), h = hoje(), largo = useLargo(), [ini] = useState(() => daUltima(d, (d.viagens.filter(v => v.status !== 'cancelada').sort((a, b) => b.data_saida.localeCompare(a.data_saida)).find(v => d.caminhoes.some(c => c.id === v.caminhao_id && c.ativo))?.caminhao_id) ?? d.caminhoes.find(c => c.ativo)?.id ?? ''))
  const f = useForm(ini.campos), [cliente, setCliente] = useState<Item | null>(ini.cliente), [de, setDe] = useState(ini.v), [paga, setPaga] = useState<Paga>('incluso'), [tela, setTela] = useState<'criar' | 'proposta' | 'rota' | null>(null), [feita, setFeita] = useState<RotaFeita | null>(null), chave = `${f.v.caminhao}|${f.v.origem.trim()}|${f.v.destino.trim()}`
  const rotas = useMemo(() => precosPorRota(d, h), [d, h]), c = d.caminhoes.find(x => x.id === f.v.caminhao), prop = usePropostaDe(cliente?.id ?? null, f.v.origem, f.v.destino)
  if (!c) return <><h1>Simular frete</h1><p>Cadastre um caminhão para simular.</p></>
  const ls = d.lancamentos.filter(l => l.caminhao_id === c.id), mot = d.atribuicoes.find(a => a.caminhao_id === c.id && !a.fim)?.motorista_id, z = (k: keyof typeof f.v) => Math.max(0, ler(f.v[k]) || 0)
  const consumo = consumoDe(c, ls), diesel = precoDiesel(ls, d.parametros.preco_diesel), frete = z('frete'), ida = pedagioDaIda(z('pedagio'), z('km'), z('vazio')), vale = paga === 'cliente' ? ida : 0
  const r = calcular({ km: z('km'), kmVazio: z('vazio'), dias: Math.max(1, z('dias')), pedagioDespesas: z('pedagio') - vale, frete: frete || null, consumo, precoDiesel: diesel, caminhao: d.caminhaoCustos.find(k => k.caminhao_id === c.id) ?? semCustoCaminhao(), motorista: d.motoristaCustos.find(m => m.motorista_id === mot) ?? semCustoMotorista(), parametros: d.parametros, parcelaMes: parcelaNoMes(d.financiamentos.find(x => x.caminhao_id === c.id), h) })
  const piso = f.v.antt ? pisoAntt(z('km'), c.eixos, f.v.antt as CargaAntt) : null, minimoLegal = piso ? piso.valor + (paga === 'incluso' ? ida : 0) : 0, abaixo = !!piso && frete > 0 && frete < minimoLegal - .005, velha = diasAte(PISO_DESDE, h) > 190
  const rota = rotas.find(x => x.ultima && chaveRota(x.ultima.origem, x.destino) === chaveRota(f.v.origem, f.v.destino))
  const troca = (id: string) => { const n = daUltima(d, id); f.setV(x => n.v ? { ...n.campos, antt: x.antt } : { ...x, caminhao: id }); if (n.v) setCliente(n.cliente); setDe(n.v) }
  const usa = (x: PrecoRota) => { const v = x.ultima; f.setV(a => ({ ...a, origem: v.origem, destino: v.destino, carga: v.carga ?? '', km: escreve(v.km_previsto), vazio: escreve(v.km_vazio), dias: escreve(v.dias_previstos), pedagio: escreve(v.pedagio_previsto), frete: String(Math.ceil(x.sugerido / 10) * 10) })); setCliente(d.clientes.find(k => k.id === fretesDe(d, v.id)[0]?.cliente_id) ?? null); setDe(v); setPaga('incluso'); scrollTo({ top: 0, behavior: 'smooth' }) }
  return <><h1>Simular frete</h1><div className="grade sim">
    <section className="papel pilha"><div className="linha entre"><div><p className="suave">{r.veredito === 'prejuizo' ? 'Prejuízo de' : 'Sobra'}</p><p className="num" style={{ fontSize: 48, fontWeight: 700, color: r.lucro < 0 ? 'var(--ruim)' : undefined }}>{r.frete ? <Valor n={Math.abs(r.lucro)} /> : '–'}</p></div><div className="linha" style={{ gap: 2 }}><Selo v={r.veredito} previsto /><Info k="selos" /></div></div><BarraCusto grupos={r.grupos} frete={r.frete} toque />
      <div className="linha entre"><div><p className="suave p">Frete mínimo, sem lucro <Info k="frete_minimo" /></p><b className="num" style={{ fontSize: 26 }}>{rs(r.freteMinimo)}</b></div><div><p className="suave p">Para margem de {nu(d.parametros.margem_alvo_pct)}% <Info k="frete_alvo" /></p><b className="num" style={{ fontSize: 26 }}>{rs(r.freteAlvo)}</b></div></div>
      {piso && <div className={abaixo ? 'nota forte' : 'nota bem'}><div className="linha" style={{ gap: 0, flexWrap: 'nowrap' }}><b>{abaixo ? `Abaixo do piso da ANTT: faltam ${rs2(minimoLegal - frete)}` : frete ? 'Dentro do piso da ANTT' : 'Piso da ANTT'}</b><Info k="piso_antt" /></div><p className="p">Piso {rs2(piso.valor)}{paga === 'incluso' && ida > 0 && `, mais cerca de ${rs2(ida)} de pedágio da ida`}. {nu(z('km'))} km, {piso.eixos} eixos, {CARGAS_ANTT[f.v.antt as CargaAntt][0].toLowerCase()}. <a href={PISO_LINK} target="_blank" rel="noreferrer">{PISO_ATO}</a>, vale desde {dt(PISO_DESDE)} de {PISO_DESDE.slice(0, 4)}.{velha && ' A tabela muda quando o diesel varia: confira se há uma mais nova.'}</p></div>}
      <div className="acoes-l"><button className="bt forte" disabled={!frete} onClick={() => setTela('proposta')}><Icone n="enviar" />Montar proposta</button><button className="bt" onClick={() => setTela('criar')}>Criar viagem</button></div>
      <TabelaCusto r={r} /><p className="suave p">{nu(consumo, 2)} km/l, diesel a {rs2(diesel)}, motorista {mot ? nomeDe(d, mot) : 'não atribuído (custo zero)'}.</p></section>
    <section className="papel pilha">{de && <p className="suave p">Começa com os dados da viagem {de.numero}, de {dt(de.data_saida)}. Mude o que precisar.</p>}<div className="garagem"><Foto c={c} /><Campo r="Caminhão"><select id="f-caminhao" value={f.v.caminhao} onChange={e => troca(e.target.value)}>{d.caminhoes.filter(x => x.ativo).map(x => <option key={x.id} value={x.id}>{x.modelo}, {x.placa}</option>)}</select></Campo></div>
      <Campo r="Frete oferecido" dica={rota ? <>Suas {rota.n > 1 ? `${rota.n} viagens` : 'viagem'} para {cidade(rota.destino)}: cobrou {rs(rota.cobrado)} em média. Para a sua margem, seriam {rs(rota.sugerido)}.</> : null}><Num {...f.liga('frete')} rs /></Campo>
      <div className="duas"><Cidade id="f-origem" r="Cidade de saída" v={f.v.origem} muda={x => f.setV(a => ({ ...a, origem: x }))} /><Cidade id="f-destino" r="Cidade de destino" v={f.v.destino} muda={x => f.setV(a => ({ ...a, destino: x }))} /><BotaoRota cheia ok={feita?.chave === chave} ativo={!!f.v.origem.trim() && !!f.v.destino.trim()} abrir={() => setTela('rota')} /><CamposKm f={f} /><Campo r="Pedágio, ida e volta"><Num {...f.liga('pedagio')} rs /></Campo><Campo r="Dias de viagem"><Num {...f.liga('dias')} /></Campo></div>
      <div className="com-i pilha" style={{ gap: 6 }}><span className="rot">Pedágio da ida</span><Seg<Paga> rotulo="Pedágio da ida" v={paga} muda={setPaga} itens={[['incluso', 'Dentro do frete'], ['cliente', 'Cliente paga à parte']]} /><Info k="vale_pedagio" /></div>
      <Campo r="Tipo de carga na ANTT" i={<Info k="piso_antt" />}><select {...f.liga('antt')}><option value="">Não se aplica (própria ou fracionada)</option>{Object.entries(CARGAS_ANTT).map(([k, x]) => <option key={k} value={k}>{x[0]}</option>)}</select></Campo>
      <Escolha r="Cliente" dica="Buscar ou incluir" itens={ordena(d.clientes)} todos={d.clientes} v={cliente} muda={setCliente} incluir="s" /><TipoCarga v={f.v.carga} muda={x => f.setV(a => ({ ...a, carga: x }))} /></section>
      {/* No celular os campos vêm primeiro; o resumo acompanha e leva à conta completa */}
      <button type="button" className="barra-sim" onClick={e => e.currentTarget.parentElement!.firstElementChild!.scrollIntoView({ behavior: 'smooth', block: 'start' })}><span>{r.frete ? <>{r.lucro < 0 ? 'Prejuízo' : 'Sobra'} <b className="num">{rs(Math.abs(r.lucro))}</b></> : 'Informe o frete'}{abaixo && <small>Abaixo do piso da ANTT</small>}</span><span className="dir">mínimo <b className="num">{rs(r.freteMinimo)}</b></span></button></div>
    {rotas.length > 0 && largo && <section className="quadro"><div className="ti"><h2>Preço por rota</h2><Info k="preco_rota" /></div><Tabela nome="Preço por rota" xs={rotas} id={x => x.ultima.id} abrir={usa} vazio="" notas="Clique em uma rota para simular com ela." cols={[{ t: 'Destino', o: x => x.destino, v: x => <b>{x.destino}</b> }, { t: 'Viagens', dir: true, o: x => x.n, v: x => x.n }, { t: 'Cobrou em média', dir: true, o: x => x.cobrado, v: x => rs(x.cobrado) }, { t: 'Para a sua margem', dir: true, o: x => x.sugerido, v: x => <b>{rs(x.sugerido)}</b> }, { t: 'Diferença', dir: true, o: x => x.cobrado - x.sugerido, v: x => <span style={{ color: x.cobrado < x.sugerido ? 'var(--ruim)' : 'var(--ganho)' }}>{x.cobrado < x.sugerido ? 'faltou' : 'sobrou'} {rs(Math.abs(x.cobrado - x.sugerido))}</span> }]} /></section>}
    {rotas.length > 0 && !largo && <section className="papel apoio"><div className="ti"><h2>Preço por rota</h2><Info k="preco_rota" /></div>{rotas.map(x => { const falta = x.sugerido - x.cobrado; return <button className="fila via" key={x.ultima.id} onClick={() => usa(x)}><div><h3>{cidade(x.destino)}</h3><p className="suave p">{x.n === 1 ? '1 viagem' : `${x.n} viagens`}, cobrou {rs(x.cobrado)} em média</p></div><div className="dir"><b className="num" style={{ fontSize: 18 }}>{rs(x.sugerido)}</b><p className="p" style={{ color: falta > 0 ? 'var(--ruim)' : 'var(--ganho)' }}>{falta > 0 ? `faltou ${rs(falta)}` : `sobrou ${rs(-falta)}`}</p></div></button> })}</section>}
    {tela === 'rota' && <JanelaRota cam={c} origem={f.v.origem} destino={f.v.destino} usar={o => { setFeita({ chave, o }); f.setV(x => ({ ...x, ...camposDaRota(o, x) })) }} fechar={() => setTela(null)} />}
    {tela === 'criar' && <FormViagem cliente={cliente} rota={feita?.chave === chave ? feita : null} base={{ ...(prop.aberta ? { proposta: prop.aberta } : {}), caminhao: c.id, ...(mot ? { motorista: mot } : {}), origem: f.v.origem, destino: f.v.destino, carga: f.v.carga, km: f.v.km, vazio: f.v.vazio, dias: f.v.dias, pedagio: f.v.pedagio, frete: f.v.frete, vale: vale ? escreve(vale) : '' }} fechar={() => setTela(null)} />}
    {tela === 'proposta' && <PropostaJ p={{ cliente, origem: f.v.origem, destino: f.v.destino, carga: f.v.carga, dias: z('dias'), frete, vale }} envio={{ id: prop.id, caminhao: c.id, km: z('km'), vazio: z('vazio'), pedagio: z('pedagio'), pisoFalta: abaixo ? minimoLegal - frete : 0 }} aviso={abaixo ? `O valor está ${rs2(minimoLegal - frete)} abaixo do piso da ANTT.` : r.lucro < 0 ? `Com este valor, a viagem dá prejuízo de ${rs(-r.lucro)}.` : ''} fechar={() => setTela(null)} />}</>
}

/** O que vai junto para guardar a proposta e, depois, virar viagem. antes: o que já tinha sido preenchido. */
export type Envio = { id?: string; caminhao: string | null; km: number; vazio: number; pedagio: number; pisoFalta: number; antes?: { saida: string; validade: number; prazo: number | null; forma: string } }
/** Uma proposta em aberto por cliente e trajeto: mandar de novo atualiza a mesma, e a viagem criada daqui a fecha.
    Sem cliente não dá para saber se é o mesmo pedido: vale só enquanto a tela está aberta. */
export function usePropostaDe(cliente: string | null, origem: string, destino: string) {
  const { d } = useApp(), [novas] = useState(() => new Map<string, string>()), o = origem.trim(), x = destino.trim(), chave = `${cliente}|${o}|${x}`
  const livre = (id?: string) => d.propostas.find(p => p.id === id && !p.viagem_id)
  const aberta = cliente ? d.propostas.find(p => !p.viagem_id && p.cliente_id === cliente && p.origem === o && p.destino === x) : livre(novas.get(chave))
  let id = aberta?.id ?? novas.get(chave)
  if (!id || (!aberta && d.propostas.some(p => p.id === id))) novas.set(chave, id = crypto.randomUUID())
  return { id, aberta: aberta?.id }
}
export function PropostaJ({ p, aviso, fechar, envio, guardou }: { p: { cliente: Item | null; origem: string; destino: string; carga: string; dias: number; frete: number; vale: number }; aviso: string; fechar(): void; envio: Envio; guardou?(): void }) {
  const { d, api, fazer } = useApp(), a = envio.antes, cad = d.clientes.find(c => c.id === p.cliente?.id), f = useForm({ saida: a?.saida ?? '', validade: String(a?.validade ?? 7), prazo: escreve(a ? a.prazo : cad?.prazo_dias), forma: a?.forma ?? '', obs: '' }), [pid] = useState(() => envio.id ?? crypto.randomUUID()), [mao, setMao] = useState<string | null>(null), [feito, setFeito] = useState(''), [erro, setErro] = useState('')
  const pr = ler(f.v.prazo), auto = textoProposta({ ...p, cliente: p.cliente?.nome ?? '', saida: f.v.saida, prazo: pr >= 0 ? Math.round(pr) : null, forma: nomeForma((f.v.forma || null) as FormaPagamento | null) ?? '', validade: Math.max(1, Math.round(ler(f.v.validade)) || 7), obs: f.v.obs, pedagioIncluso: !p.vale, de: 'Eletrofer' }, hoje()), t = mao ?? auto
  const validade = Math.max(1, Math.round(ler(f.v.validade)) || 7)
  // Abrir o WhatsApp ou copiar já guarda. Se não der, o envio segue do mesmo jeito.
  const guarda = () => {
    if (!p.origem.trim() || !p.destino.trim() || !(p.frete > 0)) return
    void fazer(async () => {
      if (p.cliente && !cad) await api.salvarCliente({ id: p.cliente.id, nome: p.cliente.nome, telefone: null, prazo_dias: null, ativo: true })
      await api.salvarProposta({ id: pid, cliente_id: p.cliente?.id ?? null, caminhao_id: envio.caminhao, origem: p.origem.trim(), destino: p.destino.trim(), frete: p.frete, valida_ate: maisDias(hoje(), validade), dados: { carga: p.carga, saida: f.v.saida, prazo: pr >= 0 ? Math.round(pr) : null, forma: f.v.forma, vale: p.vale, dias: p.dias, km: envio.km, vazio: envio.vazio, pedagio: envio.pedagio, piso_falta: Math.round(envio.pisoFalta * 100) / 100 } })
    }, 'Proposta guardada').then(guardou, () => { /* o aviso já apareceu */ })
  }
  return <Janela titulo="Proposta de frete" fechar={fechar}>{aviso && <p className="nota forte">{aviso}</p>}
    {mao == null && <div className="duas"><Campo r="Data de saída"><input type="date" {...f.liga('saida')} /></Campo><Campo r="Vale por (dias)"><Num {...f.liga('validade')} /></Campo><Campo r="Forma de pagamento"><select {...f.liga('forma')}><Formas vazio="A combinar" /></select></Campo><Campo r="Prazo para pagar (dias)"><Num {...f.liga('prazo')} /></Campo></div>}
    <Campo r="Texto para o cliente" dica={mao == null ? 'O cliente não vê custo nem margem. Toque no texto para mudar o que quiser.' : null}><textarea value={t} rows={13} onChange={e => setMao(e.target.value)} /></Campo>
    {mao != null && <div><button type="button" className="bt txt" style={{ padding: 0 }} onClick={() => setMao(null)}>Voltar ao texto automático</button></div>}
    {erro && <p className="erro" role="alert">{erro}</p>}
    <p className="suave p">A proposta fica guardada quando você abre o WhatsApp ou copia o texto.{mao != null && ' O que mudou direto no texto não fica guardado.'}</p>
    <div className="acoes-l"><a className="bt forte" href={zap(t, cad?.telefone)} target="_blank" rel="noreferrer" onClick={guarda}><Icone n="enviar" />Abrir no WhatsApp</a><button type="button" className="bt" onClick={() => void copiar(t).then(() => { guarda(); setErro(''); setFeito('Copiado'); setTimeout(() => setFeito(''), 2500) }, e => setErro(e.message))}><Icone n={feito ? 'ok' : 'copiar'} />{feito || 'Copiar texto'}</button></div></Janela>
}

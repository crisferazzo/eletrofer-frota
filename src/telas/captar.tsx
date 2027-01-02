import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Info } from '../ajuda'
import { hoje } from '../dados/api'
import { clientesSumidos, fretesDaRota, oportunidades, type Oportunidade } from '../dominio/atendimento'
import { chaveRota, cidade } from '../dominio/dinheiro'
import { CARGAS_ANTT, PISO_ATO, PISO_DESDE, PISO_LINK, pisoAntt, type CargaAntt } from '../dominio/piso'
import { pedagioDaIda } from '../dominio/proposta'
import type { Cliente } from '../dominio/tipos'
import { zap } from '../pdf'
import { Contato } from '../contato'
import { Campo, Etapa, Icone, Janela, Num, Seg, dt, escreve, ler, nu, rs, rs2, useApp, useForm } from '../ui'
import { Cidade } from '../cidade'
import { Veiculo } from '../veiculo'
import { Tabela, useLargo } from '../web'
import { TipoCarga } from './carga'
import { FormCliente } from './dinheiro'
import { Escolha, ordena, type Item } from './oficina'
import { JanelaRota } from './rotas'
import { Propostas } from './propostas'
import { PropostaJ, usePropostaDe } from './simular'
import { BotaoRota, CamposKm, FormViagem, camDe, camposDaRota, nomeDe, type RotaFeita } from './viagens'

type Base = { caminhao?: string; motorista?: string; origem?: string; destino?: string }
/** Do pedido do cliente à proposta. Mostra o piso da lei e o que já foi cobrado, nunca custo ou lucro. */
function Cotar({ base, fechar }: { base: Base; fechar(): void }) {
  const { d } = useApp(), c0 = base.caminhao ?? d.caminhoes.find(c => c.ativo)?.id ?? '', f = useForm({ caminhao: c0, origem: base.origem ?? '', destino: base.destino ?? '', carga: '', km: '', vazio: '0', dias: '1', pedagio: '', frete: '', antt: 'geral' })
  const [cliente, setCliente] = useState<Item | null>(null), [paga, setPaga] = useState<'incluso' | 'cliente'>('incluso'), [tela, setTela] = useState<'rota' | 'proposta' | 'criar' | null>(null), [feita, setFeita] = useState<RotaFeita | null>(null), c = d.caminhoes.find(x => x.id === f.v.caminhao), z = (k: keyof typeof f.v) => Math.max(0, ler(f.v[k]) || 0), chave = `${f.v.caminhao}|${f.v.origem.trim()}|${f.v.destino.trim()}`
  const largo = useLargo(), [salva, setSalva] = useState(''), prop = usePropostaDe(cliente?.id ?? null, f.v.origem, f.v.destino), antes = useMemo(() => f.v.origem.trim() && f.v.destino.trim() ? fretesDaRota(d, v => chaveRota(v.origem, v.destino) === chaveRota(f.v.origem, f.v.destino)) : [], [d, f.v.origem, f.v.destino])
  if (!c) return <Janela titulo="Cotar frete" fechar={fechar}><p>Cadastre um caminhão antes.</p></Janela>
  const frete = z('frete'), ida = pedagioDaIda(z('pedagio'), z('km'), z('vazio')), vale = paga === 'cliente' ? ida : 0, piso = f.v.antt && z('km') ? pisoAntt(z('km'), c.eixos, f.v.antt as CargaAntt) : null, minimo = piso ? piso.valor + (paga === 'incluso' ? ida : 0) : 0, abaixo = !!piso && frete > 0 && frete < minimo - .005
  const agora = JSON.stringify([f.v, cliente?.id, paga])
  return <><Janela titulo="Cotar frete" fechar={fechar} guarda={salva !== agora} etapas={largo ? undefined : ['Trajeto', 'Valor']}>
    <Etapa n={0}><Escolha r="Cliente" dica="Buscar ou incluir" itens={ordena(d.clientes)} todos={d.clientes} v={cliente} muda={setCliente} incluir="s" />
    <Campo r="Caminhão"><select {...f.liga('caminhao')}>{d.caminhoes.filter(x => x.ativo).map(x => <option key={x.id} value={x.id}>{x.placa} {x.modelo}</option>)}</select></Campo>
    <div className="duas"><Cidade id="f-origem" r="Carrega em" v={f.v.origem} muda={x => f.setV(a => ({ ...a, origem: x }))} /><Cidade obr id="f-destino" r="Entrega em" v={f.v.destino} muda={x => f.setV(a => ({ ...a, destino: x }))} /><BotaoRota cheia ok={feita?.chave === chave} ativo={!!f.v.origem.trim() && !!f.v.destino.trim()} abrir={() => setTela('rota')} /><CamposKm f={f} /><Campo r="Pedágio, ida e volta"><Num {...f.liga('pedagio')} rs /></Campo><Campo r="Dias de viagem"><Num {...f.liga('dias')} /></Campo></div></Etapa>
    <Etapa n={1}><TipoCarga v={f.v.carga} muda={x => f.setV(a => ({ ...a, carga: x }))} />
    <Campo r="Tipo de carga na ANTT" i={<Info k="piso_antt" />}><select {...f.liga('antt')}><option value="">Não se aplica (própria ou fracionada)</option>{Object.entries(CARGAS_ANTT).map(([k, x]) => <option key={k} value={k}>{x[0]}</option>)}</select></Campo>
    <div className="com-i pilha" style={{ gap: 6 }}><span className="rot">Pedágio da ida</span><Seg<'incluso' | 'cliente'> rotulo="Pedágio da ida" v={paga} muda={setPaga} itens={[['incluso', 'Dentro do frete'], ['cliente', 'Cliente paga à parte']]} /><Info k="vale_pedagio" /></div>
    {antes.length > 0 && <div className="nota bem"><b>Já fizemos este caminho</b>{antes.slice(0, 3).map(x => <p className="p" key={x.v.id}>{rs(x.valor)} em {dt(x.v.data_saida)}{x.cliente && `, ${x.cliente}`}</p>)}</div>}
    <Campo r="Valor do frete"><Num {...f.liga('frete')} rs /></Campo>
    {piso && <div className={abaixo ? 'nota forte' : 'nota bem'}><b>{abaixo ? `Abaixo do piso da ANTT: faltam ${rs2(minimo - frete)}` : frete ? 'Dentro do piso da ANTT' : `Piso da ANTT: ${rs2(minimo)}`}</b><p className="p">Piso {rs2(piso.valor)}{paga === 'incluso' && ida > 0 && `, mais cerca de ${rs2(ida)} de pedágio da ida`}. {nu(z('km'))} km, {piso.eixos} eixos. <a href={PISO_LINK} target="_blank" rel="noreferrer">{PISO_ATO}</a>, vale desde {dt(PISO_DESDE)} de {PISO_DESDE.slice(0, 4)}.</p></div>}
    <p className="suave p">Em dúvida se o valor compensa? Confirme com o administrador antes de fechar.</p>
    <div className="acoes-l"><button type="button" className="bt forte" disabled={!frete || !f.v.origem.trim() || !f.v.destino.trim()} onClick={() => setTela('proposta')}><Icone n="enviar" />Montar proposta</button><button type="button" className="bt" disabled={!f.v.destino.trim()} onClick={() => setTela('criar')}>Criar viagem</button></div></Etapa></Janela>
    {tela === 'rota' && <JanelaRota cam={c} origem={f.v.origem} destino={f.v.destino} usar={o => { setFeita({ chave, o }); f.setV(x => ({ ...x, ...camposDaRota(o, x) })) }} fechar={() => setTela(null)} />}
    {tela === 'proposta' && <PropostaJ envio={{ id: prop.id, caminhao: c.id, km: z('km'), vazio: z('vazio'), pedagio: z('pedagio'), pisoFalta: abaixo ? minimo - frete : 0 }} guardou={() => setSalva(agora)} p={{ cliente, origem: f.v.origem, destino: f.v.destino, carga: f.v.carga, dias: Math.max(1, z('dias')), frete, vale }} aviso={abaixo ? `O valor está ${rs2(minimo - frete)} abaixo do piso da ANTT.` : ''} fechar={() => setTela(null)} />}
    {tela === 'criar' && <FormViagem cliente={cliente} rota={feita?.chave === chave ? feita : null} base={{ ...(prop.aberta ? { proposta: prop.aberta } : {}), caminhao: c.id, ...((m => m ? { motorista: m } : {})(base.motorista ?? d.atribuicoes.find(a => a.caminhao_id === c.id && !a.fim)?.motorista_id)), origem: f.v.origem, destino: f.v.destino, carga: f.v.carga, ...(z('km') ? { km: f.v.km, vazio: f.v.vazio, dias: f.v.dias } : {}), ...(z('pedagio') ? { pedagio: f.v.pedagio } : {}), frete: f.v.frete, vale: vale ? escreve(vale) : '' }} fechar={() => { setTela(null); fechar() }} />}</>
}

const texto = (o: Oportunidade, h: string) => o.tipo === 'volta' ? `Volta vazio ${o.dias < 0 ? 'desde ' + dt(o.quando!) : o.dias === 0 ? 'hoje' : o.dias === 1 ? 'amanhã' : 'em ' + dt(o.quando!)}, ${nu(o.v!.km_vazio)} km` : !o.quando ? 'Ainda sem viagem' : o.quando === h || !o.dias ? 'Chegou hoje, sem próxima carga' : `Parado há ${o.dias} ${o.dias === 1 ? 'dia' : 'dias'}`
/** Tela principal de quem busca fretes: onde há caminhão sem carga e quem pode ter carga. */
export function Captar() {
  const { d } = useApp(), ir = useNavigate(), h = hoje(), os = useMemo(() => oportunidades(d, h), [d, h]), cs = useMemo(() => clientesSumidos(d, h), [d, h]), [cota, setCota] = useState<Base | null>(null), [n, setN] = useState(6)
  return <><div className="linha entre"><h1>Captar fretes</h1><div className="acoes-l"><button className="bt" onClick={() => ir('/clientes')}>Clientes</button><button className="bt forte" onClick={() => setCota({})}><Icone n="mais" />Cotar frete</button></div></div>
    <Propostas />
    <div className="colunas atende"><section className="papel entra"><h2>Caminhões sem carga</h2>{os.map(o => <button type="button" className="fila cam" key={o.caminhao_id} onClick={() => setCota({ caminhao: o.caminhao_id, motorista: o.motorista_id ?? undefined, origem: o.de, destino: o.para })}><Veiculo c={camDe(d, o.caminhao_id)} /><div className="meio"><h3>{o.tipo === 'volta' ? `De ${cidade(o.de)} para ${cidade(o.para)}` : o.de ? `Em ${cidade(o.de)}` : 'Disponível'}</h3><p className="p" style={{ color: o.tipo === 'parado' && o.dias >= 2 ? 'var(--ruim)' : 'var(--suave)' }}>{texto(o, h)}</p>{o.motorista_id && <p className="suave p">{nomeDe(d, o.motorista_id)}</p>}</div><Icone n="mais" /></button>)}{!os.length && <p className="suave">Todos os caminhões têm carga programada.</p>}</section>
      <section className="papel entra apoio"><h2>Clientes para procurar</h2><p className="suave p">Já deram frete e estão há mais de 30 dias sem outro.</p>{cs.slice(0, n).map(({ c, n: q, ult, dias }) => <div className="fila via" key={c.id}><div><h3>{c.nome}</h3><p className="suave p">{q} {q === 1 ? 'frete' : 'fretes'}, último há {dias} dias, para {cidade(ult.destino)}</p></div>{c.telefone && <a className="bt" href={zap(`Olá, ${c.nome}! Aqui é da Eletrofer. Tem alguma carga para os próximos dias?`, c.telefone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${c.nome}`}><Icone n="enviar" />WhatsApp</a>}</div>)}{!cs.length && <p className="suave">Nenhum no momento.</p>}{cs.length > n && <button className="bt" onClick={() => setN(n + 20)}>Mostrar mais</button>}</section></div>
    {cota && <Cotar base={cota} fechar={() => setCota(null)} />}</>
}

/** Contatos e histórico dos clientes, sem lucro, prazo ou atraso. */
export function ClientesAtende() {
  const { d } = useApp(), largo = useLargo(), [ed, setEd] = useState<Cliente | 'novo' | null>(null), [q, setQ] = useState('')
  const xs = useMemo(() => { const vs = new Map(d.viagens.map(v => [v.id, v])); return d.clientes.map(c => { const fs = d.fretes.filter(f => f.cliente_id === c.id && vs.get(f.viagem_id)?.status !== 'cancelada'); return { c, n: fs.length, ult: fs.map(f => vs.get(f.viagem_id)?.data_saida ?? '').sort().at(-1) || null } }).filter(x => x.c.nome.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => +b.c.ativo - +a.c.ativo || a.c.nome.localeCompare(b.c.nome)) }, [d, q])
  const busca = <input type="search" aria-label="Buscar cliente" placeholder="Buscar cliente" value={q} onChange={e => setQ(e.target.value)} />
  return <><div className="linha entre"><h1>Clientes</h1><button className="bt forte" onClick={() => setEd('novo')}><Icone n="mais" />Novo</button></div>
    {largo ? <section className="quadro"><div className="filtros">{busca}</div><Tabela key={q} nome="Clientes" xs={xs} id={x => x.c.id} abrir={x => setEd(x.c)} vazio="Nenhum cliente encontrado." cols={[{ t: 'Cliente', o: x => x.c.nome, v: x => <><b>{x.c.nome}</b>{!x.c.ativo && <small>Fora da lista</small>}</> }, { t: 'WhatsApp', v: x => <span className="nq">{x.c.telefone ?? '–'}</span> }, { t: 'Fretes', dir: true, o: x => x.n, v: x => x.n }, { t: 'Último frete', o: x => x.ult, v: x => x.ult ? <span className="nq">{dt(x.ult)}</span> : '–' }]} /></section>
      : <>{busca}<section className="papel entra">{xs.map(({ c, n, ult }) => <div className="pessoa" key={c.id}><button className="fila via" onClick={() => setEd(c)}><div><h3>{c.nome}{!c.ativo && ' (fora da lista)'}</h3><p className="suave p">{n ? `${n} ${n === 1 ? 'frete' : 'fretes'}, último em ${dt(ult!)}` : 'Nenhum frete ainda'}</p></div></button><Contato nome={c.nome} telefone={c.telefone} /></div>)}{!xs.length && <p className="suave">Nenhum cliente encontrado.</p>}</section></>}
    {ed && <FormCliente c={ed === 'novo' ? undefined : ed} fechar={() => setEd(null)} />}</>
}

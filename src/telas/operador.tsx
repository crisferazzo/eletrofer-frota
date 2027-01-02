import { Fragment, useMemo, useState } from 'react'
import { Info } from '../ajuda'
import { hoje } from '../dados/api'
import { MOTIVOS, aberta, diaAberto, horas, nomeMotivo, trabalhadas } from '../dominio/obras'
import { nomeMaquina } from '../dominio/maquinas'
import { nomesOleo } from '../dominio/oleo'
import { diesel, horimetro, jornada, valorGasto } from '../dominio/plausivel'
import { AbastecerDeposito } from './deposito'
import { CampoForma, exigeForma } from './notas'
import { EscolheOleos } from './oleo'
import type { GastoObra, HorasMaquina, Obra, ObraItem, Oleo, Pagador } from '../dominio/tipos'
import { reduzir } from '../foto'
import { IconeMenu } from '../icones3d'
import { Maq, rotuloMaq } from '../maquina'
import { Campo, Icone, Janela, junta, Falta, Num, Seg, dt, ler, nu, rs2, useApp, useForm } from '../ui'
import { Assinar, Ficha } from './ficha-obra'
import { VerFoto, nomeGasto } from './obras'

const mapa = (local: string) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(local)
const uma = (n: number) => Math.round(n * 10) / 10
const Foto = ({ f, muda, t }: { f: File | null; muda(x: File | null): void; t: string }) => { const u = useMemo(() => f ? URL.createObjectURL(f) : '', [f]); return <label className="foto">{u ? <img src={u} alt="" /> : <Icone n="camera" />}<span>{f ? 'Foto anexada. Trocar foto' : t}</span><input type="file" accept="image/*" onChange={e => muda(e.target.files?.[0] ?? null)} /></label> }

/** Começar ou encerrar o dia, pelo número do horímetro. Funciona sem sinal. */
function Dia({ i, h, fechar, encerrou }: { i: ObraItem; h?: HorasMaquina; fechar(): void; encerrou?(id: string): void }) {
  const { d, s, api, fazer } = useApp(), m = d.maquinas.find(x => x.id === i.maquina_id), [foto, setFoto] = useState<File | null>(null), [motivo, setMotivo] = useState<string>('chuva')
  const f = useForm({ n: '', parada: '', obs: '' }), lido = ler(f.v.n), fez = h ? uma(lido - h.inicial) : 0
  const ultimo = Math.max(0, ...d.obraHoras.filter(x => x.final != null && d.obraItens.find(y => y.id === x.obra_maquina_id)?.maquina_id === i.maquina_id).map(x => Number(x.final)))
  return <Janela titulo={h ? 'Encerrar o dia' : 'Começar o dia'} acao={h ? 'Encerrar o dia' : 'Começar o dia'} fechar={fechar} enviar={async confira => {
    const menos = h ? Number(h.inicial) : ultimo, c = junta({
      n: () => {
        const n = uma(f.num('n', 'Horímetro agora', 0, 999999))
        if (n < menos) throw new Falta('f-n', `O horímetro não pode ser menor que ${nu(menos, 1)}, ${h ? 'o do começo do dia' : 'o último registro'}.`)
        if (h && n - h.inicial > 24) throw new Falta('f-n', 'São mais de 24 horas em um dia. Confira o horímetro.')
        return n
      },
      parada: () => h && f.v.parada.trim() ? uma(f.num('parada', 'Horas paradas', 0, 24)) : 0,
    }), n = c.n
    confira(h ? jornada(uma(n - h.inicial)) : horimetro(n, Math.max(ultimo, Number(m?.horimetro ?? 0))))
    const parada = c.parada, id = h?.id ?? crypto.randomUUID(), arq = foto ? `${s.motorista_id}/${id}-${h ? 'fim' : 'inicio'}.jpg` : null, b = foto ? await reduzir(foto) : null
    await fazer(() => h ? api.encerrarDia({ ...h, final: n, parada_horas: parada, parada_motivo: parada ? motivo : null, obs: f.v.obs.trim() || null, foto_final: arq }, b)
      : api.comecarDia({ id, obra_maquina_id: i.id, motorista_id: s.motorista_id!, data: hoje(), inicial: n, final: null, parada_horas: 0, parada_motivo: null, obs: null, foto_inicial: arq, foto_final: null }, b), h ? 'Dia encerrado' : 'Bom trabalho!')
    if (h) encerrou?.(h.id)
  }}>
    <div className="linha" style={{ flexWrap: 'nowrap' }}><Maq m={m} /><div><h3>{nomeMaquina(m?.tipo)}</h3><p className="suave p">{m?.modelo}</p></div></div>
    <Campo obr r="Horímetro agora" i={<Info k="horimetro" />} dica={h ? <>Começou com {nu(h.inicial, 1)}{fez > 0 && fez <= 24 && <b>. Trabalhou {horas(fez)}</b>}</> : ultimo || m ? `Última leitura: ${nu(ultimo || m!.horimetro, 1)}` : null}><Num {...f.liga('n')} auto /></Campo>
    <Foto f={foto} muda={setFoto} t="Fotografar o horímetro (opcional)" />
    {h && <><Campo r="Horas paradas na obra (opcional)" i={<Info k="parada" />}><Num {...f.liga('parada')} /></Campo>
      {ler(f.v.parada) > 0 && <Campo obr r="Por que parou?"><select value={motivo} onChange={e => setMotivo(e.target.value)}>{MOTIVOS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>}
      <Campo r="Observação (opcional)"><input {...f.liga('obs')} maxLength={400} /></Campo></>}
  </Janela>
}

const TIPOS_OBRA: [GastoObra['tipo'], string][] = [['combustivel', 'Diesel'], ['mecanica', 'Mecânica'], ['pneus', 'Pneus e esteira'], ['alimentacao', 'Alimentação'], ['limpeza', 'Limpeza'], ['arla', 'ARLA 32'], ['estacionamento', 'Estacionamento'], ['descarga', 'Descarga'], ['triagem', 'Triagem'], ['outros', 'Outro gasto']]
function LancarObra({ tipo, itens, fechar }: { tipo: GastoObra['tipo']; itens: ObraItem[]; fechar(): void }) {
  const { d, s, api, fazer } = useApp(), comb = tipo === 'combustivel', [qual, setQual] = useState(itens[0].id), [quem, setQuem] = useState<Pagador>(comb ? 'empresa' : 'motorista'), [foto, setFoto] = useState<File | null>(null), f = useForm({ valor: '', litros: '', hori: '', descricao: '', data: hoje(), forma: '' }), preco = ler(f.v.valor) / ler(f.v.litros), mec = tipo === 'mecanica', [oleo, setOleo] = useState(false), [oleos, setOleos] = useState<Oleo[]>([])
  return <Janela titulo={nomeGasto(tipo)} acao="Lançar gasto" fechar={fechar} enviar={async confira => {
    const semValor = comb && !f.v.valor.trim(), { litros, valor, hori, forma } = junta({
      forma: () => semValor ? null : exigeForma(f.v.forma),
      litros: () => comb ? f.num('litros', 'Litros', .1, 9999) : null,
      valor: () => comb && !f.v.valor.trim() ? 0 : f.num('valor', 'Valor pago', .01),
      hori: () => {
        if (mec && oleo && !f.v.hori.trim()) throw new Falta('f-hori', 'Na troca de óleo, informe o horímetro.')
        return f.v.hori.trim() ? uma(f.num('hori', 'Horímetro', 0, 999999)) : null
      },
      oleos: () => { if (mec && oleo && !oleos.length) throw new Falta('f-oleos', 'Marque qual óleo foi trocado.') },
      data: () => { if (!f.v.data || f.v.data > hoje()) throw new Falta('f-data', 'A data não pode ser no futuro.') },
    }), id = crypto.randomUUID()
    confira([...(valor ? valorGasto(valor, tipo) : []), ...(comb ? valor ? diesel(valor, litros!, d.parametros.preco_diesel) : litros! > 1000 ? [`São ${nu(litros!)} litros de uma vez.`] : [] : []),
      ...(hori != null ? horimetro(hori, Number(d.maquinas.find(m => m.id === itens.find(i => i.id === qual)?.maquina_id)?.horimetro ?? 0), 500) : [])])
    const g: GastoObra = { id, forma, obra_maquina_id: qual, motorista_id: s.motorista_id, tipo, data: f.v.data, valor, litros, horimetro: hori, descricao: f.v.descricao.trim().slice(0, 200) || null, comprovante: foto ? `${s.motorista_id}/${id}.jpg` : null, pago_por: quem, ...(mec && oleo ? { oleos } : {}) }
    const b = foto ? await reduzir(foto) : null
    await fazer(() => api.lancarObra(g, b), 'Gasto lançado')
  }}>
    {itens.length > 1 && <Campo obr r="Máquina"><select value={qual} onChange={e => setQual(e.target.value)}>{itens.map(i => <option key={i.id} value={i.id}>{rotuloMaq(d.maquinas.find(m => m.id === i.maquina_id))}</option>)}</select></Campo>}
    {mec && <label className="check">Foi troca de óleo<input type="checkbox" checked={oleo} onChange={e => setOleo(e.target.checked)} /></label>}{mec && oleo && <EscolheOleos v={oleos} muda={setOleos} />}
    {comb && <Campo obr r="Litros"><Num {...f.liga('litros')} auto /></Campo>}
    <Campo obr={!comb} r={comb ? 'Valor pago (opcional)' : 'Valor pago'} dica={comb ? preco > 0 && isFinite(preco) ? `${rs2(preco)} por litro` : 'Deixe vazio se o diesel é do cliente.' : null}><Num {...f.liga('valor')} rs auto={!comb} /></Campo>
    <div className="duas"><Campo obr={mec && oleo} r={mec && oleo ? 'Horímetro' : 'Horímetro (opcional)'}><Num {...f.liga('hori')} /></Campo><Campo obr r="Data"><input type="date" max={hoje()} {...f.liga('data')} /></Campo></div>
    <Campo r="Descrição (opcional)"><input {...f.liga('descricao')} maxLength={200} /></Campo>
    <div className="pilha" style={{ gap: 6 }}><span className="rot">Quem pagou</span><Seg<Pagador> rotulo="Quem pagou" v={quem} muda={setQuem} itens={[['motorista', 'Eu paguei'], ['empresa', 'A empresa']]} /></div>
    {(!comb || !!f.v.valor.trim()) && <CampoForma forma={f.liga('forma')} />}
    <Foto f={foto} muda={setFoto} t="Fotografar comprovante (opcional)" />
  </Janela>
}

/** Tela do operador: as obras dele, o dia e os gastos. */
export function MinhasObras() {
  const { d, s } = useApp(), eu = d.motoristas.find(m => m.id === s.motorista_id), [dia, setDia] = useState<ObraItem | null>(null), [assina, setAssina] = useState<string | null>(null), dA = !dia && d.obraHoras.find(h => h.id === assina && h.final != null), [tipo, setTipo] = useState<GastoObra['tipo'] | null>(null), [dep, setDep] = useState(false), temDep = d.depositos.some(x => x.ativo)
  const xs = d.obraItens.flatMap(i => { const o = d.obras.find(x => x.id === i.obra_id); return o && aberta(o) ? [{ i, o, h: diaAberto(d, i.id) }] : [] }).sort((a, b) => +!!b.h - +!!a.h || a.o.inicio.localeCompare(b.o.inicio))
  const agora = xs.filter(x => x.h || x.o.status === 'em_andamento' || x.o.inicio <= hoje()), depois = xs.filter(x => !agora.includes(x))
  const cartao = ({ i, o, h }: { i: ObraItem; o: Obra; h?: HorasMaquina }) => { const m = d.maquinas.find(x => x.id === i.maquina_id), feitas = d.obraHoras.filter(x => x.obra_maquina_id === i.id).reduce((a, x) => a + trabalhadas(x), 0), velho = h && h.data < hoje()
    return <section className="atual" key={i.id}><div className="linha entre" style={{ flexWrap: 'nowrap', alignItems: 'start' }}><div><h2>{o.nome}</h2><p className="suave" style={{ marginTop: 4 }}>{o.local}</p></div><Maq m={m} /></div>
      {o.obs && <p>{o.obs}</p>}
      <div className="duas-fixas"><div><p className="suave p">{h ? `Começou ${velho ? `em ${dt(h.data)} com` : 'hoje com'}` : 'Horímetro'}</p><b className="num">{nu(h ? h.inicial : m?.horimetro ?? 0, 1)}</b></div><div><p className="suave p">Suas horas nesta obra</p><b className="num">{horas(feitas)}</b></div></div>
      {velho && <p>O dia {dt(h.data)} ficou aberto. Encerre com o horímetro de quando parou.</p>}
      <div className="linha"><button className="bt forte" style={{ flex: '1 1 160px' }} onClick={() => setDia(i)}>{h ? 'Encerrar o dia' : 'Começar o dia'}</button><a className="bt" href={mapa(o.local)} target="_blank" rel="noreferrer"><Icone n="rota" />Mapa</a></div></section> }
  return <><h1>Olá, {eu?.nome.split(' ')[0]}</h1>
    {agora.map(cartao)}
    {!xs.length && <p className="nota">Você ainda não está em nenhuma obra. Fale com o escritório.</p>}
    {agora.length > 0 && <section className="pilha"><h2>Lançar gasto</h2><div className="gastos obra">{TIPOS_OBRA.slice(0, 1).map(([t]) => <button key={t} onClick={() => setTipo(t)}><IconeMenu n={t} />{temDep ? 'Diesel na obra' : 'Diesel'}</button>)}{temDep && <button onClick={() => setDep(true)}><IconeMenu n="deposito" />Abastecer no depósito</button>}{TIPOS_OBRA.slice(1).map(([t, n]) => <button key={t} onClick={() => setTipo(t)}><IconeMenu n={t} />{n}</button>)}</div></section>}
    {depois.length > 0 && <section className="papel entra apoio"><h2 style={{ marginBottom: 10 }}>Próximas obras</h2>{depois.map(({ i, o }) => <div className="fila cam" key={i.id}><Maq m={d.maquinas.find(m => m.id === i.maquina_id)} /><div className="meio"><h3>{o.nome}</h3><p className="suave p">Começa {dt(o.inicio)}, {o.local}</p></div><button className="bt" onClick={() => setDia(i)}>Começar</button></div>)}</section>}
    {dia && <Dia i={dia} h={diaAberto(d, dia.id)} fechar={() => setDia(null)} encerrou={setAssina} />}{dA && <Assinar h={dA} fechar={() => setAssina(null)} />}{tipo && <LancarObra tipo={tipo} itens={agora.map(x => x.i)} fechar={() => setTipo(null)} />}{dep && <AbastecerDeposito cams={[]} maqs={agora.flatMap(x => d.maquinas.filter(m => m.id === x.i.maquina_id))} fechar={() => setDep(false)} />}</>
}

const Espera = () => <span className="selo limite">Aguardando sinal</span>
/** Dias e gastos já registrados pelo operador. */
export function Registros() {
  const { d, api, fazer } = useApp(), [ab, setAb] = useState<GastoObra | null>(null), [assina, setAssina] = useState<HorasMaquina | null>(null), [certeza, setCerteza] = useState(false), [erro, setErro] = useState('')
  // Um bloco por obra; o total soma todos os dias encerrados dela, e não só os que aparecem
  const idObra = (item: string | null) => d.obraItens.find(i => i.id === item)?.obra_id ?? '', nomeObra = (id: string) => d.obras.find(o => o.id === id)?.nome ?? 'Obra'
  const porObra = <T extends { obra_maquina_id: string | null }>(xs: T[]) => [...xs.reduce((m, x) => m.set(idObra(x.obra_maquina_id), [...(m.get(idObra(x.obra_maquina_id)) ?? []), x]), new Map<string, T[]>())]
  const horasDa = (id: string) => d.obraHoras.filter(h => h.final != null && idObra(h.obra_maquina_id) === id).reduce((s, h) => s + trabalhadas(h), 0)
  const obra = (item: string | null) => nomeObra(idObra(item)), hs = [...d.obraHoras].sort((a, b) => b.data.localeCompare(a.data) || b.inicial - a.inicial).slice(0, 40), gs = [...d.obraGastos].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 40)
  const pode = ab && !ab.deposito_id && (ab.pendente || !ab.criado_em || Date.now() - Date.parse(ab.criado_em) < 864e5)
  return <><section className="papel entra"><h2 style={{ marginBottom: 6 }}>Horas</h2>{porObra(hs).map(([oid, xs]) => <Fragment key={oid}><h3 className="grupo-t"><span>{nomeObra(oid)}</span><span className="suave num">{horas(horasDa(oid))}</span></h3>{xs.map(h => <div className="dia" key={h.id}><div className="fila via"><div><h3>{dt(h.data)}</h3><p className="suave p">{nu(h.inicial, 1)} a {h.final == null ? 'agora' : nu(h.final, 1)}{h.parada_horas > 0 && `. Parada ${horas(h.parada_horas)}, ${nomeMotivo(h.parada_motivo).toLowerCase()}`}</p></div><div className="dir"><b className="num" style={{ fontSize: 19 }}>{h.final == null ? 'Aberto' : horas(trabalhadas(h))}</b>{h.pendente && <><br /><Espera /></>}</div></div><Ficha h={h} colher={() => setAssina(h)} /></div>)}</Fragment>)}{!hs.length && <p className="suave">Nenhum dia registrado ainda.</p>}{hs.length > 0 && <p className="suave p" style={{ marginTop: 10 }}>Algum número errado? Avise o escritório para corrigir.</p>}</section>
    <section className="papel entra"><h2 style={{ marginBottom: 6 }}>Gastos da obra</h2>{porObra(gs).map(([oid, xs]) => <Fragment key={oid}><h3 className="grupo-t"><span>{nomeObra(oid)}</span></h3>{xs.map(g => <button type="button" className="fila via" key={g.id} onClick={() => { setAb(g); setCerteza(false); setErro('') }}><div><h3>{g.deposito_id ? 'Depósito da empresa' : g.oleos?.length ? nomesOleo(g.oleos) : nomeGasto(g.tipo)}</h3><p className="suave p">{[dt(g.data), g.litros && `${nu(g.litros)} litros`, g.descricao, !g.deposito_id && g.pago_por === 'empresa' && 'pago pela empresa', g.comprovante && 'com foto'].filter(Boolean).join(', ')}</p></div><div className="dir"><b className="num" style={{ fontSize: 19 }}>{g.valor ? rs2(g.valor) : g.litros ? `${nu(g.litros)} L` : 'Sem valor'}</b>{g.pendente && <><br /><Espera /></>}</div></button>)}</Fragment>)}{!gs.length && <p className="suave">Nenhum gasto lançado ainda.</p>}</section>
    {assina && <Assinar h={assina} fechar={() => setAssina(null)} />}
    {ab && <Janela titulo={nomeGasto(ab.tipo)} fechar={() => setAb(null)}><p className="suave">{obra(ab.obra_maquina_id)}, {dt(ab.data)}</p><b className="num" style={{ fontSize: 28 }}>{ab.valor ? rs2(ab.valor) : `${nu(ab.litros ?? 0)} litros`}</b><VerFoto c={ab.comprovante} t="Comprovante" />{erro && <p className="erro" role="alert">{erro}</p>}
      {pode ? <div><button type="button" className="bt txt" style={{ color: 'var(--ruim)' }} onClick={() => { if (!certeza) return setCerteza(true); fazer(() => api.excluirGastoObra(ab.id), 'Gasto apagado').then(() => setAb(null), e => setErro(e.message)) }}>{certeza ? 'Confirmar: apagar de vez' : 'Apagar este gasto'}</button></div> : <p className="suave p">Passou de 24 horas. Para corrigir, fale com o escritório.</p>}</Janela>}</>
}

import { useEffect, useState } from 'react'
import { Info } from '../ajuda'
import { hoje } from '../dados/api'
import { maisDias } from '../dominio/analise'
import { estranhos } from '../dominio/dinheiro'
import { precoDiesel } from '../dominio/custos'
import { TODOS_TIPOS, nomeFormaGasto, nomeTipo } from '../dominio/gastos'
import { branda, diesel, kmPainel, valorGasto } from '../dominio/plausivel'
import { ehTrocaDeOleo, nomesOleo } from '../dominio/oleo'
import type { Lancamento, Oleo, Pagador, TipoLancamento } from '../dominio/tipos'
import { Campo, Icone, Janela, junta, Falta, Num, Seg, dt, escreve, nu, rs2, useApp, useForm } from '../ui'
import { CampoForma, Notas, exigeForma } from './notas'
import { EscolheOleos } from './oleo'

export { TIPOS, nomeTipo } from '../dominio/gastos'

/** Ver o comprovante, corrigir ou apagar. O motorista, só nas primeiras 24 horas e antes do acerto. */
export function Gasto({ l, fechar }: { l: Lancamento; fechar(): void }) {
  const { d, s, api, fazer } = useApp(), adm = s.papel === 'admin'
  const fechado = d.acertos.some(a => a.viagem_id === l.viagem_id), novo = l.pendente || (l.criado_em ? Date.now() - Date.parse(l.criado_em) < 864e5 : l.data >= maisDias(hoje(), -1)), dep = !!l.deposito_id, pode = !dep && (adm || (novo && !fechado)), servico = d.servicos.find(x => x.id === l.servico_id)?.nome, [oleos, setOleos] = useState<Oleo[]>(l.oleos ?? [])
  const f = useForm({ valor: escreve(l.valor), litros: escreve(l.litros), km: escreve(l.km), descricao: l.descricao ?? '', data: l.data, vence: l.vencimento ?? '', forma: l.forma ?? '', dados: l.dados_pagamento ?? '', tipo: l.tipo as string, caminhao: l.caminhao_id }), [cheio, setCheio] = useState(l.tanque_cheio), [quem, setQuem] = useState<Pagador>(l.pago_por)
  // O administrador também troca o tipo e, fora de viagem, o caminhão
  const tipo = f.v.tipo as TipoLancamento, comb = tipo === 'combustivel', c = d.caminhoes.find(x => x.id === f.v.caminhao), oleo = tipo === 'mecanica' && (!!l.oleos?.length || ehTrocaDeOleo(servico))
  const [foto, setFoto] = useState<string | null | undefined>(l.comprovante ? undefined : null), [certeza, setCerteza] = useState(false), [erro, setErro] = useState(''), avisos = adm ? estranhos(l, d) : []
  useEffect(() => { if (l.comprovante) void api.linkComprovante(l.comprovante).then(setFoto, () => setFoto(null)) }, [l.comprovante, api])
  const faz = async (g: () => Promise<void>, m: string) => { setErro(''); try { await fazer(g, m); fechar() } catch (e) { setErro((e as Error).message) } }
  return <Janela titulo={dep ? l.descricao ?? 'Depósito da empresa' : servico ?? nomeTipo(l.tipo)} fechar={fechar} acao="Salvar correção" enviar={pode ? async confira => {
    const { km, valor, litros, forma } = junta({
      km: () => { const k = f.v.km.trim() ? Math.round(f.num('km', 'Km do painel', 1)) : null; if (comb && k == null && (!adm || l.km != null)) throw new Falta('f-km', 'Preencha este campo.', 'Confira o campo "Km do painel".'); return k },
      oleos: () => { if (oleo && ehTrocaDeOleo(servico) && !oleos.length) throw new Falta('f-oleos', 'Marque qual óleo foi trocado.') },
      data: () => { if (!f.v.data || f.v.data > hoje()) throw new Falta('f-data', 'Confira a data.') },
      vence: () => { if (quem === 'empresa' && f.v.vence && f.v.vence < f.v.data) throw new Falta('f-vence', 'O vencimento não pode ser antes da compra.') },
      valor: () => f.num('valor', 'Valor', .01), litros: () => comb ? f.num('litros', 'Litros', .1, 5000) : null, forma: () => exigeForma(f.v.forma),
    })
    // Só confere o que mudou: corrigir a descrição de um gasto antigo não esbarra no km de hoje
    const conta = () => [...(valor !== l.valor || litros !== l.litros ? [...(tipo === 'seguro' || tipo === 'ipva' ? [] : valorGasto(valor, tipo)), ...(comb ? diesel(valor, litros!, precoDiesel(d.lancamentos.filter(x => x.id !== l.id && x.caminhao_id === f.v.caminhao), d.parametros.preco_diesel), c?.tanque_litros) : [])] : []),
      ...(km != null && km !== l.km && c && km > c.km_atual ? kmPainel(km, c.km_atual) : [])]
    confira(adm ? branda(conta) : conta())
    await fazer(() => api.corrigirLancamento({ ...l, tipo, caminhao_id: f.v.caminhao, forma, dados_pagamento: f.v.dados.trim() || null, oleos: oleo && oleos.length ? oleos : null, valor, litros, km, tanque_cheio: comb && cheio, descricao: f.v.descricao.trim() || null, data: f.v.data, pago_por: quem, vencimento: quem === 'empresa' && f.v.vence || null }), 'Gasto corrigido')
  } : undefined}>
    <p className="suave">{c?.placa}, {dt(l.data)}{adm && l.motorista_id && `, ${d.motoristas.find(m => m.id === l.motorista_id)?.nome}`}{l.prestador_id && `, ${d.prestadores.find(p => p.id === l.prestador_id)?.nome}`}</p>
    {avisos.length > 0 && <div className="nota"><div className="linha" style={{ gap: 0, flexWrap: 'nowrap' }}><b>Confira este gasto</b><Info k="conferir" /></div>{avisos.map(a => <p key={a}>{a}.</p>)}<button type="button" className="bt" style={{ marginTop: 10 }} onClick={() => faz(() => api.conferirGasto(l.id), 'Marcado como certo')}><Icone n="ok" />Está certo</button></div>}
    {foto ? <a href={foto} target="_blank" rel="noreferrer"><img src={foto} alt="Comprovante" style={{ width: '100%', maxHeight: 360, objectFit: 'contain', borderRadius: 12, background: 'var(--chao)' }} /></a> : <p className="suave p">{!l.comprovante ? 'Sem foto do comprovante.' : foto === undefined ? 'Abrindo o comprovante…' : 'Comprovante indisponível sem internet.'}</p>}
    {!dep && !l.pendente && <Notas gasto={l.id} valor={l.valor} parcela={!!l.vencimento} />}
    {pode ? <><div className="duas">{adm && <><Campo r="Tipo de gasto"><select {...f.liga('tipo')}>{TODOS_TIPOS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>{!l.viagem_id && <Campo r="Caminhão"><select {...f.liga('caminhao')}>{d.caminhoes.filter(x => x.ativo || x.id === l.caminhao_id).map(x => <option key={x.id} value={x.id}>{x.placa} {x.modelo}</option>)}</select></Campo>}</>}<Campo r="Valor pago"><Num {...f.liga('valor')} rs /></Campo>{comb && <Campo r="Litros"><Num {...f.liga('litros')} /></Campo>}<Campo r={comb ? 'Km do painel' : 'Km (opcional)'}><Num {...f.liga('km')} /></Campo><Campo r="Data"><input type="date" max={hoje()} {...f.liga('data')} /></Campo></div>
      {oleo && <EscolheOleos v={oleos} muda={setOleos} />}
      {comb && <label className="check">{s.papel === 'motorista' ? 'Completei o tanque' : 'Completou o tanque'}<input type="checkbox" checked={cheio} onChange={e => setCheio(e.target.checked)} /></label>}
      <Campo r={comb ? 'Posto (opcional)' : 'Descrição (opcional)'}><input {...f.liga('descricao')} /></Campo>
      <Seg<Pagador> rotulo="Quem pagou" v={quem} muda={setQuem} itens={adm ? [...(l.motorista_id ? [['motorista', 'Motorista pagou']] as [Pagador, string][] : []), ['empresa', 'A empresa']] : [['motorista', 'Eu paguei'], ['empresa', 'A empresa']]} />
      {quem === 'empresa' && tipo !== 'pedagio' && <Campo r="Vencimento, se for a prazo"><input type="date" {...f.liga('vence')} /></Campo>}
      <CampoForma forma={f.liga('forma')} dados={quem === 'empresa' ? f.liga('dados') : undefined} />
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div><button type="button" className="bt txt" style={{ color: 'var(--ruim)' }} onClick={() => certeza ? faz(() => api.excluirLancamento(l.id), 'Gasto apagado') : setCerteza(true)}>{certeza ? 'Confirmar: apagar de vez' : 'Apagar este gasto'}</button></div></>
      : <><table><tbody>{l.valor > 0 && <tr><td>{dep ? 'Custo do diesel' : 'Valor'}</td><td className="dir num">{rs2(l.valor)}</td></tr>}{!!l.oleos?.length && <tr><td>Óleo trocado</td><td className="dir">{nomesOleo(l.oleos)}</td></tr>}{l.litros && <tr><td>Litros</td><td className="dir num">{nu(l.litros)}</td></tr>}{l.km && <tr><td>Km do painel</td><td className="dir num">{nu(l.km)}</td></tr>}{l.forma && <tr><td>Forma de pagamento</td><td className="dir">{nomeFormaGasto(l.forma)}</td></tr>}{l.descricao && <tr><td>Descrição</td><td className="dir">{l.descricao}</td></tr>}<tr><td>Quem pagou</td><td className="dir">{l.pago_por === 'motorista' ? 'Você' : 'A empresa'}</td></tr></tbody></table><p className="suave p">{dep ? 'Diesel do depósito da empresa. Correções são feitas na tela Depósitos.' : fechado ? 'O acerto desta viagem já foi fechado.' : 'Já passaram 24 horas.'} Para corrigir, fale com o administrador.</p></>}
  </Janela>
}
